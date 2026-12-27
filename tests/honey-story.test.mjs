import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {Readable} from 'node:stream';
import {createApi} from '../server/api.mjs';
import {DatabaseSync} from 'node:sqlite';
import {createStore,defaultProfile} from '../server/store.mjs';
import {createHoneyStory} from '../server/honey-story.mjs';
import {createYardStore} from '../server/yard-store.mjs';
import {yardDay} from '../server/home-growth.mjs';

const start=Date.parse('2026-07-07T16:01:00+08:00'),dayMs=86400000;
const err=s=>({code:'HONEY_STORY_'+s});
function order({honey:{step,ticket}},action=['enroll','agree','finish'][step]){
  return {action,step,ticket,requestId:randomUUID(),confirmed:true};
}

function game(t){
  let number=7512406,time=start,paused=false;
  const actors=new Map(),notifications=[],now=()=>time;
  const store=createStore({filename:':memory:',now,accountNumber:()=>String(++number),
    getLiveActor:(a,c)=>actors.get(a)?.sessionId===c?.sessionId?actors.get(a):null,isDeploymentDraining:()=>paused});
  t.after(()=>store.close());
  const api=createApi({store,now,rateLimits:false,onProfile:p=>notifications.push(p)});
  function player(name='花蜜'){
    const {account}=store.createUser({name,passwordHash:'scrypt$honey-story-only'});
    const ctx=store.createSession(account);
    function enter(scene='1',server=1,owner='',teamId=null){
      store.savePosition(account,{scene,server,visitOwner:owner,visitTeamId:teamId});
      actors.set(account,{account,sessionId:ctx.sessionId,scene,server,owner,teamId});
    }
    function login(){
      const {scene,server,owner,teamId}=actors.get(account);
      actors.delete(account);Object.assign(ctx,store.createSession(account));enter(scene,server,owner,teamId);
    }
    enter();
    const read=()=>store.getHoneyStory(account,ctx);
    const send=b=>store.honeyStoryAction(account,b,ctx);
    const home=host=>enter('home',1,host?.account??account);
    const yard=(action,extra={})=>store.yardAction(account,{action,day:yardDay(time),owner:actors.get(account).owner,...extra},ctx);
    const wear=hat=>store.updateProfile(account,{outfit:{hat}});
    function prepare(){
      home();yard('claimShare');yard('claimBee');wear('bee');
    }
    function begin(){
      enter();send(order(read()));enter('square');return send(order(read()));
    }
    function market(action,more={}){
      const {version}=store.getFlea(account,1).flea;
      return store.fleaAction(account,{action,zone:1,expectedVersion:version,requestId:randomUUID(),...more});
    }
    async function http(body,status=200,suffix='',during){
      const bytes=Buffer.from(JSON.stringify(body??{})),host='local.invalid';
      async function* parts(){yield bytes.subarray(0,1);during?.();yield bytes.subarray(1);}
      const req=Readable.from(parts());
      Object.assign(req,{method:body?'POST':'GET',url:'/api/honey-story'+(body?'/action':'')+suffix,
        socket:{remoteAddress:'127.0.0.1'},headers:{host,origin:'http://'+host,cookie:'box_session='+ctx.token,
          'content-type':'application/json','content-length':String(bytes.length)}});
      let code,result;
      await api(req,{writeHead(n){code=n;},end(raw){result=JSON.parse(raw);this.writableEnded=true;}});
      assert.equal(code,status,result.message);return result;
    }
    return {account,ctx,enter,login,send,read,home,yard,wear,prepare,begin,market,http};
  }
  function pair(bee,host,bloom=true){
    store.respondFriend(host.account,store.requestFriend(bee.account,host.account).request.id,'accept');
    host.home();host.yard('claimShare');bee.home(host);bee.wear('share');
    bee.yard('exchange',{partner:host.account});bee.wear('bee');
    if(bloom)host.yard('nurture',{level:0});
  }
  return {store,player,pair,actors,notifications,now,tick(ms=dayMs){time+=ms;},pause(v){paused=v;}};
}

