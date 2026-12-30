import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createStore} from '../server/store.mjs';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';

function setup(t,options){
 const env=sceneActivity(t,options),{store,db,tick,actors}=env;
 const a=env.player('小风铃','4'),b=env.player('小铃铛','4'),third=env.player('蒲公英','4');
 b.visit('4',20);
 const friend=(p=a,q=b)=>store.respondFriend(q.account,store.requestFriend(p.account,q.account).request.id,'accept');
 const get=(p=a)=>store.getCupid(p.account,p.context).cupid;
 const ask=(p,action,target)=>({action,confirmed:true,ticket:action.startsWith('team')?get(p).team?.ticket:get(p).ticket,
   requestId:randomUUID(),...(target?{target:target.account}:{})});
 const post=(p,action,target)=>store.cupidAction(p.account,typeof action==='string'?ask(p,action,target):action,p.context);
 const seeds=p=>store.getFarm(p.account).farm.seeds;
 const old=p=>p.profile().inventory.caps.filter(r=>String(r[0])==='10272');
 function harvest(p){
  const room=p.profile().server,cropId='22000001';
  p.visit('farm',room);actors.get(p.account).owner=p.account;
  store.savePosition(p.account,{scene:'farm',server:room,visitOwner:p.account});
  const farm=body=>store.farmAction(p.account,body,p.context);
  farm({action:'buy',cropId});const plot=farm({action:'sow',cropId,plot:0}).planting;
  tick(180001);const r=farm({action:'harvest',...plot});p.visit('4',room);return r;
 }
 function earn(p,n=1){
  if(!get(p).lights.active)post(p,'lightStart');
  for(let i=0;i<n;i++){harvest(p);harvest(p);post(p,'lightFly');}
 }
 // Stand-in for the aggregate of OTHER local players. It never supplies
 // the test subject's own eligibility, a claim, or the crossing flight.
 function history(n){
  const m=2*Math.floor(n/6),v=[m,m,m];
  for(let i=0;i<n%6;i++)v[i%3]++;
  db.prepare('INSERT INTO cupid_lights VALUES(?,0,?,0,?,?,?,?)').run(third.account,2*n+1,n,...v);
 }
 return {...env,a,b,third,friend,get,ask,post,seeds,old,harvest,earn,history};
}
test('好友召集 · 同意后仍由本人决定路线，异站有效，不替对方切换或计数',async t=>{
 const x=setup(t),{a,b,third,get,ask,post,friend,actors}=x;
 friend();assert.throws(()=>post(a,'teamCall',b),{code:'CUPID_ROUTE'});
 post(a,'lightStart');const invite=ask(a,'teamCall',b);
 const http=await activityApi(t,x),send=(p,body)=>http(p,'cupid/action',body);
 for(const bad of [{confirmed:false},{target:42},{target:'a'},{target:'1234512789'},{amount:1},{state:'accepted'},{message:'私信'},{id:'1'}])
  assert.equal((await send(a,{...invite,...bad})).status,400);
 for(const who of [third,a])assert.throws(()=>post(a,'teamCall',who),{code:'CUPID_FRIEND'});
 actors.get(a.account).server=20;assert.throws(()=>post(a,invite),{code:'CUPID_ROOM'});a.visit('4');
 const rr=await Promise.all([send(a,invite),send(a,invite)]);
 assert.equal(rr.filter(v=>v.replayed===false).length,1);assert.equal(rr[0].receipt.id,rr[1].receipt.id);
 const line=get(b).team.friends[0];
 assert.deepEqual(Object.keys(line).sort(),['account','call','name']);assert.equal(line.call.sent,false);
 assert.equal(line.call.id,rr[0].receipt.id);assert.equal(get(a).team.friends[0].call.sent,true);
 assert.deepEqual(get(third).team.friends,[]);
 assert.throws(()=>post(a,{...invite,target:third.account}),{code:'CUPID_CONFLICT'});
 assert.throws(()=>post(a,'teamAccept',b),{code:'CUPID_CALL'});
 assert.throws(()=>post(b,'teamRecall',a),{code:'CUPID_CALL'});
 assert.throws(()=>post(b,'teamCall',a),{code:'CUPID_ROUTE'});
 const yes=ask(b,'teamAccept',a);const saved=post(b,yes);
 assert.equal(saved.receipt.callId,line.call.id);assert.equal(post(b,yes).replayed,true);
 assert.equal(get(a).team.friends[0].call.state,'accepted');
 assert.equal(get(b).lights.active,false);assert.equal(get(b).team.total,0);
 assert.throws(()=>post(a,'teamCall',b),{code:'CUPID_WAIT'});
 assert.throws(()=>post(b,'teamDecline',a),{code:'CUPID_CALL'});
 b.visit('1',20);assert.equal(get(b).team,null);assert.equal(post(b,yes).replayed,true);
 assert.throws(()=>post(b,{...yes,requestId:randomUUID()}),{code:'CUPID_EAST'});
});
test('好友召集 · 撤回、婉拒、满 24 小时和重新加好友都不复活旧邀请',t=>{
 const {get,post,a,b,tick,friend,ask,store}=setup(t);friend();post(a,'lightStart');post(b,'lightStart');
 post(a,'teamCall',b);const stale=ask(b,'teamAccept',a);
 post(a,'teamRecall',b);assert.equal(get(b).team.friends[0].call.state,'withdrawn');
 assert.throws(()=>post(b,stale),{code:'CUPID_CHANGED'});
 tick(86400000-1);assert.throws(()=>post(b,'teamCall',a),{code:'CUPID_WAIT'});
 tick();assert.equal(get(b).team.friends[0].call,null);
 post(b,'teamCall',a);post(a,'teamDecline',b);assert.equal(get(b).team.friends[0].call.state,'declined');
 tick(86400000);post(a,'teamCall',b);const old=ask(b,'teamAccept',a);
 store.removeFriend(a.account,b.account);assert.equal(get(b).team.friends.length,0);
 friend();assert.equal(get(b).team.friends[0].call,null);assert.throws(()=>post(b,old),{code:'CUPID_CHANGED'});
 const newer=post(a,'teamCall',b);store.blockFriend(b.account,a.account);assert.deepEqual(get(a).team.friends,[]);
 assert.throws(()=>post(a,'teamCall',b),{code:'CUPID_FRIEND'});
 store.unblockFriend(b.account,a.account);friend();assert.equal(get(a).team.friends[0].call,null);
 assert.notEqual(post(a,'teamCall',b).receipt.id,newer.receipt.id);
 const late=ask(b,'teamAccept',a);tick(86400000);assert.throws(()=>post(b,late),{code:'CUPID_CHANGED'});
});
test('全站放飞 · 两人各飞一次，三瓶快线和单纯收获不计数，各档一次，入库失败整体回滚',t=>{
 const {get,post,ask,a,b,third,seeds,harvest,earn,db}=setup(t);
 post(third,'join');harvest(third);assert.equal(get(third).finds.length,1);assert.equal(get().team.total,0);
 earn(a);assert.throws(()=>post(a,'teamBud'),{code:'CUPID_TOTAL'});
 post(b,'lightStart');harvest(b);assert.equal(get().team.total,1);
 harvest(b);const flight=ask(b,'lightFly');post(b,flight);post(b,flight);
 assert.equal(get().team.total,2);assert.equal(get(b).team.people,2);
 assert.throws(()=>post(third,'teamBud'),{code:'CUPID_MINE'});
 const reward=ask(a,'teamBud'),before=seeds(a);
 db.exec("CREATE TRIGGER fail_team BEFORE INSERT ON cupid_team_log BEGIN SELECT RAISE(ABORT,'stop team');END");
 assert.throws(()=>post(a,reward),/stop team/);db.exec('DROP TRIGGER fail_team');
 assert.deepEqual(seeds(a),before);assert.equal(get(a).team.earned[0],null);
 const receipt=post(a,reward).receipt;assert.deepEqual(post(a,reward).receipt,receipt);
 assert.equal(seeds(a)['22000001'],before['22000001']+2);assert.equal(get(b).team.earned[0],null);
 assert.throws(()=>post(a,'teamBud'),{code:'CUPID_TAKEN'});
 assert.throws(()=>post(b,'teamBloom'),{code:'CUPID_TOTAL'});
 earn(a,4);assert.equal(get(b).team.total,6);post(b,'lightPause');
 assert.equal(post(b,'teamBloom').receipt.mine,1);assert.equal(post(a,'teamBloom').receipt.mine,5);
 assert.equal(seeds(b)['22000003'],1);assert.equal(seeds(a)['22000002'],1);
 assert.equal(get().team.earned[2],null);assert.throws(()=>post(b,'teamWing'),{code:'CUPID_TOTAL'});
});
test('爱之翼 · 第 70000 次跨线，调用者本人须有放飞，原单、重开与新旧入口只留一顶',async t=>{
 const x=setup(t),{a,b,get,ask,post,history,earn,old,actors,filename,now}=x;
 const http=await activityApi(t,x);
 history(69998);earn(a);assert.equal(get().team.total,69999);
 assert.throws(()=>post(a,'teamWing'),{code:'CUPID_TOTAL'});assert.deepEqual(old(a),[]);
 earn(a);assert.equal(get().team.total,70000);
 assert.throws(()=>post(b,'teamWing'),{code:'CUPID_MINE'});const req=ask(a,'teamWing');
 const rr=await Promise.all([http(a,'cupid/action',req),http(a,'cupid/action',req)]);
 assert.equal(rr.filter(v=>v.replayed===false).length,1);assert.equal(rr[0].receipt.total,70000);
 assert.equal(rr[0].receipt.itemId,'10272');assert.equal(get().teamWings,true);
 assert.equal(old(a).length,1);assert.equal(old(b).length,0);assert.equal(get().claim,null);
 assert.throws(()=>post(a,'teamWing'),{code:'CUPID_TAKEN'});
 const boot=createStore({filename,now,getLiveActor:id=>actors.get(id)});
 try{
  const again=boot.cupidAction(a.account,req,a.context);assert.equal(again.replayed,true);
  assert.deepEqual(again.receipt,rr[0].receipt);assert.equal(again.cupid.held,true);
 }finally{boot.close();}
});
test('爱之翼 · 旧快线已领奖不重发，团队先领也不从快线重发',t=>{
 const {a,b,post,history,earn,get,old,harvest}=setup(t);
 history(69999);
 for(const p of [a,b]){
  post(p,'join');for(let i=0;i<3;i++)harvest(p);
  if(p===a)post(p,'claim');earn(p);
 }
 const legacy=get().claim;assert.throws(()=>post(a,'teamWing'),{code:'CUPID_OWNED'});
 assert.deepEqual(get().claim,legacy);assert.equal(old(a).length,1);
 post(b,'teamWing');post(b,'lightPause');
 assert.equal(get(b).available,false);assert.equal(get(b).finds.length,3);
 assert.throws(()=>post(b,'claim'),{code:'CUPID_OWNED'});assert.equal(old(b).length,1);
});

