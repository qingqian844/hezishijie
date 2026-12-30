import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createStore} from '../server/store.mjs';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';

const H=3600000,Y=10*H,goal=16*Y;
const keys='yk hmz ppg xxx hhh xlg llk pkx xlx mll bhz mxx'.split(' ');
const materials=['shuicong','huoji','fengmi','tudou'];
const orders=[3,2,0,1],err=k=>({code:'AFFINITY_'+k});
function lab(t,{choose=3}={}){
  let paused=false;
  const x=sceneActivity(t,{isDeploymentDraining:()=>paused}),p=x.player('月苗','treeHouse');
  const {account,context,profile,visit}=p,{store,db}=x;
  const read=()=>store.getGrowth(account,context);
  const send=(body,ctx=context)=>store.growthAction(account,body,ctx);
  const change=(action,extra={})=>store.crystalBallAction(account,{
    action,requestId:randomUUID(),expectedRevision:profile().revision,...extra
  },context);
  const pick=n=>change('choose',{companion:keys[n-1]});
  function seed(items,gems){
    const s=profile();
    delete s.movementSpeed;
    s.coins=1200;
    s.inventory.items=items??materials.flatMap((key,i)=>[
      ['捕捉',key,3],['旧单',12055+i,3,2],['旧仓',String(12055+i),3,3],['坏数量',key,3,0]
    ]);
    s.inventory.gems=gems??[[12,'炫彩石'],['12027','炫彩石'],['11','黑金刚']];
    db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(s),account);
  }
  function order(action='sameBrew',extra={}){
    const {growth:{age,affinity:a},profile:r}=read();
    return {action,requestId:randomUUID(),owner:account,server:r.server,companion:a.companion,item:a.item,
      expectedRevision:r.revision,expectedLevel:age.level,expectedInn:age.inn||0,expectedCredit:age.credit,
      expectedDose:a.dose,expectedStock:a.shelf[Number(a.item)-12055],confirmed:true,
      ...(action==='sameBrew'?{turns:'01230'}:{}),...extra};
  }
  function online(ms){
    for(let i=1;ms>0;i++,ms-=24*H)
      db.prepare('INSERT INTO online_gift_days VALUES(?,?,?,1,1,0)').run(account,'2026-09-0'+i,Math.min(ms,24*H));
  }
  seed();if(choose)pick(choose);
  return {...x,p,account,context,profile,visit,read,send,pick,change,order,online,seed,pause:on=>paused=on};
}

test('同系药架 · 十二只均走水晶球选择，按本机四组认材料，不认测试问卷或战斗跟随',t=>{
  const x=lab(t,{choose:0}),{read,pick,order,send,change,seed}=x;
  assert.deepEqual(read().growth.affinity,{v:1,companion:null,month:0,item:null,gemCount:2,dose:Y,overflow:0,shelf:[0,0,0,0]});
  assert.throws(()=>send(order('sameBrew',{item:'12055',companion:'ppg',expectedStock:0})),err('SIGN'));
  keys.forEach((key,i)=>{
    seed();pick(i+1);
    const index=orders[i%4],a=read().growth.affinity;
    assert.equal(a.month,i+1);assert.equal(a.item,String(index+12055));assert.equal(a.companion,key);
    assert.throws(()=>send(order('sameBrew',{item:String(12055+(index+1)%4)})),err('SIGN'));
    const r=send(order('sameBrew',{turns:i%2?'21032':'23012'}));
    assert.equal(r.growth.kinds[index].quantity,1);
    assert.equal(r.growth.affinity.gemCount,1);
    assert.equal(r.growth.affinity.shelf[index],1);assert.equal(r.growth.kinds[index].bottles,0);
    assert.deepEqual(r.profile.inventory.gems,[['12027','炫彩石'],['11','黑金刚']]);
    assert.equal(r.profile.inventory.items.some(row=>row[1]===materials[index]&&row[3]===0),true);
    change('recall');assert.equal(read().growth.affinity.companion,key);
    const d=send(order('sameDrink'));
    assert.equal(d.receipt.credit,Y);assert.equal(d.growth.age.level,i+1);assert.equal(d.growth.age.online,0);
    assert.deepEqual(d.growth.affinity.shelf,[0,0,0,0]);
  });
});

