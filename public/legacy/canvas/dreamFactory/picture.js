import {places,cast,pose,size} from './story.js?v=1';

function image(url){
  return new Promise((resolve,reject)=>{
    const img=new Image();
    img.onload=()=>resolve(img);
    img.onerror=()=>reject(new Error('布景没准备好'));
    img.src=url;
  });
}

// Keep only the body's and spring's idle layers, not a snapshot of the world.
// No account number, nickname, worn goods, messages or online players are used.
async function avatar(){
  const skin=parent.BoxAPI?.getProfile()?.skin;
  const color=/^(?:#[a-f0-9]{6}|lightblue|pink|yellow|lightgreen|orange|violet)$/i.test(skin)?skin:'lightblue';
  const response=await fetch('/legacy/avatar-directions.json');
  if(!response.ok)throw new Error('加载盒子失败');
  const raw=(await response.json())[3];
  const xml=new DOMParser().parseFromString('<svg xmlns="http://www.w3.org/2000/svg" viewBox="-4 -3 61 70" width="183" height="210">'+raw+'</svg>','image/svg+xml');
  const svg=xml.documentElement;
  if(svg.localName!=='svg'||!svg.querySelector('.native-avatar-foot-bank'))throw new Error('盒子图像缺失');
  svg.querySelectorAll('.native-avatar-walk-frame').forEach(n=>n.remove());
  // The foot bank is a sibling in the original file. Match the transform
  // from local-avatar-geometry instead of drawing the spring at (0, 0).
  svg.querySelector('.native-avatar-foot-bank').setAttribute('transform','translate(26.5 56)');
  svg.querySelectorAll('.native-avatar-skin').forEach(n=>n.setAttribute('fill',color));
  return await image('data:image/svg+xml;charset=utf-8,'+encodeURIComponent(new XMLSerializer().serializeToString(svg)));
}
export async function artwork(){
  const [back,actors,sea]=await Promise.all([
    Promise.all(places.map(([,src])=>image(src))),
    Promise.all(cast.map(([,src],i)=>i?image(src):avatar().catch(()=>image(src)))),
    image('/legacy/map/sea.webp')
  ]);
  return {back,actors,sea};
}
function pill(ctx,x,y,w,h,r){
  ctx.beginPath();ctx.moveTo(x+r,y);
  ctx.arcTo(x+w,y,x+w,y+h,r);ctx.arcTo(x+w,y+h,x,y+h,r);
  ctx.arcTo(x,y+h,x,y,r);ctx.arcTo(x,y,x+w,y,r);ctx.closePath();
}
function balloon(ctx,text,pose){
  ctx.font='700 29px "Microsoft YaHei","PingFang SC",sans-serif';
  ctx.textAlign='center';ctx.textBaseline='middle';
  const w=Math.min(904,Math.ceil(ctx.measureText(text).width)+44),h=60;
  const x=Math.round(Math.max(w/2+12,Math.min(pose.x,size[0]-w/2-12)));
  const y=Math.max(10,Math.round(pose.y)-220);
  ctx.lineJoin='round';ctx.lineWidth=4;ctx.fillStyle='#fffbea';ctx.strokeStyle='#5e351a';
  pill(ctx,x-w/2,y,w,h,23);ctx.stroke();ctx.fill();
  ctx.beginPath();ctx.moveTo(pose.x-12,y+h-2);ctx.lineTo(pose.x+3,y+h+13);
  ctx.lineTo(pose.x+12,y+h-2);ctx.stroke();ctx.fill();
  ctx.fillStyle='#39211c';ctx.fillText(text,x,y+h/2+1,w-36);
}
export function paint(canvas,art,shot,p){
  const ctx=canvas.getContext('2d'),[w,h]=size;
  ctx.save();ctx.scale(canvas.width/w,canvas.height/h);
  ctx.fillStyle='#a5e4fa';ctx.fillRect(0,0,w,h);
  if(shot.place===5)ctx.drawImage(art.sea,0,-6+5*Math.cos(Math.PI*2*p),w,h+12);
  const back=art.back[shot.place];
  const height=Math.round(back.naturalHeight*w/back.naturalWidth);
  ctx.drawImage(back,0,Math.min(0,Math.round((h-height)/2)),w,Math.max(h,height));
  const img=art.actors[shot.actor],spot=pose(shot,p);
  const width=Math.min(136,136*img.naturalWidth/img.naturalHeight);
  const heightActor=Math.min(136,136*img.naturalHeight/img.naturalWidth);
  ctx.beginPath();ctx.ellipse(spot.x,shot.y,width*(.45-spot.lift/300),11,0,0,Math.PI*2);
  ctx.fillStyle='#30151a60';ctx.fill();
  ctx.save();ctx.translate(spot.x,spot.y);ctx.scale(spot.scaleX,spot.scaleY);ctx.rotate(spot.angle);
  ctx.drawImage(img,-width/2,-heightActor+4,width,heightActor);ctx.restore();
  const words=shot.words.trim();
  if(words)balloon(ctx,words,spot);
  ctx.restore();
}
