const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const crypto=require('node:crypto'),vm=require('node:vm'),path=require('node:path');
const settle=async()=>{await new Promise(r=>setImmediate(r));await new Promise(r=>setImmediate(r));};
const baseTime=Date.UTC(2026,11,27,1),minute=60000;
const files=name=>fs.readFileSync(path.join(__dirname,'../public/legacy/',name),'utf8');

// Run both lazily loaded clients against the in-memory server. No timer or
// browser survives the test, and requests can be delayed after settlement.
async function play(t,time=baseTime){
  const {createStore}=await import('../server/store.mjs');
  const {professionCatalog}=await import('../server/profession-catalog.mjs');
  const store=createStore({filename:':memory:',now:()=>time,accountNumber:()=> '7224401'});
  t.after(()=>store.close());
  const {account}=store.createUser({name:'小星',passwordHash:'scrypt$balls-test'});
  const move=(x=630,y=295,scene='1',server=1)=>store.savePosition(account,{x,y,scene,server,visitOwner:''});
  move();
  const profile=()=>store.getProfile(account),requests=[],saved=new Map();
  const day=()=>store.getProfessions(account).professions.citizen.activity;
  const get=()=>store.getStationInteractions(account);
  const shift=ms=>time+=ms;
  function fill(n=5){
    for(let i=0;i<n;i++){
      for(const action of ['search','inspect','clean']){
        const targetId='station-trash'+(action==='search'?'':'-'+action);
        store.stationInteractionAction(account,{action,targetId,requestId:crypto.randomUUID(),version:get().station.rules.version});
      }
      shift(minute);
    }
  }
  function page(){
    let user=profile(),flow=result=>result;
    const callbacks={},timers=new Set();
    const emit=(name,detail)=>{for(const f of callbacks[name]||[])f({detail});};
    const all=node=>node.children.flatMap(el=>[el,...all(el)]);
    class Node{
      constructor(tag){Object.assign(this,{tag,dataset:{},className:'',attributes:{},events:{},style:{},children:[],text:''});}
      get textContent(){return this.text+this.children.map(n=>n.textContent).join('');}
      set textContent(s){this.text=String(s);this.children=[];}
      get classList(){return {add:k=>this.className+=' '+k,remove:k=>this.className=this.className.replace(k,'')};}
      get isConnected(){return body.contains(this);}
      append(...list){for(const item of list){this.children.push(item);item.parent=this;}}
      replaceChildren(...list){this.text='';this.children=[];this.append(...list);}
      remove(){if(this.parent)this.parent.children=this.parent.children.filter(n=>n!==this);}
      setAttribute(k,v){this.attributes[k]=String(v);}
      getAttribute(k){return this.attributes[k]??null;}
      contains(el){return this===el||all(this).includes(el);}
      querySelectorAll(q){return all(this).filter(el=>q.startsWith('.')?el.className.split(/\s+/).includes(q.slice(1)):el.tag===q);}
      querySelector(q){return this.querySelectorAll(q)[0]||null;}
      addEventListener(k,f){(this.events[k]??=[]).push(f);}
      focus(){document.activeElement=this;}
      click(){if(!this.disabled)for(const f of this.events.click||[])f({preventDefault(){},stopPropagation(){}});}
    }
    const body=new Node('body'),find=sel=>body.querySelector(sel);
    const document={body,activeElement:body,createElement:tag=>new Node(tag),getElementById:id=>all(body).find(x=>x.id===id)};
    const btn=label=>all(body).find(el=>el.tag==='button'&&el.getAttribute('aria-label')===label);
    async function request(url,options={}){
      const b=options.body?structuredClone(options.body):null;
      requests.push({url,b});
      assert.equal(options.adoptProfile,false);
      if(url==='/api/professions/catalog')return professionCatalog();
      let value;
      if(url==='/api/professions')value=store.getProfessions(account);
      else if(url==='/api/professions/action')value=store.professionAction(account,b);
      else if(url==='/api/station/interactions')value=b?store.stationInteractionAction(account,b):get();
      else assert.fail('意外请求 '+url);
      return flow(structuredClone(value),b);
    }
    const c={document,console,crypto,AbortController,Date:class extends Date{static now(){return time;}},performance:{now:()=>time},
      sessionStorage:{setItem:(k,v)=>saved.set(k,v),getItem:k=>saved.get(k),removeItem:k=>saved.delete(k)},
      setInterval(fn){timers.add(fn);return fn;},clearInterval(fn){timers.delete(fn);},setTimeout(){},clearTimeout(){},
      addEventListener:(k,f)=>(callbacks[k]??=[]).push(f),removeEventListener(){},
      BoxAPI:{getProfile:()=>user,adopt(v){user=v;emit('box:profile',v);return v;},request},
      BoxOnline:{flushMovement:async()=>true},BoxScenes:{current:user.scene},
      BoxGame:{closePanels(){},openCitizenStatus:()=>c.BoxProfessions.openStatus(),
        moveTo(x,y,run,opts){move(x,y,user.scene,user.server);queueMicrotask(opts.onArrival);}}};
    c.window=c;
    for(const f of ['local-station-interactions.js','local-professions.js'])
      vm.runInNewContext(files(f),c,{filename:f});
    const pro=c.BoxProfessions,station=c.BoxStationInteractions.init({container:body});
    async function trash(){assert.ok(station.openStation('station-trash'));await settle();}
    async function tick(ms){shift(ms);for(const f of [...timers])f();await settle();}
    return {find,btn,pro,station,body,trash,tick,emit,api:c.BoxAPI,transform(f){flow=f;}};
  }
  return {store,account,requests,fill,page,move,profile,day,get,shift,saved,
    starts:()=>requests.filter(r=>r.b?.action==='boost'),posts:()=>requests.filter(r=>r.b?.targetId)};
}
async function boostPage(u){
  await u.pro.openStatus();u.btn('德智体双倍取材').click();
}
const start=u=>{u.btn('开启双倍').click();u.btn('确认开启双倍').click();};

