import {createHash} from 'node:crypto';
import {ApiError} from './auth.mjs';
import {createClubScarves} from './club-scarves.mjs';
import {createClubContribution} from './team-contribution.mjs';
import {propUnits} from './magic-catalog.mjs';

const fail=(code,message,status=409)=>{throw new ApiError(status,'CLUB_'+code,message);};
const headbands=['10028','scarfw'];
const ticket=(...a)=>createHash('sha256').update(JSON.stringify(a)).digest('hex').slice(0,32);

// The legacy club pass isn't enrollment in the guard lessons or membership
// of a particular hall. Neither of those records is changed by this desk.
export function createKuntaClubStore({db,one,run,requireProfile,persist,transaction,getLiveActor,
  getGuard,isListed,hatReserved,now=Date.now,isDeploymentDraining=()=>false}){
  db.exec(`CREATE TABLE IF NOT EXISTS kunta_club(
    account TEXT PRIMARY KEY REFERENCES users(account) ON DELETE CASCADE,
    receipt TEXT NOT NULL CHECK(json_valid(receipt))
  ) STRICT;`);
  const tonic=createClubContribution({db,one,run,now,transaction,isDeploymentDraining,current,view,persist,ticket,fail});
  const scarves=createClubScarves({db,one,run,now,transaction,isDeploymentDraining,current,view,persist,ticket,fail,hatReserved,tonic});
  function current(account,ctx){
    const p=requireProfile(account),q=ctx?.sessionId&&getLiveActor(account,{sessionId:ctx.sessionId});
    if(!q||p.scene!==q.scene||p.server!==q.server||['dada','divingroom'].includes(p.scene)||
      (p.visitOwner||'')!==(q.owner||'')||(p.visitTeamId??null)!==(q.teamId??null))
      fail('SCOPE','请在当前场景连线后再打开手册。');
    return p;
  }
  function view(p,ctx,time=now()){
    const {account,scene,server,inventory}=p;
    const member=inventory.items.some(row=>Array.isArray(row)&&String(row[1])==='12067'&&propUnits(row)>0);
    if(!member&&scene!=='9')fail('PASS','请先找昆塔山洞的锦囊入会。');
    const scarf=inventory.caps.some(r=>headbands.includes(String(r[0])));
    const guard=getGuard(account),contribution=member?tonic.read(p,ctx,time):null;
    return {account,scene,server,member,scarf,guard:guard?{level:guard.level,lessons:guard.completedLessons}:null,
      contribution,scarves:scarves.read(p,ctx,contribution),
      ticket:ticket('kunta-club',account,scene,server,member,scarf)};
  }
  function getKuntaClub(account,ctx){
    const profile=current(account,ctx);return {profile,club:view(profile,ctx)};
  }
  function kuntaClubAction(account,body,ctx){
    if(body?.action==='claimScarf')return scarves.claim(account,body,ctx);
    if(body?.action==='exchangeTonic')return transaction(()=>{
      if(typeof body.requestId==='string'&&scarves.old(account,body.requestId))fail('CONFLICT','此编号已用于领取头巾。');
      return tonic.exchange(account,body,ctx);
    });
    const {requestId,action,ticket}=body||{};
    if(action!=='join'||Array.isArray(body)||Object.keys(body).length!==3||
      typeof ticket!=='string'||!/^[0-9a-f]{32}$/.test(ticket)||
      typeof requestId!=='string'||!/^[-_a-zA-Z0-9]{12,80}$/.test(requestId))
      fail('INPUT','请从锦囊的入会页确认。',400);
    return transaction(()=>{
      const profile=current(account,ctx);
      if(profile.scene!=='9'||profile.visitOwner||profile.visitTeamId)
        fail('ROOM','请回昆塔山洞找锦囊。');
      if(tonic.old(account,requestId)||scarves.old(account,requestId))fail('CONFLICT','此编号已在手册中用过。');
      const club=view(profile,ctx),last=one('SELECT receipt FROM kunta_club WHERE account=?',account);
      const old=last&&JSON.parse(last.receipt);
      if(old?.requestId===requestId){
        if(old.ticket!==ticket||old.server!==profile.server||!club.member)fail('CONFLICT','请重新查看手册。');
        return {profile,club,receipt:old,replayed:true};
      }
      if(club.member||old)fail('MEMBER','你已经领过昆塔会令牌。');
      if(ticket!==club.ticket)fail('STALE','背包已变化，请重新查看入会礼。');
      const {items,caps}=profile.inventory;
      if(isListed(account,'12067')||items.some(r=>String(r?.[1])==='12067')||
        !club.scarf&&headbands.some(id=>hatReserved(account,id)))fail('RESERVED','请先检查背包或取回摊位上的令牌、白头巾。');
      if(items.length>=500||!club.scarf&&caps.length>=10000)fail('FULL','请先为令牌和白头巾整理背包。');
      items.push(['昆塔会令牌','12067',3]);
      if(!club.scarf)caps.push(['scarfw','白头巾',0,'Infinity','club-v1']);
      const receipt={requestId,action,ticket,server:profile.server,changed:true,addedHat:!club.scarf};
      persist(profile);
      run('INSERT INTO kunta_club VALUES(?,?)',account,JSON.stringify(receipt));
      return {profile,club:view(profile,ctx),receipt,replayed:false};
    });
  }
  return {getKuntaClub,kuntaClubAction};
}
