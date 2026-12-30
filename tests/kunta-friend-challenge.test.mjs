import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {Readable} from 'node:stream';
import {DatabaseSync} from 'node:sqlite';
import {createStore,defaultProfile} from '../server/store.mjs';
import {createApi} from '../server/api.mjs';
import {friendChallengeCount} from '../server/kunta-medals.mjs';
import {expeditionStages} from '../server/expedition-catalog.mjs';
import {createKuntaStore} from '../server/kunta-store.mjs';
import {createSparring} from '../server/kunta-sparring.mjs';

const day=86400000,room='meditationRoom';
const medals=['牛刀小试','磨刀擦枪','越战越勇','坚甲利兵'];
const id=n=>'challenge-friend-'+n;
const prize={itemId:'relic:61020038',name:'沙葫芦',amount:10,orders:150,
  tonicId:'60040006',tonic:'苦石莲',quantity:5};

function dojo(t,{wings=false}={}){
  let clock=Date.parse('2026-12-10T03:00:00Z'),serial=7201000,paused=false;
  const now=()=>clock,actors=new Map(),tick=(ms=1)=>clock+=ms;
  const store=createStore({filename:':memory:',now,accountNumber:()=>String(++serial),
    isDeploymentDraining:()=>paused,getLiveActor:(a,c)=>actors.get(a)?.sessionId===c?.sessionId?actors.get(a):null});
  t.after(()=>store.close());
  function player(name,join=false){
    const {account}=store.createUser({name,passwordHash:'scrypt$test-challenge'}),ctx=store.createSession(account);
    function visit(scene=room,server=1){
      store.savePosition(account,{scene,server,visitOwner:''});
      actors.set(account,{scene,server,sessionId:ctx.sessionId});
    }
    function login(server=1){
      Object.assign(ctx,store.createSession(account));
      visit(room,server);
    }
    const act=b=>store.kuntaAction(account,b,ctx);
    const profile=()=>store.getProfile(account);
    const state=()=>store.getKunta(account,ctx).kunta;
    const sports=()=>store.getSports(account,ctx).sports;
    if(join){
      visit('1');
      store.sportsAction(account,{action:'join',answers:[3,2,1],ticket:sports().ticket,requestId:randomUUID()},ctx);
    }
    visit('midao');
    store.yinweiMissionAction(account,{action:'guard',missionId:1},ctx);
    act({action:'enroll',expectedRevision:0,requestId:randomUUID()});
    visit();
    function prepare(peer,mode='challenge'){
      const target=peer.account,{day,venue}=store.getSparring(account,{target,tab:'friends'}).visit;
      const rival=mode==='recruit'&&venue.holder?venue.holder:venue;
      return {action:'spar',mode,day,server:profile().server,target,opponent:rival.account,
        expectedRevision:state().revision,opponentRevision:rival.kunta.revision,requestId:randomUUID()};
    }
    const wall=()=>store.getMedals(account,ctx).wall;
    const rows=(group=1)=>wall().rows.filter(m=>m.source==='challenge').slice((group-1)*4,group*4);
    const medal=(n,action='claim')=>({action,id:id(n),ticket:wall().ticket,requestId:randomUUID()});
    const take=b=>store.medalsAction(account,b,ctx);
    const page=()=>store.getAchievements(account,ctx).achievements;
    const group=()=>page().challenge;
    function collect(){
      const {server,scene,challenge}=page();
      return {action:'collect',id:'friends',ticket:challenge.ticket,confirmed:true,requestId:randomUUID(),server,scene};
    }
    const send=b=>store.achievementAction(account,b,ctx);
    return {account,ctx,visit,login,act,profile,state,sports,prepare,wall,rows,medal,take,page,group,collect,send};
  }
  const a=player('葫芦隐卫',wings),b=player('石莲隐卫');
  const friends=(other=b)=>store.respondFriend(other.account,store.requestFriend(a.account,other.account).request.id,'accept');
  const api=createApi({store,now,rateLimits:false});
  async function post(who,body){
    const bytes=Buffer.from(JSON.stringify(body));
    const req=Object.assign(Readable.from([bytes]),{url:'/api/achievements/action',method:'POST',
      socket:{remoteAddress:'127.0.0.1'},headers:{host:'local.invalid',origin:'http://local.invalid',
        'content-type':'application/json','content-length':String(bytes.length),cookie:'box_session='+who.ctx.token}});
    let status,data;
    await api(req,{writeHead(n){status=n;},end(b){data=JSON.parse(b);this.writableEnded=true;}});
    return {status,...data};
  }
  return {a,b,player,friends,post,store,actors,tick,pause:v=>paused=v};
}

