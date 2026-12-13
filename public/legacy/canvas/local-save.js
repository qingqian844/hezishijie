/* Account-scoped progress only. Wallets and the world inventory use their own server APIs. */
(function(){
  'use strict';
  const owners=new Map(),queues=new Map();
  function status(text,failed){
    let el=document.getElementById('boxSaveStatus');
    if(!el){el=document.createElement('div');el.id='boxSaveStatus';el.setAttribute('role','status');el.style.cssText='position:fixed;left:50%;bottom:6px;transform:translateX(-50%);z-index:99999;padding:5px 12px;border-radius:7px;background:#fff3ce;color:#76502c;font:12px Arial;pointer-events:none;max-width:85%;text-align:center';document.body.append(el);}
    el.textContent=text;el.hidden=false;clearTimeout(status.timer);if(!failed)status.timer=setTimeout(()=>{el.hidden=true;},2500);
  }
  async function session(){if(!window.BoxAPI)throw new Error('登录服务未就绪');return BoxAPI.requireSession();}
  async function load(slot){
    try{const p=await session(),r=await BoxAPI.request('/api/saves/'+encodeURIComponent(slot));owners.set(slot,p.account);return r.data??null;}
    catch(error){status('账号存档读取失败，请重新打开此页面。',true);throw error;}
  }
  function write(slot,value){
    const data=JSON.parse(JSON.stringify(value));
    const previous=queues.get(slot)||Promise.resolve();
    const pending=previous.catch(()=>{}).then(async()=>{
      status('正在保存账号进度…');
      const p=await session();
      if(!owners.has(slot)||owners.get(slot)!==p.account)throw new Error('账号已变化，请重新打开页面');
      const r=await BoxAPI.request('/api/saves/'+encodeURIComponent(slot),{method:'PUT',body:{data}});
      status('账号进度已保存');return r.data;
    }).catch(error=>{status('进度未保存：'+(error.message||'连接服务器失败'),true);throw error;});
    queues.set(slot,pending);return pending;
  }
  function flush(){return Promise.all([...queues.values()]);}
  window.BoxSave={load,write,flush,status};
})();
