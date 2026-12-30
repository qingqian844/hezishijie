import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createStore} from '../server/store.mjs';
import {footballBook} from './helpers/football-book.mjs';
import {activityApi} from './helpers/scene-activity.mjs';

const hatId='10315',parts=['top','left','right','bottom'];
const build={op:'assemble',hatId,parts,confirmed:true};
const old={action:'claimHat',hatId},stop={op:'begin',kind:'stop'};
const hats=p=>p.inventory.caps.filter(row=>String(row[0])===hatId);
const records=x=>x.db.prepare('SELECT * FROM profession_hat_receipts WHERE account=? AND hat_id=?').all(x.a.account,hatId);
function staged(t){
  const x=footballBook(t);x.course();x.supply();x.dribble();
  assert.equal(x.book().stage,'assemble');return x;
}

test('探戈12 · 带球后才可拼四片，共享原领取凭据，背包新增一顶，普通课与材料不扣减',t=>{
  const x=footballBook(t),{a,book,body,run,act,course,dribble,supply,state}=x;
  assert.equal(book().version,2);assert.equal(book().hatStatus,'locked');
  assert.throws(()=>run(build),{code:'DEBUT_LOCKED'});
  course();supply();assert.equal(book().hatStatus,'ready');
  assert.throws(()=>run(build),{code:'DEBUT_STEP'});
  assert.throws(()=>run(stop),{code:'DEBUT_STEP'});
  dribble();
  for(const extra of [{parts:['top','left','bottom','right']},{hatId:'10316'},{hatId:10315},
    {parts:[...parts,'left']},{confirmed:false},{coins:0},{awarded:true},{hatReceiptId:randomUUID()}]){
    assert.throws(()=>run({...build,...extra}),{code:'DEBUT_FIELDS'});
  }
  assert.throws(()=>run(stop),{code:'DEBUT_STEP'});
  const p=a.profile(),before=state(),order=body(build);
  const {receipt,replayed,professions,profile}=act(order);
  assert.equal(receipt.result,'assembled');assert.equal(receipt.hatId,hatId);
  assert.equal(receipt.awarded,true);assert.equal(replayed,false);assert.ok(receipt.hatReceiptId);
  assert.equal(professions.debut.hatStatus,'owned');assert.equal(professions.debut.assembled,true);
  assert.equal(professions.debut.stage,'stop');assert.equal(professions.debut.stops,0);
  assert.deepEqual(profile,{...p,revision:p.revision+1,inventory:{...p.inventory,
    caps:[...p.inventory.caps,['10315','探戈12',0,'Infinity','career-v1']]}});
  assert.deepEqual(professions.careers,before.careers);
  const again=act(old);assert.equal(again.receiptId,receipt.hatReceiptId);assert.ok(again.replayed);
  assert.deepEqual(act(order).receipt,receipt);assert.ok(act(order).replayed);
  assert.throws(()=>run(build),{code:'DEBUT_STEP'});
  assert.equal(records(x).length,1);assert.deepEqual(a.profile(),profile);
  assert.equal(x.store.updateProfile(a.account,{outfit:{hat:hatId}}).outfit.hat,hatId);
});

test('停球三招 · 看完再选，选错可重试，首发完成不改普通停球或原背包，也不重复练出奖励',t=>{
  const {a,book,state,run,practice,tick}=staged(t);run(build);
  const profile=a.profile(),ordinary=state().careers;
  const s=run(stop).professions.debut.active,answer={op:'finish',sessionId:s.id};
  assert.equal(s.courseId,'football-stop');assert.equal(s.index,0);
  assert.equal(s.materialId,null);assert.equal(s.choices.length,3);assert.ok(s.question);
  tick(7999);assert.throws(()=>run({...answer,choice:2}),{code:'DEBUT_EARLY'});
  tick(1);
  const miss=run({...answer,choice:1});assert.equal(miss.receipt.result,'retry');assert.match(miss.message,/圆圈/);
  assert.equal(book().stops,0);assert.deepEqual(book().active,s);
  run({op:'cancel',sessionId:s.id});assert.equal(book().active,null);
  assert.throws(()=>run({...answer,choice:2}),{code:'DEBUT_SESSION'});
  for(const [index,choice] of [2,0,1].entries()){
    const data=practice('stop',index,choice);
    assert.equal(data.professions.debut.stops,index+1);assert.equal(data.professions.debut.dribbles,3);
  }
  assert.equal(book().stage,'done');assert.equal(book().active,null);
  for(const op of [stop,build,{op:'begin',kind:'dribble'}])assert.throws(()=>run(op),{code:'DEBUT_STEP'});
  assert.deepEqual(state().careers,ordinary);assert.deepEqual(a.profile(),profile);
});

