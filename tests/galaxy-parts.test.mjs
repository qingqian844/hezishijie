import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {mkdirSync,mkdtempSync,rmSync,existsSync} from 'node:fs';
import {join,resolve,sep} from 'node:path';
import {createStore} from '../server/store.mjs';
import {hashPassword,hashToken} from '../server/auth.mjs';
import {GALAXY_PARTS,GALAXY_RULES} from '../server/galaxy-parts-catalog.mjs';

let passwordHash;
async function fixture(t,getLiveActor) {
  const root=resolve('work/test-databases');mkdirSync(root,{recursive:true});const directory=mkdtempSync(join(root,'galaxy-parts-')),filename=join(directory,'world.sqlite');
  let time=2000000000000,accountNo=4234566,store=createStore({filename,getLiveActor,now:()=>time,accountNumber:()=>String(++accountNo)});const instances=[store];
  passwordHash??=await hashPassword('galaxy-Fixture-12345');const user=(name='部件盒子')=>store.createUser({name,passwordHash}).account;
  function inspect(fn) {const db=new DatabaseSync(filename);db.exec('PRAGMA foreign_keys=ON');try{return fn(db);}finally{db.close();}}
  function patch(account,fn) {inspect(db=>{const p=JSON.parse(db.prepare('SELECT profile FROM users WHERE account=?').get(account).profile);fn(p);db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(p),account);});}
  function at(account,point) {return store.savePosition(account,{scene:point.scene,x:point.x,y:point.y,visitOwner:''});}
  function pick(account,part,index=0) {at(account,part);return store.pickGalaxyPart(account,{partId:part.id,requestId:'pickup-'+part.id+'-'+index});}
  function collect(account) {for(const part of GALAXY_PARTS)pick(account,part);at(account,GALAXY_RULES.assembly);}
  function reopen() {store.close();store=createStore({filename,getLiveActor,now:()=>time,accountNumber:()=>String(++accountNo)});instances.push(store);return store;}
  t.after(()=>{for(const instance of instances)instance.close();const target=resolve(directory);assert.ok(target.startsWith(root+sep));rmSync(target,{recursive:true,force:true});});
  return {get store(){return store;},user,inspect,patch,at,pick,collect,reopen,now:()=>time,advance:ms=>time+=ms};
}

test('six exact recovered parts have explicit reconstructed pickups and new users receive no default parts',async t=>{
  const x=await fixture(t),a=x.user(),catalog=x.store.galaxyCatalog();
  assert.deepEqual(catalog.parts.map(part=>[part.id,part.name]),[['12021','隔离罩'],['12022','挖掘器'],['12023','操作室'],['12024','定位杆1'],['12025','定位杆2'],['12026','定位杆3']]);
  assert.equal(catalog.parts.every(part=>part.scene==='10'&&part.source.idNameRecovered&&part.source.coordinatesReconstructed&&!part.source.coordinatesRecovered),true);
  assert.deepEqual(catalog.parts.map(part=>[part.source.sceneConfirmedByVideo,part.source.clip,part.x,part.y]),[
    [true,'24:29',370,388],[true,'24:38',627,390],[true,'24:31',993,350],
    [true,'24:37',555,479],[true,'24:35',528,97],[true,'24:33',952,93]
  ]);
  for(const part of catalog.parts)assert.equal(existsSync(resolve('public'+part.image)),true);
  const before=x.store.getProfile(a),state=x.store.getGalaxyParts(a);assert.equal(state.galaxy.parts.every(part=>part.owned===0&&!part.claimed),true);assert.equal(state.galaxy.complete,false);assert.equal(state.galaxy.assembled,false);assert.deepEqual(state.profile,before);assert.deepEqual(before.inventory.items,[]);
});

