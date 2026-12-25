import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import counter from './helpers/scene-counter.cjs';
import {createStore} from '../server/store.mjs';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';

import {solutions,solve} from './helpers/festival-solutions.mjs';

const names=['红枣','鲜肉','白菜','冬笋','猪蹄'];
function fixture(t){
  const x=sceneActivity(t),p=x.player('欢欢','newYearPlaza');
  const read=()=>x.store.getFestival(p.account,p.context);
  const act=body=>x.store.festivalAction(p.account,body,p.context);
  const cards=()=>read().festival.chapters;
  const cmd=(i=0,j=0)=>solve(cards()[i].steps[j],i,j);
  const hats=()=>read().festival.hats;
  function craft(i){
    const h=hats()[i];
    return {action:'craftHat',hatId:h.id,ticket:h.craft.ticket,requestId:randomUUID(),
      selection:i===5?[]:cards()[i].steps.filter(s=>s.reward).map(s=>s.ticket)};
  }
  function envoy(){
    p.visit('4');
    const {trial:{ticket,day,slot}}=x.store.getDreamTrial(p.account,p.context);
    x.store.dreamTrialAction(p.account,{action:'claim',day,slot,ticket,requestId:randomUUID(),confirmed:true},p.context);
    p.visit('newYearPlaza');
  }
  const claim=i=>({action:'claimHat',hatId:hats()[i].id,ticket:hats()[i].ticket,requestId:randomUUID()});
  const light=i=>{for(const j of solutions[i].keys())act(cmd(i,j));};
  return {...x,p,act,read,cmd,cards,hats,craft,claim,envoy,light};
}

