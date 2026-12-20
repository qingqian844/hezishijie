/* Room and yard progress uses the validated house record. The three counters
 * are the player's own and are folded away while visiting another yard. */
(function(root){
  'use strict';
  // Copied from the public mission catalog's local reconstructed rules, not a historical XP formula.
  const levelThresholds=Object.freeze([0,100,400,800,2400,3600,5000,6600,8400,10400,12200,14400,17000,20100,23800,28200,31800,39800,47100,55600,65600,77100]);
  let listening=false,terminalBound=false,ended=false,hud=null,container=null,account='',fields=null;
  const valid=value=>Number.isSafeInteger(value)&&value>=0;
  const shown=value=>valid(value)?String(value):'—';
  const roomNames={mushroom1:'客房',garden1:'书房',bear1:'卧室',strawberry1:'格子4'};
  function scene(){return root.BoxScenes?.current||root.BoxGame?.currentScene||'';}
  function profile(){return root.BoxAPI?.getProfile?.();}
  function remove(){
    hud?.remove();container?.classList.remove('citizen-hud-home');
    hud=null;container=null;account='';fields=null;
  }
  function make(tag,className,text){
    const node=root.document.createElement(tag);node.className=className;
    if(text!==undefined)node.textContent=text;
    return node;
  }
  function mount(target,currentAccount){
    container=target;account=currentAccount;
    hud=make('div','citizen-status-hud');hud.id='citizenStatusHud';
    hud.setAttribute('role','group');hud.setAttribute('aria-label','本人公民状态');
    const art=make('img','citizen-hud-art');art.src='/legacy/UI/citizen-hud/status-frame-v1.png';art.alt='';art.draggable=false;art.setAttribute('aria-hidden','true');
    const label=make('span','citizen-hud-home-label','我的小家');label.setAttribute('aria-hidden','true');
    fields={label,level:make('span','citizen-hud-level'),name:make('span','citizen-hud-name'),love:make('span','citizen-hud-love'),happiness:make('span','citizen-hud-happiness'),flowers:make('span','citizen-hud-flowers'),xp:make('div','citizen-hud-xp'),fill:make('i','citizen-hud-xp-fill')};
    fields.xp.setAttribute('role','progressbar');fields.xp.setAttribute('aria-label','公民经验');fields.fill.setAttribute('aria-hidden','true');fields.xp.append(fields.fill);
    const title=make('div','citizen-hud-title');title.append(fields.name,label);
    hud.append(art,fields.level,title,fields.xp,fields.love,fields.happiness,fields.flowers);
    const isolate=event=>event.stopPropagation();
    for(const type of ['pointerdown','pointerup','mousedown','mouseup','click','dblclick','contextmenu','keyup'])hud.addEventListener(type,isolate);
    hud.addEventListener('keydown',event=>{
      event.stopPropagation();
      if(['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','w','a','s','d','W','A','S','D'].includes(event.key))event.preventDefault();
    });
    container.append(hud);container.classList.add('citizen-hud-home');
  }
  function experience(c){
    const level=c.level,xp=c.xp,next=c.nextLevelXp;
    if(!valid(level)||level<1||!valid(xp)||!valid(next))return null;
    let start;
    if(Object.hasOwn(c,'levelStartXp')){
      if(!valid(c.levelStartXp))return null;
      start=c.levelStartXp;
    }else{
      start=levelThresholds[level-1];
      if(!valid(start)||next!==levelThresholds[level])return null;
    }
    if(next<=start)return null;
    return Math.max(0,Math.min(1,(xp-start)/(next-start)))*100;
  }
  function render(){
    if(!listening||ended)return;
    const value=profile(),current=scene(),target=root.document.getElementById('mapContainer');
    const room=Object.hasOwn(roomNames,current)?roomNames[current]:'';
    if(!target||(!room&&!['home','homeEarly'].includes(current))||typeof value?.account!=='string'||!value.account){remove();return;}
    if(!hud||hud.parentNode!==target||account!==value.account){remove();mount(target,value.account);}
    const c=value.citizen||{},source=room?root.BoxHome?.growth:root.BoxYard?.growth;
    const expected=(room?root.BoxHome?.owner:root.BoxSocial?.ownerForScene?.('home'))||root.BoxSocial?.owner?.account||value.account;
    const progress=source?.account===expected?source?.growth:null;
    const home=progress?.growthRules==='local-yard-v1'&&valid(progress.level)&&progress.level>=1&&progress.level<=100&&
      valid(progress.percent)&&progress.percent<=100&&typeof source.name==='string';
    const visiting=home&&source.account!==value.account&&!room;
    const level=home?String(progress.level):valid(c.level)&&c.level>=1?String(c.level):'—';
    if(visiting)hud.classList.add('citizen-hud-visit');else hud.classList.remove('citizen-hud-visit');
    hud.setAttribute('aria-label',home?'小家状态':'本人公民状态');
    fields.level.textContent='LV '+level;
    if(room)hud.classList.add('citizen-hud-room');else hud.classList.remove('citizen-hud-room');
    const caption=home&&room&&source.room===current&&typeof source.roomName==='string'?source.roomName:'';
    fields.label.textContent=caption||room||(visiting?'的小家':'我的小家');
    const host=root.BoxSocial?.owner;
    const name=home?source.name:room&&host?.account===root.BoxHome?.owner&&typeof host?.name==='string'?host.name:value.name;
    fields.name.textContent=(typeof name==='string'?name:'—')+(room?'的':'');
    for(const [field,key,label] of [['love','love','爱心'],['happiness','happiness','快乐'],['flowers','redFlowers','红花']]){
      const text=shown(c[key]);fields[field].textContent=text;fields[field].setAttribute('aria-label',label+' '+text);
    }
    const percent=home?progress.percent:experience(c),xp=shown(c.xp);
    fields.xp.setAttribute('aria-label',home?'小家经验':'公民经验');
    fields.fill.style.width=(percent===null?0:percent)+'%';
    if(percent===null)fields.xp.removeAttribute('data-percent');else fields.xp.setAttribute('data-percent',Math.floor(percent)+'%');
    fields.xp.setAttribute('aria-valuemin','0');fields.xp.setAttribute('aria-valuemax','100');
    if(percent===null)fields.xp.removeAttribute('aria-valuenow');else fields.xp.setAttribute('aria-valuenow',String(percent));
    fields.xp.setAttribute('aria-valuetext',home?'小家经验 '+percent+'%':'经验 '+xp+'；本级进度 '+(percent===null?'—':percent+'%'));
  }
  function close(){
    if(listening){
      root.removeEventListener('box:profile',render);root.removeEventListener('box:scenechanged',render);
    }
    listening=false;remove();
  }
  function finish(){
    ended=true;close();
    root.removeEventListener('box:logout',finish);root.removeEventListener('pagehide',finish);terminalBound=false;
  }
  function init(){
    if(ended)return;
    if(!terminalBound){
      terminalBound=true;root.addEventListener('box:logout',finish);root.addEventListener('pagehide',finish);
    }
    if(!listening){
      listening=true;root.addEventListener('box:profile',render);root.addEventListener('box:scenechanged',render);
    }
    render();
  }
  root.BoxCitizenHud=Object.freeze({init,close,render});
  init();
})(window);
