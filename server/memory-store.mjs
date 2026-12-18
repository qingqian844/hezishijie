import {createHash} from 'node:crypto';
import {ApiError} from './auth.mjs';
import {propUnits} from './magic-catalog.mjs';
import {yardDay} from './home-growth.mjs';

// config.xml: app_2022/2023, 10122, 12137, 50008. The route, memory
// sequence, earning threshold and free trial are local play rules.
const stops=['1','square','coffee','7','6'];
const cap='10122',card='12137',loan='memory-loan-v1',price=3000;
const fail=(code,msg,status=409)=>{throw new ApiError(status,'MEMORY_'+code,msg);};
const key=(...v)=>createHash('sha256').update(JSON.stringify(v)).digest('hex').slice(0,32);
const isCard=r=>Array.isArray(r)&&String(r[1])===card&&propUnits(r)>0;
export function memoryCards(p){
  return p.inventory.items.reduce((n,r)=>isCard(r)?n+propUnits(r):n,0);
}
export function spendMemoryCard(p){
  const items=p.inventory.items,at=items.findIndex(isCard);
  if(at<0)fail('CARD','请先收集记忆小太阳，领取一张勋章兑换卡。');
  const units=propUnits(items[at]);
  if(units===1)items.splice(at,1);else items[at][3]=units-1;
}
function awardCard(p){
  if(memoryCards(p)>0||Array.isArray(p.inventory.medals)&&p.inventory.medals.some(r=>String(Array.isArray(r)?r[0]:r)==='50008'))return false;
  if(p.inventory.items.length>=500)fail('FULL','道具背包已满，整理后可以再来捕捉最后一颗。');
  p.inventory.items.push(['勋章兑换卡',card,3]);return true;
}
function command(body){
  const {action,ticket,requestId,order}=body||{};
  const catching=action==='catch';
  if(!body||Array.isArray(body)||Object.keys(body).length!==(catching?4:3)||
    !['borrow','buy','equip','catch'].includes(action)||
    typeof ticket!=='string'||!/^[0-9a-f]{32}$/.test(ticket)||
    typeof requestId!=='string'||!/^[-_a-zA-Z0-9]{12,80}$/.test(requestId)||
    catching&&(!Array.isArray(order)||order.length<3||order.length>5||
      !order.every(i=>Number.isInteger(i)&&i>=0&&i<stops.length)||new Set(order).size!==order.length))
    fail('FIELDS','请按捕捉记忆的提示操作。',400);
  return {action,ticket,requestId,...(catching?{order}:{})};
}
function sequence(day,account,scene){
  if(!stops.includes(scene))return null;
  const s=key('sun',account,day,scene),pool=stops.map((_,i)=>i),order=[];
  const n=3+Math.floor(stops.indexOf(scene)/2);
  for(let i=0;i<n;i++)order.push(pool.splice(parseInt(s.slice(2*i,2*i+2),16)%pool.length,1)[0]);
  return order;
}

