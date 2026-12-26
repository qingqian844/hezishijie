// 2012 暑期小交警。招募帖 396902 定日程，推推 40122 定报名礼和任期帽。
// The fortnight, the exam and its passing score are for offline replay only.
import {createHash} from 'node:crypto';
import {ApiError} from './auth.mjs';
import {playAge} from './growth-store.mjs';
import {magicItem,addMagicStack,magicCount} from './magic-catalog.mjs';
import {trafficStop} from '../public/legacy/canvas/duty/stops.mjs';

const topic=40122,day=86400000,zone=28800000,span=14*day;
const posts={'1':'中央车站','5':'妞妞小庄','7':'干巴巴湿地',dinosaur:'恐龙岛海滩'};
const reasons=[
 '我常帮新来的小盒子看路牌，能带大家找到入口。',
 '我爱做任务，愿意陪新朋友把不懂的地方弄明白。',
 '我知道不少赚盒币的小窍门，愿意和大家分享。',
 '遇到拥挤我会提醒大家排队，遇到困难我会耐心帮忙。'
];
const camera=magicItem('16010'),flag='10035',term='traffic-term-v1';
const validId=x=>typeof x==='string'&&/^(?:[a-f\d]{32}|[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12})$/i.test(x);
const seal=(...parts)=>createHash('sha256').update(JSON.stringify(parts)).digest('hex');
const fail=(code,message,status=409)=>{throw new ApiError(status,'TRAFFIC_RECRUIT_'+code,message);};
const annual=y=>Date.UTC(y,6,5)-zone;

export function recruitmentPeriod(now){
 const year=new Date(now+zone).getUTCFullYear(),y=now<annual(year)?year-1:year;
 const base=annual(y),cycle=Math.min(25,Math.floor((now-base)/span));
 const start=base+cycle*span,end=cycle===25?annual(y+1):start+span;
 const close=start+7*day,announce=start+8*day,duty=start+9*day;
 const phase=now<close?'apply':now<announce?'review':now<duty?'result':'duty';
 return {start,close,announce,duty,end,phase,annual:cycle===0};
}
// Three clues from the four actual signposts. Neither the client nor the
// requested appointment sets the camera amount, the result or the term.
function exam(account,start,post){
 const signs=trafficStop(post).items;
 const seed=seal(account,start,post);
 const first=parseInt(seed[0],16)%signs.length;
 const choices=signs.map(([id,name])=>({id,name}));
 const test=[0,1,2].map(n=>signs[(first+n)%signs.length]);
 return {choices,clues:test.map(s=>s[2]),solution:test.map(s=>s[0])};
}
function parse(body){
 const {action,server,owner,start,requestId,ticket,confirmed,post,reason,pledge,answers}=body||{};
 const fields=['action','server','owner','start','requestId','ticket','confirmed'];
 if(action==='apply')fields.push('post','reason','pledge');
 else if(action==='exam')fields.push('answers');
 else if(action!=='collect')fail('FORM','请重新查看招募安排。',400);
 if(Object.keys(body).length!==fields.length||!fields.every(k=>Object.hasOwn(body,k))||
   !validId(requestId)||!Number.isSafeInteger(start)||start<0||!Number.isSafeInteger(server)||
   typeof owner!=='string'||confirmed!==true||typeof ticket!=='string'||!/^[a-f0-9]{64}$/.test(ticket))
  fail('FORM','请重新确认你的报名表。',400);
 if(action==='apply'&&(typeof post!=='string'||!Object.hasOwn(posts,post)||pledge!==true||
    !Number.isSafeInteger(reason)||reason<0||reason>=reasons.length))
  fail('PLEDGE','请选择岗位、理由，并确认文明约定。',400);
 if(action==='exam'&&(!Array.isArray(answers)||answers.length!==3||
    !answers.every(x=>typeof x==='string'&&/^[a-zA-Z0-9]{1,32}$/.test(x))))
  fail('ANSWERS','请答完三道路牌题。',400);
 return {action,server,owner,start,requestId,ticket,post,reason,answers};
}

