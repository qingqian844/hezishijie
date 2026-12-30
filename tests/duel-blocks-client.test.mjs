import test from 'node:test';
import assert from 'node:assert/strict';
import {validState,validReply,seats,phase,remaining,result} from '../public/legacy/canvas/duel-blocks/model.mjs';
import {createChannel} from '../public/legacy/canvas/duel-blocks/channel.mjs';
import '../public/legacy/canvas/tetris/engine.js';

const owner={account:'2011234',scene:'gamehall',server:1},host='2077111',roomId='a'.repeat(32);
function actor(account,name){
  const g=new globalThis.BoxTetris.Game({random:()=>0});g.reset();
  const {board,active,next,score,lines,level,status}=g;
  return {account,name,played:0,seq:0,seenAt:4000,game:{board,active,next,score,lines,level,status,ghostY:g.ghostY()}};
}
function packet(){
  const room={roomId,host,scene:'gamehall',server:1,status:'playing',createdAt:900,startsAt:4000,
    endsAt:64000,closedAt:null,expiresAt:19000,winner:null,reason:null,
    players:[actor(host,'发起人'),actor(owner.account,'加入者')]};
  return {duel:{...owner,available:true,waiting:[],room,last:null,wins:0,draws:0,losses:0},serverTime:4200};
}
function done(who=owner.account,reason='top'){
  const state=packet(),{duel:d}=state;
  d.last=d.room;d.room=null;
  for(const p of d.last.players){p.seq=4;p.played=3;}
  Object.assign(d.last,{winner:who,status:'closed',reason,closedAt:5270});
  return state;
}
function reply(message,order,replayed=false){
  const {requestId,action,seq=null,key=null}=order;
  return {...message,replayed,receipt:{roomId,requestId,account:owner.account,server:owner.server,action,at:4200,seq,key}};
}

test('对战俄罗斯 · 加入者始终在左，双方受同一开局与收局时点约束',()=>{
  const m=packet();assert.ok(validState(m,owner));
  const r=m.duel.room;
  assert.deepEqual(seats(r,owner.account).map(p=>p.name),['加入者','发起人']);
  assert.equal(phase(null,0),'lobby');
  assert.equal(phase(r,3999),'ready');assert.equal(remaining(r.startsAt,3999),1);
  assert.equal(phase(r,4000),'playing');assert.equal(remaining(r.endsAt,4000),60);
  assert.equal(phase(r,64000),'settling');assert.equal(remaining(r.endsAt,64001),0);
  for(const [who,reason,label] of [[owner.account,'top','获胜'],[host,'clock','落败'],[null,'draw','平局'],
      ...['left','idle','short','away'].map(reason=>[null,reason,'未计胜负'])]){
    const msg=done(who,reason);
    assert.ok(validState(msg,owner));
    assert.equal(result(msg.duel.last,owner.account).outcome,label);
  }
});

test('对战俄罗斯 · 拒绝跨站跨号、重复玩家、破损棋盘和错发的胜利回包',()=>{
  const bad=[
    d=>d.account=host, d=>d.server=2, d=>d.scene='2', d=>d.room.server=2,
    d=>d.room.players[0].account=owner.account, d=>d.room.players[1].played=5,
    d=>d.room.players[0].game.board[2][4]='X',d=>d.room.players[0].game.board.pop(),
    d=>d.room.players[0].game.ghostY=36,d=>d.room.players[0].game.active.x=45,
    d=>d.room.players[0].game.next[2]='?',d=>d.room.players[1].game.lines=-1,
    d=>d.waiting=[{roomId,server:2,host,name:'别站',expiresAt:5900}]
  ];
  for(const change of bad){
    const m=packet();change(m.duel);assert.equal(validState(m,owner),false,String(change));
  }
  const short=done();short.duel.last.players[0].played=2;
  assert.equal(validState(short,owner),false);
  assert.equal(validState(done('2999999'),owner),false);
  assert.equal(validState(done(host,'left'),owner),false);
});

