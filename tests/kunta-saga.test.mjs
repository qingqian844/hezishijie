import test from 'node:test';
import assert from 'node:assert/strict';
import {play,WIDTH} from '../public/legacy/canvas/island/board.mjs';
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

function fourth(f){
 third(f);const {p,goal,start,claim,make,act}=f;
 start(4);p.visit('matou');
 const {chart}=goal(4);
 act({...make(4,'sailSaga'),chart,moves:solution(chart)});
 p.visit('1');claim(4);
}
const windInput=(r,answer=999)=>({action:'windAnswer',roundId:r.id,step:r.step,answer});
function solveWind(expression){
 const [a,op,b]=expression.split(' '),x=Number(a),y=Number(b);
 return ({'+':x+y,'−':x-y,'×':x*y,'÷':x/y})[op];
}
function windFixture(t){
 const f=fixture(t),{p,a,store,goal,tick,now}=f;
 fourth(f);
 assert.deepEqual([goal(5),goal(6)].map(s=>[s.status,s.after]),[['available',4],['available',4]]);
 p.visit('6');store.claimGift(a,'guard');store.updateProfile(a,{outfit:{hat:'guard'}});p.visit('oasis');
 const post=b=>store.oasisAction(a,b,p.context).wind;
 const begin=()=>post({action:'startWind',requestId:randomUUID()}).round;
 const at=stamp=>tick(Date.parse('2026-12-10T'+stamp+'+08:00')-now());
 return {...f,post,begin,at};
}
test('巧借东风 · 同一秒先开的一局和六坑旧货不计，戴卫士另开才算，落败也可交付',t=>{
 const {p,a,store,goal,start,claim,post,begin,at}=windFixture(t);
 at('18:00:00');let r=begin();assert.equal(r.counts,false);
 start(5);assert.equal(begin().id,r.id);
 for(let i=0;i<3;i++)r=post(windInput(r)).round;
 assert.deepEqual(r.result,{reason:'lost',credited:false});assert.equal(goal(5).status,'active');
 const ordinary=store.oasisAction(a,{action:'start',requestId:randomUUID()},p.context);
 assert.ok(ordinary.round);assert.equal(ordinary.wind.round.result.credited,false);
 const before=p.profile();r=begin();assert.equal(r.counts,true);
 for(let i=0;i<3;i++)r=post(windInput(r)).round;
 assert.deepEqual(r.result,{reason:'lost',credited:true});
 assert.equal(goal(5).status,'ready');assert.equal(goal(6).status,'available');
 assert.deepEqual(p.profile(),before);claim(5);assert.equal(p.profile().coins,before.coins+90);
 assert.equal(goal(5).status,'claimed');assert.throws(()=>claim(5));
});
test('巧借东风 · 练习到点结束、摘帽退场与换服换题，18:59 开局可在 19 点后完成',t=>{
 const {store,p,a,post,begin,at,start,goal,db}=windFixture(t);
 start(5);at('16:59:59');let r=begin();assert.equal(r.counts,false);assert.equal(r.official,false);
 at('17:00:00');assert.equal(post(windInput(r)).round.result.reason,'expired');
 r=begin();assert.equal(r.counts,false);assert.equal(r.official,true);
 at('18:00:00');assert.equal(post(windInput(r)).round.result.reason,'expired');
 r=begin();assert.equal(r.counts,true);store.updateProfile(a,{outfit:{hat:'default'}});
 assert.throws(()=>post(windInput(r)),{code:'OASIS_GUARD'});
 store.updateProfile(a,{outfit:{hat:'guard'}});assert.throws(()=>post(windInput(r)),{code:'OASIS_WIND'});
 r=begin();p.visit('oasis',2);assert.throws(()=>post(windInput(r)),{code:'OASIS_WIND'});
 r=begin();assert.equal(post({action:'leaveWind',roundId:r.id,step:0}).round,null);assert.equal(goal(5).status,'active');
 at('18:59:59');r=begin();assert.ok(r.counts);
 for(const patch of [{step:-1},{step:0,player:3},{answer:'1'},{answer:null},{answer:2.5},{answer:1000}])
  assert.throws(()=>post({...windInput(r),...patch}),{code:'OASIS_ACTION'});
 assert.ok(!('answer' in r));const first=windInput(r,solveWind(r.expression));r=post(first).round;
 assert.deepEqual(post(first).round,r);assert.equal(r.monster,4);assert.equal(r.player,3);
 assert.throws(()=>post({...first,answer:999}),{code:'OASIS_STEP'});
 at('19:00:00');const before=p.profile();
 while(r.monster>1)r=post(windInput(r,solveWind(r.expression))).round;
 const last=windInput(r,solveWind(r.expression));
 db.exec("CREATE TRIGGER stop_wind BEFORE UPDATE ON oasis_wind BEGIN SELECT raise(ABORT,'clock stopped'); END");
 assert.throws(()=>post(last),/clock stopped/);assert.equal(goal(5).status,'active');
 db.exec('DROP TRIGGER stop_wind');const done=post(last);
 assert.equal(done.open,false);assert.deepEqual(done.round.result,{reason:'won',credited:true,stone:'received'});
 assert.deepEqual(post(last).round,done.round);assert.equal(goal(5).status,'ready');
 const after=p.profile();assert.equal(after.revision,before.revision+1);
 before.inventory.items.push(['回天石','12126',3]);assert.deepEqual(after,{...before,revision:after.revision});
 assert.equal(begin().counts,false);
});
test('火烧赤壁 · 与东风并行，接取前的命中、离场、站旁观战均不计，实际命中同场击败才推进',t=>{
 const f=fixture(t),{p,a,user,store,goal,tick,start,claim}=f;fourth(f);
 const ally=user('海岛小将');
 const act=(who,action,extras={})=>store.worldBattleAction(who.account,{action,requestId:randomUUID(),...extras});
 for(const who of [p,ally]){
  who.visit('stonehenge');act(who,'camp-choose',{camp:'konglong'});who.visit('volcano');
  for(const weapon of ['icebomb','fireball'])for(let k=0;k<5;k++)act(who,'boss-supply',{weapon});
 }
 const begin=()=>{const id=act(ally,'boss-start').worldBattles.boss.id;tick(5000);store.sweepWorldBattles();return id;};
 const fire=(who,bossId)=>{
  const phase=store.getWorldBattles(who.account).worldBattles.boss.phase;
  const body={action:'boss-hit',bossId,weapon:phase==='fire'?'icebomb':'fireball',requestId:randomUUID()};
  store.worldBattleAction(who.account,body);tick(620);return body;
 };
 const win=(id,hits)=>{for(let i=0;i<hits;i++)fire(ally,id);tick(305000);store.sweepWorldBattles();};
 let id=begin();fire(p,id);p.visit('1');start(6);p.visit('volcano');
 win(id,11);assert.equal(goal(6).status,'active');
 id=begin();fire(p,id);p.visit('1');win(id,11);p.visit('volcano');
 assert.equal(goal(6).status,'active');
 id=begin();win(id,12);assert.equal(goal(6).status,'active');
 id=begin();const shot=fire(p,id);assert.equal(store.worldBattleAction(a,shot).replayed,true);
 assert.equal(goal(6).status,'active');win(id,11);
 assert.equal(goal(6).status,'ready');assert.equal(goal(5).status,'available');
 assert.equal(store.getSaga(ally.account).steps[5].status,'locked');
 assert.throws(()=>claim(6));p.visit('1');const coins=p.profile().coins;claim(6);
 assert.equal(p.profile().coins,coins+90);assert.throws(()=>claim(6));
});

