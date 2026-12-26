// 创意杯。原盒报记载五角自编、导演分工和演出截图，未保存剧本文本或排练界面。
// 这里是本机的私人工作本。舞台和角色沿用百盒汇目录，排练不算剧场任务。
import {createHash} from 'node:crypto';
import {ApiError} from './auth.mjs';
import {createCreativeStills} from './creative-stills.mjs';
import {createCreativeTroupe} from './creative-troupe.mjs';
import {createCreativeHonors} from './creative-honors.mjs';
import {THEATER_STORIES} from './theater-catalog.mjs';

const red=THEATER_STORIES.find(s=>s.id==='red-riding-hood');
const roles=red.roles.map(({id,name,artIndex})=>({id,name,artIndex}));
const sets=red.acts.map(({sceneId,artIndex})=>({sceneId,artIndex,name:({1022:'森林小径',1024:'外婆的小屋',1025:'小屋门前'})[sceneId]}));
const fail=(code,text,status=409)=>{throw new ApiError(status,'CUP_'+code,text);};
const nat=n=>Number.isSafeInteger(n)&&n>=0;
const uuid=s=>typeof s==='string'&&/^(?:[a-f0-9]{32}|[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/i.test(s);
function shape(obj,keys){
 if(!obj||typeof obj!=='object'||Array.isArray(obj)||keys.length!==Object.keys(obj).length||
    keys.some(k=>!Object.hasOwn(obj,k)))fail('INPUT','请重新打开创意杯。',400);
}
function clean(s,limit){
 if(typeof s!=='string'||s.length>limit*3||/[\p{Cc}\p{Cs}\p{Cf}<>\u2028\u2029]/u.test(s))
  fail('TEXT','剧名和台词请用单行纯文字。',400);
 const text=s.trim().normalize('NFC');
 if([...text].length>limit)fail('TEXT','剧名限 16 字，一句台词限 42 字。',400);
 return text;
}
export function creativeScript(value,full){
 shape(value,['title','cast','lines']);
 const title=clean(value.title,16),{cast,lines}=value;
 if(!Array.isArray(cast)||cast.length!==roles.length||roles.some(r=>!cast.includes(r.id)))
  fail('CAST','请为五位角色各留一个位置。',400);
 if(!Array.isArray(lines)||!lines.length||lines.length>15)
  fail('LINES','请写 1 至 15 句台词。',400);
 const script={title,cast:cast.slice(),lines:Array.from(lines,line=>{
  shape(line,['roleId','sceneId','text']);
  if(!cast.includes(line.roleId)||!sets.some(s=>s.sceneId===line.sceneId))
   fail('LINE','请使用小红帽里的角色和布景。',400);
  return {roleId:line.roleId,sceneId:line.sceneId,text:clean(line.text,42)};
 })};
 if(full){
  if(!title||script.lines.some(l=>!l.text))fail('BLANK','请先写好剧名和每一句台词。');
  const missing=roles.filter(r=>!script.lines.some(l=>l.roleId===r.id));
  if(missing.length)fail('MISSING','还需要给'+missing.map(r=>r.name).join('、')+'写一句台词。');
 }
 return script;
}

function parse(b){
 const keys=['action','owner','server','scene','yard','requestId','confirmed','version'];
 const action=b?.action;
 if(action==='save'||action==='start')keys.push('script');
 else if(action==='speak')keys.push('index','roleId','sceneId');
 else if(action!=='stop'&&action!=='finish')fail('INPUT','请选择保存或排练。',400);
 shape(b,keys);
 if(typeof b.owner!=='string'||typeof b.yard!=='string'||typeof b.scene!=='string'||!nat(b.server)||!b.server||
     !nat(b.version)||!uuid(b.requestId)||b.confirmed!==true||
     action==='speak'&&(!nat(b.index)||!nat(b.sceneId)||typeof b.roleId!=='string'))
  fail('INPUT','请重新打开创意杯。',400);
 return Object.hasOwn(b,'script')?{...b,script:creativeScript(b.script,action==='start')}:b;
}

export function createCreativeCup({db,transaction,requireProfile,persist,reserved,getLiveActor,now,isDeploymentDraining}){
 db.exec(`CREATE TABLE IF NOT EXISTS creative_scripts(
   account TEXT PRIMARY KEY REFERENCES users(account) ON DELETE CASCADE,
   version INTEGER NOT NULL CHECK(version>0),
   script TEXT NOT NULL CHECK(json_valid(script)),
   phase TEXT NOT NULL CHECK(phase IN ('draft','rehearsal','done')),
   cursor INTEGER NOT NULL CHECK(cursor BETWEEN 0 AND 15),
   finished INTEGER,
   CHECK(cursor<=json_array_length(script,'$.lines') AND (phase<>'draft' OR cursor=0)),
   CHECK((phase='done' AND cursor=json_array_length(script,'$.lines') AND finished IS NOT NULL)
     OR (phase<>'done' AND finished IS NULL))
  ) STRICT;
  CREATE TABLE IF NOT EXISTS creative_actions(
   account TEXT NOT NULL REFERENCES creative_scripts(account) ON DELETE CASCADE,
   request_id TEXT NOT NULL,digest TEXT NOT NULL,receipt TEXT NOT NULL CHECK(json_valid(receipt)),
   PRIMARY KEY(account,request_id)
  ) STRICT;`);
 const solo=db.prepare("SELECT 1 FROM theater_sessions WHERE account=? AND status='performing'");
 const party=db.prepare(`SELECT 1 FROM theater_room_members m JOIN theater_rooms r ON m.room_id=r.id
  WHERE m.account=? AND m.left_at IS NULL AND r.phase IN ('lobby','performing')`);
 const read=db.prepare('SELECT * FROM creative_scripts WHERE account=?');
 const write=db.prepare(`INSERT INTO creative_scripts(account,version,script,phase,cursor,finished) VALUES(?,?,?,?,?,?)
  ON CONFLICT(account) DO UPDATE SET version=excluded.version,script=excluded.script,phase=excluded.phase,
   cursor=excluded.cursor,finished=excluded.finished WHERE creative_scripts.version=excluded.version-1`);
 const receipt=db.prepare('SELECT digest,receipt FROM creative_actions WHERE account=? AND request_id=?');
 const issue=db.prepare('INSERT INTO creative_actions(account,request_id,digest,receipt) VALUES(?,?,?,?)');

 function actor(account,ctx){
  const p=requireProfile(account),live=ctx?.sessionId&&getLiveActor(account,{sessionId:ctx.sessionId});
  const yard=p.scene==='story1act1'?account:p.visitOwner||account;
  if(!live||!['home','homeEarly','story1act1'].includes(p.scene)||live.scene!==p.scene||
    live.server!==p.server||live.owner!==yard||live.teamId)
   fail('ROOM','请回到百盒汇小剧场。');
  if(solo.get(account)||party.get(account))fail('BUSY','请先结束原剧场演出或退出剧组。');
  return {account,server:p.server,scene:p.scene,yard};
 }
 function page(where,extra={}){
  const row=read.get(where.account);
  return {cup:{...where,roles,sets,script:row?JSON.parse(row.script):null,version:row?.version??0,
    phase:row?.phase??'draft',cursor:row?.cursor??0,finished:row?.finished??null},...extra};
 }
 const getCreativeCup=(account,ctx)=>page(actor(account,ctx));

 function creativeCupAction(account,body,ctx){
  const b=parse(body),{action,requestId,version,server,scene,yard}=b;
  const key=requestId.replaceAll('-','').toLowerCase();
  const digest=createHash('sha256').update(JSON.stringify([action,version,server,scene,yard,b.script,b.index,b.roleId,b.sceneId])).digest('hex');
  return transaction(()=>{
   const where=actor(account,ctx);
   if(b.owner!==account||where.server!==server||where.scene!==scene||where.yard!==yard)
    fail('ROOM','账号、站台或院子已变化，请重新打开创意杯。');
   const old=receipt.get(account,key);
   if(old){
    const saved=JSON.parse(old.receipt);
    if(old.digest!==digest||saved.requestId!==requestId)fail('CONFLICT','本次操作和原存单不符。');
    return page(where,{receipt:saved,replayed:true});
   }
   if(isDeploymentDraining?.())fail('PAUSE','正在更新，请稍后再来。',503);
   const row=read.get(account);
   if((row?.version??0)!==version)fail('STALE','工作本已经有新进度，请重新核对。');
   const at=now();
   let phase=row?.phase??'draft',cursor=row?.cursor??0,script=b.script,finished=null;
   if(action==='save'||action==='start'){
    if(phase==='rehearsal')fail('ACTIVE','请先结束这次排练。');
    if(action==='save'&&JSON.stringify(script)===row?.script)fail('SAME','这份剧本已经保存。');
    phase=action==='start'?'rehearsal':'draft';cursor=0;
   }else{
    if(phase!=='rehearsal')fail('IDLE','请先开始排练。');
    script=JSON.parse(row.script);
    if(action==='stop'){
     phase='draft';cursor=0;
    }else if(action==='finish'){
     if(cursor!==script.lines.length)fail('WAIT','台词还没说完。');
     phase='done';finished=at;
    }else{
     const cue=script.lines[cursor];
     if(!cue||b.index!==cursor||cue.roleId!==b.roleId||cue.sceneId!==b.sceneId)
      fail('CUE','请按剧本的次序说下一句。');
     cursor++;
    }
   }
   if(write.run(account,version+1,JSON.stringify(script),phase,cursor,finished).changes!==1)
    fail('STALE','请重新核对工作本。');
   const r={requestId,action,version:version+1,server,scene,yard,phase,cursor,at};
   issue.run(account,key,digest,JSON.stringify(r));
   return page(where,{receipt:r,replayed:false});
  });
 }
 const stills=createCreativeStills({db,transaction,actor,read,now,isDeploymentDraining});
 const troupe=createCreativeTroupe({db,transaction,actor,read,now,isDeploymentDraining});
 const honors=createCreativeHonors({db,transaction,requireProfile,persist,actor,reserved,now,isDeploymentDraining});
 return {getCreativeCup,creativeCupAction,...stills,...troupe,...honors};
}
