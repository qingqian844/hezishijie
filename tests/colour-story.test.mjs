import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createStore} from '../server/store.mjs';
import {activityApi,sceneActivity} from './helpers/scene-activity.mjs';

const scenes=['1','1','1','treeHouse','townHall','treeHouse','6','6','mouth'];
const actions=['rune','borrow','fade','panda','mayor','crystal','teacher','book','brew'];
const no=(fn,kind)=>assert.throws(fn,{code:'COLOUR_'+kind});
const gem=['12033','尖晶石'],old=[6,'尖晶石'],rainbow=['12027','炫彩石'];

function setup(t,options){
  const x=sceneActivity(t,options),{player,store,db,actors}=x;
  const p=player('小湿地','1'),friend=player('紫藤花','1');
  const read=(who=p)=>store.getColourStory(who.account,who.context);
  const act=(body,who=p)=>store.colourStoryAction(who.account,body,who.context);
  function form(action,who=p){
    const {step,ticket}=read(who).story;
    return {step,action,ticket,requestId:randomUUID(),confirmed:true,
      ...(action==='brew'?{itemId:'12033',quantity:1}:{})};
  }
  const save=fn=>{
    const profile=p.profile();fn(profile);
    db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(profile),p.account);
  };
  const carry=(...gems)=>save(v=>v.inventory.gems=gems);
  function advance(stop=8){
    for(let i=read().story.step;i<stop;i++){
      p.visit(scenes[i]);const r=act(form(actions[i]));
      assert.equal(r.story.step,i+1);assert.equal(r.replayed,false);
    }
  }
  const brew=()=>{advance();p.visit('mouth');return form('brew');};
  function reconnect(){
    const next=store.createSession(p.account);
    Object.assign(p.context,next);actors.get(p.account).sessionId=next.sessionId;
  }
  return {...x,p,friend,read,act,form,save,carry,advance,brew,reconnect};
}

test('黑白的盒子世界 · 三幕过场从任一公共场景阅读，不借用玩家宝石、币或公民任务，原单重放不翻两页',t=>{
  const {p,friend,carry,read,form,act,now}=setup(t);
  carry(...Array(10).fill(gem),rainbow);p.mission('1001',0);
  const initial=p.profile(),mission=p.progress(),first=read().story;
  assert.equal(first.step,0);assert.equal(first.held,10);assert.equal(first.cost,null);
  assert.equal(first.done,false);assert.deepEqual(first.history,[]);
  const history=[];
  for(const [i,scene] of ['1','book','coffee'].entries()){
    p.visit(scene,12+i);
    const body=form(actions[i]),r=act(body);
    history.push({action:body.action,scene,server:12+i,at:now()});
    assert.equal(r.story.step,i+1);assert.equal(r.receipt.step,i+1);
    assert.equal(r.profile.colourStory.step,i+1);assert.equal(r.receipt.cost,null);
    assert.deepEqual(r.story.history,history);assert.notEqual(r.story.ticket,body.ticket);
    assert.deepEqual(act(body),{...r,replayed:true});
    assert.deepEqual(r.profile.inventory,initial.inventory);assert.equal(r.profile.coins,initial.coins);
    assert.equal(r.profile.bankCoins,initial.bankCoins);
  }
  assert.equal(now(),history[0].at);assert.deepEqual(p.progress(),mission);
  assert.equal(read(friend).story.step,0);assert.equal(read(friend).story.held,0);
  assert.deepEqual(p.profile().pandaStory,initial.pandaStory);
});

