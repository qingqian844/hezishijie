const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const source=fs.readFileSync(path.join(__dirname,'../public/legacy/local-knowledge.js'),'utf8');
const settle=()=>new Promise(resolve=>setImmediate(resolve));
// Explicit test-only no-reward practice bank; production answers live on server.
const practiceQuestions=[{id:'andes',prompt:'世界最长的山脉是：',options:[{id:'A',text:'喜马拉雅山脉'},{id:'B',text:'安第斯山脉'}],answer:'B',explanation:'安第斯山脉是世界最长的陆地山脉。'},{id:'moon',prompt:'下面哪一个是地球的天然卫星？',options:[{id:'A',text:'太阳'},{id:'B',text:'月球'},{id:'C',text:'火星'}],answer:'B',explanation:'月球是地球的天然卫星。'}];
function setup(options={}){
 const descend=node=>node.children.flatMap(child=>[child,...descend(child)]);
 const matches=(node,s)=>s.startsWith('.')?node.className.split(/\s+/).includes(s.slice(1)):s.startsWith('#')?node.id===s.slice(1):s==='button:not(:disabled)'?node.tagName==='button'&&!node.disabled:node.tagName===s;
 class Element{
  constructor(tag){this.tagName=tag;this.className='';this.children=[];this.parent=null;this.isConnected=false;this.attributes={};this.events={};this.disabled=false;this._text='';}
  connect(v){this.isConnected=v;this.children.forEach(n=>n.connect(v));}
  append(...nodes){for(const n of nodes){n.parent=this;n.connect(this.isConnected);this.children.push(n);}}
  replaceChildren(...nodes){this.children.forEach(n=>{n.connect(false);n.parent=null;});this.children=[];this._text='';this.append(...nodes);}
  remove(){if(this.parent)this.parent.children=this.parent.children.filter(n=>n!==this);this.parent=null;this.connect(false);}
  get textContent(){return this._text+this.children.map(n=>n.textContent).join('');}set textContent(v){this.replaceChildren();this._text=String(v);}
  setAttribute(k,v){this.attributes[k]=String(v);}getAttribute(k){return this.attributes[k]??null;}
  addEventListener(name,fn){(this.events[name]??=[]).push(fn);}focus(){document.activeElement=this;}
  querySelectorAll(s){return descend(this).filter(n=>matches(n,s));}querySelector(s){return this.querySelectorAll(s)[0]||null;}
  fire(name,extra={}){for(const fn of this.events[name]||[])fn({key:'',preventDefault(){},stopPropagation(){},...extra});}click(){if(!this.disabled)this.fire('click');}
 }
 const body=new Element('body');body.connect(true);const opener=new Element('button');body.append(opener);const document={body,activeElement:opener,createElement:t=>new Element(t),createElementNS:(_,t)=>new Element(t),querySelector:s=>body.querySelector(s)};
 let profile={account:'quiz-account-one',revision:1,coins:200,inventory:{caps:[]}},time=2000000000000,stops=0,nextTimer=0;
 const timers=new Map(),listeners=new Map(),loads=[],answers=[];
 class Clock extends Date{static now(){return time;}}
 const context={document,console,Date:Clock,crypto:{randomUUID:()=>('nonce-'+String(answers.length+1))},setInterval:(fn,ms)=>{const id=++nextTimer;timers.set(id,{fn,ms,interval:true});return id;},clearInterval:id=>timers.delete(id),setTimeout:(fn,ms)=>{const id=++nextTimer;timers.set(id,{fn,ms,interval:false,at:time+ms});return id;},clearTimeout:id=>timers.delete(id),addEventListener:(n,fn)=>{if(!listeners.has(n))listeners.set(n,new Set());listeners.get(n).add(fn);},removeEventListener:(n,fn)=>listeners.get(n)?.delete(fn),localStorage:{getItem(){throw Error('No client authority');},setItem(){throw Error('No client authority');}}};context.window=context;
 function emit(n,detail){for(const fn of listeners.get(n)||[])fn({detail});}
 function adopt(value){profile=value;emit('box:profile',value);}
 function loadQuestion(){return new Promise((resolve,reject)=>loads.push({resolve,reject}));}
 function submitAnswer(body){return new Promise((resolve,reject)=>answers.push({body,resolve,reject}));}
 vm.runInNewContext(source,context);const api=context.BoxKnowledge;api.init({getProfile:()=>profile,stopMovement:()=>stops++,...(options.service?{loadQuestion,submitAnswer}:options.noPractice?{}:{practiceQuestions})});
 function packet(patch={}){return {question:{id:'server-question-1',prompt:'世界最长的山脉是：',options:[{id:'a',text:'喜马拉雅山脉'},{id:'b',text:'安第斯山脉'}],expiresAt:time+20000},stats:{correct:4},serverTime:time,...patch};}
 return {api,context,document,listeners,timers,loads,answers,opener,adopt,emit,packet,get profile(){return profile;},get stops(){return stops;},get:s=>body.querySelector(s),all:s=>body.querySelectorAll(s),button:label=>body.querySelectorAll('button').find(n=>n.getAttribute('aria-label')===label),advance(ms){time+=ms;for(const [id,t] of [...timers])if(t.interval||t.at<=time){if(!t.interval)timers.delete(id);t.fn();}},async ready(){const p=api.open();loads.at(-1).resolve(packet());await p;},setProfile(value){profile=value;}};
}
test('native notice entry opens the blackboard and two/three choices are actual buttons',async()=>{
 const x=setup();const native=path.join(__dirname,'../public/legacy/UI/knowledge/notice-native.svg');assert.ok(fs.existsSync(native));
 const provenance=JSON.parse(fs.readFileSync(path.join(__dirname,'../public/legacy/UI/knowledge/provenance.json'),'utf8'));assert.equal(require('node:crypto').createHash('sha256').update(fs.readFileSync(native)).digest('hex'),provenance.nativeNotice.sha256);assert.equal(provenance.nativeNotice.frame,4);
 x.api.mountEntry();x.button('知识大富翁').click();await settle();assert.equal(x.api.visible,true);assert.equal(x.stops,1);assert.equal(x.all('.knowledge-option').length,2);assert.match(x.get('.knowledge-content').textContent,/世界最长的山脉/);
 x.button('选择B：安第斯山脉').click();x.button('下一题').click();await settle();assert.equal(x.all('.knowledge-option').length,3);assert.match(x.get('.knowledge-content').textContent,/天然卫星/);
});
test('an integration close-panels callback runs before the knowledge panel becomes open',async()=>{
 const x=setup();x.api.init({stopMovement:()=>x.api.close()});await x.api.open();assert.equal(x.api.visible,true);assert.ok(x.get('.knowledge-panel'));assert.equal(x.all('.knowledge-option').length,2);assert.equal(x.api.state.question.prompt,'世界最长的山脉是：');
});
test('a correct answer is counted once in practice and never writes wallet or sends reward requests',async()=>{
 const x=setup(),before=JSON.stringify(x.profile);await x.api.open();assert.equal(x.api.mode,'practice');assert.equal(await x.api.answer('unknown'),false);assert.equal(await x.api.answer('B'),true);assert.equal(await x.api.answer('B'),false);assert.equal(x.api.state.correct,1);assert.match(x.get('.knowledge-content').textContent,/恭喜你，答对了/);assert.match(x.get('.knowledge-content').textContent,/本次练习不发放盒币/);assert.equal(x.get('.knowledge-reward'),null);assert.equal(x.answers.length,0);assert.equal(x.loads.length,0);assert.equal(JSON.stringify(x.profile),before);
});
test('wrong answers explain the right choice and next question is a new round without retry farming',async()=>{
 const x=setup();await x.api.open();const old=x.api.state.question.id;await x.api.answer('A');assert.equal(x.api.state.result.status,'incorrect');assert.equal(x.api.state.correct,0);assert.match(x.get('.knowledge-answer').textContent,/安第斯山脉/);assert.equal(await x.api.answer('B'),false);assert.equal(await x.api.next(),true);assert.notEqual(x.api.state.question.id,old);assert.equal(x.api.state.result,null);
});
test('time is wall-clock based and closing/reopening cannot reset or rescue an expired question',async()=>{
 const x=setup();await x.api.open();const first=x.api.state.question;x.advance(12500);assert.equal(x.api.state.remaining,7500);x.api.close();assert.equal(x.timers.size,0);x.advance(10000);await x.api.open();assert.equal(x.api.state.question.id,first.id);assert.equal(x.api.state.result.status,'expired');assert.equal(await x.api.answer('B'),false);assert.equal(x.api.state.correct,0);await x.api.next();assert.equal(x.api.state.remaining,20000);
});
test('recording counts are never defaults and real account switches isolate all practice progress',async()=>{
 const x=setup();await x.api.open();assert.equal(x.api.state.correct,0);await x.api.answer('B');x.adopt({account:'quiz-account-two',revision:1,coins:9});assert.equal(x.api.visible,false);await x.api.open();assert.equal(x.api.state.correct,0);assert.equal(x.api.state.result,null);x.adopt({account:'quiz-account-one',revision:2,coins:200});await x.api.open();assert.equal(x.api.state.correct,1);assert.equal(x.api.state.result.status,'correct');
});
test('network mode sends one selected option with stable requestId and retry cannot change answers',async()=>{
 const x=setup({service:true});await x.ready();const submit=x.api.answer('b');assert.equal(x.answers.length,1);assert.equal(await x.api.answer('a'),false);assert.equal(await x.api.answer('b'),false);x.answers[0].reject(Error('网络未确认'));assert.equal(await submit,false);assert.equal(x.api.state.result,null);assert.ok(x.button('重试提交答案'));assert.equal(await x.api.answer('a'),false);const retry=x.api.retry();assert.deepEqual(x.answers[1].body,x.answers[0].body);x.answers[1].resolve({result:{status:'correct',correctOptionId:'b',rewardCoins:0},stats:{correct:5}});assert.equal(await retry,true);assert.equal(x.api.state.correct,5);assert.equal(x.get('.knowledge-reward'),null);
});
test('a timed-out network response can still be reconciled with its original nonce after deadline',async()=>{
 const x=setup({service:true});await x.ready();const submit=x.api.answer('b');x.answers[0].reject(Error('response lost'));await submit;x.advance(25000);assert.equal(x.api.state.result,null);const retry=x.api.retry();assert.equal(x.answers.length,2);assert.deepEqual(x.answers[0].body,x.answers[1].body);x.answers[1].resolve({result:{status:'already_answered'},stats:{correct:5}});assert.equal(await retry,true);assert.equal(x.api.state.result.status,'already_answered');
});
test('late load/answer responses after close, scene change or account change cannot reopen or show success',async()=>{
 for(const exit of [x=>x.api.close(),x=>x.emit('box:scenechanged',{id:'coffee'}),x=>x.emit('pagehide'),x=>x.adopt({account:'another',revision:1,coins:4})]){
  const x=setup({service:true});await x.ready();const submit=x.api.answer('b');exit(x);x.answers[0].resolve({result:{status:'correct',rewardCoins:0},stats:{correct:5}});assert.equal(await submit,false);assert.equal(x.api.visible,false);assert.equal(x.get('#knowledgeLayer'),null);assert.equal(x.timers.size,0);
 }
 const x=setup({service:true});const opening=x.api.open();x.api.close();x.loads[0].resolve(x.packet());assert.equal(await opening,false);assert.equal(x.api.visible,false);
});
test('broken or unsafe question replies do not fall back to fabricated server quizzes',async()=>{
 const x=setup({service:true});const opening=x.api.open();x.loads[0].resolve(x.packet({question:{id:'bad',prompt:'x',options:[{id:'a',text:'one'},{id:'a',text:'two'}],expiresAt:3}}));await opening;assert.equal(x.api.state.question,null);assert.equal(x.all('.knowledge-option').length,0);assert.ok(x.button('重新载入题目'));const retry=x.api.retry();x.loads[1].resolve(x.packet({question:{...x.packet().question,prompt:'<img src=x onerror=bad()>'},previousWinner:'<script>bad</script>'}));await retry;assert.match(x.get('.knowledge-question').textContent,/<img/);assert.equal(x.get('.knowledge-question').children[1].children.length,0);assert.match(x.get('.knowledge-previous').textContent,/<script>/);
});
test('an optional service reward is displayed only after the same account adopts the confirmed revision',async()=>{
 const x=setup({service:true});await x.ready();const submit=x.api.answer('b');x.answers[0].resolve({result:{status:'correct',rewardCoins:10},stats:{correct:5},profile:{account:'quiz-account-one',revision:2,coins:210}});assert.equal(await submit,false);assert.equal(x.get('.knowledge-reward'),null);assert.equal(x.profile.coins,200);const retry=x.api.retry();x.adopt({account:'quiz-account-one',revision:2,coins:210});x.answers[1].resolve({result:{status:'correct',rewardCoins:10},stats:{correct:5},profile:x.profile});assert.equal(await retry,true);assert.match(x.get('.knowledge-reward').textContent,/获得10盒币奖励/);
});
test('foreign reward acknowledgements and invalid result stats cannot claim success',async()=>{
 for(const data of [{result:{status:'correct',rewardCoins:10},stats:{correct:5},profile:{account:'other',revision:1}},{result:{status:'correct'},stats:{correct:-1}},{result:{status:'correct',correctOptionId:'unknown'},stats:{correct:5}}]){const x=setup({service:true});await x.ready();const submit=x.api.answer('b');x.answers[0].resolve(data);assert.equal(await submit,false);assert.equal(x.api.state.result,null);assert.equal(x.get('.knowledge-reward'),null);}
});
test('Escape, timed notice, destroy and defensive snapshots leave no timers or editable internal choices',async()=>{
 const x=setup();x.api.notify();assert.ok(x.get('.knowledge-entry'));x.advance(20000);assert.equal(x.get('.knowledge-entry'),null);await x.api.open();const snap=x.api.state;snap.question.options[0].text='changed';assert.notEqual(x.api.state.question.options[0].text,'changed');x.get('#knowledgeLayer').fire('keydown',{key:'Escape'});assert.equal(x.api.visible,false);assert.equal(x.document.activeElement,x.opener);assert.equal(x.timers.size,0);x.api.mountEntry();await x.api.open();x.api.destroy();assert.equal(x.timers.size,0);assert.equal(x.get('.knowledge-entry'),null);assert.ok([...x.listeners.values()].every(v=>v.size===0));assert.equal(x.api.handleAction('unrelated'),false);
});

