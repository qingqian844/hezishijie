import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';
import {createStore} from '../server/store.mjs';
import {SPORTS_WEEK} from '../server/sports-season.mjs';
import {KUNTA_RULES} from '../server/kunta-catalog.mjs';
import counter from './helpers/scene-counter.cjs';

const day=86400000;
const maxXp=Array.from({length:KUNTA_RULES.maxLevel-1},(_,i)=>KUNTA_RULES.xpBase+KUNTA_RULES.xpPerLevel*i).reduce((a,b)=>a+b);
function fixture(t,{joined=true,offset=day}={}){
 const g=sceneActivity(t),{store,db,player,now,tick}=g;
 const a=player('星光勇士','1'),{account,context}=a;
 const read=()=>store.getSports(account,context).sports;
 const week=read().wings.now.week;
 const join=(p=a,answers=[3,2,1])=>store.sportsAction(p.account,{action:'join',answers,
   ticket:store.getSports(p.account,p.context).sports.ticket,requestId:randomUUID()},p.context);
 function enroll(p){
  p.visit('midao');store.yinweiMissionAction(p.account,{action:'guard',missionId:1});
  store.kuntaAction(p.account,{action:'enroll',expectedRevision:0,requestId:randomUUID()},p.context);
 }
 if(joined)join();
 enroll(a);a.visit('tower1F');tick(offset);
 const send=(cmd,ctx=context)=>store.kuntaAction(account,cmd,ctx);
 const state=()=>store.getKunta(account).kunta;
 const score=()=>read().wings.now.matches.find(m=>m.id==='rush').me;
 const command=(action,extra)=>({action,requestId:randomUUID(),...extra});
 const start=(targetId=1000)=>command('startTower',{targetId,expectedRevision:state().revision});
 const step=(b,action='towerTurn')=>command(action,{battleId:b.id,targetId:b.target.targetId,
   ...(action==='towerTurn'?{move:'attack',turn:b.turn}:action==='skipTower'?{turn:b.turn,expectedRevision:state().revision}:{})});
 function finish(b=send(start()).kunta.tower){
  let last,result;
  while(b.status==='active'){
   assert.ok(b.turn<60);tick(401);last=step(b);result=send(last);b=result.kunta.tower;
  }
  return {b,result,last};
 }
 const xp=(value,id=account)=>db.prepare("UPDATE kunta_state SET data=json_set(data,'$.totalXp',?) WHERE account=?").run(value,id);
 function rival(name='小山雀',levelXp=0){
  const p=player(name,'midao');enroll(p);p.visit('meditationRoom');
  if(levelXp)xp(levelXp,p.account);
  return p;
 }
 function spar(p,mode='challenge'){
  const target=p.account,{day,venue}=store.getSparring(account,{target}).visit;
  return command('spar',{mode,day,server:1,target,opponent:target,expectedRevision:state().revision,opponentRevision:venue.kunta.revision});
 }
 const raw=()=>db.prepare('SELECT * FROM sports_wings ORDER BY rowid').all();
 const snapshot=()=>['sports_wings','sports_rings','sports_hearts','sports_scores','sports_diamonds','kunta_actions',
    'kunta_events','kunta_state','kunta_tower_battles','kunta_items','users'].map(t=>db.prepare('SELECT * FROM '+t+' ORDER BY rowid').all());
 const at=target=>tick(target-now());
 return {...g,a,account,context,join,enroll,read,week,send,state,score,start,step,finish,xp,rival,spar,raw,snapshot,at};
}

test('第五季 · 北京时间周五零点至周日零点，换周后保留上周杯榜。第五季不参与第一季补领',t=>{
 const {read,at,week,finish,raw}=fixture(t,{offset:0});
 const first=read(),s=first.wings;
 assert.equal(s.season,5);assert.equal(s.itemId,'60015');assert.equal(s.current,null);
 assert.equal(s.now.matches[0].state,'waiting');assert.equal(s.closes,week+day);
 at(week+day-1);assert.equal(read().wings.current,null);
 at(week+day);assert.equal(read().wings.current,'rush');
 const {b}=finish();assert.equal(b.receipt.sports.amount,10.4);
 at(week+day*3-1);assert.equal(read().wings.current,'rush');
 at(week+day*3);const closed=read().wings;
 assert.equal(closed.now.matches[0].state,'closed');assert.deepEqual(closed.now.board[0].cups,[1,0,0]);
 at(week+SPORTS_WEEK);const after=read();
 assert.equal(after.wings.last.matches[0].me.points,10.4);assert.equal(after.wings.now.matches[0].me.points,0);
 assert.deepEqual(after.wings.last.winners,[first.team]);
 assert.equal(after.prizes.last.champion.eligible,false);assert.equal(after.prizes.last.entered,false);
 assert.equal(raw().length,1);
});

