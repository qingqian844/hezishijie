import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {randomUUID} from 'node:crypto';
import {defaultProfile} from '../server/store.mjs';
import {createKuntaStore} from '../server/kunta-store.mjs';
import {friendChallengeCount} from '../server/kunta-medals.mjs';
import {KUNTA_ITEM_BY_ID} from '../server/kunta-catalog.mjs';
import {tonics} from '../server/kunta-supplies.mjs';

const actor='7259011',ctx={sessionId:'dojo-unit'},medal=n=>'challenge-friend-'+n;
const first=[1,2,3,4].map(medal),second=[5,6,7,8].map(medal);
const itemId='relic:61020037',tonicId='60040011';
const reward={itemId,name:'狼头喇叭',amount:10,orders:150,tonicId,tonic:'枸杞',quantity:5};

function oldSchool(t,medals=second){
  const db=new DatabaseSync(':memory:');t.after(()=>db.close());
  db.exec('PRAGMA foreign_keys=ON; CREATE TABLE users(account TEXT PRIMARY KEY,profile TEXT)');
  const now=()=>Date.UTC(2026,11,10),one=(q,...args)=>db.prepare(q).get(...args),run=(q,...args)=>db.prepare(q).run(...args);
  const get=()=>JSON.parse(one('SELECT profile FROM users').profile);
  const save=p=>run('UPDATE users SET profile=? WHERE account=?',JSON.stringify(p),p.account);
  const p=defaultProfile(actor,'枸杞苗');p.inventory.medals=medals;
  run('INSERT INTO users VALUES(?,?)',actor,JSON.stringify(p));
  let module,interrupted=false;
  function open(){
    module=createKuntaStore({db,one,run,now,requireProfile:get,getLiveActor:()=>({scene:p.scene,server:p.server}),
      persist:q=>{save(q);if(interrupted)throw Error('中途写入失败');},transaction:fn=>{
        db.exec('BEGIN IMMEDIATE');
        try{const r=fn();db.exec('COMMIT');return r;}catch(error){db.exec('ROLLBACK');throw error;}
      }});
  }
  open();
  const state={schemaVersion:1,rulesVersion:1,revision:1,totalXp:0,secretOrders:3,qualifiedWins:0,chapterCount:0,
    loadout:{weapon:null,talisman:null,mask:null,auxiliary:Array(12).fill(null)}};
  run('INSERT INTO kunta_state VALUES(?,?,?)',actor,JSON.stringify(state),now());
  // #720 recorded the friend flag in each fight, even after its page reached four.
  let n=0;
  function credit(extra={}){
    const target=String(7258010+(++n));
    const detail={id:randomUUID(),mode:'challenge',friendChallenge:true,target,opponent:target,
      prize:'awarded',outcome:n%2?'won':'lost',...extra};
    const at=now()-(10-Math.floor((n-1)/4))*86400000+n;
    run("INSERT INTO kunta_events VALUES(?,'sparring',?,1,?,?)",actor,
      Math.floor((at+28800000)/86400000)+':challenge:'+target,JSON.stringify(detail),at);
    return detail;
  }
  const view=()=>module.getAchievements(actor,ctx).achievements;
  const send=cmd=>module.achievementAction(actor,cmd,ctx);
  function command(group=view().challengeMore[0]){
    return {action:'collect',id:group.id,ticket:group.ticket,confirmed:true,requestId:randomUUID(),scene:p.scene,server:p.server};
  }
  const snapshot=()=>JSON.stringify(['users','kunta_state','kunta_items','kunta_events','kunta_achievements']
    .map(table=>db.prepare('SELECT * FROM '+table+' ORDER BY rowid').all()));
  return {open,view,send,get,save,command,credit,snapshot,one,run,interrupt:flag=>interrupted=flag,
    count:()=>friendChallengeCount(db,actor)};
}

