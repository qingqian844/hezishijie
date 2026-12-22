import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {mkdtempSync,mkdirSync,rmSync} from 'node:fs';
import {join,resolve,sep} from 'node:path';
import {createDreamStore} from '../server/dream-store.mjs';
import {createMissionStore} from '../server/mission-store.mjs';
import {createSocialStore} from '../server/social-store.mjs';
import {DREAM_RULES as R,dreamCatalog} from '../server/dream-catalog.mjs';
import {MISSIONS,CITIZEN_LEVEL_XP} from '../server/mission-catalog.mjs';
import {ApiError} from '../server/auth.mjs';

// Real SQLite transactions. Production route integration is a root-owned task;
// this fixture deliberately does not claim to validate production HTTP wiring.
function fixture(t){
  const root=resolve('work/test-databases');mkdirSync(root,{recursive:true});const dir=mkdtempSync(join(root,'dream-')),filename=join(dir,'world.sqlite');
  let time=2000000000000,db,context,store,mission,social,hookFailure=false,id=1234560;
  function open(){
    db=new DatabaseSync(filename);db.exec('PRAGMA foreign_keys=ON; CREATE TABLE IF NOT EXISTS users(account TEXT PRIMARY KEY,profile TEXT NOT NULL,updated_at INTEGER NOT NULL) STRICT');
    const one=(sql,...args)=>db.prepare(sql).get(...args),run=(sql,...args)=>db.prepare(sql).run(...args);
    const transaction=fn=>{db.exec('BEGIN IMMEDIATE');try{const result=fn();db.exec('COMMIT');return result;}catch(error){db.exec('ROLLBACK');throw error;}};
    const requireProfile=account=>{const row=one('SELECT profile FROM users WHERE account=?',account);if(!row)throw new ApiError(404,'ACCOUNT_NOT_FOUND','账号不存在');return JSON.parse(row.profile);};
    const persist=p=>{p.revision=(requireProfile(p.account).revision||0)+1;run('UPDATE users SET profile=?,updated_at=? WHERE account=?',JSON.stringify(p),time,p.account);};
    context={db,one,run,transaction,now:()=>time,requireProfile,persist};mission=createMissionStore(context);social=createSocialStore(context);
    store=createDreamStore({...context,resolveVisit:social.resolveVisit,missionHooks:{specialAction(p,event){if(hookFailure)throw Error('hook failed');return mission.missionHooks.specialAction(p,event);}}});
  }
  open();
  function user(name='梦想盒子'){const account=String(++id),p={account,name,revision:0,coins:3000,bankCoins:0,scene:'home',inventory:{caps:[],transports:[],items:[],furniture:[],spirits:[],gems:[]},citizen:{xp:0,honor:0}};context.run('INSERT INTO users VALUES(?,?,?)',account,JSON.stringify(p),time);return account;}
  function befriend(a,b){const request=social.requestFriend(a,b);const id=request.request?.id||social.getFriends(b).incoming[0].id;social.respondFriend(b,id,'accept');}
  function setMission(account,index=1){const m=MISSIONS.find(row=>row.id==='1003'),p=context.requireProfile(account);p.citizen={xp:CITIZEN_LEVEL_XP[m.level-1],honor:0};context.persist(p);
    const data={version:1,activeId:'1003',step:index,dialogueIndex:0,points:{},claimed:['1001','1002'],acceptedAt:time,readyAt:null,tutorial:{moved:false,changedScene:false,acknowledged:false}};
    context.run('INSERT INTO mission_progress VALUES(?,?,?) ON CONFLICT(account) DO UPDATE SET data=excluded.data',account,JSON.stringify(data),time);
  }
  t.after(()=>{if(db?.isOpen)db.close();const target=resolve(dir);assert.ok(target.startsWith(root+sep));rmSync(target,{recursive:true,force:true});});
  return {get store(){return store;},get context(){return context;},get mission(){return mission;},get social(){return social;},user,befriend,setMission,advance:ms=>time+=ms,failHook:value=>hookFailure=value,reopen(){db.close();open();},time:()=>time};
}
const plant=(x,a,text='希望大家每天都开心')=>x.store.dreamAction(a,{action:'plant',text,confirmed:true});

