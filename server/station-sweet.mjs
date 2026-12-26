// 5068 news/115589 and 7k7k 532407 identify the station, Oct 11–17,
// a different gift each day and a separate envoy box. The local contents
// come from the existing handoff catalogue. Preserve them in each receipt.
import {createHash,randomUUID} from 'node:crypto';
import {ApiError} from './auth.mjs';
import {onlineGiftDay} from './online-gift-catalog.mjs';
import {LIFE_RULES,SWEET_VANITY,placeableFurniture} from './life-catalog.mjs';
import {magicItem,addMagicStack,magicCount} from './magic-catalog.mjs';

const daily=['14109','14128','14139','14108','14133','14136','14121'].map(placeableFurniture);
const special=SWEET_VANITY,wand=magicItem('princessWand');
const fail=(reason,msg,status=409)=>{throw new ApiError(status,'SWEET_HOME_'+reason,msg);};
const signature=(...fields)=>createHash('sha256').update(JSON.stringify(['station-sweet',...fields])).digest('hex').slice(0,32);
export function createStationSweet({db,now,transaction,requireProfile,getLiveActor,persist,activeTrial,isDeploymentDraining}){
  db.exec(`CREATE TABLE IF NOT EXISTS station_sweet_gifts(
    account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
    day TEXT NOT NULL,action TEXT NOT NULL CHECK(action IN ('daily','box')),item TEXT NOT NULL,
    request_id TEXT NOT NULL,detail TEXT NOT NULL CHECK(json_valid(detail)),
    PRIMARY KEY(account,item),UNIQUE(account,day,action),UNIQUE(account,request_id)
  ) STRICT;`);
  const rows=db.prepare('SELECT item,day FROM station_sweet_gifts WHERE account=?');
  const saved=db.prepare('SELECT detail FROM station_sweet_gifts WHERE account=? AND request_id=?');
  const add=db.prepare('INSERT INTO station_sweet_gifts VALUES(?,?,?,?,?,?)');
  function station(account,ctx){
    const p=requireProfile(account),live=ctx?.sessionId&&getLiveActor(account,{sessionId:ctx.sessionId});
    if(!live||p.scene!=='1'||live.scene!=='1'||p.server!==live.server||p.visitOwner||live.owner||p.visitTeamId!=null||live.teamId!=null)
      fail('ROOM','请在中央车站等场景连接好再试。');
    return p;
  }
  function view(profile,ctx,serverTime){
    const {account,inventory,server}=profile,day=onlineGiftDay(serverTime);
    const past=new Map(rows.all(account).map(x=>[x.item,x.day]));
    const dates=/^\d{4}-10-1[1-7]$/.test(day);
    const items=daily.map(piece);
    const index=dates?Number(day.slice(-2))-11:items.findIndex(it=>it.received===day);
    const chosen=index>=0?items[index]:items.find(it=>!it.received);
    const trialUntil=activeTrial(account,serverTime)?.expiresAt??null;
    function piece({id,name,image}){
      return {id,name,image,received:past.get(id)??null,owned:inventory.furniture.filter(row=>row[0]===id).length};
    }
    const canClaim=!!chosen&&!chosen.received&&!items.some(it=>it.received===day);
    const box={...piece(special),prop:{id:wand.id,name:wand.name,quantity:1,owned:magicCount(inventory.items,wand.id)}};
    const sign=(action,item,expires=null)=>signature(account,server,ctx.sessionId,day,action,item,expires);
    return {profile,serverTime,sweet:{day,annual:dates,localContents:true,items,today:chosen?.id??null,canClaim,
      ticket:canClaim?sign('daily',chosen.id):null,trialUntil,box,
      boxTicket:trialUntil&&!box.received?sign('box',box.id,trialUntil):null}};
  }
  function getStationSweet(account,ctx){return view(station(account,ctx),ctx,now());}
  function stationSweetAction(account,b,ctx){
    if(!b||!['daily','box'].includes(b.action)||b.confirmed!==true||typeof b.item!=='string'||!/^14\d{3}$/.test(b.item)||
       typeof b.day!=='string'||!/^\d{4}-\d\d-\d\d$/.test(b.day)||typeof b.ticket!=='string'||!/^[a-f0-9]{32}$/.test(b.ticket)||
       typeof b.requestId!=='string'||!/^[a-zA-Z0-9_-]{12,80}$/.test(b.requestId)||Object.keys(b).length!==6)
      fail('FORM','请确认要领取的家具。',400);
    return transaction(()=>{
      const profile=station(account,ctx),at=now(),old=saved.get(account,b.requestId);
      const {day,item,action,requestId,ticket}=b;
      if(old){
        const receipt=JSON.parse(old.detail);
        if(receipt.action!==action||receipt.item!==item||receipt.day!==day||receipt.ticket!==ticket)
          fail('REUSE','请按原来的收据核对领取结果。');
        return {...view(profile,ctx,at),receipt,replayed:true};
      }
      const {sweet:s}=view(profile,ctx,at),bonus=action==='box';
      if(day!==s.day)fail('DAY','已经换日，请刷新再看。');
      if(bonus){
        if(s.box.received)fail('TAKEN','密使礼盒每人一份，已经领过啦。');
        if(!s.trialUntil)fail('TRIAL','只有在密使有效期内才能领取专属礼盒。');
      }else if(!s.canClaim)fail('TAKEN','这份家具已经领取过了。');
      if(item!==(bonus?s.box.id:s.today)||ticket!==(bonus?s.boxTicket:s.ticket))
        fail('STALE','站台或礼物有变化，请刷新再选。');
      if(isDeploymentDraining?.())fail('PAUSE','正在更新，请稍后再来。',503);
      const {furniture,items}=profile.inventory;
      if(furniture.length>=LIFE_RULES.maxFurniture)fail('FULL','家具仓库满了，请先整理。');
      const piece=bonus?special:daily.find(g=>g.id===item);
      furniture.push([piece.id,piece.name,0,'Infinity']);
      if(bonus)addMagicStack(items,wand,1,()=>fail('ITEMS','道具放不下了，请先整理背包。'));
      const receipt={id:randomUUID(),action,requestId,at,day,ticket,item,quantity:1,
        owned:furniture.filter(row=>row[0]===item).length,
        ...(bonus?{trialUntil:s.trialUntil,prop:{id:wand.id,quantity:1,owned:magicCount(items,wand.id)}}:{})};
      persist(profile);
      add.run(account,day,action,item,requestId,JSON.stringify(receipt));
      return {...view(profile,ctx,at),receipt,replayed:false};
    });
  }
  return {getStationSweet,stationSweetAction};
}
