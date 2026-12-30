import {runners,start,finish,laneY,stride} from './stride.mjs?v=video-786';

function brush(c){
  function finish(fill,stroke,w=1.5){
    if(fill){c.fillStyle=fill;c.fill();}
    if(stroke){c.strokeStyle=stroke;c.lineWidth=w;c.stroke();}
  }
  function line(points,fill,stroke,width){
    c.beginPath();
    for(let i=0;i<points.length;i+=2)c.lineTo(points[i],points[i+1]);
    if(fill)c.closePath();
    finish(fill,stroke,width);
  }
  function oval(x,y,rx,ry,fill,stroke,w,angle=0){
    c.beginPath();c.ellipse(x,y,rx,ry,angle,0,2*Math.PI);finish(fill,stroke,w);
  }
  function box(x,y,w,h,fill){
    c.fillStyle=fill;c.fillRect(x,y,w,h);
  }
  function gradient(y,height,...colors){
    const g=c.createLinearGradient(0,y,0,y+height);
    colors.forEach((f,i)=>g.addColorStop(i/(colors.length-1),f));
    return g;
  }
  function around(x,y,r,draw){
    c.save();c.translate(x,y);c.rotate(r);draw();c.restore();
  }
  return {line,oval,box,gradient,around};
}

function context(canvas){
  const c=canvas.getContext('2d');
  c.setTransform(canvas.width/1024,0,0,canvas.height/630,0,0);
  c.lineJoin=c.lineCap='round';
  return c;
}

