import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {Readable} from 'node:stream';
import {DatabaseSync} from 'node:sqlite';
import {createApi} from '../server/api.mjs';
import {createStore,defaultProfile} from '../server/store.mjs';
import {createProfessionStore} from '../server/profession-store.mjs';
import {wornMedal} from '../server/medals-store.mjs';

const answers={
  diet:['greens','fish','rice'],wash:['scrape','rinse','scrub','flush','dry'],
  cut:['2','4','1','3'],grain:['bean','wheat','corn','rice','millet']
};
const skills=Object.keys(answers);
const exercise=(skill,steps=answers[skill])=>({action:'chefPractice',skill,steps});
const book=v=>v.professions.chefBook.completed;
const medals=v=>v.wall.rows.filter(m=>m.source==='chefBook');
const id=skill=>'chef-'+skill;

function setup(t){
  let time=Date.UTC(2026,11,21,5),serial=7051000;
  const actors=new Map(),now=()=>time,notifications=[];
  const store=createStore({filename:':memory:',now,accountNumber:()=>String(++serial),
    getLiveActor:(a,c)=>actors.get(a)?.sessionId===c?.sessionId?actors.get(a):null});
  t.after(()=>store.close());
  function player(name){
    const {account}=store.createUser({name,passwordHash:'scrypt$chef-book-test'});
    const ctx=store.createSession(account);
    function visit(server){
      store.savePosition(account,{scene:'1',server,visitOwner:''});
      actors.set(account,{scene:'1',server,sessionId:ctx.sessionId});
    }
    visit(1);
    const wall=()=>store.getMedals(account,ctx);
    const command=(action,skill)=>({action,id:id(skill),requestId:randomUUID(),ticket:wall().wall.ticket});
    return {account,ctx,visit,wall,command,learn:b=>store.professionAction(account,b),
      read:()=>store.getProfessions(account),act:b=>store.medalsAction(account,b,ctx)};
  }
  const api=createApi({store,now,rateLimits:false,onProfile:p=>notifications.push(p)});
  async function call(p,path,body,status=200){
    const bytes=Buffer.from(JSON.stringify(body??{}));
    const req=Object.assign(Readable.from([bytes]),{url:'/api/'+path,method:body?'POST':'GET',
      socket:{remoteAddress:'127.0.0.1'},headers:{host:'local.invalid',origin:'http://local.invalid',
        'content-type':'application/json','content-length':String(bytes.length),
        ...(p?{cookie:'box_session='+p.ctx.token}:{})}});
    let code,data;
    await api(req,{writeHead(n){code=n;},end(bytes){data=JSON.parse(bytes);this.writableEnded=true;}});
    assert.equal(code,status,data.message);
    return data;
  }
  return {store,actors,call,notifications,a:player('小厨师'),b:player('小食客'),tick:ms=>time+=ms};
}

test('宝典 · 接口只收本人完整实操，任意顺序学四项，失联重读和重做不碰个人资料',async t=>{
  const {call,a,b,notifications,store}=setup(t),path='professions/action';
  const state=await call(a,'professions'),empty=a.wall().wall.ticket;
  assert.deepEqual(book(state),[]);
  await call(null,path,exercise('cut'),401);
  await call(a,path,{...exercise('wash'),account:b.account},400);
  await call(a,path,{action:'start',courseId:'chef-food',steps:[]},400);
  for(const skill of skills.toReversed()){
    const input=exercise(skill);
    const saved=await call(a,path,input);
    assert.equal(saved.replayed,false);
    assert.equal(saved.professions.owner.account,a.account);
    assert.deepEqual(book(saved),skills.slice(skills.indexOf(skill)));
    const fresh=await call(a,'professions');
    assert.deepEqual({...fresh,professions:{...fresh.professions,chefBook:{completed:[]}}},state);
    const replay=await call(a,path,exercise(skill,skill==='wash'?input.steps:input.steps.toReversed()));
    assert.equal(replay.replayed,true);
    assert.deepEqual(replay.professions,fresh.professions);
  }
  assert.deepEqual(notifications,[]);
  assert.notEqual(a.wall().wall.ticket,empty);
  assert.deepEqual(book(b.read()),[]);
  assert.equal(a.read().profile.inventory.medals,undefined);
  assert.equal(store.getMissions(a.account).missions.medalCount,0);
  assert.equal(JSON.stringify(store.getPublicPlayer(b.account,a.account)).includes('chefBook'),false);
  a.visit(20);
  assert.deepEqual(book(a.read()),skills);
  assert.equal(a.learn(exercise('diet')).replayed,true);
});

