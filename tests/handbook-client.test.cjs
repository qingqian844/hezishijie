const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const source=fs.readFileSync(path.join(__dirname,'../public/legacy/local-handbook.js'),'utf8'),settle=()=>new Promise(resolve=>setImmediate(resolve));
function setup(callback){
 const descendants=node=>node.children.flatMap(child=>[child,...descendants(child)]);
 function matches(node,s){if(s[0]==='.')return node.className.split(/\s+/).includes(s.slice(1));if(s[0]==='#')return node.id===s.slice(1);if(s==='button:not(:disabled)')return node.tagName==='button'&&!node.disabled;if(s==='[tabindex="0"]')return node.tabIndex===0;return node.tagName===s;}
 class Element{
  constructor(tag='div'){this.tagName=tag;this.children=[];this.parent=null;this.className='';this.dataset={};this.style={};this.attributes={};this.events={};this.disabled=false;this.isConnected=false;this._text='';}
  connect(value){this.isConnected=value;this.children.forEach(child=>child.connect(value));}
  append(...nodes){for(const node of nodes){node.parent=this;node.connect(this.isConnected);this.children.push(node);}}
  replaceChildren(...nodes){for(const node of this.children){node.connect(false);node.parent=null;}this.children=[];this._text='';this.append(...nodes);}
  remove(){if(this.parent)this.parent.children=this.parent.children.filter(node=>node!==this);this.parent=null;this.connect(false);}
  set textContent(value){this.replaceChildren();this._text=String(value);}get textContent(){return this._text+this.children.map(node=>node.textContent).join('');}
  setAttribute(k,v){this.attributes[k]=String(v);}getAttribute(k){return this.attributes[k]??null;}
  addEventListener(name,fn){(this.events[name]??=[]).push(fn);}focus(){document.activeElement=this;}
  querySelectorAll(selector){return descendants(this).filter(node=>selector.split(',').some(s=>matches(node,s)));}
  querySelector(selector){return this.querySelectorAll(selector)[0]||null;}
  click(){if(!this.disabled)for(const fn of this.events.click||[])fn({preventDefault(){},stopPropagation(){}});}
 }
 const body=new Element('body');body.connect(true);const opener=new Element('button'),map=new Element();map.id='mapContainer';body.append(opener,map);
 const document={body,activeElement:opener,createElement:tag=>new Element(tag),querySelector:s=>body.querySelector(s)},listeners=new Map(),calls=[];
 let stops=0;const context={document,console,addEventListener:(n,f)=>{if(!listeners.has(n))listeners.set(n,new Set());listeners.get(n).add(f);},removeEventListener:(n,f)=>listeners.get(n)?.delete(f),BoxAPI:{request(){throw Error('Handbook must not request or mutate server state');}},localStorage:{setItem(){throw Error('Handbook must not write browser authority');},getItem(){throw Error('Handbook must not infer saved task status');}}};context.window=context;
 vm.runInNewContext(source,context);const api=context.BoxHandbook,profile={account:'1000001',coins:350,revision:5,inventory:{items:[['竹蜻蜓','16002',1]]},missions:{completed:[]}},saved=JSON.stringify(profile);
 api.init({profile,stopMovement:()=>stops++,onAction:callback===null?undefined:async(id,meta)=>{calls.push({id,meta});return callback?.(id,meta);}});
 return {api,context,profile,saved,calls,opener,listeners,get stops(){return stops;},get:s=>document.querySelector(s),all:s=>body.querySelectorAll(s),button:text=>body.querySelectorAll('button').find(n=>n.textContent===text),emit(n,detail){for(const fn of listeners.get(n)||[])fn({detail});}};
}
test('six categories and 12 slots retain the five observed new-player cards without simulated completion or rewards',()=>{
 const e=setup();e.api.open();assert.equal(e.stops,1);assert.equal(e.all('.handbook-category').length,6);assert.equal(e.all('.handbook-card').length,5);assert.equal(e.all('.handbook-empty').length,7);assert.deepEqual(e.all('.handbook-card-title').map(n=>n.textContent),['换场景','看盒报','买东西','戴帽子','求帮助']);assert.equal(e.api.categories[0].name,'新蛋上路');assert.doesNotMatch(e.get('.handbook-panel').textContent,/已完成|200|竹蜻蜓/);assert.equal(JSON.stringify(e.profile),e.saved);assert.equal(e.calls.length,0);
 e.api.select('map');assert.equal(e.calls.length,0);assert.equal(JSON.stringify(e.profile),e.saved);assert.match(e.get('.handbook-detail').textContent,/打开地图/);
});
test('non-empty cards remain usable while planting uses its observed full-page promo',()=>{
 const e=setup();e.api.open();for(const category of e.api.categories){assert.equal(e.api.choose(category.id),true);if(category.id==='planting'){assert.equal(e.all('.handbook-card').length+e.all('.handbook-empty').length,0);assert.match(e.get('.handbook-farm-promo').textContent,/玩转地点：/);assert.ok(e.button('马上去'));}else{assert.equal(e.all('.handbook-card').length+e.all('.handbook-empty').length,12);for(const card of category.cards){assert.equal(e.api.select(card.id),true);assert.match(e.get('.handbook-detail').textContent,new RegExp(card.title));}}}
 assert.equal(e.api.choose('invented'),false);assert.equal(e.api.select('invented'),false);assert.equal(e.calls.length,0);assert.equal(JSON.stringify(e.profile),e.saved);
});
test('a navigation callback receives the whitelisted action and closes only after acknowledgement',async()=>{
 let resolve;const e=setup(()=>new Promise(r=>resolve=r));e.api.open();e.api.select('map');e.button('去玩').click();e.button('正在打开…').click();assert.equal(e.api.busy,true);assert.equal(e.calls.length,1);assert.equal(e.calls[0].id,'map');assert.equal(e.calls[0].meta.category,'newcomer');assert.equal(e.calls[0].meta.card,'换场景');assert.equal(e.api.visible,true);assert.equal(await e.api.handleAction('forgedReward'),false);resolve(true);await settle();assert.equal(e.api.visible,false);assert.equal(e.context.document.activeElement,e.opener);assert.equal(JSON.stringify(e.profile),e.saved);
});
test('unavailable and rejected routes stay reviewable and errors are text, with no false completion',async()=>{
 const e=setup(()=>false);e.api.open();e.api.select('shop');assert.equal(await e.api.handleAction('shop'),false);assert.equal(e.api.visible,true);assert.equal(e.api.busy,false);assert.match(e.get('.handbook-status').textContent,/暂时不可用/);
 e.api.init({onAction:()=>{throw Error('<img src=x onerror=alert(1)>');}});assert.equal(await e.api.handleAction('shop'),false);assert.equal(e.get('.handbook-status').textContent,'<img src=x onerror=alert(1)>');assert.equal(e.get('.handbook-status').children.length,0);assert.equal(JSON.stringify(e.profile),e.saved);
 const missing=setup(null);missing.api.open();assert.equal(await missing.api.handleAction('news'),false);assert.match(missing.get('.handbook-status').textContent,/暂时不可用/);
});
test('closing, reopening and changing accounts invalidates old callback UI continuations',async()=>{
 let reject,resolve;const e=setup(()=>new Promise((r,j)=>{resolve=r;reject=j;}));e.api.open();e.api.select('map');const old=e.api.handleAction('map');e.api.close();e.api.open('planting');reject(Error('old failure'));await old;assert.equal(e.api.visible,true);assert.equal(e.api.category,'planting');assert.equal(e.get('.handbook-status').textContent,'');
 e.api.select('farm');const newer=e.api.handleAction('farm');e.emit('box:profile',{account:'1000002',coins:90});assert.equal(e.api.visible,false);resolve(true);await newer;assert.equal(e.api.visible,false);assert.equal(JSON.stringify(e.profile),e.saved);
});
test('root closeAll inside a successful route does not reopen the handbook or retain busy state',async()=>{
 const e=setup(()=>{e.api.close();return true;});e.api.open();assert.equal(await e.api.handleAction('news'),true);assert.equal(e.api.visible,false);assert.equal(e.api.busy,false);
});
test('help is a real local help page; no fake remote support or navigation side effect',async()=>{
 const e=setup(null);e.api.open();assert.equal(await e.api.handleAction('help'),true);assert.match(e.get('.handbook-help').textContent,/点击场景里的地面/);assert.match(e.get('.handbook-help').textContent,/同一场景/);assert.equal(e.calls.length,0);e.button('返回目录').click();assert.equal(e.get('.handbook-help'),null);assert.equal(e.api.visible,true);
});
test('keyboard event isolation, layered Escape, focus restoration and lifecycle listeners are repeatable',()=>{
 const e=setup();e.api.init();e.api.init();assert.equal(e.listeners.get('box:scenechanged').size,1);e.api.open();let stopped=0,prevented=0;const key=key=>e.get('.handbook-layer').onkeydown({key,stopPropagation(){stopped++;},preventDefault(){prevented++;}});key('ArrowLeft');assert.equal(stopped,1);key('Tab');assert.equal(e.context.document.activeElement,e.get('.handbook-close'));e.api.select('map');key('Escape');assert.equal(e.api.visible,true);assert.equal(e.get('.handbook-detail'),null);key('Escape');assert.equal(e.api.visible,false);assert.equal(e.context.document.activeElement,e.opener);
 e.api.open();e.emit('box:scenechanged',{id:'coffee'});assert.equal(e.api.visible,false);e.api.open();e.emit('pagehide');assert.equal(e.api.visible,false);e.api.destroy();assert.equal(e.listeners.get('box:scenechanged').size,0);e.api.init();assert.equal(e.listeners.get('box:scenechanged').size,1);assert.ok(prevented>=3);
});
test('every declared local image exists; four native states are exposed without treating HitTest as a visible state',()=>{
 const e=setup();const paths=[e.api.assets.board,e.api.assets.farmPromo,e.api.assets.lessonGuide,e.api.assets.lessonBag,e.api.assets.lessonHat,e.api.assets.lessonAvatar,...Object.values(e.api.assets.entry),...Object.values(e.api.assets.noticeEntry),...e.api.assets.icons,...e.api.categories.map(c=>c.icon)];for(const url of paths){assert.match(url,/^\/legacy\//);assert.ok(fs.existsSync(path.join(__dirname,'../public',url)),url);}
 assert.match(e.api.assets.entry.hitTest,/4_hittest\.png$/);assert.equal(Object.keys(e.api.assets.entry).length,4);
});
test('the four observed lessons are entered by a separate button and never replace the five-card directory',()=>{
 const e=setup();e.api.open();for(const id of ['news','shop','inventory','help']){assert.equal(e.api.select(id),true);e.button('开始引导').click();assert.equal(e.api.lesson.id,id);assert.equal(e.api.lesson.step,'intro');assert.match(e.get('.handbook-lesson-mode').textContent,/不改变/);e.button('下一步').click();assert.equal(e.api.lesson.step,'scene');e.get('.handbook-lesson-target').click();assert.notEqual(e.api.lesson.step,'scene');assert.equal(e.api.exitLesson(),true);assert.equal(e.api.lesson,null);}assert.equal(e.api.startLesson('forgedReward'),false);assert.equal(e.api.startLesson('map'),true);assert.equal(e.api.lesson.step,'intro');assert.equal(e.api.exitLesson(),true);assert.equal(e.all('.handbook-card').length,5);assert.equal(e.calls.length,0);assert.equal(JSON.stringify(e.profile),e.saved);
});
test('newspaper practice actually opens its example and visits the feature without navigating or awarding',()=>{
 const e=setup();e.api.startLesson('news');assert.equal(e.api.lessonAction('visit'),false);e.button('下一步').click();e.get('.handbook-lesson-target').click();assert.match(e.get('.handbook-demo-news').textContent,/巴拉布城西/);e.button('马上去').click();assert.equal(e.api.lesson.step,'complete');assert.equal(e.calls.length,0);assert.match(e.get('.handbook-lesson-complete').textContent,/练习/);e.button('返回手册').click();assert.match(e.get('.handbook-practiced').textContent,/已演练/);assert.doesNotMatch(e.get('.handbook-panel').textContent,/已完成|奖励：/);assert.equal(JSON.stringify(e.profile),e.saved);
});
test('shop confirmation, cancel and purchase affect only the lesson 100-to-80 example and one waterball',()=>{
 const e=setup();e.api.startLesson('shop');e.api.lessonAction('next');e.api.lessonAction('target');assert.equal(e.api.lessonAction('buy'),false);e.get('.handbook-demo-buy').click();assert.equal(e.api.lesson.step,'confirm');assert.match(e.get('.handbook-demo-confirm').textContent,/价格：20/);e.get('.handbook-demo-cancel').click();assert.equal(e.api.lesson.coins,100);assert.equal(e.api.lesson.waterballs,0);assert.equal(e.api.lesson.step,'shop');e.get('.handbook-demo-buy').click();e.get('.handbook-demo-buy-confirm').click();assert.equal(e.api.lesson.step,'complete');assert.equal(e.api.lesson.coins,80);assert.equal(e.api.lesson.waterballs,1);assert.equal(e.api.lessonAction('buy'),false);assert.equal(e.calls.length,0);assert.equal(JSON.stringify(e.profile),e.saved);e.api.exitLesson();e.api.startLesson('shop');assert.equal(e.api.lesson.coins,100);assert.equal(e.api.lesson.waterballs,0);
});
test('hat lesson has exactly twelve slots and changes only its native yellow demonstration avatar',()=>{
 const e=setup();e.api.startLesson('inventory');e.api.lessonAction('next');e.api.lessonAction('target');assert.equal(e.get('.handbook-demo-bag-slots').children.length,12);assert.equal(e.get('.handbook-demo-worn'),null);e.get('.handbook-demo-hat').click();assert.equal(e.api.lesson.equipped,true);assert.equal(e.api.lesson.step,'complete');assert.ok(e.get('.handbook-demo-worn'));assert.equal(e.api.lessonAction('wear'),false);assert.equal(e.calls.length,0);assert.equal(JSON.stringify(e.profile),e.saved);
});
test('help lesson searches actual local answers and requires reading one before completion',()=>{
 const e=setup();e.api.startLesson('help');e.api.lessonAction('next');e.api.lessonAction('target');assert.equal(e.api.lessonAction('understood'),false);let input=e.get('.handbook-demo-search-input');input.value='unmatched query';e.button('查找').click();assert.match(e.get('.handbook-demo-help-topics').textContent,/没有找到/);assert.equal(e.all('.handbook-demo-topic').length,0);input=e.get('.handbook-demo-search-input');input.value='帽子';e.button('查找').click();assert.ok(e.all('.handbook-demo-topic').length>=1);e.get('.handbook-demo-topic').click();assert.match(e.get('.handbook-demo-help-answer').textContent,/已经拥有/);e.button('我明白了').click();assert.equal(e.api.lesson.step,'complete');assert.equal(e.calls.length,0);e.button('查看操作帮助').click();assert.equal(e.api.lesson,null);assert.ok(e.get('.handbook-help'));assert.equal(e.calls.length,0);assert.equal(JSON.stringify(e.profile),e.saved);
});
test('farm poster is full-page and immediately routes through the existing real farm callback',async()=>{
 const e=setup();e.api.open('planting');assert.equal(e.get('.handbook-grid'),null);assert.match(e.get('.handbook-farm-description').textContent,/种出各种奇特作物，享受种植的快乐，还为盒子世界的建设提供各种材料！/);e.button('马上去').click();await settle();assert.equal(e.calls.length,1);assert.equal(e.calls[0].id,'farm');assert.equal(e.calls[0].meta.category,'planting');assert.equal(e.api.visible,false);assert.equal(JSON.stringify(e.profile),e.saved);
});
test('lesson exits, scene changes and account changes cannot leave practice state or medals on another account',()=>{
 const e=setup();e.api.startLesson('shop');e.api.lessonAction('next');e.api.lessonAction('target');e.get('.handbook-layer').onkeydown({key:'Escape',stopPropagation(){},preventDefault(){}});assert.equal(e.api.lesson,null);assert.ok(e.get('.handbook-detail'));e.api.startLesson('news');e.api.lessonAction('next');e.api.lessonAction('target');e.api.lessonAction('visit');e.emit('box:profile',{account:'1000002',coins:4});assert.equal(e.api.visible,false);assert.equal(e.api.lesson,null);e.api.open();assert.equal(e.get('.handbook-practiced'),null);e.api.startLesson('inventory');e.emit('box:scenechanged',{id:'coffee'});assert.equal(e.api.lesson,null);assert.equal(e.api.visible,false);e.api.startLesson('help');e.emit('pagehide');assert.equal(e.api.visible,false);
});

test('map prompt, route, gift and completion stamp require a confirmed profile; replay stays local',async()=>{
 const e=setup(),writes=[],completed={...e.profile,coins:550,handbookMapCompleted:true};
 e.context.BoxAPI={async request(url,options){
   assert.equal(url,'/api/handbook/map');
   writes.push(options.body);
   return options.body.action==='start'?{ticket:'only-this-lesson'}:{profile:completed,completed:true,prize:{coins:200}};
 },adopt:p=>p};
 assert.equal(e.api.promptMap(),true);e.get('.hb-intro-open').click();e.get('.hb-intro-open').click();
 e.button('下一步').click();e.get('.lesson-target-map').click();await settle();
 assert.equal(e.api.lesson.step,'world');
 assert.equal(e.api.lessonAction('travel','4'),false);assert.equal(writes.length,1);
 e.get('.hb-town').click();await settle();
 assert.equal(e.api.lesson.step,'arrived');assert.equal(writes[1].target,'3');
 assert.equal(writes[0].ticket,undefined);assert.equal(writes[1].ticket,'only-this-lesson');
 e.button('查看奖励').click();assert.match(e.get('.hb-prizes').textContent,/200盒币.*10竹蜻蜓/);
 e.button('继续').click();assert.match(e.get('.hb-gift').textContent,/新手专属盒帽/);
 e.button('收下盒帽').click();assert.equal(e.get('.hb-completed').textContent,'已完成');
 assert.deepEqual(e.calls,[]);
 e.api.startLesson('map');e.api.lessonAction('next');e.api.lessonAction('target');e.api.lessonAction('travel','3');
 e.button('返回手册').click();assert.equal(e.api.lesson,null);assert.equal(writes.length,2);
 e.api.close();assert.equal(e.api.promptMap(),false);
});
test('a failed journey is retryable, stale receipts cannot change another account or show it the prize',async()=>{
 const e=setup();let resolve,n=0;
 e.context.BoxAPI={async request(){if(++n===1)return {ticket:'t'};if(n===2)throw Error('连接中断');return new Promise(r=>resolve=r);},adopt(){assert.fail('stale adoption');}};
 e.api.startLesson('map');e.api.lessonAction('next');await e.api.lessonAction('target');
 await e.api.lessonAction('travel','3');assert.match(e.get('.handbook-status').textContent,/连接中断/);
 assert.equal(e.api.lesson.step,'world');
 const pending=e.api.lessonAction('travel','3');assert.equal(e.api.busy,true);
 assert.equal(e.api.lessonAction('travel','3'),false);
 e.emit('box:profile',{account:'1000005'});resolve({profile:e.profile,completed:true,prize:{}});
 assert.equal(await pending,false);assert.equal(e.api.visible,false);assert.equal(n,3);
});

test('a confirmed practice goes straight back to the stamped directory and all five stamps survive a new session',async()=>{
 const e=setup(),calls=[];let saved={...e.profile,server:1,scene:'1',handbookMapCompleted:true,handbookPracticed:['shop','inventory','help']};
 e.api.onProfile(saved);
 e.context.BoxAPI={async request(url,options){
  assert.equal(url,'/api/handbook/practice');assert.equal(options.method,'POST');assert.equal(options.adoptProfile,false);
  calls.push({...options.body});saved={...saved,handbookPracticed:[...saved.handbookPracticed,'news'],revision:saved.revision+1};
  return {lesson:'news',profile:saved,completed:true};
 },adopt:value=>value};
 e.api.startLesson('news');e.api.lessonAction('next');e.api.lessonAction('target');e.api.lessonAction('visit');assert.equal(e.api.busy,true);
 assert.equal(e.api.lessonAction('visit'),false);await new Promise(r=>setImmediate(r));
 assert.deepEqual(calls,[{lesson:'news'}]);assert.match(e.get('.handbook-lesson-complete').textContent,/已盖好/);
 e.button('返回手册').click();assert.equal(e.get('.handbook-detail'),null);assert.equal(e.all('.hb-completed').length,5);
 const again=setup();again.api.onProfile(saved);again.api.open();assert.equal(again.all('.hb-completed').length,5);
 again.api.choose('dressing');assert.equal(again.all('.hb-completed').length,0);assert.equal(JSON.stringify(e.profile),e.saved);
 e.api.startLesson('news');e.api.lessonAction('next');e.api.lessonAction('target');e.api.lessonAction('visit');assert.equal(calls.length,1);
});
test('a lost practice reply offers retry but a late confirmation cannot stamp a different account',async()=>{
 const e=setup();let resolve,count=0;
 e.context.BoxAPI={async request(){if(!count++)throw Error('断线');return new Promise(r=>resolve=r);},adopt(){assert.fail('adopted stale stamp');}};
 e.api.startLesson('inventory');for(const action of ['next','target','wear'])e.api.lessonAction(action);
 await new Promise(r=>setImmediate(r));assert.match(e.get('.handbook-lesson-complete').textContent,/断线/);assert.equal(e.get('.hb-completed'),null);
 e.button('重新盖章').click();assert.equal(e.api.busy,true);e.emit('box:profile',{...e.profile,account:'1000009'});e.api.open();
 resolve({lesson:'inventory',profile:{...e.profile,handbookPracticed:['inventory']},completed:true});await new Promise(r=>setImmediate(r));
 assert.equal(e.all('.hb-completed').length,0);assert.equal(e.get('.handbook-practiced'),null);
});
