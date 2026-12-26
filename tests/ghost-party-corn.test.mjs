import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';
import counter from './helpers/scene-counter.cjs';
import {createStore} from '../server/store.mjs';

const day=86400000,start=Date.parse('2012-10-18T00:00:00+08:00');
const corn='22000010',potato='22000003';
function setup(t,at=start,opts={}){
  const x=sceneActivity(t,opts),a=x.player('食材篮','4');
  x.tick(at-x.now());
  const read=()=>x.store.getGhostParty(a.account,a.context);
  const input=(action='corn',id=corn)=>({action,id,ticket:read().party.ticket,requestId:randomUUID(),...(action==='corn'?{confirmed:true}:{})});
  const submit=(body=input())=>x.store.ghostPartyAction(a.account,body,a.context);
  const farm=()=>JSON.parse(x.db.prepare('SELECT data FROM farms WHERE account=?').get(a.account)?.data??'null');
  return {...x,a,read,input,submit,farm};
}
test('派对玉米 · 两处只发一份，跨站、跨日、重开均可核对原单，按十月十八日换年',t=>{
  const {a,read,input,submit,farm,tick,now,filename,actors,db}=setup(t,start-1);
  const old=input();assert.equal(read().party.corn.annual,false);
  tick(1);assert.throws(()=>submit(old),{code:'GHOST_PARTY_STALE'});
  const room=input();a.visit('nongshe');assert.throws(()=>submit(room),{code:'GHOST_PARTY_STALE'});
  const station=input();a.visit('nongshe',2);assert.throws(()=>submit(station),{code:'GHOST_PARTY_STALE'});
  const req=input(),r=submit(req);
  assert.equal(r.replayed,false);assert.equal(r.receipt.quantity,10);assert.equal(r.receipt.days,1);
  assert.equal(r.party.corn.annual,true);assert.equal(r.party.corn.today,true);
  assert.equal(r.party.days+r.party.tickets+r.party.pendingCandy,0);
  assert.equal(r.party.today,false);assert.equal(farm().seeds[corn],10);
  a.visit('4',1);assert.throws(()=>submit(),{code:'GHOST_PARTY_SEEDS_TODAY'});
  const previous=input();tick(day);assert.throws(()=>submit(previous),{code:'GHOST_PARTY_STALE'});
  for(let i=2;i<=14;i++){
    const next=submit();assert.equal(next.party.corn.annual,true);assert.equal(next.party.corn.days,i);
    assert.equal(next.party.corn.canClaim,false);tick(day);
  }
  assert.equal(read().party.corn.annual,false);assert.equal(farm().seeds[corn],140);
  assert.throws(()=>submit(),{code:'GHOST_PARTY_SEEDS_DONE'});
  tick(351*day);assert.equal(read().party.corn.days,0);assert.equal(read().party.corn.annual,true);
  assert.equal(submit().party.corn.days,1);assert.equal(farm().seeds[corn],150);
  const next=createStore({filename,now,getLiveActor:id=>actors.get(id)});
  try{
    const again=next.ghostPartyAction(a.account,req,a.context);
    assert.equal(again.replayed,true);assert.deepEqual(again.receipt,r.receipt);assert.equal(again.party.corn.days,1);
    assert.equal(farm().seeds[corn],150);assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[]);
  }finally{next.close();}
});

test('派对玉米 · 从新农场升级，种三盆交三天，种子和收成分别扣，灯、糖果、券不互扣',t=>{
  const {a,store,read,input,submit,tick,farm}=setup(t);
  const action=(action,params)=>store.farmAction(a.account,{action,...params},a.context);
  const sow=(seedId,plot)=>action('sow',{seedId,plot});
  const harvest=plot=>action('harvest',{plot});
  const first=submit();assert.equal(first.party.recipes.at(-1).stock,0);
  assert.throws(()=>submit(input('give')),{code:'GHOST_PARTY_SHORT'});
  a.visit('farm');assert.throws(()=>sow(corn,0),{code:'CROP_LEVEL_REQUIRED'});
  assert.equal(farm().seeds[corn],10);
  const berry='22000002';
  action('buy',{seedId:berry,quantity:4});
  for(let plot=0;plot<4;plot++)sow(berry,plot);
  tick(540010);
  for(let plot=0;plot<4;plot++)harvest(plot);
  assert.equal(store.getFarm(a.account).farm.level,2);
  assert.throws(()=>action('buy',{seedId:corn,quantity:1}),{code:'CROP_LEVEL_REQUIRED'});
  for(const plot of [0,1,2])sow(corn,plot);
  tick(1800010);
  for(const plot of [0,1,2])assert.equal(harvest(plot).harvest.quantity,2);
  assert.equal(farm().seeds[corn],7);assert.equal(farm().produce[corn],6);
  for(let n=1;n<=3;n++){
    a.visit(n===2?'4':'nongshe',n);const req=input('give'),r=submit(req);
    assert.equal(r.party.days,n);assert.equal(r.party.tickets,n);assert.equal(r.party.pendingCandy,n);
    assert.equal(r.receipt.count,2);assert.equal(r.receipt.name,'玉米');assert.equal(submit(req).replayed,true);
    assert.equal(farm().seeds[corn],7);assert.equal(farm().produce[corn]??0,6-2*n);
    assert.throws(()=>submit(input('give',potato)),{code:'GHOST_PARTY_TODAY'});
    tick(2*day);
  }
  const award=submit(input('hat','10267'));assert.equal(award.party.hasHat,true);assert.equal(award.party.tickets,3);
  assert.equal(submit(input('candy','16023')).party.pendingCandy,2);
  assert.equal(read().party.corn.days,1);assert.equal(submit().party.corn.days,2);assert.equal(farm().seeds[corn],17);
});

