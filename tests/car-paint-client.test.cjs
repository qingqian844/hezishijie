const test=require('node:test'),assert=require('node:assert/strict');
const counter=require('./helpers/scene-counter.cjs');
const BoxInventory={carPreview:(id,angle,key,doc)=>doc.createElement('img'),
  vehiclePaint:r=>r?.[2]?.slice(13)||'factory'};
function view(key){
  return {profile:{scene:'1',server:1,account:'7330001',revision:key?5:4,outfit:{hat:'f6'},
    inventory:{items:[],transports:[['f6','直升机',key&&'car-paint-v1:'+key]]}},
    charge:{scene:'1',server:1,account:'7330001',cars:[{id:'f6',name:'直升机',energy:285,riding:true}]}};
}
const start=()=>counter('car-paint','1','#f6',{BoxInventory},view().profile);
test('车库 · 试色、旋转、取消都不写档，核对收据后可恢复原色',async()=>{
  const ui=start();await ui.reply(view());
  assert.equal(ui.btn('确认换色').disabled,true);
  ui.btn('向左转').click();ui.btn('青柠').click();ui.btn('确认换色').click();ui.btn('再想想').click();
  assert.equal(ui.requests.length,1);
  ui.btn('树莓').click();ui.btn('确认换色').click();ui.btn('确定').click();
  const {body,url}=ui.requests[1];
  assert.equal(url,'/api/transport/action');assert.equal(body.paint,'berry');assert.equal(body.before,'factory');
  await ui.reply({...view('berry'),receipt:body,replayed:false});
  assert.equal(ui.adopted.length,1);assert.match(ui.byId('hint').textContent,/已换好：树莓/);
  ui.btn('原色').click();ui.btn('恢复原色').click();ui.btn('确定').click();
  assert.equal(ui.requests[2].body.paint,'factory');assert.equal(ui.requests[2].body.before,'berry');
});
test('车库 · 下车后不可换色，错车收据不采用，离开场景后旧按钮失效',async()=>{
  const x=start(),empty=view();empty.charge.cars[0].riding=false;await x.reply(empty);
  assert.equal(x.btn('青柠'),undefined);x.btn('返回车库').click();assert.equal(x.messages[0].rule,'carPaint');
  const y=start();await y.reply(view());y.btn('青柠').click();y.btn('确认换色').click();y.btn('确定').click();
  await y.reply({...view('mint'),receipt:{...y.requests[1].body,carId:'teacup'},replayed:false});
  assert.equal(y.adopted.length,0);assert.match(y.byId('hint').textContent,/没有核对/);
  const z=start();await z.reply(view());z.btn('青柠').click();const old=z.btn('确认换色');
  z.owner.scene='dada';z.events['box:scenechanged']();old.click();assert.equal(z.requests.length,1);
});
