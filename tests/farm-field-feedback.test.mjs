import {test} from 'node:test';
import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import {createStore} from '../server/store.mjs';
import {lifeCatalog} from '../server/life-catalog.mjs';
import harness from './farm-progress-harness.cjs';
const {setup,makeFarm,settle}=harness;
const catalog=lifeCatalog(),posts=e=>e.requests.filter(r=>r.options?.method==='POST');
const bed=e=>e.get('[data-plot="0"]');
async function field(cropId='22000017',extra={},guest=false){
  const e=setup({catalog}),farm=makeFarm(),row=catalog.crops.find(r=>r.id===cropId);
  farm.level=6;farm.xp=117;farm.magicCrystals=6;
  farm.plots[0]={id:0,unlocked:true,cropId,ready:false,stage:1,plantedAt:50000,readyAt:180000,progress:.4,
    growthRules:{yield:row.yield,xp:row.xp,expectedYield:row.expectedYield,careWaterYieldBonus:1,careSunYieldBonus:1},needsWater:true,needsSun:true,sowRemaining:8,...extra};
  if(guest){
    farm.owner={account:'TEST-2',name:'好友'};e.api.setOwner('TEST-2');
    e.requests[0].resolve(catalog);await settle();
    const req=e.requests.at(-1);assert.equal(req.url,'/api/farm?owner=TEST-2');
    e.ack(req,farm,{readOnly:true});await settle();
  }else await e.load(farm);
  return {e,farm};
}
const mature={ready:true,stage:2,needsWater:false,needsSun:false,progress:1,readyAt:90000};
test('field sprites and live tips: growth stages are not mature products and a clock alone cannot create a star', async()=>{
  for(const [id,key] of [['22000016','dot'],['22000017','book'],['22000026','stars']]){
    const {e,farm}=await field(id);
    assert.ok(bed(e).querySelector('.farm-plant').style.backgroundImage.endsWith(key+'-shoot.svg")'));
    for(const suffix of ['','-shoot'])assert.ok(existsSync(new URL('../public/legacy/life/field/'+key+suffix+'.svg',import.meta.url)));
    bed(e).emit('pointerenter');const tip=e.get('.farm-plot-tip');
    assert.match(tip.textContent,/长叶子阶段预计产量: \d+　增产: 0距离成熟还有2分钟/);
    const width=parseInt(e.get('.farm-tip-meter').children[0].style.width,10);
    e.tick(25000);assert.match(tip.textContent,/55秒/);assert.ok(parseInt(e.get('.farm-tip-meter').children[0].style.width,10)>width);
    e.tick(60000);await settle();assert.match(tip.textContent,/正在确认/);assert.equal(e.get('.farm-quick-harvest'),null);
    Object.assign(farm.plots[0],mature,{boostBonus:1,watered:true});
    e.ack(e.requests.at(-1),farm);await settle();assert.ok(e.get('.farm-quick-harvest'));
    assert.ok(bed(e).querySelector('.farm-plant').style.backgroundImage.endsWith(key+'.svg")'));
    bed(e).emit('focus');assert.ok(tip.textContent.includes('已成熟　产量：'+(farm.plots[0].growthRules.yield+2)));
    bed(e).emit('blur');assert.equal(tip.hidden,true);assert.equal(posts(e).length,0);
  }
});
test('click a star or the fruit once for harvest; only the returned crop and XP fly up; soil still opens details',async()=>{
  for(const shortcut of ['fruit','star']){
    const {e,farm}=await field('22000017',mature);const star=e.get('.farm-quick-harvest');
    bed(e).click();assert.ok(e.get('.farm-detail-picture'));assert.equal(posts(e).length,0);e.api.closeModal();
    if(shortcut==='star')star.click();else bed(e).emit('click',{target:bed(e).querySelector('.farm-plant-hit')});
    star.emit('click');assert.equal(posts(e).length,1);
    const req=posts(e)[0];assert.deepEqual({...req.options.body},{action:'harvest',plot:0,cropId:'22000017',plantedAt:50000});
    assert.ok(e.get('.farm-pick-wait'));assert.equal(e.get('.farm-pick-burst'),null);
    e.ack(req,{...farm,xp:131,plots:makeFarm().plots,produce:{'22000017':8}},{receiptId:'signed',harvest:{cropId:'22000017',quantity:8,xp:14}});
    await settle();assert.equal(e.get('.farm-pick-burst').textContent,'书页花 +8农场经验 +14');
    assert.equal(e.get('.farm-xp-value').textContent,'131');assert.equal(e.get('.farm-xp').getAttribute('aria-label'),'经验 131');
    e.runTimeout(1550);assert.equal(e.get('.farm-pick-burst'),null);star.emit('click');assert.equal(posts(e).length,1);
  }
});
test('quick water and sun buttons use real acknowledgements; stale, refused and foreign writes never show a harvest effect',async()=>{
  for(const action of ['water','sun']){
    const {e,farm}=await field();const button=e.get('.farm-quick-'+action);
    button.click();const req=posts(e)[0];assert.equal(req.options.body.action,action);
    assert.equal(e.get('.farm-pick-burst'),null);
    Object.assign(farm.plots[0],action==='water'?{needsWater:false,watered:true}:{needsSun:false,sunned:true});
    e.ack(req,{...farm,magicCrystals:7},{receiptId:'done',care:{plot:0,cropId:'22000017',kind:action}});await settle();
    assert.match(e.get('.farm-pick-burst').textContent,/-1魔法水晶 \+1/);
    assert.equal(e.get('.farm-quick-'+action),null);
  }
  const {e}=await field('22000017',mature);
  e.get('.farm-quick-harvest').click();posts(e)[0].reject(Error('仓库已满'));await settle();
  assert.equal(e.get('.farm-pick-burst'),null);assert.match(e.get('.farm-notice').textContent,/仓库已满/);
  const other=await field('22000017',mature,true);assert.equal(other.e.get('.farm-quick-harvest'),null);
});
test('server refuses an old planting even if the new bed has exactly the same crop, and keeps the legacy action compatible',t=>{
  let time=100000;
  const store=createStore({filename:':memory:',now:()=>time});t.after(()=>store.close());
  const {account}=store.createUser({name:'耕种测试',passwordHash:'scrypt$fixture'});
  const call=(action,body)=>store.farmAction(account,{action,plot:0,...body}),cropId='22000001';
  store.farmAction(account,{action:'buy',cropId,quantity:2});
  const {plantedAt}=call('sow',{cropId}).planting;
  time+=181000;call('harvest');call('sow',{cropId});
  const before=store.getFarm(account).farm.plots[0];
  for(const action of ['water','sun','harvest']){
    assert.throws(()=>call(action,{cropId,plantedAt}),{code:'FARM_PLANT_CHANGED'});
    assert.throws(()=>call(action,{cropId}),{code:'INVALID_PLANT_IDENTITY'});
  }
  assert.deepEqual(store.getFarm(account).farm.plots[0],before);time+=181000;
  assert.equal(call('harvest',{cropId,plantedAt:before.plantedAt}).harvest.quantity,10);
});

