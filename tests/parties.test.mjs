import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,rmSync} from 'node:fs';
import {join,resolve,sep} from 'node:path';
import {once} from 'node:events';
import {WebSocket} from 'ws';
import {createStore} from '../server/store.mjs';
import {createGameServer} from '../server/index.mjs';
import {yardDay} from '../server/home-growth.mjs';

function fixture(t){
  const root=resolve('work/test-databases');
  mkdirSync(root,{recursive:true});
  const dir=mkdtempSync(join(root,'parties-')),filename=join(dir,'world.sqlite');
  const live=new Map();
  let time=Date.UTC(2026,11,14,4),next=7121000,store;
  function reopen(){
    store?.close();
    store=createStore({filename,now:()=>time,accountNumber:()=>String(++next),getLiveActor:(a,{sessionId}={})=>
      (sessionId===undefined||live.get(a)?.sessionId===sessionId)?live.get(a):null});
  }
  reopen();
  t.after(()=>{
    store.close();
    assert.equal(resolve(dir).startsWith(root+sep),true);rmSync(dir,{recursive:true,force:true});
  });
  const user=(name='院子盒子')=>store.createUser({name,passwordHash:'scrypt$isolated'}).account;
  function friends(a,b){store.respondFriend(b,store.requestFriend(a,b).request.id,'accept');}
  function move(a,owner=a,scene='home',sessionId='test-'+a,server=1){
    store.savePosition(a,{server,scene,visitOwner:owner});
    live.set(a,{server,scene,owner,sessionId});
  }
  function act(a,action,id,sessionId=live.get(a)?.sessionId){return store.partyAction(a,{action,id},{sessionId});}
  function host(a,values={}){return store.partyAction(a,{...draft(time),...values});}
  return {user,move,friends,act,host,advance:n=>time+=n,reopen,get store(){return store;},get now(){return time;}};
}
const minute=60000,slot=30*minute;
const draft=time=>({action:'host',day:yardDay(time),kind:'public',requestId:'apply-0001',topic:'精灵切磋',server:1,scene:'9',start:0});
const privateDraft={kind:'private',topic:'Happy聚会活动',scene:'home'};
function reject(call,code){assert.throws(call,e=>e.code===code);}
test('party headings use daily applications and lifetime history, not sample video names',t=>{
  const f=fixture(t),a=f.user('小叶子'),b=f.user('小雨点');
  const board=f.store.getParties(a);
  assert.deepEqual(board.entries,[]);assert.equal(board.remaining,1);assert.equal(board.duration,slot);
  assert.deepEqual({...board.counts},{public:0,private:0,checkIns:0});
  assert.equal(f.store.getParties(a,{kind:'private'}).remaining,3);
  for(const extra of [{title:'unmoderated'},{topic:'<b>家</b>'},{server:121},{kind:'constructor'},
    {kind:'private'},{scene:'home'},{scene:'dada'},{scene:'10'},{scene:'mirrorBeach'},{scene:'farm'},
    {requestId:'bad'},{owner:a},{coins:0},{topic:['精灵切磋']},{start:'0'},{start:-1},{day:null}])
    reject(()=>f.host(a,extra),'PARTY_FIELDS');
  reject(()=>f.host(a,{server:2}),'PARTY_STATION');
  reject(()=>f.host(a,{day:board.day-1}),'PARTY_DAY');
  for(const start of [f.now,f.now+1,f.now-slot,f.now+49*slot])reject(()=>f.host(a,{start}),'PARTY_TIME');
  const before=f.store.getProfile(a),first=f.host(a),id=first.receipt.id;
  assert.equal(first.remaining,0);assert.equal(first.counts.public,1);
  assert.equal(first.selected.status,'live');assert.equal(first.selected.mine,true);
  assert.equal(first.selected.end,f.now+slot);
  assert.equal(first.receipt.replayed,false);
  f.advance(1234);
  assert.deepEqual(f.host(a).receipt,{id,replayed:true,action:'host'});
  reject(()=>f.host(a,{scene:'2'}),'PARTY_REQUEST_CONFLICT');
  reject(()=>f.host(a,{requestId:'apply-0002'}),'PARTY_QUOTA');
  reject(()=>f.host(a,{...privateDraft,requestId:'apply-0003'}),'PARTY_BUSY');
  reject(()=>f.act(a,'join',id),'PARTY_HOST');reject(()=>f.act(a,'cancel',id),'PARTY_STARTED');
  assert.equal(f.store.getParties(b,{id}).selected.mine,false);
  f.reopen();assert.equal(f.store.getParties(a).entries[0].id,id);
  assert.deepEqual(f.store.getProfile(a),before);
  f.advance(slot);
  assert.equal(f.store.getParties(a,{id}).selected,null);assert.equal(f.store.getParties(b).total,0);
  reject(()=>f.act(b,'join',id),'PARTY_OVER');
  assert.equal(f.store.getParties(a).remaining,0);f.advance(23*3600000);
  assert.equal(f.store.getParties(a).remaining,1);assert.equal(f.store.getParties(a).counts.public,1);
});

