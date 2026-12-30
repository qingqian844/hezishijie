import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {Readable} from 'node:stream';
import {DatabaseSync} from 'node:sqlite';
import {createStore} from '../server/store.mjs';
import {createApi} from '../server/api.mjs';
import {createDreamStore} from '../server/dream-store.mjs';

const day=86400000;
function garden(t,values=[89]){
  let serial=7128300,time=Date.parse('2026-12-01T01:00:00Z'),rolls=0;
  const now=()=>time,live=new Map();
  const store=createStore({filename:':memory:',now,accountNumber:()=>String(++serial),
    getLiveActor:(a,c)=>live.get(a)?.sessionId===c?.sessionId?live.get(a):null,
    drawDreamFlight:()=>{assert.ok(rolls<values.length,'多抽了一次');return values[rolls++];}});
  t.after(()=>store.close());
  const api=createApi({store,now,rateLimits:false});
  function player(name){
    const {account}=store.createUser({name,passwordHash:'scrypt$memory-capsules'}),ctx=store.createSession(account);
    function enter(scene='home',server=1,owner=['home','homeEarly'].includes(scene)?account:''){
      store.savePosition(account,{scene,server,visitOwner:owner});
      live.set(account,{scene,server,sessionId:ctx.sessionId,owner});
    }
    function login(){
      const {scene,server,owner}=live.get(account);
      store.deleteSession('box_session='+ctx.token);Object.assign(ctx,store.createSession(account));enter(scene,server,owner);
    }
    enter();
    const act=b=>store.dreamAction(account,b,ctx);
    const read=()=>store.getDream(account,account,ctx).dream;
    const profile=()=>store.getProfile(account);
    const flight=(id='capsule')=>{
      const {flight:f,trial}=read().viewer;
      return {action:'fly',id,day:f.day,chance:f.chance,cost:300,requestId:randomUUID(),confirmed:true,
        ...(id==='envoy'&&{previousEnd:trial?.expiresAt??null})};
    };
    const board=()=>store.getFortune(account,ctx).fortune;
    const spin=()=>({action:'spin',id:'capsule',ticket:board().ticket,requestId:randomUUID()});
    const use=b=>store.fortuneAction(account,b,ctx);
    const kunta=b=>store.kuntaAction(account,{requestId:randomUUID(),...b},ctx);
    function enroll(){
      enter('midao');store.yinweiMissionAction(account,{action:'guard',missionId:1});
      kunta({action:'enroll',expectedRevision:0});enter('meditationRoom');
    }
    function grow(min=300){
      // Real pop and mature fruit receipts. Only the in-memory clock advances.
      if(!read().planted)act({action:'plant',text:'想当隐卫',confirmed:true});
      for(let n=0;n<min*3+100;n++){
        const d=read();
        if(d.viewer.dreamValue>=min)return d.viewer.dreamValue;
        if(d.bubble)act({action:'pop',bubbleId:d.bubble.id});
        else{
          assert.ok(d.nextBubbleAt>time);time=d.nextBubbleAt;
          if(ctx.expiresAt<=time+60000)login();
        }
      }
      assert.fail('未能按正常成长收集到梦想值');
    }
    async function call(path,b){
      const raw=Buffer.from(JSON.stringify(b||{}));
      const req=Object.assign(Readable.from([raw]),{method:b?'POST':'GET',url:'/api/'+path,
        socket:{remoteAddress:'127.0.0.1'},headers:{host:'local.invalid',origin:'http://local.invalid',
          cookie:'box_session='+ctx.token,'content-type':'application/json','content-length':String(raw.length)}});
      let status,value;
      await api(req,{writeHead(n){status=n;},end(v){value=JSON.parse(v);this.writableEnded=true;}});
      return {status,value};
    }
    return {account,ctx,enter,login,act,read,profile,flight,board,spin,use,kunta,enroll,grow,call};
  }
  return {store,live,player,now,tick:ms=>time+=ms,rolls:()=>rolls};
}

