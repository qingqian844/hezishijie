import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {createStore,defaultProfile} from '../server/store.mjs';
import {createHatSkillStore} from '../server/hat-skill-store.mjs';
import {createYardStore} from '../server/yard-store.mjs';
import {createLiveGifts} from '../server/live-gifts.mjs';
import {PROFESSION_COURSES,PROFESSION_RULES} from '../server/profession-catalog.mjs';

const hats=['10315','10316','10317'];
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const start=Date.parse('2012-12-12T10:00:00+08:00');
const target=p=>({id:p.id,turn:p.turn,slot:p.slots[p.turn]});

// Use the production stores over a small in-memory schema for legacy caps,
// partial inventories, and a failure during the second player's write.
function isolated(t,options){
  const db=new DatabaseSync(':memory:');t.after(()=>db.close());
  db.exec(`CREATE TABLE users(account TEXT PRIMARY KEY,profile TEXT);
    CREATE TABLE community_home_visits(id INTEGER PRIMARY KEY,owner TEXT,visitor TEXT);
    CREATE TABLE friendships(account_low TEXT,account_high TEXT);
    CREATE TABLE social_blocks(actor TEXT,target TEXT);`);
  const one=(sql,...args)=>db.prepare(sql).get(...args),run=(sql,...args)=>db.prepare(sql).run(...args);
  function transaction(fn){
    db.exec('BEGIN IMMEDIATE');
    try{const value=fn();db.exec('COMMIT');return value;}
    catch(e){if(db.isTransaction)db.exec('ROLLBACK');throw e;}
  }
  const requireProfile=id=>JSON.parse(one('SELECT profile FROM users WHERE account=?',id).profile);
  const persist=p=>run('UPDATE users SET profile=? WHERE account=?',JSON.stringify(p),p.account);
  const opts={...options,db,one,run,transaction,requireProfile,persist};
  const skills=createHatSkillStore({...opts,blocked:()=>false});
  const yard=createYardStore({...opts,springGreeting:skills.springGreeting,footballPair:skills.footballPair});
  function change(c,fn){const p=requireProfile(c.account);fn(p);persist(p);}
  function add(account,name,i){
    const p={...defaultProfile(account,name),scene:'square',visitOwner:''};
    p.outfit.hat=hats[i];
    // Numeric legacy cap rows remain valid. No profession progress is required.
    p.inventory.caps=hats.map(id=>[i?Number(id):id,'球帽',0,'Infinity']);
    run('INSERT INTO users VALUES(?,?)',account,JSON.stringify(p));
    return randomUUID();
  }
  const count=()=>one('SELECT COUNT(*) n FROM hat_skill_rewards').n;
  return {...yard,...skills,db,run,count,add,change,getProfile:requireProfile};
}

