/* The six blue plinths display this account's owned companions. Historical
 * screenshots provide geometry, never inventory, levels or grants. */
(function(root){
  'use strict';
  const IMAGE_IDS=new Set(['seedBaby','dropBaby','numbMonkey','thunderMice','yk','xxx','xlx','xlg','ppg','pkx','mxx','mll','llk','hmz','hhh','bhz']);
  const STARTER_NAMES={seedBaby:'木精灵',dropBaby:'水精灵',numbMonkey:'火精灵',thunderMice:'雷精灵'};
  const ELEMENTS={wood:'木',water:'水',fire:'火',thunder:'雷'};
  // Native coordinates of the restored 1580x996 room. The orange plinths
  // open the storage panel. Carried companions do not also stand here.
  const PLINTHS=[[1120,466],[1323,468],[1156,624],[1362,624],[1190,789],[1436,789]];
  let layer=null,tooltip=null,signature='',disposed=false;
  const $=id=>document.getElementById(id);
  function make(tag,className,text){const node=document.createElement(tag);node.className=className;if(text!==undefined)node.textContent=String(text);return node;}
  function profile(){const value=root.BoxAPI?.getProfile?.();return value?.account?value:null;}
  let visit=null;
  function owner(value){
    return String(root.BoxSocial?.ownerForScene?.('spiritRoom')||value?.visitOwner||value?.account||'');
  }
  function matches(data,value){
    const live=root.BoxOnline,room=live?.room;
    return !!data&&!!value&&root.BoxScenes?.current==='spiritRoom'&&live?.ready&&room?.scene==='spiritRoom'&&
      data.scene===room.scene&&data.server===room.server&&data.owner===room.owner&&data.owner!==value.account&&data.owner===owner(value);
  }
  function acceptVisit(packet){
    const value=profile();
    if(disposed||!matches(packet,value)||!Array.isArray(packet.displaySpirits))return false;
    visit={scene:packet.scene,server:packet.server,owner:packet.owner,account:value.account,
      rows:packet.displaySpirits.filter(row=>row&&(IMAGE_IDS.has(row.id)||root.BoxCompanions?.isFighter?.(row.id))).slice(0,PLINTHS.length)};
    render(true);return true;
  }
  function clearVisit(){if(visit){visit=null;render(true);}}
  function owned(value){return (Array.isArray(value?.inventory?.spirits)?value.inventory.spirits:[]).filter(row=>row&&row.location!=='bag'&&row.location!=='expedition'&&(IMAGE_IDS.has(row.id)||root.BoxCompanions?.isFighter?.(row.id)));}
  function name(row){return String(row.name||STARTER_NAMES[row.id]||'精灵').replace(/[\u0000-\u001f\u007f]/g,'').slice(0,24);}
  function level(row){return Number.isSafeInteger(row.level)&&row.level>0?row.level:null;}
  function element(row){return typeof row.element==='string'?(ELEMENTS[row.element]||row.element.replace(/[\u0000-\u001f\u007f]/g,'').slice(0,24)):'';}
  function description(row){return [name(row),level(row)===null?'':'Lv'+level(row),element(row)?element(row)+'属性':''].filter(Boolean).join('　');}
  function hideTooltip(){if(tooltip)tooltip.hidden=true;}
  function clear(){layer?.remove();layer=null;tooltip=null;signature='';}
  function inspect(row,event){
    event?.stopPropagation();hideTooltip();
    // Recheck current ownership when clicked; a removed record cannot open a
    // previous render's detail. This event only inspects and never equips.
    if(root.BoxScenes?.current!=='spiritRoom'||owner(profile())!==profile()?.account||!owned(profile()).some(item=>item.id===row.id&&item.instanceId===row.instanceId))return;
    root.dispatchEvent(new CustomEvent('box:spiritinspect',{detail:{id:row.id,...(row.instanceId&&{instanceId:row.instanceId})}}));
  }
  function showTooltip(row,point){
    if(!tooltip||!layer)return;
    tooltip.textContent=description(row);tooltip.hidden=false;
    const width=layer.getBoundingClientRect().width||1024,height=layer.getBoundingClientRect().height||630;
    const tipWidth=tooltip.offsetWidth||Math.min(260,tooltip.textContent.length*12+12);
    tooltip.style.left=Math.max(4,Math.min(width-tipWidth-5,point.x+12))+'px';
    tooltip.style.top=Math.max(4,Math.min(height-28,point.y+14))+'px';
  }
  function render(force=false){
    if(disposed)return;
    const value=profile(),container=$('mapContainer'),pic=$('mapPic');
    if(root.BoxScenes?.current!=='spiritRoom'||!value||!container||!pic){visit=null;clear();return;}
    const host=owner(value),guest=host!==value.account;
    if(visit&&(visit.account!==value.account||!matches(visit,value)))visit=null;
    const snapshot=visit,hostName=root.BoxSocial?.owner;
    const title=$('mapName');if(title)title.textContent=String(guest?(hostName?.account===host&&hostName.name||'好友'):(value.name||'小盒子')).replace(/[\u0000-\u001f\u007f]/g,'').slice(0,24)+'的精灵小屋';
    const items=guest?(snapshot?.rows||[]):owned(value);
    const pads=guest?null:root.BoxSpiritGym?.arrange?.(value,items);
    const rows=pads||items.slice(0,PLINTHS.length).map((row,index)=>({row,index}));
    const next=JSON.stringify([value.account,host,rows.map(({row,index,training})=>[index,training,row.id,row.instanceId,row.name,row.level,row.element,row.evolution,row.appearance,row.challenge,row.remaining,row.ordinary])]);
    if(!force&&layer?.isConnected&&next===signature)return;
    const focused=document.activeElement?.dataset?.sceneSpirit;
    clear();signature=next;
    if(!rows.length)return;
    layer=make('div','box-scene-companions');layer.id='sceneCompanions';layer.setAttribute('aria-label',guest?'好友的精灵展台':'我的精灵');
    container.appendChild(layer);
    const frame=container.getBoundingClientRect(),image=pic.getBoundingClientRect();
    const parent=layer.offsetParent?.getBoundingClientRect?.()||{left:0,top:0};
    layer.style.left=(frame.left-parent.left)+'px';layer.style.top=(frame.top-parent.top)+'px';
    layer.style.width=frame.width+'px';layer.style.height=frame.height+'px';
    rows.forEach(({row,index,training})=>{
      const [nativeX,nativeY]=PLINTHS[index];
      const x=image.left-frame.left+nativeX*(image.width||1024)/1580;
      const y=image.top-frame.top+nativeY*(image.height||645)/996;
      const depth=Math.max(0,Math.min(1,(y-65-90)/485));
      const control=make('button','scene-owned-spirit');control.type='button';control.dataset.sceneSpirit=row.id;control.dataset.plinth=String(index+1);
      control.style.left=(x-60)+'px';control.style.top=(y-110)+'px';control.style.zIndex=String(Math.round(100+79*depth));control.style.setProperty('--scene-spirit-scale',String(.86+.28*depth));
      const practice=guest&&typeof row.challenge==='string'&&row.challenge&&root.BoxCompanions?.openFriendPractice;
      const label=row.ordinary?'精灵PK':'友谊PK';
      const flag=row.remaining===0?'今日已满':row.remaining===1?label+' 1/2':row.remaining===2?label+' 2/2':label;
      control.setAttribute('aria-label',(training?'查看锻炼 · ':practice?flag+' · ':'')+description(row));control.setAttribute('aria-describedby','sceneSpiritTooltip');
      const ring=make('span','scene-spirit-ring');ring.setAttribute('aria-hidden','true');
      const picture=make('img','scene-spirit-image');picture.src=root.BoxCompanions?.formArt?.(row)||'map/spirit/'+row.id+'.png';picture.alt=name(row);picture.draggable=false;
      control.append(ring,picture);
      if(practice)control.append(make('span','scene-practice-flag',flag));
      if(training)control.dataset.training='true';
      else if(level(row)!==null)control.append(make('span','scene-spirit-level','Lv'+level(row)));
      control.addEventListener('pointerenter',event=>showTooltip(row,{x:event.clientX-frame.left,y:event.clientY-frame.top}));
      control.addEventListener('pointerleave',hideTooltip);control.addEventListener('pointerdown',event=>{event.stopPropagation();hideTooltip();});
      control.addEventListener('focus',()=>showTooltip(row,{x:x+38,y:y-104}));control.addEventListener('blur',hideTooltip);
      control.addEventListener('click',event=>{
        if(training){
          event.stopPropagation();hideTooltip();
          if(control.isConnected&&owner(profile())===profile()?.account)root.BoxSpiritGym?.open(index+1);
          return;
        }
        if(!guest)return inspect(row,event);
        event.stopPropagation();
        if(control.isConnected&&snapshot===visit&&matches(snapshot,profile())){
          if(practice){hideTooltip();practice(host,row);}
          else showTooltip(row,{x:x+38,y:y-104});
        }
      });
      control.addEventListener('keydown',event=>{if(event.key==='Escape')hideTooltip();if(['Enter',' ','Escape'].includes(event.key))event.stopPropagation();});
      layer.appendChild(control);
    });
    tooltip=make('div','scene-spirit-tooltip');tooltip.id='sceneSpiritTooltip';tooltip.setAttribute('role','tooltip');tooltip.hidden=true;layer.appendChild(tooltip);
    if(focused)layer.querySelector('[data-scene-spirit="'+focused+'"]')?.focus({preventScroll:true});
  }
  function refresh(){render();}
  function layout(){render(true);}
  function destroy(){disposed=true;visit=null;clear();root.removeEventListener('box:profile',refresh);root.removeEventListener('box:scenechanged',layout);root.removeEventListener('resize',layout);root.removeEventListener('pagehide',destroy);$('mapPic')?.removeEventListener('load',layout);}
  root.addEventListener('box:profile',refresh);root.addEventListener('box:scenechanged',layout);root.addEventListener('resize',layout);root.addEventListener('pagehide',destroy);$('mapPic')?.addEventListener('load',layout);
  root.BoxSceneCompanions={refresh,destroy,acceptVisit,clearVisit,get visible(){return !!layer;},get count(){return layer?.querySelectorAll('.scene-owned-spirit').length||0;}};
  refresh();
})(window);
