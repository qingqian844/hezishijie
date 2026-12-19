const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const base=path.resolve(__dirname,'../public/legacy/canvas');
function storage(initial={}){const values={...initial};return{getItem:k=>values[k]??null,setItem:(k,v)=>values[k]=String(v),values};}
function scene(name,phaserName,baseName,extra={}){
 let config;const localStorage=storage(),messages=[],coins=[];
 const Phaser={AUTO:0,WEBGL:1,Game:function(c){config=c},GameObjects:{Image:class{},Zone:class{}}};
 const context=vm.createContext({console,URL,Date,Set,Math,localStorage,parent:{postMessage:m=>messages.push(m)},location:{origin:'http://localhost'},window:{heziCoin:{claimScore:async n=>{coins.push(n);return{profile:{account:'test',coins:3000,inventory:{caps:[['no7']]}},reward:{assemblyReceiptId:'new',coins:Math.floor(n/50),items:[{id:name==='driving_license'?'drivingLicense':'no7'}]}}},msg:()=> '服务器未确认，奖励未保存'}},[phaserName]:Phaser,[baseName]:class{},...extra});
 let src=fs.readFileSync(path.join(base,name,'main.js'),'utf8').replace(/import\s*\{[^}]+\}\s*from\s*["'][^"']+["'];?/g,'').replaceAll('import.meta.url',JSON.stringify('http://localhost/'+name+'/main.js'));
 vm.runInContext(src,context);let Cls=Array.isArray(config.scene)?config.scene[0]:config.scene;
 return{game:new Cls,context,localStorage,messages,coins,Phaser};
}
const chain=()=>{const o={setVisible(){return o},setInteractive(){return o},disableInteractive(){return o},destroy(){o.destroyed=true;},setText(v){o.text=v;return o},setPosition(){return o},setVelocity(){return o},once(event,fn){o.handler=fn;return o}};return o;};
test('Zuma: insert removes triples, cascading join multiplies score, last group wins',()=>{
 const c=vm.createContext({module:{exports:{}},Math});vm.runInContext(fs.readFileSync(path.join(base,'zuma/zuma-core.js'),'utf8'),c);const{Game}=c.module.exports;
 let g=new Game(()=>.2);g.chain=[1,1];g.insert(1,1);assert.equal(g.state,'won');assert.equal(g.score,130);
 g.restart();g.chain=[0,0,1,1,0];g.insert(3,1);assert.equal(g.chain.length,0);assert.equal(g.score,190);assert.equal(g.combo,2);
 g.restart();g.chain=[0,1,2];g.insert(1,3);assert.equal(g.chain.length,4);assert.equal(g.score,0);
});
test('Zuma: movement reaches loss; restart resets round; shot cooldown and swap work',()=>{
 const c=vm.createContext({module:{exports:{}},Math});vm.runInContext(fs.readFileSync(path.join(base,'zuma/zuma-core.js'),'utf8'),c);const z=c.module.exports,g=new z.Game(()=>.1);
 const head=g.head;g.update(.05);assert.ok(g.head>head);assert.equal(g.shoot(800,320),true);assert.equal(g.shoot(800,320),false);g.update(.05);assert.ok(g.bullets[0].x>512);
 g.head=z.path.at(-1).d;g.update(.01);assert.equal(g.state,'lost');assert.equal(g.shoot(800,320),false);
 g.restart(2);assert.equal(g.state,'playing');assert.equal(g.score,0);assert.equal(g.bullets.length,0);g.current=1;g.next=2;g.swap();assert.equal(g.current,2);
});
test('Driving exam: wrong fifth answer cannot claim; correct fifth requests one server award',async()=>{
 const x=scene('driving_license','t','e'),g=x.game;
 g.component={FrontGround:chain(),EndPanel:chain(),frontGround:{tipText:chain()},endPanel:{completedText:chain()}};g.resource={rightSnd:{play(){}},wrongSnd:{play(){}}};g.storage.currentQ=4;
 const correct=vm.runInContext('d[4].r',x.context);g.storage.currentA=(correct+1)%3;g.judge();assert.equal(g.storage.completed,false);assert.equal(x.messages.length,0);
 g.storage.currentA=correct;g.judge();g.judge();await new Promise(setImmediate);assert.equal(g.storage.completed,true);assert.deepEqual(x.coins,[5]);
 assert.equal(x.localStorage.getItem('box-world-profile'),null);assert.match(g.component.endPanel.completedText.text,/服务器/);
});
test('Qualification bridge failures show unsaved status and never mint local inventory',async()=>{
 for(const [name,p,b] of [['driving_license','t','e'],['assemble_no7','e','t']]){
  const x=scene(name,p,b,{i:{}}),g=x.game;g.actor='test';x.context.window.heziCoin.claimScore=async()=>{throw Error('offline')};
  g.component={FrontGround:chain(),EndPanel:chain(),endPanel:{completedText:chain(),completedImage:chain()}};g.add={tween:()=>({play(){}})};
  g.endGame();await new Promise(setImmediate);assert.equal(x.localStorage.getItem('box-world-profile'),null);assert.match(g.component.endPanel.completedText.text,/未保存/);
  if(name==='assemble_no7'){
    let retries=0;x.context.window.heziCoin.claimScore=async(score,options)=>{retries++;assert.equal(score,6);assert.equal(options.renew,false);return{profile:{account:'test',inventory:{caps:[['no7']]}},reward:{assemblyReceiptId:'ship',items:[{id:'no7'}]}};};
    g.component.endPanel.completedImage.handler();await new Promise(setImmediate);assert.equal(retries,1);assert.match(g.component.endPanel.completedText.text,/WOW！打开背包/);assert.equal(x.localStorage.getItem('box-world-profile'),null);
  }
 }
});

