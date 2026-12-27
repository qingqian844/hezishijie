import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';
import {createStore} from '../server/store.mjs';
import {yardDay} from '../server/home-growth.mjs';
import counter from './helpers/scene-counter.cjs';

const day=86400000,delay=120000,season=2026;
const first=Date.parse('2026-12-20T00:00:00+08:00'),end=Date.parse('2027-01-10T00:00:00+08:00');
function setup(t,options={},time=first){
  const g=sceneActivity(t,options),{store,db,tick,now}=g;
  tick(time-now());
  const a=g.player('小铃铛','1'),b=g.player('雪地脚丫','1');
  const read=(p=a)=>store.getStationTree(p.account,p.context);
  const take=(body,p=a)=>store.stationTreeAction(p.account,body,p.context);
  const claim={action:'claim',item:'10357',server:1,season,requestId:randomUUID(),confirmed:true};
  take(claim);store.updateProfile(a.account,{outfit:{hat:'10357'}});
  const wave=()=>{
    const actor=p=>({account:p.account,sessionId:p.context.sessionId});
    for(let i=0;i<3;i++)store.liveGift(actor(a),actor(b),yardDay(now()),true,randomUUID());
  };
  function trial(){
    const act=action=>{
      const {ticket,windowStart}=store.getStationTrial(a.account,a.context).station;
      return store.stationTrialAction(a.account,{action,confirmed:true,requestId:randomUUID(),ticket,windowStart},a.context);
    };
    act('start');act('claim');return read().tree.loom.expiresAt;
  }
  function gather(id,n){
    a.visit(id==='71000015'||id==='71000011'?'6':'1');
    const {station:s}=store.getStationInteractions(a.account);
    const spot=[...s.targets.flatMap(row=>[row,...row.choices||[]]),...s.finds||[]].find(m=>m.material.id===id);
    assert.ok(spot,id);store.savePosition(a.account,spot.position);
    for(let i=0;i<n;i++){
      store.stationInteractionAction(a.account,{targetId:spot.id,action:spot.action,version:s.rules.version,requestId:randomUUID()});
      tick(60001);
    }
    a.visit('1');
  }
  const view=sock=>read().tree.loom.socks.find(v=>v.sock===sock);
  const collect=sock=>{for(const m of view(sock).inputs)gather(m.id,m.need);};
  function order(sock='rainbow',action='knit'){
    const v=view(sock),job=action==='unwrap'&&v.job;
    return {action,sock,season:job?job.season:season,server:1,slot:job?job.slot:v.used+1,
      ...(job?{job:job.id}:{}),requestId:randomUUID(),confirmed:true};
  }
  const total=()=>db.prepare('SELECT count(*) n FROM christmas_stockings').get().n;
  return {...g,a,b,read,take,claim,wave,trial,gather,collect,view,order,total};
}

test('编织圣诞袜 · 盒报三种配方和真实材料来源，不能指定件数、礼包或绕过密使条件',t=>{
  const {a,read,wave,take,order,total,view,gather}=setup(t);
  const s=read().tree;
  assert.equal(s.loom.delay,delay);assert.equal(s.loom.expiresAt,null);
  assert.deepEqual(s.loom.socks.map(v=>[v.name,v.thread,...v.inputs.map(m=>[m.id,m.need])]),[
    ['彩虹袜','60034',['71000008',5],['71000015',2]],
    ['毛绒袜','60033',['71000017',5],['71000013',2]],
    ['金丝袜','60035',['71000014',5],['71000011',2]]
  ]);
  // The wetland tree and flower are two different sources in the same scene.
  for(const [sock,materialId,actionLabel] of [['rainbow','71000015','采摘'],['gold','71000011','修剪']]){
    const sources=view(sock).inputs[1].sources;
    assert.deepEqual(sources,[['6','仙人掌'],['7','野花'],['7','魔法树屋']].map(([scene,label])=>({
      scene,label,actionLabel,materialId
    })));
  }
  for(const patch of [{slot:'1'},{sock:'other'},{slot:22},{thread:'60033'},{reward:{coins:50}},
    {hat:'10357'},{server:'1'},{action:'unwrap'},{job:'x'},{inputs:[]},{confirmed:false},{quantity:3},{requestId:''}]){
    assert.throws(()=>take({...order(),...patch}),{status:400});
  }
  assert.throws(()=>take(order()),{code:'STOCKING_SHORT'});
  wave();assert.throws(()=>take(order('gold')),{code:'STOCKING_ENVOY'});
  gather('71000008',5);gather('71000015',1);const before=a.profile();
  assert.throws(()=>take(order()),{code:'STOCKING_SHORT'});
  assert.equal(total(),0);assert.deepEqual(a.profile(),before);
  assert.equal(read().tree.supplies.counts['60034'],3);
});

