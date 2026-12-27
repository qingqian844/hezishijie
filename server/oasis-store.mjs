/* config.xml: game_801, app_802, 10024, 12045–12051. The original SWFs
 * are absent. Timing, targets and reward counts are local play rules. */
import {randomInt,randomUUID} from 'node:crypto';
import {receiveMaterial} from './island-inventory.mjs';
import {createOasisFinds} from './oasis-finds.mjs';
import {ApiError} from './auth.mjs';

const rejects=(status,code,message)=>{throw new ApiError(status,code,message);};
const validKey=id=>typeof id==='string'&&/^[a-zA-Z0-9_-]{12,80}$/.test(id);
const wearing=p=>['guard','10024'].includes(p.outfit?.hat)&&p.inventory.caps.some(row=>String(row?.[0])===p.outfit.hat);
const loot=['可乐铝罐','蹦羊骷髅','长征水壶','沙车飞轮','补丁彩袜','仙人刺球','沙蜥尸骸']
  .map((name,i)=>({id:String(12045+i),name,price:12}));
// Only IDs whose description explicitly names this trader. Never sweep up
// equipment, stacked props, a listed object, or a different bag (e.g. gems).
export const OASIS_PRICES=Object.freeze([...loot,
  ['16025','油桶',10],['12015','蔬菜年货',5],['12016','水果年货',5],['12017','坚果年货',5],
  ['12018','海鲜年货',5],['12019','点心年货',5],['12118','粉色幸运蛋',5],['12119','绿色健康蛋',5],
  ['12120','红色智慧蛋',5],['12121','密语魔法球',10],['12122','塔门钥匙',10],['12126','回天石',100],
  ['12138','孔雀石',50],['12810','勇士的泪珠',500],['12141','藏宝碎片',300],['12142','魔幻咒语球',500],
  ['12149','水晶',200],['12150','金色钥匙',500],['12151','日光石',200],['12152','月光石',200]
].map(item=>Object.freeze(Array.isArray(item)?{id:item[0],name:item[1],price:item[2]}:item)));
const byId=new Map(OASIS_PRICES.map(item=>[item.id,item]));
export const OASIS_RULES=Object.freeze({version:'local-oasis-v1',cells:6,hits:9,misses:3,delayMs:1050,durationMs:45000,prizes:3,maxSale:100});
const R=OASIS_RULES;
const ordinary=row=>Array.isArray(row)&&(row.length===2||row.length===3&&row[2]===3)&&
  (typeof row[1]==='string'||Number.isSafeInteger(row[1]))&&byId.has(String(row[1]))?String(row[1]):null;

