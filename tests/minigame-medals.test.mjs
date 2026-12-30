import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {Readable} from 'node:stream';
import {DatabaseSync} from 'node:sqlite';
import {createStore} from '../server/store.mjs';
import {createApi} from '../server/api.mjs';
import {createAntguardGame,ANTGUARD_RULES} from '../server/antguard-engine.mjs';
import {createMinigameProgress} from '../server/minigame-medals.mjs';
import {publicMedals,wornMedal} from '../server/medals-store.mjs';

const games=['catchbaozi','digTreasure','mailhelper','zuma','antguard','supperzzle'];
const names=['接包子','雪地挖宝','邮局小帮手','赛特的魔球','灭蚁小勇士','快餐碰碰碰'];
const rooms=['baozipu','snowMount','mail','pyramid','termitarium','coffee2'];
const medal=game=>'mini-'+game.toLowerCase();
const category=wall=>wall.rows.filter(m=>m.source==='minigame');

function table(t){
  let clock=Date.parse('2026-06-07T03:00:00Z'),serial=7123100;
  const live=new Map(),now=()=>clock,tick=ms=>clock+=ms;
  const store=createStore({filename:':memory:',now,accountNumber:()=>String(++serial),
    getLiveActor:(a,c)=>live.get(a)?.sessionId===c?.sessionId?live.get(a):null});
  const api=createApi({store,now,rateLimits:false});
  t.after(()=>store.close());
  function player(name){
    const {account}=store.createUser({name,passwordHash:'scrypt$memory-medals'});
    const ctx=store.createSession(account);
    function enter(scene='1',server=1){
      store.savePosition(account,{scene,server,visitOwner:''});
      live.set(account,{account,server,scene,sessionId:ctx.sessionId});
    }
    function login(){
      const {scene,server}=live.get(account);
      store.deleteSession('box_session='+ctx.token);
      Object.assign(ctx,store.createSession(account));enter(scene,server);
    }
    enter();
    const wall=()=>store.getMedals(account,ctx).wall;
    const row=game=>wall().rows.find(r=>r.game===game);
    const cmd=(game,action='claim')=>({action,id:medal(game),requestId:randomUUID(),ticket:wall().ticket});
    const act=b=>store.medalsAction(account,b,ctx);
    const profile=()=>store.getProfile(account);
    const board=()=>store.getScoreboard(account,ctx);
    const start=(game,station=1)=>{
      enter(rooms[games.indexOf(game)]||'nongshe',station);
      return store.startReward(account,game,ctx);
    };
    const settle=(r,score)=>store.claimReward(account,r.ticket,score,ctx);
    const play=(game,score,station=1)=>{
      const r=start(game,station);tick(r.minDurationMs);return settle(r,score);
    };
    async function request(b){
      const raw=Buffer.from(JSON.stringify(b||{}));
      const q=Object.assign(Readable.from([raw]),{method:b?'POST':'GET',url:'/api/medals'+(b?'/action':''),
        socket:{remoteAddress:'127.0.0.1'},headers:{host:'local.invalid',origin:'http://local.invalid',
          cookie:'box_session='+ctx.token,'content-type':'application/json','content-length':String(raw.length)}});
      let status,result;
      await api(q,{writeHead(n){status=n;},end(v){result=JSON.parse(v);this.writableEnded=true;}});
      return {status,result};
    }
    return {account,ctx,enter,login,wall,row,cmd,act,profile,board,start,settle,play,request};
  }
  return {store,live,tick,player};
}

// Replay normal controls against the server's original seed. Only inputs go
// back to antguard; neither frames nor an intermediate score unlock a medal.
function antguard({store,tick},a){
  a.enter('termitarium');
  const input=b=>store.antguardAction(a.account,b,a.ctx);
  const cmd=(action,fields={})=>({action,version:ANTGUARD_RULES.version,requestId:randomUUID(),...fields});
  const opened=input(cmd('start')),runId=opened.operation.runId;
  const game=createAntguardGame(opened.antguard.current.seed);
  let current=opened.antguard.current;
  while(current.status==='running'){
    const inputs=[];
    for(let i=0;i<180&&game.step(0);i++)inputs.push(0);
    assert.ok(inputs.length>0&&current.frame<20000);
    tick(inputs.length*17);
    current=input(cmd('input',{runId,fromFrame:current.frame,inputs})).antguard.current;
  }
  assert.ok(current.score>0);assert.equal(a.row('antguard').eligible,false);
  const b=cmd('settle',{runId}),first=input(b);
  assert.equal(input(b).replayed,true);
  assert.equal(first.operation.score,current.score);return current.score;
}

