import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {Readable} from 'node:stream';
import {DatabaseSync} from 'node:sqlite';
import {createApi} from '../server/api.mjs';
import {createStore,defaultProfile} from '../server/store.mjs';
import {createMissionStore} from '../server/mission-store.mjs';
import {MISSIONS,CITIZEN_LEVEL_XP} from '../server/mission-catalog.mjs';
import {createCitizenActivity} from '../server/citizen-activity.mjs';
import {createStationInteractionStore} from '../server/station-interaction-store.mjs';
import {createProfessionStore} from '../server/profession-store.mjs';

const start=Date.UTC(2026,11,25,1),minute=60000,half=30*minute;
const empty={care:0,skill:0,sport:0},full={care:5,skill:5,sport:5};
const error=code=>({code:'ACTIVITY_'+code});
function player(store,account,ctx,tick,go){
  const profile=()=>store.getProfile(account);
  const citizen=()=>store.getProfessions(account).professions.citizen;
  const read=()=>citizen().activity;
  const station=()=>store.getStationInteractions(account).station;
  const cmd=(action='search',targetId='station-trash'+(action==='search'?'':'-'+action))=>
    ({action,targetId,requestId:randomUUID(),version:station().rules.version});
  const act=b=>store.stationInteractionAction(account,b);
  const pro=b=>store.professionAction(account,b);
  const quote=()=>({action:'boost',owner:account,dayStart:read().dayStart,confirmed:true,requestId:randomUUID()});
  const boost=()=>pro(quote());
  function fill(n=5){
    const all=[];
    for(let i=0;i<n;i++){
      for(const key of ['search','inspect','clean']){
        const q=cmd(key),receipt=act(q).receipt;
        assert.equal(receipt.activity.doubled,false);
        all.push({q,receipt});
      }
      tick(minute);
    }
    return all;
  }
  function learn(courseId,choice){
    const {session}=pro({action:'start',courseId});
    tick(8000);
    const q={action:'finish',sessionId:session.id,...(choice==null?{}:{choice})};
    const result=pro(q);
    assert.equal(pro(q).replayed,true);
    return result;
  }
  return {account,ctx,profile,citizen,read,station,cmd,act,pro,quote,boost,fill,learn,go};
}

function plaza(t,clock=start){
  let seq=7221000,paused=false;
  const live=new Map(),notices=[],tick=ms=>clock+=ms,now=()=>clock;
  const store=createStore({filename:':memory:',now,accountNumber:()=>String(++seq),
    getLiveActor:(a,c)=>live.get(a)?.sessionId===c?.sessionId?live.get(a):null,isDeploymentDraining:()=>paused});
  t.after(()=>store.close());
  const api=createApi({store,now,rateLimits:false,onProfile:p=>notices.push(p)});
  function join(name){
    const {account}=store.createUser({name,passwordHash:'scrypt$activity-test'}),ctx=store.createSession(account);
    function go(scene='1',x=630,y=295,server=1){
      store.savePosition(account,{scene,x,y,server,visitOwner:''});
      live.set(account,{account,server,scene,sessionId:ctx.sessionId});
    }
    go();
    return player(store,account,ctx,tick,go);
  }
  async function request(p,body,status=200,path=body?'/api/professions/action':'/api/professions'){
    const bytes=Buffer.from(JSON.stringify(body||{}));
    const req=Object.assign(Readable.from(body?[bytes]:[]),{url:path,method:body?'POST':'GET',socket:{remoteAddress:'127.0.0.1'},
      headers:{host:'local.invalid',origin:'http://local.invalid','content-type':'application/json',
        'content-length':String(bytes.length),cookie:'box_session='+p.ctx.token}});
    let code,data;
    await api(req,{writeHead(n){code=n;},end(s){data=JSON.parse(s);this.writableEnded=true;}});
    assert.equal(code,status,JSON.stringify(data));return data;
  }
  return {a:join('阿瓜'),b:join('小星星'),store,tick,now,request,notices,pause:v=>paused=v};
}