test('挑战好友 · 原试炼五组不动，按真实结算跨日累积，领奖两次确认，装备和喝药后只查原单',async t=>{
  const {a,b,store,friends,tick,post,pause}=dojo(t);
  friends();
  const trials=a.page().groups;
  assert.deepEqual(trials.map(g=>g.id),['school','swamp','desert','sea','hero']);
  assert.deepEqual(a.group().reward,prize);
  assert.deepEqual(a.rows().map(m=>[m.id,m.name,m.required]),
    medals.map((name,i)=>[id(i+1),name+'勋章',i+1]));
  for(let n=1;n<=4;n++){
    if(n>1){tick(day);a.login(n);}
    const early=a.medal(n);
    assert.throws(()=>a.take(early),{code:'MEDAL_CLAIM'});
    const cmd=a.prepare(b),saved=b.profile(),battle=a.act(cmd);
    assert.equal(battle.replayed,false);
    assert.ok(['won','lost'].includes(battle.sparring.outcome));
    assert.equal(battle.growth.sports,undefined);
    assert.equal(a.act(cmd).replayed,true);
    assert.throws(()=>a.act(a.prepare(b)),{code:'KUNTA_VISIT_PLAYED'});
    assert.equal(b.group().needs[0].count,0);
    assert.deepEqual(b.profile(),saved);
    assert.throws(()=>a.take(early),{code:'MEDAL_STALE'});
    const rows=a.rows();
    assert.equal(rows.length,4);
    assert.ok(rows.every(m=>m.count===n&&m.eligible===(m.required<=n)&&!m.owned));
    assert.deepEqual(a.group().needs,rows.map(({source,rule,...need})=>need));
    assert.equal(a.group().ticket,undefined);
  }
  const missing={...a.collect(),ticket:'e'.repeat(32)};
  assert.throws(()=>a.send(missing),{code:'ACHIEVEMENT_MEDALS'});
  for(const n of [4,1,3,2]){
    assert.equal(a.group().ready,false);
    const cmd=a.medal(n),out=a.take(cmd);
    assert.equal(out.replayed,false);
    assert.deepEqual(a.take(cmd).receipt,out.receipt);
    assert.throws(()=>a.take(a.medal(n)),{code:'MEDAL_CLAIM'});
  }
  a.take(a.medal(2,'wear'));
  assert.equal(a.group().ready,true);
  assert.deepEqual(a.page().groups,trials);
  const first=a.collect();
  assert.throws(()=>a.send({...first,confirmed:false}),{code:'ACHIEVEMENT_FORM'});
  assert.throws(()=>a.send({...first,reward:prize}),{code:'ACHIEVEMENT_FORM'});
  assert.throws(()=>a.send({...first,ticket:'e'.repeat(32)}),{code:'ACHIEVEMENT_STALE'});
  a.visit(room,5);
  assert.throws(()=>a.send(first),{code:'ACHIEVEMENT_PLACE'});
  const cmd=a.collect();
  assert.throws(()=>b.send({...cmd,server:1}),{code:'ACHIEVEMENT_MEDALS'});
  pause(true);assert.throws(()=>a.send(cmd),{code:'ACHIEVEMENT_PAUSE'});pause(false);
  const prior=a.profile(),k=a.state();
  const results=await Promise.all([post(a,cmd),post(a,cmd),post(a,{...cmd,requestId:randomUUID()})]);
  assert.equal(results.filter(r=>r.replayed===false).length,1);
  const paid=results.find(r=>r.replayed===false);
  assert.deepEqual(results.find(r=>r.replayed===true).receipt,paid.receipt);
  assert.equal(results.find(r=>r.status===409).code,'ACHIEVEMENT_TAKEN');
  assert.deepEqual(paid.receipt.reward,prize);
  assert.deepEqual([paid.receipt.before,paid.receipt.after],[k.secretOrders,k.secretOrders+150]);
  assert.deepEqual(a.group().receipt,paid.receipt);
  assert.equal(a.group().ready,false);
  assert.equal(a.group().ticket,undefined);
  assert.equal(b.group().receipt,undefined);
  assert.equal(a.wall().worn,id(2));
  assert.deepEqual(a.profile().inventory.medals,prior.inventory.medals);
  assert.equal(a.profile().coins,prior.coins);
  assert.equal(a.state().secretOrders,k.secretOrders+150);
  assert.equal(a.state().totalXp,k.totalXp);
  assert.equal(a.state().bag.length,k.bag.length+10);
  const relics=a.state().bag.filter(r=>r.itemId===prize.itemId);
  assert.equal(new Set(relics.map(r=>r.instanceId)).size,10);
  assert.deepEqual(a.profile().inventory.items.slice(-5),Array.from({length:5},()=>[prize.tonic,prize.tonicId,3]));
  const use=body=>a.act({requestId:randomUUID(),expectedRevision:a.state().revision,...body});
  const equip=()=>use({action:'equip',slot:'talisman',instanceId:relics[0].instanceId});
  assert.throws(equip,{code:'KUNTA_ITEM_LEVEL'});
  const tonic=use({action:'useTonic',itemId:prize.tonicId});
  assert.ok(tonic.trainingReceipt.energyAdded>0&&tonic.trainingReceipt.energyAdded<=30);
  tick(day);a.login(5);
  const resumed=a.send(cmd);
  assert.equal(resumed.replayed,true);
  assert.deepEqual(resumed.receipt,paid.receipt);
  assert.equal(resumed.profile.inventory.items.filter(r=>r[1]===prize.tonicId).length,4);
  assert.equal(a.state().bag.length,k.bag.length+10);
  assert.throws(()=>a.send({...cmd,id:'school'}),{code:'ACHIEVEMENT_REUSED'});
  for(let n=0;a.state().level<8;n++){
    assert.ok(n<22);
    tick(day);a.login(5);
    a.act(a.prepare(b));
  }
  equip();
  assert.equal(a.state().loadout.talisman.name,prize.name);
  assert.equal(a.group().needs[0].count,4);
  assert.throws(()=>a.send({...cmd,requestId:randomUUID()}),{code:'ACHIEVEMENT_TAKEN'});
  assert.equal(store.getPublicPlayer(b.account,a.account).user.progress.medals.filter(m=>m.id.startsWith('challenge-')).length,4);
});

