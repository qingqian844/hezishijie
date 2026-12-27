const test=require('node:test'),assert=require('node:assert/strict');
const vm=require('node:vm'),fs=require('node:fs'),crypto=require('node:crypto');
const {dom,settle}=require('./helpers/tower-client-fixture.cjs');
const dir='public/legacy/canvas/yard-errands/',src=fs.readFileSync(dir+'yard-errands.js','utf8');
const rooms={sweep:'square',cow:'ranch'},all=n=>({12064:n,12065:n,12066:n});

async function game(t){
  const {createStore}=await import('../server/store.mjs');
  const {yardDay}=await import('../server/home-growth.mjs');
  const actors=new Map(),storage=new Map();
  let n=7169500,time=Date.UTC(2026,7,9);
  const store=createStore({filename:':memory:',now:()=>time,accountNumber:()=>String(++n),
    getLiveActor:(a,ctx)=>actors.get(a)?.sessionId===ctx?.sessionId?actors.get(a):null});
  t.after(()=>store.close());
  function player(name){
    const {account}=store.createUser({name,passwordHash:'scrypt$yard-client-test'}),ctx=store.createSession(account);
    function enter(scene='1',server=1,owner=''){
      store.savePosition(account,{scene,server,visitOwner:owner});
      actors.set(account,{account,sessionId:ctx.sessionId,scene,server,owner});
    }
    function login(){Object.assign(ctx,store.createSession(account));}
    const read=()=>store.getYardStories(account,ctx),send=b=>store.yardStoriesAction(account,b,ctx);
    const friend=p=>store.respondFriend(p.account,store.requestFriend(account,p.account).request.id,'accept');
    const home=p=>enter('home',1,p?.account||account);
    const owner=()=>actors.get(account).owner;
    const yard=(action,extra)=>store.yardAction(account,{action,owner:owner(),day:yardDay(time),...extra},ctx);
    const cells=()=>store.getYard(account,owner()).yard.weeds.cells;
    function grass(){for(const [cell,kind] of cells().entries())if(kind>=0&&kind<3)yard('weed',{cell});}
    function sweep(){const ticket=yard('start').sweep.ticket;time+=3000;yard('sweep',{ticket});}
    enter();

    async function open(task,hook){
      const {Events,Element,document}=dom(),root=new Events(),parent=new Events();
      const calls=[],messages=[],adopted=[];
      Object.defineProperty(Element.prototype,'isConnected',{get(){return document.body.contains(this);}});
      Element.prototype.focus=function(){document.activeElement=this;};
      for(const id of ['title','badge','counts','list','nav','hint','rules']){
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
        AbortController,location:{origin:'http://local.invalid',hash:'#'+task},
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
          target:{account,server,scene},rule:'yard-errands'},'http://local.invalid']);
      }
      const close=()=>root.BoxYardErrands.close();
      return {get,text,calls,root,parent,actor,press,trip,close,messages,adopted,hook:f=>hook=f};
    }
    async function begin(task){
      enter();const a=await open(task);await a.press('confirm-enroll');a.close();
      enter(rooms[task]);const b=await open(task);await b.press('confirm-agree');b.close();
      assert.equal(read().stories[task].step,2);
    }
    return {account,ctx,read,enter,home,login,friend,open,begin,grass,sweep,cells,yard};
  }
  return {player,storage,store,tick:(ms=86400000)=>time+=ms};
}

test('院子委托 · 未收到确认回执时也能点返回，重开只核原单',async t=>{
  const {player}=await game(t),p=player('青草');let resume;
  const e=await p.open('sweep',(run,b)=>b?new Promise(r=>{const reply=run();resume=()=>r(reply);}):run());
  await e.press('confirm-enroll','leave');
  assert.equal(e.calls[1].opts.signal.aborted,true);
  assert.equal(e.messages.at(-1)[0].type,'box-world-close-game');
  resume();await settle();assert.equal(e.adopted.length,0);
  const again=await p.open('sweep');await again.press('check');
  assert.deepEqual(again.calls[1].body,{...e.calls[1].body,check:true});
  assert.equal(p.read().stories.sweep.step,1);
});

test('院子委托 · 已到地瓜面前接取，重绘后同一点的第二下不能直接答应',async t=>{
  const {player}=await game(t),p=player('青草');p.enter('square');
  const e=await p.open('sweep'),tap=(id,timeStamp)=>e.get(id).emit('click',{detail:1,clientX:338,clientY:522,timeStamp});
  tap('confirm-enroll',100);await settle();tap('confirm-agree',235);await settle();
  assert.equal(p.read().stories.sweep.step,1);assert.equal(e.calls.length,2);
  tap('confirm-agree',900);await settle();assert.equal(p.read().stories.sweep.step,2);
});