test('隐卫冲冲冲 · 塔战按本次实际经验计算，按十分之一存整数，四季分数、日奖、首胜和原单互不串账',async t=>{
 const g=fixture(t),{a,account,week,read,score,state,send,start,step,finish,raw,context}=g;
 const post=await activityApi(t,g),before=read(),cmd=start();
 for(const patch of [{wingWeek:week},{sports:{}},{xpAdded:1000},{amount:33},{source:'fake'}])
  assert.equal((await post(a,'kunta/action',{...cmd,...patch})).status,400);
 const battle=(await post(a,'kunta/action',cmd)).kunta.tower;
 assert.equal(battle.wingWeek,undefined);
 const {b,result,last}=finish(battle);
 const expected={itemId:'60015',kind:'rush',source:'tower:'+b.id,amount:10.4,total:10.4,week,plays:1};
 assert.equal(result.growth.xpAdded,104);assert.deepEqual(result.growth.sports,expected);
 assert.deepEqual(b.receipt.sports,expected);assert.deepEqual(b.growth.sports,expected);
 assert.deepEqual((await post(a,'kunta/action',last)).growth.sports,expected);
 assert.equal(raw()[0].points,104);
 const again=finish();assert.equal(again.b.receipt.prize,'daily-claimed');assert.equal(again.b.receipt.sports,undefined);
 assert.deepEqual(score(),{points:10.4,plays:1,rank:1});assert.equal(state().totalXp,104);
 assert.equal(raw().length,1);assert.equal(a.profile().coins,3015);
 const current=read();
 for(const season of ['season','happy','unity','diamonds'])assert.deepEqual(current[season].now,before[season].now);
 assert.deepEqual(current.prizes,before.prizes);
 const reboot=createStore({filename:g.filename,now:g.now,getLiveActor:x=>g.actors.get(x)});
 try{
  assert.deepEqual(reboot.getSports(account,context).sports.wings,current.wings);
  assert.deepEqual(reboot.kuntaAction(account,last,context).growth.sports,expected);
 }finally{reboot.close();}
 const stale=step(battle);
 assert.throws(()=>send(stale));assert.equal(raw().length,1);
});

test('道场挑战 · 强敌败北仍按所得经验记分，低级对手、收徒、同点重试和对手账户单独核对',t=>{
 const {a,account,store,rival,state,send,score,raw,spar,week,read,xp}=fixture(t,{offset:day*2});
 a.visit('meditationRoom');const opponent=rival('铁锤勇士',maxXp);
 const before=store.getKunta(opponent.account).kunta;
 const first=spar(opponent),out=send(first);
 assert.equal(out.sparring.outcome,'lost');assert.equal(out.growth.xpAdded,56);
 assert.deepEqual(out.growth.sports,{week,itemId:'60015',kind:'rush',source:'spar:'+out.sparring.id,amount:5.6,total:5.6,plays:1});
 assert.deepEqual(send(first).growth,out.growth);assert.equal(raw().length,1);
 assert.deepEqual(store.getKunta(opponent.account).kunta,before);
 assert.equal(store.getSports(opponent.account,opponent.context).sports.wings.now.matches[0].me.points,0);
 assert.throws(()=>send(spar(opponent)),{code:'KUNTA_VISIT_PLAYED'});
 xp(5000);const other=rival('春风侠客'),win=send(spar(other));
 assert.equal(win.sparring.outcome,'won');assert.equal(win.growth.xpAdded,119);assert.equal(win.growth.sports.amount,11.9);
 assert.equal(win.growth.sports.total,17.5);assert.equal(state().totalXp,5119);
 assert.equal(send(spar(other,'recruit')).growth.sports,undefined);
 assert.equal(read().happy.now.matches[1].me.points,0);
 assert.deepEqual(score(),{points:17.5,plays:2,rank:1});
 assert.deepEqual(raw().map(r=>[r.account,r.points]),[[account,56],[account,119]]);
});

test('冲冲冲战绩 · 逐战显示翼数，守方看不到，拾取、原单重放及换周读取不另记分',t=>{
 const {a,account,store,rival,send,spar,xp,tick,week,at,raw,snapshot,score}=fixture(t);
 a.visit('meditationRoom');
 const strong=rival('石中剑',maxXp),weak=rival('春风侠客');
 const first=spar(strong),loss=send(first);
 assert.equal(loss.growth.sports.amount,5.6);
 tick(2000);xp(5000);
 const second=spar(weak),win=send(second);
 assert.equal(win.growth.sports.amount,11.9);
 assert.equal(win.growth.sports.total,17.5);
 const history=(who=account,direction='sent')=>store.getKuntaRecords(who,{direction}).records;
 const wings=()=>history().rows.map(r=>r.rewards.wingTenths);
 assert.deepEqual(wings(),[119,56]);
 for(const peer of [strong,weak]){
  const {total,rows:[r]}=history(peer.account,'received');
  assert.equal(total,1);assert.equal(r.sent,false);
  assert.equal(Object.hasOwn(r.rewards,'wingTenths'),false);
 }
 tick(2000);
 const collect={action:'sparCollect',requestId:randomUUID(),battleId:win.sparring.id,server:1,hits:[1,2]};
 const picked=send(collect);
 assert.deepEqual(send(collect).pickup,picked.pickup);
 const page=history();
 assert.deepEqual(wings(),[119,56]);
 assert.equal(page.rows[0].rewards.coins,win.growth.worldCoins+picked.pickup.worldCoins);
 assert.doesNotMatch(JSON.stringify(page),/sports|requestId|source|spar:/);
 assert.equal(score().points,17.5);
 at(week+SPORTS_WEEK);
 const replay=send(first);
 assert.equal(replay.replayed,true);assert.deepEqual(replay.growth,loss.growth);
 assert.equal(score().points,0);assert.equal(raw().length,2);
 const saved=snapshot();
 assert.deepEqual(history(),page);assert.deepEqual(history(account,'all').rows,page.rows);
 assert.deepEqual(snapshot(),saved);
});

