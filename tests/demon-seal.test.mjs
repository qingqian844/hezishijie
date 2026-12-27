import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {Readable} from 'node:stream';
import {createApi} from '../server/api.mjs';
import {createStore} from '../server/store.mjs';
import {nextSealVisit} from '../server/realtime.mjs';
import {WORLD_BATTLE_RULES as R} from '../server/world-battle-catalog.mjs';

const err=s=>({code:'DEMON_SEAL_'+s});
const start=Date.parse('2012-05-03T12:00:00+08:00');
const route=[
  ['start'],...Array(9).fill(['scroll','dinosaur']),['restore','treeHouse'],['bobo','2'],
  ...Array(5).fill(['lamp','2']),['continue'],['master','1'],['peak','mouth'],
  ['ask','ditch'],['return','ditch'],['cotton','5'],['tree','5'],['heat','volcano'],
  ...Array(3).fill(['ice','2']),['crater','volcano'],['space','10'],['smile']
];
function order({story:{step,ticket}},action=route[step]?.[0]){
  return {action,step,ticket,requestId:randomUUID(),confirmed:true};
}
function game(t){
  let number=7512406,time=start,paused=false;
  const actors=new Map(),notifications=[],now=()=>time;
  const store=createStore({filename:':memory:',now,accountNumber:()=>String(++number),getPresence:a=>actors.get(a),
    getLiveActor:(a,c)=>actors.get(a)?.sessionId===c?.sessionId?actors.get(a):null,isDeploymentDraining:()=>paused});
  t.after(()=>store.close());
  const api=createApi({store,now,rateLimits:false,onProfile:p=>notifications.push(p)});
  function player(name='笑脸'){
    const {account}=store.createUser({name,passwordHash:'scrypt$demon-seal-test-only'});
    const ctx=store.createSession(account);
    function enter(scene='1',server=1,owner='',teamId=null){
      const sealVisit=nextSealVisit(actors.get(account)??{},{scene,server});
      store.savePosition(account,{scene,server,visitOwner:owner,visitTeamId:teamId});
      actors.set(account,{account,sessionId:ctx.sessionId,room:true,online:true,authenticated:true,
        scene,server,owner,teamId,sealVisit});
    }
    function login(){
      const {scene,server,owner,teamId}=actors.get(account);
      actors.delete(account);Object.assign(ctx,store.createSession(account));enter(scene,server,owner,teamId);
    }
    enter();
    const read=()=>store.getDemonSeal(account,ctx);
    const send=b=>store.demonSealAction(account,b,ctx);
    const wear=hat=>store.updateProfile(account,{outfit:{hat}});
    const act=(action,extra={})=>store.worldBattleAction(account,{action,requestId:randomUUID(),...extra},ctx);
    function advance(until){
      for(let i=read().story.step;i<until;i++){
        const [action,scene]=route[i];
        if(action==='scroll')enter('beach');
        if(action==='peak')enter('forest');
        if(action==='ice')enter('3');
        if(action==='ask'){
          enter('matou');
          store.rentQuayGear(account,{item:'shark',days:1,requestId:randomUUID()},ctx);
        }
        if(action==='return')wear('shark');
        if(action==='space'){
          enter('mall');store.claimGift(account,'space',ctx);wear('space');
        }
        if(scene)enter(scene);
        const before=read(),v=send(order(before));
        assert.equal(v.receipt.action,action);assert.equal(v.story.step,i+1);
        assert.equal(v.profile.demonSeal.step,i+1);assert.notEqual(v.story.ticket,before.story.ticket);
        assert.equal(v.profile.coins,before.profile.coins);assert.deepEqual(v.profile.inventory,before.profile.inventory);
      }
    }
    function gear(){
      enter('stonehenge');act('camp-choose',{camp:'konglong'});
    }
    function boss(den='mos01'){
      const scope=den.startsWith('mos')?{station:1,den}:{};
      if(scope.den)enter('mosNest');
      enter(den);
      for(const weapon of ['fireball','icebomb'])act('boss-supply',{...scope,weapon});
      const {receipt}=act('boss-start',scope);time+=R.boss.warnMs;
      return {...scope,bossId:receipt.bossId};
    }
    async function http(body,status=200,suffix='',during){
      const bytes=Buffer.from(JSON.stringify(body??{})),host='local.invalid';
      async function* parts(){yield bytes.subarray(0,1);during?.();yield bytes.subarray(1);}
      const req=Readable.from(parts());
      Object.assign(req,{method:body?'POST':'GET',url:'/api/demon-seal'+(body?'/action':'')+suffix,
        socket:{remoteAddress:'127.0.0.1'},headers:{host,origin:'http://'+host,cookie:'box_session='+ctx.token,
          'content-type':'application/json','content-length':String(bytes.length)}});
      let code,result;
      await api(req,{writeHead(n){code=n;},end(raw){result=JSON.parse(raw);this.writableEnded=true;}});
      assert.equal(code,status,result.message);return result;
    }
    return {account,ctx,enter,login,send,read,advance,http,act,gear,boss,wear};
  }
  return {store,player,actors,notifications,now,tick(ms){time+=ms;},pause(v){paused=v;}};
}

