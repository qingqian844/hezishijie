import {test} from 'node:test';
import assert from 'node:assert/strict';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';
import {createStore} from '../server/store.mjs';
import {yardDay} from '../server/home-growth.mjs';
import {winterCarnival} from '../server/winter-carnival.mjs';

const date=value=>Date.parse(value+'+08:00');
const start=date('2012-12-20T00:00:00'),end=date('2013-01-10T00:00:00'),day=86400000;
function winter(t,server=20){
  let draining=false;
  const h=sceneActivity(t,{isDeploymentDraining:()=>draining}),{store,actors,now,tick}=h;
  const at=when=>tick(when-now());
  at(start);
  const p=h.player('小灯笼','1'),a=p.account;
  function enter(owner=a,station=server){
    p.visit('home',station);actors.get(a).owner=owner;
    store.savePosition(a,{server:station,scene:'home',visitOwner:owner});
  }
  enter();
  const view=()=>store.getYard(a,a).yard.apple;
  const body=(wish='peace')=>({action:wish?'appleWish':'appleGift',server,day:yardDay(now()),owner:a,
    season:2012,confirmed:true,...(wish?{wish}:{})});
  const post=q=>store.yardAction(a,q,p.context);
  return {...h,p,a,enter,at,view,body,post,pause:value=>{draining=value;}};
}

test('平安果 · 北京时间十二月二十日到次年一月九日共二十一天，含延期，跨年续记，下一季独立',t=>{
  const g=winter(t),{at,post,body,view,db}=g;
  assert.equal(winterCarnival(yardDay(date('2011-12-31T12:00:00'))),null);
  at(start-1);assert.equal(view(),undefined);assert.throws(()=>post(body()),{code:'YARD_APPLE_SEASON'});
  at(start);const a=view();
  assert.deepEqual([a.season,a.first,a.last,a.need],[2012,yardDay(start),yardDay(end)-1,5]);
  assert.equal(a.last-a.first+1,21);
  const old=body();post(old);
  at(start+day-1);assert.equal(post(old).replayed,true);
  at(start+day);assert.throws(()=>post(old),{code:'YARD_NEW_DAY'});
  for(let i=1;i<=20;i++){
    at(start+i*day);const got=post(body('family'));assert.equal(got.appleReceipt.count,i+1);
    if(i===5)post(body(null));
  }
  at(end-1);assert.equal(view().days.length,21);assert.equal(view().gift.count,6);
  at(end);assert.equal(view(),undefined);assert.throws(()=>post(body()),{code:'YARD_APPLE_SEASON'});
  at(date('2013-12-20T00:00:00'));assert.deepEqual(view().days,[]);assert.equal(view().gift,null);
  assert.throws(()=>post(body()),{code:'YARD_APPLE_SEASON'});
  assert.equal(post({...body(),season:2013}).appleReceipt.count,1);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM yard_apples').get().n,23);
  assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[]);
});

test('平安果 · 可隔天许愿，第五天手动领大礼包，跨小家等级、重开、重复确认不重发',t=>{
  const g=winter(t),{a,p,at,store,view,post,body,db}=g;
  post({action:'enter',owner:a,day:yardDay(start)});
  const previous=store.getProfile(a);
  for(const [k,offset] of [0,4,11,12,20].entries()){
    at(start+offset*day);assert.throws(()=>post(body(null)),{code:'YARD_APPLE_COUNT'});
    const q=body('dream'),r=post(q),again=post(q);
    assert.deepEqual(r.homeReward,{love:1});assert.equal(again.replayed,true);assert.equal(again.homeReward,undefined);
    assert.deepEqual(again.appleReceipt,r.appleReceipt);assert.deepEqual(view().days[k],r.appleReceipt);
    assert.equal(r.profile.citizen.love,previous.citizen.love+k+1);assert.equal(r.yard.apple.gift,null);
    assert.throws(()=>post(body('family')),{code:'YARD_APPLE_DONE'});
  }
  const q=body(null),gift=post(q);
  assert.equal(gift.appleReceipt.count,5);assert.deepEqual(gift.homeReward,{leaf:20,happiness:2,redFlowers:1});
  assert.equal(gift.profile.citizen.love,previous.citizen.love+5);
  assert.equal(gift.profile.citizen.redFlowers,previous.citizen.redFlowers+1);
  assert.equal(gift.profile.citizen.happiness,previous.citizen.happiness+2);
  assert.equal(gift.profile.yardExperience,320);assert.equal(gift.profile.coins,previous.coins);
  assert.equal(gift.yard.owner.growth.level,3);assert.equal(view().days.length,5);
  assert.equal(db.prepare('SELECT count(*) n FROM home_level_events WHERE account=? AND level=3').get(a).n,1);
  const copy=createStore({filename:g.filename,now:g.now,getLiveActor:id=>g.actors.get(id)});
  try{
    const r=copy.yardAction(a,q,p.context);
    assert.equal(r.replayed,true);assert.equal(r.homeReward,undefined);
    assert.deepEqual(r.yard.apple,view());assert.deepEqual(r.profile,gift.profile);
    assert.deepEqual(r.appleReceipt,gift.appleReceipt);
  }finally{copy.close();}
  assert.equal(db.prepare('SELECT count(*) n FROM yard_apples').get().n,6);
});

