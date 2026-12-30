// One private voucher per winning seat. It outlives the short-lived game
// report. No wallet or inventory write happens on a poll, even if the
// polling client is the one to settle the final shot.
import {ApiError} from './auth.mjs';
import {count,give} from './island-inventory.mjs';
import {CAMPS} from '../public/legacy/canvas/rafts/course.mjs';
import {tracks,finds,lootDay} from '../public/legacy/canvas/rafts/loot.mjs';

const reject=(code,text,status=409)=>{throw new ApiError(status,'RAFT_SPOILS_'+code,text);};
const columns=['owner','requestId','station','roomId','item','at','action'];
const kinds=['material','token'];
const validKind=key=>kinds.includes(key);
const positive=n=>Number.isSafeInteger(n)&&n>0;
function voucher(row){
  const {room:roomId,code,station:port,day,kind,camp,item,at}=row;
  return {roomId,code,port,day,kind,camp,item,at};
}

export function createRaftSpoils({db,persist,uuid,isDeploymentDraining}){
  db.exec(`CREATE TABLE IF NOT EXISTS raft_duel_spoils(
    account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
    room TEXT NOT NULL, code TEXT NOT NULL, station INTEGER NOT NULL, at INTEGER NOT NULL,
    day TEXT NOT NULL, kind TEXT NOT NULL CHECK(kind IN ('token','material')),
    camp TEXT NOT NULL CHECK(camp IN ('konglong','tuzhu')), item TEXT NOT NULL,
    claim_id TEXT, receipt TEXT CHECK(receipt IS NULL OR json_valid(receipt)),
    PRIMARY KEY(account,room),UNIQUE(account,day,kind),UNIQUE(account,claim_id),
    CHECK((claim_id IS NULL)=(receipt IS NULL))) STRICT;
    CREATE INDEX IF NOT EXISTS raft_spoils_queue ON raft_duel_spoils(account,at DESC) WHERE receipt IS NULL;
    CREATE INDEX IF NOT EXISTS raft_spoils_history ON raft_duel_spoils(account,json_extract(receipt,'$.revision') DESC) WHERE receipt IS NOT NULL;`);
  const sql=s=>db.prepare(s);
  const grant=sql(`INSERT INTO raft_duel_spoils(account,room,code,station,at,day,kind,camp,item)
    VALUES(?,?,?,?,?,?,?,?,?) ON CONFLICT(account,day,kind) DO NOTHING`);
  const earned=sql('SELECT kind FROM raft_duel_spoils WHERE account=? AND day=?');
  const issued=sql('SELECT * FROM raft_duel_spoils WHERE account=? AND room=?');
  const first=sql('SELECT * FROM raft_duel_spoils WHERE account=? AND receipt IS NULL ORDER BY at DESC,room LIMIT 1');
  const waiting=sql('SELECT count(*) n FROM raft_duel_spoils WHERE account=? AND receipt IS NULL');
  const recent=sql(`SELECT receipt FROM raft_duel_spoils WHERE account=? AND receipt IS NOT NULL
    ORDER BY json_extract(receipt,'$.revision') DESC LIMIT 1`);
  const used=sql('SELECT receipt FROM raft_duel_spoils WHERE account=? AND claim_id=?');
  const collect=sql('UPDATE raft_duel_spoils SET claim_id=?,receipt=? WHERE account=? AND room=? AND receipt IS NULL');
  // The island journal starts after the raft store. Read its actual, still
  // open ticket. Even a same-millisecond cancel and reaccept changes the ID.
  let found;
  const ticket=(a,c)=>(found??=sql(`SELECT ticket,accepted_at AS at FROM island_fossil_tasks
    WHERE account=? AND piece=? AND ticket IS NOT NULL`)).get(a,tracks[c].piece);
  const eligible=(a,c,t)=>{
    const q=ticket(a,c);
    return q&&q.at<=t&&lootDay(q.at)===lootDay(t)?q:null;
  };
  function arm(r,t){
    if(r.mode!=='turns'||r.phase!=='board'||r.round!==0)return;
    r.spoils={day:lootDay(t),proofs:r.crew.map((m,i)=>eligible(m.account,CAMPS[i>>1],t))};
  }
  function kindFor(r,i,t){
    const start=r.spoils?.proofs?.[i];
    if(!start||r.spoils.day!==lootDay(t))return 'token';
    const q=eligible(r.crew[i].account,CAMPS[i>>1],t);
    return q&&q.at===start.at&&q.ticket===start.ticket?'material':'token';
  }
  function settle(r,t){
    if(!r.spoils||r.mode!=='turns'||r.reason!=='empty'||r.round<3||![0,1].includes(r.winner)||
       r.hp[1-r.winner]!==0||r.hp[r.winner]<=0||!r.crew.every(m=>m?.ready))return;
    const camp=CAMPS[r.winner],day=lootDay(t);
    // Both members have played. Do not expose either teammate's task,
    // inventory or claim history through the public crew object or report.
    r.spoils.won={};
    for(const i of [r.winner*2,r.winner*2+1]){
      const kind=kindFor(r,i,t);
      const {changes}=grant.run(r.crew[i].account,r.id,r.code,r.server,t,day,kind,camp,tracks[camp][kind]);
      r.spoils.won[i]={kind,issued:changes===1};
    }
    delete r.spoils.proofs;
  }
  function view(p,camp,r,t){
    const {account,server,revision}=p,day=lootDay(t);
    const stock=Object.fromEntries(Object.keys(finds).map(id=>[id,count(p.inventory.items,id)]));
    const done=earned.all(account,day).map(row=>row.kind);
    const task=!tracks[camp]||!ticket(account,camp)?'none':eligible(account,camp,t)?'today':'past';
    const seat=r?.crew.findIndex(m=>m?.account===account),latest=recent.get(account),offer=first.get(account);
    const active=r?.mode==='turns'&&r?.spoils&&r.phase!=='result'?kindFor(r,seat,t):null;
    const win=r?.spoils?.won?.[seat];
    const match=win?{...win,claimed:!!issued.get(account,r.id)?.receipt}:null;
    return {owner:account,station:server,camp,day,revision:revision??0,stock,task,active,match,
      material:done.includes('material'),token:done.includes('token'),
      pending:waiting.get(account).n,offer:offer?voucher(offer):null,latest:latest?JSON.parse(latest.receipt):null};
  }
  function take(p,b,t,room,legacy){
    if(Array.isArray(b)||Object.keys(b).length!==columns.length||columns.some(k=>!Object.hasOwn(b,k))||
       !uuid(b.roomId)||!uuid(b.requestId)||!positive(b.station)||!positive(b.at)||
       typeof b.item!=='string'||!Object.hasOwn(finds,b.item))
      reject('FORM','请打开本人的战利品袋，核对原单。',400);
    if(b.owner!==p.account)reject('OWNER','角色已变，请重新查看自己的战利品。');
    const prior=used.get(p.account,b.requestId);
    if(prior){
      const receipt=JSON.parse(prior.receipt);
      if(columns.some(k=>k!=='action'&&receipt[k]!==b[k]))reject('REUSE','原单内容不同，请重新核对。');
      return {profile:p,receipt,replayed:true};
    }
    if(b.action==='checkSpoils')reject('NOT_FOUND','没查到这笔领取。请核对待领取清单。');
    if(isDeploymentDraining?.())reject('PAUSE','正在更新，请稍后再查。',503);
    if(b.station!==p.server)reject('STATION','已经换站，请重新确认。');
    if(legacy||room&&room.phase!=='result')reject('BUSY','请先结束本场木筏。');
    const row=issued.get(p.account,b.roomId);
    if(!row||b.item!==row.item||b.at!==row.at||!validKind(row.kind)||tracks[row.camp][row.kind]!==b.item)
      reject('ORDER','战利品和原单不符，请重新核对。');
    if(row.receipt)reject('CLAIMED','这一份已入包，请看领取记录。');
    const bag=p.inventory.items,before=count(bag,b.item);
    give(bag,b.item);persist(p);
    const receipt={...b,...voucher(row),claimedAt:t,before,after:before+1,revision:p.revision};
    if(collect.run(b.requestId,JSON.stringify(receipt),p.account,row.room).changes!==1)
      reject('STALE','领取记录有变化，请查原单。');
    return {profile:p,receipt,replayed:false};
  }
  return {arm,settle,view,take,used:(a,id)=>!!used.get(a,id)};
}
