import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';
import {createStore} from '../server/store.mjs';
import {ONLINE_GIFT_RULES} from '../server/online-gift-catalog.mjs';

const bad=code=>e=>e.code==='DRAGON_CARD_'+code;
function form({dragonCard:v,boxCrystals:w},action=v.held?'use':'buy'){
  const {day,server,scene,version,ticket}=v;
  return {action,day,server,scene,version,ticket,requestId:randomUUID(),confirmed:true,
    quotedAt:v.now,cardId:v.held,currency:'crystals',price:action==='buy'?79:0,
    balance:w.balance,walletRevision:w.revision};
}
function setup(t,options={}){
  const x=sceneActivity(t,options),{store,db}=x;
  function member(name='芒果',balance=79,enroll=true){
    const p=x.player(name,'midao'),id=p.account;
    const act=body=>store.kuntaAction(id,{requestId:randomUUID(),...body},p.context);
    if(enroll){
      store.yinweiMissionAction(id,{action:'guard',missionId:1});
      act({action:'enroll',expectedRevision:0});
    }
    p.visit('1');
    // 只给 sceneActivity 新建的隔离测试角色设初始条件，不调用兑换或充值。
    if(balance)db.prepare('INSERT INTO box_crystal_wallets(account,balance,revision,created_at,updated_at) VALUES(?,?,1,?,?)')
      .run(id,balance,x.now(),x.now());
    const read=()=>store.getDragonCard(id,p.context);
    const cmd=()=>form(read());
    const post=(body=cmd())=>store.dragonCardAction(id,body,p.context);
    const book=()=>store.getDragonSummon(id,p.context).dragonSummon;
    function coupon(){
      const {day,server,scene,version,ticket,cost,tickets}=book();
      return {action:'summon',day,server,scene,version,ticket,cost,tickets,confirmed:true,requestId:randomUUID()};
    }
    const summon=body=>store.dragonSummonAction(id,body,p.context);
    function gather(){
      p.visit('illusionSwamp');
      for(let n=0;n<7;n++){
        const expectedRevision=store.getKunta(id).kunta.revision;
        let b=act({action:'startExpedition',areaId:1106,depth:0,gate:0,expectedRevision}).kunta.expedition;
        while(b.status==='active'){
          x.tick(401);
          b=act({action:'expeditionTurn',expeditionId:b.id,turn:b.turn,move:'attack'}).kunta.expedition;
        }
        assert.equal(b.receipt.dragonTickets.quantity,1);
      }
      p.visit('1');
    }
    const counts=()=>['box_crystal_shop_receipts','dragon_card_actions','dragon_ticket_ledger','dragon_summons']
      .map(table=>db.prepare('SELECT count(*) n FROM '+table+' WHERE account=?').get(id).n);
    return {...p,read,cmd,post,book,coupon,summon,gather,counts};
  }
  return {...x,member,set:time=>x.tick(Date.parse(time+'+08:00')-x.now())};
}

function reopen(x){
  return createStore({filename:x.filename,now:x.now,getLiveActor:(id,ctx)=>
    x.actors.get(id)?.sessionId===ctx.sessionId?x.actors.get(id):null});
}

