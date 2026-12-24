/* Public mosquito/camp/saolei entrances with local authoritative rules.
 * This adapter never spends browser inventory, invents a player, changes HP,
 * decides a winner, or exposes the private saolei fuse. */
(function(root){
 'use strict';
 if(root.LocalWorldBattles)return;
 const SUPPLY_ROOMS=new Set(['8','beach','6','snowMount','tribe']);
 const BASKETS={
  '8':{icebomb:[798,423,109,123],fireball:[907,403,104,116]},
  beach:{icebomb:[507,454,116,107],fireball:[623,446,120,110]}
 };
 const LOOSE={
  beach:[[159,347],[377,431],[458,341],[665,395]],
  snowMount:[[219,412],[510,410],[610,247],[818,486]],
  '6':[[177,453],[342,349],[598,431],[736,361]],
  volcano:[[151,405],[239,476],[353,369],[505,318]],
  tribe:[[236,300],[459,254],[606,343],[711,267]]
 };
 let aim=null;
 let receiptPanel=null,restorePoint=null,manualHud=false,previousBoss='',checking=null;
 function dismissReceipt(){
  receiptPanel?.remove();receiptPanel=null;
  layer?.classList.remove('lwb-modal');paintDisabled();
  if(restorePoint?.isConnected)restorePoint.focus({preventScroll:true});
  restorePoint=null;
 }
 function giftMessage(message,weapon){
  if(!layer||receiptPanel)return;
  notice?.remove();notice=null;
  const box=receiptPanel=node('section','lwb-receipt');
  box.setAttribute('role','dialog');box.setAttribute('aria-modal','true');box.setAttribute('aria-label','系统提示');
  const panel=node('div','lwb-slip');
  panel.append(node('h2','','系统提示'));
  if(weapon){
   const icons=node('div','lwb-icons');
   for(const [src,alt] of [[ART[weapon],weapon==='icebomb'?'冰弹':'火球'],['/legacy/UI/bb_button/backpack.png','背包']]){
    const wrap=node('span'),icon=node('img');icon.src=src;icon.alt=alt;wrap.append(icon);icons.append(wrap);
   }
   panel.append(icons);
  }
  const ok=button('lwb-ok','确定',dismissReceipt);
  ok.addEventListener('keydown',event=>{
   if(event.key==='Tab'||event.key==='Escape'){
    event.preventDefault();event.stopPropagation();
    if(event.key==='Escape')dismissReceipt();
   }
  });
  box.addEventListener('click',e=>e.stopPropagation());
  panel.append(node('p','',message),ok);box.append(panel);
  layer.classList.add('lwb-modal');layer.append(box);paintDisabled();ok.focus({preventScroll:true});
 }
 const lootNames={'12079':'土贝','12110':'巨蚊石','12111':'古虾石'};
 function pickup(req){
  return req?.action==='basket-claim'||req?.action==='ammo-pick'||req?.action==='boss-loot';
 }
 function validReceipt(r,q){
  if(q.action==='boss-loot')return !!r?.id&&r.action===q.action&&r.requestId===q.requestId&&
    r.bossId===q.bossId&&r.item===q.item&&Object.hasOwn(lootNames,r.item)&&
    r.server===q.server&&r.scene===q.scene&&r.cost===0&&r.quantity===1;
  return !!r?.id&&r.action===q.action&&r.server===q.server&&r.scene===q.scene&&r.requestId===q.requestId&&
   r.weapon===q.weapon&&r.cost===0&&(q.action==='basket-claim'?r.quantity===200:
    r.quantity===1&&r.spot===q.spot&&r.bucket===q.bucket);
 }
 function collected(r,replayed){
  if(r.action==='boss-loot'){
   brief((replayed?'已核对上次战利品，未重复领取。':'已收入行囊！')+lootNames[r.item]+' × 1');
   return;
  }
  const name=r.weapon==='icebomb'?'冰弹':'火球';
  if(r.action==='basket-claim'){
   const text='获得'+name+'200'+(r.weapon==='icebomb'?'个':'枚')+'，已放入背包中。';
   giftMessage(replayed?'已核对上次领取：'+text:text,r.weapon);
   return;
  }
  const [x,y]=LOOSE[r.scene][r.spot];
  const fly=node('i','lwb-fly');fly.style.left=x+'px';fly.style.top=y+'px';
  fly.style.backgroundImage='url("'+ART[r.weapon]+'")';layer.append(fly);
  const remove=()=>fly.remove();fly.addEventListener('animationend',remove);setTimeout(remove,900);
  say('获得'+name+'一枚，已放入背包中。');
  const n=notice;setTimeout(()=>{if(notice===n&&!pending&&n?.textContent==='获得'+name+'一枚，已放入背包中。'){n.remove();notice=null;}},2100);
 }
 function paintPickups(c){
  const state=snapshot.pickups;
  if(!state||state.scene!==c.scene)return;
  const put=(req,rect,cls,title)=>{
   const {weapon,spot}=req,key=spot===undefined?'pick-'+weapon:'pick-loose-'+spot;
   const [x,y,w=38,h=38]=rect;
   const el=control(key,'lwb-pickup '+cls,'',()=>{
    if(receiptPanel||pickup(pending))return;
    restorePoint=el;root.BoxGame?.stop?.();
    act({...req,server:c.server,scene:c.scene});
   });
   el.setAttribute('aria-label',title);el.title=title;
   Object.assign(el.style,{left:x+'px',top:y+'px',width:w+'px',height:h+'px'});
   if(spot!==undefined)el.style.backgroundImage='url("'+ART[weapon]+'")';
  };
  if(state.baskets&&BASKETS[c.scene]){
   for(const weapon of ['icebomb','fireball']){
    const title=weapon==='icebomb'?'冰弹200个':'火球200枚';
    put({action:'basket-claim',weapon},BASKETS[c.scene][weapon],'lwb-basket lwb-'+weapon,
     '领取'+title+' · '+(state.baskets[weapon]?'今日已领':'每天15:00—16:00'));
   }
  }
  const loose=state.loose;
  if(loose&&LOOSE[c.scene]){
   const {weapon,bucket,spots}=loose;
   const sig=bucket+':'+spots.join(',');
   if(layer.dataset.spots!==sig){
    discard('pick-loose-');layer.dataset.spots=sig;
   }
   for(const spot of spots){
    if(!Number.isInteger(spot)||!LOOSE[c.scene][spot])continue;
    put({action:'ammo-pick',weapon,spot,bucket},LOOSE[c.scene][spot],'lwb-loose',
     '拾取'+(weapon==='icebomb'?'冰弹':'火球')+'一枚');
   }
  }
 }
 const DENS=Array.from({length:12},(_,i)=>'mos'+String(i+1).padStart(2,'0'));
 const combatDens=['hmos',...DENS];
 const MAPS=new Set(['mosNest',...combatDens,'stonehenge','volcano','ditch','dinosaur','boomzone',...SUPPLY_ROOMS]);
 const PERCH={...Object.fromEntries(combatDens.map(id=>[id,{left:345,top:123}])),volcano:{left:300,top:14},ditch:{left:330,top:30},dinosaur:{left:170,top:46}};
 const PICKS={purple:{x:62,y:116,label:'紫色扫雷服'},red:{x:95,y:300,label:'红色扫雷服'}};
 const ART={fireball:'/legacy/UI/item/fireball.png',icebomb:'/legacy/UI/item/icebomb.png',huoluoluo:'/legacy/UI/item/huoluoluo.png',dongdongguo:'/legacy/UI/item/dongdongguo.png'};
 let options={},snapshot=null,layer=null,campPanel=null,notice=null,busy=false,active=false,seq=0,poll=null,pending=null,lastSignature='',lastHolder='',events=new Set(),returnFocus=null,snapshotAt=0;
 const controls=new Map(),suits=new Map(),fxLayers=new Set();
 function context(){
  const p=root.BoxAPI?.getProfile?.()||{},c=options.getContext?.()||{};
  const out={account:String(c.account??p.account??''),server:Number(c.server??p.server),scene:String(c.scene??root.BoxGame?.scene??p.scene??'')};
  if(out.scene==='hmos'){
    const room=root.BoxTeams?.room;
    out.owner=String(room?.owner??c.owner??'');out.teamId=room?.teamId??c.teamId;
  }
  return out;
 }
 const signature=c=>c.account+'|'+c.server+'|'+c.scene+(c.scene==='hmos'?'|'+(c.teamId??c.visitTeamId)+'|'+(c.owner??c.visitOwner):'');
 const same=(a,b)=>!!a&&!!b&&signature(a)===signature(b);
 function node(tag,cls,text){const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=String(text);return n;}
 function button(cls,text,fn){const b=node('button',cls,text);b.type='button';b.addEventListener('click',e=>{e.preventDefault();e.stopPropagation();if(active&&b.isConnected)fn();});return b;}
 function say(text){if(!layer)return;if(!notice){notice=node('div','lwb-notice');notice.setAttribute('role','status');notice.setAttribute('aria-live','polite');layer.append(notice);}delete notice.dataset.readError;notice.replaceChildren(node('span','',text));if(pending&&!busy)notice.append(button('lwb-retry','重试上次操作',()=>act(null,true)));}
 function api(path,init){return (options.request||root.BoxAPI?.request)?.(path,{...init,adoptProfile:false});}
 function uuid(){return root.crypto.randomUUID();}
 function makeLayer(){if(layer?.isConnected)return layer;const map=document.getElementById('mapContainer');if(!map)return null;layer=node('div','local-world-battles');layer.id='localWorldBattles';map.append(layer);return layer;}
 function clearSuits(){for(const el of suits.values())el.remove();suits.clear();document.querySelectorAll('.lwb-holding,.lwb-speed-up,.lwb-speed-down,.lwb-suited').forEach(el=>{el.classList.remove('lwb-holding','lwb-speed-up','lwb-speed-down','lwb-suited');el.querySelector('.lwb-boost-flame')?.remove();});}
 function clear({keepEvents=false}={}){aim=null;seq++;receiptPanel=restorePoint=heroes=null;checking=null;manualHud=false;previousBoss="";layer?.remove();layer=null;notice=null;campPanel=null;controls.clear();clearSuits();for(const el of fxLayers)el.remove();fxLayers.clear();snapshot=null;busy=false;pending=null;lastHolder='';if(!keepEvents)events.clear();}
 function safeProfile(result,c){const p=result.profile;if(!p||String(p.account)!==c.account||Number(p.server)!==c.server)return false;const current=context();if(!same(current,c))return false;
  if(p.scene!==c.scene){const boom=result.worldBattles?.saolei?.events?.find(e=>e.kind==='boom'&&String(e.account)===c.account&&e.to==='volcano'&&result.worldBattles.now-e.at<15000);if(!boom||p.scene!=='volcano')return false;(options.applyProfile||root.BoxAPI?.adopt)?.(p);options.travel?.('volcano',{profile:p,event:boom});return false;}
  (options.applyProfile||root.BoxAPI?.adopt)?.(p);return true;
 }
 function accept(result,c,revision){
  if(revision!==seq||!same(context(),c))return false;
  const st=result.worldBattles;
  if(!st||String(st.scope?.account)!==c.account||Number(st.scope?.server)!==c.server||
     snapshot&&st.now<snapshot.now||
     (c.scene==='hmos'&&(!st.scope.online||!same(st.scope,c)||!same(result.profile,c)))||
     !safeProfile(result,c)||!same(st.scope,c))return false;
  snapshot=st;snapshotAt=Date.now();paint();return true;
 }
 async function refresh(){
  const c=context();
  if(!active||!MAPS.has(c.scene)||!c.account){if(layer)clear();return;}
  const sig=signature(c);
  if(sig!==lastSignature){clear();lastSignature=sig;}
  if(!makeLayer()||busy)return;
  // Slow connections: polling must not continually supersede the only reply.
  // A write or a scene change detaches this read before it can adopt a profile.
  if(checking)return checking.promise;
  const revision=seq,check=checking={};
  check.promise=(async()=>{
   try{
    const result=await api('/api/world-battles');
    if(result&&checking===check&&accept(result,c,revision)&&notice?.dataset.readError){
     notice.remove();notice=null;
    }
   }catch(e){
    if(checking===check&&revision===seq&&same(context(),c)&&!pending&&!receiptPanel){
     say(e.message||'世界玩法暂时连不上服务器');notice.dataset.readError='true';
    }
   }finally{if(checking===check)checking=null;}
  })();
  return check.promise;
 }
 async function act(body,retry=false){if(busy||!active||receiptPanel||(!retry&&pending?.action?.startsWith('boss-')))return;const c=context();if(!snapshot||!same(snapshot.scope,c)){say('正在确认当前场景，请稍后再试');refresh();return;}const request=retry?pending:{...body,...(combatDens.includes(c.scene)?{den:c.scene,station:c.server,...(c.scene==='hmos'?{teamId:c.teamId}:{})}:{}),requestId:uuid()};if(!request)return;pending=request;busy=true;checking=null;const revision=seq;paintDisabled();
  if(pickup(request)){
   notice?.remove();notice=null;
   setTimeout(()=>{if(revision===seq&&busy&&pending===request)say('正在确认领取……');},450);
  }else if(request.action.startsWith('boss-')){
   notice?.remove();notice=null;
   setTimeout(()=>{if(revision===seq&&busy&&pending===request)say('正在确认……');},500);
  }else say('正在确认……');
  try{
   const result=await api('/api/world-battles/action',{method:'POST',body:request});
   if(revision!==seq||!same(context(),c))return;
   const r=result.receipt||{};
   if((request.aimPhase||request.auto)&&(!shotReceipt(r,request)||!same(result.profile,c)||
      !same(result.worldBattles?.scope,c)))throw Error('未收到瞄准回执，请核对本次射击。');
   if(pickup(request)&&(!validReceipt(r,request)||result.worldBattles?.scope?.scene!==c.scene||
      result.profile?.scene!==c.scene||!same(result.profile,c)))throw Error('未收到领取回执，请重试。');
   busy=false;
   if(!accept(result,c,revision)){
    if(request.aimPhase||request.auto)throw Error('射击状态有变化，请核对本次射击。');
    if(pickup(request))throw Error('领取状态有变化，请重试。');
    pending=null;paintDisabled();return;
   }
   pending=null;paintDisabled();
   if(pickup(request)){collected(r,result.replayed);return;}
   if(request.action.startsWith('boss-')){
    if(!result.replayed&&r.action==='boss-hit'&&r.bossId===snapshot.boss?.id)impact(c.scene,r);
    if(!result.replayed&&r.action==='boss-hit'&&snapshot.boss?.state==='defeated'){
      // 小广播已经带上本人实收，不在右上角再弹第二次。
      notice?.remove();notice=null;return;
    }
    if(request.auto){
     const ammo=r.weapon==='fireball'?'火球':'冰弹';
     brief((result.replayed?'原射击已确认。':'')+ammo+'命中 −'+r.damage);
     return;
    }
    if(request.aimPhase){
     const outcome=r.damage?'命中 −'+r.damage:r.healed?'用错弹药，巨蚊兽回血 +'+r.healed:'用错弹药，巨蚊兽生命已满。';
     brief((result.replayed?'原射击已确认。':'')+outcome);return;
    }
    brief(result.replayed?'已确认上次操作，没有重复扣除':r.action==='boss-hit'?'命中 −'+r.damage:
      r.action==='boss-supply'?'补给 '+r.quantity+' 发，花费 '+r.cost+' 盒币':'召集成功，等巨蚊兽落地再出招。');
    return;
   }
   say(result.replayed?'已确认上次操作，没有重复扣除':r.action==='saolei-pick'?'果子已放进背包':'操作已保存');
  }catch(e){
   if(revision!==seq||!same(context(),c))return;
   busy=false;if(e.status>=400&&e.status<500&&!([408,425].includes(e.status)))pending=null;
   if(request.action==='basket-claim'&&!pending)giftMessage(e.message||'领取失败，请稍后再试。');
   else if(request.action.startsWith('boss-')&&!pending)brief(e.message||'操作暂时失败');
   else say(e.message||'回执暂未收到，请重试同一笔操作');
   paintDisabled();
  }
 }
 function paintDisabled(){
  for(const b of layer?.querySelectorAll('button[data-world-action]')||[]){
   const caught=b.dataset.worldAction==='boss-body'&&snapshot?.boss?.myGas?.state==='caught';
   b.disabled=!!(caught||busy||receiptPanel||pickup(pending)||pending?.action?.startsWith('boss-')||b.dataset.resting==='true'||b.dataset.requiresLive==='true'&&snapshot?.boss?.state!=='live');
  }
 }
 function control(key,cls,label,fn){let el=controls.get(key);if(!el?.isConnected){el=button(cls,label,fn);el.dataset.worldAction=key;layer.append(el);controls.set(key,el);}el.disabled=busy;return el;}
 function discard(prefix){for(const [key,el] of controls)if(key.startsWith(prefix)){el.remove();controls.delete(key);}}
 function labelText(){return context().scene==='boomzone'?'扫雷幸存奖励10盒币，每天最多30盒币':'击败奖励 15 盒币 · 每天最多 30 盒币';}
 function openCamp(dial=false){
  const c=context();
  if(c.scene!=='stonehenge')return;
  makeLayer();
  if(!snapshot||!same(snapshot.scope,c)){
   say('正在读取阵营账本');
   refresh().then(()=>{
    if(snapshot&&same(c,context())&&same(snapshot.scope,c))openCamp(dial);
   });
   return;
  }
  if(dial===true&&snapshot.camp.id&&root.BoxGame?.openIsland){
   closeCamp();root.BoxGame.openIsland('tasks','阵营复活任务');return;
  }
  returnFocus=document.activeElement;if(!campPanel){campPanel=node('section','lwb-camp');campPanel.id='stonehengeCampPanel';campPanel.setAttribute('role','dialog');campPanel.setAttribute('aria-label','巨石阵秘密阵营');campPanel.append(button('lwb-close','关闭',closeCamp),node('h2','','巨石阵的秘密'),node('p','lwb-rule','选择阵营，戴上本阵营帽参加巨蚊兽战斗。'),node('div','lwb-camp-choices'));layer.append(campPanel);}paintCamp();campPanel.querySelector('button')?.focus();}
 function closeCamp(){campPanel?.remove();campPanel=null;returnFocus?.focus?.();returnFocus=null;}
 function paintCamp(){if(!campPanel||!snapshot)return;const box=campPanel.querySelector('.lwb-camp-choices');box.replaceChildren();for(const c of snapshot.rules.camps){const b=button('lwb-camp-choice '+c.id,c.name,()=>act({action:'camp-choose',camp:c.id}));b.setAttribute('aria-label','选择'+c.name);b.dataset.worldAction='camp-'+c.id;b.disabled=busy;box.append(b);}let text=campPanel.querySelector('.lwb-camp-status');if(!text){text=node('p','lwb-camp-status');campPanel.append(text);}const c=snapshot.rules.camps.find(c=>c.id===snapshot.camp.id),left=Math.max(0,snapshot.camp.nextAt-snapshot.now);text.textContent=c?c.name+' · '+(left?Math.ceil(left/3600000)+'小时后可换':'可换阵营'):'点恐龙或土著选择阵营';let equip=campPanel.querySelector('.lwb-camp-equip');if(c&&!equip){equip=button('lwb-camp-equip','戴回本阵营帽',()=>act({action:'camp-equip'}));equip.dataset.worldAction='camp-equip';campPanel.append(equip);}if(equip)equip.disabled=busy;}
 function denGroup(scene){
  return snapshot.rules.boss.den?.groups.find(group=>group.rooms.includes(scene));
 }
 function paintDens(){
  for(const id of DENS){
   const gate=document.getElementById('gate'+id),caption=gate?.querySelector('small');
   if(!caption)continue;
   const info=snapshot.dens?.find(row=>row.scene===id);
   const seconds=info?.until?Math.max(1,Math.ceil((info.until-snapshot.now)/1000)):0;
   const text=({open:'可召集',live:'交战中 · '+info?.hp,warning:seconds+' 秒落地',
    rest:'休息 '+Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0')})[info?.state]||'连接中';
   if(caption.textContent!==text)caption.textContent=text;
   gate.dataset.status=info?.state||'wait';
   const group=denGroup(id);
   const infoText=group?group.label+'，攻略建议'+group.players+'人，本机也可单人，':'';
   if(group&&!gate.querySelector('.lwb-den-size')){
    const size=node('b','lwb-den-size',group.label+' · '+group.players+'人');
    gate.dataset.size=group.size;gate.appendChild(size);
    gate.title=infoText+'限时'+snapshot.rules.boss.den.liveMs/60000+'分钟';
   }
   gate.setAttribute('aria-label',Number(id.slice(3))+'号巨蚊洞，'+infoText+text);
  }
 }
 function showHud(){
  const was=controls.get('boss-sign'),panel=controls.get('boss-controls'),badge=controls.get('rule');
  if(!panel)return;
  if(combatDens.includes(context().scene)){
   panel.hidden=false;if(badge)badge.hidden=false;return;
  }
  if(!was)return;
  const fight=['warning','live'].includes(snapshot?.boss?.state);
  const visible=fight||manualHud;
  panel.hidden=!visible;if(badge)badge.hidden=!visible;
  was.setAttribute('aria-expanded',String(visible));was.hidden=fight;
 }
 function openSupplies(){
  if(context().scene==='ditch')openBoss();
 }
 function openBoss(){
  const c=context();
  if(!active||!(combatDens.includes(c.scene)||['volcano','ditch','dinosaur'].includes(c.scene)))return;
  manualHud=true;
  if(!snapshot||!same(snapshot.scope,c)){refresh();return;}
  showHud();
  const panel=controls.get('boss-controls');
  panel?.querySelector('.lwb-wear-camp,.lwb-summon')?.focus?.({preventScroll:true});
 }
 function bossSign(c){
  const sign=control('boss-sign','lwb-sign','',()=>{manualHud=!manualHud;showHud();});
  if(!sign.children.length){
   sign.setAttribute('aria-controls','wbHud');sign.setAttribute('aria-label','巨蚊兽出没，查看召集与补给');
   sign.title='巨蚊兽出没 · 点击查看召集与补给';
   sign.append(node('strong','','巨蚊兽出没'),node('i'));
   if(snapshot.encounter){
    for(const hour of snapshot.rules.boss.encounters.hours)sign.append(node('span','',hour+':00 – '+(hour+1)+':00'));
    sign.title='土鱼沟 · 戴阵营帽并备好弹药，点击查看场次';
   }else sign.append(node('span','','点击召集'),node('span','','火球 · 冰弹'));
  }
  sign.dataset.scene=c.scene;
  const current=snapshot.boss?.id;
  if(current&&current!==previousBoss){previousBoss=current;manualHud=false;}
 }
 function brief(text){
  say(text);
  const current=notice;
  setTimeout(()=>{
   if(notice===current&&!pending&&!busy&&current?.textContent===text){current.remove();notice=null;}
  },3200);
 }
 function impact(scene,r){
  const p=PERCH[scene];if(!p||!layer)return;
  const recovery=r.aimPhase&&r.damage===0;
  const cloud=node('i','lwb-hit-cloud'),n=node('b','lwb-hit-count'+(recovery?' lwb-heal':''),
    recovery?(r.healed?'+'+r.healed:'已满'):'−'+r.damage);
  for(const el of [cloud,n]){
   el.setAttribute('aria-hidden','true');
   el.style.left=p.left+75+'px';el.style.top=p.top+92+'px';layer.append(el);
   const done=()=>el.remove();el.addEventListener('animationend',done);setTimeout(done,1000);
  }
 }
 function campStatus(){
  const camp=snapshot.rules.camps.find(row=>row.id===snapshot.camp?.id);
  if(!camp)return {text:'到巨石阵点头骨，先加入一个阵营。'};
  const p=root.BoxAPI?.getProfile?.();
  if(p?.outfit?.hat!==camp.cap){
   const owns=p?.inventory?.caps?.some(row=>row[0]===camp.cap);
   return {text:owns?'戴好阵营帽才能参战。':'请到巨石阵重新领取阵营帽。',hat:owns?camp:null};
  }
  if(!snapshot.ammo.fireball&&!snapshot.ammo.icebomb)return {text:'还没有弹药，海滩和马里亚纳可领。'};
  const w=snapshot.encounter;
  if(w?.available)return {ready:true,text:'出没时段 · 满足条件后自动召集'};
  if(w?.open&&w.taken)return {ready:true,text:'本时段已出没，休息后可手动召集。'};
  if(w?.open&&snapshot.now>w.latest)return {ready:true,text:'本时段即将结束，仍可手动召集。'};
  if(context().scene==='hmos')return {ready:true,text:'本堂成员同站合击。冰克火，火克冰。'};
  if(combatDens.includes(context().scene))return {ready:true,text:'同站同洞一起打。冰克火，火克冰。'};
  return {ready:true,text:w?'出没时段外也可以手动召集。':'点击召集，同站同地图一起挑战。'};
 }
 async function wearCamp(hat){
  if(busy||pending||!root.BoxGame?.equipHat)return;
  const from=context(),revision=seq;busy=true;checking=null;paintDisabled();
  try{
   const changed=await root.BoxGame.equipHat(hat.cap);
   if(seq===revision&&same(context(),from))brief(changed?'已戴上'+hat.capName+'。':'装扮切换中，请稍后再试。');
  }catch(e){if(seq===revision&&same(context(),from))brief(e.message||'暂时不能换装');}
  finally{if(seq===revision){busy=false;paintDisabled();refresh();}}
 }
 function paintGas(b){
  const gas=b?.state==='live'&&b.myGas;
  let zone=controls.get('gas-zone'),tip=controls.get('gas-tip');
  if(!gas){
   zone?.remove();tip?.remove();
   controls.delete('gas-zone');controls.delete('gas-tip');return;
  }
  if(!zone?.isConnected){
   zone=node('div','lwb-gas-zone');zone.setAttribute('aria-hidden','true');
   zone.append(node('i','lwb-gas'));
   tip=node('div','lwb-gas-tip');tip.setAttribute('role','status');
   controls.set('gas-zone',zone);controls.set('gas-tip',tip);layer.append(zone,tip);
  }
  const seconds=Math.max(1,Math.ceil((gas.until-snapshot.now)/1000));
  const text=gas.state==='warning'?'快躲开脚下的绿圈！'+seconds+' 秒':
    gas.state==='caught'?'中了毒气！'+seconds+' 秒后再射击':'躲过了毒气！';
  if(tip.textContent!==text)tip.textContent=text;
  zone.dataset.state=tip.dataset.state=gas.state;
  Object.assign(zone.style,{left:gas.x-gas.radius+'px',top:gas.y-gas.radius+'px',
    width:gas.radius*2+'px',height:gas.radius*2+'px'});
 }
 function paintStanding(b){
  const s=b?.state==='defeated'&&b.myStanding;
  const prior=controls.get('boss-standing');
  if(!s||!s.place||!Array.isArray(s.leaders)||!s.leaders.length||snapshot.now>=b.restUntil){
   prior?.remove();controls.delete('boss-standing');return;
  }
  if(prior?.isConnected&&prior.dataset.id===b.id)return;
  prior?.remove();
  const card=node('section','lwb-den-ranking');
  card.dataset.id=b.id;card.setAttribute('aria-label','本场巨蚊兽伤害榜');
  card.append(node('strong','','本场前三 · '+s.players+' 人参战'));
  const table=node('ol');
  for(const {rank,damage,count} of s.leaders){
   const line=node('li');
   line.dataset.rank=String(rank);
   if(rank===s.place)line.classList.add('is-me');
   line.append(node('b','','第 '+rank+' 名'),node('span','',damage+' 点'),
    node('small','',count>1?count+' 人并列':rank===s.place?'我':''));
   table.append(line);
  }
  card.append(table,node('div','','我的伤害 '+b.myDamage+' · 第 '+s.place+' 名'),node('small','','本地按伤害排名，同分并列'));
  controls.set('boss-standing',card);layer.append(card);
 }
 function paintBoss(){
  const c=context(),b=snapshot.boss,r=snapshot.rules.boss;
  if(!combatDens.includes(c.scene)){
   if(!r.maps.includes(c.scene)){discard('boss');return;}
   if(c.scene==='volcano')layer.classList.add('mos-volcano');
   bossSign(c);
  }else layer.classList.add('mos-den');
  let ctl=controls.get('boss-controls');
  if(!ctl?.isConnected){
   ctl=node('div','lwb-boss-controls');ctl.id='wbHud';
   layer.append(ctl);controls.set('boss-controls',ctl);
   ctl.setAttribute('role','group');ctl.setAttribute('aria-label','巨蚊兽弹药');
  }
  const fight=b?.state==='live'||b?.state==='warning';
  if(aim&&(b?.id!==aim.id||b.state!=='live'))aim=null;
  const status=campStatus(),badge=controls.get('rule');
  const remaining=Math.max(0,Math.ceil(((b?.restUntil||0)-snapshot.now)/1000));
  const group=denGroup(c.scene);
  const seconds=fight?Math.max(0,Math.ceil((b.endsAt-snapshot.now)/1000)):0;
  const timeText=group?Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0'):seconds+' 秒';
  const counter=fight?(b.state==='warning'?'即将落地':'还剩 '+timeText):
     remaining?'休息中 '+remaining+' 秒':'召集巨蚊兽';
  if(badge){
   badge.replaceChildren(node('strong','',labelText()));
   if(group){
    const minutes=(fight?b.endsAt-b.liveAt:r.den.liveMs)/60000;
    const scale=fight&&b.maxHp!==group.hp?'原存档':group.label+' · 建议'+group.players+'人';
    const tag=node('span','lwb-den-tip',scale+' · '+minutes+'分钟 · 可单人');
    tag.dataset.size=group.size;badge.append(tag);
   }
   const tip=fight&&status.ready?
     (b.state==='warning'?'等巨蚊兽落地后再出招。':aimTip(b)):status.text;
   badge.append(node('span','',tip));
   if(b?.panda&&(fight||b.panda.won)){
    const found=b.panda;
    badge.append(node('strong','lwb-health',found.won?'健康蛋 · 去妞妞小庄':
      '健康蛋　冰弹 '+(found.icebomb?'✓':'○')+'　火球 '+(found.fireball?'✓':'○')));
   }
  }
  const state=[b?.id,b?.state,snapshot.ammo.fireball,snapshot.ammo.icebomb,!!remaining,status.hat?.cap].join('|');
  // Do not replace a button under a held pointer for each poll or damage tick.
  if(ctl.dataset.state!==state){
   ctl.dataset.state=state;
   const focusKey=document.activeElement?.dataset?.worldAction;
   ctl.replaceChildren();
   const add=(cls,text,key,fn)=>{
    const bt=button('lwb-ammo '+cls,text,fn);bt.dataset.worldAction='boss-'+key;ctl.append(bt);return bt;
   };
   if(!fight){
    const start=add('lwb-summon',counter,'start',()=>act({action:'boss-start'}));
    start.dataset.resting=String(!!remaining);
   }else ctl.append(node('b','lwb-time',counter));
   for(const weapon of ['fireball','icebomb']){
    const fire=weapon==='fireball',kind=fire?'fire':'ice',name=fire?'火球':'冰弹',key=fire?'1':'2';
    const a=add('wbSlot s-'+kind,'','hit-'+kind,()=>chooseAmmo(weapon));
    a.dataset.requiresLive='true';a.setAttribute('aria-label',key+' '+name+'，剩余'+snapshot.ammo[weapon]+'发');
    const well=node('span','wbWell'),image=node('img');image.src=ART[weapon];image.alt='';
    well.append(image,node('span','wbKey',key));a.append(well);
    const pill=node('div','wbPill p-'+kind);
    pill.append(node('span','wbLabel'),node('span','wbCount',snapshot.ammo[weapon]));ctl.append(pill);
    const text='补'+name+r.supplyQty+'发 · '+r.supplyPrice+'币';
    const supply=add('lwb-supply-'+kind,text,'supply-'+kind,()=>act({action:'boss-supply',weapon}));
    supply.title='用'+r.supplyPrice+'盒币补充'+r.supplyQty+'发'+name;
    ctl.append(node('span','wbHead h-'+kind));
   }
   if(status.hat)add('lwb-wear-camp','戴上'+status.hat.capName,'wear',()=>wearCamp(status.hat));
   if(focusKey&&!ctl.hidden)[...ctl.children].find(n=>n.dataset.worldAction===focusKey)?.focus({preventScroll:true});
  }
  ctl.className='lwb-boss-controls ph-'+(b?.phase||'norm');
  for(const [key,weapon] of [['fire','fireball'],['ice','icebomb']]){
   const active=aim?.weapon===weapon;
   const slot=ctl.querySelector('.s-'+key);
   if(!slot)continue;
   slot.setAttribute('aria-pressed',String(active));
   slot.dataset.mismatch=String(active&&wrongAmmo(b.phase,weapon));
   slot.title=active?'再点一次切回自动选弹':'选好弹药后点巨蚊兽';
  }
  const time=ctl.querySelector('.lwb-summon,.lwb-time');if(time)time.textContent=counter;
  showHud();
  let stage=controls.get('boss-stage');
  if(!stage?.isConnected){
   stage=node('div','wbLayer');stage.id='wbLayer';layer.append(stage);controls.set('boss-stage',stage);
  }
  paintGas(b);paintStanding(b);
  if(!b){stage.replaceChildren();delete stage.dataset.state;return;}
  const p=PERCH[c.scene],key=b.id+':'+b.state+(b.myLoot?':'+b.myLoot:'');
  if(stage.dataset.state!==key){stage.dataset.state=key;stage.replaceChildren();}
  if(b.state==='warning'){
   let warning=stage.querySelector('.lwb-boss-warning');
   if(!warning){
    warning=node('div','lwb-boss-warning');warning.setAttribute('role','status');stage.append(warning);
    for(let i=0;i<6;i++){
     const m=node('i','lwb-mosquito');m.setAttribute('aria-hidden','true');
     m.style.left=(p.left+i%3*85)+'px';m.style.top=(p.top+60+Math.floor(i/3)*65)+'px';
     m.style.animationDelay=-i*.15+'s';stage.append(m);
    }
   }
   const seconds=Math.max(0,Math.ceil((b.liveAt-snapshot.now)/1000));
   warning.textContent=seconds?'小广播：成群的蚊子出现了，巨蚊兽 '+seconds+' 秒后落地！':'巨蚊兽正在落地……';
   return;
  }
  if(b.state!=='live'){
   const elapsed=snapshot.now-(b.finishedAt??b.endsAt);
   const loot=b.state==='defeated'&&b.myReward!=null&&Object.hasOwn(lootNames,b.myLoot);
   if(elapsed>=(loot?60000:6000)){stage.replaceChildren();return;}
   if(!stage.children.length){
    const title=b.state==='defeated'?'巨蚊兽被击败了！':'巨蚊兽已经离开';
    const reward=b.myReward==null?'':b.myReward?' 获得 '+b.myReward+' 盒币。':' 今日盒币已达上限。';
    const stone=b.myStone?' 填海石 +1':b.myStone===false?' 背包满，未获填海石。':'';
    stage.append(node('div','lwb-boss-result',title+reward+stone+(b.panda?.won?'　健康蛋 · 去妞妞小庄':'')));
    if(loot){
     const text='拾取'+lootNames[b.myLoot];
     const drop=button('lwb-remains','',()=>{
      if(snapshot?.boss?.id!==b.id||snapshot.boss.myLoot!==b.myLoot||!same(c,context()))return;
      act({action:'boss-loot',bossId:b.id,item:b.myLoot,scene:c.scene,server:c.server});
     });
     drop.dataset.worldAction='loot';
     drop.setAttribute('aria-label','巨蚊兽残骸，'+text);
     drop.title='点残骸拾取，错过可回巨石阵补领。';
     drop.style.left=(p.left+56)+'px';drop.style.top=(p.top+50)+'px';
     const token=node('img');token.src='/legacy/UI/item/'+b.myLoot+'.svg';token.alt='';
     drop.append(node('i','lwb-fallen'),token,node('b','',text));
     stage.append(drop);
    }
   }
   return;
  }
  let boss=stage.querySelector('.wbBoss');
  if(!boss){
   boss=button('wbBoss','',()=>shoot(b.id));boss.dataset.worldAction='boss-body';
   boss.style.left=p.left+'px';boss.style.top=p.top+'px';boss.append(node('i','lwb-gas'));
   const hp=node('div','lwb-boss-hp');
   hp.style.left=p.left+'px';hp.style.top=Math.max(54,p.top-12)+'px';
   const rail=node('div','lwb-hp-rail HPBar'),fill=node('span');fill.id='HPBar';
   const call=node('span','lwb-element-call');
   call.setAttribute('role','status');call.setAttribute('aria-live','polite');
   call.style.left=(p.left+294)+'px';
   call.style.top=(c.scene==='volcano'?127:Math.max(68,p.top+20))+'px';
   rail.append(fill);hp.append(node('b','lwb-hp-label'),rail);stage.append(boss,hp,call);
  }
  const call=stage.querySelector('.lwb-element-call');
  if(call.dataset.phase!==b.phase){
   call.dataset.phase=b.phase;
   call.textContent=({norm:'普通！两种都行',ice:'冰！快用火球',fire:'火！快用冰弹'})[b.phase]||'';
  }
  boss.className='wbBoss wb-'+b.phase;
  boss.setAttribute('aria-label','攻击巨蚊兽，剩余'+b.hp+'点生命。'+aimTip(b));
  boss.title=aimTip(b);
  stage.querySelector('.lwb-hp-label').textContent='巨蚊兽 '+b.hp+'/'+b.maxHp+' · '+({norm:'普通',ice:'冰属性',fire:'火属性'}[b.phase]||'');
  stage.querySelector('#HPBar').style.width=Math.max(0,Math.min(100,b.hp/b.maxHp*100))+'%';
 }
 const wrongAmmo=(phase,w)=>phase==='fire'&&w==='fireball'||phase==='ice'&&w==='icebomb';
 function aimTip(b){
  if(!aim)return '1、2 选弹，再点怪。直接点怪自动选弹。';
  const fire=aim.weapon==='fireball';
  if(wrongAmmo(b.phase,aim.weapon))return (fire?'火球':'冰弹')+'会让它回血！改选'+(fire?'冰弹':'火球')+'。';
  return (fire?'已选火球':'已选冰弹')+'，点怪发射。再选一次取消。';
 }
 function shotReceipt(r,q){
  if(!r?.id||r.requestId!==q.requestId||r.action!==q.action||r.bossId!==q.bossId)return false;
  const rules=snapshot.rules.boss;
  if(q.auto){
   if(r.auto!==true||r.aimPhase!==undefined||!['norm','ice','fire'].includes(r.phase))return false;
   const actual=r.phase==='norm'?q.weapon:r.phase==='fire'?'icebomb':'fireball';
   return r.weapon===actual&&Number.isInteger(r.damage)&&r.damage>0&&r.damage<=rules.damage;
  }
  if(r.auto!==undefined||r.aimPhase!==q.aimPhase||r.weapon!==q.weapon)return false;
  return wrongAmmo(q.aimPhase,q.weapon)?
   r.damage===0&&Number.isInteger(r.healed)&&r.healed>=0&&r.healed<=rules.heal:
   r.healed===0&&Number.isInteger(r.damage)&&r.damage>0&&r.damage<=rules.damage;
 }
 function chooseAmmo(weapon){
  const b=snapshot?.boss;
  if(b?.state!=='live'||busy||pending||receiptPanel||!same(snapshot.scope,context()))return;
  if(aim?.weapon===weapon)aim=null;
  else if(!snapshot.ammo[weapon]){brief('这类弹药用完了，先补给吧。');return;}
  else aim={id:b.id,weapon};
  paintBoss();paintDisabled();
 }
 function shoot(id){
  const b=snapshot?.boss;
  if(b?.state!=='live'||busy||pending||receiptPanel||id!==b.id)return;
  if(b.myGas?.state==='caught')return;
  const best=b.phase==='fire'?'icebomb':b.phase==='norm'&&!snapshot.ammo.fireball?'icebomb':'fireball';
  if(aim&&aim.id===id){
   if(!snapshot.ammo[aim.weapon]){brief('这类弹药用完了，先补给或换弹吧。');return;}
   act({action:'boss-hit',bossId:id,weapon:aim.weapon,aimPhase:b.phase});
  }else act({action:'boss-hit',bossId:id,weapon:best,auto:true});
 }
 function sprite(account){if(account===context().account)return document.getElementById('move');return [...document.querySelectorAll('#mapContainer .sprite[data-account]')].find(el=>el.dataset.account===account)||null;}
 function paintPlayers(s){const want=new Set();for(const m of s.members){const el=sprite(m.account);if(!el)continue;want.add(m.account);let suit=suits.get(m.account);if(!suit||suit.parentNode!==el){suit?.remove();suit=node('div','lwb-suit');el.append(suit);suits.set(m.account,suit);}suit.className='lwb-suit lwb-suit-'+m.suit;el.classList.add('lwb-suited');el.classList.toggle('lwb-holding',s.holder===m.account);const fx=s.fx.find(f=>f.account===m.account);el.classList.toggle('lwb-speed-up',fx?.kind==='up');el.classList.toggle('lwb-speed-down',fx?.kind==='down');let flame=el.querySelector('.lwb-boost-flame');if(fx?.kind==='up'&&!flame){flame=node('iframe','lwb-boost-flame');flame.title='加速火苗';flame.src='/legacy/wear/prop/saolei/flame.html?fit=90';el.append(flame);}else if(fx?.kind!=='up')flame?.remove();}
  for(const [a,n] of suits)if(!want.has(a)){n.parentNode?.classList.remove('lwb-holding','lwb-speed-up','lwb-speed-down','lwb-suited');n.parentNode?.querySelector('.lwb-boost-flame')?.remove();n.remove();suits.delete(a);}
 }
 function boom(e){const actor=sprite(String(e.account));if(!actor)return;const effect=node('iframe','lwb-explosion');effect.title='雷泡泡爆炸';effect.src='/legacy/wear/prop/saolei/boom.html?fit=300';effect.style.left=(parseFloat(actor.style.left||'0')-130)+'px';effect.style.top=(parseFloat(actor.style.top||'0')-165)+'px';layer?.append(effect);fxLayers.add(effect);setTimeout(()=>{effect.remove();fxLayers.delete(effect);},1000);}
 function flyBubble(from,to){const a=sprite(from),b=sprite(to);if(!a||!b||!layer)return;const ball=node('div','lwb-flying-bubble');const x=parseFloat(a.style.left||'0'),y=parseFloat(a.style.top||'0');ball.style.left=(x-8)+'px';ball.style.top=(y-12)+'px';ball.style.setProperty('--lwb-dx',(parseFloat(b.style.left||'0')-x)+'px');ball.style.setProperty('--lwb-dy',(parseFloat(b.style.top||'0')-y)+'px');layer.append(ball);fxLayers.add(ball);setTimeout(()=>{ball.remove();fxLayers.delete(ball);},350);}
 let heroes=null;
 function closeHeroes(){
  heroes?.box.remove();heroes=null;
  const stone=controls.get('sl-heroes');
  stone?.setAttribute('aria-expanded','false');
  stone?.focus();
 }
 function openHeroes(){
  if(heroes?.box.isConnected){closeHeroes();return;}
  if(context().scene!=='boomzone'||!same(snapshot?.scope,context()))return;
  const box=node('section','lwb-heroes'),content=node('div','lwb-heroes-content');
  box.setAttribute('role','dialog');box.setAttribute('aria-label','雷区英雄榜');
  content.setAttribute('aria-live','polite');
  const reload=button('lwb-heroes-refresh','刷新',loadHeroes);
  const close=button('lwb-heroes-close','关闭',closeHeroes);
  box.append(node('h2','','雷区英雄榜'),content,
   node('small','','传雷淘汰对方，全队积 1 分，幸存者各记 1 胜。旧战绩只计个人，胜场相同先达到的在前。'),
   reload,close);
  heroes={box,content,reload,read:0};
  controls.get('sl-heroes').setAttribute('aria-expanded','true');
  layer.append(box);close.focus();loadHeroes();
 }
 async function loadHeroes(){
  const view=heroes,c=context();
  if(!view?.box.isConnected||c.scene!=='boomzone')return;
  const read=++view.read,valid=()=>heroes===view&&view.box.isConnected&&read===view.read&&same(c,context());
  view.reload.disabled=true;
  if(!view.content.children.length)view.content.append(node('p','','正在翻开英雄榜…'));
  try{
   const data=await api('/api/world-battles/heroes');
   if(!valid())return;
   if(!same(c,data?.scope))throw Error('scene');
   const {teams,top,me}=data;
   const scores=node('div','lwb-team-scores');
   scores.append(node('b','','紫队 '+teams.purple+' 分'),node('b','','红队 '+teams.red+' 分'));
   const mine=node('p','',me.rank?'我的战绩：'+me.wins+' 胜 · 第 '+me.rank+' 名':'我的战绩：还未获胜');
   const list=node('ol','');
   top.forEach((r,i)=>{
    const row=node('li',r.mine?'is-me':'');
    row.append(node('b','',i+1),node('span','',r.name),node('strong','',r.wins+' 胜'));list.append(row);
   });
   view.content.replaceChildren(scores,mine,top.length?list:node('p','','还没人上榜，来传第一颗雷泡泡吧！'));
   view.reload.textContent='刷新';
  }catch{
   if(!valid())return;
   view.content.replaceChildren(node('p','','暂时读不到榜单，请重试。'));view.reload.textContent='重试';
  }finally{if(valid())view.reload.disabled=false;}
 }
 function paintSaolei(){const s=snapshot.saolei,c=context();if(c.scene!=='boomzone'){discard('sl');clearSuits();return;}
  for(const [suit,p] of Object.entries(PICKS)){const b=control('sl-pick-'+suit,'lwb-pick lwb-pick-'+suit,'',()=>{const me=snapshot?.saolei.members.find(m=>m.account===context().account);act(me?.suit===suit?{action:'saolei-leave'}:{action:'saolei-join',suit});});b.id='saoleiPick'+suit[0].toUpperCase()+suit.slice(1);b.style.left=(p.x-33)+'px';b.style.top=(p.y-30-1.40625)+'px';b.setAttribute('aria-label',p.label+'，点击加入或脱下');b.dataset.tooltip=p.label+'：点击穿上加入队伍';}
  const stone=control('sl-heroes','lwb-stone','英雄榜',openHeroes);
  stone.setAttribute('aria-expanded',String(!!heroes?.box.isConnected));
  let panel=controls.get('sl-status');if(!panel?.isConnected){panel=node('section','lwb-saolei-panel');panel.setAttribute('aria-label','扫雷大作战');layer.append(panel);controls.set('sl-status',panel);}const scroll=panel.scrollTop;panel.replaceChildren(node('b','','扫雷大作战'),node('p','',s.phase==='active'?'雷泡泡正在传递，点同场队员传出去':s.phase==='rest'?'本场结束，正在休息':'穿上两色扫雷服，等待双方队员'));
  const me=s.members.find(m=>m.account===c.account);for(const m of s.members){const row=node('div','lwb-saolei-member '+m.suit);row.append(node('span','',(m.suit==='purple'?'紫队 ':'红队 ')+m.name+(m.account===s.holder?' · 抱着雷泡泡':'')));if(s.holder===c.account&&m.account!==c.account){const pass=button('lwb-pass','传给他',()=>act({action:'saolei-pass',roundId:s.id,target:m.account}));pass.dataset.worldAction='saolei-pass';pass.disabled=busy;row.append(pass);}for(const fruit of ['huoluoluo','dongdongguo'])if(me&&snapshot.fruits[fruit]>0){const use=button('lwb-fruit',fruit==='huoluoluo'?'加速果':'减速果',()=>act({action:'saolei-fruit',fruit,target:m.account}));use.dataset.worldAction='saolei-fruit';use.disabled=busy;row.append(use);}panel.append(row);}
  if(me){const leave=button('lwb-leave','脱下扫雷服',()=>act({action:'saolei-leave'}));leave.dataset.worldAction='saolei-leave';leave.disabled=busy;panel.append(leave);}panel.append(controls.get('rule'),node('small','','引信由服务器保管。离场或断线取消本场，不发奖励。'));panel.scrollTop=scroll;
  for(const [key,el] of controls)if(key.startsWith('sl-drop-')&&!s.drops.some(d=>'sl-drop-'+d.id===key)){el.remove();controls.delete(key);}for(const d of s.drops){const b=control('sl-drop-'+d.id,'lwb-drop',d.fruit==='huoluoluo'?'火萝萝':'冻冻果',()=>act({action:'saolei-pick',dropId:d.id}));b.style.left=(d.nx*1024-17)+'px';b.style.top=(267+d.ny*(630-267)-34)+'px';b.style.backgroundImage='url("'+ART[d.fruit]+'")';b.setAttribute('aria-label','捡起'+b.textContent);}
  if(lastHolder&&s.holder&&lastHolder!==s.holder)flyBubble(lastHolder,s.holder);lastHolder=s.holder||'';paintPlayers(s);
  for(const e of s.events){if(events.has(e.id))continue;events.add(e.id);if(snapshot.now-e.at>15000)continue;if(e.kind==='boom'){boom(e);say(e.name+' 的雷泡泡炸了，被送到火焰山');}if(heroes&&e.kind==='end'&&e.reason==='elimination')loadHeroes();if(e.kind==='reward'&&String(e.account)===c.account)say('本场幸存奖励 '+e.coins+' 盒币，已由服务器入账');}if(events.size>200)events=new Set([...events].slice(-100));
 }
 function paint(){if(!snapshot||!layer||!same(snapshot.scope,context()))return;if(context().scene==='mosNest'){paintDens();return;}if(SUPPLY_ROOMS.has(context().scene)){paintPickups(context());paintDisabled();return;}if(context().scene==='volcano')paintPickups(context());let note=controls.get('rule');if(!note?.isConnected){note=node('div','lwb-rule-badge',labelText());layer.append(note);controls.set('rule',note);}paintCamp();paintBoss();paintSaolei();paintDisabled();}
 function sceneChanged(){const c=context();if(signature(c)!==lastSignature){clear();lastSignature=signature(c);}refresh();}
 function speedOf(account){if(context().scene!=='boomzone'||!snapshot)return 1;const a=account==='move'?context().account:String(account),fx=snapshot.saolei.fx.find(f=>f.account===a&&f.ms>Date.now()-snapshotAt);return fx?(snapshot.rules.saolei.fxSpeed[fx.kind]||1):1;}
 // Public saolei.js WALLS, measured against its 2026-10-19 1024x645 map.
 // Arguments are avatar feet in container coordinates, not top-left positions.
 const WALLS=[[0,0,1024,132],[828,52,1024,212],[683,133,794,298],[0,133,285,248],[0,248,375,480],[0,480,1024,645]];
 function clipWalk(scene,from,to){
  // 两排洞门画在石壁上。角色留在台阶前，不钻到门牌背后。
  if(scene==='mosNest')return {x:Math.min(929,Math.max(184,to.x)),y:Math.min(520,Math.max(493,to.y))};
  if(scene!=='boomzone')return to;const dx=to.x-from.x,dy=to.y-from.y;if(!dx&&!dy)return to;let best=null;for(const v of WALLS){const w=[v[0],v[1]-1.40625,v[2],v[3]-1.40625];if(from.x>w[0]&&from.x<w[2]&&from.y>w[1]&&from.y<w[3])continue;let low=0,high=1,miss=false;for(let axis=0;axis<2;axis++){const at=axis?from.y:from.x,d=axis?dy:dx,min=w[axis],max=w[axis+2];if(Math.abs(d)<1e-6){if(at<=min||at>=max){miss=true;break;}continue;}let a=(min-at)/d,b=(max-at)/d;if(a>b)[a,b]=[b,a];low=Math.max(low,a);high=Math.min(high,b);if(low>high){miss=true;break;}}if(!miss&&low>0&&low<=1&&(best===null||low<best))best=low;}if(best===null)return to;const t=best-Math.min(best,2/Math.hypot(dx,dy));return {x:from.x+dx*t,y:from.y+dy*t};}
 function configure(value={}){options={...options,...value};if(active)return;active=true;poll=setInterval(()=>{if(document.visibilityState!=='hidden'&&(!SUPPLY_ROOMS.has(context().scene)||!snapshot||Date.now()-snapshotAt>=30000))refresh();},1500);refresh();}
 function destroy(){active=false;clearInterval(poll);poll=null;clear();lastSignature='';}
 root.LocalWorldBattles={configure,refresh,sceneChanged,openCamp,openSupplies,openBoss,close(){closeCamp();dismissReceipt();manualHud=false;showHud();},clear,destroy,speedOf,clipWalk};
 root.addEventListener('box:scenechanged',sceneChanged);root.addEventListener('pagehide',destroy);root.addEventListener('box:world-battle-updated',refresh);
 document.addEventListener('keydown',e=>{if(!active||e.altKey||e.ctrlKey||e.metaKey||e.target?.closest?.('input,textarea,[contenteditable="true"]'))return;if(e.key==='Escape'){if(heroes){e.stopPropagation();closeHeroes();}else if(receiptPanel){e.stopPropagation();dismissReceipt();}else{closeCamp();manualHud=false;showHud();}return;}if(receiptPanel||e.repeat||e.isComposing||e.defaultPrevented)return;if(['1','2'].includes(e.key)&&snapshot&&(snapshot.rules.boss.maps.includes(context().scene)||combatDens.includes(context().scene))){e.preventDefault();chooseAmmo(e.key==='1'?'fireball':'icebomb');}});
 document.addEventListener('click',e=>{if(!active||context().scene!=='boomzone'||snapshot?.saolei.holder!==context().account)return;const el=e.target?.closest?.('#mapContainer .sprite');if(!el)return;const a=el.id==='move'?context().account:el.dataset.account;if(a&&a!==context().account&&snapshot.saolei.members.some(m=>m.account===a)){e.preventDefault();e.stopPropagation();act({action:'saolei-pass',roundId:snapshot.saolei.id,target:a});}},true);
})(window);
