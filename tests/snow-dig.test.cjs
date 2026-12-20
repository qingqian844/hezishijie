const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const dir=__dirname+'/../public/legacy/canvas/digTreasure/';
const tick=()=>new Promise(resolve=>setImmediate(resolve));
const defer=()=>{let resolve,reject;const promise=new Promise((r,j)=>{resolve=r;reject=j;});return {promise,resolve,reject};};
function setup(kinds=[0,4,1],extra={}){
  const html=fs.readFileSync(dir+'index.html','utf8'),elements={};
  const node=()=>({
    textContent:'',style:{setProperty(k,v){this[k]=v;}},className:'',attrs:{},children:[],showModal(){},
    setAttribute(k,v){this.attrs[k]=String(v);},replaceChildren(...children){this.children=children;},
    append(...children){this.children.push(...children);},focus(){elements.focus=this;},
    click(){if(!this.disabled)this.onclick?.();},
    key(key){this.onkeydown?.({key,preventDefault(){}});}
  });
  for(const [_,id] of html.matchAll(/\bid="([^"]+)"/g))elements[id]=node();
  const el=id=>elements[id];
  const doc={createElement:node,getElementById:el};
  const p={account:'local',server:1,scene:'snowMount'},messages=[],claims=[],ranks=[],events={},timers=new Map();
  const host={BoxAPI:{getProfile:()=>p},BoxScenes:{current:p.scene},postMessage:m=>messages.push(m)};
  const game={parent:host,addEventListener:(e,f)=>{events[e]=f;},BoxScoreboard:{show:(panel,id)=>ranks.push(id)}};
  let begins=0,now=0,random=0,seq=0;
  const pay={ready:Promise.resolve(p),msg:()=> '奖励未确认',begin(){begins++;return Promise.resolve({gameId:'digTreasure'});},
    async claimScore(score,opts){claims.push({score,...opts});return {reward:{coins:score/100,items:score?[{id:'12099'}]:[]}};},...extra};
  const api={getProfile:()=>p,request:async()=>({...p,games:[{id:'digTreasure',best:{score:800,place:2}}]})};
  Object.assign(game,{heziCoin:pay,BoxAPI:api});
  const math=Object.create(Math);math.random=()=>((kinds[random++%63]??5)+.3)/6;
  const c=vm.createContext({window:game,parent:host,document:doc,heziCoin:pay,BoxAPI:api,location:{origin:'http://local'},
    Math:math,Date:{now:()=>now},Audio:class{play(){return Promise.resolve();}},
    setTimeout:(fn,ms)=>{timers.set(++seq,{fn,at:now+ms});return seq;},clearTimeout:n=>timers.delete(n)});
  vm.runInContext(fs.readFileSync(dir+'snow.js','utf8'),c);
  async function advance(ms){
    const limit=now+ms;
    for(let i=0;i<2000;i++){
      const [id,t]=[...timers].sort((a,b)=>a[1].at-b[1].at)[0]||[];
      if(!t||t.at>limit){now=limit;await tick();return;}
      now=t.at;timers.delete(id);t.fn();
    }
    throw Error('timer did not stop');
  }
  async function begin(){await tick();el('start').click();el('start').click();await tick();}
  return {el,advance,begin,claims,messages,events,ranks,cells:()=>el('snowArea').children,p,clock:ms=>{now+=ms;},timers,get begins(){return begins;}};
}

test('雪地挖宝从开始时领票，五秒记忆后才可挖；空格和地雷不用翻完，最后一件立刻收工',async()=>{
  const g=setup(),{el,cells}=g;
  assert.equal(g.begins,0);await g.begin();assert.equal(g.begins,1);
  const board=cells();assert.equal(board.length,63);
  board[0].click();await g.advance(4999);
  assert.match(board[0].attrs['aria-label'],/樱桃/);assert.equal(g.claims.length,0);
  await g.advance(1);assert.match(board[0].attrs['aria-label'],/积雪/);
  assert.ok(board.every(b=>!/地雷|樱桃|甜甜圈/.test(b.attrs['aria-label'])));
  board[0].key('ArrowDown');assert.equal(el('focus'),board[9]);
  board[9].key('ArrowRight');assert.equal(el('focus'),board[10]);
  board[0].click();board[0].click();board[3].click();board[2].click();board[1].click();
  await g.advance(1000);
  assert.deepEqual(g.claims,[{gameId:'digTreasure',score:200,renew:false}]);
  assert.match(el('resultTitle').textContent,/挖齐/);assert.match(el('receipt').textContent,/2 盒币.*冰西瓜/);
  assert.equal(el('best').textContent,'800');
  assert.match(board[3].attrs['aria-label'],/空/);
  el('ranking').click();assert.deepEqual(g.ranks,['digTreasure']);
  el('leave').click();assert.equal(g.messages.at(-1).type,'box-world-close-game');
});