function field(t,real=false){
  const accounts=new Map(),updates=[];
  let time=start,serial=7512406,paused=false;
  const now=()=>time,advance=ms=>time+=ms;
  const scope=c=>({server:c.server,scene:c.scene,owner:c.owner});
  const opts={now,isDeploymentDraining:()=>paused,getLiveActor:(account,ctx)=>{
    const c=accounts.get(account);
    return c?.room&&!c.removed&&(!ctx||ctx.sessionId===c.sessionId)&&!c.stale?{...scope(c),teamId:c.teamId}:null;
  }};
  const store=real?createStore({...opts,filename:':memory:',accountNumber:()=>String(++serial)}):isolated(t,opts);
  if(real)t.after(()=>store.close());
  const people=['北风','南风','观众'].map((name,i)=>{
    const account=real?store.createUser({name,passwordHash:'scrypt$test-football-pair'}).account:String(++serial);
    const sessionId=real?store.createSession(account).sessionId:store.add(account,name,i);
    const c={account,sessionId,server:1,scene:'square',room:'1:square:public',owner:'',teamId:null,log:[]};
    accounts.set(account,c);
    if(real)store.savePosition(account,{scene:'square',server:1,visitOwner:''});
    return c;
  });
  const [a,b,c]=people;
  const gifts=createLiveGifts({store,accounts,now,scope,allowed:c=>!c.limited,
    visitAllowed:c=>!c.revoked,busy:c=>!!c.busy,send:(c,m)=>c.log.push(structuredClone(m)),
    updateProfile:p=>{
      const who=accounts.get(p.account);
      assert.equal(gifts.busy(who),false);assert.equal(who.log.at(-1).phase,'done');
      updates.push(p);gifts.changed(who);
    }});
  const write=(c,op,data)=>gifts.receive(c,{type:'gift-pair',op,...data});
  const profile=c=>store.getProfile(c.account),both=()=>[profile(a),profile(b)];
  function send(c,op,data,phase='error'){
    const n=c.log.length;write(c,op,data);
    assert.equal(c.log.length,n+1);const reply=c.log[n];assert.equal(reply.phase,phase,reply.message);
    return reply;
  }
  const invite=()=>({target:b.account,hat:profile(a).outfit.hat,peerHat:profile(b).outfit.hat});
  const ask=()=>send(a,'football',invite(),'invite');
  const accept=(p=ask())=>send(b,'accept',{id:p.id},'play');
  const next=(p,phase=p.turn===5?'done':'play')=>send(p.turn%2?b:a,'footballStep',target(p),phase);
  function last(p=accept()){for(let i=0;i<5;i++)p=next(p);return p;}
  function finish(){next(last());return [a,b].map(c=>c.log.at(-1).reward);}
  function quiz(c,teacher){
    const params={target:teacher.account,hatId:profile(teacher).outfit.hat};
    const call=data=>store.hatSkillAction(c.account,{...params,...data},{sessionId:c.sessionId});
    const {round,claimed}=call({action:'show'});
    for(let choice=0;choice<3;choice++){
      const res=call({action:'answer',round,choice});
      if(res.correct)return {claimed,...res};
    }
    assert.fail('没有正确选项');
  }
  return {a,b,c,accounts,updates,store,gifts,advance,now,pause:()=>paused=true,profile,both,write,send,invite,ask,accept,next,last,finish,quiz};
}

test('足球小将 · 从颠球课领同款帽，两人真进度合练后学球只交回旧收据，不动课程和盒币',t=>{
  const {a,b,store,advance,finish,both,quiz,updates}=field(t,true);
  for(const who of [a,b]){
    const course=PROFESSION_COURSES.find(row=>row.id==='football-juggle');
    const act=body=>store.professionAction(who.account,body);
    for(let n=0;n<course.total;n++){
      const {session}=act({action:'start',courseId:course.id});
      advance(180000);act({action:'finish',sessionId:session.id});
    }
    act({action:'claimHat',hatId:'10315'});
    store.updateProfile(who.account,{outfit:{hat:'10315'}});
  }
  const lesson=()=>[a,b].map(c=>store.getProfessions(c.account).professions);
  const career=lesson(),before=both(),pair=finish();
  const after=both();assert.equal(updates.length,2);
  for(const [i,result] of pair.entries()){
    assert.deepEqual(result,{item:'71000025',name:'喇叭',fresh:true});
    assert.deepEqual(after[i].inventory.items,[...before[i].inventory.items,['喇叭','71000025',3]]);
    assert.equal(after[i].coins,before[i].coins);assert.equal(after[i].revision,before[i].revision+1);
  }
  const old=quiz(a,b);
  assert.ok(old.claimed&&old.replayed);assert.match(old.receiptId,uuid);
  assert.equal(quiz(a,b).receiptId,old.receiptId);
  assert.deepEqual(finish().map(r=>r.fresh),[false,false]);
  assert.deepEqual(both(),after);assert.deepEqual(lesson(),career);assert.equal(updates.length,2);
});