test('冲冲冲战绩 · 只取本局实收，缺失或错配的旧回执保留其他奖励，满级只显示有分的一局',t=>{
 const {a,db,account,store,rival,send,spar,xp,raw}=fixture(t);
 a.visit('meditationRoom');xp(maxXp-3);
 const peer=rival(),near=send(spar(peer)),capped=rival('松林兔');
 assert.equal(near.growth.sports.amount,0.3);
 assert.equal(send(spar(capped)).growth.xpAdded,0);
 const rewards=p=>store.getKuntaRecords(account).records.rows.find(r=>r.account===p.account).rewards;
 const {wingTenths,...base}=rewards(peer);
 assert.equal(wingTenths,3);assert.equal(Object.hasOwn(rewards(capped),'wingTenths'),false);
 const clause=" WHERE account=? AND source_kind='sparring' AND json_extract(payload,'$.id')=?";
 const args=[account,near.sparring.id];
 const original=JSON.parse(db.prepare('SELECT payload FROM kunta_events'+clause).get(...args).payload);
 const write=db.prepare('UPDATE kunta_events SET payload=?'+clause);
 const s=original.sports;
 for(const sports of [undefined,null,{...s,itemId:'60012'},{...s,kind:'course'},{...s,source:'spar:other'},
     {...s,amount:'0.3'},{...s,amount:0.31},{...s,amount:0.4}]){
  write.run(JSON.stringify({...original,sports}),...args);
  assert.deepEqual(rewards(peer),base);
 }
 write.run(JSON.stringify(original),...args);
 assert.equal(rewards(peer).wingTenths,3);assert.equal(raw().length,1);
});

test('同一分榜 · 领取密使体验后闯塔翻倍，切磋和塔战的实得经验相加，等级封顶只算实际增加的零头',t=>{
 const {store,a,account,finish,score,send,state,rival,spar,xp,raw}=fixture(t);
 a.visit('4');const {day,slot,ticket}=store.getDreamTrial(account,a.context).trial;
 store.dreamTrialAction(account,{action:'claim',day,slot,ticket,requestId:randomUUID(),confirmed:true},a.context);
 a.visit('tower1F');const {b}=finish();
 assert.equal(b.receipt.envoyXp,2);assert.equal(b.receipt.xpAdded,208);assert.equal(b.receipt.sports.amount,20.8);
 a.visit('meditationRoom');xp(maxXp-3);const near=send(spar(rival()));
 assert.equal(near.growth.xpAdded,3);assert.equal(near.growth.sports.amount,0.3);
 assert.equal(near.growth.sports.total,21.1);assert.equal(state().totalXp,maxXp);
 const capped=send(spar(rival('松林兔')));
 assert.equal(capped.growth.xpAdded,0);assert.equal(capped.growth.sports,undefined);
 assert.deepEqual(score(),{points:21.1,plays:2,rank:1});assert.deepEqual(raw().map(r=>r.points),[208,3]);
});

test('勇气之翼 · 未报名、赛中补报、赛前开战、赛后结算和旧局都不补分，照常得角色经验',t=>{
 for(const mode of ['none','before','after','old','joinLate']){
  using entry=fixture(t,{joined:!['none','joinLate'].includes(mode),offset:0});
  const {send,start,db,finish,week,at,join,a,raw,state}=entry;
  at(week+(mode==='after'?3:1)*day+(['before','after'].includes(mode)?-100:1));
  const b=send(start()).kunta.tower;
  if(mode==='joinLate'){
   join();
  }
  if(mode==='old')db.prepare("UPDATE kunta_tower_battles SET data=json_remove(data,'$.wingWeek') WHERE id=?").run(b.id);
  const {b:end}=finish(b);
  assert.equal(end.status,'won');assert.equal(state().totalXp,104);
  assert.equal(end.receipt.sports,undefined);assert.equal(raw().length,0);
 }
});

test('隐卫冲冲冲 · 同站、同场景、同会话才可参赛，无法用访客或离线身份提交别人的经验',t=>{
 for(const mode of ['tower','spar']){
  using entry=fixture(t);
  const {account,a,actors,rival,spar,raw,send,start,step,snapshot}=entry;
  if(mode==='spar')a.visit('meditationRoom');
  const cmd=mode==='tower'?start():spar(rival()),actor=actors.get(account),before=snapshot();
  const code=mode==='tower'?'SPORTS_TOWER_ROOM':'SPORTS_RUSH_ROOM';
  for(const patch of [{scene:'1'},{server:2},{sessionId:'other'},{owner:account},{teamId:9}]){
   actors.set(account,{...actor,...patch});assert.throws(()=>send(cmd),{code});
   assert.deepEqual(snapshot(),before);
  }
  actors.set(account,actor);
  if(mode==='tower'){
   const b=send(cmd).kunta.tower;
   actors.delete(account);assert.throws(()=>send(step(b)),{code});
   assert.equal(send(step(b,'abandonTower')).kunta.tower.status,'abandoned');assert.equal(raw().length,0);
  }else assert.equal(send(cmd).growth.sports.plays,1);
 }
});

