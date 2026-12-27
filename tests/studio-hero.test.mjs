import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash,randomUUID} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {Readable} from 'node:stream';
import {createApi} from '../server/api.mjs';
import {createStore,defaultProfile} from '../server/store.mjs';
import {createStudioStore} from '../server/studio-store.mjs';
import {review} from '../scripts/review-studio.mjs';

const period=Date.parse('2013-04-18T00:00:00+08:00');
const end=Date.parse('2013-05-02T00:00:00+08:00');
const next=Date.parse('2014-04-18T00:00:00+08:00');
const rules={action:'heroRules'};
const story=(title='小小队长',text='晚风中我举起了小灯笼'.repeat(10))=>({
  action:'submit',content:{topic:'hero',title:'【参赛】'+title,text},
  requestId:randomUUID(),confirmed:true,period,forReview:true
});
const claim=id=>({action:'claimHero',id,period,confirmed:true});
const denied=(fn,code)=>assert.throws(fn,{code});
const cap=['10367','小作家',0,'Infinity','festival-v1'];

// Both author and offline editor use the same isolated memory connection.
// The stored profiles have no route for creating awards or changing reviews.
function academy(t){
  const db=new DatabaseSync(':memory:');t.after(()=>db.close());
  db.exec(`PRAGMA foreign_keys=ON;
    CREATE TABLE users(account TEXT PRIMARY KEY,profile TEXT NOT NULL);
    CREATE TABLE social_blocks(actor TEXT,target TEXT);`);
  const one=(sql,...args)=>db.prepare(sql).get(...args),run=(sql,...args)=>db.prepare(sql).run(...args);
  const requireProfile=account=>JSON.parse(one('SELECT profile FROM users WHERE account=?',account).profile);
  const write=p=>run('UPDATE users SET profile=? WHERE account=?',JSON.stringify(p),p.account);
  const persist=p=>{p.revision++;write(p);return p;};
  function transaction(fn){
    db.exec('BEGIN IMMEDIATE');
    try{const data=fn();db.exec('COMMIT');return data;}
    catch(e){if(db.isTransaction)db.exec('ROLLBACK');throw e;}
  }
  const actors=new Map(),steps=[];
  let time=period,n=7512406,store;
  const flags={muted:false,listed:false,paused:false};
  const now=()=>time,at=ms=>time=ms;
  function open(){
    store=createStudioStore({db,one,run,transaction,now,requireProfile,persist,
      getLiveActor:(a,c)=>actors.get(a)?.sessionId===c.sessionId?actors.get(a):null,
      recordSceneStep:(p,key,id)=>{steps.push([p.account,key,id]);return false;},
      assertCanSpeak(){if(flags.muted)throw Object.assign(new Error('禁言'),{code:'MODERATION_MUTED'});},
      isDeploymentDraining:()=>flags.paused,reserved:(account,id)=>flags.listed&&id==='10367'});
  }
  open();
  function player(name){
    const account=String(++n),ctx={sessionId:randomUUID()};
    const live={scene:'book',server:1,...ctx};actors.set(account,live);
    run('INSERT INTO users VALUES(?,?)',account,JSON.stringify({...defaultProfile(account,name),scene:'book'}));
    const profile=()=>requireProfile(account),edit=fn=>{const p=profile();fn(p);write(p);};
    const act=(body,channel='story')=>store.studioAction(account,channel,body,ctx);
    const list=(mine=false,page=1,topic='hero')=>act({action:'list',mine,page,...(topic?{topic}:{})});
    const post=(body=story())=>act(body).work;
    const view=id=>act({action:'view',id}).work;
    const withdraw=id=>act({action:'withdraw',id});
    const enter=(server=1)=>{live.server=server;edit(p=>p.server=server);};
    return {account,ctx,live,enter,profile,edit,act,list,post,view,withdraw};
  }
  const host=(command,id)=>review(db,command,id,undefined,now);
  function select(id,kind='grand'){host('approve',id);host('hero-'+kind,id);}
  return {db,run,one,steps,open,flags,host,select,at,a:player('灯笼作者'),b:player('小读者')};
}

