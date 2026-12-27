import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {createStore,defaultProfile} from '../server/store.mjs';
import {createYardStore} from '../server/yard-store.mjs';
import {yardDay} from '../server/home-growth.mjs';

const dayMs=86400000;
function yard(t){
  let time=Date.parse('2026-07-07T16:01:00+08:00'),serial=7798100;
  const actors=new Map();
  const store=createStore({filename:':memory:',now:()=>time,accountNumber:()=>String(++serial),
    getLiveActor:(a,ctx)=>actors.get(a)?.sessionId===ctx?.sessionId?actors.get(a):null});
  t.after(()=>store.close());
  function player(name){
    const {account}=store.createUser({name,passwordHash:'scrypt$blue-flower-fixture'});
    const context=store.createSession(account);
    const move=(scene,owner='')=>{
      store.savePosition(account,{scene,server:1,visitOwner:owner});
      actors.set(account,{account,scene,server:1,owner,sessionId:context.sessionId});
    };
    const home=host=>move('home',host?.account??account);
    const read=host=>store.getYard(account,host?.account??account).yard.garden;
    const act=(action,more={})=>store.yardAction(account,{action,day:yardDay(time),owner:actors.get(account).owner,...more},context);
    const wear=hat=>store.updateProfile(account,{outfit:{hat}});
    const trial=()=>{
      move('4');
      const {day,slot,ticket}=store.getDreamTrial(account,context).trial;
      return store.dreamTrialAction(account,{action:'claim',confirmed:true,requestId:randomUUID(),day,slot,ticket},context).receipt;
    };
    home();act('claimShare');act('claimBee');
    return {account,context,act,home,read,wear,trial,move};
  }
  const bee=player('蜜蜂小雨'),host=player('花园主人');
  function pair(owner,helper=bee){
    store.respondFriend(owner.account,store.requestFriend(helper.account,owner.account).request.id,'accept');
    helper.home(owner);helper.wear('share');helper.act('exchange',{partner:owner.account});helper.wear('bee');
  }
  pair(host);
  return {store,actors,host,bee,pair,player,now:()=>time,tick:(ms=dayMs)=>time+=ms};
}

test('蓝色花儿 · 花苞不开，访客自己的密使不会给普通房主翻倍，双方都有体验也只结两颗',t=>{
  const {bee,host,store,tick}=yard(t);
  bee.trial();bee.home(host);
  assert.throws(()=>bee.act('pollinate'),{code:'YARD_BUD'});
  host.act('nurture',{level:0});
  const ordinary=bee.act('pollinate');
  assert.deepEqual(Object.keys(ordinary.yard.garden).sort(),['exchanged','level','pollinated','self']);
  assert.equal(host.read().self.fruit,1);assert.equal(ordinary.yard.garden.self.honey,1);
  host.trial();host.home();
  assert.equal(bee.read(host).blue,true);
  assert.throws(()=>bee.act('pollinate'),{code:'YARD_POLLINATED'});
  assert.equal(host.read().self.fruit,1);
  tick(8*3600000); // 已过北京时间零点，双方首日体验都在有效期内。
  const r=bee.act('pollinate');
  assert.equal(r.yard.garden.blue,true);assert.equal(r.yard.garden.pollinated,true);
  assert.equal(r.yard.garden.self.honey,2);assert.equal(r.yard.garden.self.pollen,2);
  assert.equal(r.yard.garden.self.pollenLeft,9);assert.equal(host.read().self.fruit,3);
  assert.equal(store.getYardHive(host.account).hive.ranking[0].pollen,2);
  const harvest=host.act('harvest',{harvested:0});
  assert.equal(harvest.yard.garden.self.harvested,3);
  assert.deepEqual(harvest.profile.inventory.items,Array(3).fill(['果实','12108',3]));
  assert.throws(()=>host.act('harvest',{harvested:0}),{code:'YARD_CHANGED'});
});

