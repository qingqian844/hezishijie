import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';
import {fleaItemDescriptor} from '../server/flea-catalog.mjs';
import counter from './helpers/scene-counter.cjs';

function setup(t,opts){
  const game=sceneActivity(t,opts);
  const {store,db}=game;
  const read=p=>store.getSports(p.account,p.context);
  const join=(p,answers=[1,1,3])=>({action:'join',ticket:read(p).sports.ticket,answers,requestId:randomUUID()});
  const send=(p,body)=>store.sportsAction(p.account,body,p.context);
  const seed=(p,f)=>{
    const profile=p.profile();f(profile);
    db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(profile),p.account);
  };
  return {...game,read,join,send,seed};
}

test('四队报名 · 四队各答三题并预览，再确认才收帽，可定位、佩戴和跨服保留',async t=>{
  const g=setup(t),{player,store,read}=g;
  const api=await activityApi(t,g);
  const rows=[['长老','1',[2,3,0],'10248'],['米诺','4',[0,1,3],'10249'],
    ['菠菜','book',[3,2,1],'10247'],['奶泡','7',[1,0,2],'10250']];
  let first;
  for(const [name,scene,answers,id] of rows){
    const me=player('小盒'+name,scene),p=me.profile();
    first??=me;
    const ui=counter('sports',scene,'',{},p);
    const {sports,profile}=await api(me,'sports');
    assert.equal(sports.team,null);assert.equal(ui.requests[0].url,'/api/sports');
    await ui.reply({sports,profile});
    const press=label=>{const btn=ui.btn(label);assert.ok(btn,label);btn.click();};
    const take=()=>answers.forEach((n,i)=>press(sports.questions[i].choices[n]));
    const label='确认加入'+name+'队';
    if(scene==='1'){
      press('我要加入');take();const stale=ui.btn(label);press('暂不加入');
      stale.click();assert.equal(ui.requests.length,1);
    }
    press('我要加入');take();assert.equal(read(me).sports.team,null);
    const old=me.profile();const send=ui.btn(label);
    send.click();send.click();assert.equal(ui.requests.length,2);
    const cmd=ui.requests[1].body;
    assert.equal(ui.requests[1].url,'/api/sports/action');assert.ok(!('team' in cmd));
    const data=await api(me,'sports/action',cmd);assert.equal(data.status,200);assert.equal(data.sports.team,id);
    assert.equal(data.sports.teams.find(x=>x.id===id).count,1);assert.equal(data.receipt.changed,true);
    const found=data.profile.inventory.caps.at(-1);
    assert.deepEqual(found,[id,name+'队队帽',0,'Infinity','sports-v1']);
    assert.equal(fleaItemDescriptor('caps',found),null);
    assert.equal(data.profile.coins,old.coins);assert.deepEqual(data.profile.outfit,old.outfit);
    await ui.reply(data);assert.equal(ui.adopted.length,1);
    press('在背包查看队帽');assert.equal(ui.messages.at(-1).destination,id);
    assert.equal(ui.messages.at(-1).target.account,me.account);
    const again=await api(me,'sports/action',cmd);
    assert.equal(again.replayed,true);assert.deepEqual(again.profile,data.profile);
    assert.equal((await api(me,'sports/action',{...cmd,requestId:randomUUID()})).status,409);
    store.updateProfile(me.account,{outfit:{hat:id}});
    me.visit('1',3);assert.equal(me.profile().outfit.hat,id);assert.equal(read(me).sports.team,id);
    assert.equal(me.profile().inventory.caps.filter(row=>row[0]===id).length,1);
  }
  assert.deepEqual(read(first).sports.teams.map(x=>x.count),[1,1,1,1]);
  assert.ok(!JSON.stringify(read(first).sports.teams).includes(first.account));
});

