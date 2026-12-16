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
  const root={parent:host,addEventListener:(type,fn)=>events[type]=fn,BoxAPI:{request:(url,opts)=>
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
  assert.deepEqual(claims,[[3,'mailhelper']]);assert.match(notices.at(-1),/3 件.*任务已更新/);
  trace('game start');drop(2,2);trace('game over');await tick();assert.equal(notices.at(-1),'未保存');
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
