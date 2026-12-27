const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {createGarageHarness,settle}=require('./helpers/garage-client-harness.cjs');
const source=name=>fs.readFileSync(path.join(__dirname,'../public/legacy/local-'+name+'.js'),'utf8');
const loader=source('scene-loading'),friends=source('garage-friends');
const me='1000001',peer='1000002',url='/api/garage/neighbors';
const click=async(e,label)=>{
 const el=label.startsWith('.')?e.get(label):e.button(label);
 assert.ok(el,label);assert.equal(el.disabled,false);el.click();await settle();
};
const press=async(e,...labels)=>{for(const label of labels)await click(e,label);};
const near=async e=>press(e,'.garage-floor-friends','就近邻居');
const read=e=>e.get('.garage-friends-sheet')?.textContent||'';
const rows=e=>[...e.context.document.body.querySelectorAll('.garage-friends-neighbor')];
const writes=e=>e.requests.filter(r=>r.options.method).map(r=>structuredClone(r.options.body));

// The board and its per-session receipts are real. Only the two users' room,
// garage levels, roles and the existing social menu are simulated in memory.
async function fixture(t,{host=me,listed=true,peers=1}={}){
 const {createGarageNeighbors}=await import('../server/garage-neighbors.mjs');
 let time=Date.UTC(2026,5,11),block=false;
 const now=()=>time,ctx=a=>({sessionId:'local-'+a});
 const board=createGarageNeighbors({now,getLiveActor:a=>({server:1,scene:'garage',owner:a}),blocked:()=>block,
  one:(query,a)=>query.includes('friendships')?undefined:{name:a===peer?'小青':'车手'+a.slice(-1),xp:0,claims:null}});
 const snapshot=a=>board.getGarageNeighbors(a,ctx(a));
 const post=a=>board.garageNeighborAction(a,{action:'post',sign:snapshot(a).own.sign},ctx(a));
 if(listed)for(let i=0;i<peers;i++)post(String(+peer+i));
 const profile={scene:'garage',visitOwner:host,account:me,name:'本人',server:1,revision:0,coins:120};
 const f={cards:[],opens:0,loads:[],bad:[],result:x=>x,post,snapshot,block(){block=true;}};
 const e=createGarageHarness({profile,now:()=>time+3500000,advance:ms=>time+=ms,request:(u,opt)=>{
  if(u==='/api/garage'||u==='/api/garage?owner='+host){
   const readOnly=host!==me;
   return {profile,readOnly,catalog:{},garage:{owner:{account:host},readOnly,level:1,cars:[]}};
  }
  if(u!==url||opt.adoptProfile!==false||opt.method&&opt.method!=='POST'){f.bad.push(u);throw Error(u);}
  const res=opt.method?board.garageNeighborAction(me,opt.body,ctx(me)):snapshot(me);
  return f.result(res,opt.body);
 }});
 const w=e.context;
 w.BoxSocial={ownerForScene:()=>host,open:()=>f.opens++,openCard:a=>f.cards.push(a)};
 w.BoxOnline={ready:true,room:{server:1,scene:'garage',owner:host},sceneEpoch:'1:1'};
 w.BoxScenes={current:'garage'};
 w.setTimeout=()=>1;w.clearTimeout=()=>{};
 w.document.head={appendChild:script=>{
  f.loads.push(script.src);
  if(f.hold){f.script=script;return;}
  vm.runInNewContext(friends,w);script.onload();
 }};
 vm.runInNewContext(loader,w);
 t.after(()=>{e.api.close();assert.equal(e.intervals.size,0);assert.deepEqual(f.bad,[]);});
 await e.api.refresh();assert.ok(e.get('#garagePlayerLot'));e.requests.length=0;
 return Object.assign(e,{f,w});
}

