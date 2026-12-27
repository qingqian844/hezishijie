import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {setup,settle,clone} from './helpers/tower-client-fixture.cjs';

const day='2012-10-01',start=Date.parse(day+'T00:00:00+08:00'),hour=3600000;
const later='2012-10-02',url='/api/dragon-contest';
const base={level:1,stamina:56,strength:6,agility:10};
const target={id:'tail',...base,stamina:40,strength:5},head={id:'head',...base};
const rival={id:randomUUID(),...base};
const teams=(green=0,fire=0)=>({green:{members:2,morale:green},fire:{members:2,morale:fire}});
const launch='canvas/yinwei/dragon-contest.js';
function view(changes={}){
 return {account:'1234567',server:1,scene:'1',day,current:day,now:start+7*hour,phase:'day',enrolled:true,busy:false,
  version:0,ticket:'a'.repeat(64),me:{...base},team:null,joinedAt:null,history:[],teams:teams(),winner:null,
  morale:0,tickets:2,earned:0,battles:[],rivals:[],targets:[],...changes};
}
function joined(changes={}){
 return view({team:'green',version:1,ticket:'b'.repeat(64),joinedAt:start+6*hour,rivals:[rival],...changes});
}
function night(changes={}){
 return joined({now:start+18*hour,phase:'night',rivals:[],targets:[head,target],teams:teams(2,1),winner:'green',...changes});
}
const hit=damage=>({move:'spin',blocked:false,critical:false,damage});
function duel(won=true,enemy=base){
 const rounds=[{attack:hit(12),reply:hit(8),playerHp:48,enemyHp:enemy.stamina-12}];
 rounds.push(won?{attack:hit(enemy.stamina-12),reply:null,playerHp:48,enemyHp:0}:
  {attack:hit(9),reply:{...hit(48),critical:true},playerHp:0,enemyHp:enemy.stamina-21});
 return {me:{...base},enemy:{...enemy},outcome:won?'won':'lost',rounds};
}
function receipt(cmd,won=true,at=start+7*hour){
 const {action,version,server,scene,requestId,target:id}=cmd;
 const battle=action==='join'?null:duel(won,id==='tail'?{...base,stamina:40,strength:5}:base);
 return {action,day,server,scene,version,requestId,target:id,at,team:'green',battle,
  morale:Number(won&&action==='challenge'),tickets:Number(won&&action==='dragon')};
}
function ui(options={}){
 const e=setup({scene:'1',script:launch,appId:'dragon-app',...options});
 const press=label=>{
  const b=e.button(label);
  assert.ok(b&&!b.disabled,label+' 无法点击。'+e.app.textContent);b.click();return b;
 };
 const next=()=>e.requests.at(-1),body=()=>next().options.body;
 const reply=async(v,fields={})=>{e.ack(next(),{dragonContest:v,...fields});await settle();};
 const fail=async(status,code)=>{next().reject(Object.assign(Error('暂时离线'),{status,code}));await settle();};
 const show=async v=>{assert.equal(next().url,url);await reply(v);press('舞龙大赛');};
 return {e,next,press,reply,fail,show,body,text:()=>e.app.textContent};
}
async function open(v=view(),options){const x=ui(options);await x.show(v);return x;}

