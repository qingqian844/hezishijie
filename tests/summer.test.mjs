import test from 'node:test';
import assert from 'node:assert/strict';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';
import {findSwap} from '../server/kitchen-board.mjs';
import {magicCount} from '../server/magic-catalog.mjs';
import counter from './helpers/scene-counter.cjs';
import {existsSync} from 'node:fs';
import {lifeCatalog} from '../server/life-catalog.mjs';
import {fleaItemDescriptor} from '../server/flea-catalog.mjs';

const itinerary=[['coffee','meet'],['townHall','ask'],['spaceStation','find'],['termitarium','borrow'],['factory','pail']];
function season(t,options){
  const x=sceneActivity(t,options),{store,db,actors}=x,p=x.player('清凉一夏','coffee');
  const read=()=>store.getSummer(p.account,p.context);
  const act=body=>store.summerAction(p.account,body,p.context);
  const save=fn=>{
    const u=p.profile();fn(u);db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(u),p.account);
  };
  const hat=(id='space')=>save(u=>{u.outfit.hat=id;u.inventory.caps.push([id,'太空头盔',0,'Infinity']);});
  let serial=0;
  const body=(action,facet)=>({story:'rings',action,requestId:'sum-test-pass-'+(++serial),ticket:read().summer.books.rings.ticket,
    ...(facet!==undefined?{facet}:{})});
  const through=()=>{hat();for(const [scene,key] of itinerary){p.visit(scene);act(body(key));}p.visit('spaceStation');};
  const count=()=>magicCount(p.profile().inventory.items,'16044');
  const open=async key=>{
    const ui=counter('summer',p.profile().scene,'#'+key,{},p.profile());await ui.reply(read());return ui;
  };
  return {...x,p,actors,read,act,body,save,hat,open,count,through};
}

test('五彩环六站 · 真实场景、先后顺序、换服续玩、只给自己一份可使用的汤圆',async t=>{
  const x=season(t),{p,store,actors,read,body,hat,count}=x,other=x.player('乘着星光','coffee');
  p.mission('1001',0);const held=p.progress(),wallet=p.profile().coins,req=await activityApi(t,x);
  const post=(data,who=p)=>req(who,'summer/action',data);
  assert.equal((await req(null,'summer')).status,401);
  assert.equal((await req(other,'summer?story=rings')).status,400);
  const meet=body('meet');
  assert.equal((await req(p,'summer')).summer.books.rings.ticket,meet.ticket);
  assert.equal((await post(meet,other)).code,'SUMMER_ORDER');
  for(const patch of [{facet:1},{award:true},{account:other.account},{story:'constructor'},{action:'foo'},{ticket:null},{requestId:'1'}]){
    assert.equal((await post({...meet,...patch})).status,400);
  }
  assert.equal((await post(body('ask'))).code,'SUMMER_ORDER');
  const asked=await post(meet);assert.equal(asked.profile.summerStories.rings.step,1);
  assert.equal((await post(meet)).replayed,true);
  assert.equal((await post(body('ask'))).code,'SUMMER_PLACE');
  p.visit('townHall');const old=body('ask');p.visit('townHall',2);
  assert.equal((await post(old)).code,'SUMMER_ORDER');
  assert.equal((await post(body('ask'))).receipt.step,2);
  p.visit('spaceStation');assert.equal((await post(body('find'))).code,'SUMMER_HELMET');
  hat('10007');assert.equal((await post(body('find'))).receipt.step,3);
  p.visit('mall');assert.equal((await post(body('borrow'))).code,'SUMMER_PLACE');
  p.visit('termitarium');assert.equal((await post(body('borrow'))).receipt.step,4);
  p.visit('factory');assert.equal((await post(body('pail'))).receipt.step,5);
  p.visit('spaceStation');
  for(const facet of [-1,2.5,5,null,undefined,'1',true])assert.equal((await post(body('wipe',facet))).status,400);
  const first=body('wipe',4);
  assert.equal((await post(first)).receipt.marks,16);
  assert.equal((await post(body('wipe',4))).code,'SUMMER_CLEAN');
  for(const i of [0,2,3])await post(body('wipe',i));
  assert.equal(read().summer.books.rings.marks,29);assert.equal(count(),0);
  const last=body('wipe',1),revision=p.profile().revision;
  const results=await Promise.all([post(last),post(last)]);
  assert.deepEqual(results.map(v=>v.status),[200,200]);
  assert.equal(results.filter(v=>v.replayed).length,1);
  assert.equal(p.profile().revision,revision+1);assert.equal(count(),1);
  assert.equal(read().summer.books.rings.done,true);
  assert.deepEqual(results[0].receipt.reward,{id:'16044',count:1});
  assert.equal((await post(first)).code,'SUMMER_CONFLICT');
  assert.equal((await post(body('wipe',0))).code,'SUMMER_ORDER');
  assert.equal(store.getSummer(other.account,other.context).summer.books.rings.step,0);
  assert.equal(p.profile().coins,wallet);assert.deepEqual(p.progress(),held);
  const room={scene:'spaceStation',owner:'',server:1};actors.get(p.account).owner='';
  store.castMagic(p.account,{sessionId:p.context.sessionId,room,itemId:'16044',target:p.account});
  assert.equal(count(),0);
  const replay=await post(last);
  assert.equal(replay.replayed,true);assert.equal(replay.summer.dumplings,0);assert.equal(count(),0);
  assert.throws(()=>store.updateProfile(p.account,{summerStories:{rings:{step:0}}}));
});

test('五彩环 · 看手册不改存档，全满与写入中断时保留前四色，恢复后只合并真实道具',t=>{
  let draining=false;
  const {db,p,actors,save,act,body,through,read,count}=season(t,{isDeploymentDraining:()=>draining});
  const first=p.profile();read();assert.deepEqual(p.profile(),first);
  const live=actors.get(p.account);
  live.owner='elsewhere';assert.throws(read,{code:'SUMMER_ROOM'});delete live.owner;
  through();for(const i of [0,1,2,3])act(body('wipe',i));
  const last=body('wipe',4);draining=true;
  assert.throws(()=>act(last),{code:'SUMMER_PAUSE'});draining=false;
  save(u=>{u.inventory.items.push(['魔法汤圆','16044',3,1000000]);});
  assert.throws(()=>act(last),{code:'SUMMER_FULL'});
  assert.equal(read().summer.books.rings.marks,15);
  save(u=>{u.inventory.items.at(-1)[3]=2;});
  db.exec("CREATE TRIGGER no_receipt BEFORE INSERT ON summer_receipts BEGIN SELECT RAISE(ABORT,'storage full');END");
  assert.throws(()=>act(last),/storage full/);assert.equal(count(),2);
  assert.equal(read().summer.books.rings.marks,15);
  db.exec('DROP TRIGGER no_receipt');act(last);
  assert.equal(count(),3);assert.equal(p.profile().inventory.items.filter(r=>r[1]==='16044').length,1);
});

test('五彩环 · 只点提示不会代清洁，错过回复找回收据，已擦的颜色不能重交',async t=>{
  const {through,act,body,open,read,count}=season(t);
  const intro=await open('book');intro.btn('找菠菜').click();
  assert.deepEqual([intro.messages[0].rule,intro.messages[0].destination],['summer','spinach']);
  assert.equal(intro.requests.length,1);
  through();for(const facet of [0,2,3,4])act(body('wipe',facet));
  const ui=await open('rings');assert.ok(ui.btn('蓝环已擦亮').disabled);
  const last=ui.btn('擦亮绿环');last.click();last.click();assert.equal(ui.requests.length,2);
  const data=ui.requests.at(-1).body;
  act(data);assert.equal(count(),1);ui.pending.shift().reject(new Error('offline'));
  await new Promise(done=>setImmediate(done));ui.btn('核对收据').click();
  assert.equal(ui.requests.at(-1).body.requestId,data.requestId);
  await ui.reply(act(data));assert.equal(ui.adopted.length,1);assert.equal(ui.btn('擦亮绿环'),undefined);
  assert.match(ui.byId('hint').textContent,/魔法汤圆 × 1/);
  ui.btn('去背包找汤圆').click();assert.equal(ui.messages.at(-1).destination,'gift');
  assert.equal(count(),1);assert.equal(read().summer.books.rings.done,true);
});

test('五彩环 · 脱离现场或返回的标记、奖励与存档不符时不认领成功',async t=>{
  const {open,read,through,act,body}=season(t);
  const a=await open('spinach'),button=a.btn('和菠菜出发');
  a.owner.server=2;button.click();assert.equal(a.requests.length,1);
  through();for(const i of [4,3,2,1])act(body('wipe',i));
  const b=await open('rings');b.btn('擦亮蓝环').click();
  const data=act(b.requests.at(-1).body);data.receipt.reward.count=20;
  await b.reply(data);assert.equal(b.adopted.length,0);assert.ok(b.btn('刷新'));
  assert.equal(read().summer.dumplings,1);
});

function summerCase(t,story){
  const x=season(t);
  let serial=0;
  const move=(action,answer)=>({story,action,requestId:'story-case-'+(++serial),ticket:x.read().summer.books[story].ticket,
    ...(answer===undefined?{}:{answer})});
  const open=async key=>{
    const ui=counter('casebook',x.p.profile().scene,'#'+story+'-'+key,{},x.p.profile());
    await ui.reply(x.read());return ui;
  };
  return {...x,open,move};
}

