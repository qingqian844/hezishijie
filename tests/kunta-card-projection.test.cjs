const test=require('node:test'),assert=require('node:assert/strict');
const {clone,avatar,canonical,projection}=require('./helpers/auth-kunta-fixture.cjs');

test('canonical server projection draws twelve auxiliary slots, two main slots and independent base plus bonus statistics',async()=>{
  const e=projection(),dto=await canonical({totalXp:125,loadout:{weapon:'owned-instance-5',talisman:'owned-instance-2',auxiliary:['owned-instance-3',null,...Array(10).fill(null)]}});
  const before=clone(dto),result=e.api.render(e.holder,dto,avatar);
  assert.ok(result);assert.deepEqual(clone(dto),before);assert.equal(e.holder.querySelectorAll('.social-card-slot').length,12);assert.equal(e.holder.querySelectorAll('.kunta-main-slot').length,2);
  assert.equal(e.holder.querySelectorAll('.social-card-lock').length,10);assert.equal(e.holder.querySelectorAll('.unlocked').length,2);assert.equal(e.holder.querySelector('.kunta-main-weapon').getAttribute('aria-label'),'主武器：修炼竹剑');assert.equal(e.holder.querySelector('.kunta-main-talisman').getAttribute('aria-label'),'主法宝：修炼符');
  assert.match(e.holder.querySelector('.social-card-combat').textContent,/昆塔 Lv2/);assert.deepEqual(e.holder.querySelectorAll('.kunta-stat').map(row=>row.textContent),['体力：60 +6','力量：6 +2','敏捷：10']);assert.equal(e.holder.querySelector('.kunta-xp').children[0].style.width,'20%');assert.equal(e.draws.length,1);assert.deepEqual(e.draws[0].value,avatar);
  assert.ok(e.holder.querySelectorAll('img').every(img=>/^\/legacy\/canvas\/yinwei\/assets\/kunta-equipment-v1\/(wood|bamboo|training-seal|stamina-charm|agility-charm)\.svg$/.test(img.src)));
});

test('Lv31 accepts the canonical null XP threshold and fully open twelve auxiliary positions',async()=>{
  const e=projection(),dto=await canonical({totalXp:100000});assert.equal(dto.level,31);assert.equal(dto.nextLevelXp,null);
  assert.ok(e.api.render(e.holder,dto,null));assert.equal(e.holder.querySelectorAll('.social-card-lock').length,0);assert.equal(e.holder.querySelectorAll('.unlocked').length,12);assert.match(e.holder.querySelector('.kunta-xp').textContent,/已达最高等级/);assert.equal(e.holder.querySelector('.kunta-xp').children[0].style.width,'100%');
});

test('unknown projection preserves unknown numbers and all fourteen slots without borrowing local saves',()=>{
  const e=projection();assert.equal(e.api.render(e.holder,null,null),null);assert.equal(e.holder.querySelectorAll('.social-card-slot').length,12);assert.equal(e.holder.querySelectorAll('.kunta-main-slot').length,2);assert.equal(e.holder.querySelectorAll('.social-card-lock').length,12);
  assert.ok(e.holder.querySelectorAll('.social-card-slot').every(slot=>slot.getAttribute('aria-label')==='装备资料未公开'));assert.equal(e.holder.querySelector('.kunta-main-weapon').getAttribute('aria-label'),'主武器：未公开');assert.match(e.holder.querySelector('.social-card-combat').textContent,/昆塔 Lv—/);assert.match(e.holder.querySelector('.social-card-combat').textContent,/体力：—力量：—敏捷：—属性：未知/);assert.equal(e.draws.length,0);assert.equal(e.holder.querySelectorAll('img').length,0);
});

