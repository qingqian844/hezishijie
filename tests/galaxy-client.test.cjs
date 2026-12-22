const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const source=fs.readFileSync(path.join(__dirname,'../public/legacy/local-galaxy-parts.js'),'utf8'),settle=()=>new Promise(resolve=>setImmediate(resolve));
async function setup(){
  const {galaxyCatalog}=await import('../server/galaxy-parts-catalog.mjs'),catalog=galaxyCatalog(),calls=[],moves=[],frames=[],events={};let scene='10',profile={account:'4234567',revision:0,coins:3000,inventory:{items:[]}},uuid=0;
  const descendants=node=>node.children.flatMap(child=>[child,...descendants(child)]);
  class Node{constructor(tag){this.tagName=tag;this.children=[];this.parentNode=null;this.style={};this.dataset={};this.attributes={};this.handlers={};this.hidden=false;this.disabled=false;this.textContent='';}append(...nodes){for(const node of nodes){node.parentNode=this;this.children.push(node);}}remove(){if(this.parentNode)this.parentNode.children=this.parentNode.children.filter(node=>node!==this);this.parentNode=null;}setAttribute(key,value){this.attributes[key]=String(value);}addEventListener(type,fn){this.handlers[type]=fn;}click(){if(!this.disabled)this.handlers.click?.({stopPropagation(){}});}}
  const body=new Node('body'),map=new Node('div');map.id='mapContainer';body.append(map);const document={body,createElement:tag=>new Node(tag),getElementById:id=>[body,...descendants(body)].find(node=>node.id===id)||null};
  const emit=(type,detail)=>{for(const fn of events[type]||[])fn({detail});};
  const root={document,Map,console,crypto:{randomUUID:()=>`galaxy-ui-nonce-${++uuid}`},BoxScenes:{get current(){return scene;}},BoxAPI:{getProfile:()=>profile,adopt(next){if(next.account===profile.account&&next.revision>=profile.revision){profile=next;emit('box:profile',next);}return profile;},request(url,options){return new Promise((resolve,reject)=>calls.push({url,options,resolve,reject}));}},BoxOnline:{ready:true,flushMovement(){frames.push('flush');return Promise.resolve(true);}},BoxGame:{moveTo(x,y,instant,options){moves.push({x,y,instant,options});},openFrame(url,title){frames.push({url,title});}},addEventListener(type,fn){(events[type]??=[]).push(fn);}};root.window=root;vm.runInNewContext(source,root);
  const state={parts:catalog.parts.map(part=>({id:part.id,name:part.name,owned:0,claimed:false})),assembled:false,complete:false,canAssemble:false};
  const initial=root.BoxGalaxyParts.init();await settle();calls[0].resolve(catalog);await settle();calls[1].resolve({profile,galaxy:state});await initial;
  const buttons=()=>descendants(body).filter(node=>node.className?.includes('galaxy-part '));
  return{root,catalog,calls,moves,frames,state,document,buttons,get profile(){return profile;},response(state,extra={}){return{profile,galaxy:state,...extra};},scene(next){scene=next;emit('box:scenechanged',{id:next});},account(next){profile={...profile,account:next};emit('box:profile',profile);},settle};
}
function confirmed(x,part=x.catalog.parts[0]) {
  const id='receipt-'+part.id;
  return x.response({...x.state,parts:x.state.parts.map(row=>row.id===part.id?{...row,receiptId:id,owned:1,claimed:true,consumed:false}:row)},{
    profile:{...x.profile,revision:1,inventory:{items:[[part.name,part.id]]}},receiptId:id,pickup:{id,partId:part.id}
  });
}
test('six part hotspots require arrival and a matching receipt; confirm before walking again',async()=>{
  const x=await setup(),part=x.catalog.parts[0];assert.equal(x.buttons().length,6);
  assert.deepEqual(x.buttons().map(button=>[parseFloat(button.style.left)+22,parseFloat(button.style.top)+22]),x.catalog.parts.map(part=>[part.x,part.y]));
  x.buttons()[0].click();assert.equal(x.moves.length,1);assert.equal(x.calls.length,2);assert.equal(x.profile.inventory.items.length,0);
  x.moves[0].options.onArrival();x.moves[0].options.onArrival();await settle();
  assert.deepEqual(x.frames,['flush']);assert.equal(x.calls.length,3);assert.equal(x.calls[2].url,'/api/galaxy/pick');
  assert.deepEqual({...x.calls[2].options.body},{partId:part.id,requestId:'galaxy-ui-nonce-1'});
  assert.equal(x.buttons().length,6);x.calls[2].resolve(confirmed(x));await settle();
  assert.equal(x.buttons().length,5);assert.equal(x.profile.coins,3000);assert.equal(x.profile.inventory.items.length,1);
  const box=x.document.getElementById('galaxyReceipt').children[0];
  assert.equal(box.attributes.role,'alertdialog');assert.equal(box.children[1].children[0].src,part.image);
  assert.equal(box.children[2].children[0].textContent,part.name);
  x.buttons()[0].click();assert.equal(x.moves.length,1);
  x.document.getElementById('galaxyConfirm').click();assert.equal(x.document.getElementById('galaxyReceipt'),null);
  x.buttons()[0].click();assert.equal(x.moves.length,2);
});
test('failed pickup preserves the hotspot and retry reuses its nonce instead of inventing a part',async()=>{const x=await setup();x.buttons()[0].click();x.moves[0].options.onArrival();await settle();const nonce=x.calls[2].options.body.requestId;x.calls[2].reject(Error('连接中断'));await settle();assert.equal(x.buttons().length,6);assert.equal(x.profile.inventory.items.length,0);x.buttons()[0].click();x.moves[1].options.onArrival();await settle();assert.equal(x.calls[3].options.body.requestId,nonce);});
test('scene changes and account changes discard old visual replies, while a same-account acknowledged pickup remains owned',async()=>{const x=await setup();x.buttons()[0].click();x.moves[0].options.onArrival();await settle();x.scene('3');x.calls[2].resolve(confirmed(x));await settle();assert.equal(x.document.getElementById('galaxyParts'),null);assert.equal(x.document.getElementById('galaxyReceipt'),null);assert.equal(x.profile.inventory.items.length,1);const y=await setup();y.buttons()[0].click();y.moves[0].options.onArrival();await settle();const old=y.profile;y.account('4234568');y.calls[2].resolve(y.response({...y.state,complete:true},{profile:{...old,revision:1,coins:9999}}));await settle();assert.equal(y.profile.account,'4234568');assert.equal(y.profile.coins,3000);});
test('assembly opens after actual walking only when all six are acknowledged, and missing parts cannot launch the game',async()=>{const x=await setup();x.scene('peanutplanet');await settle();x.calls[2].resolve(x.response(x.state));await settle();assert.equal(x.root.BoxGalaxyParts.handleHotspot('getno7Cap'),true);await settle();x.calls[3].resolve(x.response(x.state));await settle();assert.equal(x.moves.length,0);assert.equal(x.frames.length,0);assert.match(x.document.getElementById('galaxyNotice').textContent,/收集/);x.root.BoxGalaxyParts.handleHotspot('getno7Cap');await settle();x.calls[4].resolve(x.response({...x.state,complete:true,canAssemble:true,parts:x.state.parts.map(row=>({...row,owned:1,claimed:true}))}));await settle();assert.equal(x.moves.length,1);assert.equal(x.frames.length,0);x.moves[0].options.onArrival();await settle();assert.equal(x.frames.at(-1).url,'canvas/assemble_no7/index.html');});
test('offline and interrupted walks cannot pick up or open an assembly, and assembled owners have no pickup sprites',async()=>{const x=await setup();x.root.BoxOnline.ready=false;x.buttons()[0].click();assert.equal(x.moves.length,0);assert.equal(x.calls.length,2);x.root.BoxOnline.ready=true;x.buttons()[0].click();x.scene('3');x.moves[0].options.onArrival();await settle();assert.equal(x.calls.length,2);const y=await setup();const pending=y.root.BoxGalaxyParts.refresh();await settle();y.calls[2].resolve(y.response({...y.state,assembled:true}));await pending;assert.equal(y.buttons().length,0);});

