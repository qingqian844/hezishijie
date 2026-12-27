import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';
import {createStore} from '../server/store.mjs';
import {dragonPeriod} from '../server/tuitui-dragon.mjs';
import {body,finishByControls} from './antguard-fixture.mjs';

const day=86400000,period=Date.parse('2026-06-06T00:00:00+08:00');
const url='tuitui/dragon';
const rooms={catchbaozi:'baozipu',digTreasure:'snowMount',mailhelper:'mail',zuma:'pyramid',
  antguard:'termitarium',supperzzle:'coffee2'};
function setup(t,options){
  const x=sceneActivity(t,options),{store,now,tick,player,actors,db}=x;
  tick(period-60000-now());
  const users=[];
  function add(name,scene='pyramid'){
    const user=player(name,scene);
    users.push(user);
    return user;
  }
  const a=add('海风豆'),b=add('竹叶豆');
  function renew(p){
    Object.assign(p.context,store.createSession(p.account));
    const prior=actors.get(p.account);
    actors.set(p.account,{...prior,sessionId:p.context.sessionId});
  }
  const at=time=>{
    tick(time-now());
    for(const p of users)if(p.context.expiresAt<=time+60000)renew(p);
  };
  const read=(p=a)=>store.getDragonTopic(p.account,p.context).dragonTopic;
  const send=(data,p=a)=>store.dragonTopicAction(p.account,data,p.context);
  const card=(v,{action='post',game='zuma'}={})=>({
    action,period:v.period,owner:v.account,scene:v.scene,server:v.server,version:v.version,ticket:v.ticket,
    requestId:randomUUID(),confirmed:true,...(action==='post'?{game,publish:true}:{id:v.entry.id})
  });
  const post=(p=a,game)=>send(card(read(p),{game}),p);
  const back=(p=a,v=read(p))=>send(card(v,{action:'withdraw'}),p);
  const begin=(p,id)=>store.startReward(p.account,id,p.context);
  const finish=(p,entry,score)=>store.claimReward(p.account,entry.ticket,score,p.context);
  function play(p,id,score,station=1){
    p.visit(rooms[id],station);
    const entry=begin(p,id);
    tick(entry.minDurationMs);return finish(p,entry,score);
  }
  const best=(p=a,kind='prize',id='zuma')=>read(p)[kind].games.find(game=>game.id===id);
  const all=table=>db.prepare('SELECT * FROM '+table+' ORDER BY rowid').all();
  const stamp=()=>['dragon_topic_people','dragon_topic_actions','tuitui_badges','dragon_topic_starts',
    'dragon_topic_bests','dragon_topic_finals','score_bests','score_starts','users','reward_tickets'].map(all);
  return {...x,a,b,add,at,renew,read,send,card,post,back,begin,finish,play,best,all,stamp};
}

