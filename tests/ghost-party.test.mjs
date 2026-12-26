import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import counter from './helpers/scene-counter.cjs';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';

const day=86400000,s='22000002',p='22000003',g='22000023',cake='61020004';
function setup(t,opts={}){
  const x=sceneActivity(t,opts),a=x.player('幽灵派对','4');
  const seed=(count=27)=>x.db.prepare('INSERT OR REPLACE INTO farms VALUES(?,?,?)').run(a.account,JSON.stringify({
    produce:{[s]:count,[p]:6,[g]:3},plots:[{id:2}],seeds:{[s]:42},old:{key:3}
  }),x.now());
  const farm=()=>JSON.parse(x.db.prepare('SELECT data FROM farms WHERE account=?').get(a.account).data);
  function enroll(){
    a.visit('midao');x.store.yinweiMissionAction(a.account,{action:'guard',missionId:1});
    x.store.kuntaAction(a.account,{action:'enroll',requestId:randomUUID(),expectedRevision:0});
    a.visit('nongshe');
  }
  const view=()=>x.store.getGhostParty(a.account,a.context).party;
  const req=(action='give',id=s)=>({action,id,requestId:randomUUID(),ticket:view().ticket});
  const submit=body=>x.store.ghostPartyAction(a.account,body,a.context);
  const act=(...args)=>submit(req(...args));
  const code=(c,fn)=>assert.throws(fn,e=>e.code===c);
  return {...x,a,view,req,submit,act,seed,farm,enroll,code};
}
test('两处派对共享贡献：仓库实扣、隐卫登记后可选、券和点灯进度独立、跨周补领女巫帽',t=>{
  const {a,seed,farm,view,act,req,submit,db,tick,enroll,code,store}=setup(t);
  assert.equal(view().enrolled,false);assert.equal(view().recipes[0].stock,0);
  seed(8);code('GHOST_PARTY_SHORT',()=>act());assert.equal(farm().produce[s],8);
  seed();const before=farm(),give=req();
  assert.equal(submit(give).party.tickets,1);assert.equal(submit(give).replayed,true);
  assert.deepEqual(farm(),{...before,produce:{[s]:18,[p]:6,[g]:3}});
  a.visit('nongshe',2);code('GHOST_PARTY_TODAY',()=>act('give',p));
  code('KUNTA_NOT_ENROLLED',()=>act('exchange',cake));assert.equal(view().tickets,1);
  enroll();const claim=req('exchange',cake),exchange=submit(claim);
  assert.equal(exchange.party.gear[0].owned,true);assert.equal(exchange.party.tickets,0);
  assert.equal(exchange.kuntaUpdated.revision,2);assert.equal(submit(claim).kuntaUpdated,undefined);
  code('GHOST_PARTY_OWNED',()=>act('exchange',cake));code('GHOST_PARTY_TICKET',()=>act('exchange','61020008'));
  code('GHOST_PARTY_DAYS',()=>act('hat','10267'));tick(day*2);act('give',p);
  assert.equal(farm().produce[p],0);assert.equal(view().days,2);
  tick(day*6);act('give',g);assert.equal(view().days,3);
  const beforeHat=a.profile(),hat=req('hat','10267');
  const reward=submit(hat);assert.equal(reward.receipt.name,'女巫帽');
  assert.equal(submit(hat).replayed,true);assert.equal(view().tickets,2);
  assert.deepEqual(a.profile().inventory.caps.at(-1),['10267','女巫帽',0,'Infinity','festival-v1']);
  assert.deepEqual(a.profile().outfit,beforeHat.outfit);
  code('GHOST_PARTY_OWNED',()=>act('hat','10267'));
  tick(day);act();assert.equal(view().done,true);tick(day);
  code('GHOST_PARTY_DONE',()=>act());
  for(const {id} of view().gear.slice(1))act('exchange',id);
  assert.equal(view().tickets,0);assert.ok(view().gear.every(r=>r.owned));
  assert.equal(db.prepare("SELECT COUNT(*) n FROM kunta_items WHERE acquired_receipt_id LIKE 'ghost-party:%'").get().n,4);
  a.visit('midao');const beforeEquip=store.getKunta(a.account).kunta;
  assert.equal(beforeEquip.revision,5);
  const riceCake=beforeEquip.bag.find(item=>item.name==='吃剩的年糕');
  assert.equal(riceCake.equippedSlot,null);
  const worn=store.kuntaAction(a.account,{action:'equip',expectedRevision:5,requestId:randomUUID(),slot:0,instanceId:riceCake.instanceId}).kunta;
  assert.equal(worn.bag.find(item=>item.name==='吃剩的年糕').equippedSlot,0);
  assert.equal(store.partyProduce,undefined);assert.equal(store.grantPartyRelic,undefined);
});
test('新旧背包去重，够换奖励以后不再消耗农场收成；装备写入和券在同一事务',t=>{
  const {seed,act,a,db,enroll,view,tick,code}=setup(t);seed();enroll();
  db.prepare('INSERT INTO kunta_items VALUES(?,?,?,?)').run(a.account,randomUUID(),'relic:'+cake,'handmade');
  assert.equal(view().gear[0].owned,true);act();code('GHOST_PARTY_OWNED',()=>act('exchange',cake));
  db.exec("CREATE TRIGGER test_stop BEFORE INSERT ON ghost_party_receipts BEGIN SELECT RAISE(ABORT,'stop-commit'); END");
  assert.throws(()=>act('exchange','61020032'),/stop-commit/);assert.equal(view().tickets,1);
  assert.equal(view().gear[2].owned,false);db.exec('DROP TRIGGER test_stop');
  tick(day);act();tick(day);act();assert.equal(view().done,true);
  tick(day);code('GHOST_PARTY_DONE',()=>act('give',g));
  const hat=act('hat','10267');assert.equal(hat.party.hasHat,true);
});
test('活动 HTTP 校验本人、实时房间、收成变化、换日、票据重放与掉线',async t=>{
  const x=setup(t),{a,actors,req,seed,farm,tick}=x,b=x.player('玉米南瓜','4');
  const call=await activityApi(t,x),give=(body,user=a)=>call(user,'ghost-party/action',body);
  assert.equal((await call(null,'ghost-party')).status,401);
  seed();const view=await call(a,'ghost-party');assert.equal(view.status,200);
  const body=req();assert.equal(view.party.ticket,body.ticket);
  assert.equal((await give({...body,amount:0})).status,400);
  assert.equal((await give({...body,id:'99999999'})).status,400);
  assert.equal((await give(body,b)).code,'GHOST_PARTY_STALE');
  seed(26);assert.equal((await give(body)).code,'GHOST_PARTY_STALE');
  const old=req();tick(day);assert.equal((await give(old)).code,'GHOST_PARTY_STALE');
  const fresh=req();assert.equal((await give(fresh)).party.days,1);
  assert.equal((await give(fresh)).replayed,true);
  assert.equal((await give({...fresh,id:p})).code,'GHOST_PARTY_CONFLICT');
  assert.equal(farm().produce[s],17);a.visit('1');
  assert.equal((await give(fresh)).code,'GHOST_PARTY_ROOM');
  a.visit('4');actors.delete(a.account);assert.equal((await call(a,'ghost-party')).code,'GHOST_PARTY_ROOM');
});

