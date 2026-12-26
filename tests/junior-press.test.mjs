import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {join} from 'node:path';
import {readFileSync,statSync} from 'node:fs';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';
import {createJuniorPress} from '../server/junior-press.mjs';
import {reviewPress} from '../scripts/review-junior-press.mjs';

const no=(fn,code)=>assert.throws(fn,{code:'JUNIOR_'+code});
function setup(t){
 let paused=false;
 const x=sceneActivity(t,{isDeploymentDraining:()=>paused});
 const {store,now,filename,player}=x;
 const a=player('小野栗','book'),b=player('青梨','book');b.visit('book',20);
 const read=(p=a)=>store.getJuniorPress(p.account,p.context).press;
 const send=(q,p=a)=>store.juniorPressAction(p.account,q,p.context);
 function make(action,extra={},p=a){
  const {version,server,scene}=read(p);
  return {action,owner:p.account,version,scene,server,requestId:randomUUID(),confirmed:true,...extra};
 }
 const act=(action,extra={},p=a)=>send(make(action,extra,p),p);
 const wall=(kind='comment',page=1,p=b)=>send({action:'wall',kind,page},p).wall;
 const answer=(question,choice,p=a)=>act('answer',{question,choice},p);
 const quiz=(p=a)=>{act('enrol',{},p);for(const [i,c]of [1,0,2].entries())answer(i,c,p);};
 const comment=(p=a,text=read(p).article.examples[0])=>act('comment',{text,publish:true},p);
 const ask=(question,guest='mayor',p=a)=>act('ask',{question,guest},p);
 const notes=(p=a,guest='mayor')=>{for(const i of [1,2,0])ask(i,guest,p);};
 const submit=(p=a,patch={})=>act('file',{...read(p).draft,publish:true,...patch},p);
 const review=(mode,id,path)=>reviewPress(filename,mode,id,path,now);
 return {...x,a,b,read,send,make,act,wall,answer,quiz,comment,ask,notes,submit,review,pause:v=>paused=v};
}

test('小记者 · 书屋报名、答错重试和换站续答，复赛只认实际答题进度',t=>{
 const {a,b,read,send,make,act,answer,comment,ask}=setup(t);
 assert.equal(read().step,-1);assert.equal(read().quiz,null);assert.equal(read().number,null);
 a.visit('7');no(()=>act('enrol'),'BOOK');no(()=>comment(),'ENROL');
 a.visit('book');const join=make('enrol');const r=send(join);
 assert.equal(r.press.step,0);assert.equal(r.receipt.number,1);assert.equal(send(join).replayed,true);
 no(()=>act('enrol'),'JOINED');assert.equal(act('enrol',{},b).press.number,2);
 assert.deepEqual(Object.keys(read().quiz).sort(),['options','text']);no(()=>comment(),'STEP');
 const stale=make('answer',{question:0,choice:1});
 const retry=answer(0,0);assert.equal(retry.receipt.correct,false);assert.equal(read().step,0);
 no(()=>send(stale),'STALE');no(()=>answer(1,0),'STEP');no(()=>ask(1),'STEP');
 assert.equal(answer(0,1).press.step,1);
 const old=make('answer',{question:1,choice:0});a.visit('book',20);no(()=>send(old),'ROOM');
 assert.equal(answer(1,0).press.step,2);a.visit('4',20);no(()=>answer(2,2),'BOOK');
 a.visit('book',20);assert.equal(answer(2,2).press.step,3);
 assert.equal(read().quiz,null);assert.equal(read(b).step,0);
 no(()=>act('claim'),'PRIZE');no(()=>ask(2),'STEP');no(()=>answer(1,0),'STEP');
});

