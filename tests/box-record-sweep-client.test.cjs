const {test}=require('node:test'),assert=require('node:assert/strict');
const vm=require('node:vm'),{readFileSync}=require('node:fs');
const {setup,settle}=require('./helpers/home-client-fixture.cjs');
const source=readFileSync(require.resolve('../public/legacy/local-yard.js'),'utf8');

async function visit(mode='friend'){
  const h=setup(),c=h.context,viewer=h.profile.account,account=mode==='mine'?viewer:'2255880';
  const p={...h.profile,scene:'home',server:1,visitOwner:account};h.adopt(p);
  const owner={account,name:'伙伴',growth:{level:2,percent:95,growthRules:'local-yard-v1'}};
  const yard={day:21001,owner,viewer,eligible:false,envelope:false,dirty:true,hearts:[]};
  c.AbortController=AbortController;c.setInterval=()=>1;c.clearInterval=()=>{};
  c.document.getElementById=id=>h.get('#'+id);
  const create=c.document.createElement;
  c.document.createElement=tag=>{
    const el=create(tag);el.classList.contains=name=>el.className.split(/\s+/).includes(name);
    el.style.setProperty=(k,v)=>{el.style[k]=v;};return el;
  };
  c.BoxSocial={ownerForScene:()=>account};c.BoxScenes.current='home';
  c.BoxOnline={async ensureSceneProfile(opt){assert.ok(opt.isCurrent());}};
  c.BoxGame={sweepBoard:mode==='none'?null:{account:viewer,server:mode==='other'?2:1}};
  vm.runInNewContext(source,c);c.BoxYard.init();
  const reply=async(i,data)=>{h.requests[i].resolve({yard,...data});await settle();};
  await reply(0,{});h.get('.yt-litter').click();await settle();
  await reply(1,{sweep:{ticket:'broom',remainingMs:3000}});
  assert.ok(h.get('.yard-sweeping'));assert.equal(h.get('.yard-sweep-score'),null);
  const [id,t]=[...h.timers].find(([,x])=>x.delay===3075);h.timers.delete(id);t.fn();await settle();
  assert.equal(h.requests[2].options.body.ticket,'broom');
  await reply(2,{yard:{...yard,dirty:false},homeReward:{happiness:1}});
  assert.equal(h.get('.yt-litter'),null);assert.ok(h.get('.yard-reward'));
  const confirm=async(n,patch={})=>reply(3,{record:{account:viewer,scene:'home',server:1,goals:{sweep:100},progress:{sweep:n},step:n===100?4:3,...patch}});
  return {c,h,confirm};
}
test('好友小家 · 乐翻翻只在三秒实扫结算后核真实进度，读档不二次提交',async()=>{
  for(const n of [1,99,100]){
    const {h,confirm}=await visit();
    assert.equal(h.requests.length,4);assert.equal(h.requests[3].url,'/api/box-record');
    assert.equal(h.requests[3].options.method,'GET');assert.equal(h.get('.yard-sweep-score'),null);
    await confirm(n);
    const msg=h.get('.yard-sweep-score').textContent;
    assert.ok(msg.includes(' '+n+' / 100'));assert.equal(msg.includes('第三关通过'),n===100);
    assert.deepEqual(h.requests.slice(1,3).map(r=>r.options.body.action),['start','sweep']);
  }
});
test('好友小家 · 自家、普通拜访和非原站的访客不弹出挑战成绩',async()=>{
  for(const mode of ['mine','none','other']){
    const {h}=await visit(mode);
    assert.equal(h.requests.length,3);assert.equal(h.get('.yard-sweep-score'),null);
  }
});
test('好友小家 · 错账号、迟到的进度单、未过关或越界均不报完成，核对失败不重发扫帚',async()=>{
  for(const bad of [{account:'wrong'},{server:2},{scene:'2'},{step:3},{progress:{sweep:101}},{goals:{sweep:99}}]){
    const {h,confirm}=await visit();await confirm(100,bad);assert.equal(h.get('.yard-sweep-score'),null);
  }
  const {h,c,confirm}=await visit();c.BoxScenes.current='2';await confirm(100);
  assert.equal(h.get('.yard-sweep-score'),null);
  const e=await visit();e.h.requests[3].reject(new Error('lost'));await settle();
  assert.equal(e.h.requests.length,4);assert.equal(e.h.get('.yard-sweep-score'),null);
});
