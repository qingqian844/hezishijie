// 2012-08-23 guide 399124 specifies both costs, points and prize categories.
// The individual gifts, hat identification and annual replay are local choices.
import {createHash} from 'node:crypto';
import {ApiError} from './auth.mjs';
import {createSpiritState} from './spirit-state.mjs';
import {grantMedicines} from './spirit-medicines.mjs';
import {sunWeek,stoneCount,isSunStone} from './sun-stones.mjs';

const fail=(code,message,status=409)=>{throw new ApiError(status,'SUN_RITUAL_'+code,message);};
const digest=values=>createHash('sha256').update(JSON.stringify(values)).digest('hex');
const uuid=id=>id.replace(/^([a-f0-9]{8})([a-f0-9]{4})([a-f0-9]{4})([a-f0-9]{4})([a-f0-9]{12})$/,'$1-$2-$3-$4-$5');
const valid=n=>Number.isSafeInteger(n)&&n>=0;
const cost=5,price=79,goal=1000,hat='sunbottle',alias='10258';
const forms={gift:['gift'],bundle:['currency','price','expectedBalance','walletRevision'],claim:[]};
function validate(body){
  const {action,requestId,ticket,confirmed}=body||{};
  const fields=typeof action==='string'&&Object.hasOwn(forms,action)&&
    ['action','requestId','ticket','confirmed',...forms[action]];
  if(!fields||Array.isArray(body)||Object.keys(body).length!==fields.length||!fields.every(k=>Object.hasOwn(body,k))||
    typeof requestId!=='string'||!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(uuid(requestId))||
    typeof ticket!=='string'||!/^[a-f0-9]{64}$/.test(ticket)||confirmed!==true||
    action==='gift'&&!['spirit','guard'].includes(body.gift)||
    action==='bundle'&&(body.currency!=='crystals'||body.price!==price||!valid(body.expectedBalance)||!valid(body.walletRevision)))
    fail('FORM','请重新选择礼物，核对材料和费用。',400);
  return digest(fields.map(k=>body[k]));
}