test('从物件回公民状态，点三球读法，重复确认一次取两份，按截止时刻重读',async t=>{
  const p=await play(t);p.fill();
  const u=p.page(),before=p.profile();
  await u.trash();
  assert.match(u.find('.station-activity').textContent,/体 5\/5.*已集满/);
  u.btn('查看德智体与双倍取材').click();await settle();
  assert.equal(u.station.visible,false);
  const mark=u.find('.prof-status-mark');assert.match(mark.title,/运动.*翻找/);mark.click();
  assert.match(u.body.textContent,/修理.*涂鸦.*足球/);
  assert.match(u.body.textContent,/本机规则.*30 分钟.*勇气之翼/);
  assert.match(u.body.textContent,/余 5\/20/);
  u.btn('开启双倍').click();
  const back=u.btn('确认开启双倍');u.btn('再想想').click();back.click();
  assert.equal(p.starts().length,0);
  u.btn('开启双倍').click();const button=u.btn('确认开启双倍');
  button.click();button.click();await settle();
  assert.equal(p.starts().length,1);
  const state=p.day();
  assert.deepEqual(p.starts()[0].b,{action:'boost',owner:p.account,dayStart:state.dayStart,confirmed:true,requestId:state.requestId});
  assert.ok(state.active);assert.equal(before.revision,p.profile().revision);
  assert.match(u.find('.prof-ball-clock').textContent,/30:00/);
  u.btn('回场景取材').click();await u.trash();
  assert.match(u.find('.station-interaction-notice').textContent,/×2/);
  const take=u.btn('翻找垃圾箱');take.click();take.click();await settle();
  assert.equal(p.posts().length,1);assert.equal(p.profile().inventory.items.length,before.inventory.items.length+2);
  assert.match(u.find('.station-interaction-notice').textContent,/×2/);
  assert.doesNotMatch(u.find('.station-interaction-notice').textContent,/\+1/);
  await u.tick(30*minute-1);assert.match(u.find('.station-activity').textContent,/0:01/);
  await u.tick(1);assert.match(u.find('.station-activity').textContent,/已结束/);
  u.btn('翻找垃圾箱').click();await settle();
  assert.match(u.find('.station-interaction-notice').textContent,/×1/);
  assert.equal(p.profile().inventory.items.length,before.inventory.items.length+3);
});

