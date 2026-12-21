const test=require('node:test'),assert=require('node:assert/strict');
const {setup,settle}=require('./helpers/garage-client-harness.cjs');
const writes=e=>e.requests.filter(row=>row.options.method==='POST');
async function open(){
 const e=await setup({claimed:true,countGarageRaces:()=>1,friendCharmCase:()=>({owned:['42000024'],guaranteed:false})});
 e.api.openCars();await settle();e.get('.garage-cars-owned').click();
 e.button('装饰').click();await settle();e.button('车饰').click();
 return e;
}

test('车饰试戴和切回涂装都不写入。只能装上获得的款式，刷新后可取下',async()=>{
 const e=await open();
 assert.equal(e.context.document.body.querySelectorAll('.garage-charm-tile').length,8);
 assert.ok(e.get('.garage-charm-progress').textContent.includes('1/8'));
 e.button('皇冠').click();
 assert.equal(e.get('.garage-paint-preview').dataset.charm,'42000031');
 assert.equal(e.button('装上').disabled,true);
 e.button('涂装').click();
 assert.equal(e.get('.garage-paint-preview').dataset.charm,undefined);
 e.button('车饰').click();e.button('流星').click();e.button('取消').click();
 assert.equal(writes(e).length,0);
 e.button('装饰').click();await settle();e.button('车饰').click();e.button('流星').click();
 const apply=e.button('装上');apply.click();apply.click();await settle();
 assert.equal(e.api.mode,'carDetails');assert.equal(writes(e).length,1);
 assert.equal(e.get('.garage-car-detail-image').dataset.charm,'42000024');
 await e.api.refresh();
 e.button('装饰').click();await settle();e.button('车饰').click();e.button('不戴').click();
 assert.equal(e.get('.garage-paint-preview').dataset.charm,undefined);
 assert.equal(e.api.state.cars[0].charmId,'42000024');
 e.button('取下').click();await settle();
 assert.equal(e.api.state.cars[0].charmId,undefined);
 assert.equal(e.api.state.cars[0].charmVersion,2);
 assert.equal(writes(e).length,2);
});

test('回执车型或版本不匹配时不显示换装成功，重新读取以服务端为准',async()=>{
 const e=await open();
 const request=e.context.BoxAPI.request;
 e.context.BoxAPI.request=async(...args)=>{
  const result=await request(...args);
  if(result.fitted)result.fitted.instanceId='other';
  return result;
 };
 e.button('流星').click();e.button('装上').click();await settle();
 assert.equal(e.api.mode,'paint');
 assert.match(e.errors[0].message,/车饰回执/);
 assert.equal(e.api.state.cars[0].charmId,undefined);
 await e.api.refresh();
 assert.equal(e.api.state.cars[0].charmId,'42000024');
 assert.equal(writes(e).length,1);
});

test('车饰只允许清单里的本地图，旧存档和其他物品不触发图片读取',async()=>{
 const e=await open();
 const base=e.context.document.createElement('img');
 for(const id of ['../42000024','42000024.svg','60015',42000024,'',undefined])assert.equal(e.api.dressCar(base,id),base);
 const dressed=e.api.dressCar(base,'42000025');
 assert.equal(dressed.querySelector('.garage-car-charm').src,'/legacy/UI/garage/charms/42000025.svg');
});
