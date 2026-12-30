import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {Readable} from 'node:stream';
import {createJuniorJune} from '../server/junior-june.mjs';
import {createJuniorPress} from '../server/junior-press.mjs';
import {createJuniorMeeting} from '../server/junior-meeting.mjs';
import {createStore} from '../server/store.mjs';
import {createApi} from '../server/api.mjs';
import {reviewJuneStore} from '../scripts/review-junior-june.mjs';

const date=Date.parse('2012-06-07T02:00:00Z');
const sample={
 story:{title:'【小记者】雨后的农场',text:'昨天的小雨停了，刚出土的棉花探出两片叶子。',publish:true},
 news:{source:'gift',text:'六月七日，农场和精灵小屋都有每日礼包，进门留意礼包按钮。',publish:true},
 memo:{text:'希望书屋放一张写作指南。',others:'伙伴们盼着下雨时能在院子里看到水洼。',private:true}
};
const denied=(run,code)=>assert.throws(run,{code:'JUNE_'+code});
const board=(kind='story',page=1)=>({action:'wall',kind,page});
function command(v,action,more={}){
 const {account:owner,server,scene,version}=v;
 return {owner,server,scene,version,requestId:randomUUID(),action,confirmed:true,...sample[action],...more};
}
function qualify(store,account,ctx){
 let v=store.getJuniorPress(account,ctx).press;
 const act=(action,more)=>{v=store.juniorPressAction(account,command(v,action,more),ctx).press;};
 act('enrol');for(const [question,choice] of [1,0,2].entries())act('answer',{question,choice});
 act('comment',{text:v.article.examples[0],publish:true});
 for(const question of [1,2,0])act('ask',{guest:'bird',question});
 act('file',{...v.draft,publish:true});assert.equal(v.step,5);assert.equal(v.claim,null);
 return v;
}
function room(t){
 const db=new DatabaseSync(':memory:');t.after(()=>db.close());
 db.exec('PRAGMA foreign_keys=ON;CREATE TABLE users(account TEXT PRIMARY KEY);CREATE TABLE social_blocks(actor TEXT,target TEXT);');
 const profiles=new Map(),actors=new Map(),now=()=>time;
 let serial=7330330,time=date,paused=false,muted=false;
 const shared={db,now,requireProfile:a=>profiles.get(a),getLiveActor:a=>actors.get(a),
  isDeploymentDraining:()=>paused,assertCanSpeak(){if(muted)throw Object.assign(Error('暂停发言'),{code:'MODERATION_MUTED'});},
  transaction(fn){
   db.exec('BEGIN IMMEDIATE');
   try{const result=fn();db.exec('COMMIT');return result;}
   catch(e){db.exec('ROLLBACK');throw e;}
  }};
 const store={...createJuniorPress(shared),...createJuniorMeeting(shared)};
 let june=createJuniorJune(shared);
 function player(enrol=true){
  const account=String(++serial),ctx={sessionId:randomUUID()};
  const profile={account,name:'隐藏的署名',server:1,scene:'book',coins:20};
  db.prepare('INSERT INTO users VALUES(?)').run(account);profiles.set(account,profile);
  function visit(scene='book',server=1){
   Object.assign(profile,{scene,server});actors.set(account,{account,scene,server,sessionId:ctx.sessionId});
  }
  visit();if(enrol)qualify(store,account,ctx);
  const read=()=>june.getJuniorJune(account,ctx).june;
  const send=(body,context=ctx)=>june.juniorJuneAction(account,body,context);
  const body=(kind,extra)=>command(read(),kind,extra),act=(kind,extra)=>send(body(kind,extra));
  return {account,ctx,profile,visit,read,send,body,act,wall:(kind,page)=>send(board(kind,page)).wall};
 }
 const review=(action,id)=>reviewJuneStore(db,action,id,now);
 return {db,store,player,review,actors,reopen:()=>{june=createJuniorJune(shared);},
  tick:ms=>time+=ms,pause:flag=>paused=flag,mute:flag=>muted=flag};
}

