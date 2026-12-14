import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {randomUUID} from 'node:crypto';
import {mkdirSync,mkdtempSync,rmSync} from 'node:fs';
import {join,resolve,sep} from 'node:path';
import {createStore} from '../server/store.mjs';
import {ApiError,hashPassword} from '../server/auth.mjs';
import {createOathStore} from '../server/oath-store.mjs';
import {OATH_RULES as R,oathCatalog,oathProtectedUntil} from '../server/oath-catalog.mjs';
import {MISSION_BY_ID} from '../server/mission-catalog.mjs';

let passwordHash;
function assertPersistedProfile(raw,exported){
  const {movementSpeed,...persisted}=exported;
  assert.equal(movementSpeed,100,'this non-transport profile exports the derived walking speed');
  assert.equal(Object.hasOwn(raw,'movementSpeed'),false,'derived movement speed must not enter the saved profile JSON');
  assert.deepEqual(raw,persisted,'all persisted profile fields must match the exported profile');
}
function readWithoutWrites(x,read){
  const marker=()=>x.inspect(db=>({changes:db.prepare('SELECT total_changes() AS n').get().n,dataVersion:db.prepare('PRAGMA data_version').get().data_version}));
  const snapshot=x.snapshot(),before=marker(),result=read();
  assert.equal(x.snapshot(),snapshot,'profile reads must preserve every saved account and oath ledger row');
  assert.deepEqual(marker(),before,'profile reads must not write through either SQLite connection, including unchanged values');
  return result;
}
async function fixture(t){
  const root=resolve('work/test-databases');mkdirSync(root,{recursive:true});const dir=mkdtempSync(join(root,'oath-')),filename=join(dir,'world.sqlite');
  let time=Date.UTC(2026,0,31,12,34,56,789),accountNo=7430000;const store=createStore({filename,now:()=>time,accountNumber:()=>String(++accountNo)}),connections=[];let instance;
  passwordHash??=await hashPassword('oath-fixture-private-12345');
  const hooks=[];let hookFailure=false;
  function open(){
    const db=new DatabaseSync(filename,{timeout:5000});db.exec('PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL;');connections.push(db);
    const one=(sql,...args)=>db.prepare(sql).get(...args),run=(sql,...args)=>db.prepare(sql).run(...args),requireProfile=account=>{
      const row=one('SELECT profile FROM users WHERE account=?',account);if(!row)throw new ApiError(404,'ACCOUNT_NOT_FOUND','账号不存在');return JSON.parse(row.profile);
    },transaction=fn=>{db.exec('BEGIN IMMEDIATE');try{const result=fn();db.exec('COMMIT');return result;}catch(error){db.exec('ROLLBACK');throw error;}};
    function persist(profile){for(const key of ['coins','bankCoins'])if(!Number.isSafeInteger(profile[key])||profile[key]<0||profile[key]>1000000000)throw new ApiError(400,'BALANCE_LIMIT','余额上限');const current=one("SELECT json_extract(profile,'$.revision') AS revision FROM users WHERE account=?",profile.account).revision??0;if(current>=Number.MAX_SAFE_INTEGER)throw new ApiError(409,'REVISION_LIMIT','版本上限');profile.revision=current+1;run('UPDATE users SET profile=?,updated_at=? WHERE account=?',JSON.stringify(profile),time,profile.account);}
    const module=createOathStore({db,one,run,transaction,now:()=>time,requireProfile,persist,missionHooks:{specialAction:(profile,payload)=>{
      const formation=one('SELECT * FROM oath_formations WHERE id=?',payload.receiptId),members=db.prepare('SELECT account FROM oath_group_members WHERE group_id=? AND left_at IS NULL ORDER BY slot').all(formation.group_id).map(row=>row.account);
      assert.equal(payload.action,'oath');assert.equal(payload.success,true);assert.ok(members.includes(profile.account));assert.ok(members.includes(payload.targetAccount));assert.notEqual(profile.account,payload.targetAccount);assert.equal(members.length,3);
      assert.equal(one('SELECT action FROM oath_action_receipts WHERE id=?',payload.receiptId).action,'form');if(hookFailure)throw Error('injected oath mission failure');hooks.push({account:profile.account,...payload});
    }}});return {module,db};
  }
  instance=open();
  function user(name='结义盒子'){const account=store.createUser({name,passwordHash}).account;store.savePosition(account,{scene:'ranch',x:800,y:450});return account;}
  function friends(a,b){const request=store.requestFriend(a,b).request;store.respondFriend(b,request.id,'accept');}
  function mesh(accounts){for(let i=0;i<accounts.length;i++)for(let j=i+1;j<accounts.length;j++)friends(accounts[i],accounts[j]);}
  const act=(account,body,requestId=randomUUID())=>instance.module.oathAction(account,{...body,requestId});
  function prepare(accounts){mesh(accounts);const lobbyId=act(accounts[0],{action:'create'}).oath.lobby.id;for(const account of accounts.slice(1)){const invitationId=act(accounts[0],{action:'invite',lobbyId,recipient:account}).receipt.invitationId;act(account,{action:'join',invitationId});}return lobbyId;}
  function form(accounts){const lobbyId=prepare(accounts);for(const account of accounts)act(account,{action:'ready',lobbyId});return act(accounts[2],{action:'form',lobbyId});}
  const inspect=fn=>fn(instance.db);
  function patch(account,fn){inspect(db=>{const p=JSON.parse(db.prepare('SELECT profile FROM users WHERE account=?').get(account).profile);fn(p);db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(p),account);});}
  const tables=['users','oath_lobbies','oath_lobby_members','oath_invitations','oath_groups','oath_group_members','oath_action_receipts','oath_formations','oath_token_purchases','oath_dissolutions','oath_titles','oath_versions','oath_experience_gifts'];
  const snapshot=()=>inspect(db=>JSON.stringify(tables.map(table=>[table,db.prepare(`SELECT * FROM ${table} ORDER BY rowid`).all()])));
  function reopen(){instance.db.close();connections.splice(connections.indexOf(instance.db),1);instance=open();return instance.module;}
  t.after(()=>{for(const db of connections)db.close();store.close();const target=resolve(dir);assert.ok(target.startsWith(root+sep));rmSync(target,{recursive:true,force:true});});
  return {store,get oath(){return instance.module;},user,friends,mesh,act,prepare,form,inspect,patch,snapshot,reopen,open,now:()=>time,advance:ms=>time+=ms,setTime:value=>time=value,hooks,failHook:value=>hookFailure=value};
}