test('挑战好友第二组 · 720 标记局跨四局上限继续累计，旧章不能代替战绩，不要求领取首组',t=>{
  const x=oldSchool(t),combo=()=>x.view().challengeMore[0];
  assert.deepEqual(combo().reward,reward);
  const a=x.credit();
  for(const extra of [{id:a.id},{friendChallenge:undefined},{friendChallenge:1},{prize:'demo'},{mode:'graduate'},
    {mode:'recruit'},{outcome:'expired'},{opponent:actor}])x.credit(extra);
  assert.equal(x.count(),1);
  for(let i=2;i<=7;i++)x.credit();
  assert.deepEqual(combo().needs.map(m=>m.eligible),[true,true,true,false]);
  assert.equal(combo().ready,false);
  assert.throws(()=>x.send({...x.command(),ticket:'b'.repeat(32)}),{code:'ACHIEVEMENT_MEDALS'});
  x.credit();x.credit();x.open();
  assert.equal(x.count(),8);assert.equal(combo().ready,true);
  assert.equal(x.view().challenge.ready,false);
  assert.ok(x.view().challenge.needs.every(m=>m.count===4&&!m.owned));
  const cmd=x.command(),result=x.send(cmd);
  assert.deepEqual(result.receipt.reward,reward);
  assert.deepEqual([result.receipt.before,result.receipt.after],[3,153]);
  assert.deepEqual(x.get().inventory.medals,second);
  assert.deepEqual(x.get().inventory.items.slice(-5),Array(5).fill([reward.tonic,tonicId,3]));
  assert.equal(x.one('SELECT count(DISTINCT instance_id) n FROM kunta_items WHERE item_id=?',itemId).n,10);
  const relic=KUNTA_ITEM_BY_ID.get(itemId);
  assert.deepEqual([relic.type,relic.levelReq,relic.name],['auxiliary',8,reward.name]);
  assert.deepEqual(tonics.find(t=>t.itemId===tonicId),{itemId:tonicId,name:reward.tonic,energy:40});
  x.open();
  const before=x.snapshot();assert.deepEqual(combo().receipt,result.receipt);
  assert.equal(x.send(cmd).replayed,true);assert.deepEqual(x.send(cmd).receipt,result.receipt);
  assert.equal(x.snapshot(),before);
});

test('挑战好友第二组 · 两组同可领不互串，先兑第二组后须重读第一组，满包与保存失败不半发',t=>{
  const x=oldSchool(t,[...first,...second]);
  for(let n=0;n<8;n++)x.credit();
  const old=x.command(x.view().challenge),fresh=x.command(),p=x.get();
  assert.notEqual(old.ticket,fresh.ticket);
  function rejected(body,code){
    const before=x.snapshot();assert.throws(()=>x.send(body),{code});
    assert.equal(x.snapshot(),before);
  }
  rejected({...fresh,ticket:old.ticket},'ACHIEVEMENT_STALE');
  rejected({...old,ticket:fresh.ticket},'ACHIEVEMENT_STALE');
  for(const id of ['friends3','friends4','armor'])rejected({...fresh,id},'ACHIEVEMENT_FORM');
  x.save({...p,inventory:{...p.inventory,items:Array(9996).fill(['旧道具','12102',3])}});
  rejected(fresh,'ACHIEVEMENT_BAG');x.save(p);
  const orders=n=>x.run("UPDATE kunta_state SET data=json_set(data,'$.secretOrders',?)",n);
  orders(Number.MAX_SAFE_INTEGER);rejected(x.command(),'ACHIEVEMENT_ORDERS');orders(3);
  x.interrupt(true);
  const before=x.snapshot();assert.throws(()=>x.send(fresh),/中途写入失败/);assert.equal(x.snapshot(),before);
  x.interrupt(false);
  const reward2=x.send(fresh).receipt;
  rejected(old,'ACHIEVEMENT_STALE');
  rejected({...old,requestId:fresh.requestId},'ACHIEVEMENT_REUSED');
  const thisFirst=x.command(x.view().challenge),reward1=x.send(thisFirst).receipt;
  assert.equal(reward1.reward.itemId,'relic:61020038');assert.equal(reward1.reward.tonicId,'60040006');
  assert.deepEqual([reward2.before,reward2.after,reward1.before,reward1.after],[3,153,153,303]);
  assert.equal(x.one('SELECT count(*) n FROM kunta_items').n,20);
  x.open();
  assert.deepEqual(x.view().challenge.receipt,reward1);
  assert.deepEqual(x.view().challengeMore[0].receipt,reward2);
  assert.equal(x.send(fresh).achievements.orders,303);
  assert.deepEqual(x.send(thisFirst).receipt,reward1);
  rejected({...fresh,requestId:randomUUID()},'ACHIEVEMENT_TAKEN');
  assert.equal(x.one('SELECT count(*) n FROM kunta_achievements').n,2);
});
