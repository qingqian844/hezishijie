import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const read=path=>fs.readFileSync(new URL(path,import.meta.url),'utf8');
const source=read('../public/legacy/local-game.js'),travelSource=read('../public/legacy/local-travel.js'),routesSource=read('../public/legacy/local-travel-routes.js'),apiSource=read('../public/legacy/local-api.js');
const profileFixture=read('./game-profile.test.mjs'),start=profileFixture.indexOf('function setup('),end=profileFixture.indexOf('\nfunction position(e)',start);
assert.ok(start>=0&&end>start,'reuse the full game/controller fixture');
const setupSource=profileFixture.slice(start,end);
const npcFixture=read('./episode2-generic-npc-dialogue.test.mjs'),domStart=npcFixture.indexOf('function installDOM(ctx)'),environmentStart=npcFixture.indexOf('\nfunction environment(',domStart),environmentEnd=npcFixture.indexOf('\nfunction savedProfile(',environmentStart);
assert.ok(domStart>=0&&environmentStart>domStart&&environmentEnd>environmentStart,'reuse the actual API transport and DOM adapters');
const descendants=element=>(element.children||[]).flatMap(child=>[child,...descendants(child)]);
const installDOM=vm.runInNewContext(npcFixture.slice(domStart,environmentStart)+'\ninstallDOM;',{descendants});
const sceneMatch=read('../public/legacy/local-scenes.js').match(/const SCENES\s*=\s*(\{[^\r\n]+\});/);
assert.ok(sceneMatch,'use actual scene identities');
const scenes=JSON.parse(sceneMatch[1]),flush=()=>new Promise(resolve=>setImmediate(resolve));
const createEnvironment=vm.runInNewContext(npcFixture.slice(environmentStart,environmentEnd)+'\nenvironment;',{vm,source,travelSource,routesSource,apiSource,scenes,setupSource,flush,installDOM,AbortController});
const hats=[{claim:'space',hotspot:'getSpaceCap',scene:'mall',alias:'10007',name:'太空头盔',autoEquip:false},{claim:'shark',hotspot:'getSharkCap',scene:'matou',alias:'10033',name:'鲨鱼帽',autoEquip:true}];

// The complete production game and BoxAPI perform the actual request/adoption.
// These adapters only control authenticated HTTP replies and room readiness.
function environment(hat){
  const e=createEnvironment();e.ctx.BoxScenes.load(hat.scene);e.ctx.BoxOnline.ready=true;
  e.claim=()=>e.ctx.onSceneHotspot(hat.hotspot,hat.name,{scene:hat.scene});
  e.grant=()=>({...e.profile(),revision:e.profile().revision+1,scene:hat.scene,
    outfit:{...e.profile().outfit,hat:hat.autoEquip?hat.claim:e.profile().outfit.hat},
    inventory:{...e.profile().inventory,caps:[...e.profile().inventory.caps,[hat.claim,hat.name,0,'Infinity']]}});
  return e;
}
function granted(e,hat){return e.profile().inventory.caps.filter(row=>row[0]===hat.claim);}
function notices(e){return e.notices.filter(row=>row.title==='太空头盔'||row.title==='鲨鱼帽');}
function onlyClaim(e,hat){
  assert.equal(e.requestCalls.length,1);assert.equal(e.transport.length,1);
  const request=e.requestCalls[0];assert.equal(request.path,'/api/claims');assert.equal(request.options.method,'POST');assert.equal(request.options.adoptProfile,false);
  assert.deepEqual({...request.options.body},{claim:hat.claim});
  assert.deepEqual(JSON.parse(e.transport[0].options.body),{claim:hat.claim});
}

test('real hat hotspots send one authenticated claim and only the confirmed grant may change inventory or equip shark',async()=>{
  for(const hat of hats){
    const e=environment(hat),before=JSON.stringify(e.profile()),identity=e.ctx.BoxGame.profile;
    e.claim();e.claim();onlyClaim(e,hat);assert.equal(JSON.stringify(e.profile()),before);assert.equal(notices(e).length,0);
    const value=e.grant();e.ack(0,{profile:value,alreadyOwned:false});await flush();
    assert.equal(e.profile(),value);assert.equal(e.ctx.BoxGame.profile,identity);assert.equal(granted(e,hat).length,1);
    assert.equal(e.profile().outfit.hat,hat.autoEquip?'shark':'default');assert.equal(e.profile().coins,120);
    assert.equal(e.ctx.BoxGame.currentScene,hat.scene);assert.equal(notices(e).length,1);
    assert.match(notices(e)[0].text,hat.autoEquip?/已经帮你戴上/:/已放入背包.*盒帽栏戴上/);
  }
});

