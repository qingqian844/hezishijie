import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createStore} from '../server/store.mjs';
import {fleaItemDescriptor} from '../server/flea-catalog.mjs';
import counter from './helpers/scene-counter.cjs';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';
import {KUNTA_RULES} from '../server/kunta-catalog.mjs';

function setup(t,options){
  const x=sceneActivity(t,options),{store,db}=x;
  function member(name,level=1){
    const p=x.player(name,'midao'),id=p.account;
    function upgrade(n){
      const xp=(n-1)*KUNTA_RULES.xpBase+(n-1)*(n-2)/2*KUNTA_RULES.xpPerLevel;
      db.prepare("UPDATE kunta_state SET data=json_set(data,'$.totalXp',?) WHERE account=?").run(xp,id);
    }
    if(level){
      store.yinweiMissionAction(id,{action:'guard',missionId:1});
      store.kuntaAction(id,{action:'enroll',requestId:randomUUID(),expectedRevision:0},p.context);
      upgrade(level);
    }
    // 满级档装备强化木剑。对 1 级初装每击至少 7 点，9 击内结束，
    // 即便每次都先吃 18 点暴击，180 体力也不会归零。
    function veteran(){
      upgrade(31);
      db.prepare("INSERT INTO kunta_item_ranks SELECT account,instance_id,3 FROM kunta_items WHERE account=? AND item_id='local:wood'").run(id);
    }
    p.visit('leitai');
    const view=()=>store.getRing(id,p.context).ring;
    const form=(action='fight',key='all')=>({action,key,requestId:randomUUID(),ticket:view().ticket});
    const act=body=>store.ringAction(id,body,p.context);
    const history=()=>store.getPostalLetters(id,{folder:'inbox'});
    const at=(n=2)=>view().rings[n];
    return {...p,form,act,view,history,at,upgrade,veteran};
  }
  const a=member('青梅'),b=member('冬瓜'),c=member('旁观',0);
  const friends=(p,q)=>store.respondFriend(q.account,store.requestFriend(p.account,q.account).request.id,'accept');
  friends(a,b);
  const times=()=>db.prepare("SELECT count(*) n FROM kunta_events WHERE source_kind='leitai'").get().n;
  return {...x,a,b,c,member,friends,times};
}
const bad=code=>e=>e.code==='RING_'+code;
const privateData=/instanceId|secretOrders|totalXp|equippedSlot|passwordHash|sessionId/;
function check(f){
  let m=f.me.stamina,r=f.enemy.stamina;
  assert.ok(f.rounds.length>0);
  for(const s of f.rounds){
    assert.ok(m>0&&r>0);
    assert.ok(s.attack.damage>0&&s.attack.damage<=r);
    r-=s.attack.damage;
    if(r){assert.ok(s.reply.damage>0&&s.reply.damage<=m);m-=s.reply.damage;}
    else assert.equal(s.reply,null);
    assert.equal(s.enemyHp,r);assert.equal(s.playerHp,m);
  }
  assert.equal(f.outcome,m>0&&r===0?'won':'lost');assert.equal(m*r,0);
  assert.doesNotMatch(JSON.stringify(f),privateData);
}
test('三座擂台按九级划段；未登记能看、助威，不能参战或改等级',t=>{
  const {a,b,c}=setup(t);
  assert.equal(c.view().title,'观众');assert.equal(c.view().me,null);
  assert.deepEqual(c.view().rings.map(r=>r.eligible),[false,false,false]);
  assert.throws(()=>c.act(c.form()),bad('LEVEL'));
  assert.throws(()=>c.act(c.form('support')),bad('VOTE'));
  for(const [n,title,eligible] of [[1,'神秘隐卫',0],[9,'神秘隐卫',0],[10,'战斗隐卫',1],[18,'战斗隐卫',1],[19,'大师隐卫',-1],[31,'精灵隐卫',-1]]){
    a.upgrade(n);
    const r=a.view();
    assert.equal(r.title,title);assert.equal(r.me.level,n);
    assert.deepEqual(r.rings.map(v=>v.eligible),[eligible===0,eligible===1,true]);
    assert.throws(()=>a.act(a.form('fight',eligible===0?'battle':'mystery')),bad('LEVEL'));
  }
  const prior=b.form();b.upgrade(2);
  assert.throws(()=>b.act(prior),bad('STALE'));
  assert.equal(a.view().remaining,8);assert.equal(b.view().remaining,8);
});
test('擂台夺位与守擂只用当时的公开装备；无经济副作用，胜利可证明争当擂台主',t=>{
  const {a,b,c,store,times,db}=setup(t);
  b.veteran();
  const p=b.profile(),k=store.getKunta(b.account).kunta;
  const stale=a.form(),start=b.form();
  const win=b.act(start);check(win.receipt.fight);
  assert.equal(win.receipt.fight.outcome,'won');assert.equal(win.ring.remaining,7);
  assert.equal(b.at().own,true);assert.equal(b.at().streak,1);assert.equal(times(),1);
  assert.equal(b.at().ranked[0].best,1);assert.equal(b.at().ranked[0].mine,true);
  assert.deepEqual(b.profile(),p);assert.deepEqual(store.getKunta(b.account).kunta,k);
  const replay=b.act(start);assert.equal(replay.replayed,true);
  assert.deepEqual(replay.receipt,win.receipt);assert.equal(times(),1);
  assert.throws(()=>b.act({...start,key:'mystery'}),bad('STALE'));
  assert.throws(()=>a.act(stale),bad('STALE'));
  assert.throws(()=>b.act(b.form()),bad('RIVAL'));
  assert.throws(()=>b.act(b.form('support')),bad('RIVAL'));
  assert.doesNotMatch(JSON.stringify(c.at()),privateData);
  assert.equal(c.at().foe.level,31);
  b.upgrade(1);b.visit('coffee');
  assert.equal(a.at().foe.level,31);
  const attack=a.form(),before=a.profile(),fight=a.act(attack).receipt.fight;check(fight);
  assert.equal(fight.outcome,'lost');assert.equal(c.at().streak,2);assert.equal(c.at().ranked[0].defenses,1);
  assert.equal(c.at().ranked[0].best,2);
  assert.deepEqual({...a.at().mine},{arena:'all',attacks:1,defenses:0,best:0,votes:0});
  assert.equal(c.at().mine,null);
  assert.deepEqual(a.profile(),before);
  const vote=c.form('support');assert.equal(c.act(vote).ring.rings[2].supported,true);
  assert.equal(c.at().ranked[0].votes,1);assert.ok(c.act(vote).replayed);
  assert.throws(()=>c.act(c.form('support')),bad('VOTE'));
  assert.equal(c.at().ranked[0].votes,1);
  assert.equal(db.prepare("SELECT count(*) n FROM kunta_events WHERE source_kind='sparring'").get().n,0);
  assert.equal(db.prepare("SELECT count(*) n FROM kunta_events WHERE account=? AND source_kind='leitai' AND json_extract(payload,'$.titleWon')=1").get(b.account).n,1);
});
test('守擂易主、同服隔离、跨日次数和周五 20 时交班，旧票不能敲新擂',t=>{
  const {a,b,c,tick,now,times}=setup(t);
  // Fixture starts on Thursday, 2026-12-10.
  assert.equal(a.act(a.form()).receipt.fight.outcome,'won');
  b.veteran();const f=b.act(b.form()).receipt.fight;
  assert.equal(f.outcome,'won');assert.equal(b.at().streak,1);
  assert.equal(b.at().foe.name,'冬瓜');assert.equal(a.at().ranked.length,2);
  c.visit('leitai',2);assert.equal(c.at().empty,true);assert.deepEqual(c.at().ranked,[]);
  c.visit('leitai',1);const s=c.form('support');c.act(s);
  a.upgrade(1);
  for(let i=0;i<7;i++)assert.equal(a.act(a.form()).receipt.fight.outcome,'lost');
  assert.equal(a.view().remaining,0);assert.throws(()=>a.act(a.form()),bad('LIMIT'));
  assert.equal(times(),2);assert.equal(c.at().streak,8);
  const tomorrow=Date.parse('2026-12-11T00:00:00+08:00');
  tick(tomorrow-now());assert.equal(a.view().remaining,8);
  assert.ok(c.at().supported);
  tick(Date.parse('2026-12-11T19:59:59.999+08:00')-now());const old=a.form();
  assert.equal(a.view().seasonEnd,now()+1);
  tick();assert.throws(()=>a.act(old),bad('STALE'));
  assert.deepEqual(a.at().last,{name:'冬瓜',mine:false,best:8});
  assert.ok(b.at().last.mine);assert.ok(c.at().empty);assert.equal(c.at().supported,false);
  assert.deepEqual(a.at().ranked,[]);assert.equal(a.view().remaining,8);
  assert.ok(a.act(a.form()).ring.rings[2].own);
  assert.equal(times(),2);
});
test('过期会话、转场、伪造对手与换站不计；屏蔽不透露擂主或信箱名单',t=>{
  const {store,actors,a,b,c}=setup(t);
  const f=a.form();a.veteran();
  assert.throws(()=>a.act(f),bad('STALE'));
  a.act(a.form());
  const fresh=b.form();const first=b.act(fresh);check(first.receipt.fight);
  const stale=b.form();
  assert.throws(()=>store.ringAction(b.account,stale,a.context),bad('ROOM'));
  assert.throws(()=>store.getRing(a.account,{}),bad('ROOM'));
  const live=actors.get(b.account);live.owner=b.account;
  assert.throws(()=>b.act(stale),bad('ROOM'));delete live.owner;
  b.visit('leitai',2);assert.throws(()=>b.act(stale),bad('STALE'));
  b.visit('midao');assert.throws(()=>b.act(stale),bad('ROOM'));
  b.visit('leitai');store.blockFriend(a.account,b.account);
  assert.throws(()=>b.act(fresh),bad('STALE'));assert.throws(()=>b.act(stale),bad('STALE'));
  assert.equal(b.at().foe,null);assert.ok(b.at().unavailable);
  assert.equal(b.at().ranked.length,0);assert.deepEqual(b.view().friends,[]);
  assert.throws(()=>b.act(b.form()),bad('RIVAL'));
  assert.doesNotMatch(JSON.stringify(b.view()),/青梅/);
  assert.equal(c.at().foe.name,'青梅');
});
test('擂台邀请使用固定站点信，不代打、不代报名；同日去重、核对好友关系并回滚',t=>{
  const {a,b,c,db,store,tick,friends}=setup(t);
  const cmd=()=>a.form('invite',a.view().friends.find(v=>v.name==='冬瓜').key);
  const first=cmd();const before=b.profile();
  db.exec("CREATE TRIGGER reject_ring BEFORE INSERT ON ring_actions BEGIN SELECT RAISE(ABORT,'hold');END");
  assert.throws(()=>a.act(first),/hold/);
  assert.equal(b.history().total,0);assert.equal(a.view().letters,5);db.exec('DROP TRIGGER reject_ring');
  const letter=a.act(first).delivery.letter;
  assert.match(letter.text,/1 服.*擂台/);assert.match(letter.text,/中央车站进密道/);
  assert.equal(b.history().total,1);assert.deepEqual(b.profile(),before);
  assert.equal(a.act(first).delivery,undefined);
  assert.throws(()=>a.act(cmd()),bad('MAIL'));
  assert.equal(a.view().letters,4);assert.equal(a.view().remaining,8);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM postal_send_receipts').get().n,0);
  tick(86400000);const old=cmd();store.removeFriend(a.account,b.account);
  assert.throws(()=>a.act(old),bad('MAIL'));friends(a,b);assert.throws(()=>a.act(old),bad('MAIL'));
  friends(a,c);assert.equal(c.history().total,0);
  assert.equal(a.act(cmd()).delivery.letter.recipient.account,b.account);
});
test('擂台 API：真实会话、写入确认、回执重试和小纸条通知',async t=>{
  const x=setup(t),{a,b}=x,letters=[],updates=[];
  const api=await activityApi(t,x,{onPostal:v=>letters.push(v),onProfile:p=>updates.push(p)});
  const send=body=>api(a,'leitai/action',body);
  assert.equal((await api(null,'leitai')).status,401);
  assert.equal((await api(a,'leitai?scene=midao')).status,400);
  assert.equal((await api(a,'leitai/action')).status,405);
  const page=await api(a,'leitai');assert.equal(page.status,200);
  const draft=a.form('invite',page.ring.friends[0].key);
  for(const patch of [{key:b.account},{outcome:'won'},{limit:50},{text:'自定义'},{opponent:b.account},{avatar:1},{key:'all'},{ticket:null},{requestId:13},{action:'support'}])
    assert.equal((await send({...draft,...patch})).status,400);
  const r=await send(draft);assert.equal(r.status,200);assert.equal(r.delivery,undefined);
  assert.equal(letters[0].letter.recipient.account,b.account);
  assert.equal((await send(draft)).replayed,true);assert.equal(letters.length,1);
  a.upgrade(10);const f=a.form('fight','battle'),out=await send(f);
  assert.equal(out.status,200);check(out.receipt.fight);assert.equal(out.ring.remaining,7);
  assert.equal((await send(f)).replayed,true);
  assert.deepEqual(updates,[]);assert.equal(out.ring.rings[1].own,true);
});

