/* Cookie-owned equipment and practice. All outcomes come from /api/kunta. */
(function(root){
  'use strict';
  const host=root.parent!==root?root.parent:root,app=document.getElementById('kunta-app');
  const node=(tag,cls,text)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(text!==undefined)e.textContent=String(text);return e;};
  const listeners=[];
  function listen(target,type,callback){target.addEventListener(type,callback);listeners.push(()=>target.removeEventListener(type,callback));}
  let opened=true,actor='',server=0,scene='',generation=0,serial=0,acceptedSerial=0,hintedRevision=-1,state=null,enrollment=null,person=null,catalog=null,busy=false,retryBody=null,notice='',failed=false,dialog='',selected=null,selectedSlot=null,wake=0,clockAt=0,clockTick=0;
  const profile=()=>host.BoxAPI?.getProfile?.()||root.BoxAPI?.getProfile?.();
  const request=(path,options={})=>(host.BoxAPI||root.BoxAPI).request(path,{...options,adoptProfile:false});
  const same=()=>opened&&String(profile()?.account||'')===actor&&profile()?.server===server&&profile()?.scene===scene;
  const pendingUpdate=()=>hintedRevision>(state?.revision??-1);
  const syncNotice='昆塔状态正在同步，请重新读取';
  const time=()=>clockAt+Math.max(0,performance.now()-clockTick);
  function uuid(){if(root.crypto?.randomUUID)return root.crypto.randomUUID();if(root.crypto?.getRandomValues){const bytes=new Uint8Array(16);root.crypto.getRandomValues(bytes);return Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');}throw Error('浏览器无法生成操作编号，请使用 HTTPS 重新打开游戏');}
  function button(text,fn,cls='ak-button',disabled=false){const b=node('button',cls,text);b.type='button';b.disabled=disabled||busy;const token=generation;b.addEventListener('click',()=>{if(token===generation&&same()&&!b.disabled&&app.contains(b))fn();});return b;}
  function stop(){opened=false;bands?.release();generation++;clearTimeout(wake);wake=0;listeners.splice(0).forEach(off=>off());busy=false;state=null;person=null;retryBody=null;hintedRevision=-1;app.replaceChildren();}
  function adopt(data){
    if(!same()||!data||!Number.isFinite(data.serverTime))throw Error('昆塔资料无法核对，请重新读取');
    const next=data.kunta;if(next!==null&&(!root.BoxKuntaCard.validate(next)||String(next.account)!==actor))throw Error('昆塔资料不属于当前账号');
    if((next?.revision??-1)<hintedRevision||state&&(!next||next.revision<state.revision))return false;
    state=next;bands?.receive(data);pencil?.receive(data);enrollment=data.enrollment||null;clockAt=data.serverTime;clockTick=performance.now();return true;
  }
  async function refresh(){
    if(!same()||busy||retryBody)return false;const token=generation;busy=true;render();
    // Coalesce in-flight hints into one follow-up read. A still-stale second
    // reply keeps the revision floor and exposes reload instead of polling.
    try{for(let attempt=0;attempt<2;attempt++){
      const order=++serial;
      try{const data=await request('/api/kunta');if(token!==generation||!same()||order<acceptedSerial)return false;adopt(data);acceptedSerial=order;if(!pendingUpdate()){if(failed)notice='';failed=false;return true;}notice=syncNotice;failed=true;}
      catch(error){if(token!==generation||!same())return false;notice=error.message||'读取失败，请重试';failed=true;if(!pendingUpdate())return false;}
    }return false;}
    finally{if(token===generation&&same()){busy=false;render();showLessonPanel();}}
  }
  async function action(body){
    const pencilOrder=body.action==='buyPencil'||body.action==='checkPencil';
    const orderAction=pencilOrder||body.action==='buyBands'||body.action==='checkBands';
    const purchase=pencilOrder?pencil:bands;
    if(!same()||busy)return false;const token=generation,order=++serial;busy=true;notice='';render();
    try{const data=await request('/api/kunta/action',{method:'POST',body});if(token!==generation||!same())return false;if(orderAction&&!purchase?.verify(data,body))throw Error('购买回执无法核对');if(body.action==='craftWeapon'){
      const r=data.crafted,recipe=catalog.relics.weaponRecipes.find(x=>x.itemId===body.itemId);
      if(!recipe||!r||r.itemId!==body.itemId||r.scene!==scene||r.server!==server||
         r.reforged!==(body.instanceId!==null)||r.reforged&&r.instanceId!==body.instanceId||
         JSON.stringify(r.costs)!==JSON.stringify(recipe.costs)||!data.kunta?.forgedWeapons?.includes(body.itemId)||
         !data.kunta.bag.some(i=>i.instanceId===r.instanceId&&i.itemId===body.itemId))throw Error('没有收到武器合成回执，请重试');
      confirmRelic='';
    }
    if(body.action==='craftRelic'&&(!data.crafted||data.crafted.itemId!==body.itemId||!data.kunta?.bag?.some(i=>i.instanceId===data.crafted.instanceId&&i.itemId===body.itemId)))throw Error('没有收到法宝回执，请重试');if(['exchangeSupply','switchCard','claimEnvoyCard','claimPillow'].includes(body.action)){
      const r=data.supply;
      if(!r||r.action!==body.action||r.itemId!==body.itemId||!data.kunta?.supplies)throw Error('没有收到补给回执，请重试');
      if(body.action==='claimPillow'){
        const gift=data.kunta.pillow;
        if(!gift||gift.itemId!==r.itemId||r.spent!==0||r.left!==5||!Number.isSafeInteger(r.claimedAt)||
           r.scene!==body.scene||gift.scene!==r.scene||gift.claimedAt!==r.claimedAt||
           !Number.isSafeInteger(gift.left)||gift.left<0||gift.left>5||!data.replayed&&gift.left!==5||
           (data.kunta.dojo?.tonics?.find(t=>t.itemId===r.itemId)?.quantity??0)!==gift.left)
          throw Error('没有收到塑型枕领取记录，请重试');
      }
      if(body.action==='claimEnvoyCard'){
        const record=data.kunta.envoyCard?.claimed;
        if(!record||record.itemId!==body.itemId||record.claimedAt!==r.claimedAt||!Number.isSafeInteger(r.claimedAt)||
           r.spent!==0||r.left!==record.left||!Number.isSafeInteger(r.left)||r.left<1||r.left>100)
          throw Error('没有收到密使经验卡记录，请重试');
      }
      redeem='';
    }
    const updated=adopt(data);
    if(orderAction){acceptedSerial=order;failed=false;notice='';purchase.done(data,updated);return true;}
    if(updated&&data.supply?.tonic&&String(data.profile?.account)===actor)host.BoxAPI?.adopt?.(data.profile);
    acceptedSerial=order;retryBody=null;failed=false;notice=data.message||'已保存';return true;}
    catch(error){if(token!==generation||!same())return false;if(orderAction){notice='';failed=false;purchase.fail(error,body);return false;}notice=error.message||'操作未完成';retryBody=!error.status||error.status>=500?body:null;failed=true;return false;}
    finally{if(orderAction)purchase?.release?.();if(token===generation&&same()){busy=false;if(!retryBody&&pendingUpdate())refresh();else render();}}
  }
  function mutate(name,extra={}){if(retryBody||pendingUpdate()||!same())return false;try{return action({action:name,...extra,...(['enroll','equip','unequip','startPractice'].includes(name)?{expectedRevision:state?.revision||0}:{}),requestId:uuid()});}catch(error){notice=error.message;failed=true;render();return false;}}
  function navigate(scene,view='kunta'){if(busy||retryBody)return;host.postMessage({type:'box-world:yinwei-mission-nav',scene,view,combatMode:'kunta'},root.location.origin);}
  function page(view){if(busy||retryBody)return;root.location.replace('index.html?view='+view);}
  function close(){if(busy)return;host.postMessage({type:'box-world-close-game'},root.location.origin);stop();}
  function openBag(slot=null){selectedSlot=slot;dialog='bag';selected=null;render();}
  function dialogBox(title){const mask=node('div','ak-mask'),panel=node('section','ak-dialog');panel.setAttribute('role','dialog');panel.setAttribute('aria-modal','true');panel.setAttribute('aria-label',title);panel.append(node('h2','',title),button('×',()=>{dialog='';render();},'ak-dialog-close',!!retryBody));mask.append(panel);app.append(mask);return panel;}
  function bag(){
    const panel=dialogBox(bookView?'隐卫装备':'昆塔背包'),grid=node('div','ak-bag-grid');
    const onlyEnvoy=bookView&&memberOnly&&state.bag.some(item=>item.instanceId===selected&&item.memberOnly);
    const allowed=state.bag.filter(item=>(!onlyEnvoy||item.memberOnly)&&
      (selectedSlot===null||item.type===(typeof selectedSlot==='number'?'auxiliary':selectedSlot)));
    if(!selected&&allowed[0])selected=allowed[0].instanceId;
    for(const item of allowed){const b=button('',()=>{selected=item.instanceId;render();},'ak-bag-item',!!retryBody);b.dataset.instanceId=item.instanceId;b.setAttribute('aria-pressed',String(selected===item.instanceId));b.append(root.BoxKuntaCard.icon(item),node('span','',item.name));if(item.equippedSlot!==null&&item.equippedSlot!==undefined)b.append(node('small','','已装备'));grid.append(b);}panel.append(grid);
    const item=allowed.find(row=>row.instanceId===selected),detail=node('div','ak-detail');
    if(item){detail.append(node('b','',item.name+' · Lv'+item.levelReq+(item.maxDurability?'　耐久 '+item.durability+'/'+item.maxDurability:'')+(item.attribute?' · '+item.attribute+'属性':'')+(state.level<item.levelReq?'（等级不足）':'')));const bonus=Object.entries(item.bonuses||{}).filter(([,v])=>v>0).map(([key,value])=>({stamina:'体力',strength:'力量',agility:'敏捷'}[key]||key)+' +'+value).join('　');if(bookView&&item.description&&item.type!=='mask')detail.append(node('p','',item.description));detail.append(node('p','',bonus||'基础修炼武器'),node('p','',item.equippedSlot!==null&&item.equippedSlot!==undefined?(item.type==='mask'?'卸下面具会恢复原来的昆塔形象。':'当前已装备，可先卸下后换位置。'):(item.durability===0?'耐久已耗尽，请到使命之塔找小强修复。':item.memberOnly?'密使专享掉落，体验到期后仍可佩戴。':item.type==='mask'?'戴上会替换当前面具，不影响盒帽。':'选择下面的位置穿戴。')));
      const controls=node('div','ak-equip-options');if(item.equippedSlot!==null&&item.equippedSlot!==undefined)controls.append(button('卸下',()=>mutate('unequip',{slot:item.equippedSlot}),'ak-button',state.busy||!!retryBody||pendingUpdate()));
      else {const slots=item.type==='auxiliary'?state.slots.filter(s=>s.unlocked).map(s=>s.index):[item.type];for(const slot of slots){if(selectedSlot!==null&&slot!==selectedSlot)continue;controls.append(button(slot==='weapon'?'装备主武器':slot==='talisman'?'装备主法宝':slot==='mask'?'戴上面具':'辅助位 '+(slot+1),()=>mutate('equip',{instanceId:item.instanceId,slot}),'ak-button primary',state.busy||!!retryBody||pendingUpdate()||item.durability===0||state.level<item.levelReq));}}detail.append(controls);
    }else detail.append(node('p','ak-empty','背包中暂无这一类装备。完成修炼可以获得新装备。'));
    if(selectedSlot!==null){const worn=typeof selectedSlot==='string'?state.loadout[selectedSlot]:state.loadout.auxiliary[selectedSlot];if(worn&&!item)detail.append(button('卸下 '+worn.name,()=>mutate('unequip',{slot:selectedSlot}),'ak-button',state.busy||!!retryBody||pendingUpdate()));}
    panel.append(detail);
  }
  function practice(){
    const panel=dialogBox('道场修炼'),b=state.practice;
    const cost=Number.isSafeInteger(catalog?.rules?.combatEnergy)?catalog.rules.combatEnergy:5;
    if(!b){panel.append(node('p','','每次修炼消耗 '+cost+' 点精力。使用当前装备与修炼木偶对战。至少使用一次武器攻击并获胜，才计入合格胜利。每天前 5 场合格胜利各可获得 25 点昆塔经验。'+(state.nextLevelXp===null?'已达最高等级，不再增加经验。':'今日还能获得经验 '+state.practiceProgress.xpWinsRemaining+' 次。')));panel.append(button('开始修炼',()=>mutate('startPractice'),'ak-button primary',state.busy||!!retryBody||pendingUpdate()));return;}
    const arena=node('div','ak-arena');for(const [isMe,name,hp,max] of [[true,person?.name||'我的昆塔',b.playerHp,b.playerMaxHp],[false,b.enemyName||'修炼木偶',b.enemyHp,b.enemyMaxHp]]){const f=node('div','ak-fighter');f.append(node('b','',name));if(isMe){const c=node('canvas');c.width=120;c.height=152;f.append(c);if(!root.BoxKuntaCard.paintMask?.(c,b.combat?.equipment?.mask??state.loadout?.mask,b.combat?.capMask))root.BoxKuntaAppearance?.draw(c,state.avatar||person?.kuntaAppearance);}else {const img=node('img');img.src='/legacy/map/npc/ironGuard.png';img.alt=name;f.append(img);}const track=node('div','ak-hp'),fill=node('i');fill.style.width=Math.max(0,Math.min(100,hp/max*100))+'%';track.append(fill);f.append(track,node('span','',hp+' / '+max));arena.append(f);if(isMe)arena.append(node('b','','VS'));}panel.append(arena);
    const log=node('div','ak-log');for(const line of b.log||[])log.append(node('p','',line));panel.append(log);const controls=node('div','ak-controls');
    if(b.status==='active'){
      const waiting=b.nextTurnAt>time(),blocked=!!retryBody||pendingUpdate(),turn=move=>mutate('turn',{battleId:b.id,turn:b.turn,move});controls.append(button('武器攻击',()=>turn('attack'),'ak-button primary',waiting||blocked),button('格挡',()=>turn('defend'),'ak-button',waiting||blocked),button('凝神',()=>turn('focus'),'ak-button',waiting||blocked||b.focusUsed),button('结束修炼',()=>mutate('abandon',{battleId:b.id}),'ak-button',blocked));
      if(waiting)wake=setTimeout(()=>{wake=0;if(same())render();},Math.min(10000,Math.max(20,b.nextTurnAt-time()+20)));
    }else {panel.append(node('p','ak-result',b.status==='won'?'修炼胜利':b.status==='lost'?'本场落败':'本场修炼已结束'));const receipt=b.receipt;if(receipt)panel.append(node('p','ak-result','获得经验 '+(receipt.xpAdded||0)+(receipt.itemsGranted?.length?' · 获得 '+receipt.itemsGranted.map(item=>item.name).join('、'):'')));
      if(b.status==='won'&&receipt?.xpAdded===0){let reason='';if(receipt.qualified===false)reason='本场未使用武器攻击，不计入合格胜利，也不获得经验或首胜装备。';else if(receipt.qualified===true){if(b.growth?.xpQuotaUsed===false)reason='今日经验次数已用完，本场不再增加经验。首胜装备按终身合格胜利次数计算。';else if(state.nextLevelXp===null)reason='已达最高等级，本场不再增加经验。';}if(reason)panel.append(node('p','ak-result',reason));}
      controls.append(node('span','','消耗 '+cost+' 点精力'),button('再练一次',()=>mutate('startPractice'),'ak-button primary',state.busy||!!retryBody||pendingUpdate()),button('查看装备',()=>openBag(),'ak-button',!!retryBody));}panel.append(controls);
  }
  function rules(){const panel=dialogBox('修炼说明'),copy=node('div','ak-rule-copy');const lines=['昆塔的装备和经验按账号保存。主武器、主法宝、面具和十二个辅助位分别穿戴，已锁定的辅助位升级后开放。','修炼中至少使用一次武器攻击并获胜，才计入合格胜利。每天前 5 场合格胜利各可获得 25 点昆塔经验，达到最高等级后不再增加经验。终身前三次合格胜利分别获得体力护符、修炼竹剑和敏捷护符。','昆塔等级与公民等级、使命章节等级分别成长。进行修炼或等待好友挑战时不能换装备。好友对战采用接受时双方的装备，不发经验或物品。','完成隐卫使命的前三节可以获得密令，另有女巫扫把、密道徽章和盒币。请在使命书中完成对应小节，装备会放入昆塔背包。','实际修炼与使命之塔每次消耗5点精力，3分钟恢复1点。可以在隐卫道场点太极鼓查看训练和使用药水。','本玩法的成长曲线、物品属性和槽位开放等级采用本地重建规则，原视频未展示完整公式。'];for(const text of lines)copy.append(node('p','',text));if(catalog?.rules)copy.append(node('p','','辅助位开放等级：'+(catalog.rules.slotUnlockLevels||[1,1,8,10,12,14,16,18,20,22,24,26]).join('、')));panel.append(copy);}
  // 05:10 in episode 2 is the red bag, not the public name card.
  // Both views share the same authenticated Kunta read, mutation and retry path.
  let bookView=root.location.search==='?view=bag',category='all',memberOnly=false,leaf=0,resource=null;
  // A lesson may open a specific panel once; never repeat an action on a refresh.
  let lessonPanel=root.location.hash;
  function showLessonPanel(){
    if(!lessonPanel||!state||dialog||locked()||failed)return;
    const to=lessonPanel;
    lessonPanel='';
    if(to==='#forge'&&bookView)startForge();
    if(bookView&&to.startsWith('#weapon-')){
      const entry=catalog?.relics?.weaponRecipes?.find(r=>'#'+r.medal===to);
      if(entry)openWeapon(entry.itemId);
    }
    const material=/^#forge-(640000(?:0[3-9]|10))$/.exec(to);
    if(material&&bookView&&relicStock(material[1])>0)startForge(material[1]);
    if(to==='#envoy-card'&&bookView)openSupply(4);
    if(to==='#pillow'&&bookView)openSupply(5);
    if(to==='#practice'&&!bookView&&scene==='meditationRoom'){
      dialog='practice';render();
    }
  }
  const locked=()=>busy||!!retryBody||pendingUpdate();
  const picture=(src,name)=>{const img=node('img');img.alt=name;img.src=src;img.draggable=false;return img;};
  // The old item directory names the ten materials, but not the prices or
  // recipes. Only the server-projected balance is spendable. Album entries stay lit.
  let shelf=0,formula=null,confirmRelic='';
  const shopWindow={
    host,app,profile,node,button,same,locked,render,refresh,navigate,uuid,
    submit(body){confirmRelic='';return action(body);},
    get context(){return {owner:actor,scene,server};},
    get state(){return state;},get catalog(){return catalog;},
    get formula(){return formula;},get weapon(){return shelf===-1;},
    get busy(){return busy;}
  };
  const bands=root.BoxKuntaBands?.(shopWindow);
  const pencil=root.BoxKuntaPencil?.(shopWindow,id=>{
    if(locked())return;
    selectedSlot=null;selected=id;memberOnly=false;category='gear';
    leaf=Math.max(0,Math.floor(bagContents().findIndex(i=>i.instanceId===id)/20));
    dialog='bag';notice=confirmRelic=redeem='';render();
    [...app.querySelectorAll('.ak-bag-item')].find(b=>b.dataset.instanceId===id)?.scrollIntoView?.({block:'nearest'});
  },id=>{
    if(locked())return;
    const book=catalog.relics,recipe=book.recipes.find(r=>r.itemId===id);
    shelf=book.groups.indexOf(recipe.group);formula=id;
    dialog='forge';notice=confirmRelic=redeem='';render();
  });
  const relicStock=id=>Number.isSafeInteger(state.relicStock?.[id])?state.relicStock[id]:0;
  function materialImage(id){
    if(['64000001','64000002'].includes(id))return 'assets/dojo-'+(id==='64000001'?'bands':'mud')+'.svg';
    if(!/^(?:640000(?:0[3-9]|10)|610200(?:02|44))$/.test(id))return '';
    return 'assets/relics/'+id+'.svg';
  }
  function startForge(id){
    const book=catalog?.relics;
    if(locked())return;
    if(!book?.recipes?.length||!state.relicStock){notice='配方还未读到，请重新打开隐卫背包。';failed=true;render();return;}
    const candidates=id?book.recipes.filter(r=>r.costs.some(([key])=>key===id)):[];
    const missing=candidates.filter(r=>!state.bag.some(i=>i.itemId===r.itemId));
    const lowEnough=r=>catalog.items.find(i=>i.itemId===r.itemId)?.levelReq<=state.level;
    const next=missing.find(r=>lowEnough(r)&&r.costs.every(([key,n])=>relicStock(key)>=n))||
      missing.find(lowEnough)||missing[0]||candidates[0];
    shelf=next?book.groups.indexOf(next.group):0;
    formula=next?.itemId||null;dialog='forge';notice='';confirmRelic='';render();
  }
  function openWeapon(id){
    if(locked()||!catalog?.relics?.weaponRecipes?.length||!state?.relicStock)return;
    shelf=-1;formula=id;dialog='forge';notice=confirmRelic='';render();
  }
  function weaponWall(){
    if(!same()||locked()||dialog!=='forge'||!bookView)return;
    host.postMessage({type:'box-world:journey-go',rule:'weapon-wall',destination:'weapon',
      target:{account:actor,scene,server}},root.location.origin);
  }
  function forge(){
    const weapons=shelf===-1;
    const panel=dialogBox(weapons?'隐卫装备合成 · 武器':'隐卫法宝合成'),book=catalog.relics;
    panel.className+=' ak-forge';
    const tabs=node('nav','ak-shelves'),bench=node('div','ak-bench'),left=node('div','ak-patterns'),right=node('article','ak-recipe');
    const recipes=weapons?book.weaponRecipes:book.recipes.filter(r=>r.group===book.groups[shelf]);
    const find=id=>catalog.items.find(i=>i.itemId===id);
    const own=id=>state.bag.find(i=>i.itemId===id);
    const finished=id=>weapons?state.forgedWeapons?.includes(id)&&own(id):own(id);
    if(!recipes.some(r=>r.itemId===formula))formula=recipes[0].itemId;
    book.groups.forEach((name,i)=>{
      const tab=button(name,()=>{shelf=i;formula=null;notice=confirmRelic='';render();},'ak-shelf',locked());
      tab.setAttribute('aria-pressed',String(i===shelf));tabs.append(tab);
    });
    if(book.weaponRecipes?.length){
      const tab=button('武器勋章',()=>openWeapon(null),'ak-shelf ak-weapon-shelf',locked());
      tab.setAttribute('aria-pressed',String(weapons));tabs.append(tab);
    }
    const owned=book.recipes.filter(r=>own(r.itemId)).length;
    tabs.append(node('b','',weapons?'已合成 '+recipes.filter(r=>finished(r.itemId)).length+'/'+recipes.length:'已集齐 '+owned+'/'+book.recipes.length));
    for(const r of recipes){
      const item=find(r.itemId),made=finished(r.itemId),ready=!made&&state.level>=item.levelReq&&r.costs.every(([key,n])=>relicStock(key)>=n);
      const b=button('',()=>{formula=r.itemId;notice=confirmRelic='';render();},'ak-pattern',locked());
      b.title=item.name+(made?' · 已拥有':ready?' · 可合成':'');
      b.setAttribute('aria-pressed',String(formula===r.itemId));b.setAttribute('aria-label','配方：'+item.name);
      b.append(root.BoxKuntaCard.icon(item),node('span','',item.name));
      if(made||ready)b.append(node('i',made?'made':'ready',made?'✓':'可'));
      left.append(b);
    }
    const item=find(formula),made=finished(formula),held=own(formula),recipe=recipes.find(r=>r.itemId===formula),title=node('header','ak-relic-heading');
    title.append(root.BoxKuntaCard.icon(item),node('strong','',item.name),node('b','',(item.type==='weapon'?'主武器':item.type==='auxiliary'?'辅助法宝':'主法宝')+' · Lv'+item.levelReq));
    const effects=Object.entries(item.bonuses).filter(([,n])=>n>0).map(([k,n])=>({stamina:'体力',strength:'力量',agility:'敏捷'}[k]+' +'+n)).join('　');
    right.append(title,node('div','ak-buffs',effects),node('p','ak-story',weapons?(made?'已合成，打开荣誉墙查看武器勋章。':held?'已有这件装备。重铸保留原来的星级、耐久和穿戴，只记一次合成。':'合成后装备收入背包，并可领取对应武器勋章。'):item.description));
    let enough=true;
    for(const [id,n] of recipe.costs){
      const mat=book.materials.find(m=>m.itemId===id),num=relicStock(id);
      const line=node('div','ak-cost'+(num<n&&!made?' short':''));
      line.append(picture(materialImage(id),mat.name),node('b','',mat.name+'　'+num+' / '+n),node('small','',mat.source));
      if(id==='64000001'&&!made&&num<n)bands?.row(line,n,num);
      enough=enough&&num>=n;right.append(line);
    }
    const controls=node('div','ak-make');
    if(made)controls.append(button('查看装备',()=>{selectedSlot=null;selected=made.instanceId;dialog='bag';notice=confirmRelic='';render();},'ak-button primary',locked()));
    else if(state.busy||item.levelReq>state.level||!enough)controls.append(node('b','',state.busy?'请先结束战斗':item.levelReq>state.level?'昆塔等级不足':'还需要收集材料'));
    else if(confirmRelic===formula){
      controls.append(button('取消',()=>{confirmRelic='';render();},'ak-button',locked()),
        button(weapons&&held?'确认扣料重铸':'确认扣料合成',()=>mutate(weapons?'craftWeapon':'craftRelic',{
          itemId:formula,scene,server,expectedRevision:state.revision,...(weapons?{instanceId:held?.instanceId??null,confirmed:true}:{})
        }),'ak-button primary',locked()));
    }else controls.append(button(weapons?(held?'重铸武器':'合成武器'):'合成法宝',()=>{confirmRelic=formula;notice='';render();},'ak-button primary',locked()));
    if(weapons&&confirmRelic!==formula)controls.append(button('查看武器勋章',weaponWall,'ak-button',locked()));
    if(!made&&confirmRelic!==formula&&pencil?.enabled&&formula===pencil.id)
      controls.append(button(pencil.pending?'核对购笔':'密令直购',()=>openSupply(6),'ak-button ak-pencil-link',locked()));
    right.append(controls);bench.append(left,right);panel.append(tabs,bench);bands?.footer(panel);
    panel.append(node('p','ak-relic-tip',weapons?'本地重温 · 旧配方的合成也算。任务、掉落或兑换的装备可按相同用料重铸一次。':'本地复原配方 · 每种合成一次，消耗材料，不消耗图鉴藏品。数量为持有 / 需要。'));
  }
  function switchBook(next){
    if(locked())return;
    dialog='';notice='';bookView=next;selected=null;selectedSlot=null;resource=null;render();
  }
  function characterCard(){
    const right=node('div','social-card-kunta');
    root.BoxKuntaCard.render(right,state,state?.avatar||person?.kuntaAppearance,{
      disabled:locked(),onDuel:()=>{if(state&&!locked())navigate('meditationRoom','duels');},
      onSlot:slot=>{
        if(!state)return;
        if(typeof slot==='number'&&!state.slots[slot].unlocked){
          notice='昆塔 Lv'+state.slots[slot].unlockLevel+' 开放这个辅助位';render();return;
        }
        openBag(slot);
      }
    });
    return right;
  }
  function bagContents(){
    // Do not count general citizen inventory or partner equipment. Only the
    // server-projected consumables, stocks and individually owned gear appear.
    const entries=state.bag.map(item=>({...item,quantity:1}));
    const dojo=state.dojo;
    for(const [id,name] of [['bands','橡皮筋'],['mud','臭臭泥']]){
      const count=dojo?.[id];
      if(Number.isSafeInteger(count)&&count>0)entries.push({itemId:id,name,quantity:count,type:'material',art:'assets/dojo-'+id+'.svg'});
    }
    for(const mat of catalog?.relics?.materials||[]){
      if(['64000001','64000002'].includes(mat.itemId))continue;
      const count=relicStock(mat.itemId),art=materialImage(mat.itemId);
      if(count>0&&art)entries.push({...mat,type:'material',quantity:count,art});
    }
    if(Array.isArray(dojo?.tonics))for(const item of dojo.tonics){
      if(!Number.isSafeInteger(item?.quantity)||item.quantity<1||typeof item.name!=='string')continue;
      entries.push({...item,type:'tonic',art:tonicArt(item.itemId)});
    }
    return entries.filter(item=>(category==='all'||category===item.type||category==='gear'&&['talisman','auxiliary'].includes(item.type))&&(!memberOnly||item.memberOnly===true));
  }
  function bookItem(item){
    const b=button('',()=>{
      if(item.instanceId){selectedSlot=item.type==='mask'?'mask':null;selected=item.instanceId;dialog='bag';}
      else{resource=item.itemId;dialog='supply';}
      render();
    },'ak-pocket-cell occupied',locked());
    const label=item.name+' × '+item.quantity+(item.equippedSlot!=null?' · 已装备':'');
    b.setAttribute('aria-label',label);b.title=label;
    b.append(item.art?picture(item.art,item.name):root.BoxKuntaCard.icon(item),node('b','',item.quantity));
    if(item.equippedSlot!=null)b.append(node('i','','✓'));
    if(item.durability===0)b.append(node('i','','修'));
    return b;
  }
  function supplyDetail(){
    const item=bagContents().find(i=>i.itemId===resource);
    const panel=dialogBox(item?.name||'道场行囊');
    if(!item){panel.append(node('p','','物品数量发生了变化，请关闭后重看。'));return;}
    const details=node('div','ak-supply-detail'),tonic=item.type==='tonic';
    details.append(picture(item.art,item.name),node('p','',item.name+' × '+item.quantity));
    const copy=item.source?item.source+'。在法宝合成中消耗。':tonic?'每份恢复 '+item.energy+' 点精力，在自己的道场行囊中确认使用。':
      item.itemId==='mud'?'道场训练所得，解锁高级训练时需要。':'道场训练和闯塔可以收集橡皮筋。';
    if(item.source)details.append(node('p','',copy),button('法宝合成',()=>startForge(item.itemId),'ak-button primary',locked()));
    else details.append(node('p','',copy),button(tonic?'去道场行囊':'查看训练',()=>navigate('meditationRoom',tonic?'pack':'training'),'ak-button primary',locked()));
    panel.append(details);
  }
  let supplyPage=0,supplyId='',redeem='';
  function openSupply(tab=0){
    if(locked())return;
    if(!catalog?.supplies||!state.supplies){notice='未能读到补给目录，请重新打开隐卫背包。';failed=true;render();return;}
    supplyPage=tab===5&&state.pillow?5:tab===4&&state.envoyCard?4:pencil?.enabled&&(tab===6||pencil.pending)?6:0;supplyId=state.supplies.active?.itemId||'';dialog='supplies';notice=redeem='';render();
  }
  const symbols={xp:'经',drop:'宝',first:'先',crit:'暴',evade:'闪'};
  function tonicArt(id){
    if(id==='july-pillow')return 'assets/july-pillow.svg';
    return id==='60040005'?'assets/chapter-leaf-preview-v2.png':'/legacy/UI/item/medium-potion.svg';
  }
  function supplyIcon(o){
    if(o.energy){
      const im=picture(tonicArt(o.itemId),o.name);
      im.className='ak-remedy';return im;
    }
    const seal=node('span','ak-card-seal '+o.effect,symbols[o.effect]);
    if(o.factor>1)seal.append(node('b','','×'+o.factor));
    seal.setAttribute('aria-hidden','true');return seal;
  }
  function envoySupply(body,info,gift,item){
    const record=gift.claimed,left=state.supplies.stock[item.itemId]||0,blocked=locked()||state.busy;
    const on=state.supplies.active?.itemId===item.itemId;
    const help=node('section','ak-envoy-card');
    help.append(node('h3','','密使的隐卫礼物'),
      node('p','','免费体验期间，每个账号能领一张。领取后记得启用，换卡会保留剩余次数。'),
      node('p','','去盒子校园参加探险，有经验入账时翻倍。密使闯塔已经享受双倍经验，会保留这张卡。'));
    const line=record?'领取时共有 '+record.left+' 次，当前剩 '+left+' 次':
      !gift.available?'从「密使超能力」去车站或城东领免费体验。':
      left>=catalog.supplies.limit?'这张卡满了，先用掉一次再来领。':
      state.busy?'战斗中，请先结束当前对战。':
      redeem==='gift'?'确认领取吗？不会替换已启用的卡。':'本次免费，体验结束后也能用。';
    const controls=node('div','ak-make');
    info.append(supplyIcon(item),node('h3','',item.name),node('b','',record?'已领取':'免费领取 · 0 密令'),node('p','',line));
    if(record){
      if(left)controls.append(button(on?'暂停使用':'启用此卡',()=>mutate('switchCard',{
        itemId:item.itemId,scene,server,expectedRevision:state.revision}),'ak-button primary',blocked));
      controls.append(button('查看持卡',()=>{supplyPage=0;supplyId=item.itemId;notice=redeem='';render();},'ak-button',locked()));
    }else if(redeem==='gift'&&gift.available&&left<catalog.supplies.limit){
      controls.append(button('再想想',()=>{redeem='';render();},'ak-button',locked()),
        button('确定领取',()=>mutate('claimEnvoyCard',{itemId:item.itemId,scene,server,confirmed:true,expectedRevision:state.revision}),
        'ak-button primary',blocked));
    }else{
      controls.append(button('免费领卡',()=>{notice='';redeem='gift';render();},'ak-button primary',
        blocked||!gift.available||left>=catalog.supplies.limit));
    }
    info.append(controls);body.append(help,info);
  }
  function pillowSupply(body,info,gift){
    const names={'7':'干巴巴湿地','6':'吐哈拉沙漠','4':'巴拉布城东'};
    const here=gift.places.includes(scene)&&!profile().visitOwner&&profile().visitTeamId==null;
    const claimed=gift.claimedAt!==null,blocked=locked()||state.busy;
    const help=node('section','ak-envoy-card ak-pillow'),controls=node('div','ak-make');
    help.append(node('h3','','七月隐卫赠礼'),node('p','','原活动　7 月 5 日至 11 日'),
      node('p','','任选一处领 5 个，每个可恢复 20 点精力。'+(claimed?'本次在'+names[gift.scene]+'领取。':'点下方地点前往，到场后再确认。')));
    const map=node('nav','ak-pillow-stops');
    for(const place of gift.places){
      const current=here&&scene===place;
      const b=button(names[place],()=>{
        if(!same()||locked()||dialog!=='supplies'||supplyPage!==5||state.busy)return;
        host.postMessage({type:'box-world:journey-go',rule:'pillow',destination:place,
          target:{account:actor,server,scene}},root.location.origin);
      },'ak-button',blocked||current||redeem==='pillow');
      if(current)b.setAttribute('aria-current','location');
      map.append(b);
    }
    help.append(map);
    const note=claimed?gift.left?'回自己的道场打开行囊，确认后逐个使用。':'五个塑型枕都已用完。':
      state.busy?'请先结束当前对战。':!here?'还没到领取地点。':redeem==='pillow'?'确认在这里领取？三个地点共用一次。':'你在'+names[scene]+'，可以领取。';
    info.append(supplyIcon(gift),node('h3','',gift.name),node('b','',claimed?'已领取 · 剩余 '+gift.left+' 个':'免费领取 · 5 个'),node('p','',note));
    if(claimed){
      if(gift.left)controls.append(button('去道场行囊',()=>navigate('meditationRoom','pack'),'ak-button primary',blocked));
    }else if(redeem==='pillow'&&here){
      controls.append(button('再想想',()=>{redeem='';render();},'ak-button',locked()),
        button('确定领取',()=>mutate('claimPillow',{itemId:gift.itemId,scene,server,confirmed:true,expectedRevision:state.revision}),'ak-button primary',blocked));
    }else controls.append(button('领取塑型枕',()=>{notice='';redeem='pillow';render();},'ak-button primary',blocked||!here));
    info.append(controls);body.append(help,info);
  }
  function supplyBook(){
    const data=catalog.supplies,own=state.supplies,active=own.active;
    const panel=dialogBox('隐卫补给站'),nav=node('nav','ak-supply-tabs'),body=node('div','ak-supply-body'),list=node('div','ak-supply-list'),info=node('section','ak-supply-info');
    panel.className+=' ak-exchange';
    const held=o=>o.uses?(own.stock[o.itemId]||0):state.dojo.tonics.find(t=>t.itemId===o.itemId)?.quantity||0;
    const all=data.cards.concat(data.drinks);
    if(state.pillow?.left)all.push(state.pillow);
    if(supplyPage===6&&!pencil?.enabled)supplyPage=0;
    const rows=supplyPage===0?all.filter(o=>held(o)>0):supplyPage===1?data.cards.slice(0,12):supplyPage===2?data.cards.slice(12):data.drinks;
    if(!rows.some(o=>o.itemId===supplyId))supplyId=rows[0]?.itemId||'';
    const tabs=['我持有的','经验与掉落','对战加成','精力补给'];
    const gift=state.envoyCard,free=data.cards.find(o=>o.itemId===gift?.itemId);
    if(free)tabs.push('密使领卡');
    if(state.pillow)tabs[5]='七月赠礼';
    if(pencil?.enabled){tabs[6]='2B铅笔';nav.className+=' ak-with-pencil';}
    tabs.forEach((title,i)=>{
      const b=button(title,()=>{supplyId=notice=redeem='';supplyPage=i;render();},'ak-shelf',locked());
      b.setAttribute('aria-pressed',String(supplyPage===i));nav.append(b);
    });
    nav.append(node('strong','','密令 '+state.secretOrders));
    if(supplyPage===6)return pencil.shelf(panel,nav,body);
    panel.append(nav,body,node('p','ak-supply-active',supplyPage===5?
      '当前精力 '+state.dojo.energy+' / '+state.dojo.maxEnergy+'　·　回到道场后从行囊中使用，精力已满时不消耗。':active?'已启用：'+active.label+' · 剩余 '+active.left+' 次，换卡保留次数。':'尚未启用战斗卡 · 领取或兑换后需手动启用。'),
      node('p','ak-relic-tip',supplyPage===5?'本地重温 · 三个地点共领一次，活动结束后保留领取入口。':
        '本地规则 · 每次只能开一张，仅限闯塔和探险。效果触发才扣一次，已触发后退出也扣。'));
    if(supplyPage===5&&state.pillow)return pillowSupply(body,info,state.pillow);
    if(supplyPage===4&&free)return envoySupply(body,info,gift,free);
    const choose=(o)=>{supplyId=o.itemId;redeem=notice='';render();};
    for(const o of rows){
      const b=button('',()=>choose(o),'ak-supply-row',locked()),worn=o.itemId===active?.itemId;
      b.setAttribute('aria-label','查看'+o.name);b.setAttribute('aria-pressed',String(supplyId===o.itemId));
      b.append(supplyIcon(o),node('span','',o.name),node('small',worn?'worn':'',
        (worn?'启用中 · ':'')+(supplyPage?o.cost+' 密令':'剩 '+held(o)+(o.uses?' 次':' 份'))));
      list.append(b);
    }
    if(!rows.length){
      list.append(node('p','','还没有战斗卡或精力补给。'),button('看看战斗卡',()=>{supplyPage=1;render();},'ak-button',locked()));
      info.append(node('h3','','用密令兑换补给'),node('p','','在道场完成训练、挑战使命之塔，或完成第一章前三节，可以获得密令。'));
    }else{
      const item=rows.find(o=>o.itemId===supplyId),left=held(item),on=item.itemId===active?.itemId;
      info.append(supplyIcon(item),node('h3','',item.name),node('p','ak-supply-description',item.uses?item.description:'使用一份恢复 '+item.energy+' 点精力。精力上限 '+(state.dojo.maxEnergy??100)+' 点，满精力不会扣道具。'));
      info.append(node('b','',item.uses?'可用 '+left+' 次 / 最多 '+data.limit+' 次':'已持有 '+left+' 份'));
      const invoke=action=>mutate(action,{itemId:item.itemId,scene,server,expectedRevision:state.revision});
      const controls=node('div','ak-make'),blocked=locked()||state.busy,cap=item.uses&&left+item.uses>data.limit;
      if(redeem===item.itemId){
        controls.append(button('返回',()=>{redeem='';render();},'ak-button',locked()),
          button('确认扣 '+item.cost+' 密令',()=>invoke('exchangeSupply'),'ak-button primary',blocked||cap||state.secretOrders<item.cost));
      }else{
        if(item.uses&&left)controls.append(button(on?'暂停使用':'启用此卡',()=>invoke('switchCard'),'ak-button primary',blocked));
        if(!item.uses&&left)controls.append(button('去行囊',()=>navigate('meditationRoom','pack'),'ak-button primary',locked()));
        if(item.itemId!=='july-pillow')controls.append(button(cap?'已满':state.secretOrders<item.cost?'密令不足':item.cost+' 密令兑换',()=>{redeem=item.itemId;notice='';render();},
          'ak-button',blocked||cap||state.secretOrders<item.cost));
      }
      info.append(controls);
    }
    body.append(list,info);

  }
  function inventoryBook(){
    const book=node('section','ak-inventory'),card=characterCard(),combat=card.querySelector('.social-card-combat');
    book.setAttribute('aria-label','隐卫背包');
    const rings=node('div','ak-spine'),emblem=node('span','ak-emblem'),badge=node('canvas');
    for(let i=0;i<10;i++)rings.append(node('i'));
    badge.width=100;badge.height=92;badge.setAttribute('aria-hidden','true');
    if(!root.BoxKuntaCard.paintMask?.(badge,state.loadout?.mask,state.capMask))root.BoxKuntaAppearance?.draw(badge,state.avatar);emblem.append(badge);combat.append(emblem);
    book.append(rings,node('h2','ak-title','隐卫背包'),card);
    const liveCard=state.supplies?.active;
    const shop=button('补给站',openSupply,'ak-supply-link'+(liveCard?' active':''),locked());
    shop.title=liveCard?liveCard.label+' · 剩余 '+liveCard.left+' 次':'密令兑换精力道具和战斗卡';book.append(shop);
    if(pencil?.pending){shop.className+=' ak-order-waiting';shop.title='进入补给站，核对铅笔原单';}
    const meter=combat.querySelector('.kunta-xp');
    meter.title=state.nextLevelXp===null?'已达最高等级':'经验：'+state.xp+' / '+state.nextLevelXp;
    for(const [kind,label,value,art] of [['energy','精力',state.dojo?.energy,'dojo-energy.svg'],['orders','密令',state.secretOrders,'reward-green-preview-v2.png']]){
      const amount=Number.isSafeInteger(value)?value:'—',counter=node('span','ak-balance '+kind);
      counter.title=label+'：'+amount;counter.setAttribute('aria-label',counter.title);counter.append(picture('assets/'+art,label),node('b','',amount));combat.append(counter);
    }
    const tabs=node('div','ak-bag-tabs');
    for(const [key,label] of [[false,'全部'],[true,'密使']]){
      const tab=button(label,()=>{memberOnly=key;leaf=0;notice='';render();},'ak-bag-tab',locked());
      tab.setAttribute('aria-pressed',String(memberOnly===key));tabs.append(tab);
    }
    const left=node('div','ak-spurs left'),right=node('div','ak-spurs right');
    for(const [label,fn,kind] of [
      ['我的昆塔',()=>switchBook(false),'hammer'],['隐卫使命',()=>page('missions'),'mission'],
      ['训练和行囊',()=>navigate('meditationRoom','training'),'fire']
    ]){
      const b=button('',fn,'ak-spur '+kind,locked());b.title=label;b.setAttribute('aria-label',label);left.append(b);
    }
    for(const [key,label,art] of [
      ['all','所有物品','assets/kunta-equipment-v1/training-seal.svg'],['weapon','武器','assets/reward-wood-preview-v2.png'],
      ['gear','法宝和法具','assets/reward-badge-preview-v2.png'],['tonic','恢复精力','/legacy/UI/item/medium-potion.svg'],
      ['material','材料','assets/dojo-mud.svg'],['mask','面具','assets/kunta-equipment-v1/mask-guanhai.svg']
    ]){
      const b=button('',()=>{category=key;leaf=0;notice='';render();},'ak-spur '+key,locked());
      b.title=label;b.setAttribute('aria-label',label);b.setAttribute('aria-pressed',String(category===key));b.append(picture(art,label));right.append(b);
    }
    tabs.append(button('探险图鉴',()=>{if(!locked())root.location.replace('expedition.html?view=album');},'ak-bag-tab ak-album',locked()));
    tabs.append(button('法宝合成',()=>startForge(),'ak-bag-tab ak-craft',locked()));
    book.append(left,right,tabs);
    const items=bagContents(),pages=Math.max(1,Math.ceil(items.length/20)),grid=node('div','ak-pockets');
    leaf=Math.min(leaf,pages-1);
    for(let i=0;i<20;i++){
      const item=items[leaf*20+i];grid.append(item?bookItem(item):node('span','ak-pocket-cell empty'));
    }
    if(memberOnly&&!items.length&&(category==='mask'||category==='all'))
      book.append(node('p','ak-mask-tip','密使挑战黄巾怪有机会得到张飞面具。城东海报可领取密使体验，获得的面具在体验结束后仍可佩戴。'));
    if(category==='mask'&&!items.length&&!memberOnly)
      book.append(node('p','ak-mask-tip','挑战沙漠的张梁、金字塔的张角、白蚁窝的张宝，密使另有机会得张飞面具。大战华雄、使命之塔一二层首领、84 关探险和年兽也有面具。'));
    const footer=node('div','ak-page-turn');
    footer.append(button('上一页',()=>{leaf--;render();},'ak-prev',leaf===0||locked()),node('b','',(leaf+1)+'/'+pages),
      button('下一页',()=>{leaf++;render();},'ak-next',leaf===pages-1||locked()));
    book.append(grid,footer,button('去道场',()=>scene==='meditationRoom'&&(!profile().visitOwner||String(profile().visitOwner)===actor)&&!profile().visitTeamId?close():navigate('meditationRoom','room'),'ak-visit',locked()),
      button('关闭',close,'ak-book-close',!!retryBody));
    app.append(book);
  }
  function nameCard(){
    const book=node('section','social-card-book ak-book');book.setAttribute('aria-label','我的昆塔名片');book.append(node('div','social-card-binding-art'),node('div','social-card-title-cover'),node('h2','social-card-title',(person?.name||profile()?.name||'盒子')+' 的名片'),button('关闭',close,'social-card-close'));
    const photo=node('div','social-card-photo ak-photo'),canvas=node('canvas');canvas.width=165;canvas.height=139;photo.append(canvas);if(!root.BoxKuntaCard.paintMask?.(canvas,state?.loadout?.mask,state?.capMask)&&!root.BoxKuntaAppearance?.draw(canvas,state?.avatar||person?.kuntaAppearance))photo.append(node('div','ak-photo-placeholder','?'));book.append(photo,node('div','social-card-name',person?.name||profile()?.name||''));const bio=node('div','ak-bio');bio.append(node('div','','盒号：'+actor),node('div','','公民：Lv'+(person?.progress?.level??'—')+'　荣誉：'+(person?.progress?.honor??'—')),node('div','','昆塔：'+(state?'Lv'+state.level:'尚未登记')));book.append(bio);
    const journey=node('div','ak-journey');journey.append(node('p','','合格胜利：'+(state?.practiceProgress?.qualifiedWins??'—')+' 次'),node('p','','今日可获经验：'+(state?.nextLevelXp===null?'已达最高等级':(state?.practiceProgress?.xpWinsRemaining??'—')+' 次')));if(state)journey.append(node('p','',state.nextLevelXp===null?'已达最高等级':'经验：'+state.xp+' / '+state.nextLevelXp));journey.append(node('p','',state?'密令：'+(state.secretOrders??0)+'　精力：'+(state.dojo?.energy??'—')+' / 100':'点击右页装备格查看或换装。'));book.append(journey);
    book.append(characterCard());
    if(!state){const enroll=node('div','ak-enroll');enroll.append(node('p','','成为隐卫后领取修炼木剑和修炼符，开始装备与修炼。'));if(enrollment?.eligible)enroll.append(button('成为隐卫',()=>mutate('enroll'),'ak-button primary',!!retryBody||pendingUpdate()));else enroll.append(button(scene==='midao'?'与守卫交谈':'前往密道',()=>scene==='midao'?page('missions'):navigate('midao'),'ak-button primary',!!retryBody));book.append(enroll);}
    const controls=node('div','ak-actions');controls.append(button('昆塔背包',()=>switchBook(true),'ak-button primary',!state||!!retryBody),button('道场修炼',()=>{if(scene!=='meditationRoom')navigate('meditationRoom');else {dialog='practice';render();}},'ak-button',!state||!!retryBody),button('好友对战',()=>navigate('meditationRoom','duels'),'ak-button',!state||!!retryBody),button('隐卫使命',()=>page('missions'),'ak-button',!!retryBody),button('私人演练',()=>page('private'),'ak-button',!!retryBody),button('修炼说明',()=>{dialog='rules';render();},'ak-button'));book.append(controls);app.append(book);
  }
  function render(){
    clearTimeout(wake);wake=0;if(!same())return;app.replaceChildren();
    if(bookView&&state)inventoryBook();
    else if(bookView&&busy&&!state)app.append(node('div','ak-reading','正在打开隐卫背包…'));
    else nameCard();
    if(state&&dialog==='supply')supplyDetail();
    if(state&&dialog==='supplies')supplyBook();
    if(state&&dialog==='forge')forge();
    if(state&&dialog==='bag')bag();if(state&&dialog==='practice')practice();if(dialog==='rules')rules();const status=node('p','ak-status'+(dialog?' over':'')+(failed?' error':''),notice);status.setAttribute('role','status');app.append(status);
    if(retryBody){const retry=button('重试刚才的操作',()=>action(retryBody),'ak-button primary');retry.style.cssText='position:absolute;bottom:10px;left:425px;z-index:20';app.append(retry);}else if(failed){const reload=button('重新读取',refresh,'ak-button');reload.style.cssText='position:absolute;bottom:5px;left:460px;z-index:20';app.append(reload);}
    if(state&&dialog==='forge')bands?.overlay();
    if(state&&dialog==='supplies'&&supplyPage===6)pencil?.overlay();
  }
  async function boot(){
    try{if(!profile()?.account)await root.BoxAPI.requireSession();const p=profile();actor=String(p.account);server=p.server;scene=p.scene;render();const token=generation;const results=await Promise.allSettled([request('/api/players/'+encodeURIComponent(actor)+'/public'),request('/api/kunta/catalog')]);if(token!==generation||!same())return;const user=results[0].status==='fulfilled'?results[0].value.user:null;if(user?.account===actor)person=user;if(results[1].status==='fulfilled')catalog=results[1].value;await refresh();}
    catch(error){notice=error.message||'昆塔暂时无法打开';failed=true;if(actor)render();else app.append(node('p','',notice));}
  }
  for(const name of ['box:logout','pagehide'])listen(host,name,stop);if(host!==root)listen(root,'pagehide',stop);
  listen(host,'box:profile',()=>{if(actor&&!same())stop();});listen(host,'box:scenechanged',event=>{const next=event.detail?.id||event.detail?.scene;if(actor&&(!same()||next&&next!==scene))stop();});
  listen(host,'box:kunta-updated',event=>{const hint=event.detail;if(!same()||String(hint?.account)!==actor||!Number.isSafeInteger(hint.revision)||hint.revision<0||hint.revision<=Math.max(hintedRevision,state?.revision??-1))return;hintedRevision=hint.revision;if(!busy&&!retryBody)refresh();});listen(root,'keydown',e=>{if(e.key==='Escape'&&!busy&&!retryBody){e.preventDefault();if(bands?.dismiss()||pencil?.dismiss())return;if(dialog){dialog='';render();}else close();}});
  root.BoxAuthKunta={refresh,close:stop,get state(){return state;}};boot();
})(window);

