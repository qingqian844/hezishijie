(function (root) {
  'use strict';
  if (root.BoxWorldAtlas) return;
  const ENTRY_ID = 'worldAtlasEntry';
  function open() {
    if (busy) return false;
    const game = root.BoxGame;
    if (!game || typeof game.openFrame !== 'function' || typeof game.stop !== 'function') return false;
    game.stop();
    game.openFrame('world-atlas/index.html', '世界图鉴');
    return true;
  }
  const routes = [
    ['mushroom1','盒子屋'],['farm','农场'],['spiritRoom','精灵小屋'],
    ['garage','跑跑车库'],['meditationRoom','隐卫道场']
  ];
  let map, toggle, menu, field, notice, submit, busy=false, version=0;
  function refresh() {
    if (!toggle) return;
    const server=Number(root.BoxGame?.profile?.server ?? root.BoxAPI?.getProfile?.()?.server);
    toggle.textContent=Number.isInteger(server)&&server>=1&&server<=120 ? server+'号站台' : '站台连接中';
    const name=document.getElementById('worldMapName');
    if (name) name.setAttribute('data-place','你在'+(root.BoxScenes?.name||''));
  }
  function fold() {
    endIntel();
    if (!menu) return;
    version++;
    menu.hidden=true;
    field.value='';notice.textContent='';
    toggle.setAttribute('aria-expanded','false');
  }
  function available() {
    return !busy && map.style.display!=='none' && root.BoxScenes?.current!=='dada'
      && !root.BoxTravel?.active && !root.BoxScenes?.loading && !root.BoxLoading?.active;
  }
  async function change(event) {
    event.preventDefault();event.stopPropagation();
    if (menu.hidden||!available()) return;
    const number=field.value.trim(), server=Number(number), online=root.BoxOnline;
    function feedback(message) {
      notice.textContent=message;
      if (!menu.hidden) { field.focus({preventScroll:true});field.select(); }
    }
    if (!/^\d{1,3}$/.test(number)||server<1||server>120) return feedback('请输入 1 到 120 之间的站台号。');
    if (!online?.ready||!online.switchStation) return feedback('等待站台连接，请稍后再试。');
    if (server===online.room.server) return feedback('你已经在这个站台了。');
    const token=version, epoch=online.sceneEpoch, who=root.BoxGame.profile.account;
    busy=submit.disabled=toggle.disabled=true;
    root.BoxGame.stop();notice.textContent='';
    let message;
    async function prepare({signal}) {
      try {
        await root.BoxScenes.prepare('1');
        if (signal?.aborted||token!==version||who!==root.BoxGame.profile.account) return;
        if (epoch!==online.sceneEpoch||!online.ready) throw Error('连接已变化，请再试一次。');
        await online.switchStation(server);
      } catch (err) { message=err.message||'切换站台失败，请稍后再试。'; }
    }
    try {
      if (root.BoxLoading?.run) await root.BoxLoading.run({assets:[],minDuration:950,prepare});
      else await prepare({});
    } catch { message='车站加载失败，请稍后再试。'; }
    finally {
      busy=submit.disabled=toggle.disabled=false;
      if (token===version&&message) feedback(message);
    }
  }
  function mountTravel() {
    function el(parent,tag,id,text) {
      const node=document.createElement(tag);
      if(id) node.id=id;
      if(text) node.textContent=text;
      if(tag==='button') node.type='button';
      parent.appendChild(node);
      return node;
    }
    const station=el(map,'div','mapStation');
    toggle=el(station,'button','mapStationNumber');
    toggle.title='切换站台';toggle.setAttribute('aria-controls','mapStationForm');
    menu=el(station,'form','mapStationForm');menu.autocomplete='off';
    field=el(menu,'input','mapStationInput');
    field.inputMode='numeric';field.maxLength=3;field.setAttribute('aria-label','站台号');
    el(menu,'small',null,'(输入1-120站台号)');
    submit=el(menu,'button',null,'切换站台');submit.type='submit';
    notice=el(menu,'div','mapStationNotice');notice.setAttribute('role','status');
    menu.addEventListener('submit',change);
    station.addEventListener('click',event=>event.stopPropagation());
    station.addEventListener('keydown',event=>{
      if (event.key==='Escape'&&!menu.hidden) { event.preventDefault();fold();toggle.focus(); }
      if (event.key!=='Escape'||event.defaultPrevented) event.stopPropagation();
    });
    toggle.addEventListener('click',()=>{
      if(!available()) return;
      if(!menu.hidden) return fold();
      menu.hidden=false;toggle.setAttribute('aria-expanded','true');field.focus({preventScroll:true});
    });
    const shortcuts=el(map,'nav','mapShortcuts');shortcuts.setAttribute('aria-label','我的地点');
    for(const [scene,label] of routes) {
      const button=el(shortcuts,'button',null,label);
      button.addEventListener('click',event=>{
        event.stopPropagation();
        if(!available()) return;
        root.BoxGame.stop();fold();
        if(scene==='meditationRoom') root.BoxScenes.load(scene);
        else root.BoxSocial?.goHome({scene});
      });
    }
    fold();refresh();
  }
  // Map pins lead to existing doors, never to an unrestricted copy of the
  // room. E.g. an inland traveller must still take the boat or wear Phantom.
  const signals=[
    ['mirrorWetland','7',208,350,'湿地中央，足球旁的镜子'],
    ['mirrorOasis','6',438,446,'沙漠右侧的绿洲'],
    ['mirrorVolcano','6',209,467,'沙漠左侧的火焰山'],
    ['mirrorDitch','8',792,167,'戴鲨鱼帽到马里亚纳，往土鱼沟走'],
    ['mirrorBeach','dinosaur',588,155,'从码头乘船或用魅影到岛上，再去海滩'],
    ['reverseBlackHole','blackHole',111,203,'戴上太空头盔，到梦乡的黑洞']
  ];
  let intel, trail;
  function clearTrail(){
    if(!trail)return;
    const {node,timer,next}=trail;
    trail=null;node.classList.remove('intel-target');clearTimeout(timer);
    root.removeEventListener('box:scenechanged',next);
  }
  function point(scene,rest){
    clearTrail();
    const scenes=root.BoxScenes;
    if(scenes?.current!==scene||!rest.length)return;
    const id=Object.keys(scenes.scenes[scene].doors).find(k=>scenes.scenes[scene].doors[k]===rest[0]);
    const node=id&&document.getElementById(id);
    if(!node)return;
    const next=()=>point(rest[0],rest.slice(1));
    trail={node,next,timer:setTimeout(clearTrail,30000)};
    root.addEventListener('box:scenechanged',next);
    node.classList.add('intel-target');node.focus({preventScroll:true});
  }
  function endIntel(restore=false){
    if(!intel)return;
    const {layer}=intel;intel.abort?.abort();
    intel=null;layer.remove();
    map.classList.remove('reading-intel');
    if(restore)document.getElementById('tbIntel')?.focus({preventScroll:true});
  }
  function openIntel(){
    const game=root.BoxGame,scenes=root.BoxScenes,origin=scenes?.current;
    if(busy||!map||!game||!origin||scenes.loading||root.BoxTravel?.active||root.BoxLoading?.active)return false;
    if(['dada','divingroom'].includes(origin))return game.handbookAction('map');
    const user=game.profile.account,station=game.profile.server;
    const routes=[];
    for(const [id,hub,x,y,clue] of signals){
      const room=scenes.scenes[id],from=room?.mirrorFrom,base=scenes.scenes[from];
      if(!base||base.mirrorPortal?.target!==id||room.doors[room.mirrorPortal?.id]!==from||
        (hub!==from&&!Object.values(scenes.scenes[hub]?.doors||{}).includes(from)))continue;
      const dots=room.ops.filter(o=>o.glint&&/^glint1000\d\d$/.test(o.id));
      if(!dots.length)continue;
      const path=hub===from?[from,id]:[hub,from,id];
      routes.push({id,x,y,base,room,dots,clue,path});
    }
    if(!routes.length)return false;
    clearTrail();game.closePanels();game.stop();game.show('worldMap');
    map.classList.add('reading-intel');
    function add(parent,tag,cls,label){
      const el=document.createElement(tag);el.className=cls;
      if(label)el.textContent=label;
      if(tag==='button')el.type='button';
      parent.appendChild(el);
      return el;
    }
    const layer=add(map,'section','spirit-intel');
    const current=intel={layer};
    layer.setAttribute('role','dialog');layer.setAttribute('aria-label','精灵情报地图');
    const valid=()=>intel===current&&available()&&origin===scenes.current&&
      game.profile.account===user&&game.profile.server===station;
    add(layer,'h2','intel-heading','精灵情报地图');
    const close=add(layer,'button','intel-close','×');
    close.setAttribute('aria-label','关闭精灵情报');
    close.addEventListener('click',()=>{if(intel===current){endIntel(true);game.hide('worldMap');}});
    layer.addEventListener('click',e=>e.stopPropagation());
    layer.addEventListener('keydown',e=>{
      e.stopPropagation();
      if(e.key==='Escape'){e.preventDefault();close.click();}
    });
    const pins=add(layer,'div','intel-pins'),info=add(layer,'div','intel-info');
    info.setAttribute('aria-live','polite');
    const total=routes.reduce((sum,r)=>sum+r.dots.length,0);
    const key=add(layer,'p','intel-key',routes.length+' 面魔镜  ·  '+total+' 处精灵光点');
    key.setAttribute('aria-live','polite');
    let done,active;
    function update(r){
      if(!done)return;
      const found=r.dots.filter(dot=>done.has(dot.id.slice(5))).length;
      const pending=r.dots.findIndex(dot=>dot.id==='glint'+active?.key);
      const text='已战胜 '+found+' / '+r.dots.length+' 处光点';
      r.pin.classList.add(pending>=0?'intel-pending':found===r.dots.length?'intel-complete':'intel-open');
      r.pin.setAttribute('aria-label',r.room.name+' · '+text+(pending>=0?' · 战斗中':''));
      if(r.counter)r.counter.textContent=found+'/'+r.dots.length;
      if(r.status)r.status.textContent=pending>=0?active.server+' 号站台 · '+(pending+1)+' 号战斗中':text;
    }
    function select(r){
      if(!valid())return;
      current.choice=r;
      for(const other of routes)other.pin.setAttribute('aria-pressed',String(r===other));
      info.replaceChildren();
      const here=r.path.indexOf(origin),inside=origin===r.id;
      const preview=add(info,'img','intel-portrait');
      preview.alt=r.room.name;preview.src=scenes.assetFor(r.id);
      if(r.room.background?.reflected)preview.classList.add('reflect');
      add(info,'h3','',r.room.name);
      r.status=add(info,'strong','',r.dots.length+' 处精灵光点');
      update(r);
      add(info,'p','',r.path.map(id=>scenes.scenes[id].name).join(' → '));
      add(info,'small','',inside?'就在这里，点击场景中的编号光点。':here>=0?'已到'+scenes.name+'，按指引寻找下一处入口。':r.clue);
      const target=r.path[0];
      const go=add(info,'button','intel-go',inside?'查看光点':here>=0?'标出入口':'前往'+scenes.scenes[target].name);
      go.addEventListener('click',()=>{
        if(!valid()||current.choice!==r)return;
        game.hide('worldMap');
        if(inside){
          const lamps=r.dots.map(o=>document.getElementById(o.id)).filter(Boolean);
          const pending=lamps.find(el=>el.id==='glint'+active?.key);
          const next=lamps.find(el=>!el.classList.contains('purified')&&
            (done?!done.has(el.id.slice(5)):!el.classList.contains('heard')));
          const lamp=pending||next||lamps.find(el=>!el.classList.contains('heard'))||lamps[0];
          lamp?.focus({preventScroll:true});
        }else if(here>=0)point(origin,r.path.slice(here+1));
        else game.travelTo(target,{onReady:()=>{
          if(game.profile.account===user&&game.profile.server===station)point(target,r.path.slice(1));
        }});
      });
    }
    for(const r of routes){
      const pin=r.pin=add(pins,'button','intel-pin',r.base.name);
      pin.style.left=r.x+'px';pin.style.top=r.y+'px';
      pin.setAttribute('aria-label',r.room.name+' · '+r.dots.length+' 处光点');
      pin.addEventListener('click',()=>select(r));
    }
    const initial=routes.find(r=>r.path.includes(origin))||routes[0];
    select(initial);initial.pin.focus({preventScroll:true});
    // Leave navigation and the focused button intact if this request is
    // slow, fails, or returns for a previous map/account.
    async function readIntel(){
      if(!root.BoxAPI?.request)return;
      current.abort=typeof AbortController!=='undefined'?new AbortController():null;
      try{
        const result=await root.BoxAPI.request('/api/spirits/intel',{adoptProfile:false,signal:current.abort?.signal});
        if(!valid()||result.account!==user||result.total!==total||!Array.isArray(result.cleared))return;
        const known=new Set(routes.flatMap(r=>r.dots.map(dot=>dot.id.slice(5))));
        done=new Set(result.cleared.filter(k=>known.has(k)));
        active=result.active;
        key.textContent='战胜邪恶精灵  '+done.size+' / '+total+'   ·   '+(done.size===total?'全部完成':'每图完成得活力药');
        for(const r of routes){
          r.counter=add(r.pin,'span','intel-count');
          update(r);
        }
      }catch{
        if(valid())key.textContent='进度未读到，重开情报可重试，仍能指路。';
      }
    }
    readIntel();
    return true;
  }
  function mount() {
    map = document.getElementById('worldMap');
    if (!map) return false;
    if (document.getElementById(ENTRY_ID)) return true;
    const button = document.createElement('button');
    button.id = ENTRY_ID; button.type = 'button'; button.textContent = '世界图鉴';
    button.setAttribute('aria-label', '世界图鉴，欣赏场景和经典角色');
    button.addEventListener('click', event => { event.stopPropagation(); open(); });
    map.appendChild(button);
    mountTravel();
    return true;
  }
  root.BoxWorldAtlas = Object.freeze({open, openIntel, mount, fold, refresh, get busy(){ return busy; }});
  if (!mount() && document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount, {once:true});
})(window);