test('梦想扭蛋币 · 扎泡泡攒满、并发放飞只入账一次，先登记隐卫才可手动消费，原单不补币',async t=>{
  const {player,store,rolls}=garden(t),a=player('云朵');
  const catalog=(await a.call('dream/catalog')).value;
  assert.deepEqual(catalog.capsuleFlight,{id:'capsule',name:'隐卫扭蛋币',currency:'60020',cost:300,chance:90,quantity:3,reconstructed:true});
  assert.equal(catalog.flight.materials.length,3);assert.equal(catalog.envoyFlight.days,1);
  assert.equal(catalog.packs.length,4);
  assert.throws(()=>a.act(a.flight()),{code:'DREAM_POINTS_REQUIRED'});
  const before=a.grow(),body=a.flight(),profile=a.profile(),wall=a.board(),old=a.spin();
  const stock=()=>store.getHome(a.account).home.workshop.quantities;
  const materials=stock();
  assert.equal(wall.capsules.dreamEarned,undefined);assert.equal(wall.level,0);
  const pair=await Promise.all([a.call('dream/action',body),a.call('dream/action',body)]);
  assert.deepEqual(pair.map(p=>p.status),[200,200]);
  assert.deepEqual(pair.map(p=>p.value.replayed).sort(),[false,true]);
  const r=pair[0].value.flight;
  assert.deepEqual(pair[1].value.flight,r);assert.equal(rolls(),1);
  assert.deepEqual([r.id,r.won,r.spent,r.balance,r.capsuleCoins],['capsule',true,300,before-300,3]);
  assert.deepEqual(r.materials,[]);assert.equal(r.trialAward,undefined);
  assert.equal(a.read().viewer.trial,undefined);assert.deepEqual(a.read().viewer.flight.last,r);
  assert.deepEqual(a.profile().inventory,profile.inventory);assert.deepEqual(stock(),materials);
  assert.equal(a.profile().coins,profile.coins);
  const credited=(await a.call('fortune')).value.fortune;
  assert.deepEqual(credited.capsules,{...wall.capsules,balance:3,dreamEarned:3});
  for(const k of ['today','weekly','level','total','festival','current','last','awards','nian','crystals'])
    assert.deepEqual(credited[k],wall[k]);
  assert.throws(()=>a.use(old),{code:'FORTUNE_STALE'});
  assert.throws(()=>a.use(a.spin()),{code:'FORTUNE_ENROLL'});
  a.enroll();assert.equal(a.board().capsules.balance,3);
  const spin=a.spin(),wallet=store.getBoxCrystals(a.account);
  const twist=await a.call('fortune/action',spin);
  assert.equal(twist.status,200);assert.equal(twist.value.replayed,false);
  assert.equal(twist.value.receipt.spent,3);assert.equal(twist.value.receipt.balance,0);
  assert.equal(a.board().capsules.draws,1);assert.equal(a.board().capsules.dreamEarned,3);
  assert.deepEqual(a.use(spin).receipt,twist.value.receipt);
  assert.throws(()=>a.use(a.spin()),{code:'FORTUNE_COINS'});
  assert.deepEqual(store.getBoxCrystals(a.account),wallet);
  a.enter('homeEarly',7);a.login();
  assert.equal(a.act(body).replayed,true);assert.deepEqual(a.act(body).flight,r);
  assert.equal(a.board().capsules.balance,0);assert.equal(rolls(),1);
});

