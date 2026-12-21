import test from 'node:test';
import installPaper from './helpers/paper-loading.cjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import crypto from 'node:crypto';
import zlib from 'node:zlib';
import {fileURLToPath} from 'node:url';

const project=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const chatSource=fs.readFileSync(path.join(project,'public/legacy/local-spirit-chat.js'),'utf8');
const companionSource=fs.readFileSync(path.join(project,'public/legacy/local-companions.js'),'utf8');
const settle=()=>new Promise(resolve=>setImmediate(resolve));
const creature=(changes={})=>({instanceId:'owned-real',id:'dropBaby',name:'水滴宝宝',level:2,xp:40,location:'bag',hp:120,mp:80,stats:{maxHp:132,maxMp:86,attack:17,defense:16,speed:12},skills:[{id:'element',name:'水滴冲击',mp:12}],...changes});

// Execute the shipped modules against a DOM/event fixture. No browser, copied
// chat controller, network service or screenshot geometry is used by this test.
function setup(options={}){
  let profile={account:'1000001',name:'本人',revision:5,coins:2567,bankCoins:80,inventory:{spirits:[creature()],transports:[],caps:[]},spirit:'dropBaby',spiritInstance:'owned-real',...options.profile};
  const effects=[],requests=[],listeners=new Map(),intervals=new Map();let interval=0,stops=0;
  function descendants(node){return node.children.flatMap(child=>[child,...descendants(child)]);}
  function matches(node,selector){
    selector=selector.trim();
    if(selector.startsWith('.'))return node.className.split(/\s+/).includes(selector.slice(1));
    if(selector.startsWith('#'))return node.id===selector.slice(1);
    if(selector==='button:not(:disabled)')return node.tagName==='button'&&!node.disabled;
    if(selector==='[tabindex="0"]')return node.tabIndex===0;
    return node.tagName===selector;
  }
  class Element{
    constructor(tag){this.tagName=tag;this.children=[];this.parentNode=null;this.attributes={};this.dataset={};this.style={setProperty(k,v){this[k]=v;}};this.className='';this._text='';this.events={};this.disabled=false;this.hidden=false;this.value='';this.tabIndex=-1;this._scrollTop=0;this.classList={add:(...names)=>{this.className=[...new Set([...this.className.split(/\s+/).filter(Boolean),...names])].join(' ');},remove:(...names)=>{this.className=this.className.split(/\s+/).filter(x=>!names.includes(x)).join(' ');}};}
    get isConnected(){return this===document.body||Boolean(this.parentNode?.isConnected);}
    get textContent(){return this._text+this.children.map(child=>child.textContent).join('');}
    set textContent(value){this.replaceChildren();this._text=String(value);}
    set innerHTML(_){throw Error('The module must use text nodes, not innerHTML');}
    append(...nodes){for(const node of nodes){if(node.parentNode)node.remove();node.parentNode=this;this.children.push(node);}}
    replaceChildren(...nodes){for(const node of this.children)node.parentNode=null;this.children=[];this._text='';this.append(...nodes);}
    remove(){if(this.parentNode)this.parentNode.children=this.parentNode.children.filter(child=>child!==this);this.parentNode=null;}
    contains(node){return node===this||descendants(this).includes(node);}
    setAttribute(k,v){this.attributes[k]=String(v);}
    getAttribute(k){return this.attributes[k]??null;}
    addEventListener(k,fn){(this.events[k]??=[]).push(fn);}
    focus(){document.activeElement=this;}
    querySelectorAll(selector){return descendants(this).filter(node=>selector.split(',').some(s=>matches(node,s)));}
    querySelector(selector){return this.querySelectorAll(selector)[0]||null;}
    get clientHeight(){return this.className==='spirit-chat-log'?246:0;}
    get scrollHeight(){return this.className==='spirit-chat-log'?Math.max(this.clientHeight,this.children.length*32):0;}
    get scrollTop(){return this._scrollTop;}
    set scrollTop(value){this._scrollTop=Math.min(Math.max(0,this.scrollHeight-this.clientHeight),Math.max(0,Number(value)||0));}
    fire(type,details={}){
      const event={type,target:this,bubbles:true,defaultPrevented:false,stopped:false,preventDefault(){this.defaultPrevented=true;},stopPropagation(){this.stopped=true;},...details};
      for(let node=this;node;node=event.bubbles&&!event.stopped?node.parentNode:null){event.currentTarget=node;for(const fn of node.events[type]||[])fn(event);}
      return event;
    }
    click(){if(!this.disabled)return this.fire('click');}
  }
  const document={activeElement:null,createElement:tag=>new Element(tag),querySelector:s=>document.body.querySelector(s)};document.body=new Element('body');document.activeElement=document.body;
  const forbidden=kind=>(...args)=>{effects.push({kind,args});throw Error('Unexpected '+kind);};
  const context={document,console,Date,Promise,setTimeout,clearTimeout,setInterval:fn=>{intervals.set(++interval,fn);return interval;},clearInterval:id=>intervals.delete(id),addEventListener:(type,fn)=>{if(!listeners.has(type))listeners.set(type,[]);listeners.get(type).push(fn);},fetch:forbidden('fetch'),WebSocket:forbidden('WebSocket'),localStorage:{setItem:forbidden('localStorage.setItem'),getItem:forbidden('localStorage.getItem')},postMessage:forbidden('postMessage')};context.window=context;
  function emit(type,detail){for(const fn of listeners.get(type)||[])fn({type,detail});}
  context.BoxAPI={getProfile:()=>profile,request:(url,opts={})=>{
    requests.push({url,opts});if(!options.companions)throw Error('Chat must not request an API');
    if(url==='/api/spirits'&&!opts.method)return Promise.resolve({profile,catalog:{species:[{id:'dropBaby',name:'水滴宝宝',element:'water',elementName:'水'},{id:'seedBaby',name:'种子娃娃',element:'wood',elementName:'木'}]},spirits:{eggs:[],released:[],training:[],fight:null}});
    if(url==='/api/players/1000002/public'&&!opts.method)return Promise.resolve({user:{account:'1000002',name:'其他玩家',followingSpirit:creature({instanceId:'remote-real',id:'seedBaby',name:'种子娃娃'})}});
    throw Error('Unexpected request '+url);
  },adopt:value=>{if(!options.companions)return forbidden('BoxAPI.adopt')(value);profile=value;context.BoxCompanions?.onProfile(value);emit('box:profile',value);return value;}};
  vm.runInNewContext(chatSource,context,{filename:'local-spirit-chat.js'});const api=context.BoxSpiritChat;api.init({stopMovement:()=>stops++});
  if(options.companions){vm.runInNewContext(companionSource,context,{filename:'local-companions.js'});context.BoxCompanions.init({profile,stopMovement:()=>stops++});}
  return {api,context,document,effects,requests,listeners,emit,get:s=>document.querySelector(s),label:text=>document.body.querySelectorAll('button').find(el=>el.getAttribute('aria-label')===text),get profile(){return profile;},get stops(){return stops;},replace(value,notify=false){profile=value;if(notify){context.BoxCompanions?.onProfile(value);emit('box:profile',value);}},draft(text){const node=document.querySelector('.spirit-chat-input');node.value=text;node.fire('input');return node;}};
}