test('封印 · 先接后上岛，共九趟。坐标、刷新、切站、断线和过期采集票均不多计',t=>{
  const h=game(t),p=h.player();
  p.enter('beach');p.enter('dinosaur');p.advance(1);
  assert.equal(p.read().story.visitReady,false);
  assert.throws(()=>p.send(order(p.read())),err('ENTRY'));
  p.enter('beach');p.enter('dinosaur',2);assert.equal(p.read().story.visitReady,false);
  p.enter('beach');p.enter('dinosaur');const first=p.read();
  assert.equal(first.story.visitReady,true);assert.equal(first.story.scrolls,0);
  assert.deepEqual(p.read(),first);
  h.store.savePosition(p.account,{x:20,y:30});p.enter('dinosaur');
  assert.equal(p.read().story.ticket,first.story.ticket);
  const body=order(first),one=p.send(body);
  assert.equal(one.story.scrolls,1);assert.equal(one.story.visitReady,false);
  assert.equal(p.send(body).replayed,true);
  assert.throws(()=>p.send({...body,requestId:randomUUID()}),err('ORDER'));
  assert.throws(()=>p.send(order(one)),err('ENTRY'));
  p.enter('beach');p.enter('dinosaur');const abandoned=order(p.read());
  p.enter('beach');p.enter('dinosaur');
  assert.throws(()=>p.send(abandoned),err('STALE'));
  p.login();assert.equal(p.read().story.visitReady,false);
  p.advance(10);const gathered=p.read();
  assert.equal(gathered.story.scrolls,9);assert.equal(gathered.story.visitReady,false);
  assert.equal(gathered.story.history.filter(r=>r.action==='scroll').length,9);
  assert.throws(()=>p.send(order(gathered,'scroll')),err('ORDER'));
  p.advance(11);const old=p.send(body);
  assert.deepEqual(old.receipt,one.receipt);assert.equal(old.story.scrolls,0);
  assert.deepEqual(old.profile.inventory,first.profile.inventory);
  assert.equal(old.profile.caterpillar,undefined);
});

test('封印 · 五盏逐一确认，两章分别接取，第一盏只认从恐龙丛林新进的龙嘴',t=>{
  const h=game(t),p=h.player();p.advance(12);
  assert.equal(p.read().story.lamps,0);p.enter('1');
  assert.throws(()=>p.send(order(p.read())),err('PLACE'));
  for(let i=1;i<=5;i++){
    p.advance(12+i);
    assert.equal(p.read().story.lamps,i);assert.equal(p.read().story.placed,0);
  }
  assert.throws(()=>p.send(order(p.read(),'master')),err('ORDER'));
  p.enter('home',1,p.account);assert.throws(()=>p.send(order(p.read())),err('PLACE'));
  p.enter('1');p.advance(19);
  p.enter('mouth');assert.throws(()=>p.send(order(p.read())),err('ENTRY'));
  p.enter('forest');p.enter('mouth',2);assert.equal(p.read().story.visitReady,false);
  p.enter('forest');p.enter('mouth');
  const climb=order(p.read());p.login();
  assert.equal(p.read().story.visitReady,false);assert.throws(()=>p.send(climb),err('STALE'));
  p.enter('forest');p.enter('mouth');
  const top=p.send(order(p.read()));
  assert.equal(top.story.placed,1);assert.equal(top.story.lamps,4);assert.equal(top.story.visitReady,false);
  assert.equal(top.profile.pandaStory,undefined);
  p.enter('ditch');assert.throws(()=>p.send(order(p.read())),err('HAT'));
});

