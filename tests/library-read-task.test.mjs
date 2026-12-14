import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {randomUUID} from 'node:crypto';
import {Readable} from 'node:stream';
import {readFileSync,mkdirSync,mkdtempSync,rmSync} from 'node:fs';
import {join,resolve,sep} from 'node:path';
import vm from 'node:vm';
import {createLibraryStore} from '../server/library-store.mjs';
import {LIBRARY_BOOKS,LIBRARY_CONTENT_VERSION,libraryContentHash} from '../server/library-catalog.mjs';
import {createMissionStore} from '../server/mission-store.mjs';
import {MISSIONS,CITIZEN_LEVEL_XP} from '../server/mission-catalog.mjs';
import {createApi} from '../server/api.mjs';
import {ApiError} from '../server/auth.mjs';
import {createStore} from '../server/store.mjs';

function fixture(t){
  const db=new DatabaseSync(':memory:');db.exec('PRAGMA foreign_keys=ON;CREATE TABLE users(account TEXT PRIMARY KEY,profile TEXT NOT NULL) STRICT;');
  let time=2000000000000,failPersist=false,failHook=false;
  const one=(sql,...args)=>db.prepare(sql).get(...args),run=(sql,...args)=>db.prepare(sql).run(...args);
  const transaction=fn=>{db.exec('BEGIN IMMEDIATE');try{const result=fn();db.exec('COMMIT');return result;}catch(error){db.exec('ROLLBACK');throw error;}};
  const requireProfile=account=>{const row=one('SELECT profile FROM users WHERE account=?',account);if(!row)throw new ApiError(404,'ACCOUNT_NOT_FOUND','账号不存在');return JSON.parse(row.profile);};
  const persist=p=>{p.revision=requireProfile(p.account).revision+1;run('UPDATE users SET profile=? WHERE account=?',JSON.stringify(p),p.account);if(failPersist)throw Error('injected persistence failure');};
  const missions=createMissionStore({db,one,run,transaction,now:()=>time,requireProfile,persist});
  const library=createLibraryStore({db,one,run,transaction,now:()=>time,requireProfile,persist,missionHooks:{bookRead(p,b){const result=missions.missionHooks.bookRead(p,b);if(failHook)throw Error('injected typed hook failure');return result;}}});
  const user=(account='7110001')=>{const p={account,name:'读书盒子'+account,scene:'book',server:1,coins:400,bankCoins:25,revision:0,citizen:{xp:CITIZEN_LEVEL_XP[15],honor:0,love:2,happiness:3,redFlowers:4},inventory:{caps:[],items:[],spirits:[],furniture:[],transports:[]}};run('INSERT INTO users VALUES(?,?)',account,JSON.stringify(p));return account;};
  const patch=(account,values)=>{const p={...requireProfile(account),...values};run('UPDATE users SET profile=? WHERE account=?',JSON.stringify(p),account);return p;};
  function prepare(account,id='1028'){
    // Only previous missions and level are fixture prerequisites. The selected
    // mission is accepted and its real source dialogues are answered normally.
    const index=MISSIONS.findIndex(row=>row.id===id),m=MISSIONS[index];patch(account,{scene:m.steps[0].sceneIds[0],citizen:{xp:CITIZEN_LEVEL_XP[m.level-1],honor:0}});
    const data={version:1,activeId:null,step:0,dialogueIndex:0,points:{},claimed:MISSIONS.slice(0,index).map(row=>row.id),acceptedAt:null,readyAt:null,tutorial:{moved:false,changedScene:false,acknowledged:false}};
    run('INSERT INTO mission_progress VALUES(?,?,?) ON CONFLICT(account) DO UPDATE SET data=excluded.data',account,JSON.stringify(data),time);
    return missions.missionAction(account,{action:'accept',missionId:id});
  }
  function talk(account){const active=missions.getMissions(account).missions.active;return missions.missionAction(account,{action:'dialogue',missionId:active.id,step:active.step,dialogueIndex:active.dialogueIndex});}
  const body=(bookId=LIBRARY_BOOKS[0].id,nonce=randomUUID())=>({bookId,version:LIBRARY_CONTENT_VERSION,nonce});
  const snapshot=()=>JSON.stringify(['users','mission_progress','mission_receipts','library_read_receipts'].map(name=>db.prepare('SELECT * FROM '+name+' ORDER BY rowid').all()));
  const api=createApi({store:{...missions,...library,resolveSession:cookie=>/^account=([1-9]\d{6})$/.test(cookie||'')?{account:cookie.slice(8),profile:requireProfile(cookie.slice(8))}:null},publicOrigin:'http://library.test',rateLimits:false});
  async function request(account,path,{method='GET',body:value,origin='http://library.test'}={}){
    const req=Readable.from(value===undefined?[]:[Buffer.from(JSON.stringify(value))]);Object.assign(req,{method,url:path,headers:{host:'library.test',origin,'content-type':'application/json',...(account?{cookie:'account='+account}:{})},socket:{remoteAddress:'127.0.0.1'}});
    let status,headers,text;const res={writeHead(s,h){status=s;headers=h;},end(v){text=v;}};assert.equal(await api(req,res),true);return {status,headers,data:JSON.parse(text)};
  }
  t.after(()=>db.close());return {db,one,run,missions,library,user,patch,prepare,talk,body,snapshot,profile:requireProfile,request,advance:ms=>time+=ms,failPersist:value=>failPersist=value,failHook:value=>failHook=value};
}

