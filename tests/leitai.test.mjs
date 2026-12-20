import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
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