test('勇气之翼 · 塔战、道场结算写入失败可整单重试，经验、分数和回执同时回滚',t=>{
 for(const mode of ['tower','spar'])for(const table of ['sports_wings','kunta_actions']){
  using entry=fixture(t);
  const {db,send,start,step,tick,score,snapshot,a,rival,spar}=entry;
  let cmd,b,before;
  if(mode==='tower'){
   b=send(start()).kunta.tower;
   while(b.turn<3){tick(401);b=send(step(b)).kunta.tower;}
   tick(401);cmd=step(b);
  }else{a.visit('meditationRoom');cmd=spar(rival());}
  before=snapshot();
  db.exec("CREATE TRIGGER stop_record BEFORE INSERT ON "+table+" BEGIN SELECT RAISE(ABORT,'stop record'); END");
  assert.throws(()=>send(cmd),/stop record/);
  assert.deepEqual(snapshot(),before);assert.equal(score().plays,0);
  db.exec('DROP TRIGGER stop_record');
  const r=send(cmd);
  assert.deepEqual(send(cmd).growth.sports,r.growth.sports);assert.equal(score().points,r.growth.xpAdded/10);
  assert.equal(score().plays,1);
 }
});

test('隐卫冲冲冲 · 跳过演出仍按角色实得经验结算，连点重试不多扣，零经验战果不记场次',t=>{
 for(const id of [1000,1004]){
  using entry=fixture(t);
  const {db,store,account,send,step,start,score,raw}=entry;
  db.prepare("UPDATE kunta_state SET data=json_set(data,'$.secretOrders',20) WHERE account=?").run(account);
  store.exchangeBoxCrystals(account,{requestId:randomUUID(),quantity:2,coinsPerCrystal:1000});
  const b=send(start(id)).kunta.tower,cmd=step(b,'skipTower'),r=send(cmd);
  assert.equal(r.kunta.tower.status,id===1000?'won':'lost');
  assert.equal(score().points,r.growth.xpAdded/10);
  assert.deepEqual(send({...cmd,requestId:randomUUID()}).kunta.tower.receipt,r.kunta.tower.receipt);
  assert.equal(store.getBoxCrystals(account).boxCrystals.balance,0);
  assert.equal(raw().length,id===1000?1:0);assert.equal(score().plays,raw().length);
 }
});

test('第五季分榜 · 非赛日引导练习，赛日展示真实小数，拒绝错误的道具、赛段与额外小数位',async t=>{
 const {a,account,store,context,at,week,finish}=fixture(t,{offset:0});
 async function open(patch){
  const ui=counter('sports','tower1F','#wings',{},a.profile());
  const payload=store.getSports(account,context);patch?.(payload.sports.wings);
  await ui.reply(payload);return ui;
 }
 const waiting=await open();
 assert.match(waiting.byId('hint').textContent,/可练习，不计分/);
 at(week+day);finish();
 for(const [label,destination] of [['去道场切磋','rush'],['去使命之塔','tower'],['去密道找守卫','towerGuard']]){
  const ui=await open();ui.btn(label).click();
  assert.equal(ui.messages.at(-1).destination,destination);assert.equal(ui.requests.length,1);
 }
 for(const patch of [v=>v.itemId='60020',v=>v.current=null,v=>v.closes=v.time,v=>v.closes++,v=>v.now.matches[0].me.points=10.41,
  v=>v.now.matches[0].rows[0].points='10.4',v=>v.now.board[0].points=-0.1]){
  const ui=await open(patch);assert.equal(ui.btn('去道场切磋'),undefined);assert.equal(ui.messages.length,0);
 }
});

test('四队累计 · 不同账号的 0.1 和 0.2 与另一队的 0.3 并列，个人名次仍分别计算',t=>{
 const {store,a,account,at,week,join,read,raw,xp,rival}=fixture(t);
 a.visit('meditationRoom');const peer=rival('远山'),other=rival('小海'),dummy=rival('小风');
 join(peer);join(other,[2,3,0]);
 for(const [p,part] of [[a,1],[peer,2],[other,3]]){
  xp(maxXp-part,p.account);
  const target=dummy.account,{day,venue}=store.getSparring(p.account,{target}).visit;
  const cmd={action:'spar',mode:'challenge',requestId:randomUUID(),day,server:1,target,opponent:target,
    expectedRevision:store.getKunta(p.account).kunta.revision,opponentRevision:venue.kunta.revision};
  assert.equal(store.kuntaAction(p.account,cmd,p.context).growth.sports.amount,part/10);
 }
 const match=p=>store.getSports(p.account,p.context).sports.wings.now.matches[0];
 assert.deepEqual([match(a).me.rank,match(peer).me.rank,match(other).me.rank],[3,2,1]);
 assert.deepEqual(match(a).rows.map(r=>[r.points,r.rank]),[[.3,1],[.3,1],[0,null],[0,null]]);
 assert.equal(raw().filter(r=>r.account===account).length,1);
 at(week+day*3);
 assert.deepEqual(read().wings.now.board.map(t=>t.cups[0]),[1,1,0,0]);
});