test('挑战好友 · 只认结算时的好友，删除、重加、屏蔽和原单不改历史，翼数仍按第五季实绩',t=>{
  const {a,b,player,store,friends,tick}=dojo(t,{wings:true});
  const c=player('武林新秀'),d=player('练武伙伴');
  const count=()=>a.group().needs[0].count;
  const score=()=>a.sports().wings.now.matches.find(m=>m.id==='rush').me;
  friends();friends(c);friends(d);tick(day);
  const left=a.prepare(b);
  store.removeFriend(a.account,b.account);
  const stranger=a.act(left);
  assert.equal(count(),0);
  assert.equal(stranger.growth.sports.source,'spar:'+stranger.sparring.id);
  assert.equal(score().points,stranger.growth.xpAdded/10);
  friends();
  assert.equal(a.act(left).replayed,true);
  assert.equal(count(),0);
  const declined=a.prepare(d);
  store.blockFriend(d.account,a.account);
  assert.throws(()=>a.act(declined),{code:'KUNTA_VISIT_UNAVAILABLE'});
  assert.equal(count(),0);
  const good=a.prepare(c);
  assert.throws(()=>a.act({...good,friendChallenge:true}));
  const fight=a.act(good);
  assert.equal(count(),1);
  assert.equal(c.rows()[0].count,0);
  assert.equal(fight.growth.sports.amount,fight.growth.xpAdded/10);
  const original=score();
  assert.equal(original.plays,2);
  assert.equal(original.points,(stranger.growth.xpAdded+fight.growth.xpAdded)/10);
  const recruit=a.act(a.prepare(b,'recruit'));
  assert.equal(recruit.growth.sports,undefined);
  assert.equal(count(),1);
  store.removeFriend(a.account,c.account);
  assert.equal(a.act(good).replayed,true);
  assert.equal(count(),1);
  a.take(a.medal(1));
  assert.deepEqual(score(),original);
  assert.equal(b.rows()[0].count,0);
  tick(day*7);a.login(20);
  assert.equal(a.rows()[0].owned,true);
  assert.equal(count(),1);
  assert.equal(score().points,0);
});

test('挑战好友 · 一天四名不同好友可集齐，演示、陌生人和回看不积章，进度不对外公开',t=>{
  const {a,b,store,friends,player,tick}=dojo(t);
  a.visit('midao');
  let battle=a.act({action:'startPractice',expectedRevision:a.state().revision,requestId:randomUUID()}).kunta.practice;
  while(battle.status==='active'){
    assert.ok(battle.turn<60);tick(401);
    battle=a.act({action:'turn',battleId:battle.id,turn:battle.turn,move:'attack',requestId:randomUUID()}).kunta.practice;
  }
  a.visit();
  assert.equal(a.rows()[0].count,0);
  const peers=[b,...['学徒甲','学徒乙','学徒丙'].map(n=>player(n))];
  for(const peer of peers){
    friends(peer);
    const cmd=a.prepare(peer);
    a.act(cmd);
    a.act(cmd);
    assert.equal(peer.group().needs[0].count,0);
  }
  assert.ok(a.rows().every(m=>m.count===4&&m.eligible&&!m.owned));
  assert.equal(a.group().ready,false);
  const other=store.getPublicPlayer(b.account,a.account);
  assert.doesNotMatch(JSON.stringify(other),/challenge-friend-|friendChallenge/);
  assert.throws(()=>a.send({...a.collect(),ticket:'0'.repeat(32)}),{code:'ACHIEVEMENT_MEDALS'});
});