test('oath rules separate visible source facts from local sharing terms and use calendar-month protection',()=>{
  assert.equal(oathCatalog().rules,R);assert.deepEqual([R.members,R.waitMs,R.protectionMonths,R.token.id,R.token.price,R.token.currency],[3,30000,3,'12129',5000,'coins']);assert.equal(R.experienceSharingAvailable,true);assert.equal(R.friendRewardsAvailable,true);assert.equal(R.experiencePerLevel,25);assert.equal(R.source.originalTitleIdRecovered,false);assert.equal(R.source.tokenPaymentObserved,false);
  assert.equal(oathProtectedUntil(Date.UTC(2026,0,31,12,34,56,789)),Date.UTC(2026,3,30,12,34,56,789));assert.equal(oathProtectedUntil(Date.UTC(2023,10,30)),Date.UTC(2024,1,29));assert.equal(oathProtectedUntil(Date.UTC(2024,10,30)),Date.UTC(2025,1,28));assert.throws(()=>oathProtectedUntil(-1),RangeError);
});

test('fresh state has no fake participants, items or title and accepted ranch friends alone become candidates',async t=>{
  const x=await fixture(t),a=x.user('主人'),b=x.user('好友'),c=x.user('申请中'),d=x.user('异地好友'),e=x.user('其他站台');x.friends(a,b);x.store.requestFriend(a,c);x.friends(a,d);x.friends(a,e);x.patch(d,p=>{p.scene='station';});x.patch(e,p=>{p.server=2;});
  const {before,r}=readWithoutWrites(x,()=>({before:x.store.getProfile(a),r:x.oath.getOaths(a)}));assertPersistedProfile(r.profile,before);assert.equal(r.oath.group,null);assert.equal(r.oath.lobby,null);assert.deepEqual(r.oath.invitations,[]);assert.equal(r.oath.tokenOwned,0);assert.deepEqual(r.oath.candidates.map(p=>p.account),[b]);assert.equal(r.profile.oath,undefined);assert.deepEqual(r.profile.inventory.items,[]);assert.equal(r.oath.revision,0);
});

test('invites require real accepted unblocked mutual friends in the same server and ranch',async t=>{
  const x=await fixture(t),a=x.user(),b=x.user('好友'),c=x.user('未加好友');const lobbyId=x.act(a,{action:'create'}).receipt.lobbyId;
  for(const recipient of [a,b,c]){const before=x.snapshot();assert.throws(()=>x.act(a,{action:'invite',lobbyId,recipient}),{code:recipient===a?'OATH_LOBBY_BUSY':'OATH_FRIENDS_REQUIRED'});assert.equal(x.snapshot(),before);}
  x.store.requestFriend(a,b);assert.throws(()=>x.act(a,{action:'invite',lobbyId,recipient:b}),{code:'OATH_FRIENDS_REQUIRED'});const pending=x.store.getFriends(b).incoming[0];x.store.respondFriend(b,pending.id,'accept');
  x.patch(b,p=>{p.server=2;});assert.throws(()=>x.act(a,{action:'invite',lobbyId,recipient:b}),{code:'OATH_SCENE_REQUIRED'});x.patch(b,p=>{p.server=1;p.scene='coffee2';});assert.throws(()=>x.act(a,{action:'invite',lobbyId,recipient:b}),{code:'OATH_SCENE_REQUIRED'});x.patch(b,p=>{p.scene='ranch';});
  const invitationId=x.act(a,{action:'invite',lobbyId,recipient:b}).receipt.invitationId;x.store.blockFriend(b,a);assert.throws(()=>x.act(b,{action:'join',invitationId}),{code:'OATH_FRIENDS_REQUIRED'});
});

