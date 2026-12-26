import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {join} from 'node:path';
import {readFileSync,statSync} from 'node:fs';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';
import {createGuideDesk} from '../server/guide-desk.mjs';
import {reviewDesk} from '../scripts/review-guide-desk.mjs';

const no=(fn,code)=>assert.throws(fn,{code:'GUIDES_'+code});
const cards=(topic='rush',order=[2,0,3])=>({since:1,time:2,skill:0,topic,kind:'cards',order});
const essay={since:2,time:0,skill:1,topic:'course',kind:'own',title:'记住第三关',
  text:'没有宝宝可以先去领蛋，孵出来再去试炼场。\n比赛日打赢第三关能得六十个勇气之翼。'};
function setup(t){
  let paused=false;
  const x=sceneActivity(t,{isDeploymentDraining:()=>paused});
  const {store,now,filename,player}=x;
  const a=player('小野栗','book'),b=player('青梨','book');b.visit('book',20);
  const read=(p=a)=>store.getGuideDesk(p.account,p.context).guides;
  const send=(q,p=a)=>store.guideDeskAction(p.account,q,p.context);
  function make(action,form,p=a){
    const {version,server,scene}=read(p);
    return {action,owner:p.account,version,scene,server,requestId:randomUUID(),confirmed:true,...(form?{form}:{})};
  }
  const act=(action,form,p=a)=>send(make(action,form,p),p);
  const review=(mode,id,path)=>reviewDesk(filename,mode,id,path,now);
  const id=()=>review('list').split(' ')[2];
  return {...x,a,b,read,send,make,act,review,id,pause:v=>paused=v};
}

test('攻略团 · 三场第五季试写稿只收正确的三段，错误有提示，不把采粉计分当史料',t=>{
  const {a,b,db,read,act,player}=setup(t);
  const c=player('小枇杷','book');
  for(const [p,topic,order,keyword]of [[a,'rush',[2,0,3],'十二个'],[b,'course',[1,3,0],'六十个'],[c,'pollen',[0,2,1],'还待核实']]){
    const x=read(p);
    assert.equal(x.version,0);assert.equal(x.number,null);assert.equal(x.claim,null);
    const row=x.topics[topic];
    assert.equal(row.parts.length,4);assert.equal(row.key,undefined);assert.equal(row.clues,undefined);
    no(()=>act('claim',null,p),'PRIZE');
    for(let i=0;i<3;i++){
      const attempt=order.slice();attempt[i]=[0,1,2,3].find(n=>!order.includes(n));
      assert.throws(()=>act('apply',cards(topic,attempt),p),{code:'GUIDES_ORDER',message:new RegExp('第'+(i+1)+'段')});
    }
    assert.deepEqual(read(p),x);
    const before=p.profile(),r=act('apply',cards(topic,order),p).guides;
    assert.equal(r.state,'accepted');assert.ok(r.sample.text.includes(keyword));
    assert.deepEqual(p.profile(),before);assert.equal(r.version,1);
    no(()=>act('save',cards(),p),'LOCKED');no(()=>act('apply',essay,p),'LOCKED');
  }
  assert.equal(db.prepare('SELECT count(*) n FROM guide_desk_actions').get().n,3);
  assert.equal(db.prepare('SELECT count(*) n FROM sports_wings').get().n,0);
});

test('攻略团 · 可存半份练笔，换站后修改，旧单只核对，清除后不重现旧字',t=>{
  const {a,b,read,act,send,make,pause,db}=setup(t);
  const half=cards('pollen',[0]),q=make('save',half),other=make('apply',cards());
  const r=send(q);assert.equal(r.guides.state,'draft');assert.equal(r.guides.form.order.length,1);
  no(()=>send(other),'STALE');no(()=>act('apply',half),'ORDER');
  assert.equal(read(b).form,null);
  a.visit('book',33);assert.deepEqual(read().form,half);no(()=>send(q),'ROOM');
  const draft=act('save',essay);assert.equal(draft.guides.sample.text,essay.text);
  assert.equal(draft.guides.number,r.guides.number);assert.equal(draft.guides.sample.title,essay.title);
  assert.equal(act('clear').guides.state,'withdrawn');assert.equal(read().form,null);
  no(()=>act('clear'),'EMPTY');a.visit('book',1);pause(true);
  assert.deepEqual(send(q).receipt,r.receipt);assert.equal(send(q).guides.sample,null);
  no(()=>act('apply',essay),'PAUSE');pause(false);
  const log=db.prepare('SELECT * FROM guide_desk_actions').all();
  assert.ok(!JSON.stringify(log).includes(essay.title));assert.equal(log.length,3);
});