test('同一周的两项勇气之翼 · 个人单项独立，队伍总分和奖杯合并，未开赛日仍能前往小屋练习',async t=>{
 const {store,finish,account,week,actors,a,read,context,at,raw}=fixture(t);
 const check=async()=>{
  const ui=counter('sports','tower1F','#wings',{},a.profile());
  await ui.reply(store.getSports(account,context));return ui;
 };
 finish();const ui=await check();ui.btn('勇闯试炼场').click();
 assert.match(ui.byId('hint').textContent,/练习，不计分/);ui.btn('去试炼场闯关').click();
 assert.equal(ui.messages.at(-1).destination,'course');assert.equal(ui.requests.length,1);
 at(week+3*day);const on=await check();assert.match(on.byId('hint').textContent,/关卡数 × 20/);
 on.btn('去试炼场闯关').click();assert.equal(on.messages.at(-1).destination,'course');
 a.visit('spiritRoom');actors.get(account).owner=account;
 store.savePosition(account,{scene:'spiritRoom',server:1,visitOwner:account});
 store.chooseStarterSpirit(account,'numbMonkey');
 const act=b=>store.spiritAction(account,b,context);
 const s=store.getSpirits(account).spirits;
 let f=act({action:'startFight',mode:'course',instanceId:s.owned[0].instanceId,entries:0,stage:1,day:s.course.day}).fight;
 while(f.status==='active')f=act({action:'fightTurn',move:'element',fightId:f.fightId,expectedTurn:f.turn}).spirits.fight;
 assert.equal(f.reward.sports.total,20);assert.deepEqual(raw().map(r=>r.points),[104,200]);
 at(week+5*day);const {matches,board}=read().wings.now;
 assert.deepEqual(matches.slice(0,2).map(m=>m.me.points),[10.4,20]);
 assert.equal(board[0].points,30.4);assert.deepEqual(board[0].cups,[2,0,0]);
 const view=counter('sports','spiritRoom','#wings',{},a.profile());
 await view.reply(store.getSports(account,context));view.btn('奖杯总榜').click();
 assert.ok(view.elements.some(e=>e.isConnected&&e.textContent?.startsWith?.('30.4')));
});