test('七彩药水 · 树屋、议事厅、回看水晶球、沙漠问路和找书逐步到场，三天不截断进度',t=>{
  const {p,form,act,read,advance,tick}=setup(t);
  advance(3);no(()=>act(form('mayor')),'ORDER');
  const wrong=['book','4','townHall','pyramid','pyramid','forest'];
  for(let i=3;i<9;i++){
    p.visit(wrong[i-3]);no(()=>act(form(actions[i])),'PLACE');
    assert.equal(read().story.step,i);
    p.visit(scenes[i],i+2);
    if(i===8){
      no(()=>act(form('brew')),'STONE');break;
    }
    const body=form(actions[i]),r=act(body);
    assert.equal(r.story.step,i+1);assert.equal(r.story.done,false);assert.equal(r.receipt.cost,null);
    assert.deepEqual(act(body),{...r,replayed:true});
    if(i===3)tick(3*86400000+1);
  }
  assert.equal(read().story.held,0);
  assert.deepEqual(read().story.history.map(r=>r.action),actions.slice(0,8));
});

test('七彩药水 · 兼容新旧矿石编号，确认前可取消，最后只取一行尖晶石，回顾保留原数量',t=>{
  const {p,form,act,read,carry,brew,now}=setup(t);
  carry(rainbow,old,gem,['6','尖晶石'],[12033,'尖晶石'],['12036','琥珀']);
  const body=brew(),before=read();
  assert.equal(before.story.held,4);assert.equal(before.story.cost,null);
  for(const patch of [{confirmed:false},{confirmed:1},{itemId:'12027'},{itemId:'6'},
    {quantity:0},{quantity:2},{quantity:'1'},{cost:0},{reward:true},{scene:'mouth'}])
    no(()=>act({...body,...patch}),'FIELDS');
  assert.deepEqual(read(),before);
  const result=act(body),cost={id:'12033',count:1,before:4,after:3};
  assert.deepEqual(result.receipt,{action:'brew',step:9,requestId:body.requestId,ticket:body.ticket,
    scene:'mouth',server:1,at:now(),cost});
  assert.equal(result.story.done,true);assert.equal(result.story.held,3);
  assert.equal(result.profile.colourStory.step,9);assert.deepEqual(result.story.cost,cost);
  assert.deepEqual(result.profile.inventory.gems,[rainbow,gem,['6','尖晶石'],[12033,'尖晶石'],['12036','琥珀']]);
  assert.equal(result.profile.coins,before.profile.coins);
  assert.deepEqual(result.profile.inventory.items,before.profile.inventory.items);
  assert.deepEqual(act(body),{...result,replayed:true});
  no(()=>act(form('brew')),'ORDER');
  carry(rainbow);const again=act(body);
  assert.equal(again.replayed,true);assert.equal(again.story.held,0);
  assert.deepEqual(again.receipt,result.receipt);assert.deepEqual(again.story.cost,cost);
  p.visit('book',31);
  assert.deepEqual(read().story.history.map(r=>r.action),actions);
  assert.equal(read().story.done,true);assert.deepEqual(read().story.cost,cost);
});

test('七彩药水 · 提炼单校验库存变化，银行售出或跳蚤市场托管的尖晶石不可再用，取回后重新确认',t=>{
  const {p,store,read,act,form,carry,brew}=setup(t);
  carry(gem,old,rainbow);
  const stale=brew();
  carry(old,gem,rainbow);no(()=>act(stale),'STALE');
  const beforeSale=form('brew');
  p.visit('bank');
  const sale=store.recycleMinerals(p.account,{requestId:randomUUID(),items:[{itemId:'12033',quantity:1}]});
  assert.equal(sale.sale.coins,50);
  p.visit('mouth');no(()=>act(beforeSale),'STALE');assert.equal(read().story.held,1);
  const beforeRent=form('brew');
  const trade=fields=>store.fleaAction(p.account,{zone:1,requestId:randomUUID(),
    expectedVersion:store.getFlea(p.account,1).flea.version,...fields});
  p.visit('shichang01');
  const {stall:{stallId}}=trade({action:'rent',slot:1});
  const {listing}=trade({action:'list',stallId,category:'gems',itemId:'12033',quantity:1,unitPrice:90});
  p.visit('mouth');assert.equal(read().story.held,0);
  no(()=>act(beforeRent),'STALE');no(()=>act(form('brew')),'STONE');
  assert.equal(read().story.step,8);
  p.visit('shichang01');trade({action:'removeListing',stallId,listingId:listing.listingId});
  p.visit('mouth');assert.equal(read().story.held,1);
  no(()=>act(beforeRent),'STALE');
  const current=act(form('brew'));assert.equal(current.story.done,true);
  assert.deepEqual(current.profile.inventory.gems,[rainbow]);
});

