import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {Readable} from 'node:stream';
import {DatabaseSync} from 'node:sqlite';
import {createStore,defaultProfile} from '../server/store.mjs';
import {createApi} from '../server/api.mjs';
import {createOtterStory} from '../server/otter-story.mjs';
import {createKitchenStore} from '../server/kitchen-store.mjs';
import {findSwap} from '../server/kitchen-board.mjs';
import {play,WIDTH} from '../public/legacy/canvas/island/board.mjs';

const start=Date.parse('2026-07-07T16:01:00+08:00'),day=86400000;
const err=key=>({code:'OTTER_STORY_'+key});
const actions=['enroll','horse','child','hut','continue','report','ask','melon','mother','invite','finish'];
function order({story:{step,ticket}},action=actions[step]){
  return {action,step,ticket,requestId:randomUUID(),confirmed:true};
}
function game(t){
  let time=start,n=7536101,paused=false;
  const actors=new Map(),notifications=[],now=()=>time,tick=(ms=day)=>time+=ms;
  const store=createStore({filename:':memory:',now,accountNumber:()=>String(++n),isDeploymentDraining:()=>paused,
    getLiveActor:(a,c)=>!c?.sessionId||actors.get(a)?.sessionId===c.sessionId?actors.get(a):null});
  t.after(()=>store.close());
  const api=createApi({store,now,rateLimits:false,onProfile:p=>notifications.push(p)});
  function player(name='年糕'){
    const {account}=store.createUser({name,passwordHash:'scrypt$otter-story-only'});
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
    const read=()=>store.getOtterStory(account,ctx),send=b=>store.otterStoryAction(account,b,ctx);
    const go=action=>send(order(read(),action));
    const at=scene=>{enter(scene);return go();};
    const home=(host=account)=>enter('home',1,host);
    function rent(){
      enter('matou');store.rentQuayGear(account,{item:'shark',days:1,requestId:randomUUID()},ctx);enter('inn');
    }
    function snow(n){
      enter('snowMount');
      for(let i=0;i<n;i++){
        const {ticket,minDurationMs}=store.startReward(account,'digTreasure',ctx);
        tick(Math.max(1000,minDurationMs));
        assert.equal(store.claimReward(account,ticket,100,ctx).reward.items[0].id,'12099');
      }
    }
    const kitchen=()=>store.getKitchen(account,ctx).kitchen;
    const cook=b=>store.kitchenAction(account,b,ctx);
    const prepare=(action,extra={})=>{
      const {revision,scene,server}=kitchen();
      return {action,...extra,requestId:randomUUID(),expectedRevision:revision,scene,server};
    };
    function gather(){
      enter('coffee2');
      let r=cook(prepare('start')).kitchen.round;
      for(let i=0;i<300&&r.gains.some(n=>n<8);i++){
        const [a,b]=findSwap(r.cells);tick(270);
        r=cook(prepare('swap',{roundId:r.id,a,b})).kitchen.round;
      }
      assert.ok(r.gains.every(n=>n>=8));cook(prepare('pack',{roundId:r.id}));enter('nongshe');
    }
    const island=b=>store.islandAction(account,b,ctx);
    const begin=()=>island({action:'start',game:'fruit',boost:false,requestId:randomUUID()})
      .island.games.find(g=>g.key==='fruit').saved;
    const end=({id,board},win=true)=>({action:'finish',game:'fruit',round:id,requestId:randomUUID(),
      moves:win?solve(board):Array.from({length:14},(_,i)=>i%2)});
    const stage=(action,data={})=>store.theaterAction(account,{action,...data});
    function curtain(session){
      const sessionId=session.id;
      while(session.cue){
        tick(session.readyAt-now());stage('advance',{sessionId,cueId:session.cue.id});
        session=store.getTheater(account).theater.active;
      }
      tick(session.readyAt-now());return stage('finish',{sessionId});
    }
    const raft=(action,data={})=>store.raftAction(account,{action,...data,requestId:randomUUID()},ctx).room;
    async function http(body,status=200,suffix='',during){
      const bytes=Buffer.from(JSON.stringify(body??{})),host='local.invalid';
      async function* chunks(){yield bytes.subarray(0,1);during?.();yield bytes.subarray(1);}
      const req=Object.assign(Readable.from(chunks()),{method:body?'POST':'GET',
        url:'/api/otter-story'+(body?'/action':'')+suffix,socket:{remoteAddress:'127.0.0.1'},
        headers:{host,origin:'http://'+host,cookie:'box_session='+ctx.token,
          'content-type':'application/json','content-length':String(bytes.length)}});
      let code,data;
      await api(req,{writeHead(n){code=n;},end(raw){data=JSON.parse(raw);this.writableEnded=true;}});
      assert.equal(code,status,data.message);return data;
    }
    return {account,ctx,enter,login,read,send,go,at,home,rent,snow,kitchen,cook,prepare,gather,island,begin,end,stage,curtain,raft,http};
  }
  return {player,actors,store,tick,now,notifications,pause:v=>paused=v};
}

