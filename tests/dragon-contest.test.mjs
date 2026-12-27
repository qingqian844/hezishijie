import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';
import {createStore} from '../server/store.mjs';
import {createDragonContest} from '../server/dragon-contest.mjs';
import {KUNTA_RULES} from '../server/kunta-catalog.mjs';

const bad=code=>e=>e.code==='DRAGON_CONTEST_'+code;
function form(v,action='join',target=null){
  const {day,server,scene,version,ticket}=v;
  return {action,day,server,scene,version,ticket,requestId:randomUUID(),target};
}
function setup(t,options){
  const x=sceneActivity(t,options),{store,db}=x;
  const set=s=>x.tick(Date.parse(s+'+08:00')-x.now());
  function member(name,scene='1',enroll=true){
    const p=x.player(name,'midao'),id=p.account;
    if(enroll){
      store.yinweiMissionAction(id,{action:'guard',missionId:1});
      store.kuntaAction(id,{action:'enroll',expectedRevision:0,requestId:randomUUID()},p.context);
    }
    // 与擂台测试同一套满级隐卫和强化木剑。强弱对战两端均可确定胜负，随机招式不替换。
    function veteran(){
      const n=KUNTA_RULES.maxLevel,xp=(n-1)*KUNTA_RULES.xpBase+(n-1)*(n-2)/2*KUNTA_RULES.xpPerLevel;
      db.prepare("UPDATE kunta_state SET data=json_set(data,'$.totalXp',?) WHERE account=?").run(xp,id);
      db.prepare("INSERT INTO kunta_item_ranks SELECT account,instance_id,3 FROM kunta_items WHERE account=? AND item_id='local:wood'").run(id);
    }
    p.visit(scene);
    const view=day=>store.getDragonContest(id,p.context,day).dragonContest;
    const act=body=>store.dragonContestAction(id,body,p.context);
    const send=(action,target)=>act(form(view(),action,target));
    const join=()=>send().dragonContest;
    return {...p,veteran,view,act,send,join};
  }
  return {...x,set,member};
}

function checkFilm({battle,action,morale,tickets}){
  const {me,enemy,outcome,rounds}=battle;
  let playerHp=me.stamina,enemyHp=enemy.stamina;
  assert.ok(rounds.length>0);
  for(const round of rounds){
    assert.ok(playerHp>0&&enemyHp>0);
    const hit=(m,hp)=>{
      assert.ok(['punch','kick','spin','wheel'].includes(m.move));
      assert.ok(Number.isInteger(m.damage)&&m.damage>0&&m.damage<=hp);
      assert.equal(typeof m.critical,'boolean');
      assert.equal(typeof m.blocked,'boolean');
      assert.ok(!m.critical||!m.blocked);
      return hp-m.damage;
    };
    enemyHp=hit(round.attack,enemyHp);
    if(enemyHp)playerHp=hit(round.reply,playerHp);
    else assert.equal(round.reply,null);
    assert.equal(round.playerHp,playerHp);assert.equal(round.enemyHp,enemyHp);
  }
  assert.equal(playerHp*enemyHp,0);
  assert.equal(outcome,enemyHp===0?'won':'lost');
  assert.equal(morale,Number(outcome==='won'&&action==='challenge'));
  assert.equal(tickets,Number(outcome==='won'&&action==='dragon'));
}
const targetIds=v=>v.targets.map(row=>row.id);

