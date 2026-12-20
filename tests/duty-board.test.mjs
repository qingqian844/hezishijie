import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';
import counter from './helpers/scene-counter.cjs';
import {createDutyBoard} from '../server/duty-board.mjs';
import {stations,requestMs,shiftMs} from '../public/legacy/canvas/duty/stops.mjs';

function fixture(t,scene='coffee'){
  const s=sceneActivity(t),rooms=new Map(),accounts=new Map(),refused=new Set(),muted=new Set();
  const store=Object.create(s.store),sessions=new Map();
  store.readSessionValidity=key=>sessions.get(key);
  store.assertCanSpeak=a=>{if(muted.has(a))throw Error();};
  const app=createDutyBoard({rooms,accounts,store,allowed:(_,key)=>!refused.has(key),
    send:(c,data)=>c.log.push(data),scope:c=>({scene:c.scene,server:c.server,owner:''}),
    now:s.now,choose:()=>0});
  function enter(name,server=1,where=scene){
    const p=s.player(name,where);if(server!==1)p.visit(where,server);
    const c={account:p.account,sessionId:p.context.sessionId,ws:{readyState:1},profile:p.profile(),
      server,scene:where,room:server+':'+where,cookie:'',log:[],channel:randomUUID()};
    sessions.set(p.account,{account:p.account,sessionId:p.context.sessionId});
    c.cookie=p.account;accounts.set(p.account,c);
    if(!rooms.has(c.room))rooms.set(c.room,new Set());
    rooms.get(c.room).add(c);
    const post=(op,detail={})=>app.receive(c,{type:'duty',scene:c.scene,server:c.server,op,channel:c.channel,...detail});
    const last=()=>c.log.at(-1),read=()=>c.log.findLast(m=>m.duty)?.duty;
    post('watch');return {...p,c,read,last,post};
  }
  const a=enter('小红伞'),b=enter('风儿'),v=enter('阿木');
  return {...s,app,rooms,accounts,refused,muted,a,b,v,enter,step:ms=>{s.tick(ms);app.tick();}};
}

test('四张轮值板 · 原位置代码及每个路牌与当前场景和旧索引均一致',()=>{
  const scene=readFileSync(new URL('../public/legacy/local-scenes.js',import.meta.url),'utf8');
  const map=JSON.parse(scene.match(/const SCENES = (.*);/)[1]);
  const game=readFileSync(new URL('../public/legacy/local-game.js',import.meta.url),'utf8');
  const allow=JSON.parse(game.match(/const dutyDoors=(.*);/)[1]);
  const archive=JSON.parse(readFileSync(new URL('../public/legacy/scene-data.json',import.meta.url),'utf8'));
  const sites={'2':'boxly','5':'nnxz','8':'mlyn',coffee:'kfg'};
  assert.deepEqual(Object.keys(stations),Object.keys(sites));
  for(const [id,{room,items}] of Object.entries(stations)){
    assert.equal(room,sites[id]);assert.equal(new Set(items.map(a=>a[0])).size,4);
    const entries=map[id].ops.filter(op=>op.duty===room);
    assert.deepEqual(entries.map(op=>op.label),['轮值板']);
    assert.deepEqual([entries[0].id,...items.map(a=>a[0])],allow[id]);
    for(const key of allow[id]){
      assert.ok(map[id].ops.some(op=>op.op==='sign'&&op.id===key));
      assert.ok(archive.find(row=>row.id===id).signs.some(s=>s.id===key));
    }
  }
});