test('地雷后不能连点加分，返回本局成绩，重开不带入上一局的动画、计数或票据',async()=>{
  const g=setup();await g.begin();await g.advance(5000);
  const old=g.cells();old[0].click();old[1].click();old[2].click();
  await g.advance(3000);assert.equal(g.claims.length,1);assert.equal(g.claims[0].score,100);
  assert.match(g.el('resultTitle').textContent,/地雷/);
  g.el('again').click();g.el('again').click();await tick();assert.equal(g.begins,2);
  assert.equal(g.el('points').textContent,'0');assert.equal(g.el('cherry').textContent,'0');
  await g.advance(5000);old[2].click();g.cells()[1].click();await g.advance(2500);
  assert.deepEqual(g.claims.map(c=>c.score),[100,0]);assert.doesNotMatch(g.el('receipt').textContent,/冰西瓜/);
});

test('超时以实际时钟为准，后台切回后的点击不计分，超时与最后一铲不重复提交',async()=>{
  const g=setup([0,1,2,3,4]);await g.begin();await g.advance(5000);
  g.cells()[2].click();g.cells()[3].click();await g.advance(1150);
  assert.equal(g.el('hazel').textContent,'1');assert.equal(g.el('kiwi').textContent,'1');
  g.clock(120000);g.cells()[1].click();await tick();
  assert.equal(g.claims.length,1);assert.equal(g.claims[0].score,200);
  assert.equal(g.el('time').textContent,'0');assert.match(g.el('resultTitle').textContent,/时间/);
  const race=setup([0]);await race.begin();await race.advance(124999);race.cells()[0].click();
  await race.advance(3500);assert.equal(race.claims.length,1);assert.equal(race.claims[0].score,100);
});

test('服务端未确认不能先报成功，重试不新开局，读榜不发奖',async()=>{
  let n=0;const task=defer();
  const g=setup([0,4],{claimScore:async s=>{assert.equal(s,100);if(++n===1)throw Error('network');return task.promise;}});
  await g.begin();await g.advance(5000);g.cells()[0].click();await g.advance(2000);
  assert.equal(n,1);assert.ok(!g.el('retry').hidden);assert.match(g.el('receipt').textContent,/未确认/);
  g.el('retry').click();g.el('retry').click();await tick();assert.equal(n,2);assert.equal(g.begins,1);
  assert.ok(g.el('again').disabled);g.el('ranking').click();assert.equal(n,2);
  task.resolve({reward:{coins:1,items:[]}});await tick();assert.match(g.el('receipt').textContent,/1 盒币/);
  assert.equal(g.el('retry').hidden,true);assert.equal(g.el('again').disabled,false);
});

test('中途离开、只看封面、开局失败、换人和过期响应不能进局或结算',async()=>{
  const g=setup([0]);await g.begin();await g.advance(5100);
  g.events.pagehide();g.cells()[0].click();await g.advance(140000);assert.equal(g.claims.length,0);
  const late=defer(),next=setup([0],{begin:()=>late.promise});await next.begin();
  next.p.account='different';late.resolve({gameId:'digTreasure'});await tick();assert.equal(next.cells().length,0);
  const failed=setup([],{begin:async()=>{throw Error('offline');}});
  await failed.begin();assert.equal(failed.cells().length,0);assert.equal(failed.el('start').disabled,false);
  assert.ok(failed.el('prompt').textContent.length>0);
});

test('没有宝物的极端随机盘仍有可挖的格子；只记本局成绩，不读取共用本机最高分',async()=>{
  const g=setup(Array(63).fill(4));await g.begin();
  assert.ok(g.cells().some(b=>b.attrs['aria-label'].includes('樱桃')));
  assert.equal(g.el('best').textContent,'800');
  const html=fs.readFileSync(dir+'index.html','utf8');assert.match(html,/data-manual-start/);
  assert.doesNotMatch(html,/localStorage|sweetalert|jquery|unsafe-eval/i);
});

test('失去回执后服务端已入账或仓库满时，只能返回核对，不重复提交',async()=>{
  for(const [code,re] of [['TICKET_USED',/已结算/],['ISLAND_FULL',/背包已满/]]){
    const g=setup([0],{claimScore:async()=>{throw {code};}});
    await g.begin();await g.advance(5000);g.cells()[0].click();await g.advance(1100);
    assert.match(g.el('receipt').textContent,re);
    assert.equal(g.el('retry').hidden,true);assert.equal(g.el('again').disabled,true);
    g.el('leave').click();assert.equal(g.messages.length,1);
  }
});
