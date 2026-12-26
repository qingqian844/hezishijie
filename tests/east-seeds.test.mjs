import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';
import counter from './helpers/scene-counter.cjs';
import {createStore} from '../server/store.mjs';

const day=86400000,start=Date.parse('2012-10-11T00:00:00+08:00');
const ids=['22000033','22000034','22000035','22000036','22000037'];
const oneEach=Object.fromEntries(ids.map(id=>[id,1]));
function setup(t,time=start,options={}){
  const g=sceneActivity(t,options),{db,store,tick,now,player}=g;
  tick(time-now());
  const a=player('秋天小麦','4'),b=player('秋天南瓜','4');
  const read=(p=a)=>store.getEastSeeds(p.account,p.context);
  const input=(p=a)=>{
    const {day,ticket}=read(p).seeds;
    return {action:'claim',confirmed:true,day,ticket,requestId:randomUUID()};
  };
  const send=(body=input(),p=a)=>store.eastSeedsAction(p.account,body,p.context);
  const farm=(p=a)=>JSON.parse(db.prepare('SELECT data FROM farms WHERE account=?').get(p.account)?.data||'null');
  const pulse=(p=a,connected=true)=>store.recordOnlinePresence(p.account,connected);
  const online=(ms,p=a)=>{
    pulse(p);
    while(ms>0){const v=Math.min(10000,ms);tick(v);pulse(p);ms-=v;}
  };
  return {...g,a,b,read,input,send,farm,online,pulse};
}

test('城东萌萌种子 · 真实在线按天合计，离线和缺报不补，满十分钟才有一包',t=>{
  const {a,b,read,store,online,pulse,send,farm,tick,input}=setup(t);
  const initial=a.profile(),req=input();assert.equal(farm(),null);
  assert.equal(read().seeds.annual,true);assert.equal(read().seeds.onlineMs,0);assert.equal(read().seeds.localContents,true);
  assert.deepEqual(read().seeds.items.map(s=>s.name),['果冻布丁','月半弯','萌萌猫','蓬蓬莲','兔耳草']);
  assert.deepEqual(read().seeds.items.map(s=>s.level),[7,7,7,8,8]);
  a.visit('1');online(210000);assert.throws(()=>send(req),{code:'EAST_SEEDS_ROOM'});
  pulse(a,false);tick(800000);a.visit('4');
  assert.equal(read().seeds.onlineMs,210000);
  pulse();tick(20001);assert.equal(pulse().addedMs,0);
  online(389999);
  assert.equal(read().seeds.canClaim,false);assert.equal(read().seeds.onlineMs,599999);
  assert.throws(()=>send(req),{code:'EAST_SEEDS_TIME'});assert.equal(farm(),null);
  tick(1);assert.equal(read().seeds.canClaim,false);pulse();
  assert.equal(read().seeds.canClaim,true);assert.equal(read(b).seeds.onlineMs,0);
  const result=send(req);assert.equal(result.seeds.canClaim,false);assert.equal(result.receipt.onlineMs,600000);
  assert.deepEqual(farm().seeds,oneEach);assert.equal(farm(b),null);assert.equal(farm().xp,0);
  assert.equal(a.profile().coins,initial.coins);assert.deepEqual(a.profile().inventory,initial.inventory);
  assert.throws(()=>send(),{code:'EAST_SEEDS_TAKEN'});
  const first=store.getOnlineGifts(a.account).onlineGifts.tiers[0];
  assert.ok(first.canClaim);
  store.claimOnlineGift(a.account,{tierId:first.id,day:req.day,requestId:randomUUID()});
  assert.equal(a.profile().coins,initial.coins+200);assert.deepEqual(farm().seeds,oneEach);
  assert.equal(read().seeds.claimed.id,result.receipt.id);
});

test('萌萌种子 · 北京时间零点换日，跨期或换站需重看，重开能查原单',t=>{
  const {a,read,now,tick,input,online,pulse,send,db,farm,actors,filename}=setup(t,start+7*day-600100);
  online(600000);assert.equal(read().seeds.annual,true);
  const old=input();assert.equal(old.day,'2012-10-17');
  tick(200);pulse();assert.equal(read().seeds.onlineMs,100);assert.equal(read().seeds.annual,false);
  assert.equal(read().seeds.canClaim,false);assert.throws(()=>send(old),{code:'EAST_SEEDS_STALE'});
  online(599900);const moved=input();a.visit('4',20);
  assert.throws(()=>send(moved),{code:'EAST_SEEDS_STALE'});
  const req=input(),result=send(req);assert.equal(result.replayed,false);tick(day);a.visit('4',1);
  assert.throws(()=>send({...req,day:old.day}),{code:'EAST_SEEDS_CONFLICT'});
  const next=createStore({filename,now,getLiveActor:id=>actors.get(id)});
  try{
    const again=next.eastSeedsAction(a.account,req,a.context);
    assert.equal(again.replayed,true);assert.deepEqual(again.receipt,result.receipt);
    assert.equal(again.seeds.onlineMs,0);assert.deepEqual(farm().seeds,oneEach);
    assert.equal(db.prepare('SELECT count(*) AS n FROM east_seed_packs').get().n,1);
    assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[]);
  }finally{next.close();}
});

