import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {randomUUID} from 'node:crypto';
import {defaultProfile} from '../server/store.mjs';
import {createKuntaStore} from '../server/kunta-store.mjs';
import {friendChallengeCount} from '../server/kunta-medals.mjs';
import {KUNTA_ITEM_BY_ID} from '../server/kunta-catalog.mjs';
import {tonics} from '../server/kunta-supplies.mjs';
import {fleaItemDescriptor} from '../server/flea-catalog.mjs';

const actor='7259011',ctx={sessionId:'dojo-unit'},medal=n=>'challenge-friend-'+n;
const first=[1,2,3,4].map(medal),second=[5,6,7,8].map(medal);
const itemId='relic:61020037',tonicId='60040011';
const reward={itemId,name:'狼头喇叭',amount:10,orders:150,tonicId,tonic:'枸杞',quantity:5};

function oldSchool(t,medals=second,reservedHat){
  const db=new DatabaseSync(':memory:');t.after(()=>db.close());
  db.exec('PRAGMA foreign_keys=ON; CREATE TABLE users(account TEXT PRIMARY KEY,profile TEXT)');
  const now=()=>Date.UTC(2026,11,10),one=(q,...args)=>db.prepare(q).get(...args),run=(q,...args)=>db.prepare(q).run(...args);
  const get=()=>JSON.parse(one('SELECT profile FROM users').profile);
  const save=p=>run('UPDATE users SET profile=? WHERE account=?',JSON.stringify(p),p.account);
  const p=defaultProfile(actor,'枸杞苗');p.inventory.medals=medals;
  run('INSERT INTO users VALUES(?,?)',actor,JSON.stringify(p));
  let module,interrupted=false;
  function open(){
    module=createKuntaStore({db,one,run,now,reservedHat,requireProfile:get,getLiveActor:()=>({scene:p.scene,server:p.server}),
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

const third=[9,10,11,12].map(medal);
test('挑战好友第三组 · 找回原有十二局，旧单、战斗重复和勋章不能代替新进度或互换',t=>{
  const x=oldSchool(t,[...first,...second,...third]),combo=()=>x.view().challengeMore[1];
  const a=x.credit();
  for(let n=1;n<8;n++)x.credit();
  const c1=x.command(x.view().challenge),r1=x.send(c1).receipt;
  const c2=x.command(),r2=x.send(c2).receipt;
  for(const extra of [{id:a.id},{friendChallenge:undefined},{mode:'recruit'},{prize:'demo'}])x.credit(extra);
  x.open();
  assert.equal(x.count(),8);
  assert.equal(combo().ready,false);assert.ok(combo().needs.every(r=>r.owned&&!r.eligible));
  assert.throws(()=>x.send({...x.command(combo()),ticket:c2.ticket}),{code:'ACHIEVEMENT_MEDALS'});
  for(let n=8;n<12;n++)x.credit();
  x.open();
  assert.equal(x.count(),12);assert.equal(combo().ready,true);
  const c3=x.command(combo());
  assert.throws(()=>x.send({...c3,ticket:c2.ticket}),{code:'ACHIEVEMENT_STALE'});
  assert.throws(()=>x.send({...c3,requestId:c1.requestId}),{code:'ACHIEVEMENT_REUSED'});
  assert.throws(()=>x.send({...c3,reward:{amount:11}}),{code:'ACHIEVEMENT_FORM'});
  const r3=x.send(c3).receipt;
  assert.deepEqual([r3.before,r3.after],[303,453]);
  x.credit();x.open();assert.equal(x.count(),13);assert.ok(combo().needs.every(r=>r.count===12));
  const before=x.snapshot();
  for(const [cmd,receipt] of [[c1,r1],[c2,r2],[c3,r3]]){
    const reply=x.send(cmd);
    assert.equal(reply.replayed,true);assert.deepEqual(reply.receipt,receipt);
    assert.equal(reply.achievements.orders,453);
  }
  assert.equal(x.snapshot(),before);
  assert.equal(x.one('SELECT count(*) n FROM kunta_items').n,20);
  assert.equal(x.one('SELECT count(*) n FROM kunta_achievements').n,3);
});

test('挑战好友第三组 · 十五个空位恰满，核单不占格，纪念物不入战装或跳蚤市场，保存中断全部回滚',t=>{
  const x=oldSchool(t,third),p=x.get(),combo=()=>x.view().challengeMore[1];
  for(let n=0;n<12;n++)x.credit();
  const cmd=x.command(combo()),fill=n=>x.save({...p,inventory:{...p.inventory,items:Array(n).fill(['旧道具','12102',3])}});
  function rejected(error){
    const before=x.snapshot();
    assert.throws(()=>x.send(cmd),error);assert.ok(x.snapshot()===before);
  }
  fill(9986);rejected({code:'ACHIEVEMENT_BAG'});
  fill(9985);x.interrupt(true);rejected(/中途写入失败/);
  x.interrupt(false);
  const order=x.send(cmd),palm=['大手巴掌','local:big-palm',3],herb=['金银花','60040010',3];
  assert.equal(order.replayed,false);
  assert.deepEqual(order.receipt.reward,{itemId:palm[1],name:palm[0],amount:10,orders:150,tonicId:herb[1],tonic:herb[0],quantity:5,souvenir:true});
  assert.equal(x.get().inventory.items.length,10000);
  assert.deepEqual(x.get().inventory.items.slice(-15),[...Array(10).fill(palm),...Array(5).fill(herb)]);
  assert.equal(KUNTA_ITEM_BY_ID.has(palm[1]),false);assert.equal(fleaItemDescriptor('items',palm),null);
  assert.equal(x.one('SELECT count(*) n FROM kunta_items').n,0);
  assert.deepEqual(tonics.find(t=>t.itemId===herb[1]),{itemId:herb[1],name:herb[0],energy:35});
  x.open();
  const before=x.snapshot();assert.deepEqual(combo().receipt,order.receipt);
  assert.equal(x.send(cmd).replayed,true);assert.ok(x.snapshot()===before);
});

const fourth=[13,14,15,16].map(medal),armor=['10373','隐卫战甲',0,'Infinity','achievement-v1'];
test('挑战好友第四组 · 旧帽、寄售、满帽仓和回滚，旧战绩与存量勋章需逐项核实',t=>{
  let listed=false;
  const x=oldSchool(t,fourth,(a,id)=>listed&&a===actor&&id===armor[0]),group=()=>x.view().challengeMore[2];
  const p=x.get(),save=caps=>x.save({...p,inventory:{...p.inventory,caps}});
  for(let i=0;i<15;i++)x.credit();
  x.credit({friendChallenge:undefined});x.open();
  assert.equal(group().ready,false);assert.equal(group().needs[3].eligible,false);
  assert.throws(()=>x.send({...x.command(group()),ticket:'1'.repeat(32)}),{code:'ACHIEVEMENT_MEDALS'});
  x.credit();x.credit();x.open();
  assert.equal(x.count(),16);assert.equal(group().ready,true);
  const cmd=x.command(group());
  function rejected(error){
    const before=x.snapshot();
    assert.throws(()=>x.send(cmd),error);assert.ok(x.snapshot()===before);
  }
  for(const id of [10373,'10373']){
    save([[id,'旧战甲',0,'Infinity']]);
    assert.ok(group().owned&&!group().ready&&!group().ticket);
    rejected({code:'ACHIEVEMENT_TAKEN'});
  }
  save([]);listed=true;
  assert.ok(group().listed&&!group().owned&&!group().ready&&!group().ticket);
  rejected({code:'ACHIEVEMENT_TAKEN'});listed=false;
  save(Array(10000).fill(['10000','旧帽']));rejected({code:'ACHIEVEMENT_HATS'});
  const almostFull=Array(9999).fill(['10000','旧帽']);
  save(almostFull);
  x.interrupt(true);rejected(/中途写入失败/);x.interrupt(false);
  const hit=x.send(cmd);
  assert.equal(hit.profile.inventory.caps.length,10000);
  assert.deepEqual(hit.profile.inventory.caps.at(-1),armor);
  assert.equal(fleaItemDescriptor('caps',armor),null);
  assert.equal(hit.achievements.orders,3);
  assert.equal(x.one('SELECT count(*) n FROM kunta_items').n,0);
  save([]);x.open();
  assert.ok(!group().ready&&!group().owned&&!group().ticket);
  assert.deepEqual(group().receipt,hit.receipt);
  const replay=x.send(cmd);assert.equal(replay.replayed,true);assert.equal(replay.profile.inventory.caps.length,0);
  assert.throws(()=>x.send({...cmd,requestId:randomUUID()}),{code:'ACHIEVEMENT_TAKEN'});
});

test('挑战好友四组 · 同时备齐，先换战甲再逆序领取，四张原单重开可查，互换或冒填不发',t=>{
  const all=[...first,...second,...third,...fourth];
  const x=oldSchool(t,all),groups=()=>[x.view().challenge,...x.view().challengeMore];
  for(let i=0;i<16;i++)x.credit();
  const original=groups().map(g=>x.command(g)),trial=x.view().groups;
  assert.deepEqual(original.map(c=>c.id),['friends','friends2','friends3','friends4']);
  assert.equal(new Set(original.map(c=>c.ticket)).size,4);
  assert.deepEqual(groups().map(g=>g.needs[0].count),[4,8,12,16]);
  const snapshot=x.snapshot();
  for(const a of original)for(const b of original)if(a!==b){
    assert.throws(()=>x.send({...a,ticket:b.ticket}),{code:'ACHIEVEMENT_STALE'});
  }
  for(const extra of [{hat:'10373'},{id:'friends5'},{orders:150},{confirmed:false}]){
    assert.throws(()=>x.send({...original[3],...extra}),{code:'ACHIEVEMENT_FORM'});
  }
  assert.equal(x.snapshot(),snapshot);
  const hat=x.send(original[3]);
  assert.deepEqual(hat.profile.inventory.caps,[armor]);
  assert.ok(groups().slice(0,3).every(g=>g.ready&&!g.receipt));
  assert.equal(hat.achievements.orders,3);assert.equal(hat.achievements.revision,hat.profile.revision);
  assert.throws(()=>x.send({...original[0],requestId:original[3].requestId}),{code:'ACHIEVEMENT_REUSED'});
  const receipts=[hat.receipt,x.send(original[2]).receipt];
  for(const index of [1,0]){
    assert.throws(()=>x.send(original[index]),{code:'ACHIEVEMENT_STALE'});
    receipts.push(x.send(x.command(groups()[index])).receipt);
  }
  x.open();
  assert.equal(x.view().orders,453);
  assert.deepEqual(x.view().groups,trial);
  assert.equal(x.one('SELECT count(*) n FROM kunta_achievements').n,4);
  assert.equal(x.one('SELECT count(*) n FROM kunta_items').n,20);
  assert.deepEqual(x.get().inventory.medals,all);
  assert.deepEqual(x.get().inventory.caps,[armor]);
  assert.equal(x.get().inventory.items.length,25);
  const before=x.snapshot();
  for(const {action,id,ticket,requestId,confirmed,server,scene} of receipts){
    const cmd={action,id,ticket,requestId,confirmed,server,scene};
    const replay=x.send(cmd),group=groups().find(g=>g.id===cmd.id);
    assert.equal(replay.replayed,true);assert.deepEqual(replay.receipt,group.receipt);
    assert.equal(replay.achievements.orders,453);
    assert.throws(()=>x.send({...cmd,requestId:randomUUID()}),{code:'ACHIEVEMENT_TAKEN'});
  }
  assert.equal(x.snapshot(),before);
});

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
  assert.equal(x.count(),9);assert.ok(combo().needs.every(n=>n.count===8));assert.equal(combo().ready,true);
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
  for(const id of ['friends5','armor'])rejected({...fresh,id},'ACHIEVEMENT_FORM');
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