test('two pending invitations reserve remaining slots and invitees see only their own invitation host',async t=>{
  const x=await fixture(t),a=x.user('发起人'),b=x.user('受邀乙'),c=x.user('受邀丙'),d=x.user('第四人');x.mesh([a,b,c,d]);const lobbyId=x.act(a,{action:'create'}).receipt.lobbyId;
  const one=x.act(a,{action:'invite',lobbyId,recipient:b}),two=x.act(a,{action:'invite',lobbyId,recipient:c});assert.equal(two.oath.lobby.canInvite,false);assert.equal(two.oath.lobby.members.length,1);
  assert.throws(()=>x.act(a,{action:'invite',lobbyId,recipient:d}),{code:'OATH_LOBBY_FULL'});const view=x.oath.getOaths(b);assert.equal(view.oath.lobby,null);assert.equal(view.oath.invitations.length,1);assert.equal(view.oath.invitations[0].id,one.receipt.invitationId);assert.equal(view.oath.invitations[0].host.account,a);assert.equal(view.oath.invitations[0].members,undefined);assert.deepEqual(x.oath.getOaths(d).oath.invitations,[]);
  const before=x.snapshot();assert.throws(()=>x.act(d,{action:'join',invitationId:one.receipt.invitationId}),{code:'OATH_INVITATION_FORBIDDEN'});assert.equal(x.snapshot(),before);
});

test('stable nonces replay current state without notifying or mutating, and cannot change actions or targets',async t=>{
  const x=await fixture(t),a=x.user(),b=x.user('好友'),c=x.user('另一个好友');x.mesh([a,b,c]);const requestId='oath-create-request',first=x.act(a,{action:'create'},requestId),before=x.snapshot();x.patch(a,p=>{p.scene='coffee2';});
  const moved=x.snapshot(),replay=x.act(a,{action:'create'},requestId);assert.equal(replay.replayed,true);assert.equal(replay.receipt.id,first.receipt.id);assert.deepEqual(replay.notifyAccounts,[]);assert.equal(x.snapshot(),moved);assert.equal(replay.profile.scene,'coffee2');
  assert.throws(()=>x.act(a,{action:'ready',lobbyId:first.receipt.lobbyId},requestId),{code:'OATH_REQUEST_CONFLICT'});x.patch(a,p=>{p.scene='ranch';});
  const invited=x.act(a,{action:'invite',lobbyId:first.receipt.lobbyId,recipient:b},'oath-invite-request');assert.throws(()=>x.act(a,{action:'invite',lobbyId:first.receipt.lobbyId,recipient:c},'oath-invite-request'),{code:'OATH_REQUEST_CONFLICT'});assert.equal(x.act(a,{action:'invite',lobbyId:first.receipt.lobbyId,recipient:b},'oath-invite-request').receipt.id,invited.receipt.id);
  assert.throws(()=>x.act(a,{action:'create'}),{code:'OATH_LOBBY_BUSY'});assert.notEqual(x.act(c,{action:'create'},requestId).receipt.id,first.receipt.id);assert.notEqual(x.snapshot(),before);
});

test('one own ready flag cannot impersonate another member and any ready member may form exactly once',async t=>{
  const x=await fixture(t),accounts=[x.user('甲盒'),x.user('乙盒'),x.user('丙盒')],lobbyId=x.prepare(accounts),second=x.open();
  assert.throws(()=>x.act(accounts[1],{action:'form',lobbyId}),{code:'OATH_NOT_READY'});x.act(accounts[0],{action:'ready',lobbyId});
  assert.deepEqual(x.oath.getOaths(accounts[0]).oath.lobby.members.map(m=>m.ready),[true,false,false]);assert.throws(()=>x.act(accounts[0],{action:'ready',lobbyId,account:accounts[1]}),{code:'UNKNOWN_FIELD'});
  x.act(accounts[1],{action:'ready',lobbyId});x.act(accounts[2],{action:'ready',lobbyId});assert.ok(accounts.every(a=>x.oath.getOaths(a).oath.lobby.canForm));
  const before=accounts.map(a=>x.store.getProfile(a)),body={action:'form',lobbyId,requestId:'concurrent-oath-form'};
  const replies=await Promise.all([Promise.resolve().then(()=>x.oath.oathAction(accounts[2],body)),Promise.resolve().then(()=>second.module.oathAction(accounts[2],body))]);assert.equal(replies.filter(r=>!r.replayed).length,1);assert.equal(replies[0].receipt.id,replies[1].receipt.id);assert.deepEqual(replies.find(r=>r.replayed).notifyAccounts,[]);
  assert.equal(x.inspect(db=>db.prepare('SELECT count(*) AS n FROM oath_formations').get().n),1);assert.equal(x.hooks.length,3);const group=replies[0].oath.group;assert.equal(group.members.length,3);assert.equal(group.title,'桃园结义');assert.equal(group.protectedUntil,oathProtectedUntil(x.now()));assert.equal(replies[0].formation.groupId,group.id);
  for(let i=0;i<3;i++){const profile=x.store.getProfile(accounts[i]);assert.equal(profile.revision,before[i].revision+1);assert.equal(profile.coins,before[i].coins);assert.deepEqual(profile.inventory,before[i].inventory);assert.equal(profile.oath.title,'桃园结义');assert.equal(profile.oath.groupId,group.id);}
  assert.equal(x.inspect(db=>db.prepare('SELECT host FROM oath_formations').get().host),accounts[0]);assert.equal(x.inspect(db=>db.prepare("SELECT account FROM oath_action_receipts WHERE action='form'").get().account),accounts[2]);
});

