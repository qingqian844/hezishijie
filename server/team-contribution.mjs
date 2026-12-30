// Box News 83 confirms war contribution and an energy exchange. One point
// for fighting, the shared daily limit and one small tonic are local choices.
import {TEAM_GROWTH_RULES} from './team-growth-catalog.mjs';
import {ONLINE_GIFT_RULES} from './online-gift-catalog.mjs';
import {tonics} from './kunta-supplies.mjs';

const limit=TEAM_GROWTH_RULES.maxDailyContribution;
const tonic=tonics.find(row=>row.itemId==='60040002');
const price=1;
const dayOf=t=>new Date(t+28800000).toISOString().slice(0,10);

// A join timestamp alone cannot distinguish a same-ms leave and rejoin.
function membership(one,account,day){
  return one(`SELECT m.team_id AS teamId,t.name AS teamName,m.joined_at AS joined,
    coalesce(e.serial,0) AS epoch,coalesce(g.rank,'member') AS rank,
    coalesce(g.contribution,0) AS total,
    max(coalesce(d.granted,0),CASE WHEN g.day=? THEN g.day_contribution ELSE 0 END) AS daily
    FROM team_members m JOIN teams t ON t.id=m.team_id AND t.active=1
    LEFT JOIN team_combat_membership_epoch e ON e.account=m.account
    LEFT JOIN team_growth_members g ON g.account=m.account AND g.team_id=m.team_id AND g.joined_at=m.joined_at
    LEFT JOIN team_growth_contribution_days d ON d.account=m.account AND d.day=?
    WHERE m.account=?`,day,day,account);
}
function warReceipt(one,account,m,warId){
  if(!m)return null;
  const result=one(`SELECT war_id AS warId,day,at,points FROM team_combat_contributions
    WHERE account=? AND team_id=? AND joined_at=? AND member_epoch=?`+
    (warId?' AND war_id=?':' ORDER BY rowid DESC LIMIT 1'),
    account,m.teamId,m.joined,m.epoch,...(warId?[warId]:[]));
  return result?{...result}:null;
}

// Only the authoritative server-side settlement reads this joint account,
// including the membership epoch used by the existing war and tonic rules.
export {membership as contributionMember,dayOf as contributionDay};

export function createWarContribution({db,one,run}){
  db.exec(`CREATE TABLE IF NOT EXISTS team_combat_contributions(
    war_id TEXT NOT NULL REFERENCES team_combat_war_settlements(war_id),
    account TEXT NOT NULL REFERENCES users(account), team_id INTEGER NOT NULL REFERENCES teams(id),
    joined_at INTEGER NOT NULL, member_epoch INTEGER NOT NULL, day TEXT NOT NULL,
    at INTEGER NOT NULL, points INTEGER NOT NULL CHECK(points IN (0,1)),
    PRIMARY KEY(war_id,account)
  ) STRICT;
  CREATE INDEX IF NOT EXISTS team_combat_contributions_member
    ON team_combat_contributions(account,team_id,joined_at,member_epoch);`);
  // Inside the original treasury and settlement transaction. A fighter who
  // was knocked out on the first hit fought too. Unused reserves did not.
  function settle(w,time){
    const report=w.data.report;
    if(w.status!=='completed'||!report||report.reason==='empty-roster')return;
    const fought=new Set(),day=dayOf(time);
    for(const e of report.events)if(e.damage>0&&e.target){
      fought.add(e.account);fought.add(e.target);
    }
    for(const [side,roster] of w.data.rosters.entries())for(const {account,membershipEpoch} of roster){
      if(!fought.has(account))continue;
      const m=membership(one,account,day);
      if(!m||m.teamId!==(side?w.defender:w.attacker)||m.epoch!==membershipEpoch)continue;
      const points=m.daily<limit?1:0;
      const row=run(`INSERT INTO team_combat_contributions VALUES(?,?,?,?,?,?,?,?)
        ON CONFLICT(war_id,account) DO NOTHING`,w.id,account,m.teamId,m.joined,m.epoch,day,time,points);
      if(!row.changes||!points)continue;
      run(`INSERT INTO team_growth_contribution_days VALUES(?,?,?)
        ON CONFLICT(account,day) DO UPDATE SET granted=excluded.granted`,account,day,m.daily+points);
      run(`INSERT INTO team_growth_members VALUES(?,?,?,?,?,?,?)
        ON CONFLICT(account) DO UPDATE SET team_id=excluded.team_id,joined_at=excluded.joined_at,
        rank=excluded.rank,contribution=excluded.contribution,day=excluded.day,day_contribution=excluded.day_contribution`,
        account,m.teamId,m.joined,m.rank,m.total+points,day,m.daily+points);
    }
  }
  function read(account,w){
    return w.status==='completed'?warReceipt(one,account,membership(one,account,dayOf(w.updated_at)),w.id):null;
  }
  return {settle,read};
}

