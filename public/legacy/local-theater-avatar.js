/* Private theater illustration adapter. Costumes are video-reference rebuilds;
 * native body/foot directions and actions remain owned by their existing APIs. */
(function(root){
  'use strict';
  const doc=root.document,ns='http://www.w3.org/2000/svg',unknownSkin='lightblue';
  const roles={
    '10219':{name:'小红帽',costumeId:'10241',className:'theater-red-costume'},
    '10220':{name:'大灰狼',costumeId:'10270',className:'theater-wolf-costume'},
    '10221':{name:'猎人',costumeId:'10269',className:'theater-hunter-costume'},
    '10222':{name:'外婆',costumeId:'10242',className:'theater-grandmother-costume'},
    '10223':{name:'一棵树',costumeId:'10237',className:'theater-tree-costume'}
  },records=new WeakMap(),live=new Set();
  let bank=null,bankPromise=null,observer=null,listening=false;
  const own=(object,key)=>Object.prototype.hasOwnProperty.call(object,key);
  const make=(tag,cls)=>{const el=doc.createElement(tag);el.className=cls;return el;};
  const direction=value=>{const n=Number(value);return Number.isInteger(n)?((n%8)+8)%8:3;};
  function pathDirection(path,previous){
    const points=[path?.from?.x,path?.from?.y,path?.to?.x,path?.to?.y];
    if(!points.every(Number.isFinite))return previous;
    const dx=points[2]-points[0],dy=points[3]-points[1];
    if(dx===0&&dy===0)return previous;
    // Same screen-coordinate directions as the existing world renderer.
    const angle=(Math.atan2(dy,dx)*180/Math.PI+360)%360;
    return angle<22.5||angle>=337.5?1:angle<67.5?2:angle<112.5?3:angle<157.5?4:angle<202.5?5:angle<247.5?6:angle<292.5?7:0;
  }
  function skin(record,value){
    record.unknown=!record.npc&&!(typeof value==='string'&&value.trim());
    record.skin=record.npc||record.unknown?unknownSkin:value.trim();
    record.node.dataset.skinUnknown=String(record.unknown);
    record.node.dataset.skinSource=record.npc?'local-default':record.unknown?'unknown':'provided';
    record.node.setAttribute('aria-label',roles[record.roleId].name+(record.unknown?'，肤色未知，浅蓝占位':record.npc?'，本地舞台演员':''));
  }
  function tint(record){
    record.node.querySelectorAll('.native-avatar-skin,.spriteFace,.spriteMouth').forEach(el=>{el.style.fill=record.skin;});
    root.BoxAvatarActions?.tint(record.node,record.skin);
  }
  function orientCostume(node,dir){
    const record=records.get(node);
    if(!record||record.disposed||dir===record.costumeDirection)return;
    record.costumeDirection=dir;
    const back=dir===0||dir===1||dir===5||dir===6||dir===7;
    const tree=record.roleId==='10223',hood=record.roleId==='10219'||record.roleId==='10220';
    const view=tree?['ne','e','se','s','se','e','ne','n'][dir]:hood?(back?'back':'front'):'cap';
    // The red hood's white tail points left in the rear-oblique footage.
    // Reverse the silhouette on the opposite side, never the body or its face.
    const mirrored=tree?(dir>=4&&dir<=6):hood?
      (back?(record.roleId==='10219'?dir===0||dir===1||dir===7:dir===5||dir===6):dir===2):dir<=2;
    const src='/legacy/life/episode2/theater-'+(tree?'pine-'+view+'.svg':
      record.roleId==='10220'?'wolf-head-'+view+'-v1.png':
      record.roleId==='10219'?'red-hood-'+view+'-v1.png':
      record.roleId==='10221'?'hunter-cap-v1.png':'grandmother-hair-v1.png');
    if(record.img.getAttribute('src')!==src)record.img.setAttribute('src',src);
    record.hat.dataset.view=view;record.hat.dataset.mirror=String(mirrored);record.img.classList.toggle('mirror',mirrored);
    record.node.dataset.costumeView=view;record.node.dataset.costumeMirror=String(mirrored);
    // Limited video-reference views and local fallbacks, not original eight-view clothing.
    record.node.dataset.costumeApproximation='video-reference-static';
  }
  function cancelAction(record){
    record.actionPose='stand';
    root.BoxAvatarActions?.stop(record.node);
  }
  function syncAction(record){
    if(!bank||!record.node.isConnected||record.disposed||record.moving)return;
    const wanted=record.blockedPose===record.pose?'stand':record.pose;
    if(wanted===record.actionPose)return;
    if(wanted==='stand'){cancelAction(record);return;}
    const method=wanted==='wave'?'greet':'dance',api=root.BoxAvatarActions;
    if(typeof api?.[method]!=='function')return;
    record.actionPose=wanted;
    // Native API owns asynchronous GIF cancellation, tint and expiry. Keep the
    // pose marker even if loading fails, so polling cannot restart that pose.
    const result=api[method](record.node,record.skin);
    if(result?.catch)result.catch(()=>{});
  }
  function paint(record){
    if(record.disposed||record.everMounted&&!record.node.isConnected)return;
    if(bank&&record.drawnDirection!==record.direction){
      record.box.innerHTML=bank[record.direction];
      record.box.querySelectorAll('[id]').forEach(el=>el.removeAttribute('id'));
      record.drawnDirection=record.direction;record.node.dataset.avatarReady='true';
      tint(record);root.BoxAvatarGeometry?.refresh();
    }
    const active=record.node.classList.contains('greeting')||record.node.classList.contains('dancing');
    orientCostume(record.node,active?3:record.direction);syncAction(record);
  }
  function inspectConnections(){
    let changed=false;
    for(const record of live){
      const connected=!!record.node.isConnected;
      if(record.connected===connected)continue;
      record.connected=connected;changed=true;
      if(connected){record.everMounted=true;paint(record);}
      else{
        // Removal cancels pending native loads as well as visible actions.
        if(record.pose!=='stand')record.blockedPose=record.pose;
        cancelAction(record);record.moving=false;record.node.classList.remove('moving','walkani');
      }
    }
    if(changed)root.BoxAvatarGeometry?.refresh();
  }
  function pagehide(){for(const record of [...live])dispose(record.node);}
  function observe(){
    if(!observer&&root.MutationObserver){observer=new root.MutationObserver(inspectConnections);observer.observe(doc.documentElement,{childList:true,subtree:true});}
    if(!listening){root.addEventListener?.('pagehide',pagehide);listening=true;}
  }
  function ready(){
    if(!bankPromise)bankPromise=root.fetch('/legacy/avatar-directions.json',{credentials:'same-origin'}).then(response=>{
      if(!response.ok)throw Error('Native avatar bank unavailable');return response.json();
    }).then(value=>{
      if(!Array.isArray(value)||value.length!==8||value.some(row=>typeof row!=='string'||!row.includes('native-avatar')||!row.includes('native-avatar-foot-bank')))throw Error('Invalid native avatar bank');
      bank=value;for(const record of live)paint(record);return true;
    }).catch(()=>{bankPromise=null;return false;});
    return bankPromise;
  }
  function create(options={}){
    const roleId=String(options.roleId||'');if(!own(roles,roleId))return null;
    const node=make('div','sprite theater-native-avatar spring'),top=make('div','moveTop'),hat=make('div','wearBox theater-costume '+roles[roleId].className);
    const seat=make('div','theater-costume-seat'),img=make('img','theater-costume-img'),box=doc.createElementNS(ns,'svg'),foot=make('div','foot'),bottom=make('div','moveBottom');
    box.setAttribute('class','box');box.setAttribute('viewBox','0 0 53 53');box.setAttribute('aria-hidden','true');img.setAttribute('alt','');img.setAttribute('aria-hidden','true');hat.appendChild(img);seat.appendChild(hat);top.append(seat,box,foot);node.append(top,bottom);node.setAttribute('role','img');
    node.dataset.role=roleId;node.dataset.costumeId=roles[roleId].costumeId;node.dataset.avatarReady='false';
    const record={node,top,hat,img,box,foot,roleId,npc:options.npc===true,direction:direction(options.direction??3),drawnDirection:null,pose:'stand',blockedPose:null,actionPose:'stand',moving:false,connected:false,everMounted:false,disposed:false};
    records.set(node,record);live.add(record);node.dataset.dir=String(record.direction);skin(record,options.skin);observe();paint(record);ready();return node;
  }
  function update(node,options={}){
    const record=records.get(node);if(!record||record.disposed)return false;
    inspectConnections();
    if(own(options,'skin')){const previous=record.skin;skin(record,options.skin);if(record.skin!==previous)tint(record);}
    if(own(options,'pose')){
      const pose=['wave','dance'].includes(options.pose)?options.pose:'stand';
      if(pose!==record.pose){record.pose=pose;record.blockedPose=null;}
    }
    const moving=own(options,'moving')?options.moving===true:record.moving;
    const at=Number.isFinite(options.time)?options.time:Date.now();
    if(own(options,'path')&&(!Number.isFinite(options.path?.startedAt)||at>=options.path.startedAt))record.direction=pathDirection(options.path,record.direction);
    if(moving){
      if(record.pose!=='stand')record.blockedPose=record.pose;
      if(!record.moving||record.actionPose!=='stand')cancelAction(record);
    }
    const changed=moving!==record.moving;record.moving=moving;
    node.dataset.dir=String(record.direction);node.classList.toggle('moving',moving);node.classList.toggle('walkani',moving);
    paint(record);if(changed)root.BoxAvatarGeometry?.refresh();return true;
  }
  function dispose(node){
    const record=records.get(node);if(!record||record.disposed)return false;
    record.disposed=true;cancelAction(record);live.delete(record);records.delete(node);node.classList.remove('moving','walkani');node.dataset.avatarDisposed='true';node.replaceChildren();root.BoxAvatarGeometry?.refresh();
    if(!live.size){observer?.disconnect();observer=null;if(listening)root.removeEventListener?.('pagehide',pagehide);listening=false;}
    return true;
  }
  root.BoxTheaterAvatar={create,update,dispose,ready,orientCostume};
})(window);
