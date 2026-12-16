/* Six branches in the recorded map, sharing the saved Kunta and battle board.
 * Only the authenticated response can unlock a depth or light its stamp. */
(function(root){
 'use strict';
 const host=root.parent!==root?root.parent:root,app=document.getElementById('tower-app');
 const query=new URLSearchParams(root.location.search),fromBook=query.get('view')==='album';
 const targets=query.getAll('area'),listeners=[];
 const areaId=targets.length===1&&/^[1-9]\d{0,3}$/.test(targets[0])?Number(targets[0]):null;
 const profile=()=>host.BoxAPI.getProfile();
 const request=(path,body)=>host.BoxAPI.request('/api/kunta'+path,{adoptProfile:false,...body?{method:'POST',body}:{}});
 const el=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=String(text);return n;};
 const listen=(target,key,fn)=>{target.addEventListener(key,fn);listeners.push(()=>target.removeEventListener(key,fn));};
 let owner,scene,server,visit,team,closed=false,serial=0,view=fromBook?'album':'route',selected=0,gate=1;
 let data=null,k=null,busy=false,hint=-1,problem='',retry=null,fetchFailed=false,sentAt=0,tick=0;
 let arena=null,motion=false,shown=null,wake=0,auto=false,confirm=false,page=0;
 const board=root.BoxBattleBoard.create({app,button,render,mutate,blocked});
 const live=()=>!closed&&owner&&profile()?.account===owner&&profile()?.server===server&&profile()?.scene===scene&&
  profile()?.visitOwner===visit&&profile()?.visitTeamId===team;
 const stale=()=>hint>(k?.revision??0);
 const time=()=>sentAt+Math.max(0,performance.now()-tick);
 const route=()=>data?.areas.find(a=>a.id===areaId&&a.scene===scene);
 const stage=()=>route()?.stages[selected];
 const earned=t=>!!(t&&Object.hasOwn(k?.explored??{},t.key));
 const open=(row,i)=>i===0||earned(row.stages[i-1]);
 function blocked(){return !live()||!k||busy||motion||!!retry||fetchFailed||stale();}
 function button(text,fn,cls='tw-button',disabled=false){
  const b=el('button',cls,text);b.type='button';b.disabled=disabled||busy;
  b.addEventListener('click',()=>{if(live()&&!busy&&!b.disabled&&app.contains(b))fn();});return b;
 }
 function art(record){
  if(!/^[a-z]+$/.test(record.art))throw Error('没有找到这位守卫的画像');
  return '/legacy/UI/expeditions/'+record.art+'.svg';
 }
 function image(record){const img=el('img');img.src=art(record);img.alt=record.name;img.draggable=false;return img;}
 function stopMotion(){arena?.motion?.cancel();motion=false;shown=null;}
 function dropArena(){stopMotion();arena?.motion?.destroy();arena=null;auto=false;confirm=false;}
 function stop(){
  if(closed)return;
  closed=true;serial++;clearTimeout(wake);dropArena();listeners.splice(0).forEach(off=>off());
  retry=null;k=null;app.replaceChildren();
 }
 function close(){
  if(busy||!live())return;
  stop();
  if(fromBook)root.location.replace('kunta.html?view=bag');
  else host.postMessage({type:'box-world-close-game'},root.location.origin);
 }
 function nav(place,view){host.postMessage({type:'box-world:yinwei-mission-nav',scene:place,view},root.location.origin);}
 function selectDepth(){
  const row=route();if(!row)return;
  const next=row.stages.findIndex(t=>!earned(t));selected=next<0?row.stages.length-1:next;
  gate=row.field?0:1;
 }
 function adopt(result,catalog){
  const value=result?.kunta;
  if(!Number.isSafeInteger(result?.serverTime)||!Array.isArray(catalog?.areas)||!Array.isArray(catalog?.gates)||
    !catalog.habitats||!catalog.rules||value!==null&&(!value||value.account!==owner||!Number.isSafeInteger(value.revision)||
    value.revision<(k?.revision??0)||!value.dojo||!value.explored||!Array.isArray(value.bag)||!value.loadout||!Array.isArray(value.slots)))
    throw Error('探险进度需要重新核对。');
  const b=value?.expedition;
  if(b){
   const target=catalog.areas.find(v=>v.id===b.target?.id)?.stages.find(t=>t.depth===b.target?.depth);
   if(!target||target.key!==b.target.key||b.target.scene!==b.scene||b.target.art!==target.art||
      !['active','won','lost','scope-left','expired','abandoned'].includes(b.status)||
      b.status==='active'&&(b.scene!==scene||b.server!==server||visit||team)||
      b.status!=='active'&&b.receipt?.outcome!==b.status||
      !Number.isSafeInteger(b.turn)||b.turn<0||!Number.isSafeInteger(b.playerHp)||!Number.isSafeInteger(b.enemyHp)||
      !Number.isSafeInteger(b.nextTurnAt)||!Number.isSafeInteger(b.expiresAt)||!b.combat||!b.ownedLoadout||!Array.isArray(b.log))
    throw Error('探险战况需要重新核对。');
  }
  const first=!data;
  const changed=JSON.stringify(k?.expedition)!==JSON.stringify(b);
  if(changed)stopMotion();
  k=value;data=catalog;sentAt=result.serverTime;tick=performance.now();fetchFailed=false;
  if(first)selectDepth();
  if(!fromBook&&b?.status==='active'&&(changed||view!=='album')){
   if(view!=='battle')board.dismiss();view='battle';
  }
 }
 async function refresh(message=''){
  if(!live()||busy||retry)return;
  const n=++serial;busy=true;auto=false;stopMotion();problem=message;render();
  try{
   const [catalog,result]=await Promise.all([data??request('/catalog').then(r=>r.expeditions),request('')]);
   if(!live()||n!==serial)return;
   adopt(result,catalog);
   if(stale())throw Error('还有更新的探险记录，请重新读取。');
  }catch(err){if(live()&&n===serial){problem=err.message||'暂时不能读取探险记录。';fetchFailed=true;}}
  finally{if(live()&&n===serial){busy=false;render();}}
 }
 function animate(body,before,result){
  const b=k?.expedition;
  if(body.action!=='expeditionTurn'||document.hidden||result.replayed||!arena?.motion||!before||
   b?.id!==before.id||body.turn!==before.turn||b.turn!==before.turn+1)return;
  const plan={key:b.id+':'+b.turn,snapshot:b,move:body.move,enemyDamage:Math.max(0,before.enemyHp-b.enemyHp),
   playerDamage:Math.max(0,before.playerHp-b.playerHp),playerHeal:Math.max(0,b.playerHp-before.playerHp),
   counter:b.enemyHp>0,playerMove:body.move==='defend'?'guard':['punch','wheel','kick'][(b.turn-1)%3],
   enemyMove:['spin','leaf','charge'][(b.turn-1)%3]};
  shown={me:before.playerHp,enemy:before.enemyHp};motion=true;
  const current=()=>live()&&motion&&arena?.key===b.id&&k.expedition===b;
  const played=arena.motion.playTurn(plan,{
   onImpact(side){if(current()){shown[side]=side==='me'?b.playerHp:b.enemyHp;arena.update(shown,k.avatar);}},
   onDone(){if(current()){motion=false;shown=null;render();}}
  });
  if(!played){motion=false;shown=null;}
 }
 async function submit(body){
  if(!live()||busy||motion||retry&&retry!==body)return;
  const n=++serial,before=k?.expedition;busy=true;problem='';render();
  try{
   const result=await request('/action',body);
   if(!live()||n!==serial)return;
   adopt(result,data);retry=null;board.dismiss();
   if(body.action==='leaveExpedition'&&k.expedition?.status!=='active'){view='route';selectDepth();}
   if(body.action==='startExpedition'&&k.expedition?.id){view='battle';auto=false;}
   if(!stale())animate(body,before,result);
  }catch(err){
   if(!live()||n!==serial)return;
   auto=false;problem=err.message||'未收到探险结果';
   // An ambiguous response may follow a committed write. Only replay the
   // identical body (including requestId); never manufacture another charge.
   retry=!err.status||err.status>=500?body:null;
   if(!retry){busy=false;board.dismiss();return refresh(problem);}
  }finally{
   if(live()&&n===serial){busy=false;if(stale()&&!retry)refresh();else render();}
  }
 }
 function mutate(action,extra={}){
  if(blocked())return;
  const needsRevision=['startExpedition','equip','unequip'].includes(action);
  if(needsRevision&&k.busy)return;
  try{
   const id=Array.from(root.crypto.getRandomValues(new Uint8Array(16)),v=>v.toString(16).padStart(2,'0')).join('');
   return submit({action,...extra,...needsRevision?{expectedRevision:k.revision}:{},requestId:id});
  }catch{problem='无法生成请求编号，请刷新重试。';render();}
 }
 function change(next){if(busy||retry)return;board.dismiss();problem='';view=next;render();}
 function album(){
  const book=el('section','ex-book'),areas=data.areas.filter(v=>!v.field),stages=areas.flatMap(row=>row.stages);
  const entries=stages.filter(earned),max=Math.ceil(areas.length/4);
  book.append(el('h1','','探险图鉴'),el('p','ex-count','已收集 '+entries.length+' / '+stages.length));
  const grid=el('div','ex-collection');
  for(const row of areas.slice(page*4,page*4+4)){
   const title=el('div','ex-dungeon');title.append(el('b','',row.name),el('small','',data.habitats[row.scene]));grid.append(title);
   for(const t of row.stages){
    const own=earned(t),cell=el('figure','ex-item'+(own?' lit':''));
    cell.dataset.rarity=t.depth;cell.title=t.name+' · '+t.grade+'　'+(own?'已收集':'通关第 '+t.depth+' 关获得');
    cell.setAttribute('aria-label',cell.title);
    cell.append(image(t),el('figcaption','',t.grade));grid.append(cell);
   }
  }
  const footer=el('nav','ex-pager');
  footer.append(button('上一页',()=>{page--;render();},'ex-mini',page===0),el('b','',(page+1)+' / '+max),
   button('下一页',()=>{page++;render();},'ex-mini',page>=max-1),button(fromBook?'返回背包':'返回探险',fromBook?close:()=>change('route'),'ex-mini'));
  book.append(grid,footer);app.append(book);
 }
 function choose(){
  const row=route(),t=stage(),panel=el('section','ex-route');
  const field=row.field;
  panel.append(el('h1','',row.name),el('p','ex-place',data.habitats[row.scene]+'　·　'+(field?'守卫挑战':'隐卫探险')));
  const left=el('div','ex-portrait'),sign=el('b','',t.name+'　Lv'+t.level);
  left.append(image(t),sign,el('p','','体力 '+t.combat.maxHp+'　攻击 '+t.combat.attackDamage+'　护甲 '+t.combat.guard));
  const right=el('div','ex-plan');
  right.append(el('h2','',field?'守卫切磋':'选择关卡'));
  if(!field){
   const steps=el('div','ex-route-steps');
   row.stages.forEach((item,i)=>{
    const caption='第 '+(i+1)+' 关';
    const b=button('',()=>{selected=i;render();},'ex-grade',!open(row,i));
    b.setAttribute('aria-label',caption+' · '+item.grade+(earned(item)?' · 已收集':''));
    b.setAttribute('aria-pressed',String(i===selected));b.dataset.rarity=item.depth;
    b.append(el('b','',open(row,i)?String(item.depth):'锁'),el('span','',item.grade+(earned(item)?'✓':'')));steps.append(b);
   });
   right.append(steps,el('h2','','选择入口'));
   const doors=el('div','ex-doors');
   for(const option of data.gates){
    const b=button(option.name,()=>{gate=option.id;render();},'ex-door');b.title=option.hint;
    b.setAttribute('aria-pressed',String(gate===option.id));doors.append(b);
   }
   right.append(doors,el('p','ex-hint',data.gates.find(o=>o.id===gate).hint));
  }else right.append(el('p','ex-field','和'+row.name+'切磋，试试你的昆塔。完成这场挑战不需要选入口，也不会消耗探险图鉴中的藏品。'));
  const first=field?'':'　'+t.name+'（'+t.grade+'）';
  right.append(el('p','ex-prize',earned(t)?'已通关　·　再次挑战不重复发奖':'首次获胜：经验 +'+(t.xp*(k.supplies?.active?.effect==='xp'?k.supplies.active.factor:1))+first));
  const main=el('div','ex-main'),bar=el('div','ex-bottom');main.append(left,right);
  const cost=data.rules.energy;
  const ready=!blocked()&&!k.busy&&k.dojo.energy>=cost;
  bar.append(button('探险图鉴',()=>{page=Math.max(0,Math.floor(data.areas.filter(v=>!v.field).indexOf(row)/4));change('album');},'ex-mini'),
   el('b','ex-energy','精力 '+k.dojo.energy+' / '+k.dojo.maxEnergy+'　·　每次挑战消耗 '+cost+' 点'),
   button(k.busy?'正在战斗':k.dojo.energy<cost?'精力不足':'前往备战',()=>change('prepare'),'ex-start',!ready));
  panel.append(main,bar);app.append(panel);
 }
 function foe(t){
  return {name:t.name,kind:'sentry',level:t.level,stamina:t.combat.maxHp,attribute:t.combat.attribute,
   strength:t.combat.strength,agility:t.combat.agility,art:art(t)};
 }
 function prepare(){
  const t=stage(),option=data.gates.find(o=>o.id===gate),cost=data.rules.energy;
  const label=t.area+(t.depth?' · 第 '+t.depth+' 关':'');
  const ready=()=>!blocked()&&!k.busy&&k.dojo.energy>=cost;
  const own={...k,stamina:k.stamina+(gate===2?16:0)};
  board.prepare({own:{name:profile().name,kunta:own,avatar:k.avatar},rival:foe(t),label:label+'备战',
   onFight:()=>{if(ready())mutate('startExpedition',{areaId,depth:t.depth,gate});},
   policy:label+'　'+(option?option.name+'：'+option.hint+'　':'')+'精力 −'+cost+(k.supplies?.active?'　'+k.supplies.active.label+' ×'+k.supplies.active.left:'')});
  const actions=el('nav','ex-ready');
  actions.append(button('重选',()=>change('route'),'ex-mini',blocked()),
    el('p','','体力 '+own.stamina+'　武器伤害 '+Math.max(1,k.combat.attackDamage+(gate===1?2:0)-t.combat.guard)+
     '　·　'+(k.busy?'请先完成其他战斗':earned(t)?'已获得过本关奖励':'首次获胜可收录到探险记录')));
  app.append(actions);
 }
 function beginTurn(move){
  const b=k?.expedition;
  if(view!=='battle'||!b||b.status!=='active'||blocked()||confirm||document.hidden||time()<b.nextTurnAt)return;
  if(time()>=b.expiresAt){refresh();return;}
  mutate('expeditionTurn',{expeditionId:b.id,turn:b.turn,move});
 }
 function outcome(b,parent){
  const r=b.receipt,won=b.status==='won',title={won:'挑战成功',lost:'再接再厉',expired:'探险超时','scope-left':'已离开场景',abandoned:'已退出探险'}[b.status];
  const panel=root.BoxBattleBoard.panel(title,'ex-result',parent),controls=el('nav');
  panel.append(image(b.target),el('b','',b.target.name+(b.target.depth?' · 第 '+b.target.depth+' 关':'')));
  panel.append(el('p','',r.first?'经验 +'+r.xpAdded+(r.itemId?'　图鉴新增：'+b.target.grade+'藏品'+(r.material?'　'+r.material.name+' ×'+r.material.quantity:''):'　首次击败守卫'):
   won?'本关已通关，不重复发奖。':'本次没有获得奖励。'));
  controls.append(button(won&&route()?.id===b.target.id&&route().stages.length>b.target.depth&&b.target.depth?'下一关':'重新选择',()=>{
   selectDepth();if(won&&route()?.id===b.target.id&&b.target.depth&&b.target.depth<route().stages.length)selected=b.target.depth;
   change('route');
  },'ex-mini',!route()),button('返回场景',close,'ex-mini'));
  panel.append(controls);
 }
 function combat(){
  const b=k.expedition,t=b.target;
  if(!arena||arena.key!==b.id){
   dropArena();app.replaceChildren();
   arena=root.BoxBattleBoard.arena({app,key:b.id,battleId:b.id,label:'隐卫探险 · '+t.area,art:t.arena,alt:data.habitats[t.scene],
    me:{name:profile().name,stamina:b.playerMaxHp,level:b.combat.level,avatar:k.avatar,loadout:b.ownedLoadout},
    enemy:foe(t)});
  }
  arena.update(shown??{me:b.playerHp,enemy:b.enemyHp},k.avatar);
  if(!motion)arena.motion?.project(b);
  const live=arena.live;live.replaceChildren();
  if(b.status!=='active'){
   auto=false;if(!motion)outcome(b,live);return;
  }
  const waiting=b.nextTurnAt-time(),disabled=blocked()||waiting>0;
  const log=el('p','tw-battle-log',b.log.slice(-2).join('\n'));log.setAttribute('role','log');
  const controls=el('div','tw-battle-controls'),act=move=>()=>{auto=false;beginTurn(move);};
  controls.append(button(auto?'暂停':'自动攻击',()=>{auto=!auto;render();},'tw-button primary',!!retry||fetchFailed),
   button('武器攻击',act('attack'),'tw-button',disabled),button('格挡',act('defend'),'tw-button',disabled||b.lastMove==='defend'),
   button('凝神',act('focus'),'tw-button',disabled||b.focusUsed));
  live.append(log,controls,el('span','ex-fight-label',t.area+(t.depth?' · 第 '+t.depth+' 关':'')+'　回合 '+(b.turn+1)+' / '+b.rules.maxTurns));
  if(confirm){
   const panel=root.BoxBattleBoard.panel('退出本场探险？','ex-confirm',live);
   panel.append(el('p','','已经使用的精力不会返还。'),button('继续战斗',()=>{confirm=false;render();},'ex-mini'),
    button('确认退出',()=>{confirm=false;mutate('leaveExpedition',{expeditionId:b.id});},'ex-mini'));
   return;
  }
  live.append(button('退出探险',()=>{auto=false;confirm=true;render();},'ex-retreat',blocked()));
  if(blocked()||document.hidden)return;
  const remaining=b.expiresAt-time(),delay=auto?Math.max(550,waiting+15):waiting>0?waiting+15:remaining+10;
  wake=setTimeout(()=>{
   if(closed||blocked()||!k||k.expedition!==b||document.hidden)return;
   if(time()>=b.expiresAt)refresh();else if(auto)beginTurn('attack');else render();
  },Math.max(10,Math.min(remaining+10,delay)));
 }
 function render(){
  clearTimeout(wake);wake=0;
  if(!live())return;
  app.dataset.page=view;
  app.querySelector('.ex-shell')?.remove();
  const play=view==='battle'&&k?.expedition;
  if(!play){dropArena();app.replaceChildren();}
  if(play)combat();
  else if(!k||(!route()&&!fromBook)){
   const panel=el('section','ex-arrival');
   panel.append(el('h1','','隐卫探险'),el('p','',!data?(busy?'正在查找探险记录…':'探险记录暂时无法读取'):
    !k?'先到密道找铁甲守卫，登记你的昆塔。':'请从场景里的探险路牌进入。'));
   if(data&&!k&&!visit&&!team&&scene!=='dada')panel.append(button('前往密道',()=>nav('midao','kunta'),'ex-start'));
   app.append(panel);
  }else if(view==='album')album();
  else if(view==='prepare')prepare();
  else choose();
  const shell=el('div','ex-shell');
  if(!play&&!board.showingBag)shell.append(button(fromBook?'返回背包':'关闭',close,'ex-close'));
  if(problem||fetchFailed||retry){
   const error=el('div','ex-warning');error.setAttribute('role','alert');
   error.append(el('span','',problem||'探险进度尚未确认。'));
   if(retry)error.append(button('重试原操作',()=>submit(retry),'ex-mini'));
   else if(fetchFailed)error.append(button('重新读取',()=>refresh(),'ex-mini'));
   else error.append(button('知道了',()=>{problem='';render();},'ex-mini'));
   if(play&&(fetchFailed||retry))error.append(button('稍后再来',close,'ex-mini'));
   shell.append(error);
  }
  app.append(shell);
 }
 async function boot(){
  try{
   if(!profile()?.account)await host.BoxAPI.requireSession();
   if(closed)return;
   const p=profile();owner=p.account;scene=p.scene;server=p.server;visit=p.visitOwner;team=p.visitTeamId;
   await refresh();
  }catch(err){if(!closed)app.replaceChildren(el('p','ex-arrival',err.message||'请先登录。'));}
 }
 listen(root,'pagehide',stop);
 if(host!==root)listen(host,'pagehide',stop);
 listen(host,'box:logout',stop);
 listen(host,'box:profile',()=>{if(owner&&!live())stop();});
 listen(host,'box:scenechanged',e=>{if(owner&&(e.detail?.id??e.detail?.scene)!==scene)stop();});
 listen(host,'box:kunta-updated',e=>{
  const v=e.detail;
  if(!live()||v?.account!==owner||!Number.isSafeInteger(v.revision)||v.revision<=Math.max(k?.revision??0,hint))return;
  hint=v.revision;if(!busy&&!retry)refresh();
 });
 listen(document,'visibilitychange',()=>{
  if(!live())return;
  auto=false;stopMotion();if(!document.hidden&&!busy&&!retry)refresh();else render();
 });
 root.BoxExpedition=Object.freeze({close:stop});
 boot();
})(window);