test('原职业帽 · 先领、已转出和旧数字帽分别复用已有资格，过期预览不读作确认',t=>{
  for(const mode of ['first','missing','legacy']){
    const x=staged(t),{a,act,edit,body,run,book}=x;
    const quote=body(build);let claim=null;
    if(mode==='legacy')edit(p=>{p.inventory.caps.push([10315,'旧式足球',3,'历史有效期']);});
    else{
      claim=act(old);
      if(mode==='missing')edit(p=>{p.inventory.caps=p.inventory.caps.filter(r=>r[0]!==hatId);});
    }
    assert.equal(book().hatStatus,mode==='missing'?'claimed':'owned');
    assert.throws(()=>act(quote),{code:'DEBUT_STALE'});
    assert.throws(()=>run(stop),{code:'DEBUT_STEP'});
    const before=a.profile(),prior=records(x);
    const result=run(build);
    assert.equal(result.receipt.awarded,false);assert.equal(result.replayed,false);
    assert.equal(result.receipt.hatReceiptId,claim?.receiptId??null);assert.equal(result.professions.debut.stage,'stop');
    assert.deepEqual(result.profile,before);assert.deepEqual(records(x),prior);
    assert.equal(hats(a.profile()).length,mode==='missing'?0:1);
    if(mode==='legacy'){
      const worn=x.store.updateProfile(a.account,{outfit:{hat:hatId}});
      assert.equal(worn.outfit.hat,hatId);assert.deepEqual(worn.inventory.caps,before.inventory.caps);
    }
    assert.equal(run(stop).professions.debut.active.kind,'stop');
  }
});

test('探戈12 · 旧帽在真实跳蚤摊托管时不能补发，取回后按已有帽拼装',t=>{
  const x=staged(t),{a,store,edit,run,book}=x;
  edit(p=>p.inventory.caps.push([hatId,'老足球',0,'Infinity']));
  a.visit('shichang01');
  const action=data=>store.fleaAction(a.account,{zone:1,requestId:randomUUID(),
    expectedVersion:store.getFlea(a.account,1).flea.version,...data});
  const {stallId}=action({action:'rent',slot:1}).stall;
  const {listingId}=action({action:'list',stallId,category:'caps',itemId:hatId,quantity:1,unitPrice:10}).listing;
  assert.equal(book().hatStatus,'reserved');
  assert.throws(()=>run(build),{code:'FLEA_ITEM_RESERVED'});
  assert.deepEqual(records(x),[]);assert.equal(book().assembled,false);
  action({action:'removeListing',stallId,listingId});
  assert.equal(book().hatStatus,'owned');assert.equal(run(build).receipt.awarded,false);
  assert.deepEqual(hats(a.profile()),[[hatId,'老足球',0,'Infinity']]);
});

test('发帽原子性 · 满包与帽子、角色、训练单写入失败都回滚，原单修复后只记一笔',t=>{
  const x=staged(t),{a,act,edit,db,book,body}=x;
  const p=a.profile(),order=body(build);
  edit(q=>{q.inventory.caps=Array.from({length:10000},(_,i)=>['held'+i,'背包占位']);});
  assert.throws(()=>act(order),{code:'BAG_FULL'});assert.deepEqual(records(x),[]);
  edit(q=>{q.inventory.caps=p.inventory.caps;});
  const original=book();
  for(const clause of ['INSERT ON profession_hat_receipts','UPDATE ON users','INSERT ON football_debut']){
    db.exec("CREATE TRIGGER no_tango AFTER "+clause+" BEGIN SELECT RAISE(ABORT,'failed-tango'); END");
    assert.throws(()=>act(order),/failed-tango/);
    db.exec('DROP TRIGGER no_tango');
    assert.deepEqual(records(x),[]);assert.deepEqual(book(),original);assert.deepEqual(a.profile(),p);
  }
  assert.equal(act(order).receipt.awarded,true);assert.ok(act(order).replayed);
  assert.equal(hats(a.profile()).length,1);assert.equal(records(x).length,1);
});

