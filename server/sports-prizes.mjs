import {randomInt} from 'node:crypto';
import {ApiError} from './auth.mjs';

// The source confirms a free draw at Central Station, a maximum of 100,
// and a top-500 prize. The frequency, weights and award tiers are local.
export const WHEEL=Object.freeze([
  [100,1],[1,38],[5,10],[2,24],[20,2],[3,16],[10,3],[8,6]
].map(([amount,odds])=>Object.freeze({amount,odds})));
export function wheelSlot(roll){
  if(!Number.isInteger(roll)||roll<0||roll>=100)throw Error('Invalid sports roll');
  return WHEEL.findIndex(item=>(roll-=item.odds)<0);
}
export const rankAward=rank=>!Number.isSafeInteger(rank)||rank<1||rank>500?0:rank<=10?3:rank<=100?2:1;
const fail=(code,message,status=409)=>{throw new ApiError(status,'SPORTS_'+code,message);};
export function createSportsPrizes({db,transaction,read,membership,credit,readWallet,isDeploymentDraining,grantChampion,persist}){
  db.exec(`CREATE TABLE IF NOT EXISTS sports_claims(
    account TEXT NOT NULL REFERENCES sports_members(account) ON DELETE CASCADE,
    week INTEGER NOT NULL,kind TEXT NOT NULL,request_id TEXT NOT NULL,receipt TEXT NOT NULL,
    PRIMARY KEY(account,week,kind),UNIQUE(account,request_id)
  ) STRICT;`);
  const past=db.prepare('SELECT kind,receipt FROM sports_claims WHERE account=? AND week=?');
  const earlier=db.prepare('SELECT receipt FROM sports_claims WHERE account=? AND request_id=?');
  const save=db.prepare('INSERT INTO sports_claims VALUES (?,?,?,?,?)');
  function championStatus(member,set,receipts){
    const eligible=!!member&&set.finished&&member.joined<set.ends&&set.winners.includes(member.team);
    return {eligible,claimed:eligible&&receipts.has('champion')};
  }
  function page(member,set,receipts){
    const awards=set.matches.map(m=>{
      const rank=m.me.rank,closed=m.state==='closed',claimed=receipts.get(m.id);
      return {id:m.id,amount:claimed?.amount??(closed?rankAward(rank):0),claimed:!!claimed};
    });
    const drawn=receipts.get('wheel');
    const champion=championStatus(member,set,receipts);
    return {week:set.week,awards,champion,entered:set.matches.some(m=>m.me.plays>0),slot:drawn?.slot??null};
  }
  // 7k7k 500648 gives the four rewards to the winning team. Replay the
  // combined standings with the existing weekly gift, including old receipts.
  function prizes(account,season,table){
    const member=membership.get(account);
    const history=week=>new Map(past.all(account,week).map(row=>[row.kind,JSON.parse(row.receipt)]));
    const current=history(season.now.week),previous=history(season.last.week);
    const {eligible,claimed}=championStatus(member,table,previous);
    const finale={week:table.week,eligible,claimed,via:claimed?previous.get('champion').kind:null};
    const prizes={wheel:WHEEL,now:page(member,season.now,current),last:page(member,season.last,previous)};
    return {prizes,finale};
  }
  function claim(account,body,context){
    const {action,requestId,ticket,week,kind}=body;
    if(Object.keys(body).length!==5||!Object.hasOwn(body,'kind')||!Number.isSafeInteger(week)||
      !['wheel','craft','race','mirror','champion','finale'].includes(kind))fail('FORM','请重新查看领奖台。',400);
    return transaction(()=>{
      const before=read(account,context),{profile,sports:v}=before;
      if(!v.team||v.ticket!==ticket)fail('STALE','请先入队，并在当前场景重新打开领奖台。');
      if(kind==='wheel'&&(profile.scene!=='1'||profile.visitOwner||profile.visitTeamId!=null))
        fail('STATION','奥运大转盘在中央车站，请先去车站。');
      const gift=kind==='champion'||kind==='finale';
      const old=earlier.get(account,requestId);
      if(old){
        const receipt=JSON.parse(old.receipt);
        if(receipt.action!==action||receipt.week!==week||receipt.kind!==kind||receipt.ticket!==ticket)
          fail('REUSE','这张收据属于另一份奖励。');
        return {...before,receipt,...(gift?{}:{boxCrystals:readWallet(account)}),replayed:true};
      }
      if(membership.get(account)?.request_id===requestId)fail('REUSE','这是报名收据，请重新领取。');
      if(isDeploymentDraining?.())fail('PAUSE','正在更新，请稍后再试。',503);
      const view=['now','last'].find(key=>v.season[key].week===week);
      if(!view)fail('EXPIRED','只能领取本周和上周的奖励，请刷新。');
      const entry=v.prizes[view];
      if(gift){
        const prize=kind==='finale'?v.finale:entry.champion;
        if(week!==v.prizes.last.week||!prize.eligible)fail('WINNER','只有上周结算前已入队的对应冠军队员可以领取。');
        if(prize.claimed)fail('CLAIMED','第一季和五季总榜共用一份冠军礼，本周已领过。');
        // All four grants and their receipt must commit together. A second
        // victory never changes which title the player has chosen to wear.
        const coinsBefore=profile.coins,createdAt=v.season.time;
        const {eggId,copyId}=grantChampion(profile,createdAt);
        profile.coins+=10000;
        profile.athlete??={equipped:false};
        persist(profile);
        const receipt={action,requestId,ticket,week,kind,team:v.team,coinsBefore,coinsAfter:profile.coins,
          title:'奥运健将',species:'iceBeard',eggId,themeId:'local-ice',copyId,createdAt,changed:true};
        // Keep the same unique (player, week, champion) key. The original
        // request kind in the receipt still distinguishes the two paths.
        save.run(account,week,'champion',requestId,JSON.stringify(receipt));
        return {...read(account,context,createdAt),receipt,replayed:false};
      }
      let amount,details;
      if(kind==='wheel'){
        if(!entry.entered)fail('PLAY','该周没有比赛成绩，不能转动转盘。');
        if(entry.slot!==null)fail('CLAIMED','这周的转盘已经转过啦！');
        const slot=wheelSlot(randomInt(100));
        amount=WHEEL[slot].amount;details={slot};
      }else{
        const award=entry.awards.find(a=>a.id===kind);
        if(award.claimed)fail('CLAIMED','本场奖励已经领过啦！');
        if(!award.amount)fail('RANK','本场比赛结束后，个人前 500 名可以领奖。');
        amount=award.amount;
        details={rank:v.season[view].matches.find(m=>m.id===kind).me.rank};
      }
      // This receipt, not the item shop or a fabricated exchange, is the
      // wallet ledger for a free prize. A write failure rolls both back.
      const {balanceBefore,balanceAfter,walletRevision,boxCrystals}=credit(account,amount);
      const receipt={action,requestId,ticket,week,kind,amount,...details,balanceBefore,balanceAfter,walletRevision,
        createdAt:v.season.time,changed:false};
      save.run(account,week,kind,requestId,JSON.stringify(receipt));
      const result=read(account,context,receipt.createdAt);
      return {...result,receipt,boxCrystals,replayed:false};
    });
  }
  return {prizes,claim};
}
