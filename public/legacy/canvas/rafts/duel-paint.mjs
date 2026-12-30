import {ITEMS,range,gap,lands} from './course.mjs';
import {jobAt} from './turns.mjs?v=video-789';

const hull=['#007d8d','#c64b39'],linen=['#41e6d4','#ff9d62'],ink='#623725';
const at=(side,step)=>side?823-step*78:121+step*78;
const arch=(angle,frac)=>range(angle)*78*Math.tan(angle*Math.PI/180)*.62*frac*(1-frac);

export function seaPainter(canvas){
  const g=canvas.getContext('2d');
  const art=ITEMS.map(id=>{const img=new Image();img.src='../../UI/item/'+id+'.svg';return img;});
  const atPoint=(x,y,scaleX,scaleY,draw)=>{
    g.save();g.translate(x,y);g.scale(scaleX,scaleY);draw();g.restore();
  };
  function shape(points,fill,stroke=ink,width=2.5){
    g.beginPath();points.forEach(([x,y],i)=>i?g.lineTo(x,y):g.moveTo(x,y));
    if(fill){g.closePath();g.fillStyle=fill;g.fill();}
    if(stroke){g.strokeStyle=stroke;g.lineWidth=width;g.stroke();}
  }
  function disc(x,y,w,h,color,line='',width=2){
    g.beginPath();g.ellipse(x,y,w,h,0,0,Math.PI*2);
    g.fillStyle=color;g.fill();
    if(line){g.strokeStyle=line;g.lineWidth=width;g.stroke();}
  }
  function box(x,y,w,h,r,color,line=ink,width=2.5){
    g.beginPath();g.roundRect(x,y,w,h,r);g.fillStyle=color;g.fill();
    if(line){g.lineWidth=width;g.strokeStyle=line;g.stroke();}
  }
  function sailor(side,x,y,shell,awake,tilt){
    atPoint(x,y,1,1,()=>{
      g.rotate(tilt);
      box(-14,-9,27,17,5,hull[side]);
      box(-17,-37,34,37,8,awake?'#ffdf80':'#f2eac7');
      if(side===0){
        shape([[-13,-33],[-16,-45],[-6,-39],[-2,-50],[3,-40],[13,-45],[11,-32]],'#fcba47',ink,2);
        box(-20,-41,39,15,6,linen[side]);
        disc(11,-35,3,3,'#fff',ink,1.5);
      }else{
        shape([[-13,-33],[-17,-51],[-7,-46],[-4,-38],[-3,-54],[6,-49],[7,-36]],'#fff6c8',ink,2);
        box(-19,-39,37,11,4,linen[side]);
        shape([[-9,-34],[-6,-37],[-3,-34],[0,-37],[3,-34],[6,-37],[9,-34]],null,'#ffe9a7',2);
      }
      if(!awake){
        disc(3,-15,8,10,'#fff9dd',ink);
        shape([[3,-19],[3,-11] ],null,ink,2);
        shape([[-1,-15],[7,-15]],null,ink,2);
        return;
      }
      disc(-4,-17,2.5,4,ink);disc(9,-17,2.5,4,ink);
      shape([[-2,-10],[2,-8],[6,-10]],null,ink,1.7);
      disc(-12,-12,3.5,2,'#ff8b67');
      if(shell){
        disc(17,-5,5,5,'#ffb645',ink);
      }else{
        atPoint(-11,-7,1,1,()=>{
          g.rotate(.7+tilt*3);
          box(-2,-11,5,41,2,'#f8d985',ink,1.8);
          box(-6,22,13,23,5,'#ffcb48',ink,2);
        });
      }
    });
  }
  function boat(side,x,tick,crew,frozen,large,preview,impact,mine){
    const phase=tick/520+side,bob=Math.sin(phase)*1.7;
    atPoint(x,196+bob+impact*6,side?-1:1,1,()=>{
      if(preview)g.globalAlpha=.72;
      disc(0,17,83,9,'#e1fff1');disc(0,18,73,6,'#379bad');
      g.rotate(Math.cos(phase)*.018+impact*(side?-.08:.08));
      if(large)g.scale(1.18,1.06);
      shape([[-52,-55],[-52,-91]],null,ink,4);
      shape([[-51,-90],[-16,-83],[-51,-72]],hull[side],ink,2.5);
      disc(-42,-82,3.5,3.5,'#ffe77c');
      shape([[-60,-14],[-52,-6],[-52,-90]],null,ink,3);
      shape([[65,-6],[43,-17],[-54,-17],[-72,-4],[-61,11],[57,11]],'#f8d187');
      for(let i=0;i<3;i++){
        box(-66,-8+i*7,128,10,5,i===2?'#b4612d':'#ed9d45',ink,2);
        disc(62,-3+i*7,6,5,'#ffe29c',ink,1.7);disc(62,-3+i*7,2,2,'#d88a3d');
      }
      for(const dx of [-47,-39,34,42])shape([[dx,-9],[dx+2,13]],null,'#fff2b6',3);
      sailor(side,24,-13,true,crew[1],.02*Math.cos(phase));
      sailor(side,-15,-10,false,crew[0],.08*Math.sin(phase));
      if(mine){
        // The gold mark follows the player's job when the two positions swap.
        const cursor=mine==='row'?-15:24,top=-80+bob;
        shape([[cursor-8,top-2],[cursor+8,top-2],[cursor,top+9]],'#fff046','#754118',2.4);
      }
      if(frozen){
        shape([[-67,10],[-58,-16],[-47,4],[-32,-4],[-14,8],[4,-1],[19,6],[31,-12],[47,4],[59,-24],[68,11],[30,19],[-25,20]],'#b2edff','#1689c2',2);
        shape([[-26,8],[-13,11],[2,7],[24,10],[39,8]],null,'white',3);
      }
      if(impact>0)for(let n=0;n<7;n++){
        const a=n/7*5.4-4.4;
        disc(Math.cos(a)*(76+20*impact),-20+Math.sin(a)*30-14*impact,3+impact,6*impact,'#fff6aa','#d56830',1);
      }
    });
  }
  function trajectory(side,start,angle){
    return k=>[at(side,start)+(side?-1:1)*78*range(angle)*k,152-arch(angle,k)];
  }
  function ordnance(point,item,phase=0){
    const im=art[ITEMS.indexOf(item)];
    atPoint(...point,1,1,()=>{
      g.rotate(phase);
      if(im?.naturalWidth)g.drawImage(im,-16,-16,32,32);
      else disc(0,0,10,10,'#ff7850',ink);
    });
  }
  function sight(r,angle,item){
    const side=r.seat>>1,hit=lands(angle,gap(r.boats),r.large[1-side]);
    const path=trajectory(side,r.boats[side],angle);
    for(let s=0;s<16;s++)disc(...path(s/16),3,3,'#fffde0','#725333',1.3);
    const [x,y]=path(1);
    if(x<13||x>931){
      const edge=x<13?6:938,sign=x<13?1:-1;
      shape([[edge,y],[edge+sign*16,y-11],[edge+sign*16,y+11]],'#ffcc43','#a43c1c',2.2);
    }
    disc(x,y,15,15,'#fff9c488',hit?'#038660':'#c75236',4);
    disc(x,y,5,5,hit?'#009872':'#dd4b30','#fff',1.4);
    ordnance(path(.4),item);
  }
  return function paint({room:r,angle,item,bounce,preview,show,tick}){
    g.clearRect(0,0,944,272);
    g.lineCap='round';g.lineJoin='round';
    const display=r?.boats.slice()||[1,1];
    const active=r?.phase==='orders'||r?.phase==='countdown';
    const side=r?r.seat>>1:0;
    if(preview!=null)display[side]+=preview;
    const flight=bounce>0&&bounce<1&&r?.last;
    for(let i=0;i<=9;i++){
      const x=at(0,i);
      const here=display[0]===i||display[1]===9-i;
      if(here&&active)shape([[x,217],[x-7,224],[x+7,224]],i<5?hull[0]:hull[1], '#fff5c8',1.6);
      disc(x,229,here?6:3,here?3.5:2.4,here?'#fff6a5':'#b1f5ff','#1a7997',1);
    }
    for(const s of [0,1]){
      const crew=r?[!!r.crew[s*2],!!r.crew[s*2+1]]:[true,true];
      const impact=flight&&r.last.shots[1-s]?.hit&&bounce>.7?Math.sin((bounce-.7)/.3*Math.PI):0;
      boat(s,at(s,display[s]),tick,crew,!!r?.ice[s],!!r?.large[s],!!preview&&s===side,impact,r&&s===side?jobAt(r,r.seat):null);
    }
    if(flight){
      const frac=Math.min(1,bounce/.74);
      if(frac<1)r.last.shots.forEach((shot,s)=>{
        if(!shot)return;
        const {angle,item}=shot;
        const path=trajectory(s,r.last.boats[s],angle);
        ordnance(path(frac),item,(s?-1:1)*frac*Math.PI*2);
      });
    }else if(active&&show&&angle)sight(r,angle,item);
  };
}
