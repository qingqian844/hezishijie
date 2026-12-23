import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';
import {createStore} from '../server/store.mjs';
import {SPORTS_WEEK} from '../server/sports-season.mjs';
import counter from './helpers/scene-counter.cjs';

const day=86400000;
function makeRound(t){
  const root=sceneActivity(t),{db,store,player,now,tick}=root;
  const group=['青草','绿豆','红枣','梨花'].map((name,i)=>{
    const p=player(name,'1'),sports=store.getSports(p.account,p.context).sports;
    const answers=sports.questions.map(q=>q.teams.indexOf(i));
    const res=store.sportsAction(p.account,{action:'join',answers,ticket:sports.ticket,requestId:randomUUID()},p.context);
    return {...p,id:res.sports.team};
  });
  const read=(p=group[0])=>store.getSports(p.account,p.context).sports;
  const {week}=read().season.now;
  const at=ms=>tick(week+ms-now());
  // Deterministic four-way tie fixture. Gameplay awards are exercised in
  // sports-wings, sports-happy, sports-delivery, sports-training and sports.
  function scores(){
    for(const [i,p] of group.slice(0,3).entries())
      db.prepare('INSERT INTO sports_scores VALUES(?,?,?,?,?)').run(p.account,week,'craft',1000-i*10,1);
    for(const [ledger,kind,offset,amounts] of [
      ['sports_hearts','harvest',0,[0,1,0,0]],
      ['sports_diamonds','training',0,[1,0,2,3]],
      ['sports_wings','rush',day,[0,0,0,1]],
      ['sports_rings','delivery',day*2,[3,0,4,2]]
    ]){
      const add=db.prepare(`INSERT INTO ${ledger} VALUES(?,?,?,?,?,?)`);
      amounts.forEach((n,i)=>{if(n)add.run(group[i].account,week,kind,randomUUID(),n,week+offset+3600000);});
    }
  }
  return {...root,group,read,week,at,scores};
}

test('五季总榜 · 同周合计已结束场次，先金后银再铜，原积分、冠军和领奖资格互不影响',async t=>{
  const g=makeRound(t),{group,read,week,at,scores,store,filename,now,actors}=g;
  const [a,b,c,d]=group;
  const opening=read().cups;
  assert.equal(opening.now.total,14);assert.equal(opening.now.closed,0);
  assert.equal(opening.last.closed,14);assert.deepEqual(opening.last.winners,[]);
  for(const row of opening.now.board)assert.deepEqual(row,{id:row.id,cups:[0,0,0],rank:null});
  at(day*3-1);scores();
  const saturday=read();
  assert.equal(saturday.cups.now.closed,4);
  assert.deepEqual(saturday.cups.now.board.map(r=>[r.id,r.cups,r.rank]),[
    [b.id,[1,1,0],1],[a.id,[1,0,1],2],[d.id,[1,0,0],3],[c.id,[0,1,1],4]
  ]);
  assert.equal(saturday.wings.now.board.find(row=>row.id===d.id).points,0.1);
  assert.ok(saturday.wings.now.board.every(r=>!r.rank));
  at(day*3);
  assert.deepEqual(read().cups.now.board[0],{id:d.id,cups:[2,0,0],rank:1});
  at(day*4);
  assert.deepEqual(read().cups.now.board.map(r=>[r.id,r.cups,r.rank]),[
    [d.id,[2,0,1],1],[a.id,[1,1,1],2],[c.id,[1,1,1],2],[b.id,[1,1,0],4]
  ]);
  at(SPORTS_WEEK-1);
  const prior=read();assert.deepEqual(prior.cups.now.winners,[]);
  at(SPORTS_WEEK);
  const past=read();
  assert.equal(past.cups.now.week,week+SPORTS_WEEK);
  assert.deepEqual(past.cups.last.board,prior.cups.now.board);
  assert.deepEqual(past.cups.last.winners,[d.id]);
  assert.equal(past.cups.last.closed,14);
  assert.ok(past.cups.now.board.every(r=>r.rank===null));
  assert.equal(past.season.last.board[0].points,1000);assert.deepEqual(past.season.last.winners,[a.id]);
  assert.equal(past.wings.last.board[0].points,.1);
  assert.deepEqual(past.cups,read(d).cups);
  assert.ok(past.prizes.last.champion.eligible);
  assert.ok(!read(d).prizes.last.champion.eligible);
  const guest=g.player('天空','1');assert.deepEqual(read(guest).cups,past.cups);
  const api=await activityApi(t,g);
  const data=await api(a,'sports');assert.deepEqual(data.sports.cups,past.cups);
  for(const kind of ['cups','overall','wings']){
    const result=await api(d,'sports/action',{action:'claim',ticket:read(d).ticket,week,kind,requestId:randomUUID()});
    assert.equal(result.code,'SPORTS_FORM');
  }
  assert.equal(store.getBoxCrystals(d.account).boxCrystals.balance,0);
  const reader=createStore({filename,now,getLiveActor:(account,ctx)=>actors.get(account)?.sessionId===ctx.sessionId?actors.get(account):null});
  try{assert.deepEqual(reader.getSports(a.account,a.context).sports.cups,past.cups);}finally{reader.close();}
});

