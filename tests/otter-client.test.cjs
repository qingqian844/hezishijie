const test=require('node:test'),assert=require('node:assert/strict');
const vm=require('node:vm'),fs=require('node:fs'),crypto=require('node:crypto');
const {dom,settle}=require('./helpers/tower-client-fixture.cjs');
const dir='public/legacy/canvas/otter/',src=fs.readFileSync(dir+'otter.js','utf8');
const actions=['enroll','horse','child','hut','continue','report','ask','melon','mother','invite','finish'];

async function game(t){
  const {createStore}=await import('../server/store.mjs');
  const {findSwap}=await import('../server/kitchen-board.mjs');
  const {play,WIDTH}=await import('../public/legacy/canvas/island/board.mjs');
  const actors=new Map(),storage=new Map();
  let n=7169600,time=Date.UTC(2026,7,9);
  const store=createStore({filename:':memory:',now:()=>time,accountNumber:()=>String(++n),
    getLiveActor:(a,ctx)=>!ctx?.sessionId||actors.get(a)?.sessionId===ctx.sessionId?actors.get(a):null});
  t.after(()=>store.close());
  function player(name='海贝'){
    const {account}=store.createUser({name,passwordHash:'scrypt$otter-test'}),ctx=store.createSession(account);
    function enter(scene='1',server=1,owner=''){
      store.savePosition(account,{scene,server,visitOwner:owner});
      actors.set(account,{account,sessionId:ctx.sessionId,scene,server,owner});
    }
    function login(){const {scene,server,owner}=actors.get(account);Object.assign(ctx,store.createSession(account));enter(scene,server,owner);}
    const read=()=>store.getOtterStory(account,ctx),send=b=>store.otterStoryAction(account,b,ctx);
    const owner=()=>actors.get(account).owner;
    function step(){
      const {story:s}=read();
      return send({action:actions[s.step],step:s.step,ticket:s.ticket,
        confirmed:true,requestId:crypto.randomUUID()});
    }
    enter();
    async function open(hash='',hook){
      const {Events,Element,document}=dom(),root=new Events(),parent=new Events();
      const calls=[],messages=[],adopted=[];
      Object.defineProperty(Element.prototype,'isConnected',{get(){return document.body.contains(this);}});
      Element.prototype.focus=function(){document.activeElement=this;};
      for(const id of ['title','list','nav','hint','rules']){
        const el=document.createElement('div');el.id=id;document.body.append(el);
      }
      const get=id=>document.getElementById(id),text=(id='list')=>get(id).textContent;
      const actor=structuredClone(store.getProfile(account)),{server,scene}=actor,room={server,scene,owner:owner()};
      Object.assign(parent,{BoxOnline:{ready:true,room,sceneEpoch:1},BoxScenes:{current:scene},
        postMessage:(body,origin)=>messages.push([structuredClone(body),origin]),
        BoxAPI:{getProfile:()=>actor,adopt:p=>{adopted.push(p);Object.assign(actor,p);parent.emit('box:profile');},
          async request(path,opts){
            const body=opts.body&&structuredClone(opts.body);calls.push({path,body,opts});
            const run=()=>structuredClone(body?send(body):read());
            return hook?hook(run,body):run();
          }}});
      Object.assign(root,{window:root,parent,document,crypto:crypto.webcrypto,frameElement:{isConnected:true},
        AbortController,location:{origin:'http://local.invalid',hash:hash},
        sessionStorage:{getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)}});
      vm.runInNewContext(src,root);await settle();
      async function press(...ids){
        for(const id of ids){
          const b=get(id);assert.ok(b,id+' absent on '+text()+' / '+text('hint'));
          assert.ok(!b.disabled,id+' disabled');b.click();await settle();
        }
      }
      async function trip(destination){
        const count=calls.length,old=get('to-'+destination);await press('to-'+destination);old.click();
        assert.equal(calls.length,count);assert.equal(messages.length,1);assert.deepEqual(messages.at(-1),[{type:'box-world:journey-go',destination,
          target:{account,server,scene},rule:'otter'},'http://local.invalid']);
      }
      const close=()=>root.BoxOtter.close();
      return {get,text,calls,root,parent,actor,press,trip,close,messages,adopted,hook:f=>hook=f};
    }
    function rent(){
      enter('matou');store.rentQuayGear(account,{item:'shark',days:1,requestId:crypto.randomUUID()},ctx);
    }
    function meal(){
      function serve(action,extra){
        const {scene,server,revision}=store.getKitchen(account,ctx).kitchen;
        return store.kitchenAction(account,{action,scene,server,expectedRevision:revision,...extra,
          requestId:crypto.randomUUID()},ctx).kitchen;
      }
      enter('coffee2');let r=serve('start').round;
      for(let n=0;n<240&&[0,1,2,4].some(i=>r.gains[i]<3);n++){
        const [a,b]=findSwap(r.cells);time+=300;
        r=serve('swap',{roundId:r.id,a,b}).round;
      }
      serve('pack',{roundId:r.id});enter('nongshe');serve('cook',{id:'12071'});
    }
    function fruit(win=true){
      enter('tribe');
      const send=(action,opt)=>store.islandAction(account,{action,game:'fruit',...opt,requestId:crypto.randomUUID()},ctx);
      const {id,board}=send('start',{boost:false}).island.games.find(g=>g.key==='fruit').saved;
      function walk(path){
        const state=play(board,path);
        if(!state||state.left.length>state.max-path.length)return;
        if(state.won)return path;
        const i=path.at(-1);
        for(const next of path.length?[i-WIDTH,i+WIDTH,i-1,i+1]:board.marks){
          if(path.includes(next))continue;
          const result=walk([...path,next]);if(result)return result;
        }
      }
      const moves=win?walk([]):Array.from({length:14},(_,i)=>i%2);
      assert.equal(send('finish',{round:id,moves}).receipt.won,win);
    }
    function snow(n){
      enter('snowMount');
      for(let i=0;i<n;i++){
        const {ticket,minDurationMs}=store.startReward(account,'digTreasure',ctx);time+=Math.max(1000,minDurationMs);
        assert.equal(store.claimReward(account,ticket,100,ctx).reward.items[0].id,'12099');
      }
    }
    function toMelons(){
      step();rent();enter('inn');step();meal();enter('tribe');step();fruit();
      enter('beach');step();step();enter('book');step();enter('tribe');step();
    }
    function perform(){
      enter('home',1,account);
      const act=(action,values)=>store.theaterAction(account,{action,...values});
      let r=act('start',{storyId:'ugly-dragon',roleId:'10230'}).session;
      while(r.cue){
        time=r.readyAt;
        r=act('advance',{sessionId:r.id,cueId:r.cue.id}).theater.active;
      }
      time=r.readyAt;act('finish',{sessionId:r.id});
    }
    const raft=(action,extra)=>store.raftAction(account,{action,...extra,requestId:crypto.randomUUID()},ctx).room;
    return {account,ctx,read,enter,login,open,step,rent,meal,fruit,snow,toMelons,perform,raft};
  }
  return {player,storage,store,tick:(ms=86400000)=>time+=ms};
}