test('同系药架 · 先选料放石再绕盆一圈，缺料、假炫彩、未确认和越权参数不落单',t=>{
  const {seed,order,send,profile,read}=lab(t),b=order(),before=profile();
  for(const turns of [null,'0123','01234','01010','01320','01220','00000','01230 ',[0,1,2,3,0],1230])
    assert.throws(()=>send({...b,turns}),err('FIELDS'));
  for(const extra of [{confirmed:false},{checked:true},{check:false},{owner:'9000000'},{expectedRevision:'1'},
    {item:'16016'},{companion:'hidden'},{credit:Y},{age:15},{gems:1},{account:b.owner},{requestId:'short'}])
    assert.throws(()=>send({...b,...extra}),err('FIELDS'));
  assert.throws(()=>send({...b,check:true}),err('MISSING'));
  assert.throws(()=>send(order('sameDrink')),err('EMPTY'));
  assert.deepEqual(profile(),before);
  seed([['水葱','12055',3,4],['水葱','shuicong',3,'1'],['火鸡','huoji',3,6]]);
  assert.throws(()=>send(order()),err('MATERIAL'));assert.equal(read().growth.affinity.gemCount,2);
  seed([['水葱','12055',3,5],['炫彩石','12027',3,1]],[['11','炫彩石']]);
  assert.throws(()=>send(order()),err('MATERIAL'));assert.equal(read().growth.kinds[0].quantity,5);
});

test('同系药架 · 换系保留原药、换同系也须重看，旧单只读原先月份且不重复扣',t=>{
  const {send,order,read,pick,visit}=lab(t),b=order(),r=send(b),d=order('sameDrink');
  pick(4);
  assert.throws(()=>send(d),err('SIGN'));assert.throws(()=>send(order('sameDrink')),err('EMPTY'));
  assert.deepEqual(read().growth.affinity.shelf,[1,0,0,0]);
  send(order());assert.deepEqual(read().growth.affinity.shelf,[1,1,0,0]);
  pick(3);assert.throws(()=>send(d),err('STALE'));
  const e=order('sameDrink');pick(7);assert.throws(()=>send(e),err('SIGN'));
  const f=order('sameDrink'),s=send(f);
  assert.equal(s.receipt.month,7);assert.deepEqual(s.growth.affinity.shelf,[0,1,0,0]);
  visit('treeHouse',2);pick(8);
  for(const [body,receipt] of [[b,r.receipt],[f,s.receipt]]){
    for(const proof of [body,{...body,check:true}]){
      const lookup=send(proof);assert.equal(lookup.replayed,true);assert.deepEqual(lookup.receipt,receipt);
      assert.equal(lookup.profile.server,2);assert.equal(lookup.growth.affinity.month,8);
      assert.deepEqual(lookup.growth.affinity.shelf,[0,1,0,0]);
    }
  }
  assert.throws(()=>send({...b,turns:'32103'}),err('CONFLICT'));
  assert.throws(()=>send({...f,server:2}),err('CONFLICT'));
  assert.equal(send(order('sameDrink')).growth.age.total,2*Y);
});

