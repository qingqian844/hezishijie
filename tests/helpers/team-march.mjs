import {randomUUID} from 'node:crypto';
import {combatFixture} from '../team-combat-fixture.mjs';
import {createBoxCrystalStore} from '../../server/box-crystal-store.mjs';
import {createTeamCombatStore} from '../../server/team-combat-store.mjs';

export const H=3_600_000,DAY=24*H,LIMIT=20*60_000;
export function marchFixture(t,{fresh=false,small=false}={}){
  const x=combatFixture(t);
  const a=x.user(),b=x.user('2222222'),c=x.user('3333333'),d=x.user('4444444');
  for(const account of [a,b,c,d])x.enroll(account);
  const red=x.create(a,'海风'),blue=x.create(b,'远山');
  if(!small){x.join(c,red,a);x.join(d,blue,b);}
  for(const account of [a,c])x.residence(account,red);
  for(const account of [b,d])x.residence(account,blue);
  if(!fresh)x.advance(DAY);
  const {db,one,run,transaction,now}=x;
  const deps={db,one,run,transaction,now,requireProfile:x.profile,persist:p=>{
    p.revision++;run('UPDATE users SET profile=? WHERE account=?',JSON.stringify(p),p.account);
  }};
  const money=createBoxCrystalStore(deps);
  const wallet=a=>money.getBoxCrystals(a).boxCrystals;
  const exchange=(a,n)=>money.exchangeBoxCrystals(a,{requestId:randomUUID(),quantity:n,coinsPerCrystal:1000});
  function connect(){
    return createTeamCombatStore({...deps,getKuntaCombatSnapshot:x.kunta.getKuntaCombatSnapshot,
      readWallet:wallet,pay:money.purchaseBoxCrystalItem,getLiveActor:(who,ctx)=>{
        const p=x.profile(who);
        if(ctx.sessionId!=='session:'+who||x.live.get(who)===null)return null;
        return {server:p.server,scene:p.scene,teamId:p.visitTeamId,owner:p.visitOwner,...x.live.get(who)};
      },getTeamGrowth:x.store.getTeamGrowth,getTeamRank:x.store.getTeamRank,isCombatBusy:who=>x.busy.has(who)});
  }
  const game=connect(),read=a=>game.getTeamCombat(a).combat;
  const ctx=a=>({sessionId:'session:'+a});
  const send=(a,b,context=ctx(a))=>game.teamCombatAction(a,b,context);
  const body=(a,action,fields={})=>{
    const view=read(a);
    return {action,version:view.rules.version,requestId:randomUUID(),teamId:view.team.id,expectedRevision:view.revision,...fields};
  };
  const play=(a,action,fields)=>send(a,body(a,action,fields));
  const launch=(who=a,rivalTeamId=blue)=>{
    const v=read(who);
    return body(who,'launchMarch',{confirmed:true,day:v.day,rivalTeamId,
      rivalRevision:v.rivals.find(r=>r.id===rivalTeamId)?.revision||0});
  };
  const start=()=>send(a,launch()).operation.effect.warId;
  const enter=(who,warId)=>play(who,'join',{warId});
  const ready=(who,warId)=>play(who,'readyMarch',{warId,confirmed:true});
  const protect=who=>body(who,'shieldMarch',{confirmed:true,currency:'crystals',price:50,day:read(who).day,
    walletRevision:wallet(who).revision});
  const totals=()=>[a,b].map(who=>read(who).march.gold);
  const count=table=>one('SELECT count(*) n FROM '+table).n;
  const setHall=(id,delta)=>{
    const who=id===red?a:b;
    const {version,revision,horns,hornAt,day,declared,losses,truceUntil,lastWarId}=read(who);
    const data={version,revision,horns,hornAt,day,declared,losses,truceUntil,lastWarId,...delta};
    run('INSERT OR REPLACE INTO team_combat_halls VALUES(?,?,?)',id,JSON.stringify(data),now());
  };
  const setGrowth=(id,delta)=>{
    const g=x.store.getTeamGrowth(id===red?a:b).growth;
    const keys=['version','revision','gold','level','badgeLevel','relicLevel','relicXp','relicKind'];
    const data={...Object.fromEntries(keys.map(k=>[k,g[k]])),...delta};
    run('INSERT OR REPLACE INTO team_growth_state VALUES(?,?,?)',id,JSON.stringify(data),now());
  };
  return {x,a,b,c,d,red,blue,wallet,exchange,game,connect,ctx,read,send,play,body,launch,start,enter,ready,protect,totals,count,setHall,setGrowth};
}