test('宝典 · 错序、缺项、重复、额外项和非字符串均不计，已掌握也核对整份答案',t=>{
  const {a,actors}=setup(t);
  actors.clear(); // 公民的职业练习不要求在特定房间或登记身份。
  const bad=[exercise('wash',answers.wash.toReversed()),exercise('diet',['fish','fish','rice']),
    exercise('diet','rice,fish,greens'),exercise('cut',[1,2,3,4]),exercise('grain',['bean','wheat','corn','rice',null]),
    exercise('cut',['1','2','3',['4']]),exercise('diet',['fish','rice',' greens']),exercise('cut',['1','2',,'4']),
    exercise('grain',[...answers.grain,'salt']),exercise('cut',['1','2','3']),exercise('bad',[]),
    exercise('constructor',[]),exercise(['diet'],answers.diet),{action:'chefPractice',skill:'diet'},
    {action:'chefPractice',steps:answers.wash}];
  const check=()=>{
    const before=a.read();
    for(const b of bad)assert.throws(()=>a.learn(b),{code:'CHEF_PRACTICE'});
    for(const field of ['completed','lesson','courseId','continuous','requestId','ticket','medal','choice'])
      assert.throws(()=>a.learn({...exercise('diet'),[field]:true}),{code:'UNKNOWN_FIELD'});
    assert.deepEqual(a.read(),before);
  };
  check();
  for(const skill of skills)a.learn(exercise(skill));
  check();
});

test('宝典 · 先练后领，领用分开。旧票、跨站、掉线重放、公开展示和勋章计数',async t=>{
  const {store,call,a,b}=setup(t);
  const names=['不偏食勋章','洗碗高手勋章','小李飞刀勋章','五谷丰登勋章'];
  const card=()=>store.getPublicPlayer(b.account,a.account).user.progress.medals??[];
  const shelf=a.wall(),rows=shelf.wall.rows,arcade=rows.filter(m=>m.source==='minigame');
  assert.equal(arcade.length,6);
  assert.equal(rows.at(-1).id,'cap-space');
  assert.deepEqual(rows.slice(-7,-1),arcade);
  assert.deepEqual(rows.slice(-11,-7),medals(shelf));
  assert.deepEqual(medals(shelf).map(m=>m.name),names);
  const original=a.read();
  let worn='';
  for(const [i,skill] of skills.entries()){
    const stale=a.command('claim',skill);
    assert.throws(()=>a.act(stale),{code:'MEDAL_CLAIM'});
    a.learn(exercise(skill));
    const wall=await call(a,'medals');
    assert.deepEqual(medals(wall).map(m=>[m.skill,m.id,m.name,m.eligible,m.owned]),
      skills.map((s,j)=>[s,id(s),names[j],j<=i,j<i]));
    assert.throws(()=>a.act(stale),{code:'MEDAL_STALE'});
    assert.throws(()=>a.act(a.command('wear',skill)),{code:'MEDAL_WEAR'});
    assert.throws(()=>b.act(b.command('claim',skill)),{code:'MEDAL_CLAIM'});
    const wrong=a.command('claim',skill);
    a.visit(i+2);
    assert.throws(()=>a.act(wrong),{code:'MEDAL_STALE'});
    const input=a.command('claim',skill);
    const saved=await call(a,'medals/action',input);
    assert.equal(saved.wall.worn,worn);
    assert.equal(saved.replayed,false);
    a.learn(exercise(skill));
    const again=a.act(input);
    assert.equal(again.replayed,true);
    assert.deepEqual(again.receipt,saved.receipt);
    assert.throws(()=>a.act({...input,action:'wear'}),{code:'MEDAL_CONFLICT'});
    assert.throws(()=>a.act(a.command('claim',skill)),{code:'MEDAL_CLAIM'});
    assert.deepEqual(saved.profile.inventory.medals,skills.slice(0,i+1).map(id));
    const dressed=a.act(a.command('wear',skill));
    worn=id(skill);
    assert.equal(wornMedal(dressed.profile),worn);
    assert.deepEqual(card().filter(m=>m.worn),[{id:worn,name:names[i],worn:true}]);
    assert.equal(store.getMissions(a.account).missions.medalCount,i+1);
  }
  assert.equal(a.act(a.command('remove','grain')).wall.worn,'');
  assert.equal(store.getMedalRanking(a.account,a.ctx).ranking.mine.count,4);
  assert.equal(card().some(m=>m.worn),false);
  assert.equal(a.read().profile.coins,original.profile.coins);
  assert.deepEqual(a.read().professions.careers,original.professions.careers);
});