test('舞龙大赛按北京时间开场，本人每天只能报一次名，两个本机隐卫可分队，未报名者不能挑战',t=>{
  const x=setup(t);
  x.set('2026-12-10T05:59:59.999');
  const a=x.member('芽芽'),b=x.member('星星','4'),c=x.member('黄豆'),d=x.member('小新','1',false);
  const early=a.view();assert.equal(early.phase,'closed');
  assert.equal(early.day,'2026-12-10');assert.equal(early.version,0);
  assert.equal(early.joinedAt,null);assert.equal(early.team,null);
  assert.throws(()=>a.join(),bad('PHASE'));
  x.tick();
  assert.throws(()=>a.act(form(early)),bad('STALE'));
  assert.equal(d.view().enrolled,false);assert.equal(d.view().me,null);
  assert.throws(()=>d.join(),bad('ENROLL'));
  assert.throws(()=>c.send('challenge',randomUUID()),bad('JOIN'));
  const f=form(a.view()),g=form(b.view()),first=a.act(f),v=first.dragonContest;
  assert.equal(v.phase,'day');assert.equal(v.version,1);assert.equal(first.replayed,false);
  assert.ok(['green','fire'].includes(v.team));assert.equal(v.joinedAt,x.now());
  assert.equal(first.receipt.team,v.team);assert.equal(first.receipt.battle,null);
  assert.deepEqual(v.battles,[]);assert.deepEqual(v.rivals,[]);
  assert.throws(()=>a.send('challenge',randomUUID()),bad('TARGET'));
  assert.throws(()=>a.send('dragon','tail'),bad('PHASE'));
  assert.deepEqual(a.act(f),{...first,replayed:true});
  assert.throws(()=>a.act({...f,scene:'4'}),bad('CONFLICT'));
  assert.throws(()=>a.act({...f,requestId:randomUUID()}),bad('STALE'));
  assert.throws(()=>a.join(),bad('JOINED'));
  x.set('2026-12-10T17:59:59.999');
  const w=b.act(g).dragonContest;
  assert.notEqual(w.team,v.team);assert.equal(w.rivals.length,1);
  assert.deepEqual(w.teams,{green:{members:1,morale:0},fire:{members:1,morale:0}});
  assert.deepEqual(a.view().teams,w.teams);assert.equal(w.winner,null);
  const challenge=form(w,'challenge',w.rivals[0].id),late=form(c.view());
  x.tick();
  assert.throws(()=>b.act(challenge),bad('PHASE'));assert.throws(()=>c.act(late),bad('PHASE'));
  assert.throws(()=>c.send('dragon','tail'),bad('JOIN'));
  assert.equal(a.view().phase,'night');assert.equal(a.view().winner,null);
  for(const p of [a,b]){
    assert.deepEqual(p.view().rivals,[]);
    assert.deepEqual(targetIds(p.view()),['tail']);
    assert.throws(()=>p.send('dragon','head'),bad('TARGET'));
  }
  assert.deepEqual(a.view().teams,w.teams);
});

test('白天用真实昆塔装备和逐击结果计主动胜者士气，战报可反复回看，不影响道场或对方',t=>{
  const x=setup(t),a=x.member('阿木'),b=x.member('年糕','4');
  a.veteran();a.join();b.join();
  const {store,db,actors}=x;
  const profile=p=>[p.profile(),store.getKunta(p.account).kunta];
  const before=[profile(a),profile(b)];
  const [rival]=b.view().rivals;
  assert.equal(rival.level,31);assert.equal(rival.strength,before[0][1].strength);
  assert.deepEqual(Object.keys(rival).sort(),['agility','id','level','stamina','strength']);
  const lose=b.send('challenge',rival.id);
  checkFilm(lose.receipt);assert.equal(lose.receipt.battle.outcome,'lost');
  assert.equal(lose.dragonContest.morale,0);assert.deepEqual(lose.dragonContest.rivals,[]);
  assert.throws(()=>b.send('challenge',rival.id),bad('TARGET'));
  assert.equal(a.view().morale,0);assert.deepEqual(a.view().battles,[]);
  const view=a.view(),cmd=form(view,'challenge',view.rivals[0].id);
  actors.delete(b.account); // 已报名者可离线，只有主动挑战方须在场。
  const won=a.act(cmd),v=won.dragonContest;
  checkFilm(won.receipt);assert.equal(won.receipt.battle.outcome,'won');
  assert.equal(v.morale,1);assert.equal(v.teams[v.team].morale,1);
  assert.equal(v.winner,null);assert.equal(v.tickets,0);
  assert.deepEqual(v.battles,[won.receipt]);assert.deepEqual(v.rivals,[]);
  assert.equal(a.act(cmd).replayed,true);assert.deepEqual(a.act(cmd).receipt,won.receipt);
  assert.equal(a.view().version,2);assert.equal(a.view().morale,1);
  assert.throws(()=>a.act({...cmd,requestId:randomUUID()}),bad('STALE'));
  assert.deepEqual([profile(a),profile(b)],before);
  assert.equal(db.prepare("SELECT COUNT(*) n FROM kunta_events WHERE source_kind IN ('sparring','leitai')").get().n,0);
  assert.doesNotMatch(JSON.stringify(won),/年糕|instanceId|totalXp|loadout|sessionId|passwordHash|secretOrders/);
  assert.ok(!JSON.stringify(won).includes('"'+b.account+'"'));
});

