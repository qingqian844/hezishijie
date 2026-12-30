const test=require('node:test');
const assert=require('node:assert/strict');
const {setup,settle}=require('./helpers/tower-client-fixture.cjs');

const mock=(search='')=>setup({script:'canvas/yinwei/records.js',appId:'records',scene:'meditationRoom',search});
const rewards=()=>({xp:119,orders:10,coins:56,luck:2,capsules:1,pieces:0,hearts:0});
const peer=()=>({name:'小松果',account:'2345678',level:11});
const row=()=>({...peer(),kind:'dojo',outcome:'won',sent:true,at:Date.parse('2026-12-13T16:09:00Z'),rewards:rewards()});
const packet=(view={})=>({records:{account:'1234567',scene:'meditationRoom',server:1,
 tab:'history',direction:'all',page:1,pages:1,total:1,rows:[row()],...view}});
async function answer(e,data=packet(),req=e.requests.at(-1)){
 assert.equal(req.options.adoptProfile,false);assert.equal(req.options.body,undefined);
 e.ack(req,data);await settle();
}
function pick(e,label){
 const b=e.button(label);assert.ok(b&&!b.disabled,'Missing '+label+' in '+e.app.textContent);b.click();
}

test('查好友勋章从战绩另读本人进度，不推测好友关系或为守方记分',async()=>{
 const e=mock();await answer(e);
 const b=e.button('查好友勋章');assert.ok(b);
 pick(e,'收到的');b.click();assert.equal(e.messages.length,0);
 await answer(e,packet({direction:'received',rows:[{...row(),sent:false,rewards:{...rewards(),xp:0,orders:0,coins:0,luck:0,capsules:0,hearts:0}}]}));
 pick(e,'查好友勋章');
 assert.deepEqual(e.messages.at(-1).data,{type:'box-world:journey-go',rule:'challenge-wall',destination:'challenge',
  target:{account:'1234567',server:1,scene:'meditationRoom'}});
 assert.equal(e.requests.length,2);
});

test('挑战记录只读个人回执，按北京时间显示，状态切换撤销旧入口。重访返回原筛选',async()=>{
 const e=mock();
 assert.equal(e.requests[0].url,'/api/kunta/records?tab=history&page=1&direction=all');
 await answer(e);
 assert.match(e.app.textContent,/我挑战 小松果.*2026-12-14 00:09/);
 assert.match(e.app.textContent,/经验 \+119.*密令 \+10.*盒币 \+56.*运气点 \+2.*扭蛋币 \+1/);
 const old=e.button('去看看');
 pick(e,'收到的');assert.match(e.requests.at(-1).url,/direction=received/);
 old.click();assert.equal(e.replacements.length,0);
 const received={...row(),sent:false,rewards:Object.fromEntries(Object.keys(rewards()).map(k=>[k,0]))};
 await answer(e,packet({direction:'received',rows:[received]}));
 assert.match(e.app.textContent,/挑战我 · 小松果.*守方不发奖励/);
 pick(e,'回访');assert.equal(e.saveAccess,0);
 assert.deepEqual(e.replacements,['sparring.html?records=history&page=1&direction=received&target=2345678']);
 e.emit('box:social',{type:'social-changed'});assert.equal(e.requests.length,2);
});

test('道场战绩按本次回执显示勇气之翼，五行可混排旧记录和联机奖励',async()=>{
 const e=mock();
 const rows=[119,56,3,100].map((xp,i)=>({...row(),account:String(2345678+i),outcome:i===1?'lost':'won',
  rewards:{...rewards(),xp,wingTenths:xp}}));
 rows.push({...row(),kind:'duel',sent:false,rewards:{...rewards(),xp:0,coins:0,orders:0,hearts:8}});
 await answer(e,packet({total:5,rows}));
 assert.deepEqual(e.all('.reward .wings').map(n=>n.textContent),
  ['勇气之翼 +11.9','勇气之翼 +5.6','勇气之翼 +0.3','勇气之翼 +10']);
 assert.match(e.app.textContent,/快乐之心 \+8/);
 assert.equal(e.all('.visit').length,5);
 pick(e,'刷新');await answer(e);
 assert.doesNotMatch(e.app.textContent,/勇气之翼/);
 assert.match(e.app.textContent,/经验 \+119/);
 assert.equal(e.saveAccess,0);
});