test('catalog separates observed UI/source seed from reconstructed growth and never promises original economic rates',()=>{
  const c=dreamCatalog();assert.equal(c.source.seed.id,'12140');assert.equal(c.source.seed.originalShopPrice,50);assert.equal(c.rules.firstPlantCost,0);assert.equal(c.rules.maxTextLength,50);assert.match(c.source.confirmation,/不能修改/);assert.ok(c.rules.reconstructed.length>=4);assert.match(c.ruleNotice,/重建/);
});
test('plant requires confirmation, validates unicode 50-character text, persists once and does not mint coins/items',t=>{
  const x=fixture(t),a=x.user();assert.equal(x.store.getDream(a).dream.planted,false);
  assert.throws(()=>x.store.dreamAction(a,{action:'plant',text:'小梦想'}),{code:'DREAM_CONFIRMATION'});
  for(const text of ['', ' '.repeat(8),'梦'.repeat(51),'你好\u0000'])assert.throws(()=>plant(x,a,text),{code:'INVALID_DREAM_TEXT'});
  const result=plant(x,a,'🌱'.repeat(50));assert.equal(Array.from(result.dream.text).length,50);assert.equal(result.dream.height,0);assert.equal(result.dream.stage.id,'seed');assert.equal(result.profile.coins,3000);assert.equal(result.profile.inventory.items.length,0);
  assert.throws(()=>plant(x,a,'修改梦想'),{code:'DREAM_ALREADY_PLANTED'});x.reopen();assert.equal(x.store.getDream(a).dream.text,'🌱'.repeat(50));
});
test('client account/owner/height/reward/inventory/event injection is rejected rather than ignored',t=>{
  const x=fixture(t),a=x.user(),b=x.user('其他盒子');
  for(const extra of [{account:b},{owner:b},{height:1000},{coins:99999},{reward:20},{event:'dreamSow'},{inventory:[]}])assert.throws(()=>x.store.dreamAction(a,{action:'plant',text:'梦想',confirmed:true,...extra}),{code:'UNKNOWN_FIELD'});
  assert.throws(()=>x.store.dreamAction(a,{action:'anything'}),{code:'INVALID_DREAM_ACTION'});assert.equal(x.store.getDream(a).dream.planted,false);assert.equal(x.store.getDream(b).dream.planted,false);
});
test('dreams are private to owner and accepted friends; blocking immediately revokes view and care',t=>{
  const x=fixture(t),a=x.user(),b=x.user('好友盒子'),c=x.user('陌生盒子');plant(x,b);
  assert.throws(()=>x.store.getDream(a,b),{code:'VISIT_FORBIDDEN'});assert.throws(()=>x.store.dreamAction(a,{action:'water',owner:b}),{code:'VISIT_FORBIDDEN'});
  x.befriend(a,b);const view=x.store.getDream(a,b);assert.equal(view.dream.owner.account,b);assert.equal(view.profile.account,a);assert.equal(view.dream.viewer.canPlant,false);assert.equal(view.dream.viewer.canWater,true);assert.ok(!Object.hasOwn(view.dream.owner,'coins'));
  x.social.blockFriend(b,a);assert.throws(()=>x.store.getDream(a,b),{code:'VISIT_FORBIDDEN'});assert.throws(()=>x.store.getDream(c,b),{code:'VISIT_FORBIDDEN'});
});
test('watering a friend advances only that vine once per UTC day; own watering fails and no currency is granted',t=>{
  const x=fixture(t),a=x.user(),b=x.user('好友盒子');x.befriend(a,b);plant(x,a);plant(x,b);
  assert.throws(()=>x.store.dreamAction(a,{action:'water',owner:a}),{code:'DREAM_WATER_OTHER'});
  const before=x.context.requireProfile(a).coins,result=x.store.dreamAction(a,{action:'water',owner:b});assert.equal(result.dream.height,1);assert.equal(result.dream.totalWater,1);assert.equal(result.dream.viewer.wateredToday,true);assert.equal(result.profile.coins,before);assert.equal(x.store.getDream(a).dream.height,0);
  assert.throws(()=>x.store.dreamAction(a,{action:'water',owner:b}),{code:'DREAM_ALREADY_WATERED'});x.advance(86400000);assert.equal(x.store.dreamAction(a,{action:'water',owner:b}).dream.height,2);
});
test('bubble timing, identity, expiration, replay and daily cap are decided on the server',t=>{
  const x=fixture(t),a=x.user();plant(x,a);assert.equal(x.store.getDream(a).dream.bubble,null);
  assert.throws(()=>x.store.dreamAction(a,{action:'pop',bubbleId:'fabricated'}),{code:'DREAM_BUBBLE_GONE'});
  for(let n=0;n<R.maxPopsPerOwnerPerUtcDay;n++){
    x.advance(R.bubbleIntervalMs);const bubble=x.store.getDream(a).dream.bubble;assert.ok(bubble?.id);const result=x.store.dreamAction(a,{action:'pop',bubbleId:bubble.id});assert.equal(result.dreamValueEarned,[4,5,3,4,5][n]);assert.equal(result.dream.viewer.dreamValue,[4,9,12,16,21][n]);assert.equal(result.dream.height,n+1);
    assert.throws(()=>x.store.dreamAction(a,{action:'pop',bubbleId:bubble.id}),{code:'DREAM_BUBBLE_GONE'});
  }
  x.advance(R.bubbleIntervalMs);assert.equal(x.store.getDream(a).dream.bubble,null);assert.equal(x.store.getDream(a).dream.popsRemaining,0);
  assert.equal(x.store.getDream(a).dream.nextBubbleAt,x.store.getDream(a).dream.resetAt);
  x.advance(86400000);const old=x.store.getDream(a).dream.bubble;x.advance(R.bubbleLifetimeMs);assert.throws(()=>x.store.dreamAction(a,{action:'pop',bubbleId:old.id}),{code:'DREAM_BUBBLE_GONE'});assert.notEqual(x.store.getDream(a).dream.bubble.id,old.id);
});
test('friend pops grow the host vine and persist the actor dream value, without exposing either private profile',t=>{
  const x=fixture(t),a=x.user(),b=x.user('好友盒子');x.befriend(a,b);plant(x,b);x.advance(R.bubbleIntervalMs);const bubble=x.store.getDream(a,b).dream.bubble;
  const result=x.store.dreamAction(a,{action:'pop',owner:b,bubbleId:bubble.id});assert.equal(result.profile.account,a);assert.equal(result.dream.height,1);assert.equal(result.dream.viewer.dreamValue,4);assert.equal(result.dreamValueEarned,4);assert.equal(result.dream.heightMetres,0.1);assert.equal(x.store.getDream(a).dream.planted,false);assert.equal(x.store.getDream(b).dream.viewer.dreamValue,0);x.reopen();assert.equal(x.store.getDream(a).dream.viewer.dreamValue,4);
});
test('only validated plant/water operations advance original task 1003; rewards remain in claim transaction',t=>{
  const x=fixture(t),a=x.user(),b=x.user('好友盒子');x.befriend(a,b);plant(x,b);x.setMission(a,1);
  plant(x,a);assert.equal(x.mission.getMissions(a).missions.active.stepIndex,2);assert.equal(x.context.requireProfile(a).coins,3000);
  x.store.dreamAction(a,{action:'water',owner:b});const progress=x.mission.getMissions(a);assert.equal(progress.missions.active.status,'ready');assert.equal(progress.profile.coins,3000);
  const claim=x.mission.missionAction(a,{action:'claim',missionId:'1003'});assert.equal(claim.profile.coins,3040);assert.equal(claim.reward.honor,400);assert.throws(()=>x.mission.missionAction(a,{action:'claim',missionId:'1003'}),{code:'MISSION_ALREADY_CLAIMED'});
});
test('reopening an already planted dream satisfies source task, but inspect before planting does not',t=>{
  const x=fixture(t),a=x.user();assert.throws(()=>x.store.dreamAction(a,{action:'inspect'}),{code:'DREAM_NOT_PLANTED'});plant(x,a);x.setMission(a,1);
  x.store.dreamAction(a,{action:'inspect'});assert.equal(x.mission.getMissions(a).missions.active.stepIndex,2);x.store.dreamAction(a,{action:'inspect'});assert.equal(x.mission.getMissions(a).missions.active.stepIndex,2);
});
test('hook failure rolls back plant/height/receipts/profile atomically; retry remains valid',t=>{
  const x=fixture(t),a=x.user(),b=x.user('好友盒子');x.befriend(a,b);plant(x,b);x.failHook(true);
  assert.throws(()=>plant(x,a),/hook failed/);assert.equal(x.store.getDream(a).dream.planted,false);assert.equal(x.context.one("SELECT count(*) AS n FROM dream_receipts WHERE actor=? AND kind='plant'",a).n,0);
  assert.throws(()=>x.store.dreamAction(a,{action:'water',owner:b}),/hook failed/);assert.equal(x.store.getDream(b).dream.height,0);x.failHook(false);assert.equal(x.store.dreamAction(a,{action:'water',owner:b}).dream.height,1);
});

