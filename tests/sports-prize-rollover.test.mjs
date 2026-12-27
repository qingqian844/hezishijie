import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {Readable} from 'node:stream';
import {createApi} from '../server/api.mjs';
import {createStore} from '../server/store.mjs';
import {SPORTS_WEEK as week} from '../server/sports-season.mjs';

const day=86400000,first=Date.parse('2012-08-09T00:00:00+08:00'),second=first+week,third=second+week;

// 全部使用内存用户。成绩来自实际操作，不直接填写奖杯榜、资格或收据。
function season(t){
  let clock=first+60000,serial=7512406;
  const now=()=>clock,actors=new Map();
  const store=createStore({filename:':memory:',now,accountNumber:()=>String(++serial),
    getLiveActor:(a,ctx)=>actors.get(a)?.sessionId===ctx?.sessionId?actors.get(a):null});
  t.after(()=>store.close());
  const api=createApi({store,now,rateLimits:false});
  const at=time=>{assert.ok(time>=clock);clock=time;};
  const {account}=store.createUser({name:'晴日飞羽',passwordHash:'scrypt$isolated-sports-rollover'});
  let session;
  function visit(scene='1',server=1){
    const owner=scene==='mushroom1'?account:'';
    store.savePosition(account,{scene,server,visitOwner:owner});
    actors.set(account,{account,scene,server,owner,sessionId:session.sessionId});
  }
  function login(){session=store.createSession(account);visit();}
  login();
  const read=()=>store.getSports(account,session).sports;
  const claim=(kind,week)=>({action:'claim',kind,week,ticket:read().ticket,requestId:randomUUID()});
  const profile=()=>store.getProfile(account);
  const wallet=()=>store.getBoxCrystals(account).boxCrystals;
  const eggs=()=>store.getSpirits(account).spirits.eggs;
  const themes=()=>store.getHome(account).home.themeInventory;
  const {questions,ticket}=read(),answers=questions.map(q=>q.teams.indexOf(0));
  const team=store.sportsAction(account,{action:'join',ticket,answers,requestId:randomUUID()},session).sports.team;
  // 直接调用路由处理器，不监听端口。跨周保留同会话、同站台和原场景。
  async function send(body,expected=200,path='sports/action',duringRead){
    assert.ok(now()<session.expiresAt);
    const data=Buffer.from(JSON.stringify(body)),host='local.invalid';
    async function* chunks(){
      yield data.subarray(0,1);
      duringRead?.();
      yield data.subarray(1);
    }
    const req=Readable.from(chunks());
    Object.assign(req,{method:'POST',url:'/api/'+path,socket:{remoteAddress:'127.0.0.1'},
      headers:{host,origin:'http://'+host,'content-type':'application/json','content-length':String(data.length),
        cookie:'box_session='+session.token}});
    let status,result;
    await api(req,{writeHead(code){status=code;},end(value){result=JSON.parse(value);this.writableEnded=true;}});
    assert.equal(expected===200?status:result.code,expected,result.message);
    if(expected!==200)assert.equal(status,409);
    return result;
  }
  const starter=duringRead=>send({id:'dropBaby'},200,'spirits/egg',duringRead);
  function craft(pieceId){
    visit('mushroom1');
    const modelId='32000027',home=body=>store.homeAction(account,body,session);
    const day=store.getHome(account).home.workshop.day;
    for(const pieceId of ['30010296','30010293'])home({action:'collectModel',modelId,pieceId,room:'mushroom1',day});
    const {receipt}=home({action:'craftModel',requestId:randomUUID(),modelId,pieceId,version:'local-pattern-v1'});
    assert.equal(receipt.sports.kind,'craft');visit();return receipt.sports;
  }
  function tower(skip=false){
    const act=(action,args)=>store.kuntaAction(account,{action,requestId:randomUUID(),...args},session);
    visit('midao');store.yinweiMissionAction(account,{action:'guard',missionId:1});
    act('enroll',{expectedRevision:0});visit('tower1F');
    const targetId=1000;
    let b=act('startTower',{targetId,expectedRevision:store.getKunta(account).kunta.revision}).kunta.tower;
    if(skip){
      const {revision}=store.getKunta(account).kunta;
      b=act('skipTower',{targetId,battleId:b.id,turn:b.turn,expectedRevision:revision}).kunta.tower;
      assert.equal(b.status,'won');visit();return b.receipt.sports;
    }
    while(b.status==='active'){
      assert.ok(b.turn<60);clock+=401;
      b=act('towerTurn',{targetId,battleId:b.id,move:'attack',turn:b.turn}).kunta.tower;
    }
    assert.equal(b.receipt.sports.kind,'rush');visit();return b.receipt.sports;
  }
  return {read,claim,send,at,login,visit,starter,profile,wallet,eggs,themes,craft,tower,team};
}


