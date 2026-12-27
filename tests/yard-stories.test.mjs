import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {Readable} from 'node:stream';
import {DatabaseSync} from 'node:sqlite';
import {createStore,defaultProfile} from '../server/store.mjs';
import {createApi} from '../server/api.mjs';
import {createKitchenStore} from '../server/kitchen-store.mjs';
import {createYardStore} from '../server/yard-store.mjs';
import {createYardStories} from '../server/yard-stories.mjs';
import {yardDay} from '../server/home-growth.mjs';

const start=Date.parse('2026-07-07T16:01:00+08:00'),day=86400000;
const all=n=>({12064:n,12065:n,12066:n});
const err=key=>({code:'YARD_STORY_'+key});
const scenes={sweep:'square',cow:'ranch'};
function order({stories},task){
  const {ticket,step}=stories[task];
  return {task,action:['enroll','agree','finish'][step],ticket,step,requestId:randomUUID(),confirmed:true};
}
function game(t){
  let time=start,n=7536101,paused=false;
  const actors=new Map(),notifications=[],now=()=>time,tick=(ms=day)=>time+=ms;
  const store=createStore({filename:':memory:',now,accountNumber:()=>String(++n),isDeploymentDraining:()=>paused,
    getLiveActor:(a,c)=>actors.get(a)?.sessionId===c?.sessionId?actors.get(a):null});
  t.after(()=>store.close());
  const api=createApi({store,now,rateLimits:false,onProfile:p=>notifications.push(p)});
  function player(name='草叶'){
    const {account}=store.createUser({name,passwordHash:'scrypt$yard-stories-only'});
    const ctx=store.createSession(account);
    function enter(scene='1',server=1,owner='',teamId=null){
      store.savePosition(account,{scene,server,visitOwner:owner,visitTeamId:teamId});
      actors.set(account,{account,sessionId:ctx.sessionId,scene,server,owner,teamId});
    }
    function login(){
      const {scene,server,owner,teamId}=actors.get(account);
      actors.delete(account);Object.assign(ctx,store.createSession(account));enter(scene,server,owner,teamId);
    }
    enter();
    const friend=p=>store.respondFriend(p.account,store.requestFriend(account,p.account).request.id,'accept');
    const read=()=>store.getYardStories(account,ctx),send=b=>store.yardStoriesAction(account,b,ctx);
    const view=task=>read().stories[task],go=task=>send(order(read(),task));
    function begin(task){enter();go(task);enter(scenes[task]);return go(task);}
    const home=p=>enter('home',1,p?.account??account);
    const owner=()=>actors.get(account).owner;
    const yard=(action,extra={})=>store.yardAction(account,{action,day:yardDay(time),owner:owner(),...extra},ctx);
    const cells=()=>store.getYard(account,owner()).yard.weeds.cells;
    function pickEach(){
      for(const [cell,kind] of cells().entries())if(kind>=0&&kind<3)yard('weed',{cell});
    }
    const broom=()=>yard('start').sweep.ticket,finish=ticket=>yard('sweep',{ticket});
    const sweep=()=>{const ticket=broom();tick(3000);return finish(ticket);};
    async function http(body,status=200,suffix='',during){
      const bytes=Buffer.from(JSON.stringify(body??{})),host='local.invalid';
      async function* chunks(){yield bytes.subarray(0,1);during?.();yield bytes.subarray(1);}
      const req=Object.assign(Readable.from(chunks()),{method:body?'POST':'GET',
        url:'/api/yard-stories'+(body?'/action':'')+suffix,socket:{remoteAddress:'127.0.0.1'},
        headers:{host,origin:'http://'+host,cookie:'box_session='+ctx.token,
          'content-type':'application/json','content-length':String(bytes.length)}});
      let code,data;
      await api(req,{writeHead(n){code=n;},end(raw){data=JSON.parse(raw);this.writableEnded=true;}});
      assert.equal(code,status,data.message);return data;
    }
    return {account,ctx,enter,login,friend,read,send,view,go,begin,home,yard,cells,pickEach,broom,finish,sweep,http};
  }
  return {player,actors,store,tick,now,notifications,pause:v=>paused=v};
}

