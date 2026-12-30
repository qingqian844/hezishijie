import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {Readable} from 'node:stream';
import {createApi} from '../server/api.mjs';
import {createStore,defaultProfile} from '../server/store.mjs';
import {createStationInteractionStore} from '../server/station-interaction-store.mjs';
import {createMissionStore} from '../server/mission-store.mjs';
import {MISSIONS,CITIZEN_LEVEL_XP,citizenState} from '../server/mission-catalog.mjs';

const day=86400000,minute=60000,maxBalance=1000000000,site='station-trash';
const path='/api/station/interactions',coinPath=path+'/coin';
const error=code=>({code:'STATION_COIN_'+code});
const check=({id,owner})=>({action:'check',owner,id});
function methods(store,account,ctx){
  const profile=()=>store.getProfile(account);
  const station=()=>store.getStationInteractions(account).station;
  const issue=(action='search',targetId=site+(action==='search'?'':'-'+action))=>
    ({requestId:randomUUID(),action,targetId,version:station().rules.version});
  const act=(b=issue())=>store.stationInteractionAction(account,b);
  const row=(key=site)=>station().pickups.find(r=>r.site===key);
  function pickup(id=row().next.id){
    const {scene,server}=profile();return {action:'pickup',owner:account,scene,server,id,confirmed:true};
  }
  const take=b=>store.stationCoinAction(account,b,ctx);
  const honor=(key=site)=>station().honorPickups.find(r=>r.site===key);
  const grab=b=>store.stationHonorAction(account,b,ctx);
  return {account,ctx,profile,station,act,issue,row,pickup,take,honor,grab};
}

function world(t){
  let clock=Date.UTC(2026,11,25,4),serial=7231000,paused=false;
  const actors=new Map(),notices=[],now=()=>clock,tick=ms=>clock+=ms;
  const store=createStore({filename:':memory:',now,accountNumber:()=>String(++serial),isDeploymentDraining:()=>paused,
    getLiveActor:(a,c)=>actors.get(a)?.sessionId===c?.sessionId?actors.get(a):null});
  t.after(()=>store.close());
  const api=createApi({store,now,rateLimits:false,onProfile:p=>notices.push(p)});
  function join(name){
    const {account}=store.createUser({name,passwordHash:'scrypt$coin-test'}),ctx=store.createSession(account);
    function go(scene='1',x=630,y=295,server=1){
      store.savePosition(account,{scene,x,y,server,visitOwner:''});
      actors.set(account,{account,scene,server,sessionId:ctx.sessionId,feet:{x:x+25,y:y+65},moving:false});
    }
    go();
    return {...methods(store,account,ctx),go};
  }
  async function call(a,b,status=200,url=coinPath,beforeRead){
    const bytes=Buffer.from(JSON.stringify(b||{}));
    const req=Object.assign(Readable.from((async function*(){beforeRead?.();if(b)yield bytes;})()),{
      url,method:b?'POST':'GET',socket:{remoteAddress:'127.0.0.1'},headers:{host:'local.invalid',origin:'http://local.invalid',
        'content-type':'application/json','content-length':String(bytes.length),cookie:'box_session='+a.ctx.token}});
    let code,data;
    await api(req,{writeHead(n){code=n;},end(s){data=JSON.parse(s);this.writableEnded=true;}});
    assert.equal(code,status,JSON.stringify(data));return data;
  }
  return {a:join('小拾童'),b:join('小星星'),store,actors,now,tick,pause:v=>paused=v,call,notices};
}

const honorPath=path+'/honor';
const honorError=code=>({code:'STATION_HONOR_'+code});
const honorId=id=>id.replace('station-interaction:','station-honor:');

