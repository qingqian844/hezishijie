const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const read=path=>fs.readFileSync('public/legacy/'+path,'utf8');
const tick=()=>new Promise(done=>setImmediate(done));

function panel(folder,name,p,extras={}){
  const ids={},calls=[],replies=[],adopted=[],events={},listeners={};
  class Node{
    constructor(tag){this.tag=tag;this.children=[];this.attrs={};this.classList={toggle(){}};}
    append(...parts){this.children.push(...parts);}
    replaceChildren(...parts){this.children=parts;}
    focus(){}
    setAttribute(k,v){this.attrs[k]=v;}
    click(){if(!this.disabled&&!this.hidden)this.onclick?.();}
  }
  for(const m of read('canvas/'+folder+'/'+name+'.html').matchAll(/id="([^"]+)"/g))ids[m[1]]=new Node();
  const host={BoxAPI:{getProfile:()=>p,adopt:v=>adopted.push(v)},BoxScenes:{current:p.scene},
    addEventListener:(type,fn)=>listeners[type]=fn,removeEventListener:type=>delete listeners[type]};
  const root={parent:host,location:extras.location,addEventListener:(type,fn)=>events[type]=fn,BoxAPI:{request:(url,opts)=>
    new Promise((resolve,reject)=>{calls.push({url,...opts});replies.push({resolve,reject});})}};
  vm.runInNewContext(read('canvas/'+folder+'/'+name+'.js'),{window:root,AbortController,
    crypto:require('node:crypto').webcrypto,document:{getElementById:id=>ids[id],createElement:tag=>new Node(tag)},...extras});
  return {ids,calls,host,adopted,events,listeners,ok:async r=>{replies.shift().resolve(r);await tick();},
    fail:async error=>{replies.shift().reject(error);await tick();}};
}
function stand(){
  const p={account:'7602332',server:1,scene:'3'},e=panel('yinwei','merchant',p);
  const bag=n=>({...p,coins:120+(3-n)*3,revision:7-n,enrolled:true,offers:[{itemId:'64000001',name:'橡皮筋',price:3,count:n}]});
  const receipt={merchant:bag(2),sale:{itemId:'64000001',name:'橡皮筋',coinsAdded:3},profile:{...p,coins:123},advanced:true};
  const pick=()=>e.ids.goods.children[0].children.at(-1);
  return {...e,pick,bag,receipt};
}
test('路易88：先选材料再确认，取消不卖，连点与断线重查同一回执，到账和任务提示来自服务端',async()=>{
  const {calls,ok,fail,ids,pick,receipt,adopted,bag}=stand();
  assert.equal(calls[0].url,'/api/kunta/merchant');await ok(bag(3));
  pick().click();assert.match(ids.status.textContent,/3 盒币/);ids.cancel.click();assert.equal(calls.length,1);
  pick().click();ids.sell.click();ids.sell.onclick();assert.equal(calls.length,2);
  const sent=calls[1];assert.equal(sent.url,'/api/kunta/action');assert.equal(sent.method,'POST');
  assert.equal(sent.body.expectedRevision,4);assert.equal(sent.body.itemId,'64000001');
  assert.equal(sent.body.price,undefined);assert.equal(sent.body.account,undefined);
  await fail(Error('断线'));assert.equal(adopted.length,0);assert.equal(ids.wallet.textContent,'120');
  ids.sell.click();assert.equal(calls[2].body,sent.body);await ok({...receipt,replayed:true});
  assert.equal(ids.wallet.textContent,'123');assert.match(ids.status.textContent,/上次交易.+城西轶事/);
  assert.deepEqual(adopted,[receipt.profile]);assert.equal(ids.sell.hidden,true);
});
test('路易88：空库存、过期按钮和切图后的迟到回复不会继续出售或覆盖资料',async()=>{
  const {calls,ok,ids,pick,receipt,adopted,bag,listeners}=stand();
  await ok(bag(0));assert.ok(pick().disabled);ids.refresh.click();await ok(bag(3));
  const stale=pick();ids.refresh.click();await ok(bag(2));stale.onclick();
  assert.equal(ids.sell.hidden,true);pick().click();ids.sell.click();
  listeners['box:scenechanged']();assert.equal(calls.at(-1).signal.aborted,true);
  await ok(receipt);assert.deepEqual(adopted,[]);
});