test('分队 · 三选不同取最后一项，重答、上一题仅影响本页，不接收客户端队号或额外字段',async t=>{
  const {player,read,send,join}=setup(t);
  const p=player('蓝风','4'),before=read(p),q=before.sports.questions;
  const ui=counter('sports','4','',{},before.profile);await ui.reply(before);
  ui.btn('我要加入').click();ui.btn(q[0].choices[1]).click();ui.btn('上一题').click();
  [2,1,1].forEach((n,i)=>ui.btn(q[i].choices[n]).click());
  assert.ok(ui.btn('确认加入菠菜队'));
  ui.btn('重新答题').click();[1,1,2].forEach((n,i)=>ui.btn(q[i].choices[n]).click());
  assert.ok(ui.btn('确认加入奶泡队'));assert.equal(ui.requests.length,1);
  const req=join(p,[2,1,1]);
  for(const patch of [{team:'10249'},{count:10},{action:'win'},...[[1],[null,1,2],[1,2,'3'],[4,0,0],[-1,0,1],[1,0,1,2],['1','2','3'],1].map(answers=>({answers}))])
    assert.throws(()=>send(p,{...req,...patch}),{code:'SPORTS_FORM'});
  assert.equal(read(p).sports.team,null);
  assert.equal(send(p,req).sports.team,'10247');
  assert.throws(()=>send(p,{...req,answers:[3,2,1]}),{code:'SPORTS_JOINED'});
});
test('报名 · 不混淆玩家、站台和位置；缺少空间、重启前均不吞报名，已有同型帽不重复发',async t=>{
  let paused=false;
  const {player,read,send,seed,join,actors}=setup(t,{isDeploymentDraining:()=>paused});
  const a=player('梅子','4'),b=player('长风','4');
  const cmd=join(a,[0,1,3]);
  assert.throws(()=>send(b,cmd),{code:'SPORTS_STALE'});
  a.visit('1');assert.throws(()=>send(a,cmd),{code:'SPORTS_STALE'});
  a.visit('4',3);assert.throws(()=>send(a,cmd),{code:'SPORTS_STALE'});
  actors.get(a.account).scene='1';assert.throws(()=>read(a),{code:'SPORTS_ROOM'});a.visit('4');
  paused=true;assert.throws(()=>send(a,cmd),{code:'SPORTS_PAUSE'});paused=false;
  const saved=a.profile().inventory.caps;
  seed(a,p=>{p.inventory.caps=Array(10000).fill(['old','旧帽',0,'Infinity']);});
  assert.throws(()=>send(a,cmd),{code:'SPORTS_FULL'});assert.equal(read(a).sports.team,null);
  seed(a,p=>{p.inventory.caps=[...saved,['10249','米诺队队帽',0,'Infinity']];});
  const before=a.profile();const r=send(a,cmd);
  assert.equal(r.receipt.changed,false);assert.deepEqual(a.profile(),before);
  assert.equal(r.sports.team,'10249');assert.equal(send(a,cmd).replayed,true);
});
test('报名 · 收据错配或切场后不展示队帽，不采用过时资料',async t=>{
  const {player,read,send,join}=setup(t);
  for(const skip of [true,false]){
    const a=player(skip?'梅西瓜':'梅子糖','1'),before=read(a);
    const ui=counter('sports','1','',{},structuredClone(before.profile));await ui.reply(before);
    ui.btn('我要加入').click();[0,1,3].forEach((n,i)=>ui.btn(before.sports.questions[i].choices[n]).click());
    ui.btn('确认加入米诺队').click();const data=send(a,ui.requests[1].body);
    if(skip){ui.root.parent.BoxScenes.current='7';ui.events['box:scenechanged']();}
    else data.receipt.team='10248';
    await ui.reply(data);
    assert.equal(ui.adopted.length,0);assert.equal(ui.btn('在背包查看队帽'),undefined);
  }
});

import {sportsClock,craftRibbons,raceRibbons,mirrorRibbons,SPORTS_WEEK} from '../server/sports-season.mjs';
import {PATTERN_ROOMS} from '../server/home-model-catalog.mjs';

