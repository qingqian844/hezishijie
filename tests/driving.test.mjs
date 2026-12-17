import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {createStore} from '../server/store.mjs';
import {activityApi,sceneActivity} from './helpers/scene-activity.mjs';
import {courses,drive} from '../public/legacy/canvas/driving_license/road-rules.mjs';

const route=["FFFFRFFFFF","FFFFLFFFLFFRFFLBB","FFFBBRFFFBLFFFFRFFRFFLFFRBB"];
const count=p=>p.inventory.items.filter(r=>r[1]==='12072').length;
function fixture(t){
  const x=sceneActivity(t),a=x.player('路考学员','raceTrack');
  const license=who=>{
    const round=x.store.startReward(who.account,'driving_license');
    x.tick(15000);x.store.claimReward(who.account,round.ticket,5);
  };
  const act=(stage,path=route[stage-1])=>x.store.drivingAction(a.account,{stage,path},a.context);
  return {...x,a,act,license};
}

test('赛车场 · 路考：三张线路按旗序、碰锥、车头、挡位与步数逐步判，不能入库后追加指令',()=>{
  assert.equal(courses.length,3);
  courses.forEach((track,i)=>{
    const path=route[i],start=drive(track,'');
    assert.equal(start.next,1);assert.equal(start.parked,false);
    assert.equal(drive(track,path.slice(0,-1)).parked,false);
    const end=drive(track,path);
    assert.ok(end.parked);assert.equal(end.face,track.face);
    assert.equal(end.next,i===2?4:3);
    assert.equal(drive(track,path+'L').error,'finished');
    assert.equal(drive(track,'R'.repeat(track.limit+1)).error,'limit');
    assert.equal(drive(track,'B').error,'crash');
    assert.equal(drive(track,'F!').error,'command');
    assert.equal(drive(track,'0').error,'command');
  });
  assert.equal(drive(courses[0],'LF').error,'crash');
  assert.equal(drive(courses[0],'FRFFLFFF').error,'order');
  assert.equal(drive(courses[1],route[1].slice(0,-3)+'RFF').error,'reverse');
  assert.equal(drive(courses[0],route[0].slice(0,-1)+'LLB').error,'face');
});

test('赛车场 · 中级驾照：按关保存，退出、重读、隔离存档重启与重复提交不重发，也不动现有金币和小车',t=>{
  const {a,act,license,store,actors,filename}=fixture(t);
  const get=()=>store.getDriving(a.account,a.context);
  assert.deepEqual(get().driving,{basic:false,passed:0,licensed:false});
  assert.throws(()=>act(1),{code:'ROAD_BASIC'});
  license(a);const before=a.profile();
  assert.throws(()=>act(2),{code:'ROAD_ORDER'});
  assert.equal(act(1).driving.passed,1);
  assert.equal(act(1).replayed,true);
  assert.equal(act(2).receipt.changed,false);
  assert.deepEqual(a.profile(),before);
  a.visit('2');assert.throws(()=>act(3),{code:'ROAD_ROOM'});
  a.visit('raceTrack');
  const again=createStore({filename,getLiveActor:(account,context)=>actors.get(account)?.sessionId===context?.sessionId?actors.get(account):null});
  try{
    assert.equal(again.getDriving(a.account,a.context).driving.passed,2);
    assert.equal(again.drivingAction(a.account,{stage:3,path:route[2]},a.context).receipt.changed,true);
  }finally{again.close();}
  const issued=a.profile();assert.equal(count(issued),1);
  assert.equal(issued.coins,before.coins);
  assert.deepEqual(issued.inventory.transports,before.inventory.transports);
  assert.deepEqual(get().driving,{basic:true,passed:3,licensed:true});
  assert.equal(act(3).replayed,true);
  assert.equal(act(1).driving.passed,3);
  assert.deepEqual(a.profile(),issued);
});

