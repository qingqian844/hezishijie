const test=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {clone,setup,settle}=require('./helpers/tower-client-fixture.cjs');
const posts=e=>e.requests.filter(r=>r.url==='/api/kunta/action');
const post=e=>posts(e).at(-1);
function press(e,label){
 const b=e.button(label);
 assert.ok(b,'missing '+label+' on '+e.app.textContent.slice(0,260));
 assert.ok(!b.disabled,'disabled '+label+' on '+e.app.textContent.slice(0,260));
 b.click();return b;
}
async function run(t){
 const {createStore}=await import('../server/store.mjs');
 let now=Date.parse('2013-07-04T02:00:00Z'),actor;
 const store=createStore({filename:':memory:',now:()=>now,accountNumber:()=>'7812000',getLiveActor:()=>actor});
 t.after(()=>store.close());
 const {account}=store.createUser({name:'小探险家',passwordHash:'scrypt$ordinary-path-test-only'});
 const ctx=store.createSession(account),saved=new Map();
 const profile=()=>store.getProfile(account),read=()=>store.getKunta(account);
 const act=b=>store.kuntaAction(account,clone(b),ctx);
 function visit(scene,server=1){
  store.savePosition(account,{scene,server,visitOwner:''});
  actor={account,sessionId:ctx.sessionId,scene,server};
 }
 visit('midao');
 store.yinweiMissionAction(account,{action:'guard',missionId:1},ctx);
 act({action:'enroll',expectedRevision:0,requestId:randomUUID().replaceAll('-','')});
 visit('jurassicForest');
 async function boot(area=8,initial=read(),extra={}){
  const p=profile(),e=setup({script:'canvas/yinwei/expedition.js',account,scene:p.scene,server:p.server,
   profilePatch:p,search:'?area='+area,secureRandomOnly:true,...extra});
  e.context.sessionStorage={getItem:k=>saved.get(k)??null,setItem:(k,v)=>saved.set(k,String(v)),removeItem:k=>saved.delete(k)};
  e.host.BoxOnline={sceneEpoch:'1:1'};
  e.adopted=[];e.walletReads=0;
  const base=e.host.BoxAPI.request;
  e.host.BoxAPI.request=(url,o)=>{
   if(url!=='/api/session')return base(url,o);
   assert.equal(o.adoptProfile,false);e.walletReads++;
   return Promise.resolve({profile:profile()});
  };
  e.host.BoxAPI.adopt=p=>{e.adopted.push(p);e.update(clone(p));};
  await e.boot(initial);return e;
 }
 async function accept(e){
  const req=post(e); assert.equal(req.options.adoptProfile,false);
  const r=act(req.options.body);e.ack(req,r);await settle();return r;
 }
 async function win(e){
  press(e,'前往备战');press(e,'战斗');let b=(await accept(e)).kunta.expedition;
  while(b.status==='active'){
   assert.ok(b.turn<60); now+=420; e.tick(420);
   press(e,b.turn===4?'凝神':'武器攻击');
   b=(await accept(e)).kunta.expedition;
  }
  assert.equal(b.status,'won');assert.match(e.app.textContent,/挑战成功/);
 }
 async function reload(e,data=read()){
  const req=e.requests.at(-1);assert.equal(req.url,'/api/kunta');assert.equal(req.options.body,undefined);
  e.ack(req,data);await settle();
 }
 function helmet(){
  visit('6');store.claimGift(account,'guard',ctx);visit('mall');store.claimGift(account,'space',ctx);
  wear('space');visit('blackHole');
 }
 function wear(hat){store.updateProfile(account,{outfit:{hat}});}
 return {account,read,profile,act,visit,boot,accept,win,reload,helmet,wear,saved,advance:ms=>{now+=ms;}};
}
async function reachBox(g,e){
 press(e,'看看岔路');
 for(const side of ['左路','右路']){
  press(e,'探'+side);press(e,'确认探'+side);
  const r=await g.accept(e);
  if(r.fork.kind==='chest'){assert.ok(e.button('打开途中箱'));return side;}
 }
 assert.fail('两侧中应有一只途中箱');
}

