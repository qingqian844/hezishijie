const test=require('node:test'),assert=require('node:assert/strict');
const vm=require('node:vm'),fs=require('node:fs'),crypto=require('node:crypto');
const {dom,settle}=require('./helpers/tower-client-fixture.cjs');
const dir='public/legacy/canvas/dream-monster/',src=fs.readFileSync(dir+'dream-monster.js','utf8');
const actions=['enroll','report','ask','pickup','return','scare'];

async function game(t){
  const {createStore}=await import('../server/store.mjs');
  const actors=new Map(),storage=new Map();
  let n=7169500,time=Date.UTC(2026,7,9);
  const store=createStore({filename:':memory:',now:()=>time,accountNumber:()=>String(++n),
    getLiveActor:(a,ctx)=>actors.get(a)?.sessionId===ctx?.sessionId?actors.get(a):null});
  t.after(()=>store.close());
  function player(name='年兽'){
    const {account}=store.createUser({name,passwordHash:'scrypt$dream-monster-test'}),ctx=store.createSession(account);
    function enter(scene='1',server=1,owner=''){
      store.savePosition(account,{scene,server,visitOwner:owner});
      actors.set(account,{account,sessionId:ctx.sessionId,scene,server,owner});
    }
    function login(){const {scene,server,owner}=actors.get(account);Object.assign(ctx,store.createSession(account));enter(scene,server,owner);}
    const read=()=>store.getDreamMonster(account,ctx),send=b=>store.dreamMonsterAction(account,b,ctx);
    const owner=()=>actors.get(account).owner;
    function step(){
      const {story:s}=read();
      return send({action:actions[s.step],step:s.step,count:s.count,spot:s.spot,ticket:s.ticket,
        confirmed:true,requestId:crypto.randomUUID()});
    }
    enter();
    async function open(hash='',hook){
      const {Events,Element,document}=dom(),root=new Events(),parent=new Events();
      const calls=[],messages=[],adopted=[];
      Object.defineProperty(Element.prototype,'isConnected',{get(){return document.body.contains(this);}});
      Element.prototype.focus=function(){document.activeElement=this;};
      for(const id of ['title','counts','list','nav','hint','rules']){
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
          target:{account,server,scene},rule:'dream-monster'},'http://local.invalid']);
      }
      const close=()=>root.BoxDreamMonster.close();
      return {get,text,calls,root,parent,actor,press,trip,close,messages,adopted,hook:f=>hook=f};
    }
    function begin(){step();enter('book');step();enter('volcano');step();enter('2');}
    function prepare(){
      begin();for(let n=0;n<10;n++)step();
      enter('volcano');step();enter('mall');store.claimGift(account,'space',ctx);
      store.updateProfile(account,{outfit:{hat:'space'}});enter('10');
    }
    return {account,ctx,read,enter,login,open,begin,step,prepare};
  }
  return {player,storage,store,tick:(ms=86400000)=>time+=ms};
}

test('梦乡手记 · 在书屋接取后按钮已更换，同一点连按不能跳过读报道',async t=>{
  const {player}=await game(t),p=player();p.enter('book');
  const e=await p.open(),tap=(id,timeStamp)=>e.get(id).emit('click',{detail:1,clientX:338,clientY:522,timeStamp});
  tap('confirm-enroll',100);await settle();tap('confirm-report',235);await settle();
  assert.equal(p.read().story.step,1);assert.equal(e.calls.length,2);
  tap('confirm-report',900);await settle();assert.equal(p.read().story.step,2);
});