test('蓝色花儿 · 车站体验用于房主，五级花都可变蓝，访客只多见花色，结实不要求主人在线',t=>{
  const {host,bee,store,actors,pair,player}=yard(t);
  host.move('1');
  const {windowStart,ticket}=store.getStationTrial(host.account,host.context).station;
  store.stationTrialAction(host.account,{action:'claim',confirmed:true,windowStart,ticket,requestId:randomUUID()},host.context);
  host.home();
  assert.ok(!Object.hasOwn(host.read(),'blue'));assert.ok(!Object.hasOwn(bee.read(host),'blue'));
  assert.throws(()=>bee.act('pollinate'),{code:'YARD_BUD'});
  for(let level=0;level<5;level++){
    if(level)pair(host,player('交换小伙伴'));
    const {garden}=host.act('nurture',{level}).yard;
    assert.equal(garden.level,level+1);assert.equal(garden.blue,true);
    assert.equal(bee.read(host).blue,true);
  }
  actors.delete(host.account);
  const before=store.getProfile(host.account);
  for(const field of ['blue','amount','fruit','activeTrial','expiresAt'])
    assert.throws(()=>bee.act('pollinate',{[field]:2}),{code:'YARD_FIELDS'});
  const r=bee.act('pollinate'),g=r.yard.garden;
  assert.deepEqual(Object.keys(g).sort(),['blue','exchanged','level','pollinated','self']);
  assert.equal(g.self.fruit,0);assert.equal(g.self.level,0);assert.equal(g.self.honey,1);
  assert.equal(g.self.seeds,1);assert.equal(g.self.pollen,1);assert.equal(g.pollinated,true);
  assert.equal(g.level,5);assert.equal(g.blue,true);assert.match(r.message,/蓝色花儿.*2 颗/);
  assert.equal(r.profile.account,bee.account);assert.deepEqual(r.notifyAccounts,[host.account]);
  assert.deepEqual(store.getProfile(host.account),before);
  assert.ok(!/expiresAt|claimedAt|trial|ticket/i.test(JSON.stringify(r.yard)));
  assert.equal(host.read().self.fruit,2);
  store.blockFriend(host.account,bee.account);
  assert.throws(()=>bee.read(host),{code:'VISIT_FORBIDDEN'});
  assert.throws(()=>bee.act('pollinate'),{code:'VISIT_FORBIDDEN'});
});

test('蓝色花儿 · 结实读本次时钟，领取前的旧画面不锁定普通花，截止毫秒退回普通产量',t=>{
  const {host,bee,player,pair,tick,now}=yard(t);
  const other=player('另一只蜜蜂');pair(host,other);
  host.act('nurture',{level:0});
  assert.equal(bee.read(host).blue,undefined);
  const {from,expiresAt}=host.trial();
  assert.equal(from,now());assert.equal(bee.act('pollinate').yard.garden.blue,true);
  assert.equal(host.read().self.fruit,2);
  const oldDay=yardDay(now());
  tick(expiresAt-now()-1);
  assert.equal(other.read(host).blue,true);
  assert.throws(()=>bee.act('pollinate',{day:oldDay}),{code:'YARD_NEW_DAY'});
  assert.equal(bee.act('pollinate').yard.garden.blue,true);
  assert.equal(host.read().self.fruit,4);
  tick(1);
  const result=other.act('pollinate');
  assert.ok(!Object.hasOwn(result.yard.garden,'blue'));assert.doesNotMatch(result.message,/蓝色|翻倍/);
  assert.equal(host.read().self.fruit,5);assert.equal(result.yard.garden.self.honey,1);
  assert.throws(()=>bee.act('pollinate'),{code:'YARD_POLLINATED'});
  assert.equal(host.read().self.fruit,5);
});

test('蓝色花儿 · 保留三颗旧果，体验内只多结一颗，过期后再摘五颗，蜂王卡仍按两果一张',t=>{
  const {host,bee,tick,store}=yard(t);
  host.act('nurture',{level:0});
  for(let i=0;i<3;i++){bee.act('pollinate');tick();}
  host.trial();host.home();
  assert.equal(host.read().self.fruit,3);assert.equal(host.read().blue,true);
  bee.act('pollinate');
  assert.equal(host.read().self.fruit,5);assert.equal(bee.read(host).self.honey,4);
  tick();host.home();assert.equal(host.read().blue,undefined);
  const result=host.act('harvest',{harvested:0});
  assert.equal(result.yard.garden.self.harvested,5);assert.equal(result.yard.garden.self.fruit,0);
  const {ticket,fruit}=store.getBeeKing(host.account,host.context).hive;
  assert.equal(fruit,5);
  const body={action:'exchange',item:'12108',ticket,requestId:randomUUID()};
  const exchange=()=>store.beeKingAction(host.account,body,host.context);
  const r=exchange();assert.equal(r.receipt.spent,2);assert.equal(r.hive.fruit,3);assert.equal(r.hive.cards,1);
  assert.equal(exchange().replayed,true);assert.equal(host.read().self.fruit,0);
});