const show={storyId:'ugly-dragon',roleId:'10230'};
function solve(board,moves=[]){
  const s=play(board,moves);
  if(!s||s.over)return s?.won?moves:null;
  if(s.left.length>s.max-moves.length)return null;
  const i=moves.at(-1);
  for(const cell of moves.length?[i-1,i+1,i-WIDTH,i+WIDTH]:board.marks){
    if(moves.includes(cell))continue;
    const path=solve(board,[...moves,cell]);if(path)return path;
  }
}
function invite(p){
  p.go();p.rent();p.go();p.gather();p.cook(p.prepare('cook',{id:'12071'}));
  p.at('tribe');assert.equal(p.island(p.end(p.begin())).receipt.won,true);p.at('beach');
  p.go();p.at('book');p.at('tribe');p.snow(5);p.at('tribe');p.at('5');p.at('beach');
  assert.equal(p.read().story.step,10);
}

test('水獭 · 同毫秒只认问过之后的新套餐和部落新胜局，旧单、败局和异站结算不替代',t=>{
  const {store,player,tick}=game(t),p=player(),a=p.account;
  assert.equal(store.otterHooks,undefined);assert.equal(p.read().profile.otterStory,undefined);
  p.go();p.enter('inn');assert.throws(()=>p.go(),err('SHARK'));
  p.rent();const expired=order(p.read());tick();assert.throws(()=>p.send(expired),err('SHARK'));
  p.rent();p.enter('nongshe');
  assert.throws(()=>p.cook(p.prepare('cook',{id:'12071'})),{code:'KITCHEN_STOCK'});
  p.gather();const old=p.prepare('cook',{id:'12071'});p.cook(old);
  p.at('inn');p.enter('nongshe');assert.equal(p.cook(old).replayed,true);
  assert.equal(p.read().story.meal,null);p.enter('tribe');
  const late=order(p.read());assert.throws(()=>p.send(late),err('MEAL'));
  const before=p.begin();p.enter('nongshe');
  const fresh=p.prepare('cook',{id:'12070'}),cooked=p.cook(fresh);
  assert.equal(p.cook(fresh).replayed,true);
  assert.equal(p.read().story.meal,'12070');assert.equal(p.read().story.step,2);
  p.enter('tribe');assert.throws(()=>p.send(late),err('STALE'));p.go();
  const oldWin=p.end(before);assert.equal(p.island(oldWin).receipt.won,true);
  assert.equal(p.island(oldWin).replayed,true);assert.equal(p.read().story.fruit,false);
  assert.equal(p.island(p.end(p.begin(),false)).receipt.won,false);
  assert.equal(p.read().story.fruit,false);
  const foreign=p.end(p.begin());p.enter('tribe',2);assert.equal(p.island(foreign).receipt.won,true);
  p.enter('tribe');assert.equal(p.island(foreign).replayed,true);assert.equal(p.read().story.fruit,false);
  p.enter('beach');const stale=order(p.read());assert.throws(()=>p.send(stale),err('FRUIT'));
  p.enter('tribe');const win=p.end(p.begin());assert.equal(p.island(win).receipt.won,true);
  assert.equal(p.island(win).replayed,true);assert.equal(p.read().story.fruit,true);
  assert.throws(()=>p.go(),err('PLACE'));p.enter('beach');assert.throws(()=>p.send(stale),err('STALE'));
  assert.equal(p.go().story.step,4);p.enter('nongshe');
  assert.deepEqual(p.kitchen().recipes,cooked.kitchen.recipes);
  assert.equal(p.read().story.history[1].at,p.read().story.history[3].at);
});

