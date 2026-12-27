import test from 'node:test';
import assert from 'node:assert/strict';
import {Readable} from 'node:stream';
import {DatabaseSync} from 'node:sqlite';
import {randomUUID} from 'node:crypto';
import {createStore,defaultProfile} from '../server/store.mjs';
import {createLifeStore} from '../server/life-store.mjs';
import {createSocialStore} from '../server/social-store.mjs';
import {createApi} from '../server/api.mjs';
import {ApiError} from '../server/auth.mjs';

const pot='14001',chair='14021',gift='home/gift',inbox='home/inbox',mark=inbox+'/read';
const origin='http://local.invalid';
function setup(t){
  let clock=Date.parse('2026-05-02T08:00:00+08:00'),serial=7700100,paused=false;
  const now=()=>clock,actors=new Map(),sent=[];
  const store=createStore({filename:':memory:',now,accountNumber:()=>String(++serial),isDeploymentDraining:()=>paused,
    getLiveActor:(a,ctx)=>actors.get(a)?.sessionId===ctx?.sessionId?actors.get(a):null});
  t.after(()=>store.close());
  function user(name){
    const {account}=store.createUser({name,passwordHash:'scrypt$inbox-fixture'});
    const context=store.createSession(account);
    function move(scene='home',owner=account,server=1){
      store.savePosition(account,{scene,server,visitOwner:owner});
      actors.set(account,{scene,server,owner,account,sessionId:context.sessionId});
    }
    move();
    return {account,context,move,profile:()=>store.getProfile(account),
      buy:(itemId,quantity=1)=>store.homeAction(account,{action:'buy',itemId,quantity}),
      page:before=>store.homeInbox(account,{before}),read:id=>store.readHomeGift(account,id),
      send:body=>store.giftHome(account,body,context)};
  }
  const sender=user('小方'),me=user('石榴'),other=user('客人');
  const friends=()=>store.respondFriend(me.account,store.requestFriend(sender.account,me.account).request.id,'accept');
  friends();sender.buy(pot);const first=sender.send({recipient:me.account,itemId:pot,message:'早上好'}).gift;
  const form=()=>({action:'returnGift',requestId:randomUUID(),replyTo:first.id,confirmed:true,recipient:sender.account,
    scene:me.profile().scene,server:me.profile().server,itemId:chair,quantity:1,message:' 谢谢你的花盆 '});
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
  const status=()=>[sender.profile(),me.profile(),sender.page(),me.page()];
  return {sender,me,other,store,first,now,actors,sent,call,form,status,friends,tick:(ms=1)=>clock+=ms,pause:v=>paused=v};
}