test('private invitations follow current friendship, not station, guessed ids or prior RSVPs',t=>{
  const f=fixture(t),h=f.user('开派对的'),a=f.user('朋友'),other=f.user('陌生人');
  f.friends(a,h);
  const result=f.host(h,privateDraft),id=result.receipt.id;
  const board=(me,kind='private')=>f.store.getParties(me,{kind,id});
  assert.equal(board(a).total,1);assert.equal(board(other).total,0);
  assert.deepEqual(board(a).selected.host,{account:h,name:'开派对的'});
  assert.equal(board(a,'public').selected,null);assert.equal(board(other).selected,null);
  reject(()=>f.act(other,'join',id),'PARTY_MISSING');
  assert.equal(f.act(a,'join',id).selected.enrolled,1);assert.ok(f.act(a,'join',id).receipt.replayed);
  assert.equal(f.act(a,'leave',id).selected.joined,false);assert.ok(f.act(a,'leave',id).receipt.replayed);
  f.move(a);
  reject(()=>f.act(a,'checkIn',id),'PARTY_LOCATION');
  f.move(a,h,'home','active',2);reject(()=>f.act(a,'checkIn',id),'PARTY_LOCATION');
  f.move(a,h,'home','active');reject(()=>f.act(a,'checkIn',id,'stale'),'PARTY_LOCATION');
  f.store.savePosition(a,{scene:'2',visitOwner:''});
  reject(()=>f.act(a,'checkIn',id),'PARTY_LOCATION');
  f.move(a,h);
  const signed=f.act(a,'checkIn',id);
  assert.equal(signed.selected.checked,true);assert.equal(signed.selected.joined,true);
  assert.equal(signed.counts.checkIns,1);assert.equal(signed.selected.enrolled,1);
  reject(()=>f.act(a,'leave',id),'PARTY_SIGNED');
  f.move(h);f.act(h,'checkIn',id);
  assert.equal(board(a).selected.enrolled,1);assert.equal(board(a).selected.checkedCount,2);
  f.store.removeFriend(a,h);
  assert.equal(board(a).selected,null);reject(()=>f.act(a,'checkIn',id),'PARTY_MISSING');
  assert.equal(board(a).counts.checkIns,1);
  const pub=f.host(other).receipt.id;
  assert.ok(f.store.getParties(a,{id:pub}).selected);
  f.store.blockFriend(other,a);
  assert.equal(f.store.getParties(a,{id:pub}).selected,null);
  reject(()=>f.act(a,'join',pub),'PARTY_MISSING');
  const more=f.host(a).receipt.id;assert.equal(f.store.getParties(other,{id:more}).selected,null);
});