test('接班不发勋章；同服同场问路，旁人看不到问题，指路不代跳，回答正确后才能领取佩戴',async t=>{
  const s=fixture(t),{a,b,v,store,enter}=s,elsewhere=enter('隔壁',1,'5'),remote=enter('另一个',2);
  const http=await activityApi(t,s),id='50003',read=()=>store.getMedals(a.account,a.context);
  const cmd=action=>({action,id,requestId:randomUUID(),ticket:read().wall.ticket});
  const before=cmd('claim'),wallet=a.profile().coins,revision=a.profile().revision;
  const ui=counter('medals','coffee','',{},a.profile());
  await ui.reply(read());assert.ok(!ui.btn('领取轮值官勋章'));ui.btn('去轮值板').click();
  assert.equal(ui.messages.at(-1).destination,'duty');
  a.post('serve');assert.equal(a.read().mine,true);
  assert.equal(b.read().officer,'小红伞');assert.ok(elsewhere.read().open&&remote.read().open);
  assert.equal((await http(a,'medals/action',before)).code,'MEDAL_CLAIM');
  b.post('serve');assert.equal(b.read().mine,false);
  const ask={shift:b.read().shift,target:'baobaotu'};
  const n=v.c.log.length;
  b.post('ask',ask);assert.equal(v.c.log.length,n);
  assert.equal(a.read().task.name,'风儿');assert.ok(!b.read().task.name);
  const id1=a.read().task.id;
  v.post('point',{id:id1,target:ask.target});assert.ok(!b.read().answer);
  a.post('point',{id:id1,target:'cafe2'});assert.match(a.last().error,/路牌/);
  assert.equal(store.hasDutyCredit(a.account),false);
  a.post('point',{id:id1,target:ask.target});
  assert.equal(b.read().answer,'baobaotu');assert.equal(b.read().task,null);
  assert.equal(a.read().qualified,true);assert.equal(a.profile().revision,revision);
  assert.ok(!store.hasDutyCredit(b.account)&&!store.hasDutyCredit(v.account));
  assert.equal((await http(a,'medals/action',before)).code,'MEDAL_STALE');
  assert.equal((await http(a,'medals/action',{...cmd('claim'),duty:true})).status,400);
  const wall=counter('medals','coffee','',{},a.profile());await wall.reply(read());
  for(const label of ['领取轮值官勋章','佩戴轮值官勋章']){
    const button=wall.btn(label);assert.ok(button,label);button.click();
    const op=wall.requests.at(-1).body,out=await http(a,'medals/action',op);
    assert.equal(out.status,200);await wall.reply(out);
    assert.equal((await http(a,'medals/action',op)).replayed,true);
  }
  assert.ok(wall.btn('摘下轮值官勋章'));assert.deepEqual(a.profile().inventory.medals,[id]);
  assert.equal(a.profile().coins,wallet);
  assert.deepEqual(store.getPublicPlayer(b.account,a.account).user.progress.medals,[{id,name:'轮值官勋章',worn:true}]);
  assert.equal(store.getMissions(a.account).missions.medalCount,1);
  a.post('finish',{shift:ask.shift});assert.ok(v.read().open);
  assert.equal(store.hasDutyCredit(a.account),true);
});
test('同场排队、取消、拉黑与离开即时处理；过期问路条不能用来交新班',t=>{
  const {a,b,v,store,app,step}=fixture(t,'2');
  a.post('serve');const shift=b.read().shift;
  a.post('practice',{shift});const lesson=a.read().lesson;
  b.post('ask',{shift,target:'snowMount'});const id=b.read().task.id;
  v.post('ask',{shift,target:'gamehall'});
  assert.equal(a.read().task.waiting,2);assert.equal(a.read().lesson,null);
  a.post('choose',{id:lesson.id,target:lesson.target});assert.equal(a.read().done,0);
  v.post('cancel',{id});assert.ok(v.read().task);
  b.post('cancel',{id});assert.equal(a.read().task.target,'gamehall');
  a.post('point',{id,target:'snowMount'});assert.equal(a.read().qualified,false);
  store.blockFriend(v.account,a.account);app.changed(v.c);
  assert.equal(v.read().task,null);assert.equal(a.read().task,null);
  assert.equal(v.read().officer,'');assert.equal(v.read().shift,'');
  v.post('ask',{shift,target:'gamehall'});assert.match(v.last().error,/不能/);
  assert.deepEqual(a.read().lesson,lesson);
  b.post('ask',{shift,target:'raceTrack'});step(requestMs);
  assert.equal(a.read().task,null);assert.equal(b.read().answer,null);
  step(shiftMs-requestMs);assert.ok(a.read().open&&b.read().open);
  a.post('choose',{id:lesson.id,target:lesson.target});assert.equal(a.read().qualified,false);
  b.post('serve');const fresh=b.read().shift;assert.notEqual(fresh,shift);
  b.post('finish',{shift});assert.equal(b.read().shift,fresh);
  a.post('ask',{shift:fresh,target:'raceTrack'});app.leave(a.c);assert.equal(b.read().task,null);
  app.leave(b.c);assert.ok(v.read().open);
});
test('单人练习要连认三张不同路牌；关页、换站、过期会话、错误领取及写入回滚',t=>{
  const s=fixture(t,'8'),{a,b,store,actors,app,db}=s;
  assert.throws(()=>store.recordDutyCredit(a.account,{scene:'8',server:2,...a.context}),e=>e.code==='MEDAL_SCENE');
  a.post('serve');const shift=a.read().shift;a.post('practice',{shift});
  const answers=new Set();
  for(let i=0;i<3;i++){
    const {id,target}=a.read().lesson;
    answers.add(target);
    a.post('choose',{id,target:target==='inn'?'ditch':'inn'});assert.equal(a.read().done,i);
    if(i===2){
      db.exec("CREATE TRIGGER fail_credit BEFORE INSERT ON duty_credit BEGIN SELECT RAISE(ABORT,'lost'); END");
      a.post('choose',{id,target});assert.equal(store.hasDutyCredit(a.account),false);assert.ok(a.last().error);
      db.exec('DROP TRIGGER fail_credit');
    }
    a.post('choose',{id,target});a.post('choose',{id,target});
    assert.equal(a.read().done,i+1);assert.equal(store.hasDutyCredit(a.account),i===2);
  }
  assert.equal(answers.size,3);assert.equal(a.read().lesson,null);
  a.post('watch',{channel:'new_channel_222'});assert.equal(b.read().open,true);
  a.post('serve');assert.equal(b.read().open,true);
  a.post('serve',{channel:'new_channel_222'});assert.equal(b.read().open,false);
  a.post('leave');assert.equal(b.read().open,false);
  a.c.ws.readyState=3;app.tick();assert.equal(b.read().open,true);
  b.post('serve');b.c.sessionId='revoked';app.tick();assert.equal(s.v.read().open,true);
  actors.delete(a.account);assert.throws(()=>store.recordDutyCredit(a.account,{scene:'8',server:1,...a.context}));
});
test('轮值协议只收当场的预设路牌；不接受冒名、留言、跨房间、速刷和禁言互动',t=>{
  const {a,b,enter,muted,refused}=fixture(t,'5'),invalid=enter('旁观',1,'1');
  assert.equal(invalid.c.log.length,0);
  for(const patch of [{account:b.account},{op:'award'},{reward:999},{op:'__proto__'},{scene:'2'},{server:2},{server:undefined},{scene:undefined},{text:'hello'},{channel:'x'}])a.post('serve',patch);
  assert.equal(b.read().open,true);
  refused.add('duty-serve');a.post('serve');assert.ok(a.last().error);assert.ok(b.read().open);
  refused.clear();muted.add(a.account);a.post('serve');assert.ok(b.read().open);muted.clear();
  a.post('serve');const shift=a.read().shift;
  for(const target of ['cafeOut','unknown','nongshe?x','__proto__',123])b.post('ask',{shift,target});
  assert.equal(a.read().task,null);
  b.post('ask',{shift,target:'kela'});const id=b.read().task.id;
  muted.add(b.account);b.post('cancel',{id});assert.equal(a.read().task,null);
  muted.add(a.account);a.post('finish',{shift});assert.ok(b.read().open);
});

