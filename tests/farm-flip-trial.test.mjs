import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createStore} from '../server/store.mjs';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';

const hr=3600000;
const card=(extra={})=>({requestId:randomUUID(),cardIndex:1,...extra});
const buy=afterId=>({requestId:randomUUID(),afterId,price:8,currency:'boxCrystals'});
function garden(t){
  const g=sceneActivity(t),{store:s,player,db}=g;
  const a=player('许愿草','farm'),b=player('幸运叶','farm');
  function activate(p=a){
    p.visit('4');const {slot,day,ticket}=s.getDreamTrial(p.account,p.context).trial;
    const r=s.dreamTrialAction(p.account,{action:'claim',confirmed:true,requestId:randomUUID(),slot,day,ticket},p.context);
    p.visit('farm');return r.trial.expiresAt;
  }
  const read=(p=a)=>s.getFarmFlip(p.account).farmFlip;
  const show=(body=card(),p=a)=>s.revealFarmFlip(p.account,body);
  const seeds=()=>Object.values(s.getFarmFlip(a.account).farm.seeds).reduce((n,v)=>n+v,0);
  const rows=()=>['users','farms','farm_flip_reveals','farm_flip_bonus_reveals','farm_flip_chances',
    'farm_flip_trial_reveals','farm_receipts','box_crystal_shop_receipts','dream_trials']
    .map(k=>db.prepare('SELECT * FROM '+k+' ORDER BY rowid').all());
  const credit=()=>{
    db.prepare("UPDATE users SET profile=json_set(profile,'$.coins',16000) WHERE account=?").run(a.account);
    s.exchangeBoxCrystals(a.account,{requestId:randomUUID(),quantity:16,coinsPerCrystal:1000});
  };
  return {...g,a,b,credit,activate,read,show,seeds,rows};
}

test('密使翻格子 · 两张不同免费收据、并发和重启，不占用盒晶或跨账号',async t=>{
  const g=garden(t),{a,b,read,show,seeds,activate,rows}=g;
  const until=activate(),req=await activityApi(t,g);
  const post=(body,p=a)=>req(p,'farm/flip/reveal',body);
  const initial=await req(a,'farm/flip');
  assert.equal(initial.farmFlip.limit,2);assert.equal(initial.farmFlip.remaining,2);
  assert.equal(initial.farmFlip.trialUntil,until);assert.equal(initial.farmFlip.trialAfterId,null);
  assert.equal(read(b).limit,1);
  const [x,y]=await Promise.all([post(card()),post(card())]);
  assert.deepEqual([x.status,y.status].sort(),[200,409]);
  const first=x.status===200?x:y,trialAfterId=first.receiptId;
  const board=read();
  assert.equal(board.trialAfterId,trialAfterId);assert.equal(board.lastGrant.receiptId,trialAfterId);
  assert.equal(board.canBuy,false);assert.equal(board.remaining,1);assert.equal(seeds(),2);
  const order=card({trialAfterId,cardIndex:8}),before=rows();
  assert.equal((await post(order,b)).code,'FLIP_BOARD_CHANGED');
  assert.equal((await post({...order,chanceId:randomUUID()})).status,400);
  assert.equal((await post({...order,envoy:true})).status,400);
  assert.equal((await post(card({trialAfterId:randomUUID()}))).code,'FLIP_BOARD_CHANGED');
  assert.equal((await req(a,'farm/flip/chance',buy(trialAfterId))).code,'FLIP_BOARD_CHANGED');
  assert.deepEqual(rows(),before);
  const hits=await Promise.all([post(order),post(order),post(order)]);
  assert.equal(hits.filter(r=>r.status===200&&!r.replayed).length,1);
  assert.ok(hits.every(r=>r.receiptId===hits[0].receiptId&&r.result.trialAfterId===trialAfterId));
  assert.equal(seeds(),4);assert.equal(read().remaining,0);assert.equal(read().canBuy,true);
  assert.equal(read().lastResult.receiptId,hits[0].receiptId);assert.equal(read().lastPurchase,null);
  const done=rows();
  assert.throws(()=>show({...order,requestId:randomUUID()}),{code:'FLIP_BOARD_CHANGED'});
  assert.throws(()=>show({...order,cardIndex:4}),{code:'FLIP_REQUEST_CONFLICT'});
  const fresh=createStore({filename:g.filename,now:g.now});
  try{
    const r=fresh.revealFarmFlip(a.account,order);
    assert.equal(r.replayed,true);assert.deepEqual(r.result,hits[0].result);
  }finally{fresh.close();}
  assert.deepEqual(rows(),done);
});