test('server catalog is exactly the seven client stories and the art files stay outside the reading contract',()=>{
  const sandbox={};sandbox.window=sandbox;vm.runInNewContext(readFileSync(new URL('../public/legacy/local-library.js',import.meta.url),'utf8'),sandbox);
  assert.deepEqual(JSON.parse(JSON.stringify(sandbox.BoxLibrary.books)),JSON.parse(JSON.stringify(LIBRARY_BOOKS)));
  assert.equal(LIBRARY_BOOKS.length,7);for(const b of LIBRARY_BOOKS)assert.match(libraryContentHash(b),/^[a-f0-9]{64}$/);
  assert.equal(Object.keys(sandbox.BoxLibrary.assets).length,6);
});

test('1028 accepts source dialogues, one real book request reaches ready without money or inventory, then normal claim pays once',t=>{
  const x=fixture(t),a=x.user();assert.equal(x.prepare(a).missions.active.step,1);assert.equal(x.talk(a).missions.active.dialogueIndex,1);assert.equal(x.talk(a).missions.active.step,2);
  const before=x.profile(a),request=x.body(),result=x.library.readLibraryBook(a,request);assert.equal(result.libraryRead.taskAdvanced,true);assert.equal(result.missions.active.status,'ready');
  const after=x.profile(a);for(const k of ['coins','bankCoins','inventory','citizen'])assert.deepEqual(after[k],before[k]);assert.equal(after.revision,before.revision+1);
  assert.equal(x.one('SELECT count(*) AS n FROM mission_receipts').n,1);assert.equal(x.one('SELECT count(*) AS n FROM library_read_receipts').n,1);
  const claim=x.missions.missionAction(a,{action:'claim',missionId:'1028'});assert.equal(claim.reward.coins,220);assert.equal(claim.reward.honor,1800);assert.equal(claim.profile.coins,before.coins+220);
  assert.throws(()=>x.missions.missionAction(a,{action:'claim',missionId:'1028'}),e=>e.code==='MISSION_ALREADY_CLAIMED');
});

test('catalog reads and opening/reading a book before the two source replies cannot bank future task credit',t=>{
  const x=fixture(t),a=x.user();x.prepare(a);const before=x.snapshot();x.library.libraryCatalog();assert.equal(x.snapshot(),before);
  const body=x.body(),early=x.library.readLibraryBook(a,body);assert.equal(early.libraryRead.taskAdvanced,false);assert.equal(x.missions.getMissions(a).missions.active.step,1);
  x.talk(a);x.talk(a);const replay=x.library.readLibraryBook(a,body);assert.equal(replay.libraryRead.replayed,true);assert.equal(replay.libraryRead.taskAdvanced,false);assert.equal(x.missions.getMissions(a).missions.active.step,2);
  const valid=x.library.readLibraryBook(a,x.body());assert.equal(valid.libraryRead.taskAdvanced,true);
});

test('same nonce is idempotent, changing its book conflicts, and a second nonce cannot repeat task advancement or awards',t=>{
  const x=fixture(t),a=x.user();x.prepare(a);x.talk(a);x.talk(a);const b=x.body(),first=x.library.readLibraryBook(a,b),saved=x.snapshot();
  const again=x.library.readLibraryBook(a,b);assert.equal(again.libraryRead.receiptId,first.libraryRead.receiptId);assert.equal(again.libraryRead.replayed,true);assert.equal(x.snapshot(),saved);
  assert.throws(()=>x.library.readLibraryBook(a,{...b,bookId:LIBRARY_BOOKS[1].id}),e=>e.code==='LIBRARY_NONCE_CONFLICT');assert.equal(x.snapshot(),saved);
  assert.equal(x.library.readLibraryBook(a,x.body(LIBRARY_BOOKS[1].id)).libraryRead.taskAdvanced,false);assert.equal(x.one('SELECT count(*) AS n FROM mission_receipts').n,1);assert.equal(x.profile(a).coins,400);
});