test('dream list returns five accepted, planted and unblocked friends per page, not profiles, bubbles or strangers',t=>{
  const x=fixture(t),mine=x.user('小芽'),people=[];
  const stranger=x.user('还没通过');plant(x,stranger);x.social.requestFriend(stranger,mine);
  const empty=x.user('空盆');x.befriend(empty,mine);
  const hidden=x.user('不再拜访');x.befriend(hidden,mine);plant(x,hidden);x.social.blockFriend(hidden,mine);
  for(let i=0;i<7;i++){
    const other=x.user('朋友'+i);
    if(i%2)x.befriend(other,mine);else x.befriend(mine,other);
    const text=i===0?'我爱 <花园> 🌷':'梦想 '+i;
    plant(x,other,text);people.push({account:other,name:'朋友'+i,text});
  }
  x.advance(R.bubbleIntervalMs*2);
  const before=x.context.one('SELECT total_changes() AS n').n;
  const page=x.store.dreamFriends(mine),last=x.store.dreamFriends(mine,2);
  assert.equal(page.page,1);assert.equal(page.hasNext,true);
  assert.equal(last.hasNext,false);
  assert.deepEqual(JSON.parse(JSON.stringify([...page.friends,...last.friends])),people);
  assert.deepEqual(x.store.dreamFriends(mine,1,people[2].account).friends.map(p=>p.account),
    people.filter((_,i)=>i!==2).slice(0,5).map(p=>p.account));
  assert.equal(x.store.dreamFriends(mine,3).friends.length,0);
  assert.equal(x.context.one('SELECT total_changes() AS n').n,before);
  assert.equal(x.context.one("SELECT count(*) AS n FROM dream_gardens WHERE json_extract(data,'$.bubble') IS NOT NULL").n,0);
  for(const page of [-1,0,1.2,'2',1001])assert.throws(()=>x.store.dreamFriends(mine,page),{code:'DREAM_PAGE'});
  assert.throws(()=>x.store.dreamFriends(mine,1,'not-an-account'),{code:'INVALID_ACCOUNT'});
  // Even an inconsistent older database retaining both directions of blocks is filtered.
  x.context.run('INSERT INTO social_blocks VALUES(?,?,?)',mine,people[0].account,x.time());
  x.context.run('INSERT INTO social_blocks VALUES(?,?,?)',people[1].account,mine,x.time());
  const filtered=x.store.dreamFriends(mine);
  assert.deepEqual(filtered.friends.map(p=>p.name),people.slice(2).map(p=>p.name));
  assert.equal(filtered.hasNext,false);
  x.social.removeFriend(mine,people[2].account);
  assert.equal(x.store.dreamFriends(mine).friends.length,4);
});

