const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const crypto=require('node:crypto');
const {setup,button,FURNITURE,THEMES,settle,source,preview,purchase,shopCard}=require('./helpers/home-client-fixture.cjs');

test('reindeer bed uses its own art and the confirmed authoritative buy action',async()=>{
  const e=setup();await e.open('shop');preview(e,'14196');
  const card=shopCard(e,'14196');assert.match(card.textContent,/麋鹿床/);assert.equal(e.get('.home-purchase-duration').textContent,'永不过期');
  assert.equal(card.querySelector('.home-furniture-individual').style.backgroundImage,'url("/legacy/life/reindeer-bed-v1.png")');
  purchase(e,'14196');const request=e.requests.at(-1);assert.deepEqual(JSON.parse(JSON.stringify(request.options.body)),{action:'buy',itemId:'14196',quantity:1});assert.equal(e.profile.coins,3000);
  e.ack(request,{profile:{...e.profile,coins:2250,revision:2,inventory:{furniture:[['14196','麋鹿床',0,'Infinity']]}},home:{...e.state,inventory:[{itemId:'14196',owned:1,available:1}]}});await settle();button(e,'家具仓库').click();
  assert.match(e.get('.home-card-name').textContent,/麋鹿床/);assert.equal(e.get('.home-warehouse-coins').textContent,'盒币：2250');assert.equal(e.get('.home-preview-count').textContent,'可用 1 / 拥有 1');
});

test('reindeer art is shared by warehouse, gift, placement and inbox; an external bed transfer triggers inventory refresh',async()=>{
  const e=setup({inventory:[{itemId:'14196',owned:2,available:1}],placements:[{id:'deer1',itemId:'14196',x:800,y:500,rotation:180,room:'mushroom1'}]});await e.enter();
  assert.equal(e.get('.home-furniture').style.width,'225px');assert.equal(e.get('.home-furniture-individual').style.transform,'scaleX(-1)');
  await e.open();button(e,'送礼物').click();assert.equal(e.get('.home-gift-preview').querySelector('.home-furniture-individual').style.backgroundImage,'url("/legacy/life/reindeer-bed-v1.png")');assert.equal(e.get('.home-gift-permanent').textContent,'永不过期');e.api.close();
  await e.open('inbox');e.ack(e.requests.at(-1),{gifts:[{id:'gift-deer1',sender:{account:'9001',name:'好友'},itemId:'14196',itemName:'麋鹿床',quantity:1,message:'鹿床',createdAt:1720000000000,readAt:null}]});await settle();assert.equal(e.get('.home-inbox-gift').querySelector('.home-furniture-individual').style.backgroundImage,'url("/legacy/life/reindeer-bed-v1.png")');
  const before=e.requests.length;e.adopt({...e.profile,revision:2,inventory:{furniture:Array.from({length:3},()=>['14196','麋鹿床',0,'Infinity'])}});await settle();assert.equal(e.requests.length,before+1);assert.equal(e.requests.at(-1).url,'/api/home');
  e.ack(e.requests.at(-1),{home:{...e.state,inventory:[{itemId:'14196',owned:3,available:2}]},profile:e.profile});await settle();button(e,'家具仓库').click();assert.equal(e.get('.home-preview-count').textContent,'可用 2 / 拥有 3');
});

test('original yard flower is decoration only, creates no economy/growth requests and does not duplicate',()=>{
  const e=setup();e.api.sceneChanged('home');const flower=e.get('#homeYardFlower');assert.ok(flower);assert.equal(flower.tagName,'span');assert.equal(flower.getAttribute('aria-hidden'),'true');assert.equal(flower.dataset.source,'hua_1');assert.equal(Object.keys(flower.events).length,0);assert.equal(e.requests.length,0);assert.equal(e.profile.coins,3000);e.api.sceneChanged('home');assert.equal(e.get('#homeYardFlower'),flower);assert.equal(e.get('#mapContainer').querySelectorAll('.home-yard-flower').length,1);e.api.close();assert.equal(e.get('#homeYardFlower'),flower);
});

test('yard decoration leaves only on scene exit and interior furniture state still renders',async()=>{
  const e=setup({inventory:[{itemId:'14017',owned:1,available:0}],placements:[{id:'p1',itemId:'14017',x:360,y:400,rotation:0,room:'mushroom1'}]});e.api.sceneChanged('home');assert.ok(e.get('#homeYardFlower'));await e.enter('mushroom1');assert.equal(e.get('#homeYardFlower'),null);assert.equal(e.get('#homeFurniture').querySelectorAll('.home-furniture').length,1);e.api.sceneChanged('homeEarly');assert.equal(e.get('#homeYardFlower'),null);e.api.sceneChanged('farm');assert.equal(e.get('#homeYardFlower'),null);e.api.sceneChanged('home');assert.ok(e.get('#homeYardFlower'));assert.equal(e.get('#homeFurniture'),null);
});

