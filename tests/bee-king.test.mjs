import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';
import {yardDay} from '../server/home-growth.mjs';
import counter from './helpers/scene-counter.cjs';

function setup(t){
  const x=sceneActivity(t),{db,store,actors,player}=x;
  const a=player('蜂小小','square'),b=player('花园大大','square');
  const here=(p,host)=>{
    const owner=host.account;
    store.savePosition(p.account,{server:1,scene:'home',visitOwner:owner});
    actors.set(p.account,{account:p.account,sessionId:p.context.sessionId,server:1,owner,scene:'home'});
  };
  const yard=(p,action,data={})=>store.yardAction(p.account,{action,day:yardDay(x.now()),owner:actors.get(p.account).owner,...data},p.context);
  function grow(){
    store.respondFriend(b.account,store.requestFriend(a.account,b.account).request.id,'accept');
    for(const p of [a,b]){here(p,p);yard(p,'claimBee');yard(p,'claimShare');}
    here(a,b);store.updateProfile(a.account,{outfit:{hat:'share'}});
    yard(a,'exchange',{partner:b.account});yard(b,'nurture',{level:0});
    store.updateProfile(a.account,{outfit:{hat:'bee'}});yard(a,'pollinate');
    x.tick(86400000);yard(a,'pollinate');yard(b,'harvest',{harvested:0});
  }
  const patch=(p,items)=>db.prepare("UPDATE users SET profile=json_set(profile,'$.inventory.items',json(?)) WHERE account=?")
    .run(JSON.stringify(items),p.account);
  const get=(p=a)=>store.getBeeKing(p.account,p.context);
  const act=(body,p=a)=>store.beeKingAction(p.account,body,p.context);
  const cmd=(action,item,p=a)=>({requestId:randomUUID(),action,item,ticket:get(p).hive.ticket});
  return {...x,a,b,get,act,cmd,grow,here,patch};
}

test('蜂王的求助 · 实际交换种子开花授粉，两名玩家各自兑换蜂王卡、开礼物且只消费本人背包',async t=>{
  const x=setup(t),{a,b,get,act,cmd,grow,store}=x;grow();
  assert.equal(get().hive.honey,2);assert.equal(get(b).hive.fruit,2);
  const before=a.profile().coins,peer=b.profile();
  const req=cmd('exchange','12139');
  const {receipt,hive}=act(req);
  assert.equal(receipt.item,'12139');assert.equal(receipt.spent,1);
  assert.equal(hive.cards,1);assert.equal(hive.honey,1);assert.equal(get(b).hive.cards,0);
  assert.equal(store.getYard(a.account,b.account).yard.garden.self.honey,1);
  assert.deepEqual(b.profile(),peer);
  assert.equal(act(req).replayed,true);assert.equal(get().hive.cards,1);
  const r=act(cmd('exchange','12108',b),b);
  assert.equal(r.receipt.spent,2);assert.equal(r.hive.fruit,0);assert.equal(r.hive.cards,1);
  assert.throws(()=>act(cmd('exchange','12108',b),b),{code:'BEE_KING_STOCK'});
  a.visit('1');b.visit('10');
  const api=await activityApi(t,x),draw=cmd('open','16010'),other=cmd('open','16054');
  const post=m=>api(a,'bee-king/action',m);
  const results=await Promise.all([post(draw),post(draw),post(draw)]);
  assert.equal(results.filter(r=>r.replayed).length,2);
  assert.equal((await post(other)).code,'BEE_KING_STALE');
  assert.equal((await post({...draw,item:'bubblegum'})).code,'BEE_KING_REUSE');
  assert.equal(get().hive.cards,0);assert.equal(a.profile().coins,before);
  assert.deepEqual(a.profile().inventory.items,[['蜂蜜','12139',3],['照相机','16010',3,1]]);
  const gift=act(cmd('open','16054',b),b);
  assert.deepEqual(gift.profile.inventory.items,[['小花灯','16054',3,1]]);
  assert.equal(gift.profile.coins,peer.coins);
  assert.equal(get().hive.honey,1);
});

