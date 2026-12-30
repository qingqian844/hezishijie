import test from 'node:test';
import assert from 'node:assert/strict';
import {createStore} from '../server/store.mjs';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';
import {blocks} from './helpers/duel-blocks.mjs';

const err=code=>({code:'BLOCKS_'+code});
test('双人同站实名入桌，屏蔽、离场、别站、私房、第三人和重复占桌被隔离',t=>{
  const {a,b,store,player,seat,actors}=blocks(t),c=seat(player('围观同学','gamehall'));
  const real=actors.get(a.account);
  for(const extra of [{owner:b.account},{teamId:2},{account:b.account},{scene:'7'},{server:2}]){
    actors.set(a.account,{...real,...extra});assert.throws(a.create,err('ROOM'));
  }
  actors.set(a.account,real);const {roomId}=a.create();
  assert.throws(a.create,err('BUSY'));assert.throws(()=>a.join(roomId),err('BUSY'));
  assert.equal(b.get().waiting[0].name,a.profile().name);
  b.visit('gamehall',2);assert.equal(b.get().waiting.length,0);
  assert.throws(()=>b.join(roomId),err('GONE'));
  b.visit('gamehall');store.blockFriend(a.account,b.account);
  assert.equal(b.get().waiting.length,0);assert.throws(()=>b.join(roomId),err('GONE'));
  store.unblockFriend(a.account,b.account);
  const room=b.join(roomId);
  assert.deepEqual(room.players.map(s=>s.account),[a.account,b.account]);
  assert.deepEqual(room.players[0].game,room.players[1].game);
  assert.doesNotMatch(JSON.stringify(room),/session|seed|token|inventory|password|cookie|touched/i);
  assert.throws(()=>c.join(roomId),err('GONE'));
  assert.throws(()=>c.send(c.make('leave',{roomId})),err('GONE'));
  assert.equal(c.sync(roomId).room,null);assert.equal(c.get().last,null);
  assert.throws(()=>a.play('drop'),err('WAIT'));
  assert.equal(a.mine().played,0);assert.equal(a.mine().seq,0);
});

test('实按左右和双向旋转、软落、落底，服务端计时，卡墙按键也查得原单',t=>{
  const {a,b,match,tick}=blocks(t);
  match();
  const start=a.mine().game;
  for(const key of ['left','right','rotate','back'])a.play(key);
  assert.deepEqual(a.mine().game.active,start.active);assert.equal(a.mine().played,1);
  a.play('down');assert.equal(a.mine().game.active.y,start.active.y+1);
  assert.deepEqual(b.mine().game.active,start.active);
  tick(850);a.sync();assert.equal(a.mine().game.active.y,start.active.y+2);
  assert.equal(b.mine().game.active.y,start.active.y+1);
  for(let i=0;i<7;i++)a.play('left');
  const wall=a.mine(),body=a.step('left'),r=a.send(body);
  assert.deepEqual(a.mine().game,wall.game);assert.equal(a.mine().seq,wall.seq+1);
  assert.equal(a.send(body).replayed,true);
  assert.deepEqual(a.send({action:'check',requestId:body.requestId}).receipt,r.receipt);
  assert.throws(()=>a.send({...body,key:'right'}),err('CONFLICT'));
  assert.throws(()=>a.send({...a.step('drop'),seq:body.seq}),err('SEQ'));
  assert.throws(()=>b.send({action:'check',requestId:body.requestId}),err('MISSING'));
  a.play('drop');assert.equal(a.mine().game.active.type,start.next[0]);
  assert.equal(b.mine().game.active.type,start.active.type);
  assert.equal(a.mine().game.board.flat().filter(Boolean).length,4);
});

test('真实双人胜负和旧单人局分账，堆顶丢回包仅判一场，下一桌不能被前桌碰动',t=>{
  const {a,b,win,db,store,tick}=blocks(t);
  const solo=store.startReward(a.account,'tetris',a.context);
  tick(6000);store.claimReward(a.account,solo.ticket,2,a.context);
  const before=a.profile();assert.equal(a.get().wins,0);
  const {body,res}=win(),last=res.duel.last;
  assert.equal(last.winner,a.account);assert.equal(last.reason,'top');
  assert.equal(last.players[1].game.status,'over');
  assert.equal(a.get().wins,1);assert.equal(b.get().losses,1);assert.equal(a.state(),null);
  assert.deepEqual(a.get().last,last);assert.deepEqual(a.profile(),before);
  assert.equal(db.prepare("SELECT count(*) n FROM reward_tickets WHERE game_id='tetris'").get().n,1);
  assert.equal(db.prepare("SELECT count(*) n FROM score_bests WHERE game='tetris'").get().n,0);
  const current=b.create();assert.equal(b.send(body).replayed,true);
  assert.equal(b.get().losses,1);assert.deepEqual(b.state(),current);
  assert.equal(b.sync(last.roomId).room.roomId,current.roomId);
  assert.throws(()=>b.send(b.make('leave',{roomId:last.roomId})),err('GONE'));
  assert.deepEqual(b.state(),current);
});

