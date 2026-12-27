import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {createLifeStore} from '../server/life-store.mjs';
import {defaultProfile} from '../server/store.mjs';
import harness from './farm-progress-harness.cjs';

const day=86400000,first=Date.parse('2012-05-24T00:00:00+08:00'),fri=first+day;
const id='22000023',a='7816101',other='7816102',context={sessionId:'pumpkin-simulation'};
function fixture(t,time=first){
  let paused=false;
  const db=new DatabaseSync(':memory:');
  t.after(()=>db.close());
  db.exec('PRAGMA foreign_keys=ON; CREATE TABLE users(account TEXT PRIMARY KEY,profile TEXT NOT NULL)');
  const one=(sql,...args)=>db.prepare(sql).get(...args);
  const run=(sql,...args)=>db.prepare(sql).run(...args);
  const transaction=fn=>{
    db.exec('BEGIN IMMEDIATE');
    try{const r=fn();db.exec('COMMIT');return r;}
    catch(e){if(db.isTransaction)db.exec('ROLLBACK');throw e;}
  };
  const requireProfile=account=>JSON.parse(one('SELECT profile FROM users WHERE account=?',account).profile);
  const persist=p=>run('UPDATE users SET profile=? WHERE account=?',JSON.stringify(p),p.account);
  const actors=new Map();
  function enter(account=a,owner=account,server=1){
    const p=requireProfile(account);
    Object.assign(p,{server,scene:'farm',visitOwner:owner});
    actors.set(account,{server,scene:'farm',owner,account});
    persist(p);
  }
  for(const code of [a,other]){
    run('INSERT INTO users VALUES(?,?)',code,JSON.stringify(defaultProfile(code,'小园丁')));enter(code);
  }
  const store=createLifeStore({db,one,run,transaction,now:()=>time,requireProfile,persist,isDeploymentDraining:()=>paused,
    getLiveActor:(account,c)=>c?.sessionId===context.sessionId?actors.get(account):null});
  const read=(account=a,owner=account)=>store.getFarm(account,owner);
  const act=(body,account=a,ctx=context)=>store.farmAction(account,body,ctx);
  function order(account=a){
    const {farm:{pumpkinBasket:v},profile:p}=read(account);
    return {action:'pumpkinSeeds',owner:account,server:p.server,day:v.day,seedId:id,quantity:v.quantity,
      offerVersion:v.version,confirmed:true,requestId:randomUUID()};
  }
  return {db,one,run,store,read,act,order,actors,enter,at:n=>time=n,tick:n=>time+=n,pause:b=>paused=b};
}

test('南瓜篮 · 原期按北京日期每日 2 或 4 颗，共 36 颗，预览及换站不增加库存',t=>{
  const g=fixture(t);
  for(let i=0;i<14;i++){
    g.at(first+i*day);
    const n=[2,3,9,10].includes(i)?4:2;
    const {farm:{pumpkinBasket:v}}=g.read();
    assert.equal(v.quantity,n);assert.equal(v.count,i);
    assert.equal(v.nextAt,first+(i+1)*day);assert.equal(v.canClaim,true);
    assert.equal(v.startDay,i===0?null:Math.floor((first+28800000)/day));
    const q=g.order(),r=g.act(q);
    assert.equal(r.pumpkinGift.after,r.pumpkinGift.before+n);
    assert.equal(r.farm.pumpkinBasket.claimed,true);
    assert.equal(g.act(q).receiptId,r.receiptId);
    g.enter(a,a,i%2?1:20);
    assert.throws(()=>g.act(q),{code:'PUMPKIN_STATION'});
    assert.throws(()=>g.act(g.order()),{code:'PUMPKIN_CLAIMED'});
  }
  g.at(first+14*day);
  const f=g.read().farm;
  assert.equal(f.pumpkinBasket.expired,true);
  assert.equal(f.seeds[id],36);assert.equal(f.pumpkinBasket.count,14);
  assert.throws(()=>g.act(g.order()),{code:'PUMPKIN_ENDED'});
  assert.equal(g.one("SELECT count(*) n FROM farm_receipts WHERE action='pumpkinSeeds'").n,14);
  assert.equal(g.read(other).farm.pumpkinBasket.count,0);
});