test('同系药架 · 离开树屋、换站、访客、换账号或旧连接均不能代扣，停机整理期间仍可查原单',t=>{
  const {order,send,account,visit,player,actors,store,pause}=lab(t),b=order(),live=actors.get(account);
  const other=player('别个','treeHouse');
  assert.throws(()=>send(b,other.context),err('HERE'));
  assert.throws(()=>store.growthAction(other.account,b,other.context),err('FIELDS'));
  for(const patch of [{scene:'7'},{account:other.account},{server:2},{owner:other.account},{teamId:1}]){
    actors.set(account,{...live,...patch});
    assert.throws(()=>send(b),err(patch.owner||patch.teamId?'ROOM':'HERE'));
  }
  actors.set(account,live);
  visit('7');assert.throws(()=>send(b),err('ROOM'));visit('treeHouse',2);
  assert.throws(()=>send(b),err('ROOM'));
  const s=order();pause(true);assert.throws(()=>send(s),err('WAIT'));
  pause(false);const r=send(s);pause(true);
  assert.deepEqual(send({...s,check:true}).receipt,r.receipt);
  assert.throws(()=>store.growthAction(other.account,{...s,owner:other.account,check:true},other.context),err('MISSING'));
});

test('同系药架 · 与五小时旧药、同名旧收据、满龄领证和在线奖励互不替代',t=>{
  const {seed,order,send,read,online,store,account,visit}=lab(t);
  seed([['已有成长剂','16016',3,2],['水葱','shuicong',3,10]]);
  online(144*H);
  const use={action:'use',item:'16016',requestId:randomUUID()};
  const old=send(use),base=store.getOnlineGifts(account).onlineGifts.onlineMs;
  assert.equal(old.receipt.credit,5*H);assert.equal(old.growth.affinity.dose,Y);
  assert.throws(()=>send(order('sameDrink')),err('EMPTY'));
  assert.throws(()=>send(order('sameBrew',{requestId:use.requestId})),err('CONFLICT'));
  const b=order();send(b);
  assert.throws(()=>send({...use,requestId:b.requestId}),{code:'GROWTH_CONFLICT'});
  const full=send(order('sameDrink'));
  assert.equal(full.receipt.credit,Y);assert.equal(full.growth.age.total,159*H);
  assert.equal(full.growth.kinds[0].bottles,1);
  send(order());
  const r=send(order('sameDrink'));assert.equal(r.receipt.credit,H);assert.equal(r.receipt.overflow,9*H);
  assert.equal(r.growth.age.total,goal);assert.equal(r.growth.age.credit,16*H);
  for(const act of ['sameBrew','sameDrink'])assert.throws(()=>send(order(act)),err('AGE'));
  assert.throws(()=>send({...use,requestId:randomUUID()}),{code:'GROWTH_AGE'});
  assert.equal(store.getOnlineGifts(account).onlineGifts.onlineMs,base);
  assert.equal(store.getBackpack(account).book.age.level,16);
  visit('townHall');assert.equal(read().growth.affinity,undefined);
  assert.equal(send({action:'print',requestId:randomUUID()}).growth.hasCard,true);
  visit('treeHouse');assert.equal(read().growth.kinds[0].bottles,1);
});

test('同系药架 · 真实住店离线结算到账后，旧饮用单重看，在线心跳最后一毫秒不被截掉',t=>{
  const x=lab(t),{account,context,store,order,send,visit,read,profile}=x;
  x.online(149*H);
  const pulse=(online=true)=>store.recordOnlinePresence(account,online);
  const stay=(action,extra)=>store.divingInnAction(account,{action,owner:account,server:1,scene:profile().scene,
    requestId:randomUUID(),...extra},context);
  pulse();visit('matou');
  store.rentQuayGear(account,{item:'shark',days:1,requestId:randomUUID()},context);
  visit('inn');const q=stay('offer',{plan:'A',days:1,read:true}).inn.offer;
  visit('divingroom');
  const id=stay('pay',{order:q.id,plan:'A',days:1,amount:q.amount,confirmed:true}).inn.stay.id;
  pulse(false);x.tick(22*H-4);pulse(true);
  visit('treeHouse');assert.equal(read().growth.age.inn,undefined);
  send(order());const d=order('sameDrink');
  assert.equal(d.expectedDose,Y);
  assert.equal(stay('checkout',{order:id,confirmed:true}).receipt.creditMs,11*H-2);
  assert.throws(()=>send(d),err('CLOCK'));
  const last=order('sameDrink');assert.equal(last.expectedDose,2);
  x.tick(1);assert.equal(pulse().addedMs,1);
  assert.throws(()=>send(last),err('CLOCK'));
  assert.equal(read().growth.affinity.shelf[0],1);
  const result=send(order('sameDrink'));
  assert.equal(result.receipt.credit,1);assert.equal(result.receipt.overflow,Y-1);
  assert.equal(result.growth.age.total,goal);assert.equal(result.growth.age.credit,1);
  assert.equal(result.growth.age.inn,11*H-2);assert.equal(result.growth.age.online,149*H+1);
});