test('德智体 · 旧课完成与真实取材共同加点，取消、重放、单纯浏览不加，满球不自动开',t=>{
  const {a,b}=plaza(t);
  assert.deepEqual(a.citizen().daily,empty);
  const stop=a.pro({action:'start',courseId:'football-juggle'}).session;
  a.pro({action:'stop',sessionId:stop.id});
  assert.deepEqual(a.read().daily,empty);
  a.learn('football-juggle');a.learn('chef-food');a.learn('gamer-grid',1);
  assert.deepEqual(a.citizen().daily,{sport:1,skill:1,care:1});
  const all=a.fill(4);
  assert.ok(all.every(({receipt})=>receipt.activity.gained===1));
  assert.deepEqual(a.citizen().daily,full);
  assert.deepEqual(a.read(),a.station().activity);
  assert.ok(a.read().ready&&!a.read().active);
  const profile=a.profile();
  assert.equal(a.act(all[0].q).replayed,true);
  assert.deepEqual(a.profile(),profile);
  assert.equal(a.act(a.cmd()).receipt.activity.gained,0);
  assert.deepEqual(b.citizen().daily,empty);
});

test('德智体 · 接口核对本人、原日、确认、重复编号；重登换站只读原时段',async t=>{
  const {a,b,store,request,notices,pause,tick}=plaza(t);
  const q=a.quote();
  assert.equal((await request(a,q,409)).code,'ACTIVITY_LOW');
  a.fill();
  const before=a.profile(),seen=notices.length;
  for(const patch of [{confirmed:false},{dayStart:'0'},{requestId:'123'},{daily:full},{active:true},{server:1}])
    await request(a,{...q,...patch},400);
  assert.equal((await request(b,q,409)).code,'ACTIVITY_OWNER');
  assert.equal((await request(a,{...q,dayStart:q.dayStart-1},409)).code,'ACTIVITY_DATE');
  pause(true);
  assert.equal((await request(a,q,503)).code,'ACTIVITY_PAUSE');
  pause(false);
  const res=await request(a,q);
  assert.equal(res.replayed,false);
  assert.equal(res.receipt.expiresAt,res.serverTime+half);
  assert.equal(res.receipt.startedAt,res.serverTime);
  assert.deepEqual(res.profile,before);
  assert.equal((await request(a)).professions.citizen.activity.requestId,q.requestId);
  assert.equal((await request(a,a.quote(),409)).code,'ACTIVITY_USED');
  assert.equal((await request(a,{...q,dayStart:q.dayStart-1},409)).code,'ACTIVITY_CONFLICT');
  store.deleteSession('box_session='+a.ctx.token);
  Object.assign(a.ctx,store.createSession(a.account));a.go('1',630,295,2);
  tick(minute);
  const replay=await request(a,q);
  assert.equal(replay.replayed,true);
  assert.deepEqual(replay.receipt,res.receipt);
  assert.equal(replay.profile.server,2);
  assert.equal(notices.length,seen);
  const hit=await request(a,a.cmd(),200,'/api/station/interactions');
  assert.deepEqual(hit.receipt.activity,{kind:'sport',gained:0,doubled:true});
  assert.equal(hit.profile.inventory.items.length,before.inventory.items.length+2);
  assert.equal(hit.station.activity.interactionsLeft,4);
  assert.equal(b.act(b.cmd()).receipt.activity.doubled,false);
});

