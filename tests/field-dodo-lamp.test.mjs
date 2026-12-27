import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createStore} from '../server/store.mjs';
import {INTERACTION_SOURCES} from '../server/station-interaction-store.mjs';
import {craftCatalog} from '../server/craft-catalog.mjs';

const bird={scene:'stonehenge',site:'island-dodo',label:'渡渡鸟',x:383,y:454,
  action:'tease',actionLabel:'逗一下',id:'71000012',name:'劣等药材',line:55};
const lamp={scene:'nongshe',site:'cottage-lamp',label:'南瓜灯',x:733,y:303,
  action:'bless',actionLabel:'祝福',id:'71000022',name:'小菇灯笼',line:62};
function world(t,time=Date.UTC(2026,6,11,2)){
  let here;
  const store=createStore({filename:':memory:',now:()=>time,
    getLiveActor:(a,c)=>here?.account===a&&here.sessionId===c?.sessionId?here:null});
  t.after(()=>store.close());
  const {account}=store.createUser({name:'寻材小盒',passwordHash:'scrypt$field-test'});
  const ctx=store.createSession(account);
  const read=()=>store.getStationInteractions(account).station;
  const send=body=>store.stationInteractionAction(account,body);
  function go(scene,x,y,server=1){
    here={account,scene,server,sessionId:ctx.sessionId};
    store.savePosition(account,{scene,x,y,server,visitOwner:''});
  }
  function visit({scene,site,label,x,y,action,actionLabel,id:materialId,name,line}){
    go(scene,x,y);
    const {finds,rules}=read(),targetId=site+'-'+action;
    const spot=finds.find(f=>f.id===targetId);
    assert.equal(spot.label,label);assert.equal(spot.actionLabel,actionLabel);
    assert.equal(spot.source,'play/xmls/item/itemList.xml:'+line);
    assert.deepEqual(spot.position,{x,y});
    assert.deepEqual(spot.material,{id:materialId,name,quantity:1});
    assert.deepEqual(INTERACTION_SOURCES.filter(s=>s.scene===scene&&s.label===label),
      [{scene,label,actionLabel,materialId}]);
    return {targetId,action,requestId:randomUUID(),version:rules.version};
  }
  return {store,account,ctx,read,send,go,visit,tick:n=>time+=n};
}

test('渡渡鸟与南瓜灯可直接互动，公民材料独立入包，复活、夏令营和派对进度保持原样',t=>{
  const {store,account:a,ctx,send,go,visit}=world(t);
  const camp=()=>store.getJurassic(a,ctx).jurassic;
  go('1',500,350);
  const {ticket,year}=camp();
  store.jurassicAction(a,{action:'join',owner:a,scene:'1',server:1,year,ticket,
    requestId:randomUUID(),school:'fern',confirmed:true},ctx);
  const previous=camp();
  const fossil=()=>store.getIsland(a,ctx).island.journal.fossils.find(f=>f.piece==='12085');
  const party=()=>store.getGhostParty(a,ctx).party;
  let first;
  for(const entry of [bird,lamp]){
    const {id,name}=entry,body=visit(entry);
    const status=entry===bird?fossil:party,before=status();
    if(entry===bird)assert.equal(before.awakened,false);
    else assert.equal(before.days,0);
    const p=store.getProfile(a),r=send(body);
    assert.equal(r.replayed,false);assert.equal(r.receipt.mission.changed,false);
    p.inventory.items.push([name,id,3]);p.revision++;
    assert.deepEqual(store.getProfile(a),p);
    assert.deepEqual(status(),before);
    assert.ok(!craftCatalog().recipes.some(row=>row.materials.some(m=>m.id===id)));
    first??=body;
  }
  go('1',500,350,2);
  const retry=send(first);
  assert.equal(retry.replayed,true);assert.equal(retry.station.dailyUsed,2);
  assert.equal(retry.profile.server,2);assert.equal(retry.profile.scene,'1');
  assert.deepEqual(camp().mine,previous.mine);assert.deepEqual(camp().team,previous.team);
});

test('小狗与渡渡鸟各自冷却，南瓜灯共用第 20 次，UTC 换日后只重置次数',t=>{
  const {visit,go,send,read,tick}=world(t,Date.UTC(2026,6,11,23,42));
  go('1',765,345);
  const dog={targetId:'station-dog-tease',action:'tease',version:read().rules.version};
  for(let i=0;i<18;i++){
    if(i)tick(60000);
    send({...dog,requestId:randomUUID()});
  }
  const dodo=visit(bird);
  assert.equal(send(dodo).station.dailyUsed,19);
  tick(59000);
  const light=visit(lamp);
  assert.equal(send(light).station.dailyUsed,20);
  go('7',812,365);
  const bottle={targetId:'wetland-bless',action:'bless',version:read().rules.version,requestId:randomUUID()};
  assert.throws(()=>send(bottle),{code:'STATION_DAILY_LIMIT'});
  const another=visit(bird);
  tick(999);
  assert.throws(()=>send(another),{code:'STATION_COOLDOWN'});
  tick(1);
  assert.equal(read().dailyUsed,0);
  assert.equal(send(another).station.dailyUsed,1);
  const next=visit(lamp);
  assert.equal(send(light).replayed,true);
  assert.throws(()=>send(next),{code:'STATION_COOLDOWN'});
  assert.throws(()=>send({...next,requestId:dodo.requestId}),{code:'STATION_REQUEST_CONFLICT'});
  tick(59000);
  assert.equal(send(next).station.dailyUsed,2);
});