test('平安果 · 拒绝多填天数、奖品、自写文本和替别人领取，来访看不到日历，换站或断开不能确认',async t=>{
  const g=winter(t,1),{p,a,post,body,enter,store,player,actors,view,db}=g;
  const b=player('小雪球','1').account;store.respondFriend(b,store.requestFriend(a,b).request.id,'accept');
  const api=await activityApi(t,g),q=body('friends'),send=v=>api(p,'yard/action',v);
  assert.equal((await api(null,'yard/action',q)).status,401);
  for(const change of [{wish:'自己的话'},{wish:1},{confirmed:1},{confirmed:false},{day:q.day+1},{season:2013},
    {server:20},{gifts:5},{reward:{coins:1000}},{wish:'__proto__'},{action:'appleGift'},{count:5},{owner:b}])
    assert.ok([400,403,409].includes((await send({...q,...change})).status));
  enter(b);assert.throws(()=>post({...q,owner:b}),{code:'YARD_APPLE_OWNER'});
  enter();actors.get(a).server=20;assert.throws(()=>post(q),{code:'YARD_LOCATION'});
  enter();actors.delete(a);assert.throws(()=>post(q),{code:'YARD_LOCATION'});
  enter();assert.equal(view().days.length,0);
  const [one,two]=await Promise.all([send(q),send(q)]);
  assert.deepEqual([one.status,two.status],[200,200]);assert.notEqual(one.replayed,two.replayed);
  assert.deepEqual(one.appleReceipt,two.appleReceipt);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM yard_apples').get().n,1);
  assert.equal(store.getYard(b,a).yard.apple,undefined);
  assert.equal(store.getYard(a,b).yard.apple,undefined);
});

test('平安果 · 收据及升级写入失败整体回滚，维护中只核对旧单',t=>{
  const g=winter(t),{at,body,post,db,store,a,view,pause}=g;
  post({action:'enter',owner:a,day:yardDay(start)});
  const q=body(),before=store.getProfile(a);
  db.exec("CREATE TRIGGER no_fruit BEFORE INSERT ON yard_apples BEGIN SELECT RAISE(ABORT,'no_fruit'); END");
  assert.throws(()=>post(q),/no_fruit/);db.exec('DROP TRIGGER no_fruit');
  assert.equal(view().days.length,0);assert.deepEqual(store.getProfile(a),before);
  const r=post(q);pause(true);assert.deepEqual(post(q).appleReceipt,r.appleReceipt);
  at(start+day);assert.throws(()=>post(body()),{code:'YARD_APPLE_PAUSED'});pause(false);
  for(let i=1;i<5;i++){at(start+i*day);post(body());}
  const old=store.getProfile(a);
  db.exec("CREATE TRIGGER no_prize BEFORE INSERT ON home_level_events BEGIN SELECT RAISE(ABORT,'no_prize'); END");
  assert.throws(()=>post(body(null)),/no_prize/);db.exec('DROP TRIGGER no_prize');
  assert.deepEqual(store.getProfile(a),old);assert.equal(view().gift,null);
  post(body(null));assert.equal(view().gift.count,5);assert.equal(db.prepare('PRAGMA integrity_check').get().integrity_check,'ok');
});
