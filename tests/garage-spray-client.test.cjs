const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {randomUUID}=require('node:crypto');
const {createGarageHarness,setup,settle}=require('./helpers/garage-client-harness.cjs');
const {createGaragePKHarness}=require('./helpers/garage-pk-client-harness.cjs');
const all=(e,sel)=>[...e.context.document.body.querySelectorAll(sel)];
const writes=e=>e.requests.filter(r=>r.options.method==='POST').map(r=>structuredClone(r.options.body));
const colors=['gray','sun','leaf','orange','rose','mint','ocean','berry','grape'];
const press=async(e,...list)=>{for(const label of list){
 const b=label.startsWith('.')?e.get(label):e.button(label);assert.ok(b,label);assert.equal(b.disabled,false,label);b.click();await settle();
}};
const preview=e=>all(e,'.garage-spray-car-art').map(el=>el.dataset.paint||'');
const place=e=>e.get('.garage-growth-spray').textContent;
const enter=async(e,i=0)=>{
 e.api.openCars();await settle();
 const car=all(e,'.garage-cars-owned')[i];assert.ok(car);car.click();await settle();
 await press(e,'装饰','变色喷枪');
};
async function fixture(t,{races=0,extra=true}={}){
 const env=await setup({claimed:true,countGarageRaces:()=>races});
 const {db,store}=env,a=env.profile.account,local=new Map(),plain=()=>JSON.parse(db.prepare('SELECT data FROM garage_state').get().data);
 const save=data=>db.prepare('UPDATE garage_state SET data=?').run(JSON.stringify(data));
 const drive=server=>db.prepare("UPDATE users SET profile=json_set(profile,'$.visitOwner',account,'$.server',?)").run(server);
 if(extra){
  const data=plain(),first=data.cars[0];
  data.cars.push({...first,instanceId:'second'}, {...first,instanceId:'fly',id:'41000005',name:'飞天小猪车'},
    {...first,instanceId:'else',id:'41000099',name:'冰淇淋车'});
  save(data);
 }
 drive(1);
 const f={plain,save,drive,store,local,reply:r=>r};
 f.page=async()=>{
  const h=createGarageHarness({profile:env.saved,request:(url,opt)=>{
   assert.ok(url==='/api/garage'||url==='/api/garage/action');
   assert.equal(opt.adoptProfile,false);
   const r=opt.body?store.garageAction(a,opt.body,{sessionId:'fixture'}):store.getGarage(a);
   return f.reply(r,opt.body);
  }});
  const w=h.context;
  w.crypto={randomUUID};w.BoxScenes={current:'garage'};w.BoxSocial={ownerForScene:()=>a};
  w.BoxOnline={ready:true,sceneEpoch:'1:1',room:{scene:'garage',server:h.profile.server,owner:a}};
  w.sessionStorage={getItem:k=>local.get(k),setItem:(k,v)=>local.set(k,v),removeItem:k=>local.delete(k)};
  await h.api.refresh();return h;
 };
 // The existing memory adapter reads the live station from its actor.
 f.station=server=>{drive(server);env.profile.server=server;};
 t.after(()=>db.close());
 return Object.assign(await f.page(),{f});
}

