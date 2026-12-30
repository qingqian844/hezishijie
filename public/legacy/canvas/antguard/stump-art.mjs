import {FLOORS,HZ,STEP_LIFE,buildZone} from './stump-engine.mjs?v=video-790';

function pen(canvas){
  const c=canvas.getContext('2d');
  c.setTransform(canvas.width/1024,0,0,canvas.height/630,0,0);
  c.lineCap=c.lineJoin='round';
  const finish=(fill,line,w)=>{
    if(fill){c.fillStyle=fill;c.fill();}
    if(line){c.strokeStyle=line;c.lineWidth=w;c.stroke();}
  };
  function oval(x,y,rx,ry,fill,line,w=2,turn=0){
    c.beginPath();c.ellipse(x,y,rx,ry,turn,0,2*Math.PI);finish(fill,line,w);
  }
  function box(x,y,b,h,r,fill,line,w=2){
    c.beginPath();c.roundRect(x,y,b,h,r);finish(fill,line,w);
  }
  function shape(coords,fill,line,w=2){
    c.beginPath();
    for(let i=0;i<coords.length;i+=2)c.lineTo(coords[i],coords[i+1]);
    if(fill)c.closePath();
    finish(fill,line,w);
  }
  const path=(d,fill,line,w=2)=>{
    const form=new Path2D(d);
    if(fill){c.fillStyle=fill;c.fill(form);}
    if(line){c.strokeStyle=line;c.lineWidth=w;c.stroke(form);}
  };
  function placed(x,y,angle,fn){
    c.save();c.translate(x,y);c.rotate(angle);fn();c.restore();
  }
  function shade(y,h,...colors){
    const g=c.createLinearGradient(0,y,0,y+h);
    colors.forEach((v,i)=>g.addColorStop(i/(colors.length-1),v));return g;
  }
  function glow(x,y,r,color){
    const g=c.createRadialGradient(x,y,1,x,y,r);
    g.addColorStop(0,color);g.addColorStop(1,color.slice(0,7)+'00');
    oval(x,y,r,r,g);
  }
  return {c,oval,box,shape,path,placed,shade,glow};
}
export function woods(canvas,state){
  const {c,oval,box,shape,path,placed,shade,glow}=pen(canvas);
  let seed=(1+state.index)*63;
  const random=()=>((seed=seed*16807%2147483647)/2147483647);
  const earth=['#34685f','#635178','#9d4641'][state.index];
  box(0,0,1024,630,0,shade(85,455,'#172033',earth,'#462635'));
  // Sapwood and tree rings far behind the three decks.
  for(let i=0;i<15;i++){
    const r=16+i*29;
    oval(540,322,r*1.26,r*.89,null,i%2?'#37233438':'#fdd0930e',4+i%5,-.18);
  }
  glow(526,254,329,'#bbffba29');
  for(let i=0;i<22;i++){
    const x=34+random()*964;
    shape([x,82,x+35,82,x-124,530,x-216,530],'#fffbc007');
  }
  for(const mirror of [0,1]){
    c.save();
    if(mirror){c.translate(1024,0);c.scale(-1,1);}
    path('M-5 63 H437 Q330 93 254 144 Q182 197 129 196 Q72 258 93 351 Q111 437 248 535 H0Z',
      shade(84,323,'#4e2a30','#794032','#422632'),'#352234',6);
    path('M300 80 C162 165 47 82 44 310 Q28 449 187 522',null,'#ad5d3748',11);
    path('M374 74 Q246 151 190 159 Q126 166 88 226 M54 154 Q12 224 23 345 M27 409 Q59 469 132 509',
      null,'#271b3455',9);
    path('M5 248 Q75 193 79 112 M61 332 Q61 401 106 433',null,'#fbac5440',6);
    for(let j=0;j<10;j++){
      const x=99+random()*331,y=88+random()*30;
      path('M'+x+' 93 q-16 40 14 74 t-3 62',null,'#1535364d',5);
      oval(x,y,random()*30+21,random()*16+8,j%2?'#205343':'#336341','#244739',2,-.39);
      oval(x-10,y+6,14,3,'#99ba554a',null,1,-.35);
    }
    for(let k=0;k<3;k++){
      const x=56+random()*100,y=120+k*107+random()*36;
      shape([x-10,72,x+7,y-58,x,y],null,'#4f322c',4);
      glow(x,y,51,'#ffbd4b91');
      oval(x,y,9,14,'#ffdf68','#7a4029',3);
      oval(x-2,y-4,4,7,'#fffac0');box(x-9,y-17,18,7,3,'#ae7139','#532d29');
    }
    c.restore();
  }
  for(let i=0;i<102;i++){
    const x=random()*1024,y=88+random()*438,r=.5+2*random();
    oval(x,y,r,r,i%3?'#fce78c66':'#faffbfac');
  }
  function mushroom(x,y,s){
    placed(x,y,0,()=>{
      c.scale(s,s);
      box(-4,-16,9,17,4,'#ecc48a','#653934',1.6);
      path('M-17 -13 C-14 -42 11 -37 17 -15 Q5 -11 -17 -13Z','#da5941','#582e35',2);
      oval(4,-26,4,3,'#ffe292');
      oval(-7,-21,3,4,'#ffc56c');
    });
  }
  state.decks.forEach(([left,right],i)=>{
    const y=FLOORS[i],thick=25;
    for(const x of [left+43,right-46]){
      shape([x-25,y+21,x,y+48,x+29,y+21],'#824337','#482533',4);
      oval(x,y+30,5,5,'#eb9a53','#674032');
    }
    for(let x=left+3;x<right-15;x+=19){
      const v=18+random()*26;
      oval(x+8,y+13,13,v*.61,'#4c2b38');
    }
    box(left-5,y,right-left+10,thick,9,shade(y,thick,'#f4ad51','#ba6840','#804133'),'#442431',4);
    box(left-4,y-3,right-left+8,12,5,'#d68f49','#743629',2.5);
    box(left-3,y-3,right-left+6,6,3,'#ffcb77');
    for(let x=left+14;x<=right-8;x+=88){
      shape([x,y+1,x+3,y+10,x+8,y+15,x+7,y+24],null,'#753825',2);
      oval(x-4,y+5,2,2,'#853e30');
      if(x+75<right){
        shape([x+15,y+13,x+42,y+15,x+72,y+13],null,'#76403280',2.2);
        oval(x+27,y+19,9,2.5,'#844535','#dd9350',1.5);
      }
    }
    for(const x of [left+13,right-17])mushroom(x,y-3,.7);
    for(let k=0;k<7;k++){
      const x=(k>3?right-6:left+5)+random()*29-15;
      oval(x,y+1,4+random()*3,11+random()*6,k%2?'#7b9f47':'#527a43','#2d563d',1.5,random()*2-1);
    }
    if(i<2){
      const [a,b]=buildZone({...state,hero:{floor:i}});
      box(a,y+4,b-a,5,2,'#fff075');
      for(let x=a;x<=b;x+=19)box(x,y+4,3,8,1,'#ffd664');
      for(const x of [a,b])shape([x-7,y+5,x,y-3,x+7,y+5,x,y+13],'#fff9aa','#b46727',2);
    }
  });
}