test('勤劳农场主 · 只展示和这株作物、实际产量、当前会话及收据一致的快乐之心',async()=>{
  for(const mode of ['valid','replayed','quantity','source','plot','server']){
    const {e,farm}=await field('22000017',mature);
    const profile={...e.profile,server:1,visitOwner:e.profile.account};
    Object.assign(e.profile,profile);
    e.get('.farm-quick-harvest').click();
    const receiptId='harvest-receipt',sports={source:receiptId,kind:'harvest',itemId:'60012',amount:80,
      total:170,plays:2,week:0,plot:0,plantedAt:50000};
    if(mode==='quantity')sports.amount=81;
    if(mode==='source')sports.source='other';
    if(mode==='plot')sports.plot=1;
    const after={...farm,xp:131,plots:makeFarm().plots,produce:{'22000017':8}};
    e.ack(posts(e)[0],after,{receiptId,profile:{...profile,server:mode==='server'?2:1},
      harvest:{cropId:'22000017',quantity:8,xp:14},sports,replayed:mode==='replayed'});
    await settle();
    if(mode==='valid')assert.equal(e.get('.farm-pick-burst').textContent,'书页花 +8农场经验 +14快乐之心 +80');
    else{
      assert.equal(e.get('.farm-pick-burst'),null);
      if(mode==='replayed')assert.match(e.get('.farm-notice').textContent,/没有重复/);
      else{
        const check=e.requests.at(-1);assert.equal(check.url,'/api/farm');e.ack(check,after);await settle();
        assert.match(e.get('.farm-notice').textContent,/核对/);
      }
    }
  }
});