test('木板案 · 两个故事分开，线索只能在现场按顺序采集，答错、旧回执和重复解谜均不发奖',t=>{
  const {move,p,act,body,read,count}=summerCase(t,'plank');
  act(body('meet'));
  const coins=p.profile().coins;
  assert.throws(()=>act(move('bite')),e=>e.code==='SUMMER_PLACE');
  p.visit('1');
  assert.throws(()=>act(move('rescue','carrot')),e=>e.code==='SUMMER_ORDER');
  assert.throws(()=>act(move('bite','rabbit')),e=>e.code==='SUMMER_FIELDS');
  const first=move('bite');act(first);assert.equal(act(first).replayed,true);
  assert.throws(()=>act(move('consult')),e=>e.code==='SUMMER_PLACE');
  p.visit('book');act(move('consult'));p.visit('1');
  assert.throws(()=>act(first),e=>e.code==='SUMMER_CONFLICT');
  for(const answer of [null,undefined,42,'','壹',{},['tuft']]){
    assert.throws(()=>act(move('inspect',answer)),e=>e.code==='SUMMER_FIELDS');
  }
  assert.throws(()=>act(move('inspect','sawdust')),e=>e.code==='SUMMER_ANSWER');
  const proof=move('inspect','tuft');act(proof);
  assert.throws(()=>act({...proof,answer:'nail'}),e=>e.code==='SUMMER_CONFLICT');
  p.visit('treeHouse');act(move('reveal','rabbit'));p.visit('1');
  const last=move('rescue','carrot');act(last);assert.equal(act(last).replayed,true);
  const {plank,rings}=read().summer.books;
  assert.equal(plank.done,true);assert.equal(plank.step,5);assert.equal(rings.step,1);
  assert.throws(()=>act(move('rescue','carrot')),e=>e.code==='SUMMER_ORDER');
  assert.equal(p.profile().coins,coins);assert.equal(count(),0);
});

test('木板案 · 任务书只带路，水晶球显影后才可猜，错误线索不提交，答对需服务端确认',async t=>{
  const {move,p,act,open}=summerCase(t,'plank');
  p.visit('1');
  const book=await open('book');book.btn('查看车站木板').click();
  assert.equal(book.requests.length,1);assert.equal(book.messages[0].rule,'plank');
  act(move('bite'));p.visit('book');act(move('consult'));p.visit('1');
  const ui=await open('board');ui.btn('几片木屑').click();
  assert.equal(ui.requests.length,1);assert.match(ui.byId('hint').textContent,/锯木板/);
  ui.btn('一撮白绒毛').click();await ui.reply(act(ui.requests.at(-1).body));
  assert.ok(ui.btn('去树屋找 Panda神'));
  p.visit('treeHouse');const orb=await open('panda');assert.equal(orb.btn('兔子怪'),undefined);
  orb.btn('转动水晶球').click();orb.btn('小狗怪').click();assert.equal(orb.requests.length,1);
  const rabbit=orb.btn('兔子怪');rabbit.click();rabbit.click();assert.equal(orb.requests.length,2);
  const reply=act(orb.requests.at(-1).body);reply.receipt.answer='mouse';await orb.reply(reply);
  assert.equal(orb.adopted.length,0);assert.ok(orb.btn('刷新'));
  p.visit('1');const ending=await open('board');ending.btn('胡萝卜').click();
  await ending.reply(act(ending.requests.at(-1).body));assert.match(ending.byId('hint').textContent,/已修好/);
  assert.equal((await open('board')).btn('胡萝卜'),undefined);
});

test('防蚊小妙招 · 提示领取头盔、送图和选择零件；不改变其他活动和背包',async t=>{
  const {p,read,open,move,act,hat,save}=summerCase(t,'buzz');
  const coins=p.profile().coins;
  p.visit('2');
  let ui=await open('snack');ui.btn('收下奶泡泡的纸条').click();await ui.reply(act(ui.requests.at(-1).body));
  ui.btn('准备太空头盔').click();assert.equal(ui.messages[0].destination,'eight');
  p.visit('peanutplanet');
  assert.throws(()=>act(move('device','net')),e=>e.code==='SUMMER_HELMET');
  hat('10007');
  const caps=p.profile().inventory.caps;
  save(u=>{u.inventory.caps=caps.filter(row=>row[0]!=='10007');});
  assert.throws(()=>act(move('device','net')),e=>e.code==='SUMMER_HELMET');
  save(u=>{u.inventory.caps=caps;});
  ui=await open('eight');ui.btn('玻璃板').click();assert.equal(ui.requests.length,1);
  assert.throws(()=>act(move('device','glass')),e=>e.code==='SUMMER_ANSWER');
  ui.btn('细网纱').click();await ui.reply(act(ui.requests.at(-1).body));
  assert.ok(ui.btn('去牧场找小妞'));assert.throws(()=>act(move('deliver','bell')),e=>e.code==='SUMMER_PLACE');
  p.visit('ranch');const inv=p.profile().inventory;ui=await open('calf');ui.btn('门帘下摆').click();
  const last=ui.requests.at(-1).body;
  await ui.reply(act(last));assert.equal(act(last).replayed,true);
  assert.match(ui.byId('hint').textContent,/小发明/);
  assert.deepEqual(p.profile().inventory,inv);assert.equal(p.profile().coins,coins);
  const {plank,buzz,rings}=read().summer.books;
  assert.deepEqual([plank.step,buzz.step,buzz.done,rings.step],[0,3,true,0]);
});

test('五彩环纪念套装 · 直接找地瓜，整套入仓一次，不影响剧情、货币或其他账号',async t=>{
  const x=summerCase(t,'gala'),{p,store,save,act,read,move,db}=x;
  const {souvenirs,rules,furniture}=lifeCatalog(),ids=souvenirs.map(s=>s.id);
  const peer=x.player('喵喵小豆','square'),req=await activityApi(t,x);
  const before=p.profile(),stock=()=>p.profile().inventory.furniture;
  assert.deepEqual(ids,['30020001','30020002','30020003']);
  assert.throws(()=>act(move('unpack')),{code:'SUMMER_PLACE'});
  p.visit('square');const cmd=move('unpack');
  assert.equal((await req(peer,'summer/action',cmd)).status,409);
  assert.throws(()=>act({...cmd,furniture:ids}),{code:'SUMMER_FIELDS'});
  save(u=>{u.inventory.furniture=Array.from({length:rules.maxFurniture-2},()=>['14254','普通家具',0,'Infinity']);});
  assert.throws(()=>act(cmd),{code:'SUMMER_STOCK'});assert.equal(stock().length,rules.maxFurniture-2);
  save(u=>{u.inventory.furniture=[];});
  db.exec("CREATE TRIGGER wait_gala BEFORE INSERT ON summer_receipts BEGIN SELECT RAISE(ABORT,'later'); END;");
  assert.throws(()=>act(cmd),/later/);db.exec('DROP TRIGGER wait_gala');
  assert.deepEqual(stock(),[]);assert.equal(read().summer.books.gala.ticket,cmd.ticket);
  const ui=counter('gala','square','',{},p.profile());await ui.reply(read());
  const accept=ui.btn('免费领取一套');accept.click();accept.click();assert.equal(ui.requests.length,2);
  const payload=ui.requests.at(-1).body,post=()=>req(p,'summer/action',payload);
  const a=await post();assert.deepEqual(a.receipt.reward.furniture,ids);
  assert.equal((await post()).replayed,true);
  await ui.reply(a);assert.equal(ui.adopted.length,1);assert.ok(!ui.btn('免费领取一套'));
  ui.btn('回小家摆放').click();
  assert.equal(ui.messages.at(-1).destination,'home');assert.equal(ui.messages.at(-1).target.account,p.account);
  assert.throws(()=>act(cmd),{code:'SUMMER_ORDER'});
  assert.equal(read().summer.books.rings.step,0);
  assert.equal(peer.profile().inventory.furniture.length,0);assert.equal(p.profile().coins,before.coins);
  assert.deepEqual(stock(),souvenirs.map(s=>[s.id,s.name,0,'Infinity']));
  p.visit('square',2);assert.throws(()=>act(move('unpack')),{code:'SUMMER_ORDER'});
  p.visit('square');store.respondFriend(peer.account,store.requestFriend(p.account,peer.account).request.id,'accept');
  const room='mushroom1',home=body=>store.homeAction(p.account,body);
  store.savePosition(p.account,{server:1,scene:room,visitOwner:p.account});
  for(const {id:itemId,name,image} of souvenirs){
    assert.ok(existsSync('public'+image));assert.equal(furniture.some(item=>item.id===itemId),false);
    assert.equal(fleaItemDescriptor('furniture',[itemId,name,0,'Infinity']),null);
    assert.throws(()=>home({action:'buy',itemId}),{code:'FURNITURE_NOT_FOUND'});
    assert.throws(()=>home({action:'sellFurniture',room,itemId}),{code:'FURNITURE_NOT_FOUND'});
    assert.throws(()=>store.giftHome(p.account,{recipient:peer.account,itemId,quantity:1}),{code:'FURNITURE_NOT_FOUND'});
    const place={action:'place',room,itemId,x:400,y:415},r=home(place),placementId=r.placement.id;
    assert.throws(()=>home(place),{code:'FURNITURE_UNAVAILABLE'});
    home({action:'move',placementId,x:435,y:420,rotation:180});
    const guest=store.getHome(peer.account,p.account).home;
    assert.equal(guest.placements.at(-1).itemId,itemId);assert.equal(guest.placements.at(-1).rotation,180);
    assert.ok(!guest.inventory.some(i=>i.itemId===itemId));
    assert.equal(home({action:'store',placementId}).home.inventory.find(v=>v.itemId===itemId).available,1);
  }
});
test('五彩环单件已存在不重复送 · 面板不接纳错误回执',async t=>{
  const x=summerCase(t,'gala'),{p,save,act,read}=x;
  p.visit('square');save(u=>u.inventory.furniture.push(['30020002','五彩环软凳',0,'Infinity']));
  const ui=counter('gala','square','',{},p.profile());await ui.reply(read());ui.btn('免费领取一套').click();
  const a=act(ui.requests.at(-1).body);
  assert.deepEqual(a.receipt.reward.furniture,['30020001','30020003']);
  assert.equal(p.profile().inventory.furniture.length,3);
  a.receipt.reward.furniture=['14317'];await ui.reply(a);
  assert.equal(ui.adopted.length,0);assert.ok(ui.btn('刷新'));
});

