import {mountain as R,ledges} from './summit-motion.mjs?v=video-788';

const W=R.width,H=R.height,G=R.ground;
const skies=[['#4eabd4','#a7ebec','#fff3bd','#67aaa8','#286c6f','#286553'],
 ['#397bbb','#9acdf5','#fff4d4','#749bbd','#306385','#255273'],
 ['#374685','#ae99cc','#ffd396','#9c85ae','#544e89','#433d72']];
function circle(c,x,y,r,color,outline='',w=2){
 c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.fillStyle=color;c.fill();
 if(outline){c.lineWidth=w;c.strokeStyle=outline;c.stroke();}
}
function rect(c,x,y,w,h,r,color,outline='',edge=2){
 c.beginPath();c.roundRect(x,y,w,h,r);c.fillStyle=color;c.fill();
 if(outline){c.lineWidth=edge;c.strokeStyle=outline;c.stroke();}
}
function poly(c,list,color,stroke='',w=2){
 c.beginPath();c.moveTo(list[0],list[1]);
 for(let i=2;i<list.length;i+=2)c.lineTo(list[i],list[i+1]);
 c.closePath();c.fillStyle=color;c.fill();
 if(stroke){c.lineWidth=w;c.strokeStyle=stroke;c.stroke();}
}
function stroke(c,path,color,width=2){
 c.beginPath();c.moveTo(...path[0]);for(const p of path.slice(1))c.lineTo(...p);
 c.lineWidth=width;c.strokeStyle=color;c.stroke();
}
function cloud(c,x,y,s,alpha){
 c.save();c.translate(x,y);c.scale(s,s);c.globalAlpha=alpha;
 c.beginPath();c.moveTo(-76,0);c.bezierCurveTo(-66,-9,-48,-4,-40,-9);
 c.bezierCurveTo(-46,-38,-14,-40,-6,-24);c.bezierCurveTo(13,-67,52,-39,49,-20);
 c.bezierCurveTo(72,-24,78,-8,91,-6);c.lineTo(105,-2);
 c.bezierCurveTo(83,7,-51,4,-76,0);c.fillStyle='#fffdf0';c.fill();c.restore();
}
function tree(c,x,y,h,color,snow){
 c.save();c.translate(x,y);c.scale(h/80,h/80);c.fillStyle=color;c.fillRect(-2,-15,4,15);
 for(let i=0;i<3;i++){
  const edge=26-i*5,v=-10-16*i;
  poly(c,[-edge,v,0,v-42,edge,v,6,v-5,0,v,-8,v-5],color);
  if(snow)poly(c,[-edge+3,v-6,0,v-42,edge-3,v-6,5,v-17,0,v-13,-7,v-21],'#d1edf8');
 }
 c.restore();
}
function background(zone){
 const photo=document.createElement('canvas');photo.width=W;photo.height=H;
 const c=photo.getContext('2d'),[a,b,d,far,near,pine]=skies[zone],sky=c.createLinearGradient(0,0,0,H*.85);
 sky.addColorStop(0,a);sky.addColorStop(.48,b);sky.addColorStop(1,d);c.fillStyle=sky;c.fillRect(0,0,W,H);
 const sx=zone===1?120:454,sy=83+zone*14;
 const sun=c.createRadialGradient(sx,sy,23,sx,sy,100);
 sun.addColorStop(0,'#fff6bfbd');sun.addColorStop(1,'#ffea8e00');c.fillStyle=sun;c.fillRect(sx-100,sy-100,200,200);
 circle(c,sx,sy,29,'#fffad3');
 for(let i=0;i<5;i++)cloud(c,34+((i*197+zone*39)%W),75+i*42,.59+(i%3)*.22,.42);
 c.lineJoin='round';
 for(let n=0;n<2;n++){
  const color=n?near:far;
  c.globalAlpha=n?.62:.5;
  for(let i=0;i<5;i++){
   const x=i*186-105+n*73,y=130+n*119+((i*73+19*zone)%103);
   c.save();c.translate(x,y);
   poly(c,[-228,300,-135,162,-96,139,-58,72,-26,50,0,0,32,39,75,67,115,151,177,192,240,300,240,440,-228,440],color);
   poly(c,[0,0,32,39,75,67,115,151,177,192,240,300,240,440,20,440,58,312,15,224,32,141,2,68,12,44],'#39537873');
   poly(c,[-96,139,-58,72,-26,50,0,0,32,39,75,67,109,136,70,100,67,127,34,80,23,91,2,45,-21,91,-27,75,-58,112,-54,91],'#f5ffff');
   poly(c,[0,0,32,39,75,67,109,136,70,100,67,127,34,80,23,91,2,45,11,44],'#adc9e9');
   c.restore();
  }
 }
 c.globalAlpha=1;
 for(let i=0;i<4;i++)cloud(c,55+i*165,355+((i*43)%85),1.42,.65);
 if(zone<2){
  for(let i=-1;i<23;i++)tree(c,i*28,522,55+((15*i+17*zone)%63),near,false);
  for(let i=-2;i<14;i++)tree(c,i*51,551,76+((41*i+9*zone)%89),pine,zone===1);
  tree(c,8,525,224,pine,zone===1);tree(c,556,540,181,pine,zone===1);
 }else for(let i=0;i<4;i++)cloud(c,i*173,500,2.4,.9);
 return photo;
}
function bunny(c,t){
 const line='#7e461d',gold='#ffce45';
 c.save();c.translate(0,-12+Math.sin(t*.2)*2);c.rotate(Math.sin(t*.1)*.08);
 for(const side of [-1,1]){
  c.save();c.translate(side*6,-11);c.rotate(side*.28);
  rect(c,-4,-18,8,20,4,gold,line,2);rect(c,-1.8,-15,3.6,13,2,'#f68d57');c.restore();
  circle(c,side*7,8,4,gold,line,1.5);
 }
 rect(c,-14,-15,28,22,10,gold,line,2);rect(c,-8,-3,16,9,5,'#fff2bd');
 for(const side of [-1,1]){
  circle(c,side*5,-7,1.85,line);circle(c,side*9,-3,2.15,'#f37d49');
 }
 circle(c,0,-3,1.7,'#ae572d');c.restore();
}
function platform(c,p,zone,next,t){
 const w=p.width/2,ice=zone>0,line='#243e50',lip=p.rabbit?'#f3c84b':p.flag?'#ffad55':ice?'#f5fdff':'#bce970';
 c.save();c.translate(p.x,G-p.y);
 if(next){
  c.globalAlpha=.27+Math.cos(t*.12)*.1;
  rect(c,-w-7,-9,p.width+14,35,16,'#fff2a8');c.globalAlpha=1;
 }
 poly(c,[-w,2,w,2,w-5,14,w-23,20,5,19,-w+17,22,-w+5,13],ice?'#60859b':'#726755',line,2.5);
 poly(c,[-w+18,6,-w+14,14,-w+20,19,-w+39,17,-w+29,12,-w+36,6],ice?'#95bfd2':'#a49a72');
 poly(c,[w-14,8,w-23,18,w-38,17,w-32,10],ice?'#385f77':'#564f49');
 const trim=p.rabbit?'#bc6a20':p.flag?'#c85a2f':ice?'#81bfda':'#5ba658';
 rect(c,-w-1,-3,p.width+2,13,6,trim,line,2.2);
 rect(c,-w+1,-2,p.width-2,7,4,lip);
 stroke(c,[[-w+9,0],[-w+31,0]],'#ffffffce',2.5);
 if(ice&&!p.flag&&!p.rabbit)for(const x of [-w+25,-w+34,w-9])
  poly(c,[x-3,7,x+3,7,x,19],x===-w+34?'#c7edfd':'#98d6e9');
 if(p.rabbit)bunny(c,t);
 if(p.flag){
  const x=zone===1?-w+14:w-20;
  stroke(c,[[x,-4],[x,-52]],'#773332',4);circle(c,x,-53,4,'#ffda66','#893a30',1.5);
  poly(c,[x,-49,x+30,-45,x+21,-35,x+30,-27,x,-30],'#ef6449','#8a3d39',1.7);
  stroke(c,[[x+7,-40],[x+11,-36],[x+17,-43]],'#fff9c5',2.5);
 }
 if(next){
  const i=p.rabbit?-w+14:0,v=-12+Math.cos(t*.14)*2;
  poly(c,[i-9,v-11,i,v-6,i+9,v-11,i+9,v-4,i,v+2,i-9,v-4],'#ffec58','#a15210',2);
 }
 c.restore();
}
function climber(c,s,t){
 const dx=Math.sign(s.target-s.x),up=s.vy>0,air=s.tick>0&&!s.end;
 c.save();c.translate(s.x,G-s.y-3);c.rotate(dx*(up?.11:-.08));
 const line='#28344c',coat='#387bbb',gold='#ffad44';
 const tail=dx===1?-1:1;
 c.save();c.scale(tail,1);
 poly(c,[11,-19,24,-23+Math.sin(t*.2)*3,31,-18,27,-16,29,-12,15,-13],'#ee5841','#932f2e',1.8);c.restore();
 for(const d of [-1,1]){
  const y=air&&up?(d===1?-8:-4):-5;
  rect(c,d*7-5,y-3,11,8,4,'#413753',line,1.5);
  circle(c,d*13,air&&!up?-22:-12,5.1,gold,line);
 }
 rect(c,-11,-21,22,15,6,coat,line);
 rect(c,-13,-22,26,8,4,'#ff6749','#982f26',1.7);
 rect(c,-16,-41,32,23,9,coat,line,2.4);
 rect(c,-12,-36,24,15,6,'#fff6ca',line,1.6);
 for(const d of [-1,1]){
  circle(c,d*4.6+dx,-29,2,line);
  circle(c,d*8.3,-25.7,1.65,'#ef947e');
 }
 stroke(c,[[-1.5,-25],[0,-24],[1.5,-25]],line,1.2);
 rect(c,-15,-43,30,7,3,'#ffbf52',line,1.7);circle(c,0,-41,4.7,'#ffda5c',line,1.6);circle(c,-1,-42,2,'#fffeeb');
 c.restore();
}
export function makeView(canvas){
 const c=canvas.getContext('2d'),backdrops=new Map();
 c.lineJoin='round';c.lineCap='round';
 function paint(s,clock=s.tick+s.phase){
  const z=s.zone;
  if(!backdrops.has(z))backdrops.set(z,background(z));
  c.drawImage(backdrops.get(z),0,0);
  if(z>0){
   c.fillStyle='#ffffffbd';
   for(let i=0;i<36;i++){
    const x=(i*139+Math.sin(i+clock*.04)*8+14)%W,y=(i*83+clock*(i%4+2)*.31)%H;
    circle(c,x,y,1+i%2,'#ffffffcf');
   }
  }
  const stones=ledges(s.seed,z,clock);
  for(const p of stones)platform(c,p,z,p.i===s.from+1,clock);
  if(s.from===R.rabbit&&!s.end){
   for(let i=0;i<5;i++)circle(c,s.x+Math.cos(i*23+s.tick*.1)*(9+i*2),G-s.y+1+i*4,3-i*.36,'#ffeb7c');
  }
  if(s.end!=='fall')climber(c,s,clock);
  if(s.end==='top'){
   for(let i=0;i<28;i++){
    const x=(i*119+clock)%W,y=(i*53+clock*1.7)%H;
    c.fillStyle=['#f3684b','#fdea65','#59f0bd'][i%3];c.fillRect(x,y,5,8);
   }
  }
  return stones;
 }
 function slide(next){
  const prev=document.createElement('canvas');prev.width=W;prev.height=H;
  prev.getContext('2d').drawImage(canvas,0,0);
  const scene=document.createElement('canvas');scene.width=W;scene.height=H;
  paint(next);scene.getContext('2d').drawImage(canvas,0,0);
  return t=>{
   const down=Math.round(H*(1-(1-t)**3));
   c.drawImage(prev,0,down);c.drawImage(scene,0,down-H);
  };
 }
 return {paint,slide};
}