test('pickup requires actual server scene and proximity and rejects client quantity, pose, owner, price and inventory fields',async t=>{
  const x=await fixture(t),a=x.user(),part=GALAXY_PARTS[0];
  assert.throws(()=>x.store.pickGalaxyPart(a,{partId:part.id,requestId:'wrong-scene-pickup'}),{code:'GALAXY_SCENE_REQUIRED'});
  x.at(a,{scene:'10',x:part.x+part.radius+1,y:part.y});assert.throws(()=>x.store.pickGalaxyPart(a,{partId:part.id,requestId:'far-part-pickup'}),{code:'GALAXY_TOO_FAR'});
  x.at(a,part);const before=x.store.getProfile(a);
  for(const extra of [{quantity:6},{x:part.x},{y:part.y},{scene:'10'},{owner:a},{account:a},{coins:10000},{price:0},{inventory:[]},{acquiredAt:0}])assert.throws(()=>x.store.pickGalaxyPart(a,{partId:part.id,requestId:'forged-part-pickup',...extra}),{code:'UNKNOWN_FIELD'});
  assert.throws(()=>x.store.pickGalaxyPart(a,{partId:'12027',requestId:'wrong-part-pickup'}),{code:'GALAXY_PART_NOT_FOUND'});assert.throws(()=>x.store.pickGalaxyPart(a,{partId:part.id,requestId:'bad'}),{code:'INVALID_GALAXY_REQUEST_ID'});
  assert.deepEqual(x.store.getProfile(a),before);assert.equal(x.store.getGalaxyParts(a).galaxy.parts.some(row=>row.owned),false);
});

test('a real pickup adds only one named part, keeps the wallet unchanged and replays the same nonce after leaving the scene',async t=>{
  const x=await fixture(t),a=x.user(),part=GALAXY_PARTS[2];x.at(a,part);const before=x.store.getProfile(a),first=x.store.pickGalaxyPart(a,{partId:part.id,requestId:'one-actual-part-pickup'});
  assert.deepEqual(first.profile.inventory.items,[[part.name,part.id]]);assert.equal(first.profile.coins,before.coins);assert.equal(first.profile.bankCoins,before.bankCoins);assert.equal(first.profile.revision,before.revision+1);assert.equal(first.pickup.origin,'pickup');assert.equal(first.pickup.acquiredAt,x.now());assert.equal(first.replayed,false);
  x.at(a,{scene:'coffee2',x:500,y:400});const afterMove=x.store.getProfile(a),replay=x.store.pickGalaxyPart(a,{partId:part.id,requestId:'one-actual-part-pickup'});assert.equal(replay.replayed,true);assert.equal(replay.receiptId,first.receiptId);assert.deepEqual(replay.profile,afterMove);assert.equal(replay.galaxy.parts.find(row=>row.id===part.id).owned,1);
});

test('different nonces cannot duplicate a claimed part and one nonce cannot be retargeted to another part',async t=>{
  const x=await fixture(t),a=x.user(),part=GALAXY_PARTS[0],first=x.pick(a,part);const before=x.store.getProfile(a);
  const duplicate=x.store.pickGalaxyPart(a,{partId:part.id,requestId:'another-same-part-request'});assert.equal(duplicate.replayed,true);assert.equal(duplicate.receiptId,first.receiptId);assert.deepEqual(duplicate.profile,before);assert.equal(duplicate.profile.inventory.items.length,1);
  assert.throws(()=>x.store.pickGalaxyPart(a,{partId:GALAXY_PARTS[1].id,requestId:'another-same-part-request'}),{code:'GALAXY_REQUEST_CONFLICT'});assert.equal(x.inspect(db=>db.prepare('SELECT COUNT(*) AS n FROM galaxy_part_claims').get().n),1);
});

test('parts, same request identifiers and receipts are strictly isolated by actual account',async t=>{
  const x=await fixture(t),a=x.user('部件甲'),b=x.user('部件乙'),part=GALAXY_PARTS[4];x.at(a,part);x.at(b,part);
  const first=x.store.pickGalaxyPart(a,{partId:part.id,requestId:'shared-part-request'});assert.equal(x.store.getGalaxyParts(b).galaxy.parts.some(row=>row.owned),false);
  const second=x.store.pickGalaxyPart(b,{partId:part.id,requestId:'shared-part-request'});assert.notEqual(first.receiptId,second.receiptId);assert.equal(second.profile.account,b);assert.equal(first.profile.inventory.items.length,1);assert.equal(second.profile.inventory.items.length,1);
  x.inspect(db=>assert.throws(()=>db.prepare('INSERT INTO galaxy_part_requests VALUES(?,?,?,?,?)').run(b,'forged-receipt-request',part.id,first.receiptId,x.now()),/FOREIGN KEY constraint/));
});