test('先看不启用，首次成功领取后按连续自然日重温，换日拒绝旧报价，原单可跨期核对',t=>{
  const g=fixture(t),start=Date.parse('2026-12-25T00:00:00+08:00');
  g.read();g.at(start+day-1);
  const q=g.order(),old=g.order(),firstGift=g.act(q);
  assert.equal(q.quantity,2);assert.equal(firstGift.pumpkinGift.startDay,q.day);
  g.tick(1);
  assert.throws(()=>g.act(old),{code:'PUMPKIN_REFRESH'});
  assert.throws(()=>g.act({...q,day:q.day+1,quantity:4}),{code:'PUMPKIN_ORDER'});
  const weekend=g.act(g.order());
  assert.equal(weekend.pumpkinGift.quantity,4);assert.equal(weekend.pumpkinGift.after,6);
  g.at(start+13*day);
  assert.equal(g.act(g.order()).pumpkinGift.number,3);
  g.at(start+14*day);
  assert.throws(()=>g.act(g.order()),{code:'PUMPKIN_ENDED'});
  g.pause(true);
  const replay=g.act(q);
  assert.equal(replay.receiptId,firstGift.receiptId);assert.equal(replay.replayed,true);
  assert.deepEqual(replay.pumpkinGift,firstGift.pumpkinGift);
  assert.equal(replay.farm.seeds[id],8);assert.equal(replay.farm.pumpkinBasket.expired,true);
});

test('访客、房间未同步、站台变化、未确认或修改领取内容均不发种，好友看不到领取记录',t=>{
  const g=fixture(t),q=g.order();
  assert.throws(()=>g.act(q,a,{}),{code:'PUMPKIN_ROOM'});
  g.enter(a,other);
  assert.throws(()=>g.act(q),{code:'PUMPKIN_ROOM'});
  g.enter();g.actors.get(a).owner=other;
  assert.throws(()=>g.act(q),{code:'PUMPKIN_ROOM'});
  g.enter();g.actors.get(a).teamId='1';
  assert.throws(()=>g.act(q),{code:'PUMPKIN_ROOM'});
  g.enter();g.actors.get(a).server=20;
  assert.throws(()=>g.act(q),{code:'PUMPKIN_ROOM'});
  g.enter();
  for(const patch of [{owner:other},{server:20},{confirmed:1},{confirmed:false},{quantity:'2'},
    {quantity:4},{day:q.day+1},{offerVersion:2},{seedId:'seed-e2-pumpkin-multi'},
    {requestId:'1'},{cropId:id},{cost:0},{startDay:q.day},{replayed:true}]){
    assert.throws(()=>g.act({...q,...patch}),e=>[400,409].includes(e.status));
  }
  g.pause(true);assert.throws(()=>g.act(q),{code:'PUMPKIN_PAUSED'});g.pause(false);
  assert.equal(g.read().farm.pumpkinBasket.startDay,null);
  const got=g.act(q);
  const visit=g.read(other,a);
  assert.equal(visit.readOnly,true);assert.ok(!Object.hasOwn(visit.farm,'pumpkinBasket'));
  assert.ok(!JSON.stringify(visit).includes(q.requestId));
  assert.ok(!Object.hasOwn(visit.viewerResources,'pumpkinBasket'));
  assert.equal(got.farm.prince.count,0);
  const p=g.act({action:'princeSeeds',day:got.farm.prince.day});
  assert.equal(p.farm.prince.count,1);assert.equal(p.farm.pumpkinBasket.count,1);
  assert.equal(p.farm.seeds[id],2);
  g.enter(a,other);assert.throws(()=>g.act(q),{code:'PUMPKIN_ROOM'});
});

