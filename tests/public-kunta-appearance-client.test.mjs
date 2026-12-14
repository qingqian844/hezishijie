import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {defaultMissionAvatar} from '../server/yinwei-mission-catalog.mjs';
import kuntaFixture from './helpers/auth-kunta-fixture.cjs';

const runtimeSource=readFileSync(new URL('../public/legacy/local-social.js',import.meta.url),'utf8');
const rendererSource=readFileSync(new URL('../public/legacy/local-kunta-appearance.js',import.meta.url),'utf8');
const cardSource=readFileSync(new URL('../public/legacy/local-kunta-card.js',import.meta.url),'utf8');
const originalSource=readFileSync(new URL('../public/legacy/canvas/yinwei/yinwei.js',import.meta.url),'utf8');
const fixtureSource=readFileSync(new URL('./social-card-toast.test.mjs',import.meta.url),'utf8');
const fixturePrefix=fixtureSource.slice(0,fixtureSource.indexOf('\ntest('))
  .replace(/^import .*;\r?\n/gm,'')
  .replace(/const source=readFileSync\([^\n]+\);/,'const source=runtimeSource;')
  .replace(/const kuntaCardSource=readFileSync\([^\n]+\);/,'const kuntaCardSource=cardSource;');
const fixtureContext={runtimeSource,cardSource,vm,console};
vm.runInNewContext(fixturePrefix,fixtureContext);
const plain=value=>JSON.parse(JSON.stringify(value));
function traceContext(){
  const trace=[];
  const context=new Proxy({}, {
    get(target,key){return key in target?target[key]:(...args)=>{trace.push(['call',String(key),...args]);};},
    set(target,key,value){trace.push(['set',String(key),value]);target[key]=value;return true;},
  });
  return {context,trace};
}
function environment(){
  const e=fixtureContext.environment(),canvases=[],create=e.context.document.createElement;
  e.context.document.createElement=tag=>{
    const element=create(tag);
    if(tag==='canvas'){
      const traced=traceContext();element.trace=traced.trace;element.getContext=kind=>kind==='2d'?traced.context:null;canvases.push(element);
    }
    return element;
  };
  vm.runInNewContext(rendererSource,e.context);
  return {...e,canvases};
}
const user=(account,name,avatar)=>({account,name,kunta:null,kuntaAppearance:avatar,progress:{level:1,xp:0,nextLevelXp:100},farm:{level:1},professions:[]});
async function show(e,avatar,account='1002'){
  const pending=e.api.openCard(account);e.ack(e.requests.at(-1),{user:user(account,'已保存形象',avatar)});assert.equal(await pending,true);return e.get('.social-card-book');
}

test('pure renderer draws the same Canvas commands as the editor for every part variant',()=>{
  const start=originalSource.indexOf('var Render = {'),end=originalSource.indexOf('\n};',start)+3;
  const originalContext={};vm.runInNewContext(rendererSource,originalContext);vm.runInNewContext(originalSource.slice(start,end)+'\nglobalThis.originalRenderer=Render;',originalContext);
  const context={setTimeout(){throw Error('unexpected timer');},fetch(){throw Error('unexpected request');},Image(){throw Error('unexpected image');},document:new Proxy({}, {get(){throw Error('unexpected DOM initialization');}})};
  vm.runInNewContext(rendererSource,context);
  for(let i=0;i<29;i++){
    const avatar={...defaultMissionAvatar(),hair:i,brow:i%6,eye:i%11,mouth:i%14,blush:i%9,deco:i%8,hairColor:'#aa1122',skinColor:'#112233',boxColor:'#445566',blushColor:'#ccddee'};
    const old=traceContext(),current=traceContext();
    originalContext.originalRenderer.to({width:177,height:140,getContext:()=>old.context},avatar);
    assert.equal(context.BoxKuntaAppearance.draw({width:177,height:140,getContext:()=>current.context},avatar),true);
    assert.deepEqual(current.trace,old.trace);
  }
  assert.equal(context.BoxKuntaAppearance.draw(null,defaultMissionAvatar()),false);
  assert.equal(context.BoxKuntaAppearance.draw({getContext:()=>null},defaultMissionAvatar()),false);
});

