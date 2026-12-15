import {randomUUID} from 'node:crypto';
import {ApiError} from './auth.mjs';
import {createSpiritState} from './spirit-state.mjs';
import {grantMedicines,LESSON_KIT,TASK_KIT} from './spirit-medicines.mjs';
const LESSONS=Object.freeze({hatch:10,bag:5,battle:5});
const fail=(status,code,message)=>{throw new ApiError(status,code,message);};
const only=(body,keys)=>{if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).some(k=>!keys.includes(k)))fail(400,'UNKNOWN_FIELD','教学请求包含不允许的字段');};
export function createSpiritLearningStore({db,one,run,transaction,now=Date.now,requireProfile,persist}){
 const {read,write}=createSpiritState({db,one,run,now});
 db.exec(`CREATE TABLE IF NOT EXISTS spirit_learning_sessions(id TEXT PRIMARY KEY,account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,lesson TEXT NOT NULL,step INTEGER NOT NULL,started_at INTEGER NOT NULL,UNIQUE(account,lesson)) STRICT;
 CREATE TABLE IF NOT EXISTS spirit_lesson_rewards(account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,lesson TEXT NOT NULL,receipt_id TEXT NOT NULL UNIQUE,result TEXT NOT NULL CHECK(json_valid(result)),created_at INTEGER NOT NULL,PRIMARY KEY(account,lesson)) STRICT;
 CREATE TABLE IF NOT EXISTS spirit_learning_claims(account TEXT PRIMARY KEY REFERENCES users(account) ON DELETE CASCADE,request_id TEXT NOT NULL,receipt_id TEXT NOT NULL,result TEXT NOT NULL CHECK(json_valid(result)),created_at INTEGER NOT NULL) STRICT;`);
 const scene=p=>{if(p.scene!=='spiritRoom'||p.visitOwner&&p.visitOwner!==p.account)fail(403,'SPIRIT_LEARNING_SCENE','请回到自己的精灵小屋学习');};
 const finished=(row,time)=>row.step===LESSONS[row.lesson]&&time>=row.started_at+12000;
 function response(account,time,extra={}){
  const profile=requireProfile(account);
  const rows=db.prepare(`SELECT s.*,r.receipt_id FROM spirit_learning_sessions s
    LEFT JOIN spirit_lesson_rewards r ON r.account=s.account AND r.lesson=s.lesson
    WHERE s.account=?`).all(account);
  const claim=one('SELECT result FROM spirit_learning_claims WHERE account=?',account);
  const completed=rows.some(row=>finished(row,time));
  return {profile,serverTime:time,spiritLearning:{
    id:'study-hard',name:'好好学习',required:1,completed:Number(completed),claimed:!!claim,
    canClaim:!claim&&completed&&profile.scene==='spiritRoom'&&(!profile.visitOwner||profile.visitOwner===account),
    // Old receipts awarded coins only. Never invent a bottle on replay.
    reward:{coins:100,item:claim?(JSON.parse(claim.result).item??null):TASK_KIT[0]},
    lessonReward:{coins:100,items:LESSON_KIT},
    rules:{reconstructed:true,minLessonMs:12000,source:'E1 08:10/08:27/09:14 and 17:11; local medicine names and effects'},
    sessions:rows.map(row=>({id:row.id,lesson:row.lesson,step:row.step,total:LESSONS[row.lesson],readyAt:row.started_at+12000,completed:finished(row,time),paid:!!row.receipt_id}))
  },...extra};
 }
 function award(profile,items){
   if(!Number.isSafeInteger(profile.coins)||profile.coins<0||profile.coins>999999900)fail(409,'BALANCE_LIMIT','盒币余额已达到上限');
   const data=read(profile.account);
   grantMedicines(data,items);
   write(profile.account,data);
   profile.coins+=100;
   persist(profile);
 }
 const getSpiritLearning=account=>response(account,now());
 function spiritLearningAction(account,body){
  const fields={begin:['action','lesson'],step:['action','sessionId','index'],finish:['action','sessionId'],claim:['action','requestId']};only(body,['action','lesson','sessionId','index','requestId']);if(typeof body.action!=='string'||!Object.hasOwn(fields,body.action))fail(400,'INVALID_LEARNING_ACTION','请选择教学操作');only(body,fields[body.action]);
  return transaction(()=>{const profile=requireProfile(account),time=now();if(!Number.isSafeInteger(time)||time<0)fail(500,'LEARNING_TIME','教学时间暂不可用');
   if(body.action==='claim'){
    if(typeof body.requestId!=='string'||!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(body.requestId))fail(400,'INVALID_LEARNING_REQUEST','领取请求格式无效');
    const prior=one('SELECT * FROM spirit_learning_claims WHERE account=?',account);if(prior)return response(account,time,{receipt:JSON.parse(prior.result),replayed:true,message:'学习奖励已领取'});
    scene(profile);const rows=db.prepare('SELECT * FROM spirit_learning_sessions WHERE account=?').all(account);if(!rows.some(row=>finished(row,time)))fail(409,'LEARNING_INCOMPLETE','请先完整学习一个教学');
    const receipt={receiptId:randomUUID(),requestId:body.requestId,coins:100,item:TASK_KIT[0],createdAt:time};
    award(profile,TASK_KIT);
    run('INSERT INTO spirit_learning_claims VALUES(?,?,?,?,?)',account,body.requestId,receipt.receiptId,JSON.stringify(receipt),time);
    return response(account,time,{receipt,replayed:false,message:'好好学习，获得100盒币和精灵活力瓶！'});
   }
   scene(profile);
   if(body.action==='begin'){if(typeof body.lesson!=='string'||!Object.hasOwn(LESSONS,body.lesson))fail(400,'INVALID_LESSON','请选择精灵教学');const prior=one('SELECT * FROM spirit_learning_sessions WHERE account=? AND lesson=?',account,body.lesson);if(prior)return response(account,time,{sessionId:prior.id,replayed:true});const id=randomUUID();run('INSERT INTO spirit_learning_sessions VALUES(?,?,?,?,?)',id,account,body.lesson,0,time);return response(account,time,{sessionId:id});}
   if(typeof body.sessionId!=='string'||(body.action==='step'&&!Number.isSafeInteger(body.index)))fail(400,'INVALID_LEARNING_STEP','教学步骤格式无效');const row=one('SELECT * FROM spirit_learning_sessions WHERE id=? AND account=?',body.sessionId,account);if(!row)fail(404,'LEARNING_NOT_FOUND','没有找到自己的教学记录');
   if(body.action==='finish'){
    const prior=one('SELECT result FROM spirit_lesson_rewards WHERE account=? AND lesson=?',account,row.lesson);
    if(prior)return response(account,time,{receipt:JSON.parse(prior.result),replayed:true,message:'这节课的奖励已领取'});
    if(!finished(row,time))fail(409,'LEARNING_INCOMPLETE','请先完整学习这节课');
    const receipt={receiptId:randomUUID(),lesson:row.lesson,coins:100,items:LESSON_KIT,createdAt:time};
    award(profile,LESSON_KIT);
    run('INSERT INTO spirit_lesson_rewards VALUES(?,?,?,?,?)',account,row.lesson,receipt.receiptId,JSON.stringify(receipt),time);
    return response(account,time,{receipt,replayed:false,message:'学习完成，获得100盒币、青草露和蓝泉水各3瓶！'});
   }
   if(body.index<1||body.index>LESSONS[row.lesson]||body.index>row.step+1)fail(409,'LEARNING_STEP_ORDER','请按顺序完成教学');if(body.index<=row.step)return response(account,time,{replayed:true});run('UPDATE spirit_learning_sessions SET step=? WHERE id=?',body.index,row.id);return response(account,time);
  });
 }
 return {getSpiritLearning,spiritLearningAction};
}