test('本人实装、敌方实装、屏蔽和换站后需重读，不能用旧单冒领，也不能指定同队或未报名者',t=>{
  const x=setup(t),{store,actors}=x;
  const a=x.member('小叶'),b=x.member('小云','4');
  a.join();b.join();
  const pick=()=>{const v=a.view();return form(v,'challenge',v.rivals[0].id);};
  const first=pick();b.veteran();
  assert.throws(()=>a.act(first),bad('STALE'));
  const second=pick();a.veteran();
  assert.throws(()=>a.act(second),bad('STALE'));
  const body=pick();
  assert.throws(()=>a.send('challenge',b.view().rivals[0].id),bad('TARGET'));
  assert.throws(()=>a.send('challenge',randomUUID()),bad('TARGET'));
  for(const [who,other] of [[b,a],[a,b]]){
    store.blockFriend(who.account,other.account);
    assert.deepEqual(a.view().rivals,[]);assert.deepEqual(b.view().rivals,[]);
    assert.throws(()=>a.act(body),bad('STALE'));
    assert.throws(()=>a.send('challenge',body.target),bad('TARGET'));
    store.unblockFriend(who.account,other.account);
  }
  const live=actors.get(a.account);
  for(const field of ['owner','teamId']){
    live[field]='other';assert.throws(()=>a.act(body),bad('PRESENCE'));delete live[field];
  }
  actors.delete(a.account);assert.throws(()=>a.view(),bad('PRESENCE'));
  a.visit('4');assert.throws(()=>a.act(body),bad('STALE'));
  a.visit('1',2);assert.throws(()=>a.act(body),bad('STALE'));
  const changed=pick();
  assert.throws(()=>a.act({...body,server:2}),bad('STALE'));
  a.visit('midao');assert.throws(()=>a.act(changed),bad('SCENE'));
  a.visit('1',2);
  actors.get(a.account).server=1;assert.throws(()=>a.act(changed),bad('PRESENCE'));
  a.visit('1',2);actors.get(a.account).scene='4';assert.throws(()=>a.view(),bad('PRESENCE'));
  a.visit('1',2);
  assert.equal(a.view().version,1);assert.equal(a.view().morale,0);
  assert.equal(a.view().rivals.length,1);
  assert.throws(()=>store.dragonContestAction(a.account,changed,b.context),e=>e.code==='AUTH_REQUIRED');
  Object.assign(a.context,store.createSession(a.account));a.visit('1',2);
  assert.throws(()=>a.act(changed),bad('STALE'));
  const current=pick();
  store.deleteSession('box_session='+a.context.token);
  assert.throws(()=>a.act(current),e=>e.code==='AUTH_REQUIRED');
  assert.deepEqual(b.view().teams,{green:{members:1,morale:0},fire:{members:1,morale:0}});
});