test('院子委托 · 同时接两项与蜂蜜和公民任务，答应前同毫秒的旧扫、库存均不计',t=>{
  const {store,player,now}=game(t),p=player(),a=p.account,q=player('杏花'),r=player('桃花'),s=player('桂花');
  for(const host of [q,r,s])p.friend(host);
  p.home();store.missionAction(a,{action:'accept',missionId:'1001'});
  const citizen=()=>store.getMissions(a).missions.active;
  const honey=()=>store.getHoneyStory(a,p.ctx).honey;
  function ask(action){
    const {step,ticket}=honey();
    return store.honeyStoryAction(a,{step,ticket,action,requestId:randomUUID(),confirmed:true},p.ctx);
  }
  const wear=hat=>store.updateProfile(a,{outfit:{hat}});
  p.home();p.yard('claimShare');p.yard('claimBee');
  r.home();r.yard('claimShare');p.home(r);wear('share');p.yard('exchange',{partner:r.account});
  wear('bee');r.yard('nurture',{level:0});
  p.enter();ask('enroll');
  assert.equal(p.read().profile.yardStories,undefined);
  assert.deepEqual(p.go('sweep').profile.yardStories,{sweep:1,cow:0});
  p.go('cow');assert.throws(()=>p.go('sweep'),err('PLACE'));
  p.home(q);p.sweep();p.pickEach();
  const at=now(),mission=citizen();
  p.enter('square');ask('agree');p.go('sweep');assert.throws(()=>p.go('cow'),err('PLACE'));
  p.enter('ranch');p.go('cow');
  for(const task of ['cow','sweep'])assert.equal(p.view(task).history[1].at,at);
  assert.deepEqual(p.view('cow').stock,all(2));assert.deepEqual(p.view('cow').progress,all(0));
  assert.throws(()=>p.go('cow'),err('GOAL'));assert.equal(p.view('sweep').progress,0);
  p.home(r);p.yard('pollinate');assert.equal(honey().progress,1);
  const cell=p.cells().indexOf(0),first=p.yard('weed',{cell});
  assert.equal(first.picked.quantity,3);assert.equal(p.yard('weed',{cell}).replayed,true);
  assert.deepEqual(p.view('cow').progress,{...all(0),12064:1});
  assert.equal(p.view('sweep').progress,0);p.pickEach();
  assert.equal(p.view('cow').ready,true);assert.deepEqual(p.view('cow').stock,all(4));
  assert.deepEqual(p.sweep().homeReward,{redFlowers:2,happiness:1});
  p.home(s);p.sweep();p.home();assert.deepEqual(p.sweep().homeReward,{leaf:20,redFlowers:1});
  assert.equal(honey().progress,1);assert.equal(p.view('sweep').ready,true);
  store.blockFriend(r.account,a);
  assert.equal(p.view('sweep').progress,3);assert.deepEqual(p.view('cow').progress,all(2));
  for(const task of ['cow','sweep']){
    p.enter(scenes[task]);const before=p.read(),q=order(before,task),done=p.send(q);
    assert.equal(done.stories[task].ready,false);assert.equal(done.stories[task].done,true);
    assert.deepEqual(done.stories[task].history.map(h=>h.action),['enroll','agree','finish']);
    assert.deepEqual(done.profile,{...before.profile,revision:before.profile.revision+1,
      yardStories:{...before.profile.yardStories,[task]:3}});
    assert.equal(p.send(q).replayed,true);
    assert.throws(()=>p.send({...q,requestId:randomUUID()}),err('ORDER'));
  }
  assert.deepEqual(p.view('cow').stock,all(4));assert.equal(honey().progress,1);
  assert.deepEqual(citizen(),mission);assert.deepEqual(p.read().profile.yardStories,{sweep:3,cow:3});
  assert.equal(r.view('sweep').progress,0);assert.deepEqual(r.view('cow').stock,all(0));
});