test('爱之翼 · 放飞版个人礼包与团队盒帽各领一次，写帽失败不消耗团队资格',t=>{
 const {a,post,history,earn,get,old,ask,db,seeds,tick}=setup(t);
 // 两日各六次真实播种，遵守每块种植盆的日限额。
 history(69994);earn(a,3);tick(86400000);earn(a,3);assert.deepEqual(get(a).lights.lit,[2,2,2]);
 const pack=post(a,'lightGift').receipt,items=seeds(a);
 assert.deepEqual(get(a).lights.gift,pack);assert.ok(!get(a).claim);
 assert.equal(items['22000002'],3);assert.equal(items['22000003'],3);
 const wing=ask(a,'teamWing');
 db.exec("CREATE TRIGGER stop_hat BEFORE INSERT ON cupid_team_log BEGIN SELECT RAISE(ABORT,'stop hat');END");
 assert.throws(()=>post(a,wing),/stop hat/);db.exec('DROP TRIGGER stop_hat');
 assert.equal(old(a).length,0);assert.equal(get(a).teamWings,false);
 const taken=post(a,wing);
 assert.equal(taken.receipt.itemId,'10272');assert.equal(old(a).length,1);
 assert.deepEqual(post(a,wing).receipt,taken.receipt);assert.equal(get(a).teamWings,true);
 assert.deepEqual(get(a).lights.gift,pack);assert.deepEqual(seeds(a),items);
 assert.throws(()=>post(a,'lightGift'),{code:'CUPID_TAKEN'});
});