test('an owned instance opens an empty independent dialog using its original portrait',()=>{
  const e=setup(),before=JSON.stringify(e.profile),card=e.document.createElement('section'),entry=e.document.createElement('button');card.append(entry);e.document.body.append(card);entry.focus();
  assert.equal(e.api.open('owned-real'),true);assert.equal(e.api.visible,true);assert.equal(e.api.instanceId,'owned-real');assert.equal(e.get('.spirit-chat-panel').getAttribute('role'),'dialog');assert.equal(e.get('.spirit-chat-portrait').src,'map/spirit/dropBaby.png');assert.equal(e.get('.spirit-chat-log').children.length,0);assert.equal(e.label('发送').disabled,true);assert.equal(e.stops,1);assert.equal(card.isConnected,true);
  e.label('关闭精灵聊天').click();assert.equal(e.api.visible,false);assert.equal(e.api.instanceId,'');assert.equal(e.document.activeElement,entry);assert.equal(card.isConnected,true);assert.equal(JSON.stringify(e.profile),before);assert.deepEqual(e.requests,[]);assert.deepEqual(e.effects,[]);
});

test('all six episode 2 presets send at once without clearing a draft or speaking to other actors',()=>{
  const e=setup();e.api.open('owned-real');e.draft('声音只留在对话框');
  const expected=[
    ['你吃饭了吗？','吃了，在食神奶奶那吃的饺子！'],
    ['现在几点了？','请看屏幕右下角！'],
    ['今天过的怎么样？','过的很好啊，盒子世界每天都很快乐！'],
    ['今天天气好吗？','你看下窗外就知道了！'],
    ['我要走啦！','拜拜！记得明天还要来哦！'],
    ['我今天很开心！','开心就好啊，我每天在盒子世界都很开心。']
  ];
  assert.equal(e.get('.spirit-chat-quick-menu').children.length,expected.length);
  for(const [question,answer] of expected){
    const lines=e.get('.spirit-chat-log').children,count=lines.length;
    e.label('快捷语言').click();assert.equal(e.label('快捷语言').getAttribute('aria-expanded'),'true');
    e.label(question).click();
    assert.equal(e.get('.spirit-chat-input').value,'声音只留在对话框');
    assert.equal(e.get('.spirit-chat-quick-menu').hidden,true);
    assert.equal(e.label('快捷语言').getAttribute('aria-expanded'),'false');
    assert.equal(e.label('发送').disabled,false);
    assert.equal(lines.at(-2).textContent,'我：'+question);
    assert.equal(lines.at(-1).textContent,'水滴宝宝：'+answer);
    e.label(question).click();assert.equal(lines.length,count+2);
  }
  e.label('发送').click();assert.equal(e.get('.spirit-chat-log').children.at(-2).textContent,'我：声音只留在对话框');
  assert.equal(e.get('.spirit-chat-input').value,'');assert.equal(e.label('发送').disabled,true);
  assert.deepEqual(e.requests,[]);assert.deepEqual(e.effects,[]);
});

