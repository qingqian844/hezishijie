import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {Readable} from 'node:stream';
import {DatabaseSync} from 'node:sqlite';
import {createApi} from '../server/api.mjs';
import {createStore} from '../server/store.mjs';
import {nextRanchVisit} from '../server/realtime.mjs';
import {createCaterpillar} from '../server/caterpillar.mjs';

const err=s=>({code:'CATERPILLAR_'+s});
const start=Date.parse('2012-05-17T12:00:00+08:00');
const route=[
  ['announce','ballRoom'],['meet','4'],['panda','treeHouse'],['flower','mouth'],['giveFlower','treeHouse'],
  ['nest','treeHouse'],['kela','5'],...Array(5).fill(['leaf','ranch']),['giveLeaves','treeHouse'],
  ['visit','5'],['buy','mall'],['mirror','5']
];
function order({story:{step,ticket},profile},action=route[step]?.[0]){
  return {action,step,ticket,requestId:randomUUID(),confirmed:true,
    ...(action==='buy'?{currency:'coins',price:50,balance:profile.coins}:{})};
}
function game(t){
  let number=7512406,time=start,paused=false;
  const actors=new Map(),notifications=[],now=()=>time;
  const store=createStore({filename:':memory:',now,accountNumber:()=>String(++number),
    getLiveActor:(a,c)=>actors.get(a)?.sessionId===c?.sessionId?actors.get(a):null,isDeploymentDraining:()=>paused});
  t.after(()=>store.close());
  const api=createApi({store,now,rateLimits:false,onProfile:p=>notifications.push(p)});
  function player(name='青叶'){
    const {account}=store.createUser({name,passwordHash:'scrypt$caterpillar-test-only'});
    const ctx=store.createSession(account);
    function enter(scene='1',server=1,owner='',teamId=null){
      const ranchVisit=nextRanchVisit(actors.get(account)??{},{scene,server});
      store.savePosition(account,{scene,server,visitOwner:owner,visitTeamId:teamId});
      actors.set(account,{account,sessionId:ctx.sessionId,room:true,scene,server,owner,teamId,ranchVisit});
    }
    function login(){
      const {scene,server,owner,teamId}=actors.get(account);
      actors.delete(account);Object.assign(ctx,store.createSession(account));enter(scene,server,owner,teamId);
    }
    enter();
    const read=()=>store.getCaterpillar(account,ctx);
    const send=b=>store.caterpillarAction(account,b,ctx);
    function hat(){
      enter('matou');
      store.rentQuayGear(account,{item:'shark',days:1,requestId:randomUUID()},ctx);
      enter('ballRoom');
    }
    function advance(until){
      for(let i=read().story.step;i<until;i++){
        const [action,scene]=route[i];
        if(action==='announce')hat();
        if(action==='leaf')enter('5');
        enter(scene);
        const before=read(),v=send(order(before));
        assert.equal(v.receipt.action,action);assert.equal(v.story.step,i+1);
        assert.equal(v.profile.caterpillar.step,i+1);assert.notEqual(v.story.ticket,before.story.ticket);
      }
    }
    async function http(body,status=200,suffix='',during){
      const bytes=Buffer.from(JSON.stringify(body??{})),host='local.invalid';
      async function* parts(){yield bytes.subarray(0,1);during?.();yield bytes.subarray(1);}
      const req=Readable.from(parts());
      Object.assign(req,{method:body?'POST':'GET',url:'/api/caterpillar'+(body?'/action':'')+suffix,
        socket:{remoteAddress:'127.0.0.1'},headers:{host,origin:'http://'+host,cookie:'box_session='+ctx.token,
          'content-type':'application/json','content-length':String(bytes.length)}});
      let code,result;
      await api(req,{writeHead(n){code=n;},end(raw){result=JSON.parse(raw);this.writableEnded=true;}});
      assert.equal(code,status,result.message);return result;
    }
    return {account,ctx,enter,login,send,read,hat,advance,http};
  }
  return {store,player,actors,notifications,at(ms){time=ms;},pause(v){paused=v;}};
}

