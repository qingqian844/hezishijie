import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import counter from './helpers/scene-counter.cjs';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';

const minute=60000,base=Date.parse('2012-08-06T08:00:00Z'),url='summer-sale';
const order=({server,items,index})=>({server,item:items[index].item,slot:items[index].slot,confirmed:true,requestId:randomUUID()});
function game(t,options){
  const env=sceneActivity(t,options),{player,store,tick,now,db}=env;
  const a=player('小雨点','mall'),b=player('大雪花','mall');
  tick(base-now());
  const read=(p=a)=>store.getSummerSale(p.account,p.context);
  const buy=(body,p=a)=>store.buySummerSale(p.account,body,p.context);
  const patch=fn=>{
    const p=a.profile();fn(p);
    db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(p),a.account);
  };
  return {...env,a,b,read,buy,patch};
}

test('一盒币 · 八月六至八日十六点五场连开，其他时间注明重温',t=>{
  const {read,tick}=game(t);
  for(let d=-1;d<=3;d++){
    const shift=d*86400000;
    tick(shift-1);assert.equal(read().festival,false);tick(1);
    for(let i=0;i<5;i++){
      const r=read();
      assert.equal(r.index,i);assert.equal(r.festival,d>=0&&d<3);
      assert.equal(r.time,base+shift+minute*i);assert.equal(r.ends-r.time,minute);
      assert.equal(r.items[i].slot,r.time);
      assert.equal(r.items[i].name,['冰冰凉','冰凉企鹅','冰凉西瓜','荷叶伞','长鼻子大象'][i]);
      tick(minute-1);assert.equal(read().index,i);tick();
    }
    assert.equal(read().festival,false);tick(-5*minute-shift);
  }
});
test('一盒币 · 本人同站商城，逐场报价，不接受多填金额、替换帽子或访问别人的房间',async t=>{
  const g=game(t),{a,b,read,actors,store}=g,api=await activityApi(t,g);
  const sale=await api(a,url),first=order(sale),post=(body,who=a)=>api(who,url+'/buy',body);
  assert.equal(sale.status,200);assert.equal((await api(null,url)).status,401);
  assert.equal((await api(a,url+'?server=1')).status,400);
  assert.equal((await post(first,null)).status,401);
  for(const bad of [{price:0},{account:b.account},{slot:'0'},{confirmed:1},{item:'10159'},{server:'1'},{requestId:''}]){
    assert.equal((await post({...first,...bad})).status,400);
  }
  for(const bad of [{item:'10160'},{slot:first.slot+minute}]){
    assert.equal((await post({...first,...bad})).code,'SUMMER_SALE_TURN');
  }
  const who=actors.get(a.account);
  for(const change of [{owner:b.account},{teamId:1},{scene:'1'},{server:2},{sessionId:'old'}]){
    actors.set(a.account,{...who,...change});assert.equal((await post(first)).code,'SUMMER_SALE_ROOM');
    assert.throws(()=>read(),{code:'SUMMER_SALE_ROOM'});
  }
  a.visit('mall',2);assert.equal((await post(first)).code,'SUMMER_SALE_STATION');
  a.visit('1');assert.equal((await post(first)).code,'SUMMER_SALE_ROOM');
  assert.equal(store.getProfile(a.account).coins,sale.coins);assert.deepEqual(read(b).mine,[]);
});
test('一盒币 · 同场同站限一顶，另一站有独立名额，先后场和同单回读不重复扣款',async t=>{
  const g=game(t),{a,b,read,tick,buy}=g,api=await activityApi(t,g);
  const sale=read(),first=order(sale),second=order(read(b));
  const result=await Promise.all([api(a,url+'/buy',first),api(b,url+'/buy',second)]);
  const i=result.findIndex(r=>r.status===200);
  assert.ok(i>=0);assert.equal(result[1-i].code,'SUMMER_SALE_SOLD');
  const player=[a,b][i],next=[b,a][i],bill=[first,second][i];
  assert.equal(read(next).items[0].sold,true);assert.deepEqual(read(next).mine,[]);
  assert.equal(read(next).coins,sale.coins);
  next.visit('mall',2);assert.equal(read(next).items[0].sold,false);
  assert.equal(buy(order(read(next)),next).profile.coins,sale.coins-1);
  const once=player.profile();
  assert.equal(buy(bill,player).replayed,true);assert.deepEqual(player.profile(),once);
  assert.throws(()=>buy(order(read(player)),player),{code:'SUMMER_SALE_OWNED'});
  tick(minute);
  assert.throws(()=>buy({...order(read(player)),requestId:bill.requestId},player),{code:'SUMMER_SALE_REUSED'});
  assert.throws(()=>buy({...bill,requestId:randomUUID()},player),{code:'SUMMER_SALE_TURN'});
  for(let num=2;num<=5;num++){
    const before=read(player),out=buy(order(before),player);
    assert.equal(out.receipt.balance,sale.coins-num);assert.equal(out.receipt.price,1);
    assert.equal(out.receipt.at,before.time);assert.equal(out.sale.mine.length,num);
    assert.equal(out.sale.items[num-1].bought,true);assert.equal(out.sale.items[num-1].owned,true);
    tick(minute);
  }
  const replay=buy(bill,player);
  assert.equal(replay.receipt.balance,sale.coins-1);assert.equal(replay.sale.coins,sale.coins-5);
  assert.equal(replay.sale.items[0].sold,false);assert.equal(replay.sale.festival,false);
  assert.throws(()=>buy(order(read(player)),player),{code:'SUMMER_SALE_OWNED'});
  for(const {item,name} of sale.items)
    assert.deepEqual(player.profile().inventory.caps.filter(r=>r[0]===item),[[item,name,0,'Infinity','summer-sale-v1']]);
});
test('一盒币 · 老编号与跳蚤寄售中的同款都不重复购买',t=>{
  const {a,patch,read,buy,store}=game(t);
  patch(p=>p.inventory.caps.push(['10159','冰冰凉',0,'Infinity']));
  assert.equal(read().items[0].owned,true);
  assert.throws(()=>buy(order(read())),{code:'SUMMER_SALE_OWNED'});
  store.savePosition(a.account,{scene:'shichang01',server:1,visitOwner:a.account});
  const trade=fields=>store.fleaAction(a.account,{...fields,zone:1,requestId:randomUUID(),
    expectedVersion:store.getFlea(a.account,1).flea.version});
  const {stall}=trade({action:'rent',slot:1});
  trade({action:'list',stallId:stall.stallId,category:'caps',itemId:'ice',quantity:1,unitPrice:10});
  a.visit('mall');assert.equal(read().items[0].owned,false);assert.equal(read().items[0].listed,true);
  assert.throws(()=>buy(order(read())),{code:'SUMMER_SALE_TRADE'});
});
test('一盒币 · 余额不足、暂停与写单异常都保留名额、余额和背包',t=>{
  let paused=false;
  const {a,read,buy,db,patch}=game(t,{isDeploymentDraining:()=>paused});
  patch(p=>{p.coins=0;});const body=order(read());
  assert.throws(()=>buy(body),{code:'SUMMER_SALE_COINS'});
  patch(p=>{p.coins=1;});paused=true;
  assert.throws(()=>buy(body),{code:'SUMMER_SALE_PAUSE'});paused=false;
  const before=a.profile();
  db.exec("CREATE TRIGGER pause_sale BEFORE INSERT ON summer_sale_orders BEGIN SELECT RAISE(ABORT,'order failed'); END;");
  assert.throws(()=>buy(body),/order failed/);
  assert.deepEqual(a.profile(),before);assert.equal(read().items[0].sold,false);assert.deepEqual(read().mine,[]);
  db.exec('DROP TRIGGER pause_sale');
  assert.equal(buy(body).profile.coins,0);
  paused=true;assert.equal(buy(body).replayed,true);
});


