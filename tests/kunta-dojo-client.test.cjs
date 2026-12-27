const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm');
const {readFileSync}=require('node:fs'),{join}=require('node:path');
const {dom,settle,clone}=require('./helpers/auth-kunta-fixture.cjs');
const source=readFileSync(join(__dirname,'../public/legacy/canvas/yinwei/training.js'),'utf8');
async function setup(storage=new Map(),search=''){
 const {dojoView}=await import('../server/kunta-dojo.mjs');
 const {Events,document,Element}=dom();
 Object.defineProperty(Element.prototype,'lastChild',{get(){return this.children.at(-1);}});
 const root=new Events(),host=new Events(),requests=[],adopted=[],messages=[],now=2500000000000;
 let elapsed=0,tick,counter=0;
 const p={account:'8880001',server:1,scene:'meditationRoom',name:'<青松>',inventory:{items:[]},coins:19000};
 const state={account:p.account,level:1,revision:7,secretOrders:100,dojo:dojoView({},p,now)};
 const packet={serverTime:now,kunta:state};
 const byId=id=>document.getElementById(id);
 for(const id of ['dojo','actor','courses','tools','message','rank','close','popup']){
  const e=new Element('div');e.id=id;(byId('dojo')||document.body).append(e);
 }
 host.BoxAPI={getProfile:()=>p,request:(url,options)=>new Promise((resolve,reject)=>requests.push({url,options,resolve,reject})),adopt:v=>adopted.push(v)};
 host.postMessage=data=>messages.push(data);
 host.dispatchEvent=e=>host.emit(e.type,e);
 Object.assign(root,{parent:host,window:root,document,location:{search,origin:'http://localhost:8080'},performance:{now:()=>elapsed},
  CustomEvent:class {constructor(type,init){this.type=type;this.detail=init.detail;}},
  crypto:{randomUUID:()=>'training-uuid-'+(++counter)},
  setInterval:fn=>(tick=fn,1),clearInterval:()=>{tick=null;},
  sessionStorage:{getItem:key=>storage.get(key),setItem:(key,v)=>storage.set(key,v),removeItem:key=>storage.delete(key)}});
 vm.runInNewContext(source,root);
 function find(label){return document.body.querySelectorAll('button').find(el=>el.getAttribute('aria-label')===label||el.textContent===label);}
 function click(label){const el=find(label);assert.ok(el,'button '+label);el.click();return el;}
 const respond=async(data,idx=requests.length-1)=>{requests[idx].resolve(clone(data));await settle();};
 return {root,host,p,state,now,packet,requests,adopted,messages,byId,find,click,respond,advance:n=>{elapsed+=n;tick?.();},stopped:()=>!tick};
}
test('旧版打坐未收功时，太极鼓保留课程预览并引回对应页面',async()=>{
 const x=await setup(),opens=[];x.host.BoxGame={openYinweiFrame:(...args)=>opens.push(args)};
 x.state.dojo.meditating=true;x.state.dojo.unlocked=[1,2];await x.respond(x.packet);
 assert.match(x.byId('message').textContent,/旧版打坐/);
 assert.ok(x.find('研读秘籍 · 训练').disabled);
 x.click('拉筋练骨 · 去收功');
 assert.deepEqual(opens,[['canvas/yinwei/meditation.html','旧版打坐','meditationRoom']]);
 assert.equal(x.requests.length,1);
});

