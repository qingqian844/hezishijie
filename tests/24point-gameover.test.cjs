const test=require('node:test');
const assert=require('node:assert/strict');

async function harness(highScore='99',online=false){
  const {mount}=await import('../public/legacy/canvas/24point/all.js');
  const {solve}=await import('../public/legacy/canvas/24point/rules.mjs');
  const storage=new Map([['highScore',highScore]]),intervals=new Map(),byId=new Map(),events={},pending=[],requests=[],adopted=[];
  let clock=0,seq=0;
  class El{
    constructor(){this.children=[];this.textContent='';this.attrs={};this.hidden=false;}
    append(...kids){this.children.push(...kids);}
    replaceChildren(...kids){this.children=kids;}
    setAttribute(k,v){this.attrs[k]=v;}
    click(){if(!this.disabled)this.onclick?.();}
    focus(){this.focused=true;}
  }
  const $=id=>{if(!byId.has(id))byId.set(id,new El());return byId.get(id);};
  const api={request:(url,opts={})=>new Promise((resolve,reject)=>{requests.push({url,...opts});pending.push({resolve,reject});})};
  const profile={account:'7301001',name:'算牌小熊',server:1,scene:'coffee',coins:200,revision:1};
  const host={BoxScenes:{current:'coffee'},BoxAPI:{getProfile:()=>profile,adopt:p=>{adopted.push(p);Object.assign(profile,p);}},
    addEventListener:(name,f)=>events[name]=f,removeEventListener:name=>delete events[name]};
  const root={parent:online?host:null,BoxAPI:api,document:{getElementById:$,createElement:()=>new El()},
    crypto:require('node:crypto').webcrypto,performance:{now:()=>clock},Date:{now:()=>clock},
    setInterval(fn,delay){const id=++seq;intervals.set(id,{fn,delay});return id;},clearInterval:id=>intervals.delete(id),
    addEventListener:host.addEventListener,removeEventListener:host.removeEventListener,
    localStorage:{getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,String(v))}};
  root.parent||=root;
  mount(root);
  const tick=(ms=1000)=>{clock+=ms;for(const timer of [...intervals.values()])timer.fn();};
  const flush=()=>new Promise(r=>setImmediate(r));
  const reply=async value=>{pending.shift().resolve(value);await flush();};
  const cards=()=>$('cards').children;
  const input=t=>{for(const x of t)(typeof x==='number'?cards()[x]:$('operators').children['+-*/()'.indexOf(x)]).click();};
  const answer=()=>{input(solve(cards().map(c=>Number(c.textContent))));$('confirm').click();};
  return {$,storage,events,intervals,profile,requests,pending,adopted,tick,reply,flush,cards,input,answer};
}
test('90 秒超时只执行一次，未答对的当前题不算入已解决题数；仅练习保留本机记录',async()=>{
  const h=await harness('9'),{$}=h;
  $('begin').click();h.answer();
  assert.equal($('score').textContent,'15');assert.equal($('level').textContent,'2');
  assert.equal(h.intervals.size,1);
  h.tick(89000);assert.equal($('shutdowm').textContent,'1');h.tick();
  assert.equal($('shutdowm').textContent,'0');assert.equal($('overScore').textContent,'15');
  assert.equal($('overLevel').textContent,'1');assert.equal($('result').hidden,false);
  assert.equal(h.storage.get('highScore'),'15');assert.equal(h.intervals.size,0);
  h.tick(10000);assert.equal(h.intervals.size,0);assert.equal(h.requests.length,0);
});
test('重新开始只有一只时钟，换牌和查看帮助不能延长 90 秒，低分不覆盖最高分',async()=>{
  const h=await harness('100'),{$}=h;
  $('begin').click();h.tick(70000);$('refresh').click();$('help').click();
  assert.equal($('shutdowm').textContent,'20');h.tick(21000);
  assert.equal(h.intervals.size,0);assert.equal($('overLevel').textContent,'0');
  $('restart').click();assert.equal(h.intervals.size,1);assert.equal($('score').textContent,'0');
  assert.equal(h.storage.get('highScore'),'100');h.events.pagehide();assert.equal(h.intervals.size,0);
});
test('计时在结算绘制前停止；存储不可写不阻断结算，关闭后不能重复得分',async()=>{
  const h=await harness(),{$}=h;
  $('begin').click();h.storage.set=()=>{throw Error('storage unavailable');};
  let n=0;Object.defineProperty($('overScore'),'textContent',{set(){assert.equal(h.intervals.size,0);n++;}});
  h.tick(90000);h.tick();$('confirm').click();assert.equal(n,1);assert.equal(h.requests.length,0);
});
function state(h,id='test-round-12345'){
  return {profile:{...h.profile},desk:{round:{id,cards:[3,3,8,8],startsAt:0,endsAt:90000,canAnswerAt:5000},
    now:0,score:0,solved:0,today:0,best:0,rows:[]}};
}
test('同点数只退回最后一张；答对分数题只发一次，确认前不预发，跨场景迟到响应不采用',async()=>{
  const h=await harness('1234',true),{$}=h;
  assert.equal(h.requests[0].url,'/api/point24');
  await h.reply(state(h));assert.equal($('highScore').textContent,'0');
  h.input([0,'+',1]);$('back').click();
  assert.deepEqual(h.cards().map(b=>b.disabled),[true,false,false,false]);
  $('clear').click();h.input([2,'/','(',0,'-',3,'/',1,')']);
  $('confirm').click();assert.equal(h.requests.length,1);
  h.tick(5000);$('confirm').click();$('confirm').click();
  assert.equal(h.requests.length,2);assert.equal(h.requests[1].body.action,'answer');
  assert.equal($('score').textContent,'0');assert.equal(h.adopted.length,0);
  h.profile.scene='3';h.events['box:scenechanged']();
  const late=state(h,'test-round-22222');late.profile.scene='coffee';late.profile.coins=210;
  late.receipt={...h.requests[1].body,points:15,coins:10};late.desk.score=15;
  await h.reply(late);assert.equal(h.adopted.length,0);assert.equal(h.intervals.size,0);
});
test('断线时使用同一张收据复核，显示真实收入、任务提示和本服排名；未确认的下一题不抢跑',async()=>{
  const h=await harness('0',true),{$}=h;
  await h.reply(state(h));h.tick(6500);h.answer();
  const sent=h.requests[1].body;
  h.pending.shift().reject(Error('连接断开'));await h.flush();
  assert.equal($('retry').hidden,false);$('retry').click();
  assert.deepEqual(h.requests[2].body,sent);
  const result=state(h,'test-round-22222');Object.assign(result.profile,{revision:2,coins:210});
  result.receipt={requestId:sent.requestId,action:sent.action,points:15,coins:10,taskAdvanced:true};
  Object.assign(result.desk,{score:15,solved:1,today:15,best:15,rows:[{name:'茶茶',points:15,solved:1,mine:true}]});
  await h.reply(result);
  assert.equal(h.profile.coins,210);assert.equal(h.adopted.length,1);assert.equal($('level').textContent,'2');
  assert.match($('note').textContent,/10 盒币.*任务/);assert.equal($('rank').children.length,1);
  assert.equal(h.intervals.size,1);assert.equal($('highScore').textContent,'15');
});

test('牌桌入口落在咖啡馆黄桌旁，解题后题号和结算都显示实际解决数，帮助不清空算式',async()=>{
  const fs=require('node:fs'),path=require('node:path'),root=path.join(__dirname,'../public/legacy/');
  const css=fs.readFileSync(path.join(root,'css/scene.css'),'utf8');
  assert.match(css,/#mapContainer>#g24point\s*\{[^}]*position:absolute;[^}]*top:17\dpx/);
  assert.match(css,/#mapContainer>#g24point::after\s*\{[^}]*content:"24点"/);
  assert.match(fs.readFileSync(path.join(root,'local-game.js'),'utf8'),/id==='g24point'[\s\S]{0,158}openYinweiFrame\([^;]*'coffee'\)/);
  const h=await harness('0'),{$}=h;
  $('begin').click();h.input([3,'+']);const text=$('formula').textContent;
  $('help').click();$('begin').click();assert.equal($('formula').textContent,text);
  $('clear').click();h.answer();h.answer();$('finish').click();
  assert.equal($('level').textContent,'2');assert.equal($('overLevel').textContent,'2');
});