test('七彩药水 · 矿场未领的结果不作库存，正常结算可用，提炼后重发采矿回执不添回矿石',t=>{
  const {p,db,now,tick,store,read,act,form,advance,save}=setup(t);
  advance();
  p.visit('peanutmine');
  const mine=body=>store.miningAction(p.account,body,p.context);
  assert.throws(()=>mine({action:'start'}),{code:'MINING_HAT_REQUIRED'});
  save(v=>{v.inventory.caps.push(['10020','银河七号',0,'Infinity']);v.outfit.hat='10020';});
  const sessionId=mine({action:'start'}).mining.active.id;
  const moved=mine({action:'move',sessionId,x:250,y:185}).mining.active;
  tick(moved.position.arrivalAt-now()+1);
  const dig=mine({action:'dig',sessionId,probeId:moved.probe.id}).mining.active.dig;
  // 隔离用例固定这一铲的抽签结果，未领取前仍须等普通采矿计时结束。
  db.prepare('UPDATE mining_digs SET mineral_id=? WHERE id=? AND finished_at IS NULL').run('12033',dig.id);
  const take={action:'finish',sessionId,digId:dig.id};
  assert.throws(()=>mine(take),{code:'DIG_NOT_READY'});assert.equal(read().story.held,0);
  tick(dig.readyAt-now());const paid=mine(take);
  assert.equal(paid.outcome.item.id,'12033');assert.equal(read().story.held,1);
  no(()=>act(form('brew')),'PLACE');
  p.visit('mouth');assert.equal(act(form('brew')).story.held,0);
  p.visit('peanutmine');const retry=mine(take);
  assert.equal(retry.replayed,true);assert.deepEqual(retry.outcome,paid.outcome);
  assert.equal(read().story.held,0);assert.equal(read().story.done,true);
});

test('黑白手记 · 请求号、角色、原会话、在线站台和房间都需相符，换站或换号只能读取自己的进度',t=>{
  const {p,friend,actors,form,read,act,reconnect}=setup(t);
  const one=form('rune');
  for(const q of [null,[],{},...[
    {requestId:'abc'},{step:'0'},{step:-1},{step:1.5},{ticket:42},{action:'win'},{owner:friend.account},
    {itemId:'12033',quantity:1},{confirmed:false},{confirmed:undefined},{server:20}
  ].map(patch=>({...one,...patch}))])no(()=>act(q),'FIELDS');
  no(()=>act(one,friend),'STALE');
  const live=actors.get(p.account);
  for(const patch of [{server:2},{scene:'6'},{owner:p.account},{teamId:'other'},{sessionId:friend.context.sessionId}]){
    actors.set(p.account,{...live,...patch});no(()=>act(one),'ROOM');
  }
  actors.delete(p.account);no(()=>read(),'ROOM');actors.set(p.account,live);
  const first=act(one),second=form('borrow');
  no(()=>act({...one,action:'fade'}),'CONFLICT');
  no(()=>act({...second,requestId:one.requestId}),'CONFLICT');
  p.visit('1',3);no(()=>act(one),'CONFLICT');no(()=>act(second),'STALE');
  p.visit('1');assert.deepEqual(act(one).receipt,first.receipt);
  reconnect();no(()=>act(one),'CONFLICT');no(()=>act(second),'STALE');
  assert.equal(act(form('borrow')).story.step,2);assert.equal(read(friend).story.step,0);
});

