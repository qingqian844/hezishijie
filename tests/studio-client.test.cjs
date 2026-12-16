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
  vm.runInNewContext(channel==='reader'?read('reader.js'):read('studio.js')+'\n'+read(channel==='paint'?'doodle.js':'story.js'),{window:root,document,AbortController,location:{hash},crypto:require('node:crypto').webcrypto});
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
  assert.match(scenes,/action=id==='paintingRoom'/);assert.match(js,/doodleShow'\?'#gallery'/);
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
  await reply({work:{...work,mine:true,state:'pending'}});ids.back.click();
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