test('opening assembly requires the real machine and all six actual parts, without issuing a ticket on failure',async t=>{
  const x=await fixture(t),a=x.user();assert.throws(()=>x.store.startReward(a,'assemble_no7'),{code:'GALAXY_SCENE_REQUIRED'});x.at(a,GALAXY_RULES.assembly);const before=x.store.getProfile(a);assert.throws(()=>x.store.startReward(a,'assemble_no7'),{code:'GALAXY_PARTS_REQUIRED'});assert.deepEqual(x.store.getProfile(a),before);
  assert.equal(x.inspect(db=>db.prepare('SELECT COUNT(*) AS n FROM reward_tickets').get().n),0);for(const part of GALAXY_PARTS.slice(0,5))x.pick(a,part);x.at(a,GALAXY_RULES.assembly);assert.throws(()=>x.store.startReward(a,'assemble_no7'),{code:'GALAXY_PARTS_REQUIRED'});
  x.pick(a,GALAXY_PARTS[5]);x.at(a,{...GALAXY_RULES.assembly,x:GALAXY_RULES.assembly.x+101});assert.throws(()=>x.store.startReward(a,'assemble_no7'),{code:'GALAXY_TOO_FAR'});
});

test('original ticket timing, score, expiry and account checks happen before any part consumption',async t=>{
  const x=await fixture(t),a=x.user(),b=x.user('异账号');x.collect(a);const ticket=x.store.startReward(a,'assemble_no7'),before=x.store.getProfile(a);
  assert.throws(()=>x.store.claimReward(a,ticket.ticket,6),{code:'ROUND_TOO_SHORT'});x.advance(ticket.minDurationMs);assert.throws(()=>x.store.claimReward(a,ticket.ticket,7),{code:'SCORE_LIMIT'});assert.throws(()=>x.store.claimReward(b,ticket.ticket,6),{code:'TICKET_NOT_FOUND'});assert.deepEqual(x.store.getProfile(a),before);assert.equal(x.store.getGalaxyParts(a).galaxy.complete,true);
  x.advance(3600000);assert.throws(()=>x.store.claimReward(a,ticket.ticket,6),{code:'TICKET_EXPIRED'});assert.equal(x.store.getGalaxyParts(a).galaxy.complete,true);assert.equal(x.inspect(db=>db.prepare('SELECT claimed_at FROM reward_tickets WHERE token_hash=?').get(hashToken(ticket.ticket)).claimed_at),null);
});

test('valid completion consumes exactly six real parts and writes an atomic receipt alongside one owned galaxy seven cap',async t=>{
  const x=await fixture(t),a=x.user();x.patch(a,p=>{p.inventory.items.push(['原有驾驶证','drivingLicense']);});x.collect(a);const ticket=x.store.startReward(a,'assemble_no7');x.advance(ticket.minDurationMs);const result=x.store.claimReward(a,ticket.ticket,6);
  assert.equal(result.reward.coins,0);assert.deepEqual(result.reward.items,[{category:'caps',id:'no7',name:'银河七号'}]);assert.equal(result.reward.consumedParts.length,6);assert.ok(result.reward.assemblyReceiptId);assert.equal(result.reward.alreadyOwned,false);
  assert.deepEqual(result.profile.inventory.items,[['原有驾驶证','drivingLicense']]);assert.deepEqual(result.profile.inventory.caps,[['no7','银河七号',0,'Infinity']]);assert.equal(result.profile.coins,3000);
  const state=x.store.getGalaxyParts(a).galaxy;assert.equal(state.assembled,true);assert.equal(state.canAssemble,false);assert.equal(state.parts.every(part=>part.consumed&&part.owned===0),true);
  const row=x.inspect(db=>db.prepare('SELECT * FROM galaxy_assemblies WHERE account=?').get(a));assert.equal(row.ticket_hash,hashToken(ticket.ticket));assert.deepEqual(JSON.parse(row.parts).map(part=>part.partId),GALAXY_PARTS.map(part=>part.id));assert.equal(row.id,result.reward.assemblyReceiptId);
  assert.throws(()=>x.store.claimReward(a,ticket.ticket,6),{code:'TICKET_USED'});assert.equal(x.store.getProfile(a).inventory.caps.length,1);
});