test('足球小将 · 异帽六步轮流，最后射门才各按同伴帽发一份，收据与帽序只发双方',t=>{
  const {a,b,c,store,advance,now,ask,accept,next,updates,both,send,gifts}=field(t);
  const before=both(),offer=ask();assert.match(offer.id,uuid);
  assert.equal(offer.expiresAt,now()+20000);
  function inspect(p){
    for(const [i,who] of [a,b].entries()){
      const m=who.log.at(-1);
      assert.deepEqual([m.account,m.scene,m.server,m.owner,m.name,m.role,m.id,m.game,m.serverTime,m.phase,m.type],
        [who.account,'square',1,'',before[1-i].name,i?'guest':'host',offer.id,'football',now(),p.phase,'gift-pair']);
      assert.deepEqual(m.hats,['10315','10316']);assert.equal(m.expiresAt,p.expiresAt);
      assert.equal(m.turn,p.turn);assert.deepEqual(m.slots,p.slots);
    }
  }
  inspect(offer);advance(19999);let p=accept(offer);
  const {slots,expiresAt}=p;
  assert.equal(expiresAt,now()+60000);assert.equal(slots.length,6);
  assert.ok(slots.every((n,i)=>[0,1,2].includes(n)&&n!==slots[i-1]));
  for(let i=0;i<6;i++){
    inspect(p);assert.equal(p.turn,i);assert.equal(p.expiresAt,expiresAt);assert.deepEqual(p.slots,slots);
    assert.equal(store.count(),0);assert.deepEqual(both(),before);
    advance(i===5?9999:10000);const previous=p;p=next(previous);
    if(i===5){
      assert.deepEqual(a.log.at(-1).reward,{item:'71000027',name:'海报',fresh:true});
      assert.deepEqual(b.log.at(-1).reward,{item:'71000025',name:'喇叭',fresh:true});
      assert.equal(p.id,offer.id);assert.equal(p.game,'football');assert.match(p.message,/喇叭/);
      const old=send(b,'footballStep',target(previous));assert.equal(old.id,offer.id);assert.equal(old.turn,5);
    }
  }
  assert.equal(store.count(),2);assert.deepEqual(updates,both());
  assert.equal(gifts.busy(a)||gifts.busy(b),false);assert.deepEqual(c.log,[]);
  for(const who of [a,b])assert.deepEqual(store.springSummary(who.account),{matches:0,today:[],toys:[]});
});

test('足球小将 · 学球先领后可满包陪练，跨不同伙伴与换帽按材料去重，北京零点换日',t=>{
  const {a,b,c,store,profile,quiz,finish,advance,updates}=field(t);
  store.change(c,p=>p.outfit.hat='10316');
  const first=quiz(a,c);assert.equal(first.claimed,false);
  store.change(a,p=>{while(p.inventory.items.length<PROFESSION_RULES.maxMaterialItems)p.inventory.items.push(['旧材料','71000010',3]);});
  assert.deepEqual(finish().map(r=>r.fresh),[false,true]);assert.equal(updates.length,1);
  assert.equal(quiz(a,b).receiptId,first.receiptId);
  store.change(a,p=>{p.inventory.items.length=1;});
  store.change(b,p=>p.outfit.hat='10317');
  assert.deepEqual(finish(),[{item:'71000029',name:'红牌',fresh:true},{item:'71000025',name:'喇叭',fresh:false}]);
  assert.equal(store.count(),3);
  const red=quiz(a,b);assert.ok(red.replayed);advance(14*3600000);
  assert.deepEqual(finish().map(r=>r.fresh),[true,true]);
  assert.notEqual(quiz(a,b).receiptId,red.receiptId);
  assert.equal(store.count(),3);assert.deepEqual(profile(a).inventory.items.map(r=>r[1]),['71000027','71000029','71000029']);
});

