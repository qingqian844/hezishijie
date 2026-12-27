import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {Readable} from 'node:stream';
import {DatabaseSync} from 'node:sqlite';
import {createApi} from '../server/api.mjs';
import {createStore,defaultProfile} from '../server/store.mjs';
import {createSpiritStore} from '../server/spirit-store.mjs';
import {createBoxCrystalStore} from '../server/box-crystal-store.mjs';

const day=86400000;
function ask({scene,server,offer:{ticket,fightId}},choice='egg'){
  return {action:'claim',choice,scene,server,fightId,ticket,confirmed:true,requestId:randomUUID()};
}
function course(get,account,context){
  const read=()=>get().getSpirits(account).spirits;
  const gifts=id=>get().getCourseGifts(account,context,id).courseGifts;
  const claim=b=>get().claimCourseGift(account,b,context);
  const act=b=>get().spiritAction(account,b,context);
  function open(){
    const {owned:[s],course:c}=read();
    if(s.hp<s.stats.maxHp||s.mp<s.stats.maxMp)act({action:'rest',instanceId:s.instanceId});
    return act({action:'startFight',mode:'course',instanceId:s.instanceId,entries:c.entries,
      stage:c.cleared+1,day:c.day,...(c.chanceId&&c.entries>=c.limit&&{chanceId:c.chanceId})}).fight;
  }
  function finish(f=open()){
    while(f.status==='active'){
      assert.ok(f.turn<60);
      f=act({action:'fightTurn',fightId:f.fightId,expectedTurn:f.turn,move:'element'}).spirits.fight;
    }
    assert.equal(f.status,'won');return f;
  }
  const pick=(f,choice='spring')=>act({action:'openCourseChest',fightId:f.fightId,choice});
  function four(){
    finish();finish();
    const third=finish();
    pick(third);
    if(third.reward.chestCount===2)pick(third,'lemon');
    assert.equal(read().course.giftWaiting,undefined);
    finish();
  }
  return {account,context,read,gifts,claim,act,open,finish,pick,four};
}

function game(t){
  let time=Date.parse('2026-12-10T03:00:00Z'),serial=7512406,paused=false;
  const now=()=>time,online=new Map();
  const store=createStore({filename:':memory:',now,accountNumber:()=>String(++serial),
    isDeploymentDraining:()=>paused,getLiveActor:(a,c)=>online.get(a)?.sessionId===c?.sessionId?online.get(a):null});
  t.after(()=>store.close());
  const api=createApi({store,now,rateLimits:false});
  function player(name){
    const {account}=store.createUser({name,passwordHash:'scrypt$course-gift-memory'});
    const context=store.createSession(account);
    function enter(scene='spiritRoom',server=1,owner=account){
      store.savePosition(account,{scene,server,visitOwner:owner});
      online.set(account,{account,scene,server,owner,sessionId:context.sessionId});
    }
    const login=()=>{store.deleteSession('box_session='+context.token);Object.assign(context,store.createSession(account));enter();};
    async function http(body=null,suffix=''){
      const raw=Buffer.from(JSON.stringify(body||{}));
      const req=Object.assign(Readable.from([raw]),{method:body?'POST':'GET',
        url:'/api/spirits/course-gifts'+(body?'/action':'')+suffix,
        socket:{remoteAddress:'127.0.0.1'},headers:{host:'local.invalid',origin:'http://local.invalid',
          cookie:'box_session='+context.token,'content-type':'application/json','content-length':String(raw.length)}});
      let status,value;
      await api(req,{writeHead(n){status=n;},end(v){value=JSON.parse(v);this.writableEnded=true;}});
      return {status,value};
    }
    enter();
    return {...course(()=>store,account,context),enter,login,http,
      start:()=>store.chooseStarterSpirit(account,'numbMonkey'),profile:()=>store.getProfile(account)};
  }
  return {store,online,player,now,at:n=>time=n,tick:n=>time+=n,pause:b=>paused=b};
}