test('incomplete legal assembly scores consume no parts or cap, and a later complete round consumes once',async t=>{
  const x=await fixture(t),a=x.user();x.collect(a);let ticket=x.store.startReward(a,'assemble_no7');x.advance(ticket.minDurationMs);const partial=x.store.claimReward(a,ticket.ticket,5);assert.deepEqual(partial.reward.items,[]);assert.equal(partial.reward.assemblyReceiptId,undefined);assert.equal(x.store.getGalaxyParts(a).galaxy.complete,true);
  ticket=x.store.startReward(a,'assemble_no7');x.advance(ticket.minDurationMs);x.store.claimReward(a,ticket.ticket,6);assert.equal(x.store.getProfile(a).inventory.caps.length,1);assert.equal(x.inspect(db=>db.prepare('SELECT COUNT(*) AS n FROM galaxy_assemblies').get().n),1);
});

test('leaving the machine after opening assembly rejects consumption until the actual server pose returns',async t=>{
  const x=await fixture(t),a=x.user();x.collect(a);const ticket=x.store.startReward(a,'assemble_no7');x.advance(ticket.minDurationMs);x.at(a,{scene:'10',x:500,y:400});const before=x.store.getProfile(a);assert.throws(()=>x.store.claimReward(a,ticket.ticket,6),{code:'GALAXY_SCENE_REQUIRED'});assert.deepEqual(x.store.getProfile(a),before);
  x.at(a,{...GALAXY_RULES.assembly,y:GALAXY_RULES.assembly.y+101});assert.throws(()=>x.store.claimReward(a,ticket.ticket,6),{code:'GALAXY_TOO_FAR'});assert.equal(x.store.getGalaxyParts(a).galaxy.complete,true);x.at(a,GALAXY_RULES.assembly);assert.equal(x.store.claimReward(a,ticket.ticket,6).reward.items.length,1);
});

test('legacy no7 and original 10020 hats are never renamed, duplicated or charged six parts again',async t=>{
  for(const capId of ['no7','10020']) {
    const x=await fixture(t),a=x.user();x.patch(a,p=>{p.inventory.caps.push([capId,'银河七号',0,'Infinity']);p.inventory.items.push(['旧操作室','12023']);});const before=x.store.getProfile(a);x.store.getGalaxyParts(a);assert.deepEqual(x.store.getProfile(a),before);
    x.at(a,GALAXY_RULES.assembly);const ticket=x.store.startReward(a,'assemble_no7');x.advance(ticket.minDurationMs);const result=x.store.claimReward(a,ticket.ticket,6);assert.equal(result.reward.alreadyOwned,true);assert.deepEqual(result.reward.items,[]);assert.deepEqual(result.reward.consumedParts,[]);assert.equal(result.reward.assemblyReceiptId,null);assert.deepEqual(result.profile.inventory,before.inventory);assert.equal(x.inspect(db=>db.prepare('SELECT COUNT(*) AS n FROM galaxy_assemblies').get().n),0);
    x.at(a,GALAXY_PARTS[0]);assert.throws(()=>x.store.pickGalaxyPart(a,{partId:'12021',requestId:'existing-cap-pickup'}),{code:'GALAXY_ALREADY_ASSEMBLED'});
  }
});