test('普通地洞实战首胜可直接前进，岔路各记一次，取消、开箱、回看不改变门与六关',async t=>{
 const g=await run(t),e=await g.boot();
 press(e,'岔路 · 普通首胜后开放');
 assert.equal(e.button('探左路').disabled,true);assert.equal(posts(e).length,0);
 press(e,'直行至第 1 关');await g.win(e);
 const before=g.read().kunta,n=posts(e).length;
 assert.ok(e.button('下一关'));press(e,'看看岔路');
 assert.match(e.app.textContent,/各半机会得 1 盒币或空箱/);
 press(e,'探左路');const stale=e.button('确认探左路');
 press(e,'再想想');stale.click();
 assert.equal(posts(e).length,n);
 press(e,'返回原关');assert.equal(e.get('.ex-track').children[0].getAttribute('aria-pressed'),'true');
 press(e,'岔路 · 左右探一探');press(e,'六关地图');assert.equal(e.all('.ex-pin').length,6);
 press(e,'岔路口');let found;
 for(const [label,side] of [['左路','left'],['右路','right']]){
  press(e,'探'+label);const selected=press(e,'确认探'+label);
  selected.click();const body=post(e).options.body;
  assert.match(body.requestId,/^[0-9a-f]{32}$/);
  assert.deepEqual(clone(body),{action:'exploreFork',areaId:8,side,scene:'jurassicForest',server:1,
    expectedRevision:g.read().kunta.revision,confirmed:true,requestId:body.requestId});
  const result=await g.accept(e);
  assert.equal(e.app.dataset.page,'fork');
  if(result.fork.kind==='chest'){found=label;assert.ok(e.button('打开途中箱'));}
  else assert.match(e.app.textContent,/通往主路/);
 }
 assert.ok(found);assert.equal(posts(e).length,n+2);
 press(e,'看'+found);press(e,'打开途中箱');const old=e.button('确认开箱');
 press(e,'再想想');old.click();assert.equal(posts(e).length,n+2);
 press(e,'打开途中箱');const submit=press(e,'确认开箱');submit.click();
 assert.equal(posts(e).length,n+3);
 assert.equal(post(e).options.body.action,'openForkChest');
 assert.equal(post(e).options.body.side,found==='左路'?'left':'right');
 const result=await g.accept(e),r=result.fork;
 assert.equal(e.adopted.length,1);assert.equal(e.profile.coins,r.after);
 assert.match(e.app.textContent,r.coins?/得到 1 盒币/:/空箱，未得盒币/);
 assert.equal(e.button('打开途中箱'),undefined);assert.equal(g.saved.size,0);
 assert.deepEqual(g.read().kunta.explored,before.explored);
 assert.equal(g.read().kunta.dojo.energy,before.dojo.energy);
 press(e,'直行至第 2 关');assert.equal(e.app.dataset.page,'route');
 assert.equal(e.get('.ex-track').children[1].getAttribute('aria-pressed'),'true');
 assert.equal(e.get('.ex-track').children[2].disabled,true);assert.equal(e.all('.ex-door').length,4);
 press(e,'坚韧');press(e,'岔路 · 回看记录');assert.match(e.app.textContent,/当时/);
 press(e,'直行至第 2 关');assert.equal(e.button('坚韧').getAttribute('aria-pressed'),'true');
 assert.ok(e.button('勇闯远古地洞'));assert.equal(posts(e).length,n+3);
});

test('虫谷探路丢回包只读原单，箱子留到次日异站，离场后的旧回包不覆盖新角色',async t=>{
 const g=await run(t),e=await g.boot(14);
 await g.win(e);press(e,'看看岔路');press(e,'探右路');press(e,'确认探右路');
 const body=post(e),saved=g.act(body.options.body),n=posts(e).length;
 body.reject(Error('lost'));await settle();assert.equal(g.saved.size,1);
 e.requests.at(-1).reject(Error('offline'));await settle();
 assert.match(e.app.textContent,/暂时无法核对/);assert.equal(e.button('探左路').disabled,true);
 press(e,'重新读取');await g.reload(e);assert.equal(posts(e).length,n);
 assert.match(e.app.textContent,/已核对原单 · 右路探路/);
 if(saved.fork.kind==='trail'){
  press(e,'探左路');press(e,'确认探左路');await g.accept(e);
 }
 assert.ok(e.button('打开途中箱'));assert.equal(g.saved.size,0);
 press(e,'直行至第 2 关');press(e,'关闭');
 assert.equal(g.read().kunta.forks[14].chest,null);assert.equal(g.read().kunta.forks[8],undefined);
 g.advance(86400000);g.visit('jurassicForest',2);
 const p=await g.boot(14);press(p,'岔路 · 途中箱待开');press(p,'打开途中箱');press(p,'确认开箱');
 const req=post(p),result=g.act(req.options.body);
 assert.equal(result.fork.server,2);assert.equal(g.saved.size,1);
 p.update({account:'8000001'});p.ack(req,result);await settle();
 assert.equal(p.adopted.length,0);assert.equal(p.app.children.length,0);
 g.visit('jurassicForest',3);const q=await g.boot(14);
 q.get('.ex-fork-link').click();assert.equal(posts(q).length,0);
 assert.match(q.app.textContent,/已核对原单/);assert.match(q.app.textContent,/2 号站/);
 assert.equal(q.walletReads,1);assert.equal(q.profile.coins,g.profile().coins);
 assert.equal(g.saved.size,0);assert.equal(q.button('打开途中箱'),undefined);
});