test('the keyboard menu closes before the panel; typed questions pick the right answer even when they contain 今天',()=>{
  const e=setup();e.api.open('owned-real');e.label('快捷语言').click();
  e.label('今天天气好吗？').fire('keydown',{key:'Escape'});
  assert.equal(e.get('.spirit-chat-quick-menu').hidden,true);assert.equal(e.api.visible,true);
  assert.equal(e.document.activeElement,e.label('快捷语言'));
  for(const [question,answer] of [['今天的天气怎么样？','窗外'],['我今天很开心','开心就好啊'],['hi','我还不知道怎么回答你这个问题']]){
    e.draft(question);e.label('发送').click();
    assert.ok(e.get('.spirit-chat-log').children.at(-1).textContent.includes(answer));
  }
});

test('free text is displayed as literal text, preserves economy, and does not reach any channel',()=>{
  const e=setup({profile:{inventory:{spirits:[creature({name:'<img onerror=alert(1)>'})],transports:[],caps:[]}}}),before=JSON.stringify(e.profile);e.api.open('owned-real');e.draft('<script>hello & 你好</script>');e.label('发送').click();const lines=e.get('.spirit-chat-log').children;
  assert.equal(lines[0].children[1].textContent,'<script>hello & 你好</script>');assert.equal(lines[0].children[1].children.length,0);assert.equal(lines[1].children[0].textContent,'<img onerror=alert(1)>：');assert.match(lines[1].textContent,/我还不知道怎么回答你这个问题/);assert.equal(e.get('script'),null);assert.equal(JSON.stringify(e.profile),before);assert.deepEqual(e.requests,[]);assert.deepEqual(e.effects,[]);
});