test('拾荣誉 · 只限车站两种原动作，拾币和拾奖章互不串号或共用余额',t=>{
  const {a,now}=world(t),dog='station-dog';
  assert.deepEqual(a.station().honorPickups,[]);
  for(const verb of ['clean','inspect','repair','draw'])a.act(a.issue(verb));
  assert.deepEqual(a.station().honorPickups,[]);
  const q=a.issue(),first=a.act(q),next=a.honor().next;
  assert.deepEqual(next,{id:honorId(first.receipt.id),targetId:site,createdAt:now()});
  assert.equal(a.act(q).replayed,true);
  assert.throws(()=>a.act(),{code:'STATION_COOLDOWN'});
  assert.equal(a.honor().count,1);
  const cmd=a.pickup(next.id),coin=a.pickup(first.receipt.id);
  assert.throws(()=>a.grab(coin),honorError('FORM'));
  assert.throws(()=>a.take(cmd),error('FORM'));
  const old=a.profile(),v=a.grab(cmd),c=old.citizen||{honor:0,xp:0};
  assert.deepEqual(v.receipt,{id:cmd.id,owner:a.account,site,targetId:site,scene:'1',server:1,createdAt:now(),
    claimedAt:now(),amount:1,xp:1,before:c.honor,after:c.honor+1,xpBefore:c.xp,xpAfter:c.xp+1});
  assert.deepEqual(v.profile,{...old,citizen:citizenState({...c,xp:c.xp+1,honor:c.honor+1}),revision:old.revision+1});
  assert.equal(a.honor().count,0);
  assert.equal(a.row().count,5);
  assert.deepEqual(a.honor().latest,v.receipt);
  const paid=a.take(a.pickup());
  assert.deepEqual(paid.profile.citizen,v.profile.citizen);
  assert.equal(paid.profile.coins,old.coins+1);
  a.go('1',765,345);
  for(const verb of ['tease','ask','draw'])a.act(a.issue(verb,dog+'-'+verb));
  assert.equal(a.honor(dog),undefined);
  a.act(a.issue('tickle',dog));
  assert.equal(a.honor(dog).count,1);
  const own=a.grab(a.pickup(a.honor(dog).next.id));
  assert.equal(own.receipt.targetId,dog);
  assert.equal(own.profile.citizen.honor,c.honor+2);
  assert.equal(own.profile.coins,paid.profile.coins);
  assert.deepEqual(a.honor().latest,v.receipt);
});

test('拾荣誉 · 同一枚并发只给一次，认证过期、只读与不同盒号均不能领取',async t=>{
  const {a,b,call,store,notices}=world(t);
  const hit=await call(a,a.issue(),200,path),cmd=a.pickup(hit.station.honorPickups[0].next.id);
  const baseline=a.profile(),seen=notices.length;
  const api=(who,body,status=200)=>call(who,body,status,honorPath);
  assert.equal((await api(a,check(cmd),409)).code,honorError('PENDING').code);
  assert.equal((await api(b,cmd,409)).code,honorError('OWNER').code);
  assert.equal((await api(b,{...cmd,owner:b.account},409)).code,honorError('MISSING').code);
  await api(a,undefined,405);
  await call(a,cmd,400,honorPath+'?xp=5');
  for(const diff of [{xp:3},{amount:2},{confirmed:false},{server:'1'},{id:hit.receipt.id},{action:'check'}])
    assert.equal((await api(a,{...cmd,...diff},400)).code,honorError('FORM').code);
  const gone=await call(a,cmd,401,honorPath,()=>store.deleteSession('box_session='+a.ctx.token));
  assert.equal(gone.code,'AUTH_REQUIRED');
  assert.equal(a.honor().count,1);
  assert.deepEqual(a.profile(),baseline);
  Object.assign(a.ctx,store.createSession(a.account));a.go();
  const r=await Promise.all([api(a,cmd),api(a,cmd)]);
  assert.deepEqual(r.map(v=>v.replayed).sort(),[false,true]);
  assert.deepEqual(r[0].receipt,r[1].receipt);
  assert.equal(a.profile().citizen.honor,(baseline.citizen?.honor??0)+1);
  assert.equal(a.profile().coins,baseline.coins);
  assert.deepEqual((await api(a,check(cmd))).receipt,r[0].receipt);
  assert.equal((await call(a,undefined,200,path)).station.honorPickups[0].count,0);
  assert.equal(notices.length,seen);
});

