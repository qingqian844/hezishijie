const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {setup,settle}=require('./helpers/home-client-fixture.cjs');
const source=fs.readFileSync(path.join(__dirname,'../public/legacy/local-backpack.js'),'utf8');
const grant={groupId:'ae74909b-0f58-44c9-997b-bf04b04ffdbd',title:'结义-闪亮',equipped:false};
function openBook(){
  const e=setup(),w=e.context,doc=w.document,bag=doc.createElement('div'),calls=[];
  bag.id='backpackPic';e.get('#mapContainer').append(bag);
  for(const id of ['iTeam','iAge','iTitle']){const span=doc.createElement('span');span.className=id;bag.append(span);}
  w.BoxGame={scene:'mall',closePanels(){w.BoxBackpack.close();calls.push('close');}};
  w.BoxGarageGrowth={openCars:()=>calls.push('cars')};
  w.BoxMissions={openCitizen:()=>calls.push('medals')};
  w.BoxSocial={ownerForScene:()=>e.profile.account,goHome:options=>calls.push(options)};
  w.BoxCompanions={openSpirits:()=>calls.push('spirit'),openGarage:()=>calls.push('transport')};
  e.adopt({...e.profile,server:2,spirit:'dropBaby',inventory:{spirits:[{id:'dropBaby',name:'水滴宝宝'}]},oath:grant});
  vm.runInNewContext(source,w);
  const api=w.BoxBackpack;
  w.addEventListener('box:profile',event=>api.profileChanged(event.detail));
  const book={account:e.profile.account,server:2,revision:1,age:{level:12,remainingHours:1},
    citizen:{level:3,xp:21,needed:400,honor:12},homeLevel:3,farmLevel:3,garageLevel:2,
    team:{id:4,name:'<b>向日葵</b>'},oath:grant,vehicle:{name:'苹果车',image:'/legacy/UI/garage/native-reference/apple-car-v1.png',paintId:'berry'}};
  const ack=async(change={},call=e.requests.at(-1))=>{call.resolve({book:{...book,...change}});await settle();};
  api.init();api.init();api.open();
  const tap=selector=>e.get(selector).click();
  const picker=()=>{tap('.book-pencil');e.get('.book-picker').querySelectorAll('.book-picker-group')[2].click();};
  return {e,w,bag,api,book,get:e.get,requests:e.requests,calls,tap,picker,ack};
}

test('E1 24:03、55:10 左页读取服务端真实成长、团队和跟随物，移动不重复读取',async()=>{
  const {get,ack,e,book,requests}=openBook();
  assert.equal(requests.length,1);assert.equal(requests[0].url,'/api/backpack');
  assert.equal(requests[0].options.adoptProfile,false);
  assert.equal(get('.iTitle').textContent,'无');
  await ack();
  assert.equal(get('.iAge').textContent,'12 (还差1小时升级)');
  assert.equal(get('.iTeam').textContent,book.team.name);assert.equal(get('.iTeam').children.length,0);
  assert.equal(get('.book-citizen').textContent,'Lv3');assert.equal(get('.book-xp').textContent,'21 / 400');
  assert.equal(get('.book-fill').style.width,'5.25%');
  assert.deepEqual(get('.book-left').querySelectorAll('.book-grade').map(v=>v.textContent),['Lv3','Lv3','Lv2']);
  assert.equal(get('.book-spirit').querySelector('img').src,'map/spirit/dropBaby.png');
  assert.equal(get('.book-racer').querySelector('img').src,book.vehicle.image);
  assert.equal(get('.book-racer').querySelector('img').dataset.paint,'berry');
  e.adopt({...e.profile,revision:2,x:204});assert.equal(requests.length,1);
  e.adopt({...e.profile,revision:3,spirit:'../someone'});assert.equal(requests.length,2);
  await ack({team:null,vehicle:{image:'https://invalid.example/car'},age:{level:0,remainingHours:0},citizen:{level:22,xp:1,needed:null}});
  assert.equal(get('.book-spirit').querySelector('img'),null);assert.equal(get('.book-racer').querySelector('img'),null);
  assert.equal(get('.iTeam').textContent,'无');assert.equal(get('.book-fill').style.width,'100%');
  assert.equal(get('.book-xp').textContent,'满级');assert.match(get('.iAge').textContent,/不足1小时/);
});

