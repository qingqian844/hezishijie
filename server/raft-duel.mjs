import {randomInt,randomUUID} from 'node:crypto';
import {ApiError} from './auth.mjs';
import {count} from './island-inventory.mjs';
import {createRaftSpoils} from './raft-spoils.mjs';
import {createRaftExchange} from './raft-exchange.mjs';
import {trade} from '../public/legacy/canvas/rafts/shells.mjs';
import {prizeAction} from '../public/legacy/canvas/rafts/loot.mjs';
import {ANGLES,CAMPS,ITEMS,RACE,canRow,resolveVolley,exitStage} from '../public/legacy/canvas/rafts/course.mjs';
import {turns,acting,jobAt,canLaunch,resolveTurn} from '../public/legacy/canvas/rafts/turns.mjs';

const reject=(key,message,status=409)=>{throw new ApiError(status,'RAFT_DUEL_'+key,message);};
const invalid=()=>reject('FORM','请按四人木筏的选项操作。',400);
const uuid=v=>typeof v==='string'&&/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(v);
const common=['action','owner','station','requestId'];
const fields=new Map([
  ['resign',['roomId','round']],
  ['create',['camp']],['join',['camp','roomId']],['ready',['roomId','lineup']],
  ['row',['roomId','round','step']],['aim',['roomId','round','angle','item']],['leave',['roomId','stage']]
]);
function validate(body){
  if(!body||Array.isArray(body)||typeof body!=='object'||!fields.has(body.action))invalid();
  const keys=common.concat(fields.get(body.action));
  if(turns(body))keys.push('mode');
  else if(body.action==='resign')invalid();
  if(keys.length!==Object.keys(body).length||keys.some(k=>!Object.hasOwn(body,k))||
     !uuid(body.requestId)||typeof body.owner!=='string'||!Number.isSafeInteger(body.station)||body.station<1||
     'roomId' in body&&!uuid(body.roomId)||'stage'in body&&!['board','active','result'].includes(body.stage)||'camp' in body&&!CAMPS.includes(body.camp)||
     'lineup' in body&&(!Number.isSafeInteger(body.lineup)||body.lineup<1)||
     'round' in body&&(!Number.isSafeInteger(body.round)||body.round<1||!turns(body)&&body.round>RACE.rounds)||
     'step' in body&&![-1,0,1].includes(body.step)||
     'angle' in body&&(!ANGLES.includes(body.angle)||!ITEMS.includes(body.item)))invalid();
  return JSON.stringify(keys.map(k=>body[k]));
}

const blank=()=>[null,null,null,null];
const ensure=result=>{
  if(result.changes!==1)reject('SAVE','木筏记录发生变化，请核对原单。',503);
};
function newRoom(server,code,at){
  return {id:randomUUID(),server,code,phase:'board',lineup:0,round:0,due:at+RACE.board,paused:false,
    crew:blank(),orders:blank(),hp:[RACE.hp,RACE.hp],boats:[1,1],ice:[false,false],large:[false,false],
    last:null,reason:'',winner:null};
}
function finish(r,time,reason,winner=null){
  r.phase='result';r.reason=reason;r.winner=winner;r.due=time+RACE.history;
  r.orders=blank();r.paused=false;
}
function begin(r,time){
  r.round++;r.phase='orders';r.due=time+RACE.orders;r.orders=blank();r.paused=false;
}
function changeLineup(r){
  r.lineup++;
  for(const seat of r.crew)if(seat)seat.ready=false;
}
function fresh(r,t){
  return r.crew.every(seat=>!seat||t-seat.seen<RACE.grace);
}
function full(r){return r.crew.every(Boolean);}
function freeSeat(r,camp){
  return r.crew.findIndex((p,i)=>!p&&CAMPS[i>>1]===camp);
}

