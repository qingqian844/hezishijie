import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createStore} from '../server/store.mjs';
import {SPIRIT_RULES,CLASSICS} from '../server/spirit-catalog.mjs';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';

const id='fireflyTorch',day=86400000,minute=60000;
function league(t){
 let paused=false;
 const g=sceneActivity(t,{isDeploymentDraining:()=>paused}),{store,actors,tick,now}=g;
 function play(name,server=1){
  const a=g.player(name,'spiritRoom'),{account,context}=a;
  const visit=(scene='home',station=server,owner=account)=>{
   a.visit(scene,station);actors.get(account).owner=owner;
   store.savePosition(account,{scene,server:station,visitOwner:owner});
  };
  const pet=body=>store.spiritAction(account,body,context);
  const spirits=()=>store.getSpirits(account).spirits;
  const status=()=>store.getSpiritParadise(account,context).paradise;
  const board=()=>status().board;
  const send=body=>store.spiritParadiseAction(account,body,context);
  const order=(action,extra)=>({action,...extra,server:a.profile().server,version:1,confirmed:true,requestId:randomUUID()});
  visit('spiritRoom');store.chooseStarterSpirit(account,'seedBaby');
  const {eggId}=pet({action:'claimSummerEgg',confirmed:true,expectedRevision:a.profile().revision,server,requestId:randomUUID()}).claimed;
  function hatch(eggId){
   pet({action:'startHatch',eggId});tick(SPIRIT_RULES.hatchMs);
   return pet({action:'hatch',eggId}).hatched.instanceId;
  }
  const frost=hatch(eggId);visit();
  const begin=(instanceId=frost)=>send(order('start',{instanceId,mode:'ordinary',expectedRevision:status().revision}));
  const collect=()=>send(order('collect',{runId:status().active.runId}));
  const train=instanceId=>{begin(instanceId);tick(minute);return collect();};
  const ticket=()=>order('prize',{day:board().yesterday.day,expectedRevision:a.profile().revision});
  return {a,account,visit,pet,spirits,status,board,send,begin,collect,train,ticket,hatch};
 }
 return {...g,play,pause:value=>paused=value,midnight:()=>tick(day-(now()+28800000)%day)};
}

test('精灵达人榜 · 十二名角色跨站实收，按实收量、达到时间和盒号取十名，双方屏蔽不挤走得奖人',t=>{
 const {play,tick,midnight,store}=league(t);
 const group=Array.from({length:12},(_,i)=>play('萤光'+String.fromCharCode(65+i),i%2?20:1));
 for(const p of group)p.begin();
 tick(minute);
 // Reverse arrival order, except for a simultaneous pair.
 for(const i of [10,9,8,7,6,5,4,3,2,1,0,11]){
  group[i].collect();if(i!==10)tick();
 }
 const first=group[11],ten=group[2],eleven=group[1];
 first.train();
 const top=ten.board().today;
 assert.equal(top.rows.length,10);assert.equal(top.rows[0].amount,60);
 assert.deepEqual(top.rows.map(x=>x.name),[11,9,10,8,7,6,5,4,3,2].map(i=>group[i].a.profile().name));
 assert.deepEqual(top.mine,{amount:30,place:10});assert.deepEqual(eleven.board().today.mine,{amount:30,place:11});
 assert.equal(ten.board().ready,false);
 assert.throws(()=>ten.send(ten.ticket()),{code:'PARADISE_PLACE'});
 store.blockFriend(eleven.account,first.account);store.blockFriend(group[9].account,eleven.account);
 midnight();
 const x=eleven.board();assert.deepEqual(x.today.rows,[]);
 const treasure=p=>store.getSummerTreasure(p.account,p.a.context).summerTreasure.scores.bottles;
 assert.deepEqual(treasure(eleven).yesterday,x.yesterday);assert.equal(treasure(eleven).ready,false);
 assert.deepEqual(treasure(ten).yesterday,ten.board().yesterday);assert.equal(treasure(ten).ready,true);
 assert.equal(x.yesterday.rows[0].name,null);assert.equal(x.yesterday.rows[1].name,null);
 assert.equal(x.yesterday.mine.place,11);assert.equal(x.ready,false);
 assert.equal(ten.board().yesterday.rows[0].name,first.a.profile().name);
 assert.ok(!JSON.stringify(x).includes(first.account));assert.ok(!JSON.stringify(x).includes(first.a.profile().name));
 for(const row of x.yesterday.rows)assert.deepEqual(Object.keys(row).sort(),['amount','mine','name','place']);
 assert.throws(()=>eleven.send(eleven.ticket()),{code:'PARADISE_PLACE'});
 assert.equal(ten.board().ready,true);
 const prize=ten.send(ten.ticket());
 assert.equal(prize.receipt.place,10);assert.equal(prize.receipt.id,id);
 assert.equal(ten.board().ready,false);assert.equal(first.board().last,null);
 assert.equal(eleven.spirits().eggs.length,0);
});

