import test from 'node:test';
import assert from 'node:assert/strict';
import {charts,sail} from '../public/legacy/canvas/yinwei/straw-rules.mjs';
import {randomUUID} from 'node:crypto';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';

function fixture(t){
 const x=sceneActivity(t,{getPresence:a=>{
  const {scene,server}=store.getProfile(a);return {online:true,authenticated:true,scene,server};
 }}),{store,db}=x;
 const user=name=>{
  const p=x.player(name,'midao');
  store.yinweiMissionAction(p.account,{action:'guard',missionId:1});
  store.kuntaAction(p.account,{action:'enroll',expectedRevision:0,requestId:randomUUID()},p.context);
  return p;
 };
 const p=user('旅途少年'),a=p.account;
 const read=()=>store.getSaga(a),goal=id=>read().steps.find(s=>s.id===id),me=()=>store.getKunta(a).kunta;
 const make=(stage,action='startSaga')=>({stage,action,expectedRevision:me().revision,scene:p.profile().scene,server:p.profile().server,requestId:randomUUID()});
 const act=(body,ctx=p.context)=>store.kuntaAction(a,body,ctx);
 const start=id=>act(make(id)),claim=id=>act(make(id,'claimSaga'));
 const invite=(who,target)=>store.requestFriend(who.account,target.account).request.id;
 const befriend=other=>store.respondFriend(other.account,invite(p,other),'accept');
 const fight=rival=>{
  const {day,venue}=store.getSparring(a,{target:rival.account}).visit;
  return act({action:'spar',mode:'challenge',server:1,day,target:rival.account,opponent:rival.account,
   opponentRevision:venue.kunta.revision,expectedRevision:me().revision,requestId:randomUUID()});
 };
 const first=()=>{
  p.visit('ranch');start(1);const b=user('参天树'),c=user('桃花雨');
  befriend(b);befriend(c);claim(1);
  return {b,c};
 };
 const second=()=>{
  const {b}=first();p.visit('midao');start(2);
  p.visit('meditationRoom');fight(b);p.visit('midao');claim(2);
 };
 p.visit('ranch');
 return {...x,p,a,user,read,goal,me,make,act,start,claim,invite,befriend,fight,first,second};
}
test('三国体验 · 领取前的申请、旧好友重加、拒绝和同意重传都不能凑人数',t=>{
 const {store,p,a,user,read,goal,me,act,start,make,invite,befriend,claim,db}=fixture(t);
 const b=user('旧友'),c=user('等待中'),d=user('新朋友'),e=user('新伙伴');
 const initial=p.profile(),old=me();
 befriend(b);const pending=invite(p,c);
 assert.equal(goal(1).status,'available');assert.equal(goal(2).status,'locked');
 const first=make(1);act(first);assert.equal(act(first).replayed,true);
 assert.equal(goal(1).status,'active');assert.throws(()=>start(1));assert.throws(()=>claim(1));
 store.respondFriend(c.account,pending,'accept');store.removeFriend(a,b.account);befriend(b);
 store.respondFriend(e.account,invite(p,e),'reject');assert.equal(goal(1).count,0);
 const id=invite(p,d);store.respondFriend(d.account,id,'accept');store.respondFriend(d.account,id,'accept');
 store.removeFriend(a,d.account);befriend(d);assert.equal(goal(1).count,1);
 befriend(e);assert.equal(goal(1).count,2);assert.equal(goal(1).status,'ready');
 assert.equal(p.profile().coins,initial.coins);assert.equal(me().totalXp,old.totalXp);
 p.visit('1');assert.throws(()=>claim(1));p.visit('ranch');
 const body=make(1,'claimSaga'),got=act(body);
 assert.equal(got.saga.steps[0].status,'claimed');assert.equal(got.saga.steps[1].status,'available');
 assert.equal(p.profile().coins,initial.coins+goal(1).coins);assert.equal(me().totalXp,old.totalXp+goal(1).xp);
 const bag=p.profile().inventory.items,prize=goal(1).feathers;
 assert.equal(bag.find(i=>i[1]==='feather')[3],(initial.inventory.items.find(i=>i[1]==='feather')?.[3]??0)+prize);
 assert.equal(prize,5);
 const after=[p.profile(),me(),read()];assert.equal(act(body).replayed,true);
 assert.throws(()=>claim(1));assert.deepEqual([p.profile(),me(),read()],after);
 assert.equal(db.prepare("SELECT count(*) AS n FROM kunta_events WHERE account=? AND source_kind='saga'").get(a).n,1);
 const pub=JSON.stringify(read());for(const peer of [b,c,d,e])assert.ok(!pub.includes(peer.account));
 assert.equal(store.getSaga(d.account).steps[0].status,'available');
});
test('三国体验 · 只认接取后与同级对手的正式切磋，按开场等级判断，不限胜败',t=>{
 const {p,db,first,user,fight,goal,start,claim,me}=fixture(t);
 const {b,c}=first(),rival=user('山里人'),senior=user('高几级');
 p.visit('meditationRoom');fight(c);
 p.visit('midao');start(2);assert.equal(goal(2).count,0);
 db.prepare("UPDATE kunta_state SET data=json_set(data,'$.totalXp',9000) WHERE account=?").run(senior.account);
 p.visit('meditationRoom');fight(senior);assert.equal(goal(2).count,0);
 db.prepare("UPDATE kunta_state SET data=json_set(data,'$.totalXp',?) WHERE account=?").run(me().totalXp,rival.account);
 const answer=fight(rival);assert.equal(answer.sparring.me.level,answer.sparring.enemy.level);
 assert.equal(goal(2).status,'ready');assert.throws(()=>claim(2));assert.equal(goal(3).status,'locked');
 p.visit('midao');claim(2);assert.equal(goal(3).status,'available');
 assert.notEqual(rival.account,b.account);
});
test('三国体验 · 赛特的魔球须新局在金字塔开局和结算，原有票据和越场不能推进',t=>{
 const {p,a,store,goal,second,start,claim,tick}=fixture(t);
 second();
 const open=()=>{const r=store.startReward(a,'zuma');tick(r.minDurationMs+1200);return r.ticket;};
 const play=ticket=>store.claimReward(a,ticket,0);
 p.visit('pyramid');const old=open();p.visit('1');start(3);
 p.visit('pyramid');play(old);assert.equal(goal(3).count,0);
 p.visit('1');const wrong=open();p.visit('pyramid');play(wrong);assert.equal(goal(3).count,0);
 const leave=open();p.visit('6');play(leave);assert.equal(goal(3).count,0);
 p.visit('pyramid');const other=open();p.visit('pyramid',2);play(other);assert.equal(goal(3).count,0);
 p.visit('pyramid');const right=open();assert.equal(goal(3).status,'active');play(right);
 assert.equal(goal(3).status,'ready');assert.throws(()=>play(right));
 p.visit('1');claim(3);assert.equal(goal(3).status,'claimed');
});
test('三国体验 · 领取中断整笔回滚，复试不重发',t=>{
 const {p,a,db,user,befriend,make,act,start,goal,read,me}=fixture(t);
 start(1);befriend(user('红叶'));befriend(user('青苔'));
 const before=[p.profile(),me(),read()],request=make(1,'claimSaga');
 db.exec("CREATE TRIGGER block_saga BEFORE INSERT ON kunta_events WHEN NEW.source_kind='saga' BEGIN SELECT raise(ABORT,'stop grant'); END");
 assert.throws(()=>act(request),/stop grant/);assert.deepEqual([p.profile(),me(),read()],before);
 db.exec('DROP TRIGGER block_saga');act(request);
 assert.equal(goal(1).status,'claimed');assert.equal(me().account,a);
});
test('三国体验 · 任务只读预览、登记、房间、会话、奖励字段与版本校验',async t=>{
 const f=fixture(t),{store,p,user,read,me,make,act,player}=f;
 const req=await activityApi(t,f),other=user('旁观者'),newbie=player('新来的','ranch');
 assert.equal((await req(null,'kunta/saga')).status,401);
 assert.equal((await req(p,'kunta/saga?account=1')).status,400);
 assert.equal((await req(newbie,'kunta/saga')).enrolled,false);
 const open=make(1),before=[p.profile(),me(),read()];
 assert.equal((await req(newbie,'kunta/action',{...open,expectedRevision:0})).status,409);
 for(const patch of [{stage:0},{stage:'1'},{stage:999},{scene:'1'},{server:2},{expectedRevision:77},{xp:100},{count:2},{action:'claimSaga'},{coins:100}])assert.throws(()=>act({...open,...patch}));
 assert.throws(()=>act(open,other.context));assert.deepEqual([p.profile(),me(),read()],before);
 const ok=await req(p,'kunta/action',open);assert.equal(ok.status,200);
 assert.equal(ok.saga.steps[0].status,'active');assert.equal((await req(p,'kunta/action',open)).replayed,true);
 assert.equal(store.getSaga(p.account).steps[0].count,0);assert.throws(()=>act({...open,action:'claimSaga'}),{code:'KUNTA_REQUEST_CONFLICT'});
});

