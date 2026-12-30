const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const counter=require('./helpers/scene-counter.cjs');
const dir=__dirname+'/../public/legacy/';
const read=file=>fs.readFileSync(dir+file,'utf8');
const win={};vm.runInNewContext(read('local-personal-call.js')+'\n'+read('canvas/crystal/spell-page.js'),{window:win});
const app=win.BoxPersonalCall,copy=x=>JSON.parse(JSON.stringify(x));
const flush=()=>new Promise(r=>setImmediate(r));
const storage=()=>{
  const items=new Map();
  return {getItem:k=>items.get(k),removeItem:k=>items.delete(k),setItem:(k,v)=>items.set(k,v),items};
};
function click(x,...names){
  for(const name of names){const btn=x.btn(name);assert.ok(btn,'找不到 '+name);assert.ok(!btn.disabled);btn.click();}
}
async function setup(t){
  const {sceneActivity}=await import('./helpers/scene-activity.mjs');
  const x=sceneActivity(t),p=x.player('星光旅人','treeHouse'),sessionStorage=storage();
  const read=()=>x.store.getCrystalBall(p.account,p.context);
  const post=q=>x.store.crystalBallAction(p.account,copy(q),p.context);
  let serial=0;
  function act(action,extra){
    const requestId='partner-test-'+(++serial);
    return post({action,requestId,expectedRevision:p.profile().revision,...extra});
  }
  act('choose',{companion:'pkx'});act('recall');
  const client=()=>counter('crystal',p.profile().scene,'',{...win,sessionStorage},p.profile());
  const begin=async()=>{const c=client();await c.reply(read());return c;};
  const set=()=>act('setSpiritCall',{account:p.account,companion:'pkx',station:p.profile().server,scene:p.profile().scene,nick:[2,3],phrase:[4,2]});
  const qualify=(age=16,ring=true)=>{
    x.db.prepare('INSERT INTO citizen_growth(account,bonus_ms) VALUES(?,?) ON CONFLICT(account) DO UPDATE SET bonus_ms=excluded.bonus_ms').run(p.account,age*36000000);
    if(ring){
      const q=p.profile();q.inventory.items.push(['魔戒',12044,3]);
      x.db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(q),p.account);
    }
  };
  return {...x,p,sessionStorage,read,post,act,set,qualify,begin,client};
}

test('个性精灵面板 · 取名设咒只选词，未确认和改选别的月份不改旧伙伴',async t=>{
  const {begin,read,post,sessionStorage}=await setup(t),x=await begin();
  click(x,'选择3月');assert.ok(x.btn('取名设咒').disabled);
  click(x,'选择8月','取名设咒','昵称前半下一个','预览设置','再选词','取消');
  assert.equal(x.requests.length,1);assert.equal(read().spiritCall.version,0);
  click(x,'取名设咒');assert.equal(x.elements.some(e=>e.isConnected&&['input','textarea'].includes(e.tag)),false);
  x.btn('昵称前半上一个').onkeydown({key:'ArrowLeft',preventDefault(){}});
  click(x,'咒语后半下一个','预览设置','确定保存');
  const b=x.requests.at(-1).body;
  assert.deepEqual(copy(b.nick),[5,0]);assert.deepEqual(copy(b.phrase),[0,1]);
  assert.equal(sessionStorage.items.size,1);
  assert.ok([...sessionStorage.items.values()].every(v=>!v.includes('nick')&&!v.includes('phrase')));
  await x.reply(post(b));assert.equal(sessionStorage.items.size,0);
  assert.ok(x.btn('去对话栏'));click(x,'修改约定');
  assert.equal(x.btn('预览设置').disabled,true);
  click(x,'昵称前半下一个','咒语后半下一个','取消','昵称和咒语');
  assert.ok(x.elements.some(e=>e.isConnected&&e.className==='callName'&&e.textContent===app.title([5,0])));
  assert.ok(x.elements.some(e=>e.isConnected&&e.className==='invocation'&&e.textContent===app.call([0,1])));
  assert.equal(x.requests.length,2);
  click(x,'去对话栏');const msg=copy(x.messages.at(-1));
  assert.equal(msg.destination,'spiritCall');assert.equal(msg.target.scene,'treeHouse');assert.equal(msg.target.account,x.owner.account);
  assert.ok(!JSON.stringify(msg).includes('phrase'));
});

