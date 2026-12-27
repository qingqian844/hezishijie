import test from 'node:test';
import assert from 'node:assert/strict';
import {Readable} from 'node:stream';
import {DatabaseSync} from 'node:sqlite';
import {randomUUID} from 'node:crypto';
import {createStore,defaultProfile} from '../server/store.mjs';
import {createApi} from '../server/api.mjs';
import {createJumpRope,isLoanRope} from '../server/jump-rope.mjs';
import {fleaItemDescriptor,FLEA_RULES} from '../server/flea-catalog.mjs';

const read='jump-rope',act=read+'/action',origin='http://local.invalid';
const form=({rope},action='borrow',loanId=action==='borrow'?null:rope.loanId)=>({
  action,loanId,ticket:rope.ticket,confirmed:true,requestId:randomUUID()
});
const rejected=(fn,code)=>assert.throws(fn,e=>e.code===code);
const loan=id=>['跳绳','12004',3,1,'agua-rope-v1',id];

function setup(t){
  let clock=Date.parse('2026-11-19T10:00:00+08:00'),serial=7148500,paused=false;
  const now=()=>clock,actors=new Map(),sent=[];
  const store=createStore({filename:':memory:',now,accountNumber:()=>String(++serial),isDeploymentDraining:()=>paused,
    getLiveActor:(a,ctx)=>actors.get(a)?.sessionId===ctx?.sessionId?actors.get(a):null});
  t.after(()=>store.close());
  function user(name){
    const {account}=store.createUser({name,passwordHash:'scrypt$rope-fixture'});
    const context=store.createSession(account);
    function move(scene='7',server=1){
      store.savePosition(account,{scene,server,visitOwner:''});
      actors.set(account,{scene,server,account,sessionId:context.sessionId});
    }
    move();
    return {account,context,move,profile:()=>store.getProfile(account),view:()=>store.getJumpRope(account,context),
      act:body=>store.jumpRopeAction(account,body,context)};
  }
  const me=user('阿青'),peer=user('小冬');
  // 进程内驱动路由，不建立监听端口。
  const api=createApi({store,now,rateLimits:false,onProfile:p=>sent.push(p.account)});
  async function call(who,path,body,site=origin,duringRead){
    const buf=body?Buffer.from(JSON.stringify(body)):null;
    async function* parts(){
      if(!buf)return;
      yield buf.subarray(0,1);duringRead?.();yield buf.subarray(1);
    }
    const req=Readable.from(parts());
    Object.assign(req,{url:'/api/'+path,method:buf?'POST':'GET',socket:{remoteAddress:'127.0.0.1'},
      headers:{origin:site,host:'local.invalid','content-type':'application/json','content-length':String(buf?.length??0),
        ...(who?{cookie:'box_session='+who.context.token}:{})}});
    const result={},res={writeHead(code){result.status=code;},end(value){Object.assign(result,JSON.parse(value));this.writableEnded=true;}};
    await api(req,res);return result;
  }
  return {store,actors,me,peer,sent,call,now,tick:(ms=1)=>clock+=ms,pause:v=>paused=v};
}

