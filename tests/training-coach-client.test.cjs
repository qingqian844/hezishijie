const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm');
const {readFileSync}=require('node:fs'),{join}=require('node:path'),{randomUUID}=require('node:crypto');
const {dom,settle,clone}=require('./helpers/auth-kunta-fixture.cjs');
const files=name=>readFileSync(join(__dirname,'../public/legacy/canvas/yinwei',name),'utf8');
const room='meditationRoom',owner='7651431',target='7651432',hour=3600000;
const start=Date.parse('2026-08-18T23:30:00+08:00');
const seat='held-'+randomUUID(),ticket='d'.repeat(32);
function training({storage=new Map(),server=1,search='',account=owner,initial}={}){
 const {Events,document,Element}=dom(),root=new Events(),host=new Events();
 const requests=[],adopted=[],trips=[];
 const p=initial||{account,server,scene:room,name:'青松',coins:2600,revision:15};
 const at=id=>document.getElementById(id);
 for(const id of ['dojo','actor','courses','tools','message','rank','close','popup','coachBook']){
  const e=new Element(id==='coachBook'?'dialog':'div');e.id=id;
  (id==='coachBook'?document.body:at('dojo')||document.body).append(e);
 }
 const book=at('coachBook');
 book.showModal=()=>book.open=true;book.close=()=>book.open=false;
 let elapsed=0,tick;
 host.BoxAPI={getProfile:()=>p,request:(url,options)=>new Promise((resolve,reject)=>requests.push({url,options,resolve,reject})),
  adopt:next=>{adopted.push(next);Object.assign(p,next);host.emit('box:profile');}};
 host.BoxOnline={ready:true,room:{scene:room,server,owner:account},sceneEpoch:'one'};
 host.BoxGame={openYinweiFrame:(...args)=>trips.push(args)};
 host.dispatchEvent=e=>host.emit(e.type,e);host.postMessage=()=>{};
 Object.assign(root,{parent:host,window:root,document,AbortController,location:{search,origin:'http://localhost'},
  performance:{now:()=>elapsed},crypto:{randomUUID},setInterval:fn=>(tick=fn,1),clearInterval:()=>{tick=null;},
  sessionStorage:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)}});
 vm.runInNewContext(files('training-coach.js')+'\n'+files('training.js'),root);
 const last=()=>requests.at(-1),find=label=>document.body.querySelectorAll('button')
   .find(el=>el.getAttribute('aria-label')===label||el.textContent===label);
 function click(label){
  const b=find(label);assert.ok(b&&!b.disabled,'未找到 '+label+' '+book.textContent);b.click();return b;
 }
 const reply=async(value,q=last())=>{q.resolve(clone(value));await settle();};
 const fail=async(code,status)=>{last().reject(Object.assign(Error('断线'),{code,status}));await settle();};
 function demo(labels=['弓步','展臂','收势']){
  click('示范给 竹影 '+target);
  labels.forEach(click);click('核对本节');
 }
 return {book,host,root,document,storage,trips,requests,adopted,at,p,last,find,click,reply,fail,demo,advance:ms=>{elapsed+=ms;tick?.();}};
}
async function packet({kind='ready',courseId=1,old=false}={}){
 const {dojoView}=await import('../server/kunta-dojo.mjs');
 const dojo=dojoView({},{coins:2600,inventory:{items:[]}},start);
 const job=kind==='idle'?null:{id:'night-1',courseId,startedAt:start,endsAt:start+dojo.courses[courseId-1].minutes*60000};
 dojo.active=job;dojo.unlocked=[1,2,3];if(old)dojo.meditating=true;
 const kunta={account:owner,revision:7,level:31,secretOrders:25,dojo,busy:kind==='busy'};
 const coach={state:kind,trainingId:job?.id??null,courseId:job?.courseId??null,endsAt:job?.endsAt??null,last:null};
 const s={name:'竹影',account:target,level:1,apprenticeship:true,seat,coach:{ticket:kind==='ready'?ticket:null,receipt:null}};
 return {kunta,serverTime:kind==='ended'?job.endsAt:start,visit:{venue:{account:owner,kunta:{account:owner},coach,
  students:[s,{account:'7651433',name:'今日留名',level:4}]}}};
}
async function enter(e,v){
 await e.reply({kunta:v.kunta,serverTime:v.serverTime});
 if(!e.book.open)e.click('训练徒弟');
 assert.equal(e.last().url,'/api/kunta/sparring?target='+owner);assert.equal(e.last().options.adoptProfile,false);
 await e.reply(v);
}
const result=(body,kind='xp',amount=3,replayed=false)=>({
 coach:{...body,at:start+5,endsAt:start+hour,courseId:1,popularityAdded:1,reward:{kind,amount}},
 serverTime:start+10,replayed,...(kind==='coins'&&!replayed&&{profile:{account:owner,server:1,scene:room,coins:2610,revision:16}})
});

