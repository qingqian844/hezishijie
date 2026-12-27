import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {join} from 'node:path';
import {readFileSync,statSync} from 'node:fs';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';
import {createStore} from '../server/store.mjs';
import {skillPeriod} from '../server/tuitui-skills.mjs';
import {reviewSkillStore,reviewSkills} from '../scripts/review-skill-topic.mjs';

const start=Date.parse('2012-06-07T00:00:00+08:00'),end=start+7*86400000;
const next=Date.parse('2013-06-07T00:00:00+08:00');
const reject=(fn,code)=>assert.throws(fn,{code:'SKILL_TOPIC_'+code});
function setup(t){
  let paused=false;
  const x=sceneActivity(t,{isDeploymentDraining:()=>paused}),{now,tick,store,db,actors}=x;
  const at=n=>tick(n-now());
  at(start-1);
  const [a,b,c,d,e]=['小树苗','小水花','火花','雷声','晚风'].map(name=>x.player(name,'1'));
  at(start);const late=x.player('六月新生','4');
  const read=p=>store.getSkillTopic(p.account,p.context).skillTopic;
  const send=(p,body)=>store.skillTopicAction(p.account,body,p.context);
  const page=(p,period=start,page=1)=>send(p,{action:'read',period,page}).skillTopic;
  const form=(p,action,extra={},v=read(p))=>({action,owner:p.account,scene:v.scene,server:v.server,period:v.period,
    requestId:randomUUID(),ticket:v.ticket,version:v.version,confirmed:true,...extra});
  const draft=(p,i=0,extra={})=>form(p,'post',{element:['wood','water','fire','thunder'][i%4],
    name:'叶影'+i,detail:'小树接住第'+i+'片落叶，保护同伴。',publish:true,...extra});
  const post=(p,i=0,extra)=>send(p,draft(p,i,extra)).receipt.id;
  const withdraw=(p,id)=>send(p,form(p,'withdraw',{id}));
  const claim=p=>send(p,form(p,'claim'));
  const host=(command,...args)=>reviewSkillStore(db,command,args,now);
  const approve=(p,i=0)=>{
    const title=['篱笆','菱角','雨丝','松针','泡泡'][[a,b,c,d,e].indexOf(p)];
    const id=post(p,i,{name:title+'的光'+i});host('approve',id);return id;
  };
  const board=()=>host('board',String(start));
  const seal=(policy,...selected)=>host('seal',String(start),board().digest,policy,...selected);
  const renew=p=>{
    Object.assign(p.context,store.createSession(p.account));
    actors.get(p.account).sessionId=p.context.sessionId;
  };
  return {...x,a,b,c,d,e,late,at,read,send,page,form,draft,post,withdraw,claim,host,approve,board,seal,renew,
    pause:v=>paused=v};
}

test('精灵技能 37056 · 北京 6 月 7 日零点前注册，13 日末仍可投稿，旧期只留本人记录',t=>{
  const {a,b,late,at,read,send,page,post,draft}=setup(t);
  assert.deepEqual(skillPeriod(start),{start,end,next});
  at(start-1);assert.equal(read(a).open,false);assert.equal(read(a).next,start);
  at(start);assert.equal(read(a).topic,37056);assert.ok(read(a).open&&read(a).eligible);
  assert.equal(read(late).eligible,false);reject(()=>post(late),'LATE');
  at(end-1);const id=post(a),out=draft(b);
  assert.equal(read(a).entries[0].submitted,end-1);
  at(end);assert.equal(read(a).open,false);reject(()=>send(b,out),'CLOSED');
  at(next-1);assert.equal(read(a).current,start);assert.equal(read(a).periods.length,0);
  at(next);assert.equal(read(a).current,next);assert.ok(read(late).eligible);post(late);
  assert.deepEqual(read(a).periods,[{period:start,ready:false,claimed:false}]);
  assert.equal(page(a).entries[0].id,id);assert.equal(page(a).open,false);reject(()=>page(b),'DATE');
  reject(()=>page(a,start+1),'DATE');reject(()=>page(a,next+365*86400000),'DATE');
});