test('变色喷枪 · 原三色收藏不扩充，九色预览可取消，逐辆确认，不替换出赛车',async t=>{
 const e=await fixture(t,{races:2}),before=e.f.plain();
 e.api.openCars();await settle();all(e,'.garage-cars-owned')[1].click();await press(e,'装饰');
 assert.equal(all(e,'.garage-paint-color').length,2);assert.equal(all(e,'.garage-paint-empty').length,10);
 const count=e.requests.length;await press(e,'变色喷枪','灰色');
 const keys=all(e,'.garage-spray-color');
 assert.deepEqual(keys.map(n=>n.dataset.shade),colors);assert.deepEqual(keys.filter(n=>n.disabled).map(n=>n.dataset.shade),['grape']);
 assert.deepEqual(preview(e),['','gray']);assert.equal(e.get('.garage-spray-sheet').dataset.instanceId,'second');
 assert.match(place(e),/第 2 辆.*灰色/);keys[8].click();assert.deepEqual(preview(e),['','gray']);
 await press(e,'下一步','继续选色','返回装饰');
 assert.equal(e.api.mode,'paint');assert.equal(e.requests.length,count);assert.deepEqual(e.f.plain(),before);
 await press(e,'变色喷枪','薄荷青','下一步');assert.equal(writes(e).length,0);
 const apply=e.button('确认喷漆');apply.click();apply.click();await settle();
 const body=writes(e)[0];assert.equal(writes(e).length,1);
 assert.deepEqual(body,{action:'sprayCar',owner:e.profile.account,server:1,instanceId:'second',paintId:'mint',
  previousPaintId:'',version:0,requestId:body.requestId,confirmed:true});
 assert.match(body.requestId,/^[0-9a-f-]{36}$/);assert.match(place(e),/喷枪已完成/);
 assert.equal(e.f.local.size,0);assert.equal(e.api.state.cars[1].paintVersion,1);
 assert.equal(e.f.plain().selectedCarId,before.selectedCarId);assert.equal(e.f.plain().cars[0].paintId,undefined);
 await press(e,'查看这辆车');assert.equal(e.get('.garage-car-detail-image').dataset.paint,'mint');
 await press(e,'装饰');assert.equal(e.button('装饰').disabled,true);assert.match(e.get('.garage-paint-preview').alt,/薄荷青/);
 await press(e,'恢复','装饰');assert.equal(e.api.state.cars[1].paintId,undefined);
 assert.equal(e.api.state.cars[1].paintVersion,2);assert.equal(writes(e)[1].action,'paintCar');
});
test('变色喷枪 · PK 未完赛不能试选锁色，灰色与原画区分，冰淇淋及旧目录仍只走旧装饰',async t=>{
 const e=await fixture(t);await enter(e,2);
 assert.deepEqual(all(e,'.garage-spray-color').filter(b=>b.disabled).map(b=>b.dataset.shade),colors.slice(-3));
 await press(e,'灰色','下一步','确认喷漆','查看这辆车','装饰','变色喷枪');
 assert.deepEqual(preview(e),['gray','gray']);assert.equal(e.button('下一步').disabled,true);
 await press(e,'恢复原画','下一步','确认恢复');assert.deepEqual(preview(e),['','']);
 assert.equal(writes(e)[1].previousPaintId,'gray');assert.equal(writes(e)[1].paintId,'');
 e.api.openCars();await settle();all(e,'.garage-cars-owned')[3].click();await press(e,'装饰');
 assert.ok(!e.button('变色喷枪'));assert.ok(e.button('恢复'));
 e.f.reply=r=>{delete r.catalog.sprayPaints;return r;};e.api.openCars();await settle();
 all(e,'.garage-cars-owned')[0].click();await press(e,'装饰');
 assert.ok(!e.button('变色喷枪'));assert.ok(e.button('恢复'));
});
test('变色喷枪 · 旧装饰换色再还原仍挡住旧预览，明确拒绝后重读',async t=>{
 const e=await fixture(t,{races:3});await enter(e);await press(e,'嫩叶绿','下一步');
 const instanceId=e.api.state.cars[0].instanceId;
 for(const [previousPaintId,paintId] of [['','berry'],['berry','']])
  e.f.store.garageAction(e.profile.account,{action:'paintCar',instanceId,previousPaintId,paintId});
 await press(e,'确认喷漆');assert.match(place(e),/需要重新核对/);
 assert.equal(e.f.local.size,0);assert.equal(e.f.plain().cars[0].paintId,undefined);
 await press(e,'重新读取','葡萄紫','下一步','确认喷漆');assert.equal(writes(e)[1].version,2);
 assert.equal(e.api.state.cars[0].paintId,'grape');assert.equal(e.api.state.cars[0].paintVersion,3);
});
test('变色喷枪 · 丢回复后同标签重载跨站重试原单，不覆盖该车后来颜色',async t=>{
 const e=await fixture(t,{races:1});await enter(e,1);await press(e,'阳光黄','下一步');
 e.f.reply=()=>{throw Error('回单中断');};await press(e,'确认喷漆');
 const sent=writes(e)[0];assert.equal(e.f.plain().cars[1].paintId,'sun');assert.equal(e.f.local.size,1);
 assert.match(place(e),/按原单重试/);e.api.close();e.f.reply=r=>r;
 e.f.store.garageAction(e.profile.account,{action:'paintCar',instanceId:'second',previousPaintId:'sun',paintId:'ocean'});
 e.f.station(2);const next=await e.f.page();assert.equal(writes(next).length,0);
 await press(next,'.garage-floor-spray');assert.deepEqual(preview(next),['ocean','sun']);
 assert.equal(writes(next).length,0);await press(next,'按原单重试');
 assert.deepEqual(writes(next),[sent]);assert.equal(next.profile.server,2);
 assert.match(place(next),/原单已核对.*后来又换过颜色/);assert.equal(next.api.state.cars[1].paintId,'ocean');
 assert.equal(next.api.state.cars[1].paintVersion,2);assert.equal(e.f.local.size,0);
});
test('变色喷枪 · 车已退役仅可核单，不把旧颜色交给同款下一辆',async t=>{
 const e=await fixture(t);await enter(e,1);await press(e,'橙子橙','下一步');
 e.f.reply=()=>{throw Error('中断');};await press(e,'确认喷漆');e.api.close();
 const data=e.f.plain();data.cars.splice(1,1);data.paintVersions=[];e.f.save(data);
 e.f.reply=r=>r;const next=await e.f.page();
 await press(next,'.garage-floor-spray','按原单重试');assert.match(place(next),/仅回看原单/);
 assert.equal(next.api.state.cars[0].paintId,undefined);assert.equal(e.f.local.size,0);
});
test('变色喷枪 · 拒绝错车、错票号、错颜色和版本，重新确认只送原单',async t=>{
 const e=await fixture(t);await enter(e,1);await press(e,'桃花粉','下一步');
 for(const edit of [
  r=>r.spray.instanceId='other',r=>r.spray.requestId=randomUUID(),r=>r.spray.paintId='mint',
  r=>r.spray.server=2,r=>r.spray.at=r.serverTime+1,r=>r.profile.account='1222222',
  r=>r.garage.cars[1].paintId='gray',r=>r.garage.cars[1].paintVersion=0,r=>r.garage.readOnly=true
 ]){
  e.f.reply=r=>{edit(r);return r;};await press(e,writes(e).length?'按原单重试':'确认喷漆');
  assert.equal(e.api.state.cars[1].paintId,undefined);assert.ok(e.button('按原单重试'));
 }
 e.f.reply=r=>r;await press(e,'按原单重试');
 assert.equal(e.api.state.cars[1].paintVersion,1);assert.equal(e.api.state.cars[1].paintId,'rose');
 for(const body of writes(e))assert.deepEqual(body,writes(e)[0]);
});
test('变色喷枪 · 断线、换房、换号或退出期间，迟到回执不得被新界面采纳',async t=>{
 for(const leave of [e=>e.api.close(),e=>e.context.BoxOnline.sceneEpoch='2:2',
  e=>e.adopt({...e.profile,server:2}),e=>e.adopt({...e.profile,account:'7111111'}),e=>e.api.setOwner('7111111')]){
  const e=await fixture(t);await enter(e);await press(e,'阳光黄','下一步');
  e.context.BoxOnline.ready=false;await press(e,'确认喷漆');assert.equal(writes(e).length,0);
  e.context.BoxOnline.ready=true;let release;
  e.f.reply=r=>new Promise(ok=>{release=()=>ok(r);});await press(e,'确认喷漆');leave(e);
  release();await settle();assert.ok(!e.api.state?.cars?.[0].paintId);assert.equal(e.f.local.size,1);
  assert.doesNotMatch(e.context.document.body.textContent,/喷枪已完成/);
 }
});
test('变色喷枪 · 好友车库只读，选车、PK 在场画面和公民背包共用同一颜色',async t=>{
 const {createStore}=await import('../server/store.mjs');
 const live=new Map(),now=()=>Date.UTC(2026,8,17,4);let seq=9360100;
 const store=createStore({filename:':memory:',accountNumber:()=>String(++seq),now,
  getPresence:a=>live.get(a),getLiveActor:(a,c)=>live.get(a)?.sessionId===c?.sessionId?live.get(a):null});
 t.after(()=>store.close());
 function player(name,color){
  const a=store.createUser({name,passwordHash:'scrypt$garage-test-only'}).account,ctx=store.createSession(a);
  function go(owner){
   store.savePosition(a,{server:1,scene:'garage',visitOwner:owner});
   live.set(a,{server:1,scene:'garage',owner,sessionId:ctx.sessionId,online:true,authenticated:true});
  }
  go(a);
  const id=store.garageAction(a,{action:'claimStarter'},ctx).garage.cars[0].instanceId;
  store.garageAction(a,{action:'sprayCar',instanceId:id,owner:a,server:1,version:0,previousPaintId:'',
   paintId:color,requestId:randomUUID(),confirmed:true},ctx);
  assert.equal(store.getBackpack(a).book.vehicle.paintId,color);
  return {a,id,go};
 }
 const guest=player('青赛车手','mint'),host=player('黄赛车手','sun');
 store.respondFriend(host.a,store.requestFriend(guest.a,host.a).request.id,'accept');guest.go(host.a);
 function client(a){
  const h=createGaragePKHarness({profile:store.getProfile(a),owner:host.a,now,request:(url,opt)=>{
   const u=new URL(url,'http://fixture');
   if(u.pathname==='/api/garage')return store.getGarage(a,u.searchParams.get('owner')||a);
   if(u.pathname==='/api/garage/pk')return store.getGaragePk(a);
   return store.garagePkAction(a,structuredClone(opt.body));
  }});
  t.after(()=>h.dispatch('pagehide'));return h;
 }
 const e=client(guest.a),other=client(host.a);await settle();await e.garage.refresh();
 assert.ok(!e.get('.garage-floor-spray'));assert.equal(e.get('.garage-floor-car').dataset.paint,'sun');
 e.garage.open();await settle();e.garage.openCarDetails(host.id);assert.equal(e.button('装饰').disabled,true);
 assert.equal(e.get('.garage-car-detail-image').dataset.paint,'sun');assert.ok(!e.button('变色喷枪'));
 await press(e,'赛车PK');assert.equal(e.get('.garage-pk-car-image').dataset.paint,'mint');
 await press(e,'发起赛车PK');await other.api.refresh();
 other.get('#garagePKNotification').click();await settle();await press(other,'接受邀请');await e.api.refresh();
 for(const h of [e,other])assert.deepEqual(all(h,'.garage-pk-racer-image').map(img=>img.dataset.paint).sort(),['mint','sun']);
});
test('变色喷枪 · 13 款车身渐变逐款替换 9 色，保留车窗、轮胎、车饰及各自造型',async()=>{
 const {CLASSIC_CARS}=await import('../server/garage-models.mjs');
 const e=createGarageHarness({profile:{account:'1111111',server:1},request:assert.fail}),w=e.context,d=w.document;
 const calls=[];
 w.fetch=async src=>{calls.push(src);return {ok:true,text:()=>fs.readFileSync(path.join(__dirname,'../public',src),'utf8')};};
 assert.equal(CLASSIC_CARS.length,13);
 for(const model of CLASSIC_CARS){
  const original=fs.readFileSync(path.join(__dirname,'../public',model.image),'utf8'),variants=new Set();
  const shell=/<radialGradient id="(?:paint|shell)"[^>]*>[\s\S]*?<\/radialGradient>/;
  for(const id of colors){
   const image=d.createElement('img');image.src=model.image;image.dataset.paint=id;
   const dressed=w.BoxGarageEntry.dressCar(image,'42000026');await settle();
   const charm=dressed.querySelector('.garage-car-charm');
   assert.ok(charm.src.endsWith('/42000026.svg'));assert.equal(charm.dataset.paint,undefined);
   assert.match(image.src,/^data:image\/svg\+xml,/);
   const changed=decodeURIComponent(image.src.split(',')[1]);
   assert.equal(changed.replace(shell,''),original.replace(shell,''));
   assert.ok(changed.match(shell)[0].includes(w.BoxGarageEntry.swatch(id)));variants.add(changed);
  }
  assert.equal(variants.size,9);
 }
 assert.equal(calls.length,13);
 const unknown=d.createElement('img');unknown.src='/legacy/UI/garage/icecream/41000104-v1.svg';unknown.dataset.paint='ocean';
 w.BoxGarageEntry.dressCar(unknown);await settle();assert.equal(calls.length,13);assert.equal(unknown.style.filter,undefined);
});
test('变色喷枪 · 苹果车同一像素亮度有层次，窗、叶、透明边和原画保留',()=>{
 const e=createGarageHarness({profile:{account:'1111111',server:1},request:assert.fail}),w=e.context,d=w.document;
 const create=d.createElement,pixels=[132,186,0,255,110,151,17,255,66,104,145,255,59,214,28,255,80,120,7,0];
 let after;
 d.createElement=tag=>tag==='canvas'?{getContext:()=>({drawImage(){},getImageData:()=>({data:new Uint8ClampedArray(pixels)}),
  putImageData:({data})=>{after=Array.from(data);}}),toDataURL:()=> 'data:image/png,test'}:create(tag);
 const samples=new Set();
 for(const paint of colors){
  const car=create('img');
  Object.assign(car,{src:'/legacy/UI/garage/native-reference/apple-car-v1.png',complete:true,naturalWidth:119,naturalHeight:122});
  car.dataset.paint=paint;w.BoxGarageEntry.dressCar(car);
  assert.equal(car.src,'data:image/png,test');assert.deepEqual(after.slice(8),pixels.slice(8));
  assert.notDeepEqual(after.slice(0,3),after.slice(4,7));samples.add(after.slice(0,3).join());
 }
 assert.equal(samples.size,9);
 const car=create('img');car.src='/legacy/UI/garage/native-reference/apple-car-v1.png';
 assert.equal(w.BoxGarageEntry.dressCar(car).src,car.src);assert.equal(car.style.filter,undefined);
});