test('宝典 · 九步五十节旧课全部学完，只解锁爱吃饭。零活力和进行中的课也能练',t=>{
  const {store,a,b,tick}=setup(t);
  const courses=store.professionCatalog().courses.filter(c=>c.professionId==='chef');
  for(const p of [a,b]){
    let count=0;
    for(const c of courses)for(let k=0;k<c.total;k++){
      const {session}=p.learn({action:'start',courseId:c.id,continuous:true});
      if(p===b&&count===19){
        const saved=b.read();
        assert.equal(saved.professions.vitality.value,0);
        b.learn(exercise('cut'));
        assert.deepEqual(b.read(),{...saved,professions:{...saved.professions,chefBook:{completed:['cut']}}});
      }
      tick(p===b&&count<19?session.readyAt-session.startedAt:180000);
      p.learn({action:'finish',sessionId:session.id});
      count++;
    }
    assert.equal(count,50);
  }
  assert.deepEqual(a.wall().wall.rows.filter(r=>r.eligible).map(r=>r.id),['career-chef']);
  assert.deepEqual(book(a.read()),[]);
  assert.deepEqual(book(b.read()),['cut']);
  for(const skill of skills)assert.throws(()=>a.act(a.command('claim',skill)),{code:'MEDAL_CLAIM'});
  const old=a.act({action:'claim',id:'career-chef',requestId:randomUUID(),ticket:a.wall().wall.ticket});
  assert.deepEqual(old.profile.inventory.medals,['career-chef']);
  assert.equal(a.read().profile.coins,3486);
});

test('宝典 · 内存旧库原进度保留，写入中断整体回滚，重建服务后仅保留首次完成时间',t=>{
  const db=new DatabaseSync(':memory:');
  t.after(()=>db.close());
  const account='7051280',p=defaultProfile(account,'小帮工');
  const run=(q,...args)=>db.prepare(q).run(...args),one=(q,...args)=>db.prepare(q).get(...args);
  db.exec(`PRAGMA foreign_keys=ON;
    CREATE TABLE users(account TEXT PRIMARY KEY);
    CREATE TABLE profession_progress(account TEXT,course_id TEXT,completed INTEGER,paid_at INTEGER,finished_at INTEGER,PRIMARY KEY(account,course_id));`);
  run('INSERT INTO users VALUES(?)',account);
  run("INSERT INTO profession_progress VALUES(?,'chef-food',10,100,200)",account);
  let time=2000000000000,interrupt=false;
  const open=()=>createProfessionStore({db,one,run,now:()=>time,requireProfile:()=>p,
    persist:()=>assert.fail('宝典练习不应重写人物资料'),transaction:fn=>{
      db.exec('BEGIN IMMEDIATE');
      try{const data=fn();if(interrupt)throw Error('中断');db.exec('COMMIT');return data;}
      catch(e){db.exec('ROLLBACK');throw e;}
    }});
  let s=open();
  assert.deepEqual(book(s.getProfessions(account)),[]);
  interrupt=true;
  assert.throws(()=>s.professionAction(account,exercise('wash')),/中断/);
  interrupt=false;
  assert.deepEqual(book(s.getProfessions(account)),[]);
  const first=time;
  s.professionAction(account,exercise('wash'));
  time+=40000;s=open();
  assert.deepEqual(book(s.getProfessions(account)),['wash']);
  assert.equal(s.professionAction(account,exercise('wash')).replayed,true);
  assert.equal(one('SELECT learned_at FROM chef_book').learned_at,first);
  assert.equal(one('SELECT completed FROM profession_progress').completed,10);
  assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[]);
});
