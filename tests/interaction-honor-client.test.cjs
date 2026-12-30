const test=require('node:test'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {settle,minute,play,boostPage,start}=require('./helpers/field-activity.cjs');

const sent=(p,type='honor')=>p.requests.filter(x=>x.url==='/api/station/interactions/'+type).map(r=>r.b);
const queue=(p,site='station-trash')=>p.get().station.honorPickups.find(row=>row.site===site);
const award=p=>p.store.stationInteractionAction(p.account,{action:'search',targetId:'station-trash',
  requestId:crypto.randomUUID(),version:p.get().station.rules.version});
async function click(u,label){
  const b=u.btn(label);assert.ok(b,label);assert.equal(b.disabled,false,label);b.click();await settle();
}
async function collect(u){await click(u,'捡 1 荣誉');await click(u,'确认捡荣誉');}
const xp=p=>p.citizen?.xp??0,honor=p=>p.citizen?.honor??0;
const tip=u=>u.find('.station-honor-tip').textContent;

test('1018 的物件入口只引路，翻找后两卡独立，收起、换卡、旧按钮和双击都不会顺带领',async t=>{
  const p=await play(t),u=p.page();
  await u.trash();
  assert.equal(u.find('.station-interaction-panel').dataset.honor,'true');
  assert.match(u.find('.station-honor-rule').textContent,/本机规则.*翻找垃圾箱.*双倍仍是 1 枚.*公民经验.*跨日保留/);
  assert.ok(u.btn('捡 1 荣誉').disabled);assert.deepEqual(p.posts(),[]);
  await click(u,'翻找垃圾箱');await click(u,'选择查看');await click(u,'查看');
  assert.match(u.find('.station-honor-count').textContent,/待捡 1/);assert.match(u.find('.station-honor-source').textContent,/翻找/);
  assert.match(u.find('.station-coin-count').textContent,/待捡 2/);
  await click(u,'捡 1 荣誉');const old=u.btn('确认捡荣誉');await click(u,'收起荣誉卡');old.click();
  assert.equal(u.find('.station-honor-count'),null);assert.equal(u.btn('展开荣誉卡').attributes['aria-expanded'],'false');
  assert.match(u.btn('展开荣誉卡').textContent,/待捡 1/);assert.equal(u.btn('捡 1 盒币').disabled,false);
  await click(u,'展开荣誉卡');assert.equal(u.btn('确认捡荣誉'),undefined);
  await click(u,'捡 1 荣誉');await click(u,'先不捡荣誉');await click(u,'捡 1 荣誉');
  const stale=u.btn('确认捡荣誉');await click(u,'捡 1 盒币');stale.click();await click(u,'收起盒币卡');
  assert.deepEqual(sent(p),[]);assert.deepEqual(sent(p,'coin'),[]);
  const id=queue(p).next.id,before=p.profile(),activity=p.day();
  assert.equal(id,p.get().station.pickups[0].next.id.replace('station-interaction:','station-honor:'));
  await click(u,'捡 1 荣誉');
  const button=u.btn('确认捡荣誉');button.click();button.click();await settle();button.click();
  assert.deepEqual(sent(p),[{action:'pickup',owner:p.account,scene:'1',server:1,id,confirmed:true}]);
  assert.deepEqual(sent(p,'coin'),[]);assert.equal(queue(p).count,0);
  const now=p.profile();assert.equal(honor(now),honor(before)+1);assert.equal(xp(now),xp(before)+1);
  assert.equal(u.api.getProfile().citizen.honor,honor(now));assert.equal(now.coins,before.coins);
  assert.deepEqual(now.inventory,before.inventory);assert.deepEqual(p.day(),activity);
  assert.match(tip(u),/捡到 1 荣誉.*经验 \+1/);assert.match(u.btn('展开盒币卡').textContent,/待捡 2/);
  await click(u,'展开盒币卡');await click(u,'捡 1 盒币');await click(u,'确认拾取');
  assert.equal(p.profile().coins,before.coins+1);assert.equal(honor(p.profile()),honor(now));
  await click(u,'查荣誉原单');assert.deepEqual(sent(p)[1],{action:'check',owner:p.account,id});
  assert.match(tip(u),/核对原单/);assert.equal(sent(p,'coin').length,1);assert.equal(p.profile().coins,before.coins+1);
});

test('从小狗热区挠痒痒或从材料页进物件，只有指定动作留荣誉，双倍不会再留一枚',async t=>{
  const p=await play(t);p.fill();const u=p.page();await boostPage(u);start(u);await settle();u.pro.close?.();
  const before=p.profile();await click(u,'车站小狗');
  assert.match(u.find('.station-honor-rule').textContent,/给小狗挠痒痒/);
  await click(u,'选择提问');await click(u,'提问');assert.ok(u.btn('捡 1 荣誉').disabled);
  await click(u,'选择挠痒痒');await click(u,'给小狗挠痒痒');
  assert.match(u.find('.station-interaction-notice').textContent,/幼毛虫 ×2/);
  assert.equal(queue(p,'station-dog').count,1);assert.equal(queue(p).count,5);
  assert.equal(p.profile().inventory.items.length,before.inventory.items.length+4);
  u.station.close();let returned=0;
  assert.equal(u.station.openMaterial('71000014',()=>returned++),true);await settle();
  assert.equal(u.btn('给小狗挠痒痒').disabled,true);
  await collect(u);assert.equal(queue(p,'station-dog').count,0);assert.equal(queue(p).count,5);
  await click(u,'返回打造配方');assert.equal(returned,1);assert.equal(u.station.visible,false);
  assert.equal(p.profile().coins,before.coins);assert.equal(sent(p,'coin').length,0);
});

test('最后一步动画未停不能捡。关窗、超时与换站都会取消旧确认，停步后再同步',async t=>{
  const p=await play(t);award(p);const u=p.page(),doc=u.context.document,find=doc.getElementById;
  const actor={walking:true,classList:{contains:k=>actor.walking&&k==='moving'}},checks=[];
  doc.getElementById=id=>id==='move'?actor:find(id);
  u.context.BoxOnline.flushMovement=async opt=>{checks.push([opt.wait,actor.walking]);return true;};
  await u.trash();await collect(u);await u.tick(630);u.station.close();actor.walking=false;await u.tick(70);
  assert.deepEqual(checks,[]);assert.deepEqual(sent(p),[]);
  actor.walking=true;await u.trash();await collect(u);await click(u,'收起荣誉卡');
  actor.walking=false;await u.tick(800);assert.deepEqual(sent(p),[]);assert.equal(queue(p).count,1);
  await click(u,'展开荣誉卡');actor.walking=true;await collect(u);await u.tick(2001);assert.match(tip(u),/停稳/);
  assert.deepEqual(checks,[]);assert.deepEqual(sent(p),[]);assert.equal(p.saved.size,0);
  await collect(u);u.api.adopt({...p.profile(),server:2});actor.walking=false;await u.tick(800);
  assert.equal(u.station.visible,false);assert.deepEqual(sent(p),[]);
  u.api.adopt(p.profile());actor.walking=true;await u.trash();await collect(u);await u.tick(650);
  assert.deepEqual(checks,[]);actor.walking=false;await u.tick(55);await u.tick(100);
  assert.deepEqual(checks,[[true,false]]);assert.equal(sent(p).length,1);
});

test('失联后只核本人原单，跨日换站可见当时两项到账和当前余额，不覆盖后来的回单',async t=>{
  const p=await play(t);p.fill(2);const u=p.page(),before=p.profile(),id=queue(p).next.id;
  u.transform((d,b)=>{if(b?.action==='pickup')throw Error('lost');return d;});
  await u.trash();await collect(u);assert.equal(u.btn('捡 1 荣誉'),undefined);
  await click(u,'捡 1 盒币');await click(u,'确认拾取');
  assert.equal(p.saved.size,2);assert.match(tip(u),/原单/);u.emit('pagehide');
  p.store.stationHonorAction(p.account,{action:'pickup',owner:p.account,scene:'1',server:1,
    id:queue(p).next.id,confirmed:true},p.session);
  p.shift(24*60*minute);p.move(125,400,'1',7);
  const v=p.page();let moved=0;v.context.BoxGame.moveTo=()=>moved++;
  await v.trash();await click(v,'核对上次荣誉');
  assert.deepEqual(sent(p)[1],{action:'check',owner:p.account,id});assert.equal(moved,0);
  assert.equal(p.saved.size,1);assert.ok(v.btn('核对上次拾取'));assert.equal(sent(p,'coin').length,1);
  const history=v.find('.station-honor-history').textContent,wallet=v.find('.station-honor-wallet').textContent;
  assert.match(history,/本笔 · 1 站/);
  assert.ok(history.includes('当时荣誉 '+honor(before)+' → '+(honor(before)+1)));
  assert.ok(history.includes('当时经验 '+xp(before)+' → '+(xp(before)+1)));
  assert.ok(wallet.includes('现有荣誉 '+(honor(before)+2)));assert.ok(wallet.includes('公民经验 '+(xp(before)+2)));
  assert.equal(v.api.getProfile().coins,before.coins+1);
  await click(v,'核对上次拾取');assert.equal(p.saved.size,0);assert.equal(moved,0);
  assert.equal(queue(p).count,0);assert.equal(p.day().interactionsLeft,20);assert.equal(honor(p.profile()),honor(before)+2);
});

test('未送达只查不补，换点位不混单，再次手动确认可在新站领取',async t=>{
  const p=await play(t);award(p);const u=p.page(),id=queue(p).next.id,old=p.profile();
  const request=u.api.request;
  u.api.request=(url,o)=>o?.body?.action==='pickup'?Promise.reject(Error('offline')):request(url,o);
  await u.trash();await collect(u);u.station.close();
  assert.equal(p.saved.size,1);assert.deepEqual(sent(p),[]);assert.equal(queue(p).count,1);
  assert.ok(u.station.openStation('station-dog'));await settle();
  assert.equal(u.btn('核对上次荣誉'),undefined);u.emit('pagehide');
  p.move(135,412,'1',2);const v=p.page();await v.trash();await click(v,'核对上次荣誉');
  assert.match(tip(v),/还没捡.*未自动领取/);assert.equal(p.saved.size,0);
  assert.deepEqual(sent(p),[{action:'check',owner:p.account,id}]);assert.equal(honor(p.profile()),honor(old));
  assert.equal(queue(p).count,1);await collect(v);assert.equal(queue(p).count,0);
  assert.deepEqual(sent(p)[1],{action:'pickup',owner:p.account,id,confirmed:true,server:2,scene:'1'});
});

test('满荣誉、满经验或确认后才满均保留。背包满、材料用尽不拦已有荣誉',async t=>{
  const p=await play(t);
  for(let i=0;i<20;i++){if(i)p.shift(minute);award(p);}
  const u=p.page(),old=p.profile();
  for(const key of ['honor','xp']){
    u.transform(d=>{d.profile.citizen={...d.profile.citizen,[key]:1000000000};return d;});
    await u.trash();assert.ok(u.btn('捡 1 荣誉').disabled);assert.equal(u.btn('捡 1 盒币').disabled,false);
    assert.match(tip(u),/已满/);assert.equal(queue(p).count,20);
  }
  u.transform(d=>{d.station.targets[0].unavailableReason='inventory-full';return d;});
  const request=u.api.request;
  u.api.request=(url,o)=>o?.body?.action==='pickup'?Promise.reject(Object.assign(Error('荣誉已满，奖章保留'),
    {status:409,code:'STATION_HONOR_FULL'})):request(url,o);
  await click(u,'重新读取车站物件');await collect(u);assert.match(tip(u),/已满/);
  assert.equal(queue(p).count,20);assert.equal(p.saved.size,0);assert.deepEqual(sent(p),[]);
  assert.ok(u.btn('翻找垃圾箱').disabled);assert.equal(p.day().interactionsLeft,0);
  u.api.request=request;await collect(u);
  assert.equal(queue(p).count,19);assert.equal(honor(p.profile()),honor(old)+1);
  assert.equal(p.day().interactionsLeft,0);assert.equal(p.profile().coins,old.coins);
});

test('材料结果丢失原单重查只落一枚。拾取时换人不采用迟到的进度',async t=>{
  const p=await play(t),u=p.page();let release;
  u.transform((d,b)=>{
    if(b?.targetId&&!d.replayed)throw Error('lost');
    if(b?.action==='pickup')return new Promise(resolve=>release=()=>resolve(d));
    return d;
  });
  await u.trash();await click(u,'翻找垃圾箱');await click(u,'翻找垃圾箱');
  assert.equal(p.posts()[0].b.requestId,p.posts()[1].b.requestId);assert.equal(queue(p).count,1);
  await collect(u);assert.ok(u.btn('核对上次荣誉').disabled);assert.equal(queue(p).count,0);
  u.api.adopt({...p.profile(),account:'7299911',citizen:{honor:88,xp:91}});
  release();await settle();assert.equal(u.station.visible,false);assert.equal(honor(u.api.getProfile()),88);
  assert.equal(p.saved.size,1);
  const v=p.page();await v.trash();await click(v,'核对上次荣誉');
  assert.equal(p.saved.size,0);assert.deepEqual(sent(p).map(b=>b.action),['pickup','check']);
});

test('错号、错钱包、错站、错动作、错经验或未对齐当笔回执均先核单，不顺带捡下一枚',async t=>{
  for(const damage of [d=>d.receipt.id=d.station.pickups[0].next.id,d=>d.receipt.server++,
    d=>d.receipt.owner='7299900',d=>d.receipt.site='station-dog',d=>d.receipt.targetId='station-trash-draw',
    d=>d.receipt.amount=2,d=>d.receipt.xpAfter++,d=>d.receipt.xp=0,d=>d.profile.citizen.honor++,
    d=>d.profile.citizen.xp++,d=>d.station.honorPickups[0].latest.xpBefore++,
    d=>d.station.honorPickups[0].count=0]){
    const p=await play(t);p.fill(2);const u=p.page(),before=p.profile();
    u.transform((d,b)=>{if(b?.action==='pickup')damage(d);return d;});
    await u.trash();await collect(u);
    assert.equal(honor(u.api.getProfile()),honor(before));assert.match(tip(u),/核对/);
    assert.equal(u.btn('捡 1 荣誉'),undefined);assert.equal(u.btn('捡 1 盒币').disabled,false);
    await click(u,'核对上次荣誉');assert.equal(honor(u.api.getProfile()),honor(before)+1);
    assert.equal(queue(p).count,1);assert.deepEqual(sent(p).map(r=>r.action),['pickup','check']);
  }
});

test('旧版未带荣誉或新站首次无公民字段仍可用。坏队列只关闭该卡，湿地无车站荣誉',async t=>{
  const p=await play(t);award(p);const u=p.page();
  u.transform(d=>{delete d.station.honorPickups;return d;});
  await u.trash();assert.equal(u.find('.station-honor-card'),null);
  await click(u,'捡 1 盒币');await click(u,'确认拾取');assert.equal(sent(p,'coin').length,1);
  u.transform(d=>{d.station.honorPickups[0].next.targetId='station-trash-clean';return d;});
  await click(u,'重新读取车站物件');assert.equal(u.btn('捡 1 荣誉'),undefined);assert.ok(u.btn('查这笔原单'));
  u.transform((d,b)=>{if(!b)delete d.profile.citizen;return d;});await click(u,'重新读取车站物件');
  assert.match(u.find('.station-honor-wallet').textContent,/荣誉 0.*经验 0/);await collect(u);
  assert.equal(queue(p).count,0);u.station.close();p.move(812,365,'7');
  const v=p.page();await click(v,'漂流瓶');assert.equal(v.find('.station-honor-card'),null);assert.ok(v.btn('捡 1 盒币'));
});

test('沿用车站按需加载和旧图标，双卡左右分列且触摸可收起，不占首屏清单',()=>{
  const dir=path.join(__dirname,'../public/legacy'),context={};
  const source=file=>fs.readFileSync(path.join(dir,file),'utf8');
  vm.runInNewContext(source('local-loading.js'),context);
  const css=source('local-station-interactions.css'),groups=context.BoxLoading.assetGroups;
  for(const file of ['local-station-interactions.js','local-station-interactions.css','UI/missions/honor-60002-v1.png','UI/spirit-learning/coins-v1.png']){
    assert.ok(groups.game.some(s=>s.split('?')[0]==='/legacy/'+file),file);
    assert.equal(groups.gameEntry.some(s=>s.split('?')[0]==='/legacy/'+file),false,file);
    if(file.endsWith('.png')){assert.ok(css.includes(file));assert.ok(fs.existsSync(path.join(dir,file)));}
  }
  assert.match(css,/\.station-honor-card\s*\{\s*left:auto;right:calc\(100% \+ 17px\)/);
  assert.match(css,/\.station-pickup-fold\s*\{[^}]*min-height:42px/);
  assert.match(css,/\[data-honor="true"\][^{]*\{left:273px/);
  assert.match(css,/touch-action:pan-y/);
});
