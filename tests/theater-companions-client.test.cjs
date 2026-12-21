const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
// Run the actual controller with the existing theater DOM/transport fixture.
// Expose only event/profile controls and implement the DOM's existing-node move.
const fixtureSource=fs.readFileSync(path.join(__dirname,'theater-client.test.cjs'),'utf8').replace('return {api:context.BoxTheater,requests,context,document,','return {emit,intervals,setProfile(value){profile=value;emit("box:profile",value);},api:context.BoxTheater,requests,context,document,');
const fixtureContext={require:id=>id==='node:test'?()=>{}:require(id),__dirname,console,setImmediate};
vm.runInNewContext(fixtureSource+'\nglobalThis.harness={setup,sharedState,settle};',fixtureContext);
const {setup,sharedState,settle}=fixtureContext.harness;
function dom(e){
 const prototype=Object.getPrototypeOf(e.document.body);
 prototype.append=function(...nodes){for(const node of nodes){node.remove();node.parentNode=this;node.isConnected=this.isConnected;this.children.push(node);}};
 prototype.insertBefore=function(node,reference){node.remove();const index=this.children.indexOf(reference);assert.notEqual(index,-1);node.parentNode=this;node.isConnected=this.isConnected;this.children.splice(index,0,node);return node;};
}
function adapter(e,ready=Promise.resolve(true)){
 const updates=[],disposed=[];
 e.context.BoxTheaterAvatar={ready:()=>ready,create(){const node=e.document.createElement('div');node.className='sprite theater-native-avatar';return node;},update(node,value){updates.push({node,...value});},dispose(node){if(node)disposed.push(node);}};
 return {updates,disposed};
}
const following=(id,instanceId)=>({id,instanceId,name:'来自真实实例的名称'});
const spirits=e=>e.document.body.querySelectorAll('.theater-following-spirit');
const spirit=(e,account)=>spirits(e).find(node=>node.dataset.actorAccount===account)||null;
const actor=(e,account)=>e.get('[data-account="'+account+'"]');
async function stage({ready}={}){
 const {theaterCatalog}=await import('../server/theater-catalog.mjs'),catalog=theaterCatalog(),e=setup(catalog);dom(e);const renderer=adapter(e,ready);
 const state=sharedState(catalog,{phase:'performing'});state.room.actors[0].followingSpirit=following('dropBaby','own-carried-instance');state.room.actors[1].followingSpirit=following('seedBaby','peer-carried-instance');
 await e.load(state);await settle();return {e,state,renderer};
}
async function update(e,state){const offset=e.requests.length,read=e.api.refresh();await settle();e.ack(e.requests[offset],state);await read;await settle();}

test('current exact actor instances render existing species assets, retain cast order, and never give NPCs companions',async()=>{
 const {e,state}=await stage();assert.equal(spirits(e).length,2);
 for(const member of state.room.actors){const node=spirit(e,member.account);assert.equal(node.dataset.instance,member.followingSpirit.instanceId);assert.equal(node.dataset.spirit,member.followingSpirit.id);assert.equal(node.style.backgroundImage,'url("/legacy/map/spirit/'+member.followingSpirit.id+'.png")');assert.equal(node.getAttribute('aria-hidden'),'true');assert.equal(node.style.left,(member.position.x+28.5)+'px');assert.equal(node.style.top,(member.position.y-30)+'px');}
 const cast=e.get('.theater-stage-cast');for(const member of state.room.actors){const node=actor(e,member.account),companion=spirit(e,member.account);assert.equal(cast.children.indexOf(companion)+1,cast.children.indexOf(node));}
 assert.deepEqual(Array.from(cast.children.filter(node=>node.dataset.account).map(node=>node.dataset.account)),['REAL-2','REAL-1']);
 assert.ok(spirits(e).every(node=>node.dataset.actorAccount==='REAL-1'||node.dataset.actorAccount==='REAL-2'));
 assert.ok(e.requests.every(request=>request.options.method!=='POST'));assert.equal(e.profile.coins,3000);
 const css=fs.readFileSync(path.join(__dirname,'../public/legacy/local-theater.css'),'utf8');assert.match(css,/\.theater-stage-cast>\.theater-following-spirit\{[^}]*width:40px;height:50px[^}]*transition:none;pointer-events:none/);assert.match(css,/\.theater-actor\[data-native=true\]\{[^}]*z-index:0\}/);
});

