import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';
import {SPORTS_WEEK} from '../server/sports-season.mjs';
import {createStore} from '../server/store.mjs';
import counter from './helpers/scene-counter.cjs';

const day=86400000,cotton='22000001',berry='22000002';
const order=(batches=1,orderId='local-niuniu-cotton')=>({orderId,batches,requestId:randomUUID()});
function setup(t,days=2){
  const g=sceneActivity(t),{store,actors,player,db,tick}=g;
  const a=player('春花','1'),b=player('秋月','1');
  const read=(p=a)=>store.getSports(p.account,p.context).sports;
  const join=p=>store.sportsAction(p.account,{action:'join',answers:[3,2,1],ticket:read(p).ticket,requestId:randomUUID()},p.context);
  function farm(p,owner=p){
    p.visit('farm');actors.get(p.account).owner=owner.account;
    store.savePosition(p.account,{scene:'farm',server:1,visitOwner:owner.account});
  }
  function fill(p,produce){
    store.getFarm(p.account);
    const data=JSON.parse(db.prepare('SELECT data FROM farms WHERE account=?').get(p.account).data);
    Object.assign(data.produce,produce);
    db.prepare('UPDATE farms SET data=? WHERE account=?').run(JSON.stringify(data),p.account);
  }
  join(a);farm(a);farm(b);tick(days*day);
  const sell=(cmd=order(),p=a)=>store.farmDeliveryAction(p.account,cmd,p.context);
  const score=()=>read().unity.now.matches[1].me;
  const snapshot=()=>['users','farms','farm_receipts','farm_delivery_sales','farm_delivery_relations','sports_rings','mission_progress','mission_receipts']
    .map(table=>db.prepare('SELECT * FROM '+table+' ORDER BY rowid').all());
  return {...g,read,a,b,join,farm,fill,sell,score,snapshot};
}

test('送货小行家 · 多批与不同作物按真实货款累计，同一订单只结算一次，重读与重启保留原单',async t=>{
  const g=setup(t),{store,a,read,fill,score,db}=g,request=await activityApi(t,g);
  // Two batches delivered before the competition. Their favor counts for
  // the introduction, their coins never enter the current scoreboard.
  db.prepare('INSERT INTO farm_delivery_relations VALUES(?,?,?,?)').run(a.account,'nnxz_1',2,g.now()-day*7);
  fill(a,{[cotton]:150,[berry]:80});
  const before=read(),body=order(2),post=cmd=>request(a,'farm/deliveries',cmd);
  assert.equal(before.unity.current,'delivery');assert.equal(score().points,0);
  for(const extra of [{sports:{}},{amount:4},{points:100},{coins:1},{week:1},{source:'old'}])
    assert.equal((await post({...body,...extra})).status,400);
  const replies=await Promise.all([post(body),post(body),post(body)]);
  assert.equal(replies.filter(r=>r.replayed===false).length,1);
  const r=replies.find(row=>!row.replayed),s=r.sale;
  for(const reply of replies)assert.deepEqual(reply.sale,s);
  assert.equal(s.quantity,100);assert.equal(s.coins,200);assert.equal(s.crystals,8);assert.equal(s.favorDelta,2);
  assert.deepEqual(s.sports,{itemId:'60013',kind:'delivery',week:before.unity.now.week,source:r.receiptId,amount:200,total:200,plays:1});
  assert.equal((await post({...body,batches:1})).code,'DELIVERY_REQUEST_CONFLICT');
  const fruit=await post(order(1,'local-granny-strawberry'));
  assert.equal(fruit.sale.sports.amount,160);assert.equal(fruit.sale.sports.total,360);
  assert.equal(fruit.profile.coins,3360);
  assert.deepEqual(score(),{points:360,plays:2,rank:1});
  assert.equal(read().unity.now.matches[1].rows.find(x=>x.id===before.team).points,360);
  assert.deepEqual(read().happy,before.happy);assert.deepEqual(read().prizes,before.prizes);
  assert.deepEqual(read().season,before.season);
  const saved=(await request(a,'farm/deliveries')).delivery.history;
  assert.deepEqual(saved,[fruit.sale,s]);assert.deepEqual((await post(body)).sale,s);
  assert.equal(db.prepare('SELECT count(*) n FROM sports_rings').get().n,2);
  const reboot=createStore({filename:g.filename,now:g.now,getLiveActor:x=>g.actors.get(x)});
  try{
    assert.deepEqual(reboot.getFarmDeliveries(a.account).delivery.history,saved);
    assert.deepEqual(reboot.farmDeliveryAction(a.account,body,a.context).sale,s);
    assert.deepEqual(reboot.getSports(a.account,a.context).sports.unity,read().unity);
  }finally{reboot.close();}
});

test('送货小行家 · 七色花自动领奖、仓满待领与任务奖金都不污染宅急送货款',t=>{
  for(const full of [false,true]){
    const {a,fill,score,sell,read}=setup(t);a.mission('1006',4);
    fill(a,{[cotton]:100,'22000016':full?9999:0});
    const before=a.profile(),cmd=order(),r=sell(cmd);
    if(full)assert.ok(r.missionPending);else assert.equal(r.missionReward.coins,50);
    assert.equal(r.profile.coins,before.coins+100+(full?0:50));
    assert.equal(r.sale.sports.amount,100);
    assert.deepEqual(sell(cmd).sale,r.sale);assert.equal(score().points,100);
    assert.equal(read().unity.now.matches[0].me.points,0);
  }
});