test('车站小交警 · 单独报名、同线指路、换帽交班、勋章和专属墙纸；不增加轮值官资格',async t=>{
  const s=fixture(t,'1'),{a,b,v,store,enter,app,step}=s;
  const watch=p=>{
    p.send=(op,detail={})=>p.post(op,{type:'traffic',...detail});
    p.send('watch');assert.equal(p.last().type,'traffic');
  };
  const other=enter('分线',2);
  for(const p of [a,b,v,other])watch(p);
  const view=p=>store.getMedals(p.account,p.context);
  const act=(p,action,fields)=>store.medalsAction(p.account,{action,...fields,ticket:view(p).wall.ticket,requestId:randomUUID()},p.context);
  a.send('serve');assert.match(a.last().error,/小红旗/);
  const sign=p=>{
    act(p,'signup',{id:'10035',answers:['queue','kind','guide']});act(p,'uniform',{id:'10035'});
    p.c.profile=p.profile();app.changed(p.c);
  };
  sign(a);a.send('serve');assert.equal(a.read().mine,true);
  const shift=b.read().shift;
  assert.ok(other.read().open);
  b.send('ask',{shift,target:'kela'});assert.match(b.last().error,/本地/);
  b.send('ask',{shift,target:'stationGuide'});assert.equal(v.read().task,null);
  assert.equal(a.read().task.target,'stationGuide');
  const id=a.read().task.id;
  a.send('point',{id,target:'sharingBoard'});assert.ok(!store.hasTrafficCredit(a.account));
  store.updateProfile(a.account,{outfit:{hat:'default'}});
  a.c.profile=a.profile();app.changed(a.c);assert.ok(b.read().open);assert.equal(b.read().task,null);
  a.send('point',{id,target:'stationGuide'});assert.ok(!store.hasTrafficCredit(a.account));
  assert.throws(()=>store.recordTrafficCredit(a.account,{...a.context,server:1,scene:'1'}),{code:'MEDAL_SCENE'});
  act(a,'uniform',{id:'10035'});a.c.profile=a.profile();
  a.send('serve');b.send('ask',{shift:a.read().shift,target:'isleMail'});
  a.send('point',{id:a.read().task.id,target:'isleMail'});assert.equal(b.read().answer,'isleMail');
  assert.ok(a.read().qualified&&!b.read().qualified);
  assert.ok(store.hasTrafficCredit(a.account)&&!store.hasDutyCredit(a.account));
  assert.throws(()=>act(a,'decorate',{paper:'56004',trim:''}),{code:'MEDAL_PAPER'});
  act(a,'claim',{id:'50015'});act(a,'wear',{id:'50015'});
  assert.throws(()=>act(a,'claim',{id:'50015'}),{code:'MEDAL_CLAIM'});
  const ui=counter('medals','1','#traffic',{},a.profile());await ui.reply(view(a));
  ui.btn('装扮蓝色星空').click();ui.btn('墙纸 · 蓝色星空').click();ui.btn('保存装扮').click();
  await ui.reply(store.medalsAction(a.account,ui.requests.at(-1).body,a.context));
  const card=store.getPublicPlayer(b.account,a.account).user.progress;
  assert.equal(card.medals[0].worn,true);assert.deepEqual(card.honorWall,{paper:'56004',trim:''});
  step(shiftMs);assert.ok(b.read().open);
  sign(b);b.send('serve');b.send('practice',{shift:b.read().shift});
  const targets=new Set();
  for(let i=0;i<3;i++){
    const {target,id}=b.read().lesson;targets.add(target);
    b.send('choose',{id,target});assert.equal(store.hasTrafficCredit(b.account),i===2);
  }
  assert.equal(targets.size,3);assert.equal(store.hasDutyCredit(b.account),false);
});
