import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';

const read='home/fair',post=read+'/action';
const cmd=({ticket,order,page},action,id)=>({action,ticket,page,order,...(action==='enter'?{confirm:true}:{id})});
const enter=x=>cmd(x,'enter');
function setup(t,opts){
  const x=sceneActivity(t,opts),{store,actors,db}=x;
  const arrive=(a,server=1,scene='mushroom1',owner=a.account)=>{
    store.savePosition(a.account,{scene,server,visitOwner:owner});
    actors.set(a.account,{scene,server,owner,sessionId:a.context.sessionId});
  };
  const player=(name,server=1)=>{
    const a=x.player(name,'mushroom1');arrive(a,server);
    db.prepare("UPDATE users SET profile=json_set(profile,'$.coins',5000) WHERE account=?").run(a.account);
    return a;
  };
  const home=(p,action,payload)=>store.homeAction(p.account,{action,...payload});
  const place=(p,itemId='14001',room=p.profile().scene)=>{
    home(p,'buy',{itemId,quantity:1});
    return home(p,'place',{room,itemId,x:470,y:497,rotation:180}).placement;
  };
  const get=(p,...args)=>store.getRoomFair(p.account,p.context,...args);
  const send=(p,body)=>store.roomFairAction(p.account,body,p.context);
  const submit=p=>{place(p);return send(p,enter(get(p)));};
  return {...x,arrive,player,home,place,get,send,submit};
}
test('格子屋周展 · 明确确认当前格子和实际摆放，陈设与展示分开，不传屋主身份、实例、物料和访客',async t=>{
  const x=setup(t),a=x.player('保密的小屋'),b=x.player('欣赏者');
  const http=await activityApi(t,x),view=await http(a,read);
  assert.equal(view.status,200);assert.equal(view.entries.length,0);assert.equal(view.preview.pieces.length,0);
  assert.equal((await http(a,post,enter(view))).code,'ROOM_FAIR_EMPTY');
  const old=x.place(a);x.place(a,'14369','strawberry1');
  const purchase=x.home(a,'buyTheme',{itemId:'local-summer-starry'});
  const instanceId=purchase.home.themeInventory[0].id;
  x.home(a,'equipTheme',{instanceId,room:'mushroom1'});
  assert.equal((await http(a,post,enter(view))).code,'ROOM_FAIR_STALE');
  const ready=await http(a,read),request=enter(ready);
  assert.deepEqual(ready.preview,{room:'mushroom1',wall:'local-summer-starry',pieces:[{itemId:'14001',x:470,y:497,rotation:180}]});
  assert.equal((await http(b,read)).total,0);
  for(const op of [{...request,confirm:false},{...request,card:ready.preview},{...request,title:'花草'}, {...request,confirm:1}]){
    assert.equal((await http(a,post,op)).code,'ROOM_FAIR_FIELDS');
  }
  const before=a.profile(),joined=await http(a,post,request);
  assert.equal(joined.status,200,joined.message);assert.equal(joined.mine.server,1);assert.equal(joined.entries[0].mine,true);
  assert.deepEqual(a.profile(),before);
  assert.equal((await http(a,post,request)).code,'ROOM_FAIR_STALE');
  assert.equal((await http(a,post,enter(joined))).code,'ROOM_FAIR_EXISTS');
  x.home(a,'store',{placementId:old.id});
  x.home(a,'unequipTheme',{room:'mushroom1'});
  const others=await http(b,read);
  assert.deepEqual(others.entries[0].card,ready.preview);assert.equal(others.entries[0].mine,false);
  for(const secret of [a.account,a.profile().name,instanceId,old.id,'14369','inventory','placements','author','visitOwner'])
    assert.equal(JSON.stringify(others).includes(secret),false,secret);
  assert.equal((await http(a,read)).preview.pieces.length,0);
});
test('每人每服一颗星 · 改投、收回、跨服隔离，屏蔽后列表和星数同时生效',t=>{
  const x=setup(t),a=x.player('蓝草'),b=x.player('小米'),c=x.player('银河'),d=x.player('松果',2);
  const A=x.submit(a).mine.id,B=x.submit(b).mine.id,D=x.submit(d).mine.id;
  const choose=(p,id,op='vote')=>x.send(p,cmd(x.get(p),op,id));
  for(const [p,id,op] of [[a,A],[a,B,'withdraw'],[d,B],[b,D],[c,B,'unvote'],[a,randomUUID()]]){
    assert.throws(()=>choose(p,id,op),{code:'ROOM_FAIR_GONE'});
  }
  const stale=cmd(x.get(c),'vote',B);assert.equal(choose(c,A).entries[0].chosen,true);
  assert.equal(x.get(a).mine.stars,1);
  assert.throws(()=>x.send(c,stale),{code:'ROOM_FAIR_STALE'});
  assert.throws(()=>choose(c,A),{code:'ROOM_FAIR_CHOSEN'});
  assert.equal(choose(c,B).entries[0].id,B);
  assert.equal(x.get(a).mine.stars,0);assert.equal(x.get(b).mine.stars,1);
  choose(c,B,'unvote');assert.equal(x.get(b).mine.stars,0);
  choose(c,A);choose(b,A);
  assert.equal(x.get(a).mine.stars,2);
  x.store.blockFriend(a.account,c.account);
  assert.equal(x.get(a).mine.stars,1);assert.equal(x.get(c).total,1);
  assert.equal(x.get(b).entries.find(row=>row.id===A).stars,1);
  assert.throws(()=>choose(c,A),{code:'ROOM_FAIR_GONE'});
  x.store.blockFriend(c.account,b.account);
  assert.equal(x.get(c).total,0);
  x.arrive(b,2);assert.equal(x.get(b).total,1);
  assert.equal(x.get(b).mine.server,1);assert.equal(x.get(b).mine.stars,undefined);
  assert.equal(choose(b,D).entries[0].stars,1);assert.equal(x.get(a).mine.stars,1);
  assert.equal(choose(b,B,'withdraw').mine,null);assert.equal(x.get(a).total,1);
  x.arrive(b,1);assert.equal(x.get(b).entries[0].chosen,true);
});
test('锁门自动撤展，开门不重发 · 锁门期间可参观但不能参展，撤展立即收回星和旧授权',t=>{
  const x=setup(t),a=x.player('蘑菇'),b=x.player('海星');
  const lock=locked=>x.home(a,'lockRooms',{locked});
  x.place(a);
  const first=enter(x.get(a));lock(true);
  assert.throws(()=>x.send(a,enter(x.get(a))),{code:'ROOM_FAIR_LOCKED'});
  lock(false);assert.throws(()=>x.send(a,first),{code:'ROOM_FAIR_STALE'});
  const active=x.send(a,enter(x.get(a))),old=active.mine.id;
  x.send(b,cmd(x.get(b),'vote',old));assert.equal(x.get(a).mine.stars,1);
  lock(true);assert.equal(x.get(b).total,0);assert.equal(x.get(a).mine,null);
  assert.equal(x.db.prepare('SELECT count(*) AS n FROM room_fair_votes').get().n,0);
  lock(false);assert.equal(x.get(a).mine,null);
  const again=x.send(a,enter(x.get(a)));
  assert.notEqual(again.mine.id,old);assert.equal(again.mine.stars,0);
  assert.throws(()=>x.send(a,cmd(again,'withdraw',old)),{code:'ROOM_FAIR_GONE'});
  assert.throws(()=>x.send(b,cmd(x.get(b),'vote',old)),{code:'ROOM_FAIR_GONE'});
  const removed=x.send(a,cmd(again,'withdraw',again.mine.id));
  assert.equal(removed.total,0);assert.equal(removed.mine,null);
});
test('本期排行跨页、最近参展与换周 · 北京时间周一清零，旧确认失效',t=>{
  const x=setup(t),users=Array.from({length:5},(_,i)=>x.player('果果'+'甲乙丙丁戊'[i]));
  const ids=users.map(p=>x.submit(p).mine.id),a=users[0],b=users[4];
  assert.deepEqual(x.get(a).entries.map(r=>r.id),ids.slice(0,4));
  const last=x.get(b,888);assert.equal(last.page,2);assert.equal(last.total,5);
  assert.equal(last.mine.rank,5);assert.equal(last.entries[0].id,ids[4]);
  const recent=x.get(a,1,'latest');assert.equal(recent.entries[0].id,ids[4]);assert.equal(recent.mine.rank,1);
  const voted=x.send(a,cmd(x.get(a,2),'vote',ids[4]));
  assert.deepEqual(voted.star,{position:1,rank:1,page:1});assert.equal(voted.page,2);assert.equal(voted.entries[0].id,ids[3]);
  assert.equal(x.get(b).mine.rank,1);
  assert.equal(new Date(voted.endsAt).toISOString(),'2026-12-13T16:00:00.000Z');
  x.tick(voted.endsAt-x.now()-1);assert.equal(x.get(b).mine.stars,1);
  x.tick(1);assert.equal(x.get(a).total,0);assert.equal(x.get(b).mine,null);
  assert.throws(()=>x.send(a,cmd(voted,'vote',ids[1])),{code:'ROOM_FAIR_STALE'});
  x.send(a,enter(x.get(a)));
  assert.equal(x.db.prepare('SELECT count(*) AS n FROM room_fair_entries').get().n,1);
  assert.equal(x.db.prepare('SELECT count(*) AS n FROM room_fair_votes').get().n,0);
});
test('大赛 API · 本人房间、原会话、当前服、动作字段、暂停与翻页边界',async t=>{
  let pause=false;
  const x=setup(t,{isDeploymentDraining:()=>pause}),a=x.player('西瓜'),b=x.player('蓝莓');
  const http=await activityApi(t,x);x.place(a);
  assert.equal((await http(null,read)).status,401);
  for(const q of ['?owner='+a.account,'?page=1&page=2','?page=0','?page=1e2','?order=rank','?order=','?order=stars&order=stars'])
    assert.equal((await http(a,read+q)).status,400,q);
  const op=enter(await http(a,read+'?order=latest&page=3'));
  for(const m of [{page:0},{order:'score'},{ticket:null},{action:'other'},{page:'1'},{ticket:[]},{id:0}]){
    assert.equal((await http(a,post,{...op,...m})).status,400);
  }
  assert.equal((await http(a,post+'?q=1',op)).status,400);
  assert.equal((await http(a,post,op,'https://invalid.example')).status,403);
  pause=true;assert.equal((await http(a,post,op)).status,503);pause=false;
  x.actors.delete(a.account);assert.equal((await http(a,post,op)).code,'ROOM_FAIR_SCENE');
  x.arrive(a,2);assert.equal((await http(a,post,op)).code,'ROOM_FAIR_STALE');
  x.arrive(a,1,'bear1');assert.equal((await http(a,post,op)).code,'ROOM_FAIR_STALE');
  x.arrive(a,1,'garden1',b.account);assert.equal((await http(a,read)).code,'ROOM_FAIR_SCENE');
  x.arrive(a,1,'home');assert.equal((await http(a,read)).code,'ROOM_FAIR_SCENE');
  x.arrive(a);x.actors.get(a.account).owner=b.account;
  assert.equal((await http(a,post,op)).code,'ROOM_FAIR_SCENE');
  assert.equal((await http(b,read)).total,0);
});
