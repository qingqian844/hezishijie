const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),crypto=require('node:crypto');
const {dom,settle}=require('./helpers/tower-client-fixture.cjs');
const base='public/legacy/canvas/jurassic/',script=fs.readFileSync(base+'jurassic.js','utf8');
const signup=Date.UTC(2026,5,30,16),start=Date.UTC(2026,6,9,16),end=Date.UTC(2026,7,10,16);
const places=['2','3','4','5','6','7','matou','square','townHall','treeHouse'];

// Real in-memory account, room and settlement methods. No browser, travel or HTTP listener.
async function world(t,time=start){
  const {createStore}=await import('../server/store.mjs');
  const actors=new Map(),storage=new Map();let counter=7284001;
  const store=createStore({filename:':memory:',now:()=>time,accountNumber:()=>String(++counter),
    getLiveActor:(a,ctx)=>actors.get(a)?.sessionId===ctx?.sessionId?actors.get(a):null,
    getPresence:a=>({...actors.get(a),online:true,authenticated:true})});
  t.after(()=>store.close());
  function player(name){
    const {account}=store.createUser({name,passwordHash:'scrypt$camp-test'});
    let ctx=store.createSession(account);
    function enter(scene='1',server=1){
      store.savePosition(account,{scene,server});
      actors.set(account,{account,scene,server,sessionId:ctx.sessionId});
    }
    function renew(){ctx=store.createSession(account);}
    enter();
    const read=()=>store.getJurassic(account,ctx),send=b=>store.jurassicAction(account,b,ctx);
    function victory(){
      const battle=(action,args)=>store.worldBattleAction(account,{requestId:crypto.randomUUID(),action,...args},ctx);
      enter('stonehenge');battle('camp-choose',{camp:'konglong'});
      enter('dinosaur');
      for(let i=0;i<2;i++)battle('boss-supply',{weapon:'fireball'});
      const bossId=battle('boss-start').worldBattles.boss.id;time+=5000;
      let result;
      for(let i=0;i<12;i++){
        if(i)time+=600;
        result=battle('boss-hit',{bossId,weapon:'fireball'});
      }
      assert.equal(result.worldBattles.boss.state,'defeated');
      enter();
    }
    const profile=()=>store.getProfile(account);

    async function open(hook,patch={}){
      const {Events,Element,document}=dom(),root=new Events(),parent=new Events();
      Object.defineProperty(Element.prototype,'isConnected',{get(){return document.body.contains(this);}});
      Element.prototype.focus=function(){document.activeElement=this;};
      for(const id of ['tabs','desk','tools','leave','status','period','place']){
        const n=document.createElement(id==='leave'?'button':'div');
        n.id=id;document.body.append(n);
      }
      const get=id=>document.getElementById(id),text=id=>get(id).textContent;
      const actor={...profile(),...patch},room={server:actor.server,scene:actor.scene},elapsed=time;
      const calls=[],messages=[],changed=[];
      Object.assign(parent,{
        BoxScenes:{current:actor.scene},BoxOnline:{ready:true,room,sceneEpoch:1},
        dispatchEvent:e=>changed.push(structuredClone(e)),postMessage:(data,origin)=>messages.push([structuredClone(data),origin]),
        BoxAPI:{getProfile:()=>actor,async request(path,opts){
          const b=opts.body&&structuredClone(opts.body);calls.push({path,opts,b});
          const run=()=>structuredClone(b?send(b):read());
          return hook?hook(run,b):run();
        }}
      });
      Object.assign(root,{window:root,document,parent,frameElement:{isConnected:true},performance:{now:()=>time-elapsed},
        location:{origin:'http://local.invalid',hash:actor.scene==='1'?'#camp':'#egg'},crypto:crypto.webcrypto,
        AbortController,CustomEvent:class{constructor(type,{detail}){Object.assign(this,{type,detail});}},
        sessionStorage:{getItem:k=>storage.get(k)||null,setItem:(k,s)=>storage.set(k,s),removeItem:k=>storage.delete(k)}});
      vm.runInNewContext(script,root);await settle();
      async function press(...ids){
        for(const id of ids){
          const n=get(id);assert.ok(n,id+' absent on '+text('desk'));
          assert.ok(!n.disabled,id+' disabled');n.click();await settle();
        }
      }
      return {root,parent,get,text,actor,calls,press,messages,changed,hook:f=>hook=f,
        dispose:()=>root.BoxJurassic.close()};
    }
    return {account,open,renew,enter,victory,profile,read:()=>read().jurassic};
  }
  return {player,storage,set:t=>time=t};
}