test('德智体 · 原地和跨地双份只计一次，重试按旧回执，到期毫秒切回单份',t=>{
  const {a,now,tick}=plaza(t);
  const old=a.fill()[0].q,activation=a.boost();
  const replay=a.act(old);
  assert.equal(replay.receipt.activity.doubled,false);
  const body=a.cmd(),before=a.profile(),hit=a.act(body);
  assert.equal(hit.receipt.material.quantity,1);
  assert.equal(hit.profile.inventory.items.length,before.inventory.items.length+2);
  assert.deepEqual(hit.profile.inventory.items.slice(-2),Array(2).fill(['彩色玻璃(碎)','71000008',3]));
  assert.equal(hit.station.dailyUsed,16);
  assert.throws(()=>a.act(a.cmd()),{code:'STATION_COOLDOWN'});
  assert.throws(()=>a.act({...body,action:'clean',targetId:'station-trash-clean'}),{code:'STATION_REQUEST_CONFLICT'});
  a.go('7',812,365);
  const bottle=a.act(a.cmd('bless','wetland-bless'));
  assert.deepEqual(bottle.receipt.activity,{kind:'care',gained:0,doubled:true});
  assert.deepEqual(bottle.profile.inventory.items.slice(-2),Array(2).fill(['小菇灯笼','71000022',3]));
  a.go('square',253,229);
  tick(activation.receipt.expiresAt-1-now());
  const field=a.act(a.cmd('admire','square-fountain-admire'));
  assert.deepEqual(field.receipt.activity,{kind:'skill',gained:0,doubled:true});
  assert.equal(field.station.activity.active,true);
  tick(1);
  assert.equal(a.read().active,false);
  assert.equal(a.read().ready,false);
  assert.throws(a.boost,error('USED'));
  a.go();
  const after=a.act(a.cmd('inspect'));
  assert.equal(after.receipt.activity.doubled,false);
  assert.equal(after.profile.inventory.items.length,22);
  assert.deepEqual(a.act(body).receipt,hit.receipt);
  assert.deepEqual(a.profile(),after.profile);
  assert.equal(a.read().interactionsLeft,1);
  a.act(a.cmd());
  assert.throws(()=>a.act(a.cmd('clean')),{code:'STATION_DAILY_LIMIT'});
  assert.equal(a.read().interactionsLeft,0);
});

test('德智体 · 北京午夜关窗并清球，08 时才重置原互动配额，同一编号跨日只可核单',t=>{
  const {a,b,now,tick}=plaza(t,Date.UTC(2026,11,24,15,54));
  a.fill();
  const q=a.quote(),old=a.pro(q);
  assert.equal(old.receipt.expiresAt,now()+minute);
  assert.equal(a.read().interactionsLeft,5);
  tick(minute-1);
  assert.ok(a.read().active);
  tick(1);
  assert.deepEqual(a.citizen().daily,empty);
  assert.equal(a.read().active,false);
  assert.equal(a.read().interactionsLeft,5);
  assert.equal(a.read().requestId,null);
  assert.deepEqual(a.pro(q).receipt,old.receipt);
  assert.equal(a.pro(q).replayed,true);
  assert.throws(()=>a.pro({...q,requestId:randomUUID()}),error('DATE'));
  assert.throws(()=>a.pro({...q,dayStart:a.read().dayStart}),error('CONFLICT'));
  assert.equal(a.act(a.cmd()).receipt.activity.doubled,false);
  tick(a.read().interactionsResetAt-6*minute-now());
  b.fill();
  b.boost();
  tick(minute);
  assert.ok(b.read().active);
  assert.equal(b.read().interactionsLeft,20);
  assert.deepEqual(b.citizen().daily,full);
  assert.equal(b.act(b.cmd()).receipt.activity.doubled,true);
  assert.deepEqual(a.read().daily,{...empty,sport:1});
  assert.equal(a.read().interactionsLeft,20);
});

test('德智体 · 配额已尽不空耗双倍时段，08 时重读可开',t=>{
  const {a,tick,now}=plaza(t,Date.UTC(2026,11,24,23,40));
  a.fill();
  for(let i=0;i<5;i++){a.act(a.cmd());tick(minute);}
  assert.equal(a.read().ready,false);
  assert.throws(a.boost,error('LIMIT'));
  assert.equal(a.read().startedAt,null);
  tick(a.read().interactionsResetAt-now());
  assert.equal(a.read().ready,true);
  a.boost();
  assert.equal(a.act(a.cmd()).receipt.activity.doubled,true);
});

