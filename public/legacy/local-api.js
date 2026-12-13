/* Durable account, inventory and wallet state comes from the same-origin server. */
(function(){
  'use strict';var profile=null;
  function adopt(value){
    if(!value||!value.account)return profile;
    if(profile?.account===value.account&&Number.isInteger(profile.revision)&&(!Number.isInteger(value.revision)||value.revision<profile.revision))return profile;
    profile=value;
    try{localStorage.setItem('box-world-profile',JSON.stringify(value));localStorage.setItem('coin',String(value.coins));localStorage.setItem('savings',String(value.bankCoins));}catch(_){}
    window.dispatchEvent(new CustomEvent('box:profile',{detail:value}));
    if(window.parent!==window)window.parent.postMessage({type:'box-world:profile'},location.origin);
    return value;
  }
  async function request(path,options){
    options=options||{};var controller=new AbortController(),timer=setTimeout(function(){controller.abort();},15000);
    var external=options.signal,cancel=function(){controller.abort();};
    function cancelled(){if(controller.signal.aborted){var error=new Error('请求已取消');error.name='AbortError';error.code='REQUEST_ABORTED';throw error;}}
    if(external?.aborted)cancel();else external?.addEventListener('abort',cancel,{once:true});
    try{
      cancelled();
      var response=await fetch(path,{method:options.method||'GET',credentials:'same-origin',cache:'no-store',headers:options.body===undefined?{}:{'Content-Type':'application/json'},body:options.body===undefined?undefined:JSON.stringify(options.body),signal:controller.signal});
      cancelled();
      var data;try{data=await response.json();}catch(_){data={};}
      cancelled();
      if(!response.ok){var error=new Error(data.message||data.error?.message||'请求失败，请稍后再试');error.status=response.status;error.code=data.code||data.error?.code;throw error;}
      if(data.profile&&options.adoptProfile!==false)adopt(data.profile);return data;
    }catch(error){if(external?.aborted){var aborted=new Error('请求已取消');aborted.name='AbortError';aborted.code='REQUEST_ABORTED';throw aborted;}if(!error.status){var unavailable=new Error('连接服务器失败，请检查网络后重试');unavailable.name=error.name||'Error';throw unavailable;}throw error;}finally{clearTimeout(timer);external?.removeEventListener('abort',cancel);}
  }
  async function refresh(){await request('/api/session');return profile;}
  async function requireSession(){try{return await refresh();}catch(error){if(error.status===401){try{localStorage.removeItem('box-world-profile');}catch(_){}if(!window.BoxMobile?.navigate('/legacy/login.html'))window.top.location.replace('/legacy/login.html');}throw error;}}
  window.BoxAPI={request:request,adopt:adopt,refresh:refresh,requireSession:requireSession,getProfile:function(){return profile;}};
})();
