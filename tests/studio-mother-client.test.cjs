const test=require('node:test'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const read=file=>fs.readFileSync(path.join(__dirname,'../public/legacy/canvas/paint',file),'utf8');
const tick=()=>new Promise(resolve=>setImmediate(resolve));
const html=read('index.html'),art=[['#382910',5,360,270]],scene='paintingRoom',time=Date.UTC(2026,10,3,1);
const own={account:'7301415',server:7,scene},sample={id:crypto.randomUUID(),submittedAt:time,topic:'mother',
  content:art,title:'我的作品',mine:true,state:'pending'};
const topic={topic:'mother',mine:true,page:1,pages:1};
const configured=import('data:text/javascript;base64,'+Buffer.from(read('summer-check.js')).toString('base64'));

function windowAt(actor=own,hash=''){
  const e={},calls=[],queue=[],events={},messages=[],adopted=[],downloads=[],owner={...actor};
  const on=(key,fn)=>(events[key]??=[]).push(fn);
  const emit=(key,v)=>events[key]?.forEach(f=>f(v));
  class Node{
    constructor(){this.style={};this.classList={toggle(){}};this.events={};this.attrs={};this.children=[];}
    append(...nodes){this.children.push(...nodes);}
    replaceChildren(...nodes){this.children=nodes;}
    addEventListener(k,f){this.events[k]=f;}
    setAttribute(k,v){this.attrs[k]=v;}
    click(){if(!this.disabled&&!this.hidden){this.events.click?.();this.onclick?.();if(this.download)downloads.push(this.download);}}
    focus(){e.focus=this;}
    remove(){}
    getBoundingClientRect(){return {left:10,top:20,width:360,height:270};}
    setPointerCapture(id){this.pointer=id;}
    hasPointerCapture(id){return this.pointer===id;}
    releasePointerCapture(){this.pointer=null;}
    toDataURL(){return 'data:image/png;base64,AA';}
    getContext(){
      const dots=this.dots=[];let marked=false;
      return {beginPath(){},lineTo(){},moveTo(){},stroke(){marked=true;},fill(){marked=true;},fillRect(){marked=false;},
        arc:(x,y)=>dots.push([x,y]),getImageData:()=>({data:[marked?0:255]})};
    }
  }
  for(const [tag,id] of html.matchAll(/<[^<>]*\bid="([^"]+)"[^<>]*>/g)){
    assert.ok(!e[id]);e[id]=new Node();e[id].hidden=/\bhidden\b/.test(tag);
  }
  e.color.value='#382910';e.thickness.value='5';
  const host={addEventListener:on,BoxScenes:{current:actor.scene},postMessage:m=>messages.push(m),
    BoxAPI:{getProfile:()=>owner,adopt:p=>{adopted.push(p);Object.assign(owner,p);emit('box:profile');}}};
  const window={parent:host,addEventListener:on,removeEventListener(){},BoxAPI:{request:(url,o)=>new Promise((resolve,reject)=>{
    calls.push({url,method:o.method,adopt:o.adoptProfile,body:structuredClone(o.body),signal:o.signal});queue.push({resolve,reject});})}};
  const document={getElementById:id=>e[id],body:new Node(),createElement:()=>new Node(),querySelectorAll:()=>[]};
  const context=vm.createContext({window,document,AbortController,location:{hash,origin:'http://local.invalid'},crypto:crypto.webcrypto,configured});
  for(const [,file] of html.matchAll(/<script defer src="([\w.-]+\.js)\?/g)){
    const code=read(file).replace("import('./summer-check.js?v=video-679')",'configured');
    vm.runInContext(code,context,{filename:file});
  }
  const touch=(type,id=1,x=190)=>e.cavs.events[type]({type,button:0,pointerId:id,isPrimary:id===1,pointerType:'touch',
    clientX:x,clientY:155,preventDefault(){}});
  function draw(x){touch('pointerdown',1,x);touch('pointerup',1,x);}
  function join(){e.motherEvent.click();e.joinMother.click();}
  function submit(){e.submit.click();e.yes.click();}
  async function reply(r){
    await tick();assert.ok(queue.length,'预期有请求');queue.shift().resolve({account:actor.account,scene:actor.scene,server:actor.server,channel:'paint',...r});await tick();
  }
  async function fail(err=Error('lost')){await tick();queue.shift().reject(err);await tick();}
  const escape=()=>emit('keydown',{key:'Escape',preventDefault(){}});
  return {e,calls,queue,reply,fail,events,emit,owner,host,messages,adopted,downloads,touch,draw,join,submit,escape};
}

test('母亲节画板 · 半尺寸触控，先画或先选专题均可。样卡不写纸，取消仍能编辑、保存或切普通画稿',async()=>{
  const {e,calls,touch,downloads,escape}=windowAt();
  assert.ok(e.submit.disabled);e.motherEvent.click();
  assert.equal(e.mother.hidden,false);assert.equal(e.motherArt.children.length,1);assert.equal(e.own.hidden,false);
  e.joinMother.click();assert.equal(e.motherEvent.attrs['aria-pressed'],'true');assert.ok(e.submit.disabled);
  touch('pointerdown');touch('pointerdown',2);e.motherEvent.click();
  assert.equal(e.cavs.pointer,null);assert.equal(e.joinMother.textContent,'继续画祝福');
  escape();assert.equal(e.submit.textContent,'预览母亲节投稿');e.submit.click();
  assert.deepEqual(e.motherPreview.children[0].dots,[[360,270]]);assert.equal(e.paper.inert,true);
  assert.match(e.checkNote.textContent,/本机主持人审核.*匿名展出.*真实姓名、盒号和联系方式/);
  assert.equal(e.springOpt.hidden,true);assert.equal(e.naming.hidden,true);assert.equal(e.summerPreview.hidden,true);
  escape();assert.equal(calls.length,0);assert.equal(e.paper.inert,false);assert.equal(e.focus,e.submit);
  assert.equal(e.motherPreview.hidden,true);assert.equal(e.motherPreview.children.length,0);
  e.undo.click();assert.ok(e.submit.disabled);e.redo.click();e.download.click();assert.deepEqual(downloads,['我的涂鸦.png']);
  e.motherEvent.click();e.leaveMother.click();assert.equal(e.submit.textContent,'投稿到展示墙');
  e.submit.click();assert.equal(e.springOpt.hidden,false);assert.equal(e.motherPreview.hidden,true);e.yes.click();
  assert.equal(calls.length,1);assert.equal(calls[0].body.topic,undefined);assert.deepEqual(calls[0].body.content,art);
});

test('独立核准一次，原单丢失后必须重看画稿再试，其他画纸用不同号，不会误领或配图',async()=>{
  const {e,calls,draw,join,submit,reply,fail,messages,adopted}=windowAt();
  draw();join();e.joinSpring.checked=true;e.hatName.value='旧标题';e.submit.click();e.no.click();
  assert.equal(calls.length,0);submit();e.yes.click();
  assert.equal(calls.length,1);const req=calls[0],id=req.body.requestId;
  assert.equal(req.url,'/api/paint/action');assert.equal(req.method,'POST');assert.equal(req.adopt,false);
  assert.match(id,/^[0-9a-f]{32}$/);
  assert.deepEqual(req.body,{action:'submit',topic:'mother',forReview:true,confirmed:true,content:art,requestId:id});
  await fail();assert.match(e.notice.textContent,/未确认.*我的祝福/);
  draw(245);e.submit.click();assert.match(e.checkNote.textContent,/新画/);e.no.click();e.undo.click();
  e.submit.click();assert.equal(e.yes.textContent,'确认重试');e.yes.click();assert.deepEqual(calls[1].body,req.body);
  await reply({work:{...sample,state:'approved'},replayed:true});
  assert.match(e.notice.textContent,/原稿/);assert.equal(e.shareDrawing.hidden,true);e.shareDrawing.onclick();
  assert.deepEqual(messages,[]);assert.deepEqual(adopted,[]);assert.equal(e.check.hidden,true);
  for(const id of ['thanksPanel','princessPrize','award','designPrize'])assert.equal(e[id].hidden,true);
  e.back.click();assert.equal(e.submit.textContent,'投稿到展示墙');draw(245);join();submit();
  assert.notEqual(calls.at(-1).body.requestId,id);assert.equal(calls.at(-1).body.content.length,2);
});

test('专题只读返回与普通我的都核验归属、笔迹、匿名标题和页码，错稿或混入作者信息不得展示',async()=>{
  const {e,calls,reply,adopted}=windowAt();e.motherEvent.click();
  const other={...sample,mine:false,state:'approved',title:'匿名作品'};
  for(const bad of [{title:'昵称'},{account:'7305555'},{thanks:{}},{state:'pending'},{state:'rejected'},
    {content:[['#111111',2,720,0]]},{content:[['#ffffff',2,1,1]]},{id:'not-a-work'}]){
    e.showMother.click();await reply({...topic,works:[{...other,...bad}],mine:false});
    assert.equal(e.mother.hidden,false);assert.equal(e.grid.children.length,0);
  }
  for(const bad of [{page:2},{pages:0},{topic:'thanks'},{works:[other,other]},{mine:true},{profile:own,advanced:true}]){
    e.showMother.click();await reply({...topic,mine:false,works:[other],...bad});assert.equal(e.mother.hidden,false);
  }
  e.showMother.click();await reply({...topic,mine:false,works:[other]});
  const card=e.grid.children[0];assert.match(card.attrs['aria-label'],/母亲节.*匿名作品/);
  for(const bad of [{id:crypto.randomUUID()},{topic:'spring'},{content:[['#000000',6,1,1]]},{submittedAt:time+1}]){
    card.click();await reply({work:{...other,...bad},profile:{...own,revision:2},advanced:true});
    assert.equal(e.detail.hidden,true);assert.deepEqual(adopted,[]);
  }
  e.own.click();await reply({...topic,topic:undefined,works:[other]});assert.match(e.notice.textContent,/未核对/);
  e.switchMother.click();await reply({...topic,works:[sample]});const size=calls.length;
  card.click();assert.equal(calls.length,size);assert.match(e.grid.children[0].attrs['aria-label'],/我的祝福.*等待审核/);
});

test('错主题、署名、任务人、稿件或未审即上墙的回包，无一替换本人画纸与资料',async()=>{
  const {e,draw,join,reply,adopted,calls,submit}=windowAt();join();draw();
  for(const wrong of [{work:{...sample,topic:'spring'}},{work:{...sample,mine:false,title:'匿名作品'}},
    {work:{...sample,content:[['#112233',5,6,7]]}},{work:{...sample,state:'approved'}},{reward:123},
    {profile:{...own,revision:1},advanced:false},{profile:{...own,account:'7302222',revision:2},advanced:true}]){
    submit();await reply({work:sample,replayed:false,...wrong});
    assert.match(e.notice.textContent,/未核对/);assert.equal(e.paper.hidden,false);assert.equal(e.undo.disabled,false);assert.deepEqual(adopted,[]);
  }
  assert.equal(new Set(calls.map(c=>c.body.requestId)).size,1);
  e.motherEvent.click();e.mineMother.click();await reply({...topic,works:[sample]});
  assert.equal(e.grid.children.length,1);e.back.click();e.submit.click();assert.equal(e.yes.textContent,'确认送审');
});

test('切换奥运或十月专题会切换创作，仅打开后按返回仍保留母亲节模式',async()=>{
  const {e,calls,join,draw,reply,escape}=windowAt();draw();join();
  e.hatEvent.click();escape();assert.equal(e.motherEvent.attrs['aria-pressed'],'true');
  e.hatEvent.click();e.startHat.click();e.submit.click();
  assert.equal(e.motherPreview.hidden,true);assert.equal(e.naming.hidden,false);e.no.click();join();
  assert.equal(e.hatEvent.attrs['aria-pressed'],'false');
  const start=Date.UTC(2012,9,11)-28800000,day=86400000;
  const contest={start,end:start+7*day,next:start+10*day,awardsAt:start+9*day+70200000,
    annual:true,marker:'【参赛】',station:33,prop:'princessWand',coins:1000,quantity:1,localAmounts:true};
  e.princessEvent.click();await reply({contest,serverTime:start});e.joinPrincess.click();
  assert.equal(e.motherEvent.attrs['aria-pressed'],'false');assert.equal(e.submit.textContent,'投稿十月画赛');
  join();assert.equal(e.princessEvent.attrs['aria-pressed'],'false');e.submit.click();
  assert.equal(e.motherPreview.hidden,false);assert.equal(e.summerPreview.hidden,true);assert.equal(calls.length,1);
});

test('换人、换站、离场和页面关闭时未发预览停止，晚到的送审回执不替下一位更新进度',async()=>{
  for(const [key,value] of [['account','7309999'],['server',99],['scene','book']]){
    const {e,draw,join,owner,emit,calls}=windowAt();draw();join();e.submit.click();
    owner[key]=value;emit('box:profile');e.yes.click();
    assert.equal(e.motherPreview.hidden,true);assert.equal(e.motherPreview.children.length,0);
    assert.equal(e.paper.hidden,true);assert.equal(calls.length,0);
  }
  for(const leave of [false,true]){
    const {e,draw,join,submit,owner,emit,calls,reply,adopted}=windowAt();draw();join();submit();
    if(leave){emit('pagehide');assert.equal(calls[0].signal.aborted,true);}
    else{owner.server++;emit('box:profile');}
    await reply({work:sample,replayed:false,profile:{...own,revision:9},advanced:true});
    assert.deepEqual(adopted,[]);assert.equal(e.detail.hidden,true);
  }
});

async function studio(t){
  const {DatabaseSync}=require('node:sqlite'),db=new DatabaseSync(':memory:');t.after(()=>db.close());
  const {createStudioStore}=await import('../server/studio-store.mjs'),{review}=await import('../scripts/review-studio.mjs');
  db.exec('CREATE TABLE users(account TEXT PRIMARY KEY,profile TEXT);CREATE TABLE social_blocks(actor TEXT,target TEXT)');
  const one=(q,...args)=>db.prepare(q).get(...args),run=(q,...args)=>db.prepare(q).run(...args);
  const profile=a=>JSON.parse(one('SELECT profile FROM users WHERE account=?',a).profile);
  const persist=p=>{p.revision++;run('UPDATE users SET profile=? WHERE account=?',JSON.stringify(p),p.account);return p;};
  const other={...own,account:'7301420'},now=()=>time,steps=new Set();
  for(const v of [own,other])run('INSERT INTO users VALUES(?,?)',v.account,JSON.stringify({...v,name:'私密昵称',revision:1,inventory:{caps:[]}}));
  const store=createStudioStore({db,one,run,now,requireProfile:profile,persist,reserved:()=>false,
    getLiveActor:(a,c)=>c.sessionId===a?profile(a):null,assertCanSpeak(){},isDeploymentDraining:()=>false,
    transaction(f){db.exec('BEGIN');try{let r=f();db.exec('COMMIT');return r;}catch(err){db.exec('ROLLBACK');throw err;}},
    recordSceneStep(p,key){const k=p.account+key;if(steps.has(k))return false;steps.add(k);return true;}});
  function act(actor,body){
    const {account}=actor,ctx={sessionId:account};
    return body?store.studioAction(account,'paint',body,ctx):store.getStudio(account,'paint',ctx);
  }
  function attach(actor=own,hash=''){
    const w=windowAt(profile(actor.account),hash);
    async function dispatch(){
      const {url,body,adopt}=w.calls.at(-1);assert.equal(adopt,false);
      assert.equal(url,body?'/api/paint/action':'/api/paint');
      let result;
      try{result=act(actor,body);}catch(err){await w.fail(err);return {code:err.code};}
      await w.reply(result);return result;
    }
    return {...w,dispatch};
  }
  return {attach,act,other,steps,change:station=>persist({...profile(own.account),server:station}),
    host:(id,op='approve')=>review(db,op,id,undefined,now)};
}

test('接真实内存画室 · 亲手投稿、主持人通过、作者刷新、他人匿名看展、任务进度与撤回',async t=>{
  const {attach,host,other,steps}=await studio(t);
  const a=attach(),e=a.e;a.draw();a.join();a.submit();
  const sent=await a.dispatch();assert.equal(sent.work.state,'pending');
  assert.equal(e.motherPanel.hidden,false);assert.equal(e.motherState.textContent,'等待审核');
  assert.equal(a.adopted.length,1);assert.match(e.notice.textContent,/已送审.*任务进度已更新/);
  e.return.click();assert.deepEqual(a.calls.at(-1).body,{action:'list',topic:'mother',mine:true,page:1});await a.dispatch();
  assert.match(e.pages.textContent,/我的祝福/);e.grid.children[0].click();await a.dispatch();
  const b=attach(other,'#gallery'),v=b.e;await b.dispatch();v.motherTopic.click();
  await b.dispatch();assert.equal(v.grid.children.length,0);assert.match(v.notice.textContent,/还没有/);
  host(sent.work.id);e.refreshMother.click();await a.dispatch();
  assert.equal(e.motherState.textContent,'已匿名展出');assert.equal(e.shareDrawing.hidden,true);
  e.shareDrawing.onclick();assert.equal(e.check.hidden,true);assert.equal(a.messages.length,0);
  v.motherTopic.click();const list=await b.dispatch();assert.equal(list.works.length,1);assert.equal(v.grid.children.length,1);
  assert.equal(JSON.stringify(list).includes('私密昵称'),false);assert.equal(list.works[0].title,'匿名作品');
  const first=v.grid.children[0];first.click();await b.dispatch();
  assert.equal(v.withdraw.hidden,true);assert.equal(v.shareDrawing.hidden,true);assert.equal(v.refreshMother.hidden,true);
  assert.match(v.caption.textContent,/匿名作品/);assert.deepEqual(v.display.children[0].dots,[[360,270]]);
  assert.equal(b.adopted.length,1);assert.deepEqual([...steps],[own.account+'paintingSubmitted',other.account+'paintingViewed']);
  v.return.click();await b.dispatch();const stale=v.grid.children[0];
  e.own.click();await a.dispatch();assert.match(e.grid.children[0].attrs['aria-label'],/母亲节/);
  e.grid.children[0].click();await a.dispatch();e.withdraw.click();assert.doesNotMatch(e.checkNote.textContent,/推推|盒帽|票数/);
  assert.equal(e.motherPreview.hidden,false);e.no.click();assert.equal(e.focus,e.withdraw);e.withdraw.click();e.yes.click();
  assert.deepEqual(a.calls.at(-1).body,{action:'withdraw',id:sent.work.id});
  await a.dispatch();assert.equal(e.mother.hidden,false);assert.match(e.notice.textContent,/已撤回/);
  e.mineMother.click();await a.dispatch();assert.equal(e.grid.children.length,0);
  e.back.click();assert.equal(e.undo.disabled,false);assert.equal(e.submit.disabled,false);
  stale.click();assert.equal((await b.dispatch()).code,'STUDIO_MISSING');assert.equal(v.detail.hidden,true);
  assert.match(v.notice.textContent,/下架/);assert.equal(v.grid.children.length,0);assert.equal(v.display.children.length,0);v.showMother.click();await b.dispatch();assert.equal(v.grid.children.length,0);
});

test('换站重进查我的祝福，退稿仍可撤回。匿名展每页六张，删掉末页后回到实际末页',async t=>{
  const {attach,act,other,host,change}=await studio(t);
  for(let i=0;i<8;i++){
    const r=act(own,{action:'submit',topic:'mother',confirmed:true,forReview:true,requestId:crypto.randomUUID(),
      content:[['#f0514d',6,100+i,25]]});
    host(r.work.id,i===7?'reject':'approve');
  }
  change(12);
  const a=attach(),u=a.e;u.motherEvent.click();u.mineMother.click();await a.dispatch();
  assert.match(u.pages.textContent,/1 \/ 2/);let rejected=u.grid.children.find(n=>n.attrs['aria-label'].includes('退回'));
  if(!rejected){u.next.click();await a.dispatch();rejected=u.grid.children.find(n=>n.attrs['aria-label'].includes('退回'));}
  rejected.click();await a.dispatch();assert.equal(u.motherState.textContent,'已退回');assert.equal(u.withdraw.hidden,false);
  const b=attach(other),v=b.e;v.motherEvent.click();v.showMother.click();await b.dispatch();
  assert.equal(v.grid.children.length,6);assert.equal(v.prev.disabled,true);
  v.next.click();const last=await b.dispatch();
  assert.equal(v.grid.children.length,1);assert.equal(v.next.disabled,true);
  v.grid.children[0].click();await b.dispatch();
  act(own,{action:'withdraw',id:last.works[0].id});
  v.return.click();await b.dispatch();assert.match(v.pages.textContent,/1 \/ 1/);assert.equal(v.grid.children.length,6);
  v.guideMother.click();assert.equal(v.mother.hidden,false);
});

test('已收稿但掉线可直接回访，普通墙无母亲节稿。秋季盒帽、春日、同图查重和撤回重试独立',async t=>{
  const {attach,act,host}=await studio(t),a=attach(),e=a.e;
  a.draw();a.join();a.submit();
  const id=act(own,a.calls.at(-1).body).work.id;await a.fail();
  assert.equal(e.paper.hidden,false);e.motherEvent.click();e.mineMother.click();await a.dispatch();
  assert.equal(e.grid.children.length,1);host(id);
  e.all.click();const normal=await a.dispatch();assert.equal(normal.works.some(w=>w.id===id),false);
  e.thanksTopic.click();assert.equal((await a.dispatch()).topic,'thanks');assert.equal(e.thanksHint.hidden,false);
  e.springTopic.click();await a.dispatch();assert.equal(e.showHint.hidden,false);
  e.motherTopic.click();await a.dispatch();assert.equal(e.thanksHint.hidden,true);assert.equal(e.showHint.hidden,true);
  e.guideMother.click();e.leaveMother.click();a.submit();
  assert.equal((await a.dispatch()).code,'STUDIO_DUPLICATE');assert.match(e.notice.textContent,/我的作品/);
  e.own.click();await a.dispatch();e.grid.children[0].click();await a.dispatch();
  e.withdraw.click();e.yes.click();const action=a.calls.at(-1).body;
  assert.equal(act(own,action).withdrawn,true);await a.fail();assert.match(e.notice.textContent,/撤回结果未确认/);
  e.withdraw.click();e.yes.click();assert.deepEqual(a.calls.at(-1).body,action);assert.equal((await a.dispatch()).replayed,true);
  assert.match(e.notice.textContent,/已核对原单/);assert.equal(e.display.children.length,0);
});
