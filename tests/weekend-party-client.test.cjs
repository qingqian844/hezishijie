const test=require('node:test'),assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto'),vm=require('node:vm'),{readFileSync}=require('node:fs');
const source=readFileSync('public/legacy/canvas/weekend-party.js','utf8');
const settle=()=>new Promise(done=>setImmediate(done));
function node(tag,id=''){
  const cls=new Set();
  return {tag,id,children:[],attrs:{},isConnected:true,disabled:false,textContent:'',hidden:false,
    offsetWidth:100,offsetHeight:100,classList:{add:k=>cls.add(k),remove:k=>cls.delete(k),contains:k=>cls.has(k)},
    addEventListener(k,fn){this[k]=fn;},setAttribute(k,v){this.attrs[k]=v;},getAttribute(k){return this.attrs[k];},focus(){},
    appendChild(e){this.append(e);return e;},append(...a){for(const item of a){this.children.push(item);item.parentElement=this;}},
    remove(){this.isConnected=false;for(const x of this.children)x.isConnected=false;
      if(this.parentElement)this.parentElement.children=this.parentElement.children.filter(x=>x!==this);},
    replaceChildren(...a){this.textContent='';for(const x of this.children)x.all().forEach(y=>y.isConnected=false);this.children=[];this.append(...a);},
    all(){return [this,...this.children.flatMap(x=>x.all())];},
    contains(x){return this.all().includes(x);},
    querySelectorAll(type){return this.all().filter(x=>x.tag===type);}};
}
function key(value){return {key:value,preventDefault(){this.handled=true;},stopImmediatePropagation(){this.stopped=true;}};}
async function setup(t,at='square',landing='',hook=null){
  const {sceneActivity}=await import('./helpers/scene-activity.mjs');
  const x=sceneActivity(t),a=x.player('梧桐','square');a.visit(at,19);
  const main=node('main','party'),body=node('body'),field=node('aside','field'),events={},sent=[],calls=[];
  for(const id of ['nav','content','note','leave'])main.append(node(id==='leave'?'button':'div',id));
  for(const id of ['place','riddle','fieldNote','cancel'])field.append(node(id==='cancel'?'button':'p',id));
  body.append(main,field);
  const find=id=>body.all().find(k=>k.id===id);
  const get=id=>{const el=find(id);assert.ok(el,'missing '+id);return el;};
  const text=id=>get(id).all().map(el=>el.textContent||'').join('');
  const map=node('div','mapContainer'),layer=node('div','game2'),frame=node('iframe');
  map.append(layer);layer.append(frame);
  const sites={};
  for(const id of ['moodnote','treeHouse','rainmaking','rain']){
    const spot=node('div',id);spot.setAttribute('aria-label',id==='moodnote'?'心情面包机':id);
    sites[id]=spot;map.append(spot);
  }
  const read=()=>x.store.getWeekendParty(a.account,a.context);
  const send=b=>x.store.weekendPartyAnswer(a.account,b,a.context);
  const {account,scene,server}=a.profile(),state={account,scene,server};
  const parent={document:{createElement:t=>node(t),getElementById:id=>map.all().find(n=>n.id===id)},
    BoxScenes:{current:scene},BoxOnline:{ready:true,room:{scene,server},sceneEpoch:'v1'},
    BoxAPI:{getProfile:()=>state,async request(url,o){
      assert.equal(o.adoptProfile,false);
      const b=o.body&&structuredClone(o.body);calls.push(b);
      assert.equal(url,b?'/api/weekend-party/answer':'/api/weekend-party');
      assert.equal(o.method,b?'POST':'GET');
      const d=structuredClone(b?send(b):read());return hook?hook(d,b):d;
    }},postMessage(data,origin){sent.push([structuredClone(data),origin]);},
    addEventListener(k,f){events[k]=f;},removeEventListener(k){delete events[k];}};
  const env={location:{origin:'http://127.0.0.1',hash:landing},document:{body,createElement:t=>node(t),getElementById:find},
    crypto:{randomUUID},parent,frameElement:frame,addEventListener(k,f){this[k]=f;}};
  env.window=env;vm.runInNewContext(source,env);await settle();
  const press=async(...ids)=>{for(const id of ids){const el=get(id);assert.equal(el.disabled,false,id);el.click();await settle();}};
  const inspect=id=>{const e={...key(''),target:sites[id]};events.click(e);
    assert.ok(e.handled&&e.stopped);};
  return {get,find,env,main,field,layer,sites,inspect,text,press,events,read,state,parent,calls,sent,hook:f=>hook=f};
}
test('跨年六场 · 六封邀请函、早期日程入口与场景旅程不带答案',async t=>{
  const {press,text,get,calls,sent,state}=await setup(t);
  for(const id of ['novel','songs','secret','dance','year','stars'])assert.ok(get('open-'+id));
  assert.match(text('content'),/原报.*本机/);
  await press('open-secret','start','find');
  assert.equal(calls.length,1);
  assert.deepEqual(sent,[[{type:'box-world:journey-go',rule:'weekendParty',destination:'secret-0',target:state},'http://127.0.0.1']]);
  await press('all','desk');assert.equal(sent[1][0].destination,'desk');
});

