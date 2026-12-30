import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createStore} from '../server/store.mjs';
import counter from './helpers/scene-counter.cjs';

const page='#contribution',itemId='60040002';
const text=u=>u.elements.filter(e=>e.isConnected).map(e=>e.textContent).join('\n');
const row=(u,cls)=>u.elements.find(e=>e.isConnected&&e.className===cls);
const storage=()=>{const map=new Map();return {getItem:k=>map.get(k),setItem:(k,v)=>map.set(k,v)};};
const tick=()=>new Promise(resolve=>setImmediate(resolve));
function world(t){
  let live;
  const store=createStore({filename:':memory:',now:()=>Date.parse('2013-01-30T12:00:00+08:00'),
    accountNumber:()=> '7330091',getPresence:()=>({authenticated:true,online:true}),
    getLiveActor:(a,ctx)=>!ctx||ctx.sessionId===live?.sessionId?live:null});
  t.after(()=>store.close());
  const {account:a}=store.createUser({name:'猫尾草',passwordHash:'scrypt$test-only-book'});
  const ctx=store.createSession(a);
  function visit(scene,server=1,owner='',teamId=null){
    store.savePosition(a,{scene,server,visitOwner:owner,visitTeamId:teamId});
    live={scene,server,owner,teamId,sessionId:ctx.sessionId,moving:false,pose:null};
  }
  const read=()=>store.getKuntaClub(a,ctx),post=b=>store.kuntaClubAction(a,b,ctx);
  visit('9');post({action:'join',ticket:read().club.ticket,requestId:randomUUID()});
  visit('midao');store.yinweiMissionAction(a,{action:'guard',missionId:1});
  store.kuntaAction(a,{action:'enroll',expectedRevision:0,requestId:randomUUID()},ctx);
  const id=store.teamAction(a,{action:'create',name:'山茶堂',announcement:'共同训练'}).team.id;
  visit('tang',1,a,id);
  const g=store.getTeamGrowth(a).growth;
  store.teamGrowthAction(a,{action:'donate',amount:2000,teamId:id,version:g.rules.version,
    expectedRevision:g.revision,requestId:randomUUID()});
  return {read,post,visit,id,a};
}
async function view(data,hash=page,sessionStorage=storage()){
  const ui=counter('kunta-club',data.profile.scene,hash,{sessionStorage},structuredClone(data.profile));
  assert.equal(ui.requests[0].url,'/api/kunta-club');await ui.reply(data);return ui;
}
function confirm(ui){
  ui.btn('兑换 1 瓶').click();
  const yes=ui.btn('确定');yes.click();yes.click();
  const req=ui.requests.at(-1);assert.equal(req.url,'/api/kunta-club/action');assert.equal(req.adoptProfile,false);
  return structuredClone(req.body);
}
async function lost(ui,error=Error('连接断开')){
  ui.pending.shift().reject(error);await tick();
}
function sample(){
  const account='7330001',server=1,scene='9',day='2013-01-31';
  const profile={account,name:'木羽',scene,server,revision:3,inventory:{items:[['昆塔会令牌','12067',3]],caps:[['scarfw','白头巾']]}};
  const club={account,scene,server,ticket:'a'.repeat(32),member:true,scarf:true,guard:{level:1,lessons:0},
    contribution:{teamId:8,teamName:'本堂',day,total:6,spent:0,balance:6,daily:10,limit:10,
      war:{warId:randomUUID(),at:Date.parse('2013-01-31T04:00:00Z'),day,points:0},
      latest:null,itemId,name:'小瓶药水',energy:3,price:1,stock:0,full:false,ticket:'b'.repeat(32)}};
  return {profile,club};
}

test('昆塔手册 · 从原入口预览并取消，再确认实际兑换一次，余额、背包和堂籍各自核对',async t=>{
  const x=world(t),ui=await view(x.read(),'');
  assert.ok(ui.btn('去练功'));assert.ok(ui.btn('去隐卫道场'));
  ui.btn('堂战贡献 · 换药').click();await ui.reply(x.read());
  assert.equal(row(ui,'club-balance').textContent,2);
  assert.match(text(ui),/累计 2　已用 0/);
  ui.btn('兑换 1 瓶').click();assert.match(text(ui),/可用贡献 2 → 1/);
  ui.btn('再想想').click();assert.equal(ui.requests.length,2);
  const order=confirm(ui);
  assert.deepEqual(Object.keys(order).sort(),['action','confirmed','itemId','price','requestId','teamId','ticket']);
  assert.equal(ui.requests.length,3);assert.equal(order.ticket,x.read().club.contribution.ticket);
  const result=x.post(order);await ui.reply(result);
  assert.equal(ui.adopted.length,1);assert.equal(row(ui,'club-balance').textContent,1);
  assert.match(text(ui),/药水 0 → 1 瓶/);assert.match(text(ui),/尚未使用/);
  assert.deepEqual(ui.owner.inventory.items.at(-1),['小瓶药水',itemId,3]);
  assert.equal(x.read().club.contribution.total,2);
  ui.btn('道场行囊').click();
  assert.deepEqual(structuredClone(ui.messages[0]),{type:'box-world:journey-go',rule:'kuntaClub',destination:'pack',
    target:{account:x.a,scene:'tang',server:1}});
  assert.equal(ui.requests.length,3);
});