const week=7*86400000;
const openWall=(store,p)=>store.getMedals(p.account,p.context).wall;
const winners=(store,p)=>openWall(store,p).rows.filter(m=>m.source==='ring'&&m.eligible).map(r=>r.id).sort();
function roll(x){x.tick(x.a.view().seasonEnd-x.now());}
function medal(store,p,id,action='claim'){
  const cmd={action,id,ticket:openWall(store,p).ticket,requestId:randomUUID()};
  const send=()=>store.medalsAction(p.account,cmd,p.context);
  return {cmd,send};
}

test('五项分服周榜统一按结榜时间判定，特级勋章合计三擂，不把木人当被挑战者',t=>{
  const x=setup(t),{store,a,b,c,tick,now}=x;
  b.veteran();
  a.act(a.form('fight','mystery'));tick();b.act(b.form());tick();
  const d=x.member('阿瓜',10);d.act(d.form('fight','battle'));tick();
  const old=medal(store,a,'ring-mystery');
  assert.throws(old.send,e=>e.code==='MEDAL_CLAIM');
  assert.equal(b.view().lastAttacker,null);assert.equal(c.view().lastDefender,null);
  for(let i=0;i<3;i++){a.act(a.form());tick();}
  assert.equal(b.at().streak,4);
  const stale=medal(store,a,'ring-attacks'),end=a.view().seasonEnd;
  tick(end-now()-1);
  assert.deepEqual(winners(store,a),[]);assert.deepEqual(winners(store,b),[]);
  const both=[a.profile(),b.profile()];tick();
  assert.deepEqual(winners(store,a),['ring-attacks','ring-mystery']);
  assert.deepEqual(winners(store,b),['ring-all','ring-defenses']);
  assert.deepEqual(winners(store,d),['ring-battle']);
  assert.deepEqual(winners(store,c),[]);
  assert.throws(stale.send,e=>e.code==='MEDAL_STALE');
  assert.deepEqual(c.view().lastAttacker,{name:'青梅',best:4,mine:false});
  assert.deepEqual(c.view().lastDefender,{name:'冬瓜',best:3,mine:false});
  assert.equal(b.at().last.best,4);assert.equal(d.at(1).last.mine,true);
  assert.deepEqual([a.profile(),b.profile()],both);
  store.blockFriend(a.account,b.account);
  assert.equal(a.view().lastDefender,null);assert.equal(a.at().last,null);
  assert.equal(b.view().lastAttacker,null);assert.equal(c.view().lastAttacker.best,4);
  assert.deepEqual(winners(store,b),['ring-all','ring-defenses']);
  b.visit('leitai',2);assert.equal(b.view().lastAttacker,null);assert.equal(b.at().last,null);
  assert.deepEqual(winners(store,b),['ring-all','ring-defenses']);
  tick(week*4);assert.equal(a.at(0).last,null);assert.equal(c.view().lastAttacker,null);
  assert.deepEqual(winners(store,a),['ring-attacks','ring-mystery']);
});

