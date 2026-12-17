import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fixture} from './helpers/flea-market-http-fixture.mjs';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';
import {createMallFixture} from './helpers/mall-dom-fixture.mjs';

const rack='/api/knights',action=rack+'/action';
const ids=['10186','10187','10188'],names=['雷神•赤电','勇者•铁龙','天煞•邪牙'];
const order=(p,id,version=0,previous='')=>({account:p.account,server:1,version,previous,id});
const req=body=>({method:'POST',body});
const keep=p=>[p.coins,p.bankCoins,p.inventory.items,p.inventory.spirits];
const release=(p,version=1,id=ids[0])=>order(p,'',version,id);
const rented=p=>p.inventory.caps.filter(row=>row[4]==='track-rental-v1');
const suit=(x,u,index)=>x.ok(u,action,req(order(u,ids[index])));
const fight=(s,body)=>s.send({type:'knight',...body});
const ask=(s,b,index=1)=>fight(s,{op:'invite',target:b.account,targetHat:ids[index]});
async function wait(s,phase,from=0,ok=()=>true){
  try{return await s.wait('knight',p=>p.phase===phase&&ok(p),{from,timeout:7500});}
  catch(error){throw Error('等待 '+phase+' 时收到 '+JSON.stringify(s.log.slice(from).filter(p=>p.type==='knight').slice(-4)),{cause:error});}
}

test('铁腕骑士柜台 · 先预览，免费穿一套、换色保留期限、脱下和归还分开，旧操作不能覆盖新租借',async t=>{
  const x=sceneActivity(t),api=await activityApi(t,x);
  const a=x.player('赤电','raceTrack'),before=a.profile();
  const post=o=>api(a,'knights/action',o);
  const view=await api(a,'knights');
  assert.equal(view.status,200);
  assert.deepEqual(view.suits.map(row=>[row.id,row.name]),ids.map((id,i)=>[id,names[i]]));
  assert.equal(view.lease,null);assert.equal(view.version,0);
  assert.equal(view.minutes,30);
  assert.deepEqual(a.profile(),before);
  const offer=order(a,ids[0]);
  const now=x.now(),responses=await Promise.all([post(offer),post(offer)]);
  const ok=responses.find(v=>v.changed);
  assert.ok(ok);assert.equal(ok.version,1);assert.equal(ok.lease.id,ids[0]);
  assert.equal(ok.lease.expiresAt,now+1800000);
  assert.equal(a.profile().outfit.hat,ids[0]);assert.equal(rented(a.profile()).length,1);
  assert.equal(responses.filter(r=>r.changed).length,1);
  const replay=await post(offer);
  assert.equal(replay.status,200);assert.equal(replay.changed,false);
  const p=a.profile();x.tick(300000);
  assert.equal((await post(order(a,ids[2]))).code,'KNIGHT_CHANGED');
  assert.deepEqual(a.profile(),p);
  const swap=await post(order(a,ids[1],1,ids[0]));
  assert.equal(swap.lease.id,ids[1]);assert.equal(swap.version,2);
  assert.equal(swap.lease.expiresAt,ok.lease.expiresAt);
  assert.equal(swap.profile.outfit.hat,ids[1]);assert.equal(rented(a.profile()).length,1);
  assert.equal((await post(release(a))).code,'KNIGHT_CHANGED');
  x.store.updateProfile(a.account,{outfit:{hat:'default'}});
  assert.equal(rented(a.profile()).length,1);
  x.store.updateProfile(a.account,{outfit:{hat:ids[1]}});
  assert.equal((await post(release(a,2,ids[1]))).lease,null);
  assert.equal(a.profile().outfit.hat,'default');assert.deepEqual(a.profile().inventory,before.inventory);
  assert.equal((await post(offer)).code,'KNIGHT_CHANGED');
  assert.deepEqual(keep(a.profile()),keep(before));
});