test('龙王卡本人确认购卡只收一次 79 盒晶，持卡确认必召金龙，不需要普通券',t=>{
  const x=setup(t),a=x.member(),p=a.profile(),q=a.read(),buy=form(q);
  assert.equal(q.dragonCard.held,null);assert.equal(q.dragonCard.price,79);
  assert.equal(q.dragonCard.expiresAt,q.dragonCard.now+300000);
  assert.equal(q.boxCrystals.balance,79);assert.equal(q.boxCrystals.revision,1);
  assert.deepEqual(a.counts(),[0,0,0,0]);assert.deepEqual(a.read(),q);
  const sale=a.post(buy),b=sale.receipt,card=b.cardId;
  assert.equal(sale.replayed,false);assert.equal(b.action,'buy');assert.equal(b.dragon,null);
  assert.equal(b.reward,null);assert.equal(b.price,79);assert.equal(b.before,79);assert.equal(b.after,0);
  assert.deepEqual(sale.boxCrystals,{...q.boxCrystals,balance:0,revision:2});
  assert.deepEqual(sale.profile,p);assert.equal(sale.dragonCard.held,card);
  assert.equal(sale.dragonCard.version,1);assert.equal(sale.dragonCard.stock,0);
  assert.deepEqual(a.counts(),[1,1,0,0]);assert.deepEqual(sale.dragonCard.history,[b]);
  const row=x.db.prepare('SELECT * FROM box_crystal_shop_receipts WHERE account=?').get(a.account);
  assert.equal(row.id,card);assert.equal(row.request_id,b.requestId);
  assert.equal(row.item_id,'local:dragon-king-card');assert.equal(row.crystals_spent,79);
  assert.equal(JSON.parse(row.item_json).shopChannel,'dragon-king');
  assert.equal(row.balance_after,0);assert.equal(row.wallet_revision,b.walletRevision);
  assert.deepEqual(a.post(buy),{...sale,replayed:true});
  assert.throws(()=>a.post({...form(sale,'buy'),cardId:null}),bad('HELD'));
  assert.throws(()=>a.post({...form(sale),cardId:randomUUID()}),bad('STALE'));
  const use=a.cmd(),done=a.post(use),r=done.receipt;
  assert.equal(r.cardId,card);assert.equal(r.dragon,'gold');assert.equal(r.action,'use');
  assert.equal(r.price,0);assert.equal(r.before,0);assert.equal(r.after,0);assert.equal(r.walletRevision,2);
  assert.deepEqual(done.boxCrystals,sale.boxCrystals);
  assert.deepEqual(r.reward,{itemId:'60040002',name:'小瓶药水',quantity:1,energy:3,before:0,after:1});
  assert.deepEqual(done.profile.inventory.items.at(-1),['小瓶药水','60040002',3]);
  assert.equal(done.profile.coins,p.coins);assert.equal(done.profile.revision,p.revision+1);
  assert.equal(done.dragonCard.stock,1);assert.equal(done.dragonCard.held,null);
  assert.equal(done.dragonCard.tickets,0);assert.equal(done.dragonCard.version,2);
  assert.deepEqual(done.dragonCard.history,[r,b]);assert.deepEqual(a.counts(),[1,2,0,0]);
  assert.throws(()=>a.post({...use,requestId:randomUUID()}),bad('STALE'));
  assert.throws(()=>a.post({...form(done,'use'),cardId:card}),bad('EMPTY'));
  assert.deepEqual(a.post(use),{...done,replayed:true});
  assert.deepEqual(a.post(buy).receipt,b);assert.equal(a.post(buy).dragonCard.held,null);
  assert.deepEqual(a.counts(),[1,2,0,0]);
});

test('零余额、78 盒晶和未登记隐卫均无交易，旧钱包版本或商城旧单不能变成龙王卡',t=>{
  const x=setup(t);
  for(const [name,balance] of [['橙子',0],['杏子',78]]){
    const p=x.member(name,balance),prior=p.profile();
    assert.throws(()=>p.post(),bad('BALANCE'));
    assert.deepEqual(p.profile(),prior);assert.equal(p.read().boxCrystals.balance,balance);
    assert.deepEqual(p.counts(),[0,0,0,0]);
  }
  const d=x.member('游客',79,false);
  assert.throws(()=>d.post(),bad('ENROLL'));assert.deepEqual(d.counts(),[0,0,0,0]);
  const a=x.member('蓝莓',180),before=a.cmd();
  const ordinary={requestId:randomUUID(),currency:'crystals',price:99};
  const paid=x.store.purchase(a.account,'10356',ordinary);
  assert.equal(paid.boxCrystals.balance,81);assert.equal(paid.boxCrystals.revision,2);
  assert.throws(()=>a.post(before),bad('STALE'));
  assert.throws(()=>a.post({...before,balance:81,walletRevision:2}),bad('STALE'));
  assert.throws(()=>a.post({...a.cmd(),requestId:ordinary.requestId}),bad('CONFLICT'));
  assert.throws(()=>x.store.purchase(a.account,'local:dragon-king-card',
    {requestId:randomUUID(),price:79,currency:'crystals'}),{code:'ITEM_NOT_FOUND'});
  const result=a.post();
  assert.equal(result.boxCrystals.balance,2);assert.equal(result.boxCrystals.revision,3);
  assert.equal(result.boxCrystals.mallPoints,paid.boxCrystals.mallPoints);
  assert.throws(()=>x.store.purchase(a.account,'10356',{...ordinary,requestId:result.receipt.requestId}),
    {code:'BOX_CRYSTAL_REQUEST_REUSED'});
  assert.equal(a.read().dragonCard.held,result.receipt.cardId);
});

