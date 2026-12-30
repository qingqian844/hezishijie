import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {activityApi,sceneActivity} from './helpers/scene-activity.mjs';
import {POSTAL_VERSION} from '../server/postal-catalog.mjs';
import {createStore} from '../server/store.mjs';

const start=Date.parse('2027-11-22T00:00:00+08:00'),open=start+5*86400000+16*3600000,end=open+600000;
const code=name=>e=>e.code==='THANKS_RELAY_'+name;
function fixture(t,options={}){
  const x=sceneActivity(t,options),{store,tick,now,player}=x;
  const at=n=>tick(n-now());
  at(start-1000);
  const a=player('小豆邮差','mail'),peers=['蓝桉','木芽','七彩叶'].map(k=>player(k,'mail'));
  const {account,context}=a;
  for(const b of peers)store.respondFriend(b.account,store.requestFriend(account,b.account).request.id,'accept');
  const card=(n,greeting='friend',id=randomUUID())=>store.sendPostalLetter(account,{
    requestId:id,recipient:peers[n].account,text:'谢谢你陪我在湿地放飞。',version:POSTAL_VERSION,
    ...(greeting?{server:a.profile().server,greeting,confirmed:true}:{})
  },context);
  const see=()=>store.getPostalRelay(account,context).relay;
  const ready=()=>{at(start);for(const n of [1,2,0])card(n);at(open);return see();};
  const order=({ticket,year,server}=see())=>({action:'claim',owner:account,server,ticket,year,requestId:randomUUID(),confirmed:true});
  const act=body=>store.postalRelayAction(account,body,context);
  const hats=()=>a.profile().inventory.caps.filter(v=>String(v[0])==='10067');
  return {...x,a,account,context,peers,at,card,see,ready,order,act,hats};
}

test('感恩接力 · 活动周只按已寄感恩卡的不同收件人点亮，重查、普通信和撤回不算',t=>{
  const {at,card,see,peers,db,a,tick,act,order,hats}=fixture(t);
  card(1);
  at(start);
  assert.equal(see().count,0);
  const id=randomUUID();
  card(0,'teacher',id);card(0,'teacher',id);card(0,'classmate');
  a.visit('mail',20);
  assert.equal(see().count,1);
  card(1,null);
  assert.equal(see().count,1);
  card(1,'family');
  tick(60001);
  const last=card(2);
  const before=see();
  assert.equal(before.count,3);
  assert.equal(before.ready,false);
  assert.equal(before.ticket,null);
  assert.equal(before.from,start);
  assert.equal(before.until,start+7*86400000);
  assert.equal(before.opens,open);assert.equal(before.closes,end);
  assert.ok(peers.every(peer=>!JSON.stringify(before).includes(peer.account)));
  at(open);
  const claim=order();
  db.prepare('UPDATE postal_letters SET text=? WHERE id=?').run('[内容已撤回]',last.letter.id);
  assert.equal(see().count,2);
  assert.throws(()=>act(claim),code('SHORT'));
  assert.deepEqual(hats(),[]);
  card(2);
  assert.equal(see().ready,true);
  at(start+7*86400000);card(2);
  assert.equal(see().count,3);
  at(Date.parse('2028-01-01T00:00:00+08:00'));
  assert.equal(see().count,0);
});

test('感恩接力 · 北京时间四点开领，十分钟截止，领取时仍核对本人和所处的邮局',t=>{
  const {at,see,ready,order,act,hats,a,context,actors,account}=fixture(t);
  const claim=order(ready());
  at(open-1);
  assert.equal(see().ready,false);
  assert.throws(()=>act(claim),code('TIME'));
  at(open);assert.equal(see().ready,true);
  assert.throws(()=>act({...claim,confirmed:false}),code('FORM'));
  assert.throws(()=>act({...claim,owner:'2222222'}),code('OWNER'));
  assert.throws(()=>act({...claim,year:2010}),code('STALE'));
  assert.throws(()=>act({...claim,count:3}),code('FORM'));
  a.visit('mail',20);assert.throws(()=>act(claim),code('STALE'));
  a.visit('4',20);assert.throws(see,code('ROOM'));
  a.visit('mail');actors.get(account).sessionId='gone';
  assert.throws(()=>act(claim),code('ROOM'));
  actors.get(account).sessionId=context.sessionId;
  at(end-1);assert.equal(see().ready,true);
  at(end);assert.equal(see().ready,false);
  assert.throws(()=>act(claim),code('TIME'));assert.deepEqual(hats(),[]);
});