test('端午 · 小庄和湿地可任选顺序，重复、异场、断线、改站、答错不推进，公民任务照旧',async t=>{
  const x=summerCase(t,'duanwu'),{p,act,read,actors,move}=x,call=await activityApi(t,x);
  const other=x.player('竹影','nongshe');
  const post=(body,user=p)=>call(user,'summer/action',body);
  p.mission('1001',0);const progress=p.progress(),inventory=p.profile().inventory;
  assert.throws(()=>act(move('basket')),{code:'SUMMER_PLACE'});
  p.visit('nongshe');
  const first=move('basket');
  assert.equal((await post(first,other)).status,409);assert.equal((await post({...first,marks:3})).status,400);
  const actor=actors.get(p.account);actors.delete(p.account);
  assert.equal((await post(first)).code,'SUMMER_ROOM');actors.set(p.account,{...actor,server:2});
  assert.equal((await post(first)).code,'SUMMER_ROOM');actors.set(p.account,actor);
  const both=await Promise.all([post(first),post(first)]);
  assert.equal(both.filter(r=>r.replayed===false).length,1);assert.equal(both.filter(r=>r.replayed===true).length,1);
  const notHere=move('pick','mugwort');
  assert.throws(()=>act(notHere),{code:'SUMMER_PLACE'});p.visit('5');
  assert.throws(()=>act(notHere),{code:'SUMMER_ORDER'});assert.throws(()=>act(move('pick','calamus')),{code:'SUMMER_ANSWER'});
  const pick=move('pick','mugwort');assert.equal(act(pick).receipt.marks,1);assert.equal(act(pick).replayed,true);
  assert.throws(()=>act(move('pick','mugwort')),{code:'SUMMER_PICKED'});
  p.visit('nongshe');assert.throws(()=>act(move('hang')),{code:'SUMMER_ORDER'});p.visit('7');
  assert.equal(act(move('pick','calamus')).receipt.step,2);p.visit('nongshe');act(move('hang'));
  assert.throws(()=>act(move('rice','rice')),{code:'SUMMER_ORDER'});p.visit('book');
  assert.throws(()=>act(move('tale','libai')),{code:'SUMMER_ANSWER'});
  act(move('tale','quyuan'));p.visit('nongshe');act(move('cone','leaf'));act(move('rice','rice'));
  const end=move('knot','cord');
  x.db.exec("CREATE TRIGGER fail_date BEFORE INSERT ON summer_receipts BEGIN SELECT RAISE(ABORT,'date fail'); END");
  assert.throws(()=>act(end),/date fail/);assert.equal(read().summer.books.duanwu.dates,0);
  assert.equal(read().summer.books.duanwu.step,6);x.db.exec('DROP TRIGGER fail_date');
  const atEnd=await Promise.all([post(end),post(end)]);
  assert.deepEqual(atEnd.map(a=>a.status),[200,200]);
  assert.equal(atEnd.filter(a=>a.replayed).length,1);assert.deepEqual(atEnd[0].receipt.reward,{id:'duanwuDate',count:1});
  assert.throws(()=>act(move('knot','cord')),{code:'SUMMER_ORDER'});
  assert.equal(read().summer.books.duanwu.dates,1);
  assert.equal(read().summer.books.frog.step,0);assert.deepEqual(p.progress(),progress);assert.deepEqual(p.profile().inventory,inventory);
  assert.equal(other.profile().summerStories?.duanwu,undefined);
});

test('端午手记 · 湿地优先，点错可重选，重开接着包。蜜枣回执不符时不采纳',async t=>{
  const {p,read,act}=summerCase(t,'duanwu');
  async function open(room,key){
    p.visit(room);const ui=counter('duanwu',room,'#'+key,{},p.profile());await ui.reply(read());return ui;
  }
  async function choose(label){
    const control=ui.btn(label);assert.ok(control,label);
    const n=ui.requests.length;control.click();control.click();assert.equal(ui.requests.length,n+1);
    await ui.reply(act(ui.requests.at(-1).body));
  }
  let ui=await open('nongshe','granny');await choose('接过竹篮');ui.btn('去干巴巴湿地').click();
  assert.equal(ui.messages[0].destination,'calamus');
  ui=await open('7','calamus');await choose('采一束菖蒲');
  assert.equal(read().summer.books.duanwu.marks,2);assert.equal(ui.btn('去干巴巴湿地'),undefined);
  ui=await open('5','mugwort');await choose('采一束艾草');
  assert.equal(read().summer.books.duanwu.marks,3);
  ui=await open('nongshe','granny');await choose('挂上艾草和菖蒲');
  ui=await open('book','bird');ui.btn('杜甫').click();assert.equal(ui.requests.length,1);await choose('屈原');
  ui=await open('nongshe','granny');ui.btn('糯米').click();assert.equal(ui.requests.length,1);await choose('粽叶');
  ui=await open('nongshe','granny');await choose('糯米');
  ui=await open('nongshe','granny');ui.btn('棉绳').click();
  const body=ui.requests.at(-1).body,paid=act(body);
  await ui.reply({...paid,receipt:{...paid.receipt,reward:{id:'duanwuDate',count:2}}});
  assert.equal(ui.adopted.length,0);assert.ok(ui.btn('核对收据'));ui.btn('核对收据').click();
  const same=ui.requests.at(-1).body;assert.equal(same.requestId,body.requestId);
  await ui.reply(act(same));assert.equal(ui.adopted.length,1);assert.match(ui.byId('hint').textContent,/蜜枣/);
});

test('蜃景 · 六处线索必须按序到场，旧编号 12 可用，缺石、错题、重复交换均不多扣',async t=>{
 const x=summerCase(t,'mirage'),{p,read,move,save,actors}=x;
 p.mission('1001',0);
 const initial=p.profile(),active=p.progress(),api=await activityApi(t,x);
 const post=body=>api(p,'summer/action',body);
 assert.equal((await post(move('listen'))).code,'SUMMER_PLACE');
 p.visit('9');const first=move('listen');
 for(const bad of [{equipment:true},{cost:0},{scene:'9'},{answer:'yes'}])
   assert.equal((await post({...first,...bad})).code,'SUMMER_FIELDS');
 assert.equal((await post(move('prepare'))).code,'SUMMER_ORDER');
 assert.equal((await post(first)).summer.books.mirage.step,1);
 assert.equal((await post(first)).replayed,true);
 assert.equal((await post(move('prepare'))).code,'SUMMER_PLACE');
 p.visit('mall');assert.equal((await post(move('prepare'))).summer.books.mirage.step,2);
 save(q=>q.inventory.gems.push(['12036','琥珀']));
 const bill=move('exchange','crystal');
 assert.equal((await post(move('exchange'))).code,'SUMMER_FIELDS');
 assert.equal((await post(move('exchange','amber'))).code,'SUMMER_ANSWER');
 assert.equal((await post(bill)).code,'SUMMER_CRYSTAL');
 assert.deepEqual(p.profile().inventory.gems,[['12036','琥珀']]);
 save(q=>q.inventory.gems.push([12,'炫彩石'],['12027','炫彩石']));
 assert.equal(read().summer.books.mirage.rainbowStones,2);
 const actor=actors.get(p.account);actors.delete(p.account);
 assert.equal((await post(bill)).code,'SUMMER_ROOM');actors.set(p.account,actor);
 p.visit('mall',2);assert.equal((await post(bill)).code,'SUMMER_ORDER');p.visit('mall');
 const pair=await Promise.all([post(bill),post(bill)]);
 assert.equal(pair.filter(r=>r.replayed).length,1);
 for(const {receipt,summer} of pair){
  assert.equal(receipt.equipment,true);assert.deepEqual(receipt.cost,{id:'12027',count:1});
  assert.equal(summer.books.mirage.equipped,true);assert.equal(summer.books.mirage.rainbowStones,1);
 }
 assert.deepEqual(p.profile().inventory.gems,[['12036','琥珀'],['12027','炫彩石']]);
 assert.equal((await post({...bill,answer:'wrong'})).code,'SUMMER_CONFLICT');
 assert.equal((await post(move('exchange','crystal'))).code,'SUMMER_ORDER');
 for(const scene of ['dinosaur','forest','beach']){
  p.visit(scene);assert.equal((await post(move('observe'))).code,'SUMMER_PLACE');
 }
 p.visit('mouth');assert.equal((await post(move('observe'))).summer.books.mirage.step,4);
 p.visit('book');assert.equal((await post(move('explain'))).summer.books.mirage.step,5);
 p.visit('9');assert.equal((await post(move('report','fog'))).code,'SUMMER_ANSWER');
 const last=move('report','mirage'),result=await post(last);
 assert.equal(result.summer.books.mirage.done,true);assert.equal(result.receipt.reward,undefined);
 assert.equal((await post(last)).replayed,true);
 assert.equal((await post(move('report','mirage'))).code,'SUMMER_ORDER');
 assert.equal(p.profile().coins,initial.coins);assert.deepEqual(p.profile().inventory.items,initial.inventory.items);
 assert.deepEqual(p.progress(),active);assert.equal(read().summer.books.rings.step,0);
});