test('蜂王卡 · 旧道具数字编号与叠放按份扣除，选礼物、超限和事务回滚都不吞卡',t=>{
  const {a,patch,db,get,cmd,act}=setup(t);
  patch(a,[['坏卡','16029',3,0],['旧卡',16029,3,4],['坏蜜','12139',3,'3'],['果',12108,3,2]]);
  assert.equal(get().hive.honey,0);assert.equal(get().hive.cards,4);
  for(const id of ['spotlight','bubblegum','16054','16010']){
    const m=cmd('open',id);assert.equal(act(m).receipt.item,id);assert.equal(act(m).replayed,true);
    assert.ok(a.profile().inventory.items.some(r=>r[1]===id&&r[3]===1));
  }
  assert.equal(get().hive.cards,0);
  const claim=cmd('exchange','12108');
  db.exec("CREATE TRIGGER no_cards BEFORE UPDATE ON users BEGIN SELECT RAISE(ABORT,'no card');END");
  assert.throws(()=>act(claim),/no card/);db.exec('DROP TRIGGER no_cards');
  assert.equal(get().hive.fruit,2);assert.equal(act(claim).hive.cards,1);
  const filler=Array(9999).fill(['占位','x',3]);
  patch(a,[...filler,['蜂王卡','16029',3,2]]);
  assert.throws(()=>act(cmd('open','16010')),{code:'BEE_KING_FULL'});
  assert.equal(get().hive.cards,2);
  patch(a,[...filler,['蜂王卡','16029',3]]);
  assert.equal(act(cmd('open','16010')).hive.cards,0);
  patch(a,[['蜂王卡','16029',3],['照相机','16010',3,1000000]]);
  assert.throws(()=>act(cmd('open','16010')),{code:'BEE_KING_FULL'});assert.equal(get().hive.cards,1);
});

test('蜂王卡 HTTP · 换号、串院、切图、过期库存、伪造礼物和提交无效',async t=>{
  const x=setup(t),{a,b,patch,get,actors,cmd,here}=x;
  const api=await activityApi(t,x),post=(m,p=a)=>api(p,'bee-king/action',m);
  patch(a,[['蜂蜜','12139',3,2]]);const m=cmd('exchange','12139');
  assert.equal((await api(null,'bee-king')).status,401);
  assert.equal((await api(a,'bee-king?owner=3')).status,400);
  assert.equal((await api(a,'bee-king/action',m,'https://example.test')).status,403);
  for(const extra of [{action:'buy'},{ticket:0},{owner:b.account},{requestId:''},{item:'16029'},
    {item:12139},{action:'open',item:'12116'},{action:'open',item:'__proto__'},{quantity:0},{cards:999}])
    assert.equal((await post({...m,...extra})).status,400);
  assert.equal((await post(m,b)).code,'BEE_KING_STALE');
  here(a,a);assert.equal((await post(m)).code,'BEE_KING_STALE');
  const home=cmd('exchange','12139');actors.get(a.account).owner=b.account;
  assert.throws(()=>get(),{code:'BEE_KING_SCENE'});
  here(a,a);patch(a,[['蜂蜜','12139',3,1]]);
  assert.equal((await post(home)).code,'BEE_KING_STALE');
  assert.equal((await post(cmd('exchange','12139'))).status,200);
  assert.equal((await post(cmd('exchange','12139'))).code,'BEE_KING_STOCK');
  a.visit('dada');assert.throws(()=>get(),{code:'BEE_KING_SCENE'});
  if(process.env.BOX_DECOR_CONFIG){
    const cfg=readFileSync(process.env.BOX_DECOR_CONFIG,'utf8');
    for(const text of ['蜂王的求助','兑换蜂王卡','打开蜂王卡，获得不同的礼物。','app_009','app_2020','app_2021'])
      assert.ok(cfg.includes(text),text);
  }
});

test('蜂王卡界面 · 可取消，网络中断重新核对原收据，打开选礼物不自动扣卡',async t=>{
  const {get,act,a,patch}=setup(t);
  patch(a,[['蜂蜜','12139',3,2]]);
  const c=counter('bee-king','square','',{},a.profile());
  const hit=text=>{const b=c.btn(text);assert.ok(b&&!b.disabled,text);b.click();};
  await c.reply(get());hit('兑换蜂王卡');hit('用 1 罐蜂蜜');hit('再想想');
  assert.equal(c.requests.length,1);hit('用 1 罐蜂蜜');hit('确定');
  const m=c.requests.at(-1).body;act(m);
  c.pending.shift().reject(Error('连接断开'));await new Promise(r=>setImmediate(r));
  hit('核对收据');assert.deepEqual(c.requests.at(-1).body,m);
  await c.reply(act(m));assert.equal(get().hive.cards,1);
  hit('打开蜂王卡');hit('选泡泡糖');hit('再想想');
  assert.equal(get().hive.cards,1);hit('选照相机');hit('确定');
  const r=act(c.requests.at(-1).body);
  await c.reply(r);assert.equal(get().hive.cards,0);
  assert.equal(c.adopted.at(-1).inventory.items.at(-1)[1],'16010');
  assert.match(c.byId('hint').textContent,/照相机/);
});