test('阿瓜 · 亲自到湿地确认，没有扣款或奖励；并行同单只入包一次、回单与当前背包分开',async t=>{
  const {me,sent,call,now,pause,tick}=setup(t),initial=me.profile(),p=await call(me,read);
  assert.equal(p.status,200);
  assert.deepEqual(p.profile,initial);
  assert.match(p.rope.ticket,/^[a-f0-9]{32}$/);
  assert.deepEqual(p.rope,{account:me.account,server:1,scene:'7',itemId:'12004',loanId:null,
    version:0,owned:false,full:false,ticket:me.view().rope.ticket});
  const q=form(p);
  pause(true);assert.equal((await call(me,act,q)).code,'ROPE_PAUSE');pause(false);
  const hits=await Promise.all([call(me,act,q),call(me,act,q)]);
  assert.equal(hits.every(h=>h.status===200),true);
  assert.deepEqual(hits.map(h=>h.replayed).sort(),[false,true]);
  const a=hits.find(h=>!h.replayed),items=[loan(q.requestId)];
  assert.equal(a.serverTime,now());
  assert.deepEqual(a.receipt,{action:'borrow',account:me.account,server:1,scene:'7',itemId:'12004',
    loanId:q.requestId,requestId:q.requestId,ticket:q.ticket,version:0,at:now()});
  assert.deepEqual(hits[0].receipt,hits[1].receipt);
  assert.deepEqual(a.profile,{...initial,revision:initial.revision+1,inventory:{...initial.inventory,items}});
  assert.deepEqual(a.profile,me.profile());
  assert.deepEqual(a.rope,{...p.rope,loanId:q.requestId,ticket:me.view().rope.ticket,version:1});
  assert.notEqual(p.rope.ticket,a.rope.ticket);
  assert.deepEqual(sent,[me.account]);
  assert.equal((await call(me,act,form(p))).code,'ROPE_STALE');
  assert.equal((await call(me,act,form(a))).code,'ROPE_HELD');
  assert.equal((await call(me,act,{...q,ticket:a.rope.ticket})).code,'ROPE_CONFLICT');
  assert.equal((await call(me,act,form(a,'return',randomUUID()))).code,'ROPE_STALE');
  const back=form(a,'return');
  tick(86400001);assert.equal(me.view().rope.loanId,q.requestId);
  const b=await call(me,act,back);
  assert.equal(b.replayed,false);
  assert.deepEqual(b.receipt,{...a.receipt,action:'return',version:1,ticket:back.ticket,requestId:back.requestId,at:now()});
  assert.deepEqual(b.profile,{...initial,revision:initial.revision+2});
  assert.equal(b.rope.loanId,null);assert.equal(b.rope.version,2);
  assert.equal((await call(me,act,form(b,'return',q.requestId))).code,'ROPE_EMPTY');
  assert.equal((await call(me,act,form(p))).code,'ROPE_STALE');
  const c=await call(me,act,form(b));
  assert.equal(c.rope.version,3);assert.notEqual(c.rope.loanId,q.requestId);
  pause(true);
  for(const [body,reference] of [[q,a],[back,b]]){
    const checked=await call(me,act,body);
    assert.equal(checked.replayed,true);assert.deepEqual(checked.receipt,reference.receipt);
    assert.deepEqual(checked.profile,c.profile);assert.deepEqual(checked.rope,c.rope);
  }
  assert.deepEqual(sent,[me.account,me.account,me.account]);
});

test('阿瓜 · 访客、错误场景、未同步、换站、重新登录和掉线核对',async t=>{
  const {me,peer,store,call,actors}=setup(t),q=form(me.view());
  assert.equal((await call(null,read)).status,401);
  assert.equal((await call(null,act,q)).status,401);
  assert.equal((await call(me,act,q,'https://elsewhere.invalid')).status,403);
  assert.equal((await call(me,read+'?account='+peer.account)).status,400);
  assert.equal((await call(me,act+'?account='+peer.account,q)).status,400);
  assert.equal((await call(me,read,q)).status,405);
  assert.equal((await call(me,act)).status,405);
  assert.equal((await call(peer,act,q)).code,'ROPE_STALE');
  const original=me.profile();
  for(const patch of [{confirmed:false},{confirmed:1},{requestId:'short'},{loanId:undefined},{loanId:randomUUID()},
    {account:peer.account},{coins:20},{score:1},{ticket:0},{action:'play'},{action:'return'}]){
    assert.equal((await call(me,act,{...q,...patch})).code,'ROPE_FIELDS');
  }
  assert.deepEqual(me.profile(),original);
  const actor=actors.get(me.account);
  for(const patch of [{scene:'4'},{owner:peer.account},{teamId:1},{sessionId:peer.context.sessionId},{server:2}]){
    actors.set(me.account,{...actor,...patch});
    assert.equal((await call(me,read)).code,'ROPE_ROOM');assert.equal((await call(me,act,q)).code,'ROPE_ROOM');
  }
  actors.delete(me.account);assert.equal((await call(me,act,q)).code,'ROPE_ROOM');
  me.move('4');assert.equal((await call(me,act,q)).code,'ROPE_PLACE');
  me.move('7',2);assert.equal((await call(me,act,q)).code,'ROPE_STALE');
  me.move();
  const held=await call(me,act,q),oldBack=form(held,'return');
  me.move('7',2);
  assert.equal(me.view().rope.loanId,q.requestId);
  assert.equal((await call(me,act,q)).code,'ROPE_CONFLICT');
  assert.equal((await call(me,act,oldBack)).code,'ROPE_STALE');
  const back=form(me.view(),'return');
  const gone=await call(me,act,back,origin,()=>store.deleteSession('box_session='+me.context.token));
  assert.equal(gone.status,401);
  Object.assign(me.context,store.createSession(me.account));me.move('7',2);
  assert.equal((await call(me,act,back)).code,'ROPE_STALE');
  const ret=await call(me,act,form(me.view(),'return'));
  assert.equal(ret.receipt.server,2);assert.equal(ret.receipt.loanId,q.requestId);
  me.move();
  const replay=await call(me,act,q);
  assert.equal(replay.replayed,true);assert.deepEqual(replay.receipt,held.receipt);
  assert.equal(replay.rope.loanId,null);assert.deepEqual(replay.profile,me.profile());
  assert.deepEqual(peer.profile().inventory.items,[]);
});

