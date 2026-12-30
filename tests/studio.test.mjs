import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {createStore} from '../server/store.mjs';
import {fleaItemDescriptor} from '../server/flea-catalog.mjs';
import {createApi} from '../server/api.mjs';
import {randomUUID} from 'node:crypto';
import {createDrawGuessRooms} from '../server/drawguess-rooms.mjs';
import {review} from '../scripts/review-studio.mjs';
import {checkDrawing} from '../server/studio-sketches.mjs';
import {existsSync} from 'node:fs';

import {sceneActivity as studio,listenActivity} from './helpers/scene-activity.mjs';
const art=(n=2)=>({action:'submit',content:[['#1190ff',4,n,16,290,415],['#fa5719',9,350,70]],forReview:true,requestId:'art-instance-'+n});
const throws=(fn,code)=>assert.throws(fn,{code});

test('未确认、越界、非色号、纯橡皮、超长、任意字段、禁言与离场均不收稿',t=>{
  const {actors,store,player,db,now}=studio(t),a=player();
  for(const content of [null,[],[[]],[[3,4,6,1]],[['#ffffff',5,6,3]],[['#ffffff\n',5,6,3]],
    [['#ff0022',1,1]],...['1',1.5,0,37].map(v=>[['#aa0011',v,20,30]]),
    [['#662244',2,0,540]],[['#bbccee',3,720,0]],[['url(1)',3,8,-4]],Array(361).fill(art().content[0]),
    [['#bcd144',8,...Array(12002).fill(0)]]]){
    throws(()=>a.act({...art(),content}),'PAINT_DRAWING');
  }
  assert.equal(checkDrawing([['#00ff00',36,719,539]])[0][1],36);
  throws(()=>a.act({...art(),forReview:false}),'STUDIO_CONSENT');
  throws(()=>a.act({...art(),state:'approved'}),'STUDIO_FIELDS');
  throws(()=>a.act({action:'list',page:0,mine:false}),'STUDIO_PAGE');
  throws(()=>a.act({action:'approve'}),'STUDIO_FIELDS');
  db.prepare('INSERT INTO moderation_accounts VALUES(?,?,?,?,?)').run(a.account,1,now()+5000,0,now());
  throws(()=>a.act(art()),'MODERATION_MUTED');
  assert.equal(a.mine().length,0);
  throws(()=>store.getStudio(a.account,'paint',{}),'STUDIO_SCENE');
  actors.get(a.account).server=2;throws(a.read,'STUDIO_SCENE');
  a.visit('book');throws(()=>a.act(art()),'STUDIO_SCENE');
  a.visit('paintingRoom');actors.delete(a.account);throws(a.read,'STUDIO_SCENE');
});
test('画室任务 1031：真实提交后看展，不能自刷、重放或报告假进度，正常交回任务领奖',t=>{
  const {store,player,db}=studio(t),a=player();
  a.mission('1031',1);
  const lesson=a.read().works[0];assert.equal(lesson.state,'lesson');
  assert.equal(a.view(lesson.id).advanced,undefined);
  throws(()=>store.recordTrustedAction(a.account,'specialAction',{action:'paintingSubmitted',receiptId:'invented',success:true}),'MISSION_EVIDENCE');
  const before=a.profile(),saved=a.act(art());
  assert.equal(saved.work.state,'pending');assert.equal(saved.advanced,true);
  assert.equal(a.progress().stepIndex,2);assert.equal(saved.profile.revision,before.revision+1);
  assert.equal(a.mine()[0].id,saved.work.id);
  assert.equal(a.act(art()).replayed,true);assert.equal(a.view(saved.work.id).advanced,undefined);
  assert.equal(a.progress().status,'active');
  assert.equal(a.view(lesson.id).advanced,true);assert.equal(a.view(lesson.id).advanced,undefined);
  assert.equal(a.progress().status,'ready');assert.equal(a.profile().coins,before.coins);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM mission_receipts WHERE account=?').get(a.account).n,2);
  store.missionAction(a.account,{action:'claim',missionId:'1031'});
  assert.equal(a.profile().coins,before.coins+240);
});
test('两位作者：默认私有、本机预览、批准展示、双向屏蔽、撤回即时隐藏、旧操作不能复活',t=>{
  const {db,player,tmp,filename,now}=studio(t),a=player(),b=player('画室观众');
  const {work:{id}}=a.act(art());
  assert.equal(b.read().works.length,3);
  throws(()=>b.view(id),'STUDIO_MISSING');throws(()=>b.withdraw(id),'STUDIO_MISSING');
  const dest=join(tmp,'preview.svg');
  assert.match(review(filename,'list'),new RegExp(id));
  assert.equal(existsSync(dest),false);
  review(filename,'preview',id,dest);assert.match(readFileSync(dest,'utf8'),/<polyline.*<circle/);
  assert.throws(()=>review(filename,'preview',id,dest));assert.throws(()=>review(filename,'preview',id,join(tmp,'foo.html')));
  review(filename,'approve',id);
  assert.doesNotMatch(review(filename,'list'),new RegExp(id));assert.throws(()=>review(filename,'approve',id));
  const row=b.read().works[0];
  assert.equal(row.mine,false);assert.equal(row.id,id);assert.match(row.title,/阿木学徒/);
  assert.deepEqual(b.view(id).work.content,art().content);
  assert.equal(JSON.stringify(row).includes(a.account),false);
  db.prepare('INSERT INTO social_blocks(actor,target,created_at) VALUES(?,?,?)').run(a.account,b.account,now());
  assert.equal(b.read().works.length,3);throws(()=>b.view(id),'STUDIO_MISSING');
  db.prepare('DELETE FROM social_blocks WHERE actor=?').run(a.account);
  assert.equal(a.withdraw(id).withdrawn,true);assert.equal(a.withdraw(id).replayed,true);
  assert.equal(db.prepare('SELECT content FROM studio_works WHERE id=?').get(id).content,null);
  throws(()=>b.view(id),'STUDIO_MISSING');throws(()=>a.act(art()),'STUDIO_REPLAY');
  assert.throws(()=>review(filename,'approve',id));
  const second=a.act(art(3)).work;review(filename,'reject',second.id);assert.equal(a.mine()[0].state,'rejected');
  throws(()=>b.view(second.id),'STUDIO_MISSING');
});
test('展示墙跨页不缺作品，投稿上限按北京时间结算，重复与撤回不绕过限制',t=>{
  const {player,filename,tick}=studio(t),a=player(),b=player('画室观众');
  a.act(art(1));
  throws(()=>a.act({...art(2),requestId:art(1).requestId}),'STUDIO_REPLAY');
  throws(()=>a.act({...art(1),requestId:art(2).requestId}),'STUDIO_DUPLICATE');
  for(let i=2;i<=8;i++){tick(20);review(filename,'approve',a.act(art(i)).work.id);}
  const page=b.read(),end=b.act({action:'list',page:3,mine:false});
  assert.equal(page.pages,2);assert.equal(end.page,2);
  assert.equal(new Set([...page.works,...end.works].map(v=>v.id)).size,10);
  throws(()=>a.act(art(9)),'STUDIO_DAILY');tick(86400000);
  for(let i=9;i<=12;i++)a.act(art(i));
  throws(()=>a.act(art(13)),'STUDIO_FULL');
  a.withdraw(a.mine()[0].id);assert.equal(a.act(art(14)).replayed,false);
});
test('HTTP 涂鸦：登录、同源、固定参数、重复收据和大笔迹请求',async t=>{
  const x=studio(t),a=x.player();
  const api=createApi({store:x.store,now:x.now,rateLimits:false});
  const server=createServer((req,res)=>api(req,res));
  await listenActivity(server);t.after(()=>new Promise(done=>server.close(done)));
  const origin='http://127.0.0.1:'+server.address().port;
  async function request(body,auth=true,site=origin,suffix=''){
    const r=await fetch(origin+'/api/paint'+(body?'/action':'')+suffix,{method:body?'POST':'GET',headers:{
      ...(auth?{Cookie:'box_session='+a.context.token}:{}),Origin:site,'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined});
    return {status:r.status,data:await r.json()};
  }
  assert.equal((await request(null,false)).status,401);
  assert.equal((await request(null,true,origin,'?page=1')).status,400);
  assert.equal((await request(art(),true,'https://invalid.example')).status,403);
  assert.equal((await request({...art(),account:a.account})).status,400);
  assert.equal((await request(null)).data.channel,'paint');
  const large={...art(),content:[['#225533',2,...Array(12000).fill(210)]]};
  const actions=await Promise.all([request(large),request(large)]);
  assert.deepEqual(actions.map(row=>row.status),[200,200]);
  assert.equal(actions.filter(row=>row.data.replayed).length,1);
  assert.equal(a.mine().length,1);
  assert.equal((await request({...art(),content:'x'.repeat(71000)})).status,413);
});

const story=(title='纸上的小河',text='雨停了，我们把一张废纸折成小船。')=>({
  action:'submit',forReview:true,requestId:'story-instance-junior',content:{title,text}
});
test('1029：看故事再投稿。旧回执、画室记录及展示列表不改变任务，确认阅读后可正常交付',t=>{
  const {store,player,filename,tmp}=studio(t),a=player('书屋新人','book','story'),b=player('书屋老友','book','story');
  a.mission('1029',1);
  const sample=a.read().works[0];assert.equal(sample.state,'lesson');assert.equal(sample.id,'story-station');
  throws(()=>store.recordTrustedAction(a.account,'specialAction',{action:'storySubmitted',success:true,receiptId:'no'}),'MISSION_EVIDENCE');
  const first=a.act(story());assert.equal(first.advanced,undefined);
  assert.equal(a.view(first.work.id).advanced,undefined);assert.equal(a.progress().stepIndex,1);
  assert.equal(a.view(sample.id).advanced,true);assert.equal(a.progress().stepIndex,2);
  assert.equal(a.act(story()).replayed,true);assert.equal(a.progress().stepIndex,2);
  const posted=a.act({...story('小白船','小河里的小船，\r\n不知道漂到哪里了。'),requestId:'story-new-article'});
  const id=posted.work.id;
  assert.equal(posted.advanced,true);assert.equal(a.progress().status,'ready');
  assert.equal(a.mine().length,2);throws(()=>b.view(id),'STUDIO_MISSING');
  const file=join(tmp,'preview.txt');
  assert.throws(()=>review(filename,'preview',id,join(tmp,'unsafe.svg')));
  review(filename,'preview',id,file);assert.equal(readFileSync(file,'utf8'),'小白船\n\n小河里的小船，\n不知道漂到哪里了。');
  review(filename,'approve',id);assert.equal(b.view(id).work.title,'书屋新人');
  assert.equal(b.read().works[0].content.title,'小白船');
  b.visit('paintingRoom');throws(()=>store.studioAction(b.account,'paint',{action:'view',id},b.context),'STUDIO_MISSING');
  assert.equal(store.getStudio(b.account,'paint',b.context).works.length,3);
  a.withdraw(id);b.visit('book');throws(()=>b.view(id),'STUDIO_MISSING');
  store.missionAction(a.account,{action:'claim',missionId:'1029'});assert.equal(a.progress(),null);
});
test('故事只收纯文本，题目和正文分别受限；不允许夹带链接、控制符或未展示字段',t=>{
  const {player}=studio(t),a=player('写故事','book','story');
  for(const content of [null,'故事',{},[],{...story().content,author:'别人'},story('不行\n换行').content,story('字'.repeat(25)).content,
    story('<b>故事</b>').content,story('太短','很短').content,story('控制符','测试\u0000请不要在这里输入内容').content,
    story('双向控制','测试\u202e请不要在这里输入内容').content,story('链接','请打开 https://invalid.example 的新链接').content,story('超长','。你'.repeat(401)).content]){
    throws(()=>a.act({...story(),content}),'STORY_TEXT');
  }
  assert.equal(a.mine().length,0);
  assert.equal(a.act(story('🌷的小屋','今天我跟朋友搭起一间有花园的小屋。')).work.state,'pending');
});
test('1030：目录只展示 16 个旧期号，实际打开本地文章才推进，其他场景与空期号无效',t=>{
  const {store,player,actors}=studio(t),a=player('书屋小记者','book','story');
  const index=()=>store.getReader(a.account,'mook',a.context);
  const read=id=>store.readArticle(a.account,{publication:'mook',id},a.context);
  a.mission('1030',1);
  assert.equal(index().dates.length,16);assert.equal(index().dates[0],'20110617');
  assert.equal(index().entries.length,3);assert.equal(a.progress().stepIndex,1);
  assert.equal(a.view(a.read().works[1].id).advanced,undefined);
  throws(()=>read('20110601'),'READER_ITEM');assert.equal(a.progress().stepIndex,1);
  for(const b of [{publication:'constructor',id:'garage'},{publication:'mook',id:'farm',task:'read'}]){
    throws(()=>store.readArticle(a.account,b,a.context),'READER_FIELDS');
  }
  for(const {art} of index().entries)assert.ok(existsSync(join('public','map',art+'.jpg')));
  const article=read('garage');assert.match(article.article.body,/苹果车/);assert.ok(article.advanced);
  assert.equal(a.progress().stepIndex,2);
  assert.equal(read('dada').advanced,false);
  actors.get(a.account).scene='coffee2';throws(index,'READER_SCENE');
  a.visit('paintingRoom');throws(()=>read('garage'),'READER_SCENE');
});
test('书屋 HTTP 路由真实返回目录、正文和泡泡机，拒绝伪造场景、外站提交与未登录访问',async t=>{
  const x=studio(t),a=x.player('小书虫','book','story');
  const api=createApi({store:x.store,now:x.now,rateLimits:false}),server=createServer((req,res)=>api(req,res));
  await listenActivity(server);t.after(()=>new Promise(done=>server.close(done)));
  const origin='http://127.0.0.1:'+server.address().port;
  async function req(path,body,site=origin,auth=true){
    const response=await fetch(origin+'/api/'+path,{method:body?'POST':'GET',headers:{
      ...(auth?{Cookie:'box_session='+a.context.token}:{}),Origin:site,'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined});
    return {status:response.status,data:await response.json()};
  }
  assert.equal((await req('story',null,origin,false)).status,401);
  assert.equal((await req('story?scene=book')).status,400);
  assert.equal((await req('story/action',story(),'https://invalid.example')).status,403);
  assert.equal((await req('story')).data.channel,'story');
  assert.equal((await req('story/action',story())).data.work.state,'pending');
  assert.equal((await req('reader/mook')).data.entries.length,3);
  assert.match((await req('reader/read',{publication:'mook',id:'farm'})).data.article.title,/农场/);
  assert.equal((await req('reader/read',{publication:'mook',id:'dada',account:a.account})).status,400);
});

test('1022/1023：只能在议事厅阅读对应的小册和帮助，不绑定邮箱，不接受通用上报',t=>{
  const {store,player}=studio(t),a=player('阿桃','townHall');
  const read=(publication,id)=>store.readArticle(a.account,{publication,id},a.context);
  a.mission('1022',1);
  const list=store.getReader(a.account,'hall',a.context);
  assert.deepEqual(list.entries.map(e=>e.id),['rules','protection']);
  for(const {art} of list.entries)assert.ok(existsSync(join('public','map',art+'.jpg')));
  assert.equal(read('hall','protection').advanced,false);
  assert.equal(read('help','basics').advanced,false);
  throws(()=>store.recordTrustedAction(a.account,'specialAction',{action:'rulesRead',receiptId:'invented',success:true}),'MISSION_EVIDENCE');
  assert.equal(read('hall','rules').advanced,true);assert.equal(a.progress().step,3);
  for(const dialogueIndex of [0,1])store.missionAction(a.account,{action:'dialogue',missionId:'1022',step:3,dialogueIndex});
  assert.equal(a.progress().step,4);assert.equal(read('hall','rules').advanced,false);
  a.visit('book');throws(()=>read('hall','protection'),'READER_SCENE');a.visit('townHall');
  const result=read('hall','protection');assert.match(result.article.note,/不采集/);
  assert.equal(result.advanced,true);assert.equal(a.progress().step,5);
  a.mission('1023',2);assert.equal(read('hall','rules').advanced,false);
  assert.equal(read('help','basics').advanced,true);assert.equal(a.progress().status,'ready');
  assert.equal(read('help','basics').advanced,false);
});
test('1037：工厂作品册与公民打造使用相同的图标和配方，阅读不扣款也不出货',t=>{
  const {store,player}=studio(t),a=player('糖果','factory');
  a.mission('1037',2);
  const list=store.getReader(a.account,'diy',a.context),p=a.profile();assert.equal(list.entries.length,5);
  assert.equal(a.progress().status,'active');
  for(const [i,{id,cap}] of list.entries.entries()){
    assert.ok(existsSync(join('public/legacy/life/episode2','craft-cap-'+cap+'.png')),id);
    const v=store.readArticle(a.account,{publication:'diy',id},a.context);
    assert.equal(v.advanced,i===0);assert.match(v.article.body,/× [1-9]/);assert.match(v.article.body,/[12]00 盒币/);
  }
  assert.equal(a.progress().status,'ready');assert.equal(a.profile().coins,p.coins);
  assert.deepEqual(a.profile().inventory,p.inventory);
});

async function cafeTable(t,n=2){
  const x=studio(t),players=Array.from({length:n},(_,i)=>x.player('画友'+'甲乙丙丁戊己'[i],'coffee2'));
  for(const a of players)a.mission('1036',1);
  const rooms=createDrawGuessRooms({store:x.store,now:x.now,randomInt:min=>min});
  const api=createApi({store:x.store,drawGuessRooms:rooms,now:x.now,rateLimits:false});
  const server=createServer((req,res)=>api(req,res));await listenActivity(server);
  t.after(()=>{rooms.close();return new Promise(done=>server.close(done));});
  const origin='http://127.0.0.1:'+server.address().port;
  const views=[];
  const send=async(i,action,extra={})=>{
    const s=views[i],data=action?{action,requestId:randomUUID(),since:0,...(s?{room:s.room,roomId:s.roomId,memberId:s.memberId,...(action==='disconnect'?{}:{round:s.round})}:{}),...extra}:undefined;
    const response=await fetch(origin+'/api/drawguess/'+(action?'action':'state'),{
      method:action?'POST':'GET',headers:{Origin:origin,'Content-Type':'application/json',Cookie:'box_session='+players[i].context.token},
      body:action?JSON.stringify(data):undefined});
    const result=await response.json();
    assert.equal(response.status,200,result.code);views[i]=result.state;return result;
  };
  await send(0,'create',{locked:false});
  for(let i=1;i<n;i++)await send(i,'join',{room:views[0].room});
  x.tick(1200);for(let i=0;i<n;i++)await send(i);
  const stroke=(erase=false,pts=[[1,1],[20,22]])=>send(0,'stroke',{pts,color:'#112233',size:7,erase});
  return {...x,players,send,stroke,views,rooms};
}
test('1036：一人画大家猜真实两人联机，答对揭晓才推进双方；快餐对对碰独立使用结算凭证',async t=>{
  const {players:[a,b],store,send,stroke,views,tick,db}=await cafeTable(t);
  const coins=[a.profile().coins,b.profile().coins];
  for(const gameId of ['drawguess','drawAndGuess']){
    store.recordTrustedAction(a.account,'gameSettled',{gameId,score:100,completed:true,roundId:'not-a-game'});
    assert.equal(a.progress().step,2);
  }
  await stroke();await send(1,'guess',{text:'[表情1]'});assert.equal(a.progress().step,2);
  const end=await send(1,'guess',{text:views[0].answer});
  assert.equal(end.state.phase,'result');assert.ok(end.state.missionRound);
  assert.equal(JSON.stringify(end.events).includes('missionRound'),false);
  assert.equal((await send(0)).state.missionRound,end.state.missionRound);
  assert.deepEqual([a.progress().step,b.progress().step],[3,3]);
  assert.equal(db.prepare("SELECT COUNT(*) n FROM mission_receipts WHERE kind='drawRound'").get().n,2);
  assert.deepEqual([a.profile().coins,b.profile().coins],coins);
  const start=store.startReward(a.account,'supperzzle');tick(180000);
  const done=store.claimReward(a.account,start.ticket,21);assert.equal(done.reward.coins,21);assert.equal(done.taskAdvanced,true);
  assert.equal(a.progress().step,4);assert.equal(b.progress().step,3);
  throws(()=>store.claimReward(a.account,start.ticket,21),'TICKET_USED');
});
test('1036：超时同样结算有效猜测；观战、单独表情、旧会话、断开、零长度与橡皮无效',async t=>{
  const {send,stroke,players,views,tick,actors}=await cafeTable(t,6);
  await stroke(true);await stroke(false,[[1,1],[1,1]]);
  await send(1,'guess',{text:'我猜是只湖边的水獭'});
  await send(2,'guess',{text:'[表情3]'});
  await send(3,'guess',{text:'飞翔的兔子'});actors.get(players[3].account).sessionId='other';
  await send(4,'guess',{text:'再猜一次'});await send(4,'disconnect');
  tick(90000);const result=await send(1);
  assert.ok(result.state.missionRound);assert.equal(result.state.phase,'result');
  assert.deepEqual(players.map(a=>a.progress().step),[2,3,2,2,2,2]);
  assert.equal((await send(0)).state.missionRound,undefined);
  assert.equal(views[1].missionRound,result.state.missionRound);
});
test('1036：更换成员代次、提前开局和揭晓前撤回的发言都不追认',async t=>{
  const {send,stroke,players:[a,b,c],views,tick,store,rooms}=await cafeTable(t,3);
  await stroke();tick(10);a.mission('1036',1);
  await send(1,'guess',{text:'好像是小恐龙呀'});
  const chat=store.nextModerationJob({workerId:'draw-test',leaseMs:60000});
  assert.ok(chat);assert.equal(rooms.retractModeration({applied:true},chat),true);
  await send(2,'guess',{text:'好大一朵花'});
  const room=views[2].room;views[2]=null;await send(2,'join',{room});
  tick(89990);await send(0);
  assert.deepEqual([a.progress().step,b.progress().step,c.progress().step],[2,2,2]);
});

test('快餐不接受自报完成、空局和领取任务前的票据，不改变原有盒币计价',t=>{
  const {player,store,tick}=studio(t),a=player('小厨师','coffee2');
  const old=store.startReward(a.account,'supperzzle');tick(1000);a.mission('1036',2);tick(180000);
  assert.equal(store.claimReward(a.account,old.ticket,11).reward.coins,11);
  throws(()=>store.recordTrustedAction(a.account,'gameSettled',{gameId:'supperzzle',score:3,roundId:'invented',completed:true}),'MISSION_EVIDENCE');
  const start=store.startReward(a.account,'supperzzle');tick(180000);
  assert.equal(store.claimReward(a.account,start.ticket,0).taskAdvanced,undefined);assert.equal(a.progress().step,3);
});

async function topicTable(t){
  const x=studio(t),a=x.player('奶茶','coffee2'),b=x.player('咖啡','book'),c=x.player('可可','coffee2');
  const api=createApi({store:x.store,now:x.now,rateLimits:false}),server=createServer((req,res)=>api(req,res));
  await listenActivity(server);t.after(()=>new Promise(done=>server.close(done)));
  const origin='http://127.0.0.1:'+server.address().port;
  const req=async(actor,body,{suffix='',site=origin}={})=>{
    const response=await fetch(origin+'/api/topic'+(body?'/action':'')+suffix,{method:body?'POST':'GET',headers:{
      ...(actor?{Cookie:'box_session='+actor.context.token}:{}),Origin:site,'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined});
    return {status:response.status,...await response.json()};
  };
  const data=await req(a);assert.equal(data.status,200);
  const post=text=>({action:'post',text,requestId:randomUUID(),day:data.day});
  return {...x,a,b,c,req,post,day:data.day};
}
test('话题泡泡：两处同服共享，其他服、屏蔽用户不可见，只有咖啡馆实发推进 1036',async t=>{
  const {a,b,c,db,store,req,post,now,tick,day}=await topicTable(t);
  c.visit('coffee2',2);a.mission('1036',3);b.mission('1036',3);
  assert.equal((await req(a)).total,0);
  const story=post('最怀念和朋友坐船的日子。');
  assert.equal((await req(b,story)).advanced,false);
  assert.equal((await req(a)).total,1);assert.equal(b.progress().step,4);
  throws(()=>store.recordTrustedAction(a.account,'specialAction',{action:'topicChat',receiptId:'only-a-label',success:true}),'MISSION_EVIDENCE');
  const text='第一次见面是在中央车站 🎈',message=post(text);
  const [first,retry]=await Promise.all([req(a,message),req(a,message)]);
  assert.equal(first.id,retry.id);assert.ok(first.id);
  assert.equal([first,retry].filter(v=>v.advanced).length,1);
  assert.equal(a.progress().status,'ready');assert.equal((await req(c)).total,0);
  const wall=await req(b),other=wall.posts.find(p=>!p.mine);
  assert.equal(wall.total,2);assert.equal(other.text,text);assert.equal(other.name,'奶茶');
  assert.equal(JSON.stringify(wall).includes(a.account),false);
  assert.equal((await req(a,{...message,text:'改了内容'})).status,409);
  assert.equal((await req(a,post('太快了'))).status,429);
  assert.equal(db.prepare("SELECT COUNT(*) n FROM moderation_jobs WHERE channel='chat'").get().n,2);
  assert.equal(db.prepare("SELECT COUNT(*) n FROM mission_receipts WHERE kind='topicChat'").get().n,1);
  db.prepare('INSERT INTO social_blocks(actor,target,created_at) VALUES(?,?,?)').run(a.account,b.account,now());
  assert.ok((await req(b)).posts.every(v=>v.mine));assert.ok((await req(a)).posts.every(v=>v.mine));
  const withdraw={action:'withdraw',id:first.id,day};
  assert.equal((await req(b,withdraw)).status,404);
  assert.equal((await req(a,withdraw)).withdrawn,true);assert.equal((await req(a,message)).withdrawn,true);
  assert.equal((await req(a)).total,0);
  tick(5500);b.visit('coffee2');assert.equal((await req(b,story)).status,409);
  assert.equal((await req(b,post('书屋和这里都很好玩。'))).advanced,true);
});
test('话题泡泡：同源、场景校验、禁止私密资料及原有禁言；审核撤回只隐藏匹配原文',async t=>{
  const {a,b,c,actors,db,store,req,post,tick}=await topicTable(t);
  const note=post('想坐一坐从前的列车');
  assert.equal((await req(null)).status,401);assert.equal((await req(null,note)).status,401);
  assert.equal((await req(a,null,{suffix:'?account=other'})).status,400);
  assert.equal((await req(a,note,{site:'https://other.invalid'})).status,403);
  for(const text of [' ','<img>','123456789','test@example.test','话'.repeat(81),'🫧'.repeat(81),'再\u0000见','https://example.test/']){
    assert.equal((await req(a,post(text))).status,400);
  }
  for(const extra of [{account:a.account},{scene:'book'},{action:'fake'},{requestId:'broken'}])assert.equal((await req(a,{...note,...extra})).status,400);
  actors.delete(c.account);assert.equal((await req(c)).status,409);assert.equal((await req(c,note)).status,409);
  assert.equal((await req(a,note)).status,200);
  const job=store.nextModerationJob({workerId:'topic-test',leaseMs:60000});
  assert.equal(job.channel,'chat');assert.equal(job.context.field,'topic');assert.equal(job.text,note.text);
  await req(b,post(note.text));assert.equal((await req(b)).total,2);
  const decision={verdict:'violation',category:'severe_abuse',confidence:.99,evidence:['列车']};
  const result=store.completeModerationJob({id:job.id,leaseToken:job.leaseToken,decision,confirmation:decision});
  assert.equal(result.applied,true);
  const wall=await req(b);assert.equal(wall.total,1);assert.equal(wall.posts[0].mine,true);
  tick(6000);assert.equal((await req(a,post('下一条'))).status,403);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM topic_bubbles').get().n,2);
  a.visit('1');assert.equal((await req(a)).status,409);
});
test('话题泡泡：翻页不缺不重，跨北京时间午夜阻止旧话题误发，审核入队失败整体回滚',async t=>{
  const {a,db,req,post,day,tick,now}=await topicTable(t);
  a.mission('1036',3);
  db.exec("CREATE TRIGGER test_topic_abort BEFORE INSERT ON moderation_jobs WHEN NEW.channel='chat' BEGIN SELECT RAISE(ABORT,'test rollback'); END;");
  assert.equal((await req(a,post('不能发出去哦'))).status,500);
  assert.equal((await req(a)).total,0);assert.equal(a.progress().status,'active');
  db.exec('DROP TRIGGER test_topic_abort');
  for(let i=0;i<20;i++){assert.equal((await req(a,post('第 '+i+' 条小小回忆'))).status,200);tick(5001);}
  assert.equal((await req(a,post('再发一条'))).status,429);
  const all=new Set();
  for(let page=1;page<=4;page++){
    const view=await req(a,{action:'page',page});assert.equal(view.pages,4);
    for(const item of view.posts)all.add(item.id);
  }
  assert.equal(all.size,20);assert.equal((await req(a,{action:'page',page:0})).status,400);
  const before=await req(a);tick(before.nextAt-now());const after=await req(a);
  assert.equal(after.day,day+1);assert.equal(after.total,0);assert.notEqual(after.question,before.question);
  assert.equal((await req(a,post('昨天的回答'))).status,409);
  assert.equal((await req(a,{...post('今天的回答'),day:after.day})).status,200);
});

test('四个盒报栏目：专题投稿按栏目阅读、编辑审核可见专题，旧稿和故事任务兼容',t=>{
  const {player,filename,tmp,db}=studio(t);
  const a=player('月饼','book','story'),b=player('月亮','book','story');
  const page=(user,topic,mine=false,index=1)=>user.act({action:'list',page:index,mine,topic});
  for(const key of ['dream','holiday','school','moon']){
    const sample=page(b,key);
    assert.equal(sample.topic,key);assert.equal(sample.works.length,1);
    assert.equal(sample.works[0].state,'lesson');assert.equal(sample.works[0].content.topic,key);
  }
  a.mission('1029',1);
  const item=page(a,'dream').works[0];
  assert.equal(a.progress().stepIndex,1);
  assert.equal(a.view(item.id).advanced,true);assert.equal(a.progress().stepIndex,2);
  const post=story();post.content.topic='dream';
  const sent=a.act(post),id=sent.work.id;
  assert.equal(sent.advanced,true);assert.equal(a.progress().status,'ready');
  assert.equal(a.act(post).replayed,true);assert.equal(a.act(post).advanced,undefined);
  assert.deepEqual(page(a,'dream',true).works.map(w=>w.id),[id]);
  assert.equal(page(a,'school',true).works.length,0);
  assert.equal(page(b,'dream').works.length,1);
  assert.equal(page(b,'dream',true).works.length,0);
  throws(()=>b.view(id),'STUDIO_MISSING');
  const output=join(tmp,'story.txt');
  review(filename,'preview',id,output);assert.match(readFileSync(output,'utf8'),/^【经典梦话】\n纸上的小河/);
  review(filename,'approve',id);
  assert.equal(page(b,'dream').works[0].id,id);assert.deepEqual(b.view(id).work.content,post.content);
  assert.equal(page(b,'free').works.length,3);
  const old={...story('旧故事'),requestId:'legacy-general-topic'};
  const free=a.act(old);assert.ok(!Object.hasOwn(free.work.content,'topic'));review(filename,'approve',free.work.id);
  assert.equal(page(b,'free').works[0].id,free.work.id);
  assert.equal(a.act({...old,content:{...old.content,topic:'free'}}).replayed,true);
  db.prepare('INSERT INTO social_blocks (actor,target,created_at) VALUES(?,?,?)').run(b.account,a.account,Date.now());
  assert.equal(page(b,'dream').works.length,1);
  throws(()=>b.view(id),'STUDIO_MISSING');
  a.withdraw(id);assert.equal(page(a,'dream',true).works.length,0);
});
test('专题列表跨页先筛选再混排，翻页不丢示范、不混入其他栏目',t=>{
  const {player,filename}=studio(t),a=player('讲故事','book','story');
  for(let i=0;i<7;i++){
    const sent=a.act({...story(),requestId:'special-column-'+i,content:{...story('春风'+i).content,topic:i===6?'school':'moon'}});
    review(filename,'approve',sent.work.id);
  }
  const list=page=>a.act({action:'list',mine:false,topic:'moon',page});
  const a1=list(1),a2=list(2);
  assert.equal(a1.pages,2);assert.equal(a2.page,2);
  assert.equal(a1.works.length,6);assert.equal(a2.works.length,1);
  assert.equal(a2.works[0].state,'lesson');
  const works=[...a1.works,...a2.works];
  assert.ok(works.every(w=>w.content.topic==='moon'));
  assert.equal(new Set(works.map(w=>w.id)).size,7);
});
test('专题不可伪造或跨用到画室，换栏目不能重复投递同一篇',t=>{
  const {player}=studio(t),a=player('书屋伙伴','book','story'),p=player('画画伙伴');
  const list={action:'list',mine:false,page:1};
  for(const topic of ['__proto__','toString','holiday ','<x>','',false,[],{},null]){
    throws(()=>a.act({...list,topic}),'STORY_TOPIC');
    throws(()=>a.act({...story(),content:{...story().content,topic}}),'STORY_TOPIC');
  }
  throws(()=>p.act({...list,topic:'free'}),'STUDIO_FIELDS');
  throws(()=>a.act({...story(),topic:'moon'}),'STUDIO_FIELDS');
  const first={...story(),content:{...story().content,topic:'school'}};
  a.act(first);
  throws(()=>a.act({...first,content:{...first.content,topic:'moon'}}),'STUDIO_REPLAY');
  throws(()=>a.act({...story(),requestId:'second-attempt'}),'STUDIO_DUPLICATE');
  throws(()=>a.act({...first,requestId:'third-attempt',content:{...first.content,topic:'moon'}}),'STUDIO_DUPLICATE');
});

test('春日画展：主动参展、同稿查重、同回执不可换栏、审稿列表和原笔迹兼容',t=>{
  const {player,filename,tmp,db}=studio(t),a=player(),b=player('看画的同学');
  const draft={...art(101),topic:'spring'},query={action:'list',page:1,mine:false,topic:'spring'};
  for(const topic of ['',null,true,[],{},'moon','free','Spring']){
    throws(()=>a.act({...draft,topic}),'STUDIO_FIELDS');throws(()=>a.act({...query,topic}),'STUDIO_FIELDS');
  }
  assert.equal(a.act(query).works.length,0);assert.equal(a.read().works.length,3);
  a.mission('1031',1);
  const created=a.act(draft),{id}=created.work;
  assert.equal(created.advanced,true);assert.equal(a.act(draft).replayed,true);
  assert.equal(created.work.topic,'spring');assert.equal(a.mine()[0].topic,'spring');
  assert.deepEqual(a.view(id).work.content,art(101).content);
  throws(()=>a.act(art(101)),'STUDIO_REPLAY');
  throws(()=>a.act({...art(101),requestId:art(111).requestId}),'STUDIO_DUPLICATE');
  const old=a.act(art(102)).work;assert.equal('topic'in old,false);
  throws(()=>a.act({...art(102),topic:'spring'}),'STUDIO_REPLAY');
  throws(()=>a.act({...art(102),topic:'spring',requestId:art(112).requestId}),'STUDIO_DUPLICATE');
  for(const action of ['withdraw','view'])throws(()=>a.act({action,id,topic:'spring'}),'STUDIO_FIELDS');
  assert.equal(b.act(query).works.length,0);throws(()=>b.view(id),'STUDIO_MISSING');
  const audit=review(filename,'list').split('\n');
  assert.ok(audit.some(l=>l.includes(id)&&l.endsWith('春日画展')));
  assert.ok(audit.some(l=>l.includes(old.id)&&!l.includes('春日画展')));
  const preview=join(tmp,'spring.svg');review(filename,'preview',id,preview);assert.match(readFileSync(preview,'utf8'),/<polyline/);
  review(filename,'approve',old.id);assert.equal(b.act(query).works.length,0);
  review(filename,'approve',id);assert.equal(b.read().works.length,5);
  const page=b.act(query);assert.equal(page.topic,'spring');assert.equal(page.works.length,1);
  assert.deepEqual(page.works,[b.view(id).work]);assert.equal(page.works[0].topic,'spring');
  assert.equal(a.progress().status,'active');
  db.prepare('INSERT INTO social_blocks(actor,target,created_at) VALUES(?,?,?)').run(b.account,a.account,1);
  assert.equal(b.act(query).works.length,0);throws(()=>b.view(id),'STUDIO_MISSING');
  assert.equal(a.act({...query,mine:true}).works.length,1);
  a.withdraw(id);assert.equal(a.act({...query,mine:true}).works.length,0);
  assert.equal(db.prepare('SELECT count(*) n FROM studio_spring').get().n,0);
  throws(()=>a.act(draft),'STUDIO_REPLAY');
});
test('春日展只分页真实参展作品；已退回不出现在公共展览，普通投稿共用上限',t=>{
  const {player,filename,tick}=studio(t),a=player(),b=player('小弹簧');
  const query={action:'list',page:1,mine:false,topic:'spring'};
  for(let i=0;i<8;i++){
    tick(10);const {work}=a.act({...art(i),topic:'spring'});
    review(filename,i?'approve':'reject',work.id);
  }
  throws(()=>a.act(art(10)),'STUDIO_DAILY');
  const first=b.act(query),last=b.act({...query,page:10});
  assert.equal(first.pages,2);assert.equal(last.page,2);assert.equal(last.works.length,1);
  assert.equal(new Set([...first.works,...last.works].map(w=>w.id)).size,7);
  assert.equal(a.act({...query,page:2,mine:true}).works.at(-1).state,'rejected');
});

test('小画家盒帽：本人已审核的参展作才可领，拒绝跨用户和已退回/撤回，不消耗投稿次数或换装',async t=>{
  const {store,player,filename,actors}=studio(t),a=player(),b=player('别的同学'),c=player('投稿箱','book','story');
  const entry=n=>a.act({...art(n),topic:'spring'}).work.id;
  const id=entry(61),second=entry(62),normal=a.act(art(63)).work.id,before=a.profile();
  const claim=id=>({action:'claimSpringHat',id});
  assert.equal(a.view(id).work.springHat,undefined);
  throws(()=>a.act(claim(id)),'STUDIO_SPRING');throws(()=>c.act(claim(id)),'STUDIO_FIELDS');
  throws(()=>a.act(claim(a.read().works[0].id)),'STUDIO_SPRING');
  throws(()=>a.act({...claim(id),topic:'spring'}),'STUDIO_FIELDS');
  review(filename,'approve',normal);throws(()=>a.act(claim(normal)),'STUDIO_SPRING');
  review(filename,'approve',id);review(filename,'approve',second);
  assert.equal(b.view(id).work.springHat,undefined);throws(()=>b.act(claim(id)),'STUDIO_SPRING');
  const rejected=entry(64);review(filename,'approve',rejected);assert.equal(a.view(rejected).work.springHat,'available');
  review(filename,'reject',rejected);throws(()=>a.act(claim(rejected)),'STUDIO_SPRING');
  const removed=entry(65);review(filename,'approve',removed);a.withdraw(removed);throws(()=>a.act(claim(removed)),'STUDIO_SPRING');
  actors.delete(a.account);throws(()=>a.act(claim(id)),'STUDIO_SCENE');
  a.visit('paintingRoom');const revision=a.profile().revision;
  const result=a.act(claim(id)),profile=result.profile;
  assert.equal(result.replayed,false);assert.equal(result.work.springHat,'owned');
  assert.equal(profile.revision,revision+1);assert.equal(profile.coins,before.coins);
  assert.deepEqual(profile.outfit,before.outfit);
  const row=profile.inventory.caps.at(-1);
  assert.deepEqual(row,['springArtist','小画家盒帽',0,'Infinity','festival-v1']);
  const {fleaItemDescriptor}=await import('../server/flea-catalog.mjs');
  assert.equal(fleaItemDescriptor('caps',row),null);
  assert.equal(a.act(claim(id)).replayed,true);assert.equal(a.profile().revision,profile.revision);
  a.visit('paintingRoom',2);assert.equal(a.view(second).work.springHat,'owned');
  assert.equal(a.act(claim(second)).replayed,true);assert.equal(a.profile().inventory.caps.length,before.inventory.caps.length+1);
  a.withdraw(id);assert.equal(a.profile().inventory.caps.at(-1)[0],'springArtist');
  throws(()=>store.updateProfile(b.account,{outfit:{hat:'springArtist'}}),'ITEM_NOT_OWNED');
  assert.equal(store.updateProfile(a.account,{outfit:{hat:'springArtist'}}).outfit.hat,'springArtist');
});
test('小画家盒帽：存档写入失败后仍可领，普通绘画及画室任务不代领',t=>{
  const {player,db,filename}=studio(t),a=player();
  const {id}=a.act({...art(),topic:'spring'}).work;
  review(filename,'approve',id);
  const before=a.profile(),grant=()=>a.act({action:'claimSpringHat',id});
  db.exec("CREATE TRIGGER studioFail BEFORE UPDATE OF profile ON users BEGIN SELECT RAISE(ABORT,'isolated failure');END");
  assert.throws(grant,/isolated failure/);db.exec('DROP TRIGGER studioFail');
  assert.deepEqual(a.profile(),before);assert.equal(a.view(id).work.springHat,'available');
  assert.equal(grant().replayed,false);assert.equal(a.mine()[0].springHat,'owned');
});

test('2012 书架 · 两处共用同一读签，实读才写，书屋单独推进啾啾的阅读任务',t=>{
  const {store,db,player,actors,tick}=studio(t);
  const a=player('小记者','book'),b=player('同桌','coffee2');
  const index=(who=a)=>store.getReader(who.account,'mook',who.context);
  const read=(id,scene,extra={})=>store.readArticle(a.account,{publication:'mook',id,scene,server:1,...extra},a.context);
  a.mission('1030',1);a.visit('coffee2');
  const {issues}=index();
  assert.equal(issues.length,15);assert.ok(issues.every((v,i)=>v.number===35+i&&!v.seen&&!v.body&&!v.art));
  assert.deepEqual(issues[7],{id:'mook-42',number:42,date:'20120816',label:'盒子小主人',seen:false});
  throws(()=>read('mook-42','book'),'READER_SCENE');
  throws(()=>read('mook-42','coffee2',{seen:true}),'READER_FIELDS');
  throws(()=>read('mook-42','coffee2',{server:3}),'READER_SCENE');
  throws(()=>read('mook-50','coffee2'),'READER_ITEM');
  throws(()=>read('mook-42',undefined),'READER_SCENE');
  assert.ok(index().issues.every(v=>!v.seen));
  const receipt=read('mook-42','coffee2');
  assert.ok(receipt.seen);assert.match(receipt.article.title,/勇气之翼/);
  assert.match(receipt.article.note,/花粉大采集.*原赛期和计分方法待考/);
  assert.match(receipt.article.note,/本地.*周二、周三.*实收一份记一个勇气之翼/);
  assert.equal(receipt.advanced,false);assert.equal(a.progress().stepIndex,1);
  assert.equal(read('dada','coffee2').advanced,false);
  assert.equal(index(b).issues[7].seen,false);
  const first=()=>db.prepare('SELECT * FROM mook_reads WHERE account=?').all(a.account),original=first();
  tick(5000);a.visit('book');
  assert.equal(index().issues[7].seen,true);
  throws(()=>read('mook-42','coffee2'),'READER_SCENE');
  throws(()=>read('garage','coffee2'),'READER_SCENE');
  assert.equal(a.progress().stepIndex,1);
  assert.ok(read('mook-42','book').advanced);assert.equal(a.progress().stepIndex,2);
  assert.deepEqual(first(),original);
  for(const {id} of issues){
    const {article,advanced}=read(id,'book');
    assert.ok(article.body&&article.note&&existsSync(join('public','map',article.art+'.jpg')));
    assert.equal(advanced,false);
  }
  assert.equal(first().length,15);
  actors.get(a.account).owner=b.account;throws(index,'READER_SCENE');
  actors.delete(a.account);throws(()=>read('mook-42','book'),'READER_SCENE');
});

test('奥运盒帽 · 命名只限画室的参赛稿，普通稿、春日稿和故事不可夹带，创建失败不记任务',t=>{
  const {player,db}=studio(t),a=player(),b=player('读者小兔','book','story');
  const original={...art(21),topic:'olympic',hatName:'  凌空扣篮帽  '};
  for(const hatName of [null,{},[],false,7,'','　','123','🏀','蓝色\n队帽','<帽子>','https://x.cn','a\u202eb','帽'.repeat(13)]){
    throws(()=>a.act({...original,hatName}),'PAINT_HAT_NAME');
  }
  throws(()=>a.act({...art(21),topic:'olympic'}),'PAINT_HAT_NAME');
  for(const body of [{...art(),hatName:'蓝帽子'},{...original,topic:'spring'},{...original,prize:'gold'},
    {...original,topic:'festival'},{action:'list',page:1,mine:true,topic:'olympic',hatName:'蓝帽子'}]){
    throws(()=>a.act(body),'STUDIO_FIELDS');
  }
  throws(()=>b.act(original),'STUDIO_FIELDS');
  throws(()=>a.act({...original,forReview:false}),'STUDIO_CONSENT');
  a.mission('1031',1);
  db.exec("CREATE TRIGGER failed_design BEFORE INSERT ON studio_olympic_hats BEGIN SELECT RAISE(ABORT,'no paper'); END;");
  assert.throws(()=>a.act(original),/no paper/);assert.equal(a.mine().length,0);
  assert.equal(db.prepare('SELECT count(*) n FROM studio_works').get().n,0);
  db.exec('DROP TRIGGER failed_design');
  const first=a.act(original);
  assert.equal(first.advanced,true);assert.equal(first.work.hatName,'凌空扣篮帽');
  assert.deepEqual(JSON.parse(db.prepare('SELECT content FROM studio_works').get().content),original.content);
  assert.equal(a.act({...original,hatName:'凌空扣篮帽'}).replayed,true);
  for(const changed of [art(21),{...art(21),topic:'spring'},{...original,hatName:'跳远帽'}])throws(()=>a.act(changed),'STUDIO_REPLAY');
  throws(()=>a.act({...original,requestId:art(22).requestId,hatName:'换名字'}),'STUDIO_DUPLICATE');
  throws(()=>a.act({...art(21),requestId:art(22).requestId}),'STUDIO_DUPLICATE');
  assert.equal(a.mine().length,1);
});

test('奥运盒帽 · 图和名字一起审阅，专题、全部、访客、屏蔽、换站与撤稿保留一致的可见范围',t=>{
  const {player,filename,tmp,db}=studio(t),a=player('小梅花'),b=player('麦田');
  const draft={...art(15),topic:'olympic',hatName:'乘风 · 帆船帽'};
  const query={action:'list',mine:false,page:1,topic:'olympic'};
  const old=a.act(art(16)).work,spring=a.act({...art(17),topic:'spring'}).work;
  const before=a.profile(),{id}=a.act(draft).work;
  assert.equal(b.act(query).works.length,0);throws(()=>b.view(id),'STUDIO_MISSING');
  assert.equal(a.act({...query,mine:true}).works[0].state,'pending');
  assert.ok(review(filename,'list').split('\n').some(line=>line.includes(id)&&line.endsWith('奥运盒帽')));
  const svg=join(tmp,'hat.svg');review(filename,'preview',id,svg);
  const preview=readFileSync(svg,'utf8');assert.match(preview,/<polyline/);assert.match(preview,/乘风 · 帆船帽/);
  assert.ok(!preview.includes('小梅花')&&!preview.includes(a.account));
  for(const key of [old.id,spring.id,id])review(filename,'approve',key);
  assert.deepEqual(b.act(query).works,[b.view(id).work]);assert.deepEqual(b.view(id).work.content,draft.content);
  assert.equal(b.view(id).work.hatName,draft.hatName);
  assert.equal(b.act({...query,topic:'spring'}).works.length,1);
  assert.ok(b.read().works.some(w=>w.topic==='olympic'&&w.hatName===draft.hatName));
  assert.equal(a.view(id).work.springHat,undefined);
  throws(()=>a.act({action:'claimSpringHat',id}),'STUDIO_SPRING');
  assert.equal(a.profile().coins,before.coins);assert.deepEqual(a.profile().inventory.caps,before.inventory.caps);
  throws(()=>b.withdraw(id),'STUDIO_MISSING');
  a.visit('paintingRoom',8);assert.equal(a.view(id).work.hatName,draft.hatName);
  db.prepare('INSERT INTO social_blocks(actor,target,created_at) VALUES(?,?,?)').run(a.account,b.account,1);
  assert.equal(b.act(query).works.length,0);throws(()=>b.view(id),'STUDIO_MISSING');
  assert.equal(a.withdraw(id).replayed,false);assert.equal(a.withdraw(id).replayed,true);
  assert.equal(db.prepare('SELECT count(*) n FROM studio_olympic_hats').get().n,0);
  assert.equal(db.prepare('SELECT content FROM studio_works WHERE id=?').get(id).content,null);
  assert.equal(a.act({...query,mine:true}).works.length,0);throws(()=>a.act(draft),'STUDIO_REPLAY');
});

test('奥运盒帽 · 专题分页不混入画室示例，退稿与取消展示同步消失',t=>{
  const {player,filename,tick}=studio(t),a=player(),b=player('游客小霞');
  const query={action:'list',mine:false,topic:'olympic',page:1},ids=[];
  for(let i=0;i<8;i++){
    tick(10);
    const {work}=a.act({...art(305+i),topic:'olympic',hatName:'皮划艇'+i});
    ids.push(work.id);review(filename,i?'approve':'reject',work.id);
  }
  const first=b.act(query),last=b.act({...query,page:2});
  assert.equal(first.works.length,6);assert.equal(last.works.length,1);
  assert.ok([...first.works,...last.works].every(w=>w.hatName&&w.state==='approved'));
  assert.equal(a.act({...query,mine:true,page:2}).works.at(-1).state,'rejected');
  throws(()=>a.act(art(75)),'STUDIO_DAILY');review(filename,'reject',ids[7]);
  assert.equal(b.act(query).pages,1);throws(()=>b.view(ids[7]),'STUDIO_MISSING');
});

const hatDrawing=n=>({...art(n),topic:'olympic',hatName:'冲线帽'+n});
const awardHat=id=>({action:'claimOlympic',id});

test('奥运盒帽 · 先审稿再人工评奖，普通和春日不可评，待审、别人的作品和错站不能领',t=>{
  const {player,filename,db}=studio(t),a=player(),b=player('雪人小妹'),c=player('小作者','book','story');
  const id=a.act(hatDrawing(1)).work.id;
  const grant=()=>review(filename,'hat-grand',id);
  assert.throws(grant,/已上墙/);assert.doesNotMatch(review(filename,'hat-list'),/冲线帽/);
  for(const body of [art(12),{...art(13),topic:'spring'}]){
    const old=a.act(body).work.id;review(filename,'approve',old);
    assert.throws(()=>review(filename,'hat-merit',old),/已上墙/);
  }
  review(filename,'approve',id);assert.match(review(filename,'hat-list'),/冲线帽1/);
  a.visit('paintingRoom',8);b.visit('paintingRoom',8);
  throws(()=>a.act(awardHat(id)),'STUDIO_OLYMPIC');
  for(const extra of [{amount:5000},{kind:'grand'},{topic:'olympic'},{hatName:'新名字'},{server:8}])
    throws(()=>a.act({...awardHat(id),...extra}),'STUDIO_FIELDS');
  throws(()=>a.act({action:'hat-grand',id}),'STUDIO_FIELDS');throws(()=>c.act(awardHat(id)),'STUDIO_FIELDS');
  assert.match(grant(),/特等奖/);assert.throws(grant,/已有获奖/);
  assert.deepEqual(b.view(id).work.olympicPrize,{kind:'grand'});
  assert.deepEqual(a.view(id).work.olympicPrize,{kind:'grand',claimed:false});
  throws(()=>b.act(awardHat(id)),'STUDIO_OLYMPIC');
  a.visit('paintingRoom',20);throws(()=>a.act(awardHat(id)),'STUDIO_STATION');
  a.visit('book',8);throws(()=>a.act(awardHat(id)),'STUDIO_SCENE');
  a.visit('paintingRoom',8);const p=a.profile();
  assert.equal(a.withdraw(id).withdrawn,true);throws(()=>a.act(awardHat(id)),'STUDIO_OLYMPIC');
  assert.equal(db.prepare('SELECT count(*) n FROM studio_olympic_prizes').get().n,0);
  const second=a.act(hatDrawing(2)).work.id;review(filename,'approve',second);
  review(filename,'hat-merit',second);review(filename,'reject',second);throws(()=>a.act(awardHat(second)),'STUDIO_OLYMPIC');
  assert.equal(a.view(second).work.olympicPrize,undefined);assert.equal(a.profile().coins,p.coins);
  assert.deepEqual(a.profile().inventory.caps,p.inventory.caps);
});

test('奥运盒帽特等奖 · 八号站台作品签收、掉线续查与春日帽分开，领后撤回也不再获奖',t=>{
  const {store,player,filename,actors,now,db}=studio(t),a=player(),b=player('红苹果');
  a.visit('paintingRoom',8);
  const id=a.act(hatDrawing(47)).work.id,other=a.act(hatDrawing(48)).work.id;
  const spring=a.act({...art(49),topic:'spring'}).work.id;
  for(const key of [id,other,spring])review(filename,'approve',key);
  a.act({action:'claimSpringHat',id:spring});const before=a.profile();
  review(filename,'hat-grand',id);
  assert.doesNotMatch(review(filename,'hat-list'),/冲线帽/);
  assert.throws(()=>review(filename,'hat-merit',other),/已有获奖/);
  const actor=actors.get(a.account);actors.delete(a.account);
  throws(()=>a.act(awardHat(id)),'STUDIO_SCENE');actors.set(a.account,actor);
  db.exec("CREATE TRIGGER paint_full BEFORE UPDATE ON users BEGIN SELECT RAISE(ABORT,'full'); END;");
  assert.throws(()=>a.act(awardHat(id)),/full/);db.exec('DROP TRIGGER paint_full');
  assert.deepEqual(a.profile(),before);assert.equal(a.view(id).work.olympicPrize.claimed,false);
  const won=a.act(awardHat(id));assert.equal(won.replayed,false);
  assert.deepEqual(won.receipt,{id,kind:'grand',hatId:'olympicArtist',amount:0,coinsBefore:before.coins,coinsAfter:before.coins,claimedAt:now()});
  assert.equal(won.profile.outfit.hat,before.outfit.hat);assert.equal(won.profile.coins,before.coins);
  const caps=won.profile.inventory.caps;
  assert.equal(caps.length,before.inventory.caps.length+1);
  assert.deepEqual(caps.at(-1),['olympicArtist','创意小画家',0,'Infinity','festival-v1']);
  assert.equal(fleaItemDescriptor('caps',caps.at(-1)),null);
  assert.equal(a.view(id).work.olympicPrize.claimed,true);assert.equal(b.view(id).work.olympicPrize.claimed,undefined);
  assert.equal(a.act(awardHat(id)).replayed,true);
  assert.deepEqual(a.profile(),won.profile);throws(()=>a.act({action:'claimSpringHat',id}),'STUDIO_SPRING');
  throws(()=>store.updateProfile(b.account,{outfit:{hat:'olympicArtist'}}),'ITEM_NOT_OWNED');
  assert.equal(store.updateProfile(a.account,{outfit:{hat:'olympicArtist'}}).outfit.hat,'olympicArtist');
  a.withdraw(id);assert.throws(()=>review(filename,'hat-merit',other),/已有获奖/);
  assert.deepEqual(a.profile().inventory.caps,caps);
});

test('奥运盒帽优胜奖 · 余额上限回滚，重开存档查旧收据不重发，变更钱包后回放保留新余额',t=>{
  const {player,filename,db,actors,now}=studio(t),a=player();a.visit('paintingRoom',8);
  const id=a.act(hatDrawing(9)).work.id,claim=()=>a.act(awardHat(id));
  review(filename,'approve',id);review(filename,'hat-merit',id);
  const balance=n=>db.prepare("UPDATE users SET profile=json_set(profile,'$.coins',?) WHERE account=?").run(n,a.account);
  balance(999999999);throws(claim,'BALANCE_LIMIT');assert.equal(a.profile().coins,999999999);
  assert.equal(a.view(id).work.olympicPrize.claimed,false);balance(3000);
  const won=claim();assert.deepEqual(won.receipt,{id,kind:'merit',hatId:null,amount:5000,coinsBefore:3000,coinsAfter:8000,claimedAt:now()});
  assert.equal(won.replayed,false);assert.equal(won.profile.coins,8000);assert.equal(won.profile.inventory.caps.length,0);
  balance(7200);
  const resumed=createStore({filename,now,getLiveActor:u=>actors.get(u)});
  try{
    const replay=resumed.studioAction(a.account,'paint',awardHat(id),a.context);
    assert.equal(replay.replayed,true);assert.deepEqual(replay.receipt,won.receipt);assert.equal(replay.profile.coins,7200);
    assert.equal(a.mine()[0].olympicPrize.claimed,true);
  }finally{resumed.close();}
  assert.equal(a.profile().coins,7200);assert.throws(()=>review(filename,'hat-grand',id),/已有获奖/);
});

test('我做的感恩事 · 阅读示范、审核和撤稿走书屋原流程，不占画室活动或奖励',t=>{
  const {player,filename,tmp,db}=studio(t),a=player('枫叶','book','story'),b=player('栗子','book','story');
  const page=(u,mine=false,topic='gratitude')=>u.act({action:'list',mine,topic,page:1}).works;
  const [sample]=page(b);
  assert.equal(sample.id,'story-gratitude');assert.equal(sample.content.title,'星期五那一格');
  assert.equal(sample.state,'lesson');assert.equal(sample.mine,false);assert.equal(page(b,true).length,0);
  a.mission('1029',1);
  assert.equal(a.view(sample.id).advanced,true);assert.equal(a.progress().stepIndex,2);
  const post=story('给站长的小凳子','站长给我们搬来座椅。我又折回去，给站长也搬来了一张。');
  post.content.topic='gratitude';
  const sent=a.act(post),id=sent.work.id;
  assert.equal(sent.advanced,true);assert.equal(a.progress().status,'ready');assert.equal(sent.work.state,'pending');
  assert.equal(a.act(post).replayed,true);
  assert.deepEqual(page(a,true).map(w=>w.id),[id]);assert.deepEqual(page(b),[sample]);
  throws(()=>b.view(id),'STUDIO_MISSING');
  const preview=join(tmp,'november.txt');
  review(filename,'preview',id,preview);assert.equal(readFileSync(preview,'utf8').trim(),'【我做的感恩事】\n'+post.content.title+'\n\n'+post.content.text);
  review(filename,'approve',id);assert.deepEqual(page(b).map(w=>w.id),[id,sample.id]);
  assert.deepEqual(b.view(id).work.content,post.content);
  assert.equal(page(b,false,'free').some(w=>w.id===id),false);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM studio_thanks WHERE work_id=?').get(id).n,0);
  a.withdraw(id);assert.deepEqual(page(b),[sample]);assert.equal(page(a,true).length,0);
  throws(()=>b.view(id),'STUDIO_MISSING');throws(()=>a.act(post),'STUDIO_REPLAY');
});

test('我做的感恩事 · 专题独立分页、换栏目不重投，退回和屏蔽不公开',t=>{
  const {player,filename,db}=studio(t),a=player('琥珀','book','story'),b=player('落叶','book','story');
  const list=(page=1,mine=false)=>({action:'list',mine,page,topic:'gratitude'});
  const ids=[];
  for(let i=0;i<7;i++){
    const q=story('月台'+i);q.requestId='november-page-'+i;q.content.topic='gratitude';
    const id=a.act(q).work.id;ids.push(id);review(filename,i===6?'reject':'approve',id);
    const other={...q,content:{...q.content,topic:'school'}};
    throws(()=>a.act(other),'STUDIO_REPLAY');
    if(!i)throws(()=>a.act({...other,requestId:'november-duplicate'}),'STUDIO_DUPLICATE');
  }
  const visible=[...b.act(list()).works,...b.act(list(2)).works];
  assert.equal(visible.length,7);assert.equal(visible.at(-1).id,'story-gratitude');
  assert.deepEqual(visible.map(w=>w.id).slice(0,-1).sort(),ids.slice(0,-1).sort());
  assert.ok(visible.every(w=>w.content.topic==='gratitude'));
  const all=[...a.act(list(1,true)).works,...a.act(list(2,true)).works];
  assert.equal(all.find(w=>w.id===ids.at(-1)).state,'rejected');
  throws(()=>b.view(ids.at(-1)),'STUDIO_MISSING');
  db.prepare('INSERT INTO social_blocks (actor,target,created_at) VALUES(?,?,?)').run(a.account,b.account,Date.now());
  assert.deepEqual(b.act(list(2)).works.map(w=>w.id),['story-gratitude']);
  throws(()=>b.view(ids[0]),'STUDIO_MISSING');
});
import {STORY_OPENINGS,STORY_TOPICS} from '../server/studio-stories.mjs';

test('故事接龙 · 四个开头分开投稿、按题阅读；审核前仅本人可见，撤回与屏蔽同步',t=>{
  const {player,db,tmp,filename}=studio(t);
  const a=player('午后的蝉','book','story'),b=player('窗前的云','book','story');
  const list=(u,topic,mine=false)=>u.act({action:'list',mine,page:1,topic}).works;
  const keys=Object.keys(STORY_OPENINGS);
  assert.equal(new Set(Object.values(STORY_OPENINGS)).size,4);
  a.mission('1029',1);
  assert.equal(a.view(list(a,'free')[0].id).advanced,true);
  const works=[];
  for(const topic of keys){
    const message=story('故事的结尾',STORY_TOPICS[topic].slice(5)+'，原来这些小事都是我的朋友精心安排的。');
    message.requestId='after-school-'+topic;message.content.topic=topic;
    const receipt=a.act(message),id=receipt.work.id;
    assert.equal(receipt.work.state,'pending');
    assert.equal(a.progress().status,'ready');
    assert.equal(a.act(message).replayed,true);
    assert.deepEqual(list(a,topic,true).map(w=>w.id),[id]);
    assert.deepEqual(list(b,topic),[]);
    assert.deepEqual(list(b,topic,true),[]);
    throws(()=>b.view(id),'STUDIO_MISSING');
    const out=join(tmp,topic+'.txt');
    review(filename,'preview',id,out);
    assert.equal(readFileSync(out,'utf8').trim(),'【'+STORY_TOPICS[topic]+'】\n故事的结尾\n\n开头（本机新写）\n'+STORY_OPENINGS[topic]+'\n\n续文\n'+message.content.text);
    review(filename,'approve',id);
    assert.deepEqual(list(b,topic).map(w=>w.id),[id]);
    assert.deepEqual(b.view(id).work.content,message.content);
    works.push(id);
  }
  for(const [i,topic] of keys.entries())assert.deepEqual(list(b,topic).map(w=>w.id),[works[i]]);
  a.withdraw(works[0]);
  db.prepare('INSERT INTO social_blocks (actor,target,created_at) VALUES(?,?,?)').run(b.account,a.account,Date.now());
  for(const [i,topic] of keys.entries()){
    assert.deepEqual(list(b,topic),[]);
    throws(()=>b.view(works[i]),'STUDIO_MISSING');
    assert.equal(list(a,topic,true).length,i?1:0);
  }
});

test('故事接龙 · 只抄题干不能投，换题不能冲掉回执或重复提交，错误不推进任务',t=>{
  const {player}=studio(t),a=player('西瓜纸船','book','story');
  a.mission('1029',2);
  const post=(topic,text)=>({...story(),content:{title:'下雨啦',topic,text}});
  for(const [topic,s] of Object.entries(STORY_OPENINGS)){
    for(const text of [s,s.replace(/。/gu,'！'),s.split('').join(' '),s+'\n十个字以外的情节也不该把开头重写一遍。'])
      throws(()=>a.act(post(topic,text)),'STORY_OPENING');
    for(const text of ['','字数太少啦','请打开https://example.org/'])throws(()=>a.act(post(topic,text)),'STORY_TEXT');
  }
  assert.equal(a.progress().stepIndex,2);
  const first=post('relayBell','窗子上的水珠一颗颗变成了星星。');
  const next=post('relayLetter',first.content.text);
  throws(()=>a.act({...first,forReview:false}),'STUDIO_CONSENT');
  throws(()=>a.act({...first,content:{...first.content,opening:'瞎写'}}),'STORY_TEXT');
  throws(()=>a.act(post('relayFake',first.content.text)),'STORY_TOPIC');
  const work=a.act(first).work;
  assert.equal(a.act(first).work.id,work.id);
  throws(()=>a.act(next),'STUDIO_REPLAY');
  throws(()=>a.act({...next,requestId:'different-opening'}),'STUDIO_DUPLICATE');
  assert.equal(a.act({action:'list',page:1,mine:true}).works.length,1);
  assert.equal(a.progress().status,'ready');
});
