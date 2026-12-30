import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {Readable} from 'node:stream';
import {DatabaseSync} from 'node:sqlite';
import {createMissionStore} from '../server/mission-store.mjs';
import {MISSIONS,CITIZEN_LEVEL_XP} from '../server/mission-catalog.mjs';
import {createStudioStore} from '../server/studio-store.mjs';
import {createDoodleGallery,publicDoodle} from '../server/doodle-gallery.mjs';
import {createApi} from '../server/api.mjs';
import {createStore,defaultProfile} from '../server/store.mjs';
import {review,previewSvg} from '../scripts/review-studio.mjs';

const scene='paintingRoom',date=Date.parse('2013-05-12T11:00:00+08:00');
const sketch=(n=1)=>({action:'submit',requestId:randomUUID(),forReview:true,
  content:[['#ca2365',6,n,12,60,170,300,235],['#42bc95',9,80,275]]});
const submit=(n=1)=>({...sketch(n),topic:'mother',confirmed:true});
const list=(mine=false,page=1,topic='mother')=>({action:'list',mine,page,...(topic?{topic}:{})});
const denied=(doIt,code)=>assert.throws(doIt,{code});

function room(t){
  const db=new DatabaseSync(':memory:');t.after(()=>db.close());
  db.exec(`PRAGMA foreign_keys=ON;
    CREATE TABLE users(account TEXT PRIMARY KEY,profile TEXT NOT NULL);
    CREATE TABLE social_blocks(actor TEXT,target TEXT);
    CREATE TABLE friendships(account_low TEXT,account_high TEXT);
    CREATE TABLE friend_requests(id INTEGER PRIMARY KEY,account_low TEXT,account_high TEXT,state TEXT);`);
  const one=(sql,...args)=>db.prepare(sql).get(...args),run=(sql,...args)=>db.prepare(sql).run(...args);
  const requireProfile=a=>JSON.parse(one('SELECT profile FROM users WHERE account=?',a).profile);
  const persist=p=>{p.revision++;run('UPDATE users SET profile=? WHERE account=?',JSON.stringify(p),p.account);return p;};
  const actors=new Map(),events=[];
  let time=date,s,muted=false;
  const now=()=>time;
  function transaction(fn){
    db.exec('BEGIN IMMEDIATE');
    try{const value=fn();db.exec('COMMIT');return value;}
    catch(err){if(db.isTransaction)db.exec('ROLLBACK');throw err;}
  }
  const shared={db,requireProfile,transaction,isDeploymentDraining:()=>false,
    getLiveActor:(a,ctx)=>actors.get(a)?.sessionId===ctx.sessionId?actors.get(a):null};
  const missions=createMissionStore({...shared,now,one,run,persist});
  const open=()=>s=createStudioStore({...shared,now,one,run,persist,reserved:()=>false,
    recordSceneStep(p,key,id){events.push([p.account,key,id]);return missions.recordSceneStep(p,key,id);},
    assertCanSpeak(){if(muted)throw Object.assign(Error('禁言'),{code:'MODERATION_MUTED'});}});
  open();
  const {doodleGalleryAction}=createDoodleGallery(shared);
  function player(account,name){
    const live={scene,server:1,sessionId:randomUUID()},ctx={sessionId:live.sessionId};
    actors.set(account,live);
    run('INSERT INTO users VALUES(?,?)',account,JSON.stringify({...defaultProfile(account,name),scene}));
    const profile=()=>requireProfile(account),act=b=>s.studioAction(account,'paint',b,ctx);
    const feed=(params,feed='following')=>doodleGalleryAction(account,{owner:account,scene,server:live.server,feed,...params},ctx).gallery;
    return {account,name,profile,act,feed,live,wall:()=>s.getStudio(account,'paint',ctx).works,
      go(server){live.server=server;persist({...profile(),server});},
      view:id=>act({action:'view',id}).work,withdraw:id=>act({action:'withdraw',id})};
  }
  return {open,one,run,events,missions,persist,tick:ms=>time+=ms,mute:()=>muted=true,
    a:player('7305001','画纸上的风'),b:player('7305002','花香里的云'),
    host:(cmd,id)=>review(db,cmd,id,undefined,now)};
}

