import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createDadaFleet,DADA} from '../server/dada-fleet.mjs';
import {sceneActivity} from './helpers/scene-activity.mjs';
import {count} from '../server/island-inventory.mjs';
import {MINING_RULES} from '../server/mining-catalog.mjs';

const quantity=(p,id)=>count(p.profile().inventory.items,id);
function edit(x,p,change){
  const data=p.profile();change(data);
  x.db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(data),p.account);
}

test('哒哒号只结算有效鸣笛且在场的同船乘客；断线续战，事务失败可重试，海滩不重复领取',t=>{
  const x=sceneActivity(t),{store,db}=x;
  const [a,b,observer,departed,away]=['明','月','照','大','海'].map(n=>x.player('水手'+n,'matou'));
  const seat=[a,b,observer,departed,away],start=x.now();
  const fleet=createDadaFleet((server,id,accounts)=>{
    const riders=accounts.map(account=>({account,sessionId:seat.find(q=>q.account===account).context.sessionId}));
    const entries=store.settleDada(server,id,riders);
    return new Map(entries.map(({profile,potion})=>[profile.account,{potion}]));
  });
  const passengers=seat.map(q=>{
    const account=q.account,profile={server:1,scene:'matou',outfit:{hat:'swim'},inventory:{caps:[['swim','救生圈',0,'Infinity']]}};
    const trip=fleet.board({account,server:1,previous:'matou',previousServer:1,profile},start);
    q.visit('dada');assert.ok(trip.ok);return {account,server:1,voyageId:trip.id};
  });
  const [me,friend,quiet,other,gone]=passengers;
  const id=me.voyageId,at=id+DADA.warning+DADA.warningDuration;
  const chest=q=>store.getIsland(q.account,q.context).island.journal.seaChest;
  assert.equal(fleet.horn(quiet,id,at-1),false);
  for(const rider of [friend,other,gone])assert.ok(fleet.horn(rider,id,at));
  departed.visit('matou');x.actors.delete(away.account);
  assert.equal(fleet.board({account:b.account,server:1,profile:b.profile()},at+1000).id,id);
  for(let k=0;k<DADA.blows-4;k++)assert.ok(fleet.horn(me,id,at+k*DADA.hornGap));
  const end=at+DADA.hornGap*(DADA.blows-4);
  db.exec(`CREATE TRIGGER stop_drop BEFORE UPDATE OF profile ON users WHEN NEW.account='${a.account}'
    BEGIN SELECT RAISE(ABORT,'crash on victory'); END`);
  assert.throws(()=>fleet.horn(me,id,end),/crash on victory/);
  assert.equal(fleet.read(me,end).horns,DADA.blows-1);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM island_dada').get().n,0);
  assert.equal(quantity(b,'12127'),0);db.exec('DROP TRIGGER stop_drop');
  assert.equal(fleet.horn(me,id,end),true);assert.equal(fleet.horn(friend,id,end+1200),false);
  assert.equal(fleet.read(friend,end).seaReward.potion,true);
  assert.equal(fleet.read(quiet,end).seaReward,undefined);
  assert.deepEqual(store.settleDada(1,id,[{account:b.account,sessionId:b.context.sessionId}]),[]);
  for(const p of [observer,departed,away])assert.equal(quantity(p,'12127'),0);
  for(const p of [a,b])assert.equal(quantity(p,'12127'),1);
  assert.equal(chest(observer),null);assert.equal(chest(b).departure,id);
  const open=(changes={})=>store.islandAction(a.account,{action:'seaChest',departure:id,server:1,requestId:randomUUID(),...changes},a.context);
  assert.throws(()=>open(),{code:'ISLAND_ROOM'});a.visit('beach',2);
  assert.throws(()=>open({reward:500}),{code:'ISLAND_INPUT'});
  assert.throws(()=>open({departure:id+1}),{code:'ISLAND_SEA_CHEST'});
  assert.throws(()=>open({server:2}),{code:'ISLAND_SEA_CHEST'});
  const before=a.profile(),requestId=randomUUID();
  db.exec("CREATE TRIGGER stop_chest BEFORE INSERT ON island_receipts BEGIN SELECT RAISE(ABORT,'closed'); END");
  assert.throws(()=>open({requestId}),/closed/);assert.deepEqual(before,a.profile());assert.ok(chest(a));
  db.exec('DROP TRIGGER stop_chest');
  assert.deepEqual(open({requestId}).receipt.gems,['琥珀','樱桃石']);assert.equal(chest(a),null);
  assert.equal(open({requestId}).replayed,true);assert.throws(()=>open(),{code:'ISLAND_SEA_CHEST'});
  const after=a.profile();assert.equal(after.coins,before.coins);
  assert.deepEqual(after.inventory.gems,[...before.inventory.gems,['12036','琥珀'],['12037','樱桃石']]);
  assert.deepEqual(after.inventory.items,before.inventory.items);
  assert.ok(chest(b));assert.equal(store.getIsland(a.account,a.context).island.journal.opened,false);
});

