import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createStore} from '../server/store.mjs';
import {body,finishByControls} from './antguard-fixture.mjs';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';
import counter from './helpers/scene-counter.cjs';

const venues={zuma:'pyramid',digTreasure:'snowMount',antguard:'termitarium',tetris:'gamehall',
  catchbaozi:'baozipu',jiaozi:'nongshe',supperzzle:'coffee2',mailhelper:'mail'};
function setup(t,options){
  const x=sceneActivity(t,options),{store,player,db,tick}=x;
  const a=player('小山','1'),b=player('小溪','1');
  const read=(p=a)=>store.getRedFlag(p.account,p.context);
  const cmd=(action,p=a)=>({action,ticket:read(p).book.ticket,requestId:randomUUID()});
  const act=(body,p=a)=>store.redFlagAction(p.account,body,p.context);
  function round(game,points=1,move=()=>{}){
    a.visit(venues[game]);
    if(game==='antguard'){
      const action=c=>store.antguardAction(a.account,c,a.context);
      const {runId}=action(body('start')).operation;
      const end=finishByControls({one:(sql,...v)=>db.prepare(sql).get(...v),advance:tick,store},a.account,a.context,runId,()=>0);
      assert.ok(end.operation.score>0);assert.equal(read().book.cleared.includes('antguard'),false);
      const confirm=body('settle',{runId});action(confirm);assert.equal(action(confirm).replayed,true);
      return;
    }
    const open=store.startReward(a.account,game,a.context);
    tick(open.minDurationMs);move();
    return store.claimReward(a.account,open.ticket,points,a.context);
  }
  return {...x,a,b,read,cmd,act,round};
}

test('红旗小卫士 · 两局一关，八局由原游戏结算，抵达市长才颁章，重试与换站不复发',async t=>{
  const x=setup(t),{a,b,read,cmd,act,round,store,db,filename,actors,now}=x;
  const before=a.profile(),join=cmd('join');assert.deepEqual(read().book.cleared,[]);
  assert.equal(act(join).receipt.changed,false);assert.equal(act(join).replayed,true);
  assert.deepEqual(before,a.profile());assert.equal(read(b).book.accepted,false);
  assert.throws(()=>act(cmd('join')),{code:'RED_FLAG_JOIN'});
  const games=['zuma','digTreasure','tetris','antguard','jiaozi','catchbaozi','supperzzle','mailhelper'];
  for(const [i,key] of games.entries()){
    round(key);
    const page=read().book;
    assert.equal(page.step,Math.floor((i+1)/2));assert.equal(page.cleared.length,i+1);
    assert.ok(page.cleared.includes(key));assert.equal(page.medal,false);
    assert.equal(page.delivered,false);assert.equal(read(b).book.step,0);
  }
  assert.equal(store.getScoreboard(a.account,a.context).games.length,7);
  assert.equal(db.prepare("SELECT count(*) n FROM score_bests WHERE game='tetris'").get().n,0);
  assert.throws(()=>act(cmd('deliver')),{code:'RED_FLAG_DELIVER'});
  a.visit('townHall',2);
  const old=a.profile(),wall=()=>store.getMedals(a.account,a.context).wall;
  const interact=action=>store.medalsAction(a.account,{action,id:'red-flag',ticket:wall().ticket,requestId:randomUUID()},a.context);
  assert.throws(()=>interact('claim'),{code:'MEDAL_CLAIM'});
  const submit=cmd('deliver'),first=act(submit);
  assert.equal(first.receipt.changed,true);assert.equal(first.book.delivered,true);
  assert.equal(first.profile.coins,old.coins);
  assert.deepEqual(first.profile.inventory.items,old.inventory.items);
  assert.equal(act(submit).replayed,true);assert.deepEqual(a.profile(),first.profile);
  assert.throws(()=>act(cmd('deliver')),{code:'RED_FLAG_DELIVER'});
  assert.throws(()=>interact('claim'),{code:'MEDAL_CLAIM'});
  assert.deepEqual(wall().rows.filter(row=>row.id==='red-flag').map(row=>row.owned),[true]);
  assert.equal(interact('wear').profile.medal,'red-flag');
  assert.deepEqual(store.getPublicPlayer(b.account,a.account).user.progress.medals,[{id:'red-flag',name:'红旗小卫士勋章',worn:true}]);
  assert.equal(interact('remove').profile.medal,'');
  a.visit('1');
  const reopened=createStore({filename,now,getLiveActor:who=>actors.get(who)});
  try{
    const saved=reopened.getRedFlag(a.account,a.context);
    assert.equal(saved.book.delivered,true);assert.deepEqual(saved.profile.inventory.medals,['red-flag']);
  }finally{reopened.close();}
});

