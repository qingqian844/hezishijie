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
    const list=e.get('.forge-grid'),extra=['32000011','32000018'].includes(room.id)?1:0;
    assert.equal(list.children.length,room.pieces.length+extra);
    assert.equal(list.querySelectorAll('.forge-tile').length,room.pieces.length);
    assert.equal(list.querySelectorAll('.forge-open-set').length,extra);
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

async function openSet({held=30,known=false,toys=false}={}){
  const e=await setupBook(),modelId=toys?'32000018':'32000011',room=e.catalog.rooms.find(r=>r.id===modelId);
  e.context.BoxAPI.adopt({...e.profile,scene:'mushroom1',server:1,visitOwner:e.profile.account});
  const opened=e.api.open({pieceId:room.pieces[0].id});await e.ack();await opened;
  const costs=(toys?[[22000044,'汽车嘟嘟',25],[22000016,'点子草',35],[22000031,'抱抱熊',25],
    [22000001,'棉花',50],[22000043,'七彩小丑',48],[22000012,'竹材',48],[22000029,'转转扇',28],
    [31000009,'七彩油漆桶',10,'休闲'],[31000010,'蜗牛卷尺',4,'休闲']]:
    [[22000016,'点子草',50],[22000018,'蘑菇伞',150],[22000012,'竹材',120],[22000014,'松木',50],[22000013,'桂木',50],
    [31000004,'棉布',13,'卫生'],[31000008,'小铁锤',4,'柜架'],[31000006,'小木刷',4,'柜架'],[31000001,'纸板',7,'卫生']])
    .map(([id,name,quantity,group='农场'],i)=>({id:String(id),name,quantity,group,held,artIndex:i}));
  const version=toys?'bear-playroom-20130531-v1':'mushroom-bath-20130424-v1';
  const plan={version,modelId,where:'mushroom1',space:42,week:null,ribbons:0,costs,known:known?[room.pieces[0].id]:[],order:null};
  e.plan=plan;
  e.preview=()=>({...e.data(0),plan});
  e.receive=body=>{
    const data=e.data(0,e.profile.revision+1),id=randomUUID();
    data.home.inventory=room.pieces.map(p=>({itemId:p.id,owned:1,available:1}));
    data.profile.inventory.furniture=room.pieces.map(p=>[p.id,p.name,0,'Infinity']);
    return {...data,receiptId:id,replayed:false,receipt:{id,version,modelId,kind:'craftSet',room:body.room,
      server:1,requestId:body.requestId,account:e.profile.account,week:null,createdAt:2316,
      pieces:room.pieces.map(p=>p.id),costs:costs.map(({id,quantity})=>({id,quantity}))}};
  };
  click(e,room.name+'整套配方');
  assert.equal(e.requests.at(-1).url,'/api/home/model-set'+(toys?'?modelId=32000018':''));
  e.requests.at(-1).resolve(e.preview());await settle();
  return e;
}

test('整套入口显示九种材料，库存不够或已有单件时不能全套扣料。按来源去互动，保留单件打造',async()=>{
 const e=await openSet();
 assert.equal(e.get('.forge-set').querySelectorAll('.forge-set-row').length,9);
 assert.equal(e.get('.forge-set').querySelectorAll('.short').length,5);
 assert.ok(e.button('整套打造').disabled);
 assert.match(e.get('.forge-set').textContent,/还有 5 种/);
 click(e,'小铁锤 30 / 4，柜架类');
 assert.deepEqual(e.visits,[{group:'柜架',pieceId:'30010123'}]);assert.equal(e.requests.length,3);
 const partial=await openSet({held:150,known:true});
 assert.equal(partial.button('整套打造'),undefined);
 click(partial,'逐件补齐');
 const slider=await openSet();
 click(slider,'下一套家具');assert.equal(slider.get('.forge-set'),null);
 click(slider,'上一套家具');assert.ok(slider.button('蘑菇洗手间整套配方'));
 assert.ok(partial.button('打造成品'));assert.ok(partial.button('蘑菇洗手间整套配方'));
});

test('整套二次确认可退。丢单后先核对，原单重试不更换编号，核对五件入库后才可摆放',async()=>{
 const e=await openSet({held:151});
 click(e,'整套打造');assert.match(e.get('.forge-set-bill').textContent,/使用后剩余.*扣 150/);
 assert.ok(e.button('下一套家具').disabled&&e.button('上一套家具').disabled);
 const stale=e.button('确认打造五件');
 click(e,'取消整套打造');stale.click();assert.equal(e.requests.length,3);
 click(e,'整套打造');const buy=e.button('确认打造五件');buy.click();buy.click();
 assert.equal(e.requests.length,4);
 const req=e.requests.at(-1),body={...req.options.body};
 assert.equal(req.url,'/api/home/action');assert.deepEqual(body,{action:'craftSet',room:'mushroom1',server:1,week:null,
   modelId:'32000011',version:'mushroom-bath-20130424-v1',confirmed:true,requestId:body.requestId});
 req.reject(Error('模拟连接中断'));await settle();click(e,'核对整套记录');
 e.requests.at(-1).resolve(e.preview());await settle();click(e,'整套打造');click(e,'确认打造五件');
 assert.deepEqual({...e.requests.at(-1).options.body},body);
 e.requests.at(-1).resolve(e.receive(body));await settle();
 assert.match(e.get('.forge-set').textContent,/五件已入库/);
 assert.equal(e.profile.inventory.furniture.length,5);
 assert.equal(e.button('下一套家具').disabled,false);
 click(e,'去摆放');assert.deepEqual(e.visits,[{itemId:'30010123'}]);
});

