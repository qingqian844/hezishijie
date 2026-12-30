const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {webcrypto:crypto}=require('node:crypto');
const tick=()=>new Promise(resolve=>setImmediate(resolve));
const base='public/legacy/canvas/moodnote/';
async function start({canBake=true,hash='#puzzle',pressTrail}={}){
  const el={},events={},calls=[],queue=[],profile={account:'7512345',scene:'gamehall',server:1,pressTrail};
  class Node{
    constructor(){this.children=[];this.textContent=this.value='';this.dataset={};this.classList={add(){},remove(){},toggle(){}};}
    append(...xs){this.children.push(...xs);}
    querySelectorAll(){return [];}
    setAttribute(k,v){this[k]=v;}
    showModal(){this.open=true;}
    close(){this.open=false;}
    focus(){}
    replaceChildren(...xs){this.children=xs;}
    getContext(){return {clearRect(){},drawImage(){}};}
  }
  for(const match of fs.readFileSync(base+'index.html','utf8').matchAll(/id="([^"]+)"/g))el[match[1]]=new Node();
  const BoxAPI={requireSession:async()=>profile,getProfile:()=>profile,refresh:async()=>profile,request:(url,opts)=>{
    calls.push({url,opts});return new Promise(resolve=>queue.push(resolve));
  }};
  const win={BoxStrokes:{paper:lines=>({lines,setAttribute(){}})},addEventListener:(key,fn)=>events[key]=fn,parent:{},crypto};
  const reply=async data=>{assert.ok(queue.length);queue.shift()(data);await tick();};
  vm.runInNewContext(fs.readFileSync(base+'app.js','utf8'),{window:win,BoxAPI,location:{hash},AbortController,crypto,
    document:{addEventListener(){},getElementById:id=>el[id],createElement:()=>new Node()},setInterval(){},clearInterval(){}});
  await tick();
  await reply({viewer:{account:profile.account,canBake},wall:{scope:hash.startsWith('#drawing-')?'all':'mine',revision:1,items:[]}});
  return {win,el,events,profile,calls,reply,card:{...profile,book:{card:'我和密语拍档拼好了梦乡！'}}};
}

test('推推小游戏 · 只认当前站的本人，去风云榜时仅传位置，面包草稿不提交',async()=>{
  const {win,el,profile,calls}=await start({hash:'#mine'}),messages=[];
  let link;win.BoxTuitui={book:args=>{link=args.minigames;return {open(){}};}};
  Object.assign(win.parent,{BoxAPI:{getProfile:()=>profile},BoxScenes:{current:profile.scene},
    BoxOnline:{ready:false,room:{server:profile.server,scene:profile.scene}},postMessage:m=>messages.push(m)});
  el.text.value='没写完的面包';el.openTuitui.onclick();
  const target={account:profile.account,server:profile.server,scene:profile.scene};
  assert.equal(link(target),false);win.parent.BoxOnline.ready=true;
  for(const bad of [{account:'other'},{scene:'mail'},{server:12}])assert.equal(link({...target,...bad}),false);
  assert.equal(messages.length,0);assert.equal(link(target),true);
  assert.deepEqual({...messages[0]},{type:'box-world:journey-go',rule:'mini-rank',destination:'league',target});
  assert.equal(calls.length,1);
});

test('密语推推卡 · 不自动发，确认时只提交所见文字，取消不发，重复按确认不多发',async()=>{
  const {el,calls,reply,card}=await start();
  assert.deepEqual(calls.map(c=>c.url),['/api/mood-bread?scope=mine','/api/puzzle']);
  await reply(card);
  assert.equal(el.text.value,card.book.card);assert.match(el.hint.textContent,/草稿/);
  assert.ok(calls.every(c=>!c.opts.method));el.bake.onclick();
  assert.equal(el.shareCheck.open,true);assert.ok(el.checkPaper.hidden);
  assert.equal(el.shareText.textContent,card.book.card);el.keepDraft.onclick();
  assert.equal(el.shareCheck.open,false);assert.equal(calls.length,2);
  el.text.value='下次一起去梦乡';el.text.oninput();el.bake.onclick();
  assert.equal(el.shareText.textContent,'下次一起去梦乡');
  el.shareNow.onclick();el.shareNow.onclick();await tick();
  assert.equal(calls.length,3);
  const {requestId,...body}=calls[2].opts.body;
  assert.ok(requestId);assert.equal(calls[2].url,'/api/mood-bread/action');
  assert.deepEqual(body,{action:'bake',text:'下次一起去梦乡',mood:1});
});
test('密语推推卡 · 迟到草稿不覆盖输入，错误账号或房间不接收，已达今日上限不读取',async()=>{
  const {el,calls,reply,card}=await start();
  el.text.value='我自己写的';await reply(card);
  assert.equal(el.text.value,'我自己写的');
  el.text.value='';el.text.oninput();el.draftBtn.onclick();await reply({...card,account:'其他'});
  assert.equal(el.text.value,'');el.draftBtn.onclick();await reply({...card,server:2});
  assert.equal(el.text.value,'');el.draftBtn.onclick();await reply({...card,scene:'1'});
  assert.equal(el.text.value,'');assert.ok(calls.every(c=>!c.opts.method));
  const second=await start({canBake:false});assert.equal(second.calls.length,1);
  assert.equal(second.el.bake.disabled,true);
  assert.equal((await start({hash:'#mine'})).calls.length,1);
});