test('六类称号：社区类展开后手动佩戴，重复点击或失效按钮不提交，确认后可卸下',async()=>{
  const {w,e,ack,requests,get,picker,tap,bag}=openBook();await ack();picker();
  assert.deepEqual(get('.book-picker').querySelectorAll('.book-picker-group').map(n=>n.textContent),
    ['任务类(0)','活动类(0)','社区类(1)','战斗类(0)','昆塔堂(0)','身份类(0)']);
  const option=get('.book-picker-item');
  assert.equal(option.getAttribute('aria-pressed'),'false');assert.equal(option.textContent,grant.title);
  option.click();option.click();tap('.book-picker-item');
  assert.equal(requests.length,2);assert.equal(requests[1].url,'/api/backpack/title');
  assert.equal(requests[1].options.method,'PATCH');
  assert.deepEqual(JSON.parse(JSON.stringify(requests[1].options.body)),{groupId:grant.groupId,equipped:true});
  assert.equal(get('.iTitle').textContent,'无');
  const worn={...grant,equipped:true};
  requests[1].resolve({profile:{...e.profile,oath:worn,revision:2}});await settle();await ack({oath:worn});
  assert.equal(get('.book-picker-item').getAttribute('aria-pressed'),'true');
  assert.equal(get('.iTitle').textContent,grant.title);
  assert.equal(w.document.activeElement,get('.book-picker-item'));
  tap('.book-picker-item');const unwear=requests.at(-1);assert.equal(unwear.options.body.equipped,false);
  unwear.resolve({profile:{...e.profile,oath:grant,revision:3}});await settle();
  assert.equal(get('.iTitle').textContent,'无');assert.equal(get('.book-picker-item').getAttribute('aria-pressed'),'false');
  bag.fire('keydown',{target:get('.book-picker-item'),key:'Escape'});
  assert.equal(get('.book-picker'),null);assert.equal(w.document.activeElement,get('.book-pencil'));
  picker();bag.fire('pointerdown',{target:get('.book-pencil')});assert.ok(get('.book-picker'));
  bag.fire('pointerdown',{target:get('.book-transport')});assert.equal(get('.book-picker'),null);
});

test('迟到的结义确认不能覆盖已解散的新档案，离开后不自行弹回',async()=>{
  const {e,api,ack,requests,get,picker,tap}=openBook();await ack();picker();
  tap('.book-picker-item');const pending=requests.at(-1);
  const late={...e.profile,oath:{...grant,equipped:true},revision:2};
  e.adopt({...e.profile,revision:3,oath:undefined});
  assert.equal(get('.book-picker-item'),null);
  pending.resolve({profile:late});await settle();await ack({oath:null});
  assert.equal(e.profile.oath,undefined);assert.equal(get('.iTitle').textContent,'无');
  assert.match(get('.book-picker').textContent,/社区类\(0\)/);
  api.close();api.open();const old=requests.at(-1);
  api.close();api.open();await ack({oath:null,team:null});await ack({},old);
  assert.equal(get('.iTeam').textContent,'无');assert.equal(get('.book-picker'),null);
  api.open();e.adopt({...e.profile,account:'2002',revision:4});await ack();
  assert.equal(get('#backpackPic').style.display,'none');
});

test('拒绝异站读回；读取失败可重试；未确认不预先勾选',async()=>{
  const {ack,requests,get,tap}=openBook();
  await ack({server:3});tap('.book-pencil');assert.match(get('.book-picker').textContent,/读取失败/);
  tap('.book-picker-retry');await ack();get('.book-picker').querySelectorAll('.book-picker-group')[2].click();
  tap('.book-picker-item');requests.at(-1).reject(Error('拒绝'));await settle();await ack();
  assert.match(get('.book-picker').textContent,/未能修改/);assert.equal(get('.iTitle').textContent,'无');
  tap('.book-picker-item');requests.at(-1).resolve({profile:{account:'other',oath:{...grant,equipped:true}}});await settle();
  assert.equal(get('.iTitle').textContent,'无');assert.equal(get('.book-picker-item').getAttribute('aria-pressed'),'false');
});

test('背包快捷入口跳到自己的赛车、精灵、交通工具、勋章与四个生活场景，不借用被访者车辆',()=>{
  const {api,calls,w,tap,e}=openBook();
  for(const [cls,expect] of Object.entries({racer:'cars',medals:'medals',spirit:'spirit',transport:'transport'})){
    api.open();tap('.book-'+cls);assert.deepEqual(calls.splice(0),['close',expect]);
  }
  for(const scene of ['mushroom1','farm','garage','spiritRoom']){
    api.open();tap('.book-'+scene);assert.equal(calls.shift(),'close');assert.equal(calls.shift().scene,scene);
  }
  w.BoxSocial.ownerForScene=()=>'202020';api.open();tap('.book-racer');
  const visit=calls.at(-1);assert.equal(visit.scene,'garage');visit.onReady();assert.equal(calls.length,2);
  w.BoxGame.scene='garage';w.BoxSocial.ownerForScene=()=>e.profile.account;
  visit.onReady();assert.equal(calls.at(-1),'cars');
  e.adopt({...e.profile,server:5,revision:4});visit.onReady();assert.equal(calls.length,3);
});