test('ordinary readers, a second account, and 1030 never get 1028 credit from one another or from book shelf content',t=>{
  const x=fixture(t),a=x.user(),b=x.user('7110002');x.prepare(a);x.talk(a);x.talk(a);const result=x.library.readLibraryBook(b,x.body());assert.equal(result.libraryRead.taskAdvanced,false);assert.equal(x.missions.getMissions(a).missions.active.step,2);
  assert.throws(()=>x.missions.recordTrustedAction(a,'bookRead',{receiptId:result.libraryRead.receiptId}),e=>e.code==='MISSION_EVIDENCE');
  x.prepare(b,'1030');x.talk(b);assert.equal(x.library.readLibraryBook(b,x.body()).libraryRead.taskAdvanced,false);assert.equal(x.missions.getMissions(b).missions.active.step,2);assert.equal(x.one('SELECT count(*) AS n FROM mission_receipts').n,0);
});

test('content IDs, version, nonce and all client-owned completion/owner/price/hash fields are rejected without mutations',t=>{
  const x=fixture(t),a=x.user();const saved=x.snapshot();for(const bad of [{bookId:'missing'},{version:'future'},{nonce:''},{account:a},{success:true},{scene:'book'},{server:1},{visitOwner:a},{contentHash:'a'.repeat(64)},{taskPoint:'bookCorner_1_1'},{price:0},{reward:220}]){assert.throws(()=>x.library.readLibraryBook(a,{...x.body(),...bad}));assert.equal(x.snapshot(),saved);}
  x.patch(a,{scene:'coffee'});const off=x.snapshot();assert.throws(()=>x.library.readLibraryBook(a,x.body()),e=>e.code==='LIBRARY_SCENE');assert.equal(x.snapshot(),off);
});

test('generic success and fabricated/altered/cross-server reading receipts cannot bypass the typed proof',t=>{
  const x=fixture(t),a=x.user();x.prepare(a);x.talk(a);x.talk(a);const saved=x.snapshot();assert.throws(()=>x.missions.recordTrustedAction(a,'specialAction',{action:'bookRead',receiptId:'fake',success:true}),e=>e.code==='MISSION_EVIDENCE');assert.throws(()=>x.missions.recordTrustedAction(a,'bookRead',{receiptId:'fake'}),e=>e.code==='MISSION_EVIDENCE');assert.equal(x.snapshot(),saved);
  const result=x.library.readLibraryBook(a,x.body());x.run('UPDATE library_read_receipts SET content_hash=?','a'.repeat(64));assert.throws(()=>x.missions.recordTrustedAction(a,'bookRead',{receiptId:result.libraryRead.receiptId}),e=>e.code==='MISSION_EVIDENCE');
  x.run('UPDATE library_read_receipts SET content_hash=?',libraryContentHash(LIBRARY_BOOKS[0]));x.patch(a,{server:2});assert.throws(()=>x.missions.recordTrustedAction(a,'bookRead',{receiptId:result.libraryRead.receiptId}),e=>e.code==='MISSION_EVIDENCE');
});

test('visitOwner is recorded for UI context and does not become a new public-book qualification policy',t=>{
  const x=fixture(t),a=x.user();x.prepare(a);x.talk(a);x.talk(a);x.patch(a,{visitOwner:'7110002'});const result=x.library.readLibraryBook(a,x.body());assert.equal(result.libraryRead.context.visitOwner,'7110002');assert.equal(result.libraryRead.taskAdvanced,true);
});

test('typed hook and profile persistence failures roll back the read receipt and mission progress together; same nonce can retry',t=>{
  for(const kind of ['Hook','Persist']){const x=fixture(t),a=x.user();x.prepare(a);x.talk(a);x.talk(a);const saved=x.snapshot(),body=x.body();x['fail'+kind](true);assert.throws(()=>x.library.readLibraryBook(a,body),/injected/);assert.equal(x.snapshot(),saved);x['fail'+kind](false);assert.equal(x.library.readLibraryBook(a,body).libraryRead.taskAdvanced,true);}
});

