import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';
import {createStore} from '../server/store.mjs';
import {KUNTA_RULES} from '../server/kunta-catalog.mjs';
import {expeditionTarget} from '../server/expedition-catalog.mjs';
import {ONLINE_GIFT_RULES} from '../server/online-gift-catalog.mjs';

const bad=code=>e=>e.code==='DRAGON_SUMMON_'+code;
function quote(v){
  const {day,scene,server,version,ticket,cost,tickets}=v;
  return {action:'summon',day,scene,server,version,ticket,cost,tickets,confirmed:true,requestId:randomUUID()};
}
function setup(t,options={}){
  const x=sceneActivity(t,options),{store,db}=x;
  const set=time=>x.tick(Date.parse(time+'+08:00')-x.now());
  function player(name='青萝',enroll=true){
    const p=x.player(name,'midao'),id=p.account;
    const get=()=>store.getKunta(id).kunta;
    const act=(body,context=p.context)=>store.kuntaAction(id,{requestId:randomUUID(),...body},context);
    if(enroll){
      store.yinweiMissionAction(id,{action:'guard',missionId:1});
      act({action:'enroll',expectedRevision:0});
    }
    p.visit('1');
    const read=()=>store.getDragonSummon(id,p.context).dragonSummon;
    const summon=(body=quote(read()))=>store.dragonSummonAction(id,body,p.context);
    const contest=()=>store.getDragonContest(id,p.context).dragonContest;
    function play(action='join',target=null){
      const {server,scene,version,ticket,day}=contest();
      return store.dragonContestAction(id,{server,scene,version,ticket,day,action,target,requestId:randomUUID()},p.context);
    }
    function start(areaId=1106,depth=0,context=p.context){
      const target=expeditionTarget(areaId,depth);
      if(p.profile().scene!==target.scene)p.visit(target.scene);
      const body={requestId:randomUUID(),action:'startExpedition',areaId,depth,gate:depth?1:0,expectedRevision:get().revision};
      return {body,b:act(body,context).kunta.expedition};
    }
    const turn=b=>({requestId:randomUUID(),action:'expeditionTurn',expeditionId:b.id,move:'attack',turn:b.turn});
    function finish(b,watch=()=>{},context=p.context){
      let body,result;
      while(b.status==='active'){
        assert.ok(b.turn<60);x.tick(401);body=turn(b);watch(body);
        result=act(body,context);b=result.kunta.expedition;
      }
      return {b,body,result,r:b.receipt};
    }
    function collect(n){
      for(let i=0;i<n;i++)assert.equal(finish(start().b).r.dragonTickets.quantity,1);
      p.visit('1');
    }
    function veteran(){
      const n=KUNTA_RULES.maxLevel,xp=(n-1)*KUNTA_RULES.xpBase+(n-1)*(n-2)/2*KUNTA_RULES.xpPerLevel;
      db.prepare("UPDATE kunta_state SET data=json_set(data,'$.totalXp',?) WHERE account=?").run(xp,id);
      db.prepare("INSERT INTO kunta_item_ranks SELECT account,instance_id,3 FROM kunta_items WHERE account=? AND item_id='local:wood'").run(id);
    }
    const marks=()=>db.prepare('SELECT count(*) n FROM dragon_field_starts WHERE account=?').get(id).n;
    const entries=()=>db.prepare('SELECT count(*) n FROM dragon_ticket_ledger WHERE account=?').get(id).n;
    return {...p,read,summon,contest,play,get,act,start,turn,finish,collect,veteran,marks,entries};
  }
  return {...x,player,set};
}