test('different participants racing to form create only one active relationship and three titles',async t=>{
  const x=await fixture(t),accounts=[x.user(),x.user(),x.user()],lobbyId=x.prepare(accounts),second=x.open();for(const a of accounts)x.act(a,{action:'ready',lobbyId});
  const results=await Promise.allSettled([Promise.resolve().then(()=>x.act(accounts[0],{action:'form',lobbyId})),Promise.resolve().then(()=>second.module.oathAction(accounts[1],{action:'form',lobbyId,requestId:randomUUID()}))]);assert.equal(results.filter(r=>r.status==='fulfilled').length,1);assert.equal(x.inspect(db=>db.prepare('SELECT count(*) AS n FROM oath_groups WHERE active=1').get().n),1);assert.equal(x.inspect(db=>db.prepare('SELECT count(*) AS n FROM oath_titles WHERE revoked_at IS NULL').get().n),3);
});

test('the thirty-second deadline is exact, expires invitations and releases account reservations without granting titles',async t=>{
  const x=await fixture(t),a=x.user(),b=x.user();x.friends(a,b);const lobbyId=x.act(a,{action:'create'}).receipt.lobbyId,invitationId=x.act(a,{action:'invite',lobbyId,recipient:b}).receipt.invitationId;
  x.advance(29999);x.act(a,{action:'ready',lobbyId});assert.equal(x.oath.getOaths(a).oath.lobby.expiresAt,x.now()+1);x.advance(1);let before=x.snapshot();assert.throws(()=>x.act(a,{action:'ready',lobbyId}),{code:'OATH_LOBBY_EXPIRED'});assert.equal(x.snapshot(),before);assert.throws(()=>x.act(b,{action:'join',invitationId}),{code:'OATH_INVITATION_EXPIRED'});assert.equal(x.snapshot(),before);
  assert.equal(x.oath.getOaths(a).oath.lobby,null);assert.deepEqual(x.oath.getOaths(b).oath.invitations,[]);assert.equal(x.store.getProfile(a).oath,undefined);assert.equal(x.store.getProfile(b).oath,undefined);assert.notEqual(x.act(a,{action:'create'}).receipt.lobbyId,lobbyId);
});

test('fully ready participants still cannot form at the deadline or after changing scene, server or friendship',async t=>{
  const x=await fixture(t),accounts=[x.user(),x.user(),x.user()],lobbyId=x.prepare(accounts);for(const a of accounts)x.act(a,{action:'ready',lobbyId});
  x.patch(accounts[2],p=>{p.scene='coffee2';});let before=x.snapshot();assert.equal(x.oath.getOaths(accounts[0]).oath.lobby.canForm,false);assert.throws(()=>x.act(accounts[0],{action:'form',lobbyId}),{code:'OATH_SCENE_REQUIRED'});assert.equal(x.snapshot(),before);
  x.patch(accounts[2],p=>{p.scene='ranch';p.server=2;});assert.throws(()=>x.act(accounts[0],{action:'form',lobbyId}),{code:'OATH_SCENE_REQUIRED'});x.patch(accounts[2],p=>{p.server=1;});x.store.removeFriend(accounts[1],accounts[2]);assert.throws(()=>x.act(accounts[0],{action:'form',lobbyId}),{code:'OATH_FRIENDS_REQUIRED'});x.friends(accounts[1],accounts[2]);
  x.advance(30000);before=x.snapshot();assert.throws(()=>x.act(accounts[0],{action:'form',lobbyId}),{code:'OATH_LOBBY_EXPIRED'});assert.equal(x.snapshot(),before);assert.equal(x.hooks.length,0);
});

test('nonhost leave and rejoin reset readiness; decline frees a slot and host leave cancels the waiting group',async t=>{
  const x=await fixture(t),accounts=[x.user(),x.user(),x.user()],lobbyId=x.prepare(accounts);x.act(accounts[1],{action:'ready',lobbyId});x.act(accounts[1],{action:'leaveLobby',lobbyId});assert.equal(x.oath.getOaths(accounts[1]).oath.lobby,null);
  const invitationId=x.act(accounts[0],{action:'invite',lobbyId,recipient:accounts[1]}).receipt.invitationId;x.act(accounts[1],{action:'decline',invitationId});assert.equal(x.oath.getOaths(accounts[0]).oath.lobby.canInvite,true);
  const again=x.act(accounts[0],{action:'invite',lobbyId,recipient:accounts[1]}).receipt.invitationId;const joined=x.act(accounts[1],{action:'join',invitationId:again});assert.equal(joined.oath.lobby.members.find(m=>m.account===accounts[1]).ready,false);
  const before=accounts.map(a=>x.store.getProfile(a)),left=x.act(accounts[0],{action:'leaveLobby',lobbyId});assert.equal(left.oath.lobby,null);assert.ok(accounts.every(a=>x.oath.getOaths(a).oath.lobby===null));assert.deepEqual(accounts.map(a=>x.store.getProfile(a)),before);assert.equal(x.inspect(db=>db.prepare('SELECT count(*) AS n FROM oath_lobby_members WHERE left_at IS NULL').get().n),0);
});