test('龙舟竞渡 · 北京时间三条期限，发帖即得勋章，可读通知，撤回只下架不重领',t=>{
  const {a,b,at,read,post,send,back,card,store,now,tick,all}=setup(t);
  const next=Date.parse('2027-06-06T00:00:00+08:00');
  assert.deepEqual(dragonPeriod(period),{period,cutoff:period+7*day,end:period+14*day,badgeEnd:period+28*day,next});
  assert.equal(dragonPeriod(next-1).period,period);
  assert.equal(dragonPeriod(next).period,next);
  at(period-1);
  assert.equal(read().next,period);assert.throws(()=>post(),{code:'DRAGON_TOPIC_CLOSED'});
  at(period);
  const before=a.profile(),bread=store.getMoodBread(a.account),old=store.getTuitui(a.account,a.context).tuitui;
  assert.equal(old.badges.length,2);assert.equal(old.dragonBadge.earnedAt,null);
  const v=read(),cmd=card(v,{game:'catchbaozi'});
  assert.equal(v.current,period);assert.equal(v.enteredAt,null);assert.equal(v.entry,null);
  assert.equal(v.prize.final,false);assert.equal(v.league.final,false);
  const first=send(cmd),{receipt:r,dragonTopic:after}=first;
  assert.equal(first.replayed,false);assert.equal(r.awarded,true);
  assert.deepEqual(r,{topic:53767,action:'post',version:0,id:after.entry.id,server:1,scene:'pyramid',
    requestId:cmd.requestId,period,at:period,awarded:true});
  assert.equal(after.version,1);assert.equal(after.enteredAt,period);assert.equal(after.entry.submitted,period);
  assert.deepEqual(after.badge,{badge:'dragon',name:'龙舟竞渡',version:1,earnedAt:period,readAt:null});
  const shelf=()=>store.getTuitui(a.account,a.context).tuitui;
  assert.deepEqual(shelf().dragonBadge,after.badge);assert.deepEqual(shelf().badges,old.badges);
  assert.deepEqual(read(b).feed.map(row=>({...row})),[{game:'catchbaozi',submitted:period}]);
  assert.deepEqual(read().feed,[]);assert.equal(read(b).badge.earnedAt,null);
  assert.deepEqual(send(cmd),{...first,replayed:true});
  assert.throws(()=>post(),{code:'DRAGON_TOPIC_EXISTS'});
  const mark={owner:a.account,action:'read',badge:'dragon',version:1,server:1,confirmed:true,requestId:randomUUID()};
  const use=body=>store.tuituiAction(a.account,body,a.context);
  for(const patch of [{action:'forget'},{action:'post',text:'报名'},{action:'photo',pixels:'aaaa'}])
    assert.throws(()=>use({...mark,...patch}),{code:'TUITUI_FORM'});
  tick(100);
  const acknowledged=use(mark);
  assert.equal(acknowledged.tuitui.dragonBadge.version,2);
  assert.equal(read().badge.readAt,now());assert.equal(use(mark).replayed,true);
  assert.equal(read().ticket,after.ticket);
  const removed=back();
  assert.equal(removed.receipt.awarded,false);assert.equal(removed.receipt.id,r.id);
  assert.equal(read().entry,null);assert.equal(read().version,2);assert.equal(read().enteredAt,period);
  assert.equal(send(cmd).dragonTopic.entry,null);assert.deepEqual(read(b).feed,[]);
  assert.equal(all('dragon_topic_people')[0].game,null);
  assert.ok(!JSON.stringify(all('dragon_topic_actions')).includes('catchbaozi'));
  const repost=post(a,'mailhelper');assert.equal(repost.receipt.awarded,false);
  assert.notEqual(repost.receipt.id,r.id);assert.equal(read().version,3);
  assert.equal(read().enteredAt,period);assert.equal(read().badge.version,2);
  assert.equal(all('tuitui_badges').length,1);assert.equal(all('dragon_topic_actions').length,3);
  assert.deepEqual(a.profile(),before);assert.deepEqual(store.getMoodBread(a.account),{...bread,serverTime:now()});
});

test('端午六项 · 五种原票和灭蚁引擎终局各自结算，原奖励、风云榜、任务和勋章分开',t=>{
  const x=setup(t),{a,at,post,read,play,store,all,db,tick}=x;
  at(period);post(a,'catchbaozi');
  for(const [game,score,coins] of [['catchbaozi',8,8],['digTreasure',1200,12],['mailhelper',5,0],
      ['zuma',60,3],['supperzzle',15,15]]){
    const r=play(a,game,score);
    assert.equal(r.reward.coins,coins);
    if(game==='digTreasure')assert.equal(r.reward.items[0].id,'12099');
    const sport=x.best(a,'league',game);
    assert.deepEqual(sport,{id:game,place:1,points:10,score});
    assert.deepEqual(x.best(a,'prize',game),sport);
  }
  assert.equal(read().prize.total,50);
  a.visit('termitarium');
  const action=cmd=>store.antguardAction(a.account,cmd,a.context);
  const start=body('start'),{runId}=action(start).operation;
  assert.equal(action(start).replayed,true);
  const controls={store,advance:tick,one:(q,...args)=>db.prepare(q).get(...args)};
  const result=finishByControls(controls,a.account,a.context,runId,()=>0).operation;
  assert.equal(read().league.total,50);assert.ok(result.score>0);
  const final=body('settle',{runId}),first=action(final);
  assert.equal(first.operation.score,result.score);assert.equal(action(final).replayed,true);
  const v=read();
  for(const set of [v.prize,v.league]){
    assert.equal(set.total,60);assert.equal(set.place,1);assert.deepEqual(set.top,[{place:1,total:60,mine:true}]);
    assert.deepEqual(set.games.map(r=>r.id),Object.keys(rooms));
    assert.deepEqual(set.games.map(r=>r.score),[8,1200,5,60,result.score,15]);
  }
  assert.equal(all('dragon_topic_bests').length,12);assert.equal(all('dragon_topic_starts').length,0);
  assert.equal(all('score_bests').length,6);assert.equal(all('sports_wings').length,0);
  assert.equal(all('tuitui_badges').length,1);
  const normal=store.getScoreboard(a.account,a.context);
  assert.equal(normal.games.length,7);
  assert.deepEqual(normal.games.map(g=>g.best?.score??null),[8,1200,5,60,result.score,15,null]);
  assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[]);
});