test('missing service never reveals a built-in answer bank or fabricates a rewarded question',async()=>{
 const x=setup({noPractice:true});await x.api.open();assert.equal(x.api.state.question,null);assert.equal(x.all('.knowledge-option').length,0);assert.match(x.get('.knowledge-message').textContent,/尚未连接服务器/);assert.equal(x.get('.knowledge-reward'),null);assert.doesNotMatch(source,/answer\s*:\s*['"][ABC]['"]|世界最长的山脉|天然卫星/);
});

test('server rules and a capped correct answer explain the daily boundary without displaying coins',async()=>{
 const x=setup({service:true}),rules={rewardCoins:10,durationMs:20000,dailyRewardLimit:20,dailyCoinLimit:200,dayTimezone:'Asia/Shanghai'},opening=x.api.open();x.loads[0].resolve(x.packet({rules,stats:{correct:20,dailyRewarded:20,dailyCoins:200,remainingRewards:0}}));await opening;assert.match(x.get('.knowledge-mode').textContent,/每日最多20次奖励/);const p=x.api.answer('b');x.answers[0].resolve({rules,result:{status:'correct',rewardCoins:0,rewardLimited:true,correctOptionId:'b'},stats:{correct:21,dailyRewarded:20,dailyCoins:200,remainingRewards:0}});assert.equal(await p,true);assert.match(x.get('.knowledge-practice-result').textContent,/今日奖励已达上限/);assert.equal(x.get('.knowledge-reward'),null);assert.equal(x.profile.coins,200);
});

test('unexpected reward size and unsafe reconstructed rule replies keep the same retryable attempt',async()=>{
 for(const extra of [{result:{status:'correct',rewardCoins:100}},{rules:{rewardCoins:10,durationMs:1,dailyRewardLimit:20,dailyCoinLimit:200,dayTimezone:'Asia/Shanghai'},result:{status:'correct',rewardCoins:0}}]){const x=setup({service:true});await x.ready();const p=x.api.answer('b');x.answers[0].resolve({stats:{correct:5},...extra});assert.equal(await p,false);assert.equal(x.api.state.result,null);assert.equal(x.get('.knowledge-reward'),null);const retry=x.api.retry();assert.deepEqual(x.answers[0].body,x.answers[1].body);x.answers[1].resolve({result:{status:'correct',rewardCoins:0},stats:{correct:5}});assert.equal(await retry,true);}
});

test('chalk celebration waits for a confirmed own ten-coin reward and exits without residual decorations',async()=>{
 const x=setup({service:true});await x.ready();const submit=x.api.answer('b');assert.equal(x.get('.knowledge-celebration'),null);
 x.answers[0].resolve({result:{status:'correct',rewardCoins:10,correctOptionId:'b',explanation:'服务器确认的答案说明'},stats:{correct:5},profile:{account:'quiz-account-one',revision:2,coins:210}});
 assert.equal(await submit,false);assert.equal(x.get('.knowledge-celebration'),null);assert.equal(x.profile.coins,200);
 const retry=x.api.retry();x.adopt({account:'quiz-account-one',revision:2,coins:210});x.answers[1].resolve({result:{status:'correct',rewardCoins:10,correctOptionId:'b',explanation:'服务器确认的答案说明'},stats:{correct:5},profile:x.profile});
 assert.equal(await retry,true);assert.equal(x.all('.knowledge-celebration').length,1);assert.equal(x.get('.knowledge-reward-rise').textContent,'+10');assert.equal(x.get('.knowledge-result-title').textContent,'恭喜你，答对了，');assert.equal(x.get('.knowledge-reward').textContent,'获得10盒币奖励！');assert.equal(x.get('.knowledge-result-hint'),null);assert.equal(x.button('下一题'),undefined);assert.ok(x.button('关闭知识大富翁'));
 assert.equal(await x.api.answer('b'),false);assert.equal(x.answers.length,2);assert.equal(x.all('.knowledge-celebration').length,1);x.api.close();assert.equal(x.get('.knowledge-celebration'),null);assert.equal(x.timers.size,0);
 const capped=setup({service:true});await capped.ready();const p=capped.api.answer('b');capped.answers[0].resolve({result:{status:'correct',rewardCoins:0,rewardLimited:true},stats:{correct:5}});assert.equal(await p,true);assert.equal(capped.get('.knowledge-celebration'),null);assert.equal(capped.get('.knowledge-reward-rise'),null);assert.equal(capped.profile.coins,200);
 const practice=setup();await practice.api.open();await practice.api.answer('B');assert.equal(practice.get('.knowledge-celebration'),null);assert.equal(practice.get('.knowledge-reward-rise'),null);assert.equal(practice.profile.coins,200);
});
test('shared round waits for the common deadline then shows the genuine previous winner as safe text',async()=>{
 const x=setup({service:true});x.setProfile({...x.profile,server:1});const packet=x.packet(),round={id:'shared-one',server:1,startedAt:packet.serverTime,expiresAt:packet.question.expiresAt,scope:'profile-server'},opening=x.api.open();x.loads[0].resolve({...packet,round,previousWinnerProfile:null});await opening;
 const answer=x.api.answer('b');x.answers[0].resolve({result:{status:'correct',rewardCoins:0},stats:{correct:5},round,previousWinnerProfile:null});assert.equal(await answer,true);assert.equal(x.button('下一题').disabled,true);assert.equal(await x.api.next(),false);assert.equal(x.loads.length,1);x.advance(20000);assert.equal(x.button('下一题').disabled,false);
 const next=x.api.next(),p=x.packet({question:{...x.packet().question,id:'server-question-2'}}),champion={account:'7110002',name:'<img src=x>',answeredAt:round.startedAt+1000,roundId:round.id};x.loads[1].resolve({...p,round:{...round,id:'shared-two',startedAt:p.serverTime,expiresAt:p.question.expiresAt},previousWinner:'伪造文本应忽略',previousWinnerProfile:champion});await next;
 assert.match(x.get('.knowledge-previous').textContent,/<img src=x>（7110002）/);assert.doesNotMatch(x.get('.knowledge-previous').textContent,/伪造/);assert.equal(x.get('.knowledge-previous').children.at(-1).children.length,0);assert.equal(x.api.state.round.id,'shared-two');assert.equal(x.api.state.previousWinner,'<img src=x>（7110002）');assert.equal(x.get('.knowledge-reward'),null);
});
test('changing service region cancels pending answers and malformed shared champion packets remain retryable',async()=>{
 const x=setup({service:true});x.setProfile({...x.profile,server:1});await x.ready();const answer=x.api.answer('b');x.adopt({...x.profile,server:2});x.answers[0].resolve({result:{status:'correct',rewardCoins:0},stats:{correct:5}});assert.equal(await answer,false);assert.equal(x.api.visible,false);assert.equal(x.timers.size,0);
 for(const extra of [{previousWinnerProfile:{account:'recorded-name',name:'视频玩家',answeredAt:1,roundId:'old'}},{round:{id:'round',server:120,startedAt:0,expiresAt:20000,scope:'profile-server'}}]){
  const y=setup({service:true});y.setProfile({...y.profile,server:1});const opening=y.api.open();y.loads[0].resolve({...y.packet(),...extra});assert.equal(await opening,true);assert.equal(y.api.state.question,null);assert.ok(y.button('重新载入题目'));assert.equal(y.get('.knowledge-reward'),null);y.api.close();
 }
});
test('actual bootstrap mixed stop/close callback and optional closePanels both run before own layer creation',async()=>{
 for(const separate of [false,true]){
  const x=setup({service:true}),order=[];x.api.init({...(separate?{closePanels:()=>{order.push('close');assert.equal(x.get('#knowledgeLayer'),null);x.api.close();}}:{}),stopMovement:()=>{order.push('stop');assert.equal(x.get('#knowledgeLayer'),null);if(!separate)x.api.close();}});
  const opening=x.api.open();assert.equal(x.loads.length,1);assert.equal(x.api.visible,true);x.loads[0].resolve(x.packet());assert.equal(await opening,true);assert.deepEqual(order,separate?['close','stop']:['stop']);assert.equal(x.all('#knowledgeLayer').length,1);assert.equal(x.all('.knowledge-option').length,2);x.api.close();assert.equal(x.timers.size,0);
 }
});
