// July 2012 guide: five daily entries, advancing on victory, one special
// chest for a regular player and two for an envoy. Route, stats, contents
// and evaluating the trial at victory (rather than collection) are local.
import {ApiError} from './auth.mjs';
import {SPIRIT_BY_ID,spiritStats} from './spirit-catalog.mjs';
import {isTrainingRoom} from './spirit-sanctuary.mjs';
import {grantMedicines} from './spirit-medicines.mjs';

const dayMs=86400000,zone=8*3600000,limit=5;
const counter={wood:'fire',fire:'water',water:'thunder',thunder:'wood'};
const choices=Object.freeze([
  Object.freeze({id:'spring',name:'蓝泉水',count:1}),
  Object.freeze({id:'lemon',name:'柠檬味胶囊',count:1})
]);
const stages=Object.freeze(['seedBaby','dropBaby','numbMonkey','thunderMice','teddyBear'].map((id,index)=>{
  const {name,element}=SPIRIT_BY_ID.get(id);
  return Object.freeze({stage:index+1,id,name,element,weak:counter[element],xp:10+index*2,chest:index===2||index===4});
}));
const fail=(code,message)=>{throw new ApiError(409,'SPIRIT_COURSE_'+code,message);};
const balance=data=>data.compasses??0;

function pending(chest){
  const limit=chest.limit??1,picked=chest.picked??[];
  return {stage:chest.stage,fightId:chest.fightId,limit,remaining:limit-picked.length,
    choices:choices.filter(c=>!picked.includes(c.id))};
}

export function courseView(data,time,trial){
  const day=dayOf(time);
  const book=data.course?.day===day?data.course:{entries:0,cleared:0};
  const {entries,cleared}=book;
  return {day,resetAt:(day+1)*dayMs-zone,limit,entries,cleared,stages,
    compass:{itemId:'16011',count:balance(data)},
    ...(trial&&{trialUntil:trial.expiresAt}),
    ...(data.coursePass&&{chanceId:data.coursePass.id}),
    ...(data.courseChest&&{chest:pending(data.courseChest)}),
    ...(data.courseOpened&&{opened:data.courseOpened})};
}
export function requireCourse(profile,live,site=profile){
  if(!live||!isTrainingRoom(site.scene)||live.scene!==site.scene||profile.scene!==site.scene||
     live.server!==site.server||profile.server!==site.server||live.owner!==profile.account||
     (profile.visitOwner||profile.account)!==profile.account||live.teamId!=null||profile.visitTeamId!=null)
    fail('ROOM','请回原站台自己的精灵小屋或试炼场，等房间连好后再操作。');
  if(live.spiritInteraction)fail('BUSY','请先结束精灵互动。');
}
export function openCourse(profile,data,row,time,body){
  const {day,entries,cleared,chest}=courseView(data,time),gate=stages[cleared];
  if(chest)fail('CHEST','请先选择一个通关宝箱。');
  const extra=entries>=limit;
  if(!gate||extra&&!data.coursePass)fail('DONE','今天的闯关次数已用完，请刷新查看。');
  if(extra ? !isId(body.chanceId)||body.chanceId!==data.coursePass.id : body.chanceId!==undefined)
    fail('CHANGED','额外机会已变化，请核对剩余次数。');
  if(body.day!==day||body.entries!==entries||body.stage!==gate.stage)
    fail('CHANGED','试炼场进度已变化，请刷新后再出战。');
  const stats=spiritStats(gate.id,row.level);
  stats.maxHp=Math.round(stats.maxHp*(.8+.06*cleared));
  stats.attack=Math.round(stats.attack*(.75+.06*cleared));
  if(extra)delete data.coursePass;
  data.course={day,entries:entries+1,cleared};
  return {
    course:{day,stage:gate.stage,entry:entries+1,...(extra&&{chanceId:body.chanceId}),server:profile.server,scene:profile.scene,
      advantage:SPIRIT_BY_ID.get(row.id).element===gate.weak},
    enemy:{id:gate.id,name:gate.name,level:row.level,stats,hp:stats.maxHp,mp:stats.maxMp}
  };
}
export function winCourse(data,f,earn,trial){
  // An ongoing encounter retains the original day's entry through midnight.
  const {course:book}=data,gate=stages[book?.cleared],start=f.course;
  if(f.status!=='won'||!gate||gate.id!==f.enemy.id||gate.stage!==start?.stage||
     start.day!==book.day||start.entry!==book.entries||data.courseChest)
    fail('CHANGED','关卡已变化，请重新读取。');
  if(!Number.isSafeInteger(balance(data))||balance(data)<0||!Number.isSafeInteger(balance(data)+1))
    fail('LIMIT','指南针数量异常，请重新读取。');
  data.compasses=balance(data)+1;
  book.cleared=gate.stage;
  if(gate.chest)data.courseChest={stage:gate.stage,fightId:f.fightId,limit:trial?2:1,picked:[]};
  f.reward={stage:gate.stage,xp:gate.xp,levels:earn(gate.xp),chest:gate.chest,...(gate.chest&&{chestCount:data.courseChest.limit}),
    compass:{itemId:'16011',count:1,total:data.compasses,source:f.fightId}};
}
// The profile keeps only the current chest and latest display. A delayed
// response can still recover its own receipt after the next stage or reset.
export function createCourseChests(db){
  db.exec(`CREATE TABLE IF NOT EXISTS spirit_course_chests(
    account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
    fight_id TEXT NOT NULL,choice TEXT NOT NULL CHECK(choice IN ('spring','lemon')),
    ordinal INTEGER NOT NULL CHECK(ordinal IN (1,2)),detail TEXT NOT NULL CHECK(json_valid(detail)),
    PRIMARY KEY(account,fight_id,choice),UNIQUE(account,fight_id,ordinal)
  ) STRICT;`);
  const prior=db.prepare('SELECT detail FROM spirit_course_chests WHERE account=? AND fight_id=? AND choice=?');
  const save=db.prepare('INSERT INTO spirit_course_chests VALUES(?,?,?,?,?)');
  return function openCourseChest(account,data,{fightId,choice}){
    const item=choices.find(row=>row.id===choice);
    if(!item||typeof fightId!=='string'||!fightId)throw new ApiError(400,'SPIRIT_COURSE_CHOICE','请选择一个宝箱。');
    const row=prior.get(account,fightId,choice);
    if(row)return {opened:JSON.parse(row.detail),replayed:true};
    const old=data.courseOpened;
    if(old?.fightId===fightId&&old.id===choice)return {opened:old,replayed:true};
    const chest=data.courseChest;
    if(!chest||chest.fightId!==fightId)fail('CHANGED','宝箱已变化，请重新读取。');
    const {limit,remaining,choices:available}=pending(chest);
    if(![1,2].includes(limit)||remaining<1||!available.includes(item))
      fail('CHANGED','请重新读取剩余宝箱。');
    grantMedicines(data,[item]);
    const ordinal=limit-remaining+1;
    const opened={stage:chest.stage,fightId,...item,limit,ordinal,remaining:remaining-1};
    save.run(account,fightId,choice,ordinal,JSON.stringify(opened));
    if(remaining>1)chest.picked=[...(chest.picked??[]),choice];
    else delete data.courseChest;
    data.courseOpened=opened;
    return {opened,replayed:false};
  };
}