test('三国体验 · 好友正式对战由双方结算推进，未带昆塔装备和离场不计，落败照样达成',t=>{
 const {store,p,a,first,goal,tick,start,claim}=fixture(t);
 const {b}=first();p.visit('midao');start(2);
 p.visit('meditationRoom');b.visit('meditationRoom');
 const send=(actor,input)=>store.yinweiDuelAction(actor,{requestId:randomUUID(),...input});
 function play(version2,exit=false){
  const duelId=send(b.account,{action:'invite',target:a,...(version2?{combatMode:'kunta'}:{})}).duel.id;
  const duel=send(a,{action:'accept',duelId}).duel;
  assert.equal(duel.rulesVersion??1,version2?2:1);tick(3000);
  if(exit){send(b.account,{action:'leave',duelId});return;}
  for(let sequence=1;sequence<=120;sequence++){
   for(const actor of [b.account,a]){
    try{send(actor,{action:'input',duelId,sequence,input:{
     horizontal:actor===a?-1:1,attack:actor!==a,jump:false,skill:null
    }});}catch(err){if(err.code!=='DUEL_FINISHED')throw err;}
   }
   tick(100);const {yinweiDuels:view}=store.getYinweiDuels(a);
   if(!view.current)return view.history.find(d=>d.id===duelId);
  }
  assert.fail('对战尚未结算');
 }
 assert.equal(play(false).status,'completed');assert.equal(goal(2).count,0);
 tick(61000);play(true,true);assert.equal(goal(2).count,0);
 tick(61000);assert.equal(play(true).receipt.outcome,'lost');assert.equal(goal(2).status,'ready');
 assert.equal(store.getSaga(b.account).steps[1].status,'locked');
 p.visit('midao');claim(2);assert.equal(goal(3).status,'available');
});
test('三国体验 · 羽毛数量接近上限不吞奖励，整理后原编号可继续领取',t=>{
 const {p,a,db,start,user,befriend,make,act,goal,me}=fixture(t);
 start(1);befriend(user('南山'));befriend(user('北风'));
 const set=amount=>{
  const profile=p.profile();profile.inventory.items=profile.inventory.items.filter(i=>i[1]!=='feather');
  profile.inventory.items.push(['流星羽毛','feather',3,amount]);
  db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(profile),a);
 };
 set(999996);const before=[p.profile(),me()],body=make(1,'claimSaga');
 assert.throws(()=>act(body),{code:'SAGA_FULL'});
 assert.deepEqual([p.profile(),me()],before);assert.equal(goal(1).status,'ready');
 set(999995);act(body);assert.equal(p.profile().inventory.items.find(i=>i[1]==='feather')[3],1000000);
 assert.equal(goal(1).status,'claimed');
});

