import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createStore} from '../server/store.mjs';
import {activityApi} from './helpers/scene-activity.mjs';
import {growthLeague,day} from './helpers/spirit-growth-season.mjs';

const july=Date.parse('2013-07-07T10:00:00+08:00');
function event(t,station=1,time=july){
 const x=growthLeague(t);x.at(time);
 const {store,play,tick}=x,p=play('柳叶儿',station);
 const {account,context}=p;
 const sheet=()=>store.getSpiritParadise(account,context).paradise;
 const stars=()=>store.getSummerStars(account,context).summerStars;
 const gold=()=>store.getSummerTreasure(account,context).summerTreasure;
 const use=(action,extra={})=>store.spiritParadiseAction(account,{action,confirmed:true,requestId:randomUUID(),
  server:station,version:1,...extra},context);
 function practice(){
  p.visit();
  const {eggId}=p.pet({action:'claimSummerEgg',expectedRevision:p.profile().revision,server:station,confirmed:true,requestId:randomUUID()}).claimed;
  p.pet({action:'startHatch',eggId});tick(5000);
  const {instanceId}=p.pet({action:'hatch',eggId}).hatched;p.visit('home');
  const r=use('start',{instanceId,mode:'ordinary',expectedRevision:p.profile().revision});
  tick(60000);return use('collect',{runId:r.receipt.run.runId}).receipt;
 }
 return {...x,p,sheet,stars,gold,practice,use};
}

test('精灵战斗奶瓶 · 试炼场、仙境、奶瓶榜和金钥匙同一笔成绩，活动星一天一颗，次日领取独立',async t=>{
 const g=event(t,20),{p,sheet,stars,practice,gold,use,tick,db,store}=g;
 const api=await activityApi(t,g),post=b=>api(p,'spirits/action',b);
 p.join();
 for(const fields of [{bottles:10},{bottleStart:{}},{opponent:50},{summer:{}},{lit:true}])
  assert.equal((await post({...p.open(),...fields})).status,400);
 let f=p.start(),last;
 while(f.status==='active'){
  last=p.move(f);const r=await post(last);assert.equal(r.status,200);
  f=r.spirits.fight;
 }
 assert.equal(f.status,'won');assert.equal(f.bottles.amount,2);assert.equal(f.bottles.lit,true);
 assert.equal(f.bottles.source,'spirit:'+f.fightId);assert.equal(f.bottles.battle,'course');
 assert.equal(f.reward.sports.amount,20);assert.equal(f.reward.compass.itemId,'16011');
 assert.ok((await post(last)).status>=400);assert.equal(stars().stars,1);assert.equal(stars().bottles,2);
 const r=practice();assert.equal(r.summer.amount,30);assert.equal(r.summer.lit,false);
 assert.equal(stars().bottles,32);assert.equal(stars().stars,1);
 const v=sheet();assert.equal(v.battles.last.fightId,f.fightId);
 assert.deepEqual(v.battles.tally,{course:{wins:1,amount:2}});
 assert.deepEqual(v.board.today.mine,{place:1,amount:32});assert.deepEqual(gold().scores.bottles.today,v.board.today);
 const copy=createStore({filename:g.filename,now:g.now,getLiveActor:a=>g.actors.get(a)});
 try{assert.deepEqual(copy.getSpiritParadise(p.account,p.context).paradise,v);}finally{copy.close();}
 tick(day);
 const end=sheet();
 assert.equal(end.board.ready,true);assert.equal(end.battles.last,null);assert.deepEqual(end.battles.tally,{});
 assert.deepEqual(end.board.yesterday.mine,v.board.today.mine);assert.equal(gold().scores.bottles.ready,true);
 const order={action:'claimKey',kind:'bottles',day:v.board.today.day,scene:'home',server:20,confirmed:true,requestId:randomUUID()};
 const key=()=>store.summerTreasureAction(p.account,order,p.context);
 assert.equal(key().summerTreasure.balance,1);assert.equal(key().replayed,true);assert.equal(sheet().board.ready,true);
 assert.equal(use('prize',{day:v.board.today.day,expectedRevision:p.profile().revision}).receipt.id,'fireflyTorch');
 assert.equal(gold().scores.bottles.ready,false);assert.equal(stars().stars,1);
 assert.equal(db.prepare('SELECT count(*) n FROM spirit_bottle_fights').get().n,1);
 assert.equal(db.prepare('PRAGMA integrity_check').get().integrity_check,'ok');
});

