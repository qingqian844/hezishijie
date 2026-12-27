'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),counter=require('./helpers/scene-counter.cjs');
const flush=()=>new Promise(resolve=>setImmediate(resolve));
const loan=id=>['跳绳','12004',3,1,'agua-rope-v1',id];
const ticket=n=>n.toString(16).padStart(32,'0');
const text=e=>e.elements.filter(el=>el.isConnected).map(el=>el.textContent).join('');
function init(server=1){
  const p={account:'7330001',scene:'7',server,revision:4,coins:100,inventory:{items:[],caps:[]}};
  const e=counter('jump-rope','7','',{},p),starts=[];
  e.root.parent.BoxGame={visitRope:()=>starts.push('jump')};
  assert.equal(e.requests[0].url,'/api/jump-rope');assert.equal(e.requests[0].method,'GET');
  return Object.assign(e,{starts});
}
function state(e,version=0,loanId=null,others=[]){
  const items=loanId?[...others,loan(loanId)]:others;
  const profile={...e.owner,revision:4+version,inventory:{...e.owner.inventory,items}};
  const rope={account:profile.account,scene:'7',server:profile.server,itemId:'12004',version,loanId,
    owned:others.some(row=>String(row[1])==='12004'),full:items.length>=10000,ticket:ticket(version+1)};
  return {profile,serverTime:1000000+version,rope};
}
function settle(e,prior,others=[]){
  const b=e.requests.at(-1).body,borrow=b.action==='borrow',loanId=borrow?b.requestId:b.loanId;
  const {account,scene,server,itemId,version,ticket}=prior.rope;
  const receipt={account,scene,server,itemId,version,ticket,loanId,at:1000000+version,action:b.action,requestId:b.requestId};
  return {...state(e,version+1,borrow?loanId:null,others),receipt,replayed:false};
}
function confirm(e,action='borrow'){
  const n=e.requests.length;e.btn(action==='borrow'?'免费借一根':'归还跳绳').click();
  assert.equal(e.requests.length,n);assert.match(text(e),/不收盒币/);
  const yes=e.btn('确定');yes.click();yes.click();
  assert.equal(e.requests.length,n+1);
  const {body,url,method,adoptProfile}=e.requests.at(-1);
  assert.equal(url,'/api/jump-rope/action');assert.equal(method,'POST');assert.equal(adoptProfile,false);
  assert.deepEqual(Object.keys(body).sort(),['action','confirmed','loanId','requestId','ticket']);
  assert.equal(body.action,action);assert.equal(body.confirmed,true);assert.match(body.requestId,/^[-a-zA-Z0-9_]{12,80}$/);
  return body;
}
test('阿瓜 · 未借绳也能游玩，点开、取消和返回都不写入',async()=>{
  const e=init();await e.reply(state(e));
  e.btn('免费借一根').click();e.btn('再想想').click();e.btn('去跳绳').click();
  assert.deepEqual(e.starts,['jump']);assert.equal(e.adopted.length,0);
  e.btn('免费借一根').click();e.events.keydown({key:'Escape',preventDefault(){}});e.btn('返回湿地').click();
  assert.equal(e.messages[0].type,'box-world-close-game');assert.equal(e.requests.length,1);
});
test('阿瓜 · 借还需分开确认，借单成为借绳编号，还绳用新票，盒币及原道具不变',async()=>{
  const e=init(),other=[['小瓶药水','60040002',3]],v=state(e,0,null,other);await e.reply(v);
  const b=confirm(e);assert.equal(b.loanId,null);assert.equal(b.ticket,v.rope.ticket);
  const borrowed=settle(e,v,other);await e.reply(borrowed);
  assert.deepEqual(e.owner.inventory.items,[...other,loan(b.requestId)]);assert.equal(e.owner.coins,100);
  assert.match(text(e),/已经借了一根跳绳/);assert.equal(e.btn('免费借一根'),undefined);
  const back=confirm(e,'return');assert.equal(back.loanId,b.requestId);assert.notEqual(back.requestId,b.requestId);
  assert.equal(back.ticket,borrowed.rope.ticket);
  await e.reply(settle(e,borrowed,other));assert.equal(e.adopted.length,2);assert.equal(e.owner.coins,100);
  assert.deepEqual(e.owner.inventory.items,other);assert.match(text(e),/已归还/);assert.ok(e.btn('免费借一根'));
});
test('阿瓜 · 自有绳、背包满均可跳绳，无借单不能归还旧绳',async()=>{
  for(const items of [[['跳绳',12004,3]],[['旧绳','12004',3,2]],Array(10000).fill(['月石','12033',3])]){
    const e=init();await e.reply(state(e,0,null,items));
    assert.equal(e.btn('免费借一根'),undefined);assert.equal(e.btn('归还跳绳'),undefined);
    assert.match(text(e),items.length===10000?/背包满/:/自己的跳绳/);
    e.btn('去跳绳').click();assert.deepEqual(e.starts,['jump']);assert.equal(e.requests.length,1);
  }
});
test('阿瓜 · 新站读取后满包也能还，旧同名行仍留在背包',async()=>{
  const e=init(2),others=[['跳绳',12004,3],...Array(9998).fill(['花粉','71000011',3])];
  const v=state(e,1,'loan_original_1',others);Object.assign(e.owner,v.profile);await e.reply(v);
  assert.match(text(e),/自有跳绳 · 有/);assert.match(text(e),/向阿瓜借用 · 1 根/);
  const body=confirm(e,'return');assert.equal(body.loanId,v.rope.loanId);
  await e.reply(settle(e,v,others));assert.equal(e.adopted.length,1);
  assert.equal(e.owner.inventory.items.length,9999);assert.deepEqual(e.owner.inventory.items[0],['跳绳',12004,3]);
  assert.equal(e.btn('归还跳绳'),undefined);assert.equal(e.btn('免费借一根'),undefined);
});
test('阿瓜 · 丢包后不补发，主动核对同一笔借单可读到较新的归还记录',async()=>{
  const e=init(),v=state(e);await e.reply(v);
  const body=confirm(e),{receipt}=settle(e,v);
  e.pending.shift().reject(Error('离线'));await flush();
  assert.equal(e.requests.length,2);assert.equal(e.adopted.length,0);
  Object.assign(e.owner,state(e,1,body.requestId).profile);e.events['box:profile']();
  assert.equal(e.requests.length,2);e.btn('核对收据').click();assert.equal(e.requests.at(-1).body,body);
  await e.reply({...state(e,2),receipt,replayed:true});
  assert.equal(e.adopted.length,1);assert.equal(e.requests.length,3);
  assert.deepEqual(e.owner.inventory.items,[]);assert.match(text(e),/原单已核对/);assert.ok(e.btn('免费借一根'));
});
test('阿瓜 · 错票、错单、库存不符或跳过版本都不得改写背包，核对保留原单参数',async()=>{
  for(const change of [
    d=>d.receipt.ticket=ticket(5),d=>d.receipt.account='other',d=>d.receipt.loanId='other_loan_22',
    d=>d.receipt.requestId='other_request_22',d=>d.receipt.server++,d=>d.receipt.action='return',
    d=>d.receipt.version++,d=>d.rope.ticket=d.receipt.ticket,d=>d.rope.version+=2,
    d=>d.profile.inventory.items.pop(),d=>d.profile.inventory.items.push(loan(d.rope.loanId)),
    d=>d.profile.inventory.items[0][3]=2,d=>d.rope.full=true,d=>d.rope.owned=true,
    d=>{d.rope.owned=true;d.profile.inventory.items.push(['旧绳','12004',3]);}
  ]){
    const e=init(),v=state(e);await e.reply(v);
    const body=confirm(e),packet=settle(e,v);change(packet);await e.reply(packet);
    assert.equal(e.adopted.length,0,String(change));assert.match(text(e),/收据没有核对上/);
    e.btn('核对收据').click();assert.equal(e.requests.at(-1).body,body);
    await e.reply({...settle(e,v),replayed:true});assert.equal(e.adopted.length,1);
  }
});
test('阿瓜 · 同站旧借单冲突只重读，确认期间收到道具变化时取消也会刷新',async()=>{
  const e=init(),v=state(e);await e.reply(v);confirm(e);
  e.pending.shift().reject(Object.assign(Error('请重新查看。'),{status:409,code:'ROPE_STALE'}));await flush();
  assert.equal(e.btn('核对收据'),undefined);assert.equal(e.adopted.length,0);
  e.btn('刷新').click();assert.equal(e.requests.at(-1).method,'GET');await e.reply(v);
  e.btn('免费借一根').click();e.owner.revision++;e.owner.inventory.items=[['跳绳',12004,3]];
  e.events['box:profile']();assert.equal(e.requests.length,3);e.btn('再想想').click();
  assert.equal(e.requests.length,4);assert.equal(e.requests.at(-1).method,'GET');
  const next=state(e,0,null,e.owner.inventory.items);next.profile.revision=5;await e.reply(next);
  assert.equal(e.btn('免费借一根'),undefined);assert.equal(e.adopted.length,0);
});
test('阿瓜 · 旧会话、换站、离开湿地、主动关闭时不收取迟到的回单',async()=>{
  for(const kind of ['account','server','scene','close','logout']){
    const e=init(),v=state(e);await e.reply(v);confirm(e);const old=settle(e,v);
    if(kind==='close')e.root.BoxSceneCounter.close();
    else if(kind==='logout')e.events['box:logout']();
    else if(kind==='scene'){e.root.parent.BoxScenes.current='4';e.events['box:scenechanged']();}
    else{e.owner[kind]=kind==='account'?'other':2;e.events['box:profile']();}
    assert.equal(e.requests.at(-1).signal.aborted,true,kind);
    await e.reply(old);assert.equal(e.adopted.length,0);assert.equal(e.requests.length,2);
  }
});
test('阿瓜 · 读到旧接口、移走的绳或错误场景时只可重读或返回，旧主窗缺导航不会露出空按钮',async()=>{
  for(const change of [d=>delete d.rope,d=>d.rope.scene='4',d=>d.profile.visitOwner='other',
    d=>d.profile.visitTeamId=1,d=>d.rope.ticket=null,d=>d.rope.version=2,d=>d.profile.inventory.items.pop()]){
    const e=init(),v=state(e,1,'loan_existing_1');change(v);await e.reply(v);
    assert.equal(e.btn('归还跳绳'),undefined);assert.ok(e.btn('刷新'));assert.ok(e.btn('返回'));
    delete e.root.parent.BoxGame;e.btn('刷新').click();await e.reply(state(e,1,'loan_existing_1'));
    assert.equal(e.btn('去跳绳'),undefined);assert.ok(e.btn('归还跳绳'));
  }
});
test('阿瓜 · 丢包后也可主动刷新背包，只有新版本更新库存，不会再发借用单',async()=>{
  const e=init(),v=state(e);await e.reply(v);const body=confirm(e);
  e.pending.shift().reject(Error('未连接'));await flush();
  e.btn('刷新').click();const fresh=state(e,1,body.requestId);await e.reply(fresh);
  assert.deepEqual(e.owner.inventory.items,[loan(body.requestId)]);assert.equal(e.adopted.length,1);
  assert.ok(e.btn('归还跳绳'));e.btn('刷新').click();await e.reply(fresh);
  assert.equal(e.adopted.length,1);assert.deepEqual(e.requests.map(r=>r.method),['GET','POST','GET','GET']);
});
test('阿瓜 · 归还丢包后旧单只作核对，后借的新绳不受影响',async()=>{
  const e=init(),v=state(e,1,'loan_original_1');await e.reply(v);
  const body=confirm(e,'return'),{receipt}=settle(e,v);
  e.pending.shift().reject(Error('连接中断'));await flush();
  e.btn('核对收据').click();assert.equal(e.requests.at(-1).body,body);
  await e.reply({...state(e,3,'another_loan_2'),receipt,replayed:true});
  assert.deepEqual(e.owner.inventory.items,[loan('another_loan_2')]);assert.ok(e.btn('归还跳绳'));
  assert.match(text(e),/原单已核对/);
});
test('阿瓜 · 借还窗口只引用本地资源，原跳绳仍可打开',()=>{
  const fs=require('node:fs'),path=require('node:path');
  const base=path.resolve(__dirname,'../public/legacy/canvas/jump-rope');
  const html=fs.readFileSync(path.join(base,'index.html'),'utf8');
  assert.match(html,/本机重温.*自愿免费借还.*本机补绘/);
  for(const [,ref] of html.matchAll(/(?:src|href)="([^"?]+)[^"]*"/g)){
    assert.doesNotMatch(ref,/^(?:\w+:|\/)/);assert.ok(fs.existsSync(path.resolve(base,ref)),ref);
  }
  for(const ref of ['../../UI/item/agua-rope.svg','../../map/npc/agua.svg','../swf/assets/frogjump.swf'])
    assert.ok(fs.existsSync(path.resolve(base,ref)),ref);
});