test('送货小行家 · 已报名时复核本人同步房间，访客、错站或过期会话都不扣库存',t=>{
  const {a,b,actors,store,fill,snapshot,farm,sell}=setup(t);
  fill(a,{[cotton]:100});
  const before=snapshot(),actor=actors.get(a.account);
  for(const patch of [{server:2},{owner:b.account},{scene:'home'},{teamId:9}]){
    actors.set(a.account,{...actor,...patch});
    assert.throws(()=>sell(),{code:'SPORTS_FARM_ROOM'});
  }
  actors.set(a.account,actor);
  assert.throws(()=>store.farmDeliveryAction(a.account,order()),{code:'SPORTS_FARM_ROOM'});
  assert.deepEqual(snapshot(),before);
  store.respondFriend(b.account,store.requestFriend(a.account,b.account).request.id,'accept');
  farm(a,b);
  assert.throws(()=>sell(),{code:'DELIVERY_SCENE_REQUIRED'});
  farm(a);assert.equal(sell().sale.sports.amount,100);
});

test('送货小行家 · 未入队的原单不会补发，普通出售、清仓和收获只按农场原规则结算',t=>{
  const {a,b,store,tick,join,fill,farm,sell,score,read}=setup(t);
  fill(b,{[cotton]:100});
  const prior=order(),r=sell(prior,b);assert.equal(r.sale.sports,undefined);
  b.visit('1');join(b);farm(b);assert.deepEqual(sell(prior,b).sale,r.sale);
  assert.equal(read(b).unity.now.matches[1].me.points,0);
  const act=body=>store.farmAction(a.account,body,a.context);
  act({action:'buy',cropId:cotton});
  const {planting}=act({action:'sow',plot:0,cropId:cotton});tick(1800000);
  assert.equal(act({action:'harvest',...planting}).sports,undefined);
  assert.equal(act({action:'sell',cropId:cotton,quantity:1}).sale.coins,1);
  const {saleAllQuote}=store.getFarm(a.account).farm;
  act({action:'sellAll',quoteHash:saleAllQuote.quoteHash,requestId:randomUUID()});
  assert.equal(score().points,0);assert.equal(read().happy.now.matches[0].me.points,0);
  assert.throws(()=>sell(),{code:'DELIVERY_PRODUCE_REQUIRED'});
});

test('送货小行家 · 北京时间周六零点到周一零点，不设赛季上限，跨周重发只读当时的结果',t=>{
  const {read,a,fill,tick,now,sell,score}=setup(t,0);
  const week=read().unity.now.week;
  fill(a,{[cotton]:9999});
  tick(week+2*day-1-now());
  const early=order();assert.equal(sell(early).sale.sports,undefined);
  tick(1);
  const first=order(99),r=sell(first);
  assert.equal(r.sale.sports.amount,9900);
  tick(2*day-1);assert.equal(sell(order(98)).sale.sports.total,19700);
  tick(1);assert.equal(sell().sale.sports,undefined);
  tick(week+SPORTS_WEEK+2*day-now());assert.equal(score().points,0);
  assert.deepEqual(sell(first).sale,r.sale);assert.equal(sell(early).sale.sports,undefined);
  assert.equal(read().unity.last.matches[1].me.points,19700);assert.equal(score().points,0);
});

test('送货小行家 · 记分或流水写入失败，库存、货款和积分一起回滚',t=>{
  for(const table of ['sports_rings','farm_delivery_sales']){
    const {a,db,fill,snapshot,sell,score}=setup(t);fill(a,{[cotton]:50});
    const before=snapshot(),cmd=order();
    db.exec("CREATE TRIGGER stop_delivery BEFORE INSERT ON "+table+" BEGIN SELECT RAISE(ABORT,'test order'); END");
    assert.throws(()=>sell(cmd),/test order/);assert.deepEqual(snapshot(),before);
    db.exec('DROP TRIGGER stop_delivery');
    assert.equal(sell(cmd).sale.sports.amount,100);assert.equal(sell(cmd).replayed,true);
    assert.equal(score().points,100);
  }
});

test('送货小行家 · 农场奖杯按服务端赛程选中收获或送货，允许切季，跳转不直接出售',async t=>{
  for(const days of [0,2]){
    const {store,a}=setup(t,days),ui=counter('sports','farm','#farm',{},a.profile());
    await ui.reply(store.getSports(a.account,a.context));
    const title=days?'团结圈圈分榜':'快乐之心分榜';
    assert.ok(ui.elements.some(el=>el.isConnected&&el.textContent===title));
    ui.btn('第一季').click();ui.btn('第三季').click();
    if(days){ui.btn('去农产宅急送').click();assert.equal(ui.messages.at(-1).destination,'delivery');}
    else ui.btn('去小屋拜访好友').click();
    assert.equal(ui.requests.length,1);
  }
});
