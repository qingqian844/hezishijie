// 昆塔山洞 · 面具、开放时段和战斗均由隐卫存档核对。场内只显示已确认的回合。
(function(root){
 'use strict';
 const host=root.parent||root,api=host.BoxAPI||root.BoxAPI,app=document.getElementById('tower-app');
 const profile=()=>api.getProfile(),listeners=[];
 const listen=(target,event,fn)=>{target.addEventListener(event,fn);listeners.push(()=>target.removeEventListener(event,fn));};
 const number=n=>Number.isSafeInteger(n)&&n>=0,token=v=>typeof v==='string'&&/^[a-zA-Z0-9_-]{8,80}$/.test(v);
 const names={stamina:'体力',strength:'力量',agility:'敏捷'};
 const outcomes={won:'挑战胜利',lost:'挑战失败',expired:'训练超时','scope-left':'已离开训练营',abandoned:'已收招'};
 const moves={attack:'攻击',defend:'格挡',focus:'凝神'};
 const origin=root.location.origin,post=data=>host.postMessage(data,origin);
 let account,server,closed=false,busy=false,failed=false,retry=null,revision=-1,serial=0,screen=0;
 let k,c,view='lobby',selection=null,notice='',clock=0,tick=0,timer=0,arena=null,animating=false;
 const current=()=>{
  const p=profile();
  return !closed&&account&&p?.account===account&&p.server===server&&p.scene==='9'&&!p.visitOwner&&!p.visitTeamId&&
   (!host.BoxScenes?.current||host.BoxScenes.current==='9');
 };
 const ready=()=>current()&&(!host.BoxOnline||host.BoxOnline.ready&&host.BoxOnline.room?.scene==='9'&&host.BoxOnline.room.server===server);
 const blocked=()=>!current()||busy||animating||!!retry||failed||document.hidden;
 const time=()=>clock+Math.max(0,performance.now()-tick);
 const stopMotion=()=>{animating=false;arena?.motion?.destroy();arena=null;};
 function stop(){
  closed=true;serial++;screen++;clearTimeout(timer);stopMotion();
  for(const off of listeners.splice(0))off();
  app.replaceChildren();
 }
 function element(tag,cls,text){
  const e=document.createElement(tag);if(cls)e.className=cls;
  if(text!==undefined)e.textContent=String(text);return e;
 }
 function button(label,fn,cls='',disabled=false){
  const el=element('button','camp-btn '+cls,label),epoch=screen;
  el.type='button';el.disabled=!!disabled;
  el.addEventListener('click',()=>{if(epoch===screen&&!el.disabled&&current())fn();});
  return el;
 }
 const close=()=>post({type:'box-world-close-game'});
 const option=key=>c?.options.find(o=>o.key===key);
 function owned(row){return k.bag.find(item=>item.itemId===row.mask.itemId);}
 const eligible=row=>c.open&&!c.earned&&!owned(row);
 const sameMask=(a,b)=>a?.name===b?.name&&a?.itemId===b?.itemId;
 const inBag=(m,data)=>!!m&&token(m.instanceId)&&data.bag.some(i=>i.instanceId===m.instanceId&&i.itemId===m.itemId&&i.type==='mask');
 function validBattle(b,slot,data){
  const row=slot.options.find(o=>o.key===b.target?.key);
  if(!row||!token(b.id)||!['practice','challenge'].includes(b.mode)||b.scene!=='9'||
   !number(b.turn)||!number(b.rules?.maxTurns)||b.turn>b.rules.maxTurns||!number(b.playerHp)||!number(b.enemyHp)||
   !number(b.playerMaxHp)||b.playerHp>b.playerMaxHp||b.enemyHp>row.maxHp||!number(b.combat?.attackDamage)||
   !number(b.startedAt)||!number(b.nextTurnAt)||!number(b.expiresAt)||b.expiresAt<=b.startedAt||
   !number(b.day)||!Array.isArray(b.log)||b.target.period!==row.period||b.target.power!==row.power||
   b.turn&&(!Object.hasOwn(moves,b.last?.move)||b.last.heavy!==(b.turn%row.period===0)))return false;
  if(b.mode==='challenge'&&(b.start!==b.day*86400000+18000000||b.end!==b.start+10800000||b.startedAt<b.start||b.startedAt>=b.end))return false;
  if(b.status==='active')return b.server===server&&data.busy&&b.receipt===null&&b.enemyHp>0&&b.playerHp>0&&b.turn<b.rules.maxTurns;
  const r=b.receipt;
  if(!Object.hasOwn(outcomes,b.status)||r?.id!=='camp:'+b.id||r.kind!=='camp'||r.outcome!==b.status||
   r.day!==b.day||r.turns!==b.turn||r.mode!==b.mode||r.drill!==row.key)return false;
  if(b.status==='won'&&(b.enemyHp||!b.playerHp||!b.attacks))return false;
  if(b.status==='lost'&&(b.playerHp&&b.turn<b.rules.maxTurns||!b.enemyHp))return false;
  if(b.status==='won'&&b.mode==='challenge')return inBag(r.mask,data)&&sameMask(r.mask,row.mask)&&
   (b.day!==slot.day||slot.earned?.instanceId===r.mask.instanceId);
  return !r.mask;
 }
 function verified(result,body){
  const {kunta:data,camp:slot,serverTime:at}=result;
  if(!number(at))return false;
  if(data===null)return !slot&&!body;
  if(!data||data.account!==account||!number(data.revision)||data.revision<(k?.revision??0)||!Array.isArray(data.bag)||
    !slot||slot.day!==Math.floor((at+28800000)/86400000)||slot.start!==slot.day*86400000+18000000||
    slot.end!==slot.start+10800000||slot.open!==(at>=slot.start&&at<slot.end)||
    !Array.isArray(slot.options)||slot.options.length!==3||new Set(slot.options.map(o=>o.key)).size!==3)return false;
  for(const row of slot.options){
   if(!Object.hasOwn(names,row.key)||!number(row.power)||!row.power||!number(row.maxHp)||!row.maxHp||!number(row.period)||row.period<2||
    row.mask?.itemId!=='mask:camp-'+row.key||row.mask.name!==names[row.key]+'面具'||row.mask.type!=='mask'||!number(row.mask.bonuses?.[row.key]))return false;
  }
  if(slot.earned&&(!slot.options.some(r=>sameMask(r.mask,slot.earned))||!inBag(slot.earned,data)))return false;
  const b=slot.battle;
  if(b!==null&&!validBattle(b,slot,data))return false;
  if(!body)return true;
  if(data.revision<=body.expectedRevision)return false;
  if(body.action==='equip')return result.replayed||data.loadout.mask?.instanceId===body.instanceId;
  // A retry may have arrived after another client already moved on. Only
  // display the current snapshot, never play the prior receipt on its own.
  if(result.replayed&&data.revision>body.expectedRevision+1)return true;
  if(body.action==='startCamp')return b?.status==='active'&&b.turn===0&&b.target.key===body.drill&&b.mode===body.mode&&b.day===body.day;
  if(!b||body.campId!==b.id||b.turn!==body.turn+(body.action==='campTurn'?1:0))return false;
  if(body.action==='campTurn'?b.last.move!==body.move:b.status!=='abandoned')return false;
  const r=result.campReceipt;
  return b.status==='active'?!r:r?.id===b.receipt.id&&r.outcome===b.status&&r.mask?.instanceId===b.receipt.mask?.instanceId;
 }
 function pause(){
  clearTimeout(timer);
  for(const btn of app.querySelectorAll('button'))btn.disabled=true;
  app.setAttribute('aria-busy','true');
 }
 async function sync(body=null,why=''){
  if(!current()||busy||animating||retry&&retry!==body)return;
  if(body&&!ready()){
   notice='请等昆塔山洞重新连上，再确认这一笔。';render();return;
  }
  const n=++serial,prior=c?.battle;
  busy=true;pause();notice=why;
  let play=false,refresh=false;
  try{
   const result=await api.request('/api/kunta'+(body?'/action':''),{adoptProfile:false,...body&&{method:'POST',body}});
   if(n!==serial||!current())return;
   if(!verified(result,body))throw Error('回合与背包记录未能对应，请重新核对。');
   clock=result.serverTime;tick=performance.now();k=result.kunta;c=result.camp;
   failed=false;retry=null;selection=null;
   if(!body&&revision>(k?.revision??0))throw Error('隐卫资料已更新，请重新读取。');
   const b=c?.battle;
   play=body?.action==='campTurn'&&!result.replayed&&prior?.id===b?.id&&b?.turn===prior.turn+1&&!!arena;
   view=b?.status==='active'?'fight':b&&(body||prior?.status==='active'||view==='result')?'result':'lobby';
   if(body?.action==='equip')notice=k.loadout.mask?.instanceId===body.instanceId?'面具已戴上。':'装备已经变化，请查看当前面具。';
  }catch(error){
   if(n!==serial||!current())return;
   notice=error.message||'暂时未收到回应。';
   if(!body)failed=true;
   else if(!error.status||error.status>=500)retry=body;
   else{retry=null;refresh=true;}
  }finally{
   if(n===serial&&current()){
    busy=false;app.removeAttribute('aria-busy');
    if(refresh||!failed&&!retry&&revision>(k?.revision??0))sync(null,notice);
    else if(play)animate(prior,c.battle);
    else render();
   }
  }
 }
 function act(action,fields={}){
  if(blocked()||!k)return;
  if(action!=='equip'&&!ready()){notice='请等昆塔山洞连接成功后再操作。';render();return;}
  const requestId=Array.from(root.crypto.getRandomValues(new Uint8Array(16)),n=>n.toString(16).padStart(2,'0')).join('');
  sync({action,requestId,expectedRevision:k.revision,...action!=='equip'&&{server},...fields});
 }
 function change(next,row=null){
  if(blocked())return;selection=row;view=next;notice='';render();
 }
 function arenaFor(b){
  if(arena?.key===b.id)return;
  stopMotion();app.replaceChildren();
  const row=option(b.target.key);
  arena=root.BoxBattleBoard.arena({app,key:b.id,battleId:b.id,label:'隐卫训练营',art:'temple',alt:'练武场',
   me:{name:profile().name,avatar:k.avatar,level:k.level,stamina:b.playerMaxHp,loadout:k.loadout,capMask:b.combat.capMask},
   enemy:{name:row.name,level:1,stamina:row.maxHp,loadout:{mask:row.mask}}});
 }
 function animate(old,b){
  if(document.hidden||!arena?.motion||root.matchMedia?.('(prefers-reduced-motion: reduce)').matches){render();return;}
  const stage=arena,move=b.last.move,hp={me:old.playerHp,enemy:old.enemyHp};
  const live=()=>current()&&animating&&arena===stage&&c.battle===b;
  const done=()=>{
   if(!live())return;
   animating=false;
   if(revision>k.revision)sync();else render();
  };
  animating=true;stage.live.replaceChildren();
  const played=stage.motion.playTurn({key:b.id+':'+b.turn,move,snapshot:b,
   playerMove:move==='defend'?'guard':b.turn%2?'punch':'kick',enemyMove:b.last.heavy?'wheel':'punch',
   enemyDamage:old.enemyHp-b.enemyHp,playerDamage:Math.max(0,old.playerHp-b.playerHp),
   playerHeal:Math.max(0,b.playerHp-old.playerHp),counter:b.enemyHp>0},{
    onImpact(side){if(live()){hp[side]=side==='me'?b.playerHp:b.enemyHp;stage.update(hp);}},onDone:done
   });
  if(!played)done();
 }
 function modal(title){
  const panel=element('section','camp-panel');
  panel.setAttribute('aria-label',title);panel.append(element('h1','',title));
  app.append(panel);return panel;
 }
 function actions(panel,...buttons){
  const row=element('div','camp-actions');row.append(...buttons);panel.append(row);
 }
 function badge(row){
  const img=element('img','camp-face');
  img.src='assets/kunta-equipment-v1/mask-camp-'+row.key+'.svg';img.alt=row.mask.name;img.draggable=false;
  return img;
 }
 function lobby(){
  const panel=element('section','camp-book'),head=element('header');
  app.append(panel);head.append(element('h1','','隐卫训练营'),element('span','camp-hours','北京时间 13:00–16:00'));
  panel.append(head);
  const held=c.options.every(owned);
  const title=held?'三张面具已集齐，可以继续练习。':c.earned?'今天已得到'+c.earned.name+'，明天再来挑战吧。':
   c.open?'挑战已开放，选一张还没收集的面具吧！':'现在可以热身，开放时段内再开挑战可得面具。';
  panel.append(element('p','camp-overview',title));
  const list=element('div','camp-lineup');panel.append(list);
  for(const row of c.options){
   const card=element('article','camp-card '+row.key),item=owned(row);
   const tag=item?item.equippedSlot==='mask'?'佩戴中':'已收藏':eligible(row)?'胜利可得':'待收集';
   const tagBox=element('span','camp-flag',tag);
   card.append(tagBox,badge(row),element('h2','',row.mask.name),
    element('div','camp-bonus',names[row.key]+' +'+row.mask.bonuses[row.key]),
    element('p','',row.name+'　体力 '+row.maxHp),
    element('p','','每 '+row.period+' 回合重击一次'),
    button((eligible(row)?'挑战':'练习')+' · '+names[row.key],()=>change('check',row),'major',k.busy));
   list.append(card);
  }
  panel.append(element('p','camp-local','本地规则　每天首场正式胜利得 1 张所选面具。练习无奖，均不耗精力、不计经验。'));
  actions(panel,button('返回山洞',close),button('刷新',()=>sync()),...(c.battle?[button('上场结果',()=>change('result'))]:[]));
  if(k.busy)notice='请先结束其他战斗。';
 }
 function confirm(){
  const row=selection,win=eligible(row),panel=modal(win?'正式挑战':'自由练习');
  panel.append(badge(row),element('h2','',row.name+'　体力 '+row.maxHp),
   element('p','','每 '+row.period+' 回合重击一次，打出 '+row.power*3+' 点伤害。格挡只受 1 点。'),
   element('p','','18 回合内击倒对手。每场可凝神恢复 22 点体力一次。'),
   element('p','camp-instruction',win?'胜利后获得'+row.mask.name+'，开战后 10 分钟内有效。':'本场为练习，不消耗领取机会，也不发奖。'));
  actions(panel,button('再想想',()=>change('lobby')),button(win?'确认挑战':'开始练习',()=>{
   if(c.open!==(time()>=c.start&&time()<c.end))return sync(null,'时段已改变，请重新选择。');
   act('startCamp',{drill:row.key,day:c.day,mode:win?'challenge':'practice',confirmed:true});
  },'major'));
 }
 function fight(){
  const b=c.battle,round=b.turn+1,heavy=round%b.target.period===0;
  arenaFor(b);arena.update({me:b.playerHp,enemy:b.enemyHp});
  const mode=b.mode==='challenge'?'正式挑战':'自由练习';
  const bar=element('section','camp-bar');
  const plan=heavy?'对手将重击 '+b.target.power*3+' 点，推荐格挡！':'对手将普攻 '+b.target.power+' 点';
  const preview=element('div','camp-round'+(heavy?' heavy':''),mode+'　'+round+' / '+b.rules.maxTurns+' 回合　'+plan);
  const note=element('p','camp-log',b.log.at(-1)||'看清对手的招式，再选行动。');
  note.setAttribute('role','status');bar.append(preview,note);arena.live.replaceChildren(bar);
  const cooldown=Math.max(0,b.nextTurnAt-time());
  const row=element('div','camp-actions');
  for(const move of Object.keys(moves)){
   const unavailable=move==='focus'&&b.focusUsed;
   const label=element('small','',move==='attack'?'伤害 '+b.combat.attackDamage:move==='defend'?'只受 1 点 · 反击 2':unavailable?'已使用':'恢复 22 体力');
   const btn=button(moves[move],()=>act('campTurn',{campId:b.id,turn:b.turn,move}),'strike '+move,unavailable||cooldown>0);
   btn.append(label);btn.setAttribute('aria-label',moves[move]);row.append(btn);
  }
  row.append(button('收招',()=>change('exit')));bar.append(row);
  const expiry=b.expiresAt-time();
  timer=setTimeout(()=>{if(!current()||busy||retry||animating)return;
   if(time()>=b.expiresAt)sync();else render();
  },Math.max(10,Math.ceil(Math.min(cooldown||Infinity,expiry))+3));
 }
 function result(){
  const b=c.battle,row=option(b.target.key),r=b.receipt,won=b.status==='won';
  const panel=modal(b.mode==='practice'&&['won','lost'].includes(b.status)?(won?'练习胜利':'练习失败'):outcomes[b.status]);
  panel.append(badge(row),element('h2','',row.name+'　'+b.turn+' 回合'),
   element('p','','我方剩余体力 '+b.playerHp+'　对方剩余体力 '+b.enemyHp));
  const bagItem=r.mask&&owned(row),worn=bagItem&&bagItem.equippedSlot==='mask';
  const tip=r.mask?'获得'+r.mask.name+'，'+(worn?'已佩戴。':'已放入隐卫背包。'):
   b.mode==='practice'?'本场为练习，不发奖。':b.status==='lost'?'重击前记得格挡。未获面具，可以再试。':'本场未获面具，领取机会保留。';
  panel.append(element('p','camp-instruction',tip),element('p','camp-sub','训练营不参加双倍经验，也不结算勇气之翼。'));
  const buttons=[button('返回山洞',close),button('回训练营',()=>change('lobby'))];
  if(bagItem&&!worn)buttons.push(button('戴上面具',()=>act('equip',{slot:'mask',instanceId:bagItem.instanceId}),'major',k.busy||bagItem.durability===0));
  actions(panel,...buttons);
 }
 function render(){
  if(!current()||animating)return;
  clearTimeout(timer);screen++;app.querySelector('.camp-notice')?.remove();
  const live=!retry&&!failed&&k&&view==='fight';
  if(!live){stopMotion();app.replaceChildren();}
  app.dataset.view=retry||failed?'retry':view;
  if(retry||failed){
   const panel=modal('核对训练记录');
   panel.append(element('p','',notice||'上次操作还没有核对完成。'));
   actions(panel,button('返回山洞',close),button(retry?'核对原操作':'重新读取',()=>sync(retry),'major'));
   return;
  }
  if(!k){
   const panel=modal('隐卫训练营');
   panel.append(element('p','','先到密道找铁甲守卫，登记成为隐卫再回来吧。'));
   actions(panel,button('返回山洞',close),button('前往密道',()=>post({type:'box-world:yinwei-mission-nav',scene:'midao',view:'kunta'}),'major'));
  }else if(view==='fight')fight();
  else if(view==='exit'){
   const panel=modal('要结束这场训练吗？'),b=c.battle;
   panel.append(element('p','','收招后本场结束，不发面具。今天仍能重新挑战。'));
   actions(panel,button('继续战斗',()=>change('fight'),'major'),
    button('确认收招',()=>act('leaveCamp',{campId:b.id,turn:b.turn,confirmed:true})));
  }else if(view==='result')result();
  else if(view==='check')confirm();
  else lobby();
  if(c&&view!=='fight'){
   const deadline=c.battle?.status==='active'?c.battle.expiresAt:
    clock<c.start?c.start:clock<c.end?c.end:c.start+19*3600000;
   timer=setTimeout(()=>{if(!blocked())sync();},Math.max(20,deadline-time()+2));
  }
  if(notice){
   const p=element('div','camp-notice',notice);p.setAttribute('role','status');app.append(p);
  }
 }
 async function boot(){
  try{
   if(!profile()?.account)await api.requireSession();
   if(closed)return;
   const p=profile();account=p.account;server=p.server;
   if(!current())throw Error('请先进入昆塔山洞。');
   app.append(element('p','camp-notice','正在读取训练营…'));await sync();
  }catch(error){if(!closed)app.replaceChildren(element('p','camp-notice',error.message||'请先登录。'));}
 }
 listen(root,'pagehide',stop);
 if(host!==root)listen(host,'pagehide',stop);
 listen(host,'box:logout',stop);
 listen(host,'box:profile',()=>{if(account&&!current())stop();});
 listen(host,'box:scenechanged',e=>{if(account&&(e.detail?.id??e.detail?.scene)!=='9')stop();});
 listen(host,'box:kunta-updated',e=>{
  const v=e.detail;
  if(!current()||v?.account!==account||!number(v.revision)||v.revision<=Math.max(revision,k?.revision??0))return;
  revision=v.revision;if(!busy&&!animating&&!retry)sync();
 });
 listen(document,'visibilitychange',()=>{
  if(!current()||busy||retry)return;
  if(document.hidden){clearTimeout(timer);if(animating)stopMotion();}
  else sync();
 });
 root.BoxCamp=Object.freeze({close:stop});
 boot();
})(window);
