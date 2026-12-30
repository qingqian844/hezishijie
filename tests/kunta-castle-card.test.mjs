import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createStore} from '../server/store.mjs';
import {activityApi} from './helpers/scene-activity.mjs';
import {haunted} from './helpers/haunted.mjs';

function game(t,balance=50){
  const g=haunted(t),{store,db,a,p,order,read}=g;
  db.prepare("UPDATE users SET profile=json_set(profile,'$.coins',500000) WHERE account=?").run(a);
  const fund=(quantity,requestId=randomUUID())=>store.exchangeBoxCrystals(a,{quantity,requestId,coinsPerCrystal:1000});
  if(balance)fund(balance);
  const wallet=()=>read().boxCrystals;
  const card=(distance=3,extra={})=>{
    const {boxCrystals:w,kunta:{castle:c}}=read();
    return order('useCastleCard',{owner:a,rolls:c.rolls,steps:c.steps,distance,currency:'crystals',
      price:19,balance:w.balance,walletRevision:w.revision,...extra});
  };
  const check=cmd=>({action:'checkCastleCard',owner:a,requestId:cmd.requestId});
  const paid=()=>db.prepare('SELECT * FROM box_crystal_shop_receipts WHERE account=? ORDER BY rowid').all(a);
  const snap=()=>({wallet:wallet(),saved:g.saved(),profile:p.profile(),paid:paid(),
    count:g.count('castleRoll'),actions:db.prepare('SELECT COUNT(*) n FROM kunta_actions WHERE account=?').get(a).n});
  return {...g,wallet,card,check,fund,paid,snap};
}

test('随心卡 · 报价不扣款，按选定步数恰走一次，空格不送奖励，后续免费骰不改原单',t=>{
  const {a,p,c,roll,card,snap,act,check,wallet,paid,seed,random}=game(t,19);
  seed(6);
  const before=snap(),q=card(2);
  assert.equal(c().cards,0);assert.equal(c().cardLast,null);assert.equal(c().cardPrice,19);
  assert.equal(act(check(q)).castleRoll,null);assert.deepEqual(snap(),before);
  const first=act(q),r=first.castleRoll,w=first.boxCrystals;
  assert.equal(first.replayed,false);assert.equal(r.die,2);assert.equal(r.steps,2);assert.equal(r.position,2);
  assert.equal(r.source,'card');assert.equal(r.cost,0);assert.equal(r.before,6);assert.equal(r.after,6);
  assert.equal(r.square,'empty');assert.equal(r.xpAdded,0);assert.deepEqual(random.draws,[]);
  assert.deepEqual(c().last,r);assert.deepEqual(c().cardLast,r);
  const [row]=paid();
  assert.equal(row.crystals_spent,19);assert.equal(row.request_id,q.requestId);
  assert.deepEqual(r.payment,{owner:a,requestId:q.requestId,paymentId:row.id,currency:'crystals',price:19,
    balanceBefore:19,balanceAfter:0,walletRevisionBefore:q.walletRevision,
    walletRevisionAfter:q.walletRevision+1,at:row.created_at});
  assert.deepEqual(w,{...before.wallet,balance:0,revision:q.walletRevision+1});
  assert.deepEqual(p.profile(),before.profile);
  assert.deepEqual(act(check(q)).castleRoll,r);assert.deepEqual(act(q).castleRoll,r);
  const next=act(roll()).castleRoll;
  assert.equal(next.source,'keys');assert.equal(next.cost,6);assert.equal(next.payment,undefined);
  assert.equal(c().rolls,2);assert.equal(c().cards,1);assert.equal(c().available,0);
  assert.deepEqual(c().cardLast,r);assert.deepEqual(act(check(q)).castleRoll,r);
  assert.deepEqual(wallet(),w);assert.equal(paid().length,1);
});