test('梦乡手记 · 现场读报道和会合，同地逐束拾满，戴头盔后先预览再确认，不动背包',async t=>{
  const {player,store}=await game(t),p=player();
  p.enter('4');let e=await p.open();
  assert.equal(e.calls.length,1);assert.equal(e.calls[0].path,'/api/dream-monster');
  assert.equal(e.calls[0].opts.method,'GET');assert.equal(e.calls[0].body,undefined);
  await e.press('confirm-enroll');assert.equal(e.calls[1].path,'/api/dream-monster/action');
  assert.equal(e.calls[1].opts.adoptProfile,false);
  await e.trip('book');e.close();p.enter('book');e=await p.open();
  await e.press('confirm-report');await e.trip('volcano');e.close();
  p.enter('volcano');e=await p.open();
  await e.press('confirm-ask');
  for(const id of ['2','5','7','6','4'])assert.ok(e.get('to-'+id));
  await e.trip('5');e.close();p.enter('5');
  e=await p.open();assert.equal(e.get('confirm-pickup'),null);e.close();
  for(let n=0;n<10;n++){
    e=await p.open('#pickup');const button=e.get('confirm-pickup');
    assert.match(e.text(),n%2?/位置 B/:/位置 A/);assert.equal(e.calls.length,1);
    await e.press('confirm-pickup');button.click();await settle();
    assert.equal(e.calls.length,2);assert.equal(e.calls[1].body.spot,n%2);
    assert.equal(e.calls[1].body.count,n*5);
    assert.deepEqual(e.actor.dreamMonster,{step:n===9?4:3,count:(n+1)*5});
    await e.press('refresh');assert.equal(e.get('confirm-pickup'),null);
    if(n<9)await e.press('leave');
  }
  await e.trip('volcano');e.close();
  p.enter('volcano');e=await p.open();await e.press('confirm-return');
  assert.match(e.text('nav'),/去城西领头盔/);assert.equal(e.get('to-10'),null);
  await e.trip('helmet');e.close();p.enter('mall');store.claimGift(p.account,'space',p.ctx);e=await p.open();
  assert.match(e.text('nav'),/去背包戴头盔/);e.close();
  store.updateProfile(p.account,{outfit:{hat:'space'}});e=await p.open();await e.trip('10');e.close();
  p.enter('10');const before=p.read().profile;e=await p.open();
  assert.equal(e.get('confirm-scare'),null);await e.press('prepare');
  const cancel=e.get('confirm-scare');await e.press('cancel');cancel.click();await settle();
  assert.equal(e.calls.length,1);assert.equal(p.read().story.done,false);
  await e.press('prepare','confirm-scare');
  assert.equal(e.calls.length,2);assert.equal(e.calls[1].body.count,50);
  assert.match(e.text(),/怪兽跑掉了/);assert.match(e.text(),/已使用 50 个/);
  assert.deepEqual(e.actor.inventory,before.inventory);assert.equal(e.actor.coins,before.coins);
  await e.press('record');assert.equal(e.get('list').querySelectorAll('.records li').length,15);
  await e.press('back');await e.trip('missions');e.close();
  e=await p.open();assert.equal(e.get('prepare'),null);assert.equal(e.calls.length,1);
});

test('梦乡手记 · 必须重按当下的地图鞭炮，取消、读手记、改看其他采集地都不拾取',async t=>{
  const {player}=await game(t),p=player();p.begin();
  let e=await p.open('#pickup');await e.press('leave');
  assert.equal(e.calls.length,1);assert.equal(p.read().story.count,0);
  for(const id of ['2','5','7','6','4']){
    p.enter(id);e=await p.open();assert.equal(e.get('confirm-pickup'),null);
    await e.press('to-'+id);assert.equal(e.messages.at(-1)[0].type,'box-world-close-game');
    e=await p.open('#pickup');await e.press('confirm-pickup');e.close();
  }
  assert.equal(p.read().story.count,25);
  e=await p.open('#pickup',run=>{p.step();p.step();return run();});
  assert.equal(e.actor.dreamMonster.count,35);assert.equal(e.get('confirm-pickup'),null);
  assert.match(e.text('hint'),/重新点/);await e.trip('7');e.close();
  p.enter('book');e=await p.open('#pickup');assert.equal(e.calls.length,0);
  assert.equal(e.get('confirm-pickup'),null);
});

test('梦乡手记 · 拾取后丢回单，换站重登只查原单，保留后续进度，不串另一个账号',async t=>{
  const {player,storage,tick}=await game(t),p=player(),q=player('星光');p.begin();
  let e=await p.open('#pickup',(run,b)=>{const result=run();if(b)throw Error('断线');return result;});
  await e.press('confirm-pickup');const body=e.calls[1].body;
  assert.ok(e.get('check'));assert.equal(e.adopted.length,0);e.close();assert.equal(storage.size,1);
  const other=await q.open();assert.equal(other.get('check'),null);other.close();
  p.step();p.login();p.enter('7',14);tick();
  e=await p.open();assert.ok(e.get('check'));assert.equal(e.calls.length,1);
  await e.press('check');
  assert.deepEqual(e.calls[1].body,{...body,check:true});
  assert.match(e.text('hint'),/原收据已核对.*累计 5 个.*第 1 站/);
  assert.match(e.text('counts'),/10 \/ 50/);assert.equal(e.actor.server,14);
  assert.equal(storage.size,0);assert.equal(p.read().story.history.length,5);
});

test('梦乡手记 · 原单查空不自动补交，拒绝重登前的旧票和不同站台的按钮',async t=>{
  const {player}=await game(t),p=player();p.begin();
  const e=await p.open('#pickup',(run,b)=>{if(b&&!b.check)throw Error('未到达');return run();});
  await e.press('confirm-pickup','check');assert.match(e.text(),/暂未查到/);
  e.hook(null);await e.press('reload');
  assert.equal(p.read().story.count,0);assert.equal(e.calls.filter(c=>c.body&&!c.body.check).length,1);
  p.login();await e.press('confirm-pickup');assert.equal(p.read().story.count,0);
  assert.ok(e.get('reload'));assert.equal(e.get('check'),null);await e.press('reload');
  const n=e.calls.length;e.parent.BoxOnline.sceneEpoch++;
  await e.press('confirm-pickup');assert.equal(e.calls.length,n);
  assert.ok(e.get('reload'));assert.equal(p.read().story.count,0);
});