test('绚丽大变身 · 五章年货记录分开核对，衣架和打造共用同一顶，不扣现有材料和钱包',t=>{
 const {p,cmd,act,read,hats,craft,claim,db,store:s}=fixture(t);
 const a=p.account,wallet=s.getBoxCrystals(a).boxCrystals;
 assert.equal(read().festival.envoyUntil,null);
 assert.equal(new Set(hats().flatMap(h=>[h.ticket,h.craft.ticket])).size,12);
 for(const [i,name] of names.entries()){
  const c=craft(i);
  for(const j of solutions[i].keys()){
   assert.equal(hats()[i].craft.status,'locked');
   assert.throws(()=>act(c),{code:'FESTIVAL_LOCKED'});act(cmd(i,j));
  }
  assert.equal(hats()[i].craft.status,'ready');
  const before=p.profile();
  assert.equal(before.inventory.items.filter(row=>row[0]===name).length,3);
  assert.throws(()=>act({...c,selection:craft((i+1)%5).selection}),{code:'FESTIVAL_STAMPS'});
  const old=claim(i),receipt=i===2?act(old):act(c);
  assert.equal(receipt.receipt.changed,true);
  assert.equal(hats()[i].status,'owned');assert.equal(hats()[i].craft.status,'owned');
  assert.equal(act(i===2?c:old).receipt.changed,false);
  assert.deepEqual(act(i===2?old:c).receipt,receipt.receipt);
  assert.equal(p.profile().inventory.caps.filter(row=>row[0]===c.hatId).length,1);
  assert.equal(p.profile().coins,before.coins);assert.deepEqual(p.profile().inventory.items,before.inventory.items);
  assert.equal(p.profile().revision,before.revision+1);
 }
 assert.equal(hats()[5].status,'ready');assert.equal(hats()[5].craft.status,'locked');
 assert.throws(()=>act(craft(5)),{code:'FESTIVAL_ENVOY'});
 assert.equal(act(claim(5)).receipt.changed,true);assert.equal(hats()[5].craft.status,'owned');
 assert.deepEqual(s.getBoxCrystals(a).boxCrystals,wallet);
 assert.equal(db.prepare('SELECT COUNT(*) c FROM festival_hats').get().c,6);
});
test('密使棉袄 · 一天体验能提前打造，过期票不补发，已入包的保留，重开同单可查',t=>{
 const {now,tick,act,read,hats,craft,envoy,claim}=fixture(t);
 const body=craft(5);
 assert.throws(()=>act(body),{code:'FESTIVAL_ENVOY'});
 envoy();assert.equal(hats()[5].status,'locked');assert.equal(hats()[5].craft.status,'ready');
 assert.throws(()=>act(claim(5)),{code:'FESTIVAL_LOCKED'});
 tick(read().festival.envoyUntil-now());assert.equal(read().festival.envoyUntil,null);
 assert.throws(()=>act(body),{code:'FESTIVAL_ENVOY'});
 const next=fixture(t);next.envoy();const b=next.craft(5),before=next.p.profile();
 const r=next.act(b);assert.ok(r.receipt.changed);assert.equal(r.receipt.hatId,'10359');
 next.tick(next.read().festival.envoyUntil-next.now());
 assert.equal(next.read().festival.envoyUntil,null);
 assert.equal(next.hats()[5].status,'owned');assert.equal(next.act(next.claim(5)).receipt.changed,false);
 assert.deepEqual(next.p.profile().inventory.items,before.inventory.items);
 const s=createStore({filename:next.filename,now:next.now,getLiveActor:(a,c)=>next.actors.get(a)?.sessionId===c.sessionId?next.actors.get(a):null});
 try{
  const res=s.festivalAction(next.p.account,b,next.p.context);
  assert.equal(res.replayed,true);assert.deepEqual(res.receipt,r.receipt);
  assert.equal(res.profile.inventory.caps.filter(row=>row[0]==='10359').length,1);
 }finally{s.close();}
});
test('打造盒帽 HTTP · 只接受同章记录，跨站和出场不放行，竞争与重试只改一次存档',async t=>{
 const x=fixture(t),{p,player,craft,act,claim,light,db}=x;
 const events=[],request=await activityApi(t,x,{onProfile:profile=>events.push(profile.revision)});
 const post=(b,who=p)=>request(who,'festival/action',b);
 const q=player('小照','newYearPlaza');
 light(1);const b=craft(1),a=b.selection;
 for(const patch of [{cost:0},{vip:true},{hatId:10361},{action:'claimHat'},{selection:null},{selection:a.slice(1)},
   {selection:[a[0],a[0],a[1]]},{selection:[0,1,2]},{requestId:'no'}]){
  assert.equal((await post({...b,...patch})).status,400);
 }
 assert.equal((await post(b,q)).status,409);assert.equal((await post({...b,ticket:claim(1).ticket})).status,409);
 p.visit('1');assert.equal((await post(b)).status,409);
 p.visit('newYearPlaza',20);assert.equal((await post(b)).status,409);
 p.visit('newYearPlaza');const before=p.profile();
 db.exec("CREATE TRIGGER stop_hat BEFORE INSERT ON festival_hats BEGIN SELECT RAISE(ABORT,'craft-write');END;");
 assert.throws(()=>act(b),/craft-write/);assert.deepEqual(p.profile(),before);
 db.exec('DROP TRIGGER stop_hat');
 const pair=await Promise.all([post(b),post(b)]);
 assert.deepEqual(pair.map(r=>r.replayed).sort(),[false,true]);
 assert.equal((await post({...b,selection:[...a].reverse()})).status,409);
 assert.equal((await post({...claim(1),requestId:b.requestId})).status,409);
 assert.equal(p.profile().revision,before.revision+1);assert.deepEqual(events,[p.profile().revision]);
 light(2);
 const mixed=await Promise.all([post(craft(2)),post(claim(2))]);
 assert.ok(mixed.every(r=>r.status===200));assert.equal(mixed.filter(r=>r.receipt.changed).length,1);
 assert.equal(p.profile().inventory.caps.filter(row=>row[0]==='10362').length,1);assert.equal(events.length,2);
});
test('绚丽大变身 · 历史帽、满包与已领记录，不能趁重试另造一顶',t=>{
 const {p,db,hats,craft,light,act}=fixture(t);
 light(0);const b=craft(0),old=p.profile().inventory.caps;
 const set=caps=>db.prepare("UPDATE users SET profile=json_set(profile,'$.inventory.caps',json(?)) WHERE account=?")
   .run(JSON.stringify(caps),p.account);
 set([...old,['10360','小小鞭炮',0,'Infinity']]);assert.equal(hats()[0].craft.status,'owned');
 assert.equal(act(b).receipt.changed,false);
 set(Array.from({length:10000},()=>['rookie','新手帽',0,'Infinity']));
 assert.throws(()=>act(b),{code:'FESTIVAL_FULL'});assert.equal(db.prepare('SELECT COUNT(*) c FROM festival_hats').get().c,0);
 set(old);assert.ok(act(b).receipt.changed);set(old);assert.equal(hats()[0].craft.status,'claimed');
 assert.equal(act(b).replayed,true);assert.equal(act(craft(0)).receipt.changed,false);
 assert.deepEqual(p.profile().inventory.caps,old);
});
test('绚丽大变身 · 转身、三张小票、撤销与确认，核对失败仅重发同单，完成后可定位背包',async t=>{
 const {p,light,read,act}=fixture(t);light(1);
 const ui=counter('festival','newYearPlaza','#special',{},p.profile()),tap=label=>{
  const b=ui.btn(label);assert.ok(b&&!b.disabled,label);b.click();
 };
 await ui.reply(read());tap('绚丽大变身');tap('查看红鲤鱼');
 assert.ok(ui.btn('打造红鲤鱼').disabled);
 const fish=ui.elements.filter(e=>e.isConnected&&e.className==='hat-frame hat10361').at(-1);
 tap('左转');assert.equal(fish.style['--frame'],'25%');assert.equal(fish.style['--flip'],'-1');
 tap('右转');assert.equal(fish.style['--frame'],'0%');
 const stamp=n=>tap('盖章第'+n+'步鲜肉');
 stamp(3);stamp(1);stamp(3);stamp(4);
 assert.ok(ui.btn('打造红鲤鱼').disabled);stamp(3);tap('打造红鲤鱼');tap('再想想');
 assert.equal(ui.requests.length,1);stamp(3);stamp(4);stamp(1);
 tap('打造红鲤鱼');tap('确定');
 const b=ui.requests.at(-1).body;assert.equal(b.action,'craftHat');assert.equal(b.hatId,'10361');
 const bad=act(b);bad.receipt.hatId='10362';await ui.reply(bad);
 assert.equal(ui.adopted.length,0);tap('核对收据');assert.deepEqual(ui.requests.at(-1).body,b);
 await ui.reply(act(b));assert.equal(ui.adopted.length,1);assert.match(ui.byId('hint').textContent,/已核实/);
 tap('新春衣架');assert.equal(ui.btn('领取红鲤鱼'),undefined);tap('绚丽大变身');tap('查看红鲤鱼');
 tap('在背包查看');assert.equal(ui.messages[0].destination,'10361');assert.equal(ui.messages[0].target.account,p.account);
});
test('绚丽大变身 · 领取资格只看服务端，缺步骤指向原年货铺，未体验可以去城东',async t=>{
 const {p,read,envoy}=fixture(t);
 const board=()=>counter('festival','newYearPlaza','#special',{},p.profile());
 const ui=board(),wrong=read();wrong.festival.hats[5].craft.status='ready';await ui.reply(wrong);
 assert.equal(ui.btn('绚丽大变身'),undefined);
 ui.btn('刷新').click();await ui.reply(read());ui.btn('绚丽大变身').click();ui.btn('查看小小财神').click();
 ui.btn('去收集白菜').click();assert.ok(ui.btn('第1步 守岁团圆'));
 ui.btn('新年特辑').click();ui.btn('绚丽大变身').click();ui.btn('查看福气小棉袄').click();
 assert.equal(ui.btn('打造福气小棉袄'),undefined);ui.btn('去城东看体验').click();
 assert.equal(ui.messages[0].destination,'trial');
 envoy();const trial=board();await trial.reply(read());trial.btn('绚丽大变身').click();trial.btn('查看福气小棉袄').click();
 assert.ok(!trial.btn('打造福气小棉袄').disabled);trial.btn('新年特辑').click();assert.ok(trial.btn('去上腊八课'));
});

test('闹新春 · 累计火柴与今天的两份进度分开显示，坏记录不能当作可领',async t=>{
 const {p,read}=fixture(t);
 const board=()=>counter('festival','newYearPlaza','#special',{},p.profile());
 const pair={matches:12,today:['10362'],toys:['71000043']};
 for(const bad of [{matches:-1},{matches:0},{today:['10360','10360']},{today:['10359']},{toys:['71000039']}]){
  const ui=board(),source=read();source.festival.pair={...pair,...bad};await ui.reply(source);
  assert.equal(ui.btn('查看互动记录'),undefined);assert.ok(ui.btn('刷新'));
 }
 const ui=board(),source=read();source.festival.pair=pair;await ui.reply(source);
 ui.btn('查看互动记录').click();assert.ok(ui.btn('刷新记录'));ui.btn('查看小小财神').click();
 assert.ok(ui.btn('去收集白菜'));ui.btn('查看互动记录').click();ui.btn('新年特辑').click();
 assert.ok(ui.btn('去上腊八课'));
});
