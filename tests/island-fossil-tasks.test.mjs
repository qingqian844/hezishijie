import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createStore} from '../server/store.mjs';
import {islandItem} from '../server/island-catalog.mjs';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';

const lists={konglong:['翼龙','霸王龙','梁龙','剑龙'],tuzhu:['渡渡鸟','猛犸象','雕齿兽','欧巴宾海蝎']};
function visit(t){
  const x=sceneActivity(t,{getPresence:account=>({...x.actors.get(account),online:true,authenticated:true})});
  const p=x.player('圆盘小勇士','stonehenge');
  const camp=id=>x.store.worldBattleAction(p.account,{action:'camp-choose',camp:id,requestId:randomUUID()});
  const read=(store=x.store)=>store.getIsland(p.account,p.context).island.journal.fossils;
  const act=body=>x.store.islandAction(p.account,body,p.context);
  const stock=(...ids)=>{
    const v=p.profile();
    v.inventory.items.push(...ids.map(id=>[islandItem(id).name,id,3,1]));
    x.db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(v),p.account);
  };
  return {x,p,camp,read,act,stock};
}
const take=(piece,camp='konglong',server=1)=>({action:'fossil-accept',piece,camp,server,requestId:randomUUID()});
const drop=b=>({...b,action:'fossil-cancel',ticket:b.requestId,requestId:randomUUID()});
const revive=(f,task)=>({action:'revive',piece:f.piece,needs:f.needs,requestId:randomUUID(),...(task?{task}:{})});

