import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';
import {SPORTS_WEEK} from '../server/sports-season.mjs';

function fixture(t,o){
 const x=sceneActivity(t,o),{store,db,now,player}=x;
 const a=player('晨风','7'),b=player('青麦','1'),c=player('湖水','7');
 b.visit('7',20);
 const board=p=>store.getSports(p.account,p.context).sports;
 const read=(p=a)=>store.getScoreTopics(p.account,p.context).scoreTopics;
 const send=(body,p=a)=>store.scoreTopicAction(p.account,body,p.context);
 for(const p of [a,b])store.sportsAction(p.account,{action:'join',answers:p===a?[3,2,1]:[0,1,3],
   requestId:randomUUID(),ticket:board(p).ticket},p.context);
 const week=board(a).season.now.week;
 const score=(p=a,unit=16)=>db.prepare('INSERT INTO sports_scores VALUES(?,?,?,?,1)').run(p.account,week,'craft',unit);
 const earn=(table,kind,n)=>db.prepare('INSERT INTO '+table+' VALUES(?,?,?,?,?,?)').run(a.account,week,kind,randomUUID(),n,now());
 const post=(i=0,action='share',p=a)=>{
  const {server,account:owner,pages}=read(p),{topic,week,version,quote}=pages[i];
  return {owner,server,action,topic,week,version,quote:action==='share'?quote:'',requestId:randomUUID(),confirmed:true};
 };
 return {...x,a,b,c,read,send,board,week,score,earn,post};
}

test('五个原题分别使用单场分数、排名和已实领的奖励，推推本身不发奖',t=>{
 const {read,a,b,c,store,board,tick,week,score,earn,send,post}=fixture(t);
 assert.deepEqual(read().pages.map(v=>v.topic),[41452,41454,41446,41904,41906,41452,41454,41446,41904,41906]);
 assert.ok(read(c).pages.every(v=>!v.draft&&!v.card&&!v.quote));
 assert.throws(()=>send({...post(0,'share',c),quote:'0'.repeat(32)},c),{code:'TOPIC_EMPTY'});
 score();score(b,22);earn('sports_hearts','harvest',90);earn('sports_rings','delivery',100);
 assert.deepEqual(read().pages[0].draft.marks,[16,0,0,2,0,0,0,0,0]);
 tick(2*86400000);
 assert.equal(board(a).prizes.now.awards[0].amount,3);
 assert.equal(read().pages[1].draft,null);
 const claim=kind=>store.sportsAction(a.account,{action:'claim',week,kind,requestId:randomUUID(),
  ticket:board(a).ticket},a.context);
 claim('craft');a.visit('1');
 const draw=claim('wheel').receipt.amount;
 a.visit('7');
 const before=a.profile(),money=store.getBoxCrystals(a.account),ranks=board(a);
 const marks=[[16,0,0,2,0,0,3,0,0],[3,0,0,draw,0],[90,0,0],[0,100,0],[0,1,0]];
 for(const [i,want] of marks.entries()){
  const x=post(i),d=send(x);
  assert.equal(d.replayed,false);
  assert.deepEqual(d.scoreTopics.pages[i].card,{team:ranks.team,marks:want});
  assert.deepEqual(send(x).receipt,d.receipt);
  assert.throws(()=>send(post(i)),{code:'TOPIC_SAME'});
 }
 assert.deepEqual(read(b).pages.map(v=>v.others.length),[1,1,1,1,1,0,0,0,0,0]);
 assert.deepEqual(read(c).pages[4].others[0].marks,[0,1,0]);
 const other=JSON.stringify(read(b));
 for(const s of [a.account,a.profile().name,'pixels','message','requestId','balance'])assert.ok(!other.includes(s));
 assert.deepEqual(a.profile(),before);assert.deepEqual(money,store.getBoxCrystals(a.account));assert.deepEqual(board(a),ranks);
});