test('毛毛虫 · 同步房间可阅读，宣传须到歌舞城戴鲨鱼帽，跳跃花只记在本章',t=>{
  const h=game(t),p=h.player(),other=h.player('花蕾');
  const origin=p.read();
  assert.equal(origin.story.step,0);assert.equal(origin.story.done,false);
  assert.equal(origin.story.flower,false);assert.deepEqual(origin.story.history,[]);
  assert.deepEqual(p.read(),origin);assert.throws(()=>p.send(order(origin)),err('PLACE'));
  p.enter('home',1,other.account);
  assert.equal(p.read().story.step,0);assert.throws(()=>p.send(order(p.read())),err('PLACE'));
  p.enter('dada');assert.equal(p.read().story.scene,'dada');
  p.enter('ballRoom');assert.throws(()=>p.send(order(p.read())),err('HAT'));
  p.hat();
  const ready=p.read(),first=order(ready),inventory=ready.profile.inventory;
  other.hat();assert.throws(()=>other.send(first),err('STALE'));
  assert.throws(()=>p.send({...first,action:'meet'}),err('ORDER'));
  const begun=p.send(first);assert.equal(begun.receipt.cost,null);
  assert.throws(()=>p.send({...first,requestId:randomUUID()}),err('ORDER'));
  assert.throws(()=>p.send({...first,ticket:'0'.repeat(32)}),err('CONFLICT'));
  p.advance(3);p.enter('dinosaur');assert.throws(()=>p.send(order(p.read())),err('PLACE'));
  p.advance(4);assert.equal(p.read().story.flower,true);
  p.enter('treeHouse');const hand=p.send(order(p.read()));
  assert.equal(hand.story.flower,false);assert.equal(hand.story.step,5);
  assert.equal(hand.profile.coins,ready.profile.coins);assert.deepEqual(hand.profile.inventory,inventory);
  assert.deepEqual(hand.story.history.map(({action,scene})=>[action,scene]),route.slice(0,5));
  assert.deepEqual(Object.keys(hand.story.history[0]).sort(),['action','at','scene','server']);
  assert.equal(other.read().story.step,0);
  h.at(start+86400000);assert.throws(()=>other.send(order(other.read())),err('HAT'));
  assert.equal(p.read().story.step,5);
});

test('毛毛虫 · 牧场一次真实进场只可采一叶，重读、移动、换站、重连和重复点击不多算',t=>{
  const h=game(t),p=h.player();
  p.advance(7);assert.equal(p.read().story.leafReady,false);
  p.enter('1');p.enter('ranch');
  assert.throws(()=>p.send(order(p.read())),err('ENTRY'));
  p.enter('5');p.enter('ranch',2);assert.equal(p.read().story.leafReady,false);
  p.enter('5');p.enter('ranch');const first=p.read();
  assert.equal(first.story.leafReady,true);assert.equal(first.story.leaves,0);
  assert.deepEqual(p.read(),first);p.enter('ranch');
  h.store.savePosition(p.account,{x:456,y:320});
  assert.equal(p.read().story.ticket,first.story.ticket);
  const one=order(first),sent=p.send(one);
  assert.equal(sent.story.leaves,1);assert.equal(sent.story.leafReady,false);
  p.enter('ranch');assert.throws(()=>p.send(order(p.read())),err('ENTRY'));
  assert.equal(p.send(one).replayed,true);assert.equal(p.read().story.leaves,1);
  p.enter('5');p.enter('ranch');const old=order(p.read());
  p.enter('5');p.enter('ranch');assert.throws(()=>p.send(old),err('STALE'));
  p.login();assert.equal(p.read().story.leafReady,false);
  p.enter('5');p.enter('ranch');p.enter('ranch',2);p.enter('ranch',1);
  assert.equal(p.read().story.leafReady,false);
  p.advance(12);const fifth=p.read();
  assert.equal(fifth.story.leaves,5);assert.equal(fifth.story.leafReady,false);
  assert.equal(fifth.story.history.filter(x=>x.action==='leaf').length,5);
  assert.throws(()=>p.send(order(fifth,'leaf')),err('ORDER'));
  p.advance(13);assert.equal(p.read().story.leaves,0);
  const oldLeaf=p.send(one);assert.deepEqual(oldLeaf.receipt,sent.receipt);
  assert.equal(oldLeaf.story.step,13);assert.equal(oldLeaf.story.leaves,0);
});

test('毛毛虫 · 买镜只收当次确认的 50 盒币，余额变动、暂停、重登录、换站均须重核',t=>{
  const h=game(t),p=h.player();p.advance(14);p.enter('mall');
  const shop=p.read(),original=order(shop);
  for(const extra of [{confirmed:false},{price:0},{currency:'crystals'},{itemId:'12033'},{quantity:1},
    {reward:true},{balance:'50'},{requestId:'short'},{owner:p.account},{ticket:'x'}])
    assert.throws(()=>p.send({...original,...extra}),err('FIELDS'));
  assert.throws(()=>p.send({...original,balance:4000000}),err('STALE'));
  h.pause(true);assert.throws(()=>p.send(original),err('PAUSE'));h.pause(false);
  assert.deepEqual(p.read(),shop);
  p.enter('mall',2);assert.throws(()=>p.send(original),err('STALE'));
  const moved=order(p.read());p.login();assert.throws(()=>p.send(moved),err('STALE'));
  const before=order(p.read());
  h.store.bank(p.account,'deposit',shop.profile.coins-49);
  assert.throws(()=>p.send(before),err('STALE'));
  assert.throws(()=>p.send(order(p.read())),err('COINS'));
  assert.equal(p.read().story.cost,null);
  h.store.bank(p.account,'withdraw',1);
  const offer=p.read(),body=order(offer),paid=p.send(body);
  const cost={price:50,currency:'coins',before:50,after:0};
  assert.equal(paid.profile.coins,0);assert.equal(paid.story.mirror,true);
  assert.deepEqual(paid.story.cost,cost);assert.deepEqual(paid.receipt.cost,cost);
  assert.deepEqual(paid.profile.inventory,offer.profile.inventory);
  assert.throws(()=>p.send({...body,balance:51}),err('CONFLICT'));
  assert.throws(()=>p.send({...body,requestId:randomUUID()}),err('ORDER'));
  p.enter('5',3);p.login();const finish=p.send(order(p.read()));
  assert.equal(finish.story.done,true);assert.equal(finish.story.mirror,false);
  assert.equal(finish.story.step,16);assert.equal(finish.receipt.cost,null);
  assert.deepEqual(finish.story.cost,cost);assert.deepEqual(finish.profile.inventory,offer.profile.inventory);
  assert.equal(finish.profile.coins,0);assert.equal(finish.profile.bankCoins,offer.profile.bankCoins);
  h.store.bank(p.account,'withdraw',3);
  const latest=p.read();
  h.pause(true);const replay=p.send(body);
  assert.equal(replay.replayed,true);assert.deepEqual(replay.receipt,paid.receipt);
  assert.equal(replay.profile.coins,3);assert.deepEqual(replay.profile,latest.profile);
  assert.deepEqual(replay.story,latest.story);assert.deepEqual(p.read(),latest);
});

