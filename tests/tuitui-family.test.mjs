import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFileSync,statSync} from 'node:fs';
import {join} from 'node:path';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';
import {familyPeriod} from '../server/tuitui-family.mjs';
import {reviewFamily} from '../scripts/review-family-topic.mjs';
import {createStore} from '../server/store.mjs';

const start=Date.parse('2012-05-31T00:00:00+08:00'),day=86400000,end=start+day*7;
const cap='10083';
function setup(t,options={}){
  const x=sceneActivity(t,options),{player,tick,now,store,filename}=x;
  const at=t=>tick(t-now());
  at(start-1);
  const a=player('柳树','4'),b=player('柚子','1'),c=player('桃花','7'),d=player('银杏','4');
  at(start);
  const late=player('小黄梨','1');
  b.visit('1',20);
  const read=(q=a)=>store.getFamilyTopic(q.account,q.context).family;
  const send=(p,cmd)=>store.familyTopicAction(p.account,cmd,p.context);
  const view=(p,period=start,page=1)=>send(p,{action:'read',period,page}).family;
  const make=(p,action,other={})=>({owner:p.account,server:p.profile().server,confirmed:true,
    period:start,action,requestId:randomUUID(),...other});
  const post=(p,n=0,more={})=>make(p,'post',{tactic:'先听完再商量第'+n+'件小事',reason:'等大家心情平静后更容易沟通',publish:true,...more});
  const review=(cmd,id,output)=>reviewFamily(filename,cmd,id,output,now);
  const publish=()=>review('publish',String(start));
  const add=(p,n=0,cmd='approve')=>{
    tick();const data=send(p,post(p,n));
    review(cmd,data.receipt.id);return data.receipt.id;
  };
  const claim=p=>make(p,'claim');
  return {...x,at,a,b,c,d,late,read,send,view,make,post,review,publish,add,claim};
}

test('六一话题 · 北京零点、报名截止与本机七日重温不跨年份混算',t=>{
  const {a,b,late,read,post,send,at,view}=setup(t);
  assert.deepEqual(familyPeriod(start),{start,end,open:true,annual:true});
  assert.equal(read().eligible,true);assert.equal(read(late).eligible,false);
  assert.equal(read(b).server,20);
  at(start-1);assert.equal(read().open,false);assert.throws(()=>send(a,post(a)),{code:'FAMILY_TOPIC_CLOSED'});
  at(end-1);send(a,post(a));
  at(end);assert.equal(read().period,end);assert.equal(read().annual,false);assert.equal(read().entries.length,0);
  assert.throws(()=>send(a,post(a,2)),{code:'FAMILY_TOPIC_CLOSED'});
  send(a,post(a,2,{period:end}));assert.equal(view(a).entries.length,1);
  for(const y of [2013,2014,2016,2028]){
    const next=Date.UTC(y,4,31)-8*3600000;
    const prev=familyPeriod(next-1);assert.ok(prev.end<=next&&!prev.open);
    assert.equal(familyPeriod(next).start,next);assert.equal(familyPeriod(next).annual,true);
  }
});

