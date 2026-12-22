import {test} from 'node:test';
import assert from 'node:assert/strict';
import counter from './helpers/scene-counter.cjs';
import * as IslandBoard from '../public/legacy/canvas/island/board.mjs';
import {islandItems,activities,supplies,tokens,fieldTrips,fossils,tradePosts} from '../server/island-catalog.mjs';

function app(scene,key,extra={}){
  const h=counter('island',scene,'#'+key,{IslandBoard});
  const island={scene,account:h.owner.account,server:h.owner.server,rule:'local-island-v1',
    camps:[{id:'tuzhu',name:'土著阵营',points:3},{id:'konglong',name:'恐龙阵营',points:2}],
    items:islandItems.map(i=>({...i,quantity:4})),games:activities.map(a=>({...a,wins:0})),supplies,tokens,
    journal:{trips:fieldTrips.map(t=>({...t})),posts:tradePosts,fossils,mushroom:{seconds:240,ready:true}},...extra};
  const data={island,profile:{...h.owner,coins:700}};
  const send=(receipt,rest)=>h.reply({...data,receipt,...rest});
  const submit=(changed,addition={})=>send({...h.requests.at(-1).body,changed,...addition});
  const payload=()=>JSON.parse(JSON.stringify(h.requests.at(-1).body));
  return {...h,island,data,send,submit,payload};
}
test('只在白蚁窝购买、银行兑换；买卖前确认，重发同一张收据',async()=>{
  const x=app('forest','shop');await x.send();assert.equal(x.btn('买 1'),undefined);
  const h=app('termitarium','shop');await h.send();
  h.btn('买 1').click();h.btn('再想想').click();assert.equal(h.requests.length,1);
  h.btn('买 1').click();const yes=h.btn('确定');yes.click();yes.click();
  assert.equal(h.requests.length,2);const body=h.payload();
  assert.deepEqual(body,{action:'buy',item:supplies[0],quantity:1,requestId:body.requestId});
  h.pending.shift().reject(new Error('中断'));await new Promise(r=>setImmediate(r));
  h.btn('核对收据').click();assert.deepEqual(body,h.payload());await h.submit(true,{coins:-200});
  assert.equal(h.adopted.length,1);assert.match(h.byId('hint').textContent,/-200/);
  const k=app('bank','bank');await k.send();k.btn('兑 4').click();k.btn('确定').click();
  assert.equal(k.payload().quantity,4);await k.submit(true,{item:'12073'});
  assert.equal(k.adopted.length,0);assert.match(k.byId('hint').textContent,/没有核对上/);
});
test('视图逐格走，开局、终局才请求；断线后凭同一题面重新挑战',async()=>{
  const h=app('forest','bird');await h.send();
  h.btn('免费开始').click();assert.equal(h.payload().boost,false);
  h.island.games.find(g=>g.key==='bird').saved={id:'round-a',board:{game:'bird',boost:false,marks:[0,1,2,3,4,5]}};
  await h.submit(false,{round:'round-a'});assert.equal(h.adopted.length,0);
  h.btn('第1行第2列 鸟').click();h.btn('重试原题').click();
  h.btn('第1行第1列 鸟').click();
  assert.equal(h.requests.length,2);
  h.btn('领取奖励').click();
  const proof=h.payload();
  assert.deepEqual(proof,{action:'finish',requestId:proof.requestId,round:'round-a',moves:[0],game:'bird'});
  await h.submit(true,{won:true,rewards:['12079','12082']});assert.equal(h.adopted.length,1);
  assert.match(h.byId('hint').textContent,/土贝.*咯吱鸟/);
  h.btn('龙牙 VS 土贝').click();h.btn('刷新').click();h.events['box:logout']();
  await h.send();assert.equal(h.adopted.length,1);
});
test('查看背包和玩法不会跨图；使用助力需确认；未授权的行为返回不消耗、不串号',async()=>{
  const h=app('tribe','12074');await h.send();assert.match(h.byId('title').textContent,/行囊/);
  h.btn('探险罗盘').click();h.btn('挑战').click();h.btn('用引力钩').click();
  assert.equal(h.requests.length,1);h.btn('确定').click();assert.equal(h.payload().boost,true);
  h.owner.scene='dinosaur';h.events['box:scenechanged']();await h.submit(true);
  assert.equal(h.adopted.length,0);assert.equal(h.messages[0].type,'box-world-close-game');
});
test('局末失手能重来、果实只能走相邻格，开局座次与服务器状态不靠本地篡改',async()=>{
  const game=async(key,room,board)=>{
    const h=app(room,key);h.island.games.find(g=>g.key===key).saved={id:'q',board};await h.send();return h;
  };
  const glue=await game('glue','dinosaur',{game:'glue',boost:false,jumps:Array(5).fill([0,-1])});
  for(let i=0;i<5;i++)glue.btn('第1行第1列 鼻涕龙').click();
  assert.ok(glue.btn('结束本局'));assert.equal(glue.btn('领取奖励'),undefined);
  const fruit=await game('fruit','tribe',{game:'fruit',boost:false,marks:[0,1,2,3,4]});
  fruit.btn('第1行第1列 果实').click();
  assert.ok(fruit.btn('第1行第3列 果实').disabled);
  assert.equal(fruit.btn('第2行第1列').disabled,false);
  assert.equal(fruit.requests.length,1);
});