test('real social controller displays only saved cosmetics and keeps all combat numbers and twelve equipment slots unknown',async()=>{
  const e=environment();await e.init();const avatar={...defaultMissionAvatar(),hair:6,eye:4,boxColor:'#112233'};
  const card=await show(e,avatar),canvas=e.get('.social-card-kunta-avatar');
  assert.ok(canvas);assert.equal(canvas.width,177);assert.equal(canvas.height,140);assert.equal(canvas.getAttribute('aria-label'),'已保存的昆塔形象');
  assert.equal(e.get('.social-card-kunta-silhouette'),null);assert.ok(canvas.trace.some(row=>row[0]==='set'&&row[1]==='fillStyle'&&row[2]==='#112233'));
  assert.equal(card.querySelectorAll('.social-card-slot').length,12);assert.equal(card.querySelectorAll('.social-card-lock').length,12);
  assert.equal(card.querySelectorAll('.kunta-main-slot').length,2);assert.equal(card.querySelector('.kunta-main-weapon').getAttribute('aria-label'),'主武器：未公开');assert.equal(card.querySelector('.kunta-main-talisman').getAttribute('aria-label'),'主法宝：未公开');
  assert.match(e.get('.social-card-combat').textContent,/昆塔 Lv—/);assert.match(e.get('.social-card-combat').textContent,/体力：—力量：—敏捷：—属性：未知/);assert.equal(e.get('.kunta-xp').textContent,'—');
  assert.equal(e.requests.at(-1).options.adoptProfile,false);assert.equal(e.context.BoxAPI.getProfile().account,'1001');assert.equal(e.context.BoxAPI.getProfile().coins,3000);
  assert.equal(e.requests.filter(request=>request.options.method).length,0);
});

async function publicKunta(account){
  const privateDto=await kuntaFixture.canonical({account,totalXp:125}),{bag,practice,practiceProgress,busy,combat,...dto}=privateDto;
  const item=value=>{if(value===null)return null;const {instanceId,equippedSlot,...publicItem}=value;return publicItem;};
  dto.loadout={weapon:item(dto.loadout.weapon),talisman:item(dto.loadout.talisman),auxiliary:dto.loadout.auxiliary.map(item)};dto.slots=dto.slots.map(slot=>({...slot,item:item(slot.item)}));return dto;
}

test('real public card uses the matching canonical Kunta projection for fourteen equipment positions and base plus bonus values',async()=>{
  const e=environment();await e.init();const opening=e.api.openCard('1002'),dto=await publicKunta('1002');e.ack(e.requests.at(-1),{user:{...user('1002','真实昆塔',defaultMissionAvatar()),kunta:dto}});assert.equal(await opening,true);
  const card=e.get('.social-card-book');assert.equal(card.querySelectorAll('.social-card-slot').length,12);assert.equal(card.querySelectorAll('.social-card-lock').length,10);assert.equal(card.querySelectorAll('.kunta-main-slot').length,2);assert.equal(card.querySelector('.kunta-main-weapon').getAttribute('aria-label'),'主武器：修炼木剑');assert.equal(card.querySelector('.kunta-main-talisman').getAttribute('aria-label'),'主法宝：修炼符');assert.match(e.get('.social-card-combat').textContent,/昆塔 Lv2/);assert.equal(e.get('.kunta-xp').textContent,'20%');assert.match(e.get('.social-card-combat').textContent,/体力：60 \+4/);assert.match(e.get('.social-card-combat').textContent,/力量：6敏捷：10/);assert.equal(e.requests.filter(request=>request.options.method).length,0);assert.equal(e.profile.account,'1001');assert.equal(e.profile.coins,3000);
});

test('mismatched nested Kunta account never exposes a different actor equipment or statistics on the selected public card',async()=>{
  const e=environment();await e.init();const opening=e.api.openCard('1002');e.ack(e.requests.at(-1),{user:{...user('1002','目标盒子',defaultMissionAvatar()),kunta:await publicKunta('1003')}});assert.equal(await opening,true);assert.ok(e.get('.social-card-kunta-avatar'));assert.equal(e.get('.kunta-main-weapon').getAttribute('aria-label'),'主武器：未公开');assert.match(e.get('.social-card-combat').textContent,/昆塔 Lv—/);assert.match(e.get('.social-card-combat').textContent,/力量：—/);assert.equal(e.get('.social-card-kunta').querySelectorAll('img').length,0);assert.equal(e.profile.account,'1001');
});

