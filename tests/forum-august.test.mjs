import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {randomUUID} from 'node:crypto';
import {Readable} from 'node:stream';
import {createAugustForum} from '../server/forum-august.mjs';
import {createApi} from '../server/api.mjs';
import {createStore} from '../server/store.mjs';
import {SPORTS_WEEK as week} from '../server/sports-season.mjs';

const first=Date.parse('2012-08-09T00:00:00+08:00'),next=first+week;
const preview=(v,gold)=>({action:'preview',topic:397840,owner:v.account,scene:v.scene,server:v.server,week:v.week,gold});
const guess=(v,requestId=randomUUID())=>({...preview(v.august,v.preview.gold),action:'guess',ticket:v.preview.ticket,requestId,confirmed:true});
const err=s=>({code:'AUGUST_FORUM_'+s});

test('397840 · 查询、预览、封榜与原单重放在只读库成立，跨周后只列本人作答周',t=>{
  const db=new DatabaseSync(':memory:');t.after(()=>db.close());
  db.exec("CREATE TABLE users(account TEXT PRIMARY KEY); INSERT INTO users VALUES ('7512407'),('7512408')");
  let clock=first,writes=0;
  const session={sessionId:randomUUID()};
  const opts={db,now:()=>clock,context:account=>({profile:{account,scene:'coffee2',server:1}}),transaction(fn){
    writes++;db.exec('BEGIN IMMEDIATE');
    try{const v=fn();db.exec('COMMIT');return v;}catch(e){db.exec('ROLLBACK');throw e;}
  }};
  let app=createAugustForum(opts);
  const mine='7512407',other='7512408';
  const current=()=>app.getAugustForum(mine,session).august;
  const send=(body,a=mine)=>app.augustForumAction(a,body,session);
  const read=(start,a=mine)=>send({action:'read',week:start},a).august;
  const changes=()=>db.prepare('SELECT total_changes() n').get().n;
  const initial=changes();
  db.exec('PRAGMA query_only=ON');
  const v=current();
  assert.deepEqual([v.week,v.current,v.ends,v.answer,v.mine],[first,first,next,null,null]);
  assert.equal(read(first-week).answer,38);assert.throws(()=>read(first-2*week),err('WEEK'));
  const low=send(preview(v,0)),high=send(preview(v,302));
  assert.notEqual(low.preview.ticket,high.preview.ticket);
  assert.deepEqual(read(first),v);assert.equal(changes(),initial);assert.equal(writes,0);
  db.exec('PRAGMA query_only=OFF');
  const body=guess(low),won=send(body);
  assert.equal(won.august.mine.gold,0);assert.equal(won.august.answer,null);
  assert.deepEqual(won.august.mine,won.receipt);assert.equal(writes,1);
  db.exec('PRAGMA query_only=ON');
  clock=next;
  assert.deepEqual(current().history,[first]);
  assert.deepEqual(read(first).mine,won.receipt);assert.equal(read(first).answer,38);
  assert.equal(read(first,other).mine,null);
  assert.equal(send(body).replayed,true);assert.equal(writes,1);
  assert.equal(changes(),initial+1);
  db.exec('PRAGMA query_only=OFF');
  app=createAugustForum(opts);clock+=week;
  const later=send(guess(send(preview(current(),302))));
  assert.equal(later.receipt.gold,302);assert.notEqual(later.receipt.id,won.receipt.id);
  clock+=week;
  assert.deepEqual(current().history,[first+2*week,first]);
  assert.equal(current().mine,null);assert.equal(read(first+week*2).answer,38);
  assert.deepEqual(read(first).mine,won.receipt);
  assert.throws(()=>read(first,other),err('WEEK'));
  assert.throws(()=>read(first+week),err('WEEK'));
  assert.deepEqual(send(body).august,read(first));
});

