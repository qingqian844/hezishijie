import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createStore} from '../server/store.mjs';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';
import {initialAngle} from '../public/legacy/canvas/kung-fu/palm-drill.mjs';
import {begin,step,replay,ledges,climbed,mountain as R} from '../public/legacy/canvas/kung-fu/summit-motion.mjs';

const err=key=>({code:'SUMMIT_'+key});
function path(a,save=false,phase=7){
 const s=begin(a.seed,a.zone,phase),moves=[];
 while(!s.end){
  const target=ledges(s.seed,s.zone,s.phase+s.tick)[s.from+1];
  if(!save||s.rescues>0){
   if(s.target!==target.x)moves.push([s.tick,target.x]);
   step(s,target.x);
  }else step(s);
 }
 assert.equal(s.end,'top');assert.ok(s.boosts>=1);assert.equal(s.rescues,save?1:0);
 return {frames:s.tick,moves,phase};
}
function game(t){
 let paused=false;
 const x=sceneActivity(t,{isDeploymentDraining:()=>paused}),{store,db,tick,actors}=x;
 const p=x.player('山行','9'),other=x.player('白云','9'),owner=p.account;
 const makeTeam=(who=p,name='望雪堂')=>store.teamAction(who.account,{action:'create',name,announcement:'一起练功'}).team.id;
 const join=(leader=other)=>{
  const teamId=store.getTeamGrowth(leader.account).growth.teamId;
  const request=store.teamAction(owner,{action:'apply',teamId}).request;
  store.teamAction(leader.account,{action:'respond',requestId:request.id,decision:'accept'});
 };
 const send=(body,who=p)=>store.ironPalmAction(who.account,body,who.context);
 const form=(action,extra)=>({action,owner,server:actors.get(owner).server,...extra});
 const view=()=>send(form('summitView')).summit;
 const growth=()=>store.getTeamGrowth(owner).growth;
 function donate(amount){
  const g=growth(),room=store.getTeam(owner,g.teamId).team.room;
  store.savePosition(owner,{scene:'tang',server:1,visitOwner:room.owner,visitTeamId:g.teamId});
  const r=store.teamGrowthAction(owner,{action:'donate',amount,teamId:g.teamId,version:g.rules.version,
    expectedRevision:g.revision,requestId:randomUUID()});
  p.visit('9');return r.growth;
 }
 function start(){
  const {ticket}=store.getIronPalm(owner,p.context).palm,{day,serial}=view();
  return form('summitStart',{requestId:randomUUID(),day,serial,ticket,turns:Array(initialAngle(ticket)).fill(-1)});
 }
 function stage(save=false){
  const a=view().active;
  return form('summitStep',{requestId:randomUUID(),runId:a.runId,zone:a.zone,...path(a,save)});
 }
 function next(save=false){
  const b=stage(save);tick(Math.ceil(b.frames*1000/R.hz));return send(b);
 }
 const check=b=>send(form('summitCheck',{requestId:b.requestId}));
 function climb(){
  send(start());next();next();return next();
 }
 return {...x,p,owner,other,makeTeam,join,send,form,view,growth,donate,start,stage,next,check,climb,pause:v=>{paused=v;}};
}

test('珠峰绝顶 · 各区左右变化、移动石台、兔跃、漏踩自救和跌落均由同一物理过程判定',()=>{
 for(let seed=0;seed<256;seed++)for(let zone=0;zone<3;zone++){
  const a={seed:seed*55667,zone},moves=path(a,!!(seed%2),seed%R.period);
  const s=replay(a.seed,zone,moves);
  assert.equal(climbed(s),(zone+1)*R.rise);
  assert.equal(s.boosts,1);assert.equal(s.rescues,seed%2);
  assert.equal(replay(a.seed,zone,{...moves,frames:moves.frames+1}),null);
  assert.equal(replay(a.seed,zone,{...moves,moves:[[0,0]]}),null);
 }
 const s=begin(17,0,0);
 while(!s.end)step(s,0);
 assert.equal(s.end,'fall');assert.equal(s.boosts,0);
 const paused=begin(17,0,0);while(!paused.end)step(paused);
 assert.equal(paused.end,'rest');
});