test('试炼通关加赠 · 第五关原箱优先，实领普通蛋再孵化，重放和切周不多发翼、指南针或新手道具',async t=>{
  const {store,player,at,tick}=game(t);
  const a=player('过关盒子'),{account,context,read,gifts,act,claim}=a;
  a.enter('1',1,'');
  const sports=()=>store.getSports(account,context).sports;
  const w=sports().wings.now.week;
  store.sportsAction(account,{action:'join',answers:[3,2,1],ticket:sports().ticket,requestId:randomUUID()},context);
  at(w+3*day+1000);a.login();a.start();
  a.four();
  assert.equal(gifts().pending,0);assert.equal(gifts().waiting,null);
  const f=a.finish(),{fightId}=f;
  assert.equal(f.reward.sports.total,300);assert.equal(f.reward.compass.total,5);
  assert.equal(read().course.giftWaiting,true);
  assert.deepEqual(gifts().waiting,{fightId,day:f.course.day,at:f.endedAt,limit:1,remaining:1});
  const premature=ask({...gifts(),offer:{fightId,ticket:'a'.repeat(32)}});
  assert.throws(()=>claim(premature),{code:'SPIRIT_GIFT_WAIT'});
  const box=a.pick(f);assert.equal(box.spirits.course.pendingGifts,1);
  assert.equal(box.spirits.course.giftWaiting,undefined);
  const s=read(),first=(await a.http()).value.courseGifts;
  const b=ask(first);
  assert.equal(b.fightId,fightId);assert.equal(first.pending,1);assert.equal(first.latest,null);
  const replies=await Promise.all([a.http(b),a.http(b)]);
  assert.deepEqual(replies.map(r=>r.status),[200,200]);
  assert.deepEqual(replies.map(r=>r.value.replayed).sort(),[false,true]);
  const {receipt:r,courseGifts:v,profile,spirits}=replies[0].value;
  assert.deepEqual(r,replies[1].value.receipt);
  assert.equal(v.pending,0);assert.deepEqual(v.latest,r);assert.equal(v.offer,null);
  assert.equal(profile.coins,first.coins);assert.equal(r.coinsBefore,r.coinsAfter);
  assert.deepEqual(spirits.eggs,[{eggId:r.eggId,id:'seedBaby',manual:true,starter:false,startedAt:null,readyAt:null,remainingMs:null,ready:false}]);
  assert.deepEqual(read().fight,s.fight);
  assert.throws(()=>claim({...b,choice:'coins'}),{code:'SPIRIT_GIFT_CONFLICT'});
  assert.throws(()=>claim({...b,choice:'coins',requestId:randomUUID()}),{code:'SPIRIT_GIFT_CLAIMED'});
  const hatch={action:'hatch',eggId:r.eggId};
  assert.throws(()=>act(hatch),{code:'EGG_NOT_STARTED'});
  const timer=act({...hatch,action:'startHatch'}).egg;
  tick(timer.remainingMs);
  const born=act(hatch);assert.equal(born.hatched.id,'seedBaby');assert.equal(born.hatched.location,'storage');
  assert.equal(born.medicinesGranted,undefined);assert.deepEqual(read().medicines,s.medicines);
  assert.equal(sports().wings.now.matches.find(m=>m.id==='course').me.points,300);
  at(w+7*day+1000);a.login();
  const rev=a.profile().revision,old=claim(b);
  assert.equal(old.replayed,true);assert.deepEqual(old.receipt,r);assert.equal(old.spirits.eggs.length,0);
  assert.equal(a.profile().revision,rev);assert.equal(read().course.compass.count,5);
  assert.equal(read().course.entries,0);assert.deepEqual(gifts(fightId).checked,r);
  assert.equal(sports().wings.now.matches.find(m=>m.id==='course').me.points,0);
});