test('八个场外目标重复胜局各记一张，校园体验券、经验、场外战报和舞龙券各自核对',t=>{
  const x=setup(t),a=x.player();
  let campus=0,field=0,first;
  for(const areaId of [1072,1073,1512,1513,1106,1107,1176,1177]){
    for(let i=0;i<2;i++){
      const {body,b}=a.start(areaId);
      assert.equal(a.marks(),1);assert.equal(a.entries(),field);
      assert.equal(a.act(body).replayed,true);assert.equal(a.marks(),1);
      const win=a.finish(b),{r,result}=win;
      assert.equal(a.marks(),0);assert.equal(r.outcome,'won');assert.equal(win.b.enemyHp,0);
      assert.equal(r.first,i===0);assert.equal(r.xpAdded,i?0:10);
      const expected={day:'2026-12-10',quantity:1,before:field,after:++field};
      assert.deepEqual(r.dragonTickets,expected);assert.deepEqual(result.growth.dragonTickets,expected);
      assert.deepEqual(a.get().expedition.receipt.dragonTickets,expected);
      const saved=x.db.prepare("SELECT payload FROM kunta_events WHERE account=? AND source_kind='expedition' AND source_id=?").get(a.account,b.id);
      assert.deepEqual(JSON.parse(saved.payload).dragonTickets,expected);
      const row=x.db.prepare("SELECT amount,contest_request FROM dragon_ticket_ledger WHERE account=? AND source='field' AND ref=?").get(a.account,r.id);
      assert.equal(row.amount,1);assert.equal(row.contest_request,null);
      if(b.scene==='boxSchool'){
        assert.ok(r.tickets.quantity>=1&&r.tickets.quantity<=10);
        assert.equal(r.tickets.before,campus);campus+=r.tickets.quantity;
        assert.equal(r.tickets.after,campus);
      }else assert.equal(r.tickets,undefined);
      const replay=a.act(win.body);assert.equal(replay.replayed,true);
      assert.deepEqual(replay.growth.dragonTickets,expected);assert.equal(a.entries(),field);
      assert.equal(a.get().campus.available,campus);
      first??=win;
    }
  }
  const old=a.act(first.body);
  assert.deepEqual(old.growth.dragonTickets,first.r.dragonTickets);
  assert.notEqual(old.kunta.expedition.id,first.b.id);
  a.visit('1');const v=a.read();
  assert.equal(v.version,16);assert.equal(v.tickets,16);assert.equal(v.fieldEarned,16);
  assert.equal(v.contestEarned,0);assert.equal(v.spent,0);assert.equal(v.team,null);
  assert.equal(a.contest().earned,0);assert.equal(a.contest().tickets,16);
  assert.doesNotMatch(JSON.stringify(old),/session_hash|sessionId|dragon_field_starts/);
  assert.ok(!JSON.stringify(old).includes(a.context.sessionId));
});

test('副本、浮石小怪、其他场外怪不混入舞龙券，既有校园券和砂砾石照常结算',t=>{
  const a=setup(t).player();
  for(const [id,depth] of [[1,1],[5,1],[2,1],[4,1],[2401,0],[2402,0],[1276,0]]){
    const {b}=a.start(id,depth);
    assert.equal(a.marks(),0);
    const {r}=a.finish(b);
    assert.equal(r.outcome,'won');assert.equal(r.dragonTickets,undefined);
    if(id===1||id===5)assert.ok(r.tickets.quantity>=1);
    if(id===2401||id===2402)assert.equal(r.stones.quantity,5);
  }
  assert.equal(a.entries(),0);
});

test('开战和每个已接受的回合都核对本人、原会话、房间及站台，不能从旧局中途补券',t=>{
  const x=setup(t),a=x.player();
  const noStart=a.start(1106,0,{});
  assert.equal(a.marks(),0);
  assert.equal(a.finish(noStart.b).r.dragonTickets,undefined);
  for(const field of ['owner','teamId','server','scene','account']){
    const {b}=a.start();assert.equal(a.marks(),1);
    const live=x.actors.get(a.account),backup={...live};
    live[field]=field==='server'?2:'other';
    x.tick(401);const next=a.act(a.turn(b)).kunta.expedition;
    assert.equal(next.status,'active');assert.equal(a.marks(),0);
    x.actors.set(a.account,backup);
    const {r}=a.finish(next);assert.equal(r.outcome,'won');assert.equal(r.dragonTickets,undefined);
  }
  const offline=a.start();assert.equal(a.marks(),1);
  const absent=a.finish(offline.b,()=>{},{});assert.equal(absent.r.dragonTickets,undefined);
  const other=a.start();
  Object.assign(a.context,x.store.createSession(a.account));a.visit(other.b.scene);
  assert.equal(a.finish(other.b).r.dragonTickets,undefined);
  const prior=a.start();assert.equal(a.marks(),1);
  x.store.deleteSession('box_session='+a.context.token);assert.equal(a.marks(),0);
  Object.assign(a.context,x.store.createSession(a.account));a.visit(prior.b.scene);
  assert.equal(a.finish(prior.b).r.dragonTickets,undefined);assert.equal(a.entries(),0);
  const school=a.start(1072);
  assert.throws(()=>a.act(a.turn(school.b),{}),{code:'EXPEDITION_PRESENCE'});
  assert.equal(a.marks(),1);assert.equal(a.get().expedition.turn,0);
  assert.equal(a.finish(school.b).r.dragonTickets.quantity,1);
});