test('挑战好友第二组 · 首组四局直接接续，周五挑战与重放、两组原单、辅助装备与枸杞',async t=>{
  const {a,b,friends,post,store,tick,pause}=dojo(t,{wings:true});
  friends();
  const combo=()=>a.page().challengeMore[0],claims=()=>a.wall().rows.filter(v=>v.source==='challenge');
  const names=['百战不跆','身经百战','无往不利','好战之徒'];
  const expected={itemId:'relic:61020037',name:'狼头喇叭',amount:10,orders:150,
    tonicId:'60040011',tonic:'枸杞',quantity:5};
  const score=()=>a.sports().wings.now.matches.find(m=>m.id==='rush').me;
  assert.equal(a.page().challengeMore.length,3);assert.equal(combo().id,'friends2');
  assert.deepEqual(combo().reward,expected);
  assert.deepEqual(claims().map(r=>r.id),Array.from({length:16},(_,n)=>id(n+1)));
  assert.deepEqual(a.rows(2).map(r=>[r.name,r.required]),names.map((name,i)=>[name+'勋章',i+5]));
  let oldCmd,oldReceipt;
  for(let n=1;n<=8;n++){
    tick(day);a.login(n);
    const early=a.medal(n);
    assert.throws(()=>a.take(early),{code:'MEDAL_CLAIM'});
    const cmd=a.prepare(b),result=a.act(cmd);
    if(n===8){
      assert.equal(result.growth.sports.amount,result.growth.xpAdded/10);
      assert.equal(score().plays,1);assert.equal(score().points,result.growth.sports.amount);
    }
    const before=score();
    assert.equal(a.act(cmd).replayed,true);assert.deepEqual(score(),before);
    assert.throws(()=>a.take(early),{code:'MEDAL_STALE'});
    assert.ok(a.rows().every(row=>row.count===Math.min(n,4)));
    assert.ok(a.rows(2).every(row=>row.count===n&&row.eligible===(n>=row.required)&&!row.owned));
    assert.deepEqual(combo().needs,a.rows(2).map(({rule,source,...m})=>m));
    assert.equal(combo().ready,false);assert.equal(combo().ticket,undefined);
    assert.ok(b.rows(2).every(row=>!row.count));
    if(n===4){
      for(const i of [3,1,4,2])a.take(a.medal(i));
      oldCmd=a.collect();oldReceipt=a.send(oldCmd).receipt;
    }
    if(n>=4)assert.deepEqual(a.group().receipt,oldReceipt);
  }
  const prior=score();
  for(const n of [8,5,7,6]){
    const claim=a.medal(n),paid=a.take(claim);
    assert.equal(a.take(claim).replayed,true);assert.equal(paid.replayed,false);
    assert.throws(()=>a.take(a.medal(n)),{code:'MEDAL_CLAIM'});
  }
  a.take(a.medal(5,'wear'));assert.equal(a.wall().worn,id(5));
  assert.deepEqual(score(),prior);
  const request={...a.collect(),id:'friends2',ticket:combo().ticket};
  assert.throws(()=>a.send({...request,requestId:oldCmd.requestId}),{code:'ACHIEVEMENT_REUSED'});
  assert.throws(()=>a.send({...request,ticket:oldCmd.ticket}),{code:'ACHIEVEMENT_STALE'});
  assert.throws(()=>a.send({...request,id:'friends3'}),{code:'ACHIEVEMENT_MEDALS'});
  assert.throws(()=>a.send({...request,confirmed:false}),{code:'ACHIEVEMENT_FORM'});
  assert.throws(()=>a.send({...request,reward:expected}),{code:'ACHIEVEMENT_FORM'});
  assert.throws(()=>b.send({...request,server:1}),{code:'ACHIEVEMENT_MEDALS'});
  pause(true);assert.throws(()=>a.send(request),{code:'ACHIEVEMENT_PAUSE'});pause(false);
  const before=a.state(),profile=a.profile();
  const results=await Promise.all([post(a,request),post(a,request),post(a,{...request,requestId:randomUUID()})]);
  assert.equal(results.filter(v=>v.replayed===false).length,1);
  const second=results.find(v=>v.replayed===false).receipt;
  assert.deepEqual(results.find(v=>v.replayed===true).receipt,second);
  assert.equal(results.find(v=>v.status===409).code,'ACHIEVEMENT_TAKEN');
  assert.deepEqual(combo().receipt,second);assert.deepEqual(second.reward,expected);
  assert.deepEqual(a.group().receipt,oldReceipt);assert.deepEqual(score(),prior);
  assert.equal(a.state().totalXp,before.totalXp);assert.equal(a.state().secretOrders,before.secretOrders+150);
  assert.equal(a.profile().coins,profile.coins);assert.deepEqual(a.profile().inventory.medals,profile.inventory.medals);
  assert.deepEqual(a.profile().inventory.items.slice(-5),Array(5).fill(['枸杞','60040011',3]));
  const relics=a.state().bag.filter(r=>r.itemId===expected.itemId);
  assert.equal(relics.length,10);assert.equal(new Set(relics.map(r=>r.instanceId)).size,10);
  const use=body=>a.act({requestId:randomUUID(),expectedRevision:a.state().revision,...body});
  const equip=()=>use({action:'equip',slot:0,instanceId:relics[0].instanceId});
  if(a.state().level<8)assert.throws(equip,{code:'KUNTA_ITEM_LEVEL'});
  const dose=use({action:'useTonic',itemId:expected.tonicId});
  assert.ok(dose.trainingReceipt.energyAdded>0&&dose.trainingReceipt.energyAdded<=40);
  a.visit(room,4);
  assert.deepEqual(a.send(oldCmd).receipt,oldReceipt);
  assert.throws(()=>a.send(request),{code:'ACHIEVEMENT_PLACE'});
  assert.deepEqual(combo().receipt,second);
  tick(day);a.login(8);
  const replay=a.send(request);assert.equal(replay.replayed,true);
  assert.deepEqual(replay.receipt,second);
  assert.equal(replay.profile.inventory.items.filter(r=>r[1]===expected.tonicId).length,4);
  for(let n=0;a.state().level<8;n++){
    assert.ok(n<22);tick(day);a.login(8);a.act(a.prepare(b));
  }
  equip();assert.equal(a.state().loadout.auxiliary[0].itemId,expected.itemId);
  assert.ok(a.rows().every(r=>r.count===4&&r.owned));assert.ok(a.rows(2).every(r=>r.count===8&&r.owned));
  assert.deepEqual(a.group().receipt,oldReceipt);assert.deepEqual(combo().receipt,second);
  assert.equal(a.wall().worn,id(5));
  const publicRows=store.getPublicPlayer(b.account,a.account).user.progress.medals;
  assert.equal(publicRows.filter(r=>r.id.startsWith('challenge-')).length,8);
  assert.ok(publicRows.find(r=>r.id===id(5)).worn);
  a.take(a.medal(5,'remove'));assert.equal(a.wall().worn,'');
});

