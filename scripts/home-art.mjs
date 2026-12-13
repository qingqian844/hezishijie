// Shared primitives for the shop, room tours and model-house illustrations.
const ink='#503039',white='#fffcef',dark='#322439',cream='#ffe8a2',green='#40953c',gold='#ffbb24';
const repeat=(n,fn)=>Array.from({length:n},(_,i)=>fn(i)).join('');
function grad(name,colors,radial=false){
  const tag=radial?'radialGradient':'linearGradient';
  return '<'+tag+' id="'+name+'" '+(radial?'cx=".37" cy=".18" r=".88"':'x1="0" y1="0" x2=".14" y2="1"')+'>'+
    colors.split(' ').map((s,i,a)=>'<stop offset="'+Math.round(100*i/(a.length-1))+'%" stop-color="#'+s+'"/>').join('')+'</'+tag+'>\n';
}
const swatches={
  lemon:'fff795 ffd52a f69c0b e97422',tangerine:'ffcc66 ff9e1b ff5d17 ad3920',ruby:'ffae94 ff554c f11921 a41434',
  rose:'ffdfde ff9cbb f6568d b83169',leaf:'e6fe84 94ed38 40b340 2e7b43',aqua:'d9ffff 51eae2 1ac8d5 206ea6',
  milk:'ffffff fff8de f5cfaa c58264',cocoa:'d48a5d 85423b 51273c 331733',stone:'ffffff d2d5df a6a9c1 777692',
  night:'605885 343151 25213e 191829',lilac:'fffcff eab2fe bd7bfb 7148bc',glass:'a2f4ff 44b5fa 3764c2 454495'
};
const url=name=>'url(#'+name+')';
const [yellow,orange,red,pink,lime,teal,vanilla,brown,silver,black,purple,blue]=Object.keys(swatches).map(url);
const attr=(color,stroke,weight)=>' fill="'+color+'" stroke="'+stroke+'" stroke-width="'+weight+'"';
const p=(d,f='none',s=ink,w=2.35)=>'<path d="'+d+'"'+attr(f,s,w)+'/>';
const e=(x,y,rx,ry,f,s='none',w=2.2)=>'<ellipse cx="'+x+'" cy="'+y+'" rx="'+rx+'" ry="'+ry+'"'+attr(f,s,w)+'/>';
const dot=(x,y,r,f,s,w)=>e(x,y,r,r,f,s,w);
const l=(d,s=ink,w=2.35)=>p(d,'none',s,w);
const rect=(x,y,width,height,r,f,s=ink,w=2.35)=>'<rect x="'+x+'" y="'+y+'" width="'+width+'" height="'+height+'" rx="'+r+'"'+attr(f,s,w)+'/>';
const group=(tr,body)=>'<g transform="'+tr+'">'+body+'</g>';
const at=(x,y,body,scale=1)=>group('translate('+x+' '+y+') scale('+scale+')',body);
const rot=(angle,x,y,body)=>group('rotate('+angle+' '+x+' '+y+')',body);
const mirror=body=>body+group('translate(120 0) scale(-1 1)',body);
const shine=(x,y,w=4)=>rot(-24,x,y,e(x,y,w,.56*w,'#ffffffca'));
const star=(x,y,r=1,color='#fff9cf')=>at(x,y,p('M0-12Q1-1 10 0Q1 1 0 12Q-1 1-10 0Q-1-1 0-12Z',color,'none'),r);
const stem=(d,outer='#356734',light='#82d332',size=6)=>l(d,outer,size+3.5)+l(d,light,size);
const leaf=(x,y,deg=0,s=1)=>at(x,y,rot(deg,0,0,p('M0 0Q-4-16 17-21Q22-1 0 0Z',lime,'#2f692b',2)+l('M0 0Q5-10 11-13','#32783d',1.6)),s);
const blossom=(x,y,scale=1,c='#fff6f0')=>at(x,y,repeat(6,i=>rot(i*60,0,0,e(0,-6,4.2,5.8,c,'#984932',1.1)))+dot(0,0,4.4,gold,'#b05e36',1.1),scale);
const fruit=(x,y,s=1)=>at(x,y,l('M0 1Q0-11 7-15','#643314',2)+dot(0,0,8,red,'#872527',1.8)+shine(-3,-3,2.6),s);
const shadow=(x,y,rx,ry)=>e(x,y,rx,ry,'#39172428');

export {ink,white,dark,cream,green,gold,repeat,grad,swatches,url,yellow,orange,red,pink,lime,teal,vanilla,brown,silver,
  black,purple,blue,p,e,dot,l,rect,group,at,rot,mirror,shine,star,stem,leaf,
  blossom,fruit,shadow};