test('未胜、战败、退出、换站、离场、过期不发券，只有新胜局可入账',t=>{
  const x=setup(t),a=x.player();
  for(const reason of ['lost','abandoned','scope-left','station','expired']){
    const {b}=a.start(1073);
    assert.equal(a.entries(),0);assert.equal(a.marks(),1);
    if(reason==='lost'){
      x.db.prepare("UPDATE kunta_state SET data=json_set(data,'$.expedition.playerHp',1) WHERE account=?").run(a.account);
      a.finish(a.get().expedition);
    }
    if(reason==='abandoned')a.act({action:'leaveExpedition',expeditionId:b.id});
    if(reason==='scope-left')a.visit('4');
    if(reason==='station')a.visit('boxSchool',2);
    if(reason==='expired')x.tick(b.expiresAt-x.now());
    const receipt=a.get().expedition.receipt;
    assert.equal(receipt.outcome,reason==='station'?'scope-left':reason);
    assert.equal(receipt.dragonTickets,undefined);assert.equal(receipt.tickets,undefined);
    assert.equal(a.marks(),0);assert.equal(a.entries(),0);
    a.visit('1');
  }
  const {r}=a.finish(a.start(1073).b);
  assert.equal(r.dragonTickets.after,1);assert.equal(r.first,true);
});

test('北京午夜前开局、次日完成只结普通战果，重新开局胜利即有券，跨日核旧单不追发',t=>{
  const x=setup(t),a=x.player();
  x.set('2026-12-31T23:59:59.500');
  Object.assign(a.context,x.store.createSession(a.account));a.visit('1');
  const first=a.start(1072);
  const win=a.finish(first.b);assert.equal(win.r.outcome,'won');
  assert.equal(win.r.dragonTickets,undefined);assert.ok(win.r.tickets.quantity>=1);
  assert.equal(a.marks(),0);assert.equal(a.entries(),0);
  assert.equal(a.act(first.body).replayed,true);assert.equal(a.marks(),0);
  const next=a.finish(a.start(1072).b);assert.equal(next.r.xpAdded,0);
  assert.deepEqual(next.r.dragonTickets,{day:'2027-01-01',quantity:1,before:0,after:1});
  assert.equal(a.act(win.body).growth.dragonTickets,undefined);
  x.tick(86400000);
  assert.deepEqual(a.act(next.body).growth.dragonTickets,next.r.dragonTickets);
  a.visit('4');assert.equal(a.read().tickets,1);assert.equal(a.read().fieldEarned,0);
});

test('末击同事务保存野怪券、校园体验券、探险事件和原单，任一写入失败后可按同一回合重试',t=>{
  const x=setup(t),a=x.player();
  let field=0;
  for(const table of ['dragon_ticket_ledger','kunta_events','kunta_actions']){
    let {b}=a.start(1513);
    while(b.enemyHp>b.combat.attackDamage){
      x.tick(401);b=a.act(a.turn(b)).kunta.expedition;
    }
    const last=a.turn(b),before=a.get();x.tick(401);
    x.db.exec("CREATE TRIGGER deny_ticket AFTER INSERT ON "+table+" BEGIN SELECT RAISE(ABORT,'no-field-ticket'); END");
    assert.throws(()=>a.act(last),/no-field-ticket/);
    x.db.exec('DROP TRIGGER deny_ticket');
    const failed=a.get();
    assert.deepEqual(failed.campus,before.campus);
    assert.deepEqual(failed.expedition,before.expedition);assert.equal(failed.revision,before.revision);
    assert.equal(a.entries(),field);assert.equal(a.marks(),1);
    const result=a.act(last);assert.equal(result.growth.dragonTickets.after,++field);
    assert.equal(result.growth.tickets.before,before.campus.available);
    assert.equal(a.marks(),0);assert.equal(a.act(last).replayed,true);assert.equal(a.entries(),field);
  }
});

