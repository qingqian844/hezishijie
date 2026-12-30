// The board and odds are local. All outcomes, including missed drops, must come from the player's Kunta.
(function(root){
 'use strict';
 const route=['empty','prize','empty','prize','prize','king','empty','prize','prize',
  'empty','king','prize','empty','prize','empty','prize','king','prize'];
 const sites={
  illusionSwamp:[1057,'迷幻沼泽','temple'],gravelDesert:[1060,'砂砾荒漠','fortress'],
  deepSea:[1063,'深蓝海底','underwater'],boxSchool:[1053,'盒子校园','classroom'],
  jurassicForest:[1066,'侏罗森林','temple'],blackHole:[1068,'发条星球','fortress']
 };
 const uint=n=>Number.isSafeInteger(n)&&n>=0,pos=n=>uint(n)&&n>0,station=n=>pos(n)&&n<=120;
 const token=s=>typeof s==='string'&&/^[a-zA-Z0-9_-]{8,80}$/.test(s);
 const eq=(a,b,fields)=>!!a&&!!b&&fields.every(f=>a[f]===b[f]);
 const slip=['requestId','scene','server','at','roll','previous','steps','position','die','square','source','cost','before','after','xpAdded'];
 const proof=['requestId','id','areaId','sourceId','scene','server','at','expiresAt'];
 const end=s=>['won','lost','scope-left','expired','abandoned'].includes(s);
 const mask='mask:ghost-king';
 const site=(room,n)=>Object.hasOwn(sites,room)&&sites[room][0]===n;
 const occasion=s=>['enterCastleClock','startCastleBook','startCastleKing','rollCastle'].includes(s);
 const pending=l=>l?.square==='king'&&!['won','lost','abandoned'].includes(l.battle?.status);
 function target(t,id){
  const king=id===null,a=king?[null,'幽灵古堡','fortress']:sites[t?.scene];
  return !!t&&!!a&&a[0]===id&&t.id===0&&t.depth===0&&t.key===(king?'castle:king':'castle:book:'+id)&&
   t.name===(king?'幽灵王':'利齿书怪')&&t.art===(king?'ghost-king':'book')&&
   t.sourceId===id&&(king?t.scene==='1':site(t.scene,id))&&t.arena===a[2]&&t.area===a[1]&&
   t.itemId===null&&t.xp===0&&!t.raid&&!t.counterSkill&&t.level===(king?4:2)&&
   t.combat?.maxHp===(king?56:28)&&t.combat.attackDamage===(king?7:5)&&
   t.combat.guard===(king?1:0)&&t.combat.strength===(king?7:5)&&t.combat.agility===(king?7:6)&&
   t.combat.attribute===(king?'普通':'水');
 }
 function clock(p,now,server){
  return !!p&&token(p.id)&&token(p.requestId)&&p.areaId===9&&p.sourceId===1068&&p.scene==='blackHole'&&
   station(p.server)&&server===p.server&&pos(p.at)&&p.at<=now&&p.expiresAt===p.at+120000&&p.expiresAt>now;
 }
 function book(a,c){
  return !!a&&a.kind==='book'&&token(a.id)&&end(a.status)&&station(a.server)&&site(a.scene,a.sourceId)&&
   uint(a.before)&&uint(a.after)&&[0,1].includes(a.quantity)&&a.after===a.before+a.quantity&&a.after>=c.available&&
   a.after<=c.earned&&(a.after-c.available)%6===0&&a.misses===c.misses&&
   (a.status==='won'?c.wins>0&&(a.quantity?a.misses===0:a.misses>0):a.quantity===0);
 }
 function king(a,has){
  if(!a||!token(a.id)||(!end(a.status)&&a.status!=='active'))return false;
  if(a.status!=='won')return a.maskResult===null&&!a.mask;
  return a.maskResult==='won'?has&&a.mask?.itemId===mask&&a.mask.name==='幽灵王面具':
   !a.mask&&(a.maskResult==='complete'?has:a.maskResult==='miss'&&!has);
 }
 function roll(r,now){
  return !!r&&token(r.requestId)&&station(r.server)&&r.scene==='1'&&pos(r.at)&&r.at<=now&&pos(r.roll)&&
   uint(r.previous)&&r.previous>=r.roll-1&&r.previous<=6*(r.roll-1)&&pos(r.die)&&r.die<=6&&
   pos(r.steps)&&r.previous+r.die===r.steps&&r.position===r.steps%route.length&&route[r.position]===r.square&&
   uint(r.before)&&uint(r.after)&&(r.source==='keys'?r.cost===6&&r.before-r.after===6&&r.payment===undefined:
    r.source==='card'&&r.cost===0&&r.before===r.after)&&
   uint(r.xpAdded)&&r.xpAdded<=(r.square==='empty'?0:10);
 }
 function battle(b,c){
  if(!b?.castle)return !b?.target?.key?.startsWith('castle:')&&!b?.receipt?.castle;
  const s=b.castle,t=b.target,r=b.receipt,w=r?.castle,l=c.last;
  const boss=s.kind==='king';
  if(!token(b.id)||b.kind!=='expedition'||!station(b.server)||(!end(b.status)&&b.status!=='active')||
    !target(t,s.sourceId)||t.scene!==b.scene||b.gate!==0||b.rules?.energy!==0||b.bounty||b.card||
    b.assist||b.dungeonSession||b.entry||b.earnsTickets||b.campusRoll||b.enemyMaxHp!==t.combat.maxHp||
    (boss?b.scene!=='1'||s.sourceId!==null||!pos(s.roll)||s.roll>c.rolls:
      s.kind!=='book'||!site(b.scene,s.sourceId)||s.roll!==0))return false;
  const same=boss&&s.roll===c.rolls;
  if(same&&(!l||l.battle?.id!==b.id||l.battle.status!==b.status))return false;
  if(b.status==='active')return !r&&(!boss||same)&&b.enemyHp>0;
  if(r?.id!=='expedition:'+b.id||r.key!==t.key||r.outcome!==b.status||r.scene!==b.scene||r.areaId!==0||r.depth!==0||
     r.first!==false||r.xpAdded!==0||r.itemId!==null||r.tickets||r.mask||r.cardUsed||r.campus||r.dragonTickets||
     w?.id!==b.id||w.kind!==s.kind||w.status!==b.status||(b.status==='won'&&(b.enemyHp!==0||b.attacks<1)))return false;
  return boss?king(w,c.maskOwned)&&w.roll===s.roll&&(!same||w.maskResult===l.battle.maskResult&&w.mask?.itemId===l.battle.mask?.itemId):
   book(w,c)&&w.server===b.server&&w.scene===b.scene&&w.sourceId===s.sourceId&&
   eq(w,c.lastBook,['kind','id','status','scene','server','sourceId','before','after','quantity','misses']);
 }
 function valid(result,scene,server){
  const k=result?.kunta,c=k?.castle,b=k?.expedition,now=result?.serverTime;
  if(!c)return !b?.castle&&!b?.receipt?.castle&&!b?.target?.key?.startsWith('castle:');
  const l=c.last;
  if(![c.earned,c.available,c.wins,c.misses,c.kingMisses,c.rolls,c.steps].every(uint)||
    c.earned>c.wins||c.misses>2||c.kingMisses>2||!root.BoxCastleCards.tally(c,k,now)||
    !Array.isArray(c.route)||c.route.length!==route.length||!route.every((x,i)=>c.route[i]===x)||
    c.position!==c.steps%route.length||c.pending!==pending(l)||
    !Array.isArray(k.bag)||c.maskOwned!==k.bag.some(item=>item.itemId===mask&&item.type==='mask'&&item.name==='幽灵王面具')||
    !target(c.kingTarget,null)||(Object.hasOwn(sites,scene)?!target(c.bookTarget,sites[scene][0]):c.bookTarget!==null)||
    (c.clock!==null&&(scene!=='blackHole'||!clock(c.clock,now,server)))||
    c.lastBook!==null&&!book(c.lastBook,c))return false;
  if(c.rolls===0?l!==null||c.steps!==0:
    !roll(l,now)||l.roll!==c.rolls||l.steps!==c.steps||l.after>c.available||l.xpAdded>k.totalXp||
    l.battle!==null&&(l.square!=='king'||!king(l.battle,c.maskOwned)))return false;
  if(l?.battle?.status==='active'&&(b?.castle?.kind!=='king'||b.id!==l.battle.id||b.status!=='active'))return false;
  return battle(b,c);
 }
 function received(result,q,prior,scene,server){
  const k=result?.kunta,c=k?.castle,p=prior?.castle,b=k?.expedition,prev=prior?.expedition;
  if(!p||!c||result.replayed!==false||k.account!==prior.account||k.revision!==prior.revision+1||
     !valid(result,scene,server)||k.dojo?.energy!==prior.dojo?.energy&&k.dojo?.energy<prior.dojo?.energy)return false;
  if(!occasion(q.action)){
   if(!['expeditionTurn','leaveExpedition'].includes(q.action)||!b?.castle||b.id!==q.expeditionId||b.id!==prev?.id||
    prev.status!=='active'||b.scene!==scene||b.server!==server||b.target.key!==prev.target.key||c.rolls!==p.rolls||
    c.steps!==p.steps||k.totalXp!==prior.totalXp)return false;
   const win=b.status==='won',gain=b.castle.kind==='book'&&win;
   return c.wins===p.wins+Number(gain)&&c.earned===p.earned+(gain?b.receipt.castle.quantity:0)&&
    c.cards===p.cards&&(q.action==='leaveExpedition'?b.status==='abandoned':prev.turn===q.turn&&b.status!=='abandoned')&&
    (b.castle.kind==='king'&&win?c.maskOwned===(p.maskOwned||b.receipt.castle.maskResult==='won'):p.maskOwned===c.maskOwned);
  }
  if(q.expectedRevision!==prior.revision||q.scene!==scene||q.server!==server||q.confirmed!==true||
    c.wins!==p.wins||c.earned!==p.earned||c.maskOwned!==p.maskOwned||c.kingMisses!==p.kingMisses||c.misses!==p.misses||c.cards!==p.cards)return false;
  if(q.action==='rollCastle'){
   const r=result.castleRoll;
   return scene==='1'&&!p.pending&&q.cost===6&&q.rolls===p.rolls&&q.steps===p.steps&&
    roll(r,result.serverTime)&&r.battle===null&&r.source==='keys'&&r.roll===q.rolls+1&&r.previous===q.steps&&
    r.requestId===q.requestId&&r.server===server&&r.before===p.available&&r.after===c.available&&
    eq(c.last,r,slip)&&c.last.battle===null&&c.rolls===r.roll&&k.totalXp===prior.totalXp+r.xpAdded&&
    result.growth?.kind==='castle'&&result.growth.id==='castle:'+r.roll&&result.growth.xpAdded===r.xpAdded;
  }
  if(p.steps!==c.steps||p.rolls!==c.rolls||p.available!==c.available||k.totalXp!==prior.totalXp)return false;
  if(q.action==='enterCastleClock')return scene==='blackHole'&&q.areaId===9&&q.sourceId===1068&&
   eq(result.castleClock,c.clock,proof)&&c.clock.requestId===q.requestId;
  const s=result.castleBattle,king=q.action==='startCastleKing';
  return b?.id===s?.id&&s?.requestId===q.requestId&&s.server===server&&s.scene===scene&&
   b.server===server&&b.scene===scene&&b.status==='active'&&b.turn===0&&
   eq(s,b.castle,['kind','sourceId','roll'])&&(king?s.kind==='king'&&p.pending&&s.roll===q.rolls:
    s.kind==='book'&&s.sourceId===q.sourceId&&(s.sourceId!==1068||q.areaId===9&&p.clock?.id===q.clockId&&!c.clock));
 }
 root.BoxCastleCore=Object.freeze({valid,received,route,sites,mask,occasion,slip,clock,token,roll,eq,uint});
})(window);
