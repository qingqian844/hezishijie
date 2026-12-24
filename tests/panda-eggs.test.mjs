import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createDadaFleet,DADA} from '../server/dada-fleet.mjs';
import {randomUUID} from 'node:crypto';
import counter from './helpers/scene-counter.cjs';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';
import {KNOWLEDGE_QUESTIONS} from '../server/knowledge-catalog.mjs';

const gap=180000;
function setup(t,opts){
  const g=sceneActivity(t,opts),{store,tick}=g;
  const p=g.player('红果果','treeHouse'),a=p.account;
  const get=()=>store.getPandaEggs(a,p.context).panda;
  const act=(q,c=p.context)=>store.pandaEggAction(a,q,c);
  const order=(step=get().step,server=p.profile().server)=>({
    requestId:randomUUID(),step,server,confirmed:true,
    action:['acceptWisdom','takeWisdom','giveWisdom','acceptLuck','takeLuck','giveLuck','acceptHealth','takeHealth','giveHealth'][step],
    scene:step===1?'volcano':step===4?'mouth':step===7?'5':'treeHouse'
  });
  function choice(q,ok=true){
    const answer=KNOWLEDGE_QUESTIONS.find(r=>r.prompt===q.prompt).answer;
    const chosen=q.options.find(r=>(r.id===answer)===ok);
    return {questionId:q.id,optionId:chosen.id,requestId:randomUUID()};
  }
  const ask=(ok=true)=>choice(store.getKnowledge(a).question,ok);
  const submit=(q,c=p.context)=>store.answerKnowledge(a,q,c);
  function three(){
    for(let i=0;i<3;i++){
      if(i)tick(gap);
      assert.equal(submit(ask()).profile.pandaStory.correct,i+1);
    }
  }
  return {...g,p,a,act,get,order,ask,submit,choice,three};
}

test('寻找福蛋 · 领取后才记智慧蛋，答错、提前、换站和重试不会绕过三分钟',t=>{
  const {p,a,act,get,order,ask,submit,store,db,tick,now}=setup(t);
  const before=submit(ask());
  assert.equal(before.profile.pandaStory,undefined);
  const first=order();
  act(first);
  assert.ok(act(first).replayed);assert.equal(get().correct,0);
  assert.equal(submit({...ask(),requestId:randomUUID()}).profile.pandaStory.correct,0);
  assert.equal(get().nextAt,0);
  tick(21000);
  const wrong=ask(false),miss=submit(wrong);
  assert.deepEqual(miss.profile.pandaStory,{step:1,correct:0,nextAt:now()+gap});
  assert.ok(submit(wrong).replayed);assert.equal(get().correct,0);
  p.visit('1',20);tick(gap-1);
  const early=ask();assert.equal(submit(early).profile.pandaStory.correct,0);
  tick(1);assert.equal(submit(early).profile.pandaStory.correct,0);
  p.visit('volcano',1);
  assert.throws(()=>act(order()),{code:'PANDA_EGGS_QUIZ'});
  for(let i=0;i<3;i++){
    const body=ask(),win=submit(body);
    assert.equal(win.profile.pandaStory.correct,i+1);
    assert.equal(win.profile.pandaStory.nextAt,i===2?0:now()+gap);
    assert.equal(submit(body).profile.pandaStory.correct,i+1);
    assert.equal(submit({...body,requestId:randomUUID()}).profile.pandaStory.correct,i+1);
    tick(gap);
  }
  submit(ask());assert.equal(get().correct,3);
  assert.equal(db.prepare('SELECT count(*) n FROM panda_quiz WHERE actor=?').get(a).n,4);
  const take=order(),r=act(take);
  assert.equal(r.panda.held,'12801');assert.deepEqual(r.panda.delivered,[]);
  assert.equal(r.receipt.item,'12801');assert.deepEqual(act(take).receipt,r.receipt);
  assert.throws(()=>act(order(1)),{code:'PANDA_EGGS_STEP'});
  assert.equal(store.getKnowledge(a).profile.pandaStory.step,2);
  p.visit('treeHouse');
  assert.throws(()=>act({...order(),requestId:first.requestId}),{code:'PANDA_EGGS_ORDER'});
  const give=order(),v=act(give);
  assert.deepEqual(v.panda.delivered,['12801']);assert.equal(v.panda.held,null);
  assert.equal(get().step,3);assert.deepEqual(act(give).receipt,v.receipt);
  assert.equal(act(first).panda.step,3);
  p.visit('1');assert.equal(store.getWinterEggs(a,p.context).festival.stars,0);
  assert.ok(!p.profile().inventory.items.some(([id])=>String(id)==='12801'));
});

