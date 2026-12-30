import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {soldiers} from './helpers/dream-war.mjs';
import {validState,validReply,players,command} from '../public/legacy/canvas/dream-war/state.mjs';
import {createChannel,updatePeerMove} from '../public/legacy/canvas/dream-war/channel.mjs';

const actor=p=>{const {account,server,scene}=p.read();return {account,server,scene};};
const read=p=>({war:p.read(),serverTime:1});
const submit=(p,k,choice)=>{
 const w=p.read(),o=command(w,k,choice,randomUUID());
 assert.ok(o,k);
 const r=p.send(o);
 assert.ok(validReply(r,w,o));assert.ok(validReply(p.check(o.requestId),w,o,true));
 return r;
};
test('盗梦危机 · 同站的约战只能选对面，回单须核对本人、现场、动作和编号',t=>{
 const {a,b}=soldiers(t);
 assert.equal(command(a.read(),'create','constructor',randomUUID()),null);
 submit(a,'create','blue');submit(a,'side','red');
 const w=b.read(),id=w.waiting[0].roomId;
 const o=command(w,'join',id,randomUUID());
 assert.equal(o.side,'blue');assert.equal(o.roomId,id);
 assert.equal(command(w,'join','过期房间',randomUUID()),null);
 const raw=b.send(o);
 assert.ok(validReply(raw,w,o));
 for(const patch of [{scene:'6'},{account:a.account},{server:90},{side:'red'},{requestId:randomUUID()},{action:'leave'},{roomId:'1'.repeat(32)}])
   assert.equal(validReply({...raw,receipt:{...raw.receipt,...patch}},w,o),false);
 assert.equal(validReply(raw,w,o,true),false);
 assert.equal(command(a.read(),'ready',null,randomUUID()),null);
});
test('盗梦危机 · 只显示自己已交的暗招，双方亮招后核对胜者和回合分开计',t=>{
 const {a,b,match,arrive}=soldiers(t);match();arrive();
 submit(a,'ready');
 assert.equal(command(a.read(),'ready',null,randomUUID()),null);
 submit(b,'ready');const left=submit(a,'move','guard'),right=read(b);
 assert.equal(left.war.room.battle.mine,'guard');assert.equal(right.war.room.battle.mine,null);
 assert.ok(validState(right,actor(b)));
 assert.equal(command(a.read(),'move','charge',randomUUID()),null);
 const [,peer]=players(right.war.room);assert.equal(peer.sent,true);peer.move='guard';
 assert.equal(validState(right,actor(b)),false);
 const second=submit(b,'move','strike');
 const r=second.war.room;
 assert.deepEqual(r.battle.rounds[0],{round:1,red:'guard',blue:'strike',winner:'red'});
 assert.equal(r.battle.score.red,1);assert.equal(r.score.red,0);
 r.battle.rounds[0].winner='blue';assert.equal(validState(second,actor(b)),false);
});
test('盗梦危机 · 本人所属卫队与旗表分开，平手、取消和离局重读战报',t=>{
 const {a,b,match,fight,prepare}=soldiers(t);match('blue','red');fight(null);
 assert.ok(validState(read(b),actor(b)));assert.equal(a.room().flags[0].side,null);
 prepare();submit(a,'cancel');assert.equal(a.room().status,'travel');
 fight('blue');const v=read(a);
 assert.ok(validState(v,actor(a)));assert.equal(v.war.room.history.length,2);
 assert.equal(v.war.room.flags[0].side,'blue');
 v.war.room.score.blue=0;assert.equal(validState(v,actor(a)),false);
 submit(b,'leave');assert.ok(validState(read(a),actor(a)));assert.ok(a.read().last);
});