test('blank, overlong, composing and duplicate submissions do not invent dialogue',()=>{
  const e=setup();e.api.open('owned-real');e.draft('  \n ');assert.equal(e.label('发送').disabled,true);
  const input=e.draft('你吃饭了吗？');input.fire('keydown',{key:'Enter',isComposing:true});assert.equal(e.get('.spirit-chat-log').children.length,0);input.fire('keydown',{key:'Enter',shiftKey:true});assert.equal(e.get('.spirit-chat-log').children.length,0);const enter=input.fire('keydown',{key:'Enter',isComposing:false});assert.equal(enter.defaultPrevented,true);assert.equal(e.get('.spirit-chat-log').children.length,2);input.fire('keydown',{key:'Enter'});assert.equal(e.get('.spirit-chat-log').children.length,2);
  e.draft('😀'.repeat(121));e.label('发送').click();assert.match(e.get('.spirit-chat-status').textContent,/最多说120个字/);assert.equal(e.get('.spirit-chat-log').children.length,2);e.draft('😀'.repeat(120));e.label('发送').click();assert.equal(e.get('.spirit-chat-log').children.length,4);
  e.draft('你好');e.label('快捷语言').click();e.label('发送').click();assert.equal(e.label('快捷语言').getAttribute('aria-expanded'),'false');
});

test('open uses the current API profile, rejects foreign/deleted/species-only instances and unsafe art',()=>{
  const invalidProfiles=[{account:'1000002',inventory:{spirits:[]}},{account:'../1000001',inventory:{spirits:[creature()]}},{account:1000001,inventory:{spirits:[creature()]}},{account:'1000001',inventory:{spirits:[{id:'dropBaby'}]}},{account:'1000001',inventory:{spirits:[creature({id:'../../outside'})]}},{account:'1000001',inventory:{spirits:null}}];
  for(const profile of invalidProfiles){const e=setup({profile});assert.equal(e.api.open('owned-real'),false);assert.equal(e.api.visible,false);assert.equal(e.document.body.children.length,0);assert.deepEqual(e.requests,[]);}
  const e=setup();assert.equal(e.api.open('remote-real'),false);assert.equal(e.api.open('dropBaby'),false);e.emit('box:profile',{account:'1000002',inventory:{spirits:[creature({instanceId:'remote-real'})]}});assert.equal(e.api.open('remote-real'),false);assert.equal(e.api.open('owned-real'),true);
  e.replace({...e.profile,account:'1000002',inventory:{spirits:[]}});assert.equal(e.api.open('remote-real'),false);assert.equal(e.api.visible,false);
});

test('send rechecks the API profile even when no profile event was dispatched',()=>{
  for(const changes of [{account:'1000002'},{inventory:{spirits:[]}},{inventory:{spirits:[creature({id:'../../outside'})]}}]){const e=setup();e.api.open('owned-real');e.draft('现在几点了？');const log=e.get('.spirit-chat-log'),button=e.label('发送');e.replace({...e.profile,...changes});button.click();assert.equal(log.children.length,0);assert.equal(e.api.visible,false);assert.equal(e.api.instanceId,'');assert.deepEqual(e.requests,[]);assert.deepEqual(e.effects,[]);}
});

test('profile loss, account switch, logout, scene change and pagehide clear the transient session',()=>{
  for(const action of ['removed','account','box:logout','box:scenechanged','pagehide']){const e=setup();e.api.open('owned-real');e.draft('你好');e.label('发送').click();const oldButton=e.label('你吃饭了吗？');if(action==='removed')e.replace({...e.profile,inventory:{spirits:[]}},true);else if(action==='account')e.replace({...e.profile,account:'1000002'},true);else e.emit(action);assert.equal(e.api.visible,false);assert.equal(e.get('#spiritChatLayer'),null);oldButton.click();assert.equal(e.api.visible,false);if(action==='removed'||action==='account')e.replace({...e.profile,account:'1000001',inventory:{spirits:[creature()]}},true);e.api.open('owned-real');assert.equal(e.get('.spirit-chat-log').children.length,0);}
  const e=setup();e.api.open('owned-real');e.replace(null,true);assert.equal(e.api.visible,false);
});

