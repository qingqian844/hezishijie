const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '../public/legacy/local-inventory.js'), 'utf8');
const settle = () => new Promise(resolve => setImmediate(resolve));
function setup(inventory = {}, outfit = {hat:'default'},quickWear = false, hooks={}) {
  class Element {
    constructor(tag = 'div') {
      this.tagName = tag; this.children = []; this.attributes = {}; this.dataset = {}; this.style = {};
      this.classes = new Set(); this.classList = {
        add:(...values) => values.forEach(value => this.classes.add(value)),
        toggle:(value, enabled) => enabled ? this.classes.add(value) : this.classes.delete(value)
      };
    }
    append(...nodes) { this.children.push(...nodes); }
    replaceChildren(...nodes) { this.children = nodes; }
    setAttribute(name, value) { this.attributes[name] = String(value); }
    getAttribute(name) { return this.attributes[name] ?? null; }
    removeAttribute(name) { delete this.attributes[name]; }
    querySelector() { return null; }
    addEventListener() {}
    focus() { this.focused=true; }
    click() { return this.onclick?.({stopPropagation(){}}); }
  }
  const nodes = new Map();
  ['#backpackPic','#bpList','#bpPage','#coin','#avatar','#bpAvatar','#bpPrePage','#bpNextPage','#backpack'].forEach(name => nodes.set(name, new Element()));
  const categoryNames = ['盒帽','交通工具','衣服','家具','照相机','道具','宝石'];
  const categories = categoryNames.map(title => Object.assign(new Element('li'), {title}));
  const tabs = ['all','vip','normal','extra'].map(filter => Object.assign(new Element('button'), {dataset:{filter}}));
  const state = {inventory, outfit, coins:218,account:hooks.account,server:hooks.server};
  const prompts = [], responses = [], requests = [];
  const document = {
    querySelector:selector => nodes.get(selector) || null,
    querySelectorAll:selector => selector === '#bpType li' ? categories : selector === '#backpackPic .bag-tab' ? tabs : [],
    createElement:tag => new Element(tag), head:new Element()
  };
  const context = {document, console, queueMicrotask, BoxOnline:hooks.BoxOnline, BoxCrystals:hooks.BoxCrystals, addEventListener(){}, CAP_PACKS:{snailcar:{dirs:{0:{f:'1.png'}},sfoot:0,sbody:0}},
    swal(config) { prompts.push(config); return Promise.resolve(responses.shift() ?? false); },
    top:{location:{replace(){}}}
  };
  context.window = context;
  vm.runInNewContext(source, context);
  context.BoxInventory.init({quickWear,getProfile:() => state, equipHat:id => new Promise((resolve, reject) => requests.push({id, resolve, reject}))});
  return {context,api:context.BoxInventory, state, nodes, categories, tabs, prompts, responses, requests};
}
const count = button => button.children.find(child => child.className === 'inventory-count')?.textContent;

test('every occupied slot shows its server quantity; duplicate minerals group without rewriting inventory', async () => {
  const inventory = {caps:[['n95','N95口罩',0,'Infinity']],gems:[['12','炫彩石'],['12','炫彩石'],['1','鹅卵石']]};
  const original = JSON.stringify(inventory), e = setup(inventory);
  await settle();
  assert.equal(count(e.nodes.get('#bpList').children[0]), '1', 'hat metadata zero is not the quantity');
  e.categories[6].click();e.tabs[3].click();
  const slots = e.nodes.get('#bpList').children;
  assert.equal(slots.length, 2); assert.equal(count(slots[0]), '2'); assert.equal(count(slots[1]), '1');
  assert.equal(slots[0].children[0].src, 'canvas/dig_mine/assets/item/12.png');
  assert.ok(fs.existsSync(path.join(__dirname, '../public/legacy', slots[0].children[0].src)));
  assert.equal(JSON.stringify(inventory), original); assert.equal(e.nodes.get('#coin').textContent, '218');
});

test('20-slot pages clamp correctly and disable only the exhausted direction', async () => {
  const e = setup({caps:Array.from({length:21}, (_,i) => ['hat'+i,'盒帽'+i])}); await settle();
  const previous = e.nodes.get('#bpPrePage'), next = e.nodes.get('#bpNextPage');
  assert.equal(e.nodes.get('#bpPage').textContent, '1/2'); assert.equal(e.nodes.get('#bpList').children.length, 20);
  assert.equal(previous.getAttribute('aria-disabled'), 'true'); assert.equal(next.getAttribute('aria-disabled'), 'false');
  previous.click(); assert.equal(e.api.page, 1);
  next.click(); assert.equal(e.nodes.get('#bpPage').textContent, '2/2'); assert.equal(e.nodes.get('#bpList').children.length, 1);
  assert.equal(previous.getAttribute('aria-disabled'), 'false'); assert.equal(next.getAttribute('aria-disabled'), 'true');
  next.click(); assert.equal(e.api.page, 2);
  e.categories[6].click(); assert.equal(e.api.page, 1); assert.equal(e.nodes.get('#bpPage').textContent, '1/1');
  assert.equal(previous.tabIndex, -1); assert.equal(next.tabIndex, -1);
});

test('using an owned transport waits for the authoritative equipment response', async () => {
  const e = setup({transports:[['teacup','飞翔的茶杯',0,'Infinity']]}); await settle();
  e.categories[1].click(); e.responses.push(true); e.nodes.get('#bpList').children[0].click(); await settle();
  assert.equal(e.prompts[0].text, '要使用这个交通工具吗？'); assert.equal(e.requests.length, 1); assert.equal(e.requests[0].id, 'teacup');
  assert.equal(e.state.outfit.hat, 'default');
  e.state.outfit.hat = 'teacup'; e.requests[0].resolve(true); await settle();
  assert.match(e.nodes.get('#bpList').children[0].title, /已穿戴/);
  e.responses.push(true); e.nodes.get('#bpList').children[0].click(); await settle();
  assert.equal(e.prompts[1].text, '要收起这个交通工具吗？'); assert.equal(e.requests[1].id, 'default');
  assert.equal(e.state.outfit.hat, 'teacup');
  e.state.outfit.hat = 'default'; e.requests[1].resolve(true); await settle();
  assert.doesNotMatch(e.nodes.get('#bpList').children[0].title, /已穿戴/);
});

test('denied equipment leaves the current outfit and inventory intact', async () => {
  const e = setup({transports:[['teacup','飞翔的茶杯']]}, {hat:'n95'}); await settle();
  e.categories[1].click(); e.responses.push(true); e.nodes.get('#bpList').children[0].click(); await settle();
  e.requests[0].reject(Object.assign(Error('服务器尚未批准'), {status:403})); await settle();
  assert.equal(e.state.outfit.hat, 'n95'); assert.equal(e.state.inventory.transports.length, 1);
  assert.equal(e.prompts[1].title, '穿戴失败'); assert.equal(e.prompts[1].text, '服务器尚未批准');
});

test('a server license denial explains the exam requirement without equipping or consuming the vehicle', async () => {
  const e = setup({transports:[['teacup','飞翔的茶杯',0,'Infinity']]}); await settle();
  const before = JSON.stringify(e.state);e.categories[1].click();e.responses.push(true);e.nodes.get('#bpList').children[0].click();await settle();
  e.requests[0].reject(Object.assign(Error('你还没有驾照，不能驾驶交通工具。请先到赛车场参加驾照考试。'),{status:403,code:'DRIVING_LICENSE_REQUIRED'}));await settle();
  assert.equal(JSON.stringify(e.state),before);assert.equal(e.prompts[1].title,'请先考取驾照');assert.match(e.prompts[1].text,/赛车场.*驾照考试/);
});

test('category selection starts visibly selected and switches without populating absent categories', async () => {
  const e = setup({caps:[['n95','N95口罩']]}); await settle();
  assert.ok(e.categories[0].classes.has('selected')); assert.equal(e.categories[0].getAttribute('aria-label'), '盒帽');
  e.categories[6].click();
  assert.ok(e.categories[6].classes.has('selected')); assert.ok(!e.categories[0].classes.has('selected'));
  assert.equal(e.nodes.get('#bpList').children.length, 0); assert.equal(e.state.inventory.gems, undefined);
});

test('switching category clears a hat-only VIP filter and keeps the active tab in sync', async () => {
  const e = setup({caps:[['zztest','阿凡达帽']],gems:[['12','炫彩石']]}); await settle();
  assert.equal(e.tabs[0].getAttribute('aria-pressed'), 'true'); assert.equal(e.tabs[1].textContent, '密使');
  e.tabs[1].click(); assert.equal(e.tabs[1].getAttribute('aria-pressed'), 'true'); assert.equal(e.tabs[0].getAttribute('aria-pressed'), 'false');
  e.categories[6].click(); assert.equal(e.tabs[0].getAttribute('aria-pressed'), 'true');e.tabs[3].click();
  assert.equal(e.nodes.get('#bpList').children.length, 1); assert.equal(e.nodes.get('#backpackPic').dataset.filter, 'gems');
});

test('episode 2 quick-wear: newest first, no confirmation or optimistic ownership, ignore duplicate taps and a hidden tab',async()=>{
 const inventory={caps:[['n95','口罩',0,'Infinity'],['rookie','新手专属盒帽',0,'Infinity']]};
 const e=setup(inventory,{hat:'default'},true);await settle();
 const list=e.nodes.get('#bpList'),bag=e.nodes.get('#backpackPic'),slot=list.children[0];
 assert.equal(inventory.caps[0][0],'n95');assert.equal(slot.title,'新手专属盒帽');
 slot.click();await settle();slot.click();await settle();
 assert.equal(e.requests.length,1);assert.equal(e.requests[0].id,'rookie');
 assert.equal(e.state.outfit.hat,'default');assert.equal(slot.getAttribute('aria-pressed'),'false');
 e.state.outfit.hat='rookie';e.requests[0].resolve(true);await settle();
 assert.equal(list.children[0].getAttribute('aria-pressed'),'true');
 bag.hidden=true;list.children[0].click();await settle();assert.equal(e.requests.length,1);
 bag.hidden=false;list.children[0].click();await settle();assert.equal(e.requests[1].id,'default');
 e.state.outfit.hat='default';e.requests[1].resolve(true);await settle();
 assert.equal(list.children[0].getAttribute('aria-pressed'),'false');assert.equal(e.prompts.length,0);
});

test('the five lesson prizes share the existing alchemy stacks, thumbnails and prop tab, not hat counts',async()=>{
  const items=['qingteng','bianbiandou','spotlight','bubblegum','feather'].map(id=>[id,id,3,10]);
  items.push(['百变豆','bianbiandou',3,4],['流星羽毛','feather',3]);
  const original=JSON.stringify(items),e=setup({items});await settle();e.categories[2].click();
  const slots=e.nodes.get('#bpList').children;
  assert.deepEqual(slots.map(count),['10','14','10','10','11']);
  for(const slot of slots)assert.ok(fs.existsSync(path.join(__dirname,'../public/legacy',slot.children[0].src)));
  assert.equal(JSON.stringify(items),original);
});

test('a bag opened while switching rooms defers its wallet request until the server scene is confirmed',async()=>{
  let resume;const held=new Promise(r=>{resume=r;});
  const calls=[],e=setup({},undefined,false,{
    account:'1000001',server:1,
    BoxOnline:{ensureSceneProfile(options){calls.push(options);return held;}},
    BoxCrystals:{async refresh(options){calls.push(options);}}
  });
  await settle();assert.equal(calls.length,1);assert.equal(calls[0].isCurrent(),true);
  resume();await settle();assert.equal(calls.length,2);assert.equal(calls[1].isCurrent(),true);
  e.nodes.get('#backpackPic').style.display='none';assert.equal(calls[1].isCurrent(),false);
});
test('a room confirmation cannot query a closed bag or a different wallet',async()=>{
  for(const leave of [e=>e.nodes.get('#backpackPic').hidden=true,e=>e.state.account='1000022',e=>e.state.server=2]){
    let resume;const held=new Promise(r=>{resume=r;});
    const calls=[],e=setup({},undefined,false,{
      account:'1000001',server:1,
      BoxOnline:{ensureSceneProfile(options){calls.push(options);return held;}},
      BoxCrystals:{async refresh(){calls.push('unexpected read');}}
    });
    await settle();assert.equal(calls.length,1);leave(e);
    resume();await settle();assert.equal(calls.length,1);assert.equal(calls[0].isCurrent(),false);
  }
});

test('lesson materials use the matching craft and career artwork without merging quantities across different items',async()=>{
  const names=['丝线','布料','喇叭','联票','海报','哨子','面团','三叶草','丫丫棍'];
  const items=[23,24,25,26,27,28,30,11,17].map((n,i)=>[names[i],'710000'+n,3]);
  items.push(['三叶草','71000011',3],['面团','71000030',3]);
  const original=JSON.stringify(items),e=setup({items});await settle();e.categories[6].click();e.tabs[1].click();
  const slots=e.nodes.get('#bpList').children;
  assert.deepEqual(slots.map(count),['1','1','1','1','1','1','2','2','1']);
  const frames=slots.map((slot,i)=>{
    const pic=slot.children[0],view=pic.children[0];
    assert.equal(pic.getAttribute('aria-label'),names[i]);
    assert.equal(view.style.width,'50px');
    assert.match(view.style.backgroundImage,i<7?/profession-materials\.svg/:/craft-materials-v1\.png/);
    return view.style.backgroundImage+view.style.backgroundPosition;
  });
  assert.equal(new Set(frames).size,9);assert.equal(JSON.stringify(items),original);
});