test('每日手记 · 两份委托分开接取，地点正确才可答应，选项和导航不替人提交',async t=>{
  const {player}=await game(t),a=player('青草');
  for(const task of ['sweep','cow']){
    const e=await a.open(task),npc=task==='cow'?'xiaoniu':'yambean';
    assert.equal(e.calls[0].path,'/api/yard-stories');assert.equal(e.adopted.length,0);
    const old=e.get('confirm-enroll');old.click();old.click();await settle();old.click();
    assert.equal(e.calls.length,2);
    const req=e.calls[1],id=req.body.requestId;
    assert.equal(req.path,'/api/yard-stories/action');assert.equal(req.opts.adoptProfile,false);
    assert.deepEqual(req.body,{task,action:'enroll',step:0,confirmed:true,ticket:req.body.ticket,requestId:id});
    assert.equal(e.actor.yardStories[task],1);assert.equal(e.adopted.length,1);
    assert.equal(e.get('confirm-agree'),null);await e.trip(npc);e.close();
  }
  assert.deepEqual(a.read().profile.yardStories,{sweep:1,cow:1});
  a.enter('square',12);
  const wrong=await a.open('cow');assert.equal(wrong.get('confirm-agree'),null);await wrong.trip('daily');wrong.close();
  const desk=await a.open('sweep');await desk.press('confirm-agree');
  assert.deepEqual(desk.actor.yardStories,{sweep:2,cow:1});await desk.trip('home');desk.close();
  a.enter('ranch');
  const stable=await a.open('cow');await stable.press('confirm-agree');
  assert.deepEqual(stable.actor.yardStories,{sweep:2,cow:2});await stable.trip('friends');
});

test('垃圾扫扫扫 · 既有打扫不追认，跨日和好友院落累计满三次，回报只记完成',async t=>{
  const {player,tick}=await game(t),p=player('青草'),q=player('桃花');
  p.friend(q);p.home();p.sweep();
  await p.begin('sweep');p.home(q);p.sweep();
  const yard=await p.open('sweep');
  assert.match(yard.text(),/亲手打扫 1 \/ 3/);assert.equal(yard.get('confirm-finish'),null);
  assert.ok(!yard.text().includes(q.account));await yard.press('leave');
  assert.equal(yard.messages[0][0].type,'box-world-close-game');
  p.home();tick();p.sweep();tick();
  const ticket=p.yard('start').sweep.ticket,mid=await p.open('sweep');
  assert.match(mid.text(),/亲手打扫 2 \/ 3/);tick(3000);p.yard('sweep',{ticket});
  await mid.press('refresh');assert.match(mid.text(),/扫完三次/);await mid.trip('yambean');mid.close();
  p.enter('square',120);const done=await p.open('sweep'),before=p.read().profile;
  await done.press('confirm-finish');assert.equal(done.get('confirm-finish'),null);assert.match(done.text(),/回报完成/);
  assert.deepEqual(p.read().profile,{...before,yardStories:{sweep:3,cow:0},revision:before.revision+1});
  await done.press('record');assert.match(done.text(),/答应地瓜.*向地瓜回报.*第 120 站/);
  await done.press('back','refresh');assert.equal(done.calls.filter(r=>r.body).length,1);
});