test('试炼通关加赠 · 密使两箱只多一份，跨日到期后开齐，继续玩到第二次通关再先后领取',async t=>{
  const {player,store,tick,now}=game(t);
  const a=player('密使盒子'),{account,context,gifts,claim,read}=a;
  a.start();a.enter('4',1,'');
  const {slot,day:date,ticket}=store.getDreamTrial(account,context).trial;
  const trial=store.dreamTrialAction(account,{action:'claim',confirmed:true,requestId:randomUUID(),day:date,slot,ticket},context);
  a.enter();a.four();const f=a.finish();assert.equal(f.reward.chestCount,2);
  a.pick(f,'lemon');assert.equal(a.pick(f,'lemon').replayed,true);
  assert.equal(gifts().waiting.remaining,1);assert.equal(gifts().pending,0);
  tick(Math.max(read().course.resetAt,trial.receipt.expiresAt)-now()+1);
  assert.equal(read().course.trialUntil,undefined);assert.equal(gifts().waiting.limit,2);
  a.pick(f);assert.equal(gifts().pending,1);
  a.four();const again=a.finish();assert.equal(again.reward.chestCount,1);
  assert.equal(gifts().waiting.fightId,again.fightId);assert.equal(gifts().offer.fightId,f.fightId);
  assert.equal(read().course.pendingGifts,1);assert.equal(read().course.giftWaiting,true);
  a.pick(again);assert.equal(read().course.pendingGifts,2);
  const b=ask(gifts(),'coins'),before=a.profile().coins;
  assert.throws(()=>claim({...b,fightId:again.fightId}),{code:'SPIRIT_GIFT_WAIT'});
  const choices=await Promise.all([a.http(b),a.http({...b,requestId:randomUUID(),choice:'egg'})]);
  assert.deepEqual(choices.map(r=>r.status),[200,409]);
  const first=choices[0].value.receipt;
  assert.equal(first.eggId,null);assert.equal(first.coinsAfter,before+5);assert.equal(first.coinsBefore,before);
  assert.equal(a.profile().coins,before+5);assert.equal(read().eggs.length,0);
  const next=ask(gifts());assert.equal(next.fightId,again.fightId);
  assert.throws(()=>claim({...next,requestId:b.requestId}),{code:'SPIRIT_GIFT_CONFLICT'});
  const second=claim(next);assert.equal(second.courseGifts.pending,0);
  assert.equal(claim(b).replayed,true);assert.deepEqual(gifts().latest,second.receipt);
  assert.deepEqual(gifts(f.fightId).checked,first);
  assert.equal((await a.http(null,'?fightId='+f.fightId)).value.courseGifts.checked.choice,'coins');
  assert.equal(a.pick(f).replayed,true);assert.equal(gifts().offer,null);
  assert.equal(read().owned[0].xp,140);assert.equal(read().course.compass.count,10);
});

