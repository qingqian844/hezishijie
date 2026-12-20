import test from 'node:test';
import assert from 'node:assert/strict';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';
import {fleaItemDescriptor} from '../server/flea-catalog.mjs';
import counter from './helpers/scene-counter.cjs';

const shot=['土鱼沟告急照片','12124',3];
function game(t,opt){
  const x=sceneActivity(t,opt),{store,db}=x,p=x.player('海底信使','1');
  const read=()=>store.getMariana(p.account,p.context);
  const act=data=>store.marianaAction(p.account,data,p.context);
  const post=action=>({ticket:read().mariana.ticket,action,requestId:'mariana-test-'+action});
  const save=fn=>{
    const v=p.profile();fn(v);db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(v),p.account);
  };
  const hat=(id='10033')=>save(v=>{v.outfit={hat:id};v.inventory.caps.push([id,'鲨鱼帽',0,'Infinity']);});
  return {...x,p,read,act,post,save,hat};
}
test('告急 · 车站接信，鲨鱼帽潜水，12124 不上架，亲交市长换 100 盒币、1 荣誉和 5 个照相机',async t=>{
  const x=game(t),{p,store,post,hat,read}=x,b=x.player('见习记者','1'),http=await activityApi(t,x);
  p.mission('1001',0);const old=p.profile(),current=p.progress();
  const send=body=>http(p,'mariana/action',body);
  assert.equal((await http(null,'mariana')).status,401);
  assert.equal((await http(p,'mariana?scene=ditch')).status,400);
  assert.equal((await http(p,'mariana')).mariana.step,0);
  assert.equal((await send({...post('alert'),coins:100})).status,400);
  const first=post('alert');assert.equal((await send(first)).profile.marianaAlert,1);
  assert.equal((await send(first)).replayed,true);
  assert.equal((await send(post('pick'))).code,'MARIANA_PLACE');
  p.visit('ditch');assert.equal((await send(post('pick'))).code,'MARIANA_HAT');
  hat();const pick=post('pick');assert.deepEqual((await send(pick)).profile.inventory.items.at(-1),shot);
  assert.equal((await send(pick)).replayed,true);assert.equal(fleaItemDescriptor('items',shot),null);
  assert.equal(read().mariana.cameras,0);assert.equal(p.profile().coins,old.coins);
  assert.equal((await send({...pick,requestId:'other-request'})).code,'MARIANA_ORDER');
  assert.equal((await send(post('hand'))).code,'MARIANA_PLACE');
  p.visit('townHall',2);
  const hand=post('hand'),done=await send(hand);
  assert.deepEqual(done.receipt.reward,{coins:100,honor:1,cameras:5});
  assert.equal((await send(hand)).replayed,true);
  assert.equal(p.profile().citizen.honor,(old.citizen?.honor||0)+1);
  assert.equal(p.profile().coins,old.coins+100);
  assert.equal(p.profile().inventory.items.some(r=>r[1]==='12124'),false);
  assert.equal(store.getCamera(p.account,p.context).remaining,5);assert.equal(store.getCamera(p.account,p.context).total,0);
  assert.deepEqual(p.progress(),current);assert.equal(store.getMariana(b.account,b.context).mariana.step,0);
  p.visit('1');assert.throws(()=>x.act(post('alert')),{code:'MARIANA_ORDER'});
  assert.throws(()=>store.updateProfile(p.account,{marianaAlert:0}));
});
test('告急 · 位置、旧票、帽子到期、维护和容量上限不提前消耗照片或结算',t=>{
  let pause=false;
  const {p,read,act,post,hat,save,actors}=game(t,{isDeploymentDraining:()=>pause});
  const old=post('alert');p.visit('1',2);assert.throws(()=>act(old),{code:'MARIANA_ORDER'});
  act(post('alert'));p.visit('ditch');
  const a=actors.get(p.account);a.owner='other';assert.throws(read,{code:'MARIANA_ROOM'});delete a.owner;
  hat('shark');const pick=post('pick');
  save(v=>{v.inventory.caps.length=0;});assert.throws(()=>act(pick),{code:'MARIANA_HAT'});
  hat();save(v=>v.inventory.items=Array(10000).fill(['回天石','12126',3]));
  assert.throws(()=>act(pick),{code:'MARIANA_FULL'});
  save(v=>v.inventory.items=[['照相机','16010',3,999996]]);act(pick);
  p.visit('townHall');const hand=post('hand');
  assert.throws(()=>act(hand),{code:'MARIANA_LIMIT'});
  save(v=>{v.inventory.items[0][3]=3;v.coins=999999901;});const full=read();
  assert.throws(()=>act(hand),{code:'MARIANA_BALANCE'});assert.deepEqual(read(),full);
  save(v=>{v.coins=999999900;});pause=true;assert.throws(()=>act(hand),{code:'MARIANA_PAUSE'});
  pause=false;const {profile,mariana}=act(hand);assert.equal(profile.coins,1e9);assert.equal(mariana.cameras,8);
});
test('告急 · 手册不跳房，捡照与领奖分步，取消不交出，重试不多领',async t=>{
  const {p,read,act,hat}=game(t);
  const open=async hash=>{
    const ui=counter('mariana',p.profile().scene,'#'+hash,{},p.profile());await ui.reply(read());return ui;
  };
  let ui=await open('book');
  ui.btn('找烦不怕').click();assert.equal(ui.messages[0].destination,'stationMaster');assert.equal(ui.requests.length,1);
  ui=await open('stationMaster');ui.btn('我去帮忙').click();await ui.reply(act(ui.requests.at(-1).body));
  ui.btn('准备鲨鱼帽').click();assert.equal(ui.messages[0].destination,'alarmPrint');assert.equal(ui.adopted.length,1);
  hat();p.visit('ditch');ui=await open('alarmPrint');ui.btn('捡起照片').click();await ui.reply(act(ui.requests.at(-1).body));
  assert.ok(ui.btn('去巴拉布城东'));assert.deepEqual(ui.owner.inventory.items.at(-1),shot);
  p.visit('townHall');ui=await open('mayor');ui.btn('交给市长').click();ui.btn('再想想').click();
  assert.equal(ui.requests.length,1);ui.btn('交给市长').click();ui.btn('确定').click();
  const body=ui.requests.at(-1).body;act(body);ui.pending.shift().reject(new Error('offline'));
  await new Promise(done=>setImmediate(done));ui.btn('核对收据').click();await ui.reply(act(ui.requests.at(-1).body));
  assert.match(ui.byId('hint').textContent,/当前剩余 5 个/);assert.equal(ui.btn('交给市长'),undefined);
  ui.btn('盒子通讯员').click();assert.equal(ui.messages[0].destination,'press');
});
