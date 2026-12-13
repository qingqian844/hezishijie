import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {MISSIONS} from '../server/mission-catalog.mjs';
import {createMissionStore} from '../server/mission-store.mjs';

// Original XML reward extraction, separate from runtime catalog. All database
// work below uses :memory: and one synthetic fixture identity; no real users,
// running server, browser, or on-disk database is touched. A terminal-state
// fixture checks reward claims only; it does not prove task/UI reachability.
// Extracted independently from the material reward ledger (SHA-256
// 3bc6f247a1f5469b5a747e49040a016dec132037e4a02e326093f08c02d2a736).
// Do not ship private source paths. Set HEZI_MISSION_XML_DIR for a full XML recheck.
const extract=JSON.parse(readFileSync(new URL('./fixtures/episode2-material-rewards.json',import.meta.url),'utf8'));
const source={missions:extract.map(([missionId,sourceSHA256,id,name,quantity,itemNum])=>({
  missionId,sourceSHA256,materialRewards:[{id,name,quantity,xml:{itemNum}}]
}))};

test('21 original citizen material reward records match runtime IDs, quantities and item category',()=>{
  assert.equal(source.missions.length,21);
  assert.equal(source.missions.reduce((n,row)=>n+row.materialRewards.length,0),21);
  for(const row of source.missions){
    if(process.env.HEZI_MISSION_XML_DIR)assert.equal(createHash('sha256').update(readFileSync(join(process.env.HEZI_MISSION_XML_DIR,row.missionId+'.xml'))).digest('hex'),row.sourceSHA256,'original XML changed: '+row.missionId);
    const mission=MISSIONS.find(value=>value.id===row.missionId);assert.ok(mission,row.missionId);
    assert.equal(mission.source.sha256,row.sourceSHA256);
    for(const expected of row.materialRewards){
      const actual=mission.rewards.find(value=>value.id===expected.id);assert.ok(actual,expected.id);
      assert.equal(actual.name,expected.name);assert.equal(actual.quantity,Number(expected.xml.itemNum));
      assert.equal(actual.quantity,expected.quantity);assert.equal(actual.category,'items');
    }
  }
});

test('1001 follows normal accept and ordered dialogue before granting three materials once',t=>{
  const db=new DatabaseSync(':memory:');t.after(()=>db.close());
  db.exec('PRAGMA foreign_keys=ON; CREATE TABLE users(account TEXT PRIMARY KEY);');
  const account='7770002';db.prepare('INSERT INTO users VALUES(?)').run(account);
  let profile={account,scene:'home',coins:0,revision:0,citizen:{xp:0,honor:0},inventory:{items:[]}};
  const one=(sql,...args)=>db.prepare(sql).get(...args),run=(sql,...args)=>db.prepare(sql).run(...args);
  const transaction=fn=>{db.exec('BEGIN IMMEDIATE');try{const result=fn();db.exec('COMMIT');return result;}catch(error){db.exec('ROLLBACK');throw error;}};
  const requireProfile=value=>{assert.equal(value,account);return structuredClone(profile);},persist=value=>{profile=structuredClone(value);profile.revision++;};
  const store=createMissionStore({db,one,run,transaction,now:()=>2000000000000,requireProfile,persist});
  const mission=MISSIONS.find(value=>value.id==='1001');
  assert.equal(store.missionAction(account,{action:'accept',missionId:'1001'}).missions.active.status,'active');
  assert.throws(()=>store.missionAction(account,{action:'claim',missionId:'1001'}),{code:'MISSION_INCOMPLETE'});
  for(let index=0;index<mission.steps[0].dialogues.length;index++)store.missionAction(account,{action:'dialogue',missionId:'1001',step:1,dialogueIndex:index});
  assert.equal(store.getMissions(account).missions.active.status,'ready');
  const result=store.missionAction(account,{action:'claim',missionId:'1001'});
  assert.equal(result.profile.inventory.items.filter(value=>value[1]==='71000008').length,3);
  assert.deepEqual(result.reward.items,[{id:'71000008',name:'彩色玻璃(碎)',quantity:3}]);
  assert.throws(()=>store.missionAction(account,{action:'claim',missionId:'1001'}),{code:'MISSION_ALREADY_CLAIMED'});
  assert.equal(profile.inventory.items.filter(value=>value[1]==='71000008').length,3);
});

for(const row of source.missions)test('original material reward '+row.missionId+' is committed once and cannot be claimed twice',t=>{
  const mission=MISSIONS.find(value=>value.id===row.missionId),db=new DatabaseSync(':memory:');
  t.after(()=>db.close());db.exec('PRAGMA foreign_keys=ON; CREATE TABLE users(account TEXT PRIMARY KEY);');
  const account='7770001';db.prepare('INSERT INTO users VALUES(?)').run(account);
  let profile={account,scene:mission.steps.at(-1).sceneIds[0]||'home',coins:0,revision:0,citizen:{xp:100000,honor:0},inventory:{items:[]}};
  const one=(sql,...args)=>db.prepare(sql).get(...args),run=(sql,...args)=>db.prepare(sql).run(...args);
  const transaction=fn=>{db.exec('BEGIN IMMEDIATE');try{const result=fn();db.exec('COMMIT');return result;}catch(error){db.exec('ROLLBACK');throw error;}};
  const requireProfile=value=>{assert.equal(value,account);return structuredClone(profile);};
  const persist=value=>{profile=structuredClone(value);profile.revision++;};
  const store=createMissionStore({db,one,run,transaction,now:()=>2000000000000,requireProfile,persist,
    grantMissionItem:(value,reward)=>{value.produce??={};value.produce[reward.id]=(value.produce[reward.id]||0)+reward.quantity;}});
  const ready={version:1,activeId:mission.id,step:mission.steps.length,dialogueIndex:0,points:{},claimed:MISSIONS.slice(0,MISSIONS.indexOf(mission)).map(value=>value.id),acceptedAt:1999999990000,readyAt:1999999999000,tutorial:{moved:false,changedScene:false,acknowledged:false}};
  run('INSERT INTO mission_progress VALUES(?,?,?)',account,JSON.stringify(ready),2000000000000);
  const result=store.missionAction(account,{action:'claim',missionId:mission.id});
  for(const expected of row.materialRewards){
    assert.equal(result.profile.inventory.items.filter(value=>value[1]===expected.id).length,expected.quantity);
    assert.deepEqual(result.reward.items.find(value=>value.id===expected.id),{id:expected.id,name:expected.name,quantity:expected.quantity});
  }
  assert.ok(result.missions.claimed.includes(mission.id));assert.equal(result.missions.active,null);
  const before=structuredClone(profile);
  assert.throws(()=>store.missionAction(account,{action:'claim',missionId:mission.id}),{code:'MISSION_ALREADY_CLAIMED'});
  assert.deepEqual(profile,before);
});