test('争霸赛 · 周四零点起，2/2/3 北京赛段，五名成绩和按难度结算',()=>{
  const t=Date.parse('2012-07-12T00:00:00+08:00'),day=86400000;
  for(const [d,kind] of ['craft','craft','race','race','mirror','mirror','mirror'].entries()){
    const label=sportsClock(t+day*d);
    assert.equal(label.current,kind);assert.equal(label.week,t);
    assert.equal(label.closes,t+day*({craft:2,race:4,mirror:7})[kind]);
    assert.equal(sportsClock(t+day*(d+1)-1).current,kind);
  }
  assert.equal(sportsClock(t-1).week,t-SPORTS_WEEK);
  assert.equal(sportsClock(t+SPORTS_WEEK).week,t+SPORTS_WEEK);
  assert.deepEqual([1,2,3,4,5].map(raceRibbons),[26,22,18,14,10]);
  assert.ok(mirrorRibbons(12)>mirrorRibbons(11));
  assert.ok(PATTERN_ROOMS.flatMap(r=>r.pieces).every(p=>Number.isSafeInteger(craftRibbons(p))));
  assert.ok(craftRibbons(PATTERN_ROOMS[0].pieces[0])>craftRibbons(PATTERN_ROOMS[0].pieces[2]));
});

test('争霸赛 · 真实家具事务及回执重放，访客、场外、错房与未加入不计，不影响普通打造',async t=>{
  const g=setup(t),{store,player,actors,db,read,join,send}=g,api=await activityApi(t,g);
  assert.equal(store.season,undefined);
  const a=player('星夜','1');send(a,join(a));
  const p=player('木工','1');
  const enter=u=>{
    u.visit('mushroom1');actors.get(u.account).owner=u.account;
    store.savePosition(u.account,{scene:'mushroom1',server:1,visitOwner:u.account});
    for(const pieceId of ['30010296','30010293']){
      const command={action:'collectModel',pieceId,modelId:'32000027',room:'mushroom1',day:store.getHome(u.account).home.workshop.day};
      store.homeAction(u.account,command,u.context);
    }
  };
  const order=()=>({action:'craftModel',requestId:randomUUID(),modelId:'32000027',pieceId:'30010296',version:'local-pattern-v1'});
  const me=u=>read(u).sports.season.now.matches[0].me;
  enter(a);enter(p);
  const r=order(),cost=store.getHome(a.account).home.sportsForge[r.pieceId];
  assert.ok(cost>0);assert.equal(store.getHome(p.account).home.sportsForge,undefined);
  assert.equal((await api(a,'home/action',{...r,amount:40})).status,400);
  assert.equal(me(a).points,0);
  db.exec("CREATE TRIGGER stop_sports AFTER INSERT ON sports_scores BEGIN SELECT RAISE(ABORT,'pause'); END;");
  assert.throws(()=>store.homeAction(a.account,r,a.context),/pause/);db.exec('DROP TRIGGER stop_sports');
  assert.equal(me(a).points,0);
  const win=await api(a,'home/action',r);
  assert.equal(win.status,200,win.message);
  assert.equal(win.receipt.sports.amount,cost);
  assert.equal((await api(a,'home/action',r)).replayed,true);
  assert.deepEqual(me(a),{points:cost,plays:1,rank:1});
  assert.equal(store.homeAction(p.account,order(),p.context).receipt.sports,undefined);
  send(p,join(p));assert.equal(me(p).points,0);
  assert.equal(read(p).sports.season.now.matches[0].rows[0].points,cost);
  for(const scene of ['1','garage','mushroom1']){
    const outsider=player('远行'+({1:'车站',garage:'车库',mushroom1:'客厅'})[scene],'1');send(outsider,join(outsider));enter(outsider);
    outsider.visit(scene);actors.get(outsider.account).owner=p.account;
    const out=store.homeAction(outsider.account,order(),outsider.context);
    assert.equal(out.receipt.sports,undefined);
  }
  const visit=player('亲友','1');send(visit,join(visit));enter(visit);
  store.savePosition(visit.account,{scene:'mushroom1',server:1,visitOwner:p.account});
  assert.throws(()=>store.homeAction(visit.account,order(),visit.context),{code:'MODEL_OWNER_REQUIRED'});
});

