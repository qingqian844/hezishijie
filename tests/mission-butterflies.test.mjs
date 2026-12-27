import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {defaultProfile} from '../server/store.mjs';
import {createSocialStore} from '../server/social-store.mjs';
import {createMissionStore} from '../server/mission-store.mjs';
import {MISSIONS} from '../server/mission-catalog.mjs';
import {createLifeStore} from '../server/life-store.mjs';
import {createSportsStore} from '../server/sports-store.mjs';

const account='7816101',friend='7816102',missionId='1007',context={sessionId:'butterflies'};
function fixture(t){
  // 四个模块共用同一个内存库。只预置前六项公民任务已完成及对应荣誉。
  const db=new DatabaseSync(':memory:');
  t.after(()=>db.close());
  db.exec('PRAGMA foreign_keys=ON; CREATE TABLE users(account TEXT PRIMARY KEY,profile TEXT NOT NULL)');
  const one=(sql,...args)=>db.prepare(sql).get(...args);
  const run=(sql,...args)=>db.prepare(sql).run(...args);
  function transaction(fn){
    db.exec('BEGIN IMMEDIATE');
    try{const result=fn();db.exec('COMMIT');return result;}
    catch(error){if(db.isTransaction)db.exec('ROLLBACK');throw error;}
  }
  let time=Date.parse('2026-12-22T10:00:00+08:00'),actor;
  const now=()=>time;
  const requireProfile=id=>JSON.parse(one('SELECT profile FROM users WHERE account=?',id).profile);
  const persist=p=>run('UPDATE users SET profile=? WHERE account=?',JSON.stringify(p),p.account);
  const getLiveActor=(id,c)=>id===account&&c?.sessionId===context.sessionId?actor:null;
  const options={db,now,one,run,transaction,requireProfile,persist,getLiveActor};
  const missions=createMissionStore(options),sports=createSportsStore(options);
  const social=createSocialStore({...options,missionHooks:missions.missionHooks});
  const life=createLifeStore({...options,missionHooks:missions.missionHooks,season:sports.season,resolveVisit:social.resolveVisit});
  const previous=MISSIONS.slice(0,MISSIONS.findIndex(row=>row.id===missionId));
  const honor=previous.reduce((n,m)=>n+m.rewards.find(r=>r.id==='60002').quantity,0);
  const state={version:1,claimed:previous.map(m=>m.id),activeId:null,acceptedAt:null,readyAt:null,
    step:0,dialogueIndex:0,points:{},tutorial:{moved:true,changedScene:true,acknowledged:true}};
  const p=defaultProfile(account,'小园丁');
  p.citizen={honor,xp:honor};
  for(const profile of [p,defaultProfile(friend,'花房主人')])
    run('INSERT INTO users VALUES(?,?)',profile.account,JSON.stringify(profile));
  run('INSERT INTO mission_progress VALUES(?,?,?)',account,JSON.stringify(state),time);
  social.respondFriend(friend,social.requestFriend(account,friend).request.id,'accept');
  function enter(owner=account){
    const {ownerAccount}=social.resolveVisit(account,owner,'farm');
    actor={account,server:1,scene:'farm',owner:ownerAccount,sessionId:context.sessionId};
    persist({...requireProfile(account),scene:'farm',visitOwner:ownerAccount,server:actor.server});
  }
  enter();
  const board=()=>sports.getSports(account,context).sports;
  sports.sportsAction(account,{action:'join',answers:[0,0,3],ticket:board().ticket,requestId:randomUUID()},context);
  return {enter,board,life,missions,now,tick:ms=>time+=ms};
}

