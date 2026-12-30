import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {Readable} from 'node:stream';
import {createApi} from '../server/api.mjs';
import {createStore,defaultProfile} from '../server/store.mjs';
import {createBankInterest} from '../server/bank-interest.mjs';
import {createMissionStore} from '../server/mission-store.mjs';
import {MISSIONS,CITIZEN_LEVEL_XP} from '../server/mission-catalog.mjs';

const day=86400000,unit=day*1000,maxBalance=1000000000;
const order=({account:owner,scene,server,version,ticket,legacy,claimable},action='claim')=>({
  action,owner,scene,server,version,ticket,amount:action==='start'?legacy:claimable,requestId:randomUUID(),confirmed:true
});
const check=({owner,requestId})=>({action:'check',owner,requestId});
const error=code=>({code:'BANK_INTEREST_'+code});

function bank(t){
  let time=Date.UTC(2026,11,27,15,59),serial=7211000,paused=false;
  const actors=new Map(),notices=[],now=()=>time;
  const store=createStore({filename:':memory:',now,accountNumber:()=>String(++serial),isDeploymentDraining:()=>paused,
    getLiveActor:(a,c)=>actors.get(a)?.sessionId===c?.sessionId?actors.get(a):null});
  t.after(()=>store.close());
  function player(name){
    const {account}=store.createUser({name,passwordHash:'scrypt$bank-test'});
    const ctx=store.createSession(account);
    function go(server=1,scene='bank'){
      store.savePosition(account,{scene,server,visitOwner:''});
      actors.set(account,{scene,server,sessionId:ctx.sessionId});
    }
    go();
    return {account,ctx,go,login(server){Object.assign(ctx,store.createSession(account));go(server);},
      get:()=>store.getBankInterest(account,ctx).interest,act:b=>store.bankInterestAction(account,b,ctx),
      profile:()=>store.getProfile(account),deposit:n=>store.bank(account,'deposit',n),withdraw:n=>store.bank(account,'withdraw',n)};
  }
  const api=createApi({store,now,rateLimits:false,onProfile:p=>notices.push(p)});
  async function request(p,body,expected=200,url='/api/bank/interest'+(body?'/action':''),beforeRead){
    const bytes=Buffer.from(body?JSON.stringify(body):'');
    const req=Object.assign(Readable.from((async function*(){beforeRead?.();if(body)yield bytes;})()),{
      url,method:body?'POST':'GET',socket:{remoteAddress:'127.0.0.1'},headers:{host:'local.invalid',origin:'http://local.invalid',
        'content-type':'application/json','content-length':String(bytes.length),cookie:'box_session='+p.ctx.token}});
    let status,data;
    await api(req,{writeHead(n){status=n;},end(b){data=JSON.parse(b);this.writableEnded=true;}});
    assert.equal(status,expected,JSON.stringify(data));
    return data;
  }
  return {store,actors,request,notices,now,tick:ms=>time+=ms,pause:value=>paused=value,a:player('小行长'),b:player('阿瓜')};
}

test('银行 · 原 ATM 逐段计时，跨零点、提空、再存都保留未满整币部分',t=>{
  const {a,tick,now}=bank(t);
  const before=a.profile();
  assert.equal(a.get().unit,unit);
  assert.deepEqual(a.profile(),before);
  a.go(1,'4');
  a.deposit(1000);
  const start=now();
  tick(day/2);
  assert.throws(a.get,error('PLACE'));
  a.deposit(1000);
  a.go();
  assert.equal(a.get().remainder,unit/2);
  assert.equal(a.get().nextAt,start+day*3/4);
  tick(day/4-1);
  const v=a.get();
  assert.equal(v.whole,0);
  assert.equal(v.remainder,unit-2000);
  assert.throws(()=>a.act({...order(v),amount:1}),error('EMPTY'));
  tick(1);
  assert.equal(a.get().whole,1);
  tick(day/8);
  a.withdraw(2000);
  tick(day);
  const empty=a.get();
  assert.deepEqual([empty.earning,empty.nextAt,empty.whole,empty.remainder],[0,null,1,unit/4]);
  const cash=a.act(order(empty));
  assert.equal(cash.profile.coins,before.coins+1);
  assert.equal(cash.profile.bankCoins,0);
  assert.equal(cash.interest.remainder,unit/4);
  a.deposit(1000);
  tick(day*3/4);
  assert.equal(a.get().whole,1);
});

