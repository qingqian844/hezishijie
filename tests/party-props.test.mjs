import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {Readable} from 'node:stream';
import {createApi} from '../server/api.mjs';
import {createStore} from '../server/store.mjs';
import {createPartyStore} from '../server/party-store.mjs';
import {yardDay} from '../server/home-growth.mjs';

const start=Date.parse('2026-07-07T23:45:00+08:00'),slot=1800000;
const prop=(id,itemId='12133')=>({action:'tryProp',id,itemId});
const expected=(row,account,at,itemId='12133')=>({prop:{
  account,id:row.id,itemId,server:row.server,scene:row.scene,owner:row.kind==='private'?row.host.account:'',at,end:row.end
}});
const denied=(fn,code='PARTY_LOCATION')=>assert.throws(fn,{code});
function setup(t){
  let n=7512406,time=start;
  const actors=new Map(),notifications=[],now=()=>time;
  const store=createStore({filename:':memory:',now,accountNumber:()=>String(++n),
    getLiveActor:(account,{sessionId})=>actors.get(account)?.sessionId===sessionId?actors.get(account):null});
  t.after(()=>store.close());
  const api=createApi({store,now,rateLimits:false,onProfile:p=>notifications.push(p)});
  function player(name){
    const {account}=store.createUser({name,passwordHash:'scrypt$party-test-only'});
    const ctx=store.createSession(account);
    function enter(scene='1',owner='',server=1){
      store.savePosition(account,{scene,server,visitOwner:owner});
      actors.set(account,{sessionId:ctx.sessionId,scene,server,owner,teamId:null});
    }
    enter();
    const act=body=>store.partyAction(account,body,ctx);
    const check=id=>act({action:'checkIn',id});
    const host=(kind='public',begin=0)=>act({action:'host',requestId:randomUUID(),day:yardDay(time),kind,server:1,
      topic:'Happy聚会活动',scene:kind==='private'?'home':'1',start:begin}).selected;
    async function post(body,status=200,suffix='',during){
      const raw=Buffer.from(JSON.stringify(body));
      async function* parts(){yield raw.subarray(0,1);during?.();yield raw.subarray(1);}
      const req=Object.assign(Readable.from(parts()),{
        method:'POST',url:'/api/parties/action'+suffix,socket:{remoteAddress:'127.0.0.1'},
        headers:{host:'local.invalid',origin:'http://local.invalid',cookie:'box_session='+ctx.token,
          'content-type':'application/json','content-length':String(raw.length)}
      });
      let code,result;
      await api(req,{writeHead(n){code=n;},end(raw){result=JSON.parse(raw);this.writableEnded=true;}});
      assert.equal(code,status,result.message);return result;
    }
    return {account,ctx,enter,host,check,act,post};
  }
  return {store,player,actors,notifications,now,tick(ms){time+=ms;}};
}

test('派对试用 · 报名不等于签到，四件物品均只授权本人当次演出，不改账户、派对板和其他人',async t=>{
  const {store,player,notifications,now}=setup(t),a=player('草莓'),b=player('橘子');
  const row=a.host(),id=row.id;
  denied(()=>a.act(prop(id)),'PARTY_CHECK_IN');
  b.act({action:'join',id});a.check(id);
  assert.equal((await b.post(prop(id),409)).code,'PARTY_CHECK_IN');
  b.check(id);
  const snapshots=()=>[a,b].map(p=>[store.getProfile(p.account),store.getParties(p.account,{id})]);
  const before=snapshots();
  for(const item of ['12133','12134','12136','12135','12133']){
    assert.deepEqual(await b.post(prop(id,item)),expected(row,b.account,now(),item));
  }
  assert.deepEqual(a.act(prop(id)),expected(row,a.account,now()));
  assert.deepEqual(snapshots(),before);assert.deepEqual(notifications,[]);
});

test('派对试用 · 按场区分签到，跨北京午夜不断场，结束瞬间、未开场及已取消不放行',t=>{
  const {player,tick,now}=setup(t),a=player('小花'),b=player('小雨'),c=player('大风');
  const one=a.host(),second=b.host('public',start+slot/2),cancelled=c.host('public',start+slot/2);
  b.check(one.id);c.act({action:'cancel',id:cancelled.id});
  denied(()=>c.act(prop(cancelled.id)),'PARTY_OVER');
  tick(slot/2-1);denied(()=>b.act(prop(second.id)),'PARTY_EARLY');
  tick(1);assert.deepEqual(b.act(prop(one.id)),expected(one,b.account,now()));
  denied(()=>b.act(prop(second.id)),'PARTY_CHECK_IN');
  b.check(second.id);assert.deepEqual(b.act(prop(second.id)),expected(second,b.account,now()));
  tick(slot/2-1);assert.equal(b.act(prop(one.id)).prop.at,one.end-1);
  tick(1);denied(()=>b.act(prop(one.id)),'PARTY_OVER');
  assert.deepEqual(b.act(prop(second.id)),expected(second,b.account,now()));
});

