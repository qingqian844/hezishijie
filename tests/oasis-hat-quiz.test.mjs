import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {Readable} from 'node:stream';
import {createApi} from '../server/api.mjs';
import {createStore} from '../server/store.mjs';
import {createOasisHatQuiz} from '../server/oasis-hat-quiz.mjs';

const ids=['10161','10162','10160','10159','10163','10030'];
const names=['冰凉西瓜','荷叶伞','冰凉企鹅','冰冰凉','长鼻子大象','图坦卡门N世面罩'];
const right=[1,2,0,2,1,0];
const no=(f,code)=>assert.throws(f,{code:'OASIS_HAT_'+code});
const choose=({account:owner,scene,server,turn,next:question,ticket},choice,requestId=randomUUID())=>({
 owner,scene,server,turn,question,choice,ticket,confirmed:true,requestId
});

function game(t){
 let serial=7648201,paused=false;
 const now=()=>Date.UTC(2026,11,17,20),online=new Map(),notices=[];
 const store=createStore({filename:':memory:',now,accountNumber:()=>String(++serial),isDeploymentDraining:()=>paused,
  getLiveActor:(account,ctx)=>{
   const live=online.get(account);
   if(!live||ctx?.sessionId&&ctx.sessionId!==live.sessionId)return null;
   const {oasisVisit,...base}=live;
   return {...base,...(ctx?.oasis&&{oasisVisit})};
  }});
 t.after(()=>store.close());
 const api=createApi({store,now,rateLimits:false,onProfile:p=>notices.push(p)});
 function player(name){
  const {account}=store.createUser({name,passwordHash:'scrypt$in-memory-oasis-hats'}),ctx=store.createSession(account);
  const enter=(scene='oasis',server=1)=>{
   store.savePosition(account,{scene,server,visitOwner:''});
   online.set(account,{account,scene,server,sessionId:ctx.sessionId,oasisVisit:randomUUID()});
  };
  enter();
  const login=()=>{store.deleteSession('box_session='+ctx.token);Object.assign(ctx,store.createSession(account));enter();};
  const read=()=>store.getOasisHatQuiz(account,ctx).quiz;
  const send=b=>store.answerOasisHatQuiz(account,b,ctx);
  async function http(body=null,status=200,suffix='',between){
   const raw=Buffer.from(JSON.stringify(body||{}));
   async function* parts(){yield raw.subarray(0,1);between?.();yield raw.subarray(1);}
   const req=Object.assign(Readable.from(parts()),{method:body?'POST':'GET',url:'/api/oasis/hat-quiz'+(body?'/answer':'')+suffix,
    socket:{remoteAddress:'127.0.0.1'},headers:{host:'local.invalid',origin:'http://local.invalid',cookie:'box_session='+ctx.token,
     'content-type':'application/json','content-length':String(raw.length)}});
   let code,result;
   await api(req,{writeHead(n){code=n;},end(v){result=JSON.parse(v);this.writableEnded=true;}});
   assert.equal(code,status,result?.message);return result;
  }
  return {account,ctx,enter,login,read,send,http};
 }
 return {store,online,notices,now,player,pause:p=>paused=p};
}