test('wrong scene, unjoined room and pagehide cannot issue a hat claim even through the real hotspot callback',()=>{
  for(const hat of hats){
    const e=environment(hat),before=JSON.stringify(e.profile());
    e.ctx.BoxOnline.ready=false;e.claim();assert.equal(e.transport.length,0);assert.match(e.notices.at(-1).text,/场景正在连接/);
    e.ctx.BoxOnline.ready=true;e.ctx.BoxScenes.load('coffee2');e.claim();assert.equal(e.transport.length,0);
    e.ctx.BoxScenes.load(hat.scene);e.event('pagehide');e.claim();assert.equal(e.transport.length,0);
    assert.equal(JSON.stringify(e.profile()),before);
  }
});

test('leaving or returning to the claim scene preserves the committed same-account grant while suppressing late UI and navigation',async()=>{
  for(const hat of hats)for(const roundtrip of [false,true]){
    const e=environment(hat);e.claim();const value=e.grant();e.ctx.BoxScenes.load('coffee2');if(roundtrip)e.ctx.BoxScenes.load(hat.scene);
    const loads=[...e.sceneLoads],current=e.ctx.BoxGame.currentScene,count=e.notices.length;
    e.ack(0,{profile:value});await flush();
    assert.equal(granted(e,hat).length,1);assert.equal(e.profile().outfit.hat,hat.autoEquip?'shark':'default');
    assert.equal(e.ctx.BoxGame.currentScene,current);assert.deepEqual([...e.sceneLoads],loads);assert.equal(e.notices.length,count);
  }
});

test('logout, parent logout, changed actor/station and page lifetimes reject a late grant before BoxAPI adoption',async()=>{
  const invalidations=[
    ['logout',e=>e.event('box:logout')],['parent logout',e=>e.parentLogout()],
    ['account changed',e=>e.adoptReal({...e.profile(),account:'2002',revision:2})],
    ['account roundtrip',e=>{e.adoptReal({...e.profile(),account:'2002',revision:2});e.adoptReal({...e.profile(),account:'1001',revision:3});}],
    ['station changed',e=>e.adoptReal({...e.profile(),server:4,revision:2})],
    ['station roundtrip',e=>{e.adoptReal({...e.profile(),server:4,revision:2});e.adoptReal({...e.profile(),server:3,revision:3});}],
    ['pagehide',e=>e.event('pagehide')],
    ['restored page',e=>{e.event('pagehide');e.ctx.dispatchEvent(new e.ctx.CustomEvent('pageshow',{persisted:true}));}]
  ];
  for(const hat of hats)for(const [reason,invalidate] of invalidations){
    const e=environment(hat);e.claim();const value=e.grant();invalidate(e);
    const before=JSON.stringify(e.profile()),count=e.notices.length,loads=[...e.sceneLoads];
    e.ack(0,{profile:value});await flush();
    assert.equal(JSON.stringify(e.profile()),before,hat.claim+': '+reason);assert.equal(e.notices.length,count,reason);
    assert.deepEqual([...e.sceneLoads],loads,reason);assert.equal(granted(e,hat).length,0,reason);
  }
});

test('an older hat ACK cannot override a later unequip; owned numeric aliases retain their exact row and outfit',async()=>{
  for(const hat of hats){
    const e=environment(hat);e.claim();const value=e.grant();e.adoptReal({...value,revision:value.revision+1,outfit:{hat:'default'}});
    e.ack(0,{profile:value});await flush();
    assert.equal(e.profile().revision,3);assert.equal(granted(e,hat).length,1);assert.equal(e.profile().outfit.hat,'default');
    assert.doesNotMatch(notices(e).at(-1).text,/已经帮你戴上/);
    const owned=environment(hat),row=[hat.alias,'旧名称',7,'旧有效期'];
    owned.adoptReal({...owned.profile(),revision:2,outfit:{hat:'10022'},inventory:{...owned.profile().inventory,caps:[row]}});
    owned.claim();const result={...owned.profile(),revision:3};owned.ack(0,{profile:result,alreadyOwned:true});await flush();
    assert.equal(owned.profile().inventory.caps.length,1);assert.equal(owned.profile().inventory.caps[0],row);assert.equal(owned.profile().outfit.hat,'10022');
    assert.match(notices(owned).at(-1).text,/已经有.*背包的盒帽栏使用/);
  }
});