function touchGame(game='frogjump',touch=true){
  const {runInNewContext}=require('node:vm');
  const source=require('node:fs').readFileSync(require('node:path').join(__dirname,'../public/legacy/canvas/swf/frogjump-touch.js'),'utf8');
  const timers=new Map(),events=[],objects=[],classes=new Set();
  const target=()=>({on:{},addEventListener(k,f){this.on[k]=f;},emit(k,data={}){this.on[k]?.(data);}});
  const pad={...target(),classList:{add:v=>classes.add(v),remove:v=>classes.delete(v)},setAttribute(k,v){this[k]=v;}};
  const player={isConnected:true,dispatchEvent:e=>events.push(e)};
  const document={...target(),hidden:false,querySelector:s=>s==='#stage ruffle-player'?player:null,
    createElement:()=>pad,body:{append:el=>objects.push(el)}};
  const window={...target(),location:{search:'?game='+game},navigator:{maxTouchPoints:touch?2:0},
    setTimeout(f){timers.set(1,f);return 1;},clearTimeout:k=>timers.delete(k)};
  class KeyboardEvent{constructor(type,fields){Object.assign(this,{type},fields);}}
  runInNewContext(source,{window,document,URLSearchParams,KeyboardEvent});
  const down=(id=1,extra={})=>pad.emit('pointerdown',{button:0,isPrimary:true,pointerId:id,preventDefault(){},...extra});
  return {objects,player,document,window,pad,down,classes,timers,events,keys:()=>events.map(e=>e.type)};
}