test('编织圣诞袜 · 翻找、采摘后按实扣料，两分钟整手动拆礼物，重试和重启不重复发',t=>{
  const {a,b,read,collect,gather,wave,take,order,view,claim,tick,now,actors,filename}=setup(t);
  wave();collect('rainbow');gather('71000008',1);
  const before=a.profile(),req=order(),other=b.profile();
  const {receipt:r,tree,profile}=take(req);
  assert.equal(r.readyAt,now()+delay);assert.equal(r.at,now());assert.equal(profile.coins,before.coins);
  assert.equal(profile.inventory.items.length,before.inventory.items.length-7);
  assert.deepEqual(view('rainbow').inputs.map(m=>m.have),[1,0]);
  assert.deepEqual(tree.supplies.counts,{'60033':3,'60034':0,'60035':3});
  assert.equal(view('rainbow').job.id,r.id);assert.equal(view('fluffy').job,null);
  assert.deepEqual(take(req).receipt,r);assert.throws(()=>take({...req,requestId:randomUUID()}),{code:'STOCKING_STALE'});
  assert.throws(()=>take({...req,requestId:claim.requestId}),{code:'STATION_TREE_ORDER'});
  assert.throws(()=>take({...claim,requestId:req.requestId}),{code:'STATION_TREE_ORDER'});
  assert.throws(()=>take({...req,sock:'fluffy'}),{code:'STATION_TREE_ORDER'});
  const open=order('rainbow','unwrap');assert.throws(()=>take({...open,job:randomUUID()}),{code:'STOCKING_JOB'});
  tick(delay-1);assert.throws(()=>take(open),{code:'STOCKING_WAIT'});tick(1);
  assert.deepEqual(a.profile(),profile);assert.equal(view('rainbow').last,null);
  const out=take(open);assert.deepEqual(out.receipt.reward,{leaf:10,happiness:2});
  assert.equal(out.profile.yardExperience,(before.yardExperience||0)+10);
  assert.equal(out.profile.citizen.happiness,(before.citizen?.happiness||0)+2);
  assert.equal(out.tree.loom.socks[0].job,null);assert.deepEqual(out.tree.loom.socks[0].last,out.receipt);
  assert.throws(()=>take({...open,requestId:randomUUID()}),{code:'STOCKING_JOB'});
  assert.throws(()=>take({...req,requestId:randomUUID()}),{code:'STOCKING_STALE'});
  const boot=createStore({filename,now,getLiveActor:id=>actors.get(id)});
  try{
    for(const [body,expected] of [[req,r],[open,out.receipt]]){
      const copy=boot.stationTreeAction(a.account,body,a.context);
      assert.equal(copy.replayed,true);assert.deepEqual(copy.receipt,expected);assert.deepEqual(copy.profile,out.profile);
    }
  }finally{boot.close();}
  assert.deepEqual(b.profile(),other);assert.equal(read(b).tree.supplies.earned,3);
});

test('编织圣诞袜 · 毛绒袜与金丝袜同时计时，跨密使到期后照常收礼，来年数量重新起算',t=>{
  const {a,collect,wave,take,order,trial,tick,view,read,now,db}=setup(t);
  wave();const expiry=trial();assert.ok(expiry>now());collect('fluffy');collect('gold');
  tick(expiry-now()-30000);
  const p=a.profile();p.yardExperience=290;db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(p),a.account);
  const req=order('gold');take(req);tick(10000);take(order('fluffy'));
  assert.deepEqual(read().tree.supplies.counts,{'60033':0,'60034':3,'60035':0});
  assert.equal(view('gold').job.readyAt,expiry+90000);
  tick(20000);assert.equal(read().tree.loom.expiresAt,null);
  tick(90000);const one=take(order('gold','unwrap'));
  assert.equal(one.profile.citizen.redFlowers,1);assert.equal(one.profile.yardExperience,305);
  assert.throws(()=>take(order('fluffy','unwrap')),{code:'STOCKING_WAIT'});
  tick(10000);const two=take(order('fluffy','unwrap'));
  assert.equal(two.profile.citizen.love,2);assert.equal(two.profile.yardExperience,315);
  assert.equal(db.prepare('SELECT count(*) n FROM home_level_events WHERE account=? AND level=3').get(a.account).n,1);
  assert.throws(()=>take(order('gold')),{code:'STOCKING_ENVOY'});
  tick(first+365*day-now());const next=read().tree;
  assert.equal(next.window.season,2027);assert.equal(next.supplies.earned,0);
  assert.deepEqual(next.loom.socks.map(r=>r.used),[0,0,0]);
  assert.equal(take(req).replayed,true);assert.equal(a.profile().yardExperience,315);
});