test('推推游戏榜 · 打开和返回不发布、不覆盖草稿，退出账号时清理内层弹窗',async()=>{
  const {win,el,events,calls}=await start({hash:'#mine'});
  let opens=0;
  win.BoxScoreboard={show(panel){opens++;panel.showModal();return {close:()=>panel.close()};}};
  el.text.value='还没发的草稿';el.text.oninput();
  assert.equal(el.openRanks.disabled,false);el.openRanks.onclick();el.openRanks.onclick();
  assert.equal(opens,1);assert.ok(el.gameRanks.open);
  events.keydown({key:'Escape'});el.gameRanks.close();
  assert.equal(el.text.value,'还没发的草稿');assert.ok(!el.shareCheck.open);
  el.openRanks.onclick();events['box:profile']({detail:{account:'其他'}});
  assert.equal(el.text.value,'');assert.ok(!el.gameRanks.open);assert.ok(el.openRanks.disabled);
  assert.deepEqual(calls.map(c=>c.url),['/api/mood-bread?scope=mine']);
});

test('涂鸦推推 · 画室到草稿，只认服务器本人返回的画，选图后还要预览和确认',async()=>{
 const id='11111111-2222-3333-4444-555555555555',hash='#drawing-'+id;
 const {el,calls,reply,profile}=await start({hash});
 assert.deepEqual(calls.map(v=>v.url),['/api/mood-bread?scope=all','/api/mood-bread/drawings']);
 const art={account:profile.account,drawings:[{id,lines:[['#443300',5,15,12]]}]};
 await reply(art);assert.equal(el.photoDraft.hidden,false);
 assert.equal(el.draftPaper.width,720);assert.equal(el.draftPaper.height,540);
 el.text.value='花开啦';el.bake.onclick();
 assert.equal(el.shareCheck.open,true);assert.match(el.checkTitle.textContent,/涂鸦/);
 el.keepDraft.onclick();assert.equal(calls.length,2);
 el.removePhoto.onclick();assert.equal(el.photoDraft.hidden,true);
 el.openDrawings.onclick();await reply(art);
 el.drawGrid.children[0].onclick();assert.equal(el.drawings.open,false);
 el.bake.onclick();el.shareNow.onclick();el.shareNow.onclick();await tick();
 const writes=calls.filter(c=>c.opts.method==='POST');
 assert.equal(writes.length,1);
 const {requestId,...intent}=writes[0].opts.body;
 assert.ok(requestId);assert.deepEqual(intent,{action:'bake',text:'花开啦',mood:1,drawingId:id});
});
test('涂鸦推推 · 取消取画、切换账号、作品已撤回及今日已烤都不能代发',async()=>{
 const id='11111111-2222-3333-4444-555555555555',hash='#drawing-'+id;
 const {el,calls,reply,profile}=await start({hash});
 await reply({account:profile.account,drawings:[]});assert.match(el.hint.textContent,/不可用/);
 el.openDrawings.onclick();el.drawBack.onclick();await reply({account:profile.account,drawings:[{id}]});
 assert.equal(el.drawGrid.children.length,0);
 el.openDrawings.onclick();await reply({account:'other',drawings:[{id}]});
 assert.equal(el.bake.disabled,true);
 assert.ok(calls.every(c=>!c.opts.method));
 const used=await start({hash,canBake:false});assert.equal(used.calls.length,1);assert.ok(used.el.openDrawings.disabled);
});

test('通讯员推推卡 · 交稿后才带草稿、不带照片、可改可撤、只在明确确认后发一次',async()=>{
  const {el,calls}=await start({hash:'#press',pressTrail:10});
  assert.match(el.text.value,/@盒子世界 @辅导员点点/);assert.equal(calls.length,1);
  el.bake.onclick();assert.ok(el.shareCheck.open);assert.ok(el.checkPaper.hidden);el.keepDraft.onclick();
  assert.equal(calls.length,1);el.text.value='车站见';el.text.oninput();el.bake.onclick();
  el.shareNow.onclick();el.shareNow.onclick();await tick();assert.equal(calls.length,2);
  const {requestId,...body}=calls[1].opts.body;
  assert.ok(requestId);assert.deepEqual(body,{action:'bake',text:'车站见',mood:1});
  for(const params of [{pressTrail:9},{pressTrail:10,canBake:false}]){
    const a=await start({hash:'#press',...params});assert.ok(!a.el.text.value);assert.equal(a.calls.length,1);
  }
});