function reopen(x){
  return createStore({filename:x.filename,now:x.now,getLiveActor:(id,ctx)=>
    x.actors.get(id)?.sessionId===ctx.sessionId?x.actors.get(id):null});
}

test('原会话同日重开存档可续战，跨日重开不补野怪券，旧请求不改变新局',t=>{
  const x=setup(t),a=x.player();
  for(const nextDay of [false,true]){
    if(nextDay)x.set('2026-12-10T23:59:59.999');
    let {b}=a.start();
    x.tick(401);
    const boot=reopen(x);
    try{
      let last;
      while(b.status==='active'){
        last=a.turn(b);b=boot.kuntaAction(a.account,last,a.context).kunta.expedition;
        x.tick(401);
      }
      assert.equal(b.status,'won');assert.equal(!!b.receipt.dragonTickets,!nextDay);
      assert.equal(a.entries(),1);assert.equal(a.marks(),0);
      assert.equal(boot.kuntaAction(a.account,last,a.context).replayed,true);
    }finally{boot.close();}
  }
  assert.equal(a.finish(a.start().b).r.dragonTickets.after,2);
});

test('未报名隐卫可凭野怪券召唤，药水进入背包并能在原道场补三点精力，重试不复原已用道具',t=>{
  const x=setup(t),a=x.player(),b=x.player('观众',false);
  assert.equal(b.read().enrolled,false);assert.throws(()=>b.summon(),bad('ENROLL'));
  assert.throws(()=>a.summon(),bad('TICKETS'));
  a.collect(6);assert.throws(()=>a.summon(),bad('TICKETS'));
  const stale=quote(a.read());a.collect(1);assert.throws(()=>a.summon(stale),bad('STALE'));
  const v=a.read(),body=quote(v),before=a.profile(),result=a.summon(body),r=result.receipt;
  assert.equal(result.replayed,false);assert.ok(['gold','green','fire'].includes(r.dragon));
  assert.equal(r.version,7);assert.equal(r.cost,7);assert.equal(r.before,7);assert.equal(r.after,0);
  assert.deepEqual(r.reward,{itemId:'60040002',name:'小瓶药水',quantity:1,energy:3,before:0,after:1});
  assert.equal(result.profile.coins,before.coins);
  assert.deepEqual(result.profile.inventory.items.at(-1),['小瓶药水','60040002',3]);
  assert.deepEqual(result.profile,a.profile());assert.equal(a.contest().tickets,0);
  assert.deepEqual(result.dragonSummon.history,[r]);assert.equal(result.dragonSummon.version,8);
  assert.equal(a.read().spent,7);assert.equal(a.read().stock,1);
  assert.deepEqual(b.read().history,[]);assert.equal(b.read().stock,0);
  assert.throws(()=>a.summon({...body,cost:6}),bad('CONFLICT'));
  assert.throws(()=>a.summon({...body,requestId:randomUUID()}),bad('STALE'));
  a.visit('meditationRoom');const k=a.get();
  assert.equal(k.dojo.tonics.find(t=>t.itemId==='60040002').quantity,1);
  const used=a.act({action:'useTonic',expectedRevision:k.revision,itemId:'60040002'});
  assert.equal(used.trainingReceipt.energyAdded,3);assert.equal(used.kunta.dojo.energy,k.dojo.energy+3);
  assert.equal(used.profile.inventory.items.length,before.inventory.items.length);
  a.visit('4',2);
  const replay=a.summon(body);
  assert.equal(replay.replayed,true);assert.deepEqual(replay.receipt,r);
  assert.equal(replay.dragonSummon.stock,0);assert.equal(replay.dragonSummon.tickets,0);
  assert.deepEqual(replay.profile,a.profile());
});