test('绿洲图谜 · 任意站可续一份六题答卷，五顶绝版盒帽和一件绝版装备，独立于咖啡馆、周末和绿洲旧玩法',t=>{
 const x=game(t),a=x.player('朵儿'),b=x.player('木槿'),{account,ctx}=a;
 const id=randomUUID();
 a.enter('5',33);
 const weekends=x.store.weekendAnswer(account,{owner:account,scene:'5',server:33,turn:0,question:0,choice:1,requestId:id},ctx);
 a.enter('coffee',12);
 const coffee=x.store.answerCoffeeQuiz(account,choose(x.store.getCoffeeQuiz(account,ctx).quiz,1,id),ctx);
 a.enter('oasis',77);
 const old=()=>[x.store.getOasis(account,ctx),x.store.getOasisFinds(account,ctx),x.store.getProfile(account)];
 const before=old(),blank=a.read();
 assert.deepEqual(blank,a.read());assert.deepEqual(blank.done,[]);
 assert.deepEqual([blank.scene,blank.server,blank.total,blank.next,blank.first,blank.solved],['oasis',77,6,0,0,0]);
 assert.equal(blank.note.filter(Boolean).length,1);assert.equal(blank.note[0].itemId,'10161');
 assert.ok(!JSON.stringify(blank).includes(ctx.sessionId));
 assert.ok(!JSON.stringify(blank).includes(x.online.get(account).oasisVisit));
 for(const [index,choice] of right.entries()){
  const v=a.read(),item=v.note[index];
  assert.equal(v.next,index);assert.equal(item.itemId,ids[index]);assert.equal(item.kind,index===5?'equipment':'hat');
  assert.deepEqual(item.tries,[]);assert.equal(new Set(item.options).size,3);
  assert.equal(item.options[choice],names[index]);assert.ok(!('answer' in item||'why' in item||'hint' in item));
  assert.ok(v.note.slice(index+1).every(n=>n===null));
  const q=choose(v,choice,index===0?id:randomUUID());
  const {quiz,receipt,replayed}=a.send(q);
  assert.equal(replayed,false);assert.deepEqual(receipt,{...q,at:x.now(),correct:true});
  assert.deepEqual(receipt,quiz.done[index]);assert.notEqual(v.ticket,quiz.ticket);
  assert.deepEqual([quiz.first,quiz.turn,quiz.solved],[index+1,index+1,index+1]);
  assert.ok(quiz.note[index].why);assert.equal(quiz.note[index].answer,choice);
 }
 const full=a.read();
 assert.equal(full.ticket,null);assert.equal(full.next,null);
 assert.equal(b.read().turn,0);assert.deepEqual(old(),before);no(()=>a.send(choose(blank,0)),'END');
 a.enter('coffee',12);assert.deepEqual(x.store.getCoffeeQuiz(account,ctx).quiz,coffee.quiz);
 a.enter('5',33);assert.deepEqual(x.store.getWeekends(account,ctx),{weekend:weekends.weekend});
 a.enter('oasis',33);assert.deepEqual(a.read(),{...full,server:33});
 assert.deepEqual(x.notices,[]);
});

test('绿洲图谜 · 前六题看完再订正，同选项不能重试，最多十八次，首轮成绩不重计',t=>{
 const x=game(t),a=x.player('晚星');
 for(let round=1;round<=3;round++){
  for(const [question,answer] of right.entries()){
   const v=a.read(),choice=(answer+round)%3;
   assert.equal(v.next,question);assert.equal(v.note[question].tries.length,round-1);
   if(round>1)no(()=>a.send(choose(v,v.note[question].tries[0])),'REPEAT');
   const {quiz,receipt}=a.send(choose(v,choice)),note=quiz.note[question];
   assert.equal(receipt.correct,round===3);assert.equal(quiz.first,0);
   assert.equal(quiz.solved,round===3?question+1:0);
   assert.equal(note.solved,round===3);
   if(round===3){assert.equal(note.answer,answer);assert.equal('hint' in note,false);}
   else{assert.ok(note.hint);assert.equal('answer' in note,false);assert.equal('why' in note,false);}
  }
 }
 const v=a.read();assert.deepEqual([v.total,v.solved,v.first,v.turn,v.next,v.ticket],[6,6,0,18,null,null]);
 assert.deepEqual(v.done.map(r=>r.question),[0,1,2,3,4,5,0,1,2,3,4,5,0,1,2,3,4,5]);
});

