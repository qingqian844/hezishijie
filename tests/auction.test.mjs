import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createStore} from '../server/store.mjs';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';
import counter from './helpers/scene-counter.cjs';

function setup(t,options){
  const x=sceneActivity(t,options),{store,player}=x;
  const a=player('小七','pyramid'),b=player('彩云','pyramid');
  const read=(p=a)=>store.getAuction(p.account,p.context);
  const bid=(body,p=a)=>store.bidAuction(p.account,body,p.context);
  return {...x,a,b,read,bid};
}
let n=0;
function slip(sheet,idx=0,step=1){
  return {item:sheet.lots[idx].item,slot:sheet.slot,step,ticket:sheet.ticket,requestId:'test-auction-'+ ++n};
}
const ids=sheet=>sheet.lots.map(v=>v.item);
const flush=()=>new Promise(resolve=>setImmediate(resolve));

test('拍卖行 · 只接受同服金字塔在线会话，不接受替人、改价、自由拍品、跨场次和多余参数',async t=>{
  const x=setup(t),{a,b,actors,read,store}=x,api=await activityApi(t,x);
  const r=await api(a,'auction'),post=(data,p=a)=>api(p,'auction/bid',data);
  assert.equal(r.status,200);assert.equal(r.free,30);assert.equal(r.budget,30);
  assert.deepEqual(ids(r),['10037','10029','10030']);
  assert.deepEqual(r.album,[]);assert.equal(r.ends,r.time+120000);
  assert.equal((await api(null,'auction')).status,401);
  assert.equal((await api(a,'auction?server=1')).status,400);
  assert.equal((await api(a,'auction/bid')).status,405);
  assert.equal((await api(a,'auction',{})).status,405);
  const body=slip(r,0,5);
  for(const bad of [{item:'10031'},{item:'000'},{item:10037},{item:'__proto__'},{slot:-1},{slot:'42'},{step:'3'},
    {step:0},{step:2},{step:29},{price:10},{server:2},{free:100},{leader:b.account},{account:b.account},
    {ticket:'junk'},{requestId:'short'},{requestId:'x'.repeat(81)}]){
    const y=await post({...body,...bad});assert.equal(y.status,400,JSON.stringify(bad));
  }
  assert.equal((await post(body,b)).status,409);
  assert.throws(()=>store.getAuction(a.account,{}),{code:'AUCTION_ROOM'});
  const live=actors.get(a.account);
  for(const patch of [{server:2},{scene:'book'},{owner:'other'},{teamId:3},{sessionId:'other'}]){
    actors.set(a.account,{...live,...patch});
    assert.throws(()=>read(),{code:'AUCTION_ROOM'});
    assert.equal((await post(body)).status,409);
  }
  actors.set(a.account,live);a.visit('book');
  actors.set(a.account,live);assert.equal((await api(a,'auction')).status,409);
  a.visit('pyramid');assert.equal((await post(body)).status,200);
  actors.delete(a.account);assert.equal((await post(body)).status,409);
});

