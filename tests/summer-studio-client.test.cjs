const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),crypto=require('node:crypto').webcrypto;
const read=name=>fs.readFileSync(__dirname+'/../public/legacy/canvas/paint/'+name,'utf8');
const tick=()=>new Promise(resolve=>setImmediate(resolve));
const clone=x=>JSON.parse(JSON.stringify(x));
const html=read('index.html'),art=[['#382910',5,360,270]];
const checked=import('data:text/javascript;base64,'+Buffer.from(read('summer-check.js')).toString('base64'));
const actor={account:'7300441',server:3,scene:'paintingRoom'};
const id='11111111-1111-4111-8111-111111111111',other='22222222-2222-4222-8222-222222222222';
const day=86400000,start=y=>Date.UTC(y,6,11)-28800000,current=start(2026),old=start(2025);
function round(state=null,phase='submit',period=current){
  const voteAt=period+14*day,end=period+35*day;
  const now=period!==current?current:phase==='submit'?voteAt-1:phase==='vote'?voteAt:end;
  const publicArt=state==='approved'&&phase!=='submit';
  const version=state===null?0:state==='pending'?1:2;
  const mine=state&&{id,state,submitted:period,art:['pending','approved'].includes(state)?art:null,votes:0,rank:null};
  const rows=publicArt?[{id,mine:true,submitted:period,art,votes:0,rank:null}]:[];
  return {...actor,now,current,period,voteAt,end,next:start(2027),phase,periods:[old],
    version,ticket:'abcdef'[version].repeat(32),mine,vote:null,total:rows.length,page:1,pages:1,rows,entry:null,best:0,winners:0};
}
function receipt(body,v,replayed=false){
  const {action,owner,scene,server,period,version,ticket,requestId}=body;
  const at=action==='submit'?v.mine.submitted:v.now;
  return {summerDesign:v,replayed,receipt:{action,owner,scene,server,period,version,ticket,requestId,id,at}};
}
function setup(){
  const e={},events={},calls=[],queue=[],owner={...actor};
  class Element{
    constructor(){this.classList={toggle(){}};this.events={};this.attrs={};this.children=[];this.style={};}
    append(...nodes){this.children.push(...nodes);}
    replaceChildren(...nodes){this.children=nodes;}
    addEventListener(type,f){this.events[type]=f;}
    setAttribute(k,v){this.attrs[k]=v;}
    focus(){e.focus=this;}
    click(){if(!this.disabled&&!this.hidden){this.events.click?.();this.onclick?.();}}
    getBoundingClientRect(){return {left:10,top:20,width:360,height:270};}
    setPointerCapture(id){this.captured=id;}
    hasPointerCapture(id){return this.captured===id;}
    releasePointerCapture(){this.captured=null;}
    getContext(){
      const dots=[];this.dots=dots;let ink=false;
      return {beginPath(){},moveTo(){},lineTo(){},stroke(){ink=true;},fill(){ink=true;},fillRect(){ink=false;},
        arc:(x,y)=>dots.push([x,y]),getImageData:()=>({data:[ink?0:255]})};
    }
  }
  for(const [tag,key] of html.matchAll(/<[^<>]*\bid="([^"]+)"[^<>]*>/g)){
    assert.ok(!e[key]);e[key]=new Element();e[key].hidden=/\bhidden\b/.test(tag);
  }
  e.color.value='#382910';e.thickness.value='5';
  const host={addEventListener:(type,f)=>{events[type]=f;},BoxAPI:{getProfile:()=>owner,adopt:()=>assert.fail('赛事不更新钱包')},BoxScenes:{current:actor.scene}};
  const window={parent:host,BoxAPI:{request:(url,opts)=>new Promise((resolve,reject)=>{
    calls.push({url,...opts});queue.push({resolve,reject});})},
    addEventListener:(type,f)=>events[type]=f,removeEventListener:type=>delete events[type]};
  const document={body:new Element(),getElementById:id=>e[id],querySelectorAll:()=>[],createElement:()=>new Element()};
  const ctx=vm.createContext({window,document,crypto,AbortController,location:{hash:''},checked});
  for(const name of ['thanks','summer','studio','art-kit','strokes','doodle']){
    const code=read(name+'.js').replace("import('./summer-check.js?v=video-679')",'checked');
    vm.runInContext(code,ctx,{filename:name+'.js'});
  }
  const touch=(type,pointerId=7)=>e.cavs.events[type]({type,clientX:190,clientY:155,button:0,pointerId,
    pointerType:'touch',isPrimary:pointerId===7,preventDefault(){}});
  const draw=()=>{touch('pointerdown');touch('pointerup');};
  const reply=async data=>{await tick();assert.ok(queue.length,'预期有请求');queue.shift().resolve(data);await tick();};
  const fail=async code=>{await tick();queue.shift().reject(Object.assign(Error('offline'),{code}));await tick();};
  const readRound=async (v=round())=>{e.summerEvent.click();await reply({summerDesign:v});};
  const escape=()=>events.keydown({key:'Escape',preventDefault(){}});
  return {e,calls,owner,host,events,reply,fail,readRound,draw,touch,escape};
}

