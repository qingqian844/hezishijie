import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createStore} from '../server/store.mjs';
import {INTERACTION_SOURCES} from '../server/station-interaction-store.mjs';
import {craftCatalog} from '../server/craft-catalog.mjs';

// The five props in Box News 91. Position, action, material, itemList line.
const sites=[
  ['pyramid','pyramid-mini','小金字塔',396,321,'admire','观赏','71000009','初级白水晶',54],
  ['pyramid','pyramid-sphinx','狮身人面像',680,340,'inspect','查看','71000016','残缺蜘蛛脚',56],
  ['square','square-fountain','喷水池',253,229,'admire','观赏','71000009','初级白水晶',54],
  ['beach','beach-palm','椰子树',536,299,'repair','修理','71000017','丫丫棍',50],
  ['7','wetland-canopy','魔法树屋',608,275,'trim','修剪','71000011','三叶草',51],
  ['7','wetland-canopy','魔法树屋',608,275,'pick','采摘','71000015','嫩树叶',53]
];
const order=recipeId=>({recipeId,requestId:randomUUID()});
function field(t,time=Date.UTC(2026,6,10,1)){
  const store=createStore({filename:':memory:',now:()=>time,accountNumber:()=>'7512407'});
  t.after(()=>store.close());
  const {account}=store.createUser({name:'探访小盒',passwordHash:'scrypt$test-only-materials'});
  const go=(scene,x,y,server=1)=>store.savePosition(account,{scene,x,y,server,visitOwner:''});
  const read=()=>store.getStationInteractions(account).station;
  const send=body=>store.stationInteractionAction(account,body);
  const make=body=>store.craftItem(account,body);
  const profile=()=>store.getProfile(account);
  const bag=()=>profile().inventory.items;
  function pick(scene,targetId){
    go(scene,500,350);
    const {rules,targets,finds=[]}=read(),spot=[...targets,...finds].find(r=>r.id===targetId);
    assert.ok(spot,targetId);
    go(scene,spot.position.x,spot.position.y);
    const body={targetId,action:spot.action,version:rules.version,requestId:randomUUID()};
    const got=send(body);assert.equal(got.replayed,false);
    return body;
  }
  return {go,read,send,pick,profile,bag,make,wait:ms=>time+=ms};
}

test('盒报取材 · 六个来源都有实物与独立回单，不能异地操作、代交物品或充当车站证明',t=>{
  const {go,read,send,profile}=field(t);
  const {sources,recipes}=craftCatalog();
  assert.equal(sources['71000017'][0].label,'车站垃圾箱');
  assert.equal(sources['71000009'][0].label,'彩色气球');
  assert.equal(sources['71000016'],undefined);
  assert.ok(!recipes.some(r=>r.materials.some(m=>m.id==='71000016')));
  let total=0,first;
  for(const [scene,site,label,x,y,action,actionLabel,materialId,name,line] of sites){
    const targetId=site+'-'+action,source={scene,label,actionLabel,materialId};
    assert.deepEqual(INTERACTION_SOURCES.filter(s=>s.scene===scene&&s.label===label&&s.actionLabel===actionLabel),[source]);
    if(materialId!=='71000016')assert.deepEqual(sources[materialId].find(s=>s.label===label),source);
    go(scene,x+65,y);
    const {finds,rules}=read(),target=finds.find(t=>t.id===targetId);
    assert.equal(target.label,label);assert.equal(target.actionLabel,actionLabel);
    assert.equal(target.source,'play/xmls/item/itemList.xml:'+line);
    assert.deepEqual(target.position,{x,y});assert.equal(target.radius,64);
    assert.equal(target.unavailableReason,'distance');
    const body={targetId,version:rules.version,action,requestId:randomUUID()};
    assert.throws(()=>send(body),{code:'STATION_DISTANCE'});
    assert.throws(()=>send({...body,action:'tickle'}),{code:'STATION_ACTION'});
    assert.throws(()=>send({...body,materialId}),{code:'UNKNOWN_FIELD'});
    go('1',x,y);assert.throws(()=>send(body),{code:'STATION_SCENE'});
    go(scene,x+64,y);
    const before=profile(),r=send(body);
    assert.equal(r.station.dailyUsed,++total);assert.equal(r.replayed,false);
    assert.equal(r.receipt.mission.changed,false);assert.equal(r.changed,false);
    assert.deepEqual(r.receipt.material,{id:materialId,name,quantity:1});
    before.inventory.items.push([name,materialId,3]);before.revision++;
    assert.deepEqual(profile(),before);
    const replay=send(body);
    assert.equal(replay.replayed,true);assert.deepEqual(replay.receipt,r.receipt);
    assert.equal(replay.station.dailyUsed,total);assert.deepEqual(profile(),before);
    assert.throws(()=>send({...body,requestId:randomUUID()}),{code:'STATION_COOLDOWN'});
    if(first)assert.throws(()=>send({...body,requestId:first.requestId}),{code:'STATION_REQUEST_CONFLICT'});
    first??=body;
  }
});

