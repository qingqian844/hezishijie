import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';
import {fleaItemDescriptor} from '../server/flea-catalog.mjs';
import counter from './helpers/scene-counter.cjs';
import * as RedCourse from '../public/legacy/canvas/red-run/course.mjs';
import {buildCourse,replay} from '../public/legacy/canvas/red-run/course.mjs';

const path='red-run/action';
const moves=ticket=>buildCourse(ticket).map(column=>column.indexOf('gold'));
const finish=({ticket},lanes=moves(ticket))=>({action:'finish',requestId:randomUUID(),ticket,lanes});
const open=({seal})=>({action:'open',requestId:randomUUID(),ticket:seal});
function setup(t){
  const x=sceneActivity(t),p=x.player('送福','newYearPlaza'),{store,db}=x;
  const get=()=>store.getRedRun(p.account,p.context).race;
  const act=cmd=>store.redRunAction(p.account,cmd,p.context);
  const patch=(params)=>{
    const profile=p.profile();
    if(params.items)profile.inventory.items=params.items;
    if(params.coins!==undefined)profile.coins=params.coins;
    db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(profile),p.account);
  };
  return {...x,p,get,act,patch};
}

test('跑跑小红包 · 每张路线能全收，落后一步可以追，不允许切两条道或撞倒后继续',()=>{
  for(let i=0;i<600;i++){
    const ticket=randomUUID().replaceAll('-',''),course=buildCourse(ticket);
    assert.equal(course.length,12);
    assert.ok(course.every(row=>row.length===3&&new Set(row).size===3&&row.includes('gold')&&row.includes('fire')));
    const path=moves(ticket);
    assert.ok(path.every((n,k)=>Math.abs(n-(path[k-1]??1))<=1));
    assert.equal(replay(ticket,path).won,true);
    assert.equal(replay(ticket,path).gold,12);
    assert.equal(replay(ticket,path.slice(0,7)).won,false);
  }
  const ticket='abc'.padStart(32,'2'),course=buildCourse(ticket);
  const bad=course.map(row=>row.indexOf('fire'));
  for(const invalid of [[0,2],[2,0],['1'],[1.2],[-1],Array(5),null,moves(ticket).concat(1),bad])
    assert.equal(replay(ticket,invalid),null);
  assert.equal(replay(null,[]),null);
});

test('跑跑小红包 · HTTP 只认本人的当日路线，同场并发发一份；全服共用当日次数，收据重试不扣两次',async t=>{
  const x=setup(t),{p,get,player,tick,actors}=x,mate=player('同队','newYearPlaza'),events=[];
  const send=await activityApi(t,x,{onProfile:p=>events.push(p.revision)});
  const a=get(),b=finish(a),balance=p.profile().coins;
  assert.equal((await send(null,'red-run')).status,401);
  assert.equal((await send(p,'red-run?score=50')).status,400);
  assert.equal((await send(p,'red-run')).race.ticket,a.ticket);
  assert.equal((await send(p,path,b,'https://somewhere.invalid')).status,403);
  assert.equal((await send(mate,path,b)).status,409);
  for(const patch of [{lanes:[]},{lanes:[2,0]}, {lanes:[1,2,3]}, {amount:999},{action:'open'},{changed:true},{requestId:null}]){
    assert.equal((await send(p,path,{...b,...patch})).status,400);
  }
  assert.deepEqual(events,[]);
  const both=await Promise.all([send(p,path,b),send(p,path,b)]);
  assert.equal(both.filter(q=>q.replayed).length,1);
  assert.ok(both.every(q=>q.status===200&&q.race.stock===1&&q.race.claimed&&q.receipt.gold===12));
  const alternative=b.lanes.slice();
  alternative[11]=b.lanes[11]===1?(b.lanes[10]===2?2:0):1;
  assert.ok(replay(b.ticket,alternative).done);
  assert.equal((await send(p,path,{...b,lanes:alternative})).status,409);
  assert.equal((await send(p,path,finish(get()))).receipt.changed,false);
  assert.equal(events.length,1);assert.equal(p.profile().coins,balance);
  assert.equal(fleaItemDescriptor('items',p.profile().inventory.items[0]),null);
  assert.equal(mate.profile().inventory.items.length,0);
  p.visit('newYearPlaza',2);assert.equal((await send(p,path,b)).status,409);
  assert.equal(get().claimed,true);assert.equal((await send(p,path,finish(get()))).receipt.changed,false);
  const previous=finish(get());
  tick(13*3600000);
  assert.equal(get().claimed,false);
  assert.equal((await send(p,path,previous)).status,409);
  assert.equal((await send(p,path,finish(get()))).race.stock,2);
  p.visit('1');assert.equal(get().ticket,null);
  assert.equal((await send(p,path,previous)).status,409);
  const sealed=open(get());
  const first=await send(p,path,sealed);assert.equal(first.receipt.coins,10);
  assert.equal(first.race.stock,1);assert.equal(first.profile.coins,balance+10);
  assert.equal((await send(p,path,sealed)).replayed,true);
  assert.equal((await send(p,path,{...sealed,requestId:randomUUID()})).status,409);
  assert.equal((await send(p,path,open(get()))).race.stock,0);
  assert.equal(p.profile().coins,balance+20);assert.equal(events.length,4);
  actors.get(p.account).sessionId='away';assert.equal((await send(p,'red-run')).status,409);
});