test('挑战好友第三组 · 六位好友两天十二场，单独领四章，纪念物入普通背包，回查不重发',async t=>{
  const {a,b,player,friends,tick,post,store}=dojo(t,{wings:true});
  const peers=[b,...['交手甲','交手乙','交手丙','交手丁','交手戊'].map(name=>player(name))];
  for(const other of peers)friends(other);
  const combo=()=>a.page().challengeMore[1],names=['渐露锋芒','十战十胜','兵强马壮','精锐之师'];
  const wings=()=>a.sports().wings.now.matches.find(m=>m.id==='rush').me;
  const itemId='local:big-palm',tonicId='60040010';
  assert.equal(combo().id,'friends3');
  assert.deepEqual(a.rows(3).map(r=>[r.id,r.name,r.required]),names.map((name,i)=>[id(i+9),name+'勋章',i+9]));
  let xp=0;
  for(let n=1;n<=12;n++){
    if(n===1||n===7){tick(day);a.login(n);}
    const other=peers[(n-1)%6],cmd=a.prepare(other),r=a.act(cmd);
    xp+=r.growth.xpAdded;
    assert.equal(a.act(cmd).replayed,true);
    assert.equal(wings().points,xp/10);
    assert.ok(a.rows(3).every(row=>row.count===n&&row.eligible===(n>=row.required)&&!row.owned));
    assert.equal(other.rows(3)[0].count,0);
    assert.equal(a.group().needs[0].count,Math.min(n,4));
    assert.equal(a.page().challengeMore[0].needs[0].count,Math.min(n,8));
    assert.deepEqual(combo().needs,a.rows(3).map(({source,rule,...r})=>r));
    assert.equal(combo().ready,false);
    if(n===8)assert.throws(()=>a.take(a.medal(9)),{code:'MEDAL_CLAIM'});
  }
  const score=wings();
  assert.equal(score.plays,12);
  for(const n of [10,9,12,11]){
    const cmd=a.medal(n);
    assert.equal(a.take(cmd).replayed,false);assert.equal(a.take(cmd).replayed,true);
  }
  a.take(a.medal(10,'wear'));
  assert.equal(a.wall().worn,id(10));assert.equal(combo().ready,true);
  assert.equal(a.group().ready,false);assert.equal(a.page().challengeMore[0].ready,false);
  assert.ok(store.getPublicPlayer(b.account,a.account).user.progress.medals.some(m=>m.id===id(10)&&m.worn));
  const k=a.state(),profile=a.profile(),cmd={...a.collect(),id:'friends3',ticket:combo().ticket};
  const results=await Promise.all([post(a,cmd),post(a,cmd),post(a,{...cmd,requestId:randomUUID()})]);
  const paid=results.find(r=>r.replayed===false);
  assert.equal(results.filter(r=>r.replayed===false).length,1);
  assert.deepEqual(results.find(r=>r.replayed===true).receipt,paid.receipt);
  assert.equal(results.find(r=>r.status===409).code,'ACHIEVEMENT_TAKEN');
  assert.equal(a.state().secretOrders,k.secretOrders+150);
  assert.deepEqual(a.state().loadout,k.loadout);assert.deepEqual(a.state().bag,k.bag);
  assert.equal(a.state().totalXp,k.totalXp);assert.deepEqual(wings(),score);
  assert.deepEqual(a.profile().inventory.items,[...profile.inventory.items,
    ...Array(10).fill(['大手巴掌',itemId,3]),...Array(5).fill(['金银花',tonicId,3])]);
  assert.deepEqual(a.profile().inventory.medals,profile.inventory.medals);
  const use=itemId=>a.act({action:'useTonic',itemId,expectedRevision:a.state().revision,requestId:randomUUID()});
  assert.throws(()=>use(itemId),{code:'KUNTA_TONIC'});
  const drink=use(tonicId);
  assert.ok(drink.trainingReceipt.energyAdded>0&&drink.trainingReceipt.energyAdded<=35);
  a.visit(room,16);assert.deepEqual(combo().receipt,paid.receipt);
  assert.throws(()=>a.send(cmd),{code:'ACHIEVEMENT_PLACE'});
  a.login(7);
  const replay=a.send(cmd);
  assert.equal(replay.replayed,true);assert.deepEqual(replay.receipt,paid.receipt);
  assert.equal(replay.profile.inventory.items.filter(r=>r[1]===itemId).length,10);
  assert.equal(replay.profile.inventory.items.filter(r=>r[1]===tonicId).length,4);
  assert.deepEqual(wings(),score);a.take(a.medal(10,'remove'));assert.equal(a.wall().worn,'');
});