test('拾荣誉 · 同一物件按原顺序，换站跨日保留，回原处停稳后才领，迟到核单只返旧收据',t=>{
  const {a,b,tick,pause,actors}=world(t);
  a.act();
  const first=a.pickup(a.honor().next.id);
  tick(minute);
  const later=a.pickup(honorId(a.act().receipt.id));
  assert.throws(()=>a.grab(later),honorError('PENDING'));
  assert.throws(()=>a.grab(check(first)),honorError('PENDING'));
  assert.equal(a.honor().count,2);
  for(const invalid of [{server:2},{sessionId:'gone'},{account:b.account},{owner:b.account},{teamId:7}]){
    Object.assign(actors.get(a.account),invalid);
    assert.throws(()=>a.grab(first),honorError('ROOM'));a.go();
  }
  for(const diff of [{moving:true},{feet:{x:720,y:360}}]){
    Object.assign(actors.get(a.account),diff);
    assert.throws(()=>a.grab(first),honorError('DISTANCE'));a.go();
  }
  a.go('1',765,345);
  assert.throws(()=>a.grab(first),honorError('DISTANCE'));
  a.go('4');
  assert.equal(a.station().honorPickups,undefined);
  assert.throws(()=>a.grab(a.pickup(first.id)),honorError('PLACE'));
  tick(day);a.go('1',694,295,17);
  assert.equal(a.honor().next.id,first.id);
  assert.throws(()=>a.grab(first),honorError('ROOM'));
  pause(true);
  assert.throws(()=>a.grab(a.pickup(first.id)),honorError('PAUSE'));
  pause(false);
  const firstPaid=a.grab(a.pickup(first.id));
  assert.equal(firstPaid.receipt.server,17);
  assert.equal(firstPaid.receipt.claimedAt-firstPaid.receipt.createdAt,day+minute);
  assert.equal(a.honor().next.id,later.id);
  assert.equal(a.grab(first).replayed,true);assert.equal(a.honor().count,1);
  const secondPaid=a.grab(a.pickup(later.id));
  assert.equal(secondPaid.receipt.before,firstPaid.receipt.after);
  assert.deepEqual(a.honor().latest,secondPaid.receipt);
  assert.equal(a.station().dailyUsed,0);
  a.go('square',253,229,7);pause(true);
  const saved=a.profile(),receipt=a.grab(check(first));
  assert.deepEqual(receipt.receipt,firstPaid.receipt);
  assert.deepEqual(receipt.profile,saved);assert.deepEqual(a.profile(),saved);
});

test('拾荣誉 · 三球满后材料双份仍只留一枚，取材用完二十次仍可拾，不进第五季',t=>{
  const {a,tick,store}=world(t);
  const sports=()=>store.getSports(a.account,a.ctx).sports;
  store.sportsAction(a.account,{action:'join',answers:[3,2,1],ticket:sports().ticket,requestId:randomUUID()},a.ctx);
  const points=()=>sports().wings.now.matches.map(m=>m.me.points);
  const initial=points(),before=a.profile();
  for(let i=0;i<5;i++){
    for(const verb of ['search','clean','inspect'])a.act(a.issue(verb));
    tick(minute);
  }
  store.professionAction(a.account,{action:'boost',owner:a.account,dayStart:a.station().activity.dayStart,
    requestId:randomUUID(),confirmed:true});
  const dog='station-dog';
  a.go('1',765,345);
  for(let i=0;i<5;i++){
    const req=a.issue('tickle',dog),fresh=a.act(req);
    assert.equal(fresh.receipt.activity.doubled,true);
    assert.equal(a.act(req).replayed,true);
    tick(minute);
  }
  assert.throws(()=>a.act(a.issue('tickle',dog)),{code:'STATION_DAILY_LIMIT'});
  assert.equal(a.profile().inventory.items.length,before.inventory.items.length+25);
  assert.equal(a.honor().count,5);
  const v=a.station(),profile=a.profile();
  for(let n=5;n>0;n--){
    assert.equal(a.honor(dog).count,n);
    const cmd=a.pickup(a.honor(dog).next.id);
    assert.equal(a.grab(cmd).replayed,false);
    assert.equal(a.grab(cmd).replayed,true);
  }
  assert.equal(a.profile().citizen.honor,(profile.citizen?.honor??0)+5);
  assert.equal(a.profile().citizen.xp,(profile.citizen?.xp??0)+5);
  assert.equal(a.profile().coins,profile.coins);
  assert.equal(a.honor(dog).count,0);
  assert.equal(a.honor().count,5);
  assert.deepEqual(a.station().pickups,v.pickups);
  assert.deepEqual(a.station().activity,v.activity);
  assert.deepEqual(points(),initial);
});