test('红旗小卫士 · 旧局、重复场、越关、零分、换服、离场和换会话都不推进，不影响原结算',t=>{
  const x=setup(t),{a,b,act,cmd,round,store,read,actors,tick}=x;
  a.visit('pyramid');const old=store.startReward(a.account,'zuma',a.context);
  a.visit('1');act(cmd('join'));tick(old.minDurationMs);
  a.visit('pyramid');store.claimReward(a.account,old.ticket,100,a.context);
  assert.equal(round('jiaozi',60).reward.coins,60);round('zuma',0);
  round('zuma',30,()=>{a.visit('book');a.visit('pyramid');});
  round('zuma',30,()=>{a.visit('pyramid',2);a.visit('pyramid');});
  const other=store.createSession(a.account);
  const token=store.startReward(a.account,'zuma',a.context);tick(token.minDurationMs);
  actors.get(a.account).sessionId=other.sessionId;
  store.claimReward(a.account,token.ticket,10,other);a.visit('pyramid');
  assert.deepEqual(read().book.cleared,[]);
  assert.equal(x.db.prepare('SELECT COUNT(*) n FROM flag_starts WHERE account=?').get(a.account).n,0);
  round('zuma',20);round('zuma',200);
  assert.deepEqual(read().book.cleared,['zuma']);assert.equal(read().book.step,0);
  a.visit('townHall');assert.throws(()=>act(cmd('deliver')),{code:'RED_FLAG_DELIVER'});
  assert.deepEqual(read(b).book.cleared,[]);
});

test('红旗小卫士 · 报名与交旗接口拒绝代办、指定成绩、错房间、维护中写入',async t=>{
  let pause=false;
  const x=setup(t,{isDeploymentDraining:()=>pause}),{a,b,cmd,actors,read}=x,api=await activityApi(t,x);
  const start=cmd('join'),post=(patch={},who=a)=>api(who,'red-flag/action',{...start,...patch});
  assert.equal((await api(null,'red-flag')).status,401);
  assert.equal((await api(a,'red-flag?name=x')).status,400);
  assert.equal((await api(a,'red-flag/action')).status,405);
  assert.equal((await api(a,'red-flag',start)).status,405);
  for(const patch of [{step:4},{score:20},{action:'claim'},{ticket:'x'},{requestId:42},{account:b.account},{cleared:['zuma']}]){
    assert.equal((await post(patch)).status,400);
  }
  assert.equal((await post({},b)).status,409);
  const live=actors.get(a.account);
  for(const change of [{scene:'pyramid'},{server:2},{sessionId:'other'},{owner:'6'},{teamId:1}]){
    actors.set(a.account,{...live,...change});assert.equal((await post()).status,409);
  }
  a.visit('townHall');assert.equal((await post(cmd('join'))).status,409);
  a.visit('1');pause=true;assert.equal((await post()).status,503);
  assert.equal(read().book.accepted,false);pause=false;
  const [one,two]=await Promise.all([post(),post()]);
  assert.equal(one.status,200);assert.equal(two.status,200);assert.notEqual(one.replayed,two.replayed);
  assert.equal((await api(a,'red-flag')).book.accepted,true);
  assert.equal((await api(b,'red-flag')).book.accepted,false);
});

