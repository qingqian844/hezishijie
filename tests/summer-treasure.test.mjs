import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createStore} from '../server/store.mjs';
import {createSpiritState} from '../server/spirit-state.mjs';
import {SPIRIT_RULES} from '../server/spirit-catalog.mjs';
import {activityApi} from './helpers/scene-activity.mjs';
import {league} from './helpers/summer-gold.mjs';

test('达人的宝藏 · 跨站十二人同分按实际收获先后定第十，屏蔽双方不露名，过零点才领奖',t=>{
 const {contestant,store,tick,now,midnight}=league(t);
 const group=Array.from({length:12},(_,i)=>contestant('飞鸟'+String.fromCharCode(65+i),i%2?20:1));
 for(const p of [...group].reverse())assert.equal(p.harvest().amount,2);
 const [last,eleven,ten]=group,top=group.at(-1);
 const current=ten.view();
 assert.deepEqual(current.scores.ties.today.mine,{place:10,amount:2});
 assert.deepEqual(eleven.view().scores.ties.today.mine,{place:11,amount:2});
 assert.equal(current.scores.ties.ready,false);
 assert.throws(()=>ten.act(ten.key()),{code:'SUMMER_GOLD_RANK'});
 store.blockFriend(eleven.a,top.a);store.blockFriend(ten.a,eleven.a);
 tick(86400000-(now()+28800000)%86400000-1);
 assert.throws(()=>ten.act({...ten.key(),day:current.day}),{code:'SUMMER_GOLD_DAY'});
 tick(1);
 const board=eleven.view().scores.ties.yesterday;
 assert.equal(board.rows.length,10);assert.equal(board.rows[0].name,null);assert.equal(board.rows[9].name,null);
 for(const r of board.rows)assert.deepEqual(Object.keys(r).sort(),['amount','mine','name','place']);
 assert.ok(!JSON.stringify(board).includes(top.a));assert.ok(!JSON.stringify(board).includes(ten.p.profile().name));
 assert.equal(ten.view().scores.ties.ready,true);assert.equal(last.view().scores.ties.ready,false);
 assert.throws(()=>eleven.act(eleven.key()),{code:'SUMMER_GOLD_RANK'});
 const cmd=ten.key(),{receipt:r}=ten.act(cmd);
 assert.equal(r.place,10);assert.equal(r.amount,2);assert.equal(r.after,1);
 assert.throws(()=>ten.act(ten.key()),{code:'SUMMER_GOLD_CLAIMED'});
 const old=top.key();midnight();
 assert.throws(()=>top.act(old),{code:'SUMMER_GOLD_DAY'});
 assert.deepEqual(ten.act(cmd).receipt,r);assert.equal(ten.view().balance,1);
});

test('达人的宝藏 · 同日多项各一把但共用一颗星，重新进站、孵化和跨日始终复用原单',t=>{
 const {store,contestant,midnight,tick,now,filename,actors}=league(t);
 const x=contestant(),{p,a,ctx,race,harvest,visit,act,key,chest,stars,view,eggs}=x;
 race();harvest();assert.equal(stars().stars,1);midnight();visit('spiritRoom',20,a);
 const saved=stars(),coins=p.profile().coins;
 assert.equal(view().scores.goggles.ready,true);assert.equal(view().scores.ties.ready,true);
 const first=key('goggles'),claim=act(first).receipt,old=chest();
 assert.throws(()=>act({...first,kind:'ties'}),{code:'SUMMER_GOLD_USED'});
 assert.equal(act(key()).receipt.after,2);
 assert.throws(()=>act(old),{code:'SUMMER_GOLD_STALE'});
 const original=chest(),r=act(original).receipt;
 assert.equal(r.serial,1);assert.equal(r.after,1);assert.equal(view().waiting.eggId,r.eggId);
 assert.throws(()=>act({...original,requestId:randomUUID()}),{code:'SUMMER_GOLD_STALE'});
 const next=act(chest()).receipt;assert.equal(next.serial,2);assert.notEqual(next.eggId,r.eggId);
 assert.equal(view().waiting.eggId,next.eggId);assert.equal(view().balance,0);
 for(const x of [r,next]){
  assert.ok(['frostDrop','fireflyTorch'].includes(x.id));
  const row=eggs().find(e=>e.eggId===x.eggId);
  assert.equal(row.id,x.id);assert.equal(row.startedAt,null);assert.equal(row.starter,false);assert.equal(row.manual,true);
 }
 assert.equal(eggs().length,2);assert.throws(()=>act(chest()),{code:'SUMMER_GOLD_KEY'});
 const pet=body=>store.spiritAction(a,body,ctx);
 pet({action:'startHatch',eggId:next.eggId});tick(SPIRIT_RULES.hatchMs);
 assert.equal(pet({action:'hatch',eggId:next.eggId}).hatched.id,next.id);
 assert.equal(view().waiting.eggId,r.eggId);
 assert.equal(stars().stars,saved.stars);assert.equal(stars().ties,saved.ties);assert.equal(stars().goggles,saved.goggles);
 assert.equal(p.profile().coins,coins);midnight();
 assert.deepEqual(act(first).receipt,claim);
 const opened=createStore({filename,now,getLiveActor:(a,c)=>c?.sessionId===actors.get(a)?.sessionId?actors.get(a):null});
 try{
  const again=opened.summerTreasureAction(a,original,ctx);
  assert.equal(again.replayed,true);assert.deepEqual(again.receipt,r);
  assert.equal(again.summerTreasure.spent,2);assert.equal(again.summerTreasure.last.eggId,next.eggId);
  assert.equal(opened.getSpirits(a).spirits.eggs.length,1);
 }finally{opened.close();}
});

