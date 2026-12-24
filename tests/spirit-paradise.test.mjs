import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createStore} from '../server/store.mjs';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';

const minute=60000,day=86400000;
function house(t){
 let paused=false;
 const g=sceneActivity(t,{isDeploymentDraining:()=>paused}),{store,actors,tick,db}=g;
 const a=g.player('露珠小家','spiritRoom'),other=g.player('白云小家','1'),{context,account}=a;
 function visit(scene='home',server=1,owner=account){
  a.visit(scene,server);actors.get(account).owner=owner;
  store.savePosition(account,{scene,server,visitOwner:owner});
 }
 const pet=b=>store.spiritAction(account,b,context),read=()=>store.getSpirits(account).spirits;
 visit('spiritRoom');store.chooseStarterSpirit(account,'dropBaby');
 const starter=read().owned[0].instanceId;
 const {eggId}=pet({action:'claimSummerEgg',expectedRevision:a.profile().revision,confirmed:true,server:1,requestId:randomUUID()}).claimed;
 pet({action:'startHatch',eggId});tick(5000);
 const {instanceId}=pet({action:'hatch',eggId}).hatched;
 visit();
 const sheet=()=>store.getSpiritParadise(account,context).paradise;
 const stars=()=>store.getSummerStars(account,context).summerStars;
 const send=o=>store.spiritParadiseAction(account,o,context);
 const order=(action='start',mode='ordinary')=>{
  const state=sheet();
  return {action,server:state.server,requestId:randomUUID(),version:state.version,confirmed:true,
   ...action==='start'?{instanceId,mode,expectedRevision:state.revision}:{runId:state.active?.runId}};
 };
 const activate=()=>{
  a.visit('4');const {trial:{day,slot,ticket}}=store.getDreamTrial(account,context);
  const out=store.dreamTrialAction(account,{action:'claim',day,slot,ticket,requestId:randomUUID(),confirmed:true},context);
  visit();return out.receipt.expiresAt;
 };
 const rows=()=>db.prepare('SELECT kind,source,amount FROM summer_marks WHERE account=? ORDER BY rowid').all(account);
 return {...g,account,a,other,visit,pet,read,starter,instanceId,sheet,stars,send,order,activate,rows,pause:v=>paused=v};
}

test('吉祥仙境 · 冰冰小不点满一分钟才能收取，提前一毫秒、刷新、重复确认均不多点星',async t=>{
 const g=house(t),{account,a,order,send,stars,now,tick,sheet,instanceId,rows,read}=g;
 const api=await activityApi(t,g),route='spirits/paradise',post=body=>api(a,route+'/action',body);
 assert.equal((await api(null,route)).status,401);assert.equal((await api(a,route)).status,200);
 const before=a.profile(),start=order();
 const [x,y]=await Promise.all([post(start),post(start)]);
 assert.deepEqual([x.status,y.status],[200,200]);assert.deepEqual(x.receipt,y.receipt);
 assert.deepEqual([x.replayed,y.replayed].sort(),[false,true]);
 const record=x.receipt.run;
 assert.equal(record.rate,30);assert.equal(record.startedAt,now());assert.equal(record.readyAt,now()+minute);
 assert.equal(read().meditating,instanceId);assert.deepEqual(sheet().active,record);assert.equal(sheet().pets[0].busy,true);
 const collect=order('collect');
 assert.throws(()=>send(order()),{code:'PARADISE_ACTIVE'});
 tick(minute-1);assert.throws(()=>send(collect),{code:'PARADISE_EARLY'});
 assert.equal(sheet().last.action,'start');assert.equal(rows().length,0);
 tick(1);assert.equal(stars().bottles,0);assert.equal(stars().stars,0);
 const [first,second]=await Promise.all([post(collect),post(collect)]);
 assert.equal(first.status,200);assert.equal(second.status,200);assert.deepEqual(first.receipt,second.receipt);
 assert.deepEqual([first.replayed,second.replayed].sort(),[false,true]);
 const {summer}=first.receipt;assert.deepEqual(summer,{kind:'bottles',source:'paradise:'+record.runId,stars:1,
  day:Math.floor((now()+28800000)/day),amount:30,lit:true});
 assert.equal(sheet().active,null);assert.equal(read().meditating,undefined);assert.equal(stars().bottles,30);
 assert.equal(a.profile().coins,before.coins);assert.deepEqual(a.profile().inventory.spirits,before.inventory.spirits);
 assert.equal(rows().length,1);assert.equal((await api(a,'summer-stars')).summerStars.bottles,30);
 assert.equal(send(start).paradise.active,null);assert.equal(send(collect).replayed,true);
 assert.equal(rows().length,1);
});