test('六一话题 · 文字只交本机评审，通过后按编号跨站展示，撤回清除原文，已确认的请求不复活旧稿',t=>{
  const {a,b,tmp,db,read,send,post,review,make}=setup(t);
  const card=post(a);
  const result=send(a,card),id=result.receipt.id;
  assert.ok(!JSON.stringify(result.receipt).includes(card.tactic));
  assert.equal(read().entries[0].state,'pending');assert.equal(read(b).feed.length,0);
  assert.ok(!JSON.stringify(read(b)).includes(card.reason));
  assert.match(review('list'),new RegExp(id));
  assert.ok(!review('list').includes(card.reason));
  const file=join(tmp,'审阅.txt');review('preview',id,file);assert.equal(statSync(file).mode&511,384);
  assert.ok(readFileSync(file,'utf8').includes(card.reason));
  assert.throws(()=>review('preview',id,file));assert.throws(()=>review('preview',id,join(tmp,'x.html')));
  review('approve',id);
  const visible=read(b).feed[0];
  assert.deepEqual(Object.keys(visible).sort(),['number','reason','submitted','tactic']);
  assert.equal(visible.number,1);assert.equal(visible.tactic,card.tactic);
  assert.ok(!JSON.stringify(visible).includes(a.account));
  assert.throws(()=>send(b,make(b,'withdraw',{id})),{code:'FAMILY_TOPIC_POST'});
  assert.throws(()=>send(a,post(a)),{code:'FAMILY_TOPIC_DUPLICATE'});
  const remove=make(a,'withdraw',{id});send(a,remove);assert.equal(send(a,remove).replayed,true);
  assert.equal(read(b).feed.length,0);assert.equal(read().entries.length,0);
  const replay=send(a,card);assert.ok(replay.replayed);assert.ok(!replay.family.entries.length);
  assert.throws(()=>review('excellent',id));assert.throws(()=>review('preview',id,file));
  assert.equal(db.prepare('SELECT tactic IS NULL AND reason IS NULL AS cleared FROM family_posts WHERE id=?').get(id).cleared,1);
  assert.equal(db.prepare('SELECT count(*) AS n FROM family_actions WHERE instr(receipt,?)').get(card.reason).n,0);
});

test('六一话题 · 有效数量前三与优秀同时满足才有盒帽，第四名不递补，同分先达到的排在前面',t=>{
  const {a,b,c,d,late,at,send,post,make,add,publish,review,view,claim}=setup(t);
  for(let i=0;i<4;i++)add(a,i);
  for(let i=0;i<3;i++)add(b,i,i===0?'excellent':'approve');
  for(let i=0;i<2;i++)add(late,i,'excellent');
  for(let i=0;i<2;i++)add(c,i,'excellent');
  add(d,1,'excellent');const invalid=send(d,post(d,2)).receipt.id;
  assert.throws(()=>send(a,claim(a)),{code:'FAMILY_TOPIC_PENDING'});
  assert.throws(publish,/尚未结束/);at(end);
  assert.throws(publish,/审完/);
  review('reject',invalid);assert.ok(view(d).blocked);
  assert.equal(view(a).feed.length,4);assert.equal(view(a).pages,3);assert.equal(view(a,start,3).feed.length,3);
  assert.equal(view(a,start,30).page,3);assert.throws(()=>send(d,make(d,'withdraw',{id:invalid})));
  publish();assert.throws(publish,/已经公布/);assert.throws(()=>review('excellent',view(a).entries[0].id));
  const results=[a,b,late,c,d].map(p=>view(p).result);
  assert.deepEqual(results.map(v=>v.rank),[1,2,3,4,0]);
  assert.deepEqual(results.map(v=>v.winner),[false,true,true,false,false]);
  assert.deepEqual(results.map(v=>v.eligible),[true,true,false,true,false]);
  assert.deepEqual(view(a).winners.map(x=>[x.rank,x.total]),[[2,3],[3,2]]);
  assert.equal(view(late).result.eligible,false);assert.equal(view(c).result.excellent,true);
  assert.throws(()=>send(d,claim(d)),{code:'FAMILY_TOPIC_EMPTY'});
  for(const p of [a,b,c,late]){
    const got=send(p,claim(p));
    assert.equal(got.profile.coins,p===late?3000:3520);
    assert.equal(got.receipt.hat,p===b||p===late?cap:null);
    assert.equal(got.profile.inventory.caps.length,p===b||p===late?1:0);
  }
  send(b,make(b,'withdraw',{id:view(b).entries[0].id}));
  assert.equal(view(b).entries.length,2);assert.equal(view(b).result.total,3);
  assert.throws(()=>send(b,claim(b)),{code:'FAMILY_TOPIC_TAKEN'});
});