test('邮局读取本地原片的拖放结果，跨关累计，结束只记一次，不打开外链也不虚构金币',async()=>{
  const claims=[],notices=[],player={},window={};
  const c=vm.createContext({window,URL,URLSearchParams,location:{search:'?game=mailhelper'},
    HTMLFormElement:class{},HTMLAnchorElement:class{},document:{addEventListener(){}},
    heziCoin:{claimScore:async(n,options)=>{claims.push([n,options.gameId]);if(n===1)throw Error();return {taskAdvanced:true};},
      notice:t=>notices.push(t),msg:()=>'未保存'}});
  vm.runInContext(read('canvas/swf/local-score.js'),c);window.BoxMailRound.bind(player);
  const trace=s=>player.traceObserver(s);
  const drop=(a,b)=>trace('target[object item]id:'+a+'******dropTarget[object itemHolder]id:'+b);
  drop(1,1);trace('game over');trace('game start');drop(1,2);drop(0,0);drop(99,99);trace('game over');
  assert.equal(claims.length,0);trace('game start');drop(1,1);drop(2,1);drop(100,2);
  trace('2');trace('game start');trace('next level');drop(5,5);drop(5,4);
  window.open('https://example.invalid/105');trace('game over');trace('game over');await tick();
  assert.deepEqual(claims,[[3,'mailhelper']]);assert.match(notices.at(-1),/^第 2 局 · 正确分拣 3 件。任务已更新/);
  trace('game start');drop(2,2);trace('game over');await tick();assert.equal(notices.at(-1),'第 3 局 · 未保存');
  const html=read('canvas/swf/index.html');
  assert.match(html,/allowScriptAccess:false/);assert.match(html,/name==='mailhelper'.*BoxMailRound\.bind/);
});

test('原片只去掉引用不存在的 btn_reg 的监听，重开、原计分、拖放和结束事件仍保留',()=>{
  const swf=fs.readFileSync('public/legacy/canvas/swf/assets/mailhelper.swf');
  const content=require('node:zlib').inflateSync(swf.subarray(8));
  assert.equal(swf.toString('ascii',0,3),'CWS');assert.equal(swf.readUInt32LE(4),content.length+8);
  const at=237178,absent=Buffer.from('60d1022cbf0266db05601566e70560ae024fe80502','hex');
  assert.deepEqual(content.subarray(at,at+absent.length),Buffer.alloc(absent.length,2));
  absent.copy(content,at);
  assert.equal(require('node:crypto').createHash('sha256').update(content).digest('hex'),'3aff8ddc960f63c6565b5a07b9233d7b6a6a5c54c25ef574582743bb47db272e');
  assert.ok(read('canvas/swf/index.html').includes("logLevel:name==='mailhelper'?'info':'error'"));
});

function trainer(){
 const p={account:'7602332',server:1,scene:'tower4F'},e=panel('yinwei','trainer',p);
 const model=rank=>({...p,busy:false,coins:3000,orders:5-2*rank,bands:7-3*rank,enrolled:true,limit:3,level:6,revision:5+rank,
   gear:[{instanceId:'owned-wood',itemId:'local:wood',type:'weapon',increase:1,durability:20,maxDurability:20,repair:null,name:'修炼木剑',rank,strength:rank,equipped:true,next:{level:1,orders:2,bands:3}}]});
 const result={upgrade:{instanceId:'owned-wood',itemId:'local:wood',rank:1,bands:3,orders:2},trainer:model(1)};
 const pick=()=>e.ids.goods.children[0].children.at(-1);
 return {...e,pick,result,model};
}
test('训练师先看消耗再确认，取消、断线重查、迟到回执和连点不多升一星',async()=>{
 const {ids,pick,model,calls,ok,fail,result}=trainer();
 assert.equal(calls[0].url,'/api/kunta/trainer');await ok(model(0));
 const old=pick();old.click();assert.match(ids.status.textContent,/2 密令和 3 橡皮筋/);ids.cancel.click();assert.equal(calls.length,1);
 pick().click();ids.forge.click();ids.forge.onclick();assert.equal(calls.length,2);
 const body=calls[1].body;assert.equal(body.action,'temper');assert.equal(body.instanceId,'owned-wood');assert.equal(body.expectedRevision,5);
 assert.equal(body.rank,undefined);assert.equal(body.bands,undefined);assert.equal(body.orders,undefined);
 await fail(Error('offline'));assert.equal(ids.forge.textContent,'查收回执');ids.forge.click();assert.equal(calls[2].body,body);
 await ok({...result,replayed:true});assert.match(ids.status.textContent,/已升至 1 星/);
 assert.equal(ids.orders.textContent,3);assert.equal(ids.bands.textContent,4);old.click();assert.equal(ids.forge.hidden,true);
});
test('训练师不代扣或猜测回执，在材料不足、跨层、背包读取失败时不发请求',async()=>{
 const {ok,model,pick,ids,host,calls,result}=trainer();
 await ok({...model(0),bands:0});assert.equal(pick().disabled,true);ids.refresh.click();await ok(model(0));
 pick().click();ids.forge.click();await ok({...result,upgrade:{...result.upgrade,rank:3}});
 assert.equal(ids.orders.textContent,5);assert.equal(ids.forge.textContent,'查收回执');
 host.BoxScenes.current='tower3F';ids.forge.click();assert.equal(calls.length,3);
 const late=trainer();late.events.pagehide();await late.ok(late.model(0));assert.equal(late.ids.goods.children.length,0);
});