test('a profile persist failure rolls back six-part consumption, cap insertion, assembly receipt and reward ticket together',async t=>{
  const x=await fixture(t),a=x.user();x.collect(a);const ticket=x.store.startReward(a,'assemble_no7');x.advance(ticket.minDurationMs);x.patch(a,p=>{p.revision=Number.MAX_SAFE_INTEGER;});const before=x.store.getProfile(a);
  assert.throws(()=>x.store.claimReward(a,ticket.ticket,6),{code:'REVISION_LIMIT'});assert.deepEqual(x.store.getProfile(a),before);assert.equal(x.store.getGalaxyParts(a).galaxy.complete,true);assert.equal(x.inspect(db=>db.prepare('SELECT COUNT(*) AS n FROM galaxy_assemblies').get().n),0);assert.equal(x.inspect(db=>db.prepare('SELECT claimed_at FROM reward_tickets WHERE token_hash=?').get(hashToken(ticket.ticket)).claimed_at),null);
  x.patch(a,p=>{p.revision=20;});const result=x.store.claimReward(a,ticket.ticket,6);assert.equal(result.reward.consumedParts.length,6);assert.equal(result.profile.inventory.caps.length,1);
});

test('a pickup nonce write failure cannot partially commit a profile item or a claim record',async t=>{
  const x=await fixture(t),a=x.user(),part=GALAXY_PARTS[0];x.at(a,part);const before=x.store.getProfile(a);x.inspect(db=>db.exec("CREATE TRIGGER galaxy_pickup_fail BEFORE INSERT ON galaxy_part_requests BEGIN SELECT RAISE(ABORT,'test pickup failure'); END;"));
  assert.throws(()=>x.store.pickGalaxyPart(a,{partId:part.id,requestId:'rollback-pickup-request'}),/test pickup failure/);assert.deepEqual(x.store.getProfile(a),before);assert.equal(x.inspect(db=>db.prepare('SELECT COUNT(*) AS n FROM galaxy_part_claims').get().n),0);assert.equal(x.store.getGalaxyParts(a).galaxy.parts[0].owned,0);
  x.inspect(db=>db.exec('DROP TRIGGER galaxy_pickup_fail'));assert.equal(x.store.pickGalaxyPart(a,{partId:part.id,requestId:'rollback-pickup-request'}).replayed,false);
});

test('parts, pickups and consumed state survive restarts and an old nonce cannot restore a consumed part',async t=>{
  const x=await fixture(t),a=x.user();for(const part of GALAXY_PARTS.slice(0,3))x.pick(a,part);x.reopen();assert.equal(x.store.getGalaxyParts(a).galaxy.parts.filter(part=>part.owned).length,3);for(const part of GALAXY_PARTS.slice(3))x.pick(a,part);x.at(a,GALAXY_RULES.assembly);const ticket=x.store.startReward(a,'assemble_no7');x.advance(ticket.minDurationMs);const complete=x.store.claimReward(a,ticket.ticket,6);x.reopen();assert.equal(x.store.getProfile(a).inventory.caps[0][0],'no7');assert.equal(x.store.getGalaxyParts(a).galaxy.parts.every(part=>part.consumed),true);
  const replay=x.store.pickGalaxyPart(a,{partId:'12021',requestId:'pickup-12021-0'});assert.equal(replay.replayed,true);assert.equal(replay.pickup.consumedAt,complete.reward.consumedParts.length?x.now():null);assert.equal(replay.profile.inventory.items.length,0);
});

test('migration recognizes actual legacy items without inventing acquisition times, rewriting profile JSON or granting the missing three',async t=>{
  const x=await fixture(t),a=x.user();x.patch(a,p=>{p.inventory.items=GALAXY_PARTS.slice(0,3).map(part=>[part.name,part.id]);p.progress={oldTask:9};});const bytes=x.inspect(db=>db.prepare('SELECT profile FROM users WHERE account=?').get(a).profile),state=x.store.getGalaxyParts(a);
  assert.equal(state.galaxy.parts.filter(part=>part.owned).length,3);assert.equal(state.galaxy.parts.filter(part=>part.origin==='legacy'&&part.acquiredAt===null).length,3);assert.equal(x.inspect(db=>db.prepare('SELECT profile FROM users WHERE account=?').get(a).profile),bytes);assert.equal(x.inspect(db=>db.prepare('SELECT COUNT(*) AS n FROM galaxy_part_requests').get().n),0);
  for(const part of GALAXY_PARTS.slice(3))x.pick(a,part);x.at(a,GALAXY_RULES.assembly);const ticket=x.store.startReward(a,'assemble_no7');x.advance(ticket.minDurationMs);const result=x.store.claimReward(a,ticket.ticket,6);assert.deepEqual(result.reward.consumedParts.map(part=>part.origin),['legacy','legacy','legacy','pickup','pickup','pickup']);assert.equal(result.profile.progress.oldTask,9);
});

