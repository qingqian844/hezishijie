import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {Readable} from 'node:stream';
import {createStore} from '../server/store.mjs';
import {createApi} from '../server/api.mjs';
import {createCoffeeQuiz} from '../server/coffee-quiz.mjs';

const answers=[1,0,2,1,2,0];
const names=['抱抱兔','伊妹妹','包一笼','阿瓜','克拉妈妈','七大大'];
const no=(fn,code)=>assert.throws(fn,{code:'COFFEE_QUIZ_'+code});
function choose({account:owner,scene,server,turn,next:question,ticket},choice){
  return {owner,scene,server,turn,question,choice,ticket,requestId:randomUUID(),confirmed:true};
}

// In-memory store and in-process HTTP messages. No listener, temp files or saved users.
function setup(t){
  let serial=7650800,paused=false;
  const live=new Map(),notices=[],now=()=>Date.UTC(2026,11,8,14);
  const store=createStore({filename:':memory:',now,accountNumber:()=>String(++serial),isDeploymentDraining:()=>paused,
    getLiveActor:(a,ctx)=>live.get(a)?.sessionId===ctx?.sessionId?live.get(a):null});
  t.after(()=>store.close());
  const api=createApi({store,now,rateLimits:false,onProfile:p=>notices.push(p)});
  function player(name){
    const {account}=store.createUser({name,passwordHash:'scrypt$coffee-quiz-test'});
    const ctx=store.createSession(account);
    function enter(scene='coffee',server=1,visitOwner=''){
      store.savePosition(account,{scene,server,visitOwner});
      live.set(account,{scene,server,owner:visitOwner,sessionId:ctx.sessionId});
    }
    enter();
    const read=()=>store.getCoffeeQuiz(account,ctx).quiz;
    const send=b=>store.answerCoffeeQuiz(account,b,ctx);
    return {account,ctx,enter,read,send,pick:n=>choose(read(),n)};
  }
  async function http(p,body,status=200,suffix='',between){
    const bytes=Buffer.from(JSON.stringify(body??{}));
    async function* parts(){yield bytes.subarray(0,1);between?.();yield bytes.subarray(1);}
    const req=Object.assign(Readable.from(parts()),{
      method:body?'POST':'GET',url:'/api/coffee-quiz'+(body?'/answer':'')+suffix,socket:{remoteAddress:'127.0.0.1'},
      headers:{host:'local.invalid',origin:'http://local.invalid',cookie:p?'box_session='+p.ctx.token:'',
        'content-type':'application/json','content-length':String(bytes.length)}
    });
    let code,data;
    await api(req,{writeHead(n){code=n;},end(raw){data=JSON.parse(raw);this.writableEnded=true;}});
    assert.equal(code,status,data?.message);
    return data;
  }
  return {store,live,notices,now,player,http,pause:v=>paused=v};
}