test('authenticated API returns actual book text and routes exactly one read action; GET remains read-only',async t=>{
  const x=fixture(t),a=x.user();x.prepare(a);x.talk(a);x.talk(a);const saved=x.snapshot(),catalog=await x.request(a,'/api/library/catalog');assert.equal(catalog.status,200);assert.equal(catalog.data.books[0].paragraphs.length,12);assert.equal(x.snapshot(),saved);
  const body=x.body(),r=await x.request(a,'/api/library/read',{method:'POST',body});assert.equal(r.status,200);assert.deepEqual(r.data.book,JSON.parse(JSON.stringify(LIBRARY_BOOKS[0])));assert.equal(r.data.libraryRead.taskAdvanced,true);const replay=await x.request(a,'/api/library/read',{method:'POST',body});assert.equal(replay.status,200);assert.equal(replay.data.libraryRead.replayed,true);assert.equal(x.one('SELECT count(*) AS n FROM mission_receipts').n,1);
});

test('API rejects anonymous/cross-origin/unknown-query/wrong-method and free task points before any read record',async t=>{
  const x=fixture(t),a=x.user();for(const [account,path,options,status] of [[null,'/api/library/catalog',{},401],[null,'/api/library/read',{method:'POST',body:x.body()},401],[a,'/api/library/read',{method:'POST',body:x.body(),origin:'http://evil.test'},403],[a,'/api/library/read?account='+a,{method:'POST',body:x.body()},400],[a,'/api/library/read',{},405],[a,'/api/library/read',{method:'POST',body:{...x.body(),success:true}},400],[a,'/api/missions/action',{method:'POST',body:{action:'bookRead',missionId:'1028'}},400]]){const saved=x.snapshot(),result=await x.request(account,path,options);assert.equal(result.status,status);assert.equal(x.snapshot(),saved);}
});

test('actual createStore and authenticated session API commit one 1028 read, preserve other account state and replay safely after SQLite reopen',async t=>{
  const root=resolve('work/test-databases');mkdirSync(root,{recursive:true});const directory=mkdtempSync(join(root,'library-')),filename=join(directory,'world.sqlite');let store,db,id=7110000;
  t.after(()=>{if(db?.isOpen)db.close();store?.close();const target=resolve(directory);assert.ok(target.startsWith(root+sep));rmSync(target,{recursive:true,force:true});});
  const time=2000000000000;store=createStore({filename,now:()=>time,accountNumber:()=>String(++id)});db=new DatabaseSync(filename);const a=store.createUser({name:'读书甲',passwordHash:'scrypt$isolated-not-login-fixture'}).account,b=store.createUser({name:'读书乙',passwordHash:'scrypt$isolated-not-login-fixture'}).account;
  const profile={...store.getProfile(a),scene:'book',citizen:{xp:CITIZEN_LEVEL_XP[15],honor:0}};db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(profile),a);
  const prior=MISSIONS.slice(0,MISSIONS.findIndex(m=>m.id==='1028')).map(m=>m.id);db.prepare('INSERT INTO mission_progress VALUES(?,?,?)').run(a,JSON.stringify({version:1,activeId:null,step:0,dialogueIndex:0,points:{},claimed:prior,acceptedAt:null,readyAt:null,tutorial:{moved:false,changedScene:false,acknowledged:false}}),time);
  store.missionAction(a,{action:'accept',missionId:'1028'});store.missionAction(a,{action:'dialogue',missionId:'1028',step:1,dialogueIndex:0});store.missionAction(a,{action:'dialogue',missionId:'1028',step:1,dialogueIndex:1});
  const cookie='box_session='+store.createSession(a).token,before=store.getProfile(a),other=store.getProfile(b),body={bookId:LIBRARY_BOOKS[0].id,version:LIBRARY_CONTENT_VERSION,nonce:randomUUID()};
  async function read(){const api=createApi({store,publicOrigin:'http://library.test',rateLimits:false}),req=Readable.from([Buffer.from(JSON.stringify(body))]);Object.assign(req,{method:'POST',url:'/api/library/read',headers:{host:'library.test',origin:'http://library.test','content-type':'application/json',cookie},socket:{remoteAddress:'127.0.0.1'}});let status,text;await api(req,{writeHead(s){status=s;},end(v){text=v;}});assert.equal(status,200);return JSON.parse(text);}
  const first=await read();assert.equal(first.missions.active.status,'ready');assert.equal(first.libraryRead.taskAdvanced,true);for(const key of ['coins','bankCoins','citizen','inventory','outfit','movementSpeed'])assert.deepEqual(first.profile[key],before[key]);assert.deepEqual(store.getProfile(b),other);assert.equal(db.prepare('SELECT count(*) AS n FROM mission_receipts WHERE account=?').get(a).n,1);
  const committed=store.getProfile(a);db.close();store.close();store=createStore({filename,now:()=>time});db=new DatabaseSync(filename);const replay=await read();assert.equal(replay.libraryRead.receiptId,first.libraryRead.receiptId);assert.equal(replay.libraryRead.replayed,true);assert.equal(replay.libraryRead.taskAdvanced,false);assert.deepEqual(store.getProfile(a),committed);assert.equal(db.prepare('SELECT count(*) AS n FROM library_read_receipts').get().n,1);
});