test('垃圾扫扫扫 · 一院跨三日，起扫、提前、换站、过期和旧票均不能多计',t=>{
  const {player,tick}=game(t),p=player(),task='sweep';
  p.begin(task);p.home();p.yard('enter');
  const progress=()=>p.view(task).progress;
  const first=p.broom();tick(2999);assert.throws(()=>p.finish(first),{code:'YARD_EARLY'});
  p.enter('home',3,p.account);tick(1);assert.throws(()=>p.finish(first),{code:'YARD_EXPIRED'});
  const old=p.broom();tick(30000);assert.throws(()=>p.finish(old),{code:'YARD_EXPIRED'});
  assert.equal(progress(),0);
  const ticket=p.broom();tick(3000);p.finish(ticket);
  assert.throws(()=>p.finish(ticket),{code:'YARD_CLEAN'});assert.equal(progress(),1);
  p.enter('square');assert.throws(()=>p.go(task),err('GOAL'));
  p.home();tick();p.sweep();assert.equal(progress(),2);
  p.login();assert.equal(progress(),2);tick();p.sweep();assert.equal(p.view(task).ready,true);
  assert.throws(()=>p.go(task),err('PLACE'));p.enter('ranch');assert.throws(()=>p.go(task),err('PLACE'));
  p.enter('square',2);const finish=order(p.read(),task),result=p.send(finish);
  assert.equal(result.stories.sweep.done,true);tick();p.home();p.sweep();
  assert.equal(progress(),3);assert.deepEqual(p.send({...finish,check:true}).receipt,result.receipt);
});

test('院子委托 · 同院抢扫只算赢家，锁门仍可访院，解除好友阻止新记数',t=>{
  const {store,player,tick}=game(t),p=player(),q=player('小鹿'),r=player('团团');
  p.friend(q);p.friend(r);
  for(const u of [p,q]){
    u.begin('sweep');u.begin('cow');u.home(q);
  }
  const a=p.broom(),b=q.broom();tick(3000);p.finish(a);
  assert.throws(()=>q.finish(b),{code:'YARD_CLEAN'});
  assert.equal(q.view('sweep').progress,0);assert.equal(p.view('sweep').progress,1);
  assert.throws(()=>q.yard('weed',{cell:0}),{code:'WEED_SELF'});
  const cell=p.cells().indexOf(2);
  assert.throws(()=>p.yard('weed',{cell:p.cells().indexOf(3)}),{code:'WEED_FLOWER'});
  assert.throws(()=>p.yard('weed',{cell,kind:0}),{code:'YARD_FIELDS'});
  p.yard('weedRank');assert.deepEqual(p.view('cow').progress,all(0));
  p.yard('weed',{cell});assert.deepEqual(q.view('cow').progress,all(0));
  const earned={...all(0),12066:1};
  assert.deepEqual(p.view('cow').progress,earned);
  store.blockFriend(q.account,p.account);
  assert.throws(()=>p.yard('weed',{cell:0}),{code:'VISIT_FORBIDDEN'});
  p.home(r);const pending=p.broom(),target=p.cells().indexOf(0);
  r.enter('mushroom1',1,r.account);store.homeAction(r.account,{action:'lockRooms',locked:true});tick(3000);
  assert.throws(()=>store.resolveVisit(p.account,r.account,'mushroom1'),{code:'HOME_LOCKED'});
  assert.equal(p.yard('weed',{cell:target}).picked.id,'12064');earned[12064]=1;
  store.removeFriend(p.account,r.account);
  assert.throws(()=>p.finish(pending),{code:'VISIT_FORBIDDEN'});
  assert.throws(()=>p.yard('weed',{cell:0}),{code:'VISIT_FORBIDDEN'});
  p.enter('1');assert.equal(p.view('sweep').progress,1);assert.deepEqual(p.view('cow').progress,earned);
});

