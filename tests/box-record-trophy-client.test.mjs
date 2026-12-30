import test from 'node:test';
import assert from 'node:assert/strict';
import {cup,valid,saved} from '../public/legacy/canvas/box-record/record-state.mjs';

const actor={account:'7061423',scene:'2',server:1};
const joined={...actor,server:20,action:'enroll',requestId:'enroll-local-759',version:1,at:1};
const original={...actor,action:'claim',requestId:'claim-local-759',version:312,at:21000,itemId:cup};
const order={...original},claim={action:'claim',ticket:'a'.repeat(32),confirmed:true,requestId:order.requestId};
const furniture=[cup,'吉尼斯纪念奖杯',0,'Infinity'];
function packet(step=6){
  const won=step===7;
  const record={...actor,openThrough:5,step,version:won?312:311,ticket:won?'b'.repeat(32):claim.ticket,
    goals:{jump:1000,zuma:2500,sweep:100,duel:3,pollen:200},
    progress:{jump:1100,zuma:3000,sweep:100,duel:3,pollen:step===5?199:200},
    series:null,history:won?[joined,original]:[joined],
    prize:{name:furniture[1],itemId:cup,full:false,held:won}};
  record.series={level:3,score:1100,sum:3000,won:true,at:520};
  return structuredClone({serverTime:22000,record,...(won?{
    replayed:false,receipt:original,profile:{...actor,revision:33,inventory:{furniture:[furniture]}}}:{})});
}

test('第五关 · 授粉必须满两百，满库保留成绩，过关与已入库分别核对',()=>{
  assert.ok(valid(packet(5),actor));assert.ok(valid(packet(6),actor));
  const full=packet(6);full.record.prize.full=true;
  assert.ok(valid(full,actor));assert.ok(!valid(packet(7),actor,full.record,claim,order));
  for(const [stage,amount]of [[5,200],[6,199],[6,201],[7,100]]){
    const r=packet(stage);r.record.progress.pollen=amount;
    assert.equal(valid(r,actor),false);
  }
  const r=packet(7);assert.ok(valid({serverTime:r.serverTime,record:r.record},actor));
  r.record.history.pop();assert.ok(!valid({serverTime:r.serverTime,record:r.record},actor));
});

test('纪念奖杯 · 领奖须有本人的确认、原票和唯一家具，不能用其他奖杯代替',()=>{
  const earlier=packet(6).record;
  assert.ok(saved(order,actor.account));assert.ok(valid(packet(7),actor,earlier,claim,order));
  for(const change of [{ticket:'e'.repeat(32)},{confirmed:false},{requestId:'old-claim-759'},{action:'enroll'}])
    assert.equal(valid(packet(7),actor,earlier,{...claim,...change},order),false);
  for(const edit of [
    d=>d.record.prize.held=false,d=>d.record.prize.itemId='local-sprint-five',
    d=>d.profile.inventory.furniture[0][0]='local-sprint-five',
    d=>d.profile.inventory.furniture.push(furniture),d=>d.profile.account='7800001',
    d=>d.record.history.reverse(),d=>d.receipt.itemId='local-sprint-five',
    d=>d.receipt.requestId=joined.requestId,d=>d.receipt.version=310]){
    const r=packet(7);edit(r);
    assert.equal(valid(r,actor,earlier,claim,order),false,String(edit));
  }
});

test('核奖原单 · 当前站刷新本人的家具，原站与原单一致，只读不重发',()=>{
  const local={...actor,server:3};
  const check={action:'check',requestId:order.requestId};
  const d=packet(7);d.replayed=true;d.profile.server=local.server;d.record.server=local.server;
  assert.ok(valid(d,local,null,check,order));
  assert.equal(valid(d,local,null,check,{...order,server:local.server}),false);
  d.replayed=false;assert.equal(valid(d,local,null,check,order),false);
  d.replayed=true;d.profile.scene='home';assert.equal(valid(d,local,null,check,order),false);
});