test('车库好友只在自家车库显示，点开才加载，唛唛好友沿旧列表进入',async t=>{
 const guest=await fixture(t,{host:peer});
 assert.equal(guest.get('.garage-floor-friends'),null);
 const e=await fixture(t);
 assert.deepEqual(e.f.loads,[]);assert.equal(e.get('.garage-floor-friends').getAttribute('aria-label'),'好友');
 await click(e,'.garage-floor-friends');assert.equal(e.api.mode,'friends');
 assert.equal(e.f.loads.length,1);assert.match(e.f.loads[0],/^local-garage-friends\.js\?v=video-\d+$/);
 assert.match(read(e),/拜访.*参观车库.*赛车PK/);
 assert.equal(e.button('唛唛好友').getAttribute('aria-pressed'),'true');
 await click(e,'打开好友列表');
 assert.equal(e.f.opens,1);assert.equal(e.api.visible,false);
 assert.equal(e.requests.length,0);assert.equal(e.intervals.size,0);
});

test('车库好友载入失败可重试，关闭后脚本迟到不弹回，Esc 清理计时',async t=>{
 const e=await fixture(t);e.f.hold=true;await click(e,'.garage-floor-friends');
 e.f.script.onerror();await settle();await click(e,'重试');assert.equal(e.f.loads.length,2);
 await click(e,'关闭');vm.runInNewContext(friends,e.w);e.f.script.onload();await settle();
 assert.equal(e.api.visible,false);assert.equal(e.intervals.size,0);
 await near(e);assert.equal(e.intervals.size,1);
 e.get('#garageGrowthLayer').onkeydown({key:'Escape',preventDefault(){},stopPropagation(){}});
 assert.equal(e.api.visible,false);assert.equal(e.intervals.size,0);assert.equal(writes(e).length,0);
});

test('就近邻居必须亲手挂牌，六人限额，点对应木牌核准后只开原有名片',async t=>{
 const e=await fixture(t,{peers:7});await near(e);
 assert.equal(e.requests.length,1);assert.deepEqual(Object.keys(e.requests[0].options),['adoptProfile']);
 assert.match(read(e),/尚未挂牌.*公开名片.*不读取现实位置/);assert.equal(rows(e).length,0);
 const sign=e.f.snapshot(me).own.sign;
 const post=e.button('挂牌 5 分钟');post.click();post.click();await settle();
 assert.deepEqual(writes(e),[{action:'post',sign}]);assert.equal(rows(e).length,6);
 assert.match(read(e),/还剩 5 分 00 秒.*小青/);assert.doesNotMatch(read(e),/100000|[a-f0-9]{8}-/);
 const card=e.button('看名片');assert.equal(card.getAttribute('aria-label'),'看 小青 的名片');
 const other=e.f.snapshot(peer).own.sign;
 card.click();card.click();await settle();
 assert.deepEqual(writes(e),[{action:'post',sign},{action:'card',sign,peer:other}]);
 assert.deepEqual(e.f.cards,[peer]);assert.equal(e.f.opens,0);assert.equal(e.api.visible,false);
});

test('就近邻居开关面板和切栏不续期，收牌立即撤下，旧行不能再看名片',async t=>{
 const e=await fixture(t);await near(e);await click(e,'挂牌 5 分钟');
 const old=e.button('看名片'),sign=e.f.snapshot(me).own.sign;
 await press(e,'唛唛好友','就近邻居','关闭');e.advance(15000);await near(e);
 assert.match(read(e),/还剩 4 分 45 秒/);assert.equal(writes(e).length,1);
 await click(e,'收起木牌');old.click();await settle();
 assert.equal(e.f.snapshot(me).own.until,0);assert.notEqual(e.f.snapshot(me).own.sign,sign);
 assert.equal(rows(e).length,0);assert.deepEqual(e.f.cards,[]);
 assert.deepEqual(writes(e),[{action:'post',sign},{action:'remove',sign}]);
 assert.ok(e.button('挂牌 5 分钟'));
});

test('就近邻居先对方后本人过期，只清到期行，保留收牌操作，重读不自动挂牌',async t=>{
 const e=await fixture(t);e.advance(59990);await near(e);await click(e,'挂牌 5 分钟');
 const old=e.button('看名片');
 e.advance(240010);assert.equal(rows(e).length,0);assert.ok(e.button('收起木牌'));old.click();
 e.advance(59990);assert.match(read(e),/已到期/);assert.equal(e.button('收起木牌'),undefined);
 await click(e,'重新读取');assert.equal(writes(e).length,1);assert.deepEqual(e.f.cards,[]);
 assert.equal(e.f.snapshot(me).own.until,0);
});