test('蓝色花儿 · 蜜蜂每日仍限十家，次日可再帮忙，同日不同房主各结两颗',t=>{
  const {bee,host,player,pair,tick}=yard(t);
  const hosts=[host];
  for(let i=1;i<=10;i++){
    if(i===10)tick(); // 分两日换种子，不绕过同日换礼上限。
    const h=player('小花主人');pair(h);hosts.push(h);
  }
  for(const [i,h] of hosts.entries()){
    h.act('nurture',{level:0});h.trial();bee.home(h);
    if(i<10){
      const {self}=bee.act('pollinate').yard.garden;
      assert.equal(self.honey,i+1);assert.equal(self.pollenLeft,9-i);
      assert.equal(h.read().self.fruit,2);
    }else{
      assert.throws(()=>bee.act('pollinate'),{code:'YARD_POLLEN_LIMIT'});
      assert.equal(h.read().self.fruit,0);assert.equal(bee.read(h).self.honey,10);
      tick(8*3600000);
      assert.equal(bee.act('pollinate').yard.garden.self.pollenLeft,9);
      assert.equal(h.read().self.fruit,2);
    }
  }
});

// 只在独立内存库中造满包和写入中断，原存储层的授粉、结实、重读和摘取逻辑全部照用。
function capacity(t){
  const db=new DatabaseSync(':memory:');
  t.after(()=>db.close());
  db.exec(`CREATE TABLE users(account TEXT PRIMARY KEY,profile TEXT);
    CREATE TABLE community_home_visits(id INTEGER PRIMARY KEY,owner TEXT,visitor TEXT);
    CREATE TABLE friendships(account_low TEXT,account_high TEXT);`);
  const run=(sql,...args)=>db.prepare(sql).run(...args);
  const one=(sql,...args)=>db.prepare(sql).get(...args);
  const transaction=fn=>{
    db.exec('BEGIN IMMEDIATE');
    try{const value=fn();db.exec('COMMIT');return value;}
    catch(error){if(db.isTransaction)db.exec('ROLLBACK');throw error;}
  };
  const host='7798112',bee='7798113',time=Date.parse('2026-06-08T12:00:00+08:00');
  const requireProfile=id=>JSON.parse(one('SELECT profile FROM users WHERE account=?',id).profile);
  const persist=p=>run('UPDATE users SET profile=? WHERE account=?',JSON.stringify(p),p.account);
  const resize=(id,n)=>{
    const p=requireProfile(id);p.inventory.items=Array(n).fill(['占位','x',3]);persist(p);
  };
  for(const id of [host,bee]){
    const p={...defaultProfile(id,'小花'),scene:'home',visitOwner:host};
    if(id===bee){p.inventory.caps.push(['10112','旧蜜蜂帽',0,'Infinity']);p.outfit.hat='10112';}
    run('INSERT INTO users VALUES(?,?)',id,JSON.stringify(p));
  }
  const open=()=>createYardStore({db,one,run,transaction,now:()=>time,requireProfile,persist,resolveVisit:()=>{},
    getLiveActor:()=>({server:1,scene:'home',owner:host}),activeTrial:(a,at)=>a===host&&time===at?{expiresAt:time+1}:null});
  let store=open();
  run('INSERT INTO yard_flowers(account,level) VALUES(?,1)',host);
  const act=(id,action,extra)=>store.yardAction(id,{owner:host,day:yardDay(time),action,...extra},{sessionId:'same'});
  return {db,run,host,bee,resize,reopen:()=>{store=open();},view:()=>store.getYard(bee,host).yard.garden,
    fruit:()=>store.getYard(host,host).yard.garden.self.fruit,
    pollinate:()=>act(bee,'pollinate'),harvest:harvested=>act(host,'harvest',{harvested})};
}