test('吉祥仙境 · 密使体验覆盖整分钟，每次 60 个，跨日保留，和农场共用每日一星',t=>{
 const {send,order,visit,stars,store,account,a,activate,now,tick,sheet}=house(t);
 assert.throws(()=>send(order('start','envoy')),{code:'PARADISE_ENVOY'});
 const until=activate();assert.equal(sheet().until,until);
 send(order('start','envoy'));tick(minute);
 const out=send(order('collect'));assert.equal(out.receipt.summer.amount,60);assert.equal(out.receipt.summer.lit,true);
 visit('farm');
 const farm=body=>store.farmAction(account,body,a.context),cropId='22000001';
 farm({action:'buy',cropId});const planted=farm({action:'sow',cropId,plot:0}).planting;
 tick(181000);assert.equal(farm({action:'harvest',...planted}).summer.lit,false);
 visit();assert.equal(stars().bottles,60);assert.equal(stars().ties,2);assert.equal(stars().stars,1);
 send(order());tick(minute);
 assert.equal(send(order('collect')).receipt.summer.lit,false);assert.equal(stars().bottles,90);
 tick(until-minute-now());send(order('start','envoy'));
 const last=order('collect');tick(minute+1);
 assert.equal(sheet().until,null);assert.equal(send(last).receipt.summer.amount,60);assert.equal(stars().stars,2);
 assert.equal(stars().bottles,150);assert.throws(()=>send(order('start','envoy')),{code:'PARADISE_ENVOY'});
});

test('吉祥仙境 · 离开、换站、取消和旧单不可占用或释放下一次修炼，切号与访客均不代收',t=>{
 const {a,store,visit,other,send,order,read,pet,sheet,instanceId,stars,tick,account,actors,now,filename}=house(t);
 send(order());const cancel=order('cancel'),old=order('collect');
 visit('spiritRoom');
 assert.equal(read().meditating,instanceId);
 for(const body of [{action:'train'},{action:'carry'},{action:'release'},{action:'startFight',mode:'trial'}])
  assert.throws(()=>pet({...body,instanceId}),{code:'SPIRIT_BUSY'});
 assert.equal(store.spiritAvailable(account,instanceId),false);
 assert.throws(()=>send(cancel),{code:'PARADISE_HOME'});
 visit('home',1,other.account);assert.throws(sheet,{code:'PARADISE_HOME'});
 visit();assert.equal(send(cancel).receipt.summer,undefined);assert.equal(stars().bottles,0);
 assert.equal(store.spiritAvailable(account,instanceId),true);
 const n=send(order()).receipt.run;assert.equal(send(cancel).replayed,true);assert.deepEqual(sheet().active,n);
 tick(day);assert.throws(()=>send(old),{code:'PARADISE_RUN'});
 visit('home',20);assert.throws(()=>send(old),{code:'PARADISE_HOME'});
 const fresh=order('collect');const db2=createStore({filename,now,getLiveActor:id=>actors.get(id)});
 try{
  assert.deepEqual(db2.getSpiritParadise(account,a.context).paradise.active,n);
  assert.equal(db2.spiritParadiseAction(account,fresh,a.context).receipt.summer.amount,30);
 }finally{db2.close();}
 assert.equal(send(fresh).replayed,true);assert.equal(stars().bottles,30);assert.equal(sheet().active,null);
 assert.equal(store.getSummerStars(other.account,other.context).summerStars.bottles,0);
});