test('足球小将 · 自邀、缺帽、伪报对方、越步错位、重按、旧单与混入新年动作都不能推进',t=>{
  const {a,b,c,store,invite,ask,accept,send,next,finish,both}=field(t),before=both();
  for(const patch of [{target:a.account},{hat:'10360'},{peerHat:'10317'},{hat:10315},{peerHat:null},{game:'football'}]){
    const e=send(a,'football',{...invite(),...patch});assert.equal(e.game,'football');assert.equal(e.id,undefined);
  }
  store.change(a,p=>p.inventory.caps=[]);send(a,'football',invite());
  store.change(a,p=>p.inventory.caps=before[0].inventory.caps);
  const offer=ask(),id=offer.id;
  send(a,'accept',{id});send(c,'accept',{id});send(a,'football',invite());
  send(a,'footballStep',{id,turn:0,slot:0});
  let p=accept(offer);const tap=target(p);
  send(b,'accept',{id});send(b,'footballStep',tap);send(a,'springStep',tap);
  for(const patch of [{slot:(tap.slot+1)%3},{turn:2},{slot:String(tap.slot)},{reward:1},{turn:'0'}])send(a,'footballStep',{...tap,...patch});
  a.limited=true;const slow=send(a,'footballStep',tap);a.limited=false;
  assert.equal(slow.id,id);assert.equal(slow.turn,0);
  p=next(p);assert.equal(p.turn,1);send(a,'footballStep',tap);
  const end=send(b,'cancel',{id},'end');assert.equal(end.game,'football');
  assert.equal(store.count(),0);assert.deepEqual(both(),before);
  const other=ask();assert.notEqual(other.id,id);
  assert.equal(send(a,'footballStep',tap).id,id);send(b,'accept',{id});
  send(a,'cancel',{id:other.id},'end');assert.ok(finish().every(r=>r.fresh));
});

test('足球小将 · 拒绝冷却、20 秒邀约及 60 秒练球到点失效，午夜旧轮不能占新一天名额',t=>{
  const {a,b,ask,accept,last,next,send,invite,store,advance,gifts,now,finish}=field(t);
  send(b,'decline',{id:ask().id},'end');advance(59999);send(a,'football',invite());advance(1);
  const offer=ask();advance(20000);send(b,'accept',{id:offer.id},'end');
  const p=last();advance(60000);next(p,'end');
  const idle=accept();advance(60000);gifts.tick(now());
  assert.equal(a.log.at(-1).phase,'end');assert.equal(b.log.at(-1).id,idle.id);
  advance(start+14*3600000-now()-1);const late=last();advance(1);
  assert.match(next(late,'end').message,/新的一天/);assert.equal(store.count(),0);
  assert.deepEqual(finish().map(r=>r.fresh),[true,true]);
});

test('足球小将 · 断线、重登、离场、换站、改帽、互屏蔽、同房权限变化与维护均止于射门前',t=>{
  for(const disrupt of [
    x=>x.gifts.leave(x.b),
    x=>x.accounts.set(x.b.account,{...x.b,sessionId:randomUUID()}),
    x=>x.b.removed=true,
    x=>x.b.stale=true,
    x=>x.b.room='2:square:public',
    x=>x.b.server=2,
    x=>x.b.scene='4',
    x=>x.b.owner=x.a.account,
    x=>x.b.teamId=42,
    x=>x.b.revoked=true,
    x=>x.a.busy=true,
    x=>x.store.change(x.a,p=>p.server=3),
    x=>x.store.change(x.b,p=>p.inventory.caps=[]),
    x=>x.store.change(x.b,p=>p.outfit.hat='10317'),
    x=>x.store.run('INSERT INTO social_blocks VALUES(?,?)',x.a.account,x.b.account),
    x=>x.store.run('INSERT INTO social_blocks VALUES(?,?)',x.b.account,x.a.account),
    x=>x.pause()
  ]){
    const x=field(t),p=x.last();disrupt(x);x.write(x.b,'footballStep',target(p));
    assert.equal(x.store.count(),0,String(disrupt));assert.equal(x.updates.length,0);
    assert.equal(x.a.log.at(-1).phase,'end',String(disrupt));
    assert.equal(x.gifts.busy(x.a)||x.gifts.busy(x.b),false);
  }
  const x=field(t);x.ask();x.store.change(x.a,p=>p.outfit.hat='10316');x.gifts.changed(x.a);
  assert.equal(x.b.log.at(-1).phase,'end');assert.equal(x.store.count(),0);
});