test('绿洲图谜 HTTP · 同时两次确认仅记一笔，丢包 GET 核单，换站重登返回最新答卷及旧单',async t=>{
 const x=game(t),a=x.player('红枣');
 const initial=(await a.http()).quiz,q=choose(initial,1);
 const [first,retry]=await Promise.all([a.http(q),a.http(q)]);
 assert.deepEqual(first,{quiz:a.read(),receipt:{...q,correct:true,at:x.now()},replayed:false});
 assert.deepEqual(retry,{...first,replayed:true});
 assert.deepEqual((await a.http()).quiz.done,[first.receipt]);
 no(()=>a.send({...q,requestId:randomUUID()}),'STALE');
 no(()=>a.send({...q,choice:0}),'CONFLICT');
 no(()=>a.send({...q,requestId:q.requestId.replaceAll('-','')}),'CONFLICT');
 const second=choose(a.read(),0);
 await a.http(second,401,'',a.login);assert.equal(a.read().turn,1);no(()=>a.send(second),'STALE');
 const late=choose(a.read(),1);a.enter('oasis',33);no(()=>a.send(late),'ROOM');
 const changed=choose(a.read(),2,randomUUID().replaceAll('-',''));
 x.pause(true);await a.http(changed,503);assert.equal(a.read().turn,1);x.pause(false);
 const fresh=await a.http(changed);assert.equal(fresh.quiz.turn,2);assert.equal(fresh.quiz.first,2);
 x.pause(true);const replay=await a.http(q);
 assert.deepEqual(replay,{quiz:fresh.quiz,receipt:first.receipt,replayed:true});
 assert.deepEqual(x.notices,[]);
});

test('绿洲图谜 · 非本人、公区外、重进绿洲旧票、伪进度和夹带装备请求均拒绝',async t=>{
 const x=game(t),a=x.player('梨花'),b=x.player('云朵'),q=choose(a.read(),1);
 for(const changes of [{owner:1234567},{scene:'coffee'},{server:0},{turn:18},{question:6},{choice:'1'},
  {choice:3},{confirmed:false},{requestId:'a'},{itemId:'10161'},{claim:true},{correct:true},{action:'pickup'},{ticket:'x'}])
  no(()=>a.send({...q,...changes}),'FORM');
 no(()=>b.send(q),'ROOM');no(()=>b.send({...q,owner:b.account}),'STALE');
 await a.http(null,400,'?owner='+b.account);await a.http(q,400,'?grant=1');
 for(const patch of [{scene:'mirrorOasis'},{server:2},{owner:a.account},{teamId:7},{online:false},{authenticated:false},{oasisVisit:null}]){
  const live=x.online.get(a.account);x.online.set(a.account,{...live,...patch});
  no(()=>a.read(),'ROOM');no(()=>a.send(q),'ROOM');x.online.set(a.account,live);
 }
 a.enter('6');no(()=>a.read(),'ROOM');no(()=>a.send(q),'ROOM');
 a.enter();no(()=>a.send(q),'STALE');assert.deepEqual(a.read().done,[]);
});

test('绿洲图谜 · 写入中断全笔回滚，重建仍可续答，异常题序不能继续',t=>{
 const db=new DatabaseSync(':memory:');t.after(()=>db.close());
 const account='7856123',ctx={sessionId:randomUUID()},visit=randomUUID();
 db.exec("CREATE TABLE users(account TEXT PRIMARY KEY);INSERT INTO users VALUES('7856123');");
 function transaction(fn){
  db.exec('BEGIN IMMEDIATE');
  try{const value=fn();db.exec('COMMIT');return value;}catch(e){db.exec('ROLLBACK');throw e;}
 }
 const open=()=>createOasisHatQuiz({db,transaction,now:()=>12345678,
  requireProfile:()=>({account,scene:'oasis',server:1}),getLiveActor:()=>({scene:'oasis',server:1,oasisVisit:visit})});
 let store=open();
 const read=()=>store.getOasisHatQuiz(account,ctx).quiz,send=b=>store.answerOasisHatQuiz(account,b,ctx);
 const initial=read(),q=choose(initial,1);
 db.exec("CREATE TRIGGER stop AFTER INSERT ON oasis_hat_answers BEGIN SELECT RAISE(ABORT,'test rollback'); END;");
 assert.throws(()=>send(q),/test rollback/);db.exec('DROP TRIGGER stop');assert.deepEqual(read(),initial);
 const played=send(q);
 store=open();
 const changes=()=>db.prepare('SELECT total_changes() AS n').get().n,n=changes();
 assert.deepEqual(read(),played.quiz);assert.deepEqual(send(q),{...played,replayed:true});assert.equal(changes(),n);
 db.exec('UPDATE oasis_hat_answers SET turn=1');
 no(()=>read(),'DATA');no(()=>send(q),'DATA');
});