test('封印 · 作作只认问过后的本人编号洞有效伤害，旧回单、野外、旁观及回血均不算',t=>{
  const h=game(t),p=h.player(),other=h.player('星芒');
  assert.equal(h.store.recordSealHit,undefined);
  p.advance(20);p.gear();
  const early=p.boss('mos02');
  const pre={...early,requestId:randomUUID(),weapon:'fireball'};
  assert.ok(p.act('boss-hit',pre).receipt.damage>0);
  p.advance(21);
  const before=order(p.read());assert.throws(()=>p.send(before),err('BATTLE'));
  assert.throws(()=>p.send({...before,hit:true}),err('FIELDS'));
  assert.equal(p.act('boss-hit',pre).replayed,true);assert.equal(p.read().story.hit,null);
  p.wear('konglong');
  const outside=p.boss('volcano');
  assert.ok(p.act('boss-hit',{...outside,weapon:'icebomb'}).receipt.damage>0);
  assert.equal(p.read().story.hit,null);
  const den=p.boss('mos12'),scope={station:1,den:'mos12'};
  other.gear();other.enter('mosNest');other.enter('mos12');
  other.act('boss-supply',{...scope,weapon:'fireball'});
  assert.ok(other.act('boss-hit',{...den,weapon:'fireball'}).receipt.damage>0);
  assert.equal(p.read().story.hit,null);assert.equal(other.read().story.hit,null);
  h.tick(R.boss.phaseMs);
  const healing=p.act('boss-hit',{...den,weapon:'icebomb',aimPhase:'ice'}).receipt;
  assert.equal(healing.damage,0);assert.ok(healing.healed>0);assert.equal(p.read().story.hit,null);
  h.tick(R.boss.hitMs);
  const hit={...den,weapon:'fireball',requestId:randomUUID()};
  const shot=p.act('boss-hit',hit);
  assert.ok(shot.receipt.damage>0);assert.ok(shot.worldBattles.boss.hp>0);
  const mark={scene:'mos12',server:1,at:h.now()};
  assert.deepEqual(p.read().story.hit,mark);
  const saved=p.read().profile;
  assert.equal(p.act('boss-hit',hit).replayed,true);assert.deepEqual(p.read().profile,saved);
  h.tick(R.boss.hitMs);p.act('boss-hit',{...den,weapon:'fireball'});
  assert.deepEqual(p.read().story.hit,mark);
  p.enter('ditch');assert.throws(()=>p.send(order(p.read())),err('HAT'));
  p.wear('shark');assert.throws(()=>p.send(before),err('STALE'));
  p.login();const back=p.send(order(p.read()));
  assert.equal(back.story.placed,2);assert.deepEqual(back.story.hit,mark);
});