test('毛毛虫 API · 只许当前会话，购买并发重试只成交一次，查询不推送角色变更',async t=>{
  const h=game(t),p=h.player();
  assert.equal((await p.http(null,400,'?step=1')).code,'UNKNOWN_FIELD');
  p.enter('ballRoom');const open=await p.http();
  assert.equal((await p.http(order(open),400,'?price=1')).code,'UNKNOWN_FIELD');
  const expired=await p.http(order(open),401,'',()=>{
    h.store.deleteSession('box_session='+p.ctx.token);p.login();
  });
  assert.equal(expired.code,'AUTH_REQUIRED');assert.equal(p.read().story.step,0);
  p.advance(14);p.enter('mall');
  const v=await p.http(),body=order(v);
  const pair=await Promise.all([p.http(body),p.http(body)]);
  assert.deepEqual(pair.map(r=>r.replayed).sort(),[false,true]);
  assert.deepEqual(pair[0].receipt,pair[1].receipt);
  assert.equal(pair[0].profile.coins,v.profile.coins-50);
  assert.equal((await p.http()).story.step,15);
  h.actors.get(p.account).server=2;assert.equal((await p.http(null,409)).code,'CATERPILLAR_ROOM');
  h.actors.delete(p.account);assert.equal((await p.http(body,409)).code,'CATERPILLAR_ROOM');
  assert.equal(h.notifications.length,0);
});

test('毛毛虫 · 旧编号帽可用，购镜写单失败连同扣款回滚，重开后能只读核单',t=>{
  const db=new DatabaseSync(':memory:');t.after(()=>db.close());
  db.exec('CREATE TABLE users(account TEXT PRIMARY KEY,profile TEXT)');
  const account='7512407',ctx={sessionId:randomUUID()};
  const initial={account,scene:'ballRoom',server:1,revision:0,outfit:{hat:'10033'},
    inventory:{caps:[[10033,'鲨鱼帽']],items:[['开心镜子','14099',3]],gems:[[6],['12033']]},coins:50};
  db.prepare('INSERT INTO users VALUES(?,?)').run(account,JSON.stringify(initial));
  const profile=()=>JSON.parse(db.prepare('SELECT profile FROM users').get().profile);
  const save=p=>db.prepare('UPDATE users SET profile=?').run(JSON.stringify(p));
  let live={...initial,room:true};
  const options={db,now:()=>start,requireProfile:profile,getLiveActor:()=>live,persist(p){p.revision++;save(p);},
    transaction(fn){
      db.exec('BEGIN IMMEDIATE');
      try{const v=fn();db.exec('COMMIT');return v;}catch(e){db.exec('ROLLBACK');throw e;}
    }};
  let app=createCaterpillar(options);
  const read=()=>app.getCaterpillar(account,ctx),send=b=>app.caterpillarAction(account,b,ctx);
  for(const [action,scene] of route.slice(0,15)){
    if(action==='leaf')live.scene='5';
    live.ranchVisit=nextRanchVisit(live,{scene,server:1});live.scene=scene;
    save({...profile(),scene});
    if(action!=='buy')send(order(read()));
  }
  const offer=read(),body=order(offer);
  db.exec("CREATE TRIGGER deny BEFORE INSERT ON caterpillar_steps BEGIN SELECT RAISE(ABORT,'test rollback'); END");
  assert.throws(()=>send(body),/test rollback/);assert.deepEqual(read(),offer);
  db.exec('DROP TRIGGER deny');
  const bought=send(body);
  assert.deepEqual(bought.profile.inventory,initial.inventory);assert.equal(bought.profile.coins,0);
  app=createCaterpillar(options);
  db.exec('PRAGMA query_only=ON');
  assert.equal(read().story.step,15);assert.deepEqual(send(body).receipt,bought.receipt);
  db.exec('PRAGMA query_only=OFF');
  save({...profile(),caterpillar:{step:14}});assert.throws(()=>read(),err('RECORD'));
});