test('家具礼盒 · 送达已入库，未读提示覆盖全部来件，只有本人确认一条才会标记，反复查看不增库存',async t=>{
  const {me,first,sender,other,call,now,tick,sent}=setup(t);
  assert.deepEqual(me.profile().inventory.furniture.map(r=>r[0]),[pot]);
  const second=sender.send({action:'checkoutGift',requestId:randomUUID(),price:100,currency:'coins',
    itemId:chair,quantity:1,recipient:me.account,message:'小凳子'}).gift;
  const before=me.profile();
  assert.deepEqual(before.inventory.furniture.map(r=>r[0]),[pot,chair]);
  const page=await call(me,inbox);
  assert.equal(page.status,200);assert.equal(page.account,me.account);assert.equal(page.next,null);
  assert.deepEqual(page.gifts.map(r=>r.id),[second.id,first.id]);assert.equal(page.unread,2);
  assert.ok(page.gifts.every(r=>r.readAt===null&&r.canReturn===false&&r.returnedAt===null));
  assert.deepEqual(await call(me,inbox+'?summary=1'),{status:200,account:me.account,total:2,unread:2,latest:second.id,serverTime:now()});
  assert.equal((await call(null,inbox)).status,401);
  for(const q of ['?owner='+me.account,'?summary=0','?summary=1&summary=1','?before='+first.id+'&summary=1']){
    assert.equal((await call(other,inbox+q)).status,400);
  }
  assert.equal((await call(other,inbox+'?before='+first.id)).code,'GIFT_CURSOR');
  assert.equal((await call(other,mark,{id:first.id})).code,'GIFT_NOT_FOUND');
  assert.equal((await call(me,mark,{id:first.id},'https://elsewhere.invalid')).status,403);
  assert.equal((await call(me,mark,{id:first.id,all:true})).status,400);
  assert.equal((await call(me,mark+'?all=1',{id:first.id})).status,400);
  assert.equal(me.page().unread,2);
  tick();const r=await call(me,mark,{id:first.id});
  assert.equal(r.account,me.account);assert.equal(r.gift.readAt,now());assert.equal(r.unread,1);
  assert.equal(r.gift.canReturn,true);assert.equal(r.gift.returnedAt,null);
  tick();const again=me.read(first.id);assert.deepEqual(again.gift,r.gift);
  assert.equal(again.total,2);assert.equal(again.unread,1);assert.equal(me.page().gifts[0].readAt,null);
  assert.equal(me.read(second.id).unread,0);assert.deepEqual(me.profile(),before);assert.deepEqual(sent,[]);
});

test('家具礼盒 · 必须先读并明确确认自己的可用家具，寄语沿用审核，同单并发或重查不多送',async t=>{
  const {me,first,sender,store,call,form,now,sent,tick,status}=setup(t);
  const q=form();
  assert.equal((await call(me,gift,q)).code,'GIFT_RETURN_READ');
  assert.equal(me.page().unread,1);me.read(q.replyTo);
  assert.equal((await call(me,gift,q)).code,'FURNITURE_UNAVAILABLE');
  me.buy(chair,2);
  const before=status();
  for(const patch of [{confirmed:false},{confirmed:1},{requestId:'123'},{quantity:0},{quantity:100},
    {message:'送'.repeat(121)},{price:1},{currency:'coins'},{ticket:'x'},{itemId:'not-in-the-shop'}]){
    assert.ok((await call(me,gift,{...q,...patch})).status>=400);
  }
  assert.equal((await call(me,gift,q,'https://elsewhere.invalid')).status,403);
  assert.equal((await call(me,gift+'?other=1',q)).status,400);
  assert.deepEqual(status(),before);assert.deepEqual(sent,[]);
  const pair=await Promise.all([call(me,gift,q),call(me,gift,q)]);
  assert.deepEqual(pair.map(r=>r.status),[200,200]);
  assert.deepEqual(pair.map(r=>r.replayed).sort(),[false,true]);
  const r=pair.find(x=>!x.replayed);
  assert.equal(r.requestId,q.requestId);assert.equal(r.replyTo,first.id);assert.notEqual(r.gift.id,first.id);
  assert.deepEqual(r.gift,pair.find(x=>x.replayed).gift);
  assert.equal(r.gift.message,q.message.trim());assert.equal(r.gift.sender.account,me.account);
  assert.equal(r.gift.recipient.account,sender.account);assert.equal(r.gift.itemId,chair);assert.equal(r.gift.quantity,1);
  assert.ok(pair.every(x=>x.profile.account===me.account&&!x.recipientProfile));
  assert.deepEqual(sent.sort(),[sender.account,me.account].sort());
  assert.equal(store.getModerationQueueStatus().pending,1);
  assert.deepEqual(sender.profile().inventory.furniture.map(r=>r[0]),[chair]);
  assert.deepEqual(me.profile().inventory.furniture.map(r=>r[0]),[pot,chair]);
  assert.equal(sender.profile().coins,before[0].coins);assert.equal(me.profile().coins,before[1].coins);
  assert.equal(sender.page().unread,1);assert.equal(me.page().unread,0);
  const listed=me.page().gifts[0];assert.equal(listed.returnedAt,now());assert.equal(listed.canReturn,false);
  assert.equal((await call(me,gift,form())).code,'GIFT_RETURN_DONE');
  for(const patch of [{quantity:2},{replyTo:r.gift.id},{itemId:pot},{message:'另一句话'}])
    assert.equal((await call(me,gift,{...q,...patch})).code,'GIFT_RETURN_CONFLICT');
  tick();sender.read(r.gift.id);me.buy(chair);
  const latest=status(),again=await call(me,gift,q);
  assert.equal(again.replayed,true);assert.equal(again.gift.readAt,null);
  assert.deepEqual(again.profile,me.profile());assert.deepEqual(status(),latest);
  assert.equal(sent.length,2);assert.equal(store.getModerationQueueStatus().pending,1);
});

