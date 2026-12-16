import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {createServer} from 'node:http';
import {mkdirSync,mkdtempSync,rmSync,readFileSync} from 'node:fs';
import {join,resolve,sep} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {createStore} from '../server/store.mjs';
import {createApi} from '../server/api.mjs';
import {randomUUID} from 'node:crypto';
import {createDrawGuessRooms} from '../server/drawguess-rooms.mjs';
import {MISSIONS,CITIZEN_LEVEL_XP} from '../server/mission-catalog.mjs';
import {review} from '../scripts/review-studio.mjs';
import {checkDrawing} from '../server/studio-sketches.mjs';
import {existsSync} from 'node:fs';

function studio(t){
  const dir=resolve('work/test-databases');mkdirSync(dir,{recursive:true});
  const tmp=mkdtempSync(join(dir,'studio-')),filename=join(tmp,'box.sqlite');
  let serial=7512406,clock=Date.parse('2026-12-10T03:00:00Z');
  const actors=new Map(),now=()=>clock;
  const store=createStore({filename,now,accountNumber:()=>String(++serial),
    getLiveActor:(a,c)=>actors.get(a)?.sessionId===c?.sessionId?actors.get(a):null});
  const db=new DatabaseSync(filename);
  t.after(()=>{db.close();store.close();assert.ok(resolve(tmp).startsWith(dir+sep));rmSync(tmp,{recursive:true,force:true});});
  function player(name='阿木学徒',scene='paintingRoom',channel='paint'){
    const {account}=store.createUser({name,passwordHash:'scrypt$isolated-studio-check'});
    const context=store.createSession(account);
    const profile=()=>store.getProfile(account);
    const visit=(next,server=1)=>{
      actors.set(account,{account,scene:next,server,sessionId:context.sessionId});
      return store.savePosition(account,{scene:next,server,visitOwner:''});
    };
    visit(scene);
    function mission(id,index){
      const item=MISSIONS.find(row=>row.id===id),p=profile();
      p.citizen={xp:CITIZEN_LEVEL_XP[item.level-1],honor:0};
      db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(p),account);
      const data={version:1,activeId:id,step:index,dialogueIndex:0,points:{},claimed:MISSIONS.slice(0,MISSIONS.indexOf(item)).map(row=>row.id),acceptedAt:clock,readyAt:null,tutorial:{moved:false,changedScene:false,acknowledged:false}};
      db.prepare('INSERT OR REPLACE INTO mission_progress VALUES(?,?,?)').run(account,JSON.stringify(data),clock);
    }
    const read=()=>store.getStudio(account,channel,context);
    const act=body=>store.studioAction(account,channel,body,context);
    const mine=()=>act({action:'list',page:1,mine:true}).works;
    const view=id=>act({action:'view',id});
    const withdraw=id=>act({action:'withdraw',id});
    const progress=()=>store.getMissions(account).missions.active;
    return {account,context,visit,profile,read,act,mine,view,withdraw,mission,progress};
  }
  return {store,db,tmp,filename,now,actors,player,tick:(ms=1)=>clock+=ms};
}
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
  server.listen(0,'127.0.0.1');await once(server,'listening');t.after(()=>new Promise(done=>server.close(done)));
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
  server.listen(0,'127.0.0.1');await once(server,'listening');t.after(()=>new Promise(done=>server.close(done)));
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
  const server=createServer((req,res)=>api(req,res));server.listen(0,'127.0.0.1');await once(server,'listening');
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
  server.listen(0,'127.0.0.1');await once(server,'listening');t.after(()=>new Promise(done=>server.close(done)));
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
