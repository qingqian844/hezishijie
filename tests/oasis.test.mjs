import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {createServer} from 'node:http';
import {mkdirSync,mkdtempSync,rmSync,readFileSync} from 'node:fs';
import {join,resolve,sep} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {createStore} from '../server/store.mjs';
import {createApi} from '../server/api.mjs';
import {OASIS_PRICES,OASIS_RULES as rules} from '../server/oasis-store.mjs';

function setup(t){
  const dir=resolve('work/test-databases');mkdirSync(dir,{recursive:true});
  const tmp=mkdtempSync(join(dir,'oasis-')),filename=join(tmp,'box.sqlite');
  let clock=Date.parse('2026-12-10T03:00:00Z'),live=null,serial=7321600,drain=false;
  const now=()=>clock,store=createStore({filename,now,accountNumber:()=>String(++serial),
    isDeploymentDraining:()=>drain,getLiveActor:(a,ctx)=>a===live?.account&&ctx?.sessionId===live.sessionId?live:null});
  const account=store.createUser({name:'绿洲小卫士',passwordHash:'scrypt$isolated-oasis-check'}).account;
  const db=new DatabaseSync(filename);
  t.after(()=>{db.close();store.close();assert.ok(resolve(tmp).startsWith(dir+sep));rmSync(tmp,{recursive:true,force:true});});
  const context=store.createSession(account);
  const profile=()=>store.getProfile(account);
  function visit(scene,server=1){
    live={account,sessionId:context.sessionId,scene,server};
    return store.savePosition(account,{scene,server,visitOwner:''});
  }
  function seed(change){
    const p=profile();change(p);
    db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(p),account);
  }
  function enter(alias='guard'){
    visit('6');if(alias==='guard')store.claimGift(account,'guard');
    else seed(p=>p.inventory.caps.push([alias,'原始帽子',0,'Infinity']));
    store.updateProfile(account,{outfit:{hat:alias}});visit('oasis');
  }
  const read=()=>store.getOasis(account,context),act=body=>store.oasisAction(account,body,context);
  const start=(requestId='start-oasis-round')=>act({action:'start',requestId});
  function hit(ok=true){
    const {id,cell,step}=read().round;clock+=rules.delayMs;
    return {action:'hit',roundId:id,cell:ok?cell:(cell+1)%rules.cells,step};
  }
  return {store,db,read,visit,profile,act,account,context,enter,seed,start,hit,now,
    advance:ms=>clock+=ms,drain:()=>drain=true,disconnect:()=>live=null};
}
const voucher=(items,requestId='recycle-delivery-1')=>({action:'sell',requestId,items});
const can={id:'12045',count:1};

test('风沙怪及回收目录与已知旧配置一致，只回收指定旧货',()=>{
  assert.equal(OASIS_PRICES.length,27);
  assert.deepEqual(OASIS_PRICES.slice(0,7).map(v=>v.name),['可乐铝罐','蹦羊骷髅','长征水壶','沙车飞轮','补丁彩袜','仙人刺球','沙蜥尸骸']);
  assert.equal(new Set(OASIS_PRICES.map(row=>row.id)).size,27);
  if(process.env.BOX_DECOR_CONFIG){
    const source=readFileSync(process.env.BOX_DECOR_CONFIG,'utf8');
    const list=[...source.matchAll(/<items id="(\d+)" name="([^"]+)"[^>]*?price="(\d+)"[^>]*?title="[^"]*七大大[^"]*"/g)];
    const mapping=Object.fromEntries(list.map(([,id,name,price])=>[id,[name,Number(price)]]));
    assert.deepEqual(Object.fromEntries(OASIS_PRICES.map(v=>[v.id,[v.name,v.price]])),mapping);
  }
});