function cafe(scene='coffee2'){
  const p={account:'7602332',scene,server:1};
  const e=panel('kitchen','index',p,{setTimeout,clearInterval(){},setInterval(){return 1;}});
  const model=(revision=0,round=null)=>({...p,time:Date.now(),revision,cap:10,sold:0,round,
    ingredients:Array.from({length:8},(_,i)=>({name:'食材'+i,n:4})),
    recipes:[0,1,2].map(i=>({name:'套餐'+i,n:1,id:String(12071-i),price:20+10*i,needs:[3,3,3,0,3,0,0,0]}))});
  const choose=()=>e.ids.dishes.children[0].children[1].children[1];
  return {...e,model,choose,p};
}
test('快餐对对碰只发相邻坐标；点提示不自动收菜，换行、空点、断线重查不乱入账',async()=>{
  const {ids,model,calls,ok,fail,events}=cafe(),cells=Array.from({length:64},(_,i)=>(i%8+Math.floor(i/8))%5);
  cells.splice(0,3,0,1,0);cells.splice(8,3,2,0,2);
  assert.equal(calls[0].url,'/api/kitchen');
  const round={id:'test-round',cells,ends:Date.now()+30000,gains:[0,0,0,0,0]};
  await ok({kitchen:model(1,round)});
  assert.equal(ids.board.children.length,64);
  ids.hint.click();assert.match(ids.status.textContent,/试着交换/);assert.equal(calls.length,1);
  const pick=i=>ids.board.children[i].click();
  pick(7);pick(8);pick(8);ids.pack.click();assert.equal(calls.length,1);
  pick(1);pick(9);pick(1);assert.equal(calls.length,2);
  const b=calls[1].body;
  assert.equal(b.action,'swap');assert.equal(b.a,1);assert.equal(b.b,9);
  assert.equal(b.gains,undefined);assert.equal(b.cells,undefined);assert.equal(b.expectedRevision,1);
  await fail(Error('offline'));ids.retry.click();assert.equal(calls[2].body,b);
  await ok({kitchen:model(2,{...round,gains:[3,0,0,0,0]}),replayed:true,
    receipt:{...b,frames:[{}],gains:[3,0,0,0,0]}});
  assert.match(ids.status.textContent,/已查到回执/);ids.pack.click();
  const pack=calls[3].body;assert.equal(pack.action,'pack');assert.equal(pack.score,undefined);
  assert.equal(pack.roundId,round.id);events.pagehide();
  await ok({kitchen:model(3),receipt:{...pack,score:3}});
  assert.doesNotMatch(ids.status.textContent,/已收好/);
});
test('食品加工机和客栈都要求二次确认，错账号回执不覆盖钱包、切场后不消费',async()=>{
  for(const scene of ['nongshe','inn']){
    const {ids,ok,model,calls,choose,adopted,host,p,events}=cafe(scene);
    await ok({kitchen:model()});choose().click();assert.equal(calls.length,1);
    events.keydown({key:'Escape'});assert.match(ids.status.textContent,/已取消/);
    choose().click();choose().click();assert.equal(calls.length,2);
    const b=calls[1].body;assert.equal(b.action,scene==='inn'?'sell':'cook');assert.equal(b.id,'12071');
    assert.equal(b.price,undefined);assert.equal(b.needs,undefined);
    await ok({kitchen:model(1),receipt:{...b,name:'套餐0'},profile:{...p,account:'7602333'}});
    assert.equal(adopted.length,0);assert.match(ids.status.textContent,/回执/);
    host.BoxScenes.current='coffee2';ids.retry.click();assert.equal(calls.length,2);
  }
});