test('背包和派对交接：取消、超时重试不重扣、确认换装、离场旧按钮失效',async t=>{
  const {a,seed,submit,store,enroll,tick,act}=setup(t);seed();enroll();
  const ui=counter('ghost-party','nongshe','',{},a.profile());
  const reply=()=>ui.reply(store.getGhostParty(a.account,a.context));
  await reply();const old=ui.btn('交草莓');
  old.click();ui.btn('再想想').click();old.click();assert.equal(ui.requests.length,1);
  ui.btn('交草莓').click();ui.btn('确定').click();
  const give=ui.requests.at(-1).body;submit(give);ui.pending.shift().reject(new Error('断线'));
  await new Promise(done=>setImmediate(done));ui.btn('核对收据').click();
  assert.equal(ui.requests.at(-1).body.requestId,give.requestId);
  await ui.reply(submit(give));assert.match(ui.byId('hint').textContent,/已交 9/);
  ui.btn('兑换吃剩的年糕').click();ui.btn('确定').click();await ui.reply(submit(ui.requests.at(-1).body));
  assert.equal(ui.adopted.length,0);assert.ok(ui.btn('已拥有吃剩的年糕').disabled);
  tick(day);act();tick(day*2);act();ui.btn('刷新').click();await reply();
  ui.btn('领女巫帽').click();ui.btn('确定').click();await ui.reply(submit(ui.requests.at(-1).body));
  assert.equal(ui.adopted.length,1);assert.equal(ui.adopted[0].inventory.caps.at(-1)[0],'10267');
  assert.ok(ui.btn('已领女巫帽').disabled);
  const count=ui.requests.length;ui.owner.scene='4';ui.btn('刷新').click();assert.equal(ui.requests.length,count);
});