test('E1 30:17–30:39 seven spines replace the printed categories; every leaf resets its own tabs',async()=>{
  const e=setup({});await settle();
  const labels=e.categories.map(n=>n.getAttribute('aria-label'));
  assert.deepEqual(labels,['盒帽','交通工具','道具','农场道具','赛车道具','精灵道具','材料']);
  const expected=['全部 密使 普通','全部 密使 普通','全部 魔法 普通','种子 收获物 道具 合成剂','道具 装饰','药品 普通','小家 公民 小车 宝石'];
  e.categories.forEach((cat,i)=>{
    cat.click();assert.equal(cat.getAttribute('aria-pressed'),'true');
    assert.equal(e.categories.filter(n=>n.getAttribute('aria-pressed')==='true').length,1);
    assert.equal(e.tabs.filter(el=>!el.hidden).map(el=>el.textContent).join(' '),expected[i]);
    assert.equal(e.tabs[0].getAttribute('aria-pressed'),'true');
    for(const tab of e.tabs.filter(el=>el.hidden)){
      tab.click();assert.ok(tab.disabled);assert.equal(e.tabs[0].getAttribute('aria-pressed'),'true');
    }
    e.tabs[1].click();
  });
  assert.equal(e.requests.length,0);
});
test('ordinary items count battle stacks without treating crafting materials, ore or the oath token as spells',async()=>{
  const items=[['火球','fireball',3,4],['火球','fireball',3,6],['割袍断义','12129',3,99],
    ['挖掘器','12022',3],['隔离罩','12021',3],['定位杆2','12025',3],['纸','71000023',3,7],
    ['小车车架','43000055',3],['水球','waterball',3,9],['百变豆','bianbiandou',3,4]];
  const e=setup({items});await settle();
  const slots=()=>e.nodes.get('#bpList').children;
  e.categories[2].click();assert.deepEqual(slots().map(count),['10','1','1','1','1','9','4']);
  for(const slot of slots())assert.ok(fs.existsSync(path.join(__dirname,'../public/legacy',slot.children[0].src)),slot.title);
  e.tabs[1].click();assert.deepEqual(slots().map(n=>n.title),['水球','百变豆']);
  e.tabs[2].click();assert.deepEqual(slots().map(n=>n.title),['火球','割袍断义','挖掘器','隔离罩','定位杆2']);
  e.categories[6].click();e.tabs[1].click();assert.deepEqual(slots().map(count),['1']);
  e.tabs[2].click();assert.deepEqual(slots().map(n=>n.title),['小车车架']);
});
test('right hand pages load once per book, survive retry, clamp pages, and refuse detached stock actions',async()=>{
  const e=setup();await settle();
  const calls=[],book=e.context.BoxBackpack={stock:null,stockFailed:false,retry:()=>calls.push('retry'),openStock:(...args)=>calls.push(args)};
  const list=e.nodes.get('#bpList'),get=()=>list.children[0];
  e.categories[3].click();assert.equal(list.getAttribute('aria-busy'),'true');
  book.stockFailed=true;e.api.stockChanged();assert.match(get().textContent,/重试/);get().click();
  assert.deepEqual(calls,['retry']);book.stockFailed=false;
  book.stock={seeds:Array.from({length:22},(_,i)=>({id:'s'+i,name:'种子'+i,count:i+1,art:{id:'s'+i}})),eggs:[{id:'dropBaby',name:'水滴宝宝蛋',count:1}]};
  e.api.stockChanged();assert.equal(list.getAttribute('aria-busy'),'false');
  assert.equal(list.children.length,20);e.nodes.get('#bpNextPage').click();
  assert.equal(count(get()),'21');const detached=get();
  e.tabs[1].click();assert.equal(list.children.length,0);detached.click();await settle();assert.equal(e.prompts.length,0);
  e.tabs[0].click();e.responses.push(true);get().click();e.categories[5].click();await settle();
  assert.deepEqual(calls,['retry']);e.tabs[1].click();assert.equal(get().title,'水滴宝宝蛋');
  e.responses.push(true);get().click();await settle();
  assert.deepEqual(calls[1],['eggs','dropBaby',book.stock]);
  e.categories[3].click();e.nodes.get('#bpNextPage').click();book.stock={seeds:[]};e.api.stockChanged();
  assert.equal(e.api.page,1);assert.equal(list.children.length,0);assert.equal(e.requests.length,0);
});

test('desert single items, old numbered stacks and basket quantities share one icon and total per type',async()=>{
  const items=[['冰弹','12113'],['冰弹',12113],['火球','12112',3,19],['火球','fireball',3,2],['冰弹','icebomb',3,200]];
  const e=setup({items});await settle();e.categories[2].click();e.tabs[2].click();
  const slots=e.nodes.get('#bpList').children;
  assert.deepEqual(slots.map(count),['202','21']);
  assert.deepEqual(slots.map(n=>n.title),['冰弹','火球']);
  assert.match(slots[0].children[0].src,/icebomb\.png$/);assert.match(slots[1].children[0].src,/fireball\.png$/);
  assert.equal(e.requests.length,0);
});

test('漂流瓶四种材料归入公民材料页，保留各自图示和数量',async()=>{
  const names=['初级粘人胶','幽幽伞','粘粘液','小菇灯笼'];
  const items=[18,20,21,22].map((n,i)=>[names[i],'710000'+n,3]);items.push([...items[1]]);
  const e=setup({items});await settle();e.categories[6].click();e.tabs[1].click();
  const slots=e.nodes.get('#bpList').children;
  assert.deepEqual(slots.map(count),['1','2','1','1']);
  const positions=slots.map((slot,i)=>{
    const icon=slot.children[0];assert.equal(icon.getAttribute('aria-label'),names[i]);
    const style=icon.children[0].style;assert.match(style.backgroundImage,/wetland-materials\.svg/);return style.backgroundPosition;
  });
  assert.equal(new Set(positions).size,4);
});

test('第三集魔法包的单件数量与道具图标能在背包显示，火球仍属普通道具',async()=>{
  const items=[['魔法权杖','scepter',3,20],['炸弹','partyBomb',3,10],['公主魔法棒','princessWand',3,3],['充电球','chargeOrb',3,2],['火球','fireball',3,12]];
  const e=setup({items});await settle();e.categories[2].click();e.tabs[1].click();
  const slots=()=>e.nodes.get('#bpList').children;
  assert.deepEqual(slots().map(count),['20','10','3','2']);
  assert.deepEqual(slots().map(n=>n.title),items.slice(0,4).map(n=>n[0]));
  for(const slot of slots())assert.ok(fs.existsSync(path.join(__dirname,'../public/legacy',slot.children[0].src)),slot.title);
  e.tabs[2].click();assert.deepEqual(slots().map(count),['12']);assert.equal(slots()[0].title,'火球');
});

test('七种绿洲旧货位于普通道具页，背包保留数量、独立图标和七大大回收提示',async()=>{
  const names=['可乐铝罐','蹦羊骷髅','长征水壶','沙车飞轮','补丁彩袜','仙人刺球','沙蜥尸骸'];
  const items=names.map((name,i)=>[name,String(12045+i),3]);items.push([names[0],12045,3]);
  const e=setup({items});await settle();e.categories[2].click();e.tabs[2].click();
  const slots=e.nodes.get('#bpList').children;
  assert.deepEqual(slots.map(n=>n.title),names);assert.deepEqual(slots.map(count),['2','1','1','1','1','1','1']);
  const positions=slots.map(slot=>{
    const image=slot.children[0].children[0].style;
    assert.match(image.backgroundImage,/oasis-finds\.svg/);
    assert.match(slot.children[2].children[1].textContent,/绿洲拾取或打风沙怪.*七大大.*12 盒币/);
    return image.backgroundPosition;
  });
  assert.equal(new Set(positions).size,7);
});

test('跳绳 · 自有数字编号和本机借绳合并预览，确认后才去湿地，不改原始行',async()=>{
  const old=['跳绳',12004,3],loan=['跳绳','12004',3,1,'agua-rope-v1','loan_123456789'];
  for(const items of [[old],[loan],[old,loan]]){
    const e=setup({items}),copy=structuredClone(items),opened=[];
    e.context.BoxGame={visitRope:()=>opened.push('jump')};
    await settle();e.categories[2].click();e.tabs[2].click();
    const rows=e.nodes.get('#bpList').children;
    assert.equal(rows.length,1);assert.equal(count(rows[0]),String(items.length));
    assert.equal(rows[0].children[0].src,'UI/item/agua-rope.svg');
    assert.match(rows[0].children[2].children[1].textContent,items.includes(loan)?/含阿瓜借出的跳绳/:/自己的跳绳/);
    e.responses.push(false);rows[0].click();await settle();
    assert.equal(e.prompts.at(-1).buttons[1],'到湿地跳绳');assert.deepEqual(opened,[]);
    e.responses.push(true);rows[0].click();await settle();assert.deepEqual(opened,['jump']);
    e.tabs[1].click();assert.equal(e.nodes.get('#bpList').children.length,0);assert.deepEqual(items,copy);
  }
});
test('跳绳 · 确认中关包、换站、切号或道具已归还，均不传送',async()=>{
  for(const how of ['hide','station','account','gone']){
    const e=setup({items:[['跳绳','12004',3]]},{hat:'default'},false,{server:1,account:'1000001'});
    let finish,opened=0;e.context.BoxGame={visitRope:()=>opened++};
    e.context.swal=()=>new Promise(resolve=>{finish=resolve;});
    await settle();e.categories[2].click();e.tabs[2].click();
    e.nodes.get('#bpList').children[0].click();await settle();
    if(how==='hide')e.nodes.get('#backpackPic').hidden=true;
    if(how==='station')e.state.server++;
    if(how==='account')e.state.account='1000002';
    if(how==='gone')e.state.inventory.items=[];
    finish(true);await settle();assert.equal(opened,0,how);
  }
});
test('普通道具入口 · 对照各自旧方法和原参数，未知编号不能决定方法名',async()=>{
  const rows=[
    ['12044','openCrystalBall'],['12053','openCharge'],['12139','openBeeKing','12139'],['12108','openBeeKing','12108'],
    ['16029','openBeeKing','16029'],['12102','openEnergy','12102'],['16025','openEnergy','16025'],['12137','openMedals'],
    ['12124','openMariana','bag'],['12013','openBlessings','bag'],['12067','openKuntaClub'],['16024','openWhisper'],
    ['16023','openCandy'],['16012','openRedRun'],['yellowStar','visitStarRain'],['12073','openIsland','12073'],
    ['12040','openPearls'],['12052','openGrowth','card'],['16016','openGrowth','16016']
  ];
  for(const [id,key,...args] of rows){
    const e=setup({items:[['道具',id,3,1],['未知','constructor',3]]}),calls=[];
    e.context.BoxGame={[key]:(...params)=>calls.push(params),constructor:()=>calls.push('x')};
    await settle();e.categories[2].click();e.tabs[2].click();
    for(const btn of e.nodes.get('#bpList').children){e.responses.push(true);btn.click();await settle();}
    assert.deepEqual(calls,[args],id);
  }
});

test('小车充电卡在普通道具，和魔法充电球分列',async()=>{
  const e=setup({items:[['充电卡','12053',3],['充电卡','12053',3],['充电球','chargeOrb',3,4]]});
  await settle();e.categories[2].click();e.tabs[2].click();
  const slots=e.nodes.get('#bpList').children;
  assert.deepEqual(slots.map(count),['2']);assert.match(slots[0].children[0].src,/charge-card\.svg/);
  assert.match(slots[0].children[2].children[1].textContent,/赛车场.*火焰山.*10 小时/);
  e.tabs[1].click();assert.deepEqual(e.nodes.get('#bpList').children.map(count),['4']);
});

test('找珍珠的炼金别名、原编号、珊瑚与黑白珍珠在道具页正确计数',async()=>{
 const e=setup({items:[['小力菠菜','xiaolibocai',3,3],['马马哈鱼',12042,3],['木木龙果','12043',3,3],['珊瑚','12040',3,4],['白珍珠','16013',3,2],['黑珍珠','16014',3,7]]});
 await settle();e.categories[2].click();e.tabs[2].click();
 const rows=e.nodes.get('#bpList').children;assert.deepEqual(rows.map(count),['3','1','3','4','2','7']);
 for(const row of rows)assert.ok(fs.existsSync(path.join(__dirname,'../public/legacy',row.children[0].src)));
 assert.match(rows[0].children[2].children[1].textContent,/抱抱兔/);assert.match(rows[4].children[2].children[1].textContent,/一半体力/);
 e.tabs[1].click();assert.equal(e.nodes.get('#bpList').children.length,0);
});