test('端午六项 · 报名前同毫秒开局不追计，终身最高不替代本期，换站另开只保留一项最佳',t=>{
  const {a,at,post,read,begin,finish,tick,play,best,store,all,back}=setup(t);
  at(period);
  const earlier=begin(a,'zuma');post();
  tick(earlier.minDurationMs);finish(a,earlier,500);
  assert.equal(best().score,null);assert.equal(read().prize.place,null);
  const regular=()=>store.getScoreboard(a.account,a.context).games.find(r=>r.id==='zuma').best;
  play(a,'zuma',60);assert.equal(best().score,60);assert.equal(regular().score,500);
  const when=all('dragon_topic_bests')[0].settled_at;
  play(a,'zuma',50);play(a,'zuma',60);
  assert.equal(all('dragon_topic_bests')[0].settled_at,when);
  back();play(a,'zuma',320,20);
  assert.equal(regular().score,320);assert.equal(best().score,320);
  assert.equal(all('dragon_topic_bests').length,2);assert.ok(all('dragon_topic_bests').every(r=>r.server===20));
  play(a,'zuma',0);assert.equal(regular().score,500);assert.equal(best().score,320);
  assert.equal(read().entry,null);assert.equal(read().enteredAt,period);
  const open=begin(a,'zuma');tick(1000);const renewed=begin(a,'zuma');
  tick(renewed.minDurationMs);assert.throws(()=>finish(a,open,900),{code:'TICKET_NOT_FOUND'});
  finish(a,renewed,360);assert.equal(best().score,360);
  assert.throws(()=>finish(a,renewed,360),{code:'TICKET_USED'});
  assert.equal(all('dragon_topic_starts').length,0);
});

test('端午六项 · 过期、离场、换人、换站、切会话或成绩为零不计，非六项仍走原局',t=>{
  const {a,at,post,actors,all,tick,read,begin,finish,renew,store}=setup(t);
  at(period);post();
  const reset=()=>a.visit('pyramid');
  for(const mode of ['before','hop','station','offline','login','owner','team','empty']){
    reset();if(mode==='before')a.visit('mail');
    const r=begin(a,'zuma');tick(r.minDurationMs);
    if(mode==='before')reset();
    if(mode==='hop'){a.visit('mail');reset();}
    if(mode==='station'){a.visit('pyramid',2);reset();}
    if(mode==='offline')actors.delete(a.account);
    if(mode==='login')renew(a);
    if(mode==='owner')actors.get(a.account).owner='2222222';
    if(mode==='team')actors.get(a.account).teamId=12;
    finish(a,r,mode==='empty'?0:100);reset();
    assert.equal(read().prize.place,null,mode);assert.equal(all('dragon_topic_starts').length,0,mode);
  }
  const expired=begin(a,'zuma');tick(3600000);
  assert.throws(()=>finish(a,expired,80),{code:'TICKET_EXPIRED'});
  for(const [id,scene] of [['dumplings','baozipu'],['jiaozi','nongshe'],['tetris','gamehall'],['rainmaking','7']]){
    a.visit(scene);const s=begin(a,id);tick(s.minDurationMs);finish(a,s,20);
  }
  assert.equal(all('dragon_topic_bests').length,0);
  assert.equal(all('dragon_topic_starts').length,0);
  assert.equal(store.getScoreboard(a.account,a.context).games.find(x=>x.id==='jiaozi').best.score,20);
  reset();
  const offline=store.startReward(a.account,'zuma');tick(offline.minDurationMs);finish(a,offline,120);
  assert.equal(read().prize.total,0);
  const good=begin(a,'zuma');store.savePosition(a.account,{x:73});tick(good.minDurationMs);
  finish(a,good,100);assert.equal(read().league.total,10);
});