test('感恩接力 · 相同账号跨站、断开和重开后只发一顶，不自动换帽',t=>{
  const x=fixture(t),{at,see,ready,store,order,act,hats,a,account,context,filename,now,actors}=x;
  const claim=order(ready()),before=a.profile();
  const result=act(claim),receipt=result.relay.receipt;
  assert.equal(result.replayed,false);
  assert.equal(receipt.itemId,'10067');assert.equal(receipt.claimedAt,open);
  assert.deepEqual(a.profile().outfit,before.outfit);
  assert.equal(a.profile().coins,before.coins);
  assert.equal(hats().length,1);
  assert.equal(see().ready,false);
  at(end+10000);
  a.visit('mail',20);
  const lookup={action:'check',owner:account,requestId:claim.requestId};
  assert.deepEqual(act(lookup).relay.receipt,receipt);
  assert.equal(act(claim).replayed,true);
  assert.throws(()=>act({...claim,requestId:randomUUID()}),code('OWNED'));
  assert.throws(()=>act({...claim,server:20}),code('CONFLICT'));
  assert.throws(()=>act({...lookup,requestId:randomUUID()}),code('MISSING'));
  assert.equal(store.updateProfile(account,{outfit:{hat:'10067'}}).outfit.hat,'10067');
  const db2=createStore({filename,now,getLiveActor:id=>actors.get(id)});
  try{
    const replay=db2.postalRelayAction(account,lookup,context);
    assert.deepEqual(replay.relay.receipt,receipt);
    assert.equal(replay.replayed,true);
    assert.equal(db2.getProfile(account).outfit.hat,'10067');
  }finally{db2.close();}
  assert.equal(hats().length,1);
});

test('感恩接力 · 写入回单或背包失败会一并回滚，旧数字帽号也不能领第二顶',t=>{
  const {ready,see,db,account,order,act,hats,a}=fixture(t);
  const claim=order(ready()),profile=a.profile();
  for(const operation of ['INSERT ON postal_relay_hats','UPDATE OF profile ON users']){
    db.exec("CREATE TRIGGER stop_relay BEFORE "+operation+" BEGIN SELECT RAISE(ABORT,'no change'); END");
    assert.throws(()=>act(claim),/no change/);
    db.exec('DROP TRIGGER stop_relay');
    assert.equal(see().receipt,null);
    assert.deepEqual(a.profile(),profile);
  }
  profile.inventory.caps.push([10067,'感恩帽',0,'Infinity']);
  db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(profile),account);
  assert.equal(see().held,true);
  assert.equal(see().ready,false);
  assert.throws(()=>act(claim),code('OWNED'));
  assert.equal(hats().length,1);assert.equal(see().receipt,null);
});
test('感恩接力 · 三封卡刚好压在边界外，或领奖时邮局停写，保留资格重读',t=>{
  let paused=false;
  const {at,act,card,see,order,hats}=fixture(t,{isDeploymentDraining:()=>paused});
  for(const i of [0,1,2])card(i);
  at(start);assert.equal(see().count,0);
  at(open);for(const i of [0,1,2])card(i);
  const b=order();paused=true;
  assert.throws(()=>act(b),code('PAUSED'));
  assert.equal(hats().length,0);
  assert.equal(see().ready,true);
  paused=false;at(end-1);assert.equal(act(b).replayed,false);
});

test('感恩接力 · HTTP 只回本人计数，成功消息一次，核对和另一人的进度不触发通知',async t=>{
  const x=fixture(t),{a,peers,ready,order}=x;
  const ids=[],postal=[];
  const request=await activityApi(t,x,{onProfile:p=>ids.push(p.account),onPostal:m=>postal.push(m)});
  const get='postal/relay',post=get+'/action';
  ready();
  assert.equal((await request(null,get)).status,401);
  assert.equal((await request(a,get+'?owner=1')).status,400);
  const other=await request(peers[0],get),current=await request(a,get);
  assert.equal(other.relay.count,0);assert.equal(other.relay.ticket,null);
  assert.equal(current.status,200);assert.equal(current.relay.count,3);
  assert.doesNotMatch(JSON.stringify(current),/蓝桉|陪我在湿地|七彩叶|木芽/);
  const body=order(current.relay);
  assert.equal((await request(peers[0],post,body)).status,409);
  const replies=await Promise.all([request(a,post,body),request(a,post,body)]);
  assert.deepEqual(replies.map(r=>r.status),[200,200]);
  assert.deepEqual(replies.map(r=>r.replayed).sort(),[false,true]);
  assert.deepEqual(replies[0].relay.receipt,replies[1].relay.receipt);
  const result=await request(a,post,{action:'check',owner:a.account,requestId:body.requestId});
  assert.deepEqual(result.relay.receipt,replies[0].relay.receipt);
  assert.deepEqual(ids,[a.account]);assert.deepEqual(postal,[]);
});