test('assembly cannot expose usable parts until ownership and a real server round are both confirmed',async()=>{
 for(const condition of ['missing','mismatch','incomplete','read-failed','round-failed','no-ticket','ready']){
  const x=scene('assemble_no7','e','t',{i:{}}),g=x.game,text=chain(),parts=Array.from({length:6},()=>({input:{enabled:true},hidden:false,disableInteractive(){this.input.enabled=false;return this},setVisible(v){this.hidden=!v;return this}}));let starts=0,rounds=0;
  g.component={frontGround:{parts}};g.add={text:()=>text};g.startGame=()=>starts++;
  const wallet=x.context.window.heziCoin;wallet.ready=Promise.resolve({account:'test'});
  x.context.window.BoxAPI={request:async()=>{
    if(condition==='read-failed')throw Error('read failed');
    return{profile:{account:condition==='mismatch'?'other':'test'},
      galaxy:{canAssemble:condition!=='missing',parts:parts.map((_,i)=>({id:String(12021+i),owned:condition==='incomplete'&&!i?0:1}))}};
  }};
  wallet.begin=async()=>{rounds++;if(condition==='round-failed')throw Error('round failed');
    if(condition!=='no-ticket')return {gameId:'assemble_no7',ticket:'single',startedLocallyAt:Date.now(),minDurationMs:5000};
  };
  await g.prepareGame();assert.equal(x.localStorage.getItem('box-world-profile'),null);
  if(condition==='ready'){assert.equal(starts,1);assert.equal(rounds,1);assert.ok(parts.every(p=>!p.hidden&&p.input.enabled));assert.equal(text.destroyed,true);}
  else{assert.equal(starts,0);assert.ok(parts.every(p=>p.hidden&&!p.input.enabled));assert.equal(rounds,['round-failed','no-ticket'].includes(condition)?1:0);}
 }
});
test('Assembly: duplicate drop cannot count twice and completion animation claims once',async()=>{
 const x=scene('assemble_no7','e','t',{i:{}}),g=x.game,handlers={},complete=[];g.actor='test';
 const parts=Array.from({length:6},()=>Object.assign(new x.Phaser.GameObjects.Image,{disableInteractive(){return this},setVisible(){return this}}));
 const zones=Array.from({length:6},()=>Object.assign(new x.Phaser.GameObjects.Zone,{disableInteractive(){return this},setVisible(){return this}}));
 g.input={on:(event,fn)=>handlers[event]=fn};g.component={frontGround:{parts,zones,bodies:Array.from({length:6},chain)},FrontGround:{bringToTop(){}},EndPanel:chain(),endPanel:{completedText:chain()}};
 g.tweens={chain:o=>complete.push(o.tweens.at(-1).onComplete)};g.add={tween:()=>({play(){}})};g.startGame();handlers.drop(null,parts[0],zones[1]);assert.equal(g.storage.assembled,0);handlers.drop(null,parts[0],zones[0]);handlers.drop(null,parts[0],zones[0]);assert.equal(g.storage.assembled,1);
 for(let i=1;i<6;i++)handlers.drop(null,parts[i],zones[i]);complete.forEach(f=>f());await new Promise(setImmediate);assert.equal(g.storage.assembled,6);assert.deepEqual(x.coins,[6]);assert.equal(x.localStorage.getItem('box-world-profile'),null);assert.match(g.component.endPanel.completedText.text,/去矿\s*场寻找宝石/);
});
test('Rainmaking: HHO order and same-color bonus; timeout claims raw score once and restart resets all balls',async()=>{
 const x=scene('rainmaking','t','e'),g=x.game;g.component={rankUI:{bestScoreNumText:chain()},frontGround:{car:chain(),ballGroup:{removeAll(){g.removed=true}}},endPanel:{endText:{},endPanel:chain()},EndPanel:chain(),StartPanel:chain()};
 for(const [names,colors,score] of [[['H','H','O'],[0,0,0],300],[['H','H','O'],[0,1,1],200],[['H','H','O'],[0,1,2],100],[['H','O','H'],[0,0,0],0]]){g.storage.score=0;g.storage.currentElementName=names;g.storage.currentDropColor=colors;g.judge();assert.equal(g.storage.score,score);assert.equal(g.storage.currentElementName.length,0);}
 g.storage.gameState=true;g.storage.score=650;g.endGame();g.endGame();await new Promise(setImmediate);assert.deepEqual(x.coins,[650]);assert.match(g.component.endPanel.endText.text,/13/);assert.equal(x.localStorage.getItem('box-rainmaking-best'),'650');let generated=0;g.generateDrop=()=>generated++;g.startGame();assert.equal(g.storage.score,0);assert.equal(generated,12);assert.equal(g.removed,true);assert.equal(g.storage.gameState,true);
});
function mining(){
 const elements=new Map,intervals=new Map,timeouts=new Map,messages=[],claims=[],localStorage=storage();let timer=0;
 const el=selector=>{if(!elements.has(selector))elements.set(selector,{style:{},classList:{add(){},remove(){}},appendChild(){},getBoundingClientRect:()=>({left:0,top:0})});return elements.get(selector)};
 const context=vm.createContext({console,Math,localStorage,heziCoin:{claimScore:async score=>{claims.push(score);return{reward:{items:[{category:'gems',id:'3'}]}}},msg:()=> '未保存'},parent:{postMessage:m=>messages.push(m)},location:{origin:'http://localhost'},Audio:class{play(){return Promise.resolve()}pause(){}},document:{querySelector:el,createElement:()=>el('new')},setInterval:f=>(intervals.set(++timer,f),timer),clearInterval:id=>intervals.delete(id),setTimeout:f=>(timeouts.set(++timer,f),timer),clearTimeout:id=>timeouts.delete(id)});
 vm.runInContext(fs.readFileSync(path.join(base,'dig_mine/dig-local.js'),'utf8'),context);const api=vm.runInContext('({dig,finish,quit,rewardIndex,getMine,state:()=>({seconds,ended,closed,diging})})',context);return{api,context,intervals,timeouts,messages,localStorage,elements,claims};
}
test('Mining: repeated click creates one dig, server reward is rendered, quit cancels pending work',async()=>{
 const x=mining();x.api.dig();x.api.dig();assert.equal(x.timeouts.size,2);for(const[id,f]of [...x.timeouts]){x.timeouts.delete(id);f()};await new Promise(setImmediate);assert.deepEqual(x.claims,[1]);assert.equal(x.localStorage.getItem('box-world-profile'),null);x.api.dig();x.api.quit();x.api.quit();assert.equal(x.timeouts.size,0);assert.equal(x.intervals.size,0);assert.equal(x.messages.filter(m=>m.type==='box-world-close-game').length,1);
});
test('Mining: 60-second expiry clears all timers and every original loot roll maps to a real gem',()=>{
 const x=mining();x.api.dig();const tick=[...x.intervals.values()][0];for(let i=0;i<65;i++)tick();assert.equal(x.api.state().seconds,0);assert.equal(x.api.state().ended,true);assert.equal(x.intervals.size,0);assert.equal(x.timeouts.size,0);assert.equal(x.messages.length,0);for(let n=0;n<=20;n++){const id=x.api.rewardIndex(n);assert.ok(id>=0&&id<12)}
});
test('Original SWF score bridge: numeric score claims once; external links never navigate or reward',async()=>{
 const rewards=[],localStorage=storage(),Form=class{},Anchor=class{},window={},handlers={};
 const c=vm.createContext({URL,URLSearchParams,Date,localStorage,window,HTMLFormElement:Form,HTMLAnchorElement:Anchor,location:{origin:'http://localhost',href:'http://localhost/legacy/canvas/swf/index.html?game=dumplings',search:'?game=dumplings'},heziCoin:{claimScore:async n=>{rewards.push(n);return{reward:{coins:45}}},notice(){},msg(){return '未保存'}},document:{addEventListener:(k,f)=>handlers[k]=f}});
 vm.runInContext(fs.readFileSync(path.join(base,'swf/local-score.js'),'utf8'),c);const f=new Form;f.action='http://localhost/legacy/script/ruffle/ruffle.js/900';f.submit();f.submit();await new Promise(setImmediate);assert.deepEqual(rewards,[900]);assert.equal(localStorage.getItem('box-dumplings-best'),'900');
 f.action='https://unrelated.invalid/5000000';f.submit();window.open('https://unrelated.invalid/900');const a=new Anchor;a.href='https://unrelated.invalid/9999';a.click();assert.deepEqual(rewards,[900]);let prevented=false;handlers.submit({preventDefault:()=>prevented=true,target:{action:'http://localhost/not-a-score'}});assert.equal(prevented,true);
});

