const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const source=fs.readFileSync(path.join(__dirname,'../public/legacy/local-farm-flip.js'),'utf8'),settle=()=>new Promise(resolve=>setImmediate(resolve));
function setup(){
 const descendants=n=>n.children.flatMap(c=>[c,...descendants(c)]),matches=(n,s)=>s[0]==='.'?n.className.split(/\s+/).includes(s.slice(1)):s[0]==='#'?n.id===s.slice(1):s==='button:not(:disabled)'?n.tagName==='button'&&!n.disabled:n.tagName===s;
 class Element{constructor(tag='div'){this.tagName=tag;this.children=[];this.parent=null;this.className='';this.dataset={};this.style={};this.attributes={};this.events={};this.disabled=false;this.isConnected=false;this._text='';}connect(v){this.isConnected=v;this.children.forEach(c=>c.connect(v));}append(...ns){for(const n of ns){n.parent=this;n.connect(this.isConnected);this.children.push(n);}}replaceChildren(...ns){for(const c of this.children){c.connect(false);c.parent=null;}this.children=[];this._text='';this.append(...ns);}remove(){if(this.parent)this.parent.children=this.parent.children.filter(c=>c!==this);this.parent=null;this.connect(false);}set textContent(v){this.replaceChildren();this._text=String(v);}get textContent(){return this._text+this.children.map(n=>n.textContent).join('');}setAttribute(k,v){this.attributes[k]=String(v);}getAttribute(k){return this.attributes[k]??null;}addEventListener(k,f){(this.events[k]??=[]).push(f);}querySelectorAll(s){return descendants(this).filter(n=>s.split(',').some(p=>matches(n,p)));}querySelector(s){return this.querySelectorAll(s)[0]||null;}focus(){document.activeElement=this;}click(){if(!this.disabled)for(const fn of this.events.click||[])fn({preventDefault(){},stopPropagation(){}});}}
 const body=new Element('body');body.connect(true);const map=new Element(),opener=new Element('button');map.id='mapContainer';body.append(map,opener);const document={body,activeElement:opener,createElement:t=>new Element(t),querySelector:s=>body.querySelector(s)};
 let profile={account:'1000001',revision:1,scene:'farm',coins:300,inventory:{caps:[]}},adopts=[],rewards=[],uuid=0,timerId=0,stops=0;const requests=[],listeners=new Map(),timeouts=new Map(),intervals=new Map();
 const emit=(n,detail)=>{for(const f of listeners.get(n)||[])f({detail});};
 const context={document,console,Uint8Array,Promise,crypto:{randomUUID:()=>`00000000-0000-4000-8000-${String(++uuid).padStart(12,'0')}`},setTimeout:(f)=>{timeouts.set(++timerId,f);return timerId;},clearTimeout:id=>timeouts.delete(id),setInterval:f=>{intervals.set(++timerId,f);return timerId;},clearInterval:id=>intervals.delete(id),matchMedia:()=>({matches:false}),addEventListener:(n,f)=>{if(!listeners.has(n))listeners.set(n,new Set());listeners.get(n).add(f);},removeEventListener:(n,f)=>listeners.get(n)?.delete(f),localStorage:{setItem(){throw Error('No direct browser authority');},getItem(){throw Error('No browser authority');}}};
 context.BoxAPI={getProfile:()=>profile,adopt(v){assert.equal(v.account,profile.account);adopts.push(v);if(v.revision>=profile.revision){profile=v;emit('box:profile',v);}return profile;},request(url,options={}){return new Promise((resolve,reject)=>requests.push({url,options,resolve,reject}));}};context.window=context;vm.runInNewContext(source,context);const api=context.BoxFarmFlip;api.init({profile,stopMovement:()=>stops++,onReward:d=>rewards.push(d)});
 const packet=(over={})=>({profile:{...profile},farmFlip:{owner:{account:profile.account,name:'我'},day:'2026-10-06',remaining:1,limit:1,boardId:'farm-flip:'+profile.account+':2026-10-06',cards:Array(9).fill(null),lastResult:null,accessible:true,capacityAvailable:true,canReveal:true,...over},serverTime:100});
 function success(req,over={}){const {cardIndex,requestId}=req.options.body,reward={cropId:'22000027',name:'火龙果',quantity:2},result={cardIndex,requestId,reward,receiptId:'server-receipt-'+requestId,day:'2026-10-06',createdAt:100};const data=packet({remaining:0,canReveal:false,lastResult:result});data.profile={...profile,revision:profile.revision+1};data.farmFlip.cards[cardIndex]={cardIndex,reward};return Object.assign(data,{result,receiptId:result.receiptId,requestId,replayed:false},over);}
 return {api,context,requests,listeners,adopts,rewards,timeouts,intervals,opener,packet,success,emit,get profile(){return profile;},setProfile(p){profile=p;emit('box:profile',p);},get:s=>body.querySelector(s),all:s=>body.querySelectorAll(s),button:t=>body.querySelectorAll('button').find(n=>n.textContent===t),async load(data){const promise=api.open();requests.at(-1).resolve(data||packet());await promise;await settle();},async tick(){const todo=[...timeouts.values()];timeouts.clear();todo.forEach(f=>f());await settle();},get stops(){return stops;}};
}
test('loads the true daily state and nine selectable cards without rewarding or mutating a wallet',async()=>{const e=setup(),before=JSON.stringify(e.profile);await e.load();assert.equal(e.requests.length,1);assert.equal(e.requests[0].url,'/api/farm/flip');assert.equal(e.requests[0].options.adoptProfile,false);assert.equal(e.all('.farm-flip-card').length,9);assert.ok(e.all('.farm-flip-card').every(n=>!n.disabled));assert.match(e.get('.farm-flip-remaining').textContent,/1 次/);assert.equal(JSON.stringify(e.profile),before);assert.equal(e.rewards.length,0);assert.equal(e.stops,1);});
test('cannot post before a load, on a non-integer index, or twice while the first receipt is pending',async()=>{const e=setup(),load=e.api.open();assert.equal(await e.api.reveal(0),false);e.requests[0].resolve(e.packet());await load;assert.equal(await e.api.reveal(1.5),false);assert.equal(await e.api.reveal(9),false);const work=e.api.reveal(4);assert.equal(await e.api.reveal(3),false);assert.equal(e.requests.length,2);assert.deepEqual(Object.keys(e.requests[1].options.body),['cardIndex','requestId']);assert.equal(e.get('.farm-flip-result'),null);assert.equal(e.api.state.remaining,1);e.requests[1].resolve(e.success(e.requests[1]));assert.equal(await work,true);assert.equal(e.api.state.remaining,0);assert.equal(e.rewards.length,1);assert.equal(e.get('.farm-flip-result'),null);await e.tick();assert.match(e.get('.farm-flip-result-copy').textContent,/火龙果种子\+2/);assert.equal(e.profile.coins,300);});
test('network failure preserves the card and nonce for an exact retry and never selects another card',async()=>{const e=setup();await e.load();const first=e.api.reveal(6);e.requests[1].reject(Error('网络中断'));await first;assert.equal(e.get('.farm-flip-result'),null);assert.equal(await e.api.reveal(1),false);const retry=e.api.reveal(6);assert.equal(e.requests[2].options.body.requestId,e.requests[1].options.body.requestId);assert.equal(e.requests[2].options.body.cardIndex,6);e.requests[2].resolve(e.success(e.requests[2]));await retry;await e.tick();assert.equal(e.api.state.remaining,0);assert.equal(e.rewards.length,1);});
test('mismatched receipts and forged rewards never reveal, adopt or announce success',async()=>{const e=setup();await e.load();const adopted=e.adopts.length,job=e.api.reveal(2),wrong=e.success(e.requests[1]);wrong.result.cardIndex=7;e.requests[1].resolve(wrong);assert.equal(await job,false);await e.tick();assert.equal(e.adopts.length,adopted);assert.equal(e.rewards.length,0);assert.equal(e.get('.farm-flip-result'),null);assert.equal(e.api.state.remaining,1);assert.ok(e.button('重试确认这张牌'));});
test('a closed failed request can recover its actual receipt through GET without a second award request',async()=>{const e=setup();await e.load();const job=e.api.reveal(3),success=e.success(e.requests[1]);e.requests[1].reject(Error('lost response'));await job;e.api.close();const reopen=e.api.open();e.requests[2].resolve(success);await reopen;await e.tick();assert.equal(e.requests.length,3);assert.match(e.get('.farm-flip-result-copy').textContent,/火龙果/);assert.equal(e.rewards.length,1);assert.equal(e.api.state.remaining,0);});
test('a reopened pending request still exposes the exact retry after an uncommitted GET',async()=>{const e=setup();await e.load();const job=e.api.reveal(5);e.requests[1].reject(Error('failed'));await job;e.api.close();await e.load();assert.ok(e.button('重试确认这张牌'));e.button('重试确认这张牌').click();assert.equal(e.requests[3].options.body.requestId,e.requests[1].options.body.requestId);e.requests[3].resolve(e.success(e.requests[3]));await settle();});
test('closing during POST may adopt a valid own receipt but cannot recreate UI or show a late win',async()=>{const e=setup();await e.load();const job=e.api.reveal(0),response=e.success(e.requests[1]);e.api.close();e.requests[1].resolve(response);assert.equal(await job,true);await e.tick();assert.equal(e.api.visible,false);assert.equal(e.get('.farm-flip-result'),null);assert.equal(e.rewards.length,0);assert.equal(e.profile.revision,2);assert.equal(e.intervals.size,0);});
test('account changes discard old requests and cannot adopt the old account result',async()=>{const e=setup();await e.load();const job=e.api.reveal(0),response=e.success(e.requests[1]),count=e.adopts.length;e.setProfile({account:'1000002',revision:1,coins:8,scene:'farm'});e.requests[1].resolve(response);assert.equal(await job,false);assert.equal(e.adopts.length,count);assert.equal(e.profile.account,'1000002');assert.equal(e.api.visible,false);});
test('a cross-day idempotent replay confirms the old receipt without occupying a new day card or chance',async()=>{const e=setup();await e.load();const job=e.api.reveal(2),data=e.success(e.requests[1]);data.replayed=true;data.farmFlip={...data.farmFlip,day:'2026-10-07',boardId:'farm-flip:1000001:2026-10-07',remaining:1,canReveal:true,cards:Array(9).fill(null),lastResult:null};e.requests[1].resolve(data);assert.equal(await job,true);await e.tick();assert.equal(e.api.state.remaining,1);assert.ok(e.api.state.cards.every(c=>c===null));assert.match(e.get('.farm-flip-result-copy').textContent,/上次翻牌/);e.button('确定').click();assert.ok(e.all('.farm-flip-card').every(n=>!n.disabled));});
test('foreign and malformed GETs do not adopt another account or expose an actionable board',async()=>{const e=setup(),data=e.packet();data.farmFlip.owner.account='999999';await e.load(data);assert.equal(e.adopts.length,0);assert.equal(e.api.state,null);assert.ok(e.all('.farm-flip-card').every(n=>n.disabled));assert.match(e.get('.farm-flip-status').textContent,/无法确认/);});
test('stale GET revisions are retried and cannot overwrite a later true daily state',async()=>{const e=setup();e.setProfile({...e.profile,revision:5});const data=e.packet();data.profile.revision=4;const open=e.api.open();e.requests[0].resolve(data);await settle();assert.equal(e.requests.length,2);e.requests[1].resolve(e.packet({remaining:0,canReveal:false}));await open;assert.equal(e.profile.revision,5);assert.equal(e.api.state.remaining,0);});
test('foreign-farm, capacity-full and used-daily states keep all cards disabled with accurate feedback',async()=>{const e=setup();await e.load(e.packet({accessible:false,canReveal:false}));assert.equal(await e.api.reveal(0),false);assert.match(e.get('.farm-flip-access').textContent,/自己的农场/);e.api.close();await e.load(e.packet({capacityAvailable:false,canReveal:false}));assert.ok(e.all('.farm-flip-card').every(n=>n.disabled));assert.match(e.get('.farm-flip-access').textContent,/仓库已满/);e.api.close();await e.load(e.packet({remaining:0,canReveal:false}));assert.equal(e.all('.farm-flip-lock').length,9);assert.equal(await e.api.reveal(0),false);});
test('membership and a legacy board without a validated quote are informational only',async()=>{const e=setup();await e.load();e.button('成为密使').click();assert.match(e.get('.farm-flip-info').textContent,/暂不开放/);e.button('知道了').click();e.button('再翻翻格子').click();assert.match(e.get('.farm-flip-info').textContent,/不会扣除盒币或魔法水晶/);assert.equal(e.requests.length,1);assert.equal(e.all('iframe').length,0);assert.equal(e.profile.coins,300);});
test('scene changes cancel animation; Escape, focus restoration and lifecycle listeners are clean',async()=>{const e=setup();e.api.init();assert.equal(e.listeners.get('box:scenechanged').size,1);await e.load();const job=e.api.reveal(1);e.requests[1].resolve(e.success(e.requests[1]));await job;assert.equal(e.timeouts.size,1);e.emit('box:scenechanged',{id:'home'});assert.equal(e.timeouts.size,0);assert.equal(e.intervals.size,0);await e.tick();assert.equal(e.api.visible,false);assert.equal(e.context.document.activeElement,e.opener);await e.load();e.button('成为密使').click();const key={key:'Escape',preventDefault(){},stopPropagation(){}};for(const f of e.get('.farm-flip-layer').events.keydown)f(key);assert.equal(e.get('.farm-flip-info'),null);assert.equal(e.api.visible,true);for(const f of e.get('.farm-flip-layer').events.keydown)f(key);assert.equal(e.api.visible,false);e.api.destroy();assert.equal(e.listeners.get('box:profile').size,0);});
test('callback errors cannot invalidate a valid receipt and declared local art files exist',async()=>{const e=setup();e.api.init({onReward(){throw Error('root refresh failed');}});await e.load();const job=e.api.reveal(8);e.requests[1].resolve(e.success(e.requests[1]));assert.equal(await job,true);await e.tick();assert.ok(e.get('.farm-flip-result'));for(const url of Object.values(e.api.assets))assert.ok(fs.existsSync(path.join(__dirname,'../public',url)),url);});