test('母亲节 · 原画板接口只在本人同站画室允许，必须分别确认投稿和匿名展出',async t=>{
  let live;
  const now=()=>date+180*86400000;
  const store=createStore({filename:':memory:',accountNumber:()=>'7305101',now,
    getLiveActor:(a,c)=>live?.sessionId===c.sessionId?live:null});
  t.after(()=>store.close());
  const {account}=store.createUser({name:'一张画纸',passwordHash:'scrypt$mother-test'});
  const session=store.createSession(account),api=createApi({store,now,rateLimits:false});
  async function post(body,status=200,url='/api/paint/action'){
    const raw=Buffer.from(JSON.stringify(body)),host='local.invalid';
    const req=Object.assign(Readable.from([raw]),{url,method:'POST',socket:{remoteAddress:'127.0.0.1'},
      headers:{host,origin:'http://'+host,'content-type':'application/json','content-length':raw.length,cookie:'box_session='+session.token}});
    let code,result;
    await api(req,{writeHead(n){code=n;},end(s){result=JSON.parse(s);this.writableEnded=true;}});
    assert.equal(code,status,result.message);return result;
  }
  const q=submit();
  store.savePosition(account,{scene,server:1,visitOwner:''});
  assert.equal((await post(q,409)).code,'STUDIO_SCENE');
  live={scene,server:2,sessionId:session.sessionId};
  assert.equal((await post(q,409)).code,'STUDIO_SCENE');
  live.server=1;
  for(const [diff,reason] of [[{confirmed:undefined},'STUDIO_MOTHER_CONFIRM'],[{confirmed:false},'STUDIO_MOTHER_CONFIRM'],
    [{forReview:false},'STUDIO_CONSENT'],[{content:[['#ffffff',1,1,2]]},'PAINT_DRAWING'],[{content:[['#112233',5,720,2]]},'PAINT_DRAWING'],
    [{state:'approved'},'STUDIO_FIELDS'],[{name:'名字'},'STUDIO_FIELDS'],[{period:date},'STUDIO_FIELDS']])
    assert.equal((await post({...q,...diff},400)).code,reason);
  await post(q,400,'/api/story/action');
  const result=await post(q);
  assert.equal(result.channel,'paint');assert.equal(result.work.topic,'mother');
  assert.equal(result.work.state,'pending');assert.equal(result.work.submittedAt,now());
  assert.equal(result.replayed,false);assert.equal((await post(q)).replayed,true);
  assert.deepEqual((await post(list())).works,[]);
  assert.deepEqual((await post(list(true))).works,[result.work]);
  live.sessionId=randomUUID();
  assert.equal((await post(list(),409)).code,'STUDIO_SCENE');
});

