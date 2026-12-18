import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';
import counter from './helpers/scene-counter.cjs';
import {POSTAL_VERSION} from '../server/postal-catalog.mjs';

function setup(t){
  const base=sceneActivity(t),{player,store}=base;
  const member=name=>{
    const p=player(name,'1'),args=[p.account,p.context];
    const read=()=>store.getRallyMail(...args),state=()=>read().mail;
    const join=action=>store.rallyAction(p.account,
      {action,ticket:store.getRally(...args).rally.ticket,requestId:randomUUID()},p.context);
    const cmd=(action,key)=>({action,key,ticket:state().ticket,requestId:randomUUID()});
    const post=body=>store.rallyMailAction(p.account,body,p.context);
    const act=(action,key)=>post(cmd(action,key));
    const invite=who=>act('invite',state().friends.find(f=>f.name===who.profile().name).key);
    const inbox=()=>store.getPostalLetters(p.account,{folder:'inbox'});
    return {...p,read,state,act,post,join,cmd,invite,inbox};
  };
  const a=member('小青'),b=member('蓝莓'),c=member('梅花');
  const friends=(p,q)=>store.respondFriend(q.account,store.requestFriend(p.account,q.account).request.id,'accept');
  friends(a,b);friends(c,b);
  return {...base,member,a,b,c,friends};
}

test('龙虎邀请 · 真好友确认寄出，邮局可读但不计寄信任务，接受后同队且只计一次',t=>{
  const {a,b,c,db,store}=setup(t);
  a.join('dragon');c.join('tiger');
  assert.equal(b.state().friends.length,0);
  assert.deepEqual(a.state().friends.map(f=>f.name),['蓝莓']);
  const input=a.cmd('invite',a.state().friends[0].key),result=a.post(input);
  assert.equal(result.mail.remaining,4);assert.equal(result.mail.friends[0].sent,true);
  assert.equal(a.post(input).replayed,true);assert.equal(b.inbox().total,1);
  assert.equal(b.inbox().unreadCount,1);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM postal_send_receipts').get().n,0);
  const letter=store.getPostalLetter(b.account,b.inbox().letters[0].id).letter;
  assert.equal(letter.rally,true);assert.match(letter.text,/龙队.*中央车站/s);
  assert.equal(store.markPostalRead(b.account,{id:letter.id}).letter.rally,true);
  assert.equal(store.getPostalLetters(a.account,{folder:'sent'}).total,1);
  assert.equal(b.state().invites.length,1);assert.equal(b.state().side,0);
  c.invite(b);assert.equal(b.state().invites.length,2);
  assert.equal(store.getRally(b.account,b.context).rally.invitations,2);
  assert.deepEqual(a.state().leaders,[]);
  const match=n=>b.state().invites.find(i=>i.side===n).key;
  const invite=match(1),other=match(2);
  b.visit('square');assert.throws(()=>b.act('accept',invite),e=>e.code==='RALLY_MAIL_STATION');
  b.visit('1',2);
  const old=b.cmd('accept',other),yes=b.cmd('accept',invite),before=b.profile();
  assert.equal(b.post(yes).mail.side,1);
  assert.equal(b.post(yes).replayed,true);
  assert.throws(()=>b.post(old));
  assert.deepEqual(b.state().invites,[]);
  assert.throws(()=>b.join('tiger'));
  assert.equal(store.getRally(b.account,b.context).rally.side,1);
  assert.deepEqual(b.profile(),before);
  assert.deepEqual(c.state().leaders,[{name:a.profile().name,side:1,count:1,mine:false}]);
  assert.equal(a.state().score,1);assert.equal(c.state().score,0);
  assert.equal(a.state().friends.length,0);
  store.blockFriend(c.account,a.account);assert.deepEqual(c.state().leaders,[]);
  b.visit('dragonTent');b.join('claim');assert.equal(b.profile().outfit.hat,'10074');
});