test('挑战好友第四组 · 四友四天十六局，战甲只给一顶，可穿脱，周五周六以外不多算第五季',async t=>{
  const {a,b,store,player,friends,tick,post}=dojo(t,{wings:true});
  const peers=[b,...['切磋甲','切磋乙','切磋丙'].map(name=>player(name))];
  for(const p of peers)friends(p);
  const four=()=>a.page().challengeMore[2],names=['百战百胜','骁勇善战','武艺超群','战无不胜'];
  const wings=()=>a.sports().wings.now.matches.find(r=>r.id==='rush').me;
  const wear=hat=>store.updateProfile(a.account,{outfit:{hat}});
  const trial=a.page().groups,hat='10373',reward={hat,name:'隐卫战甲',amount:1};
  assert.deepEqual(four().reward,reward);
  assert.equal(four().id,'friends4');
  assert.deepEqual(a.rows(4).map(r=>[r.id,r.name,r.required]),names.map((name,i)=>[id(i+13),name+'勋章',i+13]));
  assert.throws(()=>wear(hat),{code:'ITEM_NOT_OWNED'});
  let xp=0;
  for(let n=1;n<=16;n++){
    if(n>1&&n%4===1){tick(day);a.login(n);}
    const p=peers[(n-1)%4],cmd=a.prepare(p),report=a.act(cmd);
    assert.equal(report.replayed,false);assert.equal(a.act(cmd).replayed,true);
    if(n>=5&&n<=12)xp+=report.growth.xpAdded;
    assert.equal(wings().points,xp/10);
    assert.ok(a.rows(4).every(row=>row.count===n&&row.eligible===(n>=row.required)&&!row.owned));
    assert.equal(p.rows(4)[0].count,0);
    assert.deepEqual([a.group(),...a.page().challengeMore].map(g=>g.needs[0].count),[4,8,12,16].map(v=>Math.min(n,v)));
    if(n===12)assert.throws(()=>a.take(a.medal(13)),{code:'MEDAL_CLAIM'});
  }
  const score=wings();assert.equal(score.plays,8);
  for(const n of [16,14,13,15]){
    assert.equal(four().ready,false);
    const cmd=a.medal(n);a.take(cmd);assert.equal(a.take(cmd).replayed,true);
  }
  a.take(a.medal(16,'wear'));
  assert.equal(a.wall().worn,id(16));
  assert.equal(four().ready,true);
  assert.equal(a.page().groups.length,5);
  assert.deepEqual(a.page().groups,trial);
  assert.ok([a.group(),...a.page().challengeMore.slice(0,2)].every(g=>!g.ready&&!g.receipt));
  const state=a.state(),profile=a.profile(),cmd={...a.collect(),id:'friends4',ticket:four().ticket};
  const results=await Promise.all([post(a,cmd),post(a,cmd),post(a,{...cmd,requestId:randomUUID()})]);
  const paid=results.find(r=>r.replayed===false);
  assert.equal(results.filter(r=>r.replayed===false).length,1);
  assert.deepEqual(paid.receipt,{...cmd,at:paid.receipt.at,reward,hat});
  assert.deepEqual(results.find(r=>r.replayed===true).receipt,paid.receipt);
  assert.equal(results.find(r=>r.status===409).code,'ACHIEVEMENT_TAKEN');
  assert.equal(b.page().challengeMore[2].receipt,undefined);
  assert.deepEqual(a.profile().inventory,{...profile.inventory,caps:[...profile.inventory.caps,[hat,reward.name,0,'Infinity','achievement-v1']]});
  assert.equal(a.profile().revision,profile.revision+1);
  assert.deepEqual(a.profile().outfit,profile.outfit);assert.equal(a.profile().coins,profile.coins);
  assert.deepEqual(a.state(),state);assert.deepEqual(wings(),score);assert.deepEqual(a.page().groups,trial);
  assert.ok(four().owned&&!four().listed&&!four().ready&&!four().ticket);
  wear(hat);assert.equal(a.profile().outfit.hat,hat);assert.equal(a.wall().worn,id(16));
  wear('default');assert.equal(a.profile().outfit.hat,'default');
  a.visit(room,19);assert.deepEqual(four().receipt,paid.receipt);
  assert.throws(()=>a.send(cmd),{code:'ACHIEVEMENT_PLACE'});
  a.login(cmd.server);
  const replay=a.send(cmd);assert.equal(replay.replayed,true);
  assert.deepEqual(replay.receipt,paid.receipt);
  assert.equal(replay.profile.inventory.caps.filter(r=>r[0]===hat).length,1);
  assert.deepEqual(wings(),score);
  // 多窗口按同一旧余额确认不同包，首单之外需重读并重新确认。
  for(let n=1;n<=12;n++)a.take(a.medal(n));
  const available=()=>[a.group(),...a.page().challengeMore.slice(0,2)];
  const pending=available().map(g=>({...a.collect(),id:g.id,ticket:g.ticket}));
  const started=await Promise.all(pending.map(body=>post(a,body)));
  assert.equal(started.filter(r=>r.replayed===false).length,1);
  assert.equal(started.filter(r=>r.code==='ACHIEVEMENT_STALE').length,2);
  assert.equal(a.state().secretOrders,state.secretOrders+150);
  for(const body of pending){
    const g=available().find(row=>row.id===body.id);
    if(g.receipt){assert.equal(a.send(body).replayed,true);continue;}
    const current={...body,ticket:g.ticket,requestId:randomUUID()};
    assert.equal(a.send(current).replayed,false);assert.equal(a.send(current).replayed,true);
  }
  assert.equal(a.state().secretOrders,state.secretOrders+450);
  assert.equal(a.profile().inventory.items.length,profile.inventory.items.length+25);
  assert.deepEqual(a.profile().inventory.caps,replay.profile.inventory.caps);
  assert.deepEqual(four().receipt,paid.receipt);
  assert.deepEqual(a.page().groups,trial);
  assert.deepEqual(wings(),score);
});

