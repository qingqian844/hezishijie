import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createStore} from '../server/store.mjs';
import {magicItem,magicCount} from '../server/magic-catalog.mjs';
import {ALCHEMY_RULES} from '../server/alchemy-catalog.mjs';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';
import counter from './helpers/scene-counter.cjs';

const scene='newYearPlaza',names=['大大元宝','香香腊八粥','绵绵雪球','红鼻子雪人','小花灯'];
const slots=[0,1,2,3,4,5],ids=names.map((_,i)=>'1605'+i);
function fixture(t,options){
  const x=sceneActivity(t,options),{store:s,db}=x,p=x.player('灯花儿',scene),a=p.account,ctx=p.context;
  const read=()=>s.getSpringMagic(a,ctx),act=b=>s.springMagicAction(a,b,ctx);
  const cmd=n=>{
    const c=read().workshop.cards[n];
    return {action:'make',itemId:c.id,ticket:c.ticket,order:slots.map(i=>c.tiles.indexOf(i)),requestId:randomUUID()};
  };
  const count=n=>magicCount(p.profile().inventory.items,ids[n]);
  const write=items=>{
    const data=p.profile();data.inventory.items=items;
    db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(data),a);
  };
  const cast=n=>{
    x.actors.get(a).owner='';
    return s.castMagic(a,{sessionId:ctx.sessionId,room:{scene,server:1,owner:''},itemId:ids[n],target:n===4?undefined:a});
  };
  return {...x,p,a,ctx,read,cmd,act,count,write,cast};
}
test('奇妙变变变 · 五张打乱的六片图样分别制成原有道具，不扣年货、玩具、火柴或盒币，使用后不能再领',t=>{
  const {p,a,ctx,store:s,read,act,count,cmd,write,db,cast,actors,filename,now}=fixture(t);
  write([['溜溜球','71000040',3],['红枣','71000035',3]]);
  const start=p.profile(),fair=()=>s.getFestival(a,ctx).festival,before=fair();
  const initial=read().workshop.cards;
  assert.deepEqual(initial.map(c=>c.name),names);assert.deepEqual(initial.map(c=>c.id),ids);
  assert.equal(new Set(initial.map(c=>c.ticket)).size,5);
  const all=initial.map((c,i)=>{
    assert.ok(c.tiles.every((v,k)=>v!==k));assert.deepEqual(c.tiles.slice().sort(),slots);
    assert.equal(c.count,0);assert.ok(!c.made);assert.equal(magicItem(c.id).price,25);
    assert.equal(magicItem(c.id).currency,'coins');
    const b=cmd(i),answer=act(b);
    assert.equal(answer.replayed,false);assert.equal(answer.receipt.before,0);assert.equal(answer.receipt.after,1);
    assert.equal(answer.receipt.revision,start.revision+i+1);assert.equal(count(i),1);
    assert.ok(read().workshop.cards[i].made);
    assert.deepEqual(act(b).receipt,answer.receipt);assert.equal(count(i),1);
    assert.throws(()=>act(cmd(i)),{code:'SPRING_MAGIC_DONE'});
    return b;
  });
  assert.deepEqual(fair(),before);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM magic_purchases').get().n,0);
  for(const [n,b] of all.entries()){
    cast(n);assert.equal(count(n),0);assert.throws(()=>cast(n),{code:'MAGIC_EMPTY'});
    const r=act(b);assert.equal(r.replayed,true);assert.equal(r.workshop.cards[n].count,0);
    assert.throws(()=>act(cmd(n)),{code:'SPRING_MAGIC_DONE'});
  }
  assert.deepEqual(p.profile().inventory,start.inventory);assert.equal(p.profile().coins,start.coins);
  const other=createStore({filename,now,getLiveActor:(u,c)=>actors.get(u)?.sessionId===c.sessionId?actors.get(u):null});
  try{
    assert.deepEqual(other.getSpringMagic(a,ctx),read());
    assert.equal(other.springMagicAction(a,all[2],ctx).replayed,true);
    assert.throws(()=>other.springMagicAction(a,cmd(4),ctx),{code:'SPRING_MAGIC_DONE'});
  }finally{other.close();}
});