test('寻找福蛋 · 离开场景、来访、另一会话不代答；写入失败时连同答题奖励回滚',t=>{
  let drain=false;
  const {a,p,actors,act,order,get,ask,submit,store,db,tick}=setup(t,{isDeploymentDraining:()=>drain});
  const q=order(),room=actors.get(a),other=store.createSession(a);
  assert.throws(()=>act(q,other),{code:'PANDA_EGGS_ROOM'});
  for(const patch of [{owner:'someone'},{teamId:15},{server:3},{scene:'volcano'}]){
    actors.set(a,{...room,...patch});assert.throws(()=>act(q),{code:'PANDA_EGGS_ROOM'});
  }
  actors.set(a,room);drain=true;
  assert.throws(()=>act(q),{code:'PANDA_EGGS_PAUSED'});assert.equal(get().step,0);
  drain=false;act(q);
  submit(ask(),other);assert.equal(get().correct,0);
  tick(21000);const coins=p.profile().coins,body=ask();
  db.exec("CREATE TRIGGER quiz_failure BEFORE INSERT ON panda_quiz BEGIN SELECT RAISE(ABORT,'interrupted'); END");
  assert.throws(()=>submit(body),/interrupted/);
  assert.equal(p.profile().coins,coins);assert.equal(get().correct,0);
  assert.equal(store.getKnowledge(a).question.id,body.questionId);
  db.exec('DROP TRIGGER quiz_failure');
  assert.equal(submit(body).profile.pandaStory.correct,1);assert.equal(p.profile().coins,coins+10);
});

test('寻找福蛋 · 同服同题各自计数，三个站台答题只生成一枚可交还的智慧蛋',async t=>{
  const g=setup(t),{p,player,order,tick,choice}=g,b=player('小绿芽','treeHouse'),api=await activityApi(t,g);
  const get=v=>api(v,'panda-eggs'),post=(v,q)=>api(v,'panda-eggs/action',q);
  assert.equal((await get(null)).status,401);
  for(const patch of [{step:3},{scene:'volcano'},{confirmed:false},{server:20},{item:'12801'},{correct:3},{step:'0'}]){
    assert.ok([400,409].includes((await post(p,{...order(),...patch})).status));
  }
  const start=order(),[x,y]=await Promise.all([post(p,start),post(p,start)]);
  assert.equal(x.status,200);assert.deepEqual(x.receipt,y.receipt);assert.notEqual(x.replayed,y.replayed);
  await post(b,start);
  const other=await api(b,'knowledge');
  for(let i=0;i<3;i++){
    p.visit('1',i+1);
    const q=await api(p,'knowledge');assert.equal(q.profile.pandaStory.correct,i);
    if(!i){assert.equal(q.round.id,other.round.id);assert.notEqual(q.question.id,other.question.id);}
    const body=choice(q.question);
    const rows=await Promise.all([api(p,'knowledge/answer',body),api(p,'knowledge/answer',body)]);
    assert.ok(rows.every(r=>r.profile.pandaStory.correct===i+1));tick(gap);
  }
  assert.equal((await get(b)).panda.correct,0);
  assert.equal((await post(p,order())).status,409);
  p.visit('volcano');b.visit('volcano');
  const take=order();
  const rows=await Promise.all([post(p,take),post(p,order())]);
  assert.deepEqual(rows.map(r=>r.status).sort(),[200,409]);
  assert.equal((await get(p)).panda.held,'12801');assert.equal((await post(b,take)).status,409);
  p.visit('treeHouse');assert.deepEqual((await post(p,order())).panda.delivered,['12801']);
});