test('采蜜 · 接任务和答应地瓜分开，同毫秒只记答应后新授粉，跨日保留并核旧单',t=>{
  const h=game(t),p=h.player(),hosts=['桃花','梨花','杏花'].map(h.player);
  const fresh=p.read().honey;
  assert.equal(fresh.step,0);assert.equal(fresh.bee,'');assert.equal(fresh.wearing,false);
  p.prepare();for(const q of hosts)h.pair(p,q);
  p.home(hosts[0]);p.yard('pollinate');
  p.enter();const before=p.read(),join=order(before),first=p.send(join);
  assert.equal(first.honey.step,1);assert.equal(first.honey.progress,0);
  assert.equal(first.honey.today,1);assert.equal(first.honey.stock,1);assert.equal(first.honey.bee,'bee');
  assert.equal(first.honey.wearing,true);assert.equal(first.profile.honeyStory.step,1);
  assert.throws(()=>p.send(order(first)),err('PLACE'));
  p.enter('square');const early=order(p.read());
  p.home(hosts[1]);p.yard('pollinate');p.enter('square');
  assert.throws(()=>p.send(early),err('STALE'));
  const agree=order(p.read()),active=p.send(agree);
  assert.equal(active.honey.progress,0);assert.equal(active.honey.stock,2);
  assert.equal(active.honey.history[1].at,start);
  p.home(hosts[2]);p.yard('pollinate');
  const earned=p.read();assert.equal(earned.honey.progress,1);assert.equal(earned.honey.stock,3);
  assert.equal(earned.honey.today,3);assert.equal(earned.honey.dailyLimit,10);
  assert.throws(()=>p.yard('pollinate'),{code:'YARD_POLLINATED'});
  const old=p.send(agree);assert.equal(old.replayed,true);assert.deepEqual(old.receipt,active.receipt);
  assert.deepEqual(old.honey,earned.honey);assert.deepEqual(p.read(),earned);
  h.tick(8*3600000);p.wear('default');
  const tomorrow=p.read().honey;
  assert.equal(tomorrow.day,earned.honey.day+1);assert.equal(tomorrow.progress,1);
  assert.equal(tomorrow.wearing,false);assert.equal(tomorrow.today,0);
  assert.throws(()=>p.yard('pollinate',{day:earned.honey.day}),{code:'YARD_NEW_DAY'});
  p.wear('bee');p.yard('pollinate');p.enter('square',3);p.login();
  const view=p.read();
  assert.equal(view.honey.progress,2);assert.equal(view.honey.today,1);assert.equal(view.honey.ready,false);
  assert.equal(p.send(join).honey.progress,2);assert.equal(p.send(agree).honey.progress,2);
  assert.throws(()=>p.send(order(view)),err('GOAL'));
});

test('采蜜 · 花苞、缺帽、重复与失去好友资格不计数，蓝花两颗果仍只得一瓶',t=>{
  const h=game(t),p=h.player(),q=h.player('蓝花');
  p.prepare();h.pair(p,q,false);p.begin();p.home();
  assert.throws(()=>p.yard('pollinate'),{code:'YARD_SELF'});
  p.home(q);assert.throws(()=>p.yard('pollinate'),{code:'YARD_BUD'});
  q.yard('nurture',{level:0});p.wear('default');
  assert.throws(()=>p.yard('pollinate'),{code:'YARD_BEE'});p.wear('bee');
  assert.equal(p.read().honey.progress,0);
  q.enter('4');
  const {day,slot,ticket}=h.store.getDreamTrial(q.account,q.ctx).trial;
  h.store.dreamTrialAction(q.account,{action:'claim',confirmed:true,requestId:randomUUID(),day,slot,ticket},q.ctx);
  q.home();
  const blue=p.yard('pollinate');
  assert.equal(blue.yard.garden.blue,true);assert.equal(p.read().honey.progress,1);
  assert.equal(h.store.getYard(q.account,q.account).yard.garden.self.fruit,2);
  q.yard('harvest',{harvested:0});assert.equal(q.read().honey.progress,0);
  assert.throws(()=>p.yard('pollinate'),{code:'YARD_POLLINATED'});
  h.tick();h.store.blockFriend(q.account,p.account);
  assert.throws(()=>p.yard('pollinate'),{code:'VISIT_FORBIDDEN'});
  assert.equal(p.read().honey.progress,1);assert.equal(p.read().honey.today,0);
  assert.deepEqual(h.store.getYardHive(p.account).hive.records,[]);
});

