const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {webcrypto,randomUUID}=require('node:crypto');
const read=name=>fs.readFileSync(path.join(__dirname,'../public/legacy/canvas/paint',name),'utf8');
const period=Date.parse('2026-04-18T00:00:00+08:00'),end=period+14*86400000,next=Date.parse('2027-04-18T00:00:00+08:00');
const at=serverTime=>({serverTime,round:{period,end,next,open:period<=serverTime&&serverTime<end}});
const copy=x=>JSON.parse(JSON.stringify(x)),tick=()=>new Promise(ok=>setImmediate(ok));
const content={topic:'hero',title:'【参赛】一次小小的帮忙',text:'悄悄把灯挪到门边。'.repeat(12)};
const pending=()=>({id:randomUUID(),content,mine:true,title:'我',state:'pending',submittedAt:period,hero:{period,award:null,hat:'none'}});
const winner=(mine=true,hat='ready',award='grand')=>({
  ...pending(),state:'approved',mine,title:mine?'我':'匿名作者',hero:{period,award,...(mine?{hat}:{})}
});
const page=(works,mine=true,pages=1,page=1)=>({topic:'hero',mine,works,page,pages});
const cap=['10367','小作家',0,'Infinity','festival-v1'];
function grant(w,who,replayed=false){
  return {work:{...w,hero:{...w.hero,hat:'claimed'}},replayed,
    receipt:{id:w.id,period,hatId:'10367',name:'小作家',quantity:1,claimedAt:end,station:replayed?9:who.server},
    profile:{...who,revision:who.revision+1,inventory:{caps:replayed?[]:[cap]}}};
}

// Load the original editor and contest together. Each request waits for an explicit reply.
function book(){
  const ids={},parentEvents={},events={},queue=[],calls=[],adopted=[];
  const me={account:'7512406',scene:'book',server:7,revision:2};
  class Node{
    constructor(tag){this.tagName=tag;this.children=[];this.attrs={};this.classList={toggle(){}};}
    append(...kids){this.children.push(...kids);}
    replaceChildren(...kids){this.children=kids;this.valueText='';}
    contains(n){return this===n||this.children.some(x=>x.contains(n));}
    setAttribute(key,val){this.attrs[key]=val;}
    focus(){document.activeElement=this;}
    click(){if(!this.disabled)this.onclick?.();}
    showModal(){this.open=true;}
    close(){this.open=false;}
    set textContent(v){this.valueText=v;this.children=[];}
    get textContent(){return (this.valueText||'')+this.children.map(n=>n.textContent).join('');}
  }
  for(const m of read('story.html').matchAll(/<(\w+)[^>]*\sid="([^"]+)"[^>]*>/g)){
    const n=ids[m[2]]=new Node(m[1]);n.id=m[2];n.hidden=m[0].includes(' hidden');
  }
  ids.heroTabs.append(ids.heroAbout,ids.heroWrite,ids.heroMine,ids.heroWall);
  ids.heading.value='普通稿';ids.manuscript.value='普通专题里的故事还没写完。';
  const descend=n=>[n,...n.children.flatMap(descend)],nodes=()=>descend(ids.heroPage);
  const by=id=>ids[id]||nodes().find(x=>x.id===id);
  const find=s=>nodes().find(n=>n.tagName==='button'&&n.textContent===s);
  function click(s){const n=by(s)||find(s);assert.ok(n&&!n.hidden,'未显示 '+s);n.click();}
  function type(id,v){const n=by(id);n.value=v;n.oninput();}
  const document={body:new Node(),createElement:t=>new Node(t),getElementById:by,querySelectorAll:()=>[]};
  const host={BoxAPI:{getProfile:()=>me,adopt:p=>{adopted.push(p);Object.assign(me,p);parentEvents['box:profile']?.();}},
    BoxScenes:{current:'book'},addEventListener:(k,fn)=>parentEvents[k]=fn};
  const request=(url,opts)=>new Promise((resolve,reject)=>{
    const q={...opts,url,body:copy(opts.body),resolve,reject};queue.push(q);calls.push(q);
  });
  const root={parent:host,crypto:webcrypto,BoxAPI:{request},addEventListener:(k,fn)=>events[k]=fn,removeEventListener(){}};
  vm.runInNewContext(['studio.js','story.js','hero-story.js'].map(read).join('\n'),
    {window:root,document,AbortController,crypto:webcrypto,location:{hash:'#dream'}});
  async function reply(d){const q=queue.shift();assert.ok(q);q.resolve({account:me.account,scene:'book',server:me.server,channel:'story',...copy(d)});await tick();}
  async function fail(code,status){queue.shift().reject(Object.assign(Error(),{code,status}));await tick();}
  async function open(t=period){click('heroOpen');assert.deepEqual(calls.at(-1).body,{action:'heroRules'});await reply(at(t));}
  const cards=()=>nodes().filter(n=>n.className==='hero-card');
  async function view(w,mine=true){
    click(mine?'heroMine':'heroWall');await reply(page([w],mine));cards()[0].click();
    assert.deepEqual(calls.at(-1).body,{action:'view',id:w.id});await reply({work:w});
  }
  function preview(){
    click('heroWrite');type('heroHeading',content.title);type('heroText',content.text);click('预览赛稿');
  }
  return {ids,click,find,type,by,cards,open,me,host,events,parentEvents,reply,fail,preview,view,queue,calls,adopted};
}