test('奶牛告急 · 与米诺同柜独立，其他委托用掉草须补齐，回访不扣不送牛奶',t=>{
  const {store,player,tick}=game(t),p=player(),a=p.account,q=player('萤火'),r=player('枫叶');
  p.friend(q);p.friend(r);p.begin('cow');
  for(const host of [q,r]){p.home(host);p.pickEach();}
  const view=()=>p.view('cow');
  const captain=()=>store.getSummer(a,p.ctx).summer.books.captain;
  const act=(action,extra)=>store.summerAction(a,{story:'captain',action,requestId:randomUUID(),
    ticket:captain().ticket,...extra},p.ctx);
  p.enter('nongshe');act('visit');p.enter('matou');
  store.rentQuayGear(a,{item:'shark',days:1,requestId:randomUUID()},p.ctx);
  p.enter('ballRoom');act('ask');p.enter('ranch');act('request');
  assert.deepEqual(view().stock,all(4));assert.deepEqual(view().progress,all(2));
  const stale=order(p.read(),'cow');
  act('trade',{answer:'herbs'});assert.equal(captain().milk,true);
  assert.deepEqual(view().progress,all(2));assert.deepEqual(view().stock,all(1));assert.equal(view().ready,false);
  assert.throws(()=>p.send(stale),err('STALE'));assert.throws(()=>p.go('cow'),err('GOAL'));
  tick();p.home(q);
  for(const n of [0,1]){
    p.yard('weed',{cell:p.cells().indexOf(n)});assert.equal(view().ready,false);
  }
  p.yard('weed',{cell:p.cells().indexOf(2)});assert.equal(view().ready,true);
  p.enter('ranch');const before=captain();
  p.go('cow');assert.deepEqual(view().stock,all(2));assert.deepEqual(captain(),before);
  assert.equal(view().done,true);
});

test('奶牛告急 · 当天旧锄六十棵仍受院子日限，次日从本人首棵起计',t=>{
  const {player,tick,now}=game(t),p=player();
  for(const name of '甲乙丙丁戊己庚辛壬癸'){
    const host=player('小院'+name);p.friend(host);p.home(host);p.pickEach();
  }
  const q=player('向日葵');p.friend(q);p.begin('cow');p.home(q);
  const old=yardDay(now()),cell=p.cells().indexOf(1);
  assert.throws(()=>p.yard('weed',{cell}),{code:'WEED_LIMIT'});
  assert.equal(p.cells()[cell],1);assert.deepEqual(p.view('cow').progress,all(0));
  assert.deepEqual(p.view('cow').stock,all(20));
  tick();assert.throws(()=>p.yard('weed',{cell,day:old}),{code:'YARD_NEW_DAY'});
  const first=p.yard('weed',{cell:p.cells().indexOf(1)});
  assert.equal(first.picked.quantity,21);assert.deepEqual(p.view('cow').progress,{...all(0),12065:1});
});