test('小记者 · 自写评论待审不公开，可撤回、退回重投；通过后才开放采访',t=>{
 const {a,b,db,tmp,quiz,send,read,act,wall,ask,comment,review}=setup(t);
 quiz();a.visit('4');
 const text='我会先看清楚台风之后的新赛程，再告诉同伴。',r=comment(a,text);
 const {id}=r.receipt;assert.equal(r.press.step,3);assert.equal(read().comment.state,'pending');
 assert.deepEqual(wall().works,[]);assert.equal(read(b).comment,null);
 no(()=>comment(),'PENDING');no(()=>act('withdraw',{id},b),'ENROL');
 const line=review('list');assert.ok(line.includes(id)&&line.includes('新闻评论')&&!line.includes(text)&&!line.includes(a.account));
 const file=join(tmp,'comment.txt');review('preview',id,file);
 assert.ok(readFileSync(file,'utf8').includes(text));assert.equal(statSync(file).mode&0o077,0);
 assert.throws(()=>review('preview',id,file));assert.throws(()=>review('preview',id,join(tmp,'post.html')));
 act('withdraw',{id});assert.throws(()=>review('approve',id),/找不到/);
 assert.equal(read().comment.text,null);no(()=>act('withdraw',{id}),'WORK');
 const again=comment(a,text).receipt.id;review('reject',again);assert.equal(read().comment.state,'rejected');
 assert.equal(read().step,3);assert.equal(db.prepare("SELECT count(*) n FROM junior_works WHERE text IS NOT NULL").get().n,0);
 const third=comment(a,text).receipt.id;review('approve',third);assert.equal(read().step,4);
 assert.equal(wall().works[0].text,text);assert.deepEqual(Object.keys(wall().works[0]).sort(),['number','submitted','text','title']);
 assert.throws(()=>review('reject',third),/找不到/);no(()=>ask(1),'BOOK');
 a.visit('book');ask(1);assert.equal(read().notes[0],1);act('withdraw',{id:third});
 assert.equal(read().step,4);assert.equal(wall().works.length,0);no(()=>comment(),'STEP');
});

test('小记者 · 两条采访线独立记笔记，按提问顺序成稿，隐藏文章保留已入选状态',t=>{
 const {a,b,read,make,send,act,wall,quiz,comment,ask,notes,submit}=setup(t);
 quiz();comment();no(()=>act('reset'),'EMPTY');assert.equal(read().draft,null);
 ask(0);assert.match(read().guests.mayor.questions[0].answer,/一百/);assert.equal(read().guests.mayor.questions[1].answer,null);
 no(()=>ask(0),'NOTES');no(()=>ask(2,'bird'),'NOTES');
 no(()=>submit(a,{title:'我的采访',text:'我还没有问完三个问题。'}),'STEP');
 act('reset');assert.equal(read().guest,null);assert.equal(read().guests.mayor.questions[0].answer,null);
 notes(a,'bird');assert.deepEqual(read().notes,[1,2,0]);const {title,text}=read().draft;
 assert.match(title,/麻辣课堂/);assert.ok(text.indexOf('一至十张')<text.indexOf('六张')&&text.indexOf('六张')<text.indexOf('巴拉布城东'));
 const q=make('file',{title,text,publish:true});const r=send(q);
 assert.equal(r.receipt.state,'approved');assert.equal(r.press.step,5);assert.equal(send(q).replayed,true);
 assert.equal(wall('story').works[0].title,title);assert.equal(wall('story').works[0].text,text);
 quiz(b);no(()=>act('withdraw',{id:r.receipt.id},b),'WORK');no(()=>act('reset'),'STEP');
 act('withdraw',{id:r.receipt.id});assert.equal(wall('story').works.length,0);assert.equal(read().story.title,null);
 assert.equal(read().step,5);assert.equal(act('claim').receipt.hat,'10157');no(()=>submit(),'STEP');
});