test('争霸赛 · 三队并列、零分不发杯、结算后看上周；榜单按钮只发导航，不提交成绩',async t=>{
  const {player,read,send,join,tick,db}=setup(t);
  const players=[player('夜色','1'),player('琉璃','1'),player('烛火','1'),player('小陆','1')];
  const a=players[0];
  for(const [i,x] of players.entries())send(x,join(x,[[3,2,1],[2,3,0],[0,1,3],[1,0,2]][i]));
  const board=()=>read(a).sports.season;
  assert.equal(board().current,'craft');
  const week=board().now.week;
  const score=(i,k,n)=>db.prepare('INSERT INTO sports_scores VALUES(?,?,?,?,1)').run(players[i].account,week,k,n);
  score(0,'craft',30);score(1,'craft',30);score(2,'craft',30);score(3,'craft',29);
  assert.deepEqual(board().now.matches[0].rows.map(row=>row.rank),[1,1,1,4]);
  assert.equal(board().now.board.every(row=>row.rank===null),true);
  const advance=()=>tick(board().closes-board().time);
  advance();assert.equal(board().current,'race');
  assert.deepEqual(board().now.board.map(row=>row.rank),[1,1,1,null]);
  score(0,'race',10);score(1,'race',14);score(2,'race',26);
  advance();assert.equal(board().current,'mirror');
  score(0,'mirror',10);score(2,'mirror',5);
  advance();
  const result=board().last;
  assert.equal(result.week,week);assert.deepEqual(result.winners,['10249']);
  assert.deepEqual(result.board.map(row=>row.cups),[[2,1,0],[2,0,1],[1,1,0],[0,0,0]]);
  assert.equal(board().now.matches[0].me.points,0);
  assert.ok(!JSON.stringify(result).includes(players[1].account));
  const data=read(a),ui=counter('sports','1','#board',{},structuredClone(data.profile));
  await ui.reply(data);
  const click=name=>{assert.ok(ui.btn(name),name);ui.btn(name).click();};
  click('看上周');click('奖杯总榜');
  assert.ok(ui.elements.some(e=>e.isConnected&&e.textContent==='冠军：米诺队'));
  click('查看当前比赛');click('去打造家具');
  assert.equal(ui.requests.length,1);assert.equal(ui.messages.at(-1).destination,'craft');
  assert.equal(ui.messages.at(-1).target.account,a.account);
});