test('清凉夏天 · 半尺寸触摸收笔、预览和取消均保留画纸，按返回或切换专题不误投',async()=>{
  const {e,calls,reply,touch,readRound,escape}=setup();
  assert.equal(calls.length,0);assert.equal(e.submit.disabled,true);
  touch('pointerdown');touch('pointerdown',9);e.summerEvent.click();e.summerEvent.click();
  await reply({summerDesign:round()});
  assert.equal(e.cavs.captured,null);assert.equal(calls.length,1);
  assert.equal(calls[0].url,'/api/summer-design');assert.equal(calls[0].body,undefined);
  assert.equal(calls[0].adoptProfile,false);assert.equal(e.summer.hidden,false);
  assert.match(e.summerPhase.textContent,/正在收稿/);e.joinSummer.click();
  assert.equal(e.summerEvent.attrs['aria-pressed'],'true');assert.equal(e.submit.textContent,'预览夏日投稿');
  e.submit.click();assert.deepEqual(e.summerPreview.children[0].dots,[[360,270]]);
  assert.match(e.checkNote.textContent,/2026 年.*匿名展出/);assert.equal(e.springOpt.hidden,true);
  assert.equal(e.paper.inert,true);assert.equal(calls.length,1);escape();
  assert.equal(e.paper.inert,false);assert.equal(e.summerPreview.hidden,true);assert.equal(e.focus,e.submit);
  e.undo.click();assert.equal(e.submit.disabled,true);e.redo.click();
  e.hatEvent.click();escape();assert.equal(e.summerEvent.attrs['aria-pressed'],'true');
  e.hatEvent.click();e.startHat.click();assert.equal(e.summerEvent.attrs['aria-pressed'],'false');
  e.submit.click();assert.equal(e.naming.hidden,false);assert.equal(e.summerPreview.hidden,true);e.no.click();
  await readRound();e.joinSummer.click();assert.equal(e.hatEvent.attrs['aria-pressed'],'false');
  await readRound();e.leaveSummer.click();e.submit.click();
  assert.equal(e.springOpt.hidden,false);assert.equal(e.summerPreview.hidden,true);
  e.yes.click();assert.equal(calls.at(-1).url,'/api/paint/action');
  assert.deepEqual(clone(calls.at(-1).body.content),art);assert.equal(calls.at(-1).body.topic,undefined);
});