// Simulate the actual shared wallet contract, including the operation lock and
// the separate refresh when closing its own modal. No client-side debit.
function paidFixture(balance=21){
  const e=setup(),id=()=>e.context.crypto.randomUUID(),afterId=id(),scope={account:e.profile.account,scene:'farm',generation:1};
  const initial=e.success({options:{body:{requestId:id(),cardIndex:4}}});
  initial.receiptId=initial.result.receiptId=afterId;
  initial.boxCrystals={balance,revision:1};
  const rules={paid:{available:true,currency:'boxCrystals',advertisedPrice:8}};
  Object.assign(initial.farmFlip,{lastGrant:initial.result,canBuy:true,paidReady:false,chanceId:null,rules});
  let current=null,lock='',opened=null,count=0,releaseCount=0;
  const service=e.context.BoxCrystals={
    capture:()=>scope,
    accept(data,context){
      if(context!==scope||data.profile.account!==scope.account||data.boxCrystals.revision<current?.revision)return false;
      e.context.BoxAPI.adopt(data.profile);current=data.boxCrystals;return true;
    },
    get state(){return {scope,boxCrystals:lock?null:current,canTrade:!lock&&!!current};},
    open(opts){opened=opts;count++;return true;},
    close(opts){if(!opened||opts.owner!==opened.owner)return false;const modal=opened;opened=null;modal.onClose();return true;},
    reserveOperation(requestId,context){
      if(lock||scope!==context)return null;lock=requestId;
      return ()=>{assert.equal(lock,requestId);lock='';releaseCount++;};
    }
  };
  function confirm(){
    e.button('我要翻格子').click();
    const ok=e.get('.farm-flip-confirm-pay');ok.click();return ok;
  }
  function paid(req){
    const purchase={...req.options.body,day:initial.farmFlip.day,chanceId:id()};
    const d=e.packet({rules,canBuy:false,paidReady:true,chanceId:purchase.chanceId,lastPurchase:purchase,lastGrant:initial.result});
    d.profile.revision++;Object.assign(d,{purchase,replayed:false,boxCrystals:{revision:2,balance:balance-8}});
    return d;
  }
  return Object.assign(e,{afterId,id,initial,paid,confirm,service,scope,summary:()=>({lock,releaseCount,count,opened,balance:current?.balance})});
}
test('a deliberate click opens the recorded 8-crystal question, while cancel, stale buttons, Esc and idle refresh cannot pay',async()=>{
  const e=paidFixture();await e.load(e.initial);
  assert.equal(e.get('.farm-flip-balance').textContent,'21');
  assert.equal(e.all('.farm-flip-lock').length,9);
  e.button('我要翻格子').click();const stale=e.button('确定');
  assert.match(e.get('.farm-flip-confirm').textContent,/确定要花8盒晶增加1次翻格子机会吗/);
  assert.equal(e.context.document.activeElement,e.button('取消'));
  for(const timer of e.intervals.values())timer();
  e.button('取消').click();stale.click();
  assert.equal(e.get('.farm-flip-confirm'),null);e.button('我要翻格子').click();
  for(const handle of e.get('.farm-flip-layer').events.keydown)handle({key:'Escape',preventDefault(){},stopPropagation(){}});
  assert.equal(e.requests.length,1);assert.equal(e.summary().balance,21);assert.equal(e.summary().lock,'');
  assert.equal(e.api.visible,true);assert.equal(e.get('.farm-flip-confirm'),null);
});
test('confirmation sends exactly one verified offer; only the resulting paid card uses the server chance ID',async()=>{
  const e=paidFixture();await e.load(e.initial);
  const ok=e.confirm(),req=e.requests[1];ok.click();
  assert.equal(e.requests.length,2);assert.equal(req.url,'/api/farm/flip/chance');
  assert.equal(req.options.method,'POST');assert.equal(req.options.adoptProfile,false);
  const body=req.options.body;
  assert.deepEqual({...body},{requestId:e.summary().lock,price:8,currency:'boxCrystals',afterId:e.afterId});
  assert.ok(body.requestId);assert.equal(await e.api.reveal(3),false);
  const paid=e.paid(req);req.resolve(paid);await settle();
  assert.equal(e.summary().balance,13);assert.equal(e.summary().releaseCount,1);
  assert.equal(e.rewards.length,0);assert.equal(e.all('.farm-flip-lock').length,0);assert.equal(e.button('我要翻格子'),undefined);
  const job=e.api.reveal(6),r=e.requests[2],d=e.success(r);
  assert.equal(r.options.body.chanceId,paid.purchase.chanceId);
  assert.deepEqual(Object.keys(r.options.body),['cardIndex','requestId','chanceId']);
  d.result.chanceId=r.options.body.chanceId;d.receiptId=d.result.receiptId=e.id();
  Object.assign(d.farmFlip,{lastGrant:d.result,canBuy:true,paidReady:false,lastPurchase:paid.purchase,rules:e.initial.farmFlip.rules});
  d.boxCrystals=paid.boxCrystals;r.resolve(d);assert.ok(await job);
  assert.equal(e.all('.is-ghost').length,8);assert.equal(e.all('.is-flipping').length,1);
  assert.equal(await e.api.refresh(),null);await e.tick();assert.equal(e.all('.farm-flip-lock').length,9);
  assert.match(e.get('.farm-flip-result-copy').textContent,/火龙果种子\+2/);e.button('确定').click();
  assert.equal(e.get('.farm-flip-balance').textContent,'13');
  assert.equal(e.requests.length,3);assert.equal(e.rewards.length,1);
});
test('insufficient crystals only open exchange; closing it reads the wallet but cannot automatically purchase',async()=>{
  const e=paidFixture(6);await e.load(e.initial);
  e.button('我要翻格子').click();assert.match(e.get('.farm-flip-confirm').textContent,/还差2盒晶/);
  assert.equal(e.button('确定'),undefined);e.get('.farm-flip-confirm-pay').click();
  const modal=e.summary().opened;assert.ok(modal);assert.equal(e.requests.length,1);assert.equal(e.summary().count,1);
  assert.equal(e.service.close({owner:{}}),false);e.service.close({owner:modal.owner});
  const read=e.requests[1];assert.equal(read.url,'/api/farm/flip');
  read.resolve({...e.initial,boxCrystals:{revision:2,balance:8}});await settle();
  assert.equal(e.get('.farm-flip-balance').textContent,'8');assert.equal(e.requests.length,2);
  e.button('兑换盒晶').click();e.api.close();assert.equal(e.summary().opened,null);assert.equal(e.requests.length,2);
});
test('if a debit response is lost only GET can reconcile it, including on reopen, and retry uses the same ID',async()=>{
  for(const committed of [true,false]){
    const e=paidFixture();await e.load(e.initial);e.confirm();
    const sent=e.requests[1],response=e.paid(sent);sent.reject(Error('offline'));await settle();
    assert.equal(e.summary().lock,'');assert.equal(e.get('.farm-flip-extra').disabled,true);
    e.button('核对上次购买').click();assert.equal(e.requests[2].url,'/api/farm/flip');
    e.requests[2].resolve(committed?response:e.initial);await settle();
    assert.equal(e.requests.length,3);
    if(!committed){
      e.button('重试同一笔').click();e.button('确定').click();
      assert.deepEqual(e.requests[3].options.body,sent.options.body);
      e.requests[3].resolve({...response,replayed:true});await settle();
    }
    assert.equal(e.summary().balance,13);assert.equal(e.api.state.chanceId,response.purchase.chanceId);
    e.api.close();await e.load(response);assert.equal(e.button('我要翻格子'),undefined);
    assert.equal(e.requests.filter(r=>r.options.method==='POST').length,committed?1:2);
  }
});
test('malformed quote, stale wallet, mismatched ticket, foreign owner, and malformed receipt cannot authorize or display a new turn',async()=>{
  const e=paidFixture(),data=structuredClone(e.initial);
  data.farmFlip.rules.paid.advertisedPrice=9;await e.load(data);assert.equal(e.button('我要翻格子'),undefined);
  await e.load(e.initial);e.button('我要翻格子').click();
  e.service.accept({...e.initial,boxCrystals:{revision:2,balance:13}},e.scope);
  e.button('确定').click();assert.equal(e.requests.at(-1).url,'/api/farm/flip');assert.equal(e.requests.length,3);
  const foreign='ffffeeee-0000-4000-8000-111122223333';
  for(const forge of [d=>{d.purchase.afterId=foreign;},d=>{d.farmFlip.chanceId=foreign;},d=>{d.profile.account='2000001';},
    d=>{d.boxCrystals.balance=30;},d=>{d.purchase.price=1;},d=>{d.purchase.requestId=foreign;}]){
    const x=paidFixture();await x.load(x.initial);x.confirm();const bad=x.paid(x.requests[1]);forge(bad);x.requests[1].resolve(bad);
    await settle();assert.equal(x.api.state.remaining,0);assert.equal(x.summary().balance,21);assert.equal(x.summary().lock,'');
    assert.ok(x.button('核对上次购买'));assert.equal(x.rewards.length,0);
  }
});
test('switching account while paying releases the old wallet but does not adopt a late receipt',async()=>{
  const e=paidFixture();await e.load(e.initial);e.confirm();const sent=e.requests[1],reply=e.paid(sent);
  const count=e.adopts.length;e.setProfile({account:'2000002',revision:1,scene:'farm'});
  sent.resolve(reply);await settle();assert.equal(e.summary().lock,'');assert.equal(e.adopts.length,count);
  assert.equal(e.api.visible,false);assert.equal(e.summary().balance,21);
});
test('at midnight the restored free card and the unused paid ticket remain distinct in the client',async()=>{
  const e=paidFixture();await e.load(e.initial);e.confirm();
  const sent=e.requests[1],response=e.paid(sent);sent.resolve(response);await settle();e.api.close();
  const next=structuredClone(response);Object.assign(next.farmFlip,{day:'2026-10-07',lastGrant:null,chanceId:null});
  await e.load(next);assert.match(e.get('.farm-flip-remaining').textContent,/本次免费/);
  const work=e.api.reveal(3),req=e.requests.at(-1),data=e.success(req);
  assert.equal(req.options.body.chanceId,undefined);
  data.result.day=next.farmFlip.day;data.farmFlip={...next.farmFlip,chanceId:response.purchase.chanceId,lastGrant:data.result};
  data.boxCrystals=response.boxCrystals;req.resolve(data);assert.equal(await work,true);await e.tick();
  assert.ok(e.get('.farm-flip-result'));e.button('确定').click();assert.match(e.get('.farm-flip-remaining').textContent,/盒晶翻牌/);
  assert.equal(e.api.state.remaining,1);assert.equal(e.summary().balance,13);
});