function stock(p){
  const counts=new Map();
  for(const row of p.inventory.items){const id=ordinary(row);if(id)counts.set(id,(counts.get(id)||0)+1);}
  return OASIS_PRICES.map(item=>({...item,count:counts.get(item.id)||0}));
}
function saleInput(items){
  if(!Array.isArray(items)||!items.length||items.length>byId.size)rejects(400,'OASIS_SALE','请选择要出售的旧货。');
  const picked=new Map();let count=0,coins=0;
  for(const row of items){
    const item=byId.get(row?.id);
    if(!item||picked.has(row.id)||Object.keys(row).length!==2||!Number.isSafeInteger(row.count)||row.count<1)
      rejects(400,'OASIS_SALE','旧货种类或件数不对。');
    count+=row.count;if(count>R.maxSale)rejects(400,'OASIS_SALE','每次最多出售 '+R.maxSale+' 件。');
    coins+=item.price*row.count;picked.set(row.id,row.count);
  }
  return {picked,coins,count,selection:JSON.stringify([...picked].sort(([a],[b])=>a.localeCompare(b)))};
}
// 「拯救恐龙岛」17–19 时；「巧借东风」仍从 18 时开始。均以北京时间开局为准。
const stoneLimit=3;
// 数值、题数、练习和键盘是本地规则，六坑挑战和旧货掉落仍走原通道。
const WIND={monster:5,player:3,duration:180000};
function windWindow(time){
  const hour=3600000,day=24*hour;
  const starts=Math.floor((time+8*hour)/day)*day+9*hour;
  const open=time>=starts&&time<starts+2*hour;
  return {open,saga:open&&time>=starts+hour,next:time<starts?starts:starts+day};
}
function question(){
  const a=randomInt(3,36),b=randomInt(1,17);
  switch(randomInt(4)){
    case 0:return [a,'+',b,a+b];
    case 1:return [a+b,'−',b,a];
    case 2:{const x=randomInt(2,10),y=randomInt(2,10);return [x,'×',y,x*y];}
    default:{const x=randomInt(2,10),y=randomInt(2,10);return [x*y,'÷',y,x];}
  }
}
export function createOasisStore({sagaRound,db,one,run,now,transaction,requireProfile,persist,getLiveActor,isDeploymentDraining}){
  db.exec(`
    CREATE TABLE IF NOT EXISTS oasis_rounds(
      account TEXT PRIMARY KEY REFERENCES users(account) ON DELETE CASCADE,
      server INTEGER NOT NULL, round_id TEXT NOT NULL, starts_at INTEGER NOT NULL, next_at INTEGER NOT NULL,
      target INTEGER NOT NULL, hits INTEGER NOT NULL, misses INTEGER NOT NULL,
      result TEXT, last_input TEXT
    ) STRICT;
    CREATE TABLE IF NOT EXISTS oasis_wind(
      account TEXT PRIMARY KEY REFERENCES users(account) ON DELETE CASCADE,
      server INTEGER NOT NULL, round_id TEXT NOT NULL,request_id TEXT NOT NULL, ends_at INTEGER NOT NULL,
      counts INTEGER NOT NULL, hits INTEGER NOT NULL, misses INTEGER NOT NULL,
      quiz TEXT NOT NULL, last_input TEXT, correct INTEGER, result TEXT
    ) STRICT;
    CREATE TABLE IF NOT EXISTS oasis_wind_stones(
      account TEXT PRIMARY KEY REFERENCES users(account) ON DELETE CASCADE,
      day INTEGER NOT NULL, received INTEGER NOT NULL
    ) STRICT;
    CREATE TABLE IF NOT EXISTS oasis_sales(
      account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
      request_id TEXT NOT NULL, selection TEXT NOT NULL, coins INTEGER NOT NULL, sold_at INTEGER NOT NULL,
      PRIMARY KEY(account,request_id)
    ) STRICT;
  `);
  // 旧局缺少独立的正式时段标志，不根据提交时间补发。
  if(!db.prepare('PRAGMA table_info(oasis_wind)').all().some(c=>c.name==='stone_day'))
    db.exec('ALTER TABLE oasis_wind ADD COLUMN stone_day INTEGER');
  const stoneDay=time=>Math.floor((time+28800000)/86400000);
  const stockLeft=(account,day)=>stoneLimit-(one(
    'SELECT received FROM oasis_wind_stones WHERE account=? AND day=?',account,day)?.received||0);
  function here(account,context,scene){
    const p=requireProfile(account);
    const live=context?.sessionId&&getLiveActor(account,{sessionId:context.sessionId});
    if(!live||p.visitOwner||p.visitTeamId||!['oasis','volcano'].includes(p.scene)||live.scene!==p.scene||p.server!==live.server||scene&&scene!==p.scene)
      rejects(409,'OASIS_SCENE',scene==='volcano'?'请到火焰山找七大大。':'请在对应场景连接成功后再试。');
    return p;
  }
  const roundOf=account=>one('SELECT * FROM oasis_rounds WHERE account=?',account);
  const windOf=a=>one('SELECT * FROM oasis_wind WHERE account=?',a);
  function windReport(p,time){
    const row=windOf(p.account),period=windWindow(time);
    let round=null;
    if(row?.server===p.server){
      const result=row.result?JSON.parse(row.result):time>=row.ends_at?{reason:'expired'}:null;
      const [a,op,b]=JSON.parse(row.quiz);
      round={id:row.round_id,endsAt:row.ends_at,step:row.hits+row.misses,counts:!!row.counts,
        official:row.stone_day!==null,player:WIND.player-row.misses,monster:WIND.monster-row.hits,correct:row.correct===null?null:!!row.correct,
        expression:result?null:a+' '+op+' '+b,result};
    }
    return {...period,...WIND,stoneLimit,stoneLeft:stockLeft(p.account,stoneDay(time)),round};
  }
  function wind(p,body,time){
    if(!wearing(p))rejects(409,'OASIS_GUARD','请先戴上绿色小卫士。');
    const row=windOf(p.account),active=row&&!row.result&&row.ends_at>time;
    if(body.action==='startWind'){
      if(row?.request_id===body.requestId||active)return {...report(p,time),replayed:true};
      if(isDeploymentDraining())rejects(503,'DEPLOYMENT_DRAIN','更新中，请稍后挑战。');
      const id=randomUUID(),period=windWindow(time);
      const counts=period.saga&&sagaRound?.(p.account,'wind',p.server,p.scene,id);
      const ends=Math.min(time+WIND.duration,period.next);
      run('INSERT OR REPLACE INTO oasis_wind VALUES(?,?,?,?,?,?,0,0,?,NULL,NULL,NULL,?)',
        p.account,p.server,id,body.requestId,ends,Number(!!counts),JSON.stringify(question()),period.open?stoneDay(time):null);
      return report(p,time);
    }
    if(!row||row.round_id!==body.roundId||p.server!==row.server)
      rejects(409,'OASIS_WIND','风沙已变，请重新查看本局。');
    const input=JSON.stringify([body.step,body.answer]);
    if(!active||row.last_input===input)return {...report(p,time),replayed:true};
    if(body.step!==row.hits+row.misses)rejects(409,'OASIS_STEP','题目已变，请重新查看。');
    if(body.action==='leaveWind'){
      run('DELETE FROM oasis_wind WHERE account=?',p.account);
      return report(p,time);
    }
    const correct=body.answer===JSON.parse(row.quiz)[3];
    const hits=row.hits+Number(correct),misses=row.misses+Number(!correct);
    const reason=hits===WIND.monster?'won':misses===WIND.player?'lost':'';
    const credited=!!(reason&&row.counts&&sagaRound?.(p.account,'wind',p.server,p.scene,row.round_id,true));
    const result={reason,credited};
    if(reason==='won'&&row.stone_day!==null){
      const left=stockLeft(p.account,row.stone_day);
      if(left<=0)result.stone='limit';
      else if(!receiveMaterial(p,'12126'))result.stone='full';
      else{
        run('INSERT OR REPLACE INTO oasis_wind_stones VALUES(?,?,?)',p.account,row.stone_day,stoneLimit-left+1);
        result.stone='received';persist(p);
      }
    }
    run('UPDATE oasis_wind SET hits=?,misses=?,quiz=?,last_input=?,correct=?,result=? WHERE account=?',
      hits,misses,JSON.stringify(question()),input,Number(correct),reason?JSON.stringify(result):null,p.account);
    return report(p,time);
  }
  function report(p,time,row=roundOf(p.account)){
    let round=null;
    if(p.scene==='oasis'&&row?.server===p.server){
      const endsAt=row.starts_at+R.durationMs;
      const result=row.result?JSON.parse(row.result):time>=endsAt?{reason:'expired'}:null;
      round={id:row.round_id,hits:row.hits,misses:row.misses,step:row.hits+row.misses,
        readyAt:row.next_at,endsAt,cell:result?null:row.target,result};
    }
    return {profile:p,now:time,rules:R,round,wearing:wearing(p),wind:p.scene==='oasis'?windReport(p,time):undefined,stock:p.scene==='volcano'?stock(p):undefined};
  }
  function sell(p,body,time){
    const {picked,count,coins,selection}=saleInput(body.items);
    const old=one('SELECT selection,coins FROM oasis_sales WHERE account=? AND request_id=?',p.account,body.requestId);
    if(old){
      if(old.selection!==selection)rejects(409,'OASIS_REUSED','这张回收单已用于另一笔交易。');
      return {...report(p,time),sale:{coins:old.coins,count},replayed:true};
    }
    p.inventory.items=p.inventory.items.filter(row=>{
      const id=ordinary(row),left=picked.get(id);
      if(!left)return true;
      if(left===1)picked.delete(id);else picked.set(id,left-1);
      return false;
    });
    if(picked.size)rejects(409,'OASIS_STOCK','背包里的旧货数量变了，请重新挑选。');
    p.coins+=coins;
    run('INSERT INTO oasis_sales VALUES(?,?,?,?,?)',p.account,body.requestId,selection,coins,time);
    persist(p);
    return {...report(p,time),sale:{coins,count}};
  }
  function fight(p,body,time){
    let row=roundOf(p.account);
    if(!wearing(p))rejects(409,'OASIS_GUARD','请先戴上绿色小卫士。');
    if(body.action==='start'){
      if(row?.round_id===body.requestId||row&&!row.result&&row.starts_at+R.durationMs>time)
        return {...report(p,time,row),replayed:true};
      if(isDeploymentDraining())rejects(503,'DEPLOYMENT_DRAIN','更新中，请稍后挑战。');
      run('INSERT OR REPLACE INTO oasis_rounds VALUES(?,?,?,?,?,?,0,0,NULL,NULL)',
        p.account,p.server,body.requestId,time,time+R.delayMs,randomInt(R.cells));
      return report(p,time);
    }
    if(!row||row.round_id!==body.roundId||p.server!==row.server)
      rejects(409,'OASIS_ROUND','已换到另一局，请重新进入绿洲。');
    const input=JSON.stringify([body.step,body.cell]);
    if(input===row.last_input||row.result||time>=row.starts_at+R.durationMs)
      return {...report(p,time,row),replayed:true};
    if(body.step!==row.hits+row.misses||time<row.next_at)
      rejects(409,'OASIS_STEP','风沙正在变化，请等下一阵风。');
    const hit=body.cell===row.target;
    const hits=row.hits+Number(hit),misses=row.misses+Number(!hit);
    let result=null;
    if(hits===R.hits){
      if(p.inventory.items.length+R.prizes>10000)rejects(409,'OASIS_FULL','请先给背包留出三个空位。');
      const choices=[...loot],awards=[];
      for(let i=0;i<R.prizes;i++){
        const item=choices.splice(randomInt(choices.length),1)[0];
        awards.push(item);p.inventory.items.push([item.name,item.id,3]);
      }
      result={reason:'won',awards};
    }else if(misses>=R.misses)result={reason:'missed'};
    const next=(row.target+1+randomInt(R.cells-1))%R.cells;
    run('UPDATE oasis_rounds SET hits=?,misses=?,next_at=?,target=?,result=?,last_input=? WHERE account=?',
      hits,misses,time+R.delayMs,next,result?JSON.stringify(result):null,input,p.account);
    if(result?.awards)persist(p);
    return report(p,time);
  }
  function oasisAction(account,body,context){
    const fields={
      startWind:['action','requestId'],windAnswer:['action','roundId','step','answer'],leaveWind:['action','roundId','step'],
      start:['action','requestId'],hit:['action','roundId','step','cell'],sell:['action','requestId','items']
    };
    const step=(key,max)=>validKey(key.roundId)&&Number.isSafeInteger(key.step)&&key.step>=0&&key.step<max;
    if(typeof body?.action!=='string'||!Object.hasOwn(fields,body.action)||Array.isArray(body)||
      Object.keys(body).length!==fields[body.action].length||Object.keys(body).some(key=>!fields[body.action].includes(key))||
      (body.action==='windAnswer'&&(!Number.isSafeInteger(body.answer)||body.answer<0||body.answer>999))||
      (['windAnswer','leaveWind'].includes(body.action)&&!step(body,WIND.monster+WIND.player-1))||
      (body.action==='hit'&&(!step(body,R.hits+R.misses)||!Number.isInteger(body.cell)||body.cell<0||body.cell>=R.cells))||
      (['start','startWind','sell'].includes(body.action)&&!validKey(body.requestId)))
      rejects(400,'OASIS_ACTION','请选择有效的绿洲或旧货操作。');
    return transaction(()=>{
      const sale=body.action==='sell',p=here(account,context,sale?'volcano':'oasis'),time=now();
      if(['startWind','windAnswer','leaveWind'].includes(body.action))return wind(p,body,time);
      return sale?sell(p,body,time):fight(p,body,time);
    });
  }
  // Leaving or taking off the costume invalidates progress, even if the
  // actor returns before the next tap. Walking inside the room is harmless.
  function onOasisScopeChanged(p,before){
    if(before?.scene==='oasis'&&(p.scene!=='oasis'||p.server!==before.server||!wearing(p)&&wearing(before))){
      run('DELETE FROM oasis_rounds WHERE account=?',p.account);
      run('DELETE FROM oasis_wind WHERE account=?',p.account);
    }
  }
  const finds=createOasisFinds({db,transaction,now,requireProfile,persist,getLiveActor,isDeploymentDraining,loot,ordinary});
  return {...finds,oasisAction,getOasis:(a,c)=>report(here(a,c),now()),onOasisScopeChanged};
}