test('跑跑小红包 · 保护旧行、容量、余额和收据，事务失败后能拿原票重试',t=>{
  const {get,act,patch,p,db}=setup(t),win=finish(get());
  patch({items:Array.from({length:500},()=>['普通','abc',3])});
  assert.throws(()=>act(win),{code:'RED_RUN_FULL'});assert.equal(get().claimed,false);
  patch({items:[['红包','16012',3,0],['红包',16012,3],['红包','16012',3,2],['元宝','16050',3,8]],coins:1_000_000_000});
  assert.equal(get().stock,3);const take=open(get());
  assert.throws(()=>act(take),{code:'BALANCE_LIMIT'});assert.equal(get().stock,3);
  patch({coins:0});assert.equal(act(take).race.stock,2);
  db.exec("CREATE TRIGGER red_test BEFORE INSERT ON red_run_receipts BEGIN SELECT RAISE(ABORT,'red rollback'); END");
  const rev=p.profile().revision;
  assert.throws(()=>act(win),/red rollback/);assert.equal(get().stock,2);assert.equal(get().claimed,false);
  assert.equal(p.profile().revision,rev);
  db.exec('DROP TRIGGER red_test');
  assert.equal(act(win).race.stock,3);assert.equal(act(take).race.stock,3);
  assert.deepEqual(p.profile().inventory.items,[['红包','16012',3,0],['红包','16012',3,3],['元宝','16050',3,8]]);
});

const button=['↑ 上道','→ 中道','↓ 下道'];
function raceBoard(p,hash=''){
  const ui=counter('red-run',p.profile().scene,hash,{RedCourse},p.profile());
  return Object.assign(ui,{tap:(name)=>{
    const b=ui.btn(name);assert.ok(b&& !b.disabled,name);b.click();
  }});
}

test('跑跑小红包 · 方向键选道、取消拆封、背包拆封重试与切场的旧按钮',async t=>{
  const {p,store,get,act}=setup(t),c=raceBoard(p);
  const view=()=>store.getRedRun(p.account,p.context);
  assert.equal(c.requests[0].url,'/api/red-run');await c.reply(view());
  const path=moves(get().ticket);
  assert.equal(c.btn(button[1]).disabled,false);
  const key=i=>({key:['ArrowUp','ArrowRight','ArrowDown'][i],preventDefault(){}});
  c.events.keydown({...key(path[0]),repeat:true});
  for(const [i,n] of path.entries()){
    assert.ok(c.byId('hint').textContent.includes(button[n].slice(2)+'金钱'));
    if(i%2)c.events.keydown(key(n));else c.tap(button[n]);
    if(i<11)assert.equal(c.requests.length,1);
  }
  assert.equal(c.requests[1].url,'/api/red-run/action');
  const b=c.requests.at(-1).body;assert.deepEqual([...b.lanes],path);await c.reply(act(b));
  assert.equal(c.adopted.length,1);assert.equal(get().stock,1);
  c.tap('拆红包');c.tap('再想想');assert.equal(c.requests.length,2);c.tap('返回');
  assert.equal(c.messages.at(-1).type,'box-world-close-game');
  p.visit('1');
  const bag=raceBoard(p,'#bag');await bag.reply(view());
  assert.ok(!bag.btn('去跑一圈'));
  bag.tap('拆红包');const confirm=bag.btn('确定');confirm.click();confirm.click();
  const first=bag.requests.at(-1).body,paid=act(first);
  assert.equal(bag.requests.length,2);assert.equal(paid.race.stock,0);
  bag.pending.shift().reject(Error('断线'));await new Promise(r=>setImmediate(r));
  bag.tap('核对收据');const retry=bag.requests.at(-1).body;
  assert.deepEqual(retry,first);await bag.reply(act(retry));
  assert.equal(bag.adopted.length,1);assert.equal(bag.adopted[0].coins,paid.profile.coins);
  assert.ok(!bag.btn('拆红包'));assert.match(bag.byId('hint').textContent,/没有重复/);
  bag.owner.scene='7';bag.events['box:scenechanged']();confirm.click();
  assert.equal(bag.requests.length,3);
});

test('跑跑小红包 · 撞两串鞭炮立即结束，不给奖；收到错误收据不接入客户端',async t=>{
  const {p,store,get,act}=setup(t),c=raceBoard(p);
  await c.reply(store.getRedRun(p.account,p.context));
  let lane=1,lanes=[];
  for(const row of buildCourse(get().ticket)){
    const fire=row.indexOf('fire');
    lane=Math.abs(lane-fire)<=1?fire:1;lanes.push(lane);c.tap(button[lane]);
    if(c.requests.length===2)break;
  }
  const lost=act(c.requests.at(-1).body);
  assert.equal(lost.receipt.won,false);assert.equal(lost.receipt.bumps,2);
  assert.equal(lost.race.stock,0);assert.equal(lost.race.claimed,false);
  await c.reply(lost);assert.equal(c.adopted.length,0);
  c.tap('再跑一次');
  for(const n of moves(get().ticket))c.tap(button[n]);
  const changed=act(c.requests.at(-1).body);
  changed.receipt.gold=11;await c.reply(changed);assert.equal(c.adopted.length,0);
  assert.match(c.byId('hint').textContent,/没有核对/);
});
