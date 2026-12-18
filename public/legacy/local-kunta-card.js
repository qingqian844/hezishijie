/* Public Kunta projection and artwork. No save, inventory mutation or combat rules. */
(function(root){
  'use strict';
  const keys=['stamina','strength','agility'];
  const renderings=new WeakMap();
  const masks=Object.freeze({'mask:guanhai':'mask-guanhai','mask:chengzhiyuan':'mask-chengzhiyuan','mask:zhangyan':'mask-zhangyan',
    'mask:zhangxiu':'mask-zhangxiu','mask:xushu':'mask-xushu'});
  const art=Object.freeze({...masks,'local:wood':'wood','local:bamboo':'bamboo','local:training-seal':'training-seal','local:stamina-charm':'stamina-charm','local:agility-charm':'agility-charm','local:witch-broom':'reward-wood-preview','local:base-badge':'reward-badge-preview'});
  const relics=new Set(['relic:61020000','relic:61020001','relic:61020002','relic:61020003','relic:61020004','relic:61020007','relic:61020008','relic:61020009','relic:61020011','relic:61020012','relic:61020013','relic:61020016','relic:61020017','relic:61020019','relic:61020020','relic:61020021','relic:61020022','relic:61020023','relic:61020025','relic:61020026','relic:61020029','relic:61020030','relic:61020031','relic:61020032','relic:61020033','relic:61020035','relic:61020036','relic:61020037','relic:61020038','relic:61020041','relic:61020042','relic:61020043','relic:61020044','relic:61020047','relic:61020048','relic:61020058','relic:61020059','relic:61020060','relic:61020061','relic:61020062','relic:61020069','relic:61020070','relic:61020071','relic:61020072','relic:61020073']);
  const known=item=>item&&(Object.hasOwn(art,item.itemId)||relics.has(item.itemId));
  const node=(tag,cls,text)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(text!==undefined)e.textContent=String(text);return e;};
  const number=v=>Number.isSafeInteger(v)&&v>=0;
  function validate(v){
    if(!v||!/^\d{1,9}$/.test(String(v.account))||v.rulesVersion!==1||!number(v.level)||v.level<1||v.level>31||!number(v.revision))return null;
    if(!v.stats||!['base','bonus','total'].every(group=>keys.every(key=>number(v.stats[group]?.[key])&&v.stats[group][key]<=100000)))return null;
    if(!number(v.xp)||!(v.level===31?v.nextLevelXp===null:number(v.nextLevelXp))||!Number.isFinite(v.xpPercent)||v.xpPercent<0||v.xpPercent>100)return null;
    if(Object.hasOwn(v,'completedLessons')&&v.completedLessons!==null&&!number(v.completedLessons))return null;
    if(!Array.isArray(v.slots)||v.slots.length!==12||!v.loadout||!Array.isArray(v.loadout.auxiliary)||v.loadout.auxiliary.length!==12)return null;
    const valid=i=>known(i)&&typeof i.name==='string'&&i.name.length<=50;
    const item=i=>i===null||!!(valid(i)&&i.type!=='mask'&&!Object.hasOwn(masks,i.itemId));
    if(v.loadout.mask!=null&&!(valid(v.loadout.mask)&&isMask(v.loadout.mask)))return null;
    if(!item(v.loadout.weapon)||!item(v.loadout.talisman)||!v.loadout.auxiliary.every(item))return null;
    if(!v.slots.every((s,i)=>s?.index===i&&typeof s.unlocked==='boolean'&&number(s.unlockLevel)&&item(s.item)))return null;
    return v;
  }
  function isMask(item){return item?.type==='mask'&&Object.hasOwn(masks,item.itemId);}
  // The mask covers the spring fighter's face, not the player's saved
  // appearance. A reused duel canvas must return to normal on the next match.
  const covered=new WeakSet();
  function paintMask(canvas,item){
    if(!canvas?.style)return false;
    if(isMask(item)){
      if(!covered.has(canvas))canvas.getContext?.('2d')?.clearRect?.(0,0,canvas.width,canvas.height);
      canvas.style.background='url("/legacy/canvas/yinwei/assets/kunta-equipment-v1/'+masks[item.itemId]+'.svg") center / contain no-repeat';
      covered.add(canvas);
      return true;
    }
    if(covered.delete(canvas))canvas.style.background='';
    return false;
  }
  function icon(item,cls='kunta-item-icon'){
    const box=node('span',cls);if(!known(item))return box;
    const image=node('img');const key=art[item.itemId];
    image.src='/legacy/canvas/yinwei/assets/'+(relics.has(item.itemId)?'relics/'+item.itemId.slice(6)+'.svg':key.startsWith('reward-')?key+'-v2.png':'kunta-equipment-v1/'+key+'.svg');
    image.alt=item.name;box.append(image);return box;
  }
  function label(item){return item?item.name:'空';}
  function render(holder,value,appearance,options={}){
    holder.replaceChildren();const token={};renderings.set(holder,token);
    const active=control=>renderings.get(holder)===token&&holder.contains(control)&&document.body.contains(holder)&&!options.disabled&&!control.disabled;
    const v=validate(value),slots=node('div','social-card-equipment');
    for(let i=0;i<12;i++){
      const s=v?.slots[i],e=node(options.onSlot?'button':'div','social-card-slot'+(s?.unlocked?' unlocked':''));if(e.tagName==='BUTTON')e.type='button';
      const text=s?(s.unlocked?'辅助装备 '+(i+1)+'：'+label(s.item):'辅助装备 '+(i+1)+'：昆塔 Lv'+s.unlockLevel+' 开放'):'装备资料未公开';
      e.setAttribute('aria-label',text);e.title=text;e.dataset.slot=String(i);
      if(s?.unlocked){if(s.item)e.append(icon(s.item));else e.append(node('span','kunta-empty-slot',''));}else e.append(node('span','social-card-lock'));
      if(options.onSlot){e.disabled=!!options.disabled;e.addEventListener('click',()=>{if(active(e))options.onSlot(i);});}slots.append(e);
    }
    holder.append(slots);const figure=node('div','social-card-kunta-figure');
    const a=root.BoxKuntaAppearance?.validate?.(appearance);let drawn=false;
    if(a){const canvas=node('canvas','social-card-kunta-avatar');canvas.width=177;canvas.height=140;canvas.setAttribute('role','img');canvas.setAttribute('aria-label','已保存的昆塔形象');if(paintMask(canvas,v?.loadout.mask)||root.BoxKuntaAppearance.draw(canvas,a)){figure.append(canvas);drawn=true;}}
    if(!drawn)figure.append(node('div','social-card-kunta-silhouette'),node('span','','角色形象未设置'));
    for(const [slot,cls,title] of [['weapon','kunta-main-weapon','主武器'],['talisman','kunta-main-talisman','主法宝'],['mask','kunta-main-mask','面具']]){
      if(slot==='mask'&&!v?.loadout.mask)continue;
      const item=v?.loadout[slot],b=node(options.onSlot?'button':'div','kunta-main-slot '+cls);if(b.tagName==='BUTTON')b.type='button';b.setAttribute('aria-label',title+'：'+(v?label(item):'未公开'));b.title=title+'：'+(v?label(item):'未公开');
      if(slot==='mask'){b.style.right='1px';b.style.bottom='1px';}
      if(item)b.append(icon(item));else b.append(node('span','',title));if(options.onSlot){b.disabled=!!options.disabled;b.addEventListener('click',()=>{if(active(b))options.onSlot(slot);});}figure.append(b);
    }
    holder.append(figure);const stats=node('div','social-card-combat');stats.append(node('strong','','昆塔 Lv'+(v?v.level:'—')));
    const track=node('span','social-card-xp kunta-xp'),fill=node('i');fill.style.width=(v?v.xpPercent:0)+'%';track.append(fill,node('span','',v?(v.level===31?'已达最高等级':v.xpPercent.toFixed(0)+'%'):'—'));stats.append(track);
    // The source frame shows a flame and count, but does not establish its
    // original meaning. Only the public server completedLessons is displayed.
    const count=v&&number(v.completedLessons)?v.completedLessons:'—',counter=node('span','kunta-lesson-counter');
    const countTip='已完成使命节数';counter.title=countTip;counter.tabIndex=0;counter.setAttribute('aria-label','已完成使命节数：'+count);
    const flame=node('span','kunta-flame');flame.setAttribute('aria-hidden','true');flame.append(node('i','kunta-flame-core'));
    counter.append(flame,node('span','kunta-lesson-count',count),node('span','kunta-counter-tip',countTip));stats.append(counter);
    for(const [key,name] of [['stamina','体力'],['strength','力量'],['agility','敏捷']]){const row=node('span','kunta-stat',name+'：'+(v?v.stats.base[key]:'—'));if(v?.stats.bonus[key])row.append(node('b','kunta-bonus',' +'+v.stats.bonus[key]));stats.append(row);}
    stats.append(node('span','kunta-attribute','属性：'+(v?String(v.attribute||'普通'):'未知')));holder.append(stats);
    // CSS reconstruction of the three source-visible blue signs. Their first
    // two businesses are unknown; PK delegates navigation to the host only.
    const signs=node('div','kunta-side-signs');signs.setAttribute('role','group');signs.setAttribute('aria-label','昆塔侧签');
    for(const [index,kind] of [[1,'case'],[2,'shield']]){
      const wrap=node('span','kunta-side-sign kunta-side-unavailable'),tip='侧签'+index+'：暂未开放',b=node('button','kunta-side-button');
      wrap.tabIndex=0;wrap.title=tip;wrap.setAttribute('aria-label',tip);b.type='button';b.disabled=true;b.setAttribute('aria-label',tip);
      const symbol=node('span','kunta-side-icon kunta-side-'+kind);symbol.setAttribute('aria-hidden','true');b.append(symbol);wrap.append(b,node('span','kunta-side-tip',tip));signs.append(wrap);
    }
    const duel=typeof options.onDuel==='function'?options.onDuel:null,wrap=node('span','kunta-side-sign'),pk=node('button','kunta-side-button kunta-side-pk');
    pk.type='button';pk.disabled=!v||!duel||!!options.disabled;
    const pkTip=pk.disabled?'PK：好友装备对战当前不可用':'PK：使用当前昆塔装备挑战好友';pk.title=pkTip;pk.setAttribute('aria-label',pkTip);
    const mark=node('span','kunta-pk-mark');mark.setAttribute('aria-hidden','true');mark.append(node('b','','P'),node('b','','K'));pk.append(mark);
    pk.addEventListener('click',()=>{if(v&&duel&&active(pk))duel();});wrap.append(pk,node('span','kunta-side-tip',pkTip));signs.append(wrap);holder.append(signs);return v;
  }
  root.BoxKuntaCard={validate,render,icon,art,paintMask};
})(window);