function third(f){
 const {p,store,a,tick,second,start,claim}=f;
 second();p.visit('1');start(3);p.visit('pyramid');
 const r=store.startReward(a,'zuma');tick(r.minDurationMs+1200);store.claimReward(a,r.ticket,0);
 p.visit('1');claim(3);
}
function solution(chart){
 for(let i=0;i<64;i++){
  const moves=i.toString(2).padStart(6,'0').replaceAll('0','L').replaceAll('1','R');
  if(sail(chart,moves).win)return moves;
 }
 assert.fail('箭阵无解：'+chart);
}
test('草船借箭 · 全部箭阵均可平稳接齐，任何一步超载或失衡，即使最后凑满也不行',()=>{
 for(let chart=0;chart<charts.length;chart++){
  const moves=solution(chart);
  assert.equal(sail(chart,moves.slice(0,5)).win,false);
  const flip=moves.replace(/./g,v=>v==='L'?'R':'L');
  assert.deepEqual(sail(chart,moves),{left:10,right:10,reason:'',win:true});
  assert.equal(sail(chart,flip).win,true);
  assert.equal(sail(chart,'LLLLLL').win,false);
  assert.equal(sail(chart,'X'),null);
 }
 assert.deepEqual(charts[0],[2,3,4,4,2,5]);
 assert.equal(sail(0,'LRLLRR').win,false);
 for(const bad of [null,{},'0',-1,charts.length,1.1,[]])assert.equal(sail(bad,''),null);
});
test('三国体验 · 码头只接受本阵六步，领前重试、过期回包与回车站领奖不重发',t=>{
 const f=fixture(t),{p,goal,make,act,me,start,claim}=f;
 third(f);assert.equal(goal(4).status,'available');
 p.visit('matou');assert.throws(()=>start(4),{code:'SAGA_ROOM'});
 assert.throws(()=>act({...make(4,'sailSaga'),chart:0,moves:solution(0)}),{code:'SAGA_CHART'});
 p.visit('1');start(4);const {chart}=goal(4),moves=solution(chart),before=p.profile().coins,xp=me().totalXp;
 const sailBody=()=>({...make(4,'sailSaga'),chart,moves});
 assert.throws(()=>act(sailBody()),{code:'SAGA_ROOM'});assert.throws(()=>claim(4));
 p.visit('matou');const right=sailBody(),rev=me().revision;
 for(const patch of [{stage:3},{moves:[]},{chart:{}},{moves:'LL'},{moves:'LRLRRL\n'},{moves:'RRRRRR'},
   {chart:(chart+1)%charts.length},{count:1},{coins:80},{expectedRevision:0},{scene:'1'},{server:2}]){
  assert.throws(()=>act({...right,...patch}));assert.equal(me().revision,rev);assert.equal(goal(4).status,'active');
 }
 assert.equal(act(right).saga.steps[3].status,'ready');assert.equal(act(right).replayed,true);
 assert.throws(()=>act({...right,moves:'RRRRRR'}),{code:'KUNTA_REQUEST_CONFLICT'});
 assert.throws(()=>act(sailBody()),{code:'SAGA_CHART'});
 assert.equal(p.profile().coins,before);assert.equal(me().totalXp,xp);assert.throws(()=>claim(4));
 p.visit('1');const pay=make(4,'claimSaga');act(pay);assert.equal(act(pay).replayed,true);
 assert.equal(p.profile().coins,before+80);assert.equal(me().totalXp,xp+30);
 assert.equal(goal(4).receipt.feathers,10);assert.equal(goal(4).chart,undefined);assert.throws(()=>claim(4));
 p.visit('matou');assert.equal(act(right).saga.steps[3].status,'claimed');assert.equal(p.profile().coins,before+80);
});