function screen(t){
  const g=game(t);
  let pulse,elapsed=0;
  const page=counter('summer-sale','mall','',{
    performance:{now:()=>elapsed},setInterval(fn){pulse=fn;return 1;},clearInterval(){}
  },g.a.profile());
  return {...g,...page,advance(ms){elapsed+=ms;g.tick(ms);pulse();}};
}
test('一盒币页面 · 倒计时结束作废旧确认，二次点击、取消和刷新不触发新单',async t=>{
  const {read,btn,requests,advance,reply,byId}=screen(t);
  assert.equal(requests[0].url,'/api/summer-sale');await reply(read());
  btn('抢购冰冰凉').click();btn('再想想').click();
  assert.equal(requests.length,1);btn('抢购冰冰凉').click();
  const old=btn('确定花 1 盒币');
  advance(59999);assert.equal(byId('clock').textContent,'剩余 1 秒');
  advance(1);old.click();assert.equal(requests.length,2);assert.equal(requests.at(-1).body,undefined);
  await reply(read());assert.equal(btn('确定花 1 盒币'),undefined);
  btn('抢购冰凉企鹅').click();const confirm=btn('确定花 1 盒币');confirm.click();confirm.onclick();
  assert.equal(requests.length,3);assert.equal(requests.at(-1).body.item,'10160');
});
test('一盒币页面 · 丢失回包后核对原订单，跨场仍可定位刚买到的盒帽',async t=>{
  const {read,buy,btn,requests,advance,pending,reply,owner,adopted,messages,byId}=screen(t);
  await reply(read());btn('抢购冰冰凉').click();btn('确定花 1 盒币').click();
  const {url,body}=requests.at(-1);assert.equal(url,'/api/summer-sale/buy');
  const sale=buy(body);
  pending.shift().reject(new Error('lost'));
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(adopted.length,0);advance(minute);
  btn('核对原订单').click();assert.deepEqual(requests.at(-1).body,body);
  await reply(buy(body));
  assert.equal(adopted.length,1);assert.equal(owner.coins,sale.receipt.balance);
  assert.match(byId('hint').textContent,/未再次扣款/);
  btn('去背包查看冰冰凉').click();
  assert.equal(messages.at(-1).rule,'summer-sale');assert.equal(messages.at(-1).destination,'ice');
});
test('一盒币页面 · 旧库存回包不能替换确认按钮，错单和离场后的迟到回执不更新父页',async t=>{
  const {read,buy,advance,reply,btn,adopted,requests,events,owner}=screen(t);
  await reply(read());advance(5100);
  btn('抢购冰冰凉').click();await reply(read());
  btn('确定花 1 盒币').click();const body=requests.at(-1).body;
  const result=buy(body);
  await reply({...result,receipt:{...result.receipt,price:2}});
  assert.equal(adopted.length,0);
  btn('核对原订单').click();owner.scene='3';events['box:scenechanged']();
  await reply(buy(body));assert.equal(adopted.length,0);assert.ok(requests.at(-1).signal.aborted);
});