test('active group and lobby membership are exclusive and outsiders cannot invite, ready, rename or dissolve',async t=>{
  const x=await fixture(t),accounts=[x.user(),x.user(),x.user()],d=x.user('陌生人'),lobbyId=x.prepare(accounts);
  for(const body of [{action:'invite',lobbyId,recipient:d},{action:'ready',lobbyId},{action:'form',lobbyId},{action:'leaveLobby',lobbyId}])assert.throws(()=>x.act(d,body),{code:'OATH_LOBBY_FORBIDDEN'});
  assert.throws(()=>x.act(accounts[1],{action:'create'}),{code:'OATH_LOBBY_BUSY'});for(const a of accounts)x.act(a,{action:'ready',lobbyId});const groupId=x.act(accounts[0],{action:'form',lobbyId}).oath.group.id;
  for(const a of accounts)assert.throws(()=>x.act(a,{action:'create'}),{code:'OATH_ALREADY_MEMBER'});
  for(const body of [{action:'rename',groupId,name:'越权名'},{action:'dissolve',groupId,useToken:true}])assert.throws(()=>x.act(d,body),{code:'OATH_GROUP_FORBIDDEN'});assert.throws(()=>x.act(d,{action:'buyToken'}),{code:'OATH_NOT_MEMBER'});
});

test('renaming persists the real shared name and all three titles without changing other progress or wallets',async t=>{
  const x=await fixture(t),accounts=[x.user('甲盒'),x.user('乙盒'),x.user('丙盒')],formed=x.form(accounts),groupId=formed.oath.group.id;const before=accounts.map(a=>x.store.getProfile(a));
  const r=x.act(accounts[1],{action:'rename',groupId,name:' 闪亮 '},'shared-rename-request');assert.equal(r.oath.group.name,'闪亮');assert.equal(r.oath.group.title,'结义-闪亮');assert.deepEqual(new Set(r.notifyAccounts),new Set(accounts));
  for(let i=0;i<3;i++){const p=x.store.getProfile(accounts[i]);assert.equal(p.oath.title,'结义-闪亮');assert.equal(p.revision,before[i].revision+1);assert.equal(p.coins,before[i].coins);assert.deepEqual(p.citizen,before[i].citizen);assert.deepEqual(p.inventory,before[i].inventory);}
  x.reopen();assert.equal(x.oath.getOaths(accounts[2]).oath.group.title,'结义-闪亮');const snapshot=x.snapshot();assert.equal(x.act(accounts[1],{action:'rename',groupId,name:'闪亮'},'shared-rename-request').replayed,true);assert.equal(x.snapshot(),snapshot);assert.equal(x.inspect(db=>db.prepare('SELECT count(*) AS n FROM oath_titles').get().n),3);
});

test('name, ID, nonce and field validation reject forged economic, membership and readiness state before mutation',async t=>{
  const x=await fixture(t),accounts=[x.user(),x.user(),x.user()],groupId=x.form(accounts).oath.group.id;
  for(const name of ['', '字'.repeat(13),'bad\u0000name','\ud800',123])assert.throws(()=>x.act(accounts[0],{action:'rename',groupId,name}),{code:'INVALID_OATH_NAME'});
  assert.equal(x.act(accounts[0],{action:'rename',groupId,name:'😀'.repeat(12)}).oath.group.name,'😀'.repeat(12));
  for(const extra of [{cost:0},{price:1},{account:accounts[1]},{coins:99999},{tokenOwned:1},{at:0},{title:'假称号'},{protectedUntil:0}]){const before=x.snapshot();assert.throws(()=>x.act(accounts[0],{action:'buyToken',...extra}),{code:'UNKNOWN_FIELD'});assert.equal(x.snapshot(),before);}
  for(const quantity of [0,-1,1.5,100,'1'])assert.throws(()=>x.act(accounts[0],{action:'buyToken',quantity}),{code:'INVALID_OATH_QUANTITY'});
  for(const requestId of [undefined,'short',123,'bad nonce'])assert.throws(()=>x.oath.oathAction(accounts[0],{action:'buyToken',requestId}),{code:'INVALID_OATH_REQUEST'});
  assert.throws(()=>x.act(accounts[0],{action:'dissolve',groupId,useToken:1}),{code:'INVALID_OATH_CONFIRMATION'});assert.throws(()=>x.act(accounts[0],{action:'rename',groupId:'not-real',name:'名'}),{code:'INVALID_OATH_ID'});
});

test('buying real tokens debits exactly 5000 each once and protection cannot consume a different member inventory',async t=>{
  const x=await fixture(t),accounts=[x.user(),x.user(),x.user()],groupId=x.form(accounts).oath.group.id,a=accounts[0],b=accounts[1];
  const empty=x.snapshot();assert.throws(()=>x.act(a,{action:'buyToken'}),{code:'INSUFFICIENT_FUNDS'});assert.equal(x.snapshot(),empty);x.patch(a,p=>{p.coins=40000;});
  const bought=x.act(a,{action:'buyToken',quantity:3},'real-token-purchase');assert.equal(bought.receipt.cost,15000);assert.equal(bought.receipt.item.quantity,3);assert.equal(bought.profile.coins,25000);assert.equal(bought.oath.tokenOwned,3);
  const before=x.snapshot();const replay=x.act(a,{action:'buyToken',quantity:3},'real-token-purchase');assert.equal(replay.replayed,true);assert.equal(x.snapshot(),before);assert.throws(()=>x.act(a,{action:'buyToken',quantity:1},'real-token-purchase'),{code:'OATH_REQUEST_CONFLICT'});
  for(const [account,useToken] of [[a,false],[b,true]]){const snapshot=x.snapshot();assert.throws(()=>x.act(account,{action:'dissolve',groupId,useToken}),{code:'OATH_TOKEN_REQUIRED'});assert.equal(x.snapshot(),snapshot);}
  const dissolved=x.act(a,{action:'dissolve',groupId,useToken:true},'real-token-dissolution');assert.equal(dissolved.oath.group,null);assert.equal(dissolved.oath.tokenOwned,2);assert.equal(dissolved.receipt.consumed.quantity,1);assert.equal(dissolved.profile.coins,25000);assert.deepEqual(new Set(dissolved.notifyAccounts),new Set(accounts));
  for(const account of accounts)assert.equal(x.store.getProfile(account).oath,undefined);assert.equal(x.inspect(db=>db.prepare('SELECT count(*) AS n FROM oath_titles WHERE revoked_at IS NOT NULL').get().n),3);
  const after=x.snapshot();assert.equal(x.act(a,{action:'dissolve',groupId,useToken:true},'real-token-dissolution').replayed,true);assert.equal(x.snapshot(),after);
});