test('水獭 · 旧冰西瓜够五块可用，木筏消耗重新核单，单人演完整本后只确认一次',t=>{
  const {store,player}=game(t),p=player(),q=player('荷叶');
  p.snow(5);p.go();p.rent();p.go();p.gather();p.cook(p.prepare('cook',{id:'12071'}));
  p.at('tribe');p.island(p.end(p.begin()));p.at('beach');p.go();p.at('book');p.at('tribe');
  const old=order(p.read());assert.equal(p.read().story.melons,5);
  q.enter('beach');p.enter('beach');
  const {id,code}=q.raft('create',{solo:false});
  const joined=p.raft('join',{code}),row=q.raft('row',{id,revision:joined.revision,step:0});
  p.raft('toss',{id,revision:row.revision,lane:3,item:'12099'});
  p.enter('tribe');assert.equal(p.read().story.melons,4);assert.throws(()=>p.send(old),err('MELONS'));
  p.snow(2);p.enter('tribe');assert.throws(()=>p.send(old),err('STALE'));
  const before=p.read(),fresh=order(before),result=p.send(fresh);
  assert.equal(result.story.melons,6);assert.equal(result.story.step,8);
  assert.deepEqual(result.profile.inventory,before.profile.inventory);
  assert.equal(p.send(fresh).replayed,true);
  p.at('5');p.home();const early=p.stage('start',show).session;
  p.at('beach');p.home();p.curtain(early);assert.equal(p.read().story.show,false);
  const wrong=p.stage('start',{storyId:'red-riding-hood',roleId:'10219'}).session;
  p.curtain(wrong);assert.equal(p.read().story.show,false);
  const aborted=p.stage('start',show).session;p.stage('stop',{sessionId:aborted.id});
  p.enter('5');assert.throws(()=>p.go(),err('SHOW'));
  p.home();const session=p.stage('start',show).session;
  assert.throws(()=>p.stage('finish',{sessionId:session.id}),{code:'THEATER_INCOMPLETE'});
  assert.equal(p.read().story.show,false);
  const end=p.curtain(session);
  assert.equal(p.stage('finish',{sessionId:session.id}).receiptId,end.receiptId);
  assert.equal(p.read().story.show,true);assert.equal(p.read().story.step,10);
  p.enter('5');const last=p.read(),final=order(last),done=p.send(final);
  assert.deepEqual(done.profile,{...last.profile,revision:last.profile.revision+1,otterStory:{step:11}});
  assert.deepEqual(done.story.history.map(h=>h.action),actions);
  assert.deepEqual(done.story.history.map(h=>h.step),actions.map((_,i)=>i+1));
  assert.equal(done.story.done,true);assert.equal(done.story.melons,6);
  assert.throws(()=>p.send({...final,requestId:randomUUID()}),err('ORDER'));
  p.login();p.enter('1',120);
  assert.deepEqual(p.send({...final,check:true}).receipt,done.receipt);
  assert.equal(store.getProfile(q.account).otterStory,undefined);
});