function bar(p,x,y,value,total,hero){
  const {box}=p,w=hero?86:66;
  const left=Math.max(3,Math.min(1021-w,x-w/2));
  box(left-2,y-7,w+4,14,7,'#211722','#ffcb82',1.6);
  const width=(w-3)*value/total;
  if(width>0){
    box(left+1,y-4,width,8,4,hero?'#f5484c':'#7ce54e');
    box(left+2,y-3,Math.max(1,width-2),3,1,hero?'#ff9b8a':'#d0ff76');
  }
}
function ant(p,a,frame){
  const {c,oval,shape,path,box,shade,placed,glow}=p;
  const ink='#472736';
  const y=a.y,red=a.wind||a.bite;
  oval(a.x,y,31,6,'#3b1b2c66');
  if(red)glow(a.x+a.face*17,y-29,42,'#ff5521d2');
  placed(a.x,y,0,()=>{
    c.scale(a.face,1);
    const w=a.walk;
    if(a.stun)c.rotate(-.13);
    for(const side of [-1,1]){
      for(let i=-1;i<2;i++){
        const k=i*13,v=Math.cos(w+i*2)*side;
        const x=k+7*v;
        shape([k,-19,k-8,-13,x,-3+Math.min(0,5*v),x+4,-3+Math.min(0,5*v)],null,
          side<0?'#63304a':'#361d2d',4);
      }
      if(side===1)continue;
      const shell=a.stun?'#ffca75':'#f3cf92';
      for(let i=-2;i<=0;i++){
        const x=i*9-1,b=-21+Math.sin(w+i)*1.9;
        oval(x,b,12,11,shell,ink,2.3,.27);
        oval(x-3,b-6,6,3,'#fff6c2');
      }
    }
    const head=a.wind?-5:a.bite?8:0;
    placed(head,-Math.sin(frame*.08+a.id)*1.25,0,()=>{
      path('M14 -38 Q-4 -60 -12 -47 M19 -36 Q21 -53 30 -53',null,ink,3.3);
      oval(-12,-47,4,4,'#f79252',ink,2);oval(30,-53,4,4,'#f79252',ink,2);
      oval(13,-29,21,20,shade(-52,45,'#fff9ce',a.stun?'#ffbe74':'#ffc572'),ink,3.2);
      oval(19,-32,11,12,'#fffce4',ink,2);
      oval(23,-31,6,8,'#472336');
      oval(25,-34,2.6,3.1,'white');
      shape([7,-42,28,-37],null,red?'#aa211a':ink,3.6);
      oval(8,-20,5,3,'#ef8559');
      const opening=(a.wind?9:a.bite?4:0);
      placed(27,-17,-opening*.064,()=>{
        path('M-5 -5 Q8 -1 17 -8 Q11 7 -3 5Z','#ee6944',ink,2.7);
      });
      placed(24,-12,opening*.06,()=>{
        path('M-4 -5 Q10 1 15 -4 Q6 10 -3 4Z','#c34538',ink,2.5);
      });
      if(red){
        box(41,-58,9,20,4,'#ffdc55',ink,2);
        oval(45,-30,5,5,'#ffe787',ink,2);
      }
    });
  });
}