function game(t,time=first){
  let paused=false,number=7512406;
  const actors=new Map(),now=()=>time;
  const store=createStore({filename:':memory:',now,accountNumber:()=>String(++number),
    getLiveActor:(a,c)=>actors.get(a)?.sessionId===c?.sessionId?actors.get(a):null,isDeploymentDraining:()=>paused});
  t.after(()=>store.close());
  const api=createApi({store,now,rateLimits:false});
  function player(name){
    const {account}=store.createUser({name,passwordHash:'scrypt$august-test-only'});
    const ctx=store.createSession(account);
    function enter(scene='1',server=1,owner='',teamId=null){
      store.savePosition(account,{scene,server,visitOwner:owner,visitTeamId:teamId});
      actors.set(account,{account,sessionId:ctx.sessionId,scene,server,owner,teamId});
    }
    function login(){Object.assign(ctx,store.createSession(account));actors.get(account).sessionId=ctx.sessionId;}
    enter();
    const read=()=>store.getAugustForum(account,ctx).august;
    const send=b=>store.augustForumAction(account,b,ctx);
    const pick=gold=>guess(send(preview(read(),gold)));
    async function http(body,status=200,suffix='',during){
      const bytes=Buffer.from(JSON.stringify(body??{})),host='local.invalid';
      async function* parts(){yield bytes.subarray(0,1);during?.();yield bytes.subarray(1);}
      const req=Readable.from(parts());
      Object.assign(req,{method:body?'POST':'GET',url:'/api/forum/august'+(body?'/action':'')+suffix,
        socket:{remoteAddress:'127.0.0.1'},headers:{host,origin:'http://'+host,cookie:'box_session='+ctx.token,
          'content-type':'application/json','content-length':String(bytes.length)}});
      let code,result;
      await api(req,{writeHead(n){code=n;},end(raw){result=JSON.parse(raw);this.writableEnded=true;}});
      assert.equal(code,status,result.message);return result;
    }
    return {account,ctx,enter,login,send,read,pick,http};
  }
  return {store,player,actors,at(ms){assert.ok(ms>=time);time=ms;},pause(flag){paused=flag;}};
}

test('397840 · 必须先预览同一数字，确认后不可改猜，换场、换号与拜访均不能套旧票',t=>{
  const h=game(t),a=h.player('晚风'),b=h.player('清晨'),draft=preview(a.read(),38);
  for(const gold of [-1,303,38.5,null,'38',true,{},[38]])assert.throws(()=>a.send({...draft,gold}),err('FORM'));
  for(const extra of [{claim:true},{action:'claim'},{action:'remove'},{topic:396676},{topic:41894},{name:'其他人'},
    {answer:38},{coins:5000},{confirmed:true}])assert.throws(()=>a.send({...draft,...extra}),err('FORM'));
  const one=a.pick(38),two=a.pick(39);
  assert.throws(()=>a.send({...one,confirmed:false}),err('FORM'));
  assert.throws(()=>a.send({...one,gold:39}),err('STALE'));
  assert.throws(()=>b.send(one),err('ROOM'));
  assert.throws(()=>b.send({...one,owner:b.account}),err('STALE'));
  a.enter('4',2);assert.throws(()=>a.send(one),err('ROOM'));
  assert.throws(()=>a.send({...one,scene:'4',server:2}),err('STALE'));
  a.enter('home',2,b.account);assert.throws(a.read,err('VISIT'));
  a.enter('tang',1,a.account,20);assert.throws(a.read,err('VISIT'));
  a.enter('1');h.actors.get(a.account).scene='4';assert.throws(a.read,err('ROOM'));
  a.enter();a.login();assert.throws(()=>a.send(two),err('STALE'));
  const body=a.pick(37);
  h.pause(true);assert.throws(()=>a.send(body),err('PAUSE'));assert.equal(a.read().mine,null);
  h.pause(false);
  const first=a.send(body);
  assert.throws(()=>a.pick(38),err('LOCKED'));
  assert.throws(()=>a.send({...body,requestId:randomUUID()}),err('LOCKED'));
  for(const change of [{gold:38},{week:next},{requestId:body.requestId.replaceAll('-','')},{server:2}])
    assert.throws(()=>a.send({...body,...change}),err('CONFLICT'));
  a.enter('home',3,a.account);a.login();h.pause(true);
  const old=a.send(body);
  assert.ok(old.replayed);assert.deepEqual(old.receipt,first.receipt);
  assert.deepEqual([old.receipt.scene,old.receipt.server,old.august.scene,old.august.server],['1',1,'home',3]);
  assert.equal(b.read().mine,null);assert.equal(b.read().history.length,0);
});

