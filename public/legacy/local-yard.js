/* Yard collectibles in episodes 1–3. Drawing lives below the players; only the
 * matching hit areas receive pointer events. The server awards every pickup. */
(function(root){
  'use strict';
  const doc=root.document;
  const profile=()=>root.BoxAPI?.getProfile?.();
  const scene=()=>root.BoxScenes?.current||root.BoxGame?.currentScene;
  const host=()=>root.BoxSocial?.ownerForScene?.('home')||root.BoxSocial?.owner?.account||profile()?.account;
  const make=(tag,cls,text)=>{
    const node=doc.createElement(tag);
    node.className=cls;
    if(text!=null)node.textContent=String(text);
    return node;
  };
  const icons={leaf:['leaf','小家经验'],love:['heart','爱心'],happiness:['joy','快乐'],redFlowers:['petal','红花'],coins:['yuan','盒币']};
  const mineSpots=[[61,188],[820,417]],guestSpots=[[411,281],[656,193],[516,388]];
  let active=null,initialized=false,fx=null;
  const current=s=>!!s&&active===s&&scene()==='home'&&profile()?.account===s.actor&&s.owner===host()&&s.server===profile()?.server;
  function effects(){
    if(fx)return fx;
    const map=doc.getElementById('mapContainer');
    if(!map)return null;
    fx=make('div','yard-receipts');
    fx.setAttribute('role','status');
    fx.setAttribute('aria-live','polite');
    map.append(fx);
    return fx;
  }
  function transient(node,duration){
    const container=effects();
    if(!container)return;
    container.append(node);
    root.setTimeout(()=>node.remove(),duration);
  }
  function reward(items,duration=2850){
    for(const [key,n] of Object.entries(items||{})){
      if(!Object.hasOwn(icons,key)||!Number.isSafeInteger(n)||n<1)continue;
      const [icon,title]=icons[key],node=make('div','yard-reward');
      node.setAttribute('aria-label',title+' +'+n);
      node.append(make('i','yard-icon yr-'+icon),make('strong','','+'+n));
      transient(node,duration);
    }
  }
  function afterWelcome(s,items){
    if(!current(s))return;
    if(root.BoxHomeWelcome?.visible||root.BoxHomeWelcome?.pending){
      s.delay=root.setTimeout(()=>afterWelcome(s,items),200);return;
    }
    reward(items);
  }
  function openEnvelope(s,items){
    const paper=make('div','yard-fortune');
    paper.setAttribute('aria-label',s.actor===s.owner?'压岁钱':'拾取 2 盒币压岁钱，分享给房主 1 盒币');
    for(let j=-2;j<=2;j++){
      const coin=make('i','yard-icon yr-yuan');
      coin.style.setProperty('--dx',j*42+'px');
      coin.style.setProperty('--dy',Math.abs(j)*15+'px');
      paper.append(coin);
    }
    if(s.actor!==s.owner)paper.append(make('span','','分享给房主 1 盒币'));
    paper.append(make('b',''));
    transient(paper,4200);
    reward(items,4200);
  }
  function spot(s,key,label,x,y,w,h,handle){
    const art=make('span','yard-pickup yr-'+key),control=make('button','yard-target yt-'+key);
    art.setAttribute('aria-hidden','true');
    for(const el of [art,control])Object.assign(el.style,{left:x-w/2+'px',top:y-h/2+'px',width:w+'px',height:h+'px'});
    control.type='button';control.title=label;control.setAttribute('aria-label',label);
    for(const type of ['pointerdown','pointerup','mousedown','mouseup','keydown','keyup','dblclick'])control.addEventListener(type,e=>e.stopPropagation());
    for(const type of ['pointerenter','focus'])control.addEventListener(type,()=>art.classList.add('lit'));
    for(const type of ['pointerleave','blur'])control.addEventListener(type,()=>art.classList.remove('lit'));
    control.addEventListener('click',event=>{
      event.stopPropagation();
      if(!current(s)||control.disabled||!control.isConnected)return;
      root.BoxGame?.stop?.();handle(control);
    });
    s.layer.append(art,control);
    return art;
  }
  function render(s){
    const yard=s.yard,own=s.actor===s.owner;
    const stamp=JSON.stringify([yard.day,yard.hearts,yard.envelope,yard.dirty]);
    if(stamp===s.stamp)return;
    s.stamp=stamp;s.layer.replaceChildren();
    if(yard.dirty)spot(s,'litter','打扫院子',488,466,94,55,el=>schedule(s,el,'start'));
    if(yard.envelope)spot(s,'packet','打开压岁钱红包',724,411,46,35,el=>schedule(s,el,'envelope'));
    const hearts=own?mineSpots:guestSpots;
    for(const slot of yard.hearts){
      if(!Number.isInteger(slot)||!hearts[slot])continue;
      spot(s,'heart','拾取爱心 '+(slot+1),...hearts[slot],58,54,el=>schedule(s,el,'heart',{slot}));
    }
  }
  function accept(s,data){
    if(!current(s))return false;
    const y=data?.yard;
    if(y?.viewer!==s.actor||y?.owner?.account!==s.owner||!Array.isArray(y.hearts)||!Number.isSafeInteger(y.day)||
        (data.profile&&data.profile.account!==s.actor))throw Error('小家资料不匹配');
    s.yard=y;
    if(data.profile)root.BoxAPI.adopt(data.profile);
    if(!current(s))return false;
    render(s);
    root.BoxCitizenHud?.render?.();
    return true;
  }
  async function act(s,action,more={}){
    const day=s.yard.day;
    await root.BoxOnline.ensureSceneProfile({isCurrent:()=>current(s),timeoutMs:5000,signal:s.controller.signal});
    if(!current(s))return;
    const data=await root.BoxAPI.request('/api/yard/action',{method:'POST',body:{owner:s.owner,day,action,...more},
      adoptProfile:false,signal:s.controller.signal});
    if(!accept(s,data))return;
    if(action==='start'){
      const sweep=data.sweep;
      if(!sweep?.ticket||!Number.isInteger(sweep.remainingMs)||sweep.remainingMs<0||sweep.remainingMs>3000)throw Error('请重新拿起扫帚');
      const broom=make('div','yard-sweeping');
      broom.style.setProperty('--duration',sweep.remainingMs+'ms');broom.setAttribute('role','status');
      broom.setAttribute('aria-label','打扫中');broom.append(make('i','yr-sweep'),make('span',''));
      s.layer.append(broom);
      try{
        await new Promise(resolve=>{
          s.finish=resolve;
          s.timeout=root.setTimeout(resolve,sweep.remainingMs+75);
        });
        if(current(s))await act(s,'sweep',{ticket:sweep.ticket});
      }finally{broom.remove();s.finish=null;}
    }else if(data.homeReward){
      if(action==='enter')afterWelcome(s,data.homeReward);
      else if(action==='envelope')openEnvelope(s,data.homeReward);
      else reward(data.homeReward);
    }
  }
  function denied(s,error){
    if(error?.code==='VISIT_FORBIDDEN'||error?.code==='HOME_LOCKED'||error?.status===401){
      if(active===s)reset();return true;
    }
    return false;
  }
  // Serialize distinct taps (including a pair of quick hearts). Never replay
  // mutations on an uncertain connection. Re-read authoritative state instead.
  function schedule(s,el,action,more){
    if(el.disabled)return;
    el.disabled=true;s.read++;s.queued++;
    s.chain=s.chain.then(async()=>{
      if(!current(s))return;
      try{await act(s,action,more);}
      catch(error){
        if(current(s)&&!denied(s,error)){
          s.refresh=true;
          transient(make('div','yard-message',error?.message||'请再试一次'),3000);
        }
      }finally{
        el.disabled=false;s.queued--;
        if(current(s)&&!s.queued&&s.refresh){s.refresh=false;refresh(s);}
      }
    });
  }
  async function refresh(s){
    if(!current(s))return;
    if(s.queued){s.refresh=true;return;}
    const version=++s.read;
    try{
      const data=await root.BoxAPI.request('/api/yard?owner='+encodeURIComponent(s.owner),
        {adoptProfile:false,signal:s.controller.signal});
      if(version!==s.read||!accept(s,data))return;
      if(s.yard.eligible){
        s.queued++;
        s.chain=s.chain.then(()=>current(s)&&act(s,'enter')).catch(error=>{
          if(current(s))denied(s,error);
        }).finally(()=>{s.queued--;});
      }
    }catch(error){
      if(version===s.read&&current(s))denied(s,error);
    }
  }
  function reset(){
    const old=active;active=null;
    fx?.remove();fx=null;
    if(!old)return;
    root.clearInterval(old.interval);root.clearTimeout(old.timeout);root.clearTimeout(old.delay);
    old.controller.abort();old.finish?.();old.layer.remove();
    root.BoxCitizenHud?.render?.();
  }
  function mount(){
    reset();
    const container=doc.getElementById('mapContainer'),p=profile();
    if(scene()!=='home'||!p?.account||!container||!root.BoxOnline?.ensureSceneProfile)return;
    const s=active={actor:p.account,server:p.server,owner:host(),layer:make('div','yard-pickups'),
      chain:Promise.resolve(),read:0,queued:0,controller:new AbortController()};
    container.append(s.layer);
    refresh(s);
    s.interval=root.setInterval(()=>{if(!doc.hidden&&current(s))refresh(s);},15000);
  }
  function init(){
    if(initialized)return;
    initialized=true;
    root.addEventListener('box:scenechanged',mount);
    root.addEventListener('box:profile',()=>{if(active&&!current(active))reset();});
    root.addEventListener('box:social',e=>{
      if(e.detail?.type==='visit-revoked'&&active&&active.actor!==active.owner)reset();
      else if(e.detail?.type==='social-changed'&&active)refresh(active);
    });
    root.addEventListener('pagehide',reset);root.addEventListener('box:logout',reset);
    mount();
  }
  root.BoxYard=Object.freeze({init,reward,get growth(){return current(active)?active.yard?.owner:null;}});
})(window);