test('人物猜猜猜 · 六位人物各解一次，不影响十一月原答卷、咖啡馆 24 点牌局或个人资产',t=>{
  const {store,player,notices}=setup(t),a=player('星子'),b=player('秋叶');
  const {account,ctx}=a;
  a.enter('5',33);
  const legacy=store.weekendAnswer(account,{owner:account,scene:'5',server:33,turn:0,
    question:0,choice:1,requestId:randomUUID()},ctx).weekend;
  assert.equal(legacy.program.length,3);assert.equal(legacy.current.title,'盒子猜谜');
  a.enter('coffee',12);
  const {profile,desk}=store.point24Action(account,{action:'deal',requestId:randomUUID()},ctx);
  assert.ok(desk.round);
  const blank=a.read();
  assert.deepEqual(blank,a.read());assert.deepEqual(blank.done,[]);
  assert.deepEqual(blank.note.slice(1),Array(5).fill(null));
  assert.deepEqual(Object.keys(blank.note[0]).sort(),['options','solved','text','tries']);
  assert.match(blank.ticket,/^[a-f0-9]{32}$/);
  for(const [i,n] of answers.entries()){
    const before=a.read(),opts=before.note[i].options;
    assert.equal(before.next,i);assert.equal(new Set(opts).size,3);assert.equal(opts[n],names[i]);
    const body=choose(before,n),{quiz,receipt,replayed}=a.send(body);
    assert.equal(replayed,false);assert.deepEqual(receipt,quiz.done[i]);assert.equal(receipt.correct,true);
    assert.deepEqual([quiz.turn,quiz.solved,quiz.first],[i+1,i+1,i+1]);
    assert.equal(quiz.note[i].answer,n);assert.ok(quiz.note[i].why);assert.ok(!('hint' in quiz.note[i]));
    assert.notEqual(before.ticket,quiz.ticket);assert.ok(!JSON.stringify(quiz).includes(ctx.sessionId));
  }
  const final=a.read();
  assert.deepEqual([final.next,final.ticket],[null,null]);
  no(()=>a.send(choose(blank,0)),'END');
  assert.deepEqual(store.getPoint24(account,ctx),{profile,desk});assert.deepEqual(notices,[]);
  assert.equal(b.read().turn,0);assert.ok(final.done.every(r=>r.owner===account));
  a.enter('5',33);assert.deepEqual(store.getWeekends(account,ctx).weekend,legacy);
  a.enter('coffee',12);assert.deepEqual(a.read(),final);
});

test('人物猜猜猜 · 先做六题，错题轮回，最多十八次，订正不重算首答',t=>{
  const a=setup(t).player('小满');
  let original;
  for(let round=1;round<=3;round++)for(const [i,n] of answers.entries()){
    const v=a.read(),choice=(n+round)%3;
    assert.equal(v.next,i);
    if(round>1)no(()=>a.send(choose(v,v.note[i].tries[0])),'REPEAT');
    const q=choose(v,choice),{quiz,receipt}=a.send(q);
    original??=q;
    const note=quiz.note[i];
    assert.equal(quiz.first,0);assert.equal(note.tries.length,round);assert.equal(receipt.correct,round===3);
    if(round<3){assert.ok(note.hint);assert.ok(!('answer' in note)&&!('why' in note));}
    else{assert.equal(note.answer,n);assert.equal(note.solved,true);}
  }
  const end=a.read();
  assert.deepEqual([end.turn,end.first,end.solved,end.ticket,end.next],[18,0,6,null,null]);
  assert.deepEqual(a.send(original),{quiz:end,receipt:end.done[0],replayed:true});
});

test('人物猜猜猜 · 限本人同步一楼，拒绝冒名、作客、组队、伪进度、重复选项和过期票',t=>{
  const {player,live,store,pause}=setup(t),a=player('阿雨'),b=player('月月'),q=a.pick(1);
  for(const data of [null,[],{},'0'])no(()=>a.send(data),'FORM');
  for(const patch of [{owner:1234567},{scene:'coffee2'},{server:0},{server:'1'},{server:121},{turn:-1},
    {question:6},{choice:true},{choice:'1'},{choice:1.5},{choice:3},{correct:true},{ticket:null},
    {requestId:'bad'},{confirmed:false},{confirmed:undefined},{coins:50},{first:6}])
    no(()=>a.send({...q,...patch}),'FORM');
  no(()=>b.send(q),'ROOM');
  no(()=>store.getCoffeeQuiz(a.account,{}),'ROOM');
  no(()=>store.answerCoffeeQuiz(a.account,q,b.ctx),'ROOM');
  for(const patch of [{turn:1},{question:2},{ticket:b.read().ticket}])no(()=>a.send({...q,...patch}),'STALE');
  const here=live.get(a.account);
  for(const change of [{owner:a.account},{owner:b.account},{teamId:1},{scene:'coffee2'},{server:20},{sessionId:'gone'}]){
    live.set(a.account,{...here,...change});no(a.read,'ROOM');no(()=>a.send(q),'ROOM');
  }
  a.enter('coffee2');no(a.read,'ROOM');
  a.enter('coffee',1,b.account);no(a.read,'ROOM');
  a.enter();pause(true);no(()=>a.send(q),'PAUSE');pause(false);
  assert.equal(a.read().turn,0);a.send(q);
  no(()=>a.send({...q,requestId:randomUUID()}),'STALE');
  for(const change of [{choice:2},{server:3},{requestId:q.requestId.replaceAll('-','')}])
    no(()=>a.send({...q,...change}),'CONFLICT');
  a.enter('coffee2');no(()=>a.send(q),'ROOM');
});