test('蓝色花儿 · 满背包不扣次数，仓存两颗分次摘，重进核对旧进度不补果',t=>{
  const {host,bee,resize,pollinate,harvest,fruit,view,reopen}=capacity(t);
  resize(host,10000);resize(bee,10000);
  assert.throws(pollinate,{code:'YARD_BAG_FULL'});
  assert.equal(fruit(),0);assert.equal(view().self.pollenLeft,10);assert.equal(view().pollinated,false);
  resize(bee,9999);const r=pollinate();
  assert.equal(r.profile.inventory.items.length,10000);assert.equal(r.yard.garden.self.honey,1);
  assert.equal(fruit(),2);assert.throws(()=>harvest(0),{code:'YARD_BAG_FULL'});
  resize(host,9999);const first=harvest(0);
  assert.equal(first.yard.garden.self.fruit,1);assert.equal(first.yard.garden.self.harvested,1);
  assert.deepEqual(first.profile.inventory.items.at(-1),['果实','12108',3]);
  reopen();
  assert.equal(fruit(),1);assert.throws(pollinate,{code:'YARD_POLLINATED'});
  assert.throws(()=>harvest(0),{code:'YARD_CHANGED'});
  resize(host,9999);const second=harvest(1);
  assert.equal(second.yard.garden.self.harvested,2);assert.equal(fruit(),0);
  assert.deepEqual(second.profile.inventory.items.at(-1),['果实','12108',3]);
});

test('蓝色花儿 · 写入中断或没有完整的库存空间时整次回滚，恢复后仅按一次授粉处理',t=>{
  const {db,run,host,pollinate,harvest,view,fruit}=capacity(t);
  const before=view();
  for(const target of ['INSERT ON yard_events','UPDATE OF pollen ON yard_flowers','UPDATE OF fruit ON yard_flowers']){
    db.exec('CREATE TRIGGER stop_plant BEFORE '+target+' BEGIN SELECT RAISE(IGNORE); END;');
    assert.throws(pollinate,{code:'YARD_CHANGED'});
    db.exec('DROP TRIGGER stop_plant');assert.deepEqual(view(),before);assert.equal(fruit(),0);
  }
  db.exec("CREATE TRIGGER stop_bee AFTER UPDATE ON users BEGIN SELECT RAISE(ABORT,'蜂蜜入包中断'); END;");
  assert.throws(pollinate,/蜂蜜入包中断/);
  db.exec('DROP TRIGGER stop_bee');assert.deepEqual(view(),before);assert.equal(fruit(),0);
  const set=n=>run('UPDATE yard_flowers SET fruit=? WHERE account=?',n,host);
  set(Number.MAX_SAFE_INTEGER-1);assert.throws(pollinate,{code:'YARD_CHANGED'});
  assert.deepEqual(view(),before);assert.equal(fruit(),Number.MAX_SAFE_INTEGER-1);
  set(0);assert.equal(pollinate().yard.garden.self.honey,1);assert.equal(fruit(),2);
  assert.throws(pollinate,{code:'YARD_POLLINATED'});assert.equal(view().self.pollenLeft,9);
  db.exec('CREATE TRIGGER stop_pick BEFORE UPDATE OF harvested ON yard_flowers BEGIN SELECT RAISE(IGNORE); END;');
  assert.throws(()=>harvest(0),{code:'YARD_CHANGED'});
  db.exec('DROP TRIGGER stop_pick');assert.equal(fruit(),2);
  assert.deepEqual(harvest(0).profile.inventory.items,Array(2).fill(['果实','12108',3]));
});

test('蓝色花儿 · 换站、重登、丢回执后重查沿用当日同一条授粉记录',t=>{
  const {host,bee,store,actors}=yard(t);
  host.act('nurture',{level:0});host.trial();
  const actor=actors.get(bee.account),old={...bee.context};
  actor.server=8;
  assert.throws(()=>bee.act('pollinate'),{code:'YARD_LOCATION'});
  assert.equal(bee.read(host).pollinated,false);assert.equal(host.read().self.fruit,0);
  store.savePosition(bee.account,{server:8});
  bee.act('pollinate');
  Object.assign(bee.context,store.createSession(bee.account));bee.home(host);
  const {day}=store.getYard(bee.account,host.account).yard;
  const post={action:'pollinate',day,owner:host.account};
  assert.throws(()=>store.yardAction(bee.account,post,old),{code:'YARD_LOCATION'});
  assert.throws(()=>bee.act('pollinate'),{code:'YARD_POLLINATED'});
  for(let i=0;i<3;i++){
    const g=bee.read(host);
    assert.equal(g.pollinated,true);assert.equal(g.self.honey,1);
    assert.equal(g.self.pollen,1);assert.equal(host.read().self.fruit,2);
  }
});
