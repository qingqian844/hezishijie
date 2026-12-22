import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';
import {createStore} from '../server/store.mjs';
import counter from './helpers/scene-counter.cjs';

const day=86400000;
function east(t,options={}){
  const g=sceneActivity(t,options),{store,actors,player,db}=g;
  const a=player('小油菜','4'),b=player('玉米粒','4');
  const read=(p=a)=>store.getDreamTrial(p.account,p.context);
  const claim=(order=cmd(),p=a)=>store.dreamTrialAction(p.account,order,p.context);
  const cmd=(p=a)=>{
    const {day,slot,ticket}=read(p).trial;
    return {action:'claim',confirmed:true,requestId:randomUUID(),day,slot,ticket};
  };
  const home=(p,h=p)=>{
    p.visit('home');actors.get(p.account).owner=h.account;
    store.savePosition(p.account,{scene:'home',server:1,visitOwner:h.account});
  };
  const see=(p,h=p)=>store.getDream(p.account,h.account,p.context).dream;
  const plant=(p,height)=>{
    home(p);
    store.dreamAction(p.account,{action:'plant',confirmed:true,text:'开一家小店'},p.context);
    db.prepare("UPDATE dream_gardens SET data=json_set(data,'$.height',?) WHERE account=?").run(height,p.account);
  };
  const pop=(p,h=p,id=see(p,h).bubble.id)=>store.dreamAction(p.account,{action:'pop',owner:h.account,bubbleId:id},p.context);
  const rows=()=>['users','dream_trials','dream_gardens','dream_receipts'].map(table=>db.prepare('SELECT * FROM '+table+' ORDER BY rowid').all());
  return {...g,a,b,read,cmd,claim,home,plant,pop,see,rows};
}

test('八月密使 · 查看不开始，按北京时间连续三次领取 1、2、4 天，七天边界失效且无续期',t=>{
  const g=east(t),{a,b,read,claim,cmd,rows,tick,now}=g;
  const before=rows(),profile=a.profile();
  assert.equal(read().trial.start,null);assert.deepEqual(read().trial.days,[1,2,4]);
  tick(day*2);assert.deepEqual(rows(),before);
  const first=cmd();tick(first.day+day-now()-1);
  const result=claim(first),start=now();
  assert.equal(result.receipt.days,1);assert.equal(result.receipt.expiresAt,start+day);
  assert.equal(result.trial.available,false);assert.equal(result.trial.slot,0);
  assert.throws(()=>claim(),{code:'DREAM_TRIAL_TAKEN'});
  tick(1);const second=claim();assert.equal(second.receipt.from,start+day);
  assert.equal(second.receipt.expiresAt,start+3*day);
  tick(day);const third=claim();assert.equal(third.receipt.expiresAt,start+7*day);
  assert.deepEqual(third.trial.claims.map(c=>c.days),[1,2,4]);
  assert.equal(read(b).trial.expiresAt,null);assert.deepEqual(a.profile(),profile);
  tick(start+7*day-1-now());assert.equal(read().trial.active,true);assert.equal(read().trial.available,false);
  tick(1);assert.equal(read().trial.active,false);assert.equal(read().trial.slot,3);
  const check=rows(),replay=claim(first);
  assert.equal(replay.replayed,true);assert.deepEqual(replay.receipt,result.receipt);
  assert.equal(replay.trial.active,false);assert.deepEqual(rows(),check);
  assert.throws(()=>claim(first,b),{code:'DREAM_TRIAL_DAY'});
});

test('八月密使 · 同一单并发、跨用户和换站保护，重启后只读原单',async t=>{
  let pause=false;
  const g=east(t,{isDeploymentDraining:()=>pause}),{store,a,b,actors,cmd,claim,rows,db}=g;
  const req=await activityApi(t,g),order=cmd();
  const post=(body,p=a)=>req(p,'dream-trial/action',body);
  assert.equal((await req(null,'dream-trial')).status,401);
  assert.equal((await req(a,'dream-trial?owner=1')).status,400);
  assert.equal((await req(a,'dream-trial')).trial.available,true);
  assert.equal((await req(a,'dream-trial/action',order,'https://invalid.example')).status,403);
  const check=rows();
  for(const more of [{days:4},{active:true},{expiresAt:999},{slot:3},{itemId:'60021'},{account:a.account},{confirmed:false},{requestId:'x'}])
    assert.equal((await post({...order,...more})).status,400);
  assert.equal((await post(order,b)).code,'DREAM_TRIAL_STALE');
  const actor=actors.get(a.account);
  for(const change of [{scene:'1'},{server:2},{owner:b.account},{teamId:'1'},{sessionId:'other'}]){
    actors.set(a.account,{...actor,...change});
    assert.equal((await post(order)).code,'DREAM_TRIAL_ROOM');
  }
  actors.set(a.account,actor);pause=true;
  assert.equal((await post(order)).status,503);pause=false;
  db.exec("CREATE TRIGGER denyTrial BEFORE INSERT ON dream_trials BEGIN SELECT RAISE(ABORT,'trial write failure'); END");
  assert.throws(()=>claim(order),/trial write failure/);db.exec('DROP TRIGGER denyTrial');
  assert.deepEqual(rows(),check);
  const all=await Promise.all([post(order),post(order),post(order)]);
  assert.equal(all.filter(r=>r.status===200&&!r.replayed).length,1);
  assert.ok(all.every(r=>r.receipt.id===all[0].receipt.id&&r.trial.claims.length===1));
  assert.equal((await post({...order,slot:2})).code,'DREAM_TRIAL_CONFLICT');
  const same=rows(),reopen=createStore({filename:g.filename,now:g.now,getLiveActor:k=>g.actors.get(k)});
  try{
    const result=reopen.dreamTrialAction(a.account,order,a.context);
    assert.equal(result.replayed,true);assert.deepEqual(result.receipt,all[0].receipt);
  }finally{reopen.close();}
  assert.deepEqual(rows(),same);
  assert.equal(store.getDreamTrial(b.account,b.context).trial.claims.length,0);
});