async function verifyOld(h,body,receipt){
  const check=await h.send(body);
  for(const key of ['action','ticket','week','requestId','kind'])assert.equal(receipt[key],body[key]);
  assert.equal(check.replayed,true);
  assert.deepEqual(check.receipt,receipt);
  assert.equal(check.profile.coins,h.profile().coins);
  assert.equal(check.sports.prizes.last.week,second);
  assert.equal(check.sports.finale.week,second);
  if(!receipt.changed)assert.deepEqual(check.boxCrystals,h.wallet());
  return check;
}

test('领奖台 · 只有第五季一金，车站选初始蛋即能领奖，跨周核对旧礼不占新周双冠',async t=>{
  const h=season(t);
  h.at(first+day);
  const rush=h.tower();
  h.at(second);
  const v=h.read();
  assert.deepEqual(v.wings.last.matches[0].me,{points:rush.amount,rank:1,plays:1});
  assert.deepEqual(v.cups.last.board[0],{id:h.team,cups:[1,0,0],rank:1});
  assert.deepEqual(v.cups.last.winners,[h.team]);assert.deepEqual(v.season.last.winners,[]);
  assert.deepEqual(v.finale,{week:first,eligible:true,needsStarter:true,claimed:false,via:null});
  assert.equal(v.prizes.last.entered,false);
  assert.ok(v.prizes.last.awards.every(x=>!x.claimed&&x.amount===0));
  assert.deepEqual(v.prizes.last.champion,{eligible:false,claimed:false,needsStarter:false});
  h.at(second+60000);h.login();h.craft('30010296');
  h.at(third-1);
  const before=h.profile().coins,wallet=h.wallet(),finale=h.claim('finale',first);
  for(const [kind,error] of [['wheel','SPORTS_PLAY'],['craft','SPORTS_RANK'],['champion','SPORTS_WINNER']])
    await h.send(h.claim(kind,first),error);
  await h.send(finale,'SPORTS_CHOOSE_STARTER');
  assert.equal(h.eggs().length,0);assert.equal(h.themes().length,0);
  // 在车站与 local-companions 的非小屋分支一致，不需先等五秒或孵化。
  const {egg}=await h.starter();
  assert.ok(egg.starter&&egg.readyAt>third);
  assert.deepEqual(h.read().finale,{...v.finale,needsStarter:false});
  assert.equal(h.profile().coins,before);assert.equal(h.eggs().length,1);
  const won=await h.send(finale),r=won.receipt;
  assert.equal(won.replayed,false);assert.equal(won.profile.athlete.equipped,false);
  assert.deepEqual([r.week,r.kind,r.createdAt,r.team,r.coinsBefore,r.coinsAfter,r.changed],
    [first,'finale',third-1,h.team,before,before+10000,true]);
  assert.deepEqual([r.title,r.species,r.themeId],['奥运健将','iceBeard','local-ice']);
  assert.ok(h.eggs().some(x=>x.eggId===r.eggId&&x.id===r.species&&!x.starter));
  assert.ok(h.themes().some(x=>x.id===r.copyId&&x.themeId===r.themeId&&x.gift==='champion'));
  assert.equal(won.sports.finale.via,'finale');
  assert.equal(won.sports.prizes.last.champion.claimed,false);

  h.at(third);
  const check=await verifyOld(h,finale,r);
  assert.deepEqual(check.sports.finale,{week:second,eligible:true,needsStarter:false,claimed:false,via:null});
  assert.deepEqual(check.sports.prizes.last.champion,{eligible:true,claimed:false,needsStarter:false});
  await h.send({...finale,week:second},'SPORTS_REUSE');
  await h.send(h.claim('finale',first),'SPORTS_EXPIRED');
  const next=await h.send(h.claim('champion',second));
  assert.equal(next.replayed,false);
  assert.notEqual(next.receipt.eggId,r.eggId);assert.notEqual(next.receipt.copyId,r.copyId);
  assert.equal(next.sports.finale.via,'champion');
  assert.ok(next.sports.finale.claimed&&next.sports.prizes.last.champion.claimed);
  await h.send(h.claim('finale',second),'SPORTS_CLAIMED');
  const again=await verifyOld(h,finale,r);
  assert.equal(again.profile.coins,before+20000);
  assert.equal(again.sports.finale.via,'champion');assert.equal(again.receipt.kind,'finale');
  assert.equal(h.themes().length,2);assert.equal(h.eggs().length,3);
  assert.deepEqual(h.wallet(),wallet);
});

