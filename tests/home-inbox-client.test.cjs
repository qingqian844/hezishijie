const test=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm'),path=require('node:path'),fs=require('node:fs');
const {setup,button,settle}=require('./helpers/home-client-fixture.cjs');
const source=fs.readFileSync(path.join(__dirname,'../public/legacy/local-home-inbox.js'),'utf8');
const A='1012121',B='2233445',C='2233556',time=1700000000000;
const base='/api/home/inbox',summary=base+'?summary=1',send='/api/home/gift';
const gift=(id='letter-1',fields={})=>({id,sender:{account:B,name:'小明'},recipient:{account:A,name:'我'},
  itemId:'14021',itemName:'木木小凳',quantity:1,message:'祝你开心',createdAt:time,readAt:null,canReturn:false,returnedAt:null,...fields});
const read=(id,fields)=>gift(id,{readAt:time+1,canReturn:true,...fields});
const stats=(total=1,unread=total,latest=total?'letter-1':null)=>({account:A,total,unread,latest,serverTime:time+5});
const page=(gifts,extra={})=>({...stats(gifts.length,gifts.filter(g=>g.readAt==null).length,gifts[0]?.id??null),next:null,gifts,...extra});
function make({scene='home',stock=2,delayLoad=false}={}){
  const inventory=[{itemId:'14017',owned:stock,available:stock},{itemId:'14021',owned:1,available:0},
    {itemId:'30010001',owned:1,available:1}];
  const e=setup({inventory,initialScene:scene,rules:{homeCheckout:true}}),c=e.context;
  e.profile.server=1;const live=[];
  c.BoxOnline={async ensureSceneProfile(options){live.push(options);assert.ok(options.isCurrent());}};
  if(!delayLoad)vm.runInNewContext(source,c);
  const find=label=>button(e,label);
  const hit=label=>{const b=find(label);assert.ok(b,label);assert.equal(b.disabled,false,label);b.click();return b;};
  const pending=url=>e.requests.filter(x=>x.url===url&&!x.answered);
  const current=url=>{const x=pending(url)[0];assert.ok(x,url+' 缺失 '+e.requests.map(x=>x.url));return x;};
  const ack=async(req,data)=>{if(typeof req==='string')req=current(req);req.answered=true;e.ack(req,data);await settle();};
  const reject=async(req,code)=>{req.answered=true;req.reject(Object.assign(Error(code||'断线'),code?{code,status:409}:{}));await settle();};
  const writes=()=>e.requests.filter(x=>x.options?.method==='POST');
  const open=async(rows=[read()])=>{
    await e.open('inbox');await settle();
    for(const x of pending(summary))await ack(x,stats(rows.length,rows.filter(g=>g.readAt==null).length,rows[0]?.id??null));
    await ack(base,page(rows));
  };
  const choose=async()=>{
    hit('回赠');await ack('/api/friends',{friends:[{account:C,name:'小明'},{account:B,name:'改名了'}]});
    assert.match(e.get('.hm-peer').textContent,/改名了.*2233445/);
    const options=e.get('.hm-choices').querySelectorAll('button');
    assert.deepEqual(options.map(el=>el.dataset.itemId),['14017']);
    options[0].click();
  };
  const order=async()=>{
    await open();await choose();hit('增加回赠数量');
    const msg=e.get('.hm-message');msg.value=' 谢谢你的礼物 ';msg.fire('input');
    hit('核对回赠');assert.equal(writes().length,0);assert.match(e.get('.hm-review').textContent,/梦窝窝小床 × 2/);
    const confirm=hit('确认回赠');confirm.click();await settle();return current(send);
  };
  function receipt(req,extra={}){
    const b=req.options.body,owned=stock-b.quantity;
    return {serverTime:time+5,replayed:false,requestId:b.requestId,replyTo:b.replyTo,
      gift:{id:'00000000-0000-4000-8000-000000000040',itemName:'梦窝窝小床',itemId:b.itemId,quantity:b.quantity,
        message:b.message,sender:{account:A,name:'我'},recipient:{account:B,name:'改名了'},createdAt:time+3,readAt:null},
      profile:{...e.profile,revision:2,inventory:{furniture:Array(owned).fill(['14017','梦窝窝小床',0,'Infinity'])}},
      home:{...e.state,inventory:[{itemId:b.itemId,owned,available:owned}]},...extra};
  }
  return {...e,c,live,find,hit,ack,reject,current,pending,writes,open,choose,order,receipt};
}

