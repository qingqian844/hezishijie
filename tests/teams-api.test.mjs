import test from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {once} from 'node:events';
import {mkdirSync,mkdtempSync,rmSync} from 'node:fs';
import {resolve,join,sep} from 'node:path';
import {WebSocket} from 'ws';
import {createGameServer} from '../server/index.mjs';
import {fixtureChallenge} from './helpers/fixture-challenge.mjs';
import {hashPassword} from '../server/auth.mjs';

// These are real production HTTP + WS factories with per-test on-disk SQLite.
// Generated test credentials exist only in this temporary database and memory.
const password='Teams-'+randomBytes(15).toString('hex');
let passwordHash;
const delay=ms=>new Promise(done=>setTimeout(done,ms));
async function fixture(t,{rateLimits=false}={}){
  const testRoot=resolve('work/test-databases');mkdirSync(testRoot,{recursive:true});const directory=mkdtempSync(join(testRoot,'teams-api-')),filename=join(directory,'world.sqlite'),sockets=[];
  const challenge=fixtureChallenge(),app=await createGameServer({captchaVerifier:challenge,dataFile:filename,secureCookies:false,apiOptions:{rateLimits}});await app.listen(0,'127.0.0.1');const origin='http://127.0.0.1:'+app.server.address().port;
  t.after(async()=>{for(const ws of sockets)if(ws.readyState!==WebSocket.CLOSED)ws.terminate();await app.close();const target=resolve(directory);assert.ok(target.startsWith(testRoot+sep));rmSync(target,{recursive:true,force:true});});
  passwordHash??=await hashPassword(password);
  async function request(user,path,{method='GET',body,headers={}}={}){const response=await fetch(origin+path,{method,headers:{...(user?{Cookie:user.cookie}:{}),...(method==='GET'?{}:{Origin:origin}),...(body===undefined?{}:{'Content-Type':'application/json'}),...headers},body:body===undefined?undefined:JSON.stringify(body)});return {status:response.status,body:await response.json(),headers:response.headers};}
  async function user(name){const profile=app.store.createUser({name,passwordHash});const result=await request(null,'/api/login',{method:'POST',body:{account:profile.account,password,captcha:challenge.issue()}});assert.equal(result.status,200);const cookie=result.headers.get('set-cookie')?.split(';')[0];assert.ok(cookie?.startsWith('box_session='));return {account:profile.account,cookie};}
  const action=(who,body,options={})=>request(who,'/api/teams/action',{method:'POST',body,...options});
  async function create(who,name='测试真实堂'){const r=await action(who,{action:'create',name,announcement:'真实多人测试'});assert.equal(r.status,200);return r.body.team;}
  async function connect(who){const ws=new WebSocket(origin.replace('http:','ws:')+'/ws',{origin,headers:{Cookie:who.cookie}});sockets.push(ws);const log=[],waiters=[];ws.on('error',()=>{});ws.on('message',raw=>{const packet=JSON.parse(raw.toString());log.push(packet);for(const w of [...waiters])if(w.check(packet)){clearTimeout(w.timer);waiters.splice(waiters.indexOf(w),1);w.resolve(packet);}});
    function wait(type,predicate=()=>true,{from=0,timeout=2200}={}){const check=p=>p.type===type&&predicate(p),found=log.slice(from).find(check);if(found)return Promise.resolve(found);return new Promise((resolve,reject)=>{const waiter={check,resolve,timer:setTimeout(()=>{waiters.splice(waiters.indexOf(waiter),1);reject(Error('WS timeout '+type+'; seen '+log.slice(from).map(p=>p.type+':'+(p.code||p.scene||'')).join(',')));},timeout)};waiters.push(waiter);});}
    const send=packet=>ws.send(JSON.stringify(packet));await wait('ready');return {ws,log,wait,send,async join(scene='coffee2',{server=1,owner='',teamId}={}){const from=log.length;send({type:'join',scene,server,...(owner?{owner}:{}),...(teamId===undefined?{}:{teamId})});return wait('presence',p=>p.self.scene===scene&&p.self.server===server&&(!owner||p.self.owner===owner)&&(teamId===undefined||p.self.teamId===teamId),{from});},async close(){if(ws.readyState===WebSocket.CLOSED)return;const closed=once(ws,'close');ws.close();await closed;}};
  }
  return {app,origin,request,user,create,action,connect};
}