test('家具礼盒 · 来件不能串人，旧好友保留历史但无法回赠，双方任一方向屏蔽都生效',t=>{
  const {me,sender,other,first,form,store,status,friends}=setup(t);
  me.buy(chair);me.read(first.id);
  const q=form(),send=()=>me.send(q);
  assert.throws(()=>other.send(q),{code:'GIFT_NOT_FOUND'});
  assert.throws(()=>me.send({...q,recipient:other.account}),{code:'GIFT_RETURN_RECIPIENT'});
  const inactive=()=>{
    const before=status(),row=me.page().gifts[0];
    assert.equal(row.canReturn,false);assert.equal(row.message,'早上好');
    assert.throws(send,{code:'VISIT_FORBIDDEN'});assert.deepEqual(status(),before);
  };
  store.removeFriend(me.account,sender.account);inactive();friends();
  for(const [a,b] of [[me,sender],[sender,me]]){
    store.blockFriend(a.account,b.account);inactive();
    store.unblockFriend(a.account,b.account);friends();
    assert.equal(me.page().gifts[0].canReturn,true);
  }
  const r=send();store.blockFriend(sender.account,me.account);
  const again=send();assert.equal(again.replayed,true);assert.equal(again.gift.id,r.gift.id);
  assert.equal(again.recipientProfile,undefined);
});

test('家具礼盒 · 只限本人站台内的自家院子或格子屋，离线、切房、换会话和维护状态均不可新送',t=>{
  const {me,first,sender,actors,form,store,pause}=setup(t);
  me.buy(chair);me.read(first.id);
  const q=form(),act=()=>me.send(q);
  const actor=actors.get(me.account);
  actors.delete(me.account);assert.throws(act,{code:'GIFT_RETURN_ROOM'});
  actors.set(me.account,{...actor,server:4});assert.throws(act,{code:'GIFT_RETURN_ROOM'});
  me.move('home',sender.account);assert.throws(act,{code:'GIFT_RETURN_ROOM'});
  me.move('homeEarly');assert.throws(act,{code:'GIFT_RETURN_ROOM'});
  me.move('bear1',me.account,3);assert.throws(act,{code:'GIFT_RETURN_ROOM'});
  const p=form();assert.throws(()=>store.giftHome(me.account,p,sender.context),{code:'GIFT_RETURN_ROOM'});
  pause(true);assert.throws(()=>me.send(p),{code:'GIFT_RETURN_PAUSE'});
  pause(false);
  const placed=store.homeAction(me.account,{action:'place',itemId:chair,x:240,y:412,room:'mushroom1'}).placement;
  assert.throws(()=>me.send(p),{code:'FURNITURE_UNAVAILABLE'});
  store.homeAction(me.account,{action:'store',placementId:placed.id});
  const ok=me.send(p);assert.equal(ok.replayed,false);
  pause(true);assert.equal(me.send(p).replayed,true);
});