test('水獭手记 · 租帽刚到期且资料版本未变，刷新后去码头看租期',async t=>{
  const {player,tick}=await game(t),p=player();
  p.step();p.rent();p.enter('inn');
  const e=await p.open(),before=e.actor.revision;
  assert.ok(e.get('confirm-horse'));tick();
  assert.equal(p.read().profile.revision,before);assert.equal(p.read().story.shark,false);
  await e.press('refresh');
  assert.equal(e.get('confirm-horse'),null);assert.equal(e.get('to-shark').textContent,'去码头看租期');
  assert.equal(e.actor.outfit.hat,'default');assert.equal(p.read().story.step,1);
  await e.trip('shark');
});

test('水獭手记 · 海滩找到小屋后同一点连按不能顺带接取第二章',async t=>{
  const {player}=await game(t),p=player();
  p.step();p.rent();p.enter('inn');p.step();p.meal();p.enter('tribe');p.step();p.fruit();p.enter('beach');
  const e=await p.open(),tap=(id,timeStamp)=>e.get(id).emit('click',{detail:1,clientX:280,clientY:546,timeStamp});
  tap('confirm-hut',100);await settle();tap('confirm-continue',235);await settle();
  assert.equal(p.read().story.step,4);assert.equal(e.calls.length,2);
  tap('confirm-continue',900);await settle();assert.equal(p.read().story.step,5);
});