test('堆顶时对手没有真正动三块、任一人离桌、过期或换站均无胜负',t=>{
  const {a,b,tick,match}=blocks(t);
  const r=a.create();
  for(let i=0;i<11;i++){tick(10000);a.sync();}
  tick(10000);assert.equal(a.sync(r.roomId).last.reason,'idle');assert.equal(a.state(),null);
  match();a.play('drop');a.play('drop');
  for(let i=0;i<20&&b.state();i++)b.play('drop');
  assert.equal(a.get().last.reason,'short');
  match();a.leave();assert.equal(b.get().last.reason,'left');
  match();b.visit('gamehall',2);assert.equal(a.get().last.reason,'away');
  b.visit('gamehall');match();tick(12000);a.sync();assert.equal(a.get().last.reason,'idle');
  match();b.visit('7');b.visit('gamehall');assert.equal(b.get().last.reason,'away');
  assert.equal(a.get().wins+b.get().wins+a.get().losses+b.get().losses+a.get().draws,0);
});

test('本地断线重登和存档重开能续局，过期后不可回拨重力挽回胜场',t=>{
  const {a,b,actors,tick,match,store,now,filename}=blocks(t);
  const r=match();a.play('right');a.play('rotate');
  const side=a.mine();
  actors.delete(a.account);tick(4500);
  assert.equal(a.get().available,false);assert.throws(()=>a.sync(),err('ROOM'));
  b.sync();Object.assign(a.context,store.createSession(a.account));a.visit('gamehall');
  const resumed=createStore({filename,now,getLiveActor:(k,c)=>actors.get(k)?.sessionId===c?.sessionId?actors.get(k):null});
  try{
    const sync=resumed.duelBlocksAction(a.account,{action:'sync',roomId:r.roomId},a.context).duel;
    const live=sync.room.players[0];
    assert.equal(live.seq,side.seq);assert.equal(live.game.active.rotation,side.game.active.rotation);
    assert.equal(live.game.active.x,side.game.active.x);assert.ok(live.game.active.y>side.game.active.y);
    assert.equal(a.get().room.roomId,r.roomId);
  }finally{resumed.close();}
  tick(15000);const done=b.sync();assert.equal(done.room,null);assert.equal(done.last.reason,'idle');
  assert.equal(a.get().wins,0);
});

// 棋盘只读推演摆法。向服务端发送的仍是旋转、左右与落底，不直接修改棋盘。
function choose(game){
  const {board,active}=game,{shape,WIDTH,HEIGHT}=globalThis.BoxTetris;
  let best=null;
  for(let r=0;r<4;r++){
    const tiles=shape(active.type,r).flatMap((row,y)=>row.flatMap((v,x)=>v?[[x,y]]:[]));
    for(let x=-2;x<WIDTH;x++){
      const fits=y=>tiles.every(([dx,dy])=>x+dx>=0&&x+dx<WIDTH&&y+dy<HEIGHT&&
        (y+dy<0||!board[y+dy][x+dx]));
      let y=active.y;
      if(!fits(y))continue;
      while(fits(y+1))y++;
      if(tiles.some(([,dy])=>dy+y<0))continue;
      const after=board.map(row=>row.slice());
      for(const [dx,dy] of tiles)after[y+dy][x+dx]=active.type;
      const height=Array.from({length:WIDTH},(_,i)=>HEIGHT-after.findIndex(row=>row[i]));
      const heights=height.map(h=>h>HEIGHT?0:h),holes=heights.reduce((s,h)=>s+h,0)-after.flat().filter(Boolean).length;
      const bumps=heights.slice(1).reduce((s,h,i)=>s+Math.abs(heights[i]-h),0);
      const merit=after.filter(row=>row.every(Boolean)).length*200-holes*12-bumps-2*Math.max(...heights);
      if(!best||merit>best.merit)best={merit,x,r};
    }
  }
  return best;
}
function toClock(a,b,tick,even=false){
  for(let i=0;i<6;i++){
    if(b.mine().game.active.x<4)b.play('right');
    if(even){if(a.mine().game.active.x<4)a.play('right');}
    else if(i%2===0)for(let j=0;j<6;j++)a.play(i===2?'right':'left');
    tick(10000);a.sync();if(b.state())b.sync();
  }
  return a.get().last;
}
test('限时到按原消行判胜，同消行平局，各记一局，等候不多算时间',t=>{
  const {a,b,match,tick}=blocks(t);
  match();
  for(let i=0;i<3;i++){
    for(let j=0;j<6;j++){a.play('left');b.play('left');}
    a.play('drop');b.play('drop');
  }
  const draw=toClock(a,b,tick,true);
  assert.equal(draw.reason,'draw');assert.equal(a.get().draws,1);assert.equal(b.get().draws,1);
  match();
  for(let i=0;i<3;i++){
    for(let j=0;j<6;j++)b.play('left');
    b.play('drop');
  }
  for(let n=0;n<24&&(!a.mine().game.lines||n<3);n++){
    const {x,r}=choose(a.mine().game);
    for(let i=0;i<r;i++)a.play('rotate');
    const dx=x-a.mine().game.active.x;
    for(let i=0;i<Math.abs(dx);i++)a.play(dx<0?'left':'right');
    a.play('drop');
  }
  assert.ok(a.mine().game.lines>0);assert.ok(a.mine().game.score>=100);
  const last=toClock(a,b,tick);
  assert.equal(last.reason,'clock');assert.equal(last.winner,a.account);
  assert.equal(a.get().wins,1);assert.equal(b.get().losses,1);assert.equal(b.get().draws,1);
});

