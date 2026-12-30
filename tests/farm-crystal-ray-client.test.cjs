const test=require('node:test'),assert=require('node:assert/strict'),{randomUUID}=require('node:crypto');
const {setup,makeFarm,settle,label}=require('./farm-progress-harness.cjs');
const posts=e=>e.requests.filter(r=>r.options?.method==='POST');
const plot=(e,id=0)=>e.get('[data-plot="'+id+'"]');
const tool=e=>e.get('#farmLayer').dataset.tool;
const gem=e=>e.get('.farm-crystals');
function farm(){
  const f={...makeFarm(),magicCrystals:5,nextPlot:{plot:4,cost:99},
    boostRules:{maxAttempts:5,maxBonus:10,crystalCost:1,requiresPlantIdentity:true,allowedOnMature:false}};
  for(let id=0;id<3;id++)Object.assign(f.plots[id],{cropId:'22000002',plantedAt:1000+id,readyAt:140000,
    ready:false,canBoost:true,boostAttempts:0,boostBonus:0});
  return f;
}
async function ready(f=farm()){
  const e=setup();await e.load(f);return e;
}
async function ack(e,f,index=0){
  const req=posts(e)[index],{requestId,plot:id,plantedAt,cropId}=req.options.body,view=structuredClone(f);
  const plant=view.plots[id];plant.boostAttempts++;view.magicCrystals--;
  e.ack(req,view,{requestId,replayed:false,receiptId:randomUUID(),
    boost:{cropId,plot:id,plantedAt,attempts:plant.boostAttempts,addedBonus:0,success:false,
      rolledBonus:0,totalBonus:0,crystalDelta:-1,crystalCost:1}});
  await settle();return view;
}
test('射线连续命中两株，只按回单扣晶；连按、旧按钮与落地空白不多照一株',async()=>{
  const f=farm(),e=await ready(f);gem(e).click();const old=plot(e);
  assert.equal(gem(e).getAttribute('aria-pressed'),'true');
  old.emit('click',{target:old.querySelector('.farm-plant-hit')});old.click();plot(e,1).click();
  assert.equal(posts(e).length,1);assert.equal(gem(e).textContent,'5');
  const next=await ack(e,f);assert.equal(gem(e).textContent,'4');assert.equal(tool(e),'boost');
  old.click();plot(e,1).click();assert.equal(posts(e).length,2);
  await ack(e,next,1);assert.equal(gem(e).textContent,'3');assert.equal(tool(e),'boost');
  assert.notEqual(posts(e)[0].options.body.requestId,posts(e)[1].options.body.requestId);
  for(const [i,r] of posts(e).entries()){
    const b=r.options.body;
    assert.deepEqual(structuredClone(b),{action:'boost',plot:i,cropId:'22000002',plantedAt:1000+i,requestId:b.requestId});
  }
  assert.equal(e.api.handleStageClick({}),false);assert.equal(tool(e),'');
  plot(e,2).click();assert.ok(e.get('.farm-boost'));assert.equal(posts(e).length,2);
});

test('空草地、空盆、外部点击、泥土和 Esc 都只收起射线，水壶和阳光保留',async()=>{
  for(const cancel of [
    e=>e.get('.farm-free-bed').click(),e=>plot(e,3).click(),e=>e.emit('pointerdown'),
    e=>plot(e).emit('click',{target:plot(e).querySelector('.farm-bed-image')}),
    e=>e.api.handleKeydown({key:'Escape',preventDefault(){},stopPropagation(){}}),
    e=>e.api.close(),e=>e.emit('blur'),e=>gem(e).click()
  ]){
    const e=await ready();gem(e).click();assert.equal(tool(e),'boost');
    cancel(e);assert.equal(tool(e),'');assert.equal(posts(e).length,0);
    const notice=e.get('.farm-notice');assert.ok(!notice||notice.hidden||!notice.textContent.includes('连续点生长'));
    e.api.close();plot(e).click();assert.ok(e.get('.farm-boost'));
  }
  const e=await ready();gem(e).click();e.get('.farm-sun').click();
  assert.equal(tool(e),'sun');e.api.handleStageClick({});assert.equal(tool(e),'sun');
  plot(e).click();assert.equal(posts(e)[0].options.body.action,'sun');
  const w=await ready();w.api.showDrawer('tools');label(w,'浇水壶').click();
  assert.equal(tool(w),'water');w.emit('pointerdown');plot(w).click();
  assert.equal(posts(w)[0].options.body.action,'water');
});
test('成熟果实在射线下打开详情，金星、阳光与水滴快捷键只执行各自的动作',async()=>{
  const f=farm();Object.assign(f.plots[0],{ready:true,readyAt:90000});
  const e=await ready(f);gem(e).click();plot(e).emit('click',{target:plot(e).querySelector('.farm-plant-hit')});
  assert.equal(tool(e),'');assert.equal(posts(e).length,0);assert.ok(e.get('.farm-boost').disabled);
  label(e,'关闭').click();gem(e).click();e.get('.farm-quick-harvest').click();
  assert.equal(tool(e),'');assert.equal(posts(e)[0].options.body.action,'harvest');
  for(const kind of ['sun','water']){
    const g=farm();g.plots[0][kind==='sun'?'needsSun':'needsWater']=true;
    const x=await ready(g);gem(x).click();x.get('.farm-quick-'+kind).click();
    assert.equal(tool(x),'');assert.equal(posts(x)[0].options.body.action,kind);
  }
});