test('领奖台 · 上周转盘和打造盒晶刚跨周可核单，随后消费及再抽奖只更新当前钱包',async t=>{
  const h=season(t);
  h.craft('30010296');
  h.at(second+60000);h.login();h.craft('30010293');
  h.at(third-1);
  const rank=h.claim('craft',first),spin=h.claim('wheel',first);
  const {receipt:a}=await h.send(rank),{receipt:b,sports}=await h.send(spin);
  assert.deepEqual([a.week,a.rank,a.amount,a.balanceBefore,a.balanceAfter,a.walletRevision,a.changed],
    [first,1,3,0,3,1,false]);
  assert.equal(b.slot,sports.prizes.last.slot);
  assert.deepEqual([b.amount,b.balanceBefore,b.balanceAfter,b.walletRevision,b.createdAt,b.changed],
    [sports.prizes.wheel[b.slot].amount,3,3+b.amount,2,third-1,false]);

  h.at(third);
  const old=await verifyOld(h,spin,b),craft=await verifyOld(h,rank,a);
  assert.equal(old.boxCrystals.balance,b.balanceAfter);
  assert.equal(craft.boxCrystals.revision,2);
  assert.equal(old.sports.prizes.last.slot,null);
  assert.ok(old.sports.prizes.last.entered);
  assert.deepEqual(craft.sports.prizes.last.awards.find(x=>x.id==='craft'),{id:'craft',amount:3,claimed:false});
  await h.send({...spin,week:second},'SPORTS_REUSE');
  await h.send(h.claim('wheel',first),'SPORTS_EXPIRED');
  h.visit('1',2);await h.send(spin,'SPORTS_STALE');h.visit();
  // 真实塔战跳过耗两盒晶，核单时当前余额可以低于当初的结算余额。
  assert.equal(h.tower(true),undefined);
  const spent=await verifyOld(h,spin,b);
  assert.deepEqual([spent.boxCrystals.revision,spent.boxCrystals.balance],[3,b.balanceAfter-2]);
  const draw=await h.send(h.claim('wheel',second));
  const award=await h.send(h.claim('craft',second));
  assert.equal(draw.receipt.walletRevision,4);
  assert.equal(draw.receipt.amount,draw.sports.prizes.wheel[draw.receipt.slot].amount);
  assert.equal(award.receipt.walletRevision,5);
  const balance=b.balanceAfter-2+draw.receipt.amount+3;
  for(const [body,receipt] of [[spin,b],[rank,a]]){
    const result=await verifyOld(h,body,receipt);
    assert.deepEqual([result.boxCrystals.balance,result.boxCrystals.revision],[balance,5]);
    const current=result.sports.prizes.last;
    // 两次抽签可以落在同一格，不把格子恰巧不同当成通过条件。
    assert.equal(current.slot,draw.receipt.slot);
    assert.ok(current.awards.find(x=>x.id==='craft').claimed);
    assert.ok(current.champion.needsStarter&&result.sports.finale.needsStarter);
    assert.ok(!current.champion.claimed&&!result.sports.finale.claimed);
    await h.send(h.claim(body.kind,second),'SPORTS_CLAIMED');
  }
  // 仍是本人、同站、同地，重新登录也不能把旧流水套到新的入场票。
  h.login();await h.send(spin,'SPORTS_STALE');
  await h.send({...spin,ticket:h.read().ticket},'SPORTS_REUSE');
  assert.deepEqual([h.wallet().balance,h.wallet().revision],[balance,5]);
});