test('新年魔法 · 先买后拼合并真实余量，背包满且无旧格、堆叠已满或坏数量时不能扣费或写印记',t=>{
  const {a,store:s,read,count,p,cmd,act,write}=fixture(t);
  s.buyMagic(a,{itemId:ids[0],price:25,currency:'coins',quantity:2,requestId:randomUUID()});
  assert.equal(count(0),2);assert.equal(p.profile().coins,2950);
  const stamp=cmd(0),got=act(stamp);
  assert.deepEqual([got.receipt.before,got.receipt.after,count(0)],[2,3,3]);assert.equal(p.profile().coins,2950);
  const next=cmd(1),many=Array.from({length:ALCHEMY_RULES.maxItems},()=>['红枣','71000035',3]);
  for(const items of [many,[[names[1],ids[1],3,1e6]],[[names[1],ids[1],3,0]]]){
    write(items);const rev=p.profile().revision;
    assert.throws(()=>act(next),{code:'SPRING_MAGIC_FULL'});assert.ok(!read().workshop.cards[1].made);
    assert.equal(p.profile().revision,rev);
  }
  many[0]=[names[1],ids[1],3];write(many);act(next);
  assert.equal(count(1),2);assert.equal(p.profile().inventory.items.length,many.length);
});

test('新年魔法 · 房间、会话、图样、顺序和请求号分别核对，同单并发仅入包一件',async t=>{
  const x=fixture(t),{p,act,cmd,read,player,count}=x,req=await activityApi(t,x);
  const peer=player('小花雨',scene),path='spring-magic/action',b=cmd(0);
  assert.equal((await req(null,'spring-magic')).status,401);
  assert.deepEqual((await req(p,'spring-magic')).workshop,read().workshop);
  assert.equal((await req(peer,path,b)).status,409);
  assert.equal((await req(p,path,b,'https://other.invalid')).status,403);
  for(const delta of [{quantity:2},{price:25},{itemId:'16044'},{action:'buy'},{order:[]},
     {order:[0,1,2,3,4,4]},{order:[0,1,2,3,4,'5']},{order:[0,1,2,3,4,6]},{ticket:'abc'},{requestId:9}]){
    assert.equal((await req(p,path,{...b,...delta})).status,400);
  }
  assert.throws(()=>act({...b,order:slots}),{code:'SPRING_MAGIC_ORDER'});
  assert.throws(()=>act({...b,itemId:ids[1]}),{code:'SPRING_MAGIC_STALE'});
  p.visit('1');assert.throws(()=>act(b),{code:'FESTIVAL_ROOM'});
  p.visit(scene,20);assert.throws(()=>act(b),{code:'SPRING_MAGIC_STALE'});
  p.visit(scene,1);
  const pair=await Promise.all([req(p,path,b),req(p,path,b)]);
  assert.deepEqual(pair.map(q=>q.replayed).sort(),[false,true]);
  assert.deepEqual(pair[0].receipt,pair[1].receipt);assert.equal(count(0),1);
  assert.throws(()=>act({...cmd(3),requestId:b.requestId}),{code:'SPRING_MAGIC_CONFLICT'});
  assert.throws(()=>act({...b,order:slots}),{code:'SPRING_MAGIC_CONFLICT'});
  p.visit(scene,20);assert.throws(()=>act(b),{code:'SPRING_MAGIC_CONFLICT'});
  assert.throws(()=>act(cmd(0)),{code:'SPRING_MAGIC_DONE'});
  assert.equal(count(0),1);
});

test('新年魔法 · 写收据失败连同背包回滚，维护期可以核对旧单但不接新单',t=>{
  let paused=false;
  const {p,act,cmd,db,count,read}=fixture(t,{isDeploymentDraining:()=>paused});
  const b=cmd(2),before=p.profile();
  db.exec("CREATE TRIGGER no_magic BEFORE INSERT ON spring_magic_crafts BEGIN SELECT RAISE(ABORT,'no-magic');END;");
  assert.throws(()=>act(b),/no-magic/);assert.deepEqual(p.profile(),before);
  assert.equal(read().workshop.cards[2].made,false);db.exec('DROP TRIGGER no_magic');
  act(b);paused=true;assert.equal(act(b).replayed,true);assert.equal(count(2),1);
  assert.throws(()=>act(cmd(3)),{code:'SPRING_MAGIC_PAUSE'});assert.equal(count(3),0);
});