test('寻找福蛋 · 手册只指路，在 PANDA 神面前确认，识别过期和不一致的拾取回单',async t=>{
  const g=setup(t),{store,p,a,act,three}=g;
  const read=()=>store.getPandaEggs(a,p.context);
  const ui=async(hash,extra={})=>{
    const e=counter('panda-eggs',p.profile().scene,hash,extra,p.profile());
    assert.equal(e.requests[0].url,'/api/panda-eggs');await e.reply(read());
    return e;
  };
  const book=await ui('#book');book.btn('找 PANDA 神').click();
  assert.equal(book.requests.length,1);assert.equal(book.messages.at(-1).destination,'panda');
  const x=await ui('#panda');
  x.btn('领取任务').click();x.btn('再想想').click();assert.equal(x.requests.length,1);
  x.btn('领取任务').click();x.btn('确定').click();const q=x.requests.at(-1).body;
  const accepted=act(q);await x.reply(accepted);
  assert.equal(x.adopted.length,1);assert.equal(x.btn('知识大富翁').disabled,false);
  x.btn('知识大富翁').click();assert.equal(x.messages.at(-1).rule,'pandaEggs');
  assert.equal(x.messages.at(-1).destination,'knowledge');
  three();p.visit('volcano');
  const wrong=await ui('#panda');
  assert.equal(wrong.btn('拾取智慧蛋'),undefined);wrong.btn('查看智慧蛋').click();
  assert.equal(wrong.messages.at(-1).destination,'volcano');
  const y=await ui('#wisdom');y.btn('拾取智慧蛋').click();y.btn('确定').click();
  const input=y.requests.at(-1).body,res=act(input),bad=structuredClone(res);
  bad.receipt.item='12803';await y.reply(bad);
  assert.equal(y.adopted.length,0);assert.ok(y.btn('核对收据'));
  y.btn('核对收据').click();assert.deepEqual(y.requests.at(-1).body,input);
  const retry=act(input);assert.equal(retry.replayed,true);await y.reply(retry);
  assert.equal(y.adopted.length,1);assert.equal(y.btn('拾取智慧蛋'),undefined);
  y.btn('去魔法树屋').click();assert.equal(y.messages.at(-1).destination,'panda');
  p.visit('treeHouse');
  const z=await ui('#panda');z.btn('交还智慧蛋').click();z.btn('确定').click();
  const give=act(z.requests.at(-1).body);
  const mismatch=structuredClone(give);mismatch.panda.correct=2;
  await z.reply(mismatch);assert.equal(z.adopted.length,0);
  z.btn('核对收据').click();await z.reply(act(z.requests.at(-1).body));
  assert.equal(z.adopted.length,1);assert.equal(z.btn('交还智慧蛋'),undefined);
  assert.deepEqual(g.get().delivered,['12801']);
});

test('寻找福蛋 · 即使当天的答题盒币已满仍可继续任务，关掉手册不取消倒计时',async t=>{
  const {store,p,a,act,order,ask,submit,tick,get,now}=setup(t);
  for(let i=0;i<20;i++){submit(ask());tick(20001);}
  const coins=p.profile().coins;
  act(order());
  const answer=submit(ask());
  assert.equal(answer.result.rewardCoins,0);assert.equal(get().correct,1);
  // Use the same millisecond on both sides of the iframe boundary.
  const timers=new Set(),clock={Date:{now},setInterval(fn){timers.add(fn);return fn;},clearInterval(fn){timers.delete(fn);}};
  const test=async()=>{
    const x=counter('panda-eggs','treeHouse','#panda',clock,p.profile());
    await x.reply(store.getPandaEggs(a,p.context));return x;
  };
  const x=await test();assert.ok(x.btn('知识大富翁').disabled);x.btn('返回').click();
  x.events.pagehide();assert.equal(timers.size,0);
  tick(gap-1);const y=await test();assert.ok(y.btn('知识大富翁').disabled);assert.equal(timers.size,1);
  tick(1);for(const update of timers)update();
  assert.equal(y.btn('知识大富翁').disabled,false);assert.equal(timers.size,0);
  const z=await test();assert.equal(z.btn('知识大富翁').disabled,false);
  assert.equal(submit(ask()).profile.pandaStory.correct,2);
  tick(gap);assert.equal(submit(ask()).profile.pandaStory.correct,3);
  assert.equal(p.profile().coins,coins);
});