test('黑白手记 · 客人能回顾自己的画面，不能借主人房间推进，闭馆期间只允许核对已保存的回执',t=>{
  let paused=false;
  const {p,friend,actors,store,read,act,form,carry,brew}=setup(t,{isDeploymentDraining:()=>paused});
  const a=p.account,b=friend.account;
  store.respondFriend(b,store.requestFriend(a,b).request.id,'accept');
  store.savePosition(a,{scene:'farm',server:8,visitOwner:b});
  actors.set(a,{account:a,scene:'farm',server:8,owner:b,sessionId:p.context.sessionId});
  assert.equal(read().story.step,0);no(()=>act(form('rune')),'PLACE');
  p.visit('1');carry(gem);const q=brew();
  paused=true;no(()=>act(q),'PAUSE');assert.equal(read().story.held,1);
  paused=false;const r=act(q);paused=true;
  assert.deepEqual(act(q),{...r,replayed:true});assert.equal(read().story.held,0);
});

test('黑白手记 · 保存角色或最后回执失败整步回滚，重开后原单、结局、消耗记录均保留',t=>{
  const {p,carry,brew,db,read,act,actors,filename,now,reconnect}=setup(t);
  carry(gem,old);const q=brew(),before=read();
  for(const operation of ['AFTER UPDATE ON users','AFTER INSERT ON colour_story_steps']){
    db.exec(`CREATE TRIGGER stop_story ${operation} BEGIN SELECT RAISE(ABORT,'模拟中断'); END;`);
    assert.throws(()=>act(q),/模拟中断/);
    db.exec('DROP TRIGGER stop_story');assert.deepEqual(read(),before);
  }
  const paid=act(q);
  assert.equal(paid.story.held,1);assert.equal(paid.story.history.length,9);
  const restored=createStore({filename,now,getLiveActor:(a,c)=>actors.get(a)?.sessionId===c?.sessionId?actors.get(a):null});
  try{
    const send=()=>restored.colourStoryAction(p.account,q,p.context);
    assert.deepEqual(send(),{...paid,replayed:true});
    reconnect();no(send,'CONFLICT');
    const {story,profile}=restored.getColourStory(p.account,p.context);
    assert.deepEqual(story.history,paid.story.history);assert.deepEqual(story.cost,paid.story.cost);
    assert.deepEqual(profile.inventory.gems,[old]);assert.equal(story.done,true);
  }finally{restored.close();}
  assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[]);
});

test('黑白手记 HTTP · 本人并发翻页与提炼只入账一次，游客、外站、错站和伪造配方不会得到收据',async t=>{
  const x=setup(t),{p,friend,form,carry,brew}=x;
  const request=await activityApi(t,x),path='colour-story',post=(who,q)=>request(who,path+'/action',q);
  const first=form('rune');
  assert.equal((await request(null,path)).status,401);assert.equal((await post(null,first)).status,401);
  assert.equal((await request(p,path+'/action',first,'https://example.org')).status,403);
  assert.equal((await request(p,path,first)).status,405);assert.equal((await request(p,path+'/action')).status,405);
  assert.equal((await post(friend,first)).code,'COLOUR_STALE');
  async function twice(body){
    const pair=await Promise.all([post(p,body),post(p,body)]);
    assert.deepEqual(pair.map(r=>r.status),[200,200]);
    assert.deepEqual(pair.map(r=>r.replayed).sort(),[false,true]);
    assert.deepEqual(pair[0].story,pair[1].story);assert.deepEqual(pair[0].receipt,pair[1].receipt);
    return pair[0];
  }
  assert.equal((await twice(first)).story.step,1);
  carry(old,gem);const bill=brew();
  assert.equal((await post(p,{...bill,quantity:0})).code,'COLOUR_FIELDS');
  p.visit('mouth',2);assert.equal((await post(p,bill)).code,'COLOUR_STALE');
  const result=await twice(form('brew'));
  assert.equal(result.story.step,9);assert.equal(result.receipt.cost.before,2);assert.equal(result.receipt.cost.after,1);
  assert.deepEqual((await request(p,path)).profile.inventory.gems,[gem]);
  assert.equal((await request(friend,path)).story.step,0);
});