test('礼物箱 · 仅本人六个小家入口查未读，跨房间旧回复不覆盖，来访者看不到入口',async()=>{
  const e=make();
  for(const scene of ['home','homeEarly','mushroom1','garden1','bear1','strawberry1']){
    e.api.sceneChanged(scene);await settle();
    assert.ok(e.get('.home-tool-present'));
    const r=e.current(summary);assert.equal(r.options.adoptProfile,false);
    await e.ack(r,stats(120,103));
    assert.equal(e.get('.home-tool-present').dataset.unread,'99+');
    assert.match(e.get('.home-tool-present').getAttribute('aria-label'),/103/);
  }
  e.api.sceneChanged('home');await settle();const late=e.current(summary);
  e.api.sceneChanged('homeEarly');await settle();await e.ack(e.pending(summary)[1],stats(3,1));
  await e.ack(late,stats(1,0));assert.equal(e.get('.home-tool-present').dataset.unread,'1');
  e.api.setOwner(B);await settle();assert.equal(e.get('.home-tool-present'),null);
  assert.equal(await e.api.showWarehouse('inbox'),false);assert.equal(e.pending(summary).length,0);
  assert.equal(e.writes().length,0);
});
test('礼物箱 · 未开仓库的院子仍能收到通知，不因移动而反复读取',async()=>{
  const e=make();e.api.sceneChanged('home');await settle();await e.ack(summary,stats(0));
  const same={...e.profile,x:30,revision:2};e.adopt(same);await settle();
  assert.equal(e.pending(summary).length,0);
  const granted={...same,revision:3,inventory:{furniture:[...same.inventory.furniture,['14021','木木小凳',0,'Infinity']]}};
  e.adopt(granted);e.adopt({...granted,revision:4,x:31});await settle();
  assert.equal(e.pending(summary).length,1);await e.ack(summary,stats());
  assert.equal(e.get('.home-tool-present').dataset.unread,'1');
  assert.equal(e.pending(base).length,0);assert.equal(e.writes().length,0);
});
test('礼物箱 · 逐件人工确认，收到回单才消红点，不改背包也不自动回赠',async()=>{
  const e=make(),other=gift('letter-2');await e.open([gift(),other]);
  assert.equal(e.writes().length,0);assert.equal(e.get('.home-tool-present').dataset.unread,'2');
  const btn=e.hit('我收到了');btn.click();const mark=e.current(base+'/read');
  assert.deepEqual({...mark.options.body},{id:'letter-1'});
  assert.equal(e.get('.home-tool-present').dataset.unread,'2');
  await e.ack(mark,{...stats(2,1),gift:read()});assert.ok(e.find('回赠'));
  assert.equal(e.get('.home-tool-present').dataset.unread,'1');
  e.hit('我收到了');await e.ack(base+'/read',{...stats(2,0),gift:read(other.id,{canReturn:false})});
  assert.equal(e.get('.home-tool-present').dataset.unread,undefined);assert.equal(e.find('我收到了'),undefined);
  assert.equal(e.c.BoxAPI.getProfile().revision,1);assert.equal(e.writes().length,2);
});
test('礼物箱 · 翻至第 101 封，同毫秒以末条标识翻页，插入新信后回到最新',async()=>{
  const e=make(),first=Array.from({length:100},(_,i)=>read('id-'+i));
  const last=gift('oldest',{itemId:'unknown'}),next=first.at(-1).id;
  await e.open();e.hit('刷新来礼');await e.ack(base,page(first,{total:101,unread:1,next}));
  e.hit('下一页');await e.ack(base+'?before='+next,page([last],{total:101,latest:'id-0'}));
  assert.equal(e.get('.home-inbox-gift').dataset.giftId,last.id);
  assert.equal(e.get('.home-inbox-gift').querySelector('.home-furniture-image'),null);
  e.hit('我收到了');await e.ack(base+'/read',{...stats(102,1,'fresh'),gift:read(last.id,{itemId:last.itemId})});
  const fresh=gift('fresh',{message:'<b>新件</b>'});await e.ack(base,page([fresh],{total:102}));
  assert.equal(e.get('.home-inbox-gift').dataset.giftId,'fresh');
  assert.equal(e.get('.home-inbox-message').textContent,'<b>新件</b>');assert.equal(e.get('.home-inbox-message').querySelector('b'),null);
  assert.equal(e.writes().length,1);
});
test('礼物箱 · 确认只按原盒号，使用未摆放库存，来件和数字调节都不直接寄出',async()=>{
  const e=make(),r=await e.order(),b=r.options.body;
  assert.equal(r.options.adoptProfile,false);
  assert.deepEqual({...b},{action:'returnGift',replyTo:'letter-1',recipient:B,itemId:'14017',quantity:2,
    message:'谢谢你的礼物',confirmed:true,requestId:b.requestId,scene:'home',server:1});
  assert.match(b.requestId,/^[a-f0-9-]{36}$/);assert.equal(e.writes().length,1);
  await e.ack(r,e.receipt(r));assert.match(e.get('.hm-head').textContent,/回赠成功/);
  assert.equal(e.c.BoxAPI.getProfile().revision,2);
  e.hit('返回来礼');await e.ack(base,page([read(undefined,{returnedAt:time+3,canReturn:false})]));
  assert.equal(e.find('回赠'),undefined);assert.match(e.get('.home-inbox-list').textContent,/已回赠/);
  assert.equal(e.writes().length,1);
});
test('礼物箱 · 错单或超时只按原单手动核对，承认已撤回的寄语，采用重读后的余量',async()=>{
  for(const fault of ['request','peer','stock','timeout']){
    const e=make(),r=await e.order(),d=e.receipt(r);
    if(fault==='request')d.requestId='another';
    if(fault==='stock')d.home.inventory[0].owned=100;
    if(fault==='peer')d.gift.recipient.account=C;
    if(fault==='timeout')await e.reject(r);else await e.ack(r,d);
    assert.equal(e.c.BoxAPI.getProfile().revision,1);assert.equal(e.writes().length,1);
    const retry=e.hit('按原单重试');retry.click();await settle();
    const again=e.current(send);assert.deepEqual(again.options.body,r.options.body);
    const replay=e.receipt(again,{replayed:true});replay.gift.message='[内容已撤回]';
    replay.home.inventory[0]={itemId:'14017',owned:1,available:1};
    replay.profile.inventory.furniture=[['14017','梦窝窝小床',0,'Infinity']];
    await e.ack(again,replay);
    assert.match(e.get('.hm-head').textContent,/原单已核对/);assert.equal(e.writes().length,2);
    assert.equal(e.c.BoxAPI.getProfile().inventory.furniture.length,1);
  }
});
test('礼物箱 · 同名错号、已屏蔽、已摆完的家具不提供确认，取消可重读',async()=>{
  for(const reason of ['alias','block','empty']){
    const e=make({stock:reason==='empty'?0:2});await e.open();e.hit('回赠');
    await e.ack('/api/friends',{friends:[{account:reason==='alias'?C:B,name:'小明'}],blocks:reason==='block'?[{account:B}]:[]});
    assert.equal(e.get('.hm-choice'),null);assert.match(e.get('.hm-error').textContent,/没有可赠|已不在/);
    e.hit('返回来礼');await e.ack(base,page([gift('fresh'),read()]));assert.equal(e.get('.home-inbox-gift').dataset.giftId,'fresh');
    assert.equal(e.writes().length,0);
  }
});
test('礼物箱 · 回赠前可改数量和单行寄语，好友异动须从来礼重新核对',async()=>{
  const e=make({stock:111});await e.open();await e.choose();
  for(let i=0;i<104;i++)e.find('增加回赠数量').click();
  assert.equal(e.get('.hm-amount').querySelector('output').textContent,'99 件');
  const msg=e.get('.hm-message');msg.value='上\n下';msg.fire('input');e.hit('核对回赠');
  assert.match(e.get('.hm-note').textContent,/单行/);
  msg.value='谢谢';msg.fire('input');e.hit('核对回赠');e.hit('返回修改');
  assert.equal(e.get('.hm-message').value,'谢谢');e.hit('减少回赠数量');e.hit('核对回赠');
  const submit=e.find('确认回赠');e.c.dispatchEvent({type:'box:social',detail:{type:'social-changed'}});
  submit.click();await settle();assert.equal(e.writes().length,0);assert.equal(e.find('确认回赠'),undefined);
  assert.match(e.get('.hm-error').textContent,/好友名单发生变化/);
});
test('礼物箱 · 发送后关闭、换站、换房、换号或退出，迟到回执不改当前状态',async()=>{
  for(const step of ['close','station','scene','owner','account','logout']){
    const e=make(),r=await e.order(),receipt=e.receipt(r);
    if(step==='close')e.api.close();
    if(step==='station')e.adopt({...e.profile,server:2,revision:2});
    if(step==='scene')e.api.sceneChanged('1');
    if(step==='owner')e.api.setOwner(B);
    if(step==='account')e.adopt({...e.profile,account:C});
    if(step==='logout')e.c.dispatchEvent({type:'box:logout'});
    const now=e.c.BoxAPI.getProfile();await e.ack(r,receipt);
    assert.equal(e.c.BoxAPI.getProfile(),now,step);
    assert.equal(e.get('.home-mail'),null,step);assert.equal(e.writes().length,1);
  }
});
test('礼物箱 · 来件串户、错读回执、掉线后只重读，未确认不给回赠按钮',async()=>{
  const e=make();await e.open([gift('stale',{recipient:{account:C}})]);
  assert.equal(e.get('.home-inbox-gift'),null);e.hit('重新读取来礼');await e.ack(base,page([gift()]));
  e.hit('我收到了');await e.ack(base+'/read',{...stats(1,0),gift:read('another')});
  assert.equal(e.find('回赠'),undefined);await e.ack(base,page([gift()]));
  e.hit('我收到了');await e.reject(e.current(base+'/read'));
  assert.equal(e.writes().length,2);await e.ack(base,page([read()]));
  assert.ok(e.find('回赠'));assert.equal(e.writes().length,2);
});
test('礼物箱 · 回赠前场景同步有延迟，离场或换人不得寄出',async()=>{
  for(const mode of ['leave','cancel','unfriend']){
    const e=make();let resume;
    e.c.BoxOnline.ensureSceneProfile=()=>new Promise(yes=>{resume=yes;});
    await e.open();await e.choose();e.hit('核对回赠');e.hit('确认回赠');
    if(mode==='leave')e.api.sceneChanged('7');
    else if(mode==='cancel')e.api.close();
    else e.c.dispatchEvent({type:'box:social',detail:{type:'social-changed'}});
    resume();await settle();assert.equal(e.writes().length,0,mode);
  }
});
test('礼物箱 · 明确拒绝后回赠不会挂起、重试或误报成功',async()=>{
  for(const code of ['VISIT_FORBIDDEN','GIFT_RETURN_DONE','FURNITURE_UNAVAILABLE','RECIPIENT_CAPACITY']){
    const e=make(),r=await e.order();await e.reject(r,code);
    assert.equal(e.c.BoxAPI.getProfile().revision,1);assert.equal(e.writes().length,1);
    assert.equal(e.find('按原单重试'),undefined);assert.ok(e.find('返回来礼'));
    assert.doesNotMatch(e.get('.home-mail').textContent,/成功/);
  }
});
test('礼物箱 · 收寄期间新家具到仓，寄语不丢，返回时重查最新来礼',async()=>{
  const e=make();await e.open();await e.choose();
  const msg=e.get('.hm-message');msg.value='欢迎再来';msg.fire('input');
  const grant={...e.profile,revision:2,inventory:{furniture:[...e.profile.inventory.furniture,['14021','木木小凳',0,'Infinity']]}};
  e.adopt(grant);await settle();
  const refresh=e.requests.at(-1);assert.equal(refresh.url,'/api/home');
  await e.ack(refresh,{profile:grant,home:e.state});await e.ack(summary,stats(2,1,'new'));
  assert.equal(e.get('.hm-message'),msg);assert.equal(msg.value,'欢迎再来');
  e.hit('返回来礼');await e.ack(base,page([gift('new'),read()]));
  assert.equal(e.get('.home-inbox-gift').dataset.giftId,'new');
  assert.equal(e.writes().length,0);
});
test('礼物箱 · 小家才加载附加脚本，失联不妨碍院子，再点入口可恢复',async()=>{
  const e=make({delayLoad:true}),tasks=[];
  e.c.BoxSceneLoading={prepareHomeInbox:()=>new Promise((resolve,reject)=>tasks.push({resolve,reject}))};
  e.api.sceneChanged('6');assert.equal(tasks.length,0);
  e.api.sceneChanged('home');await settle();assert.equal(tasks.length,1);
  tasks[0].reject(Error('网络中断'));await settle();assert.ok(e.get('.home-tool-present'));
  const open=e.api.showWarehouse('inbox');
  e.ack(e.requests[0],{furniture:require('./helpers/home-client-fixture.cjs').FURNITURE});
  await e.ack(e.requests[1],{home:e.state});await open;
  assert.equal(tasks.length,2);
  vm.runInNewContext(source,e.c);tasks[1].resolve();await settle();
  await e.ack(base,page([read()]));assert.ok(e.find('回赠'));
});
test('礼物箱 · 场景加载器延迟单例，失败可重试，关闭抽屉后已读回单不会抢回焦点',async()=>{
  const tags=[];
  const w={document:{createElement:()=>({remove(){}}),head:{appendChild(t){tags.push(t);}}},setTimeout:()=>0,clearTimeout(){}};
  w.window=w;
  vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../public/legacy/local-scene-loading.js'),'utf8'),w);
  const load=w.BoxSceneLoading.prepareHomeInbox;
  assert.equal(tags.length,0);
  const once=load(),again=load();assert.equal(tags.length,1);
  assert.match(tags[0].src,/^local-home-inbox\.js\?v=video-\d+$/);
  tags[0].onerror();await assert.rejects(once,/礼物箱/);await assert.rejects(again,/礼物箱/);
  const ready=load();vm.runInNewContext(source,w);tags[1].onload();await ready;await load();
  assert.equal(tags.length,2);
  const e=make();await e.open([gift()]);e.hit('我收到了');e.api.close();
  await e.ack(base+'/read',{...stats(1,0),gift:read()});
  await e.ack(summary,stats(1,0));
  assert.equal(e.get('.home-mail'),null);assert.equal(e.get('.home-tool-present').dataset.unread,undefined);
  assert.equal(e.writes().length,1);
});