test('预览过时要重看，更新只替换一张，跨周和撤回后重放都不恢复旧帖',t=>{
 const {a,b,score,read,db,send,tick,post}=fixture(t);score();
 const stale=post();score(b,36);
 assert.throws(()=>send(stale),{code:'TOPIC_STALE'});
 const old=post(),reply=send(old);
 db.prepare('UPDATE sports_scores SET ribbons=80 WHERE account=?').run(a.account);
 assert.deepEqual(read(b).pages[0].others[0].marks.slice(0,4),[16,0,0,2]);
 assert.throws(()=>send({...old,requestId:randomUUID()}),{code:'TOPIC_CHANGED'});
 const update=post();send(update);
 assert.deepEqual(read(b).pages[0].others.map(v=>v.marks.slice(0,4)),[[80,0,0,1]]);
 tick(SPORTS_WEEK);
 assert.equal(read().pages[0].card,null);assert.equal(read().pages[5].version,2);
 const cancel=post(5,'remove'),gone=send(cancel);
 assert.deepEqual(send(cancel).receipt,gone.receipt);
 assert.deepEqual(send(old).receipt,reply.receipt);assert.equal(send(update).scoreTopics.pages[5].card,null);
 assert.equal(read(b).pages[5].others.length,0);assert.equal(read().pages[5].draft.marks[0],80);
 assert.equal(db.prepare('SELECT card FROM tuitui_scores').get().card,null);
 assert.ok(db.prepare('SELECT receipt FROM tuitui_score_receipts').all().every(r=>!r.receipt.includes('marks')));
 const aged=post(5);tick(SPORTS_WEEK);
 assert.throws(()=>send(aged),{code:'TOPIC_WEEK'});assert.equal(send(cancel).replayed,true);
 assert.ok(read().pages.every(v=>!v.card&&!v.draft));
});

test('成绩卡只看本人有效会话，校验站台和收据，写入失败整笔回滚',async t=>{
 let pause=false;
 const x=fixture(t,{isDeploymentDraining:()=>pause}),{store,a,b,read,send,score,post,db}=x;
 score();const draft=post(),call=await activityApi(t,x);
 const get='tuitui/sports',set=get+'/action';
 assert.equal((await call(null,get)).status,401);
 assert.equal((await call(b,get+'?account='+a.account)).status,400);
 assert.equal((await call(a,set+'?score=77',draft)).status,400);
 assert.equal((await call(a,get)).scoreTopics.pages[0].draft.marks[0],16);
 assert.equal((await call(b,set,draft)).status,409);
 assert.throws(()=>store.getScoreTopics(a.account,{}),{code:'SPORTS_ROOM'});
 for(const bad of [{score:7},{server:'1'},{version:1.2},{topic:'41452'},{topic:0},{team:'10250'},{confirmed:false},
  {card:{marks:[999]}},{text:'分享'},{quote:null},{owner:null},{action:'post'},{requestId:''}]){
   assert.equal((await call(a,set,{...draft,...bad})).status,400);
 }
 a.visit('7',20);assert.throws(()=>send(draft),{code:'TOPIC_STATION'});a.visit('7');
 pause=true;assert.throws(()=>send(draft),{code:'TOPIC_PAUSE'});pause=false;
 db.exec("CREATE TRIGGER stop_score BEFORE INSERT ON tuitui_score_receipts BEGIN SELECT RAISE(ABORT,'not recorded'); END");
 assert.throws(()=>send(draft),/not recorded/);assert.equal(read().pages[0].version,0);
 db.exec('DROP TRIGGER stop_score');
 const ok=await call(a,set,draft);assert.equal(ok.status,200);assert.equal(ok.replayed,false);
 assert.equal((await call(a,set,draft)).replayed,true);
 for(const bad of [{topic:41446},{action:'remove',quote:''},{quote:'0'.repeat(32)},{week:0},{version:1}]){
  assert.throws(()=>send({...draft,...bad}),{code:'TOPIC_REUSED'});
 }
 assert.equal((await call(b,get)).scoreTopics.pages[0].others.length,1);
 assert.equal(db.prepare('SELECT count(*) n FROM tuitui_score_receipts').get().n,1);
 assert.equal(db.prepare('SELECT count(*) n FROM tuitui_actions').get().n,0);
 assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[]);
});