test('第五季同一名队员 · 闯塔、五关试炼、换站收粉，跨周三杯共领一份冠军礼',t=>{
 const g=fixture(t),{a,player,store,actors,account,context,week,at,finish,read,raw,tick}=g;
 const friend=player('棉花田','farm');
 store.respondFriend(friend.account,store.requestFriend(account,friend.account).request.id,'accept');
 const home=(p,scene,server)=>{
  p.visit(scene,server);actors.get(p.account).owner=p.account;
  store.savePosition(p.account,{scene,server,visitOwner:p.account});
 };
 // 同一名队员沿常规动作结算三场，移动测试时钟，不写分数或奖杯。
 finish();
 assert.deepEqual(raw().map(r=>r.points),[104]);
 at(week+3*day);
 home(a,'spiritRoom',20);
 store.chooseStarterSpirit(account,'numbMonkey');
 const spirits=()=>store.getSpirits(account).spirits;
 const act=b=>store.spiritAction(account,b,context);
 for(let stage=1;stage<=5;stage++){
  const {owned,course}=spirits(),pet=owned[0],instanceId=pet.instanceId;
  if(pet.hp<pet.stats.maxHp||pet.mp<pet.stats.maxMp)act({action:'rest',instanceId});
  let f=act({action:'startFight',mode:'course',instanceId,entries:course.entries,stage,day:course.day}).fight;
  while(f.status==='active'){
   assert.ok(f.turn<30);
   f=act({action:'fightTurn',fightId:f.fightId,expectedTurn:f.turn,move:'element'}).spirits.fight;
  }
  assert.equal(f.status,'won');assert.equal(f.reward.sports.amount,20*stage);
  if(f.reward.chest)act({action:'openCourseChest',fightId:f.fightId,choice:'spring'});
 }
 assert.equal(spirits().course.compass.count,5);
 at(week+5*day);
 home(a,'farm',1);home(friend,'farm',1);
 const farm=(action,fields={})=>store.farmAction(account,{action,...fields},context);
 const cropId='22000001';
 farm('buy',{cropId,quantity:2});
 for(const plot of [0,1])farm('sow',{plot,cropId});
 tick(180010);
 for(const plot of [0,1])farm('harvest',{plot});
 const {quoteHash}=store.getFarm(account).farm.saleAllQuote;
 farm('sellAll',{quoteHash,requestId:randomUUID()});
 const butterflyId=farm('summonButterfly',{kind:'blue',requestId:randomUUID()}).butterfly.id;
 const {expiresAt}=farm('butterfly',{owner:friend.account,butterflyId}).visit;
 at(expiresAt);home(a,'farm',20);
 // 灰蝶已经飞回，换站后仍需本人收粉，第三场尚未颁杯。
 const before=read().wings.now.board[0];
 assert.equal(before.points,310.4);assert.deepEqual(before.cups,[2,0,0]);
 assert.equal(store.getFarm(account).farm.pollen.flights[0].wingUntil,week+SPORTS_WEEK);
 const take=()=>farm('collectPollen',{butterflyId});
 const {gains,sports}=take().pollenHarvest;
 const n=Object.values(gains).reduce((sum,x)=>sum+x,0);
 assert.ok(n>=2);assert.equal(sports.amount,n);assert.equal(take().replayed,true);
 const expected=[104,200,400,600,800,1000,10*n];
 assert.deepEqual(raw().map(r=>r.points),expected);
 assert.ok(raw().every(r=>r.account===account&&r.week===week));
 at(week+SPORTS_WEEK);a.visit('1');
 const {wings,finale,prizes}=read(),team=wings.last.board[0];
 assert.ok(wings.now.matches.every(m=>m.me.plays===0));
 assert.deepEqual(wings.last.matches.map(m=>[m.me.points,m.me.plays]),[[10.4,1],[300,5],[n,1]]);
 assert.equal(team.points,(3104+10*n)/10);assert.deepEqual(team.cups,[3,0,0]);
 assert.deepEqual(wings.last.winners,[team.id]);assert.equal(finale.eligible,true);
 assert.equal(prizes.last.champion.eligible,false);
 // 同站同单查收据，换站需刷新。重新开一单也不能再领一次。
 const claim={action:'claim',kind:'finale',ticket:read().ticket,week,requestId:randomUUID()};
 const coins=a.profile().coins;
 const gift=store.sportsAction(account,claim,context);
 const again=store.sportsAction(account,claim,context);
 assert.ok(again.replayed);assert.deepEqual(again.receipt,gift.receipt);
 a.visit('1',20);
 assert.throws(()=>store.sportsAction(account,claim,context),{code:'SPORTS_STALE'});
 const duplicate={...claim,ticket:read().ticket,requestId:randomUUID()};
 assert.throws(()=>store.sportsAction(account,duplicate,context),{code:'SPORTS_CLAIMED'});
 assert.equal(a.profile().coins,coins+10000);assert.equal(read().finale.via,'finale');
 assert.equal(spirits().eggs.filter(e=>e.eggId===gift.receipt.eggId).length,1);
 assert.equal(store.getHome(account).home.themeInventory.filter(h=>h.id===gift.receipt.copyId).length,1);
 assert.deepEqual(raw().map(r=>r.points),expected);
});

test('第五季公告 · 保留选中的比赛，非赛日只练习，读榜不自动报名或开打',async t=>{
 const {a,account,store,context,at,week,read,raw}=fixture(t,{offset:0});
 for(const [dayIndex,event,label,action] of [[1,'course','去试炼场闯关','course'],[3,'rush','去使命之塔','tower']]){
  at(week+dayIndex*day);
  const view=counter('sports','tower1F','#wings-'+event,{},a.profile());
  await view.reply(store.getSports(account,context));
  assert.match(view.byId('title').textContent,/勇气之翼分榜/);
  assert.match(view.byId('hint').textContent,/不计分/);
  assert.equal(view.messages.length,0);
  assert.equal(view.requests.length,1);
  view.btn(label).click();
  assert.equal(view.messages.at(-1).destination,action);
  assert.equal(view.requests.length,1);
  assert.equal(read().wings.now.matches.find(m=>m.id===event).me.plays,0);
 }
 assert.equal(raw().length,0);
});

test('隐卫冲冲冲 · 实得五点只记半个，战报、个人、队伍和上周榜均不取整',t=>{
 const {a,read,send,spar,rival,xp,raw,at,week}=fixture(t);
 a.visit('meditationRoom');xp(maxXp-5);
 const cmd=spar(rival()),first=send(cmd);
 assert.equal(first.growth.xpAdded,5);assert.equal(first.growth.sports.amount,.5);
 assert.equal(send(cmd).growth.sports.total,.5);
 const check=table=>{
  assert.equal(table.matches[0].me.points,.5);
  assert.equal(table.matches[0].rows[0].points,.5);
  assert.equal(table.board.find(r=>r.id===read().team).points,.5);
 };
 check(read().wings.now);
 at(week+7*day);check(read().wings.last);
 assert.deepEqual(raw().map(row=>row.points),[5]);
});