test('达人的宝藏 · 按当天余额确认，先选初始精灵，满仓和晚写失败保留钥匙，恢复只发一枚',t=>{
 const {contestant,midnight,pause,db,store}=league(t);
 const {a,p,harvest,view,key,chest,act,eggs}=contestant('尚未领蛋',1,false);
 harvest();midnight();
 const freeze=(table='summer_gold_orders')=>db.exec("CREATE TRIGGER no_reward BEFORE INSERT ON "+table+" BEGIN SELECT RAISE(ABORT,'back out'); END");
 const thaw=()=>db.exec('DROP TRIGGER no_reward');
 const take=key();
 freeze();assert.throws(()=>act(take),/back out/);thaw();
 assert.equal(view().balance,0);assert.equal(view().scores.ties.ready,true);
 act(take);assert.equal(view().needsStarter,true);assert.equal(view().ready,false);
 assert.throws(()=>act(chest()),{code:'SUMMER_GOLD_STARTER'});
 store.chooseStarterSpirit(a,'seedBaby');
 const cmd=chest();pause(true);assert.throws(()=>act(cmd),{code:'SUMMER_GOLD_PAUSED'});pause(false);
 const state=createSpiritState({db,now:()=>1,one:(sql,...args)=>db.prepare(sql).get(...args),run:(sql,...args)=>db.prepare(sql).run(...args)});
 const fill=eggs=>state.write(a,{...state.read(a),eggs});
 const tray=Array.from({length:SPIRIT_RULES.maxOwned-1},()=>({eggId:randomUUID(),id:'dropBaby',manual:true,starter:false,startedAt:null,readyAt:null}));
 fill(tray);assert.equal(view().space,false);
 assert.throws(()=>act(cmd),{code:'SPIRIT_CAPACITY'});assert.equal(view().balance,1);assert.equal(view().spent,0);
 fill([]);
 const before=p.profile();freeze();assert.throws(()=>act(cmd),/back out/);thaw();
 assert.deepEqual(p.profile(),before);assert.equal(eggs().length,0);assert.equal(view().balance,1);assert.equal(view().last,null);
 const r=act(cmd);assert.equal(r.summerTreasure.balance,0);assert.equal(eggs().length,1);
 assert.equal(act(cmd).replayed,true);assert.equal(eggs().length,1);
});

test('达人的宝藏 · 访客、冒名、改日、指定奖蛋和代传名次均不发奖，两个并发请求只算一笔',async t=>{
 const g=league(t),{contestant,midnight,store,actors}=g,api=await activityApi(t,g);
 const x=contestant('夏日汽水',20),other=contestant('薄荷冰沙');
 const {a,p,harvest,key,chest,act,view,eggs}=x;
 harvest();midnight();
 const path='summer-treasure',post=cmd=>api(p,path+'/action',cmd);
 assert.equal((await api(null,path)).status,401);assert.equal((await api(p,path+'?account=x')).status,400);
 const cmd=key();assert.equal((await api(null,path+'/action',cmd)).status,401);
 assert.throws(()=>store.summerTreasureAction(a,cmd,other.ctx),{code:'SUMMER_STARS_ROOM'});
 for(const extra of [{id:'frostDrop'},{amount:100},{place:1},{kind:'__proto__'},{balance:4},{kind:'gold'},{confirmed:false},{day:-1}])
  assert.throws(()=>act({...cmd,...extra}),{code:'SUMMER_GOLD_FORM'});
 const actor=actors.get(a);
 for(const patch of [{owner:other.a},{teamId:1},{server:1},{scene:'home'}]){
  actors.set(a,{...actor,...patch});assert.throws(()=>act(cmd),{code:'SUMMER_STARS_ROOM'});
 }
 actors.set(a,actor);
 assert.throws(()=>act({...cmd,scene:'1'}),{code:'SUMMER_GOLD_ROOM'});
 assert.throws(()=>act({...cmd,server:1}),{code:'SUMMER_GOLD_ROOM'});
 async function pair(body){
  const both=await Promise.all([post(body),post(body)]);
  assert.deepEqual(both.map(i=>i.status),[200,200]);assert.deepEqual(both.map(i=>i.replayed).sort(),[false,true]);
  assert.deepEqual(both[0].receipt,both[1].receipt);return both[0];
 }
 const claimed=await pair(cmd);assert.equal(claimed.summerTreasure.balance,1);
 const open=chest();
 for(const patch of [{eggId:randomUUID()},{id:'fireflyTorch'},{price:1},{expectedBalance:'1'},{confirmed:false},{kind:'ties'}])
  assert.throws(()=>act({...open,...patch}),{code:'SUMMER_GOLD_FORM'});
 midnight();assert.throws(()=>act(open),{code:'SUMMER_GOLD_STALE'});
 const award=await pair(chest());
 assert.equal(award.receipt.after,0);assert.equal(view().spent,1);assert.equal(eggs().length,1);
 assert.equal((await api(p,path)).summerTreasure.waiting.eggId,award.receipt.eggId);
});
