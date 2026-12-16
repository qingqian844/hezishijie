// Do not persist another user's progress on a shared computer. Only decorate
// the currently mounted room, and only with keys registered by that room.
(function(root){
  'use strict';
  let view=null;
  const events=['box:online-count','box:profile','box:scenechanged'];
  function mark(profile,keys){
    const live=root.BoxAPI?.getProfile?.(),v=view;
    if(!v||!live||!Array.isArray(keys)||!profile||v.scene!==root.BoxScenes?.current||
      profile.scene!==v.scene||live.scene!==v.scene||live.account!==profile.account||
      live.server!==profile.server||v.account!==profile.account||v.server!==profile.server)return;
    const lit=new Set(keys);
    for(const op of root.BoxScenes.scenes[v.scene].ops){
      if(!op.glint)continue;
      const lamp=document.getElementById(op.id);
      if(!lamp)continue;
      const done=lit.has(op.id.slice(5));
      lamp.classList.toggle('heard',done);
      lamp.setAttribute('aria-label',op.label+(done?' · 已点亮':''));
    }
    v.done=true;
  }
  function mount(scene){
    const {account,server}=root.BoxAPI?.getProfile?.()||{};
    const v=view={scene,account,server,life:new AbortController()};
    async function read(){
      const p=root.BoxAPI?.getProfile?.();
      if(view!==v||!account||v.done||v.reading||root.BoxScenes?.current!==scene||p?.scene!==scene||
        p.account!==v.account||p.server!==v.server||root.BoxOnline?.room?.scene!==scene)return;
      v.reading=true;
      try{
        const r=await root.BoxAPI.request('/api/echoes',{adoptProfile:false,signal:v.life.signal});
        if(view===v&&!v.done)mark(r.profile,r.echo?.list.find(row=>row.scene===scene)?.done);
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