test('malformed public projections never reveal claimed statistics or external image URLs',async()=>{
  const canonicalDto=await canonical(),invalid=[{rulesVersion:2},{account:'recorded-actor'},{level:0},{level:32},{xp:-1},{xpPercent:101},{slots:canonicalDto.slots.slice(1)},{stats:{...canonicalDto.stats,total:{stamina:Infinity,strength:6,agility:10}}},{loadout:{...canonicalDto.loadout,weapon:{itemId:'https://evil.invalid/weapon.svg',name:'external'}}}];
  for(const patch of invalid){const e=projection(),dto={...clone(canonicalDto),...patch};assert.equal(e.api.render(e.holder,dto,null),null,JSON.stringify(patch));assert.match(e.holder.querySelector('.social-card-combat').textContent,/力量：—/);assert.equal(e.holder.querySelectorAll('img').length,0);assert.equal(e.draws.length,0);}
  const e=projection(),icon=e.api.icon({...canonicalDto.loadout.weapon,artKey:'https://evil.invalid/counterfeit.svg',url:'javascript:alert(1)',image:'https://evil.invalid/photo'});assert.equal(icon.querySelector('img').src,'/legacy/canvas/yinwei/assets/kunta-equipment-v1/wood.svg');assert.equal(e.api.icon({itemId:'unknown',name:'伪造'}).children.length,0);
});

test('projection exposes exact slot identities and respects disabled controls without submitting any action',async()=>{
  const e=projection(),dto=await canonical(),clicked=[];e.api.render(e.holder,dto,null,{onSlot:slot=>clicked.push(slot)});const slots=e.holder.querySelectorAll('.social-card-slot, .kunta-main-slot');assert.equal(slots.length,14);slots.forEach(slot=>slot.click());assert.deepEqual(clicked,[0,1,2,3,4,5,6,7,8,9,10,11,'weapon','talisman']);
  e.api.render(e.holder,dto,null,{disabled:true,onSlot:slot=>clicked.push(slot)});e.holder.querySelectorAll('button').forEach(slot=>slot.click());assert.equal(clicked.length,14);assert.ok(e.holder.querySelectorAll('button').every(slot=>slot.disabled));
});

test('flame count uses only validated public completedLessons without importing rewards, practice totals or local saves',async()=>{
  const e=projection(),dto=await canonical();dto.completedLessons=2;dto.chapterCount=99;dto.practiceProgress.qualifiedWins=777;dto.reward={coins:9000,xp:9000,completedLessons:400};dto.profile={kunta:{completedLessons:9999}};
  e.context.BoxAPI=new Proxy({},{get(){throw Error('Shared public card must not access account APIs');}});
  e.context.localStorage=new Proxy({},{get(){throw Error('Local storage is not a public lesson count');}});
  const before=clone(dto);assert.ok(e.api.render(e.holder,dto,avatar));assert.equal(e.holder.querySelector('.kunta-lesson-count').textContent,'2');assert.equal(e.holder.querySelector('.kunta-lesson-counter').title,'已完成使命节数');assert.equal(e.holder.querySelector('.kunta-lesson-counter').getAttribute('aria-label'),'已完成使命节数：2');assert.equal(e.holder.querySelector('.kunta-flame').getAttribute('aria-hidden'),'true');assert.deepEqual(clone(dto),before);assert.doesNotMatch(e.holder.textContent,/9000|9999|777/);
  dto.completedLessons=0;e.api.render(e.holder,dto,null);assert.equal(e.holder.querySelector('.kunta-lesson-count').textContent,'0');
});

test('missing lesson counts remain unknown and invalid claimed public counts cannot enter the card',async()=>{
  const dto=await canonical();dto.chapterCount=2;
  for(const count of [undefined,null]){const e=projection(),copy=clone(dto);if(count!==undefined)copy.completedLessons=count;assert.ok(e.api.render(e.holder,copy,null));assert.equal(e.holder.querySelector('.kunta-lesson-count').textContent,'—');}
  for(const count of [-1,1.5,'2',Infinity,Number.MAX_SAFE_INTEGER+1,{},[]]){const e=projection(),copy={...clone(dto),completedLessons:count};assert.equal(e.api.validate(copy),null,String(count));assert.equal(e.api.render(e.holder,copy,null),null);assert.equal(e.holder.querySelector('.kunta-lesson-count').textContent,'—');assert.match(e.holder.querySelector('.social-card-combat').textContent,/昆塔 Lv—/);}
  const e=projection();e.api.render(e.holder,null,null);assert.equal(e.holder.querySelector('.kunta-lesson-count').textContent,'—');
});