test('满包不阻止船上他人获胜；补发暂存药水只补一份、无权限或错误场景不能记战果',t=>{
  const x=sceneActivity(t),p=x.player('满仓号','dada'),{store}=x,{account,context}=p;
  const id=x.now(),settle=(server,sessionId)=>store.settleDada(server,id,[{account,sessionId}]);
  assert.deepEqual(settle(2,context.sessionId),[]);assert.deepEqual(settle(1,'outdated'),[]);
  edit(x,p,data=>data.inventory.items.push(['黄药水','12127',3,1000000]));
  assert.equal(settle(1,context.sessionId)[0].potion,false);
  p.visit('beach');assert.deepEqual(store.settleDada(1,id+1,[{account,sessionId:context.sessionId}]),[]);
  const post=()=>store.islandAction(account,{requestId:randomUUID(),action:'seaChest',server:1,departure:id},context);
  const initial=p.profile();
  assert.throws(post,{code:'ISLAND_FULL'});assert.deepEqual(initial,p.profile());
  edit(x,p,data=>{
    data.inventory.items=[];
    data.inventory.gems=Array(MINING_RULES.maxInventory-1).fill(['12039','鹅卵石']);
  });
  assert.throws(post,{code:'ISLAND_FULL'});assert.equal(quantity(p,'12127'),0);
  edit(x,p,data=>data.inventory.gems=[]);assert.deepEqual(post().receipt.rewards,['12127']);
  assert.throws(post,{code:'ISLAND_SEA_CHEST'});assert.equal(quantity(p,'12127'),1);
});

test('绿洲未接东风任务也能得回天石，非正式时段、失败、重放不发；跨站限额及七大大单件出售',t=>{
  const x=sceneActivity(t),p=x.player('小气旋','6'),{store,db}=x,{account,context}=p;
  store.claimGift(account,'guard');store.updateProfile(account,{outfit:{hat:'guard'}});p.visit('oasis');
  const at=stamp=>x.tick(Date.parse('2026-12-'+stamp+'+08:00')-x.now());
  const post=body=>store.oasisAction(account,body,context);
  const battle=(win=true)=>{
    let r=post({action:'startWind',requestId:randomUUID()}).wind.round;
    assert.equal(r.counts,false);
    let last;
    while(!r.result){
      const [a,op,b]=r.expression.split(' '),m=Number(a),n=Number(b);
      last={action:'windAnswer',roundId:r.id,step:r.step,answer:win?({'+':m+n,'−':m-n,'×':m*n,'÷':m/n})[op]:999};
      r=post(last).wind.round;
    }
    assert.equal(post(last).replayed,true);return r.result;
  };
  at('10T16:59:30');assert.deepEqual(battle(),{reason:'won',credited:false});
  at('10T17:00:00');assert.equal(battle(false).stone,undefined);assert.equal(quantity(p,'12126'),0);
  assert.equal(battle().stone,'received');at('10T18:00:00');p.visit('oasis',2);
  assert.equal(battle().stone,'received');assert.equal(battle().stone,'received');
  assert.equal(battle().stone,'limit');assert.equal(quantity(p,'12126'),3);
  assert.equal(db.prepare('SELECT received FROM oasis_wind_stones WHERE account=?').get(account).received,3);
  at('10T19:00:00');assert.equal(battle().stone,undefined);
  p.visit('volcano');const coins=p.profile().coins;
  const sale={action:'sell',items:[{id:'12126',count:2}],requestId:randomUUID()};
  assert.equal(post(sale).sale.coins,200);assert.equal(post(sale).replayed,true);
  assert.equal(p.profile().coins,coins+200);assert.equal(quantity(p,'12126'),1);
  p.visit('oasis');at('11T17:00:00');assert.equal(battle().stone,'received');assert.equal(quantity(p,'12126'),2);
});