async function join(p,school='fern'){
  const page=await p.open();
  await page.press('school-'+school,'confirm-join');
  assert.match(page.text('heading'),/报名成功/);page.dispose();
}
test('侏罗纪 · 车站选校、取消和手动报名，预报期无寻蛋跳转，跨期回顾只读',async t=>{
  const x=await world(t,signup-1),p=x.player('青苔'),ui=await p.open();
  assert.equal(ui.get('confirm-join'),null);
  x.set(signup);await ui.press('refresh');
  assert.equal(ui.get('confirm-join').disabled,true);
  await ui.press('school-sun','clear','school-fern');
  assert.equal(ui.calls.length,2);
  const b=ui.get('confirm-join');b.click();b.click();await settle();
  assert.equal(ui.calls.length,3);assert.equal(p.read().school,'fern');
  assert.equal(ui.calls[0].path,'/api/jurassic');assert.equal(ui.calls[2].path,'/api/jurassic/action');
  assert.ok(ui.calls.every(({opts})=>opts.adoptProfile===false));
  assert.equal(ui.calls[2].b.confirmed,true);assert.equal(x.storage.size,0);
  assert.deepEqual(ui.changed.at(-1),{type:'box:jurassic-changed',detail:{account:p.account,scene:'1',server:1}});
  await ui.press('show-map');assert.equal(ui.get('to-2'),null);
  await ui.press('lookup');assert.equal(ui.calls.at(-1).b.action,'check');
  assert.match(ui.text('heading'),/原单已核实/);
  ui.dispose();
  x.set(Date.UTC(2027,6,11));p.renew();p.enter('1',120);
  const next=await p.open();await next.press('tab-archive','year-2026','show-map');
  assert.match(next.text('desk'),/2026 年 · 往期回顾 · 蕨叶学校/);assert.equal(next.get('to-2'),null);
  assert.deepEqual(next.calls.at(-1).b,{action:'read',year:2026});
  await next.press('latest','school-sun','confirm-join');
  assert.equal(p.read().school,'sun');assert.deepEqual(p.read().history,[2026]);
});

test('侏罗纪 · 十地本人抵达，抢先拾取只记一枚，零分阻交，真实胜场后重新报价翻倍',async t=>{
  const x=await world(t),a=x.player('青苔'),b=x.player('白桦');
  await join(a);await join(b);
  const ui=await a.open();await ui.press('tab-guide','harbor','tab-map','to-2');
  assert.equal(ui.messages[0][0].destination,'matou');
  assert.deepEqual(ui.messages[1],[{type:'box-world:journey-go',rule:'jurassic',
    target:{account:a.account,scene:'1',server:1},destination:'2'},'http://local.invalid']);
  ui.dispose();const before=a.profile().inventory;
  a.enter('2');b.enter('2',12);
  const left=await a.open(),right=await b.open();
  assert.equal(a.read().team.eggs.length,0);await left.press('cancel');
  assert.equal(left.calls.length,1);
  await right.press('confirm-pick');await left.press('to-2','confirm-pick');
  assert.match(left.text('desk'),/同学刚找到/);await left.press('reload');
  assert.match(left.text('desk'),/同校伙伴/);
  assert.deepEqual(a.read().mine.eggs,[]);left.dispose();right.dispose();
  for(const site of places.slice(1)){
    a.enter(site,120);
    const spot=await a.open();await spot.press('confirm-pick');
    assert.equal(spot.calls.at(-1).b.scene,site);
    assert.match(spot.text('heading'),/拾取恐龙蛋成功/);
    if(site==='treeHouse'){
      await spot.press('station');assert.equal(spot.messages[0][0].destination,'1');
    }
    spot.dispose();
  }
  assert.deepEqual(a.profile().inventory,before);
  b.enter('1',12);const station=await b.open();
  assert.match(station.text('desk'),/第一分/);assert.equal(station.get('offer'),null);
  a.victory();await station.press('refresh','offer','cancel','offer');
  assert.match(station.text('desk'),/1 分 → 2 分/);
  x.set(start+400000);a.victory();
  await station.press('confirm-deliver');assert.match(station.text('desk'),/校分、赛程或站台变了/);
  assert.equal(b.read().team.bonus,0);
  await station.press('reload','offer');assert.match(station.text('desk'),/2 分 → 4 分/);
  await station.press('confirm-deliver','lookup');
  assert.match(station.text('desk'),/原单已核实/);assert.equal(b.read().team.total,4);
  await station.press('back');assert.equal(station.get('offer'),null);
  assert.equal(a.read().mine.base,2);assert.ok(!station.text('desk').includes(a.account));
});