test('同分按先到，失守仍可做周擂主；不同服不合并，无人守擂不发迎战奖',t=>{
  const x=setup(t),{a,b,c,tick,store}=x;
  b.act(b.form());tick();a.veteran();a.act(a.form());tick();
  assert.ok(a.at().own);assert.equal(a.at().ranked[0].name,'冬瓜');
  a.visit('leitai',2);a.act(a.form());tick();a.visit('leitai',1);
  roll(x);
  assert.equal(a.at().last.name,'冬瓜');assert.equal(b.view().lastAttacker.mine,true);
  assert.equal(c.view().lastDefender.name,'冬瓜');
  assert.deepEqual(winners(store,b),['ring-all','ring-attacks','ring-defenses']);
  c.visit('leitai',2);assert.equal(c.view().lastDefender,null);assert.equal(c.at().last.name,'青梅');
  assert.equal(c.view().lastAttacker.best,1);assert.deepEqual(winners(store,a),['ring-all','ring-attacks']);
});

test('颁奖台事务回滚、旧榜数据重启补齐；延期领取、重试、背包与公开名片去重',t=>{
  const x=setup(t),{a,b,store,db,filename,now,actors}=x;
  const fight=a.form();
  db.exec("CREATE TRIGGER reject_title BEFORE INSERT ON ring_honors BEGIN SELECT RAISE(ABORT,'cancel title'); END");
  assert.throws(()=>a.act(fight),/cancel title/);db.exec('DROP TRIGGER reject_title');
  assert.equal(a.view().remaining,8);assert.ok(a.at().empty);
  assert.equal(db.prepare('SELECT count(*) n FROM ring_scores').get().n,0);
  a.act(fight);roll(x);
  assert.deepEqual(winners(store,a),['ring-all','ring-attacks']);
  db.exec('DROP TABLE ring_honors');
  const restarted=createStore({filename,now,getLiveActor:id=>actors.get(id)});
  try{
    assert.deepEqual(winners(restarted,a),['ring-all','ring-attacks']);
    const wallet=a.profile().coins,award=medal(restarted,a,'ring-all');
    const issued=award.send();assert.ok(award.send().replayed);assert.equal(issued.profile.coins,wallet);
    assert.throws(medal(restarted,a,'ring-all').send,e=>e.code==='MEDAL_CLAIM');
    assert.throws(medal(restarted,b,'ring-all').send,e=>e.code==='MEDAL_CLAIM');
    assert.deepEqual(medal(restarted,a,'ring-all','wear').send().profile.inventory.medals,['ring-all']);
    assert.deepEqual(restarted.getPublicPlayer(b.account,a.account).user.progress.medals,
      [{id:'ring-all',name:'群侠擂主勋章',worn:true}]);
    assert.equal(medal(restarted,a,'ring-all','remove').send().profile.medal,'');
    assert.equal(a.profile().coins,wallet);
  }finally{restarted.close();}
});