test('popping reports only the dream value that actually fits and keeps the garden growth unit compatible',t=>{
  const x=fixture(t),a=x.user(),b=x.user('花花');x.befriend(a,b);plant(x,a);plant(x,b);
  x.context.run("UPDATE dream_gardens SET data=json_set(data,'$.height',67,'$.dreamValue',999999) WHERE account=?",a);
  assert.equal(x.store.getDream(a).dream.heightMetres,6.7);
  x.advance(R.bubbleIntervalMs);const bubble=x.store.getDream(a,b).dream.bubble;
  const body={action:'pop',owner:b,bubbleId:bubble.id};
  assert.throws(()=>x.store.dreamAction(a,{...body,dreamValueEarned:900}),{code:'UNKNOWN_FIELD'});
  const receipt=x.store.dreamAction(a,body);
  assert.equal(receipt.dreamValueEarned,1);
  assert.equal(receipt.dream.viewer.dreamValue,1000000);
  assert.equal(receipt.profile.coins,3000);
  assert.throws(()=>x.store.dreamAction(a,body),{code:'DREAM_BUBBLE_GONE'});
  x.advance(R.bubbleIntervalMs);
  const blocked=x.store.getDream(a,b).dream;
  assert.equal(blocked.viewer.popLimit.reason,'friend');assert.equal(blocked.bubble,null);
  const available=x.store.getDream(b).dream.bubble;
  assert.throws(()=>x.store.dreamAction(a,{...body,bubbleId:available.id}),{code:'DREAM_FRIEND_LIMIT'});
  x.advance(blocked.viewer.popLimit.resetAt-x.time());
  const second=x.store.getDream(a,b).dream.bubble;
  assert.equal(x.store.dreamAction(a,{...body,bubbleId:second.id}).dreamValueEarned,0);
  x.reopen();assert.equal(x.store.getDream(b).dream.heightMetres,0.2);
});