test('assembled ownership cannot be recreated by removing an owned cap or by using a private visit pose',async t=>{
  const x=await fixture(t),a=x.user();x.collect(a);const ticket=x.store.startReward(a,'assemble_no7');x.advance(ticket.minDurationMs);x.store.claimReward(a,ticket.ticket,6);x.patch(a,p=>{p.inventory.caps=[];});assert.throws(()=>x.store.startReward(a,'assemble_no7'),{code:'GALAXY_ALREADY_ASSEMBLED'});
  const b=x.user('拜访状态');x.at(b,GALAXY_PARTS[0]);x.patch(b,p=>{p.visitOwner=a;});assert.throws(()=>x.store.pickGalaxyPart(b,{partId:'12021',requestId:'private-visit-pickup'}),{code:'GALAXY_SCENE_REQUIRED'});assert.equal(x.store.getGalaxyParts(b).galaxy.parts.some(part=>part.owned),false);
});

test('all six recorded anchors remain collectable at clamped ground positions with real receipts',async t=>{
  const x=await fixture(t),a=x.user();
  for(const part of GALAXY_PARTS){
    x.at(a,{...part,x:Math.min(970,part.x),y:Math.max(155,part.y)});
    const body={partId:part.id,requestId:'dream-route-'+part.id},result=x.store.pickGalaxyPart(a,body);
    const row=result.galaxy.parts.find(row=>row.id===part.id);
    assert.ok(row.claimed&&row.owned&&!row.consumed);assert.equal(result.pickup.partId,part.id);
    assert.equal(row.receiptId,result.pickup.id);assert.equal(row.receiptId,result.receiptId);
    assert.equal(result.profile.inventory.items.filter(item=>item[1]===part.id).length,1);
    assert.equal(x.store.pickGalaxyPart(a,body).receiptId,result.receiptId);
  }
  assert.ok(x.store.getGalaxyParts(a).galaxy.canAssemble);
});

async function routes(t){
  const ctx={sessionId:'on-trail'};let here;
  const x=await fixture(t,(who,q)=>who===a&&q?.sessionId===ctx.sessionId&&q.feet?here:null);
  const a=x.user(),routes=x.store.galaxyCatalog().trail;
  function enter(site,gear=true){
    here={feet:{x:site.x,y:site.y},scene:site.scene,server:x.store.getProfile(a).server,moving:false};
    x.at(a,{scene:site.scene,x:site.x-25,y:site.y-65});
    if(gear&&['inn','colaShip','spaceStation'].includes(site.scene)){
      const hat=site.scene==='spaceStation'?'space':'shark';
      x.patch(a,p=>{p.outfit.hat=hat;if(!p.inventory.caps.some(r=>r[0]===hat))p.inventory.caps.push([hat,'测试帽']);});
    }
    return here;
  }
  const send=(site,body={},session=ctx)=>x.store.pickGalaxyPart(a,{partId:site.id,requestId:'trail-pick-'+site.id,...body},session);
  return {a,x,routes,enter,send};
}