test('Beijing midnight, scheduling, overlapping starts and cancellation boundaries survive reopen',t=>{
  const f=fixture(t),h=f.user(),a=f.user();
  f.advance(11*3600000+44*minute);f.friends(h,a);
  const midnight=f.now+16*minute;
  const host=(n,start)=>f.host(h,{...privateDraft,requestId:'private-0'+n,start});
  const p=host(1,midnight);
  assert.equal(p.selected.status,'planned');assert.equal(p.remaining,2);
  f.advance(minute);const id=p.receipt.id;
  assert.equal(f.store.getParties(a,{kind:'private',id}).selected.status,'soon');
  reject(()=>f.act(a,'checkIn',id),'PARTY_EARLY');reject(()=>f.act(a,'cancel',id),'PARTY_HOST');
  reject(()=>host(2,midnight),'PARTY_BUSY');
  const alt=host(2,midnight+slot).receipt.id;
  assert.equal(f.act(h,'cancel',alt).selected,null);assert.equal(f.act(h,'cancel',alt).receipt.replayed,true);
  const last=host(3,midnight+slot);assert.equal(last.remaining,0);assert.equal(last.counts.private,2);
  reject(()=>host(4,midnight+2*slot),'PARTY_QUOTA');
  f.reopen();f.advance(15*minute);
  assert.equal(f.store.getParties(h,{kind:'private'}).remaining,3);
  reject(()=>host(5,0),'PARTY_BUSY');
  f.move(a,h);assert.equal(f.act(a,'checkIn',id).selected.status,'live');
  f.advance(slot);reject(()=>f.act(h,'cancel',last.receipt.id),'PARTY_STARTED');
  assert.equal(f.store.getParties(h,{kind:'private'}).total,1);
});
test('list pages are bounded, sorted and separate from a selected party on another page',t=>{
  const f=fixture(t),viewer=f.user(),record=[];
  for(let i=11;i>=1;i--)record.unshift(f.host(f.user(),{start:f.now+i*slot}).receipt.id);
  const p1=f.store.getParties(viewer,{id:record.at(-1)});
  assert.equal(p1.total,11);assert.equal(p1.entries.length,8);assert.equal(p1.pages,2);
  assert.deepEqual(p1.entries.map(x=>x.id),record.slice(0,8));assert.equal(p1.selected.id,record.at(-1));
  const p2=f.store.getParties(viewer,{page:90000});assert.equal(p2.page,2);
  assert.deepEqual(p2.entries.map(x=>x.id),record.slice(8));
  for(const query of [{id:'bad'},{kind:'all'},{page:1.5},{account:viewer},{page:0},{page:1000001}])
    reject(()=>f.store.getParties(viewer,query),'PARTY_FIELDS');
});

test('same-origin HTTP + real cookie and room: duplicate clicks, wrong session and private home check-in',async t=>{
  const root=resolve('work/test-databases');mkdirSync(root,{recursive:true});
  const dir=mkdtempSync(join(root,'parties-api-'));
  let now=Date.UTC(2026,11,14,4);
  const game=await createGameServer({dataFile:join(dir,'world.sqlite'),now:()=>now,secureCookies:false,apiOptions:{rateLimits:false}});
  const sockets=[];
  t.after(async()=>{
    for(const ws of sockets)ws.terminate();
    await game.close();
    assert.ok(resolve(dir).startsWith(root+sep));rmSync(dir,{recursive:true,force:true});
  });
  await game.listen(0,'127.0.0.1');
  const origin='http://127.0.0.1:'+game.server.address().port,store=game.store;
  function user(name){
    const {account}=store.createUser({name,passwordHash:'scrypt$isolated'});
    const cookie='box_session='+store.createSession(account).token;
    return {account,cookie};
  }
  const host=user('房主盒子'),visitor=user('来帮忙的');
  store.respondFriend(host.account,store.requestFriend(visitor.account,host.account).request.id,'accept');
  const pub=draft(now),priv={...draft(now),...privateDraft,requestId:'private-a1',start:now+slot};
  async function request(body,{cookie=visitor.cookie,url=body?'/api/parties/action':'/api/parties',from=origin}={}){
    const response=await fetch(origin+url,{method:body?'POST':'GET',headers:{Cookie:cookie,
      ...(body?{Origin:from,'Content-Type':'application/json'}:{})},body:body&&JSON.stringify(body)});
    return {status:response.status,...await response.json()};
  }
  const until=async(fn)=>{
    const end=Date.now()+4000;
    while(Date.now()<end){const value=fn();if(value)return value;await new Promise(r=>setTimeout(r,8));}
    assert.fail('expected an authenticated room event');
  };
  const ws=new WebSocket(origin.replace('http:','ws:')+'/ws',{origin,headers:{Cookie:visitor.cookie}}),packets=[];
  ws.on('message',raw=>packets.push(JSON.parse(raw)));ws.on('error',()=>{});sockets.push(ws);await once(ws,'open');
  async function enter(scene,owner='',server=1){
    const after=packets.length;
    ws.send(JSON.stringify({type:'join',server,scene,owner}));
    await until(()=>packets.slice(after).some(p=>p.type==='presence'&&p.self.scene===scene&&p.self.server===server));
  }
  const asHost={cookie:host.cookie};
  assert.equal((await request(null,{cookie:''})).status,401);
  for(const query of ['kind=private&kind=public','page=0','page=01','id=broken','owner=you','kind=public&x=1'])
    assert.equal((await request(null,{url:'/api/parties?'+query})).status,400);
  assert.equal((await request(null,{url:'/api/parties/action'})).status,405);
  assert.equal((await request(pub,{from:'https://example.invalid'})).status,403);
  assert.equal((await request(pub,{url:'/api/parties/action?server=1'})).status,400);
  assert.equal((await request({...pub,account:host.account})).status,400);
  const hosted=await Promise.all([request(pub,asHost),request(pub,asHost)]);
  assert.deepEqual(hosted.map(x=>x.status),[200,200]);
  assert.deepEqual(hosted.map(x=>x.receipt.replayed).sort(),[false,true]);
  const id=hosted[0].receipt.id,sign={action:'checkIn',id};
  assert.equal((await request({action:'join',id})).selected.joined,true);
  assert.equal((await request({...sign,server:1})).status,400);
  await enter('9','',2);
  assert.equal((await request(sign)).code,'PARTY_LOCATION');
  await enter('9');
  assert.equal((await request(sign,{cookie:'box_session='+store.createSession(visitor.account).token})).code,'PARTY_LOCATION');
  const signed=await Promise.all([request(sign),request(sign)]);
  assert.deepEqual(signed.map(x=>x.receipt.replayed).sort(),[false,true]);
  const stats=await request();assert.equal(stats.counts.checkIns,1);assert.equal(stats.entries[0].checkedCount,1);
  assert.deepEqual(Object.keys(stats.entries[0].host).sort(),['account','name']);
  assert.doesNotMatch(JSON.stringify(stats),/passwordHash|session|inventory|coins|notifyAccounts|profile/);
  const homeId=(await request(priv,asHost)).receipt.id;now+=slot;
  await enter('home',visitor.account);const check={action:'checkIn',id:homeId};
  assert.equal((await request(check)).code,'PARTY_LOCATION');
  await enter('home',host.account);
  assert.equal((await request(check)).counts.checkIns,2);
  store.removeFriend(host.account,visitor.account);
  assert.equal((await request(check)).status,404);
});

