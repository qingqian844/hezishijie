import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {sceneActivity} from './helpers/scene-activity.mjs';
import counter from './helpers/scene-counter.cjs';

function fixture(t){
 const x=sceneActivity(t),{store}=x,p=x.player('小草莓','4'),{account:a,context:ctx}=p;
 const open=(name='wishing-light')=>counter(name,'4','',{},p.profile());
 const get=()=>store.getCupid(a,ctx);
 const send=b=>store.cupidAction(a,typeof b==='string'?
  {action:b,requestId:randomUUID(),confirmed:true,ticket:get().cupid.ticket}:b,ctx);
 function gather(){
  send('lightStart');p.visit('midao');store.yinweiMissionAction(a,{action:'guard',missionId:1});
  const act=cmd=>store.kuntaAction(a,{requestId:randomUUID(),...cmd},ctx).kunta;
  let k=act({action:'enroll',expectedRevision:0});p.visit('boxSchool');
  for(let i=0;i<6;i++){
   k=act({action:'startLight',confirmed:true,scene:'boxSchool',server:1,expectedRevision:k.revision});
   while(k.expedition.status==='active'){
    x.tick(551);const b=k.expedition;
    k=act({action:'expeditionTurn',expeditionId:b.id,turn:b.turn,move:'attack'});
   }
   assert.equal(k.expedition.status,'won');
  }
  p.visit('4');
 }
 return {p,open,get,send,gather};
}
test('猪比特 · 先读路线再确认，快线已暂停，未登记隐卫也能去自家收获',async t=>{
 const {open,get,send}=fixture(t);
 const d=open();await d.reply(get());d.btn('开启放飞').click();d.btn('再想想').click();
 assert.equal(d.requests.length,1);d.btn('开启放飞').click();d.btn('确定').click();
 const req=d.requests.at(-1).body;assert.equal(req.action,'lightStart');await d.reply(send(req));
 assert.ok(d.btn('放飞一次').disabled);d.btn('去找宝宝').click();assert.ok(d.btn('盒子校园').disabled);
 assert.ok(d.btn('去密道当隐卫'));d.btn('去我的农场').click();
 assert.equal(d.messages[0].destination,'farm');assert.equal(d.messages[0].rule,'lantern');
 const old=open('cupid');await old.reply(get());assert.equal(old.btn('帮帮猪比特'),undefined);
 old.btn('去城东放飞').click();assert.equal(old.messages[0].destination,'east');
});
test('六地 · 登记后六个入口分开，导航不打怪，少十颗不准放飞',async t=>{
 const {open,get,gather}=fixture(t);gather();
 for(const [label,key] of [['盒子校园','boxSchool'],['迷幻沼泽','illusionSwamp'],['砂砾荒漠','gravelDesert'],
  ['发条星球','blackHole'],['深蓝海底','deepSea'],['侏罗森林','jurassicForest']]){
  const d=open();await d.reply(get());d.btn('去找宝宝').click();d.btn(label).click();
  assert.equal(d.messages[0].destination,key);assert.equal(d.messages[0].target.scene,'4');
  assert.equal(d.requests.length,1);
 }
 assert.equal(get().cupid.lights.babies,60);
});
test('亮瓶 · 放飞回包丢失与错数只核原单；种子、瓶色、剩余和重复必须对上',async t=>{
 const {open,get,send,gather}=fixture(t);gather();
 const ui=open();await ui.reply(get());
 ui.btn('放飞一次').click();ui.btn('再想想').click();assert.equal(ui.requests.length,1);
 ui.btn('放飞一次').click();const yes=ui.btn('确定');yes.click();yes.click();assert.equal(ui.requests.length,2);
 const first=ui.requests.at(-1).body;send(first);ui.pending.shift().reject(Error('中断'));await new Promise(r=>setImmediate(r));
 ui.btn('核对收据').click();assert.deepEqual(ui.requests.at(-1).body,first);await ui.reply(send(first));
 assert.match(ui.byId('hint').textContent,/已核对原收据/);assert.equal(get().cupid.lights.flights,1);
 ui.btn('放飞一次').click();ui.btn('确定').click();
 const next=ui.requests.at(-1).body,bad=structuredClone(send(next));bad.receipt.seeds[0].quantity=9;await ui.reply(bad);
 assert.match(ui.byId('hint').textContent,/没有核对上/);ui.btn('核对收据').click();
 assert.deepEqual(ui.requests.at(-1).body,next);await ui.reply(send(next));
 for(let i=2;i<6;i++)send('lightFly');
 for(const edit of [x=>x.last.flight--,x=>x.last.at=-1,x=>x.last.repeat=false,x=>x.last.seeds[0].id='22000002',
  x=>x.babies=5,x=>x.last.bottle=4,x=>x.lit=[2,2,1],x=>x.lit=[3,1,2],x=>x.gift=x.last]){
  const ui=open(),v=get();edit(v.cupid.lights);await ui.reply(v);assert.equal(ui.btn('领取礼包'),undefined);
 }
 const prize=open();await prize.reply(get());prize.btn('领取礼包').click();prize.btn('确定').click();
 const gift=prize.requests.at(-1).body;await prize.reply(send(gift));assert.equal(prize.btn('领取礼包'),undefined);
 assert.match(prize.byId('hint').textContent,/各 3 颗/);
 const saved=open();await saved.reply(get());assert.equal(saved.btn('领取礼包'),undefined);
 assert.equal(saved.adopted.length,0);
});