test('银行 · 只领确认的数额，重领、换站、换会话、断线查单不会再发',t=>{
  const {a,b,tick,pause,actors}=bank(t);
  a.deposit(2000);tick(day/2);
  const quoted=order(a.get()),other=order(a.get());
  assert.throws(()=>a.act(check(quoted)),error('MISSING'));
  assert.throws(()=>a.act({...quoted,amount:2}),error('STALE'));
  pause(true);
  assert.throws(()=>a.act(quoted),error('PAUSE'));
  pause(false);
  tick(day);
  const before=a.profile(),paid=a.act(quoted);
  assert.equal(paid.replayed,false);
  assert.equal(paid.profile.revision,before.revision+1);
  assert.equal(paid.profile.coins,before.coins+1);
  assert.deepEqual([paid.receipt.wholeBefore,paid.receipt.wholeAfter],[3,2]);
  assert.deepEqual(paid.interest.latest,paid.receipt);
  assert.throws(()=>a.act(other),error('STALE'));
  assert.throws(()=>a.act({...quoted,amount:2}),error('CONFLICT'));
  assert.throws(()=>b.act(check(quoted)),error('OWNER'));
  assert.throws(()=>b.act({...check(quoted),owner:b.account}),error('MISSING'));
  const next=order(a.get());
  a.go(2);
  assert.throws(()=>a.act(next),error('STALE'));
  const sameStation=order(a.get());
  a.login(2);
  assert.throws(()=>a.act(sameStation),error('STALE'));
  const final=a.act(order(a.get()));
  assert.equal(final.profile.coins,before.coins+3);
  pause(true);
  for(const read of [a.act(check(quoted)),a.act(quoted)]){
    assert.equal(read.replayed,true);
    assert.deepEqual(read.profile,final.profile);
    assert.deepEqual(read.receipt,paid.receipt);
    assert.deepEqual(read.interest.latest,final.receipt);
  }
  a.go(2,'4');
  assert.throws(()=>a.act(check(quoted)),error('PLACE'));
  a.go(2);
  for(const diff of [{server:1},{scene:'4'},{owner:b.account},{teamId:3},{sessionId:'old'}]){
    Object.assign(actors.get(a.account),diff);
    assert.throws(()=>a.act(quoted),error('ROOM'));
    a.go(2);
  }
  actors.delete(a.account);
  assert.throws(a.get,error('ROOM'));
});

test('银行 · 存取失败回滚，余额变化重报价，时钟回拨不会重复计息',t=>{
  const {a,tick,now}=bank(t);
  a.deposit(1000);tick(day);
  const v=a.get(),q=order(v);
  assert.throws(()=>a.deposit(3000),{code:'INSUFFICIENT_FUNDS'});
  assert.throws(()=>a.withdraw(-1),{code:'INVALID_AMOUNT'});
  assert.deepEqual(a.get(),v);
  a.deposit(1);a.withdraw(1);
  assert.equal(a.get().balance,v.balance);
  assert.throws(()=>a.act(q),error('STALE'));
  const anchor=now();
  tick(-day);
  assert.throws(a.get,error('CLOCK'));
  a.withdraw(500);
  tick(day);
  assert.equal(a.get().whole,1);
  assert.equal(a.get().nextAt,anchor+2*day);
  tick(day);
  assert.equal(a.get().remainder,unit/2);
});

test('银行 · 旧请求保持兼容，新接口核对本人、确认、查单和读报文途中失效的会话',async t=>{
  const {a,b,request,tick,notices,store}=bank(t);
  const transfer=await request(a,{action:'deposit',amount:1000},200,'/api/bank');
  assert.deepEqual(Object.keys(transfer),['profile']);
  assert.equal(transfer.profile.bankCoins,1000);
  tick(day);
  const first=await request(a);
  const q=order(first.interest),r=first.profile.revision;
  const count=notices.length;
  for(const bad of [{confirmed:false},{ticket:'x'},{action:'skip'},{requestId:'bad'},{server:'1'},
    {actual:1},{amount:0},{amount:'1'},{scene:'4'},{version:null},{replayed:false}]){
    assert.equal((await request(a,{...q,...bad},400)).code,error('FORM').code);
  }
  await request(a,null,400,'/api/bank/interest?server=1');
  await request(a,q,400,'/api/bank/interest/action?foo=0');
  await request(a,{...check(q),confirmed:true},400);
  await request(b,q,409);
  await request(a,check(q),409);
  assert.equal(a.profile().revision,r);
  const paid=await request(a,q);
  assert.equal(paid.profile.coins,2001);
  assert.equal(paid.receipt.before,2000);
  assert.equal(paid.receipt.after,2001);
  assert.equal((await request(a,q)).replayed,true);
  assert.deepEqual((await request(a,check(q))).receipt,paid.receipt);
  assert.equal(notices.length,count+1);
  tick(day);
  const held=order(a.get()),before=a.profile();
  const lost=await request(a,held,401,'/api/bank/interest/action',()=>store.deleteSession('box_session='+a.ctx.token));
  assert.equal(lost.code,'AUTH_REQUIRED');
  assert.deepEqual(a.profile(),before);
  a.login(3);
  assert.equal((await request(a,check(held),409)).code,error('MISSING').code);
  assert.equal((await request(a,check(q))).interest.claimable,1);
  assert.equal((await request(a,{action:'withdraw',amount:1000},200,'/api/bank')).profile.coins,3001);
});