function london(t,opt){
 const x=fixture(t,opt),{a,b,c,store}=x;
 const book=(p=a)=>store.getLondonTopics(p.account,p.context).london;
 const write=(req,p=a)=>store.londonTopicAction(p.account,req,p.context);
 const form=(index,choice,p=a)=>{
  const {server,account:owner,pages}=book(p),{topic,week,version}=pages[index];
  return {topic,week,version,server,owner,confirmed:true,requestId:randomUUID(),
   ...choice===null?{action:'remove'}:{action:'share',choice}};
 };
 return {...x,book,write,form};
}
test('伦敦话题 · 未入队也能回答，两个站台只合计选择，换项、撤回不影响赛季或钱包',t=>{
 const {a,b,c,book,form,write,read,board,db}=london(t);
 const before=[a,b,c].map(p=>p.profile()),wings=board(a).wings;
 assert.equal(board(c).team,null);
 const empty=book(c).pages;
 assert.deepEqual(empty.map(q=>q.topic),[41894,41896,41894,41896]);
 assert.equal(empty[2].answer,38);assert.ok(empty.every((q,i)=>(i===2||q.answer===undefined)&&!q.totals.length));
 const first=form(0,0,c);write(first,c);
 const vote=form(1,36,c);write(vote,c);
 write(form(0,40));write(form(0,38,b),b);write(form(1,36,b),b);write(form(1,1));
 const pages=book(c).pages;
 assert.deepEqual(pages[0].totals.map(x=>x.choice),[0,38,40]);
 assert.equal(pages[0].choice,0);
 assert.deepEqual(JSON.parse(JSON.stringify(pages[1].totals)),[{choice:36,count:2},{choice:1,count:1}]);
 assert.ok(pages.every(p=>p.totals.every(r=>Object.keys(r).sort().join()==='choice,count')));
 assert.throws(()=>write(form(0,40)),{code:'LONDON_SAME'});
 const update=form(0,38),outdated=form(0,302);
 write(update);assert.throws(()=>write(outdated),{code:'LONDON_CHANGED'});
 assert.equal(book(c).pages[0].totals[0].count,2);
 const drop=form(0,null,c);write(drop,c);assert.equal(write(drop,c).replayed,true);
 assert.equal(write(first,c).london.pages[0].choice,null);
 assert.throws(()=>write(form(0,null,c),c),{code:'LONDON_SAME'});
 assert.equal(book().pages[0].totals.length,1);
 assert.equal(read(c).team,null);assert.ok(read().pages.every(p=>p.card===null));
 assert.equal(db.prepare('SELECT count(*) n FROM tuitui_score_receipts').get().n,0);
 assert.deepEqual(before,[a,b,c].map(p=>p.profile()));assert.deepEqual(board(a).wings,wings);
});
test('伦敦话题 · 北京时间周四揭晓上周的金牌数，旧单不再计入，新周可以重选',t=>{
 const {a,b,book,week,form,write,now,tick,db}=london(t);
 tick(week+SPORTS_WEEK-now()-1);
 const final=form(0,38),late=form(1,4),r=write(final);
 assert.equal(r.london.pages[0].answer,undefined);
 tick(1);
 const next=book();
 assert.equal(next.week,week+SPORTS_WEEK);assert.equal(next.pages[0].choice,null);
 assert.equal(next.pages[2].choice,38);assert.equal(next.pages[2].answer,38);
 assert.equal(write(final).replayed,true);
 assert.throws(()=>write(late),{code:'LONDON_WEEK'});
 assert.throws(()=>write(form(2,39)),{code:'LONDON_WEEK'});
 assert.throws(()=>write({...form(0,2),week:next.week+SPORTS_WEEK}),{code:'LONDON_WEEK'});
 write(form(0,302));const remove=form(2,null);write(remove);
 assert.equal(book().pages[2].choice,null);assert.deepEqual(book(b).pages[2].totals,[]);
 assert.equal(book().pages[0].choice,302);
 tick(SPORTS_WEEK);
 assert.deepEqual(write(final).receipt,r.receipt);
 assert.equal(write(remove).replayed,true);
 assert.equal(book().pages[2].choice,302);
 assert.equal(db.prepare('SELECT count(*) n FROM london_receipts').get().n,3);
 assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[]);
});
test('伦敦话题 · 站台凭据和收据逐项核对，维护期间可查旧单，收据失败不改大家的选择',t=>{
 let paused=false;
 const {a,b,book,form,write,store,db}=london(t,{isDeploymentDraining:()=>paused});
 const input=form(0,37);
 assert.throws(()=>store.getLondonTopics(a.account,{}),{code:'SPORTS_ROOM'});
 assert.throws(()=>write(input,b),{code:'LONDON_ROOM'});
 a.visit('7',20);assert.throws(()=>write(input),{code:'LONDON_ROOM'});a.visit('7');
 db.exec("CREATE TRIGGER stop_london BEFORE INSERT ON london_receipts BEGIN SELECT RAISE(ABORT,'not recorded'); END");
 assert.throws(()=>write(input),/not recorded/);
 assert.equal(book().pages[0].version,0);assert.deepEqual(book(b).pages[0].totals,[]);
 db.exec('DROP TRIGGER stop_london');
 const first=write(input);paused=true;
 assert.equal(write(input).replayed,true);
 assert.throws(()=>write(form(0,38)),{code:'LONDON_PAUSE'});
 for(const patch of [{choice:38},{week:input.week-SPORTS_WEEK},{version:1},
  {requestId:input.requestId.replaceAll('-','')},{...form(0,null),requestId:input.requestId}]){
  const body={...input,...patch};if(body.action==='remove')delete body.choice;
  assert.throws(()=>write(body),{code:'LONDON_REUSED'});
 }
 assert.deepEqual(write(input).receipt,first.receipt);
 assert.equal(db.prepare('SELECT count(*) n FROM london_receipts').get().n,1);
});
test('伦敦话题 · 真实请求只收明确确认的数字或项目，双击只有一份，榜单没有姓名和账号',async t=>{
 const x=london(t),{a,b,book,form}=x;
 const changed=[],call=await activityApi(t,x,{onProfile:p=>changed.push(p.revision)});
 const get='tuitui/london',post=get+'/action',formA=form(0,38);
 assert.equal((await call(null,get)).status,401);
 assert.equal((await call(a,get+'?topic=41894')).status,400);
 assert.equal((await call(a,post+'?choice=0',formA)).status,400);
 assert.equal((await call(a,get)).london.week,book().week);
 for(const patch of [{choice:-1},{choice:303},{choice:0.1},{choice:null},{choice:'38'},{topic:41896,choice:37},
  {topic:41896,choice:0},{topic:41892},{topic:'41894'},{action:'remove'},{confirmed:false},{name:'小明'},
  {answer:38},{team:'10247'},{text:'三十八枚'},{account:b.account},{totals:[]},{coins:5000},{requestId:'x'},{version:-1}]){
  assert.equal((await call(a,post,{...formA,...patch})).status,400);
 }
 const replies=await Promise.all([call(a,post,formA),call(a,post,formA)]);
 assert.deepEqual(replies.map(r=>r.replayed).sort(),[false,true]);
 assert.deepEqual(replies[0].receipt,replies[1].receipt);assert.equal(replies[0].profile,undefined);
 const row=(await call(b,get)).london.pages[0];
 assert.deepEqual(row.totals,[{choice:38,count:1}]);assert.equal(row.choice,null);
 const one=form(1,1),two=form(1,2);
 const diff=await Promise.all([call(a,post,one),call(a,post,two)]);
 assert.deepEqual(diff.map(r=>r.status).sort(),[200,409]);assert.deepEqual(changed,[]);
 assert.equal(book(b).pages[1].totals.length,1);
});