test('封印 · 棉花只在手记，三趟乐园收冰淇淋，交完第五盏和微笑无新奖',t=>{
  const h=game(t),p=h.player();
  p.advance(21);p.gear();
  p.act('boss-hit',{...p.boss(),weapon:'fireball'});p.advance(22);
  const inventory=p.read().profile.inventory,farm=h.store.getFarm(p.account).farm;
  p.advance(23);assert.equal(p.read().story.cotton,true);
  p.advance(24);const tree=p.read();
  assert.equal(tree.story.placed,3);assert.equal(tree.story.cotton,false);
  assert.deepEqual(tree.profile.inventory,inventory);assert.deepEqual(h.store.getFarm(p.account).farm,farm);
  p.advance(25);p.enter('2',2);assert.throws(()=>p.send(order(p.read())),err('ENTRY'));
  p.enter('3');p.enter('2');const orderIce=order(p.read());
  const ice=p.send(orderIce);assert.equal(ice.story.ice,1);
  h.store.savePosition(p.account,{x:476,y:219});p.enter('2');
  assert.equal(p.read().story.visitReady,false);
  assert.throws(()=>p.send(order(p.read())),err('ENTRY'));
  p.enter('3');p.enter('2');p.login();assert.equal(p.read().story.visitReady,false);
  p.advance(28);assert.equal(p.read().story.ice,3);
  p.advance(29);assert.equal(p.read().story.ice,0);assert.equal(p.read().story.placed,4);
  p.enter('10');assert.throws(()=>p.send(order(p.read())),err('HAT'));
  p.advance(30);const all=p.read();
  assert.equal(all.story.lamps,0);assert.equal(all.story.placed,5);assert.equal(all.story.done,false);
  const done=p.send(order(all));
  assert.equal(done.story.step,31);assert.equal(done.story.done,true);
  assert.equal(done.profile.coins,tree.profile.coins);assert.deepEqual(done.profile.inventory,all.profile.inventory);
  assert.deepEqual(done.story.history.map(r=>r.action),route.map(r=>r[0]));
  assert.ok(done.story.history.every(r=>Object.keys(r).sort().join(',')==='action,at,scene,server'));
  assert.throws(()=>p.send(order(done,'smile')),err('ORDER'));
  p.enter('1',3);p.login();
  const old=p.send(orderIce);
  assert.deepEqual(old.receipt,ice.receipt);assert.equal(old.replayed,true);
  assert.equal(old.story.done,true);assert.equal(old.story.ice,0);assert.equal(old.story.server,3);
  assert.deepEqual(old.profile,p.read().profile);
});

test('封印 API · 未确认、代填进度、跨角色、房间变化、并发与原单重放',async t=>{
  const h=game(t),p=h.player(),q=h.player('花灯');
  assert.equal((await p.http(null,400,'?step=2')).code,'UNKNOWN_FIELD');
  const original=await p.http(),draft=order(original);
  assert.equal((await p.http(draft,400,'?damage=10')).code,'UNKNOWN_FIELD');
  for(const extra of [{confirmed:false},{requestId:'short'},{action:'claim'},{coins:5},{hit:true},
    {sealVisit:'pretend'},{owner:q.account},{step:'0'},{placed:5},{ticket:123}])
    assert.throws(()=>p.send({...draft,...extra}),err('FIELDS'));
  assert.throws(()=>q.send(draft),err('STALE'));
  const expired=await p.http(draft,401,'',()=>{h.store.deleteSession('box_session='+p.ctx.token);p.login();});
  assert.equal(expired.code,'AUTH_REQUIRED');assert.throws(()=>p.send(draft),err('STALE'));
  for(const [scene,owner,team] of [['dada'],['divingroom'],['home',q.account],['tang',p.account,1]]){
    p.enter(scene,1,owner,team);
    const v=await p.http();assert.equal(v.story.step,0);assert.throws(()=>p.send(order(v)),err('PLACE'));
  }
  p.enter();const body=order(await p.http());
  h.pause(true);assert.equal((await p.http(body,503)).code,'DEMON_SEAL_PAUSE');h.pause(false);
  const pair=await Promise.all([p.http(body),p.http(body)]);
  assert.deepEqual(pair.map(r=>r.replayed).sort(),[false,true]);assert.deepEqual(pair[0].receipt,pair[1].receipt);
  assert.throws(()=>p.send({...body,action:'lamp'}),err('CONFLICT'));
  assert.throws(()=>p.send({...body,ticket:'0'.repeat(32)}),err('CONFLICT'));
  p.enter('beach');p.enter('dinosaur');
  const scroll=order(await p.http());
  const answers=await Promise.all([p.http(scroll),p.http(scroll)]);
  assert.equal(answers[0].story.scrolls,1);assert.equal(answers[1].story.scrolls,1);
  h.pause(true);assert.equal((await p.http(body)).replayed,true);
  h.actors.get(p.account).server=2;assert.equal((await p.http(null,409)).code,'DEMON_SEAL_ROOM');
  h.actors.delete(p.account);assert.equal((await p.http(body,409)).code,'DEMON_SEAL_ROOM');
  assert.equal(h.notifications.length,0);assert.equal(q.read().story.step,0);
});