test('要在绿洲并戴好卫士才能开始；登录会话、在线房间和换服均需匹配',t=>{
  const x=setup(t);
  assert.throws(x.read,{code:'OASIS_SCENE'});x.visit('mirrorOasis');
  assert.throws(()=>x.start(),{code:'OASIS_SCENE'});x.visit('oasis');
  assert.equal(x.read().wearing,false);assert.throws(()=>x.start(),{code:'OASIS_GUARD'});
  x.enter('10024');
  assert.throws(()=>x.store.getOasis(x.account,{sessionId:'unrelated'}),{code:'OASIS_SCENE'});
  x.start();const step=x.hit();x.visit('oasis',2);assert.equal(x.read().round,null);
  assert.throws(()=>x.act(step),{code:'OASIS_ROUND'});
  x.start();x.visit('6');x.visit('oasis');assert.equal(x.read().round,null);
  x.start();x.store.updateProfile(x.account,{outfit:{hat:'default'}});
  x.store.updateProfile(x.account,{outfit:{hat:'10024'}});assert.equal(x.read().round,null);
  x.drain();assert.throws(()=>x.start(),{code:'DEPLOYMENT_DRAIN'});
  x.disconnect();assert.throws(x.read,{code:'OASIS_SCENE'});
});

test('重复开始不洗关，命中时间、步数、空击、超时和同局重试均由服务器裁决',t=>{
  const x=setup(t);x.enter();
  const before=x.profile(),first=x.start();
  assert.deepEqual(x.start('start-another-round').round,first.round);
  assert.throws(()=>x.act({action:'hit',roundId:first.round.id,cell:first.round.cell,step:0}),{code:'OASIS_STEP'});
  const one=x.hit();
  for(const v of [{...one,cell:6},{...one,step:-1},{...one,reward:50},{...one,step:'0'},null,{action:['hit']}])
    assert.throws(()=>x.act(v),{code:'OASIS_ACTION'});
  const r=x.act(one);assert.equal(r.round.hits,1);assert.notEqual(r.round.cell,one.cell);
  assert.equal(x.act(one).replayed,true);assert.deepEqual(x.read().round,r.round);
  assert.throws(()=>x.act({...one,cell:(one.cell+1)%6}),{code:'OASIS_STEP'});
  for(let i=0;i<rules.misses;i++)x.act(x.hit(false));
  assert.equal(x.read().round.result.reason,'missed');assert.equal(x.read().round.cell,null);
  x.start('start-without-a-hit');const late=x.hit();x.advance(rules.durationMs);
  assert.equal(x.act(late).round.result.reason,'expired');assert.deepEqual(x.profile(),before);
});

test('最后一击、奖励和入包为同一事务；七大大只买回实际获得的三件旧货',t=>{
  const x=setup(t);x.enter();
  const before=x.profile();x.start();
  for(let step=0;step<rules.hits-1;step++)x.act(x.hit());
  const last=x.hit();x.db.exec("CREATE TRIGGER stop_save BEFORE UPDATE OF profile ON users BEGIN SELECT RAISE(ABORT,'stop save'); END;");
  assert.throws(()=>x.act(last),/stop save/);x.db.exec('DROP TRIGGER stop_save');
  assert.equal(x.read().round.hits,rules.hits-1);assert.deepEqual(x.profile(),before);
  const {round,profile}=x.act(last);
  assert.equal(round.result.reason,'won');assert.equal(round.result.awards.length,3);
  const awards=round.result.awards;
  assert.equal(new Set(awards.map(v=>v.id)).size,3);
  for(const item of awards)assert.deepEqual(item,OASIS_PRICES.slice(0,7).find(row=>row.id===item.id));
  assert.deepEqual(profile.inventory.items.slice(-3),awards.map(v=>[v.name,v.id,3]));
  assert.equal(profile.coins,before.coins);
  assert.equal(x.act(last).replayed,true);assert.deepEqual(x.profile(),profile);
  const chosen=awards.map(v=>({id:v.id,count:1}));
  assert.throws(()=>x.act(voucher(chosen)),{code:'OASIS_SCENE'});
  x.visit('volcano');
  const res=x.act(voucher(chosen));
  assert.deepEqual(res.sale,{count:3,coins:36});assert.equal(res.profile.coins,before.coins+36);
  assert.deepEqual(res.profile.inventory.items,before.inventory.items);
  assert.equal(x.act(voucher(chosen.reverse())).replayed,true);
  assert.throws(()=>x.act(voucher(chosen.slice(1))),{code:'OASIS_REUSED'});
  assert.throws(()=>x.act(voucher(chosen,'a-different-request')),{code:'OASIS_STOCK'});
  assert.deepEqual(x.profile(),res.profile);
});