test('路易88 · 不是隐卫也可卖老蜜琥珀，独立确认数量、重用回执，拒绝错误价格和伪装的任务结果',async()=>{
 const {calls,ok,ids,adopted,bag}=stand();
 const amber={itemId:'old-honey-amber',count:2,price:2000,name:'老蜜琥珀'};
 const model={...bag(0),enrolled:false,offers:[],amber};
 await ok(model);const pick=()=>ids.goods.children.at(-1).children.at(-1);
 assert.equal(pick().attrs['aria-label'],'卖一颗老蜜琥珀');assert.equal(pick().disabled,false);
 pick().click();assert.match(ids.status.textContent,/1 颗老蜜琥珀.*2000/);
 ids.cancel.click();assert.equal(calls.length,1);
 pick().click();ids.sell.click();ids.sell.click();assert.equal(calls.length,2);
 const {body}=calls[1];
 assert.equal(body.action,'sellAmber');assert.equal(body.expectedCount,2);
 assert.equal(body.price,undefined);assert.equal(body.expectedRevision,undefined);
 const merchant={...model,coins:model.coins+2000,amber:{...amber,count:1}};
 const reply={merchant,profile:{...model,coins:merchant.coins},sale:{itemId:amber.itemId,name:amber.name,quantity:1,coinsAdded:2000},advanced:false};
 for(const invalid of [{...reply,sale:{...reply.sale,coinsAdded:3000}},{...reply,advanced:true}]){
  await ok(invalid);assert.equal(adopted.length,0);assert.equal(ids.sell.textContent,'查收回执');ids.sell.click();
  assert.equal(calls.at(-1).body,body);
 }
 await ok({...reply,replayed:true});assert.equal(adopted.length,1);assert.equal(ids.wallet.textContent,String(merchant.coins));
 assert.match(ids.status.textContent,/上次交易.+老蜜琥珀.+2000/);assert.doesNotMatch(ids.status.textContent,/城西轶事/);
});

test('路易88 · 两岸可往返探险补给；寄售箱确认出售时不允许换柜台，城西仍能买发酵粉',async()=>{
 for(const scene of ['3','matou','beach']){
  const p={account:'7618441',scene,server:1},e=panel('yinwei','merchant',p),opened=[];
  e.host.BoxGame={openIsland:key=>opened.push(key),openRaft:key=>opened.push(key)};
  await e.ok({...p,enrolled:true,coins:400,revision:1,offers:[{itemId:'64000001',price:3,name:'橡皮筋',count:1}]});
  assert.equal(e.ids.provisions.hidden,scene==='3');
  e.ids.goods.children[0].children.at(-1).click();
  e.ids.provisions.onclick();e.ids.yeast.onclick();assert.deepEqual(opened,[]);
  e.ids.cancel.click();e.ids.provisions.click();e.ids.yeast.click();
  assert.deepEqual(opened,scene==='3'?['stall']:['supplies','stall']);
  e.host.BoxScenes.current='inn';e.ids.provisions.onclick();assert.equal(opened.at(-1),'stall');
 }
});


test('训练师面具按三件翻页，翻页或换栏不保留上次选中项，属性回执与实例都要一致',async()=>{
 const {ids,model,calls,ok}=trainer(),m=model(0);
 for(let i=0;i<7;i++)m.gear.push({instanceId:'mask-'+i,itemId:'mask:boss-1-'+i,type:'mask',increase:2,durability:20,maxDurability:20,repair:null,
  name:'隐卫面具'+i,rank:0,stamina:6,strength:1,equipped:i===4,next:{level:1,orders:2,bands:3}});
 await ok(m);assert.equal(ids.goods.children.length,1);assert.equal(ids.masks.textContent,'面具 7');
 ids.masks.click();assert.equal(ids.goods.children.length,3);assert.equal(ids.page.textContent,'1 / 3');
 const pick=()=>ids.goods.children[0].children.at(-1),old=pick();
 old.click();assert.match(ids.status.textContent,/隐卫面具0/);
 ids.next.click();old.click();assert.equal(ids.forge.hidden,true);
 assert.equal(ids.page.textContent,'2 / 3');assert.equal(calls.length,1);
 ids.next.click();assert.equal(ids.next.disabled,true);assert.equal(ids.goods.children.length,1);
 pick().click();ids.weapons.click();assert.equal(ids.forge.hidden,true);
 ids.masks.click();ids.next.click();pick().click();ids.forge.click();
 const body=calls[1].body;assert.equal(body.instanceId,'mask-3');
 assert.equal(ids.next.disabled,true);assert.equal(ids.weapons.disabled,true);
 const after=structuredClone(m);after.revision++;after.gear[4].rank=1;
 const upgrade={rank:1,instanceId:'mask-3',itemId:'mask:boss-1-3',orders:2,bands:3};
 await ok({trainer:after,upgrade});assert.equal(ids.forge.textContent,'查收回执');
 ids.forge.click();assert.equal(calls[2].body,body);
 after.gear[4].stamina=8;
 await ok({trainer:after,upgrade,replayed:true});assert.equal(ids.forge.hidden,true);
 assert.equal(ids.page.textContent,'2 / 3');assert.match(ids.status.textContent,/已查到回执/);
});