test('reopen and instance replacement discard old records and detached actions',()=>{
  const e=setup({profile:{inventory:{spirits:[creature(),creature({instanceId:'second-real',id:'seedBaby',name:'种子娃娃'})],transports:[],caps:[]}}});e.api.open('owned-real');e.draft('你吃饭了吗？');e.label('发送').click();const oldSend=e.label('发送'),oldClose=e.label('关闭精灵聊天'),oldQuestion=e.label('现在几点了？'),oldInput=e.get('.spirit-chat-input');
  e.api.open('second-real');assert.equal(e.api.instanceId,'second-real');assert.equal(e.get('.spirit-chat-portrait').src,'map/spirit/seedBaby.png');assert.equal(e.get('.spirit-chat-log').children.length,0);e.draft('今天过得怎么样？');oldSend.fire('click');oldClose.click();oldQuestion.click();oldInput.fire('keydown',{key:'Enter'});assert.equal(e.api.visible,true);assert.equal(e.get('.spirit-chat-input').value,'今天过得怎么样？');assert.equal(e.get('.spirit-chat-log').children.length,0);e.label('发送').click();assert.match(e.get('.spirit-chat-log').textContent,/种子娃娃：过的很好啊，盒子世界每天都很快乐！/);e.api.close();e.api.open('second-real');assert.equal(e.get('.spirit-chat-log').children.length,0);
});

test('current profile names are used for replies without changing profile data',()=>{
  const e=setup();e.api.open('owned-real');e.replace({...e.profile,inventory:{spirits:[creature({name:'新名字',id:'seedBaby'})],transports:[],caps:[]}},true);const before=JSON.stringify(e.profile);assert.equal(e.get('.spirit-chat-portrait').src,'map/spirit/seedBaby.png');assert.equal(e.get('.spirit-chat-portrait').alt,'新名字');assert.equal(e.get('.spirit-chat-panel').getAttribute('aria-label'),'和新名字聊天');e.draft('你好');e.label('发送').click();assert.match(e.get('.spirit-chat-log').textContent,/新名字：我还不知道/);assert.equal(JSON.stringify(e.profile),before);
});

test('bounded records support scroll controls and a keyboard trap; Escape restores entry focus',()=>{
  const e=setup(),entry=e.document.createElement('button');e.document.body.append(entry);entry.focus();e.api.open('owned-real');for(let i=0;i<25;i++){e.draft('问话'+i);e.label('发送').click();}const log=e.get('.spirit-chat-log');assert.equal(log.children.length,40);assert.match(log.children[0].textContent,/问话5/);assert.equal(e.get('.spirit-chat-scroll').disabled,false);const end=log.scrollTop;e.label('向上查看聊天记录').click();assert.equal(log.scrollTop,end-72);e.label('向下查看聊天记录').click();assert.equal(log.scrollTop,end);const range=e.get('.spirit-chat-scroll');range.value='10';range.fire('input');assert.equal(log.scrollTop,10);
  range.focus();const tab=range.fire('keydown',{key:'Tab'});assert.equal(tab.defaultPrevented,true);assert.equal(e.document.activeElement,e.label('关闭精灵聊天'));const back=e.label('关闭精灵聊天').fire('keydown',{key:'Tab',shiftKey:true});assert.equal(back.defaultPrevented,true);assert.equal(e.document.activeElement,range);const escape=e.get('.spirit-chat-input').fire('keydown',{key:'Escape'});assert.equal(escape.defaultPrevented,true);assert.equal(escape.stopped,true);assert.equal(e.api.visible,false);assert.equal(e.document.activeElement,entry);
});

test('the actual own card entry passes its real instance and keeps its card under the chat',async()=>{
  const e=setup({companions:true});e.context.BoxCompanions.openCard({account:'1000001',instanceId:'owned-real'});await settle();const entry=e.label('聊天'),card=e.get('#companionLayer'),requests=e.requests.length;assert.equal(entry.disabled,false);entry.focus();entry.click();assert.equal(e.api.instanceId,'owned-real');assert.equal(e.context.BoxCompanions.mode,'card');assert.equal(e.get('#companionLayer'),card);e.draft('你吃饭了吗？');e.label('发送').click();assert.equal(e.requests.length,requests);e.label('关闭精灵聊天').click();assert.equal(e.context.BoxCompanions.visible,true);assert.equal(e.get('#companionLayer'),card);assert.equal(e.document.activeElement,entry);
  e.context.BoxCompanions.openCard({account:'1000002',instanceId:'remote-real'});await settle();assert.equal(e.label('聊天'),undefined);entry.click();assert.equal(e.api.visible,false);assert.equal(e.context.BoxCompanions.mode,'card');assert.equal(e.requests.filter(row=>row.opts.method).length,0);assert.deepEqual(e.effects,[]);
});

