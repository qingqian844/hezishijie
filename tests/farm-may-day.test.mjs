import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';
import {createStore} from '../server/store.mjs';

const at=(day,hour)=>Date.parse(day+'T00:00:00+08:00')+hour*3600000;
function garden(t,day='2013-04-25',enroll=false){
 const g=sceneActivity(t),{actors,tick,now,store,player}=g;
 const move=time=>tick(time-now());
 move(at(day,10));
 const p=player('小麦苗','1'),a=p.account;
 const sport=()=>store.getSports(a,p.context).sports;
 if(enroll)store.sportsAction(a,{action:'join',ticket:sport().ticket,answers:[1,0,2],requestId:randomUUID()},p.context);
 function enter(owner=a){
  p.visit('farm');actors.get(a).owner=owner;
  store.savePosition(a,{scene:'farm',server:1,visitOwner:owner});
 }
 enter();
 const read=()=>store.getFarm(a).farm;
 const act=cmd=>store.farmAction(a,cmd,p.context);
 function sow(plot=0,care=false){
  const cropId='22000002';
  act({action:'buy',cropId});
  const {planting}=act({action:'sow',plot,cropId});
  if(care)for(const action of ['water','sun'])act({action,plot});
  return {action:'harvest',...planting};
 }
 return {...g,a,p,move,enter,read,act,sow,sport};
}

test('五一双倍 · 北京时间四个端点前后 1 毫秒，以手动收获时刻为准',t=>{
 const x=garden(t),{act,read,move,sow,now,db}=x;
 const day='2013-04-25',first=read().mayDay;
 assert.deepEqual(first,{day:at(day,0),active:false,windows:[{start:at(day,13),end:at(day,16)},{start:at(day,18),end:at(day,20)}]});
 let sum=0,amount=0;
 const results=[];
 for(const hour of [13,16,18,20]){
  const pair=[sow(0),sow(1)];
  for(const [i,cmd] of pair.entries()){
   move(at(day,hour)+i-1);
   const on=hour===13||hour===18?i===1:i===0;
   const before=read(),base=before.plots[i].growthRules.xp;
   assert.equal(before.mayDay.active,on);assert.equal(base,3);
   const r=act(cmd),h=r.harvest;
   assert.equal(h.xp,on?6:3);assert.equal(h.quantity,9);
   assert.equal(r.farm.xp,sum+=h.xp);assert.equal(r.farm.produce[cmd.cropId],amount+=9);
   assert.equal(r.summer.amount,2);
   assert.equal(r.sports,undefined);
   if(on)assert.deepEqual(h.mayDay,{source:r.receiptId,plot:i,plantedAt:cmd.plantedAt,at:now(),
    baseXp:3,bonus:3,before:sum-6,after:sum});
   else assert.equal(h.mayDay,undefined);
   results.push([cmd,r]);
  }
 }
 assert.equal(sum,36);assert.equal(amount,72);
 for(const [cmd,r] of results){
  const replay=act(cmd);
  assert.equal(replay.replayed,true);assert.equal(replay.receiptId,r.receiptId);
  assert.deepEqual(replay.harvest,r.harvest);assert.equal(replay.farm.xp,36);
 }
 assert.equal(db.prepare("SELECT count(*) n FROM farm_receipts WHERE action='harvest'").get().n,8);
});

test('五一双倍 · 仅四月二十五日至五月一日，以收获时间决定倍数，跨年可重温',t=>{
 for(const day of ['2013-04-24','2013-04-25','2013-04-30','2013-05-01','2013-05-02','2027-04-27','2028-05-01']){
  using current=garden(t,day);
  const {sow,move,act,read}=current;
  const cmd=sow(0,true),other=sow(1);
  const on=!day.endsWith('04-24')&&!day.endsWith('05-02');
  move(at(day,13)+60000);
  const farm=read(),b=farm.plots[0].growthRules,first=act(cmd);
  assert.equal(farm.mayDay?.active??false,on);assert.equal(!!first.harvest.mayDay,on);
  assert.equal(first.harvest.xp,b.xp*(on?2:1));
  assert.equal(first.harvest.quantity,b.yield+b.careWaterYieldBonus+b.careSunYieldBonus);
  move(at(day,21));
  const second=act(other);
  assert.equal(second.harvest.xp,b.xp);assert.equal(second.harvest.mayDay,undefined);
 }
});

