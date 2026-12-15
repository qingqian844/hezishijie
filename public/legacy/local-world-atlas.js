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
  root.BoxWorldAtlas = Object.freeze({open, mount, fold, refresh, get busy(){ return busy; }});
  if (!mount() && document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount, {once:true});
})(window);
