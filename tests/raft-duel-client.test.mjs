import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {validPacket,matches,command,orderKey} from '../public/legacy/canvas/rafts/duel-state.mjs';
import {ANGLES,RACE,tile,canRow,gap,lands,role,resolveVolley} from '../public/legacy/canvas/rafts/course.mjs';

const owner={account:'7830001',server:20,scene:'beach'};
const at=Date.UTC(2026,11,30),id=randomUUID(),code='40526';
const aim={angle:21,item:'12098'};
const row={step:1};
const empty=()=>[null,null,null,null];
const names=['蓝帆','海盐','珊瑚','小浪'];
const crew=()=>names.map(name=>({name,ready:true,locked:false,online:true}));
function lobby(){
  return {serverTime:at,duel:{...owner,version:1,oldBoat:false,camp:'konglong',items:{'12098':1,'12099':0,'12100':0},
    room:null,waiting:[{id,code,names:[null,null,'珊瑚',null],due:at+RACE.board}]}};
}
function orders(seat=0){
  const data=lobby();
  data.duel.waiting=[];data.duel.camp=seat<2?'konglong':'tuzhu';
  data.duel.room={id,code,seat,crew:crew(),phase:'orders',lineup:4,round:1,due:at+RACE.orders,paused:false,orders:empty(),
    boats:[1,1],ice:[false,false],large:[false,false],hp:[4,4],last:null,reason:'',winner:null};
  return data;
}
function countdown(seat=0){
  const data=orders(seat),r=data.duel.room;
  Object.assign(r,{phase:'countdown',due:at+RACE.countdown,boats:[2,1],
    orders:seat<2?[row,aim,null,null]:[null,null,{step:0},{angle:10,item:'12098'}]});
  for(const p of r.crew)p.locked=true;
  return data;
}
function volley(data,shots=[aim,{angle:10,item:'12098'}]){
  const r=data.duel.room;
  const orders=[0,1,2,3].map(i=>role(i,r.round)==='row'?{step:0}:shots[i>>1]);
  const last={...resolveVolley({...r,orders}),at};
  Object.assign(r,{phase:last.reason?'result':'orders',round:r.round+Number(!last.reason),orders:empty(),crew:crew(),
    due:at+RACE.orders,hp:last.after.slice(),ice:last.ice.slice(),large:last.big.slice(),last,reason:last.reason,winner:last.winner});
  return data;
}
function ack(data,b){
  const r=data.duel.room;
  return {...data,receipt:{...b,seat:r?.seat??0,roomId:r?.id??id,at},replayed:false};
}
function rejects(data,alterations,b=null){
  assert.equal(validPacket(data,owner,b),true);
  for(const change of alterations){
    const x=structuredClone(data);change(x.duel.room,x);
    assert.equal(validPacket(x,owner,b),false,String(change));
  }
}

test('四人木筏客户端 · 当前海滩、本人、阵营、库存和等候名单逐项核对',()=>{
  const data=lobby();
  assert.ok(matches(owner,data.duel));
  assert.ok(!matches({...owner,scene:'stonehenge'},data.duel));
  rejects(data,[
    (_,d)=>d.duel.scene='dinosaur',(_,d)=>d.duel.account='7830002',(_,d)=>d.duel.server=1,
    (_,d)=>d.duel.camp='blue',(_,d)=>d.duel.items['12098']='1',(_,d)=>d.duel.oldBoat=0,
    (_,d)=>d.duel.waiting[0].names=names,(_,d)=>d.duel.waiting[0].names[0]={account:'other'},
    (_,d)=>d.duel.waiting[0].code='00211',(_,d)=>d.duel.waiting[0].id='x',
    (_,d)=>d.duel.waiting[0].account='other',(_,d)=>d.duel.waiting.push(d.duel.waiting[0]),
    (_,d)=>d.duel.extra=true,(_,d)=>d.receipt={},(_,d)=>d.serverTime=NaN
  ]);
  data.duel.camp='';data.duel.items['12098']=0;assert.ok(validPacket(data,owner));
});