import {outline,traced} from '../public/legacy/canvas/pumpkin/outline.mjs';
function workshop(t,opts={}){
  const x=setup(t,opts),{a,store}=x;
  a.visit('square');
  const read=(p=a)=>store.getPumpkin(p.account,p.context).pumpkin;
  const submit=(body,p=a)=>store.pumpkinAction(p.account,body,p.context);
  function form(action,face=1,value,p=a){
    const {revision,account:owner,server}=read(p);
    return {owner,server,revision,face,action,confirmed:true,requestId:randomUUID(),
      ...action==='light'?{lamp:value}:action==='cut'?{part:value,points:outline(face,value)}:{}};
  }
  const doIt=(...args)=>submit(form(...args));
  return {...x,read,submit,form,doIt};
}
test('南瓜刻点 · 每处需按顺序描完，边缘可点，过界、多点、少点和换图形不算',()=>{
  for(const face of [1,2,3])for(const part of [0,1,2]){
    const points=outline(face,part);
    assert.ok(traced(face,part,points));
    const x=points[0][0];
    points[0][0]+=26;assert.ok(traced(face,part,points));
    points[0][0]++;assert.ok(!traced(face,part,points));
    assert.equal(outline(face,part)[0][0],x);
    points[0][0]=x;
    for(const bad of [null,{},[...points,points[0]],points.slice(1),points.slice().reverse(),
      [[x+0.1,points[0][1]],...points.slice(1)],[null,...points.slice(1)]])
      assert.equal(traced(face,part,bad),false);
  }
  for(const bad of [0,4,'1',-2,null])assert.ok(!traced(bad,0,[]));
  assert.equal(traced(1,1,outline(1,0)),false);
});
test('雕刻南瓜 · 三款各留一盏，重刻只换同款，换站接着刻，保留农场、派对、贴纸和钱包',t=>{
  const {a,seed,farm,view,read,doIt,form,submit,db,code}=workshop(t);
  a.visit('4');seed();const harvest=farm(),party=view();
  a.visit('square');const before=a.profile();
  assert.deepEqual(read().shelf,[]);
  const first=form('start');submit(first);assert.equal(submit(first).replayed,true);
  doIt('cut',1,0);
  const right=form('cut',1,1);
  a.visit('square',20);
  code('PUMPKIN_OWNER',()=>submit(right));
  assert.equal(read().done,1);
  doIt('cut',1,1);doIt('cut',1,2);
  const gold=form('light',1,1);submit(gold);
  assert.equal(submit(gold).replayed,true);
  for(const face of [2,3,1]){
    doIt('start',face);
    for(const part of [0,1,2])doIt('cut',face,part);
    doIt('light',face,face===1?3:face);
  }
  const old=submit(gold);
  assert.equal(old.replayed,true);assert.equal(old.receipt.lamp,1);
  assert.deepEqual(old.pumpkin.shelf.map(x=>[x.face,x.lamp]),[[1,3],[2,2],[3,3]]);
  assert.equal(read().revision,20);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM pumpkin_receipts').get().n,20);
  assert.deepEqual(a.profile().inventory,before.inventory);assert.equal(a.profile().coins,before.coins);
  assert.deepEqual(farm(),harvest);
  a.visit('4');const after=view();
  for(const k of ['tickets','days','hasHat','pendingCandy','recipes','gear'])assert.deepEqual(after[k],party[k]);
});
test('雕刻南瓜 · 不能跳步、交叉覆盖、借错收据或借放弃重开，最后一笔写失败回滚',t=>{
  let drain=false;
  const {code,db,read,submit,doIt,form}=workshop(t,{isDeploymentDraining:()=>drain});
  code('PUMPKIN_DRAFT',()=>doIt('light',1,1));
  doIt('start');
  code('PUMPKIN_BUSY',()=>doIt('start',2));
  code('PUMPKIN_ORDER',()=>doIt('cut',1,2));
  code('PUMPKIN_DRAFT',()=>doIt('cut',2,0));
  code('PUMPKIN_EARLY',()=>doIt('light',1,2));
  const cut=form('cut',1,0),drop=form('discard');
  submit(cut);assert.equal(submit(cut).replayed,true);
  const other=structuredClone(cut);other.points[0][0]++;
  code('PUMPKIN_REUSED',()=>submit(other));code('PUMPKIN_STALE',()=>submit(drop));
  code('PUMPKIN_ORDER',()=>doIt('cut',1,0));
  doIt('discard');assert.equal(read().face,null);
  assert.equal(submit(cut).pumpkin.done,0);
  doIt('start',2);for(const part of [0,1,2])doIt('cut',2,part);
  const body=form('light',2,1),before=read();
  db.exec("CREATE TRIGGER no_lamp BEFORE INSERT ON pumpkin_receipts BEGIN SELECT RAISE(ABORT,'lost lamp'); END");
  assert.throws(()=>submit(body),/lost lamp/);assert.deepEqual(read(),before);
  db.exec('DROP TRIGGER no_lamp');drain=true;
  code('PUMPKIN_WAIT',()=>submit(body));assert.deepEqual(read(),before);
  drain=false;submit(body);drain=true;
  assert.equal(submit(body).replayed,true);assert.equal(read().shelf.length,1);
  code('PUMPKIN_REUSED',()=>submit({...body,lamp:2}));
});
test('地瓜广场 · 两站两人各自保留进度，访客、离场和旧站台不能落刀或查看',t=>{
  const {a,player,actors,read,form,store,submit,doIt,code}=workshop(t);
  const b=player('灯花','square');b.visit('square',20);
  doIt('start');
  const next=form('cut',1,0);
  code('PUMPKIN_OWNER',()=>submit(next,b));
  assert.equal(read(b).face,null);submit(form('start',3,null,b),b);
  assert.equal(read(b).face,3);assert.equal(read().face,1);
  code('PUMPKIN_ROOM',()=>store.getPumpkin(a.account,b.context));
  const actor=actors.get(a.account);actor.owner=b.account;
  code('PUMPKIN_ROOM',()=>submit(next));actor.owner='';actor.teamId='other';
  code('PUMPKIN_ROOM',()=>read());delete actor.teamId;
  actor.server=20;code('PUMPKIN_ROOM',()=>submit(next));
  a.visit('4');code('PUMPKIN_ROOM',()=>submit(next));
  a.visit('square',20);code('PUMPKIN_OWNER',()=>submit(next));
  assert.equal(read().done,0);actors.delete(a.account);code('PUMPKIN_ROOM',()=>read());
});
test('雕刻南瓜 HTTP · 只收本次刻点，重传同单只刻一处，并发两单只存一个选择',async t=>{
  const x=workshop(t),{a,read,form}=x;
  const changes=[],call=await activityApi(t,x,{onProfile:p=>changes.push(p.revision)});
  const path='ghost-party/carve',post=path+'/action',start=form('start');
  assert.equal((await call(null,path)).status,401);
  assert.equal((await call(a,path+'?face=1')).status,400);
  assert.equal((await call(a,post+'?coins=10',start)).status,400);
  assert.equal((await call(a,path)).pumpkin.revision,0);
  for(const patch of [{face:4},{face:'1'},{action:'gift'},{revision:-1},{confirmed:false},{lamp:1},
    {coins:200},{points:[]},{owner:0},{requestId:'bad'},{server:0},{item:'14361'}])
    assert.equal((await call(a,post,{...start,...patch})).status,400);
  const replies=await Promise.all([call(a,post,start),call(a,post,start)]);
  assert.deepEqual(replies.map(v=>v.replayed).sort(),[false,true]);
  assert.deepEqual(replies[0].receipt,replies[1].receipt);
  const cut=form('cut',1,0);
  for(const patch of [{points:null},{part:1},{part:'0'},{points:[[1,2]]},{points:outline(1,1)},
    {points:cut.points.concat(cut.points)},{points:[...cut.points.slice(0,2),[239,211,3]]}])
    assert.equal((await call(a,post,{...cut,...patch})).status,400);
  const pair=await Promise.all([call(a,post,cut),call(a,post,form('cut',1,0))]);
  assert.deepEqual(pair.map(v=>v.status).sort(),[200,409]);assert.equal(read().done,1);
  assert.equal(read().revision,2);assert.deepEqual(changes,[]);
});