test('梦想扭蛋币 · 90 未中不扣点，三种放飞共用北京日限，次日再选，重查旧单和别人互不干扰',t=>{
  const {player,tick,rolls,now}=garden(t,[90,0,0]),a=player('泡泡'),b=player('清风');
  const enough=a.grow(),cmd=a.flight(),cut=a.read().viewer.flight.nextDay;
  tick(cut-now()-1);
  const before=a.profile(),miss=a.act(cmd).flight;
  assert.equal(miss.won,false);assert.equal(miss.spent,0);assert.equal(miss.capsuleCoins,0);
  assert.equal(a.read().viewer.dreamValue,enough);assert.deepEqual(a.profile(),before);
  assert.equal(a.board().capsules.balance,0);assert.equal(a.board().capsules.dreamEarned,undefined);
  assert.equal(a.act(cmd).replayed,true);
  for(const id of ['capsule','envoy','craftsman'])
    assert.throws(()=>a.act(a.flight(id)),{code:'DREAM_FLIGHT_DONE'});
  assert.throws(()=>a.act({...cmd,id:'craftsman'}),{code:'DREAM_FLIGHT_CONFLICT'});
  assert.equal(rolls(),1);tick(1);
  assert.throws(()=>a.act({...cmd,requestId:randomUUID()}),{code:'DREAM_FLIGHT_DAY'});
  assert.deepEqual(a.act(cmd).flight,miss);
  const paid=a.act(a.flight()).flight;
  assert.equal(paid.day,cut);assert.equal(paid.capsuleCoins,3);
  assert.deepEqual(a.act(cmd).dream.viewer.flight.last,paid);
  assert.equal(a.board().capsules.balance,3);assert.equal(b.board().capsules.balance,0);
  b.login();b.grow();const second={...b.flight(),requestId:cmd.requestId};
  assert.equal(b.act(second).flight.capsuleCoins,3);
  assert.equal(b.board().capsules.balance,3);a.login();assert.equal(a.board().capsules.balance,3);
  assert.equal(rolls(),3);
});

test('梦想扭蛋币 · 家具材料、密使体验与扭蛋币三种原单各归本人，体验期内必中但仍只发三枚，扭一次按两枚',t=>{
  const {player,store,tick,now,rolls}=garden(t,[0,0,99]),a=player('造梦师');
  const balance=a.grow(900),craft=a.flight('craftsman');
  const pack=a.act(craft).flight;
  assert.equal(pack.materials.length,3);assert.equal(pack.capsuleCoins,undefined);
  assert.equal(a.board().capsules.balance,0);assert.throws(()=>a.act(a.flight()),{code:'DREAM_FLIGHT_DONE'});
  const stock=()=>store.getHome(a.account).home.workshop.quantities;
  const original=stock();
  tick(a.read().viewer.flight.nextDay-now()+3600000);
  const envoy=a.flight('envoy'),pass=a.act(envoy).flight;
  assert.ok(pass.trialAward);assert.equal(pass.capsuleCoins,undefined);
  assert.equal(a.board().capsules.balance,0);assert.throws(()=>a.act(a.flight()),{code:'DREAM_FLIGHT_DONE'});
  tick(a.read().viewer.flight.nextDay-now());
  a.login();const request=a.flight();assert.equal(request.chance,100);
  assert.throws(()=>a.act({...request,chance:90}),{code:'DREAM_FLIGHT_QUOTE'});
  const r=a.act(request).flight;
  assert.equal(r.capsuleCoins,3);assert.equal(r.trialUntil,pass.trialAward.expiresAt);
  assert.equal(r.trialAward,undefined);assert.equal(r.balance,balance-900);
  assert.deepEqual(stock(),original);assert.deepEqual(a.act(envoy).flight,pass);
  assert.deepEqual(a.act(craft).flight,pack);assert.equal(rolls(),3);
  a.enroll();const credited=a.board().capsules;
  assert.equal(credited.price,2);assert.equal(credited.earnedToday,0);assert.equal(credited.envoyToday,0);
  assert.equal(credited.balance,3);assert.equal(credited.dreamEarned,3);
  const used=a.use(a.spin());assert.equal(used.receipt.spent,2);assert.equal(used.fortune.capsules.balance,1);
  tick(pass.trialAward.expiresAt-now());assert.equal(a.board().capsules.price,3);
  assert.equal(a.board().capsules.balance,1);assert.equal(a.board().capsules.discounts,1);
  assert.throws(()=>a.use(a.spin()),{code:'FORTUNE_COINS'});
});

