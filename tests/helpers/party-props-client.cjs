// Run alongside the existing party client tests with their same simulated
// document, board cards and clocks. No network or player files.
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const source=file=>fs.readFileSync(path.join(__dirname,'../../public/legacy',file),'utf8');
const props=source('local-party-props.js'),styles=source('local-party-props.css'),loader=source('local-scene-loading.js');
module.exports=({setup,detail,id,account,guest,base,settle})=>{
 const signed={server:1,start:base,end:base+1800000,status:'live',joined:true,checked:true,checkedCount:1};
 async function fixture(t,{privateHome=false,mine=false,patch={},ready=true}={}){
  const kind=privateHome?'private':'public',target=mine?account:guest,owner=privateHome?target:'';
  const f=setup(privateHome?'home':'9'),w=f.context,d=w.document;
  let elapsed=0;
  w.AbortController=AbortController;w.performance.now=()=>elapsed;
  w.BoxOnline.ready=ready;w.BoxOnline.room.owner=owner;w.BoxOnline.sceneEpoch='1:1';
  w.BoxAPI.adopt({...w.BoxAPI.getProfile(),visitOwner:owner});
  const anchor=d.createElement('meta');anchor.id='partyPropsStylesAnchor';d.body.append(anchor);
  f.files=[];
  d.head={
   querySelectorAll:()=>[],
   appendChild(script){
    f.files.push(script.src);
    if(f.hold){f.script=script;return;}
    vm.runInNewContext(props,w);script.onload();
   },
   insertBefore(sheet,before){assert.equal(before,anchor);f.files.push(sheet.href);sheet.onload();}
  };
  vm.runInNewContext(loader,w);
  const data=detail(kind,{...signed,mine,host:{account:target,name:'车手'},...patch});
  t.after(()=>{f.api.close();assert.equal(f.intervals.size,0);});
  f.api.open(kind,id);await f.resolve(data);
  f.enter=async()=>{f.click('派对道具');await settle();};
  f.send=label=>{f.click(label);f.get('.party-props-stage').click();return f.requests.at(-1);};
  f.play=(itemId,extra={})=>({prop:{account,id,itemId,server:1,scene:w.BoxScenes.current,owner,at:base,end:signed.end,...extra}});
  return Object.assign(f,{w,data,advance:ms=>{elapsed+=ms;},stage:()=>f.get('.party-props-stage'),burst:()=>f.get('.party-props-burst')});
 }
 test('派对道具只在开场本人现场签到后按需加载，不挤占切磋入口',async t=>{
  for(const opt of [{ready:false},{patch:{checked:false}},{patch:{server:2}},
   {patch:{start:base+1000,end:base+1801000,status:'soon'}}]){
   const f=await fixture(t,opt);assert.equal(f.button('派对道具'),undefined);assert.deepEqual(f.files,[]);
  }
  const f=await fixture(t,{patch:{checked:false,joined:false}});
  assert.ok(f.get('.party-meet'));f.click('派对签到');
  await f.resolve({...detail('public',signed),receipt:{action:'checkIn',id,replayed:false}});
  assert.ok(f.button('派对道具'));assert.deepEqual(f.files,[]);
  await f.enter();assert.equal(f.files.length,2);
  assert.match(f.files[0],/^local-party-props\.css\?v=/);assert.match(f.files[1],/^local-party-props\.js\?v=/);
  assert.equal(f.stage().disabled,true);assert.match(f.get('.party-props').textContent,/本机试用.*只有自己看得见.*不发奖励/);
  f.click('返回签到卡');assert.equal(f.get('.party-props'),null);
  await f.resolve(detail('public',signed));assert.ok(f.get('.party-meet'));assert.ok(f.button('派对道具'));
 });
 test('派对道具选中或换件不发请求，舞台一击一核验，原卡静默刷新不抢占本次试用',async t=>{
  const f=await fixture(t);f.refresh();const stale=f.requests.at(-1);
  await f.enter();stale.resolve(detail('public',{...signed,checked:false}));await settle();
  assert.ok(f.stage());const before=f.requests.length;f.refresh();assert.equal(f.requests.length,before);
  f.click('番茄');
  for(const [label,itemId] of [['鸡蛋','12133'],['烟火','12134'],['彩带','12136'],['番茄','12135']]){
   const count=f.requests.length;
   f.click(label);assert.equal(f.requests.length,count);assert.equal(f.burst(),null);
   const stage=f.stage();assert.equal(stage.disabled,false);stage.click();stage.click();
   const req=f.requests.at(-1);
   assert.equal(req.url,'/api/parties/action');assert.equal(req.options.adoptProfile,false);
   assert.equal(req.options.method,'POST');assert.deepEqual({...req.options.body},{action:'tryProp',id,itemId});
   assert.equal(f.requests.length,count+1);assert.equal(f.burst(),null);assert.ok(f.button('取消试用'));
   assert.equal(f.button(label).disabled,true);assert.equal(stage.disabled,true);
   await f.resolve(f.play(itemId));assert.equal(f.burst().dataset.item,itemId);
   assert.equal(f.burst().querySelectorAll('.party-props-spark').length,12);
   stage.click();assert.equal(f.requests.length,count+1);assert.deepEqual(f.calls,[]);
  }
 });
 test('派对道具私人场核对主办盒号，自己主办和拜访时都只在院子生效',async t=>{
  for(const mine of [false,true]){
   const f=await fixture(t,{privateHome:true,mine});await f.enter();
   f.send('彩带');await f.resolve(f.play('12136',{owner:''}));assert.equal(f.burst(),null);
   f.stage().click();await f.resolve(f.play('12136'));assert.equal(f.burst().dataset.item,'12136');
   const count=f.requests.length;f.click('鸡蛋');f.w.BoxOnline.room.owner=mine?guest:account;
   f.stage().click();assert.equal(f.stage(),null);assert.equal(f.requests.length,count+1);
   assert.equal(f.requests.at(-1).options.method,undefined);
  }
 });
 test('派对道具请求未确认不演出，不自动补投，错场次、错人、错时和夹带奖励均无效',async t=>{
  const f=await fixture(t);await f.enter();let req=f.send('鸡蛋');
  req.reject(Error('lost'));await settle();assert.equal(f.burst(),null);
  const count=f.requests.length;f.refresh();assert.equal(f.requests.length,count);
  for(const extra of [{id:'another'},{server:2},{scene:'1'},{owner:account},{account:guest},{itemId:'12135'},
   {at:base-1},{at:signed.end},{end:signed.end+1},{bonus:1}]){
   f.stage().click();await f.resolve(f.play('12133',extra));assert.equal(f.burst(),null);
   assert.equal(f.get('.party-props').dataset.state,'retry');
  }
  f.stage().click();await f.resolve({...f.play('12133'),profile:{account}});assert.equal(f.burst(),null);
  f.stage().click();await f.resolve(f.play('12133'));assert.equal(f.burst().dataset.item,'12133');
 });
 test('派对道具关窗、切栏、退出、掉线、换号、重连及散场后清理请求，旧回复不展示',async t=>{
  for(const leave of [f=>f.click('取消试用'),f=>f.click('私人派对'),f=>f.api.close(),f=>f.emit('box:scenechange'),
   f=>f.emit('box:logout'),f=>f.emit('pagehide'),f=>f.get('.party-layer').fire('keydown',{key:'Escape'}),
   f=>{f.w.BoxOnline.ready=false;},f=>{f.w.BoxOnline.sceneEpoch='2:3';},f=>{f.w.document.hidden=true;},
   f=>f.w.BoxAPI.adopt({...f.w.BoxAPI.getProfile(),account:guest}),f=>f.w.BoxAPI.adopt({...f.w.BoxAPI.getProfile(),server:2}),
   f=>f.advance(1800000)]){
   const f=await fixture(t);await f.enter();const req=f.send('烟火'),old=f.stage();
   leave(f);f.refresh();assert.equal(f.stage(),null);assert.equal(req.options.signal.aborted,true);
   req.resolve(f.play('12134'));await settle();assert.equal(f.burst(),null);
   assert.equal(old.querySelector('.party-props-burst'),null);
   assert.equal(f.requests.filter(r=>r.options.method==='POST').length,1);
  }
 });
 test('派对道具只采纳本次试用回执，取消后再进同场的请求彼此独立',async t=>{
  const f=await fixture(t);await f.enter();
  const old=f.send('番茄');f.click('取消试用');await f.resolve(f.data);await f.enter();
  const current=f.send('番茄');old.resolve(f.play('12135'));await settle();assert.equal(f.burst(),null);
  current.resolve(f.play('12135'));await settle();assert.equal(f.burst().dataset.item,'12135');
  f.advance(1800001);f.refresh();assert.equal(f.get('.party-props'),null);
  assert.equal(f.requests.at(-1).options.method,undefined);
 });
 test('派对道具撤权或签到状态有变时只重读，临近结束的迟到响应不能接着播',async t=>{
  for(const code of ['PARTY_MISSING','PARTY_CHECK_IN','PARTY_OVER','PARTY_LOCATION','PARTY_EARLY','VISIT_FORBIDDEN']){
   const f=await fixture(t,{privateHome:true});await f.enter();
   f.send('鸡蛋').reject(Object.assign(new Error('changed'),{code}));await settle();
   assert.equal(f.stage(),null);assert.equal(f.requests.length,3);assert.equal(f.requests.at(-1).options.method,undefined);
   await f.resolve({...f.data,entries:[],selected:null,total:0});assert.equal(f.button('派对道具'),undefined);
  }
  const f=await fixture(t);await f.enter();f.send('鸡蛋');f.advance(5);
  await f.resolve(f.play('12133',{at:signed.end-2}));assert.equal(f.stage(),null);
 });
 test('派对道具脚本等待可返回，迟到脚本不会抢回签到卡，加载失败可重试',async t=>{
  const f=await fixture(t);f.hold=true;await f.enter();
  assert.equal(f.stage(),null);const first=f.script;first.onerror();await settle();
  assert.match(f.get('.party-notice').textContent,/暂时无法打开/);await f.resolve(f.data);
  await f.enter();assert.notEqual(first,f.script);
  f.click('返回签到卡');vm.runInNewContext(props,f.w);f.script.onload();await settle();await f.resolve(f.data);
  assert.equal(f.stage(),null);assert.ok(f.button('派对道具'));
  await f.enter();assert.ok(f.stage());assert.equal(f.requests.every(r=>!r.options.method),true);
 });
 test('派对道具动效只在用户允许动态时播放，静态仍有图形和文字',()=>{
  assert.match(styles,/@media \(prefers-reduced-motion:no-preference\)/);
  assert.doesNotMatch(styles.split('@media')[0],/\banimation\s*:/);
  assert.doesNotMatch(props,/innerHTML|localStorage|openCard|BoxOnline\.send|postMessage|new Audio|\/api\/friends/);
  assert.match(source('game.html'),/id="partyPropsStylesAnchor"/);
 });
};