test('侏罗纪 · 回执丢失后换站重登，先核原单，查空时不补写',async t=>{
  const x=await world(t),a=x.player('青苔'),b=x.player('白桦');
  const ui=await a.open((run,b)=>{const data=run();if(b)throw Error('lost');return data;});
  await ui.press('school-sun','confirm-join');assert.ok(ui.get('check'));
  assert.equal(a.read().school,'sun');const order=ui.calls[1].b;
  ui.dispose();
  const other=await b.open();assert.equal(other.get('check'),null);other.dispose();
  a.renew();a.enter('3',88);
  const back=await a.open();assert.equal(back.calls.length,1);assert.equal(back.get('confirm-pick'),null);
  await back.press('check');
  assert.deepEqual(back.calls[1].b,{action:'check',requestId:order.requestId});
  assert.match(back.text('desk'),/第 1 站 · 中央车站/);assert.match(back.text('place'),/第 88 站/);
  assert.equal(x.storage.size,0);back.dispose();
  const missed=await a.open((run,b)=>{if(b?.action==='pick')throw Error('offline');return run();});
  await missed.press('confirm-pick','check');assert.match(missed.text('desk'),/暂时没有查到/);
  await missed.press('check','return');assert.ok(missed.get('confirm-pick'));
  assert.equal(missed.calls.filter(c=>c.b?.action==='pick').length,1);
  assert.deepEqual(a.read().team.eggs,[]);assert.equal(x.storage.size,0);
});

test('侏罗纪 · 访客、断开、换号、过期和迟回的确认单均不串给下一人',async t=>{
  const x=await world(t,end-5000),a=x.player('青苔');
  const guest=await a.open(null,{visitOwner:'7712211'});assert.equal(guest.calls.length,0);
  const ui=await a.open();await ui.press('school-sun');ui.parent.BoxOnline.sceneEpoch++;
  await ui.press('confirm-join');assert.equal(ui.calls.length,1);assert.ok(ui.get('reload'));
  await ui.press('reload','school-fern');
  let resolve;
  ui.hook(run=>new Promise(done=>{const data=run();resolve=()=>done(data);}));
  await ui.press('confirm-join');
  ui.actor.account='7712211';ui.parent.emit('box:profile');assert.ok(ui.calls.at(-1).opts.signal.aborted);
  resolve();await settle();
  assert.equal(ui.text('desk'),'');assert.equal(ui.changed.length,2);
  assert.equal(ui.messages[0][0].type,'box-world-close-game');
  a.enter('treeHouse',22);const next=await a.open();await next.press('check','tab-map','to-treeHouse');
  x.set(end);await next.press('confirm-pick');
  assert.match(next.text('desk'),/赛程刚刚变更/);assert.equal(next.calls.length,2);
  await next.press('reload');assert.equal(next.get('confirm-pick'),null);
  assert.match(next.text('desk'),/已结束/);assert.equal(a.read().team.eggs.length,0);
});

test('侏罗纪 · 单号、站台、选校、总分及地点异常一律重读，拒绝把错单当成功',async t=>{
  const x=await world(t),a=x.player('青苔');
  const ui=await a.open((run,b)=>{
    const d=run();
    if(b?.action==='join')d.receipt.school='sun';
    if(b?.action==='check')d.receipt.requestId='0'.repeat(32);
    return d;
  });
  await ui.press('school-fern','confirm-join','check');
  assert.ok(ui.get('check'));assert.equal(ui.changed.length,1);assert.equal(x.storage.size,1);
  ui.hook(null);await ui.press('check');assert.match(ui.text('desk'),/蕨叶学校/);
  ui.dispose();
  for(const mutate of [v=>v.server++,v=>v.account='7777777',v=>v.team.total++,v=>v.team.eggs.push('treeHouse','2'),
    v=>v.mine.eggs.push('3'),v=>v.team.deliveredAt=start,v=>v.startsAt++,v=>v.ticket='0'.repeat(32)]){
    const page=await a.open(run=>{const d=run();mutate(d.jurassic);return d;});
    assert.equal(page.changed.length,0);assert.ok(page.get('reload'));assert.equal(page.get('offer'),null);
    page.dispose();
  }
});

