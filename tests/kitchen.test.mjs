import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {activityApi,sceneActivity} from './helpers/scene-activity.mjs';
import {adjacent,deal,findSwap,matches,resolveSwap} from '../server/kitchen-board.mjs';

function base(t,options={}){
  const x=sceneActivity(t,options),a=x.player('餐厅学徒','coffee2');
  const view=()=>x.store.getKitchen(a.account,a.context).kitchen;
  const make=(action,extras={},m=view())=>({action,requestId:randomUUID(),expectedRevision:m.revision,
    server:m.server,scene:m.scene,...extras});
  const run=b=>x.store.kitchenAction(a.account,b,a.context);
  const send=(act,extras)=>run(make(act,extras));
  const move=()=>{
    x.tick(270);const r=view().round,[i,j]=findSwap(r.cells);
    return make('swap',{a:i,b:j,roundId:r.id});
  };
  const pack=()=>send('pack',{roundId:view().round.id});
  return {...x,a,view,make,run,send,move,pack};
}

test('快餐对对碰：不许首尾跨行，十字交点算一份，掉落连消后没有预成三连或死局',()=>{
  assert.ok(adjacent(8,0)&&adjacent(56,57)&&adjacent(63,62));
  for(const pair of [[7,8],[0,9],[8,8],[-1,0],[0,'1'],[63,64],[1.5,2.5]])assert.equal(adjacent(...pair),false);
  const cross=Array.from({length:64},(_,i)=>(i%8+Math.floor(i/8))%5);
  for(const i of [1,8,9,10,17])cross[i]=6;
  assert.deepEqual(matches(cross).sort((a,b)=>a-b),[1,8,9,10,17]);
  let s=3968;
  const rng=n=>(s=s*16807%2147483647)%n;
  let chain=false;
  for(let i=0;i<75;i++){
    const cells=deal(rng),copy=cells.slice();
    assert.equal(matches(cells).length,0);
    const [a,b]=findSwap(cells),r=resolveSwap(cells,a,b,rng);
    assert.deepEqual(cells,copy);
    assert.equal(matches(r.board).length,0);
    assert.ok(findSwap(r.board));assert.ok(r.board.every(n=>n>=0&&n<5));
    const hist=[0,0,0,0,0];
    for(const f of r.frames)for(const pos of f.hit)hist[f.cells[pos]]++;
    assert.deepEqual(r.gains,hist);
    if(r.frames.length>1)chain=true;
  }
  assert.equal(chain,true);
});

test('咖啡馆二楼：食材模式与盒币票分开；同一场重复点击、重连、结算和工作流 1036',async t=>{
  const x=base(t),{a,store}=x,req=await activityApi(t,x);
  a.mission('1036',2);const coins=a.profile().coins;
  const old=store.startReward(a.account,'supperzzle');
  const send=b=>req(a,'kitchen/action',b);
  const before=await req(a,'kitchen');assert.equal(before.status,200);assert.equal(before.kitchen.revision,0);
  const start=x.make('start'),round=await send(start);
  assert.equal(round.status,200);assert.equal((await send(start)).replayed,true);
  assert.deepEqual((await req(a,'kitchen')).kitchen.round,round.kitchen.round);
  const m=x.move();
  const pair=await Promise.all([send(m),send(m)]);
  assert.equal(pair.filter(p=>p.replayed).length,1);
  assert.deepEqual(pair[0].receipt,pair[1].receipt);assert.equal(pair[0].status,200);
  assert.equal(pair[0].profile,undefined);
  const r=x.view().round;assert.deepEqual(r.gains,pair[0].receipt.gains);
  const [i,j]=findSwap(r.cells);
  assert.equal((await send(x.make('swap',{a:i,b:j,roundId:r.id}))).code,'KITCHEN_FAST');
  assert.equal((await send({...m,requestId:randomUUID()})).code,'KITCHEN_CHANGED');
  x.tick(180000);
  assert.equal((await send(x.move())).code,'KITCHEN_END');
  const pack=x.make('pack',{roundId:r.id}),done=await send(pack);
  assert.equal(done.status,200);assert.equal(done.receipt.advanced,true);assert.equal(a.progress().step,4);
  assert.equal(done.profile.account,a.account);
  assert.equal((await send(pack)).replayed,true);
  assert.equal(x.view().round,null);assert.deepEqual(x.view().ingredients.slice(0,5).map(f=>f.n),r.gains);
  assert.equal((await send({...pack,requestId:randomUUID()})).code,'KITCHEN_CHANGED');
  assert.equal(a.profile().coins,coins);
  assert.equal(store.claimReward(a.account,old.ticket,21).reward.coins,21);
  assert.equal(a.profile().coins,coins+21);
});