test('随心卡 · 0 把钥匙也可选一至六步，穿过王格不算抵达，正好落到才锁定，迎战不重扣',t=>{
  const {card,c,act,check,king,finish,wallet,paid,random,snap}=game(t,114);
  const orders=[];
  for(const distance of [1,2,3,4,5,6]){
    const q=card(distance);orders.push(q);
    const r=act(q).castleRoll;
    assert.equal(r.die,distance);assert.equal(r.position,(q.steps+distance)%18);
    assert.equal(c().cards,distance);assert.equal(r.before,0);assert.equal(r.after,0);
    assert.equal(c().available,0);assert.equal(r.payment.balanceAfter,114-19*distance);
    if(r.square==='king'){
      assert.equal(distance,4);const before=snap();
      assert.throws(()=>act(card()),{code:'CASTLE_PENDING'});assert.deepEqual(snap(),before);
      act(king());assert.equal(finish().receipt.outcome,'won');
      assert.equal(c().last.battle.status,'won');assert.equal(c().cardLast.battle,null);
      assert.deepEqual(act(check(q)).castleRoll,r);
    }else assert.equal(c().pending,false);
  }
  assert.equal(c().steps,21);assert.equal(c().position,3);
  assert.equal(wallet().balance,0);assert.equal(paid().length,6);
  assert.ok(random.draws.every(([,max])=>max===2));
  assert.equal(act(check(orders[0])).castleRoll.die,1);
  assert.equal(act(check(orders[3])).castleRoll.die,4);
});

test('随心卡报价 · 不足 19、错误距离、站台、盒号、旧金额、钱包版本和旧棋盘都不能购买',t=>{
  const {a,p,act,card,check,fund,snap,actors,seed,pause,roll}=game(t,18);
  const low=card(),prior=snap();
  assert.throws(()=>act(low),{code:'BOX_CRYSTAL_INSUFFICIENT'});
  assert.equal(act(check(low)).castleRoll,null);assert.deepEqual(snap(),prior);
  fund(1);
  assert.throws(()=>act(low),{code:'CASTLE_QUOTE'});
  const base=card(5),before=snap();
  for(const patch of [{owner:'7777777'},{price:0},{price:20},{balance:20},{walletRevision:1},
      {distance:0},{distance:7},{distance:1.5},{distance:'3'},{currency:'coins'},{server:2},
      {scene:'mall'},{confirmed:false},{steps:3},{rolls:1},{award:50},{force:true},
      {position:5},{cost:0},{mask:true},{quantity:2},{requestId:'bad'}]){
    assert.throws(()=>act({...base,...patch}));
  }
  assert.throws(()=>act(base,{}),{code:'CASTLE_ROOM'});
  const actor=actors.get(a);
  actors.set(a,{...actor,owner:'7654321'});
  assert.throws(()=>act(base),{code:'CASTLE_ROOM'});actors.set(a,actor);
  pause(true);assert.throws(()=>act(base),{code:'DEPLOYMENT_DRAIN'});pause(false);
  assert.deepEqual(snap(),before);
  p.visit('1',2);assert.throws(()=>act(base),{code:'CASTLE_ROOM'});
  seed(6);const offer=card();act(roll());
  assert.throws(()=>act(offer),{code:'KUNTA_REVISION'});assert.equal(act(check(offer)).castleRoll,null);
});

test('随心卡落点 · 真钱包与棋盘、经验和原单一起回滚，重交同单恰好一笔',t=>{
  const {db,card,c,check,act,paid,snap}=game(t,20);
  const first=card(3),before=snap();
  for(const [table,op] of [['box_crystal_wallets','UPDATE'],['box_crystal_shop_receipts','INSERT'],
      ['kunta_events','INSERT'],['kunta_state','UPDATE'],['kunta_actions','INSERT']]){
    db.exec("CREATE TRIGGER no_card AFTER "+op+" ON "+table+" BEGIN SELECT RAISE(ABORT,'castle-card-failure'); END");
    assert.throws(()=>act(first),/castle-card-failure/);
    db.exec('DROP TRIGGER no_card');
    assert.deepEqual(snap(),before);assert.equal(act(check(first)).castleRoll,null);
  }
  const r=act(first).castleRoll;assert.equal(r.xpAdded,10);
  assert.deepEqual(act(check(first)).castleRoll,r);assert.ok(act(first).replayed);
  assert.equal(paid().length,1);assert.equal(c().position,3);assert.equal(c().cards,1);
  assert.equal(snap().wallet.balance,1);
});