test('龙虎邀请 · 可以拒绝、七天失效、删好友和屏蔽不复活，普通选队不算受邀',t=>{
  const {a,b,c,tick,store,friends}=setup(t);a.join('tiger');c.join('dragon');
  a.invite(b);const reject=b.cmd('decline',b.state().invites[0].key);
  assert.equal(b.post(reject).mail.invites.length,0);assert.equal(b.post(reject).replayed,true);
  assert.equal(b.state().side,0);
  assert.equal(a.state().friends[0].sent,true);assert.throws(()=>a.invite(b));
  tick(7*86400000);a.invite(b);const key=b.state().invites[0].key;
  tick(7*86400000);assert.equal(b.state().invites.length,0);assert.throws(()=>b.act('accept',key));
  a.invite(b);const live=b.cmd('accept',b.state().invites[0].key);
  store.removeFriend(a.account,b.account);friends(b,a);
  assert.throws(()=>b.post(live));assert.equal(a.state().friends[0].sent,true);
  c.invite(b);assert.equal(b.state().invites.length,1);store.blockFriend(b.account,c.account);
  assert.deepEqual(c.state().friends,[]);assert.equal(b.state().invites.length,0);
  tick(7*86400000);a.invite(b);const stale=b.cmd('accept',b.state().invites[0].key);
  b.join('tiger');assert.throws(()=>b.post(stale));assert.equal(a.state().score,0);
});

test('龙虎邀请 · 仅限本人令牌，每日五封、重复点击不重寄，信件和邀请一同回滚',t=>{
  const {a,b,c,db,tick,member,friends}=setup(t);
  a.join('dragon');c.join('tiger');const draft=a.cmd('invite',a.state().friends[0].key);
  assert.throws(()=>c.post(draft));assert.throws(()=>c.act('invite',draft.key));
  db.exec("CREATE TRIGGER fail_invite BEFORE INSERT ON rally_invitations BEGIN SELECT RAISE(ABORT,'fail'); END;");
  assert.throws(()=>a.post(draft),/fail/);assert.equal(b.inbox().total,0);assert.equal(a.state().remaining,5);
  db.exec('DROP TRIGGER fail_invite');
  a.post(draft);assert.throws(()=>a.post({...draft,action:'accept'}));
  const targets=Array.from('甲乙丙丁戊',n=>member(n+'小风'));for(const p of targets)friends(a,p);
  for(const p of targets.slice(0,4))a.invite(p);
  assert.equal(a.state().remaining,0);
  assert.throws(()=>a.invite(targets[4]),e=>e.status===429);
  tick(86400000);assert.equal(a.state().remaining,5);a.invite(targets[4]);
  assert.equal(a.state().remaining,4);
  assert.equal(b.state().invites.length,1);
});

test('龙虎邀请 · HTTP 验证会话与参数，只有新寄出的信才发送邮局通知',async t=>{
  const x=setup(t),{a,b,c,actors,store}=x,letters=[],updates=[];
  a.join('dragon');
  const api=await activityApi(t,x,{onPostal:v=>letters.push(v),onProfile:p=>updates.push(p)});
  const send=(p,body)=>api(p,'rally-mail/action',body);
  assert.equal((await api(null,'rally-mail')).status,401);
  assert.equal((await api(a,'rally-mail?account=123')).status,400);
  const page=await api(a,'rally-mail');assert.equal(page.status,200);
  const draft=a.cmd('invite',page.mail.friends[0].key);
  for(const patch of [{side:2},{name:'冒名'},{recipient:b.account},{text:'xx'},{key:b.account},{action:'join'},{ticket:1},{requestId:''}])
    assert.equal((await send(a,{...draft,...patch})).status,400);
  const result=await send(a,draft);assert.equal(result.status,200);
  assert.equal(result.delivery,undefined);assert.equal(result.notifyAccounts,undefined);
  assert.equal((await send(a,draft)).replayed,true);
  assert.equal(letters.length,1);assert.deepEqual(letters[0].accounts,[a.account,b.account]);
  assert.equal(letters[0].type,'postal-letter');assert.deepEqual(updates,[]);
  const yes=b.cmd('accept',b.state().invites[0].key);
  assert.equal((await send(c,yes)).status,409);assert.equal((await send(b,yes)).mail.side,1);
  assert.deepEqual(updates,[]);assert.equal(letters.length,1);
  actors.delete(b.account);assert.equal((await api(b,'rally-mail')).status,409);
  b.visit('mail');const letter=store.sendPostalLetter(b.account,
    {recipient:a.account,text:letters[0].letter.text,requestId:randomUUID(),version:POSTAL_VERSION});
  assert.equal(letter.letter.rally,undefined);
});