const trialRules={envoy:{available:true,source:'dreamTrial',advertisedDailyLimit:2},paid:{available:true,advertisedPrice:8,currency:'boxCrystals'}};
function fourth(d,stock=0){
  d.farmFlip.rules={...trialRules,version:4,rewardProbability:1/6};d.farmFlip.paperStock=stock;return d;
}
function paperGrant(e,q,amount=3){
  const d=fourth(e.success(q),amount),r=d.result;
  r.reward={materialId:'31000001',name:'纸板',quantity:3};
  r.receiptId=d.receiptId=e.context.crypto.randomUUID();
  d.farmFlip.lastGrant=r;d.farmFlip.cards[r.cardIndex].reward={...r.reward};
  return d;
}
test('翻牌纸板 · 普通轮丢回执换站重新读取当天记录，不多翻，旧奖库存以当下为准',async()=>{
  const e=setup();e.setProfile({...e.profile,server:2});await e.load(fourth(e.packet()));
  const job=e.api.reveal(6),q=e.requests.at(-1),d=paperGrant(e,q);
  e.setProfile({...e.profile,server:4});assert.equal(e.api.visible,false);
  q.resolve(d);assert.equal(await job,false);assert.equal(e.profile.revision,1);
  d.profile.server=4;d.farmFlip.paperStock=0;
  await e.load(d);await e.tick();assert.equal(e.requests.length,3);
  assert.match(e.get('.farm-flip-result-copy').textContent,/纸板 \+3.*[\s\S]*现有 0 张/);
  assert.equal(e.rewards.length,1);assert.equal(e.all('.farm-flip-lock').length,9);
});
test('翻牌纸板 · 密使第 2 次带首张收据，断线手动重试沿用格号和原凭据',async()=>{
  const e=setup(),trial={limit:2,trialUntil:3600000};
  await e.load(fourth(e.packet({...trial,remaining:2})));
  const job=e.api.reveal(1),q=e.requests.at(-1),d=e.success(q);
  const id=e.context.crypto.randomUUID();d.result.receiptId=d.receiptId=id;
  d.farmFlip=fourth(e.packet({...trial,trialAfterId:id,lastGrant:d.result})).farmFlip;
  q.resolve(d);assert.equal(await job,true);await e.tick();e.button('确定').click();
  const second=e.api.reveal(4),firstTry=e.requests.at(-1);firstTry.reject(Error('断线'));await second;
  assert.equal(firstTry.options.body.trialAfterId,id);assert.equal(firstTry.options.body.chanceId,undefined);
  e.button('重试确认这张牌').click();const retry=e.requests.at(-1);
  assert.deepEqual(retry.options.body,firstTry.options.body);
  const paid=paperGrant(e,retry);paid.result.trialAfterId=id;Object.assign(paid.farmFlip,trial);
  paid.replayed=true;retry.resolve(paid);await settle();await e.tick();
  assert.match(e.get('.farm-flip-result-copy').textContent,/纸板 \+3/);
  assert.equal(e.rewards.length,2);assert.equal(e.api.state.remaining,0);
});
test('翻牌纸板 · 第三版已买未翻保留，第四版先用新日免费轮，再按盒晶机会翻，取消和重读不扣',async()=>{
  const e=paidFixture();e.initial.farmFlip.rules.version=3;
  await e.load(e.initial);assert.equal(e.get('.farm-flip-odds'),null);
  e.button('我要翻格子').click();e.button('取消').click();assert.equal(e.requests.length,1);
  e.confirm();const q=e.requests.at(-1),b=e.paid(q);q.resolve(b);await settle();
  assert.equal(e.summary().balance,13);const id=b.purchase.chanceId;
  const next=fourth(structuredClone(b));
  Object.assign(next.farmFlip,{day:'2026-10-07',lastGrant:null,chanceId:null});
  await e.load(next);assert.match(e.get('.farm-flip-remaining').textContent,/本次免费/);
  const one=e.api.reveal(4),r=e.requests.at(-1),free=e.success(r);
  free.result.day=next.farmFlip.day;assert.equal(r.options.body.chanceId,undefined);
  free.farmFlip={...next.farmFlip,chanceId:id,lastGrant:free.result};r.resolve(free);assert.ok(await one);
  await e.tick();e.button('确定').click();assert.match(e.get('.farm-flip-remaining').textContent,/盒晶翻牌/);
  const two=e.api.reveal(7),t=e.requests.at(-1),p=paperGrant(e,t);
  assert.equal(t.options.body.chanceId,id);assert.equal(t.options.body.trialAfterId,undefined);
  p.result.day=p.farmFlip.day=next.farmFlip.day;p.result.chanceId=id;
  Object.assign(p.farmFlip,{paidReady:false,lastPurchase:next.purchase,canBuy:true});
  p.boxCrystals=b.boxCrystals;t.resolve(p);assert.ok(await two);
  await e.tick();assert.match(e.get('.farm-flip-result-copy').textContent,/现有 3 张/);
  assert.equal(e.summary().balance,13);
  assert.equal(e.requests.filter(r=>r.url==='/api/farm/flip/chance').length,1);
});
test('翻牌纸板 · 全部五种旧种子仍查本人的种子仓，切站或库存响应过晚不起新窗',async()=>{
  const seeds={22000001:'棉花',22000002:'草莓',22000004:'水稻',22000005:'苹果',22000027:'火龙果'};
  for(const cropId of Object.keys(seeds)){
    const e=setup(),opened=[];let finish;
    e.setProfile({...e.profile,server:4});
    e.context.BoxFarm={active:true,showDrawer:(...a)=>opened.push(a),refresh:()=>new Promise(r=>{finish=r;})};
    await e.load(fourth(e.packet(),5));const j=e.api.reveal(0),q=e.requests.at(-1),d=fourth(e.success(q),5);
    Object.assign(d.result.reward,{cropId,name:seeds[cropId]});q.resolve(d);assert.ok(await j);await e.tick();
    assert.match(e.get('.farm-flip-result-copy').textContent,new RegExp(seeds[cropId]+'种子'));
    const link=e.button('去种子仓库');link.click();link.click();assert.equal(opened.length,0);
    const reply={profile:e.profile,farm:{owner:{account:e.profile.account}}};
    if(cropId==='22000001')e.setProfile({...e.profile,server:5});
    finish(reply);await settle();
    assert.deepEqual(opened,cropId==='22000001'?[]:[['seeds',null,cropId]]);
  }
});
test('翻牌纸板 · 老目录假材料、错数量、账目不一、串类和损坏库存不展示',async()=>{
  for(const change of [
    p=>p.farmFlip.rules.version=3,p=>delete p.farmFlip.paperStock,p=>p.farmFlip.rules.rewardProbability=1/5,
    p=>p.farmFlip.paperStock=-1,p=>p.farmFlip.paperStock=2,p=>p.farmFlip.paperStock=Number.MAX_SAFE_INTEGER+1,
    p=>p.result.reward.cropId='22000027',p=>p.result.reward.materialId='31000002',p=>p.result.reward.quantity=2,
    p=>p.farmFlip.cards[3].reward.name='纸片',p=>p.farmFlip.lastGrant={...p.result,requestId:'another-request'},
    p=>p.farmFlip.lastResult={...p.result,reward:{cropId:'22000027',name:'火龙果',quantity:2}}
  ]){
    const e=setup();await e.load(fourth(e.packet()));
    const work=e.api.reveal(3),q=e.requests.at(-1),d=paperGrant(e,q);change(d);q.resolve(d);
    assert.equal(await work,false);await e.tick();assert.equal(e.rewards.length,0);
    assert.equal(e.get('.farm-flip-result'),null);assert.equal(e.api.state.remaining,1);
  }
});
test('翻牌纸板 · 两种仓满均禁翻和购买，写入时才遇满仓要重读，不吞机会',async()=>{
  const full=Number.MAX_SAFE_INTEGER-2;
  const e=setup();await e.load(fourth(e.packet()));
  const job=e.api.reveal(0);e.requests.at(-1).reject(Object.assign(Error('仓满'),{status:409,code:'MATERIAL_CAPACITY'}));
  assert.equal(await job,false);assert.equal(e.requests.at(-1).url,'/api/farm/flip');
  e.requests.at(-1).resolve(fourth(e.packet({capacityAvailable:false,canReveal:false}),full));
  await settle();assert.equal(e.api.state.remaining,1);assert.equal(await e.api.reveal(0),false);
  assert.match(e.get('.farm-flip-access').textContent,/材料仓库/);
  for(const amount of [full,2]){
    const p=paidFixture(),d=fourth(p.initial,amount);
    Object.assign(d.farmFlip,{capacityAvailable:false,canBuy:false});await p.load(d);
    assert.equal(p.button('我要翻格子').disabled,true);
    assert.match(p.get('.farm-flip-access').textContent,amount===full?/材料仓库/:/种子仓库/);
  }
});

