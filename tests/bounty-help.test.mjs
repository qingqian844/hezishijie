import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';
import counter from './helpers/scene-counter.cjs';

const dojo='meditationRoom';
function setup(t){
 const g=sceneActivity(t),{store,player,tick}=g;
 function guard(name){
  const p=player(name,'midao'),{account,context}=p;
  const act=(action,body={},session=context)=>store.kuntaAction(account,{action,requestId:randomUUID(),...body},session);
  store.yinweiMissionAction(account,{action:'guard',missionId:1});
  act('enroll',{expectedRevision:0});p.visit(dojo);
  const desk=()=>store.getBounty(account,context).bounty;
  const info=()=>store.getKunta(account).kunta;
  const send=body=>store.bountyAction(account,body,context);
  const request=(action,row=desk().rows[0])=>({action,id:row.id,ticket:desk().ticket,requestId:randomUUID(),
   ...(row.signal&&{signal:row.signal})});
  const run=(...args)=>send(request(...args));
  function start(row,session=context){
   p.visit(row.scene);
   return act('startExpedition',{areaId:row.id,depth:1,gate:1,expectedRevision:info().revision},session).kunta.expedition;
  }
  function finish(b,session=context){
   while(b.status==='active'){
    assert.ok(b.turn<60);tick(501);
    b=act('expeditionTurn',{expeditionId:b.id,turn:b.turn,move:'attack'},session).kunta.expedition;
   }
   return b.receipt;
  }
  return {...p,desk,info,request,send,run,act,start,finish};
 }
 const a=guard('追踪员'),b=guard('巡逻员'),friend=p=>store.respondFriend(a.account,store.requestFriend(p.account,a.account).request.id,'accept');
 friend(b);
 const row=a.desk().rows[0],open=()=>{a.run('accept');return a.run('announce');};
 const take=()=>b.run('assist',b.desk().help.notices[0]);
 return {...g,a,b,row,open,take,friend,guard};
}
test('悬赏情报 · 双方自愿，房间、站台、好友隔离与同一求助并发认领',async t=>{
 const g=setup(t),{a,b,row,open,friend,guard,store}=g;
 const c=guard('看台'),call=await activityApi(t,g),post=(p,body)=>call(p,'bounty/action',body);
 assert.throws(()=>a.run('announce'),{code:'BOUNTY_HELP_ACTIVE'});
 const owner=open().bounty.help.mine;
 assert.equal(a.desk().help.notices.length,0);
 assert.equal(c.desk().help.notices.length,0);
 assert.throws(()=>c.run('assist',owner),{code:'BOUNTY_HELP_GONE'});
 friend(c);c.visit(dojo,2);assert.equal(c.desk().help.notices.length,0);c.visit(dojo);
 const notice=b.desk().help.notices[0];assert.equal(notice.name,'追踪员');
 assert.deepEqual(Object.keys(notice).sort(),['id','name','signal']);
 assert.ok(!JSON.stringify(notice).includes(a.account));
 const body=b.request('assist',notice),other=c.request('assist',notice);
 for(const patch of [{owner:a.account},{win:true},{helper:b.account},{id:'1'},{signal:[]},{signal:'bad'}])
  assert.equal((await post(b,{...body,...patch})).status,400);
 b.visit('midao');assert.equal((await post(b,body)).code,'BOUNTY_ROOM');b.visit(dojo);
 const replies=await Promise.all([post(b,body),post(c,other)]);
 assert.equal(replies.filter(r=>r.status===200).length,1);assert.equal(replies.find(r=>r.status!==200).code,'BOUNTY_HELP_GONE');
 const [volunteer,order,late]=replies[0].status===200?[b,body,c]:[c,other,b];
 assert.equal((await post(volunteer,order)).replayed,true);
 assert.throws(()=>volunteer.send({...order,id:volunteer.desk().rows[1].id}),{code:'BOUNTY_CONFLICT'});
 assert.equal(a.desk().help.mine.name,volunteer.profile().name);
 assert.equal(late.desk().help.notices.length,0);
 assert.equal(volunteer.desk().help.helping.id,row.id);
 store.blockFriend(a.account,volunteer.account);
 for(const view of [a.desk().help.mine,volunteer.desk().help.helping]){
  assert.equal(view.paused,true);assert.equal(view.name,undefined);
 }
 volunteer.run('release',volunteer.desk().help.helping);
 assert.notEqual(a.desk().help.mine.signal,owner.signal);
 assert.throws(()=>late.run('assist',notice),{code:'BOUNTY_HELP_GONE'});
 assert.equal(late.desk().help.notices.length,1);
 a.run('withdraw',a.desk().help.mine);
 assert.equal(late.desk().help.notices.length,0);assert.equal(a.desk().active.done,false);
});
test('悬赏情报 · 只记接单后现场打赢的同一目标，协助者与委托人的奖励分别结算',t=>{
 const {a,b,row,open,take,tick}=setup(t);
 const old=b.finish(b.start(row));assert.equal(old.assist,undefined);b.visit(dojo);
 open();take();
 const ownBefore=a.info(),wrong=a.desk().rows[1];
 assert.equal(b.finish(b.start(wrong)).assist,undefined);
 assert.equal(b.finish(b.start(row,{})).assist,undefined);
 const dropped=b.start(row);
 assert.equal(b.act('leaveExpedition',{expeditionId:dropped.id}).kunta.expedition.receipt.assist,undefined);
 const play=b.start(row);assert.equal(play.assist.id,row.id);
 assert.equal(a.desk().active.done,false);assert.throws(()=>a.run('collect'),{code:'BOUNTY_LOCKED'});
 const r=b.finish(play);assert.equal(r.assist.id,row.id);assert.equal(r.bounty,undefined);
 assert.equal(a.desk().active.assisted,true);assert.equal(a.desk().active.done,true);
 assert.equal(a.desk().help.mine,null);assert.equal(a.info().xp,ownBefore.xp);
 assert.deepEqual(a.info().dojo,ownBefore.dojo);
 b.visit(dojo);assert.equal(b.desk().help.latest,row.id);assert.equal(b.desk().active,null);
 assert.throws(()=>b.run('collect'),{code:'BOUNTY_LOCKED'});
 const today=a.desk().day;tick(86400000);
 assert.equal(a.desk().day,today);assert.equal(a.desk().active.assisted,true);
 const order=a.request('collect'),first=a.send(order);assert.equal(first.receipt.orders,2);
 assert.equal(a.send(order).replayed,true);assert.equal(a.info().dojo.bands,ownBefore.dojo.bands+3);
 assert.equal(a.desk().day,today+1);assert.equal(a.desk().active,null);
});
test('悬赏情报 · 撤回重发、站台变化、过零点或本人先完成不再授权协助',t=>{
 for(const reason of ['reissue','server','solo','midnight','blocked','absent']){
  const {a,b,row,open,take,tick,now,store}=setup(t);
  if(reason==='midnight')tick(86400000-(now()+8*3600000)%86400000-441);
  open();take();const job=b.start(row);
  if(reason==='reissue'){
   a.run('withdraw',a.desk().help.mine);a.run('announce');
  }
  if(reason==='server')a.visit(dojo,2);
  if(reason==='blocked')store.blockFriend(b.account,a.account);
  if(reason==='solo'){
   const r=a.finish(a.start(row));assert.ok(r.bounty);a.visit(dojo);
  }
  if(reason==='absent')assert.throws(()=>b.finish(job,{}),{code:'EXPEDITION_PRESENCE'});
  else assert.equal(b.finish(job).assist,undefined,reason);
  assert.equal(!!a.desk().active?.done,reason==='solo');
  assert.equal(a.desk().active?.assisted,undefined);
  if(reason==='midnight')assert.equal(a.desk().active,null);
  if(reason==='solo')assert.equal(a.desk().help.mine,null);
 }
});
test('悬赏情报 · 助战同为本人目标可一战完成两令，战斗收据写入失败双方同回滚',t=>{
 const {a,b,row,open,take,db}=setup(t);
 open();b.run('accept');b.run('announce');take();
 const job=b.start(row);
 db.exec("CREATE TRIGGER fail_help BEFORE INSERT ON kunta_events WHEN NEW.source_kind='expedition' BEGIN SELECT RAISE(ABORT,'help rollback'); END");
 assert.throws(()=>b.finish(job),/help rollback/);
 assert.equal(a.desk().active.done,false);
 assert.equal(b.info().bounty.done,false);
 assert.equal(db.prepare('SELECT COUNT(*) n FROM kunta_bounty_help WHERE closed_at IS NULL').get().n,2);
 db.exec('DROP TRIGGER fail_help');
 const r=b.finish(b.info().expedition);assert.ok(r.assist);assert.ok(r.bounty);
 b.visit(dojo);assert.equal(b.desk().active.done,true);assert.equal(a.desk().active.done,true);
 assert.equal(a.desk().active.assisted,true);assert.equal(b.desk().active.assisted,undefined);
 assert.equal(db.prepare('SELECT COUNT(*) n FROM kunta_bounty_help WHERE closed_at IS NULL').get().n,0);
 for(const p of [a,b])assert.equal(p.run('collect').receipt.bands,3);
});

