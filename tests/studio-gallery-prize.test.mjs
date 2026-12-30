import test from 'node:test';
import assert from 'node:assert/strict';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';
import {review} from '../scripts/review-studio.mjs';
import {createStore} from '../server/store.mjs';

const art=n=>({action:'submit',content:[['#1190ff',4,n,16,290,415],['#fa5719',9,350,70]],forReview:true,requestId:'exhibit-paint-'+n});
const claim=(p,id)=>({action:'claimExhibit',owner:p.account,server:p.profile().server,confirmed:true,id});
const check=(p,id)=>({action:'checkExhibit',owner:p.account,id});
const fail=(fn,code)=>assert.throws(fn,{code:'STUDIO_EXHIBIT_'+code});
function actors(t,options){
  const x=sceneActivity(t,options),a=x.player(),b=x.player('画室观众');
  function draw(n,topic={},reviewAs='approve',author=a){
    const {id}=author.act({...art(n),...topic}).work;
    if(reviewAs)review(x.filename,reviewAs,id);
    return id;
  }
  const count=()=>x.db.prepare('SELECT COUNT(*) AS n FROM studio_exhibits WHERE claimed_at IS NOT NULL').get().n;
  return {...x,a,b,draw,count};
}

test('涂鸦展出 · 只让作者领取，推推推荐不会再发，核单和看画不代领',t=>{
  const {a,b,draw,count,db,now,filename}=actors(t);
  const old=a.profile().coins,id=draw(63,{},null);
  assert.equal(a.view(id).work.exhibit,undefined);
  fail(()=>a.act(claim(a,id)),'WORK');
  review(filename,'approve',id);
  const offered={amount:10,claimed:false,paidElsewhere:false};
  assert.deepEqual(a.mine()[0].exhibit,offered);
  assert.deepEqual(a.view(id).work.exhibit,offered);
  assert.deepEqual(a.act(art(63)).work.exhibit,offered);
  assert.equal(b.view(id).work.exhibit,undefined);
  assert.equal(b.read().works.find(w=>w.id===id).exhibit,undefined);
  fail(()=>b.act(claim(b,id)),'OWNER');
  fail(()=>b.act(check(a,id)),'OWNER');
  const fresh=a.act(check(a,id));
  assert.equal(fresh.receipt,null);assert.equal(fresh.replayed,false);assert.equal(count(),0);
  assert.equal(a.profile().coins,old);
  const paid=a.act(claim(a,id));
  assert.deepEqual(paid.receipt,{kind:'exhibit',owner:a.account,station:1,id,before:old,after:old+10,amount:10,claimedAt:now()});
  assert.equal(paid.replayed,false);assert.equal(paid.profile.coins,old+10);
  assert.deepEqual(paid.work.exhibit,{...offered,claimed:true});
  assert.equal(count(),1);
  assert.equal(b.view(id).work.exhibit,undefined);
  db.prepare('INSERT INTO social_blocks(actor,target,created_at) VALUES(?,?,?)').run(a.account,b.account,now());
  assert.throws(()=>b.view(id),{code:'STUDIO_MISSING'});
  fail(()=>b.act(check(b,id)),'OWNER');
  db.prepare('INSERT INTO doodle_features(work_id,featured_at) VALUES(?,?)').run(id,now());
  assert.equal(a.act(claim(a,id)).replayed,true);
  db.prepare('DELETE FROM doodle_features WHERE work_id=?').run(id);
  assert.equal(a.act(claim(a,id)).replayed,true);
  assert.equal(a.profile().coins,old+10);
});

test('涂鸦展出 · 退回、撤回、原档、示范和其他专题不产生普通奖励',t=>{
  const {a,b,draw,count,db}=actors(t);
  const old=a.profile().coins,first=draw(13);
  db.prepare('DELETE FROM studio_exhibits WHERE work_id=?').run(first);
  const rejected=draw(14,{},'reject'),removed=draw(15);a.withdraw(removed);
  const spring=draw(16,{topic:'spring'}),hat=draw(17,{topic:'olympic',hatName:'小星帽'});
  const mother=draw(18,{topic:'mother',confirmed:true});
  for(const id of [first,spring,hat,rejected,mother])assert.equal(a.view(id).work.exhibit,undefined);
  for(const id of [first,spring,hat,rejected,removed])fail(()=>a.act(claim(a,id)),'WORK');
  fail(()=>a.act(claim(a,mother)),'OWNER');
  const demo=b.read().works.find(w=>w.state==='lesson');
  assert.ok(demo);fail(()=>b.act(claim(b,demo.id)),'OWNER');
  assert.equal(count(),0);assert.equal(a.profile().coins,old);
});