// Pre-upgrade profiles, synthetic full wallets and an in-progress original
// ATM mission. Re-open the module on the same in-memory database only.
function archive(t,{coins=3000,balance=1000}={}){
  const db=new DatabaseSync(':memory:');
  t.after(()=>db.close());
  let time=Date.UTC(2026,11,26),service;
  const now=()=>time,account='7212001',ctx={sessionId:'bank-archive'};
  const one=(sql,...args)=>db.prepare(sql).get(...args);
  const run=(sql,...args)=>db.prepare(sql).run(...args);
  function transaction(fn){
    db.exec('BEGIN IMMEDIATE');
    try{const r=fn();db.exec('COMMIT');return r;}
    catch(e){db.exec('ROLLBACK');throw e;}
  }
  db.exec('CREATE TABLE users(account TEXT PRIMARY KEY,profile TEXT NOT NULL) STRICT');
  const profile={...defaultProfile(account,'小行长'),scene:'bank',coins,bankCoins:balance,
    citizen:{xp:CITIZEN_LEVEL_XP[13],honor:0}};
  run('INSERT INTO users VALUES(?,?)',account,JSON.stringify(profile));
  const read=()=>JSON.parse(one('SELECT profile FROM users WHERE account=?',account).profile);
  const save=p=>run('UPDATE users SET profile=? WHERE account=?',JSON.stringify(p),account);
  const persist=p=>{if(p.coins>maxBalance||p.bankCoins>maxBalance)throw new RangeError();p.revision++;save(p);};
  const context={db,one,run,transaction,requireProfile:read,persist,now};
  const reopen=()=>service=createBankInterest({...context,maxBalance,isDeploymentDraining:()=>false,
    getLiveActor:()=>({scene:'bank',server:1})});
  reopen();
  const missions=createMissionStore(context);
  function transfer(action,n){
    transaction(()=>{
      const p=read();
      service.transfer(p,action,n);
      const delta=action==='deposit'?n:-n;
      p.coins-=delta;p.bankCoins+=delta;
      missions.missionHooks.bankAction(p,{action,amount:n,receiptId:randomUUID()});
      persist(p);
    });
  }
  return {db,one,run,account,now,tick:ms=>time+=ms,reopen,read,patch:change=>save({...read(),...change}),missions,
    get:()=>service.getBankInterest(account,ctx).interest,act:b=>service.bankInterestAction(account,b,ctx),
    deposit:n=>transfer('deposit',n),withdraw:n=>transfer('withdraw',n)};
}

test('银行 · 旧存款浏览无写入，取款优先用旧额，确认后才计息',t=>{
  const x=archive(t),before=x.read();
  x.tick(day*365);
  const old=x.get();
  assert.deepEqual([old.version,old.legacy,old.earning,old.nextAt,old.whole,old.latest],[0,1000,0,null,0,null]);
  assert.throws(()=>x.act(check(order(old,'start'))),error('MISSING'));
  assert.equal(x.one('SELECT total_changes() AS n').n,1);
  assert.deepEqual(x.read(),before);
  x.deposit(1000);
  assert.throws(()=>x.act(order(old,'start')),error('STALE'));
  x.tick(day/4);
  x.withdraw(500);
  const v=x.get();
  assert.deepEqual([v.earning,v.legacy,v.remainder],[1000,500,unit/4]);
  assert.throws(()=>x.act({...order(v,'start'),amount:1500}),error('STALE'));
  const activate=order(v,'start'),wallet=x.read();
  x.tick(day);
  const result=x.act(activate);
  assert.deepEqual(x.read(),wallet);
  assert.deepEqual([result.receipt.earningBefore,result.receipt.earningAfter],[1000,1500]);
  assert.deepEqual([result.interest.whole,result.interest.remainder,result.interest.legacy],[1,unit/4,0]);
  x.tick(day/2);
  x.reopen();
  assert.equal(x.get().whole,2);
  assert.deepEqual(x.act(check(activate)).receipt,result.receipt);
  assert.throws(()=>x.act({...order(x.get(),'start'),amount:1}),error('STARTED'));
  x.withdraw(1500);
  x.tick(6*day);
  const cash=x.act(order(x.get()));
  x.reopen();
  assert.equal(x.get().whole,0);
  assert.deepEqual(x.act(activate).interest.latest,cash.receipt);
  assert.deepEqual(x.act(check(activate)).profile,cash.profile);
});