test('右页仅共享本次背包读回，过期页、跨站、换账号和新开的背包均拦截旧跳转',async()=>{
  const {api,w,e,calls,requests,ack}=openBook();
  const stock={seeds:[{id:'22000002'}]},opened=[];
  w.BoxFarm={active:true,refresh:async()=>true,showDrawer:(...a)=>opened.push(a)};
  await ack({stock});assert.equal(api.stock,stock);
  api.openStock('seeds','unknown',stock);api.openStock('seeds','22000002',{...stock});
  assert.deepEqual(calls,[]);
  api.openStock('seeds','22000002',stock);const visit=calls.at(-1);
  assert.equal(visit.scene,'farm');assert.equal(requests.length,1);
  w.BoxGame.scene='farm';api.open();await visit.onReady();assert.equal(opened.length,0);
  await ack({stock});await api.openStock('seeds','22000002',stock);
  assert.deepEqual(opened,[['seeds',null,'22000002']]);
  assert.equal(api.stock,null);api.open();await ack({stock,server:99});
  assert.ok(api.stockFailed);api.retry();api.retry();assert.equal(requests.length,4);
  await ack({stock});w.BoxGame.scene='mall';api.openStock('seeds','22000002',stock);
  w.BoxGame.scene='farm';e.adopt({...e.profile,account:'new',revision:2});
  await calls.at(-1).onReady();assert.equal(opened.length,1);
});

test('药品只跳转本人当前库存的精灵背包，不进入农场也不直接消费',async()=>{
 const {api,w,ack,calls,requests}=openBook(),stock={medicine:[{id:'spring'}]};
 w.BoxCompanions={openMedicines:id=>calls.push(id)};
 await ack({stock});api.openStock('medicine','leaf',stock);assert.deepEqual(calls,[]);
 api.openStock('medicine','spring',stock);
 assert.equal(calls.at(-1),'spring');assert.equal(requests.length,1);
 assert.equal(api.stock,null);
});

test('点击左页盒龄查看成长手册，关闭后不触发旧入口',async()=>{
  const {api,tap,calls,ack,w}=openBook();await ack();
  w.BoxGame.openGrowth=key=>calls.push(['growth',key]);
  tap('.iAge');api.close();tap('.iAge');
  assert.deepEqual(calls,[['growth','book']]);
});

test('背包跟随图随同种实例和成长改变，不再永远取第一只',()=>{
  const {e,get}=openBook();
  vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../public/legacy/local-companions.js'),'utf8'),e.context);
  const id='numbMonkey',name='火精灵',a={id,name,instanceId:'A',location:'bag',evolution:0},b={...a,instanceId:'B'};
  let rev=1;
  const show=key=>{
    e.adopt({...e.profile,revision:++rev,spirit:id,spiritInstance:key,inventory:{spirits:[a,{...b}]}});
    return get('.book-spirit').querySelector('img').src;
  };
  assert.equal(show('B'),'map/spirit/numbMonkey.png');
  b.evolution=1;b.name='酷酷猴';assert.match(show('B'),/cool-monkey\.svg$/);
  assert.equal(get('.book-spirit').title,'酷酷猴');
  assert.equal(show('A'),'map/spirit/numbMonkey.png');assert.equal(get('.book-spirit').title,name);
});

test('冠军礼 · 从奖励进入活动类，佩戴时自动让出结义称号的位置，可再切回',async()=>{
  const {api,e,ack,requests,get,tap}=openBook();
  const athlete={id:'athlete',equipped:false,title:'奥运健将'},worn={...grant,equipped:true};
  e.adopt({...e.profile,revision:2,athlete:{equipped:false},oath:worn});
  api.showAthlete();await ack({athlete,oath:worn});
  assert.equal(get('.book-picker-item').textContent,'奥运健将');
  assert.equal(get('.iTitle').textContent,worn.title);
  tap('.book-picker-item');
  const write=requests.at(-1);
  assert.deepEqual(JSON.parse(JSON.stringify(write.options.body)),{id:'athlete',equipped:true});
  write.resolve({profile:{...e.profile,oath:grant,athlete:{equipped:true},revision:3}});await settle();
  await ack({athlete:{...athlete,equipped:true}});
  assert.equal(get('.iTitle').textContent,'奥运健将');
  get('.book-picker').querySelectorAll('.book-picker-group')[2].click();
  assert.equal(get('.book-picker-item').getAttribute('aria-pressed'),'false');
  tap('.book-picker-item');const change=requests.at(-1);
  assert.equal(change.options.body.groupId,grant.groupId);
  change.resolve({profile:{...e.profile,oath:worn,athlete:{equipped:false},revision:4}});await settle();
  assert.equal(get('.iTitle').textContent,worn.title);
});
