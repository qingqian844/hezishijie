import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';
import {fleaItemDescriptor} from '../server/flea-catalog.mjs';
import counter from './helpers/scene-counter.cjs';

const token=['昆塔会令牌','12067',3];
function prepare(t){
  const x=sceneActivity(t),a=x.player('山洞小盒','9');
  const get=()=>x.store.getKuntaClub(a.account,a.context);
  const make=()=>({action:'join',ticket:get().club.ticket,requestId:randomUUID()});
  const send=body=>x.store.kuntaClubAction(a.account,body,a.context);
  const patch=changes=>{
    const p=a.profile();Object.assign(p.inventory,changes);
    x.db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(p),a.account);
  };
  return {...x,a,get,make,send,patch};
}

test('昆塔会 · 山洞确认后收下一枚令牌及白头巾，不代登记、不扣钱、保留原装扮',async t=>{
  const x=prepare(t),{a,get,make,send,store}=x,req=await activityApi(t,x);
  const first=a.profile(),cmd=make();
  assert.equal((await req(null,'kunta-club')).status,401);
  assert.deepEqual((await req(a,'kunta-club')).club,get().club);
  assert.equal(get().club.member,false);assert.deepEqual(first,a.profile());
  const post=body=>req(a,'kunta-club/action',body);
  for(const fields of [{action:'enroll'},{ticket:'1'},{price:1},{hat:true},{requestId:'x'}])
    assert.equal((await post({...cmd,...fields})).status,400);
  const other=x.player('同场小盒','9');
  assert.equal((await req(other,'kunta-club/action',cmd)).status,409);
  const results=await Promise.all([post(cmd),post(cmd)]);
  assert.deepEqual(results.map(r=>r.status),[200,200]);
  assert.deepEqual(results.map(r=>r.replayed).sort(),[false,true]);
  assert.ok(results.every(r=>r.club.member&&r.club.scarf&&r.receipt.addedHat));
  const saved=a.profile();
  assert.equal(saved.coins,first.coins);assert.deepEqual(saved.outfit,first.outfit);
  assert.deepEqual(saved.inventory.items,[token]);assert.equal(saved.inventory.caps.length,1);
  const hat=saved.inventory.caps[0];assert.equal(hat[0],'scarfw');
  assert.equal(fleaItemDescriptor('items',token),null);assert.equal(fleaItemDescriptor('caps',hat),null);
  assert.equal(store.getKunta(a.account).kunta,null);assert.equal(get().club.guard,null);
  assert.throws(()=>send(make()),{code:'CLUB_MEMBER'});
  assert.deepEqual(a.profile(),saved);
  a.visit('square');
  assert.equal(get().club.scene,'square');assert.ok(get().club.member);
  assert.throws(()=>send(cmd),{code:'CLUB_ROOM'});
  a.visit('9',2);assert.throws(()=>send(cmd),{code:'CLUB_CONFLICT'});
  x.actors.delete(a.account);assert.throws(get,{code:'CLUB_SCOPE'});
});
test('昆塔会 · 非本人场景不能申请，旧版数字令牌可读，旧头巾不补发也不改变其来源',t=>{
  const {a,get,make,send,patch,actors}=prepare(t),cmd=make();
  a.visit('midao');assert.throws(get,{code:'CLUB_PASS'});
  a.visit('9');actors.get(a.account).server=2;assert.throws(()=>send(cmd),{code:'CLUB_SCOPE'});
  a.visit('9');
  const scarf=['10028','白头巾',0,'Infinity'];patch({caps:[scarf]});
  assert.throws(()=>send(cmd),{code:'CLUB_STALE'});
  const joined=send(make());assert.equal(joined.receipt.addedHat,false);
  assert.deepEqual(a.profile().inventory.caps,[scarf]);
  const legacy=prepare(t);legacy.patch({items:[['昆塔会令牌',12067]]});legacy.a.visit('square');
  assert.equal(legacy.get().club.member,true);
  legacy.a.visit('9');assert.throws(()=>legacy.send(legacy.make()),{code:'CLUB_MEMBER'});
});
test('昆塔会 · 货架、满包和写入失败时不留下半份入会礼，收回后可继续',t=>{
  const {get,make,send,a,db,patch}=prepare(t);
  db.prepare("INSERT INTO flea_stalls VALUES('old',1,1,1,?,'旧摊',0,NULL)").run(a.account);
  db.exec("INSERT INTO flea_listings VALUES('p','old','items','12067','昆塔会令牌',NULL,1,1,1,1,'active','{}',1)");
  const cmd=make();assert.throws(()=>send(cmd),{code:'CLUB_RESERVED'});
  db.exec("UPDATE flea_listings SET category='caps',item_id='scarfw',name='白头巾'");
  assert.throws(()=>send(cmd),{code:'CLUB_RESERVED'});
  db.exec("UPDATE flea_listings SET status='soldOut',remaining=0");
  patch({items:Array(500).fill(['花生','old',3])});assert.throws(()=>send(make()),{code:'CLUB_FULL'});
  patch({items:[],caps:Array(10000).fill(['old','旧帽',0,'Infinity'])});
  assert.throws(()=>send(make()),{code:'CLUB_FULL'});assert.equal(get().club.member,false);
  patch({caps:[]});const before=a.profile();
  db.exec("CREATE TRIGGER deny_club BEFORE INSERT ON kunta_club BEGIN SELECT RAISE(ABORT,'rollback'); END");
  assert.throws(()=>send(cmd),/rollback/);assert.deepEqual(a.profile(),before);
  db.exec('DROP TRIGGER deny_club');
  assert.ok(send(cmd).club.member);
});
test('昆塔会 · 手册读档与取消都不写入，入会后可走手册各个入口，旧确认和串号收据不能使用',async t=>{
  const {get,a,send}=prepare(t),open=()=>counter('kunta-club','9','',{},a.profile());
  const ui=open();await ui.reply(get());ui.btn('加入昆塔会').click();
  const old=ui.btn('确定');ui.btn('再想想').click();old.click();assert.equal(ui.requests.length,1);
  ui.btn('加入昆塔会').click();ui.btn('确定').click();
  const body=ui.requests.at(-1).body;assert.equal(body.action,'join');
  const result=send(body);await ui.reply(result);
  assert.ok(ui.owner.inventory.items.some(row=>row[1]==='12067'));
  assert.match(ui.byId('hint').textContent,/白头巾/);
  assert.ok(!ui.btn('加入昆塔会'));
  for(const [text,destination] of [['去练功','post'],['找白头巾','bag'],['昆塔秘籍','lessons'],['堂花名册','teams'],['找铁甲守卫','guard'],['密语行动','whisper']]){
    const u=open();await u.reply(get());u.btn(text).click();
    assert.equal(u.requests.length,1);assert.equal(u.messages[0]?.destination,destination);assert.equal(u.messages[0].rule,'kuntaClub');
  }
  const wrong=open();await wrong.reply({...result,club:{...result.club,member:false}});
  assert.match(wrong.byId('hint').textContent,/核对/);assert.equal(wrong.adopted.length,0);
});

test('昆塔会 · 已登记者显示当前进度，转往道场不自动修改隐卫或发令牌',async t=>{
  const {a,store,get}=prepare(t);
  a.visit('midao');store.yinweiMissionAction(a.account,{action:'guard',missionId:1});
  store.kuntaAction(a.account,{action:'enroll',requestId:randomUUID(),expectedRevision:0});
  a.visit('9');const state=store.getKunta(a.account).kunta,ui=counter('kunta-club','9','',{},a.profile());
  assert.deepEqual(get().club.guard,{level:state.level,lessons:state.completedLessons});
  await ui.reply(get());ui.btn('去隐卫道场').click();
  assert.equal(ui.messages[0].destination,'dojo');
  assert.deepEqual(store.getKunta(a.account).kunta,state);assert.equal(get().club.member,false);
});