test('水獭手记 · 两章按实玩进度指路，食材、胜局和演出不代打，核对时不扣五块冰西瓜',async t=>{
  const {player}=await game(t),p=player();
  let e=await p.open();assert.equal(e.calls.length,1);assert.equal(e.calls[0].path,'/api/otter-story');
  assert.equal(e.calls[0].opts.method,'GET');assert.equal(e.calls[0].body,undefined);
  await e.press('confirm-enroll');assert.equal(e.calls[1].path,'/api/otter-story/action');
  assert.deepEqual(Object.keys(e.calls[1].body).sort(),['action','confirmed','requestId','step','ticket']);
  assert.ok(e.get('to-shark'));assert.equal(e.get('to-inn'),null);await e.trip('shark');e.close();
  p.rent();e=await p.open();await e.trip('inn');e.close();
  p.enter('inn');e=await p.open();await e.press('confirm-horse');
  assert.ok(e.get('to-nongshe'));assert.match(e.text(),/消耗|食材/);await e.trip('coffee2');e.close();
  p.enter('tribe');e=await p.open();assert.equal(e.get('confirm-child'),null);await e.trip('nongshe');e.close();
  p.meal();e=await p.open();assert.match(e.text(),/四宝盘盘做好了/);
  assert.equal(e.actor.otterStory.step,2);await e.trip('tribe');e.close();
  p.enter('tribe');e=await p.open();await e.press('confirm-child');
  assert.match(e.text(),/领取奖励/);await e.trip('fruit');e.close();
  p.fruit(false);p.enter('beach');e=await p.open();assert.equal(e.get('confirm-hut'),null);e.close();
  p.fruit();e=await p.open();assert.equal(e.actor.otterStory.step,3);await e.trip('beach');e.close();
  p.enter('beach');e=await p.open();await e.press('confirm-hut');
  assert.equal(e.actor.otterStory.step,4);assert.ok(e.get('confirm-continue'));assert.equal(e.get('to-book'),null);
  await e.press('confirm-continue');await e.trip('book');e.close();
  p.enter('book');e=await p.open();await e.press('confirm-report');await e.trip('tribe');e.close();
  p.enter('tribe');e=await p.open();await e.press('confirm-ask');await e.trip('snowMount');e.close();
  p.snow(4);p.enter('tribe');e=await p.open();assert.match(e.text(),/还缺 1 块/);assert.equal(e.get('prepare'),null);e.close();
  p.snow(1);e=await p.open();assert.equal(e.get('prepare'),null);await e.trip('tribe');e.close();
  p.enter('tribe');e=await p.open();const before=p.read().profile;
  assert.equal(e.get('confirm-melon'),null);await e.press('prepare');assert.match(e.text(),/背包仍有 5 块/);
  const stale=e.get('confirm-melon');await e.press('cancel');stale.click();await settle();
  assert.equal(e.calls.length,1);assert.equal(p.read().story.step,7);
  await e.press('prepare','confirm-melon');assert.equal(e.calls.length,2);
  assert.deepEqual(e.actor.inventory,before.inventory);assert.equal(e.actor.coins,before.coins);
  await e.trip('5');e.close();
  p.enter('5');e=await p.open();await e.press('confirm-mother');await e.trip('beach');e.close();
  p.enter('beach');e=await p.open();await e.press('confirm-invite');await e.trip('theater');e.close();
  p.enter('5');e=await p.open();assert.equal(e.get('confirm-finish'),null);assert.match(e.text(),/丑小龙的梦想/);e.close();
  p.perform();e=await p.open();assert.equal(e.actor.otterStory.step,10);await e.trip('5');e.close();
  p.enter('5');e=await p.open();const old=p.read().profile;
  await e.press('confirm-finish');assert.equal(e.actor.otterStory.step,11);assert.match(e.text(),/两章已完成/);
  assert.deepEqual(e.actor.inventory,old.inventory);assert.equal(e.actor.coins,old.coins);
  await e.press('record');assert.equal(e.get('list').querySelectorAll('.stamp').length,11);
  await e.press('back');await e.trip('missions');e.close();
  e=await p.open();assert.equal(e.get('confirm-finish'),null);assert.equal(e.calls.length,1);
});