test('companions interpolate the same actor path during in-flight polls and keep that actor sprite and pose',async()=>{
 const {e,state,renderer}=await stage(),peer=actor(e,'REAL-2'),node=spirit(e,'REAL-2'),native=peer.querySelector('.theater-native-avatar');
 state.room.actors[1].path={from:{x:560,y:400},to:{x:760,y:360},startedAt:100000,endsAt:110000};state.room.actors[1].pose='dance';await update(e,state);
 e.tick(5000);await settle();assert.equal(peer.style.left,'660px');assert.equal(peer.style.top,'380px');assert.equal(node.style.left,'688.5px');assert.equal(node.style.top,'350px');assert.equal(node.dataset.moving,'true');
 assert.equal(actor(e,'REAL-2'),peer);assert.equal(spirit(e,'REAL-2'),node);assert.equal(peer.querySelector('.theater-native-avatar'),native);
 const paint=renderer.updates.filter(row=>row.node===native).at(-1);assert.equal(paint.pose,'dance');assert.equal(paint.path,state.room.actors[1].path);assert.equal(paint.moving,true);
 e.tick(5000);await settle();assert.equal(node.style.left,'788.5px');assert.equal(node.style.top,'330px');assert.equal(node.dataset.moving,'false');assert.ok(e.requests.every(request=>request.options.method!=='POST'));
});

test('same species does not merge distinct actors, and switching the followed instance changes only that companion',async()=>{
 const {e,state}=await stage(),own=spirit(e,'REAL-1'),peer=spirit(e,'REAL-2'),wrapper=actor(e,'REAL-2');state.room.actors[1].followingSpirit=following('dropBaby','different-peer-instance');await update(e,state);
 assert.equal(spirits(e).length,2);assert.equal(spirit(e,'REAL-1'),own);assert.equal(spirit(e,'REAL-2'),peer);assert.notEqual(own.dataset.instance,peer.dataset.instance);assert.equal(peer.dataset.instance,'different-peer-instance');assert.equal(actor(e,'REAL-2'),wrapper);
 for(const id of ['seedBaby','dropBaby','numbMonkey','thunderMice']){state.room.actors[1].followingSpirit=following(id,'current-'+id);await update(e,state);assert.equal(spirit(e,'REAL-2').style.backgroundImage,'url("/legacy/map/spirit/'+id+'.png")');}
});

test('absent, blocked and malformed public companion data removes only its sprite and does not substitute inventory or NPCs',async()=>{
 const {e,state}=await stage(),own=spirit(e,'REAL-1'),wrapper=actor(e,'REAL-2');
 const invalid=[null,undefined,{},following('unknown','instance'),following('dropBaby',''),following('dropBaby','   '),following('dropBaby','bad\u0000instance'),following('dropBaby','x'.repeat(81)),following('../../private','instance')];
 for(const value of invalid){state.room.actors[1].followingSpirit=value;await update(e,state);assert.equal(spirit(e,'REAL-2'),null);assert.equal(spirit(e,'REAL-1'),own);assert.equal(actor(e,'REAL-2'),wrapper);assert.equal(spirits(e).length,1);}
 state.room.actors[1].followingSpirit=following('seedBaby','new-authorized-instance');await update(e,state);assert.equal(spirit(e,'REAL-2').dataset.instance,'new-authorized-instance');assert.equal(spirits(e).length,2);
});