test('足球小将 · 一方满包与第二人入包失败均不提前发，原轮不能复投，重新合练仍能领',t=>{
  const {a,b,store,both,last,next,finish,updates,send}=field(t);
  const before=both(),p=last();
  store.change(b,p=>p.inventory.items=Array(PROFESSION_RULES.maxMaterialItems).fill(['旧材料','71000010',3]));
  assert.match(next(p,'end').message,/背包/);
  assert.equal(store.count(),0);assert.deepEqual(both()[0],before[0]);
  store.change(b,p=>p.inventory.items=[]);
  const retry=last();
  store.db.exec(`CREATE TRIGGER deny_second BEFORE UPDATE ON users WHEN NEW.account='${b.account}'
    BEGIN SELECT RAISE(ABORT,'模拟第二人入包失败'); END`);
  next(retry,'end');assert.equal(store.count(),0);assert.deepEqual(both(),before);assert.equal(updates.length,0);
  store.db.exec('DROP TRIGGER deny_second');send(b,'footballStep',target(retry));
  assert.deepEqual(both(),before);assert.ok(finish().every(r=>r.fresh));
  assert.equal(updates.length,2);assert.equal(updates[0].account,a.account);
});

test('足球小将 · 船舱、单人剧情与睡房不发邀请，新年四步仍发原奖励',t=>{
  const {a,b,store,send,invite,profile,now}=field(t);
  for(const scene of ['dada','story1act1','divingroom']){
    for(const c of [a,b]){c.scene=scene;store.change(c,p=>p.scene=scene);}
    send(a,'football',invite());
  }
  for(const c of [a,b]){
    c.scene='square';
    store.change(c,p=>{p.scene=c.scene;p.outfit.hat='10360';p.inventory.caps.push(['10360','年帽',0,'Infinity']);});
  }
  send(a,'football',invite());
  const {id}=send(a,'spring',{target:b.account,hat:'10360',game:'10360'},'invite');
  let p=send(b,'accept',{id},'play');assert.equal(p.expiresAt,now()+30000);
  assert.equal(p.slots.length,4);assert.equal(p.hats,undefined);send(a,'footballStep',target(p));
  const before=profile(a);
  for(let i=0;i<4;i++)p=send(i%2?b:a,'springStep',target(p),i===3?'done':'play');
  assert.deepEqual(p.reward,{fresh:true,toy:'溜溜球'});assert.equal(profile(a).coins,before.coins+1);
  assert.equal(store.springSummary(a.account).matches,1);
});

test('足球小将 · 同一小家可合练，房主不同不能联通，最后一击等到过期不结算',t=>{
  const {a,b,store,send,invite,advance,last,next,finish,both}=field(t);
  for(const who of [a,b]){
    who.room='1:home:'+a.account;who.owner=a.account;who.scene='home';
    store.change(who,p=>{p.scene='home';p.visitOwner=a.account;});
  }
  store.change(b,p=>p.visitOwner=b.account);send(a,'football',invite());
  store.change(b,p=>p.visitOwner=a.account);
  const p=last(),before=both(),submit=store.liveGift;
  // Delay the transaction clock until after the socket's initial checks.
  store.liveGift=(...args)=>{if(args[3])advance(60000);return submit(...args);};
  next(p,'end');assert.equal(store.count(),0);assert.deepEqual(both(),before);
  store.liveGift=submit;assert.deepEqual(finish().map(r=>r.fresh),[true,true]);
});