test('人物猜猜猜 HTTP · 重复点击、断线核单、重登换站、迟到的旧请求和读取中退出',async t=>{
  const {player,store,http,pause,notices,now}=setup(t),a=player('小溪');
  await http(null,null,401);await http(a,null,400,'?owner=7650802');
  const q=choose((await http(a)).quiz,0);
  await http(a,q,400,'?coins=1');
  const both=await Promise.all([http(a,q),http(a,q)]);
  assert.deepEqual(both.map(r=>r.replayed).sort(),[false,true]);
  const original={...q,at:now(),correct:false};
  assert.deepEqual((await http(a)).quiz.done,[original]);
  assert.deepEqual(both[1].receipt,original);
  const stale=a.pick(0);
  Object.assign(a.ctx,store.createSession(a.account));a.enter();
  assert.equal((await http(a,stale,409)).code,'COFFEE_QUIZ_STALE');
  const other=a.pick(0);a.enter('coffee',12);
  assert.equal((await http(a,other,409)).code,'COFFEE_QUIZ_ROOM');
  const late=a.pick(1),fresh=await http(a,a.pick(0));
  await http(a,late,409);
  assert.deepEqual([fresh.quiz.server,fresh.quiz.first,fresh.quiz.turn],[12,1,2]);
  pause(true);
  assert.deepEqual(await http(a,q),{quiz:fresh.quiz,receipt:original,replayed:true});
  pause(false);
  const held=a.pick(2);
  await http(a,held,401,'',()=>store.deleteSession('box_session='+a.ctx.token));
  Object.assign(a.ctx,store.createSession(a.account));a.enter();
  assert.equal((await http(a)).quiz.turn,2);assert.deepEqual(notices,[]);
});

test('人物猜猜猜 · 入库后掉线回滚，重建服务对象保留原单，坏题序拒绝继续',t=>{
  const db=new DatabaseSync(':memory:');t.after(()=>db.close());
  const account='7589555',ctx={sessionId:'quiz-memory-only'},profile={account,server:12,scene:'coffee'};
  db.exec("CREATE TABLE users(account TEXT PRIMARY KEY);INSERT INTO users VALUES('7589555');");
  let drop=false;
  const create=()=>createCoffeeQuiz({db,now:()=>123,requireProfile:()=>profile,
    getLiveActor:()=>drop&&db.prepare('SELECT count(*) n FROM coffee_quiz_answers').get().n?null:profile,
    transaction:fn=>{db.exec('BEGIN');try{const r=fn();db.exec('COMMIT');return r;}catch(e){db.exec('ROLLBACK');throw e;}}});
  const x=create(),v=x.getCoffeeQuiz(account,ctx).quiz,body=choose(v,0);
  drop=true;no(()=>x.answerCoffeeQuiz(account,body,ctx),'ROOM');
  drop=false;assert.deepEqual(x.getCoffeeQuiz(account,ctx).quiz,v);
  const saved=x.answerCoffeeQuiz(account,body,ctx);
  const y=create();
  assert.deepEqual(y.answerCoffeeQuiz(account,body,ctx),{...saved,replayed:true});
  db.exec('UPDATE coffee_quiz_answers SET question=4');
  no(()=>y.getCoffeeQuiz(account,ctx),'DATA');no(()=>y.answerCoffeeQuiz(account,body,ctx),'DATA');
  assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[]);
});
