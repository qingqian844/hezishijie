import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';

const title='海岸的小鲸',wish='祝你明天的考试一切顺利！';
const err=name=>({code:'DEDICATION_'+name});
function fixture(t,options={}){
  const x=sceneActivity(t,options),{store,db}=x;
  function player(name){
    const p=x.player(name,'7'),{account,context}=p;
    const read=()=>store.getDedications(account,context).dedications;
    const send=data=>store.dedicationAction(account,data,context);
    function form(recipient,detail={}){
      const {server,scene,ticket}=read();
      return {action:'send',owner:account,server,scene,ticket,requestId:randomUUID(),confirmed:true,recipient,title,wish,...detail};
    }
    function withdraw(card){
      const {server,scene,ticket}=read();
      return {action:'withdraw',owner:account,server,scene,ticket,requestId:randomUUID(),confirmed:true,card};
    }
    return {...p,read,send,form,withdraw,open:card=>send({action:'open',card}).detail.card,
      check:requestId=>send({action:'check',requestId})};
  }
  const a=player('松子糖'),b=player('小蓝帆'),c=player('第三盒');
  function link(u=a,v=b){
    const {request}=store.requestFriend(u.account,v.account);
    store.respondFriend(v.account,request.id,'accept');
  }
  const size=()=>db.prepare('SELECT count(*) n FROM tuitui_dedications').get().n;
  return {...x,a,b,c,link,size};
}

test('51841 只向已同意的双向好友寄卡，拒绝自己、伪造身份、额外字段与过期预览',t=>{
  const {a,b,c,link,store,actors,size}=fixture(t);
  assert.deepEqual(a.read().friends,[]);assert.equal(a.read().topic,51841);
  const early=a.form(b.account);
  assert.throws(()=>a.send(early),err('FRIEND'));
  store.requestFriend(a.account,b.account);
  assert.throws(()=>a.send(a.form(b.account)),err('FRIEND'));
  link();assert.throws(()=>a.send(early),err('STALE'));
  assert.deepEqual(a.read().friends.map(f=>f.account),[b.account]);
  for(const bad of [{owner:c.account},{server:2},{scene:'1'}])assert.throws(()=>a.send(a.form(b.account,bad)),err('ROOM'));
  for(const bad of [{recipient:a.account},{confirmed:false},{lyrics:'文字'},{audio:'声音'},{link:'地址'},{rank:1},{topic:123}])
    assert.throws(()=>a.send(a.form(b.account,bad)),err('FORM'));
  const form=a.form(b.account);actors.delete(a.account);
  assert.throws(()=>a.send(form),err('ROOM'));
  assert.equal(size(),0);
});

test('短歌名和祝福不接受空白、控制字符、歌词标签、地址和联系方式',t=>{
  const {a,b,link,size}=fixture(t);link();
  for(const field of ['title','wish']){
    for(const value of ['',null,{},'   ','我\n们','小树\u200d叶','<文字>','歌词如下','https://example.invalid',
      'ｗｗｗ 点歌','发到群聊１２３４５６７','微信小蓝','问'.repeat(field==='title'?19:25)])
      assert.throws(()=>a.send(a.form(b.account,{[field]:value})),err('TEXT'));
  }
  assert.equal(size(),0);
  const card=a.send(a.form(b.account,{title:'  海岸  小鲸  '})).receipt.card;
  assert.equal(b.open(card).title,'海岸 小鲸');
});

