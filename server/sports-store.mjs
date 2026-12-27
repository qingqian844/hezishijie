import {createLondonForum} from './forum-london.mjs';
import {createAugustForum} from './forum-august.mjs';
import {createSlogans} from './sports-slogans.mjs';
import {createStationSouvenirs} from './station-souvenirs.mjs';
import {createSportsPrizes} from './sports-prizes.mjs';
import {createSeason,sportsCupStandings} from './sports-season.mjs';
import {createHash} from 'node:crypto';
import {ApiError} from './auth.mjs';

// The old team page documents a questionnaire, not the actual questions.
// Return our scoring key with the options so the player can review the result
// before the one-time choice. Never accept a team identifier in a write.
export const SPORTS_TEAMS=[
  {name:'菠菜队',id:'10247',color:'蓝',spirit:'破浪出发'},
  {name:'长老队',id:'10248',color:'绿',spirit:'步步为营'},
  {name:'米诺队',id:'10249',color:'红',spirit:'冲向终点'},
  {name:'奶泡队',id:'10250',color:'黄',spirit:'一起加油'}
];
const questions=[
  {title:'运动会刚开始，你会去哪儿？',choices:['先去赛道试一圈','为朋友们分好队服','研究地图和抄近路的办法','发明一套新打法'],teams:[2,3,1,0]},
  {title:'接力棒掉在地上，你会怎么做？',choices:['告诉大家不要慌','捡起来一口气追上去','换个交接姿势试试','和队友商量新的顺序'],teams:[3,2,0,1]},
  {title:'比赛结束啦，你最想带走什么？',choices:['练习时画的路线图','一双会飞的鞋','所有队友的合影','冲过终点的那一刻'],teams:[1,0,3,2]}
];
function result(answers){
  if(!Array.isArray(answers)||answers.length!==questions.length)return;
  const votes=[];
  for(const [i,q] of questions.entries()){
    if(!Number.isInteger(answers[i])||answers[i]<0||answers[i]>=q.teams.length)return;
    votes.push(q.teams[answers[i]]);
  }
  return SPORTS_TEAMS[votes[0]===votes[1]?votes[0]:votes[2]];
}
const fail=(code,text,status=409)=>{throw new ApiError(status,'SPORTS_'+code,text);};
const owns=(p,id)=>p.inventory.caps.some(row=>String(row[0])===id);
export function createSportsStore({db,now,transaction,requireProfile,getLiveActor,isDeploymentDraining,persist,reserved,credit,readWallet,grantChampion,starterNeeded}){
  db.exec(`CREATE TABLE IF NOT EXISTS sports_members(
    account TEXT PRIMARY KEY REFERENCES users(account) ON DELETE CASCADE,
    team TEXT NOT NULL CHECK(team IN ('10247','10248','10249','10250')),
    joined INTEGER NOT NULL,request_id TEXT NOT NULL,receipt TEXT NOT NULL
  ) STRICT;
  CREATE INDEX IF NOT EXISTS sports_squads ON sports_members(team);`);
  const membership=db.prepare('SELECT team,joined,request_id,receipt FROM sports_members WHERE account=?');
  const season=createSeason(db,SPORTS_TEAMS,membership);
  const cashier=createSportsPrizes({db,transaction,read:snapshot,membership,credit,readWallet,isDeploymentDraining,grantChampion,persist});
  const station=createStationSouvenirs({db,transaction,read:getSports,persist,isDeploymentDraining});
  const counts=db.prepare('SELECT team,count(*) AS members FROM sports_members GROUP BY team');
  const enlist=db.prepare('INSERT INTO sports_members(account,team,joined,request_id,receipt) VALUES(?,?,?,?,?)');
  const makeTicket=(account,session,p,team)=>createHash('sha256').update(JSON.stringify(['sports-v1',account,
    session,p.server,p.scene,p.visitOwner||'',p.visitTeamId??null,team])).digest('hex').slice(0,32);
  const august=createAugustForum({db,now,transaction,context:sportsContext,isDeploymentDraining});
  const forum=createLondonForum({db,now,transaction,context:sportsContext,persist,isDeploymentDraining});
  const slogans=createSlogans({db,now,transaction,context:sportsContext,persist,reserved,isDeploymentDraining});
  function sportsContext(account,context){
    const profile=requireProfile(account),session=context?.sessionId,live=session&&getLiveActor(account,{sessionId:session});
    const {scene,server}=profile;
    if(!live||live.scene!==scene||live.server!==server||(profile.visitOwner||'')!==(live.owner||'')||
       (profile.visitTeamId??null)!==(live.teamId??null))fail('ROOM','场景还没同步，稍后再打开报名处。');
    const team=membership.get(account)?.team??null;
    const ticket=makeTicket(account,session,profile,team);
    return {profile,scene,server,team,ticket};
  }
  function getSports(account,context){
    return snapshot(account,context);
  }
  // Only the cashier reuses the qualification time within a single claim.
  function snapshot(account,context,time){
    const {profile,scene,server,team,ticket}=sportsContext(account,context);
    const totals=new Map(counts.all().map(r=>[r.team,r.members]));
    const teams=SPORTS_TEAMS.map(row=>({...row,count:totals.get(row.id)||0}));
    const standings=season.standings(account,time??now());
    const happy=season.happy.standings(account,standings.time);
    const unity=season.unity.standings(account,standings.time);
    const diamonds=season.diamonds.standings(account,standings.time);
    const wings=season.wings.standings(account,standings.time);
    const cups=sportsCupStandings(teams,[standings,happy,unity,diamonds,wings]);
    const {prizes,finale}=cashier.prizes(account,standings,cups.last);
    finale.needsStarter=finale.eligible&&!finale.claimed&&starterNeeded(profile);
    const winner=prizes.last.champion;
    winner.needsStarter=winner.eligible&&!winner.claimed&&starterNeeded(profile);
    const closing=station.view(profile,standings.time);
    return {profile,sports:{account,scene,server,teams,team,questions,ticket,season:standings,happy,unity,diamonds,wings,cups,prizes,finale,closing}};
  }
  function sportsAction(account,body,context){
    const {action,ticket,requestId,answers}=body||{};
    if(typeof requestId!=='string'||!/^[A-Za-z0-9_-]{12,80}$/.test(requestId)||
      typeof ticket!=='string'||!/^[a-f0-9]{32}$/.test(ticket)||Array.isArray(body))
      fail('FORM','请重新打开争霸赛。',400);
    if(action==='souvenir')return station.claim(account,body,context);
    if(station.hasId(account,requestId))fail('REUSE','这是车站纪念家具的收据。');
    if(action==='claim')return cashier.claim(account,body,context);
    const squad=result(answers);
    if(action!=='join'||!squad||Object.keys(body).length!==4)
      fail('FORM','请重新完成三道题。',400);
    return transaction(()=>{
      const before=getSports(account,context),{profile:p,sports:v}=before;
      const member=membership.get(account);
      if(member){
        const receipt=JSON.parse(member.receipt);
        if(member.request_id===requestId&&receipt.ticket===ticket&&receipt.team===squad.id&&
           receipt.after===v.ticket&&answers.join(',')===receipt.answers.join(','))
          return {...before,receipt,replayed:true};
        fail('JOINED','已有自己的队伍啦，重新打开查看队旗吧！');
      }
      if(ticket!==v.ticket)fail('STALE','报名处已经变化，请重新打开。');
      if(isDeploymentDraining?.())fail('PAUSE','正在更新，请稍后再试。',503);
      const {id,name}=squad,add=!owns(p,id);
      if(reserved?.(account,id))fail('TRADE','请先收回市场上的同名队帽。');
      if(add&&p.inventory.caps.length>=10000)fail('FULL','请先为队帽留出一个盒帽位置。');
      if(add){
        p.inventory.caps.push([id,name+'队帽',0,'Infinity','sports-v1']);
        persist(p);
      }
      const receipt={action,requestId,team:id,ticket,answers:[...answers],changed:add,after:makeTicket(account,context.sessionId,p,id)};
      enlist.run(account,id,now(),requestId,JSON.stringify(receipt));
      return {...getSports(account,context),receipt,replayed:false};
    });
  }
  return {season,getSports,sportsAction,...slogans,...forum,...august};
}