test('拍卖行 · 双连接竞拍时只按核对过的价格举牌，易主退回筹码，输赢不碰钱包、商城或背包',t=>{
  const x=setup(t),{a,b,read,bid,db,actors,now,tick,filename}=x;
  const pa=a.profile(),pb=b.profile();
  const second=createStore({filename,now,getLiveActor:(id,ctx)=>actors.get(id)?.sessionId===ctx?.sessionId?actors.get(id):null});
  try{
    const rival=()=>second.getAuction(b.account,b.context),raise=body=>second.bidAuction(b.account,body,b.context);
    const first=slip(read(),0,5),stale=slip(rival(),0,5),win=bid(first);
    assert.equal(win.free,25);assert.equal(win.replayed,false);
    assert.equal(win.receipt.price,5);assert.equal(win.lots[0].mine,true);
    assert.throws(()=>raise(stale),{code:'AUCTION_STALE'});
    assert.throws(()=>bid(slip(read())),{code:'AUCTION_LEADING'});
    assert.equal(rival().lots[0].name,pa.name);
    const flip=raise(slip(rival(),0,3));assert.equal(flip.free,22);
    const replay=bid(first);
    assert.equal(replay.replayed,true);assert.equal(replay.receipt.price,5);
    assert.equal(replay.lots[0].name,pb.name);assert.equal(replay.free,30);
    assert.throws(()=>bid({...first,step:3}),{code:'AUCTION_CONFLICT'});
    bid(slip(read(),0,5));bid(slip(read(),1,5));bid(slip(read(),2,5));
    assert.equal(read().free,7);assert.equal(read(b).free,30);
    raise(slip(rival(),1,5));assert.equal(read().free,12);
    assert.throws(()=>bid(slip(read(),1,3)),{code:'AUCTION_BUDGET'});
    bid(slip(read(),1,1));assert.equal(read().free,1);
    const final=slip(rival(),0,5);
    tick(119999);assert.deepEqual(read().album,[]);
    tick();assert.throws(()=>raise(final),{code:'AUCTION_ENDED'});
    const after=bid(first);assert.equal(after.replayed,true);assert.equal(after.free,30);
    assert.deepEqual(ids(after),['10031','10032','10034']);
    assert.deepEqual(after.previous.map(x=>x.price),[13,11,5]);
    assert.ok(after.previous.every(x=>x.mine));assert.equal(after.album.length,3);
    assert.deepEqual(rival().album,[]);
    assert.deepEqual(a.profile(),pa);assert.deepEqual(b.profile(),pb);
    tick(240000);assert.deepEqual(ids(read()),ids(win));
    bid(slip(read(),0,1));
    assert.equal(db.prepare('SELECT count(*) n FROM auction_slips WHERE account=?').get(a.account).n,1);
    assert.throws(()=>bid(first),{code:'AUCTION_ENDED'});
    tick(120000);assert.equal(read().album.find(x=>x.item==='10037').wins,2);
  }finally{second.close();}
});

test('拍卖行 · 黑名单双向不见昵称，隔服不见价格；退出和重开存档仍可查上场图卡',t=>{
  const {a,b,store,actors,read,bid,tick,filename,now}=setup(t);
  const one=slip(read(),0,3);bid(one);
  assert.ok(!JSON.stringify(read(b)).includes(a.account));
  store.blockFriend(b.account,a.account);assert.equal(read(b).lots[0].name,null);
  bid(slip(read(b),1,1),b);assert.equal(read().lots[1].name,null);
  store.unblockFriend(b.account,a.account);assert.equal(read(b).lots[0].name,a.profile().name);
  b.visit('pyramid',2);assert.ok(read(b).lots.every(x=>x.price===0));
  assert.throws(()=>bid(slip(read()),b),{code:'AUCTION_STALE'});
  a.visit('book');tick(120000);assert.deepEqual(read(b).album,[]);
  a.visit('pyramid',2);assert.deepEqual(read().album,[]);
  assert.throws(()=>bid(one),{code:'AUCTION_CONFLICT'});
  a.visit('pyramid');
  const reopened=createStore({filename,now,getLiveActor:id=>actors.get(id)});
  try{
    const p=reopened.getAuction(a.account,a.context);assert.equal(p.previous[0].mine,true);
    assert.deepEqual(p.album,[{item:'10037',wins:1,recent:one.slot}]);
  }finally{reopened.close();}
});

test('拍卖行 · 停服维护保留查表与原回执，不再接受新牌',t=>{
  let drain=false;
  const {read,bid}=setup(t,{isDeploymentDraining:()=>drain});
  const body=slip(read());bid(body);drain=true;
  assert.ok(bid(body).replayed);
  assert.throws(()=>bid(slip(read(),1)),{code:'AUCTION_PAUSE'});
});