test('蜃景 · 交换时收据落库失败要退还炫彩石，修复后能用原单完成',t=>{
 const {p,move,act,read,db,save}=summerCase(t,'mirage');
 p.visit('9');act(move('listen'));p.visit('mall');act(move('prepare'));
 save(q=>q.inventory.gems.push(['12027','炫彩石']));
 const order=move('exchange','crystal'),before=p.profile();
 db.exec("CREATE TRIGGER mirage_stop BEFORE INSERT ON summer_receipts BEGIN SELECT RAISE(ABORT,'mirage failure'); END");
 assert.throws(()=>act(order),/mirage failure/);assert.deepEqual(p.profile(),before);
 assert.equal(read().summer.books.mirage.equipped,false);
 db.exec('DROP TRIGGER mirage_stop');
 assert.equal(act(order).replayed,false);assert.equal(act(order).replayed,true);
 assert.equal(read().summer.books.mirage.rainbowStones,0);
});

test('蜃景手记 · 导航只报目的地，扣石先确认，收据不符核对原单，错画面不能交装备',async t=>{
 const {p,read,act,move,save}=summerCase(t,'mirage');
 const open=async entry=>{
  const ui=counter('mirage',p.profile().scene,'#'+entry,{},p.profile());await ui.reply(read());return ui;
 };
 const book=await open('book');book.btn('去找菠菜').click();
 assert.equal(book.messages[0].destination,'cave');assert.equal(book.messages[0].rule,'mirage');
 assert.equal(book.messages[0].target.scene,'coffee');assert.equal(book.requests.length,1);
 p.visit('9');const cave=await open('cave');cave.btn('听长老讲故事').click();
 await cave.reply(act(cave.requests.at(-1).body));cave.btn('找淘店长').click();
 assert.equal(cave.messages[0].destination,'tao');
 p.visit('mall');act(move('prepare'));
 const absent=await open('tao');assert.equal(absent.btn('用 1 颗炫彩石交换'),undefined);
 absent.btn('去梦乡找矿石').click();assert.equal(absent.messages[0].destination,'mine');
 save(q=>q.inventory.gems.push(['12027','炫彩石']));
 const guide=await open('book');assert.equal(guide.btn('用 1 颗炫彩石交换'),undefined);
 const sale=await open('tao');
 sale.btn('用 1 颗炫彩石交换').click();sale.btn('再想想').click();
 assert.equal(sale.requests.length,1);assert.equal(p.profile().inventory.gems.length,1);
 sale.btn('用 1 颗炫彩石交换').click();const yes=sale.btn('确定');yes.click();yes.click();
 assert.equal(sale.requests.length,2);
 const request=sale.requests.at(-1).body,answer=act(request);
 assert.equal(request.answer,'crystal');
 for(const type of ['item','count','equipped','remaining','replay']){
   const bad=structuredClone(answer);
   if(type==='item')bad.receipt.cost.id='12036';
   if(type==='count')bad.receipt.cost.count=2;
   if(type==='equipped')bad.summer.books.mirage.equipped=false;
   if(type==='remaining')bad.summer.books.mirage.rainbowStones=1;
   if(type==='replay')bad.receipt.after=request.ticket;
   await sale.reply(bad);assert.equal(sale.adopted.length,0);
   sale.btn('核对收据').click();assert.deepEqual(sale.requests.at(-1).body,request);
 }
 await sale.reply(act(request));assert.match(sale.byId('hint').textContent,/未重复扣除/);
 sale.btn('去城东码头').click();assert.equal(sale.messages[0].destination,'island');
 assert.equal(p.profile().inventory.gems.length,0);
 p.visit('forest');assert.equal((await open('lens')).btn('转动镜圈调焦'),undefined);
 p.visit('mouth');const lens=await open('lens');
 assert.equal(lens.btn('记下看到的景象'),undefined);lens.btn('转动镜圈调焦').click();
 assert.equal(lens.requests.length,1);lens.btn('记下看到的景象').click();
 await lens.reply(act(lens.requests.at(-1).body));lens.btn('去找啾啾').click();
 assert.equal(lens.messages[0].destination,'bird');
 p.visit('book');act(move('explain'));p.visit('9');
 const end=await open('cave');end.btn('涨潮').click();end.btn('海雾').click();
 assert.equal(end.requests.length,1);end.btn('海市蜃楼').click();await end.reply(act(end.requests.at(-1).body));
 assert.match(end.byId('hint').textContent,/探险结束/);assert.equal(end.btn('海市蜃楼'),undefined);
 end.btn('返回场景').click();assert.equal(end.messages[0].type,'box-world-close-game');
});

function captainCase(t){
  const base=summerCase(t,'captain');
  const {store,player,p,actors,now,read,move,act,save}=base;
  const book=()=>read().summer.books.captain;
  const kitchen=()=>store.getKitchen(p.account,p.context).kitchen;
  const hat=(id='10033')=>save(u=>{u.inventory.caps.push([id,'鲨鱼帽',0,'Infinity']);u.outfit.hat=id;});
  const start=()=>{
    p.visit('nongshe');act(move('visit'));hat();p.visit('ballRoom');act(move('ask'));
    p.visit('ranch');act(move('request'));
  };
  const weed=(name,amount=6)=>{
    const host=player(name,'home'),owner=host.account,a=p.account,server=1,scene='home';
    store.respondFriend(owner,store.requestFriend(a,owner).request.id,'accept');
    store.savePosition(a,{server,scene,visitOwner:owner});
    actors.set(a,{server,scene,owner,sessionId:p.context.sessionId});
    const yard=store.getYard(a,owner).yard,day=Math.floor((now()+8*3600000)/86400000);
    for(const [cell,kind] of yard.weeds.cells.entries())if(kind!==3&&amount-->0)
      store.yardAction(a,{owner,day,action:'weed',cell},p.context);
    return host;
  };
  return {...base,book,kitchen,hat,start,weed};
}

test('米诺队长 · 两家实锄十二棵，同柜换九棵，跨站交还两件剧情物品，不碰公民进度或奥运分',async t=>{
  const all=captainCase(t),{p,start,weed,book,move,store,kitchen,tick}=all;
  const request=await activityApi(t,all),post=b=>request(p,'summer/action',b);
  assert.equal(store.captainHerbs,undefined);
  p.mission('1001',0);const citizen=p.progress(),wallet=p.profile().coins;
  start();
  assert.equal((await post(move('trade','herbs'))).code,'CAPTAIN_HERBS');
  const one=weed('草叶上的朋友');
  assert.equal((await post(move('trade','herbs'))).code,'SUMMER_PLACE');
  assert.deepEqual(book().herbs.map(h=>h.n),[2,2,2]);
  assert.equal(store.getSummer(one.account,one.context).summer.books.captain.step,0);
  p.visit('ranch');const stale=move('trade','herbs');
  weed('花朵旁的朋友');p.visit('ranch');
  assert.equal((await post(stale)).code,'SUMMER_ORDER');
  assert.deepEqual(book().herbs.map(h=>h.n),[4,4,4]);
  assert.equal((await post(move('trade','skip'))).code,'SUMMER_ANSWER');
  assert.equal((await post(move('trade'))).status,400);
  assert.equal((await post({...move('trade','herbs'),count:1})).status,400);
  const order=move('trade','herbs');
  const results=await Promise.all([post(order),post(order)]);
  assert.deepEqual(results.map(r=>r.status),[200,200]);
  assert.equal(results.filter(r=>r.replayed).length,1);
  assert.deepEqual(results[0].receipt.exchange,[12064,12065,12066].map(id=>({id:String(id),count:3,left:1})));
  assert.equal(book().milk,true);assert.equal(book().pearl,false);
  assert.equal((await post(move('trade','herbs'))).code,'SUMMER_ORDER');
  p.visit('nongshe');
  assert.deepEqual(kitchen().ingredients.slice(5).map(h=>h.n),[1,1,1]);
  assert.equal(kitchen().revision,13);
  const cook={action:'cook',id:'12069',expectedRevision:12,scene:'nongshe',server:1,requestId:'kitchen-orders-12'};
  assert.throws(()=>store.kitchenAction(p.account,cook,p.context),{code:'KITCHEN_CHANGED'});
  tick(86400000);
  assert.equal((await post(move('return'))).code,'SUMMER_ORDER');
  p.visit('inn',2);assert.equal((await post(move('collect'))).status,200);
  assert.equal(book().milk,true);assert.equal(book().pearl,true);
  p.visit('nongshe',2);
  const last=move('return'),result=await post(last);
  assert.equal(result.summer.books.captain.done,true);
  assert.equal(book().milk,false);assert.equal(book().pearl,false);
  assert.equal(result.receipt.reward,undefined);assert.equal((await post(last)).replayed,true);
  assert.equal(p.profile().coins,wallet);assert.deepEqual(p.progress(),citizen);
  assert.deepEqual(kitchen().ingredients.slice(5).map(h=>h.n),[1,1,1]);
  assert.equal((await post(move('visit'))).code,'SUMMER_ORDER');
});