function pngAlpha(file){
  const buffer=fs.readFileSync(file);assert.equal(buffer.subarray(0,8).toString('hex'),'89504e470d0a1a0a');const chunks=[];let width,height;
  for(let cursor=8;cursor<buffer.length;){const length=buffer.readUInt32BE(cursor),type=buffer.toString('ascii',cursor+4,cursor+8),data=buffer.subarray(cursor+8,cursor+8+length);if(type==='IHDR'){width=data.readUInt32BE(0);height=data.readUInt32BE(4);assert.equal(data[8],8);assert.equal(data[9],6);assert.equal(data[12],0);}if(type==='IDAT')chunks.push(data);cursor+=length+12;}
  const filtered=zlib.inflateSync(Buffer.concat(chunks)),stride=width*4;let previous=Buffer.alloc(stride),offset=0,transparent=0,opaque=0;
  const paeth=(a,b,c)=>{const p=a+b-c,pa=Math.abs(p-a),pb=Math.abs(p-b),pc=Math.abs(p-c);return pa<=pb&&pa<=pc?a:pb<=pc?b:c;};
  for(let y=0;y<height;y++){const filter=filtered[offset++],row=Buffer.alloc(stride);assert.ok(filter<=4);for(let x=0;x<stride;x++){const left=x>=4?row[x-4]:0,up=previous[x],upperLeft=x>=4?previous[x-4]:0;const predictor=[0,left,up,Math.floor((left+up)/2),paeth(left,up,upperLeft)][filter];row[x]=(filtered[offset++]+predictor)&255;}for(let x=3;x<stride;x+=4){if(row[x]===0)transparent++;if(row[x]>=240)opaque++;}previous=row;}
  assert.equal(offset,filtered.length);return {width,height,transparent,opaque};
}

test('generated shell keeps exact source bytes and transparency; the water portrait stays native',()=>{
  const raw=path.join(project,'art-source/spirit-chat/wood-chat-shell-raw-v1.png'),runtime=path.join(project,'public/legacy/UI/spirit-chat/wood-chat-shell-v1.png'),provenance=JSON.parse(fs.readFileSync(path.join(project,'public/legacy/UI/spirit-chat/provenance.json'),'utf8'));
  const sha=file=>crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');assert.equal(sha(runtime),'adb80bb85afdc96101c279e7ecfc39d862ae1faeaccee83e5547e37ebf3c2137');
  if(fs.existsSync(raw))assert.equal(sha(runtime),sha(raw));
  assert.equal(provenance.shell.sha256,sha(runtime));assert.deepEqual(pngAlpha(runtime),{width:1371,height:1148,transparent:314942,opaque:1241722});assert.equal(sha(path.join(project,'public/legacy/map/spirit/dropBaby.png')),'177e28a92a4c261f688cd0cd4802798f5d1e44594685f89860236fbcea555a00');assert.equal(provenance.browserVisualValidation,'not-performed');
});