test('日间限六个不同敌手，分数不因换站重置，队友共享胜方资格而不共享个人战果',t=>{
  const x=setup(t),a=x.member('石榴');a.veteran();const initial=a.join(),all=[a];
  for(let i=1;i<14;i++){
    const p=x.member('选手'+String.fromCharCode(64+i));all.push(p);p.join();
  }
  const v=a.view(),friend=all.slice(1).find(p=>p.view().team===initial.team);
  assert.deepEqual(v.teams,{green:{members:7,morale:0},fire:{members:7,morale:0}});
  assert.equal(v.rivals.length,6);
  const seen=new Set();
  for(let i=0;i<6;i++){
    const before=a.view(),{id}=before.rivals[0];
    assert.ok(!seen.has(id));seen.add(id);
    const fight=a.send('challenge',id);checkFilm(fight.receipt);
    assert.equal(fight.dragonContest.morale,i+1);
    if(i===2)a.visit('4',2);
  }
  assert.equal(a.view().version,7);assert.deepEqual(a.view().rivals,[]);
  assert.throws(()=>a.send('challenge',randomUUID()),bad('LIMIT'));
  assert.equal(friend.view().teams[initial.team].morale,6);assert.equal(friend.view().morale,0);
  x.set('2026-12-10T18:00:00');
  assert.deepEqual(targetIds(a.view()),['head','tail']);
  assert.deepEqual(targetIds(friend.view()),['head','tail']);
  assert.equal(friend.view().tickets,0);assert.equal(friend.view().version,1);
  const frozen=friend.view().teams;
  x.db.prepare('DELETE FROM users WHERE account=?').run(a.account);
  assert.deepEqual(friend.view().teams,frozen);
  assert.equal(friend.view().winner,initial.team);
});