test('征文 · 复用书屋接口，同一会话同站到场，真实提交不自动进展览，画室无权办理',async t=>{
  let live;
  const store=createStore({filename:':memory:',now:()=>period,accountNumber:()=>'7512407',
    getLiveActor:(account,ctx)=>ctx?.sessionId===live?.sessionId?live:null});
  t.after(()=>store.close());
  const {account}=store.createUser({name:'书屋来客',passwordHash:'scrypt$test-hero-only'});
  const ctx=store.createSession(account);
  const api=createApi({store,now:()=>period,rateLimits:false});
  async function post(body,status=200,path='/api/story/action'){
    const raw=Buffer.from(JSON.stringify(body)),host='local.invalid';
    const req=Object.assign(Readable.from([raw]),{method:'POST',url:path,socket:{remoteAddress:'127.0.0.1'},
      headers:{host,origin:'http://'+host,cookie:'box_session='+ctx.token,'content-type':'application/json','content-length':raw.length}});
    let code,result;
    await api(req,{writeHead(n){code=n;},end(data){result=JSON.parse(data);this.writableEnded=true;}});
    assert.equal(code,status,result.message);return result;
  }
  store.savePosition(account,{scene:'book',server:1,visitOwner:''});
  assert.equal((await post(rules,409)).code,'STUDIO_SCENE');
  live={server:2,scene:'book',sessionId:ctx.sessionId};
  assert.equal((await post(story(),409)).code,'STUDIO_SCENE');
  live.server=1;
  assert.deepEqual((await post(rules)).round,{period,end,next,open:true});
  const body=story(),got=await post(body);
  assert.equal(got.account,account);assert.equal(got.work.state,'pending');assert.equal(got.replayed,false);
  assert.deepEqual(got.work.content,body.content);
  assert.equal((await post(body)).replayed,true);
  assert.equal((await post({action:'list',page:1,mine:false,topic:'hero'})).works.length,0);
  assert.equal((await post(claim(got.work.id),409)).code,'STUDIO_HERO_ENTRY');
  assert.equal((await post(rules,400,'/api/paint/action')).code,'STUDIO_FIELDS');
  live.sessionId=randomUUID();assert.equal((await post(body,409)).code,'STUDIO_SCENE');
});

test('征文 · 北京时间首尾、翌年、跨期原单、显式参赛同意与题文 Unicode 边界',t=>{
  const {a,at,flags}=academy(t);
  const body=story('来信','快'.repeat(99)+'\r\n🌻');
  at(period-1);assert.deepEqual(a.act(rules).round,{period,end,next,open:false});
  denied(()=>a.post(body),'STUDIO_HERO_CLOSED');at(period);
  for(const patch of [{confirmed:false},{period:String(period)}])denied(()=>a.post({...body,...patch}),'STUDIO_HERO_CONFIRM');
  denied(()=>a.post({...body,forReview:false}),'STUDIO_CONSENT');
  for(const patch of [{award:'grand'},{topic:'hero'},{mine:true}])denied(()=>a.post({...body,...patch}),'STUDIO_FIELDS');
  for(const title of ['题目','【参赛】','【参赛】 题目','【参赛】甲【参赛】','【参赛】！','【参赛】甲\n乙','【参赛】'+'花'.repeat(21)])
    denied(()=>a.post({...body,content:{...body.content,title}}),'STUDIO_HERO_TEXT');
  for(const text of ['快'.repeat(99),'快'.repeat(99)+' \n ', '快'.repeat(801),'快'.repeat(111)+'www.example.org'])
    denied(()=>a.post(story('月夜',text)),'STUDIO_HERO_TEXT');
  flags.muted=true;denied(()=>a.post(body),'MODERATION_MUTED');flags.muted=false;
  flags.paused=true;denied(()=>a.post(body),'STUDIO_HERO_PAUSE');flags.paused=false;
  assert.equal(a.list(true).works.length,0);
  const first=a.post(body);
  assert.equal(first.submittedAt,period);assert.equal(first.content.text,'快'.repeat(99)+'\n🌻');
  assert.deepEqual(first.hero,{period,award:null,hat:'none'});
  denied(()=>a.post({...body,requestId:randomUUID()}),'STUDIO_DUPLICATE');
  at(end-1);a.post(story('边'.repeat(20),'风'.repeat(800)));at(end);
  assert.equal(a.act(rules).round.open,false);
  denied(()=>a.post(story('明年见')),'STUDIO_HERO_CLOSED');
  at(next);assert.ok(a.act(body).replayed);assert.equal(a.act(rules).round.period,next);
  denied(()=>a.post({...body,period:next}),'STUDIO_REPLAY');
  denied(()=>a.post(story('下个春天')),'STUDIO_HERO_CLOSED');
  assert.equal(a.post({...story('下个春天'),period:next}).hero.period,next);
  assert.deepEqual(a.list(true).works.map(w=>w.hero.period),[next,period,period]);
});

