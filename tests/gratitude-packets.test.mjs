import counter from './helpers/scene-counter.cjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';
import {createStore} from '../server/store.mjs';
import {magicCount,magicItem} from '../server/magic-catalog.mjs';

function setup(t,opts={}){
 const g=sceneActivity(t,opts),{player,store,now,tick,db}=g;
 tick(Date.parse('2012-11-15T23:59:30+08:00')-now());
 const a=player('红豆','3'),b=player('金橘','3');
 const read=(p=a)=>store.getGratitudePackets(p.account,p.context).packets;
 const send=(body,p=a)=>store.gratitudePacketAction(p.account,body,p.context);
 const cmd=(action,p)=>{
  const {day,scene,server,ticket}=read(p);
  return {action,day,scene,server,ticket,requestId:randomUUID()};
 };
 const grab=(slot,p=a)=>({...cmd('catch',p),slot,fromX:300+120*(slot%5),fromY:slot<5?76:220,toX:101,toY:162});
 const open=(quantity,p=a)=>({...cmd('open',p),quantity,confirmed:true});
 const patch=fn=>{
  const v=a.profile();fn(v);db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(v),a.account);
 };
 return {...g,a,b,read,send,grab,open,patch};
}

test('感恩红包 · 十轮、每轮十个。入箱不改背包，拆封后发放盒币与魔法道具，百个封顶后次日仍可拆',t=>{
 const {store,a,b,read,send,grab,open,tick,patch}=setup(t);
 patch(p=>p.inventory.items.push(['红包','16012',3,2],['礼炮','libao',3]));
 const before=a.profile(),wallet=store.getBoxCrystals(a.account).boxCrystals;
 assert.throws(()=>send(open(1)),{code:'PACKET_COUNT'});
 for(let n=0;n<100;n++){
  const state=read(),slot=(7*n)%10;
  assert.equal(state.round,Math.floor(n/10)+1);
  assert.equal(state.slots.length,n%10);assert.ok(!state.slots.includes(slot));
  const caught=send(grab(slot));
  assert.equal(caught.packets.caught,n+1);assert.equal(caught.packets.sealed,n+1);
  assert.equal(caught.receipt.prize,undefined);assert.equal(caught.receipt.round,state.round);
  assert.equal(caught.receipt.caught,n+1);assert.equal(caught.replayed,false);
  if(n%10!==9)assert.throws(()=>send(grab(slot)),{code:'PACKET_TAKEN'});
 }
 assert.equal(read(b).caught,0);assert.deepEqual(a.profile(),before);
 assert.throws(()=>send(grab(0)),{code:'PACKET_LIMIT'});
 assert.throws(()=>send(open(9)),{code:'PACKET_COUNT'});
 const old=open(10);tick(30000);
 assert.equal(read().day,old.day+1);assert.equal(read().sealed,100);assert.equal(read().caught,0);
 assert.throws(()=>send(old),{code:'PACKET_STALE'});
 for(let i=0;i<10;i++){
  const cmd=open(10),{profile,receipt:r,packets}=send(cmd);
  assert.equal(r.coins,60);assert.equal(r.after-r.before,60);assert.equal(profile.coins,r.after);
  assert.equal(r.sealed,90-i*10);assert.equal(packets.sealed,r.sealed);
  assert.equal(packets.previous.id,r.id);
  const from=currency=>r.gifts.reduce((n,v)=>n+(magicItem(v.id).currency===currency?v.quantity:0),0);
  assert.equal(from('crystals'),1);assert.equal(from('coins'),3);
  for(const item of r.gifts){
   assert.equal(magicItem(item.id).name,item.name);
   assert.equal(item.after,magicCount(profile.inventory.items,item.id));
   assert.equal(item.after-item.before,item.quantity);
  }
  const again=send(cmd);assert.equal(again.replayed,true);assert.deepEqual(again.receipt,r);
 }
 const after=a.profile();assert.equal(after.coins,before.coins+600);
 assert.equal(magicCount(after.inventory.items,'16012'),2);
 assert.deepEqual(store.getBoxCrystals(a.account).boxCrystals,wallet);
 assert.equal(read().sealed,0);assert.equal(send(grab(0)).packets.caught,1);
});