test('四人木筏客户端 · 开房、进房与准备只带当前房间、阵营、名单和站台',()=>{
  const data=lobby(),rid=randomUUID();
  const fixed={owner:owner.account,station:20,requestId:rid};
  assert.deepEqual(command(data.duel,'create',{owner:'someone',station:1,camp:'tuzhu'},rid),{...fixed,action:'create',camp:'konglong'});
  const b=command(data.duel,'join',{roomId:id,seat:3,won:true},rid);
  assert.deepEqual(b,{...fixed,action:'join',camp:'konglong',roomId:id});
  const board=orders(),r=board.duel.room;
  Object.assign(r,{round:0,phase:'board',crew:r.crew.map((p,i)=>i%2?null:{...p,ready:false})});
  rejects(ack(board,b),[
    m=>m.crew[0].ready=true,m=>m.crew[0].online='yes',m=>m.crew[0].locked=true,m=>m.seat=2,
    m=>m.lineup=0,m=>m.round=1,m=>m.orders[0]={step:1},m=>m.boats[0]=2,m=>m.crew[0].account=owner.account
  ],b);
  const ready=command(board.duel,'ready',{lineup:8},rid);
  assert.deepEqual(ready,{...fixed,action:'ready',roomId:id,lineup:4});
  r.crew=crew();r.crew[3].ready=false;
  rejects(ack(board,ready),[m=>m.lineup++,m=>m.crew[0].ready=false,m=>m.crew[3].ready=true],ready);
  assert.equal(validPacket(ack(orders(),ready),owner,ready),true);
});

test('四人木筏客户端 · 队友锁定船位不抹掉本人的试瞄，敌方暗投只显示就位状态',()=>{
  const data=orders(1),r=data.duel.room,key=orderKey(data.duel);
  r.crew[0].locked=true;r.orders[0]=row;r.boats[0]=2;r.crew[3].locked=true;
  assert.equal(key,orderKey(data.duel));
  rejects(data,[m=>m.orders[0].step=0,m=>m.orders[3]=aim,m=>m.boats[1]=2,
    m=>m.crew[3].angle=21,m=>m.crew[1]=null,m=>m.due=at,m=>m.phase='countdown',m=>m.paused=true]);
  const b=command(data.duel,'aim',{...aim,owner:'bad',station:1,round:2,roomId:'bad',hit:true});
  assert.equal(b.round,1);assert.equal(b.roomId,id);assert.ok(!('hit'in b));
  r.crew[1].locked=true;r.orders[1]=aim;
  assert.notEqual(orderKey(data.duel),key);
  rejects(ack(data,b),[
    m=>m.orders[1].angle=45,m=>m.orders[1].item='12099',m=>m.orders[1].power=2,
    (_,d)=>d.receipt.angle=26,(_,d)=>d.receipt.owner='other',(_,d)=>d.receipt.at=at+1,
    (_,d)=>d.receipt.requestId=randomUUID(),(_,d)=>d.receipt.seat=0,(_,d)=>d.replayed=0
  ],b);
});

test('四人木筏客户端 · 倒数可暂停，锁定四席才开火，红蓝两队视角互相隐藏角度',()=>{
  for(let seat=0;seat<4;seat++){
    const data=countdown(seat),r=data.duel.room;
    rejects(data,[m=>m.crew[2].locked=false,m=>m.phase='orders',m=>m.due=-1,
      m=>m.orders[seat^2]=m.orders[seat],m=>m.orders[seat]=null,m=>m.boats[0]=4]);
    r.paused=true;r.crew[seat^1].online=false;
    assert.ok(validPacket(data,owner));
    r.phase='result';r.reason='left';r.paused=false;r.orders=empty();r.crew=crew();
    rejects(data,[m=>m.winner=1,m=>m.crew[seat].locked=true,m=>m.reason='empty']);
  }
});

test('四人木筏客户端 · 对照真实距离核对战报、伤害与胜负，旧单复核允许换手后的现况',()=>{
  const data=countdown(1),r=data.duel.room;
  const b=command(data.duel,'aim',aim),sent=ack(data,b);
  assert.ok(validPacket(sent,owner,b));
  const key=orderKey(data.duel);
  volley(data);
  assert.notEqual(orderKey(data.duel),key);
  assert.equal(r.hp[1],2);assert.equal(role(1,r.round),'row');
  rejects(data,[
    m=>m.last.shots[0].angle=13,m=>m.last.shots[0].hit=false,m=>m.last.shots[0].power=1,
    m=>m.last.before[0]=3,m=>m.ice[0]=true,m=>m.last.big[1]=true,m=>m.last.at++,
    m=>m.last.expanded=[true],m=>m.winner=1,m=>m.round=1,m=>m.last.round=3,m=>m.last.boats[0]=0
  ]);
  assert.ok(!validPacket(sent,owner,b));
  sent.replayed=true;assert.ok(validPacket(sent,owner,b));
  volley(data);
  assert.equal(r.winner,0);assert.equal(r.reason,'empty');
  rejects(data,[m=>m.winner=1,m=>m.last.winner=null,m=>m.hp[1]=1,m=>m.reason='limit',m=>m.phase='orders']);
  const leave=command(data.duel,'leave');assert.equal(leave.stage,'result');
  const out=ack(lobby(),leave);out.receipt.seat=1;assert.ok(validPacket(out,owner,leave));
  assert.ok(!validPacket(ack(data,leave),owner,leave));
});