test('独立轻功贡献 · 当天捐满仍按 5、5、0 结算，保留原功册、堂金、盒币、背包和兑换总账',t=>{
 const {makeTeam,donate,owner,p,store,growth,climb,view,db}=game(t);
 makeTeam();db.prepare("UPDATE users SET profile=json_set(profile,'$.coins',31000) WHERE account=?").run(owner);
 assert.equal(donate(10000).dailyContribution,10);
 const journal=store.getKungFu(owner,p.context).training,prior=growth(),profile=p.profile();
 const ledger=()=>db.prepare('SELECT * FROM team_growth_contribution_days WHERE account=?').all(owner);
 const before=ledger();
 for(const [i,points] of [5,5,0].entries()){
  const {summitReceipt:r,summit}=climb();
  assert.equal(r.result,points?'credited':'full');assert.equal(r.points,points);assert.equal(r.source,'light-summit');
  assert.equal(summit.finished,i+1);assert.deepEqual(summit.latest,r);assert.equal(summit.active,null);
  assert.equal(summit.today.points,Math.min(10,(i+1)*5));
  assert.equal(growth().contribution,10+summit.today.points);assert.equal(growth().dailyContribution,10);
 }
 assert.deepEqual(ledger(),before);assert.deepEqual(store.getKungFu(owner,p.context).training,journal);
 assert.equal(store.getIronPalm(owner,p.context).palm.record,null);assert.equal(growth().gold,prior.gold);
 assert.deepEqual(p.profile().inventory,profile.inventory);assert.equal(p.profile().coins,profile.coins);
 assert.equal(view().today.finished,3);
});

test('先登顶两次再捐 · 原日额度未动，按实得总贡献继续累计，重启与跨站查单不重复记',t=>{
 const x=game(t),{makeTeam,store,owner,actors,filename,now,climb,growth,donate,view,p,db}=x;
 makeTeam();climb();const r=climb().summitReceipt;
 assert.equal(growth().dailyContribution,0);assert.equal(growth().contribution,10);
 assert.equal(db.prepare('SELECT coalesce(sum(granted),0) n FROM team_growth_contribution_days WHERE account=?').get(owner).n,0);
 db.prepare("UPDATE users SET profile=json_set(profile,'$.coins',50000) WHERE account=?").run(owner);
 const g=donate(10000);assert.equal(g.dailyContribution,10);assert.equal(g.contribution,20);
 p.visit('9',2);assert.equal(view().latest.server,1);
 const more=createStore({filename,now,getLiveActor:id=>actors.get(id)});
 try{
  const result=more.ironPalmAction(owner,{action:'summitCheck',owner,server:2,requestId:r.requestId},p.context);
  assert.equal(result.summit.server,2);assert.deepEqual(result.summitReceipt,r);
  assert.equal(more.getTeamGrowth(owner).growth.contribution,20);
 }finally{more.close();}
 assert.equal(store.getTeamGrowth(owner).growth.contribution,20);
});

test('未入堂、练到一半才入堂以及同毫秒退出再入 · 仅记登顶，不补堂贡献',t=>{
 const x=game(t),{climb,view,growth,other,join,send,makeTeam,start,next,owner,store}=x;
 assert.equal(climb().summitReceipt.result,'practice');assert.equal(growth(),null);assert.equal(view().member,null);
 makeTeam(other);send(start());next();join();next();assert.equal(next().summitReceipt.result,'practice');
 assert.equal(growth().contribution,0);
 send(start());store.teamAction(owner,{action:'leave'});join();
 next();next();assert.equal(next().summitReceipt.result,'membership');assert.equal(growth().contribution,0);
 assert.equal(climb().summitReceipt.points,5);assert.equal(climb().summitReceipt.points,5);
 store.teamAction(owner,{action:'leave'});join();
 assert.equal(climb().summitReceipt.result,'full');assert.equal(growth().contribution,0);
 assert.equal(view().today.points,10);
});

test('北京午夜 · 旧窗不能开新日练习，跨日登顶只留成绩，旧回执不能搬到今天',t=>{
 const x=game(t),{makeTeam,now,tick,start,climb,send,next,check,view,growth}=x;
 makeTeam();const yesterday=climb().summitReceipt;
 const lastMinute=Date.parse('2026-12-10T23:59:46+08:00');tick(lastMinute-now());
 const a=start();send(a);next();next();assert.equal(view().day,'2026-12-10');
 const finish=next();assert.equal(finish.summitReceipt.result,'midnight');assert.equal(finish.summit.day,'2026-12-11');
 assert.equal(finish.summit.today.points,0);assert.equal(growth().contribution,5);
 assert.deepEqual(check(yesterday).summitReceipt,yesterday);
 assert.throws(()=>send({...start(),day:a.day}),err('STALE'));
 assert.equal(climb().summitReceipt.points,5);assert.equal(view().today.points,5);
});