test('六月记者 · 入选可参加，泡泡机、播报和交珊珊均要独立确认，签收永不公开',t=>{
 const {player,review,store,reopen,tick,db}=room(t);
 const a=player(false),b=player(false);
 const blank=a.read();
 assert.deepEqual({...blank},{account:a.account,scene:'book',server:1,version:0,eligible:false,
  news:null,story:null,memo:null,complete:false,approved:0});
 denied(()=>a.act('story'),'ELIGIBLE');
 assert.equal(db.prepare('SELECT count(*) AS n FROM junior_june_desks').get().n,0);
 const picked=qualify(store,a.account,a.ctx);
 const press=()=>store.getJuniorPress(a.account,a.ctx).press;
 const meeting=()=>store.juniorMeetingAction(a.account,{action:'board',page:1,tab:'mine'},a.ctx);
 const original=meeting();assert.equal(original.meeting.reporter,true);
 assert.deepEqual(a.read(),{...blank,eligible:true});
 const previous=structuredClone(a.profile);
 const story=a.act('story'),s=story.receipt.id;
 assert.equal(story.june.story.state,'pending');assert.equal(story.receipt.version,1);
 assert.equal(story.june.story.submitted,story.receipt.at);assert.equal(story.june.story.title,sample.story.title);
 assert.deepEqual(b.wall('story').works,[]);assert.equal(b.read().story,null);
 a.visit('4',7);
 const m=a.act('memo').receipt.id,n=a.act('news').receipt.id;
 assert.equal(a.read().approved,0);assert.equal(a.read().complete,false);
 assert.deepEqual(b.wall('news').works,[]);denied(()=>b.wall('memo'),'FORM');
 const listing=review('list');
 for(const id of [s,m,n])assert.ok(listing.includes(id));
 for(const key of [a.account,a.profile.name,sample.memo.text,sample.story.title])assert.equal(listing.includes(key),false);
 assert.ok(review('preview',m).includes(sample.memo.others));assert.ok(review('preview',n).includes(sample.news.text));
 assert.equal(a.read().version,3);tick(9000);review('approve',n);review('approve',m);
 assert.equal(a.read().version,5);assert.equal(a.read().approved,2);assert.equal(a.read().complete,false);
 assert.equal(a.read().memo.checked,date+9000);assert.equal(b.read().memo,null);
 assert.throws(()=>review('approve',m));assert.throws(()=>review('preview',m));
 assert.deepEqual({...b.wall('news').works[0]},{title:null,text:sample.news.text,source:'gift',submitted:date});
 review('approve',s);reopen();
 assert.equal(a.read().version,6);assert.equal(a.read().complete,true);
 const published=b.send(board('story'));
 assert.deepEqual({...published.wall.works[0]},{title:sample.story.title,text:sample.story.text,source:null,submitted:date});
 for(const marker of [a.account,a.profile.name,s,m,n,sample.memo.text,sample.memo.others])assert.ok(!JSON.stringify(published).includes(marker));
 a.visit();assert.deepEqual(a.profile,previous);assert.deepEqual(press(),picked);assert.deepEqual(meeting(),original);
 assert.equal(db.prepare('SELECT count(*) AS n FROM junior_works').get().n,2);
 assert.equal(a.read().memo.others,sample.memo.others);
 denied(()=>a.act('claim'),'FORM');
});