function voyage(t,opts){
  const g=setup(t,opts),{a,p,actors,store,tick,now,order,act,three}=g;
  act(order());three();
  p.visit('volcano');act(order());p.visit('treeHouse');act(order());act(order());
  tick(13*3600000);
  p.visit('matou');store.rentQuayGear(a,{item:'swim',days:1,requestId:randomUUID()},p.context);
  const fleet=createDadaFleet(),seat=fleet.board({account:a,previous:'matou',previousServer:1,
    server:1,profile:p.profile()},now());
  assert.equal(seat.ok,true);p.visit('dada');
  tick(DADA.boarding+DADA.travel);
  const boat=fleet.read({account:a,server:1,voyageId:seat.id},now());
  assert.equal(boat.destination,'beach');
  assert.throws(()=>store.savePosition(a,{scene:'beach',voyage:boat}));
  actors.set(a,{...actors.get(a),scene:'beach'});
  store.savePosition(a,{server:1,scene:'beach',visitOwner:''},{sessionId:p.context.sessionId,voyage:boat});
  const jump=()=>{
    const {ticket}=store.startReward(a,'gotomouth',p.context);tick(5300);
    return ()=>store.claimReward(a,ticket,23160,p.context);
  };
  return {...g,boat,jump};
}

test('幸运蛋 · 靠岸记录不能套用别站的攀登，写入失败后沿用同一份通关记录',t=>{
  const {a,p,get,jump,act,order,db,boat}=voyage(t);
  assert.equal(get().passage.departure,boat.id);
  p.visit('forest',2);jump()();assert.equal(get().passage.climbed,null);
  p.visit('forest');const wrong=jump();p.visit('forest',2);wrong();assert.equal(get().passage.climbed,null);
  p.visit('forest');const finish=jump(),coins=p.profile().coins;
  db.exec("CREATE TRIGGER peak_failure BEFORE UPDATE ON panda_passages BEGIN SELECT RAISE(ABORT,'interrupted'); END");
  assert.throws(finish,/interrupted/);assert.equal(get().passage.climbed,null);
  db.exec('DROP TRIGGER peak_failure');
  finish();assert.equal(get().passage.score,23160);assert.equal(p.profile().coins,coins);
  assert.throws(finish);assert.equal(get().held,null);
  p.visit('mouth');act(order());
  assert.equal(get().held,'12803');assert.equal(get().delivered.length,1);
  p.visit('treeHouse');act(order());assert.deepEqual(get().delivered,['12801','12803']);
  assert.equal(db.prepare('SELECT count(*) n FROM panda_eggs WHERE actor=?').get(a).n,6);
});

test('幸运蛋 · 读回航次、分数和当面交还记录，拒绝错误的个人标记和重复拾取',async t=>{
  const {store,p,a,jump,act}=voyage(t);
  const read=()=>store.getPandaEggs(a,p.context);
  const ui=(hash='#book')=>counter('panda-eggs',p.profile().scene,hash,{},p.profile());
  const beach=ui();await beach.reply(read());beach.btn('从海滩上岛').click();
  assert.equal(beach.messages.at(-1).destination,'island');assert.equal(beach.requests.length,1);
  p.visit('forest');jump()();p.visit('mouth');
  for(const change of [r=>delete r.panda.passage,r=>r.panda.passage.departure=r.serverTime,
      r=>r.panda.passage.score=20000,r=>r.profile.pandaStory.passage.score=21000,r=>r.panda.held='12803']){
    const view=ui('#luck'),v=read();change(v);await view.reply(v);
    assert.equal(view.btn('拾取幸运蛋'),undefined);assert.equal(view.adopted.length,0);
  }
  const peak=ui('#luck');await peak.reply(read());
  peak.btn('拾取幸运蛋').click();peak.btn('确定').click();
  const q=peak.requests.at(-1).body,bad=act(q);bad.receipt.item='12802';
  await peak.reply(bad);assert.equal(peak.adopted.length,0);
  peak.btn('核对收据').click();assert.deepEqual(peak.requests.at(-1).body,q);
  await peak.reply(act(q));assert.equal(peak.adopted.length,1);
  p.visit('treeHouse');
  const end=ui('#panda');await end.reply(read());end.btn('交还幸运蛋').click();end.btn('确定').click();
  await end.reply(act(end.requests.at(-1).body));assert.equal(end.adopted.length,1);
  assert.equal(end.btn('交还幸运蛋'),undefined);
});

