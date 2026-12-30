import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createStore} from '../server/store.mjs';
import {activityApi} from './helpers/scene-activity.mjs';
import {brickTrial} from './helpers/brick-trial.mjs';
import {stone} from '../public/legacy/canvas/kung-fu/palm-drill.mjs';
import {bricks,hit} from '../public/legacy/canvas/kung-fu/brick-rule.mjs';
import {begin,step,ledges,mountain} from '../public/legacy/canvas/kung-fu/summit-motion.mjs';

const err=s=>({code:'BRICK_'+s});
function graduate({wheel,send,form}){
 const {ticket,turns}=wheel();
 const hits=[0,1,2].map(i=>{const {cx,cy}=stone(ticket,i);return [cx,cy];});
 const body=form('record',{ticket,turns,hits,requestId:randomUUID(),confirmed:true});
 return {body,record:send(body).palm.record};
}
function donate({store,growth,p,db,owner}){
 db.prepare("UPDATE users SET profile=json_set(profile,'$.coins',16000) WHERE account=?").run(owner);
 const g=growth(),room=store.getTeam(owner,g.teamId).team.room;
 store.savePosition(owner,{scene:'tang',server:1,visitOwner:room.owner,visitTeamId:g.teamId});
 const r=store.teamGrowthAction(owner,{action:'donate',amount:10000,teamId:g.teamId,version:g.rules.version,
  expectedRevision:g.revision,requestId:randomUUID()});
 p.visit('9');return r.growth;
}
function jump({view,form,tick,send}){
 const {seed,zone,runId}=view('summit').active,phase=22,moves=[],s=begin(seed,zone,phase);
 while(!s.end){
  const target=ledges(seed,zone,s.phase+s.tick)[s.from+1].x;
  if(target!==s.target)moves.push([s.tick,target]);step(s,target);
 }
 const body=form('summitStep',{zone,runId,phase,moves,frames:s.tick,requestId:randomUUID()});
 tick(Math.ceil(s.tick*1000/mountain.hz));
 return {body,result:send(body)};
}

test('硬功沿用铁砂掌中下部落点，三块大小不同，边缘与上部无效',()=>{
 assert.equal(bricks.title,'棉花拳');assert.equal(bricks.daily,4);assert.equal(bricks.points,2);
 for(let n=0;n<64;n++){
  const pattern=n.toString(16).padEnd(32,'a');
  for(let i=0;i<3;i++){
   const s=stone(pattern,i);
   assert.equal(hit(pattern,i,[s.cx,s.cy]),true);
   assert.equal(hit(pattern,i,[s.cx,s.y+5]),false);
   assert.equal(hit(pattern,i,[s.cx+s.rx+1,s.cy]),false);
   assert.equal(hit(pattern,i,[s.cx,s.cy,0]),false);
   assert.equal(hit(pattern,i,[s.cx,s.cy+.5]),false);
  }
  assert.equal(hit(pattern,3,[1,1]),false);
 }
});

test('拍石逐块保存 · 既有掌印没有追发，结算不更改木人桩、铁砂掌、钱包与装备',t=>{
 const x=brickTrial(t),{p,owner,store,palm,view,send,create,start,advance,check}=x;
 create();
 const {record,body}=graduate(x),profile=p.profile(),legacy=store.getKungFu(owner,p.context).training;
 assert.equal(view().finished,0);assert.equal(view().member.total,0);
 assert.deepEqual(send(body).palm.record,record);
 const b=start(),opening=send(b);assert.deepEqual(send(b).brickReceipt,opening.brickReceipt);
 assert.equal(opening.brick.title,'棉花拳');assert.equal(opening.brick.count,3);
 for(let i=0;i<2;i++){
  const step=advance();assert.equal(step.brick.active.zone,i+1);assert.equal(step.brick.member.total,0);
  assert.equal(step.brickReceipt.result,'checkpoint');assert.equal(step.brickReceipt.points,0);
  assert.deepEqual(check(step.brickReceipt).brickReceipt,step.brickReceipt);
 }
 const r=advance();
 assert.equal(r.brickReceipt.source,'hard-brick');assert.equal(r.brickReceipt.points,2);
 assert.equal(r.brickReceipt.teamName,'听风堂');assert.equal(r.brick.active,null);
 assert.deepEqual(view().latest,r.brickReceipt);assert.deepEqual(palm().record,record);
 assert.deepEqual(store.getKungFu(owner,p.context).training,legacy);
 assert.deepEqual(p.profile(),profile);
});