test('missing or invalid public cosmetics do not borrow the player portrait, spirit, equipment or a default Kunta',async()=>{
  const invalid=[null,undefined,[],{}, {...defaultMissionAvatar(),hair:29},{...defaultMissionAvatar(),brow:'1'},
    {...defaultMissionAvatar(),eye:-1},{...defaultMissionAvatar(),mouth:1.5},{...defaultMissionAvatar(),blush:9},{...defaultMissionAvatar(),deco:8},
    {...defaultMissionAvatar(),skinColor:'red'},{...defaultMissionAvatar(),boxColor:'url(javascript:bad)'},{...defaultMissionAvatar(),hairColor:'#abcdef\n'},
    {...defaultMissionAvatar(),blushColor:'#ff000000'}];
  const e=environment();await e.init();
  for(const avatar of invalid){
    const pending=e.api.openCard('1002');e.ack(e.requests.at(-1),{user:{...user('1002','无合法形象',avatar),skin:'pink',followingSpirit:{id:'dropBaby',level:7,hp:46,avatar:defaultMissionAvatar()}}});
    assert.equal(await pending,true);assert.equal(e.get('.social-card-kunta-avatar'),null);assert.ok(e.get('.social-card-kunta-silhouette'));
    assert.match(e.get('.social-card-combat').textContent,/力量：—/);
  }
  assert.equal(e.canvases.length,0,'invalid data never starts a Canvas drawing');
});

test('switching the selected target discards an older appearance response and never draws its colors',async()=>{
  const e=environment();await e.init();
  const first=e.api.openCard('1002'),old=e.requests.at(-1),second=e.api.openCard('1003'),current=e.requests.at(-1);
  e.ack(current,{user:user('1003','当前形象',{...defaultMissionAvatar(),boxColor:'#112233'})});assert.equal(await second,true);
  const retained=e.get('.social-card-kunta-avatar');
  e.ack(old,{user:user('1002','过期形象',{...defaultMissionAvatar(),boxColor:'#fedcba'})});assert.equal(await first,false);
  assert.equal(e.get('.social-card-kunta-avatar'),retained);assert.equal(e.canvases.length,1);
  assert.ok(!retained.trace.some(row=>row.includes('#fedcba')));
});

test('closing, changing account, changing scene, pagehide and logout remove a shown appearance and reject a pending old read',async()=>{
  const boundaries={
    close:e=>e.api.closeCard(),
    account:e=>e.adopt({...e.context.BoxAPI.getProfile(),account:'1009',name:'另一个账号',revision:1}),
    scene:e=>e.context.BoxScenes.load('farm'),
    pagehide:e=>e.emit('pagehide'),
    logout:e=>e.emit('box:logout'),
  };
  for(const [label,leave] of Object.entries(boundaries)){
    const e=environment();await e.init();await show(e,defaultMissionAvatar());assert.ok(e.get('.social-card-kunta-avatar'),label);
    const pending=e.api.openCard('1003'),read=e.requests.at(-1);leave(e);
    assert.equal(e.get('.social-card-kunta-avatar'),null,label);assert.equal(e.get('.social-card-book'),null,label);
    e.ack(read,{user:user('1003','迟到形象',{...defaultMissionAvatar(),hair:7})});assert.equal(await pending,false,label);
    assert.equal(e.get('.social-card-kunta-avatar'),null,label);assert.equal(e.canvases.length,1,label+' must not draw a late shape');
  }
});

test('public renderer ignores extra properties and copies validated cosmetics without retaining caller objects',()=>{
  const context={};vm.runInNewContext(rendererSource,context);
  const input={...defaultMissionAvatar(),boxColor:'#ABCDEF',level:99,loadout:{weapon:{atk:999}},privateCanary:'not-used'};
  const projected=context.BoxKuntaAppearance.validate(input);
  assert.deepEqual(plain(projected),{...defaultMissionAvatar(),boxColor:'#abcdef'});assert.equal(projected.privateCanary,undefined);
  input.eye=5;assert.equal(projected.eye,0);assert.equal(context.BoxKuntaAppearance.validate(Object.create(defaultMissionAvatar())),null);
});