import {WHEEL,wheelSlot,rankAward} from '../server/sports-prizes.mjs';
function rewardGame(t,opts){
  const g=setup(t,opts),{player,db,send,read,join,store}=g;
  const a=player('旋转木马','1'),b=player('大风车','4'),entry=join(a);
  send(a,entry);
  const tab=(p=a)=>read(p).sports;
  const week=tab().season.now.week;
  const put=(p=a,k='craft',amount=16,w=week)=>db.prepare('INSERT INTO sports_scores VALUES (?,?,?,?,1)').run(p.account,w,k,amount);
  const request=(kind='wheel',p=a,w=week)=>({action:'claim',ticket:tab(p).ticket,kind,week:w,requestId:randomUUID()});
  const wallet=(p=a)=>store.getBoxCrystals(p.account).boxCrystals;
  return {...g,a,b,entry,tab,week,put,request,wallet};
}
test('奥运大转盘 · 100 个随机位与明示概率对应，名次边界一致',()=>{
  assert.equal(WHEEL.reduce((n,s)=>n+s.odds,0),100);
  const slots=WHEEL.map(()=>0);
  for(let i=0;i<100;i++)slots[wheelSlot(i)]++;
  assert.deepEqual(slots,WHEEL.map(s=>s.odds));
  assert.equal(Math.max(...WHEEL.map(s=>s.amount)),100);
  for(const i of [100,-1,1.5,NaN])assert.throws(()=>wheelSlot(i));
  assert.deepEqual([null,'2',0,1,10,11,100,101,500,501].map(rankAward),[0,0,0,3,3,2,2,1,1,0]);
});
test('奥运大转盘 · 须真实成绩和车站；错人、错服、换会话、冒报奖项、领两次和停更都不入账',async t=>{
  let paused=false;
  const g=rewardGame(t,{isDeploymentDraining:()=>paused}),{a,b,entry,send,join,request,put,wallet,store,week}=g;
  const api=await activityApi(t,g);
  assert.equal(store.creditSports,undefined);assert.equal(store.claim,undefined);
  assert.throws(()=>send(a,request()),{code:'SPORTS_PLAY'});
  send(b,join(b));put(b);put();
  assert.throws(()=>send(b,request('wheel',b)),{code:'SPORTS_STATION'});
  const body=request();
  b.visit('1');assert.throws(()=>send(b,body),{code:'SPORTS_STALE'});
  a.visit('1',2);assert.throws(()=>send(a,body),{code:'SPORTS_STALE'});a.visit('1');
  const saved=a.context; a.context=store.createSession(a.account);
  g.actors.get(a.account).sessionId=a.context.sessionId;
  assert.throws(()=>send(a,body),{code:'SPORTS_STALE'});
  a.context=saved;g.actors.get(a.account).sessionId=saved.sessionId;
  for(const edit of [{amount:100},{slot:0},{rank:1},{kind:'constructor'},{kind:'mirror',amount:5},{week:String(week)}])
    assert.equal((await api(a,'sports/action',{...body,...edit})).status,400);
  assert.throws(()=>send(a,{...body,requestId:entry.requestId}),{code:'SPORTS_REUSE'});
  assert.throws(()=>send(a,{...body,week:week+SPORTS_WEEK}),{code:'SPORTS_EXPIRED'});
  assert.throws(()=>send(a,request('craft')),{code:'SPORTS_RANK'});
  paused=true;assert.throws(()=>send(a,body),{code:'SPORTS_PAUSE'});paused=false;
  assert.equal(wallet().revision,0);assert.equal(wallet(b).revision,0);
  const before=a.profile(),won=await api(a,'sports/action',body);
  assert.equal(won.status,200,won.message);
  assert.equal(won.receipt.amount,WHEEL[won.receipt.slot].amount);
  assert.equal(won.receipt.walletRevision,1);assert.equal(won.boxCrystals.balance,won.receipt.amount);
  assert.deepEqual(won.boxCrystals,wallet());assert.deepEqual(a.profile(),before);
  assert.equal(wallet().mallPoints,0);
  const retry=await api(a,'sports/action',body);assert.equal(retry.replayed,true);
  assert.deepEqual(retry.receipt,won.receipt);
  assert.throws(()=>send(a,{...body,kind:'craft'}),{code:'SPORTS_REUSE'});
  assert.throws(()=>send(a,request()),{code:'SPORTS_CLAIMED'});
  assert.equal(wallet().revision,1);assert.equal(wallet(b).revision,0);
});
test('奥运大转盘 · 赛段关闭后领取，跨周补领和旧收据，余额溢出及写失败都不吞次数',t=>{
  const {a,send,request,put,wallet,tab,db,week,tick}=rewardGame(t);
  const next=()=>tick(tab().season.closes-tab().season.time);
  put();next();const one=send(a,request('craft'));
  assert.equal(one.receipt.rank,1);assert.equal(one.receipt.amount,3);
  put(a,'race',22);next();put(a,'mirror',8);next();
  assert.equal(tab().prizes.last.awards[0].claimed,true);
  assert.equal(tab().prizes.now.entered,false);
  const wheel=request();db.exec("CREATE TRIGGER block_gift AFTER INSERT ON sports_claims BEGIN SELECT RAISE(ABORT,'pause'); END;");
  assert.throws(()=>send(a,wheel),/pause/);db.exec('DROP TRIGGER block_gift');
  assert.deepEqual(wallet(),one.boxCrystals);assert.equal(tab().prizes.last.slot,null);
  db.prepare('UPDATE box_crystal_wallets SET balance=? WHERE account=?').run(1e9,a.account);
  assert.throws(()=>send(a,wheel),{code:'BOX_CRYSTAL_BALANCE_LIMIT'});
  db.prepare('UPDATE box_crystal_wallets SET balance=3 WHERE account=?').run(a.account);
  const draw=send(a,wheel);assert.equal(draw.sports.prizes.last.slot,draw.receipt.slot);
  assert.throws(()=>send(a,request('wheel',a,week+SPORTS_WEEK)),{code:'SPORTS_PLAY'});
  put(a,'craft',10,week+SPORTS_WEEK);send(a,request('wheel',a,week+SPORTS_WEEK));
  send(a,request('race'));const receipt=send(a,wheel);assert.equal(receipt.replayed,true);
  assert.equal(receipt.boxCrystals.revision,4);assert.equal(receipt.receipt.walletRevision,2);
  tick(SPORTS_WEEK);assert.throws(()=>send(a,request('mirror')),{code:'SPORTS_EXPIRED'});
  assert.equal(wallet().revision,4);
});
test('领奖台 · 城东只导航、车站手动抽取、断线只核对原收据，异常回复不改钱包',async t=>{
  const {a,send,read,put,tab,tick}=rewardGame(t);
  put();a.visit('4');
  const east=counter('sports','4','#board',{},a.profile());await east.reply(read(a));
  east.btn('领奖台 (1)').click();east.btn('去车站转盘').click();
  assert.equal(east.messages[0].destination,'wheel');assert.equal(east.requests.length,1);
  a.visit('1');tick(tab().season.closes-tab().season.time);
  const init=read(a),open=async()=>{
    const result=[],BoxCrystals={capture:()=>({}),accept:data=>!!result.push(data)};
    const ui=counter('sports','1','#wheel',{BoxCrystals},a.profile());
    await ui.reply(init);return {...ui,result};
  };
  const ui=await open();
  assert.equal(ui.requests.length,1);
  const turn=ui.btn('免费转一次');turn.click();turn.click();assert.equal(ui.requests.length,2);
  const data=send(a,ui.requests[1].body);
  ui.pending.shift().reject(Error('等待确认'));await new Promise(r=>setImmediate(r));
  ui.btn('核对收据').click();
  assert.deepEqual(ui.requests[2].body,ui.requests[1].body);
  await ui.reply(send(a,ui.requests[2].body));assert.equal(ui.btn('免费转一次'),undefined);
  assert.match(ui.byId('hint').textContent,/未重复/);assert.equal(ui.result.length,1);
  ui.btn('疯狂打造领取 3 盒晶').click();await ui.reply(send(a,ui.requests[3].body));
  assert.equal(ui.btn('疯狂打造领取 3 盒晶'),undefined);
  for(const bad of [{amount:101},{slot:-1},{balanceAfter:9999},{week:0},{ticket:'0'.repeat(32)}]){
    const other=await open();other.btn('免费转一次').click();
    const cmd=other.requests[1].body;
    await other.reply({...data,receipt:{...data.receipt,requestId:cmd.requestId,...bad}});
    assert.equal(other.btn('免费转一次'),undefined);assert.ok(other.btn('核对收据'));
    assert.equal(other.result.length,0);
  }
});