test('铁腕骑士柜台 · 只认赛车场同一登录、价格不可提交、旧库存和满包保留，租期由服务端清理',async t=>{
  const x=sceneActivity(t),api=await activityApi(t,x);
  const a=x.player('铁龙','raceTrack'),b=x.player('邪牙','1');
  const offer=order(a,ids[2]),before=a.profile(),post=o=>api(a,'knights/action',o);
  assert.equal((await api(null,'knights')).status,401);assert.equal((await api(b,'knights')).status,409);
  assert.equal((await api(a,'knights/action?version=0',offer)).status,400);
  for(const patch of [{id:10188},{id:'10035'},{id:'__proto__'},{price:1},{expiresAt:x.now()+86400000},
     {version:'0'},{version:-1},{account:b.account},{server:2},{previous:2},{id:''}]){
    assert.ok([400,409].includes((await post({...offer,...patch})).status),JSON.stringify(patch));
  }
  const live=x.actors.get(a.account);live.server=2;assert.equal((await post(offer)).status,409);live.server=1;
  const alt=x.store.createSession(a.account);
  assert.equal((await api({...a,context:alt},'knights/action',offer)).status,409);
  assert.deepEqual(a.profile(),before);
  const put=p=>x.db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(p),a.account);
  const p=a.profile();
  p.inventory.caps=Array.from({length:10000},()=>['scarfw','白头巾',0,'Infinity']);
  put(p);assert.equal((await post(offer)).code,'KNIGHT_FULL');
  const permanent=['10188','天煞•邪牙',0,'Infinity'];p.inventory.caps=[permanent];put(p);
  assert.equal((await post(offer)).code,'KNIGHT_OWNED');
  const r=await post(order(a,ids[1]));assert.equal(r.version,1);
  x.store.updateProfile(a.account,{outfit:{hat:'10188'}});
  x.tick(1800000);assert.deepEqual(a.profile().inventory.caps,[permanent]);
  assert.equal(a.profile().outfit.hat,'10188');
  assert.equal((await post(release(a,1,ids[1]))).code,'KNIGHT_CHANGED');
  assert.equal((await post(order(a,ids[0],1))).status,200);
  a.visit('shichang01');
  const flea=x.store.getFlea(a.account,1).flea;
  assert.ok(!flea.sellable.some(i=>i.itemId===ids[0]));
  x.tick(1800001);assert.equal(a.profile().outfit.hat,'default');
  assert.throws(()=>x.store.updateProfile(a.account,{outfit:{hat:ids[0]}}));
  assert.deepEqual(keep(a.profile()),keep(before));
});

test('铁腕骑士 · 原盒不外露，三副装甲各有八个方向，切回普通装扮恢复盒子',async()=>{
  const {document,context}=await createMallFixture(),inv=context.BoxInventory;
  for(const id of ids){
    const layer=document.createElement('div'),body={style:{}},foot={style:{}},top={style:{}};
    layer.removeAttribute=name=>{if(name==='style')layer.style={};};
    const sprite={dataset:{},querySelector:key=>({'.wearBox':layer,'.box':body,'.foot':foot,'.moveTop':top}[key])};
    const turns=new Set();
    for(let i=0;i<8;i++){
      const cfg=inv.applyHat(sprite,id,i);
      assert.equal(cfg.attachmentRole,'costume');assert.equal(inv.usesSpring(id),false);
      assert.equal(cfg.showBody,false);assert.equal(cfg.showFoot,false);
      assert.equal(body.style.visibility,'hidden');assert.equal(foot.style.display,'none');
      assert.equal(cfg.left+cfg.width/2,26);assert.equal(cfg.top+cfg.height,65);
      assert.equal(cfg.frame.x,Math.min(i,8-i)*cfg.frame.width);
      assert.equal(cfg.mirror,i>4);turns.add([cfg.src,cfg.frame.x,cfg.mirror].join('/'));
      assert.match(readFileSync('public/legacy/'+cfg.src,'utf8'),/viewBox="0 0 720 144"/);
    }
    assert.equal(turns.size,8);inv.applyHat(sprite,'default',0);
    assert.notEqual(body.style.visibility,'hidden');assert.notEqual(foot.style.display,'none');
  }
});

test('铁腕骑士 · 两位真人同场同意后才开打，对方不能偷看选招，无效回合不影响结果，旁观不收私信',async t=>{
  const x=await fixture(t,{users:3}),{a,b,c}=x;
  const A=await x.ready(a,'raceTrack'),B=await x.ready(b,'raceTrack'),C=await x.ready(c,'raceTrack');
  await suit(x,a,0);await suit(x,b,1);
  await C.wait('profile',p=>p.player.account===b.account&&p.player.hat===ids[1]);
  const money=[keep(x.profile(a)),keep(x.profile(b))];
  ask(A,b);const {id}=await wait(B,'invite');
  assert.equal((await wait(A,'invite')).self,0);
  fight(A,{op:'accept',id});await wait(A,'error');
  fight(B,{op:'accept',id});const play=await wait(A,'play');
  assert.equal(play.turn,1);assert.equal(play.winner,null);assert.equal(play.picks,undefined);
  const n=A.log.length;
  fight(A,{op:'play',id,turn:1,move:'slash'});
  await wait(A,'play',n,p=>p.mine==='slash');
  const saved=await wait(B,'play',0,p=>p.peerReady);
  assert.equal(saved.mine,null);assert.doesNotMatch(JSON.stringify(saved),/slash/);
  for(const props of [{move:'guard',turn:1},{move:'charge',turn:2},{move:'slash',turn:1,winner:0}]){
    const i=A.log.length;fight(A,{op:'play',id,...props});await wait(A,'error',i);
  }
  fight(B,{op:'play',id,turn:1,move:'charge'});
  const p=await wait(A,'play',n,v=>v.turn===2);
  assert.deepEqual(p.last.moves,['slash','charge']);assert.deepEqual(p.score,[1,0]);
  fight(B,{op:'play',id,turn:2,move:'guard'});
  fight(A,{op:'play',id,turn:2,move:'guard'});
  const tie=await wait(B,'play',0,v=>v.turn===3);assert.equal(tie.last.winner,null);
  fight(A,{op:'play',id,turn:3,move:'charge'});
  fight(B,{op:'play',id,turn:3,move:'guard'});
  const end=await wait(A,'finished');
  assert.equal(end.winner,0);assert.equal((await wait(B,'finished')).winner,0);
  assert.deepEqual(end.score,[2,0]);assert.equal(end.turn,3);
  assert.ok(!C.log.some(p=>p.type==='knight'));
  for(const packet of A.log.concat(B.log).filter(p=>p.type==='knight'))
    assert.doesNotMatch(JSON.stringify(packet),/inventory|coins|rental|profile|cookie|session|version/i);
  assert.deepEqual([keep(x.profile(a)),keep(x.profile(b))],money);
});

