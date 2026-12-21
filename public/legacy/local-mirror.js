// Do not persist another user's progress on a shared computer. Only decorate
// the currently mounted room, and only with keys registered by that room.
(function(root){
  'use strict';
  let view=null;
  const events=['box:online-count','box:profile','box:scenechanged'];
  function mark(profile,keys,cleared){
    const live=root.BoxAPI?.getProfile?.(),v=view;
    if(!v||!live||(!Array.isArray(keys)&&!Array.isArray(cleared))||!profile||v.scene!==root.BoxScenes?.current||
      profile.scene!==v.scene||live.scene!==v.scene||live.account!==profile.account||
      live.server!==profile.server||v.account!==profile.account||v.server!==profile.server)return;
    if(Array.isArray(keys)){v.lit=new Set(keys);v.done=true;}
    // A slow entry read must not erase a battle won since that read started.
    if(Array.isArray(cleared))for(const key of cleared)v.cleared.add(key);
    for(const op of root.BoxScenes.scenes[v.scene].ops){
      if(!op.glint)continue;
      const lamp=document.getElementById(op.id);
      if(!lamp)continue;
      const key=op.id.slice(5),done=v.lit.has(key),won=v.cleared.has(key);
      lamp.classList.toggle('heard',done);lamp.classList.toggle('purified',won);
      lamp.setAttribute('aria-label',op.label+(done?' · 已点亮':'')+(won?' · 已战胜':''));
    }
  }
  function mount(scene){
    const {account,server}=root.BoxAPI?.getProfile?.()||{};
    const v=view={scene,account,server,lit:new Set(),cleared:new Set(),life:new AbortController()};
    async function read(){
      const p=root.BoxAPI?.getProfile?.();
      if(view!==v||!account||v.done||v.reading||root.BoxScenes?.current!==scene||p?.scene!==scene||
        p.account!==v.account||p.server!==v.server||root.BoxOnline?.room?.scene!==scene)return;
      v.reading=true;
      try{
        const r=await root.BoxAPI.request('/api/echoes',{adoptProfile:false,signal:v.life.signal});
        if(view===v)mark(r.profile,v.done?null:r.echo?.list.find(row=>row.scene===scene)?.done,r.echo?.cleared);
      }catch{}finally{v.reading=false;}
    }
    events.forEach(e=>root.addEventListener(e,read));read();
    return ()=>{
      if(view===v)view=null;
      events.forEach(e=>root.removeEventListener(e,read));v.life.abort();
    };
  }
  root.BoxMirror={mount,mark};
})(window);