function health(t){
  let actors;
  const g=voyage(t,{getPresence:account=>{
    const row=actors?.get(account);
    return row?{...row,online:true,authenticated:true}:{online:false};
  }});
  actors=g.actors;
  const {p,jump,act,order,store,tick}=g;
  p.visit('forest');jump()();p.visit('mouth');act(order());p.visit('treeHouse');act(order());
  const battle=(player,body,context=player.context)=>store.worldBattleAction(player.account,{requestId:randomUUID(),...body},context);
  function join(player,scene='volcano'){
    player.visit('stonehenge');battle(player,{action:'camp-choose',camp:'konglong'});
    player.visit(scene);
    for(const weapon of ['icebomb','fireball'])battle(player,{action:'boss-supply',weapon});
  }
  function start(player=p){
    const boss=battle(player,{action:'boss-start'}).worldBattles.boss;
    tick(5000);
    return (i,q=player,extra={},context)=>{
      tick(601);
      return battle(q,{action:'boss-hit',bossId:boss.id,weapon:i%2?'icebomb':'fireball',...extra},context);
    };
  }
  return {...g,battle,join,start};
}

test('健康蛋 · 两种弹药都在同一战命中才记胜，重放、观战和别人的最后一击不代替本人的命中',t=>{
  const {p,a,act,order,join,start,player,get,battle,db}=health(t);
  act(order());p.visit('5');assert.throws(()=>act(order()),{code:'PANDA_EGGS_HUNT'});
  const friend=player('黄果果','stonehenge');
  join(p);join(friend);
  const hit=start();
  const req=randomUUID(),first=hit(0,p,{requestId:req});
  assert.deepEqual(get().hunt,{server:1,scene:'volcano',fireball:1,icebomb:0,won:null});
  assert.equal(hit(0,p,{requestId:req}).replayed,true);
  assert.deepEqual(first.profile.pandaStory.hunt,get().hunt);
  for(let i=1;i<12;i++)hit(i,friend);
  assert.equal(get().hunt.won,null);p.visit('5');assert.throws(()=>act(order()),{code:'PANDA_EGGS_HUNT'});
  p.visit('dinosaur');const next=start();
  next(1);assert.deepEqual(get().hunt,{server:1,scene:'dinosaur',fireball:0,icebomb:1,won:null});
  next(0,p,{},{});assert.equal(get().hunt.fireball,0);
  assert.equal(db.prepare('SELECT count(*) n FROM panda_hunts WHERE actor!=?').get(a).n,0);
  assert.throws(()=>battle(p,{action:'boss-start',won:true}));
});