test('397840 · 与七月四问及 41894 分账，三处共用请求编号也不互认，猜中不变更资产',t=>{
  const h=game(t),a=h.player('晨露'),{account,ctx}=a,requestId=randomUUID(),{store}=h;
  const july=()=>store.getLondonForum(account,ctx).forum;
  const polls=()=>store.getLondonTopics(account,ctx).london;
  const ticket=july().ticket;
  store.londonForumAction(account,{action:'reply',topic:396676,owner:account,server:1,requestId,ticket,
    version:0,confirmed:true,answers:{known:[1,2],favourites:[2],leader:5,gold:30}},ctx);
  store.londonTopicAction(account,{action:'share',topic:41894,owner:account,server:1,week:first,
    version:0,requestId,choice:29,confirmed:true},ctx);
  assert.equal(a.read().mine,null);
  const prior={july:july(),polls:polls()},profile=store.getProfile(account),wallet=store.getBoxCrystals(account);
  const action={...a.pick(38),requestId};
  assert.throws(()=>a.send({...action,ticket}),err('STALE'));
  const result=a.send(action);
  assert.equal(result.replayed,false);assert.equal(result.august.answer,null);
  assert.deepEqual(Object.keys(result).sort(),['august','receipt','replayed']);
  assert.deepEqual({july:july(),polls:polls()},prior);
  assert.equal(prior.july.mine.answers.gold,30);assert.equal(prior.polls.pages[0].choice,29);
  h.at(next);
  const closed=a.send({action:'read',week:first}).august;
  assert.equal(closed.answer,38);assert.equal(closed.mine.gold,38);
  assert.equal(july().mine.claimed,false);
  assert.deepEqual(store.getProfile(account),profile);assert.deepEqual(store.getBoxCrystals(account),wallet);
});

test('397840 API · 周四零点前双击只确认一次，跨周重查读旧单，不把未到账请求带到本周',async t=>{
  const h=game(t,next-10000),a=h.player('夏天'),b=h.player('风铃');
  assert.equal((await a.http(null,400,'?week=2')).code,'UNKNOWN_FIELD');
  assert.equal((await a.http({action:'read',week:first},400,'?gold=2')).code,'UNKNOWN_FIELD');
  const open=(await a.http()).august;
  const pending=guess(await a.http(preview(open,36)));
  const expired=await a.http(pending,401,'',()=>{h.store.deleteSession('box_session='+a.ctx.token);a.login();});
  assert.equal(expired.code,'AUTH_REQUIRED');assert.equal(a.read().mine,null);
  const missed=b.pick(42);
  h.at(next-1);
  const body=guess(await a.http(preview(a.read(),36)),'a'.repeat(32));
  const pair=await Promise.all([a.http(body),a.http(body)]);
  assert.deepEqual(pair.map(r=>r.replayed).sort(),[false,true]);
  assert.equal(pair[0].receipt.at,next-1);assert.deepEqual(pair[0].receipt,pair[1].receipt);
  const late=await b.http(missed,409,'',()=>h.at(next));
  assert.equal(late.code,'AUGUST_FORUM_WEEK');assert.equal(b.read().mine,null);
  const lookup=(await a.http({action:'read',week:first})).august;
  assert.equal(lookup.answer,38);assert.deepEqual(lookup.mine,pair[0].receipt);
  assert.deepEqual(a.read().history,[first]);assert.equal(a.read().mine,null);
  const fresh=await a.http(a.pick(0));
  assert.equal(fresh.receipt.week,next);assert.equal(fresh.august.answer,null);
  const replay=await a.http(body);
  assert.ok(replay.replayed);assert.deepEqual(replay.receipt,lookup.mine);
  assert.deepEqual(a.read().mine,fresh.receipt);
});