test('采蜜 · 买来的蜂蜜不补进度，寄售和换蜂王卡不减少已采数',t=>{
  const h=game(t),p=h.player('蜂蜜摊主'),q=h.player('蜂蜜买家');
  p.prepare();h.pair(p,q);p.begin();q.begin();
  p.home(q);p.yard('pollinate');
  p.enter('shichang01',1,p.account);q.enter('shichang01',1,q.account);
  const {stallId}=p.market('rent',{slot:1}).stall;
  const {listing}=p.market('list',{stallId,category:'items',itemId:'12139',quantity:1,unitPrice:10});
  assert.equal(p.read().honey.stock,0);assert.equal(p.read().honey.progress,1);
  const {receiptId}=q.market('openShelf',{stallId}).openReceipt;
  q.market('buy',{stallId,listingId:listing.listingId,quantity:1,quotedUnitPrice:10,
    expectedListingVersion:listing.version,openReceiptId:receiptId});
  assert.equal(q.read().honey.stock,1);assert.equal(q.read().honey.progress,0);
  q.enter('square');
  const orderCard={action:'exchange',item:'12139',requestId:randomUUID(),
    ticket:h.store.getBeeKing(q.account,q.ctx).hive.ticket};
  const card=h.store.beeKingAction(q.account,orderCard,q.ctx);
  assert.equal(card.hive.cards,1);assert.equal(q.read().honey.stock,0);
  assert.equal(h.store.beeKingAction(q.account,orderCard,q.ctx).replayed,true);
  assert.equal(q.read().honey.progress,0);assert.equal(p.read().honey.progress,1);
});

test('采蜜 · 十天一百次真实授粉，99 不足，满额回广场确认一次，不交货、不领奖、不重开',async t=>{
  const h=game(t),p=h.player(),hosts=[];
  p.prepare();
  for(const ch of '甲乙丙丁戊己庚辛壬癸'){
    const q=h.player('花园'+ch);h.pair(p,q);hosts.push(q);
  }
  h.tick();const extra=h.player('新花园');h.pair(p,extra);
  const agreed=p.begin();assert.equal(agreed.honey.goal,100);
  let stale;
  for(let d=0;d<10;d++){
    if(d)h.tick();
    p.login();
    for(const [i,q] of hosts.entries()){
      p.home(q);const result=p.yard('pollinate');
      assert.equal(result.yard.garden.self.pollen,d*10+i+1);
      if(d===9&&i===8){
        p.enter('square');const ninetyNine=p.read();stale=order(ninetyNine);
        assert.equal(ninetyNine.honey.progress,99);assert.equal(ninetyNine.honey.ready,false);
        assert.throws(()=>p.send(stale),err('GOAL'));
        const {ticket}=h.store.getBeeKing(p.account,p.ctx).hive;
        h.store.beeKingAction(p.account,{action:'exchange',item:'12139',requestId:randomUUID(),ticket},p.ctx);
        assert.equal(p.read().honey.stock,98);assert.equal(p.read().honey.progress,99);
      }
    }
    p.home(extra);assert.throws(()=>p.yard('pollinate'),{code:'YARD_POLLEN_LIMIT'});
    const earned=p.read().honey;
    assert.equal(earned.progress,10*(d+1));assert.equal(earned.today,10);
    assert.equal(earned.dailyLimit,10);assert.equal(earned.ready,d===9);
    assert.equal(earned.done,false);
  }
  assert.equal(p.read().honey.stock,99);
  assert.throws(()=>p.send(order(p.read())),err('PLACE'));
  p.enter('square');assert.throws(()=>p.send(stale),err('STALE'));
  const pending=order(p.read());p.enter('square',2);
  assert.throws(()=>p.send(pending),err('STALE'));
  const before=await p.http(),finish=order(before),wallet=h.store.getBoxCrystals(p.account).boxCrystals;
  const pair=await Promise.all([p.http(finish),p.http(finish)]);
  assert.deepEqual(pair.map(r=>r.replayed).sort(),[false,true]);assert.deepEqual(pair[0].receipt,pair[1].receipt);
  const done=pair[0];assert.equal(done.honey.progress,100);assert.equal(done.honey.ready,false);
  assert.equal(done.honey.done,true);assert.equal(done.honey.step,3);assert.equal(done.profile.honeyStory.step,3);
  assert.deepEqual(done.honey.history.map(r=>r.action),['enroll','agree','finish']);
  assert.deepEqual(done.profile.inventory,before.profile.inventory);assert.equal(done.profile.coins,before.profile.coins);
  assert.deepEqual(h.store.getBoxCrystals(p.account).boxCrystals,wallet);
  assert.equal(done.profile.revision,before.profile.revision+1);
  h.tick();p.home(extra);p.yard('pollinate');p.login();
  const again=p.read();
  assert.equal(again.honey.stock,100);assert.equal(again.honey.progress,100);assert.equal(again.honey.done,true);
  assert.equal(again.honey.today,1);assert.equal(again.honey.step,3);
  assert.equal(h.store.getYard(p.account,p.account).yard.garden.self.pollen,101);
  assert.deepEqual(p.send(finish).receipt,done.receipt);assert.deepEqual(p.read(),again);
  p.enter('square');assert.throws(()=>p.send(order(p.read(),'enroll')),err('ORDER'));
});