test('精灵达人榜 · 午夜才可领奖，双击只发一枚，原单跨站返回和重开可核对，另一天仍要上榜',async t=>{
 const g=league(t),{play,tick,now,store,actors,filename}=g;
 const p=play('雷光星球'),{a,account,ticket,send,spirits,board}=p;
 const api=await activityApi(t,g),route='spirits/paradise/action',post=cmd=>api(a,route,cmd);
 const lastRun=p.train().receipt;
 tick(day-(now()+28800000)%day-1);
 const day0=board().today.day;
 assert.equal(board().ready,false);
 assert.throws(()=>send({...ticket(),day:day0}),{code:'PARADISE_DAY'});
 tick(1);assert.equal(board().ready,true);
 p.begin();const active=p.status().active;
 const cmd=ticket(),prior=a.profile();
 const [x,y]=await Promise.all([post(cmd),post(cmd)]);
 assert.deepEqual([x.status,y.status],[200,200]);assert.deepEqual([x.replayed,y.replayed].sort(),[false,true]);
 assert.deepEqual(x.receipt,y.receipt);
 const {receipt:r}=x;
 assert.deepEqual({day:r.day,id:r.id,place:r.place,amount:r.amount},{day:day0,id,place:1,amount:lastRun.summer.amount});
 assert.deepEqual(p.status().active,active);assert.deepEqual(p.status().last.run,active);
 assert.equal(spirits().eggs.length,1);const egg=spirits().eggs[0];
 assert.equal(egg.id,id);assert.equal(egg.manual,true);assert.equal(egg.startedAt,null);assert.equal(egg.eggId,r.eggId);
 assert.equal(board().eggId,egg.eggId);assert.deepEqual(board().last,r);
 assert.deepEqual(a.profile().inventory,prior.inventory);assert.equal(a.profile().coins,prior.coins);
 assert.equal(store.getSummerStars(account,a.context).summerStars.stars,1);
 assert.throws(()=>send(ticket()),{code:'PARADISE_CLAIMED'});
 assert.throws(()=>send({...cmd,day:day0-1}),{code:'PARADISE_REUSED'});
 p.visit('home',20);assert.throws(()=>send(cmd),{code:'PARADISE_HOME'});
 assert.throws(()=>send(ticket()),{code:'PARADISE_CLAIMED'});p.visit();
 const reopened=createStore({filename,now,getLiveActor:id=>actors.get(id)});
 try{
  const receipt=reopened.spiritParadiseAction(account,cmd,a.context);
  assert.equal(receipt.replayed,true);assert.deepEqual(receipt.receipt,r);
  assert.equal(reopened.getSpirits(account).spirits.eggs.length,1);
 }finally{reopened.close();}
 tick(minute);p.collect();g.midnight();assert.equal(board().ready,true);
 const next=send(ticket()).receipt;assert.notEqual(next.eggId,r.eggId);assert.equal(board().eggId,next.eggId);
 assert.deepEqual(send(cmd).receipt,r);assert.equal(spirits().eggs.length,2);
 g.midnight();assert.equal(board().ready,false);assert.throws(()=>send(ticket()),{code:'PARADISE_PLACE'});
});