test('当日士气逐分抵券，野外与头尾券共用余额，查看往场和召唤回执时不重新发奖',t=>{
  const x=setup(t),a=x.player();a.veteran();a.collect(10);
  const before=quote(a.read());a.play();assert.throws(()=>a.summon(before),bad('STALE'));
  for(let i=0;i<11;i++)x.player('隐卫'+String.fromCharCode(65+i)).play();
  for(let n=1;n<=6;n++){
    const stale=quote(a.read());
    const result=a.play('challenge',a.contest().rivals[0].id);
    assert.equal(result.receipt.morale,1);assert.equal(a.read().morale,n);
    assert.equal(a.read().cost,7-n);assert.throws(()=>a.summon(stale),bad('STALE'));
  }
  x.set('2026-12-10T18:00:00');
  for(const part of ['head','tail'])assert.equal(a.play('dragon',part).receipt.tickets,1);
  const joined=a.read();assert.equal(joined.fieldEarned,10);assert.equal(joined.contestEarned,2);
  assert.equal(joined.tickets,12);assert.equal(a.contest().earned,2);
  const recent=[],oldest=quote(joined);
  for(let i=0;i<12;i++){
    const r=a.summon(i?quote(a.read()):oldest).receipt;
    assert.equal(r.before,12-i);assert.equal(r.after,11-i);assert.equal(r.cost,1);
    assert.equal(r.morale,6);assert.equal(r.reward.before,i);assert.equal(r.reward.after,i+1);
    recent.unshift(r);
  }
  assert.equal(a.contest().tickets,0);assert.equal(a.contest().earned,2);
  assert.equal(a.read().spent,12);assert.equal(a.read().version,24);
  assert.deepEqual(a.read().history,recent.slice(0,10));
  assert.throws(()=>a.summon(),bad('TICKETS'));
  const old=quote(a.read());
  x.tick(86400000);
  const later=a.read();assert.equal(later.cost,7);assert.equal(later.morale,0);
  assert.equal(later.fieldEarned,0);assert.equal(later.contestEarned,0);assert.equal(later.spent,0);
  assert.throws(()=>a.summon(old),bad('STALE'));
  const past=x.store.getDragonContest(a.account,a.context,joined.day).dragonContest;
  assert.equal(past.earned,2);assert.equal(past.tickets,0);assert.equal(past.morale,6);
  const boot=reopen(x);
  try{
    const replay=boot.dragonSummonAction(a.account,oldest,a.context);
    assert.equal(replay.replayed,true);assert.deepEqual(replay.receipt,recent.at(-1));
    assert.deepEqual(replay.dragonSummon,later);assert.equal(replay.profile.inventory.items.length,12);
  }finally{boot.close();}
});

test('券不足、道具格满或事务中断均不扣券，背包入账和回执必须同时保存',t=>{
  let pause=false;
  const x=setup(t,{isDeploymentDraining:()=>pause}),a=x.player();a.collect(7);
  const prior=a.profile(),body=quote(a.read()),bag=prior.inventory.items;
  const fill=items=>x.db.prepare("UPDATE users SET profile=json_set(profile,'$.inventory.items',json(?)) WHERE account=?")
    .run(JSON.stringify(items),a.account);
  fill(Array.from({length:ONLINE_GIFT_RULES.maxItems},()=>['中瓶药水','60040001',3]));
  assert.equal(a.read().full,true);assert.throws(()=>a.summon(body),bad('STALE'));
  assert.throws(()=>a.summon(),bad('FULL'));assert.equal(a.read().tickets,7);
  fill(bag);
  pause=true;assert.throws(()=>a.summon(body),bad('PAUSE'));pause=false;
  for(const [event,off] of [['AFTER INSERT ON dragon_ticket_ledger',false],['BEFORE UPDATE OF profile ON users',true],
    ['AFTER INSERT ON dragon_summons',false]]){
    x.db.exec('CREATE TRIGGER no_summon '+event+' BEGIN SELECT RAISE('+(off?'IGNORE':"ABORT,'rejected'")+'); END');
    assert.throws(()=>a.summon(body),off?bad('STALE'):/rejected/);
    x.db.exec('DROP TRIGGER no_summon');
    assert.equal(a.read().tickets,7);assert.equal(a.read().version,7);assert.deepEqual(a.read().history,[]);
    assert.deepEqual(a.profile(),prior);
  }
  const result=a.summon(body);assert.equal(result.receipt.after,0);
  assert.equal(result.profile.revision,prior.revision+1);
  pause=true;assert.equal(a.summon(body).replayed,true);
  assert.equal(a.entries(),8);assert.equal(a.read().stock,1);
  assert.deepEqual(x.db.prepare('PRAGMA foreign_key_check').all(),[]);
});