test('第二集 13:44 精灵聊天只等三张图，剧院仍识别弹窗，取消退回名片',async()=>{
  const e=setup(),art=installPaper(e.context);
  const entry=e.document.createElement('button');e.document.body.append(entry);entry.focus();
  assert.equal(e.api.open('owned-real'),true);
  assert.ok(e.get('#spiritChatLayer'));assert.equal(e.api.instanceId,'owned-real');
  assert.equal(e.get('.spirit-chat-panel').hidden,true);
  assert.equal(art.images.length,3);assert.equal(e.get('.box-paper-loading'),null);
  for(const im of art.images)assert.ok(fs.existsSync(path.join(path.dirname(fileURLToPath(import.meta.url)),'../public/legacy',im.src)),im.src);
  art.images[0].resolve();await new Promise(setImmediate);art.paint();
  const meter=e.get('.box-paper-meter');
  assert.equal(meter.textContent,'33%');assert.equal(meter.getAttribute('aria-label'),'精灵聊天');
  const trapped=e.get('.box-paper-cancel').fire('keydown',{key:'Tab'});
  assert.ok(trapped.stopped&&trapped.defaultPrevented);
  e.label('取消加载精灵聊天').click();assert.equal(e.document.activeElement,entry);
  assert.equal(e.api.visible,false);assert.equal(art.tasks.size,0);
  e.api.open('owned-real');art.loaded();await new Promise(setImmediate);art.paint();
  assert.equal(meter.textContent,'33%');
  assert.equal(e.get('.box-paper-loading'),null);
  assert.equal(e.get('.spirit-chat-panel').hidden,false);
  assert.equal(e.document.activeElement,e.get('.spirit-chat-input'));
  assert.deepEqual(e.requests,[]);assert.deepEqual(e.effects,[]);
});
test('精灵读条遇坏图或超时可继续聊天，失去所有权或离开时不会重开',async()=>{
  for(const reason of ['broken','timeout','profile','scene']){
    const e=setup(),art=installPaper(e.context);
    e.api.open('owned-real');art.paint();
    if(reason==='broken'){art.images[0].reject(Error('图片缺失'));art.loaded();}
    if(reason==='timeout')art.timeout();
    if(reason==='profile')e.replace({...e.profile,inventory:{spirits:[]}},true);
    if(reason==='scene')e.emit('box:scenechanged',{id:'2'});
    await new Promise(setImmediate);
    assert.equal(e.get('.box-paper-shade'),null);
    assert.equal(art.tasks.size,0);assert.deepEqual(e.requests,[]);
    if(['broken','timeout'].includes(reason)){
      assert.equal(e.get('.spirit-chat-panel').hidden,false);
      assert.equal(e.document.activeElement,e.get('.spirit-chat-input'));
    }else{
      art.loaded();await new Promise(setImmediate);assert.equal(e.api.visible,false);
    }
  }
});

test('精灵聊天缓存只复用解码成功的小图，断图、未完成和超大资源可重试',async()=>{
  for(const [size,additional]of [[144,1],[2000,3]]){
    const e=setup(),art=installPaper(e.context,{naturalWidth:size,naturalHeight:size});
    e.api.open('owned-real');
    art.images[1].reject(Error('断图'));art.loaded();await new Promise(setImmediate);
    e.api.close();e.api.open('owned-real');
    assert.equal(art.images.length,3+additional);
    if(additional===1)assert.equal(art.images.at(-1).src,art.images[1].src);
    art.loaded();await new Promise(setImmediate);
    assert.equal(e.get('.box-paper-shade'),null);
    e.api.close();e.api.open('owned-real');
    if(additional===1){
      assert.equal(art.images.length,4);assert.equal(e.get('.box-paper-shade'),null);
      await new Promise(setImmediate);assert.equal(e.document.activeElement,e.get('.spirit-chat-input'));
    }
    e.api.close();assert.equal(art.tasks.size,0);
  }
});

test('聊天的同一个体进化后同步更新画像，关闭仍不写入',()=>{
  const pet=creature({id:'numbMonkey',name:'火精灵',evolution:0}),e=setup({companions:true,profile:{inventory:{spirits:[pet]}}});
  assert.equal(e.api.open(pet.instanceId),true);
  assert.match(e.get('.spirit-chat-portrait').src,/numbMonkey\.png$/);
  e.replace({...e.profile,inventory:{spirits:[{...pet,name:'酷酷猴',evolution:1}]}},true);
  const img=e.get('.spirit-chat-portrait');
  assert.match(img.src,/cool-monkey\.svg$/);assert.equal(img.alt,'酷酷猴');
  e.api.close();assert.equal(e.requests.length,0);
});