function guardian(p,g,frame){
  const {c,box,oval,shape,shade,placed,path}=p;
  const edge='#412333',iron='#41677b';
  const stride=Math.sin(g.walk),running=!g.air&&Math.abs(g.vx)>.3;
  const high=g.air?.kind==='climb'||g.vy<0;
  const bob=running?Math.abs(stride)*4:Math.sin(frame*.11);
  const swing=g.swing?(25-g.swing)/25:0;
  const hit=g.swing>11&&g.swing<=19;
  placed(g.x,g.y,0,()=>{
    const scale=Math.min(1,(g.y-94)/108);
    c.scale(g.face*scale,scale);
    if(g.hurt&&frame%8<4)c.globalAlpha=.65;
    const hip=-22-bob;
    for(const side of [-1,1]){
      const x=side*10+(running?stride*7*side:0);
      const y=-6-(high?5:0)+(running?Math.min(0,stride*7*side):0);
      shape([side*9,hip,x,y],null,edge,11);
      box(x-10,y-6,23,12,6,iron,edge,3);
      box(x-8,y-5,19,4,2,'#89c8c4');
    }
    placed(0,hip,0,()=>{
      // Apron, scarf, safety goggles and a two-piece mallet.
      box(-20,-27,41,35,13,'#289773',edge,3.2);
      box(-10,-21,25,27,8,'#38bd88',edge,2.6);
      oval(2,-8,5.5,5.5,'#ffd249',edge);
      path('M-12 -29 Q-35 -37 -44 -25 L-34 -24 -39 -14 -9 -20Z','#e34539',edge,2.5);
      oval(-19,-9,8,10,'#e7a359',edge,3,.26);
      box(-23,-28,46,11,5,'#f64e40',edge,2.8);
      box(-26,-57,53,33,12,'#ffcc87',edge,3.4);
      box(-21,-52,51,23,10,'#2a4356',edge,3);
      for(const x of [-5,17]){
        oval(x,-41,8,9,'#d9fff3',edge,2);
        oval(x+2,-41,4,6,'#392640');oval(x+3,-44,1.7,2,'#fff');
      }
      path('M-28 -54 Q-28 -78 -1 -78 Q26 -77 27 -54Z',shade(-79,29,'#ffe773','#fe9b2e'),edge,3);
      box(-32,-57,67,8,4,'#ffd654',edge,2.6);
      box(-4,-79,15,21,5,'#ffcb48',edge,2);
      oval(5,-65,11,11,iron,edge,3);
      oval(6,-65,7.5,7.5,'#fff595','#aa7c3a');
      oval(5,-68,3,3,'white');
      const ratio=Math.min(1,Math.max(0,(swing-.13)/.18));
      const rot=g.swing?(swing<.13?.43-9*swing:swing<.32?-.73+2.55*ratio:
        1.82-(swing-.32)*2.05):.43;
      if(hit)path('M45 -59 Q109 -30 93 2 Q83 14 60 -1 Q76 -22 45 -59Z','#ffe985db');
      placed(20+ratio*5,-11,rot,()=>{
        shape([0,9,0,-45],null,edge,11);
        shape([0,8,0,-45],null,'#e58b42',6);
        box(-17,-51,34,17,5,iron,edge,3);
        for(const x of [-17,14]){
          box(x-4,-54,10,23,3,'#6e9eac',edge,2.4);
          box(x-2,-52,6,5,2,'#b2e7d6');
        }
        box(-7,-48,14,10,4,'#ffb84e',edge,2);
      });
      oval(19+ratio*5,-11,9,10,'#ffd88b',edge,3);
    });
  });
  const y=Math.max(92,g.y-119);
  bar(p,g.x,y,g.energy,100,true);
  const dir=g.face;
  shape([g.x+dir*48,y-7,g.x+dir*59,y,g.x+dir*48,y+7],'#ffdf71','#4e2a2e',2.3);
}