test('real server routes enforce sessions, same-origin writes, numeric inputs and cookie actor',async t=>{
  const f=await fixture(t),a=await f.user('堂接口甲'),b=await f.user('堂接口乙');assert.equal((await f.request(null,'/api/teams/catalog')).status,200);
  for(const path of ['/api/teams','/api/teams/1','/api/teams/room'])assert.equal((await f.request(null,path)).status,401,path);
  assert.equal((await f.action(null,{action:'create',name:'未登录堂'})).status,401);
  assert.equal((await f.action(a,{action:'create',name:'跨域堂'},{headers:{Origin:'https://other.invalid'}})).status,403);
  for(const extra of [{account:b.account},{owner:b.account},{coins:999},{members:[b.account]},{level:10}])assert.equal((await f.action(a,{action:'create',name:'越权堂',...extra})).status,400);
  assert.equal((await f.request(a,'/api/teams/action')).status,405);assert.equal((await f.request(a,'/api/teams',{method:'POST',body:{}})).status,405);
  const team=await f.create(a);assert.equal(team.owner.account,a.account);assert.equal((await f.request(a,'/api/teams/'+team.id)).body.team.id,team.id);
  for(const value of ['0','-1','1.5','NaN','Infinity','9007199254740992','1x',''])assert.equal((await f.request(a,'/api/teams?page='+encodeURIComponent(value))).status,400,value);
  for(const value of ['0','-1','1.5','NaN','Infinity','9007199254740992','1x',''])assert.equal((await f.request(a,'/api/teams/room?owner='+a.account+'&teamId='+encodeURIComponent(value))).status,400,value);
  assert.equal((await f.request(a,'/api/profile',{method:'PATCH',body:{visitTeamId:team.id}})).status,400);
  const resolved=await f.request(b,'/api/teams/room?owner='+a.account+'&teamId='+team.id);assert.equal(resolved.status,200);assert.equal(resolved.body.room.teamId,team.id);assert.equal(resolved.body.room.roomKey,'team:'+team.id);assert.equal(resolved.body.room.owner,a.account);
});

test('HTTP applications remain pending until the real owner approves; receipts, profiles and privacy stay consistent',async t=>{
  const f=await fixture(t),a=await f.user('审批堂主'),b=await f.user('申请成员'),c=await f.user('旁观账号'),team=await f.create(a,'审批测试堂');
  const sent=await f.action(b,{action:'apply',teamId:team.id});assert.equal(sent.status,200);assert.equal(sent.body.request.state,'pending');assert.equal(sent.body.membership,null);assert.ok(sent.body.receiptId);assert.equal(sent.body.notifyAccounts,undefined);
  const again=await f.action(b,{action:'apply',teamId:team.id});assert.equal(again.body.replayed,true);assert.equal(again.body.request.id,sent.body.request.id);
  const publicView=(await f.request(c,'/api/teams/'+team.id)).body.team;assert.equal(publicView.applications,undefined);assert.equal(publicView.owner.coins,undefined);assert.equal(publicView.members[0].inventory,undefined);
  assert.equal((await f.action(c,{action:'respond',requestId:sent.body.request.id,decision:'accept'})).status,403);
  assert.equal((await f.action(a,{action:'respond',requestId:sent.body.request.id,decision:'accept',account:b.account})).status,400);
  const received=(await f.request(a,'/api/teams/'+team.id)).body.team.applications;assert.equal(received.length,1);assert.equal(received[0].applicant.account,b.account);
  const approved=await f.action(a,{action:'respond',requestId:sent.body.request.id,decision:'accept'});assert.equal(approved.status,200);assert.equal(approved.body.team.memberCount,2);
  const session=(await f.request(b,'/api/session')).body.profile;assert.equal(session.team.id,team.id);assert.equal(session.coins,3000);assert.equal((await f.request(b,'/api/teams')).body.membership.id,team.id);
  assert.equal((await f.action(a,{action:'respond',requestId:sent.body.request.id,decision:'accept'})).body.replayed,true);
});