test('拾荣誉 · 旧材料与已录入的待拾盒币不补奖章，重开保留新单并能核对升级',t=>{
  const x=memory(t),old=x.open(true),req=old.issue(),issued=old.act(req);
  const live=x.open(),r=issued.receipt;
  x.run('INSERT INTO station_coin_drops(id,account,scene,site,target_id,created_at) VALUES(?,?,?,?,?,?)',
    r.id,live.account,'1',site,site,r.createdAt);
  const a=x.open();
  assert.equal(a.act(req).replayed,true);
  assert.equal(a.row().count,1);
  assert.deepEqual(a.station().honorPickups,[]);
  assert.throws(()=>a.grab(a.pickup(honorId(r.id))),honorError('MISSING'));
  const paid=a.take(a.pickup());
  x.tick(minute);x.patch({citizen:{xp:CITIZEN_LEVEL_XP[1]-1,honor:12,love:9,happiness:8,redFlowers:3}});
  a.act();
  const cmd=a.pickup(a.honor().next.id),got=x.open().grab(cmd);
  assert.equal(got.profile.citizen.level,2);
  assert.deepEqual(got.profile.citizen,citizenState({honor:13,xp:CITIZEN_LEVEL_XP[1],love:9,happiness:8,redFlowers:3}));
  const b=x.open();
  assert.deepEqual(b.grab(check(cmd)).receipt,got.receipt);
  assert.equal(b.grab(cmd).replayed,true);
  assert.equal(b.honor().count,0);assert.deepEqual(b.row().latest,paid.receipt);
});

test('拾荣誉 · 荣誉或经验已满时整枚保留，满背包满钱包可领，存档失败两项同时回滚',t=>{
  const x=memory(t),a=x.open();a.act();
  const cmd=a.pickup(a.honor().next.id);
  for(const citizen of [{honor:maxBalance,xp:0},{xp:maxBalance,honor:0}]){
    x.patch({citizen});const before=a.profile();
    assert.throws(()=>a.grab(cmd),honorError('FULL'));
    assert.equal(a.honor().count,1);assert.deepEqual(a.profile(),before);
  }
  const inventory=a.profile().inventory;
  inventory.items=Array(10000).fill(['旧物','test-item',3]);
  x.patch({inventory,coins:maxBalance,citizen:{xp:maxBalance-1,honor:maxBalance-1}});
  const before=a.profile();
  x.breakSave(true);assert.throws(()=>a.grab(cmd),/rollback fixture/);x.breakSave(false);
  assert.deepEqual(a.profile(),before);assert.equal(a.honor().count,1);
  assert.throws(()=>a.grab(check(cmd)),honorError('PENDING'));
  const award=a.grab(cmd);
  assert.equal(award.profile.citizen.xp,maxBalance);
  assert.equal(award.profile.citizen.honor,maxBalance);
  assert.equal(award.profile.coins,maxBalance);
  assert.equal(award.profile.inventory.items.length,10000);
  assert.equal(a.grab(cmd).replayed,true);assert.equal(a.honor().count,0);
});