test('原场景和原会话才能确认新消费，未确认或临近午夜的旧报价不跨日生效，原单可核对',t=>{
  const x=setup(t),a=x.player(),b=x.player('荷叶');a.collect(7);b.collect(7);
  const original=quote(a.read());
  assert.throws(()=>b.summon(original),bad('STALE'));
  a.visit('4');assert.throws(()=>a.summon(original),bad('STALE'));
  a.visit('1',2);assert.throws(()=>a.summon({...original,server:2}),bad('STALE'));
  a.visit('midao');assert.throws(()=>a.summon(original),{code:'DRAGON_CONTEST_SCENE'});
  a.visit('1');
  x.actors.get(a.account).owner=b.account;
  assert.throws(()=>a.summon(original),{code:'DRAGON_CONTEST_PRESENCE'});
  a.visit('1');const old=quote(a.read());
  Object.assign(a.context,x.store.createSession(a.account));a.visit('1');
  assert.throws(()=>a.summon(old),bad('STALE'));
  const fresh=quote(a.read());
  x.set('2026-12-11T00:00:00');assert.throws(()=>a.summon(fresh),bad('STALE'));
  assert.equal(a.read().tickets,7);assert.equal(a.read().fieldEarned,0);
  const body=quote(a.read()),got=a.summon(body);assert.equal(got.receipt.day,'2026-12-11');
  assert.equal(got.dragonSummon.spent,7);
  x.store.deleteSession('box_session='+a.context.token);
  assert.throws(()=>a.summon(body),{code:'AUTH_REQUIRED'});
  Object.assign(a.context,x.store.createSession(a.account));a.visit('4');
  x.tick(86400000);
  const replay=a.summon(body);
  assert.equal(replay.replayed,true);assert.deepEqual(replay.receipt,got.receipt);
  assert.equal(replay.dragonSummon.spent,0);assert.equal(replay.dragonSummon.day,'2026-12-12');
  assert.equal(replay.dragonSummon.stock,1);assert.equal(b.read().tickets,7);
});

test('龙之召唤 API 核验登录、来源及逐笔确认，并发同单重读、不同单只消费一次',async t=>{
  const x=setup(t),api=await activityApi(t,x),a=x.player();a.collect(14);
  const read='dragon-summon',write=read+'/action';
  assert.equal((await api(null,read)).status,401);
  assert.equal((await api(a,read+'?day=2026-12-10')).status,400);
  assert.equal((await api(a,write)).status,405);
  const initial=await api(a,read);assert.equal(initial.status,200);assert.equal(initial.profile,undefined);
  const body=quote(initial.dragonSummon);
  assert.equal((await api(a,write,body,'https://other.invalid')).status,403);
  assert.equal((await api(a,write+'?day=2026-12-10',body)).status,400);
  for(const patch of [{confirmed:false},{confirmed:undefined},{dragon:'gold'},{crystals:79},{reward:{}},
    {morale:6},{action:'card'},{ticket:'bad'},{tickets:-1},{quantity:2},{requestId:'request'},{cost:0}]){
    const result=await api(a,write,{...body,...patch});
    assert.equal(result.status,400);assert.equal(result.code,'DRAGON_SUMMON_FIELDS');
  }
  for(const patch of [{tickets:7},{cost:1},{version:0}])
    assert.equal((await api(a,write,{...body,...patch})).code,'DRAGON_SUMMON_STALE');
  const [p,q]=await Promise.all([api(a,write,body),api(a,write,body)]);
  assert.equal(p.status,200);assert.equal(q.status,200);assert.notEqual(p.replayed,q.replayed);
  assert.deepEqual(p.receipt,q.receipt);assert.equal(p.profile.inventory.items.length,1);
  assert.equal(p.dragonSummon.tickets,7);assert.equal(q.dragonSummon.stock,1);
  const one=quote(a.read()),two=quote(a.read());
  const results=await Promise.all([api(a,write,one),api(a,write,two)]);
  assert.deepEqual(results.map(v=>v.status).sort(),[200,409]);
  assert.equal(a.read().tickets,0);assert.equal(a.read().history.length,2);
  assert.equal(a.profile().inventory.items.length,2);
  const replay=await api(a,write,body);
  assert.equal(replay.replayed,true);assert.deepEqual(replay.receipt,p.receipt);
  assert.equal(replay.profile.inventory.items.length,2);assert.equal(replay.dragonSummon.stock,2);
  assert.doesNotMatch(JSON.stringify(replay),/session_hash|sessionId|passwordHash|digest/);
});