test('五一双倍 · 报名后收一株，快乐之心和头绳按原值，只翻农场经验，重开和跨日可查回原单',t=>{
 const {a,p,move,sow,read,act,sport,store,actors,db,filename,now}=garden(t,'2013-04-25',true);
 assert.equal(sport().happy.current,'harvest');
 const q=sow(),q2=sow(1);
 move(at('2013-04-25',13));
 const r=act(q);assert.equal(r.harvest.xp,6);
 assert.equal(r.sports.amount,90);assert.equal(r.summer.amount,2);
 const second=act(q2);assert.equal(second.farm.xp,12);assert.equal(second.farm.level,2);
 assert.equal(second.sports.total,180);assert.equal(second.summer.stars,1);
 assert.equal(store.getSummerStars(a,p.context).summerStars.ties,4);
 assert.equal(read().produce[q.cropId],18);
 store.close();
 move(at('2013-05-02',13));
 const again=createStore({filename,now,getLiveActor:id=>actors.get(id)});
 try{
  const replay=again.farmAction(a,q,p.context);
  assert.equal(replay.replayed,true);assert.deepEqual(replay.harvest,r.harvest);
  assert.deepEqual(replay.sports,r.sports);assert.deepEqual(replay.summer,r.summer);
  assert.equal(replay.farm.xp,12);assert.equal(replay.farm.mayDay,null);
  assert.equal(again.getSummerStars(a,p.context).summerStars.ties,4);
  assert.equal(db.prepare('PRAGMA integrity_check').get().integrity_check,'ok');
 }finally{again.close();}
});

test('五一双倍 · 仓满、错误字段、访客、离场、重复请求和存档失败不能多发经验',async t=>{
 const x=garden(t),{a,p,actors,store,player,db,sow,move,read,enter,act}=x;
 const cmd=sow(),send=await activityApi(t,x),post=body=>send(p,'farm/action',body);
 assert.throws(()=>act(cmd),{code:'CROP_NOT_READY'});
 move(at('2013-04-25',18));
 const guest=player('月牙','1');
 assert.equal(store.getFarm(a,guest.account).farm.mayDay,undefined);
 enter(guest.account);assert.throws(()=>act(cmd),{code:'SPORTS_FARM_ROOM'});enter();
 const actor=actors.get(a);
 for(const patch of [{scene:'1'},{owner:guest.account},{server:2}]){
  actors.set(a,{...actor,...patch});assert.equal((await post(cmd)).status,409);
 }
 actors.set(a,actor);
 for(const bad of [{xp:600},{mayDay:{active:true}},{bonus:3},{time:0},{owner:guest.account}])
  assert.equal((await post({...cmd,...bad})).status,400);
 const put=n=>db.prepare("UPDATE farms SET data=json_set(data,'$.produce.22000002',?) WHERE account=?").run(n,a);
 put(9999);assert.throws(()=>act(cmd),{code:'PRODUCE_CAPACITY'});put(0);
 const prior=read();
 db.exec("CREATE TRIGGER stop_may BEFORE INSERT ON farm_receipts WHEN NEW.action='harvest' BEGIN SELECT RAISE(ABORT,'waiting'); END;");
 assert.throws(()=>act(cmd),/waiting/);db.exec('DROP TRIGGER stop_may');
 assert.deepEqual(read(),prior);assert.equal(store.getSummerStars(a,p.context).summerStars.ties,0);
 const replies=await Promise.all([post(cmd),post(cmd)]);
 assert.deepEqual(replies.map(r=>r.status),[200,200]);
 assert.equal(replies.filter(r=>r.replayed).length,1);
 assert.deepEqual(replies[0].harvest,replies[1].harvest);
 assert.equal(read().xp,6);assert.equal(read().produce[cmd.cropId],9);
 const newPlant=sow();
 assert.equal(act(cmd).replayed,true);assert.equal(read().plots[0].plantedAt,newPlant.plantedAt);
 assert.equal(store.getSummerStars(a,p.context).summerStars.ties,2);
});