test('第五季换场 · 停在分榜时按服务端钟只重读，保留手选单项，旧按钮不能自动带路',async t=>{
 const {a,account,context,store,at,week,now,raw}=fixture(t);
 const make=async(hash,days=3,delay=0)=>{
  at(week+days*day-1200);
  const timers=new Map();
  let serial=0;
  const extra={
   Date:class extends Date{static now(){return now()+2800000;}},
   setTimeout(fn,ms){timers.set(++serial,{fn,ms});return serial;},
   clearTimeout(id){timers.delete(id);}
  };
  const ui=counter('sports','tower1F',hash,extra,a.profile());
  const read=()=>ui.reply(store.getSports(account,context));
  const scheduled=()=>{assert.equal(timers.size,1);return [...timers.values()][0];};
  const snapshot=store.getSports(account,context);
  if(delay)at(now()+delay);
  await ui.reply(snapshot);
  return {...ui,read,timers,scheduled};
 };
 const ui=await make('#wings');
 assert.ok(ui.btn('去道场切磋'));
 const old=ui.btn('去使命之塔'),stale=ui.scheduled();
 at(week+3*day-300);ui.btn('隐卫冲冲冲').click();
 const due=ui.scheduled();
 assert.ok(due.ms>=300&&due.ms<=500);
 at(week+3*day);stale.fn();assert.equal(ui.requests.length,1);
 due.fn();old.click();
 assert.equal(ui.requests.length,2);assert.equal(ui.messages.length,0);
 await ui.read();
 assert.equal(ui.btn('隐卫冲冲冲').attrs['aria-pressed'],'true');
 assert.match(ui.byId('hint').textContent,/练习，不计分/);
 const former=ui.scheduled();
 ui.btn('回到报名处').click();former.fn();
 assert.equal(ui.requests.length,2);
 // The old board alarm is cancelled. The roster follows first-season prizes.
 assert.notEqual(ui.scheduled(),former);
 assert.equal(ui.scheduled().ms,store.getSports(account,context).sports.season.closes-now()+10);
 // An 83 ms trip can land just before the deadline. Defer the
 // automatic lookup but do not let an old control open a late match.
 const lagged=await make('#wings',3,83);
 assert.equal(lagged.scheduled().ms,1210);
 const button=lagged.btn('去使命之塔'),early=lagged.scheduled();
 at(week+3*day);button.click();early.fn();
 assert.equal(lagged.requests.length,2);
 assert.equal(lagged.messages.length,0);
 await lagged.read();assert.ok(lagged.btn('去试炼场闯关'));
 const direct=await make('#wings');
 at(week+3*day);direct.scheduled().fn();await direct.read();
 assert.ok(direct.btn('去试炼场闯关'));assert.equal(direct.btn('去使命之塔'),undefined);
 const late=await make('#wings-pollen',7),before=late.btn('去蝴蝶之家');
 at(week+7*day);before.click();
 assert.equal(late.messages.length,0);assert.equal(late.requests.length,2);
 await late.read();assert.match(late.byId('hint').textContent,/现在不计分/);
 before.click();assert.equal(late.messages.length,0);
 late.btn('去蝴蝶之家').click();assert.equal(late.messages[0].destination,'pollen');
 const failed=await make('#wings-course',5);
 const departed=failed.btn('去试炼场闯关'),alarm=failed.scheduled();
 at(week+5*day);alarm.fn();
 failed.pending.shift().reject(Error('换场重读中断'));
 await new Promise(resolve=>setImmediate(resolve));
 departed.click();alarm.fn();
 assert.equal(failed.requests.length,2);
 assert.equal(failed.messages.length,0);
 failed.btn('刷新').click();await failed.read();
 assert.match(failed.byId('hint').textContent,/练习，不计分/);
 for(const card of [ui,lagged,direct,late,failed]){
  assert.ok(card.requests.every(r=>r.method==='GET'&&r.url==='/api/sports'));
  card.events.pagehide?.();assert.equal(card.timers.size,0);
 }
 assert.equal(raw().length,0);
});

test('第五季往周分榜 · 三场都能查旧成绩，回本周才出发，旧按钮和刷新不带路',async t=>{
 const {a,account,context,store,at,week,raw}=fixture(t);
 const routes=[
  [1,'rush','隐卫冲冲冲',['去道场切磋','去使命之塔','去密道找守卫']],
  [3,'course','勇闯试炼场',['去试炼场闯关','去精灵小屋']],
  [5,'pollen','花粉大采集',['去蝴蝶之家']]
 ];
 for(const [offset,id,name,links] of routes){
  at(week+offset*day);
  const ui=counter('sports','tower1F','#wings-'+id,{},a.profile());
  const read=()=>ui.reply(store.getSports(account,context));
  const tap=label=>{assert.ok(ui.btn(label),label);ui.btn(label).click();};
  await read();
  for(const text of links)assert.ok(ui.btn(text),text);
  const stale=ui.btn(links[0]);
  tap('看上周');stale.click();
  for(const [,,event,buttons] of routes){
   tap(event);
   assert.equal(ui.btn(event).attrs['aria-pressed'],'true');
   assert.match(ui.byId('hint').textContent,/上周已结算/);
   assert.doesNotMatch(ui.byId('hint').textContent,/可练习|不计分/);
   for(const text of buttons)assert.equal(ui.btn(text),undefined,text);
  }
  tap(name);tap('刷新分榜');await read();
  assert.ok(ui.btn('看本周'));assert.equal(ui.btn(links[0]),undefined);
  assert.equal(ui.messages.length,0);assert.equal(ui.requests.length,2);
  tap('看本周');assert.equal(ui.btn(name).attrs['aria-pressed'],'true');
  assert.doesNotMatch(ui.byId('hint').textContent,/上周已结算|不计分/);
  tap(links[0]);assert.equal(ui.messages.length,1);
  assert.equal(ui.messages[0].destination,id);assert.equal(ui.requests.length,2);
 }
 assert.equal(raw().length,0);
});

