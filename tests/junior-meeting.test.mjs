import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {join} from 'node:path';
import {readFileSync,writeFileSync,statSync} from 'node:fs';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';
import {reviewMeeting} from '../scripts/review-junior-meeting.mjs';

const no=(fn,code)=>assert.throws(fn,{code:'MEETING_'+code});
function setup(t){
 let paused=false;
 const x=sceneActivity(t,{isDeploymentDraining:()=>paused}),{store,filename,player,now}=x;
 const a=player('小山茶','7'),b=player('小橘子','book'),c=player('丝瓜','book');
 b.visit('book',20);
 function qualify(p=b){
  function press(action,fields={}){
   const {account,context}=p;
   const {scene,server,version}=store.getJuniorPress(account,context).press;
   return store.juniorPressAction(account,{action,owner:account,confirmed:true,scene,server,version,requestId:randomUUID(),...fields},context).press;
  }
  let s=press('enrol');
  for(const [question,choice] of [1,0,2].entries())s=press('answer',{question,choice});
  press('comment',{text:s.article.examples[0],publish:true});
  for(const question of [1,2,0])s=press('ask',{guest:'bird',question});
  s=press('file',{...s.draft,publish:true});assert.equal(s.step,5);assert.equal(s.claim,null);
 }
 const send=(q,p=a)=>store.juniorMeetingAction(p.account,q,p.context);
 const get=(p=a,tab='all',page=1,thread)=>send({action:'board',tab,page,...(thread?{thread}:{})},p);
 const read=p=>get(p).meeting;
 const mine=p=>get(p,'mine').board.rows;
 const thread=(id,p=a,i=1)=>get(p,'thread',i,id).board;
 const make=(p,action,extra={})=>{
  const {version,server,scene}=read(p);
  return {owner:p.account,action,version,requestId:randomUUID(),server,scene,confirmed:true,...extra};
 };
 const act=(p,action,fields)=>send(make(p,action,fields),p);
 const ask=(p=a,text=read(p).examples[0])=>act(p,'ask',{text,publish:true}).receipt.id;
 const answer=(id,p=b,text=thread(id,p).sample)=>act(p,'answer',{thread:id,text,publish:true}).receipt.id;
 const remove=(p,id)=>act(p,'withdraw',{id});
 const review=(command,id,file)=>reviewMeeting(filename,command,id,file,now);
 return {...x,a,b,c,read,qualify,get,thread,mine,make,act,send,ask,answer,remove,review,pause:v=>paused=v};
}

test('记者节 · 不用报名也能提问，不等回答就能领一百颗活动糖，不改变背包与盒币',t=>{
 const {a,b,read,act,make,send,ask,thread,get,db}=setup(t);
 const before=a.profile(),history=db.prepare('SELECT * FROM junior_desks').all();
 no(()=>act(a,'claim'),'PRIZE');assert.equal(read().number,null);assert.equal(read().candy,0);
 const id=ask(),q=thread(id,b);
 assert.equal(q.question.text,read().examples[0]);assert.equal(q.question.number,1);assert.equal(q.question.mine,false);
 assert.equal(q.question.answers,0);assert.equal(q.canAnswer,false);assert.equal(q.sample,null);
 assert.equal(get(b,'open').board.rows.length,1);assert.equal(read().qualified,true);
 no(()=>ask(),'SAME');no(()=>act(b,'claim'),'PRIZE');
 const take=make(a,'claim'),r=send(take);
 assert.equal(r.receipt.candy,100);assert.equal(r.meeting.candy,100);assert.equal(r.replayed,false);
 assert.equal(send(take).replayed,true);assert.deepEqual(send(take).receipt,r.receipt);
 ask(a,read().examples[1]);no(()=>act(a,'claim'),'PRIZE');a.visit('book',20);
 assert.equal(read().candy,100);no(()=>send(take),'ROOM');
 assert.deepEqual(a.profile().inventory,before.inventory);assert.equal(a.profile().coins,before.coins);
 assert.deepEqual(db.prepare('SELECT * FROM junior_desks').all(),history);
});

test('记者节 · 小记者资格取自选拔结果，不靠盒帽，不能回答自己，回答不给提问奖励',t=>{
 const {a,b,c,qualify,thread,read,act,ask,answer,remove,get}=setup(t);
 const id=ask();no(()=>answer(id,b,'我来帮你。'),'REPORTER');
 qualify();assert.equal(read(b).reporter,true);assert.equal(thread(id,b).canAnswer,true);
 const text=thread(id,b).sample,other=answer(id);
 assert.equal(thread(id,b).canAnswer,false);assert.equal(thread(id,c).rows[0].text,text);
 assert.equal(thread(id,c).rows[0].mine,false);assert.equal(thread(id,b).rows[0].mine,true);
 no(()=>answer(id,b,text),'ANSWERED');assert.equal(get(a,'open').board.rows.length,0);
 no(()=>act(b,'claim'),'PRIZE');no(()=>remove(a,other),'POST');
 remove(b,other);assert.equal(get(c,'open').board.rows.length,1);
 const own=ask(b);no(()=>answer(own,b,text),'OWN');
 qualify(c);answer(own,c);assert.equal(read(c).qualified,false);assert.equal(read(b).qualified,true);
 const reply=thread(own,b).rows[0];
 assert.deepEqual(Object.keys(reply).sort(),['answers','id','mine','number','state','text','thread']);
 no(()=>thread(reply.id,c),'GONE');
});