test('精灵战斗奶瓶 · 未上线时开打的旧场、普通练习、教学、主动退场和失败不补记，跨日按胜利时刻',t=>{
 const open=Date.parse('2013-07-04T00:00:00+08:00');
 const g=event(t,1,open-1),{p,at,play}=g;
 const f=p.start();at(open);
 assert.equal(p.finish(f).bottles,undefined);
 for(const type of ['tutorial','trial','retreat','old','failed']){
  const a=play('小松树');
  if(type==='trial'||type==='tutorial'){
   const z=a.finish(a.start({action:'startFight',mode:type,instanceId:a.instanceId}));assert.equal(z.bottles,undefined);
  }else{
   const q=a.start();
   if(type==='retreat')a.pet({action:'abandonFight',fightId:q.fightId});
   if(type==='old'){
    g.db.prepare("UPDATE spirit_state SET data=json_remove(data,'$.fight.bottleStart') WHERE account=?").run(a.account);
    assert.equal(a.finish(q).bottles,undefined);
   }
   if(type==='failed'){
    g.db.prepare("UPDATE spirit_state SET data=json_set(data,'$.fight.player.hp',1) WHERE account=?").run(a.account);
    const failed=a.pet({...a.move(q),move:'attack'}).spirits.fight;assert.equal(failed.status,'lost');
   }
  }
  assert.equal(g.store.getSummerStars(a.account,a.context).summerStars.bottles,0);
 }
 at(open+day-1);const q=play('青菜'),started=q.start();at(open+day);
 const r=q.finish(started);q.visit('home');
 const {board,battles}=g.store.getSpiritParadise(q.account,q.context).paradise;
 assert.equal(battles.day,r.bottles.day);assert.equal(board.yesterday.mine,null);
 assert.deepEqual(board.today.mine,{place:1,amount:2});
});

test('精灵战斗奶瓶 · 记录失败撤销回合、星星和奥运积分，再次胜利只发一笔',t=>{
 for(const table of ['summer_marks','spirit_bottle_fights']){
  const {p,stars,db}=event(t);p.join();
  let f=p.start();
  while(f.enemy.hp>25)f=p.pet(p.move(f)).spirits.fight;
  const cmd=p.move(f),before=p.read(),base=p.profile(),old=p.sports().wings;
  db.exec('CREATE TRIGGER no_mark BEFORE INSERT ON '+table+" BEGIN SELECT RAISE(ABORT,'ledger stopped'); END");
  assert.throws(()=>p.pet(cmd),/ledger stopped/);
  assert.deepEqual(p.read(),before);assert.deepEqual(p.sports().wings,old);assert.deepEqual(p.profile(),base);
  assert.equal(stars().bottles,0);assert.equal(stars().stars,0);
  db.exec('DROP TRIGGER no_mark');
  assert.equal(p.pet(cmd).spirits.fight.bottles.amount,2);
  assert.equal(stars().bottles,2);assert.equal(stars().stars,1);
 }
});

test('精灵战斗奶瓶 · 米诺、试炼场与镜像胜利各自入榜，五月成长季同时记星',t=>{
 for(const kind of ['mino','course','mirror']){
  const x=event(t,1,Date.parse('2027-05-16T12:00:00+08:00'));
  const {p,sheet,stars}=x;
  let cmd=p.open();
  if(kind==='mirror'){
   p.visit('mirrorWetland',1,'');cmd={action:'startFight',instanceId:p.instanceId,mode:kind,point:'100001'};
  }else if(kind==='mino'){
   p.visit('trialCave');const {day,used,id}=p.read().mino;
   p.pet({action:'startMino',day,used,previous:id,server:1,confirmed:true});
   p.visit('trialWood');
   cmd={action:'startFight',instanceId:p.instanceId,mode:'trial',mino:p.read().mino.gates.find(g=>g.scene==='trialWood').next.ticket};
  }
  const f=p.finish(p.start(cmd));
  assert.equal(f.bottles.battle,kind);assert.equal(f.bottles.amount,2);assert.equal(f.reward.growth.stars,1);
  if(kind==='mino'){assert.deepEqual(f.trialCompletion.reward,f.reward);assert.equal(f.shrine.mino.index,0);}
  p.visit();assert.equal(p.board().mine.stars,1);
  p.visit('home');assert.deepEqual(sheet().battles.tally,{[kind]:{wins:1,amount:2}});
  assert.equal(stars().stars,1);assert.equal(sheet().board.today.mine.amount,2);
 }
});
