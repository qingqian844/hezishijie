// Playback and editing operate on the same integer-second, bounded storyboard.
// The old film_xj entrance is documented; these editing rules belong to this version.
export const places = [
  ['乐园','/map/2.jpg'], ['中央车站','/map/1.jpg'], ['干巴巴湿地','/map/7.jpg'],
  ['冰淇淋雪山','/map/snowMount.jpg'], ['海滩','/map/beach.jpg'], ['哒哒号','/map/dada.jpg']
];
export const cast = [
  ['我','/legacy/UI/emoji/emoji1.svg'], ['BOBO左','/legacy/map/npc/boboleft.png'],
  ['BOBO右','/legacy/map/npc/boboright.png'], ['奶泡泡','/legacy/map/npc/restored/park-snack.svg'],
  ['阿瓜','/legacy/map/npc/agua.svg']
];
export const motions = ['静立','点头','跳舞','走过'];
export const lengths = [2,3,5];
export const limit = 6;
export const size = [960,576];
export function album(){
  return [
    {place:1,actor:0,motion:1,x:447,y:419,flip:false,seconds:3,words:'还记得我们的约定吗？'},
    {place:0,actor:1,motion:2,x:582,y:424,flip:false,seconds:3,words:'在摩天轮下等你呀！'},
    {place:5,actor:0,motion:3,x:510,y:428,flip:false,seconds:3,words:'这一次，我们一起出海！'}
  ];
}
export function changeRoll(roll,index,op){
  if(!roll[index])return index;
  if(op==='add'&&roll.length<limit){
    roll.splice(index+1,0,{...roll[index],words:''});
    return index+1;
  }
  if(op==='remove'&&roll.length>1){
    roll.splice(index,1);
    return Math.min(index,roll.length-1);
  }
  const to=index+(op==='prev'?-1:op==='next'?1:0);
  if(roll[to])[roll[index],roll[to]]=[roll[to],roll[index]];
  return roll[to]?to:index;
}
export function start(roll,index=roll.length){
  return roll.slice(0,index).reduce((t,s)=>t+s.seconds,0);
}
const clamp=(x,lo,hi)=>Math.max(lo,Math.min(hi,x));
export function at(roll,time){
  let index=0,t=clamp(time,0,start(roll));
  while(index<roll.length-1&&t>=roll[index].seconds)t-=roll[index++].seconds;
  return {index,progress:t/roll[index].seconds};
}
export function locate(shot,x,y){
  const margin=shot.motion===3?190:110;
  shot.x=clamp(Math.round(x),margin,size[0]-margin);
  shot.y=clamp(Math.round(y),256,size[1]-23);
}
export function pose(shot,p){
  const phase=p*shot.seconds*Math.PI*2,walk=shot.motion===3,dance=shot.motion===2;
  const left=shot.flip?-1:1;
  const nod=shot.motion===1?Math.sin(phase):0;
  const lift=dance?Math.abs(Math.sin(phase))*29:walk?Math.abs(Math.sin(phase*2))*8:0;
  return {
    x:shot.x+(walk?left*(2*p-1)*96:0),y:shot.y-lift,
    angle:dance ? .24*Math.sin(phase) : .1*nod,scaleX:left,scaleY:1-Math.abs(nod)*.11,lift
  };
}
export function caption(value){
  return Array.from(value.replace(/[\u0000-\u001f\u007f]/g,' ')).slice(0,20).join('');
}