test('征文 · 旧标题写过参赛仍是普通故事，过审未评不能凭编号偷看，优秀稿匿名且双向屏蔽',t=>{
  const {a,b,db,host,steps,run,open}=academy(t);
  const old={title:'【参赛】旧标题',text:'很久以前有一个小盒子'};
  const id0=randomUUID(),content=JSON.stringify(old),hash=createHash('sha256').update(content).digest('hex');
  run("INSERT INTO studio_works VALUES(?,'story',?,?,?,?,?,'approved',?)",id0,a.account,randomUUID(),hash,content,period-20,period-10);
  open();
  assert.equal(a.list(true).works.length,0);assert.equal(b.view(id0).title,'灯笼作者');
  assert.equal(a.list(true,1,'free').works[0].id,id0);assert.throws(()=>host('hero-grand',id0));
  const ordinary={action:'submit',content:{title:'新故事',text:old.text},forReview:true,requestId:randomUUID()};
  const ordinaryId=a.post(ordinary).id;
  assert.equal(a.view(ordinaryId).hero,undefined);host('approve',ordinaryId);
  assert.equal(b.view(ordinaryId).title,'灯笼作者');assert.throws(()=>host('hero-merit',ordinaryId));
  denied(()=>a.post({...ordinary,period,confirmed:true}),'STUDIO_FIELDS');
  const body=story(),{id}=a.post(body);
  const privateWork=()=>{assert.equal(b.list().works.length,0);denied(()=>b.view(id),'STUDIO_MISSING');};
  privateWork();assert.throws(()=>host('hero-grand',id));
  assert.match(host('list'),/【参赛】我的英雄梦 2013-04-18/);assert.ok(!host('hero-list').includes(id));
  assert.match(host('approve',id),/私稿/);privateWork();assert.match(host('hero-list'),new RegExp(id));
  assert.equal(a.view(id).state,'approved');assert.equal(a.view(id).hero.award,null);
  assert.ok(!a.list(true,1,'').works.some(w=>w.id===id));
  host('hero-merit',id);assert.throws(()=>host('hero-grand',id));
  assert.ok(!host('hero-list').includes(id));
  assert.ok(!b.list(false,1,'').works.some(w=>w.id===id));
  assert.deepEqual(a.list().works[0].hero,{period,award:'merit',hat:'none'});
  denied(()=>a.act(claim(id)),'STUDIO_HERO_ENTRY');
  steps.length=0;
  const published=b.list().works[0];
  assert.deepEqual(published,{id,content:body.content,mine:false,title:'匿名作者',state:'approved',submittedAt:period,
    hero:{period,award:'merit'}});
  assert.deepEqual(steps,[]);assert.deepEqual(b.view(id),published);
  assert.deepEqual(steps,[[b.account,'storyRead',id]]);
  for(const [left,right] of [[a,b],[b,a]]){
    run('INSERT INTO social_blocks VALUES(?,?)',left.account,right.account);privateWork();
    db.exec('DELETE FROM social_blocks');
  }
  host('reject',id);privateWork();
  const replay=a.act(body);assert.ok(replay.replayed);assert.equal(replay.work.state,'rejected');
  assert.deepEqual(replay.work.hero,{period,award:null,hat:'none'});
  assert.throws(()=>host('approve',id));
  assert.ok(a.withdraw(id).withdrawn);assert.ok(a.withdraw(id).replayed);
  denied(()=>a.post(body),'STUDIO_REPLAY');
});