test('小记者 · 自写采访待审时锁定笔记，评审失败全部回退，重新通过可领取一顶帽子',t=>{
 const {a,db,tmp,read,quiz,comment,notes,submit,review,act,wall,make,send}=setup(t);
 quiz();comment();notes();
 const raw=read().draft,patch={title:'采访市长，聊赛场',text:raw.text+'\n我想把这张赛程表带给朋友。'};
 const {id}=submit(a,patch).receipt;
 assert.equal(read().story.state,'pending');assert.equal(wall('story').works.length,0);
 no(()=>act('claim'),'PRIZE');no(()=>act('reset'),'STEP');no(()=>submit(),'PENDING');
 const file=join(tmp,'interview.txt');review('preview',id,file);assert.ok(readFileSync(file,'utf8').includes(patch.title));
 review('reject',id);assert.equal(read().story.text,null);assert.deepEqual(read().draft,raw);
 const next=submit(a,patch).receipt.id,before=read();const stale=make('claim');
 db.exec("CREATE TRIGGER refuse BEFORE UPDATE ON junior_desks BEGIN SELECT RAISE(ABORT,'评审中断');END");
 assert.throws(()=>review('approve',next),/评审中断/);assert.deepEqual(read(),before);db.exec('DROP TRIGGER refuse');
 review('approve',next);assert.equal(read().step,5);no(()=>send(stale),'STALE');
 assert.equal(wall('story').works[0].text,patch.text);
 const old=a.profile(),take=make('claim');db.exec("CREATE TRIGGER stop_pay BEFORE INSERT ON junior_actions BEGIN SELECT RAISE(ABORT,'领取中断');END");
 assert.throws(()=>send(take),/领取中断/);assert.deepEqual(a.profile(),old);assert.equal(read().claim,null);
 db.exec('DROP TRIGGER stop_pay');
 const r=send(take);assert.equal(r.receipt.kept,false);assert.deepEqual(r.press.claim,r.receipt);
 assert.equal(r.profile.revision,old.revision+1);assert.equal(r.profile.coins,old.coins);assert.deepEqual(r.profile.outfit,old.outfit);
 assert.deepEqual(r.profile.inventory.caps,[['10157','小记者',0,'Infinity']]);
 assert.deepEqual(send(take).profile,r.profile);no(()=>act('claim'),'PRIZE');
 a.visit('book',20);assert.deepEqual(read().claim,r.receipt);
});

test('小记者 · 背包和寄售占用同款保留原帽，不追加盒币，不删除旧作品',t=>{
 const {a,db,actors,now,quiz,comment,notes,submit,act,make,read}=setup(t);
 quiz();comment();notes();submit();
 const copy=createJuniorPress({db,now,requireProfile:()=>a.profile(),getLiveActor:k=>actors.get(k),
  reserved:(owner,id)=>owner===a.account&&id==='10157',
  transaction:fn=>{db.exec('BEGIN');try{return fn();}finally{db.exec('ROLLBACK');}}});
 const test=copy.juniorPressAction(a.account,make('claim'),a.context);
 assert.equal(test.receipt.kept,true);assert.equal(read().claim,null);
 db.prepare("UPDATE users SET profile=json_set(profile,'$.inventory.caps',json(?)) WHERE account=?")
  .run(JSON.stringify([[10157,'原来的小记者',0,'Infinity']]),a.account);
 const original=a.profile();assert.equal(act('claim').receipt.kept,true);
 assert.deepEqual(a.profile(),original);assert.equal(read().story.state,'approved');
});

test('小记者 · 专题只展示通过的作品，分页不混类型，撤回后页数随之缩短',t=>{
 const {a,b,player,wall,quiz,comment,act,read,ask,notes,submit}=setup(t);
 const others=[a,b,player('薄荷','book'),player('椰子','book'),player('小树','book')];
 for(const p of others){quiz(p);comment(p);}
 assert.deepEqual(wall().works.map(e=>e.number),[5,4,3]);
 assert.deepEqual(wall('comment',99).works.map(e=>e.number),[2,1]);
 notes(b,'mayor');submit(b);assert.deepEqual(wall('story').works.map(e=>e.number),[2]);
 for(const p of others.slice(3))act('withdraw',{id:read(p).comment.id},p);
 assert.equal(wall('comment',2).page,1);assert.equal(wall('comment',2).pages,1);
 assert.equal(read(a).step,4);ask(0,'bird');assert.equal(read(b).guest,'mayor');
});