export function createMemoryStore({db,one,run,requireProfile,persist,transaction,now,getLiveActor}){
  // At most five rows plus a recent receipt per account. Changing platform
  // doesn't reset a location; it only affects where today's score appears.
  db.exec(`CREATE TABLE IF NOT EXISTS memory_stops(
    account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
    scene TEXT NOT NULL, server INTEGER NOT NULL, day INTEGER NOT NULL, updated INTEGER NOT NULL,
    PRIMARY KEY(account,scene)
  ) STRICT;
  CREATE INDEX IF NOT EXISTS memory_board ON memory_stops(server,day,account);
  CREATE TABLE IF NOT EXISTS memory_log(
    account TEXT PRIMARY KEY REFERENCES users(account) ON DELETE CASCADE,
    serial INTEGER NOT NULL, receipt TEXT NOT NULL CHECK(json_valid(receipt))
  ) STRICT;`);
  const scores=db.prepare(`SELECT s.account,json_extract(u.profile,'$.name') AS name,count(*) AS score
    FROM memory_stops s JOIN users u ON u.account=s.account
    WHERE s.server=? AND s.day=?
      AND NOT EXISTS(SELECT 1 FROM social_blocks b WHERE b.actor=? AND b.target=s.account)
      AND NOT EXISTS(SELECT 1 FROM social_blocks b WHERE b.target=? AND b.actor=s.account)
    GROUP BY s.account ORDER BY score DESC,MAX(s.updated),s.account LIMIT 10`);
  const records=db.prepare('SELECT scene,day FROM memory_stops WHERE account=?');
  const saved=account=>one('SELECT * FROM memory_log WHERE account=?',account)||{serial:0};
  function current(account,ctx){
    const p=requireProfile(account),live=ctx?.sessionId&&getLiveActor(account,{sessionId:ctx.sessionId});
    if(!live||live.scene!==p.scene||live.server!==p.server||(live.owner||'')!==(p.visitOwner||'')||
      (live.teamId??null)!==(p.visitTeamId??null))fail('SCENE','请等场景同步后再来捕捉记忆。');
    return p;
  }
  function read(p,day,serial){
    const {account,server,scene}=p;
    const row=p.inventory.caps.find(r=>String(r[0])===cap);
    const gear=!row?'none':row[0]===cap&&row[4]===loan?'loan':'owned',expires=gear==='loan'?row[3]:null;
    const worn=!!row&&p.outfit.hat===cap;
    const found=records.all(account);
    const visited=stops.filter(id=>found.some(r=>r.scene===id));
    const today=visited.filter(id=>found.some(r=>r.scene===id&&r.day===day));
    const cards=memoryCards(p),awarded=visited.length===stops.length;
    const ticket=key('memory',account,server,scene,p.visitOwner||'',p.visitTeamId??null,
      serial,day,gear,expires,p.outfit.hat,p.coins,cards,visited,today);
    const order=worn&&!today.includes(scene)?sequence(day,account,scene):null;
    return {account,server,scene,ticket,gear,expires,worn,price,visited,today,cards,awarded,order};
  }
  function reply(profile,sun,day,extra={}){
    const {server,account}=profile;
    sun.ranks=scores.all(server,day,account,account).map(r=>({mine:r.account===account,name:r.name,score:r.score}));
    return {profile,sun,...extra};
  }
  function getMemory(account,ctx){
    const p=current(account,ctx),day=yardDay(now());
    return reply(p,read(p,day,saved(account).serial),day);
  }
  function dress(p,sun,action,time){
    const {caps}=p.inventory;
    if(sun.gear==='owned'&&caps.some(r=>String(r[0])===cap&&r[0]!==cap)){
      // Canonicalize this old numeric id on wear so unequip/re-equip also works.
      caps.find(r=>String(r[0])===cap)[0]=cap;
    }
    if(action==='equip'){
      if(sun.gear==='none'||sun.worn)fail('GEAR','请先取得记忆收集器或检查佩戴状态。');
    }else{
      if(sun.gear==='owned'||action==='borrow'&&sun.gear==='loan')fail('GEAR','背包里已经有记忆收集器。');
      if(action==='buy'&&p.coins<price)fail('MONEY','购买需要 3000 盒币。也可以选择免费借戴。');
      if(sun.gear==='loan')caps.splice(caps.findIndex(r=>r[0]===cap&&r[4]===loan),1);
      if(caps.length>=10000)fail('FULL','请整理盒帽栏再来。');
      const buy=action==='buy';
      if(buy)p.coins-=price;
      caps.push([cap,'记忆收集器',0,buy?'Infinity':time+1800000,buy?'memory-v1':loan]);
    }
    p.outfit={...p.outfit,hat:cap};
    if(Object.hasOwn(p,'hat'))p.hat=cap;
    return true;
  }
  function capture(p,sun,order,time,day){
    if(!stops.includes(p.scene))fail('ROUTE','请先前往有记忆小太阳的地方。');
    if(!sun.worn)fail('HAT','要先戴上记忆收集器。');
    if(sun.today.includes(p.scene))fail('DUP','今天已经收集过这里的记忆了。');
    if(!sun.order||sun.order.join()!==order.join())fail('ORDER','记忆顺序不对，重新看看这组画面吧！');
    run(`INSERT INTO memory_stops VALUES(?,?,?,?,?)
      ON CONFLICT(account,scene) DO UPDATE SET server=excluded.server,day=excluded.day,updated=excluded.updated`,
      p.account,p.scene,p.server,day,time);
    return sun.visited.length===stops.length-1&&!sun.visited.includes(p.scene)&&awardCard(p);
  }
  function memoryAction(account,body,ctx){
    const input=command(body),{action,requestId,ticket}=input;
    return transaction(()=>{
      const p=current(account,ctx),state=saved(account),time=now(),day=yardDay(time);
      const before=read(p,day,state.serial),last=state.receipt&&JSON.parse(state.receipt);
      if(last?.requestId===requestId){
        if(last.ticket!==ticket||last.action!==action||last.order?.join()!==input.order?.join()||last.after!==before.ticket)
          fail('CONFLICT','这张收据或背包已经变化，刷新后查看。');
        return reply(p,before,day,{receipt:last,replayed:true});
      }
      if(before.ticket!==ticket)fail('STALE','场景、盒帽、余额或日期有变化，请刷新。');
      const changed=action==='catch'?capture(p,before,input.order,time,day):dress(p,before,action,time);
      if(changed)persist(p);
      const next=read(p,day,state.serial+1),receipt={...input,after:next.ticket,changed};
      run(`INSERT INTO memory_log VALUES(?,?,?) ON CONFLICT(account) DO UPDATE SET
        serial=excluded.serial,receipt=excluded.receipt`,account,state.serial+1,JSON.stringify(receipt));
      return reply(p,next,day,{receipt,replayed:false});
    });
  }
  return {getMemory,memoryAction};
}