test('圆盘八项任务按史料分组，甲龙、陆行鲸及异阵营化石不能冒领，取得碎片不算亲自复活',t=>{
  const {x,p,camp,read,act,stock}=visit(t);
  assert.throws(()=>act(take('12084')),{code:'ISLAND_CAMP'});
  stock('12084');
  assert.equal(read()[0].awakened,false);assert.equal(read()[0].times,0);
  for(const side of ['konglong','tuzhu']){
    camp(side);
    const here=read();
    assert.deepEqual(here.filter(f=>f.camp===side).map(f=>f.name),lists[side]);
    assert.deepEqual(here.filter(f=>!f.camp).map(f=>f.name),['甲龙','陆行鲸']);
    for(const f of here.filter(f=>f.camp!==side)){
      assert.throws(()=>act(take(f.piece,side)),{code:f.camp?'ISLAND_SIDE':'ISLAND_INPUT'});
    }
    for(const f of here.filter(f=>f.camp===side)){
      const a=take(f.piece,side),prior=p.profile();
      assert.equal(act(a).receipt.changed,false);
      assert.deepEqual(p.profile(),prior);
      assert.equal(act(a).replayed,true);assert.throws(()=>act(take(f.piece,side)),{code:'ISLAND_ACCEPTED'});
      assert.throws(()=>act({...a,piece:f.piece==='12085'?'12087':'12085'}),{code:'ISLAND_CONFLICT'});
    }
    assert.equal(read().filter(f=>f.ticket&&f.camp===side).length,4);
    for(const f of read().filter(f=>f.camp===side)){
      assert.ok(f.ticket);assert.equal(f.acceptedAt,x.now());
      assert.equal(f.awakened,false);assert.equal(f.times,0);
      assert.throws(()=>act(revive(f)),{code:'ISLAND_STALE'});
      assert.throws(()=>act(revive(f,f.ticket)),{code:'ISLAND_LACK'});
      stock(...f.needs);const body=revive(f,f.ticket);
      const r=act(body);assert.equal(r.receipt.finished,true);assert.deepEqual(r.receipt.rewards,[f.piece]);
      assert.equal(act(body).replayed,true);
      assert.throws(()=>act({...body,task:randomUUID()}),{code:'ISLAND_CONFLICT'});
      const state=read().find(row=>row.piece===f.piece);
      assert.ok(state.awakened);assert.equal(state.times,1);assert.equal(state.finishedAt,x.now());
      assert.equal(state.ticket,null);assert.equal(state.acceptedAt,null);
    }
    x.tick(86400000);
  }
  assert.equal(read().filter(f=>f.times===1).length,8);
});
test('任务能放下重接，错场、错服、换阵营及旧提交不改新任务，跨库重开保留进度',t=>{
  const {x,p,camp,act,read,stock}=visit(t);
  camp('konglong');stock('12110');
  const f=read()[6],a=take(f.piece),b=take(f.piece);
  assert.throws(()=>act({...a,camp:'tuzhu'}),{code:'ISLAND_SIDE'});
  assert.throws(()=>act({...a,ticket:randomUUID()}),{code:'ISLAND_INPUT'});
  assert.throws(()=>act({...a,server:2}),{code:'ISLAND_ROOM'});
  p.visit('dinosaur');assert.throws(()=>act(a),{code:'ISLAND_ROOM'});p.visit('stonehenge');
  act(a);const c=drop(a),before=p.profile();
  act(c);assert.equal(act(c).replayed,true);assert.deepEqual(p.profile(),before);
  act(b);assert.equal(act(c).replayed,true);assert.equal(act(a).replayed,true);
  assert.throws(()=>act(drop(a)),{code:'ISLAND_STALE'});
  assert.throws(()=>act(revive(f,a.requestId)),{code:'ISLAND_STALE'});
  assert.equal(read()[6].ticket,b.requestId);
  assert.throws(()=>camp('tuzhu'),{code:'WORLD_BATTLE_CAMP_COOLDOWN'});
  x.tick(86400000);camp('tuzhu');
  assert.throws(()=>act(drop(b)),{code:'ISLAND_SIDE'});
  const commit=revive(f,b.requestId);
  assert.throws(()=>act(commit),{code:'ISLAND_SIDE'});assert.equal(read()[6].ticket,b.requestId);
  x.tick(86400000);camp('konglong');
  const reopen=()=>{
    const another=createStore({filename:x.filename,now:x.now,getLiveActor:account=>x.actors.get(account)});
    try{return read(another)[6];}finally{another.close();}
  };
  assert.equal(reopen().ticket,b.requestId);
  x.db.exec("CREATE TRIGGER freeze_fossil BEFORE INSERT ON island_receipts BEGIN SELECT RAISE(ABORT,'frozen'); END");
  assert.throws(()=>act(commit),/frozen/);
  assert.equal(read()[6].ticket,b.requestId);assert.equal(read()[6].times,0);
  x.db.exec('DROP TRIGGER freeze_fossil');
  act(commit);assert.equal(reopen().times,1);assert.ok(reopen().awakened);
  const next=take(f.piece);act(next);stock('12110');
  assert.equal(act(commit).replayed,true);assert.equal(read()[6].ticket,next.requestId);
  act(revive(f,next.requestId));assert.equal(read()[6].times,2);
});
test('已复活过的旧档不会自动接取或追认任务，仍可用原来配方直接复活',t=>{
  const {p,x,camp,act,read,stock}=visit(t);
  camp('tuzhu');
  x.db.prepare('INSERT INTO island_awakening VALUES(?,?,?)').run(p.account,'12085',x.now());
  assert.equal(read()[1].ticket,null);assert.equal(read()[1].times,0);assert.equal(read()[1].awakened,true);
  stock('12110');
  const r=act({action:'revive',piece:'12090',requestId:randomUUID()});
  assert.deepEqual(r.receipt.rewards,['12090']);assert.equal(read()[6].times,0);
  const a=take('12085','tuzhu');act(a);assert.equal(read()[1].ticket,a.requestId);
});
test('两位玩家在同站点开圆盘，重复接受只存一份，不能替同伴交回任务',async t=>{
  const {p,x,camp,read}=visit(t);camp('konglong');
  const q=x.player('石阵小伙伴','stonehenge');
  x.store.worldBattleAction(q.account,{action:'camp-choose',camp:'konglong',requestId:randomUUID()});
  const req=await activityApi(t,x);
  const a=take('12084'),run=(actor,body)=>req(actor,'island/action',body);
  const r=await Promise.all([run(p,a),run(p,a)]);
  assert.ok(r.every(x=>x.status===200));assert.notEqual(r[0].replayed,r[1].replayed);
  assert.equal((await req(q,'island')).island.journal.fossils[0].ticket,null);
  assert.equal((await run(q,drop(a))).status,409);assert.equal(read()[0].ticket,a.requestId);
  x.actors.delete(p.account);assert.equal((await run(p,drop(a))).status,409);
});

test('任务图各自对应一个物种与一格，图鉴后两项没有擅自补归属',async t=>{
  const {read}=visit(t),{readFileSync}=await import('node:fs');
  const svg=readFileSync('public/legacy/canvas/island/fossil-cards.svg','utf8');
  const css=readFileSync('public/legacy/canvas/island/island.css','utf8');
  assert.ok(css.includes('fossil-cards.svg?v=video-455'));
  for(const f of read()){
    assert.equal(svg.includes('id="f'+f.piece+'"'),!!f.camp);
    assert.equal(css.includes('.f'+f.piece+'{'),!!f.camp);
    if(f.camp)assert.ok(svg.includes('aria-label="'+f.name+'"'));
  }
});