test('攻略团 · 手写报名稿仅本人可看，退回和撤回使旧待审号失效，批准后才能领帽',t=>{
  const {a,b,db,read,make,send,act,tmp,review,id}=setup(t);
  const filed=act('apply',essay);
  assert.equal(filed.guides.state,'pending');
  assert.equal(filed.guides.submission,undefined);assert.ok(!review('list').includes(essay.text));
  assert.ok(!JSON.stringify(read(b)).includes(essay.title));
  const first=id(),file=join(tmp,'preview.txt');
  assert.throws(()=>review('preview',first,join(tmp,'out.html')));
  review('preview',first,file);assert.ok(readFileSync(file,'utf8').includes(essay.text));
  assert.equal(statSync(file).mode&0o077,0);assert.throws(()=>review('preview',first,file));
  no(()=>act('claim'),'PRIZE');no(()=>act('apply',cards()),'LOCKED');no(()=>act('save',essay),'LOCKED');
  act('clear');assert.throws(()=>review('approve',first));
  act('apply',essay);const second=id();assert.notEqual(second,first);
  review('reject',second);assert.equal(read().state,'declined');assert.equal(read().form,null);
  assert.throws(()=>review('approve',second));
  act('apply',essay);const third=id(),drop=make('clear'),old=read();
  db.exec("CREATE TRIGGER hold BEFORE UPDATE ON guide_desks BEGIN SELECT RAISE(ABORT,'暂缓审稿');END");
  assert.throws(()=>review('approve',third),/暂缓审稿/);assert.deepEqual(read(),old);
  db.exec('DROP TRIGGER hold');review('approve',third);no(()=>send(drop),'STALE');
  assert.equal(read().state,'accepted');assert.throws(()=>review('reject',third));
  assert.equal(read().sample.text,essay.text);assert.equal(a.profile().inventory.caps.length,0);
  act('clear');assert.equal(read().state,'accepted');assert.equal(read().sample,null);
  assert.equal(act('claim').receipt.hat,'10262');no(()=>act('apply',essay),'LOCKED');
});

test('攻略团 · 书屋和站台须一致，表单不能夹带奖励、账号或选拔结果',t=>{
  const {a,b,actors,db,send,make,store,act}=setup(t);
  const q=make('apply',cards());
  for(const patch of [{server:'1'},{version:-1},{scene:'1'},{owner:2},{confirmed:1},{state:'accepted'},
    {action:'approve'},{action:'clear'},{item:'10262'},{requestId:'bad'},{contact:'x'}])no(()=>send({...q,...patch}),'FORM');
  for(const patch of [{time:null},{skill:'0'},{since:-1},{topic:'constructor'},{kind:'other'},
    {order:[0,0]},{order:[4]},{order:[1,2,0,3]},{order:[0,1,'3']},{title:'多余的'},{owner:b.account}])
    no(()=>act('apply',{...cards(),...patch}),'FORM');
  for(const title of ['请联系１２３ ４５６７','盒号abc','来信x＠site.cn','请看www．abc.cn'])no(()=>act('apply',{...essay,title}),'TEXT');
  assert.throws(()=>act('apply',{...essay,text:'太短'}),{code:'STORY_TEXT'});
  no(()=>send({...q,owner:b.account}),'ROOM');no(()=>send({...q,server:3}),'ROOM');
  no(()=>store.guideDeskAction(a.account,q,{}),'ROOM');
  const live=actors.get(a.account);
  for(const [k,v]of [['owner',b.account],['teamId',7],['server',20],['scene','1']]){
    const old=live[k];live[k]=v;no(()=>send(q),'ROOM');live[k]=old;
  }
  a.visit('1',1);no(()=>send(q),'ROOM');a.visit('book',1);
  assert.equal(db.prepare('SELECT count(*) n FROM guide_desks').get().n,0);
  send(q);no(()=>send({...q,form:essay}),'CONFLICT');
  no(()=>send({...q,requestId:q.requestId.replaceAll('-','')}),'CONFLICT');
});