test('龙之盛典 · 两处入口均先查看，再加入并确认，取消不报名，两队共用赛况',async()=>{
 for(const scene of ['1','4']){
  const x=ui({scene});await x.reply(view({scene}));
  const {e,press,text}=x;
  assert.match(text(),/龙之盛典/);assert.equal(e.requests.length,1);assert.ok(!e.button('我要加入'));
  press('舞龙大赛');press('我要加入');assert.match(text(),/第一签随机/);press('再想想');
  assert.equal(e.requests.length,1);press('我要加入');const join=press('确认加入');join.click();
  const body=clone(x.body());assert.equal(x.next().url,url+'/action');assert.equal(x.next().options.adoptProfile,false);
  assert.deepEqual(body,{day,action:'join',target:null,server:1,scene,requestId:body.requestId,version:0,ticket:'a'.repeat(64)});
  assert.equal(e.requests.length,2);
  const r=receipt(body);r.team=scene==='4'?'fire':'green';
  await x.reply(joined({scene,joinedAt:r.at,team:r.team}),{receipt:r,replayed:false});
  assert.match(text(),scene==='4'?/加入火龙队/:/加入青龙队/);assert.ok(!e.button('我要加入'));
  press('双方战况');assert.match(text(),/各站合计/);
  assert.deepEqual(e.messages,[]);assert.equal(e.saveAccess,0);assert.equal(e.profile.coins,2718);
 }
});
test('龙之盛典 · 只给未登记者引路，忙碌、无人、时段关闭不替玩家伪造对手',async()=>{
 const x=await open(view({enrolled:false,me:null}));
 x.press('去找铁甲守卫');assert.deepEqual(x.e.messages[0],{origin:'http://localhost:3210',data:{
  type:'box-world:journey-go',rule:'dragonContest',destination:'guard',target:{account:'1234567',scene:'1',server:1}}});
 for(const [v,re] of [[view({busy:true}),/正在忙/],[joined({rivals:[]}),/暂无可挑战/],
  [view({phase:'closed',now:start+6*hour-1}),/6 点开场/],[view({phase:'night',now:start+18*hour}),/报名已结束/]]){
  const {text,e}=await open(v);
  assert.match(text(),re);assert.ok(!e.button('我要加入')||e.button('我要加入').disabled);
  assert.equal(e.requests.length,1);
 }
 const y=await open(joined({busy:true}));assert.ok(y.e.button('挑战第 1 位对手').disabled);
});
test('龙之盛典 · 昼场实装挑战只传匿名目标，首次正常播放、跳过和逐击回看都不重算',async()=>{
 const x=await open(joined(),{motion:true}),{e,press,text}=x;
 assert.ok(!text().includes(rival.id));assert.ok(!text().includes('1234567'));
 press('挑战第 1 位对手');assert.match(text(),/体力 56/);assert.equal(e.requests.length,1);
 press('确认挑战');
 const b=clone(x.body());
 assert.deepEqual(b,{requestId:b.requestId,target:rival.id,day,scene:'1',server:1,ticket:'b'.repeat(64),version:1,action:'challenge'});
 const r=receipt(b),v=joined({battles:[r],morale:1,teams:teams(1),version:2,rivals:[]});
 await x.reply(v,{receipt:r,replayed:false});
 assert.ok(e.get('.tw-combat-stage'));assert.ok(e.draws.length>=4);
 e.tick(1100);press('跳过回放');assert.match(text(),/本队士气 \+1/);
 press('逐击记录');assert.match(text(),/我方 旋身/);assert.match(text(),/对方倒下/);assert.equal(e.all('.dcHit').length,2);
 press('返回结果');press('回放战斗');e.tick(16000);assert.match(text(),/挑战获胜/);
 press('我的战报');press('第 1 场详情');assert.equal(e.requests.length,2);
 assert.ok(!text().includes(rival.id));assert.equal(e.saveAccess,0);assert.equal(e.profile.coins,2718);
});

test('龙之盛典 · 晚场胜方可选头尾，负方或平局只抢尾，失利可重试，首胜进券',async()=>{
 for(const [winner,totals] of [['fire',teams(2,3)],[null,teams(1,1)]]){
  const x=await open(night({winner,teams:totals,targets:[target]}));
  assert.ok(!x.e.button('抢龙头'));assert.ok(x.e.button('抢龙尾'));
  if(!winner)assert.match(x.text(),/持平/);
 }
 const x=await open(night(),{motion:true,reducedMotion:true}),{press,text,e}=x;
 press('抢龙头');press('再想想');press('抢龙尾');assert.match(text(),/体力 40/);press('确认抢龙尾');
 const loss=receipt(x.body(),false,start+18*hour);
 assert.equal(loss.action,'dragon');assert.equal(loss.target,'tail');
 const v=night({version:2,battles:[loss]});
 await x.reply(v,{receipt:loss,replayed:false});
 assert.match(text(),/本场未得券/);
 press('大赛现场');press('抢龙尾');press('确认抢龙尾');
 const win=receipt(x.body(),true,start+18*hour);
 assert.notEqual(win.requestId,loss.requestId);
 const after=night({version:3,targets:[head],tickets:3,earned:1,battles:[loss,win]});
 await x.reply(after,{receipt:win,replayed:false});
 assert.match(text(),/舞龙券 \+1/);assert.match(text(),/余量 3/);
 press('大赛现场');assert.ok(!e.button('抢龙尾'));assert.ok(e.button('抢龙头'));
 press('抢龙头');press('确认抢龙头');
 const h=receipt(x.body(),true,start+18*hour);
 assert.equal(h.target,'head');
 await x.reply({...after,version:4,battles:[loss,win,h],tickets:4,earned:2,targets:[]},{receipt:h,replayed:false});
 press('大赛现场');assert.ok(!e.button('抢龙头'));assert.ok(!e.button('抢龙尾'));assert.match(text(),/今晚得券 2/);
 assert.equal(e.requests.length,4);
});
test('龙之盛典 · 六局上限分开统计，白天满六局后夜场仍可开打',async()=>{
 const b=Array.from({length:6},(_,i)=>receipt({day,action:'challenge',requestId:randomUUID(),target:randomUUID(),scene:'4',server:2,version:i+1},false));
 const x=await open(joined({version:7,rivals:[],battles:b}));
 assert.match(x.text(),/白天场已打完/);
 x.press('刷新');await x.reply(night({version:7,battles:b}));
 assert.match(x.text(),/还可挑战 6 局/);
 const replay=Array.from({length:6},(_,i)=>receipt({day,action:'dragon',requestId:randomUUID(),target:'tail',scene:'1',server:1,version:i+7},false,start+18*hour));
 x.press('刷新');await x.reply(night({version:13,targets:[],battles:[...b,...replay]}));
 assert.ok(!x.e.button('抢龙尾'));assert.match(x.text(),/今晚次数已用完/);
 x.press('我的战报');assert.equal(x.e.all('.dcRecord').length,12);
});
test('龙之盛典 · 往日只读，个人战报按日期回看，所有赛日券余量不回退',async()=>{
 const now=start+31*hour,today=view({day:later,current:later,now,tickets:4,history:[day]});
 const x=await open(today);
 const pick=x.e.get('select');pick.value=day;pick.emit('change');
 assert.equal(x.next().url,url+'?day='+day);assert.ok(!x.body());
 const r=receipt({action:'challenge',version:1,server:1,scene:'1',target:rival.id,requestId:randomUUID()});
 await x.reply(joined({version:2,battles:[r],morale:1,teams:teams(1,1),phase:'past',current:later,now,history:[day],rivals:[],tickets:4}));
 x.press('第 1 场详情');assert.match(x.text(),/舞龙券余量 4/);x.press('大赛现场');
 assert.ok(!x.e.button('我要加入'));x.press('回到今天');assert.equal(x.next().url,url);await x.reply(today);
 assert.ok(x.e.button('我要加入'));assert.ok(x.e.requests.every(r=>!r.options.body));
});