test('道具页四种成长剂、新旧元素与身份证均可预览并打开各自用法',async()=>{
  const ids=['12052','16016','16017','16018','16019','12055','12056','12057','12058','shuicong'];
  const e=setup({items:ids.map((id,i)=>['成长道具',id,3,i+1])}),opened=[];
  e.context.BoxGame={openGrowth:key=>opened.push(key)};
  await settle();e.categories[2].click();e.tabs[2].click();
  const list=e.nodes.get('#bpList');assert.deepEqual(list.children.map(count),ids.map((_,i)=>String(i+1)));
  for(let i=0;i<ids.length;i++){
    assert.ok(fs.existsSync(path.join(__dirname,'../public/legacy',list.children[i].children[0].src)));
    e.responses.push(true);list.children[i].click();await settle();
  }
  assert.deepEqual(opened,['card',...ids.slice(1)]);
});

test('抓娃娃机的水果按道具数量展示，香蕉不进入魔法页，也不是农场收获物',async()=>{
  const names=['香蕉','西红柿','葡萄','西瓜'],items=names.map((name,i)=>[name,String(16006+i),3,i+1]);
  items.push(['香蕉',16006],['西瓜','16009',3,0],['葡萄','16008',3,-1]);
  const e=setup({items});await settle();e.categories[2].click();e.tabs[2].click();
  const rows=e.nodes.get('#bpList').children;
  assert.deepEqual(rows.map(n=>n.title),names);
  assert.deepEqual(rows.map(count),['2','2','3','4']);
  rows.forEach((slot,i)=>{
    assert.equal(slot.children[0].src,'UI/item/'+(16006+i)+'.svg');
    assert.match(slot.children[2].children[1].textContent,/游戏大棚.*抓娃娃机/);
  });
  e.tabs[1].click();assert.equal(e.nodes.get('#bpList').children.length,0);
});

test('车站新增材料归类到公民，有独立图标、操作说明，重复互动按实际个数显示',async()=>{
  const items=[['劣等药材','71000012',3],['残缺蜘蛛脚','71000016',3],['劣等香味菇','71000019',3]];
  items.push([...items[2]]);
  const e=setup({items});await settle();
  e.categories[2].click();e.tabs[2].click();assert.equal(e.nodes.get('#bpList').children.length,0);
  e.categories[6].click();e.tabs[1].click();const slots=e.nodes.get('#bpList').children;
  assert.deepEqual(slots.map(count),['1','1','2']);
  assert.equal(new Set(slots.map(slot=>slot.children[0].children[0].style.backgroundPosition)).size,3);
  for(const [i,action] of ['逗一下','查看','涂鸦'].entries()){
    assert.match(slots[i].children[0].children[0].style.backgroundImage,/field-materials\.svg/);
    assert.ok(slots[i].children[2].children[1].textContent.includes(action));
  }
});

test('同种公民材料在不同场景获得后合并，说明涵盖各处互动',async()=>{
  const materials=[
    ['三叶草','71000011','修剪','仙人掌','野花','魔法树屋外'],['嫩树叶','71000015','采摘','野花','魔法树屋外'],
    ['初级白水晶','71000009','气球','珊瑚','小金字塔','盒子广场','喷水池','观赏'],['小菇灯笼','71000022','布月亮','漂流瓶','农舍','南瓜灯','祝福'],
    ['劣等药材','71000012','小狗','渡渡鸟','巨石阵','逗一下'],
    ['幽幽伞','71000020','金字塔','漂流瓶'],['丫丫棍','71000017','垃圾箱','太空车','修理','海滩','椰子树'],
    ['残缺蜘蛛脚','71000016','查看','垃圾箱','银币','旧书','金字塔内','狮身人面像','本机示意'],
    ['初级黑水晶','71000010','投篮机','架子鼓']
  ];
  const items=materials.flatMap(([name,id])=>[[name,id,3],[name,id,3]]);
  const e=setup({items});await settle();e.categories[6].click();e.tabs[1].click();
  const slots=e.nodes.get('#bpList').children;
  assert.deepEqual(slots.map(count),materials.map(()=>'2'));
  materials.forEach(([name,,...sites],i)=>{
    const note=slots[i].children[2].children[1].textContent;
    for(const site of sites)assert.ok(note.includes(site),name+': '+note);
  });
});

test('职业课的材料都能在公民页查到来源；盐、香油、鲫鱼不在普通道具里',async()=>{
  const {professionCatalog}=await import('../server/profession-catalog.mjs');
  const rows=professionCatalog().courses.flatMap(o=>o.materials);
  const items=rows.map(o=>[o.name,o.id,3]);
  assert.ok(items.some(([name])=>name==='鲫鱼'));
  const e=setup({items});await settle();
  e.categories[2].click();e.tabs[2].click();assert.equal(e.nodes.get('#bpList').children.length,0);
  e.categories[6].click();e.tabs[1].click();const slots=e.nodes.get('#bpList').children;
  assert.equal(slots.length,10);
  for(const slot of slots){
    const name=slot.children[0].getAttribute('aria-label');
    assert.match(slot.children[2].children[1].textContent,/小厨师|足球小将/);
    if(['盐','香油','鲫鱼'].includes(name)){
      assert.equal(count(slot),'2');
      assert.match(slot.children[0].children[0].style.backgroundImage,/chef-materials\.svg/);
    }
  }
});

test('旧警察赠礼的编号和八向厨师帽是同一件小帮工：背包显示原名、不改存档',async()=>{
  const inventory={caps:[['10318','警察帽',0,'Infinity']]};
  const e=setup(inventory);await settle();
  const slots=e.nodes.get('#bpList').children;
  assert.equal(slots.length,1);assert.equal(slots[0].title,'小帮工');
  assert.equal(inventory.caps[0][1],'警察帽');
});

test('职业帽互动材料进公民页，红牌也能从任务获得，四种材料图标和来源区分开',async()=>{
  const names=['喇叭','海报','红牌','夸奖'],rows=names.map((name,i)=>[name,'710000'+[25,27,29,34][i],3]);
  const e=setup({items:[...rows,...rows]});await settle();e.categories[2].click();e.tabs[2].click();
  assert.equal(e.nodes.get('#bpList').children.length,0);
  e.categories[6].click();e.tabs[1].click();const slots=e.nodes.get('#bpList').children;
  assert.deepEqual(slots.map(count),['2','2','2','2']);
  const arts=new Set();
  for(const [i,slot] of slots.entries()){
    const title=slot.children[0].getAttribute('aria-label');
    assert.equal(title,names[i]);
    const tip=slot.children[2].children[1].textContent;
    assert.ok(tip.includes(['探戈12','巴萨队服','飞火流星','小帮工'][i]));if(i===2)assert.match(tip,/玩转跳蚤市场/);
    const art=slot.children[0].children[0].style;
    assert.match(art.backgroundImage,/\.svg/);arts.add(art.backgroundImage+art.backgroundPosition);
  }
  assert.equal(arts.size,4);
});

test('欢乐闹新年：五种食材合并在公民材料；实际获取步骤与五章图标相符',async()=>{
  const names=['红枣','鲜肉','白菜','冬笋','猪蹄'],steps=['过腊八喽','准备过大年','合家欢乐','正月闹新春','喜闹元宵'];
  const items=names.flatMap((n,i)=>Array.from({length:3},()=>[n,'710000'+(35+i),3]));
  const e=setup({items});await settle();e.categories[2].click();e.tabs[2].click();
  assert.equal(e.nodes.get('#bpList').children.length,0);
  e.categories[6].click();e.tabs[1].click();const slots=e.nodes.get('#bpList').children;
  assert.deepEqual(slots.map(count),names.map(()=>'3'));
  const art=new Set();
  for(const [i,b] of slots.entries()){
    const note=b.children[2].children[1].textContent;
    assert.ok(note.includes('新春广场')&&note.includes(steps[i])&&note.includes(!i?'1、2、3':'1、3、4'));
    const icon=b.children[0].children[0].style;assert.match(icon.backgroundImage,/festival-materials\.svg/);art.add(icon.backgroundPosition);
  }
  assert.equal(art.size,5);
});

test('新春拜年：玩具按种类合并为公民材料，并标注两种帽子与同场获取方式',async()=>{
  const names=['溜溜球','跳跳蛙','七彩风车','橡皮泥','纸飞机'],hats=['小小鞭炮','红鲤鱼','小小财神','旺福小蛇','炫彩荷花灯'];
  const toys=names.flatMap((n,i)=>Array.from({length:2},()=>[n,'7100004'+i,3]));
  const e=setup({items:toys});await settle();e.categories[2].click();e.tabs[2].click();
  assert.equal(e.nodes.get('#bpList').children.length,0);
  e.categories[6].click();e.tabs[1].click();const slots=e.nodes.get('#bpList').children;
  assert.deepEqual(slots.map(count),names.map(()=>'2'));
  for(const [i,b] of slots.entries()){
    const note=b.children[2].children[1].textContent;
    for(const s of ['拜年','福气小棉袄',hats[i]])assert.ok(note.includes(s),s);
    const icon=b.children[0].children[0].style;assert.match(icon.backgroundImage,/festival-materials\.svg/);
    assert.equal(icon.backgroundPosition,(i*25)+'% 100%');
  }
});

test('节庆魔法：魔法汤圆、元宝、腊八粥、雪球、雪人和花灯在道具魔法页显示独立图标与数量',async()=>{
  const all=JSON.parse(fs.readFileSync(path.join(__dirname,'../public/legacy/data/magic-items.json'),'utf8'));
  const goods=all.filter(p=>/^160(?:44|5[0-4])$/.test(p.id));assert.equal(goods.length,6);
  const items=goods.map((p,i)=>[p.name,p.id,3,i+1]);
  const e=setup({items});await settle();e.categories[2].click();e.tabs[1].click();
  const slots=e.nodes.get('#bpList').children;
  assert.deepEqual(slots.map(count),['1','2','3','4','5','6']);
  assert.deepEqual(slots.map(n=>n.title),goods.map(n=>n.name));
  assert.deepEqual(slots.map(n=>n.children[0].src),goods.map(n=>n.icon));
  e.tabs[2].click();assert.equal(e.nodes.get('#bpList').children.length,0);
});

test('照相机进入背包的魔法分类，图标与商品一致',async()=>{
  const e=setup({items:[['照相机','16010',3,2]]});await settle();e.categories[2].click();e.tabs[1].click();
  const slots=e.nodes.get('#bpList').children;
  assert.deepEqual(slots.map(count),['2']);assert.equal(slots[0].title,'照相机');
  assert.equal(slots[0].children[0].src,'UI/item/magic-camera.svg');
});

test('红包在普通道具按份计数，只有确认才开拆封面板，背包本身不写余额',async()=>{
 const e=setup({items:[['红包','16012',3,2],['红包','16012',3],['红包','16012',3,0],['红包','16012',3,'??']]}),opened=[];
 const snapshot=JSON.stringify(e.state);
 e.context.BoxGame={openRedRun:()=>opened.push(1)};
 await settle();e.categories[2].click();e.tabs[2].click();
 const slots=e.nodes.get('#bpList').children;
 assert.equal(slots[0].children[0].src,'UI/item/16012.svg');
 assert.deepEqual(slots.map(count),['3']);
 slots[0].click();await settle();assert.equal(opened.length,0);
 assert.equal(e.prompts[0].buttons.at(-1),'拆红包');
 e.responses.push(true);slots[0].click();await settle();assert.equal(opened.length,1);
 assert.equal(JSON.stringify(e.state),snapshot);
});

test('行动地图和密语魔法球进普通道具；从地图回训练营，不消费魔法球',async()=>{
 const e=setup({items:[['行动地图','16024',3],['密语魔法球','12121',3]]}),opened=[];
 e.context.BoxGame={openWhisper:()=>opened.push(1)};
 await settle();e.categories[2].click();e.tabs[2].click();
 const slots=e.nodes.get('#bpList').children;
 assert.deepEqual(slots.map(s=>s.children[0].src),['UI/item/16024.svg','UI/item/12121.svg']);
 e.responses.push(true);slots[0].click();await settle();
 assert.equal(e.prompts.at(-1).buttons.at(-1),'训练营');assert.equal(opened.length,1);
 slots[1].click();await settle();assert.equal(opened.length,1);
 assert.match(e.prompts.at(-1).content.children.at(-1).textContent,/七大大/);
});

test('行动队帽标明自动归还，旧永久队帽不显示错误租期',async()=>{
  const e=setup({caps:[['10193','红卫队帽',0,Date.now()+7000,'whisper-rental-v1']]});
  await settle();e.nodes.get('#bpList').children[0].click();await settle();
  assert.match(e.prompts.at(-1).content.children.at(-1).textContent,/密语行动.*到期归还/);
  const old=setup({caps:[['10194','蓝卫队帽',0,Date.now()-5000]]});
  await settle();old.nodes.get('#bpList').children[0].click();await settle();
  assert.doesNotMatch(old.prompts.at(-1).content.children.at(-1).textContent,/到期归还/);
});

