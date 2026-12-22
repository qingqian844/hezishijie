import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createStore} from '../server/store.mjs';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';

const day=86400000,july=Date.parse('2027-07-26T00:00:00+08:00');
function setup(t,options){
 const x=sceneActivity(t,options),{store,db}=x;
 const a=x.player('青团点心','1'),b=x.player('红豆汤','1');
 const read=(p=a)=>store.getOnlineGifts(p.account).onlineGifts.august;
 const login=(p=a)=>store.recordOnlinePresence(p.account,true);
 const enter=(at,p=a)=>{x.tick(at-x.now());login(p);};
 const order=(action='claim',p=a)=>{
  const {start,streak,day}=read(p);
  return {action,day,streak,start,server:p.profile().server,confirmed:true,requestId:randomUUID()};
 };
 const send=(body=order(),p=a)=>store.augustLoginAction(p.account,body,p.context);
 const all=()=>db.prepare('SELECT * FROM august_login_events').all();
 return {...x,a,b,read,login,enter,order,send,all};
}

test('八一日历 · 北京时间 7 月 26 日零点至 8 月 1 日最后一毫秒，七份实物和普通礼包分开',async t=>{
 const x=setup(t),{store,a,b,read,enter,order,send,all}=x;
 const call=await activityApi(t,x),post=body=>call(a,'online-gifts/august',body);
 for(let n=4;n>=1;n--)enter(july-n*day);
 enter(july-1);const old=order('start');assert.equal(read().mode,'ready');
 assert.deepEqual(all(),[]);enter(july);
 // The fixture clock has advanced many months since the winter account was created.
 Object.assign(a.context,store.createSession(a.account));a.visit('1');
 assert.throws(()=>send(old),{code:'AUGUST_LOGIN_DAY'});
 assert.equal(read().mode,'original');assert.equal(read().streak,1);
 assert.equal(store.getOnlineGifts(a.account).onlineGifts.streakDays,5);
 const current=read().day;
 const ordinary=store.claimOnlineGift(a.account,{tierId:'local-daily-login',requestId:randomUUID(),day:current});
 assert.equal(ordinary.receipt.reward.item.id,'60040001');
 const prices=[19,19,29,29,29,79,79],ids=['60040002','60040002','speed-1h','speed-1h','speed-1h','summerNutrition','summerNutrition'];
 const before=a.profile(),original=order(),replies=[];
 for(let i=0;i<7;i++){
  if(i)enter(i<6?july+i*day:july+7*day-1);
  const body=i?order():original;
  assert.equal(body.streak,i+1);
  const res=await post(body);assert.equal(res.status,200,res.code);
  const board=res.onlineGifts.august;
  assert.equal(res.replayed,false);
  assert.equal(res.receipt.prize.id,ids[i]);assert.equal(res.receipt.prize.value,prices[i]);
  assert.equal(res.receipt.prize.quantity,1);assert.equal(res.receipt.stock,[1,2,1,2,3,1,2][i]);
  assert.equal(board.slot,i+1);assert.equal(board.records.length,i+1);assert.equal(board.claimed,true);
  assert.equal(res.profile.coins,before.coins);assert.equal(res.onlineGifts.daily.claimed,i===0);
  assert.throws(()=>send(),{code:'AUGUST_LOGIN_TAKEN'});replies.push(res);
 }
 assert.equal(read(b).records.length,0);assert.equal(all().length,7);
 assert.deepEqual(a.profile().inventory.items.slice(-2),Array(2).fill(['小瓶药水','60040002',3]));
 const check=()=>{
  assert.equal(store.getFarm(a.account).farm.supplies.stock['speed-1h'],3);
  assert.equal(store.getSpirits(a.account).spirits.medicines.find(m=>m.id==='summerNutrition').count,2);
 };
 check();enter(july+7*day);assert.equal(read().mode,'closed');
 assert.throws(()=>send({...order('start'),start:null}),{code:'AUGUST_LOGIN_STALE'});
 assert.equal(read().records.length,7);
 const boot=createStore({filename:x.filename,now:x.now,getLiveActor:id=>x.actors.get(id)});
 try{
  const retry=boot.augustLoginAction(a.account,original,a.context);
  assert.equal(retry.replayed,true);assert.deepEqual(retry.receipt,replies[0].receipt);
  assert.equal(retry.onlineGifts.august.mode,'closed');
 }finally{boot.close();}
 a.visit('farm');check();
 a.visit('spiritRoom');const {egg}=store.chooseStarterEgg(a.account,'numbMonkey');
 store.spiritAction(a.account,{action:'instantHatch',eggId:egg.eggId},a.context);check();
});