test('阿瓜 · 借用的道具不能进跳蚤市场托管，自有同号道具仍循旧规',t=>{
  const {store,me}=setup(t),{account}=me;
  const held=me.act(form(me.view())),row=held.profile.inventory.items[0];
  assert.ok(isLoanRope(row));assert.equal(fleaItemDescriptor('items',row),null);
  for(const old of [['旧跳绳',12004],['跳绳','12004',3],['跳绳',12004,3,1,'旧记号']]){
    assert.equal(isLoanRope(old),false);
    assert.equal(fleaItemDescriptor('items',old).itemId,'12004');
  }
  me.move('shichang01');
  const market=()=>store.getFlea(account,1).flea;
  const act=fields=>store.fleaAction(account,{zone:1,requestId:randomUUID(),expectedVersion:market().version,...fields});
  const {stall}=act({action:'rent',slot:1});
  assert.equal(market().sellable.some(x=>x.itemId==='12004'),false);
  rejected(()=>act({action:'list',stallId:stall.stallId,category:'items',itemId:'12004',quantity:1,unitPrice:1}),
    'FLEA_ITEM_UNAVAILABLE');
  assert.deepEqual(me.profile().inventory.items,[row]);
  me.move();assert.equal(me.act(form(me.view(),'return')).rope.loanId,null);
});

// 注入旧行、满包和提交故障时，专用内存库与实际角色存档完全隔离。
function fixture(t,items=[]){
  const db=new DatabaseSync(':memory:');
  t.after(()=>db.close());
  db.exec('PRAGMA foreign_keys=ON; CREATE TABLE users(account TEXT PRIMARY KEY,profile TEXT NOT NULL) STRICT');
  const account='7200617',ctx={sessionId:'local-memory'},p=defaultProfile(account,'阿瓜同学');
  p.scene='7';p.inventory.items=items;
  db.prepare('INSERT INTO users VALUES(?,?)').run(account,JSON.stringify(p));
  const requireProfile=()=>JSON.parse(db.prepare('SELECT profile FROM users WHERE account=?').get(account).profile);
  const persist=p=>db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(p),account);
  const rewrite=fn=>{const profile=requireProfile();fn(profile.inventory.items);persist(profile);};
  const transaction=fn=>{
    db.exec('BEGIN IMMEDIATE');
    try{const result=fn();db.exec('COMMIT');return result;}
    catch(e){if(db.isTransaction)db.exec('ROLLBACK');throw e;}
  };
  const compose=()=>createJumpRope({db,transaction,requireProfile,persist,now:()=>1000,
    getLiveActor:()=>({scene:'7',server:1})});
  let api=compose();
  return {db,rewrite,profile:requireProfile,reopen:()=>api=compose(),view:()=>api.getJumpRope(account,ctx),
    act:q=>api.jumpRopeAction(account,q,ctx),
    snapshot:()=>[requireProfile(),db.prepare('SELECT * FROM jump_rope_receipts ORDER BY version').all()]};
}

