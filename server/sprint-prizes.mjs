import {ApiError} from './auth.mjs';
import {SPRINT_CUPS} from './sprint-cups.mjs';
import {LIFE_RULES} from './life-catalog.mjs';

// Local weekly standings. Rank raw finishes before resolving names, so a block
// conceals the entire row without promoting anyone or changing entitlement.
export function createSprintPrizes({db,transaction,now,attend,persist,isDeploymentDraining,season,week,ticketOf}){
  db.exec(`CREATE INDEX IF NOT EXISTS sprint_order ON sprint_bests(period,server,elapsed,finished,account);
    CREATE INDEX IF NOT EXISTS sprint_trio_order ON sprint_trio_bests(period,server,elapsed,finished,roster);
    CREATE TABLE IF NOT EXISTS sprint_awards(
      account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
      cup_id TEXT NOT NULL, request_id TEXT NOT NULL, receipt TEXT NOT NULL,
      PRIMARY KEY(account,cup_id), UNIQUE(account,request_id)
    ) STRICT;`);
  const top=['SELECT json_array(account) members,elapsed FROM sprint_bests WHERE period=? AND server=? ORDER BY elapsed,finished,account LIMIT 3',
    'SELECT roster members,elapsed FROM sprint_trio_bests WHERE period=? AND server=? ORDER BY elapsed,finished,roster LIMIT 3'].map(sql=>db.prepare(sql));
  const visible=db.prepare(`SELECT json_extract(profile,'$.name') name FROM users WHERE account=?
    AND NOT EXISTS (SELECT 1 FROM social_blocks WHERE actor=? AND target=?)
    AND NOT EXISTS (SELECT 1 FROM social_blocks WHERE actor=? AND target=?)`);
  const earned=db.prepare('SELECT cup_id FROM sprint_awards WHERE account=?');
  const prior=db.prepare('SELECT receipt FROM sprint_awards WHERE account=? AND request_id=?');
  const record=db.prepare('INSERT INTO sprint_awards VALUES(?,?,?,?)');
  const held=(p,c)=>p.inventory.furniture.some(row=>row[0]===c.id);
  function getSprintPrizes(account,ctx){
    const profile=attend(account,ctx),{server,scene}=profile,period=season(now());
    const issued=new Set(earned.all(account).map(row=>row.cup_id));
    const owned=SPRINT_CUPS.map(c=>issued.has(c.id)||held(profile,c));
    const boards=[period,period-week].map(start=>top.map(query=>query.all(start,server).map(row=>{
      const roster=JSON.parse(row.members);
      const names=roster.map(a=>visible.get(a,account,a,a,account)?.name);
      // Old lineups may be blocked now. Show only the player's own qualification.
      return {mine:roster.includes(account),names:names.every(Boolean)?names:[],elapsed:row.elapsed};
    })));
    const tickets=SPRINT_CUPS.map((cup,i)=>owned[i]||!boards[1].some(rows=>rows[i]?.mine)?null:
      ticketOf(['sprint-award',account,ctx.sessionId,server,scene,period,cup.id]));
    return {profile,prizes:{account,scene,server,period,boards,owned,tickets}};
  }
  function sprintPrizeAction(account,body,ctx){
    const {ticket,action,requestId}=body||{};
    if(action!=='claim'||Array.isArray(body)||Object.keys(body).length!==3||
       typeof ticket!=='string'||!/^[a-f0-9]{32}$/.test(ticket)||
       typeof requestId!=='string'||!/^[-a-zA-Z0-9_]{12,80}$/.test(requestId))
      throw new ApiError(400,'SPRINT_FIELDS','请在奖台确认要领取的奖杯。');
    return transaction(()=>{
      const snapshot=getSprintPrizes(account,ctx),{profile,prizes:v}=snapshot;
      const saved=prior.get(account,requestId);
      if(saved){
        const receipt=JSON.parse(saved.receipt);
        if(receipt.ticket!==ticket||v.server!==receipt.server||v.scene!==receipt.scene)
          throw new ApiError(409,'SPRINT_RECEIPT','请重新查看上周名次。');
        return {...snapshot,receipt,replayed:true};
      }
      if(isDeploymentDraining())throw new ApiError(503,'SPRINT_DRAIN','请稍后再来领奖。');
      const index=v.tickets.indexOf(ticket),cup=SPRINT_CUPS[index];
      if(!cup)throw new ApiError(409,'SPRINT_PRIZE','本服上周的名次或领取状态有变，请重新查看。');
      if(profile.inventory.furniture.length>=LIFE_RULES.maxFurniture)
        throw new ApiError(409,'FURNITURE_CAPACITY','家具仓库已满，请在本周结束前整理后再领。');
      const receipt={ticket,action,requestId,server:v.server,scene:v.scene,period:v.period-week,itemId:cup.id};
      record.run(account,cup.id,requestId,JSON.stringify(receipt));
      profile.inventory.furniture.push([cup.id,cup.name,0,'Infinity']);
      persist(profile);
      return {...getSprintPrizes(account,ctx),receipt,replayed:false};
    });
  }
  return {getSprintPrizes,sprintPrizeAction};
}
