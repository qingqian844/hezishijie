import {randomUUID} from 'node:crypto';
import {ApiError} from './auth.mjs';
import {createFootballDebut} from './football-debut.mjs';
import {practiceSolution} from './profession-practice.mjs';
import {readChefBook,chefPractice} from './chef-book.mjs';
import {lessonGauges} from './citizen-activity.mjs';
import {CITIZEN_LEVEL_XP,citizenState} from './mission-catalog.mjs';
import {PROFESSIONS,PROFESSION_COURSES,PROFESSION_HATS,PROFESSION_RULES,professionCatalog} from './profession-catalog.mjs';

const fail=(status,code,message)=>{throw new ApiError(status,code,message);};
const courseFor=id=>PROFESSION_COURSES.find(course=>course.id===id)||fail(404,'COURSE_NOT_FOUND','这门课程暂未开放');
const only=(body,allowed)=>{if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).some(key=>!allowed.includes(key)))fail(400,'UNKNOWN_FIELD','请求包含不允许修改的字段');};
export function createProfessionStore({db,one,run,transaction,now=Date.now,requireProfile,persist,citizenActivity,getLiveActor=()=>null,purchaseBoxCrystalItem,isItemReserved=()=>false,hasLegacyGift=()=>false}){
  // The r28 CHECKs capped every course at 5. Keep old receipts and deadlines
  // byte-for-byte; completed enrollments stay mastered, without a back-payment.
  transaction(()=>{
    const old=one("SELECT sql FROM sqlite_master WHERE type='table' AND name='profession_progress'");
    const migrate=old&&/completed\s+BETWEEN\s+0\s+AND\s+5\b/i.test(old.sql);
    if(migrate)db.exec(`
      DROP INDEX IF EXISTS profession_one_active;
      DROP INDEX IF EXISTS profession_session_owner;
      DROP INDEX IF EXISTS profession_session_finished;
      ALTER TABLE profession_progress RENAME TO profession_progress_five;
      ALTER TABLE profession_sessions RENAME TO profession_sessions_five;`);
    db.exec(`
      CREATE TABLE IF NOT EXISTS profession_progress(
        account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
        course_id TEXT NOT NULL, completed INTEGER NOT NULL CHECK(completed BETWEEN 0 AND 10),
        paid_at INTEGER NOT NULL, finished_at INTEGER, PRIMARY KEY(account,course_id)) STRICT;
      CREATE TABLE IF NOT EXISTS profession_hat_receipts(
        account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE, hat_id TEXT NOT NULL,
        receipt_id TEXT NOT NULL UNIQUE, claimed_at INTEGER NOT NULL, PRIMARY KEY(account,hat_id)) STRICT;
      CREATE TABLE IF NOT EXISTS profession_vitality(
        account TEXT PRIMARY KEY REFERENCES users(account) ON DELETE CASCADE,
        value INTEGER NOT NULL CHECK(value BETWEEN 0 AND 20),
        recovered_at INTEGER NOT NULL, changed_at INTEGER NOT NULL, revision INTEGER NOT NULL CHECK(revision>=1)) STRICT;
      CREATE TABLE IF NOT EXISTS chef_book(
        account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
        skill TEXT NOT NULL CHECK(skill IN ('diet','wash','cut','grain')),
        learned_at INTEGER NOT NULL, PRIMARY KEY(account,skill)) STRICT;
      CREATE TABLE IF NOT EXISTS profession_settings(
        account TEXT PRIMARY KEY REFERENCES users(account) ON DELETE CASCADE, continuous INTEGER NOT NULL CHECK(continuous IN(0,1))) STRICT;
      CREATE TABLE IF NOT EXISTS profession_sessions(
        id TEXT PRIMARY KEY, account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
        course_id TEXT NOT NULL, lesson_index INTEGER NOT NULL CHECK(lesson_index BETWEEN 0 AND 9),
        started_at INTEGER NOT NULL, ready_at INTEGER NOT NULL, status TEXT NOT NULL CHECK(status IN('learning','completed','cancelled')),
        ended_at INTEGER, receipt_id TEXT, reward TEXT CHECK(reward IS NULL OR json_valid(reward))) STRICT;
      CREATE UNIQUE INDEX IF NOT EXISTS profession_one_active ON profession_sessions(account) WHERE status='learning';
      CREATE INDEX IF NOT EXISTS profession_session_owner ON profession_sessions(account,started_at);
      CREATE INDEX IF NOT EXISTS profession_session_finished ON profession_sessions(account,ended_at) WHERE status='completed';`);
    if(migrate){
      db.exec(`INSERT INTO profession_progress SELECT * FROM profession_progress_five ORDER BY rowid;
        INSERT INTO profession_sessions SELECT * FROM profession_sessions_five ORDER BY rowid;`);
      for(const course of PROFESSION_COURSES){
        if(course.total>5)run('UPDATE profession_progress SET completed=? WHERE course_id=? AND completed=5 AND finished_at IS NOT NULL',course.total,course.id);
      }
      for(const table of ['profession_progress','profession_sessions']){
        if(one(`PRAGMA foreign_key_check(${table})`))throw Error('职业课程旧存档校验失败');
      }
      db.exec('DROP TABLE profession_sessions_five;DROP TABLE profession_progress_five;');
    }
  });
  const progressFor=(account,id)=>one('SELECT * FROM profession_progress WHERE account=? AND course_id=?',account,id);
  const activeFor=account=>one("SELECT * FROM profession_sessions WHERE account=? AND status='learning'",account);
  const debut=createFootballDebut({db,progressFor,activeFor,getLiveActor,claimHat,hatStatus});
  function unlocked(account,course){
    if(!course.prerequisite)return true;
    return progressFor(account,course.prerequisite)?.completed===courseFor(course.prerequisite).total;
  }
  function sessionView(row,time){return row?{id:row.id,courseId:row.course_id,lesson:row.lesson_index,startedAt:row.started_at,readyAt:row.ready_at,ready:time>=row.ready_at,status:row.status}:null;}
  function hatStatus(profile,hat,completed){
    const {account}=profile;
    if(profile.inventory.caps.some(row=>String(row[0])===hat.id))return 'owned';
    if(one('SELECT 1 FROM profession_hat_receipts WHERE account=? AND hat_id=?',account,hat.id)||
      (hat.id==='10318'&&hasLegacyGift(account)))return 'claimed';
    if(completed!==courseFor(hat.courseId).total)return 'locked';
    return isItemReserved(account,hat.id)?'reserved':'ready';
  }
  // Public reads never start a timer or write to the save. Keep the fractional
  // part of a recovery interval until full, even when several lessons start.
  const {max,perLesson,recoveryMs,dayOffsetHours,localRefillPrice}=PROFESSION_RULES.vitality;
  const dayMs=86400000,offset=dayOffsetHours*3600000;
  function energy(account,time){
    const dayStart=Math.floor((time+offset)/dayMs)*dayMs-offset;
    const row=one('SELECT * FROM profession_vitality WHERE account=?',account);
    const sameDay=row&&row.changed_at>=dayStart;
    const steps=sameDay?Math.floor(Math.max(0,time-row.recovered_at)/recoveryMs):0;
    const value=sameDay?Math.min(max,row.value+steps):max;
    const anchor=value===max?time:row.recovered_at+steps*recoveryMs;
    const resetAt=dayStart+dayMs;
    const nextAt=value===max?null:Math.min(resetAt,anchor+recoveryMs);
    // One stamp per unfinished lesson already exists in the session log.
    // Cancelling, changing courses and returning today must not double-charge.
    const started=new Map(db.prepare(`SELECT course_id,MAX(lesson_index) AS last FROM profession_sessions
      WHERE account=? AND started_at>=? AND started_at<? GROUP BY course_id`).all(account,dayStart,resetAt)
      .map(r=>[r.course_id,r.last]));
    const revision=row?.revision||0;
    const refill=value===max?null:{price:localRefillPrice,quantity:max-value,
      ticket:[account,resetAt,revision,value].join('-')};
    return {dayStart,anchor,changedAt:row?.changed_at,revision,started,
      vitality:{value,max,perLesson,recoveryMs,nextAt,resetAt,refill}};
  }
  function saveEnergy(account,time,current,value,anchor){
    if(current.changedAt>time)fail(409,'VITALITY_CLOCK','服务器时钟正在校准，请稍后再试');
    run(`INSERT INTO profession_vitality(account,value,recovered_at,changed_at,revision) VALUES(?,?,?,?,?)
      ON CONFLICT(account) DO UPDATE SET value=excluded.value,recovered_at=excluded.recovered_at,
      changed_at=excluded.changed_at,revision=excluded.revision`,account,value,anchor,time,current.revision+1);
  }
  function spend(account,time,id,index){
    const current=energy(account,time);
    if(current.started.get(id)===index)return;
    const left=current.vitality.value-perLesson;
    if(left<0)fail(409,'VITALITY_LOW','活力不足，等活力恢复后再学吧！');
    saveEnergy(account,time,current,left,current.anchor);
  }
  function citizenView(profile,dayStart,time){
    const citizen=citizenState(profile.citizen),activity=citizenActivity?.read(profile,time);
    return {...citizen,levelStartXp:CITIZEN_LEVEL_XP[citizen.level-1],
      daily:activity?.daily??lessonGauges(db,profile.account,dayStart,time),...(activity?{activity}:{})};
  }
  function refill(profile,time,body){
    if(!purchaseBoxCrystalItem)fail(503,'VITALITY_WALLET','盒晶钱包暂不可用');
    if(typeof body.ticket!=='string'||!/^\d{7}-\d{1,16}-\d{1,16}-\d{1,2}$/.test(body.ticket)||
      body.currency!=='crystals'||body.price!==localRefillPrice)
      fail(400,'VITALITY_QUOTE','请确认活力数量和盒晶价格');
    const {account}=profile,itemId='profession:vitality:'+body.ticket;
    // A replay must still find the original receipt, including after midnight.
    // Only a new debit enters grantItem, inside the same wallet transaction.
    const result=purchaseBoxCrystalItem(account,{itemId,requestId:body.requestId,currency:'crystals',price:localRefillPrice},{
      resolveItem:()=>({id:itemId,name:'补满公民活力',price:localRefillPrice,currency:'crystals',purchasable:true}),
      grantItem:()=>{
        const current=energy(account,time);
        if(current.vitality.refill?.ticket!==body.ticket)
          fail(409,'VITALITY_CHANGED','活力已变化，请重新确认补充数量');
        if(activeFor(account))fail(409,'LEARNING_BUSY','正在上课，请学完后再购买');
        saveEnergy(account,time,current,max,time);
      }
    });
    const {boxCrystals,receipt,replayed}=result;
    return response(result.profile,time,{boxCrystals,receipt,replayed:!!replayed,
      message:replayed?'已核对原回执，没有重复扣费。':'活力已补满，消耗 '+receipt.crystalsSpent+' 盒晶。'});
  }
  function view(profile,time){
    const account=profile.account,{vitality,started,dayStart}=energy(account,time);
    const careers=PROFESSIONS.map(career=>{
      const courses=PROFESSION_COURSES.filter(course=>course.professionId===career.id).map(course=>{
        const row=progressFor(account,course.id),completed=row?.completed||0;
        return {id:course.id,completed,total:course.total,stars:Math.floor(completed/course.lessons.length),
          prepaid:started.get(course.id)===completed,enrolled:!!row,paid:false,finishedAt:row?.finished_at??null,unlocked:unlocked(account,course),
          ...(course.practice&&completed===course.total
            ?{review:course.lessons.map((_,index)=>practiceSolution(course.id,index))}:{})};
      });
      return {id:career.id,level:1+courses.filter(course=>course.completed===course.total).length,courses};
    });
    return {owner:{account,name:profile.name},vitality,citizen:citizenView(profile,dayStart,time),continuous:!!one('SELECT continuous FROM profession_settings WHERE account=?',account)?.continuous,
      careers,debut:debut.view(profile),chefBook:readChefBook(db,account),hats:PROFESSION_HATS.map(hat=>{
        const career=careers.find(row=>row.id===courseFor(hat.courseId).professionId);
        return {id:hat.id,status:hatStatus(profile,hat,career.courses.find(c=>c.id===hat.courseId).completed)};
      }),active:sessionView(activeFor(account),time)};
  }
  function response(profile,time,extra={}){return {profile,professions:view(profile,time),serverTime:time,...extra};}
  function getProfessions(account){const profile=requireProfile(account);return response(profile,now());}
  // 盒报 98 只列了职业帽和取材。辨识与拼装是本机练习，用课程成果当样本，
  // 不检查玩家还剩多少材料，也不消耗库存。实际发帽与原按钮共用同一笔领取记录。
  function chefHat(profile,body,time){
    const {owner,hatId,materials,parts}=body,check=body.action==='checkChefHat';
    if(!['10318','10319'].includes(hatId)||typeof owner!=='string'||(!check&&body.confirmed!==true))
      fail(400,'CHEF_HAT_FIELDS','请选择小厨师职业帽，打造后确认领取');
    if(owner!==profile.account)fail(409,'CHEF_HAT_OWNER','盒号已变化，请重新打开职业帽工坊');
    if(!check){
      const samples=hatId==='10318'?['71000030']:['71000030','71000031','71000032','71000033'];
      if(!Array.isArray(materials)||materials.length!==samples.length||!samples.every(id=>materials.includes(id)))
        fail(400,'CHEF_HAT_MATERIALS','请选出这顶帽子对应的课程材料');
      if(!Array.isArray(parts)||parts.length!==3||!['left','center','right'].every((part,i)=>parts[i]===part))
        fail(400,'CHEF_HAT_PARTS','请依次拼好帽样的左、中、右三片');
    }
    const result=claimHat(profile,hatId,time,check);
    return {...result,replayed:!!(result.replayed||result.alreadyOwned)};
  }
  function claimHat(profile,hatId,time,check=false){
    const hat=PROFESSION_HATS.find(row=>row.id===hatId),{account}=profile;
    if(!hat)fail(404,'PROFESSION_HAT_UNKNOWN','没有这顶职业帽');
    const prior=one('SELECT receipt_id FROM profession_hat_receipts WHERE account=? AND hat_id=?',account,hat.id);
    if(prior)return response(profile,time,{hat,receiptId:prior.receipt_id,replayed:true,message:'这顶职业帽已领取过了'});
    const status=hatStatus(profile,hat,progressFor(account,hat.courseId)?.completed);
    if(status==='owned'||status==='claimed')return response(profile,time,{hat,alreadyOwned:true,message:'你已经获得过这顶职业帽了'});
    if(check)fail(409,'CHEF_HAT_MISSING','还没有这顶职业帽的领取记录');
    if(status==='locked')fail(409,'PROFESSION_HAT_LOCKED','请先学完《'+courseFor(hat.courseId).title+'》');
    if(status==='reserved')fail(409,'FLEA_ITEM_RESERVED','这顶帽子仍在跳蚤市场托管');
    if(profile.inventory.caps.length>=10000)fail(409,'BAG_FULL','背包已满，先整理盒帽吧。');
    const receiptId=randomUUID();
    run('INSERT INTO profession_hat_receipts VALUES(?,?,?,?)',account,hat.id,receiptId,time);
    profile.inventory.caps.push([hat.id,hat.name,0,'Infinity','career-v1']);
    persist(profile);
    return response(profile,time,{hat,receiptId,message:hat.name+'已放入背包'});
  }
  function professionAction(account,body,ctx){
    if(body?.action==='debut')return transaction(()=>{
      const profile=requireProfile(account),time=now();
      const outcome=debut.act(profile,body,ctx,time);
      return response(profile,time,outcome);
    });
    const fields={
      boost:['action','owner','dayStart','requestId','confirmed'],
      craftChefHat:['action','owner','hatId','materials','parts','confirmed'],
      checkChefHat:['action','owner','hatId'],
      chefPractice:['action','skill','steps'],refill:['action','ticket','requestId','currency','price'],claimHat:['action','hatId'],start:['action','courseId','continuous','lesson'],finish:['action','sessionId','choice'],stop:['action','sessionId'],continuous:['action','enabled']};
    only(body,['action','owner','dayStart','materials','parts','confirmed','skill','steps','courseId','continuous','sessionId','enabled','hatId','choice','lesson','ticket','requestId','currency','price']);if(typeof body.action!=='string'||!Object.hasOwn(fields,body.action))fail(400,'INVALID_PROFESSION_ACTION','请选择学习操作');only(body,fields[body.action]);
    return transaction(()=>{
      const profile=requireProfile(account),time=now();
      if(body.action==='boost'){
        if(!citizenActivity)fail(503,'ACTIVITY_PAUSE','双倍取材暂不可用。');
        return response(profile,time,citizenActivity.boost(profile,time,body));
      }
      if(body.action==='craftChefHat'||body.action==='checkChefHat')return chefHat(profile,body,time);
      if(body.action==='chefPractice')return response(profile,time,chefPractice(db,account,body,time));
      if(body.action==='refill')return refill(profile,time,body);
      if(body.action==='claimHat')return claimHat(profile,body.hatId,time);
      if(body.action==='continuous'){
        if(typeof body.enabled!=='boolean')fail(400,'INVALID_CONTINUOUS','连看设置必须是开或关');run('INSERT INTO profession_settings VALUES(?,?) ON CONFLICT(account) DO UPDATE SET continuous=excluded.continuous',account,Number(body.enabled));
        return response(profile,time,{message:body.enabled?'已开启连看':'已关闭连看'});
      }
      if(body.action==='start'){
        const course=courseFor(body.courseId),progress=progressFor(account,course.id),active=activeFor(account);
        if(body.continuous!==undefined&&typeof body.continuous!=='boolean')fail(400,'INVALID_CONTINUOUS','连看设置必须是开或关');
        if(!unlocked(account,course))fail(409,'COURSE_LOCKED','请先学完前一项本领');
        if(progress?.completed>=course.total)fail(409,'COURSE_COMPLETED','这门课程已经学完了');
        if(body.lesson!==undefined&&body.lesson!==(progress?.completed||0))
          fail(409,'LESSON_CHANGED','学习进度已经变化，请确认后再开始');
        if(active){if(active.course_id!==course.id)fail(409,'LEARNING_BUSY','请先完成或停止正在学习的课程');return response(profile,time,{session:sessionView(active,time),replayed:true,message:'这一课已经开始学习'});}
        spend(account,time,course.id,progress?.completed||0);
        // paid_at is an old schema name. Keep historical rows untouched; new
        // rows store the first enrollment time here without charging a fee.
        // The source's 18+9 line is a reward, never an entry-price contract.
        if(!progress)run('INSERT INTO profession_progress VALUES(?,?,0,?,NULL)',account,course.id,time);
        if(body.continuous!==undefined)run('INSERT INTO profession_settings VALUES(?,?) ON CONFLICT(account) DO UPDATE SET continuous=excluded.continuous',account,Number(body.continuous));
        const index=progress?.completed||0,id=randomUUID();run('INSERT INTO profession_sessions VALUES(?,?,?,?,?,?,?,NULL,NULL,NULL)',id,account,course.id,index,time,time+course.lessons[index%course.lessons.length].durationMs,'learning');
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
      const course=courseFor(session.course_id);
      const solution=course.practice&&practiceSolution(course.id,session.lesson_index);
      if(course.practice){
        if(!solution)fail(409,'LEARNING_STATE_INVALID','找不到这道实习题，请重新读取');
        if(!Object.hasOwn(body,'choice')||!Number.isInteger(body.choice)||body.choice<0||body.choice>=course.lessons[session.lesson_index].choices.length)
          fail(400,'PRACTICE_CHOICE','请从本题的选项中选择一个');
      }else if(Object.hasOwn(body,'choice'))fail(400,'UNKNOWN_FIELD','这一课不需要提交选项');
      if(session.status==='completed'){
        const outcome=JSON.parse(session.reward);
        if(course.practice&&outcome.choice!==body.choice)fail(409,'LESSON_COMPLETED','这一题已答对，不能改选');
        return response(profile,time,{replayed:true,outcome,receiptId:session.receipt_id,message:'这一课已经结算过了'});
      }
      if(time<session.ready_at)fail(409,'LESSON_NOT_READY','这一课还没有学习完成');
      const progress=progressFor(account,course.id);if(!progress||progress.completed!==session.lesson_index)fail(409,'LEARNING_STATE_INVALID','课程进度不一致，请重新读取');
      if(solution&&body.choice!==solution.choice)
        return response(profile,time,{practiceCorrect:false,message:'还差一点，换个选项试试！'});
      const completed=progress.completed+1,courseCompleted=completed===course.total,receiptId=randomUUID();
      if(completed>course.total)fail(409,'LEARNING_STATE_INVALID','课程进度不一致，请重新读取');
      const lesson=course.lessons[session.lesson_index%course.lessons.length];
      const rewards={coins:0,honor:0,xp:0,happiness:0,items:[]};
      if(course.perLesson||courseCompleted){
        const materials=course.perLesson?(lesson.item?[lesson.item]:[]):course.materials;
        const count=materials.reduce((total,item)=>total+item.quantity,0);
        profile.inventory.items??=[];
        if(count&&profile.inventory.items.length+count>PROFESSION_RULES.maxMaterialItems)
          fail(409,'PROFESSION_INVENTORY_FULL','道具背包已满，请先整理后领取学习成果');
        if(course.perLesson){
          const c=citizenState(profile.citizen);
          rewards.honor=rewards.xp=lesson.honor;
          if(course.id==='football-juggle'&&session.lesson_index===1)rewards.happiness=1;
          for(const key of ['honor','xp','happiness']){
            c[key]+=rewards[key];
            if(c[key]>1e9)fail(409,'CITIZEN_LIMIT','人物成长数值达到上限');
          }
          profile.citizen=citizenState(c);
        }
        profile.coins+=course.rewardCoins;
        rewards.coins=course.rewardCoins;
        for(const item of materials){
          for(let i=0;i<item.quantity;i++)profile.inventory.items.push([item.name,item.id,3]);
          rewards.items.push({...item});
        }
      }
      const earnedStar=completed%course.lessons.length===0?completed/course.lessons.length:null;
      const outcome={courseId:course.id,lesson:session.lesson_index,completed,courseCompleted,earnedStar,rewards,receiptId,...(solution||{})};
      run('UPDATE profession_progress SET completed=?,finished_at=? WHERE account=? AND course_id=?',completed,courseCompleted?time:null,account,course.id);
      run("UPDATE profession_sessions SET status='completed',ended_at=?,receipt_id=?,reward=? WHERE id=?",time,receiptId,JSON.stringify(outcome),session.id);persist(profile);
      return response(profile,time,{outcome,receiptId,message:courseCompleted?'课程学完了！':earnedStar?'点亮第 '+earnedStar+' 颗星！':'第 '+completed+' 课学习完成'});
    });
  }
  // A hammer uses the existing clock and invalidates old refill quotes.
  // It must not create a course session or advance the day's lesson count.
  function hammerVitality(account,time,spendOne=false){
    const current=energy(account,time),value=current.vitality.value;
    if(!spendOne)return value;
    if(value<1)fail(409,'VITALITY_LOW','打造需要 1 点活力，请等活力恢复。');
    saveEnergy(account,time,current,value-1,current.anchor);
    return value-1;
  }
  return {professionCatalog,getProfessions,professionAction,hammerVitality};
}