test('梦想扭蛋币 · 本人场景、待确认报价和错误字段均校验，换站回自家才可核原单',t=>{
  const {player,rolls,live}=garden(t),a=player('小水滴'),b=player('小云朵');
  const enough=a.grow(),cmd=a.flight();
  for(const patch of [{server:1},{owner:b.account},{won:true},{chanceOverride:100},{quantity:9},{capsuleCoins:3},{previousEnd:null}])
    assert.throws(()=>a.act({...cmd,...patch}),{code:'UNKNOWN_FIELD'});
  for(const patch of [{confirmed:false},{id:'unknown'},{cost:0},{chance:100}])
    assert.throws(()=>a.act({...cmd,...patch}),{code:'DREAM_FLIGHT_QUOTE'});
  a.enter('home',1,b.account);assert.throws(()=>a.act(cmd),{code:'DREAM_FLIGHT_ROOM'});
  a.enter('garage');assert.throws(()=>a.act(cmd),{code:'DREAM_FLIGHT_ROOM'});
  for(const patch of [{sessionId:randomUUID()},{scene:'homeEarly'},{owner:b.account},{server:2},{teamId:1}]){
    a.enter();Object.assign(live.get(a.account),patch);assert.throws(()=>a.act(cmd),{code:'DREAM_FLIGHT_ROOM'});
  }
  a.enter();assert.equal(a.read().viewer.dreamValue,enough);
  assert.equal(rolls(),0);assert.equal(a.act(cmd).replayed,false);
  a.enter('homeEarly',3,b.account);assert.throws(()=>a.act(cmd),{code:'DREAM_FLIGHT_ROOM'});
  a.enter('homeEarly',3);assert.equal(a.act(cmd).replayed,true);assert.equal(rolls(),1);
  assert.equal(a.board().capsules.balance,3);assert.equal(b.board().capsules.balance,0);
});

test('梦想扭蛋币 · 已花的实战收入不恢复，后续战斗照常加币，放飞累计独立于日限和运气点',t=>{
  const {player,store,tick}=garden(t,[0,0]),a=player('冰瓜');
  a.grow(600);a.enroll();a.enter('boxSchool');
  const fight=(busy=false)=>{
    const revision=store.getKunta(a.account).kunta.revision;
    let b=a.kunta({action:'startExpedition',areaId:1,depth:1,gate:1,expectedRevision:revision}).kunta.expedition;
    if(busy)assert.throws(()=>a.use(a.spin()),{code:'KUNTA_BUSY'});
    while(b.status==='active'){
      assert.ok(b.turn<60);tick(501);
      b=a.kunta({action:'expeditionTurn',move:'attack',turn:b.turn,expeditionId:b.id}).kunta.expedition;
    }
    assert.equal(b.receipt.fortune.points,2);
  };
  for(let i=0;i<3;i++)fight();
  assert.equal(a.board().capsules.balance,3);
  const spent=a.use(a.spin());assert.equal(spent.receipt.spent,3);
  a.enter();const before=a.board(),cmd=a.flight();
  a.act(cmd);
  const after=a.board();assert.equal(after.total,6);assert.equal(after.today,3);
  assert.equal(after.capsules.earnedToday,3);assert.equal(after.capsules.envoyToday,0);
  assert.deepEqual(after.capsules,{...before.capsules,dreamEarned:3,balance:3});
  for(const k of ['weekly','awards','festival','current','last','level','nian'])assert.deepEqual(after[k],before[k]);
  a.enter('boxSchool');fight(true);
  const mixed=a.board().capsules;
  assert.equal(mixed.balance,4);assert.equal(mixed.earnedToday,4);assert.equal(mixed.dreamEarned,3);
  a.enter('meditationRoom');assert.equal(a.use(a.spin()).receipt.balance,1);
  tick(7*day);a.enter('home',4);a.login();
  assert.equal(a.act(cmd).replayed,true);
  assert.equal(a.board().today,0);assert.equal(a.board().capsules.balance,1);
  const another=a.act(a.flight());assert.equal(another.flight.capsuleCoins,3);
  assert.equal(a.board().capsules.dreamEarned,6);assert.equal(a.board().capsules.spent,6);
  assert.equal(a.board().capsules.balance,4);assert.equal(a.board().capsules.earnedToday,0);
});