// Store only the players' accounts and public names, never their connection
// credentials. A short disconnect can be resumed by the same player. The
// former socket cannot act once the live scene belongs to another session.
export function createRaftDuel({db,now,transaction,persist,requireProfile,getLiveActor,blocked,isDeploymentDraining,legacy}){
  db.exec(`CREATE TABLE IF NOT EXISTS raft_duel_rooms(
   id TEXT PRIMARY KEY,code TEXT NOT NULL UNIQUE,station INTEGER NOT NULL,phase TEXT NOT NULL,
   due INTEGER NOT NULL,state TEXT NOT NULL CHECK(json_valid(state))) STRICT;
   CREATE INDEX IF NOT EXISTS raft_duel_lobby ON raft_duel_rooms(station,phase,due);
   CREATE TABLE IF NOT EXISTS raft_duel_members(
   account TEXT PRIMARY KEY REFERENCES users(account) ON DELETE CASCADE,
   room TEXT NOT NULL REFERENCES raft_duel_rooms(id) ON DELETE CASCADE,
   seat INTEGER NOT NULL CHECK(seat BETWEEN 0 AND 3),UNIQUE(room,seat)) STRICT;
   CREATE TABLE IF NOT EXISTS raft_duel_receipts(
   account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,request_id TEXT NOT NULL,
   signature TEXT NOT NULL,receipt TEXT NOT NULL CHECK(json_valid(receipt)),at INTEGER NOT NULL,
   PRIMARY KEY(account,request_id)) STRICT;
   CREATE INDEX IF NOT EXISTS raft_duel_old ON raft_duel_receipts(at);`);
  const sql=s=>db.prepare(s);
  const spoils=createRaftSpoils({db,persist,uuid,isDeploymentDraining});
  // World battle tables are initialized after the raft service.
  let campOf;
  const mine=sql('SELECT r.state,m.seat FROM raft_duel_members m JOIN raft_duel_rooms r ON r.id=m.room WHERE m.account=?');
  const byId=sql('SELECT state FROM raft_duel_rooms WHERE id=?');
  const pending=sql("SELECT state FROM raft_duel_rooms WHERE station=? AND phase='board' AND due>? ORDER BY due,id");
  const number=sql('SELECT 1 FROM raft_duel_rooms WHERE code=?');
  const create=sql('INSERT INTO raft_duel_rooms VALUES(?,?,?,?,?,?)');
  const add=sql('INSERT INTO raft_duel_members(account,room,seat) VALUES(?,?,?)');
  const remove=sql('DELETE FROM raft_duel_members WHERE account=? AND room=?');
  const countSeats=sql('SELECT 1 FROM raft_duel_members WHERE room=?');
  const write=sql('UPDATE raft_duel_rooms SET phase=?,due=?,state=? WHERE id=?');
  const drop=sql('DELETE FROM raft_duel_rooms WHERE id=?');
  const old=sql('SELECT signature,receipt FROM raft_duel_receipts WHERE account=? AND request_id=?');
  const record=sql('INSERT INTO raft_duel_receipts VALUES (?,?,?,?,?)');
  const prune=sql('DELETE FROM raft_duel_receipts WHERE at<?');
  const stale=sql("DELETE FROM raft_duel_rooms WHERE (phase='result' AND due<=?) OR due<=?");
  const camp=a=>(campOf??=sql('SELECT camp FROM world_battle_camps WHERE account=?')).get(a)?.camp||'';
  const market=createRaftExchange({db,requireProfile,persist,getLiveActor,blocked,camp,mine,legacy,uuid,isDeploymentDraining});
  const save=r=>ensure(write.run(r.phase,r.due,JSON.stringify(r),r.id));
  function code(){
    for(let i=0;i<20;i++){
      const n=String(randomInt(10000,100000));
      if(!number.get(n))return n;
    }
    reject('BUSY','海滩很热闹，请稍后再放筏。');
  }
  function location(account,server,sessionId){
    const v=getLiveActor(account,{sessionId});
    return !!(v&&v.scene==='beach'&&v.server===server&&!v.owner&&!v.teamId&&
      (v.account==null||v.account===account)&&(!sessionId||v.sessionId==null||v.sessionId===sessionId));
  }
  function current(account,ctx){
    const p=requireProfile(account);
    if(!ctx?.sessionId||p.scene!=='beach'||p.visitOwner||p.visitTeamId||
       !location(account,p.server,ctx.sessionId)||ctx.server!=null&&ctx.server!==p.server||
       ctx.scene!=null&&ctx.scene!==p.scene)
      reject('HERE','请回到同站海滩，等场景连好再上筏。');
    return p;
  }
  function incompatible(r,extra){
    if(!blocked)return false;
    const accounts=r.crew.filter(Boolean).map(m=>m.account);
    if(extra)accounts.push(extra);
    return accounts.some((a,i)=>accounts.slice(i+1).some(b=>blocked(a,b)));
  }
  function connected(r,m,t){
    return !!m&&!m.awaiting&&t-m.seen<RACE.fresh&&location(m.account,r.server);
  }
  // Rejoining the beach is not a vote to resume a countdown. Remember
  // every missing seat until its player checks this game again.
  function markMissing(r,t){
    let changed=false;
    for(const m of r.crew){
      if(m&&!m.awaiting&&!connected(r,m,t)){m.awaiting=true;changed=true;}
    }
    return changed;
  }
  // Carrying a crab for the match is required. Neither it nor the two
  // optional practice throws are sold, spent, transferred or rewarded here.
  function eligible(r){
    return r.crew.every((m,i)=>{
      const p=requireProfile(m.account),items=p.inventory.items;
      const extra=r.orders[i]?.item;
      return p.scene==='beach'&&p.server===r.server&&!p.visitOwner&&!p.visitTeamId&&
        camp(m.account)===CAMPS[i>>1]&&count(items,ITEMS[0])>0&&(!extra||count(items,extra)>0);
    });
  }
  function launch(r,t){
    if(!eligible(r))return finish(r,t,'kit');
    const volley=turns(r)?resolveTurn(r):resolveVolley(r);
    r.last={...volley,at:t};r.hp=volley.after;r.ice=volley.ice;r.large=volley.big;
    if(volley.reason){finish(r,t,volley.reason,volley.winner);spoils.settle(r,t);}
    else begin(r,t);
  }
  // Only an authoritative read/command can settle a due volley. There is
  // no timer that can fire in a stale room or after a different turn began.
  function sync(account,t){
    const ref=mine.get(account);
    if(!ref)return null;
    const r=JSON.parse(ref.state),i=ref.seat,me=r.crew[i];
    if(me?.account!==account)reject('STATE','席位需要核对。');
    if(r.phase==='result'){
      if(t>=r.due){drop.run(r.id);return null;}
      return r;
    }
    if(!fresh(r,t)||r.phase!=='countdown'&&t>=r.due){
      finish(r,t,'timeout');save(r);return r;
    }
    if(incompatible(r)){finish(r,t,'left');save(r);return r;}
    let changed=false;
    if(me.awaiting||t-me.seen>=2500){delete me.awaiting;me.seen=t;changed=true;}
    if(r.phase==='countdown'){
      if(markMissing(r,t))changed=true;
      if(r.crew.some(m=>m.awaiting)){
        if(!r.paused){r.paused=true;r.due=t+RACE.grace;changed=true;}
        else if(t>=r.due){finish(r,t,'timeout');changed=true;}
      }else if(r.paused){
        r.paused=false;r.due=t+RACE.countdown;changed=true;
      }else if(t>=r.due){
        launch(r,t);changed=true;
      }
    }
    if(changed)save(r);
    return r;
  }
  function openings(p,t){
    const rooms=[];
    for(const row of pending.iterate(p.server,t)){
      const r=JSON.parse(row.state);
      if(full(r)||!fresh(r,t)||incompatible(r,p.account)||!r.crew.some(m=>connected(r,m,t)))continue;
      rooms.push({id:r.id,code:r.code,names:r.crew.map(m=>m?.name??null),due:r.due,
        ...(turns(r)?{mode:r.mode,first:r.first}:{})});
      if(rooms.length>=50)break;
    }
    return rooms;
  }
  function view(r,account,t){
    if(!r)return null;
    const seat=r.crew.findIndex(m=>m?.account===account);
    const crew=r.crew.map((m,i)=>m?{name:m.name,ready:m.ready,online:connected(r,m,t),locked:!!r.orders[i]}:null);
    // Neither aim nor ammunition is reported to the opposing team before
    // launch. The public boat positions are shared as the paddlers move.
    const orders=r.orders.map((o,i)=>!o||(i>>1)!==(seat>>1)?null:o);
    const {id,code,phase,lineup,round,due,paused,hp,boats,ice,large,last,reason,winner}=r;
    return {id,code,phase,lineup,round,due,paused,hp,boats,ice,large,last,reason,winner,seat,crew,orders,
      ...(turns(r)?{mode:r.mode,first:r.first}:{}),...(reason==='resign'?{resigned:r.resigned}:{})};
  }
  function packet(p,t,r){
    const {account,server,scene}=p;
    const items=Object.fromEntries(ITEMS.map(id=>[id,count(p.inventory.items,id)]));
    const oldBoat=!!legacy(account);
    const side=camp(account);
    const exchange=r||oldBoat?null:market.view(p,t);
    return {serverTime:t,exchange,spoils:spoils.view(p,side,r,t),duel:{version:1,account,server,scene,camp:side,items,oldBoat,
      waiting:r||oldBoat?[]:openings(p,t),room:view(r,account,t)}};
  }
  function checkKit(p,b){
    if(!CAMPS.includes(camp(p.account)))reject('CAMP','请先到巨石阵点中央圆盘选择阵营。');
    if(b.camp&&camp(p.account)!==b.camp)reject('CAMP','阵营变了，请重新查看席位。');
    if(!count(p.inventory.items,ITEMS[0]))reject('CRAB','每人都要带一只螃蟹，到海滩赶海能找到。');
    if(b.item&&!count(p.inventory.items,b.item))reject('ITEM','背包里没有这种投掷物了。');
  }
  function board(p,b,t){
    if(market.busy(p.account,t))reject('TRADE','请先撤下换物牌再上筏。');
    if(legacy(p.account))reject('OLD','请先回双人码头离开原木筏。');
    checkKit(p,b);
    let r;
    if(b.action==='create'){
      r=newRoom(p.server,code(),t);
      if(turns(b)){r.mode='turns';r.first=CAMPS.indexOf(b.camp);}
      ensure(create.run(r.id,r.code,r.server,r.phase,r.due,JSON.stringify(r)));
    }else{
      const row=byId.get(b.roomId);
      r=row&&JSON.parse(row.state);
      if(!r||r.phase!=='board'||r.server!==p.server||r.due<=t||!fresh(r,t)||
         incompatible(r,p.account)||!r.crew.some(m=>connected(r,m,t)))
        reject('ROOM','这条筏已开走或不在本站，请刷新码头。');
    }
    if(turns(r)!==turns(b))reject('MODE','请按码头标明的玩法重新选房。');
    const i=freeSeat(r,b.camp);
    if(i<0)reject('FULL','本阵营的两个席位已满。');
    r.crew[i]={account:p.account,name:p.name,ready:false,seen:t};
    changeLineup(r);
    ensure(add.run(p.account,r.id,i));save(r);
    return r;
  }
  function leave(r,account,t){
    const seat=r.crew.findIndex(m=>m?.account===account);
    ensure(remove.run(account,r.id));
    if(!countSeats.get(r.id)){ensure(drop.run(r.id));return;}
    if(r.phase==='result')return;
    if(r.phase==='board'){
      r.crew[seat]=null;changeLineup(r);
    }else finish(r,t,'left');
    save(r);
  }
  function play(p,b,t,r){
    const {account}=p;
    if(b.action!=='leave'&&isDeploymentDraining?.())reject('PAUSE','正在更新，先保留原单。',503);
    if(b.action==='create'||b.action==='join'){
      if(r)reject('SEATED','请先退出当前四人木筏。');
      return board(p,b,t);
    }
    if(!r||b.roomId!==r.id)reject('ROOM','这条筏已经不在原处。');
    if(turns(r)!==turns(b))reject('MODE','本房玩法不同，请重新打开木筏。');
    if(b.action==='leave'){
      if(b.stage!==exitStage(r.phase))reject('STAGE','木筏状态变了，请重新确认是否离开。');
      leave(r,account,t);return null;
    }
    if(r.phase==='result')reject('OVER','本场已经结束，请查看战报。');
    checkKit(p,b);
    const seat=r.crew.findIndex(m=>m?.account===account),side=seat>>1;
    if(CAMPS[side]!==camp(account))reject('CAMP','阵营有变，请退出后重新入场。');
    if(b.action==='resign'){
      if(!turns(r)||r.phase!=='orders'||b.round!==r.round)
        reject('TURN','已经倒数或换手，请重新查看本场。');
      r.resigned=seat;
      finish(r,t,'resign',1-side);save(r);return r;
    }
    if(b.action==='ready'){
      if(r.phase!=='board'||b.lineup!==r.lineup||!full(r)||r.crew[seat].ready)
        reject('LINEUP','请等两队各到两人，再按当前名单准备。');
      r.crew[seat].ready=true;
      if(r.crew.every(m=>m.ready)){
        if(!r.crew.every(m=>connected(r,m,t)))reject('OFFLINE','有队友还没回来，等四人都在再出发。');
        if(!eligible(r))reject('KIT','有人没带齐螃蟹或阵营有变，请先核对。');
        spoils.arm(r,t);begin(r,t);
      }
    }else{
      if(r.phase!=='orders'||b.round!==r.round||r.orders[seat])
        reject('TURN','这一手已经锁好或已换回合。');
      if(!acting(r,seat))reject('WAIT','现在由对方进攻，下次轮到本队。');
      if(jobAt(r,seat)!==b.action)reject('ROLE','这一回合请按你的分工操作。');
      if(b.action==='row'){
        if(!canRow(r.boats[side],b.step,r.ice[side]))reject('WATER','这一步划不动，请按当前船位选择。');
        r.orders[seat]={step:b.step};r.boats[side]+=b.step;
      }else r.orders[seat]={angle:b.angle,item:b.item};
      if(canLaunch(r)){
        r.phase='countdown';markMissing(r,t);
        r.paused=r.crew.some(m=>m.awaiting);
        r.due=t+(r.paused?RACE.grace:RACE.countdown);
      }
    }
    save(r);return r;
  }
  function act(account,body,ctx){
    if(trade(body)){
      const reply=transaction(()=>{
        const p=current(account,ctx),t=now();
        if(uuid(body.requestId)&&(old.get(account,body.requestId)||spoils.used(account,body.requestId)))
          reject('REUSE','这张单号已用于别的操作。');
        const r=sync(account,t),result=market.action(p,body,t);
        if(result.error)return result;
        return {...packet(result.profile,t,r),...result};
      });
      // An invalidated invitation has to stay cancelled, even when its
      // owner learns about the departure through the attempted command.
      if(reply.error)throw reply.error;
      return reply;
    }
    if(prizeAction(body))return transaction(()=>{
      const p=current(account,ctx),t=now();
      if(uuid(body.requestId)&&(old.get(account,body.requestId)||market.used(account,body.requestId)))reject('REUSE','这张单号已用于别的操作。');
      const r=sync(account,t),result=spoils.take(p,body,t,r,!!legacy(account));
      return {...packet(p,t,r),...result};
    });
    const signature=validate(body);

    return transaction(()=>{
      const p=current(account,ctx),t=now();
      if(body.owner!==account||body.station!==p.server)reject('OWNER','角色或站台变了，请重新打开木筏。');
      if(market.used(account,body.requestId)||spoils.used(account,body.requestId))reject('REUSE','这张单号已用于别的操作。');
      const prior=old.get(account,body.requestId);
      if(prior&&prior.signature!==signature)reject('REUSE','原单内容不同，请重新核对。');
      stale.run(t,t-RACE.history);
      const before=sync(account,t);
      if(prior)return {...packet(p,t,before),receipt:JSON.parse(prior.receipt),replayed:true};
      const priorSeat=before?.crew.findIndex(m=>m?.account===account);
      const after=play(p,body,t,before),source=after||before;
      const receipt={...body,at:t,roomId:source.id,seat:priorSeat??source.crew.findIndex(m=>m?.account===account)};
      prune.run(t-86400000);
      ensure(record.run(account,body.requestId,signature,JSON.stringify(receipt),t));
      return {...packet(p,t,after),receipt,replayed:false};
    });
  }
  function get(account,ctx){
    return transaction(()=>{
      const p=current(account,ctx),t=now();
      return packet(p,t,sync(account,t));
    });
  }
  function depart(account){
    market.depart(account);
    const ref=mine.get(account);
    if(ref)leave(JSON.parse(ref.state),account,now());
  }
  const busy=account=>{
    if(market.busy(account,now()))return true;
    const row=mine.get(account);
    if(!row)return false;
    const r=JSON.parse(row.state);
    return r.phase!=='result'&&fresh(r,now())&&(r.phase==='countdown'||r.due>now());
  };
  return {act,get,depart,busy};
}