test('奶牛告急 · 新采与食材柜分开显示，旧草不抵新采，换牛奶后需补足，回报不再扣',async t=>{
  const {player,store,tick}=await game(t),p=player('青草'),a=p.account,q=player('落叶'),r=player('春风');
  p.friend(q);p.friend(r);p.home(q);p.grass();await p.begin('cow');
  const ask=await p.open('cow');assert.match(ask.text(),/忘忧草新采 0 \/ 2柜中 2 棵/);
  assert.equal(ask.get('confirm-finish'),null);ask.close();
  p.home(r);p.grass();const buddy=await p.open('cow');
  assert.match(buddy.text(),/幸运草新采 2 \/ 2柜中 4 棵/);await buddy.trip('xiaoniu');buddy.close();
  const captain=()=>store.getSummer(a,p.ctx).summer.books.captain;
  const act=(action,extra)=>store.summerAction(a,{story:'captain',action,requestId:crypto.randomUUID(),
    ticket:captain().ticket,...extra},p.ctx);
  p.enter('nongshe');act('visit');p.enter('matou');
  store.rentQuayGear(a,{item:'shark',days:1,requestId:crypto.randomUUID()},p.ctx);
  p.enter('ballRoom');act('ask');p.enter('ranch');act('request');
  const e=await p.open('cow');act('trade',{answer:'herbs'});
  await e.press('confirm-finish');assert.match(e.text(),/进度已变化/);await e.press('reload');
  assert.match(e.text(),/新采已够，食材柜还缺草/);assert.match(e.text(),/快乐草新采 2 \/ 2柜中 1 棵/);
  assert.equal(e.get('confirm-finish'),null);e.close();
  tick();p.home(q);const partial=await p.open('cow');
  assert.equal(partial.get('leave').textContent,'回院子锄草');partial.close();
  for(const kind of [0,1,2])p.yard('weed',{cell:p.cells().indexOf(kind)});
  p.enter('ranch');const finish=await p.open('cow'),before=captain();
  await finish.press('confirm-finish');assert.match(finish.text(),/三种草，回报完成/);
  assert.deepEqual(p.read().stories.cow.stock,all(2));assert.deepEqual(captain(),before);
  assert.deepEqual(p.read().profile.yardStories,{sweep:0,cow:3});
});

test('每日手记 · 上次回执丢失，重登换站只核对原单，两个任务与两个账号分开',async t=>{
  const {player,storage}=await game(t),a=player('青草'),b=player('春风');
  const lost=await a.open('sweep',(run,body)=>{const data=run();if(body)throw Error('lost');return data;});
  await lost.press('confirm-enroll');assert.ok(lost.get('check'));assert.equal(lost.adopted.length,0);
  const first=lost.calls.at(-1).body;lost.close();
  const other=await b.open('sweep');assert.ok(other.get('confirm-enroll'));other.close();
  const cow=await a.open('cow');assert.equal(cow.get('check'),null);
  await cow.press('confirm-enroll');cow.close();
  a.login();a.enter('square',55);
  const next=await a.open('sweep');assert.equal(next.calls.length,1);
  assert.equal(next.get('confirm-agree'),null);await next.press('check');
  assert.deepEqual(next.calls[1].body,{...first,check:true});
  assert.match(next.text('hint'),/原收据已核对.*第 1 站/);
  assert.equal(next.actor.server,55);assert.deepEqual(next.actor.yardStories,{sweep:1,cow:1});
  assert.equal(storage.size,0);await next.press('confirm-agree');
  assert.equal(next.calls[2].body.step,1);assert.notEqual(next.calls[2].body.ticket,first.ticket);
  assert.deepEqual(a.read().profile.yardStories,{sweep:2,cow:1});
});

test('每日手记 · 查空可再核或回到现有进度，不能用核单补交',async t=>{
  const {player}=await game(t),a=player('青草');
  const e=await a.open('cow',(run,b)=>{if(b&&!b.check)throw Error('lost');return run();});
  await e.press('confirm-enroll','check','check');
  assert.match(e.text(),/暂未查到这张收据/);assert.equal(a.read().stories.cow.step,0);
  assert.deepEqual(e.calls.slice(-2).map(q=>q.body),Array(2).fill({...e.calls[1].body,check:true}));
  await e.press('reload');assert.ok(e.get('confirm-enroll'));
  assert.equal(e.calls.filter(q=>q.body&&!q.body.check).length,1);
});

test('每日手记 · 私人场景不能新接，换号和离场不采纳迟回，断线重连需新票',async t=>{
  const {player}=await game(t),p=player('青草'),q=player('春风');
  p.friend(q);p.home(q);const guest=await p.open('cow');assert.equal(guest.get('confirm-enroll'),null);
  assert.match(guest.text('hint'),/请回到公共场景/);guest.close();
  p.home();const home=await p.open('sweep');assert.equal(home.get('confirm-enroll'),null);home.close();
  p.enter('1');const ui=await p.open('sweep');
  ui.parent.BoxOnline.sceneEpoch++;await ui.press('confirm-enroll');
  assert.equal(ui.calls.length,1);assert.match(ui.text(),/站台已变化/);await ui.press('reload');
  let finish;
  ui.hook(run=>new Promise(done=>{const data=run();finish=()=>done(data);}));
  await ui.press('confirm-enroll');ui.actor.account=q.account;ui.parent.emit('box:profile');
  assert.ok(ui.calls[2].opts.signal.aborted);finish();await settle();
  assert.equal(ui.text(),'');assert.equal(ui.adopted.length,0);
  const page=await p.open('sweep');await page.press('check');assert.ok(page.get('to-yambean'));
  const old=page.get('to-yambean');page.root.emit('pagehide');old.click();
  assert.equal(page.messages.length,0);
});