test('个性精灵面板 · 错单、串号、错词和回信夹带内容均不上屏，换站按原单查回',async t=>{
  const {begin,post,p}=await setup(t),x=await begin();
  click(x,'取名设咒','预览设置','确定保存');
  const b=x.requests.at(-1).body,ok=post(b);
  assert.equal(app.verify(ok,b),true);
  for(const change of [
    v=>{v.receipt.station=10;},v=>{v.receipt.account='other';},v=>{v.spiritCall.phrase=[4,2];},
    v=>{v.receipt.nick=[2,2];},v=>{v.ball.selected='mxx';},v=>{v.spiritCall.version=0;}
  ]){
    const bad=copy(ok);change(bad);assert.equal(app.verify(bad,b),false);
  }
  ok.receipt.station=99;await x.reply(ok);
  assert.ok(x.btn('核对收据'));assert.equal(x.adopted.length,0);
  p.visit('7',2);const y=await begin();click(y,'核对设置原单');
  const check=y.requests.at(-1).body;
  assert.equal(check.station,1);assert.equal(check.check,true);assert.equal(check.requestId,b.requestId);
  assert.equal(check.nick,undefined);assert.equal(check.phrase,undefined);
  await y.reply(post(check));assert.match(y.byId('hint').textContent,/第 1 站.+第 2 站/);
});

test('个性精灵面板 · 仅展示有效设置，老接口和月选尚未完成时保留原功能',async t=>{
  const {client,read}=await setup(t),x=client(),v=read();
  delete v.spiritCall;await x.reply(v);assert.ok(x.btn('召唤回来'));assert.ok(x.btn('寻找魔戒'));
  const y=client(),bad=read();bad.spiritCall.version=1;bad.spiritCall.nick=[100,2];await y.reply(bad);
  assert.ok(y.btn('重读伙伴'));assert.equal(y.btn('昵称和咒语'),undefined);
});

class Element {
  constructor(){this.children=[];this.handlers={};this.attrs={};this.value='';}
  append(...items){for(const n of items)n.parent=this;this.children.push(...items);}
  replaceChildren(...items){this.children=[];this.append(...items);}
  remove(){this.parent.children=this.parent.children.filter(e=>e!==this);}
  focus(){this.focused=true;}
  addEventListener(k,f){this.handlers[k]=f;}
  setAttribute(k,v){this.attrs[k]=v;}
  removeAttribute(k){delete this.attrs[k];}
}
function actor(x){
  const input=new Element(),menu=new Element(),events={},requests=[],adopted=[];
  const root={
    sessionStorage:x.sessionStorage,
    crypto:require('node:crypto').webcrypto,
    document:{createElement:()=>new Element(),getElementById:()=>menu},
    BoxOnline:{ready:true,room:{scene:'treeHouse',server:1}},
    BoxScenes:{current:'treeHouse'},
    BoxAPI:{
      getProfile:()=>x.p.profile(),
      adopt:p=>adopted.push(p),
      request:async(url,q)=>{
        requests.push({url,q:copy(q)});
        return q.body?x.post(q.body):x.read();
      }
    },
    addEventListener(k,f){events[k]=f;}
  };
  const c=app.composer(root,input);
  const tip=()=>menu.children.flatMap(n=>n.children).map(n=>n.textContent).join('');
  const enter=s=>{input.value=s;input.handlers.input();assert.ok(c.handle(s));assert.equal(input.value,'');};
  return {c,input,menu,root,requests,adopted,events,tip,enter};
}

test('对话栏 · 不吞普通草稿，删去前缀仍保持私密，Esc 清空，在本地拒绝空行、错词和过长行',async t=>{
  const x=await setup(t);x.qualify();x.set();
  const {c,input,requests,enter,tip,events}=actor(x);
  input.value='一起去湿地';c.start();assert.equal(input.value,'一起去湿地');assert.equal(c.active,false);
  input.value='';c.start();assert.equal(input.value,'精灵：');assert.equal(c.active,true);
  for(const s of ['','精灵:','精灵 ： ','精 灵：随便写','已删冒号','精灵：'+''.padStart(150,' ')]){
    enter(s);assert.ok(c.active);assert.match(tip(),/不会发给别人/);
  }
  assert.equal(requests.length,0);
  enter(app.call([1,1]));await flush();
  assert.match(tip(),/没对上/);assert.deepEqual(requests.map(r=>r.q.method),['GET']);
  assert.equal(x.p.profile().spirit||null,null);
  input.value='在编辑';input.handlers.keydown({key:'Escape',isComposing:true});assert.ok(c.active);
  input.handlers.keydown({key:'Escape',preventDefault(){}});assert.ok(!c.active);assert.equal(input.value,'');
  input.value=' 精灵 : ';input.handlers.input();assert.ok(c.active);
  events.pagehide();assert.equal(input.value,'');assert.equal(tip(),'');
  assert.ok(!x.sessionStorage.items.size);
});