test('端午积分 · 原票产生 38、30、26，前三与全程榜独立，跨截止不追计，撤回和重开不重排',t=>{
  const x=setup(t),{a,b,add,at,post,back,play,read,card,send,begin,finish,all,now,actors,db}=x;
  at(period);
  const c=add('青团豆');
  for(const p of [a,b,c])post(p);
  // These are local game outcomes exercising the published aggregate totals.
  // They do not reconstruct any historical player or their six-game breakdown.
  for(const [id,pairs] of [
    ['catchbaozi',[[a,12],[c,10]]],['digTreasure',[[a,800],[c,700]]],
    ['mailhelper',[[b,8],[a,5],[c,2]]],['zuma',[[b,180],[a,60]]],['supperzzle',[[b,18]]]
  ])for(const [p,n] of pairs)play(p,id,n);
  const totals=p=>read(p).prize.top.map(r=>r.total);
  assert.deepEqual(totals(a),[38,30,26]);assert.deepEqual(totals(b),totals(c));
  assert.deepEqual([read(a),read(b),read(c)].map(v=>v.prize.place),[1,2,3]);
  assert.deepEqual(read(a).prize.games.map(r=>r.points),[10,10,9,9,0,0]);
  db.prepare('INSERT INTO social_blocks VALUES(?,?,?)').run(a.account,b.account,now());
  for(const p of [a,b]){
    assert.equal(read(p).feed.length,1);
    assert.deepEqual(totals(p),[38,30,26]);
    for(const row of read(p).prize.top)assert.deepEqual(Object.keys(row).sort(),['mine','place','total']);
  }
  at(period+7*day-5000);
  const stale=card(read(a),{action:'withdraw'});
  assert.equal(read().prize.final,false);a.visit('pyramid');
  const r=begin(a,'zuma');
  at(period+7*day);
  assert.throws(()=>send(stale),{code:'DRAGON_TOPIC_STALE'});
  finish(a,r,300);
  const first=read().prize;
  assert.equal(first.final,true);assert.equal(first.total,38);assert.deepEqual(totals(a),[38,30,26]);
  assert.equal(read().league.final,false);assert.equal(read().league.total,39);
  assert.equal(all('dragon_topic_finals').length,1);
  back();assert.deepEqual(read().prize,first);
  const second=add('柚子豆');post(second,'digTreasure');play(second,'digTreasure',1800,20);
  assert.equal(read(second).prize.total,0);assert.equal(read(second).league.total,10);
  assert.deepEqual(read().prize,first);
  at(period+14*day-5000);
  const later=begin(a,'zuma');
  assert.equal(read().league.final,false);
  at(period+14*day);finish(a,later,600);
  const overall=read().league;
  assert.equal(overall.final,true);assert.equal(overall.games.find(r=>r.id==='zuma').score,300);
  assert.equal(read().prize.games.find(r=>r.id==='zuma').score,60);
  assert.equal(all('dragon_topic_finals').length,2);
  for(const row of all('dragon_topic_finals')){
    assert.equal(row.deadline,period+day*(row.kind==='prize'?7:14));
    assert.ok(row.recorded_at>=row.deadline);
    for(const place of JSON.parse(row.standings))assert.deepEqual(Object.keys(place).sort(),['games','place','ref','total']);
  }
  const frozen=all('dragon_topic_finals');
  for(const p of [b,c])back(p);
  assert.deepEqual(all('dragon_topic_finals'),frozen);
  const before=a.profile();
  const boot=createStore({filename:x.filename,now,getLiveActor:(id,ctx)=>actors.get(id)?.sessionId===ctx.sessionId?actors.get(id):null});
  try{
    const v=boot.getDragonTopic(a.account,a.context).dragonTopic;
    assert.deepEqual(v.prize,first);assert.deepEqual(v.league,overall);
    assert.deepEqual(boot.getProfile(a.account),before);
  }finally{boot.close();}
});

