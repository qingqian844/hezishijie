import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {randomUUID} from 'node:crypto';
import {createStore} from '../server/store.mjs';
import counter from './helpers/scene-counter.cjs';

const root={window:{},document:{}};
vm.runInNewContext(readFileSync(new URL('../public/legacy/local-inventory.js',import.meta.url),'utf8'),root);
const {BoxInventory}=root.window;
const storage=()=>{const cache=new Map();return {getItem:k=>cache.get(k),setItem:(k,v)=>cache.set(k,v)};};
const words=u=>u.elements.filter(e=>e.isConnected).map(e=>e.textContent).join('\n');
const tick=()=>new Promise(resolve=>setImmediate(resolve));
function fixture(t){
  let actor;
  const store=createStore({filename:':memory:',now:()=>Date.parse('2013-01-31T09:00:00+08:00'),
    accountNumber:()=> '7330181',getPresence:()=>({authenticated:true,online:true}),
    getLiveActor:(a,ctx)=>!ctx||ctx.sessionId===actor?.sessionId?actor:null});
  t.after(()=>store.close());
  const {account:a}=store.createUser({name:'锦鲤',passwordHash:'scrypt$test-only-colours'});
  const ctx=store.createSession(a);
  function visit(scene,server=1,owner='',teamId=null){
    store.savePosition(a,{scene,server,visitOwner:owner,visitTeamId:teamId});
    actor={scene,server,owner,teamId,sessionId:ctx.sessionId,moving:false,pose:null};
  }
  const read=()=>store.getKuntaClub(a,ctx),post=b=>store.kuntaClubAction(a,b,ctx);
  visit('9');
  post({action:'join',ticket:read().club.ticket,requestId:randomUUID()});
  store.updateProfile(a,{outfit:{hat:'scarfw'}});
  const id=store.teamAction(a,{action:'create',name:'锦绣堂',announcement:'共同训练'}).team.id;
  visit('tang',1,a,id);
  function donate(amount){
    const g=store.getTeamGrowth(a).growth;
    store.teamGrowthAction(a,{action:'donate',teamId:id,amount,version:g.rules.version,
      expectedRevision:g.revision,requestId:randomUUID()});
  }
  donate(2000);
  return {read,post,visit,donate,a};
}
async function page(data,sessionStorage=storage(),open=true){
  const u=counter('kunta-club',data.profile.scene,'',{sessionStorage,BoxInventory},structuredClone(data.profile));
  await u.reply(data);
  if(open){
    (u.btn('堂员变色头巾')||u.btn('领巾待核对')).click();
    assert.equal(u.requests.at(-1).method,'GET');await u.reply(data);
  }
  return u;
}
function commit(u,label){
  u.btn(label).click();const yes=u.btn('确定');yes.click();yes.click();
  const req=u.requests.at(-1);
  assert.equal(req.url,'/api/kunta-club/action');assert.equal(req.adoptProfile,false);
  return structuredClone(req.body);
}
async function reject(u,error=Error('中断')){
  u.pending.shift().reject(error);await tick();
}
test('变色头巾 · 从手册先换药，再按累计跨色领取，不代戴。取消和连点不多领',async t=>{
  const x=fixture(t),u=await page(x.read(),storage(),false);
  u.btn('堂战贡献 · 换药').click();await u.reply(x.read());
  const potion=commit(u,'兑换 1 瓶');assert.equal(potion.action,'exchangeTonic');
  await u.reply(x.post(potion));u.btn('返回手册').click();u.btn('堂员变色头巾').click();
  const data=x.read(),{contribution:g,scarves:q}=data.club;
  assert.equal(g.balance,1);assert.equal(q.total,2);
  await u.reply(data);
  assert.match(words(u),/累计 2 点/);assert.equal(u.btn('还差 1 点').disabled,true);
  const preview=u.elements.filter(e=>e.isConnected&&e.tag==='img');
  assert.equal(preview.length,8);
  for(const [i,img] of preview.slice(1).entries())assert.equal(img.style.filter,BoxInventory.scarfFilter(String(10199+i)));
  const before=u.requests.length;
  u.btn('领取绿色头巾').click();assert.match(words(u),/不扣贡献，不自动佩戴/);u.btn('再想想').click();
  assert.equal(u.requests.length,before);
  const green=commit(u,'领取绿色头巾');assert.equal(u.requests.length,before+1);
  assert.deepEqual(green,{action:'claimScarf',teamId:q.teamId,itemId:'10200',confirmed:true,ticket:q.ticket,requestId:green.requestId});
  const result=x.post(green);await u.reply(result);
  assert.deepEqual(result.club.contribution,g);assert.equal(u.owner.outfit.hat,'scarfw');
  assert.deepEqual(u.owner.inventory.caps.at(-1),['10200','绿色头巾',0,'Infinity','club-v1']);
  assert.ok(u.btn('领取黄色头巾'));assert.ok(u.btn('找白头巾'));assert.match(words(u),/已领绿色头巾/);
  u.btn('找绿色头巾').click();
  assert.deepEqual(structuredClone(u.messages[0]),{type:'box-world:journey-go',rule:'kuntaClub',destination:'10200',
    target:{account:x.a,server:1,scene:'tang'}});
  assert.equal(u.requests.length,before+1);
});