test('第五季同期的精灵联谊只在公共主题里，签到不产生经验或联谊结果',t=>{
  const f=fixture(t),host=f.user('星光晚会'),pal=f.user('桃花派对'),other=f.user('爱吃草莓');
  f.friends(host,pal);
  const topic='精灵联谊',publicBoard=f.store.getParties(host);
  assert.deepEqual(publicBoard.topics.filter(s=>s.startsWith('精灵')),['精灵切磋',topic]);
  assert.equal(f.store.getParties(host,{kind:'private'}).topics.includes(topic),false);
  reject(()=>f.host(host,{...privateDraft,topic}),'PARTY_FIELDS');
  for(const [account,id] of [[host,'seedBaby'],[pal,'dropBaby']]){
    const {egg}=f.store.chooseStarterEgg(account,id);
    const {hatched}=f.store.spiritAction(account,{action:'instantHatch',eggId:egg.eggId});
    f.store.spiritAction(account,{action:'follow',instanceId:hatched.instanceId});
    f.move(account,'','2');
  }
  const before=[host,pal].map(a=>f.store.getProfile(a));
  const {receipt:{id}}=f.host(host,{topic,scene:'2'});
  assert.equal(f.host(host,{topic,scene:'2'}).receipt.replayed,true);
  reject(()=>f.host(host,{scene:'2'}),'PARTY_REQUEST_CONFLICT');
  assert.equal(f.store.getParties(other,{id}).selected.title,topic);
  f.act(pal,'join',id);f.act(host,'checkIn',id);f.act(pal,'checkIn',id);
  f.reopen();
  const card=f.store.getParties(other,{id}).selected;
  assert.equal(card.title,topic);assert.equal(card.checkedCount,2);assert.equal(card.enrolled,1);
  assert.equal(JSON.stringify(card).includes(pal),false);
  assert.deepEqual([host,pal].map(a=>f.store.getProfile(a)),before);
  assert.equal(f.store.spiritMeetOffer(host,pal).xp,10);
  f.advance(slot);assert.equal(f.store.getParties(pal,{id}).selected,null);
});