test('阿瓜 · 老物品用数字或字符串都保留；编号相同也须有本人的借据',t=>{
  for(const old of [['旧道具',12004],['跳绳','12004',3],['自己的',12004,3,3],loan(randomUUID())]){
    const x=fixture(t,[old]),p=x.view(),initial=x.snapshot();
    assert.equal(p.rope.owned,true);assert.equal(p.rope.loanId,null);
    rejected(()=>x.act(form(p)),'ROPE_OWNED');
    rejected(()=>x.act(form(p,'return',old[5]||randomUUID())),'ROPE_EMPTY');
    assert.deepEqual(x.snapshot(),initial);
  }
  const x=fixture(t),q=form(x.view());
  x.rewrite(rows=>rows.push(['自己找回的绳子',12004,3]));
  rejected(()=>x.act(q),'ROPE_STALE');assert.equal(x.view().rope.owned,true);
});

test('阿瓜 · 满包借不了，最后一格能借；换序、后来取得的旧绳与重启后核单',t=>{
  const cap=FLEA_RULES.capacities.items,other=['果实','12108',3,2];
  const rows=Array.from({length:cap},()=>other),x=fixture(t,rows);
  const full=x.view();
  assert.equal(full.rope.full,true);rejected(()=>x.act(form(full)),'ROPE_FULL');
  x.rewrite(items=>items.pop());
  const q=form(x.view()),held=x.act(q);assert.equal(held.rope.full,true);
  const old=['我的旧绳',12004,3],stale=form(held,'return');
  x.rewrite(items=>{items[0]=old;items.unshift(items.pop());});
  x.reopen();rejected(()=>x.act(stale),'ROPE_STALE');
  const p=x.act(q);
  assert.equal(p.replayed,true);assert.equal(p.rope.owned,true);assert.equal(p.rope.loanId,q.requestId);
  assert.equal(p.rope.full,true);
  const back=form(p,'return'),ret=x.act(back);
  assert.equal(ret.rope.owned,true);assert.equal(ret.rope.loanId,null);assert.equal(ret.rope.full,false);
  assert.deepEqual(ret.profile.inventory.items,[old,...rows.slice(2)]);
  x.reopen();assert.deepEqual(x.act(back).receipt,ret.receipt);
  assert.equal(x.snapshot()[1].length,2);
});

test('阿瓜 · 借据和物品须一一对应，行缺失、数量变化、重复、旧物顶替均不代扣',t=>{
  const x=fixture(t),q=form(x.view()),held=x.act(q),back=form(held,'return');
  const row=loan(q.requestId);
  for(const variant of [[],[['跳绳','12004',3]],[row,row],[loan(randomUUID())],[[...row.slice(0,3),2,...row.slice(4)]]]){
    x.rewrite(items=>items.splice(0,items.length,...variant));const initial=x.snapshot();
    rejected(x.view,'ROPE_RECORD');
    rejected(()=>x.act(back),'ROPE_RECORD');
    assert.deepEqual(x.snapshot(),initial);
  }
  x.rewrite(items=>items.splice(0,items.length,row));
  assert.equal(x.act(back).rope.loanId,null);
});

test('阿瓜 · 借据和背包同一事务，忽略写入或抛错后原单仍可再试',t=>{
  const x=fixture(t),q=form(x.view());
  for(const body of [q,()=>form(x.view(),'return')]){
    const action=typeof body==='function'?body():body;
    for(const [point,stop] of [['BEFORE INSERT ON jump_rope_receipts','IGNORE'],['BEFORE UPDATE ON users','IGNORE'],
      ['AFTER UPDATE ON users',"ABORT,'profile-failure'"]]){
      const initial=x.snapshot();
      x.db.exec('CREATE TRIGGER simulated_failure '+point+' BEGIN SELECT RAISE('+stop+'); END');
      assert.throws(()=>x.act(action),e=>e.code==='ROPE_RECORD'||/profile-failure/.test(e.message));
      x.db.exec('DROP TRIGGER simulated_failure');
      assert.deepEqual(x.snapshot(),initial);
    }
    assert.equal(x.act(action).replayed,false);assert.equal(x.act(action).replayed,true);
  }
  assert.equal(x.snapshot()[1].length,2);assert.deepEqual(x.profile().inventory.items,[]);
});
