import {createHash} from 'node:crypto';
import {ApiError} from './auth.mjs';
import {LIFE_RULES} from './life-catalog.mjs';
import {BOX_RECORD_PRIZE as cup} from './box-record-prize.mjs';

// 2012-06-15 盒子吉尼斯。关序和目标来自攻略，时限、局次和重复处理按本机规则。
// 关卡进度只由原业务的成功事务更新。接任务前开始的局和上次离场前的局不补记。
const goals={jump:1000,zuma:2500,sweep:100,duel:3,pollen:200};
const openThrough=5;
const id=v=>typeof v==='string'&&/^[-a-zA-Z0-9_]{12,80}$/.test(v);
const digest=(...args)=>createHash('sha256').update(JSON.stringify(args)).digest('hex').slice(0,32);
function fail(code,message,status=409){throw new ApiError(status,'RECORD_'+code,message);}
function checked(write){
  if(write.changes!==1)fail('WRITE','本次挑战记录没有保存，请重新查看。');
}
function stage(row){
  if(!row)return 0;
  const goal=Object.keys(goals).findIndex(k=>row[k]<goals[k]);
  return goal<0?6:goal+1;
}
function entry(row){
  return {account:row.account,action:row.action,requestId:row.request_id,scene:'2',
    server:row.station,version:row.version,at:row.at,...(row.action==='claim'?{itemId:cup.id}:{})};
}
export function validateZumaRun(game,v){
  if(game!=='zuma'||!v||typeof v!=='object'||Array.isArray(v)||Object.keys(v).length!==3||!id(v.runId)||
    !Number.isSafeInteger(v.level)||v.level<1||v.level>10000||typeof v.won!=='boolean')
    throw new ApiError(400,'UNKNOWN_FIELD','请从金字塔的当前一关正常结算。');
}

