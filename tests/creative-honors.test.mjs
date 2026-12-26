import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {activityApi} from './helpers/scene-activity.mjs';
import {festival} from './helpers/creative-company.mjs';
import {giveCupHonor} from '../scripts/award-creative-cup.mjs';

const no=(fn,code)=>assert.throws(fn,{code:'HONORS_'+code});
const expected=[
 ['idea','最佳创意奖','cupTeacher','语文老师面具'],
 ['story','最佳故事奖','10102','扎士尼'],
 ['friendship','最友爱故事奖','10100','哈士奇']
];
function awards(t,category='idea'){
 const x=festival(t),{a,b,store,db,filename,now}=x;
 const judge=(key,id)=>giveCupHonor(filename,key,id,now);
 const entry=(p=a,kind=category)=>store.getCreativeHonors(p.account,p.context).honors.awards.find(h=>h.category===kind);
 function make(action,p=a,role='10219',kind=category){
  const {scene,server,yard}=x.hall(p),q=entry(p,kind);
  return {action,scene,server,yard,id:q.team?.id||1,entry:q.entry||1,confirmed:true,
   requestId:randomUUID(),owner:p.account,...(action==='designate'?{role}:{})};
 }
 const sendPrize=(body,p=a)=>store.creativeHonorsAction(p.account,body,p.context);
 const choose=(role='10219',p=a)=>sendPrize(make('designate',p,role),p);
 const claim=(p=b)=>sendPrize(make('claim',p),p);
 const profile=(p,fn)=>{const q=p.profile();fn(q);db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(q),p.account);};
 return {...x,judge,entry,makePrize:make,sendPrize,choose,claim,profile};
}

test('创意杯领奖 · 三个奖项逐组评定，原导演指定一名成员，盒帽和盒币一次领齐',t=>{
 for(const [key,award,hat,name] of expected){
  using x=awards(t,key);
  const {a,b,publish,judge,entry,choose,claim,store,db}=x;
  const id=publish();judge(key,id);const q=entry(),orig=a.profile(),before=b.profile();
  assert.deepEqual([q.category,q.award,q.hat,q.name,q.coins],[key,award,hat,name,5000]);
  assert.deepEqual(q.team.roles,['director','10219']);assert.equal(entry(b).team.mine,'10219');
  no(()=>claim(),'MEMBER');no(()=>choose('10219',b),'ROLE');no(()=>choose('10220'),'ROLE');
  choose();no(()=>choose('director'),'CHOSEN');no(()=>claim(a),'MEMBER');
  const r=claim();assert.equal(r.profile.coins,before.coins+5000);assert.equal(r.receipt.kept,false);
  assert.equal(r.profile.revision,before.revision+1);assert.equal(r.profile.bankCoins,before.bankCoins);
  assert.deepEqual(r.profile.inventory.caps.at(-1),[hat,name,0,'Infinity']);
  assert.deepEqual(a.profile(),orig);assert.deepEqual(entry(b).team.slip,r.receipt);
  assert.equal(entry().team.slip,null);assert.equal(entry().team.paid,true);
  no(()=>claim(),'PAID');assert.deepEqual(b.profile(),r.profile);
  assert.equal(store.updateProfile(b.account,{outfit:{hat}}).outfit.hat,hat);
  assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[]);
 }
});

test('创意杯领奖 · 仅限通过展映的剧组，每一奖与每一组都只受理一次',t=>{
 const {a,b,peer,perform,judge,entry,audit,vote,publish}=awards(t);
 perform();const {id}=vote('submit');
 assert.throws(()=>judge('idea',id),/仍在展映/);vote('agree',b);
 assert.throws(()=>judge('idea',id),/仍在展映/);audit('approve',id);
 const c=peer('青玉'),d=peer('蔷薇'),other=publish(c,d);
 assert.match(judge('list'),/可评作品编号　1、2/);
 assert.throws(()=>judge('invented',id),/奖项/);assert.throws(()=>judge('idea','01'),/奖项/);
 judge('idea',id);assert.throws(()=>judge('idea',other),/已评出/);
 assert.throws(()=>judge('story',id),/仍在展映/);judge('story',other);
 assert.equal(entry(c).team,null);assert.equal(entry(c).title,'第一粒雪');assert.equal(entry(a,'story').team,null);
 assert.equal(entry(c,'story').team.mine,'director');assert.equal(entry(d,'story').team.mine,'10219');
 assert.match(judge('list'),/可评作品编号　暂无/);
 vote('withdraw');vote('submit');const next=vote('agree',b);audit('approve',next.id);
 assert.throws(()=>judge('friendship',next.id),/仍在展映/);
});