test('勋章册新分册保持领取与佩戴页面，切走后旧按钮无效，擂台战报可以返回',async t=>{
  const x=setup(t),{a,store}=x;
  a.act(a.form());roll(x);
  const page=counter('medals','leitai','',{},a.profile());
  await page.reply(store.getMedals(a.account,a.context));assert.ok(page.btn('擂台勋章'));
  page.btn('擂台勋章').click();assert.equal(page.byId('list').children.length,5);
  const take=page.btn('领取群侠擂主勋章');assert.ok(take);assert.ok(!page.btn('领取战斗擂主勋章'));
  page.btn('公民勋章册').click();take.click();assert.equal(page.requests.length,1);
  page.btn('擂台勋章').click();
  for(const action of ['领取','佩戴','摘下']){
    page.btn(action+'群侠擂主勋章').click();
    await page.reply(store.medalsAction(a.account,page.requests.at(-1).body,a.context));
    assert.match(page.byId('title').textContent,/擂台勋章/);
  }
  page.btn('回擂台战报').click();assert.equal(page.messages.at(-1).destination,'arena');
  for(const [scene,label] of [['1','去中央车站'],['midao','找擂台入口']]){
    a.visit(scene);
    const ui=counter('medals',scene,'#ring',{},a.profile());
    await ui.reply(store.getMedals(a.account,a.context));assert.ok(ui.btn('佩戴群侠擂主勋章'));
    ui.btn(label).click();assert.equal(ui.messages[0].destination,'arena');
    assert.equal(ui.requests.length,1);
  }
});