test('精灵技能 · 四系单选，名称详情共 150 字，个人信息、乱码、伪造奖励和换系重发均不收',t=>{
  const {a,draft,send,post,read,withdraw,host,db,now}=setup(t);
  for(const patch of [{name:''},{name:'    '},{detail:123},{detail:'9！'},{name:'1234'},
    {name:'木',detail:'花'.repeat(150)},{detail:'请加 QQ 1234567'},{name:'水\n火'},{name:'念\u200B力'},
    {detail:'招式\uFFFD'},{detail:'<a>跳转'},{detail:'ｗｗｗ．example.invalid'}])
    reject(()=>post(a,0,patch),'TEXT');
  for(const patch of [{element:'earth'},{element:['wood','fire']},{publish:false},{confirmed:false},{approved:true},
    {coins:5000},{rank:1},{winner:true},{state:'approved'},{action:'seal'},{requestId:'invalid'}])
    reject(()=>post(a,0,patch),'FORM');
  const all=['wood','water','fire','thunder'];
  all.forEach((element,i)=>post(a,i,{element}));
  const name='草',detail='星'.repeat(148)+'🌱';
  post(a,4,{name,detail});assert.deepEqual(read(a).entries.map(e=>e.element).reverse(),[...all,'wood']);
  assert.equal(read(a).pending,5);assert.equal(read(a).approved,0);
  const req=draft(a,5,{name:'Wave Ａ',detail:'水流！'}),one=send(a,req);
  assert.deepEqual(send(a,req).receipt,one.receipt);
  reject(()=>send(a,{...req,detail:'另一个效果'}),'CONFLICT');
  withdraw(a,one.receipt.id);
  reject(()=>post(a,6,{name:'w a v e a',detail:'水 流。'}),'SAME');
  assert.throws(()=>host('approve',one.receipt.id));
  db.prepare('INSERT INTO moderation_accounts VALUES(?,?,?,?,?)').run(a.account,1,now()+5000,0,now());
  assert.throws(()=>post(a,8),{code:'MODERATION_MUTED'});
  withdraw(a,read(a).entries[0].id);
  assert.equal(read(a).pending,4);
});

test('精灵技能 · 线下预览只写新文本，拒稿和撤稿清除原文，匿名稿屏蔽后先过滤再分页',t=>{
  const {a,b,c,read,page,post,withdraw,approve,host,now,store,tmp,filename,db}=setup(t);
  const privateText='树梢倒映月光，依次保护同伴。',id=post(a,0,{detail:privateText});
  const review=(cmd,...args)=>reviewSkills(filename,cmd,args,now);
  assert.equal(read(a).entries[0].state,'pending');assert.equal(read(b).feed.length,0);
  assert.ok(!JSON.stringify(read(b)).includes(privateText));
  const list=review('list');assert.deepEqual({...list[0]},{period:start,id});
  assert.deepEqual({...review('periods')[0]},{period:start,pending:1,sealed:null});
  const path=join(tmp,'本机核对.txt');
  assert.throws(()=>review('preview',id,join(tmp,'网页.html')));
  review('preview',id,path);assert.equal(statSync(path).mode&0o777,0o600);
  const preview=readFileSync(path,'utf8');assert.ok(preview.includes(privateText)&&!preview.includes(a.account));
  assert.throws(()=>review('preview',id,path),/EEXIST/);
  review('reject',id);assert.throws(()=>review('approve',id));
  const rejected=read(a).entries[0];assert.equal(rejected.state,'rejected');
  assert.equal(rejected.name,null);assert.equal(rejected.detail,null);
  assert.ok(!JSON.stringify(read(a)).includes(privateText));assert.equal(read(b).feed.length,0);
  const ids=[1,2,3,4,5].map(i=>approve(a,i));
  assert.equal(read(b).pages,2);assert.equal(page(b,start,2).feed.length,1);
  assert.deepEqual(Object.keys(read(b).feed[0]).sort(),['detail','element','name','submitted']);
  assert.equal(read(a).feed.length,0);assert.equal(read(a).approved,5);
  store.blockFriend(b.account,a.account);assert.equal(read(b).pages,1);assert.deepEqual(read(b).feed,[]);
  assert.equal(read(c).feed.length,4);store.unblockFriend(b.account,a.account);
  store.blockFriend(a.account,b.account);assert.deepEqual(read(b).feed,[]);assert.equal(read(a).approved,5);
  reject(()=>withdraw(b,ids[0]),'POST');withdraw(a,ids[0]);assert.equal(read(a).approved,4);
  assert.equal(read(c).pages,1);assert.throws(()=>host('approve',ids[0]));
  for(const removed of [id,ids[0]]){
    const row=db.prepare('SELECT name,detail FROM skill_topic_posts WHERE id=?').get(removed);
    assert.deepEqual([row.name,row.detail],[null,null]);
  }
  assert.ok(!JSON.stringify(db.prepare('SELECT receipt FROM skill_topic_actions').all()).includes(privateText));
});