// 在完全隔离的内存库模拟长期来件、满仓和事务中断。历史礼物已入过库，读取不补货。
function archive(t){
  const db=new DatabaseSync(':memory:');t.after(()=>db.close());
  db.exec('PRAGMA foreign_keys=ON; CREATE TABLE users(account TEXT PRIMARY KEY,profile TEXT NOT NULL)');
  const one=(sql,...args)=>db.prepare(sql).get(...args),run=(sql,...args)=>db.prepare(sql).run(...args);
  const transaction=fn=>{
    db.exec('BEGIN IMMEDIATE');
    try{const value=fn();db.exec('COMMIT');return value;}
    catch(error){if(db.isTransaction)db.exec('ROLLBACK');throw error;}
  };
  const me='7701101',peer='7701102',ctx={sessionId:'archive'},now=()=>Date.parse('2026-05-02T18:00:00+08:00');
  const requireProfile=id=>JSON.parse(one('SELECT profile FROM users WHERE account=?',id).profile);
  const persist=p=>run('UPDATE users SET profile=? WHERE account=?',JSON.stringify(p),p.account);
  const getLiveActor=(a,c)=>a===me&&c.sessionId===ctx.sessionId?
    {account:a,owner:me,server:2,scene:'homeEarly',sessionId:ctx.sessionId}:null;
  const options={db,one,run,transaction,now,requireProfile,persist,getLiveActor};
  const social=createSocialStore(options);
  const open=()=>createLifeStore({...options,resolveVisit:social.resolveVisit});
  let life=open();
  for(const a of [me,peer]){
    const p={...defaultProfile(a,'旧用户'),scene:'homeEarly',server:2,visitOwner:a};
    if(a===me)p.inventory.furniture.push([chair,'木木小凳',0,'Infinity']);
    run('INSERT INTO users VALUES(?,?)',a,JSON.stringify(p));
  }
  social.respondFriend(me,social.requestFriend(peer,me).request.id,'accept');
  const historic=(id,read=false,at=now()-10)=>run('INSERT INTO home_gifts VALUES(?,?,?,?,?,?,?,?,?,?,?)',
    id,peer,me,'曾用名','收件人','unlisted','旧版家具',1,'旧寄语',at,read?at:null);
  const page=before=>life.homeInbox(me,{before}),read=id=>life.readHomeGift(me,id);
  const body={action:'returnGift',recipient:peer,itemId:chair,quantity:1,replyTo:'old-1',requestId:randomUUID(),
    scene:'homeEarly',server:2,confirmed:true,message:'多谢'};
  const send=(q=body)=>life.giftHome(me,q,ctx);
  const stock=()=>[requireProfile(me),requireProfile(peer)];
  const snapshot=()=>['users','home_gifts','home_gift_returns'].map(table=>db.prepare('SELECT * FROM '+table+' ORDER BY rowid').all());
  return {db,one,run,me,peer,body,historic,page,send,read,stock,persist,snapshot,reopen:()=>{life=open();}};
}

test('家具礼盒 · 超过百件按来件继续翻页，同毫秒新信不挤掉历史，页外未读和页内已读独立',t=>{
  const {page,historic,stock,read,reopen,send}=archive(t);
  for(let i=0;i<103;i++)historic('old-'+i,i!==1);
  const before=stock(),first=page();
  assert.equal(first.unread,1);assert.equal(first.total,103);assert.equal(first.gifts.length,100);
  assert.equal(first.latest,'old-102');assert.equal(first.next,'old-3');
  assert.ok(first.gifts.every(g=>g.readAt!==null));
  historic('arrived');
  const history=page(first.next);
  assert.deepEqual(history.gifts.map(g=>g.id),['old-2','old-1','old-0']);
  assert.equal(history.unread,2);assert.equal(history.total,104);assert.equal(history.latest,'arrived');
  assert.equal(history.next,null);assert.equal(history.gifts[1].itemName,'旧版家具');
  assert.equal(read('old-1').unread,1);assert.equal(page().gifts[0].id,'arrived');
  assert.equal(page().gifts[0].readAt,null);assert.deepEqual(stock(),before);
  assert.throws(()=>page('gone'),{code:'GIFT_CURSOR'});
  const reply=send();reopen();
  assert.equal(page(first.next).gifts[1].returnedAt,reply.serverTime);
  assert.equal(send().replayed,true);assert.equal(read('arrived').unread,0);
  assert.deepEqual(stock().map(p=>p.inventory.furniture.length),[0,1]);
});

