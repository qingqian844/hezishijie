const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path'),{randomUUID}=require('node:crypto');
const source=fs.readFileSync(path.resolve(__dirname,'../public/legacy/local-spirit-learning.js'),'utf8');
const clone=x=>JSON.parse(JSON.stringify(x)),flush=async()=>{for(let i=0;i<15;i++)await Promise.resolve();};
class Element{constructor(tag){this.tagName=tag;this.children=[];this.listeners={};this.textContent='';this.className='';this.disabled=false;this.attributes={};}append(...nodes){nodes.forEach(n=>{this.children.push(n);n.parent=this;});}remove(){if(this.parent)this.parent.children=this.parent.children.filter(n=>n!==this);}replaceChildren(...nodes){this.children=[];this.append(...nodes);}setAttribute(k,v){this.attributes[k]=String(v);}getAttribute(k){return this.attributes[k]??null;}addEventListener(k,fn){(this.listeners[k]??=[]).push(fn);}}
function fixture(){
 let profile={account:'7100001',revision:1,coins:3000},next=null,sequence=0;const calls=[],adopts=[],events={},timeouts=new Map(),intervals=new Map(),app=new Element('main'),guides={opened:0};
 let result={profile:clone(profile),serverTime:2000000,spiritLearning:{completed:0,claimed:false,canClaim:false,sessions:[]}};
 const BoxAPI={getProfile:()=>profile,adopt:p=>{profile=clone(p);adopts.push(clone(p));for(const fn of events['box:profile']||[])fn({detail:p});},request:async(url,options={})=>{calls.push({url,options:clone(options)});if(next){const fn=next;next=null;return fn(url,options);}return clone(result);}};
 const root={BoxAPI,crypto:{randomUUID},addEventListener:(e,fn)=>(events[e]??=[]).push(fn),BoxCompanions:{openGuide(){guides.opened++;}}};
 vm.runInNewContext(source,{window:root,document:{body:app,getElementById:()=>app,createElement:t=>new Element(t)},console,Map,Set,setTimeout:fn=>{timeouts.set(++sequence,fn);return sequence;},clearTimeout:id=>timeouts.delete(id),setInterval:fn=>{intervals.set(++sequence,fn);return sequence;},clearInterval:id=>intervals.delete(id)});const api=root.BoxSpiritLearning;api.init({profile});
 const flat=(el=app)=>[el,...el.children.flatMap(n=>flat(n))];
 return {api,calls,adopts,events,app,timeouts,intervals,flat,guides,get result(){return result;},set result(v){result=v;},reply:fn=>next=fn,button:label=>flat().find(e=>e.tagName==='button'&&e.textContent===label),emit(name){for(const fn of events[name]||[])fn({});},account(a){profile=a?{account:a,revision:1,coins:3000}:null;for(const fn of events['box:profile']||[])fn({detail:profile});},tick(){const list=[...timeouts.entries()];timeouts.clear();list.forEach(([,fn])=>fn());}};
}
test('reopening creates a fresh read and an old finally cannot clear the new in-flight read',async()=>{const x=fixture();let old,fresh;x.reply(()=>new Promise(r=>old=r));x.api.open();x.api.close();x.reply(()=>new Promise(r=>fresh=r));x.api.open();assert.equal(x.calls.length,2);old(clone(x.result));await flush();x.api.read();assert.equal(x.calls.length,2);fresh(clone(x.result));await flush();assert.equal(x.api.visible,true);assert.equal(x.intervals.size,1);});
test('rapid tutorial actions queue behind begin and a failed middle step retries before later indices',async()=>{const x=fixture();let start;x.reply(()=>new Promise(r=>start=r));x.api.begin('bag');x.api.step('bag',1);x.api.step('bag',2);assert.equal(x.calls.length,1);x.reply(()=>{throw Error('offline');});start({...clone(x.result),sessionId:'lesson-session'});await flush();assert.deepEqual(x.calls.filter(c=>c.options.body?.action==='step').map(c=>c.options.body.index),[1]);assert.equal(x.timeouts.size,1);x.tick();await flush();assert.deepEqual(x.calls.filter(c=>c.options.body?.action==='step').map(c=>c.options.body.index),[1,1,2]);assert.equal(x.timeouts.size,0);});
test('begin resumption uses the saved server step and never needs to replay old clicks',async()=>{const x=fixture();x.result={...x.result,sessionId:'resume-id',spiritLearning:{...x.result.spiritLearning,sessions:[{id:'resume-id',lesson:'bag',step:3}]}};x.api.begin('bag');x.api.step('bag',1);x.api.step('bag',2);x.api.step('bag',3);x.api.step('bag',4);await flush();assert.deepEqual(x.calls.filter(c=>c.options.body?.action==='step').map(c=>c.options.body.index),[4]);});
test('leaving a scene cancels retries and rejects late tutorial responses before profile adoption',async()=>{const x=fixture();x.result.sessionId='scene-session';x.api.begin('hatch');await flush();const count=x.adopts.length;let resolve;x.reply(()=>new Promise(r=>resolve=r));x.api.step('hatch',1);x.emit('box:scenechanged');resolve({...clone(x.result),profile:{account:'7100001',revision:3,coins:9999}});await flush();assert.equal(x.adopts.length,count);assert.equal(x.timeouts.size,0);x.api.step('hatch',2);assert.equal(x.calls.length,2);});
test('polling during claim cannot enable a second claim and the original nonce is retained on failure',async()=>{const x=fixture();x.result.spiritLearning={...x.result.spiritLearning,completed:1,canClaim:true};x.api.open();await flush();let reject;x.reply(()=>new Promise((_,r)=>reject=r));const first=x.api.claimReward();await x.api.read();assert.equal(x.button('正在领取……').disabled,true);assert.equal(await x.api.claimReward(),false);const nonce=x.calls.find(c=>c.options.body?.action==='claim').options.body.requestId;reject(Error('offline'));await first;assert.equal(x.button('完成任务').disabled,false);await x.api.claimReward();const claims=x.calls.filter(c=>c.options.body?.action==='claim');assert.equal(claims.length,2);assert.equal(claims[1].options.body.requestId,nonce);});
test('older read cannot rewind claimed state after claim receipt arrives',async()=>{const x=fixture();x.result.spiritLearning={...x.result.spiritLearning,completed:1,canClaim:true};x.api.open();await flush();let read;x.reply(()=>new Promise(r=>read=r));const pending=x.api.read();const old=clone(x.result);x.result={...x.result,profile:{account:'7100001',revision:2,coins:3100},serverTime:2000001,spiritLearning:{...x.result.spiritLearning,claimed:true,canClaim:false},message:'已领取'};await x.api.claimReward();read(old);await pending;assert.equal(x.button('已经领取').disabled,true);assert.equal(x.adopts.at(-1).coins,3100);});
test('same-time replies still cannot turn claimed state back to unclaimed',async()=>{const x=fixture();x.result.spiritLearning={...x.result.spiritLearning,completed:1,claimed:true,canClaim:false};x.api.open();await flush();x.result.spiritLearning={...x.result.spiritLearning,completed:0,claimed:false,canClaim:true};await x.api.read();assert.equal(x.button('已经领取').disabled,true);assert.ok(x.flat().some(e=>e.textContent==='已完成 1/1'));});
test('closing a pending claim keeps panel closed while same-account receipt updates the real profile',async()=>{const x=fixture();x.result.spiritLearning.canClaim=true;x.api.open();await flush();let resolve;x.reply(()=>new Promise(r=>resolve=r));const pending=x.api.claimReward();x.api.close();resolve({...clone(x.result),profile:{account:'7100001',revision:2,coins:3100},spiritLearning:{...x.result.spiritLearning,claimed:true,canClaim:false}});assert.equal(await pending,true);assert.equal(x.api.visible,false);assert.equal(x.adopts.at(-1).coins,3100);assert.equal(x.intervals.size,0);});
test('account change rejects pending claim/tutorial and cannot reuse its nonce or old profile fallback',async()=>{const x=fixture();x.result.spiritLearning.canClaim=true;x.api.open();await flush();let resolve;x.reply(()=>new Promise(r=>resolve=r));const pending=x.api.claimReward();const oldId=x.calls.at(-1).options.body.requestId;x.account('7100002');resolve({...clone(x.result),profile:{account:'7100001',revision:2,coins:3100}});assert.equal(await pending,false);x.result={...x.result,profile:{account:'7100002',revision:1,coins:3000}};x.api.open();await flush();await x.api.claimReward();assert.notEqual(x.calls.at(-1).options.body.requestId,oldId);x.account(null);const count=x.calls.length;x.api.open();x.api.begin('hatch');assert.equal(x.calls.length,count);});
test('repeated init binds only one lifecycle handler and pagehide clears polling/retry resources',async()=>{const x=fixture();x.api.init({});x.api.init({});assert.equal(x.events['box:profile'].length,1);x.api.open();await flush();x.reply(()=>{throw Error('offline');});x.api.begin('battle');await flush();assert.equal(x.timeouts.size,1);x.emit('pagehide');assert.equal(x.timeouts.size,0);assert.equal(x.intervals.size,0);assert.equal(x.api.visible,false);});

