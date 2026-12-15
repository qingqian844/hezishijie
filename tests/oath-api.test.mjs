import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {mkdirSync,mkdtempSync,rmSync} from 'node:fs';
import {resolve,join,sep} from 'node:path';
import WebSocket from 'ws';
import {createStore} from '../server/store.mjs';
import {createApi} from '../server/api.mjs';
import {attachRealtime} from '../server/realtime.mjs';

async function fixture(t){
  const root=resolve('work/test-databases');mkdirSync(root,{recursive:true});
  const dir=mkdtempSync(join(root,'oath-http-'));let nextAccount=4334500,seq=0,time=Date.now(),realtime;
  const store=createStore({filename:join(dir,'world.sqlite'),accountNumber:()=>String(++nextAccount),now:()=>time});
  const notices=[];
  const api=createApi({store,now:()=>time,rateLimits:false,onProfile:p=>realtime.updateProfile(p),onKunta:(account,revision)=>realtime.notifyKunta(account,revision),onOath:async accounts=>{notices.push(accounts);await realtime.notifyOaths(accounts);}});
  const server=createServer((req,res)=>api(req,res).then(handled=>{if(!handled){res.writeHead(404);res.end();}}));
  realtime=attachRealtime({server,store,sceneIds:['ranch','coffee2']});server.listen(0,'127.0.0.1');await once(server,'listening');
  const origin=`http://127.0.0.1:${server.address().port}`;
  const user=name=>{const p=store.createUser({name,passwordHash:'scrypt$test-fixture-not-a-login-hash'}),s=store.createSession(p.account);store.savePosition(p.account,{scene:'ranch',server:1});return {account:p.account,cookie:'box_session='+s.token};};
  const nonce=()=>`oath-api-request-${++seq}`;
  async function request(path,actor,{body,method=body?'POST':'GET',headers={}}={}){
    const response=await fetch(origin+path,{method,headers:{...(actor?{Cookie:actor.cookie}:{}),...(body?{Origin:origin,'Content-Type':'application/json'}:{}),...headers},body:body?JSON.stringify(body):undefined});
    return {status:response.status,body:await response.json()};
  }
  const action=(actor,body)=>request('/api/oaths/action',actor,{body:{requestId:nonce(),...body}});
  function friends(a,b){const req=store.requestFriend(a.account,b.account).request;store.respondFriend(b.account,req.id,'accept');}
  async function trio(){
    const a=user('结义甲'),b=user('结义乙'),c=user('结义丙');friends(a,b);friends(a,c);friends(b,c);
    const created=await action(a,{action:'create'});assert.equal(created.status,200);const lobbyId=created.body.oath.lobby.id;
    for(const other of [b,c]){assert.equal((await action(a,{action:'invite',lobbyId,recipient:other.account})).status,200);const state=await request('/api/oaths',other);assert.equal((await action(other,{action:'join',invitationId:state.body.oath.invitations[0].id})).status,200);}
    for(const other of [a,b,c])assert.equal((await action(other,{action:'ready',lobbyId})).status,200);
    return {a,b,c,lobbyId};
  }
  async function connect(actor){
    const ws=new WebSocket(origin.replace('http:','ws:')+'/ws',{headers:{Cookie:actor.cookie,Origin:origin}}),packets=[];
    ws.on('message',bytes=>packets.push(JSON.parse(bytes.toString())));
    async function wait(predicate){const until=Date.now()+3000;while(Date.now()<until){const result=packets.find(predicate);if(result)return result;await new Promise(done=>setTimeout(done,10));}assert.fail('Expected authenticated oath packet');}
    await wait(p=>p.type==='ready');ws.send(JSON.stringify({type:'join',scene:'ranch',server:1,x:512,y:400,direction:5}));await wait(p=>p.type==='presence');return {ws,packets,wait};
  }
  t.after(async()=>{await realtime.close();await new Promise(done=>server.close(done));store.close();assert.ok(resolve(dir).startsWith(root+sep));rmSync(dir,{recursive:true,force:true});});
  return {store,user,action,request,trio,connect,notices,nonce,advance:ms=>time+=ms};
}

