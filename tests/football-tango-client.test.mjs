import test from 'node:test';
import assert from 'node:assert/strict';
import {validDebut,validResult} from '../public/legacy/local-football-debut.js';
import {footballDesk} from './helpers/football-desk.mjs';
import {footballBook} from './helpers/football-book.mjs';

const hatId='10315',parts=['top','left','right','bottom'];
const assembly={op:'assemble',hatId,parts,confirmed:true};
function player(t){
  const f=footballBook(t);f.course();f.supply();f.dribble();
  assert.equal(f.book().stage,'assemble');return f;
}
function checked(f,args){
  const before=f.book(),body=f.body(args,before),data=f.act(body);
  assert.ok(validResult(data,body,before),args.op);
  return {before,body,data};
}
function fit(d){for(const k of '上左右下')d.press('拼探戈12'+k+'片');}
test('探戈12界面 · 核对帽架、实物、领取凭据和四片顺序，拒绝不相符的回单',t=>{
  const f=player(t);
  assert.ok(validDebut(f.state(),f.a.profile()));
  const {before,body,data}=checked(f,assembly);
  for(const edit of [{confirmed:false},{hatId:10315},{parts:[...parts].reverse()},{parts:parts.slice(1)}])
    assert.equal(validResult(data,{...body,...edit},before),false);
  for(const change of [
    r=>r.profile.inventory.caps.pop(),
    r=>r.professions.hats.find(h=>h.id===hatId).status='claimed',
    r=>r.professions.debut.hatStatus='ready',r=>r.professions.debut.stops=1,
    r=>r.professions.debut.assembled=false,
    r=>r.receipt.hatId=r.professions.debut.last.hatId='10316',
    r=>r.receipt.hatReceiptId=r.professions.debut.last.hatReceiptId=null,
    r=>r.receipt.awarded=r.professions.debut.last.awarded=false,
  ]){
    const copy=structuredClone(data);change(copy);
    assert.equal(validResult(copy,body,before),false);
  }
  const replay=f.act(body);
  assert.equal(replay.replayed,true);assert.ok(validResult(replay,body,before));
});
test('探戈12界面 · 试错、退回、再想想只改帽样，确认后仅重查同一张回单',async t=>{
  const f=player(t),d=footballDesk(f);
  const first=d.find('拼探戈12上片');
  d.press('拼探戈12右片');assert.match(d.text(),/先拼上片/);
  first.click();assert.match(d.text(),/0 \/ 4/);
  d.press('拼探戈12上片');assert.ok(d.find('拼探戈12上片').disabled);
  d.press('退回上一步');assert.match(d.text(),/0 \/ 4/);
  fit(d);d.press('再想想');assert.match(d.text(),/0 \/ 4/);
  fit(d);assert.equal(d.requests.length,0);
  const ok=d.find('确认免费打造');
  ok.click();ok.click();assert.equal(d.requests.length,1);
  const firstOrder=d.requests[0];assert.deepEqual(firstOrder.options.body.parts,parts);
  const receipt=f.act(firstOrder.options.body).receipt;
  firstOrder.reject(Error('模拟回包丢失'));await d.settle();
  d.press('核对原单');
  const again=d.requests[1];assert.deepEqual(again.options.body,firstOrder.options.body);
  again.resolve(f.act(again.options.body));await d.settle();
  assert.equal(d.accepted.length,1);assert.deepEqual(d.accepted[0].receipt,receipt);
  assert.ok(d.find('学停球第 1 招'));assert.match(d.text(),/已核对原单/);
  assert.equal(f.a.profile().inventory.caps.filter(c=>String(c[0])===hatId).length,1);
});
test('探戈12界面 · 帽架先领或旧帽是数字编号时只试拼，缺实物的旧领取记录也不重发',async t=>{
  for(const mode of ['owned','legacy','claimed']){
    const f=player(t);
    if(mode==='legacy')f.edit(p=>p.inventory.caps.push([10315,'原帽',0,'Infinity']));
    else f.act({action:'claimHat',hatId});
    if(mode==='claimed')f.edit(p=>{p.inventory.caps=p.inventory.caps.filter(c=>String(c[0])!==hatId);});
    const before=f.a.profile(),d=footballDesk(f);fit(d);
    assert.match(d.text(),/不再发帽/);assert.equal(d.find('确认免费打造'),undefined);
    d.press('确认完成试拼');
    const r=d.requests[0];r.resolve(f.act(r.options.body));await d.settle();
    assert.equal(d.accepted[0].receipt.awarded,false);
    assert.ok(d.find('学停球第 1 招'));
    assert.deepEqual(f.a.profile(),before);
  }
});
test('探戈12界面 · 试拼时帽架先领，刷新后清掉旧帽样并提示已拥有',async t=>{
  const f=player(t),d=footballDesk(f);
  fit(d);f.act({action:'claimHat',hatId});
  d.press('确认免费打造');
  const q=d.requests[0];
  assert.throws(()=>f.act(q.options.body),{code:'DEBUT_STALE'});
  q.reject(Object.assign(Error('请刷新训练册'),{status:409}));await d.settle();
  assert.equal(d.accepted.length,0);assert.equal(d.find('核对原单'),undefined);
  d.press('刷新训练册');
  d.requests[1].resolve(f.store.getProfessions(f.a.account));await d.settle();
  assert.match(d.text(),/0 \/ 4/);assert.match(d.text(),/已有探戈12/);
  fit(d);assert.equal(d.find('确认免费打造'),undefined);
  assert.ok(d.find('确认完成试拼'));assert.equal(d.requests.length,2);
});
test('首发停球界面 · 三段各看八秒，答错留题，正确回单不改变常规课和手里的帽子',async t=>{
  const f=player(t);checked(f,assembly);
  const d=footballDesk(f),old=f.state().careers,profile=f.a.profile();
  async function pick(label){
    d.press(label);
    const q=d.requests.at(-1);q.resolve(f.act(q.options.body));await d.settle();
    assert.equal(d.accepted.length,d.requests.length);
  }
  for(const [i,answer] of [2,0,1].entries()){
    await pick('学停球第 '+(i+1)+' 招');
    const a=f.book().active;
    assert.equal(a.index,i);assert.equal(a.kind,'stop');
    f.tick(7999);d.desk.tick();
    for(const label of a.choices)assert.ok(d.find(label).disabled);
    f.tick(1);d.desk.tick();
    assert.match(d.text(),/示范结束，请选一招/);
    if(!i){
      await pick(a.choices[0]);assert.match(d.text(),/圆圈/);
      assert.deepEqual(f.book().active,a);
    }
    await pick(a.choices[answer]);assert.equal(f.book().stops,i+1);
  }
  assert.match(d.text(),/停球三招都练成了/);assert.ok(d.find('查看职业帽架'));
  assert.deepEqual(f.state().careers,old);assert.deepEqual(f.a.profile(),profile);
});