const single=(p,i=2,action='fight')=>{
  const {id:key,ticket}=p.at(i);
  return {action,key,ticket,requestId:randomUUID()};
};

test('分擂票只看本人和所选对手，其他擂台换主仍能挑战、助威和寄信',t=>{
  const {a,b,c}=setup(t);
  const message={...a.form('invite',a.view().friends[0].key),ticket:a.view().inviteTicket};
  const all=single(b),vote=single(c,2,'support'),old=single(b,0);
  a.act(single(a,0));
  assert.throws(()=>b.act(old),bad('STALE'));
  assert.throws(()=>b.act({...all,key:'mystery'}),bad('STALE'));
  assert.equal(b.view().remaining,8);
  assert.equal(b.act(all).receipt.fight.outcome,'won');
  assert.equal(b.view().remaining,7);
  assert.throws(()=>c.act(vote),bad('STALE'));
  const liveVote=single(c,0,'support');
  a.act(single(a)); // 群侠台再换一次状态，神秘擂的投票确认仍有效。
  assert.equal(c.act(liveVote).ring.rings[0].supported,true);
  assert.throws(()=>a.act(message),bad('STALE')); // 本人已有其他操作
  const mail={...a.form('invite',a.view().friends[0].key),ticket:a.view().inviteTicket};
  b.act(single(b,0));
  assert.equal(a.act(mail).receipt.name,'冬瓜');
});