test('bulk token cap, inventory capacity and insufficient bulk funds cannot partially charge or add tokens',async t=>{
  const x=await fixture(t),accounts=[x.user(),x.user(),x.user()],a=accounts[0];x.form(accounts);x.patch(a,p=>{p.coins=1000000;});const all=x.act(a,{action:'buyToken',quantity:99});assert.equal(all.receipt.cost,495000);assert.equal(all.oath.tokenOwned,99);
  let before=x.snapshot();assert.throws(()=>x.act(a,{action:'buyToken',quantity:1}),{code:'OATH_INVENTORY_FULL'});assert.equal(x.snapshot(),before);
  x.patch(a,p=>{p.inventory.items=Array.from({length:9999},()=>['保留物','fixture',3]);p.coins=1000000;});before=x.snapshot();assert.throws(()=>x.act(a,{action:'buyToken',quantity:2}),{code:'OATH_INVENTORY_FULL'});assert.equal(x.snapshot(),before);
  x.patch(a,p=>{p.inventory.items=[];p.coins=9999;});before=x.snapshot();assert.throws(()=>x.act(a,{action:'buyToken',quantity:2}),{code:'INSUFFICIENT_FUNDS'});assert.equal(x.snapshot(),before);
});

test('expiration of calendar protection never auto-dissolves and permits explicit free dissolution at its exact boundary',async t=>{
  const x=await fixture(t),accounts=[x.user(),x.user(),x.user()],r=x.form(accounts),groupId=r.oath.group.id;x.setTime(r.oath.group.protectedUntil-1);assert.equal(x.oath.getOaths(accounts[0]).oath.group.requiresToken,true);assert.throws(()=>x.act(accounts[0],{action:'dissolve',groupId}),{code:'OATH_TOKEN_REQUIRED'});
  x.advance(1);const before=accounts.map(a=>x.store.getProfile(a)),state=x.oath.getOaths(accounts[0]);assert.equal(state.oath.group.requiresToken,false);assert.equal(state.oath.group.canDissolve,true);assert.ok(state.oath.group);const result=x.act(accounts[2],{action:'dissolve',groupId});assert.equal(result.receipt.consumed,undefined);assert.equal(result.oath.group,null);for(let i=0;i<3;i++)assert.equal(x.store.getProfile(accounts[i]).coins,before[i].coins);
});

test('form hook or member persistence failure rolls back the relationship, all titles and nonce so the request remains retryable',async t=>{
  const x=await fixture(t),accounts=[x.user(),x.user(),x.user()],lobbyId=x.prepare(accounts);for(const a of accounts)x.act(a,{action:'ready',lobbyId});const requestId='rollback-formation-request';x.failHook(true);let before=x.snapshot();assert.throws(()=>x.act(accounts[0],{action:'form',lobbyId},requestId),/injected oath mission/);assert.equal(x.snapshot(),before);x.failHook(false);
  x.patch(accounts[2],p=>{p.revision=Number.MAX_SAFE_INTEGER;});before=x.snapshot();assert.throws(()=>x.act(accounts[0],{action:'form',lobbyId},requestId),{code:'REVISION_LIMIT'});assert.equal(x.snapshot(),before);
  x.patch(accounts[2],p=>{p.revision=0;});assert.equal(x.act(accounts[0],{action:'form',lobbyId},requestId).replayed,false);assert.equal(x.inspect(db=>db.prepare('SELECT count(*) AS n FROM oath_formations').get().n),1);
});

test('failed wallet persistence and third-member dissolution writes leave money, tokens, relationship and receipts intact',async t=>{
  const x=await fixture(t),accounts=[x.user(),x.user(),x.user()],a=accounts[0],groupId=x.form(accounts).oath.group.id;x.patch(a,p=>{p.coins=10000;p.revision=Number.MAX_SAFE_INTEGER;});let before=x.snapshot();assert.throws(()=>x.act(a,{action:'buyToken'},'rollback-token-request'),{code:'REVISION_LIMIT'});assert.equal(x.snapshot(),before);
  x.patch(a,p=>{p.revision=0;});x.act(a,{action:'buyToken'},'rollback-token-request');
  x.inspect(db=>db.exec(`CREATE TRIGGER test_oath_member_failure BEFORE UPDATE ON users WHEN NEW.account='${accounts[2]}' BEGIN SELECT RAISE(ABORT,'injected oath member failure'); END`));before=x.snapshot();assert.throws(()=>x.act(a,{action:'dissolve',groupId,useToken:true},'rollback-dissolve-request'),/injected oath member/);assert.equal(x.snapshot(),before);
  x.inspect(db=>db.exec('DROP TRIGGER test_oath_member_failure'));assert.equal(x.act(a,{action:'dissolve',groupId,useToken:true},'rollback-dissolve-request').oath.group,null);
});