test('四人木筏客户端 · 冻结、膨胀和同轮沉船的几何回放',()=>{
  const d=volley(countdown(),[{angle:21,item:'12099'},{angle:21,item:'12100'}]),r=d.duel.room;
  assert.deepEqual(r.ice,[false,true]);assert.deepEqual(r.large,[true,false]);
  rejects(d,[m=>{m.crew[3].locked=true;m.boats[1]--;},m=>m.last.shots[0].item='12100']);
  volley(d,[{angle:21,item:'12098'},{angle:17,item:'12098'}]);
  assert.deepEqual(r.hp,[1,1]);assert.ok(validPacket(d,owner));
  rejects(d,[m=>m.last.expanded[0]=false,m=>m.last.shots[1].angle=10]);
  volley(d,[aim,aim]);
  assert.deepEqual(r.hp,[0,0]);assert.equal(r.reason,'empty');assert.equal(r.winner,null);
  assert.ok(validPacket(d,owner));
  const even=countdown();
  for(let step=1;step<=RACE.rounds;step++){
    volley(even,[{angle:10,item:'12098'},{angle:13,item:'12098'}]);
    assert.ok(validPacket(even,owner));
  }
  assert.equal(even.duel.room.reason,'limit');assert.equal(even.duel.room.winner,null);
});

test('四人木筏客户端 · 七档射程覆盖所有船位，黄箭头不能越界，两队每轮成对交换',()=>{
  assert.deepEqual(ANGLES.map(tile),[3,4,5,6,7,8,9]);
  for(let a=0;a<=3;a++)for(let b=0;b<=3;b++){
    const dist=gap([a,b]);
    assert.equal(ANGLES.filter(angle=>lands(angle,dist,false)).length,1);
    assert.equal(ANGLES.filter(angle=>lands(angle,dist,true)).length,[3,9].includes(dist)?2:3);
    for(const step of [-1,0,1]){
      assert.equal(canRow(a,step,false),a+step>=0&&a+step<=3);
      assert.equal(canRow(b,step,true),step===0);
    }
  }
  for(let n=1;n<=RACE.rounds;n++){
    const jobs=[0,1,2,3].map(i=>role(i,n));
    assert.deepEqual(jobs,n%2?['row','aim','row','aim']:['aim','row','aim','row']);
  }
});

test('四人木筏客户端 · 旧码头仍有三种入口，四人场只用本机模块和图形',()=>{
  const source=key=>readFileSync(new URL('../public/legacy/canvas/rafts/'+key,import.meta.url),'utf8');
  const dock=source('index.html'),old=source('rafts.js'),page=source('duel.html'),ui=source('duel.mjs');
  for(const key of ['cross','solo','create','join'])assert.ok(dock.includes('id="'+key+'"'));
  assert.match(old,/owner\.scene==='beach'.*openYinweiFrame\('canvas\/rafts\/duel\.html/);
  assert.match(old,/!shop&&free\(\)&&!model\.room/);
  for(const key of ['rules','ask','water','ready','munitions','elevation','send','retry','again','return']){
    assert.equal(page.split('id="'+key+'"').length,2,key);
  }
  assert.match(page,/2011 年攻略里的玩法/);assert.match(page,/本机实战规则/);
  assert.match(ui,/openRaft\('play'\)/);assert.match(ui,/openIsland\('tide'/);
  for(const key of ['duel.html','duel.mjs','duel.css','duel-paint.mjs','duel-state.mjs']){
    assert.doesNotMatch(source(key),/https?:\/\/|\.swf|\bAudio\b|innerHTML|localStorage|postMessage\([^;]*,'\*'/);
  }
});
