const test=require('node:test'),assert=require('node:assert/strict');
const vm=require('node:vm'),fs=require('node:fs'),{DatabaseSync}=require('node:sqlite');
const {dom,settle}=require('./helpers/tower-client-fixture.cjs');
const read=name=>fs.readFileSync('public/legacy/'+name,'utf8');
const script=read('canvas/coffee-quiz.js'),answer=[1,0,2,1,2,0];

async function coffee(t){
  const {createCoffeeQuiz}=await import('../server/coffee-quiz.mjs');
  const db=new DatabaseSync(':memory:');t.after(()=>db.close());
  const profile={account:'7250001',scene:'coffee',server:12},context={sessionId:'local-1'},storage=new Map();
  db.exec("CREATE TABLE users(account TEXT PRIMARY KEY);INSERT INTO users VALUES('7250001')");
  const opts={db,now:Date.now,transaction:fn=>fn(),requireProfile:()=>profile,
    getLiveActor:()=>({server:profile.server,scene:profile.scene})};
  const store=createCoffeeQuiz(opts);
  const data=()=>store.getCoffeeQuiz(profile.account,context);
  const send=b=>store.answerCoffeeQuiz(profile.account,b,context);

  async function open(hook,patch={}){
    const {Events,Element,document}=dom(),root=new Events(),parent=new Events(),calls=[],messages=[];
    Object.defineProperty(Element.prototype,'isConnected',{get(){return document.body.contains(this);}});
    document.querySelectorAll=selector=>document.body.querySelectorAll(selector);
    Element.prototype.focus=function(){document.activeElement=this;};
    const section=document.createElement('section');document.body.append(section);
    for(const id of ['leave','page','stamps','card','actions','status']){
      const node=document.createElement(id==='leave'?'button':'div');node.id=id;
      (id==='leave'?document.body:section).append(node);
    }
    const get=id=>document.getElementById(id),text=id=>get(id).textContent;
    const actor={...profile,...patch},room={server:actor.server,scene:actor.scene};
    Object.assign(parent,{BoxScenes:{current:actor.scene},BoxOnline:{ready:true,room,sceneEpoch:'a'},
      postMessage:(body,origin)=>messages.push([body.type,origin]),BoxAPI:{getProfile:()=>actor,
        async request(path,opts){
          const b=opts.body&&structuredClone(opts.body);calls.push({path,b,opts});
          const run=()=>structuredClone(b?send(b):data());
          return hook?hook(run,b):run();
        }}});
    Object.assign(root,{window:root,document,parent,frameElement:{isConnected:true},location:{origin:'http://local.invalid'},
      crypto:require('node:crypto').webcrypto,AbortController,sessionStorage:{
        getItem:key=>storage.get(key)||null,setItem:(key,value)=>storage.set(key,value),removeItem:key=>storage.delete(key)}});
    vm.runInNewContext(script,root);await settle();
    async function press(...ids){
      for(const id of ids){
        const node=get(id);assert.ok(node,id+' absent on '+text('page')+' '+text('card'));
        assert.ok(!node.disabled,id+' disabled');node.click();await settle();
      }
    }
    return {root,parent,get,text,calls,messages,press,actor,setHook:f=>hook=f};
  }
  return {open,data,send,context,profile,storage,opts};
}