test('清凉夏天 · 确认后只投一张，断线核对原票，待审画不登普通墙或更新任务',async()=>{
  const {e,calls,readRound,draw,reply,fail}=setup();
  draw();await readRound();e.joinSummer.click();e.submit.click();e.no.click();assert.equal(calls.length,1);
  e.submit.click();e.yes.click();e.yes.click();await tick();
  assert.equal(calls.length,2);const q=calls[1];assert.equal(q.url,'/api/summer-design/action');
  assert.equal(q.method,'POST');assert.equal(q.adoptProfile,false);
  const requestId=q.body.requestId;
  assert.match(requestId,/^[0-9a-f]{32}$/);
  assert.deepEqual(clone(q.body),{action:'submit',owner:actor.account,server:actor.server,scene:actor.scene,
    version:0,ticket:'a'.repeat(32),period:current,confirmed:true,forReview:true,content:art,requestId});
  await fail();assert.match(e.notice.textContent,/未确认/);assert.equal(e.undo.disabled,false);
  draw();e.submit.click();assert.equal(e.check.hidden,true);assert.equal(calls.length,2);
  e.undo.click();e.submit.click();assert.equal(e.yes.textContent,'确认重试');e.yes.click();
  await tick();assert.deepEqual(calls[2].body,q.body);
  await reply(receipt(q.body,round('pending'),true));
  assert.match(e.notice.textContent,/原单/);assert.match(e.summerState.textContent,/待审核/);
  assert.equal(e.joinSummer.hidden,true);assert.equal(e.withdrawSummer.hidden,false);
  assert.equal(e.summerSketch.children.length,1);assert.equal(e.summerEvent.attrs['aria-pressed'],'false');
  e.back.click();assert.equal(e.submit.textContent,'投稿到展示墙');assert.equal(e.undo.disabled,false);
  assert.equal(e.summerSketch.children.length,0);
});

test('清凉夏天 · 拒绝错误期、别人的回单、变更的笔迹或多余资料，断线后刷新查到原稿',async()=>{
  const {e,calls,readRound,draw,reply}=setup();
  for(const change of [{period:old},{voteAt:current+12*day},{account:'other'},{server:9},{scene:'book'}]){
    await readRound({...round(),...change});assert.equal(e.summer.hidden,true);
  }
  draw();await readRound();e.joinSummer.click();
  for(const change of ['owner','ticket','content','profile','id']){
    e.submit.click();e.yes.click();await tick();
    const b=calls.at(-1).body,d=receipt(b,round('pending'));
    if(change==='owner')d.receipt.owner='other';
    if(change==='ticket')d.receipt.ticket='c'.repeat(32);
    if(change==='content')d.summerDesign.mine.art=[['#382910',5,30,27]];
    if(change==='profile')d.profile=actor;
    if(change==='id')d.receipt.id=other;
    await reply(d);assert.match(e.notice.textContent,/未核对/);
    assert.equal(e.paper.hidden,false);assert.equal(e.undo.disabled,false);
  }
  const writes=calls.filter(c=>c.body?.confirmed);
  assert.equal(new Set(writes.map(c=>c.body.requestId)).size,1);
  await readRound(round('pending'));assert.equal(e.retrySummer.hidden,true);assert.equal(e.joinSummer.hidden,true);
});

test('清凉夏天 · 往届按期读取，公布后可撤回画作，取消不写、错单可重试，保留并列名次',async()=>{
  const {e,calls,readRound,draw,reply}=setup();
  draw();await readRound();assert.equal(e.summerYear.children.length,2);
  e.summerYear.value=String(old);e.summerYear.onchange();
  const v=round('approved','result',old);v.winners=2;v.best=3;
  for(const row of [v.mine,...v.rows]){row.votes=3;row.rank=1;}
  await reply({summerDesign:v});
  assert.deepEqual(clone(calls.at(-1).body),{action:'read',period:old,page:1});
  assert.match(e.summerState.textContent,/本机并列第一/);assert.equal(e.joinSummer.hidden,true);
  assert.match(html,/2013 年冠军「飞翔的茶杯」编号 40034/);
  assert.match(html,/心情面包机 → 推推勋章 → 推推话题 → 清凉夏天/);
  e.withdrawSummer.click();assert.match(e.checkNote.textContent,/2025 年.*作废.*原榜保留/);
  e.no.click();assert.equal(calls.length,2);
  e.withdrawSummer.click();e.yes.click();await tick();
  const b=calls.at(-1).body;
  assert.equal(b.action,'withdraw');assert.equal(b.id,id);assert.equal(b.period,old);
  assert.equal(b.content,undefined);assert.equal(b.confirmed,true);assert.equal(b.version,2);
  const out=round('withdrawn','result',old);out.winners=2;out.best=3;
  out.mine.votes=3;out.mine.rank=1;out.version=3;out.ticket='d'.repeat(32);
  const wrong=receipt(b,out);wrong.receipt.id=other;await reply(wrong);
  assert.equal(e.retrySummer.hidden,false);assert.match(e.summerState.textContent,/本机并列第一/);
  e.retrySummer.click();e.yes.click();await reply(receipt(b,out,true));
  assert.deepEqual(calls.at(-1).body,b);assert.equal(e.summerSketch.children.length,0);
  assert.match(e.summerState.textContent,/已撤回/);assert.match(e.summerNote.textContent,/原榜保留.*并列第一/);
  assert.equal(e.withdrawSummer.hidden,true);assert.equal(e.joinSummer.hidden,true);
  e.back.click();assert.equal(e.undo.disabled,false);
});