test('派对试用 · 旧签到回单不能代替当前房间，站台、场景、房主、驻地、会话和断线逐项复核',t=>{
  const {store,player,actors,now}=setup(t),a=player('新月'),b=player('晴天');
  const row=a.host(),id=row.id,play=()=>b.act(prop(id));b.check(id);
  b.enter('2');assert.ok(b.check(id).receipt.replayed);denied(play);
  b.enter('1','',2);denied(play);b.enter();
  const own=actors.get(b.account);
  for(const change of [{server:2},{scene:'2'},{owner:a.account},{teamId:2},{sessionId:'other'}]){
    actors.set(b.account,{...own,...change});denied(play);
  }
  actors.delete(b.account);denied(play);b.enter();
  for(const patch of [{scene:'2'},{server:2},{visitOwner:a.account}]){
    store.savePosition(b.account,patch);denied(play);b.enter();
  }
  denied(()=>store.partyAction(b.account,prop(id)));
  const old={...b.ctx};Object.assign(b.ctx,store.createSession(b.account));denied(play);b.enter();
  denied(()=>store.partyAction(b.account,prop(id),old));
  assert.deepEqual(play(),expected(row,b.account,now()));
});

test('派对试用 · 私人派对只在主办人院子，遵守访客权限，原室内门锁不锁院子',t=>{
  const {store,player,actors,now}=setup(t),a=player('绿叶'),b=player('露珠');
  const friends=()=>store.respondFriend(a.account,store.requestFriend(b.account,a.account).request.id,'accept');
  const row=a.host('private'),id=row.id,play=()=>b.act(prop(id));
  denied(play,'PARTY_MISSING');friends();
  a.enter('home',a.account);b.enter('home',a.account);
  a.check(id);b.check(id);
  assert.deepEqual(a.act(prop(id)),expected(row,a.account,now()));
  assert.deepEqual(play(),expected(row,b.account,now()));
  actors.get(b.account).owner=b.account;denied(play);
  b.enter('home',a.account);store.savePosition(b.account,{visitOwner:b.account});denied(play);
  b.enter('home',b.account);denied(play);b.enter('home',a.account);
  a.enter('garden1',a.account);store.homeAction(a.account,{action:'lockRooms',locked:true});
  denied(()=>a.act(prop(id)));
  denied(()=>store.resolveVisit(b.account,a.account,'garden1'),'HOME_LOCKED');
  assert.deepEqual(play(),expected(row,b.account,now()));
  store.removeFriend(a.account,b.account);denied(play,'PARTY_MISSING');
  friends();store.blockFriend(a.account,b.account);denied(play,'PARTY_MISSING');
});

test('派对试用 · 只认配置中的四个字符串编号，不接受替人投放，读请求体途中离场或退出即失效',async t=>{
  const {store,player}=setup(t),a=player('星空'),b=player('海水');
  const row=a.host(),id=row.id,body=prop(id);
  b.check(id);
  for(const itemId of [12133,'12132','12137','012133',null,[],{}])denied(()=>b.act(prop(id,itemId)),'PARTY_FIELDS');
  for(const fields of [{id:'bad'},{target:a.account},{price:5},{owner:a.account},{at:start},{server:1},{confirmed:true}]){
    denied(()=>b.act({...body,...fields}),'PARTY_FIELDS');
  }
  assert.equal((await b.post({action:'tryProp',id},400)).code,'PARTY_FIELDS');
  assert.equal((await b.post(body,400,'?scene=1')).code,'PARTY_FIELDS');
  assert.equal((await b.post(body,409,'',()=>b.enter('4'))).code,'PARTY_LOCATION');
  b.enter();store.blockFriend(b.account,a.account);
  assert.equal((await b.post(body,404)).code,'PARTY_MISSING');
  store.unblockFriend(b.account,a.account);store.blockFriend(a.account,b.account);
  denied(()=>b.act(body),'PARTY_MISSING');store.unblockFriend(a.account,b.account);
  assert.equal((await b.post(body,401,'',()=>store.deleteSession('box_session='+b.ctx.token))).code,'AUTH_REQUIRED');
});

test('派对试用 · SQLite 只读模式可重复核验，逐次调用小家访问检查，不写入记录或调用结算',t=>{
  const db=new DatabaseSync(':memory:');t.after(()=>db.close());
  db.exec(`CREATE TABLE users(account TEXT PRIMARY KEY,profile TEXT);
    CREATE TABLE social_blocks(actor TEXT,target TEXT);
    CREATE TABLE friendships(account_low TEXT,account_high TEXT);
    INSERT INTO users VALUES ('7512407','{}'),('7512408','{}');
    INSERT INTO friendships VALUES ('7512407','7512408');`);
  const account='7512408',owner='7512407',id=randomUUID(),sessionId='present';
  let closed=false,checks=0;
  const {partyAction}=createPartyStore({db,now:()=>start,transaction:assert.fail,run:assert.fail,
    requireProfile:()=>({account,server:1,scene:'home',visitOwner:owner}),
    getLiveActor:(me,ctx)=>me===account&&ctx.sessionId===sessionId?{server:1,scene:'home',owner}:null,
    resolveVisit:(me,host,room)=>{
      assert.deepEqual([me,host,room],[account,owner,'home']);checks++;
      if(closed)throw Object.assign(new Error('访客权限变更'),{code:'VISIT_FORBIDDEN'});
    }});
  db.prepare('INSERT INTO parties VALUES(?,?,?,?,?,?,?,?,?,?,?,NULL)').run(
    id,owner,randomUUID(),'private','Happy聚会活动','home',1,yardDay(start),start,start,start+slot);
  db.prepare('INSERT INTO party_attendees VALUES(?,?,?,?)').run(id,account,start,start);
  db.exec('PRAGMA query_only=ON');
  const play=()=>partyAction(account,prop(id),{sessionId});
  assert.equal(play().prop.owner,owner);assert.equal(play().prop.owner,owner);
  closed=true;denied(play,'VISIT_FORBIDDEN');assert.equal(checks,3);
});
