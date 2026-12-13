/* Source-led certificate artwork; personal fields are read from the owner-only API. */
(function(root){
  'use strict';
  let initialProfile=null,options={},layer=null,panel=null,record=null,busy=false,version=0,returnFocus=null,mode='entry',ownerAccount=null,readMode='decision';
  const assets={entry:'/legacy/UI/birth/entry-shell-v1.png',certificate:'/legacy/UI/birth/certificate-shell-v2.png',portrait:'/legacy/map/npc/kela.png'};
  const owned=()=>root.BoxAPI?.getProfile?.()||initialProfile;
  function node(tag,className,text){const el=document.createElement(tag);el.className=className||'';if(text!==undefined)el.textContent=text;return el;}
  function button(className,label,action){const el=node('button',className,label);el.type='button';el.setAttribute('aria-label',label);el.addEventListener('click',action);return el;}
  function dateParts(timestamp){
    const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}).formatToParts(new Date(timestamp));
    const values={};for(const part of parts)values[part.type]=part.value;
    return {date:values.year+'-'+values.month+'-'+values.day,time:values.hour+':'+values.minute+':'+values.second};
  }
  function close(restoreFocus=true){
    version++;layer?.remove();layer=null;panel=null;record=null;busy=false;mode='entry';ownerAccount=null;readMode='decision';
    const target=returnFocus;returnFocus=null;if(restoreFocus&&target?.isConnected)target.focus?.();
    return true;
  }
  function isolateKey(event){
    event.stopPropagation();if(event.key==='Escape'){event.preventDefault();close();return;}
    if(event.key!=='Tab')return;
    const controls=Array.from(layer?.querySelectorAll('button:not(:disabled)')||[]);
    if(!controls.length){event.preventDefault();panel?.focus();return;}
    const index=controls.indexOf(document.activeElement);
    if(index===-1||(event.shiftKey&&index===0)||(!event.shiftKey&&index===controls.length-1)){
      event.preventDefault();controls[event.shiftKey?controls.length-1:0].focus();
    }
  }
  function mount(){
    if(!owned()?.account)return false;
    // closePanels may itself call BoxBirth.close; run it before constructing DOM.
    (options.closePanels||(()=>root.BoxGame?.closePanels?.()))();
    (options.stop||(()=>root.BoxGame?.stop?.()))();
    ownerAccount=String(owned().account);
    returnFocus=document.activeElement;
    layer=node('section','birth-layer');layer.id='birthLayer';layer.setAttribute('role','dialog');layer.setAttribute('aria-modal','true');
    layer.addEventListener('click',event=>event.stopPropagation());layer.addEventListener('pointerdown',event=>event.stopPropagation());layer.addEventListener('keydown',isolateKey);
    const container=options.container||document.getElementById('mapContainer')||document.body;container.append(layer);
    return true;
  }
  function art(src){const img=node('img','birth-shell');img.src=src;img.alt='';img.draggable=false;return img;}
  function notice(text){const el=layer?.querySelector('.birth-status');if(el)el.textContent=text||'';const footer=layer?.querySelector('.birth-footer');if(footer)footer.hidden=!text;}
  function footer(){
    const el=node('div','birth-footer'),status=node('p','birth-status');status.setAttribute('role','status');
    const retry=button('birth-retry','重新读取',()=>{void loadRecord();});retry.disabled=busy;el.append(status,retry);el.hidden=true;layer.append(el);
  }
  function setBusy(value){
    busy=value;if(!layer)return;layer.setAttribute('aria-busy',String(value));
    for(const el of layer.querySelectorAll('.birth-retry,.birth-open-certificate'))el.disabled=value||(el.className.split(/\s+/).includes('birth-open-certificate')&&(!record||record.claimed));
  }
  function current(token,account){return token===version&&!!layer&&String(ownerAccount)===String(account)&&String(owned()?.account)===String(account);}
  function showWaiting(){
    mode='loading';layer.replaceChildren();layer.setAttribute('aria-label','正在读取出生证');
    panel=node('div','birth-entry');panel.tabIndex=-1;panel.append(art(assets.entry));
    const text=node('p','birth-loading-copy','正在读取领取记录…');text.setAttribute('role','status');
    const exit=button('birth-close birth-entry-close','×',()=>close());exit.setAttribute('aria-label','关闭出生证入口');
    panel.append(text,exit);layer.append(panel);footer();exit.focus();
  }
  function showEntry(){
    mode='entry';layer.replaceChildren();layer.setAttribute('aria-label','克拉妈妈，出生证');layer.setAttribute('aria-busy',String(busy));
    panel=node('div','birth-entry');panel.tabIndex=-1;panel.append(art(assets.entry));
    const portrait=node('img','birth-portrait');portrait.src=assets.portrait;portrait.alt='克拉妈妈';portrait.draggable=false;
    panel.append(portrait,node('p','birth-entry-name','克拉妈妈'),node('p','birth-entry-copy','出生证记录你的盒号、姓名和出生时间。'));
    const claim=button('birth-open-certificate','领出生证',()=>{void claimCertificate();});claim.title='领取自己的出生证';claim.disabled=busy;
    panel.append(claim,button('birth-close birth-entry-close','×',()=>close()));
    panel.querySelector('.birth-close').setAttribute('aria-label','关闭出生证入口');layer.append(panel);footer();claim.focus();
  }
  function showCertificate(){
    mode='certificate';layer.replaceChildren();layer.setAttribute('aria-label','出生证');layer.setAttribute('aria-busy',String(busy));
    panel=node('div','birth-certificate');panel.tabIndex=-1;panel.append(art(assets.certificate),node('h2','birth-title','出生证'));
    const fields=node('dl','birth-fields');
    for(const [key,label] of [['account','盒号：'],['name','姓名：'],['born','出生时间：']]){
      const row=node('div','birth-row birth-row-'+key);row.append(node('dt','birth-label',label));const value=node('dd','birth-value');value.dataset.field=key;value.textContent='—';row.append(value);fields.append(row);
    }
    panel.append(fields,node('span','birth-mayor-title','市长寄语'),node('p','birth-wish','祝小盒子身体棒棒的，快快长大！'));
    const exit=button('birth-close birth-certificate-close','×',()=>close());exit.setAttribute('aria-label','关闭出生证');panel.append(exit);layer.append(panel);
    footer();exit.focus();syncRecord();
  }
  function validRecord(result,account){
    const value=result?.birth;
    if(!value||String(value.owner?.account)!==String(account))throw new Error('出生证账号不匹配，请重新读取。');
    if(typeof value.owner.name!=='string'||!Number.isSafeInteger(value.bornAt)||value.bornAt<0||value.bornAt>8_640_000_000_000_000||value.timezone!=='Asia/Shanghai'||value.timeRule!=='local-registration'||typeof value.claimed!=='boolean'||(value.claimed? !Number.isSafeInteger(value.claimedAt)||value.claimedAt<0||value.claimedAt>8_640_000_000_000_000:value.claimedAt!==null))throw new Error('出生时间或领取记录暂不可用，请稍后重试。');
    return value;
  }
  function syncRecord(){
    if(!layer||mode!=='certificate')return;
    const profile=owned();if(!record||!profile||String(record.owner.account)!==String(profile.account))return;
    panel.querySelector('[data-field="account"]').textContent=String(profile.account);
    panel.querySelector('[data-field="name"]').textContent=profile.name||record.owner.name;
    const dates=dateParts(record.bornAt),time=node('time','birth-date',dates.date),clock=node('span','birth-clock',dates.time);time.dateTime=new Date(record.bornAt).toISOString();
    const born=panel.querySelector('[data-field="born"]');born.replaceChildren(time,clock);born.title='北京时间，以账号注册时间为准';
  }
  async function loadRecord(){
    if(!layer||busy)return false;
    const account=owned()?.account;if(!account){close();return false;}
    const token=++version;setBusy(true);record=null;notice('正在读取自己的出生证…');
    panel.querySelectorAll('.birth-value').forEach(el=>el.textContent='—');
    try{
      const getRecord=options.getRecord||(()=>root.BoxAPI.request('/api/citizen/birth',{method:'GET',adoptProfile:false}));
      const result=await getRecord();if(!current(token,account))return false;
      record=validRecord(result,account);setBusy(false);
      if(readMode==='certificate'||record.claimed)showCertificate();else showEntry();notice('');return true;
    }catch(error){if(current(token,account))notice(error?.message||'无法读取出生证，请稍后重试。');return false;}
    finally{if(current(token,account))setBusy(false);}
  }
  async function claimCertificate(){
    if(!layer||mode!=='entry'||busy||!record||record.claimed)return false;
    const account=owned()?.account;if(!account){close();return false;}
    const token=++version;setBusy(true);notice('正在领取自己的出生证…');
    try{
      const claim=options.claimRecord||(()=>root.BoxAPI.request('/api/citizen/birth/claim',{method:'POST',body:{},adoptProfile:false}));
      const result=await claim();if(!current(token,account))return false;
      const value=validRecord(result,account);if(!value.claimed)throw new Error('领取尚未完成，请重试。');
      record=value;setBusy(false);showCertificate();notice('');return true;
    }catch(error){if(current(token,account))notice(error?.message||'无法领取出生证，请稍后重试。');return false;}
    finally{if(current(token,account))setBusy(false);}
  }
  function open(){
    if(layer){panel?.focus();return true;}if(!mount())return false;readMode='decision';showWaiting();void loadRecord();return true;
  }
  async function openCertificate(){
    if(busy)return false;if(!layer&&!mount())return false;readMode='certificate';record=null;showCertificate();return loadRecord();
  }
  function init(config={}){close(false);options=config;initialProfile=config.profile||root.BoxAPI?.getProfile?.()||null;return api;}
  function handleHotspot(id){if(id!=='kela')return false;open();return true;}
  const api={init,open,openCertificate,close,handleHotspot,get visible(){return !!layer;}};root.BoxBirth=api;
  root.addEventListener('box:profile',event=>{
    initialProfile=event.detail||null;
    if(!initialProfile?.account||layer&&String(ownerAccount)!==String(initialProfile.account)){close(false);return;}syncRecord();
  });
  root.addEventListener('box:scenechanged',()=>close(false));root.addEventListener('pagehide',()=>close(false));
})(window);