test('巨石阵查看线索，缺阵营或缺材料不扣，已加入则核对复活与唯一宝箱的不同收据',async()=>{
  const h=app('stonehenge','12084');await h.send();assert.ok(h.btn('复活翼龙').disabled);
  const s=app('stonehenge','12084',{camp:'tuzhu'});await s.send();
  s.btn('复活翼龙').click();assert.equal(s.requests.length,1);s.btn('确定').click();
  assert.equal(s.payload().piece,'12084');
  s.island.journal.fossils=fossils.map(f=>({...f,awakened:f.piece==='12084'}));
  await s.submit(true,{rewards:['12084']});
  assert.match(s.byId('hint').textContent,/翼龙醒来了/);
  s.btn('海滩宝箱').click();assert.ok(s.btn('开启宝箱').disabled);
  const k=app('beach','chest');await k.send();
  k.btn('开启宝箱').click();k.btn('确定').click();assert.equal(k.payload().action,'open');
  k.island.journal.opened=true;await k.submit(true,{hat:'10001'});
  assert.equal(k.btn('开启宝箱'),undefined);assert.match(k.byId('hint').textContent,/龙骨神王/);
});
test('点旧场景的灯塔或潮池均可完整重放残局，走完才收取奖励',async()=>{
  for(const key of ['light','tide']){
    const h=app('beach',key);
    const board=key==='light'?{game:key,safe:[0,5,10,15]}:{game:key,cards:[0,0,1,1,2,2,3,3,4,4]};
    h.island.journal.trips.find(t=>t.key===key).saved={id:'round-z',board};
    await h.send();
    for(let i=0;i<(key==='light'?4:10);i++)h.btn(key==='light'?'第'+(i+1)+'层第1格':'贝壳 '+(i+1)).click();
    h.btn('领取奖励').click();assert.equal(h.payload().round,'round-z');
    assert.equal(h.payload().moves.length,key==='light'?4:10);
    await h.submit(true,{won:true,rewards:['12081']});assert.match(h.byId('hint').textContent,/汪汪鱼/);
  }
});