test('买卡和用卡的报价五分钟或到北京午夜失效，过期只需重读，原卡和原回执跨日保留',t=>{
  const x=setup(t),a=x.member('灵芝',158);
  const first=a.cmd();x.tick(300000);
  assert.throws(()=>a.post(first),bad('EXPIRED'));
  const buy=a.cmd();x.tick(299999);const purchased=a.post(buy);
  assert.equal(purchased.receipt.at,buy.quotedAt+299999);
  const oldUse=a.cmd();x.tick(300000);assert.throws(()=>a.post(oldUse),bad('EXPIRED'));
  assert.equal(a.read().dragonCard.held,purchased.receipt.cardId);
  x.set('2026-12-10T23:59:59.999');const late=a.read();
  assert.equal(late.dragonCard.expiresAt,x.now()+1);
  x.tick();assert.throws(()=>a.post(form(late)),bad('EXPIRED'));
  const replay=a.post(buy);assert.equal(replay.replayed,true);
  assert.equal(replay.receipt.day,'2026-12-10');assert.equal(replay.dragonCard.day,'2026-12-11');
  assert.equal(replay.dragonCard.held,purchased.receipt.cardId);
  const boot=reopen(x);
  try{
    const saved=boot.getDragonCard(a.account,a.context);
    assert.equal(saved.dragonCard.held,purchased.receipt.cardId);
    const use=form(saved),used=boot.dragonCardAction(a.account,use,a.context);
    assert.equal(used.receipt.dragon,'gold');assert.equal(used.receipt.day,'2026-12-11');
    assert.equal(used.boxCrystals.balance,79);assert.equal(used.boxCrystals.revision,2);
    x.set('2026-12-11T23:59:58');
    const midnight=a.cmd();x.tick(2000);assert.throws(()=>a.post(midnight),bad('EXPIRED'));
    const again=a.post(use);
    assert.equal(again.replayed,true);assert.deepEqual(again.receipt,used.receipt);
    assert.equal(again.dragonCard.held,null);assert.equal(again.dragonCard.stock,1);
    assert.deepEqual(a.counts(),[1,2,0,0]);
  }finally{boot.close();}
});

test('普通券与龙王卡同场并存，签单不通用，花券不吃卡，用卡不吃券，七场所得足额保留',t=>{
  const x=setup(t),a=x.member('风铃',158);
  a.gather();assert.equal(a.book().tickets,7);
  const normal=a.coupon(),buy=a.cmd();
  assert.throws(()=>a.post({...buy,ticket:normal.ticket}),bad('STALE'));
  assert.throws(()=>a.summon({...normal,ticket:buy.ticket}),{code:'DRAGON_SUMMON_STALE'});
  const card=a.post(buy);
  assert.equal(card.dragonCard.tickets,7);assert.deepEqual(a.counts(),[1,1,7,0]);
  const use=a.cmd();
  assert.throws(()=>a.summon({...normal,requestId:buy.requestId}),{code:'DRAGON_SUMMON_CONFLICT'});
  assert.throws(()=>a.post({...use,requestId:buy.requestId}),bad('CONFLICT'));
  const paid=a.summon(normal);
  assert.equal(paid.dragonSummon.tickets,0);assert.equal(a.read().dragonCard.held,card.receipt.cardId);
  assert.deepEqual(a.read().boxCrystals,card.boxCrystals);
  assert.throws(()=>a.post(use),bad('STALE'));
  assert.throws(()=>a.post({...a.cmd(),requestId:normal.requestId}),bad('CONFLICT'));
  a.gather();const consume=a.cmd(),gold=a.post(consume);
  assert.equal(gold.receipt.dragon,'gold');assert.equal(gold.receipt.tickets,7);
  assert.equal(gold.dragonCard.held,null);assert.equal(gold.dragonCard.tickets,7);
  assert.equal(gold.receipt.reward.before,1);assert.equal(gold.receipt.reward.after,2);
  assert.deepEqual(gold.boxCrystals,card.boxCrystals);
  assert.deepEqual(a.counts(),[1,2,15,1]);
  const ordinary=a.book();assert.equal(ordinary.tickets,7);assert.equal(ordinary.spent,7);
  assert.equal(ordinary.stock,2);assert.deepEqual(ordinary.history,[paid.receipt]);
  assert.throws(()=>a.summon({...a.coupon(),requestId:consume.requestId}),{code:'DRAGON_SUMMON_CONFLICT'});
  assert.equal(a.post(consume).replayed,true);assert.equal(a.summon(normal).replayed,true);
  assert.deepEqual(a.counts(),[1,2,15,1]);
});

