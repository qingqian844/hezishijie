// One authenticated read per visit. A page can only decorate its own
// reader's map and cannot stamp a seal by writing to the host.
(function(root){
  'use strict';
  const stamps=['lens','chimes','letter','gate'],names=['starLens','starChimes','starLetter','starGate'];
  let active=null;
  function here(v){
    const p=root.BoxAPI?.getProfile?.();
    return active===v&&root.BoxScenes?.current==='lightyear'&&v?.account&&
      v.account===p?.account&&v.server===p?.server;
  }
  function ready(v){
    const room=root.BoxOnline?.room;
    return here(v)&&root.BoxOnline?.ready&&room?.scene==='lightyear'&&room.server===v.server;
  }
  function show(v,reply){
    const row=reply?.journal;
    if(!here(v)||reply?.account!==v.account||reply.server!==v.server||reply.scene!=='lightyear'||
       !Array.isArray(row)||row.length>4||new Set(row).size!==row.length||
       !row.every((part,i)=>stamps.includes(part)&&(part==='gate')===(i===3))||
       !v.saved.every((part,i)=>row[i]===part))return;
    v.saved=[...row];
    v.markers.forEach((n,i)=>{
      if(!n)return;
      const place=row.indexOf(stamps[i]),done=place>=0;
      n.classList.toggle('collected',done);
      if(i===3){
        const status=done?'星河旅人':row.length===3?'开启星门':'星印 '+row.length+' / 3';
        n.dataset.progress=status;n.setAttribute('aria-description',status);
        n.classList.toggle('unlocked',row.length===3);
      }else if(done)n.setAttribute('aria-description','已找到第'+(place+1)+'枚星印');
    });
  }
  function mount(){
    const {account,server}=root.BoxAPI.getProfile(),events=['box:online-count','box:scenechanged','box:profile'];
    const v=active={account,server,saved:[],markers:names.map(id=>document.getElementById(id)),ctrl:null};
    async function refresh(){
      if(!here(v)){
        v.ctrl?.abort();v.markers.forEach(n=>{
          if(!n)return;
          n.classList.remove('collected','unlocked');delete n.dataset.progress;n.removeAttribute('aria-description');
        });
        return;
      }
      if(v.ctrl||!ready(v))return;
      v.ctrl=new AbortController();
      try{
        const data=await root.BoxAPI.request('/api/lightyear',{signal:v.ctrl.signal,adoptProfile:false});
        show(v,data);
      }catch{/* An explicit click can always reopen the page and retry. */}
    }
    events.forEach(e=>root.addEventListener(e,refresh));refresh();
    return ()=>{
      if(active===v)active=null;
      v.ctrl?.abort();events.forEach(e=>root.removeEventListener(e,refresh));
    };
  }
  function update(reply,source){
    const frame=document.querySelector('#game2 iframe');
    if(!active||!source||frame?.contentWindow!==source||
      !/^canvas\/lightyear\/index\.html\?v=video-\d+#(lens|letter|chimes|gate)$/.test(frame.getAttribute('src')))return;
    show(active,reply);
  }
  root.BoxLightyear={mount,update};
})(window);