test('创意杯领奖 · 撤回、退组后不再展示剧名，仍按原角色交付，导演亦可自领',t=>{
 const {a,b,peer,go,entry,claim,choose,judge,publish,vote}=awards(t);
 const c=peer('看客');const id=publish();judge('idea',id);vote('withdraw');go('dismiss');
 assert.equal(entry(c).entry,null);assert.equal(entry(c).title,null);assert.equal(entry(c).team,null);
 assert.equal(entry(a).entry,id);assert.equal(entry(b).title,null);
 no(()=>claim(c),'TEAM');choose('director');no(()=>claim(b),'MEMBER');
 const r=claim(a);assert.equal(entry(b).team.paid,true);assert.equal(entry(b).team.slip,null);
 assert.equal(r.receipt.hat,'cupTeacher');assert.equal(r.receipt.coins,5000);
 assert.doesNotMatch(JSON.stringify(r.honors),/第一粒雪|雪停|海桐/);
});

test('创意杯领奖 · 已有同款保留原装扮，背包或余额不足时不记领取',t=>{
 const {b,publish,judge,entry,choose,claim,profile}=awards(t,'story');
 judge('story',publish());choose();
 profile(b,p=>{p.coins=999995001;});no(()=>claim(),'LIMIT');assert.equal(entry(b).team.paid,false);
 profile(b,p=>{p.coins=999995000;p.inventory.caps=new Array(10000).fill(['other','保留帽',0,'Infinity']);});
 no(()=>claim(),'FULL');assert.equal(entry(b).team.paid,false);assert.equal(b.profile().coins,999995000);
 profile(b,p=>{p.inventory.caps=[['10102','旧帽名',0,'Infinity']];p.outfit={hat:'10102'};});
 const r=claim();assert.equal(r.receipt.kept,true);assert.equal(r.profile.coins,1000000000);
 assert.deepEqual(r.profile.inventory.caps,[['10102','旧帽名',0,'Infinity']]);assert.equal(r.profile.outfit.hat,'10102');
});

test('创意杯领奖 · 另建剧组后各认各的原班名单，旧存单可查，不能领到新组的奖',t=>{
 const {a,b,peer,go,publish,judge,makePrize,sendPrize,entry,store}=awards(t);
 const c=peer('阿瑶'),before=a.profile();
 const first=publish();judge('idea',first);go('dismiss');
 const second=publish(a,c);judge('story',second);
 assert.notEqual(first,second);assert.equal(entry(c).team,null);assert.equal(entry(b,'story').team,null);
 const take=(action,category)=>makePrize(action,a,'director',category);
 const old=take('claim','idea'),fresh=take('claim','story');
 assert.equal(old.entry,first);assert.equal(fresh.entry,second);
 sendPrize(take('designate','idea'));sendPrize(take('designate','story'));
 no(()=>sendPrize({...old,id:fresh.id}),'TEAM');
 const receipt=sendPrize(old).receipt;sendPrize(fresh);
 const r=sendPrize(old);assert.equal(r.replayed,true);assert.deepEqual(r.receipt,receipt);
 assert.equal(r.profile.coins,before.coins+10000);assert.equal(r.honors.awards[0].team.slip.balance,before.coins+5000);
 assert.equal(r.honors.awards[1].team.slip.balance,before.coins+10000);
 assert.equal(store.getCreativeHonors(c.account,c.context).profile,undefined);
});