test('涂鸦展出 · 撤回重投同一份画稿不可重领，另一作者和第二幅作品分别结算',t=>{
  const {a,b,draw,count}=actors(t),id=draw(44),old=a.profile().coins;
  a.act(claim(a,id));a.withdraw(id);
  fail(()=>a.act(check(a,id)),'WORK');
  const again=draw(44,{requestId:'again-wall-entry'});
  assert.deepEqual(a.view(again).work.exhibit,{amount:10,claimed:false,paidElsewhere:true});
  fail(()=>a.act(claim(a,again)),'DUPLICATE');
  const other=draw(44,{},'approve',b);
  assert.equal(b.act(claim(b,other)).receipt.amount,10);
  const next=draw(45);
  a.act(claim(a,next));assert.equal(a.profile().coins,old+20);
  assert.equal(count(),3);
});

test('涂鸦展出 · 丢回执、换站与重启只查首次余额，旧单不再改写钱包',t=>{
  const {a,draw,filename,actors:live,tick,count}=actors(t),id=draw(62);
  const first=claim(a,id),paid=a.act(first);
  tick(86400000);a.visit('paintingRoom',20);
  const later=draw(97);a.act(claim(a,later));
  fail(()=>a.act(first),'STATION');
  const reopened=createStore({filename,getLiveActor:account=>live.get(account)});
  try{
    const saved=reopened.studioAction(a.account,'paint',check(a,id),a.context);
    assert.equal(saved.replayed,true);assert.equal(saved.server,20);
    assert.deepEqual(saved.receipt,paid.receipt);
    assert.equal(saved.profile.coins,saved.receipt.after+10);
  }finally{reopened.close();}
  assert.equal(count(),2);
});

test('涂鸦展出 · 维护、满钱包、事务失败后可重领，已领回执仅供核对',t=>{
  let paused=false;
  const {a,draw,count,db}=actors(t,{isDeploymentDraining:()=>paused});
  const id=draw(35),take=claim(a,id);
  const coins=n=>db.prepare("UPDATE users SET profile=json_set(profile,'$.coins',?) WHERE account=?").run(n,a.account);
  paused=true;fail(()=>a.act(take),'PAUSE');assert.equal(count(),0);paused=false;
  coins(999999991);fail(()=>a.act(take),'FULL');assert.equal(count(),0);
  coins(999999990);
  db.exec("CREATE TRIGGER rollback_exhibit BEFORE UPDATE OF profile ON users BEGIN SELECT RAISE(ABORT,'failed-exhibit'); END");
  assert.throws(()=>a.act(take),/failed-exhibit/);
  db.exec("DROP TRIGGER rollback_exhibit");
  assert.equal(count(),0);assert.equal(a.profile().coins,999999990);
  const reward=a.act(take);assert.equal(reward.profile.coins,1_000_000_000);
  paused=true;
  assert.deepEqual(a.act(check(a,id)).receipt,reward.receipt);
  assert.equal(count(),1);
});

test('涂鸦展出 · HTTP 验证身份与确认，核单不发钱，并发确认只付一次',async t=>{
  const x=actors(t),{a,b,draw,count}=x,id=draw(102);
  const request=await activityApi(t,x),body=claim(a,id);
  const send=(data,p=a)=>request(p,'paint/action',data);
  for(const bad of [{...body,amount:50},{...body,confirmed:false},{...check(a,id),confirmed:true},
    {...check(a,id),server:1},{...body,owner:b.account},{...body,server:2}]){
    assert.ok((await send(bad)).status>=400);
  }
  assert.ok((await request(a,'story/action',body)).status>=400);
  assert.ok((await send(body,b)).status>=400);assert.equal(count(),0);
  assert.equal((await send(check(a,id))).receipt,null);
  const list=await Promise.all([send(body),send(body)]);
  for(const result of list)assert.equal(result.status,200);
  assert.deepEqual(list.map(r=>r.replayed).sort(),[false,true]);
  assert.deepEqual(list[0].receipt,list[1].receipt);
  assert.equal(count(),1);
  assert.equal(a.profile().coins,list[0].receipt.before+10);
  a.visit('book');assert.ok((await send(body)).status>=400);
});