test('水獭 · 自家同站台词和谢幕，合演限院主本人，提前获得参演回执不冒充演完',t=>{
  const {player,store,now,tick}=game(t),p=player(),q=player('米粒');
  invite(p);invite(q);
  store.respondFriend(q.account,store.requestFriend(p.account,q.account).request.id,'accept');
  p.home();const split=p.stage('start',show).session;
  p.home(q.account);tick(split.readyAt-now());
  p.stage('advance',{sessionId:split.id,cueId:split.cue.id});
  p.home();p.curtain(store.getTheater(p.account).theater.active);
  assert.equal(p.read().story.show,false);
  function start(host,guest){
    host.home();guest.home(host.account);
    const room=host.stage('roomJoin',show).theater.room;
    guest.stage('roomJoin',{...show,roleId:'10231'});
    return guest.stage('roomStart',{roomId:room.id}).theater.room;
  }
  function finish(room,...cast){
    while(now()<room.endsAt){
      tick(Math.min(20000,room.endsAt-now()));
      for(const actor of cast)store.getTheater(actor.account);
    }
    assert.equal(store.getTheater(cast[0].account).theater.room.phase,'completed');
  }
  const early=start(p,q);
  tick(20000);
  const mine=store.getTheater(p.account).theater.room.mine;
  const exit=p.stage('roomLeave',{roomId:early.id,membershipId:mine.membershipId,intent:'exit'});
  assert.equal(exit.participationReceipt.kind,'participated');
  finish(early,q);assert.equal(p.read().story.show,false);assert.equal(q.read().story.show,false);
  const stage=start(p,q);
  assert.equal(q.stage('roomStart',{roomId:stage.id}).replayed,true);
  finish(stage,q,p);
  assert.equal(q.read().story.show,false);assert.equal(p.read().story.show,true);
  assert.equal(p.at('5').story.done,true);q.enter('5');assert.throws(()=>q.go(),err('SHOW'));
});

test('水獭 API · 真实场景、本人核单、同票两窗、旧会话迟回和维护期间查回',async t=>{
  const h=game(t),p=h.player(),q=h.player('木槿'),http=p.http;
  assert.equal((await http(null,400,'?step=4')).code,'UNKNOWN_FIELD');
  const v=await http(),body=order(v);
  assert.equal((await http(body,400,'?shark=true')).code,'UNKNOWN_FIELD');
  for(const extra of [{step:'0'},{step:1.5},{action:'cook'},{action:['enroll']},{check:false},
    {confirmed:false},{requestId:'x'},{ticket:'abc'},{melons:5},{meal:'12069'},{fruit:true},
    {show:true},{owner:q.account},{shark:true},{scene:'tribe'}])
    assert.throws(()=>p.send({...body,...extra}),err('FIELDS'));
  assert.throws(()=>p.send({...body,action:'continue'}),err('ORDER'));
  assert.throws(()=>q.send(body),err('STALE'));
  assert.equal((await http(body,401,'',()=>{h.store.deleteSession('box_session='+p.ctx.token);p.login();})).code,'AUTH_REQUIRED');
  assert.throws(()=>p.send(body),err('STALE'));
  for(const [place,owner,team] of [['home',p.account],['farm',q.account],['garage'],['trialCave'],
    ['tang',p.account,1],['dada'],['divingroom']]){
    p.enter(place,1,owner,team);
    const fresh=await http();assert.equal(fresh.story.step,0);
    assert.equal((await http(order(fresh),409)).code,'OTTER_STORY_PLACE');
  }
  p.enter();const state=await http(),enroll=order(state);
  h.pause(true);assert.equal((await http(enroll,503)).code,'OTTER_STORY_PAUSE');h.pause(false);
  assert.equal((await http({...enroll,check:true},409)).code,'OTTER_STORY_MISSING');
  assert.deepEqual(await http(),state);
  const both=await Promise.all([http(enroll),http(enroll)]);
  assert.deepEqual(both.map(x=>x.replayed).sort(),[false,true]);
  assert.deepEqual(both[0].receipt,both[1].receipt);
  assert.deepEqual(both[0].receipt,{...both[0].story.history[0],requestId:enroll.requestId,ticket:enroll.ticket});
  assert.throws(()=>p.send({...enroll,requestId:randomUUID()}),err('ORDER'));
  assert.throws(()=>p.send({...enroll,step:1,check:true}),err('CONFLICT'));
  assert.throws(()=>q.send({...enroll,check:true}),err('MISSING'));
  assert.throws(()=>p.go(),err('PLACE'));
  p.rent();const horse=order(p.read());p.enter('inn',11);
  assert.throws(()=>p.send(horse),err('STALE'));p.go();p.login();p.home();h.pause(true);
  const fresh=await http(),known=await http({...enroll,check:true});
  assert.equal(known.replayed,true);assert.deepEqual(known.receipt,both[0].receipt);
  assert.equal(known.story.step,2);assert.deepEqual(known.story,fresh.story);
  assert.deepEqual(known.profile,fresh.profile);assert.deepEqual(await http(enroll),known);
  h.actors.get(p.account).owner=q.account;assert.equal((await http(null,409)).code,'OTTER_STORY_ROOM');
  h.actors.delete(p.account);assert.equal((await http({...enroll,check:true},409)).code,'OTTER_STORY_ROOM');
  assert.equal(h.notifications.length,0);
});

