import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createStore} from '../server/store.mjs';
import {sceneActivity} from './helpers/scene-activity.mjs';
import {fixture} from './helpers/garage-workshop-http-fixture.mjs';

const id='cap-space',name='太空头盔勋章';
const row=wall=>wall.rows.find(m=>m.id===id);
const badge=(action,wall)=>({action,id,requestId:randomUUID(),ticket:wall.ticket});
const count=p=>(p.inventory.medals||[]).filter(m=>(Array.isArray(m)?m[0]:m)===id).length;

test('盒帽实戴 · 领取、预览和试戴均未授章，实戴点亮一次，手选勋章才在同场及公开名片上显示佩戴',async t=>{
  const f=await fixture(t),{a,b,ok,api,connect,profile}=f;
  const wa=await connect(a),wb=await connect(b);
  await wa.join('',1,'mall');await wb.join('',1,'mall');
  const wall=async()=>(await ok(a,'/api/medals')).wall;
  const card=async()=>(await ok(b,'/api/players/'+a.account+'/public')).user;
  const post=body=>ok(a,'/api/medals/action',{method:'POST',body});
  const patch=hat=>ok(a,'/api/profile',{method:'PATCH',body:{outfit:{hat}}});
  const before=profile(a),initial=await wall();
  assert.deepEqual(row(initial),{id,name,source:'cap',hat:'10007',automatic:true,
    rule:'到盒子商城领取太空头盔，在公民背包里戴上。',hasHat:false,wearing:false,owned:false,eligible:false});
  assert.equal((await api(a,'/api/profile',{method:'PATCH',body:{outfit:{hat:'space'}}})).status,403);
  const gift=await ok(a,'/api/claims',{method:'POST',body:{claim:'space'}});
  assert.equal(gift.item.id,'space');assert.equal(gift.profile.outfit.hat,'default');
  const bag=await wall();
  assert.ok(row(bag).hasHat);assert.equal(row(bag).owned,false);
  for(const action of ['claim','wear'])
    assert.equal((await api(a,'/api/medals/action',{method:'POST',body:badge(action,bag)})).status,409);
  for(const body of [{outfit:{hat:'space',preview:true}},{outfit:{hat:'space',trial:true}},
    {medal:id},{inventory:{medals:[id]}}])
    assert.equal((await api(a,'/api/profile',{method:'PATCH',body})).status,400);
  const preview=structuredClone(gift.profile);preview.outfit.hat='space';
  assert.equal(preview.outfit.hat,'space');assert.equal((await card()).outfit.hat,'default');
  assert.equal(row(await wall()).owned,false);assert.equal((await card()).progress.medals,undefined);
  const from=wb.log.length;
  await Promise.all([patch('space'),patch('space')]);
  assert.equal(count(profile(a)),1);
  const helmet=(await wb.wait('profile',m=>m.player?.account===a.account&&m.player.hat==='space',{from})).player;
  assert.equal(helmet.medal,undefined);assert.equal(helmet.inventory,undefined);
  const ready=await wall(),owned=row(ready);
  assert.ok(owned.wearing&&owned.owned&&owned.eligible);
  assert.equal(ready.worn,'');assert.deepEqual((await card()).outfit,{hat:'space'});
  assert.deepEqual((await card()).progress.medals,[{id,name,worn:false}]);
  assert.equal((await api(a,'/api/medals/action',{method:'POST',body:badge('claim',ready)})).status,409);
  const start=wb.log.length,wear=badge('wear',ready);
  assert.equal((await post(wear)).wall.worn,id);assert.ok((await post(wear)).replayed);
  const shown=(await wb.wait('profile',m=>m.player?.medal===id,{from:start})).player;
  assert.equal(shown.account,a.account);assert.equal(shown.hat,'space');
  assert.equal(shown.medals,undefined);assert.equal(shown.inventory,undefined);
  assert.deepEqual((await card()).progress.medals,[{id,name,worn:true}]);
  await patch('default');
  const stored=await wall();assert.deepEqual((await card()).outfit,{hat:'default'});
  assert.equal(row(stored).wearing,false);assert.equal(row(stored).owned,true);assert.equal(stored.worn,id);
  const at=wb.log.length;
  await post(badge('remove',stored));
  await wb.wait('profile',m=>m.player?.account===a.account&&m.player.hat==='default'&&!m.player.medal,{from:at});
  assert.deepEqual((await card()).progress.medals,[{id,name,worn:false}]);
  const after=profile(a);
  assert.equal(count(after),1);assert.equal(count(profile(b)),0);
  assert.equal(after.coins,before.coins);assert.deepEqual(after.citizen,before.citizen);
  assert.deepEqual(after.inventory.caps,gift.profile.inventory.caps);
  assert.equal((await ok(a,'/api/medals/rank')).ranking.mine.count,1);
});