test('精灵达人榜 · 领蛋后手动孵化，萤火虫手电可独立修炼、出战，免费蛋与日常首领范围不变',t=>{
 const {play,midnight}=league(t),p=play('小小电光',20);
 p.train();midnight();const cmd=p.ticket(),{eggId}=p.send(cmd).receipt;
 p.visit('spiritRoom');assert.throws(()=>p.pet({action:'buyEgg',id,incubation:'manual'}),{code:'INVALID_SPIRIT'});
 assert.deepEqual(CLASSICS.map(v=>v.id),['teddyBear','luckyCat','iceCone']);
 assert.equal(p.spirits().summerEgg.claimed.id,'frostDrop');
 const instanceId=p.hatch(eggId);
 const pet=()=>p.spirits().owned.find(r=>r.instanceId===instanceId);
 assert.equal(pet().id,id);assert.equal(pet().name,'萤火虫手电');assert.equal(pet().element,'thunder');
 assert.equal(pet().location,'storage');
 p.visit();assert.equal(p.board().eggId,null);assert.deepEqual(p.status().pets.map(x=>x.id),['frostDrop',id]);
 const r=p.train(instanceId).receipt;
 assert.equal(r.run.id,id);assert.equal(r.summer.amount,30);assert.equal(p.board().today.mine.amount,30);
 assert.equal(p.send(cmd).replayed,true);assert.equal(p.spirits().eggs.length,0);
 p.visit('spiritRoom');p.pet({action:'carry',instanceId});
 const fight=p.pet({action:'startFight',instanceId,mode:'trial'}).fight;
 assert.equal(fight.player.id,id);assert.equal(fight.player.name,'萤火虫手电');
});

test('精灵达人榜 · 未授权、跨号、过期、改数、满仓及晚写失败均不得发蛋，清出位置再领',t=>{
 const {play,midnight,db,pause}=league(t),p=play('风中追光'),other=play('追风小星');
 p.train();midnight();
 const cmd=p.ticket();
 for(const field of [{day:'1'},{expectedRevision:-1},{eggId:randomUUID()},{place:1},{amount:100},{id},{confirmed:false}]){
  assert.throws(()=>p.send({...cmd,...field}),{code:'PARADISE_FIELDS'});
 }
 assert.throws(()=>p.send({...cmd,expectedRevision:0}),{code:'PARADISE_CHANGED'});
 assert.throws(()=>other.send(cmd),{code:'PARADISE_PLACE'});
 p.visit('home',1,other.account);assert.throws(()=>p.send(cmd),{code:'PARADISE_HOME'});p.visit();
 pause(true);assert.throws(()=>p.send(p.ticket()),{code:'PARADISE_DRAIN'});pause(false);
 const set=db.prepare("UPDATE spirit_state SET data=json_set(data,'$.eggs',json(?)) WHERE account=?");
 const eggs=Array.from({length:SPIRIT_RULES.maxOwned-2},()=>({eggId:randomUUID(),id:'dropBaby',manual:true,starter:false,startedAt:null,readyAt:null}));
 set.run(JSON.stringify(eggs),p.account);assert.equal(p.board().ready,false);
 assert.throws(()=>p.send(p.ticket()),{code:'PARADISE_SPACE'});assert.equal(p.board().last,null);
 set.run(JSON.stringify(eggs.slice(1)),p.account);const last=p.ticket(),old=p.a.profile();
 db.exec("CREATE TRIGGER stop_rank BEFORE INSERT ON spirit_paradise_orders BEGIN SELECT RAISE(ABORT,'save failed'); END");
 assert.throws(()=>p.send(last),/save failed/);db.exec('DROP TRIGGER stop_rank');
 assert.equal(p.board().ready,true);assert.equal(p.spirits().eggs.length,eggs.length-1);assert.deepEqual(p.a.profile(),old);
 assert.equal(p.send(last).receipt.id,id);assert.equal(p.spirits().eggs.length,eggs.length);
 midnight();assert.throws(()=>p.send({...last,requestId:randomUUID()}),{code:'PARADISE_DAY'});
});