export function createTrafficRecruit({db,one,run,transaction,requireProfile,getLiveActor,now,persist,activeTrial,isDeploymentDraining}){
 db.exec(`CREATE TABLE IF NOT EXISTS traffic_applications(
   account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
   start INTEGER NOT NULL,post TEXT NOT NULL CHECK(post IN ('1','5','7','dinosaur')),
   reason INTEGER NOT NULL CHECK(reason BETWEEN 0 AND 3),
   cameras INTEGER NOT NULL CHECK(cameras IN (0,10)),
   score INTEGER CHECK(score BETWEEN 0 AND 3),
   uniform TEXT CHECK(uniform IN ('kept','loan')),
   PRIMARY KEY(account,start)
 ) STRICT;
 CREATE TABLE IF NOT EXISTS traffic_recruit_actions(
   account TEXT NOT NULL,start INTEGER NOT NULL,action TEXT NOT NULL CHECK(action IN ('apply','exam','collect')),
   request_id TEXT NOT NULL,digest TEXT NOT NULL,receipt TEXT NOT NULL CHECK(json_valid(receipt)),
   PRIMARY KEY(account,start,action),UNIQUE(account,request_id),
   FOREIGN KEY(account,start) REFERENCES traffic_applications(account,start) ON DELETE CASCADE
 ) STRICT;`);
 const lookup=db.prepare('SELECT * FROM traffic_applications WHERE account=? AND start=?');
 const last=db.prepare('SELECT * FROM traffic_applications WHERE account=? AND start<? ORDER BY start DESC LIMIT 1');
 const prior=db.prepare('SELECT digest,receipt FROM traffic_recruit_actions WHERE account=? AND request_id=?');
 function current(account,ctx){
  const p=requireProfile(account),actor=ctx?.sessionId&&getLiveActor(account,{sessionId:ctx.sessionId});
  if(!actor||actor.scene!==p.scene||actor.server!==p.server||actor.owner||p.visitOwner||
    p.visitTeamId!=null||actor.teamId!=null)fail('ROOM','请回到自己的场景，等站台同步后再试。');
  return p;
 }
 function describe(row,reveal){
  if(!row)return null;
  const {start,post,reason,cameras,uniform}=row;
  return {start,post,reason,cameras,uniform,tested:row.score!=null,
   score:reveal?row.score:null,selected:reveal?row.score===3:null};
 }
 function page(p,time){
  const {account,server}=p,round=recruitmentPeriod(time),{start,phase}=round;
  const record=lookup.get(account,start);
  const entry=describe(record,time>=round.announce),previous=describe(last.get(account,start),true);
  const level=playAge(one,account).level,island=!!activeTrial(account,time);
  const early=one('SELECT created_at FROM users WHERE account=?',account).created_at<start;
  const cap=p.inventory.caps.find(r=>r?.[0]===flag);
  const ticket=seal(topic,account,server,start,phase,entry,level>=16,early,island,cap?.[4],cap?.[3]);
  const form={topic,account,server,now:time,...round,level,early,island,posts,reasons,
   entry,previous,permanent:!!cap&&cap[4]!==term,ticket};
  if(entry&&!entry.tested&&phase==='apply'){
   const {choices,clues}=exam(account,start,entry.post);
   form.exam={choices,clues};
  }
  return form;
 }
 function apply(p,v,b,r){
  if(v.entry)fail('DUPLICATE','你已经报过名了。');
  if(v.level<16)fail('AGE','游戏盒龄满 16 岁才能报名。');
  if(b.post==='dinosaur'&&!v.island)fail('ISLAND','恐龙岛海滩限密使报名。');
  const quantity=v.early?10:0,items=p.inventory.items;
  const before=magicCount(items,camera.id);
  if(quantity)addMagicStack(items,camera,quantity,()=>fail('BAG','请先为 10 个照相机留出位置。'));
  run('INSERT INTO traffic_applications(account,start,post,reason,cameras) VALUES(?,?,?,?,?)',
   p.account,b.start,b.post,b.reason,quantity);
  Object.assign(r,{post:b.post,reason:b.reason,item:camera.id,quantity,before,after:before+quantity,changed:quantity>0});
 }
 function evaluate(p,v,b,r){
  const entry=v.entry;
  if(!entry||entry.tested)fail('EXAM','每张报名表只能提交一份答卷。');
  const {choices,solution}=exam(p.account,v.start,entry.post);
  if(!b.answers.every(id=>choices.some(c=>id===c.id)))fail('ANSWERS','请核对你所选岗位的路牌。',400);
  const score=solution.filter((id,n)=>id===b.answers[n]).length;
  run('UPDATE traffic_applications SET score=? WHERE account=? AND start=? AND score IS NULL',score,p.account,v.start);
  r.post=entry.post;
 }
 function collect(p,v,b,r){
  if(!v.entry?.selected||v.entry.uniform)fail('UNIFORM','请核对本期的入选和领帽记录。');
  if(v.entry.post==='dinosaur'&&!v.island)fail('ISLAND','恐龙岛海滩岗位请恢复密使资格后再来。');
  const hats=p.inventory.caps;
  if(!v.permanent){
   if(hats.length>=10000||hats.some(row=>row?.[0]===flag))fail('BAG','请先核对盒帽背包。');
   hats.push([flag,'小红旗',0,v.end,term]);
  }
  const uniform=v.permanent?'kept':'loan';
  run('UPDATE traffic_applications SET uniform=? WHERE account=? AND start=? AND uniform IS NULL',uniform,p.account,b.start);
  Object.assign(r,{post:v.entry.post,uniform,id:flag,expires:v.permanent?null:v.end,changed:!v.permanent});
 }

 function getTrafficRecruit(account,ctx){
  const p=current(account,ctx);
  return {recruit:page(p,now())};
 }
 function trafficRecruitAction(account,body,ctx){
  const b=parse(body),{action,start,ticket,server,requestId}=b;
  const key=requestId.replaceAll('-','').toLowerCase();
  const digest=seal(action,account,start,server,ticket,b.post,b.reason,b.answers);
  return transaction(()=>{
   const p=current(account,ctx),time=now();
   if(p.account!==b.owner||p.server!==server)fail('ROOM','请核对角色和站台。');
   const answer=(receipt,replayed)=>({recruit:page(p,time),receipt,replayed,...(receipt.changed&&{profile:p})});
   const old=prior.get(account,key);
   if(old){
    const receipt=JSON.parse(old.receipt);
    if(old.digest!==digest||receipt.requestId!==requestId)fail('CONFLICT','本次内容与原收据不符。');
    return answer(receipt,true);
   }
   if(isDeploymentDraining?.())fail('PAUSE','正在更新，请稍后再试。',503);
   const v=page(p,time);
   if(v.start!==start||v.phase!==(action==='collect'?'duty':'apply'))fail('DATE','招募时间已变，请重新查看安排。');
   if(v.ticket!==ticket)fail('STALE','报名表已变，请重新核对。');
   const receipt={topic,action,start,requestId,server,ticket,at:time,changed:false};
   if(action==='apply')apply(p,v,b,receipt);
   else if(action==='exam')evaluate(p,v,b,receipt);
   else collect(p,v,b,receipt);
   if(receipt.changed)persist(p);
   run('INSERT INTO traffic_recruit_actions VALUES(?,?,?,?,?,?)',account,start,action,key,digest,JSON.stringify(receipt));
   return answer(receipt,false);
  });
 }
 return {getTrafficRecruit,trafficRecruitAction};
}