test('a confirmed block, new follow or departure is reconciled during Chinese composition without replacing the input',async()=>{
 const {e,state}=await stage(),input=e.get('.theater-chat-input'),peer=actor(e,'REAL-2'),old=spirit(e,'REAL-2');input.focus();input.emit('compositionstart');input.value='中文尚未发出';
 state.room.actors[1].followingSpirit=null;await update(e,state);assert.equal(e.get('.theater-chat-input'),input);assert.equal(spirit(e,'REAL-2'),null);assert.equal(old.parentNode,null);assert.equal(actor(e,'REAL-2'),peer);
 state.room.actors[1].followingSpirit=following('thunderMice','new-follow-during-ime');await update(e,state);const fresh=spirit(e,'REAL-2'),cast=e.get('.theater-stage-cast');assert.ok(fresh);assert.notEqual(fresh,old);assert.equal(cast.children.indexOf(fresh)+1,cast.children.indexOf(peer));assert.equal(e.get('.theater-chat-input'),input);
 state.room.actors=state.room.actors.filter(member=>member.account!=='REAL-2');await update(e,state);assert.equal(spirit(e,'REAL-2'),null);assert.equal(actor(e,'REAL-2'),null);assert.equal(e.get('.theater-chat-input'),input);input.emit('compositionend');assert.equal(e.get('.theater-chat-input').value,'中文尚未发出');
});

test('confirmed room replacement clears previous-room companions even while composition defers new actor construction',async()=>{
 const {e,state}=await stage(),old=Array.from(spirits(e)),input=e.get('.theater-chat-input');input.focus();input.emit('compositionstart');state.room.id='replacement-real-room';await update(e,state);assert.equal(spirits(e).length,0);assert.ok(old.every(node=>node.parentNode===null));assert.equal(e.get('.theater-chat-input'),input);input.emit('compositionend');assert.equal(spirits(e).length,2);assert.ok(spirits(e).every(node=>!old.includes(node)));
});

test('scene, account, server, yard, logout and page departure clear companions and reject an older pending room read',async()=>{
 for(const boundary of ['scene','account','server','yard','logout','pagehide']){
  const {e,state}=await stage(),old=Array.from(spirits(e)),profile={...e.profile};e.tick(1000);await settle();const pending=e.requests.at(-1);assert.equal(pending.url,'/api/theater');
  if(boundary==='scene')e.scene();else if(boundary==='account')e.setProfile({...profile,account:'NEXT-ACTOR'});else if(boundary==='server')e.setProfile({...profile,server:2});else if(boundary==='yard')e.setProfile({...profile,visitOwner:'NEXT-OWNER'});else e.emit(boundary==='logout'?'box:logout':'pagehide');
  assert.equal(e.api.visible,false,boundary);assert.equal(e.get('#theaterLayer'),null,boundary);assert.equal(e.intervals.size,0,boundary);assert.ok(old.every(node=>node.parentNode===null),boundary);
  e.ack(pending,state,{profile});await settle();assert.equal(e.get('#theaterLayer'),null,boundary);assert.equal(spirits(e).length,0,boundary);e.tick(60000);await settle();assert.equal(e.intervals.size,0,boundary);
 }
});

test('companion paint does not wait for native actor loading and late avatar readiness retains the same companion nodes',async()=>{
 let ready;const {e,state}=await stage({ready:new Promise(resolve=>{ready=resolve;})}),old=Array.from(spirits(e));assert.equal(old.length,2);assert.equal(actor(e,'REAL-2').querySelector('.theater-native-avatar'),null);
 ready(true);await settle();assert.ok(actor(e,'REAL-2').querySelector('.theater-native-avatar'));assert.deepEqual(Array.from(spirits(e)),old);assert.equal(spirit(e,'REAL-2').dataset.instance,state.room.actors[1].followingSpirit.instanceId);
});

test('进化跟随在移动及舞台刷新中保留，换回普通精灵重置',async()=>{
  const {e,state}=await stage(),peer=state.room.actors[1];
  vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../public/legacy/local-companions.js'),'utf8'),e.context);
  peer.followingSpirit={...following('numbMonkey','a-fire'),evolutionStage:1};
  await update(e,state);
  assert.match(spirit(e,peer.account).style.backgroundImage,/cool-monkey\.svg/);
  peer.followingSpirit=following('numbMonkey','b-fire');
  await update(e,state);
  assert.match(spirit(e,peer.account).style.backgroundImage,/numbMonkey\.png/);
});
