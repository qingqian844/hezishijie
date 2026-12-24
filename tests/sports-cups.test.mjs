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
  assert.equal(opening.now.total,15);assert.equal(opening.now.closed,0);
  assert.equal(opening.last.closed,15);assert.deepEqual(opening.last.winners,[]);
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
  assert.equal(past.cups.last.closed,15);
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

test('五季总榜 · 点击四队可看十五场，切周、刷新、逐项返回不报名、不转场、不领奖',async t=>{
  const {at,scores,read,store,player}=makeRound(t);scores();at(SPORTS_WEEK);
  const guest=player('海风','1'),payload=()=>store.getSports(guest.account,guest.context);
  const ui=counter('sports','1','#wings',{},guest.profile());
  await ui.reply(payload());ui.btn('五季总榜').click();
  assert.equal(ui.byId('title').textContent,'五季奖杯总榜');
  ui.btn('奶泡队奖杯明细').click();assert.ok(ui.btn('隐卫冲冲冲 · 未开始'));
  ui.btn('看上周').click();assert.ok(ui.btn('隐卫冲冲冲 · 金杯'));
  ui.btn('刷新奖杯').click();await ui.reply(payload());
  assert.equal(ui.elements.filter(e=>e.isConnected&&e.className?.startsWith('cup-stage')).length,15);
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

function finals(t){
  const g=makeRound(t),{store,read,week,player}=g;
  const claim=(p,kind='finale')=>({action:'claim',kind,ticket:read(p).ticket,week,requestId:randomUUID()});
  const send=(p,body)=>store.sportsAction(p.account,body,p.context);
  const teammate=(name,i)=>{
    const p=player(name,'1'),v=read(p);
    send(p,{action:'join',ticket:v.ticket,answers:v.questions.map(q=>q.teams.indexOf(i)),requestId:randomUUID()});
    return p;
  };
  const starter=p=>store.chooseStarterEgg(p.account,'dropBaby','manual');
  const rows=p=>g.db.prepare("SELECT count(*) n FROM sports_claims WHERE account=? AND kind='champion'").get(p.account).n;
  return {...g,claim,send,teammate,starter,rows};
}

test('五季总冠军礼 · 第五季决出总冠军，第一季原赢家保留资格，队员须在结算前加入',async t=>{
  const g=finals(t),{group:[first,,loser,overall],store,scores,week,at,read,claim,send,teammate,starter,rows}=g;
  scores();at(SPORTS_WEEK-1);
  const mate=teammate('同桌',3);
  assert.throws(()=>send(overall,claim(overall)),{code:'SPORTS_WINNER'});
  at(SPORTS_WEEK);
  const late=teammate('明早',3);
  assert.deepEqual(read().cups.last.winners,[overall.id]);
  assert.deepEqual(read().season.last.winners,[first.id]);
  for(const p of [loser,first,late]){
    assert.equal(read(p).finale.eligible,false);
    assert.throws(()=>send(p,claim(p)),{code:'SPORTS_WINNER'});
  }
  assert.equal(read(overall).prizes.last.champion.eligible,false);
  assert.throws(()=>send(overall,claim(overall,'champion')),{code:'SPORTS_WINNER'});
  assert.deepEqual(read(mate).finale,{week,eligible:true,needsStarter:true,claimed:false,via:null});
  const req=claim(mate);
  assert.throws(()=>send(mate,req),{code:'SPORTS_CHOOSE_STARTER'});
  starter(mate);starter(overall);starter(first);
  const api=await activityApi(t,g);
  const post=body=>api(mate,'sports/action',body);
  assert.equal((await post({...req,team:overall.id})).code,'SPORTS_FORM');
  assert.equal((await post(claim(overall))).code,'SPORTS_STALE');
  const before=mate.profile(),wallet=store.getBoxCrystals(mate.account).boxCrystals;
  const pair=await Promise.all([post(req),post(req)]);
  assert.deepEqual(pair.map(r=>r.replayed).sort(),[false,true]);
  assert.deepEqual(pair[0].receipt,pair[1].receipt);
  const {receipt:r,sports:v,profile}=pair[0];
  assert.equal(r.kind,'finale');assert.equal(r.team,overall.id);
  assert.deepEqual(v.finale,{week,eligible:true,needsStarter:false,claimed:true,via:'finale'});
  assert.equal(v.prizes.last.champion.claimed,false);
  assert.equal(profile.coins,before.coins+10000);assert.equal(profile.athlete.equipped,false);
  assert.equal(store.getSpirits(mate.account).spirits.eggs.at(-1).eggId,r.eggId);
  assert.equal(store.getHome(mate.account).home.themeInventory[0].id,r.copyId);
  assert.deepEqual(store.getBoxCrystals(mate.account).boxCrystals,wallet);
  const dressed=store.setBackpackTitle(mate.account,{id:'athlete',equipped:true}).profile;
  assert.equal(store.wornTitle(dressed),'奥运健将');
  assert.equal(rows(mate),1);assert.throws(()=>send(mate,claim(mate)),{code:'SPORTS_CLAIMED'});
  assert.equal(send(first,claim(first,'champion')).receipt.kind,'champion');
  assert.equal(send(overall,claim(overall)).receipt.kind,'finale');
  at(2*SPORTS_WEEK);
  assert.deepEqual(send(mate,req).receipt,r);
  assert.throws(()=>send(mate,claim(mate)),{code:'SPORTS_EXPIRED'});
  assert.equal(mate.profile().coins,dressed.coins);assert.equal(rows(mate),1);
});

test('五季总冠军礼 · 四队并列，两入口先后领取与旧收据重启均只发一份',t=>{
  const {group,week,at,read,db,claim,send,starter,rows,filename,actors,now}=finals(t);
  for(const p of group){
    db.prepare('INSERT INTO sports_scores VALUES(?,?,?,?,?)').run(p.account,week,'craft',42,1);
    starter(p);
  }
  at(SPORTS_WEEK);
  const reader=createStore({filename,now,getLiveActor:(account,ctx)=>actors.get(account)?.sessionId===ctx.sessionId?actors.get(account):null});
  t.after(()=>reader.close());
  for(const [i,p] of group.entries()){
    const first=claim(p,i%2?'champion':'finale'),other=claim(p,i%2?'finale':'champion');
    const before=p.profile(),won=send(p,first);
    assert.equal(read(p).finale.claimed,true);
    assert.equal(read(p).prizes.last.champion.claimed,true);
    assert.equal(read(p).finale.via,first.kind);
    assert.throws(()=>send(p,other),{code:'SPORTS_CLAIMED'});
    assert.throws(()=>send(p,{...other,requestId:first.requestId}),{code:'SPORTS_REUSE'});
    const retry=reader.sportsAction(p.account,first,p.context);
    assert.equal(retry.replayed,true);assert.deepEqual(retry.receipt,won.receipt);
    assert.equal(retry.profile.coins,before.coins+10000);assert.equal(rows(p),1);
    assert.equal(reader.getHome(p.account).home.themeInventory.length,1);
  }
});

test('五季总冠军礼 · 掉线、异站与存档失败不发奖，原界面只核对同一笔',async t=>{
  const g=finals(t),{group:[,,,p],db,scores,at,store,claim,starter,rows,actors,send}=g;
  scores();at(SPORTS_WEEK);starter(p);const req=claim(p);
  p.visit('1',20);assert.throws(()=>send(p,req),{code:'SPORTS_STALE'});p.visit('1');
  const live=actors.get(p.account);actors.delete(p.account);
  assert.throws(()=>send(p,req),{code:'SPORTS_ROOM'});actors.set(p.account,live);
  const payload=()=>store.getSports(p.account,p.context);
  const before=payload();
  db.exec("CREATE TRIGGER abort_final BEFORE INSERT ON sports_claims BEGIN SELECT RAISE(ABORT,'give up'); END");
  assert.throws(()=>send(p,req),/give up/);db.exec('DROP TRIGGER abort_final');
  assert.deepEqual(payload(),before);assert.equal(rows(p),0);
  assert.equal(store.getSpirits(p.account).spirits.eggs.length,1);
  assert.equal(store.getHome(p.account).home.themeInventory.length,0);
  const open=async()=>{
    const ui=counter('sports','1','#wings',{},structuredClone(before.profile));
    await ui.reply(structuredClone(before));ui.btn('五季总榜').click();
    ui.btn('总冠军礼 · 可领').click();ui.btn('回到五季总榜').click();
    assert.ok(ui.btn('看上周'));ui.btn('总冠军礼 · 可领').click();
    const btn=ui.btn('领取总冠军礼');btn.click();btn.click();
    assert.equal(ui.requests.length,2);
    return ui;
  };
  const ui=await open(),posted=ui.requests.at(-1).body,paid=send(p,posted);
  ui.pending.shift().reject(Error('断线'));await new Promise(resolve=>setImmediate(resolve));
  ui.btn('核对收据').click();assert.deepEqual(ui.requests.at(-1).body,posted);
  await ui.reply(send(p,posted));assert.match(ui.byId('hint').textContent,/已核对收据，未重复发放/);
  assert.equal(ui.adopted.length,1);assert.equal(rows(p),1);
  ui.btn('去佩戴称号').click();assert.equal(ui.messages.at(-1).destination,'sportsTitle');
  for(const change of [d=>d.receipt.coinsAfter++,d=>d.sports.finale.week++,d=>d.sports.finale.claimed=false,
    d=>d.sports.finale.needsStarter=true,d=>d.sports.finale.via='champion',d=>d.sports.cups.last.winners=[]]){
    const view=await open(),bad=structuredClone(paid);
    bad.receipt.requestId=view.requests.at(-1).body.requestId;change(bad);await view.reply(bad);
    assert.equal(view.adopted.length,0);assert.match(view.byId('hint').textContent,/收据没有核对/);
  }
});

test('闭幕纪念 · 无队员身份也能读预告、查故事和找地瓜，切回保留第五季场次和总榜周次',async t=>{
  const {store,player}=sceneActivity(t),p=player('彩色泡泡','1');
  const payload=()=>store.getSports(p.account,p.context);
  for(const [label,destination] of [['五彩环的秘密','sportsStory'],['去广场找地瓜','sportsGala']]){
    const ui=counter('sports','1','#wings-course',{},p.profile());
    await ui.reply(payload());ui.btn('看上周').click();ui.btn('闭幕纪念').click();
    assert.match(ui.byId('title').textContent,/五彩环纪念家具/);
    assert.ok(!ui.btn('免费领取一套')&&!ui.btn('回小家摆放'));
    ui.btn('返回第五季').click();assert.ok(ui.btn('看本周'));
    assert.equal(ui.btn('勇闯试炼场').attrs['aria-pressed'],'true');
    ui.btn('五季总榜').click();ui.btn('闭幕纪念').click();ui.btn('回到五季总榜').click();
    assert.ok(ui.btn('看本周'));assert.ok(ui.btn('上周总冠军礼'));
    ui.btn('闭幕纪念').click();ui.btn(label).click();
    const msg=ui.messages.at(-1);
    assert.equal(msg.rule,'sports');assert.equal(msg.destination,destination);assert.equal(msg.target.account,p.account);
    assert.equal(ui.requests.length,1);assert.equal(ui.adopted.length,0);
    assert.equal(payload().sports.team,null);assert.equal(p.profile().inventory.furniture.length,0);
  }
});

test('闭幕纪念 · 广场领取后再开总榜可去布置，少一件时不显示已领，不改变冠军礼',async t=>{
  const {store,player}=sceneActivity(t),p=player('夏日小屋','square');
  const {ticket}=store.getSummer(p.account,p.context).summer.books.gala;
  const body={story:'gala',action:'unpack',ticket,requestId:randomUUID()};
  store.summerAction(p.account,body,p.context);
  assert.equal(store.summerAction(p.account,body,p.context).replayed,true);
  p.visit('1',2);
  const read=()=>store.getSports(p.account,p.context);
  const bad=read();bad.profile.inventory.furniture.pop();
  const stale=counter('sports','1','#board',{},p.profile());await stale.reply(bad);
  assert.ok(!stale.btn('五季总榜'));assert.equal(stale.adopted.length,0);
  const ui=counter('sports','1','#board',{},p.profile());
  await ui.reply(read());ui.btn('五季总榜').click();ui.btn('闭幕纪念').click();
  assert.equal(ui.btn('去广场找地瓜'),undefined);ui.btn('回小家摆放').click();
  assert.equal(ui.messages.at(-1).destination,'sportsDecor');
  assert.equal(read().sports.finale.claimed,false);assert.equal(read().sports.team,null);
  assert.equal(p.profile().inventory.furniture.length,3);assert.equal(ui.requests.length,1);
});