test('翻牌纸板 · 断线只查不翻，跨日核对原单不占新免费格',async()=>{
  const e=setup();await e.load(fourth(e.packet()));const job=e.api.reveal(7),sent=e.requests.at(-1);
  sent.reject(Error('断线'));await job;e.button('只查翻牌结果').click();
  assert.equal(e.requests.at(-1).url,'/api/farm/flip');assert.equal(e.requests.at(-1).options.body,undefined);
  const next=fourth(e.packet({day:'2026-10-07'}),1);
  e.requests.at(-1).resolve(next);await settle();assert.match(e.get('.farm-flip-status').textContent,/跨日/);
  e.button('重试确认这张牌').click();const retry=e.requests.at(-1);
  assert.deepEqual(retry.options.body,sent.options.body);
  const old=paperGrant(e,sent);Object.assign(old,{farmFlip:next.farmFlip,replayed:true});
  retry.resolve(old);await settle();await e.tick();
  assert.match(e.get('.farm-flip-result-copy').textContent,/上次翻牌.*纸板[\s\S]*现有 1 张/);
  e.button('确定').click();assert.equal(e.all('.farm-flip-card').filter(c=>!c.disabled).length,9);
});

test('密使两次免费 · 第一张有动画，第二张必须带第一张收据，丢包按原单确认',async()=>{
  const x=setup(),rules=trialRules,first='00000000-4000-4000-8000-000000000071';
  const base={limit:2,trialUntil:80000,rules};
  await x.load(x.packet({...base,remaining:2}));
  assert.match(x.get('.farm-flip-remaining').textContent,/免费还剩 2 次/);
  const one=x.api.reveal(2),q=x.requests.at(-1),data=x.success(q);
  assert.deepEqual(Object.keys(q.options.body).sort(),['cardIndex','requestId']);
  data.receiptId=data.result.receiptId=first;
  data.farmFlip=x.packet({...base,lastGrant:data.result,trialAfterId:first}).farmFlip;
  q.resolve(data);assert.equal(await one,true);
  assert.equal(x.all('.is-flipping').length,1);
  await x.tick();x.button('确定').click();assert.equal(x.all('.farm-flip-card').filter(b=>!b.disabled).length,9);
  assert.match(x.get('.farm-flip-remaining').textContent,/免费还剩 1 次/);
  const two=x.api.reveal(7),req=x.requests.at(-1);
  assert.equal(req.options.body.trialAfterId,first);assert.equal(req.options.body.chanceId,undefined);
  const wrong=x.success(req);Object.assign(wrong.farmFlip,base);
  req.resolve(wrong);assert.equal(await two,false);assert.equal(x.rewards.length,1);
  const retry=x.api.reveal(7),again=x.requests.at(-1);
  assert.deepEqual(again.options.body,req.options.body);
  const receipt=x.success(again);Object.assign(receipt.farmFlip,base);
  receipt.result.trialAfterId=first;receipt.replayed=true;again.resolve(receipt);
  assert.equal(await retry,true);await x.tick();assert.equal(x.rewards.length,2);
  assert.equal(x.api.state.remaining,0);x.api.destroy();
});

test('密使翻牌 · 过期、错误归属、两种机会混在一起或前单不符都不能点第二轮',async()=>{
  for(const mode of ['expired','absent','limit','receipt','owner','paid']){
    const x=setup(),trialAfterId='00000000-4000-4000-8000-000000000072';
    const lastGrant=x.success({options:{body:{cardIndex:1,requestId:'first-free-turn'}}}).result;
    lastGrant.receiptId=trialAfterId;
    const d=x.packet({limit:2,trialUntil:500,rules:trialRules,lastGrant,trialAfterId});
    if(mode==='expired')d.farmFlip.trialUntil=d.serverTime;
    if(mode==='absent')delete d.farmFlip.rules;
    if(mode==='limit')d.farmFlip.limit=1;
    if(mode==='receipt')lastGrant.receiptId='unexpected';
    if(mode==='owner')d.farmFlip.owner.account='123456';
    if(mode==='paid')d.farmFlip.chanceId=trialAfterId;
    await x.load(d);
    assert.equal(await x.api.reveal(4),false);assert.equal(x.requests.length,1);assert.equal(x.rewards.length,0);
    x.api.destroy();
  }
});