test('变色头巾 · 换站重开只核本人原单，不覆盖后来新领的帽子，不回写上一页',async t=>{
  const x=fixture(t),cache=storage(),old=await page(x.read(),cache);
  const body=commit(old,'领取黄色头巾'),paid=x.post(body);old.events.pagehide();
  x.visit('9',2);
  const q=x.read().club.scarves;
  x.post({...body,itemId:'10200',ticket:q.ticket,requestId:randomUUID()});
  const u=await page(x.read(),cache);
  u.btn('核对领巾原单').click();const check=structuredClone(u.requests.at(-1).body);
  assert.deepEqual(check,{...body,check:true});await u.reply(x.post(check));
  assert.match(words(u),/原单 · 第 1 站 · 黄色头巾/);
  assert.ok(u.btn('找绿色头巾'));assert.ok(u.btn('找黄色头巾'));assert.equal(u.owner.server,2);
  assert.equal(u.btn('核对领巾原单'),undefined);assert.equal(u.owner.inventory.caps.length,3);
  await old.reply(paid);assert.equal(old.adopted.length,0);
});

test('变色头巾 · 查无就停止，资格变化需再读，关窗和错收据不发第二张新单',async t=>{
  const x=fixture(t),u=await page(x.read()),order=commit(u,'领取绿色头巾');
  await reject(u);u.btn('核对收据').click();
  const check=structuredClone(u.requests.at(-1).body);assert.deepEqual(check,{...order,check:true});
  let failure;try{x.post(check);}catch(e){failure=e;}
  assert.equal(failure?.code,'CLUB_MISSING');await reject(u,failure);
  assert.equal(x.read().profile.inventory.caps.length,1);
  u.btn('刷新').click();await u.reply(x.read());x.donate(1000);
  const stale=commit(u,'领取黄色头巾');assert.notEqual(stale.requestId,order.requestId);
  try{x.post(stale);}catch(e){failure=e;}
  assert.equal(failure.code,'CLUB_STALE');await reject(u,failure);
  u.btn('刷新').click();await u.reply(x.read());
  const cmd=commit(u,'领取蓝色头巾'),paid=x.post(cmd);
  const broken=structuredClone(paid);broken.receipt.itemId='10200';
  await u.reply(broken);assert.equal(u.adopted.length,0);
  u.btn('核对收据').click();await u.reply(x.post({...cmd,check:true}));
  assert.equal(u.adopted.length,1);assert.ok(u.btn('找蓝色头巾'));
});