import {verify as verifyCarving} from '../public/legacy/canvas/pumpkin/verify.mjs';
test('南瓜工作台 · 核对本人、描点、刻刀进度和灯架旧单，不能把串号或换色回执显示为成功',t=>{
  const {form,submit,read,a}=workshop(t);
  const own=p=>p?.account===a.account&&p.server===1;
  function accepted(payload,body,changes=[]){
    const raw=JSON.parse(JSON.stringify(payload));
    assert.equal(verifyCarving(raw,body,own),true);
    for(const edit of changes){
      const altered=structuredClone(raw);edit(altered);
      assert.equal(verifyCarving(altered,body,own),false,edit.toString());
    }
  }
  const open=form('start',3),first=submit(open);
  accepted(first,open,[d=>d.profile.scene='4',d=>d.pumpkin.account='guest',d=>d.pumpkin.face=2,
    d=>d.receipt.server=20,d=>d.pumpkin.revision=0,d=>d.receipt.action='cut',d=>d.receipt.coins=20]);
  for(const part of [0,1,2]){
    const action=form('cut',3,part);
    accepted(submit(action),action,[d=>d.receipt.points[0][0]++,d=>d.receipt.part=9,d=>d.pumpkin.done=part]);
  }
  const light=form('light',3,2),last=submit(light);
  accepted(last,light,[d=>d.receipt.face=1,d=>d.receipt.lamp=3,d=>d.pumpkin.shelf[0].lamp=3,
    d=>d.pumpkin.shelf[0].finished++,d=>d.pumpkin.shelf.length=0,d=>d.pumpkin.shelf.push(d.pumpkin.shelf[0])]);
  accepted({profile:a.profile(),pumpkin:read()},undefined,[d=>d.pumpkin.shelf[0].name='other',d=>d.pumpkin.done=1]);
  accepted(submit(open),open,[d=>d.replayed=false,d=>d.pumpkin.revision=0]);
});