test('单独的征文纸不动普通稿、不抢小记者或普通确认窗。仅活动期可投稿，试写可返回',async()=>{
  const {ids,click,open,calls,preview,find,by,events}=book();
  ids.submit.click();assert.match(ids.checkNote.textContent,/经典梦话/);
  click('heroOpen');ids.no.click();
  ids.juniorDialog.open=true;click('heroOpen');ids.juniorDialog.open=false;assert.equal(calls.length,0);
  await open(period-1);assert.match(ids.heroDates.textContent,/2026\.04\.18 再开/);
  preview();assert.ok(!find('同意并投稿'));click('返回修改');assert.equal(by('heroText').value,content.text);
  click('heroExit');assert.equal(ids.heading.value,'普通稿');assert.deepEqual(
    Array.from(ids.pickTopic.children,button=>button.textContent),
    ['自由创作','故事接龙','经典梦话','国庆专题','中秋趣事','新学期','我做的感恩事']);
  await open(end);assert.match(ids.heroDates.textContent,/2027\.04\.18 再开/);
  click('heroExit');await open(end-1);assert.match(ids.heroDates.textContent,/收稿中/);
  click('heroWrite');assert.equal(by('heroText').value,content.text);
  let intercepted=0;const esc=()=>events.keydown({key:'Escape',stopImmediatePropagation(){intercepted++;},preventDefault(){}});
  esc();assert.ok(ids.heroDialog.open);esc();assert.equal(intercepted,2);assert.equal(ids.heroDialog.open,false);
  ids.submit.click();ids.yes.click();assert.deepEqual(calls.at(-1).body.content,{title:'普通稿',text:ids.manuscript.value,topic:'dream'});
});
test('净题、标记、码点和非空白数逐一核对。预览返回、双按、本人稿与旧任务回执',async()=>{
  const e=book(),{calls,click,type,by,open,ids,me,reply,adopted,find}=e;
  await open();click('开始写征文');
  for(const t of ['','【参赛】【参赛】风','【参赛】','甲'.repeat(21),'甲<乙','甲www.abc']){
    type('heroHeading',t);type('heroText',content.text);click('预览赛稿');assert.match(ids.heroStatus.textContent,/题目/);
  }
  const title='小'.repeat(19)+'🫧';
  type('heroHeading',' 【参赛】 '+title+' ');
  for(const t of ['文'.repeat(99)+' \n','文'.repeat(800)+'👋','甲'.repeat(98)+' 乙','www.abc '+content.text]){
    type('heroText',t);click('预览赛稿');assert.match(ids.heroStatus.textContent,/正文/);
  }
  const text='文'.repeat(99)+'🫧';
  type('heroText','文'.repeat(799)+'🫧');click('预览赛稿');click('返回修改');assert.ok(by('heroText').value.endsWith('🫧'));
  type('heroText',' '+text+' ');click('预览赛稿');assert.equal(calls.length,1);assert.match(ids.heroPage.textContent,/主持人/);
  const button=find('同意并投稿');button.click();button.click();click('heroWall');assert.equal(calls.length,2);
  const q=calls[1];assert.equal(q.url,'/api/story/action');assert.equal(q.method,'POST');assert.equal(q.adoptProfile,false);
  assert.match(q.body.requestId,/^[a-zA-Z0-9_-]{12,64}$/);
  assert.deepEqual(q.body,{action:'submit',period,content:{topic:'hero',title:'【参赛】'+title,text},confirmed:true,forReview:true,requestId:q.body.requestId});
  const w={...pending(),content:q.body.content};
  await reply({work:w,replayed:false,advanced:true,profile:{...me,revision:3}});
  assert.equal(adopted.length,1);assert.match(ids.heroStatus.textContent,/投稿成功.*原故事任务进度/);
  assert.match(ids.heroPage.textContent,/待审核/);button.click();assert.equal(calls.length,2);
  click('撤回赛稿');click('取消');assert.equal(calls.length,2);click('撤回赛稿');click('确认撤稿');
  assert.deepEqual(calls.at(-1).body,{action:'withdraw',id:w.id});await reply({withdrawn:true,replayed:false});
  assert.match(ids.heroStatus.textContent,/已撤回/);click('heroWrite');assert.equal(by('heroText').value,'');
});
test('原单只手动重试，超时或关闭后不补投、不用旧回执擦掉新题目',async()=>{
  const {click,open,preview,reply,fail,ids,queue,calls,type,by,find}=book();
  await open();preview();click('同意并投稿');const original=queue[0];click('heroExit');
  assert.equal(original.signal.aborted,true);click('heroOpen');
  await reply({work:pending(),replayed:false});assert.equal(ids.heroPage.inert,true);await reply(at(end));
  assert.equal(calls.length,3);click('heroWrite');type('heroHeading','另一份手稿');
  click('heroRetry');assert.match(ids.heroPage.textContent,/一次小小的帮忙/);click('取消');
  click('heroRetry');click('确认重试原单');assert.deepEqual(queue[0].body,original.body);await fail();
  assert.equal(ids.heroRetry.hidden,false);click('heroRetry');click('确认重试原单');
  await reply({work:{...pending(),state:'rejected'},replayed:true});assert.ok(ids.heroRetry.hidden);
  assert.match(ids.heroPage.textContent,/已退回/);assert.ok(!find('领取小作家盒帽'));
  click('heroWrite');assert.equal(by('heroHeading').value,'另一份手稿');
});