test('拾荣誉 · 1018 翻找与挠痒痒各自推进一次，手动拾取、旧单与任务本身的 1100 荣誉分开',t=>{
  const x=memory(t),a=x.open();x.task(true);
  assert.equal(x.mission('accept').missions.active.stepIndex,0);
  assert.equal(x.mission('dialogue',{step:1,dialogueIndex:0}).missions.active.stepIndex,1);
  const q=a.issue(),before=a.profile();
  x.breakSave(true);
  assert.throws(()=>a.act(q),/rollback fixture/);
  assert.deepEqual(a.station().honorPickups,[]);assert.deepEqual(a.station().pickups,[]);
  assert.equal(x.step(),1);x.breakSave(false);
  assert.equal(a.act(q).changed,true);assert.equal(x.step(),2);
  const cmd=a.pickup(a.honor().next.id);
  a.grab(cmd);a.take(a.pickup());
  assert.equal(a.act(q).changed,false);assert.equal(x.step(),2);
  x.patch({x:765,y:345});
  const dog='station-dog',req=a.issue('tickle',dog);
  assert.equal(a.act(req).changed,true);assert.equal(x.step(),3);
  a.grab(a.pickup(a.honor(dog).next.id));
  assert.equal(x.step(),3);assert.equal(a.profile().citizen.honor,before.citizen.honor+2);
  const award=x.mission('claim');
  assert.equal(award.reward.honor,1100);assert.equal(award.reward.coins,120);
  assert.equal(award.profile.citizen.honor,before.citizen.honor+1102);
  assert.equal(award.profile.citizen.xp,before.citizen.xp+1102);
  assert.equal(award.profile.coins,before.coins+121);
  assert.throws(()=>x.mission('claim'),{code:'MISSION_ALREADY_CLAIMED'});
  assert.equal(a.grab(cmd).replayed,true);assert.equal(a.act(req).replayed,true);
  assert.deepEqual(a.profile(),award.profile);
  assert.equal(a.station().dailyUsed,2);
});

test('拾盒币 · 同物件不同动作按原单排队，重放取材、走动和再次核对不多领',t=>{
  const {a,now}=world(t),before=a.profile(),q=a.issue();
  assert.deepEqual(a.station().pickups,[]);
  const first=a.act(q),second=a.act(a.issue('inspect'));
  assert.equal(first.profile.coins,before.coins);
  assert.equal(second.profile.coins,before.coins);
  assert.deepEqual(a.row(),{site,count:2,next:{id:first.receipt.id,targetId:site,createdAt:now()},latest:null});
  const b=a.pickup(),later=a.pickup(second.receipt.id);
  assert.throws(()=>a.take(later),error('PENDING'));
  assert.throws(()=>a.take(check(b)),error('PENDING'));
  assert.equal(a.act(q).replayed,true);
  const old=a.profile(),credit=a.take(b);
  assert.equal(credit.replayed,false);
  assert.deepEqual(credit.receipt,{id:first.receipt.id,site,owner:a.account,targetId:site,scene:'1',server:1,
    createdAt:now(),claimedAt:now(),amount:1,before:old.coins,after:old.coins+1});
  assert.deepEqual(credit.profile,{...old,coins:old.coins+1,revision:old.revision+1});
  assert.equal(a.row().next.id,later.id);
  a.go('1',765,345);
  assert.equal(a.take(b).replayed,true);
  assert.throws(()=>a.take(later),error('DISTANCE'));
  a.go();a.take(later);
  a.act(q);
  assert.equal(a.row().count,0);
  assert.equal(a.row().next,null);
  assert.equal(a.row().latest.id,later.id);
  const saved=a.profile();
  assert.equal(saved.coins,old.coins+2);
  assert.deepEqual(a.take(check(b)).receipt,credit.receipt);
  assert.deepEqual(a.profile(),saved);
  assert.equal(a.station().dailyUsed,2);
});

