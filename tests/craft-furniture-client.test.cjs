const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {randomUUID}=require('node:crypto');
const {setup,settle}=require('./helpers/craft-client-fixture.cjs');
const first='30010296',second='30010299';
async function setupBook(){
  const e=setup();
  e.context.BoxSceneLoading={prepareFurniture:async()=>{
    if(!e.context.BoxCraftFurniture)
      vm.runInNewContext(fs.readFileSync(require.resolve('../public/legacy/local-craft-furniture.js'),'utf8'),e.context);
  }};
  e.visits=[];
  e.context.BoxHome={workshopVisit:args=>e.visits.push({...args})};
  const {HOME_MODELS:catalog}=await import('../server/home-model-catalog.mjs');
  e.catalog=catalog;
  e.data=(n,revision=e.profile.revision,owned=false)=>{
    const quantities=Object.fromEntries(catalog.materials.map(m=>[m.id,m.group==='桌椅'?n:0]));
    const furniture=owned?[[first,'音响双人沙发',0,'Infinity']]:[];
    return {profile:{...e.profile,revision,inventory:{...e.profile.inventory,furniture}},
      home:{owner:{account:e.profile.account},inventory:owned?[{itemId:first,owned:1,available:1}]:[],workshop:{quantities}}};
  };
  e.ack=async(n=1)=>{
    await settle();
    const get=e.requests.filter(r=>r.url==='/api/home').at(-1);
    assert.ok(get);assert.equal(get.options.adoptProfile,false);
    e.requests.find(r=>r.url==='/api/home/models')?.resolve(catalog);get.resolve(e.data(n));await settle();
  };
  e.done=body=>{
    const receiptId=randomUUID();
    return {...e.data(0,e.profile.revision+1,true),receiptId,replayed:false,
      receipt:{id:receiptId,requestId:body.requestId,account:e.profile.account,name:'音响双人沙发',
        version:catalog.forging.version,modelId:'32000027',pieceId:first,materials:catalog.forging.costs['桌椅']}};
  };
  return e;
}
function click(e,label){
  const btn=e.button(label);
  assert.ok(btn,label);assert.equal(!!btn.disabled,false,label);btn.click();
}
async function start(id=first,n=1){
  const e=await setupBook(),opened=e.api.open({pieceId:id});await e.ack(n);await opened;return e;
}
test('furniture tab lazy-loads only on demand, covers 27 collections and 126 selectable finished pieces',async()=>{
  const e=await setupBook(),caps=e.api.open();await settle();
  const {craftCatalog}=await import('../server/craft-catalog.mjs'),catalog=craftCatalog();
  e.requests[0].resolve(catalog);await settle();
  e.requests[1].resolve({profile:e.profile,craft:{owner:{account:e.profile.account},recipes:[],materials:{}}});
  await caps;assert.equal(e.context.BoxCraftFurniture,undefined);
  click(e,'家具');await e.ack();
  assert.equal(e.get('.craft-row'),null);
  let total=0;
  for(const room of e.catalog.rooms.filter(r=>!r.video)){
    const list=e.get('.forge-grid');assert.equal(list.children.length,room.pieces.length);
    for(const piece of room.pieces){
      click(e,'选择'+piece.name+'配方');total++;
      assert.equal(e.get('.forge-name').textContent,piece.name);
      assert.match(e.get('.forge-main-art').style.backgroundImage,new RegExp('patterns/'+room.id+'\\.svg'));
    }
    if(!e.button('下一套家具').disabled)click(e,'下一套家具');
  }
  assert.equal(total,126);assert.equal(e.button('下一套家具').disabled,true);
  assert.equal(e.requests.length,4);
  click(e,'盒帽');await settle();
  assert.equal(e.get('.craft-workshop'),null);assert.ok(e.get('.craft-row'));
});
test('selected recipe, honest local costs, explicit confirmation, retry and one signed-off warehouse entry',async()=>{
  const e=await start(),p=e.profile;
  assert.equal(e.requests.length,2);
  assert.match(e.get('.craft-workshop').textContent,/本地配方/);
  assert.match(e.get('.forge-cost').textContent,/粉色颜料.*麻布/);
  click(e,'打造成品');assert.equal(e.requests.length,2);
  const detached=e.button('确认打造音响双人沙发');click(e,'取消打造');
  detached.click();assert.equal(e.requests.length,2);
  click(e,'打造成品');const confirm=e.button('确认打造音响双人沙发');confirm.click();confirm.click();
  const req=e.requests.at(-1),{body}=req.options;
  assert.equal(e.requests.length,3);assert.equal(req.url,'/api/home/action');
  assert.deepEqual({...body},{action:'craftModel',version:'local-pattern-v1',modelId:'32000027',pieceId:first,requestId:body.requestId});
  assert.match(body.requestId,/^[0-9a-f-]{36}$/);assert.equal(e.profile,p);
  req.reject(Error('请求超时'));await settle();assert.equal(e.profile,p);
  click(e,'打造成品');click(e,'确认打造音响双人沙发');
  const retry=e.requests.at(-1);assert.deepEqual({...retry.options.body},{...body});
  retry.resolve(e.done(body));await settle();assert.equal(e.profile.inventory.furniture.length,1);
  assert.equal(e.get('.forge-cost').querySelectorAll('.forge-missing').length,2);
  assert.equal(e.button('打造成品'),undefined);
  click(e,'去摆放');assert.equal(e.api.visible,false);assert.deepEqual(e.visits,[{itemId:first}]);
});
test('missing materials point to the right group without spending, including a selected model other than the first',async()=>{
  const e=await start(second,0);
  assert.equal(e.get('.forge-name').textContent,'多彩架子鼓');
  assert.ok(!e.button('打造成品')||e.button('打造成品').disabled);
  click(e,'去找材料');assert.equal(e.requests.length,2);
  assert.deepEqual(e.visits,[{group:'休闲',pieceId:second}]);assert.equal(e.api.visible,false);
});
test('a swapped receipt, stale detached controls and a response from another account cannot grant or navigate',async()=>{
  for(const mode of ['changed','foreign','old','closed','account']){
    const e=await start(),original=e.profile;
    const find=e.button('去找材料');click(e,'打造成品');click(e,'确认打造音响双人沙发');
    const req=e.requests.at(-1),data=e.done(req.options.body);
    if(mode==='changed')data.receipt.pieceId=second;
    if(mode==='foreign')data.home.owner.account='1000002';
    if(mode==='old')data.profile.revision=0;
    if(mode==='closed')e.api.close();
    if(mode==='account')e.update({...original,account:'7654321'});
    req.resolve(data);await settle();find?.click();
    assert.deepEqual(e.visits,[]);assert.equal(e.profile.inventory.furniture?.length||0,0);
    if(['closed','account'].includes(mode))assert.equal(e.api.visible,false);
  }
});
test('lazy load failure retries, late result never covers the hat page or a closed board',async()=>{
  const e=await setupBook(),prepare=e.context.BoxSceneLoading.prepareFurniture;
  e.context.BoxSceneLoading.prepareFurniture=async()=>{throw Error('样式载入失败');};
  await e.api.open({pieceId:first});await settle();assert.equal(e.requests.length,0);
  assert.match(e.document.body.textContent,/样式载入失败/);
  e.context.BoxSceneLoading.prepareFurniture=prepare;
  click(e,'重新载入家具配方');await settle();e.api.close();await e.ack();
  assert.equal(e.get('.craft-workshop'),null);assert.equal(e.api.visible,false);
});
