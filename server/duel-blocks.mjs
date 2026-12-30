import {randomBytes,randomInt} from 'node:crypto';
import {ApiError} from './auth.mjs';
import '../public/legacy/canvas/tetris/engine.js';

// 项目中的单人方块引擎原样复用。只持久化双方对战状态，不访问单人奖励票和榜分。
// 同序、三块实操、倒计时、限时比消行、先堆顶者负均为本机对战规则。
const {Game}=globalThis.BoxTetris;
const scene='gamehall',waitMs=120000,delayMs=3000,playMs=60000,graceMs=15000,frameMs=50;
const moves={left:g=>g.move(-1),right:g=>g.move(1),rotate:g=>g.rotate(1),
  back:g=>g.rotate(-1),down:g=>g.softDrop(),drop:g=>g.hardDrop()};
const forms={create:['requestId'],join:['requestId','roomId'],check:['requestId'],
  sync:['roomId'],leave:['requestId','roomId'],key:['requestId','roomId','seq','key']};
function fail(code,message,status=409){throw new ApiError(status,'BLOCKS_'+code,message);}
function ensure(change){if(change.changes!==1)fail('WRITE','对战没有保存，请重新查看进度。');}
function validate(body){
  const {action,roomId,requestId,seq,key}=body||{};
  const fields=typeof action==='string'&&Object.hasOwn(forms,action)&&forms[action];
  if(!fields||Array.isArray(body)||Object.keys(body).length!==fields.length+1||!fields.every(k=>Object.hasOwn(body,k))||
    fields.includes('requestId')&&(typeof requestId!=='string'||!/^[-_a-zA-Z0-9]{12,80}$/.test(requestId))||
    fields.includes('roomId')&&(typeof roomId!=='string'||!/^[a-f0-9]{32}$/.test(roomId))||
    action==='key'&&(!Number.isSafeInteger(seq)||seq<1||typeof key!=='string'||!Object.hasOwn(moves,key)))
    fail('FIELDS','只能提交本桌按键，不能填写比分或胜负。',400);
}
function member(p,session,time){
  return {account:p.account,name:p.name,session,seenAt:time,seq:0,played:0,
    game:null,seed:null,piece:1,touched:0};
}
function engine(peer){
  // 两人各有一份相同种子，某人加速落底不会拿走对手的下一块。
  const random=()=>((peer.seed=(Math.imul(1664525,peer.seed)+1013904223)>>>0)/4294967296);
  const game=peer.game?Object.assign(Object.create(Game.prototype),peer.game,{random,onOver(){},onClear(){}}):
    new Game({random});
  if(!peer.game)game.reset();
  game.spawn=()=>{peer.piece++;Game.prototype.spawn.call(game);};
  peer.game=game;
  return game;
}
function decode(row){
  if(!row)return null;
  const room=JSON.parse(row.state);
  for(const side of room.players)if(side.game)engine(side);
  return room;
}
function viewRoom(room){
  if(!room)return null;
  const {roomId,server,status,host,createdAt,expiresAt,startsAt,endsAt,closedAt,winner,reason}=room;
  return {roomId,server,scene,status,host,createdAt,expiresAt,startsAt,endsAt,closedAt,winner,reason,
    players:room.players.map(({account,name,seq,seenAt,played,game:g})=>{
      const game=g?{board:g.board,active:g.active,next:g.next,score:g.score,lines:g.lines,
        level:g.level,status:g.status,ghostY:g.status==='playing'?g.ghostY():0}:null;
      return {account,name,seq,seenAt,played,game};
    })};
}
function receipt(row){
  return {account:row.account,action:row.action,requestId:row.request_id,roomId:row.room_id,
    server:row.station,at:row.at,seq:row.seq,key:row.control};
}
function deadline(room){
  const idle=Math.min(...room.players.map(p=>p.seenAt))+graceMs;
  return room.status==='waiting'?Math.min(room.createdAt+waitMs,idle):idle;
}