test('oath HTTP authenticates the session, same origin, strict fields and real friends',async t=>{
  const x=await fixture(t),a=x.user('测试甲'),b=x.user('测试乙');
  assert.equal((await x.request('/api/oaths')).status,401);
  const create={action:'create',requestId:x.nonce()};
  assert.equal((await x.request('/api/oaths/action',a,{body:create,headers:{Origin:'https://foreign.invalid'}})).status,403);
  assert.equal((await x.action(a,{...create,account:b.account})).status,400);
  const state=await x.action(a,create);assert.equal(state.status,200);assert.equal(state.body.profile.account,a.account);
  assert.equal(Object.hasOwn(state.body,'notifyAccounts'),false);assert.equal(Object.hasOwn(state.body,'notifyProfiles'),false);
  assert.equal((await x.action(a,{action:'invite',lobbyId:state.body.oath.lobby.id,recipient:b.account})).status,403);
  assert.deepEqual((await x.request('/api/oaths',b)).body.oath.invitations,[]);
  assert.equal((await x.request('/api/oaths/action',a)).status,405);
});

test('three real confirmations form once through concurrent HTTP and persist one shared title',async t=>{
  const x=await fixture(t),{a,b,c,lobbyId}=await x.trio();
  assert.equal((await x.request('/api/oaths',b)).body.oath.lobby.canForm,true);
  const body={action:'form',lobbyId,requestId:x.nonce()},results=await Promise.all([x.action(b,body),x.action(b,body)]);
  assert.ok(results.every(r=>r.status===200));assert.equal(results[0].body.receipt.id,results[1].body.receipt.id);
  assert.equal(results.filter(r=>r.body.replayed).length,1);const id=results[0].body.oath.group.id;
  for(const actor of [a,b,c]){const state=(await x.request('/api/oaths',actor)).body;assert.equal(state.profile.account,actor.account);assert.equal(state.oath.group.id,id);assert.equal(state.oath.group.members.length,3);assert.equal(state.profile.oath.title,'桃园结义');assert.equal(state.profile.coins,3000);assert.equal(state.oath.rules.experienceSharingAvailable,true);assert.deepEqual(state.oath.group.experienceGifts,[]);}
  const renamed=await x.action(c,{action:'rename',groupId:id,name:'闪亮'});assert.equal(renamed.status,200);
  for(const actor of [a,b,c])assert.equal(x.store.getProfile(actor.account).oath.title,'结义-闪亮');
  assert.equal((await x.action(a,{action:'dissolve',groupId:id,useToken:false})).status,409);
  assert.equal((await x.action(a,{action:'buyToken',quantity:1})).status,409);
  assert.equal(x.store.getProfile(a.account).coins,3000);assert.equal(x.store.getProfile(a.account).inventory.items.length,0);
});

test('oath readiness cannot survive a member leaving the scene or the exact server deadline',async t=>{
  const x=await fixture(t),{a,b,c,lobbyId}=await x.trio();
  x.store.savePosition(c.account,{scene:'coffee2'});
  assert.equal((await x.action(b,{action:'form',lobbyId})).status,403);
  for(const actor of [a,b,c])assert.equal(x.store.getProfile(actor.account).oath,undefined);
  x.store.savePosition(c.account,{scene:'ranch'});x.advance(30000);
  assert.equal((await x.action(a,{action:'form',lobbyId})).status,409);
  for(const actor of [a,b,c])assert.equal((await x.request('/api/oaths',actor)).body.oath.group,null);
});