test('跨年六场 · 观察只标出真实物件，收起、重选、数字键和确认分开',async t=>{
  const {press,events,text,inspect,get,sites,calls,main,layer,read,env}=await setup(t,'7','#secret-0');
  assert.ok(main.hidden&&layer.classList.contains('party-looking'));
  assert.ok(sites.moodnote.classList.contains('party-sight'));assert.equal(sites.rain.children.length,0);
  inspect('rain');assert.match(text('fieldNote'),/有编号/);
  await press('cancel','find');inspect('rainmaking');
  assert.equal(calls.length,1);assert.equal(events.click,undefined);
  await press('reselect');env.keydown(key('2'));
  assert.match(text('content'),/心情面包机/);
  assert.equal(layer.classList.contains('party-looking'),false);assert.equal(sites.moodnote.children.length,0);
  const b=get('submit');b.click();b.click();await settle();
  assert.equal(read().party.program[2].step,1);assert.equal(calls.length,2);
  assert.deepEqual(calls[1].picks,['moodnote']);
  await press('next','find');assert.equal(calls.length,2);
});

test('跨年六场 · 现场变动或离开房间时还原原标牌和点击，不补交选择',async t=>{
  const x=await setup(t,'7','#secret-0');
  x.parent.BoxOnline.sceneEpoch='v2';x.inspect('moodnote');
  assert.match(x.text('content'),/连接有变化/);assert.equal(x.calls.length,1);
  assert.ok(!x.main.hidden&&x.field.hidden);
  await x.press('reload','start','find');x.state.scene='1';
  x.events['box:scenechanged']({type:'box:scenechanged'});
  assert.deepEqual(Object.keys(x.events),[]);assert.equal(x.calls.length,2);
  assert.equal(x.layer.classList.contains('party-looking'),false);assert.equal(x.sites.moodnote.children.length,0);
});

test('跨年六场 · 不使用跨场旧链接，缺少实际物件时不提供代答',async t=>{
  const x=await setup(t,'7','#secret-1');
  assert.equal(x.events.click,undefined);
  await x.press('start');x.sites.rainmaking.hidden=true;await x.press('find');
  assert.match(x.text('content'),/物件还没到齐/);
  assert.equal(x.calls.length,1);assert.equal(x.events.click,undefined);
});

test('跨年六场 · 错期、错物、断线与迟到回执不推进页面，用同一原单恢复',async t=>{
  const x=await setup(t,'7','#secret-0');
  x.inspect('moodnote');
  let attempt=0;
  x.hook(d=>{
    switch(++attempt){
      case 1:throw Error('offline');
      case 2:d.receipt={...d.receipt,issue:'75'};break;
      case 3:d.receipt={...d.receipt,picks:['treeHouse']};break;
      case 4:d.party.program[2].card.options[0]='rainmaking';break;
      case 5:d.party.program[2].step=2;break;
    }
    return d;
  });
  await x.press('submit','retry','retry','retry','retry','retry');
  assert.match(x.text('content'),/原单已核对/);assert.equal(x.read().party.program[2].turn,1);
  for(const b of x.calls.slice(2))assert.deepEqual(b,x.calls[1]);
  let resolve;
  x.hook(d=>new Promise(done=>resolve=()=>done(d)));await x.press('all','reload');
  x.events['box:logout']({type:'box:logout'});resolve();await settle();
  assert.equal(x.text('content'),'');assert.equal(x.events.click,undefined);
});

