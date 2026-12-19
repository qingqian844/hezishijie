// A self-contained souvenir. Paint only game stock artwork and the owner's
// registered outfit. No screenshots, player names, uploaded URLs or chat.
const parentGame=window.parent;
const clamp=(v,min,max)=>Math.max(min,Math.min(max,v));
const tones={honey:['#fff2cd','#a34720','#ffc457'],sea:['#e3f6ff','#15548a','#74c9ee'],mint:['#ebffd8','#29613c','#a5d66a']};
const empty=()=>{throw Error('布景或装扮暂时不可用，请重新取景。');};
function local(src){
  if(!src||typeof src!=='string')empty();
  const url=new URL(src,location.origin+'/legacy/');
  if(url.origin!==location.origin||!/^\/(legacy|map)\//.test(url.pathname)||url.search||url.hash||!/\.(?:png|jpg|jpeg|webp|svg|gif)$/i.test(url.pathname))empty();
  return url.href;
}
function cache(limit,load){
  const entries=new Map();
  return key=>{
    let task=entries.get(key);
    if(!task){
      if(entries.size>=limit)entries.delete(entries.keys().next().value);
      task=load(key).catch(e=>{if(entries.get(key)===task)entries.delete(key);throw e;});
      entries.set(key,task);
    }
    return task;
  };
}
function image(url){
  return new Promise((resolve,reject)=>{
    const img=new Image();
    img.onload=()=>resolve(img);
    img.onerror=()=>reject(Error('有一张图片没有加载好，请重试。'));
    img.src=url;
  });
}
const backdrop=cache(3,image);
const banks=cache(2,async url=>{
  const response=await fetch(url,{credentials:'same-origin'});
  if(!response.ok)empty();
  return response.json();
});
function board(w,h){
  const c=document.createElement('canvas');
  c.width=w;c.height=h;return c;
}
function shape(color){
  if(/^(?:lightblue|pink|yellow|lightgreen|orange|violet|#[a-f\d]{3}(?:[a-f\d]{3})?|rgba?\([\d.,\s]{5,36}\))$/i.test(color))return color;
  return 'lightblue';
}
async function wardrobe(hat,wear,paint){
  if(hat==='default')return null;
  if(!/^[a-zA-Z0-9_-]+$/.test(hat)||Object.hasOwn(Object.prototype,hat))empty();
  await parentGame.BoxInventory.ready;
  await parentGame.BoxHatDirections?.preparePhoto?.(hat,wear);
  const art=parentGame.BoxInventory.describeHat(hat,wear);
  if(!art)empty();
  const img=await image(local(art.src)),f=art.frame;
  const w=f?.width||img.naturalWidth,h=f?.height||img.naturalHeight;
  const height=art.height||art.width*h/w;
  if(![art.top,art.left,art.width,height,w,h].every(Number.isFinite)||!w||!h)empty();
  // Embed only the selected cell, not a multi-direction atlas. Also freeze
  // animated GIFs at frame zero so that a saved image cannot keep animating.
  const piece=board(Math.min(1024,Math.max(1,w)),Math.min(1024,Math.max(1,h)));
  const ctx=piece.getContext('2d');
  const finish=art.attachmentRole==='vehicle'&&parentGame.BoxInventory.paintFilter?.(paint);
  if(finish&&'filter' in ctx)ctx.filter=finish;
  ctx.drawImage(img,f?.x||0,f?.y||0,w,h,0,0,piece.width,piece.height);
  return {...art,height,pixels:piece.toDataURL(),tint:finish&&!('filter' in ctx)?finish:''};
}
const figure=cache(8,async key=>{
  const [hat,skin,direction,paint]=JSON.parse(key),wear=(3-direction+8)%8;
  const [bank,surface,art]=await Promise.all([
    banks('/legacy/avatar-directions.json'),banks('/legacy/UI/avatar/native/body-surfaces.json'),wardrobe(hat,wear,paint)
  ]);
  const footX=26.5,footY=65;
  const left=Math.floor(Math.min(-3,art?.left??0)-1),top=Math.floor(Math.min(-3,art?.top??0)-1);
  const w=Math.ceil(Math.max(56,art?art.left+art.width:0)-left+1),h=Math.ceil(Math.max(68,art?art.top+art.height:0)-top+1);
  const xml=new DOMParser().parseFromString('<svg xmlns="http://www.w3.org/2000/svg" viewBox="'+[left,top,w,h].join(' ')+'" width="'+w*4+'" height="'+h*4+'">'+bank[direction]+'</svg>','image/svg+xml');
  const svg=xml.documentElement,body=svg.querySelector('.native-avatar'),foot=svg.querySelector('.native-avatar-foot-bank');
  if(!body||!foot||!surface.directions?.[direction]?.[0])empty();
  svg.querySelectorAll('.native-avatar-walk-frame').forEach(n=>n.remove());
  foot.setAttribute('transform','translate(26.5 56)');
  svg.insertBefore(foot,body);
  svg.querySelectorAll('.native-avatar-skin').forEach(n=>{n.setAttribute('fill',shape(skin));n.setAttribute('stroke','none');});
  if(art){
    if(!parentGame.BoxAvatarGeometry?.dressStill)empty();
    parentGame.BoxAvatarGeometry.dressStill(svg,art,direction,surface.directions[direction][0],art.pixels);
    if(art.tint)svg.querySelector('.native-avatar-wear-layer')?.setAttribute('filter',art.tint);
    if(art.showBody===false||art.hideRider)body.remove();
    if(art.showFoot===false||art.hideRider)foot.remove();
  }
  const img=await image('data:image/svg+xml;charset=utf-8,'+encodeURIComponent(new XMLSerializer().serializeToString(svg)));
  return {img,w,h,dx:footX-left,dy:footY-top};
});
export function title(scene){
  const data=parentGame.BoxScenes?.scenes;
  if(!data||!Object.hasOwn(data,scene))empty();
  return String(data[scene].name||scene);
}
export const day=ms=>new Date(ms+28800000).toISOString().slice(0,10);
export function position(canvas,x,y){
  const r=canvas.getBoundingClientRect();
  return {x:clamp(Math.round((x-r.left)*1072/r.width-24),36,988),y:clamp(Math.round((y-r.top)*744/r.height-24),110,604)};
}
export async function printPhoto(p){
  const scenes=parentGame.BoxScenes,name=title(p.scene);
  const [bg,avatar]=await Promise.all([backdrop(local(scenes.assetFor(p.scene))),figure(JSON.stringify([p.hat,p.skin,p.direction,p.paint]))]);
  const paper=board(1072,744),ctx=paper.getContext('2d'),[cream,ink,accent]=tones[p.frame];
  ctx.fillStyle=cream;ctx.fillRect(0,0,paper.width,paper.height);
  ctx.save();ctx.translate(24,24);
  ctx.beginPath();ctx.rect(0,0,1024,630);ctx.clip();
  ctx.save();
  if(scenes.scenes[p.scene].background?.reflected){
    ctx.translate(1024,0);ctx.scale(-1,1);
    ctx.filter='hue-rotate(33deg) saturate(.78)';
  }
  // The original tree house is the bottom of a three-scene strip.
  const crop=p.scene==='homeEarly'?1260:0;
  ctx.drawImage(bg,0,crop,bg.naturalWidth,bg.naturalHeight-crop,0,0,1024,630);
  ctx.restore();
  const {img,w,h,dx,dy}=avatar;
  const scale=Math.min([0,1,1.7,2.5][p.zoom],590/w,440/h);
  const x=clamp(p.x-dx*scale,5,1019-w*scale),y=clamp(p.y-dy*scale,5,625-h*scale);
  ctx.fillStyle='rgba(36,23,20,.23)';ctx.beginPath();
  ctx.ellipse(x+dx*scale,y+dy*scale,Math.min(50,w*.41)*scale,6*scale,0,0,Math.PI*2);
  ctx.fill();ctx.drawImage(img,x,y,w*scale,h*scale);
  ctx.restore();
  ctx.lineWidth=2;ctx.strokeStyle='#67340b38';ctx.strokeRect(23,23,1026,632);
  ctx.fillStyle=accent;ctx.fillRect(29,683,11,34);
  ctx.fillStyle=ink;ctx.font='bold 34px "Microsoft YaHei",sans-serif';ctx.fillText(name,55,711,490);
  ctx.textAlign='right';ctx.font='bold 22px "Microsoft YaHei",sans-serif';ctx.fillText('盒子世界   /   旅行纪念',803,708);
  ctx.save();ctx.translate(934,699);ctx.rotate(-.048);
  ctx.lineWidth=2;ctx.strokeStyle=ink;ctx.setLineDash([5,4]);ctx.strokeRect(-102,-23,204,46);
  ctx.fillStyle=ink;ctx.textAlign='center';ctx.font='bold 25px monospace';
  ctx.fillText(day(p.takenAt).replaceAll('-','.'),0,9);ctx.restore();
  return paper;
}

// A transparent square for the painting room. Uses the very same fit and
// vehicle layers as a camera print, without opening or consuming an album.
export async function printPortrait({hat,skin,direction,paint}){
  const {img,w,h}=await figure(JSON.stringify([hat,skin,direction,paint]));
  const c=board(384,384),k=360/Math.max(w,h);
  c.getContext('2d').drawImage(img,(384-w*k)/2,(384-h*k)/2,w*k,h*k);
  return c;
}