test('两枚蓝侧签从当前名片翻到装备和修炼页，公开资料不借用私有行囊',async()=>{
  const e=projection(),dto=await canonical({totalXp:125}),view=s=>e.holder.querySelector(s);
  dto.completedLessons=2;dto.bag[4].name='不应出现的行囊装备';
  e.context.BoxAPI=new Proxy({},{get(){throw Error('只读翻页不请求资料');}});
  const before=clone(dto);e.api.render(e.holder,dto,null);
  assert.equal(e.holder.querySelectorAll('.kunta-side-sign').length,3);
  const gear=view('.kunta-read-case'),shield=view('.kunta-read-shield');
  assert.equal(gear.getAttribute('aria-label'),'装备一览');
  assert.equal(shield.getAttribute('aria-label'),'修炼详情');
  assert.equal(view('.kunta-side-pk').disabled,true);
  gear.click();assert.ok(view('.social-card-equipment').hidden);assert.equal(gear.getAttribute('aria-pressed'),'true');
  assert.match(view('.kunta-leaf').textContent,/主武器修炼木剑无额外加成主法宝修炼符体力 \+4/);
  assert.doesNotMatch(view('.kunta-leaf').textContent,/不应出现|owned-instance|密令|背包|胜利/);
  assert.equal(view('.kunta-leaf-row').tagName,'DIV');
  assert.ok(e.holder.querySelectorAll('.kunta-leaf-row').every(b=>b.tagName==='DIV'));
  const old=e.holder.querySelectorAll('.kunta-page')[1];old.click();
  assert.match(view('.kunta-leaf').textContent,/辅助 3锁还未解锁昆塔 Lv8 开放/);
  shield.click();old.emit('click');
  assert.deepEqual(view('.kunta-matrix').children.map(x=>x.textContent),[
    '属性','基础','装备','合计','体力','60','+4','64','力量','6','+0','6','敏捷','10','+0','10']);
  assert.match(view('.kunta-readout').textContent,/本级经验 25 \/ 125已完成使命 2 节辅助位已开 2 \/ 12Lv8 可用辅助位 3/);
  assert.equal(view('.kunta-leaf').emit('keydown',{key:'Escape'}).defaultPrevented,true);
  assert.equal(view('.kunta-leaf'),null);assert.equal(view('.social-card-combat').hidden,false);
  assert.equal(shield.getAttribute('aria-pressed'),'false');
  gear.click();gear.click();assert.equal(view('.kunta-leaf'),null);
  assert.deepEqual(clone(dto),before);
});

test('公开位点开相应页，面具和最末辅助位都可识别；旧控件、空资料和禁用态不能打开',async()=>{
  const e=projection(),dto=await canonical({totalXp:100000}),view=s=>e.holder.querySelector(s);
  const {masks}=await import('../server/kunta-masks.mjs');
  dto.loadout.mask=masks[0];dto.completedLessons=0;
  e.api.render(e.holder,dto,avatar);
  view('.kunta-main-mask').click();assert.ok(view('.selected').textContent.includes(masks[0].name));
  view('.kunta-leaf-back').click();
  e.holder.querySelectorAll('.social-card-slot')[11].click();
  assert.equal(view('.selected').textContent,'辅助 12—空位未穿戴');
  assert.equal(e.holder.querySelectorAll('.kunta-page')[2].getAttribute('aria-pressed'),'true');
  const stale=view('.kunta-read-shield');stale.click();
  assert.match(view('.kunta-readout').textContent,/已达最高等级已完成使命 0 节辅助位已开 12 \/ 12十二个辅助位已全部开放/);
  e.api.render(e.holder,dto,null,{disabled:true});stale.emit('click');view('.kunta-read-case').emit('click');
  assert.equal(view('.kunta-leaf'),null);assert.ok(view('.kunta-read-case').disabled);
  e.api.render(e.holder,null,null);assert.equal(e.holder.querySelectorAll('.kunta-side-unavailable').length,2);
  for(const wrap of e.holder.querySelectorAll('.kunta-side-unavailable')){
    const b=wrap.querySelector('button');assert.equal(b.disabled,true);assert.equal(wrap.tabIndex,0);
    assert.match(b.title,/没有公开/);b.emit('click');assert.equal(view('.kunta-leaf'),null);
  }
  e.api.render(e.holder,dto,null);e.holder.remove();view('.kunta-read-case').emit('click');
  assert.equal(view('.kunta-leaf'),null);
});