test('三擂助威资格只认上周同服同擂榜首；跨服多票只加一场，等本日常规打完才用',t=>{
  const x=setup(t),{a,b,db,tick,now,actors,filename}=x;
  for(const server of [1,2]){
    for(const p of [a,b])p.visit('leitai',server);
    for(const n of [0,2]){
      b.act(single(b,n));
      a.act(single(a,n,'support'));
    }
  }
  assert.equal(a.view().bonus,'');
  roll(x);assert.equal(a.view().bonus,'ready');assert.equal(a.view().remaining,8);
  b.veteran();b.act(single(b));
  const wallet=a.profile().coins;
  for(let i=1;i<=8;i++){
    const r=a.act(single(a));
    assert.equal(r.receipt.fight.outcome,'lost');assert.equal(r.receipt.fight.extra,false);
    assert.equal(r.ring.remaining,8-i);assert.equal(r.ring.bonus,'ready');
  }
  assert.equal(db.prepare('SELECT count(*) n FROM ring_bonus').get().n,0);
  assert.throws(()=>a.act(a.form()),bad('STALE')); // 不让旧版在无提示时花掉加场
  const cmd=single(a);
  db.exec("CREATE TRIGGER reject_extra BEFORE UPDATE ON ring_actions BEGIN SELECT RAISE(ABORT,'undo bonus'); END");
  assert.throws(()=>a.act(cmd),/undo bonus/);db.exec('DROP TRIGGER reject_extra');
  assert.equal(a.at().mine.attacks,8);assert.equal(a.view().bonus,'ready');
  const r=a.act(cmd);
  assert.equal(r.receipt.fight.extra,true);assert.equal(r.ring.remaining,0);assert.equal(r.ring.bonus,'used');
  assert.equal(a.act(cmd).replayed,true);assert.equal(a.at().mine.attacks,9);
  assert.equal(a.profile().coins,wallet);assert.throws(()=>a.act(single(a)),bad('LIMIT'));
  a.visit('leitai',1);assert.equal(a.view().bonus,'used');
  assert.throws(()=>a.act(single(a)),bad('LIMIT'));
  const reboot=createStore({filename,now,getLiveActor:id=>actors.get(id)});
  try{
    assert.equal(reboot.getRing(a.account,a.context).ring.bonus,'used');
  }finally{reboot.close();}
  tick(86400000);assert.equal(a.view().bonus,'used');assert.equal(a.view().remaining,8);
  roll(x);assert.equal(a.view().bonus,'');
});