test('换站、换人、换入口、撤销或更换会话时未成交报价作废，已成交原单可在另一入口重查',t=>{
  const x=setup(t),a=x.member('杏花'),b=x.member('山竹');
  const first=a.cmd();
  assert.throws(()=>b.post(first),bad('STALE'));
  a.visit('4');assert.throws(()=>a.post(first),bad('STALE'));
  assert.throws(()=>a.post({...first,scene:'4'}),bad('STALE'));
  a.visit('1',2);assert.throws(()=>a.post({...first,server:2}),bad('STALE'));
  a.visit('midao');assert.throws(()=>a.post(first),{code:'DRAGON_CONTEST_SCENE'});
  a.visit('1');x.actors.get(a.account).owner=b.account;
  assert.throws(()=>a.post(first),{code:'DRAGON_CONTEST_PRESENCE'});
  Object.assign(a.context,x.store.createSession(a.account));a.visit('1');
  assert.throws(()=>a.post(first),bad('STALE'));
  const buy=a.cmd(),got=a.post(buy),other=b.post();
  const use=a.cmd();
  assert.throws(()=>a.post({...use,cardId:other.receipt.cardId}),bad('STALE'));
  assert.throws(()=>b.post(use),bad('STALE'));
  x.store.deleteSession('box_session='+a.context.token);
  assert.throws(()=>a.post(use),{code:'AUTH_REQUIRED'});
  Object.assign(a.context,x.store.createSession(a.account));a.visit('4',2);
  assert.throws(()=>a.post(use),bad('STALE'));
  const replay=a.post(buy);assert.equal(replay.replayed,true);assert.deepEqual(replay.receipt,got.receipt);
  assert.equal(replay.dragonCard.scene,'4');assert.equal(replay.dragonCard.server,2);
  const confirm=a.cmd(),result=a.post(confirm);assert.equal(result.receipt.cardId,got.receipt.cardId);
  assert.equal(b.read().dragonCard.held,other.receipt.cardId);assert.equal(b.read().dragonCard.stock,0);
  a.visit('1');
  const again=a.post(confirm);assert.equal(again.replayed,true);assert.deepEqual(again.receipt,result.receipt);
  assert.equal(again.profile.scene,'1');assert.equal(again.dragonCard.held,null);
  assert.deepEqual(a.counts(),[1,2,0,0]);assert.deepEqual(b.counts(),[1,1,0,0]);
});