test('院子委托 API · 限本人同步公区，核单只读，换站重登返回原单和最新进度',async t=>{
  const h=game(t),p=h.player(),q=h.player('青瓜'),http=p.http;
  assert.equal(h.store.recordYardStory,undefined);
  assert.equal((await http(null,400,'?stock=2')).code,'UNKNOWN_FIELD');
  const body=order(await http(),'sweep');
  assert.equal((await http(body,400,'?sweep=3')).code,'UNKNOWN_FIELD');
  for(const extra of [{task:'honey'},{task:'__proto__'},{task:['sweep']},{step:'0'},{step:1.5},{action:'weed'},
    {check:false},{check:'true'},{confirmed:false},{requestId:'x'},{ticket:'xyz'},{progress:3},{owner:q.account},
    {scene:'square'},{stock:all(2)},{day:0},{picked:{id:'12064'}}])
    assert.throws(()=>p.send({...body,...extra}),err('FIELDS'));
  assert.throws(()=>q.send(body),err('STALE'));
  assert.throws(()=>p.send({...body,action:'agree'}),err('ORDER'));
  assert.throws(()=>p.send({...body,task:'cow'}),err('STALE'));
  const expired=await http(body,401,'',()=>{h.store.deleteSession('box_session='+p.ctx.token);p.login();});
  assert.equal(expired.code,'AUTH_REQUIRED');
  assert.throws(()=>p.send(body),err('STALE'));
  for(const [scene,owner,team] of [['home',p.account],['farm',q.account],['garage'],['trialCave'],
    ['tang',p.account,1],['dada'],['divingroom']]){
    p.enter(scene,1,owner,team);
    const v=await http();assert.equal(v.stories.sweep.step,0);
    assert.equal((await http(order(v,'sweep'),409)).code,'YARD_STORY_PLACE');
  }
  p.enter();const before=await http(),enroll=order(before,'sweep'),other=order(before,'cow');
  assert.equal((await http({...enroll,check:true},409)).code,'YARD_STORY_MISSING');
  assert.deepEqual(await http(),before);
  h.pause(true);assert.equal((await http(enroll,503)).code,'YARD_STORY_PAUSE');
  h.pause(false);const pair=await Promise.all([http(enroll),http(enroll)]);
  assert.deepEqual(pair.map(r=>r.replayed).sort(),[false,true]);
  assert.deepEqual(pair[0].receipt,pair[1].receipt);
  assert.equal((await http({...other,requestId:enroll.requestId},409)).code,'YARD_STORY_CONFLICT');
  assert.equal((await q.http({...enroll,check:true},409)).code,'YARD_STORY_MISSING');
  assert.equal((await http(other)).stories.cow.step,1);
  p.enter('square');const form=order(await http(),'sweep');
  p.enter('square',3);assert.equal((await http(form,409)).code,'YARD_STORY_STALE');
  const agreed=await http(order(await http(),'sweep'));assert.equal(agreed.stories.sweep.step,2);
  p.home();p.sweep();p.login();p.enter('ranch',15);h.pause(true);
  const fresh=await http(),known=await http({...enroll,check:true});
  assert.deepEqual(known.receipt,pair[0].receipt);assert.equal(known.replayed,true);
  assert.equal(known.receipt.server,1);assert.equal(known.stories.server,15);
  assert.equal(known.stories.sweep.progress,1);assert.deepEqual(known.stories,fresh.stories);
  assert.deepEqual(known.profile,fresh.profile);assert.deepEqual(await http(enroll),known);
  assert.deepEqual(await http(),fresh);
  assert.equal((await http({...enroll,ticket:'f'.repeat(32),check:true},409)).code,'YARD_STORY_CONFLICT');
  h.actors.get(p.account).owner=q.account;
  assert.equal((await http(null,409)).code,'YARD_STORY_ROOM');
  h.actors.delete(p.account);assert.equal((await http({...enroll,check:true},409)).code,'YARD_STORY_ROOM');
  assert.equal(h.notifications.length,0);
});