test('感恩红包 · 先核对城西、本人、站台和箱子位置。取消和未拖入不占次数，两扇窗口同抓同拆只完成一次',async t=>{
 const g=setup(t),{a,b,read,grab,open,actors,send}=g;
 const http=await activityApi(t,g),post=(body,p=a)=>http(p,'gratitude-packets/action',body);
 const first=grab(7),initial=read();
 assert.equal((await http(a,'gratitude-packets')).packets.ticket,initial.ticket);
 assert.equal((await http(a,'gratitude-packets?x=1')).status,400);
 assert.equal((await post(first,null)).status,401);
 assert.equal((await http(a,'gratitude-packets/action',first,'https://invalid.example')).status,403);
 for(const change of [{slot:10},{fromX:2.5},{toY:-5},{coins:100},{day:'1'},{action:'fill'},{scene:'4'}])
  assert.equal((await post({...first,...change})).code,'PACKET_FORM');
 for(const change of [{slot:6},{fromY:76},{toX:215},{toY:56},{fromX:111}])
  assert.equal((await post({...first,...change})).code,'PACKET_DROP');
 assert.equal((await post(first,b)).code,'PACKET_STALE');
 a.visit('4');assert.equal((await post(first)).code,'PACKET_ROOM');
 a.visit('3',20);assert.equal((await post(first)).code,'PACKET_SERVER');
 a.visit('3');actors.get(a.account).owner=b.account;assert.equal((await post(first)).code,'PACKET_ROOM');
 a.visit('3');assert.deepEqual(read(),initial);
 const pair=await Promise.all([post(first),post(first)]);
 assert.deepEqual(pair.map(x=>x.replayed).sort(),[false,true]);assert.deepEqual(pair[0].receipt,pair[1].receipt);
 assert.throws(()=>send({...first,requestId:randomUUID()}),{code:'PACKET_STALE'});
 assert.throws(()=>send({...first,toY:98}),{code:'PACKET_REUSED'});
 const cmd=open(1),coins=a.profile().coins;
 for(const patch of [{quantity:0},{confirmed:false},{quantity:11},{prize:'scepter'}])
  assert.throws(()=>send({...cmd,...patch}),{code:'PACKET_FORM'});
 assert.throws(()=>send({...cmd,requestId:first.requestId}),{code:'PACKET_REUSED'});
 const opened=await Promise.all([post(cmd),post(cmd)]);
 assert.deepEqual(opened.map(r=>r.replayed).sort(),[false,true]);
 assert.equal(a.profile().coins,coins+10);assert.equal(read().sealed,0);
 assert.equal((await post({...cmd,requestId:randomUUID()})).code,'PACKET_STALE');
 assert.equal(read(b).sealed,0);
});

test('感恩红包 · 满包、余额上限、保存和收据写入中断都保留原奖，拆一份之后按余数批量拆',t=>{
 let paused=false;
 const {a,read,send,grab,open,patch,db}=setup(t,{isDeploymentDraining:()=>paused});
 const catchOne=grab(0);paused=true;assert.throws(()=>send(catchOne),{code:'PACKET_PAUSE'});paused=false;
 send(catchOne);for(let i=1;i<10;i++)send(grab(i));
 const count=()=>db.prepare('SELECT count(*) n FROM gratitude_packet_catches WHERE opened_by IS NOT NULL').get().n;
 const source=()=>db.prepare('SELECT prize FROM gratitude_packet_catches ORDER BY rowid').all().map(r=>r.prize);
 const all=source(),cmd=open(10),initial=a.profile(),before=read();
 for(const trigger of ['UPDATE ON users','UPDATE ON gratitude_packet_catches','INSERT ON gratitude_packet_openings']){
  db.exec("CREATE TRIGGER stall BEFORE "+trigger+" BEGIN SELECT RAISE(ABORT,'test stop'); END");
  assert.throws(()=>send(cmd),/test stop/);db.exec('DROP TRIGGER stall');
  assert.deepEqual(a.profile(),initial);assert.deepEqual(read(),before);assert.equal(count(),0);
 }
 patch(p=>p.coins=999999990);
 assert.throws(()=>send(cmd),{code:'PACKET_BALANCE'});assert.equal(count(),0);
 patch(p=>{p.coins=initial.coins;p.inventory.items=Array(10000).fill(['红包','16012',3]);});
 assert.throws(()=>send(cmd),{code:'PACKET_FULL'});assert.equal(count(),0);
 assert.equal(a.profile().coins,initial.coins);assert.deepEqual(source(),all);
 patch(p=>p.inventory.items=initial.inventory.items);
 assert.equal(send(open(1)).receipt.coins,10);assert.equal(count(),1);
 assert.throws(()=>send(cmd),{code:'PACKET_STALE'});
 assert.throws(()=>send(open(10)),{code:'PACKET_COUNT'});
 const done=send(open(9));assert.equal(done.receipt.coins,50);assert.equal(count(),10);
 assert.deepEqual(source(),all);assert.equal(done.profile.coins,initial.coins+60);
});

test('感恩红包 · 重开后继续半轮，拆封跨天重查保留原收据，旧收据不能对其他站台生效',t=>{
 const {a,actors,filename,now,tick,grab,send,open,db}=setup(t);
 const first=grab(3),old=send(first);send(grab(8));send(grab(9));
 const cmd=open(1),opened=send(cmd),next=grab(0);
 const store=createStore({filename,now,getLiveActor:(id,ctx)=>actors.get(id)?.sessionId===ctx?.sessionId?actors.get(id):null});
 try{
  const post=body=>store.gratitudePacketAction(a.account,body,a.context);
  const again=post(first);assert.equal(again.replayed,true);assert.deepEqual(again.receipt,old.receipt);
  assert.deepEqual(again.packets.slots,[3,8,9]);assert.equal(again.packets.sealed,2);
  assert.equal(post(next).packets.sealed,3);tick(86400000);
  const checked=post(cmd);assert.deepEqual(checked.receipt,opened.receipt);
  assert.equal(checked.packets.caught,0);assert.equal(checked.packets.sealed,3);assert.equal(checked.replayed,true);
  a.visit('3',2);assert.throws(()=>post(cmd),{code:'PACKET_SERVER'});
  assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[]);
 }finally{store.close();}
});