test('发条星球读记录不需新操作，头盔、余额、繁忙和确认时刻的站台各自拦住不合规的新单',async t=>{
 const g=await run(t);g.helmet();const e=await g.boot(9);await g.win(e);await reachBox(g,e);
 const n=posts(e).length;press(e,'打开途中箱');
 g.wear('guard');e.update(g.profile());
 assert.match(e.app.textContent,/太空头盔/);assert.ok(e.button('确认开箱').disabled);
 press(e,'再想想');g.wear('space');e.update(g.profile());press(e,'打开途中箱');
 e.update({coins:1000000000});assert.ok(e.button('确认开箱').disabled);assert.match(e.app.textContent,/余额空间/);
 e.update(g.profile());e.host.BoxOnline.sceneEpoch='1:2';press(e,'确认开箱');
 await g.reload(e);assert.equal(e.button('确认开箱'),undefined);assert.equal(posts(e).length,n);
 const q=g.read();q.kunta.busy=true;press(e,'重读记录');await g.reload(e,q);
 assert.ok(e.button('打开途中箱').disabled);assert.match(e.app.textContent,/结束当前战斗/);
 press(e,'重读记录');await g.reload(e);
 press(e,'打开途中箱');press(e,'确认开箱');const req=post(e),done=g.act(req.options.body);
 req.reject(Error('late'));await settle();await g.reload(e);
 assert.equal(posts(e).length,n+1);assert.match(e.app.textContent,/已核对原单/);
 assert.equal(e.walletReads,1);assert.equal(e.adopted.length,1);
 assert.equal(e.profile.coins,done.fork.after);assert.equal(e.button('确认开箱'),undefined);
});

test('尚未成交时不代选，旧按钮失效。不同站、伪造内容和不一致的钱包须重读核对',async t=>{
 const g=await run(t),e=await g.boot();await g.win(e);
 press(e,'看看岔路');press(e,'探左路');const preview=e.button('确认探左路');
 e.document.hidden=true;e.document.emit('visibilitychange');e.document.hidden=false;e.document.emit('visibilitychange');
 await g.reload(e);const n=posts(e).length;
 preview.click();assert.equal(posts(e).length,n);assert.equal(e.button('确认探左路'),undefined);
 press(e,'探左路');press(e,'确认探左路');post(e).reject(Error('offline'));await settle();
 await g.reload(e);assert.match(e.app.textContent,/尚未查到/);assert.equal(posts(e).length,n+1);
 press(e,'探左路');press(e,'确认探左路');const actual=g.act(post(e).options.body);
 const wrong=clone(actual);wrong.fork.server=4;
 e.ack(post(e),wrong);await settle();assert.equal(e.requests.at(-1).url,'/api/kunta');
 await g.reload(e);assert.match(e.app.textContent,/已核对原单/);assert.equal(posts(e).length,n+2);
 if(actual.fork.kind==='trail'){press(e,'探右路');press(e,'确认探右路');await g.accept(e);}
 press(e,'打开途中箱');press(e,'确认开箱');
 const fake=g.act(post(e).options.body);fake.profile.coins+=100;
 e.ack(post(e),fake);await settle();assert.equal(e.adopted.length,0);await g.reload(e);
 assert.equal(e.adopted.length,1);assert.equal(e.profile.coins,g.profile().coins);
 assert.equal(e.button('打开途中箱'),undefined);
});

test('不探岔路也能走完六关，原试炼章和特殊副本入口保留，旧版回包不要求新字段',async t=>{
 const g=await run(t),e=await g.boot();
 for(let i=1;i<=6;i++){
  await g.win(e);
  if(i<6)press(e,'下一关');
 }
 assert.ok(e.button('试炼勋章'));assert.equal(e.button('看看岔路'),undefined);
 assert.deepEqual(g.read().kunta.forks[8],{left:null,right:null,chest:null});
 assert.ok(posts(e).every(r=>!r.options.body.action.includes('Fork')));
 press(e,'重新选择');press(e,'打开探险地图');press(e,'岔路口');
 assert.match(e.app.textContent,/六关已通过/);
 press(e,'探右路');press(e,'确认探右路');await g.accept(e);
 press(e,'回到第 6 关');assert.equal(e.get('.ex-track').children[5].getAttribute('aria-pressed'),'true');
 const old=g.read();delete old.kunta.forks;
 const other=await g.boot(8,old);assert.equal(other.get('.ex-fork-link'),null);
 assert.equal(other.all('.ex-grade').length,6);
 press(other,'打开探险地图');assert.equal(other.get('.ex-fork-link'),null);
 press(other,'勇闯远古地洞');assert.equal(other.app.dataset.page,'raid');
 assert.equal(other.get('.ex-fork-link'),null);assert.equal(posts(other).length,0);
 for(const id of [1276,1277]){
  const field=await g.boot(id);assert.equal(field.get('.ex-fork-link'),null);
 }
});

