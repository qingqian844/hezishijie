import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';
import counter from './helpers/scene-counter.cjs';

function helpers(x){
  const read=p=>x.store.getDart(p.account,p.context);
  const act=(p,body)=>x.store.dartAction(p.account,body,p.context);
  const shot=(p,text='带着冰弹去集合！',pin=3)=>({action:'post',ticket:read(p).board.ticket,text,pin,requestId:randomUUID()});
  const remove=p=>({action:'withdraw',ticket:read(p).board.ticket,requestId:randomUUID()});
  const hall=(p,owner,id)=>{
    const a=x.actors.get(p.account);Object.assign(a,{scene:'tang',owner:owner.account,teamId:id});
    x.store.savePosition(p.account,{scene:'tang',server:a.server,visitOwner:owner.account,visitTeamId:id});
  };
  const join=(p,owner,id)=>{
    const req=x.store.teamAction(p.account,{action:'apply',teamId:id});
    x.store.teamAction(owner.account,{action:'respond',requestId:req.request.id,decision:'accept'});
  };
  return {read,act,shot,remove,hall,join};
}
const reject=(fn,key)=>assert.throws(fn,e=>e.code==='DART_'+key);

test('飞镖 · 同站可见、双向屏蔽、换靶、退镖、旧凭证和不同站',t=>{
  const x=sceneActivity(t),a=x.player('飞镖小甲','square'),b=x.player('飞镖小乙','square'),{read,act,shot,remove}=helpers(x);
  const before=a.profile(),body=shot(a),first=act(a,body);
  assert.equal(first.board.notes[0].mine,true);
  assert.equal(first.board.remaining,19);assert.equal(act(a,body).replayed,true);
  reject(()=>act(a,{...body,pin:4}),'REQUEST');reject(()=>act(a,{...body,requestId:randomUUID()}),'STALE');
  reject(()=>act(a,shot(a)),'WAIT');
  assert.equal(read(b).board.notes[0].text,body.text);assert.ok(!JSON.stringify(read(b)).includes(a.account));
  b.visit('square',2);assert.equal(read(b).board.notes.length,0);b.visit('square');
  const other=shot(b,'等我一会儿',4);act(b,other);
  x.db.prepare('INSERT INTO social_blocks VALUES(?,?,?)').run(a.account,b.account,x.now());
  for(const who of [a,b])assert.deepEqual(read(who).board.notes.map(n=>n.mine),[true]);
  x.db.exec('DELETE FROM social_blocks');x.tick(5000);const pull=remove(a);
  const next=act(a,shot(a,'已经出发',1));assert.equal(next.board.notes.length,2);reject(()=>act(a,pull),'STALE');
  assert.ok(!JSON.stringify(read(b)).includes(body.text));
  reject(()=>act(b,remove(a)),'STALE');const own=remove(a);act(a,own);assert.ok(act(a,own).replayed);
  assert.equal(read(b).board.notes.length,1);reject(()=>act(a,remove(a)),'EMPTY');assert.deepEqual(a.profile(),before);
});

test('飞镖 · 堂内非公屏，访客不能读写，退堂不再展示旧镖，归队不恢复',t=>{
  const x=sceneActivity(t),{read,act,shot,hall,join}=helpers(x);
  const a=x.player('飞镖堂主','square'),b=x.player('飞镖成员','square'),c=x.player('飞镖访客','square');
  const id=x.store.teamAction(a.account,{action:'create',name:'青枫堂',announcement:'欢迎'}).team.id;
  const two=x.store.teamAction(c.account,{action:'create',name:'别堂',announcement:'欢迎'}).team.id;
  join(b,a,id);act(a,shot(a,'广场镖'));x.tick(5000);
  for(const p of [a,b,c])hall(p,a,id);
  assert.equal(read(a).board.notes.length,0);const note=shot(b,'堂内镖');act(b,note);
  assert.equal(read(a).board.notes[0].text,'堂内镖');reject(()=>read(c),'MEMBER');reject(()=>act(c,note),'MEMBER');
  hall(c,c,two);assert.equal(read(c).board.notes.length,0);
  x.actors.get(c.account).teamId=id;reject(()=>read(c),'SCENE');
  b.visit('square');assert.deepEqual(read(b).board.notes.map(n=>n.text),['广场镖']);reject(()=>act(b,note),'REQUEST');
  hall(b,a,id);x.store.teamAction(b.account,{action:'leave'});
  assert.equal(read(a).board.notes.length,0);reject(()=>read(b),'MEMBER');join(b,a,id);
  assert.equal(read(b).board.notes.length,0);
});