test('六项成就 · 完整登记与结算，灭蚁逐帧回放，逐枚手领换戴和卸下，榜单及游戏所得不动',t=>{
  const x=table(t),{player,store}=x,a=player('小豆包'),b=player('晴天豆');
  const rows=category(a.wall());
  assert.deepEqual(rows.map(r=>[r.id,r.game,r.name]),games.map((g,i)=>[medal(g),g,names[i]+'勋章']));
  assert.equal(a.wall().rows.at(-1).id,'cap-space');
  assert.deepEqual(a.wall().rows.slice(-7,-1),rows);
  assert.ok(rows.every(r=>!r.eligible&&!r.owned&&r.best===null));
  const old=a.wall().rows.filter(m=>m.source!=='minigame');
  for(const [i,g] of games.entries()){
    let score=[1,90,5,100,0,20][i];
    if(g==='antguard')score=antguard(x,a);
    else{
      const settled=a.play(g,score);
      if(g==='mailhelper')assert.equal(settled.reward.coins,0);
    }
    assert.equal(a.row(g).eligible,true);assert.equal(a.row(g).owned,false);
    assert.deepEqual(a.row(g).best,{score,server:1});
    assert.equal(a.board().games.find(r=>r.id===g).best.score,score);
  }
  assert.deepEqual(a.wall().rows.filter(m=>m.source!=='minigame'),old);
  assert.ok(category(b.wall()).every(r=>!r.eligible&&r.best===null));
  const board=a.board(),coins=a.profile().coins;
  for(const [i,g] of games.entries()){
    assert.throws(()=>a.act(a.cmd(g,'wear')),{code:'MEDAL_WEAR'});
    const saved=a.act(a.cmd(g));assert.equal(saved.replayed,false);
    assert.equal(a.wall().worn,i?medal(games[i-1]):'');
    const dressed=a.act(a.cmd(g,'wear'));assert.equal(wornMedal(dressed.profile),medal(g));
    assert.equal(publicMedals(dressed.profile).filter(m=>m.worn).length,1);
    assert.equal(store.getMedalRanking(a.account,a.ctx).ranking.mine.count,i+1);
    assert.throws(()=>a.act(a.cmd(g)),{code:'MEDAL_CLAIM'});
  }
  assert.deepEqual(a.profile().inventory.medals,games.map(medal));
  assert.deepEqual(a.board(),board);assert.equal(a.profile().coins,coins);
  assert.deepEqual(store.getPublicPlayer(b.account,a.account).user.progress.medals,
    games.map((game,i)=>({id:medal(game),name:names[i]+'勋章',worn:i===5})));
  assert.equal(a.act(a.cmd(games[5],'remove')).wall.worn,'');
  assert.ok(a.wall().rows.filter(m=>m.source==='career'||m.source==='chefBook').every(r=>!r.owned&&!r.eligible));
});