test('匿名展拒收未评奖、泄密或错栏目稿件，分页重读并核对正文，新阅读可推进原任务',async()=>{
  const {click,open,reply,ids,calls,cards,adopted,me,find}=book();
  await open();const w=winner(false);
  for(const bad of [pending(),{...w,title:'真名'},{...w,account:'7654321'},{...w,hero:{...w.hero,hat:'ready'}},
    {...w,hero:{period,award:null}},{...w,content:{...content,topic:'free'}},{...w,submittedAt:end}]){
    click('heroWall');await reply(page([bad],false));assert.equal(cards().length,0);assert.ok(!ids.heroPage.textContent.includes(content.title));
  }
  click('heroWall');await reply(page(Array.from({length:6},()=>winner(false)),false,2));
  assert.equal(cards().length,6);click('下一页');
  assert.deepEqual(calls.at(-1).body,{action:'list',topic:'hero',mine:false,page:2});
  await reply(page([w],false,2,2));assert.match(cards()[0].textContent,/匿名作者/);
  cards()[0].click();await reply({work:{...w,content:{...content,text:'错'.repeat(101)}},advanced:true,profile:{...me,revision:3}});
  assert.equal(adopted.length,0);assert.ok(!ids.heroPage.textContent.includes('错'));
  cards()[0].click();await reply({work:w,advanced:true,profile:{...me,revision:3}});
  assert.equal(adopted.length,1);assert.ok(ids.heroPage.textContent.includes(content.text));assert.ok(!find('领取小作家盒帽'));assert.ok(!find('撤回赛稿'));
  click('返回列表');assert.equal(calls.at(-1).body.page,2);await reply(page([],false));assert.match(ids.heroPage.textContent,/还没有/);
});
test('已审私稿、优秀奖、已领、已持有、寄售和满包均无领取按钮，展中本人的一等奖可手动领',async()=>{
  const {open,view,find,ids,click,calls,reply,adopted,me}=book();await open(end);
  for(const [w,tip] of [
    [{...pending(),state:'approved'},/尚未展出/],[winner(true,'none','merit'),/展出/],
    [winner(true,'claimed'),/已领取/],[winner(true,'owned'),/已有/],[winner(true,'listed'),/寄售/],[winner(true,'full'),/空位/]
  ]){
    await view(w);assert.equal(find('领取小作家盒帽'),undefined);assert.match(ids.heroStatus.textContent,tip);
  }
  const w=winner();await view(w,false);const n=calls.length;
  click('领取小作家盒帽');assert.match(ids.heroPage.textContent,/不自动佩戴/);click('取消');assert.equal(calls.length,n);
  click('领取小作家盒帽');const ok=find('确认领帽');ok.click();ok.click();
  assert.equal(calls.length,n+1);assert.deepEqual(calls.at(-1).body,{action:'claimHero',id:w.id,period,confirmed:true});
  await reply(grant(w,me));assert.equal(adopted.length,1);assert.match(ids.heroStatus.textContent,/已放入背包/);
  assert.deepEqual(me.inventory.caps,[cap]);assert.ok(!find('领取小作家盒帽'));
});
test('错人、错稿、错站、错帽、少帽和后退版本不入账，重放核原站，即使后来不在包里',async()=>{
  const {open,view,click,calls,reply,adopted,ids,me}=book(),w=winner();await open();await view(w);
  click('领取小作家盒帽');click('确认领帽');const body=calls.at(-1).body;
  for(const mutate of [r=>r.account='7654321',r=>r.receipt.id=randomUUID(),r=>r.receipt.station=4,
    r=>r.profile.inventory.caps=[],r=>r.receipt.hatId='other',r=>r.profile.revision=1,r=>r.work.hero.hat='ready']){
    const result=grant(w,me);mutate(result);await reply(result);
    assert.equal(adopted.length,0);assert.equal(ids.heroRetry.hidden,false);click('heroRetry');click('确认重试原单');
    assert.deepEqual(calls.at(-1).body,body);
  }
  await reply(grant(w,me,true));assert.match(ids.heroStatus.textContent,/未重复发帽.*第 9 站/);
  assert.equal(adopted.length,1);assert.equal(me.inventory.caps.length,0);assert.equal(ids.heroRetry.hidden,true);
});
test('截止拒投仍保留草稿。迟到的领帽回执在退出、离场、换站、换人后均不接收',async()=>{
  const e=book();await e.open();e.preview();e.click('同意并投稿');await e.fail('STUDIO_HERO_CLOSED',409);
  assert.match(e.ids.heroStatus.textContent,/截止/);assert.equal(e.find('同意并投稿').disabled,true);
  e.click('返回修改');assert.equal(e.by('heroText').value,content.text);e.click('预览赛稿');assert.ok(!e.find('同意并投稿'));
  for(const exit of [x=>x.events.pagehide(),x=>{x.host.BoxScenes.current='4';x.parentEvents['box:scenechanged']();},
    x=>x.me.server++,x=>{x.me.account='7555231';x.parentEvents['box:profile']();}]){
    const x=book(),w=winner();await x.open();await x.view(w);x.click('领取小作家盒帽');x.click('确认领帽');
    const result=grant(w,x.me);exit(x);await x.reply(result);assert.equal(x.adopted.length,0);assert.equal(x.ids.heroDialog.open,false);
  }
});
test('长文可触屏单独滚动，确认、导航和读稿不占用普通稿输入框',()=>{
  const css=read('hero-story.css'),html=read('story.html');
  assert.match(html,/<script defer src="hero-story\.js\?/);assert.match(html,/<link rel="stylesheet" href="hero-story\.css\?/);
  assert.match(css,/\.hero-story\{[^}]*overflow:auto[^}]*touch-action:pan-y/);
  assert.match(css,/\.hero-story p\{white-space:pre-wrap/);assert.match(css,/min-height:44px;touch-action:manipulation/);
  assert.doesNotMatch(read('hero-story.js'),/innerHTML|localStorage|sessionStorage|postMessage/);
});
test('复核日期前拒绝错站和越期回执。已持有或资格变化须退出领帽确认再查',async()=>{
  const {open,click,reply,ids,calls,view,fail,find,adopted}=book();
  click('heroOpen');await reply({...at(period),server:4});assert.ok(!find('开始写征文'));
  click('刷新日期');await reply({...at(end),round:at(period).round});assert.ok(!find('开始写征文'));
  click('heroExit');await open();
  const w=winner();await view(w);click('领取小作家盒帽');click('确认领帽');await fail('STUDIO_HERO_OWNED',409);
  const count=calls.length;click('确认领帽');assert.equal(calls.length,count);assert.ok(ids.heroRetry.hidden);
  assert.match(ids.heroStatus.textContent,/已有|拥有/);assert.equal(adopted.length,0);
});
