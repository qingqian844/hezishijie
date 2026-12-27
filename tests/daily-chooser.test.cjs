'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const {createMissionCraftHarness,initialProfile,missionState,clone,settle}=require('./helpers/mission-craft-1019-client-harness.cjs');
const dir=path.resolve(__dirname,'../public/legacy/canvas/daily');
const page=fs.readFileSync(path.join(dir,'index.html'),'utf8'),code=fs.readFileSync(path.join(dir,'daily.js'),'utf8');
function chooser(extra={}){
 const p={account:'1234567',server:2,scene:'4',...extra},events=new Map(),keys={},sent=[],origin='http://local.test';
 const nodes=Object.fromEntries([...page.matchAll(/ id="([^"]+)"/g)].map(([,id])=>[id,{id,disabled:true,
  classList:{toggle(name,yes){assert.equal(name,'done');nodes[id].done=yes;}}}]));
 const net={ready:true,sceneEpoch:'a:0',room:{scene:p.scene,server:p.server,owner:p.visitOwner||''}};
 const host={BoxScenes:{current:p.scene},BoxGame:{scene:p.scene},BoxAPI:{getProfile:()=>p},BoxOnline:net,
  addEventListener:(name,f)=>events.set(name,f),removeEventListener:(name,f)=>{if(events.get(name)===f)events.delete(name);},
  postMessage:(value,to)=>{assert.equal(to,origin);sent.push(clone(value));}};
 const window={parent:host,frameElement:{isConnected:true},location:{origin},document:{getElementById:id=>nodes[id]},addEventListener:(name,f)=>keys[name]=f};
 vm.runInNewContext(code,{window});
 return {nodes,events,keys,p,net,sent,window,host,emit:name=>events.get(name)?.({type:name}),click:id=>nodes[id].onclick()};
}
test('每日委托 · 选择页复用本地图片，三项都可以看状态，点击只发指路',()=>{
 const ids=['book','honey','sweep','cow'];
 for(const [,asset] of page.matchAll(/(?:src|href)="([^"?]+)(?:\?[^"]*)?"/g))assert.ok(fs.existsSync(path.resolve(dir,asset)),asset);
 for(const id of ids){
  const e=chooser({honeyStory:{step:1},yardStories:{sweep:2,cow:3}});
  assert.equal(e.nodes.count.textContent,'已完成 1 / 3');
  assert.equal(e.nodes.honeyState.textContent,'找广场的地瓜');
  assert.equal(e.nodes.sweepState.textContent,'继续委托');
  assert.equal(e.nodes.cow.done,true);
  assert.equal(e.nodes[id].disabled,false);assert.deepEqual(e.sent,[]);
  e.click(id);e.click(id);e.click('book');
  assert.deepEqual(e.sent,[{type:'box-world:journey-go',rule:'daily',target:{account:'1234567',server:2,scene:'4'},destination:id}]);
  e.window.BoxDaily.close();assert.equal(e.events.size,0);
 }
});
test('每日委托 · 老角色缺字段仍可查看，回执更新只刷新状态，访客身份留在当前窗口',()=>{
 const e=chooser({scene:'home',visitOwner:'7012345'});
 for(const id of ['honey','sweep','cow'])assert.equal(e.nodes[id+'State'].textContent,'查看委托');
 e.p.yardStories={sweep:1,cow:1};e.emit('box:profile');
 assert.equal(e.nodes.sweepState.textContent,'找广场的地瓜');assert.equal(e.nodes.cowState.textContent,'找牧场的小妞');
 e.p.honeyStory={step:3};e.p.yardStories={sweep:3,cow:3};e.emit('box:profile');
 assert.equal(e.nodes.count.textContent,'已完成 3 / 3');assert.deepEqual(e.sent,[]);
 e.click('sweep');assert.equal(e.sent.length,1);assert.doesNotMatch(JSON.stringify(e.sent),/7012345/);
 e.keys.pagehide();assert.equal(e.events.size,0);
});
test('每日委托 · 换人、换站、房主变化、断线和过期点击都不跳转，Esc 退出',()=>{
 for(const change of [
  e=>e.net.ready=false,e=>e.net.sceneEpoch='b:0',e=>e.net.room.owner='other',e=>e.p.visitOwner='other',
  e=>e.p.account='other',e=>e.p.server=5,e=>e.p.scene='1',e=>e.net.room.server=4,
  e=>e.host.BoxGame.scene='square',e=>e.host.BoxScenes.loading=true,e=>e.window.frameElement.isConnected=false,e=>e.p.visitTeamId=2,e=>e.emit('box:logout'),e=>e.emit('box:scenechanged')
 ]){
  const e=chooser();change(e);e.click('cow');
  assert.deepEqual(e.sent,[]);assert.equal(e.nodes.cow.disabled,true);assert.equal(e.events.size,0);
 }
 const malformed=chooser({yardStories:{cow:4}});assert.equal(malformed.nodes.honey.disabled,true);
 malformed.click('book');assert.deepEqual(malformed.sent,[{type:'box-world-close-game'}]);
 const e=chooser();e.keys.keydown({key:'Escape'});e.click('sweep');
 assert.deepEqual(e.sent,[{type:'box-world-close-game'}]);assert.equal(e.events.size,0);
});
test('每日委托 · 公民和剧情入口改开选择页，旧点击无效，三个委托不占公民任务位',async t=>{
 for(const tales of [false,true]){
  const e=await createMissionCraftHarness({withCraft:false,profile:initialProfile()});
  t.after(()=>e.pagehide());const opened=[];
  Object.assign(e.context.BoxGame,{openDaily:()=>opened.push('daily'),openHoney:()=>opened.push('honey'),openSeal:()=>{}});
  e.missions.open();await settle();e.ack(e.requests.at(-1),missionState());await settle();
  const before=clone(e.missions.state),count=e.calls.length,old=e.button('每日任务');
  e.button('剧情任务').click();if(!tales)e.button('剧情任务').click();
  old.click();assert.deepEqual(opened,[]);
  const btn=e.button('每日任务');btn.click();btn.click();
  assert.deepEqual(opened,['daily']);assert.equal(e.calls.length,count);assert.deepEqual(clone(e.missions.state),before);
 }
});
