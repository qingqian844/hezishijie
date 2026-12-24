import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';
import {createStore} from '../server/store.mjs';

const start=Date.parse('2012-12-20T00:00:00+08:00'),dayMs=86400000,end=start+21*dayMs;
function setup(t,time=start){
  const g=sceneActivity(t),{store,tick,now}=g,at=v=>tick(v-now());at(time);
  const p=g.player('小雪团','midao'),a=p.account;
  const get=()=>store.getKunta(a).kunta;
  const stars=()=>store.getWinterEggs(a,p.context).festival;
  const act=(body,ctx=p.context)=>store.kuntaAction(a,{requestId:randomUUID(),...body},ctx);
  const enter=()=>({action:'startSnowman',scene:'midao',server:p.profile().server,confirmed:true,
    day:stars().day,expectedRevision:get().revision,requestId:randomUUID()});
  const turn=(b,move='attack')=>({action:'expeditionTurn',move,requestId:randomUUID(),turn:b.turn,expeditionId:b.id});
  function finish(b=get().expedition,notice=()=>{}){
    let q;
    while(b.status==='active'){
      assert.ok(b.turn<60);tick(501);
      q=turn(b);notice(q);b=act(q).kunta.expedition;
    }
    return {last:q,receipt:b.receipt};
  }
  store.yinweiMissionAction(a,{action:'guard',missionId:1});
  act({action:'enroll',expectedRevision:0});
  return {...g,p,a,get,act,enter,finish,turn,stars,at};
}

test('雪人呆呆 · 赛季三周逐日首胜，按战报收星，换站或跨日查单不能重发',t=>{
  const {a,p,get,act,enter,finish,stars,at,store,db}=setup(t,start-1);
  assert.equal(get().snowman.season,null);
  assert.throws(()=>act(enter()),{code:'SNOWMAN_TIME'});
  const before=get();
  let collected=0,previous;
  for(let i=0;i<21;i++){
    at(start+i*dayMs);
    const d=get().snowman;
    assert.equal(d.season,2012);assert.equal(d.win,null);
    assert.equal(d.stars,collected);assert.equal(stars().stars,collected);
    assert.equal(store.getPublicKunta(a).snowman,undefined);
    const q=enter(),r=act(q),b=r.kunta.expedition;
    assert.equal(b.target.key,'event:snowman');assert.equal(b.rules.energy,0);assert.equal(b.winterDay,d.day);
    assert.ok(!b.card&&!b.bounty&&!b.dungeonSession&&!b.raid);
    assert.ok(act(q).replayed);assert.equal(stars().stars,collected);
    const {last,receipt:w}=finish(b);
    assert.equal(w.outcome,'won');assert.equal(w.xpAdded,0);assert.equal(w.first,false);
    assert.ok([0,1].includes(w.winter.amount));assert.equal(w.winter.battle,b.id);
    assert.equal(w.winter.item,'60032');assert.equal(w.winter.day,d.day);
    assert.deepEqual(w.winter,stars().snow.win);assert.deepEqual(w.winter,get().snowman.win);
    collected+=w.winter.amount;
    assert.equal(stars().stars,collected);assert.equal(stars().forge.earned,collected);
    assert.ok(!w.sports&&!w.cardUsed&&!w.material&&!w.bounty&&!w.fortune&&!w.mask);
    assert.ok(act(last).replayed);assert.ok(act(previous||last).replayed);
    assert.equal(stars().stars,collected);previous=last;
    p.visit('midao',20);assert.throws(()=>act(enter()),{code:'SNOWMAN_DONE'});p.visit('midao');
  }
  assert.equal(db.prepare('SELECT count(*) n FROM winter_snowmen').get().n,21);
  assert.equal(get().dojo.energy,before.dojo.energy);assert.deepEqual(get().explored,before.explored);
  assert.deepEqual(get().bag,before.bag);
  at(end);assert.equal(stars().stars,0);assert.equal(stars().snow.win,null);
  assert.throws(()=>act(enter()),{code:'SNOWMAN_TIME'});
  assert.equal(db.prepare('PRAGMA integrity_check').get().integrity_check,'ok');
});