test('健康蛋 · 同场合力击败也能拾取，最后一击、证据和原战斗奖励一起回滚',t=>{
  const {p,a,act,order,join,start,player,get,db,store,now}=health(t);
  act(order());const friend=player('小海螺','stonehenge');
  join(p);join(friend);const hit=start();
  for(let i=0;i<11;i++)hit(i,i<2?p:friend);
  const coins=p.profile().coins,other=friend.profile().coins,requestId=randomUUID();
  db.exec("CREATE TRIGGER fail_hunt BEFORE UPDATE ON panda_hunts WHEN NEW.won IS NOT NULL BEGIN SELECT RAISE(ABORT,'stopped'); END");
  assert.throws(()=>hit(11,friend,{requestId}),/stopped/);
  assert.equal(get().hunt.won,null);assert.equal(p.profile().coins,coins);assert.equal(friend.profile().coins,other);
  assert.equal(store.getWorldBattles(a,p.context).worldBattles.boss.hp,15);
  db.exec('DROP TRIGGER fail_hunt');
  const result=hit(11,friend,{requestId});
  assert.equal(result.worldBattles.boss.hp,0);assert.equal(p.profile().coins,coins+15);
  assert.equal(result.profile.pandaStory,undefined);
  assert.ok(!JSON.stringify(result.worldBattles.boss).includes('hunt'));
  assert.equal(get().hunt.won,now());assert.ok(!('round_id' in get().hunt));
  assert.deepEqual(get().hunt,p.profile().pandaStory.hunt);
  p.visit('5');const q=order();assert.equal(act(q).panda.held,'12802');
  assert.equal(act(q).replayed,true);assert.throws(()=>act(order(7)),{code:'PANDA_EGGS_STEP'});
});

function successfulHunt(t){
  const g=health(t),{p,act,order,join,start,get}=g;
  act(order());join(p);const hit=start();
  for(let i=0;i<12;i++){
    const boss=hit(i).worldBattles.boss;
    assert.deepEqual(boss.panda,{icebomb:i>0,fireball:true,won:i===11});
  }
  assert.ok(get().hunt.won);
  p.visit('5');return g;
}

test('健康蛋 · 满仓保留最后一颗，家具和交还记录同时保存，换一个编号也不能多拿一件',t=>{
  const {store,p,a,db,act,order,get}=successfulHunt(t);
  act(order());p.visit('treeHouse');
  const gift=order(),coins=p.profile().coins;
  const setStock=n=>{
    const profile=p.profile();
    profile.inventory.furniture=Array.from({length:n},()=>['14369','测试家具',0,'Infinity']);
    db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(profile),a);
  };
  setStock(200);assert.equal(get().roomForGift,false);
  assert.throws(()=>act(gift),{code:'PANDA_EGGS_FULL'});assert.equal(get().held,'12802');assert.equal(get().step,8);
  setStock(199);
  db.exec("CREATE TRIGGER stop_gift BEFORE UPDATE ON users WHEN json_extract(NEW.profile,'$.pandaStory.step')=9 BEGIN SELECT RAISE(ABORT,'cannot-save'); END");
  assert.throws(()=>act(gift),/cannot-save/);
  assert.equal(get().held,'12802');assert.equal(p.profile().inventory.furniture.length,199);
  db.exec('DROP TRIGGER stop_gift');
  assert.throws(()=>act({...gift,gift:{id:'14316',quantity:2}}),{code:'PANDA_EGGS_FORM'});
  const r=act(gift);
  assert.deepEqual(r.receipt.gift,{id:'14316',name:'派派福熊猫沙发',quantity:1});
  assert.deepEqual(r.panda.delivered,['12801','12803','12802']);
  assert.equal(r.panda.held,null);assert.equal(r.profile.coins,coins);
  assert.equal(r.profile.inventory.furniture.length,200);
  assert.deepEqual(r.profile.inventory.furniture.at(-1),['14316','派派福熊猫沙发',0,'Infinity']);
  assert.deepEqual(act(gift).receipt,r.receipt);
  assert.throws(()=>act(order(8)),{code:'PANDA_EGGS_STEP'});
  assert.equal(db.prepare('SELECT count(*) n FROM panda_eggs WHERE actor=?').get(a).n,9);
  const stock=store.getHome(a).home.inventory.find(x=>x.itemId==='14316');
  assert.deepEqual(stock,{itemId:'14316',owned:1,available:1});
  assert.ok(!p.profile().inventory.items.some(row=>['12801','12802','12803'].includes(row[0])));
});