test('家具礼盒 · 对方满仓、已读和寄出回单中断均整笔撤销，恢复后可按原请求回赠',t=>{
  const {db,peer,historic,send,read,stock,persist,snapshot,reopen}=archive(t);
  historic('old-1');
  const before=snapshot();
  db.exec('CREATE TRIGGER refuse_read BEFORE UPDATE OF read_at ON home_gifts BEGIN SELECT RAISE(IGNORE); END;');
  assert.throws(()=>read('old-1'),{code:'GIFT_READ_CHANGED'});
  db.exec('DROP TRIGGER refuse_read');assert.deepEqual(snapshot(),before);
  read('old-1');
  const receiver=stock()[1];receiver.inventory.furniture=Array(200).fill([pot,'花盆',0,'Infinity']);
  persist(receiver);const full=snapshot();
  assert.throws(send,{code:'RECIPIENT_CAPACITY'});assert.deepEqual(snapshot(),full);
  receiver.inventory.furniture.pop();persist(receiver);
  const ready=snapshot();
  for(const [clause,rule] of [
    ["BEFORE UPDATE ON users WHEN NEW.account='"+peer+"'","RAISE(ABORT,'保存失败')"],
    ["BEFORE UPDATE ON users WHEN NEW.account='"+peer+"'","RAISE(IGNORE)"],
    ["BEFORE UPDATE ON users WHEN NEW.account<>'"+peer+"'","RAISE(IGNORE)"],
    ['BEFORE INSERT ON home_gifts','RAISE(IGNORE)'],
    ['BEFORE INSERT ON home_gift_returns','RAISE(IGNORE)'],
    ['AFTER INSERT ON home_gift_returns',"RAISE(ABORT,'保存失败')"]
  ]){
    db.exec('CREATE TRIGGER refuse '+clause+' BEGIN SELECT '+rule+'; END;');
    assert.throws(send,/保存失败|没有保存/);
    db.exec('DROP TRIGGER refuse');assert.deepEqual(snapshot(),ready);
  }
  const result=send();assert.equal(result.replayed,false);assert.equal(stock()[1].inventory.furniture.length,200);
  reopen();assert.equal(send().replayed,true);assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[]);
});

test('家具礼盒 · 已撤回的回赠寄语不会从旧单恢复，也不公开对方的确认时间',t=>{
  const {run,historic,reopen,send,snapshot}=archive(t);
  historic('old-1',true);
  const sent=send();
  run("UPDATE home_gifts SET message='[内容已撤回]',read_at=? WHERE id=?",sent.serverTime+1,sent.gift.id);
  reopen();const saved=snapshot(),again=send();
  assert.equal(again.gift.id,sent.gift.id);assert.equal(again.gift.message,'[内容已撤回]');
  assert.equal(again.gift.readAt,null);assert.deepEqual(snapshot(),saved);
});

test('家具礼盒 · 同名好友和曾用名只按原盒号匹配，对方锁门也能在自己家确认回赠',t=>{
  const {me,sender,other,first,store,form,status}=setup(t);
  store.respondFriend(me.account,store.requestFriend(other.account,me.account).request.id,'accept');
  store.updateProfile(other.account,{name:sender.profile().name});
  store.updateProfile(sender.account,{name:'小方改名了'});
  sender.move('garden1');store.homeAction(sender.account,{action:'lockRooms',locked:true});
  me.move('strawberry1');me.buy(chair);me.read(first.id);
  const q=form(),before=status();
  for(const recipient of [other.account,'0'+sender.account,Number(sender.account),' '+sender.account,me.account])
    assert.throws(()=>me.send({...q,recipient}));
  assert.deepEqual(status(),before);
  const {gift}=me.send(q);assert.equal(gift.recipient.name,sender.profile().name);
  assert.equal(gift.recipient.account,sender.account);assert.equal(other.page().total,0);
  assert.equal(sender.page().total,1);assert.equal(me.page().gifts[0].sender.name,first.sender.name);
});