test('领奖台 · 选蛋请求读到一半跨周，之前未成功的首季冠军礼过期，不能改领新奖',async t=>{
  const h=season(t);
  h.craft('30010296');
  h.at(second+60000);h.login();h.at(second+day);h.tower();
  h.at(third-1);
  const old=h.claim('champion',first),coins=h.profile().coins;
  assert.ok(h.read().prizes.last.champion.needsStarter&&h.read().finale.needsStarter);
  await h.send(old,'SPORTS_CHOOSE_STARTER');
  const chosen=await h.starter(()=>h.at(third));
  assert.equal(chosen.egg.startedAt,third);
  await h.send(old,'SPORTS_EXPIRED');
  const v=h.read();
  assert.equal(v.prizes.last.champion.eligible,false);
  assert.deepEqual(v.finale,{week:second,eligible:true,needsStarter:false,claimed:false,via:null});
  assert.equal(h.profile().coins,coins);assert.equal(h.eggs().length,1);assert.equal(h.themes().length,0);
  await h.send(h.claim('champion',second),'SPORTS_WINNER');
  const current=await h.send(h.claim('finale',second));
  assert.equal(current.receipt.coinsAfter,coins+10000);
  assert.equal(current.sports.finale.via,'finale');
  assert.equal(h.eggs().length,2);assert.equal(h.themes().length,1);
});

test('领奖台 · 首季入口合领，跨周空榜仍可核当初的收据，当前盒币能低于旧单',async t=>{
  const h=season(t);
  h.craft('30010296');
  h.at(second+60000);h.login();
  await h.starter();
  h.at(third-1);
  const champion=h.claim('champion',first);
  const won=await h.send(champion);
  assert.equal(won.sports.finale.via,'champion');
  await h.send(h.claim('finale',first),'SPORTS_CLAIMED');
  const rank=h.claim('craft',first),{receipt}=await h.send(rank);
  await h.send({requestId:randomUUID(),coinsPerCrystal:1000,quantity:1},200,'box-crystals/exchange');
  const during=await h.send(champion,200,'sports/action',()=>h.at(third));
  assert.ok(during.replayed);
  assert.deepEqual(during.receipt,won.receipt);
  assert.deepEqual(during.sports.finale,{week:second,eligible:false,claimed:false,needsStarter:false,via:null});
  assert.equal(during.profile.coins,won.receipt.coinsAfter-1000);
  const old=await verifyOld(h,rank,receipt);
  assert.deepEqual([old.receipt.rank,old.receipt.amount,old.boxCrystals.balance],[1,3,4]);
  assert.ok(old.sports.prizes.last.awards.every(x=>!x.amount&&!x.claimed));
  assert.equal(old.sports.prizes.last.champion.eligible,false);
  await h.send(h.claim('champion',second),'SPORTS_WINNER');
  await h.send(h.claim('finale',second),'SPORTS_WINNER');
  assert.equal(h.eggs().length,2);assert.equal(h.themes().length,1);
});