test('首发续接 · 749 版底稿无拼装字段仍可续练，重开与换站保留原回单和未完停球',t=>{
  const x=staged(t),{a,db,actors,now,filename,tick,book,run,act,body}=x;
  const {serial,last}=book();
  db.prepare("UPDATE football_debut SET state=json_remove(state,'$.assembled','$.stops') WHERE account=? AND serial=?").run(a.account,serial);
  assert.equal(book().assembled,false);assert.equal(book().stops,0);
  assert.equal(book().stage,'assemble');assert.deepEqual(book().last,last);
  const order=body(build),receipt=act(order).receipt;
  const lesson=run(stop).professions.debut.active;
  tick(4000);a.visit('mall',2);
  const other=createStore({filename,now,getLiveActor:(account,c)=>actors.get(account)?.sessionId===c?.sessionId?actors.get(account):null});
  try{
    const post=data=>other.professionAction(a.account,data,a.context);
    const checked=post(order);
    assert.ok(checked.replayed);assert.deepEqual(checked.receipt,receipt);
    assert.equal(checked.receipt.server,1);assert.equal(checked.profile.server,2);
    assert.deepEqual(checked.professions.debut.active,lesson);
    const answer=body({op:'finish',sessionId:lesson.id,choice:2},checked.professions.debut);
    assert.throws(()=>post(answer),{code:'DEBUT_EARLY'});tick(4000);
    assert.equal(post(answer).professions.debut.stops,1);
  }finally{other.close();}
  assert.equal(book().stops,1);assert.equal(book().active,null);
  assert.equal(records(x).length,1);assert.equal(hats(a.profile()).length,1);
});

test('探戈12 · HTTP 旧领取与新拼装同时提交，角色、原站及回单核对，取帽唯一',async t=>{
  const x=staged(t),{a,book,body,player}=x;
  const b=player('另一位球员','1'),api=await activityApi(t,x);
  const post=(payload,user=a)=>api(user,'professions/action',payload);
  let order=body(build);
  assert.equal((await post(order,b)).code,'DEBUT_OWNER');
  const [regular,craft]=await Promise.all([post(old),post(order)]);
  assert.equal(regular.status,200);assert.ok(regular.receiptId);
  let first=craft;
  if(craft.status!==200){
    assert.equal(craft.code,'DEBUT_STALE');assert.equal(book().stage,'assemble');
    order=body(build);first=await post(order);
  }
  assert.equal(first.status,200);
  assert.equal(first.receipt.hatReceiptId,regular.receiptId);
  assert.equal(first.receipt.awarded,!!regular.replayed);
  assert.equal((await post({...order,parts:['left','right','top','bottom']})).code,'DEBUT_FIELDS');
  a.visit('mall',3);
  const proof=await api(a,'professions');
  assert.deepEqual(proof.professions.debut.last,first.receipt);
  assert.equal(proof.professions.debut.server,3);assert.equal(first.receipt.server,1);
  const check=await post(order);assert.deepEqual(check.receipt,first.receipt);assert.ok(check.replayed);
  assert.equal(hats(check.profile).length,1);assert.equal(records(x).length,1);
  assert.equal(hats(b.profile()).length,0);
});

test('探戈12 身份 · 道具和交通工具同号不能当作盒帽，实际拼装时也不吞原行',t=>{
  const x=staged(t),{edit,store,a,run,book}=x;
  edit(p=>{p.inventory.items.push(['同号道具',hatId,3]);p.inventory.transports.push([hatId,'同号车',0,'Infinity']);});
  assert.equal(book().hatStatus,'ready');
  assert.throws(()=>store.updateProfile(a.account,{outfit:{hat:hatId}}),{code:'ITEM_NOT_OWNED'});
  const old=a.profile().inventory;
  const r=run(build);
  assert.equal(r.receipt.awarded,true);assert.equal(hats(r.profile).length,1);
  assert.deepEqual(r.profile.inventory.items,old.items);assert.deepEqual(r.profile.inventory.transports,old.transports);
});
