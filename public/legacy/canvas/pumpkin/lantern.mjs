import {faces,lamps,outline} from './outline.mjs?v=video-622';

const ns='http://www.w3.org/2000/svg';
export function mark(parent,tag,attrs,text){
  const node=document.createElementNS(ns,tag);
  for(const [name,value]of Object.entries(attrs))node.setAttribute(name,value);
  if(text!==undefined)node.textContent=text;
  if(parent)parent.append(node);
  return node;
}
const palette=[
  ['#fff6d4','#ffe460','#ff9c14'],
  ['#f1fff6','#67ffcd','#15afa8'],
  ['#fff2f4','#ffb9da','#ff5b99']
];
const star='M0-10 Q1-2 8 0Q1 1 0 10Q-1 1-8 0Q-1-2 0-10Z';
let sequence=0;
export function lantern(face,done,lamp,mini=false){
  const uid='lamp-'+(++sequence)+'-';
  const glow=palette[(lamp||1)-1];
  const svg=mark(null,'svg',{viewBox:'0 0 548 410',role:'img','aria-label':
    faces[face-1]+'南瓜'+(lamp?' · '+lamps[lamp-1]:' · 已刻 '+done+' 处'),class:mini?'sample':'carving'});
  const defs=mark(svg,'defs',{});
  const path=(d,fill,stroke='none',width=0,extra={})=>mark(svg,'path',{
    d,fill,stroke,'stroke-width':width,'stroke-linecap':'round','stroke-linejoin':'round',...extra
  });
  function gradient(name,colors,attrs={},radial=false){
    const el=mark(defs,radial?'radialGradient':'linearGradient',{id:uid+name,...attrs});
    colors.forEach(([offset,color,opacity=1])=>mark(el,'stop',{offset,'stop-color':color,'stop-opacity':opacity}));
    return 'url(#'+uid+name+')';
  }
  const rind=gradient('rind',[[0,'#ffe871'],[.29,'#ffb62a'],[.61,'#f77a11'],[.87,'#db4b10'],[1,'#9e2b18']],{cx:'.38',cy:'.2',r:'.89'},true);
  const edge=gradient('rim',[[0,'#ff9730'],[.5,'#ec580d'],[1,'#9c2815']],{x2:'.1',y2:'1'});
  const leaf=gradient('leaf',[[0,'#def479'],[.52,'#8fc63c'],[1,'#558530']],{x2:'.3',y2:'1'});
  const light=gradient('light',[[0,glow[0]],[.65,glow[1]],[1,glow[2]]],{cx:'.5',cy:'.47',r:'.62'},true);
  const halo=gradient('glow',[[0,glow[0],.65],[.56,glow[1],.5],[1,glow[2],0]],{},true);
  if(!mini){
    if(lamp)mark(svg,'ellipse',{cx:274,cy:210,rx:276,ry:216,fill:halo});
    for(const [x,y,s]of [[58,107,.9],[486,301,.85],[78,287,.66],[112,56,.62],[389,49,.93],[511,164,.53]])
      path(star,lamp?glow[0]:'#ffdea2','none',0,{transform:'translate('+x+' '+y+') scale('+s+')'});
    mark(svg,'ellipse',{cx:274,cy:366,rx:236,ry:31,fill:'#190e32',opacity:'.52'});
    mark(svg,'ellipse',{cx:272,cy:360,rx:211,ry:24,fill:'#32122e',opacity:'.91'});
  }
  // Tendril, stem and a pair of leaves behind the lobes.
  path('M298 102 Q344 50 402 87 C458 122 445 51 421 64 C404 72 429 88 430 75','none','#49213c',12);
  path('M298 102 Q344 50 402 87 C458 122 445 51 421 64 C404 72 429 88 430 75','none','#a8c43d',6);
  path('M220 110 C209 70 224 43 263 25 Q302 5 328 28 L319 53 Q272 44 297 111Z',leaf,'#582841',7);
  path('M250 97 Q232 37 291 31 M286 45Q263 53 273 89','none','#568329',6);
  path('M232 95 Q224 48 275 28','none','#edfa8c',5);
  path('M254 99 Q236 54 203 50 L194 59 Q165 38 126 66 Q128 96 159 102 L151 112 Q218 140 254 99Z',leaf,'#523145',6);
  path('M236 98 Q207 75 153 71 M210 84 L199 65 M187 79 L167 91','none','#618339',4);
  path('M215 94 C117 56 44 141 59 253 Q64 364 179 365 Q213 393 274 376 Q340 393 381 365 C504 363 529 167 436 110 Q388 73 334 94 Q274 64 215 94Z',edge,'#552134',8);
  path('M215 97 C95 76 54 266 148 344 Q185 376 225 356 Q172 213 233 103Z',rind,'#c34a13',4);
  path('M333 97 C453 76 494 266 400 344 Q363 376 323 356 Q376 213 315 103Z',rind,'#c34a13',4);
  path('M274 86 C170 58 101 223 173 336 Q199 378 263 372 Q326 382 369 339 C440 236 390 65 274 86Z',rind,'#ce5013',4);
  path('M278 87 C199 86 187 365 270 375 C356 388 362 87 278 87Z',rind,'#d75816',3);
  path('M78 211 Q86 135 132 118 M134 152 Q146 130 171 116 M226 114 Q243 96 262 95','none','#fff49a',10,{opacity:'.69'});
  path('M103 285 Q111 319 137 330 M446 296 Q429 331 410 335','none','#ffac38',6,{opacity:'.46'});
  path('M226 127 Q239 106 251 105','none','#fff3b0',6);
  for(const [x,y,r]of [[85,235,6],[119,163,4],[215,133,6],[377,120,4],[392,127,2],[446,250,5],[433,260,3],[142,302,4]])
    mark(svg,'circle',{cx:x,cy:y,r,fill:'#fffaba',opacity:'.5'});
  for(let part=0;part<done;part++){
    const p=outline(face,part),d='M'+p.map(pair=>pair.join(' ')).join('L')+'Z';
    if(lamp)path(d,'none',glow[1],24,{opacity:'.24'});
    path(d,'#7a300d','#ffb93d',12,{transform:'translate(0 3)'});
    path(d,lamp?light:'#412137',lamp?'#bc4416':'#97320f',7);
    path(d,'none',lamp?glow[0]:'#270f2c',2);
  }
  if(lamp&&!mini)for(const [x,y,s]of [[97,225,.85],[464,144,1.3],[393,355,.9],[288,60,.62],[56,246,.61]])
    path(star,glow[0],'none',0,{transform:'translate('+x+' '+y+') scale('+s+')'});
  return svg;
}