function screen(t){
  const x=setup(t);
  let pulse,ms=0,closed=0;
  const ui=counter('auction','pyramid','',{
    performance:{now:()=>ms},setInterval(fn){pulse=fn;return 0;},clearInterval(){closed++;}
  },x.a.profile());
  return {...x,...ui,closed:()=>closed,advance(delta){x.tick(delta);ms+=delta;pulse();}};
}
test('拍卖行 · 只读刷新不闪烁，二次确认与丢回执重试用同一张牌，不替换角色资料',async t=>{
  const {reply,btn,byId,read,bid,requests,advance,pending,adopted,root,closed,messages}=screen(t);
  assert.equal(requests[0].url,'/api/auction');await reply(read());
  const plus=btn('举牌 小龙人 加 3 枚');
  assert.ok(plus);advance(3000);await reply(read());
  assert.equal(plus,btn('举牌 小龙人 加 3 枚'));
  plus.click();assert.equal(requests.length,2);btn('再想想').click();
  assert.equal(requests.length,2);
  btn('举牌 小龙人 加 3 枚').click();btn('确定举牌').click();
  const r=requests.at(-1);assert.equal(r.url,'/api/auction/bid');assert.equal(r.method,'POST');
  assert.equal(r.body.step,3);assert.equal(r.body.item,'10037');
  bid(r.body);pending.shift().reject(new Error('中断'));await flush();
  advance(2800);assert.equal(pending.length,0);
  btn('重试同一笔').click();assert.deepEqual(requests.at(-1).body,r.body);
  await reply(bid(r.body));
  assert.match(byId('counts').textContent,/27 \/ 30/);assert.equal(btn('举牌 小龙人 加 3 枚'),undefined);
  advance(120000);await reply(read());btn('我的图册 1 / 9').click();assert.equal(byId('list').children.length,9);
  assert.equal(byId('list').children[0].className,'print found');
  btn('上场结果').click();assert.equal(byId('list').children[0].className,'lot mine');
  btn('拍卖须知').click();assert.equal(byId('list').children.length,1);
  btn('去玩赛特的魔球').click();assert.equal(messages[0].destination,'zuma');assert.equal(messages[0].rule,'auction');
  assert.ok(requests.every(r=>r.adoptProfile===false));assert.deepEqual(adopted,[]);
  root.BoxSceneCounter.close();root.BoxSceneCounter.close();assert.equal(closed(),1);
});

test('拍卖行 · 确认时过期不发送，价变只读新场，不续价不自动举牌；社交与换服清掉旧人名',async t=>{
  const {btn,read,bid,b,advance,reply,byId,pending,requests,events,owner,closed}=screen(t);
  await reply(read());
  btn('举牌 小龙人 加 1 枚').click();
  advance(120000);assert.equal(requests.at(-1).url,'/api/auction');await reply(read());
  btn('举牌 牛仔帽 加 5 枚').click();bid(slip(read(b),1,3),b);
  btn('确定举牌').click();
  pending.shift().reject(Object.assign(Error('已易主'),{status:409,code:'AUCTION_STALE'}));await flush();
  await reply(read());assert.match(byId('hint').textContent,/未生效/);
  assert.equal(requests.filter(r=>r.body).length,1);
  advance(2600);
  const old=pending.shift(),ctrl=requests.at(-1).signal;
  events['box:social']({detail:{type:'social-changed'}});assert.ok(ctrl.aborted);
  assert.equal(byId('list').children.length,0);old.resolve(read());await flush();assert.equal(byId('list').children.length,0);
  await reply(read());advance(2600);
  owner.server=3;events['box:profile']();assert.equal(closed(),1);assert.ok(requests.at(-1).signal.aborted);
  await reply(read());assert.equal(byId('list').children.length,0);assert.equal(events['box:profile'],undefined);
});

test('拍卖行 · 九款图卡使用既有造型和商城裁切；单据错项时无举牌按钮，网络恢复可以手动刷新',async t=>{
  const {read,reply,btn,requests,byId,advance}=screen(t);
  const p=read();p.free=99;
  await reply(p);assert.match(byId('hint').textContent,/核对/);assert.equal(btn('本场竞拍'),undefined);
  advance(3000);assert.equal(requests.length,1);
  btn('刷新').click();await reply(read());btn('我的图册 0 / 9').click();
  const defs=JSON.parse(readFileSync('public/legacy/canvas/mall/mall.js','utf8').match(/var EPISODE2_PREVIEWS=(.*);/)[1]);
  const keys=['10037','10029','10030','10031','10032','10034','10023','10038','10147'];
  for(const [i,id] of keys.entries()){
    const art=byId('list').children[i].children[0],img=art.children[0];
    const cfg=defs[id];
    if(!cfg)assert.equal(img.src,'../../assets/wear/video/'+id+'.svg');
    else{
      assert.equal(img.src,'../mall/'+cfg.src);
      const z=Math.min(68/cfg.width,58/cfg.height);
      assert.equal(img.style.top,-cfg.y*z+'px');assert.equal(img.style.left,-cfg.x*z+'px');
    }
    assert.ok(readFileSync('public/legacy/canvas/auction/'+img.src).length);
  }
});