test('五季总榜 · 同分只颁并列奖杯，四队全同分可同列第一，无奖杯的队伍不排名',t=>{
  const {group,read,at,db,week}=makeRound(t);
  for(const p of group)db.prepare('INSERT INTO sports_scores VALUES(?,?,?,?,?)').run(p.account,week,'race',26,1);
  at(day*4-1);assert.ok(read().cups.now.board.every(r=>r.rank===null));
  at(day*4);
  for(const row of read().cups.now.board)assert.deepEqual([row.rank,row.cups],[1,[1,0,0]]);
  at(SPORTS_WEEK);assert.deepEqual(read().cups.last.winners,group.map(p=>p.id));
});

test('五季总榜 · 拒收串周、名次造假、漏计、提前颁杯、重复队伍或不匹配的冠军',async t=>{
  const {at,scores,store,group:[a]}=makeRound(t);scores();at(SPORTS_WEEK);
  for(const change of [
    s=>s.cups.now.week++,s=>s.cups.last.total++,s=>s.cups.last.closed--,
    s=>s.cups.last.board[0].rank=2,s=>s.cups.last.board.reverse(),s=>s.cups.last.board[2]=s.cups.last.board[1],
    s=>s.cups.now.board[0].cups[0]++,s=>s.cups.last.board[0].cups[1]++,s=>s.cups.last.winners=[],
    s=>s.wings.last.matches[0].rows[0].rank=2,s=>s.wings.last.board[0].cups[0]=0
  ]){
    const view=counter('sports','1','#wings',{},a.profile());
    const result=store.getSports(a.account,a.context);change(result.sports);
    await view.reply(result);assert.equal(view.btn('五季总榜'),undefined);assert.equal(view.adopted.length,0);
  }
});

test('五季总榜 · 点击四队可看十四场，切周、刷新、逐项返回不报名、不转场、不领奖',async t=>{
  const {at,scores,read,store,player}=makeRound(t);scores();at(SPORTS_WEEK);
  const guest=player('海风','1'),payload=()=>store.getSports(guest.account,guest.context);
  const ui=counter('sports','1','#wings',{},guest.profile());
  await ui.reply(payload());ui.btn('五季总榜').click();
  assert.equal(ui.byId('title').textContent,'五季奖杯总榜');
  ui.btn('奶泡队奖杯明细').click();assert.ok(ui.btn('隐卫冲冲冲 · 未开始'));
  ui.btn('看上周').click();assert.ok(ui.btn('隐卫冲冲冲 · 金杯'));
  ui.btn('刷新奖杯').click();await ui.reply(payload());
  assert.equal(ui.elements.filter(e=>e.isConnected&&e.className?.startsWith('cup-stage')).length,14);
  assert.ok(ui.btn('勇闯试炼场 · 无成绩'));assert.ok(ui.btn('送货小行家 · 铜杯'));
  ui.btn('回到五季总榜').click();ui.btn('菠菜队奖杯明细').click();
  assert.ok(ui.btn('疯狂打造 · 金杯'));assert.ok(ui.btn('勤学苦练 · 铜杯'));
  ui.btn('回到五季总榜').click();ui.btn('米诺队奖杯明细').click();
  assert.ok(ui.btn('送货小行家 · 金杯'));ui.btn('回到五季总榜').click();
  ui.btn('长老队奖杯明细').click();assert.ok(ui.btn('疯狂打造 · 银杯'));
  ui.btn('隐卫冲冲冲 · 无成绩').click();assert.match(ui.byId('title').textContent,/勇气之翼/);
  assert.equal(ui.btn('隐卫冲冲冲').attrs['aria-pressed'],'true');assert.ok(ui.btn('看本周'));
  ui.btn('五季总榜').click();ui.btn('看本周').click();ui.btn('返回分榜').click();
  assert.equal(ui.btn('隐卫冲冲冲').attrs['aria-pressed'],'true');assert.ok(ui.btn('看上周'));
  assert.equal(ui.requests.length,2);assert.equal(ui.messages.length,0);assert.equal(read(guest).team,null);
});
