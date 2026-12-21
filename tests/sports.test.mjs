import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';
import {fleaItemDescriptor} from '../server/flea-catalog.mjs';
import counter from './helpers/scene-counter.cjs';

function setup(t,opts){
  const game=sceneActivity(t,opts);
  const {store,db}=game;
  const read=p=>store.getSports(p.account,p.context);
  const join=(p,answers=[1,1,3])=>({action:'join',ticket:read(p).sports.ticket,answers,requestId:randomUUID()});
  const send=(p,body)=>store.sportsAction(p.account,body,p.context);
  const seed=(p,f)=>{
    const profile=p.profile();f(profile);
    db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(profile),p.account);
  };
  return {...game,read,join,send,seed};
}

test('四队报名 · 四队各答三题并预览，再确认才收帽，可定位、佩戴和跨服保留',async t=>{
  const g=setup(t),{player,store,read}=g;
  const api=await activityApi(t,g);
  const rows=[['长老','1',[2,3,0],'10248'],['米诺','4',[0,1,3],'10249'],
    ['菠菜','book',[3,2,1],'10247'],['奶泡','7',[1,0,2],'10250']];
  let first;
  for(const [name,scene,answers,id] of rows){
    const me=player('小盒'+name,scene),p=me.profile();
    first??=me;
    const ui=counter('sports',scene,'',{},p);
    const {sports,profile}=await api(me,'sports');
    assert.equal(sports.team,null);assert.equal(ui.requests[0].url,'/api/sports');
    await ui.reply({sports,profile});
    const press=label=>{const btn=ui.btn(label);assert.ok(btn,label);btn.click();};
    const take=()=>answers.forEach((n,i)=>press(sports.questions[i].choices[n]));
    const label='确认加入'+name+'队';
    if(scene==='1'){
      press('我要加入');take();const stale=ui.btn(label);press('暂不加入');
      stale.click();assert.equal(ui.requests.length,1);
    }
    press('我要加入');take();assert.equal(read(me).sports.team,null);
    const old=me.profile();const send=ui.btn(label);
    send.click();send.click();assert.equal(ui.requests.length,2);
    const cmd=ui.requests[1].body;
    assert.equal(ui.requests[1].url,'/api/sports/action');assert.ok(!('team' in cmd));
    const data=await api(me,'sports/action',cmd);assert.equal(data.status,200);assert.equal(data.sports.team,id);
    assert.equal(data.sports.teams.find(x=>x.id===id).count,1);assert.equal(data.receipt.changed,true);
    const found=data.profile.inventory.caps.at(-1);
    assert.deepEqual(found,[id,name+'队队帽',0,'Infinity','sports-v1']);
    assert.equal(fleaItemDescriptor('caps',found),null);
    assert.equal(data.profile.coins,old.coins);assert.deepEqual(data.profile.outfit,old.outfit);
    await ui.reply(data);assert.equal(ui.adopted.length,1);
    press('在背包查看队帽');assert.equal(ui.messages.at(-1).destination,id);
    assert.equal(ui.messages.at(-1).target.account,me.account);
    const again=await api(me,'sports/action',cmd);
    assert.equal(again.replayed,true);assert.deepEqual(again.profile,data.profile);
    assert.equal((await api(me,'sports/action',{...cmd,requestId:randomUUID()})).status,409);
    store.updateProfile(me.account,{outfit:{hat:id}});
    me.visit('1',3);assert.equal(me.profile().outfit.hat,id);assert.equal(read(me).sports.team,id);
    assert.equal(me.profile().inventory.caps.filter(row=>row[0]===id).length,1);
  }
  assert.deepEqual(read(first).sports.teams.map(x=>x.count),[1,1,1,1]);
  assert.ok(!JSON.stringify(read(first).sports.teams).includes(first.account));
});

test('分队 · 三选不同取最后一项，重答、上一题仅影响本页，不接收客户端队号或额外字段',async t=>{
  const {player,read,send,join}=setup(t);
  const p=player('蓝风','4'),before=read(p),q=before.sports.questions;
  const ui=counter('sports','4','',{},before.profile);await ui.reply(before);
  ui.btn('我要加入').click();ui.btn(q[0].choices[1]).click();ui.btn('上一题').click();
  [2,1,1].forEach((n,i)=>ui.btn(q[i].choices[n]).click());
  assert.ok(ui.btn('确认加入菠菜队'));
  ui.btn('重新答题').click();[1,1,2].forEach((n,i)=>ui.btn(q[i].choices[n]).click());
  assert.ok(ui.btn('确认加入奶泡队'));assert.equal(ui.requests.length,1);
  const req=join(p,[2,1,1]);
  for(const patch of [{team:'10249'},{count:10},{action:'win'},...[[1],[null,1,2],[1,2,'3'],[4,0,0],[-1,0,1],[1,0,1,2],['1','2','3'],1].map(answers=>({answers}))])
    assert.throws(()=>send(p,{...req,...patch}),{code:'SPORTS_FORM'});
  assert.equal(read(p).sports.team,null);
  assert.equal(send(p,req).sports.team,'10247');
  assert.throws(()=>send(p,{...req,answers:[3,2,1]}),{code:'SPORTS_JOINED'});
});
test('报名 · 不混淆玩家、站台和位置；缺少空间、重启前均不吞报名，已有同型帽不重复发',async t=>{
  let paused=false;
  const {player,read,send,seed,join,actors}=setup(t,{isDeploymentDraining:()=>paused});
  const a=player('梅子','4'),b=player('长风','4');
  const cmd=join(a,[0,1,3]);
  assert.throws(()=>send(b,cmd),{code:'SPORTS_STALE'});
  a.visit('1');assert.throws(()=>send(a,cmd),{code:'SPORTS_STALE'});
  a.visit('4',3);assert.throws(()=>send(a,cmd),{code:'SPORTS_STALE'});
  actors.get(a.account).scene='1';assert.throws(()=>read(a),{code:'SPORTS_ROOM'});a.visit('4');
  paused=true;assert.throws(()=>send(a,cmd),{code:'SPORTS_PAUSE'});paused=false;
  const saved=a.profile().inventory.caps;
  seed(a,p=>{p.inventory.caps=Array(10000).fill(['old','旧帽',0,'Infinity']);});
  assert.throws(()=>send(a,cmd),{code:'SPORTS_FULL'});assert.equal(read(a).sports.team,null);
  seed(a,p=>{p.inventory.caps=[...saved,['10249','米诺队队帽',0,'Infinity']];});
  const before=a.profile();const r=send(a,cmd);
  assert.equal(r.receipt.changed,false);assert.deepEqual(a.profile(),before);
  assert.equal(r.sports.team,'10249');assert.equal(send(a,cmd).replayed,true);
});
test('报名 · 收据错配或切场后不展示队帽，不采用过时资料',async t=>{
  const {player,read,send,join}=setup(t);
  for(const skip of [true,false]){
    const a=player(skip?'梅西瓜':'梅子糖','1'),before=read(a);
    const ui=counter('sports','1','',{},structuredClone(before.profile));await ui.reply(before);
    ui.btn('我要加入').click();[0,1,3].forEach((n,i)=>ui.btn(before.sports.questions[i].choices[n]).click());
    ui.btn('确认加入米诺队').click();const data=send(a,ui.requests[1].body);
    if(skip){ui.root.parent.BoxScenes.current='7';ui.events['box:scenechanged']();}
    else data.receipt.team='10248';
    await ui.reply(data);
    assert.equal(ui.adopted.length,0);assert.equal(ui.btn('在背包查看队帽'),undefined);
  }
});