test('赛车场 · 路考最后一步背包满则回滚，已有旧证也不补第二张',t=>{
  const {a,act,license,store,db}=fixture(t);
  license(a);act(1);act(2);
  const update=p=>db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(p),a.account);
  const full=a.profile();
  while(full.inventory.items.length<10000)full.inventory.items.push(['a','12053']);
  update(full);
  assert.throws(()=>act(3),{code:'ROAD_BAG_FULL'});
  assert.equal(store.getDriving(a.account,a.context).driving.passed,2);
  full.inventory.items.pop();update(full);
  assert.equal(act(3).receipt.changed,true);
  db.prepare('DELETE FROM driving_passes WHERE account=?').run(a.account);
  assert.equal(act(3).replayed,true);
  assert.equal(count(a.profile()),1);
});

test('赛车场 · 路考 HTTP 核对会话、同服位置和轨迹，客户端不能指定奖品或跳过检查点',async t=>{
  const x=fixture(t),{a,actors,license}=x,req=await activityApi(t,x),b=x.player('路考旁观','raceTrack');
  const action=body=>req(a,'driving/action',body);
  assert.equal((await req(null,'driving')).status,401);
  assert.equal((await req(a,'driving?account=foo')).status,400);
  license(a);const before=a.profile();
  const run={stage:1,path:route[0]};
  assert.equal((await req(b,'driving/action',run)).code,'ROAD_BASIC');
  for(const body of [{...run,passed:true},{...run,account:b.account},{...run,coins:1},{...run,stage:0},
    {...run,stage:'1'},{...run,stage:4},{...run,path:''},{...run,path:'F'.repeat(500)},
    {...run,path:['F']},{...run,path:'12'},{...run,path:'FFF\n'}])assert.equal((await action(body)).status,400);
  for(const path of ['FF','B','FRFFLFFF',route[0]+'L'])assert.equal((await action({...run,path})).code,'ROAD_PATH');
  const live=actors.get(a.account);
  for(const gap of [{server:2},{sessionId:'other'},{scene:'2'}]){
    actors.set(a.account,{...live,...gap});
    assert.equal((await req(a,'driving')).code,'ROAD_ROOM');
    assert.equal((await action(run)).code,'ROAD_ROOM');
  }
  actors.set(a.account,live);assert.deepEqual(a.profile(),before);
  assert.equal((await req(a,'driving')).driving.basic,true);
  for(const [i,path] of route.entries()){
    const both=await Promise.all([1,2].map(()=>action({stage:i+1,path})));
    assert.deepEqual(both.map(r=>r.status),[200,200]);
    assert.equal(both.filter(r=>r.replayed).length,1);
    assert.equal(both.filter(r=>r.receipt.changed).length,i===2?1:0);
  }
  assert.equal(count(a.profile()),1);assert.equal(count(b.profile()),0);
});