test('水獭手记 · 旧冰西瓜可用，数量变化后原票失效，核对前按最新数量再次确认',async t=>{
  const {player}=await game(t),p=player();p.snow(5);p.toMelons();
  const e=await p.open();assert.match(e.text(),/现有 5 块/);
  await e.press('prepare');p.snow(1);p.enter('tribe');
  await e.press('confirm-melon');assert.ok(e.get('reload'));assert.equal(e.get('check'),null);
  assert.equal(p.read().story.step,7);assert.match(e.text(),/物品已变化/);
  await e.press('reload');assert.equal(e.get('confirm-melon'),null);assert.match(e.text(),/现有 6 块/);
  await e.press('prepare');const last=e.get('confirm-melon');
  e.actor.inventory.items.find(row=>String(row[1])==='12099')[3]=4;
  last.click();await settle();assert.equal(e.get('confirm-melon'),null);assert.ok(e.get('reload'));
  assert.equal(e.calls.filter(c=>c.body).length,1);assert.equal(p.read().story.step,7);
  e.close();const fresh=await p.open();await fresh.press('prepare','confirm-melon');
  assert.equal(p.read().story.melons,6);assert.equal(p.read().story.step,8);
});

test('水獭手记 · 回执数量异常则查原单，木筏用掉冰西瓜后跨日换站仍按完成记录回顾',async t=>{
  const {player,tick,storage}=await game(t),p=player(),q=player('水花');
  p.snow(5);p.toMelons();
  let e=await p.open('',(run,b)=>{
    const result=run();
    if(b){
      result.profile.inventory.items.find(row=>row[1]==='12099')[3]=4;
      result.story.melons=4;
    }
    return result;
  });
  await e.press('prepare','confirm-melon');const body=e.calls[1].body;
  assert.ok(e.get('check'));assert.equal(e.adopted.length,0);assert.equal(storage.size,1);e.close();
  assert.equal(p.read().story.melons,5);assert.equal(p.read().story.step,8);
  q.enter('beach');p.enter('beach');
  const {id,code}=q.raft('create',{solo:false});
  const room=p.raft('join',{code}),row=q.raft('row',{id,revision:room.revision,step:0});
  p.raft('toss',{id,revision:row.revision,lane:3,item:'12099'});
  const other=await q.open();assert.equal(other.get('check'),null);other.close();
  tick();p.login();p.enter('home',19,p.account);e=await p.open();
  assert.ok(e.get('check'));await e.press('check');assert.deepEqual(e.calls[1].body,{...body,check:true});
  assert.equal(storage.size,0);assert.equal(e.actor.server,19);assert.equal(p.read().story.melons,4);
  assert.match(e.text('hint'),/原收据已核对.*第 1 站/);assert.match(e.text(),/冰西瓜已经核对完/);
  assert.equal(e.get('prepare'),null);await e.trip('5');
});