test('米诺队长 · 同站在场戴鲨鱼帽，旧步骤、异地和跨站票均无效',t=>{
  const {p,actors,move,act,hat,book}=captainCase(t);
  assert.throws(()=>act(move('visit')),{code:'SUMMER_PLACE'});
  p.visit('nongshe');act(move('visit'));
  p.visit('ballRoom');const step=move('ask');
  assert.throws(()=>act(step),{code:'SUMMER_SHARK'});
  hat('shark');p.visit('ballRoom',2);
  assert.throws(()=>act(step),{code:'SUMMER_ORDER'});
  const second=move('ask');
  actors.get(p.account).sessionId='another';
  assert.throws(()=>act(second),{code:'SUMMER_ROOM'});
  p.visit('ballRoom',2);act(second);assert.equal(book().step,2);
});

test('米诺队长 · 差一棵和收据写入失败都保留食材柜，其他存货不受影响',t=>{
  const {p,start,weed,move,act,db,book,kitchen}=captainCase(t);
  start();weed('田园之一');weed('田园之二',2);p.visit('ranch');
  const before=book();assert.ok(before.herbs.some(h=>h.n===2));
  assert.throws(()=>act(move('trade','herbs')),{code:'CAPTAIN_HERBS'});
  assert.deepEqual(before,book());weed('田园之三');
  p.visit('nongshe');const stock=kitchen();p.visit('ranch');
  const order=move('trade','herbs');
  db.exec("CREATE TRIGGER captain_stop BEFORE INSERT ON summer_receipts BEGIN SELECT RAISE(ABORT,'lost receipt');END");
  assert.throws(()=>act(order),/lost receipt/);
  assert.equal(book().step,3);p.visit('nongshe');assert.deepEqual(kitchen(),stock);
  db.exec('DROP TRIGGER captain_stop');p.visit('ranch');act(order);p.visit('nongshe');
  assert.deepEqual(kitchen().ingredients.slice(5).map(h=>h.n),stock.ingredients.slice(5).map(h=>h.n-3));
  assert.deepEqual(kitchen().ingredients.slice(0,5),stock.ingredients.slice(0,5));
});

test('队长手记 · 先到好友小家，九棵草交换需确认并检查三行回执，网络重试使用原单',async t=>{
  const {p,start,read,act,weed}=captainCase(t);
  const panel=async key=>{
    const ui=counter('captain',p.profile().scene,'#'+key,{},p.profile());await ui.reply(read());return ui;
  };
  const startBook=await panel('book');startBook.btn('去农舍找米诺').click();
  assert.equal(startBook.messages[0].rule,'captain');assert.equal(startBook.messages[0].target.scene,'coffee');
  start();const empty=await panel('xiaoniu');
  assert.equal(empty.btn('用九棵草换牛奶'),undefined);empty.btn('打开好友名单').click();
  assert.equal(empty.messages[0].destination,'friends');assert.equal(empty.requests.length,1);
  weed('小花之家');weed('田野之家');p.visit('ranch');
  const book=await panel('book');assert.equal(book.btn('用九棵草换牛奶'),undefined);
  const swap=await panel('xiaoniu');
  swap.btn('用九棵草换牛奶').click();swap.btn('再想想').click();assert.equal(swap.requests.length,1);
  swap.btn('用九棵草换牛奶').click();const yes=swap.btn('确定');yes.click();yes.click();assert.equal(swap.requests.length,2);
  const body=swap.requests.at(-1).body,response=act(body);
  for(const alter of [r=>r.receipt.exchange[2].id='12064',r=>r.receipt.exchange.pop(),r=>r.receipt.exchange[0].count=4,
      r=>r.receipt.exchange[1].left=-1,r=>r.summer.books.captain.milk=false,r=>r.receipt.ticket='another']){
    const bad=structuredClone(response);alter(bad);
    await swap.reply(bad);assert.equal(swap.adopted.length,0);swap.btn('核对收据').click();
    assert.deepEqual(swap.requests.at(-1).body,body);
  }
  await swap.reply(act(body));assert.equal(swap.adopted.length,1);assert.match(swap.byId('hint').textContent,/没有重复扣除/);
  swap.btn('找小马枪枪').click();assert.equal(swap.messages[0].destination,'xiaoma');
});

test('古怪的米诺 · 实时五地调查，犯错、抢答、换站及过期单据不会跳过相遇',t=>{
  const {p,store,db,actors,read,act,move,hat,player}=summerCase(t,'strange');
  const observer=player('镜边伙伴','1'),other=()=>store.getSummer(observer.account,observer.context).summer.books.strange;
  const progress=()=>read().summer.books.strange;
  const rows=()=>db.prepare('SELECT count(*) n FROM summer_receipts WHERE account=?').get(p.account).n;
  const coins=p.profile().coins,items=p.profile().inventory.items;
  assert.throws(()=>act(move('wish','peanut')),{code:'SUMMER_PLACE'});
  p.visit('tribe');assert.throws(()=>act(move('wish')),{code:'SUMMER_FIELDS'});
  assert.throws(()=>act(move('wish','station')),{code:'SUMMER_ANSWER'});
  assert.equal(progress().step,0);assert.equal(rows(),0);
  const wish=move('wish','peanut'),before=act(wish);
  assert.equal(act(wish).replayed,true);assert.equal(before.summer.books.strange.step,1);
  assert.equal(other().step,0);
  p.visit('coffee');assert.throws(()=>act(move('greet')),{code:'SUMMER_ORDER'});
  const old=move('consult');p.visit('coffee',2);assert.throws(()=>act(old),{code:'SUMMER_ORDER'});
  act(move('consult'));assert.throws(()=>act(wish),{code:'SUMMER_CONFLICT'});
  p.visit('10');assert.throws(()=>act(move('greet')),{code:'SUMMER_HELMET'});
  hat();act(move('greet'));p.visit('peanutplanet');
  const call=move('call');actors.get(p.account).sessionId='different';
  assert.throws(()=>act(call),{code:'SUMMER_ROOM'});
  p.visit('peanutplanet');act(move('call'));
  p.visit('1');assert.throws(()=>act(move('compare','wave')),{code:'SUMMER_ANSWER'});
  assert.equal(progress().step,4);
  const last=move('compare','silent'),end=act(last);
  assert.equal(end.receipt.reward,undefined);assert.equal(end.summer.books.strange.done,true);
  assert.equal(act(last).replayed,true);assert.equal(rows(),5);
  assert.throws(()=>act(move('compare','silent')),{code:'SUMMER_ORDER'});
  assert.deepEqual(p.profile().inventory.items,items);assert.equal(p.profile().coins,coins);
  assert.equal(read().summer.books.rings.step,0);
});

test('古怪的米诺 · 书签只指路，现场核对愿望回执，失联重发沿用原单，回看记录不写进度',async t=>{
  const {p,read,act,move,hat}=summerCase(t,'strange');
  const panel=async(hash='#clue')=>{
    const ui=counter('looking-glass',p.profile().scene,hash,{},p.profile());await ui.reply(read());return ui;
  };
  const start=await panel('#book');start.btn('出发去恐龙岛').click();
  assert.equal(start.messages[0].destination,'tribe');assert.equal(start.messages[0].target.scene,'coffee');
  assert.equal(start.messages[0].rule,'strange');assert.equal(start.requests.length,1);
  p.visit('tribe');
  assert.equal((await panel('#book')).btn('花生星球'),undefined);
  const wish=await panel(),pick=wish.btn('花生星球');pick.click();pick.click();
  assert.equal(wish.requests.length,2);
  const body=wish.requests.at(-1).body,res=act(body);
  for(const alter of [x=>x.receipt.answer='wave',x=>x.receipt.after=body.ticket,x=>x.receipt.step++,
    x=>x.receipt.reward={id:'14357'},x=>x.summer.books.strange.done=true,x=>x.profile.summerStories.strange.step=2]){
    const bad=structuredClone(res);alter(bad);await wish.reply(bad);
    assert.equal(wish.adopted.length,0);wish.btn('核对收据').click();assert.deepEqual(wish.requests.at(-1).body,body);
  }
  await wish.reply(act(body));assert.equal(wish.adopted.length,1);
  wish.btn('去咖啡馆').click();assert.equal(wish.messages[0].destination,'coffee');
  p.visit('coffee');act(move('consult'));hat();p.visit('10');act(move('greet'));p.visit('peanutplanet');act(move('call'));
  p.visit('1');const station=await panel();
  station.btn('回看奶泡').click();assert.match(station.byId('hint').textContent,/没回头/);
  station.btn('回看米诺').click();assert.match(station.byId('hint').textContent,/没有答话/);
  assert.equal(station.requests.length,1);
  station.btn('都没回应').click();await station.reply(act(station.requests.at(-1).body));
  assert.equal(station.btn('都没回应'),undefined);assert.match(station.byId('hint').textContent,/第一章调查完成/);
});