test('actual public-book savePosition with empty visitOwner returns client-compatible reading context without a reading task or profile mutation',async t=>{
  let id=7120000;const store=createStore({filename:':memory:',now:()=>2000000000000,accountNumber:()=>String(++id)});t.after(()=>store.close());const account=store.createUser({name:'公共读书盒',passwordHash:'scrypt$isolated-not-login-fixture'}).account;
  store.savePosition(account,{scene:'book',server:1,visitOwner:''});const before=store.getProfile(account);assert.equal(before.visitOwner,'');assert.equal(store.getMissions(account).missions.active,null);const adopted=store.getProfile(account),cookie='box_session='+store.createSession(account).token,body={bookId:LIBRARY_BOOKS[0].id,version:LIBRARY_CONTENT_VERSION,nonce:randomUUID()},api=createApi({store,publicOrigin:'http://library.test',rateLimits:false});
  async function read(){const req=Readable.from([Buffer.from(JSON.stringify(body))]);Object.assign(req,{method:'POST',url:'/api/library/read',headers:{host:'library.test',origin:'http://library.test','content-type':'application/json',cookie},socket:{remoteAddress:'127.0.0.1'}});let status,text;await api(req,{writeHead(s){status=s;},end(v){text=v;}});assert.equal(status,200);return JSON.parse(text);}
  const first=await read();assert.equal(first.profile.visitOwner,'');assert.equal(first.libraryRead.context.visitOwner,String(adopted.visitOwner||adopted.account||''));assert.equal(first.libraryRead.context.visitOwner,String(first.profile.visitOwner||first.profile.account));assert.equal(first.libraryRead.taskAdvanced,false);assert.equal(first.missions.active,null);assert.deepEqual(first.book,JSON.parse(JSON.stringify(LIBRARY_BOOKS[0])));assert.deepEqual(store.getProfile(account),adopted);
  const replay=await read();assert.equal(replay.libraryRead.replayed,true);assert.equal(replay.libraryRead.receiptId,first.libraryRead.receiptId);assert.equal(replay.libraryRead.context.visitOwner,account);assert.deepEqual(store.getProfile(account),adopted);
});

test('a historical receipt with an empty public-scene owner replays with canonical context without rewriting or granting new credit',t=>{
  const x=fixture(t),account=x.user(),body=x.body();x.patch(account,{visitOwner:''});const first=x.library.readLibraryBook(account,body);assert.equal(first.libraryRead.context.visitOwner,account);assert.equal(x.one('SELECT visit_owner FROM library_read_receipts').visit_owner,account);x.run('UPDATE library_read_receipts SET visit_owner=? WHERE account=?','',account);const saved=x.snapshot();const replay=x.library.readLibraryBook(account,body);assert.equal(replay.libraryRead.context.visitOwner,String(replay.profile.visitOwner||replay.profile.account));assert.equal(replay.libraryRead.replayed,true);assert.equal(replay.libraryRead.taskAdvanced,false);assert.equal(replay.libraryRead.receiptId,first.libraryRead.receiptId);assert.equal(x.snapshot(),saved);assert.equal(x.one('SELECT count(*) AS n FROM mission_receipts').n,0);
});

test('the third adventure can advance 1028 once, without claiming the hat or paying out for the cover',t=>{
  const x=fixture(t),a=x.user();x.prepare(a);x.talk(a);x.talk(a);
  const before=x.profile(a),req=x.body('island-signal'),res=x.library.readLibraryBook(a,req);
  assert.equal(res.book.title,'恐龙岛危机');assert.equal(res.book.paragraphs.length,12);
  assert.equal(res.libraryRead.taskAdvanced,true);assert.equal(res.missions.active.status,'ready');
  assert.equal(x.library.readLibraryBook(a,req).libraryRead.receiptId,res.libraryRead.receiptId);
  assert.deepEqual(x.profile(a).inventory,before.inventory);
  assert.equal(x.one('SELECT count(*) AS n FROM library_read_receipts').n,1);
});