test('吉祥仙境 · 不能改资格、时长、积分或伪造订单。写失败后整笔保留，维护期间可收尾',t=>{
 const {send,order,stars,account,a,actors,starter,instanceId,db,tick,rows,sheet,pause,activate,now}=house(t);
 const cmd=order(),before=a.profile();
 for(const patch of [{amount:300},{confirmed:1},{version:2},{mode:'crystal'},{mode:['envoy']},{mode:'constructor'},
   {owner:'other'},{readyAt:0},{startedAt:0},{rate:200},{summer:{}},{requestId:'x'}])
  assert.throws(()=>send({...cmd,...patch}),{code:'PARADISE_FIELDS'});
 assert.throws(()=>send({...cmd,instanceId:starter}),{code:'PARADISE_PET'});
 assert.throws(()=>send({...cmd,expectedRevision:0}),{code:'PARADISE_CHANGED'});
 const actor=actors.get(account);
 for(const patch of [{server:2},{scene:'1'},{teamId:7},{sessionId:'other'},{owner:''}]){
  actors.set(account,{...actor,...patch});assert.throws(()=>send(cmd),{code:'PARADISE_HOME'});
 }
 actors.set(account,{...actor,spiritInteraction:true});assert.throws(()=>send(cmd),{code:'PARADISE_BUSY'});
 actors.set(account,actor);
 pause(true);assert.throws(()=>send(cmd),{code:'PARADISE_DRAIN'});pause(false);
 assert.deepEqual(a.profile(),before);assert.equal(stars().bottles,0);
 send(cmd);assert.throws(()=>send({...cmd,instanceId:starter}),{code:'PARADISE_REUSED'});
 tick(minute);pause(true);const claim=order('collect'),ready=sheet(),p=a.profile();
 for(const table of ['summer_marks','spirit_paradise_orders']){
  db.exec("CREATE TRIGGER stop_bottle BEFORE INSERT ON "+table+" BEGIN SELECT RAISE(ABORT,'save failed'); END");
  assert.throws(()=>send(claim),/save failed/);db.exec('DROP TRIGGER stop_bottle');
  assert.deepEqual(sheet(),ready);assert.equal(rows().length,0);assert.deepEqual(a.profile(),p);
 }
 assert.equal(send(claim).receipt.run.instanceId,instanceId);
 assert.equal(stars().bottles,30);pause(false);const end=activate();
 tick(end-59999-now());assert.throws(()=>send(order('start','envoy')),{code:'PARADISE_ENVOY'});
});

test('吉祥仙境 · 精灵教室和寻宝看到同一只精灵在忙，取消修炼才可上课，上课后也不能再派出',t=>{
 const {a,account,store,pet,visit,send,order,sheet,instanceId,now,tick}=house(t);
 visit('spiritRoom');pet({action:'carry',instanceId});visit();
 tick(Date.parse('2026-12-10T04:00:00Z')-now());
 send(order());const cancel=order('cancel');visit('spiritRoom');
 const room=()=>store.getSpiritClassroom(account,a.context).classroom;
 const student=()=>room().students.find(x=>x.instanceId===instanceId);
 const dig=()=>store.getSpiritTreasure(account,a.context).pets.find(x=>x.instanceId===instanceId);
 const enter=()=>store.spiritClassroomAction(account,{action:'enter',requestId:randomUUID(),version:1,confirmed:true,
  instanceId,expectedXp:student().xp,server:1,subject:'primary',opensAt:room().opensAt},a.context);
 assert.equal(student().busy,true);assert.ok(dig().reason);assert.throws(enter,{code:'CLASS_STUDENT'});
 visit();send(cancel);visit('spiritRoom');assert.equal(student().busy,false);assert.ok(!dig().reason);
 enter();visit();assert.equal(sheet().pets[0].busy,true);assert.throws(()=>send(order()),{code:'PARADISE_PET'});
});