test('Assembly: touching a tile then its silhouette and dragging to the edge both work, wrong drops return home',()=>{
  const {game:g}=scene('assemble_no7','e','t'),handlers={};
  const parts=Array.from({length:6},()=>Object.assign(chain(),{setPosition(x,y){Object.assign(this,{x,y});return this;}}));
  const zones=g.config.parts.map(({bigX:x,bigY:y})=>Object.assign(chain(),{x,y,width:78,height:160}));
  g.component={frontGround:{parts,zones,bodies:Array.from({length:6},chain)},FrontGround:{bringToTop(){}}};
  g.input={on:(event,fn)=>handlers[event]=fn};g.tweens={chain(){}};g.startGame();
  g.select(parts[0]);g.place(g.selected,zones[1]);assert.equal(g.storage.assembled,0);
  g.place(g.selected,zones[0]);assert.equal(g.storage.assembled,1);
  const part=parts[1];handlers.dragstart(null,part);handlers.drag(null,part,399,160);
  handlers.dragend({},part);assert.deepEqual([part.x,part.y],[226,195]);assert.equal(g.storage.assembled,1);
  handlers.dragstart(null,part);handlers.drag(null,part,592,399);handlers.dragend({},part);
  handlers.drop(null,part,zones[1]);assert.equal(g.storage.assembled,2);
});
test('Assembly: fast completion waits for the server clock and a lost response is reconciled only against the same bag',async()=>{
  for(const condition of ['other','missing','no-record','confirmed']){
    const {game:g,context}=scene('assemble_no7','e','t');let delayed,claims=0,adopts=0;
    g.actor='test';g.readyAt=Date.now()+5000;
    g.component={EndPanel:chain(),endPanel:{completedText:chain(),completedImage:chain()}};
    g.add={tween:()=>({play(){}})};g.time={delayedCall(ms,fn){assert.ok(ms>0&&ms<=5000);delayed=fn;}};
    context.window.heziCoin.claimScore=async()=>{claims++;throw Error('response lost');};
    context.window.BoxAPI={request:async url=>{
      assert.equal(url,'/api/galaxy');
      return {profile:{account:condition==='other'?'other':'test',inventory:{caps:condition==='missing'?[]:[['10020']]}},galaxy:{assembled:condition!=='no-record'}};
    },adopt(){adopts++;}};
    g.endGame();g.endGame();assert.equal(claims,0);delayed();delayed();await new Promise(setImmediate);
    const saved=condition==='confirmed';assert.equal(claims,1);assert.equal(adopts,Number(saved));
    assert.equal(!!g.storage.saved,saved);assert.match(g.component.endPanel.completedText.text,saved?/祝你好运/:/未保存/);
  }
});