// 2012-07-27, 7k7k 504449. An extra entry costs 79 after the five
// daily turns. Saving one unused pass across resets is a local rule.
const fee=Object.freeze({currency:'crystals',price:79});
const isId=v=>typeof v==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(v);
const dayOf=t=>Math.floor((t+zone)/dayMs);
function canBuy(data,entries,cleared){
  return entries>=limit&&!!stages[cleared]&&!data.courseChest&&!data.coursePass&&data.fight?.status!=='active';
}

export function createCourseEntries({db,purchaseBoxCrystalItem,getBoxCrystals}){
  db.exec(`CREATE TABLE IF NOT EXISTS spirit_course_entries(
    account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
    request_id TEXT NOT NULL,day INTEGER NOT NULL,entries INTEGER NOT NULL,
    detail TEXT NOT NULL CHECK(json_valid(detail)),PRIMARY KEY(account,request_id),
    UNIQUE(account,day,entries)
  ) STRICT;`);
  const receipt=db.prepare('SELECT detail FROM spirit_course_entries WHERE account=? AND request_id=?');
  const insert=db.prepare('INSERT INTO spirit_course_entries VALUES(?,?,?,?,?)');
  function quote(account,course,data){
    if(!course||!getBoxCrystals||!purchaseBoxCrystalItem)return {};
    if(canBuy(data,course.entries,course.cleared))course.offer=fee;
    if(!course.offer&&!course.chanceId)return {};
    return {boxCrystals:getBoxCrystals(account).boxCrystals};
  }
  function buy(account,data,time,body){
    const {requestId,day,entries,stage,price,currency,walletRevision}=body;
    if(!isId(requestId)||body.confirmed!==true||![day,entries,stage,walletRevision].every(Number.isSafeInteger))
      throw new ApiError(400,'SPIRIT_COURSE_CONFIRM','请先确认要增加一次闯关机会。');
    if(price!==fee.price||currency!==fee.currency)fail('PRICE','闯关价格已变化，请刷新后再确认。');
    const original=receipt.get(account,requestId);
    if(original){
      const purchase=JSON.parse(original.detail);
      if(purchase.day!==day||purchase.entries!==entries||purchase.stage!==stage||purchase.walletRevision!==walletRevision+1)
        fail('CONFLICT','这张收据属于另一次确认，请刷新。');
      return {purchase,replayed:true,boxCrystals:getBoxCrystals(account).boxCrystals};
    }
    const book=courseView(data,time);
    if(!purchaseBoxCrystalItem||!getBoxCrystals||book.day!==day||book.entries!==entries||
       book.cleared+1!==stage||!canBuy(data,entries,book.cleared))
      fail('CHANGED','请先用完现有机会，领完宝箱并核对今天的进度。');
    const before=getBoxCrystals(account).boxCrystals;
    if(before.revision!==walletRevision)fail('WALLET','盒晶余额已更新，请重新确认。');
    const itemId='spirit-course:'+day+':'+entries;
    const result=purchaseBoxCrystalItem(account,{itemId,requestId,...fee},{
      resolveItem:()=>({id:itemId,name:'精灵试炼场额外机会',...fee,purchasable:true}),grantItem:()=>{}
    });
    const r=result.receipt;
    if(result.replayed||r?.itemId!==itemId||!isId(r.id)||r.requestId!==requestId||r.crystalsSpent!==price||
       r.walletRevision!==walletRevision+1||r.balanceBefore!==before.balance||r.balanceAfter!==before.balance-price||
       dayOf(r.createdAt)!==day)fail('CHANGED','购买资料已更新，请重新读取。');
    const purchase={...r,day,entries,stage};
    insert.run(account,requestId,day,entries,JSON.stringify(purchase));
    data.coursePass={id:r.id,createdAt:r.createdAt};
    return {purchase,replayed:false,boxCrystals:result.boxCrystals};
  }
  return {quote,buy};
}