test('水獭 · 老帽别名、库存逐行核对、套餐与标记同事务回滚，重建后保留进度',t=>{
  const db=new DatabaseSync(':memory:');t.after(()=>db.close());
  db.exec('PRAGMA foreign_keys=ON; CREATE TABLE users(account TEXT PRIMARY KEY,profile TEXT NOT NULL);');
  const run=(sql,...args)=>db.prepare(sql).run(...args),one=(sql,...args)=>db.prepare(sql).get(...args);
  function transaction(fn){
    db.exec('BEGIN IMMEDIATE');
    try{const r=fn();db.exec('COMMIT');return r;}
    catch(e){if(db.isTransaction)db.exec('ROLLBACK');throw e;}
  }
  const account='7536188',ctx={sessionId:'otter-test'};
  const requireProfile=()=>JSON.parse(one('SELECT profile FROM users').profile);
  const persist=p=>run('UPDATE users SET profile=?',JSON.stringify(p));
  const getLiveActor=()=>{const {scene,server}=requireProfile();return {scene,server};};
  const opts={db,one,run,now:()=>start,transaction,requireProfile,persist,getLiveActor};
  const p={...defaultProfile(account,'渔人'),scene:'inn',server:1,visitOwner:''};
  p.outfit.hat='shark';p.inventory.caps=[[10033,'鲨鱼帽']];
  p.inventory.items=[['冰西瓜',12099],['冰西瓜','12099',3,4],['冰西瓜','12099',3,'3'],['冰西瓜','12104',3,99]];
  run('INSERT INTO users VALUES(?,?)',account,JSON.stringify(p));
  let api=createOtterStory(opts);
  const read=()=>api.getOtterStory(account,ctx),send=b=>api.otterStoryAction(account,b,ctx);
  assert.equal(read().story.shark,true);assert.equal(read().story.melons,5);
  send(order(read()));const horse=order(read());
  db.exec("CREATE TRIGGER stop BEFORE UPDATE ON users BEGIN SELECT RAISE(ABORT,'stop profile'); END");
  assert.throws(()=>send(horse),/stop profile/);assert.throws(()=>send({...horse,check:true}),err('MISSING'));
  db.exec('DROP TRIGGER stop');send(horse);persist({...requireProfile(),scene:'nongshe'});
  const kitchen=createKitchenStore({...opts,otterHooks:api.otterHooks});
  run('INSERT INTO kitchen_stock VALUES(?,?)',account,JSON.stringify({revision:0,meals:[0,0,0],stock:Array(8).fill(4)}));
  const b={action:'cook',scene:'nongshe',server:1,id:'12069',expectedRevision:0,requestId:randomUUID()};
  const act=()=>kitchen.kitchenAction(account,b,ctx),before=one('SELECT data FROM kitchen_stock');
  db.exec("CREATE TRIGGER stop BEFORE UPDATE ON kitchen_stock BEGIN SELECT RAISE(ABORT,'stop kitchen'); END");
  assert.throws(act,/stop kitchen/);assert.deepEqual(one('SELECT data FROM kitchen_stock'),before);
  assert.equal(read().story.meal,null);db.exec('DROP TRIGGER stop');
  assert.equal(act().receipt.id,'12069');assert.equal(act().replayed,true);
  api=createOtterStory(opts);assert.equal(read().story.meal,'12069');
  assert.equal(send({...horse,check:true}).story.meal,'12069');
  persist({...requireProfile(),otterStory:{step:7}});assert.throws(read,err('RECORD'));
  run('DELETE FROM users');assert.equal(one('SELECT COUNT(*) n FROM otter_story_steps').n,0);
});