function rainControls(){
 const x=scene('rainmaking','t','e'),g=x.game,marks=[];
 const car={x:512,y:315,setVelocity(x,y){this.vx=x;this.vy=y;},setFlipX(v){this.flip=v;}};
 const keys=Object.fromEntries(['up','down','left','right','space'].map(k=>[k,{isDown:false}]));
 g.resource.cursors=keys;
 const mark={setVisible(v){this.visible=v;return this;},setPosition(x,y){this.x=x;this.y=y;return this;}};
 const drop=(x,y)=>({x,y,ready:true,getData(k){return this[k];}});
 g.component={frontGround:{car,mark,ballGroup:{getAll:()=>marks}},endPanel:{endText:{}},EndPanel:chain(),rankUI:{bestScoreNumText:chain()}};
 const taken=[];g.destroyDrop=b=>{b.ready=false;taken.push(b);};
 g.storage.gameState=true;
 function frame(n=1){
  for(let i=0;i<n;i++){
   g.drive(20);car.x+=car.vx*.02;car.y+=car.vy*.02;
  }
 }
 return {...x,g,car,mark,keys,drop,marks,frame,taken};
}
test('人工降雨 · 点选不会隔空收集，必须实际开到目标，经过相邻水滴不误吸，边缘可达',()=>{
 const {g,car,mark,drop,marks,frame,taken}=rainControls();
 const edge=drop(50,580),neighbor=drop(104,580);
 marks.push(drop(310,458),neighbor,edge);
 g.aim(49,581);assert.equal(g.target.drop,edge);
 frame(1);assert.ok(car.vx<0&&car.vy>0&&mark.visible);assert.equal(taken.length,0);
 frame(110);assert.deepEqual(taken,[edge]);assert.equal(mark.visible,false);
 assert.ok(Math.abs(car.x-75)<9);assert.equal(car.flip,false);
 g.aim(104,580);frame(20);assert.deepEqual(taken,[edge,neighbor]);
 g.aim(500,340);frame(100);assert.equal(car.flip,true);assert.equal(taken.length,2);
});
test('人工降雨 · 改点或切回键盘可以中止寻路，空格仅收吸口范围内的水滴',()=>{
 const {g,car,drop,marks,frame,keys,taken}=rainControls();
 const a=drop(215,260),b=drop(220,505);marks.push(a,b);
 g.aim(a.x,a.y);frame(4);g.aim(b.x,b.y);frame(80);assert.deepEqual(taken,[b]);
 g.aim(a.x,a.y);keys.right.isDown=true;frame(2);assert.equal(car.vx,300);assert.equal(g.target,null);
 keys.right.isDown=false;keys.space.isDown=true;const c=drop(car.x,car.y+54);
 marks.push(c,drop(car.x,car.y-54));frame(2);assert.deepEqual(taken,[b,c]);
 g.storage.gameState=false;g.aim(a.x,a.y);assert.equal(g.target,null);
});
test('人工降雨 · 触摸用画布内坐标，缩放、非主指、失焦和关页可取消',()=>{
 const {g,context,marks,drop,keys}=rainControls(),handlers={},canvas={
  addEventListener:(k,h)=>handlers[k]=h,removeEventListener:k=>delete handlers[k],
  getBoundingClientRect:()=>({left:22,top:5,width:512,height:315})
 };
 g.game={canvas};g.input={keyboard:{resetKeys(){keys.up.isDown=false;},createCursorKeys:()=>keys}};
 g.events={once:(k,h)=>handlers[k]=h};g.component.StartPanel=chain();g.sound={add:chain};
 context.window.addEventListener=canvas.addEventListener;context.window.removeEventListener=canvas.removeEventListener;
 const nodes={};context.document={getElementById:k=>nodes[k]??={children:[]}};
 g.prepareGame();const b=drop(420,240);marks.push(b);
 const hit={button:0,clientX:232,clientY:125,pointerType:'touch',preventDefault(){}};
 handlers.pointerdown({...hit,isPrimary:false});assert.ok(!g.target);
 handlers.pointerdown(hit);assert.equal(g.target.drop,b);
 keys.up.isDown=true;handlers.blur();assert.equal(g.target,null);assert.ok(!keys.up.isDown);
 handlers.shutdown();assert.ok(!handlers.pointerdown&&!handlers.blur&&g.closed);
});
test('人工降雨 · 一次开局一张票，结算断线沿用本局而非重复开局，成功后展示三国进度',async()=>{
 const {g,context}=rainControls(),api=context.window.heziCoin;
 let calls=0,started=0,launch=0;
 g.storage.gameState=false;g.ui={start:{},again:{},status:{},retry:{},summary:{},hud:{},actions:{hidden:true},leave:{}};
 g.startGame=()=>{started++;g.storage.gameState=true;};
 api.begin=async id=>{launch++;return {gameId:id,ticket:'one'};};
 await Promise.all([g.openRound(),g.openRound()]);assert.equal(launch,1);assert.equal(started,1);
 api.claimScore=async(score,o)=>{
  calls++;assert.equal(score,600);assert.equal(o.gameId,'rainmaking');assert.equal(o.renew,false);
  if(calls===1)throw Error('offline');
  return {reward:{coins:12},sagaStage:7};
 };
 g.storage.score=600;g.endGame();g.endGame();await new Promise(setImmediate);
 assert.equal(calls,1);assert.equal(g.ui.retry.hidden,false);assert.equal(g.ui.again.disabled,true);
 assert.doesNotMatch(g.ui.summary.textContent,/水淹七军/);
 await Promise.all([g.settle(),g.settle()]);await g.settle();
 assert.equal(calls,2);assert.equal(launch,1);assert.equal(g.ui.again.disabled,false);
 assert.match(g.ui.summary.textContent,/600 分.*12 盒币\n水淹七军/);
});