test('码头和海滩补给 · 取消不扣款，确认锁定场景和单价，重试用同一张收据，核对回包金额',async()=>{
  for(const scene of ['matou','beach']){
    const h=app(scene,'supplies');await h.send();
    assert.match(h.byId('title').textContent,/路易88/);
    const label='购买潜力谷，200盒币';
    assert.ok(h.btn('购买爆炸冰激凌，200盒币'));
    const stale=h.btn(label);stale.click();h.btn('再想想').click();stale.onclick();assert.equal(h.requests.length,1);
    h.btn(label).click();h.btn('确定').click();
    const sent=h.payload();
    assert.deepEqual(sent,{action:'resupply',item:'12074',scene,server:1,unitPrice:200,quantity:1,requestId:sent.requestId});
    h.pending.shift().reject(Error('补给收据中断'));await new Promise(r=>setImmediate(r));
    h.btn('核对收据').click();assert.deepEqual(h.payload(),sent);
    await h.send({...sent,changed:true,coins:-200},{replayed:true,profile:{...h.data.profile,coins:500,revision:5}});
    assert.equal(h.adopted.length,1);assert.match(h.byId('hint').textContent,/已查到收据.*潜力谷.*500/);
    h.btn(label).click();h.btn('确定').click();await h.submit(true,{coins:200});
    assert.equal(h.adopted.length,1);assert.match(h.byId('hint').textContent,/没有核对上/);
  }
  const away=app('3','supplies');await away.send();assert.equal(away.btn('购买潜力谷，200盒币'),undefined);
  const view=app('beach','guide');await view.send();view.btn('探险补给').click();
  assert.ok(view.btn('购买潜力谷，200盒币'));
});

test('海滩的章鱼宝藏不耗碎片，只认当前待领航次；已获永久帽仍能开箱',async()=>{
  const h=app('beach','chest'),seaChest={departure:1834000000000,server:7,potion:0};
  Object.assign(h.island.journal,{seaChest,opened:true});
  await h.send();assert.ok(!h.btn('开启宝箱'));
  h.btn('领取海上宝藏').click();h.btn('再想想').click();assert.equal(h.requests.length,1);
  h.btn('领取海上宝藏').click();h.btn('确定').click();
  const body=h.payload();
  assert.deepEqual(body,{action:'seaChest',server:7,departure:seaChest.departure,requestId:body.requestId});
  h.island.journal.seaChest=null;await h.submit(true,{gems:['琥珀','樱桃石'],rewards:['12127']});
  assert.equal(h.btn('领取海上宝藏'),undefined);
  const x=app('stonehenge','chest');x.island.journal.seaChest=seaChest;await x.send();
  assert.equal(x.btn('领取海上宝藏'),undefined);
});

test('求救信只带到码头；接取、按缺口分批确认、断线核对和谢礼后的支援',async()=>{
  const rescue={status:'available',goal:3,station:0,reward:{coins:300,honor:10,bombs:1},
    donations:['12125','12126','12127'].map(id=>({id,quantity:4,delivered:0}))};
  const a=app('1','rescueLetter',{rescue});await a.send();
  assert.equal(a.btn('接受任务'),undefined);a.btn('我不怕，去恐龙岛').click();
  assert.equal(a.messages[0].destination,'matou');assert.equal(a.messages[0].rule,'island-aid');
  const h=app('beach','vortex',{rescue});await h.send();h.btn('去接任务').click();
  h.btn('接受任务').click();assert.equal(h.payload().action,'rescueStart');
  rescue.status='active';await h.submit(true);h.btn('海底漩涡').click();
  h.btn('投入填海石 3 份').click();h.btn('再想想').click();assert.equal(h.requests.length,2);
  h.btn('投入填海石 3 份').click();h.btn('确定').click();
  const body=h.payload();
  assert.deepEqual(body,{action:'rescueDrop',server:h.owner.server,item:'12125',quantity:3,previous:0,requestId:body.requestId});
  h.pending.shift().reject(new Error('丢包'));await new Promise(r=>setImmediate(r));
  h.btn('核对收据').click();assert.deepEqual(h.payload(),body);
  Object.assign(rescue.donations[0],{quantity:1,delivered:3});rescue.donations[1].delivered=2;
  await h.send({...body,changed:true},{replayed:true});
  assert.match(h.byId('hint').textContent,/核对上次投料/);assert.equal(h.btn('投入填海石 1 份'),undefined);
  h.btn('投入回天石 1 份').click();h.btn('确定').click();
  assert.equal(h.payload().quantity,1);assert.equal(h.payload().previous,2);
  for(const row of rescue.donations)row.delivered=3;
  rescue.status='ready';await h.submit(true);
  h.btn('找闪电又又').click();h.btn('领取谢礼').click();assert.equal(h.payload().action,'rescueClaim');
  rescue.status='claimed';await h.submit(true,{reward:rescue.reward});
  assert.equal(h.btn('领取谢礼'),undefined);assert.match(h.byId('hint').textContent,/300.*10.*香蕉炸弹/);
  h.btn('海底漩涡').click();h.btn('支援填海石 1 份').click();h.btn('确定').click();assert.equal(h.payload().previous,3);
});