test('挑战好友 · 老战报、收徒和反抗均不计。普通切磋发起方胜负都计进度',t=>{
  const db=new DatabaseSync(':memory:');
  t.after(()=>db.close());
  db.exec(`CREATE TABLE users(account TEXT PRIMARY KEY);
    CREATE TABLE kunta_state(account TEXT PRIMARY KEY,data TEXT);
    CREATE TABLE kunta_events(account TEXT,source_kind TEXT,source_id TEXT,payload TEXT,created_at INTEGER);
    CREATE TABLE kunta_actions(account TEXT,result TEXT);
    CREATE TABLE social_blocks(actor TEXT,target TEXT);
    CREATE TABLE friendships(account_low TEXT,account_high TEXT);`);
  const run=(q,...args)=>db.prepare(q).run(...args),one=(q,...args)=>db.prepare(q).get(...args);
  const all=(q,...args)=>db.prepare(q).all(...args);
  const a='7201001',b='7201002',time=Date.parse('2026-12-10T03:00:00Z');
  const today=Math.floor((time+28800000)/day);
  const event=(account,kind,id,payload,when)=>run('INSERT INTO kunta_events VALUES(?,?,?,?,?)',account,kind,id,JSON.stringify(payload),when).changes;
  const members=new Map();
  const actor=account=>({...defaultProfile(account,'模拟隐卫'),scene:room});
  for(const account of [a,b]){
    const stats={account,level:1,revision:1,stamina:account===a?56:1,strength:6,agility:10,totalXp:0};
    members.set(account,stats);
    run('INSERT INTO users VALUES(?)',account);
    run('INSERT INTO kunta_state VALUES(?,?)',account,JSON.stringify(stats));
  }
  run('INSERT INTO friendships VALUES(?,?)',a,b);
  const read=account=>members.get(account);
  const school=createSparring({db,one,all,run,actor,read,project:read,day:()=>today,now:()=>time,uuid:randomUUID,
    persist:()=>{},addXp:(k,xp)=>xp,event});
  function fight(from,target,mode,seat){
    return school.settle(actor(from),read(from),{target,mode,day:today,server:1,opponent:target,
      opponentRevision:1,...(seat&&{seat})}).sparring;
  }
  const prior={id:randomUUID(),mode:'challenge',target:b,opponent:b,prize:'awarded',outcome:'won'};
  event(a,'sparring','legacy',prior,time-day);
  assert.equal(friendChallengeCount(db,a),0);
  const recruited=fight(a,b,'recruit','open');
  assert.equal(recruited.titleWon,true);
  const seat='held-'+one('SELECT bond FROM kunta_mentors WHERE pupil=?',b).bond;
  const result=fight(b,a,'graduate',seat);
  assert.equal(result.school.graduated,false);
  for(const key of [a,b])assert.equal(friendChallengeCount(db,key),0);
  const lost=fight(b,a,'challenge');
  assert.equal(lost.outcome,'lost');
  assert.equal(friendChallengeCount(db,b),1);
  assert.equal(friendChallengeCount(db,a),0);
  const won=fight(a,b,'challenge');
  assert.equal(won.outcome,'won');
  assert.equal(friendChallengeCount(db,a),1);
  const proof={...prior,id:won.id,friendChallenge:true};
  event(a,'sparring','duplicate',proof,time);
  for(const diff of [{mode:'graduate'},{prize:'demo'},{outcome:'expired'},{target:a},{opponent:a},{friendChallenge:1}])
    event(a,'sparring',randomUUID(),{...proof,id:randomUUID(),...diff},time);
  assert.equal(friendChallengeCount(db,a),1);
});