test('战绩拒绝守方、联机和错配的翼数，重读正常记录后仍能拜访',async()=>{
 for(const [wingTenths,patch] of [[119,{sent:false}],[119,{kind:'duel'}],[119,{outcome:'draw'}],
    [null],['119'],[0],[-1],[11.9],[175],[120]]){
  const e=mock();await answer(e,packet({rows:[{...row(),...patch,rewards:{...rewards(),wingTenths}}]}));
  assert.match(e.app.textContent,/需要重新核对/);
  assert.equal(e.all('article').length,0);
  pick(e,'重新读取');await answer(e);pick(e,'去看看');
  assert.equal(e.replacements.length,1);
 }
});

test('回访第三页、向前、切榜、找本人、隐藏名次。迟到的旧页不抢当前标签',async()=>{
 const e=mock('?tab=history&page=3&direction=sent');
 await answer(e,packet({direction:'sent',page:3,pages:3,total:11}));
 assert.equal(e.button('末页').disabled,true);pick(e,'上一页');const late=e.requests.at(-1);
 assert.match(late.url,/page=2&direction=sent/);
 pick(e,'等级排名');assert.equal(e.requests.at(-1).url,'/api/kunta/records?tab=levels&page=1');
 const list=Array.from({length:8},(_,i)=>({...peer(),account:String(5000000+i),rank:i+1}));
 list[2]={rank:3,hidden:true};
 const rank={tab:'levels',rank:9,total:9,pages:2,rows:list};
 await answer(e,packet(rank));assert.match(e.app.textContent,/第 9 名.*资料已隐藏/);
 assert.equal(e.all('.visit').length,7);
 await answer(e,packet(),late);assert.equal(e.all('.visit').length,7);
 pick(e,'找到我');assert.match(e.requests.at(-1).url,/levels&page=2$/);
 await answer(e,packet({...rank,page:2,rows:[{account:'1234567',name:'小飞',level:2,rank:9}]}));
 assert.match(e.get('.mine').textContent,/9小飞Lv2我/);
 pick(e,'场次排名');await answer(e,packet({tab:'wins',rank:null,total:1000,pages:125,rows:list.map(r=>r.hidden?r:{...r,wins:7})}));
 assert.equal(e.button('找到我'),undefined);assert.match(e.app.textContent,/未进前 1000 名.*7 胜/);
 e.all('button').find(v=>v.className==='visit').click();
 assert.deepEqual(e.replacements,['sparring.html?records=wins&page=1&direction=sent&target=5000000']);
});

test('空记录可选道场，未登记只可去密道。账号、房间和方向错位及残缺奖励均不显示',async()=>{
 const empty=mock();await answer(empty,packet({total:0,rows:[]}));pick(empty,'选择道场');
 assert.deepEqual(empty.replacements,['sparring.html?records=history&page=1&direction=all']);
 const first=mock();first.requests[0].reject(Object.assign(new Error(),{code:'KUNTA_VISIT_ENROLL'}));await settle();
 pick(first,'前往密道');assert.equal(first.messages[0].data.scene,'midao');
 for(const patch of [{account:'1234568'},{server:2},{scene:'towerHall'},{direction:'sent'},{pages:2},{page:0},
  {rows:[{...row(),rewards:{}}]},{rows:[{...row(),account:'outside'}]},{rows:[{...row(),outcome:'pending'}]}]){
  const e=mock();await answer(e,packet(patch));
  assert.match(e.app.textContent,/需要重新核对/);assert.equal(e.all('article').length,0);
  pick(e,'重新读取');await answer(e);assert.equal(e.all('article').length,1);
 }
});

test('退出、换站和离开道场后不显示迟到记录，好友状态变化会重新读取',async()=>{
 for(const leave of [e=>pick(e,'关闭战绩'),e=>e.update({server:2}),e=>e.emit('box:scenechanged',{id:'midao'}),e=>e.emit('box:logout')]){
  const e=mock();await answer(e);
  const old=e.button('去看看');
  e.emit('box:social',{type:'social-changed'});assert.equal(e.requests.length,2);
  leave(e);await answer(e);old.click();
  assert.equal(e.app.textContent,'');assert.equal(e.replacements.length,0);assert.equal(e.saveAccess,0);
 }
});