test('盒晶、付款回单、持卡、用卡入包和历史同事务，失败可原单再试，满包不收费也不销卡',t=>{
  let pause=false;
  const x=setup(t,{isDeploymentDraining:()=>pause}),a=x.member(),prior=a.profile();
  const stock=rows=>x.db.prepare("UPDATE users SET profile=json_set(profile,'$.inventory.items',json(?)) WHERE account=?")
    .run(JSON.stringify(rows),a.account);
  const full=()=>stock(Array.from({length:ONLINE_GIFT_RULES.maxItems},()=>['中瓶药水','60040001',3]));
  const interrupt=event=>x.db.exec("CREATE TRIGGER stop_card "+event+" BEGIN SELECT RAISE(ABORT,'stopped-card'); END");
  const retry=()=>x.db.exec('DROP TRIGGER stop_card');
  const buy=a.cmd(),empty=a.read();
  full();assert.throws(()=>a.post(buy),bad('STALE'));assert.throws(()=>a.post(),bad('FULL'));
  assert.equal(a.read().boxCrystals.balance,79);stock(prior.inventory.items);
  pause=true;assert.throws(()=>a.post(buy),bad('PAUSE'));pause=false;
  for(const event of ['AFTER UPDATE ON box_crystal_wallets','AFTER INSERT ON box_crystal_shop_receipts',
    'AFTER INSERT ON dragon_card_actions']){
    interrupt(event);assert.throws(()=>a.post(buy),/stopped-card/);retry();
    assert.deepEqual(a.profile(),prior);assert.deepEqual(a.read(),empty);assert.deepEqual(a.counts(),[0,0,0,0]);
  }
  const purchased=a.post(buy),use=a.cmd(),held=a.read();
  full();assert.throws(()=>a.post(),bad('FULL'));assert.equal(a.read().dragonCard.held,purchased.receipt.cardId);
  stock(prior.inventory.items);
  for(const event of ['AFTER UPDATE OF profile ON users','AFTER INSERT ON dragon_card_actions']){
    interrupt(event);assert.throws(()=>a.post(use),/stopped-card/);retry();
    assert.deepEqual(a.profile(),prior);assert.deepEqual(a.read(),held);assert.deepEqual(a.counts(),[1,1,0,0]);
  }
  x.db.exec("CREATE TRIGGER stop_card BEFORE UPDATE OF profile ON users BEGIN SELECT RAISE(IGNORE); END");
  assert.throws(()=>a.post(use),bad('STALE'));retry();assert.deepEqual(a.read(),held);
  pause=true;assert.equal(a.post(buy).replayed,true);assert.throws(()=>a.post(use),bad('PAUSE'));
  pause=false;const done=a.post(use);assert.equal(done.dragonCard.stock,1);
  assert.deepEqual(a.counts(),[1,2,0,0]);
  assert.deepEqual(x.db.prepare('PRAGMA foreign_key_check').all(),[]);
});

test('报价在实际写账的瞬间到期也不扣晶、不销卡，不能换一个时间续用旧票',t=>{
  let jump=0;
  const x=setup(t,{isDeploymentDraining:()=>{if(jump){x.tick(jump);jump=0;}return false;}});
  const a=x.member(),late=a.cmd();
  x.tick(299999);jump=1;
  assert.throws(()=>a.post(late),bad('EXPIRED'));assert.deepEqual(a.counts(),[0,0,0,0]);
  assert.equal(a.read().boxCrystals.balance,79);
  assert.throws(()=>a.post({...late,quotedAt:x.now()}),bad('STALE'));
  const card=a.post(),use=a.cmd();
  x.tick(299999);jump=1;
  assert.throws(()=>a.post(use),bad('EXPIRED'));assert.deepEqual(a.counts(),[1,1,0,0]);
  assert.equal(a.read().dragonCard.held,card.receipt.cardId);
  assert.equal(a.post().receipt.dragon,'gold');
});

test('同毫秒多次买用仍按版本排序，回执窗口外也能回查，首张旧卡不可替换新卡',t=>{
  const x=setup(t),a=x.member('冬枣',6*79),history=[];
  let first;
  for(let i=0;i<6;i++){
    const buy=a.cmd();first??=buy;
    const sale=a.post(buy);history.unshift(sale.receipt);
    const use=a.cmd();
    assert.equal(use.cardId,sale.receipt.cardId);
    if(i)assert.throws(()=>a.post({...use,cardId:history.at(-1).cardId}),bad('STALE'));
    const used=a.post(use);history.unshift(used.receipt);
    assert.equal(used.dragonCard.version,(i+1)*2);
    assert.equal(used.receipt.reward.after,i+1);
  }
  const last=a.read();
  assert.equal(new Set(history.map(r=>r.at)).size,1);
  assert.equal(new Set(history.map(r=>r.cardId)).size,6);
  assert.equal(last.boxCrystals.balance,0);assert.equal(last.boxCrystals.revision,7);
  assert.deepEqual(last.dragonCard.history,history.slice(0,10));
  assert.equal(last.dragonCard.stock,6);assert.equal(last.dragonCard.held,null);
  const boot=reopen(x);
  try{
    const original=boot.dragonCardAction(a.account,first,a.context);
    assert.deepEqual(original.receipt,history.at(-1));assert.equal(original.replayed,true);
    assert.deepEqual(original.dragonCard,last.dragonCard);
    assert.equal(original.profile.inventory.items.length,6);
    assert.deepEqual(a.counts(),[6,12,0,0]);
  }finally{boot.close();}
});