test('宝石大亨 · 六处分别领取，梦乡不能重复领取，组装后异地旧单不返还部件',async t=>{
  const {a,x,routes:trail,enter,send}=await routes(t);
  assert.deepEqual(trail.map(row=>[row.id,row.scene]),[['12024','gamehall'],['12025','coffee'],['12026','ranch'],
    ['12023','inn'],['12021','colaShip'],['12022','spaceStation']]);
  assert.deepEqual(x.store.getGalaxyParts(a).trail,trail);
  const wallet=x.store.getProfile(a).coins;
  for(const site of trail){
    const live=enter(site);live.moving=true; // spring finishes after the final location is acknowledged
    const result=send(site),part=GALAXY_PARTS.find(row=>row.id===site.id);
    assert.equal(result.replayed,false);assert.equal(result.pickup.partId,site.id);
    assert.equal(result.profile.coins,wallet);
    const repeat=x.pick(a,part,2);assert.equal(repeat.receiptId,result.receiptId);assert.equal(repeat.replayed,true);
    assert.equal(repeat.profile.inventory.items.filter(row=>row[1]===site.id).length,1);
    assert.equal(send(site).receiptId,result.receiptId);
  }
  x.reopen();assert.equal(x.store.getGalaxyParts(a).galaxy.canAssemble,true);
  x.at(a,GALAXY_RULES.assembly);
  const ticket=x.store.startReward(a,'assemble_no7');x.advance(ticket.minDurationMs);
  x.store.claimReward(a,ticket.ticket,6);
  const old=send(trail[0]);assert.ok(old.replayed&&old.galaxy.assembled);
  assert.ok(old.galaxy.parts.every(row=>!row.owned&&row.consumed));
  assert.equal(old.profile.inventory.caps.filter(r=>r[0]==='no7').length,1);
  enter(trail[0]);assert.throws(()=>send(trail[0],{requestId:'after-assembly'}),{code:'GALAXY_ALREADY_ASSEMBLED'});
});

test('宝石大亨 · 实时和落盘位置都在场才领，拒绝旧连接、访客、异站、串件、伪造数量、背包满',async t=>{
  const {a,x,routes:trail,enter,send}=await routes(t),site=trail[1],room=enter(site);
  assert.throws(()=>send(site,{},{}),{code:'GALAXY_SCENE_REQUIRED'});
  assert.throws(()=>send(site,{},{sessionId:'lost'}),{code:'GALAXY_SCENE_REQUIRED'});
  assert.throws(()=>send(trail[2]),{code:'GALAXY_SCENE_REQUIRED'});
  for(const [k,v] of [['server',20],['scene','10'],['owner','7654321'],['teamId',2]]){
    const prev=room[k];room[k]=v;assert.throws(()=>send(site),{code:'GALAXY_SCENE_REQUIRED'});room[k]=prev;
  }
  for(const k of ['scene','quantity','id','server','price','x','y','gear'])
    assert.throws(()=>send(site,{[k]:1}),{code:'UNKNOWN_FIELD'});
  room.feet.x+=site.radius+1;assert.throws(()=>send(site),{code:'GALAXY_TOO_FAR'});room.feet.x=site.x;
  x.patch(a,p=>{p.x+=site.radius+1;});assert.throws(()=>send(site),{code:'GALAXY_TOO_FAR'});
  enter(site);x.patch(a,p=>{p.inventory.items=Array.from({length:10000},()=>['材料','纸']);});
  assert.throws(()=>send(site),{code:'GALAXY_FULL'});
  assert.equal(x.store.getGalaxyParts(a).galaxy.parts.some(row=>row.claimed),false);
});

test('宝石大亨 · 水下、太空要有帽子并且戴上，旧编号有效，梦乡拾取后不会在这里再发',async t=>{
  const {a,x,routes:trail,enter,send}=await routes(t);
  for(const site of trail.slice(3)){
    const hat=site.scene==='spaceStation'?'10007':'10033';
    enter(site,false);
    x.patch(a,p=>{p.outfit.hat=hat;p.inventory.caps=[];});
    assert.throws(()=>send(site),{code:'GALAXY_GEAR'});
    x.patch(a,p=>{p.outfit.hat='default';p.inventory.caps.push([Number(hat),'旧帽']);});
    assert.throws(()=>send(site),{code:'GALAXY_GEAR'});
    x.patch(a,p=>{p.outfit.hat=Number(hat);});
    const original=x.pick(a,GALAXY_PARTS.find(r=>r.id===site.id));
    enter(site,false);const result=send(site);
    assert.equal(result.replayed,true);assert.equal(result.receiptId,original.receiptId);
  }
});