test('记者节 · 自写问题审后才能展示和领糖，退回能改写，旧收据只读最新进度',t=>{
 const {a,b,read,make,send,get,mine,ask,act,thread,review,tmp,db}=setup(t);
 const text='采访记录特别长，能先摘出一句当标题吗？';
 const request=make(a,'ask',{text,publish:true}),old=send(request),id=old.receipt.id;
 assert.equal(old.receipt.state,'pending');assert.equal(mine()[0].text,text);assert.equal(read().qualified,false);
 no(()=>act(a,'claim'),'PRIZE');no(()=>thread(id,b),'GONE');
 assert.equal(get(b).board.rows.length,0);assert.doesNotMatch(review('list'),/特别长/);
 const target=join(tmp,'问题.txt');review('preview',id,target);
 assert.equal(statSync(target).mode&0o777,0o600);assert.ok(readFileSync(target,'utf8').includes(text));
 assert.throws(()=>review('preview',id,target));assert.throws(()=>review('preview',id,join(tmp,'问题.html')));
 review('reject',id);assert.equal(mine()[0].text,null);assert.equal(read().qualified,false);
 const accepted=ask(a,text),stale=make(a,'claim');
 db.exec("CREATE TRIGGER stop_check BEFORE UPDATE ON junior_meet_people BEGIN SELECT RAISE(ABORT,'中断审核');END");
 assert.throws(()=>review('approve',accepted),/中断审核/);assert.equal(mine()[0].state,'pending');
 db.exec('DROP TRIGGER stop_check');review('approve',accepted);
 no(()=>send(stale),'STALE');assert.equal(thread(accepted,b).question.text,text);
 const repeat=send(request);assert.equal(repeat.replayed,true);assert.deepEqual(repeat.receipt,old.receipt);
 assert.equal(repeat.meeting.qualified,true);act(a,'claim');assert.equal(read().candy,100);
});

test('记者节 · 问题撤回时一起移除已展示、待审和辅导员回复，保留提问资格',t=>{
 const {a,b,c,read,qualify,thread,ask,answer,remove,review,make,send,act,mine,db,tmp}=setup(t);
 qualify(b);qualify(c);
 const id=ask(),reply=answer(id),custom=answer(id,c,'我会先听听对方想说什么。');
 assert.equal(thread(id).rows.length,1);assert.equal(thread(id,c).canAnswer,false);
 const file=join(tmp,'核对.txt');review('preview',custom,file);
 assert.ok(readFileSync(file,'utf8').includes(thread(id).question.text));
 const manual=join(tmp,'纸条.txt');writeFileSync(manual,'可以先从熟悉的故事聊起。');
 review('answer',id,manual);assert.equal(thread(id).rows[0].number,null);assert.equal(thread(id).rows[0].mine,false);
 const stale=make(b,'withdraw',{id:reply});
 remove(a,id);no(()=>thread(id,b),'GONE');
 assert.equal(mine(c)[0].state,'closed');assert.equal(mine(b)[0].state,'closed');
 no(()=>send(stale,b),'STALE');assert.throws(()=>review('approve',custom));assert.throws(()=>review('answer',id,manual));
 assert.equal(db.prepare('SELECT count(*) n FROM junior_meet_posts WHERE text IS NOT NULL').get().n,0);
 assert.equal(read().qualified,true);act(a,'claim');assert.equal(read().candy,100);
 assert.equal(db.prepare('SELECT count(*) n FROM junior_meet_actions WHERE receipt LIKE ?').get('%我会先听%').n,0);
});

test('记者节 · 自写问题没有冒充原答的示范，玩家与本机辅导员可各答一次并撤回',t=>{
 const {a,b,ask,answer,qualify,thread,review,mine,remove,tmp,read}=setup(t);
 qualify();const id=ask(a,'你怎样记下新朋友介绍的故事？');review('approve',id);
 assert.equal(thread(id,b).sample,null);
 const msg='先写下日期，再按照讲故事的次序整理。',first=answer(id,b,msg);
 assert.equal(thread(id,a).rows.length,0);review('reject',first);assert.equal(mine(b)[0].text,null);
 const second=answer(id,b,msg);review('approve',second);assert.equal(thread(id,a).rows[0].text,msg);
 const note=join(tmp,'本机来信.txt');writeFileSync(note,'有疑问的地方，记得向对方确认。');
 review('answer',id,note);const user=thread(id).rows.find(row=>!row.number);
 assert.ok(user&&!user.mine);assert.throws(()=>review('answer',id,note));
 assert.throws(()=>review('recall',second));no(()=>remove(b,user.id),'POST');
 review('recall',user.id);assert.equal(thread(id).rows.length,1);
 remove(b,second);assert.equal(thread(id).rows.length,0);assert.equal(read(b).candy,0);
});