test('one real server hour, no client-selected payout or double click, close cleans up',async()=>{
 const x=await setup(),{state,packet,now,p}=x;
 assert.equal(x.requests[0].url,'/api/kunta');await x.respond(packet);
 assert.equal(x.byId('actor').textContent,'<青松>');
 assert.equal(x.find('研读秘籍 · 解锁').disabled,true);x.click('拉筋练骨说明');
 assert.match(x.byId('popup').textContent,/60分钟.*橡皮筋.*密令/);x.click('知道了');
 const first=x.click('拉筋练骨 · 训练');first.click();assert.equal(x.requests.length,2);
 assert.deepEqual(clone(x.requests[1].options.body),{action:'startTraining',courseId:1,expectedRevision:7,requestId:'training-uuid-1'});
 state.revision++;state.dojo.active={courseId:1,id:'training-key',startedAt:now,endsAt:now+3600000};
 await x.respond({...packet,profile:p,trainingReceipt:{kind:'startTraining',courseId:1}});
 assert.equal(x.find('拉筋练骨 · 训练中').disabled,true);
 x.advance(3599999);assert.match(x.byId('courses').textContent,/00:00:01/);
 x.advance(1);x.click('拉筋练骨 · 领取奖励');
 assert.deepEqual(clone(x.requests[2].options.body),{action:'claimTraining',trainingId:'training-key',expectedRevision:8,requestId:'training-uuid-2'});
 state.revision++;state.dojo.active=null;
 await x.respond({...packet,serverTime:now+3600000,profile:{...p,coins:p.coins+120},
  trainingReceipt:{kind:'claimTraining',courseId:1,trainingId:'training-key',coinsAdded:120,energyAdded:0,bandsAdded:5,xpAdded:7}});
 assert.match(x.byId('popup').textContent,/拉筋练骨完成.*120盒币.*7经验.*已满/);
 x.click('知道了');assert.equal(x.adopted.at(-1).coins,19120);assert.ok(x.find('拉筋练骨 · 训练'));
 x.byId('close').click();assert.equal(x.stopped(),true);assert.equal(x.messages[0].type,'box-world-close-game');
});
test('unlock is confirmed, recover a lost response across closing and reopening with the same nonce',async()=>{
 const storage=new Map(),x=await setup(storage);
 x.state.level=21;x.state.dojo.popularity=10;x.state.dojo.mud=20;
 await x.respond(x.packet);x.click('研读秘籍 · 解锁');assert.equal(x.requests.length,1);
 assert.match(x.byId('popup').textContent,/10000盒币.*100密令.*20臭臭泥/);
 x.click('取消');assert.equal(x.requests.length,1);
 x.click('研读秘籍 · 解锁');x.click('确认解锁');
 const body=clone(x.requests[1].options.body);
 assert.equal(body.expectedRevision,7);assert.equal(body.action,'unlockTraining');
 x.requests[1].reject(Error('timeout'));await settle();assert.ok(x.find('重试原操作'));x.root.emit('pagehide');
 const y=await setup(storage);y.state.dojo.unlocked.push(2);y.state.revision=8;
 await y.respond(y.packet);
 assert.equal(y.requests.length,1);y.click('重试原操作');assert.deepEqual(clone(y.requests[1].options.body),body);
 await y.respond({...y.packet,profile:y.p,trainingReceipt:{kind:'unlockTraining',courseId:2},replayed:true});
 assert.equal(storage.size,0);assert.ok(y.find('研读秘籍 · 训练'));
});
test('a newer private hint rejects a stale read; profile switch disposes the timer and refuses late adoption',async()=>{
 const x=await setup();
 x.host.emit('box:kunta-updated',{detail:{account:'9990002',revision:70}});
 x.host.emit('box:kunta-updated',{detail:{account:x.p.account,revision:8}});
 await x.respond(x.packet);assert.equal(x.requests.length,2);assert.equal(x.find('训练'),undefined);
 x.state.revision=8;x.state.dojo.energy=80;x.state.dojo.tonics=[{name:'人参叶',quantity:4,energy:20,itemId:'60040005'}];
 await x.respond(x.packet);x.click('精力 80/100 · 行囊');x.click('人参叶 ×4　+20');
 assert.match(x.byId('popup').textContent,/80 → 100/);x.click('确认使用');
 assert.equal(x.requests[2].options.body.itemId,'60040005');assert.equal(x.requests[2].options.body.action,'useTonic');
 const pending={...x.packet,profile:{...x.p},trainingReceipt:{kind:'useTonic',itemId:'60040005'}};
 x.p.account='9998887';x.host.emit('box:profile');
 await x.respond(pending);assert.equal(x.stopped(),true);assert.equal(x.adopted.length,0);
 assert.equal(x.byId('dojo').textContent,'');
});
test('太极鼓 · 督促通知重读有效期限，跨年收功提前，按本场编号手动领奖',async()=>{
 const x=await setup(),d=x.state.dojo;
 const end=Date.parse('2027-01-01T00:00:30+08:00'),serverTime=end-2400000;
 d.active={id:'night-001',courseId:1,startedAt:end-3600000,endsAt:end};
 await x.respond({...x.packet,serverTime});
 assert.match(x.byId('courses').textContent,/00:40:00.*01\/01 00:00:30/);
 x.click('查看本场收功时间');assert.match(x.byId('popup').textContent,/暂无督促/);
 x.host.emit('box:kunta-updated',{detail:{account:x.p.account,revision:8}});
 assert.equal(x.requests.at(-1).url,'/api/kunta');x.state.revision=8;
 Object.assign(d.active,{scheduledEndsAt:end,savedMs:120000,urges:1,endsAt:end-120000});
 await x.respond({...x.packet,serverTime});
 assert.ok(x.byId('popup').hidden);
 assert.match(x.byId('courses').textContent,/00:38:00.*12\/31 23:58:30.*提前 2 分 0 秒/);
 x.click('查看本场收功时间');
 assert.match(x.byId('popup').textContent,/北京时间.*2027\/01\/01 00:00:30.*2026\/12\/31 23:58:30.*1 次督促/);
 x.click('核对时间');assert.equal(x.requests.at(-1).url,'/api/kunta');
 x.state.revision=9;Object.assign(d.active,{savedMs:234000,urges:2,endsAt:end-234000});
 await x.respond({...x.packet,serverTime});
 assert.match(x.byId('courses').textContent,/00:36:06.*提前 3 分 54 秒/);
 x.advance(2165999);assert.ok(x.find('拉筋练骨 · 训练中').disabled);
 x.advance(1);assert.equal(x.requests.length,3);x.click('拉筋练骨 · 领取奖励');
 const {action,expectedRevision,trainingId}=x.requests.at(-1).options.body;
 assert.deepEqual({action,expectedRevision,trainingId},{action:'claimTraining',expectedRevision:9,trainingId:'night-001'});
 x.root.BoxDojo.close();
});