test('清凉夏天 · 截稿时只刷新，退稿和撤回不退名额，投票限推推，待审和零票不冒充冠军',async()=>{
  const {e,calls,fail,readRound,draw,reply}=setup();
  draw();await readRound();e.joinSummer.click();e.submit.click();e.yes.click();await fail('SUMMER_DESIGN_STALE');
  e.submit.click();assert.equal(e.check.hidden,true);assert.equal(calls.length,2);
  await readRound(round(null,'vote'));assert.equal(e.summerVoting.attrs['aria-current'],'step');
  assert.equal(e.joinSummer.hidden,true);assert.equal(e.withdrawSummer.hidden,true);
  for(const [v,label] of [[round('rejected'),'已退稿'],[round('withdrawn'),'已撤回'],
    [round('approved','vote'),'展出中'],[round('pending','result'),'未参评'],[round('approved','result'),'未入榜']]){
    e.refreshSummer.click();await reply({summerDesign:v});
    assert.ok(e.summerState.textContent.includes(label));assert.equal(e.joinSummer.hidden,true);
    assert.equal(e.withdrawSummer.hidden,!v.mine.art);
  }
  assert.equal(calls.filter(r=>r.body?.confirmed).length,1);
});

test('清凉夏天 · 换站、换人、离开画室或关闭后不发旧稿，不接受迟到回执',async()=>{
  for(const action of ['server','account','scene','pagehide']){
    const {e,calls,readRound,draw,reply,host,owner,events}=setup();
    draw();await readRound();e.joinSummer.click();e.submit.click();
    if(action==='server')owner.server=4;
    if(action==='account')owner.account='other';
    e.yes.click();await tick();
    if(action==='server'||action==='account'){assert.equal(calls.length,1);continue;}
    const q=calls.at(-1);
    if(action==='scene')host.BoxScenes.current='book';
    else {events.pagehide();assert.equal(q.signal.aborted,true);}
    await reply(receipt(q.body,round('pending')));
    assert.equal(e.summer.hidden,true);assert.equal(e.summerSketch.children.length,0);
    assert.doesNotMatch(e.notice.textContent,/投稿成功/);
  }
});

test('清凉夏天 · 感恩、十月与夏日互切保留原笔迹，确认后只进入夏日评审箱',async()=>{
  const {e,calls,readRound,draw,reply}=setup();
  const a=Date.UTC(2012,9,25)-28800000,b=Date.UTC(2012,9,11)-28800000;
  const thanks={start:a,end:a+14*day,resultsAt:a+20*day+60000,hatAt:a+28*day,next:a+28*day,annual:true};
  const oct={marker:'【参赛】',start:b,end:b+7*day,annual:true,next:b+10*day,awardsAt:b+9*day+70200000,
    station:33,prop:'princessWand',quantity:1,coins:1000,localAmounts:true};
  draw();
  for(const [event,payload,key,label] of [['thanksEvent',{round:thanks,serverTime:a},'joinThanks','感恩盒帽'],
      ['princessEvent',{contest:oct,serverTime:b},'joinPrincess','十月画赛']]){
    await readRound();e.joinSummer.click();
    e[event].click();await reply({...actor,channel:'paint',...payload});e[key].click();
    assert.equal(e.summerEvent.attrs['aria-pressed'],'false');assert.ok(e.submit.textContent.includes(label));
    e.submit.click();assert.equal(e.summerPreview.hidden,true);e.no.click();
  }
  await readRound();e.joinSummer.click();e.submit.click();e.yes.click();await tick();
  const bdy=calls.at(-1).body;assert.equal(bdy.action,'submit');assert.deepEqual(clone(bdy.content),art);
  assert.equal(calls.filter(r=>r.body?.action==='submit').length,1);
  await reply(receipt(bdy,round('pending')));assert.match(e.notice.textContent,/投稿成功/);
  e.withdrawSummer.click();e.yes.click();await tick();
  await reply(receipt(calls.at(-1).body,round('withdrawn')));
  assert.match(e.notice.textContent,/已撤回/);assert.equal(e.joinSummer.hidden,true);
  e.leaveSummer.click();assert.equal(e.undo.disabled,false);
});

