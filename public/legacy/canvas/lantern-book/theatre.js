// Silent canvas theatre for the eight dated themes. All geometry is local.
// A repaint interrupts the last cue, no hidden loop in the parent room.
(function(root){
  'use strict';
  const TAU=Math.PI*2,unit=x=>Math.max(0,Math.min(1,x)),ease=t=>t*t*(3-2*t);
  const mix=(a,b,t)=>a+(b-a)*t;
  const gold='#ffdb64',ink='#492039',cream='#fff3c5',red='#c82530',jade='#138d7b';
  let frame;
  function paint(g,index,step,previous,elapsed,reduced){
    const time=reduced?0:elapsed/1000;
    const tween=previous===undefined||reduced?1:ease(unit(elapsed/720));
    const cue=n=>step<n?0:step===n?tween:1;
    g.setTransform(2,0,0,2,0,0);g.lineCap='round';g.lineJoin='round';
    function place(x,y,zoom,angle,draw){
      g.save();g.translate(x,y);g.rotate(angle);g.scale(zoom,zoom);draw();g.restore();
    }
    function color(shape,fill,stroke,width=2){
      if(fill){g.fillStyle=fill;g.fill(shape);}
      if(stroke){g.strokeStyle=stroke;g.lineWidth=width;g.stroke(shape);}
    }
    const path=(data,...args)=>color(new Path2D(data),...args);
    function oval(x,y,w,h,...args){
      const s=new Path2D();s.ellipse(x,y,w,h,0,0,TAU);color(s,...args);
    }
    function rect(x,y,w,h,r,...args){
      const s=new Path2D();s.roundRect(x,y,w,h,r);color(s,...args);
    }
    function gloss(x,y,r,a,b){
      const c=g.createRadialGradient(x-r*.25,y-r*.3,1,x,y,r);
      c.addColorStop(0,a);c.addColorStop(1,b);return c;
    }
    function fade(h,...palette){
      const c=g.createLinearGradient(0,0,0,h);
      palette.forEach((v,i)=>c.addColorStop(i/(palette.length-1),v));return c;
    }
    function glow(x,y,r,a='#ffd15e88'){
      const c=g.createRadialGradient(x,y,0,x,y,r);
      c.addColorStop(0,a);c.addColorStop(1,'#ffc54800');oval(x,y,r,r,c);
    }
    function words(x,y,value,size,fill=ink){
      g.fillStyle=fill;g.font='bold '+size+'px "PingFang SC","Microsoft YaHei",sans-serif';
      g.textAlign='center';g.textBaseline='middle';g.fillText(value,x,y);
    }
    function lantern(x,y,scale,lit=true,tilt=0){
      place(x,y,scale,tilt,()=>{
        if(lit)glow(0,0,62);
        path('M0 -22V-41 M0 23V32',null,gold,2);
        path('M0 32l-3 16 M0 32v17 M0 32l3 16',null,'#ff7e25',2);
        oval(0,0,24,22,lit?gloss(0,1,25,'#ffdf63','#e21c1a'):'#811e3c',lit?'#ffbb49':'#56223d',2);
        for(const w of [7,16])oval(0,0,w,21,null,lit?'#ea3619aa':'#41182c88',1.5);
        for(const top of [-24,19])rect(-11,top,22,5,2,lit?'#ffe06a':'#926850','#812923',1);
        oval(0,31,3.8,3.8,gold);
      });
    }
    function moon(x,y,r){
      glow(x,y,r*2.1,'#fff8ad88');oval(x,y,r,r,gloss(x+12,y+9,r*1.2,'#fffeed','#ffd27d'),cream,2);
      for(const [ox,oy,size] of [[.5,.28,.24],[.25,.56,.12],[-.44,-.55,.16]])
        oval(x+ox*r,y+oy*r,size*r*.85,size*r,'#ef945738');
    }
    function mountain(offset,h,fill){
      g.beginPath();g.moveTo(0,240);
      for(let x=0;x<=680;x+=8)
        g.lineTo(x,h+17*Math.cos(x/54+offset)+11*Math.cos(x/22+offset)+6*Math.sin(x/13));
      g.lineTo(680,240);g.fillStyle=fill;g.fill();
    }
    function roof(x,y,s,lights){
      place(x,y,s,0,()=>{
        rect(-53,0,106,104,1,'#5a2c51');
        for(let i=-1;i<=1;i++){
          rect(27*i-10,14,20,32,0,lights?'#ffc063':'#39294c');
          path('M'+i*27+' 14v32 M'+(i*27-10)+' 27h20',null,'#873b35',3);
        }
        path('M-73 0Q-34 -3 0 -36Q32 -3 73 0L52 10H-52Z','#261c40','#291631',3);
        path('M-74 -2Q-27 9 0 -33Q27 9 74 -2',null,'#a05d6a',3);
        for(const side of [-1,1])lantern(side*48,22,.36,lights,.03*Math.sin(3*time+x));
      });
    }
    function dusk(){
      g.fillStyle=fade(240,'#141e52','#75345c','#ec7552');g.fillRect(0,0,680,240);
      for(let j=0;j<64;j++){
        const x=j*107%680,y=(j*j*7+j*11)%142;
        oval(x,y,1+.52*Math.sin(time*2+x),1,'#fff6caaf');
      }
      mountain(1,147,'#63315f');mountain(5,170,'#442749');
    }
    function street(){
      for(let j=0;j<7;j++)roof(23+j*104,166-(j%2)*21,.9,index!==6||cue(2)>j/8);
      g.fillStyle=fade(235,'#2f1a4b','#793347','#501d30');g.fillRect(0,212,680,28);
      path('M0 213H680',null,'#dd9150',3);
    }
    function canopy(){
      for(const x of [24,657])lantern(x,46,.78,true,.08*Math.sin(2*time+x));
      for(const x of [65,618])lantern(x,22,.49,true,.12*Math.sin(2*time+x));
    }
    function spark(x,y,r){
      for(let i=0;i<9;i++)place(x,y,1,i*TAU/9,()=>{
        path('M0 '+(-r*.52)+'v'+(-r*.39),null,i%2?cream:gold,2);
      });
    }
    function firstMoon(){
      const night=cue(3),x=345-135*night;
      moon(341+93*night,151-51*cue(2)-6*Math.sin(time),68);
      street();
      place(x,124,1,-.065+.09*night,()=>{
        rect(-75,-61,150,136,12,'#cf3829',ink,4);
        rect(-66,-33,132,100,7,'#ffefb7',gold,2);
        for(const left of [-48,47])rect(left-6,-73,12,29,6,'#ffce5c',ink,3);
        words(0,-46,cue(1)>.45?'正 月':'月  历',19,cream);
        words(0,17,cue(2)>.45?'十五':cue(1)>.45?'初一':'？',48,'#ab2626');
      });
      if(night>0)place(434,96,night,0,()=>words(0,2,'元 宵',30,'#9c251e'));
      for(const side of [-1,1])lantern(340+239*side,97,.94,true,side*.09*Math.sin(2*time));
    }
    function bowl(x,y,s,n,floating){
      place(x,y,s,0,()=>{
        oval(0,54,90,10,'#390f3270');
        rect(-43,39,86,15,6,'#e6e9e0','#4b3c5c',3);
        path('M-112 -8Q-94 59 0 49Q95 59 112 -8Z',gloss(-20,8,112,'#fffcef','#7fa2bd'),'#373155',4);
        path('M-105 3Q0 48 105 3 M-95 18Q0 58 95 18',null,'#1c75a4',5);
        oval(0,-8,113,26,'#cbe7eb','#38315d',3);oval(0,-7,102,19,'#ffe7a8','#3980a1',2);
        for(let j=0;j<n;j++){
          const offset=(j-(n-1)/2)*43,drift=Math.cos(2*time+j*1.31)*2;
          const h=-7-floating*(22+drift)+(j%2?5:-3);
          oval(offset,h,20,19,gloss(offset-2,h,21,'white','#f3cd97'),'#ce9457',1.6);
          oval(offset-6,h-7,5,3,'white');
        }
        path('M-105 -3Q0 28 105 -3Q0 47 -105 -3Z','#fff4da');
        for(let j=0;j<3;j++)place((j-1)*51,-48-7*Math.sin(time*2+j),1,0,()=>{
          path('M0 0Q-11 -12 0 -24Q10 -36 0 -45',null,'#fffbe788',4);
        });
      });
    }
    function table(){
      dusk();moon(525,68,32);street();
      g.fillStyle='#9b4132';g.fillRect(0,166,680,76);
      path('M0 166H680 M0 222H680',null,'#ffd073',4);
      for(let i=0;i<30;i++)oval(23*i+7,232,3,3,gold);
    }
    function wrapping(){
      const dough=cue(1),filling=cue(2),round=cue(3),boil=cue(4);
      bowl(496-156*boil,147,1+boil*.17,boil===1?4:0,boil);
      if(boil<1){
        place(203,159,1-boil,0,()=>{
          oval(0,22,131,27,'#ffb155','#7d3227',4);oval(0,18,120,21,'#ffda78');
        });
        const x=200+140*boil,y=138-82*Math.sin(boil*Math.PI);
        place(x,y,1-boil*.56,0,()=>{
          if(!step){
            rect(-36,-68,72,83,7,'#fdedbc','#944134',3);
            rect(-38,-73,76,10,4,'#d44634');
            words(0,-22,'糯米粉',19,'#a0361c');
          }else if(round<1){
            oval(0,5,49+23*filling,36-10*filling,gloss(0,-1,65,cream,'#f9cf99'),'#c3804f',3);
            if(filling>0)oval(0,-8-47*(1-filling),26,22,gloss(-3,-10,29,'#865866','#281a29'),'#1b1521',2);
            if(round>0)oval(0,5,59*round,44*round,cream,'#cb8c56',2);
            if(dough<1)for(let j=0;j<4;j++)oval(-37+23*j,-63*(1-dough),6,9,'#87dafa');
          }else for(let j=0;j<4;j++){
            const dx=(j-1.5)*48,dy=(j%2)*16-9;
            oval(dx,dy,25,24,gloss(dx-1,dy,25,'#fffef5','#edbf8b'),'#bf753e',2);
          }
        });
      }
      if(boil===1)for(const x of [152,530])spark(x,100,19+4*Math.sin(time*3));
    }
    function history(){
      const floating=cue(2),dinner=cue(3);
      if(step)place(340,83,Math.max(.1,cue(1)),0,()=>{
        rect(-80,-28,160,55,3,cream,'#be6638',3);
        for(const x of [-82,72])rect(x,-34,11,67,3,'#c34c26',gold,2);
        words(0,1,floating>.48?'浮圆子':'宋 代',23,'#8b3822');
      });
      bowl(340,156,.95,4,floating);
      if(dinner)for(const side of [-1,1])bowl(340+side*200,176,dinner*.62,3,1);
    }
    function eye(x,y,w,open=1){
      oval(x,y,w,w*open,cream,ink,3);
      if(open>.3){
        oval(x+2,y,w*.6,w*.64*open,'#194353','#14172f',2);
        oval(x+4,y-3,w*.2,w*.21,cream);
      }
    }
    function tassels(){
      for(let j=-2;j<=2;j++)place(j*9,28,1,.14*Math.sin(time*5+j*.24),()=>{
        path('M0 0Q-3 16 0 '+(29-j*j*3),null,j%2?gold:'#f4892f',5);
      });
    }
    function dragon(){
      const points=[[496,128],[524,63],[133,80],[526,148],[465,60]];
      const from=previous??step,q=points[from],dest=points[step];
      const leap=step===3?53:15;
      const px=mix(q[0],dest[0],tween),py=mix(q[1],dest[1],tween)-leap*Math.sin(tween*Math.PI)+4*Math.sin(time*3);
      const direction=unit((px-254)/150)*2-1;
      const headX=px-96*direction,headY=py+21,beat=time*4;
      const bend=1-Math.abs(direction);
      path('M'+px+' '+py+'L'+(px+20)+' 225',null,'#923826',6);
      glow(px,py,48);oval(px,py,21,21,gloss(px,py,24,cream,'#fd8122'),'#ffdf44',3);
      place(px,py,1,beat,()=>path('M0 1C-15 8 -9 -21 6 -12C17 -5 10 14 -2 19',null,red,3));
      // Join the articulated scales along the whole spine, including tight
      // turns where consecutive tail segments can be farther than a diameter.
      const spine=Array.from({length:17},(_,j)=>{
        const r=j/16,reach=Math.min(1,r*2);
        return {x:headX-20*j*direction+101*bend*Math.sin(r*TAU),
          y:mix(headY,131,reach)+Math.sin(r*9-beat)*35*Math.min(1,r*4)+r*bend*28,
          s:1-.42*r*r};
      });
      for(const j of [1,4,7,10,13,16]){
        const {x,y}=spine[j];path('M'+x+' '+y+'V221',null,'#ad6030',5);
      }
      for(let j=16;j>0;j--){
        const {x,y,s}=spine[j],b=spine[j-1],part='M'+x+' '+y+'L'+b.x+' '+b.y;
        path(part,null,gold,s*34);path(part,null,jade,s*27);
      }
      for(let j=16;j>0;j--){
        const {x,y,s}=spine[j];
        place(x,y,s,0,()=>{
          path('M-16 -16L-8 -34L11 -16Z',red,gold,3);
          oval(0,1,20,22,'#ebb135',ink,3);
          oval(0,-5,20,16,gloss(-1,-4,21,'#8ef2ba','#058673'),gold,2.2);
          path('M-11 -8Q0 5 11 -8 M-6 13Q0 18 6 13',null,cream,2);
        });
      }
      place(headX,headY,1,.12*direction*Math.cos(beat),()=>{
        if(direction<0)g.scale(-1,1);
        for(let i=-2;i<=2;i++)place(-18,0,1,i*.56,()=>{
          path('M-8 -16Q-30 -11 -54 -14Q-28 14 -7 14Z',red,gold,3);
        });
        path('M-8 -20L-39 -46L-21 -39L-20 -57L0 -24',gold,'#893022',3);
        tassels();
        oval(-1,-2,34,32,'#139d88',gold,4);
        path('M2 0Q24 -12 43 3L50 24L1 30Z','#b82633',ink,3);
        path('M3 23Q19 36 51 23',null,cream,7);
        path('M14 1L23 15L29 5L37 15L41 2',cream,ink,2);
        oval(31,-2,24,12,'#56c589',ink,3);oval(41,-8,5,4,ink);
        eye(6,-15,15);path('M-13 -30Q4 -44 18 -29',null,gold,5);
        path('M44 2Q81 -14 61 -24 M32 6Q76 11 63 36',null,'#ffe492',2.6);
      });
    }
    function lion(){
      const wake=cue(1),shaking=step===2?Math.sin(17*time)*.1:0;
      const jump=step===3?Math.sin(tween*Math.PI)*44:0;
      const approach=cue(3),bow=cue(4);
      const x=281+114*approach,y=131-14*wake-jump+28*bow+3*Math.cos(time*4);
      oval(x-54,219,154,13,'#160d2d77');
      for(let j=0;j<4;j++){
        const foot=x+(j<2?-151:11)+(j%2)*38;
        rect(foot-11,172-jump*.37,26,39,10,red,gold,3);
        oval(foot+5,211-jump*.37,19,9,cream,ink,3);
      }
      place(x-73,168-jump*.48,1,.07*Math.cos(time*5),()=>{
        oval(-15,-4,101,39,'#d7262d',gold,5);
        for(let j=0;j<5;j++){
          const n=-115+32*j;
          path('M'+n+' -23q15 28 33 2 M'+n+' -2q15 28 33 2',null,cream,6);
        }
        oval(-124,-20,18,18,gold,cream,4);
      });
      place(x,y,1,shaking+.2*bow,()=>{
        for(let j=0;j<18;j++)oval(69*Math.cos(j*TAU/18),49*Math.sin(j*TAU/18),15,16,cream,'#eba750',2);
        oval(0,-7,69,56,'#e52d32',gold,4);
        path('M-10 -51Q-28 -76 4 -80Q-3 -71 13 -57Z',jade,gold,3);
        for(const side of [-1,1]){
          const p=side*39;
          oval(p,-44,23,18,red,gold,4);
          oval(p,-8,29,29,jade,ink,3);
          eye(p,-8,22,Math.max(.08,wake*(1-.88*Math.pow(Math.max(0,Math.cos(3*time)),36))));
          place(p,-32,1,.3*side,()=>path('M-20 0Q-1 -15 20 -2',null,cream,10));
        }
        oval(0,-35,12,12,'#74ced0',gold,4);oval(-3,-38,4,4,cream);
        tassels();
        oval(0,28,48,18,ink,gold,4);oval(0,38,22,8,'#fa7880');
        rect(-32,13,64,12,6,cream);
        for(const side of [-1,1])oval(side*12,6,15,10,'#f14928',gold,2);
      });
      const grabbed=step===4||step===3&&tween>.52;
      const leafX=grabbed?x+23:422,leafY=grabbed?y+34:72;
      if(!grabbed)path('M422 0V71',null,gold,3);
      place(leafX,leafY,.8,.18*Math.sin(4*time),()=>{
        for(let j=-2;j<=2;j++)place(0,0,1,j*.45,()=>{
          oval(0,14,9,21,j%2?'#3eb459':'#99ce3d','#27683d',2);
          path('M0 0V25',null,'#f9f585',2);
        });
      });
    }
    function orange(){
      const lift=cue(1),hollow=cue(2),loop=cue(3),lit=cue(4);
      oval(340,212,120,13,'#3b143868');
      if(!step){
        rect(222,180,236,26,12,'#b66b32',gold,3);
        for(const dx of [-69,0,69])place(340+dx,149-(dx===0?19:0),1,0,()=>{
          oval(0,0,36,34,gloss(0,0,39,'#ffdd53','#e85724'),gold,2);
          path('M0 -29Q3 -50 28 -43Q12 -28 0 -29','#7ebc47','#28642b');
        });
        return;
      }
      place(340+loop*8*Math.sin(time*2),157-18*lift-13*loop,.67+.33*lift,.08*Math.sin(2*time)*loop,()=>{
        if(lit)glow(0,-2,137,'#ffca32dd');
        if(loop)path('M-50 -40L0 '+(-45-loop*60)+'L50 -40',null,gold,5);
        oval(0,0,78,69,gloss(0,0,82,lit?'#fff978':'#ffbc36','#ee5913'),'#ffce66',3);
        for(const dx of [-1,1])path('M'+(dx*25)+' -51q'+(dx*36)+' 54 0 114',null,'#f48221',3);
        if(hollow>0){
          oval(0,-50,51*hollow,14*hollow,'#882c16','#ffd652',4);
          if(lit>0)oval(0,-50,43,9,cream);
          for(let i=0;i<7;i++)place((i-3)*19,13-7*Math.cos(i),hollow,.15*Math.cos(i),()=>{
            path('M0 -10Q14 0 0 9Q-14 0 0 -10',lit?cream:'#aa4015',gold,1);
          });
        }else{
          path('M0 -61Q-3 -76 36 -80Q28 -56 0 -61','#67bb46',jade,3);
          oval(-33,-30,13,8,'#ffe88d');
        }
        if(loop>0){
          rect(-4,66,8,12,4,gold);
          for(let j=-2;j<=2;j++)rect(j*4-2,77,4,21,2,'#ff4c1a');
        }
      });
    }
    function legend(){
      const lit=cue(2),sky=cue(3);
      moon(345,112-28*sky,52);
      if(lit)glow(338,199,205*lit,'#ff702099');
      street();
      for(let j=0;j<7;j++){
        const x=79+87*j,y=73+(j%2)*21;
        path('M'+x+' 0V'+y,null,'#992434',3);
        lantern(x,y,.93,lit>(j+.5)/8,.12*Math.sin(3*time+j));
      }
      if(step===1)place(340,147,.85,0,()=>{
        rect(-152,-25,304,50,15,cream,gold,4);
        words(0,1,'让家家户户都挂上红灯笼吧！',20);
      });
      if(sky)for(const x of [172,515])spark(x,46,sky*(20+6*Math.sin(3*time)));
    }
    function skyLetter(){
      const letter=cue(1),up=cue(2),away=cue(3);
      moon(474,68,38);
      mountain(4,168,'#37234e');mountain(8,209,'#201b3c');
      roof(99,202,.7,true);roof(550,198,.62,away>.7);
      if(away>.7)glow(550,174,83);
      for(let i=0;i<10;i++){
        const x=50+i*59,y=183-(i*37%113)-10*time;
        if(y>10)skyLamp(x,y,.12+.09*(i%2));
      }
      function skyLamp(x,y,z){
        place(x,y,z,.07*Math.sin(time*2+x),()=>{
          glow(0,0,118,'#ffad36b8');
          path('M-56 -36Q-55 -71 0 -72Q55 -70 56 -36L36 47Q0 60 -36 47Z',
            gloss(0,17,90,'#ffea73','#e8341c'),'#ffb441',3);
          path('M-23 -68L-17 42 M23 -68L17 42',null,'#ffe17077',2);
          oval(0,45,36,8,'#feffac','#fda84b',3);
          if(z>.39)words(0,-4,'平安',25,'#ab3020');
        });
      }
      if(up<1)place(340,130,1-up,0,()=>{
        rect(-114,-60,228,120,10,cream,'#cb8055',3);
        path('M-112 -54L0 25L112 -54 M-109 55L-28 -1 M109 55L28 -1',null,'#d4805c',2.5);
        oval(0,16,18,18,red,gold,2);
        if(letter)words(0,-36,'家里都好，放心！',21,'#a3221a');
      });
      if(up)skyLamp(340+182*away,184-up*69-away*42+4*Math.sin(time*2),up*(.97-.5*away));
      if(away===1)for(const [x,y] of [[186,79],[261,124],[404,102]])skyLamp(x,y,.45);
    }
    if(index===1||index===2||index===5){
      table();if(index===1)wrapping();else if(index===2)history();else orange();canopy();
    }else{
      dusk();
      if(index===0)firstMoon();
      if(index===6)legend();
      if(index===7)skyLetter();
      if(index===3||index===4){
        street();canopy();
        if(index===3)dragon();else lion();
      }
    }
  }
  root.LanternStage=function(canvas,index,step,previous){
    root.cancelAnimationFrame(frame);
    const g=canvas.getContext('2d');if(!g)return;
    const reduced=root.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const start=performance.now();
    function render(now){
      if(!canvas.isConnected)return;
      const elapsed=Math.max(0,now-start);
      paint(g,index,step,previous,elapsed,reduced);
      if(!reduced&&elapsed<3800)frame=root.requestAnimationFrame(render);
    }
    render(start);
  };
  root.addEventListener('pagehide',()=>root.cancelAnimationFrame(frame));
})(window);