test('挑战好友 · 旧勋章还需战绩，背包仅四格、密令超限、写入中断不留下部分奖励',t=>{
  const db=new DatabaseSync(':memory:'),account='7205001',ctx={sessionId:'unit'},now=()=>Date.UTC(2026,11,18);
  t.after(()=>db.close());
  db.exec('CREATE TABLE users(account TEXT PRIMARY KEY,profile TEXT)');
  const one=(q,...args)=>db.prepare(q).get(...args),run=(q,...args)=>db.prepare(q).run(...args);
  const p=defaultProfile(account,'隐卫学员');
  p.inventory.medals=[id(1),id(2),id(3),id(4)];
  run('INSERT INTO users VALUES(?,?)',account,JSON.stringify(p));
  const save=profile=>run('UPDATE users SET profile=? WHERE account=?',JSON.stringify(profile),account);
  let interrupt=false;
  const school=createKuntaStore({db,one,run,now,requireProfile:()=>JSON.parse(one('SELECT profile FROM users').profile),
    getLiveActor:()=>({scene:p.scene,server:p.server}),persist:q=>{
      save(q);
      if(interrupt)throw Error('写入中断');
    },transaction:fn=>{
      db.exec('BEGIN IMMEDIATE');
      try{const r=fn();db.exec('COMMIT');return r;}
      catch(error){db.exec('ROLLBACK');throw error;}
    }});
  const initial={schemaVersion:1,rulesVersion:1,revision:1,totalXp:0,secretOrders:5,qualifiedWins:0,chapterCount:0,
    loadout:{weapon:null,talisman:null,mask:null,auxiliary:Array(12).fill(null)}};
  run('INSERT INTO kunta_state VALUES(?,?,?)',account,JSON.stringify(initial),now());
  const page=()=>school.getAchievements(account,ctx).achievements;
  const command=()=>({action:'collect',id:'friends',confirmed:true,scene:p.scene,server:p.server,
    requestId:randomUUID(),ticket:page().challenge.ticket});
  const send=cmd=>school.achievementAction(account,cmd,ctx);
  const credit=n=>{
    const target=String(7205001+n);
    run("INSERT INTO kunta_events VALUES(?,'sparring',?,1,?,?)",account,'7:challenge:'+target,
      JSON.stringify({id:randomUUID(),mode:'challenge',friendChallenge:true,target,opponent:target,prize:'awarded',outcome:'lost'}),now());
  };
  [1,2,3].forEach(credit);
  assert.equal(page().challenge.ready,false);
  assert.throws(()=>send({...command(),ticket:'b'.repeat(32)}),{code:'ACHIEVEMENT_MEDALS'});
  credit(4);
  const cmd=command();
  save({...p,inventory:{...p.inventory,items:Array(9996).fill(['旧道具','12102',3])}});
  assert.throws(()=>send(cmd),{code:'ACHIEVEMENT_BAG'});
  save(p);
  const orders=n=>run("UPDATE kunta_state SET data=json_set(data,'$.secretOrders',?)",n);
  orders(Number.MAX_SAFE_INTEGER);
  assert.throws(()=>send(command()),{code:'ACHIEVEMENT_ORDERS'});
  orders(5);
  interrupt=true;
  assert.throws(()=>send(cmd),/写入中断/);
  assert.equal(one('SELECT count(*) AS n FROM kunta_achievements').n,0);
  assert.equal(one('SELECT count(*) AS n FROM kunta_items').n,0);
  assert.deepEqual(JSON.parse(one('SELECT data FROM kunta_state').data),initial);
  assert.deepEqual(JSON.parse(one('SELECT profile FROM users').profile),p);
  interrupt=false;
  const result=send(cmd);
  assert.equal(result.receipt.after,155);
  assert.equal(result.profile.inventory.items.length,5);
  assert.equal(one('SELECT count(*) AS n FROM kunta_items').n,10);
  // 载入两处旧试炼的六关档案，第一个组合仍走原来的一百枚密令和三份道具。
  const saved=JSON.parse(one('SELECT profile FROM users').profile);
  for(const area of [1,5]){
    saved.inventory.medals.push('trial-area-'+area);
    for(const s of expeditionStages(area))run("INSERT INTO kunta_events VALUES(?,'expedition',?,1,?,?)",
      account,randomUUID(),JSON.stringify({kind:'expedition',outcome:'won',first:true,
        key:s.key,areaId:area,depth:s.depth,itemId:s.itemId}),now());
  }
  save(saved);
  const schoolGroup=page().groups[0];
  assert.equal(schoolGroup.ready,true);
  const trial=send({...cmd,id:'school',ticket:schoolGroup.ticket,requestId:randomUUID()});
  assert.equal(trial.receipt.after,255);
  assert.deepEqual(trial.profile.inventory.items.slice(-3),Array(3).fill(['人参叶','60040005',3]));
  assert.deepEqual(trial.achievements.challenge.receipt,result.receipt);
  assert.deepEqual(send(cmd).receipt,result.receipt);
  assert.equal(one('SELECT count(*) AS n FROM kunta_items').n,20);
});