test('oath notices and updated private profiles reach only participants, including nonhost formation',async t=>{
  const x=await fixture(t),{a,b,c,lobbyId}=await x.trio(),d=x.user('旁观者');
  const sockets=await Promise.all([a,b,c,d].map(x.connect));
  const formed=await x.action(b,{action:'form',lobbyId});assert.equal(formed.status,200);
  for(let i=0;i<3;i++){
    const actor=[a,b,c][i];await sockets[i].wait(p=>p.type==='oath-changed');
    const own=await sockets[i].wait(p=>p.type==='account-profile'&&p.profile?.oath?.groupId===formed.body.oath.group.id);
    assert.equal(own.profile.account,actor.account);
    assert.ok(sockets[i].packets.filter(p=>p.type==='account-profile').every(p=>p.profile.account===actor.account));
    assert.ok(sockets[i].packets.filter(p=>p.type==='oath-changed').every(p=>p.account===actor.account));
  }
  assert.equal(sockets[3].packets.some(p=>p.type==='oath-changed'||(p.type==='account-profile'&&p.profile?.oath)),false);
  assert.equal((await x.request('/api/oaths',d)).body.oath.group,null);
  assert.equal(Object.hasOwn(formed.body,'notifyAccounts'),false);assert.equal(Object.hasOwn(formed.body,'notifyProfiles'),false);
});

test('earned level notifies oath members only, HTTP hides recipients, ranch claim races pay once and update only the owner guard',async t=>{
  const x=await fixture(t),{a,b,c,lobbyId}=await x.trio(),stranger=x.user('路过牧场');
  await x.action(c,{action:'form',lobbyId});
  const scene=(p,scene)=>x.store.savePosition(p.account,{scene,server:1});
  for(const player of [a,b]){
    scene(player,'midao');
    x.store.yinweiMissionAction(player.account,{action:'guard',missionId:1});
    x.store.kuntaAction(player.account,{action:'enroll',requestId:x.nonce(),expectedRevision:0});
  }
  scene(b,'ranch');
  const recipient=await x.connect(b),outsider=await x.connect(stranger);
  const play=async body=>x.request('/api/kunta/action',a,{body:{requestId:x.nonce(),...body}});
  try{
    x.notices.length=0;let finished;
    for(let i=0;i<4;i++){
      let response=await play({action:'startPractice',expectedRevision:x.store.getKunta(a.account).kunta.revision});
      assert.equal(response.status,200);
      while(response.body.kunta.practice.status==='active'){
        const battle=response.body.kunta.practice;x.advance(410);
        response=await play({action:'turn',battleId:battle.id,turn:battle.turn,move:'attack'});
        assert.equal(response.status,200);
        assert.equal(response.body.notifyOathMembers,undefined);assert.equal(response.body.growth?.notifyOathMembers,undefined);
      }
      finished=response.body;
    }
    assert.equal(finished.kunta.level,2);assert.deepEqual(x.notices,[[a.account,b.account,c.account]]);
    await recipient.wait(p=>p.type==='oath-changed');
    const group=(await x.request('/api/oaths',b)).body.oath.group;
    assert.equal(group.experienceGifts.length,1);assert.equal(group.members[0].guard.level,2);
    const claim={action:'claimExperience',giftId:group.experienceGifts[0].id,groupId:group.id,requestId:x.nonce()};
    assert.equal((await x.action(stranger,claim)).status,403);assert.equal((await x.action(c,claim)).status,404);
    assert.equal((await x.action(b,{...claim,xpAdded:1000})).status,400);
    const replies=await Promise.all([x.action(b,claim),x.action(b,claim)]);
    assert.deepEqual(replies.map(row=>row.status),[200,200]);assert.equal(replies.filter(row=>row.body.replayed).length,1);
    assert.deepEqual(replies[0].body.receipt,replies[1].body.receipt);
    for(const {body} of replies){
      assert.equal(body.receipt.xpAdded,25);assert.deepEqual(body.oath.group.experienceGifts,[]);
      assert.equal(body.notifyAccounts,undefined);assert.equal(body.kuntaUpdated,undefined);
    }
    const kunta=x.store.getKunta(b.account).kunta;assert.equal(kunta.totalXp,25);
    await recipient.wait(p=>p.type==='kunta-updated'&&p.account===b.account&&p.revision===kunta.revision);
    assert.equal(outsider.packets.some(p=>['kunta-updated','oath-changed'].includes(p.type)),false);
    assert.equal((await x.action(b,{...claim,requestId:x.nonce()})).status,409);
    assert.equal(x.store.getKunta(b.account).kunta.totalXp,25);
  }finally{recipient.ws.close();outsider.ws.close();}
});

