import {wornPhantom} from './transport-rules.mjs';

// 沙漠首战、六地名称、二月反抢和密使双倍次数有报道。先后次序、每日基础次数、
// 单次反抢和同图决胜为本机安排。历史战况不写进本局。
export const fields=['6','8','4','5','3','beach'];
const dayMs=86400000,offset=28800000,day=t=>Math.floor((t+offset)/dayMs)*dayMs-offset;
function route(p){
  const hat=String(p.outfit?.hat||'');
  const shark=['10033','shark'].includes(hat)&&p.inventory.caps.some(
    row=>Array.isArray(row)&&['10033','shark'].includes(String(row[0])));
  return {shark,phantom:wornPhantom(p)};
}
export function createDreamFronts({db,activeTrial,access,reset,tally,saved,fail}){
  db.exec(`CREATE TABLE IF NOT EXISTS dream_war_uses(
    account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
    room TEXT NOT NULL REFERENCES dream_war_rooms(id),
    ordinal INTEGER NOT NULL,day INTEGER NOT NULL,
    PRIMARY KEY(account,room,ordinal)) STRICT;
    CREATE INDEX IF NOT EXISTS dream_war_daily ON dream_war_uses(account,day)`);
  const record=db.prepare('INSERT INTO dream_war_uses(account,room,ordinal,day) VALUES(?,?,?,?)');
  const count=db.prepare('SELECT count(*) AS n FROM dream_war_uses WHERE account=? AND day=?');
  function quota(account,time){
    const date=day(time),used=count.get(account,date).n;
    const envoy=!!activeTrial(account,time),limit=envoy?36:18;
    return {day:date,resetAt:date+dayMs,used,limit,remaining:Math.max(limit-used,0),envoy};
  }
  function checkBoth(r,time){
    if(r.players.some(p=>!quota(p.account,time).remaining))
      fail('QUOTA','双方今天的争地次数都要有余量。可保留本局到北京次日零时后继续。');
  }
  function expand(r){
    // 旧局已打完的首战直接从第二地继续。已放弃的战报只补齐地图图例。
    if(r.flags.length===1){
      r.flags.push(...fields.slice(1).map(scene=>({scene,side:null,version:0})));
      if(r.status==='complete'){reset(r);r.scene=fields[1];r.winner=null;}
    }
    if(r.flags.length!==fields.length||r.flags.some((f,i)=>f.scene!==fields[i]||
      ![null,'red','blue'].includes(f.side)||![0,1,2].includes(f.version)||(f.side===null)!==(f.version===0)))
      fail('STATE','旗帜记录不完整，无法继续。');
    return r;
  }
  function details(r,own,archived){
    const wins={red:0,blue:0};
    for(const h of r.history)if(h.winner)wins[h.winner]++;
    const o=r.offer,offer=o?{by:o.by,side:o.side,field:o.field,at:o.at,expiresAt:r.expiresAt}:null;
    return {wins,offer,qualified:!archived&&r.status==='won'&&r.winner===own.side&&r.champion===own.account};
  }
  function settled(r,report){
    if(!report.winner)return;
    if(Number.isSafeInteger(r.quotaDay))
      for(const p of r.players)saved(record.run(p.account,r.roomId,r.history.length,r.quotaDay));
    if(r.kind==='first'){
      const next=r.flags.find(f=>!f.side);
      if(next)r.scene=next.scene;
      else{r.status='proposal';r.kind='counter';}
      return;
    }
    const {red,blue}=tally(r);
    if(r.kind==='counter'&&red===blue){r.kind='decider';return;}
    r.winner=r.kind==='decider'?report.winner:red>blue?'red':'blue';
    r.status='won';
    r.champion=r.players.find(p=>p.side===r.winner).account;
  }
  function withdraw(r,reason){
    reset(r,reason);r.status='proposal';r.offer=null;
  }
  function expire(r,time){
    const o=r.offer;
    if(!o)return false;
    if(time>=r.expiresAt){withdraw(r,'timeout');return true;}
    const live=access(o.by,o.session,o.origin,r.server);
    if(live&&o.visit===(live.warVisit??o.session))return false;
    withdraw(r,'offline');return true;
  }
  function negotiate(r,p,body,session,live,time){
    const {field,action}=body;
    if(r.status!=='proposal'||r.flags.some(f=>!f.side))fail('STAGE','六地插旗后，才能提议反抢。');
    if(action==='offer'){
      if(r.offer)fail('OFFER','已有一份提议，先确认或撤回。');
      r.offer={field,by:p.account,side:r.players.find(v=>v.account===p.account).side,origin:p.scene,
        session,visit:live.warVisit??session,at:time};
      r.serial++;r.reason=null;r.expiresAt=time+120000;return;
    }
    if(!r.offer||r.offer.field!==field)fail('OFFER','请核对当前提议的原地点。');
    if(action==='decline'){withdraw(r,'decline');return;}
    if(r.offer.by===p.account)fail('SELF','请等另一队确认，不能代对方答应。');
    reset(r);r.scene=field;r.offer=null;
  }
  const personal=(p,time)=>({quota:quota(p.account,time),route:route(p)});
  return {expand,checkBoth,details,settled,negotiate,expire,withdraw,personal,day};
}
