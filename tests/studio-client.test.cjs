const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const read=name=>fs.readFileSync(path.join(__dirname,'../public/legacy/canvas/paint/'+name),'utf8');
const tick=()=>new Promise(done=>setImmediate(done));
function open(hash='',channel='paint'){
  const ids={},events={},requests=[],replies=[],commands=[],adopted=[],downloads=[];
  let ink=false;
  const ctx={beginPath(){},moveTo(){},fill(){ink=true;},stroke(){ink=true;},fillRect(){ink=false;},
    lineTo:(x,y)=>commands.push(['line',x,y]),arc:(x,y)=>commands.push(['dot',x,y]),getImageData:()=>({data:[ink?0:255]})};
  class Node {
    constructor(){this.classList={toggle(){}};this.listeners={};this.attrs={};this.style={};this.children=[];}
    addEventListener(type,fn){this.listeners[type]=fn;}
    append(...kids){this.children.push(...kids);}
    replaceChildren(...kids){this.children=kids;}
    focus(){}
    setAttribute(k,v){this.attrs[k]=v;}
    click(){if(!this.disabled)this.onclick?.();if(this.download)downloads.push(this.download);}
    getBoundingClientRect(){return {left:55,top:80,width:360,height:270};}
    getContext(){return ctx;}
    setPointerCapture(id){this.captured=id;}
    hasPointerCapture(id){return this.captured===id;}
    releasePointerCapture(){this.captured=null;}
    toDataURL(){return 'data:image/png;base64,AA';}
    remove(){}
  }
  for(const m of read((channel==='paint'?'index':channel)+'.html').matchAll(/id="([^"]+)"/g))ids[m[1]]=new Node();
  if(channel==='paint'){ids.color.value='#382910';ids.thickness.value='5';}
  if(channel==='story')ids.heading.value=ids.manuscript.value='';
  const owner={account:'7300441',scene:channel==='paint'?'paintingRoom':'book',server:1};
  const host={BoxAPI:{getProfile:()=>owner,adopt:p=>adopted.push(p)},BoxScenes:{current:owner.scene}};
  const root={parent:host,BoxAPI:{request:(url,opts)=>new Promise((resolve,reject)=>{requests.push({url,...opts});replies.push({resolve,reject});})},
    addEventListener:(type,fn)=>events[type]=fn,removeEventListener:type=>delete events[type]};
  const document={body:new Node(),getElementById:id=>ids[id],createElement:()=>new Node(),querySelectorAll:()=>[]};
  vm.runInNewContext(channel==='reader'?read('reader.js'):read('studio.js')+'\n'+(channel==='paint'?read('exhibit.js')+'\n'+read('thanks.js')+'\n'+read('art-kit.js')+'\n'+read('strokes.js')+'\n'+read('doodle.js'):read('story.js')),{window:root,document,AbortController,location:{hash},crypto:require('node:crypto').webcrypto});
  const point=(type,x,y,options={})=>ids.cavs.listeners[type]({type,clientX:x,clientY:y,pointerId:1,button:0,preventDefault(){},...options});
  const reply=async data=>{replies.shift().resolve({...owner,channel,...data});await tick();};
  return {ids,events,requests,point,reply,commands,adopted,host,owner,downloads,fail:async()=>{replies.shift().reject(Error('已断开'));await tick();}};
}
test('涂鸦板在半尺寸视口使用本地坐标；兼容触摸单点、收笔、撤销重做、擦除与本机保存',()=>{
  const {ids,point,commands,requests,downloads}=open();
  point('pointerdown',235,215);point('pointermove',75,90,{pointerId:2});point('pointerup',235,215);
  assert.deepEqual(commands,[['dot',360,270]]);
  ids.undo.click();assert.ok(ids.undo.disabled);ids.redo.click();assert.ok(ids.redo.disabled);
  ids.eraser.click();point('pointerdown',55,80);point('pointermove',-8,690);point('pointerup',605,280);
  assert.deepEqual(commands.slice(-3),[['dot',0,0],['line',0,539],['line',719,400]]);
  ids.download.click();assert.deepEqual(downloads,['我的涂鸦.png']);
  ids.submit.click();ids.no.click();
  ids.clear.click();ids.no.click();assert.equal(ids.undo.disabled,false);
  ids.submit.click();ids.yes.click();
  assert.equal(requests.length,1);
  assert.deepEqual(JSON.parse(JSON.stringify(requests[0].body.content)),[['#382910',5,360,270],['#ffffff',14,0,0,0,539,719,400]]);
});
test('未确认不传笔迹，断线后保留画稿并重用请求编号；切换展厅不丢画',async()=>{
  const {ids,point,requests,fail,reply,owner,adopted}=open();
  point('pointerdown',200,121);point('pointercancel',201,123);
  ids.submit.click();assert.equal(requests.length,0);ids.yes.click();
  assert.equal(requests[0].url,'/api/paint/action');
  await fail();assert.match(ids.notice.textContent,/断开/);
  ids.submit.click();ids.yes.click();assert.equal(requests[0].body.requestId,requests[1].body.requestId);
  const work={id:'work-id',mine:true,state:'pending',title:'我的作品',content:requests[1].body.content};
  await reply({work,advanced:true,profile:{...owner,revision:8}});
  assert.equal(adopted[0].revision,8);assert.match(ids.caption.textContent,/仅自己/);
  ids.back.click();assert.equal(ids.undo.disabled,false);
  ids.own.click();assert.equal(requests.at(-1).body.mine,true);
  await reply({works:[work],page:1,pages:1,mine:true});
  ids.grid.children[0].click();assert.equal(requests.at(-1).body.id,work.id);
  await reply({work});
  ids.withdraw.click();ids.no.click();assert.equal(requests.length,4);
  ids.withdraw.click();ids.yes.click();assert.equal(requests.at(-1).body.action,'withdraw');
  await reply({withdrawn:true});assert.equal(ids.paper.hidden,false);assert.equal(ids.undo.disabled,false);
});
test('展示墙只渲染文字，点击才记阅读，跨场景迟到回复不能覆盖玩家',async()=>{
  const {ids,requests,reply,owner,host,events,adopted}=open('#gallery');
  assert.equal(requests[0].url,'/api/paint');
  const work={id:'abc',title:'<b>作品</b>',mine:false,state:'approved',content:[['#000011',3,110,90]]};
  await reply({works:[work],page:1,pages:1,mine:false});
  assert.equal(ids.grid.children[0].children[1].textContent,work.title);assert.equal(requests.length,1);
  ids.grid.children[0].click();assert.equal(requests[1].body.action,'view');
  host.BoxScenes.current='book';
  await reply({work,profile:{...owner,revision:8}});assert.equal(adopted.length,0);
  assert.equal(ids.detail.hidden,true);events.pagehide();assert.ok(requests[1].signal.aborted);
});
test('画室动作与真实背景对齐，独立打开画板和展示墙',()=>{
  const js=read('../../local-game.js'),scenes=read('../../local-scenes.js'),css=read('../../css/scene.css');
  const context={window:{addEventListener(){}}};vm.runInNewContext(scenes,context);
  const room=context.window.BoxScenes.scenes.paintingRoom;
  assert.deepEqual(Array.from(room.ops.filter(x=>x.op==='sign'&&x.id.startsWith('doodle')),x=>x.id).sort(),['doodle','doodleShow']);
  assert.match(js,/drawingDesk\(id==='doodleShow'\?'gallery'/);
  for(const [id,x,y] of [['doodle',520,259],['doodleShow',248,106],['paintingRoomO',94,167]]){
    const box=css.match(new RegExp('#'+id+'\\{([^}]+)'))[1];assert.match(box,/position:absolute/);
    const val=k=>Number(box.match(new RegExp(k+':(\\d+)px'))[1]);
    assert.ok(val('left')<=x&&x<=val('left')+val('width')&&val('top')<=y&&y<=val('top')+val('height'));
  }
});

test('泡泡机展示与投稿共用审阅流程；空白拒绝，取消和返回保留草稿',async()=>{
  const {ids,requests,reply}=open('#gallery','story');
  assert.equal(requests[0].url,'/api/story');
  const work={id:'story-small',state:'lesson',mine:false,title:'书屋示范',content:{title:'纸飞机',text:'风吹呀吹，吹走了我的小飞机。'}};
  await reply({works:[work],page:1,pages:1,mine:false});
  assert.equal(ids.grid.children[0].attrs['aria-label'],'读《纸飞机》 · 书屋示范');
  ids.grid.children[0].click();
  await reply({work});assert.equal(ids.display.children[1].textContent,work.content.text);
  ids.back.click();ids.submit.click();assert.equal(requests.length,2);assert.match(ids.notice.textContent,/名字/);
  ids.heading.value='我的画室';ids.manuscript.value='新画的画正晾在我的书桌上。';ids.manuscript.oninput();
  ids.submit.click();ids.no.click();assert.equal(requests.length,2);
  ids.submit.click();ids.yes.click();assert.equal(requests[2].body.content.title,'我的画室');
  await reply({work:{...work,content:requests[2].body.content,mine:true,state:'pending'}});
  assert.equal(ids.display.children[0].textContent,'我的画室');ids.back.click();
  assert.equal(ids.heading.value,'我的画室');
});
test('MOOK：目录和文章分开请求，支持翻篇、退回与过期响应隔离',async()=>{
  const {ids,requests,reply,events,host,adopted,owner}=open('','reader');
  const entry={id:'dada',title:'坐船',art:'dada',source:'第三集'};
  const info={publication:'mook',entries:[entry,{...entry,id:'farm'}],dates:['20101015']};
  assert.equal(requests[0].url,'/api/reader/mook');await reply(info);
  assert.equal(ids.dates.children[0].textContent,'2010.10.15');
  ids.entries.children[0].click();assert.equal(requests[1].body.id,'dada');assert.equal(requests[1].url,'/api/reader/read');
  await reply({...info,article:{...entry,body:'一起去坐船！',note:'小心海怪'}});
  assert.equal(ids.body.textContent,'一起去坐船！');assert.equal(ids.prev.disabled,true);
  events.keydown({key:'ArrowRight'});assert.equal(requests[2].body.id,'farm');
  await reply({...info,article:{...entry,id:'farm'}});assert.equal(ids.next.disabled,true);
  events.keydown({key:'Escape'});assert.equal(ids.index.hidden,false);
  ids.entries.children[0].click();host.BoxScenes.current='paintingRoom';
  await reply({...info,article:entry,profile:owner});assert.equal(adopted.length,0);assert.equal(ids.index.hidden,false);
});

test('议事厅直达指定文章；任意片段、DIY 目录不能自动报阅读',async()=>{
  const info={publication:'hall',entries:[{id:'rules',art:'townHall'},{id:'protection',art:'townHall2'}]};
  for(const [i,id] of ['rules','protection','other'].entries()){
    const e=open('#hall/'+id,'reader');e.host.BoxScenes.current=e.owner.scene='townHall';
    assert.equal(e.requests[0].url,'/api/reader/hall');await e.reply(info);
    if(i===2){assert.equal(e.requests.length,1);continue;}
    assert.equal(e.requests[1].body.id,id);assert.equal(e.requests[1].body.publication,'hall');
    await e.reply({...info,article:{...info.entries[i],body:'请勿泄露密码'}});assert.equal(e.ids.body.textContent,'请勿泄露密码');
  }
  const e=open('#diy/10311','reader');e.host.BoxScenes.current=e.owner.scene='factory';
  await e.reply({publication:'diy',entries:[{id:'10311',cap:'10311'}]});
  assert.equal(e.requests.length,1);assert.match(e.ids.entries.children[0].children[0].src,/craft-cap-10311/);
  e.ids.entries.children[0].click();assert.equal(e.requests[1].body.publication,'diy');
});

test('快餐结束不预告未到账货币；失败、空局、重复结算和真实到账分别显示',async()=>{
  const source=fs.readFileSync(require('node:path').join(__dirname,'../public/legacy/canvas/supperzzle/js/jwe.js'),'utf8');
  for(const [score,success] of [[0,false],[5,false],[25,true]]){
    let calls=0;
    const status={},retry={};
    const c={document:{getElementById:id=>id==='scoreStatus'?status:retry},$:()=>({text:()=>String(score)}),
      heziCoin:{async claimScore(s,opts){calls++;assert.equal(s,score);assert.equal(opts.renew,false);if(!success)throw Error('未保存');return {reward:{coins:19},taskAdvanced:true};},msg:e=>e.message}};
    vm.runInNewContext(source.slice(source.indexOf('var finalReport')),c);
    const a=c.GameDataStatisic(),b=c.GameDataStatisic();assert.equal(a,b);
    if(score){assert.equal(retry.disabled,true);assert.doesNotMatch(status.textContent,/已获得/);}
    await a;assert.equal(calls,score?1:0);
    assert.match(status.textContent,!score?/还没有消除食物/:success?/19 盒币。公民任务已更新/:/未保存/);
    assert.ok(!retry.disabled);
  }
});

function topic(){
  const document={hidden:false},ids={},events={},requests=[],responses=[],adopted=[];
  class Element{
    constructor(tag='div'){this.tag=tag;this.children=[];this.value='';}
    append(...items){this.children.push(...items);}
    contains(el){return this===el||this.children.some(child=>child.contains(el));}
    querySelectorAll(tag){return this.children.flatMap(c=>[...(c.tag===tag?[c]:[]),...c.querySelectorAll(tag)]);}
    replaceChildren(...items){this.children=items;}
    focus(){document.activeElement=this;}
    click(){if(!this.disabled)this.onclick?.();}
  }
  const file=name=>fs.readFileSync(path.join(__dirname,'../public/legacy/canvas/topic',name),'utf8');
  for(const match of file('index.html').matchAll(/id="([^"]+)"/g))ids[match[1]]=new Element();
  document.getElementById=id=>ids[id];document.createElement=tag=>new Element(tag);
  const p={account:'7530001',scene:'coffee2',server:1},host={BoxAPI:{getProfile:()=>p,adopt:x=>adopted.push(x)},BoxScenes:{current:p.scene},
    addEventListener:(type,fn)=>events[type]=fn,removeEventListener(){}};
  const root={parent:host,BoxAPI:{request:(url,opts)=>new Promise((resolve,reject)=>{requests.push({url,...opts});responses.push({resolve,reject});})},
    addEventListener:(type,fn)=>events[type]=fn};
  vm.runInNewContext(file('topic.js'),{window:root,document,crypto:require('node:crypto').webcrypto,AbortController,
    setInterval:fn=>{events.refresh=fn;return 1;},clearInterval(){}});
  const reply=async body=>{responses.shift().resolve({...p,...body});await tick();};
  const board=(rows=[],day=36)=>reply({day,question:'今天的回忆',page:1,pages:1,total:rows.length,posts:rows});
  const input=text=>{ids.message.value=text;ids.message.oninput();};
  const submit=()=>ids.form.onsubmit({preventDefault(){}});
  return {host,p,events,ids,adopted,requests,reply,board,input,submit,fail:async()=>{responses.shift().reject(Error('网络中断'));await tick();}};
}
test('话题泡泡：可发布和确认撤回，输出仅为文本；请求失败保留草稿和同一个请求编号',async()=>{
 const e=topic();assert.equal(e.requests[0].url,'/api/topic');await e.board();
 e.input('🫧'.repeat(81));e.submit();assert.equal(e.requests.length,1);
 e.input('我爱书屋');e.submit();e.submit();e.events.refresh();assert.equal(e.requests.length,2);
 const body=e.requests[1].body;assert.equal(body.action,'post');assert.equal(body.day,36);
 await e.fail();assert.equal(e.ids.message.value,'我爱书屋');
 e.submit();assert.equal(e.requests[2].body.requestId,body.requestId);
 await e.reply({advanced:true,profile:e.p});assert.equal(e.adopted.length,1);assert.equal(e.ids.message.value,'');
 await e.board([{id:'one',mine:true,text:'<em>原文</em>',name:'盒子',scene:'coffee2',createdAt:55}]);
 assert.match(e.ids.notice.textContent,/任务有新进度/);assert.equal(e.ids.wall.querySelectorAll('p')[0].textContent,'<em>原文</em>');
 const button=e.ids.wall.querySelectorAll('button')[0];button.click();e.events.refresh();assert.equal(button.textContent,'确认撤回');
 button.click();assert.equal(e.requests.at(-1).body.id,'one');assert.equal(e.requests.at(-1).body.action,'withdraw');
 await e.reply({withdrawn:true});await e.board();button.click();assert.equal(e.requests.length,6);
});
test('跨日不发布昨天的回答；旧轮询与离开场景后到达的回执不重画、不采用角色',async()=>{
 const e=topic();await e.board();e.input('喜欢苹果车');e.events.refresh();await e.board([],37);e.submit();
 assert.equal(e.requests.length,2);assert.equal(e.ids.submit.disabled,true);
 e.input('最喜欢苹果车');e.events.refresh();e.submit();
 await e.board([],36);assert.equal(e.requests[3].body.day,37);
 e.events['box:scenechanged']();await e.reply({advanced:true,profile:e.p});
 assert.equal(e.adopted.length,0);assert.equal(e.requests.length,4);assert.equal(e.ids.submit.disabled,true);
});

test('报纸预选经典梦话，可改投国庆且不丢正文；阅读专题翻页、读后返回与我的作品各自正确',async()=>{
  const {ids,requests,reply}=open('#dream','story');
  const find=(box,text)=>box.children.find(x=>x.textContent===text);
  assert.equal(find(ids.pickTopic,'经典梦话').attrs['aria-pressed'],'true');
  assert.match(ids.inspiration.textContent,/第 46 期/);
  ids.heading.value='我的假期';ids.manuscript.value='车站前的那一排椅子坐满了等车的人。';
  ids.submit.click();assert.match(ids.checkNote.textContent,/经典梦话/);ids.no.click();
  find(ids.pickTopic,'国庆专题').click();ids.submit.click();ids.yes.click();
  assert.equal(requests.length,1);assert.equal(requests[0].body.content.topic,'holiday');
  const work={id:'my-story',state:'pending',mine:true,title:'我',content:requests[0].body.content};
  await reply({work});
  assert.match(ids.display.children[0].textContent,/国庆专题/);
  ids.all.click();await reply({works:[],mine:false,page:1,pages:1});
  find(ids.topics,'国庆专题').click();
  const respond=page=>reply({topic:'holiday',works:[{...work,state:'approved'}],page,pages:2,mine:false});
  assert.equal(requests.at(-1).body.topic,'holiday');await respond(1);
  ids.next.click();assert.equal(requests.at(-1).body.page,2);assert.equal(requests.at(-1).body.topic,'holiday');
  await respond(2);assert.match(ids.grid.children[0].attrs['aria-label'],/国庆专题/);
  ids.grid.children[0].click();await reply({work});
  ids.return.click();assert.equal(requests.at(-1).body.page,2);assert.equal(requests.at(-1).body.topic,'holiday');await respond(2);
  ids.own.click();assert.equal(requests.at(-1).body.mine,true);assert.equal(requests.at(-1).body.topic,undefined);
  await reply({works:[work],mine:true,page:1,pages:1});
  ids.back.click();assert.equal(ids.heading.value,'我的假期');
  assert.equal(find(ids.pickTopic,'国庆专题').attrs['aria-pressed'],'true');
  assert.equal(open('#constructor','story').ids.pickTopic.children[0].attrs['aria-pressed'],'true');
});

function chooseKit(e,tag,key){
 const {ids}=e;ids[tag].click();
 const choice=ids.palette.children.find(b=>b.id==='choice-'+tag+'-'+key);
 assert.ok(choice);choice.click();assert.equal(ids.kit.hidden,true);
}
test('六种素材、三种边框和七套填色稿展开为落点，并能原样通过展厅及管理员的笔迹校验',async()=>{
 const {checkDrawing}=await import('../server/studio-sketches.mjs');
 const art={};vm.runInNewContext(read('art-kit.js'),{window:art});
 const {sheets,template,stamps,frames,stamp,frame,hit}=art.BoxArtKit;
 assert.equal(Object.keys(stamps).length,6);assert.equal(Object.keys(sheets).length,7);assert.equal(Object.keys(frames).length,3);
 for(const [key,sheet] of Object.entries(sheets)){
   const color={};
   for(const [i,part] of sheet.parts.entries())if(part.xy&&!part.color)color[i]='#abcdef';
   const body=template(key,color);assert.ok(body.some(r=>r[0]==='#abcdef'));
   assert.equal(hit(key,1,1),-1);
   for(const edge of Object.keys(frames)){
     const lines=body.concat(frame(edge,'#334455'));
     for(const name of Object.keys(stamps))for(const [x,y] of [[0,0],[360,270],[719,539]])lines.push(...stamp(name,x,y,'#bada55'));
     checkDrawing(lines);assert.ok(JSON.stringify(lines).length<65000);
   }
 }
 assert.equal(hit('stone',282,283),-1);
});
test('填色稿本身不能交，填色及整套贴纸、边框可分别撤销，可换画稿并保留笔迹',async()=>{
 const e=open('#stone'),{ids,requests,point}=e;
 assert.equal(ids.submit.disabled,true);assert.equal(ids.fill.attrs['aria-pressed'],'true');
 const count=()=>ids.count.textContent;
 const base=count();point('pointerdown',55,80);assert.equal(ids.submit.disabled,true);
 ids.color.value='#ed5522';point('pointerdown',222,190);assert.equal(ids.submit.disabled,false);
 ids.undo.click();assert.equal(ids.submit.disabled,true);ids.redo.click();assert.equal(ids.submit.disabled,false);
 chooseKit(e,'stickers','flower');point('pointerdown',63,91);
 const touched=count();assert.notEqual(touched,base);ids.undo.click();assert.equal(count(),base);ids.redo.click();
 chooseKit(e,'frames','post');const decorated=count();assert.notEqual(decorated,touched);
 ids.undo.click();assert.equal(count(),touched);ids.redo.click();assert.equal(count(),decorated);
 chooseKit(e,'frames','blank');assert.equal(count(),touched);ids.undo.click();
 chooseKit(e,'fill','lagoon');assert.notEqual(count(),decorated);ids.undo.click();assert.equal(count(),decorated);
 assert.equal(requests.length,0);ids.submit.click();assert.equal(requests.length,0);ids.yes.click();
 const content=requests[0].body.content;
 assert.ok(content.some(l=>l[0]==='#ed5522'));assert.ok(content.some(l=>l[0]==='#fff5cf'));
 assert.equal(+decorated.split(' ')[0],content.length);
 const {checkDrawing}=await import('../server/studio-sketches.mjs');checkDrawing(content);
});
test('画纸半尺寸坐标点击、键盘微调、上限整笔拒绝，清空取消和确认',()=>{
 const e=open('#color'),{ids,point}=e;
 assert.equal(ids.kit.hidden,false);ids.kitBack.click();
 chooseKit(e,'stickers','star');
 const key=(key,shiftKey)=>ids.cavs.listeners.keydown({key,shiftKey,preventDefault(){}});
 key('ArrowRight');key('ArrowDown',true);key('Enter');assert.equal(ids.cross.style.left,'372px');assert.equal(ids.cross.style.top,'271px');
 ids.submit.click();ids.yes.click();assert.deepEqual(Array.from(e.requests[0].body.content.at(-1)),['#ffbf37',19,372,271]);
 const b=open();
 for(let n=0;n<350;n++){b.point('pointerdown',55,80);b.point('pointerup',55,80);}
 const before=b.ids.count.textContent;chooseKit(b,'frames','post');assert.equal(before,b.ids.count.textContent);
 assert.match(b.ids.notice.textContent,/不足/);b.ids.clear.click();b.ids.no.click();assert.equal(before,b.ids.count.textContent);
 b.ids.clear.click();b.ids.yes.click();assert.equal(b.ids.submit.disabled,true);assert.equal(b.ids.undo.disabled,true);
});
test('DIY 画石头邀请不冒充配方，点击只定位，离开场景后失效',async()=>{
 const e=open('#diy','reader'),messages=[];
 e.host.BoxScenes.current=e.owner.scene='factory';e.host.postMessage=m=>messages.push(m);
 await e.reply({publication:'diy',entries:[{id:'10311',cap:'10311',title:'帽子'}]});
 const invite=e.ids.entries.children[1];invite.click();
 assert.equal(messages[0].rule,'diy');assert.equal(messages[0].destination,'stone');assert.equal(messages[0].target.account,e.owner.account);
 e.host.BoxScenes.current='townHall';invite.click();assert.equal(messages.length,1);assert.equal(e.requests.length,1);
});

test('只套边框、载入画稿或使用橡皮都不算自己的作品',()=>{
 const e=open('#stone');chooseKit(e,'frames','flower');e.ids.eraser.click();
 e.point('pointerdown',55,80);e.point('pointerup',75,90);
 assert.equal(e.ids.submit.disabled,true);assert.equal(e.requests.length,0);
});

test('只有本人已展示的涂鸦可以配到推推，离开画纸先确认，取消不发送',async()=>{
 const {ids,reply,host,owner}=open(),calls=[];host.postMessage=data=>calls.push(data);
 for(const [mine,state] of [[true,'pending'],[true,'rejected'],[false,'approved'],[true,'approved']]){
  const work={id:'draw-1',mine,state,title:'我的画',content:[['#336633',2,100,50]]};
  ids.all.click();await reply({works:[work],mine:false,page:1,pages:1});
  ids.grid.children[0].click();await reply({work});
  assert.equal(ids.shareDrawing.hidden,!(mine&&state==='approved'));
  if(ids.shareDrawing.hidden){ids.shareDrawing.click();assert.notEqual(ids.check.hidden,false);}
 }
 ids.withdraw.click();assert.match(ids.checkNote.textContent,/面包墙.*我的2012.*不再参评.*结果保留/);
 ids.no.click();assert.equal(calls.length,0);
 ids.shareDrawing.click();assert.match(ids.checkNote.textContent,/未保存/);
 ids.no.click();assert.equal(calls.length,0);ids.shareDrawing.click();ids.yes.click();
 assert.deepEqual(JSON.parse(JSON.stringify(calls)),[{type:'box-world:share-drawing',account:owner.account,server:owner.server,id:'draw-1'}]);
});

test('春季画纸：三款小样的每个色块都能点到，示范色不会直接投稿',async()=>{
  const root={};vm.runInNewContext(read('art-kit.js'),{window:root});
  const {sheets,template,sample,hit}=root.BoxArtKit;
  const {checkDrawing}=await import('../server/studio-sketches.mjs');
  const names=Object.keys(sheets).filter(id=>sheets[id].spring);
  assert.deepEqual(names,['kite','blossom','sprout']);
  for(const k of names){
    const sheet=sheets[k],fillable=sheet.parts.flatMap((p,i)=>p.xy&&!p.color?[i]:[]);
    assert.equal(fillable.length,sheet.sample.length);
    const reachable=new Set();
    for(let x=5;x<720;x+=10)for(let y=5;y<540;y+=10)reachable.add(hit(k,x,y));
    assert.deepEqual(Array.from(fillable).filter(i=>!reachable.has(i)),[],k);
    const sketch=template(k),example=sample(k);checkDrawing(example);
    assert.ok(example.some(l=>l[0]===sheet.sample[0]));assert.ok(sketch.every(l=>l[0]!==sheet.sample[0]));
    const e=open('#spring'),{ids}=e;
    assert.equal(ids.palette.children.length,4);assert.equal(ids.spring.attrs['aria-expanded'],'true');
    ids.palette.children.find(x=>x.id==='choice-spring-'+k).click();
    assert.equal(ids.spring.attrs['aria-expanded'],'false');assert.equal(ids.submit.disabled,true);
    assert.equal(ids.fill.attrs['aria-pressed'],'true');
    const [x,y]=k==='kite'?[419,155]:k==='blossom'?[279,177]:[225,393];
    ids.color.value='#f5527e';e.point('pointerdown',55+x/2,80+y/2);
    assert.equal(ids.submit.disabled,false);ids.undo.click();assert.equal(ids.submit.disabled,true);
    ids.redo.click();ids.submit.click();assert.equal(e.requests.length,0);ids.yes.click();
    const output=e.requests[0].body.content;
    checkDrawing(output);
    assert.equal(JSON.stringify(output),JSON.stringify(template(k,{[hit(k,x,y)]:'#f5527e'})));
  }
});
test('春日工具箱：空白、换稿和撤销不丢笔迹和边框，新旧画纸入口互通',()=>{
  const e=open('#color'),{ids}=e;
  assert.equal(ids.palette.children.length,8);
  ids.kitBack.click();chooseKit(e,'fill','blossom');chooseKit(e,'frames','flower');
  ids.Line.click();ids.cavs.listeners.keydown({key:'Enter',preventDefault(){}});
  const original=ids.count.textContent;
  chooseKit(e,'spring','blank');assert.equal(ids.Line.attrs['aria-pressed'],'true');
  assert.notEqual(ids.count.textContent,original);assert.equal(ids.submit.disabled,false);assert.equal(ids.frames.attrs['aria-pressed'],'true');
  ids.undo.click();assert.equal(ids.count.textContent,original);
  chooseKit(e,'spring','sprout');ids.undo.click();assert.equal(ids.count.textContent,original);
  assert.equal(e.requests.length,0);
});

test('春日展自选投稿：取消无请求；断线重试同一栏目同一回执，不套用到下一张画',async()=>{
  const e=open(),{ids,requests,reply,fail,point}=e;
  point('pointerdown',222,202);point('pointerup',225,205);
  ids.submit.click();assert.equal(ids.springOpt.hidden,false);assert.equal(ids.joinSpring.checked,false);
  ids.joinSpring.checked=true;ids.no.click();assert.equal(requests.length,0);
  ids.submit.click();assert.equal(ids.joinSpring.checked,false);ids.joinSpring.checked=true;ids.yes.click();
  const first=requests[0].body;assert.equal(first.topic,'spring');assert.ok(Array.isArray(first.content));
  await fail();ids.submit.click();assert.equal(ids.joinSpring.checked,true);ids.yes.click();
  assert.equal(requests[1].body.requestId,first.requestId);
  const work={id:'spring-1',mine:true,topic:'spring',title:'我的作品',state:'pending',content:first.content};
  await reply({work});assert.match(ids.caption.textContent,/春日.*待审核/);
  ids.withdraw.click();assert.equal(ids.springOpt.hidden,true);ids.no.click();
  ids.return.click();assert.equal(requests[2].body.topic,'spring');assert.equal(requests[2].body.mine,true);
  await reply({works:[work],page:1,pages:1,mine:true,topic:'spring'});
  assert.equal(ids.showHint.hidden,false);assert.match(ids.grid.children[0].children[1].textContent,/春日/);
  ids.back.click();point('pointerdown',57,88);point('pointerup',60,100);
  ids.submit.click();assert.equal(ids.joinSpring.checked,false);ids.yes.click();
  assert.equal('topic'in requests[3].body,false);assert.notEqual(requests[3].body.requestId,first.requestId);
});
test('春日画纸直达参展作品，浏览/翻页不会上传画稿或丢掉笔迹，专题错位不渲染',async()=>{
  const e=open(),{ids,requests,reply,point}=e;
  point('pointerdown',222,202);point('pointerup',225,205);
  const count=ids.count.textContent;ids.spring.click();assert.equal(ids.visitSpring.hidden,false);
  ids.visitSpring.click();assert.equal(ids.kit.hidden,true);
  assert.deepEqual({...requests[0].body},{action:'list',page:1,mine:false,topic:'spring'});
  await reply({works:[],page:1,pages:1,mine:false});
  assert.match(ids.notice.textContent,/栏目已变化/);assert.equal(ids.paper.hidden,false);
  ids.spring.click();ids.visitSpring.click();await reply({works:[],page:1,pages:2,mine:false,topic:'spring'});
  assert.equal(ids.springTopic.attrs['aria-pressed'],'true');ids.next.click();
  assert.equal(requests[2].body.page,2);assert.equal(requests[2].body.topic,'spring');
  await reply({works:[],page:2,pages:2,mine:false,topic:'spring'});
  ids.anyTopic.click();assert.equal(requests[3].url,'/api/paint');
  await reply({works:[],page:1,pages:1,mine:false});assert.equal(ids.showHint.hidden,true);
  ids.springTopic.click();assert.equal(requests[4].body.topic,'spring');
  await reply({works:[],page:1,pages:1,mine:false,topic:'spring'});ids.back.click();
  assert.equal(ids.count.textContent,count);assert.equal(ids.submit.disabled,false);
});

test('春日画展 · 只从本人已展示作品确认领取，成功后确认离开画室才能定位背包',async()=>{
 const e=open('#gallery'),{ids,requests,reply,owner,adopted,host}=e;
 const messages=[];host.postMessage=x=>messages.push(x);
 const row={id:'work',topic:'spring',title:'我的作品',content:[['#db2341',8,210,9]],mine:true,state:'approved',springHat:'available'};
 await reply({works:[row],page:1,pages:1,mine:false});
 ids.grid.children[0].click();await reply({work:row});
 assert.equal(ids.award.hidden,false);assert.equal(ids.getHat.textContent,'领取小画家盒帽');
 ids.getHat.click();ids.no.click();assert.equal(requests.length,2);
 ids.getHat.click();ids.yes.click();ids.getHat.click();assert.equal(requests.length,3);
 assert.deepEqual({...requests.at(-1).body},{action:'claimSpringHat',id:'work'});
 await e.fail();assert.match(ids.notice.textContent,/断开/);
 ids.getHat.click();ids.yes.click();
 const profile={...owner,inventory:{caps:[['springArtist','小画家盒帽']]}};
 await reply({work:{...row,springHat:'owned'},profile,replayed:true});
 assert.deepEqual(adopted,[profile]);assert.equal(ids.getHat.textContent,'去背包查看');assert.match(ids.notice.textContent,/已经/);
 ids.getHat.click();ids.no.click();assert.equal(messages.length,0);
 ids.getHat.click();ids.yes.click();assert.deepEqual({...messages[0]},{type:'box-world:artist-cap',account:owner.account,server:owner.server});
 assert.equal(requests.length,4);
});
test('春日画展 · 未过审、他人、非春日作品不显示领奖',async()=>{
 for(const patch of [{state:'pending'},{state:'rejected'},{mine:false},{topic:undefined}]){
   const {ids,requests,reply}=open('#gallery');
   const work={id:'w',content:[],topic:'spring',springHat:'available',title:'涂鸦',state:'approved',mine:true,...patch};
   await reply({works:[work],mine:false,page:1,pages:1});ids.grid.children[0].click();await reply({work});
   assert.equal(ids.award.hidden,true);ids.getHat.click();assert.equal(requests.length,2);
 }
});

test('MOOK 书架核对导读回执才标已读，两条勇气之翼路线只在本期有效',async()=>{
  const {host,reply,ids,adopted,requests,events,fail,owner}=open('','reader'),posts=[];
  host.postMessage=p=>posts.push(p);
  const issues=Array.from({length:15},(_,i)=>({number:35+i,date:'20120816',label:'标题'+i,id:'mook-'+(35+i),seen:false}));
  const publication='mook',article={...issues[7],art:'tower1F',body:'阅读正文'};
  await reply({publication,entries:[],issues});
  assert.match(ids.library.textContent,/0 \/ 15/);ids.library.click();
  const btn=ids.issues.children[7];assert.equal(requests.length,1);
  btn.click();btn.click();assert.equal(requests.length,2);
  assert.deepEqual({...requests[1].body},{publication,id:'mook-42',scene:'book',server:1});
  await fail();assert.equal(btn.attrs['data-read'],'false');
  btn.click();await reply({publication,article:{...article,number:43},seen:true,profile:owner});
  assert.equal(adopted.length,0);assert.equal(btn.attrs['data-read'],'false');
  btn.click();await reply({publication,article,seen:true});
  assert.equal(btn.attrs['data-read'],'true');assert.match(ids.library.textContent,/1 \/ 15/);
  assert.match(ids.tag.textContent,/本地导读/);
  ids.unity.click();ids.rush.click();ids.course.click();ids.pollen.click();
  assert.deepEqual(posts.map(p=>p.destination),['wings-rush','wings-course','wings-pollen']);
  assert.deepEqual({...posts[1].target},owner);
  events.keydown({key:'ArrowLeft'});ids.rush.click();
  await reply({publication,article:{...article,...issues[6]},seen:true});
  ids.rush.click();ids.pollen.click();ids.unity.click();assert.equal(posts.length,4);assert.equal(posts[3].destination,'unity');
  host.BoxScenes.current='coffee2';ids.unity.click();assert.equal(posts.length,4);
  events.keydown({key:'Escape'});assert.equal(ids.shelf.hidden,false);
  events.keydown({key:'Escape'});assert.equal(ids.index.hidden,false);
});

test('奥运盒帽 · 画纸和题名保留到确认，切换普通、春日和参赛不会替玩家投另一栏',async()=>{
  const {ids,point,requests,reply,events}=open();
  point('pointerdown',100,100);point('pointerup',113,112);
  ids.hatEvent.click();assert.equal(ids.contest.hidden,false);
  ids.startHat.click();assert.equal(ids.submit.textContent,'投稿奥运盒帽');
  ids.submit.click();assert.equal(ids.springOpt.hidden,true);assert.equal(ids.naming.hidden,false);
  for(const invalid of ['　','123','<box>','跳高帽'.repeat(6)]){
    ids.hatName.value=invalid;ids.yes.click();
    assert.equal(ids.check.hidden,false);assert.equal(requests.length,0);
  }
  ids.hatName.value='游泳小鲨鱼';ids.no.click();ids.submit.click();
  assert.equal(ids.hatName.value,'游泳小鲨鱼');assert.equal(requests.length,0);
  events.keydown({key:'Escape',preventDefault(){}});ids.hatEvent.click();ids.leaveHat.click();
  ids.submit.click();assert.equal(ids.naming.hidden,true);assert.equal(ids.springOpt.hidden,false);
  ids.joinSpring.checked=true;ids.no.click();ids.hatEvent.click();ids.startHat.click();
  ids.submit.click();ids.yes.click();
  const body=requests[0].body;
  assert.equal(body.topic,'olympic');assert.equal(body.hatName,'游泳小鲨鱼');
  assert.ok(body.forReview);assert.equal(body.content.length,1);
  const work={id:'one',mine:true,content:body.content,title:'我的作品',state:'pending',topic:'olympic',hatName:body.hatName};
  await reply({work,replayed:false});assert.match(ids.caption.textContent,/游泳小鲨鱼/);
  assert.ok(ids.award.hidden);assert.equal(ids.hatName.value,'');
  ids.return.click();assert.equal(requests[1].body.topic,'olympic');assert.ok(requests[1].body.mine);
  await reply({works:[work],page:1,pages:1,topic:'olympic',mine:true});
  assert.match(ids.grid.children[0].attrs['aria-label'],/游泳小鲨鱼/);
  ids.back.click();assert.equal(ids.undo.disabled,false);assert.equal(ids.hatEvent.attrs['aria-pressed'],'false');
  ids.submit.click();ids.yes.click();assert.equal(Object.hasOwn(requests[2].body,'hatName'),false);
  assert.equal(Object.hasOwn(requests[2].body,'topic'),false);
});

test('奥运盒帽 · 断线重用同名同稿，改名新开单，错图错名不报成功或更新资料',async()=>{
  const {ids,point,requests,reply,fail,owner,adopted}=open();
  ids.hatEvent.click();ids.startHat.click();point('pointerdown',111,111);point('pointerup',121,133);
  const post=name=>{ids.submit.click();ids.hatName.value=name;ids.yes.click();return requests.at(-1).body;};
  const first=post('凌空扣篮帽');await fail();
  const same=post(' 凌空扣篮帽 ');assert.equal(same.requestId,first.requestId);await fail();
  const changed=post('跨栏帽');assert.notEqual(changed.requestId,first.requestId);
  const work={id:'hat',content:changed.content,hatName:'跨栏帽',topic:'olympic',mine:true,state:'pending',title:'我的作品'};
  for(const patch of [{hatName:'太空帽'},{topic:'spring'},{mine:false},{content:[]}]){
    await reply({work:{...work,...patch},profile:{...owner,revision:11}});
    assert.match(ids.notice.textContent,/收据/);assert.equal(adopted.length,0);
    assert.equal(post('跨栏帽').requestId,changed.requestId);
  }
  await reply({work,replayed:true});assert.match(ids.notice.textContent,/没有重复/);
});

test('奥运盒帽 · 从须知进专题再翻页，访客只看作品，返回画板不更改参赛选择',async()=>{
  const {ids,requests,reply}=open();
  ids.hatEvent.click();ids.showHats.click();
  const work={id:'approved',content:[['#aa2233',5,65,113]],hatName:'蝶泳帽',title:'小叶的作品',topic:'olympic',state:'approved',mine:false};
  const first={works:[work],page:1,pages:2,topic:'olympic',mine:false};
  assert.equal(requests[0].body.topic,'olympic');await reply(first);
  assert.equal(ids.hatTopic.attrs['aria-pressed'],'true');assert.ok(ids.showHint.hidden);
  ids.next.click();assert.equal(requests[1].body.page,2);assert.equal(requests[1].body.topic,'olympic');
  await reply({...first,page:2});ids.grid.children[0].click();await reply({work});
  assert.match(ids.caption.textContent,/蝶泳帽/);assert.ok(ids.withdraw.hidden&&ids.award.hidden);
  ids.return.click();await reply({...first,page:2});ids.rulesHat.click();ids.back.click();
  assert.equal(ids.hatEvent.attrs['aria-pressed'],'false');assert.equal(ids.submit.textContent,'投稿到展示墙');
});

async function prizeView(patch={},server=8){
  const x=open('#gallery'),{ids,owner,reply,host}=x,messages=[];
  host.postMessage=value=>messages.push(value);owner.server=server;
  const work={id:'entry',title:'我的作品',topic:'olympic',hatName:'乒乓帽',state:'approved',mine:true,
    content:[['#001122',8,88,99]],olympicPrize:{kind:'grand',claimed:false},...patch};
  await reply({works:[work],page:1,pages:1,mine:false});
  ids.grid.children[0].click();await reply({work});
  const claim=()=>{ids.collectDesign.click();ids.yes.click();};
  return {...x,work,messages,claim};
}

test('奥运颁奖 · 作者在 8 号站台确认、掉线重查、查回后去背包，盒帽由本人佩戴',async()=>{
  const {ids,requests,owner,adopted,work,messages,claim,fail,reply}=await prizeView();
  assert.match(ids.designGrade.textContent,/特等奖/);assert.equal(ids.collectDesign.hidden,false);
  assert.ok(ids.award.hidden);ids.collectDesign.click();ids.no.click();assert.equal(requests.length,2);
  claim();ids.collectDesign.click();assert.equal(requests.length,3);
  assert.deepEqual({...requests.at(-1).body},{action:'claimOlympic',id:'entry'});await fail();
  assert.match(ids.notice.textContent,/断开/);claim();assert.equal(requests.length,4);
  const profile={...owner,coins:2800,inventory:{caps:[['olympicArtist','创意小画家',0,'Infinity','festival-v1']]}};
  const receipt={id:work.id,kind:'grand',hatId:'olympicArtist',amount:0,coinsBefore:3000,coinsAfter:3000,claimedAt:700};
  await reply({work:{...work,olympicPrize:{kind:'grand',claimed:true}},profile,receipt,replayed:true});
  assert.deepEqual(adopted,[profile]);assert.match(ids.notice.textContent,/没有重复/);
  assert.equal(ids.collectDesign.textContent,'去背包试戴');
  ids.collectDesign.click();ids.no.click();assert.equal(messages.length,0);
  ids.collectDesign.click();ids.yes.click();
  assert.deepEqual({...messages[0]},{type:'box-world:artist-cap',account:owner.account,server:8,hat:'olympicArtist'});
  assert.equal(requests.length,4);
});

test('奥运颁奖 · 优胜奖拒绝串作品、奖品或钱包的收据，成功不再给领取入口',async()=>{
  const {ids,owner,work,adopted,claim,reply,requests}=await prizeView({olympicPrize:{kind:'merit',claimed:false}});
  const receipt={id:work.id,kind:'merit',hatId:null,amount:5000,coinsBefore:3000,coinsAfter:8000,claimedAt:900};
  const won={...work,olympicPrize:{kind:'merit',claimed:true}},profile={...owner,coins:8000};
  assert.match(ids.designGrade.textContent,/优胜奖/);
  for(const patch of [{receipt:{...receipt,id:'other'}},{receipt:{...receipt,amount:1}},{receipt:{...receipt,hatId:'springArtist'}},
    {receipt:{...receipt,kind:'grand'}},{work:{...won,mine:false}},{work:{...won,content:[]}},
    {work:{...won,olympicPrize:{kind:'merit',claimed:1}}},{work},{profile:{...profile,coins:3000}}]){
    claim();await reply({work:won,profile,receipt,replayed:false,...patch});
    assert.equal(adopted.length,0);assert.match(ids.notice.textContent,/收据/);
  }
  claim();await reply({work:won,profile,receipt,replayed:false});
  assert.equal(ids.collectDesign.hidden,true);assert.match(ids.notice.textContent,/8000/);
  assert.deepEqual(adopted,[profile]);const n=requests.length;ids.collectDesign.click();assert.equal(requests.length,n);
});

test('奥运颁奖 · 他人、非获奖稿、未上墙和错误站台都不能发出领奖动作',async()=>{
  for(const patch of [{mine:false},{topic:'spring'},{state:'pending'},{state:'rejected'},{olympicPrize:null},{}]){
    const other=Object.keys(patch).length===0;
    const {ids,requests}=await prizeView(patch,other?20:8);
    if(other)assert.match(ids.designDesc.textContent,/8 号站台/);
    assert.equal(ids.collectDesign.hidden,true);ids.collectDesign.click();assert.equal(requests.length,2);
  }
});

const octoberStart=Date.parse('2012-10-11T00:00:00+08:00');
const oct=Object.freeze({marker:'【参赛】',start:octoberStart,end:octoberStart+7*86400000,annual:true,next:octoberStart+10*86400000,
  awardsAt:Date.parse('2012-10-20T19:30:00+08:00'),station:33,prop:'princessWand',quantity:1,coins:1000,localAmounts:true});
test('十月涂鸦赛 · 画稿在三种比赛间保留，只在确认时附加本期标记，重试不另开单',async()=>{
  const {ids,point,requests,reply,fail,adopted}=open();
  point('pointerdown',150,129);point('pointerup',161,145);
  ids.hatEvent.click();ids.startHat.click();ids.princessEvent.click();
  assert.equal(requests[0].body.action,'princessRules');
  await reply({contest:oct,serverTime:oct.start+1});assert.equal(ids.princess.hidden,false);
  assert.match(ids.princessPlace.textContent,/33 号站台/);ids.joinPrincess.click();
  assert.equal(ids.submit.textContent,'投稿十月画赛');ids.submit.click();
  assert.equal(ids.naming.hidden,true);assert.equal(ids.springOpt.hidden,true);
  assert.match(ids.checkNote.textContent,/【参赛】/);ids.no.click();assert.equal(requests.length,1);
  ids.submit.click();ids.yes.click();
  const body=requests.at(-1).body;
  assert.equal(body.period,oct.start);assert.equal(body.marker,oct.marker);assert.equal(body.topic,'princess');assert.equal(body.hatName,undefined);
  await fail();ids.submit.click();ids.yes.click();assert.deepEqual(requests.at(-1).body,body);
  const work={id:'my-drawing',topic:'princess',title:'我的作品',state:'pending',submittedAt:oct.start+1,mine:true,content:body.content,
    contest:{...oct,announced:false,won:false}};
  await reply({work:{...work,content:[]},replayed:true});assert.equal(adopted.length,0);assert.match(ids.notice.textContent,/不符/);
  ids.submit.click();ids.yes.click();await reply({work,replayed:true});
  assert.match(ids.caption.textContent,/【参赛】/);assert.match(ids.notice.textContent,/没有重复/);
  ids.return.click();assert.equal(requests.at(-1).body.topic,'princess');
  await reply({page:1,pages:1,mine:true,topic:'princess',works:[work]});
  assert.equal(ids.princessTopic.attrs['aria-pressed'],'true');
  assert.match(ids.grid.children[0].children[1].textContent,/^【参赛】2012\.10\.11\n待审核 · 仅自己可见$/);
  ids.back.click();assert.equal(ids.submit.textContent,'投稿到展示墙');
});

test('十月涂鸦赛 · 截稿后仅看展，错误场次和超额奖品不采纳',async()=>{
  const {ids,reply}=open();ids.princessEvent.click();await reply({serverTime:oct.end,contest:oct});
  assert.equal(ids.joinPrincess.disabled,true);assert.match(ids.princessDate.textContent,/已截稿/);
  ids.showPrincess.click();await reply({page:1,pages:1,topic:'princess',mine:false,works:[]});
  assert.equal(ids.princessHint.hidden,false);ids.princessRules.click();
  await reply({contest:{...oct,coins:50000},serverTime:oct.start});assert.match(ids.notice.textContent,/不符/);
  ids.princessRules.click();await reply({contest:oct,serverTime:oct.next});assert.match(ids.notice.textContent,/不符/);
});

test('十月涂鸦赛 · 作者留在原画刷新评选，误回其它画稿或别人的领奖情况时保留原画',async()=>{
  const {ids,reply,owner,requests,adopted}=open('#gallery');
  owner.server=33;
  const work={id:'oct-01',title:'我的作品',state:'approved',topic:'princess',content:[['#aaff44',6,55,90]],
    submittedAt:oct.start,mine:true,contest:{...oct,announced:false,won:false}};
  await reply({page:1,pages:1,mine:false,works:[work]});
  ids.grid.children[0].click();await reply({work});assert.equal(ids.refreshPrincess.hidden,false);
  const winner={...work,contest:{...oct,announced:true,won:true,claimed:false}};
  for(const patch of [{id:'oct-02'},{mine:false,contest:{...oct,announced:true,won:true}},{content:[]},{submittedAt:oct.start+5}]){
    ids.refreshPrincess.click();await reply({work:{...winner,...patch}});
    assert.equal(ids.collectPrincess.hidden,true);assert.match(ids.notice.textContent,/不符/);
  }
  ids.refreshPrincess.click();ids.refreshPrincess.click();assert.equal(requests.length,7);
  assert.equal(requests.at(-1).body.id,work.id);await reply({work:winner});
  assert.equal(ids.refreshPrincess.hidden,true);assert.equal(ids.collectPrincess.hidden,false);
  ids.refreshPrincess.click();assert.equal(requests.length,7);assert.equal(adopted.length,0);
});

test('十月涂鸦赛 · 33 号站台确认领奖，核对双份奖励、错回包和断线重查',async()=>{
  const {ids,reply,fail,host,owner,requests,adopted}=open('#gallery'),out=[];
  owner.server=33;host.postMessage=v=>out.push(v);
  const work={id:'my-art',title:'我的作品',state:'approved',topic:'princess',content:[['#aaff44',6,55,90]],
    submittedAt:oct.start,mine:true,contest:{...oct,announced:true,won:true,claimed:false}};
  await reply({page:1,pages:1,mine:false,works:[work]});
  ids.grid.children[0].click();await reply({work});assert.equal(ids.collectPrincess.hidden,false);
  ids.collectPrincess.click();ids.no.click();assert.equal(requests.length,2);
  const claim=()=>{ids.collectPrincess.click();ids.yes.click();};
  claim();assert.deepEqual({...requests.at(-1).body},{action:'claimPrincess',id:work.id,period:oct.start,confirmed:true});
  await fail();claim();
  const receipt={id:work.id,period:oct.start,claimedAt:oct.awardsAt,station:33,coins:1000,coinsBefore:3000,coinsAfter:4000,
    prop:'princessWand',quantity:1,owned:1};
  const profile={...owner,coins:4000,inventory:{items:[['公主魔法棒','princessWand',3,1]]}};
  const won={...work,contest:{...work.contest,claimed:true}};
  await reply({receipt:{...receipt,coinsAfter:9000},profile,work:won,replayed:true});
  assert.equal(adopted.length,0);claim();
  await reply({receipt,profile:{...profile,inventory:{items:[]}},work:won,replayed:false});
  assert.equal(adopted.length,0);claim();
  Object.assign(owner,profile);await reply({work:won,profile,receipt,replayed:true});
  assert.deepEqual(adopted,[profile]);assert.match(ids.notice.textContent,/没有重复/);
  assert.equal(ids.collectPrincess.textContent,'去背包看魔法棒');ids.collectPrincess.click();ids.yes.click();
  assert.equal(out.at(-1).rule,'princessPrize');assert.equal(out.at(-1).target.server,33);assert.equal(out.at(-1).destination,'princessWand');
});

const harvestStart=Date.parse('2012-10-25T00:00:00+08:00');
const harvest={start:harvestStart,end:harvestStart+14*86400000,resultsAt:harvestStart+20*86400000+60000,
  hatAt:harvestStart+28*86400000,next:harvestStart+28*86400000,annual:true};
function gratitudeCard(data={}){
  return {id:'star-hat',topic:'thanks',hatName:'夜空星',title:'星星的作品',submittedAt:harvestStart,mine:false,state:'approved',
    content:[['#382910',5,360,270]],thanks:{...harvest,serverTime:harvest.end,ballot:'open',votes:0},...data};
}
test('感恩盒帽 · 海报核对期次，切赛保留笔迹，名称和参赛确认缺一不可，断线不改编号',async()=>{
  const {ids,point,requests,reply,fail,adopted,owner}=open();
  point('pointerdown',235,215);point('pointerup',235,215);
  ids.thanksEvent.click();await reply({round:{...harvest,next:harvest.end},serverTime:harvestStart});
  assert.match(ids.notice.textContent,/记录不符/);assert.equal(ids.thanks.hidden,true);
  ids.thanksEvent.click();await reply({round:harvest,serverTime:harvestStart});
  assert.match(ids.thanksDates.textContent,/2012.10.25 至 2012.11.07/);
  ids.joinThanks.click();assert.equal(ids.submit.textContent,'投稿感恩盒帽');
  ids.hatEvent.click();ids.startHat.click();assert.equal(ids.submit.textContent,'投稿奥运盒帽');
  ids.thanksEvent.click();await reply({round:harvest,serverTime:harvestStart});
  ids.joinThanks.click();ids.submit.click();assert.equal(ids.springOpt.hidden,true);assert.equal(ids.naming.hidden,false);
  ids.hatName.value='?!';ids.yes.click();assert.equal(requests.length,3);
  assert.equal(ids.hatName.attrs['aria-invalid'],'true');
  ids.hatName.value=' 夜空星 ';ids.hatName.oninput();
  assert.match(ids.hatAdvice.textContent,/3 \/ 12 字/);assert.equal(ids.hatName.attrs['aria-invalid'],'false');
  ids.no.click();assert.equal(requests.length,3);
  ids.submit.click();ids.yes.click();
  const b=requests.at(-1).body;
  assert.equal(b.topic,'thanks');assert.equal(b.hatName,'夜空星');assert.equal(b.period,harvestStart);
  assert.equal(b.marker,undefined);assert.deepEqual(JSON.parse(JSON.stringify(b.content)),gratitudeCard().content);
  await fail();ids.submit.click();ids.yes.click();
  assert.equal(requests.at(-1).body.requestId,b.requestId);
  const work=gratitudeCard({mine:true,state:'pending',title:'我的作品'});
  await reply({work:{...work,hatName:'他人的作品'},replayed:true,profile:owner});
  assert.equal(adopted.length,0);assert.match(ids.notice.textContent,/记录不符/);
  ids.submit.click();ids.yes.click();await reply({work,replayed:true});
  assert.match(ids.notice.textContent,/原投稿/);assert.match(ids.caption.textContent,/夜空星/);
  assert.equal(ids.voteThanks.hidden,true);assert.equal(ids.hatName.value,'');
  ids.return.click();assert.equal(requests.at(-1).body.mine,true);assert.equal(requests.at(-1).body.topic,'thanks');
  await reply({topic:'thanks',works:[work],page:1,pages:1,mine:true});
  ids.back.click();assert.equal(ids.submit.textContent,'投稿到展示墙');
});
test('感恩盒帽 · 展厅从海报进入，取消和重复点击都不投，核对画稿、时间和回执后才报成功',async()=>{
  const {ids,requests,reply,fail,adopted,owner}=open();
  const w=gratitudeCard();
  ids.thanksEvent.click();await reply({round:harvest,serverTime:harvest.end});
  assert.ok(ids.joinThanks.disabled);assert.equal(ids.showThanks.textContent,'去投票');
  ids.showThanks.click();assert.equal(requests.at(-1).body.topic,'thanks');
  await reply({topic:'thanks',works:[w],page:1,pages:1,mine:false});
  assert.equal(ids.thanksHint.hidden,false);ids.grid.children[0].click();await reply({work:w});
  assert.equal(ids.voteThanks.hidden,false);
  ids.voteThanks.click();assert.match(ids.checkNote.textContent,/夜空星/);ids.no.click();assert.equal(requests.length,3);
  const cast=()=>{ids.voteThanks.click();ids.yes.click();};
  cast();ids.yes.click();assert.equal(requests.length,4);
  assert.deepEqual(JSON.parse(JSON.stringify(requests.at(-1).body)),{action:'voteThanks',confirmed:true,id:w.id,period:harvestStart});
  await fail();assert.match(ids.notice.textContent,/断开/);
  const work={...w,thanks:{...w.thanks,ballot:'here',votes:1}},receipt={id:w.id,period:harvestStart,votedAt:harvest.end};
  const success={work,receipt,replayed:true};
  for(const wrong of [{profile:owner},{work:{...work,id:'other'}},{work:{...work,content:[]}},
    {receipt:{...receipt,votedAt:harvest.resultsAt}},{work:{...work,thanks:{...work.thanks,votes:0}}}]){
    cast();await reply({...success,...wrong});assert.match(ids.notice.textContent,/记录不符/);
    assert.equal(ids.voteThanks.hidden,false);assert.equal(adopted.length,0);
  }
  cast();await reply(success);assert.match(ids.notice.textContent,/没有重复/);
  assert.equal(ids.voteThanks.hidden,true);assert.match(ids.thanksScore.textContent,/1 票/);
  const n=requests.length;cast();assert.equal(requests.length,n);
});
test('感恩盒帽 · 本人、已投其他作品、收稿中和公示后均不能点投票',async()=>{
  for(const v of [{mine:true},{ballot:'used'},{serverTime:harvestStart},{serverTime:harvest.resultsAt}]){
    const {ids,requests,reply}=open('#gallery');
    const w=gratitudeCard(),work={...w,mine:!!v.mine,thanks:{...w.thanks,...v}};
    await reply({works:[work],mine:false,page:1,pages:1});
    ids.grid.children[0].click();await reply({work});assert.equal(ids.voteThanks.hidden,true);
    ids.voteThanks.click();ids.yes.click();assert.equal(requests.length,2);
    ids.refreshThanks.click();await reply({work:{...work,hatName:'另一顶'}});
    assert.match(ids.notice.textContent,/记录不符/);assert.match(ids.caption.textContent,/夜空星/);
  }
});

function listedHat(place=1,extra={}){
  const [grade,coins,quantity]=place===1?['特等奖',5000,5]:place<=3?['一等奖',4000,10]:[place<=6?'二等奖':'三等奖',0,0];
  return gratitudeCard({mine:true,title:'我的作品',thanks:{...harvest,serverTime:harvest.resultsAt,
    announced:true,place,grade,coins,quantity,ballot:'used',votes:3,...(place===1?{hatId:null}:{}),...(quantity?{claimed:false}:{}),...extra}});
}
test('感恩盒帽 · 三页获奖榜沿期次排列，退回列表保留页码，未列出奖品的档次没有领取按钮',async()=>{
  const {ids,requests,reply}=open('#gallery');
  const grand=listedHat(),merit=listedHat(6);
  await reply({page:1,pages:1,mine:false,works:[grand]});
  ids.thanksTopic.click();await reply({topic:'thanks',page:1,pages:1,mine:false,works:[grand]});
  ids.honorsThanks.click();assert.equal(requests.at(-1).body.honors,true);
  const data={topic:'thanks',page:1,pages:3,mine:false,works:[grand],honors:true};
  await reply({...data,works:[listedHat(1,{quantity:20})]});assert.match(ids.notice.textContent,/记录不符/);
  ids.honorsThanks.click();await reply(data);
  assert.equal(ids.honorsThanks.textContent,'返回全部作品');
  assert.match(ids.pages.textContent,/获奖榜/);assert.equal(ids.grid.children[0].children.at(-1).textContent,'特等奖');
  ids.next.click();assert.equal(requests.at(-1).body.honors,true);
  await reply({...data,page:2,works:[merit]});ids.grid.children[0].click();await reply({work:merit});
  assert.match(ids.thanksScore.textContent,/二等奖/);assert.equal(ids.takeThanks.hidden,true);assert.equal(ids.voteThanks.hidden,true);
  assert.equal(ids.refreshThanks.hidden,true);
  ids.return.click();assert.equal(requests.at(-1).body.honors,true);assert.equal(requests.at(-1).body.page,2);
  await reply({...data,page:2,works:[merit]});ids.honorsThanks.click();assert.equal(requests.at(-1).body.honors,undefined);
});
test('感恩盒帽 · 本人确认后才领取，核对画稿、票数、名次、权杖和余额，查回原账后去背包',async()=>{
  for(const place of [1,3]){
    const {ids,reply,fail,adopted,host,owner,requests}=open('#gallery'),out=[];
    host.postMessage=data=>out.push(data);
    const work=listedHat(place),win=listedHat(place,{claimed:true}),a=work.thanks;
    await reply({page:1,pages:1,mine:false,works:[work]});ids.grid.children[0].click();await reply({work});
    assert.equal(ids.takeThanks.hidden,false);assert.equal(ids.refreshThanks.hidden,true);
    ids.takeThanks.click();assert.ok(ids.checkNote.textContent.includes(a.grade));ids.no.click();assert.equal(requests.length,2);
    const claim=()=>{ids.takeThanks.click();ids.yes.click();};
    claim();assert.deepEqual({...requests.at(-1).body},{action:'claimThanks',id:work.id,period:a.start,confirmed:true});
    await fail();assert.equal(adopted.length,0);
    const receipt={id:work.id,period:a.start,claimedAt:a.resultsAt,station:owner.server,grade:a.grade,place:a.place,
      votes:3,coins:a.coins,coinsBefore:3000,coinsAfter:3000+a.coins,prop:'scepter',quantity:a.quantity,owned:a.quantity};
    const profile={...owner,coins:3000+a.coins,inventory:{items:[['魔法权杖','scepter',3,a.quantity]]}};
    const good={work:win,receipt,profile,replayed:false};
    for(const change of [{receipt:{...receipt,coinsAfter:1}},{receipt:{...receipt,place:2}},{receipt:{...receipt,votes:4}},
      {work:{...win,hatName:'别人的作品'}},{profile:{...profile,coins:1}},{profile:{...profile,inventory:{items:[]}}},
      {receipt:{...receipt,quantity:20}},{receipt:{...receipt,prop:'princessWand'}},{work:listedHat(3)}]){
      claim();await reply({...good,...change});assert.equal(adopted.length,0);assert.match(ids.notice.textContent,/记录不符/);
      assert.equal(ids.takeThanks.textContent,'领取权杖和盒币');
    }
    claim();Object.assign(owner,profile);await reply({...good,replayed:true});assert.deepEqual(adopted,[profile]);
    assert.match(ids.notice.textContent,/原收据/);assert.equal(ids.takeThanks.textContent,'去背包看权杖');
    assert.match(ids.thanksState.textContent,/期 · 已领\n魔法权杖/);
    ids.takeThanks.click();ids.no.click();assert.equal(out.length,0);
    ids.takeThanks.click();ids.yes.click();assert.equal(out.length,1);
    assert.equal(out[0].rule,'thanksPrize');assert.equal(out[0].destination,'scepter');
  }
});
test('感恩盒帽 · 不展示其他作者的领取记录，访客只能查看名次',async()=>{
  const {ids,reply,requests}=open('#gallery'),wrong={...listedHat(),mine:false,title:'豆豆的作品'};
  await reply({page:1,pages:1,mine:false,works:[wrong]});assert.match(ids.notice.textContent,/记录不符/);
  ids.all.click();const work={...wrong,thanks:{...wrong.thanks,claimed:undefined,hatId:undefined}};
  await reply({page:1,pages:1,mine:false,works:[{...work,thanks:{...work.thanks,hatId:'thx_'+'5'.repeat(24)}}]});
  assert.match(ids.notice.textContent,/记录不符/);ids.all.click();
  await reply({page:1,pages:1,mine:false,works:[work]});ids.grid.children[0].click();await reply({work});
  assert.equal(ids.takeThanksHat.hidden,true);ids.takeThanksHat.click();
  assert.equal(ids.takeThanks.hidden,true);ids.takeThanks.click();ids.yes.click();assert.equal(requests.length,4);
  assert.match(ids.thanksScore.textContent,/特等奖/);
});

test('感恩盒帽 · 作者刷新发帽日期，先核对本人画稿和背包，再去找自创帽',async()=>{
  const {ids,reply,fail,adopted,host,owner,requests}=open('#gallery'),out=[];
  host.postMessage=data=>out.push(data);
  const early=listedHat(),time=harvest.hatAt;
  await reply({page:1,pages:1,mine:false,works:[early]});
  ids.grid.children[0].click();await reply({work:early});
  assert.match(ids.thanksState.textContent,/2012.11.22/);
  assert.equal(ids.takeThanksHat.textContent,'查看发放状态');ids.takeThanksHat.click();
  assert.equal(requests.at(-1).body.action,'view');
  const work=listedHat(1,{serverTime:time});
  await reply({work});assert.equal(ids.takeThanksHat.textContent,'领取自创盒帽');
  ids.takeThanksHat.click();assert.match(ids.checkNote.textContent,/纪念图样/);ids.no.click();
  assert.equal(requests.length,3);
  const get=()=>{ids.takeThanksHat.click();ids.yes.click();};get();
  assert.deepEqual({...requests.at(-1).body},{action:'claimThanksHat',id:work.id,period:harvestStart,confirmed:true});
  await fail();assert.equal(adopted.length,0);
  const hatId='thx_'+'a'.repeat(24);
  const receipt={id:work.id,period:harvestStart,claimedAt:time,station:owner.server,place:1,hatId};
  const win=listedHat(1,{serverTime:time,hatId});
  const cap=[hatId,work.hatName,0,'Infinity','thanks-v1'];
  const profile={...owner,inventory:{caps:[cap],items:[]}};
  const good={work:win,receipt,replayed:false,profile};
  for(const change of [{receipt:{...receipt,claimedAt:time-1}},{receipt:{...receipt,hatId:'10353'}},
    {work:{...win,hatName:'换一顶'}},{work:{...win,content:[]}},{work:listedHat(2,{hatId})},
    {profile:{...profile,inventory:{caps:[cap,cap]}}},{profile:{...profile,inventory:{caps:[]}}},
    {work:listedHat(1,{serverTime:time,hatId:'thx_bad'})},{work:listedHat(1,{serverTime:time,hatId,votes:6})}]){
    get();await reply({...good,...change});assert.equal(adopted.length,0);assert.match(ids.notice.textContent,/记录不符/);
  }
  get();Object.assign(owner,profile);await reply({...good,replayed:true});assert.deepEqual(adopted,[profile]);
  assert.match(ids.notice.textContent,/原收据/);assert.equal(ids.takeThanksHat.textContent,'去背包看盒帽');
  assert.equal(ids.takeThanks.textContent,'领取权杖和盒币');
  ids.takeThanksHat.click();ids.no.click();assert.equal(out.length,0);
  ids.takeThanksHat.click();ids.yes.click();assert.equal(out.length,1);
  assert.equal(out[0].rule,'thanksHat');assert.equal(out[0].destination,hatId);
});

test('感恩盒帽 · 海报去蚂蚁商城前先确认，取消可继续画，过期的画室不再送出导航',async()=>{
  for(const leave of [false,true]){
    const {ids,reply,host,owner,point,requests}=open(),sent=[];
    host.postMessage=m=>sent.push(m);
    point('pointerdown',235,215);point('pointerup',235,215);
    ids.thanksEvent.click();await reply({round:harvest,serverTime:harvestStart});
    assert.equal(ids.visitCandle.hidden,false);
    ids.visitCandle.click();assert.match(ids.checkNote.textContent,/保存未投稿/);
    ids.no.click();assert.equal(sent.length,0);assert.equal(ids.thanks.hidden,false);
    ids.visitCandle.click();
    if(leave)host.BoxScenes.current='book';
    ids.yes.click();assert.equal(requests.length,1);assert.equal(sent.length,leave?0:1);
    if(!leave)assert.deepEqual(JSON.parse(JSON.stringify(sent[0])),
      {type:'box-world:journey-go',rule:'candle',destination:'termitarium',target:owner});
  }
});

test('感恩征文页面 · 从盒报读示范，写作预选同栏，核对断线重投和撤稿后的返回位置',async()=>{
 const e=open('#read-gratitude','story'),{ids,requests,reply,fail}=e;
 const demo={id:'story-gratitude',state:'lesson',mine:false,title:'书屋示范',
  content:{title:'星期五那一格',text:'书屋的值日表上，星期五那一格是空的。',topic:'gratitude'}};
 const pick=container=>container.children.find(q=>q.textContent==='我做的感恩事');
 const list=(works,mine=false)=>reply({topic:'gratitude',works,mine,page:1,pages:1});
 assert.equal(requests.length,1);assert.equal(requests[0].body.topic,'gratitude');
 assert.equal(requests[0].body.mine,false);await list([demo]);
 assert.equal(pick(ids.topics).attrs['aria-pressed'],'true');
 assert.match(ids.grid.children[0].attrs['aria-label'],/星期五那一格.*我做的感恩事/);
 ids.grid.children[0].click();await reply({work:demo});assert.equal(ids.withdraw.hidden,true);
 ids.back.click();assert.equal(pick(ids.pickTopic).attrs['aria-pressed'],'true');
 ids.heading.value='多洗了一个杯子';ids.manuscript.value='今天我也给每天帮大家洗杯子的妈妈洗了杯子。';
 ids.submit.click();assert.match(ids.checkNote.textContent,/我做的感恩事/);ids.no.click();
 assert.equal(requests.length,2);ids.submit.click();ids.yes.click();
 const q=requests.at(-1).body;assert.equal(q.content.topic,'gratitude');assert.equal(q.topic,undefined);
 assert.equal(q.forReview,true);await fail();
 ids.submit.click();ids.yes.click();assert.deepEqual(requests.at(-1).body,q);
 const work={id:'autumn',title:'我',state:'pending',mine:true,content:q.content};
 await reply({work,replayed:true});assert.match(ids.notice.textContent,/没有重复投递/);
 ids.return.click();assert.equal(requests.at(-1).body.mine,true);assert.equal(requests.at(-1).body.topic,'gratitude');
 await list([work],true);ids.grid.children[0].click();await reply({work});
 ids.withdraw.click();ids.yes.click();await reply({withdrawn:true,replayed:false});
 assert.match(ids.notice.textContent,/已撤回/);assert.equal(ids.paper.hidden,false);
 assert.equal(ids.heading.value,work.content.title);assert.equal(pick(ids.pickTopic).attrs['aria-pressed'],'true');
 ids.own.click();await reply({works:[],mine:true,page:1,pages:1});
 pick(ids.topics).click();assert.equal(requests.at(-1).body.topic,'gratitude');
 await list([],true);assert.equal(ids.grid.children.length,0);
});

test('感恩征文页面 · 错误的稿件、作者、栏目和阅读回执不能改变原稿、列表或角色进度',async()=>{
 const {ids,requests,adopted,owner,reply}=open('#gratitude','story');
 assert.equal(requests.length,0);assert.match(ids.inspiration.textContent,/11 月 7 日/);
 ids.heading.value='拾起的书签';ids.manuscript.value='我替同桌找到了那枚夹在字典里的树叶书签。';
 ids.pickTopic.children[0].click();ids.pickTopic.children.at(-1).click();
 const content={title:ids.heading.value,text:ids.manuscript.value,topic:'gratitude'};
 const w={id:'gift',mine:true,title:'我',state:'pending',content};
 for(const bad of [{mine:false},{state:'lesson'},{content:{...content,title:'另一篇'}},
    {content:{...content,text:'不同的正文'}},{content:{...content,topic:'dream'}}]){
  ids.submit.click();ids.yes.click();await reply({work:{...w,...bad},profile:owner});
  assert.match(ids.notice.textContent,/核对/);assert.equal(ids.heading.value,content.title);
  assert.equal(requests.at(-1).body.requestId,requests[0].body.requestId);assert.deepEqual(adopted,[]);
 }
 ids.submit.click();ids.yes.click();await reply({work:w});ids.return.click();
 await reply({topic:'gratitude',mine:true,page:1,pages:1,works:[{...w,mine:false}]});assert.match(ids.notice.textContent,/核对/);
 ids.return.click();await reply({topic:'gratitude',mine:true,page:1,pages:1,works:[w]});
 ids.grid.children[0].click();await reply({work:{...w,id:'different'},profile:owner});
 assert.match(ids.notice.textContent,/核对/);assert.deepEqual(adopted,[]);
});

test('感恩征文页面 · 专题列表先核对页码、可见范围和唯一稿号，再显示作品',async()=>{
 const {ids,reply,adopted,owner}=open('#gratitude','story');
 const w={id:'essay',title:'泡泡',state:'approved',mine:false,content:{title:'接力',text:'我也接过同桌手里的小水壶，替她把花浇好。',topic:'gratitude'}};
 ids.all.click();await reply({mine:false,works:[],page:1,pages:1});
 const choose=()=>ids.topics.children.at(-1).click();
 for(const bad of [{page:2},{pages:0},{works:[w,w]},{profile:owner},{topic:'free'},{mine:true},
   {works:[{...w,state:'pending'}]},{works:[{...w,content:{...w.content,topic:'school'}}]}]){
   choose();await reply({topic:'gratitude',mine:false,works:[w],page:1,pages:1,...bad});
   assert.equal(ids.grid.children.length,0);assert.match(ids.notice.textContent,/核对/);assert.deepEqual(adopted,[]);
 }
 choose();await reply({topic:'gratitude',mine:false,works:[w],page:1,pages:1});
 assert.equal(ids.grid.children.length,1);
});
function relayDesk(){
 const seat=open('','story'),{ids}=seat;
 ids.relayPicker.showModal=()=>{ids.relayPicker.open=true;};
 ids.relayPicker.close=()=>{ids.relayPicker.open=false;};
 function choose(i,panel=ids.pickTopic){
  panel.children.find(b=>b.attrs['aria-haspopup']==='dialog').click();
  assert.equal(ids.relayPicker.open,true);assert.equal(ids.relayCards.children.length,4);
  if(i===-1)ids.relayClose.click();
  else ids.relayCards.children[i].click();
  assert.equal(ids.relayPicker.open,false);
 }
 return {...seat,choose};
}
test('故事接龙 · 选择和取消不写入，四份续文与原稿分开，还原题干不通过',async()=>{
 const {ids,requests,choose}=relayDesk(),{STORY_OPENINGS}=await import('../server/studio-stories.mjs');
 ids.heading.value='还在写的稿子';ids.manuscript.value='雨停了，又一场雨正在路上。';
 choose(-1);assert.equal(ids.heading.value,'还在写的稿子');
 const starts=Object.values(STORY_OPENINGS);
 for(let i=0;i<4;i++){
  choose(i);
  assert.equal(ids.heading.value,'');assert.equal(ids.manuscript.value,'');
  assert.equal(ids.relayOpening.textContent,'开头 · '+starts[i]);
  assert.equal(ids.relayOpening.hidden,false);
  assert.equal(ids.paper.hasOtherDrafts(),true);
  ids.heading.value='接龙稿'+i;ids.manuscript.value=starts[i];
  ids.submit.click();assert.match(ids.notice.textContent,/只写自己的续文/);
  ids.manuscript.value='从那里走过去，我看到了四棵树。'+i;
  ids.submit.click();ids.no.click();
 }
 ids.pickTopic.children[0].click();
 assert.equal(ids.relayOpening.hidden,true);
 assert.equal(ids.paper.hasOtherDrafts(),true);
 assert.equal(ids.heading.value,'还在写的稿子');assert.equal(ids.manuscript.value,'雨停了，又一场雨正在路上。');
 for(const i of [2,0,1,3]){
  choose(i);assert.equal(ids.heading.value,'接龙稿'+i);
  assert.equal(ids.manuscript.value,'从那里走过去，我看到了四棵树。'+i);
 }
 assert.equal(requests.length,0);
});
test('故事接龙 · 断线后跨题写稿再回到原题，核实本人原单，阅读按开头过滤',async()=>{
 const {ids,requests,reply,fail,choose}=relayDesk();
 const {STORY_OPENINGS}=await import('../server/studio-stories.mjs');
 const send=()=>{ids.submit.click();ids.yes.click();return requests.at(-1).body;};
 const draft=i=>{choose(i);ids.heading.value='寄给明天'+i;ids.manuscript.value='车厢外的风车慢慢转了起来。'+i;return send();};
 const work=(post,i)=>({id:'relay-desk-'+i,state:'pending',mine:true,title:'自己',content:post.content});
 const one=draft(0);assert.equal(one.content.topic,'relayBell');await fail();
 assert.match(ids.notice.textContent,/回执未送达/);
 choose(1);assert.equal(ids.notice.textContent,'');
 choose(0);assert.match(ids.notice.textContent,/回执未送达/);
 const two=draft(1);assert.equal(two.content.topic,'relayLetter');
 assert.notEqual(two.requestId,one.requestId);
 await reply({work:work(two,1)});
 ids.back.click();choose(0);const again=send();assert.equal(again.requestId,one.requestId);
 await reply({work:work(two,1)});
 assert.equal(ids.heading.value,one.content.title);
 assert.equal(send().requestId,one.requestId);
 await reply({work:work(one,0),replayed:true});assert.match(ids.notice.textContent,/查回原投稿/);
 assert.ok(ids.display.children[2].textContent.includes(STORY_OPENINGS.relayBell));
 assert.equal(ids.display.children[3].textContent,one.content.text);
 ids.all.click();await reply({works:[],mine:false,page:1,pages:1});
 choose(1,ids.topics);assert.equal(requests.at(-1).body.topic,'relayLetter');
 const letter={...work(two,1),state:'approved',mine:false};
 await reply({topic:'relayLetter',works:[letter],mine:false,page:1,pages:1});
 ids.grid.children[0].click();await reply({work:letter});
 assert.ok(ids.display.children[2].textContent.includes(STORY_OPENINGS.relayLetter));
 assert.equal(ids.display.children[3].textContent,two.content.text);
 ids.return.click();assert.equal(requests.at(-1).body.topic,'relayLetter');
 await reply({topic:'relayLetter',works:[letter],mine:false,page:1,pages:1});
});
async function exhibitScreen(patch={}){
  const x=open('#gallery'),{ids,reply,owner}=x;
  const exhibit={claimed:false,paidElsewhere:false,amount:10};
  const work={id:'new-paint',title:'我的作品',state:'approved',mine:true,
    content:[['#001122',8,88,99]],exhibit,...patch};
  await reply({works:[work],page:1,pages:1,mine:false});
  ids.grid.children[0].click();await reply({work});
  const pay=()=>{ids.takeExhibit.click();ids.yes.click();};
  const result={work:{...work,exhibit:{...exhibit,claimed:true}},replayed:false,
    receipt:{kind:'exhibit',id:work.id,owner:owner.account,station:owner.server,claimedAt:1770000000000,before:3000,amount:10,after:3010},
    profile:{...owner,coins:3010}};
  return {...x,work,pay,result};
}

test('涂鸦展出 · 本人确认后才领取，断线只查原画，旧单余额与当前余额分别核对',async()=>{
  const {ids,requests,work,owner,adopted,pay,fail,reply,result}=await exhibitScreen();
  assert.equal(ids.exhibitPrize.hidden,false);assert.equal(ids.takeExhibit.textContent,'领取展出奖励');
  assert.match(ids.exhibitValue.textContent,/本机奖励.*10/);
  ids.withdraw.click();assert.match(ids.checkNote.textContent,/展出奖励/);ids.no.click();
  ids.takeExhibit.click();assert.match(ids.checkNote.textContent,/同一幅画/);
  ids.no.click();assert.equal(requests.length,2);
  pay();pay();assert.equal(requests.length,3);
  assert.deepEqual({...requests.at(-1).body},{id:work.id,owner:owner.account,server:1,action:'claimExhibit',confirmed:true});
  await fail();assert.equal(adopted.length,0);
  assert.equal(ids.takeExhibit.textContent,'核对展出单');ids.takeExhibit.click();
  assert.deepEqual({...requests.at(-1).body},{action:'checkExhibit',id:work.id,owner:owner.account});
  await reply({...result,replayed:true,profile:{...owner,coins:2990}});
  assert.equal(adopted.length,1);assert.equal(adopted[0].coins,2990);
  assert.match(ids.notice.textContent,/3000 → 3010.*核对/);assert.match(ids.exhibitValue.textContent,/已领/);
  ids.takeExhibit.click();assert.equal(requests.at(-1).body.action,'checkExhibit');
  assert.equal(requests.filter(r=>r.body?.action==='claimExhibit').length,1);
});

test('涂鸦展出 · 未收到领取单的查单不会替玩家发奖，取消后仍需重新确认',async()=>{
  const {ids,requests,adopted,pay,fail,owner,reply,work,result}=await exhibitScreen();
  pay();await fail();ids.takeExhibit.click();
  await reply({work,receipt:null,profile:{...owner,coins:3000},replayed:false});
  assert.match(ids.notice.textContent,/尚未领取/);assert.equal(ids.takeExhibit.textContent,'领取展出奖励');
  ids.takeExhibit.click();ids.no.click();assert.equal(requests.length,4);
  pay();await reply(result);
  assert.equal(adopted.at(-1).coins,3010);assert.equal(ids.takeExhibit.textContent,'核对展出单');
});

test('涂鸦展出 · 访客、旧作、示范、未审、专题和撤回重投不能领',async()=>{
  for(const patch of [{mine:false},{state:'lesson'},{state:'pending'},{exhibit:undefined},{topic:'spring'},
    {exhibit:{claimed:false,paidElsewhere:true,amount:10}}]){
    const {ids,requests}=await exhibitScreen(patch);
    assert.equal(ids.takeExhibit.hidden,true);
    ids.takeExhibit.click();assert.equal(requests.length,2);
  }
  const {ids,requests,owner}=await exhibitScreen();ids.takeExhibit.click();owner.server=2;
  ids.yes.click();assert.equal(requests.length,2);
});

test('涂鸦展出 · 拒绝串画、串账号、奖额或余额不合的回单，不把错单写到公民资料',async()=>{
  for(const change of [r=>r.work.id='other',r=>r.work.content=[],r=>r.work.exhibit.amount=88,
    r=>r.receipt.owner='guest',r=>r.receipt.station=4,r=>r.receipt.before=8,r=>r.profile.coins=3980,
    r=>r.receipt=null,r=>r.replayed=1]){
    const {ids,requests,adopted,pay,reply,result}=await exhibitScreen();
    pay();change(result);await reply(result);
    assert.equal(adopted.length,0);assert.match(ids.notice.textContent,/回单不符/);
    ids.takeExhibit.click();assert.equal(requests.at(-1).body.action,'checkExhibit');
  }
});
