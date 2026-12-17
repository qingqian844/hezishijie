import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {createMallFixture,settle} from './helpers/mall-dom-fixture.mjs';

const source=readFileSync(new URL('../public/legacy/local-knights.js',import.meta.url),'utf8');
async function setup(t){
  const {document}=await createMallFixture();
  // Borrow only the lightweight DOM, not the mall's browser state or requests.
  const proto=Object.getPrototypeOf(document.body);
  Object.defineProperties(proto,{
    firstChild:{get(){return this.children[0];}},lastChild:{get(){return this.children.at(-1);}},
    focus:{value(){document.activeElement=this;}}
  });
  document.getElementById=id=>document.querySelector('#'+id);
  let profile={account:'1000001',server:1,revision:3,scene:'2',outfit:{hat:'default'},inventory:{caps:[]}};
  const requests=[],sends=[],adopted=[],timers=new Map(),events=new EventTarget();
  const online={ready:false,room:{scene:'2',server:1},sceneEpoch:'1:1',knight:data=>sends.push(data)};
  const scenes={current:'2'},fire=name=>events.dispatchEvent(new Event(name));
  const window=Object.assign(events,{document,BoxScenes:scenes,BoxOnline:online,
    BoxAPI:{
      getProfile:()=>profile,
      request:(url,options)=>new Promise(resolve=>requests.push({url,options,resolve})),
      adopt:p=>{profile=p;adopted.push(p);fire('box:profile');return profile;}
    },BoxGame:{travelTo:(id,options)=>{scenes.current=id;fire('box:scenechanged');options.onReady();}}});
  vm.runInNewContext(source,{window,AbortController,
    setTimeout:(fn,ms)=>timers.set(fn,ms)&&fn,clearTimeout:id=>timers.delete(id),
    setInterval:(fn,ms)=>timers.set(fn,ms)&&fn,clearInterval:id=>timers.delete(id)});
  const ticket=window.BoxKnights;
  t.after(()=>{fire('pagehide');assert.equal(timers.size,0);});
  const data={suits:['雷神•赤电','勇者•铁龙','天煞•邪牙'].map((name,i)=>({id:String(10186+i),name})),
    lease:null,minutes:30,version:0,profile:{...profile,scene:'raceTrack',revision:4}};
  const buttons=()=>document.querySelectorAll('.iron-button');
  const click=name=>{
    const b=buttons().find(e=>(e.getAttribute('aria-label')||e.textContent)===name);
    assert.ok(b,name+' not found');b.click();
  };
  const arrive=()=>{online.ready=true;online.room.scene='raceTrack';fire('box:room-ready');};
  const enter=()=>{
    ticket.ask({current:()=>true,name:'铁龙',hatId:'10187',target:'1000002'});
    click('去赛车场');
  };
  return {online,ticket,data,click,fire,enter,arrive,timers,requests,sends,adopted,
    text:()=>document.querySelector('.iron-layer')?.textContent||''};
}

test('从乐园点骑士去租用：画面先到、房间后到，不误用旧场景或抢开 ATM',async t=>{
  const x=await setup(t);x.enter();await settle();
  assert.match(x.text(),/正在打开租用柜台/);assert.equal(x.requests.length,0);
  x.online.ready=true;x.fire('box:room-ready');await settle();
  assert.equal(x.requests.length,0);
  x.arrive();x.arrive();await settle();assert.equal(x.requests.length,1);
  const req=x.requests[0];assert.equal(req.url,'/api/knights');assert.equal(req.options.adoptProfile,false);
  req.resolve(x.data);await settle();assert.equal(x.adopted.length,1);
  assert.match(x.text(),/免费租用并穿上/);
  x.click('天煞•邪牙');x.click('上一方向');assert.match(x.text(),/左前 · 天煞•邪牙/);
  x.click('免费租用并穿上');await settle();
  assert.deepEqual({...x.requests[1].options.body},{account:'1000001',server:1,id:'10188',previous:'',version:0});
  x.click('关闭铁腕骑士');assert.equal(x.requests[1].options.signal.aborted,true);
  x.requests[1].resolve(x.data);await settle();assert.equal(x.text(),'');assert.equal(x.adopted.length,1);
});

test('柜台等候超时可重新核对，换线时不接收旧回包，离场清理监听',async t=>{
  const x=await setup(t);x.enter();
  for(const [fn,ms] of x.timers)if(ms===8000)fn();
  await settle();assert.match(x.text(),/赛车场尚未连接/);assert.doesNotMatch(x.text(),/ATM/);
  x.arrive();await settle();assert.equal(x.requests.length,0);x.click('重新核对');await settle();
  x.online.sceneEpoch='2:1';x.requests[0].resolve(x.data);await settle();
  assert.equal(x.adopted.length,0);assert.match(x.text(),/重新核对/);
  x.online.ready=false;x.click('重新核对');x.fire('box:scenechanged');x.arrive();await settle();
  assert.equal(x.requests.length,1);assert.equal(x.text(),'');
});

test('确认装备时不接另一场邀约；不处理非本服、本账号的对局消息',async t=>{
  const x=await setup(t);x.enter();x.arrive();await settle();
  const offer={phase:'invite',id:'battle',type:'knight',scene:'raceTrack',server:1,account:'1000001',
    self:1,fighters:[{name:'铁龙',hat:'10187'},{name:'赤电',hat:'10186'}]};
  for(const patch of [{scene:'2'},{account:'1000002'},{server:2}])x.ticket.receive({...offer,...patch});
  assert.equal(x.sends.length,0);
  x.ticket.receive(offer);assert.deepEqual({...x.sends[0]},{op:'cancel',id:'battle'});
  x.requests[0].resolve(x.data);await settle();assert.match(x.text(),/免费租用/);
});