test('试炼通关加赠 · 确认、当前房间和会话均须匹配，其他账号查不到原单，离场或暂停不发奖',async t=>{
  const {player,online,pause}=game(t);
  const a=player('练习盒子'),b=player('隔壁盒子');
  a.start();a.four();a.pick(a.finish());
  const first=ask(a.gifts(),'coins'),initial=a.profile().coins;
  for(const patch of [{action:'buy'},{ticket:false},{choice:'starter'},{confirmed:false},{coins:99},
      {starter:true},{account:b.account},{fightId:1},{requestId:'x'},{scene:null},{server:'1'}])
    assert.throws(()=>a.claim({...first,...patch}),{code:'SPIRIT_GIFT_FIELDS'});
  for(const extra of ['?fightId=','?fightId=oops','?fightId='+first.fightId+'&fightId='+first.fightId,'?owner='+b.account])
    assert.equal((await a.http(null,extra)).status,400);
  assert.equal((await a.http(first,'?fightId='+first.fightId)).status,400);
  assert.throws(()=>b.claim(first),{code:'SPIRIT_GIFT_WAIT'});
  pause(true);assert.throws(()=>a.claim(first),{code:'SPIRIT_GIFT_PAUSE'});pause(false);
  const who=online.get(a.account);
  who.spiritInteraction=true;assert.throws(()=>a.claim(first),{code:'SPIRIT_COURSE_BUSY'});delete who.spiritInteraction;
  who.teamId=44;assert.throws(()=>a.gifts(),{code:'SPIRIT_COURSE_ROOM'});delete who.teamId;
  online.delete(a.account);assert.throws(()=>a.gifts(),{code:'SPIRIT_COURSE_ROOM'});
  a.enter('spiritRoom',1,b.account);assert.throws(()=>a.claim(first),{code:'SPIRIT_COURSE_ROOM'});
  a.enter('1',1,'');assert.throws(()=>a.gifts(),{code:'SPIRIT_COURSE_ROOM'});
  a.login();assert.throws(()=>a.claim(first),{code:'SPIRIT_GIFT_STALE'});
  a.enter('spriteTrial',2);assert.throws(()=>a.claim(first),{code:'SPIRIT_COURSE_ROOM'});
  assert.equal(a.profile().coins,initial);
  const retry=ask(a.gifts(),'coins');
  const {receipt}=a.claim(retry);assert.equal(a.profile().coins,initial+5);
  assert.equal(b.gifts(retry.fightId).checked,null);
  a.enter();assert.throws(()=>a.claim(retry),{code:'SPIRIT_COURSE_ROOM'});
  assert.deepEqual(a.gifts(retry.fightId).checked,receipt);
  a.enter('spriteTrial',2);pause(true);
  assert.equal(a.claim(retry).replayed,true);assert.equal(a.profile().coins,initial+5);
});

// Direct memory harness for pre-upgrade rows, capacity and transaction failures.
// Uses the production chest, battle engine, experience and box crystal wallet.
function memory(t,random){
  const db=new DatabaseSync(':memory:');t.after(()=>db.close());
  db.exec(`PRAGMA foreign_keys=ON;
    CREATE TABLE users(account TEXT PRIMARY KEY,profile TEXT);
    CREATE TABLE claims(account TEXT,claim TEXT,at INTEGER,PRIMARY KEY(account,claim));`);
  const one=(s,...args)=>db.prepare(s).get(...args),run=(s,...args)=>db.prepare(s).run(...args);
  const account='7512488',context={sessionId:randomUUID()};
  let time=Date.parse('2026-12-10T03:00:00Z'),store;
  const now=()=>time,tick=n=>time+=n;
  const p={...defaultProfile(account,'过关小将'),coins:100000,scene:'spiritRoom',visitOwner:account};
  run('INSERT INTO users VALUES(?,?)',account,JSON.stringify(p));
  const requireProfile=a=>JSON.parse(one('SELECT profile FROM users WHERE account=?',a).profile);
  const persist=row=>{row.revision++;run('UPDATE users SET profile=? WHERE account=?',JSON.stringify(row),row.account);};
  const transaction=fn=>{
    if(db.isTransaction)return fn();
    db.exec('BEGIN IMMEDIATE');
    try{const r=fn();db.exec('COMMIT');return r;}
    catch(e){db.exec('ROLLBACK');throw e;}
  };
  const base={db,one,run,now,transaction,requireProfile,persist};
  const wallet=createBoxCrystalStore(base);
  const counted=[];
  const restart=()=>store=createSpiritStore({...base,...wallet,random,
    getLiveActor:()=>({account,owner:account,scene:p.scene,server:1}),
    season:{slot:()=>null,wings:{slot:()=>100,course:(a,f)=>{counted.push(f.course.stage);}}}});
  restart();
  const g=course(()=>store,account,context);
  const {egg}=store.chooseStarterEgg(account,'numbMonkey');
  tick(5000);g.act({action:'hatch',eggId:egg.eggId});
  return {...g,db,tick,restart,wallet,counted,profile:()=>requireProfile(account),persist};
}