test('傍晚按队伍判资格，头尾首胜独立发券，换入口、跨日、重登和重新打开存档只回看原单',t=>{
  const x=setup(t),{store,db,actors}=x,a=x.member('青竹'),b=x.member('南瓜','4'),c=x.member('小圆');
  a.veteran();a.join();b.join();
  const first=form(a.view(),'challenge',a.view().rivals[0].id),won=a.act(first);
  x.set('2026-12-10T18:00:00');
  const v=a.view(),w=b.view();
  assert.equal(v.winner,v.team);assert.notEqual(w.team,w.winner);
  assert.deepEqual(targetIds(w),['tail']);assert.deepEqual(targetIds(v),['head','tail']);
  assert.throws(()=>b.send('dragon','head'),bad('TARGET'));
  assert.throws(()=>b.act(form(v,'dragon','head')),bad('STALE'));
  assert.throws(()=>c.send('dragon','tail'),bad('JOIN'));
  const claim=form(v,'dragon','head'),r=a.act(claim);
  checkFilm(r.receipt);assert.equal(r.receipt.tickets,1);
  assert.equal(r.receipt.battle.enemy.stamina,KUNTA_RULES.base.stamina);
  assert.equal(r.dragonContest.earned,1);assert.equal(r.dragonContest.tickets,1);
  assert.deepEqual(targetIds(a.view()),['tail']);
  assert.throws(()=>a.send('dragon','head'),bad('TARGET'));
  assert.throws(()=>a.act({...claim,target:'tail'}),bad('CONFLICT'));
  assert.throws(()=>a.act({...claim,requestId:randomUUID(),target:'tail'}),bad('STALE'));
  assert.equal(a.act(claim).replayed,true);
  a.visit('4',2);
  const other=a.act(claim);assert.equal(other.replayed,true);assert.deepEqual(other.receipt,r.receipt);
  assert.equal(other.dragonContest.scene,'4');assert.equal(other.dragonContest.server,2);
  x.set('2026-12-10T23:59:59.999');
  const tail=form(a.view(),'dragon','tail'),r2=a.act(tail);
  checkFilm(r2.receipt);assert.equal(r2.receipt.battle.enemy.stamina,KUNTA_RULES.practice.enemyHp);
  assert.equal(r2.receipt.tickets,1);assert.equal(r2.dragonContest.tickets,2);assert.equal(r2.dragonContest.earned,2);
  assert.equal(r2.dragonContest.morale,1);assert.deepEqual(r2.dragonContest.targets,[]);
  assert.deepEqual(r2.dragonContest.teams,v.teams);
  assert.equal(b.view().tickets,0);assert.equal(b.view().earned,0);
  const late=form(b.view(),'dragon','tail');
  x.tick();
  assert.throws(()=>b.act(late),bad('STALE'));
  const midnight=a.view();
  assert.equal(midnight.day,'2026-12-11');assert.equal(midnight.phase,'closed');
  assert.equal(midnight.version,0);assert.equal(midnight.team,null);assert.equal(midnight.morale,0);
  assert.equal(midnight.tickets,2);assert.equal(midnight.earned,0);assert.deepEqual(midnight.history,[v.day]);
  assert.deepEqual(midnight.teams,{green:{members:0,morale:0},fire:{members:0,morale:0}});
  const history=a.view(v.day);assert.equal(history.phase,'past');
  assert.deepEqual(history.teams,v.teams);assert.equal(history.winner,v.team);
  assert.deepEqual(history.battles,[won.receipt,r.receipt,r2.receipt]);
  assert.deepEqual(history.rivals,[]);assert.deepEqual(history.targets,[]);
  assert.throws(()=>c.view(v.day),bad('HISTORY'));
  assert.throws(()=>a.view('2026-12-12'),bad('HISTORY'));
  assert.throws(()=>a.act(form(history,'dragon','tail')),bad('STALE'));
  store.deleteSession('box_session='+a.context.token);
  Object.assign(a.context,store.createSession(a.account));a.visit('1');
  x.set('2026-12-11T06:00:00');
  assert.equal(a.join().version,1);assert.equal(a.view().tickets,2);
  for(const [body,result] of [[first,won],[claim,r],[tail,r2]]){
    const replay=a.act(body);
    assert.equal(replay.replayed,true);assert.deepEqual(replay.receipt,result.receipt);
    assert.equal(replay.dragonContest.day,midnight.day);assert.equal(replay.dragonContest.morale,0);
    assert.equal(replay.dragonContest.version,1);
  }
  b.join();assert.equal(a.view().rivals.length,1);assert.notEqual(a.view().rivals[0].id,first.target);
  assert.throws(()=>a.send('challenge',first.target),bad('TARGET'));
  const opened=createStore({filename:x.filename,now:x.now,
    getLiveActor:(account,ctx)=>actors.get(account)?.sessionId===ctx.sessionId?actors.get(account):null});
  try{
    const previous=opened.getDragonContest(a.account,a.context,v.day).dragonContest;
    assert.deepEqual(previous.battles,history.battles);
    const replay=opened.dragonContestAction(a.account,tail,a.context);
    assert.equal(replay.replayed,true);assert.equal(replay.dragonContest.tickets,2);
    assert.equal(db.prepare('SELECT count(*) n FROM dragon_ticket_ledger').get().n,2);
  }finally{opened.close();}
});

