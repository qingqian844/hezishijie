import {randomUUID} from 'node:crypto';
import {ApiError} from './auth.mjs';
import {PROFESSIONS,PROFESSION_COURSES,PROFESSION_RULES,professionCatalog} from './profession-catalog.mjs';

const fail=(status,code,message)=>{throw new ApiError(status,code,message);};
const courseFor=id=>PROFESSION_COURSES.find(course=>course.id===id)||fail(404,'COURSE_NOT_FOUND','这门课程暂未开放');
const only=(body,allowed)=>{if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).some(key=>!allowed.includes(key)))fail(400,'UNKNOWN_FIELD','请求包含不允许修改的字段');};
export function createProfessionStore({db,one,run,transaction,now=Date.now,requireProfile,persist}){
  db.exec(`CREATE TABLE IF NOT EXISTS profession_progress(account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,course_id TEXT NOT NULL,completed INTEGER NOT NULL CHECK(completed BETWEEN 0 AND 5),paid_at INTEGER NOT NULL,finished_at INTEGER,PRIMARY KEY(account,course_id)) STRICT;
    CREATE TABLE IF NOT EXISTS profession_settings(account TEXT PRIMARY KEY REFERENCES users(account) ON DELETE CASCADE,continuous INTEGER NOT NULL CHECK(continuous IN(0,1))) STRICT;
    CREATE TABLE IF NOT EXISTS profession_sessions(id TEXT PRIMARY KEY,account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,course_id TEXT NOT NULL,lesson_index INTEGER NOT NULL CHECK(lesson_index BETWEEN 0 AND 4),started_at INTEGER NOT NULL,ready_at INTEGER NOT NULL,status TEXT NOT NULL CHECK(status IN('learning','completed','cancelled')),ended_at INTEGER,receipt_id TEXT,reward TEXT CHECK(reward IS NULL OR json_valid(reward))) STRICT;
    CREATE UNIQUE INDEX IF NOT EXISTS profession_one_active ON profession_sessions(account) WHERE status='learning';
    CREATE INDEX IF NOT EXISTS profession_session_owner ON profession_sessions(account,started_at);`);
  const progressFor=(account,id)=>one('SELECT * FROM profession_progress WHERE account=? AND course_id=?',account,id);
  const activeFor=account=>one("SELECT * FROM profession_sessions WHERE account=? AND status='learning'",account);
  function unlocked(account,course){return !course.prerequisite||progressFor(account,course.prerequisite)?.completed===PROFESSION_RULES.lessonsPerCourse;}
  function sessionView(row,time){return row?{id:row.id,courseId:row.course_id,lesson:row.lesson_index,startedAt:row.started_at,readyAt:row.ready_at,ready:time>=row.ready_at,status:row.status}:null;}
  function view(profile,time){
    return {owner:{account:profile.account,name:profile.name},continuous:!!one('SELECT continuous FROM profession_settings WHERE account=?',profile.account)?.continuous,
      careers:PROFESSIONS.map(career=>{const courses=PROFESSION_COURSES.filter(course=>course.professionId===career.id).map(course=>{const row=progressFor(profile.account,course.id);return {id:course.id,completed:row?.completed||0,enrolled:!!row,paid:false,finishedAt:row?.finished_at??null,unlocked:unlocked(profile.account,course)};});return {id:career.id,level:1+courses.filter(course=>course.completed===PROFESSION_RULES.lessonsPerCourse).length,courses};}),active:sessionView(activeFor(profile.account),time)};
  }
  function response(profile,time,extra={}){return {profile,professions:view(profile,time),serverTime:time,...extra};}
  function getProfessions(account){const profile=requireProfile(account);return response(profile,now());}
  function professionAction(account,body){
    const fields={start:['action','courseId','continuous'],finish:['action','sessionId'],stop:['action','sessionId'],continuous:['action','enabled']};
    only(body,['action','courseId','continuous','sessionId','enabled']);if(!Object.hasOwn(fields,body.action))fail(400,'INVALID_PROFESSION_ACTION','请选择学习操作');only(body,fields[body.action]);
    return transaction(()=>{
      const profile=requireProfile(account),time=now();
      if(body.action==='continuous'){
        if(typeof body.enabled!=='boolean')fail(400,'INVALID_CONTINUOUS','连看设置必须是开或关');run('INSERT INTO profession_settings VALUES(?,?) ON CONFLICT(account) DO UPDATE SET continuous=excluded.continuous',account,Number(body.enabled));
        return response(profile,time,{message:body.enabled?'已开启连看':'已关闭连看'});
      }
      if(body.action==='start'){
        const course=courseFor(body.courseId),progress=progressFor(account,course.id),active=activeFor(account);
        if(body.continuous!==undefined&&typeof body.continuous!=='boolean')fail(400,'INVALID_CONTINUOUS','连看设置必须是开或关');
        if(!unlocked(account,course))fail(409,'COURSE_LOCKED','请先学完前一项本领');
        if(progress?.completed===PROFESSION_RULES.lessonsPerCourse)fail(409,'COURSE_COMPLETED','这门课程已经学完了');
        if(active){if(active.course_id!==course.id)fail(409,'LEARNING_BUSY','请先完成或停止正在学习的课程');return response(profile,time,{session:sessionView(active,time),replayed:true,message:'这一课已经开始学习'});}
        // paid_at is an old schema name. Keep historical rows untouched; new
        // rows store the first enrollment time here without charging a fee.
        // The source's 18+9 line is a reward, never an entry-price contract.
        if(!progress)run('INSERT INTO profession_progress VALUES(?,?,0,?,NULL)',account,course.id,time);
        if(body.continuous!==undefined)run('INSERT INTO profession_settings VALUES(?,?) ON CONFLICT(account) DO UPDATE SET continuous=excluded.continuous',account,Number(body.continuous));
        const index=progress?.completed||0,id=randomUUID();run('INSERT INTO profession_sessions VALUES(?,?,?,?,?,?,?,NULL,NULL,NULL)',id,account,course.id,index,time,time+course.lessons[index].durationMs,'learning');
        persist(profile);return response(profile,time,{session:sessionView(activeFor(account),time),message:'开始学习第 '+(index+1)+' 课'});
      }
      if(typeof body.sessionId!=='string'||body.sessionId.length>80)fail(400,'INVALID_LEARNING_SESSION','请选择自己的学习记录');
      const session=one('SELECT * FROM profession_sessions WHERE id=? AND account=?',body.sessionId,account);if(!session)fail(404,'LEARNING_NOT_FOUND','没有找到自己的学习记录');
      if(body.action==='stop'){
        if(session.status==='completed')fail(409,'LESSON_COMPLETED','这一课已经学完了');
        if(session.status==='cancelled')return response(profile,time,{replayed:true,message:'已停止学习'});
        run("UPDATE profession_sessions SET status='cancelled',ended_at=? WHERE id=?",time,session.id);persist(profile);return response(profile,time,{message:'已停止学习，完成的课程进度已保留'});
      }
      if(session.status==='cancelled')fail(409,'LEARNING_CANCELLED','这一课已停止，请重新开始');
      if(session.status==='completed')return response(profile,time,{replayed:true,outcome:JSON.parse(session.reward),receiptId:session.receipt_id,message:'这一课已经结算过了'});
      if(time<session.ready_at)fail(409,'LESSON_NOT_READY','这一课还没有学习完成');
      const course=courseFor(session.course_id),progress=progressFor(account,course.id);if(!progress||progress.completed!==session.lesson_index)fail(409,'LEARNING_STATE_INVALID','课程进度不一致，请重新读取');
      const completed=progress.completed+1,courseCompleted=completed===PROFESSION_RULES.lessonsPerCourse,receiptId=randomUUID(),rewards={coins:0,items:[]};
      if(courseCompleted){
        const count=course.materials.reduce((total,item)=>total+item.quantity,0);profile.inventory.items??=[];if(profile.inventory.items.length+count>PROFESSION_RULES.maxMaterialItems)fail(409,'PROFESSION_INVENTORY_FULL','道具背包已满，请先整理后领取学习成果');
        profile.coins+=course.rewardCoins;rewards.coins=course.rewardCoins;for(const item of course.materials){for(let i=0;i<item.quantity;i++)profile.inventory.items.push([item.name,item.id,3]);rewards.items.push({...item});}
      }
      const outcome={courseId:course.id,lesson:session.lesson_index,completed,courseCompleted,rewards,receiptId};
      run('UPDATE profession_progress SET completed=?,finished_at=? WHERE account=? AND course_id=?',completed,courseCompleted?time:null,account,course.id);
      run("UPDATE profession_sessions SET status='completed',ended_at=?,receipt_id=?,reward=? WHERE id=?",time,receiptId,JSON.stringify(outcome),session.id);persist(profile);
      return response(profile,time,{outcome,receiptId,message:courseCompleted?'课程学完了，学习成果已放进背包':'第 '+completed+' 课学习完成'});
    });
  }
  return {professionCatalog,getProfessions,professionAction};
}
