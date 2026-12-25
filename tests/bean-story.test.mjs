import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createStore} from '../server/store.mjs';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';
import {layout,clawX,STEPS} from '../public/legacy/canvas/arcade/board.mjs';

const field={action:'field',plots:[1,5]},picnic={action:'picnic',bag:'rose'};
const paint=(spot,tool)=>({action:'paint',spot,tool});
const makeup=[paint('left','rouge'),paint('moon','star'),paint('head','crown'),paint('sun','star'),paint('right','rouge')];
const comfort={action:'comfort',gift:'cloth'};
function story(t,opts={}){
  const x=sceneActivity(t,opts),a=x.player('迷糊兔','oasis'),{store,db}=x;
  const read=()=>store.getBeanStory(a.account,a.context).bean;
  const form=fields=>({...fields,ticket:read().ticket,requestId:randomUUID()});
  const act=body=>store.beanStoryAction(a.account,body,a.context);
  const enter=scene=>{a.visit(scene);if(scene==='garage')x.actors.get(a.account).owner=a.account;};
  function park(){
    enter('oasis');act(form(field));
    enter('5');act(form(picnic));enter('2');
  }
  function hall(){
    park();for(const brush of makeup)act(form(brush));enter('gamehall');
  }
  const shot=(miss=false)=>{
    const {round}=store.getArcade(a.account,a.context).arcade;
    return {action:'grab',requestId:randomUUID(),round,aim:miss?STEPS/2:(layout(round)[0].x-clawX(0))/4};
  };
  const grab=cmd=>store.arcadeAction(a.account,cmd,a.context);
  const sheet=()=>store.getDreamMap(a.account,a.context).dreamMap;
  const riddle=(step,choice)=>({action:'bean',ticket:sheet().ticket,step,choice,requestId:randomUUID()});
  const map=body=>store.dreamMapAction(a.account,body,a.context);
  const count=()=>db.prepare('SELECT COUNT(*) n FROM bean_story WHERE account=?').get(a.account).n;
  return {...x,a,read,form,act,enter,park,hall,shot,grab,sheet,riddle,map,count};
}

test('迷糊豆 · 场景、跟随房间、归属、会话、次序和画的位置逐一检查',t=>{
  let updating=false;
  const {read,form,act,enter,actors,a,count}=story(t,{isDeploymentDraining:()=>updating});
  const first=form(field),actor=actors.get(a.account);
  for(const [name,value] of [['server',2],['owner',a.account],['teamId',1],['sessionId','left'],['scene','2']]){
    const prev=actor[name];actor[name]=value;assert.throws(()=>act(first),{code:'BEAN_ROOM'});actor[name]=prev;
  }
  for(const b of [{...first,key:1},{...first,plots:[5,1]},{...first,plots:[1,1]},{...first,plots:['1',5]},
    {...first,action:'claw'},{...first,requestId:'x'},form(paint('__proto__','star')),form({...comfort,keys:1})])
    assert.throws(()=>act(b),{code:'BEAN_FORM'});
  assert.throws(()=>act(form(picnic)),{code:'BEAN_STEP'});
  assert.throws(()=>act(form({...field,plots:[0,5]})),{code:'BEAN_FIELD'});
  updating=true;assert.throws(()=>act(first),{code:'BEAN_PAUSE'});updating=false;
  assert.equal(count(),0);assert.equal(read().revision,0);
  assert.equal(act(first).bean.step,1);assert.equal(act(first).replayed,true);
  assert.throws(()=>act({...first,plots:[0,1]}),{code:'BEAN_CONFLICT'});
  assert.throws(()=>act(form(picnic)),{code:'BEAN_STEP'});
  const prev=form(picnic);enter('5');assert.throws(()=>act(prev),{code:'BEAN_STALE'});
  assert.throws(()=>act(form({...picnic,bag:'green'})),{code:'BEAN_BAG'});
  act(form(picnic));enter('2');
  assert.throws(()=>act(form(paint('left','star'))),{code:'BEAN_PAINT'});
  const stale=form(makeup[1]);act(form(makeup[0]));
  assert.throws(()=>act(stale),{code:'BEAN_STALE'});
  assert.throws(()=>act(form(makeup[0])),{code:'BEAN_PAINT'});
  assert.deepEqual(read().marks,['left']);assert.equal(read().step,2);assert.equal(count(),3);
});