test('情报牌 · 取消不发单，自动收到同服求助，确认时不换目标，回执错配不显示成功',async t=>{
 const g=setup(t),{a,b,row}=g,call=await activityApi(t,g);
 const intervals=new Set();
 const create=async p=>{
  const ui=counter('bounty',dojo,'',{setInterval(fn,ms){
   assert.equal(ms,3000);intervals.add(fn);return fn;
  },clearInterval(fn){intervals.delete(fn);}},p.profile());
  const respond=async mutate=>{
   const data=await call(p,'bounty/action',ui.requests.at(-1).body);
   assert.equal(data.status,200);mutate?.(data);await ui.reply(data);
  };
  await ui.reply(await call(p,'bounty'));
  return {...ui,respond};
 };
 const guest=await create(b),host=await create(a);
 guest.btn('悬赏情报').click();const watch=[...intervals][0];
 assert.equal(guest.btn('接下求助'),undefined);
 host.btn('接令挑战'+row.enemy).click();host.btn('确定').click();await host.respond();
 host.btn('悬赏情报').click();host.btn('发布求助').click();host.btn('再想想').click();
 assert.equal(host.requests.length,2);assert.equal(b.desk().help.notices.length,0);
 host.btn('发布求助').click();host.btn('确定').click();await host.respond();
 assert.ok(host.btn('撤回求助'));
 watch();await guest.reply(await call(b,'bounty'));assert.ok(guest.btn('接下求助'));
 guest.btn('接下求助').click();
 const calls=guest.requests.length;
 for(const tick of [...intervals])tick();
 assert.equal(guest.requests.length,calls);
 guest.btn('确定').click();
 await guest.respond(data=>{data.receipt.signal=randomUUID();});
 assert.match(guest.byId('hint').textContent,/没有核对上/);assert.equal(guest.btn('前往助战'),undefined);
 guest.btn('刷新').click();await guest.reply(await call(b,'bounty'));
 guest.btn('前往助战').click();
 assert.equal(guest.messages[0].destination,String(row.id));assert.equal(guest.messages[0].rule,'bounty');
 assert.equal(guest.messages[0].target.account,b.account);
 assert.equal(a.desk().active.done,false);
});