test('赛车场 · 初级、中级、倒车游戏和朋友充电各有独立入口，证件可在背包辨认',()=>{
  const src=p=>readFileSync(new URL('../public/legacy/'+p,import.meta.url),'utf8');
  const scene=JSON.parse(src('local-scenes.js').match(/const SCENES = (.*);/)[1]).raceTrack;
  for(const key of ['drivingTest','middleDriving','parkCar','chargeFriend'])
    assert.equal(scene.ops.filter(op=>op.id===key).length,1);
  assert.match(src('local-game.js'),/middleDriving[\s\S]{1,150}driving_license\/road.html/);
  assert.match(src('local-inventory.js'),/12072.*middle.svg/);
  assert.match(src('css/scene.css'),/#mapContainer>#middleDriving/);
});

import {mount} from '../public/legacy/canvas/driving_license/road.js';

async function exam({online=true,basic=true,passed=0}={}){
  const nodes={},events={},requests=[],pending=[],adopted=[],messages=[];
  class Button{
    constructor(){this.children=[];this.attrs={};this.style={};}
    append(child){this.children.push(child);}
    get firstChild(){return this.children[0];}
    replaceChildren(){this.children.length=0;}
    setAttribute(key,val){this.attrs[key]=val;}
    removeAttribute(key){delete this.attrs[key];}
    click(){if(!this.disabled&&!this.hidden)return this.onclick?.();}
  }
  const $=id=>nodes[id]??=new Button();
  const keys=Object.fromEntries(Array.from('FLRB',key=>[key,Object.assign(new Button(),{dataset:{key}})]));
  const profile={account:'7513001',scene:'raceTrack',server:1,revision:1};
  const parent={BoxAPI:{getProfile:()=>profile,adopt:p=>adopted.push(p)},BoxScenes:{current:'raceTrack'},
    addEventListener:(event,fn)=>events[event]=fn,removeEventListener:key=>delete events[key],
    postMessage:data=>messages.push(data)};
  const root={document:{getElementById:$,createElement:()=>new Button(),querySelectorAll:()=>Object.values(keys)},
    addEventListener:parent.addEventListener,removeEventListener:parent.removeEventListener,
    location:{replace:url=>messages.push(url)},BoxAPI:{request:(url,args)=>{
      requests.push({url,...args});
      return new Promise((resolve,reject)=>pending.push({resolve,reject}));
    }}};
  root.parent=online?parent:root;
  const data=(n,changed=false)=>({profile:{...profile,revision:changed?2:1},driving:{basic,passed:n,licensed:n===3},
    receipt:{stage:n,changed}});
  const loaded=mount(root);
  if(online)pending.shift().resolve(data(passed));
  await loaded;
  const run=i=>{let task;for(const k of route[i])task=keys[k].click();return task;};
  return {$,keys,run,events,requests,pending,profile,data,adopted,messages};
}
test('赛车场 · 初级入口、碰锥不走、按键撤回、练习不发证、选关和保存失败复核',async()=>{
  const early=await exam({basic:false});
  assert.equal(early.keys.F.disabled,true);
  early.$('next').click();assert.deepEqual(early.messages,['index.html']);
  const x=await exam(),{$,events,keys}=x;
  keys.B.click();assert.match($('note').textContent,/没路/);
  assert.ok($('levels').children[1].disabled);
  events.keydown({key:'ArrowUp',preventDefault(){}});
  assert.equal($('car').style.top,'300px');
  $('undo').click();assert.equal($('car').style.top,'375px');
  keys.R.click();$('reset').click();
  const submit=x.run(0);keys.F.click();
  assert.equal(x.pending.length,1);
  assert.deepEqual(x.requests.at(-1).body,{stage:1,path:route[0]});
  x.pending.shift().reject(Error('暂时掉线'));await submit;
  assert.match($('detail').textContent,/暂时掉线/);
  const check=$('next').click();
  assert.deepEqual(x.requests.at(-1).body,{stage:1,path:route[0]});
  x.pending.shift().resolve(x.data(1));await check;
  $('next').click();assert.match($('tip').textContent,/左侧/);
  assert.equal(x.adopted.length,0);
  const practice=await exam({online:false});
  for(let i=0;i<3;i++){
    await practice.run(i);assert.match(practice.$('detail').textContent,/不发证/);practice.$('next').click();
  }
  assert.deepEqual(practice.requests,[]);
  const final=await exam({passed:2});
  const last=final.run(2);final.pending.shift().resolve(final.data(3,true));await last;
  assert.equal(final.adopted.length,1);
  assert.match(final.$('title').textContent,/拿到中级驾照/);
  final.$('next').click();await final.run(0);
  assert.match(final.$('detail').textContent,/不重复发证/);
  assert.equal(final.requests.length,2);
});
test('赛车场 · 切号、换场、关窗和乱序收据不得把证件写给其他玩家',async()=>{
  for(const type of ['account','scene','pagehide','receipt']){
    const x=await exam({passed:2}),task=x.run(2),reply=x.data(3,true);
    if(type==='pagehide')x.events.pagehide();
    else if(type==='receipt')reply.receipt.stage=1;
    else{x.profile[type]='other';x.events['box:profile']({type:'box:profile'});}
    x.pending.shift().resolve(reply);await task;
    assert.equal(x.adopted.length,0);
    if(type!=='receipt')assert.ok(x.requests.at(-1).signal.aborted);
    else assert.match(x.$('title').textContent,/未能保存/);
  }
});