test('采蜜 API · 拒绝代填瓶数、越步、冒用、房间不符和过期会话，回放不推旧状态',async t=>{
  const h=game(t),p=h.player(),q=h.player('青草');
  assert.equal((await p.http(null,400,'?progress=100')).code,'UNKNOWN_FIELD');
  const draft=order(await p.http());
  assert.equal((await p.http(draft,400,'?award=1')).code,'UNKNOWN_FIELD');
  for(const extra of [{confirmed:false},{action:'pollinate'},{action:'claim'},{day:0},{pollen:100},
    {stock:100},{progress:100},{owner:q.account},{quantity:1},{ticket:'abc'},{requestId:'x'},{step:'0'}])
    assert.throws(()=>p.send({...draft,...extra}),err('FIELDS'));
  assert.throws(()=>q.send(draft),err('STALE'));
  assert.throws(()=>p.send({...draft,action:'agree'}),err('ORDER'));
  const expired=await p.http(draft,401,'',()=>{h.store.deleteSession('box_session='+p.ctx.token);p.login();});
  assert.equal(expired.code,'AUTH_REQUIRED');assert.throws(()=>p.send(draft),err('STALE'));
  for(const [scene,owner,team] of [['home',p.account],['farm',q.account],['garage'],['spriteTrial'],
    ['tang',p.account,1],['dada'],['divingroom']]){
    p.enter(scene,1,owner,team);
    const view=await p.http();assert.equal(view.honey.step,0);
    assert.throws(()=>p.send(order(view)),err('PLACE'));
  }
  p.enter();const join=order(await p.http());
  h.pause(true);assert.equal((await p.http(join,503)).code,'HONEY_STORY_PAUSE');
  h.pause(false);const result=await p.http(join);
  assert.throws(()=>p.send({...join,action:'agree'}),err('CONFLICT'));
  assert.throws(()=>p.send({...join,ticket:'0'.repeat(32)}),err('CONFLICT'));
  p.enter('square');const agree=order(await p.http());
  const pair=await Promise.all([p.http(agree),p.http(agree)]);
  assert.deepEqual(pair.map(r=>r.replayed).sort(),[false,true]);
  assert.equal(pair[1].honey.step,2);assert.equal(pair[1].honey.progress,0);
  assert.deepEqual(Object.keys(pair[0].receipt).sort(),['action','at','requestId','scene','server','step','ticket']);
  p.home(q);p.login();h.pause(true);
  const latest=await p.http(),old=await p.http(join);
  assert.deepEqual(old.receipt,result.receipt);assert.deepEqual(old.profile,latest.profile);
  assert.deepEqual(old.honey,latest.honey);
  h.actors.get(p.account).owner=p.account;
  assert.equal((await p.http(null,409)).code,'HONEY_STORY_ROOM');
  h.actors.delete(p.account);assert.equal((await p.http(join,409)).code,'HONEY_STORY_ROOM');
  assert.equal(h.notifications.length,0);assert.equal(q.read().honey.step,0);
});