test('报名、士气或发券途中断写，整场回滚，原单可安全重试；更新期仅重读已结算记录',t=>{
  let pause=false;
  const x=setup(t,{isDeploymentDraining:()=>pause}),a=x.member('白桃'),b=x.member('秋梨');
  const {db}=x;a.veteran();
  const interrupt=table=>db.exec("CREATE TRIGGER stop_dragon AFTER INSERT ON "+table+" BEGIN SELECT RAISE(ABORT,'interrupted'); END");
  const resume=()=>db.exec('DROP TRIGGER stop_dragon');
  const start=form(a.view());
  interrupt('dragon_contest_actions');assert.throws(()=>a.act(start),/interrupted/);resume();
  assert.equal(a.view().version,0);assert.equal(a.view().team,null);
  a.act(start);b.join();
  const hit=form(a.view(),'challenge',a.view().rivals[0].id);
  interrupt('dragon_contest_actions');assert.throws(()=>a.act(hit),/interrupted/);resume();
  assert.equal(a.view().version,1);assert.equal(a.view().morale,0);assert.equal(a.view().rivals.length,1);
  assert.equal(a.act(hit).dragonContest.morale,1);
  x.set('2026-12-10T18:00:00');
  const ticket=form(a.view(),'dragon','tail');
  pause=true;
  assert.throws(()=>a.act(ticket),bad('PAUSE'));
  assert.equal(a.act(hit).replayed,true);pause=false;
  interrupt('dragon_ticket_ledger');assert.throws(()=>a.act(ticket),/interrupted/);resume();
  assert.equal(a.view().tickets,0);assert.equal(a.view().version,2);
  assert.equal(a.view().battles.length,1);assert.deepEqual(targetIds(a.view()),['head','tail']);
  const earned=a.act(ticket);
  assert.equal(earned.dragonContest.tickets,1);
  assert.equal(a.act(ticket).dragonContest.tickets,1);
  const ledger=db.prepare('SELECT * FROM dragon_ticket_ledger WHERE account=?').get(a.account);
  assert.equal(ledger.source,'contest');assert.equal(ledger.ref,ticket.day+':tail');
  assert.equal(ledger.contest_request,ticket.requestId);assert.equal(ledger.amount,1);
  assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[]);
});

test('舞龙 API 只读当前账号，日期仅作一次回看参数，拒绝跨站请求、代报名、伪造战果和额外字段',async t=>{
  const x=setup(t),a=x.member('阿蓝'),b=x.member('白荷','4'),api=await activityApi(t,x);
  const read='dragon-contest',write=read+'/action';
  assert.equal((await api(null,read)).status,401);
  assert.equal((await api(a,write)).status,405);
  assert.equal((await api(a,read,{action:'join'})).status,405);
  const get=await api(a,read);assert.equal(get.status,200);assert.equal(get.dragonContest.account,a.account);
  assert.equal(get.profile,undefined);
  const command=form(get.dragonContest);
  for(const query of ['?owner='+b.account,'?day=','?day=2026-02-29','?day=2026-12-10&day=2026-12-10','?day=2026-12-10&page=1']){
    assert.equal((await api(a,read+query)).status,400);
  }
  assert.equal((await api(a,read+'?day=2026-12-10')).status,200);
  assert.equal((await api(a,write+'?day=2026-12-10',command)).status,400);
  assert.equal((await api(a,write,command,'https://other.invalid')).status,403);
  assert.equal((await api(b,write,command)).code,'DRAGON_CONTEST_STALE');
  for(const edit of [{version:-1},{scene:1},{team:'fire'},{player:a.account},{target:randomUUID()},
      {target:undefined},{requestId:'run'},{ticket:''},{server:'1'},{action:'head'},{morale:10},{tickets:1},{battle:{outcome:'won'}}]){
    const error=await api(a,write,{...command,...edit});
    assert.equal(error.status,400);assert.equal(error.code,'DRAGON_CONTEST_FIELDS');
  }
  assert.equal(a.view().version,0);
  const [first,second]=await Promise.all([api(a,write,command),api(a,write,command)]);
  assert.equal(first.status,200);assert.equal(second.status,200);
  assert.notEqual(first.replayed,second.replayed);assert.deepEqual(first.receipt,second.receipt);
  assert.equal(a.view().version,1);assert.equal(b.view().version,0);
  const another=await api(b,write,form(b.view()));
  assert.equal(another.status,200);assert.notEqual(first.receipt.team,another.receipt.team);
  const rival=a.view().rivals[0],challenge=form(a.view(),'challenge',rival.id);
  const [f,g]=await Promise.all([api(a,write,challenge),api(a,write,{...challenge,requestId:randomUUID()})]);
  assert.deepEqual([f.status,g.status].sort(),[200,409]);assert.equal(a.view().battles.length,1);
  checkFilm(a.view().battles[0]);
  x.set('2026-12-11T06:00:00');
  const old=await api(a,read+'?day=2026-12-10');
  assert.equal(old.status,200);assert.equal(old.dragonContest.phase,'past');
  assert.equal(old.dragonContest.battles.length,1);assert.equal(old.dragonContest.version,2);
  assert.equal((await api(a,read)).dragonContest.team,null);
  const text=JSON.stringify(old);
  assert.ok(!text.includes('"'+b.account+'"'));assert.doesNotMatch(text,/白荷|password|sessionId|secretOrders|totalXp|instanceId/);
});