test('编织圣诞袜 · 延期最后一分钟挂上，过期时重开仍能领取，禁止再开始',t=>{
  const {a,read,take,order,collect,wave,tick,now,actors,filename}=setup(t,{},end-3600000);
  wave();collect('rainbow');tick(end-now()-1);
  const req=order(),r=take(req),open=order('rainbow','unwrap');
  tick(1);assert.equal(read().tree.supplies,null);
  assert.equal(read().tree.loom.socks[0].job.id,r.receipt.id);
  assert.throws(()=>take(order('fluffy')),{code:'STOCKING_CLOSED'});
  tick(delay-1);const boot=createStore({filename,now,getLiveActor:id=>actors.get(id)});
  try{
    const gift=boot.stationTreeAction(a.account,open,a.context);
    assert.equal(gift.tree.window,null);assert.equal(gift.tree.loom.socks[0].job,null);
    assert.equal(gift.tree.loom.socks[0].last.job,r.receipt.id);
    assert.equal(gift.profile.citizen.happiness,2);
  }finally{boot.close();}
  assert.equal(take(open).replayed,true);assert.equal(take(req).replayed,true);
});

test('编织圣诞袜 · 接口校验、同时操作和暂停只产生一张编织单与一张拆礼单',async t=>{
  let drain=false;
  const x=setup(t,{isDeploymentDraining:()=>drain}),{a,b,order,wave,collect,total,tick,take,store}=x;
  wave();collect('fluffy');const api=await activityApi(t,x),req=order('fluffy');
  const post=(body,player=a)=>api(player,'station-tree/action',body);
  assert.equal((await post(req,null)).status,401);
  assert.equal((await post(req,b)).code,'STOCKING_SHORT');
  drain=true;assert.equal((await post(req)).status,503);drain=false;
  assert.throws(()=>store.stationTreeAction(a.account,req,store.createSession(a.account)),{code:'STATION_TREE_ROOM'});
  a.visit('7');assert.equal((await post(req)).code,'STATION_TREE_ROOM');a.visit('1',20);
  assert.equal((await post(req)).code,'STATION_TREE_STATION');a.visit('1');
  const pair=await Promise.all([post(req),post({...req})]);
  assert.deepEqual(pair.map(v=>v.replayed).sort(),[false,true]);assert.deepEqual(pair[0].receipt,pair[1].receipt);
  tick(delay);const open=order('fluffy','unwrap');drain=true;
  assert.equal((await post(req)).replayed,true);assert.equal((await post(open)).status,503);drain=false;
  assert.equal((await post(open,b)).code,'STOCKING_JOB');
  const gifts=await Promise.all([post(open),post({...open,requestId:randomUUID()})]);
  assert.deepEqual(gifts.map(v=>v.status).sort(),[200,409]);assert.equal(a.profile().citizen.love,2);
  assert.equal(total(),1);assert.equal(take(req).replayed,true);
});

test('编织圣诞袜 · 扣料和送礼写入异常全部回滚，下一次收料后可再织，旧单永远不能打开新袜子',t=>{
  const {a,db,wave,collect,take,order,tick,total,view,read}=setup(t);
  const stop=()=>db.exec("CREATE TRIGGER noSave BEFORE UPDATE OF profile ON users BEGIN SELECT RAISE(ABORT,'no save'); END");
  const resume=()=>db.exec('DROP TRIGGER noSave');
  wave();collect('rainbow');const req=order(),before=a.profile();
  stop();assert.throws(()=>take(req),/no save/);resume();
  assert.equal(total(),0);assert.deepEqual(a.profile(),before);
  assert.equal(read().tree.supplies.counts['60034'],3);
  const knit=take(req);tick(delay);const open=order('rainbow','unwrap');
  stop();assert.throws(()=>take(open),/no save/);resume();
  assert.deepEqual(a.profile(),knit.profile);assert.equal(view('rainbow').last,null);
  const done=take(open);tick(day);wave();collect('rainbow');const next=order();
  assert.equal(next.slot,2);const second=take(next);tick(delay);
  assert.equal(total(),2);assert.equal(take(open).receipt.id,done.receipt.id);
  assert.equal(view('rainbow').job.id,second.receipt.id);
  assert.throws(()=>take({...open,requestId:randomUUID()}),{code:'STOCKING_JOB'});
  assert.equal(take(order('rainbow','unwrap')).profile.citizen.happiness,4);
  assert.equal(db.prepare('PRAGMA integrity_check').get().integrity_check,'ok');
});

