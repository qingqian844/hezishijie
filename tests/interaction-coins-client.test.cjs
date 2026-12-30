const test=require('node:test'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const {settle,minute,play,boostPage,start}=require('./helpers/field-activity.cjs');

const coins=p=>p.requests.filter(x=>x.url==='/api/station/interactions/coin').map(r=>r.b);
const row=(p,site='station-trash')=>p.get().station.pickups.find(r=>r.site===site);
const issue=(p,action='search',targetId='station-trash'+(action==='search'?'':'-'+action))=>
  p.store.stationInteractionAction(p.account,{requestId:crypto.randomUUID(),version:p.get().station.rules.version,action,targetId});
async function click(u,label){
  const button=u.btn(label);assert.ok(button,'有按钮 '+label);assert.equal(button.disabled,false,label);
  button.click();await settle();
}
async function lift(u){await click(u,'捡 1 盒币');await click(u,'确认拾取');}

test('本人先取两种材料，跨菜单按最早原单逐枚捡。取消、连点与再次核对不多领',async t=>{
  const p=await play(t),u=p.page(),initial=p.profile();
  await u.trash();
  assert.match(u.find('.station-coin-card').textContent,/本机规则.*双倍材料仍留 1 枚.*跨日保留/);
  assert.ok(u.btn('捡 1 盒币').disabled);
  await click(u,'翻找垃圾箱');await click(u,'选择查看');await click(u,'查看');
  assert.match(u.find('.station-coin-count').textContent,/待捡 2/);
  assert.match(u.find('.station-coin-source').textContent,/翻找/);
  const before=p.profile(),first=row(p).next.id,points=p.day();
  assert.equal(before.coins,initial.coins);assert.equal(before.inventory.items.length,initial.inventory.items.length+2);
  assert.ok(u.btn('查看').disabled,'材料仍冷却');
  await click(u,'捡 1 盒币');const cancelled=u.btn('确认拾取');
  await click(u,'先不捡');cancelled.click();
  assert.deepEqual(coins(p),[]);
  await click(u,'捡 1 盒币');const confirm=u.btn('确认拾取');confirm.click();confirm.click();
  await settle();confirm.click();
  assert.deepEqual(coins(p),[{action:'pickup',owner:p.account,scene:'1',server:1,id:first,confirmed:true}]);
  assert.match(u.find('.station-coin-tip').textContent,/捡到 1 盒币/);
  assert.match(u.find('.station-coin-source').textContent,/查看/);
  assert.equal(p.profile().coins,before.coins+1);assert.equal(u.api.getProfile().coins,p.profile().coins);
  assert.deepEqual(p.day(),points);assert.deepEqual(p.profile().inventory,before.inventory);
  assert.equal(row(p).count,1);
  await click(u,'查这笔原单');
  assert.deepEqual(coins(p)[1],{action:'check',owner:p.account,id:first});
  assert.equal(p.profile().coins,before.coins+1);
  assert.match(u.find('.station-coin-tip').textContent,/已核对原单/);
  await lift(u);assert.equal(row(p).count,0);
  assert.ok(u.btn('捡 1 盒币').disabled);assert.equal(p.profile().coins,before.coins+2);
});

test('走近后仍等真实停步确认，走动时关窗、同步失败、换场都不会代捡',async t=>{
  const p=await play(t);issue(p);const u=p.page();
  p.move(115,360);let arrived,release,cancelled=0;
  u.context.BoxGame.moveTo=(x,y,run,opts)=>{
    assert.deepEqual([x,y],[630,295]);arrived=()=>{p.move(x,y);opts.onArrival();};
    return {cancel(){cancelled++;}};
  };
  u.context.BoxOnline.flushMovement=opt=>{assert.equal(opt.wait,true);return new Promise(r=>release=r);};
  await u.trash();await lift(u);assert.equal(coins(p).length,0);
  u.station.close();arrived();await settle();
  assert.equal(cancelled,1);assert.equal(coins(p).length,0);
  await u.trash();await lift(u);arrived();await settle();
  assert.equal(coins(p).length,0);release(false);await settle();
  assert.match(u.find('.station-coin-tip').textContent,/站位没有同步/);
  await lift(u);arrived();await settle();u.context.BoxScenes.current='5';
  u.emit('box:scenechanged');release(true);await settle();
  assert.equal(coins(p).length,0);assert.equal(p.saved.size,0);assert.equal(row(p).count,1);
});

test('断开时首枚已入账，重开同一物件查原单。换站、隔天、已有更新回执和新钱包均按当前值',async t=>{
  const p=await play(t);issue(p);issue(p,'inspect');issue(p,'clean');
  const before=p.profile().coins,first=row(p).next.id,u=p.page();
  u.transform((d,b)=>{if(b?.action==='pickup')throw Error('lost');return d;});
  await u.trash();await lift(u);
  assert.equal(p.profile().coins,before+1);assert.equal(p.saved.size,1);
  assert.ok(u.btn('核对上次拾取'));assert.equal(u.btn('捡 1 盒币'),undefined);
  u.emit('pagehide');
  const second=row(p).next.id;
  p.store.stationCoinAction(p.account,{action:'pickup',owner:p.account,scene:'1',server:1,id:second,confirmed:true},p.session);
  p.shift(24*60*minute);p.move(125,425,'1',3);
  const v=p.page();let walks=0;v.context.BoxGame.moveTo=()=>walks++;
  await v.trash();await click(v,'核对上次拾取');
  assert.equal(walks,0);assert.deepEqual(coins(p)[1],{action:'check',owner:p.account,id:first});
  assert.equal(p.saved.size,0);assert.equal(v.api.getProfile().coins,before+2);
  assert.match(v.find('.station-coin-history').textContent,/1 站捡到 1 枚/);
  assert.ok(v.find('.station-coin-history').textContent.includes(String(before)+' → '+(before+1)));
  assert.ok(v.find('.station-coin-wallet').textContent.includes(String(before+2)));
  assert.equal(row(p).count,1);assert.equal(p.day().interactionsLeft,20);
  const w=p.page();await w.trash();await lift(w);
  assert.equal(coins(p)[2].server,3);assert.equal(row(p).count,0);
  assert.equal(p.profile().coins,before+3);assert.equal(p.day().interactionsLeft,20);
});

test('没有到达服务端的原单只查不领，待捡后另行确认。账号或场景不同不展示待核对号',async t=>{
  const p=await play(t);issue(p);const u=p.page(),before=p.profile().coins;
  const req=u.api.request;
  u.api.request=(url,opts)=>opts?.body?.action==='pickup'?Promise.reject(Error('offline')):req(url,opts);
  await u.trash();await lift(u);assert.equal(row(p).count,1);
  assert.equal(p.saved.size,1);assert.equal(p.profile().coins,before);
  u.station.close();u.api.request=req;
  assert.equal(u.station.openStation('station-dog'),true);await settle();
  assert.equal(u.btn('核对上次拾取'),undefined);assert.ok(u.btn('捡 1 盒币').disabled);
  await u.trash();await click(u,'核对上次拾取');
  assert.match(u.find('.station-coin-tip').textContent,/没有|还没捡/);assert.equal(p.saved.size,0);
  assert.equal(p.profile().coins,before);assert.deepEqual(coins(p).map(r=>r.action),['check']);
  await lift(u);assert.equal(p.profile().coins,before+1);
  u.api.adopt({...p.profile(),account:'7234488'});assert.equal(u.find('.station-coin-card'),null);
});

test('双倍仍只掉一枚。湿地四动作共一瓶，魔法树屋另计，菜单切换时旧确认不能成交',async t=>{
  const p=await play(t);p.fill();const u=p.page();await boostPage(u);start(u);await settle();
  const before=p.profile();p.move(812,365,'7');
  const v=p.page();await click(v,'漂流瓶');
  await click(v,'祈祷');await click(v,'选择提问');await click(v,'提问');
  assert.equal(row(p,'wetland-bottle').count,2);
  assert.equal(p.profile().inventory.items.length,before.inventory.items.length+4);
  await click(v,'捡 1 盒币');const old=v.btn('确认拾取');await click(v,'选择祝福');
  old.click();await settle();assert.equal(coins(p).length,0);
  await lift(v);
  assert.equal(row(p,'wetland-bottle').count,1);assert.equal(p.profile().coins,before.coins+1);
  assert.equal(row(p,'wetland-bottle').latest.targetId,'wetland-pray');
  v.station.close();assert.equal(v.station.openMaterial('71000011',null,'魔法树屋'),true);await settle();
  assert.ok(v.btn('捡 1 盒币').disabled);await click(v,'修剪');
  assert.equal(row(p,'wetland-canopy').count,1);
  assert.match(v.find('.station-interaction-notice').textContent,/三叶草 ×2/);
  await lift(v);assert.equal(p.profile().coins,before.coins+2);assert.equal(p.day().interactionsLeft,2);
  assert.equal(row(p,'wetland-bottle').count,1);
});

test('钱包满额会保留下一枚，背包已满、动作冷却和材料配额已尽都不妨碍捡币',async t=>{
  const p=await play(t);
  for(let i=0;i<20;i++){issue(p);if(i!==19)p.shift(minute);}
  const u=p.page(),before=p.profile().coins;
  u.transform(d=>{d.profile.coins=1000000000;return d;});
  await u.trash();
  assert.ok(u.btn('翻找垃圾箱').disabled);assert.ok(u.btn('捡 1 盒币').disabled);
  assert.equal(row(p).count,20);assert.match(u.find('.station-coin-tip').textContent,/已满/);
  u.transform(d=>{d.station.targets[0].unavailableReason='inventory-full';return d;});
  await click(u,'重新读取车站物件');
  assert.ok(u.btn('翻找垃圾箱').disabled);await lift(u);
  assert.equal(p.profile().coins,before+1);assert.equal(row(p).count,19);
  assert.equal(p.day().interactionsLeft,0);
});

test('确认时钱包已满只读最新状态，不自动补捡。未更新的服务器仍可独立取材',async t=>{
  const p=await play(t);issue(p);
  const u=p.page(),req=u.api.request;
  let sent=0;
  u.api.request=(url,opts)=>{if(opts?.body?.action==='pickup'){
    sent++;return Promise.reject(Object.assign(Error('随身盒币已满，留在原处。'),{status:409,code:'STATION_COIN_FULL'}));
  }return req(url,opts);};
  await u.trash();await lift(u);
  assert.equal(sent,1);assert.equal(p.saved.size,0);assert.equal(row(p).count,1);
  assert.match(u.find('.station-coin-tip').textContent,/已满/);
  assert.equal(p.requests.at(-1).b,null);
  const v=p.page();
  v.transform(d=>{delete d.station.pickups;return d;});
  await v.trash();assert.equal(v.find('.station-coin-card'),null);
  await click(v,'选择查看');await click(v,'查看');
  assert.match(v.find('.station-interaction-notice').textContent,/×1/);
  assert.equal(coins(p).length,0);
});

test('错人、错站、错物件、错币或错钱包回执不采用，原单核对前不动下一枚',async t=>{
  for(const change of [d=>d.receipt.owner='7244488',d=>d.receipt.server++,d=>d.receipt.targetId='station-dog',
    d=>d.receipt.id='station-interaction:'+crypto.randomUUID(),d=>d.receipt.amount=2,d=>d.profile.coins++,
    d=>d.station.pickups[0].latest.after++,d=>d.station.pickups[0].count=0]){
    const p=await play(t);issue(p);issue(p,'inspect');
    const u=p.page(),old=p.profile();
    u.transform((d,b)=>{if(b?.action==='pickup')change(d);return d;});
    await u.trash();await lift(u);
    assert.equal(u.api.getProfile().coins,old.coins);
    assert.match(u.find('.station-coin-tip').textContent,/核对/);
    assert.equal(u.btn('捡 1 盒币'),undefined);
    await click(u,'核对上次拾取');
    assert.equal(u.api.getProfile().coins,old.coins+1);assert.equal(row(p).count,1);
    assert.deepEqual(coins(p).map(b=>b.action),['pickup','check']);
  }
});

test('取材丢失回执后重放不多出一枚，拾取中换人阻止迟到回执覆盖下一位',async t=>{
  const p=await play(t),u=p.page(),before=p.profile().coins;
  let deliver;
  u.transform((d,b)=>{
    if(b?.targetId&&!d.replayed)throw Error('lost');
    if(b?.action==='pickup')return new Promise(resolve=>deliver=()=>resolve(d));
    return d;
  });
  await u.trash();await click(u,'翻找垃圾箱');assert.equal(row(p).count,1);
  assert.match(u.find('.station-interaction-action').textContent,/重试/);
  await click(u,'翻找垃圾箱');
  assert.equal(row(p).count,1);assert.equal(p.posts()[0].b.requestId,p.posts()[1].b.requestId);
  await lift(u);assert.equal(row(p).count,0);assert.equal(p.profile().coins,before+1);
  u.api.adopt({...p.profile(),account:'7239922',coins:200});
  deliver();await settle();assert.equal(u.api.getProfile().coins,200);assert.equal(u.station.visible,false);
  const v=p.page();await v.trash();await click(v,'核对上次拾取');
  assert.equal(v.api.getProfile().coins,before+1);assert.equal(row(p).count,0);
});

function spring(u){
  const doc=u.context.document,find=doc.getElementById,checks=[];
  const actor={classList:{contains:k=>k==='moving'&&actor.walking},walking:true};
  doc.getElementById=id=>id==='move'?actor:find(id);
  u.context.BoxOnline.flushMovement=async()=>{checks.push(actor.walking);return true;};
  return {checks,actor};
}

test('拾币 · 到位还在播走路末帧，等到停稳再同步一次和领一枚',async t=>{
  const p=await play(t);issue(p);const u=p.page(),{checks,actor}=spring(u);
  await u.trash();await lift(u);await u.tick(620);
  assert.deepEqual(checks,[]);assert.deepEqual(coins(p),[]);
  actor.walking=false;await u.tick(68);
  assert.deepEqual(checks,[false]);assert.equal(coins(p).length,1);
  await u.tick(3000);assert.deepEqual(checks,[false]);assert.equal(row(p).count,0);
});

test('拾币 · 未停步就关窗或持续行走超时不会自动捡，手动重试保留原币',async t=>{
  const p=await play(t);issue(p);const u=p.page(),{checks,actor}=spring(u);
  await u.trash();await lift(u);u.station.close();
  actor.walking=false;await u.tick(800);assert.deepEqual(checks,[]);
  actor.walking=true;await u.trash();await lift(u);await u.tick(2001);
  assert.match(u.find('.station-coin-tip').textContent,/停稳/);
  actor.walking=false;await u.tick(800);
  assert.deepEqual(checks,[]);assert.deepEqual(coins(p),[]);assert.equal(row(p).count,1);
  await lift(u);assert.deepEqual(checks,[false]);assert.equal(row(p).count,0);
});
