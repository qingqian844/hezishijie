import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {createServer} from 'node:http';
import {mkdirSync,mkdtempSync,rmSync,readFileSync} from 'node:fs';
import {join,resolve,sep} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {createStore} from '../server/store.mjs';
import {createApi} from '../server/api.mjs';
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