test('HTTP search and explicit cancellation expose only genuine registered halls',async t=>{
  const f=await fixture(t),a=await f.user('检索堂主'),b=await f.user('检索访客'),team=await f.create(a,'星光真实堂');let result=await f.request(b,'/api/teams?query='+encodeURIComponent('星光'));assert.equal(result.body.total,1);assert.equal(result.body.pageSize,20);assert.equal(result.body.teams[0].id,team.id);
  result=await f.request(b,'/api/teams?query='+encodeURIComponent("' OR 1=1 --"));assert.equal(result.body.total,0);assert.equal(result.body.pages,0);
  const req=(await f.action(b,{action:'apply',teamId:team.id})).body.request;assert.equal((await f.action(a,{action:'cancel',requestId:req.id})).status,404);assert.equal((await f.action(b,{action:'cancel',requestId:req.id})).body.request.state,'cancelled');assert.equal((await f.request(a,'/api/teams/'+team.id)).body.team.applications.length,0);
});

test('team action rate limit is active on the production server and rejects before further mutation',async t=>{
  const f=await fixture(t,{rateLimits:true}),a=await f.user('限流堂主');await f.create(a,'限流真实堂');let denied=null;
  for(let n=0;n<65;n++){const result=await f.action(a,{action:'announcement',text:'公告'+n});if(result.status===429){denied=result;break;}assert.equal(result.status,200);}
  assert.ok(denied,'expected per-account team throttle');assert.ok(denied.headers.get('retry-after'));assert.ok(f.app.store.getTeams(a.account).membership);
});

test('WS public visitors share one hall while distinct halls and stations isolate presence and chat',async t=>{
  const f=await fixture(t),a=await f.user('东堂堂主'),b=await f.user('西堂堂主'),c=await f.user('公开访客'),d=await f.user('异站访客'),one=await f.create(a,'东边真实堂'),two=await f.create(b,'西边真实堂');
  const wa=await f.connect(a),wb=await f.connect(b),wc=await f.connect(c),wd=await f.connect(d);await wa.join('tang',{owner:a.account,teamId:one.id});await wb.join('tang',{owner:b.account,teamId:two.id});
  const inOne=await wc.join('tang',{owner:a.account,teamId:one.id});assert.deepEqual(inOne.players.map(p=>p.account),[a.account]);assert.equal(inOne.self.teamId,one.id);assert.equal(f.app.store.getTeams(c.account).membership,null,'public visit never grants membership');
  assert.equal((await wd.join('tang',{server:2,owner:a.account,teamId:one.id})).players.length,0);
  let fromB=wb.log.length,fromD=wd.log.length,fromA=wa.log.length;wc.send({type:'chat',text:'只有东堂能听到',account:b.account,teamId:two.id,owner:b.account});const chat=await wa.wait('chat',p=>p.text==='只有东堂能听到',{from:fromA});assert.equal(chat.account,c.account);assert.equal(chat.teamId,one.id);assert.equal(chat.owner,a.account);await delay(100);assert.equal(wb.log.slice(fromB).some(p=>p.type==='chat'),false);assert.equal(wd.log.slice(fromD).some(p=>p.type==='chat'),false);
  const switched=await wc.join('tang',{owner:b.account,teamId:two.id});assert.deepEqual(switched.players.map(p=>p.account),[b.account]);assert.equal(switched.self.teamId,two.id);fromA=wa.log.length;const fromC=wc.log.length;wa.send({type:'chat',text:'离开后不再接收'});await wa.wait('chat',p=>p.text==='离开后不再接收',{from:fromA});await delay(100);assert.equal(wc.log.slice(fromC).some(p=>p.type==='chat'),false);
});