test('夹娃娃只接受新的落爪，空爪也能跟去看大眼小鬼，停服重开保留金钥匙',t=>{
  const {enter,read,form,act,a,grab,shot,hall,sheet,count,filename,actors}=story(t);
  enter('gamehall');const prev=shot();grab(prev);hall();
  assert.equal(grab(prev).replayed,true);assert.equal(read().step,3);
  assert.throws(()=>act(form(comfort)),{code:'BEAN_STEP'});
  const start=a.profile(),cmd=shot(true),result=grab(cmd);
  assert.equal(result.arcade.followRabbit,true);assert.equal(result.receipt.caught,null);
  assert.equal(grab(cmd).replayed,true);assert.deepEqual(read().claw,{caught:null});
  assert.throws(()=>act(form({...comfort,gift:'horn'})),{code:'BEAN_GIFT'});
  const done=form(comfort),settled=act(done);
  assert.equal(settled.receipt.key,1);assert.equal(settled.bean.keys,1);
  assert.equal(settled.bean.step,5);assert.equal(settled.bean.claimed,true);
  assert.equal(act(done).replayed,true);assert.equal(grab(cmd).arcade.followRabbit,undefined);
  assert.throws(()=>act(form(comfort)),{code:'BEAN_STEP'});
  assert.equal(count(),9);assert.deepEqual(a.profile(),start);
  const reopened=createStore({filename,getLiveActor:account=>actors.get(account)});
  try{
    assert.equal(reopened.beanKey,undefined);assert.equal(reopened.onClaw,undefined);
    const again=reopened.beanStoryAction(a.account,done,a.context);
    assert.equal(again.replayed,true);assert.deepEqual(again.bean,settled.bean);
    enter('4');assert.equal(sheet().keys,1);assert.equal(sheet().beanStep,3);
    assert.equal(reopened.getDreamMap(a.account,a.context).dreamMap.keys,1);
  }finally{reopened.close();}
});

test('落爪和派奖与原机器同一笔提交，安慰收据失败也不提前发钥匙',t=>{
  const {a,db,hall,shot,grab,read,act,form,count,enter,sheet}=story(t);
  hall();const cmd=shot(),before=a.profile();
  db.exec("CREATE TRIGGER reject_claw BEFORE INSERT ON arcade_receipts BEGIN SELECT RAISE(ABORT,'offline claw'); END");
  assert.throws(()=>grab(cmd),/offline claw/);assert.deepEqual(a.profile(),before);
  assert.equal(count(),7);assert.equal(read().step,3);assert.equal(shot().round,cmd.round);
  db.exec('DROP TRIGGER reject_claw');
  const play=grab(cmd);assert.ok(play.receipt.changed);assert.equal(read().claw.caught,play.receipt.caught);
  const fresh=grab(shot());assert.equal(read().claw.caught,play.receipt.caught);
  assert.equal(fresh.arcade.followRabbit,true);assert.equal(count(),8);
  db.exec("CREATE TRIGGER reject_finish BEFORE INSERT ON bean_story BEGIN SELECT RAISE(ABORT,'offline key'); END");
  const finish=form(comfort);assert.throws(()=>act(finish),/offline key/);
  assert.equal(read().keys,0);assert.equal(count(),8);
  enter('4');assert.equal(sheet().beanStep,0);db.exec('DROP TRIGGER reject_finish');enter('gamehall');
  assert.equal(act(finish).receipt.key,1);assert.equal(count(),9);
});