test('攻略团 · 写收据失败回滚整笔，重试和再次打开不重领',t=>{
  const {a,db,make,act,send,read}=setup(t);
  act('apply',cards());
  const take=make('claim'),old=a.profile();
  db.exec("CREATE TRIGGER stop_pay BEFORE INSERT ON guide_desk_actions BEGIN SELECT RAISE(ABORT,'领帽中断');END");
  assert.throws(()=>send(take),/领帽中断/);assert.deepEqual(a.profile(),old);assert.equal(read().claim,null);
  db.exec('DROP TRIGGER stop_pay');
  const got=send(take);assert.equal(got.receipt.kept,false);assert.deepEqual(got.guides.claim,got.receipt);
  assert.deepEqual(got.profile.inventory.caps,[['10262','攻略团帽',0,'Infinity']]);
  assert.equal(got.profile.revision,old.revision+1);assert.equal(got.profile.coins,old.coins);
  assert.deepEqual(got.profile.outfit,old.outfit);
  assert.equal(send(take).replayed,true);no(()=>act('claim'),'PRIZE');act('clear');
  assert.deepEqual(send(take).receipt,got.receipt);assert.equal(send(take).guides.form,null);
  a.visit('book',20);assert.deepEqual(read().claim,got.receipt);
});

test('攻略团 · 寄售和旧背包中已有同款时保留原帽，满背包等腾位后再领',t=>{
  const {a,db,actors,now,act,make,read}=setup(t);
  act('apply',cards());
  const copy=(reserved,full=false)=>createGuideDesk({db,now,requireProfile:()=>{
    const p=a.profile();if(full)p.inventory.caps=Array.from({length:10000},(_,i)=>['h'+i,'帽子']);return p;
  },getLiveActor:k=>actors.get(k),reserved,
  transaction:fn=>{db.exec('BEGIN');try{return fn();}finally{db.exec('ROLLBACK');}}});
  const run=desk=>desk.guideDeskAction(a.account,make('claim'),a.context);
  assert.equal(run(copy((owner,id)=>owner===a.account&&id==='10262')).receipt.kept,true);
  no(()=>run(copy(()=>false,true)),'FULL');assert.equal(read().claim,null);
  db.prepare("UPDATE users SET profile=json_set(profile,'$.inventory.caps',json(?)) WHERE account=?")
    .run(JSON.stringify([[10262,'原来的攻略团帽',0,'Infinity']]),a.account);
  const original=a.profile();assert.equal(act('claim').receipt.kept,true);
  assert.deepEqual(a.profile(),original);assert.equal(read().state,'accepted');
});

test('攻略团 HTTP · 交错打开、同时提交、核单、领帽和重读始终对应本人',async t=>{
  const g=setup(t),{a,b,db,make}=g;
  const request=await activityApi(t,g),route='guide-desk',action=route+'/action';
  assert.equal((await request(null,route)).status,401);assert.equal((await request(a,route)).guides.state,'empty');
  assert.equal((await request(a,route+'?scene=book')).status,400);
  const draft=make('save',cards('course',[1,3]));
  assert.equal((await request(b,action,draft)).status,409);
  assert.equal((await request(a,action,draft,'https://example.org')).status,403);
  async function twice(q){
    const rows=await Promise.all([request(a,action,q),request(a,action,q)]);
    assert.deepEqual(rows.map(r=>r.status),[200,200]);assert.deepEqual(rows.map(r=>r.replayed).sort(),[false,true]);
    assert.deepEqual(rows[0].receipt,rows[1].receipt);return rows[0];
  }
  const r=await twice(draft);assert.equal(r.guides.state,'draft');
  const enter=await twice(make('apply',cards('course',[1,3,0])));assert.equal(enter.guides.state,'accepted');
  const award=await twice(make('claim'));assert.equal(award.profile.inventory.caps.length,1);
  const old=await request(a,action,draft);assert.deepEqual(old.receipt,r.receipt);
  assert.deepEqual(old.guides.claim,award.receipt);assert.equal((await request(b,route)).guides.state,'empty');
  assert.equal(db.prepare('SELECT count(*) n FROM guide_desk_actions').get().n,3);
  assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[]);
});