test('盒报取材 · 两处白水晶、树屋嫩叶与村中糯米造红兔兔，蜘蛛脚留包，重查不会退料',t=>{
  const {go,pick,send,bag,profile,make,wait,read}=field(t),request=order('10278'),coins=profile().coins;
  const proof=pick('pyramid','pyramid-mini-admire');
  pick('pyramid','pyramid-sphinx-inspect');pick('square','square-fountain-admire');
  for(let i=0;i<3;i++){
    if(i)wait(60000);
    pick('5','village-house-clean');
    if(i<2)pick('7','wetland-canopy-pick');
  }
  const before=profile();
  assert.throws(()=>make(request),{code:'CRAFT_MATERIALS_REQUIRED'});assert.deepEqual(profile(),before);
  pick('square','square-fountain-admire');assert.equal(read().dailyUsed,9);
  const r=make(request);
  assert.deepEqual(r.consumed,{coins:200,materials:[
    {id:'71000013',quantity:3},{id:'71000015',quantity:2},{id:'71000009',quantity:3}
  ]});
  assert.equal(profile().coins,coins-200);assert.deepEqual(profile().inventory.caps,[['10278','红兔兔',0,'Infinity']]);
  assert.deepEqual(bag(),[['残缺蜘蛛脚','71000016',3]]);
  go('1',630,295,2);
  const after=profile();
  assert.equal(send(proof).replayed,true);assert.equal(make(request).replayed,true);
  assert.deepEqual(profile(),after);assert.equal(read().dailyUsed,9);
});

test('盒报取材 · 椰树和树冠凑齐牛皮纸帽，保留旧野花、漂流瓶和室外石像，所有地点共用日限额',t=>{
  const {go,pick,send,bag,profile,make,wait,read}=field(t,Date.UTC(2026,6,10,23,55,59,999));
  const coins=profile().coins;
  let palm;
  for(let i=0;i<5;i++){
    if(i)wait(60000);
    palm=pick('beach','beach-palm-repair');
    if(i<4)pick('7','wetland-canopy-trim');
    if(i<3)pick('5','village-house-clean');
    if(i===0){
      const {finds,targets}=readWetland();
      assert.deepEqual(finds.map(s=>s.id),['wetland-flower-pick','wetland-flower-trim','wetland-canopy-trim','wetland-canopy-pick']);
      assert.deepEqual(targets.map(s=>s.id),['wetland-pray','wetland-study','wetland-ask','wetland-bless']);
      pick('7','wetland-canopy-pick');pick('7','wetland-flower-trim');pick('7','wetland-pray');
    }
  }
  function readWetland(){go('7',608,275);return read();}
  assert.equal(read().dailyUsed,15);
  const made=make(order('10310'));
  assert.deepEqual(made.consumed,{coins:100,materials:[
    {id:'71000017',quantity:5},{id:'71000011',quantity:4},{id:'71000013',quantity:3}
  ]});
  assert.deepEqual(bag().map(r=>r[1]).sort(),['71000011','71000015','71000018']);
  assert.deepEqual(profile().inventory.caps,[['10310','牛皮纸帽',0,'Infinity']]);
  assert.equal(profile().coins,coins-100);
  pick('6','desert-pyramid-study');assert.deepEqual(bag().at(-1),['幽幽伞','71000020',3]);
  pick('1','station-trash');pick('1','station-dog');
  pick('pyramid','pyramid-mini-admire');pick('square','square-fountain-admire');
  assert.equal(read().dailyUsed,20);
  assert.throws(()=>pick('pyramid','pyramid-sphinx-inspect'),{code:'STATION_DAILY_LIMIT'});
  wait(1);assert.equal(read().dailyUsed,0);pick('pyramid','pyramid-sphinx-inspect');
  go('beach',536,299);assert.equal(send(palm).replayed,true);
  assert.throws(()=>send({...palm,requestId:randomUUID()}),{code:'STATION_COOLDOWN'});
  wait(59999);pick('beach','beach-palm-repair');assert.equal(read().dailyUsed,2);
});