test('扎三次自家泡泡后可兑换梦想帽，成长不倒退，单据和帽子跨重启各保留一次',t=>{
  const x=fixture(t),a=x.user();plant(x,a);
  const catalog=dreamCatalog(),args={action:'exchange',itemId:'10239',requestId:'dream-exchange-once',cost:12,confirmed:true};
  assert.equal(catalog.wings.length,4);assert.equal(catalog.wingRules.reconstructed,true);
  assert.throws(()=>x.store.dreamAction(a,args),{code:'DREAM_POINTS_REQUIRED'});
  for(const n of [4,5,3]){
    x.advance(R.bubbleIntervalMs);
    const bubble=x.store.getDream(a).dream.bubble;
    const pop=x.store.dreamAction(a,{action:'pop',bubbleId:bubble.id});
    assert.equal(pop.dreamValueEarned,n);
  }
  const pre=x.store.getDream(a);assert.equal(pre.dream.viewer.dreamValue,12);
  for(const [extras,code] of [[{owner:a},'UNKNOWN_FIELD'],[{cost:1},'DREAM_WING_QUOTE'],[{confirmed:false},'DREAM_WING_QUOTE'],
    [{itemId:'102390'},'DREAM_WING_ITEM'],[{requestId:0},'INVALID_REQUEST_ID'],[{coins:1},'UNKNOWN_FIELD'],[{count:2},'UNKNOWN_FIELD']])
    assert.throws(()=>x.store.dreamAction(a,{...args,...extras}),{code});
  assert.deepEqual(x.store.getDream(a),pre);
  const first=x.store.dreamAction(a,args);assert.equal(first.replayed,false);assert.ok(first.receiptId);
  assert.equal(first.dream.viewer.dreamValue,0);assert.deepEqual(first.dream.viewer.exchanged,['10239']);
  assert.equal(first.dream.height,pre.dream.height);assert.equal(first.dream.text,pre.dream.text);
  assert.equal(first.dream.totalPopped,3);assert.equal(first.profile.coins,pre.profile.coins);
  assert.deepEqual(first.profile.inventory.caps,[['10239','梦想帽',0,'Infinity']]);
  x.reopen();
  const replay=x.store.dreamAction(a,args);
  assert.equal(replay.replayed,true);assert.equal(first.receiptId,replay.receiptId);assert.deepEqual(first.profile,replay.profile);
  assert.throws(()=>x.store.dreamAction(a,{...args,requestId:'other-order-request'}),{code:'DREAM_WING_OWNED'});
  assert.throws(()=>x.store.dreamAction(a,{...args,itemId:'10015',cost:24}),{code:'DREAM_REQUEST_CONFLICT'});
  assert.equal(x.context.one('SELECT count(*) n FROM dream_exchanges').n,1);
});

test('兑换拒绝非自家、已有、托管和满背包状态；失败时不扣梦想值，同一请求可以重试',t=>{
  const x=fixture(t),a=x.user(),b=x.user('邻居');x.befriend(a,b);plant(x,a);plant(x,b);
  const {db,run,one,persist,requireProfile}=x.context;
  run("UPDATE dream_gardens SET data=json_set(data,'$.dreamValue',200) WHERE account=?",a);
  const args={action:'exchange',itemId:'10015',cost:24,requestId:'wing-confirm-once',confirmed:true};
  for(const [patch,code] of [[{scene:'1'},'DREAM_HOME_ONLY'],[{visitOwner:b},'DREAM_HOME_ONLY'],
    [{inventory:{caps:[['10015','天使之翼']]}},'DREAM_WING_OWNED'],
    [{inventory:{caps:Array(10000).fill(['other','帽子'])}},'BAG_FULL']]){
    const p=requireProfile(a);persist({...p,...patch});
    assert.throws(()=>x.store.dreamAction(a,args),{code});
    persist(p);
    assert.equal(x.store.getDream(a).dream.viewer.dreamValue,200);
  }
  const blocked=createDreamStore({...x.context,isItemReserved:(who,id)=>who===a&&id===args.itemId});
  assert.throws(()=>blocked.dreamAction(a,args),{code:'DREAM_WING_OWNED'});
  const before=x.store.getDream(a);db.exec("CREATE TRIGGER refuse BEFORE UPDATE ON users BEGIN SELECT RAISE(ABORT,'write failure');END;");
  assert.throws(()=>x.store.dreamAction(a,args),/write failure/);
  assert.deepEqual(x.store.getDream(a),before);
  assert.equal(one("SELECT count(*) n FROM dream_receipts WHERE kind='wing'").n,0);
  assert.equal(one("SELECT count(*) n FROM dream_exchanges").n,0);db.exec('DROP TRIGGER refuse');
  for(const {id,cost} of dreamCatalog().wings){
    const r=x.store.dreamAction(a,{...args,itemId:id,cost,requestId:id===args.itemId?args.requestId:'reward-for-'+id});
    assert.equal(r.exchange.itemId,id);assert.equal(r.exchange.cost,cost);
  }
  assert.equal(x.store.getDream(a).dream.viewer.dreamValue,64);
  assert.deepEqual(x.store.getDream(b,a).dream.viewer.exchanged,[]);
  assert.equal(x.store.getDream(b,a).dream.viewer.dreamValue,0);
  assert.equal(requireProfile(a).inventory.caps.length,4);
});