test('每日手记 · 丢弃串单、目标和柜存失真、过早完成、异常场景及假核单',async t=>{
  const {player}=await game(t),a=player('青草');
  const ui=await a.open('cow',(run,b)=>{const d=run();if(b)d.receipt.task='sweep';return d;});
  await ui.press('confirm-enroll');assert.equal(ui.adopted.length,0);assert.ok(ui.get('check'));
  for(const change of [d=>d.receipt.server++,d=>d.receipt.step++,d=>d.receipt.requestId='wrong',d=>d.receipt.at++,
    d=>d.receipt.ticket=d.stories.cow.ticket,d=>d.replayed=false,d=>d.profile.yardStories.cow=3,
    d=>d.stories.cow.history[0].scene='home',d=>d.stories.cow.history[0].action='finish',d=>d.stories.server++,
    d=>d.stories.cow.ready=true,d=>d.stories.cow.progress[12065]=1,d=>d.stories.sweep.goal=6,
    d=>d.stories.sweep.done=true,d=>d.stories.cow.stock[12064]=-1,d=>d.stories.cow.stock[12066]=.5,
    d=>d.stories.cow.stock[12065]='2',d=>d.stories.cow.goal=3,d=>d.profile.account='1234567']){
    ui.hook(run=>{const d=run();change(d);return d;});await ui.press('check');
    assert.equal(ui.adopted.length,0);assert.ok(ui.get('check'));
  }
  ui.hook(null);await ui.press('check');assert.equal(ui.adopted.length,1);
  assert.equal(ui.calls.filter(q=>q.body&&!q.body.check).length,1);
});

test('每日手记 · 原场景和人物素材可用，独立页不直接调用院子、采蜜或交易接口',()=>{
  const html=fs.readFileSync(dir+'index.html','utf8'),css=fs.readFileSync(dir+'yard-errands.css','utf8');
  for(const id of ['title','badge','counts','list','hint','rules','nav'])assert.ok(html.includes('id="'+id+'"'));
  for(const file of ['map/square.jpg','map/ranch.jpg','map/restored/home-yard-flower-clean-v1.png',
    'legacy/map/npc/yambean.png','legacy/life/farm-merchants.png','legacy/life/yard/litter.svg',
    'legacy/life/yard/sweep.svg','legacy/life/yard/rake.svg'])assert.ok(fs.existsSync('public/'+file));
  assert.match(css,/touch-action:manipulation/);assert.match(css,/prefers-reduced-motion/);
  assert.doesNotMatch(src+html+css,/https?:|innerHTML|BoxSave|\/api\/(?!yard-stories)/);
});

test('奶牛告急 · 正常回报不应动用柜存，数量异常时核对原单，完成后现存减少不回退',async t=>{
  const {player,store}=await game(t),p=player('青草'),a=p.account;
  await p.begin('cow');
  for(const host of [player('白桦'),player('春风')]){p.friend(host);p.home(host);p.grass();}
  const captain=()=>store.getSummer(a,p.ctx).summer.books.captain;
  const act=(action,extra)=>store.summerAction(a,{story:'captain',action,requestId:crypto.randomUUID(),
    ticket:captain().ticket,...extra},p.ctx);
  p.enter('nongshe');act('visit');p.enter('matou');
  store.rentQuayGear(a,{item:'shark',days:1,requestId:crypto.randomUUID()},p.ctx);
  p.enter('ballRoom');act('ask');p.enter('ranch');act('request');
  const ui=await p.open('cow',(run,b)=>{
    const r=run();if(b&&!b.check)r.stories.cow.stock[12064]--;return r;
  });
  await ui.press('confirm-finish');assert.ok(ui.get('check'));assert.equal(ui.adopted.length,0);
  assert.deepEqual(p.read().stories.cow.stock,all(4));
  act('trade',{answer:'herbs'});await ui.press('check');
  assert.deepEqual(p.read().stories.cow.stock,all(1));assert.equal(ui.actor.yardStories.cow,3);
  assert.match(ui.text(),/柜中 1 棵.*回报完成/);assert.equal(ui.get('confirm-finish'),null);
});