test('real SQLite reopen preserves invitations, readiness, formed and renamed relation, token quantity and retry receipts',async t=>{
  const x=await fixture(t),accounts=[x.user(),x.user(),x.user()],lobbyId=x.prepare(accounts);x.act(accounts[0],{action:'ready',lobbyId});x.reopen();assert.deepEqual(x.oath.getOaths(accounts[2]).oath.lobby.members.map(m=>m.ready),[true,false,false]);
  x.act(accounts[1],{action:'ready',lobbyId});x.act(accounts[2],{action:'ready',lobbyId});const groupId=x.act(accounts[1],{action:'form',lobbyId}).oath.group.id;x.act(accounts[2],{action:'rename',groupId,name:'真实好友'});x.patch(accounts[0],p=>{p.coins=20000;});const bought=x.act(accounts[0],{action:'buyToken',quantity:2},'reopen-oath-token');
  const saved=x.snapshot(),profile=readWithoutWrites(x,()=>x.store.getProfile(accounts[0]));x.reopen();assert.equal(x.snapshot(),saved,'reopening oath tables must preserve the raw profile and every ledger row');
  const state=readWithoutWrites(x,()=>({owner:x.oath.getOaths(accounts[0]),friend:x.oath.getOaths(accounts[1])}));assertPersistedProfile(state.owner.profile,profile);assert.equal(state.friend.oath.group.title,'结义-真实好友');assert.equal(state.owner.oath.tokenOwned,2);assert.equal(x.act(accounts[0],{action:'buyToken',quantity:2},'reopen-oath-token').receipt.id,bought.receipt.id);assert.equal(x.act(accounts[0],{action:'buyToken',quantity:2},'reopen-oath-token').replayed,true);
});

test('initializing new oath tables preserves existing account progress and responses expose no other member private profile',async t=>{
  const x=await fixture(t),accounts=[x.user('甲盒'),x.user('乙盒'),x.user('丙盒')];x.patch(accounts[1],p=>{p.coins=876543;p.bankCoins=12345;p.inventory.items.push(['私人材料','private-item',3]);p.legacyProgress={stage:7};});
  const profiles=accounts.map(a=>x.store.getProfile(a));x.open();assert.deepEqual(accounts.map(a=>x.store.getProfile(a)),profiles);
  const result=x.form(accounts),state=x.oath.getOaths(accounts[0]);assert.equal(state.oath.group.members[1].coins,undefined);assert.equal(state.oath.group.members[1].inventory,undefined);assert.equal(result.notifyProfiles,undefined);assert.equal(JSON.stringify(state).includes('876543'),false);assert.equal(JSON.stringify(state).includes('private-item'),false);assert.equal(x.store.getProfile(accounts[1]).legacyProgress.stage,7);
});

test('the shared store and real mission hook accept only a true three-member formation and never a fabricated oath success',async t=>{
  const x=await fixture(t),accounts=[x.user('成员甲'),x.user('成员乙'),x.user('成员丙')],outsider=x.user('外组账号');x.mesh(accounts);
  const mission=MISSION_BY_ID.get('1044'),index=mission.steps.findIndex(step=>step.requirements.some(req=>req.point==='oath_0'));assert.ok(index>=0);const step=mission.steps[index];
  for(const account of accounts)x.inspect(db=>db.prepare('INSERT INTO mission_progress VALUES(?,?,?) ON CONFLICT(account) DO UPDATE SET data=excluded.data').run(account,JSON.stringify({version:1,activeId:mission.id,step:index,dialogueIndex:step.dialogues.length,points:{},claimed:[],acceptedAt:x.now(),readyAt:null,tutorial:{moved:true,changedScene:true,acknowledged:true}}),x.now()));
  assert.throws(()=>x.store.recordTrustedAction(accounts[0],'specialAction',{action:'oath',success:true,targetAccount:accounts[1],receiptId:randomUUID()}),{code:'MISSION_EVIDENCE'});
  const act=(account,body)=>x.store.oathAction(account,{...body,requestId:randomUUID()}),lobbyId=act(accounts[0],{action:'create'}).receipt.lobbyId;
  for(const a of accounts.slice(1)){const invitationId=act(accounts[0],{action:'invite',lobbyId,recipient:a}).receipt.invitationId;act(a,{action:'join',invitationId});}for(const a of accounts)act(a,{action:'ready',lobbyId});
  const before=accounts.map(a=>x.store.getProfile(a)),formed=act(accounts[1],{action:'form',lobbyId});
  for(let i=0;i<accounts.length;i++){const a=accounts[i],progress=x.store.getMissions(a).missions.active;assert.equal(progress.stepIndex,index+1);assert.equal(x.store.getProfile(a).coins,before[i].coins);assert.equal(x.store.getProfile(a).oath.title,'桃园结义');assert.equal(x.inspect(db=>db.prepare('SELECT count(*) AS n FROM mission_receipts WHERE account=? AND event_id=?').get(a,'special:'+formed.receipt.id).n),1);}
  assert.throws(()=>x.store.recordTrustedAction(outsider,'specialAction',{action:'oath',success:true,targetAccount:accounts[0],receiptId:formed.receipt.id}),{code:'MISSION_EVIDENCE'});
  assert.throws(()=>x.store.recordTrustedAction(accounts[0],'specialAction',{action:'oath',success:true,targetAccount:outsider,receiptId:formed.receipt.id}),{code:'MISSION_EVIDENCE'});
  assert.equal(x.store.recordTrustedAction(accounts[0],'specialAction',{action:'oath',success:true,targetAccount:accounts[1],receiptId:formed.receipt.id}).changed,false);
});