test('种子满仓或保存失败时整笔回滚，保留低等级限制，达到等级后可用真实仓库播收',t=>{
  const g=fixture(t),q=g.order();
  const stock=n=>g.run("UPDATE farms SET data=json_set(data,'$.seeds.22000023',?) WHERE account=?",n,a);
  stock(9998);
  assert.throws(()=>g.act(q),{code:'SEED_CAPACITY'});assert.equal(g.read().farm.seeds[id],9998);
  stock(0);
  g.db.exec("CREATE TRIGGER block_basket BEFORE UPDATE ON farms BEGIN SELECT RAISE(ABORT,'no_gift'); END");
  assert.throws(()=>g.act(q),/no_gift/);
  g.db.exec('DROP TRIGGER block_basket');
  assert.equal(g.read().farm.pumpkinBasket.count,0);assert.equal(g.read().farm.seeds[id],0);
  const before=g.read(),gift=g.act(q),sow={action:'sow',plot:0,cropId:id};
  assert.deepEqual(gift.profile,before.profile);
  assert.deepEqual(gift.farm.pollen,before.farm.pollen);
  assert.equal(gift.farm.seeds[id],2);assert.equal(gift.farm.seeds['seed-e2-pumpkin-multi'],undefined);
  assert.throws(()=>g.act(sow),{code:'CROP_LEVEL_REQUIRED'});
  g.run("UPDATE farms SET data=json_set(data,'$.xp',517) WHERE account=?",a);
  const plant=g.act(sow);
  assert.equal(plant.farm.seeds[id],1);assert.equal(plant.planting.cropId,id);
  const receipt=g.act(q);assert.equal(receipt.replayed,true);assert.equal(receipt.farm.seeds[id],1);
  g.tick(900000);
  const harvest=g.act({action:'harvest',...plant.planting});
  assert.equal(harvest.farm.produce[id],harvest.harvest.quantity);assert.ok(harvest.harvest.quantity>0);
  assert.equal(harvest.farm.pumpkinBasket.count,1);
  assert.deepEqual(g.db.prepare('PRAGMA foreign_key_check').all(),[]);
});

const {setup,label,settle}=harness;
const source=name=>readFileSync(new URL('../public/legacy/'+name,import.meta.url),'utf8');
async function client(t,time=first){
  const g=fixture(t,time),e=setup(),posts=()=>e.requests.filter(r=>r.options?.method==='POST');
  e.setProfile(g.read().profile);
  const load=()=>vm.runInNewContext(source('local-farm-pumpkin.js'),e.context);
  e.context.BoxSceneLoading={preparePumpkinBasket:async()=>load()};
  e.requests[0].resolve(g.store.lifeCatalog());await settle();
  e.requests[1].resolve(g.read());await settle();
  const click=text=>{const target=label(e,text);assert.ok(target,text);target.click();return target;};
  const open=async()=>{e.get('.farm-pumpkin-entry').click();await settle();};
  const ready=async()=>{await open();click('免费领种子');click('确认领取');return posts().at(-1);};
  return {g,e,posts,click,load,open,ready};
}

test('点篮才加载，取消不发请求，确认后服务端入仓，可从面板定位普通南瓜种子',async t=>{
  const {e,g,open,posts,click}=await client(t);
  assert.ok(!e.context.createPumpkinBasket);
  await open();const dialog=e.get('.farm-pumpkin');
  assert.match(dialog.textContent,/2012 年 5 月 24 日至 6 月 6 日/);
  assert.match(dialog.textContent,/本机重温送普通种子/);
  assert.match(dialog.textContent,/首次领取当天起连续 14 天/);
  assert.match(dialog.textContent,/农场 5 级可播种/);
  click('免费领种子');const cancelled=label(e,'确认领取');click('再想想');cancelled.click();
  assert.equal(posts().length,0);
  click('免费领种子');const yes=click('确认领取');yes.click();
  assert.equal(posts().length,1);assert.equal(e.get('.pumpkin-card').textContent.includes('仓库 0 颗'),true);
  const post=posts()[0],q=post.options.body;
  assert.equal(q.action,'pumpkinSeeds');assert.equal(q.quantity,2);assert.equal(q.confirmed,true);
  post.resolve(g.act(q));await settle();
  assert.equal(e.requests.length,3);
  assert.match(e.get('.pumpkin-card').textContent,/今天已领 2 颗.*仓库 2 颗/);
  assert.equal(label(e,'确认领取'),undefined);
  click('去种子仓库');assert.equal(e.get('#farmModal'),null);
  assert.match(e.get('.farm-drawer').textContent,/南瓜/);
  assert.match(e.get('.farm-seed-picture').style.backgroundImage,/seed-ordinary-pumpkin-v1/);
});