export function createDuelBlocks({duelReady,duelWon,db,transaction,now,requireProfile,getLiveActor,blocked,isDeploymentDraining}){
  db.exec(`CREATE TABLE IF NOT EXISTS duel_block_rooms(
      id TEXT PRIMARY KEY,station INTEGER NOT NULL,status TEXT NOT NULL CHECK(status IN ('waiting','playing','closed')),
      due INTEGER NOT NULL,state TEXT NOT NULL CHECK(json_valid(state))) STRICT;
    CREATE INDEX IF NOT EXISTS duel_block_waiting ON duel_block_rooms(station,status,due);
    CREATE TABLE IF NOT EXISTS duel_block_members(
      room_id TEXT NOT NULL REFERENCES duel_block_rooms(id) ON DELETE CASCADE,
      account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
      outcome TEXT CHECK(outcome IN ('win','loss','draw','void')),closed_at INTEGER,
      PRIMARY KEY(room_id,account),CHECK((outcome IS NULL)=(closed_at IS NULL))) STRICT;
    CREATE UNIQUE INDEX IF NOT EXISTS duel_block_current ON duel_block_members(account) WHERE outcome IS NULL;
    CREATE INDEX IF NOT EXISTS duel_block_past ON duel_block_members(account,closed_at DESC);
    CREATE TABLE IF NOT EXISTS duel_block_orders(
      account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,request_id TEXT NOT NULL,
      action TEXT NOT NULL CHECK(action IN ('create','join','leave','key')),
      room_id TEXT NOT NULL REFERENCES duel_block_rooms(id) ON DELETE CASCADE,station INTEGER NOT NULL,at INTEGER NOT NULL,
      seq INTEGER,control TEXT,PRIMARY KEY(account,request_id),
      CHECK((action='key')=(seq IS NOT NULL) AND (seq IS NULL)=(control IS NULL))) STRICT;
    CREATE UNIQUE INDEX IF NOT EXISTS duel_block_seqs ON duel_block_orders(room_id,account,seq) WHERE seq IS NOT NULL`);
  const prepare=(sql)=>db.prepare(sql);
  const lookup=prepare('SELECT state FROM duel_block_rooms WHERE id=?');
  const active=prepare(`SELECT r.state FROM duel_block_members m JOIN duel_block_rooms r ON r.id=m.room_id
    WHERE m.account=? AND m.outcome IS NULL`);
  const last=prepare(`SELECT r.state FROM duel_block_members m JOIN duel_block_rooms r ON r.id=m.room_id
    WHERE m.account=? AND m.outcome IS NOT NULL ORDER BY m.closed_at DESC,m.rowid DESC LIMIT 1`);
  const stats=prepare(`SELECT count(*) FILTER(WHERE outcome='win') wins,count(*) FILTER(WHERE outcome='loss') losses,
    count(*) FILTER(WHERE outcome='draw') draws FROM duel_block_members WHERE account=?`);
  const lobby=prepare("SELECT state FROM duel_block_rooms WHERE station=? AND status='waiting' AND due>? ORDER BY due DESC");
  const insert=prepare("INSERT INTO duel_block_rooms(id,station,status,due,state) VALUES(?,?,'waiting',?,?)");
  const update=prepare("UPDATE duel_block_rooms SET status=?,due=?,state=? WHERE id=? AND status!='closed'");
  const seat=prepare('INSERT INTO duel_block_members(room_id,account) VALUES(?,?)');
  const finish=prepare('UPDATE duel_block_members SET outcome=?,closed_at=? WHERE account=? AND room_id=? AND outcome IS NULL');
  const oldOrder=prepare('SELECT * FROM duel_block_orders WHERE account=? AND request_id=?');
  const order=prepare(`INSERT INTO duel_block_orders(account,request_id,action,room_id,station,at,seq,control)
    VALUES(?,?,?,?,?,?,?,?)`);

  function present(account,server,sessionId){
    if(!sessionId)return false;
    const live=getLiveActor(account,{sessionId});
    if(!live||live.server!==server||live.scene!==scene||live.owner||live.teamId||
      live.account!=null&&live.account!==account||live.sessionId!=null&&live.sessionId!==sessionId)return false;
    const p=requireProfile(account);
    return p.server===server&&p.scene===scene&&!p.visitOwner&&!p.visitTeamId;
  }
  function waiting(account,server,time){
    const rooms=[];
    for(const row of lobby.iterate(server,time)){
      const r=decode(row),side=r.players[0];
      if(r.host===account||blocked?.(r.host,account)||!present(r.host,server,side.session))continue;
      rooms.push({roomId:r.roomId,server,host:r.host,name:side.name,expiresAt:r.expiresAt});
      if(rooms.length===50)break;
    }
    return rooms;
  }
  function packet(p,ctx,time){
    const {server,scene:location,account}=p,room=decode(active.get(account));
    const available=(!room||room.server===server)&&present(account,server,ctx?.sessionId);
    return {serverTime:time,duel:{account,server,scene:location,available,room:viewRoom(room),
      waiting:available&&!room?waiting(account,server,time):[],last:viewRoom(decode(last.get(account))),...stats.get(account)}};
  }
  function save(room){
    if(room.status!=='closed')room.expiresAt=deadline(room);
    ensure(update.run(room.status,room.expiresAt,JSON.stringify(room),room.roomId));
  }
  function close(room,time,reason,winner=null){
    room.closedAt=time;room.status='closed';room.reason=reason;room.winner=winner;
    for(const side of room.players){
      const outcome=winner?(winner===side.account?'win':'loss'):reason==='draw'?'draw':'void';
      ensure(finish.run(outcome,time,side.account,room.roomId));
    }
    save(room);
    if(winner&&room.recordPlayers?.includes(winner))duelWon?.(winner);
  }
  function decide(room,time){
    const [a,b]=room.players,x=a.game,y=b.game,topX=x.status==='over',topY=y.status==='over';
    if(!topX&&!topY&&time<room.endsAt)return false;
    if(room.players.some(side=>!present(side.account,room.server,side.session)))close(room,time,'away');
    else if(a.played<3||b.played<3)close(room,time,'short');
    else if(topX&&topY||!topX&&!topY&&x.lines===y.lines)close(room,time,'draw');
    else if(topX||topY)close(room,time,'top',topX?b.account:a.account);
    else close(room,time,'clock',x.lines>y.lines?a.account:b.account);
    return true;
  }
  function advance(room,time){
    if(time>=room.expiresAt){close(room,time,'idle');return true;}
    if(room.status==='waiting')return false;
    if(blocked?.(room.players[0].account,room.players[1].account)){
      close(room,time,'away');return true;
    }
    // 以共同开局时点的固定帧前进。轮询次数和两边的先后不改变重力或锁定。
    const end=Math.min(room.endsAt,time);
    while(room.clock+frameMs<=end){
      for(const side of room.players)side.game.tick(frameMs);
      room.clock+=frameMs;
      if(decide(room,room.clock))return true;
    }
    return false;
  }
  function depart(account){
    const room=decode(active.get(account));
    if(room)close(room,now(),'away');
  }
  function create(p,session,time){
    const room={roomId:randomBytes(16).toString('hex'),server:p.server,status:'waiting',host:p.account,
      createdAt:time,startsAt:null,endsAt:null,closedAt:null,winner:null,reason:null,
      players:[member(p,session,time)]};
    room.expiresAt=deadline(room);
    ensure(insert.run(room.roomId,room.server,room.expiresAt,JSON.stringify(room)));
    ensure(seat.run(room.roomId,p.account));
    return room;
  }
  function join(p,session,time,roomId){
    const room=decode(lookup.get(roomId)),host=room?.players[0];
    if(!room||room.status!=='waiting'||room.server!==p.server||time>=room.expiresAt||room.host===p.account||
      blocked?.(room.host,p.account)||!present(room.host,room.server,host.session))
      fail('GONE','这张桌已不在本服的等待名单，请刷新。');
    room.status='playing';room.startsAt=time+delayMs;room.endsAt=room.startsAt+playMs;
    room.clock=room.startsAt;
    room.players.push(member(p,session,time));
    room.recordPlayers=room.players.map(side=>side.account).filter(account=>duelReady?.(account));
    const seed=randomInt(4294967296);
    for(const side of room.players){side.seed=seed;side.seenAt=time;engine(side);}
    ensure(seat.run(room.roomId,p.account));
    save(room);
    return room;
  }
  function play(room,side,seq,key,time){
    if(room.status!=='playing'||time<room.startsAt)fail('WAIT','请等两个人到齐、倒计时结束再出手。');
    if(side.seq+1!==seq)fail('SEQ','按键序号已更新，请重读当前棋盘。');
    const piece=side.piece,changed=moves[key](side.game);
    side.seq=seq;
    if(changed&&side.touched!==piece){side.touched=piece;side.played++;}
    if(!decide(room,time))save(room);
  }
  function duelBlocksAction(account,body,ctx){
    validate(body);
    const {action,roomId,requestId,seq=null,key=null}=body;
    return transaction(()=>{
      const p=requireProfile(account),time=now(),session=ctx?.sessionId;
      const view=()=>packet(p,ctx,time),empty=()=>({...view(),receipt:null,replayed:false});
      if(action!=='sync'){
        const old=oldOrder.get(account,requestId);
        if(old){
          if(action!=='check'&&(action!==old.action||roomId!==undefined&&roomId!==old.room_id||
            seq!==old.seq||key!==old.control))fail('CONFLICT','这张操作单已用于另一桌或另一个按键。');
          return {...view(),receipt:receipt(old),replayed:true};
        }
        if(action==='check')fail('MISSING','还没有这次对战操作的回单。',404);
      }
      let room=decode(active.get(account));
      if(action==='create'||action==='join'){
        if(isDeploymentDraining?.())fail('PAUSE','更新中，请稍后再开新桌。',503);
        if(!present(account,p.server,session))fail('ROOM','请先到游戏大棚，等场景连好。');
        if(room&&!advance(room,time))fail('BUSY','你已入桌，请完成本局或先离开。');
        room=action==='create'?create(p,session,time):join(p,session,time,roomId);
      }else{
        if(!room||room.roomId!==roomId){
          if(action==='sync')return view();
          if(action==='key'&&decode(last.get(account))?.roomId===roomId)return empty();
          fail('GONE','该桌已结束，请重新查看本人的对战。');
        }
        if(action==='leave')close(room,time,'left');
        else{
          if(!present(account,room.server,session))fail('ROOM','请回原站游戏大棚继续本局。');
          const side=room.players.find(player=>player.account===account);
          side.session=session;
          if(advance(room,time))return action==='sync'?view():empty();
          side.seenAt=time;
          if(action==='sync'){save(room);return view();}
          play(room,side,seq,key,time);
        }
      }
      ensure(order.run(account,requestId,action,room.roomId,room.server,time,seq,key));
      return {...view(),receipt:receipt(oldOrder.get(account,requestId)),replayed:false};
    });
  }
  return {getDuelBlocks:(account,ctx)=>transaction(()=>packet(requireProfile(account),ctx,now())),duelBlocksAction,depart};
}