test('第五季奖杯 · 道场和塔内按开赛时刻选分榜，赛外保留各自入口，专门的旧赛季链接不被覆盖',async t=>{
 const {a,account,context,store,week,at,raw}=fixture(t,{offset:0,joined:false});
 const open=async(scene,time,hash='#board')=>{
  a.visit(scene);at(time);
  const ui=counter('sports',scene,hash,{},a.profile());
  await ui.reply(store.getSports(account,context));
  assert.equal(ui.messages.length,0);assert.equal(ui.requests.length,1);
  return ui;
 };
 for(const scene of ['meditationRoom','towerHall','tower1F','tower9F']){
  const fallback=scene==='meditationRoom'?'快乐之心':'团结圈圈';
  for(const [time,title] of [[day-1,fallback],[day,'勇气之翼'],[3*day-1,'勇气之翼'],[3*day,fallback]]){
   const ui=await open(scene,week+time);
   assert.ok(ui.byId('title').textContent.includes(title+'分榜'),scene+' '+time);
   assert.ok(ui.btn('我要加入'));
   assert.equal(!!ui.btn('同场 · 我是耐力王'),scene==='meditationRoom'&&time===3*day-1);
  }
  const pinned=await open(scene,week+2*day,scene==='meditationRoom'?'#happy':'#unity');
  assert.ok(pinned.byId('title').textContent.includes(fallback+'分榜'));
 }
 for(const scene of ['1','4','midao']){
  const view=await open(scene,week+day);
  assert.match(view.byId('title').textContent,/活力丝带分榜/);
 }
 assert.equal(store.getSports(account,context).sports.team,null);
 assert.equal(raw().length,0);
});

test('第五季奖杯 · 同场两项可来回切换，刷新保留手选，往周不混入本周的比赛入口',async t=>{
 const {a,account,context,actors,store,week,at,raw}=fixture(t);
 for(const [scene,offset,other,name,title,shortcut] of [
  ['meditationRoom',2,'我是耐力王','隐卫冲冲冲','快乐之心','去道场切磋'],
  ['spiritRoom',3,'寻宝之旅','勇闯试炼场','友谊之钻','去试炼场闯关']
 ]){
  a.visit(scene);at(week+day*offset);
  if(scene==='spiritRoom'){
   actors.get(account).owner=account;
   store.savePosition(account,{scene,server:1,visitOwner:account});
  }
  const ui=counter('sports',scene,scene==='spiritRoom'?'#spiritRoom':'#board',{},a.profile());
  const read=()=>ui.reply(store.getSports(account,context));
  const tap=label=>{assert.ok(ui.btn(label),label);ui.btn(label).click();};
  await read();
  assert.match(ui.byId('title').textContent,/勇气之翼分榜/);assert.ok(ui.btn(shortcut));
  const stale=ui.btn('同场 · '+other);stale.click();
  assert.ok(ui.byId('title').textContent.includes(title+'分榜'));
  tap('刷新分榜');await read();
  assert.ok(ui.byId('title').textContent.includes(title+'分榜'));
  tap('同场 · '+name);stale.click();
  assert.match(ui.byId('title').textContent,/勇气之翼分榜/);
  tap('看上周');assert.equal(ui.btn('同场 · '+other),undefined);
  tap('看本周');assert.ok(ui.btn('同场 · '+other));
  tap('第一季');tap('刷新分榜');await read();
  assert.match(ui.byId('title').textContent,/活力丝带分榜/);
  assert.equal(ui.requests.length,3);assert.equal(ui.messages.length,0);
 }
 assert.equal(raw().length,0);
});

test('第五季奖杯 · 只在自己的精灵小屋直达试炼，赛前和结束后回到原来赛程',async t=>{
 const {a,actors,account,context,store,player,at,week}=fixture(t);
 const peer=player('火轮','1');
 store.respondFriend(peer.account,store.requestFriend(account,peer.account).request.id,'accept');
 a.visit('spiritRoom');
 for(const [time,owner,title] of [
  [day*3-1,account,'友谊之钻'],[day*3,account,'勇气之翼'],
  [day*3,peer.account,'友谊之钻'],[day*4,peer.account,'团结圈圈'],
  [day*5-1,account,'勇气之翼'],[day*5,account,'团结圈圈']
 ]){
  at(week+time);
  actors.get(account).owner=owner;
  store.savePosition(account,{scene:'spiritRoom',server:1,visitOwner:owner});
  const ui=counter('sports','spiritRoom','#spiritRoom',{},a.profile());
  await ui.reply(store.getSports(account,context));
  assert.ok(ui.byId('title').textContent.includes(title+'分榜'));
  assert.equal(!!ui.btn('去试炼场闯关'),title==='勇气之翼');
  assert.equal(ui.messages.length,0);assert.equal(ui.requests.length,1);
 }
});