test('试炼通关加赠 · 79 盒晶加次实打第五关也有一份，不触发额外赛事记分，重启后再领不再扣费',t=>{
  const {account,open,act,read,four,finish,pick,gifts,claim,wallet,restart,counted}=memory(t);
  const {boxCrystals:w}=wallet.exchangeBoxCrystals(account,{requestId:randomUUID(),quantity:79,coinsPerCrystal:1000});
  act({action:'abandonFight',fightId:open().fightId});
  four();assert.equal(gifts().pending,0);
  const {entries,day:date,offer}=read().course;
  assert.equal(entries,5);assert.equal(offer.price,79);
  const pay={action:'buyCourseEntry',requestId:randomUUID(),day:date,entries,stage:5,...offer,confirmed:true,walletRevision:w.revision};
  const bought=act(pay);assert.equal(bought.boxCrystals.balance,0);
  assert.equal(act(pay).replayed,true);
  const f=finish();assert.equal(f.course.chanceId,bought.purchase.id);
  assert.equal(f.reward.sports,undefined);assert.deepEqual(counted,[1,2,3,4]);
  pick(f);restart();const b=ask(gifts(),'coins'),r=claim(b).receipt;
  restart();assert.deepEqual(claim(b).receipt,r);assert.equal(gifts().pending,0);
  assert.deepEqual(wallet.getBoxCrystals(account).boxCrystals,bought.boxCrystals);
  assert.equal(read().course.compass.count,5);assert.deepEqual(counted,[1,2,3,4]);
});

test('试炼通关加赠 · 满仓仍能开旧箱并进入次日下一局，腾位以后可取，领蛋不改进行中的战斗',t=>{
  const {act,read,four,finish,pick,gifts,claim,open,tick}=memory(t);
  for(let i=0;i<44;i++)act({action:'buyEgg',id:'dropBaby',incubation:'manual'});
  assert.equal(gifts().space,false);
  four();const f=finish();pick(f);assert.equal(gifts().pending,1);
  assert.throws(()=>claim(ask(gifts())),{code:'SPIRIT_CAPACITY'});
  assert.equal(gifts().latest,null);assert.equal(read().eggs.length,44);
  tick(day);const next=open();assert.equal(next.course.stage,1);
  const eggId=read().eggs[0].eggId;
  tick(act({action:'startHatch',eggId}).egg.remainingMs);
  const {instanceId}=act({action:'hatch',eggId}).hatched;
  act({action:'release',instanceId});
  assert.equal(gifts().space,true);const prior=read().fight;
  const bonus=claim(ask(gifts()));
  assert.equal(bonus.courseGifts.pending,0);assert.equal(bonus.courseGifts.space,false);
  assert.deepEqual(read().fight,prior);assert.equal(read().eggs.length,44);
  assert.equal(finish(next).reward.compass.total,6);
});

test('试炼通关加赠 · 历史第五关箱即使有真实开箱凭据也不补发，新通关跨零点仍按开战日登记',t=>{
  const {account,db,restart,act,read,four,finish,pick,gifts,claim,open,tick}=memory(t);
  const old={stage:5,fightId:randomUUID()};
  db.prepare("UPDATE spirit_state SET data=json_set(data,'$.courseChest',json(?)) WHERE account=?")
    .run(JSON.stringify(old),account);
  restart();
  assert.equal(read().course.giftWaiting,undefined);assert.equal(gifts().waiting,null);
  assert.equal(pick(old).opened.stage,5);assert.equal(pick(old).replayed,true);
  assert.equal(gifts().pending,0);assert.equal(read().course.pendingGifts,undefined);
  four();
  const start=Date.parse('2026-12-10T03:00:00Z')+5000;
  tick(read().course.resetAt-start-1);
  const began=open();tick(2);const won=finish(began);assert.equal(read().course.cleared,0);
  pick(won);assert.equal(gifts().offer.day,began.course.day);
  assert.throws(()=>claim({...ask(gifts()),fightId:old.fightId}),{code:'SPIRIT_GIFT_WAIT'});
  assert.throws(()=>act({action:'fightTurn',fightId:won.fightId,move:'element',expectedTurn:won.turn-1}));
  assert.equal(gifts().pending,1);
  assert.equal(claim(ask(gifts(),'coins')).receipt.wonAt,won.endedAt);
  assert.equal(gifts(old.fightId).checked,null);
});