test('选择数量采用实际普通单件，保留矿物和未知堆叠；超额、回滚、篡价均不收货',t=>{
  const x=setup(t);x.visit('volcano');
  const untouched=[['同号旧堆叠','12045',3,17],['蜂蜜','12139',3],['旧物','unknown']];
  x.seed(p=>{p.inventory.gems=[['12149','水晶']];p.inventory.items=[['旧罐',12045],['另一个','12045',3],...untouched];});
  const original=x.profile();
  assert.deepEqual(x.read().stock.filter(v=>v.count).map(v=>[v.id,v.count]),[['12045',2]]);
  for(const items of [[],[can,can],[{...can,price:18}],[{...can,count:0}],[{...can,count:2.2}],[{...can,count:101}],[{id:'12139',count:1}]])
    assert.throws(()=>x.act(voucher(items)),{code:'OASIS_SALE'});
  assert.throws(()=>x.act(voucher([can,{id:'12149',count:1}])),{code:'OASIS_STOCK'});
  assert.throws(()=>x.act(voucher([{...can,count:3}])),{code:'OASIS_STOCK'});
  assert.deepEqual(x.profile(),original);
  x.seed(p=>{p.coins=1_000_000_000;});
  assert.throws(()=>x.act(voucher([can])),{code:'BALANCE_LIMIT'});
  assert.deepEqual(x.profile().inventory,original.inventory);
  x.seed(p=>{p.coins=0;});const paid=x.act(voucher([{...can,count:2}]));
  assert.equal(paid.profile.coins,24);assert.deepEqual(paid.profile.inventory.items,untouched);
  assert.deepEqual(paid.profile.inventory.gems,original.inventory.gems);
});

test('实际 HTTP 入口要求会话与同源，重放同一回收请求只有一张收据',async t=>{
  const x=setup(t);x.visit('volcano');
  x.seed(p=>p.inventory.items.push(['可乐铝罐','12045',3]));
  const api=createApi({store:x.store,now:x.now,rateLimits:false});
  const server=createServer((req,res)=>api(req,res));
  server.listen(0,'127.0.0.1');await once(server,'listening');t.after(()=>new Promise(done=>server.close(done)));
  const origin='http://127.0.0.1:'+server.address().port;
  async function request(body,auth=true,site=origin,suffix=''){
    const r=await fetch(origin+'/api/oasis'+(body?'/action':'')+suffix,{method:body?'POST':'GET',headers:{
      ...(auth?{Cookie:'box_session='+x.context.token}:{}),Origin:site,'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined});
    return {status:r.status,data:await r.json()};
  }
  assert.equal((await request(null,false)).status,401);
  assert.equal((await request(null,true,origin,'?scene=volcano')).status,400);
  assert.equal((await request(voucher([can]),true,'https://invalid.example')).status,403);
  assert.equal((await request({...voucher([can]),account:x.account})).status,400);
  assert.equal((await request(null)).data.stock.find(v=>v.id==='12045').count,1);
  const before=x.profile();
  const paid=await Promise.all([request(voucher([can])),request(voucher([can]))]);
  assert.deepEqual(paid.map(r=>r.status),[200,200]);assert.equal(paid.filter(r=>r.data.replayed).length,1);
  assert.equal(x.profile().coins,before.coins+12);assert.equal(x.profile().revision,before.revision+1);
});