test('萌萌种子 · 第五种放不下或收据写入失败，全包退回并保留资格',t=>{
  const {a,db,store,read,input,send,online,now,farm}=setup(t);
  online(600000);const req=input();
  db.exec("CREATE TRIGGER reject_pack BEFORE INSERT ON east_seed_packs BEGIN SELECT RAISE(ABORT,'rollback gift'); END");
  assert.throws(()=>send(req),/rollback gift/);assert.equal(farm(),null);db.exec('DROP TRIGGER reject_pack');
  assert.ok(read().seeds.canClaim);
  store.getFarm(a.account);
  const sample=db.prepare('SELECT data FROM farms WHERE account=?').get(a.account);
  assert.ok(sample);
  const replace=n=>db.prepare("UPDATE farms SET data=json_set(data,'$.seeds',json(?)) WHERE account=?").run(JSON.stringify({'22000033':7,'22000037':n}),a.account);
  replace(9999);const full=farm();assert.throws(()=>send(req),{code:'SEED_CAPACITY'});
  assert.deepEqual(farm(),full);assert.ok(read().seeds.canClaim);
  replace(9998);const original=farm();
  assert.equal(send(req).receipt.at,now());
  assert.deepEqual(farm(),{...original,seeds:{...oneEach,'22000033':8,'22000037':9999}});
});

test('萌萌种子 · 只凭本人在线成绩，在城东确认一次，更新时只核对旧单',async t=>{
  let paused=false;
  const x=setup(t,start+2*day,{isDeploymentDraining:()=>paused}),{a,b,input,online,farm}=x;
  const request=await activityApi(t,x),write=(p,body)=>request(p,'east-seeds/action',body);
  assert.equal((await request(a,'east-seeds?day=2012-10-12')).status,400);
  assert.equal((await request(null,'east-seeds')).status,401);
  assert.equal((await request(a,'east-seeds')).seeds.day,'2012-10-13');
  const req=input();
  for(const extra of [{confirmed:false},{onlineMs:600000},{account:b.account},{items:[]},{action:'start'},{day:12},{ticket:'x'}])
    assert.equal((await write(a,{...req,...extra})).status,400);
  assert.equal((await write(b,req)).code,'EAST_SEEDS_STALE');
  assert.equal((await write(a,req)).code,'EAST_SEEDS_TIME');
  online(600000);paused=true;
  assert.equal((await write(a,req)).code,'EAST_SEEDS_PAUSE');assert.equal(farm(),null);
  paused=false;
  const checks=[req,input()],results=await Promise.all(checks.map(v=>write(a,v)));
  assert.deepEqual(results.map(r=>r.status).sort(),[200,409]);
  paused=true;
  const winner=results.findIndex(v=>v.status===200),again=await write(a,checks[winner]);
  assert.deepEqual(again.receipt,results[winner].receipt);assert.ok(again.replayed);
  assert.deepEqual(farm().seeds,oneEach);assert.equal(farm(b),null);
});

test('萌萌种子 · 等待进度、取消、断线核单和回自己的农场',async t=>{
  const {a,read,online,send,tick}=setup(t),alarms=[];
  const client=()=>counter('east-seeds','4','',{setTimeout:fn=>alarms.push(fn)},a.profile());
  const ui=client();await ui.reply(read());
  assert.equal(ui.requests[0].url,'/api/east-seeds');assert.equal(ui.btn('免费领礼包').disabled,true);
  assert.equal(ui.elements.filter(e=>e.isConnected&&e.tag==='img').length,5);
  online(599999);const first=alarms.shift()();await ui.reply(read());await first;
  assert.equal(ui.btn('免费领礼包').disabled,true);
  assert.equal(ui.elements.find(v=>v.isConnected&&v.tag==='progress').value,599999);
  online(1);const next=alarms.shift()();await ui.reply(read());await next;
  assert.equal(ui.btn('免费领礼包').disabled,false);
  ui.btn('免费领礼包').click();ui.btn('再想想').click();
  assert.ok(ui.requests.every(r=>r.method==='GET'));
  ui.btn('免费领礼包').click();ui.btn('确定').click();
  const body=ui.requests.at(-1).body;send(body);
  ui.pending.shift().reject(Error('lost'));await new Promise(r=>setImmediate(r));tick(day);
  ui.btn('核对收据').click();assert.deepEqual(ui.requests.at(-1).body,body);
  await ui.reply(send(body));assert.match(ui.byId('hint').textContent,/原收据/);
  assert.equal(ui.adopted.length,0);ui.btn('去农场看种子').click();
  const msg=ui.messages.at(-1);
  assert.equal(msg.destination,'farm');assert.equal(msg.rule,'eastSeeds');assert.equal(msg.target.account,a.account);
  for(const change of [s=>s.goal--,s=>s.items.pop(),s=>s.items[0].name='未知种子',s=>s.items[1].quantity++,s=>s.items[2].level=1,
    s=>s.localContents=false,s=>s.annual=false,s=>s.claimed.items.reverse(),s=>s.claimed.onlineMs=599999,s=>s.canClaim=true]){
    const demo=client(),value=read();change(value.seeds);await demo.reply(value);
    assert.ok(!demo.btn('去农场看种子'));assert.ok(demo.btn('刷新'));
  }
});