test('助威不跟随换主，挑战类奖项不触发加场；屏蔽、到期、跨周票与观众身份',t=>{
  const x=setup(t),{a,b,c,store,member}=x;
  const d=member('雾凇');
  a.act(single(a));c.act(single(c,2,'support'));
  b.veteran();b.act(single(b));
  d.act(single(d,2,'support'));a.act(single(a));a.act(single(a));
  const stale=single(d);
  roll(x);
  assert.equal(c.view().lastAttacker.name,'青梅');
  assert.equal(c.view().bonus,'');assert.throws(()=>c.act(single(c)),bad('LEVEL'));
  assert.equal(d.view().bonus,'ready');assert.throws(()=>d.act(stale),bad('STALE'));
  store.blockFriend(b.account,d.account);
  assert.equal(d.at().last,null);assert.equal(d.view().bonus,'ready');
  assert.doesNotMatch(JSON.stringify(d.view()),/冬瓜|athlete/);
  const expires=single(d);roll(x);
  assert.equal(d.view().bonus,'');assert.throws(()=>d.act(expires),bad('STALE'));
});

const dailyBelt=({view})=>{
  const award=view().daily.award;
  return {action:'belt',key:award.id,ticket:award.ticket,requestId:randomUUID()};
};

test('擂台日榜 · 夺擂、离线守擂同榜，跨日不带周榜连胜，重试与投票不记胜',t=>{
  const {a,b,c,store,tick,actors}=setup(t);
  b.veteran();const cmd=b.form();b.act(cmd);b.act(cmd);
  b.visit('midao');actors.delete(b.account);
  const challenge=a.form(),fail=a.act(challenge);assert.equal(fail.receipt.fight.outcome,'lost');
  a.act(challenge);c.act(c.form('support'));
  assert.deepEqual(c.view().daily.current.rows,[{name:'冬瓜',wins:2,mine:false}]);
  assert.equal(c.view().daily.award,null);assert.equal(a.view().daily.current.wins,0);
  tick(13*3600000-1);b.visit('leitai');assert.equal(b.view().daily.current.wins,2);
  tick(1);assert.equal(b.view().daily.current.wins,0);assert.equal(b.view().daily.previous.wins,2);
  a.act(a.form());assert.equal(b.at().streak,3);assert.equal(b.view().daily.current.wins,1);
  assert.equal(b.view().daily.award.id,'10257');
  assert.doesNotMatch(JSON.stringify(c.view().daily),privateData);
  store.blockFriend(b.account,a.account);assert.equal(a.view().daily.current.rows[0],null);
  assert.equal(a.view().daily.previous.rows[0],null);assert.doesNotMatch(JSON.stringify(a.view()),/冬瓜/);
});

test('擂台日榜 · 本服三擂合计，同分先达；屏蔽不递补，日榜不占用周榜资格',t=>{
  const {a,b,c,member,store,db,tick}=setup(t),d=member('杨梅'),e=member('核桃');
  const today=a.view().daily.current.day;
  const add=db.prepare('INSERT INTO ring_daily_scores VALUES(?,?,?,?,?)');
  for(const [p,wins,order] of [[a,8,5],[b,5,2],[d,5,1],[e,2,9]])add.run(1,today,p.account,wins,today+order);
  add.run(2,today,d.account,4,today+100);
  tick(13*3600000);
  assert.deepEqual(e.view().daily.previous.rows.map(row=>row.name),['青梅','杨梅','冬瓜']);
  assert.equal(e.view().daily.previous.wins,2);assert.equal(e.view().daily.award,null);
  assert.equal(d.view().daily.award.id,'10256');assert.equal(b.view().daily.award.id,'10255');
  store.blockFriend(d.account,a.account);
  assert.equal(d.view().daily.previous.rows[0],null);assert.equal(d.view().daily.award.position,2);
  const cmd=dailyBelt(d);d.visit('leitai',2);
  assert.equal(d.view().daily.award.id,'10257');assert.throws(()=>d.act(cmd),bad('STALE'));
  const other=dailyBelt(d);
  d.visit('leitai');assert.throws(()=>d.act({...cmd,key:'10257'}),bad('PRIZE'));
  assert.throws(()=>c.act(cmd),bad('STALE'));
  assert.throws(()=>d.act({...cmd,ticket:d.view().ticket}),bad('STALE'));
  d.act(cmd);d.visit('leitai',2);
  assert.equal(d.view().daily.award.status,'claimed');assert.throws(()=>d.act(other),bad('STALE'));
  assert.deepEqual(d.profile().inventory.caps.filter(h=>/^1025[567]$/.test(h[0])).map(h=>h[0]),['10256']);
  const belt=dailyBelt(b);b.act(belt);assert.equal(b.profile().inventory.caps.at(-1)[0],'10255');
  const missed=dailyBelt(a);tick(86400000);assert.throws(()=>a.act(missed),bad('STALE'));
  assert.throws(()=>b.act(belt),bad('STALE'));
  assert.deepEqual(winners(store,a),[]);
});

