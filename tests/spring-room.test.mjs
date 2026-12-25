import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
import {createStore} from '../server/store.mjs';
import {LIFE_RULES,lifeCatalog} from '../server/life-catalog.mjs';
import {fleaItemDescriptor} from '../server/flea-catalog.mjs';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';
import counter from './helpers/scene-counter.cjs';

const labels=['溜溜球','跳跳蛙','七彩风车','橡皮泥','纸飞机'];
const furniture=['福橘灯','团花矮凳','团圆茶桌','星月塔灯','王冠软椅','云朵城堡床'];
const festival='newYearPlaza';
function fixture(t,samples=[0,1,2,3,4],options={}){
 const x=sceneActivity(t,options),{store,db}=x,p=x.player('平安小鹿',festival),a=p.account;
 const write=fn=>{
  const data=p.profile();fn(data.inventory);
  db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(data),a);
 };
 write(inv=>inv.items.push(...samples.map(i=>[labels[i],'7100004'+i,3])));
 const get=()=>store.getSpringRoom(a,p.context),act=cmd=>store.springRoomAction(a,cmd,p.context);
 const cmd=i=>{
  const {ticket,id,plan}=get().room.pieces[i];
  return {action:'make',piece:id,ticket,requestId:randomUUID(),samples:plan.slice().reverse()};
 };
 return {...x,p,a,get,act,cmd,write};
}