test('the last movement must be saved before pickup, and a failed or stale confirmation sends no write',async()=>{
  const x=await setup();let confirm;x.root.BoxOnline.flushMovement=options=>{assert.equal(options.wait,true);return new Promise(resolve=>confirm=resolve);};
  x.buttons()[0].click();x.moves[0].options.onArrival();await settle();assert.equal(x.calls.length,2);confirm(false);await settle();assert.equal(x.calls.length,2);assert.match(x.document.getElementById('galaxyNotice').textContent,/位置尚未确认/);
  x.buttons()[0].click();x.moves[1].options.onArrival();await settle();x.scene('3');confirm(true);await settle();assert.equal(x.calls.length,2);
});

test('a missing inventory entry, stale or crossed receipt cannot invent a pickup',async()=>{
  const x=await setup();
  for(const corrupt of [
    v=>{v.profile.inventory.items=[];},v=>{v.pickup.partId='12026';},v=>{v.receiptId='crossed';},
    v=>{v.galaxy.parts[0].claimed=false;},v=>{v.galaxy.parts.pop();},v=>{v.profile.account='other';}
  ]){
    const value=confirmed(x);corrupt(value);
    x.buttons()[0].click();x.moves.at(-1).options.onArrival();await settle();
    assert.equal(x.calls.at(-1).options.body.requestId,'galaxy-ui-nonce-1');
    x.calls.at(-1).resolve(value);await settle();
    assert.equal(x.buttons().length,6);assert.equal(x.profile.revision,0);assert.equal(x.document.getElementById('galaxyReceipt'),null);
  }
});
test('only the last target can be picked up after an interrupted approach',async()=>{
  const x=await setup();let release;
  x.root.BoxOnline.flushMovement=()=>new Promise(resolve=>release=resolve);
  x.buttons()[0].click();x.moves[0].options.onArrival();x.buttons()[2].click();release(true);await settle();
  assert.equal(x.calls.length,2);
  x.moves[1].options.onArrival();release(true);await settle();
  assert.equal(x.calls[2].options.body.partId,'12023');
  x.calls[2].resolve(confirmed(x,x.catalog.parts[2]));await settle();
  assert.ok(x.document.getElementById('galaxyReceipt'));x.scene('3');assert.equal(x.document.getElementById('galaxyReceipt'),null);
});