test('six public yard originals preserve exact source bytes; active CSS is stage1 and never a dream/farm sprite',()=>{
  const manifest=JSON.parse(fs.readFileSync(path.join(__dirname,'helpers/yard-flower-checksums.json'),'utf8'));assert.equal(manifest.records.length,6);for(const row of manifest.records){const file=path.join(__dirname,'..',row.asset);assert.equal(crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex'),row.sourceSHA256);assert.equal(row.assetSHA256,row.sourceSHA256);assert.deepEqual(row.alpha,[0,255]);}assert.equal(manifest.records.filter(row=>row.activeRuntime).length,1);assert.equal(manifest.records.find(row=>row.activeRuntime).filename,'hua_1.png');const css=fs.readFileSync(path.join(__dirname,'../public/legacy/local-home.css'),'utf8');assert.match(css,/#mapContainer #homeYardFlower\{[^}]*yard-flower\/hua_1\.png[^}]*pointer-events:none/);assert.doesNotMatch(source,/yard-flower\/hua_[02345]|flowerAction|growFlower/);
});

test('warehouse starts empty and purchases wait for an authoritative wallet and owned count',async()=>{
  const e=setup();await e.open();assert.match(e.get('.home-warehouse-empty').textContent,/还没有家具/);assert.equal(e.profile.coins,3000);
  button(e,'家居店').click();purchase(e);purchase(e);
  const request=e.requests.at(-1);assert.equal(request.url,'/api/home/action');assert.deepEqual(JSON.parse(JSON.stringify(request.options.body)),{action:'buy',itemId:'14017',quantity:1});assert.equal(e.profile.coins,3000);assert.equal(e.state.inventory.length,0);
  e.ack(request,{profile:{...e.profile,coins:2200},home:{...e.state,inventory:[{itemId:'14017',owned:1,available:1}]}});await settle();
  assert.match(e.get('.home-warehouse-coins').textContent,/2200/);button(e,'家具仓库').click();assert.match(e.get('.home-preview-count').textContent,/可用 1 \/ 拥有 1/);
});

test('a denied purchase keeps inventory unchanged and supports a deliberate retry',async()=>{
  const e=setup();await e.open('shop');purchase(e);e.requests.at(-1).reject(Error('盒币不足'));await settle();
  assert.equal(e.state.inventory.length,0);assert.equal(e.profile.coins,3000);assert.equal(e.get('.home-purchase-buy').disabled,false);assert.equal(e.get('.home-status').textContent,'盒币不足');purchase(e);assert.equal(e.requests.at(-1).url,'/api/home/action');
});

test('gift requires selecting an accepted friend and bounds its quantity to unplaced furniture',async()=>{
  const e=setup({inventory:[{itemId:'14017',owned:4,available:2}]});await e.open();button(e,'送礼物').click();
  assert.equal(e.get('.home-gift-count').textContent,'1 个');e.get('.home-gift-plus').click();e.get('.home-gift-plus').click();assert.equal(e.get('.home-gift-count').textContent,'2 个');assert.equal(e.get('.home-gift-plus').disabled,true);
  e.get('.home-gift-panel').fire('submit');assert.match(e.get('.home-gift-status').textContent,/先查找并选择/);assert.equal(e.requests.length,3);assert.equal(e.requests.at(-1).url,'/api/friends');
  await e.friends([{account:'9001',name:'真实好友'}]);
  const input=e.get('.home-gift-account');input.value='9001';input.fire('input');e.get('.home-gift-find').click();assert.equal(e.requests.at(-1).url,'/api/friends');assert.equal(e.get('.home-gift-confirm').disabled,true);
  assert.match(e.get('.home-gift-recipient').textContent,/真实好友9001/);e.get('.home-gift-recipient').click();
  const message=e.get('.home-gift-message');message.value='生日快乐 <script>';message.fire('input');e.get('.home-gift-panel').fire('submit');e.get('.home-gift-panel').fire('submit');
  const request=e.requests.at(-1);assert.equal(request.url,'/api/home/gift');assert.deepEqual(JSON.parse(JSON.stringify(request.options.body)),{recipient:'9001',itemId:'14017',quantity:2,message:'生日快乐 <script>'});assert.equal(e.state.inventory[0].available,2);
  e.ack(request,{home:{...e.state,inventory:[{itemId:'14017',owned:2,available:0}]},profile:e.profile,gift:{id:1}});await settle();
  assert.equal(e.get('#homeGiftLayer'),null);assert.equal(e.state.inventory[0].owned,2);assert.equal(button(e,'送礼物').disabled,true);assert.match(e.get('.home-status').textContent,/真实好友/);
});

test('gift errors preserve recipient and message, and a changed account invalidates the selected recipient',async()=>{
  const e=setup({inventory:[{itemId:'14017',owned:1,available:1}]});await e.open();button(e,'送礼物').click();
  await e.friends([{account:'9001',name:'好友'}]);const account=e.get('.home-gift-account');account.value='9001';account.fire('input');e.get('.home-gift-find').click();e.get('.home-gift-recipient').click();
  const message=e.get('.home-gift-message');message.value='送给你';message.fire('input');e.get('.home-gift-panel').fire('submit');e.requests.at(-1).reject(Error('这件家具已经摆放了'));await settle();
  assert.equal(e.get('.home-gift-message').value,'送给你');assert.match(e.get('.home-gift-recipient').textContent,/好友/);assert.equal(e.get('.home-gift-confirm').disabled,false);assert.match(e.get('.home-gift-status').textContent,/已经摆放/);
  account.value='9002';account.fire('input');const before=e.requests.length;e.get('.home-gift-panel').fire('submit');assert.equal(e.requests.length,before);assert.match(e.get('.home-gift-status').textContent,/先查找并选择/);
});

test('placement renders only its room and dragging sends a clamped bottom anchor, saving only on release',async()=>{
  const e=setup({inventory:[{itemId:'14017',owned:2,available:0}],placements:[{id:'p1',itemId:'14017',x:360,y:400,rotation:0,room:'mushroom1'},{id:'p2',itemId:'14017',x:480,y:430,rotation:0,room:'garden1'}]});await e.enter();
  assert.equal(e.get('#homeFurniture').querySelectorAll('.home-furniture').length,1);const furniture=e.get('.home-furniture');furniture.fire('pointerdown',{clientX:360,clientY:400});const before=e.requests.length;
  furniture.fire('pointermove',{clientX:1800,clientY:900});assert.equal(e.requests.length,before);assert.equal(furniture.style.left,'930px');assert.equal(furniture.style.top,'540px');
  furniture.fire('pointerup',{clientX:1800,clientY:900});const request=e.requests.at(-1);assert.deepEqual(JSON.parse(JSON.stringify(request.options.body)),{action:'move',placementId:'p1',x:930,y:540,rotation:0,room:'mushroom1'});assert.equal(e.state.placements[0].x,360);
  const placements=e.state.placements.map(row=>row.id==='p1'?{...row,x:930,y:540}:row);e.ack(request,{home:{...e.state,placements}});await settle();assert.equal(e.get('.home-furniture').style.left,'930px');
  e.api.sceneChanged('home');assert.equal(e.get('#homeFurniture'),null);
});

test('rotation and store operate on the selected server placement without manufacturing stock',async()=>{
  const e=setup({inventory:[{itemId:'14017',owned:1,available:0}],placements:[{id:'p1',itemId:'14017',x:360,y:400,rotation:0,room:'mushroom1'}]});await e.enter();e.get('.home-furniture').click();
  button(e,'转向','#homeFurniture').click();const rotate=e.requests.at(-1);assert.equal(rotate.options.body.rotation,180);e.ack(rotate,{home:{...e.state,placements:[{...e.state.placements[0],rotation:180}]}});await settle();assert.equal(e.get('.home-furniture-image').style.transform,'scaleX(-1)');
  button(e,'收回','#homeFurniture').click();const store=e.requests.at(-1);assert.deepEqual(JSON.parse(JSON.stringify(store.options.body)),{action:'store',placementId:'p1'});assert.equal(e.state.inventory[0].available,0);
  e.ack(store,{home:{...e.state,placements:[],inventory:[{itemId:'14017',owned:1,available:1}]}});await settle();assert.equal(e.get('#homeFurniture').querySelectorAll('.home-furniture').length,0);assert.equal(e.state.inventory[0].available,1);
});

test('a pending home read cannot reopen a warehouse after the scene changes',async()=>{
  const e=setup();const opening=e.api.showWarehouse();e.api.sceneChanged('1');e.ack(e.requests[0],{furniture:FURNITURE});e.ack(e.requests[1],{home:e.state});await opening;
  assert.equal(e.api.visible,false);assert.equal(e.get('#homeLayer'),null);assert.equal(e.get('#homeFurniture'),null);
});

test('visiting another owner keeps room furniture visible but cannot open the warehouse or edit',async()=>{
  const e=setup({inventory:[{itemId:'14017',owned:1,available:0}],placements:[{id:'friend-bed',itemId:'14017',x:360,y:400,rotation:0,room:'mushroom1'}]});
  e.api.setOwner('9001');assert.equal(await e.api.showWarehouse(),false);assert.equal(e.requests.length,0);assert.equal(e.get('#homeLayer'),null);
  e.api.sceneChanged('mushroom1');assert.equal(e.requests.at(-1).url,'/api/home?owner=9001');
  e.ack(e.requests[0],{furniture:FURNITURE});e.ack(e.requests[1],{home:{...e.state,owner:{account:'9001',name:'好友'}}});await settle();
  const furniture=e.get('.home-furniture');assert.ok(furniture);assert.equal(furniture.dataset.placementId,'friend-bed');const before=e.requests.length;
  furniture.click();furniture.fire('pointerdown',{clientX:360,clientY:400});furniture.fire('pointermove',{clientX:500,clientY:470});furniture.fire('pointerup',{clientX:500,clientY:470});e.key(furniture,'ArrowRight');
  assert.equal(e.get('#homeFurnitureControls'),null);assert.equal(furniture.style.left,'360px');assert.equal(furniture.style.top,'400px');assert.equal(await e.api.showWarehouse('shop'),false);assert.equal(e.requests.length,before);assert.equal(e.get('#homeLayer'),null);assert.deepEqual(e.scenes,[]);
});

test('inbox safely displays actual messages and marking read is an authenticated acknowledgement',async()=>{
  const e=setup();await e.open('inbox');const request=e.requests.at(-1);assert.equal(request.url,'/api/home/inbox');
  e.ack(request,{gifts:[{id:7,sender:{account:'9001',name:'好友<script>'},itemId:'14017',itemName:'梦窝窝小床',quantity:1,message:'<img src=x onerror=alert(1)>',createdAt:1720000000000,readAt:null}]});await settle();
  assert.match(e.get('.home-inbox-body').textContent,/<script>/);assert.equal(e.get('.home-inbox-message').textContent,'<img src=x onerror=alert(1)>');assert.equal(e.get('.home-inbox-gift').querySelectorAll('img').length,0);
  button(e,'我收到了').click();assert.deepEqual(JSON.parse(JSON.stringify(e.requests.at(-1).options.body)),{id:7});assert.equal(e.requests.at(-1).url,'/api/home/inbox/read');
});

test('gift quantity is capped at the same 99 item limit as the server even when 200 items are available',async()=>{
  const e=setup({inventory:[{itemId:'14017',owned:200,available:200}]});await e.open();button(e,'送礼物').click();
  for(let i=0;i<250;i++)e.get('.home-gift-plus').click();
  assert.equal(e.get('.home-gift-count').textContent,'99 个');assert.equal(e.get('.home-gift-plus').disabled,true);
});

test('an older pending home read cannot overwrite a successful purchase',async()=>{
  const e=setup();await e.open('shop');const old={...e.state,inventory:[]};const reading=e.api.refresh(),request=e.requests.at(-1);
  assert.equal(request.options.adoptProfile,false);purchase(e);const buyRequest=e.requests.at(-1);
  e.ack(buyRequest,{home:{...e.state,inventory:[{itemId:'14017',owned:1,available:1}]},profile:{...e.profile,coins:2200}});await settle();
  e.ack(request,{home:old});await reading;button(e,'家具仓库').click();assert.match(e.get('.home-preview-count').textContent,/可用 1 \/ 拥有 1/);
});

test('a rejected furniture move restores the server position and does not keep an unsaved visual draft',async()=>{
  const e=setup({inventory:[{itemId:'14017',owned:1,available:0}],placements:[{id:'p1',itemId:'14017',x:360,y:400,rotation:0,room:'mushroom1'}]});await e.enter();
  const furniture=e.get('.home-furniture');furniture.fire('pointerdown',{clientX:360,clientY:400});furniture.fire('pointermove',{clientX:500,clientY:470});furniture.fire('pointerup',{clientX:500,clientY:470});
  e.requests.at(-1).reject(Error('保存家具位置失败'));await settle();assert.equal(e.get('.home-furniture').style.left,'360px');assert.equal(e.get('.home-furniture').style.top,'400px');assert.equal(e.state.placements[0].x,360);
});

test('older home revision is discarded, reread once, and cannot revert the current balance or furniture quantity',async()=>{
  const e=setup({inventory:[{itemId:'14017',owned:1,available:1}]});await e.open();e.adopt({...e.profile,coins:4321,revision:3});
  const currentHome=e.state;
  const reading=e.api.refresh();e.ack(e.requests.at(-1),{home:{...e.state,inventory:[]},profile:{...e.profile,coins:1000,revision:2,inventory:{furniture:[]}}});await settle();
  assert.equal(e.get('.home-preview-count').textContent,'可用 1 / 拥有 1');assert.equal(e.requests.filter(row=>row.url==='/api/home').length,3);
  e.ack(e.requests.at(-1),{home:currentHome,profile:e.profile});await reading;
  assert.equal(e.profile.coins,4321);assert.equal(e.profile.revision,3);assert.equal(e.get('.home-warehouse-coins').textContent,'盒币：4321');assert.equal(e.get('.home-preview-count').textContent,'可用 1 / 拥有 1');
});

test('external furniture grant refreshes an open warehouse once while position-only profile revisions create no reads',async()=>{
  const e=setup();await e.open();const before=e.requests.length;
  e.adopt({...e.profile,revision:2,x:80,y:300});await settle();assert.equal(e.requests.length,before);
  const granted={...e.profile,revision:3,inventory:{furniture:[['14017','梦窝窝小床',0,'Infinity']]}};
  e.adopt(granted);e.adopt({...granted,revision:4,x:90,y:330});await settle();assert.equal(e.requests.length,before+1);assert.equal(e.requests.at(-1).url,'/api/home');
  e.ack(e.requests.at(-1),{home:{...e.state,inventory:[{itemId:'14017',owned:1,available:1}]},profile:e.profile});await settle();
  assert.equal(e.get('.home-preview-count').textContent,'可用 1 / 拥有 1');assert.match(e.get('.home-status').textContent,/礼物箱/);assert.equal(e.requests.length,before+1);
});

test('local purchase profile adoption is covered by its write response and does not trigger an extra home read',async()=>{
  const e=setup();await e.open('shop');purchase(e);const request=e.requests.at(-1),count=e.requests.length;
  const updated={...e.profile,coins:2200,revision:2,inventory:{furniture:[['14017','梦窝窝小床',0,'Infinity']]}};
  e.ack(request,{profile:updated,home:{...e.state,inventory:[{itemId:'14017',owned:1,available:1}]}});await settle();
  assert.equal(e.requests.length,count);button(e,'家具仓库').click();assert.equal(e.get('.home-preview-count').textContent,'可用 1 / 拥有 1');assert.equal(e.get('.home-warehouse-coins').textContent,'盒币：2200');
});

test('a second stale home read fails safely after one retry and never recurses indefinitely',async()=>{
  const e=setup({inventory:[{itemId:'14017',owned:1,available:1}]});await e.open();e.adopt({...e.profile,revision:3});
  const reading=e.api.refresh(),rejected=assert.rejects(reading,/正在同步/);const before=e.requests.length;
  const stale={home:{...e.state,inventory:[]},profile:{...e.profile,revision:2,inventory:{furniture:[]}}};
  e.ack(e.requests.at(-1),stale);await settle();assert.equal(e.requests.length,before+1);e.ack(e.requests.at(-1),stale);await rejected;await settle();
  assert.equal(e.requests.length,before+1);assert.equal(e.get('.home-preview-count').textContent,'可用 1 / 拥有 1');
});

test('a real incoming gift during a local write is deferred and reread after that write completes',async()=>{
  const e=setup();await e.open('shop');purchase(e);const request=e.requests.at(-1),before=e.requests.length;
  const purchased={...e.profile,coins:2200,revision:2,inventory:{furniture:[['14017','梦窝窝小床',0,'Infinity']]}};
  const received={...purchased,revision:3,inventory:{furniture:[...purchased.inventory.furniture,['14017','梦窝窝小床',0,'Infinity']]}};
  e.adopt(received);await settle();assert.equal(e.requests.length,before);
  e.ack(request,{profile:purchased,home:{...e.state,inventory:[{itemId:'14017',owned:1,available:1}]}});await settle();
  assert.equal(e.requests.length,before+1);assert.equal(e.requests.at(-1).url,'/api/home');
  e.ack(e.requests.at(-1),{profile:received,home:{...e.state,inventory:[{itemId:'14017',owned:2,available:2}]}});await settle();
  button(e,'家具仓库').click();assert.equal(e.get('.home-preview-count').textContent,'可用 2 / 拥有 2');assert.equal(e.profile.revision,3);
});

test('the four source tabs paginate only the supported inventory and wallpaper catalog',async()=>{
  const e=setup({inventory:FURNITURE.map(item=>({itemId:item.id,owned:1,available:1}))});await e.open();
  assert.deepEqual(e.get('.home-warehouse-tabs').querySelectorAll('button').map(row=>row.textContent),['家具','样板房','材料','家居店']);
  assert.equal(e.get('.home-furniture-grid').querySelectorAll('.home-furniture-card').length,6);assert.equal(e.get('.home-drawer-page').textContent,'1/2');
  assert.equal(e.get('.home-card-duration').textContent,'永不过期');assert.equal(e.get('.home-drawer-next').disabled,false);
  e.get('.home-drawer-next').click();assert.equal(e.get('.home-furniture-grid').querySelectorAll('.home-furniture-card').length,1);assert.equal(e.get('.home-preview-name').textContent,'麋鹿床');assert.equal(e.get('.home-card-duration').textContent,'永不过期');
  button(e,'样板房').click();assert.equal(e.get('.home-drawer-page').textContent,'0/0');assert.equal(e.get('.home-furniture-grid').querySelectorAll('.home-furniture-card').length,0);assert.match(e.get('.home-warehouse-empty').textContent,/目录尚未开放/);
  button(e,'材料').click();assert.equal(e.get('.home-drawer-prev').disabled,true);assert.equal(e.get('.home-drawer-next').disabled,true);assert.equal(e.requests.length,2);
  button(e,'家居店').click();assert.equal(e.get('.home-drawer-page').textContent,'1/1');assert.equal(e.get('.home-furniture-grid').querySelectorAll('.home-furniture-card').length,10);
  button(e,'全部商品').click();assert.equal(e.get('.home-drawer-page').textContent,'1/5');
  e.get('.home-drawer-next').click();assert.equal(e.get('.home-drawer-page').textContent,'2/5');assert.equal(e.get('.home-furniture-grid').querySelectorAll('.home-furniture-card').length,10);
  e.get('.home-drawer-next').click();assert.equal(e.get('.home-drawer-page').textContent,'3/5');assert.equal(e.get('.home-furniture-grid').querySelectorAll('.home-furniture-card').length,10);
  e.get('.home-drawer-next').click();assert.equal(e.get('.home-drawer-page').textContent,'4/5');assert.equal(e.get('.home-furniture-grid').querySelectorAll('.home-furniture-card').length,10);
  e.get('.home-drawer-next').click();assert.equal(e.get('.home-drawer-page').textContent,'5/5');assert.equal(e.get('.home-furniture-grid').querySelectorAll('.home-furniture-card').length,9);
  const themeCard=shopCard(e,'local-summer-starry');assert.ok(themeCard);themeCard.click();assert.equal(e.get('.home-purchase-name').textContent,'夏日星空');assert.equal(e.get('.home-purchase-duration').textContent,'有效期：30天');
  button(e,'取消','#homePurchaseLayer').click();button(e,'墙面').click();assert.equal(e.get('.home-drawer-page').textContent,'1/1');assert.equal(shopCard(e,'local-summer-starry').textContent,'夏日星空30天有效1200');assert.equal(shopCard(e,'local-summer-starry').querySelector('.home-shop-price').getAttribute('aria-label'),'1200 盒币');
});

test('gift friend row uses accepted relationships, actual paging and explicit nickname selection',async()=>{
  const e=setup({inventory:[{itemId:'14017',owned:1,available:1}]});await e.open();button(e,'送礼物').click();
  const friends=Array.from({length:9},(_,i)=>({account:String(9000+i),name:i===6?'小花<script>':'好友'+i}));
  await e.friends([...friends,friends[0],{account:e.profile.account,name:'自己'},{account:'bad-account',name:'无效'}],{incoming:[{sender:{account:'9999',name:'未接受'}}],outgoing:[{recipient:{account:'8888',name:'申请中'}}]});
  assert.equal(e.get('.home-gift-recipients').querySelectorAll('.home-gift-recipient').length,4);assert.equal(e.get('.home-gift-friends-page').textContent,'1/3');assert.equal(e.get('.home-gift-confirm').disabled,true);
  e.get('.home-gift-next').click();assert.equal(e.get('.home-gift-friends-page').textContent,'2/3');assert.equal(e.get('.home-gift-recipients').querySelectorAll('.home-gift-recipient')[2].dataset.account,'9006');
  e.get('.home-gift-recipients').querySelectorAll('.home-gift-recipient')[2].click();assert.equal(e.get('.home-gift-confirm').disabled,false);assert.equal(e.get('.home-recipient-select').checked,false);
  const search=e.get('.home-gift-account');search.value='小花';search.fire('input');assert.equal(e.get('.home-gift-confirm').disabled,true);assert.equal(e.get('.home-gift-friends-page').textContent,'1/1');assert.equal(e.get('.home-gift-recipient').textContent,'小花<script>9006');assert.equal(e.get('.home-gift-recipient').querySelectorAll('script').length,0);
  const before=e.requests.length;e.get('.home-gift-find').click();assert.equal(e.requests.length,before);assert.equal(e.get('.home-gift-confirm').disabled,true);
  e.get('.home-recipient-select').fire('change');assert.equal(e.get('.home-recipient-select').checked,true);e.get('.home-gift-panel').fire('submit');assert.equal(e.requests.at(-1).options.body.recipient,'9006');
});

test('a closed gift window cannot adopt a late friend read and new windows require a fresh accepted list',async()=>{
  const e=setup({inventory:[{itemId:'14017',owned:1,available:1}]});await e.open();button(e,'送礼物').click();const oldRead=e.requests.at(-1);
  e.get('.home-gift-cancel').click();button(e,'送礼物').click();const newRead=e.requests.at(-1);assert.notEqual(oldRead,newRead);
  e.ack(oldRead,{friends:[{account:'9001',name:'旧名单'}]});await settle();assert.match(e.get('.home-recipient-help').textContent,/正在读取/);assert.equal(e.get('.home-gift-confirm').disabled,true);
  e.ack(newRead,{friends:[]});await settle();assert.match(e.get('.home-recipient-help').textContent,/还没有好友/);assert.equal(e.get('.home-gift-confirm').disabled,true);assert.equal(e.get('.home-gift-friends-page').textContent,'0/0');
});

test('a failed friend read supports retry without arbitrary account lookup or losing the gift message',async()=>{
  const e=setup({inventory:[{itemId:'14017',owned:1,available:1}]});await e.open();button(e,'送礼物').click();e.requests.at(-1).reject(Error('好友名单读取失败'));await settle();
  const message=e.get('.home-gift-message');message.value='这次送给小花';message.fire('input');const search=e.get('.home-gift-account');search.value='小花';search.fire('input');e.get('.home-gift-find').click();
  assert.equal(e.requests.at(-1).url,'/api/friends');assert.equal(e.get('.home-gift-confirm').disabled,true);await e.friends([{account:'9001',name:'小花'}]);assert.equal(e.get('.home-gift-message').value,'这次送给小花');e.get('.home-gift-recipient').click();e.get('.home-gift-panel').fire('submit');assert.equal(e.requests.at(-1).options.body.message,'这次送给小花');
});

test('wallpaper purchase waits for server acknowledgement and retries with the same receipt UUID',async()=>{
  const e=setup();await e.open('shop');button(e,'墙面').click();const before=e.requests.length;shopCard(e,'local-summer-starry').click();assert.equal(e.requests.length,before);assert.equal(e.get('.home-purchase-name').textContent,'夏日星空');assert.equal(e.get('.home-purchase-price').textContent,'1200 盒币');e.get('.home-purchase-panel').fire('submit');const failed=e.requests.at(-1);
  assert.equal(failed.options.body.action,'buyTheme');assert.equal(failed.options.body.itemId,'local-summer-starry');assert.equal(failed.options.body.quantity,1);assert.match(failed.options.body.requestId,/^[0-9a-f-]{36}$/);
  assert.equal(e.profile.coins,3000);assert.equal(e.state.themeInventory.length,0);failed.reject(Error('请求暂时没有收到回执'));await settle();assert.match(e.get('.home-purchase-status').textContent,/没有收到回执/);e.get('.home-purchase-panel').fire('submit');const retried=e.requests.at(-1);assert.equal(retried.options.body.requestId,failed.options.body.requestId);
  const instance={id:'theme-instance-1',themeId:'local-summer-starry',name:'夏日星空',status:'owned',remainingMs:30*86400000,purchasedAt:Date.now(),expiresAt:Date.now()+30*86400000,room:null};
  e.ack(retried,{profile:{...e.profile,coins:1800,revision:2},home:{...e.state,themeInventory:[instance]}});await settle();assert.equal(e.get('#homePurchaseLayer'),null);assert.equal(e.profile.coins,1800);button(e,'家具仓库').click();button(e,'墙面').click();assert.equal(e.get('.home-preview-name').textContent,'夏日星空');assert.equal(e.get('.home-card-duration').textContent,'30天');assert.equal(button(e,'进入小屋').disabled,false);
  button(e,'样板房').click();assert.equal(e.get('.home-furniture-grid').querySelectorAll('.home-furniture-card').length,0);
});

test('closing purchase confirmation sends no payment and leaving the room closes the dialog',async()=>{
  const e=setup();await e.open('shop');button(e,'墙面').click();const before=e.requests.length;shopCard(e,'local-summer-starry').click();button(e,'取消','#homePurchaseLayer').click();assert.equal(e.requests.length,before);assert.equal(e.get('#homePurchaseLayer'),null);assert.equal(e.profile.coins,3000);
  shopCard(e,'local-summer-starry').click();e.api.sceneChanged('1');assert.equal(e.get('#homePurchaseLayer'),null);assert.equal(e.get('#homeLayer'),null);assert.equal(e.requests.length,before);
});

test('wallpaper equip preserves furniture, excludes unusable copies, and emits only acknowledged room state',async()=>{
  const now=Date.now(),instance={id:'theme-instance-1',themeId:'local-summer-starry',name:'夏日星空',status:'owned',remainingMs:86400000,purchasedAt:now,expiresAt:now+86400000,room:null};
  const e=setup({inventory:[{itemId:'14017',owned:1,available:0}],placements:[{id:'p1',itemId:'14017',x:360,y:400,rotation:0,room:'mushroom1'}],themeInventory:[instance,{...instance,id:'expired',status:'expired',remainingMs:0},{...instance,id:'unavailable',status:'unavailable'}]});await e.enter();await e.open();button(e,'墙面').click();
  const cards=e.get('.home-furniture-grid').querySelectorAll('.home-item-card');assert.equal(cards.length,3);assert.equal(cards[1].querySelector('.home-item-action').disabled,true);assert.equal(cards[2].querySelector('.home-item-action').disabled,true);
  cards[0].querySelector('.home-item-action').click();const equip=e.requests.at(-1);assert.deepEqual(JSON.parse(JSON.stringify(equip.options.body)),{action:'equipTheme',instanceId:'theme-instance-1',room:'mushroom1'});assert.equal(e.api.activeTheme,null);
  const active={...instance,room:'mushroom1',sceneImage:THEMES[0].sceneImage};e.ack(equip,{home:{...e.state,activeThemes:{mushroom1:active},themeInventory:[active,...e.state.themeInventory.slice(1)]}});await settle();assert.equal(e.api.activeTheme.id,'theme-instance-1');assert.equal(e.get('#homeFurniture').querySelectorAll('.home-furniture').length,1);assert.equal(e.events.at(-1).type,'box:hometheme');assert.equal(e.events.at(-1).detail.scene,'mushroom1');
  button(e,'取消使用').click();const remove=e.requests.at(-1);assert.deepEqual(JSON.parse(JSON.stringify(remove.options.body)),{action:'unequipTheme',room:'mushroom1'});assert.equal(e.api.activeTheme.id,'theme-instance-1');e.ack(remove,{home:{...e.state,activeThemes:{mushroom1:null}}});await settle();assert.equal(e.api.activeTheme,null);assert.equal(e.events.at(-1).detail.theme,null);
});

test('wallpaper expiry requests real server state, retries network failures, and cancels on owner change',async()=>{
  const active={id:'theme-instance-1',themeId:'local-summer-starry',name:'夏日星空',status:'owned',remainingMs:400,expiresAt:Date.now()+400,room:'mushroom1',sceneImage:THEMES[0].sceneImage};
  const e=setup({activeThemes:{mushroom1:active}});await e.enter();const expiry=[...e.timers].find(([,timer])=>timer.delay===500);assert.ok(expiry);const before=e.requests.length;e.fireTimer(expiry[0]);assert.equal(e.requests.length,before+1);assert.equal(e.requests.at(-1).url,'/api/home');assert.equal(e.api.activeTheme.id,active.id);
  e.requests.at(-1).reject(Error('网络暂时中断'));await settle();const retry=[...e.timers].find(([,timer])=>timer.delay===30000);assert.ok(retry);e.fireTimer(retry[0]);e.ack(e.requests.at(-1),{home:{...e.state,activeThemes:{mushroom1:null}}});await settle();assert.equal(e.api.activeTheme,null);assert.equal(e.events.at(-1).detail.theme,null);
  const reading=e.api.refresh();e.ack(e.requests.at(-1),{home:{...e.state,activeThemes:{mushroom1:active}}});await reading;e.api.setOwner('9001');assert.equal(e.api.activeTheme,null);assert.equal(e.events.at(-1).detail.owner,'9001');assert.equal(e.events.at(-1).detail.theme,null);assert.equal([...e.timers.values()].some(timer=>timer.delay===500),false);
});

test('episode 3 renewal uses the clicked copy and server price, keeps its request id on a lost response',async()=>{
  const {HOME_THEMES}=await import('../server/home-theme-catalog.mjs');
  const copy={id:'instance-ocean',themeId:'local-ocean',status:'expired',expiresAt:1700000000000,remainingMs:0,room:null};
  const e=setup({themeCatalog:HOME_THEMES,themeInventory:[copy]});
  await e.open();const renew=e.get('.home-card-renew');
  assert.equal(renew.getAttribute('aria-label'),'续期蓝色海洋');
  renew.click();
  assert.equal(e.get('.home-purchase-duration').textContent,'续期：30 天');
  assert.equal(e.get('.home-purchase-price').textContent,'720 盒币');
  e.get('.home-purchase-panel').fire('submit');const first=e.requests.at(-1);
  assert.equal(first.options.body.action,'renewTheme');assert.equal(first.options.body.price,720);
  assert.equal(first.options.body.instanceId,copy.id);assert.equal(first.options.body.expiresAt,copy.expiresAt);
  assert.ok(first.options.body.requestId);first.reject(Error('网络开小差了'));await settle();
  e.get('.home-purchase-panel').fire('submit');const second=e.requests.at(-1);
  assert.notEqual(first,second);assert.equal(second.options.body.requestId,first.options.body.requestId);
  const next={...copy,status:'owned',remainingMs:30*86400000,expiresAt:1900000000000};
  e.ack(second,{profile:{...e.profile,coins:2280,revision:2},home:{...e.state,themeInventory:[next]}});await settle();
  assert.equal(e.profile.coins,2280);assert.equal(e.get('#homePurchaseLayer'),null);
  assert.match(e.get('.home-card-duration').textContent,/30天/);
});
test('music week switches the old preview to a real discounted wallpaper and forwards the wallet receipt',async()=>{
  const {HOME_THEMES}=await import('../server/home-theme-catalog.mjs');
  const e=setup({themeCatalog:HOME_THEMES});let result;
  e.context.BoxCrystals={capture:()=>({}),accept:data=>{result=data;},snapshot:{balance:195},status:'ready'};
  await e.open('wallpaperShop');assert.equal(e.get('.home-furniture-grid').querySelectorAll('.home-furniture-card').length,10);
  button(e,'折扣').click();
  assert.ok(!shopCard(e,'preview-off-keyboard'));const music=shopCard(e,'local-paradise');
  assert.equal(music.querySelector('s').textContent,'239');
  assert.equal(music.querySelector('.home-shop-discount-badge').textContent,'8折');
  music.click();assert.equal(e.get('.home-purchase-price').textContent,'191 盒晶');
  e.get('.home-purchase-panel').fire('submit');
  const req=e.requests.at(-1),body=req.options.body;
  assert.equal(body.currency,'crystals');assert.equal(body.price,191);assert.equal(body.itemId,'local-paradise');
  assert.ok(body.requestId);
  e.ack(req,{home:e.state,profile:{...e.profile,revision:2},boxCrystals:{balance:4}});
  await settle();assert.equal(result.boxCrystals.balance,4);assert.equal(e.profile.coins,3000);
});

test('第一集 16:13 家居店：抽屉保留至墙面首页就绪，取消不重读、不扣费',async()=>{
  const {HOME_THEMES}=await import('../server/home-theme-catalog.mjs');
  const e=setup({themeCatalog:HOME_THEMES,rules:{homeCheckout:true}});
  await e.enter();await e.open('warehouse');
  const art=require('./helpers/paper-loading.cjs')(e.context),reads=e.requests.length;
  let walletReads=0;e.context.BoxCrystals={async refresh(){walletReads++;}};
  const tab=button(e,'家居店');tab.focus();tab.click();tab.click();
  assert.equal(art.images.length,12);
  assert.ok(e.get('.home-warehouse-tabs'));assert.equal(e.get('.home-shop'),null);
  assert.equal(e.get('.box-paper-shade').parentNode,e.get('#homeLayer'));
  assert.equal(e.get('.box-paper-loading'),null);
  for(const im of art.images){
    assert.ok(fs.existsSync(path.join(__dirname,'../public',im.src)),im.src);
    assert.doesNotMatch(im.src,/lights-/);
  }
  for(const im of art.images.slice(0,9))im.resolve();
  await settle();art.paint();assert.equal(e.get('.box-paper-meter').textContent,'75%');
  e.get('.box-paper-cancel').click();await settle();
  assert.equal(e.context.document.activeElement,tab);assert.equal(walletReads,0);
  assert.equal(e.get('.home-shop'),null);assert.equal(art.tasks.size,0);
  tab.click();art.loaded();await settle();art.paint();
  assert.equal(e.get('.box-paper-loading'),null);assert.ok(e.get('.home-shop'));
  assert.ok(shopCard(e,'local-paradise'));assert.equal(walletReads,1);
  assert.equal(e.requests.length,reads);assert.equal(e.profile.coins,3000);
});
test('家居店直达共用一次小家读取，提前离开后旧请求不能重开面板',async()=>{
  const e=setup();await e.enter();
  const art=require('./helpers/paper-loading.cjs')(e.context),reads=e.requests.length;
  const first=e.api.showWarehouse('shop'),old=e.requests.at(-1);
  assert.equal(art.images.length,12);assert.equal(e.requests.length,reads+1);
  for(const im of art.images)assert.ok(fs.existsSync(path.join(__dirname,'../public',im.src)),im.src);
  art.loaded();await settle();art.paint();
  assert.equal(e.get('.box-paper-meter').textContent,'92%');
  e.api.sceneChanged('home');
  assert.equal(await first,false);assert.equal(e.get('#homeLayer'),null);
  const second=e.api.showWarehouse('shop');art.loaded();e.ack(old,{home:e.state});await settle();
  assert.ok(e.get('.box-paper-shade'));
  e.ack(e.requests.at(-1),{home:e.state});assert.equal(await second,true);
  assert.ok(e.get('.home-shop'));assert.equal(e.get('.box-paper-shade'),null);
  assert.equal(e.requests.length,reads+2);
});

test('家居店不预载目录中的非本地墙纸；缓存命中也须等待本次小家数据',async()=>{
  const e=setup({rules:{homeCheckout:true},themeCatalog:[{...THEMES[0],image:'https://example.invalid/wallpaper.png'}]});
  await e.enter();
  const art=require('./helpers/paper-loading.cjs')(e.context,{naturalWidth:100,naturalHeight:100});
  const task=e.api.showWarehouse('shop');e.ack(e.requests.at(-1),{home:e.state});
  assert.equal(art.images.length,2);assert.ok(art.images.every(p=>p.src.startsWith('/legacy/')));
  art.loaded();assert.equal(await task,true);e.api.close();
  const another=e.api.showWarehouse('shop');art.paint();
  assert.equal(art.images.length,2);assert.equal(e.get('.box-paper-meter').textContent,'67%');
  assert.equal(e.get('.home-warehouse').hidden,true);
  e.requests.at(-1).reject(Error('家具读取失败'));
  assert.equal(await another,false);
  assert.equal(e.get('.box-paper-shade'),null);
  assert.ok(!e.get('.home-shop').hidden);assert.match(e.get('.home-status').textContent,/家具读取失败/);
});