test('简版做到一半再完成完整故事，旧表单作废，真实金箱守住原有碎片和开箱权限',t=>{
  const {a,store,tick,now,enter,read,sheet,riddle,map,form,act,shot,grab,hall}=story(t);
  enter('garage');const garage=b=>store.garageAction(a.account,b,a.context);
  const car=garage({action:'claimStarter'}).garage.cars[0].instanceId;
  garage({action:'buySupply',kind:'energy',quantity:8});
  for(let turn=0;turn<3;turn++){
    enter('garage');
    for(let i=0;i<(turn===0?6:7);i++){
      const previousRaceId=store.getGarage(a.account).garage.race?.raceId??null;
      const r=garage({action:'startChallenge',opponent:'fanbupa',instanceId:car,previousRaceId}).race;
      tick(Math.max(0,r.readyAt-now()));garage({action:'finishRace',raceId:r.raceId});
    }
    enter('4');const replace=sheet().map?.id??null;
    map({action:'sew',requestId:randomUUID(),ticket:sheet().ticket,replace});
  }
  const mapId=sheet().map.id;assert.equal(sheet().map.tier,'gold');
  map({action:'seek',requestId:randomUUID(),ticket:sheet().ticket,mapId});
  map(riddle(0,'paw'));map(riddle(1,'moon'));const old=riddle(2,'bridge'),before=sheet();
  hall();grab(shot(true));const cmd=form(comfort);act(cmd);enter('4');
  assert.equal(sheet().keys,1);assert.deepEqual(sheet().map,before.map);assert.equal(sheet().attempts,before.attempts);
  assert.equal(sheet().pieces,before.pieces);assert.throws(()=>map(old),{code:'DREAM_MAP_STALE'});
  const open={action:'open',ticket:sheet().ticket,requestId:randomUUID(),method:'key',mapId};
  const coins=a.profile().coins;assert.equal(map(open).receipt.keySpent,1);assert.equal(map(open).replayed,true);
  assert.equal(sheet().keys,0);assert.equal(a.profile().coins,coins+120);enter('gamehall');
  assert.equal(act(cmd).replayed,true);assert.equal(read().keys,0);assert.equal(read().claimed,true);
});

test('旧谜题已领奖和已用完钥匙的存档都可读新剧情，不会再发',t=>{
  for(const spent of [false,true]){
    const {db,a,enter,map,sheet,riddle,read,hall,grab,shot,act,form}=story(t);
    enter('4');['paw','moon','bridge'].forEach((v,i)=>map(riddle(i,v)));
    if(spent)db.prepare("UPDATE dream_maps SET data=json_set(data,'$.keys',0) WHERE account=?").run(a.account);
    const old=sheet();hall();grab(shot());const done=act(form(comfort));
    assert.equal(done.receipt.key,0);assert.equal(read().claimed,true);assert.equal(read().step,5);
    enter('4');assert.deepEqual(sheet(),old);
  }
});

test('迷糊豆 HTTP · 本人可读，重送只记一次，换角色、过期和不相关提交无效',async t=>{
  const x=story(t),{a,form}=x,request=await activityApi(t,x);
  assert.equal((await request(null,'bean-story')).status,401);
  const shown=await request(a,'bean-story');assert.equal(shown.status,200);assert.equal(shown.bean.step,0);
  const cmd=form(field),path='bean-story/action';
  assert.equal((await request(a,path,cmd,'https://elsewhere.invalid')).status,403);
  const b=x.player('菠菜同桌','oasis');
  assert.equal((await request(b,path,cmd)).status,409);
  const pair=await Promise.all([request(a,path,cmd),request(a,path,cmd)]);
  assert.deepEqual(pair.map(r=>r.status),[200,200]);assert.equal(pair.filter(r=>r.replayed).length,1);
  assert.equal((await request(b,'bean-story')).bean.step,0);
  assert.equal((await request(a,path,{...cmd,requestId:randomUUID()})).status,409);
  assert.equal((await request(a,path,{...cmd,action:'grant'})).status,400);
  assert.equal(x.count(),1);
});
