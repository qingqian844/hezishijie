import {test} from 'node:test';
import assert from 'node:assert/strict';
import {phantomUntil} from '../server/phantom-store.mjs';
import {dropExpiredRentals} from '../server/quay.mjs';
import {fleaItemDescriptor} from '../server/flea-catalog.mjs';
import {wornPhantom,movementSpeed} from '../server/transport-rules.mjs';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';
import counter from './helpers/scene-counter.cjs';

function setup(t,options){
  const x=sceneActivity(t,options),{player,db,store}=x;
  const a=player('星雨','bank'),b=player('小狸','bank');
  const read=(p=a)=>store.getPhantom(p.account,p.context);
  const card=(p=a)=>({ticket:read(p).ticket,confirm:true});
  const send=(body=card(),p=a)=>store.redeemPhantom(p.account,body,p.context);
  const save=p=>db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(p),p.account);
  function add(p=a,chapters=['chimes','letter','lens','gate']){
    for(const k of chapters)db.prepare('INSERT INTO lightyear_pages(account,chapter,place) VALUES(?,?,?)')
      .run(p.account,k,k==='gate'?4:chapters.indexOf(k)+1);
  }
  return {...x,a,b,card,add,read,send,save};
}

test('银行 · 不能跨号、换站、未连线或只集三枚印兑换；输入只接受这次的电子卡及确认',async t=>{
  const x=setup(t),{a,b,read,send,card,add,store,actors}=x;
  const api=await activityApi(t,x),before=a.profile();
  assert.equal((await api(null,'phantom')).status,401);
  assert.equal((await api(a,'phantom?account=0')).status,400);
  assert.equal((await api(a,'phantom/redeem')).status,405);
  assert.equal((await api(a,'phantom',{})).status,405);
  const post=body=>api(a,'phantom/redeem',body);
  assert.equal((await api(a,'phantom')).state,'locked');
  add(a,['lens','letter','chimes']);const stale=card();
  assert.equal(read().pages,3);assert.equal((await post(stale)).status,409);
  add(a,['gate']);add(b);assert.equal(read().state,'ready');
  assert.equal((await post(stale)).status,409);
  assert.throws(()=>send(card(b)),{code:'PHANTOM_STALE'});
  assert.throws(()=>store.getPhantom(a.account,b.context),{code:'PHANTOM_ROOM'});
  for(const patch of [{confirm:false},{confirm:1},{ticket:''},{expires:1},{code:'纸书'},{hat:'10181'},
    {account:b.account},{gate:true},{amount:1},{price:1},{server:1},{scene:'bank'}]){
    assert.equal((await post({...card(),...patch})).status,400);
  }
  assert.deepEqual(a.profile(),before);
  const first=card();a.visit('bank',2);
  assert.equal((await post(first)).status,409);
  const real=card();actors.get(a.account).owner=b.account;
  assert.equal((await post(real)).status,409);
  a.visit('book');assert.equal((await post(real)).status,409);
  assert.equal(read(b).state,'ready');
  a.visit('bank');actors.delete(a.account);assert.equal((await post(first)).status,409);
});

test('银行 · 同一张电子卡并发只发放一次；召唤和到期与背包、速度、市场一致',async t=>{
  const x=setup(t),{a,b,read,store,card,add,now,tick,db}=x;
  add();const before=a.profile(),api=await activityApi(t,x),input=card();
  const post=()=>api(a,'phantom/redeem',input);
  const results=await Promise.all([post(),post(),post()]);
  assert.ok(results.every(v=>v.status===200));
  assert.equal(results.filter(v=>!v.replayed).length,1);
  const {expires}=read(),after=a.profile(),row=after.inventory.caps.at(-1);
  assert.equal(expires,phantomUntil(now()));
  assert.deepEqual(row,['10181','魅影',0,expires,'phantom-book-v1']);
  assert.equal(after.revision,before.revision+1);assert.deepEqual(after.outfit,before.outfit);
  assert.equal(after.coins,before.coins);assert.equal(after.bankCoins,before.bankCoins);
  assert.equal(fleaItemDescriptor('caps',row),null);
  assert.equal(read(b).state,'locked');
  const wear=()=>store.updateProfile(a.account,{outfit:{hat:'10181'}});
  assert.throws(()=>store.updateProfile(b.account,{outfit:{hat:'10181'}}),{code:'ITEM_NOT_OWNED'});
  wear();assert.ok(read().worn);assert.ok(wornPhantom(a.profile()));assert.equal(movementSpeed(a.profile()),260);
  tick(expires-now()-1);
  assert.ok(wornPhantom(a.profile()));assert.equal(read().state,'active');
  assert.ok(x.send().replayed);assert.equal(read().expires,expires);
  tick();assert.equal(read().state,'expired');assert.ok(!read().hat&&!read().worn);
  assert.equal(a.profile().outfit.hat,'default');assert.equal(a.profile().movementSpeed,100);
  assert.throws(wear,{code:'ITEM_NOT_OWNED'});
  assert.ok(x.send().replayed);assert.deepEqual(a.profile().inventory.caps,before.inventory.caps);
  assert.equal(db.prepare('SELECT count(*) AS n FROM phantom_cards').get().n,1);
});