test('三个独立额度 · 捐款十点，轻功两次各五，硬功按 2、2、0，总贡献 24',t=>{
 const x=brickTrial(t),{owner,create,view,palm,db,finish,start,send,growth}=x;
 create();assert.equal(donate(x).dailyContribution,10);
 const prior=()=>db.prepare('SELECT * FROM team_growth_contribution_days WHERE account=?').all(owner);
 const donated=prior(),light=send(start('summit'));
 const checkpoint=jump(x);assert.equal(checkpoint.result.summit.active.zone,1);
 const first=finish();
 assert.equal(first.brickReceipt.points,2);assert.equal(first.brick.member.total,12);
 assert.deepEqual(send(checkpoint.body).summitReceipt,checkpoint.result.summitReceipt);
 assert.deepEqual(send(x.form('summitCheck',{requestId:light.summitReceipt.requestId})).summitReceipt,light.summitReceipt);
 jump(x);assert.equal(jump(x).result.summitReceipt.points,5);
 const second=finish();assert.equal(second.brickReceipt.points,2);
 assert.equal(second.brick.lightDaily,5);assert.equal(second.brick.today.points,4);
 send(start('summit'));jump(x);jump(x);assert.equal(jump(x).result.summitReceipt.points,5);
 const last=finish();assert.equal(last.brickReceipt.result,'full');assert.equal(last.brickReceipt.points,0);
 assert.deepEqual({...view().today},{finished:3,points:4});
 assert.equal(view().lightDaily,10);assert.equal(growth().dailyContribution,10);
 assert.equal(growth().contribution,24);assert.equal(view('summit').member.total,24);
 assert.deepEqual(prior(),donated);assert.equal(palm().record,null);
 assert.equal(x.send(x.form('summitCheck',{requestId:last.brickReceipt.requestId})).summitReceipt,null);
});

test('硬功先练满再捐仍各自记账，跨日练习不占第二天额度，旧日期和旧单不能补点',t=>{
 const x=brickTrial(t),{create,finish,tick,now,send,start,advance,view,check}=x;
 create();finish();const r=finish().brickReceipt;
 assert.equal(view().member.daily,0);assert.equal(donate(x).contribution,14);
 tick(Date.parse('2026-12-10T23:59:58+08:00')-now());
 const b=start();send(b);advance();advance();tick(3000);
 const f=advance();assert.equal(f.brickReceipt.result,'midnight');
 assert.deepEqual({...f.brick.today},{finished:1,points:0});
 assert.equal(f.brick.member.daily,0);assert.equal(f.brick.member.total,14);
 assert.throws(()=>send({...start(),day:b.day}),err('STALE'));
 assert.deepEqual(check(r).brickReceipt,r);assert.equal(check(r).brick.today.points,0);
 assert.equal(finish().brickReceipt.dailyAfter,2);assert.equal(view().member.total,16);
});

test('开始前未入堂、途中入堂或同毫秒退堂重入不补领，重入也不会刷新个人日限',t=>{
 const x=brickTrial(t),{other,owner,store,join,create,finish,start,send,advance,view}=x;
 assert.equal(finish().brickReceipt.result,'practice');assert.equal(view().member,null);
 create(other);send(start());advance();join();advance();
 assert.equal(advance().brickReceipt.result,'practice');
 send(start());advance();store.teamAction(owner,{action:'leave'});join();advance();
 assert.equal(advance().brickReceipt.result,'membership');assert.equal(view().member.total,0);
 finish();finish();assert.equal(view().today.points,4);
 store.teamAction(owner,{action:'leave'});join();
 assert.equal(finish().brickReceipt.result,'full');assert.equal(view().member.total,0);
 const leader=x.player('荷叶','9');create(leader,'青荷堂');
 store.teamAction(owner,{action:'leave'});join(leader);
 assert.equal(view().member.name,'青荷堂');assert.equal(finish().brickReceipt.points,0);
});