test('德智体 · 生效中雪山成绩和奖品照旧，使命之塔按原战报只给 10.4 翼',t=>{
  const {a,store,tick}=plaza(t),{account,ctx}=a;
  const sports=()=>store.getSports(account,ctx).sports;
  store.sportsAction(account,{action:'join',answers:[3,2,1],ticket:sports().ticket,requestId:randomUUID()},ctx);
  a.fill();a.boost();
  a.go('snowMount');
  const r=store.startReward(account,'digTreasure',ctx);
  tick(r.minDurationMs);
  const result=store.claimReward(account,r.ticket,100,ctx);
  assert.equal(result.reward.items.filter(x=>x.id==='12099').length,1);
  assert.equal(result.reward.coins,1);
  const board=()=>store.getScoreboard(account,ctx).games.find(g=>g.id==='digTreasure').best;
  assert.deepEqual(board(),{score:100,place:1});
  a.go('midao');store.yinweiMissionAction(account,{action:'guard',missionId:1});
  const action=(action,more)=>store.kuntaAction(account,{action,requestId:randomUUID(),...more},ctx);
  action('enroll',{expectedRevision:0});
  a.go('tower1F');
  let battle=action('startTower',{targetId:1000,expectedRevision:store.getKunta(account).kunta.revision}).kunta.tower;
  while(battle.status==='active'){
    assert.ok(battle.turn<60);tick(401);
    battle=action('towerTurn',{battleId:battle.id,targetId:battle.target.targetId,move:'attack',turn:battle.turn}).kunta.tower;
  }
  assert.equal(battle.receipt.sports.amount,10.4);
  assert.ok(a.read().active);
  a.go();
  a.act(a.cmd());
  assert.equal(sports().wings.now.matches.find(m=>m.id==='rush').me.points,10.4);
});

// The pre-upgrade path uses the same station table without activity metadata.
function memory(t){
  const db=new DatabaseSync(':memory:');
  t.after(()=>db.close());
  const account='7229999';
  let clock=start,broken=false;
  const tick=ms=>clock+=ms,now=()=>clock;
  const run=(sql,...args)=>db.prepare(sql).run(...args),one=(sql,...args)=>db.prepare(sql).get(...args);
  db.exec('PRAGMA foreign_keys=ON; CREATE TABLE users(account TEXT PRIMARY KEY,profile TEXT NOT NULL) STRICT');
  run('INSERT INTO users VALUES(?,?)',account,JSON.stringify({...defaultProfile(account,'测试童子'),scene:'1',x:630,y:295,
    citizen:{xp:CITIZEN_LEVEL_XP[10],honor:0}}));
  const getProfile=()=>JSON.parse(one('SELECT profile FROM users WHERE account=?',account).profile);
  const save=p=>run('UPDATE users SET profile=? WHERE account=?',JSON.stringify(p),account);
  function persist(p){
    p.revision++;save(p);
    if(broken)throw Error('synthetic persistence failure');
  }
  function transaction(fn){
    db.exec('BEGIN IMMEDIATE');
    try{const r=fn();db.exec('COMMIT');return r;}catch(e){db.exec('ROLLBACK');throw e;}
  }
  const ctx={db,run,one,transaction,now,requireProfile:getProfile,persist};
  const missions=createMissionStore(ctx),deps={...ctx,missionHooks:missions.missionHooks};
  const legacy=createStationInteractionStore(deps);
  function open(){
    const citizenActivity=createCitizenActivity({db,usage:legacy.usage,isDeploymentDraining:()=>false});
    const api={getProfile,...createProfessionStore({...ctx,citizenActivity}),
      ...createStationInteractionStore({...deps,citizenActivity})};
    return player(api,account,null,tick,(scene,x,y)=>save({...getProfile(),scene,x,y}));
  }
  const mission=()=>{
    const row=MISSIONS.find(m=>m.id==='1018');
    run('INSERT INTO mission_progress VALUES(?,?,?) ON CONFLICT(account) DO UPDATE SET data=excluded.data',
      account,JSON.stringify({version:1,activeId:'1018',step:1,dialogueIndex:0,acceptedAt:now(),points:{},readyAt:null,
        claimed:MISSIONS.slice(0,MISSIONS.indexOf(row)).map(m=>m.id),tutorial:{moved:false,changedScene:false,acknowledged:false}}),now());
  };
  function slots(free){
    const p=getProfile();
    p.inventory.items=Array(10000-free).fill(['原有物件','test',3]);save(p);
  }
  return {open,account,legacy,tick,mission,slots,one,broken:v=>broken=v,
    step:()=>one("SELECT json_extract(data,'$.step') AS step FROM mission_progress").step};
}