test('就近邻居断线和迟到回单都只重读，原单不重发，屏蔽后木牌失效',async t=>{
 const e=await fixture(t);await near(e);
 e.f.result=(data,body)=>{if(body?.action==='post'||body?.action==='remove')throw Error('drop');return data;};
 await press(e,'挂牌 5 分钟','重新读取');assert.equal(rows(e).length,1);
 e.f.block();await click(e,'看名片');assert.match(read(e),/木牌有变化/);assert.deepEqual(e.f.cards,[]);
 await press(e,'重新读取','收起木牌','重新读取');
 assert.deepEqual(writes(e).map(b=>b.action),['post','card','remove']);assert.ok(e.button('挂牌 5 分钟'));
 assert.equal(e.requests.at(-1).options.method,undefined);
});

test('就近邻居核验当前角色、车库和站台，重连后先清空名单再手动读取',async t=>{
 const e=await fixture(t);e.w.BoxOnline.ready=false;await near(e);
 assert.match(read(e),/同步/);assert.equal(e.requests.length,0);
 e.w.BoxOnline.ready=true;e.w.BoxOnline.room.owner=peer;await click(e,'重新读取');
 e.w.BoxOnline.room.owner=me;e.w.BoxOnline.room.server=2;await click(e,'重新读取');
 assert.equal(e.requests.length,0);e.w.BoxOnline.room.server=1;
 await press(e,'重新读取','挂牌 5 分钟');assert.equal(rows(e).length,1);
 e.w.BoxOnline.sceneEpoch='2:3';e.advance(250);
 assert.equal(rows(e).length,0);assert.match(read(e),/同步/);assert.equal(e.requests.length,2);
 e.adopt({...e.profile,server:2});assert.equal(e.api.visible,false);
});

test('就近邻居名片迟到时，切栏、关窗、换房、换号、换站、断线或到期一律不打开',async t=>{
 for(const invalidate of [
  e=>e.button('唛唛好友').click(),e=>e.api.close(),e=>e.events['box:scenechange'](),
  e=>e.adopt({...e.profile,account:peer}),e=>e.adopt({...e.profile,server:2}),
  e=>e.w.BoxOnline.ready=false,e=>e.w.BoxOnline.sceneEpoch='2:2',e=>e.advance(300000)
 ]){
  const e=await fixture(t);e.f.post(me);await near(e);let release;
  e.f.result=data=>new Promise(resolve=>{release=()=>resolve(data);});
  await click(e,'看名片');invalidate(e);release();await settle();
  assert.deepEqual(e.f.cards,[]);assert.equal(writes(e).length,1);
 }
});

test('就近邻居拒绝异常列表、错签、私有字段和错误名片，不把用户号当木牌',async t=>{
 const e=await fixture(t);e.f.post(me);
 for(const breakRow of [
  d=>d.neighbors[0].account=peer,d=>d.neighbors[0].sign=d.own.sign,
  d=>d.neighbors.push(d.neighbors[0]),d=>d.neighbors[0].level=51,
  d=>d.neighbors[0].until=d.serverTime,d=>d.own.until=d.serverTime+300001,
  d=>d.own.until=0,d=>d.own.sign=me,d=>d.neighbors[0].name='  '
 ]){
  e.f.result=d=>{breakRow(d);return d;};await near(e);assert.ok(e.button('重新读取'));
  assert.equal(rows(e).length,0);await click(e,'关闭');
 }
 for(const breakCard of [
  d=>d.card.sign=d.own.sign,d=>d.card.account=me,d=>d.card.account='0012345',
  d=>d.card.account=+peer,d=>d.own.until--,d=>d.own.sign=d.card.sign
 ]){
  e.f.result=(d,b)=>{if(b)breakCard(d);return d;};await near(e);await click(e,'看名片');
  assert.ok(e.button('重新读取'));assert.deepEqual(e.f.cards,[]);await click(e,'关闭');
 }
});
