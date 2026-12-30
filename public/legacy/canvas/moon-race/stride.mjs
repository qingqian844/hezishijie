// Geometry is shared by drawing and replay. The paws cross the finish mark
// on landing, exactly at the sum of the nine server-provided intervals.
export const runners=[
  {id:'snow',name:'糯米',fur:'#fff9e5',shade:'#f5c8a6',mark:'#fff9e5',scarf:'#e54454',line:'#834253'},
  {id:'ink',name:'墨点',fur:'#fffbec',shade:'#b4c5d8',mark:'#494268',scarf:'#286ad5',line:'#3a304f'},
  {id:'apricot',name:'杏仁',fur:'#ffcf81',shade:'#ed8a4d',mark:'#c15534',scarf:'#148860',line:'#823d3d'},
];
export const start=211,finish=887;
export const laneY=i=>252+112*i;
const sum=row=>row.reduce((a,b)=>a+b,0);

export function order(legs){
  return legs.map((row,i)=>({time:sum(row),i})).sort((a,b)=>a.time-b.time).map(r=>r.i);
}

export function stride(row,t,reduced=false){
  const idle=(x,step)=>({x,step,phase:0,lift:0,reach:0,crouch:0,dust:0,done:x===finish});
  if(t<0||!row)return idle(start,0);
  let j=0;
  while(j<row.length&&t>=row[j]){t-=row[j];j++;}
  if(j===row.length)return idle(finish,j);
  const width=(finish-start)/row.length;
  if(reduced)return idle(start+j*width,j);
  const phase=t/row[j];
  const air=Math.max(0,(phase-.18)/.82);
  const crouch=phase<.18?Math.sin(Math.PI*phase/.18):0;
  const lift=4*air*(1-air);
  return {x:start+width*(j+air),step:j,phase,lift:lift*(24+row[j]/90),
    reach:Math.sin(air*Math.PI),crouch,dust:j>0?Math.max(0,1-phase*3):0,done:false};
}