test('记者节 · 待回答和我的记录分别翻页，撤回后重新核准页数与回答数',t=>{
 const {a,b,c,player,qualify,get,thread,ask,answer,remove,review,tmp}=setup(t);
 qualify();qualify(c);
 const ids=[ask()];
 for(const who of ['桂花','半夏','白露'])ids.push(ask(player(who,'1')));
 assert.deepEqual(get(b,'open').board.rows.map(x=>x.id),ids.slice(1).reverse());
 assert.equal(get(b,'open',2).board.rows[0].id,ids[0]);
 for(const id of ids)answer(id);
 answer(ids[0],c);
 const file=join(tmp,'答复.txt');writeFileSync(file,'试试聊聊有意思的小事。');review('answer',ids[0],file);
 assert.equal(thread(ids[0]).question.answers,3);assert.equal(thread(ids[0]).pages,2);
 assert.equal(thread(ids[0],c,4).rows.length,1);assert.equal(get(b,'mine').board.pages,2);
 assert.deepEqual(get(a,'open').board.rows,[]);
 remove(a,ids[0]);assert.equal(get(c,'all',2).board.page,1);assert.equal(get(b,'mine',2).board.rows[0].state,'closed');
});

test('记者节 · 身份、版本和确认必须匹配，糖果与原单同时保存',t=>{
 const {a,b,read,send,make,ask,act,db,pause}=setup(t);
 const base=make(a,'ask',{publish:true,text:'采访时可以记几个问题？'});
 for(const extra of [{publish:false},{requestId:'bad'},{confirmed:false},{thread:4},{role:'staff'},{reporter:true},
  {candy:100},{text:'我的电话 １２３４５６７８'},{text:'看 https://site.test'},{text:'写\n两行'},{text:'<a>'},{text:'问'.repeat(101)}])
  assert.throws(()=>send({...base,...extra}),{status:400});
 no(()=>send({...base,owner:b.account}),'ROOM');no(()=>send({...base,scene:'4'}),'ROOM');
 no(()=>send({...base,server:20}),'ROOM');
 for(const bad of [{action:'board',tab:'thread',page:0},{action:'board',tab:'mine',page:1,owner:a.account},
  {action:'board',tab:'toString',page:1},{action:'withdraw',id:2}])no(()=>send(bad),'INPUT');
 assert.equal(read().version,0);pause(true);no(()=>send(base),'PAUSE');pause(false);
 const token=send(base);no(()=>send({...base,text:'我想先问问天气。'}),'CONFLICT');
 no(()=>send({...base,requestId:randomUUID()}),'STALE');ask();const claim=make(a,'claim');
 db.exec("CREATE TRIGGER fail_receipt BEFORE INSERT ON junior_meet_actions BEGIN SELECT RAISE(ABORT,'无法写入');END");
 assert.throws(()=>send(claim),/无法写入/);assert.equal(read().candy,0);assert.equal(read().version,2);
 db.exec('DROP TRIGGER fail_receipt');const result=send(claim);assert.equal(result.meeting.candy,100);
 pause(true);assert.deepEqual(send(claim).receipt,result.receipt);assert.deepEqual(send(base).receipt,token.receipt);
 pause(false);no(()=>act(a,'claim'),'PRIZE');
 assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[]);
});

test('记者节 HTTP · 自写内容待审且不可越站，重复提问和领糖按同单核对',async t=>{
 const x=setup(t),{a,b,db,read,make,review}=x;
 const request=await activityApi(t,x),route='junior-meeting/action',board={action:'board',tab:'all',page:1};
 assert.equal((await request(null,route,board)).status,401);
 assert.equal((await request(a,route,board)).meeting.qualified,false);
 const post=make(a,'ask',{text:'你在采访前会准备笔记本吗？',publish:true});
 assert.equal((await request(b,route,post)).status,409);
 assert.equal((await request(a,route,post,'https://example.org')).status,403);
 async function twice(q){
  const rows=await Promise.all([request(a,route,q),request(a,route,q)]);
  assert.deepEqual(rows.map(r=>r.status),[200,200]);assert.deepEqual(rows.map(r=>r.replayed).sort(),[false,true]);
  assert.deepEqual(rows[0].receipt,rows[1].receipt);return rows[0];
 }
 const r=await twice(post);assert.equal(r.receipt.state,'pending');
 assert.deepEqual((await request(b,route,board)).board.rows,[]);review('approve',r.receipt.id);
 const shown=await request(b,route,board);assert.equal(shown.board.rows[0].text,post.text);
 assert.equal(shown.meeting.number,null);assert.equal(shown.board.rows[0].mine,false);
 const pay=await twice(make(a,'claim'));assert.equal(pay.receipt.candy,100);assert.equal(read().candy,100);
 assert.equal(db.prepare('SELECT count(*) n FROM junior_meet_posts').get().n,1);
 assert.equal(db.prepare('SELECT count(*) n FROM junior_meet_actions').get().n,2);
});