test('变色头巾 · 离堂后旧巾仍可定位，旧数字行、同色寄售、满仓、旧版缺字段均不误发',async t=>{
  const x=fixture(t),old=x.read();delete old.club.scarves;
  const legacy=await page(old,storage(),false);
  assert.equal(legacy.btn('堂员变色头巾'),undefined);assert.ok(legacy.btn('堂战贡献 · 换药'));
  const list=x.read(),q=list.club.scarves;
  list.profile.inventory.caps.push([10205,'黑色头巾']);
  Object.assign(q.rows[6],{owned:true,reserved:true});
  Object.assign(q.rows[0],{reserved:true,canClaim:false});
  const reserved=await page(list);assert.ok(reserved.btn('找黑色头巾'));assert.equal(reserved.btn('正在寄售').disabled,true);
  assert.equal(reserved.btn('领取黄色头巾'),undefined);
  const full=structuredClone(list);full.profile.inventory.caps.push(...Array(9998).fill(['10100','盒帽']));
  full.club.scarves.full=true;full.club.scarves.rows[1].canClaim=false;
  const u=await page(full);assert.equal(u.btn('盒帽已满').disabled,true);
  list.club.scarves=null;list.club.contribution=null;
  const gone=await page(list);assert.match(words(gone),/旧头巾仍能戴/);
  assert.equal(gone.btn('去本堂打堂战'),undefined);assert.ok(gone.btn('堂花名册'));
  gone.btn('找黑色头巾').click();assert.equal(gone.messages[0].destination,'10205');
});

test('变色头巾 · 拒绝错堂、错票、虚报资格或批准寄售领巾。确认期间换号换场不发送',async t=>{
  const x=fixture(t);
  for(const breakView of [
    d=>d.club.scarves.total++,d=>d.club.scarves.teamId++,d=>d.club.scarves.ticket=d.club.ticket,
    d=>d.club.scarves.rows[2].eligible=true,d=>d.club.scarves.rows[0].reserved=true,
    d=>d.club.scarves.rows.reverse(),d=>d.club.scarves.rows[0].owned=true]){
    const d=x.read();breakView(d);const u=await page(d);
    assert.equal(u.btn('领取黄色头巾'),undefined);assert.ok(u.btn('返回手册'));
    assert.match(words(u),/不一致/);
  }
  for(const patch of [{account:'7330043'},{scene:'midao'},{server:4},{visitOwner:'7330043'},{visitTeamId:4}]){
    const u=await page(x.read());u.btn('领取绿色头巾').click();Object.assign(u.owner,patch);
    u.btn('确定').click();await tick();assert.equal(u.requests.length,2);
  }
});

test('变色头巾 · 换药与头巾分别核单，离堂后核巾不带回旧资格',async t=>{
  const x=fixture(t),cache=storage(),first=await page(x.read(),cache);
  const scarf=commit(first,'领取黄色头巾');x.post(scarf);await reject(first);first.events.pagehide();
  const other=await page(x.read(),cache,false);
  assert.ok(other.btn('领巾待核对'));other.btn('堂战贡献 · 换药').click();await other.reply(x.read());
  const potion=commit(other,'兑换 1 瓶');x.post(potion);await reject(other);
  other.btn('核对收据').click();assert.deepEqual(structuredClone(other.requests.at(-1).body),{...potion,check:true});
  await other.reply(x.post({...potion,check:true}));other.btn('返回手册').click();assert.ok(other.btn('领巾待核对'));
  const left=d=>{d.club.contribution=null;d.club.scarves=null;return d;};
  other.btn('领巾待核对').click();await other.reply(left(x.read()));
  other.btn('核对领巾原单').click();const lookup=structuredClone(other.requests.at(-1).body);
  assert.deepEqual(lookup,{...scarf,check:true});
  await other.reply(left(x.post(lookup)));assert.match(words(other),/原单 · 第 1 站 · 黄色头巾/);
  assert.equal(other.btn('核对领巾原单'),undefined);assert.equal(other.btn('领取绿色头巾'),undefined);
  assert.ok(other.btn('找黄色头巾'));assert.ok(other.btn('堂花名册'));
});