export function landscape(canvas){
  const c=context(canvas);
  const {line,oval,box,gradient,around}=brush(c);
  let seed=927;
  const rand=()=>((seed=seed*16807%2147483647)/2147483647);
  box(0,0,1024,187,gradient(0,167,'#192d51','#50447b','#bd6785','#ffb572'));
  const halo=c.createRadialGradient(682,77,32,682,77,163);
  halo.addColorStop(0,'#ffd880aa');halo.addColorStop(1,'#fca57300');
  box(508,0,350,176,halo);
  for(let i=0;i<139;i++){
    const x=rand()*1024,y=rand()*143,r=rand()*1.6+.3;
    oval(x,y,r,r,'#fffdd1ac');
    if(i%11===0)line([x-4,y,x+4,y,x,y,x,y-5,x,y+5],null,'#ffffdeaa',1.3);
  }
  oval(682,79,57,57,gradient(23,106,'#fffec6','#ffdfa1'), '#fff2a1',3);
  for(const [x,y,r] of [[662,65,14],[647,82,7],[667,92,6],[715,51,5],[709,110,10]]){
    oval(x,y,r,r,'#e6a65225');
  }
  function cloud(x,y,size){
    c.save();c.translate(x,y);c.scale(size,size);
    for(const [u,v,a,b] of [[0,0,58,3],[9,-6,33,5],[-4,-9,16,8],[16,-11,10,11],[-27,9,26,2],[46,6,40,2]]){
      oval(u,v,a,b,'#f5bca3ac');
    }
    c.restore();
  }
  cloud(322,93,.7);cloud(622,105,1.4);cloud(756,76,.58);cloud(86,72,.65);
  for(let row=0;row<3;row++){
    const y=137+row*12;
    for(let k=-80;k<1180;k+=96){
      oval(k,y+18,112,18+rand()*35,['#784d75','#394f71','#295e61'][row]);
    }
  }
  function cottage(x,y,s){
    c.save();c.translate(x,y);c.scale(s,s);
    box(-23,-38,46,38,'#a15f54');box(-19,-34,38,34,'#e8b677');
    box(13,-54,7,23,'#60375b');box(11,-56,11,4,'#faac62');
    line([-34,-33,0,-64,33,-33,28,-29,-29,-29],'#c7503e','#683651',3);
    line([-31,-33,0,-57,30,-33],null,'#f7904a',4);
    oval(0,-41,6,6,'#ffda6c','#8d533d',3);
    for(const a of [-17,8]){
      box(a,-24,11,15,'#85423d');box(a+2,-22,7,11,'#ffe46e');
      box(a,-17,10,2,'#a7593c');
    }
    box(-4,-14,9,14,'#7b4544');
    c.restore();
  }
  for(const [x,y,s] of [[291,170,.78],[322,170,.55],[874,166,.63],[913,177,.82]])cottage(x,y,s);
  for(let x=0;x<1050;x+=16){
    const h=rand()*20;
    oval(x,162-h/3,14+h,9+h,'#24525a');oval(x-4,158-h/3,11+h*.66,7+h*.93,'#39735f');
  }
  line([0,145,50,150,159,146,253,156,445,154,570,159,707,144,840,155,1024,142,1024,182,0,182],'#5b975a');
  line([0,160,1024,160],null,'#623e45',7);
  line([0,158,1024,158],null,'#efaa5b',3);
  for(let i=4;i<=1024;i+=48){
    line([i,171,i,151],null,'#723e39',9);line([i,170,i,151],null,'#e39b5c',5);
    oval(i,150,5,4,'#ffd887');
  }
  function lantern(x,y,scale){
    c.save();c.translate(x,y);c.scale(scale,scale);
    line([0,-90,0,50],null,'#f5a642',2);
    line([-4,27,-4,52,1,31,4,53,4,27],'#f68d29','#e94e2e',2);
    oval(0,0,24,27,gradient(-27,54,'#aa233f','#ff8442','#ba2636'),'#872d3d',2);
    for(const a of [17,8])oval(0,0,a,26,null,'#ffb354ac',2);
    for(const a of [-29,23])box(-13,a,26,6,'#ffcf52');
    oval(0,0,7,7,'#ffe39b');
    c.restore();
  }
  lantern(43,50,.92);lantern(17,91,.54);lantern(981,98,.71);
  for(let i=0;i<32;i++){
    const x=rand()*1008,y=134+rand()*25;
    oval(x,y,rand()*2+1,1.6,'#ffdd83');
  }
  box(0,168,1024,362,'#386957');
  for(let k=0;k<3;k++){
    const base=laneY(k);
    const y=base-73;
    box(0,y,1024,93,gradient(y,94,'#9e603d','#e09953','#f6bd6d','#eaa457','#c98048'));
    box(0,y-2,1024,3,'#845739');
    box(0,y+3,1024,3,'#fed07a');
    box(0,y+90,1024,3,'#975431');
    for(let j=0;j<102;j++){
      const x=rand()*1024,z=y+9+rand()*76;
      oval(x,z,1+rand()*6,rand()*1+.75,j%2?'#82473129':'#ffdd8a66');
    }
    for(let x=162;x<finish-21;x+=38)box(x,y+79,22,3,'#ffdf9b9c');
    for(let x=292;x<finish-4;x+=75){
      line([x,base-8,x+8,base-4,x,base],null,'#fff0ad9c',2.8);
    }
    box(start-1,y+5,4,84,'#fff0b7a8');
    for(let j=0;j<3;j++)for(let z=0;z<10;z++){
      box(finish+j*9,y+z*9,9.1,9.1,(z+j)%2?'#744358':'#fff5ce');
    }
    box(finish+27,y,5,90,'#994843');
    box(finish+32,y,2,90,'#ffe992');
    box(0,y-12,1024,9,gradient(y-12,9,'#8ebb50','#57834d'));
    for(let j=0;j<133;j++){
      const x=rand()*1024;
      line([x-5,y-6,x-8,y-12,x-1,y-8,x,y-15,x+2,y-9,x+9,y-13,x+5,y-6],
        ['#9ecb5b','#618f48','#bed858'][j%3]);
      if(j%7===0)oval(x,y-9,2.5,2.5,j%2?'#ffefbf':'#ffb351');
    }
  }
  for(const [x,tint] of [[start,'#38977c'],[finish,'#d83e44']]){
    line([x,179,x,120],null,'#7a4837',6);line([x-1,179,x-1,120],null,'#ffe47f',3);
    oval(x,118,6,6,'#ffdb68','#793a2e',2);
    for(let j=0;j<2;j++)around(x,124+j*15,0,()=>{
      line([0,0,44,1,31,7,44,14,0,14],tint,'#ffe4a1',1.5);
    });
  }
}