test('六项成就 · 登录前已有最佳也可异站手领，换站和旧单不重复，改进成绩不重置勋章',async t=>{
  const {player,store}=table(t),a=player('最佳小将'),g='zuma';
  a.play(g,100,7);a.play(g,100,2);a.play(g,50,7);
  a.enter('1',4);a.login();
  const snapshot=a.profile(),query=await a.request();
  assert.equal(query.status,200);assert.deepEqual(a.profile(),snapshot);
  assert.equal(a.board().games.find(x=>x.id===g).best,null);
  assert.deepEqual(a.row(g).best,{score:100,server:7});
  assert.equal(a.row(g).owned,false);
  const b=a.cmd(g),pair=await Promise.all([a.request(b),a.request(b)]);
  assert.deepEqual(pair.map(v=>v.status),[200,200]);
  assert.deepEqual(pair.map(v=>v.result.replayed).sort(),[false,true]);
  assert.deepEqual(pair[0].result.receipt,pair[1].result.receipt);
  assert.equal(a.profile().revision,snapshot.revision+1);
  assert.deepEqual(a.profile().inventory.medals,[medal(g)]);
  a.login();assert.equal(a.act(b).replayed,true);
  assert.throws(()=>a.act({...b,id:medal('mailhelper')}),{code:'MEDAL_CONFLICT'});
  const wear=a.cmd(g,'wear');a.enter('1',8);
  assert.throws(()=>a.act(wear),{code:'MEDAL_STALE'});
  assert.throws(()=>a.act(b),{code:'MEDAL_CONFLICT'});
  assert.throws(()=>a.act(a.cmd(g)),{code:'MEDAL_CLAIM'});
  a.act(a.cmd(g,'wear'));a.play(g,200,3);
  assert.equal(a.wall().worn,medal(g));assert.deepEqual(a.row(g).best,{score:200,server:3});
  assert.deepEqual(a.profile().inventory.medals,[medal(g)]);
  assert.equal(store.getMedalRanking(a.account,a.ctx).ranking.mine.count,1);
  a.enter('pyramid',7);assert.deepEqual(a.board().games.find(x=>x.id===g).best,{score:100,place:1});
});

test('六项成就 · 单机保存、无效正分、站外、提前离场、换场回头、过期会话与其他游戏无资格',async t=>{
  const {player,store,live,tick}=table(t),a=player('练习小将');
  const g='supperzzle',stale=a.cmd(g);
  store.setSave(a.account,g,{score:500,best:500});
  assert.equal(a.row(g).eligible,false);
  a.play('jiaozi',150);assert.equal(a.board().games.find(r=>r.id==='jiaozi').best.score,150);
  assert.throws(()=>a.act({...a.cmd(g),id:'mini-jiaozi'}),{code:'MEDAL_FIELDS'});
  a.play(g,0);
  let r=a.start(g);assert.throws(()=>a.settle(r,100),{code:'ROUND_TOO_SHORT'});
  tick(r.minDurationMs);assert.throws(()=>a.settle(r,1001),{code:'SCORE_LIMIT'});
  a.enter('coffee2',2);a.enter('coffee2');a.settle(r,1);
  r=a.start(g);a.enter('1');a.enter('coffee2');tick(r.minDurationMs);a.settle(r,100);
  r=a.start(g);tick(r.minDurationMs);a.login();a.settle(r,100);
  a.enter('1');
  r=store.startReward(a.account,g,a.ctx);tick(r.minDurationMs);a.settle(r,100);
  r=a.start(g);tick(r.minDurationMs);live.delete(a.account);a.settle(r,100);
  assert.throws(()=>a.wall(),{code:'MEDAL_SCENE'});
  a.enter('1');
  assert.ok(category(a.wall()).every(row=>!row.eligible&&!row.best&&!row.owned));
  for(const patch of [{score:100},{best:{score:100,server:1}},{game:g},{owned:true},{eligible:true},{server:1},{owner:a.account}])
    assert.equal((await a.request({...stale,...patch})).status,400);
  assert.throws(()=>a.act(a.cmd(g)),{code:'MEDAL_CLAIM'});
  assert.throws(()=>a.act(a.cmd(g,'wear')),{code:'MEDAL_WEAR'});
  a.play(g,10);a.enter('1');
  assert.throws(()=>a.act(stale),{code:'MEDAL_STALE'});
  assert.deepEqual(a.row(g).best,{score:10,server:1});
  assert.deepEqual(category(a.wall()).filter(m=>m.eligible).map(m=>m.game),[g]);
});