test('earned titles start hidden; equip, rename, hide and revoke update both the public card and live peer, not other members',async t=>{
  const x=await fixture(t),{a,b,c,lobbyId}=await x.trio(),d=x.user('路人');
  const self=await x.connect(a),peer=await x.connect(d);
  const read=actor=>x.request('/api/backpack',actor);
  const publicCard=async()=> (await x.request('/api/players/'+a.account+'/public',d)).body.user;
  const patch=(actor,body)=>x.request('/api/backpack/title',actor,{method:'PATCH',body});
  assert.equal((await read(null)).status,401);
  assert.equal((await patch(null,{})).status,401);
  assert.equal((await x.request('/api/backpack?owner='+a.account,d)).status,400);
  assert.equal((await x.request('/api/backpack/title',a,{body:{}})).status,405);
  const groupId=(await x.action(b,{action:'form',lobbyId})).body.oath.group.id;
  const entry={groupId,title:'桃园结义',equipped:false},wear={groupId,equipped:true};
  const before=x.store.getProfile(a.account);
  assert.deepEqual((await read(a)).body.book.oath,entry);
  assert.equal((await publicCard()).progress.title,null);
  for(const bad of [{...wear,account:c.account},{...wear,title:'<b>'},{...wear,coins:9},{...wear,equipped:'true'},{...wear,equipped:null},{equipped:false}]){
    assert.equal((await patch(a,bad)).status,400);
  }
  assert.equal((await patch(d,wear)).status,409);
  assert.equal((await patch(a,{...wear,groupId:'a'.repeat(36)})).status,409);
  assert.equal((await x.request('/api/profile',a,{method:'PATCH',body:{oath:entry}})).status,400);
  assert.deepEqual(x.store.getProfile(a.account),before);
  const first=await patch(a,wear);assert.equal(first.status,200);
  assert.equal(first.body.profile.oath.equipped,true);
  assert.equal((await patch(a,wear)).body.profile.revision,first.body.profile.revision);
  assert.equal((await publicCard()).progress.title,entry.title);
  const appearance=await peer.wait(p=>p.type==='profile'&&p.player.account===a.account&&p.player.title===entry.title);
  for(const key of ['oath','groupId','equipped','inventory','coins','protectedUntil'])assert.equal(key in appearance.player,false);
  for(const player of [b,c])assert.equal((await read(player)).body.book.oath.equipped,false);
  const renamed=await x.action(b,{action:'rename',groupId,name:'闪亮'});
  assert.equal(renamed.status,200);
  await peer.wait(p=>p.type==='profile'&&p.player.account===a.account&&p.player.title==='结义-闪亮');
  assert.equal((await publicCard()).progress.title,'结义-闪亮');
  assert.equal((await read(a)).body.book.oath.equipped,true);
  assert.equal((await read(b)).body.book.oath.equipped,false);
  const start=peer.packets.length;
  const hidden=await patch(a,{groupId,equipped:false});
  assert.equal(hidden.body.profile.oath.equipped,false);
  await peer.wait(p=>peer.packets.indexOf(p)>=start&&p.type==='profile'&&p.player.account===a.account&&!('title' in p.player));
  assert.equal((await publicCard()).progress.title,null);
  assert.equal((await patch(a,wear)).status,200);
  assert.equal(x.store.getProfile(a.account).coins,before.coins);
  // A protection window can expire without keeping a socket alive.
  self.ws.close();peer.ws.close();
  await Promise.all([self,peer].map(p=>p.ws.readyState===WebSocket.CLOSED?null:once(p.ws,'close')));
  x.advance(96*24*3600*1000);
  const dissolved=x.store.oathAction(c.account,{action:'dissolve',groupId,useToken:false,requestId:x.nonce()});
  assert.equal(dissolved.oath.group,null);
  assert.equal(x.store.getBackpack(a.account).book.oath,null);
  assert.equal(x.store.getPublicPlayer(d.account,a.account).user.progress.title,null);
  assert.throws(()=>x.store.setBackpackTitle(a.account,wear),{code:'TITLE_UNAVAILABLE'});
});