test('铁腕骑士 · 脱装备、婉拒、过期、离场、断线、不同服或拉黑都不能继续，魔法不扣道具',async t=>{
  const x=await fixture(t,{users:3}),{a,b,c}=x,s=x.game.store;
  const A=await x.ready(a,'raceTrack'),B=await x.ready(b,'raceTrack',2),C=await x.ready(c,'raceTrack');
  await suit(x,a,0);await suit(x,c,2);
  await x.ok(b,action,req({...order(b,ids[1]),server:2}));
  const denied=async(x,y,z)=>{const n=x.log.length;ask(x,y,z);await wait(x,'error',n);};
  await denied(A,b);await B.join('raceTrack');
  s.blockFriend(b.account,a.account);await denied(B,a,0);s.unblockFriend(b.account,a.account);
  const n=A.log.length;ask(A,b);const first=await wait(B,'invite');
  fight(B,{op:'cancel',id:first.id});await wait(A,'cancelled',n);await denied(A,b);
  ask(C,b);const second=await wait(B,'invite',0,p=>p.id!==first.id);
  fight(B,{op:'accept',id:second.id});await wait(C,'play');
  await x.ok(b,'/api/profile',{method:'PATCH',body:{outfit:{hat:'default'}}});
  await wait(C,'cancelled');await x.ok(b,'/api/profile',{method:'PATCH',body:{outfit:{hat:ids[1]}}});
  const open=async()=>{
    const n=C.log.length;ask(C,b);return (await wait(C,'invite',n)).id;
  };
  const expired=await open();x.setTime(x.now()+23000);
  fight(B,{op:'accept',id:expired});await wait(C,'cancelled',0,p=>p.id===expired);
  await C.join('coffee2');await B.join('coffee2');
  const away=await open();await B.join('1');await wait(C,'cancelled',0,p=>p.id===away);
  await B.join('coffee2');
  const state=x.profile(c);state.inventory.items.push(['蘑菇','mushroom',0,1]);
  x.inspect(db=>db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(state),c.account));
  const token=C.log.filter(p=>p.type==='presence').at(-1).magic.ticket;
  C.send({type:'magic',itemId:'mushroom',target:b.account,ticket:token});
  const blocked=await C.wait('magic-result');assert.equal(blocked.code,'KNIGHT_MAGIC');
  assert.equal(x.profile(c).inventory.items.at(-1)[3],1);
  const mark=C.log.length;ask(B,c,2);const left=(await wait(C,'invite',mark)).id;B.ws.close();await wait(C,'cancelled',0,p=>p.id===left);
  const prev=C.log.length;x.setTime(x.now()+1800001);
  await C.wait('account-profile',p=>p.profile.outfit.hat==='default'&&!rented(p.profile).length,{timeout:7500,from:prev});
  assert.equal(s.getProfile(c.account).outfit.hat,'default');
});

test('铁腕骑士 · 五轮都平手也能结算，重约不沿用上局，单侧等候超时不判负',async t=>{
  const x=await fixture(t,{users:2}),{a,b}=x;
  const A=await x.ready(a,'raceTrack'),B=await x.ready(b,'raceTrack');
  await suit(x,a,0);await suit(x,b,1);
  const invite=async()=>{
    const from=B.log.length;ask(A,b);
    const {id}=await wait(B,'invite',from);
    fight(B,{op:'accept',id});const first=await wait(B,'play',from);
    assert.equal(first.turn,1);assert.equal(first.last,null);assert.deepEqual(first.score,[0,0]);
    return id;
  };
  const id=await invite();
  for(let turn=1;turn<=5;turn++){
    const from=B.log.length;
    for(const s of [A,B])fight(s,{op:'play',id,turn,move:'guard'});
    const packet=await wait(B,turn===5?'finished':'play',from,p=>p.last?.turn===turn);
    assert.equal(packet.winner,null);assert.deepEqual(packet.score,[0,0]);
  }
  const next=await invite();assert.notEqual(next,id);
  const start=B.log.length;fight(A,{op:'play',id:next,turn:1,move:'charge'});
  await wait(B,'play',start,p=>p.peerReady);x.setTime(x.now()+31000);
  fight(B,{op:'play',id:next,turn:1,move:'guard'});
  assert.match((await wait(A,'cancelled',0,p=>p.id===next)).message,/超时/);
  assert.ok(!B.log.slice(start).some(p=>p.phase==='finished'));
});