test('白蚁窝 · 五彩环借工具只在该步出现，不替玩家买货或完成任务',async()=>{
  for(const step of [2,3,4]){
    const h=app('termitarium','shop');h.data.profile.summerStories={rings:{step}};
    await h.send();assert.equal(!!h.btn('借清洁工具'),step===3);
    if(step===3){
      h.btn('借清洁工具').click();
      assert.equal(h.messages[0].rule,'summer');assert.equal(h.messages[0].destination,'tao');
      assert.equal(h.messages[0].target.scene,'termitarium');
    }
    assert.equal(h.requests.length,1);
  }
});

test('行囊一朵仙菇可查三种配方和采摘，复活弹窗写明两种材料，断线后核对原收据',async()=>{
  for(const [name,piece,other,first] of [['梁龙','12088','麻瓜','12106'],['雕齿兽','12089','食人花果','12105']]){
    const h=app('stonehenge','12107',{camp:first==='12106'?'konglong':'tuzhu'});await h.send();
    for(const label of ['梁龙','雕齿兽','陆行鲸','采摘'])assert.ok(h.btn(label));
    h.btn(name).click();h.btn('复活'+name).click();
    assert.ok(h.byId('list').children[0].textContent.includes(other+' × 1、仙菇 × 1'));
    h.btn('再想想').click();assert.equal(h.requests.length,1);
    h.btn('复活'+name).click();h.btn('确定').click();
    const body=h.payload();
    assert.deepEqual(body.needs,[first,'12107']);assert.equal(body.piece,piece);
    h.pending.shift().reject(Error('确认中断'));await new Promise(r=>setImmediate(r));
    h.btn('核对收据').click();assert.deepEqual(h.payload(),body);
    h.island.journal.fossils=fossils.map(f=>({...f,awakened:f.piece===piece}));
    await h.send({...body,changed:true,rewards:[piece]},{replayed:true});
    assert.equal(h.adopted.length,1);assert.match(h.byId('hint').textContent,/本次没有再扣材料/);
  }
});
test('仙菇不足不能继续，未唤醒或碎片不符不能显示成功',async()=>{
  const missing=app('stonehenge','12088',{camp:'konglong'});
  missing.island.items.find(i=>i.id==='12107').quantity=0;await missing.send();
  assert.ok(missing.btn('复活梁龙').disabled);assert.ok(missing.btn('魅影与仙菇'));
  for(const rewards of [['12088'],['12089'],['12088','12089']]){
    const h=app('stonehenge','12088',{camp:'konglong'});await h.send();
    h.btn('复活梁龙').click();h.btn('确定').click();
    if(rewards.length!==1||rewards[0]!=='12088')h.island.journal.fossils=fossils.map(f=>({...f,awakened:f.piece==='12088'}));
    await h.submit(true,{rewards});assert.equal(h.adopted.length,0);assert.match(h.byId('hint').textContent,/没有核对上/);
  }
});