test('六月记者 · 原入口的私有故事和选拔稿不预填也不计数，接口只准当前本人提交',async t=>{
 const now=()=>date;let live;
 const store=createStore({filename:':memory:',accountNumber:()=>'7331111',now,getLiveActor:()=>live});
 t.after(()=>store.close());
 const {account}=store.createUser({name:'雨花',passwordHash:'scrypt$local-june-only'});
 const session=store.createSession(account),api=createApi({store,now,rateLimits:false});
 const visit=(scene,server=1)=>{
  store.savePosition(account,{scene,server,visitOwner:''});
  live={account,scene,server,sessionId:session.sessionId};
 };
 async function call(body,status=200,suffix=''){
  const data=body?Buffer.from(JSON.stringify(body)):null,host='local.invalid';
  const req=Object.assign(Readable.from(data?[data]:[]),{
   url:'/api/junior-june'+(data?'/action':'')+suffix,method:data?'POST':'GET',socket:{remoteAddress:'127.0.0.1'},
   headers:{host,origin:'http://'+host,cookie:'box_session='+session.token,
    ...(data?{'content-type':'application/json','content-length':data.length}:{})}});
  let code,result;
  await api(req,{writeHead(n){code=n;},end(s){result=JSON.parse(s);this.writableEnded=true;}});
  assert.equal(code,status,result.message);return result;
 }
 assert.equal((await call(null,409)).code,'JUNE_ROOM');
 visit('book');
 const initial=(await call()).june;
 assert.equal((await call(command(initial,'news'),409)).code,'JUNE_ELIGIBLE');
 await call(null,400,'?kind=memo');
 qualify(store,account,session);
 const old={title:'【小记者】以前的故事',text:'这是留在旧栏目的一篇故事，不用作六月考核。'};
 store.studioAction(account,'story',{action:'submit',requestId:randomUUID(),content:old,forReview:true},session);
 const stories=()=>store.studioAction(account,'story',{action:'list',mine:true,page:1},session);
 const before=stories();assert.equal(before.works.length,1);
 const v=(await call()).june;assert.equal(v.eligible,true);assert.equal(v.story,null);
 const write=command(v,'story',{requestId:randomUUID().replaceAll('-','')});
 assert.equal((await call({...write,confirmed:false},400)).code,'JUNE_FORM');
 assert.equal((await call({...write,owner:'7332222'},409)).code,'JUNE_ROOM');
 const created=await call(write);
 assert.deepEqual(Object.keys(created).sort(),['june','receipt','replayed']);
 assert.equal(created.receipt.kind,'story');assert.equal(created.receipt.at,date);
 assert.equal(created.replayed,false);assert.equal((await call(write)).replayed,true);
 assert.equal((await call()).june.story.id,created.receipt.id);
 assert.deepEqual(stories(),before);
 assert.deepEqual((await call(board())).wall.works,[]);
 const undo=command(created.june,'withdraw',{id:created.receipt.id});
 visit('4',3);
 assert.equal((await call(undo,409)).code,'JUNE_ROOM');
 const fresh=(await call()).june;
 assert.equal(fresh.story.id,created.receipt.id);
 const withdrawn=(await call(command(fresh,'withdraw',{id:fresh.story.id}))).june;
 assert.equal(withdrawn.story.text,null);
 assert.equal((await call(command(withdrawn,'story'),409)).code,'JUNE_BOOK');
 const pub=await call(command(withdrawn,'news'));
 assert.equal(pub.june.news.source,'gift');assert.equal(pub.june.news.state,'pending');
 assert.equal((await call(command(pub.june,'memo'))).june.memo.others,sample.memo.others);
 visit('book');assert.deepEqual(stories(),before);
});