test('六一话题 · 响铛铛已寄售算已有，退回同款不重发。存储失败回滚、旧单复查和重启',t=>{
  const {a,b,db,at,now,actors,store,send,read,view,add,publish,claim,filename}=setup(t);
  const buy=p=>{
    db.prepare("UPDATE users SET profile=json_set(profile,'$.coins',103000) WHERE account=?").run(p.account);
    store.exchangeBoxCrystals(p.account,{quantity:100,requestId:randomUUID(),coinsPerCrystal:1000});
    store.purchase(p.account,cap,{currency:'crystals',price:99,requestId:randomUUID()});
  };
  buy(a);buy(b);add(a,0,'excellent');add(b,0,'excellent');
  at(end);publish();at(end+10*3600000);
  store.savePosition(a.account,{scene:'shichang01',server:1,visitOwner:a.account});
  const market=options=>store.fleaAction(a.account,{zone:1,requestId:randomUUID(),expectedVersion:store.getFlea(a.account,1).flea.version,...options});
  const {stall}=market({action:'rent',slot:1});
  market({action:'list',stallId:stall.stallId,category:'caps',itemId:cap,quantity:1,unitPrice:70});
  a.visit('4');
  assert.equal(a.profile().inventory.caps.length,0);assert.equal(read().dates.find(v=>v.period===start).unclaimed,true);
  const before=a.profile(),order=claim(a);
  db.exec("CREATE TRIGGER reject_final BEFORE INSERT ON family_actions BEGIN SELECT RAISE(ABORT,'receipt failed'); END");
  assert.throws(()=>send(a,order),/receipt failed/);
  assert.equal(view(a).result.claim,undefined);assert.deepEqual(a.profile(),before);
  db.exec("DROP TRIGGER reject_final");
  const got=send(a,order),paid=got.receipt;
  assert.deepEqual([paid.base,paid.bonus,paid.hat,paid.after-paid.before],[520,5000,null,5520]);
  assert.equal(got.profile.inventory.caps.length,before.inventory.caps.length);
  assert.equal(send(b,claim(b)).receipt.bonus,5000);
  assert.equal(b.profile().inventory.caps.filter(c=>c[0]===cap).length,1);
  assert.equal(read().dates.find(v=>v.period===start).unclaimed,false);
  assert.deepEqual(send(a,order).receipt,paid);
  assert.equal(store.getBoxCrystals(a.account).boxCrystals.balance,1);
  const next=createStore({filename,now,getLiveActor:k=>actors.get(k)});
  try{
    const again=next.familyTopicAction(a.account,order,a.context);
    assert.ok(again.replayed);assert.deepEqual(again.receipt,paid);assert.deepEqual(again.profile,got.profile);
  }finally{next.close();}
  assert.equal(db.prepare('PRAGMA integrity_check').get().integrity_check,'ok');
  assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[]);
});