test('龙之盛典 · 断线原单核对，隔日返回的新赛况不会当作旧战果',async()=>{
 for(const status of [undefined,503]){
  const x=await open(night());x.press('抢龙头');x.press('确认抢龙头');
  const before=clone(x.body());
  await x.fail(status,status?'DRAGON_CONTEST_PAUSE':undefined);
  x.press('核对原单');assert.deepEqual(clone(x.body()),before);
  const r=receipt(before,true,start+18*hour);
  await x.reply(view({current:later,day:later,now:start+31*hour,history:[day],tickets:3}),{receipt:r,replayed:true});
  assert.match(x.text(),/核对原战报/);assert.match(x.text(),/原参赛日/);assert.match(x.text(),/舞龙券 \+1/);
  x.press('大赛现场');assert.ok(x.e.button('我要加入'));assert.equal(x.e.requests.length,3);
 }
});
test('龙之盛典 · 跨时段和换日只自动读取，不能提交旧确认',async()=>{
 const x=await open(view({phase:'closed',now:start+6*hour-20})),{e,press}=x;
 e.tick(71);assert.equal(e.requests.length,2);
 await x.reply(view({now:start+18*hour-20}));press('我要加入');
 const old=e.button('确认加入');e.tick(71);old.click();assert.equal(e.requests.length,3);
 await x.reply(view({now:start+24*hour-20,phase:'night'}));assert.match(x.text(),/报名已结束/);
 e.tick(71);await x.reply(view({now:start+24*hour,day:later,current:later,phase:'closed'}));
 assert.match(x.text(),/6 点开场/);assert.equal(e.requests.length,4);assert.ok(e.requests.every(r=>!r.options.body));
 e.emit('pagehide');assert.equal(e.timerCount,0);
});
test('龙之盛典 · 过期只重读，身份、场景、站台或页面变化后不采纳迟到回单',async()=>{
 const x=await open();x.press('我要加入');x.press('确认加入');
 await x.fail(409,'DRAGON_CONTEST_STALE');assert.ok(!x.e.button('核对原单'));
 x.press('查看今日赛况');assert.equal(x.next().url,url);assert.ok(!x.body());
 for(const leave of [e=>e.update({scene:'4'}),e=>e.update({server:2}),e=>e.update({account:'9999999'}),
  e=>e.emit('box:logout'),e=>e.context.BoxDragonContest.close()]){
  const y=await open();y.press('我要加入');y.press('确认加入');
  const r=receipt(y.body());leave(y.e);
  await y.reply(joined({joinedAt:r.at}),{receipt:r,replayed:false});
  assert.equal(y.e.timerCount,0);assert.equal(y.text(),'');assert.equal(y.e.messages.length,0);
 }
});
test('龙之盛典 · 非法战报、错误票据、泄露身份或错账不能推进结果',async()=>{
 for(const patch of [v=>v.account='0000000',v=>v.phase='night',v=>v.winner='green',v=>v.ticket='a',
  v=>v.rivals=[{...rival,name:'实名'}],v=>v.targets=[head],v=>v.version++,v=>v.tickets=-1]){
  const v=joined();patch(v);const x=ui();await x.reply(v);
  assert.ok(x.e.button('查看今日赛况'));assert.doesNotMatch(x.text(),/实名/);
 }
 for(const corrupt of [r=>r.battle.rounds[0].enemyHp++,r=>r.tickets=1,r=>r.requestId=randomUUID(),r=>r.battle.enemy.account='1234567']){
  const y=await open(joined());y.press('挑战第 1 位对手');y.press('确认挑战');
  const r=receipt(y.body()),v=joined({battles:[clone(r)],version:2,teams:teams(1),rivals:[],morale:1});
  corrupt(r);await y.reply(v,{receipt:r,replayed:false});assert.ok(y.e.button('核对原单'));assert.ok(!y.e.button('回放战斗'));
 }
});