test('采蜜 · 旧帽旧蜜兼容，答应与授粉分别中断都可安全重试，重开只读核对',t=>{
  const db=new DatabaseSync(':memory:');t.after(()=>db.close());
  db.exec(`CREATE TABLE users(account TEXT PRIMARY KEY,profile TEXT);
    CREATE TABLE community_home_visits(id INTEGER PRIMARY KEY,owner TEXT,visitor TEXT);
    CREATE TABLE friendships(account_low TEXT,account_high TEXT);`);
  const run=(sql,...args)=>db.prepare(sql).run(...args),one=(sql,...args)=>db.prepare(sql).get(...args);
  const transaction=fn=>{
    db.exec('BEGIN IMMEDIATE');
    try{const value=fn();db.exec('COMMIT');return value;}
    catch(e){if(db.isTransaction)db.exec('ROLLBACK');throw e;}
  };
  const a='7512407',b='7512408',ctx={sessionId:randomUUID()};
  const requireProfile=id=>JSON.parse(one('SELECT profile FROM users WHERE account=?',id).profile);
  const persist=p=>run('UPDATE users SET profile=? WHERE account=?',JSON.stringify(p),p.account);
  for(const account of [a,b]){
    const p={...defaultProfile(account,'花园'),server:1,scene:'square',visitOwner:''};
    if(account===a){
      p.inventory.caps.push([10112,'小蜜蜂帽',0,'Infinity']);p.outfit.hat='10112';
      p.inventory.items.push(['蜂蜜',12139,3,7]);
    }
    run('INSERT INTO users VALUES(?,?)',account,JSON.stringify(p));
  }
  run('INSERT INTO friendships VALUES(?,?)',a,b);
  const getLiveActor=id=>{const p=requireProfile(id);return {scene:p.scene,server:p.server,owner:p.visitOwner};};
  const opts={db,one,run,transaction,requireProfile,persist,getLiveActor,now:()=>start};
  const yard=createYardStore({...opts,resolveVisit:(id,owner)=>{
    assert.ok(id===owner||one('SELECT 1 FROM friendships WHERE account_low=? AND account_high=?',id,owner));
  }});
  run('INSERT INTO yard_flowers(account,level) VALUES(?,1)',b);
  const app=()=>createHoneyStory({...opts,getYard:yard.getYard});
  let book=app();
  const read=()=>book.getHoneyStory(a,ctx),send=body=>book.honeyStoryAction(a,body,ctx);
  const initial=read();
  assert.equal(initial.honey.bee,'10112');assert.equal(initial.honey.wearing,true);assert.equal(initial.honey.stock,7);
  const enrolled=send(order(initial)),agree=order(enrolled);
  db.exec("CREATE TRIGGER fail_first BEFORE INSERT ON honey_story_steps BEGIN SELECT RAISE(ABORT,'test agree'); END");
  assert.throws(()=>send(agree),/test agree/);assert.deepEqual(read().profile,enrolled.profile);
  db.exec('DROP TRIGGER fail_first');const active=send(agree);
  persist({...requireProfile(a),scene:'home',visitOwner:b});
  const pollen=()=>yard.yardAction(a,{action:'pollinate',owner:b,day:yardDay(start)},ctx);
  db.exec("CREATE TRIGGER fail_bag BEFORE UPDATE ON users BEGIN SELECT RAISE(ABORT,'test bag'); END");
  assert.throws(pollen,/test bag/);assert.equal(read().honey.progress,0);assert.equal(read().honey.today,0);
  db.exec('DROP TRIGGER fail_bag');pollen();book=app();
  db.exec('PRAGMA query_only=ON');
  const updated=read();assert.equal(updated.honey.progress,1);assert.equal(updated.honey.stock,8);
  assert.deepEqual(send(agree).receipt,active.receipt);assert.deepEqual(send(agree).honey,updated.honey);
});