test('token SQL receipts enforce source price and protection consumption and a receipt failure cannot partially buy or dissolve',async t=>{
  const x=await fixture(t),accounts=[x.user(),x.user(),x.user()],a=accounts[0],groupId=x.form(accounts).oath.group.id;x.patch(a,p=>{p.coins=20000;});
  x.inspect(db=>db.exec("CREATE TRIGGER test_oath_token_receipt_failure BEFORE INSERT ON oath_token_purchases BEGIN SELECT RAISE(ABORT,'injected token receipt failure'); END"));let before=x.snapshot();assert.throws(()=>x.act(a,{action:'buyToken',quantity:2},'strict-token-ledger'),/injected token receipt/);assert.equal(x.snapshot(),before);x.inspect(db=>db.exec('DROP TRIGGER test_oath_token_receipt_failure'));
  const bought=x.act(a,{action:'buyToken',quantity:2},'strict-token-ledger');assert.equal(x.inspect(db=>db.prepare('SELECT coins FROM oath_token_purchases WHERE id=?').get(bought.receipt.id).coins),10000);assert.throws(()=>x.inspect(db=>db.prepare('UPDATE oath_token_purchases SET unit_price=0 WHERE id=?').run(bought.receipt.id)),/CHECK constraint/);
  x.inspect(db=>db.exec("CREATE TRIGGER test_oath_dissolve_receipt_failure BEFORE INSERT ON oath_dissolutions BEGIN SELECT RAISE(ABORT,'injected dissolution receipt failure'); END"));before=x.snapshot();assert.throws(()=>x.act(a,{action:'dissolve',groupId,useToken:true},'strict-dissolve-ledger'),/injected dissolution receipt/);assert.equal(x.snapshot(),before);x.inspect(db=>db.exec('DROP TRIGGER test_oath_dissolve_receipt_failure'));
  const ended=x.act(a,{action:'dissolve',groupId,useToken:true},'strict-dissolve-ledger');assert.deepEqual(x.inspect(db=>{const row=db.prepare('SELECT token_quantity,protected FROM oath_dissolutions WHERE id=?').get(ended.receipt.id);return {...row};}),{token_quantity:1,protected:1});assert.throws(()=>x.inspect(db=>db.prepare('UPDATE oath_dissolutions SET token_quantity=0 WHERE id=?').run(ended.receipt.id)),/CHECK constraint/);
});

test('concurrent token retries debit once and competing members can dissolve only once, then form a new independent relation',async t=>{
  const x=await fixture(t),accounts=[x.user(),x.user(),x.user()],a=accounts[0],b=accounts[1],groupId=x.form(accounts).oath.group.id,second=x.open();for(const account of [a,b])x.patch(account,p=>{p.coins=20000;});
  const body={action:'buyToken',quantity:2,requestId:'concurrent-real-token-buy'},replies=await Promise.all([Promise.resolve().then(()=>x.oath.oathAction(a,body)),Promise.resolve().then(()=>second.module.oathAction(a,body))]);
  assert.equal(replies.filter(r=>!r.replayed).length,1);assert.equal(replies[0].receipt.id,replies[1].receipt.id);assert.equal(x.store.getProfile(a).coins,10000);assert.equal(x.oath.getOaths(a).oath.tokenOwned,2);assert.equal(x.inspect(db=>db.prepare('SELECT count(*) AS n FROM oath_token_purchases WHERE account=?').get(a).n),1);
  x.act(b,{action:'buyToken'});const ends=await Promise.allSettled([Promise.resolve().then(()=>x.act(a,{action:'dissolve',groupId,useToken:true})),Promise.resolve().then(()=>second.module.oathAction(b,{action:'dissolve',groupId,useToken:true,requestId:randomUUID()}))]);assert.equal(ends.filter(r=>r.status==='fulfilled').length,1);assert.equal(x.inspect(db=>db.prepare('SELECT count(*) AS n FROM oath_dissolutions WHERE group_id=?').get(groupId).n),1);assert.equal(x.oath.getOaths(a).oath.tokenOwned,1);assert.equal(x.oath.getOaths(b).oath.tokenOwned,1);
  const lobbyId=x.act(a,{action:'create'}).receipt.lobbyId;for(const account of accounts.slice(1)){const invitationId=x.act(a,{action:'invite',lobbyId,recipient:account}).receipt.invitationId;x.act(account,{action:'join',invitationId});}for(const account of accounts)x.act(account,{action:'ready',lobbyId});const newGroup=x.act(b,{action:'form',lobbyId}).oath.group;assert.notEqual(newGroup.id,groupId);assert.equal(x.inspect(db=>db.prepare('SELECT count(*) AS n FROM oath_formations').get().n),2);assert.equal(x.inspect(db=>db.prepare('SELECT count(*) AS n FROM oath_groups WHERE active=1').get().n),1);assert.equal(x.inspect(db=>db.prepare('SELECT count(*) AS n FROM oath_titles WHERE revoked_at IS NULL').get().n),3);
});