test('密使翻格子 · 跨日先用两张免费牌，盒晶机会不覆盖，提前使用和过期报价无效',t=>{
  const {a,read,show,seeds,activate,store:s,credit,rows,tick}=garden(t);
  credit();const first=show(),paid=s.buyFarmFlipChance(a.account,buy(first.receiptId));
  const {chanceId}=paid.purchase,charge=card({chanceId});
  activate();assert.equal(read().trialAfterId,first.receiptId);assert.equal(read().paidReady,true);
  assert.equal(read().chanceId,null);assert.throws(()=>show(charge),{code:'FLIP_BOARD_CHANGED'});
  tick(14*hr);
  assert.equal(read().remaining,2);assert.equal(read().paidReady,true);assert.equal(read().chanceId,null);
  assert.throws(()=>show(card({trialAfterId:first.receiptId})),{code:'FLIP_BOARD_CHANGED'});
  const base=show();assert.equal(read().remaining,1);assert.equal(read().trialAfterId,base.receiptId);
  assert.equal(read().chanceId,null);assert.equal(read().canBuy,false);
  const second=show(card({trialAfterId:base.receiptId}));
  assert.equal(read().remaining,1);assert.equal(read().chanceId,chanceId);assert.equal(seeds(),6);
  const done=show(charge);assert.equal(read().remaining,0);assert.equal(seeds(),8);
  assert.equal(read().lastResult.receiptId,done.receiptId);assert.equal(done.boxCrystals.balance,8);
  const check=rows();
  assert.throws(()=>s.buyFarmFlipChance(a.account,buy(second.receiptId)),{code:'FLIP_BOARD_CHANGED'});
  assert.deepEqual(rows(),check);assert.equal(s.buyFarmFlipChance(a.account,buy(done.receiptId)).boxCrystals.balance,0);
});

test('密使翻格子 · 当天已买且使用后再领体验，以最后一张实际收据为准',t=>{
  const {a,read,show,seeds,activate,store:s,credit}=garden(t);
  credit();const first=show(),paid=s.buyFarmFlipChance(a.account,buy(first.receiptId));
  const used=show(card({chanceId:paid.purchase.chanceId}));activate();
  assert.equal(read().lastGrant.receiptId,used.receiptId);assert.equal(read().trialAfterId,first.receiptId);
  const next=show(card({trialAfterId:first.receiptId}));
  assert.equal(read().lastResult.receiptId,next.receiptId);assert.equal(read().canBuy,true);assert.equal(seeds(),6);
  assert.throws(()=>s.buyFarmFlipChance(a.account,buy(used.receiptId)),{code:'FLIP_BOARD_CHANGED'});
  const newTurn=s.buyFarmFlipChance(a.account,buy(next.receiptId));
  assert.equal(newTurn.farmFlip.lastGrant.receiptId,next.receiptId);
});

test('密使翻格子 · 过期一刻不使用旧免费牌、不误花已购机会，次日恢复普通额度',t=>{
  const {a,read,show,activate,store:s,credit,tick,now,rows}=garden(t);
  credit();const old=s.buyFarmFlipChance(a.account,buy(show().receiptId));
  const end=activate();tick(end-now()-1);
  const first=show(),order=card({trialAfterId:first.receiptId});
  assert.equal(read().remaining,1);assert.ok(read().trialAfterId);tick(1);
  const before=rows();assert.throws(()=>show(order),{code:'FLIP_BOARD_CHANGED'});
  assert.equal(read().limit,1);assert.equal(read().trialAfterId,null);assert.equal(read().chanceId,old.purchase.chanceId);
  assert.deepEqual(rows(),before);tick(24*hr);
  assert.equal(read().remaining,1);assert.equal(read().paidReady,true);
});

test('密使翻格子 · 访客、库存不足和存档失败均保留第二次机会',t=>{
  const {a,b,read,show,seeds,activate,store:s,db,rows}=garden(t);
  activate();const order=card({trialAfterId:show().receiptId});
  s.savePosition(a.account,{scene:'farm',server:1,visitOwner:b.account});
  assert.throws(()=>show(order),{code:'FARM_FLIP_SCENE_REQUIRED'});assert.equal(read().canReveal,false);
  a.visit('farm');
  const old=db.prepare('SELECT data FROM farms WHERE account=?').get(a.account).data;
  const data=JSON.parse(old);data.seeds['22000001']=9999;
  const write=db.prepare('UPDATE farms SET data=? WHERE account=?');write.run(JSON.stringify(data),a.account);
  assert.throws(()=>show(order),{code:'SEED_CAPACITY'});write.run(old,a.account);
  db.exec("CREATE TRIGGER failTrialFlip BEFORE UPDATE ON farms BEGIN SELECT RAISE(ABORT,'trial flip failure'); END");
  const check=rows();assert.throws(()=>show(order),/trial flip failure/);
  assert.deepEqual(rows(),check);assert.equal(read().remaining,1);assert.equal(seeds(),2);
  db.exec('DROP TRIGGER failTrialFlip');assert.equal(show(order).farmFlip.remaining,0);assert.equal(seeds(),4);
});