test('太极鼓 · 督促累计、原时长与已减期限不符时不显示领奖',async()=>{
 for(const bad of [{savedMs:-1},{urges:0},{scheduledEndsAt:1},{endsAt:1},{savedMs:250000}]){
  const x=await setup(),end=x.now+100000;
  x.state.dojo.active={id:'day-002',courseId:1,startedAt:end-3600000,scheduledEndsAt:end,endsAt:end-100000,urges:1,savedMs:100000,...bad};
  await x.respond(x.packet);assert.ok(x.find('重新读取'));assert.ok(!x.find('拉筋练骨 · 领取奖励'));
  x.root.BoxDojo.close();
 }
});

test('a rejected claim refreshes the real job, never invents a receipt, and cannot be replayed by a previous view',async()=>{
 const x=await setup();
 x.state.dojo.active={id:'ready-001',courseId:1,endsAt:x.now};await x.respond(x.packet);
 x.click('拉筋练骨 · 领取奖励');x.requests[1].reject(Object.assign(Error('任务已变化'),{status:409}));await settle();
 assert.equal(x.requests[2].url,'/api/kunta');
 x.state.dojo.active=null;x.state.revision++;
 await x.respond(x.packet);assert.match(x.byId('message').textContent,/任务已变化/);
 assert.ok(x.find('拉筋练骨 · 训练'));assert.equal(x.byId('popup').hidden,true);assert.equal(x.adopted.length,0);
});

test('a bag shortcut opens the pack only on the first settled read',async()=>{
 const x=await setup(new Map(),'?view=pack');
 await x.respond(x.packet);assert.match(x.byId('popup').textContent,/我的道场 · 精力/);
 x.root.emit('keydown',{key:'Escape',preventDefault(){}});
 assert.equal(x.byId('popup').hidden,true);
 x.host.emit('box:kunta-updated',{detail:{account:x.p.account,revision:8}});
 x.state.revision=8;await x.respond(x.packet);
 assert.equal(x.byId('popup').hidden,true);
});

test('an expiring boost dismisses a pending tonic quote and updates the open bag without sending useTonic',async()=>{
 const x=await setup(),d=x.state.dojo;
 Object.assign(d,{energy:130,maxEnergy:200,envoyUntil:x.now+500,energyPerTick:2,
  tonics:[{itemId:'60040005',name:'人参叶',quantity:1,energy:20}]});
 await x.respond(x.packet);x.click('精力 130/200 · 行囊');x.click('人参叶 ×1　+20');
 assert.match(x.byId('popup').textContent,/130 → 150/);
 x.advance(499);assert.equal(x.requests.length,1);
 x.advance(1);x.advance(10);assert.equal(x.requests.length,2);assert.equal(x.requests[1].url,'/api/kunta');
 delete d.envoyUntil;d.maxEnergy=100;d.energyPerTick=1;
 await x.respond({...x.packet,serverTime:x.now+510});
 assert.equal(x.find('确认使用'),undefined);assert.ok(x.find('人参叶 ×1　+20').disabled);
 assert.match(x.byId('popup').textContent,/超过上限的精力可以继续用/);
 x.advance(180000);assert.equal(x.requests.length,2);
});

test('道场行囊 · 塑型枕使用回执须同时核对精力与实际余量，重试同一单',async()=>{
 const x=await setup(new Map(),'?view=pack'),itemId='july-pillow',name='西川婴儿塑型枕';
 x.state.pillow={itemId,left:5};x.state.dojo.energy=85;x.state.dojo.tonics=[{name,itemId,quantity:5,energy:20}];
 await x.respond(x.packet);x.click(name+' ×5　+20');assert.match(x.byId('popup').textContent,/85 → 100.*超过上限/);
 x.click('确认使用');const body=clone(x.requests.at(-1).options.body);
 const packet=clone(x.packet);packet.profile={...x.p};packet.kunta.revision++;
 packet.kunta.dojo.energy=100;packet.kunta.dojo.tonics[0].quantity=4;packet.kunta.pillow.left=4;
 packet.trainingReceipt={kind:'useTonic',itemId,left:5,energyAdded:15};
 await x.respond(packet);assert.equal(x.adopted.length,0);x.click('重试原操作');
 assert.deepEqual(clone(x.requests.at(-1).options.body),body);
 packet.trainingReceipt.left=4;packet.replayed=true;await x.respond(packet);
 x.click('精力 100/100 · 行囊');assert.equal(x.find(name+' ×4　+20').disabled,true);
});