test('圣诞树界面 · 取消无损，连点只织一次，服务器确认满两分钟才亮，领礼物需另行确认',async t=>{
  const {a,read,take,collect,tick,wave,total}=setup(t);wave();collect('rainbow');
  let clock=0,index=0;const timers=new Map();
  const ui=counter('station-tree','1','',{performance:{now:()=>clock},
    clearTimeout:id=>timers.delete(id),setTimeout:fn=>{timers.set(++index,fn);return index;}},a.profile());
  const btn=ui.btn,press=s=>btn(s).click(),gift='领取彩虹袜礼物';
  const finish=async()=>ui.reply(take(ui.requests.at(-1).body));
  await ui.reply(read());press('查看圣诞袜');press('彩虹袜');press('开始编织');press('再想想');
  assert.equal(total(),0);assert.equal(ui.requests.length,1);
  press('开始编织');const yes=btn('确定');yes.click();yes.click();
  assert.equal(ui.requests.length,2);await finish();assert.equal(total(),1);
  const countdown=()=>ui.elements.find(e=>e.isConnected&&e.className==='countdown').textContent;
  assert.equal(countdown(),'02 : 00');assert.equal(btn(gift),undefined);
  const fire=()=>{const fn=timers.get(index);timers.delete(index);fn();};
  clock=delay;fire();assert.equal(ui.requests.at(-1).method,'GET');await ui.reply(read());
  assert.equal(btn(gift),undefined);assert.equal(countdown(),'02 : 00');
  press('回到圣诞树');assert.equal(btn('袜子亮了'),undefined);
  assert.equal(timers.size,1);assert.ok(btn('查看圣诞袜'));
  tick(delay);clock+=delay;fire();await ui.reply(read());
  assert.ok(btn('袜子亮了'));assert.equal(btn(gift),undefined);
  press('袜子亮了');
  assert.equal(btn(gift).disabled,false);assert.equal(ui.adopted.length,1);
  press(gift);press('再想想');assert.equal(ui.requests.length,4);
  press(gift);press('确定');await finish();
  assert.equal(ui.adopted.length,2);assert.equal(btn(gift),undefined);
  assert.match(ui.byId('hint').textContent,/小家经验 \+10、快乐 \+2/);
  assert.ok(btn('开始编织').disabled);
});

test('圣诞树界面 · 拒绝错配方、背包数量不符和错误时间，资料未核对不更新父窗口',async t=>{
  const {a,read,wave,collect,take}=setup(t);wave();collect('fluffy');
  const open=()=>counter('station-tree','1','',{},a.profile());
  for(const change of [
    v=>v.delay=3000,v=>v.socks.pop(),v=>v.socks[1].thread='60035',v=>v.socks[1].inputs[0].have++,
    v=>v.socks[1].inputs[1].id='71000008',v=>v.socks[2].envoy=false,v=>v.socks[0].reward.coins=99,
    v=>v.socks[1].used=1,v=>v.socks[1].job={}
  ]){
    const ui=open(),data=read();change(data.tree.loom);await ui.reply(data);
    assert.equal(ui.btn('查看圣诞袜'),undefined);assert.equal(ui.adopted.length,0);
  }
  const ui=open();await ui.reply(read());ui.btn('查看圣诞袜').click();ui.btn('毛绒袜').click();
  ui.btn('开始编织').click();ui.btn('确定').click();
  const req=ui.requests.at(-1).body,r=take(req);
  await ui.reply({...r,receipt:{...r.receipt,readyAt:r.receipt.at+1}});
  assert.equal(ui.adopted.length,0);ui.btn('核对收据').click();assert.deepEqual(ui.requests.at(-1).body,req);
  await ui.reply(take(req));assert.equal(ui.adopted.length,1);
  assert.match(ui.byId('hint').textContent,/原收据/);
});
