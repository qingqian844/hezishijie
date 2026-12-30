/* Public Kunta projection and artwork. No save, inventory mutation or combat rules. */
(function(root){
  'use strict';
  const keys=['stamina','strength','agility'];
  const renderings=new WeakMap();
  const bossMasks={};
  for(let area=1;area<=14;area++)for(let depth=1;depth<=6;depth++){
    bossMasks['mask:boss-'+area+'-'+depth]='mask-boss-'+area+'-'+depth;
  }
  const masks=Object.freeze({...bossMasks,
    'mask:tower-goggles':'mask-tower-goggles','mask:tower-snail':'mask-tower-snail',
    'mask:tower-flame':'mask-tower-flame','mask:tower-bear':'mask-tower-bear','mask:tower-eagle':'mask-tower-eagle',
    'mask:tower-clown':'mask-tower-clown','mask:tower-general':'mask-tower-general',
    'mask:tower-knight':'mask-tower-knight','mask:tower-fox':'mask-tower-fox',
    'mask:camp-stamina':'mask-camp-stamina','mask:camp-strength':'mask-camp-strength','mask:camp-agility':'mask-camp-agility',
    'mask:pulse':'mask-pulse','mask:cicada':'mask-cicada',
    'mask:zhangfei':'zhangfeii','mask:guanhai':'mask-guanhai','mask:chengzhiyuan':'mask-chengzhiyuan','mask:zhangyan':'mask-zhangyan',
    'mask:zhangxiu':'mask-zhangxiu','mask:xushu':'mask-xushu','mask:ghost-king':'mask-ghost-king','mask:nian':'mask-nian'});
  const festival=Object.fromEntries(['cracker','ingot','wealth','door','kitchen','luck'].map(k=>['festival:'+k,'festival-'+k]));
  const tower=Object.fromEntries(['pillow','mace','pear','willow','blade','erhu','bells','drum','lyre'].map(k=>['tower:'+k,'tower-'+k]));
  const art=Object.freeze({...masks,...tower,...festival,'local:wood':'wood','local:bamboo':'bamboo','local:training-seal':'training-seal','local:stamina-charm':'stamina-charm','local:agility-charm':'agility-charm','local:witch-broom':'reward-wood-preview','local:rabbit-tooth':'rabbit-tooth','local:base-badge':'reward-badge-preview'});
  const relics=new Set(['relic:61020000','relic:61020001','relic:61020002','relic:61020003','relic:61020004','relic:61020007','relic:61020008','relic:61020009','relic:61020011','relic:61020012','relic:61020013','relic:61020016','relic:61020017','relic:61020019','relic:61020020','relic:61020021','relic:61020022','relic:61020023','relic:61020025','relic:61020026','relic:61020029','relic:61020030','relic:61020031','relic:61020032','relic:61020033','relic:61020035','relic:61020036','relic:61020037','relic:61020038','relic:61020041','relic:61020042','relic:61020043','relic:61020044','relic:61020047','relic:61020048','relic:61020058','relic:61020059','relic:61020060','relic:61020061','relic:61020062','relic:61020069','relic:61020070','relic:61020071','relic:61020072','relic:61020073']);
  const known=item=>item&&(Object.hasOwn(art,item.itemId)||relics.has(item.itemId));
  const node=(tag,cls,text)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(text!==undefined)e.textContent=String(text);return e;};
  const number=v=>Number.isSafeInteger(v)&&v>=0;
  // The hat masks are appearance overlays only, never equipment instances.
  const faces=new Map([
    ['貂蝉面具','diaochan'],['甄姬面具','zhenji'],
    ['刘备面具','liubei'],['诸葛亮面具','zhugeliang'],['司马懿面具','simayi'],['夏侯渊面具','xiahouyuan'],['周泰面具','zhoutai'],
    ['黄忠面具','huangzhong'],['太史慈面具','taishici']
  ]);
  function validate(v){
    if(!v||!/^\d{1,9}$/.test(String(v.account))||v.rulesVersion!==1||!number(v.level)||v.level<1||v.level>31||!number(v.revision))return null;
    if(!v.stats||!['base','bonus','total'].every(group=>keys.every(key=>number(v.stats[group]?.[key])&&v.stats[group][key]<=100000)))return null;
    if(!number(v.xp)||!(v.level===31?v.nextLevelXp===null:number(v.nextLevelXp))||!Number.isFinite(v.xpPercent)||v.xpPercent<0||v.xpPercent>100)return null;
    if(Object.hasOwn(v,'completedLessons')&&v.completedLessons!==null&&!number(v.completedLessons))return null;
    if(!Array.isArray(v.slots)||v.slots.length!==12||!v.loadout||!Array.isArray(v.loadout.auxiliary)||v.loadout.auxiliary.length!==12)return null;
    const valid=i=>known(i)&&typeof i.name==='string'&&i.name.length<=50;
    const item=i=>i===null||!!(valid(i)&&i.type!=='mask'&&!Object.hasOwn(masks,i.itemId));
    if(v.loadout.mask!=null&&!(valid(v.loadout.mask)&&isMask(v.loadout.mask)))return null;
    if(v.capMask!==undefined&&(v.loadout.mask||!faces.has(v.capMask)))return null;
    if(!item(v.loadout.weapon)||!item(v.loadout.talisman)||!v.loadout.auxiliary.every(item))return null;
    if(!v.slots.every((s,i)=>s?.index===i&&typeof s.unlocked==='boolean'&&number(s.unlockLevel)&&item(s.item)))return null;
    return v;
  }
  function isMask(item){return item?.type==='mask'&&Object.hasOwn(masks,item.itemId);}
  // The mask covers the spring fighter's face, not the player's saved
  // appearance. A reused duel canvas must return to normal on the next match.
  const maskSource=id=>id==='mask:zhangfei'?'/legacy/canvas/mall/assets/wear/custom/zhangfeii/s.png':
    '/legacy/canvas/yinwei/assets/kunta-equipment-v1/'+masks[id]+'.svg';
  const covered=new WeakSet();
  function paintMask(canvas,item,capMask){
    if(!canvas?.style)return false;
    const hat=!item&&faces.get(capMask);
    if(hat||isMask(item)){
      const src=hat==='huangzhong'||hat==='taishici'?'/legacy/canvas/island/generals/'+hat+'-0.svg':
        hat?'/legacy/canvas/mall/assets/wear/custom/'+hat+'/s.png':maskSource(item.itemId);
      if(!covered.has(canvas))canvas.getContext?.('2d')?.clearRect?.(0,0,canvas.width,canvas.height);
      canvas.style.background='url("'+src+'") center / contain no-repeat';
      covered.add(canvas);
      return true;
    }
    if(covered.delete(canvas))canvas.style.background='';
    return false;
  }
  function icon(item,cls='kunta-item-icon'){
    const box=node('span',cls);if(!known(item))return box;
    const image=node('img');const key=art[item.itemId];
    image.src=Object.hasOwn(masks,item.itemId)?maskSource(item.itemId):'/legacy/canvas/yinwei/assets/'+(relics.has(item.itemId)?'relics/'+item.itemId.slice(6)+'.svg':key.startsWith('reward-')?key+'-v2.png':'kunta-equipment-v1/'+key+'.svg');
    image.alt=item.name;box.append(image);return box;
  }
  function label(item){return item?item.name:'空';}
  // The recording shows the case, shield and PK, but no click on the first
  // two. These two leaves explain the *current card*, not a second inventory.
  // In particular, don't fetch or infer someone's bag, money or fight history.
  function sidePages(holder,v,controls,body,options,active){
    const entries=v?[
      ['主武器','weapon',v.loadout.weapon],['主法宝','talisman',v.loadout.talisman],
      ['面具','mask',v.loadout.mask],...v.slots.map((s,i)=>['辅助 '+(i+1),i,s.unlocked?s.item:null,s])
    ]:[];
    let current=null,opener=null,leaf=null;
    const tabs=[],labels=['体力','力量','敏捷'];
    function usable(b){
      return v&&active(b)&&!holder.hidden&&!holder.inert;
    }
    function action(label,fn,cls,text=label){
      const b=node('button',cls,text);b.type='button';b.setAttribute('aria-label',label);
      b.addEventListener('click',()=>{if(usable(b))fn();});return b;
    }
    function summary(item){
      const p=item.bonuses;
      if(!keys.every(key=>number(p?.[key])&&p[key]<=100000))return '加成未记录';
      return keys.flatMap((k,i)=>p[k]?[labels[i]+' +'+p[k]]:[]).join(' · ')||'无额外加成';
    }
    function reflect(next){
      current=next;
      tabs.forEach((b,i)=>b.setAttribute('aria-pressed',String(next===i)));
      for(const part of body)part.hidden=next!==null;
      leaf?.remove();leaf=null;
    }
    function back(){
      const previous=opener;reflect(null);opener=null;
      if(previous&&usable(previous))previous.focus?.();
    }
    function key(event){
      if(event.key!=='Escape'||!leaf)return;
      event.preventDefault();event.stopPropagation();back();
    }
    function equipment(page,mark){
      for(let i=page*5;i<page*5+5;i++){
        const [part,slot,item,s]=entries[i],closed=s&&!s.unlocked;
        const cap=slot==='mask'&&v.capMask;
        const name=item?item.name:cap||(closed?'还未解锁':'空位');
        const more=cap?'背包穿戴 · 装备面具后失效':closed?'昆塔 Lv'+s.unlockLevel+' 开放':item?summary(item):'未穿戴';
        const editable=typeof options.onSlot==='function'&&!closed;
        const cls='kunta-leaf-row'+(closed?' sealed':'')+(mark===i?' selected':'');
        const row=editable?action('挑选'+part+'装备',()=>options.onSlot(slot),cls,''):node('div',cls);
        const detail=node('span','kunta-leaf-entry');
        detail.append(node('b','',name),node('span','',more));
        row.title=[part,name,more].join(' · ');
        row.append(node('span','kunta-location',part),item?icon(item):node('span','kunta-absent',closed?'锁':'—'),detail);
        if(editable)row.append(node('span','kunta-edit','选'));
        leaf.append(row);
      }
      const pages=node('div','kunta-leaf-pager');
      for(let i=0;i<3;i++){
        const b=action(['主装与辅助 1 至 2','辅助 3 至 7','辅助 8 至 12'][i],()=>{
          draw(0,i);leaf.querySelectorAll('.kunta-page')[i].focus?.();
        },'kunta-page',String(i+1));
        b.setAttribute('aria-pressed',String(i===page));pages.append(b);
      }
      leaf.append(pages);
    }
    function progress(){
      const stats=node('div','kunta-matrix');
      for(const label of ['属性','基础','装备','合计'])stats.append(node('b','',label));
      keys.forEach((k,i)=>{
        const {base,bonus,total}=v.stats;
        stats.append(node('b','',labels[i]),node('span','',base[k]),node('span','kunta-added','+'+bonus[k]),
          node('strong','',total[k]===base[k]+bonus[k]?total[k]:'—'));
      });
      const open=v.slots.filter(s=>s.unlocked).length,locked=v.slots.find(s=>!s.unlocked);
      const note=v.nextLevelXp===null?'已达最高等级':('本级经验 '+v.xp+' / '+v.nextLevelXp);
      const extra=node('div','kunta-readout');
      extra.append(node('p','','昆塔 Lv'+v.level+'　'+note),node('p','','已完成使命 '+(number(v.completedLessons)?v.completedLessons:'—')+' 节'),
        node('p','','辅助位已开 '+open+' / 12'+(v.capMask?'　'+v.capMask:'')),
        node('p','',locked?'Lv'+locked.unlockLevel+' 可用辅助位 '+(locked.index+1):'十二个辅助位已全部开放'));
      leaf.append(stats,extra);
    }
    function draw(kind,page=0,mark){
      reflect(kind);
      const caption=kind===0?'装备一览':'修炼详情';
      leaf=node('section','kunta-leaf');leaf.setAttribute('aria-label',caption);
      leaf.addEventListener('keydown',key);
      leaf.append(node('h3','',caption));
      if(kind===0)equipment(page,mark);else progress();
      const done=action('返回昆塔名片',back,'kunta-leaf-back','返回名片');
      leaf.append(done);holder.append(leaf);
      return done;
    }
    function open(b,kind,idx){
      if(!usable(b))return;
      if(current===kind)return back();
      opener=b;
      draw(kind,idx===undefined?0:Math.floor(idx/5),idx).focus?.();
    }
    controls.addEventListener('keydown',key);
    for(const [idx,kind] of ['case','shield'].entries()){
      const caption=idx===0?'装备一览':'修炼详情';
      const tip=v?caption:caption+'：没有公开的昆塔资料';
      const wrap=node('span','kunta-side-sign'+(v?'':' kunta-side-unavailable'));
      const b=action(tip,()=>open(b,idx),'kunta-side-button kunta-read-'+kind,'');
      b.disabled=!v||!!options.disabled;b.title=tip;b.setAttribute('aria-pressed','false');
      if(!v){wrap.tabIndex=0;wrap.setAttribute('aria-label',tip);}
      const symbol=node('span','kunta-side-icon kunta-side-'+kind);symbol.setAttribute('aria-hidden','true');
      b.append(symbol);tabs.push(b);wrap.append(b,node('span','kunta-side-tip',tip));controls.append(wrap);
    }
    // The private card keeps its existing choose/equip flow. A public slot
    // can turn a page, never call the owner's equipment action.
    if(v&&!options.onSlot){
      const [slots,figure]=body;
      function inspect(b,idx){
        b.disabled=!!options.disabled;b.addEventListener('click',()=>{if(!leaf)open(b,0,idx);});
      }
      Array.from(slots.children).forEach((b,i)=>inspect(b,i+3));
      Array.from(figure.querySelectorAll('.kunta-main-slot')).forEach(inspect);
    }
  }
  function render(holder,value,appearance,options={}){
    holder.replaceChildren();const token={};renderings.set(holder,token);
    const active=control=>renderings.get(holder)===token&&holder.contains(control)&&document.body.contains(holder)&&!options.disabled&&!control.disabled;
    const v=validate(value),slots=node('div','social-card-equipment');
    for(let i=0;i<12;i++){
      const s=v?.slots[i],e=node(options.onSlot||v?'button':'div','social-card-slot'+(s?.unlocked?' unlocked':''));if(e.tagName==='BUTTON')e.type='button';
      const text=s?(s.unlocked?'辅助装备 '+(i+1)+'：'+label(s.item):'辅助装备 '+(i+1)+'：昆塔 Lv'+s.unlockLevel+' 开放'):'装备资料未公开';
      e.setAttribute('aria-label',text);e.title=text;e.dataset.slot=String(i);
      if(s?.unlocked){if(s.item)e.append(icon(s.item));else e.append(node('span','kunta-empty-slot',''));}else e.append(node('span','social-card-lock'));
      if(options.onSlot){e.disabled=!!options.disabled;e.addEventListener('click',()=>{if(!slots.hidden&&active(e))options.onSlot(i);});}slots.append(e);
    }
    holder.append(slots);const figure=node('div','social-card-kunta-figure');
    const a=root.BoxKuntaAppearance?.validate?.(appearance);let drawn=false;
    if(a){const canvas=node('canvas','social-card-kunta-avatar');canvas.width=177;canvas.height=140;canvas.setAttribute('role','img');canvas.setAttribute('aria-label',v?.capMask||'已保存的昆塔形象');if(paintMask(canvas,v?.loadout.mask,v?.capMask)||root.BoxKuntaAppearance.draw(canvas,a)){figure.append(canvas);drawn=true;}}
    if(!drawn)figure.append(node('div','social-card-kunta-silhouette'),node('span','','角色形象未设置'));
    for(const [slot,cls,title] of [['weapon','kunta-main-weapon','主武器'],['talisman','kunta-main-talisman','主法宝'],['mask','kunta-main-mask','面具']]){
      if(slot==='mask'&&!v?.loadout.mask)continue;
      const item=v?.loadout[slot],b=node(options.onSlot||v?'button':'div','kunta-main-slot '+cls);if(b.tagName==='BUTTON')b.type='button';b.setAttribute('aria-label',title+'：'+(v?label(item):'未公开'));b.title=title+'：'+(v?label(item):'未公开');
      if(slot==='mask'){b.style.right='1px';b.style.bottom='1px';}
      if(item)b.append(icon(item));else b.append(node('span','',title));if(options.onSlot){b.disabled=!!options.disabled;b.addEventListener('click',()=>{if(!figure.hidden&&active(b))options.onSlot(slot);});}figure.append(b);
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
    const signs=node('div','kunta-side-signs');signs.setAttribute('role','group');signs.setAttribute('aria-label','昆塔侧签');
    sidePages(holder,v,signs,[slots,figure,stats],options,active);
    const duel=typeof options.onDuel==='function'?options.onDuel:null,wrap=node('span','kunta-side-sign'),pk=node('button','kunta-side-button kunta-side-pk');
    pk.type='button';pk.disabled=!v||!duel||!!options.disabled;
    const pkTip=pk.disabled?'PK：好友装备对战当前不可用':'PK：使用当前昆塔装备挑战好友';pk.title=pkTip;pk.setAttribute('aria-label',pkTip);
    const mark=node('span','kunta-pk-mark');mark.setAttribute('aria-hidden','true');mark.append(node('b','','P'),node('b','','K'));pk.append(mark);
    pk.addEventListener('click',()=>{if(v&&duel&&active(pk)&&!holder.hidden&&!holder.inert)duel();});wrap.append(pk,node('span','kunta-side-tip',pkTip));signs.append(wrap);holder.append(signs);return v;
  }
  root.BoxKuntaCard={validate,render,icon,art,paintMask};
})(window);