export function createSunRitual({db,one,run,now,transaction,requireProfile,persist,getLiveActor,
  reserved,readWallet,pay,grantPrinceEgg,princeEggStatus,isDeploymentDraining}){
  db.exec(`CREATE TABLE IF NOT EXISTS sun_ritual_receipts(
    account TEXT NOT NULL REFERENCES users(account),request_id TEXT NOT NULL,signature TEXT NOT NULL,
    year INTEGER NOT NULL,action TEXT NOT NULL,points INTEGER NOT NULL,
    detail TEXT NOT NULL CHECK(json_valid(detail)),created_at INTEGER NOT NULL,
    PRIMARY KEY(account,request_id),
    CHECK ((action='gift' AND points=5) OR (action='bundle' AND points=50) OR (action='claim' AND points=0))
  ) STRICT;
  CREATE INDEX IF NOT EXISTS sun_ritual_points ON sun_ritual_receipts(account,year);
  CREATE UNIQUE INDEX IF NOT EXISTS sun_ritual_hat ON sun_ritual_receipts(account) WHERE action='claim';`);
  const spirit=createSpiritState({db,one,run,now});
  const totals=db.prepare(`SELECT coalesce(sum(points),0) AS points,count(*) AS turns
    FROM sun_ritual_receipts WHERE account=? AND year=? AND action!='claim'`);
  const earned=db.prepare(`SELECT year FROM sun_ritual_receipts WHERE account=? AND action!='claim'
    GROUP BY year HAVING sum(points)>=? ORDER BY year LIMIT 1`);
  const last=db.prepare('SELECT detail FROM sun_ritual_receipts WHERE account=? ORDER BY rowid DESC LIMIT 1');
  const prior=db.prepare('SELECT signature,detail FROM sun_ritual_receipts WHERE account=? AND request_id=?');

  function here(account,context){
    const p=requireProfile(account),live=context?.sessionId&&getLiveActor(account,{sessionId:context.sessionId});
    if(!['1','4'].includes(p.scene)||live?.scene!==p.scene||live.server!==p.server||
      p.visitOwner||live.owner||live.teamId!=null||p.visitTeamId!=null)
      fail('ROOM','请在中央车站或巴拉布城东等场景同步后再找菠菜。');
    return p;
  }

  function inspect(profile,context,time){
    const {account,scene,server,inventory:{items,caps}}=profile;
    const year=new Date(time+28800000).getUTCFullYear(),week=sunWeek(time);
    const {points,turns}=totals.get(account,year),stones=stoneCount(items);
    const qualified=earned.get(account,goal)?.year??null;
    const hasHat=caps.some(row=>[hat,alias].includes(String(row[0])));
    const claimed=one("SELECT year FROM sun_ritual_receipts WHERE account=? AND action='claim'",account);
    const prize=claimed?'claimed':!qualified?'locked':hasHat?'owned':
      reserved(account,hat)||reserved(account,alias)?'reserved':caps.length>=10000?'full':'ready';
    const ticket=digest(['sun1',account,server,scene,context.sessionId,year,stones,turns,points,qualified,prize]);
    const {needsStarter,space}=princeEggStatus(profile);
    return {account,scene,server,year,week,points,turns,stones,qualified,prize,hasHat,ticket,needsStarter,space,
      cost,price,goal,hat,reconstructed:true};
  }
  function view(profile,context,time,extra){
    const latest=last.get(profile.account);
    return {profile,sunRitual:{...inspect(profile,context,time),latest:latest?JSON.parse(latest.detail):null},
      serverTime:time,boxCrystals:readWallet(profile.account),...extra};
  }
  function getSunRitual(account,context){
    return transaction(()=>view(here(account,context),context,now()));
  }
  function payment(account,body,year){
    const w=readWallet(account);
    if(w.balance!==body.expectedBalance||w.revision!==body.walletRevision)fail('WALLET','盒晶余额已经改变，请再核对一次。');
    if(w.balance<price)fail('BALANCE','本机盒晶不足 79 颗，日光石没有扣除。');
    const itemId='sun-ritual:'+year,requestId=uuid(body.requestId);
    const purchase=pay(account,{itemId,requestId,currency:'crystals',price},{
      resolveItem:()=>({id:itemId,name:'菠菜的超值礼物',price,currency:'crystals',purchasable:true}),
      grantItem:()=>{} // Items and stones are accounted for in the enclosing transaction.
    });
    const r=purchase.receipt;
    if(purchase.replayed||r?.kind!=='shopPurchase'||r.itemId!==itemId||r.currency!=='crystals'||
       r.requestId!==requestId||r.crystalsSpent!==price||r.balanceBefore!==w.balance||
       r.balanceAfter!==w.balance-price||r.walletRevision!==w.revision+1)fail('PAYMENT','超值礼物的盒晶收据未能核对。');
    return r;
  }
  function give(profile,kind,receipt){
    const bundle=kind==='bundle',items=profile.inventory.items;
    const gifts=receipt.gifts=[];
    // Write the egg first. Reread before adding medicines, to preserve the tray.
    if(bundle){
      const egg=grantPrinceEgg(profile,'seedBaby');
      receipt.eggId=egg.eggId;
      gifts.push({id:'seedBaby',name:'种子娃娃精灵蛋',count:1});
    }
    if(bundle||kind==='spirit'){
      const meds=bundle?[{id:'spring',name:'蓝泉水',count:2},{id:'leaf',name:'青草露',count:2}]:
        [{id:'spring',name:'蓝泉水',count:1}];
      const data=spirit.read(profile.account);
      grantMedicines(data,meds);spirit.write(profile.account,data);
      gifts.push(...meds);
    }
    if(bundle||kind==='guard'){
      const pack=bundle?[['中瓶药水','60040001',2],['人参叶','60040005',2]]:[['中瓶药水','60040001',1]];
      for(const [name,id,count] of pack){
        for(let n=0;n<count;n++)items.push([name,id,3]);
        gifts.push({id,name,count});
      }
    }
  }

  function sunRitualAction(account,body,context){
    const signature=validate(body),{requestId,action,ticket}=body;
    return transaction(()=>{
      const time=now(),profile=here(account,context),old=prior.get(account,uuid(requestId));
      if(old){
        if(old.signature!==signature)fail('REUSE','原收据对应另一笔兑换。');
        return view(profile,context,time,{receipt:JSON.parse(old.detail),replayed:true});
      }
      if(isDeploymentDraining?.())fail('PAUSE','正在更新，请稍后再来。',503);
      const s=inspect(profile,context,time);
      if(ticket!==s.ticket)fail('STALE','地点、日光石或进度已变化，请重新确认。');
      const receipt={action,requestId,ticket,time,scene:s.scene,server:s.server,year:s.year,
        before:s.points,after:s.points,spent:0,stonesBefore:s.stones,stonesAfter:s.stones};
      if(action==='claim'){
        if(s.prize!=='ready')fail('PRIZE','请确认已集齐日光值、盒帽栏有空位且未拥有日光瓶。');
        profile.inventory.caps.push([hat,'日光瓶',0,'Infinity','sun-ritual-v1']);
        Object.assign(receipt,{earnedYear:s.qualified,hat});
      }else{
        if(!s.week)fail('CLOSED','每年 8 月 23 至 29 日可以兑换，背包里的日光石继续保留。');
        if(s.stones<cost)fail('STONES','请收集 5 颗普通日光石再来。');
        if(action==='bundle'){
          if(s.needsStarter)fail('STARTER','请先去精灵小屋领初始蛋，普通礼物仍可兑换。');
          if(!s.space)fail('TRAY','请先给精灵蛋留出孵化位。');
          receipt.payment=payment(account,body,s.year);
        }
        let left=cost;
        profile.inventory.items=profile.inventory.items.filter(row=>{
          if(left&&isSunStone(row)){left--;return false;}
          return true;
        });
        if(left)fail('STONES','日光石数量未能核对，请刷新背包。');
        receipt.spent=cost;receipt.stonesAfter-=cost;
        receipt.after+=action==='bundle'?50:5;
        receipt.gift=action==='bundle'?'bundle':body.gift;
        give(profile,receipt.gift,receipt);
      }
      run('INSERT INTO sun_ritual_receipts VALUES(?,?,?,?,?,?,?,?)',account,uuid(requestId),signature,
        s.year,action,receipt.after-receipt.before,JSON.stringify(receipt),time);
      persist(profile);
      return view(profile,context,time,{receipt,replayed:false});
    });
  }
  return {getSunRitual,sunRitualAction};
}