test('采仙菇后的返程与龙嘴、恐龙岛、海滩的实际出口一致',async()=>{
  const h=app('mouth','fungus');await h.send();
  assert.ok(h.btn('采仙菇'));h.btn('探险罗盘').click();
  assert.match(h.byId('hint').textContent,/从龙嘴直接回恐龙岛，再经海滩去巨石阵/);
  const raw=(await import('node:fs')).readFileSync('public/legacy/local-scenes.js','utf8');
  const data=JSON.parse(raw.match(/const SCENES = (\{.*\});/)[1]);
  assert.equal(data.mouth.doors.dragonMouthO,'dinosaur');assert.equal(data.dinosaur.doors.dinosaurO,'beach');
  assert.equal(data.beach.doors.stonehenge,'stonehenge');
});

function boardForSide(scene,key,camp='konglong'){
  const h=app(scene,key,{camp});
  h.island.journal.fossils=fossils.map((f,i)=>({...f,camp:i<8?(i%2?'tuzhu':'konglong'):'',
    ticket:null,times:0,awakened:false}));
  return h;
}
test('阵营圆盘四张化石卡，任务与直接复活分开，接取、撤回和完成核对各自回执',async()=>{
  for(const [side,name,piece] of [['konglong','梁龙','12088'],['tuzhu','雕齿兽','12089']]){
    const h=boardForSide('stonehenge','tasks',side);await h.send();
    assert.equal(h.byId('list').children.length,4);
    assert.ok(!h.btn('陆行鲸复活任务'));assert.ok(!h.btn((name==='梁龙'?'雕齿兽':'梁龙')+'复活任务'));
    h.btn(name+'复活任务').click();h.btn('接任务').click();h.btn('再想想').click();
    assert.equal(h.requests.length,1);
    h.btn('接任务').click();h.btn('确定').click();
    const a=h.payload();
    assert.deepEqual(a,{action:'fossil-accept',piece,camp:side,server:1,requestId:a.requestId});
    const f=h.island.journal.fossils.find(row=>row.piece===piece);
    f.ticket=a.requestId;await h.submit(false);assert.match(h.byId('hint').textContent,/已接取/);
    assert.equal(h.adopted.length,0);h.btn('放下任务').click();h.btn('确定').click();
    assert.equal(h.payload().ticket,a.requestId);f.ticket=null;await h.submit(false);
    assert.ok(h.btn('接任务'));h.btn('接任务').click();h.btn('确定').click();
    f.ticket=h.payload().requestId;await h.submit(false);h.btn('复活'+name).click();h.btn('确定').click();
    assert.equal(h.payload().task,f.ticket);
    f.ticket=null;f.times=1;f.awakened=true;await h.submit(true,{finished:true,rewards:[piece]});
    assert.match(h.byId('hint').textContent,/任务完成/);assert.match(h.byId('title').textContent,/1 \/ 4/);
    assert.equal(h.adopted.length,1);
  }
});
test('没有任务收据不展示成功，重试只核对旧单，收到已取消的最新状态不重开',async()=>{
  const h=boardForSide('stonehenge','12088');await h.send();h.btn('接任务').click();h.btn('确定').click();
  await h.submit(false);assert.match(h.byId('hint').textContent,/没有核对上/);
  const s=boardForSide('stonehenge','12088');await s.send();s.btn('接任务').click();s.btn('确定').click();
  const order=s.payload();
  s.pending.shift().reject(Error('中断'));await new Promise(r=>setImmediate(r));
  s.btn('核对收据').click();assert.deepEqual(s.payload(),order);
  await s.send({...order,changed:false},{replayed:true});assert.match(s.byId('hint').textContent,/没有进行中的任务/);
  assert.ok(s.btn('接任务'));assert.ok(!s.btn('放下任务'));
});
test('非本阵营、异场与未知归属只能看线索，已接任务换阵营后暂时保留',async()=>{
  for(const [scene,key] of [['mouth','12088'],['stonehenge','12089'],['stonehenge','12092']]){
    const h=boardForSide(scene,key);await h.send();assert.ok(!h.btn('接任务'));
  }
  const h=boardForSide('stonehenge','12089');h.island.journal.fossils[5].ticket='ongoing-order';await h.send();
  assert.ok(h.btn('复活雕齿兽').disabled);assert.match(h.byId('hint').textContent,/换回土著阵营/);
  assert.ok(!h.btn('放下任务'));
});