test('侏罗纪 · 上届报名丢回单，本届在别处已改报另一所学校，核单和寻蛋图注明年份',async t=>{
  const w=await world(t),p=w.player('青苔');
  const first=await p.open((run,b)=>{const v=run();if(b)throw Error('offline');return v;});
  await first.press('school-fern','confirm-join');
  assert.equal(w.storage.size,1);first.dispose();
  w.set(Date.UTC(2027,6,11));p.renew();p.enter('1',5);
  const pending=new Map(w.storage);
  w.storage.clear();
  await join(p,'sun');
  for(const [k,v] of pending)w.storage.set(k,v);
  const book=await p.open();await book.press('check');
  assert.equal(p.read().school,'sun');assert.equal(w.storage.size,0);
  assert.match(book.text('desk'),/2026 年加入蕨叶学校/);assert.doesNotMatch(book.text('desk'),/本届已加入/);
  await book.press('show-map');assert.match(book.text('desk'),/2026 年封存/);
  await book.press('tab-camp');assert.match(book.text('desk'),/2026 年找到/);
  await book.press('latest');assert.match(book.text('desk'),/2027 年 · 阳光学校/);
  assert.equal(book.calls.filter(c=>c.b&&c.b.action!=='check').length,0);
});

test('侏罗纪 · 交蛋预览后再次点原处不交单，同一站抢同一个地点只记一次',async t=>{
  const w=await world(t),p=w.player('青苔'),q=w.player('花叶');
  await join(p);await join(q);p.victory();
  for(const place of places){
    p.enter(place);const site=await p.open();
    if(place==='2'){
      q.enter(place);const same=await q.open();
      await Promise.all([site.press('confirm-pick'),same.press('confirm-pick')]);
      assert.deepEqual(p.read().team.eggs,['2']);
      const loser=site.get('reload')?site:same;
      await loser.press('reload');assert.match(loser.text('desk'),/同校伙伴/);same.dispose();
    }else await site.press('confirm-pick');
    site.dispose();
  }
  p.enter();q.enter();
  const camp=await p.open(),other=await q.open();
  const first=()=>camp.get('desk').querySelectorAll('.actions button')[0];
  assert.equal(first().id,'offer');first().click();
  first().click();await settle();
  assert.equal(p.read().team.bonus,0);assert.equal(camp.calls.length,1);
  await camp.press('offer');camp.root.emit('keydown',{key:'Escape'});
  assert.ok(camp.get('offer'));assert.equal(camp.calls.length,1);
  await camp.press('offer');await other.press('offer','confirm-deliver');
  await camp.press('confirm-deliver');assert.match(camp.text('desk'),/本校已交蛋/);
  await camp.press('reload');assert.match(camp.text('desk'),/同校伙伴/);
  assert.equal(p.read().team.total,2);assert.equal(camp.get('offer'),null);
});

test('侏罗纪 · 静态面板与原有图标完整，控件支持触屏，无外站、额外背包或发奖路径',()=>{
  const html=fs.readFileSync(base+'index.html','utf8'),css=fs.readFileSync(base+'jurassic.css','utf8');
  for(const id of ['tabs','desk','tools','leave','status','period','place'])assert.ok(html.includes('id="'+id+'"'));
  for(const path of ['world-atlas/assets/characters/shandian-youyou.png','UI/item/12114.svg','UI/item/12110.svg','UI/item/12090.svg'])
    assert.ok(fs.existsSync('public/legacy/'+path));
  const host=fs.readFileSync('public/legacy/local-game.css','utf8');
  assert.equal(host.split('[src^="canvas/jurassic/index.html"]').length-1,4);
  assert.match(css,/touch-action:manipulation/);assert.match(css,/min-height:45px/);
  assert.doesNotMatch(script+html+css,/https?:|BoxSave|innerHTML|\/api\/(reward|purchase|inventory)/);
});