test('种植达人 · 匹配本人收获的两根头绳，重发、跨日错单、伪造星数都不飘字',async()=>{
  for(const mode of ['valid','again','replayed','amount','day','stars','lit','source','plot','time','server']){
    const {e,farm}=await field('22000017',mature);
    const profile={...e.profile,server:1,visitOwner:e.profile.account};
    Object.assign(e.profile,profile);e.get('.farm-quick-harvest').click();
    const receiptId='harvest-receipt',summer={source:receiptId,kind:'ties',amount:2,day:0,
      stars:1,lit:mode!=='again',plot:0,plantedAt:50000,
      ...({amount:{amount:16},day:{day:1},stars:{stars:31},lit:{lit:1},source:{source:'other'},
        plot:{plot:1},time:{plantedAt:49999}}[mode])};
    const after={...farm,xp:131,plots:makeFarm().plots,produce:{'22000017':8}};
    e.ack(posts(e)[0],after,{receiptId,profile:{...profile,server:mode==='server'?2:1},
      harvest:{cropId:'22000017',quantity:8,xp:14},summer,replayed:mode==='replayed'});
    await settle();
    if(['valid','again'].includes(mode)){
      const status=e.get('.farm-summer-earned');
      assert.equal(status.textContent,'头绳 +2 · '+(mode==='valid'?'点亮第 1 颗星':'活跃星 1/30'));
      assert.equal(e.get('.farm-pick-burst').textContent,'书页花 +8农场经验 +14');
    }else{
      assert.equal(e.get('.farm-summer-earned'),null);
      if(mode!=='replayed')assert.equal(e.requests.at(-1).url,'/api/farm');
    }
  }
});

test('五一时段 · 本人经验条和成熟提示按服务器时钟切换，查看说明不会收获',async()=>{
  const day=Date.parse('2013-04-25T00:00:00+08:00');
  const mayDay={day,windows:[{start:day+13*3600000,end:day+16*3600000},{start:day+18*3600000,end:day+20*3600000}],active:false};
  const {e,farm}=await field('22000017',mature);
  assert.equal(e.get('.farm-may-sign'),null);
  e.tick(5000);await settle();assert.equal(e.requests.at(-1).url,'/api/farm');
  e.ack(e.requests.at(-1),{...farm,mayDay},{serverTime:mayDay.windows[0].start-1000});await settle();
  assert.equal(e.get('.farm-may-sign').textContent,'五一');
  e.get('.farm-xp').click();assert.match(e.get('.farm-notice').textContent,/13—16 点、18—20 点/);
  e.tick(1000);assert.equal(e.get('.farm-may-sign').textContent,'×2');
  e.get('.farm-quick-harvest').emit('pointerenter');
  assert.match(e.get('.farm-plot-tip').textContent,/五一双倍经验 28/);
  e.tick(3*3600000);
  assert.equal(e.get('.farm-may-sign').textContent,'五一');
  assert.doesNotMatch(e.get('.farm-plot-tip').textContent,/双倍/);
  e.tick(2*3600000);assert.equal(e.get('.farm-may-sign').textContent,'×2');
  e.tick(2*3600000);assert.equal(e.get('.farm-may-sign').textContent,'五一');
  e.tick(4*3600000);assert.equal(e.get('.farm-may-sign'),null);
  assert.equal(posts(e).length,0);
});