test('湿地跳跳绳 · 触控键只跟随跳绳，其他小游戏和纯键盘页面不添加按钮',()=>{
  for(const key of ['mailhelper','capmatching','dumplings','unknown'])assert.equal(touchGame(key).objects.length,0);
  assert.equal(touchGame('frogjump',false).objects.length,0);
  const {objects,pad,keys}=touchGame();
  assert.deepEqual(objects,[pad]);assert.equal(pad['aria-label'],'起跳（空格键）');assert.deepEqual(keys(),[]);
});
test('湿地跳跳绳 · 一次触摸只有一对空格，第二指、手势外的松手和合成点击不会多跳',()=>{
  const {down,pad,classes,events,keys,timers}=touchGame();
  down(1,{button:2});down(2,{isPrimary:false});assert.deepEqual(keys(),[]);
  down(3);down(4);pad.emit('pointerup',{pointerId:4});
  assert.ok(classes.has('pressed'));assert.deepEqual(keys(),['keydown']);
  pad.emit('pointerup',{pointerId:3});pad.emit('lostpointercapture',{pointerId:3});pad.emit('click',{detail:1});
  assert.equal(timers.size,0);assert.equal(classes.size,0);
  assert.deepEqual(keys(),['keydown','keyup']);
  assert.ok(events.every(e=>e.code==='Space'&&e.keyCode===32&&e.key===' '&&e.bubbles&&e.composed));
});
test('湿地跳跳绳 · 触摸取消、失焦、切后台和关闭都会松开，离场不再发送按键',()=>{
  for(const type of ['pointercancel','lostpointercapture','blur','visibilitychange','pagehide']){
    const e=touchGame();e.down();
    if(type==='visibilitychange'){e.document.hidden=true;e.document.emit(type);e.down();}
    else if(type.startsWith('pointer')||type==='lostpointercapture')e.pad.emit(type,{pointerId:1});
    else e.window.emit(type);
    e.player.isConnected=false;e.down();
    assert.deepEqual(e.keys(),['keydown','keyup']);assert.equal(e.timers.size,0);
  }
});
test('湿地跳跳绳 · 辅助点击和丢失松手事件均会复位，之后可以再次起跳',()=>{
  const {down,pad,timers,keys,classes}=touchGame();
  pad.emit('click',{detail:0});timers.get(1)();down();timers.get(1)();
  assert.deepEqual(keys(),['keydown','keyup','keydown','keyup']);assert.equal(classes.size,0);
});