test('精灵技能 · 按合格条数取前三，第三并列须点名，第四多次投稿只获一份 300',t=>{
  const {a,b,c,d,e,read,at,approve,board,seal,host,post,withdraw,claim,db,send,form}=setup(t);
  const authors=[a,b,c,d,e],designs=authors.map((p,i)=>Array.from({length:[4,3,2,2,1][i]},(_,k)=>approve(p,k)));
  const waiting=post(e,9);const top=[4,3,2];
  assert.deepEqual(read(e).board,{final:false,top,tied:true,at:null,policy:null});
  for(const p of authors){
    assert.equal(read(p).coins,0);assert.equal(read(p).winner,false);assert.equal(read(p).ready,false);
    reject(()=>claim(p),'WAIT');
  }
  assert.throws(()=>seal('stack'),/6 月 14/);at(end);
  assert.throws(()=>seal('stack'),/待评/);host('reject',waiting);
  const plan=board(),ref=i=>plan.ranking.find(r=>r.posts.includes(designs[i][0])).author;
  assert.equal(plan.needed,1);assert.deepEqual([...plan.candidates].sort(),[ref(2),ref(3)].sort());
  assert.ok(plan.automatic.includes(ref(0))&&plan.automatic.includes(ref(1)));
  assert.throws(()=>seal('unknown',ref(3)));
  for(const choices of [[],[ref(4)],[ref(0)],[ref(2),ref(3)]])assert.throws(()=>seal('stack',...choices));
  assert.equal(db.prepare('SELECT count(*) n FROM skill_topic_awards').get().n,0);
  const stale=form(a,'claim');
  const final=seal('stack',ref(3));assert.deepEqual(final.winners,[ref(0),ref(1),ref(3)]);
  assert.deepEqual({...host('periods')[0]},{period:start,pending:0,sealed:end});
  assert.deepEqual(board(),final);assert.deepEqual(seal('stack',ref(3)),final);
  assert.throws(()=>seal('single',ref(3)));assert.throws(()=>seal('stack',ref(2)));
  assert.equal(a.profile().coins,3000);reject(()=>send(a,stale),'STALE');
  const balances=[5300,5300,300,5300,300];
  for(const [i,p] of authors.entries()){
    const v=read(p);assert.equal(v.coins,balances[i]);assert.ok(v.ready);
    assert.equal(v.winner,balances[i]===5300);
    assert.equal(v.board.at,end);assert.ok(v.board.final);
    assert.equal(v.approved,designs[i].length);assert.equal(v.board.policy,'stack');
    const won=claim(p);
    assert.equal(won.profile.coins,3000+balances[i]);assert.equal(won.receipt.coinsBefore,3000);
    assert.equal(won.receipt.coinsAfter,won.profile.coins);assert.equal(won.receipt.coins,balances[i]);
    assert.equal(won.skillTopic.ready,false);assert.deepEqual(won.skillTopic.claim,won.receipt);
    reject(()=>claim(p),'CLAIMED');
  }
  assert.equal(db.prepare('SELECT count(*) n FROM skill_topic_awards WHERE winner=1').get().n,3);
  withdraw(d,designs[3][0]);assert.deepEqual(board(),final);assert.deepEqual(read(d).board.top,top);
  assert.equal(read(d).entries.length,1);assert.equal(read(d).approved,2);assert.equal(read(d).winner,true);
  assert.equal(read(c).winner,false);assert.equal(read(e).coins,300);
  assert.equal(db.prepare('SELECT count(*) n FROM mask_topic_awards').get().n,0);
});