test('家具喜来乐 · 两套图纸核对五种玩具，六件各入库一次，不扣样品、盒币或火柴',t=>{
 const {p,a,get,act,cmd,store,filename,actors,now}=fixture(t),start=p.profile();
 const pair=()=>store.getFestival(a,p.context).festival.pair,before=pair();
 const all=get().room.pieces;
 assert.deepEqual(all.map(it=>it.name),furniture);
 assert.equal(new Set(all.map(it=>it.ticket)).size,6);
 const orders=all.map((it,i)=>{
  assert.equal(it.status,'ready');const order=cmd(i),r=act(order);
  assert.equal(r.replayed,false);assert.equal(r.room.pieces[i].status,'owned');
  assert.equal(r.profile.revision,start.revision+i+1);assert.equal(r.receipt.revision,r.profile.revision);
  const later=act(order);assert.equal(later.replayed,true);assert.deepEqual(later.receipt,r.receipt);
  assert.throws(()=>act(cmd(i)),{code:'SPRING_ROOM_OWNED'});return [order,r.receipt];
 });
 const after=p.profile();
 assert.deepEqual(after.inventory.furniture,all.map(it=>[it.id,it.name,0,'Infinity']));
 assert.deepEqual(after.inventory.items,start.inventory.items);assert.equal(after.coins,start.coins);
 assert.deepEqual(pair(),before);
 const reopened=createStore({filename,now,getLiveActor:id=>actors.get(id)});
 try{
  for(const [order,receipt] of orders){
   const r=reopened.springRoomAction(a,order,p.context);
   assert.equal(r.replayed,true);assert.deepEqual(r.receipt,receipt);assert.deepEqual(r.profile,after);
  }
 }finally{reopened.close();}
});
test('家具喜来乐 · 每张图纸只看背包里仍在的样品，满仓、过往领取和重复入库各自处理',t=>{
 const {p,write,get,act,cmd}=fixture(t,[0,3]);
 const lamp=cmd(0),seat=cmd(1),read=()=>get().room.pieces.map(r=>r.status);
 assert.deepEqual(read(),['ready','missing','missing','missing','missing','missing']);
 assert.throws(()=>act(seat),{code:'SPRING_ROOM_MISSING'});
 write(inv=>inv.items[0][3]=0);
 assert.throws(()=>act(lamp),{code:'SPRING_ROOM_MISSING'});
 write(inv=>{
  inv.items[0].pop();
  inv.furniture=Array.from({length:LIFE_RULES.maxFurniture},()=>['14386','红灯笼',0,'Infinity']);
 });
 const before=p.profile();assert.equal(read()[0],'full');
 assert.throws(()=>act(lamp),{code:'SPRING_ROOM_FULL'});assert.deepEqual(p.profile(),before);
 write(inv=>inv.furniture.pop());const made=act(lamp);
 assert.equal(get().room.space,false);assert.equal(read()[0],'owned');
 write(inv=>inv.furniture.pop());assert.equal(read()[0],'claimed');
 assert.deepEqual(act(lamp).receipt,made.receipt);assert.throws(()=>act(cmd(0)),{code:'SPRING_ROOM_OWNED'});
 write(inv=>inv.furniture.push(['local-spring-2',furniture[1],0,'Infinity']));
 assert.equal(read()[1],'owned');assert.throws(()=>act(seat),{code:'SPRING_ROOM_OWNED'});
});
test('家具喜来乐 HTTP · 不可跨站带票，只有当前角色在广场才能核对，同一单并发只改一次',async t=>{
 const x=fixture(t),{player,p,cmd,get}=x,q=player('小灯芯',festival),req=await activityApi(t,x);
 const post=(b,who=p)=>req(who,'spring-room/action',b),b=cmd(2);
 assert.equal((await req(p,'spring-room')).status,200);
 assert.equal((await req(p,'spring-room?station=1')).status,400);
 assert.equal((await req(null,'spring-room')).status,401);
 for(const extra of [{piece:'14386'},{action:'gift'},{cost:1},{samples:['71000040']},{samples:[...b.samples,'71000041']},
  {samples:[b.samples[1],b.samples[1],b.samples[0]]},{samples:[0,2,4]},{samples:['71000040','71000041','71000044']},
  {ticket:2},{requestId:'x'}])assert.equal((await post({...b,...extra})).status,400);
 assert.equal((await post(b,q)).status,409);
 p.visit('1');assert.equal((await post(b)).status,409);assert.equal((await req(p,'spring-room')).status,409);
 p.visit(festival,20);assert.equal((await post(b)).status,409);
 p.visit(festival);assert.equal((await post({...b,ticket:get().room.pieces[3].ticket})).status,409);
 const rev=p.profile().revision;
 const results=await Promise.all([post(b),post(b)]);
 assert.ok(results.every(r=>r.status===200));assert.deepEqual(results.map(r=>r.replayed).sort(),[false,true]);
 assert.equal((await post({...b,samples:b.samples.slice().reverse()})).code,'SPRING_ROOM_CONFLICT');
 assert.equal((await post({...cmd(3),requestId:b.requestId})).code,'SPRING_ROOM_CONFLICT');
 assert.equal(p.profile().revision,rev+1);assert.equal(p.profile().inventory.furniture.length,1);
 p.visit('1');assert.equal((await post(b)).status,409);
});
test('家具喜来乐 · 收据写入失败连同仓库回滚，维护时只核对已有收据',t=>{
 let paused=false;
 const {act,cmd,p,db}=fixture(t,undefined,{isDeploymentDraining:()=>paused});
 const before=p.profile(),a=cmd(1);
 db.exec("CREATE TRIGGER stop_craft BEFORE INSERT ON spring_room_crafts BEGIN SELECT RAISE(ABORT,'craft write'); END;");
 assert.throws(()=>act(a),/craft write/);assert.deepEqual(p.profile(),before);
 db.exec('DROP TRIGGER stop_craft');
 const r=act(a);paused=true;
 assert.deepEqual(act(a).receipt,r.receipt);assert.throws(()=>act(cmd(3)),{code:'SPRING_ROOM_PAUSE'});
 assert.deepEqual(p.profile(),r.profile);
});
test('家具喜来乐 · 可以在自家摆放和收回，好友看到摆放，不出现购买、出售、寄售或赠送',t=>{
 const {store,p,a,act,cmd,player}=fixture(t),visitor=player('伙伴',festival);
 for(let i=0;i<6;i++)act(cmd(i));
 store.respondFriend(visitor.account,store.requestFriend(a,visitor.account).request.id,'accept');
 const room='mushroom1',home=body=>store.homeAction(a,body);
 p.visit(room);
 const cat=lifeCatalog();
 for(const it of cat.springFurniture){
  const {id:itemId,name,image}=it;
  assert.ok(existsSync('public'+image));
  assert.ok(!cat.furniture.some(f=>f.id===itemId));
  assert.equal(fleaItemDescriptor('furniture',[itemId,name,0,'Infinity']),null);
  assert.throws(()=>home({action:'buy',itemId}),{code:'FURNITURE_NOT_FOUND'});
  assert.throws(()=>home({action:'sellFurniture',room,itemId}),{code:'FURNITURE_NOT_FOUND'});
  assert.throws(()=>store.giftHome(a,{recipient:visitor.account,itemId,quantity:1}),{code:'FURNITURE_NOT_FOUND'});
  const order={action:'place',room,itemId,x:456,y:421},placementId=home(order).placement.id;
  assert.throws(()=>home(order),{code:'FURNITURE_UNAVAILABLE'});
  home({action:'move',placementId,x:436,y:439,rotation:180});
  const guest=store.getHome(visitor.account,a).home;
  assert.equal(guest.placements.at(-1).itemId,itemId);assert.equal(guest.placements.at(-1).rotation,180);
  assert.ok(!guest.inventory.some(i=>i.itemId===itemId));
  assert.equal(home({action:'store',placementId}).home.inventory.find(v=>v.itemId===itemId).available,1);
 }
});
test('家具喜来乐 · 从特辑或互动记录选图纸，逐个查看来源，材料不足不能发单',async t=>{
 const {store,p,a,get}=fixture(t,[0]);
 const panel=(id,hash='')=>counter(id,festival,hash,{},p.profile());
 for(const hash of ['#special','#toys']){
  const hub=panel('festival',hash);await hub.reply(store.getFestival(a,p.context));
  hub.btn('家具喜来乐').click();assert.equal(hub.messages[0].destination,'room');assert.equal(hub.messages[0].target.account,a);
 }
 const ui=panel('spring-room');await ui.reply(get());
 ui.btn('梦幻城堡系列').click();ui.btn('查看云朵城堡床').click();
 for(const [toy,hat] of [['纸飞机','炫彩荷花灯'],['橡皮泥','旺福小蛇'],['跳跳蛙','红鲤鱼']]){
  ui.btn('怎么获得'+toy).click();assert.ok(ui.byId('hint').textContent.includes(hat));
 }
 assert.equal(ui.btn('打造云朵城堡床'),undefined);assert.equal(ui.requests.length,1);
 ui.btn('查看互动记录').click();assert.equal(ui.messages.at(-1).destination,'toys');
});
test('家具喜来乐 · 核对后撤回，换图纸重新核对，回执不符只重查同一单',async t=>{
 const {p,get,act}=fixture(t),ui=counter('spring-room',festival,'',{},p.profile());
 const tap=name=>{assert.ok(ui.btn(name)&&!ui.btn(name).disabled,name);ui.btn(name).click();};
 const wrong=get();wrong.room.pieces[0].plan=['71000041'];await ui.reply(wrong);
 assert.equal(ui.btn('核对溜溜球'),undefined);
 tap('刷新');await ui.reply(get());tap('核对溜溜球');tap('核对溜溜球');
 assert.ok(ui.btn('已核对 0 / 1').disabled);
 tap('核对溜溜球');tap('打造福橘灯');tap('再想想');
 assert.equal(ui.requests.length,2);
 tap('查看团圆茶桌');tap('核对七彩风车');tap('核对纸飞机');tap('核对溜溜球');
 tap('打造团圆茶桌');tap('确定');const b=ui.requests.at(-1).body;
 assert.deepEqual([...b.samples],['71000042','71000044','71000040']);
 const bad=act(b);bad.receipt.piece='local-spring-2';await ui.reply(bad);assert.equal(ui.adopted.length,0);
 tap('核对收据');assert.deepEqual(ui.requests.at(-1).body,b);
 await ui.reply(act(b));assert.equal(ui.adopted.length,1);assert.ok(ui.byId('hint').textContent.includes('团圆茶桌'));
 tap('去仓库摆放');assert.equal(ui.messages[0].destination,'local-spring-3');assert.equal(ui.messages[0].target.account,p.account);
});