test('红旗宝典 · 读信不代办，选择当关、返回、换图及收据断线重试',async t=>{
  const {a,read,act,store,round}=setup(t);
  const panel=()=>counter('red-flag',a.profile().scene,'',{},a.profile());
  const ui=panel();
  assert.equal(ui.requests[0].url,'/api/red-flag');
  await ui.reply(read());assert.equal(ui.requests.length,1);
  const join=ui.btn('立刻行动');join.click();join.click();
  const post=ui.requests.at(-1);assert.equal(post.url,'/api/red-flag/action');
  assert.equal(post.body.action,'join');assert.equal(ui.requests.length,2);
  act(post.body);ui.pending.shift().reject(Error('断开'));await new Promise(r=>setImmediate(r));
  ui.btn('核对收据').click();assert.deepEqual(ui.requests.at(-1).body,post.body);
  await ui.reply(act(post.body));assert.equal(ui.adopted.length,0);
  assert.ok(ui.btn('去玩雪山挖宝'));assert.equal(ui.btn('去玩灭蚁小卫士'),undefined);
  join.click();ui.btn('去玩赛特的魔球').click();
  assert.deepEqual(JSON.parse(JSON.stringify(ui.messages)),[
    {type:'box-world:journey-go',rule:'red-flag',target:{account:a.account,server:1,scene:'1'},destination:'zuma'}
  ]);
  const first=ui.btn('去玩雪山挖宝');
  ui.owner.scene='townHall';ui.events['box:scenechanged']();first.click();
  assert.equal(ui.messages.length,2);assert.equal(ui.messages[1].type,'box-world-close-game');
  round('zuma');const again=panel();await again.reply(read());
  assert.ok(again.btn('去玩雪山挖宝'));assert.equal(again.btn('去玩赛特的魔球'),undefined);
  const next=again.btn('去玩雪山挖宝');again.btn('刷新进度').click();
  const forged=read();forged.book.cleared=['antguard'];
  await again.reply(forged);assert.match(again.byId('hint').textContent,/核对/);
  next.click();assert.equal(again.messages.length,0);
  const wall=counter('medals',a.profile().scene,'',{},a.profile());
  await wall.reply(store.getMedals(a.account,a.context));
  assert.equal(wall.btn('领取红旗小卫士勋章'),undefined);
  wall.btn('找小红旗').click();assert.equal(wall.messages[0].destination,'flag');
});

test('红旗宝典 · 集齐后导航和取消不交旗；交旗只收一次，勋章簿可佩戴和摘下',async t=>{
  const {a,read,act,db,store}=setup(t);
  const panel=()=>counter('red-flag',a.profile().scene,'',{},a.profile());
  db.prepare('INSERT INTO flag_log(account,mask) VALUES(?,255)').run(a.account);
  const first=panel();await first.reply(read());
  first.btn('去找巴拉布市长').click();assert.equal(first.messages[0].destination,'mayor');
  assert.equal(first.requests.length,1);assert.equal(read().book.delivered,false);
  a.visit('townHall');const ui=panel();await ui.reply(read());
  const deliver=ui.btn('交给市长');deliver.click();const yes=ui.btn('确定');
  ui.btn('再想想').click();yes.click();assert.equal(ui.requests.length,1);
  ui.btn('交给市长').click();ui.btn('确定').click();
  const receipt=act(ui.requests.at(-1).body);await ui.reply(receipt);
  assert.deepEqual(ui.adopted[0].inventory.medals,['red-flag']);assert.equal(ui.adopted.length,1);
  assert.equal(ui.btn('交给市长'),undefined);
  ui.btn('去荣誉墙').click();assert.equal(ui.messages[0].destination,'wall');
  const page=counter('medals','townHall','',{},a.profile());
  await page.reply(store.getMedals(a.account,a.context));
  for(const [label,id] of [['佩戴','red-flag'],['摘下','']]){
    page.btn(label+'红旗小卫士勋章').click();
    await page.reply(store.medalsAction(a.account,page.requests.at(-1).body,a.context));
    assert.equal(page.adopted.at(-1).medal,id);
  }
});

test('红旗宝典 · 只认可顺序正确的进度、当前角色和对应的交旗结果',async t=>{
  const {a,read,cmd,act,db}=setup(t);
  const show=()=>counter('red-flag',a.profile().scene,'',{},a.profile());
  a.visit('townHall');
  const first=show();await first.reply(read());first.btn('去中央车站').click();
  assert.equal(first.messages[0].destination,'station');assert.equal(first.requests.length,1);
  a.visit('1');act(cmd('join'));
  for(const edit of [{accepted:'no'},{step:1},{step:5,cleared:Array(10).fill('zuma')},
    {step:1,cleared:['zuma','zuma']},{step:1,cleared:['zuma','antguard']},
    {medal:true},{delivered:true},{server:9},{scene:'wrong'},{ticket:'x'}]){
    const visible=show(),d=read();Object.assign(d.book,edit);await visible.reply(d);
    assert.match(visible.byId('hint').textContent,/核对/);assert.equal(visible.adopted.length,0);
  }
  db.prepare('UPDATE flag_log SET mask=255 WHERE account=?').run(a.account);
  a.visit('townHall');const last=show();await last.reply(read());
  last.btn('交给市长').click();last.btn('确定').click();
  const bad=act(last.requests.at(-1).body);bad.receipt.after='x';
  await last.reply(bad);assert.match(last.byId('hint').textContent,/核对/);assert.equal(last.adopted.length,0);
});
