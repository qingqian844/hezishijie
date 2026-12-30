// The March 2013 format uses the original hall locks, participants, battle
// engine, contribution receipts and treasury transfer in team-combat-store.
import {ApiError} from './auth.mjs';
import {TEAM_COMBAT_RULES as R} from './team-combat-catalog.mjs';

const DAY=86_400_000;
export const MARCH=Object.freeze({
  id:'march-2013',windowMs:20*60_000,truceCrystals:50,truceMs:DAY,stakeMax:40_000,
  // The reports gave a ceiling, not the amount moved on each result.
  localDivisor:10
});
export const marchActions=Object.freeze({
  launchMarch:['rivalTeamId','rivalRevision','day','confirmed'],
  readyMarch:['warId','confirmed'],
  shieldMarch:['currency','price','walletRevision','day','confirmed']
});
const deny=(reason,message,status=409)=>{throw new ApiError(status,'TEAM_MARCH_'+reason,message);};
const natural=n=>Number.isSafeInteger(n)&&n>=0;
export const isMarch=w=>w?.data?.mode===MARCH.id;
export function resetFormation(w){
  if(isMarch(w))w.data.ready=[false,false];
}
export function beginMarch(data,s,time){
  if(s.horns===R.hornMax)s.hornAt=time;
  s.marches=(s.marches||0)+1;
  Object.assign(data,{mode:MARCH.id,acceptUntil:null,signupUntil:time+MARCH.windowMs,ready:[false,false]});
}
export function marchGold(loserGold,winnerGold){
  return Math.min(MARCH.stakeMax,Math.ceil(loserGold/MARCH.localDivisor),R.maxBalance-winnerGold);
}

export function createMarch({readWallet,pay,getTeamRank,validFighter,warWrite,writeState,state,finishWar}){
  function wallet(account){
    const w=readWallet?.(account);
    return natural(w?.balance)&&natural(w?.revision)?{balance:w.balance,revision:w.revision}:null;
  }
  function book(m,s,g,time,newProtection){
    return {rules:MARCH,declared:s.marches||0,level:g.level,gold:g.gold,newProtection,
      nextHornAt:s.horns<R.hornMax?s.hornAt+R.hornEveryMs:null,
      wallet:m.owner===m.account?wallet(m.account):null};
  }
  function leader(account,m,s,b){
    if(m.owner!==account||getTeamRank(account)!=='owner')deny('OWNER','只有本堂堂主可以发起连战或挂免战牌。',403);
    if(b.confirmed!==true)deny('CONFIRM','请先确认本次选择。',400);
    if(b.day!==s.day)deny('DAY','已跨过北京时间零点，请重看本堂战况。');
  }
  function confirmRival(revision,other){
    if(!natural(revision)||revision!==other.revision)deny('RIVAL','对方战况有变，请核对最新的号角和保护状态。');
  }
  // Membership can change while the board is closed. Prune only invalidated
  // sign-ups. A disconnected participant who did not leave the hall stays in.
  function sweep(w,time){
    const ids=[w.attacker,w.defender],previous=w.data.rosters;
    const rosters=previous.map((r,i)=>r.filter(f=>validFighter(f,ids[i])));
    if(rosters.every((r,i)=>r.length===previous[i].length))return;
    w.data.rosters=rosters;resetFormation(w);warWrite(w,time);
    for(const id of ids)writeState(id,state(id,time),time);
  }
  function rally(w,b,side,time){
    if(!isMarch(w))deny('FORMAT','旧战书请由原来的堂战页面收兵。');
    if(b.confirmed!==true)deny('CONFIRM','请确认两堂的参战名单。',400);
    if(!w.data.rosters.every(r=>r.length))deny('EMPTY','双方至少各有一名隐卫报名才能提前交手。');
    if(w.data.ready[side])deny('READY','本堂已确认，请等对方确认。');
    w.data.ready[side]=true;
    if(w.data.ready.every(Boolean))finishWar(w,time);
    else{
      warWrite(w,time);
      for(const id of [w.attacker,w.defender])writeState(id,state(id,time),time);
    }
    return {warId:w.id,ready:true,outcome:structuredClone(w.data.outcome)};
  }
  function shield(account,m,s,b,time){
    const quote=wallet(account);
    if(!quote||!pay)deny('WALLET','虚拟盒晶账本暂未连接，请稍后再试。',503);
    const price=MARCH.truceCrystals,currency='crystals';
    if(b.price!==price||b.currency!==currency||quote.revision!==b.walletRevision)
      deny('QUOTE','请重新确认 50 虚拟盒晶和当前余额。');
    if(quote.balance<price)deny('FUNDS','虚拟盒晶不足。免战牌不会自动兑换或扣除盒币。');
    const itemId='team-march-shield:'+m.team_id;
    let granted=false;
    const payment=pay(account,{itemId,currency,price,requestId:b.requestId},{
      resolveItem:key=>key===itemId?{id:itemId,name:'昆塔堂免战一天',purchasable:true,currency,price}:null,
      grantItem(){granted=true;}
    });
    const r=payment?.receipt;
    if(payment?.replayed||!granted||r?.itemId!==itemId||r?.requestId!==b.requestId.toLowerCase()||
       r.balanceBefore!==quote.balance||r.balanceAfter!==quote.balance-price||
       r.walletRevision!==quote.revision+1||r.crystalsSpent!==price)deny('ORDER','请核对虚拟盒晶原单。');
    s.truceUntil=time+MARCH.truceMs;
    writeState(m.team_id,s,time);
    return {receiptId:r.id,price,currency,balanceBefore:r.balanceBefore,balanceAfter:r.balanceAfter,
      walletRevision:r.walletRevision,truceUntil:s.truceUntil};
  }
  return {book,leader,confirmRival,sweep,rally,shield};
}
