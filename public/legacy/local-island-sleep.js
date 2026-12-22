// One minute in the island sleep machine. The clock below is for display.
// Only the original uninterrupted visit can complete the transformation.
(function(root){
  'use strict';
  const aliases=['zztest','10110'];
  const valid=n=>Number.isSafeInteger(n)&&n>=0;
  const request=body=>root.BoxAPI.request('/api/claims/avatar',{method:'POST',body,adoptProfile:false});
  function matches(data,first){
    const p=data.profile,s=first.sleep,r=data.receipt;
    return p?.account===s.account&&p.server===s.server&&p.scene==='dinosaur'&&
      typeof data.replayed==='boolean'&&r&&typeof r.alreadyOwned==='boolean'&&
      ['ticket','account','server','startedAt','readyAt','hat'].every(key=>s[key]===r[key])&&
      valid(data.serverTime)&&valid(r.completedAt)&&r.completedAt>=s.readyAt&&r.completedAt<=data.serverTime&&
      aliases.includes(r.itemId)&&p.outfit?.hat===r.itemId&&
      p.inventory?.caps?.some(row=>String(row?.[0])===r.itemId);
  }
  function open(first,current){
    const {profile:p,serverTime,sleep:s}=first;
    if(!s||!p||p.scene!=='dinosaur'||s.account!==p.account||s.server!==p.server||
       s.hat!==(p.outfit?.hat||'default')||!valid(s.startedAt)||!valid(s.readyAt)||!valid(serverTime)||
       serverTime<s.startedAt||s.readyAt-s.startedAt!==60000||
       typeof s.ticket!=='string'||!/^[a-f0-9-]{36}$/.test(s.ticket))
      throw Error('请重新查看沉睡器。');
    const start=performance.now(),remaining=Math.max(0,s.readyAt-serverTime);
    const make=(tag,text)=>{
      const el=document.createElement(tag);if(text)el.textContent=text;return el;
    };
    const panel=make('dialog'),art=make('div'),face=make('section');
    panel.id='islandSleep';panel.setAttribute('aria-labelledby','sleepTitle');
    art.className='sleep-pod';art.setAttribute('aria-hidden','true');
    const title=make('h2','沉睡器'),status=make('p','请原地休息，睡醒就能变身！');
    title.id='sleepTitle';status.setAttribute('role','status');
    const clock=make('strong'),bar=make('progress'),cancel=make('button','取消变身');
    clock.setAttribute('role','timer');bar.max=60000;bar.setAttribute('aria-label','变身进度');
    const dismiss=make('button','先关闭');dismiss.hidden=true;
    face.append(title,clock,bar,status,cancel,dismiss);panel.append(art,face);
    const live=()=>current()&&root.BoxOnline?.ready&&root.BoxScenes?.current==='dinosaur';
    return new Promise((resolve,reject)=>{
      let timer,closed=false,busy=false;
      function close(data,error){
        if(closed)return;
        closed=true;clearInterval(timer);panel.close?.();panel.remove();
        if(error)reject(error);else resolve(data);
      }
      async function send(action){
        if(closed||busy||!live())return;
        busy=true;cancel.disabled=true;dismiss.hidden=true;
        status.textContent=action==='cancel'?'正在唤醒…':'正在确认变身…';
        try{
          const data=await request({action,ticket:s.ticket});
          if(!live())return close();
          if(action==='cancel'){
            if(data?.ticket!==s.ticket||data.cancelled!==true)throw Error('请重新查看沉睡器。');
            return close();
          }
          if(!matches(data,first))throw Error('请重新查看你的背包装扮。');
          close(data);
        }catch(error){
          if(closed||!live())return close();
          if(action==='finish'&&error.code==='SLEEP_WAIT'){
            status.textContent='服务器还在计时，请稍等。';
            setTimeout(()=>{if(!closed)busy=false;},1000);return;
          }
          if(action==='finish'&&(!error.status||error.status>=500)){
            status.textContent='结果还未核对，请重试。';
            cancel.textContent='核对变身';cancel.disabled=false;dismiss.hidden=false;
            cancel.onclick=()=>{busy=false;send('finish');};
            return;
          }
          close(null,error);
        }
      }
      function update(){
        if(!live())return close();
        const left=Math.max(0,remaining-(performance.now()-start));
        const seconds=Math.ceil(left/1000);
        clock.textContent=(seconds===60?'01':'00')+' : '+String(seconds%60).padStart(2,'0');
        bar.value=60000-left;
        if(!busy&&!left)send('finish');
      }
      dismiss.onclick=()=>close();
      cancel.onclick=()=>send('cancel');
      panel.oncancel=event=>{event.preventDefault();if(!busy)send('cancel');else if(!cancel.disabled)close();};
      document.body.append(panel);panel.showModal();cancel.focus({preventScroll:true});
      timer=setInterval(update,200);update();
    });
  }
  root.BoxIslandSleep={open};
})(window);