test('真实转盘和现场 · 不能伪造终点、乱序路径、旧进度、异站、访客、失效会话或代另一人查单',async t=>{
 const x=game(t),{makeTeam,send,start,stage,next,view,p,other,owner,form,actors,tick,store}=x;
 makeTeam();const post=await activityApi(t,x),request=(body,who=p)=>post(who,'iron-palm/action',body);
 const a=start();
 assert.equal((await request(a,null)).status,401);
 assert.equal((await request(a,other)).status,409);
 for(const patch of [{turns:[]},{turns:[...a.turns,1]},{ticket:'fake'},{turns:[0]},{points:5},{day:20261210}]){
  assert.equal((await request({...a,...patch})).status,400);
 }
 const initial=await request(a);assert.equal(initial.status,200);
 assert.deepEqual(send(a).summitReceipt,initial.summitReceipt);
 assert.throws(()=>send({...a,requestId:randomUUID()}),err('STALE'));
 const b=stage();assert.throws(()=>send(b),err('EARLY'));
 tick(10000);
 for(const patch of [{zone:3},{frames:88888},{phase:R.period},{moves:[[0,1],[0,2]]},{moves:[[0,561]]},
   {moves:[[1,2.3]]},{moves:[]},{moves:[[0,0]]},{won:true},{points:5},{frames:b.frames+1}]){
  assert.equal((await request({...b,...patch})).status,400);
 }
 assert.throws(()=>send({...b,zone:1}),err('STALE'));
 p.visit('9',2);assert.throws(()=>send(b),err('SERVER'));assert.throws(()=>send({...b,server:2}),err('STATION'));
 p.visit('9');actors.get(owner).owner=other.account;assert.throws(()=>send(b),{code:'PALM_ROOM'});
 p.visit('9');assert.throws(()=>store.ironPalmAction(owner,b,other.context),{code:'PALM_ROOM'});
 const ok=await request(b);assert.equal(ok.status,200);assert.equal(ok.summit.active.zone,1);
 assert.equal(ok.summit.member.total,0);
 assert.deepEqual(send(b).summitReceipt,ok.summitReceipt);
 const bad={...b,requestId:randomUUID()};assert.throws(()=>send(bad),err('STALE'));
 assert.throws(()=>send({...b,phase:b.phase+1}),err('CONFLICT'));
 const read=await request({...form('summitCheck',{requestId:b.requestId}),owner:other.account},other);
 assert.equal(read.summitReceipt,null);assert.equal(read.summit.active,null);
 next();assert.equal(view().member.total,0);p.visit('1');assert.throws(()=>view(),{code:'PALM_ROOM'});
});

test('仅跨区保存 · 已过的区可续，退出要明确确认，旧窗不能取消下一轮，回单遗失可核',t=>{
 const x=game(t),{start,makeTeam,send,form,view,next,check,p,growth}=x;
 makeTeam();const receipt=send(start()).summitReceipt;
 const r=next(true);assert.equal(r.summitReceipt.rescues,1);assert.equal(view().active.zone,1);
 assert.deepEqual(check(receipt).summitReceipt,receipt);
 assert.deepEqual(check(r.summitReceipt).summitReceipt,r.summitReceipt);
 p.visit('9',2);
 const quit=form('summitQuit',{runId:receipt.runId,zone:1,requestId:randomUUID(),confirmed:true});
 assert.throws(()=>send({...quit,confirmed:false}),err('FIELDS'));
 assert.equal(send(quit).summit.active,null);assert.equal(growth().contribution,0);
 send(start());assert.throws(()=>send({...quit,requestId:randomUUID()}),err('STALE'));
 assert.equal(send(quit).replayed,true);assert.ok(view().active);
});

test('最后落点 · 记单失败会回滚贡献和进度，维护暂停不重发，重试同一动作只入账一次',t=>{
 const {db,makeTeam,send,start,stage,next,check,view,growth,tick,pause}=game(t);
 makeTeam();send(start());next();next();const b=stage();tick(9000);
 db.exec("CREATE TRIGGER stop_summit BEFORE INSERT ON kung_fu_summit_orders BEGIN SELECT RAISE(ABORT,'receipt blocked'); END;");
 assert.throws(()=>send(b),/receipt blocked/);db.exec('DROP TRIGGER stop_summit');
 assert.equal(view().active.zone,2);assert.equal(view().finished,0);assert.equal(growth().contribution,0);
 assert.equal(check(b).summitReceipt,null);
 pause(true);assert.throws(()=>send(b),err('PAUSED'));pause(false);
 const once=send(b);assert.equal(once.summitReceipt.points,5);
 assert.deepEqual(send(b).summitReceipt,once.summitReceipt);assert.deepEqual(check(b).summitReceipt,once.summitReceipt);
 assert.equal(growth().contribution,5);
});
