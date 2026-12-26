import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {drivers} from './helpers/garage-event.mjs';
import {createStore} from '../server/store.mjs';
import {stoneCount,stoneRow,sunRaceDrop,sunWeek} from '../server/sun-stones.mjs';

const start=Date.parse('2012-08-23T00:00:00+08:00'),end=start+7*86400000;
const count=p=>stoneCount(p.profile().inventory.items);
test('日光石 · 北京时间 8 月 23 至 29 日，每个角色独立，重读同一场结果不重抽',()=>{
 for(const ms of [null,-1,NaN,start-1,end,Date.parse('2011-08-24T00:00:00Z')])assert.equal(sunWeek(ms),null);
 for(const ms of [start,end-1])assert.deepEqual(sunWeek(ms),{year:2012,start,end});
 assert.equal(sunWeek(Date.parse('2027-08-23T13:30:00+08:00')).year,2027);
 const both=new Set(),items=[stoneRow(),['日光石',12151],['日光石','12151',3,4],['月光石','12152',3]];
 assert.equal(stoneCount(items),2);
 const full=Array(10000).fill(stoneRow());let stops=0;
 for(let i=0;i<64;i++){
  const one=sunRaceDrop(start,'race-'+i,'a',items),two=sunRaceDrop(start,'race-'+i,'b',items);
  both.add(''+one.amount+two.amount);
  assert.deepEqual(sunRaceDrop(start,'race-'+i,'a',items),one);
  assert.equal(one.itemId,'12151');assert.equal(one.after,2+one.amount);
  if(one.amount){
   const r=sunRaceDrop(start,'race-'+i,'a',full);assert.equal(r.full,true);
   assert.equal(r.amount,0);assert.equal(r.after,10000);stops++;
  }
 }
 assert.equal(both.size,4);assert.ok(stops);assert.equal(full.length,10000);assert.equal(items.length,4);
 assert.equal(sunRaceDrop(end,'x','a',[]),null);
});
test('日光石 · 以冲线时刻判断，延迟读结果不丢奖，最后一毫秒与次日分开',t=>{
 for(const at of [start-1,start,end-1,end]){
  using entry=drivers(t,at-120000);
  const {a,b,now,tick,race,finish}=entry;
  const trial=race(),duration=trial.readyAt-now();finish(trial);
  tick(at-duration-now());
  const before=[count(a),count(b)];
  const target=race();assert.equal(target.readyAt,at);
  finish(target,25000);
  for(const [index,p] of [a,b].entries()){
   const mine=p.pk().history.find(r=>r.pkId===target.pkId).receipt;
   assert.equal(mine.completedAt,at);assert.equal(mine.account,p.account);
   const draw=mine.sunStone;assert.equal(!!draw,at>=start&&at<end);
   if(draw){
    assert.equal(draw.amount,sunRaceDrop(at,mine.pkId,p.account,[]).amount);
    assert.equal(draw.after,count(p));assert.equal(draw.year,2012);
   }
   assert.equal(count(p),before[index]+(draw?.amount||0));assert.equal(mine.flowers,undefined);
  }
 }
});
test('好友赛车与声望赛 · 两人的成绩和背包各自结算，零点后重开不多一颗',t=>{
 const {a,b,race,finish,store,filename,db,actors,now,tick}=drivers(t,start+280000);
 const totals=new Map([[a.account,0],[b.account,0]]);
 for(const contest of [false,true,false]){
  const match=race(20,contest);finish(match);
  for(const player of [a,b]){
   const r=player.pk().history[0].receipt,who=player.account;
   const draw=sunRaceDrop(match.readyAt,match.pkId,who,[]);
   totals.set(who,totals.get(who)+draw.amount);
   assert.equal(r.account,who);assert.equal(r.sunStone.amount,draw.amount);
   assert.equal(r.sunStone.after,totals.get(who));assert.equal(count(player),totals.get(who));
   assert.equal(player.pk().history[0].receipt.id,r.id);
   if(contest)assert.ok(r.reward);
   assert.ok(player.profile().inventory.items.filter(v=>v[1]==='12151').every(v=>v.length===3&&v[2]===3));
  }
 }
 assert.equal(db.prepare('SELECT COUNT(*) n FROM garage_pk_completions').get().n,6);
 tick(end-now()+60000);store.sweepGaragePk();
 const reopened=createStore({filename,now,getPresence:id=>actors.get(id)});
 try{
  for(const player of [a,b]){
   const current=reopened.getGaragePk(player.account);
   assert.deepEqual(current.garagePk.history.map(r=>r.receipt),player.pk().history.map(r=>r.receipt));
   assert.equal(stoneCount(current.profile.inventory.items),totals.get(player.account));
  }
 }finally{reopened.close();}
});
test('日光石 · 取消、掉线和另一方写入失败无半份奖励，恢复后仍按原场次结果结算',t=>{
 const {a,b,store,db,race,finish,actors}=drivers(t,start+86400000);
 const cancelled=race();
 store.garagePkAction(a.account,{action:'cancel',pkId:cancelled.pkId,requestId:randomUUID(),expectedVersion:a.pk().version});
 finish(cancelled);const left=race();actors.get(b.account).online=false;finish(left);
 assert.equal(count(a)+count(b),0);
 const current=race();
 db.exec(`CREATE TRIGGER broken_drive BEFORE UPDATE OF profile ON users
   WHEN OLD.account='${b.account}' BEGIN SELECT RAISE(ABORT,'broken car receipt'); END`);
 assert.throws(()=>finish(current),/broken car receipt/);
 assert.equal(db.prepare('SELECT COUNT(*) n FROM garage_pk_completions').get().n,0);
 assert.equal(count(a)+count(b),0);
 db.exec('DROP TRIGGER broken_drive');store.sweepGaragePk();store.sweepGaragePk();
 for(const p of [a,b]){
  const done=p.pk().history.filter(row=>row.receipt);assert.equal(done.length,1);
  assert.equal(count(p),sunRaceDrop(current.readyAt,current.pkId,p.account,[]).amount);
 }
});
test('七大大 · 只按 200 盒币收购普通日光石，保留其他物品和堆叠记录，重送不重复收购',t=>{
 const {a,store,db}=drivers(t,start+86400000);a.visit('volcano');
 const rows=[stoneRow(),['日光石',12151],['月光石','12152',3],['日光石','12151',3,7]];
 const p=a.profile();p.inventory.items=rows;
 db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(p),a.account);
 const read=()=>store.getOasis(a.account,a.context);
 const cmd={action:'sell',items:[{id:'12151',count:2}],requestId:randomUUID()};
 const act=()=>store.oasisAction(a.account,cmd,a.context);
 const stone=read().stock.find(v=>v.id==='12151');
 assert.equal(stone.count,2);assert.equal(stone.price,200);
 assert.equal(act().sale.coins,400);assert.equal(act().replayed,true);
 assert.equal(a.profile().coins,p.coins+400);assert.deepEqual(a.profile().inventory.items,rows.slice(2));
 assert.equal(count(a),0);
});