test('临近午夜重新报价，过期确认按钮不写入，周六重审为四颗',async t=>{
  const {e,g,open,posts,click}=await client(t,fri+day-1);
  await open();click('免费领种子');
  const old=label(e,'确认领取');g.tick(1);e.tick(1);old.click();await settle();
  assert.equal(posts().length,0);assert.equal(e.requests.length,3);
  e.requests.at(-1).resolve(g.read());await settle();old.click();
  assert.match(e.get('.pumpkin-card').textContent,/周末双倍.*4 颗/);
  assert.equal(label(e,'确认领取'),undefined);
  click('免费领种子');click('确认领取');const q=posts()[0].options.body;
  assert.equal(q.quantity,4);assert.equal(posts().length,1);
  posts()[0].resolve(g.act(q));await settle();
  assert.match(e.get('.pumpkin-card').textContent,/仓库 4 颗/);
});

test('回执数量不符先重读，跨日按原单核对，未把前一天的确认用于今天',async t=>{
  const {e,g,ready,posts,click}=await client(t,fri+day-1);
  const post=await ready(),q=post.options.body,result=g.act(q);
  post.resolve({...result,pumpkinGift:{...result.pumpkinGift,after:3}});await settle();
  assert.equal(e.requests.at(-1).url,'/api/farm');
  assert.match(e.get('.farm-notice').textContent,/还没核实/);
  g.tick(1);e.requests.at(-1).resolve(g.read());await settle();
  click('按原单重试');const retry=posts().at(-1);assert.deepEqual(retry.options.body,q);
  const replay=g.act(retry.options.body);
  assert.equal(replay.replayed,true);assert.equal(replay.receiptId,result.receiptId);
  retry.resolve(replay);await settle();
  assert.equal(posts().length,2);assert.equal(label(e,'按原单重试'),undefined);
  assert.match(e.get('.pumpkin-card').textContent,/周末双倍.*4 颗.*仓库 2 颗/);
  assert.equal(g.read().farm.pumpkinBasket.claimed,false);
});

test('加载期间离开、切到好友农场、提交后退场，旧控件和迟到回执不能重开面板',async t=>{
  const {e,g,open,ready,posts,load}=await client(t);
  let done;
  e.context.BoxSceneLoading.preparePumpkinBasket=()=>new Promise(resolve=>{done=resolve;});
  const old=e.get('.farm-pumpkin-entry');await open();e.api.closeModal();load();done();await settle();
  assert.equal(e.get('#farmModal'),null);
  e.api.setOwner(other);g.enter(a,other);await settle();e.requests.at(-1).resolve(g.read(a,other));await settle();
  assert.equal(e.get('.farm-pumpkin-entry'),null);old.click();assert.equal(posts().length,0);
  e.api.setOwner('');g.enter();await settle();e.requests.at(-1).resolve(g.read());await settle();
  const post=await ready(),data=g.act(post.options.body);
  e.scene('home');post.resolve(data);await settle();
  assert.equal(e.get('#farmLayer'),null);assert.equal(e.get('#farmModal'),null);
  assert.equal(posts().length,1);
});

test('客户端从已领面板选普通种子，手点空地播种，成熟后点收获物入仓',async t=>{
  const {e,g,ready,posts,click}=await client(t);
  g.run("UPDATE farms SET data=json_set(data,'$.xp',517) WHERE account=?",a);
  const post=await ready();
  post.resolve(g.act(post.options.body));await settle();
  click('去种子仓库');click('南瓜种子，数量 2');e.get('[data-plot="0"]').click();
  const sow=posts()[1];
  assert.equal(sow.options.body.action,'sow');assert.equal(sow.options.body.cropId,id);
  sow.resolve(g.act(sow.options.body));await settle();e.api.closeDrawer();
  g.tick(900000);e.tick(900000);await settle();
  assert.equal(e.requests.at(-1).url,'/api/farm');
  e.requests.at(-1).resolve(g.read());await settle();
  e.get('[data-plot="0"]').click();click('收获南瓜');
  const harvest=posts()[2];assert.equal(harvest.options.body.action,'harvest');
  harvest.resolve(g.act(harvest.options.body));await settle();
  e.api.showDrawer('produce');
  assert.ok(label(e,'南瓜，数量 2'));
  assert.equal(g.read().farm.seeds[id],1);
});

