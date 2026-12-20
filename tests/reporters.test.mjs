import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';
import counter from './helpers/scene-counter.cjs';

const stations=['1','treeHouse','5','volcano'];
function game(t,options){
  const x=sceneActivity(t,options),{store,db}=x,p=x.player('小通讯员','townHall');
  function ready(a=p){
    const v=a.profile();v.marianaAlert=3;v.inventory.items.push(['照相机','16010',3,5]);
    db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(v),a.account);
  }
  function shoot(a=p){
    const {account,scene,server,skin,outfit:{hat}}=a.profile();
    return store.cameraAction(account,{action:'shoot',requestId:randomUUID(),account,server,skin,hat,scene,
      x:424,y:370,direction:3,zoom:1,frame:'mint'},a.context).photo;
  }
  const read=(a=p)=>store.getReporters(a.account,a.context);
  const post=(action,photoId)=>({action,ticket:read().reporters.ticket,requestId:randomUUID(),...(photoId?{photoId}:{})});
  const act=body=>store.reportersAction(p.account,body,p.context);
  return {...x,p,read,post,act,ready,shoot};
}
test('通讯员 · 告急后报名，四站采访与实拍，交稿只进自己手册，不消费第二次也不公开',async t=>{
  const x=game(t),{p,post,ready,shoot,store,read}=x,b=x.player('旁听','townHall'),http=await activityApi(t,x);
  const send=body=>http(p,'reporters/action',body);
  assert.equal((await http(null,'reporters')).status,401);
  assert.equal((await http(p,'reporters?scene=1')).status,400);
  assert.equal((await http(p,'reporters')).reporters.step,0);
  assert.equal((await send(post('enrol'))).code,'REPORTERS_LETTER');
  p.mission('1001',0);ready();const before=p.profile(),mission=p.progress();
  const join=post('enrol');
  assert.equal((await send({...join,photoId:randomUUID()})).status,400);
  assert.equal((await send(join)).reporters.step,1);assert.equal((await send(join)).replayed,true);
  assert.equal((await send(post('brief'))).code,'REPORTERS_PLACE');
  for(const [i,room] of stations.entries()){
    p.visit(room);
    const talk=post('brief');
    assert.equal((await send(talk)).reporters.step,2*i+2);
    assert.equal((await send(talk)).replayed,true);
    const pic=shoot(),v=(await http(p,'reporters')).reporters;assert.equal(v.ready.id,pic.id);
    const file=post('file',pic.id),r=await send(file);
    assert.equal(r.reporters.step,2*i+3);assert.equal(r.reporters.ready,null);
    assert.equal(r.reporters.cameras,4-i);assert.equal(r.reporters.prints[i].scene,room);
    assert.equal(r.reporters.prints[i].id,undefined);assert.equal((await send(file)).replayed,true);
    assert.equal((await send({...file,photoId:randomUUID()})).code,'REPORTERS_CONFLICT');
  }
  assert.equal((await send(post('deliver'))).code,'REPORTERS_PLACE');p.visit('townHall');
  const finish=post('deliver');
  assert.equal((await send(finish)).reporters.step,10);assert.equal((await send(finish)).replayed,true);
  assert.equal((await send(post('deliver'))).code,'REPORTERS_ORDER');
  assert.deepEqual(read().reporters.prints.map(v=>v.scene),stations);assert.deepEqual(read(b).reporters.prints,[]);
  assert.equal(store.getCamera(p.account,p.context).total,4);assert.equal(store.getCamera(b.account,b.context).total,0);
  assert.equal(p.profile().coins,before.coins);assert.deepEqual(p.progress(),mission);
  assert.equal(read().reporters.cameras,1);assert.doesNotMatch(JSON.stringify(p.profile()),/photo_id|requestId|reporter_trail/);
});
test('通讯员 · 同时刻的旧照片、错地图、他人照片、被新照片取代、跨号厅和事务中断',t=>{
  let pause=false;
  const x=game(t,{isDeploymentDraining:()=>pause}),{ready,p,post,read,shoot,act,db}=x,b=x.player('同游','1');
  ready();ready(b);act(post('enrol'));p.visit('1');
  const old=shoot(),foreign=shoot(b),brief=post('brief');act(brief);
  assert.equal(read().reporters.ready,null);
  const code=(input,key)=>assert.throws(()=>act(input),{code:'REPORTERS_'+key});
  code(post('file',old.id),'PHOTO');code(post('file',foreign.id),'PHOTO');
  p.visit('5');const away=shoot();p.visit('1');code(post('file',away.id),'PHOTO');
  const now=shoot();assert.equal(now.takenAt,old.takenAt);
  const stale=post('file',now.id);assert.equal(read().reporters.ready.id,now.id);
  const fresh=shoot();code(stale,'PHOTO');
  const file=post('file',fresh.id);p.visit('1',2);code(file,'ORDER');p.visit('1');
  x.actors.get(p.account).owner=b.account;code(file,'ROOM');delete x.actors.get(p.account).owner;
  pause=true;code(file,'PAUSE');pause=false;
  db.exec("CREATE TRIGGER fail_press BEFORE UPDATE ON reporter_trail BEGIN SELECT RAISE(ABORT,'hold'); END");
  assert.throws(()=>act(file),/hold/);
  assert.equal(read().reporters.step,2);assert.equal(read().reporters.ready.id,fresh.id);
  db.exec('DROP TRIGGER fail_press');assert.equal(act(file).reporters.step,3);
  code(post('file',fresh.id),'ORDER');
});

test('通讯手册 · 只用本次照片，断线能核对收据，交稿不连带发布，手动打开推推卡',async t=>{
  const x=game(t),{p,post,ready,act,read,shoot}=x;
  const open=async entry=>{
    const ui=counter('reporters',p.profile().scene,'#'+entry,{},p.profile());
    await ui.reply(read());return ui;
  };
  const next=async (ui,label)=>{ui.btn(label).click();await ui.reply(act(ui.requests.at(-1).body));};
  let ui=await open('book');
  ui.btn('查看告急信').click();assert.equal(ui.messages[0].destination,'letter');assert.equal(ui.requests.length,1);
  ready();ui=await open('mayor');await next(ui,'我来当通讯员');ui.btn('去中央车站').click();
  assert.equal(ui.messages[0].destination,'stationMaster');
  p.visit('1');ui=await open('stationMaster');await next(ui,'告诉烦不怕站长');
  ui.btn('打开照相机').click();assert.equal(ui.messages[0].destination,'camera');
  const pic=shoot();ui=await open('album');ui.btn('贴上照片').click();
  const body=ui.requests.at(-1).body;assert.equal(body.photoId,pic.id);act(body);
  ui.pending.shift().reject(new Error('lost'));await new Promise(done=>setImmediate(done));
  ui.btn('核对收据').click();await ui.reply(act(ui.requests.at(-1).body));
  assert.equal(ui.owner.pressTrail,3);assert.ok(ui.btn('去魔法树屋'));
  for(const scene of stations.slice(1)){
    p.visit(scene);act(post('brief'));act(post('file',shoot().id));
  }
  p.visit('townHall');ui=await open('mayor');ui.btn('交给市长').click();ui.btn('再想想').click();
  assert.equal(ui.requests.length,1);ui.btn('交给市长').click();await next(ui,'确定');
  assert.equal(ui.owner.pressTrail,10);assert.equal(ui.messages.length,0);
  ui.btn('写推推卡').click();assert.equal(ui.messages[0].destination,'draft');assert.equal(ui.requests.length,2);
});