test('飞镖 · 到期、限额与参数拒绝，旧镖不因重试复活',t=>{
  const x=sceneActivity(t),p=x.player('时钟玩家','square'),{read,act,shot}=helpers(x);
  for(const v of ['\n试试','<b>','\u202e','\u0000',' ','x'.repeat(41),'https://example.com','1234567890'])reject(()=>act(p,shot(p,v)),'TEXT');
  for(const k of [0,7,1.1,null,'1'])reject(()=>act(p,shot(p,'投镖',k)),'PIN');
  reject(()=>act(p,{...shot(p),hall:1}),'FIELDS');
  const body=shot(p);act(p,body);x.tick(86400000);
  assert.equal(read(p).board.notes.length,0);assert.equal(act(p,body).board.notes.length,0);
  for(let i=0;i<20;i++){act(p,shot(p));x.tick(5001);}
  assert.equal(read(p).board.remaining,0);reject(()=>act(p,shot(p)),'LIMIT');
  p.visit('1');reject(()=>read(p),'SCENE');
});

test('飞镖 · HTTP 发表入审核、丢包重试一次、只撤本条并遵守禁言',async t=>{
  const x=sceneActivity(t),a=x.player('投镖玩家','square'),b=x.player('看镖玩家','square');
  const req=await activityApi(t,x),{shot,read}=helpers(x),body=shot(a,'列车出发啦！');
  assert.equal((await req(null,'dart')).status,401);
  assert.equal((await req(a,'dart/action',body,'http://invalid.example')).status,403);
  assert.equal((await req(a,'dart')).status,200);
  const r=await req(a,'dart/action',body);assert.equal(r.status,200,r.message);
  assert.equal((await req(a,'dart/action',body)).replayed,true);
  assert.equal(x.db.prepare("SELECT count(*) n FROM moderation_jobs WHERE channel='chat'").get().n,1);
  const job=x.store.nextModerationJob({workerId:'dart-test',leaseMs:60000});
  assert.equal(job.context.field,'dart');assert.equal(job.text,body.text);assert.equal(job.context.id,r.receipt.id);
  await req(b,'dart/action',shot(b,body.text));assert.equal(read(b).board.notes.length,2);
  const decision={verdict:'violation',category:'severe_abuse',confidence:.99,evidence:['列车']};
  const result=x.store.completeModerationJob({id:job.id,leaseToken:job.leaseToken,decision,confirmation:decision});assert.equal(result.applied,true);
  assert.deepEqual(read(b).board.notes.map(n=>n.mine),[true]);
  x.tick(6000);assert.equal((await req(a,'dart/action',shot(a))).status,403);
});

test('飞镖 · 提交确认只发一次，换色、查看、取回均以真实回执为准',async t=>{
  const x=sceneActivity(t),a=x.player('红叶','square'),{read,act}=helpers(x);
  const ui=counter('dart','square','',{},a.profile());
  assert.equal(ui.requests[0].url,'/api/dart');await ui.reply(read(a));
  ui.btn('写留言').click();ui.btn('青竹镖').click();
  ui.elements.find(n=>n.tag==='textarea'&&n.isConnected).value='出发咯！';
  ui.btn('投到靶上').click();assert.equal(ui.requests.length,1);
  const yes=ui.btn('确定');yes.click();yes.click();assert.equal(ui.requests.length,2);
  const body=ui.requests.at(-1).body;assert.equal(body.pin,2);assert.equal(body.text,'出发咯！');
  await ui.reply(act(a,body));assert.ok(ui.btn('取回我的飞镖'));
  ui.btn('取回我的飞镖').click();ui.btn('确定').click();await ui.reply(act(a,ui.requests.at(-1).body));
  assert.ok(!ui.btn('取回我的飞镖'));assert.equal(ui.adopted.length,0);
  ui.btn('返回').click();assert.equal(ui.messages[0].type,'box-world-close-game');
});

test('飞镖 · 提交或审核入队失败保留原镖，访客和换堂迟到的便签不能进入画面',async t=>{
  const x=sceneActivity(t),p=x.player('投镖回退','square'),{read,act,shot,hall}=helpers(x);
  const req=await activityApi(t,x),first=shot(p);act(p,first);x.tick(5500);
  x.db.exec("CREATE TRIGGER reject_audit BEFORE INSERT ON moderation_jobs BEGIN SELECT RAISE(ABORT,'isolated outbox failure'); END;");
  const next=shot(p,'下一张便签');
  assert.equal((await req(p,'dart/action',next)).status,500);
  assert.equal(read(p).board.notes[0].text,first.text);assert.equal(read(p).board.remaining,19);
  assert.equal(read(p).board.ticket,next.ticket);
  const id=x.store.teamAction(p.account,{action:'create',name:'梅花堂',announcement:'欢迎'}).team.id;
  hall(p,p,id);const ui=counter('dart','tang','',{},p.profile());
  const stale=act(p,shot(p,'从旧房间迟到'));
  stale.profile.visitTeamId=stale.board.hall=id+1;
  await ui.reply(stale);assert.equal(ui.elements.some(n=>n.textContent==='从旧房间迟到'),false);
  assert.ok(ui.btn('刷新'));assert.equal(ui.adopted.length,0);
});
