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

function forumGame(t,options={}){
 const g=sceneActivity(t,options),{player,store}=g;
 const a=player('露珠','7'),b=player('青麦','7');
 b.visit('7',20);
 const read=(p=a)=>store.getLondonForum(p.account,p.context).forum;
 const act=(cmd,p=a)=>store.londonForumAction(p.account,cmd,p.context);
 const command=(action,p=a,answers)=>{
  const {account:owner,ticket,server,topic,version}=read(p);
  const base={owner,server,ticket,topic,action};
  if(action==='browse')return {...base,page:answers};
  return {...base,requestId:randomUUID(),confirmed:true,version,
   ...(action==='reply'?{answers:answers??{known:[2,7,15],favourites:[2,36],leader:1,gold:37}}:{})};
 };
 const count=()=>g.db.prepare('SELECT count(*) AS n FROM forum_london_receipts').get().n;
 const replace=(p,value)=>g.db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(value),p.account);
 return {...g,a,b,read,act,command,replace,count};
}
function forumError(id,fn){assert.throws(fn,e=>e.code==='FORUM_LONDON_'+id);}

test('伦敦奥运大猜想 396676 · 未入队答完四题即可领两颗真白钻，猜错照发，卖完重查收据不补发',t=>{
 const {store,a,b,read,command,act,count}=forumGame(t);
 const board=()=>store.getLondonTopics(a.account,a.context).london;
 const old=a.profile(),before=board();
 assert.equal(read().topic,396676);assert.equal(read().version,0);
 assert.equal(read().post,null);assert.equal(read().pages,0);
 forumError('REPLY',()=>act(command('claim')));
 const post=command('reply'),receipt=act(post);
 assert.equal(receipt.forum.mine.visible,true);assert.equal(receipt.forum.mine.claimed,false);
 assert.deepEqual(receipt.forum.post,{number:1,answers:post.answers});
 assert.equal(receipt.profile,undefined);assert.deepEqual(a.profile(),old);
 const other=read(b);
 assert.equal(other.mine,null);assert.deepEqual(other.post,receipt.forum.post);
 for(const s of [a.account,old.name,post.ticket,post.requestId])assert.ok(!JSON.stringify(other).includes(s));
 forumError('DUPLICATE',()=>act(command('reply')));
 const prize=command('claim'),win=act(prize);
 assert.deepEqual(win.profile.inventory.gems,[...old.inventory.gems,['12028','月光白钻'],['12028','月光白钻']]);
 assert.deepEqual(win.receipt.reward,{item:'12028',quantity:2,before:0,after:2,revision:win.profile.revision});
 assert.equal(win.profile.coins,old.coins);assert.equal(count(),2);
 assert.deepEqual(board(),before);
 assert.equal(store.getSports(a.account,a.context).sports.team,null);
 assert.equal(act(prize).replayed,true);assert.deepEqual(act(prize).receipt,win.receipt);
 forumError('RECEIVED',()=>act(command('claim')));
 a.visit('bank');
 const sale={items:[{itemId:'12028',quantity:2}],requestId:randomUUID()};
 assert.equal(store.recycleMinerals(a.account,sale).sale.coins,400);
 assert.equal(store.recycleMinerals(a.account,sale).replayed,true);
 assert.deepEqual(a.profile().inventory.gems,old.inventory.gems);
 assert.equal(a.profile().coins,old.coins+400);
 a.visit('7');
 const later=act(prize);
 assert.equal(later.forum.diamonds,0);assert.equal(later.replayed,true);
 assert.deepEqual(later.receipt,win.receipt);assert.equal(later.profile.coins,old.coins+400);
 assert.deepEqual(later.profile.inventory.gems,old.inventory.gems);
 assert.equal(count(),2);
});

test('论坛回帖 · 项目列表、国家编号和金牌数由服务端核对，不接受昵称、原帖外的题号或夹带奖励',t=>{
 const {a,b,command,act,count,read}=forumGame(t);
 const body=command('reply'),old=read();
 for(const patch of [{confirmed:false},{server:0},{topic:41894},{topic:41896},{version:-1},{page:2},{bonus:2},{requestId:'a'}])
  forumError('FORM',()=>act({...body,...patch}));
 for(const patch of [{known:null},{known:[]},{known:[1,1]},{known:[36,35]},{known:[37]},{known:[0]},{known:['7']},
   {favourites:[]},{favourites:[0,4]},{favourites:[1,36,37]},{leader:0},{leader:85},{leader:'5'},{gold:'0'},
   {gold:-1},{gold:303},{gold:3.2},{name:'不要存名字'},{extra:1}])
  forumError('ANSWERS',()=>act({...body,answers:{...body.answers,...patch}}));
 forumError('ROOM',()=>act(body,b));
 forumError('ROOM',()=>act({...body,server:20}));
 forumError('PAGE',()=>act(command('browse',a,0)));
 assert.equal(count(),0);assert.deepEqual(read(),old);
 const all=Array.from({length:36},(_,i)=>i+1);
 const answers={known:all,favourites:all,leader:84,gold:302};
 assert.deepEqual(act({...body,answers}).forum.mine.answers,answers);
 forumError('REUSE',()=>act(body));
 const other=command('reply',b,{known:[1],favourites:[25],leader:5,gold:0});
 assert.equal(act(other,b).forum.mine.answers.gold,0);
});

