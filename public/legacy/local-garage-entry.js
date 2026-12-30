/* The passport can show a painted car with an accessory before any trip.
 * The collection loads the growth book only. Workshop and PK belong to
 * the garage room and are activated by the first committed visit. */
(function(root){
  'use strict';
  let pending=null;
  const profile=()=>root.BoxAPI?.getProfile?.();
  const location=()=>root.BoxScenes?.current;
  const owner=()=>root.BoxSocial?.ownerForScene?.('garage')||profile()?.account;
  const charmSrc=id=>typeof id==='string'&&/^420000(?:2[4-9]|3[012])$/.test(id)?'/legacy/UI/garage/charms/'+id+'.svg':'';
  // Tint the vehicle shell, never the charm layered over it. The thirteen
  // classic vectors share a body gradient. Glass, tyres, lamps and accents
  // retain their own paint. The starter is the one raster in this series.
  const pigments={
    gray:['e7edf5','a1afbd','536173',0],sun:['fffcca','ffd33c','be7711',8],
    leaf:['e1ffb3','6bd248','258045',64],orange:['ffe6a8','ff8728','c74409',-20],
    rose:['ffe4f4','ff88ba','bb3168',-81],mint:['c1fff1','34dabe','0e837a',113],
    ocean:['beebff','329cf4','1c549c',165],berry:['ffc9b1','ed3947','ae1231',-51],
    grape:['f2d9ff','ac6af0','622aa7',223],cocoa:['ffe3b4','a86b4a','60321f',-21]
  };
  const shells=new Map(),apples=new Map();
  function tintClassic(source,colors){
    const stops=source.match(/<radialGradient id="(?:paint|shell|gelato)"[^>]*>[\s\S]*?<\/radialGradient>/)?.[0];
    if(!stops)return '';
    const list=colors.slice(0,3);
    if(stops.includes('id="shell"')||stops.match(/stop-color=/g)?.length===4)list.unshift('fff8ec');
    if(stops.match(/stop-color="#[\da-f]{6}"/gi)?.length!==list.length)return '';
    const shell=stops.replace(/stop-color="#[\da-f]{6}"/gi,()=>('stop-color="#'+list.shift()+'"'));
    return 'data:image/svg+xml,'+encodeURIComponent(source.replace(stops,()=>shell));
  }
  function tintApple(base,colors){
    if(base.naturalWidth!==119||base.naturalHeight!==122)return '';
    const surface=document.createElement('canvas');
    surface.width=119;surface.height=122;
    const ctx=surface.getContext('2d');
    ctx.drawImage(base,0,0);
    const image=ctx.getImageData(0,0,119,122),pixels=image.data;
    const shades=colors.slice(0,3).map(hex=>hex.match(/../g).map(pair=>parseInt(pair,16)));
    for(let i=0;i<pixels.length;i+=4){
      const r=pixels[i],g=pixels[i+1],b=pixels[i+2];
      // The yellow-green body has a different hue from the green leaf.
      if(!pixels[i+3]||g-b<12||g-r<4||g-r>.54*(g-b))continue;
      const dark=g<202,from=shades[dark?2:1],to=shades[dark?1:0];
      const light=dark?Math.max(0,(g-84)/118):(g-202)/53;
      for(let ch=0;ch<3;ch++)pixels[i+ch]=from[ch]+(to[ch]-from[ch])*light;
    }
    ctx.putImageData(image,0,0);
    return surface.toDataURL('image/png');
  }
  function tint(base){
    const id=base.dataset.paint;
    if(!Object.hasOwn(pigments,id))return;
    const original=base.src,path=base.getAttribute?.('src')||original;
    const apple=/^(?:\/legacy\/)?UI\/garage\/native-reference\/apple-car-v1\.png$/.test(path);
    const model=/^\/legacy\/UI\/garage\/classic\/(410000\d{2}|local-cake)-v1\.svg$/.test(path);
    const vehicle=/^\/legacy\/UI\/garage\/transport\/410000(?:5[5-9]|60)-v1\.svg$/.test(path);
    const seasonal=/^\/legacy\/UI\/garage\/(?:icecream\/41000(?:099|10[0-3])|snow\/4100004[1-5])-v1\.svg$/.test(path);
    if(!apple&&!model&&!vehicle&&!seasonal)return;
    const colors=pigments[id];
    // Short fallback during decoding or when a canvas isn't available.
    base.style.filter=id==='gray'?'grayscale(1)':'grayscale(1) sepia(1) saturate(4) hue-rotate('+colors[3]+'deg)';
    function show(uri){
      if(!uri||base.src!==original||base.dataset.paint!==id)return;
      base.style.filter='none';base.src=uri;
    }
    if(apple){
      const ready=()=>{
        if(base.src!==original)return;
        try{
          const uri=apples.get(id)||tintApple(base,colors);
          if(uri)apples.set(id,uri);
          show(uri);
        }catch{}
      };
      if(base.complete)ready();else base.addEventListener('load',ready,{once:true});
    }else if(root.fetch){
      if(!shells.has(path))shells.set(path,root.fetch(path,{cache:'force-cache'}).then(r=>{
        if(!r.ok)throw Error();
        return r.text();
      }));
      shells.get(path).then(svg=>show(tintClassic(svg,colors))).catch(()=>shells.delete(path));
    }
  }
  function dressCar(base,id){
    tint(base);
    const src=charmSrc(id);
    if(!src)return base;
    const frame=document.createElement('span'),piece=document.createElement('img');
    frame.className=base.className+' garage-dressed';frame.dataset.charm=id;
    piece.className='garage-car-charm';piece.alt='';piece.draggable=false;
    piece.addEventListener('error',()=>{piece.hidden=true;});piece.src=src;
    base.className='garage-painted-base';frame.append(base,piece);return frame;
  }
  function init(){
    return root.BoxGarageGrowth.init({profile:profile(),applyProfile:p=>root.BoxAPI.adopt(p),
      onOpenTransport:()=>root.BoxCompanions.openGarage(),stopMovement:()=>root.BoxGame.stop()});
  }
  function close(){
    if(!pending)return;
    pending.remove();pending=null;
    root.removeEventListener('box:scenechange',close);
    root.removeEventListener('box:logout',close);
    root.removeEventListener('pagehide',close);
    root.removeEventListener('keydown',escape);
  }
  function escape(event){if(event.key==='Escape'){event.preventDefault();close();}}
  function openCars(){
    if(pending||!profile()?.account)return false;
    if(location()==='garage'||root.BoxGarageGrowth?.initialized)return root.BoxGarageGrowth?.openCars();
    const {account,server}=profile(),scene=location(),host=owner();
    const pane=pending=document.createElement('div');pane.id='garageEntryWait';
    const card=document.createElement('section'),info=document.createElement('p');
    card.setAttribute('role','dialog');card.setAttribute('aria-label','我的赛车');
    info.setAttribute('role','status');
    const current=()=>pending===pane&&profile()?.account===account&&profile()?.server===server&&
      scene===location()&&host===owner();
    function button(title,run){
      const b=document.createElement('button');b.type='button';b.textContent=title;
      b.onclick=()=>{if(pending===pane&&b.isConnected)run();};return b;
    }
    const cancel=button('取消',close);
    async function run(){
      if(!current()){if(pending===pane)close();return;}
      info.textContent='正在打开我的赛车…';card.replaceChildren(info,cancel);cancel.focus();
      try{
        await root.BoxSceneLoading.prepareStyles('garageInventory');
        if(!current()){if(pending===pane)close();return;}
        const book=init();close();book.openCars();
      }catch{
        if(!current()){if(pending===pane)close();return;}
        info.textContent='赛车手册载入失败，请重试。';
        const retry=button('重试',run);card.replaceChildren(info,retry,cancel);retry.focus();
      }
    }
    pane.append(card);document.body.append(pane);
    root.addEventListener('box:scenechange',close);root.addEventListener('box:logout',close);
    root.addEventListener('pagehide',close);root.addEventListener('keydown',escape);
    run();return true;
  }
  function summerRaceLine(row,first,time){
    if(row?.kind!=='goggles'||!Number.isSafeInteger(time)||row.day!==Math.floor((time+28800000)/86400000)||
       typeof row.lit!=='boolean'||!Number.isSafeInteger(row.stars)||row.stars<1||row.stars>30||
       !Number.isSafeInteger(row.amount)||(first?row.amount<5||row.amount>10:row.amount!==3))return '';
    return '防风镜 +'+row.amount+' · '+(row.lit?'点亮第 '+row.stars+' 颗星':'活跃星 '+row.stars+'/30');
  }
  function flowerDates(row){
    const y=row?.year;
    if(!Number.isSafeInteger(y)||y<2013||!['may','summer'].includes(row.season))return false;
    const may=row.season==='may',start=Date.UTC(y,may?4:6,may?9:4)-28800000;
    return row.start===start&&row.end===start+(may?14:42)*86400000;
  }
  root.BoxGarageEntry={swatch:id=>Object.hasOwn(pigments,id)?'#'+pigments[id][1]:'',flowerDates,summerRaceLine,charmSrc,dressCar,init,openCars,close};
})(window);