test('梦想扭蛋币 · 写入中断与放飞一起回滚，重建服务保留累计，旧材料单仍能核对',t=>{
  const db=new DatabaseSync(':memory:');t.after(()=>db.close());
  db.exec('PRAGMA foreign_keys=ON; CREATE TABLE users(account TEXT PRIMARY KEY)');
  const one=(s,...xs)=>db.prepare(s).get(...xs),run=(s,...xs)=>db.prepare(s).run(...xs);
  const account='7371201',ctx={sessionId:randomUUID()},server=1,scene='home';
  run('INSERT INTO users VALUES(?)',account);
  const time=Date.parse('2026-12-20T06:00:00Z'),now=()=>time;
  const transaction=fn=>{
    db.exec('BEGIN IMMEDIATE');
    try{const result=fn();db.exec('COMMIT');return result;}
    catch(e){db.exec('ROLLBACK');throw e;}
  };
  const open=()=>createDreamStore({db,one,run,now,transaction,persist:()=>{},
    requireProfile:()=>({account,scene,server,visitOwner:account}),
    getLiveActor:()=>({owner:account,scene,server}),drawDreamFlight:()=>0,
    grantDreamMaterials:()=>assert.fail('放飞扭蛋币不能发家具材料')});
  const engine=open();
  engine.dreamAction(account,{action:'plant',confirmed:true,text:'在小家长大'},ctx);
  run("UPDATE dream_gardens SET data=json_set(data,'$.dreamValue',320) WHERE account=?",account);
  const date=engine.getDream(account,account,ctx).dream.viewer.flight.day,old={id:'craftsman',
    requestId:randomUUID(),receiptId:randomUUID(),day:date-day,won:true,spent:300,before:620,balance:320,materials:[]};
  run("INSERT INTO dream_receipts VALUES(?,?,?,'flight',?,NULL,?)",old.receiptId,account,account,Math.floor(time/day)-1,time-day);
  run('INSERT INTO dream_flights VALUES(?,?,?,?,?)',old.receiptId,account,old.day,old.requestId,JSON.stringify(old));
  const cmd={action:'fly',id:'capsule',requestId:randomUUID(),confirmed:true,cost:300,chance:90,day:date};
  const previous={...cmd,id:'craftsman',day:old.day,requestId:old.requestId};
  assert.deepEqual(engine.dreamAction(account,previous,ctx).flight,old);
  assert.equal(engine.dreamCapsuleIncome(account),0);
  db.exec("CREATE TRIGGER stop_write BEFORE UPDATE ON dream_gardens BEGIN SELECT RAISE(ABORT,'stop garden'); END;");
  assert.throws(()=>engine.dreamAction(account,cmd,ctx),/stop garden/);
  assert.equal(engine.dreamCapsuleIncome(account),0);
  assert.equal(one('SELECT count(*) n FROM dream_flights').n,1);
  assert.equal(one("SELECT count(*) n FROM dream_receipts WHERE kind='flight'").n,1);
  db.exec('DROP TRIGGER stop_write');
  const paid=engine.dreamAction(account,cmd,ctx);assert.equal(paid.flight.balance,20);assert.equal(paid.replayed,false);
  const restored=open();
  assert.equal(restored.dreamCapsuleIncome(account),3);
  assert.equal(restored.dreamAction(account,cmd,ctx).replayed,true);
  assert.deepEqual(restored.dreamAction(account,previous,ctx).flight,old);
  assert.equal(restored.dreamCapsuleIncome(account),3);
  assert.equal(restored.getDream(account,account,ctx).dream.viewer.dreamValue,20);
});