test('拾盒币 · 自己的请求、掉线查单与并发结算，其他账户和额外字段不能代领',async t=>{
  const {a,b,call,notices,store}=world(t);
  const hit=await call(a,a.issue(),200,path),cmd=a.pickup();
  assert.equal(hit.station.pickups[0].next.id,hit.receipt.id);
  assert.equal((await call(a,check(cmd),409)).code,error('PENDING').code);
  for(const bad of [{amount:2},{id:'foo'},{requestId:randomUUID()},{confirmed:false},{server:'1'},{action:'skip'}]){
    assert.equal((await call(a,{...cmd,...bad},400)).code,error('FORM').code);
  }
  await call(a,cmd,400,coinPath+'?amount=2');
  await call(a,undefined,405);
  assert.equal((await call(b,cmd,409)).code,error('OWNER').code);
  assert.equal((await call(b,{...cmd,owner:b.account},409)).code,error('MISSING').code);
  assert.deepEqual(b.station().pickups,[]);
  const baseline=a.profile(),count=notices.length;
  const responses=await Promise.all([call(a,cmd),call(a,cmd)]);
  assert.deepEqual(responses.map(v=>v.replayed).sort(),[false,true]);
  assert.deepEqual(responses[0].receipt,responses[1].receipt);
  assert.equal((await call(a,check(cmd))).replayed,true);
  assert.equal((await call(a,undefined,200,path)).station.pickups[0].latest.id,cmd.id);
  assert.equal(a.profile().coins,baseline.coins+1);
  assert.equal(notices.length,count);
  a.act(a.issue('clean'));
  const pending=a.pickup();
  const gone=await call(a,pending,401,coinPath,()=>store.deleteSession('box_session='+a.ctx.token));
  assert.equal(gone.code,'AUTH_REQUIRED');
  assert.equal(a.row().next.id,pending.id);
  Object.assign(a.ctx,store.createSession(a.account));a.go();
  assert.equal((await call(a,pending)).receipt.after,baseline.coins+2);
});

test('拾盒币 · 实时位置、落脚半径、原场景和站台均须匹配，跨日可回来领',t=>{
  const {a,b,tick,actors,pause}=world(t);
  a.act();
  const q=a.pickup();
  for(const diff of [{scene:'4'},{server:2},{sessionId:'gone'},{account:b.account},{owner:b.account},{teamId:5}]){
    Object.assign(actors.get(a.account),diff);
    assert.throws(()=>a.take(q),error('ROOM'));
    a.go();
  }
  for(const diff of [{feet:{x:720,y:360}},{moving:true}]){
    Object.assign(actors.get(a.account),diff);
    assert.throws(()=>a.take(q),error('DISTANCE'));
    a.go();
  }
  a.go('1',695,295);
  assert.throws(()=>a.take(q),error('DISTANCE'));
  a.go('4');
  assert.deepEqual(a.station().pickups,[]);
  assert.throws(()=>a.take(a.pickup(q.id)),error('PLACE'));
  tick(day);
  a.go('1',694,295,17);
  assert.throws(()=>a.take(q),error('ROOM'));
  const fresh=a.pickup();
  assert.equal(fresh.id,q.id);
  pause(true);
  assert.throws(()=>a.take(fresh),error('PAUSE'));
  pause(false);
  const claimed=a.take(fresh);
  assert.equal(claimed.receipt.server,17);
  assert.equal(claimed.receipt.claimedAt-claimed.receipt.createdAt,day);
  assert.equal(a.station().dailyUsed,0);
  a.go('square',253,229,7);pause(true);
  assert.deepEqual(a.take(check(q)).receipt,claimed.receipt);
  assert.equal(a.take(q).replayed,true);
  assert.equal(a.profile().coins,3001);
});

test('拾盒币 · 湿地漂流瓶合并四种动作，树屋与野花独立且同名材料不串领',t=>{
  const {a}=world(t);
  a.go('7',812,365);
  for(const key of ['study','bless','pray','ask'])a.act(a.issue(key,'wetland-'+key));
  assert.equal(a.row('wetland-bottle').count,4);
  const bottle=a.pickup(a.row('wetland-bottle').next.id);
  a.go('7',608,275);
  const tree=a.act(a.issue('trim','wetland-canopy-trim'));
  assert.throws(()=>a.take(bottle),error('DISTANCE'));
  a.go('7',745,425);
  const flower=a.act(a.issue('trim','wetland-flower-trim'));
  assert.equal(a.station().pickups.length,3);
  assert.equal(tree.receipt.material.id,flower.receipt.material.id);
  assert.throws(()=>a.take(a.pickup(tree.receipt.id)),error('DISTANCE'));
  assert.equal(a.take(a.pickup(flower.receipt.id)).receipt.site,'wetland-flower');
  assert.equal(a.row('wetland-canopy').count,1);
  assert.equal(a.row('wetland-bottle').count,4);
});