test('试炼通关加赠 · 不占新手资格，余额上限和写入中断均保留原单，核对不制造新存档',t=>{
  const {account,db,read,four,finish,pick,gifts,claim,persist,profile}=memory(t);
  four();pick(finish());
  // Old imported players can lack a starter claim after retiring their last pet.
  const prior=profile();
  db.prepare('DELETE FROM claims WHERE account=? AND claim=?').run(account,'starter-spirit');
  const empty=profile();empty.inventory.spirits=[];empty.spirit=null;empty.spiritInstance=null;
  persist(empty);
  assert.equal(gifts().needsStarter,true);assert.throws(()=>claim(ask(gifts())),{code:'SPIRIT_GIFT_STARTER'});
  assert.equal(read().canChooseStarter,true);assert.equal(gifts().pending,1);
  persist({...prior,coins:1_000_000_000});
  assert.throws(()=>claim(ask(gifts(),'coins')),{code:'SPIRIT_GIFT_COINS'});
  const b=ask(gifts());
  db.exec(`CREATE TRIGGER stop_save BEFORE UPDATE ON users BEGIN SELECT RAISE(ABORT,'stop gift save'); END;`);
  assert.throws(()=>claim(b),/stop gift save/);
  assert.equal(gifts().pending,1);assert.equal(gifts().latest,null);assert.equal(read().eggs.length,0);
  db.exec('DROP TRIGGER stop_save');
  const paid=claim(b),changes=()=>db.prepare('SELECT total_changes() AS n').get().n,count=changes();
  assert.equal(paid.replayed,false);assert.equal(paid.receipt.coinsAfter,1_000_000_000);
  assert.equal(claim(b).replayed,true);assert.deepEqual(gifts(b.fightId).checked,paid.receipt);
  assert.equal(changes(),count);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM claims WHERE account=? AND claim=?').get(account,'starter-spirit').n,0);
});

test('试炼通关加赠 · 胜局和原箱写入中断不留下资格或假开箱，原回合仅成功一次',t=>{
  // The failed transaction rolls back both combatants, not the random source.
  // Replay the same hit at both damage bounds, with separate in-memory stores.
  for(const random of [(min,max)=>max===undefined?0:min,(min,max)=>(max??min)-1]){
    const {db,four,open,act,read,pick,gifts,tick,claim}=memory(t,random);
    four();let f=open(),last;
    db.exec(`CREATE TRIGGER stop_win BEFORE UPDATE ON spirit_state
      WHEN json_extract(NEW.data,'$.course.cleared')=5 BEGIN SELECT RAISE(ABORT,'stop win'); END;`);
    while(f.status==='active'){
      last={action:'fightTurn',fightId:f.fightId,move:'element',expectedTurn:f.turn};
      try{f=act(last).spirits.fight;}catch(e){assert.match(e.message,/stop win/);break;}
    }
    const afterAbort=read();
    assert.equal(afterAbort.fight.status,'active');assert.equal(afterAbort.course.compass.count,4);
    assert.deepEqual(afterAbort.fight,f);
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM spirit_course_gifts').get().n,0);
    db.exec('DROP TRIGGER stop_win');
    const win=act(last).spirits.fight;assert.equal(win.status,'won');
    db.exec(`CREATE TRIGGER stop_box BEFORE UPDATE ON spirit_state
      WHEN json_extract(NEW.data,'$.courseOpened.stage')=5 BEGIN SELECT RAISE(ABORT,'stop box'); END;`);
    assert.throws(()=>pick(win),/stop box/);
    assert.equal(gifts().waiting.remaining,1);assert.equal(gifts().pending,0);
    db.exec('DROP TRIGGER stop_box');
    pick(win);const b=ask(gifts(),'coins');tick(-1);
    assert.throws(()=>claim(b),{code:'SPIRIT_GIFT_STALE'});
    tick(1);assert.equal(claim(b).replayed,false);assert.equal(gifts().pending,0);
  }
});