test('清凉夏天 · 身份变化立即关掉撤回预览和私人笔迹，迟点确认无效',async()=>{
  const {e,calls,readRound,owner,events}=setup();
  await readRound(round('pending'));e.withdrawSummer.click();
  assert.equal(e.summerPreview.children.length,1);owner.account='other';events['box:profile']();
  assert.equal(e.summerPreview.children.length,0);assert.equal(e.summerSketch.children.length,0);
  assert.equal(e.summer.hidden,true);assert.equal(e.check.hidden,true);
  e.yes.click();await tick();assert.equal(calls.length,1);
});

test('清凉夏天 · 从实际投稿、主持人审核、推推投票到公布后下架、往期回看',async()=>{
 const {createSummerDesign}=await import('../server/summer-design.mjs');
 const {reviewSummerStore}=await import('../scripts/review-summer-design.mjs');
 const {DatabaseSync}=require("node:sqlite");
 const db=new DatabaseSync(":memory:");
 try{
   db.exec("CREATE TABLE users(account TEXT PRIMARY KEY); CREATE TABLE social_blocks(actor TEXT,target TEXT,PRIMARY KEY(actor,target));");
   const voter='7300002',ctx={sessionId:'memory'};
   for(const account of [actor.account,voter])db.prepare("INSERT INTO users VALUES(?)").run(account);
   let now=current;
   const service=createSummerDesign({db,now:()=>now,requireProfile:a=>({...actor,account:a}),getLiveActor:a=>({...actor,account:a}),assertCanSpeak(){},
    transaction(fn){db.exec('BEGIN');try{let x=fn();db.exec('COMMIT');return x;}catch(error){db.exec('ROLLBACK');throw error;}}});
   const {e,calls,reply,draw,fail}=setup();
   async function dispatch(){
    await tick();const call=calls.at(-1);
    return call.body?service.summerDesignAction(actor.account,call.body,ctx):service.getSummerDesign(actor.account,ctx);
   }
   const send=async()=>reply(await dispatch());
   draw();e.summerEvent.click();await send();e.joinSummer.click();e.submit.click();e.yes.click();
   const first=await dispatch();await fail();
   e.submit.click();e.yes.click();await send();assert.match(e.notice.textContent,/原单/);
   reviewSummerStore(db,'approve',[first.receipt.id],()=>now);e.refreshSummer.click();await send();
   assert.match(e.summerState.textContent,/已通过/);
   now+=14*day;
   const {ticket,version,scene,server}=service.getSummerDesign(voter,ctx).summerDesign;
   service.summerDesignAction(voter,{owner:voter,ticket,version,scene,server,period:current,action:'vote',requestId:'memoryvotingtest',confirmed:true,id:first.receipt.id},ctx);
   e.refreshSummer.click();await send();assert.match(e.summerNote.textContent,/1 票/);
   now+=21*day;e.refreshSummer.click();await send();assert.match(e.summerState.textContent,/本机第 1 名/);
   e.withdrawSummer.click();e.yes.click();await send();assert.match(e.summerNote.textContent,/原榜保留/);
   now=start(2027);e.refreshSummer.click();await send();assert.equal(e.joinSummer.hidden,false);
   e.summerYear.value=String(current);e.summerYear.onchange();await send();assert.match(e.summerState.textContent,/已撤回/);
 }finally{db.close();}
});