test('八月密使 · 漏领第二天无补发，第三天从当时起算，隔天旧确认无效',t=>{
  const {read,claim,cmd,tick,now}=east(t);
  const old=cmd();tick(day);
  assert.throws(()=>claim(old),{code:'DREAM_TRIAL_DAY'});assert.equal(read().trial.start,null);
  const start=claim();tick(day);assert.equal(read().trial.active,false);const skipped=cmd();
  tick(day);assert.throws(()=>claim(skipped),{code:'DREAM_TRIAL_DAY'});
  const last=claim();assert.equal(last.receipt.from,now());assert.equal(last.trial.expiresAt,now()+4*day);
  assert.deepEqual(last.trial.claims.map(c=>c.slot),[0,2]);assert.equal(start.trial.start,last.trial.start);
  tick(6*day);assert.equal(read().trial.available,false);
});

test('密使加成 · 访客按本人体验领取，幼藤、果泡、生效边界和重读按实际收据',t=>{
  const {a,b,store,claim,plant,home,see,pop,tick,now}=east(t);
  store.respondFriend(a.account,store.requestFriend(b.account,a.account).request.id,'accept');
  const {expiresAt}=claim().trial;
  plant(a,0);plant(b,2000);tick(60000);
  const early=pop(a);assert.ok(early.dreamValueEarned>=5&&early.dreamValueEarned<=10);
  home(a,b);
  const id=see(a,b).bubble.id;
  assert.deepEqual(see(a,b).viewer.trial,{min:5,max:10,expiresAt});
  assert.equal(see(b).viewer.trial,undefined);
  const fruit=pop(a,b,id);
  assert.equal(fruit.fruit.trialUntil,expiresAt);assert.ok(fruit.dreamValueEarned>=5&&fruit.dreamValueEarned<=10);
  assert.equal(see(b).viewer.dreamValue,0);
  const plain=pop(b);assert.equal(plain.fruit.trialUntil,undefined);
  assert.ok(plain.dreamValueEarned>=1&&plain.dreamValueEarned<=5);
  tick(expiresAt-now()-1);assert.ok(see(a,b).viewer.trial);tick(1);
  assert.equal(see(a,b).viewer.trial,undefined);
  const replay=pop(a,b,id);assert.equal(replay.replayed,true);
  assert.deepEqual(replay.fruit,fruit.fruit);
  const ordinary=pop(a,b);
  assert.equal(ordinary.fruit.trialUntil,undefined);assert.ok(ordinary.dreamValueEarned<=5);
});

test('八月密使 · 取消不启动，重试原单，重复按钮失效，去小家只带本人的城东位置',async t=>{
  const {a,read,claim}=east(t),ui=counter('dream-trial','4','',{},a.profile());
  assert.equal(ui.requests[0].url,'/api/dream-trial');await ui.reply(read());
  const first=ui.btn('领取 1 天');first.click();ui.btn('再想想').click();assert.equal(ui.requests.length,1);
  first.click();assert.equal(ui.btn('确定'),undefined);
  ui.btn('领取 1 天').click();const yes=ui.btn('确定');yes.click();yes.click();
  assert.equal(ui.requests.length,2);const order=ui.requests[1].body;
  assert.equal(order.slot,0);claim(order);
  ui.pending.shift().reject(Error('断线'));await new Promise(resolve=>setImmediate(resolve));
  ui.btn('核对收据').click();assert.deepEqual(ui.requests[2].body,order);
  await ui.reply(claim(order));assert.match(ui.byId('hint').textContent,/原收据/);
  assert.equal(ui.btn('领取 1 天'),undefined);assert.equal(ui.adopted.length,0);
  ui.btn('回小家扎泡泡').click();
  assert.equal(ui.messages[0].rule,'dreamTrial');assert.equal(ui.messages[0].destination,'bubbles');
  assert.equal(ui.messages[0].target.account,a.account);
});

test('八月密使 · 跨日错单、期限变动、其他玩家状态和换房迟到响应均不显示领取成功',async t=>{
  for(const mode of ['day','dates','expiresAt','actor','order','late']){
    const {a,b,read,claim}=east(t),ui=counter('dream-trial','4','',{},a.profile());
    await ui.reply(read());ui.btn('领取 1 天').click();ui.btn('确定').click();
    const r=structuredClone(claim(ui.requests.at(-1).body));
    if(mode==='day')r.trial.day+=day;
    if(mode==='dates')r.trial.days[0]=5;
    if(mode==='expiresAt')r.receipt.expiresAt++;
    if(mode==='actor')r.trial.account=b.account;
    if(mode==='order')r.receipt.ticket='a'.repeat(32);
    if(mode==='late')ui.owner.scene='1';
    await ui.reply(r);assert.doesNotMatch(ui.byId('hint').textContent,/领取成功/);
    assert.equal(ui.adopted.length,0);assert.equal(ui.btn('回小家扎泡泡'),undefined);
  }
});