test('蜂王卡、蜂蜜和果实从普通道具打开指定页，不直接消耗卡或材料',async()=>{
  const e=setup({items:[['蜂王卡','16029',3,3],['蜂蜜','12139',3],['果实',12108,3,2],['坏卡','16029',3,0]]}),opened=[];
  const snapshot=JSON.stringify(e.state);
  e.context.BoxGame={openBeeKing:id=>opened.push(id)};
  await settle();e.categories[2].click();e.tabs[2].click();
  const slots=e.nodes.get('#bpList').children;
  assert.deepEqual(slots.map(s=>s.children[0].src),['UI/item/16029.svg','life/yard/honey.svg','life/yard/fruit.svg']);
  assert.deepEqual(slots.map(count),['3','1','2']);
  for(const slot of slots){e.responses.push(true);slot.click();await settle();}
  assert.deepEqual(opened,['16029','12139','12108']);assert.equal(JSON.stringify(e.state),snapshot);
});

test('记忆勋章兑换卡和借戴的记忆收集器区分收据、单位和持有期',async()=>{
  const e=setup({items:[['勋章兑换卡',12137,3,2],['坏卡','12137',3,0]],caps:[['10122','记忆收集器',0,Date.now()+7000,'memory-loan-v1']]}),opened=[];
  e.context.BoxGame={openMedals:()=>opened.push('medals')};
  await settle();e.nodes.get('#bpList').children[0].click();await settle();
  assert.match(e.prompts.at(-1).content.children.at(-1).textContent,/捕捉记忆.*到期归还/);
  e.categories[2].click();e.tabs[2].click();
  const slots=e.nodes.get('#bpList').children;
  assert.deepEqual(slots.map(s=>s.children[0].src),['UI/item/12137.svg']);
  assert.deepEqual(slots.map(count),['2']);
  e.responses.push(true);slots[0].click();await settle();assert.deepEqual(opened,['medals']);
});

test('油桶和星星进普通道具，显示图标与数量，玩家确认后可打开能量中心或兑换处',async()=>{
 const e=setup({items:[['油桶','16025',3],['星星','12102',3,3]]}),opened=[];
 e.context.BoxGame={openEnergy:id=>opened.push(id)};
 await settle();e.categories[2].click();e.tabs[2].click();
 const slots=e.nodes.get('#bpList').children;
 assert.deepEqual(slots.map(s=>s.children[0].src),['UI/item/16025.svg','UI/item/12102.svg']);
 for(const slot of slots){e.responses.push(true);slot.click();await settle();}
 assert.deepEqual(opened,['16025','12102']);
});

test('同款车不会串色：本人和远端走独立色卡，换帽时移除车漆',()=>{
  const row=['teacup','飞翔的茶杯',0,'Infinity','car-paint-v1:mint','car-power-v1:5900'];
  const {api,context}=setup({items:[],transports:[row]},{hat:'teacup'});
  const layer=context.document.createElement('span');
  const sprite={id:'move',dataset:{},style:{},querySelector:s=>s==='.wearBox'?layer:null};
  assert.equal(api.vehiclePaint(row),'mint');
  assert.equal(api.vehiclePaint(['teacup','飞翔的茶杯','car-paint-v1:url(test)']),'factory');
  assert.equal(api.paintFilter('constructor'),'');
  api.applyHat(sprite,'teacup');assert.match(layer.style.filter,/sepia/);
  sprite.id='peer';api.applyHat(sprite,'teacup');assert.equal(layer.style.filter,'');
  api.applyHat(sprite,'teacup',2,'steel');assert.match(layer.style.filter,/grayscale/);
  api.applyHat(sprite,'default',1,'steel');assert.equal(layer.style.filter,'');
});

test('昆塔会令牌可从普通道具重开手册，取消和打开均不扣令牌',async()=>{
  const e=setup({items:[['昆塔会令牌','12067',3]]}),opened=[];
  const before=JSON.stringify(e.state);e.context.BoxGame={openKuntaClub:()=>opened.push(1)};
  await settle();e.categories[2].click();e.tabs[2].click();const slot=e.nodes.get('#bpList').children[0];
  assert.equal(slot.children[0].src,'UI/item/12067.svg');slot.click();await settle();
  assert.equal(opened.length,0);assert.equal(e.prompts.at(-1).buttons.at(-1),'昆塔手册');
  e.responses.push(true);slot.click();await settle();assert.equal(opened.length,1);
  assert.equal(JSON.stringify(e.state),before);
});

test('从手册找白头巾会切回指定帽子页，不触发快捷穿戴和换装写入',async()=>{
 const caps=[['scarfw','白头巾',0,'Infinity','club-v1'],...Array.from({length:23},(_,i)=>['test'+i,'其他帽'+i,0,'Infinity'])];
 const e=setup({caps},{hat:'default'},true);await settle();
 e.categories[2].click();assert.ok(e.api.locateHat(['10028','scarfw']));await settle();
 assert.equal(e.nodes.get('#bpPage').textContent,'2/2');
 const found=e.nodes.get('#bpList').children[3];
 assert.ok(found.focused);assert.ok(found.classes.has('inventory-found'));
 assert.equal(found.children[0].src,'canvas/mall/assets/wear/scarfw.png');
 const grid=e.nodes.get('#bpList');
 found.parentNode=grid;e.context.document.activeElement=found;
 e.api.refresh({preservePreview:true});
 assert.ok(grid.children[3].focused);assert.ok(grid.children[3].classes.has('inventory-found'));
 e.context.document.activeElement=e.categories[0];e.api.refresh();
 assert.ok(!grid.children[3].focused);assert.ok(!grid.children[3].classes.has('inventory-found'));
 const old=setup({caps:[['10028','白头巾',0,'Infinity']]});await settle();
 assert.ok(old.api.locateHat(['10028','scarfw']));
 assert.equal(old.nodes.get('#bpList').children[0].children[0].src,found.children[0].src);
 assert.equal(e.requests.length,0);assert.equal(e.prompts.length,0);
});

test('宝石页 · 老蜜琥珀三种存档编号共用图标、数量和路易88指引，不混入普通琥珀',async()=>{
 const inventory={gems:[['13','老蜜琥珀'],['12115','老蜜琥珀'],['old-honey-amber','老蜜琥珀'],['12036','琥珀']]};
 const original=JSON.stringify(inventory),e=setup(inventory);await settle();e.categories[6].click();e.tabs[3].click();
 const slots=e.nodes.get('#bpList').children;
 assert.equal(slots.length,2);assert.equal(count(slots[0]),'3');assert.equal(count(slots[1]),'1');
 assert.equal(slots[0].children[0].src,'canvas/dig_mine/assets/item/13.png');
 assert.equal(slots[1].children[0].src,'canvas/dig_mine/assets/item/8.png');
 slots[0].click();await settle();const prompt=e.prompts.at(-1);assert.equal(prompt.title,'老蜜琥珀');
 assert.match(prompt.content.children.at(-1).textContent,/路易88.*银行.*2000/);
 assert.equal(JSON.stringify(inventory),original);
});

test('小红旗用旗杆底座贴合八个方向的盒盖，不用旗面中心也不隐藏盒子',()=>{
  const {api}=setup({caps:[['10035','小红旗',0,'Infinity','traffic-v1']]});
  for(let i=0;i<8;i++){
    const flag=api.describeHat('10035',i),lid=api.describeHat('10353',i);
    assert.equal(flag.attachmentRole,'head');assert.equal(flag.showBody,true);
    const [x,y]=lid.headAnchor.target;
    assert.ok(Math.abs(flag.left+(flag.mirror?40:12)-x)<.01);
    assert.ok(Math.abs(flag.top+45-y)<.01);
    assert.equal(flag.src,'canvas/medals/10035.svg');
  }
});

test('幽灵派对女巫帽正背分开、转身镜像，八向宽檐压住盒盖而不隐藏盒子',()=>{
  const {api}=setup({caps:[['10267','女巫帽',0,'Infinity','festival-v1']]});
  for(let i=0;i<8;i++){
    const hat=api.describeHat('10267',i),lid=api.describeHat('10353',i);
    const [x,y]=lid.headAnchor.target;
    assert.equal(hat.attachmentRole,'head');assert.equal(hat.showBody,true);assert.equal(hat.showFoot,true);
    assert.ok(Math.abs(hat.left+hat.width/2-x)<.01);
    assert.ok(Math.abs(hat.top+hat.height-y-10)<.01);
    assert.equal(hat.src,'canvas/ghost-party/witch-'+Math.min(i,8-i)+'.svg');assert.equal(hat.mirror,i>4);
  }
});

test('万圣节糖果在普通背包，合并有效旧糖和新糖，不把隐卫的幽灵糖果混进来',async()=>{
  const e=setup({items:[['万圣节糖果','16023',3,2],['万圣节糖果','16023',3],['万圣节糖果','16023',3,0],['万圣节糖果','16023',3,'4']]}),opened=[];
  const snapshot=JSON.stringify(e.state);
  e.context.BoxGame={openCandy:()=>opened.push(1)};
  await settle();e.categories[2].click();e.tabs[2].click();
  const slots=e.nodes.get('#bpList').children;
  assert.deepEqual(slots.map(count),['3']);
  assert.equal(slots[0].children[0].src,'UI/item/16023.svg');
  slots[0].click();await settle();assert.equal(opened.length,0);assert.equal(e.prompts[0].buttons.at(-1),'拆糖果');
  e.responses.push(true);slots[0].click();await settle();assert.equal(opened.length,1);
  assert.equal(JSON.stringify(e.state),snapshot);
});

test('春日小画家：八向佩戴压住盒盖，斜向镜像、转身看帽背，图标和普通待机共用正面',()=>{
  const {api,nodes}=setup({caps:[['springArtist','小画家盒帽',0,'Infinity','festival-v1']]});
  const assets=new Set();
  for(let d=0;d<8;d++){
    const hat=api.describeHat('springArtist',d),[x,y]=api.describeHat('10353',d).headAnchor.target;
    assert.equal(hat.attachmentRole,'head');assert.ok(hat.showBody&&hat.showFoot&&hat.seatFit);
    assert.ok(Math.abs(hat.left+hat.width/2-x)<.01);
    assert.ok(Math.abs(hat.top+hat.height*76/96-y)<.01);
    assert.ok(hat.top+hat.height>y+7&&hat.top+hat.height<y+10);
    assert.equal(hat.src,'canvas/paint/artist-'+Math.min(d,8-d)+'.svg');assert.equal(hat.mirror,d>4);
    const svg=fs.readFileSync(path.join(__dirname,'../public/legacy',hat.src),'utf8');
    assert.match(svg,/viewBox="0 0 124 96"/);assert.doesNotMatch(svg,/script|<image|foreignObject|href/i);assets.add(svg);
  }
  assert.equal(assets.size,5);
  assert.match(nodes.get('#bpList').children[0].innerHTML||JSON.stringify(nodes.get('#bpList').children[0].children[0]),/artist-0\.svg/);
});