test('母亲节 · 主持人核稿前私人可见，匿名上展不发奖，退回后即下架',t=>{
  const {a,b,host,events,open}=room(t),original=a.profile(),q=submit();
  const pending=a.act(q).work,{id}=pending;
  assert.deepEqual(pending,{id,submittedAt:date,title:'我的作品',content:q.content,topic:'mother',mine:true,state:'pending'});
  assert.deepEqual(a.act(list(true,1,null)).works,[pending]);
  const empty=b.act(list());assert.equal(empty.pages,1);assert.deepEqual(empty.works,[]);
  denied(()=>b.view(id),'STUDIO_MISSING');denied(()=>b.withdraw(id),'STUDIO_MISSING');
  denied(()=>a.act({action:'approve',id}),'STUDIO_FIELDS');
  const queue=host('list');assert.ok(queue.includes(id)&&queue.includes('感谢有你！'));
  assert.ok(!queue.includes(a.name)&&!queue.includes(a.account));
  assert.match(previewSvg(q.content,null,null,null,true),/母亲节匿名展/);
  assert.deepEqual(events,[[a.account,'paintingSubmitted',id]]);
  assert.match(host('approve',id),/匿名/);assert.throws(()=>host('approve',id));
  open();
  const page=b.act(list()),art=page.works[0];
  assert.equal(page.topic,'mother');
  assert.deepEqual(art,{...pending,mine:false,title:'匿名作品',state:'approved'});
  assert.deepEqual(b.wall().map(w=>w.id).includes(id),false);
  assert.ok(!JSON.stringify(page).includes(a.account)&&!JSON.stringify(page).includes(a.name));
  assert.equal(a.view(id).mine,true);assert.equal(a.act(q).work.state,'approved');assert.equal(events.length,1);
  assert.deepEqual(b.view(id),art);
  assert.deepEqual(events[1],[b.account,'paintingViewed',id]);
  denied(()=>a.act({action:'claimSpringHat',id}),'STUDIO_SPRING');
  denied(()=>a.act({action:'claimThanks',id,confirmed:true,period:date}),'STUDIO_THANKS_ENTRY');
  denied(()=>a.act({action:'claimPrincess',id,confirmed:true,period:date}),'STUDIO_PRINCESS_ENTRY');
  assert.throws(()=>host('hat-grand',id));assert.throws(()=>host('princess-award',id));
  assert.equal(a.profile().coins,original.coins);assert.deepEqual(a.profile(),original);
  host('reject',id);
  assert.equal(a.act(q).work.state,'rejected');
  assert.equal(a.act(list(true)).works[0].state,'rejected');
  assert.deepEqual(b.act(list()).works,[]);denied(()=>b.view(id),'STUDIO_MISSING');
  assert.throws(()=>host('approve',id));assert.deepEqual(a.profile(),original);
});

test('母亲节 · 关注作者也不会串进署名推推、推荐名单、春日展和秋季感恩帽赛',t=>{
  const {a,b,one,run,host}=room(t);
  const ordinary=a.act(sketch(3)).work,anonymous=a.act(submit(4)).work;
  host('approve',ordinary.id);host('approve',anonymous.id);
  // A genuine following relationship must still select only public tagged art.
  run('INSERT INTO friendships VALUES(?,?)',a.account,b.account);
  run("INSERT INTO friend_requests VALUES(1,?,?,'accepted')",a.account,b.account);
  const friends=b.feed({action:'friends',page:1});
  const [other]=friends.friends;
  b.feed({action:'follow',page:1,link:other.link,friend:other.name,version:friends.version,requestId:randomUUID(),confirmed:true});
  const visible=b.feed({action:'read',page:1});
  assert.equal(visible.total,1);
  assert.equal(visible.rows[0].name,a.name);
  assert.equal(visible.rows[0].id,ordinary.id);
  assert.equal(one('SELECT count(*) AS n FROM studio_works w WHERE '+publicDoodle+' AND w.id=?',anonymous.id).n,0);
  for(const feed of ['following','featured'])
    denied(()=>b.feed({action:'view',id:anonymous.id},feed),'DOODLE_GONE');
  for(const topic of ['spring','thanks','olympic','princess'])
    assert.deepEqual(b.act(list(false,1,topic)).works,[]);
  assert.equal(b.wall().filter(w=>w.id===ordinary.id).length,1);
  assert.equal(a.act(list(true,1,null)).works.length,2);
  assert.equal(a.act(list(true)).works.length,1);
  assert.equal(b.act(list()).works[0].id,anonymous.id);
  a.go(8);
  denied(()=>a.act({action:'claimOlympic',id:anonymous.id}),'STUDIO_OLYMPIC');
});