test('收寄双方单独打开，陌生人和共同好友都读不到，原单重试和换站查单不重复',t=>{
  const {a,b,c,link,store,db,size}=fixture(t);link();link(c,a);link(c,b);
  const draft=a.form(b.account),first=a.send(draft),{card}=first.receipt;
  assert.equal(first.replayed,false);assert.equal(size(),1);
  assert.deepEqual(first.dedications.outbox.rows.map(r=>r.id),[card]);
  assert.equal(b.read().inbox.rows[0].peer,a.account);
  assert.doesNotMatch(JSON.stringify([first,b.read()]),/海岸的小鲸|考试/);
  assert.equal(a.open(card).sent,true);assert.equal(b.open(card).sent,false);
  assert.equal(b.open(card).wish,wish);assert.equal(c.open(card),null);
  assert.equal(c.read().inbox.total,0);assert.equal(c.check(draft.requestId).receipt,null);
  assert.equal(a.send(draft).replayed,true);
  assert.throws(()=>a.send({...draft,wish:'为你加油！'}),err('CONFLICT'));
  assert.throws(()=>a.send({...draft,requestId:randomUUID()}),err('STALE'));
  assert.equal(store.getPrivateChats(b.account).threads.length,0);
  assert.equal(db.prepare('SELECT count(*) n FROM postal_letters').get().n,0);
  assert.equal(db.prepare('SELECT count(*) n FROM moderation_jobs').get().n,1);
  assert.doesNotMatch(JSON.stringify(db.prepare('SELECT * FROM tuitui_dedication_actions').all()),/海岸的小鲸|考试/);
  a.visit('1',20);const current=a.check(draft.requestId);
  assert.deepEqual(current.receipt,first.receipt);assert.equal(current.dedications.server,20);
  assert.equal(current.dedications.scene,'1');assert.equal(size(),1);
});

test('只许原寄件人撤回，双方都不再看到正文，撤回和原寄单重试不能恢复卡片',t=>{
  const {a,b,c,link,size}=fixture(t);link();
  const original=a.form(b.account),{card}=a.send(original).receipt;
  for(const other of [b,c])assert.throws(()=>other.send(other.withdraw(card)),err('GONE'));
  const remove=a.withdraw(card);
  assert.equal(a.send(remove).replayed,false);assert.equal(a.send(remove).replayed,true);
  assert.throws(()=>a.send(a.withdraw(card)),err('GONE'));
  assert.equal(a.send(original).replayed,true);
  assert.equal(a.open(card),null);assert.equal(b.open(card),null);
  assert.equal(size(),0);assert.equal(a.read().dayCount,1);
  assert.equal(a.read().outbox.total,0);assert.equal(b.read().inbox.total,0);
});

test('解除好友或任一方向屏蔽都要隐藏，重新同意也不能恢复旧卡片',t=>{
  const {a,b,link,store,size}=fixture(t);
  for(const who of [a,b,null]){
    link();const original=a.form(b.account),{card}=a.send(original).receipt;
    const stale=a.form(b.account);
    if(who)store.blockFriend(who.account,who===a?b.account:a.account);
    else store.removeFriend(a.account,b.account);
    assert.equal(size(),0);
    assert.equal(a.read().friends.length,0);assert.equal(b.read().inbox.total,0);
    assert.equal(a.open(card),null);assert.equal(b.open(card),null);
    assert.equal(a.send(original).replayed,true);
    assert.throws(()=>a.send(stale),err('STALE'));
    assert.throws(()=>a.send(a.form(b.account)),err('FRIEND'));
    if(who)store.unblockFriend(who.account,who===a?b.account:a.account);
  }
  link();assert.equal(a.read().outbox.total,0);assert.equal(b.read().inbox.total,0);
});
test('四张一页，寄件按每分钟五张、北京日一百张限制，撤回也计入频率',t=>{
  const {a,b,link,tick,now}=fixture(t);
  link();
  const send=()=>a.send(a.form(b.account)),first=send();
  for(let i=1;i<5;i++)send();
  const older=b.send({action:'list',box:'inbox',page:2}).dedications.inbox;
  assert.equal(older.rows.length,1);assert.equal(older.rows[0].id,first.receipt.card);
  assert.equal(b.read().inbox.rows.length,4);
  a.send(a.withdraw(first.receipt.card));
  assert.throws(send,err('RATE'));tick(59999);assert.throws(send,err('RATE'));
  for(let i=5;i<100;i++){if(i%5===0)tick(60000);send();}
  tick(60000);assert.throws(send,err('RATE'));
  assert.equal(a.read().dayCount,100);assert.equal(b.read().inbox.total,99);
  const saved=a.form(b.account);
  tick(86400000-(now()+28800000)%86400000);
  assert.throws(()=>a.send(saved),err('STALE'));
  assert.equal(send().dedications.dayCount,1);
});