test('龙之盛典 · 只在中央车站和巴拉布城东登记，不挡已有活动和镜门',()=>{
 const src=readFileSync('public/legacy/local-scenes.js','utf8');
 const rooms=JSON.parse(src.split('const SCENES = ')[1].split(/;\r?\n/)[0]);
 const rows=JSON.parse(readFileSync('public/legacy/scene-data.json','utf8'));
 const stand='dragonContestStand',includes=r=>r.id===stand;
 assert.deepEqual(Object.keys(rooms).filter(id=>rooms[id].ops.some(includes)),['1','4']);
 assert.deepEqual(rows.filter(s=>s.signs.some(includes)).map(s=>s.id),['1','4']);
 for(const room of [rooms['1'],rooms['4']]){
  const spot=room.ops.find(includes);assert.equal(spot.label,'龙之盛典');
  const [x,y,w,h]=spot.rect;
  assert.ok(w>=80&&h>=60&&x>=0&&x+w<1024&&y>=60&&y+h+19<540);
  for(const op of [...room.ops,room.mirrorPortal].filter(o=>o&&o!==spot)){
   const r=op.rect||op.starRain||op.rally||op.islandRect;
   if(!r||r.length<4)continue;
   const [left,top,width,height]=r;
   assert.ok(x+w<=left||x>=left+width||y+h+19<=top||y>=top+height+(op.summer?20:0),room.id+' / '+op.id);
  }
 }
});
test('龙之盛典 · 浏览器无 randomUUID 时生成规范的原单编号，离开中止回放和换场定时器',async()=>{
 const x=await open(joined(),{secureRandomOnly:true,motion:true});
 x.press('挑战第 1 位对手');x.press('确认挑战');
 assert.match(x.body().requestId,/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
 const r=receipt(x.body(),false);
 await x.reply(joined({battles:[r],version:2,rivals:[]}),{receipt:r,replayed:false});
 x.e.tick(1200);x.e.context.BoxDragonContest.close();assert.equal(x.e.timerCount,0);
 x.e.tick(10000);assert.equal(x.text(),'');assert.equal(x.e.requests.length,2);
});

test('龙之盛典 · 同一批匿名候选换队员后须重新读票和确认，连续点旧按钮只算一次',async()=>{
 const x=await open(joined());
 x.press('挑战第 1 位对手');
 const staleButton=x.press('确认挑战'),old=clone(x.body());staleButton.click();
 await x.fail(409,'DRAGON_CONTEST_TARGET');
 x.press('查看今日赛况');
 const next={...rival,id:randomUUID(),strength:9};
 await x.reply(joined({rivals:[next],ticket:'e'.repeat(64)}));
 staleButton.click();assert.equal(x.e.requests.length,3);
 x.press('挑战第 1 位对手');assert.match(x.text(),/力量 9/);x.press('确认挑战');
 assert.notEqual(x.body().requestId,old.requestId);assert.equal(x.body().target,next.id);assert.equal(x.body().ticket,'e'.repeat(64));
});
test('龙之盛典 · 战斗数据改变时回单不能与预览串单，掉线还能只读核实是否已经记下',async()=>{
 const x=await open(joined());
 x.press('挑战第 1 位对手');x.press('确认挑战');
 const r=receipt(x.body()),saved=joined({battles:[r],version:2,teams:teams(1),rivals:[],morale:1});
 const mismatch=clone(r);mismatch.battle.rounds[0].attack.blocked=true;
 await x.reply(saved,{receipt:mismatch,replayed:false});
 assert.ok(x.e.button('核对原单'));x.press('查看今日赛况');await x.reply(saved);
 x.press('我的战报');assert.equal(x.e.all('.dcRecord').length,1);
 assert.equal(x.e.requests.filter(r=>r.options.body).length,1);
});