test('双倍未满，真实互动只亮一格，重查不再跳点，旧版无三球也可取材',async t=>{
  const p=await play(t),u=p.page();
  await u.trash();u.btn('翻找垃圾箱').click();await settle();
  assert.match(u.find('.station-interaction-notice').textContent,/×1.*体 \+1/);
  assert.match(u.find('.station-activity').textContent,/体 1\/5/);
  u.btn('查看德智体与双倍取材').click();await settle();
  u.btn('状态帮助').click();
  assert.equal(u.btn('开启双倍').disabled,true);
  assert.equal(p.day().daily.sport,1);
  u.btn('回场景取材').click();
  const page=p.page();
  page.transform(data=>{if(data.professions)delete data.professions.citizen.activity;
    if(data.station)delete data.station.activity;
    if(data.receipt)delete data.receipt.activity;
    return data;});
  await page.pro.openStatus();assert.equal(page.btn('德智体双倍取材'),undefined);
  page.btn('状态帮助').click();assert.match(page.body.textContent,/运动看足球/);
  page.btn('知道了').click();page.btn('关闭公民状态').click();
  p.shift(minute);await page.trash();assert.equal(page.find('.station-activity'),null);
  page.btn('翻找垃圾箱').click();await settle();
  assert.match(page.find('.station-interaction-notice').textContent,/×1/);
  assert.equal(p.starts().length,0);
});

test('丢单后重新登录和换站，首次只查询，核对按钮只 GET。另一账号不接管',async t=>{
  const p=await play(t);p.fill();
  const u=p.page();await boostPage(u);
  u.transform((d,b)=>{if(b)throw Error('断线');return d;});
  start(u);await settle();
  assert.equal(p.saved.size,1);assert.ok(u.btn('开启双倍').disabled);
  assert.match(u.find('.prof-ball-note').textContent,/未确认/);
  u.emit('box:logout');p.move(630,295,'1',2);
  const v=p.page();await boostPage(v);
  const check=v.btn('核对开启');check.click();check.click();await settle();
  assert.equal(p.requests.at(-1).url,'/api/professions');
  assert.match(v.find('.prof-ball-note').textContent,/已核对原时段/);
  assert.match(v.find('.prof-ball-clock').textContent,/30:00/);
  assert.equal(p.starts().length,1);assert.equal(p.saved.size,0);
  v.api.adopt({...p.profile(),account:'7224499'});
  assert.equal(v.find('.prof-ball-clock'),null);
});

test('跨日迟到的成功回单不延到第二天，核对后只给今天的三球',async t=>{
  const p=await play(t,Date.UTC(2026,11,27,15,54));p.fill();
  const u=p.page();await boostPage(u);let complete;
  u.transform((d,b)=>b?new Promise(resolve=>{complete=()=>resolve(d);}):d);
  start(u);await settle();
  assert.equal(p.day().expiresAt-p.day().startedAt,minute);
  u.emit('box:scenechanged');p.shift(minute);
  complete();await settle();
  assert.equal(u.find('.prof-ball-clock'),null);assert.equal(p.saved.size,1);
  const v=p.page();await boostPage(v);
  v.btn('核对开启').click();await settle();
  assert.match(v.find('.prof-ball-note').textContent,/仅显示今天/);
  assert.ok(v.btn('开启双倍').disabled);assert.equal(p.starts().length,1);
  assert.equal(p.day().interactionsLeft,5);assert.equal(p.day().daily.sport,0);
});

test('零点放下未确认的单，早八点刷新互动配额，两次都只读一次',async t=>{
  const p=await play(t,Date.UTC(2026,11,27,15,54));p.fill();
  const v=p.page();await boostPage(v);v.btn('开启双倍').click();const old=v.btn('确认开启双倍');
  const n=p.requests.length;
  await v.tick(minute);old.click();await v.tick(1000);
  assert.equal(v.btn('确认开启双倍'),undefined);assert.ok(v.btn('开启双倍').disabled);
  assert.equal(p.requests.length,n+1);assert.match(v.body.textContent,/余 5\/20/);
  await v.tick(8*60*minute);await v.tick(500);
  assert.match(v.body.textContent,/余 20\/20/);
  assert.equal(p.requests.length,n+2);assert.equal(p.starts().length,0);
});

test('回执日期、开启号或时长错位，必须读本人状态核对，不能再点新单',async t=>{
  for(const swap of [
    d=>d.receipt.requestId=crypto.randomUUID(),d=>d.receipt.expiresAt++,d=>d.receipt.dayStart--,
    d=>d.professions.owner.account='7224499',d=>d.professions.citizen.daily.sport=3,
  ]){
    const p=await play(t);p.fill();const u=p.page();await boostPage(u);
    u.transform((d,b)=>{if(b)swap(d);return d;});
    start(u);await settle();assert.ok(u.btn('开启双倍').disabled);
    assert.match(u.body.textContent,/结果未确认/);
    u.btn('核对开启').click();await settle();assert.equal(p.starts().length,1);
    assert.match(u.find('.prof-ball-clock').textContent,/30:00/);
  }
});

