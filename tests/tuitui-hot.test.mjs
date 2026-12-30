import test from 'node:test';
import assert from 'node:assert/strict';
import {activityApi} from './helpers/scene-activity.mjs';
import {hotClub} from './helpers/tuitui-hot.mjs';
const error=code=>({code:'HOT_'+code});

test('盒报 377 · 三处自愿续写同一份私稿，存稿才标注地点，两题互不替代',t=>{
  const {writer,review}=hotClub(t),a=writer(),b=writer('同行','book');
  const init=a.profile(),start=a.read();
  assert.equal(start.draft,null);assert.deepEqual(start.places,[]);
  a.post(a.body('preview',{parts:[1,0]}));assert.equal(a.read().draft,null);
  assert.deepEqual(a.save([1,1]).hot.places,['push']);
  for(const [site,voice] of [['book',2],['coffee2',3]]){
    a.visit(site);a.select(site);
    assert.deepEqual(a.read().draft,[voice-1,1]);a.save([voice,1]);a.save([voice,1]);
  }
  assert.deepEqual(a.read().places,['push','book','coffee2']);
  assert.equal(b.read().draft,null);assert.deepEqual(b.read().posts,[]);
  assert.deepEqual(review('list'),[]);assert.deepEqual(review('wall'),[]);
  a.select('coffee2','miss');assert.throws(()=>a.read(),error('FORM'));
  a.visit('7');a.select('push','miss');assert.equal(a.read().draft,null);
  a.save([2,0]);a.select();assert.deepEqual(a.read().draft,[3,1]);
  a.post(a.body('erase'));assert.deepEqual(a.read().places,[]);assert.equal(a.read().draft,null);
  a.select('push','miss');assert.deepEqual(a.read().draft,[2,0]);
  assert.deepEqual(a.profile().inventory,init.inventory);assert.equal(a.profile().coins,init.coins);assert.equal(a.profile().bankCoins,init.bankCoins);
});
test('盒报 377 · 无自由文本，预览时不参加，改句、签名、未确认、伪造位置与错站原单都不发表',t=>{
  const {writer,actors}=hotClub(t),a=writer(),b=writer('阿浪'),o=a.order();
  assert.equal(a.read().entry,null);
  for(const x of [{text:'新句子'},{name:'新名字'},{price:0},{anonymous:false},{confirmed:false},
    {parts:[-1,0]},{parts:[0,3]},{parts:[0,0,'额外']},{parts:['0',0]},{parts:[0,0.5]},{topic:'toString'}])
    assert.throws(()=>a.post({...o,...x}),error('FORM'));
  assert.throws(()=>a.post({...o,parts:[2,1]}),error('PREVIEW'));
  assert.throws(()=>b.post(o),error('ROOM'));
  assert.throws(()=>a.post({...o,origin:'book'}),error('ROOM'));
  a.visit('7',2);assert.throws(()=>a.post(o),error('ROOM'));a.visit('7');
  a.save([2,2]);assert.throws(()=>a.post(o),error('STALE'));
  assert.equal(a.read().entry,null);actors.delete(a.account);assert.throws(()=>a.read(),error('ROOM'));
});
test('盒报 377 · 配套卡按预审匿名展示，不跨站传递，不公开私稿、姓名、帐号、地点、时间或审核号',t=>{
  const {writer,db,review}=hotClub(t),a=writer(),b=writer('潮声','book'),c=writer('船桨','coffee2');
  const before=a.profile();
  a.save([2,1]);const order=a.order([1,0]),v=a.post(order);
  assert.equal(v.receipt.state,'approved');assert.equal(a.post(order).replayed,true);
  assert.throws(()=>a.post({...order,parts:[2,0]}),error('CONFLICT'));
  assert.deepEqual(a.check(order.requestId).receipt,v.receipt);assert.equal(b.check(order.requestId).receipt,null);
  assert.deepEqual(b.read().posts,[{parts:[1,0],mine:false}]);assert.deepEqual(c.read().posts,b.read().posts);
  assert.equal(a.read().posts[0].mine,true);assert.deepEqual(a.read().draft,[2,1]);
  assert.throws(()=>a.send(),error('POSTED'));assert.throws(()=>b.clear(),error('EMPTY'));
  const {token}=review('wall')[0];assert.equal(JSON.stringify(b.read()).includes(token),false);
  db.prepare('INSERT INTO social_blocks VALUES(?,?,?)').run(a.account,b.account,1);
  db.prepare('INSERT INTO social_blocks VALUES(?,?,?)').run(c.account,a.account,1);
  assert.deepEqual(b.read().posts,[]);assert.deepEqual(c.read().posts,[]);
  assert.deepEqual(a.profile(),before);
  a.visit('7',2);assert.equal(a.read().total,0);assert.equal(a.read().entry.server,1);
  a.clear();assert.equal(a.read().entry,null);assert.deepEqual(a.read().draft,[2,1]);
  a.visit('7');assert.equal(a.post(order).hot.entry,null);assert.deepEqual(review('wall'),[]);
  assert.throws(()=>review('remove',token));
});
test('盒报 377 · 重组待审，撤下旧审核号失效，退回与下架清句，重投重新取号',t=>{
  const {writer,review}=hotClub(t),a=writer(),b=writer('彩虹');
  assert.equal(a.send([2,1]).receipt.state,'pending');
  const [first]=review('list');assert.deepEqual(Object.keys(first).sort(),['text','title','token','voice']);
  assert.equal(b.read().total,0);a.clear();assert.throws(()=>review('approve',first.token));
  a.send([1,2]);const [second]=review('list');assert.notEqual(second.token,first.token);
  const stale=a.body('withdraw');review('reject',second.token);
  assert.deepEqual(a.read().entry,{server:1,state:'rejected',parts:null});
  assert.throws(()=>a.post(stale),error('STALE'));a.clear();a.send([2,2]);
  const [third]=review('list');review('approve',third.token);assert.throws(()=>review('approve',third.token));
  assert.deepEqual(b.read().posts,[{parts:[2,2],mine:false}]);
  review('remove',third.token);assert.deepEqual(a.read().entry,{server:1,state:'removed',parts:null});
  assert.equal(b.read().total,0);a.clear();assert.equal(a.read().entry,null);
});
test('盒报 377 · 翻页不串题，禁言不阻拦撤下和保存私稿，回单写入失败整单回滚',t=>{
  const {writer,db,now,tick}=hotClub(t),a=writer();
  for(const name of ['茶盒','叶盒','月盒','光盒']){writer(name).send();tick();}
  assert.equal(a.read().pages,2);assert.equal(a.read(2).posts.length,1);
  assert.equal(a.read(6).page,2);assert.throws(()=>a.read(0),error('FORM'));
  a.select('push','miss');assert.equal(a.read().total,0);
  const o=a.order([1,0]);
  db.exec("CREATE TRIGGER break_hot BEFORE INSERT ON tuitui_hot_orders BEGIN SELECT RAISE(ABORT,'hot order');END;");
  assert.throws(()=>a.post(o),/hot order/);assert.equal(a.read().entry,null);assert.equal(a.check(o.requestId).receipt,null);
  db.exec('DROP TRIGGER break_hot');a.post(o);
  db.prepare('INSERT INTO moderation_accounts VALUES(?,1,?,0,?)').run(a.account,now()+60000,now());
  a.clear();a.save([1,2]);assert.throws(()=>a.send(),/禁言/);assert.equal(a.read().total,0);
});
test('盒报 377 · 回环双人独立确认与并发原单，旧每日话题、趣事簿和点歌台均保持原状',async t=>{
  const x=hotClub(t),a=x.writer(),b=x.writer('晨风','book'),request=await activityApi(t,x);
  const get='tuitui/hot',post=get+'/action';
  assert.equal((await request(null,get)).status,401);assert.equal((await request(a,get)).hot.topic,'summer');
  const v=await request(a,post,a.body('preview',{parts:[3,0]}));
  assert.equal(v.status,200);const body=a.body('publish',{...v.preview,anonymous:true},v.hot);
  const both=await Promise.all([request(a,post,body),request(a,post,body)]);
  assert.deepEqual(both.map(v=>v.status),[200,200]);assert.equal(both.filter(v=>v.replayed).length,1);
  const read=await request(b,post,{action:'read',topic:'summer',origin:'book',page:1});
  assert.deepEqual(read.hot.posts,[{parts:[3,0],mine:false}]);
  assert.equal(x.store.getTopic(b.account,b.context).total,0);
  assert.equal((await request(a,'tuitui/dedications')).dedications.dayCount,0);
  assert.equal((await request(a,'tuitui/tales')).tales.entry,null);
});
test('盒报 377 · 咖啡馆热门卡不顶替 1036 的每日话题实发，隔日无奖励也不丢私稿',t=>{
  const {writer,db,tick,store}=hotClub(t),a=writer('泡泡','coffee2');
  a.mission('1036',3);
  const progress=a.progress(),before=a.profile(),wallet=()=>db.prepare('SELECT * FROM box_crystal_wallets WHERE account=?').get(a.account);
  const original=wallet();
  a.save([3,1]);a.send([2,0]);a.clear();
  assert.equal(store.getTopic(a.account,a.context).total,0);
  assert.equal(db.prepare("SELECT COUNT(*) n FROM mission_receipts WHERE kind='topicChat'").get().n,0);
  assert.deepEqual(a.progress(),progress);assert.deepEqual(a.profile(),before);assert.deepEqual(wallet(),original);
  tick(86400000);assert.deepEqual(a.read().draft,[3,1]);assert.equal(a.read().entry,null);
});