test('服务器时钟恰好达到成熟时禁用新照射；旧面板、旧规则和未来播种均不扣',async()=>{
  const f=farm();f.plots[0].readyAt=100001;
  const e=await ready(f);plot(e).click();const old=e.get('.farm-boost');assert.equal(old.disabled,false);
  e.tick(1);await settle();assert.ok(old.disabled);old.click();assert.equal(posts(e).length,0);
  label(e,'关闭').click();gem(e).click();plot(e).click();
  assert.equal(tool(e),'');assert.ok(e.get('.farm-boost').disabled);assert.equal(posts(e).length,0);
  const a=await ready();plot(a).click();const prior=a.get('.farm-boost');
  const data=farm();data.plots[0].plantedAt+=3;
  const refresh=a.api.refresh();await settle();a.ack(a.requests.at(-1),data);await refresh;
  prior.click();assert.equal(posts(a).length,0);
  for(const stale of [g=>delete g.boostRules.requiresPlantIdentity,g=>g.boostRules.allowedOnMature=true,
    g=>g.plots[0].plantedAt=150000,g=>g.magicCrystals=0,g=>g.plots[0].boostBonus=10]){
    const g=farm();stale(g);const x=await ready(g);plot(x).click();assert.ok(x.get('.farm-boost').disabled);
    label(x,'关闭').click();gem(x).click();plot(x).click();assert.equal(posts(x).length,0);
  }
});

test('换株或刚成熟由服务端拒绝，停止射线，刷新后没有后继写入，迟到回执也不复开射线',async()=>{
  for(const code of ['FARM_PLANT_CHANGED','FARM_BOOST_MATURE','INVALID_PLANT_IDENTITY','BOOST_REQUEST_CONFLICT']){
    const e=await ready();gem(e).click();plot(e).click();
    posts(e)[0].reject(Object.assign(Error('该株无法照射'),{code,status:code==='INVALID_PLANT_IDENTITY'?400:409}));
    await settle();assert.equal(tool(e),'');assert.equal(e.requests.at(-1).url,'/api/farm');
    const next=farm();next.plots[0].plantedAt=90000;e.ack(e.requests.at(-1),next);await settle();
    plot(e).click();assert.equal(posts(e).length,1);assert.equal(gem(e).textContent,'5');
    assert.equal(gem(e).dataset.check,'false');
  }
  const e=await ready();gem(e).click();plot(e).click();e.emit('click');
  await ack(e,farm());assert.equal(tool(e),'');assert.equal(gem(e).textContent,'4');
});