test('南瓜篮热区避开送货、研究所、蝴蝶之家和底栏，横竖屏缩放以后中心仍可投回原位置',()=>{
  const css=source('local-farm.css'),game=source('local-game.css');
  function bounds(name){
    const text=css.split('.'+name+'{')[1].split('}')[0];
    const [x,y,w,h]=['left','top','width','height'].map(k=>Number(text.match(new RegExp(k+':(\\d+)px'))[1]));
    return {x,y,w,h};
  }
  const basket=bounds('farm-pumpkin-entry'),delivery=bounds('farm-delivery-hotspot');
  const study=bounds('farm-study-bottle'),house=bounds('farm-butterfly-home');
  const bar=Number(game.match(/#menu\{position:absolute;top:(\d+)px/)[1]);
  assert.ok(basket.x>0&&basket.x+basket.w<Math.min(study.x,house.x));
  assert.ok(basket.y>delivery.y+delivery.h&&basket.y+basket.h<bar);
  assert.ok(basket.w>=120&&basket.h>=50);
  const c={module:{exports:{}}};
  vm.runInNewContext(source('local-mobile.js'),c);
  const mobile=c.module.exports;
  for(const [width,height] of [[1440,900],[844,390],[390,844],[360,800],[320,568]]){
    const s=mobile.layout({width,height,controlsHeight:36});
    for(const k of [0,.5,1]){
      const p={x:basket.x+k*basket.w,y:basket.y+k*basket.h};
      const out=mobile.stageToViewport(p,s),back=mobile.viewportToStage(out,s);
      assert.ok(out.x>0&&out.x<width&&out.y>0&&out.y<height);
      assert.ok(Math.hypot(p.x-back.x,p.y-back.y)<.001);
    }
  }
});

test('切换账号或站台后旧确认失效，断线后原请求重新提交仍为同单',async t=>{
  const {e,g,open,posts,click}=await client(t);
  await open();click('免费领种子');
  const stale=label(e,'确认领取');
  g.enter(a,a,20);e.setProfile(g.read().profile);await settle();
  e.requests.at(-1).resolve(g.read());await settle();stale.click();
  assert.equal(posts().length,0);assert.equal(e.get('#farmModal'),null);
  await open();click('免费领种子');click('确认领取');
  const q=posts()[0].options.body;
  assert.equal(q.server,20);posts()[0].reject(new Error('正在重连'));await settle();
  e.requests.at(-1).resolve(g.read());await settle();
  click('按原单重试');
  assert.deepEqual(posts()[1].options.body,q);
  posts()[1].resolve(g.act(q));await settle();
  assert.match(e.get('.pumpkin-card').textContent,/仓库 2 颗/);
  e.api.closeModal();g.tick(day);e.tick(day);await settle();
  e.requests.at(-1).resolve(g.read());await settle();
  await open();click('免费领种子');const next=label(e,'确认领取');
  e.setProfile(g.read(other).profile);await settle();
  e.requests.at(-1).resolve(g.read(other));await settle();next.click();
  assert.equal(posts().length,2);assert.equal(e.get('#farmModal'),null);
  assert.equal(g.read(other).farm.pumpkinBasket.startDay,null);
});

test('仅在自家农场展示，跨站唯一键与原单唯一键由收据索引兜底',t=>{
  const g=fixture(t);
  g.enter(a,other);assert.equal(g.read().farm.pumpkinBasket,undefined);
  g.enter();
  const q=g.order(),saved=g.act(q);
  const add=(key,gift)=>g.run('INSERT INTO farm_receipts VALUES(?,?,?,?,?,?,?)',
    randomUUID(),a,a,'pumpkinSeeds',0,JSON.stringify({requestId:key,pumpkinGift:gift}),first);
  assert.throws(()=>add(randomUUID(),{...saved.pumpkinGift,server:20}),/pumpkin_seed_day/);
  assert.throws(()=>add(q.requestId,{...saved.pumpkinGift,day:q.day+1}),/pumpkin_seed_order/);
  assert.equal(g.read().farm.pumpkinBasket.count,1);
});