test('银行 · 暂停、满包、已有永久和写入失败不吞卡，不改原召唤',t=>{
  let paused=true;
  const {a,add,send,read,db,save}=setup(t,{isDeploymentDraining:()=>paused});add();
  assert.throws(()=>send(),{code:'PHANTOM_PAUSE'});paused=false;
  const original=a.profile(),p=a.profile();
  p.inventory.caps=Array(10000).fill(['cap','测试']);
  save(p);assert.throws(()=>send(),{code:'PHANTOM_FULL'});
  for(const id of ['10111','10181','meiying_b']){
    p.inventory.caps=[[id,'灵哨',0,'Infinity']];p.outfit.hat=id;save(p);
    assert.throws(()=>send(),{code:'PHANTOM_OWNED'});assert.equal(read().state,'owned');assert.equal(read().worn,true);
    assert.equal(a.profile().movementSpeed,260);
  }
  save(original);db.exec("CREATE TRIGGER block_card BEFORE UPDATE ON users BEGIN SELECT RAISE(ABORT,'no write'); END;");
  assert.throws(()=>send(),/no write/);assert.equal(read().state,'ready');
  assert.equal(db.prepare('SELECT count(*) AS n FROM phantom_cards').get().n,0);
  db.exec('DROP TRIGGER block_card');assert.equal(send().replayed,false);
});

test('魅影 · 北京时间整月月末、闰年、跨年；只清除同标记装备',()=>{
  const date=d=>Date.parse(d+'T00:01:02.345+08:00');
  for(const [from,to] of [['2026-01-31','2026-02-28'],['2028-01-31','2028-02-29'],
    ['2026-12-31','2027-01-31'],['2026-05-31','2026-06-30'],['2026-03-01','2026-04-01']])
    assert.equal(phantomUntil(date(from)),date(to));
  const row=['10181','长期',0,1],other=['10111','长期',0,1,'phantom-book-v1'];
  const p={inventory:{caps:[row,other,['10181','魅影',0,1,'phantom-book-v1']]},outfit:{hat:'10181'}};
  assert.ok(dropExpiredRentals(p,2));assert.deepEqual(p.inventory.caps,[row,other]);assert.equal(p.outfit.hat,'10181');
  p.inventory.caps=[];assert.equal(movementSpeed(p),100);
});

test('刮刮机 · 鼠标、键盘揭开不落库，二次确认、防连点、召唤与收起、未完成指路',async t=>{
  const {a,add,read,send,store}=setup(t);
  const board=()=>counter('phantom','bank','',{},a.profile());
  const lock=board();await lock.reply(read());
  assert.ok(!lock.btn('确认兑换'));lock.btn('去不死光年').click();
  assert.equal(lock.messages.at(-1).destination,'book');
  add();const u=board();await u.reply(read());
  assert.equal(u.requests[0].url,'/api/phantom');
  const cover=u.byId('list').querySelector('.foil');
  for(let i=0;i<11;i++){
    assert.equal(u.btn('确认兑换'),undefined);
    const pointerId=i+1;
    cover.onpointerdown({button:0,pointerId,target:cover.children[Math.max(0,i-1)]});
    cover.onpointerup({pointerId});
  }
  assert.ok(u.btn('确认兑换'));assert.equal(u.requests.length,1);assert.equal(read().state,'ready');
  u.btn('返回银行').click();assert.equal(read().state,'ready');
  const v=board();await v.reply(read());v.btn('一键刮开').click();
  assert.equal(v.requests.length,1);
  const redeem=v.btn('确认兑换');redeem.click();redeem.click();assert.equal(v.pending.length,1);
  assert.equal(v.requests[1].url,'/api/phantom/redeem');assert.equal(v.requests[1].method,'POST');
  await v.reply(send(v.requests[1].body));assert.equal(v.adopted.length,1);assert.ok(!v.btn('飞往恐龙岛'));
  for(const [name,id] of [['召唤魅影','10181'],['收起魅影','default']]){
    v.btn(name).click();const r=v.requests.at(-1);
    assert.equal(r.method,'PATCH');assert.equal(r.url,'/api/profile');assert.equal(r.body.outfit.hat,id);
    await v.reply({profile:store.updateProfile(a.account,r.body)});
    if(id==='10181'){v.btn('飞往恐龙岛').click();assert.equal(v.messages.at(-1).destination,'flight');}
  }
  assert.ok(v.btn('召唤魅影'));v.root.BoxSceneCounter.close();assert.deepEqual(Object.keys(v.events),[]);
});

test('刮刮机 · 丢回执只重读，迟到响应和离场不改换号后的背包',async t=>{
  const {a,b,add,read,send}=setup(t);
  const board=()=>counter('phantom','bank','',{},a.profile());
  add();const u=board(),v=board(),w=board();await u.reply(read());
  u.btn('一键刮开').click();u.btn('确认兑换').click();const result=send();
  u.pending.shift().reject(Error('断线'));await new Promise(r=>setImmediate(r));
  u.btn('重新读卡').click();await u.reply(read());assert.equal(u.requests.at(-1).url,'/api/session');
  await u.reply({profile:a.profile()});assert.ok(u.btn('召唤魅影'));
  assert.equal(u.requests.filter(r=>r.method==='POST').length,1);
  v.owner.account=b.account;v.events['box:profile']();assert.ok(v.requests[0].signal.aborted);
  await v.reply(result.card);assert.equal(v.adopted.length,0);assert.ok(!v.btn('召唤魅影'));
  await w.reply(read(b));assert.ok(w.btn('重新读卡'));
});