function sixth(f){
 fourth(f);
 const {p,a,store,tick,start,claim,goal}=f;
 const post=(action,body)=>store.worldBattleAction(a,{action,requestId:randomUUID(),...body});
 assert.throws(()=>start(7),/火烧赤壁/);start(6);
 p.visit('stonehenge');post('camp-choose',{camp:'konglong'});p.visit('volcano');
 for(let i=0;i<3;i++)post('boss-supply',{weapon:'fireball'});
 const bossId=post('boss-start').worldBattles.boss.id;
 tick(5000);store.sweepWorldBattles();
 for(let i=0;i<12;i++){post('boss-hit',{bossId,weapon:'fireball'});tick(620);}
 p.visit('1');claim(6);
 assert.equal(goal(5).status,'available');assert.equal(goal(7).status,'available');
}
test('水淹七军 · 火烧赤壁后可独立接取，场外、错服、半程和离场返回不能领，完整零分局按一次结算',t=>{
 const f=fixture(t),{p,a,store,start,claim,goal,tick,make,act}=f;sixth(f);
 const open=()=>{const r=store.startReward(a,'rainmaking');tick(r.minDurationMs+1000);return r.ticket;};
 const end=(ticket,after=150000)=>{tick(after);return store.claimReward(a,ticket,0);};
 p.visit('7');const old=open();p.visit('1');start(7);
 assert.throws(()=>start(8),/水淹七军/);
 p.visit('7');assert.equal(end(old).sagaStage,undefined);
 p.visit('1');const elsewhere=open();p.visit('7');end(elsewhere);
 end(open(),0);
 const away=open();p.visit('1');p.visit('7');end(away);
 const other=open();p.visit('7',2);p.visit('7');end(other);
 assert.equal(goal(7).status,'active');
 const ticket=open();p.visit('7');const r=end(ticket);
 assert.equal(r.sagaStage,7);assert.equal(goal(7).status,'ready');assert.equal(r.reward.coins,0);
 assert.throws(()=>end(ticket));assert.throws(()=>claim(7));
 p.visit('1');const before=p.profile().coins,id=make(7,'claimSaga'),{sagaReceipt:x}=act(id);
 assert.deepEqual([x.stage,x.xpAdded,x.coins,x.feathers],[7,35,100,30]);
 assert.equal(act(id).replayed,true);assert.equal(p.profile().coins,before+100);
 assert.equal(goal(8).status,'available');assert.equal(goal(5).status,'available');
});
function seventh(f){
 sixth(f);
 const {p,a,store,start,claim,tick}=f;
 start(7);p.visit('7');const r=store.startReward(a,'rainmaking');tick(180100);
 store.claimReward(a,r.ticket,300);p.visit('1');claim(7);
}
function bird(f){
 const {store,a,p}=f;
 const submit=body=>store.islandAction(a,body,p.context);
 const begin=()=>{
  const {island,receipt}=submit({action:'start',game:'bird',boost:false,requestId:randomUUID()});
  return {round:receipt.round,board:island.games.find(g=>g.key==='bird').saved.board};
 };
 const finish=({round,board},win=false)=>{
  const moves=[];
  if(win){
   for(let i=0;i<3;i++){
    const [a,b=a]=play(board,moves).left;if(a===undefined)break;
    moves.push(a-a%WIDTH+b%WIDTH);
   }
  }else{
   const miss=(board.marks[0]+WIDTH+1)%20;
   while(!play(board,moves).over)moves.push(miss);
  }
  return {action:'finish',game:'bird',round,moves,requestId:randomUUID()};
 };
 return {submit,begin,finish};
}
test('败走麦城 · 不计接取前的存盘和跨服结算，半局不记，接取后的新局可在原服续玩，失败也可交接',t=>{
 const f=fixture(t),{p,start,claim,goal,db,a,make,act}=f;seventh(f);
 const {submit,begin,finish}=bird(f);
 p.visit('forest');const old=finish(begin(),true);
 p.visit('1');start(8);
 p.visit('forest');assert.equal(submit(old).receipt.sagaStage,undefined);
 const other=finish(begin());p.visit('forest',2);
 assert.equal(submit(other).receipt.sagaStage,undefined);
 p.visit('forest');const body=finish(begin());
 assert.throws(()=>submit({...body,moves:[],requestId:randomUUID()}));
 assert.equal(goal(8).status,'active');
 p.visit('beach');assert.throws(()=>submit(body));
 p.visit('forest');
 db.exec("CREATE TRIGGER stop_bird BEFORE INSERT ON island_receipts BEGIN SELECT raise(ABORT,'rollback bird'); END");
 assert.throws(()=>submit(body),/rollback bird/);assert.equal(goal(8).status,'active');
 db.exec('DROP TRIGGER stop_bird');
 const {receipt:r}=submit(body);assert.equal(r.won,false);assert.equal(r.sagaStage,8);
 assert.equal(submit(body).replayed,true);assert.equal(goal(8).status,'ready');
 assert.equal(db.prepare('SELECT count(*) n FROM kunta_saga_rounds WHERE account=? AND stage=8').get(a).n,0);
 assert.throws(()=>claim(8));p.visit('1');const n=p.profile().coins,id=make(8,'claimSaga');
 act(id);assert.equal(act(id).replayed,true);assert.throws(()=>claim(8));
 assert.equal(p.profile().coins,n+110);assert.equal(goal(8).status,'claimed');
});
test('败走麦城 · 捕鸟胜利原有掉落不丢，重复游戏不刷新达成回执',t=>{
 const f=fixture(t),{p,start,claim,goal}=f;seventh(f);start(8);
 const {submit,begin,finish}=bird(f);p.visit('forest');
 const win=submit(finish(begin(),true)).receipt;
 assert.equal(win.won,true);assert.ok(win.rewards.length);assert.equal(win.sagaStage,8);
 assert.equal(submit(finish(begin())).receipt.sagaStage,undefined);
 p.visit('1');claim(8);assert.equal(goal(8).status,'claimed');
});
