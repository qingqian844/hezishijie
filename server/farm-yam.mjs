// 2012-08-23 forum guide 399124 gives the hours and pollen trade.
// Local convention: each pair gets alternating ten-minute visits, any one
// pollen buys a stone. A visit is stable across refreshes and station hops.
import {createHash} from 'node:crypto';
import {ApiError} from './auth.mjs';
import {FARM_POLLEN,pollenStock} from './farm-pollen-store.mjs';
import {sunWeek,stoneCount,stoneRow,SUN_STONE} from './sun-stones.mjs';

const digest=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const fail=(code,message,status=409)=>{throw new ApiError(status,'FARM_YAM_'+code,message);};
const day=86400000,step=600000;
export function encounter(account,owner,time){
  const week=sunWeek(time);
  if(!week||account===owner)return null;
  const start=week.start+Math.floor((time-week.start)/day)*day+13*3600000;
  const end=start+4*3600000;
  if(time<start||time>=end)return null;
  const slot=Math.floor((time-start)/step),round=start+slot*step;
  const present=(parseInt(digest([account,owner,start]).slice(0,2),16)&1)===slot%2;
  return {round,until:round+step,end,present};
}

export function createFarmYam({db,run,getLiveActor,isDeploymentDraining}){
  db.exec(`CREATE UNIQUE INDEX IF NOT EXISTS farm_yam_request
    ON farm_receipts(actor,json_extract(detail,'$.requestId')) WHERE action='yamStone'`);
  const prior=db.prepare(`SELECT id,detail FROM farm_receipts
    WHERE action='yamStone' AND actor=? AND json_extract(detail,'$.requestId')=?`);
  const count=db.prepare("SELECT count(*) AS n FROM farm_receipts WHERE action='yamStone' AND actor=?");
  function view(profile,owner,data,time){
    if(!profile||profile.scene!=='farm'||profile.visitOwner!==owner||profile.visitTeamId!=null)return null;
    const {account,server}=profile,visit=encounter(account,owner,time);
    if(!visit)return null;
    const info={...visit,owner,server,actor:account,reconstructed:true};
    if(!visit.present)return info;
    const items=profile.inventory.items,stones=stoneCount(items),room=Math.max(0,10000-items.length);
    const stock=pollenStock(data),limit=Math.min(room,99);
    const quoteHash=digest(['yam1',account,owner,server,visit.round,stock,stones,room,count.get(account).n]);
    return {...info,stock,stones,limit,quoteHash};
  }
  function trade(profile,context,body,data,time,id){
    const {account}=profile,{owner,server,requestId,round,kind,quantity,quoteHash}=body;
    const colour=FARM_POLLEN.colours.find(row=>row.id===kind);
    if(!colour||!Number.isSafeInteger(server)||!Number.isSafeInteger(round)||body.confirmed!==true||
       !Number.isSafeInteger(quantity)||quantity<1||quantity>99||typeof requestId!=='string'||
       !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(requestId)||
       typeof quoteHash!=='string'||!/^[a-f0-9]{64}$/.test(quoteHash))
      fail('INPUT','请选好花粉颜色、数量，再确认兑换。',400);
    const live=context?.sessionId&&getLiveActor?.(account,{sessionId:context.sessionId});
    if(profile.server!==server||profile.scene!=='farm'||profile.visitOwner!==owner||profile.visitTeamId!=null||
       live?.scene!=='farm'||live.server!==server||live.owner!==owner||live.teamId!=null)
      fail('ROOM','请在这位好友的农场等场景同步后再找地瓜。');
    const old=prior.get(account,requestId);
    if(old){
      const detail=JSON.parse(old.detail),r=detail.yamExchange;
      if(r.owner!==owner||r.server!==server||r.round!==round||r.kind!==kind||
         r.quantity!==quantity||r.quoteHash!==quoteHash)fail('REUSED','这张收据对应另一笔兑换。');
      return {...detail,receiptId:old.id,replayed:true,message:'已核对地瓜的原收据，没有再次扣花粉。'};
    }
    if(isDeploymentDraining?.())fail('DRAIN','请稍后再兑换。',503);
    const offer=view(profile,owner,data,time);
    if(!offer?.present||offer.round!==round)fail('AWAY','地瓜已离开，请重新查看农场。');
    if(offer.quoteHash!==quoteHash)fail('STALE','花粉或背包已变化，请重新确认。');
    if(offer.limit<quantity)fail('FULL','背包空位不足，请先整理背包。');
    const before=offer.stock[kind];
    if(before<quantity)fail('STOCK','这种花粉不够了，请选择其他颜色。');
    data.pollen={...offer.stock,[kind]:before-quantity};
    for(let i=0;i<quantity;i++)profile.inventory.items.push(stoneRow());
    const detail={requestId,yamExchange:{actor:account,owner,server,round,kind,quantity,quoteHash,itemId:SUN_STONE,
      before,after:before-quantity,stonesBefore:offer.stones,stonesAfter:offer.stones+quantity}};
    run("INSERT INTO farm_receipts VALUES(?,?,?,'yamStone',0,?,?)",id,account,owner,JSON.stringify(detail),time);
    return {...detail,receiptId:id,replayed:false,message:colour.name+' −'+quantity+'，日光石 +'+quantity};
  }
  return {view,trade};
}