test('好友浇到上限时清理旧的单颗泡泡，离开实时院子后不显示成熟泡泡或倒计时',t=>{
  const x=fixture(t),a=x.user(),b=x.user('青藤');x.befriend(a,b);plant(x,a);
  x.context.run("UPDATE dream_gardens SET data=json_set(data,'$.height',?) WHERE account=?",R.maxHeight-R.waterHeight,a);
  x.advance(R.bubbleIntervalMs);
  const bubble={id:'old-cloud',createdAt:x.time(),expiresAt:x.time()+R.bubbleLifetimeMs};
  x.context.run("UPDATE dream_gardens SET data=json_set(data,'$.bubble',json(?)) WHERE account=?",JSON.stringify(bubble),a);
  assert.equal(x.store.getDream(b,a).dream.harvest.blocked,'room');
  assert.equal(x.store.getDream(a).dream.nextBubbleAt,null);
  const result=x.store.dreamAction(b,{action:'water',owner:a});
  const check=d=>{
    assert.equal(d.harvest.slots.length,6);assert.ok(d.harvest.slots.every(f=>!f.id));
    assert.equal(d.height,R.maxHeight);assert.equal(d.nextBubbleAt,null);assert.equal(d.bubble,null);
    assert.equal(d.viewer.canPop,false);assert.equal(d.viewer.canWater,false);assert.equal(d.popsRemaining,0);
  };
  check(result.dream);
  x.context.run("UPDATE dream_gardens SET data=json_set(data,'$.bubble',json(?),'$.nextBubbleAt',?) WHERE account=?",JSON.stringify(bubble),x.time(),a);
  x.reopen();check(x.store.getDream(a).dream);check(x.store.getDream(b,a).dream);
  const saved=JSON.parse(x.context.one('SELECT data FROM dream_gardens WHERE account=?',a).data);
  assert.equal(saved.bubble,null);assert.equal(saved.nextBubbleAt,null);
  assert.throws(()=>x.store.dreamAction(a,{action:'pop',bubbleId:bubble.id}),{code:'DREAM_EVENT_ROOM'});
  assert.equal(x.store.getDream(a).dream.viewer.dreamValue,0);
});
test('梦想泡泡日限后的最早时刻不早于重置或上一颗的间隔，主人和好友共用次数',t=>{
  const x=fixture(t),a=x.user(),b=x.user('小雨');x.befriend(a,b);
  const reset=(Math.floor(x.time()/86400000)+2)*86400000;
  x.advance(reset-x.time()-R.bubbleIntervalMs*R.maxPopsPerOwnerPerUtcDay-15000);
  plant(x,a);
  for(let i=0;i<R.maxPopsPerOwnerPerUtcDay;i++){
    x.advance(R.bubbleIntervalMs);
    const d=x.store.getDream(a).dream;
    assert.equal(d.resetAt,reset);assert.equal(d.popsRemaining,R.maxPopsPerOwnerPerUtcDay-i);
    x.store.dreamAction(i===1?b:a,{action:'pop',owner:a,bubbleId:d.bubble.id});
  }
  const next=x.time()+R.bubbleIntervalMs;
  assert.equal(x.store.getDream(a).dream.nextBubbleAt,next);
  assert.equal(x.store.getDream(b,a).dream.viewer.popLimit.reason,'friend');
  x.advance(reset-x.time());assert.equal(x.store.getDream(a).dream.popsRemaining,R.maxPopsPerOwnerPerUtcDay);
  assert.equal(x.store.getDream(b,a).dream.bubble,null);
  x.advance(next-x.time());
  assert.ok(x.store.getDream(a).dream.bubble);
});