test('宝石大亨 · 只画本场未领零件，走到图标中心再请求，离开后旧图标不能触发',async()=>{
 const x=await setup();let n=2;
 for(const spot of x.catalog.trail){
   x.scene(spot.scene);await settle();x.calls[n++].resolve(x.response(x.state));await settle();
   const [button]=x.buttons();assert.equal(x.buttons().length,1);assert.equal(button.dataset.id,spot.id);
   assert.equal(parseFloat(button.style.left)+22,spot.x);
   button.click();
   const move=x.moves.at(-1);assert.equal(move.x+25,spot.x);assert.equal(move.y+65,spot.y);
   move.options.onArrival();await settle();const call=x.calls[n++];
   assert.equal(call.options.body.partId,spot.id);
   assert.deepEqual(Object.keys(call.options.body).sort(),['partId','requestId']);
   call.resolve(confirmed(x,x.catalog.parts.find(r=>r.id===spot.id)));await settle();
   assert.equal(x.buttons().length,0);
   x.document.getElementById('galaxyConfirm').click();x.scene('1');const moves=x.moves.length;
   button.click();assert.equal(x.moves.length,moves);
 }
});

test('宝石大亨 · 手册按真实背包和六地显示，只走场景导航，不写入进度',async()=>{
 const {galaxyCatalog}=await import('../server/galaxy-parts-catalog.mjs');
 const {parts,trail}=galaxyCatalog(),helper=require('./helpers/scene-counter.cjs');
 for(const site of trail){
   const e=helper('galaxy-log','1');
   const data={trail,galaxy:{parts:parts.map(({id,name})=>({id,name,owned:0})),assembled:false},profile:e.owner};
   await e.reply(data);const part=parts.find(r=>site.id===r.id);
   assert.equal(e.byId('counts').textContent,'已找到 0 / 6');
   e.btn(part.name+' · '+site.room+' · 去寻找').click();
   assert.equal(e.messages[0].destination,site.scene);assert.equal(e.messages[0].target.scene,'1');
   assert.equal(e.messages[0].rule,'galaxy-trail');assert.equal(e.requests.length,1);
   assert.ok(fs.existsSync(path.join(__dirname,'../public',part.image)));
 }
 const e=helper('galaxy-log','coffee');
 const data={trail,galaxy:{parts:parts.map(({id,name})=>({id,name,owned:1})),assembled:false},profile:e.owner};
 await e.reply(data);assert.ok(e.btn('刷新'));assert.equal(e.btn('去花生星球'),undefined);
 e.btn('刷新').click();e.owner.inventory.items=parts.map(row=>[row.name,Number(row.id)]);
 await e.reply(data);assert.equal(e.byId('counts').textContent,'已找到 6 / 6');
 assert.equal(e.btn('定位杆1 · 游戏大棚 · 已找到').disabled,true);
 e.btn('去花生星球').click();assert.equal(e.messages[0].destination,'peanutplanet');
});
