import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';
import {createStore} from '../server/store.mjs';
import {LIFE_RULES} from '../server/life-catalog.mjs';
import {SPORTS_WEEK} from '../server/sports-season.mjs';
import counter from './helpers/scene-counter.cjs';

function fixture(t){
  const game=sceneActivity(t),{player,store,actors,tick}=game;
  const read=p=>store.getSports(p.account,p.context).sports;
  function member(name='小农夫',answers=[3,2,1]){
    const p=player(name,'1');
    store.sportsAction(p.account,{action:'join',ticket:read(p).ticket,answers,requestId:randomUUID()},p.context);
    return p;
  }
  function enter(p,owner=p.account){
    p.visit('farm');
    actors.get(p.account).owner=owner;
    store.savePosition(p.account,{scene:'farm',server:1,visitOwner:owner});
  }
  const farm=(p,body)=>store.farmAction(p.account,body,p.context);
  function sow(p,plot=0,cropId='22000002',care=false){
    farm(p,{action:'buy',cropId});
    const {planting}=farm(p,{action:'sow',cropId,plot});
    if(care)for(const action of ['water','sun'])farm(p,{action,plot});
    return {action:'harvest',...planting};
  }
  const mature=()=>tick(1800000);
  return {...game,member,read,enter,farm,sow,mature};
}

test('快乐之心 · 报名后按实际入库量计分，照料、个人名次、队内合计和转盘隔离',async t=>{
  const g=fixture(t),{member,read,enter,farm,sow,mature,db}=g,request=await activityApi(t,g);
  const a=member(),b=member('红叶',[0,1,3]),c=member('绿叶');
  const before=read(a);
  assert.equal(before.happy.itemId,'60012');
  assert.equal(before.happy.current,'harvest');
  const picks=[a,b,c].map((p,i)=>{enter(p);return sow(p,0,i?'22000002':'22000001',!i);});
  const first=picks[0];
  assert.throws(()=>farm(a,first),{code:'CROP_NOT_READY'});
  mature();
  for(const extra of [{points:999},{quantity:100},{owner:b.account},{sports:{}},{week:0}])
    assert.equal((await request(a,'farm/action',{...first,...extra})).status,400);
  const result=await request(a,'farm/action',first);
  assert.equal(result.status,200,result.message);
  assert.equal(result.harvest.quantity,13);
  assert.equal(result.farm.produce[first.cropId],13);assert.equal(result.farm.xp,result.harvest.xp);
  assert.equal(result.sports.amount,130);assert.equal(result.sports.total,130);
  assert.equal(result.sports.source,result.receiptId);
  assert.equal(result.sports.itemId,'60012');assert.equal(result.sports.kind,'harvest');
  const receipt=db.prepare("SELECT detail FROM farm_receipts WHERE id=?").get(result.receiptId);
  assert.deepEqual(JSON.parse(receipt.detail).sports,result.sports);
  for(const [p,cmd] of [[b,picks[1]],[c,picks[2]]])assert.equal(farm(p,cmd).sports.amount,90);
  const v=read(a),m=v.happy.now.matches[0];
  assert.deepEqual(m.me,{points:130,plays:1,rank:1});
  assert.deepEqual(m.rows.map(r=>r.points),[220,90,0,0]);
  assert.equal(read(b).happy.now.matches[0].me.rank,2);
  assert.ok(!JSON.stringify(v.happy).includes(b.account));
  assert.deepEqual(v.prizes,before.prizes);
  assert.ok(v.season.now.matches.every(x=>!x.me.plays));
  a.visit('1');
  const claim={action:'claim',kind:'wheel',week:v.happy.now.week,ticket:read(a).ticket,requestId:randomUUID()};
  assert.equal((await request(a,'sports/action',claim)).code,'SPORTS_PLAY');
  assert.equal((await request(a,'sports/action',{...claim,kind:'harvest'})).status,400);
});

