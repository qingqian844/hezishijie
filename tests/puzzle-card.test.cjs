const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {webcrypto:crypto}=require('node:crypto');
const tick=()=>new Promise(resolve=>setImmediate(resolve));
const base='public/legacy/canvas/moodnote/';
async function start({canBake=true,hash='#puzzle'}={}){
  const el={},events={},calls=[],queue=[],profile={account:'7512345',scene:'gamehall',server:1};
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
  const win={addEventListener:(key,fn)=>events[key]=fn,parent:{},crypto};
  const reply=async data=>{assert.ok(queue.length);queue.shift()(data);await tick();};
  vm.runInNewContext(fs.readFileSync(base+'app.js','utf8'),{window:win,BoxAPI,location:{hash},AbortController,crypto,
    document:{addEventListener(){},getElementById:id=>el[id],createElement:()=>new Node()},setInterval(){},clearInterval(){}});
  await tick();
  await reply({viewer:{account:profile.account,canBake},wall:{scope:'mine',revision:1,items:[]}});
  return {win,el,events,profile,calls,reply,card:{...profile,book:{card:'我和密语拍档拼好了梦乡！'}}};
}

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