function channel(p,onRequest){
 let next=null,live=true;
 const seen=[],notes=[],calls=[];
 const facade=createChannel({owner:actor(p),here:()=>live,now:()=>0,paint:(state,mode)=>seen.push({state,mode}),
   note:v=>notes.push(v),request:key=>{calls.push(key);return onRequest(key);},
   schedule:fn=>{next=fn;return 1;},cancel:()=>{next=null;}});
 const run=()=>{assert.ok(next);const fn=next;next=null;return fn();};
 facade.refresh();
 return {facade,calls,notes,seen,run,stop:()=>{live=false;}};
}
test('盗梦危机 · 回包遗失时只核对原单，不能补发一次或把分数带回去',async t=>{
 const {a,match,prepare}=soldiers(t);match();prepare();
 const c=channel(a,body=>{
   if(!body)return read(a);
   if(body.action==='check')return a.check(body.requestId);
   a.send(body);throw Error('中断一次');
 });
 await c.run();
 assert.ok(c.facade.submit('move','strike'));
 assert.equal(c.facade.submit('move','guard'),false);
 await c.run();assert.ok(c.seen.at(-1).mode.checking);
 await c.run();
 assert.deepEqual(c.calls[2],{action:'check',requestId:c.calls[1].requestId});
 assert.equal(c.calls[1].action,'move');
 assert.deepEqual(Object.keys(c.calls[1]).sort(),['action','confirmed','move','requestId','roomId','round','ticket']);
 assert.equal(c.seen.at(-1).state.room.battle.mine,'strike');
 assert.ok(c.notes.at(-1).includes('原单'));
 assert.equal(c.facade.submit('move','guard'),false);
});
test('盗梦危机 · 等同伴时改了阵营，轮询期间尚未发出的旧加入确认失效',async t=>{
 const {a,b}=soldiers(t);a.act('create',{side:'red'});
 let finish;
 const c=channel(b,()=>!finish&&c.calls.length===1?read(b):new Promise(resolve=>{finish=resolve;}));
 await c.run();
 const id=b.read().waiting[0].roomId;
 const pending=c.run();assert.ok(c.facade.submit('join',id));
 a.act('side',{side:'blue'});finish(read(b));await pending;
 assert.ok(!c.seen.at(-1).mode.locked);assert.equal(b.room(),null);
 assert.ok(c.notes.at(-1).includes('变化'));assert.ok(c.calls.every(body=>!body));
});
test('盗梦危机 · 换场和关窗后不再采用迟到的回包',async t=>{
 const {a}=soldiers(t);
 for(const mode of ['close','move']){
  let finish;const c=channel(a,()=>new Promise(resolve=>{finish=resolve;}));
  const pending=c.run();
  if(mode==='close')c.facade.close();else c.stop();
  finish(read(a));await pending;
  assert.deepEqual(c.seen,[]);assert.equal(c.facade.submit('create','blue'),false);
 }
});

test('盗梦危机 · 同回合对方先确认只更改对方的提示，换回合、核单和断线走完整渲染',t=>{
 const {a,b,match,arrive}=soldiers(t);match();arrive();
 submit(a,'ready');submit(b,'ready');
 const state=b.read(),status={locked:false,offline:false,checking:false};
 const previous=JSON.stringify([state,status]);
 const label={textContent:'选招中'},seen=[];
 const area={querySelector(key){seen.push(key);return label;}};
 assert.equal(updatePeerMove(area,state,status,previous),false);
 assert.deepEqual(seen,[]);
 submit(a,'move','strike');
 const current=b.read();
 assert.equal(updatePeerMove(area,current,status,previous),true);
 assert.deepEqual(seen,['.fighter.red .status']);
 assert.equal(label.textContent,'已出招');
 assert.equal(updatePeerMove({querySelector:()=>null},current,status,previous),false);
 for(const change of [{locked:true},{checking:true},{offline:true}]){
  assert.equal(updatePeerMove(area,current,{...status,...change},previous),false);
 }
 assert.equal(updatePeerMove(area,{...current,server:2},status,previous),false);
 assert.equal(updatePeerMove(area,{...current,ticket:'0'.repeat(32)},status,previous),false);
 submit(b,'move','guard');
 assert.equal(updatePeerMove(area,b.read(),status,previous),false);
 assert.equal(seen.length,1);
});