test('对话栏 · 三十六组均可手写，前后空格及两种冒号兼容，连按只发一组序号',async t=>{
  const x=await setup(t);x.qualify();x.set();
  const {c,root,requests,adopted,tip,enter}=actor(x);
  const options=new Set();
  root.BoxAPI.request=async(url,q)=>{
    if(!q.body)return x.read();
    options.add(q.body.phrase.join(','));return x.post(q.body);
  };
  let revision=0;
  for(let i=0;i<6;i++)for(let j=0;j<6;j++){
    const q=x.read(),s=q.spiritCall;
    if(!app.same(s.phrase,[i,j])){
      x.act('setSpiritCall',{account:x.p.account,station:q.ball.server,scene:q.ball.scene,companion:'pkx',nick:[1,1],phrase:[i,j]});
    }
    assert.equal(app.privateSpiritLine(app.call([i,j]).slice(3)),true);
    const line=app.call([i,j]).replace('：',i%2?' : ':'　：');
    enter(' '+line+'　');enter(' '+line+'　');await flush();
    assert.match(tip(),/召唤成功/);assert.ok(!c.active);assert.equal(adopted.length,++revision);
    assert.equal(x.p.profile().spirit,'pkx');
    x.act('recall');
  }
  assert.equal(options.size,36);assert.equal(x.sessionStorage.items.size,0);
  assert.equal(requests.length,0);
});

test('对话栏 · 断线后仅按原站元数据查回，切场景或角色丢弃迟到回包',async t=>{
  const x=await setup(t);x.qualify();x.set();
  const a=actor(x),order=[];
  a.root.BoxAPI.request=async(url,q)=>{
    if(!q.body)return x.read();
    order.push(copy(q.body));x.post(q.body);throw Error('失联');
  };
  a.enter(app.call([4,2]));await flush();
  assert.match(a.tip(),/结果还没确认/);assert.equal(a.adopted.length,0);
  assert.equal(x.sessionStorage.items.size,1);
  const saved=JSON.parse([...x.sessionStorage.items.values()][0]);
  assert.equal(saved.requestId,order[0].requestId);
  assert.ok(!('phrase'in saved)&&!('nick'in saved));assert.equal(x.p.profile().spirit,'pkx');
  a.events['box:scenechanged']();assert.equal(a.tip(),'');
  x.p.visit('7',2);
  const b=actor(x);b.root.BoxScenes.current='7';b.root.BoxOnline.room={scene:'7',server:2};
  b.events['box:online-count']();assert.match(b.tip(),/核对召唤/);
  b.menu.children[0].children.find(n=>n.textContent==='核对召唤').onclick();
  await flush();
  assert.deepEqual(b.requests[0].q.body,{...saved,check:true});
  assert.match(b.tip(),/第 1 站.+第 2 站/);assert.equal(x.sessionStorage.items.size,0);
  assert.equal(b.adopted.length,1);assert.equal(b.adopted[0].server,2);
  x.act('recall');
  let reply;
  b.root.BoxAPI.request=()=>new Promise(r=>{reply=r;});
  b.enter(app.call([4,2]));b.events['box:logout']();reply(x.read());await flush();
  assert.equal(b.tip(),'');assert.equal(b.requests.length,1);assert.equal(x.p.profile().spirit||null,null);
});

test('对话栏 · 脚本缺失时照样拦截，面包机草稿、实时出入和服务端认同相同保护范围',async()=>{
  const game=read('local-game.js'),online=read('local-online.js');
  const {privateSpiritLine}=await import('../server/spirit-call-text.mjs');
  const src=game.slice(game.indexOf('  const privateCall='),game.indexOf('  function receiveChat('))+
    game.slice(game.indexOf('  function breadDraft('),game.indexOf('  function outsideQuick('));
  const frame={},field={value:''},sent=[];
  const w={BoxOnline:{sendChat:v=>sent.push(v)},BoxAPI:{getProfile:()=>({account:1})}};
  const frameName=/framePath\(\)!=='([^']+#mine)'/.exec(src)[1];
  const api=vm.runInNewContext(src+';({send,breadDraft,privateSpiritLine})',{
    window:w,$:k=>k==='#saySomething'?field:{contentWindow:frame},
    framePath:()=>frameName,profile:{account:1}
  });
  const guards=online.slice(online.indexOf('  function privateSpiritLine'),online.indexOf('  function send(packet)'));
  const onlineGuard=vm.runInNewContext(guards+';privateSpiritLine');
  for(const line of ['精灵：','精灵: ','精 灵　：  ','精靈︓','精\u200d灵：','精灵﹕','精灵∶','精灵；','晚风带路','精灵晚风带路','前缀'.repeat(35)+'精灵꞉']){
    for(const fn of [api.privateSpiritLine,onlineGuard,app.privateSpiritLine,privateSpiritLine])assert.equal(fn(line),true);
    field.value=line;
    assert.equal(api.breadDraft(frame,1),'');assert.equal(api.send(line,true),false);assert.equal(field.value,'');
  }
  assert.equal(sent.length,0);
  field.value='精灵是我最喜欢的伙伴';assert.equal(api.breadDraft(frame,1),field.value);
  assert.equal(api.send(field.value,true),true);assert.deepEqual(sent,['精灵是我最喜欢的伙伴']);
});