test('八一日历 · 先确认才重温，按登录而非领取累计，缺席重算，跨日重试不发今天的奖励',t=>{
 const {a,read,enter,order,send,all,now}=setup(t);
 const t0=now();
 for(let i=0;i<5;i++)enter(t0+i*day);
 assert.deepEqual(all(),[]);const open=order('start'),r=send(open);
 assert.equal(r.receipt.streak,0);assert.equal(read().streak,1);assert.equal(read().slot,1);assert.equal(read().mode,'replay');
 const first=order();send(first);
 enter(t0+5*day);assert.equal(read().claimed,false);assert.equal(read().streak,2);
 const stale=order();
 enter(t0+6*day);assert.equal(send(open).replayed,true);
 assert.equal(send(first).replayed,true);assert.equal(read().claimed,false);
 assert.throws(()=>send(stale),{code:'AUGUST_LOGIN_DAY'});
 assert.equal(send().receipt.prize.id,'speed-1h');assert.equal(read().records.length,2);
 enter(t0+8*day);assert.equal(read().slot,5);assert.equal(read().streak,1);
 assert.equal(send().receipt.prize.id,'60040002');
 assert.equal(a.profile().inventory.items.filter(r=>r[1]==='60040002').length,2);
 enter(t0+11*day);assert.equal(read().mode,'closed');assert.equal(all().length,4);
});

test('八一日历 · 本人在线和登录记录缺一不可，跨站、错层、额外品种、并发和暂停保护',async t=>{
 let paused=false;
 const x=setup(t,{isDeploymentDraining:()=>paused}),{a,b,read,login,actors,store,order,send,all}=x;
 const call=await activityApi(t,x),post=(p,body)=>call(p,'online-gifts/august',body);
 const start=order('start');
 assert.equal((await post(null,start)).status,401);
 assert.equal((await post(a,start)).code,'AUGUST_LOGIN_PRESENCE');
 login();const ctx=store.createSession(a.account);
 assert.throws(()=>store.augustLoginAction(a.account,start,ctx),{code:'AUGUST_LOGIN_ROOM'});
 const actor=actors.get(a.account);actor.server=2;
 assert.equal((await post(a,start)).code,'AUGUST_LOGIN_ROOM');actor.server=1;
 assert.equal((await post(b,start)).code,'AUGUST_LOGIN_PRESENCE');
 for(const bad of [{confirmed:false},{amount:1},{itemId:'60040000'},{streak:2},{action:'pay'},{start:2}]){
  assert.equal((await post(a,{...start,...bad})).status,400);
 }
 assert.equal(all().length,0);send(start);
 const req=order();
 assert.throws(()=>send({...req,requestId:start.requestId}),{code:'AUGUST_LOGIN_CONFLICT'});
 assert.throws(()=>send({...req,streak:7}),{code:'AUGUST_LOGIN_STALE'});
 paused=true;assert.throws(()=>send(req),{code:'AUGUST_LOGIN_PAUSE'});
 assert.equal(send(start).replayed,true);paused=false;
 const results=await Promise.all([post(a,req),post(a,order())]);
 assert.deepEqual(results.map(r=>r.status).sort(),[200,409]);assert.equal(read().records.length,1);assert.equal(all().length,2);
});

test('八一日历 · 角色保存、农具数量、精灵药品溢出和收据故障均整单撤销',t=>{
 const {a,enter,send,read,order,db,store}=setup(t);
 const failOnInsert=()=>{
  const p=a.profile(),req=order(),prior=read();
  db.exec("CREATE TRIGGER rejectGift BEFORE INSERT ON august_login_events BEGIN SELECT RAISE(ABORT,'no receipt'); END");
  assert.throws(()=>send(req),/no receipt/);db.exec('DROP TRIGGER rejectGift');
  assert.deepEqual(read(),prior);assert.deepEqual(a.profile(),p);return req;
 };
 enter(july);send(failOnInsert());
 for(let i=1;i<=2;i++)enter(july+i*day);
 const farm=failOnInsert();
 assert.equal(store.getFarm(a.account).farm.supplies.stock['speed-1h'],undefined);
 send(farm);
 enter(july+3*day);
 db.prepare("UPDATE farms SET data=json_set(data,'$.supplies.stock.speed-1h',9999) WHERE account=?").run(a.account);
 assert.throws(()=>send(),{code:'FARM_SUPPLY_CAPACITY'});assert.equal(read().claimed,false);
 for(let i=4;i<=5;i++)enter(july+i*day);
 send(failOnInsert());enter(july+6*day);
 db.prepare("UPDATE spirit_state SET data=json_set(data,'$.medicines.summerNutrition',?) WHERE account=?").run(Number.MAX_SAFE_INTEGER,a.account);
 assert.throws(()=>send(),{code:'MEDICINE_LIMIT'});assert.equal(read().claimed,false);
 assert.equal(read().records.length,3);
});