test('英雄会双款赛车帽各有五幅图，八向贴合盒盖，限时装备先显示期限',async()=>{
  const unique=new Set();
  for(const id of ['10260','10261']){
    const e=setup({caps:[[id,id==='10260'?'赛车帽':'金牌赛车帽',0,Date.now()+86400000,'garage-hero-v1']]},{hat:'default'},true);
    await settle();
    for(let d=0;d<8;d++){
      const hat=e.api.describeHat(id,d),[x,y]=e.api.describeHat('10353',d).headAnchor.target;
      assert.ok(hat.seatFit&&hat.showFoot&&hat.showBody);
      assert.ok(Math.abs(hat.left+hat.width/2-x)<.01&&Math.abs(hat.top+hat.height*76/96-y)<.01);
      const suffix=id==='10260'?'?v=video-434':'';
      assert.equal(hat.src,'UI/garage/heroes/'+id+'-'+Math.min(d,8-d)+'.svg'+suffix);assert.equal(hat.mirror,d>4);
      const svg=fs.readFileSync(path.join(__dirname,'../public/legacy',hat.src.split('?')[0]),'utf8');
      if(id==='10260'){assert.match(svg,/蓝色赛车帽/);assert.match(svg,/#2078e5/);assert.doesNotMatch(svg,/#da293e/);}
      assert.match(svg,/viewBox="0 0 124 96"/);assert.doesNotMatch(svg,/script|<image|foreignObject|href/i);
      unique.add(svg.replace(/<title>.*?<\/title>/,''));
    }
    e.nodes.get('#bpList').children[0].click();await settle();
    assert.match(e.prompts.at(-1).content.children.at(-1).textContent,/赛车英雄会.*北京时间.*到期/);
    assert.equal(e.requests.length,0);
  }
  assert.equal(unique.size,10);
});

test('挑战好友三 · 从普通道具找到十份纪念物和五份金银花，掌印只作示意，打开不使用',async()=>{
 const palm='local:big-palm',items=[...Array.from({length:22},(_,i)=>['其他'+i,'other'+i,3]),
  ...Array.from({length:10},()=>['大手巴掌',palm,3]),...Array.from({length:5},()=>['金银花','60040010',3])];
 const e=setup({items});await settle();const before=JSON.stringify(e.state);
 for(const [id,name,src,q,re] of [[palm,'大手巴掌','canvas/achievements/big-palm.svg','10',/本机纪念物.*示意.*不可装备/],
   ['60040010','金银花','UI/item/medium-potion.svg','5',/道场行囊.*35 点精力/]]){
  assert.equal(e.api.locateItem(id),true);await settle();
  const found=e.nodes.get('#bpList').children.find(n=>n.dataset.inventoryFound===id);
  assert.ok(found?.focused);assert.equal(found.children[0].src,src);assert.equal(found.children[1].textContent,q);
  found.click();await settle();const p=e.prompts.at(-1);
  assert.equal(p.title,name);assert.deepEqual({...p.buttons},{confirm:'关闭'});assert.match(p.content.children.at(-1).textContent,re);
 }
 assert.equal(e.requests.length,0);assert.equal(JSON.stringify(e.state),before);
});

test('剧情奖励 · 翻到魔法汤圆并聚焦，不能顺带使用或换装',async()=>{
 const items=[['魔法汤圆','16044',3,2],...Array.from({length:23},(_,i)=>['其他'+i,'other'+i,3])];
 const e=setup({items});await settle();const before=JSON.stringify(e.state);
 assert.equal(e.api.locateItem('16044'),true);await settle();
 const found=e.nodes.get('#bpList').children.find(n=>n.dataset.inventoryFound==='16044');
 assert.ok(found?.focused);assert.ok(found.classes.has('inventory-found'));
 assert.equal(e.prompts.length,0);assert.equal(e.requests.length,0);
 assert.equal(JSON.stringify(e.state),before);
});

test('擂台三色腰带帽 · 背包、场景八方向共用盒盖锚点，不套用正面图',async()=>{
  const unique=new Set();
  for(const id of ['10255','10256','10257']){
    const e=setup({caps:[[id,'擂台腰带帽',0,'Infinity','ring-prize-v1']]},{hat:'default'},true);await settle();
    assert.equal(e.api.locateHat([id]),true);
    for(let d=0;d<8;d++){
      const hat=e.api.describeHat(id,d),[x,y]=e.api.describeHat('10353',d).headAnchor.target;
      assert.ok(hat.seatFit&&hat.showFoot&&hat.showBody);
      assert.ok(Math.abs(hat.left+hat.width/2-x)<.01&&Math.abs(hat.top+hat.height*76/96-y)<.01);
      assert.equal(hat.src,'UI/leitai/'+id+'-'+Math.min(d,8-d)+'.svg');assert.equal(hat.mirror,d>4);
      const svg=fs.readFileSync(path.join(__dirname,'../public/legacy',hat.src),'utf8');
      assert.match(svg,/viewBox="0 0 124 96"/);assert.doesNotMatch(svg,/script|<image|foreignObject|href/i);
      unique.add(svg.replace(/<title>.*?<\/title>/,''));
    }
  }
  assert.equal(unique.size,15);
});

test('四支代表队队帽和口号评选飞侠帽 · 每款五角度、八个方向均贴住盒盖，图形不共用占位文件',async()=>{
  const unique=new Set();
  for(const id of ['10247','10248','10249','10250','10125']){
    const e=setup({caps:[[id,id==='10125'?'红十字飞侠':'队帽',0,'Infinity','sports-v1']]},{hat:'default'},true);await settle();
    assert.equal(e.api.locateHat([id]),true);
    for(let d=0;d<8;d++){
      const hat=e.api.describeHat(id,d),[x,y]=e.api.describeHat('10353',d).headAnchor.target;
      assert.ok(hat.seatFit&&hat.showFoot&&hat.showBody);
      assert.ok(Math.abs(hat.left+hat.width/2-x)<.01&&Math.abs(hat.top+hat.height*76/96-y)<.01);
      assert.equal(hat.src,'canvas/sports/'+id+'-'+Math.min(d,8-d)+'.svg');assert.equal(hat.mirror,d>4);
      const svg=fs.readFileSync(path.join(__dirname,'../public/legacy',hat.src),'utf8');
      assert.match(svg,/viewBox="0 0 124 96"/);assert.doesNotMatch(svg,/script|<image|foreignObject|href/i);
      unique.add(svg.replace(/<title>.*?<\/title>/,''));
    }
  }
  assert.equal(unique.size,25);
});

test('车站五角星帽和恐龙宝宝 · 背包、场景八方向共用盒盖锚点，图样各自独立',async()=>{
  const unique=new Set();
  for(const [id,name,mark] of [['10044','五角星帽','basket-v1'],['10266','恐龙宝宝','dino-baby-v1']]){
    const e=setup({caps:[[id,name,0,'Infinity',mark]]},{hat:'default'},true);await settle();
    assert.equal(e.api.locateHat([id]),true);
    for(let d=0;d<8;d++){
      const hat=e.api.describeHat(id,d),[x,y]=e.api.describeHat('10353',d).headAnchor.target;
      assert.ok(hat.seatFit&&hat.showFoot&&hat.showBody);
      assert.ok(Math.abs(hat.left+hat.width/2-x)<.01&&Math.abs(hat.top+hat.height*76/96-y)<.01);
      assert.equal(hat.src,'canvas/station-basket/'+id+'-'+Math.min(d,8-d)+'.svg');assert.equal(hat.mirror,d>4);
      const svg=fs.readFileSync(path.join(__dirname,'../public/legacy',hat.src),'utf8');
      assert.match(svg,/viewBox="0 0 124 96"/);assert.doesNotMatch(svg,/script|<image|foreignObject|href/i);
      unique.add(svg.replace(/<title>.*?<\/title>/,''));
    }
  }
  assert.equal(unique.size,10);
});

test('金字塔圣诞专场 · 背包和八向头顶共用已有静态图标，不当作交通工具',async()=>{
 for(const [id,name,y0] of [['10086','急速滑板',58],['10031','雪糕飞行器',62]]){
  const e=setup({caps:[[id,name,0,'Infinity','auction-christmas-v1']]},{hat:'default'},true);
  await settle();assert.equal(e.api.locateHat([id]),true);
  const slot=e.nodes.get('#bpList').children[0],src='assets/wear/video/'+id+'.svg';
  assert.equal(slot.children[0].src,src);
  const svg=fs.readFileSync(path.join(__dirname,'../public/legacy',src),'utf8');
  assert.ok(svg.includes(name));assert.match(svg,/viewBox="0 0 84 76"/);
  const layer=e.context.document.createElement('span');
  layer.querySelector=q=>q==='img'?layer.children[0]:null;
  const avatar={id:'peer',dataset:{},style:{},querySelector:q=>q==='.wearBox'?layer:null};
  for(let d=0;d<8;d++){
   const hat=e.api.applyHat(avatar,id,d),[x,y]=e.api.describeHat('10353',d).headAnchor.target;
   assert.equal(hat.src,src);assert.equal(hat.imageFrame.view,'static-front');
   assert.ok(hat.seatFit&&hat.showFoot&&hat.showBody&&!hat.mirror&&hat.attachmentRole==='head');
   assert.ok(Math.abs(hat.left+hat.width/2-x)<.01&&Math.abs(hat.top+hat.height*y0/76-y)<.01);
  }
  const old=layer.children[0];assert.equal(old.src,src);assert.equal(layer.dataset.localHat,id);
  e.api.applyHat(avatar,'10037',0);assert.notEqual(old,layer.children[0]);
  slot.click();await settle();assert.equal(e.requests.length,1);assert.equal(e.requests[0].id,id);
  assert.equal(e.state.outfit.hat,'default');assert.equal(e.prompts.length,0);
  e.state.outfit.hat=id;e.requests[0].resolve(true);await settle();
  assert.equal(e.nodes.get('#bpList').children[0].getAttribute('aria-pressed'),'true');
 }
});

test('金字塔八月专场 · 两顶盒帽均能从背包选择，八个朝向沿用盒盖接触点',async()=>{
 const unique=new Set();
 for(const [id,name] of [['10037','小龙人'],['10038','面包移动城堡']]){
  const e=setup({caps:[[id,name,0,'Infinity','auction-august-v1']]},{hat:'default'},true);
  await settle();
  for(let d=0;d<8;d++){
   const hat=e.api.describeHat(id,d),[x,y]=e.api.describeHat('10353',d).headAnchor.target;
   assert.ok(hat.seatFit&&hat.showFoot&&hat.showBody);
   assert.ok(Math.abs(hat.left+hat.width/2-x)<.01&&Math.abs(hat.top+hat.height*76/96-y)<.01);
   assert.equal(hat.src,'canvas/auction/hats/'+id+'-'+Math.min(d,8-d)+'.svg');
   assert.equal(hat.mirror,d>4);
   const svg=fs.readFileSync(path.join(__dirname,'../public/legacy',hat.src),'utf8');
   assert.ok(svg.includes(name));assert.match(svg,/viewBox="0 0 124 96"/);
   assert.doesNotMatch(svg,/script|<image|foreignObject|href/i);unique.add(svg.replace(/<title>.*?<\/title>/,''));
  }
  e.nodes.get('#bpList').children[0].click();await settle();
  assert.equal(e.requests.length,1);assert.equal(e.requests[0].id,id);assert.equal(e.prompts.length,0);
  e.requests[0].resolve(true);await settle();
 }
 assert.equal(unique.size,10);
});

test('密使商城 · 五款补画盒帽均可快速佩戴，正面试戴与八个方向沿用盒盖接触点',async()=>{
 const unique=new Set();
 for(const [id,name] of [['10075','龙帽'],['10224','圣诞老人'],['10196','微笑斑马'],['10192','疯狂的兔子'],['10191','甜蜜的兔子']]){
  const e=setup({caps:[[id,name,0,'Infinity','envoy-shop-v1']]},{hat:'default'},true);
  await settle();
  for(let d=0;d<8;d++){
   const hat=e.api.describeHat(id,d),[x,y]=e.api.describeHat('10353',d).headAnchor.target;
   assert.ok(hat.seatFit&&hat.showFoot&&hat.showBody);
   assert.ok(Math.abs(hat.left+hat.width/2-x)<.01&&Math.abs(hat.top+hat.height*76/96-y)<.01);
   assert.equal(hat.src,'canvas/envoy/hats/'+id+'-'+Math.min(d,8-d)+'.svg');
   assert.equal(hat.mirror,d>4);
   const svg=fs.readFileSync(path.join(__dirname,'../public/legacy',hat.src),'utf8');
   assert.ok(svg.includes(name));assert.match(svg,/viewBox="0 0 124 96"/);
   assert.doesNotMatch(svg,/script|<image|foreignObject|href/i);unique.add(svg.replace(/<title>.*?<\/title>/,''));
  }
  e.nodes.get('#bpList').children[0].click();await settle();
  assert.equal(e.requests.length,1);assert.equal(e.requests[0].id,id);assert.equal(e.prompts.length,0);
  e.requests[0].resolve(true);await settle();
 }
 assert.equal(unique.size,25);
});

test('背包分类 · 体验灵哨归密使，刮刮机的魅影仍在普通盒帽',async()=>{
 const end=Date.now()+86400000;
 const e=setup({caps:[['10190','灵哨',0,end,'envoy-whistle-v1'],['10181','魅影',0,end]]},{hat:'default'},true);
 await settle();
 const list=e.nodes.get('#bpList');
 for(const [tab,expected] of [[1,'灵哨'],[2,'魅影']]){
  e.tabs[tab].click();await settle();
  assert.equal(list.children.length,1);
  assert.equal(list.children[0].title,expected);
 }
 e.tabs[0].click();await settle();assert.equal(list.children.length,2);
});

test('密使斗篷 · 八向仍可见原身体、脚步，卸下后恢复普通外观，背包先核对北京时间',async()=>{
 const e=setup({caps:[['10080','隐身斗篷',0,Date.now()+86400000,'envoy-cloak-v1']]},{hat:'default'},true);
 await settle();e.tabs[1].click();await settle();
 const layer=e.context.document.createElement('span');
 const sprite={id:'peer',dataset:{},style:{},querySelector:s=>s==='.wearBox'?layer:null};
 for(let d=0;d<8;d++){
  const art=e.api.describeHat('10080',d);
  assert.equal(art.mirror,d>4);assert.ok(art.showFoot&&art.showBody);
  assert.equal(art.src,'UI/avatar/10080.svg');
  e.api.applyHat(sprite,'10080',d);assert.equal(sprite.dataset.cloak,'1');
  assert.equal(sprite.dataset.phantom,undefined);
 }
 e.api.applyHat(sprite,'default');assert.equal(sprite.dataset.cloak,undefined);
 const list=e.nodes.get('#bpList');assert.equal(list.children.length,1);
 list.children[0].click();await settle();assert.equal(e.requests.length,0);
 const prompt=e.prompts.at(-1);assert.ok(prompt.text.includes('披上'));
 assert.equal(prompt.content.children[0].src,'UI/avatar/10080.svg');
 assert.equal(prompt.buttons[1],'披上');
 assert.match(prompt.content.children.at(-1).textContent,/隐身斗篷.*半透明.*北京时间.*到期归还/);
 e.tabs[2].click();await settle();assert.equal(list.children.length,0);
});

test('爱之翼使用独立的五幅朝向图，八向跟随盒盖，不遮挡身体或沿用其他翅膀',async()=>{
  const e=setup({caps:[['10272','爱之翼',0,'Infinity','cupid-v1']]},{hat:'default'},true);
  await settle();
  const artwork=new Set();
  for(let d=0;d<8;d++){
    const h=e.api.describeHat('10272',d),[x,y]=e.api.describeHat('10353',d).headAnchor.target;
    assert.ok(h.seatFit&&h.showBody&&h.showFoot);
    assert.equal(h.mirror,d>4);
    assert.ok(Math.abs(h.left+h.width/2-x)<.01&&Math.abs(h.top+h.height*76/96-y)<.01);
    assert.equal(h.src,'canvas/cupid/wings-'+Math.min(d,8-d)+'.svg');
    const svg=fs.readFileSync(path.join(__dirname,'../public/legacy',h.src),'utf8');
    assert.match(svg,/viewBox="0 0 124 96"/);assert.doesNotMatch(svg,/script|<image|foreignObject|href="[^#]/i);
    artwork.add(svg);
  }
  assert.equal(artwork.size,5);
});

test('装扮尺寸与坐骑裁切 · 展开后的 392 张图和 32 个朝向逐项保留',()=>{
  // Baseline taken from the expanded registration data at 16328fa.
  const ctx={window:{}};
  vm.runInNewContext(source.replace('window.BoxInventory = api;', 'window.tables={HEAD_IMAGES,VEHICLE_VIEWS,HEAD_REGISTRATIONS};'),ctx);
  const {HEAD_IMAGES,VEHICLE_VIEWS,HEAD_REGISTRATIONS}=ctx.window.tables;
  assert.equal(Object.keys(HEAD_IMAGES).length,392);
  assert.equal(Object.keys(VEHICLE_VIEWS).length,4);
  for(const views of Object.values(VEHICLE_VIEWS)){
    assert.equal(views.map(view=>view.vehicleDirection).join(' '),'S SE E NE N NW W SW');
    assert.equal(new Set(views.map(view=>view.frame)).size,8);
  }
  assert.match(VEHICLE_VIEWS['40009'][1].frameClipPath,/35\.312%/);
  function digest(data){
    const sorted=Object.fromEntries(Object.entries(data).sort(([a],[b])=>a<b?-1:a>b?1:0));
    return require('node:crypto').createHash('sha256').update(JSON.stringify(sorted)).digest('hex');
  }
  assert.equal(digest(HEAD_IMAGES),'a8032e618049868d5f49258200a210a73556b5d3c69abae056b40999faa86868');
  assert.equal(digest(VEHICLE_VIEWS),'4e5996aab246d97d5adc2ca9d9d8fe3bf70ac04200fe5e97bd12546ab9dcffd0');
  // 第 660 批归并同一件装扮八个方向的重复尺寸，仍逐件核对原始注册表。
  assert.equal(Object.keys(HEAD_REGISTRATIONS).length,78);
  assert.equal(digest(HEAD_REGISTRATIONS),'1b03d661d93b74898ef2eb9af8bdcb38e60073fab0d05db0f2923766489ee000');
  for(const [id,name] of Object.entries({10045:'snail_hat',10106:'zhihuihuapen',10120:'sunflower',10180:'baozi',10365:'aquarius'})){
    assert.equal(HEAD_REGISTRATIONS[id],HEAD_REGISTRATIONS[name]);
  }
});

test('创意小画家 · 奥运获奖帽与春日帽分别存放，复用五面本地美术跟随八向转身',()=>{
  const {api,nodes}=setup({caps:[['olympicArtist','创意小画家',0,'Infinity','festival-v1'],['springArtist','小画家盒帽',0,'Infinity','festival-v1']]});
  for(let dir=0;dir<8;dir++){
    const cap=api.describeHat('olympicArtist',dir),spring=api.describeHat('springArtist',dir);
    assert.equal(cap.id,'olympicArtist');assert.equal(cap.src,spring.src);
    assert.equal(cap.left,spring.left);assert.equal(cap.top,spring.top);assert.equal(cap.mirror,dir>4);
  }
  assert.equal(nodes.get('#bpList').children.length,2);
});

test('星星雨 · 黄星星与龙虎星星分格，余额和兑换指向正确，取消不跳转',async()=>{
 const e=setup({items:[['星星','12102',3,2],['黄星星','yellowStar',3,103],['错数','yellowStar',3,-1]]}),calls=[];
 const before=JSON.stringify(e.state);
 e.context.BoxGame={openEnergy:id=>calls.push(id),visitStarRain:()=>calls.push('square')};
 await settle();e.categories[2].click();e.tabs[2].click();
 const list=e.nodes.get('#bpList').children;
 assert.deepEqual(list.map(count),['2','103']);
 assert.deepEqual(list.map(s=>s.children[0].src),['UI/item/12102.svg','UI/item/yellowStar.svg']);
 e.responses.push(false);list[1].click();await settle();
 assert.match(e.prompts.at(-1).text,/已收集 103 颗黄星星/);assert.deepEqual(calls,[]);
 for(const slot of list){e.responses.push(true);slot.click();await settle();}
 assert.deepEqual(calls,['12102','square']);assert.equal(JSON.stringify(e.state),before);
});
test('星星雨 · 两顶专属盒帽在八个方向贴合头部，保留五幅本地视图和原始编号',async()=>{
 for(const [id,name] of [['10369','奶泡泡盒帽'],['10370','嘎嘎的盒帽']]){
  const e=setup({caps:[[id,name,0,'Infinity','star-rain-v1']]},{hat:'default'},true);
  await settle();const files=new Set();
  for(let d=0;d<8;d++){
   const hat=e.api.describeHat(id,d);
   assert.equal(hat.id,id);assert.equal(hat.mirror,d>4);
   assert.equal(hat.src,'UI/star-rain/'+id+'-'+Math.min(d,8-d)+'.svg');
   const svg=fs.readFileSync(path.join(__dirname,'../public/legacy',hat.src),'utf8');
   assert.ok(svg.includes(name));assert.match(svg,/viewBox="0 0 124 96"/);
   assert.doesNotMatch(svg,/script|<image|foreignObject|href/i);
   assert.equal(hat.attachmentRole,'head');assert.ok(Number.isFinite(hat.top)&&Number.isFinite(hat.left));files.add(svg);
  }
  assert.equal(files.size,5);
  e.nodes.get('#bpList').children[0].click();await settle();
  assert.equal(e.requests.length,1);assert.equal(e.requests[0].id,id);
  e.requests[0].resolve(true);await settle();
 }
});

test('柠檬娃娃 · 菠菜的盒帽在八个方向贴合头部，保留五幅本地视图和原始编号',async()=>{
 for(const [id,name] of [['10374','菠菜的盒帽']]){
  const e=setup({caps:[[id,name,0,'Infinity','lemon-gift-v1']]},{hat:'default'},true);
  await settle();const files=new Set();
  for(let d=0;d<8;d++){
   const hat=e.api.describeHat(id,d);
   assert.equal(hat.id,id);assert.equal(hat.mirror,d>4);
   assert.equal(hat.src,'canvas/lemon-hats/'+id+'-'+Math.min(d,8-d)+'.svg');
   const svg=fs.readFileSync(path.join(__dirname,'../public/legacy',hat.src),'utf8');
   assert.ok(svg.includes(name));assert.match(svg,/viewBox="0 0 124 96"/);
   assert.doesNotMatch(svg,/script|<image|foreignObject|href/i);
   assert.equal(hat.attachmentRole,'head');assert.ok(Number.isFinite(hat.top)&&Number.isFinite(hat.left));files.add(svg);
  }
  assert.equal(files.size,5);
  e.nodes.get('#bpList').children[0].click();await settle();
  assert.equal(e.requests.length,1);assert.equal(e.requests[0].id,id);
  e.requests[0].resolve(true);await settle();
 }
});

test('感恩接力 · 两种帽号可手动穿脱，五张方向图与八向盒盖贴合，爱之翼仍用原图',async()=>{
  for(const id of [10067,'10067']){
    const caps=[[id,'感恩帽',0,'Infinity','thanks-relay'],['10272','爱之翼',0,'Infinity']];
    const e=setup({caps}),before=JSON.stringify(caps);await settle();
    assert.equal(e.api.locateHat(['10067']),true);
    const icon=e.nodes.get('#bpList').children.find(v=>v.dataset.inventoryFound==='10067');
    assert.ok(icon.focused);assert.equal(icon.children[0].src,'canvas/gratitude/10067-0.svg');
    icon.click();await settle();
    assert.match(e.prompts.at(-1).content.children.at(-1).textContent,/感恩周.*本机绘制/);
    assert.equal(e.requests.length,0);
    e.responses.push(true);icon.click();await settle();
    assert.equal(e.requests[0].id,'10067');e.state.outfit.hat='10067';e.requests[0].resolve(true);await settle();
    const worn=e.nodes.get('#bpList').children.find(v=>v.title==='感恩帽（已穿戴）');
    e.responses.push(true);worn.click();await settle();assert.equal(e.requests[1].id,'default');
    e.requests[1].resolve(true);await settle();assert.equal(JSON.stringify(caps),before);
    const views=new Set();
    for(let d=0;d<8;d++){
      const hat=e.api.describeHat('10067',d),wings=e.api.describeHat('10272',d);
      assert.ok(wings.src.startsWith('canvas/cupid/wings-'));
      assert.equal(hat.src,'canvas/gratitude/10067-'+Math.min(d,8-d)+'.svg');
      assert.equal(hat.mirror,d>4);assert.deepEqual([...hat.headAnchor.source],[62,76]);
      assert.deepEqual([...hat.headAnchor.target],[...wings.headAnchor.target]);
      assert.equal(hat.width,62);assert.equal(hat.height,48);
      const svg=fs.readFileSync(path.join(__dirname,'../public/legacy',hat.src),'utf8');
      assert.match(svg,/感恩帽.*本机绘制/);views.add(svg);
    }
    assert.equal(views.size,5);
  }
});

test('隐卫战甲 · 与英雄套装各用各图，旧数字帽行仍可手选字符串穿戴、卸下',async()=>{
 for(const id of [10373,'10373']){
  const caps=[['10372','英雄套装',0,'Infinity','achievement-v1'],[id,'隐卫战甲',0,'Infinity']];
  const e=setup({caps}),before=JSON.stringify(caps);await settle();
  assert.equal(e.api.locateHat(['10373']),true);assert.equal(e.requests.length,0);
  const found=e.nodes.get('#bpList').children.find(v=>v.dataset.inventoryFound==='10373');
  assert.ok(found.focused);assert.equal(found.children[0].src,'canvas/achievements/10373-0.svg');
  found.click();await settle();
  assert.match(e.prompts.at(-1).content.children.at(-1).textContent,/本机示意.*不增加战力/);assert.equal(e.requests.length,0);
  e.responses.push(true);found.click();await settle();
  assert.equal(e.requests[0].id,'10373');e.state.outfit.hat='10373';e.requests[0].resolve(true);await settle();
  const worn=e.nodes.get('#bpList').children.find(v=>v.title?.includes('隐卫战甲'));
  e.responses.push(true);worn.click();await settle();assert.equal(e.requests[1].id,'default');
  e.requests[1].resolve(true);await settle();assert.equal(JSON.stringify(caps),before);
  for(let dir=0;dir<8;dir++){
   const hat=e.api.describeHat('10373',dir),hero=e.api.describeHat('10372',dir);
   assert.notEqual(hat.src,hero.src);assert.deepEqual([...hat.headAnchor.source],[62,76]);
   assert.deepEqual([...hat.headAnchor.target],[...hero.headAnchor.target]);assert.equal(hat.width,60);
   const svg=fs.readFileSync(path.join(__dirname,'../public/legacy',hat.src),'utf8');assert.match(svg,/隐卫战甲盒帽.*本机示意/);
  }
 }
});
test('成就达人、暑期活跃星与欢乐圣诞帽 · 四款活动装扮在八个方向贴合头部，保留五幅本地视图和原始编号',async()=>{
 for(const [id,name,folder,source] of [['10372','英雄套装','achievements','achievement-v1'],
  ['10373','隐卫战甲','achievements','achievement-v1'],
  ['10371','活跃星套装','summer-stars','summer-stars-v1'],
  ['10357','欢乐圣诞帽','station-tree','station-tree-v1']]){
  const e=setup({caps:[[id,name,0,'Infinity',source]]},{hat:'default'},true);
  await settle();const files=new Set();
  for(let d=0;d<8;d++){
   const hat=e.api.describeHat(id,d);
   assert.equal(hat.id,id);assert.equal(hat.mirror,d>4);
   assert.equal(hat.src,'canvas/'+folder+'/'+id+'-'+Math.min(d,8-d)+'.svg');
   const svg=fs.readFileSync(path.join(__dirname,'../public/legacy',hat.src),'utf8');
   assert.ok(svg.includes(name));assert.match(svg,/viewBox="0 0 124 96"/);
   assert.doesNotMatch(svg,/script|<image|foreignObject|href/i);
   assert.equal(hat.attachmentRole,'head');assert.ok(Number.isFinite(hat.top)&&Number.isFinite(hat.left));files.add(svg);
  }
  assert.equal(files.size,5);
  e.nodes.get('#bpList').children[0].click();await settle();
  assert.equal(e.requests.length,1);assert.equal(e.requests[0].id,id);
  e.requests[0].resolve(true);await settle();
 }
});

test('紫色灵哨 · 密使栏、预览和八向外观共用同一套魅影，每次换回普通灵哨都清除调色',async()=>{
 const e=setup({caps:[['10273','紫色灵哨',0,Date.now()+86400000,'envoy-purple-v1']]},{hat:'default'},true);
 vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../public/legacy/canvas/mall/cap-packs.js'),'utf8'),e.context);
 await settle();e.tabs[1].click();await settle();
 const layer=e.context.document.createElement('span');
 const sprite={id:'peer',dataset:{},style:{},querySelector:s=>s==='.wearBox'?layer:null};
 for(let d=0;d<8;d++){
  const art=e.api.describeHat('10273',d);
  assert.equal(art.src,e.api.describeHat('10190',d).src);assert.match(art.src,/meiying_b/);
  e.api.applyHat(sprite,'10273',d);assert.equal(sprite.dataset.phantom,'1');
  assert.equal(sprite.dataset.purpleWhistle,'1');assert.match(layer.style.filter,/hue-rotate/);
  e.api.applyHat(sprite,'10190',d);assert.equal(sprite.dataset.phantom,'1');
  assert.equal(sprite.dataset.purpleWhistle,undefined);assert.equal(layer.style.filter,'');
 }
 e.api.applyHat(sprite,'default');assert.equal(sprite.dataset.phantom,undefined);
 const list=e.nodes.get('#bpList');assert.equal(list.children.length,1);
 assert.equal(list.children[0].title,'紫色灵哨');list.children[0].click();await settle();
 const prompt=e.prompts.at(-1);assert.match(prompt.text,/召唤紫色魅影/);
 assert.equal(prompt.buttons[1],'召唤');assert.match(prompt.content.children[0].style.filter,/hue-rotate/);
 assert.match(prompt.content.children.at(-1).textContent,/紫色灵哨.*北京时间.*到期归还/);
});

test('争霸赛运动柜 · 五款运动盒帽的五幅图接齐八向，位于盒盖上且保留实际编号',async()=>{
 for(const [id,name] of [['10211','糖果沙包'],['10056','橄榄先锋'],['10013','南包王'],['10006','跑跑摩托'],['10149','帅气小贝']]){
  const e=setup({caps:[[id,name,0,'Infinity']]},{hat:'default'},true);
  await settle();const files=new Set();
  for(let d=0;d<8;d++){
   const hat=e.api.describeHat(id,d);
   assert.equal(hat.id,id);assert.equal(hat.mirror,d>4);
   assert.equal(hat.src,'canvas/island/sport/'+id+'-'+Math.min(d,8-d)+'.svg');
   const svg=fs.readFileSync(path.join(__dirname,'../public/legacy',hat.src),'utf8');
   assert.ok(svg.includes(name));assert.match(svg,/viewBox="0 0 124 96"/);
   assert.doesNotMatch(svg,/script|<image|foreignObject|href/i);
   assert.equal(hat.attachmentRole,'head');
   const [x,y]=hat.headAnchor.target;
   assert.ok(Math.abs(hat.left+hat.width/2-x)<1e-6&&Math.abs(hat.top+hat.height*76/96-y)<1e-6);
   files.add(svg);
  }
  assert.equal(files.size,5);
  e.nodes.get('#bpList').children[0].click();await settle();
  assert.equal(e.requests.length,1);assert.equal(e.requests[0].id,id);
  e.requests[0].resolve(true);await settle();
 }
});

test('开学季 · 四款新盒帽的五幅图接齐八向，位于盒盖上且保留实际编号',async()=>{
 for(const [id,name] of [['10210','钢笔帽'],['10209','疯狂卷笔刀'],['10212','顶顶棒'],['10208','强力橡皮擦']]){
  const e=setup({caps:[[id,name,0,'Infinity']]},{hat:'default'},true);
  await settle();const files=new Set();
  for(let d=0;d<8;d++){
   const hat=e.api.describeHat(id,d);
   assert.equal(hat.id,id);assert.equal(hat.mirror,d>4);
   assert.equal(hat.src,'canvas/island/school/'+id+'-'+Math.min(d,8-d)+'.svg');
   const svg=fs.readFileSync(path.join(__dirname,'../public/legacy',hat.src),'utf8');
   assert.ok(svg.includes(name));assert.match(svg,/viewBox="0 0 124 96"/);
   assert.doesNotMatch(svg,/script|<image|foreignObject|href/i);
   assert.equal(hat.attachmentRole,'head');
   const [x,y]=hat.headAnchor.target;
   assert.ok(Math.abs(hat.left+hat.width/2-x)<1e-6&&Math.abs(hat.top+hat.height*76/96-y)<1e-6);
   files.add(svg);
  }
  assert.equal(files.size,5);
  e.nodes.get('#bpList').children[0].click();await settle();
  assert.equal(e.requests.length,1);assert.equal(e.requests[0].id,id);
  e.requests[0].resolve(true);await settle();
 }
});

test('女孩系列 · 四款新盒帽的五幅图接齐八向，位于盒盖上且保留实际编号',async()=>{
 for(const [id,name] of [['10065','小甜甜'],['10052','红粉佳人'],['10049','小红阿拉'],['10219','小红帽']]){
  const e=setup({caps:[[id,name,0,'Infinity']]},{hat:'default'},true);
  await settle();const files=new Set();
  for(let d=0;d<8;d++){
   const hat=e.api.describeHat(id,d);
   assert.equal(hat.id,id);assert.equal(hat.mirror,d>4);
   assert.equal(hat.src,'canvas/island/girls/'+id+'-'+Math.min(d,8-d)+'.svg');
   const svg=fs.readFileSync(path.join(__dirname,'../public/legacy',hat.src),'utf8');
   assert.ok(svg.includes(name));assert.match(svg,/viewBox="0 0 124 96"/);
   assert.doesNotMatch(svg,/script|<image|foreignObject|href/i);
   assert.equal(hat.attachmentRole,'head');
   const [x,y]=hat.headAnchor.target;
   assert.ok(Math.abs(hat.left+hat.width/2-x)<1e-6&&Math.abs(hat.top+hat.height*76/96-y)<1e-6);
   files.add(svg);
  }
  assert.equal(files.size,5);
  e.nodes.get('#bpList').children[0].click();await settle();
  assert.equal(e.requests.length,1);assert.equal(e.requests[0].id,id);
  e.requests[0].resolve(true);await settle();
 }
});

async function checkEventHat(id,name,folder){
  const e=setup({caps:[[id,name,0,'Infinity']]},{hat:'default'},true);
  await settle();const files=new Set();
  for(let d=0;d<8;d++){
   const hat=e.api.describeHat(id,d);
   assert.equal(hat.id,id);assert.equal(hat.mirror,d>4);
   assert.equal(hat.src,folder+'/'+id+'-'+Math.min(d,8-d)+'.svg');
   const svg=fs.readFileSync(path.join(__dirname,'../public/legacy',hat.src),'utf8');
   assert.ok(svg.includes(name));assert.match(svg,/viewBox="0 0 124 96"/);
   assert.doesNotMatch(svg,/script|<image|foreignObject|href/i);
   assert.equal(hat.attachmentRole,'head');
   const [x,y]=hat.headAnchor.target;
   assert.ok(Math.abs(hat.left+hat.width/2-x)<1e-6&&Math.abs(hat.top+hat.height*76/96-y)<1e-6);
   files.add(svg);
  }
  assert.equal(files.size,5);
  e.nodes.get('#bpList').children[0].click();await settle();
  assert.equal(e.requests.length,1);assert.equal(e.requests[0].id,id);
  e.requests[0].resolve(true);await settle();
}

test('五色彩灯 · 五款盒帽的五幅图接齐八向，位于盒盖上且保留实际编号',async()=>{
 for(const [id,name] of [['10091','彩灯小蓝'],['10090','彩灯小黄'],['10089','彩灯小红'],['10088','彩灯小绿'],['10087','彩灯小紫']]){
  await checkEventHat(id,name,'canvas/island/lights');
 }
});

test('绿色精灵帽 · 补绘五幅接齐八向，在背包手动佩戴',async()=>{
 await checkEventHat('10368','绿色精灵帽','life/field/green');
});

test('欢乐游戏帽 · 旧图名和 10213 共用原包的八张方向图，定位只选中背包格',async()=>{
  const source=fs.readFileSync(path.join(__dirname,'../public/legacy/canvas/mall/cap-packs.js'),'utf8');
  for(const id of ['10213','happy_game']){
    const e=setup({caps:[[id,'欢乐游戏帽',0,'Infinity','game-hat-v1']]},{hat:'default'},true);
    vm.runInNewContext(source,e.context);await settle();
    assert.equal(e.api.locateHat([id]),true);
    const slot=e.nodes.get('#bpList').children[0];
    assert.equal(slot.dataset.inventoryFound,id);
    assert.match(slot.children[0].src,/happy_game\/s\.png$/);
    const paths=new Set();
    for(const [d,file] of ['s','se','e','ne','n','nw','w','sw'].entries()){
      const view=e.api.describeHat(id,d);
      assert.equal(view.id,id);assert.equal(view.attachmentRole,'head');
      assert.equal(view.src,'canvas/mall/assets/wear/custom/happy_game/'+file+'.png');
      assert.equal(view.imageFrame.view,'source-direction');assert.ok(view.seatFit&&view.showFoot&&view.showBody);
      const png=fs.readFileSync(path.join(__dirname,'../public/legacy',view.src));
      assert.equal(png.readUInt32BE(16),view.imageFrame.sourceWidth);
      assert.equal(png.readUInt32BE(20),view.imageFrame.sourceHeight);
      const old=e.api.describeHat('happy_game',d);
      assert.deepEqual([view.left,view.top,view.width,view.mirror],[old.left,old.top,old.width,old.mirror]);
      paths.add(view.src);
    }
    assert.equal(paths.size,8);assert.equal(e.requests.length,0);
  }
});

test('推推猫头鹰面罩 · 八个朝向共用商城原图框，贴合面部，转身后面罩藏在盒身后',()=>{
  const ctx={window:{},document:{}};
  vm.runInNewContext(source,ctx);
  const {describeHat}=ctx.window.BoxInventory;
  for(let dir=0;dir<8;dir++){
    const hat=describeHat('10034',dir);
    assert.equal(hat.attachmentRole,'head');assert.equal(hat.seatStrategy,'mask');
    assert.equal(hat.src,'canvas/mall/assets/wear/community/preview-page05-v1.png');
    assert.equal(hat.underBody,dir>=3&&dir<=5);
    assert.deepEqual([...hat.headAnchor.sheetSource],[627,1071]);
    assert.equal(!!hat.frameClipPath,dir===2||dir===6);assert.equal(hat.mirror,dir===6);
    const [u,v]=hat.headAnchor.source,[x,y]=hat.headAnchor.target;
    assert.ok(Math.abs(hat.left+u*hat.width/hat.frame.width-x)<1e-6);
    assert.ok(Math.abs(hat.top+v*hat.height/hat.frame.height-y)<1e-6);
    assert.deepEqual(hat,describeHat('10034',dir-8));
  }
});

test('推推西瓜帽 · 编号 10109 与既有 xigua 共用所有八向穿戴图和锚点，背包也用同款缩略图',async()=>{
  const ctx={window:{},document:{}};
  vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../public/legacy/canvas/mall/cap-packs.js'),'utf8'),ctx);
  vm.runInNewContext(source,ctx);
  const {describeHat}=ctx.window.BoxInventory,src='canvas/mall/assets/wear/custom/xigua/';
  const directions=[];
  for(let dir=0;dir<8;dir++){
    const hat=describeHat('10109',dir),old=describeHat('xigua',dir);
    assert.equal(hat.attachmentRole,'head');assert.equal(hat.id,'10109');
    assert.equal(hat.imageFrame.view,'source-direction');assert.equal(hat.seatStrategy,'hood');
    assert.deepEqual({...hat,id:'xigua'},{...old});assert.ok(hat.src.startsWith(src));
    assert.ok(fs.existsSync(path.join(__dirname,'..','public','legacy',hat.src)));directions.push(hat.src);
    assert.deepEqual(hat,describeHat('10109',dir-8));
  }
  assert.equal(new Set(directions).size,8);
  const e=setup({caps:[['10109','西瓜帽',0,'Infinity']]},{hat:'default'},true);
  vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../public/legacy/canvas/mall/cap-packs.js'),'utf8'),e.context);
  await settle();assert.ok(e.api.locateHat(['10109']));await settle();
  assert.equal(e.nodes.get('#bpList').children[0].children[0].src,src+'s.png');
  assert.equal(e.requests.length,0);
});

test('感恩盒帽 · 只按已发放的自创编号定位，在八个方向跟随帽座，不抢占历史冠军盒帽',async()=>{
  const id='thx_'+'8a'.repeat(12),src='/api/paint/hats/'+id+'.png';
  const e=setup({caps:[['10353','爱心烛焰',0,'Infinity'],[id,'心意小花帽',0,'Infinity','thanks-v1']]},{hat:'default'},true);
  await settle();assert.ok(e.api.locateHat([id]));await settle();
  const slot=e.nodes.get('#bpList').children[0];
  assert.equal(slot.children[0].src,src);assert.equal(e.requests.length,0);
  for(let d=0;d<8;d++){
    const hat=e.api.describeHat(id,d);
    assert.equal(hat.src,src);assert.equal(hat.id,id);
    assert.equal(hat.mirror,d>4);assert.equal(hat.attachmentRole,'head');
    assert.equal(hat.showFoot,true);assert.equal(hat.showBody,true);
    assert.ok(Math.abs(hat.left+hat.width/2-hat.headAnchor.target[0])<1e-6);
    assert.ok(Math.abs(hat.top+hat.height*76/96-hat.headAnchor.target[1])<1e-6);
    assert.deepEqual(hat,e.api.describeHat(id,d-8));
    assert.notEqual(e.api.describeHat('10353',d).src,src);
  }
  for(const other of ['thx_',id+'0',id.toUpperCase(),'thx_../example',id+'#view'])assert.equal(e.api.describeHat(other,0),null);
  slot.click();await settle();assert.equal(e.requests.length,1);assert.equal(e.requests[0].id,id);
  e.requests[0].resolve(true);await settle();
});
test('推推草莓帽 · 编号 10108 与既有 caomei 共用所有八向穿戴图和锚点，背包也用同款缩略图',async()=>{
  const ctx={window:{},document:{}};
  vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../public/legacy/canvas/mall/cap-packs.js'),'utf8'),ctx);
  vm.runInNewContext(source,ctx);
  const {describeHat}=ctx.window.BoxInventory,src='canvas/mall/assets/wear/custom/caomei/';
  const directions=[];
  for(let dir=0;dir<8;dir++){
    const hat=describeHat('10108',dir),old=describeHat('caomei',dir);
    assert.equal(hat.attachmentRole,'head');assert.equal(hat.id,'10108');
    assert.equal(hat.imageFrame.view,'source-direction');assert.equal(hat.seatStrategy,'hood');
    assert.deepEqual({...hat,id:'caomei'},{...old});assert.ok(hat.src.startsWith(src));
    assert.ok(fs.existsSync(path.join(__dirname,'..','public','legacy',hat.src)));directions.push(hat.src);
    assert.deepEqual(hat,describeHat('10108',dir-8));
  }
  assert.equal(new Set(directions).size,8);
  const e=setup({caps:[['10108','草莓帽',0,'Infinity']]},{hat:'default'},true);
  vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../public/legacy/canvas/mall/cap-packs.js'),'utf8'),e.context);
  await settle();assert.ok(e.api.locateHat(['10108']));await settle();
  assert.equal(e.nodes.get('#bpList').children[0].children[0].src,src+'i.png');
  assert.equal(e.requests.length,0);
});
test('推推薄荷帽 · 编号 10107 与既有 bohemao 共用所有八向穿戴图和锚点，背包也用同款缩略图',async()=>{
  const ctx={window:{},document:{}};
  vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../public/legacy/canvas/mall/cap-packs.js'),'utf8'),ctx);
  vm.runInNewContext(source,ctx);
  const {describeHat}=ctx.window.BoxInventory,src='canvas/mall/assets/wear/custom/bohemao/';
  const directions=[];
  for(let dir=0;dir<8;dir++){
    const hat=describeHat('10107',dir),old=describeHat('bohemao',dir);
    assert.equal(hat.attachmentRole,'head');assert.equal(hat.id,'10107');
    assert.equal(hat.imageFrame.view,'source-direction');assert.equal(hat.seatStrategy,'hood');
    assert.deepEqual({...hat,id:'bohemao'},{...old});assert.ok(hat.src.startsWith(src));
    assert.ok(fs.existsSync(path.join(__dirname,'..','public','legacy',hat.src)));directions.push(hat.src);
    assert.deepEqual(hat,describeHat('10107',dir-8));
  }
  assert.equal(new Set(directions).size,8);
  const e=setup({caps:[['10107','薄荷帽',0,'Infinity']]},{hat:'default'},true);
  vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../public/legacy/canvas/mall/cap-packs.js'),'utf8'),e.context);
  await settle();assert.ok(e.api.locateHat(['10107']));await settle();
  assert.equal(e.nodes.get('#bpList').children[0].children[0].src,src+'i.png');
  assert.equal(e.requests.length,0);
});
test('小作家盒帽 · 五张补绘图覆盖八向，背包与角色共用盒盖锚点',async()=>{
  const unique=new Set();
  for(const id of ['10367']){
    const e=setup({caps:[[id,'小作家',0,'Infinity']]},{hat:'default'},true);await settle();
    assert.equal(e.api.locateHat([id]),true);
    for(let d=0;d<8;d++){
      const hat=e.api.describeHat(id,d),[x,y]=e.api.describeHat('10353',d).headAnchor.target;
      assert.ok(hat.seatFit&&hat.showFoot&&hat.showBody);
      assert.ok(Math.abs(hat.left+hat.width/2-x)<.01&&Math.abs(hat.top+hat.height*76/96-y)<.01);
      assert.equal(hat.src,'canvas/paint/'+id+'-'+Math.min(d,8-d)+'.svg');assert.equal(hat.mirror,d>4);
      const svg=fs.readFileSync(path.join(__dirname,'../public/legacy',hat.src),'utf8');
      assert.match(svg,/viewBox="0 0 124 96"/);assert.doesNotMatch(svg,/script|<image|foreignObject|href/i);
      assert.match(svg,/小作家盒帽 · 本机补绘/);
      unique.add(svg.replace(/<title>.*?<\/title>/,''));
    }
  }
  assert.equal(unique.size,5);
});
test('小记者盒帽 · 五张补绘图覆盖八向，背包与角色共用盒盖锚点',async()=>{
  const unique=new Set();
  for(const id of ['10157']){
    const e=setup({caps:[[id,'小记者',0,'Infinity']]},{hat:'default'},true);await settle();
    assert.equal(e.api.locateHat([id]),true);
    for(let d=0;d<8;d++){
      const hat=e.api.describeHat(id,d),[x,y]=e.api.describeHat('10353',d).headAnchor.target;
      assert.ok(hat.seatFit&&hat.showFoot&&hat.showBody);
      assert.ok(Math.abs(hat.left+hat.width/2-x)<.01&&Math.abs(hat.top+hat.height*76/96-y)<.01);
      assert.equal(hat.src,'canvas/paint/'+id+'-'+Math.min(d,8-d)+'.svg');assert.equal(hat.mirror,d>4);
      const svg=fs.readFileSync(path.join(__dirname,'../public/legacy',hat.src),'utf8');
      assert.match(svg,/viewBox="0 0 124 96"/);assert.doesNotMatch(svg,/script|<image|foreignObject|href/i);
      assert.match(svg,/小记者盒帽 · 本机补绘/);
      unique.add(svg.replace(/<title>.*?<\/title>/,''));
    }
  }
  assert.equal(unique.size,5);
});

test('创意杯领奖 · 三件装扮五张补绘图各覆盖八向，背包与角色共用面具和盒帽锚点',async()=>{
  const unique=new Set();
  for(const [id,name,mask] of [['cupTeacher','语文老师面具',true],['10102','扎士尼',false],['10100','哈士奇',false]]){
    const e=setup({caps:[[id,name,0,'Infinity']]},{hat:'default'},true);await settle();
    assert.equal(e.api.locateHat([id]),true);
    for(let d=0;d<8;d++){
      const hat=e.api.describeHat(id,d),[x,y]=e.api.describeHat(mask?'huangzhong':'10353',d).headAnchor.target;
      assert.ok(hat.seatFit&&hat.showFoot&&hat.showBody);
      assert.equal(hat.seatStrategy,mask?'mask':'surface');
      assert.ok(Math.abs(hat.left+hat.width/2-x)<.01&&Math.abs(hat.top+hat.height*(mask?101/120:76/96)-y)<.01);
      assert.equal(hat.src,'canvas/paint/'+id+'-'+Math.min(d,8-d)+'.svg');assert.equal(hat.mirror,d>4);
      const svg=fs.readFileSync(path.join(__dirname,'../public/legacy',hat.src),'utf8');
      assert.ok(svg.includes(mask?'viewBox="0 0 120 120"':'viewBox="0 0 124 96"'));
      assert.doesNotMatch(svg,/script|<image|foreignObject|href/i);
      assert.ok(svg.includes(name+' · 本机补绘'));
      unique.add(svg.replace(/<title>.*?<\/title>/,''));
    }
  }
  assert.equal(unique.size,15);
});

test('爱牙日 · 利牙八哥在背包手动佩戴，五张补绘图按八向盒盖定位',async()=>{
  const id='10263',unique=new Set();
  const e=setup({caps:[[id,'利牙八哥',0,'Infinity']]},{hat:'default'},true);await settle();
  assert.equal(e.api.locateHat([id]),true);
  for(let d=0;d<8;d++){
    const hat=e.api.describeHat(id,d),[x,y]=e.api.describeHat('10353',d).headAnchor.target;
    assert.ok(hat.seatFit&&hat.showFoot&&hat.showBody);
    assert.ok(Math.abs(hat.left+hat.width/2-x)<.01&&Math.abs(hat.top+hat.height*76/96-y)<.01);
    assert.equal(hat.src,'canvas/island/dental/'+id+'-'+Math.min(d,8-d)+'.svg');
    assert.equal(hat.mirror,d>4);
    const svg=fs.readFileSync(path.join(__dirname,'../public/legacy',hat.src),'utf8');
    assert.match(svg,/viewBox="0 0 124 96"/);assert.match(svg,/利牙八哥 · 本机补绘/);
    assert.doesNotMatch(svg,/script|<image|foreignObject|href/i);unique.add(svg.replace(/<title>.*?<\/title>/,''));
  }
  assert.equal(unique.size,5);assert.equal(e.requests.length,0);
  e.nodes.get('#bpList').children[0].click();await settle();
  assert.equal(e.requests.length,1);assert.equal(e.requests[0].id,id);
  e.requests[0].resolve(true);await settle();
});

test('堂员头巾 · 七色复用白巾的八个方向及帽结，数值旧帽定位后只在手动点击时戴上',async()=>{
  const dyes=new Set();
  for(const [i,s] of Array.from('黄绿蓝紫橙红黑').entries()){
    const id=String(10199+i),name=s+'色头巾',caps=[[10028,'白头巾'],[i%2===0?Number(id):id,name,0,'Infinity']];
    const before=JSON.stringify(caps),e=setup({caps},{hat:'10028'},true);await settle();
    assert.equal(e.api.locateHat([id]),true);
    const slot=e.nodes.get('#bpList').children[0],dye=e.api.scarfFilter(id);
    assert.ok(dye);dyes.add(dye);
    assert.equal(slot.dataset.inventoryFound,id);
    assert.equal(slot.children[0].src,'canvas/mall/assets/wear/scarfw.png');
    assert.equal(slot.children[0].style.filter,dye);
    const sprite=e.nodes.get('#bpAvatar'),layer=e.context.document.createElement('div');
    sprite.querySelector=key=>key==='.wearBox'?layer:null;
    for(let d=0;d<8;d++){
      const white=e.api.describeHat('10028',d),hat=e.api.applyHat(sprite,id,d);
      assert.ok(white.seatFit&&white.attachmentRole==='head');
      const expected=[[255,217,36],[69,205,72],[65,142,254],[171,71,242],[255,134,31],[241,41,47],[48,48,48]];
      assert.deepEqual({...hat,scarfRGB:Array.from(hat.scarfRGB)},{...white,id,scarfDye:dye,scarfRGB:expected[i]});
      assert.ok(fs.existsSync(path.join(__dirname,'../public/legacy',hat.src)));
      assert.equal(layer.style.filter,dye);assert.equal(layer.children[0].src,white.src);
    }
    e.api.applyHat(sprite,'scarfw',0);assert.equal(layer.style.filter,'');
    assert.equal(e.requests.length,0);slot.click();await settle();
    assert.equal(e.requests.length,1);assert.equal(e.requests[0].id,id);
    e.requests[0].resolve(true);await settle();
    assert.equal(JSON.stringify(caps),before);
    for(const key of ['10028','10198','10206','10200.0','scarfw','constructor','10200 '])assert.equal(e.api.scarfFilter(key),'');
  }
  assert.equal(dyes.size,7);
});

test('攻略团帽 · 五张补绘图覆盖八向，背包与角色共用盒盖锚点',async()=>{
  const unique=new Set();
  for(const id of ['10262']){
    const e=setup({caps:[[id,'攻略团帽',0,'Infinity']]},{hat:'default'},true);await settle();
    assert.equal(e.api.locateHat([id]),true);
    for(let d=0;d<8;d++){
      const hat=e.api.describeHat(id,d),[x,y]=e.api.describeHat('10353',d).headAnchor.target;
      assert.ok(hat.seatFit&&hat.showFoot&&hat.showBody);
      assert.ok(Math.abs(hat.left+hat.width/2-x)<.01&&Math.abs(hat.top+hat.height*76/96-y)<.01);
      assert.equal(hat.src,'canvas/paint/'+id+'-'+Math.min(d,8-d)+'.svg');assert.equal(hat.mirror,d>4);
      const svg=fs.readFileSync(path.join(__dirname,'../public/legacy',hat.src),'utf8');
      assert.match(svg,/viewBox="0 0 124 96"/);assert.doesNotMatch(svg,/script|<image|foreignObject|href/i);
      assert.match(svg,/攻略团帽 · 本机补绘/);
      unique.add(svg.replace(/<title>.*?<\/title>/,''));
    }
  }
  assert.equal(unique.size,5);
});
