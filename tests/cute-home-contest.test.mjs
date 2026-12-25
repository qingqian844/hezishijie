import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';
import {reviewCuteHome} from '../scripts/review-cute-home.mjs';
import {cutePeriod} from '../server/cute-home-contest.mjs';
import {PATTERN_FURNITURE} from '../server/home-model-catalog.mjs';

const day=86400000,start=Date.UTC(2027,9,10,16),end=start+7*day;
const url='home/fair/cute',post=url+'/action',pencil='relic:61020013';
const order=(c,action='submit')=>({action,ticket:c.ticket,requestId:randomUUID(),period:c.period,
  ...(action==='submit'?{confirm:true}:{number:c.mine.number})});
function setup(t,opts){
  const x=sceneActivity(t,opts),{store,db,actors}=x;
  const at=time=>x.tick(time-x.now());at(start+3600000);
  const go=(p,server=1,owner=p.account,scene='mushroom1')=>{
    store.savePosition(p.account,{server,scene,visitOwner:owner});
    actors.set(p.account,{owner,sessionId:p.context.sessionId,scene,server});
  };
  const create=(name='青苔小屋')=>{const p=x.player(name,'mushroom1');go(p);return p;};
  const home=(p,action,data={})=>store.homeAction(p.account,{action,...data});
  const place=(p,itemId='14001')=>{
    if(itemId==='14001')home(p,'buy',{itemId,quantity:1});
    return home(p,'place',{room:'mushroom1',itemId,x:440,y:481,rotation:180}).placement;
  };
  const get=(p,period,page)=>store.getCuteHome(p.account,p.context,period,page).cute;
  const send=(p,input)=>store.cuteHomeAction(p.account,input,p.context);
  const submit=p=>{place(p);return send(p,order(get(p))).receipt.number;};
  const judge=(action,id)=>reviewCuteHome(x.filename,action,id==null?undefined:String(id),x.now);
  const publish=()=>judge('publish',start);
  const grab=p=>order(get(p,start),'claim');
  function enroll(p){
    p.visit('midao');
    store.yinweiMissionAction(p.account,{action:'guard',missionId:1});
    const result=store.kuntaAction(p.account,{action:'enroll',expectedRevision:0,requestId:randomUUID()},p.context);
    go(p);return result.kunta;
  }
  const check=()=>{
    assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[]);
    assert.equal(db.prepare('PRAGMA integrity_check').get().integrity_check,'ok');
  };
  return {...x,at,create,place,home,go,get,send,submit,judge,publish,grab,enroll,check};
}
test('萌小家 · 北京时间 10 月 11 日至 17 日，七天重温不能占用年度首日',()=>{
  for(const year of [2012,2026,2027,2028]){
    const t=Date.UTC(year,9,10,16);
    assert.ok(cutePeriod(t-1).end<=t);
    assert.deepEqual(cutePeriod(t),{start:t,end:t+7*day,annual:true});
    assert.deepEqual(cutePeriod(t+7*day-1),cutePeriod(t));
    assert.deepEqual(cutePeriod(t+7*day),{start:t+7*day,end:t+14*day,annual:false});
  }
});
test('萌小家 · 明确确认真实家具，当前角色、房间、锁门、来访和周展各自核对',async t=>{
  const {store,create,home,place,go,get,send,actors,check,...x}=setup(t);
  const a=create(),b=create('春雪'),http=await activityApi(t,{...x,store,actors});
  assert.equal((await http(a,url)).cute.period,start);
  assert.equal((await http(a,url+'?page=2&page=2')).status,400);
  assert.equal((await http(a,url+'?period=bad')).status,400);
  assert.equal((await http(a,url+'?owner=mine')).status,400);
  assert.equal((await http(null,url)).status,401);
  const stale=order(get(a));
  assert.equal((await http(a,post,stale)).code,'CUTE_HOME_EMPTY');
  place(a);assert.equal((await http(a,post,stale)).code,'CUTE_HOME_STALE');
  const body=order(get(a)),before=a.profile();
  for(const mod of [{confirm:false},{card:{}},{coins:10000},{action:'first'},{account:b.account},{requestId:'short'}])
    assert.equal((await http(a,post,{...body,...mod})).code,'CUTE_HOME_FIELDS');
  assert.equal((await http(a,post+'?page=1',body)).status,400);
  const [first,again]=await Promise.all([http(a,post,body),http(a,post,body)]);
  assert.equal(first.status,200);assert.deepEqual(first.receipt,again.receipt);assert.notEqual(first.replayed,again.replayed);
  const mine=first.cute.mine;
  assert.equal(mine.card.pieces.length,1);assert.equal(mine.card.pieces[0].rotation,180);
  assert.deepEqual(a.profile(),before);assert.equal(first.cute.total,1);
  assert.equal(store.getRoomFair(a.account,a.context).total,0);
  assert.throws(()=>send(a,order(get(a))),{code:'CUTE_HOME_EXISTS'});
  assert.throws(()=>send(a,{...body,ticket:get(a).ticket}),{code:'CUTE_HOME_CONFLICT'});
  go(b,20);const guest=get(b);
  assert.equal(guest.entries[0].mine,false);
  for(const secret of [a.account,'青苔小屋',body.ticket,body.requestId,'instanceId','placementId','account'])
    assert.ok(!JSON.stringify(guest).includes(secret));
  assert.throws(()=>send(b,order({...guest,mine},'withdraw')),{code:'CUTE_HOME_GONE'});
  go(b,1,a.account);
  assert.throws(()=>get(b),{code:'ROOM_FAIR_SCENE'});
  go(b);place(a);assert.equal(get(b).entries[0].card.pieces.length,1);
  home(a,'lockRooms',{locked:true});assert.equal(get(b).total,0);
  assert.equal(get(a).mine,null);assert.throws(()=>send(a,order(get(a))),{code:'CUTE_HOME_LOCKED'});
  home(a,'lockRooms',{locked:false});
  assert.equal(send(a,body).cute.mine,null);
  assert.throws(()=>send(a,{...body,requestId:randomUUID()}),{code:'CUTE_HOME_STALE'});
  actors.delete(a.account);assert.throws(()=>get(a),{code:'ROOM_FAIR_SCENE'});check();
});
test('萌小家 · 打造家具可以单独参赛，纪念品可一同摆放，只有奖品时需再添一件',t=>{
  const {db,create,place,get,send,check}=setup(t),a=create();
  const add=(itemId,name)=>{
    const p=a.profile();p.inventory.furniture.push([itemId,name,0,'Infinity']);
    db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(p),a.account);
    place(a,itemId);
  };
  add('30020005','五彩环');assert.equal(get(a).ready,false);
  assert.throws(()=>send(a,order(get(a))),{code:'CUTE_HOME_EMPTY'});
  const item=PATTERN_FURNITURE[0];add(item.id,item.name);
  assert.equal(get(a).ready,true);assert.equal(send(a,order(get(a))).cute.mine.card.pieces.length,2);
  check();
});
test('萌小家 · 匿名翻页、双向屏蔽、撤回后可重投，旧收据不会重挂画面',t=>{
  const {store,create,submit,send,get,check}=setup(t);
  const players=['雪屋','叶屋','红屋','粉屋','黄屋','花屋'].map(create);
  const [a,b,c]=players,ids=players.map(submit);
  assert.deepEqual(get(a).entries.map(v=>v.number),ids.slice(2).reverse());
  assert.equal(get(a,start,5).page,2);
  store.blockFriend(a.account,b.account);store.blockFriend(c.account,a.account);
  assert.equal(get(a).total,4);assert.equal(get(a).pages,1);assert.equal(get(b).total,5);
  assert.equal(get(c).total,5);
  const drop=order(get(a),'withdraw');send(a,drop);
  const res=send(a,order(get(a)));assert.ok(res.receipt.number>ids.at(-1));
  assert.equal(send(a,drop).cute.mine.number,res.receipt.number);
  assert.throws(()=>send(a,{...drop,requestId:randomUUID()}),{code:'CUTE_HOME_STALE'});check();
});
test('萌小家 · 只准本机评定，截止前不得选奖，未审完不能公布，不合规者清稿且没有参与奖',t=>{
  const {create,submit,judge,publish,grab,get,send,db,at,check}=setup(t);
  const a=create(),b=create('蘑菇小屋'),c=create('花瓣小屋'),n=submit(a),m=submit(b),k=submit(c);
  const original=judge('list');
  assert.ok(original.includes(start+' '+n+'号 待评'));assert.ok(!original.includes(a.account));
  assert.throws(()=>publish(),/截稿/);assert.throws(()=>judge('first',n),/截稿/);
  judge('reject',m);
  assert.equal(get(b).mine.grade,'rejected');assert.equal(get(b).mine.card,null);
  assert.equal(get(a).total,2);assert.throws(()=>send(b,order(get(b))),{code:'CUTE_HOME_EXISTS'});
  assert.throws(()=>judge('participant',m),/退回/);
  const late=order(get(a));at(end);
  assert.throws(()=>send(a,late),{code:'CUTE_HOME_STALE'});
  assert.throws(()=>send(a,order(get(a,start))),{code:'CUTE_HOME_CLOSED'});
  judge('third',n);assert.equal(get(a,start).mine.grade,'pending');
  assert.throws(()=>send(a,grab(a)),{code:'CUTE_HOME_WAIT'});
  assert.throws(()=>publish(),/未评定/);assert.throws(()=>judge('third',n),/已经是/);
  judge('first',n);judge('first',k);publish();
  assert.throws(()=>judge('third',n),/公布/);assert.throws(()=>publish(),/公布/);
  assert.equal(get(a,start).entries.filter(v=>v.grade==='first').length,2);
  assert.deepEqual(get(b).due,[]);assert.throws(()=>send(b,grab(b)),{code:'CUTE_HOME_WAIT'});
  assert.equal(db.prepare('SELECT card FROM cute_home_entries WHERE number=?').get(m).card,null);
  check();
});
test('萌小家 · 一等奖和参与奖各领一档，已公布后撤展、锁门、跨站仍可找回往期奖',t=>{
  const {create,submit,judge,publish,grab,home,go,get,send,at,check}=setup(t);
  const a=create(),b=create('金叶'),n=submit(a),m=submit(b);at(end);
  judge('first',n);judge('participant',m);publish();at(end+29*day);
  go(a,20);
  assert.deepEqual(get(a).due,[start]);
  home(a,'lockRooms',{locked:true});assert.equal(get(a,start).mine.card,null);
  const drop=order(get(b,start),'withdraw');send(b,drop);assert.equal(get(a,start).total,0);
  const before=a.profile().coins,q=grab(a),r=send(a,q);
  assert.equal(r.profile.coins,before+10000);assert.equal(r.receipt.hat,'10038');
  assert.deepEqual(r.profile.inventory.caps.find(c=>c[0]==='10038'),['10038','面包移动城堡',0,'Infinity']);
  assert.equal(r.cute.mine.receipt.after,r.profile.coins);assert.deepEqual(r.cute.due,[]);
  assert.equal(send(a,q).replayed,true);assert.equal(a.profile().coins,before+10000);
  assert.throws(()=>send(a,grab(a)),{code:'CUTE_HOME_TAKEN'});
  const base=b.profile().coins,w=send(b,grab(b));assert.equal(w.profile.coins,base+1000);
  assert.equal(w.receipt.hat,undefined);assert.equal(w.receipt.pencils,undefined);check();
});
test('萌小家 · 已有和寄售中的面包移动城堡各保留原帽，不推测折币补偿',t=>{
  const {store,db,create,submit,judge,publish,grab,go,send,at,check}=setup(t);
  const a=create(),b=create('木头房');
  for(const p of [a,b]){
    const profile=p.profile();profile.inventory.caps.push(['10038','面包移动城堡',0,'Infinity']);
    db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(profile),p.account);
  }
  const nums=[submit(a),submit(b)];at(end);for(const n of nums)judge('first',n);publish();
  at(end+10*3600000);
  store.savePosition(a.account,{scene:'shichang01',server:1,visitOwner:a.account});
  const market=opts=>store.fleaAction(a.account,{zone:1,requestId:randomUUID(),expectedVersion:store.getFlea(a.account,1).flea.version,...opts});
  const {stall}=market({action:'rent',slot:1});
  market({action:'list',stallId:stall.stallId,category:'caps',itemId:'10038',quantity:1,unitPrice:70});
  go(a);
  for(const p of [a,b]){
    const before=p.profile(),r=send(p,grab(p));
    assert.equal(r.receipt.kept,true);assert.equal(r.receipt.hat,undefined);
    assert.equal(r.profile.coins,before.coins+10000);
    assert.deepEqual(r.profile.inventory.caps,before.inventory.caps);
  }
  check();
});
test('萌小家 · 二等奖 80 支、三等奖 50 支进隐卫背包，登记前后都能领，写收据中断整笔回滚',t=>{
  const {store,db,create,submit,judge,publish,grab,enroll,send,get,at,check}=setup(t);
  const a=create(),b=create('木屋'),starter=enroll(a),ids=[submit(a),submit(b)];
  at(end);judge('second',ids[0]);judge('third',ids[1]);publish();
  const q=grab(a),before=a.profile();
  db.exec("CREATE TRIGGER interrupt_award BEFORE INSERT ON cute_home_orders BEGIN SELECT RAISE(ABORT,'lost receipt'); END");
  assert.throws(()=>send(a,q),/lost receipt/);
  assert.deepEqual(a.profile(),before);assert.equal(get(a,start).mine.receipt,null);
  const k=p=>store.getKunta(p.account).kunta;
  assert.equal(k(a).revision,starter.revision);
  assert.equal(db.prepare("SELECT count(*) AS n FROM kunta_items WHERE item_id=?").get(pencil).n,0);
  db.exec('DROP TRIGGER interrupt_award');
  const r=send(a,q);assert.equal(r.profile.coins,before.coins+5000);assert.equal(r.receipt.pencils,80);
  assert.equal(r.receipt.enrolled,true);
  assert.equal(send(a,q).replayed,true);assert.equal(k(a).revision,starter.revision+1);
  const base=b.profile().coins,other=send(b,grab(b));
  assert.equal(other.receipt.pencils,50);assert.equal(other.receipt.enrolled,false);
  assert.equal(b.profile().coins,base+2000);assert.equal(k(b),null);
  enroll(b);
  for(const [p,amount] of [[a,80],[b,50]]){
    const state=k(p),pieces=state.bag.filter(v=>v.itemId===pencil);
    assert.equal(new Set(pieces.map(v=>v.instanceId)).size,amount);
    assert.ok(pieces.every(v=>v.name==='2B铅笔'&&v.equippedSlot===null));
    const gear=store.kuntaAction(p.account,{action:'equip',slot:0,instanceId:pieces[0].instanceId,
      requestId:randomUUID(),expectedRevision:state.revision},p.context).kunta;
    assert.equal(gear.loadout.auxiliary[0].itemId,pencil);
  }
  assert.equal(store.grantCutePencils,undefined);check();
});
test('萌小家 · 余额不足以容纳奖金时不发帽不结算，余额恢复后能重用原请求',t=>{
  const {db,create,submit,judge,publish,grab,get,send,at,check}=setup(t),a=create(),n=submit(a);at(end);
  judge('first',n);publish();const body=grab(a);
  const set=coins=>db.prepare("UPDATE users SET profile=json_set(profile,'$.coins',?) WHERE account=?").run(coins,a.account);
  set(999990001);assert.throws(()=>send(a,body),{code:'CUTE_HOME_LIMIT'});
  assert.equal(get(a,start).mine.receipt,null);assert.ok(!a.profile().inventory.caps.some(r=>r[0]==='10038'));
  set(999990000);assert.equal(send(a,body).profile.coins,1000000000);check();
});