test('WS rejects forged or missing hall identity before leaving the existing room; ordinary scopes omit teamId',async t=>{
  const f=await fixture(t),a=await f.user('身份堂主'),b=await f.user('身份访客'),team=await f.create(a,'身份测试堂'),ws=await f.connect(b);const initial=await ws.join('coffee2');assert.equal(Object.hasOwn(initial.self,'teamId'),false);
  for(const bad of [{owner:a.account},{owner:a.account,teamId:String(team.id)},{owner:b.account,teamId:team.id},{owner:a.account,teamId:team.id+1000}]){const from=ws.log.length;ws.send({type:'join',scene:'tang',server:1,...bad});await ws.wait('error',p=>p.code==='visit',{from});assert.equal(f.app.realtime.getPresence(b.account).scene,'coffee2');}
  await delay(1100);const valid=await ws.join('tang',{owner:a.account,teamId:team.id});assert.equal(valid.self.teamId,team.id);await delay(1100);const back=await ws.join('home');assert.equal(Object.hasOwn(back.self,'teamId'),false);assert.equal(Object.hasOwn(f.app.store.getProfile(b.account),'visitTeamId'),false);
});

test('WS position, direction and saved hall identity survive disconnect and HTTP session restoration',async t=>{
  const f=await fixture(t),a=await f.user('恢复堂主'),b=await f.user('恢复访客'),team=await f.create(a,'恢复真实堂'),wa=await f.connect(a),wb=await f.connect(b);await wa.join('tang',{server:4,owner:a.account,teamId:team.id});await wb.join('tang',{server:4,owner:a.account,teamId:team.id});
  const from=wa.log.length;wb.send({type:'move',x:533,y:412,direction:3,moving:false});const moved=await wa.wait('move',p=>p.account===b.account,{from});assert.equal(moved.teamId,team.id);assert.equal(moved.x,533);
  // The client close event does not acknowledge server disconnect cleanup. For
  // this SQLite server, remove() force-saves before broadcasting the room leave.
  const beforeClose=wa.log.length;await wb.close();await wa.wait('left',p=>p.account===b.account,{from:beforeClose});
  const p=(await f.request(b,'/api/session')).body.profile;assert.equal(p.scene,'tang');assert.equal(p.visitOwner,a.account);assert.equal(p.visitTeamId,team.id);assert.equal(p.x,533);assert.equal(p.y,412);assert.equal(p.direction,3);
  const room=(await f.request(b,'/api/teams/room')).body.room;assert.equal(room.teamId,team.id);assert.equal(room.owner,a.account);assert.equal(room.roomKey,'team:'+team.id);
  const reconnected=await f.connect(b),snapshot=await reconnected.join('tang',{server:p.server,owner:p.visitOwner,teamId:p.visitTeamId});assert.equal(snapshot.self.x,533);assert.equal(snapshot.self.y,412);assert.equal(snapshot.self.direction,3);assert.deepEqual(snapshot.players.map(row=>row.account),[a.account]);
});

