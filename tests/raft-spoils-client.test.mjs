import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {revival,claim} from './helpers/raft-revival.mjs';
import {claimParcel,validSpoils} from '../public/legacy/canvas/rafts/spoils-state.mjs';
import {boardingNote,lootReport} from '../public/legacy/canvas/rafts/spoils-desk.mjs';
const owner=p=>({account:p.account,server:p.station,scene:'beach'});
function check(p,d=p.read(),body=null){
  assert.equal(validSpoils(d,owner(p),body),true);
  return d;
}
function reject(p,d,body,...bad){
  for(const mutate of bad){
    const packet=structuredClone(d);
    mutate(packet,packet.spoils);
    assert.equal(validSpoils(packet,owner(p),body),false,String(mutate));
  }
}
test('木筏战利品客户端 · 两边四席开战、换手、获胜、无材料、入包和日后核单都认本人的真回执',t=>{
  const x=revival(t),[a,b,c,d]=x.sailors;
  c.accept();a.accept();
  for(const p of x.sailors)check(p);
  const eq=p=>check(p).spoils;
  assert.match(boardingNote(eq(c)),/已接复活猛犸象.+海葵/);
  assert.match(boardingNote(eq(d)),/今天还没接.+土贝/);
  x.start(1);
  for(const p of x.sailors)check(p);
  const r=x.fire(1);
  for(const p of x.sailors)check(p);
  assert.match(lootReport(eq(a),r),/仅参加/);
  assert.match(lootReport(eq(c),r),/赢得海葵/);
  assert.match(lootReport(eq(d),r),/赢得土贝/);
  const q=claimParcel(eq(c),randomUUID());
  assert.deepEqual(q,{...claim(c),requestId:q.requestId});
  check(c,c.post(q),q);assert.match(lootReport(eq(c),r),/已放入背包/);
  x.clear();c.go('beach',2);x.tick(86400000);check(c);
  const again={...q,action:'checkSpoils'};
  const old=check(c,c.post(again),again);
  assert.equal(old.receipt.station,1);assert.equal(old.profile.server,2);
  assert.match(boardingNote(old.spoils),/旧任务/);
});
test('木筏战利品客户端 · 错阵营、日期、资格、混入队友数据、伪造数量和已领状态全拒绝',t=>{
  const x=revival(t),[a]=x.sailors;
  a.accept();x.win();
  const d=check(a);
  reject(a,d,null,(_,s)=>s.owner='1234567',(_,s)=>s.extra=true,(_,s)=>s.camp='tuzhu',
    (_,s)=>s.station=2,(_,s)=>s.task='yes',(_,s)=>s.active='token',(_,s)=>s.match.claimed=true,
    (_,s)=>s.match.kind='token',(_,s)=>s.match.issued=false,(_,s)=>s.stock['12096']=-1,(_,s)=>s.material=false,
    (_,s)=>s.day='2026-12-29',(_,s)=>s.pending=0,(_,s)=>s.offer.day='2023-12-29',(_,s)=>s.offer.at=1e27,
    (_,s)=>s.offer.item='12094',(_,s)=>s.offer.camp='tuzhu',(_,s)=>s.offer.code=5,(_,s)=>s.offer.count=2,
    d=>d.profile=a.profile(),d=>d.serverTime=8640000000000000);
});
test('木筏战利品客户端 · 只查旧单不能充当新领取，核对本人回执、背包和修订号才接受',t=>{
  const x=revival(t),[a,b]=x.sailors;
  a.accept();x.win();const o=claim(a),d=check(a,a.post(o),o);
  reject(a,d,o,d=>d.receipt.owner=b.account,d=>d.receipt.station=2,d=>d.receipt.requestId=randomUUID(),
    d=>d.receipt.before=3,d=>d.receipt.after=0,d=>d.receipt.revision--,d=>d.receipt.camp='tuzhu',
    d=>d.receipt.item='12094',d=>d.receipt.claimedAt=0,d=>d.receipt.roomId=randomUUID(),
    d=>d.receipt.action='checkSpoils',d=>d.profile=b.profile(),d=>d.profile.revision--,d=>d.profile.server=2,
    d=>d.profile.inventory.items=[],(_,s)=>s.latest=null,(_,s)=>s.latest.revision--,(_,s)=>s.stock['12096']=0);
  assert.equal(validSpoils(d,owner(a),{...o,action:'checkSpoils'}),false);
  const later={...o,action:'checkSpoils'};
  const found=check(a,a.post(later),later);
  reject(a,found,later,d=>d.replayed=false,d=>d.receipt.at--);
});
test('木筏战利品客户端 · 独立收好、确认和只查；两条材料路、巨石阵和旧玩法仍可到达',()=>{
  const source=f=>readFileSync(new URL('../public/legacy/canvas/rafts/'+f,import.meta.url),'utf8');
  const page=source('duel.html'),desk=source('spoils-desk.mjs');
  for(const k of ['cargoBtn','cargo','cargoClose','collect','checkLoot','towerWalk','tideWalk','fossilWalk','turns','create','again']){
    assert.equal(page.split('id="'+k+'"').length,2);
  }
  assert.match(page,/上海日期/);assert.match(page,/交换提示推定/);
  assert.match(desk,/openIsland/);assert.match(desk,/travelTo/);
  for(const f of ['spoils-state.mjs','spoils-desk.mjs','loot.mjs'])
    assert.doesNotMatch(source(f),/https?:\/\/|\.swf|\bAudio\b|innerHTML|localStorage/);
});