test('水獭手记 · 确认后关窗不能带回迟单，查空不自动补交，断线后旧按钮失效',async t=>{
  const {player}=await game(t),p=player();let resume;
  let e=await p.open('',(run,b)=>b?new Promise(resolve=>resume=()=>resolve(null)):run());
  await e.press('confirm-enroll','leave');assert.ok(e.calls[1].opts.signal.aborted);resume();await settle();
  assert.equal(e.adopted.length,0);assert.equal(e.text(),'');
  e=await p.open();await e.press('check');assert.match(e.text(),/暂未查到/);
  await e.press('reload');assert.equal(p.read().story.step,0);assert.equal(e.calls.filter(c=>c.body&&!c.body.check).length,0);
  const old=e.get('confirm-enroll');e.parent.BoxOnline.sceneEpoch++;
  old.click();await settle();assert.ok(e.get('reload'));assert.equal(p.read().story.step,0);
  await e.press('reload','confirm-enroll');old.click();await settle();assert.equal(p.read().story.step,1);
  e.actor.account='9990123';await e.press('refresh');
  assert.equal(e.messages.at(-1)[0].type,'box-world-close-game');assert.equal(e.text(),'');
});

test('水獭手记 · 私人房间只读，旧帽与新名互认，证据和票据串错均不接纳',async t=>{
  const {player}=await game(t),p=player();
  p.enter('home',1,p.account);let e=await p.open();assert.equal(e.get('confirm-enroll'),null);
  assert.match(e.text('hint'),/公共场景/);e.close();
  p.enter('1');p.step();p.rent();p.enter('inn');
  e=await p.open('',run=>{const r=run();r.profile.inventory.caps.find(row=>row[0]==='shark')[0]='10033';return r;});
  assert.ok(e.get('confirm-horse'));await e.press('record');assert.match(e.text(),/还没有接取这一章/);e.close();
  for(const wrong of [r=>r.story.meal='12070',r=>r.story.show=true,r=>r.story.fruit=true,
    r=>r.story.melons=1,r=>r.story.shark=false,r=>r.story.history[0].scene='home',
    r=>r.story.account='1000000',r=>r.story.history[0].step=2,r=>r.profile.otterStory.step=0]){
    e=await p.open('',run=>{const r=run();wrong(r);return r;});
    assert.ok(e.get('reload'));assert.equal(e.get('confirm-horse'),null);assert.equal(e.adopted.length,0);e.close();
  }
  e=await p.open('',(run,b)=>{
    const r=run();if(b?.check)r.replayed=false;else if(b)r.receipt.ticket='f'.repeat(32);return r;
  });
  await e.press('confirm-horse','check');assert.ok(e.get('check'));assert.equal(e.adopted.length,0);
  e.hook(null);await e.press('check');assert.equal(e.actor.otterStory.step,2);
  assert.equal(e.calls.filter(c=>c.body&&!c.body.check).length,1);
});

test('水獭手记 · 两章配图均来自交接包，仅调用本章接口，触屏按钮和减少动态模式保留',()=>{
  const html=fs.readFileSync(dir+'index.html','utf8'),css=fs.readFileSync(dir+'otter.css','utf8');
  for(const id of ['title','list','nav','hint','rules'])assert.ok(html.includes('id="'+id+'"'));
  for(const file of ['legacy/life/theater-book.png','legacy/life/theater-roles.png','legacy/UI/item/12099.svg',
    'legacy/canvas/mall/assets/wear/shark.png','legacy/canvas/island/fruit.svg','map/restored/home-yard-flower-clean-v1.png',
    ...['jiujiu','qiangqiang-classic','kela-classic'].map(n=>'legacy/world-atlas/assets/characters/'+n+'.png'),
    ...[0,1,2,4].map(i=>'legacy/canvas/supperzzle/img/uni/'+i+'.png'),
    ...['book','5','tribe','beach','inn','nongshe','snowMount'].map(id=>'map/'+id+'.jpg')])assert.ok(fs.existsSync('public/'+file));
  assert.match(css,/touch-action:manipulation/);assert.match(css,/prefers-reduced-motion/);
  assert.doesNotMatch(src+html+css,/https?:|innerHTML|BoxSave|\/api\/(?!otter-story)/);
});