test('精灵技能 · 四人同分需选三人，封榜途中撤下的稿件不得按旧榜发奖',t=>{
  const {a,b,c,d,approve,at,board,seal,host,withdraw,read,claim}=setup(t);
  const ids=[a,b,c,d].map(p=>approve(p));at(end);
  const plan=board();assert.equal(plan.needed,3);assert.deepEqual(plan.automatic,[]);
  const [first,second,third]=plan.candidates;
  assert.throws(()=>seal('single',first,second,first));assert.throws(()=>seal('single',second));
  withdraw(d,ids[3]);assert.equal(board().tied,false);assert.equal(board().needed,0);
  assert.throws(()=>host('seal',String(start),plan.digest,'single',first,second,third),/变化/);
  assert.throws(()=>seal('single',first));seal('single');
  reject(()=>claim(d),'EMPTY');assert.equal(read(d).approved,0);
  for(const p of [a,b,c]){
    assert.ok(read(p).winner);assert.equal(read(p).coins,5000);assert.equal(claim(p).profile.coins,8000);
  }
});

test('精灵技能 · 评阅、场景、会话和站台变动后重读，提交和异期领取可按原单核对',t=>{
  const {a,b,at,read,page,draft,renew,form,send,host,seal,pause,store,actors,db}=setup(t);
  const req=draft(a),moved=draft(a,1);
  reject(()=>send(b,req),'ROOM');a.visit('4',20);reject(()=>send(a,req),'ROOM');
  reject(()=>send(a,{...req,scene:'4',server:20}),'STALE');a.visit('1');
  const live=actors.get(a.account);actors.delete(a.account);reject(()=>send(a,req),'ROOM');
  actors.set(a.account,live);pause(true);reject(()=>send(a,req),'PAUSE');pause(false);
  const saved=send(a,req);reject(()=>send(a,moved),'STALE');
  const waiting=form(a,'withdraw',{id:saved.receipt.id});
  host('approve',saved.receipt.id);reject(()=>send(a,waiting),'STALE');
  const old=draft(a,2);renew(a);reject(()=>send(a,old),'STALE');
  assert.ok(send(a,req).replayed);assert.equal(read(a).entries.length,1);
  at(end);seal('single');at(next);
  assert.deepEqual(read(a).periods,[{period:start,claimed:false,ready:true}]);
  const previous=page(a),pay=form(a,'claim',{},previous);
  assert.equal(previous.board.policy,'single');assert.equal(previous.coins,5000);
  const paid=send(a,pay);assert.equal(paid.profile.coins,8000);
  assert.deepEqual(read(a).periods,[{period:start,claimed:true,ready:false}]);
  db.prepare("UPDATE users SET profile=json_set(profile,'$.coins',777) WHERE account=?").run(a.account);
  renew(a);pause(true);
  const again=store.skillTopicAction(a.account,pay,a.context);
  assert.ok(again.replayed);assert.equal(again.profile.coins,777);assert.deepEqual(again.receipt,paid.receipt);
  assert.equal(again.skillTopic.claim.coinsAfter,8000);assert.equal(read(a).entries.length,0);
  assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[]);
});

test('精灵技能 · 评榜和写收据失败全退，余额不足以容纳红包时原资格保留',t=>{
  const {a,b,at,host,board,approve,read,db,form,seal,send}=setup(t);
  approve(a);approve(b);at(end);
  db.exec("CREATE TRIGGER stop_seal AFTER INSERT ON skill_topic_awards BEGIN SELECT RAISE(ABORT,'中断封榜'); END;");
  assert.throws(()=>seal('stack'),/中断封榜/);
  assert.equal(board().final,false);assert.equal(read(a).ready,false);
  assert.equal(db.prepare('SELECT count(*) n FROM skill_topic_awards').get().n,0);
  db.exec('DROP TRIGGER stop_seal');seal('stack');
  const money=n=>db.prepare("UPDATE users SET profile=json_set(profile,'$.coins',?) WHERE account=?").run(n,a.account);
  const body=form(a,'claim');money(999994701);reject(()=>send(a,body),'LIMIT');
  assert.equal(read(a).ready,true);assert.equal(read(a).claim,null);
  money(999994700);
  db.exec("CREATE TRIGGER stop_award AFTER INSERT ON skill_topic_actions BEGIN SELECT RAISE(ABORT,'中断领取'); END;");
  assert.throws(()=>send(a,body),/中断领取/);
  assert.equal(a.profile().coins,999994700);assert.equal(read(a).ready,true);
  db.exec('DROP TRIGGER stop_award');
  assert.equal(send(a,body).profile.coins,1000000000);assert.ok(send(a,body).replayed);
  assert.equal(host('board',String(start)).winners.length,2);
});