test('母亲节 · 匿名展按 6 件翻页，屏蔽双方、撤回和旧缩略图同步失效',t=>{
  const {a,b,host,run,one,tick,open}=room(t),works=[];
  for(let i=0;i<7;i++){
    const q=submit(20+i),{work:{id}}=a.act(q);
    host('approve',id);works.unshift({id,q});tick(5000);
  }
  const first=b.act(list()),last=b.act(list(false,2));
  assert.equal(first.pages,2);
  assert.deepEqual([...first.works,...last.works].map(w=>w.id),works.map(w=>w.id));
  const {id,q}=works[0];
  for(const [from,to] of [[a,b],[b,a]]){
    run('INSERT INTO social_blocks VALUES(?,?)',from.account,to.account);
    assert.equal(b.act(list()).pages,1);assert.deepEqual(b.act(list()).works,[]);
    denied(()=>b.view(id),'STUDIO_MISSING');
    assert.equal(a.act(list(true)).works[0].id,id);
    run('DELETE FROM social_blocks WHERE actor=? AND target=?',from.account,to.account);
  }
  assert.equal(a.withdraw(id).replayed,false);
  assert.equal(one('SELECT content FROM studio_works WHERE id=?',id).content,null);
  open();
  assert.equal(a.withdraw(id).replayed,true);denied(()=>a.act(q),'STUDIO_REPLAY');
  denied(()=>a.view(id),'STUDIO_MISSING');denied(()=>b.view(id),'STUDIO_MISSING');
  assert.throws(()=>host('approve',id));
  const remaining=b.act(list(false,2));
  assert.equal(remaining.page,1);assert.equal(remaining.pages,1);assert.equal(remaining.works.length,6);
  assert.equal(a.act(list(true)).works.some(w=>w.id===id),false);
  const newPaper=a.act({...q,requestId:randomUUID()});
  assert.equal(newPaper.work.state,'pending');assert.notEqual(newPaper.work.id,id);
  assert.deepEqual(b.act(list()).works,remaining.works);
});

test('母亲节 · 普通稿不自动入展，换站换专题不能换回单或避开共用查重、限额和禁言',t=>{
  const {a,mute,open,tick,events}=room(t),plain=sketch(1),mother=submit(2);
  const free=a.act(plain),special=a.act(mother);
  a.go(33);open();
  const replay=a.act(mother);
  assert.equal(replay.server,33);assert.equal(replay.replayed,true);assert.deepEqual(replay.work,special.work);
  assert.equal(a.act(plain).replayed,true);
  assert.deepEqual(a.act(list(true)).works,[special.work]);
  assert.equal(free.work.topic,undefined);assert.equal(events.length,2);
  denied(()=>a.act({...plain,topic:'mother',confirmed:true}),'STUDIO_REPLAY');
  denied(()=>a.act({...sketch(2),requestId:mother.requestId}),'STUDIO_REPLAY');
  denied(()=>a.act({...submit(3),requestId:mother.requestId}),'STUDIO_REPLAY');
  denied(()=>a.act(submit(1)),'STUDIO_DUPLICATE');
  denied(()=>a.act(sketch(2)),'STUDIO_DUPLICATE');
  for(let i=3;i<=8;i++)a.act(i%2?sketch(i):submit(i));
  denied(()=>a.act(submit(9)),'STUDIO_DAILY');denied(()=>a.act(sketch(9)),'STUDIO_DAILY');
  tick(86400000);
  for(let i=9;i<=12;i++)a.act(i%2?sketch(i):submit(i));
  denied(()=>a.act(submit(13)),'STUDIO_FULL');denied(()=>a.act(sketch(13)),'STUDIO_FULL');
  a.withdraw(free.work.id);mute();
  denied(()=>a.act(submit(13)),'MODERATION_MUTED');
  assert.equal(a.act(mother).replayed,true);
  assert.equal(a.withdraw(special.work.id).withdrawn,true);
});