export function createBoxRecord({db,transaction,persist,requireProfile,now,getLiveActor,isDeploymentDraining}){
  db.exec(`CREATE TABLE IF NOT EXISTS box_records(
    account TEXT PRIMARY KEY REFERENCES users(account) ON DELETE CASCADE,
    version INTEGER NOT NULL DEFAULT 1 CHECK(version>=1),
    jump INTEGER NOT NULL DEFAULT 0 CHECK(jump BETWEEN 0 AND 1200),
    zuma INTEGER NOT NULL DEFAULT 0 CHECK(zuma>=0),
    sweep INTEGER NOT NULL DEFAULT 0 CHECK(sweep BETWEEN 0 AND 100),
    duel INTEGER NOT NULL DEFAULT 0 CHECK(duel BETWEEN 0 AND 3),
    pollen INTEGER NOT NULL DEFAULT 0 CHECK(pollen BETWEEN 0 AND 200),
    series TEXT CHECK(series IS NULL OR json_valid(series))) STRICT;
    CREATE TABLE IF NOT EXISTS box_record_steps(
    account TEXT NOT NULL REFERENCES box_records(account) ON DELETE CASCADE,
    request_id TEXT NOT NULL,action TEXT NOT NULL CHECK(action IN ('enroll','claim')),
    ticket TEXT NOT NULL,station INTEGER NOT NULL,version INTEGER NOT NULL,at INTEGER NOT NULL,
    PRIMARY KEY(account,action),UNIQUE(account,request_id)) STRICT;
    CREATE TABLE IF NOT EXISTS box_record_rounds(
    account TEXT PRIMARY KEY REFERENCES box_records(account) ON DELETE CASCADE,
    kind TEXT NOT NULL CHECK(kind IN ('jump','zuma')),round TEXT,
    station INTEGER NOT NULL,session_hash TEXT NOT NULL REFERENCES sessions(token_hash) ON DELETE CASCADE,
    chain TEXT,CHECK(round IS NOT NULL OR (kind='zuma' AND chain IS NOT NULL))) STRICT`);
  const read=db.prepare('SELECT * FROM box_records WHERE account=?');
  const history=db.prepare('SELECT * FROM box_record_steps WHERE account=? ORDER BY version');
  const find=db.prepare('SELECT * FROM box_record_steps WHERE account=? AND request_id=?');
  const enroll=db.prepare('INSERT INTO box_records(account) VALUES(?)');
  const saveStep=db.prepare(`INSERT INTO box_record_steps(account,request_id,action,ticket,station,version,at)
    VALUES(?,?,?,?,?,?,?)`);
  const setJump=db.prepare('UPDATE box_records SET version=version+1,jump=? WHERE account=?');
  const setZuma=db.prepare('UPDATE box_records SET version=version+1,zuma=max(zuma,?),series=? WHERE account=?');
  const remove=db.prepare('DELETE FROM box_record_rounds WHERE account=? RETURNING *');
  const hold=db.prepare(`INSERT INTO box_record_rounds(account,kind,round,station,session_hash,chain)
    VALUES(?,?,?,?,?,?)`);
  function view(account,ctx){
    const p=requireProfile(account),{scene,server}=p,row=read.get(account),version=row?.version??0;
    const progress=Object.fromEntries(Object.keys(goals).map(k=>[k,row?.[k]??0]));
    const items=p.inventory.furniture;
    const prize={itemId:cup.id,name:cup.name,held:items.some(row=>row?.[0]===cup.id),
      full:items.length>=LIFE_RULES.maxFurniture};
    const log=history.all(account).map(entry),step=log.some(r=>r.action==='claim')?7:stage(row);
    const ticket=digest('box-record',account,ctx?.sessionId,scene,server,version,prize.held,prize.full);
    return {serverTime:now(),record:{account,scene,server,version,ticket,openThrough,step,prize,
      goals:{...goals},progress,series:row?.series?JSON.parse(row.series):null,history:log}};
  }
  function present(p,ctx,scene){
    const sessionId=ctx?.sessionId,live=sessionId&&getLiveActor(p.account,{sessionId});
    return live&&live.server===p.server&&p.scene===scene&&live.scene===scene&&!live.owner&&!live.teamId&&
      !p.visitOwner&&!p.visitTeamId&&(live.account==null||live.account===p.account)&&
      (live.sessionId==null||live.sessionId===sessionId);
  }
  function boxRecordAction(account,body,ctx){
    const {action,requestId,ticket,confirmed}=body||{},check=action==='check';
    if(!body||Array.isArray(body)||Object.keys(body).length!==(check?2:4)||!id(requestId)||
      !check&&(!['enroll','claim'].includes(action)||confirmed!==true||typeof ticket!=='string'||!/^[a-f0-9]{32}$/.test(ticket)))
      fail('FIELDS','请先和乐翻翻核对挑战内容，不能填写分数或次数。',400);
    return transaction(()=>{
      const old=find.get(account,requestId),packet=view(account,ctx),{record,serverTime}=packet;
      if(old){
        if(!check&&(old.ticket!==ticket||old.action!==action))fail('CONFLICT','这张回单已用于其他操作。');
        return {...packet,replayed:true,receipt:entry(old),...(old.action==='claim'?{profile:requireProfile(account)}:{})};
      }
      if(check)fail('MISSING','尚未查到这张乐翻翻回单。',404);
      if(isDeploymentDraining?.())fail('PAUSE','更新中，请稍后再来。',503);
      if(!present(requireProfile(account),ctx,'2'))fail('ROOM','请到 BOX 乐园找乐翻翻。');
      if(ticket!==record.ticket)fail('STALE','挑战或站台已改变，请重新查看。');
      const claim=action==='claim',profile=requireProfile(account);
      if(claim){
        if(record.step===7||record.prize.held)fail('OWNED','你的纪念奖杯已经入库，不再重复领取。');
        if(record.step!==6)fail('GOAL','请先按顺序完成乐翻翻的五关挑战。');
        if(record.prize.full)fail('FULL','家具仓库已满，整理后再来领奖，成绩保留。');
        checked(award.run(account));
        profile.inventory.furniture.push([cup.id,cup.name,0,'Infinity']);
        persist(profile);
      }else{
        if(record.step!==0)fail('STARTED','你已经开始挑战啦。');
        checked(enroll.run(account));
      }
      checked(saveStep.run(account,requestId,action,ticket,record.server,record.version+1,serverTime));
      const next=view(account,ctx),saved=find.get(account,requestId);
      if(!saved||next.record.version!==record.version+1||claim&&(!next.record.prize.held||
        next.record.step!==7||JSON.stringify(requireProfile(account).inventory.furniture)!==JSON.stringify(profile.inventory.furniture)))
        fail('WRITE','挑战记录与家具没有一起保存，请重读任务卡。');
      return {...next,replayed:false,receipt:entry(saved),...(claim?{profile:requireProfile(account)}:{})};
    });
  }
  function jump({account,action,roundId,server,result},ctx){
    const row=read.get(account);
    if(stage(row)!==1)return;
    const pending=remove.get(account);
    if(action==='start')checked(hold.run(account,'jump',roundId,server,ctx.sessionId,null));
    else if(action==='finish'&&pending?.kind==='jump'&&pending.round===roundId&&pending.station===server&&
      pending.session_hash===ctx.sessionId&&result.score>row.jump)checked(setJump.run(result.score,account));
  }
  function mark(p,round,ctx){
    const {account,server}=p;
    if(stage(read.get(account))!==2)return;
    const previous=remove.get(account);
    if(!present(p,ctx,'pyramid'))return;
    const chain=previous?.kind==='zuma'&&previous.round===null&&previous.station===server&&
      previous.session_hash===ctx.sessionId?previous.chain:null;
    checked(hold.run(account,'zuma',round,server,ctx.sessionId,chain));
  }
  function settle(p,round,score,time,ctx){
    const {account,server}=p,pending=remove.get(account);
    if(pending?.kind!=='zuma'||pending.round!==round||pending.station!==server||
      pending.session_hash!==ctx?.sessionId||!present(p,ctx,'pyramid'))return;
    const row=read.get(account);
    if(stage(row)!==2)return;
    // 旧入口仍按单张有效票记分。连续挑战只累加原引擎已入账的本关分。
    // 首关重新开始会放弃上一条连关资格，不能把浏览器本地最佳当作当前成绩。
    const {level=1,won=false,runId=null}=ctx.zumaRun||{};
    if(ctx.zumaRun&&(score%10!==0||won&&score<(30+6*level)*10+100*level))return;
    const prior=row.series&&JSON.parse(row.series);
    if(level>1&&(pending.chain!==runId||!prior?.won||prior.level+1!==level))return;
    const sum=(level===1?0:prior.sum)+score;
    checked(setZuma.run(sum,JSON.stringify({level,score,sum,won,at:time}),account));
    if(won&&sum<goals.zuma)checked(hold.run(account,'zuma',null,server,ctx.sessionId,runId));
  }
  // 现有院子先核对好友、现场、归属、北京日期和三秒时长。只认本关新领的扫帚。
  // 同院当日互斥仍由 yard_swept 保证，自己的院子和接任务前的票均不计。
  db.exec(`CREATE TABLE IF NOT EXISTS box_record_brooms(
    account TEXT PRIMARY KEY REFERENCES box_records(account) ON DELETE CASCADE,
    ticket TEXT NOT NULL) STRICT`);
  const newBroom=db.prepare('INSERT OR REPLACE INTO box_record_brooms(account,ticket) VALUES(?,?)');
  const useBroom=db.prepare('DELETE FROM box_record_brooms WHERE account=? AND ticket=?');
  const addSweep=db.prepare('UPDATE box_records SET version=version+1,sweep=sweep+1 WHERE account=? AND sweep<100');
  function sweep(account,owner,ticket,opening){
    if(account===owner||stage(read.get(account))!==3)return;
    if(opening)checked(newBroom.run(account,ticket));
    else if(useBroom.run(account,ticket).changes===1)checked(addSweep.run(account));
  }
  const addDuel=db.prepare('UPDATE box_records SET version=version+1,duel=duel+1 WHERE account=? AND duel<3');
  // 只有第二名玩家确实入桌时已到第四关的双方可记本局。旧桌没有报名记录，不补算。
  const duelReady=account=>stage(read.get(account))===4;
  const duelWon=account=>{if(duelReady(account))checked(addDuel.run(account));};
  // 先由院子核验好友、开花、小蜜蜂身份和当日额度。蓝花多结果也只记一次。
  const addPollen=db.prepare('UPDATE box_records SET version=version+1,pollen=pollen+1 WHERE account=? AND pollen<200');
  const award=db.prepare('UPDATE box_records SET version=version+1 WHERE account=? AND pollen=200');
  function pollen(account){
    if(stage(read.get(account))===5)checked(addPollen.run(account));
  }
  return {pollen,duelReady,duelWon,sweep,getBoxRecord:(account,ctx)=>transaction(()=>view(account,ctx)),boxRecordAction,
    jump,scores:{mark,settle,discard:account=>remove.run(account)}};
}