test('精灵技能 · 同分跨两个名额，封榜后下架不改资格，重开存档只核对同一张原单',t=>{
  const {a,b,c,d,at,approve,withdraw,board,seal,form,send,actors,filename,now,read}=setup(t);
  approve(a,1);approve(a,2);
  const posts=[b,c,d].map(p=>approve(p));at(end);
  const plan=board(),refs=posts.map(id=>plan.ranking.find(r=>r.posts.includes(id)).author);
  assert.equal(plan.needed,2);assert.throws(()=>seal('single',refs[0]));
  const final=seal('single',refs[2],refs[0]);
  assert.deepEqual(seal('single',refs[0],refs[2]),final);
  withdraw(b,posts[0]);assert.equal(read(b).entries.length,0);
  assert.equal(read(b).approved,1);assert.equal(read(c).winner,false);
  const req=form(b,'claim'),paid=send(b,req);assert.equal(paid.profile.coins,8000);
  const reopened=createStore({filename,now,getLiveActor:(account,{sessionId})=>{
    const actor=actors.get(account);return actor?.sessionId===sessionId?actor:null;
  }});
  try{
    const replay=reopened.skillTopicAction(b.account,req,b.context);
    assert.equal(replay.replayed,true);assert.deepEqual(replay.receipt,paid.receipt);
    assert.equal(replay.profile.coins,8000);
    reject(()=>reopened.skillTopicAction(b.account,form(b,'claim'),b.context),'CLAIMED');
  }finally{reopened.close();}
});

test('精灵技能 · 推推 API 按会话和来源核实，并行投稿和领取都只落一笔，不改变实战技能',async t=>{
  const x=setup(t),{store,a,b,read,at,draft,form,renew,host,seal,db}=x;
  const before=store.getSpirits(a.account).spirits,other=store.getMaskTopic(a.account,a.context).maskTopic;
  const api=await activityApi(t,x),path='tuitui/skills',post=(p,body)=>api(p,path+'/action',body);
  const order=draft(a);
  assert.equal((await api(null,path)).status,401);assert.equal((await post(null,order)).status,401);
  assert.equal((await api(a,path+'?period='+start)).status,400);
  assert.equal((await api(a,path+'/action',order,'https://example.invalid')).status,403);
  assert.equal((await api(a,path)).skillTopic.ticket,order.ticket);
  for(const body of [{action:'read',period:start,page:0},{action:'read',period:start,page:1,account:b.account},
    {action:'approve',id:randomUUID()},{...order,approved:true},{...order,claim:true}])
    assert.equal((await post(a,body)).status,400);
  const posted=await Promise.all([post(a,order),post(a,order)]);
  assert.deepEqual(posted.map(r=>r.replayed).sort(),[false,true]);
  assert.deepEqual(posted[0].receipt,posted[1].receipt);assert.equal(read(a).entries.length,1);
  host('approve',posted[0].receipt.id);
  assert.equal((await post(b,{action:'read',period:start,page:1})).skillTopic.feed.length,1);
  assert.deepEqual(store.getMaskTopic(a.account,a.context).maskTopic,other);
  assert.deepEqual(store.getSpirits(a.account).spirits,before);
  at(end);seal('stack');renew(a);
  const claim=form(a,'claim'),results=await Promise.all([post(a,claim),post(a,{...claim,requestId:randomUUID()})]);
  assert.deepEqual(results.map(r=>r.status).sort(),[200,409]);
  const won=results.find(r=>r.status===200);
  assert.equal(won.receipt.coins,5300);assert.equal(won.profile.coins,8300);
  const again=await post(a,{...claim,requestId:won.receipt.requestId});
  assert.ok(again.replayed);assert.equal(again.profile.coins,8300);
  assert.equal(b.profile().coins,3000);
  assert.equal(db.prepare('SELECT count(*) n FROM skill_topic_actions').get().n,2);
  assert.equal(db.prepare('SELECT count(*) n FROM skill_topic_awards WHERE receipt IS NOT NULL').get().n,1);
});