test('小强训练师 · 一层直达面具时没有藏品也能切回武器，越界查询回到武器',async()=>{
 const p={account:'7602332',server:1,scene:'tower4F'};
 const {model}=trainer();
 for(const [search,direct] of [['?tab=mask',true],['?tab=mask&page=99',false]]){
  const {ids,ok}=panel('yinwei','trainer',p,{location:{search}});
  await ok(model(0));
  assert.equal(ids.weapons.attrs['aria-pressed'],String(!direct));
  assert.equal(ids.goods.children.length,1);
  ids.masks.click();assert.match(ids.goods.children[0].textContent,/还没有面具/);
  assert.equal(ids.next.disabled,true);ids.weapons.click();
  assert.equal(ids.masks.attrs['aria-pressed'],'false');
 }
});

test('小强修复只列受损装备，取消不写入，断线用原报价与请求号重查',async()=>{
 const {ids,pick,model,ok,fail,calls,adopted}=trainer(),m=model(0);
 Object.assign(m.gear[0],{durability:18,repair:{coins:20,orders:1,regular:20,envoy:false}});
 await ok(m);ids.repairs.click();pick().click();assert.match(ids.status.textContent,/20 盒币、1 密令/);
 ids.cancel.click();assert.equal(calls.length,1);
 pick().click();ids.forge.click();ids.forge.onclick();assert.equal(calls.length,2);
 const body=calls[1].body;
 assert.deepEqual({...body},{action:'repair',expectedRevision:5,scene:'tower4F',server:1,instanceId:'owned-wood',
  expectedDurability:18,expectedCoins:20,expectedOrders:1,confirmed:true,requestId:body.requestId});
 await fail(Error('offline'));assert.equal(adopted.length,0);ids.forge.click();assert.equal(calls[2].body,body);
 const profile={account:m.account,scene:m.scene,server:m.server,revision:8,coins:2980};
 await ok({trainer:{...model(0),revision:6,orders:4,coins:2980},profile,replayed:true,
  repair:{kind:'repair',instanceId:'owned-wood',itemId:'local:wood',before:18,after:20,envoy:false,coins:20,orders:1,
   coinsAfter:2980,ordersAfter:4}});
 assert.deepEqual(adopted,[profile]);assert.match(ids.status.textContent,/已查到修复回执/);
 assert.equal(ids.coins.textContent,2980);assert.equal(ids.orders.textContent,4);
 assert.equal(ids.forge.hidden,true);assert.match(ids.goods.children[0].textContent,/不用修复/);
});
test('小强修复不代扣缺少的密令、盒币，拒绝其他账号的钱包',async()=>{
 for(const part of [{orders:0},{coins:99},{busy:true}]){
  const {ids,pick,model,ok,calls}=trainer(),m=model(0);
  Object.assign(m.gear[0],{equipped:false,durability:0,repair:{coins:100,orders:4,regular:200,envoy:true}});
  await ok({...m,...part});ids.repairs.click();assert.equal(pick().disabled,true);assert.equal(calls.length,1);
 }
 const {ids,pick,model,ok,adopted}=trainer(),m=model(0);
 Object.assign(m.gear[0],{durability:18,repair:{coins:20,orders:1,regular:20,envoy:false}});
 await ok(m);ids.repairs.click();pick().click();ids.forge.click();
 await ok({trainer:{...model(0),revision:6,orders:4,coins:2980},profile:{account:'7602333',server:1,scene:m.scene,coins:2980,revision:9},
  repair:{kind:'repair',itemId:'local:wood',instanceId:'owned-wood',before:18,after:20,envoy:false,coins:20,orders:1,
   coinsAfter:2980,ordersAfter:4}});
 assert.equal(adopted.length,0);assert.match(ids.status.textContent,/查收回执/);
});