test('拾盒币 · 德智体满球后的五次材料双份仍各一币，原每日二十次用完仍能逐枚捡',t=>{
  const {a,tick,store}=world(t);
  const sports=()=>store.getSports(a.account,a.ctx).sports;
  store.sportsAction(a.account,{action:'join',answers:[3,2,1],ticket:sports().ticket,requestId:randomUUID()},a.ctx);
  const wings=()=>sports().wings.now.matches.map(m=>m.me.points);
  const before=wings(),initial=a.profile();
  for(let i=0;i<5;i++){
    for(const verb of ['search','clean','inspect'])a.act(a.issue(verb));
    tick(minute);
  }
  store.professionAction(a.account,{action:'boost',owner:a.account,dayStart:a.station().activity.dayStart,
    requestId:randomUUID(),confirmed:true});
  for(let i=0;i<5;i++){
    const q=a.issue();
    const hit=a.act(q);
    assert.ok(hit.receipt.activity.doubled);
    assert.equal(a.act(q).replayed,true);
    tick(minute);
  }
  assert.throws(()=>a.act(),{code:'STATION_DAILY_LIMIT'});
  const v=a.station(),wallet=a.profile();
  assert.equal(a.row().count,20);
  assert.equal(wallet.coins,initial.coins);
  assert.equal(wallet.inventory.items.length,initial.inventory.items.length+25);
  for(let n=20;n>0;n--){
    const cmd=a.pickup(),paid=a.take(cmd);
    assert.equal(paid.receipt.amount,1);
    assert.equal(paid.station.pickups[0].count,n-1);
    assert.equal(a.take(cmd).replayed,true);
  }
  assert.deepEqual(a.station().activity,v.activity);
  assert.equal(a.station().dailyUsed,20);
  assert.deepEqual(a.profile(),{...wallet,coins:wallet.coins+20,revision:wallet.revision+20});
  assert.deepEqual(wings(),before);
});

test('拾盒币 · 银行存款与利息不变，钱包变化令旧取息报价失效',t=>{
  const {a,store,tick}=world(t);
  store.bank(a.account,'deposit',1000);
  a.act();
  tick(day);
  a.go('bank');
  const read=()=>store.getBankInterest(a.account,a.ctx).interest;
  const v=read(),q={action:'claim',owner:a.account,scene:'bank',server:1,version:v.version,ticket:v.ticket,
    requestId:randomUUID(),amount:v.claimable,confirmed:true};
  a.go();a.take(a.pickup());
  a.go('bank');
  assert.throws(()=>store.bankInterestAction(a.account,q,a.ctx),{code:'BANK_INTEREST_STALE'});
  const after=read();
  assert.deepEqual([after.coins,after.balance,after.whole,after.remainder],[2001,1000,1,0]);
});

