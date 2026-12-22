import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {activityApi,sceneActivity} from './helpers/scene-activity.mjs';
import client from './helpers/garage-client-harness.cjs';

function drivers(t){
 const active=new Map(),g=sceneActivity(t,{getPresence:id=>active.get(id)}),{store,actors,tick}=g;
 const go=(p,server=1,host=p)=>{
  p.visit('garage',server);
  store.savePosition(p.account,{scene:'garage',server,visitOwner:host.account});
  const live={...actors.get(p.account),online:true,authenticated:true,owner:host.account};
  actors.set(p.account,live);active.set(p.account,live);
 };
 function add(name){
  const p=g.player(name,'garage');go(p);
  const act=body=>store.garageAction(p.account,body,p.context);
  const car=act({action:'claimStarter'}).garage.cars[0].instanceId;
  const read=()=>store.getGarageRanks(p.account,p.context);
  const toggle=(visible,book=read())=>({action:'rankVisibility',visible,version:book.version,rankServer:book.server});
  return Object.assign(p,{act,car,read,toggle});
 }
 function race(a,b,server=1,contest=true){
  go(a,server,b);go(b,server);
  const play=(p,body)=>store.garagePkAction(p.account,{...body,requestId:randomUUID(),
   expectedVersion:store.getGaragePk(p.account).garagePk.version,...(contest&&{contest:true})});
  const {pk}=play(a,{action:'invite',garageOwner:b.account,ownCarInstanceId:a.car,opponentCarInstanceId:b.car});
  const start=play(b,{action:'accept',pkId:pk.pkId}).pk;
  tick(start.readyAt-g.now());store.sweepGaragePk();go(a,server);
 }
 function friends(a,b){
  const request=store.requestFriend(a.account,b.account).request;
  store.respondFriend(b.account,request.id,'accept');
 }
 const a=add('追光少年'),b=add('朝霞车手');friends(a,b);
 return {...g,a,b,add,go,race,friends};
}

test('小车神 · 只统计声望赛真实完赛，默认不公开，取消列表不清个人成绩，站台独立',async t=>{
 const g=drivers(t),{a,b,go,store,race,db}=g,req=await activityApi(t,g);
 const book=p=>req(p,'garage/ranks'),write=data=>req(a,'garage/action',data);
 assert.equal((await book(null)).status,401);
 assert.equal((await req(b,'garage/ranks?server=1')).code,'UNKNOWN_FIELD');
 assert.equal((await write(a.toggle(true))).code,'GARAGE_RANK_SCORE');
 race(a,b,1,false);assert.equal(a.read().personal.points,0);
 const before=store.getGarage(a.account).garage.energy;
 race(a,b);assert.equal(store.getGarage(a.account).garage.energy,before+15);
 assert.deepEqual((await book(a)).personal,{points:2,wins:0,draws:1,losses:0,rank:null});
 assert.equal((await book(b)).rows.length,0);
 assert.equal(db.prepare('SELECT count(*) AS n FROM garage_rank_visibility').get().n,0);
 const original=a.toggle(true);
 for(const patch of [{points:999},{version:-1},{visible:1},{rankServer:'1'},{account:b.account}])
  assert.equal((await write({...original,...patch})).status,400);
 go(a,1,b);assert.equal((await book(a)).code,'GARAGE_RANK_ROOM');
 assert.equal((await write(original)).code,'GARAGE_RANK_ROOM');
 go(a);const live=g.actors.get(a.account);live.server=2;
 assert.equal((await book(a)).code,'GARAGE_RANK_ROOM');go(a);
 const replies=await Promise.all([write(original),write(original)]);
 assert.equal(replies.filter(r=>r.replayed).length,1);
 for(const r of replies)assert.equal(r.ranks.personal.rank,1);
 assert.deepEqual((await book(b)).rows,[{rank:1,name:a.profile().name,points:2,wins:0,mine:false}]);
 const withdraw=a.toggle(false);
 go(a,2);assert.equal(a.read().personal.points,0);
 assert.equal((await write(withdraw)).code,'GARAGE_RANK_SERVER');
 race(a,b,2);assert.equal(b.read().rows.length,0);
 go(a);go(b);const off=await write(withdraw);assert.equal(off.ranks.visible,false);
 assert.equal((await write(original)).code,'GARAGE_RANK_CHANGED');
 assert.deepEqual((await book(b)).rows,[]);assert.equal(a.read().personal.points,2);
 assert.equal(store.getGarage(a.account).garage.racingReputation,4);
 assert.equal(store.getGarage(a.account).garage.energy,before+30);
});

test('小车神 · 十人之外仍有本人名次，屏蔽隐藏姓名和成绩，撤榜后重排',t=>{
 const {a,b,store,race,add,friends}=drivers(t);
 const people=[b];
 for(const c of '甲乙丙丁戊己庚辛壬癸'){
  const p=add('赛车手'+c);people.push(p);friends(p,a);
 }
 for(const p of people){race(p,a);p.act(p.toggle(true));}
 a.act(a.toggle(true));
 const last=people.at(-1);assert.equal(a.read().personal.points,22);
 assert.equal(last.read().personal.rank,12);
 assert.equal(last.read().rows.length,10);assert.equal(last.read().rows[0].points,22);
 store.blockFriend(last.account,a.account);
 assert.deepEqual(last.read().rows[0],{rank:1,hidden:true});
 assert.equal(last.read().rows[1].name,b.profile().name);
 a.act(a.toggle(false));assert.equal(last.read().personal.rank,11);
 b.act(b.toggle(false));assert.equal(last.read().personal.rank,10);
 assert.equal(last.read().rows.at(-1).mine,true);
});

test('小车神 · 取消、重试和迟到的榜单回包不会代为公开或打开旧面板',async t=>{
 const g=drivers(t),{a,b,store,race}=g;race(a,b);
 let corrupt=false;
 const ui=client.createGarageHarness({profile:a.profile(),now:g.now,advance:g.tick,
  request:(path,options)=>{
   if(options.method)return a.act(options.body);
   if(path==='/api/garage/ranks')return corrupt?{...a.read(),viewer:b.account}:a.read();
   return store.getGarage(a.account);
  }});
 ui.context.BoxScenes={current:'garage'};
 ui.api.open();await client.settle();ui.api.close();
 const open=()=>ui.get('.garage-floor-ranks').click();
 open();await client.settle();assert.match(ui.get('.garage-rank-score').textContent,/未公开上榜/);
 ui.button('申请上榜').click();const old=ui.button('确认公开');ui.button('取消').click();old.click();
 assert.equal(ui.requests.filter(r=>r.options.method).length,0);
 ui.button('申请上榜').click();ui.button('确认公开').click();await client.settle();
 assert.equal(a.read().visible,true);assert.match(ui.get('.garage-rank-score').textContent,/第 1 名/);
 corrupt=true;ui.button('刷新榜单').click();await client.settle();assert.ok(ui.button('重试'));
 corrupt=false;ui.button('重试').click();await client.settle();assert.ok(ui.button('退出排行榜'));
 ui.button('退出排行榜').click();ui.button('确认退出').click();await client.settle();
 assert.equal(a.read().visible,false);ui.button('返回车库').click();
 ui.defer('all');open();const late=ui.requests.at(-1);ui.button('取消').click();
 late.resolve();await client.settle();assert.equal(ui.api.visible,false);assert.equal(ui.get('.garage-rank-board'),null);
});