test('PK delegates once to the host callback and guards unavailable, disabled and dynamically disabled controls',async()=>{
  const e=projection(),dto=await canonical(),calls=[];e.context.BoxAPI=new Proxy({},{get(){throw Error('Shared PK sign must only delegate to the host');}});
  const options={onDuel:(...args)=>calls.push(args)};e.api.render(e.holder,dto,null,options);const pk=e.holder.querySelector('.kunta-side-pk');assert.equal(pk.disabled,false);assert.equal(pk.getAttribute('aria-label'),'PK：使用当前昆塔装备挑战好友');pk.click();assert.deepEqual(calls,[[]]);options.disabled=true;pk.emit('click');assert.equal(calls.length,1);
  e.api.render(e.holder,dto,null,{disabled:true,onDuel:()=>calls.push(['disabled'])});e.holder.querySelector('.kunta-side-pk').emit('click');assert.equal(calls.length,1);
  e.api.render(e.holder,null,null,{onDuel:()=>calls.push(['unknown'])});const unknown=e.holder.querySelector('.kunta-side-pk');assert.equal(unknown.disabled,true);unknown.emit('click');assert.equal(calls.length,1);
  e.api.render(e.holder,dto,null,{onDuel:true});assert.equal(e.holder.querySelector('.kunta-side-pk').disabled,true);
});

test('replaced or detached card controls cannot reopen a duel or invoke stale slot handlers',async()=>{
  const e=projection(),dto=await canonical(),calls=[];e.api.render(e.holder,dto,null,{onDuel:()=>calls.push('old duel'),onSlot:()=>calls.push('old slot')});const oldPk=e.holder.querySelector('.kunta-side-pk'),oldSlot=e.holder.querySelector('.social-card-slot');
  e.api.render(e.holder,dto,null,{onDuel:()=>calls.push('current duel'),onSlot:()=>calls.push('current slot')});oldPk.emit('click');oldSlot.emit('click');assert.deepEqual(calls,[]);const currentPk=e.holder.querySelector('.kunta-side-pk'),currentSlot=e.holder.querySelector('.social-card-slot');currentPk.click();currentSlot.click();assert.deepEqual(calls,['current duel','current slot']);
  e.holder.remove();currentPk.emit('click');currentSlot.emit('click');assert.deepEqual(calls,['current duel','current slot']);
});

test('lesson items stay visible on player cards and only use local reward images',async()=>{
 const e=projection(),dto=await canonical();
 for(const [slot,itemId,name,art] of [['weapon','local:witch-broom','女巫扫把','wood'],[0,'local:base-badge','密道徽章','badge']]){
  const item={itemId,name,artKey:'https://example.invalid/wrong.png'};
  if(slot===0)dto.slots[0].item=dto.loadout.auxiliary[0]=item;else dto.loadout.weapon=item;
  assert.equal(e.api.icon(item).querySelector('img').src,'/legacy/canvas/yinwei/assets/reward-'+art+'-preview-v2.png');
  assert.ok(e.api.render(e.holder,dto,null));
 }
});

test('武将面具只占自己的装备位，保留旧角色并清除复用画布上的旧面具',async()=>{
 const e=projection(),dto=await canonical(),old=clone(dto),selected=[];
 const {masks}=await import('../server/kunta-masks.mjs');
 delete old.loadout.mask;
 assert.ok(e.api.validate(old));
 const {towerMasks}=await import('../server/tower-gear.mjs');
 for(const mask of [...masks,...towerMasks]){
  dto.loadout.mask=clone(mask);dto.loadout.mask.artKey='unlisted';
  e.api.render(e.holder,dto,avatar,{onSlot:slot=>selected.push(slot)});
  const b=e.holder.querySelector('.kunta-main-mask'),c=e.holder.querySelector('canvas');
  assert.equal(b.getAttribute('aria-label'),'面具：'+mask.name);
  const src=mask.itemId==='mask:zhangfei'?'/legacy/canvas/mall/assets/wear/custom/zhangfeii/s.png':
    '/legacy/canvas/yinwei/assets/kunta-equipment-v1/'+mask.artKey+'.svg';
  assert.equal(b.querySelector('img').src,src);
  assert.ok(c.style.background.includes(src));
  assert.equal(e.holder.querySelectorAll('.social-card-slot').length,12);
  b.click();assert.equal(selected.at(-1),'mask');
  assert.equal(e.api.paintMask(c,null),false);assert.equal(c.style.background,'');
  assert.equal(e.api.paintMask(c,{...mask,itemId:'mask:unlisted'}),false);
  assert.equal(e.api.validate({...dto,loadout:{...dto.loadout,talisman:mask}}),null);
 }
 assert.equal(e.draws.length,0);
 for(const bad of [old.loadout.weapon,{itemId:'mask:guanhai',type:'weapon',name:'错位'},{itemId:'mask:zhangfeii',type:'mask',name:'张飞'}]){
  dto.loadout.mask=bad;assert.equal(e.api.validate(dto),null);
 }
 e.api.render(e.holder,old,avatar);
 assert.equal(e.holder.querySelectorAll('.kunta-main-mask').length,0);
 assert.deepEqual(e.draws[0].value,avatar);
});

