const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm');
const {readFileSync}=require('node:fs'),{join}=require('node:path'),{DatabaseSync}=require('node:sqlite');
const {randomUUID,webcrypto}=require('node:crypto');
const {dom,settle,clone}=require('./helpers/tower-client-fixture.cjs');
const read=f=>readFileSync(join(__dirname,'../public/legacy',f),'utf8');
const code=read('local-oasis-finds.js'),ids=Array.from({length:7},(_,i)=>String(12045+i));
const reset=Date.UTC(2026,8,19),gap=86400000;
function deferred(){let resolve;const promise=new Promise(ok=>resolve=ok);return {promise,resolve};}
async function setup(t,items=[],now=reset+1000){
 const {createOasisStore}=await import('../server/oasis-store.mjs');
 const db=new DatabaseSync(':memory:');t.after(()=>db.close());
 db.exec('CREATE TABLE users(account TEXT PRIMARY KEY,profile TEXT)');
 const account='7381504',ctx={sessionId:randomUUID()},storage=new Map();
 let visit=randomUUID(),feet={x:537,y:465};
 const one=(sql,...args)=>db.prepare(sql).get(...args),run=(sql,...args)=>db.prepare(sql).run(...args);
 const state=()=>JSON.parse(one('SELECT profile FROM users WHERE account=?',account).profile);
 const persist=p=>{p.revision++;run('UPDATE users SET profile=? WHERE account=?',JSON.stringify(p),account);};
 const update=patch=>persist({...state(),...patch});
 run('INSERT INTO users VALUES(?,?)',account,JSON.stringify({account,scene:'oasis',server:1,revision:100,
   x:512,y:400,coins:100,inventory:{items,caps:[]},outfit:{hat:'default'}}));
 function transaction(fn){
  db.exec('BEGIN IMMEDIATE');try{const value=fn();db.exec('COMMIT');return value;}catch(e){db.exec('ROLLBACK');throw e;}
 }
 const store=createOasisStore({db,one,run,transaction,now:()=>now,requireProfile:state,persist,
   getLiveActor(a,c){const p=state();return c?.sessionId===ctx.sessionId?{scene:p.scene,server:p.server,oasisVisit:visit,feet}:null;}});
 const get=()=>store.getOasisFinds(account,ctx),post=b=>store.oasisFindAction(account,b,ctx);
 function sell(id){
  update({scene:'volcano'});
  store.oasisAction(account,{action:'sell',requestId:randomUUID(),items:[{id,count:1}]},ctx);
  update({scene:'oasis'});visit=randomUUID();
 }
 async function page({ready=true,intercept,stored=true}={}){
  const {document,Events,Element}=dom(),root=new Events(),map=new Element('div'),calls=[],moves=[],adopted=[],timers=new Map();
  const by=id=>document.getElementById(id);let profile=state(),next=0,waiting=true,flushed=0;
  map.id='mapContainer';document.body.append(map);
  const request=(url,opts)=>{
   assert.equal(opts.adoptProfile,false);const q={url,body:opts.body&&clone(opts.body),opts};calls.push(q);
   const dispatch=()=>{
    if(q.body){assert.equal(url,'/api/oasis/finds/action');assert.equal(opts.method,'POST');return clone(post(q.body));}
    assert.equal(url,'/api/oasis/finds');return clone(get());
   };
   return intercept?intercept(q,dispatch):dispatch();
  };
  Object.assign(root,{window:root,document,performance:{now:()=>now-reset+gap},crypto:webcrypto,AbortController,
   BoxAPI:{getProfile:()=>profile,request,adopt(p){adopted.push(p);profile=p;root.emit('box:profile',{detail:p});}},
   BoxScenes:{current:'oasis'},BoxOnline:{ready,room:{scene:'oasis',server:profile.server},sceneEpoch:visit,
    flushMovement:({wait})=>{assert.equal(wait,true);flushed++;return waiting;}},
   BoxGame:{closePanels:()=>root.BoxOasisFinds.close(),stop(){},moveTo(x,y,instant,{onArrival}){
    assert.equal(instant,false);const trip={x,y,onArrival,cancelled:false,cancel(){this.cancelled=true;}};moves.push(trip);return trip;
   }},
   setTimeout:(fn,n)=>{const id=++next;timers.set(id,{at:now+n,fn});return id;},clearTimeout:id=>timers.delete(id),
   sessionStorage:stored?{setItem:(k,v)=>storage.set(k,v),getItem:k=>storage.get(k)??null,removeItem:k=>storage.delete(k)}:undefined
  });
  vm.runInNewContext(code,root);assert.equal(calls.length,0);
  let unmount=root.BoxOasisFinds.mount();await settle();
  const ui={by,document,root,moves,calls,adopted,profile:()=>profile,flushed:()=>flushed,
   tick:async n=>{now+=n;for(const [id,timer] of timers)if(timer.at<=now){timers.delete(id);timer.fn();}await settle();},
   text:()=>map.textContent,spots:()=>map.querySelectorAll('.find-spot'),end:()=>unmount(),
   again:async()=>{unmount();unmount=root.BoxOasisFinds.mount();await settle();},
   latest:()=>calls.at(-1),posts:()=>calls.filter(c=>c.body),sync:r=>waiting=r,hook:f=>intercept=f,
   change:p=>{profile={...profile,...p};root.emit('box:profile',{detail:profile});},
   press:async(...keys)=>{for(const k of keys){
    assert.ok(by(k)&&!by(k).disabled,'unavailable '+k+' '+map.textContent);by(k).click();await settle();
   }},
   arrive:async(trip=moves.at(-1))=>{
    assert.ok(trip);if(!trip.cancelled){update({x:trip.x,y:trip.y});feet={x:trip.x+25,y:trip.y+65};}
    void trip.onArrival();await settle();
   }
  };
  return ui;
 }
 return {page,state,update,read:()=>get().finds,storage,sell,advance:n=>now+=n,away:()=>feet={x:42,y:235},
   move:server=>{visit=randomUUID();update({server});}};
}
test('绿洲冷加载，预备地图不读背包，四个旧入口与七个物件、清单均错开',async t=>{
 const {Events,Element,document}=dom(),root=new Events(),tags=[],links=[];
 const meta=new Element('meta');meta.id='oasisFindsStylesAnchor';document.body.append(meta);
 document.head={querySelectorAll:()=>links,insertBefore:(node,before)=>{assert.equal(before,meta);links.push(node);},appendChild:n=>tags.push(n)};
 Object.assign(root,{window:root,document,setTimeout:()=>1,clearTimeout(){}});
 vm.runInNewContext(read('local-scene-loading.js'),root);
 const prepare=root.BoxSceneLoading.prepareStyles;
 await prepare('1');assert.equal(tags.length+links.length,0);
 const fresh=prepare('oasis');assert.equal(tags.length,1);assert.equal(links.length,1);
 assert.match(tags[0].src,/^local-oasis-finds\.js\?/);assert.match(links[0].href,/^local-oasis-finds\.css\?/);
 vm.runInNewContext(code,root);tags[0].onload();links[0].onload();await fresh;await prepare('oasis');
 assert.equal(tags.length,1);assert.equal(typeof root.BoxOasisFinds.mount,'function');assert.ok(!document.getElementById('oasisFinds'));
 assert.match(read('game.html'),/id="oasisFindsStylesAnchor"/);
 const source=read('local-scenes.js'),ctx={addEventListener(){}};ctx.window=ctx;
 vm.runInNewContext(source,ctx);
 const places=ctx.BoxScenes.scenes.oasis;
 const clue=places.ops.find(o=>o.op==='sign'&&o.id==='potionClue');
 assert.equal(clue.summer,'potion');assert.equal(clue.rect.length,4);
 assert.match(source,/if\(id==='oasis'\)leaveActivity=window.BoxOasisFinds\?\.mount/);
 for(const id of ['momoOasis','desertFight','oasisO','mirrorOasisIn'])assert.ok(places.ops.some(o=>o.id===id));
 assert.equal(places.doors.oasisO,'6');assert.equal(places.doors.mirrorOasisIn,'mirrorOasis');
 const style=read('local-oasis-finds.css');assert.match(style,/UI\/item\/oasis-finds\.svg/);assert.match(style,/touch-action:manipulation/);
 const obstacles=[[317,220,104,108],[675,281,165,66],[890,455,100,40],places.mirrorPortal.rect,[195,138,188,53],clue.rect];
 const x=await setup(t),u=await x.page();
 assert.equal(u.spots().length,7);
 for(const spot of u.spots()){
  const a=parseInt(spot.style.left),b=parseInt(spot.style.top);
  for(const [x,y,w,h]of obstacles)assert.ok(a+62<=x||x+w<=a||b+62<=y||y+h<=b);
  obstacles.push([a,b,62,62]);
 }
 assert.equal(new Set(u.spots().map(s=>s.children[0].style.backgroundPosition)).size,7);
});
test('本人七件逐个走到、待同步、主动确认，下次同站或换站都看当天收据，七大大出售不补捡',async t=>{
 const x=await setup(t,[['老铝罐',12045],['不回收','12045',3,8]]),u=await x.page();
 assert.equal(u.calls.length,1);assert.match(u.text(),/0\/7/);
 for(const [i,id] of ids.entries()){
  const q=x.read().rows[i];await u.press('oasisFind'+id);
  const m=u.moves.at(-1);assert.deepEqual([m.x,m.y],[q.x-25,q.y-65]);assert.equal(u.posts().length,i);
  await u.arrive();assert.equal(u.flushed(),i+1);assert.match(u.text(),/北京时间 08:00.*不用戴帽/);
  const accept=u.by('findAccept');accept.click();accept.click();await settle();assert.equal(u.posts().length,i+1);
  assert.equal(u.latest().body.id,id);assert.match(u.text(),/背包 → 道具 → 普通.*七大大.*每件 12/);
  assert.equal(u.profile().inventory.items.length,i+3);assert.equal(u.profile().coins,100);
  await u.press('findBack');assert.ok(!u.by('oasisFind'+id));
 }
 assert.equal(u.adopted.length,7);assert.equal(x.storage.size,0);
 assert.match(u.text(),/7\/7/);assert.equal(u.spots().length,0);
 await u.press('oasisFindsInfo','findRow12045');assert.match(u.text(),/拾取时 1 → 2 件/);
 u.end();x.sell('12046');x.move(89);
 const r=await x.page();await r.press('oasisFindsInfo','findRow12046');assert.match(r.text(),/现可卖 0 件.*第 1 站/);
 assert.equal(r.posts().length,0);assert.equal(x.state().coins,112);
});
test('清单选点、更换目标、手动取消、脚步不同步及中途离开都不入包',async t=>{
 const x=await setup(t),u=await x.page();
 await u.press('oasisFindsInfo','findRow12045','oasisFind12046');const first=u.moves[0];
 assert.ok(first.cancelled);await u.arrive(first);assert.ok(!u.by('findAccept'));
 await u.arrive();assert.match(u.text(),/蹦羊骷髅/);const old=u.by('findAccept');
 await u.press('findCancel');old.click();assert.equal(u.posts().length,0);
 u.sync(false);await u.press('oasisFind12049');await u.arrive();assert.match(u.text(),/脚步未同步/);
 await u.press('findBack','oasisFind12048');u.document.emit('pointerdown',{target:u.document.body});
 assert.ok(u.moves.at(-1).cancelled);await u.arrive();assert.ok(!u.by('findAccept'));
 const hold=deferred();u.sync(hold.promise);await u.press('oasisFind12051');await u.arrive();
 u.end();hold.resolve(true);await settle();assert.equal(u.text(),'');assert.equal(u.posts().length,0);
});
test('丢回单关窗，跨站、跨日、售出后只查原单，未覆盖今天的库存',async t=>{
 const x=await setup(t),u=await x.page();
 await u.press('oasisFind12047');await u.arrive();
 const hold=deferred();u.hook((q,perform)=>{const d=perform();return hold.promise.then(()=>d);});
 await u.press('findAccept');const sent=u.latest().body;
 assert.equal(x.storage.size,1);u.end();assert.ok(u.latest().opts.signal.aborted);
 x.sell('12047');x.move(2);x.advance(gap);
 const w=await x.page();hold.resolve();await settle();assert.equal(u.adopted.length,0);
 assert.equal(w.calls.length,0);assert.match(w.text(),/核对旧货/);
 await w.press('oasisFindsInfo','findCheck');
 assert.deepEqual(w.latest().body,{action:'check',requestId:sent.requestId});
 assert.match(w.text(),/原来的回单.*0 → 1 件.*现可卖 0 件.*第 1 站/);
 await w.press('findBack');assert.equal(w.spots().length,7);assert.equal(w.profile().coins,112);assert.equal(x.storage.size,0);
});
test('初次入场先等站台和本人资料，取消换站中的确认，连接换代与切换人物不接迟到回信',async t=>{
 const x=await setup(t),u=await x.page({ready:false});
 assert.equal(u.calls.length,0);assert.equal(u.spots().length,0);
 u.change({scene:'6'});u.root.BoxOnline.ready=true;u.root.emit('box:room-ready');await settle();assert.equal(u.calls.length,0);
 u.change({scene:'oasis'});await settle();assert.equal(u.spots().length,7);
 await u.press('oasisFind12050');await u.arrive();const b=u.by('findAccept');
 u.root.BoxOnline.ready=false;u.root.emit('box:online-count');b.click();assert.equal(u.posts().length,0);
 assert.equal(u.spots().length,0);assert.ok(!u.by('findAccept'));
 x.move(38);u.change({server:38});Object.assign(u.root.BoxOnline,{ready:true,room:{scene:'oasis',server:38},sceneEpoch:'new'});
 u.root.emit('box:room-ready');await settle();await u.press('findReload','findRow12050');await u.arrive();
 const hold=deferred();u.hook((q,fn)=>{const snap=fn();return hold.promise.then(()=>snap);});await u.press('findAccept');
 assert.equal(u.latest().body.server,38);u.change({account:'7010101'});assert.ok(u.latest().opts.signal.aborted);
 hold.resolve();await settle();assert.equal(u.text(),'');assert.equal(u.adopted.length,0);
});
test('查无原单须手动重读，存储不可写时同页重返仍可只核单，连按不补发',async t=>{
 const x=await setup(t),u=await x.page({stored:false});
 await u.press('oasisFind12045');await u.arrive();u.hook(()=>{throw Error('断网');});await u.press('findAccept');
 assert.equal(x.state().inventory.items.length,0);assert.ok(u.by('findCheck'));await u.again();
 u.hook(null);assert.equal(u.spots().length,0);await u.press('oasisFindsInfo','findCheck');
 assert.equal(u.posts().length,2);assert.equal(u.latest().body.action,'check');assert.match(u.text(),/暂未查到/);
 assert.ok(!u.by('findAccept'));await u.press('findFresh','findRow12045');await u.arrive();
 assert.equal(u.posts().length,2);await u.press('findAccept');assert.equal(x.state().inventory.items.length,1);
});
test('旧时段确认在 08:00 作废，新时段重读只恢复点位，不自动再捡',async t=>{
 const x=await setup(t,[],reset-1000),u=await x.page();
 await u.press('oasisFind12045');await u.arrive();await u.press('findAccept','findBack');
 assert.equal(u.spots().length,6);await u.press('oasisFind12046');await u.arrive();
 const old=u.by('findAccept');await u.tick(1000);old.click();assert.equal(u.posts().length,1);
 assert.match(u.text(),/08:00.*清单/);await u.press('findReload','findBack');
 assert.equal(u.spots().length,7);await u.press('oasisFind12045');await u.arrive();
 assert.match(u.text(),/可卖 1 件/);await u.press('findAccept');assert.equal(x.state().inventory.items.length,2);
 assert.notEqual(u.posts()[0].body.ticket,u.posts()[1].body.ticket);
 await u.press('findBack');await u.tick(gap);assert.equal(u.spots().length,7);
});
test('异号、错站、错数量、错物品、错账和无效地图不入包，核单恢复当前状态',async t=>{
 const x=await setup(t);
 for(const bad of [v=>v.server=2,v=>v.rows.reverse(),v=>v.rows[0].x=3,v=>v.rows[1].price=5,v=>v.resetAt++,
   v=>v.rows[0].held=-1,v=>v.ticket='123',v=>v.account='7771777',v=>v.rows[0].player='1234']){
  const u=await x.page({intercept(q,fn){const d=fn();bad(d.finds);return d;}});
  assert.equal(u.spots().length,0);assert.equal(u.adopted.length,0);u.end();
 }
 const p=await x.page();await p.press('oasisFind12045');await p.arrive();
 const badReplies=[d=>d.receipt.requestId=randomUUID(),d=>d.profile.inventory.items=[],d=>d.receipt.after++,
  d=>d.profile.server=2,d=>d.profile.account='7771777',d=>d.receipt.id='12051',d=>d.receipt.quantity=2,
  d=>d.finds.rows[0].picked=null,d=>d.finds.rows[0].picked.ticket='f'.repeat(32),d=>d.receipt.day++,
  d=>d.receipt.at+=gap,d=>d.receipt.owner='7011111'];
 for(const bad of badReplies){
  p.hook((q,fn)=>{const d=fn();bad(d);return d;});await p.press(p.posts().length?'findCheck':'findAccept');
  assert.equal(p.adopted.length,0);assert.ok(p.by('findCheck'));assert.equal(p.spots().length,0);
 }
 p.hook(null);await p.press('findCheck');assert.equal(p.adopted.length,1);assert.equal(p.spots().length,6);
 assert.equal(x.state().inventory.items.length,1);assert.equal(x.storage.size,0);
});
test('距离不符、临时满包不占当天的机会，满背包可看已收回执',async t=>{
 const x=await setup(t),u=await x.page();await u.press('oasisFind12048');await u.arrive();
 x.away();await u.press('findAccept');assert.match(u.text(),/重新点选/);assert.equal(x.storage.size,0);
 await u.press('findReload','findRow12048');await u.arrive();
 const items=Array(10000).fill(['其他','test']);
 x.update({inventory:{items}});await u.press('findAccept');assert.match(u.text(),/背包已满/);
 assert.equal(x.read().rows[3].picked,null);await u.press('findReload','findRow12048');await u.arrive();
 assert.ok(!u.by('findAccept'));await u.press('findCancel');items.pop();x.update({inventory:{items}});
 await u.press('oasisFind12048');await u.arrive();await u.press('findAccept','findList','findRow12048');
 assert.equal(x.read().full,true);assert.match(u.text(),/拾取时 0 → 1/);assert.equal(u.spots().length,6);
});