test('failed claims permit a deliberate retry and stale errors or malformed ACK identities cannot mutate inventory or show success',async()=>{
  for(const hat of hats){
    const e=environment(hat),before=JSON.stringify(e.profile());e.claim();e.transport[0].resolve({message:'暂时无法连接'},503);await flush();
    assert.equal(JSON.stringify(e.profile()),before);assert.match(e.notices.at(-1).text,/暂时无法连接/);
    e.claim();assert.equal(e.transport.length,2);e.ack(1,{profile:e.grant()});await flush();assert.equal(granted(e,hat).length,1);
    const stale=environment(hat);stale.claim();stale.ctx.BoxScenes.load('coffee2');const count=stale.notices.length;
    stale.transport[0].resolve({message:'旧场景错误'},503);await flush();assert.equal(stale.notices.length,count);assert.equal(granted(stale,hat).length,0);
    for(const corrupt of [p=>({...p,account:'2002'}),p=>({...p,server:4}),p=>({...p,revision:'2'})]){
      const invalid=environment(hat),snapshot=JSON.stringify(invalid.profile());invalid.claim();invalid.ack(0,{profile:corrupt(invalid.grant())});await flush();
      assert.equal(JSON.stringify(invalid.profile()),snapshot);assert.equal(notices(invalid).length,0);
    }
  }
});

test('the station sign claims the exact pack once without equipping or showing a late receipt',async()=>{
  const hat={claim:'christmas',scene:'1',hotspot:'free-gift',name:'圣诞帽'};
  for(const leave of [true,false]){
    const e=environment(hat),p=e.profile();
    e.claim();e.claim();onlyClaim(e,hat);
    if(leave)e.ctx.BoxScenes.load('newYearPlaza');
    e.ack(0,{profile:{...p,revision:p.revision+1,inventory:{...p.inventory,caps:[...p.inventory.caps,['10084','圣诞帽',0,'Infinity']]}}});
    await flush();assert.equal(e.profile().inventory.caps.at(-1)[0],'10084');
    assert.equal(e.profile().outfit.hat,p.outfit.hat);
    assert.equal(e.notices.filter(n=>n.title==='圣诞帽').length,leave?0:1);
  }
});

test('绿色小卫士和小蜜蜂分别在沙漠和广场可用，变身只在服务器确认后发生',async()=>{
  for(const hat of [{claim:'guard',scene:'6',hotspot:'getGuardCap',name:'绿色小卫士'},
    {claim:'bee',scene:'square',hotspot:'beeIncubator',name:'蜜蜂孵化器',autoEquip:true}]){
    const e=environment(hat),p=e.profile();
    e.claim();e.claim();onlyClaim(e,hat);
    assert.deepEqual(e.profile(),p);
    e.ack(0,{profile:e.grant()});await flush();
    assert.equal(granted(e,hat).length,1);assert.equal(e.profile().outfit.hat,hat.autoEquip?'bee':p.outfit.hat);
    assert.equal(e.notices.at(-1).title,hat.name);
    if(hat.autoEquip){e.claim();assert.match(e.notices.at(-1).text,/已经变成/);onlyClaim(e,hat);}
  }
});

test('沉睡器先确认：拒绝、离场或断开后不可换帽，确认后才同步穿戴',async()=>{
  const hat={claim:'avatar',scene:'dinosaur',hotspot:'avatarMachine',name:'沉睡器'};
  for(const action of ['cancel','leave','offline','confirm']){
    const e=environment(hat);e.claim();e.claim();
    assert.equal(e.prompts.length,1);assert.match(e.prompts[0].options.text,/免费领取并戴上/);
    assert.equal(e.requestCalls.length,0);
    if(action==='leave')e.ctx.BoxScenes.load('beach');
    if(action==='offline')e.ctx.BoxOnline.ready=false;
    e.prompts[0].resolve(action!=='cancel');await flush();
    if(action!=='confirm'){assert.equal(e.requestCalls.length,0);continue;}
    onlyClaim(e,hat);const p=e.profile();
    e.ack(0,{profile:{...p,revision:p.revision+1,outfit:{hat:'zztest'},
      inventory:{...p.inventory,caps:[...p.inventory.caps,['zztest','阿凡达帽',0,'Infinity']]}}});
    await flush();assert.equal(e.profile().outfit.hat,'zztest');assert.match(e.notices.at(-1).text,/龙嘴/);
  }
});

test('太空头盔领取回执可以转去背包；只在原角色和原场景定位，不自动换帽',async()=>{
  for(const mode of ['取消','换场','背包']){
    const hat=hats[0],e=environment(hat);let locate=[],response;
    e.ctx.swal=options=>{e.notices.push(options);return new Promise(resolve=>{response=resolve;});};e.ctx.swal.close=()=>{};
    e.ctx.BoxInventory.locateHat=ids=>locate.push(...ids);
    e.claim();e.ack(0,{profile:e.grant(),alreadyOwned:false});await flush();
    assert.equal(e.notices.at(-1).buttons[1],'去背包');
    if(mode==='换场')e.ctx.BoxScenes.load('3');
    response(mode!=='取消');await flush();
    assert.equal(locate.includes(hat.alias),mode==='背包');assert.equal(e.profile().outfit.hat,'default');onlyClaim(e,hat);
  }
});