function setup(t){
  const x=sceneActivity(t),{store,player,db}=x;
  const a=player('飞向梦乡','mall'),b=player('帽子收藏家','mall');
  const wall=()=>store.getMedals(a.account,a.context).wall;
  const put=p=>db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(p),a.account);
  const raw=()=>db.prepare('SELECT profile FROM users WHERE account=?').get(a.account).profile;
  const equip=hat=>store.updateProfile(a.account,{outfit:{hat}});
  const act=body=>store.medalsAction(a.account,body,a.context);
  const card=()=>store.getPublicPlayer(b.account,a.account).user;
  return {...x,a,b,wall,put,raw,equip,act,card};
}

test('太空旧帽 · 数字、原号与旧别名均能实戴，重开、换站及摘帽不丢章，不重写旧行',t=>{
  const {a,b,db,actors,store,wall,raw,put,card,equip,filename,now}=setup(t);
  const pristine=a.profile();
  for(const [stored,worn] of [[10007,'10007'],['10007','space'],['space','10007']]){
    const old=structuredClone(pristine);
    old.inventory.caps.push([stored,'旧头盔']);
    old.inventory.medals=[[50005,'原有荣誉'],'unknown'];old.medal='50005';put(old);
    assert.equal(row(wall()).hasHat,true);assert.equal(row(wall()).owned,false);
    const before=raw();assert.equal(card().progress.medals.length,1);assert.equal(raw(),before);
    const updated=equip(worn);
    assert.deepEqual(card().outfit,{hat:worn});
    assert.equal(updated.medal,'50005');assert.equal(updated.outfit.hat,worn);
    assert.deepEqual(updated.inventory.caps,old.inventory.caps);
    assert.deepEqual(updated.inventory.medals,[...old.inventory.medals,id]);
    assert.equal(store.getMissions(a.account).missions.medalCount,2);
    assert.equal(store.getMedalRanking(b.account,b.context).ranking.rows.find(r=>r.name===a.profile().name).count,2);
    equip('default');a.visit('townHall',2);
    const again=createStore({filename,now,getLiveActor:(u,c)=>actors.get(u)?.sessionId===c?.sessionId?actors.get(u):null});
    try{
      const read=again.getMedals(a.account,a.context).wall;
      assert.equal(read.server,2);assert.ok(row(read).owned&&!row(read).wearing);assert.equal(read.worn,'50005');
      assert.equal(again.medalsAction(a.account,badge('wear',read),a.context).wall.worn,id);
      assert.equal(count(again.getProfile(a.account)),1);
    }finally{again.close();}
    a.visit('mall');
    assert.ok(db.prepare('SELECT serial FROM medal_wall WHERE account=?').get(a.account).serial>=1);
  }
});

test('旧存档已戴 · 初次读取就计入名片和跨服排名，纯读取不写库，第一步摘帽仍保存永久记录',t=>{
  const {a,b,put,raw,card,store,wall,equip}=setup(t);
  const p=a.profile();p.inventory.caps=[[10007,'从前的头盔']];p.outfit.hat='space';
  delete p.inventory.medals;put(p);b.visit('coffee',3);
  const original=raw(),board=store.getMedalRanking(b.account,b.context).ranking;
  assert.deepEqual(board.rows,[{rank:1,name:p.name,count:1,mine:false}]);
  assert.deepEqual(card().progress.medals,[{id,name,worn:false}]);
  assert.equal(store.getMedalRanking(a.account,a.context).ranking.mine.rank,1);
  assert.ok(row(wall()).owned&&row(wall()).wearing);
  assert.equal(a.profile().revision,p.revision);assert.equal(raw(),original);
  equip('default');
  assert.equal(count(JSON.parse(raw())),1);
  assert.ok(row(wall()).owned&&!row(wall()).wearing);
  assert.deepEqual(card().progress.medals,[{id,name,worn:false}]);
});