test('人工降雨 · 极端重复的随机数也能铺满 12 球，吸取不影响其余球的可达性',()=>{
 const {g,marks,Phaser}=rainControls();
 const sprite=()=>{
  const data={};
  const ball={setData(k,v){if(typeof k==='string')data[k]=v;else Object.assign(data,k);return this;},getData:k=>data[k]};
  for(const method of ['setSize','setAlpha','setScale','add','fillStyle','fillCircle','lineStyle','strokeCircle','setStroke','setOrigin'])ball[method]=()=>ball;
  return ball;
 };
 Phaser.Math={Between:lo=>lo};
 g.add={container:sprite,graphics:sprite,image:sprite,text:sprite};
 g.tweens={add:config=>config.onComplete()};
 g.component.frontGround.ballGroup.add=b=>marks.push(b);
 for(let i=0;i<12;i++)g.generateDrop();
 const group=()=>marks.filter(b=>!b.getData('gone'));
 assert.equal(group().length,12);
 assert.equal(new Set(group().map(b=>[b.getData('x'),b.getData('y')].join('/'))).size,12);
 for(let i=0;i<36;i++){const first=group()[0];first.setData('gone',true);g.generateDrop();}
 assert.equal(group().length,12);
 assert.deepEqual([...new Set(group().map(b=>b.getData('elementName')))].sort(),[0,1,2]);
 assert.equal(new Set(group().map(b=>b.getData('color'))).size,3);
});
test('人工降雨 · 说明页不出票，普通小游戏仍保留自动开局，重试只结算原票',async()=>{
 const raw=fs.readFileSync(path.join(base,'local-coin.js'),'utf8');
 for(const manual of [false,true]){
  const gameId=manual?'rainmaking':'zuma',requests=[],profile={coins:0};
  const window={addEventListener(){},BoxAPI:{adopt(){},getProfile:()=>profile,requireSession:async()=>profile,
   request:async(url,o)=>{
    requests.push([url,o?.body]);
    if(url==='/api/catalog')return {rewardRules:{[gameId]:{}}};
    if(url==='/api/rewards/start')return {ticket:'same',gameId};
    if(requests.filter(([u])=>u.endsWith('/claim')).length===1)throw Error('offline');
    return {profile,reward:{coins:12}};
   }}};
  window.parent=window;
  vm.runInNewContext(raw,{window,document:{currentScript:{hasAttribute:k=>manual&&k==='data-manual-start'},querySelectorAll:()=>[]},location:{pathname:'/legacy/canvas/'+gameId+'/index.html'}});
  await new Promise(setImmediate);
  assert.equal(requests.length,manual?1:2);
  if(!manual)continue;
  const api=window.heziCoin;
  await Promise.all([api.begin(gameId),api.begin(gameId)]);
  await assert.rejects(()=>api.claimScore(600,{gameId,renew:false}));
  await api.claimScore(600,{gameId,renew:false});
  await new Promise(setImmediate);
  assert.deepEqual(requests.map(([u])=>u),['/api/catalog','/api/rewards/start','/api/rewards/claim','/api/rewards/claim']);
  assert.equal(requests.at(-1)[1].ticket,'same');
  assert.equal(requests.at(-2)[1].ticket,'same');
 }
});