test('平手双方只可抢尾，夜间失败可重试到六局，战斗占用时不能另开，败局无券',t=>{
  const x=setup(t),a=x.member('晨光'),b=x.member('风筝');
  a.join();b.join();x.set('2026-12-10T18:00:00');
  let busy=true;
  // 构造 1 点体力的失败边界，仍由真实昆塔逐击判负，不替换战斗、战报或结算函数。
  const module=createDragonContest({db:x.db,now:x.now,requireProfile:a.profile,
    getLiveActor:id=>x.actors.get(id),isBusy:()=>busy,
    project:()=>({level:1,stamina:1,strength:1,agility:1}),
    transaction:fn=>{
      x.db.exec('BEGIN IMMEDIATE');
      try{const result=fn();x.db.exec('COMMIT');return result;}
      catch(e){if(x.db.isTransaction)x.db.exec('ROLLBACK');throw e;}
    }});
  const view=()=>module.getDragonContest(a.account,a.context).dragonContest;
  const fight=()=>module.dragonContestAction(a.account,form(view(),'dragon','tail'),a.context);
  assert.equal(view().busy,true);assert.throws(fight,bad('BUSY'));busy=false;
  for(let i=0;i<6;i++){
    assert.deepEqual(targetIds(view()),['tail']);
    const result=fight();checkFilm(result.receipt);
    assert.equal(result.receipt.battle.outcome,'lost');assert.equal(result.receipt.tickets,0);
    assert.equal(result.dragonContest.battles.length,i+1);
  }
  assert.deepEqual(view().targets,[]);assert.throws(fight,bad('LIMIT'));
  assert.equal(a.view().tickets,0);assert.equal(a.view().earned,0);
  assert.deepEqual(a.view().targets,[]);assert.deepEqual(targetIds(b.view()),['tail']);
  assert.equal(x.db.prepare('SELECT COUNT(*) n FROM dragon_ticket_ledger').get().n,0);
});

test('本地全年重温跨年重报，个人最近三十个参赛日倒序，与券累计分开',t=>{
  const x=setup(t),a=x.member('月影');a.veteran();
  const days=[];
  for(let i=0;i<32;i++){
    if(i%5===0){
      Object.assign(a.context,x.store.createSession(a.account));a.visit('1');
    }
    days.unshift(a.join().day);
    if(i===0||i===31){
      x.tick(7*3600000);
      assert.equal(a.view().phase,'night');
      const result=a.send('dragon','tail');
      checkFilm(result.receipt);assert.equal(result.receipt.tickets,1);
      x.tick(17*3600000);
    }else x.tick(86400000);
  }
  const v=a.view();
  assert.equal(v.current,'2027-01-11');assert.equal(v.version,0);assert.equal(v.team,null);
  assert.deepEqual(v.history,days.slice(0,30));
  assert.equal(v.earned,0);assert.equal(v.tickets,2);assert.equal(a.view(days[0]).earned,1);
  assert.equal(a.view(days[1]).earned,0);assert.throws(()=>a.view(days[30]),bad('HISTORY'));
  assert.equal(x.db.prepare('SELECT count(*) n FROM dragon_contest_entries WHERE account=?').get(a.account).n,32);
});