test('六月记者 · 审核和撤回变更版本，改稿后查旧单只回原编号与最新进度，回执无旧文',t=>{
 const {player,review,db,reopen}=room(t),a=player(),b=player();
 const first=a.body('story'),concurrent=a.body('memo'),story=a.send(first),id=story.receipt.id;
 assert.equal(story.receipt.action,'story');
 denied(()=>a.send(concurrent),'STALE');
 denied(()=>a.act('story'),'ACTIVE');denied(()=>b.act('withdraw',{id}),'GONE');
 denied(()=>a.send({...first,text:first.text+'改稿'}),'CONFLICT');
 const old=a.body('withdraw',{id});
 review('reject',id);
 denied(()=>a.send(old),'STALE');denied(()=>a.act('withdraw',{id}),'GONE');
 const removed=a.read().story;
 assert.deepEqual({...removed},{id,kind:'story',state:'rejected',submitted:date,checked:date,title:null,text:null,source:null,others:null});
 const replacement=a.act('story',{title:'【小记者】小河消息',text:'一条小鱼带回来自下游的大树叶。'});
 const second=replacement.receipt.id;
 assert.notEqual(id,second);reopen();
 const again=a.send(first);
 assert.equal(again.replayed,true);assert.deepEqual(again.receipt,story.receipt);
 assert.deepEqual(again.june,replacement.june);
 assert.ok(!JSON.stringify(again).includes(first.title));
 review('approve',second);
 const memo=a.act('memo').receipt.id,news=a.act('news').receipt.id;
 review('approve',news);review('approve',memo);assert.equal(a.read().complete,true);
 assert.equal(b.wall().works.length,1);assert.equal(b.wall('news').works.length,1);
 const undo=a.body('withdraw',{id:second}),r=a.send(undo);
 assert.equal(r.receipt.kind,'story');assert.equal(r.receipt.action,'withdraw');
 assert.equal(r.june.complete,false);assert.equal(r.june.approved,2);
 assert.deepEqual(b.wall().works,[]);assert.equal(r.june.story.text,null);
 assert.equal(a.send(undo).replayed,true);
 a.act('withdraw',{id:memo});a.act('withdraw',{id:news});
 assert.equal(b.wall('news').works.length,0);
 const pending=a.act('memo').receipt.id;
 a.act('withdraw',{id:pending});assert.throws(()=>review('approve',pending));
 assert.equal(a.read().approved,0);
 assert.equal(db.prepare('SELECT count(*) n FROM junior_june_works WHERE title IS NOT NULL OR text IS NOT NULL OR source IS NOT NULL OR others IS NOT NULL').get().n,0);
 for(const row of db.prepare('SELECT digest,receipt FROM junior_june_actions').all()){
  assert.match(row.digest,/^[a-f0-9]{64}$/);
  assert.deepEqual(Object.keys(JSON.parse(row.receipt)).sort(),['action','at','id','kind','requestId','scene','server','version']);
 }
});

test('六月记者 · 两向屏蔽和翻页按过审稿重排，待审和给珊珊的意见始终不进展墙',t=>{
 const {db,player,review}=room(t),p=player(false),authors=[];
 for(let i=0;i<5;i++){
  const a=player();authors.push(a);
  review('approve',a.act('news',{source:'flower',text:'密使蓝花的果实翻倍，消息第'+i+'份。'}).receipt.id);
  review('approve',a.act('memo').receipt.id);a.act('story');
 }
 const distinct=page=>p.wall('news',page).works.map(w=>w.text.match(/\d/)[0]);
 assert.deepEqual(distinct(1),['4','3','2']);assert.deepEqual(distinct(2),['1','0']);
 assert.equal(p.wall('news',30).page,2);assert.equal(p.wall('news',30).pages,2);
 assert.deepEqual(p.wall('story'),{kind:'story',page:1,pages:1,works:[]});
 assert.deepEqual(authors[4].wall('news').works,p.wall('news').works);
 const block=db.prepare('INSERT INTO social_blocks VALUES(?,?)');
 block.run(p.account,authors[4].account);block.run(authors[3].account,p.account);
 assert.deepEqual(distinct(1),['2','1','0']);assert.equal(p.wall('news',2).pages,1);
 for(const row of p.wall('news').works){
  assert.deepEqual(Object.keys(row).sort(),['source','submitted','text','title']);
  assert.equal(row.source,'flower');assert.equal(row.title,null);
 }
 for(const kind of ['memo','withdraw','__proto__'])denied(()=>p.wall(kind),'FORM');
 denied(()=>p.wall('story',0),'FORM');denied(()=>p.send({...board(),owner:authors[0].account}),'FORM');
 assert.equal(p.read().version,0);assert.equal(p.read().memo,null);
});