test('龙王卡 API 逐笔确认本人余额，拒绝替换商品、超额、伪造奖品，双端并发只落一份',async t=>{
  const x=setup(t),api=await activityApi(t,x),a=x.member('草莓',158);
  const read='dragon-card',write=read+'/action';
  assert.equal((await api(null,read)).status,401);
  assert.equal((await api(a,write)).status,405);
  assert.equal((await api(a,read+'?owner='+a.account)).status,400);
  const info=await api(a,read),body=form(info);
  assert.equal(info.status,200);assert.equal(info.profile,undefined);
  assert.equal((await api(a,write,body,'https://other.invalid')).status,403);
  assert.equal((await api(a,write+'?quantity=2',body)).status,400);
  for(const patch of [{confirmed:false},{confirmed:undefined},{price:78},{price:0},{currency:'coins'},
    {itemId:'61020029'},{quantity:2},{cardId:randomUUID()},{requestId:'card'},{action:'summon'},
    {walletRevision:-1},{balance:'158'},{ticket:'bad'},{dragon:'gold'},{reward:{}},{tickets:0},
    {quotedAt:-1},{quotedAt:Number.MAX_SAFE_INTEGER}]){
    const error=await api(a,write,{...body,...patch});
    assert.equal(error.status,400);assert.equal(error.code,'DRAGON_CARD_FIELDS');
  }
  for(const patch of [{balance:79},{walletRevision:0},{scene:'4'},{version:1}])
    assert.equal((await api(a,write,{...body,...patch})).code,'DRAGON_CARD_STALE');
  assert.deepEqual(a.counts(),[0,0,0,0]);
  const [f,g]=await Promise.all([api(a,write,body),api(a,write,body)]);
  assert.equal(f.status,200);assert.equal(g.status,200);
  assert.notEqual(f.replayed,g.replayed);assert.deepEqual(f.receipt,g.receipt);
  assert.equal(f.boxCrystals.balance,79);assert.equal(f.dragonCard.held,f.receipt.cardId);
  const use=form(f);
  assert.equal((await api(a,write,{...use,price:79})).code,'DRAGON_CARD_FIELDS');
  assert.equal((await api(a,write,{...use,requestId:body.requestId})).code,'DRAGON_CARD_CONFLICT');
  const results=await Promise.all([api(a,write,use),api(a,write,{...use,requestId:randomUUID()})]);
  assert.deepEqual(results.map(v=>v.status).sort(),[200,409]);
  const gold=results.find(v=>v.status===200);
  assert.equal(gold.receipt.dragon,'gold');assert.equal(gold.boxCrystals.balance,79);
  assert.equal(gold.profile.inventory.items.length,1);assert.deepEqual(a.counts(),[1,2,0,0]);
  const again=await api(a,write,body);
  assert.deepEqual(again.receipt,f.receipt);assert.equal(again.dragonCard.held,null);assert.equal(again.replayed,true);
  const next=a.cmd();
  const buys=await Promise.all([api(a,write,next),api(a,write,{...next,requestId:randomUUID()})]);
  assert.deepEqual(buys.map(v=>v.status).sort(),[200,409]);
  assert.equal(a.read().boxCrystals.balance,0);assert.deepEqual(a.counts(),[2,3,0,0]);
  assert.doesNotMatch(JSON.stringify(buys),/digest|passwordHash|sessionId|request_hash|session_hash/);
});
