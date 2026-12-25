import {GALA_STATION,galaDates} from './gala-furniture.mjs';
import {LIFE_RULES} from './life-catalog.mjs';
import {ApiError} from './auth.mjs';

// t.hezi.com/30770382, Aug 15, 2012. Replay outside the original
// calendar with the same stock and Shanghai one-per-day limit.
const day=86400000,offset=28800000;
const midnight=t=>Math.floor((t+offset)/day)*day-offset;
const fail=(reason,text,status=409)=>{throw new ApiError(status,'SPORTS_SOUVENIR_'+reason,text);};
export function createStationSouvenirs({db,transaction,read,persist,isDeploymentDraining}){
  db.exec(`CREATE TABLE IF NOT EXISTS gala_station_receipts(
    account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
    day INTEGER NOT NULL, item TEXT NOT NULL,request_id TEXT NOT NULL,receipt TEXT NOT NULL CHECK(json_valid(receipt)),
    PRIMARY KEY(account,day),UNIQUE(account,item),UNIQUE(account,request_id)) STRICT;`);
  const history=db.prepare('SELECT day,item FROM gala_station_receipts WHERE account=? ORDER BY day DESC');
  const past=db.prepare('SELECT receipt FROM gala_station_receipts WHERE account=? AND request_id=?');
  const used=db.prepare(`SELECT 1 FROM sports_members WHERE account=? AND request_id=?
    UNION ALL SELECT 1 FROM sports_claims WHERE account=? AND request_id=?`);
  const save=db.prepare('INSERT INTO gala_station_receipts VALUES(?,?,?,?,?)');
  function view(profile,time){
    const {account,inventory:{furniture}}=profile,day=midnight(time);
    const previous=history.all(account);
    const original=galaDates(time);
    const next=GALA_STATION.find(g=>!furniture.some(row=>row[0]===g.id));
    return {day,original,started:previous.length>0,today:previous.find(r=>r.day===day)?.item??null,next:next?.id??null};
  }
  function claim(account,b,ctx){
    const {ticket,requestId,item,day}=b;
    if(Object.keys(b).length!==6||b.confirmed!==true||!Number.isSafeInteger(day)||!GALA_STATION.some(g=>g.id===item))
      fail('FORM','请核对今日的五彩环家具。',400);
    return transaction(()=>{
      const before=read(account,ctx),{profile:p,sports:v}=before,{closing}=v;
      if(p.scene!=='1'||p.visitOwner||p.visitTeamId!=null)fail('PLACE','请到中央车站领取纪念家具。');
      const old=past.get(account,requestId);
      if(old){
        const receipt=JSON.parse(old.receipt);
        if(receipt.ticket!==ticket||receipt.item!==item||receipt.day!==day||receipt.server!==v.server)
          fail('REUSE','这张收据属于其他领取记录。');
        return {...before,receipt,replayed:true};
      }
      if(used.get(account,requestId,account,requestId))fail('REUSE','这是另一张争霸赛收据。');
      if(isDeploymentDraining?.())fail('PAUSE','请稍后再来。',503);
      if(ticket!==v.ticket||day!==closing.day)fail('STALE','日期或站台变了，请重新查看。');
      if(closing.today)fail('DAILY','今天的纪念家具已领取。');
      if(!closing.next||item!==closing.next)fail('ITEM','请重新核对小家仓库。');
      const stock=p.inventory.furniture;
      if(stock.length>=LIFE_RULES.maxFurniture)fail('STOCK','请先腾出一个家具位置。');
      const gift=GALA_STATION.find(g=>g.id===item);
      stock.push([gift.id,gift.name,0,'Infinity']);
      persist(p);
      const receipt={action:'souvenir',requestId,ticket,day,item,server:v.server,at:v.season.time,changed:true};
      save.run(account,day,item,requestId,JSON.stringify(receipt));
      return {...read(account,ctx),receipt,replayed:false};
    });
  }
  return {view,claim,hasId:(a,id)=>!!past.get(a,id)};
}