test('跨年六场 · 方向键记步、退步重看、星座座次、图猜标题均须主动确认',async t=>{
  const x=await setup(t);
  await x.press('open-dance','start','remember','pick-2','undo','again','remember');
  for(const k of ['ArrowUp','ArrowRight','ArrowDown'])x.env.keydown(key(k));
  assert.equal(x.calls.length,1);await x.press('submit');assert.match(x.text('content'),/答对/);
  await x.press('all','open-stars','start','pick-3');assert.ok(x.get('pick-3').disabled);
  await x.press('pick-1','pick-0','pick-2','submit');assert.match(x.text('content'),/白羊座/);
  await x.press('all','open-songs');assert.match(x.text('content'),/不播放歌曲/);
  await x.press('start');x.env.keydown(key('2'));await x.press('submit');
  assert.equal(x.read().party.program[1].step,1);
  const html=readFileSync('public/legacy/canvas/weekend-party.html','utf8');
  assert.doesNotMatch(html+source,/<audio|<video|AudioContext|\.mp3|\.wav|\.ogg/);
});

function route(scene='square',hash=''){
  const game=readFileSync('public/legacy/local-game.js','utf8');
  const fn=game.match(/^  const weekendPartyPage=[\s\S]*?^  \}\r?\n  const weekendDeskPage=[^\r\n]+;/m)[0];
  const page=fn.match(/weekendPartyPage='([^']+)'/)[1],desk=fn.match(/weekendDeskPage='([^']+)'/)[1];
  const actor={account:'7517654',server:8,scene},calls=[];
  const env={scene,path:page+hash,framePath:()=>env.path,closeFrame(){calls.push('close');},stop(){},
    journeyActor:t=>t.scene===scene&&t.account===actor.account&&t.server===actor.server?actor:null,
    mapPermission:()=>'',topTrip:(to,arrive)=>{calls.push(to);arrive();},openYinweiFrame:(src,title,place)=>calls.push([src,place])};
  vm.runInNewContext(fn,env);
  return {calls,env,page,desk,go:(v,t={})=>env.visitWeekendParty(v,{...actor,...t})};
}
test('跨年六场 · 本机旅程只收本期本人原站发来的地点，回到旧日程走广场',()=>{
  const x=route();x.go('secret-0',{server:6});x.go('year-3',{scene:'book'});x.go('year-99');x.go('toString');
  assert.deepEqual(x.calls,[]);
  x.go('secret-0');assert.deepEqual(x.calls,['close','7',[x.page+'#secret-0','7']]);
  const a=route('7','#secret-0');
  a.go('secret-1');assert.deepEqual(a.calls,['close','treeHouse',[a.page+'#secret-1','treeHouse']]);
  const y=route('1','#year-1');
  y.go('desk');assert.deepEqual(y.calls,['close','square',[y.desk,'square']]);
  const z=route('7','#secret-2');z.go('year-3');assert.deepEqual(z.calls,[]);
});
test('跨年六场 · 从 75 期广场日程和错站提示均能找到跨年场，旧期按钮同时保留',()=>{
  const desk=readFileSync('public/legacy/canvas/weekend-desk.js','utf8');
  assert.match(desk,/tool\('yearEnd','跨年六场',\(\)=>go\('yearEnd'\)/);
  assert.match(desk,/button\(nav,'november','十一月三场'/);
  const game=readFileSync('public/legacy/local-game.js','utf8');
  assert.match(game,/if\(v==='yearEnd'\).*openYinweiFrame\(weekendPartyPage/);
  assert.match(game,/if\(rule==='weekendParty'\)return visitWeekendParty\(v,target\)/);
});
