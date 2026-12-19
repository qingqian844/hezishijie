// dragBallMain_wolf: a local skill course. All shots start at the same
// spring. A compact list of integer bearings is the entire submission;
// both the browser and server trace the same discrete paths.
export const WIDTH=640, HEIGHT=404, origin=Object.freeze([320,356]);
export const limit=5, maxAngle=78;
export const courses=[
  {id:1,name:'甜橙星河',prize:'20001',flavour:'甜橙',effect:'HP +15',spirit:'seedBaby',
   tip:'先直射中间两颗，再瞄准左右两边。',color:'#fca735',
   stars:[[320,208],[320,74],[143,141],[497,141]],pins:[[218,90],[422,90],[91,279],[549,279]]},
  {id:2,name:'薄荷双塔',prize:'20002',flavour:'薄荷',effect:'MP +12',spirit:'dropBaby',
   tip:'两侧星星排成了斜线，试着一发连收两颗！',color:'#2cccc7',
   stars:[[210,236],[105,121],[430,236],[535,121],[320,66],[320,248]],pins:[[320,157],[209,78],[431,78],[66,270],[574,270]]},
  {id:3,name:'星光回廊',prize:'20003',flavour:'星光',effect:'HP +10 · MP +8',spirit:'thunderMice',
   tip:'打到铜钉会反弹。瞄准边框，让弹珠绕到后面！',color:'#ee82c2',
   stars:[[217,225],[114,94],[423,225],[526,94],[73,293],[567,293],[320,64]],
   pins:[[320,206],[188,125],[452,125],[140,316],[500,316],[263,68],[377,68]]}
];
export const course=id=>courses.find(c=>c.id===id);
export const validTicket=t=>typeof t==='string'&&/^[a-f0-9]{32}$/.test(t);
const headings=Array.from({length:2*maxAngle+1},(_,i)=>{
  const theta=(i-maxAngle)*Math.PI/180;
  return [Math.round(Math.sin(theta)*768),-Math.round(Math.cos(theta)*768)];
});
const square=x=>x*x;
// Star centres, bumper centres and wall contact points use a fixed 1/256
// grid. Bounce off a bumper only while approaching it, never while leaving.
export function trace(id,bearing){
  const board=course(id);
  if(!board||!Number.isInteger(bearing)||Math.abs(bearing)>maxAngle)return null;
  let [vx,vy]=headings[bearing+maxAngle],x=origin[0]*256,y=origin[1]*256;
  const points=[origin],stars=new Set(),hits=[],contacts=[];
  for(let step=1;step<=510;step++){
    x+=vx;y+=vy;
    if(y>(HEIGHT+10)*256)break;
    if(x<12*256||x>(WIDTH-12)*256){
      x=2*(x<12*256?12:WIDTH-12)*256-x;vx=-vx;
    }
    if(y<12*256){y=24*256-y;vy=-vy;}
    for(let i=0;i<board.pins.length;i++){
      const pin=board.pins[i],dx=x-256*pin[0],dy=y-256*pin[1],dist=square(dx)+square(dy);
      if(dist>square(32*256))continue;
      const dot=vx*dx+vy*dy;
      if(dot<0){
        vx-=Math.round(2*dot*dx/dist);vy-=Math.round(2*dot*dy/dist);
        contacts.push([step,i]);
      }
    }
    points.push([x/256,y/256]);
    for(let i=0;i<board.stars.length;i++){
      if(stars.has(i))continue;
      const star=board.stars[i];
      if(square(x-star[0]*256)+square(y-star[1]*256)<=square(29*256)){
        stars.add(i);hits.push([step,i]);
      }
    }
    if(stars.size===board.stars.length)break;
  }
  return {points,hits,contacts};
}
export function replay(id,shots){
  const board=course(id);
  if(!board||!Array.isArray(shots)||shots.length>limit)return null;
  const lit=new Set();let best=0;
  for(const angle of shots){
    if(lit.size===board.stars.length)return null;
    const shot=trace(id,angle);
    if(!shot)return null;
    const before=lit.size;
    for(const [,i] of shot.hits)lit.add(i);
    best=Math.max(best,lit.size-before);
  }
  const won=lit.size===board.stars.length;
  return {lit:[...lit],remaining:limit-shots.length,best,done:won||shots.length===limit,won};
}