test('六月记者 · 换号、旧会话、作客、禁言与维护不得写新稿，核对和撤回独立有效',t=>{
 const {player,actors,mute,pause}=room(t),a=player();
 const b=a.body('story'),actor=actors.get(a.account);
 for(const override of [{sessionId:'另一单'},{account:'7330666'},{server:2},{scene:'4'},{owner:'7330999'},{teamId:1}]){
  actors.set(a.account,{...actor,...override});denied(()=>a.send(b),'ROOM');
 }
 actors.set(a.account,actor);denied(()=>a.send(b,{}),'ROOM');
 actor.owner=a.profile.visitOwner='7330999';denied(()=>a.send(b),'BOOK');
 delete actor.owner;delete a.profile.visitOwner;
 pause(true);denied(()=>a.send(b),'PAUSE');pause(false);
 mute(true);
 for(const kind of ['news','story','memo'])assert.throws(()=>a.act(kind),{code:'MODERATION_MUTED'});
 assert.equal(a.read().version,0);
 mute(false);const r=a.send(b);
 mute(true);pause(true);
 assert.deepEqual(a.send(b).receipt,r.receipt);
 pause(false);assert.equal(a.act('withdraw',{id:r.receipt.id}).june.story.state,'withdrawn');
});

test('六月记者 · 题名标识、分栏同意和字数边界独立校验，意见不得误作公开播报',t=>{
 const {player}=room(t),a=player();
 for(const [kind,patch] of [
  ['story',{confirmed:false}],['story',{publish:false}],['story',{source:'flower'}],['news',{publish:false}],
  ['news',{source:'anonymous'}],['news',{source:'gift',others:'旁人意见'}],
  ['memo',{private:false}],['memo',{publish:true}],['memo',{author:'填写者'}],['memo',{topic:'story'}]
 ])denied(()=>a.act(kind,patch),'FORM');
 for(const title of ['无标识','【小记者】','【小记者】 题目','【小记者】甲【小记者】乙','【小记者】'+'山'.repeat(20),'【小记者】123'])
  denied(()=>a.act('story',{title}),'TEXT');
 for(const text of ['正'.repeat(9),'正'.repeat(801),'请访问我的链接 https://local.invalid','故事里不应留下电话１３８ ００００ ０００１'])
  denied(()=>a.act('story',{text}),'TEXT');
 for(const text of ['','\n消息','周一\u200b开会','真棒'.repeat(76),'联系方式 contact@local.invalid','网址：example.com'])
  denied(()=>a.act('news',{text}),'TEXT');
 for(const others of ['1234','伙伴\n意见','伙伴们的盒号 １·２·３·４·５·６·７','水'.repeat(101)])
  denied(()=>a.act('memo',{others}),'TEXT');
 assert.equal(a.read().version,0);
 const title='【小记者】'+'风'.repeat(19),text='叶'.repeat(399)+'\r\n'+'风'.repeat(400);
 const story=a.act('story',{title,text}).june.story;
 assert.equal(story.title,title);assert.equal(story.text,text.replace('\r\n','\n'));
 assert.equal(a.act('news',{text:'🌱'.repeat(149)+'田'}).june.news.text.length,299);
 const memo=a.act('memo',{text:'  cafe\u0301  ',others:'想'.repeat(100)}).june.memo;
 assert.equal(memo.text,'café');assert.equal(memo.others.length,100);
 assert.equal(a.read().approved,0);
});

test('六月记者 · 写入收据失败回滚，审核意外也不能误公开或让版本超前',t=>{
 const {db,player,review}=room(t),a=player(),other=player(false);
 db.exec("CREATE TRIGGER fail_send AFTER INSERT ON junior_june_actions BEGIN SELECT RAISE(ABORT,'无法保存回单'); END;");
 const q=a.body('news');
 assert.throws(()=>a.send(q),/无法保存回单/);
 assert.equal(a.read().version,0);assert.equal(a.read().news,null);assert.equal(review('list'),'没有待审稿。');
 db.exec('DROP TRIGGER fail_send');
 const id=a.send(q).receipt.id;
 db.exec("CREATE TRIGGER fail_review AFTER UPDATE ON junior_june_desks BEGIN SELECT RAISE(ABORT,'未能写入进度'); END;");
 assert.throws(()=>review('approve',id),/未能写入进度/);
 assert.equal(a.read().version,1);assert.equal(a.read().news.state,'pending');assert.deepEqual(other.wall('news').works,[]);
 db.exec('DROP TRIGGER fail_review');review('approve',id);
 assert.equal(a.read().version,2);assert.equal(other.wall('news').works.length,1);
});
