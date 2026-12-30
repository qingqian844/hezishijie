const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm');
const {readFileSync}=require('node:fs'),{join}=require('node:path'),{DatabaseSync}=require('node:sqlite');
const {randomUUID,webcrypto}=require('node:crypto');
const {dom,settle,clone}=require('./helpers/tower-client-fixture.cjs');
const base=join(__dirname,'../public/legacy'),dir='canvas/oasis/',read=p=>readFileSync(join(base,p),'utf8');
const code=read(dir+'hat-quiz.js'),html=read(dir+'hat-quiz.html'),css=read(dir+'hat-quiz.css');
const right=[1,2,0,2,1,0],ids=['10161','10162','10160','10159','10163','10030'];
const paths=['../../assets/wear/video/10161.svg','../mall/assets/wear/10162.png','../../assets/wear/video/10160.svg',
 '../mall/assets/wear/ice.png','../mall/assets/wear/community/preview-page05-v1.png','../../assets/wear/video/10030.svg'];
const later=()=>{let resolve;const promise=new Promise(ok=>resolve=ok);return {promise,resolve};};
async function game(t){
 const {createOasisHatQuiz}=await import('../server/oasis-hat-quiz.mjs');
 const db=new DatabaseSync(':memory:');t.after(()=>db.close());db.exec('CREATE TABLE users(account TEXT PRIMARY KEY)');
 const account='7284961',ctx={sessionId:randomUUID()},storage=new Map();
 db.prepare('INSERT INTO users VALUES(?)').run(account);
 let live={scene:'oasis',server:33,account,oasisVisit:randomUUID()},clock=Date.parse('2012-06-02T15:00:00+08:00');
 const quiz=createOasisHatQuiz({db,now:()=>clock++,requireProfile:()=>({...live}),
  getLiveActor:(a,c)=>a===account&&c.sessionId===ctx.sessionId&&c.oasis?live:null,
  transaction(fn){db.exec('BEGIN IMMEDIATE');try{const v=fn();db.exec('COMMIT');return v;}catch(e){db.exec('ROLLBACK');throw e;}}});
 const get=()=>clone(quiz.getOasisHatQuiz(account,ctx)),post=b=>clone(quiz.answerOasisHatQuiz(account,b,ctx));
 const enter=server=>{ctx.sessionId=randomUUID();live={...live,server,oasisVisit:randomUUID()};};
 async function page({intercept,extra,storageOK=true,ready=true}={}){
  const {document,Element,Events}=dom(),root=new Events(),host=new Events(),calls=[],messages=[];
  const p={account,scene:live.scene,server:live.server,...extra};
  const by=id=>document.getElementById(id);
  for(const [,tag,id]of html.matchAll(/<([a-z]+)[^>]*\sid="([\w-]+)"/g)){
   const n=new Element(tag);n.id=id;document.body.append(n);
  }
  const request=(url,opts)=>{
   assert.equal(opts.adoptProfile,false);const q={url,body:opts.body&&clone(opts.body),opts};calls.push(q);
   const run=()=>{
    if(q.body){assert.equal(url,'/api/oasis/hat-quiz/answer');assert.equal(opts.method,'POST');return post(q.body);}
    assert.equal(url,'/api/oasis/hat-quiz');return get();
   };
   return intercept?intercept(q,run):run();
  };
  Object.assign(host,{BoxAPI:{request,getProfile:()=>p},BoxScenes:{current:p.scene},
   BoxOnline:{ready,room:{scene:p.scene,server:p.server},sceneEpoch:live.oasisVisit},
   postMessage:(msg,origin)=>messages.push({msg:clone(msg),origin})});
  Object.assign(root,{window:root,parent:host,frameElement:{isConnected:true},location:{origin:'http://localhost'},
   document,crypto:webcrypto,AbortController,sessionStorage:storageOK?{
    setItem:(k,v)=>storage.set(k,v),getItem:k=>storage.get(k)??null,removeItem:k=>storage.delete(k)
   }:undefined});
  vm.runInNewContext(code,root);await settle();
  const text=(id='sheet')=>by(id).textContent;
  return {by,text,p,document,root,host,calls,messages,hook:f=>intercept=f,last:()=>calls.at(-1),
   picture:()=>by('sheet').querySelector('.portrait'),posts:()=>calls.filter(q=>q.body),
   press:async(...keys)=>{
    for(const id of keys){
     const b=by(id);assert.ok(b&&!b.disabled,'unavailable '+id+' '+text()+' '+text('status'));b.click();await settle();
    }
   }};
 }
 return {enter,get,post,storage,page};
}
test('绿洲原入口、拾取清单与独立图谜分开，场景数据一致，加载只随绿洲',()=>{
 const data=JSON.parse(read('scene-data.json')).find(r=>r.id==='oasis').signs;
 // 药水手记在场景表初始化后挂入。按实际注册次序核对所有入口。
 const ctx={addEventListener(){}};ctx.window=ctx;
 vm.runInNewContext(read('local-scenes.js'),ctx);
 const scene=clone(ctx.BoxScenes.scenes.oasis);
 const simple=({id,type,label})=>({id,type,label});
 assert.deepEqual(scene.ops.filter(o=>o.op==='sign').map(simple),data.map(simple));
 assert.deepEqual(data.filter(o=>o.id==='potionClue').map(simple),[{id:'potionClue',type:0,label:'精灵药水手记'}]);
 assert.ok(data.some(o=>o.id==='oasisHatQuiz'&&o.type===3&&o.label.includes('珊珊')));
 for(const id of ['momoOasis','oasisO','desertFight','mirrorOasisIn'])assert.ok(data.some(o=>o.id===id));
 const s=read('local-oasis-finds.css');
 assert.match(s,/#mapContainer>#oasisHatQuiz\{[^}]*left:387px;top:138px;width:162px;height:53px/);
 assert.match(s,/#oasisFinds \.find-info\{[^}]*left:195px/);
 const g=read('local-game.js');
 assert.match(g,/id==='oasisHatQuiz'&&scene==='oasis'.*openYinweiFrame\('canvas\/oasis\/hat-quiz\.html\?[^']+','[^']+','oasis'/);
 assert.ok(g.includes("'BoxOasisHatQuiz'")&&g.includes("'BoxCoffeeQuiz'"));
 assert.equal(read('local-game.css').split('[src^="canvas/oasis/hat-quiz.html"]').length-1,4);
 assert.ok(!read('game.html').includes('hat-quiz.js'));assert.match(css,/touch-action:manipulation/);
 assert.doesNotMatch(code,/\/api\/(?:coffee|auction|summer)|\/api\/oasis\/(?:action|finds)|\.adopt\(/);
});
test('六款现有图样逐一核对宽高、单帧、放大范围和大象裁口，局部和提示均不展全',()=>{
 const files=paths.map(p=>readFileSync(join(base,dir,p)));
 const boxes=[[78,85],[162,59],[82,79],[137,140],[126,90],[84,76]];
 const lookup=(rule,name)=>Number.parseFloat(rule.match(new RegExp('--'+name+':([^;}]+)'))[1]);
 for(const [i,id]of ids.entries()){
  const [w,h]=boxes[i],raw=files[i],rule=css.split('[data-art="'+id+'"]{')[1].split('}')[0];
  assert.equal(lookup(rule,'w'),w);assert.equal(lookup(rule,'h'),h);
  const big=lookup(rule,'full'),small=lookup(rule,'mini'),zoom=lookup(rule,'zoom'),wide=lookup(rule,'wider');
  assert.ok(w*big<=268&&h*big<=220&&w*small<=140&&h*small<=86);
  assert.ok(zoom>wide&&Math.max(w,h)*wide>218);
  for(const v of ['x','hx','y','hy'])assert.ok(lookup(rule,v)<0&&lookup(rule,v)>-100);
  if(paths[i].endsWith('.png')){
   assert.deepEqual([raw.readUInt32BE(16),raw.readUInt32BE(20)],i===4?[1254,1254]:[w,h]);continue;
  }
  const svg=raw.toString('utf8'),frames=i===5?1:5;
  assert.ok(svg.includes('width="'+w*frames+'" height="'+h+'"'));
  if(frames===5){
   const views=[...svg.matchAll(/<svg x="(\d+)" y="0" width="(\d+)" height="(\d+)"/g)];
   assert.equal(views.length,5);assert.deepEqual(views[0].slice(1).map(Number),[0,w,h]);
  }
 }
 assert.match(css,/\[data-art="10163"\] \.cell img\{[^}]*width:389px;left:-5px;top:-160px/);
 assert.match(css,/\.cell\{[^}]*overflow:hidden/);
 // 图册只放绝对定位的图样，不能再依赖空网格轨道的自动高度。
 assert.match(css,/\[data-mode=mini\] \.lens\{[^}]*position:absolute;inset:0;width:100%;height:100%/);
});
test('图谜题卡初看局部，提示可收起，改选取消不交卷，背景说明和首题答卷连按只交一次',async t=>{
 const x=await game(t),u=await x.page();
 assert.equal(u.calls.length,1);assert.match(u.text('station'),/绿洲 · 33 站/);
 assert.equal(u.picture().dataset.mode,'detail');assert.equal(u.picture().querySelector('img').src,paths[0]);
 assert.match(u.text(),/本机补绘/);assert.ok(u.by('confirm').disabled);assert.ok(u.by('clear').disabled);
 await u.press('pick2','pick0','clear','pick1','hint');assert.match(u.text(),/短梗/);
 assert.equal(u.picture().dataset.mode,'hint');assert.equal(u.by('hint').getAttribute('aria-expanded'),'true');
 await u.press('memo');assert.match(u.text(),/2012 年 6 月 2 日 15:00.*33 站.*珊珊|2012 年 6 月 2 日 15:00.*珊珊.*33 站/);
 assert.match(u.text(),/16:00.*欢乐游戏帽.*另有安排.*不扣费也不发奖/);
 await u.press('returnMemo');assert.equal(u.by('pick1').getAttribute('aria-pressed'),'true');
 assert.equal(u.picture().dataset.mode,'hint');await u.press('hint');assert.equal(u.picture().dataset.mode,'detail');
 assert.equal(x.get().quiz.turn,0);assert.equal(u.posts().length,0);
 const b=u.by('confirm');b.click();b.click();await settle();
 assert.equal(u.posts().length,1);assert.equal(u.posts()[0].body.choice,1);
 assert.match(u.text(),/猜对啦！冰凉西瓜/);assert.equal(u.picture().dataset.mode,'full');
 assert.equal(x.get().quiz.first,1);assert.equal(x.storage.size,0);
 await u.press('next','stamp0');assert.match(u.text(),/猜对.*冰凉西瓜/);
 u.root.emit('keydown',{key:'Escape'});assert.match(u.text(),/边沿/);assert.equal(u.posts().length,1);
});
test('五顶盒帽与面罩依次揭晓，猜对可看全图，纪念册重进和逐页欣赏不交新单',async t=>{
 const x=await game(t);x.enter(1);const u=await x.page();
 for(const [i,j]of right.entries()){
  const pic=u.picture();
  assert.equal(pic.dataset.mode,'detail');assert.equal(pic.dataset.art,ids[i]);
  assert.equal(pic.querySelector('img').src,paths[i]);assert.equal(pic.querySelector('img').alt,'');
  assert.match(u.text('page'),i<5?/绝版盒帽/:/绝版装备/);
  await u.press('hint');assert.equal(u.picture().dataset.mode,'hint');
  await u.press('pick'+j,'confirm');assert.equal(u.picture().dataset.mode,'full');
  assert.match(u.text(),i<5?/绝版盒帽/:/绝版装备/);await u.press('next');
 }
 assert.match(u.text(),/首轮猜对 6 题，订正 0 题/);
 assert.equal(u.by('sheet').querySelectorAll('.mini').length,6);
 assert.deepEqual(u.by('sheet').querySelectorAll('img').map(n=>n.src),paths);
 assert.equal(x.get().quiz.ticket,null);assert.equal(u.posts().length,6);
 await u.press('art5');assert.match(u.text(),/图坦卡门N世面罩/);
 assert.ok(u.by('after').disabled);await u.press('prev','continue','return');assert.equal(u.messages.length,1);
 assert.deepEqual(u.messages[0],{msg:{type:'box-world-close-game'},origin:'http://localhost'});
 x.enter(33);const w=await x.page();await w.press('review');assert.ok(w.by('prev').disabled);
 for(let i=1;i<6;i++){await w.press('after');assert.equal(w.picture().dataset.art,ids[i]);}
 assert.equal(w.posts().length,0);assert.equal(w.picture().dataset.mode,'full');
});
test('前两轮均错的十八次作答，错误只露局部，提示按需展开，已选项锁定且首轮成绩保留',async t=>{
 const x=await game(t),u=await x.page();
 for(let round=0;round<3;round++){
  for(const [i,j] of right.entries()){
   const choice=(j+round+1)%3;
   assert.equal(u.picture().dataset.art,ids[i]);
   assert.equal(u.by('sheet').querySelectorAll('.pick').filter(b=>b.disabled).length,round);
   await u.press('pick'+choice,'confirm');
   if(round<2){
    const n=x.get().quiz.note[i];assert.equal(u.picture().dataset.mode,'detail');
    assert.equal(u.text('clue'),'');await u.press('hint');
    assert.equal(u.text('clue'),n.hint);assert.equal(u.picture().dataset.mode,'hint');
    await u.press('review');assert.match(u.text(),/未中/);assert.equal(u.picture().dataset.mode,'detail');
    await u.press('continue');
   }else{
    assert.equal(u.picture().dataset.mode,'full');await u.press('next');
   }
  }
 }
 assert.match(u.text(),/首轮猜对 0 题，订正 6 题/);assert.equal(u.posts().length,18);
 await u.press('art1');assert.equal(u.by('sheet').querySelectorAll('.records .again').length,2);
 assert.equal(u.by('sheet').querySelectorAll('.records .good').length,1);
});
test('新单回信前关闭，换站后核对最初选择，后来的订正保留，只用 GET 不代答',async t=>{
 const x=await game(t),u=await x.page(),hold=later();
 u.hook((q,run)=>{const d=run();return hold.promise.then(()=>d);});
 await u.press('pick0','confirm');assert.equal(x.storage.size,1);const q=u.last();
 u.root.BoxOasisHatQuiz.close();assert.ok(q.opts.signal.aborted);x.enter(3);
 const other=await x.page({storageOK:false});
 for(const choice of [...right.slice(1),right[0]])await other.press('pick'+choice,'confirm','next');
 const w=await x.page();hold.resolve();await settle();
 assert.equal(w.calls.length,1);assert.equal(w.posts().length,0);assert.equal(x.storage.size,0);
 assert.match(w.text('page'),/已核对/);assert.match(w.text(),/第 33 站的回答.*荷叶伞.*后来已订正为「冰凉西瓜」/);
 await w.press('next');assert.match(w.text(),/首轮猜对 5 题，订正 1 题/);
 assert.equal(u.text(),'');assert.equal(u.messages.length,0);
});
test('查无原单须手动重选，另一窗口先交不同单会显示最新进度',async t=>{
 const x=await game(t),u=await x.page({storageOK:false});
 u.hook(()=>{throw Error('断网');});
 await u.press('pick2','confirm');assert.equal(x.get().quiz.turn,0);u.hook(null);
 await u.press('retry');assert.match(u.text(),/没查到/);assert.equal(u.posts().length,1);
 await u.press('returnSheet');assert.ok(u.by('confirm').disabled);
 const w=await x.page();await w.press('pick1','confirm');
 await u.press('pick0','confirm','retry');assert.match(u.text(),/其他进度/);
 assert.equal(u.posts().length,2);assert.ok(!u.last().body);await u.press('returnSheet');
 assert.match(u.text('page'),/第 2 题/);assert.equal(x.get().quiz.turn,1);
});
test('错误题图、类别、泄露答案、串单及伪造计分均先核单，不回写或更改进度',async t=>{
 const x=await game(t);
 for(const alter of [
   v=>v.account='7654321',v=>v.scene='coffee',v=>v.server=2,v=>v.note[0].itemId='10162',
   v=>v.note[0].kind='equipment',v=>v.note[0].answer=1,v=>v.note[0].hint='多余提示',
   v=>v.note[0].options[2]='其他',v=>v.note[0].options[1]='冰冰凉',v=>v.note[0].options.reverse().fill('白花花'),
   v=>v.note[1]=v.note[0],v=>v.first=1,v=>v.next=2,v=>v.profile={},v=>v.ticket='1'
 ]){
  const bad=await x.page({intercept(q,run){const d=run();alter(d.quiz);return d;}});
  assert.ok(bad.by('retry'));assert.ok(!bad.picture());assert.equal(bad.posts().length,0);
  bad.root.BoxOasisHatQuiz.close();
 }
 const u=await x.page();
 u.hook((q,run)=>{const d=run();d.receipt.requestId=randomUUID();return d;});
 await u.press('pick1','confirm');assert.equal(x.storage.size,1);
 for(const alter of [
  v=>v.done[0].owner='7654321',v=>v.done[0].at=-1,v=>v.done[0].turn=1,v=>v.note[0].tries=[2],
  v=>v.done[0].correct=false,v=>v.done[0].choice=0,v=>v.ticket=v.done[0].ticket,
  v=>v.note[0].answer=0,v=>v.note[0].options.reverse(),v=>v.note[0].text='另一道题'
 ]){
  u.hook((q,run)=>{const d=run();alter(d.quiz);return d;});
  await u.press('retry');assert.ok(!u.picture());assert.equal(x.storage.size,1);
 }
 u.hook(null);await u.press('retry');assert.equal(x.storage.size,0);assert.equal(u.posts().length,1);
 assert.equal(u.picture().dataset.mode,'full');assert.match(u.text('page'),/核对/);
});
test('房间未同步、作客或场景外不取题，连接变化须重读，换号、离场、掉线均丢弃迟到回信',async t=>{
 const x=await game(t);
 for(const options of [{extra:{account:'1'}},{extra:{scene:'coffee'}},{extra:{visitOwner:'1'}},{extra:{visitTeamId:1}},{ready:false}]){
  const bad=await x.page(options);assert.equal(bad.calls.length,0);
 }
 const u=await x.page();await u.press('pick1');u.host.BoxOnline.sceneEpoch='new';await u.press('confirm');
 assert.equal(u.posts().length,0);await u.press('retry','pick1');
 const hold=later();u.hook((q,run)=>{const d=run();return hold.promise.then(()=>d);});await u.press('confirm');
 u.host.BoxOnline.sceneEpoch='again';hold.resolve();await settle();assert.ok(!u.picture());
 assert.equal(x.storage.size,1);u.hook(null);await u.press('retry');assert.equal(u.picture().dataset.mode,'full');
 for(const change of [p=>p.p.account='7119834',p=>p.host.BoxScenes.current='mirrorOasis',p=>p.p.server=31,p=>p.host.emit('box:logout')]){
  const h=later(),p=await x.page({intercept(q,run){const d=run();return h.promise.then(()=>d);}});
  change(p);p.host.emit('box:profile');assert.ok(p.last().opts.signal.aborted);h.resolve();await settle();
  assert.equal(p.text(),'');assert.equal(p.messages.length,1);
 }
});
test('题图载入失败可以仅重读本张，点回绿洲只关闭窗口，不会替玩家选择答案',async t=>{
 const x=await game(t),u=await x.page();
 const img=u.picture().querySelector('img');img.emit('error');assert.ok(u.by('artRetry0'));
 await u.press('artRetry0');assert.ok(!u.by('artRetry0'));img.emit('load');
 assert.match(u.text(),/局部图.*本机补绘/);
 await u.press('pick2','hint','leave');assert.equal(u.posts().length,0);assert.equal(x.storage.size,0);
 assert.equal(u.messages[0].msg.type,'box-world-close-game');assert.equal(x.get().quiz.turn,0);
});
