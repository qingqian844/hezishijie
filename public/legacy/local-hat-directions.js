/* Precalibrated reconstructed views. Original wear remains the fallback until
 * the one JSON request and the selected source image have both succeeded. */
(function(root){
  'use strict';
  const url='/legacy/data/hat-directions-r28.json',sourceType='local-direction-reconstruction';
  // A game card may live below /legacy/canvas/. Resolve local sources from
  // this script's directory, not from the embedding page.
  const assetBase=root.document?.currentScript?.src;
  const hats=new Map(),aliases=new Map(),images=new Map(),owned=new WeakSet();
  let status='loading',failureCode=null,notificationQueued=false;
  const finite=Number.isFinite,positive=value=>finite(value)&&value>0;
  const integer=value=>Number.isSafeInteger(value)&&value>0;
  const pair=value=>Array.isArray(value)&&value.length===2&&value.every(finite);
  const source=value=>typeof value==='string'&&/^(?:assets\/wear\/|canvas\/mall\/assets\/wear\/|life\/episode2\/)[A-Za-z0-9_./-]+\.(?:png|webp)$/.test(value)&&!value.split('/').includes('..');
  const identity=value=>typeof value==='string'&&/^[A-Za-z0-9_-]+$/.test(value);
  function notify(){
    if(notificationQueued)return;notificationQueued=true;
    Promise.resolve().then(()=>{
      notificationQueued=false;
      root.BoxInventory?.refresh?.({preservePreview:true});root.BoxAvatarGeometry?.refresh?.();
      if(root.CustomEvent&&root.dispatchEvent)root.dispatchEvent(new root.CustomEvent('box:hat-directions',{detail:{status,failureCode}}));
    });
  }
  function freeze(value){
    if(value&&typeof value==='object'&&!Object.isFrozen(value)){Object.values(value).forEach(freeze);Object.freeze(value);}return value;
  }
  function normalize(id,row,wearDirection){
    if(!row||typeof row!=='object'||!source(row.src)||!['width','height'].every(key=>positive(row[key]))||!['left','top'].every(key=>finite(row[key])))throw Error('INVALID_PLACEMENT');
    if(row.attachmentRole!=='head'||row.seatFit!==true||row.scale!==1||typeof row.showBody!=='boolean'||typeof row.showFoot!=='boolean'||!finite(row.paddingBottom)||row.paddingBottom<0)throw Error('INVALID_HEAD_ROLE');
    const head=row.headAttachment,image=row.imageFrame,anchor=row.headAnchor;
    if(!head||typeof head.strategy!=='string'||!head.strategy||!['affine','rigid'].includes(head.fit)||!['inside','outside'].includes(head.lidMode))throw Error('INVALID_HEAD_FIT');
    if(!image||!['sourceWidth','sourceHeight','width','height'].every(key=>integer(image[key])))throw Error('INVALID_IMAGE_FRAME');
    if(!anchor||anchor.space!=='frame-pixels-before-mirror'||!pair(anchor.source)||!pair(anchor.target)||anchor.placementAlreadyApplied!==true)throw Error('INVALID_HEAD_ANCHOR');
    if(row.mirror!==undefined&&typeof row.mirror!=='boolean')throw Error('INVALID_MIRROR');
    const f=row.frame;
    if(f){
      if(!['x','y'].every(key=>Number.isSafeInteger(f[key])&&f[key]>=0)||!['width','height','sheetWidth','sheetHeight'].every(key=>integer(f[key]))||f.x+f.width>f.sheetWidth||f.y+f.height>f.sheetHeight||f.sheetWidth!==image.sourceWidth||f.sheetHeight!==image.sourceHeight||f.width!==image.width||f.height!==image.height)throw Error('INVALID_ATLAS_CROP');
    }else if(image.width!==image.sourceWidth||image.height!==image.sourceHeight)throw Error('MISSING_ATLAS_CROP');
    if(row.frameClipPath!==undefined&&(typeof row.frameClipPath!=='string'||!/^polygon\([-\d.% ,]+\)$/.test(row.frameClipPath)))throw Error('INVALID_FRAME_CLIP');
    if(row.sourceSink!==undefined&&!finite(row.sourceSink))throw Error('INVALID_SOURCE_SINK');
    const cfg={id,src:row.src,width:row.width,height:row.height,left:row.left,top:row.top,
      scale:1,mirror:!!row.mirror,showBody:row.showBody,showFoot:row.showFoot,paddingBottom:row.paddingBottom,
      attachmentRole:'head',seatFit:true,directionRegistration:true,
      ...(wearDirection===0?{preservedOriginalFront:true}:{sourceType}),
      seatModel:typeof row.seatModel==='string'?row.seatModel:'pixel-contact-native-frame-r28',seatStrategy:head.strategy,
      headAttachment:{strategy:head.strategy,fit:head.fit,lidMode:head.lidMode},
      imageFrame:{sourceWidth:image.sourceWidth,sourceHeight:image.sourceHeight,width:image.width,height:image.height,
        view:typeof image.view==='string'?image.view:sourceType,
        ...(f?{crop:{x:f.x,y:f.y,width:f.width,height:f.height}}:{})},
      headAnchor:{space:anchor.space,source:[...anchor.source],target:[...anchor.target],
        sheetSource:[anchor.source[0]+(f?.x||0),anchor.source[1]+(f?.y||0)],
        kind:typeof anchor.kind==='string'?anchor.kind:'measured-image-contact',placementAlreadyApplied:true},
      ...(f?{frame:{x:f.x,y:f.y,width:f.width,height:f.height,sheetWidth:f.sheetWidth,sheetHeight:f.sheetHeight}}:{}),
      ...(row.frameClipPath?{frameClipPath:row.frameClipPath}:{}),
      ...(row.underBody===true?{underBody:true}:{}),
      ...(row.sourceSink!==undefined?{sourceSink:row.sourceSink}:{}),
      ...(row.sourceFloat===true?{sourceFloat:true}:{})};
    owned.add(cfg);return freeze(cfg);
  }
  function accept(bank){
    if(bank?.schemaVersion!==1||bank.coordinateSystem!=='host-53'||bank.registration?.length!==2||bank.registration[0]!==26.5||bank.registration[1]!==56||bank.sourceType!==sourceType||!bank.hats||typeof bank.hats!=='object'||Array.isArray(bank.hats))throw Error('INVALID_BANK');
    const next=new Map(),nextAliases=new Map(),sizes=new Map();
    for(const [id,hat]of Object.entries(bank.hats)){
      if(!identity(id)||!Array.isArray(hat?.directions)||hat.directions.length!==8)throw Error('INCOMPLETE_DIRECTIONS');
      const directions=hat.directions.map((row,direction)=>normalize(id,row,direction));
      for(const cfg of directions){const size=cfg.imageFrame.sourceWidth+':'+cfg.imageFrame.sourceHeight;if(sizes.has(cfg.src)&&sizes.get(cfg.src)!==size)throw Error('CONFLICTING_IMAGE_DIMENSIONS');sizes.set(cfg.src,size);}
      next.set(id,Object.freeze(directions));
    }
    if(!next.size)throw Error('EMPTY_BANK');
    if(bank.aliases!==undefined&&(!bank.aliases||typeof bank.aliases!=='object'||Array.isArray(bank.aliases)))throw Error('INVALID_ALIASES');
    for(const [alias,id]of Object.entries(bank.aliases||{})){
      if(!identity(alias)||!identity(id)||!next.has(id)||next.has(alias))throw Error('INVALID_ALIAS');nextAliases.set(alias,id);
    }
    for(const [id,directions]of next)hats.set(id,directions);
    for(const [alias,id]of nextAliases)aliases.set(alias,id);
    status='ready';notify();return true;
  }
  function imageReady(cfg){
    let entry=images.get(cfg.src);
    if(!entry){
      const image=new root.Image();entry={image,state:'loading',width:cfg.imageFrame.sourceWidth,height:cfg.imageFrame.sourceHeight};images.set(cfg.src,entry);
      let settle;entry.done=new Promise(resolve=>{settle=resolve;});
      const finish=ok=>{
        if(entry.state!=='loading')return;
        entry.state=ok&&image.naturalWidth===entry.width&&image.naturalHeight===entry.height?'ready':'failed';
        image.onload=image.onerror=null;settle(entry.state==='ready');notify();
      };
      image.onload=()=>finish(true);image.onerror=()=>finish(false);image.src=assetBase?new URL(cfg.src,assetBase).href:cfg.src;
      if(image.complete)finish(image.naturalWidth>0);
    }
    return entry.state==='ready';
  }
  // The player turns with a click, while actions use the front view. Use
  // the same dimension-checked cache for both; don't walk the whole closet.
  function prepareTurn(id){
    if(status!=='ready'||root.navigator?.connection?.saveData)return;
    const views=hats.get(aliases.get(String(id))||String(id));
    if(!views)return;
    imageReady(views[0]);
    if(views[1].frame)imageReady(views[1]);
  }
  function describe(id,wearDirection=0){
    if(status!=='ready')return null;
    id=String(id||'default');const canonical=aliases.get(id)||id,directions=hats.get(canonical);if(!directions)return null;
    const parsed=Number(wearDirection),direction=(((finite(parsed)?Math.trunc(parsed):0)%8)+8)%8,cfg=directions[direction];
    return imageReady(cfg)?cfg:null;
  }
  const ready=Promise.resolve().then(()=>root.fetch(url,{credentials:'same-origin'})).then(response=>{
    if(!response.ok)throw Error('BANK_HTTP_FAILED');return response.json();
  }).then(accept).catch(error=>{hats.clear();aliases.clear();status='failed';failureCode=/^[A-Z_]+$/.test(error?.message||'')?error.message:'BANK_LOAD_FAILED';notify();return false;});
  // Unlike a moving sprite, a printed portrait cannot repaint itself
  // when the side-view atlas finishes loading. Wait for that one image.
  async function preparePhoto(id,wear){
    await ready;
    const cfg=hats.get(aliases.get(String(id))||String(id))?.[wear];
    if(!cfg||imageReady(cfg))return;
    await images.get(cfg.src).done;
  }
  root.BoxHatDirections=Object.freeze({describe,prepareTurn,preparePhoto,ready,isDescriptor:cfg=>!!cfg&&owned.has(cfg),get status(){return status;},get failureCode(){return failureCode;}});
})(window);