test('健康蛋 · 沙发可摆放、转向、换表情、收回，访客与商店不能生成或更改这件礼物',t=>{
  const {store,p,a,act,order,player}=successfulHunt(t);
  act(order());p.visit('treeHouse');act(order());const room='mushroom1',itemId='14316';
  p.visit(room);const change=body=>store.homeAction(a,body,p.context);
  assert.throws(()=>change({action:'buy',itemId}),{code:'FURNITURE_NOT_FOUND'});
  assert.throws(()=>change({action:'sellFurniture',itemId,room}),{code:'FURNITURE_NOT_FOUND'});
  const q={action:'place',itemId,room,x:536,y:410,rotation:180};
  const result=change(q),placed=result.placement;
  assert.throws(()=>change(q),{code:'FURNITURE_UNAVAILABLE'});
  const swap={action:'frame',placementId:placed.id,room,frame:1};
  assert.throws(()=>change({...swap,x:1}),{code:'UNKNOWN_FIELD'});
  for(const frame of [2,null,'1',false])assert.throws(()=>change({...swap,frame}),{code:'HOME_FRAME'});
  const other=player('小灰灰',room);
  assert.throws(()=>store.homeAction(other.account,swap,other.context),{code:'PLACEMENT_NOT_FOUND'});
  p.visit('5');assert.throws(()=>change(swap),{code:'HOME_FRAME_ROOM'});p.visit(room);
  assert.throws(()=>change({...swap,room:'garden1'}),{code:'HOME_FRAME_ROOM'});
  const coins=p.profile().coins;
  const asleep={...placed,frame:1};
  assert.deepEqual(change(swap).placement,asleep);
  assert.deepEqual(change(swap).placement,asleep);
  assert.deepEqual(store.getHome(a).home.placements,[asleep]);
  const moved=change({action:'move',placementId:placed.id,x:341,y:411,rotation:0,room}).placement;
  assert.equal(moved.frame,1);assert.equal(moved.rotation,0);
  assert.deepEqual(change({...swap,frame:0}).placement,{...moved,frame:0});
  const put=change({action:'store',placementId:placed.id});
  assert.equal(put.home.inventory.find(x=>x.itemId===itemId).available,1);assert.equal(put.home.placements.length,0);
  assert.equal(p.profile().coins,coins);
});

test('健康蛋 · 手册拒绝伪造命中、错蛋、错家具和不完整的交还，按原单找回派派福沙发',async t=>{
  const {a,p,store,order,act}=successfulHunt(t);
  const read=()=>store.getPandaEggs(a,p.context);
  const ui=async (patch,hash='#health')=>{
    const x=counter('panda-eggs',p.profile().scene,hash,{},p.profile());
    const r=read();patch?.(r);await x.reply(r);return x;
  };
  for(const patch of [r=>r.panda.hunt.fireball=0,r=>delete r.profile.pandaStory.hunt,
      r=>r.panda.hunt.won=r.serverTime+1,r=>r.panda.held='12802']){
    const x=await ui(patch);assert.equal(x.btn('拾取健康蛋'),undefined);assert.equal(x.adopted.length,0);
  }
  const found=await ui();found.btn('拾取健康蛋').click();found.btn('确定').click();
  const q=found.requests.at(-1).body;await found.reply(act(q));assert.equal(found.adopted.length,1);
  assert.equal(found.btn('拾取健康蛋'),undefined);p.visit('treeHouse');
  const view=await ui(null,'#panda');view.btn('交还健康蛋').click();view.btn('确定').click();
  const body=view.requests.at(-1).body;
  const bad=act(body);bad.receipt.gift.quantity=3;await view.reply(bad);
  assert.equal(view.adopted.length,0);assert.equal(view.btn('回家摆沙发'),undefined);
  view.btn('核对收据').click();assert.deepEqual(view.requests.at(-1).body,body);
  const replay=act(body);assert.equal(replay.replayed,true);
  await view.reply(replay);assert.equal(view.adopted.length,1);
  view.btn('回家摆沙发').click();assert.equal(view.messages.at(-1).destination,'sofa');
  assert.equal(view.messages.at(-1).rule,'pandaEggs');
  for(const patch of [r=>r.panda.last.gift.id='14313',r=>r.panda.delivered.pop(),r=>r.panda.delivered.reverse()]){
    const x=await ui(patch,'#book');assert.equal(x.btn('回家摆沙发'),undefined);
  }
});