test('征文 · 一等奖必须本人确认，旧编号帽、寄售、满包、维护与写入中断都不吞资格',t=>{
  const {a,b,host,select,flags,db,at,open}=academy(t);
  const {id}=a.post();select(id);
  const body=claim(id),state=()=>a.view(id).hero.hat;
  assert.equal(state(),'ready');assert.equal(a.profile().inventory.caps.length,0);
  denied(()=>b.act(body),'STUDIO_HERO_ENTRY');denied(()=>a.act({...body,period:next}),'STUDIO_HERO_ENTRY');
  denied(()=>a.act({...body,confirmed:false}),'STUDIO_HERO_CONFIRM');
  denied(()=>a.act({...body,hatId:'10367'}),'STUDIO_FIELDS');
  denied(()=>a.act(body,'paint'),'STUDIO_FIELDS');
  a.edit(p=>p.inventory.caps=[[10367,'旧小作家',0,'Infinity']]);
  assert.equal(state(),'owned');denied(()=>a.act(body),'STUDIO_HERO_OWNED');
  a.edit(p=>p.inventory.caps=[]);flags.listed=true;
  assert.equal(state(),'listed');denied(()=>a.act(body),'STUDIO_HERO_LISTED');flags.listed=false;
  a.edit(p=>p.inventory.caps=Array(10000).fill(['旧帽','冬日',0,'Infinity']));
  assert.equal(state(),'full');denied(()=>a.act(body),'STUDIO_HERO_FULL');a.edit(p=>p.inventory.caps=[]);
  flags.paused=true;denied(()=>a.act(body),'STUDIO_HERO_PAUSE');flags.paused=false;
  at(end);
  const before=a.profile();
  db.exec("CREATE TRIGGER stop_hat BEFORE UPDATE ON users BEGIN SELECT RAISE(ABORT,'写入中断'); END");
  assert.throws(()=>a.act(body),/写入中断/);
  db.exec('DROP TRIGGER stop_hat');assert.deepEqual(a.profile(),before);assert.equal(state(),'ready');
  const got=a.act(body);
  assert.equal(got.replayed,false);assert.equal(got.work.hero.hat,'claimed');
  assert.deepEqual(got.receipt,{id,period,hatId:'10367',name:'小作家',quantity:1,claimedAt:end,station:1});
  before.inventory.caps.push(cap);before.revision++;
  assert.deepEqual(got.profile,before);assert.deepEqual(a.profile(),before);
  assert.deepEqual(b.view(id).hero,{period,award:'grand'});
  a.enter(8);open();at(next);
  const again=a.act(body);assert.ok(again.replayed);assert.deepEqual(again.receipt,got.receipt);
  assert.equal(again.server,8);assert.deepEqual(again.profile,a.profile());
  // A restored older inventory or another winning article must not duplicate a grant.
  a.edit(p=>p.inventory.caps=[]);assert.ok(a.act(body).replayed);assert.deepEqual(a.profile().inventory.caps,[]);
  a.withdraw(id);denied(()=>b.view(id),'STUDIO_MISSING');
  const second=a.post({...story('春天的小船'),period:next});select(second.id);
  assert.equal(a.view(second.id).hero.hat,'owned');
  denied(()=>a.act({...claim(second.id),period:next}),'STUDIO_HERO_OWNED');
  host('reject',second.id);assert.deepEqual(a.profile().inventory.caps,[]);
});

test('征文 · 撤回与退回关闭未领资格，列表每页六篇，普通稿与赛稿共享每日及保留上限',t=>{
  const {a,b,host,select,at,steps}=academy(t);
  const ids=Array.from({length:8},(_,i)=>a.post(story('风铃'+i)).id);
  assert.equal(steps.filter(s=>s[1]==='storySubmitted').length,8);
  for(const [i,id] of ids.entries())select(id,i<2?'grand':'merit');
  const first=b.list(),last=b.list(false,12);
  assert.equal(first.works.length,6);assert.equal(last.works.length,2);assert.equal(last.page,2);
  assert.deepEqual(new Set([...first.works,...last.works].map(w=>w.id)),new Set(ids));
  const old={action:'submit',forReview:true,requestId:randomUUID(),content:{title:'小路',text:'很久以前有一个小盒子'}};
  denied(()=>a.post(old),'STUDIO_DAILY');
  a.withdraw(ids[0]);host('reject',ids[1]);
  for(const id of ids.slice(0,2)){
    denied(()=>b.view(id),'STUDIO_MISSING');denied(()=>a.act(claim(id)),'STUDIO_HERO_ENTRY');
  }
  assert.equal(b.list().pages,1);assert.deepEqual(a.profile().inventory.caps,[]);
  at(period+86400000);a.post(old);
  for(let i=0;i<4;i++)a.post(story('新风铃'+i));
  denied(()=>a.post(story('再一篇')),'STUDIO_FULL');
  assert.equal(a.list(true,2).works.length,5);
});