test('端午名次 · 同分先达、总分相同先报名，第十得一分，十一名保留成绩且没有积分',t=>{
  const {a,b,add,at,tick,post,play,read,best}=setup(t);
  at(period);
  const others=Array.from('春夏秋冬松竹梅兰菊',v=>add('伙伴'+v));
  for(const p of [a,b,...others]){post(p);tick(1);}
  play(b,'zuma',180);play(a,'zuma',180);
  assert.equal(best(a).place,2);assert.equal(best(b).place,1);
  play(a,'mailhelper',6);play(b,'mailhelper',5);
  assert.deepEqual([a,b].map(p=>read(p).prize.total),[19,19]);
  assert.deepEqual([a,b].map(p=>read(p).prize.place),[1,2]);
  for(const p of others)play(p,'zuma',60);
  assert.deepEqual(best(others[7]),{id:'zuma',score:60,place:10,points:1});
  assert.deepEqual(best(others[8]),{id:'zuma',score:60,place:11,points:0});
  const last=read(others[8]).league;
  assert.equal(last.total,0);assert.equal(last.place,null);assert.equal(last.top.length,3);
  assert.equal(last.top.some(r=>r.mine),false);
  play(others[8],'zuma',240);
  assert.equal(best(others[8]).place,1);assert.equal(best(others[7]).points,0);
  assert.equal(read().prize.total,18);
});

test('端午勋章期 · 赛后仅发话题，七月三日最后一刻有效，跨年可查本人的往期并撤回',t=>{
  const {a,b,add,at,post,send,read,play,card,back,all}=setup(t);
  at(period+14*day);
  const early=post();
  assert.equal(early.receipt.awarded,true);
  assert.ok(early.dragonTopic.prize.final&&early.dragonTopic.league.final);
  play(a,'zuma',120);assert.equal(read().league.place,null);
  at(period+28*day-1);
  const late=add('小舟豆'),action=card(read(late));
  const last=post(b,'supperzzle');
  assert.equal(last.receipt.awarded,true);assert.equal(last.receipt.at,period+28*day-1);
  at(period+28*day);
  assert.throws(()=>send(action,late),{code:'DRAGON_TOPIC_STALE'});
  assert.throws(()=>post(late),{code:'DRAGON_TOPIC_CLOSED'});
  assert.equal(read(late).badge.earnedAt,null);
  const next=read().next;
  at(next);
  assert.deepEqual(read().periods,[period]);assert.equal(read().entry,null);assert.equal(read().enteredAt,null);
  assert.equal(read().period,next);assert.equal(read().badge.earnedAt,early.receipt.at);
  const old={action:'read',period,page:1};
  for(const test of [{...old,period:period+1},{...old,period:read().next}])
    assert.throws(()=>send(test),{code:'DRAGON_TOPIC_DATE'});
  assert.throws(()=>send(old,late),{code:'DRAGON_TOPIC_DATE'});
  const previous=send(old).dragonTopic;
  assert.equal(previous.entry.id,early.receipt.id);
  assert.equal(previous.current,next);assert.equal(previous.next,read().next);
  assert.equal(previous.feed.length,1);
  const now=post();
  assert.equal(now.receipt.awarded,false);assert.equal(read().badge.earnedAt,period+14*day);
  back(a,previous);
  assert.equal(send(old).dragonTopic.entry,null);
  assert.equal(read().entry.id,now.receipt.id);
  assert.equal(all('tuitui_badges').length,2);
  play(a,'zuma',40);assert.equal(read().prize.total,10);
  assert.equal(send(old).dragonTopic.prize.total,0);
});