test('拒绝跨账号、非相邻、客户端报价、串服错场、离线、旧会话和没有开始记录的结算',async t=>{
  const x=base(t),{a,send,view}=x,b=x.player('临桌小客人','coffee2');
  const req=await activityApi(t,x),act=body=>req(a,'kitchen/action',body);
  assert.equal((await req(null,'kitchen')).status,401);
  assert.equal((await req(a,'kitchen?q=1')).status,400);
  assert.equal((await req(a,'kitchen/action',x.make('start'),'https://other.invalid')).status,403);
  send('start');const play=x.move();
  assert.equal((await act(x.make('start'))).code,'KITCHEN_ACTIVE');
  assert.equal((await act(x.make('pack',{roundId:play.roundId}))).code,'KITCHEN_EMPTY');
  for(const bad of [{a:7,b:8},{price:9},{coins:30},{gains:[7,7]},{roundId:1234},{a:'1'},{expectedRevision:-1},{action:'constructor'}])
    assert.equal((await act({...play,...bad})).code,'KITCHEN_INPUT');
  assert.equal((await act({...play,roundId:randomUUID()})).code,'KITCHEN_ROUND');
  assert.equal((await req(b,'kitchen/action',{...play,expectedRevision:0})).code,'KITCHEN_ROUND');
  const cells=view().round.cells;
  const i=cells.findIndex((_,n)=>n%8!==7&&!resolveSwap(cells,n,n+1));
  assert.ok(i>=0);
  assert.equal((await act({...play,a:i,b:i+1})).code,'KITCHEN_MISS');
  assert.equal(view().revision,play.expectedRevision);
  a.visit('coffee2',2);assert.equal(view().otherServer,1);assert.equal(view().round,null);
  assert.equal((await act({...play,server:2})).code,'KITCHEN_ROUND');
  a.visit('nongshe');assert.equal((await act(play)).code,'KITCHEN_SCENE');
  assert.equal((await act(x.make('cook',{id:'12070'}))).code,'KITCHEN_STOCK');
  a.visit('inn');assert.equal((await act(x.make('sell',{id:'12069'}))).code,'KITCHEN_MEAL');
  a.visit('coffee2');x.actors.get(a.account).sessionId='old';
  assert.equal((await act(play)).code,'KITCHEN_SCENE');
  x.actors.delete(a.account);assert.equal((await req(a,'kitchen')).code,'KITCHEN_SCENE');
  a.visit('coffee2');assert.equal((await act(play)).status,200);
  const r=await act({...play,roundId:randomUUID()});assert.equal(r.code,'KITCHEN_CONFLICT');
  x.tick();a.mission('1036',2);
  assert.equal(x.pack().receipt.advanced,false);assert.equal(a.progress().step,3);
});

test('食品加工机 → 潜水客栈：实玩消除，配方精确扣除，交餐只记一次，超额和钱包上限回滚',async t=>{
  const x=base(t),{a,send,view}=x,updates=[];
  const req=await activityApi(t,x,{onProfile:p=>updates.push(p.account)});
  const coins=a.profile().coins;
  send('start');
  for(let i=0;i<600&&view().round.gains.some(n=>n<7);i++)x.run(x.move());
  const r=x.pack();assert.ok(r.receipt.gains.every(n=>n>=7));
  a.visit('nongshe');const before=view().ingredients.map(f=>f.n);
  const cook=x.make('cook',{id:'12071'});
  assert.equal(x.run(cook).receipt.name,'四宝盘盘');assert.equal(x.run(cook).replayed,true);
  send('cook',{id:'12070'});
  assert.deepEqual(view().ingredients.map(f=>f.n),before.map((n,i)=>n-[7,7,7,4,7,0,0,0][i]));
  assert.deepEqual(view().recipes.map(v=>v.n),[1,1,0]);
  a.visit('inn');
  const body=x.make('sell',{id:'12071'});
  const pair=await Promise.all([req(a,'kitchen/action',body),req(a,'kitchen/action',body)]);
  assert.equal(pair.filter(v=>v.replayed).length,1);
  assert.deepEqual(updates,[a.account]);
  assert.equal(pair[0].receipt.coins,20);assert.equal(a.profile().coins,coins+20);
  const seed=(name,v)=>x.db.prepare('UPDATE kitchen_stock SET data=json_set(data,?,?) WHERE account=?').run(name,v,a.account);
  seed('$.sold',10);
  assert.throws(()=>send('sell',{id:'12070'}),{code:'KITCHEN_CAP'});
  assert.equal(view().recipes[1].n,1);
  x.tick(86400000);assert.equal(view().sold,0);
  const wallet=n=>x.db.prepare("UPDATE users SET profile=json_set(profile,'$.coins',?) WHERE account=?").run(n,a.account);
  wallet(Number.MAX_SAFE_INTEGER);
  assert.throws(()=>send('sell',{id:'12070'}),{code:'BALANCE_LIMIT'});
  assert.equal(view().recipes[1].n,1);assert.equal(view().sold,0);
  wallet(coins+20);assert.equal(send('sell',{id:'12070'}).profile.coins,coins+50);
  assert.equal(view().recipes[1].n,0);
});

test('更新期间保留真实收获：过期空局可重开，有食材的旧局必须收好，过期任务凭证不再推进',t=>{
  let draining=false;
  const x=base(t,{isDeploymentDraining:()=>draining});
  x.a.mission('1036',2);x.send('start');x.tick(180000);x.send('start');x.run(x.move());
  draining=true;x.tick(90000000);
  assert.throws(()=>x.send('start'),{code:'KITCHEN_ACTIVE'});
  const r=x.pack().receipt;assert.ok(r.score>0);assert.equal(r.advanced,false);
  assert.equal(x.a.progress().step,3);
  assert.throws(()=>x.send('start'),{code:'DEPLOYMENT_DRAIN'});
});