function glassCase(t,story='pocket'){
  const x=summerCase(t,story),{p,read,hat,act}=x;
  const chapter=(key,task,scene,answer)=>{
    p.visit(scene);
    return act({story:key,action:task,requestId:'read-chapter-'+key+'-'+task,ticket:read().summer.books[key].ticket,
      ...(answer?{answer}:{})});
  };
  const first=()=>{
    hat();chapter('strange','wish','tribe','peanut');chapter('strange','consult','coffee');
    chapter('strange','greet','10');chapter('strange','call','peanutplanet');chapter('strange','compare','1','silent');
  };
  const second=()=>{
    first();chapter('pocket','brief','townHall');chapter('pocket','shadow','coffee');
    chapter('pocket','inspect','peanutplanet','moon');chapter('pocket','match','10');
    chapter('pocket','crowd','1','glass');chapter('pocket','decode','treeHouse','different');
  };
  const panel=async(hash='#clue')=>{
    const ui=counter('looking-glass',p.profile().scene,hash,{},p.profile());await ui.reply(read());return ui;
  };
  return {...x,chapter,first,second,panel};
}

test('米诺的古怪魔镜 · 第一章结束才可接受委托，重登换站、到场、头盔、辨物和回执逐步核对',t=>{
  const {p,read,act,move,save,first,db}=glassCase(t);
  p.visit('townHall');assert.throws(()=>act(move('brief')),{code:'SUMMER_CHAPTER'});
  first();assert.throws(()=>act(move('brief')),{code:'SUMMER_PLACE'});
  p.visit('townHall');act(move('brief'));p.visit('coffee');act(move('shadow'));
  p.visit('peanutplanet');const stale=move('inspect','moon');
  p.visit('peanutplanet',2);assert.throws(()=>act(stale),{code:'SUMMER_ORDER'});
  save(v=>{v.outfit.hat='default';});assert.throws(()=>act(move('inspect','moon')),{code:'SUMMER_HELMET'});
  save(v=>{v.outfit.hat='space';});assert.throws(()=>act(move('inspect','flower')),{code:'SUMMER_ANSWER'});
  const inspect=move('inspect','moon');assert.equal(act(inspect).receipt.step,3);
  assert.equal(act(inspect).replayed,true);assert.equal(read().summer.books.strange.done,true);
  p.visit('10');act(move('match'));p.visit('1');
  assert.throws(()=>act(move('crowd','ticket')),{code:'SUMMER_ANSWER'});act(move('crowd','glass'));
  p.visit('treeHouse');assert.throws(()=>act(move('decode','same')),{code:'SUMMER_ANSWER'});
  const last=move('decode','different');
  const done=act(last);assert.equal(done.summer.books.pocket.done,true);assert.equal(done.receipt.reward,undefined);
  assert.equal(act(last).replayed,true);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM summer_receipts WHERE account=?').get(p.account).n,11);
});

test('魔镜调查簿 · 自动续章，可回看上章，拒绝跳章和错配的口袋线索',async t=>{
  const {p,panel,first,act,read,chapter}=glassCase(t);
  const start=await panel('#book');assert.equal(start.btn('翻到下一章'),undefined);
  first();const book=await panel('#book');
  assert.equal(book.byId('title').textContent,'米诺的古怪魔镜');
  book.btn('上章记录').click();assert.equal(book.byId('title').textContent,'古怪的米诺');
  assert.equal(book.btn('花生星球'),undefined);book.btn('翻到下一章').click();
  book.btn('去议事厅').click();assert.equal(book.messages[0].rule,'pocket');
  assert.equal(book.messages[0].destination,'townHall');assert.equal(book.requests.length,1);
  chapter('pocket','brief','townHall');chapter('pocket','shadow','coffee');p.visit('peanutplanet');
  const ui=await panel(),moon=ui.btn('月亮口袋');moon.click();moon.click();
  const b=ui.requests.at(-1).body;assert.equal(ui.requests.length,2);assert.equal(b.answer,'moon');
  const result=act(b);
  for(const change of [v=>v.receipt.story='strange',v=>v.receipt.answer='star',v=>v.receipt.step=4,
    v=>{v.summer.books.strange.done=false;v.profile.summerStories.strange.step=v.summer.books.strange.step=4;}]){
    const bad=structuredClone(result);change(bad);await ui.reply(bad);assert.equal(ui.adopted.length,0);
    ui.btn('核对收据').click();assert.deepEqual(ui.requests.at(-1).body,b);
  }
  await ui.reply(act(b));assert.equal(ui.adopted.length,1);assert.equal(read().summer.books.pocket.step,3);
  ui.btn('前往梦乡').click();assert.equal(ui.messages[0].destination,'10');
});

function secretCase(t){
  const x=glassCase(t,'secret'),{p,hat,read,store,second,chapter,tick}=x;
  const recruit=()=>{
    second();chapter('secret','trace','6','mushroom');chapter('secret','plan','book');
    hat('shark');chapter('secret','invite','inn');
  };
  const book=()=>read().summer.books.secret;
  const kitchen=()=>store.getKitchen(p.account,p.context).kitchen;
  const food=()=>kitchen().ingredients[1].n;
  let serial=0;
  function prep(action,extra={}){
    const {revision,server,scene}=kitchen();
    return {expectedRevision:revision,server,scene,action,requestId:'rations-order-'+(++serial),...extra};
  }
  const dispatch=order=>store.kitchenAction(p.account,order,p.context);
  const send=(action,extra)=>dispatch(prep(action,extra));
  const play=(enough=gains=>gains[1]>=5)=>{
    p.visit('coffee2');send('start');
    for(let i=0;i<200;i++){
      const r=kitchen().round;
      if(enough(r.gains))return r;
      tick(270);const [a,b]=findSwap(r.cells);send('swap',{roundId:r.id,a,b});
    }
    assert.fail('没有消到所需食材');
  };
  const pack=round=>send('pack',{roundId:round.id});
  return {...x,recruit,book,kitchen,food,prep,dispatch,play,pack,send};
}

test('魔镜的背后 · 对对碰收好五份再送，领取前不能交付，只扣已入柜的米当老并保留下一局',async t=>{
  const x=secretCase(t),{p,store,recruit,book,kitchen,food,play,pack,move,act,chapter}=x;
  const req=await activityApi(t,x);
  assert.equal(store.mirrorRations,undefined);
  p.visit('6');assert.throws(()=>act(move('trace','mushroom')),{code:'SUMMER_CHAPTER'});
  recruit();const coins=p.profile().coins,items=p.profile().inventory.items;
  assert.equal(book().rations.n,0);
  const empty=move('supply','food');
  assert.throws(()=>act(empty),{code:'MIRROR_RATIONS'});
  const round=play();
  p.visit('inn');assert.equal(book().rations.n,0);
  assert.throws(()=>act(move('supply','food')),{code:'MIRROR_RATIONS'});
  p.visit('coffee2');pack(round);
  const n=food();assert.equal(n,round.gains[1]);
  const underway=play(r=>r.some(Boolean));
  const before=kitchen(),stock=before.ingredients.map(f=>f.n);
  p.visit('inn');assert.throws(()=>act(empty),{code:'SUMMER_ORDER'});
  assert.deepEqual(book().rations,{id:'12060',name:'米当老',n});
  const order=move('supply','food'),post=b=>req(p,'summer/action',b);
  assert.equal((await post({...order,count:0})).code,'SUMMER_FIELDS');
  const [a,b]=await Promise.all([post(order),post(order)]);
  assert.deepEqual([a.replayed,b.replayed].sort(),[false,true]);
  assert.deepEqual(a.receipt.exchange,[{id:'12060',count:5,left:n-5}]);
  assert.equal(book().rations,undefined);assert.equal(book().step,4);
  p.visit('coffee2');stock[1]-=5;
  assert.deepEqual(kitchen().ingredients.map(f=>f.n),stock);
  assert.deepEqual(kitchen().round,underway);assert.equal(kitchen().revision,before.revision+1);
  assert.deepEqual(p.profile().inventory.items,items);assert.equal(p.profile().coins,coins);
  chapter('secret','learn','midao');chapter('secret','track','raceTrack','buns');
  const done=chapter('secret','recover','baozipu');
  assert.equal(done.summer.books.secret.done,true);assert.equal(done.receipt.reward,undefined);
  assert.equal(done.summer.books.pocket.done,true);assert.equal(done.summer.books.strange.done,true);
});