test('五一时段 · 仅采纳真实收获的双倍经验，旧单可以核对，跨日不重放飘字',async()=>{
  const at=Date.parse('2013-05-01T18:00:00+08:00');
  for(const mode of ['valid','expired','sum','base','bonus','source','plot','birth','farm','instant','replay','missing','header','guest','server']){
    const {e,farm}=await field('22000017',mature);
    const profile={...e.profile,server:1,visitOwner:e.profile.account};
    Object.assign(e.profile,profile);
    e.get('.farm-quick-harvest').click();
    const receiptId='festival',replayed=mode==='replay';
    const mayDay={source:receiptId,at,plot:0,plantedAt:50000,baseXp:14,bonus:14,before:117,after:145};
    if(mode==='expired')mayDay.at+=2*3600000;
    if(mode==='sum')mayDay.after-=10;
    if(mode==='base')mayDay.baseXp+=1;
    if(mode==='bonus')mayDay.bonus*=2;
    if(mode==='source')mayDay.source='other';
    if(mode==='plot')mayDay.plot++;
    if(mode==='birth')mayDay.plantedAt++;
    if(mode==='instant')mayDay.at++;
    const after={...farm,xp:mode==='farm'?140:replayed?160:145,plots:makeFarm().plots,produce:{'22000017':8},
      mayDay:replayed?null:{active:mode!=='header'}};
    const harvest={cropId:'22000017',quantity:8,xp:28,mayDay};
    if(mode==='missing'){delete harvest.mayDay;harvest.xp=14;}
    e.ack(posts(e)[0],after,{profile:{...profile,server:mode==='server'?20:1},readOnly:mode==='guest',serverTime:replayed?at+86400000:at,
      receiptId,harvest,replayed});
    await settle();
    if(mode==='valid')assert.equal(e.get('.farm-pick-burst').textContent,'书页花 +8双倍经验 +28');
    else{
      assert.equal(e.get('.farm-pick-burst'),null);
      if(replayed)assert.match(e.get('.farm-notice').textContent,/没有重复/);
      else{
        const check=e.requests.at(-1);assert.equal(check.url,'/api/farm',mode);
        e.ack(check,after);await settle();assert.match(e.get('.farm-notice').textContent,/核对/);
      }
    }
  }
});

test('农场连收 · 相邻地块保留果实动画，重叠的产量与经验只显示新一笔',async()=>{
 const {e,farm}=await field('22000017',mature);
 const first=farm.plots[0],next=makeFarm().plots;
 next[1]={...first,id:1,plantedAt:50001};
 e.get('.farm-quick-harvest').click();
 e.ack(posts(e)[0],{...farm,xp:131,plots:next,produce:{'22000017':8}},
  {receiptId:'first',harvest:{cropId:first.cropId,quantity:8,xp:14}});
 await settle();
 const older=e.get('.farm-pick-burst');assert.ok(older.querySelector('.farm-pick-number'));
 e.get('.farm-quick-harvest').click();
 assert.equal(posts(e)[1].options.body.plot,1);
 e.ack(posts(e)[1],{...farm,xp:145,plots:makeFarm().plots,produce:{'22000017':16}},
  {receiptId:'second',harvest:{cropId:first.cropId,quantity:8,xp:14}});
 await settle();
 assert.equal(older.querySelector('.farm-pick-number'),null);
 assert.equal(older.querySelectorAll('.farm-plant').length,5);
 assert.equal(e.document.body.querySelectorAll('.farm-pick-number').length,2);
 assert.equal(e.get('.farm-xp-value').textContent,'145');
 e.runTimeout(1550);assert.equal(e.get('.farm-pick-burst'),null);
});