test('快乐之心 · 满仓、结算中断、会话不同步均不吞作物，同株并发与重播只结算一次',async t=>{
  const g=fixture(t),{member,enter,sow,mature,store,db,actors,read}=g;
  const request=await activityApi(t,g),a=member();enter(a);
  const cmd=sow(a),{cropId}=cmd;mature();
  const second={account:a.account,context:store.createSession(a.account)};
  const saved=()=>JSON.parse(db.prepare('SELECT data FROM farms WHERE account=?').get(a.account).data);
  const setStock=n=>{const f=saved();f.produce[cropId]=n;db.prepare('UPDATE farms SET data=? WHERE account=?').run(JSON.stringify(f),a.account);};
  setStock(LIFE_RULES.maxCropInventory-1);
  assert.equal((await request(a,'farm/action',cmd)).code,'PRODUCE_CAPACITY');
  setStock(0);
  const before=saved();
  db.exec("CREATE TRIGGER stop_harvest BEFORE INSERT ON farm_receipts WHEN NEW.action='harvest' BEGIN SELECT RAISE(ABORT,'rollback'); END;");
  assert.throws(()=>g.farm(a,cmd),/rollback/);
  db.exec('DROP TRIGGER stop_harvest');
  assert.deepEqual(saved(),before);assert.equal(read(a).happy.now.matches[0].me.points,0);
  const live=actors.get(a.account);
  for(const patch of [{server:2},{owner:'7999999'},{scene:'1'}]){
    actors.set(a.account,{...live,...patch});
    assert.equal((await request(a,'farm/action',cmd)).status,409);
  }
  actors.set(a.account,live);
  assert.equal((await request(second,'farm/action',cmd)).status,409);
  assert.deepEqual(saved(),before);
  const pick=p=>request(p,'farm/action',cmd);
  const both=await Promise.all([pick(a),pick(second),pick(a)]);
  const fresh=both.filter(x=>x.status===200&&!x.replayed);
  assert.equal(fresh.length,1);assert.equal(both.filter(x=>x.replayed).length,1);
  const again=await pick(a);assert.equal(again.replayed,true);
  assert.equal(again.receiptId,fresh[0].receiptId);assert.deepEqual(again.sports,fresh[0].sports);
  const next=sow(a);mature();
  assert.equal((await pick(a)).replayed,true);
  assert.equal(saved().plots[0].plantedAt,next.plantedAt);assert.equal(saved().produce[cropId],9);
  assert.deepEqual(read(a).happy.now.matches[0].me,{points:90,plays:1,rank:1});
  assert.equal(g.farm(a,next).sports.total,180);
  assert.equal(db.prepare("SELECT count(*) n FROM farm_receipts WHERE action='harvest'").get().n,2);
});

test('快乐之心 · 只按收获时刻判断，教学、未报名、非农场和访客不记，周四零点分周',t=>{
  const {member,player,enter,sow,farm,mature,tick,now,read}=fixture(t);
  const a=member(),b=player('新同学','1');
  enter(b);
  const none=sow(b);mature();assert.equal(farm(b,none).sports,undefined);
  enter(a);assert.equal(farm(a,{action:'lessonStep',courseId:'harvest',step:'harvest'}).sports,undefined);
  a.visit('1');const away=sow(a);mature();assert.equal(farm(a,away).sports,undefined);
  enter(a,b.account);const one=sow(a);mature();
  assert.throws(()=>farm(a,one),{code:'SPORTS_FARM_ROOM'});
  enter(a);
  const two=sow(a,1),three=sow(a,2);
  const {week}=read(a).happy.now;
  tick(week+2*86400000-1-now());assert.equal(farm(a,one).sports.amount,90);
  tick(1);assert.equal(farm(a,two).sports,undefined);
  assert.equal(read(a).happy.now.matches[0].state,'closed');
  tick(week+SPORTS_WEEK-now());
  const late=farm(a,three);assert.equal(late.sports.week,week+SPORTS_WEEK);
  assert.equal(farm(a,one).sports.week,week);
  const v=read(a);assert.equal(v.happy.now.matches[0].me.plays,1);
  assert.equal(v.happy.last.matches[0].me.points,90);
  assert.equal(v.prizes.last.champion.eligible,false);
});

test('快乐之心 · 第一季有已领记录的旧库重开，分榜与原收据不变',t=>{
  const {member,read,store,filename,now,actors,db,tick}=fixture(t);
  const a=member(),week=read(a).season.now.week;
  db.prepare("INSERT INTO sports_scores VALUES(?,?,'craft',16,1)").run(a.account,week);
  tick(2*86400000);
  const body={action:'claim',kind:'craft',week,ticket:read(a).ticket,requestId:randomUUID()};
  const old=store.sportsAction(a.account,body,a.context),initial=read(a);
  store.close();
  db.exec('DROP TABLE sports_hearts');
  const reopened=createStore({filename,now,getLiveActor:account=>actors.get(account)});
  try{
    const result=reopened.sportsAction(a.account,body,a.context);
    assert.equal(result.replayed,true);assert.deepEqual(result.receipt,old.receipt);
    assert.deepEqual(result.sports.season,initial.season);assert.deepEqual(result.sports.prizes,initial.prizes);
    assert.equal(result.sports.happy.now.matches[0].me.points,0);
  }finally{reopened.close();}
});

test('第二季分榜 · 同一周切换赛季、返回与前往自家农场，不代收、不带入第一季领奖按钮',async t=>{
  const {member,store}=fixture(t),p=member();
  const ui=counter('sports','1','#board',{},p.profile());
  await ui.reply(store.getSports(p.account,p.context));
  const press=label=>{assert.ok(ui.btn(label),label);ui.btn(label).click();};
  press('看上周');press('第二季');
  assert.ok(ui.btn('看本周'));assert.ok(!ui.btn('去自家农场'));assert.ok(!ui.btn('领奖台'));
  press('看本周');press('第一季');assert.ok(ui.btn('去打造家具'));
  press('第二季');assert.match(ui.byId('hint').textContent,/每份.*10/);
  press('去自家农场');assert.equal(ui.messages.at(-1).destination,'harvest');
  assert.equal(ui.requests.length,1);
});