test('小帅菇干粮 · 先做套餐要重读数量，异站、没戴鲨鱼帽和回执写入失败都不扣干粮',t=>{
  const {p,db,play,pack,move,act,recruit,book,food,save,send,prep,dispatch}=secretCase(t);
  recruit();pack(play(g=>g[0]>=3&&g[1]>=8&&g[2]>=3&&g[4]>=3));
  p.visit('inn');const original=move('supply','food'),first=food();
  p.visit('nongshe');send('cook',{id:'12071'});assert.equal(food(),first-3);
  const oldMenu=prep('cook',{id:'12071'});
  p.visit('inn');assert.throws(()=>act(original),{code:'SUMMER_ORDER'});
  const stale=move('supply','food');p.visit('inn',20);assert.throws(()=>act(stale),{code:'SUMMER_ORDER'});
  save(u=>{u.outfit.hat='default';});assert.throws(()=>act(move('supply','food')),{code:'SUMMER_SHARK'});
  save(u=>{u.outfit.hat='shark';});
  assert.throws(()=>act(move('supply','fruit')),{code:'SUMMER_ANSWER'});
  const order=move('supply','food');
  db.exec("CREATE TRIGGER rations_stop BEFORE INSERT ON summer_receipts BEGIN SELECT RAISE(ABORT,'lost receipt');END");
  assert.throws(()=>act(order),/lost receipt/);assert.equal(book().step,3);assert.equal(food(),first-3);
  db.exec('DROP TRIGGER rations_stop');
  act(order);assert.equal(act(order).replayed,true);assert.equal(food(),first-8);
  p.visit('nongshe');assert.throws(()=>dispatch(oldMenu),{code:'KITCHEN_CHANGED'});
});

test('魔镜送干粮 · 缺货引导到真实棋盘，确认前能取消，余量和数量不对不采纳，掉线原单可查',async t=>{
  const {p,recruit,act,panel,pack,play,food}=secretCase(t);recruit();
  const need=await panel();
  assert.equal(need.btn('交付五份米当老'),undefined);need.btn('去咖啡馆').click();
  assert.equal(need.messages[0].rule,'secret');assert.equal(need.messages[0].destination,'pantry');
  pack(play());const n=food();p.visit('inn');
  const travel=await panel('#book');assert.equal(travel.btn('交付五份米当老'),undefined);
  const ui=await panel();ui.btn('交付五份米当老').click();ui.btn('再想想').click();
  assert.equal(ui.requests.length,1);assert.equal(food(),n);
  ui.btn('交付五份米当老').click();const ok=ui.btn('确定');ok.click();ok.click();
  const order=ui.requests.at(-1).body,result=act(order);assert.equal(ui.requests.length,2);
  for(const change of [v=>v.receipt.exchange[0].id='12059',v=>v.receipt.exchange[0].left++,
    v=>v.receipt.exchange[0].count=4,v=>v.receipt.exchange.push({}),v=>v.summer.books.secret.rations={n}]){
    const bad=structuredClone(result);change(bad);await ui.reply(bad);assert.equal(ui.adopted.length,0);
    ui.btn('核对收据').click();assert.deepEqual(ui.requests.at(-1).body,order);
  }
  await ui.reply(act(order));assert.equal(ui.adopted.length,1);
  assert.match(ui.byId('hint').textContent,/核对原单/);assert.equal(food(),n-5);
  ui.btn('去密道').click();assert.equal(ui.messages[0].destination,'midao');
});

function awakenCase(t){
  const x=secretCase(t),{p,recruit,book,play,pack,chapter,read}=x;
  const begin=()=>{
    recruit();pack(play());chapter('secret','supply','inn','food');
    chapter('secret','learn','midao');chapter('secret','track','raceTrack','buns');chapter('secret','recover','baozipu');
    assert.equal(book().done,true);chapter('awaken','diagnose','treeHouse');
  };
  let number=0;
  const journal=()=>read().summer.books.awaken;
  const order=(action,extra)=>({story:'awaken',action,ticket:journal().ticket,requestId:'awaken-order-'+(++number),...extra});
  const shine=facet=>order('reflect',{facet});
  return {...x,begin,journal,order,shine};
}

test('消失的魔镜 · 前章锁、戴帽采草、回树屋交付单棵任务道具和按人存档',t=>{
  const {p,begin,save,journal,order,shine,act,db}=awakenCase(t);
  p.visit('treeHouse');assert.throws(()=>act(order('diagnose')),{code:'SUMMER_CHAPTER'});
  begin();const items=p.profile().inventory.items,wallet=p.profile().coins;
  const gather=()=>order('gather',{answer:'lantern'});
  assert.throws(()=>act(gather()),{code:'SUMMER_PLACE'});
  p.visit('ditch');save(u=>{u.outfit.hat='space';});
  assert.throws(()=>act(gather()),{code:'SUMMER_SHARK'});
  save(u=>{u.outfit.hat='shark';});
  assert.throws(()=>act(order('gather',{answer:'slim'})),{code:'SUMMER_ANSWER'});
  assert.equal(journal().herbId,undefined);const herb=gather();act(herb);
  assert.equal(act(herb).replayed,true);assert.equal(journal().herbId,'12839');
  assert.throws(()=>act(gather()),{code:'SUMMER_ORDER'});
  p.visit('treeHouse');act(order('restore'));assert.equal(journal().herbId,undefined);
  assert.throws(()=>act(shine(1)),{code:'SUMMER_PLACE'});
  p.visit('1');for(const index of [-1,3,'1',null,1.5])assert.throws(()=>act(shine(index)),{code:'SUMMER_FIELDS'});
  const first=shine(2),other=shine(0);assert.equal(act(first).receipt.marks,4);assert.equal(act(first).replayed,true);
  assert.throws(()=>act(shine(2)),{code:'SUMMER_REFLECTED'});assert.throws(()=>act(other),{code:'SUMMER_ORDER'});
  const stale=shine(0);p.visit('1',20);
  assert.equal(journal().marks,4);assert.throws(()=>act(stale),{code:'SUMMER_ORDER'});
  assert.equal(act(shine(1)).receipt.marks,6);assert.equal(journal().done,false);
  const last=shine(0);
  db.exec("CREATE TRIGGER mirror_stop BEFORE INSERT ON summer_receipts BEGIN SELECT RAISE(ABORT,'lost receipt');END");
  assert.throws(()=>act(last),/lost receipt/);assert.equal(journal().marks,6);assert.equal(journal().step,3);
  db.exec('DROP TRIGGER mirror_stop');
  const end=act(last);assert.equal(end.receipt.reward,undefined);assert.equal(journal().done,true);
  assert.equal(journal().marks,7);assert.equal(act(last).replayed,true);
  assert.throws(()=>act(shine(0)),{code:'SUMMER_ORDER'});
  assert.deepEqual(p.profile().inventory.items,items);assert.equal(p.profile().coins,wallet);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM summer_receipts WHERE account=?').get(p.account).n,24);
});

test('魔镜解咒 · 认准巴布草和三位来客，错人或错余量拒绝，两个本地尾声不发请求',async t=>{
  const {p,begin,act,panel,order,shine,journal}=awakenCase(t);begin();
  p.visit('ditch');const herbs=await panel();herbs.btn('一串小灯笼').click();
  const gather=herbs.requests.at(-1).body,result=act(gather);
  const bad=structuredClone(result);bad.summer.books.awaken.herbId='14357';await herbs.reply(bad);
  assert.equal(herbs.adopted.length,0);herbs.btn('核对收据').click();await herbs.reply(act(gather));
  herbs.btn('回魔法树屋').click();assert.equal(herbs.messages[0].destination,'treeHouse');
  p.visit('treeHouse');act(order('restore'));p.visit('1');
  const ui=await panel(),guest=ui.btn('奶泡来照镜');guest.click();guest.click();assert.equal(ui.requests.length,2);
  const b=ui.requests.at(-1).body,reply=act(b);assert.equal(b.facet,1);
  for(const change of [d=>d.receipt.facet=0,d=>d.receipt.marks=0,d=>d.summer.books.awaken.done=true,
    d=>{d.profile.summerStories.awaken.marks=d.summer.books.awaken.marks=d.receipt.marks=6;}]){
    const wrong=structuredClone(reply);change(wrong);await ui.reply(wrong);assert.equal(ui.adopted.length,0);
    ui.btn('核对收据').click();assert.deepEqual(ui.requests.at(-1).body,b);
  }
  await ui.reply(act(b));assert.equal(ui.adopted.length,1);
  const next=await panel();assert.equal(next.btn('奶泡已清醒').disabled,true);
  assert.match(next.byId('hint').textContent,/1 \/ 3/);
  for(const who of ['米诺','乘客']){
    next.btn(who+'来照镜').click();await next.reply(act(next.requests.at(-1).body));
  }
  assert.equal(journal().marks,7);assert.equal(next.btn('奶泡来照镜'),undefined);
  for(const text of ['请大家笑一笑','让博士听一听']){
    next.btn(text).click();assert.match(next.byId('hint').textContent,/只供阅读/);
    next.btn('换个尾声').click();assert.match(next.byId('hint').textContent,/四章已收齐/);
  }
  assert.equal(next.requests.length,3);assert.equal(next.adopted.length,2);
  assert.equal(next.btn('翻到下一章'),undefined);
});