test('course has one visible label, actual server progress and a working guide entry without a reward write',async()=>{
 const x=fixture();x.api.open();await flush();assert.equal(x.flat().filter(e=>e.textContent==='观看1个精灵动画').length,1);assert.ok(x.flat().some(e=>e.textContent==='已完成 0/1'));
 x.result={...x.result,serverTime:2000001,spiritLearning:{...x.result.spiritLearning,completed:1,canClaim:true}};await x.api.read();assert.equal(x.flat().filter(e=>e.textContent==='观看1个精灵动画').length,1);assert.ok(x.flat().some(e=>e.textContent==='已完成 1/1'));
 const lesson=x.flat().find(e=>e.className==='spirit-learning-lesson');assert.equal(lesson.getAttribute('aria-label'),'观看1个精灵动画');lesson.listeners.click[0]({stopPropagation(){}});assert.equal(x.guides.opened,1);assert.equal(x.api.visible,false);assert.equal(x.calls.filter(c=>c.options.method==='POST').length,0);
});

test('native-looking close retains a meaningful accessible name and clears the actual window and polling',async()=>{
 const x=fixture();x.api.open();await flush();const dismiss=x.flat().find(e=>e.className==='spirit-learning-close');assert.equal(dismiss.getAttribute('aria-label'),'关闭精灵任务');assert.equal(dismiss.title,'关闭精灵任务');dismiss.listeners.click[0]({stopPropagation(){}});assert.equal(x.api.visible,false);assert.equal(x.intervals.size,0);assert.equal(x.calls.filter(c=>c.options.method==='POST').length,0);
});