test('德智体 · 任务 1018 垃圾箱和小狗各记一次，背包各入两份，存档失败连同回单和任务回滚',t=>{
  const x=memory(t),a=x.open();
  a.fill();a.boost();x.mission();
  const q=a.cmd(),before=a.profile(),daily=a.station().dailyUsed;
  x.broken(true);
  assert.throws(()=>a.act(q),/synthetic persistence/);
  assert.deepEqual(a.profile(),before);
  assert.equal(x.step(),1);
  assert.equal(a.station().dailyUsed,daily);
  x.broken(false);
  const hit=a.act(q);
  assert.equal(hit.changed,true);
  assert.equal(x.step(),2);
  assert.equal(a.act(q).changed,false);
  a.go('1',765,345);
  const dog=a.cmd('tickle','station-dog');
  assert.equal(a.act(dog).changed,true);
  assert.equal(x.step(),3);
  assert.equal(a.profile().inventory.items.length,before.inventory.items.length+4);
  assert.equal(a.station().dailyUsed,daily+2);
  const reopened=x.open(),saved=reopened.profile();
  assert.equal(reopened.act(dog).receipt.activity.doubled,true);
  assert.deepEqual(reopened.profile(),saved);
  assert.equal(x.step(),3);
});

test('德智体 · 只剩一格先不开，已开时不扣次数，留两格后可取',t=>{
  const x=memory(t),a=x.open();
  a.fill();x.slots(1);
  assert.equal(a.read().ready,false);
  assert.throws(a.boost,error('FULL'));
  x.slots(2);a.boost();x.slots(1);
  const q=a.cmd(),v=a.station();
  assert.equal(v.activity.roomForTwo,false);
  assert.equal(v.targets[0].unavailableReason,'inventory-full');
  assert.throws(()=>a.act(q),{code:'STATION_INVENTORY_FULL'});
  assert.deepEqual(a.station(),v);
  x.slots(2);
  assert.equal(a.act(q).profile.inventory.items.length,10000);
  assert.equal(a.act(q).replayed,true);
  assert.equal(a.station().dailyUsed,16);
});

test('德智体 · 旧互动回执保留原数量，同日已成功动作可点亮球，旧单不补第二份',t=>{
  const x=memory(t);
  const q={targetId:'station-trash',action:'search',requestId:randomUUID(),version:'local-station-interaction-v1'};
  const before=x.legacy.stationInteractionAction(x.account,q);
  x.tick(minute);
  const current=x.open();
  assert.deepEqual(current.citizen().daily,{...empty,sport:1});
  current.fill();current.boost();
  const n=current.profile().inventory.items.length;
  assert.deepEqual(current.act(q).receipt,before.receipt);
  assert.equal(current.profile().inventory.items.length,n);
});

test('德智体 · 不学课也能用车站和湿地十五项不同动作满球，开启后修剪树屋得两份三叶草',t=>{
  const {a,now}=plaza(t);
  const route=[
    ['1',630,295,'station-trash',['search','repair','clean','inspect','draw']],
    ['1',765,345,'station-dog',['tickle','tease','ask','draw']],
    ['7',812,365,'wetland',['pray','bless','study']],
    ['7',745,425,'wetland-flower',['pick','trim']],
    ['7',608,275,'wetland-canopy',['pick']]
  ];
  for(const [scene,x,y,site,verbs] of route){
    a.go(scene,x,y);
    for(const action of verbs){
      const id=['search','tickle'].includes(action)?site:site+'-'+action;
      const r=a.act(a.cmd(action,id));
      assert.equal(r.receipt.activity.gained,1);
      assert.equal(r.receipt.activity.doubled,false);
    }
  }
  assert.deepEqual(a.read().daily,full);
  assert.equal(a.station().dailyUsed,15);
  const before=a.profile();
  a.boost();
  const {profile,receipt}=a.act(a.cmd('trim','wetland-canopy-trim'));
  assert.equal(receipt.activity.doubled,true);
  assert.equal(receipt.createdAt,now());
  assert.deepEqual(profile.inventory.items.slice(before.inventory.items.length),Array(2).fill(['三叶草','71000011',3]));
  assert.equal(profile.coins,before.coins);
  assert.deepEqual(profile.citizen,before.citizen);
});
