/* Source avatar vectors retain their art. Registered wear shares the body
   coordinate system and the same standing, walking and action frame clock. */
(function(root){
  'use strict';
  const records=new Map(),images=new Map(),cycle=680,count=17,startIndex=0;
  // Audited inner-body shoulder/base points, idle then 17 authored walk frames.
  const seatAnchors=[[[[3.525,17.925],[47.25,13.85],[25.56254,49.199719]],[[3.55,17.785181],[47.130373,13.663261],[25.583457,49.161475]],[[4.757691,8.309933],[48.835211,7.869982],[25.97278,41.715344]],[[4.757691,8.309933],[48.835211,7.869982],[25.97278,41.715344]],[[3.6,0.350359],[47.090454,-5.505518],[26.501223,30.643963]],[[4.1,0.150532],[46.991476,-6.303843],[27.352313,30.643271]],[[4.1,0.150532],[46.991476,-6.303843],[27.352313,30.643271]],[[3.45,0.050619],[45.841476,-7.652669],[27.481081,29.73398]],[[3.45,0.050619],[45.841476,-7.652669],[27.481081,29.73398]],[[2.85,6.34514],[44.741476,-2.507148],[28.512058,35.31996]],[[2.85,6.34514],[44.741476,-2.507148],[28.512058,35.31996]],[[6.25,11.390748],[49.95,14.687878],[25.082736,45.7758]],[[9.8,16.23653],[53.35,21.881615],[27.188961,51.394421]],[[9.8,16.23653],[53.35,21.881615],[27.188961,51.394421]],[[9.8,19.084051],[53.456008,23.297408],[27.877503,53.470491]],[[9.8,19.084051],[53.456008,23.297408],[27.877503,53.470491]],[[9.4,22.331224],[53.05,25.628354],[28.173763,56.710134]],[[7.35,25.378571],[52.416141,28.819441],[27.947859,57.494265]]],[[[8.739625,18.637875],[46.05,13.15],[26.453141,48.809515]],[[8.707918,18.772712],[46.027411,13.29035],[26.426868,48.916079]],[[5.641126,13.557031],[44.930385,11.743575],[22.147986,42.934365]],[[5.641126,13.557031],[44.930385,11.743575],[22.147986,42.934365]],[[3.723293,3.499472],[41.175533,-5.352363],[21.652521,32.041903]],[[10.615747,-3.385569],[40.875516,-5.402658],[21.570632,32.135241]],[[10.615747,-3.385569],[40.875516,-5.402658],[21.570632,32.135241]],[[10.974931,-2.671782],[41.040866,-5.710371],[23.231891,32.50762]],[[10.974931,-2.671782],[41.040866,-5.710371],[23.231891,32.50762]],[[10.156461,1.896535],[40.029525,-1.412108],[22.538018,37.129692]],[[10.156461,1.896535],[40.029525,-1.412108],[22.538018,37.129692]],[[9.66172,14.244593],[48.474542,11.541764],[25.719449,45.530439]],[[14.338865,19.201875],[53.868906,19.984114],[27.892493,51.396591]],[[14.338865,19.201875],[53.868906,19.984114],[27.892493,51.396591]],[[14.189028,21.000199],[53.769015,21.732485],[27.74003,53.194183]],[[14.189028,21.000199],[53.769015,21.732485],[27.74003,53.194183]],[[14.173469,22.670102],[53.868906,23.480856],[27.767636,54.836412]],[[11.365005,23.930437],[54.118636,26.128389],[28.513174,54.776092]]],[[[3.740845,13.514624],[47.3,17.75],[24.855576,49.045466]],[[3.939885,13.596506],[47.480464,17.885334],[25.045244,49.151884]],[[10.211737,3.836422],[52.326098,10.191913],[27.843946,41.601249]],[[10.211737,3.836422],[52.326098,10.191913],[27.843946,41.601249]],[[5.697987,0.375869],[47.976498,-1.534336],[29.234649,32.745688]],[[4.319356,1.749134],[47.380554,-2.697064],[29.992248,31.739266]],[[4.319356,1.749134],[47.380554,-2.697064],[29.992248,31.739266]],[[3.871798,1.970343],[47.080824,-2.647106],[30.05918,31.070119]],[[3.871798,1.970343],[47.080824,-2.647106],[30.05918,31.070119]],[[3.871798,6.916114],[46.881004,2.148792],[30.1151,36.000563]],[[3.871798,6.916114],[46.881004,2.148792],[30.1151,36.000563]],[[10.211737,14.177578],[52.326098,20.533069],[27.843946,51.942405]],[[12.046479,17.944618],[51.127178,25.82854],[33.639623,54.647987]],[[12.046479,17.944618],[51.127178,25.82854],[33.639623,54.647987]],[[12.046479,19.293464],[51.127178,27.177387],[33.639623,55.996834]],[[12.046479,19.293464],[51.127178,27.177387],[33.639623,55.996834]],[[12.046479,21.241798],[51.127178,29.12572],[33.639145,57.937544]],[[9.214944,24.72948],[51.177133,33.222217],[29.559158,60.387908]]],[[[12.69875,11.03375],[40.507467,10.965438],[26.231861,49.01359]],[[13.037388,10.126215],[40.320325,10.064244],[26.278212,48.309131]],[[11.085327,-3.124189],[41.120703,-3.40514],[26.403405,39.208675]],[[11.085327,-3.124189],[41.120703,-3.40514],[26.403405,39.208675]],[[8.282074,-7.643774],[44.918933,-8.293218],[26.15953,25.572444]],[[7.671319,-7.049962],[44.852791,-7.56663],[26.18399,25.773891]],[[7.671319,-7.049962],[44.852791,-7.56663],[26.18399,25.773891]],[[7.428207,-6.954245],[45.122979,-7.340192],[26.135596,25.55709]],[[7.428207,-6.954245],[45.122979,-7.340192],[26.135596,25.55709]],[[7.331755,-1.009817],[45.219236,-1.099371],[26.146085,30.822187]],[[7.331755,-1.009817],[45.219236,-1.099371],[26.146085,30.822187]],[[11.085327,5.018846],[40.514502,4.695673],[26.434598,47.299729]],[[10.947374,9.151076],[40.664653,8.991999],[26.196943,52.653089]],[[10.947374,9.151076],[40.664653,8.991999],[26.196943,52.653089]],[[10.970034,10.954371],[41.115107,11.090204],[26.139666,55.098708]],[[10.970034,10.954371],[41.115107,11.090204],[26.139666,55.098708]],[[10.478536,11.73598],[41.966374,11.670293],[26.103911,56.046177]],[[11.258528,14.078479],[41.065056,13.538111],[26.052971,55.945966]]],[[[3.225,18.175],[46.834651,13.983039],[25.592941,49.489923]],[[3.025,17.575],[46.52793,13.32168],[25.405359,48.881072]],[[0.875,8.475],[42.85,1.9],[25.500619,39.897121]],[[0.875,8.475],[42.85,1.9],[25.500619,39.897121]],[[5.296337,-3.314134],[47.650408,-1.34102],[23.994607,31.005463]],[[5.663884,-4.223304],[48.8,-0.25],[23.303377,30.031808]],[[5.663884,-4.223304],[48.8,-0.25],[23.303377,30.031808]],[[6.297216,-4.49828],[48.65,-0.3],[23.244909,29.361938]],[[6.297216,-4.49828],[48.65,-0.3],[23.244909,29.361938]],[[6.297216,0.45172],[48.55,4.6],[23.252364,34.313981]],[[6.297216,0.45172],[48.55,4.6],[23.252364,34.313981]],[[0.875,18.825],[42.5,11.95],[25.566202,50.26035]],[[2.1,24.1],[42.1,17.3],[19.595973,52.932814]],[[2.1,24.1],[42.1,17.3],[19.595973,52.932814]],[[2.1,25.45],[41.22912,17.57112],[19.629856,54.28948]],[[2.1,25.45],[41.22912,17.57112],[19.629856,54.28948]],[[2.1,27.45],[41.230853,19.540531],[19.629862,56.289481]],[[2.05,31.5],[44.1,23.0],[23.858893,58.738817]]],[[[7.26568,13.167012],[46.307645,18.38719],[26.085188,49.048443]],[[7.344327,12.968511],[46.388951,18.19526],[26.159787,48.849243]],[[8.784044,9.378363],[48.152576,11.251028],[30.617535,43.565787]],[[8.784044,9.378363],[48.152576,11.251028],[30.617535,43.565787]],[[12.485474,-4.3],[50.659147,4.584106],[30.589243,33.298265]],[[13.286304,-4.75],[51.140474,5.279427],[30.261402,33.394274]],[[13.286304,-4.75],[51.140474,5.279427],[30.261402,33.394274]],[[13.436459,-4.5],[51.611059,5.96519],[29.977742,33.480488]],[[13.436459,-4.5],[51.611059,5.96519],[29.977742,33.480488]],[[13.436459,0.05],[51.637159,10.585594],[29.949696,38.045977]],[[13.436459,0.05],[51.637159,10.585594],[29.949696,38.045977]],[[5.789552,11.551482],[45.569766,15.35],[26.523363,46.377724]],[[-0.030121,20.811243],[39.363333,18.9],[25.172256,52.604912]],[[-0.030121,20.811243],[39.363333,18.9],[25.172256,52.604912]],[[-0.180277,22.261243],[39.263229,20.35],[24.967946,54.060187]],[[-0.180277,22.261243],[39.263229,20.35],[24.967946,54.060187]],[[-0.037551,24.243378],[39.213178,22.1],[25.184138,56.001285]],[[0.036252,27.41901],[42.116187,25.5],[24.493909,56.167111]]],[[[4.718122,13.45902],[48.175,17.775],[26.029437,49.110458]],[[4.618457,13.525482],[48.175,17.775],[26.042932,49.106902]],[[7.25,6.3],[49.235767,7.897888],[27.65394,41.280842]],[[7.25,6.3],[49.235767,7.897888],[27.65394,41.280842]],[[7.35,-6.45],[50.3,-0.2],[27.027489,30.249912]],[[7.55,-7.3],[49.85,-0.35],[26.6563,30.151516]],[[7.55,-7.3],[49.85,-0.35],[26.6563,30.151516]],[[8.2,-8.25],[50.826786,-0.105357],[26.555187,29.242082]],[[8.2,-8.25],[50.826786,-0.105357],[26.555187,29.242082]],[[10.8,-3.95],[51.376786,6.144643],[25.122761,34.893317]],[[10.8,-3.95],[51.376786,6.144643],[25.122761,34.893317]],[[3.2,15.9],[47.65,10.9],[28.944603,45.282837]],[[-0.05,22.5],[44.15,15.75],[26.774833,50.84691]],[[-0.05,22.5],[44.15,15.75],[26.774833,50.84691]],[[-0.55,24.85],[44.05,18.5],[26.160704,52.991685]],[[-0.55,24.85],[44.05,18.5],[26.160704,52.991685]],[[2.45,24.05],[44.460554,21.757612],[25.652904,56.267133]],[[1.6,28.3],[46.65,24.95],[25.925087,57.102057]]],[[[13.254422,11.431293],[40.492978,11.289456],[26.691072,47.9]],[[13.963137,11.356155],[39.528585,11.485385],[26.400883,47.738881]],[[12.733291,10.093049],[41.025988,9.984756],[26.573228,47.188386]],[[12.733291,10.093049],[41.025988,9.984756],[26.573228,47.188386]],[[12.000228,-1.58501],[41.352189,-1.572806],[26.339878,37.783024]],[[11.515642,-3.206944],[41.326075,-3.332114],[26.366235,36.054144]],[[11.515642,-3.206944],[41.326075,-3.332114],[26.366235,36.054144]],[[11.365795,-4.357979],[41.751652,-4.111491],[26.416216,35.177583]],[[11.365795,-4.357979],[41.751652,-4.111491],[26.416216,35.177583]],[[11.042434,-0.219451],[42.079547,-0.038907],[26.418955,39.231229]],[[11.042434,-0.219451],[42.079547,-0.038907],[26.418955,39.231229]],[[12.714415,9.4044],[41.025988,9.184036],[26.573576,46.387666]],[[8.486265,17.771328],[40.635841,13.708271],[26.5462,50.391267]],[[8.486265,17.771328],[40.635841,13.708271],[26.5462,50.391267]],[[12.864262,17.261467],[41.085381,17.311512],[26.362781,54.545003]],[[12.864262,17.261467],[41.085381,17.311512],[26.362781,54.545003]],[[12.466719,18.010092],[41.235227,17.962097],[26.361493,55.345724]],[[11.749882,19.972181],[42.182652,20.050262],[26.66177,55.821124]]]];

  let observer=null,raf=0,active=false,nativeFoot=true,sequence=0,surfaces=null,surfacePending=false,surfaceFailed=false;
  const doc=root.document,ns='http://www.w3.org/2000/svg';
  const now=()=>root.performance?.now?.()??Date.now();
  function attr(node,key,value){value=String(value);if(node.getAttribute(key)!==value)node.setAttribute(key,value);}
  function svg(tag,cls){const node=doc.createElementNS(ns,tag);if(cls)attr(node,'class',cls);return node;}
  function stamp(node,moving,index){if(!node)return;const motion=moving?'walk':'idle';if(node.dataset.motion!==motion)node.dataset.motion=motion;if(node.dataset.frame!==String(index))node.dataset.frame=String(index);}
  function loadSurfaces(){
    if(surfaces||surfacePending||surfaceFailed)return;surfacePending=true;
    root.fetch('/legacy/UI/avatar/native/body-surfaces.json',{credentials:'same-origin'}).then(r=>{if(!r.ok)throw Error('Body surfaces unavailable');return r.json();}).then(bank=>{
      if(bank?.schemaVersion!==1||bank.coordinateSystem!=='host-53'||bank.registration?.[0]!==26.5||bank.registration?.[1]!==56||bank.directions?.length!==8||bank.directions.some(states=>states.length!==18||states.some(path=>typeof path!=='string'||!/^M[MLZ\d.,+\-\sEe]+$/.test(path))))throw Error('Invalid body surfaces');
      surfaces=bank.directions;refresh();
    }).catch(()=>{surfaceFailed=true;}).finally(()=>{surfacePending=false;});
  }
  function readyImage(src){
    let entry=images.get(src);
    if(!entry){const image=new root.Image();entry={image,ready:false};images.set(src,entry);image.onload=()=>{entry.ready=image.naturalWidth>0;refresh();};image.onerror=()=>{entry.ready=false;refresh();};image.src=src;entry.ready=image.complete&&image.naturalWidth>0;}
    return entry.ready;
  }
  function restoreClip(record){for(const node of record.clipped||[])if(node?.getAttribute('data-head-clip')===record.key){node.removeAttribute('clip-path');node.removeAttribute('data-head-clip');}record.clipped=[];}
  function clearSeat(record){
    if(record.loading)record.loading.onload=record.loading.onerror=null;
    record.loading=null;record.art=null;record.view=null;
    restoreClip(record);record.mount?.remove();record.back?.remove();record.back=null;record.defs?.remove();record.mount=null;record.defs=null;record.signature=null;
    if(record.hat){delete record.hat.dataset.seatMounted;delete record.hat.dataset.nativeHat;delete record.hat.dataset.motion;delete record.hat.dataset.frame;}
  }
  function cleanClone(sprite){
    sprite.querySelectorAll('.native-avatar-wear-layer,.native-head-defs,.native-hat-lining').forEach(node=>node.remove());
    sprite.querySelectorAll('[data-head-clip]').forEach(node=>{node.removeAttribute('clip-path');node.removeAttribute('data-head-clip');});
    sprite.querySelectorAll('.wearBox').forEach(node=>{delete node.dataset.seatMounted;delete node.dataset.nativeHat;});
  }
  function forget(sprite,record){record.footer?.remove();clearSeat(record);delete sprite.dataset.nativeGeometry;delete sprite.dataset.nativeFoot;delete sprite.dataset.nativeBodyVisible;delete sprite.dataset.nativeFootVisible;records.delete(sprite);}
  function seatMatrix(from,to,rigid,pivot){
    const [p0,p1,p2]=from,[q0,q1,q2]=to;
    if(rigid){
      const angle=Math.atan2(q1[1]-q0[1],q1[0]-q0[0])-Math.atan2(p1[1]-p0[1],p1[0]-p0[0]),a=Math.cos(angle),b=Math.sin(angle);
      let px=(p0[0]+p1[0])/2,py=(p0[1]+p1[1])/2,qx=(q0[0]+q1[0])/2,qy=(q0[1]+q1[1])/2;
      if(Array.isArray(pivot)&&pivot.length===2&&pivot.every(Number.isFinite)){
        // Keep rigid art unscaled, but follow the body's deformation at the
        // actual preplaced contact. The shoulder midpoint can leave a low hat
        // mouth behind when the native body stretches or compresses.
        const affine=seatMatrix(from,to,false);if(!affine)return null;
        [px,py]=pivot;qx=affine[0]*px+affine[2]*py+affine[4];qy=affine[1]*px+affine[3]*py+affine[5];
      }
      return[a,b,-b,a,qx-a*px+b*py,qy-b*px-a*py];
    }
    const ux=p1[0]-p0[0],uy=p1[1]-p0[1],vx=p2[0]-p0[0],vy=p2[1]-p0[1],ax=q1[0]-q0[0],ay=q1[1]-q0[1],bx=q2[0]-q0[0],by=q2[1]-q0[1],det=ux*vy-uy*vx;
    if(!Number.isFinite(det)||Math.abs(det)<1e-8)return null;
    const a=(ax*vy-bx*uy)/det,b=(ay*vy-by*uy)/det,c=(bx*ux-ax*vx)/det,d=(by*ux-ay*vx)/det,matrix=[a,b,c,d,q0[0]-a*p0[0]-c*p0[1],q0[1]-b*p0[0]-d*p0[1]];
    return matrix.every(Number.isFinite)&&a*d-b*c>0?matrix:null;
  }
  function clip(record,name,path,transform=''){
    const id=record.key+'-'+name;let node=record.defs.querySelector('#'+id);
    if(!node){node=svg('clipPath');attr(node,'id',id);attr(node,'clipPathUnits','userSpaceOnUse');node.appendChild(svg('path'));record.defs.appendChild(node);}
    attr(node.firstChild,'d',path);attr(node.firstChild,'transform',transform);return 'url(#'+id+')';
  }
  function placeArt(group,cfg){
    if(cfg.mirror)attr(group,'transform','translate('+(2*cfg.left+cfg.width)+' 0) scale(-1 1)');
    else group.removeAttribute('transform');
    const view=group.firstChild,f=cfg.frame;
    attr(view,'x',cfg.left);attr(view,'y',cfg.top);attr(view,'width',cfg.width);attr(view,'height',cfg.height);
    if(f)attr(view,'viewBox',[f.x,f.y,f.width,f.height].join(' '));
  }
  function paint(record,cfg,part){
    const group=svg('g'),image=svg('image'),view=cfg.frame?svg('svg'):image;
    attr(group,'data-wear-part',part);attr(view,'preserveAspectRatio','none');
    if(cfg.frame){
      attr(view,'overflow','hidden');
      attr(image,'width',cfg.frame.sheetWidth);attr(image,'height',cfg.frame.sheetHeight);
      view.appendChild(image);
    }
    // The HTML fallback is hidden on native avatars. WebKit also needs
    // SVG filter primitives on the mounted image to tint the scarf alone.
    if(part==='head'&&cfg.scarfRGB){
      const key=record.key+'-scarf',filter=svg('filter'),matrix=svg('feColorMatrix');
      const [r,g,b]=cfg.scarfRGB.map(v=>v/255);
      attr(filter,'id',key);attr(filter,'color-interpolation-filters','sRGB');
      attr(matrix,'type','matrix');
      attr(matrix,'values',[r,0,0,0,0, 0,g,0,0,0, 0,0,b,0,0, 0,0,0,1,0].join(' '));
      filter.appendChild(matrix);record.defs.appendChild(filter);
      attr(image,'filter','url(#'+key+')');
    }
    group.appendChild(view);placeArt(group,cfg);
    // An HTML Image used to probe the file is not the SVG image on screen.
    // Until *this* image loads leave the fallback visible and the body intact.
    if(!record.still&&part==='head'&&root.SVGImageElement&&image instanceof root.SVGImageElement){
      const seat=record.mount;
      record.loading=image;attr(seat,'visibility','hidden');
      const finish=ok=>{
        image.onload=image.onerror=null;
        if(record.loading!==image||record.mount!==seat||!ok)return;
        record.loading=null;seat.removeAttribute('visibility');record.back?.removeAttribute('visibility');refresh();
      };
      image.onload=()=>finish(true);image.onerror=()=>finish(false);
    }
    if(record.still&&cfg.frame){
      attr(view,'viewBox',[0,0,cfg.frame.width,cfg.frame.height].join(' '));
      attr(image,'width',cfg.frame.width);attr(image,'height',cfg.frame.height);
    }
    attr(image,'href',record.still||cfg.src);
    if(cfg.frameClipPath){const numbers=[...cfg.frameClipPath.matchAll(/(-?[\d.]+)%\s+(-?[\d.]+)%/g)];if(numbers.length>=3){const path=numbers.map((m,i)=>(i?'L':'M')+(cfg.left+Number(m[1])*cfg.width/100)+','+(cfg.top+Number(m[2])*cfg.height/100)).join(' ')+'Z';attr(group,'clip-path',clip(record,part+'-frame',path));}}
    return group;
  }
  function lineHead(record,cfg,box,wear){
    const lining=!cfg.underBody&&root.BoxVideoWear?.liningFor?.(cfg,wear);
    record.back?.remove();record.back=null;
    if(cfg.rearFrom){
      // Only the tip of the tied band is visible below the cheek. Both halves
      // reference one decoded image and turn about the same contact point.
      const front=record.mount.firstChild,image=front.firstChild;
      const y=cfg.top+cfg.height*cfg.rearFrom;
      const back=svg('g','native-hat-lining'),tail=svg('use');
      attr(image,'id',record.key+'-source');
      attr(front,'clip-path',clip(record,'cap','M-10 -100H100V'+y+'H-10Z'));
      attr(tail,'href','#'+record.key+'-source');
      attr(tail,'clip-path',clip(record,'tie','M-10 '+y+'H100V120H-10Z'));
      if(cfg.mirror)attr(tail,'transform',front.getAttribute('transform'));
      attr(back,'aria-hidden','true');attr(back,'pointer-events','none');
      if(record.loading)attr(back,'visibility','hidden');
      back.appendChild(tail);record.back=back;box.insertBefore(back,record.body);
      return;
    }
    if(!lining)return;
    // The inside wall behind the face follows the outer rim.
    const [color,path,transform]=lining,back=svg('g','native-hat-lining'),wall=svg('path');
    attr(back,'aria-hidden','true');attr(back,'pointer-events','none');
    if(record.loading)attr(back,'visibility','hidden');
    if(lining[3])attr(back,'data-face-window',path);
    attr(wall,'fill',color);attr(wall,'d',path);
    if(transform)attr(wall,'transform',transform);
    back.appendChild(wall);record.back=back;box.insertBefore(back,record.body);
  }
  function mount(record,cfg,box,wear){
    const mounted=record.mount?.parentNode===box&&record.defs?.parentNode===box;
    if(mounted&&record.view===wear&&record.art===cfg)return;
    const signature=JSON.stringify([cfg.id,cfg.src,cfg.left,cfg.top,cfg.width,cfg.height,cfg.mirror,cfg.frame,cfg.frameClipPath,cfg.underBody,cfg.cabinAttachment,wear]);
    if(mounted&&record.signature===signature)return;
    // Most turns use a different window on the same atlas. The original
    // mirror, lid and lining may still change; the image must stay attached.
    const old=record.art;
    if(mounted&&cfg.attachmentRole==='head'&&old?.id===cfg.id&&old.src===cfg.src&&
       !!old.frame===!!cfg.frame&&!old.frameClipPath&&!cfg.frameClipPath){
      record.signature=signature;record.art=cfg;record.view=wear;
      placeArt(record.mount.firstChild,cfg);lineHead(record,cfg,box,wear);
      return;
    }
    clearSeat(record);record.signature=signature;record.art=cfg;record.view=wear;
    record.defs=svg('defs','native-head-defs');box.appendChild(record.defs);
    const group=svg('g','native-avatar-wear-layer');attr(group,'aria-hidden','true');record.mount=group;
    if(cfg.attachmentRole==='cabin'){
      const cabin=cfg.cabinAttachment,back=paint(record,cfg,'back'),front=paint(record,cfg,'front');
      function cabinPath(points){return points.map((p,i)=>(i?'L':'M')+(cfg.left+p[0]*cfg.width)+','+(cfg.top+p[1]*cfg.height)).join(' ')+'Z';}
      attr(back,'clip-path',clip(record,'cabin-back',cabinPath(cabin.backClip)));attr(front,'clip-path',clip(record,'cabin-front',cabinPath(cabin.frontClip)));
      // The back belongs behind the unchanged box; the basket lip covers its
      // lower body. Both reference the same original PNG, with no redrawing.
      group.appendChild(front);record.back=back;box.insertBefore(back,record.body);back.classList.add('native-avatar-wear-layer');box.appendChild(group);
    }else{
      group.appendChild(paint(record,cfg,'head'));
      lineHead(record,cfg,box,wear);
      if(cfg.underBody)box.insertBefore(group,record.body);else box.appendChild(group);
    }
  }
  function fitInside(record,box,pose,direction,moving,index,closed=false,idlePath){
    // The registered outline preserves the main body and face while tucking
    // the loose lid underneath headwear. The SVG art itself stays untouched.
    // Sealed hats already have their own eyes and silhouette. Clip only the
    // native head, never the .box parent: it also owns the hat and action.
    // Use the same per-sprite clip lifecycle for swapping, cloning and actions.
    if(!closed&&!idlePath)loadSurfaces();
    const path=closed?'M0 0Z':idlePath||pose?.bodyClip||(pose?null:surfaces?.[direction]?.[moving?index+1:0]);
    const body=pose?box?.querySelector('.native-action-body-animation,.native-sit-body-animation'):record.body;
    if(!box||!path||!body){restoreClip(record);return;}
    if(record.clipped?.[0]!==body)restoreClip(record);
    if(record.defs?.parentNode!==box){record.defs=svg('defs','native-head-defs');box.appendChild(record.defs);}
    const offset=pose?'':'translate(-26.5 -56)';
    const shape=clip(record,'body',path,offset);
    // The face fits inside both the current body and the rigid rim. A turn
    // to an open profile must immediately switch back to the body alone.
    const opening=record.back?.getAttribute('data-face-window');
    if(!closed&&opening){
      const windowClip=clip(record,'opening',opening,offset+' '+record.back.getAttribute('transform'));
      attr(record.defs.querySelector('#'+record.key+'-opening'),'clip-path',shape);
      attr(body,'clip-path',windowClip);
    }else attr(body,'clip-path',shape);
    attr(body,'data-head-clip',record.key);record.clipped=[body];
  }
  function followHead(sprite,record,moving,index){
    const layer=sprite.querySelector('.wearBox');
    if(record.hat!==layer){clearSeat(record);record.back?.remove();record.back=null;record.hat=layer;}
    // Calling getHeadPose renders its body first, so no RAF ordering can make
    // the accessory use a neighbouring frame of a fast action.
    const pose=root.BoxAvatarActions?.getHeadPose?.(sprite,Date.now());
    // Sitting holds its last head frame. The foot can finish its own timeline;
    // subsequent redraws / outfit changes already pass through the observer.
    record.action=pose?!pose.headSettled:['greeting','dancing','sitting'].some(name=>sprite.classList.contains(name));
    const direction=pose?.direction??Number(record.body.dataset.direction??sprite.dataset.dir);
    const idle=seatAnchors[direction]?.[0],frame=pose?.anchors||(moving?seatAnchors[direction]?.[index+1]:idle);
    // Stage costumes are already registered in the 53px body coordinates but
    // aren't inventory items. Move the registration (not the mirrored image)
    // with this exact body frame, including when an action takes over the pose.
    if(layer?.classList.contains('theater-costume')){
      const seat=layer.parentNode;
      if(!seat?.classList.contains('theater-costume-seat'))return;
      root.BoxTheaterAvatar?.orientCostume?.(sprite,direction);
      fitInside(record,sprite.querySelector('.box'),pose,direction,moving,index);
      const matrix=idle&&frame&&idle!==frame?seatMatrix(idle,frame,true,[26.5,14]):null;
      const transform=matrix?'matrix('+matrix.map(v=>Number(v.toFixed(5))).join(',')+')':'none';
      if(seat.style.transform!==transform)seat.style.transform=transform;
      attr(seat,'data-head-frame',pose?pose.kind+':'+pose.frameIndex:(moving?'walk:'+index:'idle'));
      return;
    }
    const wear=(3-direction+8)%8,cfg=layer&&root.BoxInventory?.describeHat(layer.dataset.localHat,wear);
    // A turn can switch between a separate front and a seven-view atlas.
    // Only warm the current player's equipped hat, never a crowd or a preview.
    const directions=root.BoxHatDirections;
    if(sprite.id==='move'&&cfg?.attachmentRole==='head'&&directions?.status==='ready'&&record.warmed!==cfg.id){
      record.warmed=cfg.id;directions.prepareTurn?.(cfg.id);
    }
    // Registered descriptors are only returned after image dimensions pass.
    // A second Image probe here briefly unmounted a valid seat on first turn.
    if(!cfg||!['head','cabin'].includes(cfg.attachmentRole)||!Number.isFinite(cfg.height)||cfg.height<=0||
        (!directions?.isDescriptor?.(cfg)&&!readyImage(cfg.src))){
      clearSeat(record);record.back?.remove();record.back=null;return;
    }
    const box=sprite.querySelector('.box');if(!box)return;
    const matrix=cfg.attachmentRole==='cabin'?[1,0,0,1,0,0]:idle&&frame?seatMatrix(idle,frame,cfg.headAttachment?.fit==='rigid',cfg.headAnchor?.target):null;
    if(!matrix){clearSeat(record);record.back?.remove();record.back=null;return;}
    mount(record,cfg,box,wear);
    // Actions can append a new body without changing the outfit signature.
    // Reassert owned layers around every body, without recreating the image.
    if(record.back&&record.back.nextSibling!==record.body)box.insertBefore(record.back,record.body);
    if(cfg.underBody){if(record.mount.nextSibling!==record.body)box.insertBefore(record.mount,record.body);}
    else if(box.lastElementChild!==record.mount)box.appendChild(record.mount);
    if(record.loading){restoreClip(record);return;}
    layer.dataset.nativeHat='true';layer.dataset.seatMounted='true';stamp(layer,moving,index);layer.style.transform='scale(1)';
    const transform='matrix('+matrix.map(value=>Number(value.toFixed(5))).join(' ')+')';attr(record.mount,'transform',transform);
    if(record.back&&cfg.attachmentRole==='head')attr(record.back,'transform',transform);
    attr(record.mount,'data-local-hat',cfg.id);attr(record.mount,'data-head-frame',pose?pose.kind+':'+pose.frameIndex:(moving?'walk:'+index:'idle'));attr(record.mount,'data-seat-fit',cfg.headAttachment?.fit||'cabin');
    if(cfg.attachmentRole==='head'&&cfg.headAttachment?.lidMode==='inside'){
      fitInside(record,box,pose,direction,moving,index,root.BoxInventory.coversBox?.(cfg));
    }
    else restoreClip(record);
  }
  // The eight local banks contain two sibling groups. Replacing the whole
  // SVG removes even a decoded hat on every click, including straight ahead.
  // Leave the seat, clip definitions and active action layers in the document.
  function turn(box,dir,source){
    if(!active||!box||!source)return false;
    const body=box.querySelector('.native-avatar'),foot=box.querySelector('.native-avatar-foot-bank');
    if(!body||body.parentNode!==box||foot?.parentNode!==box)return false;
    if(body.dataset.direction===String(dir))return true;
    const bank=svg('svg');
    bank.innerHTML=source;
    const next=bank.querySelector('.native-avatar'),spring=bank.querySelector('.native-avatar-foot-bank');
    if(next?.dataset.direction!==String(dir)||spring?.parentNode!==bank||next.parentNode!==bank)return false;
    box.insertBefore(next,body);body.remove();
    box.insertBefore(spring,foot);foot.remove();
    return true;
  }
  function inspect(sprite,time){
    const body=sprite.querySelector('.box > .native-avatar');
    if(!body){if(records.has(sprite))forget(sprite,records.get(sprite));return null;}
    let record=records.get(sprite);
    if(!record){cleanClone(sprite);record={key:'head-seat-'+(++sequence),body:null,bank:null,footer:null,moving:false,started:time};records.set(sprite,record);}
    if(record.body&&record.body!==body){
      if(record.mount?.parentNode===body.parentNode&&record.defs?.parentNode===body.parentNode)restoreClip(record);
      else clearSeat(record);
    }
    const bank=sprite.querySelector('.box .native-avatar-foot-bank'),foot=sprite.querySelector('.foot');
    if(record.bank!==bank||record.foot!==foot){record.footer?.remove();record.footer=null;record.bank=bank;record.foot=foot;if(bank&&foot){foot.querySelectorAll('.native-avatar-foot-layer').forEach(n=>n.remove());const node=svg('svg','native-avatar-foot-layer');attr(node,'aria-hidden','true');attr(node,'viewBox','0 0 53 53');node.innerHTML='<g class="native-avatar" transform="translate(26.5 56)">'+bank.innerHTML+'</g>';foot.appendChild(node);record.footer=node;}}
    record.body=body;sprite.dataset.nativeGeometry='true';sprite.dataset.nativeFoot=String(nativeFoot&&!!record.footer);sprite.dataset.nativeBodyVisible=String(sprite.querySelector('.box')?.style.visibility!=='hidden');sprite.dataset.nativeFootVisible=String(foot?.style.display!=='none'&&foot?.style.visibility!=='hidden');
    const moving=sprite.dataset.locomotion!=='ride'&&sprite.dataset.locomotion!=='float'&&sprite.classList.contains('spring')&&sprite.classList.contains('walkani')&&!['greeting','dancing','sitting'].some(n=>sprite.classList.contains(n));
    if(moving&&!record.moving)record.started=time;record.moving=moving;
    const index=moving?(startIndex+Math.floor(Math.max(0,time-record.started)/(cycle/count)))%count:startIndex;
    stamp(body,moving,index);stamp(record.footer?.querySelector('.native-avatar'),moving,index);followHead(sprite,record,moving,index);return record;
  }
  function needsFrames(record){return record.moving||record.action;}
  function draw(time){raf=0;if(!active)return;let animate=false;for(const[sprite,record]of records){if(!sprite.isConnected){forget(sprite,record);continue;}const latest=inspect(sprite,time);if(latest&&needsFrames(latest))animate=true;}if(animate&&!doc.hidden)raf=root.requestAnimationFrame(draw);}
  function refresh(){if(!active)return api;const time=now();doc.querySelectorAll('.sprite').forEach(sprite=>inspect(sprite,time));for(const[sprite,record]of records)if(!sprite.isConnected)forget(sprite,record);if(!raf&&!doc.hidden&&[...records.values()].some(needsFrames))raf=root.requestAnimationFrame(draw);return api;}
  function visible(){refresh();}
  function destroy(){if(raf)root.cancelAnimationFrame(raf);raf=0;observer?.disconnect();observer=null;doc.removeEventListener('visibilitychange',visible);root.removeEventListener('pagehide',destroy);for(const[sprite,record]of records){record.back?.remove();forget(sprite,record);}active=false;}
  function init(settings={}){if(typeof settings.nativeFoot==='boolean')nativeFoot=settings.nativeFoot;if(active)return refresh();active=true;observer=new root.MutationObserver(refresh);observer.observe(doc.documentElement,{subtree:true,childList:true,attributes:true,attributeFilter:['class','data-dir','data-local-hat','data-locomotion']});doc.addEventListener('visibilitychange',visible);root.addEventListener('pagehide',destroy);return refresh();}
  function setNativeFoot(value){nativeFoot=!!value;return refresh();}
  // A photo gets the same two layers and face window as an idle sprite.
  // Never clone an on-screen player, their actions, chat or temporary effects.
  // The caller supplies a detached body and already-decoded embedded artwork.
  function dressStill(box,cfg,direction,bodyPath,pixels){
    const body=box.querySelector('.native-avatar');
    if(!body||!cfg||!Number.isInteger(direction)||direction<0||direction>7)return;
    if(!pixels?.startsWith('data:image/png;base64,'))throw Error('Invalid portrait');
    const record={key:'still-'+(++sequence),body,still:pixels};
    mount(record,cfg,box,(3-direction+8)%8);
    if(record.back)attr(record.back,'transform','translate(0 0)');
    if(cfg.attachmentRole==='head'&&cfg.headAttachment?.lidMode==='inside'){
      fitInside(record,box,null,direction,false,0,root.BoxInventory.coversBox?.(cfg),bodyPath);
    }
  }
  const api={init,refresh,destroy,setNativeFoot,turn,dressStill};root.BoxAvatarGeometry=api;
  if(doc.readyState==='loading')doc.addEventListener('DOMContentLoaded',()=>init(),{once:true});else init();
})(window);