test('六一话题 · 未确认、外来请求、改写评定、异站和重复请求都不计稿。只有领奖更新角色',async t=>{
  let paused=false;
  const x=setup(t,{isDeploymentDraining:()=>paused});
  const {a,b,db,read,post,make,send,at,publish,review,claim}=x;
  const changed=[],call=await activityApi(t,x,{onProfile:p=>changed.push(p.revision)});
  const path='tuitui/family',api=(p,cmd,site)=>call(p,path+'/action',cmd,site);
  const cmd=post(a);
  assert.equal((await call(null,path)).status,401);
  assert.equal((await call(a,path+'?account=1')).status,400);
  assert.equal((await api(a,cmd,'https://wrong.invalid')).status,403);
  assert.equal((await api(b,cmd)).status,409);
  for(const patch of [{action:'excellent'},{action:'publish'},{rank:1},{state:'approved'},{confirmed:false},{publish:false},
    {reason:cmd.tactic},{tactic:'  '},{reason:'１２３４５６７８９０'}, {tactic:'https://invalid.example'},
    {tactic:'我'.repeat(41)},{reason:'<script>'},{tactic:'一起\n冷静'},{period:'2012'},{requestId:7}]){
    assert.throws(()=>send(a,{...cmd,...patch}),{status:400});
  }
  a.visit('4',20);assert.throws(()=>send(a,cmd),{code:'FAMILY_TOPIC_ROOM'});a.visit('4');
  assert.ok(!read().entries.length);paused=true;assert.equal((await api(a,cmd)).status,503);paused=false;
  assert.throws(()=>send(a,make(a,'claim',{coins:520})),{code:'FAMILY_TOPIC_FORM'});
  const both=await Promise.all([api(a,cmd),api(a,cmd)]);
  assert.deepEqual(both.map(v=>v.replayed).sort(),[false,true]);assert.equal(read().entries.length,1);
  assert.throws(()=>send(a,{...cmd,tactic:'写一张卡片'}),{code:'FAMILY_TOPIC_CONFLICT'});
  review('excellent',both[0].receipt.id);at(end);publish();assert.equal(changed.length,0);
  const order=claim(a);
  db.prepare("UPDATE users SET profile=json_set(profile,'$.coins',999999999) WHERE account=?").run(a.account);
  assert.throws(()=>send(a,order),{code:'FAMILY_TOPIC_LIMIT'});
  assert.equal(a.profile().inventory.caps.length,0);
  db.prepare("UPDATE users SET profile=json_set(profile,'$.coins',3000) WHERE account=?").run(a.account);
  // This session was created just before the seven-day contest began.
  assert.equal((await api(a,order)).status,401);
  Object.assign(a.context,x.store.createSession(a.account));a.visit('4');
  const ok=await api(a,order);
  assert.equal(ok.status,200);assert.equal(ok.profile.coins,3520);
  assert.equal(ok.profile.inventory.caps[0][1],'响铛铛');
  paused=true;assert.equal((await api(a,order)).replayed,true);
  assert.deepEqual(changed,[ok.profile.revision]);
  assert.equal(db.prepare('SELECT count(*) AS n FROM family_actions').get().n,2);
});

test('六一话题 · 撤回可补保留名额，跨轮独立，公布过的旧结果和本人尚未审完的轮次都能回看',t=>{
  const {a,b,send,post,review,publish,at,make,read,view,claim}=setup(t);
  const posts=Array.from({length:12},(_,i)=>send(a,post(a,i)).receipt.id);
  assert.equal(read().entries.length,12);
  assert.throws(()=>send(a,post(a,13)),{code:'FAMILY_TOPIC_FULL'});
  assert.throws(()=>send(a,post(a,1,{tactic:'先听完再商量第１件小事！'})),{code:'FAMILY_TOPIC_DUPLICATE'});
  send(a,make(a,'withdraw',{id:posts.shift()}));posts.push(send(a,post(a,99)).receipt.id);
  for(const id of posts)review('approve',id);
  assert.equal(read(b).pages,3);assert.equal(view(b,start,3).feed.length,4);
  at(end);publish();assert.equal(read().dates[1].unclaimed,true);
  const next=post(a,99,{period:end});send(a,next);
  at(end+day*7);assert.equal(read().dates[1].finished,false);assert.equal(read().dates[1].period,end);
  assert.equal(view(a,end).entries[0].state,'pending');
  assert.throws(()=>view(b,end),{code:'FAMILY_TOPIC_DATE'});
  const paid=send(a,claim(a));
  assert.equal(paid.receipt.base,520);assert.equal(paid.receipt.bonus,0);assert.equal(paid.receipt.hat,null);
  assert.equal(read().dates[2].unclaimed,false);
  assert.equal(view(a).result.total,12);assert.equal(view(a).result.rank,1);
  assert.equal(view(a,end).result,null);assert.equal(read().entries.length,0);
});