test('84 款首领面具均可投影，使用本地受限编号，不按存档声明的路径拼接',async()=>{
 const {bossMasks}=await import('../server/expedition-catalog.mjs'),e=projection();
 const dto=await canonical();
 for(const mask of bossMasks){
  const item={...mask,artKey:'ignored'};
  dto.loadout.mask=item;
  assert.equal(e.api.validate(dto),dto);assert.equal(e.api.icon(item).querySelector('img').src,
    '/legacy/canvas/yinwei/assets/kunta-equipment-v1/'+mask.artKey+'.svg');
 }
 for(const id of ['1-7','0-6','1-0','15-1','1-6/other']){
  dto.loadout.mask={...bossMasks[0],itemId:'mask:boss-'+id};
  assert.equal(e.api.validate(dto),null);
 }
});

test('九件守层珍藏在战斗和名片使用同一套本地图标，路径不取自装备文本',async()=>{
 const {towerWeapons}=await import('../server/tower-gear.mjs');
 const e=projection(),dto=await canonical();
 for(const item of towerWeapons){
  const weapon={...item,artKey:'wrong-local-file'};
  dto.loadout.weapon=weapon;
  assert.ok(e.api.validate(dto));
  const image=e.api.icon(weapon).querySelector('img');
  assert.equal(image.alt,item.name);assert.equal(image.src,'/legacy/canvas/yinwei/assets/kunta-equipment-v1/'+item.artKey+'.svg');
 }
});

test('三国面具跟随穿戴显示，卸下会清空复用画布，不生成装备格',async()=>{
 const e=projection(),dto=await canonical();
 const {masks}=await import('../server/kunta-masks.mjs');
 const gear=masks[0];
 const {hatMasks,generals,mayGenerals}=await import('../server/three-masks.mjs');
 for(const {name:capMask,id} of [...hatMasks,...generals,...mayGenerals]){
  const decorated={...dto,capMask};
  assert.ok(e.api.render(e.holder,decorated,avatar));
  const c=e.holder.querySelector('canvas');
  const src=mayGenerals.some(g=>g.id===id)?'/legacy/canvas/island/generals/'+id+'-0.svg':
    '/legacy/canvas/mall/assets/wear/custom/'+id+'/s.png';
  assert.ok(c.style.background.includes(src));
  assert.equal(c.getAttribute('aria-label'),capMask);
  assert.equal(e.holder.querySelectorAll('.kunta-main-mask').length,0);
  assert.equal(e.holder.querySelectorAll('.social-card-slot').length,12);
  e.holder.querySelector('.kunta-read-case').click();
  const summary=e.holder.querySelector('.kunta-leaf').textContent;
  assert.ok(summary.includes(capMask)&&summary.includes('背包穿戴'));
  assert.equal(e.api.validate({...decorated,loadout:{...dto.loadout,mask:gear}}),null);
  assert.ok(e.api.paintMask(c,gear,capMask));assert.ok(c.style.background.includes(gear.artKey+'.svg'));
  assert.ok(e.api.paintMask(c,null,capMask));assert.ok(c.style.background.includes(src));
  assert.equal(e.api.paintMask(c,null),false);assert.equal(c.style.background,'');
  for(const bad of ['diaochan','../s.png','未知面具','constructor',{},false,null]){
   assert.equal(e.api.validate({...decorated,capMask:bad}),null);
   assert.equal(e.api.paintMask(c,null,bad),false);assert.equal(c.style.background,'');
  }
 }
 assert.equal(e.draws.length,0);
 e.api.render(e.holder,dto,avatar);
 assert.deepEqual(e.draws[0].value,avatar);
});
