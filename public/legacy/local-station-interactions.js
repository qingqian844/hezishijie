/* Original itemList verbs/materials; placement, art and numerical rules are local. */
(function(root){
  'use strict';
  if(root.BoxStationInteractions)return;
  // Map details already painted in the supplied backgrounds. The rectangle
  // is a click target centred on the object, NOT its avatar destination.
  const fieldActions={
    entertain:['娱乐','71000010','初级黑水晶'],
    admire:['观赏','71000009','初级白水晶'],
    clean:['清理','71000013','粗糙糯米'],
    pick:['采摘','71000015','嫩树叶'],
    trim:['修剪','71000011','三叶草'],
    study:['研究','71000020','幽幽伞'],
    inspect:['查看','71000016','残缺蜘蛛脚'],
    search:['翻找','71000008','彩色玻璃(碎)'],
    repair:['修理','71000017','丫丫棍'],
    tease:['逗一下','71000012','劣等药材'],
    bless:['祝福','71000022','小菇灯笼']
  };
  // 交接包 itemList.xml 给出了动作和材料。选址与数量沿用本机场景互动规则。
  const prompts=new Map([
    ['island-dodo','不必先复活渡渡鸟。逗鸟不消耗药水和汪汪鱼，不计复活分。'],
    ['cottage-lamp','不必先刻灯或参加幽灵派对。祝福不计亮灯进度。'],
    // 盒报 91 记载了物件与材料，以下动作和摆放是本机安排。
    ['pyramid-mini','本机动作 · 观赏小金字塔。点塔身仍能玩赛特的魔球。'],
    ['pyramid-sphinx','本机借右侧石像示意。选「查看」，室外金字塔石像仍可「研究」。'],
    ['square-fountain','本机动作 · 观赏喷水池，和观赏小金字塔分别计时。'],
    ['beach-palm','本机动作 · 修理椰子树的支架。'],
    ['wetland-canopy','本机安排 · 在树屋外选修剪或采摘。两项分别计时，点门仍能进屋。']
  ]);
  const fieldSites=[
    ['5','village-balloons','彩色气球',94,311,[49,283,76,107],['admire']],
    ['5','village-house','南瓜屋',269,424,[275,337,90,100],['clean']],
    ['6','desert-cactus','仙人掌',716,329,[795,195,58,108],['pick','trim']],
    ['6','desert-pyramid','金字塔石像',522,250,[536,177,62,95],['study']],
    ['7','wetland-flower','野花',745,425,[811,456,48,46],['pick','trim']],
    ['10','dream-coin','银币',821,305,[871,318,56,54],['inspect']],
    ['ballRoom','dance-coral','红珊瑚',876,257,[953,174,90,128],['admire']],
    ['book','library-table','书桌',446,285,[469,198,129,61],['search']],
    ['treeHouse','tree-books','旧书',144,363,[84,388,102,80],['inspect']],
    ['peanutplanet','planet-rover','太空车',156,238,[146,184,178,104],['repair']],
    ['gamehall','arcade-moon','布月亮',166,201,[225,90,91,50],['bless']],
    ['gamehall','arcade-hoop','投篮机',473,255,[556,98,86,76],['entertain']],
    ['stonehenge','island-dodo','渡渡鸟',383,454,[328,410,86,44],['tease']],
    ['nongshe','cottage-lamp','南瓜灯',733,303,[772,266,84,44],['bless']],
    ['pyramid','pyramid-mini','小金字塔',396,321,[253,281,110,44],['admire'],'观赏小塔'],
    ['pyramid','pyramid-sphinx','狮身人面像',680,340,[793,416,124,44],['inspect'],'狮像·示意'],
    ['square','square-fountain','喷水池',253,229,[210,240,112,44],['admire'],'观赏水池'],
    ['beach','beach-palm','椰子树',536,299,[610,271,106,44],['repair'],'修理树架'],
    ['7','wetland-canopy','魔法树屋',608,275,[553,135,112,44],['trim','pick'],'树屋取材']
  ].map(([scene,site,label,x,y,rect,actions,caption])=>({
    scene,site,options:actions.map(action=>{
      const [actionLabel,materialId,materialName]=fieldActions[action];
      return {id:site+'-'+action,site,scene,label,x,y,rect,action,actionLabel,materialId,materialName,caption};
    })
  }));
  const supports=scene=>scene==='1'||scene==='7'||fieldSites.some(item=>item.scene===scene);
  const VERSION='local-station-interaction-v1',PATH='/api/station/interactions';
  const TARGETS=Object.freeze([
    Object.freeze({id:'station-trash',label:'车站垃圾箱',verb:'翻找',action:'search',actionLabel:'翻找垃圾箱',materialId:'71000008',materialName:'彩色玻璃(碎)',x:630,y:295,art:'/legacy/canvas/park_car/sprites/trash/trash1.png'}),
    Object.freeze({id:'station-dog',label:'车站小狗',verb:'挠痒痒',action:'tickle',actionLabel:'给小狗挠痒痒',materialId:'71000014',materialName:'幼毛虫',x:765,y:345,art:'/legacy/UI/station-interactions/stray-dog-v1.png'})
  ]);
  // A default action is also the destination of the mission-book shortcut.
  // All other choices belong to that same visible object; no extra hotspots.
  const extraActions=[
    ['station-trash','repair','修理','71000017','丫丫棍'],
    ['station-trash','clean','清理','71000013','粗糙糯米'],
    ['station-trash','inspect','查看','71000016','残缺蜘蛛脚'],
    ['station-trash','draw','涂鸦','71000019','劣等香味菇'],
    ['station-dog','tease','逗一下','71000012','劣等药材'],
    ['station-dog','ask','提问','71000021','粘粘液'],
    ['station-dog','draw','涂鸦','71000019','劣等香味菇']
  ].map(([parentId,action,actionLabel,materialId,materialName])=>({
    ...TARGETS.find(o=>o.id===parentId),parentId,id:parentId+'-'+action,action,verb:actionLabel,actionLabel,materialId,materialName
  }));
  const BOTTLE_VERSION='local-wetland-bottle-v1';
  // One visible bottle, four verbs and a walkable arrival on the near bank.
  const BOTTLE=[
    {action:'pray',actionLabel:'祈祷',materialId:'71000018',materialName:'初级粘人胶'},
    {action:'study',actionLabel:'研究',materialId:'71000020',materialName:'幽幽伞'},
    {action:'ask',actionLabel:'提问',materialId:'71000021',materialName:'粘粘液'},
    {action:'bless',actionLabel:'祝福',materialId:'71000022',materialName:'小菇灯笼'}
  ].map(entry=>({...entry,id:'wetland-'+entry.action,label:'漂流瓶',x:812,y:365,art:'/legacy/UI/station-interactions/wetland-bottle.svg'}));
  const reasons=new Set([null,'scene','distance','inventory','inventory-full','daily-limit','cooldown']);
  const uuid=value=>typeof value==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(value);
  const integer=value=>Number.isSafeInteger(value)&&value>=0;
  const make=(tag,cls,text)=>{const node=document.createElement(tag);node.className=cls||'';if(text!==undefined)node.textContent=String(text);return node;};
  let options={},initialized=false,terminal=false,knownScope='',observedSignature='',confirmedScope='',confirmedSignature='',scopeVersion=0,worldVersion=0,uiVersion=0,renderVersion=0,readVersion=0;
  let returnRecipe=null,shown=false,layer=null,panel=null,selected=null,state=null,stateTime=0,stateReceived=0,loading=false,operation=null,readController=null,timer=null,notice='',returnFocus=null,ownedAdoption=null;
  const hotspots=new Map(),tickets=new Map(),listeners=[];
  const profile=()=>root.BoxAPI?.getProfile?.();
  function context(){
    const p=profile()||{},scene=String(root.BoxScenes?.current||root.BoxGame?.currentScene||''),account=String(p.account||''),owner=account;
    const key=JSON.stringify([account,p.server,scene,owner]),signature=JSON.stringify([account,p.server,p.scene,String(p.visitOwner||account)]);
    const displayEligible=/^[1-9]\d{6}$/.test(account)&&Number.isSafeInteger(p.server)&&p.server>=1&&p.server<=120&&supports(scene)&&integer(p.revision);
    return {key,signature,account,server:p.server,scene,owner,displayEligible,eligible:displayEligible&&confirmedScope===key&&confirmedSignature===signature};
  }
  function clearState(){for(const c of pockets)c.view=undefined;state=null;confirmedScope='';confirmedSignature='';}
  function listen(name,fn){root.addEventListener(name,fn);listeners.push([name,fn]);}
  function hideTooltip(){document.getElementById('stationInteractionTooltip')?.remove();}
  function removeWorld(){worldVersion++;hideTooltip();for(const node of hotspots.values())node.remove();hotspots.clear();}
  function showTooltip(event,target,node){
    hideTooltip();if(terminal||!node.isConnected||!context().displayEligible||event.pointerType==='touch')return;
    const container=options.container;if(!container)return;
    const hint=make('div','titleClass station-interaction-tooltip',target.label);hint.id='stationInteractionTooltip';hint.setAttribute('role','tooltip');container.append(hint);
    let x=target.rect?.[0]??target.x+25,y=target.rect?target.rect[1]-target.rect[3]/2-31:target.y-24;
    if(Number.isFinite(event.clientX)&&Number.isFinite(event.clientY)){const rect=container.getBoundingClientRect();if(rect.width&&rect.height){x=(event.clientX-rect.left)*container.offsetWidth/rect.width-10;y=(event.clientY-rect.top)*container.offsetHeight/rect.height-30;}}
    hint.style.left=Math.max(3,Math.min(x,(container.clientWidth||1024)-(hint.offsetWidth||110)-3))+'px';hint.style.top=Math.max(0,y)+'px';
  }
  function ensureWorld(){
    if(terminal||!initialized||!options.container||!context().displayEligible){removeWorld();return;}
    const scene=context().scene,wetland=scene==='7';
    const defaults=wetland?[BOTTLE[0]]:scene==='1'?TARGETS:[];
    const props=fieldSites.filter(item=>item.scene===scene).map(item=>item.options[0]);
    for(const target of [...defaults,...props]){
      if(hotspots.get(target.id)?.isConnected)continue;
      const node=make('button',target.site?'scene-hotspot station-field-spot':'scene-hotspot station-interaction-hotspot station-interaction-'+target.action);
      node.type='button';node.dataset.targetId=target.id;node.setAttribute('aria-label',target.label);
      if(target.site){
        const [cx,cy,w,h]=target.rect;
        if(prompts.has(target.site)){
          const verbs=fieldSites.find(item=>item.site===target.site).options.map(o=>o.actionLabel).join('或');
          node.classList.add('station-verb');node.textContent=target.caption||target.actionLabel;
          node.setAttribute('aria-label',target.label+' · '+verbs+(target.site==='pyramid-sphinx'?'（本机示意）':''));
        }
        Object.assign(node.style,{left:(cx-w/2)+'px',top:(cy-h/2)+'px',width:w+'px',height:h+'px'});
      }else{
        node.style.left=(wetland?896:target.x+25)+'px';node.style.top=(wetland?421:target.y+65)+'px';
        const img=make('img','station-interaction-world-art');img.src=target.art;img.alt='';img.draggable=false;node.append(img);
      }
      const serial=worldVersion,room=context().key;
      for(const name of ['pointerdown','pointerup','dblclick'])node.addEventListener(name,event=>event.stopPropagation());
      node.addEventListener('click',event=>{event.preventDefault();event.stopPropagation();if(!terminal&&serial===worldVersion&&room===context().key&&context().displayEligible&&hotspots.get(target.id)===node&&node.isConnected)open(target);});
      node.addEventListener('keydown',event=>{event.stopPropagation();if(event.key==='Escape')hideTooltip();});
      for(const name of ['pointerenter','pointermove','focus'])node.addEventListener(name,event=>showTooltip(event,target,node));
      for(const name of ['pointerleave','blur'])node.addEventListener(name,hideTooltip);
      hotspots.set(target.id,node);options.container.append(node);
    }
  }
  function cancelOperation(){
    const task=operation;operation=null;if(!task)return;
    task.finishHoop?.();task.controller?.abort();if(task.walking)task.walkHandle?.cancel?.();task.cancelWalk?.();root.clearTimeout(task.walkTimer);
  }
  function close({restoreFocus=true}={}){
    clearCards(true);returnRecipe=null;shown=false;uiVersion++;readVersion++;loading=false;readController?.abort();readController=null;cancelOperation();root.clearInterval(timer);timer=null;hideTooltip();layer?.remove();layer=null;panel=null;selected=null;notice='';
    const focus=returnFocus;returnFocus=null;if(restoreFocus&&context().displayEligible&&focus?.isConnected)focus.focus?.({preventScroll:true});
  }
  function reconcile(){
    if(terminal)return;const c=context(),own=ownedAdoption;
    // Only this operation's already-validated response may rebase the stale
    // API snapshot. An unrelated profile event invalidates all pending work.
    if(own&&operation===own.task&&profile()===own.profile&&c.signature===own.expectedSignature&&knownScope===c.key&&observedSignature===own.fromSignature&&own.task.scopeVersion===scopeVersion&&own.task.uiVersion===uiVersion&&shown&&panel?.isConnected&&c.displayEligible){observedSignature=c.signature;confirmedSignature=c.signature;}
    if(c.key!==knownScope||c.signature!==observedSignature){knownScope=c.key;observedSignature=c.signature;scopeVersion++;close({restoreFocus:false});clearState();tickets.clear();removeWorld();}
    if(!c.displayEligible){close({restoreFocus:false});clearState();removeWorld();return;}
    ensureWorld();if(shown&&!operation&&!loading&&!ownedAdoption)render();
  }
  function end(){terminal=true;close({restoreFocus:false});clearState();tickets.clear();removeWorld();listeners.splice(0).forEach(([name,fn])=>root.removeEventListener(name,fn));initialized=false;}
  function init(next={}){
    if(terminal)return root.BoxStationInteractions;
    const container=next.container||options.container||document.getElementById('mapContainer');
    if(options.container&&container!==options.container){close({restoreFocus:false});removeWorld();clearState();}
    const first=!initialized;options={container};if(first){initialized=true;listen('box:profile',reconcile);listen('box:scenechanged',()=>{scopeVersion++;close({restoreFocus:false});clearState();removeWorld();reconcile();if(context().displayEligible)refresh({background:true});});listen('box:logout',end);listen('pagehide',end);listen('blur',hideTooltip);}
    reconcile();const p=profile();if(first&&context().displayEligible&&(p.scene!==context().scene||String(p.visitOwner||p.account)!==p.account))refresh({background:true});return root.BoxStationInteractions;
  }
  function validRead(task){return !terminal&&(task.background||shown&&panel?.isConnected)&&task.readVersion===readVersion&&task.uiVersion===uiVersion&&task.scopeVersion===scopeVersion&&task.scope===context().key&&task.signature===context().signature&&context().displayEligible;}
  function validTask(task){return !terminal&&shown&&operation===task&&panel?.isConnected&&task.uiVersion===uiVersion&&task.scopeVersion===scopeVersion&&task.scope===context().key&&context().eligible&&selected?.id===task.target.id;}
  const actionBalls={
    tickle:'care',repair:'care',clean:'care',pray:'care',bless:'care',
    draw:'skill',ask:'skill',inspect:'skill',study:'skill',admire:'skill',
    search:'sport',tease:'sport',pick:'sport',trim:'sport',entertain:'sport'
  };
  const ballNames={care:'德',skill:'智',sport:'体'};
  function checkBalls(s,t){
    const a=s.activity;
    if(a===undefined)return; // Older servers have no activity awards.
    if(!a||!Object.keys(ballNames).every(k=>integer(a.daily?.[k])&&a.daily[k]<=5)||
       a.dayStart!==Math.floor((t+28800000)/86400000)*86400000-28800000||a.resetAt!==a.dayStart+86400000||
       a.interactionsLeft!==20-s.dailyUsed||a.interactionsResetAt!==s.dayResetsAt||typeof a.roomForTwo!=='boolean'||
       (a.requestId===null?a.startedAt!==null||a.expiresAt!==null:
        !Object.keys(ballNames).every(k=>a.daily[k]===5)||!uuid(a.requestId)||!integer(a.startedAt)||a.startedAt<a.dayStart||a.startedAt>t||a.expiresAt!==Math.min(a.startedAt+1800000,a.resetAt))||
       a.active!==(a.requestId!==null&&t<a.expiresAt)||
       a.ready!==(!a.requestId&&a.roomForTwo&&a.interactionsLeft>0&&Object.keys(ballNames).every(k=>a.daily[k]===5)))
      throw Error('三球状态尚未确认，请重新读取。');
  }
  function checkHarvest(data,target){
    const v=data.station.activity,extra=data.receipt.activity;
    if(extra===undefined){
      if(v&&!data.replayed)throw Error('取材回执缺少三球记录。');
      return;
    }
    if(!v||extra?.kind!==actionBalls[target.action]||![0,1].includes(extra.gained)||typeof extra.doubled!=='boolean'||extra.doubled&&extra.gained!==0||
       !data.replayed&&(extra.doubled!==v.active||(extra.gained===0?v.daily[extra.kind]!==5:v.daily[extra.kind]<1)))
      throw Error('三球记录未核对，请重试确认。');
    if(!data.replayed&&extra.doubled){
      const items=data.profile.inventory?.items;
      if(!Array.isArray(items)||items.length<2||!items.slice(-2).every(it=>Array.isArray(it)&&it.length===3&&
        it[0]===target.materialName&&it[1]===target.materialId&&it[2]===3))
        throw Error('两份材料尚未核对，请重试确认。');
    }
  }
  const overEdge=a=>!!a&&(now()>=a.resetAt||a.active&&now()>=a.expiresAt);
  function ballLine(a){
    const k=actionBalls[selected.action],left=ballNames[k]+' '+a.daily[k]+'/5 · ';
    if(overEdge(a))return '更新三球与次数 ›';
    if(a.active){
      const s=Math.ceil((a.expiresAt-now())/1000);
      return left+'双倍取材 '+Math.floor(s/60)+':'+String(s%60).padStart(2,'0')+' ›';
    }
    return left+(a.ready?'已集满，去开双倍':a.requestId?'今日双倍已结束':'看德智体与双倍取材')+' ›';
  }
  function validated(data,scope){
    const p=data?.profile,s=data?.station,r=s?.rules,current=profile();
    const targets=scope.scene==='7'?BOTTLE:scope.scene==='1'?TARGETS:[];
    const version=scope.scene==='7'?BOTTLE_VERSION:scope.scene==='1'?VERSION:'local-field-'+scope.scene+'-v1';
    if(!p||p.account!==scope.account||p.server!==scope.server||p.scene!==scope.scene||String(p.visitOwner||p.account)!==scope.owner||!integer(p.revision)||!integer(current?.revision)||p.revision<current.revision||s?.owner?.account!==scope.account||!integer(data.serverTime)||!integer(s.revision)||!integer(s.dailyUsed)||s.dailyUsed>20||!integer(s.dayResetsAt)||s.dayResetsAt<=data.serverTime||r?.version!==version||r.source!==version||r.scene!==scope.scene||r.quantity!==1||r.cooldownMs!==60000||r.maxPerDay!==20||r.radius!==64||r.maxItems!==10000||r.dayTimeZone!=='UTC'||r.coordinateSystem!=='avatar-top-left'||r.economicReward!==false||!Array.isArray(s.targets)||s.targets.length!==targets.length)throw Error('物件资料尚未确认，请重新读取');
    function check(expected,rows){
      if(!Array.isArray(rows)||rows.length!==expected.length)throw Error('物件动作尚未确认，请重新读取');
      for(const target of expected){
        const row=rows.find(item=>item.id===target.id);
        if(!row||row.site!==target.site||row.parentId!==target.parentId||row.action!==target.action||
           (prompts.has(target.site)&&(row.label!==target.label||row.actionLabel!==target.actionLabel))||
           row.material?.id!==target.materialId||row.material.name!==target.materialName||row.material.quantity!==1||
           row.position?.x!==target.x||row.position.y!==target.y||row.radius!==64||!integer(row.cooldownUntil)||
           typeof row.available!=='boolean'||!reasons.has(row.unavailableReason))throw Error('物件资料尚未确认，请重新读取');
        if(scope.scene==='1'&&!target.parentId)check(extraActions.filter(o=>o.parentId===target.id),row.choices);
      }
    }
    checkBalls(s,data.serverTime);
    check(targets,s.targets);
    check(fieldSites.filter(item=>item.scene===scope.scene).flatMap(item=>item.options),s.finds??[]);
    if(state&&s.revision<state.revision)throw Error('物件资料版本已更新，请重新读取');return s;
  }
  // Each earning comes from a settled material receipt. The current menu
  // verb need not be the one that produced the oldest drop at the prop.
  const pickupSite=o=>o.site||o.parentId||(BOTTLE.includes(o)?'wetland-bottle':o.id);
  const dropId=/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
  const walletLimit=1000000000;
  const money=value=>integer(value)&&value<=walletLimit;
  const coins={type:'coin',title:'盒币',list:'pickups',prefix:'station-interaction:',cache:'box.pickup:',code:'STATION_COIN_'};
  const honors={type:'honor',title:'荣誉',list:'honorPickups',prefix:'station-honor:',cache:'box.pickupHonor:',code:'STATION_HONOR_'};
  const pockets=[coins,honors],cases=new Map();
  function clearCards(reset=false){
    for(const card of pockets){
      card.quote=card.result=null;card.msg='';
      if(reset)card.folded=false;
    }
  }
  function sourceAt(scene,site,id){
    const sources=scene==='1'?[...TARGETS,...extraActions]:[
      ...(scene==='7'?BOTTLE:[]),...fieldSites.filter(f=>f.scene===scene).flatMap(f=>f.options)];
    return sources.find(o=>o.id===id&&pickupSite(o)===site);
  }
  function identifies(card,c,room,site){
    return typeof c?.id==='string'&&c.id.startsWith(card.prefix)&&dropId.test(c.id.slice(card.prefix.length))&&
      integer(c.createdAt)&&!!sourceAt(room.scene,site,c.targetId)&&
      (card===coins||room.scene==='1'&&c.targetId===site&&TARGETS.some(t=>t.id===site));
  }
  function validReceipt(card,r,room,site){
    return identifies(card,r,room,site)&&r.owner===room.account&&r.site===site&&r.scene===room.scene&&
      integer(r.server)&&r.server>=1&&r.server<=120&&integer(r.claimedAt)&&r.claimedAt>=r.createdAt&&
      r.amount===1&&money(r.before)&&money(r.after)&&r.after===r.before+1&&
      (card===honors?r.xp===1&&money(r.xpBefore)&&money(r.xpAfter)&&r.xpAfter===r.xpBefore+1:
       r.xp===undefined&&r.xpBefore===undefined&&r.xpAfter===undefined);
  }
  function sameDrop(a,b){return !!a&&!!b&&a.id===b.id&&a.targetId===b.targetId&&a.createdAt===b.createdAt;}
  function sameClaim(a,b){
    return sameDrop(a,b)&&a.server===b.server&&a.claimedAt===b.claimedAt&&a.after===b.after&&a.xpAfter===b.xpAfter;
  }
  function wallet(card,p){
    if(card===coins)return money(p.coins)?{value:p.coins}:null;
    const value=p.citizen?.honor??0,xp=p.citizen?.xp??0;
    return money(value)&&money(xp)?{value,xp}:null;
  }
  function walletView(card,data,room){
    const rows=data.station[card.list];
    if(rows===undefined)return; // No support on older servers.
    const balance=wallet(card,data.profile);
    if(!Array.isArray(rows)||!balance)return null;
    const sites=new Map(),ids=new Set();
    for(const row of rows){
      if(!row||typeof row.site!=='string'||sites.has(row.site)||!integer(row.count)||
         (row.count?!identifies(card,row.next,room,row.site):row.next!==null)||
         (row.latest===null?!row.count:!validReceipt(card,row.latest,room,row.site)))return null;
      for(const entry of [row.next,row.latest]){
        if(!entry)continue;
        if(ids.has(entry.id))return null;
        ids.add(entry.id);
      }
      sites.set(row.site,row);
    }
    return {sites,balance,revision:data.profile.revision};
  }
  function balance(card){
    const current=profile();
    return current?.revision>card.view.revision?wallet(card,current)||card.view.balance:card.view.balance;
  }
  const atLimit=b=>b.value>=walletLimit||b.xp>=walletLimit;
  // Only save the source receipt for the matching player, room and prop.
  // A different station can check it but cannot advance either queue.
  function pendingDrop(card,room,site,value){
    const key=card.cache+room.account+':'+room.scene+':'+site;
    if(value===undefined){
      if(cases.has(key))return cases.get(key);
      try{
        const old=JSON.parse(root.sessionStorage?.getItem(key)||'null');
        if(identifies(card,old,room,site))return old;
      }catch{}
      return null;
    }
    if(value)cases.set(key,value);else cases.delete(key);
    try{if(value)root.sessionStorage?.setItem(key,JSON.stringify(value));else root.sessionStorage?.removeItem(key);}catch{}
  }
  function pickupCard(card){
    const room=context(),site=pickupSite(selected),honor=card===honors;
    if(honor&&room.scene!=='1')return;
    const pending=pendingDrop(card,room,site),{type,title,view}=card;
    const visible=room.eligible&&(view!==undefined||!!pending);
    panel.dataset[honor?'honor':'coins']=String(visible);
    if(!visible)return;
    const cls='station-'+type+'-',box=make('section',cls+'card');
    box.setAttribute('aria-label',selected.label+' · '+title);panel.append(box);
    const row=view?.sites.get(site),next=row?.next,last=card.result||row?.latest;
    const locked=!!operation||loading;
    function pickButton(key,text,fn){
      const b=control(cls+key,text,fn);b.disabled=locked;return b;
    }
    const head=make('h3'),count=row?.count||0;
    const stopWalk=operation?.pickup===card&&['walking','confirming'].includes(operation.phase);
    const fold=control('station-pickup-fold',(card.folded?'展开':'收起')+title+'卡',()=>{
      if(stopWalk)cancelOperation();
      if(operation)return;
      card.quote=null;card.folded=!card.folded;render();
      panel.querySelector('.'+cls+'card')?.querySelector('.station-pickup-fold')?.focus({preventScroll:true});
    },'我的'+title);
    fold.disabled=!!operation&&!stopWalk;
    fold.setAttribute('aria-expanded',String(!card.folded));
    fold.append(make('small','',card.folded?(pending?'待核单':view?'待捡 '+count:'展开'):'收起'));
    head.append(fold);box.append(head);
    if(card.folded)return;
    if(!view){box.append(make('p','',title+'信息暂时不可用，请重新读取。'));return;}
    const source=next&&sourceAt(room.scene,site,next.targetId);
    const total=balance(card),full=atLimit(total);
    box.append(make('strong',cls+'count','待捡 '+count+' 枚'),
      make('p',cls+'source',source?'最早一枚 · '+(source.verb||source.actionLabel):honor?'目前没有待捡的荣誉':'此处没有待捡的币'));
    const walletLine=make('b',cls+'wallet',honor?'现有荣誉 '+total.value:'随身 '+total.value+' 盒币');
    if(honor)walletLine.append(make('span','','公民经验 '+total.xp));
    box.append(walletLine);
    const buttons=make('div',cls+'buttons');
    let msg=card.msg;
    if(operation?.pickup===card)msg=operation.phase==='walking'?'正在走近物件…':operation.phase==='confirming'?'正在确认站位…':'正在核对这枚'+title+'…';
    if(pending){
      if(!msg)msg='上一笔还没核对，请先查原单。';
      buttons.append(pickButton('check',honor?'核对上次荣誉':'核对上次拾取',()=>collectPickup(card,pending,true)));
    }else if(next&&sameDrop(next,card.quote)&&!full){
      msg=honor?'走近物件，捡 1 荣誉并加 1 公民经验？':'走到这里，捡起最早的 1 枚？';
      buttons.append(pickButton('later',honor?'先不捡荣誉':'先不捡',()=>{card.quote=null;render();}),
        pickButton('confirm',honor?'确认捡荣誉':'确认拾取',()=>collectPickup(card,next,false)));
    }else{
      card.quote=null;
      const start=pickButton('open','捡 1 '+title,()=>{
        if(!next||full||loading||operation)return;
        for(const c of pockets)c.quote=null;
        card.result=null;card.msg='';card.quote=next;render();
        panel.querySelector('.'+cls+'later')?.focus({preventScroll:true});
      });
      start.disabled=locked||!next||full;
      buttons.append(start);
      if(last)buttons.append(pickButton('check',honor?'查荣誉原单':'查这笔原单',()=>collectPickup(card,last,true)));
      if(next&&full&&!msg)msg=honor?'荣誉或公民经验已满，奖章留在原处。':'随身盒币已满，待捡的币会留在这里。';
    }
    box.append(buttons);
    const tip=make('div',cls+'tip',msg||(next?'点按钮走近物件，逐枚拾取。':honor?'取材后还要单独捡荣誉。':'取材和捡币分开操作。'));
    tip.setAttribute('role','status');box.append(tip);
    if(last){
      const note=make('div',cls+'history');
      note.append(make('b','',(card.result?'本笔':'上次')+' · '+last.server+' 站捡到 1 枚'),
        make('span','',(honor?'当时荣誉 ':'当时 ')+last.before+' → '+last.after));
      if(honor)note.append(make('span','','当时经验 '+last.xpBefore+' → '+last.xpAfter));
      box.append(note);
    }
    const verb=site==='station-trash'?'翻找垃圾箱':'给小狗挠痒痒';
    box.append(make('p',cls+'rule',honor?
      '本机规则 · '+verb+'后留 1 枚，双倍仍是 1 枚。捡起时荣誉、公民经验各加 1。跨日保留，可换站回原处捡。':
      '本机规则 · 每次新取材留 1 枚，双倍材料仍留 1 枚。跨日保留，换站可回原处捡。'));
  }
  function adoptOwn(task,room,data){
    ownedAdoption={task,profile:data.profile,fromSignature:context().signature,
      expectedSignature:JSON.stringify([room.account,room.server,room.scene,room.account])};
    try{root.BoxAPI.adopt(data.profile);}finally{ownedAdoption=null;}
    if(!validTask(task))return false;
    adoptState(data);return true;
  }
  // Arrival leaves the original spring running to the end of its 680 ms step.
  // Online movement samples that class. Flush only once it reads stationary.
  function finishCoinStep(task){
    const moving=()=>document.getElementById('move')?.classList.contains('moving');
    if(!moving())return true;
    const {signal}=task.controller,until=performance.now()+2000;
    return new Promise(resolve=>{
      const finish=ok=>{root.clearInterval(timer);signal.removeEventListener('abort',cancel);resolve(ok);};
      const cancel=()=>finish(false);
      const timer=root.setInterval(()=>{
        if(!validTask(task)||performance.now()>=until)cancel();
        else if(!moving())finish(true);
      },32);
      signal.addEventListener('abort',cancel,{once:true});
      if(signal.aborted)cancel();
    });
  }
  async function collectPickup(card,entry,check){
    const room=context(),honor=card===honors;
    if(!room.eligible||!card.view||loading||operation||!selected||!shown||terminal)return;
    const site=pickupSite(selected),pending=pendingDrop(card,room,site),row=card.view.sites.get(site);
    if(!identifies(card,entry,room,site))return;
    if(check){
      if(!sameDrop(entry,pending||card.result||row?.latest))return;
    }else if(pending||atLimit(balance(card))||!sameDrop(entry,card.quote)||!sameDrop(entry,row?.next))return;
    for(const c of pockets)c.quote=null;
    card.msg='';
    const task={pickup:card,target:selected,scope:room.key,scopeVersion,uiVersion,phase:check?'checking':'walking',controller:new AbortController()};
    operation=task;render();
    let sent=false;
    try{
      if(!check){
        if(!root.BoxGame?.moveTo||!await walk(task)){if(validTask(task))throw Error('请先走到物件旁边。');return;}
        if(!validTask(task))return;
        task.phase='confirming';render();
        if(!await finishCoinStep(task)){if(validTask(task))throw Error('请等脚步停稳后再捡。');return;}
        if(!validTask(task))return;
        if(await root.BoxOnline?.flushMovement?.({wait:true})!==true){if(validTask(task))throw Error('站位没有同步，请重试。');return;}
        if(!validTask(task))return;
        if(atLimit(balance(card)))throw Error(honor?'荣誉或公民经验已满，奖章已保留。':'随身盒币已满，已保留。');
        pendingDrop(card,room,site,{id:entry.id,targetId:entry.targetId,createdAt:entry.createdAt});
        sent=true;task.phase='sending';render();
      }
      const body=check?{action:'check',owner:room.account,id:entry.id}:
        {action:'pickup',owner:room.account,scene:room.scene,server:room.server,id:entry.id,confirmed:true};
      const data=await root.BoxAPI.request(PATH+'/'+card.type,{method:'POST',body,adoptProfile:false,signal:task.controller.signal});
      if(!validTask(task))return;
      validated(data,room);
      const r=data.receipt,view=walletView(card,data,room),updated=view?.sites.get(site);
      if(!updated?.latest||!validReceipt(card,r,room,site)||!sameDrop(entry,r)||updated.next?.id===entry.id||
        typeof data.replayed!=='boolean'||check&&!data.replayed||typeof root.BoxAPI.adopt!=='function'||
        (entry.claimedAt!==undefined&&!sameClaim(entry,r))||
        (updated.latest?.id===r.id&&!sameClaim(updated.latest,r))||
        !data.replayed&&(updated.latest?.id!==r.id||r.server!==room.server||r.after!==view.balance.value||
          honor&&r.xpAfter!==view.balance.xp||r.claimedAt!==data.serverTime))
        throw Error('拾取回执没有核对上。');
      if(!adoptOwn(task,room,data))return;
      if(sameDrop(pendingDrop(card,room,site),r))pendingDrop(card,room,site,null);
      card.result=r;card.msg=data.replayed?'已核对原单，没有重复入账。':
        honor?'捡到 1 荣誉，公民经验 +1。':'捡到 1 盒币！已放进随身钱包。';
    }catch(error){
      if(!validTask(task))return;
      const denial=error?.status>=400&&error.status<500&&String(error.code).startsWith(card.code);
      if(denial&&(!check||error.code===card.code+'PENDING'||error.code===card.code+'MISSING')){
        if(sameDrop(pendingDrop(card,room,site),entry))pendingDrop(card,room,site,null);
        task.refreshAfter=true;
      }
      card.msg=(sent||pending)&&pendingDrop(card,room,site)?'结果待核对。只查原单，不会再捡。':
        error?.code===card.code+'PENDING'&&check?'还没捡这枚'+card.title+'，未自动领取。':String(error?.message||'请重新读取拾取记录。');
    }finally{
      if(validTask(task)){
        operation=null;
        if(task.refreshAfter)refresh({keepNotice:true});else render();
      }
    }
  }
  function adoptState(data){
    for(const c of pockets)c.view=walletView(c,data,context());
    state=data.station;stateTime=data.serverTime;stateReceived=Date.now();confirmedScope=context().key;confirmedSignature=context().signature;
  }
  async function refresh({keepNotice=false,background=false}={}){
    if(!shown&&!background||operation||terminal||!context().displayEligible)return false;
    for(const c of pockets)c.quote=null;
    if(!keepNotice)clearCards();
    readController?.abort();const controller=new AbortController(),room=context(),task={readVersion:++readVersion,uiVersion,scopeVersion,scope:room.key,signature:room.signature,background};readController=controller;loading=true;if(!keepNotice)notice='';render();
    try{const data=await root.BoxAPI.request(PATH,{adoptProfile:false,signal:controller.signal});if(!validRead(task))return false;validated(data,room);adoptState(data);return true;}
    catch(error){
      if(validRead(task)){confirmedScope='';notice=String(error?.message||'暂时无法读取物件，请重试');}
      return false;
    }
    finally{if(validRead(task)){loading=false;readController=null;render();}}
  }
  function open(target,back=null){
    reconcile();if(terminal||!context().displayEligible||!options.container)return;
    root.BoxGame?.closePanels?.();close({restoreFocus:false});shown=true;selected=target;returnRecipe=back;notice='';returnFocus=document.activeElement;
    layer=make('div','station-interactions-layer');layer.id='stationInteractionsLayer';panel=make('section','station-interaction-panel');panel.tabIndex=-1;panel.setAttribute('role','dialog');panel.setAttribute('aria-modal','true');panel.setAttribute('aria-label',target.label);layer.append(panel);
    for(const name of ['pointerdown','pointerup','click','dblclick','wheel'])layer.addEventListener(name,event=>event.stopPropagation());layer.addEventListener('keydown',onKey);options.container.append(layer);render();panel.focus({preventScroll:true});
    timer=root.setInterval(tick,1000);refresh();
  }
  // Do not detach a pressed button on every tick. Only change the text
  // while cooling down; re-enable the selected verb when its time is up.
  function tick(){
    if(!shown||operation||loading||!state||!context().eligible)return;
    if(now()>=state.dayResetsAt||overEdge(state.activity)){refresh({keepNotice:true});return;}
    const bar=panel.querySelector('.station-activity');
    if(bar&&state.activity&&state.activity.active)bar.textContent=ballLine(state.activity);
    const seconds=remainingSeconds();
    if(!seconds&&!lastSeconds)return;
    lastSeconds=seconds;
    const line=panel.querySelector('.station-interaction-status');
    line.textContent=statusLine(seconds);
    if(!notice)panel.querySelector('.station-interaction-notice').textContent=helpText();
    panel.querySelector('.station-interaction-action').disabled=Boolean(blocked(selected));
  }
  let lastSeconds=0;
  function remainingSeconds(){return Math.max(0,Math.ceil(((statusFor(selected)?.cooldownUntil||0)-now())/1000));}
  function statusLine(seconds){
    return state?'今日互动（各地共用）'+state.dailyUsed+' / '+state.rules.maxPerDay+
      (seconds?' · '+(selected.verb||selected.actionLabel)+'还需等待 '+seconds+' 秒':''):'正在读取物件资料…';
  }
  function helpText(){
    if(state?.activity&&tickets.has(ticketKey(selected)))return notice||'上次结果待核对，重试将沿用原编号。';
    const count=state?.activity?.active?' ×2（结算时仍有效）':' ×1';
    if(selected.site==='arcade-hoop')return notice||blocked(selected)||'娱乐：投完三球得初级黑水晶'+count+'。练习不计次数，不发材料。';
    return notice||blocked(selected)||(BOTTLE.includes(selected)?'走到岸边，可以得到'+selected.materialName+count+'。':'走近后获得'+selected.materialName+count+'，不扣盒币。');
  }
  function now(){return stateTime+Math.max(0,Date.now()-stateReceived);}
  function ticketKey(target){return context().key+'|'+target.id;}
  function statusFor(target){
    if(target.site)return state?.finds?.find(row=>row.id===target.id);
    const root=state?.targets.find(row=>row.id===(target.parentId||target.id));
    return target.parentId?root?.choices.find(row=>row.id===target.id):root;
  }
  function blocked(target){
    if(!state||!context().eligible)return '正在读取物件资料';if(tickets.has(ticketKey(target)))return '';
    const row=statusFor(target);if(!row)return '物件资料尚未确认';
    if(row.unavailableReason==='inventory')return '背包资料暂时不可用';if(row.unavailableReason==='inventory-full')return state.activity?.active&&!state.activity.roomForTwo?'双倍取材需要两个空位':'道具背包已满';
    if(state.dailyUsed>=state.rules.maxPerDay)return '今天的互动次数已用完';const seconds=Math.ceil((row.cooldownUntil-now())/1000);return seconds>0?'还需等待 '+seconds+' 秒':'';
  }
  function walk(task){return new Promise(resolve=>{
    let settled=false;const finish=value=>{if(settled)return;settled=true;task.walking=false;task.cancelWalk=null;root.clearTimeout(task.walkTimer);resolve(value);};task.walking=true;task.cancelWalk=()=>finish(false);
    task.walkTimer=root.setTimeout(()=>{if(task.walking)task.walkHandle?.cancel?.();finish(false);},45000);
    try{const handle=root.BoxGame.moveTo(task.target.x,task.target.y,false,{onArrival:()=>finish(validTask(task))});if(task.walking)task.walkHandle=handle;}catch(error){finish(false);}
  });}
  // itemList.xml:60 names the machine and reward but not the minigame.
  // This three-shot skill game is local. No score, client-selected amount or
  // partial prize is ever posted. Practice has no movement or server action.
  function shootHoops(task){
    task.phase='playing';
    return new Promise(resolve=>{
      renderVersion++;panel.replaceChildren();panel.setAttribute('aria-busy','false');
      panel.classList.add('station-hoop-panel');
      const score=make('b','hoop-score'),hint=make('div','hoop-hint');
      const board=make('div','hoop-board'),goal=make('div','hoop-goal'),ball=make('span','hoop-ball');
      const track=make('div','hoop-track'),cursor=make('i','hoop-cursor');
      track.append(cursor);board.append(goal,ball,track);board.setAttribute('aria-hidden','true');
      hint.setAttribute('role','status');
      let turn=0,hits=0,manual,start,flight,motion;
      const button=control('hoop-shoot','投篮',shoot);
      button.setAttribute('aria-describedby','hoop-instructions');hint.id='hoop-instructions';
      panel.append(control('station-interaction-close','关闭投篮机',close,''),
        make('h2','station-interaction-title',task.practice?'投篮机 · 练习':'投篮机 · 娱乐'),score,board,hint,button);
      const current=()=>operation===task&&button.isConnected&&context().key===task.scope&&
        task.scopeVersion===scopeVersion&&task.uiVersion===uiVersion&&shown&&!terminal;
      const section=panel;
      task.finishHoop=()=>{
        root.clearTimeout(flight);root.clearInterval(motion);task.finishHoop=null;
        section.classList.remove('station-hoop-panel');resolve(hits+' / 3');
      };
      function aim(){
        // Bounce left to right across the lane. Key adjustments freeze it
        // until release so a player need not race a moving cursor.
        const t=(Math.max(0,Date.now()-start)/(1000-turn*120))%2;
        const position=manual??Math.round(100-200*Math.abs(t-1));
        board.style.setProperty('--aim',position*1.42+'px');
        return position;
      }
      function next(){
        start=Date.now();manual=undefined;button.disabled=false;button.textContent='投 篮';
        score.textContent='第 '+(turn+1)+' 球　命中 '+hits;
        hint.textContent='对准黄区时投篮！也可点刻度或按 ← → 微调，空格出手。';
        ball.classList.remove('hoop-flying');aim();
        const steady=root.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
        if(steady){
          manual=[-55,70,-80][turn];aim();
          hint.textContent='按 ← → 微调，或点击黄区瞄准，再按投篮。';
        }else motion=root.setInterval(aim,25);
        button.focus({preventScroll:true});
      }
      track.addEventListener('click',event=>{
        if(!current()||button.disabled)return;
        const rect=track.getBoundingClientRect();
        if(!rect.width||!Number.isFinite(event.clientX))return;
        manual=Math.max(-100,Math.min(100,Math.round((event.clientX-rect.left)/rect.width*200-100)));
        aim();button.focus({preventScroll:true});
      });
      button.addEventListener('keydown',event=>{
        if(event.repeat&&[' ','Enter'].includes(event.key))event.preventDefault();
        if(!current()||button.disabled||!['ArrowLeft','ArrowRight'].includes(event.key))return;
        event.preventDefault();event.stopPropagation();
        manual=Math.max(-100,Math.min(100,aim()+(event.key==='ArrowLeft'?-5:5)));
        aim();hint.textContent=manual===0?'已对准篮筐！按空格投篮。':(manual>0?'偏右 ':'偏左 ')+Math.abs(manual)+'，按方向键调整，空格投篮。';
      });
      function shoot(){
        if(!current()||button.disabled)return;
        root.clearInterval(motion);
        const offset=aim(),hit=Math.abs(offset)<=20;
        if(hit)hits++;
        button.disabled=true;button.textContent='出手！';
        ball.classList.add('hoop-flying');
        hint.textContent=hit?'空心入网！':offset>0?'偏右了，下次往左一点！':'偏左了，下次往右一点！';
        flight=root.setTimeout(()=>{
          if(!current())return;
          if(++turn===3)task.finishHoop();else next();
        },820);
      }
      next();
    });
  }
  async function practice(){
    if(operation||loading||!shown||selected?.site!=='arcade-hoop')return;
    clearCards();
    const task={practice:true,scope:context().key,scopeVersion,uiVersion};
    operation=task;
    const result=await shootHoops(task);
    if(operation!==task)return;
    operation=null;notice='练习结束，命中 '+result+' 球。练习不计次数，不发材料。';render();
    panel.querySelector('.hoop-practice')?.focus({preventScroll:true});
  }
  async function act(){
    if(terminal||!shown||operation||loading||!selected||blocked(selected)||!context().eligible)return;
    if((now()>=state.dayResetsAt||overEdge(state.activity))&&!tickets.has(ticketKey(selected))){refresh();return;}
    clearCards();
    const room=context(),target=selected,task={target,scope:room.key,scopeVersion,uiVersion,phase:'walking',controller:new AbortController()};operation=task;notice='正在走到'+target.label+'旁边…';render();
    try{
      if(typeof root.BoxGame?.moveTo!=='function'||!await walk(task)){if(validTask(task))throw Error('还没有走到物件旁边，请重试');return;}
      if(!validTask(task))return;task.phase='confirming';notice='正在确认到达位置…';render();
      if(await root.BoxOnline?.flushMovement?.({wait:true})!==true){if(validTask(task))throw Error('位置尚未保存，请连接后重试');return;}
      if(!validTask(task))return;
      const key=task.scope+'|'+target.id;
      let requestId=tickets.get(key);
      if(!requestId&&target.site==='arcade-hoop'){
        task.score=await shootHoops(task);
        if(!validTask(task))return;
      }
      if(!requestId){requestId=root.crypto?.randomUUID?.();if(!uuid(requestId))throw Error('无法生成互动编号，请重新打开游戏');tickets.set(key,requestId);}task.requestId=requestId;task.ticketKey=key;task.phase='sending';notice='正在'+target.actionLabel+'…';render();
      const data=await root.BoxAPI.request(PATH,{method:'POST',body:{targetId:target.id,action:target.action,requestId,version:state.rules.version},adoptProfile:false,signal:task.controller.signal});if(!validTask(task))return;
      validated(data,room);const receipt=data.receipt;
      if(!receipt||typeof receipt.id!=='string'||!receipt.id.startsWith('station-interaction:')||!uuid(receipt.id.slice('station-interaction:'.length))||receipt.requestId!==requestId||receipt.targetId!==target.id||receipt.action!==target.action||receipt.material?.id!==target.materialId||receipt.material.name!==target.materialName||receipt.material.quantity!==1||!integer(receipt.createdAt)||receipt.createdAt>data.serverTime||typeof data.replayed!=='boolean'||typeof data.changed!=='boolean'||receipt.mission?.changed!==data.changed||typeof root.BoxAPI.adopt!=='function')throw Error('互动回执尚未确认，请重试核对');
      checkHarvest(data,target);
      if(prompts.has(target.site)){
        const items=data.profile.inventory?.items,last=Array.isArray(items)&&items.at(-1);
        if(data.changed||!data.replayed&&(!Array.isArray(last)||last[0]!==target.materialName||
          last[1]!==target.materialId||last[2]!==3))throw Error('公民材料尚未核对，请重试确认。');
      }
      // The server commits the material and typed task together. Never infer a
      // task point or change an inventory row on the client, including retries.
      if(!adoptOwn(task,room,data))return;
      tickets.delete(key);notice=(task.score?'命中 '+task.score+' 球！':'')+(data.replayed?'已确认：':'获得 ')+target.materialName+(receipt.activity?.doubled?' ×2':' ×1')+
        (data.replayed?'，核对原单，不再发放。':'，已收入公民材料。'+(receipt.activity?.gained?' '+ballNames[receipt.activity.kind]+' +1':''));
    }catch(error){
      if(validTask(task)){if(task.ticketKey&&Number.isInteger(error?.status)&&error.status>=400&&error.status<500){tickets.delete(task.ticketKey);task.refreshAfter=true;}notice=String(error?.message||'互动结果尚未确认，请重试核对');if(task.requestId&&!error?.status)notice+='；可用同一编号重试确认。';}
    }finally{if(validTask(task)){operation=null;render();if(task.refreshAfter)refresh({keepNotice:true});}}
  }
  function control(cls,label,fn,text=label){
    const node=make('button',cls,text),room=context().key,serial=renderVersion,version=uiVersion,identity=scopeVersion,section=panel;node.type='button';node.setAttribute('aria-label',label);
    node.addEventListener('click',event=>{event.preventDefault();event.stopPropagation();if(!terminal&&shown&&panel===section&&section.contains(node)&&serial===renderVersion&&version===uiVersion&&identity===scopeVersion&&room===context().key&&context().displayEligible&&!node.disabled)fn();});return node;
  }
  function render(){
    if(!shown||!panel||!selected)return;const focused=document.activeElement?.getAttribute?.('aria-label');renderVersion++;panel.replaceChildren();panel.setAttribute('aria-busy',String(Boolean(operation||loading)));
    const wetland=context().scene==='7'&&!selected.site;
    const name=selected.site?selected.label:wetland?'漂流瓶':'车站物件';
    panel.append(control('station-interaction-close','关闭'+name,close,''),make('h2','station-interaction-title',selected.label));
    if(selected.site){
      const [cx,cy]=selected.rect,art=make('span','station-field-detail');
      if(prompts.has(selected.site))art.dataset.site=selected.site;
      else{
        const map=selected.scene==='10'?'restored/dream-world-native-v1':selected.scene;
        art.style.backgroundImage='url("/map/'+map+'.jpg")';
        art.style.backgroundPosition=(44-cx)+'px '+(55-cy)+'px';
      }
      art.setAttribute('aria-hidden','true');panel.append(art);
    }else{
      const img=make('img','station-interaction-panel-art');img.src=selected.art;img.alt='';img.draggable=false;panel.append(img);
    }
    const objectId=selected.parentId||selected.id;
    const menu=selected.site?fieldSites.find(item=>item.site===selected.site).options:
      wetland?BOTTLE:[...TARGETS.filter(o=>o.id===objectId),...extraActions.filter(o=>o.parentId===objectId)];
    panel.classList.add(wetland?'station-bottle-panel':'station-action-panel');
    const choices=make('div','station-bottle-choices');
    if(menu.length===1)choices.classList.add('station-field-single');
    for(const option of menu){
      const verb=option.verb||option.actionLabel;
      const choose=control('station-bottle-choice station-action-choice','选择'+verb,()=>{
        clearCards();selected=option;notice='';render();
      },verb);
      choose.append(make('span','station-bottle-material',option.materialName));
      choose.setAttribute('aria-pressed',String(selected===option));choose.disabled=Boolean(operation||loading);
      choices.append(choose);
    }
    panel.append(choices);
    if(prompts.has(selected.site))panel.append(make('p','station-verb-rules',prompts.get(selected.site)+
      '\n本机重温 · 平时每次 1 份，同一物件的同一动作间隔 60 秒。各地每天共 20 次，北京时间 8 点重置。'));
    const a=state?.activity;
    panel.dataset.balls=String(!!a);
    if(a&&context().eligible){
      const bar=control('station-activity','查看德智体与双倍取材',()=>{
        if(operation||loading||!root.BoxGame?.openCitizenStatus)return;
        close({restoreFocus:false});root.BoxGame.openCitizenStatus();
      },ballLine(a));
      bar.dataset.live=String(a.active);bar.title='本机按动作分组。点这里打开公民状态，再点德智体查看。';
      bar.disabled=!!operation||loading||typeof root.BoxGame?.openCitizenStatus!=='function';
      panel.append(bar);
    }
    lastSeconds=remainingSeconds();
    const status=make('p','station-interaction-status',statusLine(lastSeconds));panel.append(status);
    const message=make('p','station-interaction-notice',helpText());message.setAttribute('role','status');panel.append(message);
    const retry=tickets.has(ticketKey(selected)),action=control('station-interaction-action',selected.actionLabel,act,operation&&!operation.pickup?(operation.phase==='walking'?'正在走过去…':operation.phase==='confirming'?'正在确认位置…':'正在互动…'):retry?'重试确认结果':selected.actionLabel);action.disabled=Boolean(operation||loading||blocked(selected));panel.append(action);
    if(selected.site==='arcade-hoop'){
      action.classList.add('hoop-start');
      const practiceButton=control('hoop-practice','练习投篮',practice,'练习投篮');
      practiceButton.disabled=Boolean(operation||loading);panel.append(practiceButton);
    }
    if(typeof returnRecipe==='function'){
      const back=returnRecipe,go=control('station-craft-return','返回打造配方',()=>{
        close({restoreFocus:false});back();
      },'返回配方');
      go.disabled=!!operation;panel.append(go);
    }
    const reload=control('station-interaction-refresh','重新读取'+name,refresh,'重新读取');reload.disabled=Boolean(operation||loading);panel.append(reload);
    for(const card of pockets)pickupCard(card);
    [...panel.querySelectorAll('button')].find(node=>!node.disabled&&node.getAttribute('aria-label')===focused)?.focus({preventScroll:true});
  }
  function onKey(event){
    event.stopPropagation();if(event.key==='Escape'){event.preventDefault();close();return;}
    if(event.key==='Tab'){const controls=[...panel.querySelectorAll('button:not(:disabled)')],first=controls[0],last=controls.at(-1);if(event.shiftKey&&(document.activeElement===panel||document.activeElement===first)){event.preventDefault();last?.focus({preventScroll:true});}else if(!event.shiftKey&&(document.activeElement===panel||document.activeElement===last)){event.preventDefault();first?.focus({preventScroll:true});}}
  }
  // A mission link opens the same world object, not its movement or claim.
  function openStation(id){
    const target=TARGETS.find(item=>item.id===id),room=context();
    if(!target||terminal||!initialized||operation||room.scene!=='1'||!room.displayEligible||
       !hotspots.get(id)?.isConnected)return false;
    open(target);return shown;
  }
  // 野花与树屋都在湿地。旧入口省略 label 时仍取原先的第一处。
  function openMaterial(id,back,label){
    const room=context();
    if(terminal||!initialized||operation||!room.displayEligible)return false;
    const local=fieldSites.filter(item=>item.scene===room.scene);
    const choices=room.scene==='1'?[...TARGETS,...extraActions]:local.flatMap(item=>item.options);
    const target=choices.find(o=>o.materialId===id&&(label===undefined||o.label===label));
    if(!target)return false;
    const spotId=target.site?local.find(item=>item.site===target.site).options[0].id:target.parentId||target.id;
    if(!hotspots.get(spotId)?.isConnected)return false;
    open(target,back);return shown;
  }
  root.BoxStationInteractions={init,close,supports,openStation,openMaterial,get visible(){return shown;}};
})(window);