test('家具礼盒 · 提交已读或回赠期间重新登录，新会话不能替旧请求确认',async t=>{
  const {me,store,first,call,form,sent,status}=setup(t);
  me.buy(chair);
  const relog=()=>{
    store.deleteSession('box_session='+me.context.token);
    Object.assign(me.context,store.createSession(me.account));me.move();
  };
  const r=await call(me,mark,{id:first.id},origin,relog);
  assert.equal(r.status,401);assert.equal(me.page().unread,1);
  me.read(first.id);const q=form(),before=status();
  const failed=await call(me,gift,q,origin,relog);
  assert.equal(failed.status,401);assert.equal(me.page().gifts[0].canReturn,true);
  assert.deepEqual(me.profile().inventory,before[1].inventory);assert.deepEqual(sent,[]);
  const ok=await call(me,gift,q);assert.equal(ok.status,200);assert.equal(ok.replayed,false);
});

test('家具礼盒 · 仓库中的模型、奖品、密使装饰和纪念品不能代替可赠的普通家具',t=>{
  const {historic,stock,persist,send,body,snapshot}=archive(t);
  historic('old-1',true);
  const me=stock()[0],restricted=['30010296','14317','14375','30020001'];
  for(const id of restricted)me.inventory.furniture.push([id,'珍藏',0,'Infinity']);
  persist(me);const old=snapshot();
  for(const itemId of restricted)assert.throws(()=>send({...body,itemId}),{code:'FURNITURE_NOT_FOUND'});
  assert.deepEqual(snapshot(),old);
  assert.equal(send().gift.itemId,chair);
  assert.deepEqual(stock()[0].inventory.furniture.map(row=>row[0]),restricted);
});

test('家具礼盒 · 可自行选择和来件同款的未摆放家具，取消或只看仓库不触发转移',t=>{
  const {me,sender,first,store,status,form}=setup(t);
  me.read(first.id);const saved=status(),q={...form(),itemId:first.itemId};
  assert.equal(store.getHome(me.account).home.inventory.find(r=>r.itemId===pot).available,1);
  assert.deepEqual(status(),saved);
  const r=me.send(q);
  assert.notEqual(r.gift.id,first.id);assert.equal(r.gift.itemId,pot);
  assert.equal(me.profile().inventory.furniture.length,0);assert.equal(sender.profile().inventory.furniture.length,1);
});

test('家具礼盒 · 寄语入队失败不能提前推送对方库存，重试才出现同一笔来件',async t=>{
  const {me,sender,first,form,store,status,call,sent}=setup(t);
  me.buy(chair);me.read(first.id);
  const before=status(),q=form(),submit=store.submitModeratedText;
  store.submitModeratedText=options=>submit({...options,describe:()=>{throw new ApiError(409,'INBOX_TEST','模拟回滚');}});
  assert.equal((await call(me,gift,q)).code,'INBOX_TEST');
  assert.deepEqual(sent,[]);assert.deepEqual(status(),before);assert.equal(store.getModerationQueueStatus().pending,0);
  store.submitModeratedText=submit;
  const r=await call(me,gift,q);assert.equal(r.replayed,false);
  assert.equal(sender.page().unread,1);assert.equal(sender.page().latest,r.gift.id);
  assert.equal(sent.length,2);assert.equal(store.getModerationQueueStatus().pending,1);
});