export function painter(canvas){
  const p=pen(canvas);
  const {c,oval,shape,box,glow,placed}=p;
  return (s,quiet)=>{
    c.clearRect(0,0,1024,630);
    const frame=quiet?0:s.frame;
    for(let i=0;i<17;i++){
      const x=(i*131+Math.sin(frame*.012+i)*22+42)%1024;
      const y=110+(i*43+Math.cos(frame*.017+i)*28+31)%392;
      glow(x,y,9,'#ffdf665a');oval(x,y,1.8,1.8,'#ffed8da1');
    }
    const g=s.hero,air=g.air;
    const step=s.step||(air?.kind==='climb'&&air.frame<17?{x:air.toX,floor:air.from,life:STEP_LIFE}:null);
    if(step){
      const {x,floor,life}=step,y=FLOORS[floor];
      const tint=life>HZ?'#76f2c4':'#ffca53';
      for(let i=0;i<3;i++){
        const h=y-i*25-16;
        for(const side of [-1,1]){
          const a=x+side*63;
          shape([a-10,h,a,h-8,a+10,h],null,'#113d42',6);
          shape([a-10,h,a,h-8,a+10,h],null,tint,3);
        }
      }
      glow(x,y-74,63,'#5df4b55e');
      box(x-78,y-80,156,14,6,tint,'#135354',3);
      for(const side of [-1,1]){
        const width=38*life/STEP_LIFE;
        box(x+side*56-width/2,y-77,width,6,2,'#fcffa6');
      }
      if(air?.kind!=='climb'){
        const top=y-98+Math.sin(frame*.16)*4;
        const arrow=x+(x>=g.x?1:-1)*65;
        shape([arrow,top-15,arrow+16,top,arrow+7,top,arrow+7,top+11,
          arrow-7,top+11,arrow-7,top,arrow-16,top],
          '#ffeb7c','#874125',2);
      }
    }
    for(const a of s.ants)if(a.hp)ant(p,a,frame);
    oval(g.x,FLOORS[g.floor]+1,26,5,'#4b201d66');
    guardian(p,g,frame);
    for(const a of s.ants)if(a.hp)bar(p,a.x,a.y-68,a.hp,a.max,false);
    if(!quiet)for(const f of s.flashes){
      const t=1-f.life/f.span;
      c.globalAlpha=1-t;
      if(f.type==='build'||f.type==='land'){
        oval(f.x,f.y,40*t+3,11*t+2,null,'#c4ffe3',3);
      }else{
        for(let i=0;i<7;i++){
          const a=i*Math.PI*2/7,r=12+t*(f.type==='star'?68:42);
          placed(f.x+Math.sin(a)*r,f.y+Math.cos(a)*r*.7-20*t,t*5,()=>{
            shape([0,-10,3,-3,8,0,3,3,0,10,-3,3,-8,0,-3,-3],
              f.type==='hurt'?'#ff785d':'#fff398','#793734',1.4);
          });
        }
      }
      c.globalAlpha=1;
    }
  };
}