function rabbit(pen,c,runner,frame,y,chosen,victory,beat){
  const {line,oval,around}=pen;
  const {fur,mark,line:edge,shade,scarf}=runner;
  const {x,lift,reach,crouch,phase,dust}=frame;
  const jump=victory?Math.max(0,Math.sin(beat*2.2))*8:0;
  const bob=Math.sin(beat)*1.1;
  oval(x-3,y+1,34-lift*.32,6-lift*.035,'#73343455');
  if(dust>0)for(let i=0;i<3;i++){
    oval(x-28-i*8,y-12+i*6,6*dust,4*dust,'#ffedb1aa');
  }
  if(chosen){
    oval(x,y+3,46,8,null,'#fff59a',3);
    oval(x,y+3,43,6,null,'#e37328',1.5);
  }
  c.save();
  c.translate(x,y-lift-jump);c.scale(1+crouch*.12,1-crouch*.2);
  const lean=reach*(phase-.5)*.35;
  around(-4,-17,lean,()=>{
    // Hind paws push off, then tuck forward as the forepaws reach out.
    const fore=reach*(8+10*phase),hind=reach*(22-17*phase);
    oval(14+fore,11-9*reach,10,5,shade,edge,2,.08+reach*.37);
    oval(-17-hind,11-8*reach,12,5,shade,edge,2,.03+reach*.32);
    oval(-28-reach*5,-9+bob,9,9,'#fff7e7',edge,2.5);
    oval(0,-4,27+4*reach,18+bob*.6,shade,edge,2.6);
    oval(4,-7,22,15,fur);
    oval(-11,-1,15,14,fur,edge,2.3,-.36);
    oval(-9-hind,12-2*reach,13,5,fur,edge,2.2,.04+reach*.28);
    oval(16+fore,11-5*reach,12,6,fur,edge,2.3,-.15+reach*.5);
    line([9,-19,-22,-13,-38-6*reach,-18+bob,-30,-10,-40,-6,-22,-3,7,-11],
      scarf,edge,2);
    oval(10,-14,18,6,scarf,edge,2.1,.05);
    oval(23,-11,4,4,'#ffe973',edge,1.6);
    around(13,-30+bob,lean*.5,()=>{
      for(const direction of [-1,1]){
        const tilt=-.26+direction*.31-.94*reach+Math.sin(beat*1.4)*.057;
        around(direction*8,-12,tilt,()=>{
          oval(0,-13,7.7,20,mark,edge,2.5);
          oval(0,-13,3.55,14,runner.id==='ink'?'#bc879f':'#f78c85');
        });
      }
      oval(0,0,23,19,fur,edge,2.6);
      oval(1,5,22,14,fur);
      if(runner.id!=='snow'){
        oval(-8,-12,7,6,mark,null,0,.4);
        if(runner.id==='apricot')oval(0,-16,4,3,mark);
        else oval(-16,-1,5,7,mark);
      }
      for(const ex of [-3,15]){
        if(victory||Math.sin(beat*.9)>.993)line([ex-3,1,ex,-2,ex+3,1],null,edge,2.4);
        else {
          oval(ex,-.5,3,4.7,'#341e37');
          oval(ex+.9,-2,1.1,1.4,'white');
        }
        oval(ex-2,7,4.8,2.4,'#ef7e74b5');
      }
      line([4,3,7,5,10,3],'#ef7669',edge,1.4);
      line([3,7,5,8,7,6,9,8,12,7],null,edge,1.5);
    });
  });
  if(victory){
    for(let i=0;i<5;i++){
      const a=beat*.6+i*2*Math.PI/5;
      around(Math.cos(a)*53,-37+Math.sin(a)*37,a*2,()=>{
        line([0,-8,2,-2,7,0,2,2,0,8,-2,2,-7,0,-2,-2],'#fff8bd','#f39323',1.2);
      });
    }
  }
  c.restore();
}

export function painter(canvas){
  const c=context(canvas),pen=brush(c);
  return (active,choice,now,reduced=false)=>{
    c.clearRect(0,0,1024,630);
    const beat=reduced?1.4:now/420;
    runners.forEach((r,i)=>{
      const pose=stride(active?.legs[i],active?now-active.starts:-1,reduced);
      rabbit(pen,c,r,pose,laneY(i),choice===r.id,active?.first===r.id,reduced?0:beat+i*2);
    });
  };
}
