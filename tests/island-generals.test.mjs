import test from 'node:test';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';
import counter from './helpers/scene-counter.cjs';
import * as IslandBoard from '../public/legacy/canvas/island/board.mjs';

function fixture(t,options={}){
 const x=sceneActivity(t,options),p=x.player('三分天下','termitarium'),a=p.account;
 const credit=coins=>x.db.prepare("UPDATE users SET profile=json_set(profile,'$.coins',?) WHERE account=?").run(coins,a);
 credit(70000);
 const read=()=>x.store.getIsland(a,p.context);
 const order=item=>{
  const {island:{scene,server},maskHats,heroHats}=read();
  const {price,currency,ticket}=[...maskHats,...heroHats].find(g=>g.id===item);
  return {action:'ant-hat',requestId:randomUUID(),item,price,currency,ticket,server,scene,confirmed:true};
 };
 const buy=b=>x.store.islandAction(a,b,p.context);
 return {...x,p,a,credit,read,order,buy};
}

const heroes=[
 ['liubei','刘备面具',8,1,1],
 ['zhugeliang','诸葛亮面具',4,1,3],
 ['simayi','司马懿面具',4,2,2],
 ['xiahouyuan','夏侯渊面具',4,3,1],
 ['zhoutai','周泰面具',6,2,1]
];
function claim({store,p,a}){
 p.visit('4');
 const {trial:{day,slot,ticket}}=store.getDreamTrial(a,p.context);
 const {receipt}=store.dreamTrialAction(a,{action:'claim',day,slot,ticket,confirmed:true,requestId:randomUUID()},p.context);
 p.visit('termitarium');return receipt.expiresAt;
}

test('三国群英 · 五款均有八向穿戴，按背包中正在佩戴的那一款加点',t=>{
 const {store,read,order,buy,p,a,db}=fixture(t);
 const initial=read(),window={},mall=new URL('../public/legacy/canvas/mall/',import.meta.url);
 runInNewContext(readFileSync(new URL('cap-packs.js',mall),'utf8'),{window});
 assert.equal(initial.heroHats.length,5);
 assert.ok(initial.heroHats.every(g=>g.currency==='coins'&&g.price===10000&&g.points===0&&g.expiresAt===null));
 for(const [i,[id,name,stamina,strength,agility]] of heroes.entries()){
  const g=initial.heroHats[i],pack=window.CAP_PACKS[id];
  assert.equal(pack.name,name);assert.equal(pack.desc,'盒子世界大闹三国');
  for(const [index,dir] of ['s','se','e','ne','n','nw','w','sw'].entries()){
   assert.equal(pack.dirs[index].f,dir+'.png');
   const data=readFileSync(new URL('assets/wear/custom/'+id+'/'+dir+'.png',mall));
   assert.equal(data.toString('ascii',1,4),'PNG');assert.ok(data.readUInt32BE(16)>0&&data.readUInt32BE(20)>0);
  }
  assert.deepEqual([g.id,g.name,g.bonuses],[id,name,{stamina,strength,agility}]);
  const b=order(id);assert.throws(()=>buy({...b,price:8000}),{code:'ISLAND_QUOTE'});
  const payment=buy(b);assert.equal(payment.receipt.payment.coinsSpent,10000);
  assert.deepEqual(payment.profile.inventory.caps.at(-1),[id,name,0,'Infinity']);
  assert.throws(()=>buy(order(id)),{code:'ISLAND_OWNED'});
  assert.deepEqual(buy(b).receipt,payment.receipt);
 }
 assert.equal(p.profile().coins,20000);
 assert.deepEqual(read().boxCrystals,initial.boxCrystals);
 assert.equal(db.prepare('SELECT count(*) n FROM island_receipts').get().n,5);
 assert.throws(()=>buy({...order('diaochan'),item:'zhangfeii'}),{status:400});
 p.visit('midao');store.yinweiMissionAction(a,{action:'guard',missionId:1},p.context);
 store.kuntaAction(a,{action:'enroll',requestId:randomUUID(),expectedRevision:0},p.context);
 for(const [id,name,hp,power,speed] of heroes){
  store.updateProfile(a,{outfit:{hat:id}});
  const k=store.getKunta(a).kunta;
  assert.equal(k.capMask,name);assert.equal(k.combat.capMask,name);
  assert.deepEqual(k.stats.total,{stamina:60+hp,strength:6+power,agility:10+speed});
  assert.equal(k.loadout.mask,null);assert.equal(k.bag.length,2);
  assert.equal(k.combat.attackDamage,10+power);
 }
});