test('论坛回帖 · 两站匿名翻楼，撤下后仍能查看自己的楼层和领奖，过期页不能改回公开',t=>{
 const {a,b,read,command,act,tick}=forumGame(t);
 const first=command('reply');
 act(first);
 act(command('reply',b,{known:[2],favourites:[16,36],leader:5,gold:38}),b);
 assert.deepEqual(Object.keys(read().post).sort(),['answers','number']);
 assert.equal(read().page,1);assert.equal(read().pages,2);assert.equal(read().post.number,2);
 assert.deepEqual(act(command('browse',b,2),b).forum.post.answers,first.answers);
 const hide=command('hide'),expired=command('claim'),hidden=act(hide);
 assert.equal(hidden.forum.pages,1);assert.equal(hidden.forum.mine.visible,false);
 assert.deepEqual(hidden.forum.mine.answers,first.answers);
 assert.ok(!JSON.stringify(read(b)).includes('[2,7,15]'));
 assert.equal(act(command('browse',b,100),b).forum.post.number,2);
 forumError('STALE',()=>act(expired));
 forumError('VISIBILITY',()=>act(command('hide')));
 const old=act(first);assert.equal(old.replayed,true);assert.equal(old.forum.mine.visible,false);
 act(command('claim'));tick(SPORTS_WEEK*9);
 a.visit('7',20);
 forumError('ROOM',()=>act(hide));
 assert.equal(read().mine.claimed,true);assert.equal(read().mine.visible,false);
 const again=act(command('show'));
 assert.equal(again.forum.mine.number,1);
 assert.equal(read(b).pages,2);assert.equal(act(command('browse',b,2),b).forum.post.number,1);
 forumError('RECEIVED',()=>act(command('claim')));
 assert.equal(read().diamonds,2);
});

test('参与奖 · 一个空位时留奖，写收据故障要连两颗钻石一起退回，原有旧编号也计数',t=>{
 let drain=false;
 const {a,act,command,read,db,replace,count}=forumGame(t,{isDeploymentDraining:()=>drain});
 const body=command('reply');
 drain=true;forumError('WAIT',()=>act(body));drain=false;act(body);
 const grant=command('claim'),p=a.profile(),full=structuredClone(p);
 full.inventory.gems=Array.from({length:1999},()=>['12039','鹅卵石']);
 full.inventory.gems[0]=['3','月光白钻'];
 replace(a,full);
 const before=read();
 assert.equal(before.diamonds,1);assert.equal(before.space,1);
 forumError('FULL',()=>act(grant));
 assert.equal(count(),1);assert.deepEqual(read(),before);assert.deepEqual(a.profile().inventory.gems,full.inventory.gems);
 full.inventory.gems.pop();replace(a,full);
 assert.equal(read().space,2);
 db.exec("CREATE TRIGGER stop_diamond BEFORE INSERT ON forum_london_receipts BEGIN SELECT RAISE(ABORT,'write stopped'); END;");
 assert.throws(()=>act(grant),/write stopped/);
 assert.equal(read().mine.claimed,false);assert.equal(read().version,1);assert.equal(count(),1);
 assert.deepEqual(a.profile(),full);
 db.exec('DROP TRIGGER stop_diamond');
 const done=act(grant);
 assert.equal(done.receipt.reward.before,1);assert.equal(done.receipt.reward.after,3);
 assert.equal(done.forum.diamonds,3);assert.equal(done.forum.space,0);assert.equal(count(),2);
 assert.equal(done.profile.inventory.gems.length,2000);
 drain=true;assert.equal(act(grant).replayed,true);assert.equal(count(),2);
});

test('大猜想 HTTP · 两站投稿各自领奖，重复请求和并发新单只发两颗，访客和错房间不能读取或代领',async t=>{
 const g=forumGame(t),{a,b,actors,command,read,replace,count}=g;
 const api=await activityApi(t,g),path='forum/london',post=(p,b,origin)=>api(p,path+'/action',b,origin);
 const reply=command('reply'),initial=read();
 assert.equal((await api(null,path)).status,401);
 assert.equal((await api(a,path+'?id=2')).status,400);
 assert.deepEqual((await api(a,path)).forum,initial);
 assert.equal((await post(b,reply)).status,409);
 assert.equal((await post(a,reply,'https://elsewhere.invalid')).status,403);
 const actor=actors.get(a.account),original=a.profile();
 actor.scene='bank';
 assert.equal((await api(a,path)).status,409);
 actor.scene=original.scene;actor.owner=b.account;
 replace(a,{...original,visitOwner:b.account});
 assert.equal((await post(a,reply)).code,'FORUM_LONDON_VISIT');
 replace(a,original);delete actor.owner;
 assert.equal(count(),0);
 const dup=await Promise.all([post(a,reply),post(a,reply)]);
 assert.deepEqual(dup.map(r=>r.status),[200,200]);
 assert.deepEqual(dup.map(r=>r.replayed).sort(),[false,true]);
 assert.equal(dup[0].profile,undefined);
 const list=await post(b,command('browse',b,1));
 assert.deepEqual(list.forum.post.answers,reply.answers);
 assert.equal(list.profile,undefined);assert.equal(list.receipt,undefined);
 const prize=command('claim');
 assert.equal((await post(b,prize)).status,409);
 const gifts=await Promise.all([post(a,prize),post(a,{...prize,requestId:randomUUID()})]);
 assert.deepEqual(gifts.map(r=>r.status).sort(),[200,409]);
 assert.equal(read().diamonds,2);assert.equal(read(b).diamonds,0);
 await post(b,command('reply',b,{known:[8],favourites:[34],leader:5,gold:38}));
 const won=command('claim',b);
 const claims=await Promise.all([post(b,won),post(b,won)]);
 assert.deepEqual(claims.map(r=>r.replayed).sort(),[false,true]);
 assert.equal(read(b).diamonds,2);assert.equal(count(),4);
});
