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

test('three blue side signs keep the two unknown businesses unavailable and do not invent target actions',async()=>{
  const e=projection(),dto=await canonical();e.api.render(e.holder,dto,null);assert.equal(e.holder.querySelectorAll('.kunta-side-sign').length,3);
  const unknown=e.holder.querySelectorAll('.kunta-side-unavailable');assert.equal(unknown.length,2);
  for(const [index,wrap]of unknown.entries()){assert.equal(wrap.title,'侧签'+(index+1)+'：暂未开放');assert.equal(wrap.tabIndex,0);assert.equal(wrap.querySelector('.kunta-side-tip').textContent,wrap.title);const button=wrap.querySelector('button');assert.equal(button.disabled,true);assert.equal(button.getAttribute('aria-label'),wrap.title);button.click();button.emit('click');}
  const pk=e.holder.querySelector('.kunta-side-pk');assert.equal(pk.disabled,true);assert.equal(pk.getAttribute('aria-label'),'PK：好友装备对战当前不可用');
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
 for(const mask of masks){
  dto.loadout.mask=clone(mask);dto.loadout.mask.artKey='unlisted';
  e.api.render(e.holder,dto,avatar,{onSlot:slot=>selected.push(slot)});
  const b=e.holder.querySelector('.kunta-main-mask'),c=e.holder.querySelector('canvas');
  assert.equal(b.getAttribute('aria-label'),'面具：'+mask.name);
  assert.equal(b.querySelector('img').src,'/legacy/canvas/yinwei/assets/kunta-equipment-v1/'+mask.artKey+'.svg');
  assert.ok(c.style.background.includes(mask.artKey+'.svg'));
  assert.equal(e.holder.querySelectorAll('.social-card-slot').length,12);
  b.click();assert.equal(selected.at(-1),'mask');
  assert.equal(e.api.paintMask(c,null),false);assert.equal(c.style.background,'');
  assert.equal(e.api.paintMask(c,{...mask,itemId:'mask:unlisted'}),false);
  assert.equal(e.api.validate({...dto,loadout:{...dto.loadout,talisman:mask}}),null);
 }
 assert.equal(e.draws.length,0);
 for(const bad of [old.loadout.weapon,{itemId:'mask:guanhai',type:'weapon',name:'错位'},{itemId:'mask:zhangfei',type:'mask',name:'张飞'}]){
  dto.loadout.mask=bad;assert.equal(e.api.validate(dto),null);
 }
 e.api.render(e.holder,old,avatar);
 assert.equal(e.holder.querySelectorAll('.kunta-main-mask').length,0);
 assert.deepEqual(e.draws[0].value,avatar);
});