test('密使八折与貂蝉甄姬当天九折取低价，到期恢复当天应收价，不能叠折',t=>{
 const x=fixture(t),{read,order,buy,now,tick,p}=x;
 const open=Date.parse('2012-05-16T16:00:00Z');
 tick(open-5000-now());const full=order('zhoutai'),expires=claim(x);
 assert.throws(()=>buy(full),{code:'ISLAND_QUOTE'});
 tick(5000);
 const offers=read();
 assert.equal(offers.gemini.expiresAt,expires);assert.equal(offers.gemini.price,159);
 assert.ok([...offers.maskHats,...offers.heroHats].every(v=>v.expiresAt===expires&&v.price===8000));
 assert.ok(offers.lightHats.every(g=>g.price===400&&g.expiresAt===null));
 const first=order('diaochan');assert.throws(()=>buy({...first,price:7200}),{code:'ISLAND_QUOTE'});
 assert.throws(()=>buy({...first,price:9000}),{code:'ISLAND_QUOTE'});
 const firstBill=buy(first).receipt;
 const zhen=order('zhenji'),late=order('simayi');
 tick(expires-1-now());const last=order('zhugeliang'),paid=buy(last).receipt;
 assert.equal(paid.expiresAt,expires);assert.equal(paid.payment.coinsSpent,8000);
 tick(1);
 const current=read();
 assert.equal(current.gemini.expiresAt,null);
 assert.ok(current.maskHats.every(v=>v.price===9000&&v.expiresAt===open+86400000));
 assert.ok(current.heroHats.every(v=>v.price===10000&&v.expiresAt===null));
 assert.throws(()=>buy(zhen),{code:'ISLAND_QUOTE'});
 assert.throws(()=>buy(late),{code:'ISLAND_QUOTE'});
 assert.deepEqual(buy(first).receipt,firstBill);assert.deepEqual(buy(last).receipt,paid);
 const expired=order('zhenji');
 tick(5000);assert.throws(()=>buy(expired),{code:'ISLAND_QUOTE'});
 assert.equal(p.profile().coins,54000);assert.equal(p.profile().inventory.caps.length,2);
 assert.equal(read().maskHats[1].price,10000);
});

test('网页核对群英姓名、属性、到期时间和实付，到期后丢单重查仍可回到原柜',async t=>{
 const x=fixture(t),call=await activityApi(t,x);
 const expires=claim(x);x.tick(expires-x.now()-30);
 const first=await call(x.p,'island');
 const view=()=>counter('island','termitarium','#shop',{IslandBoard},structuredClone(first.profile));
 const ui=view();await ui.reply(structuredClone(first));
 ui.btn('面具八折').click();ui.btn('三国群英').click();
 ui.btn('购买夏侯渊面具').click();ui.btn('确定').click();
 const b=ui.requests.at(-1).body,send=()=>call(x.p,'island/action',b);
 assert.equal(b.price,8000);assert.equal(b.currency,'coins');assert.equal(b.item,'xiahouyuan');
 const paid=await send();assert.equal(paid.profile.coins,62000);
 ui.pending.shift().reject(Error('lost'));await new Promise(r=>setImmediate(r));
 // The scene can hear about the new balance before the player retries.
 Object.assign(ui.owner,structuredClone(paid.profile));ui.events['box:profile']();
 assert.equal(ui.requests.length,2);assert.ok(ui.btn('核对收据'));
 x.tick(30);ui.btn('核对收据').click();assert.deepEqual(ui.requests.at(-1).body,b);
 await ui.reply(await send());assert.equal(ui.owner.coins,62000);assert.ok(ui.btn('试戴夏侯渊面具'));
 ui.btn('貂蝉与甄姬').click();ui.btn('三国群英').click();
 ui.btn('购买周泰面具').click();ui.btn('确定').click();
 assert.equal(ui.requests.at(-1).body.price,10000);
 ui.pending.shift().reject(Error('lost'));await new Promise(r=>setImmediate(r));
 ui.btn('刷新').click();assert.equal(ui.requests.at(-1).method,'GET');
 await ui.reply(await call(x.p,'island'));assert.ok(ui.btn('购买周泰面具'));
 ui.owner.revision++;ui.owner.coins++;ui.events['box:profile']();
 assert.equal(ui.pending.length,1);assert.equal(ui.requests.at(-1).method,'GET');
 for(const corrupt of [v=>v.heroHats.reverse(),v=>v.heroHats.pop(),v=>v.heroHats[1].bonuses.agility++,
    v=>v.heroHats[0].expiresAt++,v=>v.heroHats[2].price=10000,v=>delete v.heroHats[0].bonuses,
    v=>v.heroHats[4].name='张飞面具',v=>v.maskHats[1].price=7200,v=>delete v.heroHats]){
  const bad=view(),copy=structuredClone(first);corrupt(copy);await bad.reply(copy);
  assert.ok(bad.btn('刷新')&&!bad.btn('面具八折'));
 }
});