test('禁言与本机审核沿用私信规则，撤下时只影响原卡，不改私聊内容',t=>{
  const {a,b,store,link,size}=fixture(t);link();
  const first=a.send(a.form(b.account)),second=a.send(a.form(b.account));
  const job=store.nextModerationJob({workerId:'card-test'});
  assert.equal(job.eventId,'dedication:'+first.receipt.card);
  assert.equal(job.channel,'privateChat');
  assert.deepEqual(job.context,{field:'dedication',id:first.receipt.card,peer:b.account});
  assert.equal(job.text,title+'\n'+wish);
  // 本机模拟两次审核结论，只触发指定卡片的撤下分支。
  const decision={verdict:'violation',category:'severe_abuse',confidence:1,evidence:['海岸']};
  store.completeModerationJob({id:job.id,leaseToken:job.leaseToken,decision,confirmation:decision});
  assert.equal(size(),1);assert.equal(b.open(first.receipt.card),null);
  assert.equal(b.open(second.receipt.card).title,title);
  assert.throws(()=>a.send(a.form(b.account)),{code:'MODERATION_MUTED'});
  assert.ok(a.check(first.receipt.requestId).replayed);
  a.send(a.withdraw(second.receipt.card));assert.equal(size(),0);
});

test('维护和事务中断不留空单，收件人、审核队列、频率与原卡一起回滚',t=>{
  let paused=true;
  const {a,b,db,link,size}=fixture(t,{isDeploymentDraining:()=>paused});link();
  const draft=a.form(b.account);
  assert.throws(()=>a.send(draft),err('PAUSE'));paused=false;
  db.exec("CREATE TRIGGER test_skip BEFORE INSERT ON tuitui_dedication_actions BEGIN SELECT RAISE(IGNORE); END");
  assert.throws(()=>a.send(draft),err('RECORD'));
  assert.equal(size(),0);assert.equal(a.read().dayCount,0);
  assert.equal(db.prepare('SELECT count(*) n FROM moderation_jobs').get().n,0);
  db.exec('DROP TRIGGER test_skip');const first=a.send(draft),remove=a.withdraw(first.receipt.card);
  db.exec("CREATE TRIGGER test_skip BEFORE INSERT ON tuitui_dedication_actions BEGIN SELECT RAISE(IGNORE); END");
  assert.throws(()=>a.send(remove),err('RECORD'));assert.equal(size(),1);
  paused=true;
  assert.equal(a.check(draft.requestId).receipt.card,first.receipt.card);
});

test('HTTP 本人读写、断线跨站核对、举报与屏蔽，正文不会进入查看列表或空回单',async t=>{
  const x=fixture(t),{a,b,c,link}=x;link();
  const api=await activityApi(t,x);
  const path='tuitui/dedications',act=path+'/action',draft=a.form(b.account);
  assert.equal((await api(null,path)).status,401);
  assert.equal((await api(a,path+'?account='+b.account)).status,400);
  assert.equal((await api(a,act+'?peer='+b.account,draft)).status,400);
  assert.equal((await api(a,act,draft,'https://invalid.test')).status,403);
  const first=await api(a,act,draft);assert.equal(first.status,200);
  const {card}=first.receipt;
  assert.equal((await api(a,act,draft)).replayed,true);
  const check={action:'check',requestId:draft.requestId},open={action:'open',card};
  assert.equal((await api(b,act,check)).receipt,null);
  assert.equal((await api(c,act,open)).detail.card,null);
  a.visit('1',20);const again=await api(a,act,check);
  assert.equal(again.receipt.server,1);assert.equal(again.dedications.server,20);
  assert.equal((await api(b,act,open)).detail.card.wish,wish);
  assert.equal((await api(b,'players/report',{target:a.account,description:'仅供本机合成测试',requestId:randomUUID()})).status,200);
  assert.equal((await api(b,'friends/block',{target:a.account})).status,200);
  assert.equal((await api(b,act,open)).detail.card,null);
  assert.equal((await api(a,path)).dedications.outbox.total,0);
  assert.doesNotMatch(JSON.stringify(await api(a,act,check)),/小蓝帆|海岸的小鲸|考试/);
});