test('盒帽凭据 · 同号物品、交通工具、临时试戴、其他租帽或空装扮指针均不点亮',t=>{
  const {a,b,store,put,raw,card,wall,equip,now}=setup(t),p=a.profile();
  const copy=['10007','太空头盔',0,'Infinity'];
  for(const item of [null,['space','试戴',0,'Infinity','preview-v1'],
    ['10007','短期头盔',0,now()+86400000],['shark','鲨鱼帽',0,now()+12345,'quay-rental-v1']]){
    const q=structuredClone(p);q.inventory.items.push(copy);q.inventory.transports.push(copy);
    if(item)q.inventory.caps.push(item);
    q.outfit.hat=item?.[0]??'10007';put(q);
    const old=raw();
    assert.equal(row(wall()).owned,false);assert.equal(row(wall()).hasHat,false);
    assert.equal(card().progress.medals,undefined);
    assert.throws(()=>equip('10007'),{code:'ITEM_NOT_OWNED'});
    assert.throws(()=>equip('space'),{code:'ITEM_NOT_OWNED'});
    assert.equal(store.getMedalRanking(b.account,b.context).ranking.total,0);
    assert.equal(raw(),old);
  }
  const stale=structuredClone(p);stale.outfit.hat='space';stale.medal=id;put(stale);
  assert.equal(wall().worn,'');assert.equal(a.profile().medal,'');
  store.claimGift(a.account,'space',a.context);
  assert.equal(row(wall()).owned,false);assert.equal(a.profile().outfit.hat,'default');
  equip('space');assert.equal(wall().worn,'');assert.equal(row(wall()).owned,true);
});

test('确认装备与荣誉同事务 · 写失败一起回滚，旧票、跨角色及伪造材料不可佩戴',t=>{
  const {a,b,store,db,equip,raw,wall,act}=setup(t);
  store.claimGift(a.account,'space',a.context);
  const prior=raw(),ticket=badge('wear',wall());
  db.exec("CREATE TRIGGER no_hat AFTER UPDATE ON users WHEN json_extract(NEW.profile,'$.outfit.hat')='space' "+
    "BEGIN SELECT RAISE(ABORT,'isolated-cap'); END");
  assert.throws(()=>equip('space'),/isolated-cap/);
  db.exec('DROP TRIGGER no_hat');assert.equal(raw(),prior);
  assert.equal(row(wall()).owned,false);
  equip('space');equip('default');
  assert.throws(()=>act(ticket),{code:'MEDAL_STALE'});
  const wear=badge('wear',wall());
  assert.throws(()=>act({...wear,owned:true}),{code:'MEDAL_FIELDS'});
  assert.throws(()=>store.medalsAction(b.account,wear,b.context),{code:'MEDAL_STALE'});
  const earned=raw();
  db.exec("CREATE TRIGGER no_wall BEFORE INSERT ON medal_wall BEGIN SELECT RAISE(ABORT,'isolated-wall'); END");
  assert.throws(()=>act(wear),/isolated-wall/);
  db.exec('DROP TRIGGER no_wall');assert.equal(raw(),earned);
  assert.equal(act(wear).wall.worn,id);assert.equal(act(wear).replayed,true);
  assert.equal(count(a.profile()),1);
});

test('旧盒帽不明期限 · 保留原标识穿戴权，标签不会转为永久凭据，也不能换旧别名穿戴',t=>{
  const {a,put,card,wall,equip}=setup(t);
  const p=a.profile(),old=['10007','历史名称',7,'历史有效期'];
  p.inventory.caps=[old];put(p);
  assert.throws(()=>equip('space'),{code:'ITEM_NOT_OWNED'});
  const updated=equip('10007');
  assert.deepEqual(updated.inventory.caps,[old]);assert.equal(updated.outfit.hat,'10007');
  assert.deepEqual(card().outfit,{hat:'10007'});assert.equal(card().progress.medals,undefined);
  assert.equal(row(wall()).owned,false);assert.equal(count(updated),0);
});