async function actual(t){
  const {createStore}=await import('../server/store.mjs');
  let now=Date.UTC(2026,11,27,5),live=null;
  const store=createStore({filename:':memory:',now:()=>now,accountNumber:()=> '7240118',
    getLiveActor:(a,c)=>c?.sessionId===live?.sessionId?live:null});
  t.after(()=>store.close());
  const {account}=store.createUser({name:'莓田',passwordHash:'scrypt$ray-tests'});
  const ctx=store.createSession(account),saved=new Map();
  const go=server=>{
    store.savePosition(account,{server,scene:'farm',visitOwner:account});
    live={account,server,scene:'farm',owner:account,sessionId:ctx.sessionId};
  };
  const read=()=>store.getFarm(account),send=b=>store.farmAction(account,structuredClone(b),ctx);
  go(1);
  const cropId='22000002';
  send({action:'buy',cropId,quantity:4});
  for(const plot of [0,1]){
    const {planting}=send({action:'sow',cropId,plot});
    for(const action of ['water','sun'])send({action,...planting});
  }
  const open=async()=>{
    const e=setup({catalog:store.lifeCatalog()});
    e.context.sessionStorage={setItem:(k,v)=>saved.set(k,v),getItem:k=>saved.get(k),removeItem:k=>saved.delete(k)};
    e.setProfile(store.getProfile(account));
    e.requests[0].resolve(store.lifeCatalog());await settle();
    assert.equal(e.requests.at(-1).url,'/api/farm');e.requests.at(-1).resolve(read());await settle();
    return e;
  };
  function replant(){
    now=read().farm.plots[0].readyAt;
    send({action:'harvest',plot:0});send({action:'sow',cropId,plot:0});
  }
  return {go,open,replant,read,send,saved};
}
test('同种重播时老画面不能扣到新株，已成功的旧单在新站和新株旁只核对',async t=>{
  const p=await actual(t),e=await p.open(),start=p.read().farm;
  assert.ok(start.magicCrystals>=2);
  gem(e).click();plot(e).click();const req=posts(e)[0],done=p.send(req.options.body);
  assert.equal(done.farm.magicCrystals,start.magicCrystals-1);
  req.reject(Error('丢失回执'));await settle();
  assert.equal(tool(e),'');assert.ok(p.saved.size);e.scene('home');
  p.replant();p.go(2);
  const current=p.read().farm,v=await p.open();
  assert.notEqual(current.plots[0].plantedAt,req.options.body.plantedAt);
  assert.equal(gem(v).dataset.check,'true');gem(v).click();
  const check=posts(v)[0];assert.deepEqual(structuredClone(check.options.body),{...structuredClone(req.options.body),check:true});
  const again=p.send(check.options.body);
  assert.ok(again.replayed);assert.equal(done.receiptId,again.receiptId);
  check.resolve(again);await settle();assert.equal(p.saved.size,0);
  assert.equal(gem(v).dataset.check,'false');assert.equal(tool(v),'');
  assert.equal(v.get('.farm-care-effect'),null);
  assert.equal(p.read().farm.magicCrystals,current.magicCrystals);
  assert.equal(p.read().farm.plots[0].boostAttempts,0);
});

test('同样的草莓改日重播后，未送达的旧照射被拒绝，确认新株不跟单',async t=>{
  const p=await actual(t),u=await p.open();
  gem(u).click();p.replant();
  const before=p.read().farm;plot(u).click();
  const r=posts(u)[0],body=r.options.body;
  assert.notEqual(body.plantedAt,before.plots[0].plantedAt);
  let error;
  try{p.send(body);}catch(ex){error=ex;}
  assert.equal(error?.code,'FARM_PLANT_CHANGED');
  r.reject(error);await settle();
  u.requests.at(-1).resolve(p.read());await settle();
  assert.equal(tool(u),'');assert.equal(p.saved.size,0);
  plot(u).click();
  assert.equal(posts(u).length,1);assert.equal(p.read().farm.plots[0].boostAttempts,0);
  assert.equal(p.read().farm.magicCrystals,before.magicCrystals);
});

test('原单未成交时，核对按钮只读，待用户重新选择后才照射下一盆',async t=>{
  const p=await actual(t),e=await p.open(),before=p.read().farm.magicCrystals;
  gem(e).click();plot(e).click();posts(e)[0].reject(Error('断线'));await settle();
  e.requests.at(-1).resolve(p.read());await settle();
  assert.equal(gem(e).dataset.check,'true');gem(e).click();
  const check=posts(e)[1];assert.equal(check.options.body.check,true);
  let error;try{p.send(check.options.body);}catch(ex){error=ex;}
  assert.equal(error?.code,'FARM_BOOST_REFRESH');check.reject(error);await settle();
  e.requests.at(-1).resolve(p.read());await settle();
  assert.equal(p.saved.size,0);assert.equal(tool(e),'');assert.equal(p.read().farm.magicCrystals,before);
  gem(e).click();plot(e,1).click();
  const r=posts(e)[2],result=p.send(r.options.body);
  r.resolve(result);await settle();
  assert.equal(p.saved.size,0);assert.equal(tool(e),'boost');
  assert.equal(gem(e).textContent,String(before-1));assert.equal(p.read().farm.plots[1].boostAttempts,1);
});

test('标签不支持会话存储时，换号不展示别人的单，原号同窗换站可手动查回',async()=>{
  const e=await ready(),me=e.profile,first=farm();
  assert.equal(e.context.sessionStorage,undefined);
  gem(e).click();plot(e).click();const order=posts(e)[0];
  order.reject(Error('offline'));await settle();
  e.ack(e.requests.at(-1),first);await settle();
  assert.equal(gem(e).dataset.check,'true');
  e.setProfile({...me,account:'TEST-2',server:2,revision:3});await settle();
  const theirs={...farm(),owner:{account:'TEST-2',name:'同伴'}};
  e.ack(e.requests.at(-1),theirs);await settle();
  assert.equal(gem(e).dataset.check,'false');
  e.setProfile({...me,server:2,revision:4});await settle();
  e.ack(e.requests.at(-1),first);await settle();
  assert.equal(gem(e).dataset.check,'true');assert.equal(posts(e).length,1);
  gem(e).click();
  assert.deepEqual(structuredClone(posts(e)[1].options.body),{...structuredClone(order.options.body),check:true});
});