test('雪人呆呆 · 离场、撤退、过期、失利和跨午夜都不记首胜，次日重读后还能挑战',t=>{
  const {p,act,enter,turn,get,stars,db,at}=setup(t);
  for(const status of ['scope-left','expired','abandoned','lost']){
    const b=act(enter()).kunta.expedition;
    if(status==='scope-left'){p.visit('midao',20);p.visit('midao');}
    if(status==='expired')at(b.expiresAt);
    if(status==='abandoned')act({action:'leaveExpedition',expeditionId:b.id});
    if(status==='lost'){
      db.prepare("UPDATE kunta_state SET data=json_set(data,'$.expedition.playerHp',1) WHERE account=?").run(p.account);
      act(turn(b));
    }
    const over=get().expedition;
    assert.equal(over.status,status);assert.equal(over.receipt.winter,undefined);
    assert.equal(stars().snow.win,null);assert.equal(stars().stars,0);
  }
  at(start+dayMs-501);
  const q=enter(),b=act(q).kunta.expedition;
  assert.equal(b.expiresAt,start+dayMs);
  at(start+dayMs);assert.equal(get().expedition.status,'expired');
  assert.throws(()=>act(turn(b)));assert.equal(stars().snow.win,null);
  assert.throws(()=>act({...enter(),day:q.day}),{code:'SNOWMAN_TIME'});
  assert.equal(act(enter()).kunta.expedition.status,'active');
});

test('雪人呆呆 · 在场身份、确认、旧日期、更新期间和并发请求由服务器检查',async t=>{
  const g=setup(t),{a,p,get,actors,enter,act,turn,tick,db,stars}=g;
  let draining=true;
  const api=await activityApi(t,g,{isDeploymentDraining:()=>draining}),post=b=>api(p,'kunta/action',b),q=enter();
  assert.equal((await api(null,'kunta/action',q)).status,401);
  assert.equal((await post(q)).status,503);draining=false;
  for(const bad of [{day:q.day-1},{day:'2'},{confirmed:false},{server:2},{scene:'9'},{expectedRevision:0},
    {stars:2},{winter:{amount:1}},{gate:3},{enemyHp:1},{item:'60032'}]){
    assert.ok([400,409].includes((await post({...q,...bad})).status));
  }
  assert.throws(()=>act(q,{}),{code:'EXPEDITION_PRESENCE'});
  const pair=async body=>{
    const r=await Promise.all([post(body),post(body)]);
    assert.deepEqual(r.map(x=>x.status),[200,200]);assert.deepEqual(r.map(x=>x.replayed).sort(),[false,true]);
    return r[0].kunta.expedition;
  };
  let b=await pair(q);
  for(const update of [{owner:'guest'},{teamId:1},{scene:'7'},{server:2},{sessionId:'wrong'}]){
    const live=actors.get(a),prev={...live};
    actors.set(a,{...live,...update});assert.throws(()=>act(turn(b)),{code:'EXPEDITION_PRESENCE'});
    actors.set(a,prev);assert.equal(get().expedition.turn,0);
  }
  while(b.status==='active'){
    assert.ok(b.turn<50);tick(501);b=await pair(turn(b,b.turn===0?'focus':b.turn===1?'defend':'attack'));
  }
  assert.equal(b.status,'won');assert.equal(db.prepare('SELECT count(*) n FROM winter_snowmen').get().n,1);
  assert.equal(stars().stars,b.receipt.winter.amount);
});

test('雪人呆呆 · 末击、星星、战报和请求收据整笔回退，重开后按原单查看',t=>{
  const g=setup(t),{a,db,act,enter,finish,get,stars,p}=g;
  act(enter());let last;
  for(const table of ['winter_snowmen','kunta_events','kunta_actions']){
    db.exec("CREATE TRIGGER offline BEFORE INSERT ON "+table+" BEGIN SELECT RAISE(ABORT,'winter-stop'); END");
    assert.throws(()=>last?act(last):finish(undefined,body=>{last=body;}),/winter-stop/);
    db.exec('DROP TRIGGER offline');
    assert.equal(get().expedition.status,'active');assert.equal(get().expedition.turn,last.turn);
    assert.equal(stars().snow.win,null);assert.equal(stars().stars,0);
  }
  assert.throws(()=>act({...last,amount:1}),{code:'KUNTA_FIELDS'});
  const r=act(last).kunta.expedition.receipt;
  const next=createStore({filename:g.filename,now:g.now,getLiveActor:id=>g.actors.get(id)});
  try{
    const out=next.kuntaAction(a,last,p.context);
    assert.ok(out.replayed);assert.deepEqual(out.kunta.expedition.receipt,r);
    assert.equal(next.getWinterEggs(a,p.context).festival.stars,r.winter.amount);
    assert.equal(next.winterSnow,undefined);
  }finally{next.close();}
  assert.equal(db.prepare('PRAGMA integrity_check').get().integrity_check,'ok');
});
