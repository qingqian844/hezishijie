/* Shared visual layer for the tower and the solo dojo. No network, timers or
 * currency mutation. Consumers own lifecycle, eligibility and input locking. */
(function(root){
  'use strict';
  const node=(tag,cls,text)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(text!==undefined)e.textContent=String(text);return e;};
  function summerActive(w,time){
    return Number.isSafeInteger(w?.start)&&w.start%86400000===5*3600000&&
      [3,4].includes((w.end-w.start)/3600000)&&w.start<=time&&time<w.end;
  }
  function doubleOrders(w,time){
    if(!summerActive(w,time)||w.ordersEnd!==w.start+3*3600000||time>=w.ordersEnd)return false;
    const date=new Date(time+8*3600000),md=(date.getUTCMonth()+1)*100+date.getUTCDate();
    return md>=726&&md<=815;
  }
  function orderBadge(prepare,w,time){
    if(!prepare||!doubleOrders(w,time))return;
    const tag=node('div','tw-order-hours');
    tag.append(node('strong','','密令 ×2'),node('span','','13:00–16:00'));
    prepare.append(tag);
  }
  function summerBadge(prepare,w,time,card){
    if(!prepare||!summerActive(w,time))return;
    const tag=node('div','tw-envoy tw-summer'),factor=card?.effect==='xp'?card.factor:1;
    tag.append(node('strong','','夏日经验 ×'+factor*2),node('span','','13:00–'+(13+(w.end-w.start)/3600000)+':00'));
    tag.title='按开战时间计，'+(factor>1?'活动双倍与经验卡叠加。':'活动经验翻倍。')+
      (card===null?'道场切磋不用卡。':'与密使胜利双倍不叠加。');
    prepare.append(tag);
  }
  function icon(item){return item?root.BoxKuntaCard.icon(item):node('span');}
  const drops={
    xpAdded:['经验','assets/reward-exp-v2.png'],bandsAdded:['橡皮筋','assets/dojo-bands.svg'],
    worldCoins:['盒币','/legacy/UI/spirit-learning/coins-v1.png'],ordersAdded:['密令','assets/reward-green-preview-v2.png']
  };
  function prizeIcon(label,src){
    const img=node('img');img.src=src;img.title=label;img.alt=label;return img;
  }
  function drawFighter(c,person,avatar=person.avatar){
    const mask=person.loadout?.mask??person.kunta?.loadout?.mask;
    if(!root.BoxKuntaCard?.paintMask?.(c,mask,person.capMask??person.kunta?.capMask))root.BoxKuntaAppearance?.draw(c,avatar);
  }
  function figure(cls,person){
    const e=node('div',cls),fighter=cls.includes('tw-fighter'),body=fighter?node('div','tw-pose'):e;
    if(fighter)e.append(node('span','tw-ground-shadow'),body);
    if(person.art){
      const img=node('img');img.alt=person.name;img.src=person.art;body.append(img);
    }else{
      const c=node('canvas');c.width=165;c.height=205;body.append(c);
      drawFighter(c,person);
      const weapon=person.loadout?.weapon;
      if(fighter&&weapon){
        const item=node('span','tw-held-equipment');item.setAttribute('aria-label',weapon.name);
        if(weapon.instanceId)item.dataset.instanceId=weapon.instanceId;
        item.append(icon(weapon));body.append(item);
      }
    }
    if(fighter){
      const tears=node('img','tw-defeat-tears');tears.alt='';tears.src='assets/episode2/defeat-tears-v1.png';
      body.append(tears);e.dataset.actorKind=person.kind||'owned';
    }
    return e;
  }
  function panel(title,cls,parent){
    const mask=node('div','tw-mask'),p=node('section','tw-panel '+cls);
    p.setAttribute('role','dialog');p.setAttribute('aria-modal','true');p.setAttribute('aria-label',title);
    p.append(node('h2','',title));mask.append(p);parent.append(mask);return p;
  }
  function create({app,button,render,mutate,blocked}){
    let slot=null,selectedItem=null,dialog='',state=null;
    function dismiss(){dialog='';selectedItem=null;slot=null;}
  function equipped(slot){return typeof slot==='number'?state.loadout.auxiliary[slot]:state.loadout[slot];}
  let tab='talisman',page=0;
  function equipmentBar(){
    const strip=node('section','tw-bag'),tabs=node('nav','tw-inventory-tabs'),grid=node('div','tw-bag-items');
    strip.setAttribute('aria-label','本人昆塔装备');
    for(const [id,label] of [['talisman','法宝'],['weapon','武器'],['mask','面具'],['auxiliary','法具'],['material','材料']]){
      const b=button(label,()=>{tab=id;page=0;render();},'tw-category');
      b.setAttribute('aria-pressed',String(tab===id));tabs.append(b);
    }
    const materials=[['橡皮筋','bands'],['臭臭泥','mud']].filter(([,key])=>state.dojo?.[key]>0)
      .map(([name,key])=>({name,count:state.dojo[key],art:'assets/dojo-'+key+'.svg'}));
    const list=tab==='material'?materials:state.bag.filter(item=>item.type===tab);
    const maxPage=Math.max(0,Math.ceil(list.length/12)-1);page=Math.min(page,maxPage);
    for(const item of list.slice(page*12,page*12+12)){
      if(item.art){
        const cell=node('span','tw-material');cell.append(prizeIcon(item.name,item.art),node('b','',item.count));
        cell.title=item.name+' × '+item.count;grid.append(cell);continue;
      }
      const b=button('',()=>{selectedItem=item.instanceId;slot=item.type==='mask'?'mask':null;dialog='bag';render();},'tw-bag-item',state.busy||blocked());
      const name=item.name+(item.equippedSlot!=null?' · 已装备':'');
      b.title=name+(item.maxDurability?' · 耐久 '+item.durability+'/'+item.maxDurability:'');
      b.setAttribute('aria-label',name);b.append(icon(item));
      if(item.durability===0)b.append(node('small','tw-broken','修'));
      if(item.equippedSlot!=null)b.append(node('small','','✓'));
      grid.append(b);
    }
    strip.append(tabs,grid);
    if(tab==='mask'&&!list.length)strip.append(node('p','tw-empty-masks','去吐哈拉沙漠挑战黄巾怪，或到昆塔山洞大战华雄，可获得面具。'));
    if(maxPage)for(const [step,label] of [[-1,'上一页'],[1,'下一页']])
      strip.append(button(label,()=>{page+=step;render();},'tw-page '+(step<0?'previous':'next'),page+step<0||page+step>maxPage));
    app.append(strip);
  }
  function card(label,name,level,hp,attribute,stats,own=false){
    const box=node('div','tw-info '+label);
    box.append(node('h2','',name));
    const rows=node('div','tw-details');
    rows.append(node('span','','等级 Lv'+level),node('span','','体力 '+hp));
    if(attribute)rows.append(node('span','','属性 '+attribute));
    if(stats?.strength)rows.append(node('span','','力量 '+stats.strength));
    if(stats?.agility)rows.append(node('span','tw-agility','敏捷 '+stats.agility));
    if(!attribute)rows.append(node('span','tw-location','使命之塔一层'));
    box.append(rows);
    if(own&&state.dojo){
      const energy=node('p','tw-counts');
      for(const [label,value,art] of [['精力',state.dojo.energy,'dojo-energy.svg'],['密令',state.secretOrders,'reward-green-preview-v2.png']]){
        if(Number.isSafeInteger(value))energy.append(prizeIcon(label,'assets/'+art),node('b','',value));
      }
      box.append(energy);
    }
    return box;
  }
    function prepare({own,rival,onFight,policy,label}){
      state=own.kunta;
      const other=rival.kunta;
      const section=node('section','tw-prepare');section.setAttribute('aria-label',label);
      section.append(figure('tw-photo me',own),figure('tw-photo enemy',rival),
        card('me',own.name,state.level,state.stamina,state.attribute||'普通',state,true),
        card('enemy',rival.name,rival.level,rival.stamina,rival.attribute,rival),
        button('战斗',onFight,'tw-button primary tw-start',blocked()||state.busy),
        node('p','tw-policy',policy));
      const pick=(index)=>{slot=index;selectedItem=null;dialog='bag';render();};
      for(const main of ['weapon','talisman']){
        const item=equipped(main),b=button('',()=>pick(main),'tw-main-slot '+main,state.busy||blocked());
        b.setAttribute('aria-label',(main==='weapon'?'主武器':'主法宝')+'：'+(item?.name||'未装备'));
        b.append(icon(item));section.append(b);
        if(other?.loadout[main]){
          const slot=node('span','tw-main-slot opponent '+main);slot.append(icon(other.loadout[main]));
          slot.title=other.loadout[main].name;section.append(slot);
        }
      }
      const grid=node('div','tw-slots'),enemy=node('div','tw-slots enemy');
      for(let i=0;i<12;i++){
        const entry=state.slots[i],item=equipped(i);
        const b=button('',()=>pick(i),'tw-slot'+(!entry.unlocked?' locked':''),state.busy||blocked()||!entry.unlocked);
        b.setAttribute('aria-label','辅助装备 '+(i+1)+'：'+(entry.unlocked?(item?.name||'空'):'昆塔 Lv'+entry.unlockLevel+' 开放'));
        b.title=b.getAttribute('aria-label');b.append(icon(item));grid.append(b);
        const peer=other?.slots[i],cell=node('span','tw-slot'+(peer&&!peer.unlocked?' locked':''));
        if(peer){
          cell.title=peer.unlocked?(peer.item?.name||'空'):'昆塔 Lv'+peer.unlockLevel+' 开放';
          cell.append(icon(peer.item));
        }
        enemy.append(cell);
      }
      section.append(grid,enemy);app.append(section);equipmentBar();
      if(dialog==='bag')bag();
    }
    function bag(){
      const p=panel('昆塔背包','',app),allowed=state.bag.filter(item=>slot===null||item.type===(typeof slot==='number'?'auxiliary':slot));
      p.append(button('关闭',()=>{dismiss();render();},'tw-panel-close',blocked()));
      const grid=node('div','tw-bag-items');
      if(!selectedItem&&allowed[0])selectedItem=allowed[0].instanceId;
      for(const item of allowed){
        const b=button('',()=>{selectedItem=item.instanceId;render();},'tw-bag-item',blocked());
        b.setAttribute('aria-pressed',String(item.instanceId===selectedItem));
        b.append(icon(item),node('span','',item.name));grid.append(b);
      }
      p.append(grid);
      const item=allowed.find(x=>x.instanceId===selectedItem),controls=node('div','tw-buttons');
      if(item){
        const stats=item.type==='weapon'&&item.bonuses?
          [['stamina','体力'],['strength','力量'],['agility','敏捷']].filter(([k])=>item.bonuses[k]>0)
            .map(([k,text])=>text+' +'+item.bonuses[k]).join('　'):'';
        const detail=(item.type==='mask'||item.skill)&&item.description?item.description:stats;
        const minimum=state.level<item.levelReq?'（当前 Lv'+state.level+'，等级不足）':'';
        const wear=item.maxDurability?'　耐久 '+item.durability+'/'+item.maxDurability:'';
        const info=node('p','',item.name+' · Lv'+item.levelReq+minimum+wear);
        if(item.durability===0)info.append(node('span','tw-mend-tip','　请找小强修复'));
        if(detail)info.append(item.attribute?node('br'):node('span','','　'),node('span','',detail));
        p.append(info);
        if(item.equippedSlot!=null)controls.append(button('卸下',()=>mutate('unequip',{slot:item.equippedSlot}),'tw-button',state.busy||blocked()));
        else{
          const slots=item.type==='auxiliary'?state.slots.filter(s=>s.unlocked).map(s=>s.index):[item.type];
          for(const dest of slots){
            if(slot!==null&&slot!==dest)continue;
            controls.append(button(dest==='weapon'?'装备主武器':dest==='talisman'?'装备主法宝':dest==='mask'?'戴上面具':'辅助位 '+(dest+1),
             ()=>mutate('equip',{instanceId:item.instanceId,slot:dest}),'tw-button primary',state.busy||blocked()||item.durability===0||state.level<item.levelReq));
          }
        }
      }else p.append(node('p','','背包里暂时没有这一类装备'));
      p.append(controls);
      // The selected item may be below the fold when the strip opened
      // an inventory with several rows. Keep the game viewport still.
      const active=grid.querySelector('[aria-pressed="true"]');
      if(active&&grid.scrollHeight>grid.clientHeight){
        const itemRect=active.getBoundingClientRect(),bounds=grid.getBoundingClientRect();
        if(itemRect.bottom>bounds.bottom)grid.scrollTop+=itemRect.bottom-bounds.bottom+2;
      }
    }
    function prizes(p,r,leave,{disabled=false,sparring=false}={}){
      // 原图尚未就绪或被拦截时，保留文字标题，避免只剩下空白的遮罩。
      const title=p.querySelector('h2'),art=node('img','tw-result-art');
      art.alt='';
      art.addEventListener('load',()=>{if(art.naturalWidth>0)title.classList.add('has-art');});
      art.src='assets/episode2/duel-result-r27/'+(p.classList.contains('won')?'victory':'defeat')+'-title-v1.png';
      title.append(art);
      const sheet=node('div','tw-prize-page'),rewards=node('div','tw-prizes');
      sheet.append(node('h3','','战斗获得：'),rewards);
      if(r.summerXp===2){
        const factor=r.cardUsed&&Number(r.cardUsed.itemId)>=60000001&&Number(r.cardUsed.itemId)<=60000006?
          Number(r.cardUsed.itemId)<60000004?2:3:1;
        const label=node('strong','tw-summer-xp','夏日经验 ×'+factor*2);
        label.title=factor>1?'活动双倍 × '+factor+' 倍经验卡':'按开战时的夏日双倍结算';
        sheet.append(label);
      }
      const order=sparring?['xpAdded','ordersAdded','worldCoins']:Object.keys(drops);
      for(const key of order){
        if(!r[key])continue;
        const [label,src]=drops[key];
        const cell=node('span','tw-prize');cell.title=label+' +'+r[key];
        cell.append(prizeIcon(label,src),node('b','','+'+r[key]));
        if(key==='ordersAdded'&&r.summerOrders===2){
          cell.className+=' tw-double-orders';
          cell.append(node('strong','tw-order-rate','密令 ×2'));
          cell.title+='（含活动双倍）';
        }
        rewards.append(cell);
      }
      if(sparring&&r.fortune)sheet.append(node('p','',r.fortune.points?(r.fortune.capsules===2?'运气点 +'+r.fortune.points+'　扭蛋币 +2（密使双倍）':'隐卫运气榜 · 运气点 +'+r.fortune.points+'　扭蛋币 +1'):
        r.fortune.reason==='repeat'?'今日与这位好友已计过运气点':'今日运气点计分场次已满'));
      sheet.append(button('知道了',leave,'tw-ok',disabled));p.append(sheet);
      if(r.promotion){
        const stats=node('div','tw-prize-page tw-promoted');
        stats.append(node('h3','','升级了：'));
        for(const [key,label] of [['level','等级'],['stamina','体力'],['strength','力量'],['agility','敏捷']]){
          const row=node('p'),prefix=key==='level'?'Lv':'';
          row.append(node('span','',label+'：'),node('b','',prefix+r.promotion.from[key]),node('i','','➜'),node('b','',prefix+r.promotion.to[key]));stats.append(row);
        }
        p.append(stats);
      }
      return sheet;
    }
    function showTalisman(id){
      const item=state?.bag?.find(row=>row.itemId===id&&row.type==='talisman');
      if(!item||state.busy||blocked())return;
      slot='talisman';selectedItem=item.instanceId;dialog='bag';render();
    }
    return {prepare,prizes,dismiss,showTalisman,get showingBag(){return !!dialog;}};
  }
  function arena({app,key,battleId,label,art,alt,me,enemy}){
    const stage=node('section','tw-combat-stage'),bg=node('img','tw-arena'),hud=node('div','tw-hud');
    const strip=node('img','tw-hud-art'),live=node('div','tw-live');
    stage.setAttribute('aria-label',label);stage.dataset.battleId=battleId;
    bg.src=art==='winter'||art==='meadow'?'assets/arena-'+art+'.svg':'assets/episode2/arena-'+art+'-v1.png';bg.alt=alt;strip.src='assets/episode2/battle-hud-v1.png';strip.alt='';
    const stats={},actors={},people={me,enemy},portrait=figure('tw-portrait me',me);
    hud.append(portrait,figure('tw-portrait enemy',enemy),strip,node('b','tw-vs','VS'));
    for(const [side,person] of Object.entries(people)){
      actors[side]=figure('tw-fighter '+side,person);
      const row=node('div','tw-stats '+side),hpbar=node('div','tw-hp'),fill=node('i'),label=node('span');
      const identity=node('div','tw-identity');
      identity.append(node('b','','Lv '+person.level),node('strong','',person.name));
      hpbar.setAttribute('role','meter');
      hpbar.setAttribute('aria-label',person.name+'的体力');
      hpbar.setAttribute('aria-valuemin','0');
      hpbar.setAttribute('aria-valuemax',String(person.stamina));
      hpbar.append(fill,label);row.append(identity,hpbar);hud.append(row);
      stats[side]={hpbar,fill,label,max:person.stamina};
      const slots=node('div','tw-hud-slots '+side),gear=person.loadout;
      for(let i=0;i<6;i++){
        const cell=node('span');if(gear)cell.append(icon(i===0?gear.weapon:i===1?gear.talisman:gear.auxiliary?.[i-2]));
        slots.append(cell);
      }
      hud.append(slots);
    }
    stage.append(bg,hud,actors.me,actors.enemy,live);app.append(stage);
    const motion=root.BoxTowerMotion?.create({stage,actors,paintDefeat(side,defeated){
      const person=people[side];
      if(!person.art)drawFighter(actors[side].querySelector('canvas'),person,
       defeated?{...person.avatar,eye:4,mouth:3,brow:2}:person.avatar);
    }});
    function update(hp,avatar){
      for(const side of ['me','enemy']){
        const {hpbar,fill,label,max}=stats[side],value=hp[side],ratio=value/max;
        fill.style.width=Math.max(0,Math.min(100,ratio*100))+'%';
        fill.dataset.health=ratio>.8?'full':ratio>.6?'yellow':ratio>.45?'orange':'low';
        label.textContent=value+' 体力';
        hpbar.title=value+' / '+max;
        hpbar.setAttribute('aria-valuenow',String(value));
        hpbar.setAttribute('aria-valuetext',hpbar.title);
      }
      if(avatar&&JSON.stringify(avatar)!==JSON.stringify(me.avatar)){
        me.avatar=avatar;drawFighter(actors.me.querySelector('canvas'),me);
        drawFighter(portrait.querySelector('canvas'),me);
      }
    }
    return {key,stage,live,...actors,stats,portrait,entered:false,motion,update};
  }
  // 道场、擂台都只播放已结算的回合。开始倒数、跳过和离场由各窗口处理。
  function animateRounds(stage,receipt,hp,active,finish,impact){
    function turn(index){
      if(!active())return;
      const row=receipt.rounds[index],last=index===receipt.rounds.length-1;
      const snapshot={...row,status:last?receipt.outcome:'active',receipt:last?receipt.growth:null};
      const plan={key:receipt.id+':'+index,move:'attack',snapshot,attack:row.attack,reply:row.reply,
        enemyDamage:row.attack.damage,playerDamage:row.reply?.damage||0,counter:!!row.reply,
        playerMove:row.attack.move,enemyMove:row.reply?.move};
      stage.motion.playTurn(plan,{onImpact(side){
        if(!active())return;
        hp[side]=side==='me'?row.playerHp:row.enemyHp;stage.update(hp);impact?.(index,side);
      },onDone(){
        if(!active())return;
        if(last)finish();else turn(index+1);
      }});
    }
    turn(0);
  }
  function validSummerCase(b){
    const s=b?.skill,item=b?.ownedLoadout?.talisman;
    const armed=item?.itemId==='relic:61020023'&&item.summerCaseVersion===1;
    if(!armed||b.attacks===0)return s?.key!=='summer-case';
    return Number.isSafeInteger(b.attacks)&&b.attacks>0&&b.attacks<=b.turn&&
      s?.key==='summer-case'&&s.name==='夏日惊喜'&&s.heal===0&&Number.isSafeInteger(s.turn)&&
      s.turn>=1&&s.turn<=b.turn-b.attacks+1&&Number.isSafeInteger(s.damage)&&s.damage>=15&&s.damage<=300;
  }
  function caseResult(parent,b){
    const s=b?.skill;
    if(s?.key!=='summer-case'||!validSummerCase(b))return;
    const box=node('aside','tw-case-result');
    box.append(node('b','','夏日惊喜'),node('strong','','首击伤害 +'+s.damage),node('small','','第 '+s.turn+' 回合触发'));
    parent.append(box);
  }
  root.BoxBattleBoard=Object.freeze({create,arena,panel,animateRounds,figure,summerActive,summerBadge,doubleOrders,orderBadge,validSummerCase,caseResult});
})(window);
