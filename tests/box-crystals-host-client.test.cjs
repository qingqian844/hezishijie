// Focused document-ownership regression for ROOT's ordinary iframe UI failure.
// DOM contracts only: this does not claim a rendered browser/CSS pixel check.
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {dom,clone,settle}=require('./helpers/tower-client-fixture.cjs');
const runtime=fs.readFileSync(path.join(__dirname,'../public/legacy/local-box-crystals.js'),'utf8');
const gameHtml=fs.readFileSync(path.join(__dirname,'../public/legacy/game.html'),'utf8');

test('game iframe owns the CSS-backed wallet modal; nested tower shares it and the index shell stays empty',async()=>{
 const game=dom(),shell=dom(),tower=dom(),requests=[],adoptions=[];
 const ownDocument=d=>{d.document.body.ownerDocument=d.document;const create=d.document.createElement;d.document.createElement=tag=>{const e=create(tag);e.ownerDocument=d.document;e.focus=()=>{d.document.activeElement=e;};return e;};d.document.head=d.document.createElement('head');};
 for(const d of [game,shell,tower])ownDocument(d);
 const cssHref=gameHtml.match(/<link[^>]+href="([^"]*local-box-crystals\.css)"/)[1],css=game.document.createElement('link');css.rel='stylesheet';css.href=cssHref;game.document.head.append(css);
 assert.match(fs.readFileSync(path.join(__dirname,'../public/legacy/local-box-crystals.css'),'utf8'),/\.bc-mask\s*\{/);
 assert.equal(shell.document.head.children.length,0,'index shell has no wallet stylesheet');
 const outer=new shell.Events(),root=new game.Events();
 let profile={account:'7121526',server:1,scene:'home',visitOwner:null,visitTeamId:null,coins:530,revision:10};
 Object.assign(outer,{document:shell.document});
 Object.assign(root,{window:root,parent:outer,document:game.document,console,CustomEvent:class{constructor(type,options={}){this.type=type;this.detail=options.detail;}},crypto:{randomUUID:()=> '00000000-0000-4000-8000-000000000001'},BoxAPI:{getProfile:()=>profile,adopt(next){adoptions.push(clone(next));profile=clone(next);root.emit('box:profile',{detail:profile});},request(url,options={}){return new Promise((resolve,reject)=>requests.push({url,options,resolve,reject}));}}});
 root.dispatchEvent=event=>root.emit(event.type,event);
 vm.runInNewContext(runtime,root,{filename:'local-box-crystals.js'});
 assert.ok(root.BoxCrystals);assert.equal(outer.BoxCrystals,undefined,'wallet authority must not be installed into index shell');
 root.BoxCrystals.open();await settle();
 let modal=game.document.querySelector('.bc-modal');assert.ok(modal,'exchange modal is attached to game document');assert.equal(modal.ownerDocument,game.document);assert.equal(game.document.body.contains(modal),true);assert.equal(shell.document.querySelector('.bc-modal'),null);
 assert.equal(css.ownerDocument,modal.ownerDocument,'modal and actual game stylesheet share their document');assert.equal(game.document.head.children[0].href,cssHref);
 assert.equal(requests.length,1);assert.equal(requests[0].url,'/api/box-crystals');assert.equal(requests[0].options.adoptProfile,false);
 const ack={profile:clone(profile),boxCrystals:{balance:0,revision:0,rules:{initialBalance:0,coinsPerCrystal:1000,towerSkipCost:2,singlePlayerOnly:true}}};requests[0].resolve(ack);await settle();assert.match(modal.textContent,/当前盒晶：0/);assert.equal(adoptions.length,1);
 const frame=new tower.Events();Object.assign(frame,{window:frame,parent:root,document:tower.document});vm.runInNewContext(runtime,frame,{filename:'tower/shared-local-box-crystals.js'});
 assert.notEqual(frame.BoxCrystals,root.BoxCrystals,'tower uses an owner-scoped bridge');
 assert.deepEqual(clone(frame.BoxCrystals.snapshot),clone(root.BoxCrystals.snapshot),'both share the same wallet projection');
 frame.BoxCrystals.close();
 assert.ok(game.document.querySelector('.bc-modal'),'tower cannot close the modal opened by the game');assert.equal(game.document.body.querySelectorAll('.bc-modal').length,1);assert.equal(tower.document.querySelector('.bc-modal'),null);assert.equal(shell.document.querySelector('.bc-modal'),null);
 root.BoxCrystals.close();frame.BoxCrystals.open();await settle();assert.equal(requests.length,2);modal=game.document.querySelector('.bc-modal');assert.ok(modal);frame.emit('pagehide');assert.equal(game.document.querySelector('.bc-modal'),null);
 requests[1].resolve(ack);await settle();assert.equal(adoptions.length,1,'closed tower cannot adopt the outstanding modal read');assert.equal(game.document.querySelector('.bc-modal'),null);assert.equal(requests.filter(r=>r.options.method==='POST').length,0,'opening/canceling never exchanges coins');
});
