import {ApiError} from './auth.mjs';

// July 2013: top ten in 精灵达人 can receive a firefly egg the next day.
// Local board: Beijing civil day, all stations, earlier arrival breaks a tie.
// A block hides a name without changing the result of the competition.
const dayAt=t=>Math.floor((t+28800000)/86400000),limit=10,id='fireflyTorch';
const fail=(name,message,status=409)=>{throw new ApiError(status,'PARADISE_'+name,message);};
export function createBottleBoard({db,hasEggSpace,egg,isDeploymentDraining}){
 // Index both days from the original settled orders, including earlier saves.
 // A start, a cancelled run and a duplicate request contribute nothing.
 db.exec(`CREATE INDEX IF NOT EXISTS spirit_bottle_days
   ON spirit_paradise_orders(json_extract(receipt,'$.summer.day'),account)
   WHERE json_extract(receipt,'$.summer.kind')='bottles';
  CREATE UNIQUE INDEX IF NOT EXISTS spirit_bottle_prizes
   ON spirit_paradise_orders(account,json_extract(receipt,'$.day'))
   WHERE json_extract(receipt,'$.action')='prize';`);
 // Only the live board needs the social store. The nursery can run on its own.
 let totals;
 const prepareTotals=()=>db.prepare(`WITH scores AS (
    SELECT account,json_extract(receipt,'$.summer.day') AS day,
     SUM(json_extract(receipt,'$.summer.amount')) AS amount,MAX(json_extract(receipt,'$.at')) AS reached
    FROM spirit_paradise_orders
    WHERE json_extract(receipt,'$.summer.kind')='bottles' AND json_extract(receipt,'$.summer.day') IN (?,?)
    GROUP BY day,account
   ), ranked AS (
    SELECT account,day,amount,account=? AS mine,
      ROW_NUMBER() OVER(PARTITION BY day ORDER BY amount DESC,reached,CAST(account AS INTEGER),account) AS place
    FROM scores
   )
   SELECT r.day,r.amount,r.place,r.mine,
    CASE WHEN EXISTS(SELECT 1 FROM social_blocks WHERE actor=? AND target=r.account)
          OR EXISTS(SELECT 1 FROM social_blocks WHERE target=? AND actor=r.account) THEN NULL
         ELSE json_extract(u.profile,'$.name') END AS name
    FROM ranked r JOIN users u ON r.account=u.account
    WHERE r.place<=10 OR r.mine=1 ORDER BY r.day,r.place`);
 const latest=db.prepare(`SELECT receipt FROM spirit_paradise_orders
   WHERE account=? AND json_extract(receipt,'$.action')='prize'
   ORDER BY json_extract(receipt,'$.day') DESC LIMIT 1`);
 function board({p,d,time}){
  totals??=prepareTotals();
  const a=p.account,day=dayAt(time);
  const today={day,rows:[],mine:null},yesterday={day:day-1,rows:[],mine:null};
  for(const s of totals.all(day,day-1,a,a,a)){
   const v=s.day===day?today:yesterday;
   if(s.place<=limit)v.rows.push({place:s.place,amount:s.amount,mine:!!s.mine,name:s.name});
   if(s.mine)v.mine={place:s.place,amount:s.amount};
  }
  const row=latest.get(a),last=row?JSON.parse(row.receipt):null;
  const space=hasEggSpace(p,d);
  const ready=space&&last?.day!==yesterday.day&&!!yesterday.mine&&yesterday.mine.place<=limit;
  const waiting=d.eggs.find(e=>e.id===id&&e.eggId===last?.eggId)??d.eggs.find(e=>e.id===id);
  return {id,today,yesterday,last,ready,space,eggId:waiting?.eggId??null};
 }
 function claim(current,body){
  if(isDeploymentDraining?.())fail('DRAIN','正在维护，请稍后领取。',503);
  const {p,d}=current,{yesterday,last,space}=board(current);
  if(body.day!==yesterday.day)fail('DAY','只能领取北京时间昨天的奖励，请刷新榜单。');
  if(last?.day===body.day)fail('CLAIMED','昨天的奖励已经领过了。');
  if(!yesterday.mine||yesterday.mine.place>limit)fail('PLACE','昨天的精灵达人前十名才能领蛋。');
  if(body.expectedRevision!==p.revision)fail('CHANGED','角色状态有变化，请重新确认。');
  if(!space)fail('SPACE','精灵仓库已满，请先腾出一个位置。');
  const {eggId}=egg(p,d,id,false,'manual');
  return {day:body.day,...yesterday.mine,id,eggId,expectedRevision:p.revision};
 }
 return {board,claim};
}