test('小记者 · 核实答题、提问、投稿、同单、审核与场景，客户端不能指定成绩或奖励',t=>{
 const {a,b,actors,send,make,store,read,act,quiz,comment,ask,pause}=setup(t);
 const q=make('enrol');
 for(const patch of [{version:-1},{grade:true},{number:1},{confirmed:false},{server:'1'},{hat:'10157'},
   {scene:1},{requestId:'1'},{action:'approve'},{owner:null},{action:'answer',choice:3,question:0},
   {action:'ask',question:0,guest:'constructor'}])no(()=>send({...q,...patch}),'FORM');
 no(()=>store.juniorPressAction(a.account,q,{}),'ROOM');no(()=>send({...q,owner:b.account}),'ROOM');
 actors.get(a.account).server=5;no(()=>send(q),'ROOM');actors.get(a.account).server=1;
 pause(true);no(()=>send(q),'PAUSE');pause(false);send(q);
 no(()=>send({...q,action:'claim'}),'CONFLICT');no(()=>send({...q,requestId:q.requestId.replaceAll('-','')}),'CONFLICT');
 for(const page of [0,-1,'2',1.5,1000001])no(()=>send({action:'wall',kind:'story',page}),'FORM');
 no(()=>send({action:'wall',kind:'account',page:1}),'FORM');
 quiz(b);
 for(const text of ['<推推>','　','www.abc.org','两\n行','苹果'.repeat(41),'x＠abc.net','联系方式123 4567'])no(()=>comment(b,text),'TEXT');
 no(()=>act('comment',{text:'写点新鲜事',publish:false},b),'FORM');
 comment(b);no(()=>ask(0,'constructor',b),'FORM');
 const work=make('file',{title:'小记者',text:'一二三四五六七八九十',publish:true},b);
 assert.throws(()=>send({...work,title:'abc\nabc'},b),{code:'STORY_TEXT'});
 no(()=>send({...work,title:'电话1234567'},b),'TEXT');
 pause(true);assert.equal(send(q).replayed,true);no(()=>act('answer',{question:0,choice:1}),'PAUSE');assert.equal(read().step,0);
});

test('小记者 HTTP · 同单同时报名、投稿和领奖都只有一次，旧单重读给最新进度',async t=>{
 const g=setup(t),{a,b,db,read,make,answer,notes}=g;
 const request=await activityApi(t,g),route='junior-press',action=route+'/action';
 assert.equal((await request(null,route)).status,401);assert.equal((await request(a,route)).press.step,-1);
 const enrol=make('enrol');assert.equal((await request(b,action,enrol)).status,409);
 assert.equal((await request(a,action,enrol,'https://example.org')).status,403);
 async function twice(q){
  const rows=await Promise.all([request(a,action,q),request(a,action,q)]);
  assert.deepEqual(rows.map(r=>r.status),[200,200]);assert.deepEqual(rows.map(r=>r.replayed).sort(),[false,true]);
  assert.deepEqual(rows[0].receipt,rows[1].receipt);return rows[0];
 }
 const joined=await twice(enrol);
 for(const [i,v]of [1,0,2].entries())answer(i,v);
 const comment=make('comment',{text:read().article.examples[0],publish:true});
 const reply=await twice(comment);assert.equal(reply.press.step,4);
 notes();const story=await twice(make('file',{publish:true,...read().draft}));assert.equal(story.press.step,5);
 assert.equal((await request(b,action,{action:'wall',kind:'story',page:1})).wall.works.length,1);
 const prize=await twice(make('claim'));
 assert.equal(prize.profile.inventory.caps.length,1);assert.equal(prize.profile.inventory.caps[0][0],'10157');
 const old=await request(a,action,enrol);assert.deepEqual(old.receipt,joined.receipt);assert.equal(old.press.step,5);
 assert.deepEqual(old.press.claim,prize.receipt);assert.equal(db.prepare('SELECT count(*) n FROM junior_works').get().n,2);
 assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[]);
});