test('空箱和有币都留下回执，不能重开。矛盾的记录只锁岔路，不妨碍主线',async t=>{
 const g=await run(t),e=await g.boot();
 await g.win(e);const side=await reachBox(g,e),label='看'+side;
 press(e,'打开途中箱');press(e,'确认开箱');const order=post(e);
 const first=g.act(order.options.body),echo=g.act(order.options.body);
 assert.equal(echo.replayed,true);assert.deepEqual(echo.fork,first.fork);
 e.ack(order,echo);await settle();
 assert.match(e.app.textContent,/已核对原单/);assert.equal(e.button('打开途中箱'),undefined);
 const history=g.read();
 for(const coins of [0,1]){
  const data=clone(history),r=data.kunta.forks[8].chest;
  Object.assign(r,{coins,before:70,after:70+coins});
  const p=await g.boot(8,data);p.get('.ex-fork-link').click();press(p,label);
  assert.match(p.app.textContent,coins?/得到 1 盒币.*70 → 71/:/空箱，未得盒币.*70 → 70/);
  assert.equal(p.button('打开途中箱'),undefined);assert.equal(posts(p).length,0);
  assert.equal(p.adopted.length,0);
 }
 for(const corrupt of [
  f=>f.chest.after++, f=>f.chest.side=f.chest.side==='left'?'right':'left',
  f=>f.chest.requestId=f[f.chest.side].requestId, f=>f[f.chest.side].areaId=14,
  f=>f[f.chest.side].kind='trail'
 ]){
  const bad=clone(history);corrupt(bad.kunta.forks[8]);
  const p=await g.boot(8,bad);press(p,'岔路 · 待核对');
  assert.match(p.app.textContent,/暂时无法核对/);assert.equal(p.button('打开途中箱'),undefined);
  assert.equal(p.button('探左路').disabled,true);assert.equal(posts(p).length,0);
  press(p,'直行至第 2 关');assert.equal(p.app.dataset.page,'route');
 }
});

test('缺少随机源、页面隐藏后变更、余额拒绝和不可用会话存储均不暗发新单',async t=>{
 const g=await run(t),e=await g.boot();await g.win(e);
 const noRandom=await g.boot(8,g.read(),{nonceUnavailable:true});
 noRandom.get('.ex-fork-link').click();press(noRandom,'探右路');press(noRandom,'确认探右路');
 assert.equal(posts(noRandom).length,0);assert.match(noRandom.app.textContent,/无法生成请求编号/);
 const n=posts(e).length;press(e,'看看岔路');press(e,'探右路');
 e.get('.ex-forks').emit('keydown',{key:'Escape'});assert.equal(e.button('确认探右路'),undefined);
 press(e,'探右路');const obsolete=e.button('确认探右路');
 const other=g.act({action:'exploreFork',requestId:randomUUID().replaceAll('-',''),areaId:8,side:'right',
   confirmed:true,scene:'jurassicForest',server:1,expectedRevision:g.read().kunta.revision});
 e.emit('box:kunta-updated',{account:g.account,revision:other.kunta.revision});await g.reload(e);
 obsolete.click();assert.equal(posts(e).length,n);assert.ok(e.button('看右路'));
 if(other.fork.kind==='trail'){press(e,'探左路');press(e,'确认探左路');await g.accept(e);}
 else press(e,'看右路');
 Object.defineProperty(e.context,'sessionStorage',{get(){throw Error('private window');}});
 press(e,'打开途中箱');press(e,'确认开箱');
 const size=posts(e).length;
 post(e).reject(Object.assign(Error('请先留出 1 盒币空间。'),{status:409,code:'EXPEDITION_FORK_FULL'}));
 await settle();await g.reload(e);assert.match(e.app.textContent,/留出 1 盒币/);
 assert.equal(posts(e).length,size);assert.equal(g.read().kunta.forks[8].chest,null);assert.equal(e.saveAccess,0);
});
