import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {sceneActivity} from './helpers/scene-activity.mjs';

const opening=Date.parse('2012-08-10T05:00:00Z'),day=86400000;
function fixture(t,offset=0){
 const x=sceneActivity(t),{store,db}=x;
 x.tick(opening+offset-x.now());
 const p=x.player('墨竹','midao'),a=p.account;
 const read=()=>store.getKunta(a),k=()=>read().kunta,camp=()=>read().camp,b=()=>camp().battle;
 const send=(body,c=p.context)=>store.kuntaAction(a,body,c);
 const cmd=(action,data={})=>({action,requestId:randomUUID(),expectedRevision:k().revision,server:1,...data});
 store.yinweiMissionAction(a,{action:'guard',missionId:1});
 send({action:'enroll',requestId:randomUUID(),expectedRevision:0});p.visit('9');
 const start=(drill='stamina',mode='challenge')=>cmd('startCamp',{day:camp().day,drill,mode,confirmed:true});
 const step=(move='attack')=>cmd('campTurn',{campId:b().id,turn:b().turn,move});
 const leave=()=>cmd('leaveCamp',{campId:b().id,turn:b().turn,confirmed:true});
 const auto=()=>step((b().turn+1)%b().target.period?'attack':'defend');
 function finish(){
  let last,r;
  while(b().status==='active'){
   x.tick(401);last=auto();r=send(last);
   assert.equal(r.camp.battle.turn,last.turn+1);
  }
  return {last,r};
 }
 return {...x,p,a,k,read,camp,b,cmd,step,start,send,leave,finish,auto};
}
test('训练营 · 北京时间边界，时段外免费练习，开局决定资格，跨 16 点照常结算但不倒算',t=>{
 const {camp,send,tick,now,start,finish}=fixture(t,-1);
 assert.equal(camp().start,opening);assert.equal(camp().end,opening+10800000);
 assert.equal(camp().open,false);assert.throws(()=>send(start()),{code:'CAMP_SCHEDULE'});
 send(start('stamina','practice'));tick(1);assert.equal(camp().open,true);
 const r=finish().r;assert.equal(r.campReceipt.outcome,'won');
 assert.equal(r.campReceipt.mask,undefined);assert.equal(camp().earned,null);
 tick(opening+10800000-1-now());
 assert.throws(()=>send(start('agility','practice')),{code:'CAMP_SCHEDULE'});
 send(start('agility'));tick(1);assert.equal(camp().open,false);
 const receipt=finish().r.campReceipt;
 assert.equal(receipt.mask.itemId,'mask:camp-agility');assert.deepEqual(camp().earned,receipt.mask);
 assert.equal(camp().open,false);assert.throws(()=>send(start()),{code:'CAMP_SCHEDULE'});
 const old=start('stamina','practice');tick(opening+day-now());
 assert.equal(camp().earned,null);assert.throws(()=>send(old),{code:'CAMP_SCHEDULE'});
 assert.throws(()=>send(start('agility')),{code:'CAMP_SCHEDULE'});
});
test('训练营 · 三个陪练与三天三件，主动戴上后公开只看见属性，原单重试不再发奖',t=>{
 const {a,k,p,store,camp,send,tick,start,finish,cmd,db}=fixture(t);
 const first=k(),profile=p.profile(),gear=[];
 for(const [key,bonus] of [['stamina',6],['strength',1],['agility',2]]){
  const startBody=start(key),one=send(startBody);
  assert.equal(one.kunta.busy,true);assert.equal(send(startBody).camp.battle.id,one.camp.battle.id);
  const {last,r}=finish(),receipt=r.campReceipt;
  assert.equal(receipt.outcome,'won');assert.equal(receipt.mode,'challenge');
  assert.equal(receipt.mask.itemId,'mask:camp-'+key);
  const row=k().bag.find(item=>item.itemId===receipt.mask.itemId);
  assert.equal(row.instanceId,receipt.mask.instanceId);assert.equal(row.equippedSlot,null);
  assert.equal(row.bonuses[key],bonus);
  assert.equal(db.prepare('SELECT acquired_receipt_id AS id FROM kunta_items WHERE instance_id=?').get(row.instanceId).id,receipt.id);
  assert.deepEqual(camp().earned,receipt.mask);assert.equal(send(last).replayed,true);
  assert.deepEqual(send(last).campReceipt,receipt);
  assert.throws(()=>send(start(key)),{code:'CAMP_SCHEDULE'});
  assert.throws(()=>send(start(key==='agility'?'strength':'agility')),{code:'CAMP_SCHEDULE'});
  const wearing=store.kuntaAction(a,{action:'equip',slot:'mask',instanceId:row.instanceId,requestId:randomUUID(),expectedRevision:k().revision}).kunta;
  assert.equal(wearing[key],first[key]+bonus);
  const card=store.getPublicKunta(a);
  assert.equal(card.loadout.mask.itemId,row.itemId);assert.equal(card.loadout.mask.instanceId,undefined);
  assert.equal(card.camp,undefined);assert.equal(card.bag,undefined);
  gear.push(row.itemId);
  send(start(key,'practice'));
  const practice=finish().r.campReceipt;
  assert.equal(practice.mask,undefined);assert.deepEqual(send(last).campReceipt,receipt);
  assert.equal(camp().battle.receipt.id,practice.id);
  assert.equal(k().bag.length,first.bag.length+gear.length);
  tick(day);
 }
 assert.equal(k().totalXp,first.totalXp);assert.equal(k().dojo.energy,first.dojo.energy);
 assert.equal(k().secretOrders,first.secretOrders);assert.equal(p.profile().coins,profile.coins);
 assert.equal(k().tower,first.tower);assert.equal(k().qualifiedWins,first.qualifiedWins);
 assert.equal(db.prepare("SELECT COUNT(*) AS n FROM kunta_events WHERE account=? AND source_kind='campMask'").get(a).n,3);
 assert.equal(cmd('startCamp').expectedRevision,k().revision);
});
test('训练营 · 不采信自报结果、道具、站台、时钟或重放的旧指令，战斗互斥且离场结清',t=>{
 const {a,p,k,camp,send,tick,actors,start,step,leave,cmd}=fixture(t);
 const ready=start();
 for(const extra of [{mask:'mask:tower-fox'},{power:99},{xp:1},{now:opening},{scene:'9'},{drill:'tower'},{mode:'summer'},{confirmed:false},{server:null}]){
  assert.throws(()=>send({...ready,...extra}),e=>e.status===400);
 }
 assert.throws(()=>send(ready,null),{code:'CAMP_ROOM'});
 assert.throws(()=>send(ready,{sessionId:'elsewhere'}),{code:'CAMP_ROOM'});
 assert.throws(()=>send({...ready,server:2}),{code:'CAMP_ROOM'});
 const actor=actors.get(a);
 for(const patch of [{scene:'home'},{server:2},{owner:'other'},{teamId:9}]){
  actors.set(a,{...actor,...patch});assert.throws(()=>send(ready),{code:'CAMP_ROOM'});
 }
 actors.set(a,actor);send(ready);
 assert.throws(()=>send({...ready,drill:'strength'}),{code:'KUNTA_REQUEST_CONFLICT'});
 assert.throws(()=>send(start()),{code:'KUNTA_BUSY'});
 const {server,...hunt}=cmd('startHunt');assert.throws(()=>send(hunt),{code:'KUNTA_BUSY'});
 assert.throws(()=>send({...step(),turn:1}),{code:'CAMP_TURN'});
 assert.throws(()=>send({...step(),campId:randomUUID()}),{code:'CAMP_ENDED'});
 const action=step('focus');send(action);assert.equal(send(action).replayed,true);
 assert.throws(()=>send(step()),{code:'CAMP_FAST'});tick(401);
 assert.throws(()=>send(step('focus')),{code:'CAMP_FOCUS'});
 assert.throws(()=>send({...action,requestId:randomUUID()}),{code:'KUNTA_REVISION'});
 const stale=step();p.visit('9',2);assert.equal(camp().battle.status,'scope-left');
 assert.throws(()=>send(stale),{code:'CAMP_ROOM'});assert.throws(()=>send(action),{code:'CAMP_ROOM'});
 p.visit('9');assert.equal(k().busy,false);assert.equal(camp().earned,null);
 send(start());const quit=leave();assert.throws(()=>send({...quit,confirmed:false}),{code:'CAMP_REQUEST'});
 assert.equal(send(quit).campReceipt.outcome,'abandoned');
 send(start());tick(600000);assert.equal(camp().battle.status,'expired');assert.equal(k().busy,false);
 p.visit('midao');assert.equal(camp(),undefined);
});
test('训练营 · 正面硬接重击会战败，先格挡再进攻，发奖中断时最后一回合与奖励一起撤回',t=>{
 const {a,db,send,start,b,tick,k,camp,step,auto,read,finish}=fixture(t);
 send(start('strength'));
 while(b().status==='active'){tick(410);send(step());}
 assert.equal(b().status,'lost');assert.equal(b().playerHp,0);assert.equal(camp().earned,null);
 send(start('strength'));
 for(let i=0;i<6;i++){tick(410);send(auto());}
 assert.equal(b().last.heavy,true);assert.equal(b().last.move,'defend');
 tick(410);const last=auto(),prior=read();
 db.exec("CREATE TRIGGER stop_camp BEFORE INSERT ON kunta_events WHEN NEW.source_kind='campMask' BEGIN SELECT RAISE(ABORT,'camp blocked'); END");
 assert.throws(()=>send(last),/camp blocked/);assert.deepEqual(read(),prior);
 db.exec("DROP TRIGGER stop_camp");
 assert.equal(send(last).campReceipt.mask.itemId,'mask:camp-strength');assert.equal(send(last).replayed,true);
 assert.equal(k().bag.filter(v=>v.type==='mask').length,1);
 assert.equal(db.prepare("SELECT COUNT(*) AS n FROM kunta_actions WHERE account=? AND request_id=?").get(a,last.requestId).n,1);
 send(start('agility','practice'));assert.equal(finish().r.campReceipt.mask,undefined);
});