test('双倍需同时核对两行材料，坏回包重试只看历史两份，时间与次数按最新状态',async t=>{
  const p=await play(t);p.fill();const u=p.page();await boostPage(u);start(u);await settle();
  u.btn('回场景取材').click();await u.trash();
  const before=u.api.getProfile().inventory.items.length;
  u.transform((d,b)=>{if(b&&!d.replayed)d.profile.inventory.items.pop();return d;});
  u.btn('翻找垃圾箱').click();await settle();
  assert.equal(u.api.getProfile().inventory.items.length,before);
  assert.match(u.body.textContent,/两份材料尚未核对/);
  await u.tick(31*minute);
  assert.equal(u.find('.station-interaction-action').textContent,'重试确认结果');
  u.btn('翻找垃圾箱').click();await settle();
  assert.equal(p.posts().length,2);
  assert.deepEqual(p.posts()[1].b,p.posts()[0].b);
  assert.equal(u.api.getProfile().inventory.items.length,before+2);
  assert.match(u.find('.station-interaction-notice').textContent,/×2.*核对原单/);
  assert.match(u.find('.station-activity').textContent,/今日双倍已结束/);
  assert.equal(p.day().interactionsLeft,4);
});

test('一次材料交付只亮对应一球，拒绝错组，不把重读原单显示成又加了一点',async t=>{
  const p=await play(t),u=p.page();
  await u.trash();u.transform((d,b)=>{if(b&&!d.replayed)d.receipt.activity.kind='care';return d;});
  u.btn('翻找垃圾箱').click();await settle();
  assert.match(u.body.textContent,/三球记录未核对/);
  u.btn('翻找垃圾箱').click();await settle();
  assert.equal(p.day().daily.sport,1);assert.equal(p.day().daily.care,0);
  assert.doesNotMatch(u.find('.station-interaction-notice').textContent,/\+1/);
  assert.match(u.find('.station-interaction-notice').textContent,/核对原单/);
});

test('职业课程刚完成按同日真实变化提示德 +1，不论重看还是补发旧单都不重复提示',async t=>{
  for(const old of [false,true]){
    const p=await play(t),u=p.page();
    await u.pro.open();u.pro.showCourse('chef-food');
    u.btn('开始学习本课').click();await settle();
    u.transform((d,b)=>{if(old&&b?.action==='finish')d.replayed=true;return d;});
    await u.tick(8100);
    assert.equal(p.day().daily.care,1);
    if(old)assert.equal(u.find('.prof-receipt'),null);
    else assert.match(u.find('.prof-receipt').textContent,/德 · 关爱 \+1/);
  }
});

test('空位不足和互动配额已满时拒绝开启，双倍只剩一个空位不能发起取材',async t=>{
  const p=await play(t);p.fill();
  const u=p.page();
  u.transform(d=>{const a=d.professions.citizen.activity;a.roomForTwo=a.ready=false;return d;});
  await boostPage(u);
  assert.match(u.find('.prof-ball-clock').textContent,/空位/);
  assert.ok(u.btn('开启双倍').disabled);
  u.transform(d=>d);u.btn('重读进度').click();await settle();
  assert.equal(u.btn('开启双倍').disabled,false);
  u.transform(d=>{const a=d.professions.citizen.activity;a.interactionsLeft=0;a.ready=false;return d;});
  u.btn('重读进度').click();await settle();
  assert.match(u.find('.prof-ball-clock').textContent,/次数已用完/);
  assert.ok(u.btn('开启双倍').disabled);assert.equal(p.starts().length,0);
  u.transform(d=>d);u.btn('重读进度').click();await settle();start(u);await settle();
  u.btn('回场景取材').click();
  u.transform(d=>{d.station.activity.roomForTwo=false;d.station.targets[0].unavailableReason='inventory-full';return d;});
  await u.trash();assert.match(u.find('.station-interaction-notice').textContent,/需要两个空位/);
  assert.ok(u.btn('翻找垃圾箱').disabled);assert.equal(p.posts().length,0);
});