test('迷音喇叭 · 真正到盒子广场才可调查，只接收三道现场动作，结局不发道具和积分',async t=>{
  const x=summerCase(t,'horn'),{p,actors,act,move,read}=x,req=await activityApi(t,x);
  const post=b=>req(p,'summer/action',b);
  assert.throws(()=>act(move('advert','horn')),{code:'SUMMER_PLACE'});
  p.visit('square');const prior=p.profile();
  assert.throws(()=>act(move('quiet','swesnewn')),{code:'SUMMER_ORDER'});
  assert.throws(()=>act(move('advert','scope')),{code:'SUMMER_ANSWER'});
  const first=move('advert','horn');act(first);assert.equal(act(first).replayed,true);
  const practice=move('practice');p.visit('square',20);
  assert.throws(()=>act(practice),{code:'SUMMER_ORDER'});
  act(move('practice'));const solve=move('quiet','swesnewn');
  assert.equal((await post({...solve,score:60})).code,'SUMMER_FIELDS');
  assert.throws(()=>act(move('quiet','wnewnese')),{code:'SUMMER_ANSWER'});
  actors.get(p.account).sessionId='moved';
  assert.throws(()=>act(solve),{code:'SUMMER_ROOM'});
  p.visit('square',20);
  const pair=await Promise.all([post(solve),post(solve)]);
  assert.deepEqual(pair.map(x=>x.replayed).sort(),[false,true]);
  assert.equal(read().summer.books.horn.done,true);assert.equal(pair[0].receipt.reward,undefined);
  assert.equal(p.profile().coins,prior.coins);assert.deepEqual(p.profile().inventory,prior.inventory);
  assert.throws(()=>act(move('quiet','swesnewn')),{code:'SUMMER_ORDER'});
});

test('迷音喇叭 · 逐一尝试四段弯管的 256 种方向，仅一组接通，回执错配不采纳，通关后自由练习不写档',async t=>{
  const {p,act,move,read}=summerCase(t,'horn');
  const show=async entry=>{
    const ui=counter('horn',p.profile().scene,'#'+entry,{},p.profile());
    await ui.reply(read());return ui;
  };
  const route=await show('book');
  route.btn('去盒子广场').click();assert.equal(route.messages[0].destination,'square');assert.equal(route.messages[0].rule,'horn');
  p.visit('square');const book=await show('book');assert.ok(book.btn('查看金喇叭'));
  assert.equal(book.btn('望远镜'),undefined);assert.equal(book.requests.length,1);
  const ui=await show('show');
  for(const name of ['迷音喇叭','跟他们去接弯管']){
    ui.btn(name).click();await ui.reply(act(ui.requests.at(-1).body));
  }
  const elbows=()=>ui.elements.filter(e=>e.isConnected&&e.tag==='button'&&e.className.startsWith('pipe '));
  const turn=i=>elbows()[i].click(),solve=()=>[0,2,3,1,1].forEach(turn);
  assert.equal(elbows().length,4);const test=ui.btn('请大眼小鬼试吹');
  let wins=0;
  for(let n=0;n<256;n++){
    ui.btn('重置弯管').click();
    for(let k=0;k<4;k++)for(let j=0;j<((n>>(k*2))&3);j++)turn(k);
    const connected=elbows().map(b=>b.className.split(' ')[1]).join('');
    assert.equal(test.disabled,connected!=='swesnewn');
    if(!test.disabled)wins++;else test.click();
  }
  assert.equal(wins,1);assert.equal(ui.requests.length,3);ui.btn('重置弯管').click();solve();
  test.click();test.click();assert.equal(ui.requests.length,4);
  const order=ui.requests.at(-1).body;assert.equal(order.answer,'swesnewn');
  const response=act(order);
  for(const mutate of [r=>r.receipt.answer='horn',r=>r.receipt.story='rings',r=>r.receipt.reward={count:1},
    r=>r.receipt.after=order.ticket,r=>r.summer.books.horn.done=false]){
    const bad=structuredClone(response);mutate(bad);await ui.reply(bad);assert.equal(ui.adopted.length,2);
    ui.btn('核对收据').click();assert.deepEqual(ui.requests.at(-1).body,order);
  }
  await ui.reply(act(order));assert.equal(ui.adopted.length,3);
  const again=await show('book');
  again.btn('再玩消声管').click();assert.match(again.byId('counts').textContent,/自由练习/);
  const pipes=again.elements.filter(e=>e.isConnected&&e.tag==='button'&&e.className.startsWith('pipe '));
  [0,2,3,1,1].forEach(i=>pipes[i].click());again.btn('完成练习').click();
  assert.equal(again.requests.length,1);assert.equal(again.adopted.length,0);assert.ok(again.btn('再玩消声管'));
});

test('巨坑之谜 · 市长、路易88与码头菠菜各留一份证词，错答、跨站和掉线不推进，不发奖励',async t=>{
  const x=summerCase(t,'crater'),{p,read,move,act,actors}=x;
  const request=await activityApi(t,x),post=b=>request(p,'summer/action',b);
  assert.throws(()=>act(move('rumble','louis')),{code:'SUMMER_PLACE'});
  p.visit('townHall');const before=p.profile(),ask=move('rumble','louis');
  assert.equal((await post({...ask,scene:'townHall'})).code,'SUMMER_FIELDS');
  assert.throws(()=>act(move('witness','empty')),{code:'SUMMER_ORDER'});
  assert.throws(()=>act(move('rumble','tao')),{code:'SUMMER_ANSWER'});
  const result=await Promise.all([post(ask),post(ask)]);
  assert.deepEqual(result.map(r=>r.replayed).sort(),[false,true]);
  assert.equal(read().summer.books.crater.step,1);
  p.visit('matou');assert.throws(()=>act(move('inquire','pier')),{code:'SUMMER_PLACE'});
  p.visit('3');const visit=move('inquire','pier');p.visit('3',20);
  assert.throws(()=>act(visit),{code:'SUMMER_ORDER'});
  act(move('inquire','pier'));assert.throws(()=>act(ask),{code:'SUMMER_CONFLICT'});
  p.visit('matou',20);
  assert.throws(()=>act(move('witness','hidden')),{code:'SUMMER_ANSWER'});
  const finish=move('witness','empty');actors.get(p.account).sessionId='offline';
  assert.throws(()=>act(finish),{code:'SUMMER_ROOM'});
  p.visit('matou',20);
  x.db.exec("CREATE TRIGGER blocked_crater BEFORE INSERT ON summer_receipts BEGIN SELECT RAISE(ABORT,'crater save'); END");
  assert.throws(()=>act(finish),/crater save/);
  assert.equal(read().summer.books.crater.step,2);
  x.db.exec('DROP TRIGGER blocked_crater');
  assert.equal(act(finish).receipt.reward,undefined);
  assert.equal(act(finish).replayed,true);assert.equal(read().summer.books.crater.done,true);
  assert.throws(()=>act(move('witness','empty')),{code:'SUMMER_ORDER'});
  assert.equal(read().summer.books.horn.step,0);assert.equal(p.profile().coins,before.coins);
  assert.deepEqual(p.profile().inventory,before.inventory);
  assert.equal(x.db.prepare('SELECT count(*) n FROM summer_receipts WHERE account=?').get(p.account).n,3);
});

test('巨坑之谜 · 手册只指路，速写三处可按任意顺序查看，重复点不多算，错回执可按原单重查',async t=>{
  const {p,move,read,act}=summerCase(t,'crater');
  const show=async entry=>{
    const ui=counter('crater',p.profile().scene,'#'+entry,{},p.profile());
    await ui.reply(read());return ui;
  };
  const book=await show('book');book.btn('去议事厅').click();
  assert.equal(book.messages[0].destination,'mayor');assert.equal(book.messages[0].rule,'crater');
  assert.equal(book.requests.length,1);
  p.visit('townHall');assert.equal((await show('book')).btn('路易88'),undefined);
  const mayor=await show('mayor');
  mayor.btn('路易88').click();await mayor.reply(act(mayor.requests.at(-1).body));
  assert.ok(mayor.btn('去巴拉布城西'));
  p.visit('3');act(move('inquire','pier'));
  p.visit('matou');
  for(const order of ['123','132','213','231','312','321']){
    const ui=await show('spinach');
    const pin=n=>ui.elements.find(e=>e.isConnected&&e.tag==='button'&&e.className.startsWith(
      'pin '+['shore','sand','base'][Number(n)-1]));
    for(const value of [order[0],order[1],order[1]])pin(value).click();
    assert.equal(ui.btn('坑里是空的'),undefined);
    pin(order[2]).click();assert.ok(ui.btn('坑里是空的'));assert.equal(ui.requests.length,1);
  }
  const ui=await show('spinach');for(const n of ['2','1','3'])ui.btn(n).click();
  const last=ui.btn('坑里是空的');last.click();last.click();
  assert.equal(ui.requests.length,2);
  const body=ui.requests.at(-1).body,response=act(body);
  for(const change of [r=>r.receipt.story='horn',r=>r.receipt.answer='hidden',r=>r.receipt.after=body.ticket,
    r=>r.receipt.reward={count:25},r=>r.summer.books.crater.done=false]){
    const bad=structuredClone(response);change(bad);await ui.reply(bad);
    assert.equal(ui.adopted.length,0);ui.btn('核对收据').click();assert.deepEqual(ui.requests.at(-1).body,body);
  }
  await ui.reply(act(body));assert.equal(ui.adopted.length,1);
  const review=await show('book');assert.match(review.byId('counts').textContent,/三份证词/);
  assert.equal(review.btn('坑里是空的'),undefined);assert.equal(review.requests.length,1);
});