test('昆塔手册 · 失去回单后同页查单只读，未收到的支付不补交',async t=>{
  const x=world(t),ui=await view(x.read()),order=confirm(ui);
  await lost(ui);ui.btn('核对收据').click();
  const check=structuredClone(ui.requests.at(-1).body);assert.deepEqual(check,{...order,check:true});
  let error;
  try{x.post(check);}catch(e){error=e;}
  assert.equal(error?.code,'CLUB_MISSING');
  await lost(ui,error);
  assert.equal(ui.requests.length,3);assert.equal(x.read().club.contribution.stock,0);
  ui.btn('刷新').click();await ui.reply(x.read());assert.ok(ui.btn('兑换 1 瓶'));
  assert.equal(ui.requests.at(-1).method,'GET');
});

test('昆塔手册 · 换站重开只查原单，保留当前余额与最新库存，旧页迟到不能覆盖',async t=>{
  const x=world(t),cache=storage(),old=await view(x.read(),page,cache);
  const order=confirm(old),first=x.post(order);old.events.pagehide();
  x.visit('9',3);x.post({...order,requestId:randomUUID(),ticket:x.read().club.contribution.ticket});
  const now=await view(x.read(),page,cache);assert.equal(now.btn('兑换 1 瓶'),undefined);
  now.btn('核对原单').click();
  const check=structuredClone(now.requests.at(-1).body);assert.deepEqual(check,{...order,check:true});
  await now.reply(x.post(check));assert.match(text(now),/原单 · 2013-01-30 · 第 1 站/);
  assert.equal(row(now,'club-balance').textContent,0);assert.match(text(now),/背包 2 瓶/);
  assert.equal(now.btn('兑换 1 瓶').disabled,true);
  await old.reply(first);assert.equal(old.adopted.length,0);
  now.btn('返回手册').click();assert.doesNotMatch(text(now),/欢迎入会/);
  assert.ok(now.btn('堂战贡献 · 换药'));
});

test('昆塔手册 · 拒绝错单、错库存、错日期和错误金额，决不认领旧回执',async t=>{
  const x=world(t),data=x.read(),ui=await view(data),body=confirm(ui),paid=x.post(body);
  const bad=structuredClone(paid);bad.receipt.changed=false;
  await ui.reply(bad);assert.equal(ui.adopted.length,0);assert.ok(ui.btn('核对收据'));
  ui.btn('核对收据').click();
  const replay=x.post(structuredClone(ui.requests.at(-1).body));replay.receipt.before++;replay.receipt.after++;
  await ui.reply(replay);assert.ok(ui.btn('核对收据'));assert.equal(ui.adopted.length,0);
  ui.btn('核对收据').click();await ui.reply(x.post(structuredClone(ui.requests.at(-1).body)));
  assert.equal(ui.adopted.length,1);assert.match(text(ui),/只核对了原单/);
  for(const patch of [{stock:1},{total:4},{price:0},{daily:12},{war:{...sample().club.contribution.war,day:'2013-02-01'}}]){
    const s=sample();Object.assign(s.club.contribution,patch);const u=await view(s);
    assert.equal(u.btn('兑换 1 瓶'),undefined);assert.match(text(u),/收据没有核对上/);
  }
});

test('昆塔手册 · 未登记、未入堂、满仓、满日上限和旧手册仍有安全出口',async()=>{
  const old=sample();delete old.club.contribution;
  const manual=await view(old);assert.ok(manual.btn('昆塔秘籍'));assert.equal(manual.btn('堂战贡献 · 换药'),undefined);
  const ready=sample();ready.club.guard=null;
  const visitor=await view(ready);assert.match(text(visitor),/当日已满，贡献 \+0/);
  assert.equal(visitor.btn('兑换 1 瓶').disabled,false);visitor.btn('找铁甲守卫').click();
  assert.equal(visitor.messages[0].destination,'guard');
  const none=sample();none.club.contribution=null;const outside=await view(none);
  assert.equal(outside.btn('兑换 1 瓶'),undefined);outside.btn('堂花名册').click();assert.equal(outside.messages[0].destination,'teams');
  const full=sample();full.profile.inventory.items.push(...Array(9999).fill(['材料','12000',3]));full.club.contribution.full=true;
  const bag=await view(full);assert.equal(bag.btn('兑换 1 瓶').disabled,true);assert.match(text(bag),/普通道具已满/);
  bag.btn('去本堂打堂战').click();assert.equal(bag.messages[0].destination,'war-8');
  assert.equal(bag.messages[0].target.account,full.profile.account);assert.equal(bag.requests.length,1);
});

test('昆塔手册 · 确认中换人、换站、换堂或背包变化，不发旧支付',async()=>{
  for(const patch of [{account:'7330002'},{server:2},{visitTeamId:3},{revision:4,inventory:{...sample().profile.inventory,items:[]}}]){
    const ui=await view(sample());ui.btn('兑换 1 瓶').click();Object.assign(ui.owner,patch);
    ui.btn('确定').click();await tick();assert.equal(ui.requests.length,1);
  }
});

test('昆塔手册 · 待核单按人隔离，断线或离堂后只取旧收据，不带回旧贡献',async t=>{
  const x=world(t),cache=storage(),first=await view(x.read(),page,cache);
  const order=confirm(first),paid=x.post(order);
  await lost(first);first.events.pagehide();
  const other=await view(sample(),page,cache);
  assert.equal(other.btn('核对原单'),undefined);assert.ok(other.btn('兑换 1 瓶'));
  const now=x.read();now.club.contribution=null;
  const again=await view(now,page,cache);
  assert.match(text(again),/还未加入堂/);again.btn('核对原单').click();
  assert.deepEqual(structuredClone(again.requests.at(-1).body),{...order,check:true});
  await again.reply({...now,replayed:true,receipt:paid.receipt});
  assert.match(text(again),/只核对了原单/);
  assert.equal(again.btn('去本堂打堂战'),undefined);assert.equal(again.btn('兑换 1 瓶'),undefined);
  assert.equal(row(again,'club-balance'),undefined);
});