test('母亲节 · 五个专题同在画室，旧画稿仍按原作者署名，匿名稿撤下不改变旧帽赛的票和收据',t=>{
  const {a,b,host,tick}=room(t);
  tick(Date.parse('2013-10-25T09:00:00+08:00')-date);
  const {contest}=a.act({action:'princessRules'}),{round}=a.act({action:'thanksRules'});
  const submissions=[{...sketch(50),topic:'spring'},{...sketch(51),topic:'olympic',hatName:'小手套'},
    {...sketch(52),topic:'princess',period:contest.start,marker:contest.marker},
    {...sketch(53),topic:'thanks',period:round.start,hatName:'小彩灯'},submit(54)];
  const ids={};
  for(const q of submissions){
    const id=a.act(q).work.id;ids[q.topic]=id;host('approve',id);
  }
  for(const q of submissions){
    const [row]=b.act(list(false,1,q.topic)).works;
    assert.equal(row.id,ids[q.topic]);assert.equal(row.title,q.topic==='mother'?'匿名作品':a.name+'的作品');
    assert.equal(a.act(q).replayed,true);
  }
  assert.equal(a.act(list(true,1,null)).works.length,5);
  const hat={action:'claimSpringHat',id:ids.spring};
  assert.equal(a.act(hat).replayed,false);
  tick(14*86400000);
  const ballot={action:'voteThanks',id:ids.thanks,period:round.start,confirmed:true};
  const vote=b.act(ballot);
  assert.equal(vote.replayed,false);
  const before=a.profile();
  a.withdraw(ids.mother);
  assert.deepEqual(b.act(ballot).receipt,vote.receipt);
  assert.equal(a.act(hat).replayed,true);
  assert.deepEqual(a.profile(),before);
  assert.equal(a.act(list(true,1,null)).works.length,4);
});

test('母亲节 · 1031 的交稿与看展仅认亲手提交和打开他人已审画作，不替玩家领取任务奖励',t=>{
  const {a,b,host,missions,persist,run}=room(t);
  const mission=MISSIONS.find(m=>m.id==='1031');
  persist({...a.profile(),scene:'book',citizen:{xp:CITIZEN_LEVEL_XP[mission.level-1]}});
  run('INSERT INTO mission_progress VALUES(?,?,?)',a.account,JSON.stringify({
    version:1,activeId:null,step:0,dialogueIndex:0,acceptedAt:null,points:{},readyAt:null,
    claimed:MISSIONS.slice(0,MISSIONS.indexOf(mission)).map(m=>m.id),
    tutorial:{moved:true,changedScene:true,acknowledged:true}
  }),date);
  missions.missionAction(a.account,{action:'accept',missionId:mission.id});
  missions.missionAction(a.account,{action:'dialogue',missionId:mission.id,step:1,dialogueIndex:0});
  persist({...a.profile(),scene});
  const progress=()=>missions.getMissions(a.account).missions.active;
  assert.equal(progress().step,2);
  const q=submit(66),old=a.profile(),fresh=a.act(q);
  assert.equal(fresh.advanced,true);assert.deepEqual(fresh.profile,a.profile());
  assert.equal(progress().step,3);
  const replay=a.act(q);
  assert.equal(replay.replayed,true);assert.equal(replay.profile,undefined);assert.equal(replay.advanced,undefined);
  const other=b.act(submit(67)).work;
  denied(()=>a.view(other.id),'STUDIO_MISSING');
  host('approve',other.id);a.act(list());a.view(fresh.work.id);
  assert.equal(progress().status,'active');
  const view=a.act({action:'view',id:other.id});
  assert.equal(view.advanced,true);assert.deepEqual(view.profile,a.profile());
  assert.equal(progress().status,'ready');
  assert.equal(a.act({action:'view',id:other.id}).advanced,undefined);
  assert.equal(a.profile().coins,old.coins);assert.deepEqual(a.profile().citizen,old.citizen);
});
