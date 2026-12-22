/* Episode 1 24:27–25:02. Only the server may grant or consume parts. */
(function(root){
  'use strict';
  if(root.BoxGalaxyParts)return;
  let catalog=null,state=null,layer=null,initialized=false,version=0,busy=false,account='',readTask=null,catalogTask=null,writeTask=null;
  let receipt=null,walking=0,noticeTimer,opening=false;
  const requests=new Map(),scene=()=>String(root.BoxScenes?.current||''),own=()=>String(root.BoxAPI?.getProfile?.()?.account||'');
  const make=(tag,cls,text)=>{const node=document.createElement(tag);if(cls)node.className=cls;if(text!==undefined)node.textContent=text;return node;};
  const activeRoom=()=>scene()==='10'||scene()==='peanutplanet'||catalog?.trail?.some(point=>point.scene===scene());
  function hideNotice(){
    root.clearTimeout?.(noticeTimer);const n=document.getElementById('galaxyNotice');if(n)n.hidden=true;
  }
  function notice(text,error=false){
    hideNotice();let node=document.getElementById('galaxyNotice');
    if(!node){node=make('p','galaxy-notice');node.id='galaxyNotice';node.setAttribute('role','status');document.body.append(node);}
    node.textContent=text;node.dataset.error=String(error);node.hidden=false;
    noticeTimer=root.setTimeout?.(hideNotice,error?6000:3500);
  }
  function dismiss(){
    receipt?.remove();receipt=null;
  }
  function confirmPart(part){
    hideNotice();dismiss();
    receipt=make('div','galaxy-overlay');receipt.id='galaxyReceipt';
    const box=make('section','galaxy-confirm'),transfer=make('div','galaxy-transfer'),picture=make('img'),bag=make('img');
    box.setAttribute('role','alertdialog');box.setAttribute('aria-label','系统提示');box.setAttribute('aria-modal','true');
    picture.src=part.image;picture.alt=part.name;bag.src='life/timed-backpack-icon.png';bag.alt='背包';
    transfer.append(picture,make('span','','→'),bag);
    const line=make('p','galaxy-message','获得'),ok=make('button','galaxy-ok','确定');
    line.append(make('strong','',part.name),make('span','','，已放入背包中。'));ok.type='button';ok.id='galaxyConfirm';
    ok.addEventListener('click',dismiss);
    for(const event of ['pointerdown','click'])receipt.addEventListener(event,e=>e.stopPropagation());
    receipt.addEventListener('keydown',e=>{
      e.stopPropagation();
      if(e.key==='Escape'){e.preventDefault();dismiss();}
      if(e.key==='Tab'){e.preventDefault();ok.focus();}
    });
    box.append(make('h2','','系统提示'),transfer,line,ok);receipt.append(box);
    (document.getElementById('mapContainer')||document.body).append(receipt);ok.focus?.({preventScroll:true});
  }
  function validState(value){
    if(!catalog||!Array.isArray(value?.parts)||value.parts.length!==catalog.parts.length)return false;
    return typeof value.assembled==='boolean'&&catalog.parts.every(part=>value.parts.some(item=>item?.id===part.id&&[0,1].includes(item.owned)));
  }
  function adopt(data){if(String(data.profile?.account)!==own()||!validState(data.galaxy))return false;root.BoxAPI.adopt(data.profile);state=data.galaxy;render();return true;}
  async function loadCatalog(){if(catalog)return catalog;if(!catalogTask)catalogTask=root.BoxAPI.request('/api/galaxy/catalog',{adoptProfile:false}).then(data=>{if(!Array.isArray(data.parts)||data.parts.length!==6)throw Error('部件资料暂时无法读取');return catalog=data;}).catch(error=>{catalogTask=null;throw error;});return catalogTask;}
  async function refresh(){const token=version,actor=own();if(readTask?.token===token)return readTask.promise;const task={token,promise:null};task.promise=(async()=>{try{await loadCatalog();for(let n=0;n<2;n++){const data=await root.BoxAPI.request('/api/galaxy',{adoptProfile:false});if(token!==version||actor!==own())return null;if((data.profile?.revision||0)<(root.BoxAPI.getProfile()?.revision||0)){if(!n)continue;return null;}return adopt(data)?data:null;}}catch(error){if(token===version&&activeRoom())notice(error.message,true);return null;}finally{if(readTask===task)readTask=null;}})();readTask=task;return task.promise;}
  function clear(){version++;walking++;opening=false;layer?.remove();layer=null;hideNotice();dismiss();}
  function render(){
    layer?.remove();layer=null;
    if(!catalog||!state||state.assembled)return;
    const trail=catalog.trail?.find(p=>p.scene===scene());
    if(scene()!=='10'&&!trail)return;
    layer=make('div','galaxy-parts');layer.id='galaxyParts';
    for(const part of catalog.parts){
      if(trail&&part.id!==trail.id)continue;
      const owned=state.parts.find(item=>item.id===part.id);
      if(owned?.owned||owned?.claimed)continue;
      const spot=trail||part,button=make('button','galaxy-part scene-hotspot');
      button.type='button';button.dataset.id=part.id;button.disabled=busy;
      button.setAttribute('aria-label','拾取'+part.name);button.title=part.name;
      button.style.left=(spot.x-22)+'px';button.style.top=(spot.y-22)+'px';
      const img=make('img');img.src=part.image;img.alt=part.name;img.draggable=false;button.append(img);
      button.addEventListener('pointerdown',event=>event.stopPropagation());
      const token=version;
      button.addEventListener('click',event=>{
        event.stopPropagation();
        if(version!==token||spot.scene!==scene()||button.parentNode!==layer)return;
        // The six old film anchors use the character's upper-left corner.
        // Additional locations use the feet, just like other scene objects.
        const target=trail?{...part,scene:spot.scene,x:spot.x-25,y:spot.y-65}:part;
        walkTo(target,()=>pick(target));
      });
      layer.append(button);
    }
    document.getElementById('mapContainer')?.append(layer);
  }
  function walkTo(point,arrived){
    if(busy||receipt)return;
    if(!root.BoxOnline?.ready){notice('正在连接，请稍后再试。',true);return;}
    const from=scene(),actor=own(),step=++walking;let finishing=false;
    const active=()=>scene()===from&&own()===actor&&walking===step;
    notice('正在前往'+(point.name||'银河七号组装机')+'…');
    root.BoxGame.moveTo(point.x,point.y,false,{onArrival:async()=>{
      if(finishing||!active())return;
      finishing=true;
      let saved=false;
      try{saved=await root.BoxOnline.flushMovement?.({wait:true});}catch{}
      if(!active())return;
      if(!saved){notice('位置尚未确认，请重新点击目标。',true);return;}
      walking++;hideNotice();arrived();
    }});
  }
  function verifiedPickup(data,part,actor){
    if(!validState(data?.galaxy))return false;
    const row=data.galaxy.parts.find(item=>item.id===part.id),id=data.receiptId;
    return data?.profile?.account===actor&&typeof id==='string'&&id.length>0&&
      data.pickup?.partId===part.id&&data.pickup.id===id&&row?.receiptId===id&&row.claimed===true&&
      ((row.owned===1&&!row.consumed&&data.profile.inventory?.items?.some(item=>Array.isArray(item)&&item[1]===part.id))||
       (data.replayed&&row.consumed&&data.galaxy.assembled));
  }
  async function pick(part){
    if(busy||receipt||scene()!==part.scene)return;
    busy=true;const task={};writeTask=task;const actor=own(),token=version;
    let requestId=requests.get(part.id);
    if(!requestId){requestId=root.crypto.randomUUID();requests.set(part.id,requestId);}
    render();
    try{
      const data=await root.BoxAPI.request('/api/galaxy/pick',{method:'POST',body:{partId:part.id,requestId},adoptProfile:false});
      if(actor!==own()||writeTask!==task)return;
      if(!verifiedPickup(data,part,actor))throw Error('背包尚未确认这件部件，请再试一次。');
      requests.delete(part.id);root.BoxAPI.adopt(data.profile);
      if(token!==version||scene()!==part.scene)return;
      if(data.profile.revision<root.BoxAPI.getProfile()?.revision){await refresh();return;}
      state=data.galaxy;
      if(state.assembled)notice('银河七号已组装，请到背包查看。');
      else confirmPart(part);
    }catch(error){
      if(token===version&&actor===own())notice(error.message||'拾取失败，请再点击部件重试。',true);
    }finally{if(writeTask===task){writeTask=null;busy=false;render();}}
  }
  async function assembly(){
    if(busy||opening||scene()!=='peanutplanet')return;
    const token=version;opening=true;
    const current=await refresh();
    if(token!==version)return;
    opening=false;
    if(!current||!state){notice('暂时没能核对背包，请再试一次。',true);return;}
    if(state.assembled){notice('你已经拥有银河七号，可以在背包中装备。');return;}
    if(!state.canAssemble||!state.parts.every(item=>item.owned===1)){
      const missing=state.parts.filter(item=>!item.owned).map(item=>item.name);
      notice('请先在梦乡收集：'+missing.join('、'),true);return;
    }
    walkTo(catalog.rules.assembly,()=>root.BoxGame.openFrame('canvas/assemble_no7/index.html','银河七号组装机'));
  }
  async function init(){account=own();if(!initialized){initialized=true;root.addEventListener('box:scenechanged',()=>{clear();if(activeRoom())refresh();});root.addEventListener('box:profile',event=>{if(event.detail?.account&&String(event.detail.account)!==account){clear();account=own();state=null;requests.clear();writeTask=null;busy=false;if(activeRoom())refresh();}});root.addEventListener('pagehide',clear);}try{await loadCatalog();if(activeRoom())await refresh();}catch(error){if(activeRoom())notice(error.message,true);}}
  root.BoxGalaxyParts={init,refresh,handleHotspot(id){if(id==='getno7Cap'){assembly();return true;}return false;},get state(){return state;}};
})(window);