test('珊珊 · 两份场景登记相符，楼梯、24点和抱抱兔仍在，人物卡按需加载',()=>{
  const scenes=JSON.parse(read('scene-data.json')),coffee=scenes.find(s=>s.id==='coffee');
  const runtime=JSON.parse(read('local-scenes.js').split('const SCENES = ')[1].split(/;\r?\n/)[0]).coffee;
  assert.deepEqual(coffee.signs,runtime.ops.filter(x=>x.op==='sign').map(({id,type,label})=>({id,type,label})));
  assert.deepEqual(runtime.doors,{cafeOut:'3',cafe2:'coffee2'});
  for(const id of ['g24point','coffeeQuiz','baobaotu','cafeDuty','summerSpinach','glassClue'])
    assert.equal(coffee.signs.filter(s=>s.id===id).length,1);
  const css=read('local-game.css');
  assert.match(css,/#mapContainer>#coffeeQuiz\{\s*position:absolute;left:820px;top:154px;width:147px;height:64px/);
  const game=read('local-game.js');
  assert.match(game,/id==='coffeeQuiz'&&scene==='coffee'[^}]*openYinweiFrame\('canvas\/coffee-quiz\.html\?v=video-\d+','珊珊 · 盒子人物猜猜猜','coffee'\)/);
  assert.match(game,/'BoxCoffeeQuiz'/);assert.doesNotMatch(read('local-loading.js'),/coffee-quiz/);
  const html=read('canvas/coffee-quiz.html');
  assert.match(html,/12 号站台 · 13:20/);assert.match(html,/日期和奖品未详/);assert.match(html,/只存答卷，不发奖品/);
  assert.doesNotMatch(script,/weekends|rewards|adopt\(/);
});

test('珊珊 · 选中、改选、取消均不提交，错题手动看提示，订正后能逐题翻阅',async t=>{
  const {open,data}=await coffee(t),{get,text,press,calls}=await open();
  assert.ok(get('submit').disabled);assert.equal(get('hint'),null);
  await press('pick-1','pick-2','pick-2');assert.ok(get('submit').disabled);assert.equal(calls.length,1);
  await press('pick-0');assert.equal(get('pick-0').getAttribute('aria-pressed'),'true');
  const old=get('submit');old.click();old.click();await settle();
  assert.equal(data().quiz.turn,1);assert.equal(calls.length,2);assert.equal(calls[1].b.choice,0);
  assert.doesNotMatch(text('card'),/拥抱/);
  await press('hint');assert.match(text('card'),/拥抱/);await press('hint');assert.doesNotMatch(text('card'),/拥抱/);
  await press('review');assert.match(text('status'),/待订正/);assert.ok(get('after').disabled);
  await press('hint','resume');
  for(const j of answer.slice(1))await press('pick-'+j,'submit','next');
  assert.ok(get('pick-0').disabled);assert.doesNotMatch(text('card'),/拥抱/);
  await press('pick-2','submit','next');assert.ok(get('pick-2').disabled&&get('pick-0').disabled);
  await press('hint','pick-1','submit','next');assert.match(text('card'),/猜对 5 题，订正后答对 1 题/);
  await press('person-0');assert.match(text('card'),/伊妹妹.*阿瓜.*抱抱兔/);assert.match(text('status'),/已订正/);
  await press('after');assert.match(text('card'),/包裹/);await press('prev','resume','review');
  assert.equal(data().quiz.turn,8);assert.equal(calls.length,9);
  assert.ok(calls.every(({path,b,opts})=>opts.adoptProfile===false&&opts.method===(b?'POST':'GET')&&
    path===(b?'/api/coffee-quiz/answer':'/api/coffee-quiz')));
});

test('珊珊 · 九人插图对照图册，首次全对、重开与复盘只读',async t=>{
  const {open,data}=await coffee(t),{get,press}=await open(),faces=new Set();
  const {characters}=JSON.parse(read('world-atlas/catalog.json'));
  for(const j of answer){
    for(const k of [0,1,2]){
      const pick=get('pick-'+k),name=pick.querySelector('b').textContent,source=pick.querySelector('img').src;
      const url=characters.find(c=>c.name===name).variants[0].src;
      assert.equal(source,url.replace('/legacy/','../'));assert.ok(fs.existsSync('public'+url));faces.add(name);
    }
    await press('pick-'+j,'submit','next');
  }
  assert.equal(faces.size,9);assert.equal(data().quiz.first,6);
  const again=await open();await again.press('person-5','prev','resume');assert.equal(again.calls.length,1);
  assert.equal(again.get('submit'),null);assert.equal(again.get('person-0').disabled,false);
});

test('珊珊 · 断线、错回单与坏题卡都先 GET 核对，不替本人重交',async t=>{
  const changes=[
    ()=>{throw Error('lost');},d=>d.quiz.server++,d=>d.quiz.account='7250002',d=>d.receipt.ticket='0'.repeat(32),
    d=>d.receipt.correct=false,d=>d.receipt.requestId='a'.repeat(32),d=>d.quiz.next=5,d=>d.quiz.first=4,
    d=>d.quiz.note[0].options.reverse(),d=>d.quiz.note[0].text='别的题干',d=>d.quiz.note[1].answer=1,
    d=>d.quiz.note[1].hint='提前提示',d=>d.quiz.note[2]=d.quiz.note[1],d=>d.quiz.done[0].at=-1
  ];
  for(const mutate of changes){
    const {open,storage}=await coffee(t);
    const {press,get,calls,text}=await open((run,b)=>{const d=run();if(b)mutate(d);return d;});
    await press('pick-1','submit');
    assert.equal(get('next'),null);assert.equal(storage.size,1);
    await press('reload');assert.match(text('page'),/已核对原答卷/);assert.equal(storage.size,0);
    assert.deepEqual(calls.map(c=>c.opts.method),['GET','POST','GET']);
  }
});

test('珊珊 · 本次未落单需重新选，另一窗口先答时显示最新进度',async t=>{
  const {open,data}=await coffee(t);
  const a=await open((run,b)=>{if(b)throw Error('offline');return run();});
  await a.press('pick-0','submit','reload');assert.match(a.text('card'),/暂时没查到/);
  await a.press('reload','continue');assert.ok(a.get('submit').disabled);assert.equal(data().quiz.turn,0);
  a.setHook(null);const b=await open();
  await a.press('pick-0');await b.press('pick-1','submit','next','pick-0','submit');
  await a.press('submit','reload');assert.match(a.text('card'),/答卷有变化/);
  await a.press('continue');assert.match(a.text('card'),/包子/);assert.equal(data().quiz.turn,2);
});

test('珊珊 · 关窗中断写请求，重登异站核对原站和原选择，已订正的旧单不覆盖新进度',async t=>{
  const {open,storage,profile,context}=await coffee(t);
  let finish;
  const a=await open((run,b)=>{
    const d=run();return b?new Promise(resolve=>{finish=()=>resolve(d);}):d;
  });
  await a.press('pick-0','submit','leave');assert.ok(a.calls.at(-1).opts.signal.aborted);
  assert.deepEqual(a.messages,[['box-world-close-game','http://local.invalid']]);
  const original=new Map(storage);
  context.sessionId='new-session';profile.server=3;
  const b=await open();assert.match(b.text('status'),/12 号站台/);assert.match(b.text('page'),/核对原答卷/);
  assert.equal(b.calls.length,1);assert.equal(storage.size,0);finish();await settle();
  assert.equal(a.text('card'),'');assert.ok(b.get('next'));await b.press('next');
  for(const j of [...answer.slice(1),1])await b.press('pick-'+j,'submit','next');
  for(const [k,v] of original)storage.set(k,v);
  const c=await open();assert.match(c.text('card'),/后来已经订正/);assert.equal(c.get('hint'),null);
  await c.press('next');assert.match(c.text('card'),/六位朋友/);assert.equal(c.calls.length,1);
});

test('珊珊 · 公共场景外不取题，失联、换站、换人和页面关闭都丢弃迟到回包',async t=>{
  const {open}=await coffee(t);
  for(const p of [{visitOwner:'7250001'},{visitTeamId:1},{scene:'coffee2'}]){
    const h=await open(null,p);assert.equal(h.calls.length,0);assert.equal(h.get('submit'),null);
  }
  const a=await open();await a.press('pick-0');a.parent.BoxOnline.ready=false;
  await a.press('submit');assert.equal(a.calls.length,1);assert.match(a.text('card'),/没交卷/);
  a.parent.BoxOnline.ready=true;await a.press('reload','pick-0');a.parent.BoxOnline.sceneEpoch='b';
  await a.press('submit');assert.equal(a.calls.length,2);
  for(const change of [h=>h.actor.account='7250002',h=>h.actor.server=2,h=>h.parent.BoxScenes.current='coffee2']){
    let release;
    const h=await open(run=>new Promise(resolve=>{release=()=>resolve(run());}));
    change(h);h.parent.emit('box:profile');release();await settle();
    assert.equal(h.text('card'),'');assert.equal(h.get('submit'),null);
  }
  const c=await open();c.root.emit('keydown',{key:'Escape'});assert.equal(c.messages.length,1);
  c.root.BoxCoffeeQuiz.close();assert.equal(c.text('card'),'');
});

test('珊珊 · 连接代次变化时先核单，会话存储不可写仍可核对',async t=>{
  const {open,storage}=await coffee(t);
  let release;
  const a=await open((run,b)=>{
    const d=run();return b?new Promise(resolve=>{release=()=>resolve(d);}):d;
  });
  a.root.sessionStorage.setItem=()=>{throw Error('disabled');};
  await a.press('pick-1','submit');assert.equal(storage.size,0);
  a.parent.BoxOnline.sceneEpoch='b';release();await settle();
  assert.match(a.text('card'),/站台连接已变化/);await a.press('reload');
  assert.match(a.text('page'),/已核对/);assert.equal(a.calls.filter(c=>c.b).length,1);
});

test('珊珊 · 同一盒号在十一月和咖啡馆两次答题，各自保留原答卷',async t=>{
  const {createWeekends}=await import('../server/weekend-sessions.mjs');
  const {opts,profile,context,open,data}=await coffee(t),old=createWeekends(opts);
  profile.scene='5';
  const body={owner:profile.account,scene:'5',server:12,turn:0,question:0,choice:1,requestId:require('node:crypto').randomUUID()};
  const before=old.weekendAnswer(profile.account,body,context).weekend;
  profile.scene='coffee';assert.equal(data().quiz.turn,0);
  const h=await open();await h.press('pick-0','submit');
  assert.equal(data().quiz.done[0].choice,0);
  profile.scene='5';
  assert.deepEqual(old.getWeekends(profile.account,context).weekend,before);
});