test('整套收据缺项、改价、错号、串账号、错误分榜、缺库存和换场的旧回包不能显示成功',async()=>{
 for(const tamper of [v=>v.receipt.pieces.pop(),v=>v.receipt.costs[1].quantity=1,v=>v.receipt.requestId=randomUUID(),
   v=>v.receipt.account='1234590',v=>v.receipt.sports={itemId:'60015'},v=>v.home.inventory.pop(),v=>v.profile.scene='1']){
  const e=await openSet({held:151});click(e,'整套打造');click(e,'确认打造五件');
  const req=e.requests.at(-1),good=e.receive(req.options.body),bad=structuredClone(good);
  tamper(bad);req.resolve(bad);await settle();
  assert.equal(e.button('去摆放'),undefined);assert.equal(e.profile.inventory.furniture.length,0);
  click(e,'核对整套记录');e.requests.at(-1).resolve({...good,plan:{...e.plan,order:good.receipt,known:good.receipt.pieces}});await settle();
  assert.ok(e.button('去摆放'));assert.equal(e.button('整套打造'),undefined);
 }
});

test('过期的整套材料表不能扣掉另一处新收到的库存，重新核对后才可确认',async()=>{
 const e=await openSet({held:150});
 click(e,'整套打造');const stale=e.button('确认打造五件');
 e.context.BoxAPI.adopt({...e.profile,revision:e.profile.revision+1});
 stale.click();await settle();
 const last=e.requests.at(-1);assert.equal(last.url,'/api/home/model-set');
 const data=e.preview();data.plan.costs[1].held=149;last.resolve(data);await settle();
 assert.ok(e.button('整套打造').disabled);assert.equal(e.requests.filter(r=>r.url==='/api/home/action').length,0);
});

test('儿童节四件套 · 从两种互动材料分别找到泡泡池和抱抱熊，七种收成指向农场',async()=>{
 for(const [text,pieceId,rewardId] of [['七彩油漆桶 0 / 10，小丑泡泡池','30010198','31000009'],
   ['蜗牛卷尺 0 / 4，绒绒抱抱熊','30010196','31000010']]){
  const e=await openSet({held:0,toys:true});
  assert.equal(e.get('.forge-set').querySelectorAll('.short').length,9);
  assert.equal(e.button('整套打造').disabled,true);
  for(const crop of ['竹材 0 / 48，种斑竹','转转扇 0 / 28，种转转扇','汽车嘟嘟 0 / 25，培育种子','七彩小丑 0 / 48，去农场'])
   assert.ok(e.button(crop));
  click(e,text);
  assert.deepEqual(e.visits,[{group:'休闲',pieceId,rewardId}]);
 }
});

test('儿童节四件套 · 只剩四个仓位也能做，旧图纸或错误丝带回包不得当成原单',async()=>{
 for(const tamper of [r=>r.modelId='32000011',r=>r.version='mushroom-bath-20130424-v1',
    r=>r.costs[4].quantity=47,r=>r.pieces.reverse(),r=>r.sports.amount=66]){
  const e=await openSet({held:50,toys:true});
  click(e,'刷新整套库存');
  const plan={...e.plan,space:4,week:900,ribbons:54};
  e.requests.at(-1).resolve({...e.preview(),plan});await settle();
  click(e,'整套打造');assert.match(e.get('.forge-set').textContent,/打造四件家具.*54/);
  click(e,'确认打造四件');
  const req=e.requests.at(-1),body=req.options.body;
  assert.equal(body.modelId,'32000018');assert.equal(body.week,900);
  const good=e.receive(body);
  Object.assign(good.receipt,{week:900,sports:{itemId:'60011',kind:'craft',week:900,amount:54,total:54,plays:4}});
  const bad=structuredClone(good);tamper(bad.receipt);req.resolve(bad);await settle();
  assert.equal(e.button('去摆放'),undefined);
  click(e,'核对整套记录');
  e.requests.at(-1).resolve({...good,plan:{...plan,order:good.receipt,known:good.receipt.pieces}});await settle();
  assert.ok(e.button('去摆放'));assert.equal(e.profile.inventory.furniture.length,4);
  click(e,'去摆放');assert.deepEqual(e.visits,[{itemId:'30010196'}]);
 }
});