test('displayed icons and board are installed PNGs with provenance, and the pink bottle is a usable reward',async()=>{
 const x=fixture();x.api.open();await flush();const images=x.flat().filter(e=>e.tagName==='img');assert.equal(images.length,3);
 const folder=path.resolve(__dirname,'../public/legacy/UI/spirit-learning'),metadata=JSON.parse(fs.readFileSync(path.join(folder,'provenance.json'),'utf8'));
 for(const file of ['task-board-v1.png',...images.map(e=>path.basename(e.src))]){const data=fs.readFileSync(path.join(folder,file));assert.deepEqual([...data.subarray(0,8)],[137,80,78,71,13,10,26,10]);const record=metadata.outputs.find(r=>r.path===file);assert.ok(record);assert.equal(require('node:crypto').createHash('sha256').update(data).digest('hex'),record.sha256);}
 assert.ok(images.every(e=>e.src.startsWith('/legacy/UI/spirit-learning/')));assert.ok(x.flat().some(e=>e.textContent.includes('精灵活力瓶可在精灵背包或战斗中使用')));assert.equal(images.find(e=>e.alt==='精灵活力瓶').src,'/legacy/UI/spirit-learning/pink-bottle-native-v1.png');
 // The GitHub distribution contains installed art and its provenance, not
 // the full Flash export. Compare bytes as well when the export is present.
 const installed=fs.readFileSync(path.join(folder,'pink-bottle-native-v1.png'));
 assert.equal(require('node:crypto').createHash('sha256').update(installed).digest('hex'),metadata.nativeSource.sha256);
 if(fs.existsSync(metadata.nativeSource.path))assert.deepEqual(installed,fs.readFileSync(metadata.nativeSource.path));
 assert.equal(x.calls.filter(c=>c.options.method==='POST').length,0);
});