test('院子委托 · 记账失败回滚现场和食材，重建核单，完成后消耗草不退回',t=>{
  const db=new DatabaseSync(':memory:');t.after(()=>db.close());
  db.exec(`PRAGMA foreign_keys=ON;
    CREATE TABLE users(account TEXT PRIMARY KEY,profile TEXT);
    CREATE TABLE community_home_visits(id INTEGER PRIMARY KEY,owner TEXT,visitor TEXT);
    CREATE TABLE friendships(account_low TEXT,account_high TEXT);`);
  const one=(sql,...args)=>db.prepare(sql).get(...args),run=(sql,...args)=>db.prepare(sql).run(...args);
  function transaction(fn){
    db.exec('BEGIN IMMEDIATE');
    try{const r=fn();db.exec('COMMIT');return r;}
    catch(e){if(db.isTransaction)db.exec('ROLLBACK');throw e;}
  }
  const a='7536177',b='7536178',ctx={sessionId:'yard-story-test'};
  let time=start;
  const now=()=>time,requireProfile=id=>JSON.parse(one('SELECT profile FROM users WHERE account=?',id).profile);
  const persist=p=>run('UPDATE users SET profile=? WHERE account=?',JSON.stringify(p),p.account);
  for(const id of [a,b])run('INSERT INTO users VALUES(?,?)',id,JSON.stringify({
    ...defaultProfile(id,'农人'),scene:'1',server:1,visitOwner:''}));
  run('INSERT INTO friendships VALUES(?,?)',a,b);
  const getLiveActor=id=>{const p=requireProfile(id);return {scene:p.scene,server:p.server,owner:p.visitOwner};};
  const opts={db,one,run,now,transaction,requireProfile,persist,getLiveActor};
  const {grantHerb,captainHerbs}=createKitchenStore(opts);
  const build=()=>createYardStories({...opts,captainHerbs});
  let api=build();
  const yard=createYardStore({...opts,grantHerb,recordYardStory:api.recordYardStory,resolveVisit:(id,owner)=>{
    assert.ok(id===owner||one('SELECT 1 FROM friendships WHERE account_low=? AND account_high=?',id,owner));
  }});
  const read=()=>api.getYardStories(a,ctx),send=q=>api.yardStoriesAction(a,q,ctx);
  const act=(action,extra)=>yard.yardAction(a,{owner:b,action,day:yardDay(time),...extra},ctx);
  const go=scene=>persist({...requireProfile(a),scene,visitOwner:scene==='home'?b:''});
  const cells=()=>yard.getYard(a,b).yard.weeds.cells;
  for(const task of ['cow','sweep']){
    send(order(read(),task));go(scenes[task]);send(order(read(),task));
  }
  go('home');
  const old=read(),before=cells(),ticket=act('start').sweep.ticket;
  time+=3000;
  db.exec("CREATE TRIGGER stop BEFORE UPDATE ON yard_story_steps BEGIN SELECT RAISE(ABORT,'stop mark'); END");
  assert.throws(()=>act('sweep',{ticket}),/stop mark/);
  assert.throws(()=>act('weed',{cell:before.indexOf(2)}),/stop mark/);
  assert.deepEqual(read(),old);assert.deepEqual(cells(),before);
  assert.equal(one('SELECT count(*) n FROM yard_events').n,0);
  db.exec('DROP TRIGGER stop');
  act('sweep',{ticket});
  assert.equal(read().stories.sweep.progress,1);
  for(let i=0;i<2;i++){
    for(const [cell,kind] of cells().entries())if(kind<3)act('weed',{cell});
    time+=day;
  }
  go('ranch');const ready=read(),finish=order(ready,'cow');
  db.exec("CREATE TRIGGER stop BEFORE UPDATE ON users BEGIN SELECT RAISE(ABORT,'stop profile'); END");
  assert.throws(()=>send(finish),/stop profile/);assert.deepEqual(read(),ready);
  assert.throws(()=>send({...finish,check:true}),err('MISSING'));
  db.exec('DROP TRIGGER stop');
  const done=send(finish);assert.deepEqual(done.stories.cow.stock,all(4));
  transaction(()=>captainHerbs(requireProfile(a),true));
  api=build();
  const replay=send({...finish,check:true});
  assert.deepEqual(replay.receipt,done.receipt);assert.equal(replay.replayed,true);
  assert.equal(replay.stories.cow.done,true);assert.deepEqual(replay.stories.cow.stock,all(1));
  assert.deepEqual(replay.stories.cow.progress,all(2));
  assert.equal(replay.stories.sweep.progress,1);
  const corrupt=requireProfile(a);corrupt.yardStories.cow=1;persist(corrupt);
  assert.throws(()=>read(),err('RECORD'));
  assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[]);
});