test('端午话题接口 · 登录、严格字段、同一请求并发、重读旧回执和推推通知均不修改人物',async t=>{
  const x=setup(t),{a,b,at,read,card,all,renew}=x;
  const api=await activityApi(t,x),request=(p,body)=>api(p,url+'/action',body);
  at(period);
  assert.equal((await api(null,url)).status,401);
  assert.equal((await api(a,url+'?period='+period)).status,400);
  assert.equal((await api(a,url,{action:'read'})).status,405);
  const page=await api(a,url),v=page.dragonTopic;
  assert.equal(page.status,200);assert.deepEqual(v,JSON.parse(JSON.stringify(read())));
  const before=a.profile(),cmd=card(v);
  assert.equal((await request(b,cmd)).code,'DRAGON_TOPIC_ROOM');
  for(const patch of [{action:'settle'},{action:'claim'},{score:50},{game:'supperzzle-food'},{game:'jiaozi'},
    {game:'tetris'},{badge:'dragon'},{text:'报名'},{publish:false},{confirmed:false},{ticket:'0'},
    {period:String(period)},{version:-1},{requestId:'x'},{address:'本机测试'},{prize:true}]){
    const r=await request(a,{...cmd,...patch});assert.equal(r.code,'DRAGON_TOPIC_FORM');
  }
  for(const body of [{action:'read',period,page:0},{action:'read',period,page:1,owner:b.account}])
    assert.equal((await request(a,body)).status,400);
  const user=await api(a,'tuitui');assert.equal(user.tuitui.dragonBadge.version,0);
  assert.equal(all('dragon_topic_people').length,0);
  const responses=await Promise.all([request(a,cmd),request(a,cmd),request(a,cmd)]);
  assert.ok(responses.every(r=>r.status===200&&r.profile===undefined));
  assert.equal(responses.filter(r=>!r.replayed).length,1);
  assert.ok(responses.every(r=>r.receipt.id===responses[0].receipt.id));
  assert.equal((await request(a,{...cmd,game:'antguard'})).code,'DRAGON_TOPIC_CONFLICT');
  assert.equal((await request(a,{...cmd,requestId:randomUUID()})).code,'DRAGON_TOPIC_STALE');
  assert.equal((await request(a,{action:'read',period,page:1})).receipt,undefined);
  const live=read(),erase=card(live,{action:'withdraw'});
  renew(a);
  assert.equal((await request(a,erase)).code,'DRAGON_TOPIC_STALE');
  assert.equal((await request(a,cmd)).replayed,true);
  const fresh=card(read(),{action:'withdraw'});
  assert.equal((await request(a,{...fresh,id:randomUUID()})).code,'DRAGON_TOPIC_POST');
  const response=await request(a,fresh);
  assert.equal(response.status,200);assert.equal(response.dragonTopic.entry,null);
  assert.equal((await request(a,fresh)).replayed,true);
  const past=await request(a,cmd);
  assert.equal(past.replayed,true);assert.equal(past.dragonTopic.entry,null);
  assert.equal(all('dragon_topic_actions').length,2);
  assert.equal((await api(a,'tuitui')).tuitui.dragonBadge.version,1);
  assert.deepEqual(a.profile(),before);
});