test('梦乡手记 · 断线换人和关窗后不接迟单，不能在私人场景领取',async t=>{
  const {player}=await game(t),p=player();
  p.enter('home',1,p.account);let e=await p.open();assert.equal(e.get('confirm-enroll'),null);e.close();
  p.enter('1');e=await p.open();
  const stale=e.get('confirm-enroll');e.actor.account='7654321';stale.click();await settle();
  assert.equal(e.calls.length,1);assert.equal(e.messages.at(-1)[0].type,'box-world-close-game');
  let resume;
  e=await p.open('',(run,b)=>{const r=run();return b?new Promise(resolve=>resume=()=>resolve(r)):r;});
  await e.press('confirm-enroll');assert.equal(e.calls[1].opts.signal.aborted,false);
  await e.press('leave');assert.equal(e.messages.at(-1)[0].type,'box-world-close-game');
  assert.equal(e.calls[1].opts.signal.aborted,true);resume();await settle();
  assert.equal(e.adopted.length,0);assert.equal(e.text(),'');
  e=await p.open();await e.press('check');assert.ok(e.get('to-book'));
});

test('梦乡手记 · 摘掉头盔不能沿用确认页，旧编号与新名互认，终单丢失不再燃放',async t=>{
  const {player,store}=await game(t),p=player();p.prepare();
  let e=await p.open();await e.press('prepare');
  e.actor.outfit.hat='default';await e.press('confirm-scare');
  assert.equal(e.calls.length,1);assert.equal(p.read().story.done,false);e.close();
  e=await p.open('',run=>{
    const r=run();r.profile.inventory.caps.find(v=>v[0]==='space')[0]='10007';return r;
  });
  assert.ok(e.get('prepare'));e.close();
  e=await p.open('',(run,b)=>{const r=run();if(b)throw Error('断线');return r;});
  await e.press('prepare','confirm-scare');assert.ok(e.get('check'));e.close();
  p.enter('1',2);store.updateProfile(p.account,{outfit:{hat:'default'}});
  e=await p.open();await e.press('check');
  assert.equal(e.get('prepare'),null);assert.match(e.text(),/已使用 50 个/);
  assert.match(e.text('hint'),/原收据已核对.*放鞭炮/);
  assert.equal(e.get('list').querySelector('.celebrate'),null);
  assert.equal(p.read().story.history.length,15);
});

test('梦乡手记 · 错误数量、位置、人物、头盔、先后记录及串单均须重读核对',async t=>{
  const {player}=await game(t),p=player();p.begin();p.step();
  for(const bad of [r=>r.story.spot=0,r=>r.story.count=10,r=>r.story.history[3].scene='book',
    r=>r.profile.dreamMonster.count=0,r=>r.story.account='1234567',r=>r.story.done=true,r=>r.story.helmet=true,
    r=>r.story.history[0].scene='home',r=>r.story.history[3].spot=1,r=>r.story.history[3].count=0]){
    const e=await p.open('#pickup',run=>{const r=run();bad(r);return r;});
    assert.ok(e.get('reload'));assert.equal(e.get('confirm-pickup'),null);assert.equal(e.adopted.length,0);e.close();
  }
  const e=await p.open('#pickup',(run,b)=>{
    const r=run();
    if(b?.check)r.replayed=false;
    else if(b)r.receipt.ticket='f'.repeat(32);
    return r;
  });
  await e.press('confirm-pickup','check');
  assert.equal(e.adopted.length,0);assert.equal(e.calls.filter(c=>c.body&&!c.body.check).length,1);
  e.hook(null);await e.press('check');assert.equal(e.actor.dreamMonster.count,10);
  assert.equal(e.get('confirm-pickup'),null);
});

test('梦乡手记 · 所有场景与示意图均来自交接包，独立页只读写本章',()=>{
  const html=fs.readFileSync(dir+'index.html','utf8'),css=fs.readFileSync(dir+'dream-monster.css','utf8');
  for(const id of ['title','counts','list','nav','hint','rules'])assert.ok(html.includes('id="'+id+'"'));
  for(const file of ['legacy/world-atlas/assets/characters/jiujiu.png','legacy/map/npc/qiDada.png',
    'legacy/canvas/mall/assets/wear/space.png','legacy/canvas/yinwei/assets/kunta-equipment-v1/festival-cracker.svg',
    ...['book','volcano','10','2','5','7','6','4'].map(id=>'map/'+id+'.jpg')])assert.ok(fs.existsSync('public/'+file));
  assert.match(css,/touch-action:manipulation/);assert.match(css,/prefers-reduced-motion/);
  assert.doesNotMatch(src+html+css,/https?:|innerHTML|BoxSave|\/api\/(?!dream-monster)/);
});