test('final lesson acknowledgement waits for the clock, settles once, and clears reward art on exit',async()=>{
 const x=fixture(),session={lesson:'bag',id:'bag-id',step:4,total:5,paid:false,readyAt:2012000};
 x.result={...x.result,sessionId:session.id,spiritLearning:{...x.result.spiritLearning,sessions:[session]}};
 x.api.begin('bag');await flush();
 session.step=5;x.api.step('bag',5);await flush();
 assert.deepEqual(x.calls.map(c=>c.options.body.action),['begin','step']);
 assert.equal(x.timeouts.size,1);
 x.result={...x.result,serverTime:2013000,receipt:{lesson:'bag',receiptId:'abc',coins:100,items:[{id:'leaf',name:'青草露',count:3},{id:'spring',name:'蓝泉水',count:3}]}};
 session.paid=true;x.tick();await flush();
 assert.equal(x.calls.at(-1).options.body.action,'finish');
 assert.equal(x.calls.at(-1).options.body.sessionId,'bag-id');
 assert.equal(x.flat().filter(e=>e.textContent==='+3').length,2);
 assert.equal(x.api.unpaid('bag'),undefined);
 x.api.step('bag',5);await flush();assert.equal(x.calls.length,3);
 x.emit('box:scenechanged');assert.equal(x.timeouts.size,0);assert.equal(x.flat().length,1);
});
test('an earlier unpaid course is read-only until explicit recovery, and a retry receipt never celebrates twice',async()=>{
 const x=fixture(),session={id:'old-id',lesson:'battle',step:5,total:5,paid:false,readyAt:1999999,completed:true};
 x.result={...x.result,sessionId:session.id,spiritLearning:{...x.result.spiritLearning,sessions:[session]}};
 await x.api.read();assert.equal(x.api.unpaid('battle').id,session.id);
 assert.ok(x.calls.every(c=>!c.options.body));
 x.result.receipt={lesson:'battle',receiptId:'old',coins:100};x.result.replayed=true;
 x.api.collect('battle');await flush();
 assert.deepEqual(x.calls.slice(1).map(c=>c.options.body.action),['begin','finish']);
 assert.equal(x.api.unpaid('battle'),undefined);assert.equal(x.flat().length,1);
});
test('scene exit discards a scheduled lesson payout',async()=>{
 const x=fixture(),session={lesson:'hatch',id:'id',step:10,total:10,readyAt:2012000};
 x.result={...x.result,sessionId:'id',spiritLearning:{...x.result.spiritLearning,sessions:[session]}};
 x.api.begin('hatch');x.api.step('hatch',10);await flush();
 assert.equal(x.timeouts.size,1);
 x.emit('box:scenechanged');x.tick();await flush();
 assert.equal(x.calls.length,1);assert.equal(x.timeouts.size,0);
});