test('端午话题 · 双向屏蔽仅过滤匿名短句，撤回刷新分页，不透露发帖者的身份或成绩',t=>{
  const {a,add,db,at,read,send,post,tick,back,now,play}=setup(t);
  at(period);
  const group=Array.from('兰荷桃李菊松',s=>add('草木'+s));
  for(const [i,p] of group.entries()){
    post(p,Object.keys(rooms)[i]);tick(1);play(p,'zuma',60+i*20);
  }
  const before=read(),next={action:'read',period,page:2};
  assert.equal(before.pages,2);assert.equal(before.page,1);
  assert.deepEqual(before.feed.map(r=>r.game),['supperzzle','antguard','zuma','mailhelper']);
  assert.deepEqual(send(next).dragonTopic.feed.map(r=>r.game),['digTreasure','catchbaozi']);
  for(const row of before.feed)assert.deepEqual(Object.keys(row).sort(),['game','submitted']);
  for(const row of before.league.top)assert.deepEqual(Object.keys(row).sort(),['mine','place','total']);
  const block=db.prepare('INSERT INTO social_blocks VALUES(?,?,?)');
  block.run(a.account,group[5].account,now());block.run(group[4].account,a.account,now());
  const after=send(next).dragonTopic;
  assert.equal(after.page,1);assert.equal(after.pages,1);
  assert.deepEqual(after.feed.map(r=>r.game),['zuma','mailhelper','digTreasure','catchbaozi']);
  assert.deepEqual(after.league.top,before.league.top);
  back(group[3]);assert.equal(read().feed.length,3);
  assert.deepEqual(read().league.top,before.league.top);
});

test('端午话题 · 同一人同站同场写入，禁言不发布，暂停期间仅可核对原收据',t=>{
  let pause=false;
  const {a,at,read,card,send,back,actors,db,now,stamp}=setup(t,{isDeploymentDraining:()=>pause});
  at(period);
  const draft=card(read()),actor=actors.get(a.account);
  actors.delete(a.account);assert.throws(()=>read(),{code:'DRAGON_TOPIC_ROOM'});
  for(const patch of [{scene:'mail'},{server:2},{sessionId:'other'}]){
    actors.set(a.account,{...actor,...patch});
    assert.throws(()=>send(draft),{code:'DRAGON_TOPIC_ROOM'});
  }
  actors.set(a.account,actor);
  a.visit('mail');assert.throws(()=>send(draft),{code:'DRAGON_TOPIC_ROOM'});
  a.visit('pyramid',2);assert.throws(()=>send(draft),{code:'DRAGON_TOPIC_ROOM'});
  a.visit('pyramid');
  db.prepare('INSERT INTO moderation_accounts VALUES(?,?,?,?,?)').run(a.account,1,now()+5000,0,now());
  const muted=stamp();
  assert.throws(()=>send(draft),{code:'MODERATION_MUTED'});assert.deepEqual(stamp(),muted);
  at(period+5000);send(draft);pause=true;
  assert.throws(()=>back(),{code:'DRAGON_TOPIC_PAUSE'});assert.equal(send(draft).replayed,true);
  pause=false;back();
});

test('端午事务 · 发帖、授勋和收据任一写入失败均可原单重试，六项原结算和两榜整体回滚',t=>{
  const {a,at,read,card,send,db,stamp,begin,tick,finish,all,store}=setup(t);
  at(period);
  const request=card(read());
  function fail(sql,act){
    const before=stamp();
    db.exec('CREATE TRIGGER interrupt_dragon '+sql+" BEGIN SELECT RAISE(ABORT,'dragon rollback'); END");
    try{assert.throws(act,/dragon rollback/);}finally{db.exec('DROP TRIGGER interrupt_dragon');}
    assert.deepEqual(stamp(),before);
  }
  for(const table of ['dragon_topic_people','tuitui_badges','dragon_topic_actions'])
    fail('BEFORE INSERT ON '+table,()=>send(request));
  send(request);assert.equal(read().badge.version,1);
  const start=begin(a,'zuma');tick(start.minDurationMs);
  const pay=()=>finish(a,start,200);
  for(const sql of ["BEFORE INSERT ON dragon_topic_bests WHEN NEW.kind='league'","AFTER UPDATE ON users"])
    fail(sql,pay);
  assert.equal(pay().reward.coins,10);assert.throws(pay,{code:'TICKET_USED'});
  assert.equal(all('dragon_topic_bests').length,2);assert.equal(all('score_bests').length,1);
  const before=a.profile();at(period+14*day);
  fail("BEFORE INSERT ON dragon_topic_finals WHEN NEW.kind='league'",()=>read());
  const done=read();assert.equal(done.league.total,10);assert.equal(done.prize.total,10);
  assert.equal(all('dragon_topic_finals').length,2);
  assert.deepEqual(store.getProfile(a.account),before);
  assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[]);
});