test('创意杯领奖 · 跳蚤市场仍在托管的同款不再加一顶，盒币正常交付',t=>{
 const {b,db,now,judge,publish,choose,claim}=awards(t,'friendship');
 judge('friendship',publish());choose();
 db.prepare("INSERT INTO flea_stalls VALUES('stage',1,1,1,?,'剧场小摊',?,NULL)").run(b.account,now());
 db.prepare("INSERT INTO flea_listings VALUES('hat','stage','caps','10100','哈士奇',NULL,1,1,50,1,'active','{}',?)").run(now());
 const p=b.profile(),r=claim();assert.equal(r.receipt.kept,true);assert.equal(r.profile.coins,p.coins+5000);
 assert.deepEqual(r.profile.inventory,p.inventory);assert.equal(db.prepare("SELECT remaining FROM flea_listings WHERE listing_id='hat'").get().remaining,1);
});

test('创意杯领奖 · 停写、余额回滚、跨站、重复收据及原领取人相互独立',t=>{
 const {a,b,db,actors,pause,judge,entry,makePrize,sendPrize,publish,claim,place}=awards(t);
 judge('idea',publish());const pick=makePrize('designate');
 for(const bad of [{confirmed:false},{hat:'10102'},{coins:5000},{recipient:b.account},{id:'1'},{role:3},{extra:1}])
  no(()=>sendPrize({...pick,...bad}),'INPUT');
 no(()=>sendPrize({...pick,owner:b.account}),'ROOM');sendPrize(pick);
 no(()=>sendPrize({...pick,role:'director'}),'CONFLICT');
 const q=makePrize('claim',b),before=b.profile();
 db.exec("CREATE TRIGGER fail_reward BEFORE INSERT ON creative_honor_actions BEGIN SELECT RAISE(ABORT,'领奖核对失败'); END");
 assert.throws(()=>sendPrize(q,b),/领奖核对失败/);assert.deepEqual(b.profile(),before);assert.equal(entry(b).team.paid,false);
 db.exec('DROP TRIGGER fail_reward');pause(true);no(()=>claim(),'PAUSE');assert.equal(sendPrize(pick).replayed,true);pause(false);
 const paid=sendPrize(q,b),after=b.profile();place(b,'story1act1',2);no(()=>sendPrize(q,b),'ROOM');no(()=>claim(),'PAID');
 assert.deepEqual(entry(b).team.slip,paid.receipt);place(b,'homeEarly',3);
 pause(true);const replay=sendPrize(q,b);assert.equal(replay.replayed,true);assert.deepEqual(replay.receipt,paid.receipt);
 assert.equal(replay.profile.coins,after.coins);assert.equal(replay.profile.revision,after.revision+2);
 actors.delete(a.account);assert.throws(()=>sendPrize(pick),{code:'CUP_ROOM'});
 assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[]);
});

test('创意杯领奖 HTTP · 只接收同一位置和获奖角色，竞争指定和领取只交付一份',async t=>{
 const x=awards(t),{a,b,publish,judge,entry,makePrize}=x;
 const request=await activityApi(t,x),path='creative-cup/honors',action=path+'/action';
 assert.equal((await request(null,path)).status,401);
 assert.equal((await request(a,path+'?category=idea')).status,400);
 judge('idea',publish());
 const choose=makePrize('designate');assert.equal((await request(b,action,choose)).status,409);
 assert.equal((await request(a,action,choose,'https://example.org')).status,403);
 const both=await Promise.all([choose,makePrize('designate')].map(body=>request(a,action,body)));
 assert.deepEqual(both.map(r=>r.status).sort(),[200,409]);assert.equal(entry().team.recipient,'10219');
 const q=makePrize('claim',b),before=b.profile();
 const pair=await Promise.all([request(b,action,q),request(b,action,q)]);
 assert.deepEqual(pair.map(r=>r.replayed).sort(),[false,true]);assert.deepEqual(pair[0].receipt,pair[1].receipt);
 const latest=await request(b,path);assert.equal(latest.profile.coins,before.coins+5000);
 assert.equal(latest.honors.awards[0].team.slip.hat,'cupTeacher');
 const director=await request(a,path);assert.equal(director.profile,undefined);
 assert.equal(director.honors.awards[0].team.slip,null);
});