test('错单、冒报分数、虚构胜负与额外字段拒绝，插单失败不落子，终局写失败可安全重试',t=>{
  const {a,b,db,match,top}=blocks(t);
  match();const body=a.step('drop'),before=a.state();
  for(const extra of [{seq:0},{seq:'1'},{score:200},{winner:a.account},{key:'constructor'},{key:'clear'},{requestId:'x'}])
    assert.throws(()=>a.send({...body,...extra}),err('FIELDS'));
  db.exec('CREATE TRIGGER miss_key BEFORE INSERT ON duel_block_orders BEGIN SELECT RAISE(IGNORE); END');
  assert.throws(()=>a.send(body),err('WRITE'));assert.deepEqual(a.state(),before);
  db.exec('DROP TRIGGER miss_key');
  assert.equal(a.send(body).receipt.seq,1);
  db.exec("CREATE TRIGGER miss_end BEFORE UPDATE ON duel_block_rooms WHEN NEW.status='closed' BEGIN SELECT RAISE(IGNORE); END");
  assert.throws(()=>top(a,b),err('WRITE'));
  assert.equal(a.get().wins,0);assert.equal(b.get().losses,0);
  assert.equal(a.state().status,'playing');assert.equal(a.get().last,null);
  db.exec('DROP TRIGGER miss_end');const end=b.play('drop');
  assert.equal(end.duel.last.winner,a.account);assert.equal(a.get().wins,1);assert.equal(b.get().losses,1);
});

test('HTTP 双账号真对局、待机维护与换站查单，保留前桌原按键和同桌名称，不公开种子',async t=>{
  let paused=false;
  const x=blocks(t,sceneActivity(t,{isDeploymentDraining:()=>paused})),{a,b,tick}=x;
  const api=await activityApi(t,x),send=(p,body)=>api(p,'duel-blocks/action',body),read=p=>api(p,'duel-blocks');
  assert.equal((await read(null)).status,401);assert.equal((await api(a,'duel-blocks?viewer='+b.account)).status,400);
  const post=a.make('create');
  assert.equal((await api(a,'duel-blocks/action',post,'https://invalid.test')).status,403);
  paused=true;assert.equal((await send(a,post)).status,503);paused=false;
  const table=await send(a,post);assert.equal(table.status,200);
  const {roomId}=table.duel.room;
  assert.equal((await send(a,post)).replayed,true);
  assert.equal((await read(b)).duel.waiting[0].roomId,roomId);
  const accepted=await send(b,b.make('join',{roomId}));
  assert.equal(accepted.duel.room.startsAt,accepted.serverTime+3000);
  tick(3010);paused=true;
  for(let seq=1;seq<=3;seq++)assert.equal((await send(a,a.make('key',{roomId,seq,key:'drop'}))).status,200);
  let finish;
  for(let seq=1;seq<=24;seq++){
    finish=await send(b,b.make('key',{roomId,seq,key:'drop'}));
    assert.equal(finish.status,200);
    if(!finish.duel.room)break;
  }
  assert.equal(finish.duel.last.winner,a.account);
  b.visit('2',2);
  const order={action:'check',requestId:finish.receipt.requestId},reply=await send(b,order);
  assert.equal(reply.receipt.server,1);assert.equal(reply.duel.server,2);assert.equal(reply.replayed,true);
  assert.equal((await send(a,order)).status,404);assert.equal((await read(a)).duel.wins,1);
  assert.doesNotMatch(JSON.stringify(reply),/session|seed|inventory|cookie|password/i);
});