test('同系药架 · 满龄时保留未饮用药瓶与材料，不会拿旧页面继续扣',t=>{
  const {read,send,order,online,profile}=lab(t);
  send(order());const d=order('sameDrink'),before=profile();
  online(goal);
  assert.throws(()=>send(d),err('AGE'));
  assert.equal(read().growth.affinity.shelf[0],1);assert.deepEqual(profile(),before);
});

test('同系药架 · 药架贮量、旧版本、写回失败与收据原子性',t=>{
  const {read,order,send,db,account,profile}=lab(t);
  db.prepare('INSERT INTO growth_affinity_shelf VALUES(?,?,16)').run(account,'12055');
  assert.throws(()=>send(order()),err('FULL'));
  db.prepare('DELETE FROM growth_affinity_shelf WHERE account=?').run(account);
  for(const action of ['sameBrew','sameDrink']){
    const b=order(action),before=read();
    db.exec("CREATE TRIGGER block_shelf BEFORE INSERT ON growth_receipts BEGIN SELECT RAISE(ABORT,'shelf interrupted');END;");
    assert.throws(()=>send(b),/shelf interrupted/);
    assert.deepEqual(read(),before);
    db.exec('DROP TRIGGER block_shelf');
    send(b);const once=profile();assert.equal(send(b).replayed,true);
    assert.throws(()=>send({...b,requestId:randomUUID()}),err('STALE'));
    assert.deepEqual(profile(),once);
  }
});

test('同系药架 · 本机回环 HTTP 掉单只查原单、重开数据库持有余药，重复确认不可再结算',async t=>{
  const x=lab(t),{p,account,context,order,visit,actors}=x,ask=await activityApi(t,x);
  const post=b=>ask(p,'growth/action',b);
  const brew=order(),missing=await post({...brew,check:true});
  assert.equal(missing.code,'AFFINITY_MISSING');
  await post(brew);
  const changed=await ask(p,'growth');assert.deepEqual(changed.growth.affinity.shelf,[1,0,0,0]);
  visit('treeHouse',2);
  const a=await post({...brew,check:true});
  assert.equal(a.status,200);assert.equal(a.replayed,true);assert.equal(a.receipt.server,1);
  assert.equal(a.profile.server,2);
  const d=order('sameDrink');
  const later=createStore({filename:x.filename,now:x.now,getLiveActor:id=>actors.get(id)});
  try{
    assert.deepEqual(later.getGrowth(account,context).growth.affinity.shelf,[1,0,0,0]);
    const result=later.growthAction(account,d,context);
    assert.equal(result.growth.age.credit,Y);
    assert.deepEqual((await post({...d,check:true})).receipt,result.receipt);
    assert.equal((await post(d)).growth.age.credit,Y);
  }finally{later.close();}
});

test('同系药架 · 旧档缺矿石栏照常读原手册，不能凭空拿到炫彩石',t=>{
  const {db,account,read,order,send,seed}=lab(t);
  seed([['水葱','shuicong',3,5],['成长剂','16016',3,1]]);
  db.prepare("UPDATE users SET profile=json_remove(profile,'$.inventory.gems') WHERE account=?").run(account);
  assert.equal(read().growth.affinity.gemCount,0);
  assert.throws(()=>send(order()),err('MATERIAL'));
  assert.equal(send({action:'use',requestId:randomUUID(),item:'16016'}).growth.age.credit,5*H);
  assert.equal(read().growth.kinds[0].quantity,5);
});