test('六项成就 · 端午发帖、厨师宝典与常驻成绩各自判定，已有佩戴和两类榜单互不覆盖',t=>{
  const {store,player}=table(t),a=player('端午小将'),b=player('平日小将');
  const v=store.getDragonTopic(a.account,a.ctx).dragonTopic;
  const post=store.dragonTopicAction(a.account,{action:'post',owner:a.account,period:v.period,server:v.server,
    scene:v.scene,version:v.version,ticket:v.ticket,requestId:randomUUID(),confirmed:true,publish:true,game:'catchbaozi'},a.ctx);
  assert.equal(post.receipt.awarded,true);assert.equal(a.row('catchbaozi').eligible,false);
  assert.ok(category(a.wall()).every(r=>!r.owned&&!r.eligible));
  store.professionAction(a.account,{action:'chefPractice',skill:'diet',steps:['greens','rice','fish']});
  for(const action of ['claim','wear'])a.act({action,id:'chef-diet',ticket:a.wall().ticket,requestId:randomUUID()});
  const before=store.getTuitui(a.account,a.ctx).tuitui.dragonBadge;
  assert.equal(before.name,'龙舟竞渡');
  a.play('mailhelper',12);const old=store.getDragonTopic(a.account,a.ctx).dragonTopic;
  const score=old.league.games.find(g=>g.id==='mailhelper').score;
  assert.equal(score,12);
  a.act(a.cmd('mailhelper'));assert.equal(a.profile().medal,'chef-diet');
  assert.deepEqual(a.profile().inventory.medals,['chef-diet','mini-mailhelper']);
  a.act(a.cmd('mailhelper','wear'));
  assert.equal(a.profile().medal,'mini-mailhelper');
  assert.equal(a.wall().rows.find(r=>r.id==='chef-diet').owned,true);
  assert.deepEqual(store.getTuitui(a.account,a.ctx).tuitui.dragonBadge,before);
  assert.deepEqual(store.getDragonTopic(a.account,a.ctx).dragonTopic.league,old.league);
  b.play('mailhelper',9);b.act(b.cmd('mailhelper'));
  const separate=store.getDragonTopic(b.account,b.ctx).dragonTopic;
  assert.equal(separate.enteredAt,null);assert.equal(separate.badge.earnedAt,null);
  assert.equal(separate.league.games.find(g=>g.id==='mailhelper').score,null);
});

test('六项成就 · 只读持久最佳表，历史多站同分同刻取小站号，排除越界、陌生和他人成绩',t=>{
  const db=new DatabaseSync(':memory:');t.after(()=>db.close());
  db.exec('CREATE TABLE score_bests(account TEXT,server INTEGER,game TEXT,score INTEGER,ranked_at INTEGER,PRIMARY KEY(account,server,game)) STRICT');
  const q=db.prepare('INSERT INTO score_bests VALUES(?,?,?,?,?)'),a='7530001';
  for(const [server,game,score,at] of [[8,'catchbaozi',50,3],[7,'catchbaozi',50,3],[1,'catchbaozi',50,4],
    [4,'catchbaozi',501,1],[0,'mailhelper',80,1],[121,'zuma',60,1],[2,'supperzzle',0,1],[8,'jiaozi',180,1],
    [3,'tetris',50,1],[3,'antguard',1600,1],[2,'digtreasure',500,1]])q.run(a,server,game,score,at);
  q.run('7530002',9,'zuma',2000,1);
  const changed=()=>db.prepare('SELECT total_changes() AS n').get().n,prior=changed();
  const read=createMinigameProgress(db);
  assert.deepEqual(Object.fromEntries(read(a)),{catchbaozi:{score:50,server:7},antguard:{score:1600,server:3}});
  assert.equal(changed(),prior);
});

test('六项成就 · 普通结算单清理后仍可追认本人最佳，旧回合不得再次结算，收藏不受新分榜影响',t=>{
  const {player,tick}=table(t),a=player('旧赛小将');
  const r=a.start('digTreasure',120);tick(r.minDurationMs);a.settle(r,100);
  const balance=a.profile().coins;
  tick(15*86400000);a.login();
  // Starting a new game runs the ordinary expiry sweep.
  a.start('catchbaozi',1);assert.throws(()=>a.settle(r,100),{code:'TICKET_NOT_FOUND'});
  const before=a.profile();
  assert.deepEqual(a.row('digTreasure').best,{server:120,score:100});
  assert.equal(a.row('catchbaozi').eligible,false);
  assert.deepEqual(a.profile(),before);
  const cmd=a.cmd('digTreasure');
  a.act(cmd);a.enter('snowMount',120);assert.equal(a.row('digTreasure').owned,true);
  assert.deepEqual(a.profile().inventory.medals,['mini-digtreasure']);
  assert.equal(a.profile().coins,balance);assert.deepEqual(a.profile().inventory.items,before.inventory.items);
});