test('公民任务 1007 · 访友放飞、收粉计翼和种子瓶培育各归一步，重试不重复结算',t=>{
  const {missions,life,board,enter,now,tick}=fixture(t);
  const book=()=>missions.getMissions(account).missions;
  const mission=(action,fields={})=>missions.missionAction(account,{action,missionId,...fields});
  const talk=step=>mission('dialogue',{step,dialogueIndex:0});
  const farm=()=>life.getFarm(account).farm;
  const act=(action,fields={})=>life.farmAction(account,{action,...fields},context);
  const score=()=>board().wings.now.matches.find(m=>m.id==='pollen').me;

  assert.equal(board().wings.current,'pollen');
  assert.equal(book().available.id,missionId);
  assert.equal(mission('accept').missions.active.step,1);
  talk(1);
  talk(2);
  // 按灰灰的提示照顾两块地攒水晶，留一颗草莓种子做红粉配方。
  const recipe=life.lifeCatalog().recipes.find(r=>r.id==='study-pudding');
  act('buy',{cropId:recipe.inputId,quantity:2+recipe.inputQuantity});
  for(const plot of [0,1]){
    const {planting}=act('sow',{plot,cropId:recipe.inputId});
    act('water',planting);
    act('sun',planting);
  }
  const summon={kind:'pearl',requestId:randomUUID()};
  const first=act('summonButterfly',summon),butterflyId=first.butterfly.id;
  assert.equal(book().active.step,2);
  assert.equal(book().active.requirements[0].point,'butterFly_1');
  assert.equal(score().plays,0);
  enter(friend);
  const visitView=life.getFarm(account,friend);
  assert.equal(visitView.readOnly,true);
  assert.equal(visitView.viewerResources.butterflies[0].id,butterflyId);
  const {visit}=act('butterfly',{owner:friend,butterflyId});
  assert.equal(visit.owner.account,friend);
  assert.equal(visit.id,butterflyId);
  assert.equal(book().active.step,3);
  assert.equal(score().plays,0);
  talk(3);
  enter();
  const again=act('summonButterfly',summon);
  assert.equal(again.replayed,true);
  assert.equal(again.receiptId,first.receiptId);
  assert.equal(again.farm.butterflies.length,0);
  const breed={recipeId:recipe.id,pricingVersion:recipe.pricingVersion,quoteHash:recipe.quoteHash,
    confirmPollen:recipe.pollen,requestId:randomUUID()};
  assert.throws(()=>act('breed',breed),{code:'POLLEN_REQUIRED'});
  tick(visit.expiresAt-now());
  const picked=act('collectPollen',{butterflyId}),harvest=picked.pollenHarvest;
  // 多色花粉随机出现，按本次实际入仓数核对第五季，和任务进度分开。
  const points=Object.values(harvest.gains).reduce((n,v)=>n+v,0);
  assert.ok(harvest.gains.red>=recipe.pollenQuantity);
  const stock=farm().pollen.stock;
  for(const [colour,n] of Object.entries(harvest.gains))assert.equal(stock[colour],n);
  assert.equal(harvest.sports.amount,points);
  assert.equal(harvest.sports.source,'pollen:'+butterflyId);
  assert.equal(score().points,points);
  assert.equal(score().plays,1);
  assert.equal(book().active.requirements[0].point,'app_FarmHomeStudy_*');
  assert.throws(()=>mission('claim'),{code:'MISSION_INCOMPLETE'});

  const started=act('breed',breed);
  assert.equal(book().active.status,'ready');
  const expected={...stock,red:stock.red-recipe.pollenQuantity};
  assert.deepEqual(farm().pollen.stock,expected);
  // 培育已扣料后重查收粉和培育收据，不补回已用红粉，不另开一瓶。
  const recheck=act('collectPollen',{butterflyId}),retry=act('breed',breed);
  assert.equal(recheck.replayed,true);
  assert.equal(recheck.receiptId,picked.receiptId);
  assert.equal(retry.replayed,true);
  assert.equal(retry.receiptId,started.receiptId);
  assert.deepEqual(farm().pollen.stock,expected);
  assert.equal(farm().breeding.length,1);
  const before=book().citizen,claimed=mission('claim');
  assert.equal(claimed.profile.coins,started.profile.coins+50);
  assert.equal(claimed.profile.citizen.honor,before.honor+600);
  assert.equal(claimed.profile.citizen.xp,before.xp+600);
  assert.deepEqual(book().available,{id:'1008',level:6,unlocked:true});
  assert.throws(()=>mission('claim'),{code:'MISSION_ALREADY_CLAIMED'});
  const job=started.breeding;
  tick(job.readyAt-now());
  assert.deepEqual(act('collectBreed',{jobId:job.id}).bredSeeds,
    {cropId:recipe.resultId,quantity:recipe.resultQuantity});
  assert.equal(farm().seeds[recipe.resultId],recipe.resultQuantity);
  assert.equal(score().plays,1);
  assert.equal(score().points,points);
});