test('感恩红包 · 键盘要先拿起再移入，拖到箱外、触摸取消、重复松手和切页旧按钮不重复抓取',async t=>{
 const {a,read,send,store}=setup(t),ui=counter('gratitude-packets','3','',{},a.profile());
 const get=()=>store.getGratitudePackets(a.account,a.context);
 await ui.reply(get());ui.btn('开始抓红包').click();
 const board=ui.byId('list');board.getBoundingClientRect=()=>({left:40,top:100,width:432,height:148});
 const pad=node=>{
  node.classList={add(){},remove(){},toggle(){}};
  node.style.removeProperty=k=>delete node.style[k];
  node.hasPointerCapture=()=>false;node.setPointerCapture=()=>{};
  return node;
 };
 pad(board.querySelector('.chest'));const first=pad(ui.btn('红包 1'));
 const key=(node,key)=>node.onkeydown({key,preventDefault(){},stopPropagation(){}});
 const event={pointerId:5,isPrimary:true,button:0,clientX:190,clientY:138,preventDefault(){}};
 first.onpointerdown(event);first.onpointerup(event);
 first.onpointerdown(event);first.onpointercancel(event);
 key(first,' ');key(first,'Escape');key(first,'Enter');key(first,'Enter');
 assert.equal(ui.requests.length,1);
 first.onpointerdown(event);first.onpointermove({...event,clientX:99});
 first.onpointerup({...event,clientX:99});first.onpointerup({...event,clientX:99});
 assert.equal(ui.requests.length,2);
 const body=ui.requests.at(-1).body;
 assert.equal(body.slot,0);assert.equal(body.fromX,300);assert.equal(body.toX,118);
 assert.equal(body.fromY,76);assert.equal(body.toY,76);
 const reply=send(body);
 for(const mutate of [v=>v.receipt.slot++,v=>v.packets.caught++,v=>v.packets.slots=[1],
  v=>v.packets.round++,v=>v.receipt.sealed--,v=>v.packets.scene='4']){
  const r=structuredClone(reply);mutate(r);await ui.reply(r);
  ui.btn('核对收据').click();assert.deepEqual(ui.requests.at(-1).body,body);
 }
 await ui.reply(send(body));assert.equal(ui.adopted.length,0);assert.equal(ui.btn('红包 1'),undefined);
 const old=ui.btn('红包 2');ui.btn('玩法与奖励').click();key(old,' ');ui.btn('知道了').click();
 const second=pad(ui.btn('红包 2'));pad(board.querySelector('.chest'));
 key(second,' ');key(second,'ArrowLeft');key(second,'Enter');
 await ui.reply(send(ui.requests.at(-1).body));assert.equal(read().sealed,2);
 assert.equal(ui.btn('红包 1'),undefined);assert.equal(ui.btn('红包 2'),undefined);
 ui.btn('返回城西').click();assert.equal(ui.messages.at(-1).type,'box-world-close-game');
});

test('感恩红包 · 拆封先确认，拒绝数量、余额、背包、收据矛盾，核对同一笔后只更新一次',async t=>{
 const {a,grab,send,read,store}=setup(t);
 for(let i=0;i<10;i++)send(grab(i));
 const ui=counter('gratitude-packets','3','',{},a.profile());
 await ui.reply(store.getGratitudePackets(a.account,a.context));
 const old=ui.btn('拆 10 个');old.click();ui.btn('再想想').click();old.click();
 assert.equal(ui.requests.length,1);ui.btn('拆 10 个').click();
 const yes=ui.btn('确定');yes.click();yes.click();assert.equal(ui.requests.length,2);
 const body=ui.requests.at(-1).body,r=send(body);
 for(const corrupt of [v=>v.receipt.gifts[0].name='金币',v=>v.receipt.quantity--,v=>v.receipt.coins++,
  v=>v.packets.previous.id='wrong',v=>v.packets.previous=null,v=>v.profile.inventory.items.pop(),
  v=>v.profile.coins--,v=>v.packets.sealed++,v=>v.receipt.gifts.push(v.receipt.gifts[0])]){
  const reply=structuredClone(r);corrupt(reply);await ui.reply(reply);assert.equal(ui.adopted.length,0);
  ui.btn('核对收据').click();assert.deepEqual(ui.requests.at(-1).body,body);
 }
 await ui.reply(send(body));assert.equal(ui.adopted.length,1);
 assert.match(ui.byId('hint').textContent,/已核对原收据.*60 盒币/);
 assert.equal(ui.btn('拆 1 个'),undefined);assert.equal(read().sealed,0);
 ui.btn('再来一轮').click();assert.ok(ui.btn('红包 10'));
});