export function createClubContribution({db,one,run,now,transaction,isDeploymentDraining,current,view,persist,ticket,fail}){
  db.exec(`CREATE TABLE IF NOT EXISTS kunta_club_tonics(
    account TEXT NOT NULL REFERENCES users(account), request_id TEXT NOT NULL,
    team_id INTEGER NOT NULL, joined_at INTEGER NOT NULL, member_epoch INTEGER NOT NULL,
    spent INTEGER NOT NULL CHECK(spent>0), receipt TEXT NOT NULL CHECK(json_valid(receipt)),
    PRIMARY KEY(account,request_id), UNIQUE(account,team_id,joined_at,member_epoch,spent)
  ) STRICT;`);
  function old(account,id){
    const row=one('SELECT receipt FROM kunta_club_tonics WHERE account=? AND request_id=?',account,id);
    return row&&JSON.parse(row.receipt);
  }
  // Keep cumulative contribution for the hall, ranks and headband thresholds.
  // Each receipt advances the amount spent during precisely this membership.
  function read(p,ctx,time){
    const {account,server,scene,visitOwner,visitTeamId,inventory:{items}}=p;
    const day=dayOf(time),m=membership(one,account,day);
    if(!m)return null;
    const {teamId,joined,epoch,teamName,total,daily}=m;
    const row=one(`SELECT receipt,spent FROM kunta_club_tonics WHERE account=? AND team_id=?
      AND joined_at=? AND member_epoch=? ORDER BY spent DESC LIMIT 1`,account,teamId,joined,epoch);
    const latest=row?JSON.parse(row.receipt):null,spent=row?.spent||0;
    const stock=items.filter(r=>r?.[1]===tonic.itemId).length;
    return {teamId,teamName,day,total,spent,balance:total-spent,daily,limit,
      war:warReceipt(one,account,m),latest,...tonic,price,stock,full:items.length>=ONLINE_GIFT_RULES.maxItems,
      ticket:ticket('club-tonic-v1',ctx.sessionId,account,server,scene,visitOwner,visitTeamId,
        teamId,joined,epoch,day,total,daily,spent,items,tonic.itemId,price)};
  }
  function exchange(account,body,ctx){
    const fields=['action','teamId','itemId','price','confirmed','ticket','requestId'];
    const {action,teamId,itemId,requestId,ticket:quote}=body;
    const check=body.check===true;
    if(check)fields.push('check');
    if(Array.isArray(body)||Object.keys(body).length!==fields.length||fields.some(k=>!Object.hasOwn(body,k))||
       !Number.isSafeInteger(teamId)||teamId<1||itemId!==tonic.itemId||body.price!==price||body.confirmed!==true||
       typeof quote!=='string'||!/^[0-9a-f]{32}$/.test(quote)||
       typeof requestId!=='string'||!/^[-_a-zA-Z0-9]{12,80}$/.test(requestId))
      fail('INPUT','请在昆塔手册确认本次兑换。',400);
    return transaction(()=>{
      const profile=current(account,ctx),at=now(),club=view(profile,ctx,at),prior=old(account,requestId);
      if(prior){
        if(prior.teamId!==teamId||prior.ticket!==quote)fail('CONFLICT','请核对原兑换回单。');
        return {profile,club,receipt:prior,replayed:true};
      }
      if(one("SELECT 1 FROM kunta_club WHERE account=? AND json_extract(receipt,'$.requestId')=?",account,requestId))
        fail('CONFLICT','此编号已用于领取令牌。');
      if(check)fail('MISSING','尚未查到这笔兑换，请重读手册。');
      if(isDeploymentDraining())fail('PAUSE','手册暂缓兑换，请稍后再试。',503);
      if(!club.member)fail('PASS','请先找锦囊领取令牌。');
      const c=club.contribution;
      if(!c||c.teamId!==teamId)fail('TEAM','请先核对当前加入的堂。');
      if(c.ticket!==quote)fail('STALE','贡献或背包已变化，请重新查看手册。');
      if(c.balance<price)fail('POINTS','可用贡献不足，参加堂战或积累贡献后再来。');
      if(c.full)fail('FULL','请在普通道具中留出一个位置。');
      const {joined,epoch}=membership(one,account,c.day);
      const receipt={action,teamId,itemId,price,ticket:quote,requestId,changed:true,server:profile.server,scene:profile.scene,at,
        before:c.balance,after:c.balance-price,stockBefore:c.stock,stockAfter:c.stock+1};
      profile.inventory.items.push([tonic.name,itemId,3]);
      persist(profile);
      run('INSERT INTO kunta_club_tonics VALUES(?,?,?,?,?,?,?)',
        account,requestId,teamId,joined,epoch,c.spent+price,JSON.stringify(receipt));
      return {profile,club:view(profile,ctx,at),receipt,replayed:false};
    });
  }
  return {old,read,exchange};
}