test('师门与训练册双向可达，正式徒弟和原有奖励入口并存，无徒弟时不能代选今日留名',async()=>{
 const {setup,canonical}=require('./helpers/tower-client-fixture.cjs');
 const s=setup({script:'canvas/yinwei/sparring.js',appId:'sparring',account:owner,scene:room,search:'?school=1'});
 const trips=[];s.host.BoxGame={openYinweiFrame:(...args)=>trips.push(args)};
 const kunta=await canonical({account:owner});kunta.dojo={};
 const venue={account:owner,kunta:{account:owner},level:1,name:'青松',students:[],
  rewards:{unit:10,xp:0,past:0,paid:0,available:0},school:{limit:4,reason:'unavailable',used:0},canRecruit:false};
 s.ack(s.requests[0],{kunta,serverTime:start,visit:{day:1,resetAt:start+hour,limit:6,cost:5,history:[],venue,
  roster:{members:[],page:1,pages:1,tab:'recommended'}}});await settle();
 assert.ok(s.button('师父奖励'));assert.ok(s.button('去收徒'));s.button('训练徒弟').click();
 assert.deepEqual(trips,[['canvas/yinwei/training.html?view=coach','太极鼓 · 训练徒弟',room]]);
 const e=training({search:'?view=coach'}),v=await packet();v.visit.venue.students.shift();
 await enter(e,v);assert.match(e.book.textContent,/还没有正式徒弟/);assert.ok(!e.book.textContent.includes('7651433'));
 e.click('我的师门');assert.deepEqual(e.trips,[['canvas/yinwei/sparring.html?school=1','我的师门',room]]);
});
test('旧打坐、空闲、收功、战斗、错站或旧后端均不出示范票',async()=>{
 for(const kind of ['idle','ended','busy']){
  const e=training();await enter(e,await packet({kind,old:kind==='idle'}));
  assert.ok(e.find('示范给 竹影 '+target).disabled);assert.equal(e.requests.length,2);
  e.click('回训练册');if(kind==='idle')assert.ok(e.find('拉筋练骨 · 去收功'));
  if(kind==='ended')assert.ok(e.find('拉筋练骨 · 领取奖励'));
 }
 const e=training(),v=await packet();delete v.visit.venue.coach;await enter(e,v);
 assert.match(e.book.textContent,/新版/);e.host.BoxOnline.room.server=10;e.click('重读师门');
 assert.equal(e.requests.length,2);assert.match(e.book.textContent,/站台/);
});
test('正式四席同名按盒号区分，三招点错可重做，取消和回退不提交，最后确认防双按',async()=>{
 const e=training(),v=await packet();
 for(const i of [4,5,6])v.visit.venue.students.push({...v.visit.venue.students[0],account:'765143'+i,seat:'held-'+randomUUID(),
  coach:{ticket:String(i).repeat(32),receipt:null}});
 await enter(e,v);assert.match(e.book.textContent,/正式徒弟.*4 \/ 4/);assert.doesNotMatch(e.book.textContent,/7651433/);
 assert.match(e.book.textContent,/2026\/08\/19 00:30:00/);
 e.click('示范给 竹影 7651434');e.click('收势');assert.match(e.book.textContent,/下一招是「弓步」/);
 assert.equal(e.find('核对本节').disabled,true);e.click('弓步');e.click('重做示范');e.click('改选徒弟');
 e.demo();e.click('取消');assert.equal(e.requests.length,2);e.demo();
 const button=e.click('确认带徒');button.click();assert.equal(e.requests.length,3);
 const q=e.last(),body=clone(q.options.body);assert.equal(q.url,'/api/kunta/action');assert.equal(q.options.method,'POST');
 assert.equal(q.options.adoptProfile,false);assert.deepEqual(body,{action:'coachPupil',owner,target,server:1,seat,ticket,
  trainingId:'night-1',confirmed:true,requestId:body.requestId});
 assert.equal(e.storage.size,1);assert.ok(![...e.storage.values()][0].includes(ticket));
 await e.reply(result(body,'coins',10));assert.equal(e.storage.size,0);assert.equal(e.adopted.length,1);
 assert.equal(e.p.coins,2610);assert.match(e.book.textContent,/带徒完成.*人气 \+1.*师父.*盒币 \+10/);
 e.click('回训练册');assert.equal(e.last().url,'/api/kunta');
});
test('三课各有示范。减时通知、改师门、换场次、断线及到点均不可凭旧确认写入',async()=>{
 for(const [i,moves] of [['1',['弓步','展臂','收势']],['2',['翻页','诵读','合卷']],['3',['洒水','扫尘','收帚']]]){
  const e=training(),v=await packet({courseId:+i});await enter(e,v);e.demo(moves);
  const button=e.find('确认带徒'),n=e.requests.length;
  if(i==='1')e.host.emit('box:kunta-updated',{detail:{account:owner,revision:8}});
  if(i==='2')e.host.emit('box:dojo-changed',{detail:{account:owner}});
  if(i==='3')e.host.BoxOnline.sceneEpoch='two';
  button.click();assert.ok(!e.find('确认带徒'));assert.equal(e.storage.size,0);
  assert.ok(e.requests.slice(n).every(row=>!row.options.body));
 }
 const x=training();await enter(x,await packet());x.demo();x.advance(hour-1);assert.match(x.book.textContent,/00:00:01/);
 x.advance(1);assert.match(x.book.textContent,/已到收功时间/);assert.ok(!x.find('确认带徒'));assert.equal(x.requests.length,2);
 const e=training();await enter(e,await packet());e.demo();e.click('确认带徒');await e.fail('KUNTA_COACH_STALE',409);
 assert.match(e.book.textContent,/重新示范/);assert.equal(e.storage.size,0);assert.ok(!e.find('确认带徒'));
});
test('丢回复后跨站重开仅查旧单，同单核对不冒充本场，离门后不再查询徒弟信息',async()=>{
 const e=training(),v=await packet();await enter(e,v);e.demo();e.click('确认带徒');
 const pending=e.last(),body=clone(pending.options.body);e.root.emit('pagehide');assert.equal(pending.options.signal.aborted,true);
 await e.reply(result(body,'coins',10));assert.equal(e.adopted.length,0);
 const x=training({storage:e.storage,server:8});const newer=await packet({kind:'idle'});
 await x.reply({kunta:newer.kunta,serverTime:start+hour});x.click('带徒核单');
 assert.equal(x.requests.length,1);x.click('核对原单');
 assert.deepEqual(clone(x.last().options.body),{action:'coachPupil',mode:'check',requestId:body.requestId});
 await x.reply(result(body,'coins',10,true));
 assert.match(x.book.textContent,/原单已核对.*第 1 站.*7651432.*盒币 \+10/);assert.doesNotMatch(x.book.textContent,/竹影/);
 assert.equal(x.storage.size,0);assert.equal(x.last().url,'/api/session');await x.reply({profile:{...x.p,revision:20,coins:2840}});
 assert.equal(x.p.coins,2840);assert.equal(x.requests.length,3);
});
test('查空、错单或异常回执均不补发，主动重读后才可另选',async()=>{
 const e=training();await enter(e,await packet());e.demo();e.click('确认带徒');
 const body=clone(e.last().options.body),bad=result(body,'coins',10);bad.coach.ticket='0'.repeat(32);
 await e.reply(bad);assert.equal(e.storage.size,1);assert.equal(e.adopted.length,0);
 for(const mutate of [r=>r.owner=target,r=>r.trainingId='other',r=>r.target='1234567',r=>r.endsAt--,
   r=>r.requestId=randomUUID(),r=>r.ticket='b'.repeat(32),r=>r.seat='held-'+randomUUID(),r=>r.popularityAdded=2,r=>r.reward.amount=4,r=>r.at=r.endsAt]){
  const data=result(body,'xp',3,true);mutate(data.coach);e.click('核对原单');await e.reply(data);
  assert.match(e.book.textContent,/回执不符/);assert.equal(e.storage.size,1);
 }
 e.click('核对原单');await e.reply({coach:null,replayed:false,serverTime:start+10});
 assert.match(e.book.textContent,/暂未查到/);assert.equal(e.storage.size,1);e.click('重读名单');assert.equal(e.storage.size,0);
 assert.equal(e.requests.filter(q=>q.options.body?.confirmed).length,1);await e.reply(await packet());
 assert.ok(e.find('示范给 竹影 '+target));
});
test('同场重收和后来督促仍看旧回执，封顶与无所得按实显示，不冲掉人气',async()=>{
 for(const [kind,amount,line] of [['xp',0,'隐卫经验 +0'],['xp',2,'隐卫经验 +2'],['none',0,'本节没有额外所得'],['bands',1,'橡皮筋 +1']]){
  const e=training(),v=await packet(),home=v.visit.venue,s=home.students[0];
  const r=result({action:'coachPupil',owner,target,server:8,trainingId:'night-1',confirmed:true,requestId:randomUUID(),
    ticket,seat:'held-'+randomUUID()},kind,amount).coach;
  home.coach.endsAt-=6000;v.kunta.dojo.active.endsAt-=6000;
  s.coach={receipt:r,ticket:null};home.coach.last=r;
  await enter(e,v);assert.ok(!e.find('示范给 竹影 '+target));
  e.click('看回执 竹影 '+target);assert.match(e.book.textContent,/本场带徒回执.*人气 \+1/);
  assert.ok(e.book.textContent.includes(line));assert.equal(e.requests.length,2);
 }
});
test('关闭和换角色时拒绝迟到的结果，触屏能点训练和回退',async()=>{
 const e=training();await enter(e,await packet());e.demo();e.click('确认带徒');const q=e.last();
 e.p.account='7891234';e.host.emit('box:profile');await e.reply(result(q.options.body,'coins',10));
 assert.equal(e.adopted.length,0);assert.equal(e.book.open,false);assert.equal(e.book.textContent,'');
 const css=files('training-coach.css');assert.match(css,/min-height:43px;touch-action:manipulation/);
 assert.match(css,/prefers-reduced-motion/);assert.doesNotMatch(files('training-coach.js'),/innerHTML|localStorage/);
});
test('首单币额与钱包不符时只查单，查回后读取实际余额，重读名单无需等余额返回',async()=>{
 const e=training();await enter(e,await packet());e.demo();e.click('确认带徒');
 const body=clone(e.last().options.body),bad=result(body,'coins',10);
 bad.profile.coins+=10;await e.reply(bad);assert.equal(e.adopted.length,0);
 e.click('核对原单');await e.reply(result(body,'coins',10,true));
 const wallet=e.last();assert.equal(wallet.url,'/api/session');e.click('重读师门');
 assert.equal(e.last().url,'/api/kunta/sparring?target='+owner);
 await e.reply({profile:{...e.p,coins:2680,revision:16}},wallet);
 assert.equal(e.adopted.length,0);assert.equal(e.requests.filter(q=>q.options.body?.confirmed).length,1);
});
test('网络未收到写入时核单不重发，手机返回与过期重开不会混用上次课',async()=>{
 const e=training();await enter(e,await packet());e.demo();e.click('确认带徒');await e.fail();
 assert.equal(e.storage.size,1);e.book.emit('cancel');assert.equal(e.book.open,false);
 assert.equal(e.last().url,'/api/kunta');
 const next=await packet({courseId:2});next.kunta.dojo.active.id=next.visit.venue.coach.trainingId='later';
 await e.reply({kunta:next.kunta,serverTime:next.serverTime});
 const n=e.requests.length;e.click('带徒核单');assert.equal(e.requests.length,n);
 e.click('核对原单');await e.reply({coach:null,replayed:false,serverTime:start+hour});
 e.click('重读名单');await e.reply(next);assert.match(e.book.textContent,/研读秘籍/);
 e.click('示范给 竹影 '+target);assert.ok(e.find('诵读'));assert.ok(!e.find('弓步'));
 e.root.emit('keydown',{key:'Escape'});assert.ok(e.book.open);assert.match(e.book.textContent,/正式徒弟/);
 assert.equal(e.requests.filter(q=>q.options.body?.confirmed).length,1);
});