test('派对玉米 · 过期补领每天限一份，仓满与收据失败整单回退，保留领取机会',t=>{
  const {a,store,farm,read,submit,input,tick,db}=setup(t,start+13*day);
  const req=input();
  db.exec("CREATE TRIGGER reject_corn BEFORE INSERT ON ghost_party_receipts BEGIN SELECT RAISE(ABORT,'rollback corn'); END");
  const before=farm();assert.throws(()=>submit(req),/rollback corn/);assert.deepEqual(farm(),before);
  db.exec('DROP TRIGGER reject_corn');
  store.getFarm(a.account);
  const replace=n=>db.prepare("UPDATE farms SET data=json_set(data,'$.seeds',json(?)) WHERE account=?").run(JSON.stringify({[potato]:7,[corn]:n}),a.account);
  replace(9990);const full=farm();assert.throws(()=>submit(req),{code:'SEED_CAPACITY'});
  assert.deepEqual(farm(),full);assert.equal(read().party.corn.days,0);
  replace(9989);const original=farm();assert.equal(submit(req).party.corn.today,true);
  assert.deepEqual(farm(),{...original,seeds:{[potato]:7,[corn]:9999}});
  tick(3*day);replace(0);assert.equal(read().party.corn.annual,false);
  assert.equal(submit().party.corn.days,2);assert.throws(()=>submit(),{code:'GHOST_PARTY_SEEDS_TODAY'});
  assert.equal(farm().seeds[corn],10);
});

test('派对玉米 · 只接受本人确认，城东两次并发只入账一次，离场失效',async t=>{
  let paused=false;
  const x=setup(t,start,{isDeploymentDraining:()=>paused}),{a,input,farm}=x;
  const b=x.player('玉米农夫','4'),call=await activityApi(t,x),send=(actor,body)=>call(actor,'ghost-party/action',body);
  const req=input();
  for(const extra of [{id:potato},{confirmed:1},{confirmed:false},{confirmed:undefined},{quantity:99},{day:1},{account:b.account},{action:'give'}])
    assert.equal((await send(a,{...req,...extra})).status,400);
  assert.equal((await send(b,req)).code,'GHOST_PARTY_STALE');paused=true;
  assert.equal((await send(a,req)).code,'GHOST_PARTY_PAUSE');paused=false;
  const pair=[req,input()],results=await Promise.all(pair.map(body=>send(a,body)));
  assert.deepEqual(results.map(r=>r.status).sort(),[200,409]);
  const n=results.findIndex(r=>r.status===200);paused=true;
  assert.ok((await send(a,pair[n])).replayed);paused=false;
  assert.equal((await send(a,{...input('give'),requestId:pair[n].requestId})).code,'GHOST_PARTY_CONFLICT');
  a.visit('farm');assert.equal((await send(a,pair[n])).code,'GHOST_PARTY_ROOM');assert.equal(farm().seeds[corn],10);
});

test('派对玉米 · 取消不发种，断线跨日核对、过期卡片校验和本人农场跳转',async t=>{
  const {a,submit,read,tick}=setup(t),client=()=>counter('ghost-party','4','',{},a.profile());
  const ui=client(),label='免费领 10 颗玉米种子';
  await ui.reply(read());ui.btn(label).click();ui.btn('再想想').click();assert.equal(ui.requests.length,1);
  ui.btn(label).click();ui.btn('确定').click();const body=ui.requests.at(-1).body;
  assert.equal(body.confirmed,true);assert.equal(body.action,'corn');submit(body);
  ui.pending.shift().reject(Error('lost'));await new Promise(done=>setImmediate(done));tick(day);
  ui.btn('核对收据').click();assert.deepEqual(ui.requests.at(-1).body,body);
  await ui.reply(submit(body));assert.match(ui.byId('hint').textContent,/原收据/);
  assert.equal(ui.adopted.length,0);assert.equal(ui.btn(label).disabled,false);
  ui.btn('去农场种玉米').click();const m=ui.messages.at(-1);
  assert.equal(m.rule,'ghostParty');assert.equal(m.destination,'farm');assert.equal(m.target.account,a.account);
  for(const change of [c=>c.quantity++,c=>c.id=potato,c=>c.day--,c=>c.days=15,c=>c.first--,c=>c.canClaim=false,c=>c.annual=false]){
    const demo=client(),value=read();change(value.party.corn);await demo.reply(value);
    assert.equal(demo.btn('去农场种玉米'),undefined);assert.ok(demo.btn('刷新'));
  }
});