test('擂台领奖 API · 仅昨天前三，首次通知、双击与换服不复制；永久帽可佩戴，不可寄售',async t=>{
  const x=setup(t),{a,store,tick}=x,events=[];
  const api=await activityApi(t,x,{onProfile:p=>events.push(p)});
  a.veteran();a.act(a.form());tick(86400000);
  const take=dailyBelt(a),post=body=>api(a,'leitai/action',body),before=a.profile();
  for(const patch of [{age:3},{position:1},{day:1234},{key:'all'},{key:'10260'},{key:10257},{price:0}]){
    assert.equal((await post({...take,...patch})).status,400);
  }
  a.visit('midao');assert.equal((await post(take)).status,409);a.visit('leitai');
  const one=await post(take);assert.equal(one.status,200);
  assert.equal(one.receipt.changed,true);assert.equal(one.receipt.hat.name,'擂台金腰带帽');
  const after=one.profile;assert.deepEqual(after.inventory.caps.at(-1),['10257','擂台金腰带帽',0,'Infinity','ring-prize-v1']);
  assert.equal(fleaItemDescriptor('caps',after.inventory.caps.at(-1)),null);
  assert.equal(after.coins,before.coins);assert.deepEqual(after.outfit,before.outfit);
  assert.equal(one.ring.remaining,8);assert.equal(one.ring.daily.award.status,'claimed');
  const again=await post(take);assert.equal(again.replayed,true);assert.equal(again.profile.revision,after.revision);
  assert.equal(events.length,1);assert.equal((await post({...take,requestId:randomUUID()})).status,409);
  store.updateProfile(a.account,{outfit:{hat:'10257'}});tick(101*86400000);
  assert.equal(a.profile().outfit.hat,'10257');
});

test('擂台领奖与记分同事务，写失败可以再试；已有同款不重复发',t=>{
  const {b,db,tick}=setup(t);b.veteran();
  const win=b.form();
  db.exec("CREATE TRIGGER stopDaily AFTER INSERT ON ring_daily_scores BEGIN SELECT RAISE(ABORT,'failed-daily'); END");
  assert.throws(()=>b.act(win),/failed-daily/);assert.equal(b.at().empty,true);assert.equal(b.view().remaining,8);
  db.exec('DROP TRIGGER stopDaily');b.act(win);tick(86400000);
  const cmd=dailyBelt(b),before=b.profile();
  db.exec("CREATE TRIGGER stopReceipt BEFORE UPDATE ON ring_actions BEGIN SELECT RAISE(ABORT,'failed-receipt'); END");
  assert.throws(()=>b.act(cmd),/failed-receipt/);assert.deepEqual(b.profile(),before);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM ring_belts').get().n,0);
  db.exec('DROP TRIGGER stopReceipt');b.act(cmd);
  const day=b.view().daily.current.day;
  db.prepare('INSERT INTO ring_daily_scores VALUES(?,?,?,?,?)').run(1,day,b.account,6,day+101);
  tick(86400000);assert.equal(b.view().daily.award.status,'owned');assert.equal(b.view().daily.award.ticket,null);
});
