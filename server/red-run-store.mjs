import {createHash} from 'node:crypto';
import {ApiError} from './auth.mjs';
import {propUnits} from './magic-catalog.mjs';
import {replay,validTicket} from '../public/legacy/canvas/red-run/course.mjs';

const isPacket=row=>Array.isArray(row)&&String(row[1])==='16012'&&propUnits(row)>0;
const stock=p=>p.inventory.items.reduce((a,row)=>a+(isPacket(row)?propUnits(row):0),0);
const key=(...args)=>createHash('sha256').update(JSON.stringify(args)).digest('hex').slice(0,32);
const fail=(code,text,status=409)=>{throw new ApiError(status,'RED_RUN_'+code,text);};
const invalid=()=>fail('FIELDS','请用新春广场的跑道或背包里的红包。',400);
function record(body){
  const {action,ticket,requestId,lanes}=body||{};
  const run=action==='finish';
  if(!body||Array.isArray(body)||(!run&&action!=='open')||
    typeof requestId!=='string'||!/^[a-zA-Z0-9_-]{12,80}$/.test(requestId)||
    !validTicket(ticket)||Object.keys(body).length!==(run?4:3))invalid();
  if(run&&!replay(ticket,lanes)?.done)invalid();
  return run?{action,ticket,requestId,lanes}:{action,ticket,requestId};
}
function give(p){
  const rows=p.inventory.items,stack=rows.find(isPacket);
  if(stock(p)>=1_000_000||!stack&&rows.length>=500)fail('FULL','背包里装不下红包，整理后用原跑道再试。');
  if(stack){stack[2]??=3;stack[3]=propUnits(stack)+1;}
  else rows.push(['红包','16012',3,1]);
}
function openPacket(p){
  const rows=p.inventory.items,i=rows.findIndex(isPacket);
  if(i<0)fail('EMPTY','没有红包，先去新春广场跑一趟吧。');
  if(propUnits(rows[i])===1)rows.splice(i,1);
  else rows[i][3]--;
  p.coins+=10;
}

export function createRedRunStore({db,one,run,requireProfile,getLiveActor,now,persist,transaction}){
  // Only an actual change creates a receipt. A practice attempt, loss, or
  // repeat never grows the ledger. One win per day across all servers.
  db.exec(`CREATE TABLE IF NOT EXISTS red_run_receipts(
    account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE, request_id TEXT NOT NULL,
    prize_day INTEGER, receipt TEXT NOT NULL CHECK(json_valid(receipt)),
    PRIMARY KEY(account,request_id), UNIQUE(account,prize_day)
  ) STRICT;`);
  function current(account,ctx){
    const p=requireProfile(account),here=ctx?.sessionId&&getLiveActor(account,{sessionId:ctx.sessionId});
    if(!here||p.scene!==here.scene||p.server!==here.server)fail('ROOM','请等场景同步后重新打开。');
    return p;
  }
  function state(p){
    const {account,server,scene}=p;
    const day=Math.floor((now()+28800000)/86400000);
    const claimed=!!one('SELECT 1 FROM red_run_receipts WHERE account=? AND prize_day=?',account,day);
    const issued=one('SELECT count(*) n FROM red_run_receipts WHERE account=? AND prize_day IS NULL',account).n;
    const count=stock(p);
    return {account,server,scene,day,stock:count,claimed,
      ticket:scene==='newYearPlaza'?key('track',account,server,day):null,
      seal:count?key('seal',account,server,scene,issued,count):null};
  }
  function redRunAction(account,body,ctx){
    const input=record(body),{action,ticket,requestId,lanes}=input;
    return transaction(()=>{
      const profile=current(account,ctx),race=state(profile);
      const old=one('SELECT receipt FROM red_run_receipts WHERE account=? AND request_id=?',account,requestId);
      if(old){
        const receipt=JSON.parse(old.receipt);
        if(receipt.scene!==race.scene||receipt.server!==race.server||receipt.ticket!==ticket||
          receipt.action!==action||JSON.stringify(receipt.lanes)!==JSON.stringify(lanes))
          fail('CONFLICT','请用原来的收据核对。');
        return {profile,race,receipt,replayed:true};
      }
      const running=action==='finish';
      if(ticket!==(running?race.ticket:race.seal))
        fail('STALE',running?'路线已变化，请回新春广场重新起跑。':'背包里的红包已变化，请刷新。');
      const result=running?replay(ticket,lanes):null;
      const changed=!running||result.won&&!race.claimed;
      const receipt={...input,server:race.server,scene:race.scene,changed,
        ...(running?{gold:result.gold,bumps:result.bumps,won:result.won}:{coins:10})};
      if(changed){
        if(running)give(profile);else openPacket(profile);
        persist(profile);
        run('INSERT INTO red_run_receipts VALUES(?,?,?,?)',account,requestId,running?race.day:null,JSON.stringify(receipt));
      }
      return {profile,race:changed?state(profile):race,receipt,replayed:false};
    });
  }
  return {getRedRun(account,ctx){const profile=current(account,ctx);return {profile,race:state(profile)};},redRunAction};
}