test('龙虎邀请 · 取消不寄、发信不加分、查收后要二次确认，榜单可回队伍宝典',async t=>{
  const {a,b}=setup(t);a.join('dragon');
  function open(p){
    const ui=counter('rally-mail','1','',{},p.profile()),hit=name=>{const button=ui.btn(name);assert.ok(button,name);button.click();};
    return {ui,hit,ok:()=>ui.reply(p.post(ui.requests.at(-1).body))};
  }
  const x=open(a);await x.ui.reply(a.read());
  x.hit('邀请蓝莓');x.hit('再想想');assert.equal(x.ui.requests.length,1);
  x.hit('邀请蓝莓');x.hit('确定');await x.ok();assert.ok(!x.ui.btn('邀请蓝莓'));
  const y=open(b);await y.ui.reply(b.read());
  y.hit('接受小青的邀请');y.hit('再想想');assert.equal(y.ui.requests.length,1);
  y.hit('接受小青的邀请');y.hit('确定');await y.ok();
  assert.equal(b.state().side,1);assert.equal(y.ui.adopted.length,0);
  y.hit('查看队伍宝典');assert.equal(y.ui.messages.at(-1).destination,'guide');
  x.hit('邀请排行');x.hit('刷新');await x.ui.reply(a.read());
  assert.match(x.ui.byId('hint').textContent,/成功邀请 1 人/);
});

test('龙虎邀请 · 排序翻页、撤回信件和提交时已失去好友关系',async t=>{
  const {a,b,c,member,store,friends,db}=setup(t);
  a.join('dragon');c.join('tiger');
  const others=Array.from('甲乙丙丁戊己',n=>member(n+'阿宝'));
  for(const p of others)friends(a,p);
  const ui=counter('rally-mail','1','',{},a.profile());
  await ui.reply(a.read());
  const old=ui.elements.find(e=>e.isConnected&&e.attrs['aria-label']?.startsWith('邀请'));
  assert.ok(old);ui.btn('下一页').click();old.click();
  assert.equal(ui.requests.length,1);assert.match(ui.byId('hint').textContent,/第 2 \/ 2 页/);
  assert.ok(ui.btn('下一页').disabled);ui.btn('上一页').click();
  const draft=a.cmd('invite',a.state().friends.find(f=>f.name===b.profile().name).key);
  store.removeFriend(a.account,b.account);assert.throws(()=>a.post(draft));
  assert.equal(b.inbox().total,0);
  c.invite(b);const accept=b.cmd('accept',b.state().invites[0].key);
  db.prepare("UPDATE postal_letters SET text='[内容已撤回]' WHERE recipient=?").run(b.account);
  assert.equal(b.state().invites.length,0);assert.throws(()=>b.post(accept));
  assert.equal(c.state().score,0);assert.equal(b.state().side,0);
  for(const p of others.slice(0,2)){
    a.invite(p);p.act('accept',p.state().invites[0].key);
  }
  assert.deepEqual(a.state().leaders,[{name:'小青',side:1,count:2,mine:true}]);
});