test('登录和换站 · 原转盘随会话失效，重登本人能接上同局，异站只能查原单或明确放弃',t=>{
 const x=brickTrial(t),{owner,actors,p,create,store,now,filename,send,start,stage,advance,view,check,cancel}=x;
 create();
 const stale=start(),oldContext=p.context;
 p.context=store.createSession(owner);actors.get(owner).sessionId=p.context.sessionId;
 assert.throws(()=>store.ironPalmAction(owner,stale,oldContext),{code:'PALM_ROOM'});
 assert.throws(()=>send(stale),err('STALE'));
 send(start());const one=advance().brickReceipt,b=stage();
 p.context=store.createSession(owner);actors.get(owner).sessionId=p.context.sessionId;
 const again=createStore({filename,now,getLiveActor:a=>actors.get(a)});
 try{
  const r=again.ironPalmAction(owner,x.form('brickView'),p.context);
  assert.equal(r.brick.active.zone,1);assert.equal(r.brick.active.runId,one.runId);
  const c=again.ironPalmAction(owner,b,p.context);assert.equal(c.brick.active.zone,2);
 }finally{again.close();}
 p.visit('9',2);actors.get(owner).sessionId=p.context.sessionId;
 const back=check(one);
 assert.equal(back.brick.server,2);assert.deepEqual(back.brickReceipt,one);
 assert.throws(()=>advance(),err('STATION'));assert.equal(view().active.server,1);
 const q=cancel();assert.throws(()=>send({...q,confirmed:false}),err('FIELDS'));
 assert.equal(send(q).brickReceipt.result,'quit');send(start());
 assert.throws(()=>send({...q,requestId:randomUUID()}),err('STALE'));
 assert.equal(send(q).brick.active.server,2);assert.equal(view().finished,0);
});

test('现场接口拒绝未登录、访客、他人、无效转盘、偏掌或把旧铁砂掌整单当作三次命中',async t=>{
 const x=brickTrial(t),{create,owner,p,other,actors,view,form,start,send,stage,advance}=x;create();
 const post=await activityApi(t,x),request=(body,player=p)=>post(player,'iron-palm/action',body);
 const a=start();
 assert.equal((await request(a,null)).status,401);
 assert.equal((await request(a,other)).status,409);
 for(const patch of [{turns:[]},{turns:[...a.turns,-1]},{ticket:'x'},{turns:[0]},{serial:'0'},{credited:2},{hits:[]}]){
  assert.equal((await request({...a,...patch})).status,400);
 }
 const opening=await request(a);assert.equal(opening.status,200);
 assert.throws(()=>send({...a,requestId:randomUUID()}),err('STALE'));
 const b=stage();
 for(const patch of [{runId:''},{zone:3},{zone:-1},{point:[0,0]},{point:[480,0]},{point:[1,244]},
   {point:[0.5,1]},{point:['0',1]},{point:[0,0,0]},{pattern:'x'},{finished:true},{points:2},{moves:[]},{day:a.day}]){
  assert.equal((await request({...b,...patch})).status,400);
 }
 assert.throws(()=>send({...b,zone:2}),err('STALE'));
 assert.equal((await request(b)).brick.active.zone,1);
 const read=await request({...form('brickCheck',{requestId:b.requestId}),owner:other.account},other);
 assert.equal(read.brickReceipt,null);assert.equal(read.brick.active,null);
 actors.get(owner).owner=other.account;assert.throws(()=>advance(),{code:'PALM_ROOM'});
 p.visit('9');actors.get(owner).teamId=1;assert.throws(()=>view(),{code:'PALM_ROOM'});
 p.visit('1');assert.throws(()=>view(),{code:'PALM_ROOM'});
});

test('最后一块 · 落账失败整体回滚，查单不会重放，双击、改落点、并发重提不会多记',t=>{
 const x=brickTrial(t),{db,owner,p,send,create,advance,start,stage,view,check,pause}=x;
 create();send(start());advance();advance();const b=stage();
 db.exec("CREATE TRIGGER blocked BEFORE INSERT ON kung_fu_brick_orders BEGIN SELECT RAISE(ABORT,'order aborted'); END;");
 assert.throws(()=>send(b),/order aborted/);db.exec('DROP TRIGGER blocked');
 assert.equal(view().active.zone,2);assert.equal(view().member.total,0);
 assert.equal(check(b).brickReceipt,null);assert.deepEqual({...view().today},{finished:0,points:0});
 pause(true);assert.throws(()=>send(b),err('PAUSED'));pause(false);
 const once=send(b);assert.equal(once.brickReceipt.points,2);
 assert.deepEqual(send(b).brickReceipt,once.brickReceipt);
 assert.throws(()=>send({...b,point:[b.point[0]+1,b.point[1]]}),err('CONFLICT'));
 assert.throws(()=>send({...b,requestId:randomUUID()}),err('STALE'));
 assert.equal(db.prepare('SELECT count(*) n FROM kung_fu_brick_orders WHERE account=?').get(owner).n,4);
 p.visit('9',2);assert.equal(check(b).brick.member.total,2);
 assert.deepEqual(check(b).brickReceipt,once.brickReceipt);
 assert.equal(send(b).replayed,true);assert.equal(view().member.total,2);
});