function workshop(p){
  const ui=counter('spring-magic',scene,'',{},p.profile());
  const tiles=()=>ui.elements.filter(b=>b.isConnected&&b.tag==='button'&&b.className==='piece');
  const click=s=>{const b=ui.btn(s);assert.ok(b&&!b.disabled,s);b.click();};
  const order=()=>tiles().map(b=>Number(b.attrs['data-art']));
  function solve(){
    for(const i of slots){
      const j=order().indexOf(i);
      if(i===j)continue;
      tiles()[i].click();tiles()[j].click();
    }
    assert.deepEqual(order(),slots);
  }
  return {...ui,tiles,click,order,solve};
}
test('奇妙变变变界面 · 两片互换、暂存不同图、确认前取消、使用后重拼不下第二单',async t=>{
  const {p,read,act,count,cast}=fixture(t),ui=workshop(p),{tiles,click,order,solve,requests}=ui;
  await ui.reply(read());assert.equal(requests[0].url,'/api/spring-magic');
  assert.ok(ui.btn('打造一件').disabled);
  const before=order(),stale=tiles()[1];
  tiles()[1].click();tiles()[1].click();assert.deepEqual(order(),before);
  tiles()[1].click();tiles()[2].click();const swapped=order();assert.equal(swapped[2],before[1]);
  click(names[2]);stale.click();click(names[0]);assert.deepEqual(order(),swapped);click('重新拼');assert.deepEqual(order(),before);
  solve();click('打造一件');click('再想想');assert.deepEqual(order(),slots);
  assert.equal(requests.length,1);click('打造一件');const confirm=ui.btn('确定');confirm.click();confirm.click();
  assert.equal(requests.length,2);assert.equal(requests[1].url,'/api/spring-magic/action');
  const b=requests[1].body,ok=act(b);
  assert.equal(b.itemId,'16050');assert.equal(count(0),1);ok.receipt.after=3;
  await ui.reply(ok);assert.equal(ui.adopted.length,0);click('核对收据');
  assert.deepEqual(requests.at(-1).body,b);
  cast(0);await ui.reply(act(b));assert.ok(ui.btn('已打造').disabled);
  assert.match(ui.byId('hint').textContent,/补货/);
  click('重新拼');solve();assert.ok(ui.btn('已打造').disabled);
  assert.equal(requests.length,3);assert.equal(count(0),0);
  click('打开魔法盒');assert.equal(ui.messages[0].destination,'box');assert.equal(ui.messages[0].target.scene,scene);
});
test('奇妙变变变界面 · 只核对本人、图块、原票号和真实余量，回特辑不施法',async t=>{
  const {p,read,act,store:s,a,ctx}=fixture(t);
  for(const change of [
    r=>r.workshop.cards.reverse(),r=>r.workshop.account='other',r=>r.workshop.cards[2].count=1,
    r=>r.workshop.cards[1].tiles=slots,r=>r.workshop.cards[0].tiles=[5,5,5,5,5,5],
    r=>r.workshop.cards[0].ticket=r.workshop.cards[4].ticket
  ]){
    const ui=workshop(p),v=read();change(v);await ui.reply(v);
    assert.ok(ui.btn('刷新'));assert.equal(ui.tiles().length,0);assert.equal(ui.adopted.length,0);
  }
  const ui=workshop(p);await ui.reply(read());ui.click(names[4]);ui.solve();ui.click('打造一件');ui.click('确定');
  const got=act(ui.requests.at(-1).body);await ui.reply(got);assert.equal(ui.adopted.length,1);
  assert.equal(ui.byId('counts').textContent,'已打造 1 / 5 款');
  assert.match(ui.byId('hint').textContent,/点地面/);
  ui.click('回新年特辑');assert.equal(ui.messages.at(-1).destination,'festival');
  const fair=counter('festival',scene,'#special',{},p.profile());await fair.reply(s.getFestival(a,ctx));
  fair.btn('奇妙变变变').click();assert.equal(fair.messages[0].destination,'spells');
});