test('对战俄罗斯 · 逐单核对操作、出手人、站点和序号，到时按键可以没有回执',()=>{
  const o={action:'key',key:'drop',roomId,requestId:'trial_001_757',seq:1};
  const r=reply(packet(),o);
  assert.ok(validReply(r,owner,o));assert.equal(validReply(r,owner,o,true),false);
  r.replayed=true;assert.ok(validReply(r,owner,o,true));
  for(const diff of [{key:'down'},{account:host},{requestId:'other'},{action:'leave'},
    {roomId:'b'.repeat(32)},{seq:2},{server:20}]){
    assert.equal(validReply({...r,receipt:{...r.receipt,...diff}},owner,o,true),false);
  }
  assert.equal(validReply({...packet(),receipt:null,replayed:false},owner,o),false);
  assert.ok(validReply({...done(),receipt:null,replayed:false},owner,o));
  assert.equal(validReply({...done(),receipt:null,replayed:false},owner,o,true),false);
});

function fixture(run){
  let ticket,ms=0,count=0,active=true;
  const requests=[],notices=[],frames=[];
  const channel=createChannel({
    owner,here:()=>active,now:()=>ms,requestId:()=>('command_757_'+(++count)),
    request:async body=>{requests.push(body);return run(body,ms);},
    notify:text=>notices.push(text),paint:(duel,view)=>frames.push({duel,view}),
    schedule:(f,delay)=>{ticket={f,delay};return ticket;},
    cancel:job=>{if(job===ticket)ticket=null;}
  });
  async function next(){
    assert.ok(ticket,'应有下一次读取');
    const {f,delay}=ticket;ticket=null;
    ms+=delay;await f();
  }
  const start=async()=>{channel.refresh();await next();await next();};
  return {channel,requests,frames,notices,next,start,pending:()=>!!ticket,away:()=>{active=false;}};
}

test('对战俄罗斯 · 按键排号串行发送，倒数中不抢按，结局后丢弃排队指令',async()=>{
  let seq=0;
  const f=fixture((body,time)=>{
    const r=packet();
    if(!body||body.action==='sync'){r.serverTime=3999+time;return r;}
    assert.equal(body.seq,++seq);
    if(seq===2)return reply(done(),body);
    r.duel.room.players[1].seq=seq;
    return reply(r,body);
  });
  await f.start();
  f.channel.key('drop');assert.equal(f.channel.playing(),false);
  await f.next();assert.equal(f.channel.playing(),true);
  f.channel.key('left');f.channel.key('right');f.channel.key('drop');
  await f.next();await f.next();await f.next();
  assert.deepEqual(f.requests.filter(o=>o?.action==='key').map(r=>r.key),['left','right']);
  assert.equal(f.frames.at(-1).duel.last.reason,'top');
  assert.equal(f.channel.playing(),false);
  f.channel.close();assert.equal(f.pending(),false);
});

test('对战俄罗斯 · 断线只查原单，按核实后的序号接着玩',async()=>{
  let original;
  const f=fixture(body=>{
    if(!body||body.action==='sync')return packet();
    const r=packet();
    if(body.action==='check'){
      assert.equal(body.requestId,original.requestId);
      r.duel.room.players[1].seq=2;
      return reply(r,original,true);
    }
    if(!original){original=body;throw Error('已发送，丢回包');}
    assert.equal(body.seq,3);return reply(r,body);
  });
  await f.start();f.channel.key('left');f.channel.key('drop');
  await f.next();assert.equal(f.channel.playing(),false);f.channel.key('right');
  await f.next();assert.equal(f.channel.playing(),true);
  f.channel.key('back');await f.next();
  assert.deepEqual(f.requests.slice(2).map(b=>b.key||b.action),['left','check','back']);
  assert.match(f.notices.at(-1),/核对原单/);
});

test('对战俄罗斯 · 换场、关窗及迟到的异步回包都不再刷新或续发',async()=>{
  for(const leave of ['close','away']){
    let resolve;
    const f=fixture(body=>body?.action==='key'?new Promise(r=>{resolve=r;}):packet());
    await f.start();f.channel.key('drop');
    const flight=f.next(),n=f.frames.length;
    f.channel.key('right');assert.equal(f.pending(),false);
    if(leave==='close')f.channel.close();else f.away();
    resolve(reply(done(),f.requests.at(-1)));await flight;
    assert.equal(f.frames.length,n);assert.equal(f.pending(),false);assert.equal(f.channel.playing(),false);
  }
});