function memory(t){
  const db=new DatabaseSync(':memory:');t.after(()=>db.close());
  const account='7239999',sessionId='memory-test',ctx={sessionId};
  let time=Date.UTC(2026,11,25,1),fail=false;
  const now=()=>time,tick=ms=>time+=ms;
  const run=(sql,...args)=>db.prepare(sql).run(...args),one=(sql,...args)=>db.prepare(sql).get(...args);
  db.exec('PRAGMA foreign_keys=ON; CREATE TABLE users(account TEXT PRIMARY KEY,profile TEXT NOT NULL) STRICT');
  run('INSERT INTO users VALUES(?,?)',account,JSON.stringify({...defaultProfile(account,'小行长'),scene:'1',x:630,y:295,
    citizen:{xp:CITIZEN_LEVEL_XP[10],honor:0}}));
  const getProfile=()=>JSON.parse(one('SELECT profile FROM users WHERE account=?',account).profile);
  function patch(fields){run('UPDATE users SET profile=? WHERE account=?',JSON.stringify({...getProfile(),...fields}),account);}
  function persist(p){patch({...p,revision:p.revision+1});p.revision++;if(fail)throw Error('rollback fixture');}
  function transaction(fn){
    db.exec('BEGIN IMMEDIATE');
    try{const r=fn();db.exec('COMMIT');return r;}catch(e){db.exec('ROLLBACK');throw e;}
  }
  const deps={db,one,run,transaction,now,requireProfile:getProfile,persist};
  const {missionHooks,missionAction}=createMissionStore(deps);
  function open(legacy=false){
    const coinOptions=legacy?undefined:{getLiveActor:()=>({scene:'1',server:1,account,sessionId}),maxBalance,isDeploymentDraining:()=>false};
    const s=createStationInteractionStore({...deps,missionHooks,coinOptions});
    return methods({...s,getProfile},account,ctx);
  }
  function task(prerequisites=false){
    const row=MISSIONS.find(m=>m.id==='1018');
    run('INSERT INTO mission_progress VALUES(?,?,?) ON CONFLICT(account) DO UPDATE SET data=excluded.data',
      account,JSON.stringify({version:1,activeId:prerequisites?null:'1018',step:prerequisites?0:1,dialogueIndex:0,acceptedAt:prerequisites?null:now(),points:{},readyAt:null,
        claimed:MISSIONS.slice(0,MISSIONS.indexOf(row)).map(m=>m.id),tutorial:{moved:false,changedScene:false,acknowledged:false}}),now());
  }
  return {patch,open,one,run,tick,task,breakSave:v=>fail=v,
    mission:(action,details={})=>missionAction(account,{action,missionId:'1018',...details}),
    step:()=>one("SELECT json_extract(data,'$.step') AS step FROM mission_progress").step};
}

test('拾盒币 · 老材料回执重开不变币，新币在重开后可核单；满钱包保留，满背包也能捡',t=>{
  const x=memory(t),legacy=x.open(true),old=legacy.issue(),result=legacy.act(old);
  const a=x.open();
  assert.deepEqual(a.act(old).receipt,result.receipt);
  assert.deepEqual(a.station().pickups,[]);
  assert.throws(()=>a.take(a.pickup(result.receipt.id)),error('MISSING'));
  x.tick(minute);
  x.patch({coins:maxBalance});
  a.act();
  const q=a.pickup();
  assert.throws(()=>a.take(q),error('FULL'));
  assert.equal(a.row().count,1);
  const inventory=a.profile().inventory;
  inventory.items=Array(10000).fill(['旧物','test-item',3]);
  x.patch({coins:maxBalance-1,inventory});
  const claimed=x.open().take(q);
  assert.equal(claimed.profile.coins,maxBalance);
  assert.equal(claimed.profile.inventory.items.length,10000);
  const b=x.open();
  assert.deepEqual(b.take(check(q)).receipt,claimed.receipt);
  assert.equal(b.take(q).replayed,true);
  assert.equal(b.row().count,0);
});

test('拾盒币 · 原任务 1018 只认取材，首次落币与拾取各自原子回滚',t=>{
  const x=memory(t),a=x.open(),q=a.issue(),before=a.profile();
  x.task();x.breakSave(true);
  assert.throws(()=>a.act(q),/rollback fixture/);
  assert.equal(x.one('SELECT COUNT(*) AS n FROM station_coin_drops').n,0);
  assert.equal(a.station().dailyUsed,0);
  assert.equal(x.step(),1);
  assert.deepEqual(a.profile(),before);
  x.breakSave(false);
  const issued=a.act(q);
  assert.ok(issued.changed);
  assert.equal(x.step(),2);
  const cmd=a.pickup();
  x.breakSave(true);
  assert.throws(()=>a.take(cmd),/rollback fixture/);
  assert.deepEqual(a.profile(),issued.profile);
  assert.equal(a.row().count,1);
  assert.throws(()=>a.take(check(cmd)),error('PENDING'));
  x.breakSave(false);
  a.take(cmd);a.take(cmd);a.act(q);
  assert.equal(a.profile().coins,before.coins+1);
  assert.equal(a.station().dailyUsed,1);
  assert.equal(x.step(),2);
  assert.equal(x.one('SELECT COUNT(*) AS n FROM station_coin_drops').n,1);
});