test('巨石阵按胜场显示一份战利品，点击确认才领取，保留旧双石并拒绝错配收据',async()=>{
  for(const [id,caption] of [['12110','巨蚊石'],['12111','古虾石'],['12079','土贝']]){
    const h=boardForSide('stonehenge','stones');
    h.island.journal.victory=true;h.island.journal.spoils={eventId:'one-fight',item:id};await h.send();
    assert.ok(!h.btn('领取双石'));
    h.btn('领取'+caption).click();h.btn('再想想').click();assert.equal(h.requests.length,1);
    h.btn('领取'+caption).click();h.btn('确定').click();
    const body=h.payload();assert.deepEqual(body,{action:'spoils',item:id,server:1,eventId:'one-fight',requestId:body.requestId});
    h.island.journal.victory=false;h.island.journal.spoils=null;
    await h.submit(true,{rewards:[id]});
    assert.equal(h.adopted.length,1);assert.match(h.byId('hint').textContent,/已拾取/);assert.ok(!h.btn('领取'+caption));
  }
  const old=app('stonehenge','stones');old.island.journal.victory=true;await old.send();
  old.btn('领取双石').click();old.btn('确定').click();assert.equal(old.payload().post,'stones');
  const stale=app('stonehenge','stones');stale.island.journal.victory=true;
  stale.island.journal.spoils={eventId:'same-fight',item:'12079'};await stale.send();
  stale.btn('领取土贝').click();stale.btn('确定').click();await stale.submit(true,{rewards:['12110']});
  assert.equal(stale.adopted.length,0);assert.match(stale.byId('hint').textContent,/没有核对上/);
});

test('蚂蚁商城 · 弹药单列，先确认再扣，重发不换单，拒绝不匹配的实收',async()=>{
 const ammo=[{id:'12112',name:'火球',unitPrice:5,quantity:1,weapon:'fireball'},
  {id:'12113',name:'冰弹',unitPrice:5,quantity:0,weapon:'icebomb'}];
 const h=app('termitarium','shop',{ammo});await h.send();
 h.btn('巨蚊兽弹药').click();h.btn('买 10 发').click();h.btn('再想想').click();assert.equal(h.requests.length,1);
 h.btn('买 10 发').click();const ok=h.btn('确定');ok.click();ok.click();assert.equal(h.requests.length,2);
 const body=h.payload();
 assert.deepEqual(body,{action:'ant-ammo',item:'12112',quantity:10,scene:'termitarium',
  unitPrice:5,server:h.owner.server,requestId:body.requestId});
 await h.submit(true,{weapon:'icebomb',coins:-50});
 assert.ok(h.btn('核对收据'));h.btn('核对收据').click();assert.deepEqual(h.payload(),body);
 await h.submit(true,{weapon:'fireball',coins:-5});h.btn('核对收据').click();assert.deepEqual(h.payload(),body);
 h.data.profile.coins=650;ammo[0].quantity=11;
 await h.send({...body,changed:true,weapon:'fireball',coins:-50},{replayed:true});
 assert.match(h.byId('hint').textContent,/未重复购买.*火球.*10.*650/);
 h.btn('返回蚂蚁商城').click();assert.ok(h.btn('买 1'));
 const other=app('beach','supplies',{ammo});await other.send();
 assert.equal(other.btn('巨蚊兽弹药'),undefined);assert.equal(other.btn('买 10 发'),undefined);
 const poor=app('termitarium','ammo',{ammo});poor.data.profile.coins=4;await poor.send();
 assert.ok(poor.btn('买 1 发').disabled);assert.ok(poor.btn('买 10 发').disabled);
});