test('HTTP disband consumes original token and immediately revokes owner, member and unrelated visitors on every station',async t=>{
  const f=await fixture(t),a=await f.user('撤销堂主'),b=await f.user('撤销成员'),c=await f.user('撤销访客'),d=await f.user('撤销异站'),team=await f.create(a,'撤销测试堂');const req=(await f.action(b,{action:'apply',teamId:team.id})).body.request;await f.action(a,{action:'respond',requestId:req.id,decision:'accept'});
  const sockets=[];for(const [who,server]of [[a,1],[b,1],[c,1],[d,2]]){const ws=await f.connect(who);await ws.join('tang',{server,owner:a.account,teamId:team.id});sockets.push({who,ws,from:ws.log.length});}
  assert.equal((await f.action(a,{action:'disband',confirmed:true})).body.code,'DISBAND_TOKEN_REQUIRED');const token=await f.action(a,{action:'buyDisbandToken'});assert.equal(token.body.profile.coins,2999);assert.equal(token.body.profile.inventory.items.some(row=>row[1]==='12132'),true);
  const started=Date.now(),result=await f.action(a,{action:'disband',confirmed:true});assert.equal(result.status,200);assert.equal(result.body.revokedRoom,undefined);assert.equal(result.body.profile.inventory.items.some(row=>String(row[1])==='12132'),false);
  await Promise.all(sockets.map(async({who,ws,from})=>{await ws.wait('visit-revoked',()=>true,{from,timeout:1100});assert.equal(f.app.realtime.getPresence(who.account).online,false);const p=(await f.request(who,'/api/session')).body.profile;assert.equal(p.scene,'home');assert.equal(p.visitOwner,who.account);assert.equal(Object.hasOwn(p,'visitTeamId'),false);}));assert.ok(Date.now()-started<1800,'revocation must use callback, not the 2-second sweep');
  for(const {ws}of sockets){const from=ws.log.length;ws.send({type:'chat',text:'解散后旧房聊天'});await ws.wait('error',p=>p.code==='join',{from});}
});

test('recreated hall under the same owner cannot accept stale room IDs and returning players start a fresh room',async t=>{
  const f=await fixture(t),a=await f.user('重建堂主'),b=await f.user('旧堂访客'),old=await f.create(a,'旧的真实堂'),wb=await f.connect(b);await wb.join('tang',{owner:a.account,teamId:old.id});await wb.close();const saved=f.app.store.getProfile(b.account);assert.equal(saved.visitTeamId,old.id);
  await f.action(a,{action:'buyDisbandToken'});await f.action(a,{action:'disband',confirmed:true});const next=await f.create(a,'新的真实堂');assert.notEqual(next.id,old.id);
  assert.equal((await f.request(b,'/api/teams/room?owner='+a.account+'&teamId='+old.id)).body.code,'TEAM_ROOM_UNAVAILABLE');assert.equal((await f.request(b,'/api/teams/room')).body.code,'TEAM_ROOM_UNAVAILABLE');
  const again=await f.connect(b),from=again.log.length;again.send({type:'join',scene:'tang',server:1,owner:a.account,teamId:old.id});await again.wait('error',p=>p.code==='visit',{from});assert.equal(f.app.realtime.getPresence(b.account).online,false);
  const snapshot=await again.join('tang',{owner:a.account,teamId:next.id});assert.equal(snapshot.self.teamId,next.id);assert.equal(snapshot.self.x,512);assert.equal(snapshot.self.y,400);assert.equal(f.app.store.getProfile(b.account).visitTeamId,next.id);
});

test('periodic team resolver also revokes all live visitors after direct committed disband without HTTP callback',async t=>{
  const f=await fixture(t),a=await f.user('后备堂主'),b=await f.user('后备访客'),team=await f.create(a,'后备验证堂'),wa=await f.connect(a),wb=await f.connect(b);await wa.join('tang',{owner:a.account,teamId:team.id});await wb.join('tang',{owner:a.account,teamId:team.id});const fromA=wa.log.length,fromB=wb.log.length;
  f.app.store.teamAction(a.account,{action:'buyDisbandToken'});f.app.store.teamAction(a.account,{action:'disband',confirmed:true});await Promise.all([wa.wait('visit-revoked',()=>true,{from:fromA,timeout:3200}),wb.wait('visit-revoked',()=>true,{from:fromB,timeout:3200})]);for(const who of [a,b]){assert.equal(f.app.realtime.getPresence(who.account).online,false);assert.equal(f.app.store.getProfile(who.account).scene,'home');}
});