test('随心卡并发 · 回环 HTTP 购卡和核单分离，双击、回包中断、改距离及换站都不会再付',async t=>{
  const g=game(t,45),{a,p,card,check,paid,c,player,pause}=g;
  const api=await activityApi(t,g);
  const post=(cmd,user=p)=>api(user,'kunta/action',cmd);
  const other=player('看台新客','1'),cmd=card(1);
  const lookup=check(cmd);assert.equal((await post(lookup)).castleRoll,null);
  assert.equal((await post(cmd,other)).code,'CASTLE_OWNER');
  assert.equal((await post(lookup,other)).code,'CASTLE_OWNER');
  assert.equal((await post({...lookup,confirmed:true})).status,400);
  const both=await Promise.all([post(cmd),post(cmd)]);
  assert.deepEqual(both.map(v=>v.status),[200,200]);assert.equal(paid().length,1);
  assert.deepEqual(both.map(v=>v.replayed).sort(),[false,true]);
  const r=both[0].castleRoll;
  assert.deepEqual(r,both[1].castleRoll);
  assert.equal((await post({...cmd,distance:2})).code,'KUNTA_REQUEST_CONFLICT');
  const later=await post(card(2));assert.equal(later.status,200);assert.equal(paid().length,2);
  p.visit('boxSchool',2);pause(true);
  const receipt=await post(lookup);
  assert.equal(receipt.status,200);assert.equal(receipt.kunta.account,a);assert.deepEqual(receipt.castleRoll,r);
  assert.equal(receipt.castleRoll.server,1);assert.equal(receipt.boxCrystals.balance,7);
  assert.equal(receipt.kunta.castle.position,3);assert.deepEqual(receipt.kunta.castle.cardLast,later.castleRoll);
  assert.ok((await post(cmd)).replayed);assert.equal(c().cards,2);assert.equal(paid().length,2);
});

test('单据归属 · 盒晶兑换、普通骰和其他动作编号不得冒充已购随心卡',t=>{
  const {seed,act,card,roll,check,snap,fund,paid,c}=game(t,39);
  seed(6);const requestId=randomUUID();fund(1,requestId);
  const before=snap();
  assert.throws(()=>act(card(1,{requestId})),e=>e.status===409);
  assert.deepEqual(snap(),before);
  const free=roll();act(free);
  assert.equal(c().cards,0);assert.equal(c().cardLast,null);
  assert.throws(()=>act(check(free)),{code:'KUNTA_REQUEST_CONFLICT'});
  assert.throws(()=>act(card(2,{requestId:free.requestId})),{code:'KUNTA_REQUEST_CONFLICT'});
  assert.equal(paid().length,0);assert.equal(c().available,0);
});

test('旧棋盘和重开 · 旧档无卡计数按六钥还原，钱包单可跨站重查，消费、步数、守王进度都保留',t=>{
  const {store,a,p,filename,now,actors,card,check,act,roll,seed,random,c,king,finish,paid,drawCastle}=game(t,19);
  seed(12);random.die=2;
  const legacy=act(roll()).castleRoll;
  assert.equal(legacy.after,6);assert.equal(legacy.position,2);
  assert.equal(c().cardLast,null);assert.equal(c().cards,0);
  const compact=randomUUID().replaceAll('-',''),cmd=card(3,{requestId:compact});
  const r=act(cmd).castleRoll;
  assert.equal(r.payment.requestId,compact);assert.equal(r.position,5);assert.equal(r.square,'king');
  assert.equal(r.before,6);assert.equal(r.after,6);assert.equal(c().pending,true);
  assert.equal(store.getPublicKunta(a).castle,undefined);p.visit('1',3);
  const again=createStore({filename,now,drawCastle,getLiveActor:(id,ctx)=>
    actors.get(id)?.sessionId===ctx?.sessionId?actors.get(id):null});
  try{
    const post=q=>again.kuntaAction(a,q,p.context);
    const checked=post(check(cmd));
    assert.deepEqual(checked.castleRoll,r);assert.equal(checked.boxCrystals.balance,0);
    assert.equal(checked.kunta.castle.rolls,2);assert.equal(checked.kunta.castle.cards,1);
    assert.equal(checked.kunta.castle.pending,true);assert.equal(checked.kunta.castle.available,6);
    assert.deepEqual(post(cmd).castleRoll,r);
    assert.equal(post(king()).castleBattle.server,3);
  }finally{again.close();}
  assert.equal(finish().receipt.outcome,'won');
  assert.deepEqual(act(check(cmd)).castleRoll,r);assert.equal(paid().length,1);
  act(roll());assert.equal(c().available,0);assert.equal(c().cards,1);
});