test('银行 · 大额长期计时精确到毫秒，钱包满额时只领能装下的部分',t=>{
  const x=archive(t,{balance:maxBalance,coins:maxBalance-5});
  x.act(order(x.get(),'start'));
  assert.equal(x.get().nextAt,x.now()+87);
  const elapsed=123456789;
  x.tick(elapsed);
  const gross=BigInt(elapsed)*BigInt(maxBalance);
  const v=x.get();
  assert.deepEqual([v.whole,v.remainder,v.claimable],[Number(gross/BigInt(unit)),Number(gross%BigInt(unit)),5]);
  const cash=x.act(order(v));
  assert.equal(cash.profile.coins,maxBalance);
  assert.equal(cash.interest.whole,v.whole-5);
  assert.throws(()=>x.act({...order(x.get()),amount:1}),error('FULL'));
  const full=x.get();
  assert.throws(()=>x.withdraw(1),RangeError);
  assert.throws(()=>x.deposit(1),RangeError);
  assert.deepEqual(x.get(),full);
  x.patch({coins:1000});
  const q=order(x.get());
  x.patch({coins:999});
  assert.throws(()=>x.act(q),error('STALE'));
  const ready=order(x.get());
  x.tick(2000);
  const r=x.act(ready);
  assert.equal(r.profile.coins,999+ready.amount);
  assert.ok(r.interest.whole>0);
  assert.equal(BigInt(r.interest.whole+5+ready.amount)*BigInt(unit)+BigInt(r.interest.remainder),
    BigInt(elapsed+2000)*BigInt(maxBalance));
});

test('银行 · 任务 1025 只认原存取，取息与核单不推进',t=>{
  const x=archive(t),id='1025',before=MISSIONS.findIndex(m=>m.id===id);
  assert.ok(before>0);
  x.run('INSERT INTO mission_progress VALUES(?,?,?)',x.account,JSON.stringify({version:1,activeId:id,step:1,
    dialogueIndex:0,points:{},claimed:MISSIONS.slice(0,before).map(m=>m.id),acceptedAt:x.now(),readyAt:null,
    tutorial:{moved:false,changedScene:false,acknowledged:false}}),x.now());
  const step=()=>x.missions.getMissions(x.account).missions.active.stepIndex;
  assert.equal(step(),1);
  x.act(order(x.get(),'start'));
  x.tick(day);
  const q=order(x.get());
  x.act(q);x.act(q);x.act(check(q));
  assert.equal(step(),1);
  assert.equal(x.one('SELECT count(*) AS n FROM mission_receipts').n,0);
  x.withdraw(1);
  assert.equal(step(),2);
  assert.equal(x.one("SELECT count(*) AS n FROM mission_receipts WHERE kind='bankAction'").n,1);
  x.act(check(q));
  assert.equal(step(),2);
});

test('银行 · 保存回执失败时余额、积息一起回滚，原单恢复后只办一次',t=>{
  const x=archive(t);
  x.act(order(x.get(),'start'));
  x.tick(day);
  const wallet=x.read(),view=x.get(),q=order(view);
  x.db.exec(`CREATE TEMP TRIGGER fail_receipt BEFORE INSERT ON bank_interest_receipts
    BEGIN SELECT RAISE(ABORT,'synthetic receipt failure'); END`);
  assert.throws(()=>x.act(q),/synthetic receipt/);
  assert.deepEqual(x.read(),wallet);
  assert.deepEqual(x.get(),view);
  assert.throws(()=>x.act(check(q)),error('MISSING'));
  x.db.exec('DROP TRIGGER fail_receipt');
  assert.equal(x.act(q).replayed,false);
  assert.equal(x.act(q).replayed,true);
  assert.equal(x.read().coins,wallet.coins+1);
});

test('银行 · 多次存取、跨站重登与查单守恒，累计额始终等于每段实际存款乘毫秒数',t=>{
  const {a,tick}=bank(t);
  let principal=0,earned=0n,paid=0;
  for(let i=1;i<=48;i++){
    const n=i*7919%499+1;
    if(i%3===0&&n<=principal){a.withdraw(n);principal-=n;}
    else if(n<=a.profile().coins){a.deposit(n);principal+=n;}
    const ms=i*3700123%day;
    tick(ms);
    earned+=BigInt(ms)*BigInt(principal);
    if(i%4===0)a.login(i%5+1);
    if(i%5===0&&a.get().claimable){
      const q=order(a.get());
      a.act(q);a.act(check(q));a.act(q);
      paid+=q.amount;
    }
    const v=a.get();
    assert.equal(v.balance,principal);
    assert.equal(v.coins+v.balance,3000+paid);
    assert.equal(BigInt(paid+v.whole)*BigInt(unit)+BigInt(v.remainder),earned);
  }
});
