/**
 * 手绘商城第 04、06、07、08 页装备、公民打造盒帽、职业帽、新年帽、密语行动装备及第 02 页两辆车的转向图。
 * 运行：node scripts/draw-video-wear.mjs [--check]
 * 无外部下载、渲染器或原图依赖；单位为角色原生 53px 框的像素。
 * 每幅帽子局部 (0,0) 为前额接触点。图集顺序 S SE E NE N；
 * 西侧三个方向使用同一幅图的镜像，不镜像身体或表情层。
 */
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';

const root=fileURLToPath(new URL('../public/legacy/',import.meta.url));
const out=resolve(root,'assets/wear/video'),checking=process.argv.includes('--check');
if(!checking)mkdirSync(out,{recursive:true});
const sizes={},written=new Set();
function save(file,svg){
  if(written.has(file))throw Error('duplicate: '+file);
  written.add(file);
  if(checking){if(readFileSync(file,'utf8')!==svg)throw Error('out of date: '+file);}
  else writeFileSync(file,svg);
}

const ink='#482428',gold='#ffcf22',white='#fffdf7',blue='#207be7',red='#f13123',pink='#ff517f',leaf='#64bd24',sky='#72dcff',black='#272235';
const p=(d,f='none',s=ink,w=1.25)=>'<path d="'+d+'" fill="'+f+'" stroke="'+s+'" stroke-width="'+w+'"/>';
const l=(d,s=ink,w=1.3)=>p(d,'none',s,w);
const e=(x,y,a,b,f,s=ink,w=1.2)=>'<ellipse cx="'+x+'" cy="'+y+'" rx="'+a+'" ry="'+b+'" fill="'+f+'" stroke="'+s+'" stroke-width="'+w+'"/>';
const c=(x,y,r,f,s=ink,w=1.15)=>e(x,y,r,r,f,s,w);
const g=(transform,body)=>'<g transform="'+transform+'">'+body+'</g>';
const at=(x,y,body,scale=1)=>g('translate('+x+' '+y+') scale('+scale+')',body);
const pair=body=>body+g('scale(-1 1)',body);
const times=(n,make)=>Array.from({length:n},(_,i)=>make(i)).join('');
const glint=(x,y,r=1.6)=>c(x,y,r,'#fff','none');
const groups={
  pinkCloth:['#ff9287','#ff354e','#be1631'],
  red:['#ff9667','#fc382c','#b3151b'],leaf:['#eaff71','#8fd334','#329543'],blue:['#88fcff','#299ff7','#1450b8'],
  gold:['#fff897','#ffcf1b','#ed8726'],pink:['#fff0fb','#ff84ac','#da2d63'],wood:['#fff3c7','#ffc078','#b8793c'],
  frost:['#fff','#eaf5ff','#9cc6dd'],ink:['#65616b','#393542','#140f27'],tire:['#545362','#272637','#080813'],
  grape:['#dfb8ff','#ce42ea','#782494'],flame:['#fff241','#ff8c20','#fa2920'],teal:['#abfff0','#23d4c3','#107473'],
  violet:['#a8a4ff','#4555e3','#322f97'],plum:['#a85b5f','#643449','#330b29'],sea:['#e3ffff','#6ae8ff','#4184eb'],
  chrome:['#fff','#dddde9','#736b86'],glass:['#bbe4ff','#5179cd','#232c6e']
};
const gradient=name=>'url(#'+name+')';
function svg(name,width,height,body){
  const defs=Object.entries(groups).filter(([id])=>body.includes(gradient(id))).map(([id,[a,b,c]])=>
    '    <linearGradient id="'+id+'" x1="0" y1="0" x2=".18" y2="1"><stop stop-color="'+a+'"/><stop offset=".48" stop-color="'+b+'"/><stop offset="1" stop-color="'+c+'"/></linearGradient>').join('\n');
  return '<svg xmlns="http://www.w3.org/2000/svg" width="'+width+'" height="'+height+'" viewBox="0 0 '+width+' '+height+'" stroke-linejoin="round" stroke-linecap="round">\n  <title>'+name+'</title>\n  <defs>\n'+defs+'\n  </defs>\n  '+body+'\n</svg>\n';
}
function hat(id,name,width,up,down,make){
  const h=up+down;
  sizes[id]=[width,h,up];
  let cells='';
  for(let i=0;i<5;i++){
    // No unpainted gap between cells needed: the viewBox itself clips the output.
    cells+='\n  <svg x="'+(width*i)+'" y="0" width="'+width+'" height="'+h+'" viewBox="'+(-width/2)+' '+(-up)+' '+width+' '+h+'" overflow="hidden">';
    cells+='\n    '+make(i,i===0?0:i===1?8:i===2?16:i===3?22:0,i>=3)+'\n  </svg>';
  }
  save(resolve(out,id+'.svg'),svg(name,width*5,h,cells.trimStart()));
}
function card(id,name,body){
  save(resolve(out,id+'.svg'),svg(name,84,76,at(42,38,body)));
}
function gem(x,y,r,color=gold){return at(x,y,c(0,0,r,color)+glint(-r*.3,-r*.35,r*.28));}
function heart(x,y,size,color=pink){
  return at(x,y,p('M0 7C-15 -2 -5 -11 0 -5C5 -11 15 -2 0 7Z',color)+glint(-3.8,-3,1.2),size);
}
const eye=(x,y,r=2.6)=>c(x,y,r,'#27192b',ink,.8)+glint(x-.7,y-1,r*.34);
function bow(x,y,scale=1,f=red){
  return at(x,y,pair(p('M1 0Q14 -12 11 -1Q13 9 2 3Z',f)+l('M3 1L7 -1'))+gem(0,0,3,f),scale);
}
const wool=(x,y,r,f=white)=>at(x,y,p('M-5 -4Q-5 -9 0 -7Q5 -9 5 -4Q10 -1 6 3Q6 8 1 7Q-3 10 -5 5Q-10 4 -7 -1Q-10 -5 -5 -4Z',f,'#623d3d',1)+glint(0,-4),r/8);
const leafPair=(x,y,r=1)=>at(x,y,pair(p('M0 2Q1 -12 14 -7Q12 3 0 2Z',gradient('leaf'))+l('M2 0L10 -6','#507216')),r);
const rear=(i,fill,stroke=ink)=>p(i===3?'M-28 -6Q-22 -25 1 -24Q23 -23 27 -8L25 18Q16 27 -14 23Q-28 19 -28 -6Z':'M-26 -8Q-25 -24 0 -24Q26 -24 26 -6L24 19Q17 26 -18 24Q-27 23 -26 -8Z',fill,stroke);
function cap(i,color,border=ink){
  const b=i===0?-1:i===1?1:i===2?-1:0;
  return p('M-28 2Q-28 -15 -16 -23Q-5 -30 11 -26Q26 -22 28 -4L27 '+b+'Q4 '+(b+4)+' -28 2Z',color,border)+
    l(i>=3?'M-1 -26Q4 -18 0 2':'M-21 -6Q-22 -17 -8 -22',i>=3?border:white,1.6);
}
function side(i,fill,stroke=ink){
  return i===1?p('M-28 -5L-28 14Q-25 26 -16 22L-12 -4Z',fill,stroke):
    i===2?p('M-27 -5L-26 21Q-22 28 -3 24Q2 22 3 -4Z',fill,stroke):'';
}
// 01 · 换场景奖励，02 · 12:21 背包。斑点、开口和缝线跟随转身。
hat('rookie','新手专属盒帽',62,31,30,(i,x,back)=>{
  const seam='#891735',cloth=gradient('pinkCloth');
  const shape='M-26 -11Q-26 -26 -10 -27H10Q26 -26 26 -10L27 16Q27 21 22 22L19 13Q18 10 13 10H-13Q-18 10 -20 14L-22 22Q-27 20 -27 15Z';
  let body=(back?rear(i,cloth,seam):side(i,cloth,seam))+p(shape,cloth,'#62162c',1.65);
  for(let y=-20,j=0;y<=(back?17:7);y+=8,j++){
    for(let a=-28;a<=27;a+=12){
      const u=a+(j%2?5:0)+((i*7)%11);
      if(Math.abs(u)<=(j?23:18))body+=c(u,y,1.72,j%2?'#fff8b2':'#fff4e7','none');
    }
  }
  if(back)body+=l(i===4?'M0 -24V20':'M-14 -21Q-18 -12 -15 18',seam,1);
  else body+=g('translate('+x/2+' 0)',l('M-21 11Q-20 6 -13 6H12Q19 6 20 11',seam,1));
  return body+l('M-22 -10Q-22 -22 -11 -23H5','#ffb29a',2);
});

// 02 · 19:13. The inventory icon shows the entire roll. The wearable
// is a shorter, tilted wrap with a loose sheet along one side of the face.
hat('10277','卫生纸',78,41,28,(i,x,back)=>{
  const wrap='#fffaf5',line='#674951',crease='#b6949e';
  const tilt=[15,9,-2,-8,-13][i],edge=[-15,-7,8,19,9][i];
  let body=p('M-29 -24Q-30 -36 0 -36Q30 -36 29 -24L29 2Q8 10 -18 7L-27 9Z',wrap,line,1.65)+
    p('M22 -22Q27 -22 28 -25L28 2L21 4Z','#e5d6de','none')+
    l('M-25 -20L-25 2','#fff',3);
  if(back)body+=p('M-28 -11L28 -10L28 11Q14 17 -12 13L-28 9Z',wrap,line)+l('M-23 -13Q-15 -10 12 -12',crease,.7);
  const loose='M-29 -24L'+edge+' -19L'+(edge+1)+' 13L'+(edge-3)+' 11L'+(edge-5)+' 13L'+(edge-10)+' 10L-26 12L-29 10Z';
  body+=p(loose,wrap,line,1.2)+times(4,j=>l('M'+(edge-1)+' '+(-15+j*7)+'v3.4',crease,1.4));
  body+=e(0,-26,29,10,'#eadfe4',line,1.6)+e(.5,-26,25.5,7.8,'#faf3f0','#d5c1ca',1)+
    e(-1,-26,12,4.6,'#b59c86',line,1.5)+l('M-12 -25Q-9 -31 8 -27','#806047',2)+l('M-24 -28Q-21 -31 -13 -32','#fff',2.2);
  return g('rotate('+tilt+')',body);
});

hat('10276','黑墨水',68,51,21,(i,x,back)=>{
  const glass='#1b2c49',rim='#271724',shine=[-21,-13,4,13,20][i];
  let body=p('M-30 5L-26 -13Q-25 -19 -14 -22L-13 -29H13L14 -22Q25 -19 26 -13L30 6Q29 11 0 11Q-31 11 -30 5Z',gradient('glass'),rim,2)+
    p('M-27 5L-23 -11Q-22 -14 -14 -15H15Q22 -15 23 -10L27 5Q21 8 -8 8Q-20 9 -27 5Z','#0b102d','#152747')+
    l('M-22 -15Q-7 -22 23 -14','#5179ad',2.1)+l('M-16 -16Q-10 -19 11 -17','#b2daf4',1.4)+
    e(shine,-12,3.8,3.3,'#bbdcff','none')+l('M'+shine+' -5v8','#364878',3.4);
  if(back)body+=l('M-23 -7V2M23 -7V2',glass,2.4);
  body+=p('M-14 -24V-35H14V-24Q0 -21 -14 -24Z','#de751b')+
    p('M-19 -42Q-14 -46 0 -46Q16 -46 19 -42V-29Q15 -25 -12 -26Q-19 -27 -19 -29Z',gradient('gold'),rim,1.8)+
    times(9,j=>l('M'+(-16+j*4)+' -39v10','#b66112',1.55))+
    e(0,-42,19,5,'#ffe775',rim,1.4)+l('M-15 -42Q-9 -45 2 -44','#fff6a8',2.5);
  return body;
});

// Red rabbit hood, paper sack and gas mask keep openings in front, with
// closed fabric, folded seams or head straps on the reverse.
hat('10278','红兔兔',96,55,37,(i,x,back)=>{
  const fur=gradient('red'),border='#731533';
  const ear=p('M6 -16Q14 -66 36 -42Q56 -17 38 -16Q31 -15 23 -31L17 -10Z',fur,border,2)+
    p('M28 -24Q32 -36 43 -33Q51 -14 38 -16Q33 -17 28 -24Z',gradient('gold'),border)+
    p('M11 -16Q15 -35 20 -34L19 -14Z','#ffe27a',border)+l('M14 -39Q20 -49 28 -45','#ff9090',1.8);
  let body=i===2?g('translate(-7 1) scale(.78 .91)',ear)+g('translate(5 -2) scale(-.78 1)',ear):
    g('translate('+(i===1?-5:i===3?3:0)+' 0) scale(.93 1)',pair(ear));
  body+=p('M-31 8Q-32 -20 0 -22Q32 -21 31 10L28 21Q26 29 15 30L20 12Q19 0 10 0H-10Q-21 0 -21 13L-17 29Q-31 28 -31 8Z',fur,border,2);
  if(back)body+=p('M-29 2Q-21 -18 0 -18Q24 -18 29 2V20Q27 33 -1 30Q-28 31 -29 21Z',fur,border,1.3)+
    l(i===4?'M0 -19Q-4 12 0 28':'M-13 -17Q-16 3 -14 27','#af142d',1.5);
  else body+=side(i,fur,border)+l('M-22 17Q-25 -3 0 -4Q23 -4 22 17',border,2)+at(x,30,bow(0,0,1.07,red));
  return body+l('M-23 -9Q-17 -16 -7 -17','#ff9797',2.4);
});

hat('10310','牛皮纸帽',68,35,35,(i,x,back)=>{
  const bag=gradient('wood'),edge='#6b330f';
  const right=[23,27,30,25,23][i],left=[-26,-13,9,-20,-26][i];
  const face='M'+left+' -21H'+right+'L'+right+' 29L'+(right-4)+' 26l-5 4 -5 -4 -5 4 -5 -4 -5 4 -5 -4 -5 4 -5 -4 -5 4L-28 26V-20Z';
  let body=p('M-28 -21L-20 -31L25 -30L'+right+' -22Z','#ffd482',edge,1.6);
  // Cut real holes, not painted-on eyes. In three-quarter view the box's
  // face is offset to the right, while the paper's crease moves to the left.
  let holes='';
  if(!back){
    const windowAt=(x,rx,y=17)=>'M'+(x-rx)+' '+y+'a'+rx+' 7 0 1 0 '+rx*2+' 0a'+rx+' 7 0 1 0 -'+rx*2+' 0Z';
    // In profile, both native pupils sit on the same sloping facet. The
    // curved slot also leaves room for the compressed and extended walk poses.
    holes=i===0?windowAt(-12,7)+windowAt(12,7):i===1?windowAt(0,6.5,19)+windowAt(16,6,17):
      'M12 20C12 13 16 7 21 7Q25 7 24 12C23 18 19 24 15 24Q12 24 12 20Z';
  }
  body+=p(face+holes,bag,edge,1.8).replace('<path ','<path fill-rule="evenodd" ')+
    l('M-25 -19L'+(right-2)+' -19','#ffdb88',2);
  if(i===1||i===2)body+=p('M-28 -21L'+left+' -20V27L-25 29L-28 25Z','#a8652d',edge)+l('M-26 -20L-21 -10L'+(left-1)+' -20M-21 -10L-22 25','#7a411b');
  if(back)body+=l(i===3?'M8 -21V27M12 -21V26':'M-9 -21V26M-6 -21V28','#92501f',1.2);
  if(i===0||i===4)body+=p('M23 -21L25 -30L29 -24V26L23 29Z','#ab6625',edge);
  return body;
});

hat('10311','防毒面具',86,34,37,(i,x,back)=>{
  const rim='#171b2d',steel=gradient('chrome'),navy=gradient('sea');
  const filter=at(-28,22,g('rotate(-21)',p('M-9 -8Q0 -12 9 -8V10Q0 13 -9 10Z','#7a805d',rim,2)+
    e(0,-8,9,3,'#c2c8a0',rim)+times(4,j=>l('M'+(-6+4*j)+' -5v12','#444e3f',1.8))));
  let body=pair(p('M10 -19V-29Q14 -32 18 -29V-20Z','#324b71',rim))+
    p('M-31 17V-12Q-31 -22 -19 -22H18Q31 -22 31 -10V19L22 31H-22Z M-21 24Q-24 21 -24 8V-6Q-24 -11 -18 -11H18Q24 -11 24 -5V8Q24 25 17 25Z',navy,rim,2).replace('<path ','<path fill-rule="evenodd" ')+
    l('M-24 18V-4Q-24 -11 -18 -11H18Q24 -11 24 -5V18','#f9e396',3.5);
  if(back)body+=p('M-28 -8H28V20L22 29H-22L-28 20Z','#283e5a',rim)+
    l('M-30 -12L19 28M29 -12L-19 28','#121b32',5)+at(i===4?0:-7,8,p('M-6 -4H6V4H-6Z',steel,rim));
  else body+=side(i,'#183855',rim)+l('M-20 -6H-7','#ecffff',1.9)+
    at(x,27,p('M-9 0L-5 -6H4L10 0V7H-9Z',steel,rim,2)+l('M-4 1H5','#555f72',2));
  return body+(i===2?filter:pair(filter));
});

// 12:05, 12:11. Face opening stays clear of the native eyes.
hat('10168','铅笔帽',66,56,36,(i,x,back)=>{
  let body=back?rear(i,gradient('leaf')):side(i,gradient('leaf'))+
    p('M-27 -9L-26 28Q-22 32 -19 31L-18 9Q0 6 19 9L19 31Q25 32 26 27L27 -9Z',gradient('leaf'));
  body+=p('M-27 -18L-27 9L27 9V-18Z',gradient('leaf'))+
    p('M-27 -3L20 -20L27 -17V-10L-22 8L-27 8Z','#30a85a','#226339',.9)+
    p('M-27 -17L-7 -47Q-1 -55 7 -47L27 -17Q21 -10 16 -15Q11 -7 3 -14Q-4 -6 -10 -14Q-19 -8 -27 -17Z',gradient('wood'))+
    p('M-9 -43Q0 -60 9 -43Q0 -36 -9 -43Z','#513323')+
    l('M-16 -20L-6 -38M4 -20L2 -37M17 -20L7 -37','#d79057',1);
  body+=l('M-23 -6L-23 -13','#e1ff88',2);
  if(i===1||i===3)body+=l('M-16 -14L-14 3M19 -14L18 3','#226831',1.3);
  if(i===2||i===4)body+=l('M-7 -13L-5 3M12 -13L11 2','#286238',1.4);
  if(back)body+=p('M-26 15Q0 19 26 15L25 30H-25Z',gradient('leaf'));
  return body+p('M-26 28Q1 32 26 28L24 32Q-2 36 -24 32Z',gradient('gold'));
});
hat('10053','忍者',76,31,32,(i,x,back)=>{
  const tie=i===0||i===1?24:-23;
  const knot=at(tie,4,g(tie>0?'scale(.78)':'scale(-.78 .78)',p('M-5 -5Q6 -5 16 6L10 6L11 11Q1 10 -5 -5Z',gradient('ink'))+l('M5 4L10 8',red,2)));
  let out=knot+p('M-28 10L-29 -5L-22 -23Q-21 -26 -16 -26H17Q21 -26 23 -22L29 -6V10Z',gradient('ink'),'#1c1725')+
    p('M-28 -6Q0 -3 28 -6L27 10L-28 11Z','#26232d','#14111d')+
    l('M-23 -8Q-6 -6 6 -7','#8a8187',1.6)+l('M-21 -20L-25 -11','#817d83');
  if(back)return out+p('M-28 9H28L25 24Q3 29 -23 25Z',gradient('ink'),'#1c1421')+
    at(i===3?-7:0,8,bow(0,0,.72,'#36313e')+l('M-3 2L-10 12M2 3L4 15','#39303b',4));
  return out+side(i,'#27212e')+p('M-27 8L-24 28Q0 31 24 28L27 8L24 10L22 24Q-2 26 -21 24L-23 10Z',gradient('ink'),'#18131d')+
    l('M-21 27Q0 29 17 27','#605866')+l('M'+(x-13)+' 8L'+(x+5)+' 8','#473c49');
});
hat('10051','鲜虾鱼板面',88,51,27,(i,x,back)=>{
  const sticks=at(i===4?12:i===2?0:-11,-20,g('rotate('+(i>2?31:-42)+')',pair(p('M-1 6L1 -26H3L2 6Z',gradient('wood')))));
  let ramen=sticks+e(0,-18,28,11,'#ffeed0')+e(0,-17,24,8,'#9d4b17');
  for(let a=0;a<6;a++)ramen+=l('M-19 '+(-21+a*2)+'q7 -4 13 0t14 0t10 -2',gold,1.3);
  ramen+=at(i===4?-17:15,-26,g('rotate(13)',p('M-5 7V-8H7V7Z','#24613f')+l('M-2 -6L-2 3M2 -7L2 3','#539552')))+
    at(x/3-6,-19,c(0,0,7,white)+l('M0 0C4 -3 4 5 -2 4C-10 2 -4 -8 3 -5',pink,2))+
    at(x-1,-26,p('M-6 5Q-10 -6 -2 -8Q7 -10 9 0L13 -5L15 2L10 5Q2 1 1 -2Q-3 -2 -2 6Z',gradient('flame'))+l('M-4 -7L-1 -3M1 -7L4 -4',white));
  return (back?rear(i,gradient('frost')):side(i,gradient('frost')))+
    p('M-28 -19Q-23 -5 0 -8Q23 -5 28 -19L27 16Q26 24 20 24L19 1Q0 -3 -19 1L-20 24Q-27 25 -28 12Z',gradient('frost'))+
    ramen+l('M-26 -13Q0 3 26 -13','#d4222b',2.4)+g('translate('+((x-1)/2)+' -6)',p('M-4 -3H4V3H-4Z',red)+l('M-2 1L2 -2',gold));
});
hat('10206','清凉一夏',90,58,49,(i,x,back)=>{
  // 帽顶的冰淇淋、樱桃、呼吸管、水镜及脚蹼，第二集 12:24。
  const fin=at(back?5:0,0,p('M-6 28Q-1 32 6 28L10 46Q1 43 -10 46Z',gradient('violet'),'#2c2354')+l('M-6 42L0 37L6 42',sky,2));
  let base=fin+(back?rear(i,gradient('teal'),'#2a718a'):side(i,gradient('sea'),'#273578'))+
    at(i===4?32:-32,-19,g('rotate('+(i===4?15:-15)+')',l('M0 13V-19','#402d85',6)+l('M0 13V-19',blue,3)+c(0,-20,3,sky,'#1943ae')))+
    pair(e(28,-1,7,12,gradient('teal'),'#23567a')+l('M24 8Q28 12 33 9',pink,3))+
    cap(i,gradient('sea'),'#207999')+
    p('M-25 -18Q-24 -31 -14 -30C-5 -42 14 -29 14 -48Q29 -29 23 -15Q14 -11 7 -17Q2 -8 -8 -16Q-20 -9 -25 -18Z',gradient('gold'),'#b44c2b')+
    at(x*.4,-35,c(0,-3,6,gradient('pink'))+l('M0 -7Q-2 -15 -8 -16','#824238',1.7)+glint(-2,-6))+
    l('M-21 -12Q-15 -18 -9 -12T4 -12T19 -12',pink,3)+l('M-21 -7Q-15 -13 -9 -7T4 -7T19 -7',white,2);
  if(back)return base+l('M-24 9Q-5 15 25 8','#57339b',5)+l('M-24 9Q-5 15 25 8',pink,2.5)+at(i===4?-2:-12,10,p('M-5 -2H5V3H-5Z',white));
  const snorkel=p('M-23 10Q-21 -4 -7 0L8 0Q23 -3 23 8Q24 17 16 19Q6 20 3 14Q0 11 -4 15Q-19 24 -23 10Z',gradient('sea'),'#422c99',3)+l('M-16 8Q-12 3 -6 5M6 4L14 5',white,2);
  return base+l('M-27 5Q5 9 27 5',pink,3)+at(x*.85,1,g('scale('+(i===2 ? .59 : i===1 ? .91 : 1)+' 1)',snorkel));
});


// 11:47, page 04
hat('10161','冰凉西瓜',78,49,36,(i,x,back)=>{
  const dark='#145934';
  const border='M-34 -8Q-34 -37 -3 -39Q30 -40 34 -11Q38 13 22 29';
  let body=back?rear(i,'#52b360',dark):side(i,gradient('leaf'),dark);
  body+=p(border+'L20 5Q-2 3 -20 5L-22 29Q-34 23 -34 -8Z',gradient('leaf'),dark,2)+
    p('M-3 -37Q-7 -50 5 -46Q12 -41 6 -40Q-1 -47 2 -36Z',leaf,dark);
  for(const a of [-24,-12,0,12,24]){
    const k=a+[-2,4,2,-3,0][i];
    body+=p('M0 -38Q'+k+' -33 '+(k*1.1)+' -22L'+(k-1)+' -19L'+(k+1)+' -13L'+(k-2)+' 1L'+(k+1)+' 1L'+(k+5)+' -12L'+(k+1)+' -18L'+(k+5)+' -22Q'+(k+4)+' -34 0 -38Z','#298943',dark,.5);
  }
  body+=l('M-24 -25L-15 -30','#ecffa2',2);
  if(!back)body+=p('M-32 11Q-28 22 -24 28L24 28L33 8Q30 32 16 33L-18 33Q-30 32 -32 11Z','#35a344',dark)+l('M-16 31H11','#baf575',1.4);
  else body+=l(i===3?'M-9 2L-7 17M8 3L12 18':'M-16 1L-13 18M-4 1L-4 19M11 1L9 17','#288241',3);
  return body;
});
hat('10160','冰凉企鹅',82,56,23,(i,x,back)=>{
  let body=p('M-28 1Q-32 -25 -11 -36L-17 -46L-4 -42L-8 -52Q30 -36 26 -10L29 5Q-1 14 -28 1Z',gradient('ink'),black,1.8)+
    pair(p('M25 -6Q34 8 38 12Q39 18 26 12L21 5Z','#28242c'))+l('M-25 -10Q-24 -22 -16 -27','#74757d',2);
  if(back)return body+p('M-28 1Q0 6 28 1Q27 22 2 18Q-20 22 -28 1Z','#25242e')+l(i===3?'M-26 3L-9 6':'M-14 7Q0 3 15 7','#534f61',2);
  const face=(dx)=>e(dx,1,10,10.9,white,black)+eye(dx+1,4,3.2);
  return body+at(x*.85,-1,g('scale('+(i===0?1:i===1?.89:.57)+' 1)',face(-11)+face(11)+
    p('M-7 10Q-5 3 0 4Q6 4 9 9Q0 15 -7 10Z',gradient('gold'),'#8d4618')+l('M-4 8L0 7',white)));
});
function crown(x,y,r=1){
  return at(x,y,p('M-12 6L-15 -7L-8 -2L-2 -10L5 -2L14 -8L11 6Z',gradient('gold'),'#812c19',1.6)+
    pair(gem(13,-8,2.2,red))+l('M-11 3H10','#ffe67e',2)+gem(-1,-3,3.5,gradient('pink'))+gem(-2,-11,2.4,sky),r);
}
function armorEyes(x,y,s=1){
  return at(x,y,pair(e(12,0,6,7,white,'#722611')+eye(10,1)+l('M5 -3Q13 -9 19 -6',ink,2)),s);
}
hat('10252','狮子座',94,57,31,(i,x,back)=>{
  const border='#862839',mane=p('M-30 17L-43 12L-36 0L-45 -8L-32 -14L-38 -28L-21 -27L-19 -42L-7 -36L1 -52L11 -35L24 -42L25 -27L42 -29L35 -13L45 -5L35 3L41 13L29 18L22 9L20 -4L-19 -4L-20 10Z',gradient('flame'),border,2);
  let out=mane+pair(p('M22 5L30 8L28 25L20 27Z',gradient('gold'))+c(24,22,4,'#973427')+c(22,-21,9,gradient('gold'))+c(22,-21,5,red));
  if(back)return out+rear(i,gradient('gold'))+at(i===3?-7:1,-8,p('M-14 4Q8 -20 15 -3Q18 10 2 10Q-7 9 -1 2Q7 -4 5 2',gold,border,2.6));
  const lion=e(0,-15,27,18,gradient('gold'),border,2)+armorEyes(0,-13,.9)+
    pair(e(6,-4,7,5,'#ffdea2'))+p('M-6 -7Q-1 -12 6 -7L0 -2Z',ink)+
    p('M-22 0H23L21 8Q-1 12 -22 8Z','#85203c')+times(6,n=>at(-17.5+n*7,2,p('M-3 -1H3L0 7Z',white)))+
    crown(1,-30,.85);
  return out+at(x*.72,-1,g('scale('+(1-i*.14)+' 1)',lion));
});
hat('10246','巨蟹座',106,50,36,(i,x,back)=>{
  const teal='#157978',claw=p('M-6 12Q-18 -2 -10 -11L0 -4L4 -15Q17 -7 11 4Q7 13 -6 12Z',gradient('red'),teal,2)+l('M-10 -5L-9 1',white,1.7);
  let body=pair(l('M16 0L27 -2L36 -13','#226e66',8)+l('M16 0L27 -2L36 -13','#e84336',5)+
   at(37,-15,g('rotate(18)',claw))+
   times(3,k=>at(k*2,-2+k*6,p('M19 0Q29 -3 34 6L23 3L19 7Z','#e93628',teal,1.6))));
  body+=back?rear(i,gradient('red'),teal):side(i,gradient('red'),teal);
  body+=p('M-27 6Q-36 -27 -9 -31H10Q33 -27 28 4L19 6Q0 1 -27 6Z',gradient('red'),teal,2);
  if(back)return body+p('M-18 -11Q0 -26 18 -11Q-2 9 -18 -11Z','#ff9972','#ad2f36')+at(i===4?0:-5,-8,pair(c(6,0,3,gold))+l('M-10 4L10 -4',gold,2));
  const eyes=pair(c(12,-29,12,'#40d4d9',teal,1.5)+c(12,-29,9,white)+eye(12,-28,6)+glint(12,-33,2));
  return body+at(x*.56,0,g('scale('+(1-.09*i)+' 1)',eyes+l('M-8 -11Q0 -4 8 -11','#542727',2)+pair(e(14,-12,4,2,'#ff9b98','none'))))+
    pair(p('M19 3L25 2L24 31L20 30Z','#d73d30',teal))+
    p('M-24 29L24 29L22 34H-22Z','#198b6a',teal)+times(4,j=>c(-15+10*j,31,1.7,gold,teal));
});
hat('10259','处女座',96,57,29,(i,x,back)=>{
  const hair=gradient('leaf'),outline='#455823';
  const curl=p('M-2 -22Q16 -19 12 4Q5 15 13 19Q3 26 -1 14Q-6 31 -14 21Q-4 20 -8 11Q-11 -11 -2 -22Z',hair,outline,1.6)+l('M4 -14C13 -5 -4 6 7 16M-2 -7Q-6 3 -3 8','#52822f');
  let body=pair(at(31,-2,curl))+cap(i,hair,outline)+(back?rear(i,hair,outline):side(i,hair,outline));
  body+=p('M-31 -8Q-35 -37 -11 -36L-17 -49L-3 -39Q26 -46 29 -15L27 0L22 -5Q21 2 10 -1L-1 -10L3 0Q-12 -1 -18 -10L-15 0Q-28 3 -31 -8Z',hair,outline,1.7)+l('M-25 -23Q-18 -31 -9 -29M-20 -18L-15 -22','#e8ff7b',2);
  if(back)body+=times(3,k=>at(-17+k*16,0,l('M-3 -17Q-9 1 -3 17','#498431',1.6)));
  const ornament=at(i===3?-18:i===4?-24:24,-26,g('rotate(18)',e(0,0,9,13,'#372b37')+e(0,5,4,6,'#81938a')+gem(-2,-1,3,red)+pair(e(6,12,3,5,gradient('gold')))));
  return body+ornament+at([-9,0,10,9,-6][i],-29,g('rotate(28)',times(7,k=>at(-12+k*4,0,g('rotate(-20)',e(1,k%2?-2:2,3,5,gradient('gold'),'#92601c',.75))))));
});
for(const [id,name,princess] of [['10245','酷酷王子',false],['10244','贝贝公主',true]]){
  hat(id,name,100,59,29,(i,x,back)=>{
    const hair=princess?gradient('red'):gradient('blue'),outline=princess?'#812430':'#184c8b';
    const strands=princess?p('M22 -24Q54 -17 36 0Q26 4 40 13Q51 28 28 23Q16 18 24 -9Z',hair,outline,1.8)+l('M29 -17Q43 -9 31 -3Q23 7 33 12',outline,1.3)+heart(33,13,.71,gold):
      p('M17 -24L29 -43L29 -29L37 -34L34 -22L41 -28L39 -17L47 -17L41 -8L46 -4L37 0L41 8L31 5L32 16L21 10Z',hair,outline,1.7);
    let out=pair(strands)+(back?rear(i,hair,outline):side(i,hair,outline))+
      p('M-30 -6Q-34 -36 0 -37Q37 -34 31 1L22 -4L22 3L8 -7L11 4Q-9 0 -16 -12L-16 1L-28 -3L-30 7Z',hair,outline,1.8)+
      l('M-25 -18Q-20 -26 -10 -26M-10 -18Q-6 -12 1 -10',princess?'#ffa999':sky,2.3);
    out+=at((back?-1:1)*x*.41,-29,crown(0,-4,1.48)+gem(0,1,4.6,princess?sky:red));
    if(back)out+=l(i===3?'M-6 -4Q10 14 19 15M-13 -3Q-16 15 -8 17':'M0 -5Q-5 9 -16 17M10 -3Q5 12 17 16',outline,1.7);
    return out;
  });
}


// 11:53, page 06.
hat('10017','红仔仔',88,39,23,(i,x,back)=>{
  const shell=p('M-29 -6Q-27 -29 -5 -32Q24 -34 29 -6L29 2Q0 6 -28 1Z',gradient('red'),'#8a240a',1.9);
  const charm=p('M-3 0Q0 -4 3 -1L4 23H-4Z',red,'#723121')+times(3,k=>p('M-5 '+(1+k*9)+'h10v4h-10Z',gold,'#ab6116',.7))+l('M0 2V23',gold,1.5);
  return shell+times(3,k=>at((i%2)*4,-1,l('M-6 -31Q'+(k*18-25)+' -24 '+(k*19-21)+' -2','#ad1817')))+
    l('M-23 -10Q-21 -17 -15 -19','#ffb289',2)+gem(-1,-32,3,red)+
    p('M-29 -6Q-3 -2 29 -6Q33 -3 29 5Q-2 10 -29 5Q-32 2 -29 -6Z',gradient('frost'))+
    at([34,24,0,-27,-35][i],-11,g('rotate('+(back?4:-4)+')',charm));
});
hat('10016','黑妞妞',97,37,28,(i,x,back)=>{
  const hair=gradient('ink');
  const buns=pair(gem(30,-19,14,hair)+l('M22 -24L28 -28','#877075',2)+l('M23 -12L16 -20',red,3)+
    at(27,4,g('rotate(-4)',times(3,k=>e(0,6*k-9,5.4,6,hair))+bow(0,8,.6,red)+p('M-4 9L-7 19Q3 18 5 12Z',black))));
  return (back?rear(i,hair):side(i,hair))+buns+cap(i,hair)+
    p('M-28 -8Q-18 -26 0 -23Q23 -25 28 -7L22 0L18 -5L13 2Q2 -2 2 -10L-3 -1L-10 -4L-21 0Z',hair)+
    at(back?-30:30,-10,bow(0,0,.66,red)+times(3,k=>gem(3,4+k*6,3.5,k===1?gold:red)))+
    l('M'+(-20+x*.5)+' -14L'+(-15+x*.5)+' -18M'+(-11+x*.5)+' -21L'+(x*.5)+' -22','#827181',2);
});
hat('10076','龙王帽',96,55,21,(i,x,back)=>{
  const main='#167667',outline='#1a3539';
  let base=pair(p('M18 3L22 -30L30 -33L29 -21L37 -25L35 -10L44 -13L37 -2L40 3L29 12Z',gradient('leaf'),outline,1.6)+
    p('M8 -29Q24 -29 24 -49L30 -41Q33 -31 23 -25L30 -24Q24 -12 12 -19Z',gradient('gold'),outline,1.5)+
    e(33,7,3,10,gradient('grape'))+gem(34,15,3.4,red));
  base+=back?rear(i,gradient('teal'),outline):side(i,gradient('teal'),outline);
  base+=p('M-28 -3Q-31 -30 -16 -32L-9 -25L2 -35L11 -24L16 -34Q35 -28 28 1L0 8Z',gradient('teal'),outline);
  if(back)return base+times(3,k=>at(-10+k*12+(i===3?-6:0),-6,p('M0 -5L6 0L0 8L-6 0Z',gold,main)));
  const face=pair(c(13,-12,13,gradient('violet'),outline)+c(13,-12,8,'#afffff',outline)+eye(12,-12,5)+
    p('M5 -17Q-2 -33 25 -28L14 -24L29 -22Q25 -15 6 -15Z',gradient('gold'),outline)+
    p('M2 1L18 -6L25 5L15 2L12 11Z',gradient('grape'),outline)+gem(24,-1,3,pink))+
    p('M-9 -4L0 -10L11 -4L1 8Z',gradient('pink'))+gem(0,-26,5.2,gradient('red'));
  return base+at(x*.72,0,g('scale('+(1-i*.18)+' 1)',face));
});
hat('10105','融融雪地靴',77,46,37,(i,x,back)=>{
  const upper=p('M-26 -16Q-28 -34 -20 -37H19Q26 -34 26 -20L25 24Q13 33 -22 25Z',gradient('red'),'#78181d',1.7);
  let out=upper+p('M-27 -23Q-32 -36 -20 -39H21Q33 -37 27 -21L23 -16Q17 -20 13 -16Q9 -19 2 -16Q-4 -19 -10 -16Q-15 -20 -20 -16Z',gradient('frost'))+
    at(i===4?-4:x*.55,-34,e(0,0,14,3,'#a99576'))+
    p('M-26 14Q-21 6 -8 12Q-4 16 8 11L24 11Q33 23 17 32Q4 38 -17 32Q-27 28 -26 14Z',gradient('red'))+
    l('M-17 29Q1 35 17 29','#40202a',3)+l('M-18 18L-10 17','#ffbda2',2.3);
  if(back)return out+times(3,i=>at(-2,-12+i*8,p('M-6 0H6L0 7Z',white)));
  return out+at(x*.65,-6,g('scale('+(1-.13*i)+' 1)',p('M-26 -5Q0 -17 26 -5V7Q0 27 -26 7Z','#ffddbc')+
    e(0,11,16,7,white)+pair(wool(16,8,6)+e(14,2,5,3,'#fb8b7b','none')+eye(9,-1,2.8))+
    g('rotate(-6)',p('M-23 -7L20 -8L26 -14Q28 -6 23 0L-6 -4L-21 0Z',gradient('sea')))+gem(0,4,5,red)));
});
hat('10081','乐茸茸',101,45,18,(i,x,back)=>{
  const shift=i===4?1:i===3?-6:x/2;
  return cap(i,gradient('gold'))+pair(c(34,2,13,gradient('red'))+l('M25 -1L23 9',leaf,5)+glint(29,-4,2.1))+
    p('M-28 -8L-22 -19L-14 -13L-4 -20L6 -13L15 -20L22 -14L27 -19L29 -6L22 1L13 -6L5 0L-4 -7L-12 -1L-20 -6Z',gradient('red'))+
    p('M-29 -5Q-15 3 0 0Q16 -1 29 -6L27 4Q0 10 -26 5Z',gradient('leaf'))+at(shift,-32,gem(0,0,11,gradient('red')));
});
hat('10083','响铛铛',76,50,16,(i,x,back)=>{
  const hat=p('M-31 4L-25 -8Q-27 -31 -12 -35Q16 -43 24 -16L26 -7L31 4Q0 14 -31 4Z',gradient('gold'),'#8e4e1c',2);
  const line=l('M-26 -2Q0 4 27 -2','#f9e97f',2)+l('M-17 -19L-14 -24','#fffbd5',3);
  return hat+line+pair(eye(15,1,2.7))+at(back?-7:x*.37,-36,leafPair(0,0,1.25)+bow(0,0,1,red)+gem(0,0,3,leaf))+
    (back?'':at(x*.6,0,p('M-1 -24H2L3 -6L-2 -5Z','#e69416','#b7811c',.8)));
});
hat('10082','麋鹿小小',105,40,26,(i,x,back)=>{
  const horns=pair(p('M18 -16Q42 -18 42 -34Q50 -29 44 -23Q56 -24 46 -16Q39 -8 23 -7Z',gradient('wood'))+
    l('M37 -15Q27 -28 32 -31','#754534',4)+e(29,-4,11,6,'#945236')+e(31,-5,6,3,'#ffc4a0','none'));
  const f='#824832';
  let out=horns+cap(i,'#945332')+pair(p('M21 -10L28 -7V9L23 21L19 10Z',f));
  if(back)return out+l('M-13 -17Q-5 -13 6 -20',ink,1.4);
  return out+at(x*.67,1,g('scale('+(1-.15*i)+' 1)',pair(l('M7 -10L18 -7','#fdd69f',2.2)+eye(12,-4,2.3))+
    e(0,2,11,6,'#ffcf98')+gem(0,0,6,gradient('red'))));
});


// 11:53–12:15: these goods can be inspected, not bought. The badges are UI, not painted on.
card('10031','雪糕飞行器',p('M-33 -20H33L34 -5L1 27L-33 -5Z','#95b829')+p('M-31 -16H31L30 -6L1 22L-30 -6Z','#ff7f81')+times(3,k=>pair(at(k*7,0,l('M0 -6L2 -5',ink,2)))));
card('10086','急速滑板',pair(e(26,14,7,11,gradient('wood'))+e(24,16,4,7,'#645238'))+
 p('M-32 10L-22 -13H22L32 10L30 13H-30Z',gradient('wood'))+l('M-28 7L30 7','#ba6912',3));
card('10085','风火轮',e(0,10,30,7,gradient('red'))+pair(p('M9 13Q-1 0 16 -25Q8 -9 24 -16Q34 -1 21 14Z',gradient('flame'))+
 p('M14 12Q12 6 17 -2Q25 7 19 12Z',gold))+p('M-4 -6H4V14H-4Z',gradient('gold')));
card('10038','面包移动城堡',p('M-24 2L-33 -23L-21 -15L-22 -26L-11 -16L-10 4Z',gradient('wood'))+
 pair(g('rotate(12)',p('M6 2L9 -30H19L32 1Z',gradient('gold'))+p('M9 -30L15 -37L24 -29Z','#d46937')))+
 p('M-26 1Q-35 -14 -19 -13Q-5 -26 7 -13Q25 -20 29 -3L22 20H-18Z',gradient('wood'))+l('M-27 2H26','#3c8b2b',4)+l('M-24 6H22','#bf4b17',3)+p('M-6 21L-5 13Q1 8 7 13V21Z','#996030'));
card('10030','图坦卡门N世面罩',p('M-34 4Q-35 -32 0 -31Q35 -32 34 4L22 28L12 21L-12 21L-22 28Z',gradient('gold'))+
 pair(times(6,i=>l('M'+(5+i*5)+' '+(-28+i*3)+'L8 2','#343771',2.4))+
 times(4,i=>l('M10 '+(i*5+2)+'L27 '+(i*5+4),'#293773',2)))+
 p('M-16 -7Q-2 -18 16 -7V15L0 26L-16 15Z',gradient('gold'))+pair(l('M4 3L13 -1M4 6L11 3',ink,2))+gem(0,-21,5,'#1f77cc')+l('M-4 16H4'));
card('10123','诞生帽',p('M-26 9Q-26 -30 -3 -32Q24 -33 25 12L18 29L13 23L9 28L1 22L-7 29L-11 23L-18 29Z',gradient('frost'))+
 e(-6,-10,16,15,'#fff3ef','#cc5777',2)+g('rotate(-15)',l('M-15 -19H0V-7H-19M-14 -13H2M-9 -19V0L4 -2','#e6769b',2))+eye(-12,10,2.4)+eye(9,10,2.4));
card('10029','尼罗魔毯',p('M-27 -19H25L32 18L-34 19Z',gradient('plum'))+times(8,j=>at(-28+j*8,18,p('M-3 0H3L0 7Z','#ba392c')))+
 p('M-30 7L-26 -4H25L29 7Z','#af4126')+pair(p('M4 0L13 -8L23 0L14 6Z',gold))+gem(0,-22,6,gradient('gold')));
card('10023','地狱男爵',p('M-27 11Q-32 -31 2 -29Q30 -27 26 12Q4 28 -27 11Z',gradient('red'))+
 pair(c(12,-10,9,'#a52a1d')+eye(14,6,3)+l('M9 18L24 17',black,4))+l('M-2 -28L-5 -32L6 -29',black,5));
card('10147','骷髅发套',times(14,k=>g('rotate('+(k*360/14)+')',p('M0 -23L-4 -34L-14 -20L-11 -5Z',gradient('frost'))))+
 p('M-22 -8Q-19 -24 0 -22Q23 -21 22 -5L17 13L9 4L0 8L-9 4L-17 13Z',white)+pair(e(9,-7,7,4,ink))+p('M0 -3L-4 3H4Z',ink));
card('10224','圣诞老人',wool(0,8,24)+wool(0,16,15)+cap(0,gradient('red'))+times(3,k=>l('M'+(-22+k*12)+' -6l16 -16','#ffde40',4))+
 pair(wool(29,-2,9)+wool(14,5,7)+eye(8,8))+gem(0,13,5,'#ff8c73')+l('M-5 21Q0 26 5 21'));
card('10196','微笑斑马',pair(p('M5 -9Q6 -34 12 -34Q24 -34 16 -10Z',white)+l('M10 -18L13 -28','#e495a9',4))+
 p('M-25 18Q-35 -27 0 -20Q35 -27 25 19L19 25L17 4H-17L-19 25Z',white)+
 pair(l('M6 -20Q7 -9 6 5M11 -19L15 7M19 -15L24 14',ink,3)+eye(8,-8,3))+
 e(0,4,17,8,'#ff8d15')+pair(c(5,0,1,black))+l('M-6 6Q0 10 6 6',ink,1.6));
card('10192','疯狂的兔子',pair(g('rotate(-22)',e(10,-24,18,6,gradient('sea'))+e(10,-24,14,3,pink)))+
 p('M-28 10Q-28 -18 0 -21Q31 -21 28 19Q23 29 -19 23Q-27 22 -28 10Z',gradient('sea'))+
 c(-12,-1,11,white)+eye(-12,-3,1.9)+c(13,0,9,gold)+pair(l('M6 5L16 -6M7 -5L17 5','#467978',1.8))+
 p('M-25 11L23 7Q21 23 -14 20Z','#be0d4e')+times(5,k=>at(-16+8*k,11,p('M-4 -1H2L0 7Z',white))));
card('10191','甜蜜的兔子',pair(p('M5 -15Q10 -42 23 -32Q30 -27 22 -24Q17 -33 15 -14Z',pink)+l('M11 -23L14 -22M14 -30L17 -28M21 -32L19 -29',white,2))+
 p('M-24 22Q-31 -19 0 -18Q29 -18 24 22L20 26L18 12L-17 13L-20 26Z',gradient('pink'))+
 pair(l('M3 2Q10 -5 13 2')+e(14,6,4,2,'#e53263','none'))+heart(0,4,.47,white)+bow(15,-14,.79,leaf));


// Both original sets repeat the same left-facing three-quarter PNG eight times.
// Keep that PNG for SW / SE. Add front, side, rear-quarter and rear views.
const wheel=(x,y,r=16,rx=r)=>at(x,y,e(0,0,rx,r,gradient('tire'),black,2)+e(-1,0,rx*.56,r*.59,'#0b0912',black,1.5)+e(-1,0,rx*.39,r*.46,gradient('chrome'),'#080815',1.6)+l('M-4 -2L-1 -6',white));
function car(id,name,zebra){
  const body=zebra?gradient('chrome'):gradient('gold'),shade=zebra?'#dedee0':'#e8a11b',outline='#100d16';
  const rim=(d,color=body)=>p(d,color,outline,2.2);
  const glass=(d)=>p(d,gradient('glass'),'#191937',2.1);
  const antenna=(x,y)=>at(x,y,l('M0 0L-5 -16','#393744',1.6)+c(-5,-16,3.5,gradient('red'),black)+glint(-6,-17,1));
  const tyre=at(0,0,p('M17 6H40V25Q40 36 33 36H24Q17 35 17 27Z',gradient('tire'),outline,2)+l('M22 14V30M29 11V32M36 11V30','#575963',1.1));
  const eyeSpots=pair(l('M9 -4Q13 -11 17 -6','#11183d',2));
  const lightbar=g('translate(0 -23)',p('M-17 1L-15 -5H15L17 2H-17Z',gradient('red'))+l('M-11 -3L-8 -3M3 -3L8 -3',white,1.6));
  const bars=pair(p('M5 -21H10L18 13H11Z',outline)+p('M18 -19L22 -14L31 9L25 13Z',outline));
  const chrome=pair(rim('M22 10L28 -4L37 -1L43 13L33 17Z')+rim('M20 14L36 10L35 16L24 19Z',white));
  const vents=times(4,j=>at(j*9-14,0,p('M-3 6L-4 16L2 16L3 6Z',outline,outline)));
  const front=antenna(14,-16)+pair(tyre)+
    (zebra?rim('M-38 18L-35 3L-23 -17L-16 -22H18L28 -16L39 7L40 23H-38Z')+bars+
      rim('M-28 0L-21 -16H20L26 0L18 2H-21Z',outline)+rim('M-18 0Q-21 -11 0 -12Q16 -13 18 0Z','#76300e')+
      lightbar+chrome+rim('M-42 18L-22 11H20L42 17L41 26H-41Z',gradient('chrome'))+
      pair(rim('M22 16H37L33 21H22Z',gold))+
      rim('M-21 14H21L14 29H-14Z','#545462')+times(5,j=>at(j*6-12,0,l('M0 17V26',black,3))):
      rim('M-40 23Q-36 -10 -21 -19Q1 -26 21 -19Q36 -11 40 23Q28 31 0 31Q-29 31 -40 23Z')+
      glass('M-26 4Q-32 -20 0 -18Q30 -20 26 4Q24 12 0 13Q-22 13 -26 4Z')+eyeSpots+e(0,5,2.5,3,black)+
      pair(p('M13 17Q30 17 31 7L29 20L10 22Z',outline)+p('M26 25L37 17L33 24Z',white)+p('M5 24H14L10 32Z',white))+
      p('M-11 22L0 19L11 22L3 26H-4Z',outline)+l('M-20 -7Q-14 -13 2 -14','#849eff',2.7));
  const side=wheel(-35,19,16)+wheel(35,19,14)+
    (zebra?rim('M-54 17L-58 4L-46 -6L-26 -9L-17 -18L20 -16L40 -2L53 1L58 14L47 20Q45 5 34 5Q20 6 19 21L-17 23Q-19 0 -33 2Q-47 3 -49 20Z')+
      p('M-43 -6L-35 -9L-23 5L-28 5ZM-19 -15L-11 -15L-3 19H-10ZM1 -16L7 -15L13 20H7ZM17 -15L26 -10L30 5L23 9Z',outline)+
      rim('M-14 -13L17 -12L32 0H-14Z','#39271d')+l('M10 -12L12 0',white,2)+
      at(-1,5,lightbar,.85)+l('M-56 11H-48M-18 16H19M52 11H57','#626477',4)+antenna(-20,-15):
      rim('M-56 12Q-58 -6 -35 -14L5 -17Q17 -14 24 -3Q56 -1 59 14L50 21Q47 4 35 4Q23 4 20 19L-16 22Q-23 -7 -38 1Q-50 4 -53 21Z')+
      glass('M-4 -13Q14 -19 30 -3L20 3L0 5Q-8 2 -4 -13Z')+l('M0 -11L14 -11','#8ba7f9',2)+
      l('M-12 -13L-15 -6M-21 -12L-25 -5M-30 -10L-34 -5','#a6700f',2)+antenna(-8,-14)+
      p('M-16 14Q3 16 17 6L5 16H-9ZM41 3L55 7L53 13Z',outline)+p('M48 15L52 22L54 16Z',white));
  const tail=pair(tyre)+antenna(-18,-15)+rim('M-41 21L-37 0L-25 -19Q0 -27 25 -19L37 0L41 21Q31 29 0 27Q-31 29 -41 21Z')+
    (zebra?bars+rim('M-22 -4L-17 -16H18L22 -4Z','#302e32')+lightbar:
      glass('M-22 -3Q-21 -20 0 -19Q19 -20 22 -3Z')+l('M-13 -12H3','#8ba7f9',2))+
    p('M-33 1H33L34 19Q0 25 -34 19Z',shade)+pair(rim('M20 5H34L33 13H20Z',gradient('red'))+glint(23,8,1.3))+
    vents+rim('M-38 21Q0 26 38 21L36 26Q1 32 -36 26Z',gradient('tire'))+
    pair(e(23,26,5,3,'#9da3b2',black,1.5)+e(23,26,3,1.7,black));
  const diagonal=wheel(33,0,14,10)+wheel(47,-9,10,7)+
    rim('M-44 13L-35 -5L-24 -19L14 -32L43 -22L53 -3L43 3Q43 -11 33 -11Q23 -10 22 8L4 24Z')+
    (zebra?p('M4 -27L13 -31L29 -11L21 -8ZM19 -28L26 -27L39 -14L32 -11Z',outline)+at(-4,-2,lightbar,.8):
      glass('M-7 -18L9 -29Q27 -24 32 -15L24 -11L-3 -3Z'))+
    at(-14,9,g('matrix(.75 .13 -.04 .76 0 0)',tail))+wheel(14,20,14,8);
  const bodyCells=[front,side,diagonal,tail].map((drawing,i)=>at(i*132+66,44,drawing)).join('\n  ');
  save(resolve(out,id+'.svg'),svg(name,132*4,86,bodyCells));
}
car('falalabaozi','法拉拉豹子车',false);
car('aomamabanma','奥马马斑马车',true);

// 职业课赠礼。沿用物品编号，按足球、球衣和厨师帽题材绘制，
// 不使用队徽、品牌图案或镜像文字。原有的小帮工仍由八向 PNG 渲染。
function matchBall(x,y,s,patch){
  return at(x,y,c(0,0,14,gradient('frost'),ink,1.55)+
    times(5,j=>g('rotate('+72*j+')',l('M0 -5V-11',ink,1)+p('M-4 -13Q0 -14 4 -13L0 -9Z',patch,ink,.8)))+
    p('M0 -5L5 -1.5 3 4H-3L-5 -1.5Z',patch,ink,.9)+glint(-5,-8,2),s);
}
function cuff(i,fill,dark){
  const edge=i===0?-1:i===1?-3:i===2?-4:1;
  return p('M-28 -6Q-6 -9 28 -7L28 '+edge+'Q1 3 -28 1Z',fill)+
    l('M-27 -2Q-3 -5 27 -4',dark,1.2)+l('M-21 -5L-17 -5',white,1.5);
}
hat('10315','探戈12',68,35,12,(i,x,back)=>{
  const axis=[0,10,19,-10,0][i];
  return cap(i,gradient('frost'))+at(axis,-15,
    l('M-5 -1L-14 -3M4 -3L9 -7M1 6L-1 11M-3 -5L-5 -10','#493544',1.15)+
    p('M-7 -2L-1 -7 6 -3 4 5 -4 6Z',gradient('ink'))+glint(-2,-4,1))+
    (axis>=0?p('M-28 -6L-25 -16 -18 -21 -14 -15 -18 -7Z',black):'')+
    (axis<=0?p('M24 -17L27 -11 27 -7 18 -7 15 -15 18 -20Z',black):'')+
    c(0,-27,3,gradient('teal'))+cuff(i,gradient('teal'),'#137a82')+
    (back?at(i===3?-10:0,-2,p('M-7 2V-2Q0 -8 7 -2V2Z',gradient('ink'))+l('M-6 0H6',sky,1.6)):
    p('M'+(x-19)+' -1Q'+x+' -5 '+(x+15)+' -3Q'+(x+11)+' 3 '+(x-4)+' 3Z',gradient('teal'))+glint(x+6,-1,1));
});
hat('10316','巴萨队服',78,40,15,(i,x,back)=>{
  const left=i===0||i===4?-35:i===2?-28:-33,right=i===2?33:35;
  const sleeve=(a,b)=>p('M'+a+' -27L'+b+' -14L'+(b-2*Math.sign(b))+' -5L'+a+' -9Z',gradient('violet'))+
    l('M'+(b-3*Math.sign(b))+' -16L'+(b-5*Math.sign(b))+' -7',gold,2.5);
  const sx=[0,10,21,-10,0][i];
  return sleeve(-19,left)+sleeve(19,right)+
    p('M-26 -2L-22 -27L-11 -32Q1 -35 14 -31L23 -27L26 -1Z','#293c99')+
    times(3,j=>{const a=[-17,-1,15][j]+[0,-4,2,4,0][i];return p('M'+(a-3)+' -28H'+(a+2)+'L'+(a+3)+' -2H'+(a-3)+'Z','#cb2950','none');})+
    cuff(i,gradient('violet'),gold)+
    at(sx*.6,-30,p(back?'M-11 -2Q0 -6 11 -2Q0 3 -11 -2Z':'M-11 -2Q0 -6 11 -2L0 7Z',gold)+
      p('M-7 -2Q0 -4 7 -2Q1 1 -7 -2Z','#642140','none'))+
    (back?at(sx,-15,c(0,-2.4,3.6,gold)+c(0,3.6,4,gold)+c(0,-2.6,1.1,ink)+c(0,3.6,1.55,ink)):
      at(sx-6,-14,p('M0 -5L2 -2 5 -2 3 1 3 5 0 3 -4 5 -3 1 -6 -2 -2 -2Z',gold)+glint(-1,-2,1)));
});
hat('10317','飞火流星',90,48,12,(i,x,back)=>{
  const trail=g('scale('+[.54,.84,1,.95,.58][i]+' 1)',
    p('M12 -6Q-18 -2 -42 -26Q-29 -21 -26 -22Q-35 -30 -33 -42Q-21 -28 -13 -29L-18 -40Q-5 -36 7 -24Q13 -17 12 -6Z',gradient('red'))+
    p('M8 -8Q-19 -8 -30 -21L-17 -17 -26 -32Q-7 -17 -8 -31Q4 -21 8 -8Z',gold,'#ee6620',1));
  return (back?'':trail)+cap(i,gradient('flame'))+
    p('M-25 -6Q-20 -18 -9 -21L-16 -11 -1 -20 -9 -5Z','#ffec4e','#f76e1a')+
    cuff(i,gradient('red'),gold)+(back?trail:'')+
    matchBall([0,9,18,21,0][i],back?-19:-13,back ? .72:.98,'#ab182b');
});
hat('10319','小小厨师帽',78,53,13,(i,x,back)=>{
  const sx=[0,9,19,-9,0][i],tint=gradient('frost');
  return p('M-24 -3L-27 -19C-40 -24 -33 -40 -22 -37Q-17 -49 -7 -44C1 -54 16 -48 17 -40C25 -44 40 -34 32 -23L26 -18L25 -3Z',tint,ink,1.6)+
    l('M-24 -19Q-19 -16 -20 -10M-14 -33Q-8 -27 -10 -11M4 -36L2 -14M18 -26L13 -10','#8ab9d6',2)+
    l('M-30 -29Q-29 -35 -22 -34M-2 -43Q4 -46 9 -43',white,3.4)+
    p('M-26 -13Q0 -17 26 -13V-3Q6 -6 -26 -2Z',white)+
    cuff(i,gradient('red'),'#aa222e')+
    (back?bow(sx,-4,.8,red):at(sx,-8,c(0,0,6.8,gradient('gold'))+
      l('M-3 -3Q-4 -1 -2 0L-2 4M1 4L2 -3 3 1 2 1',ink,1.4)+glint(-2.3,-4,1.2)));
});

// 欢乐闹新年。六套图形在帽檐处共用头部锚点；正面图案随头转，
// 后视图露出系带、尾巴或花托，不把正脸像贴纸一样带到脑后。
const festivalFront=[0,10,20,15,0];
const festivalRear=[0,-13,-22,-12,0];
function coin(x,y,s=1){
  return at(x,y,c(0,0,8,gradient('gold'))+c(0,0,6,'none','#d77a19',.9)+
    p('M-2 -2H2V2H-2Z','#b15818',ink,.85)+glint(-3,-4,1.35),s);
}
function yuan(x,y,s=1){
  return at(x,y,e(0,-1,10,6,gradient('gold'))+
    p('M-17 -6Q0 4 17 -6L11 5Q0 11 -11 5Z',gradient('gold'))+
    l('M-6 -4Q-1 -8 4 -5','#fff7a9',2)+glint(7,1),s);
}
hat('10359','福气小棉袄',82,40,15,(i,x,back)=>{
  const center=back?festivalRear[i]:festivalFront[i],coat=gradient('red');
  const arm=p('M16 -28Q29 -26 38 -10L31 0L19 -6Z',coat)+
    p('M35 -16L39 -12L33 0L28 -2Z',gradient('frost'))+l('M32 -15L26 -4',gold,2);
  const collar=at(center*.55,-27,g('scale('+(i===2 ? .65:1)+' 1)',
    p(back?'M-16 -1Q-4 -13 16 -1L12 3Q0 -1 -12 3Z':'M-16 -1Q-4 -13 16 -1L9 5Q0 -3 -9 5Z',gradient('frost'))+
    (!back?p('M-13 1Q-9 1 0 6L-4 10L-18 4ZM0 6L13 0L18 4L4 10Z',white):'')));
  return (i===0||i===4?pair(arm):g('scale(-1 1)',arm)+(i===2?'':arm))+
    p('M-26 -3L-22 -25Q0 -36 22 -25L26 -3Z',coat)+collar+
    (back?at(center,-12,p('M0 -11L11 0L0 11L-11 0Z',gold)+l('M-4 -4H4V4H-4ZM0 -5V5M-5 0H5',red,1.7)):
    at(center*.82,-11,l('M0 -6V8',gold,2)+times(2,n=>at(0,n*6-3,p('M0 0C-7 -4 -10 4 0 0C12 5 7 -4 0 0Z',gold,ink,.95)+c(0,0,1.6,gold)))))+
    cuff(i,gradient('red'),gold)+
    (back?bow(center*.5,-4,.56,gold):'');
});
hat('10360','小小鞭炮',76,53,15,(i,x,back)=>{
  const barrel=(a,b,angle,s)=>at(a,b,g('rotate('+angle+')',
    p('M-7 -11H7V10Q0 15 -7 10Z',gradient('red'))+
    e(0,-11,7,3,gradient('gold'))+e(0,-11,4,1.8,'#742426')+
    l('M-6 -6Q0 -3 6 -6M-6 7Q0 10 6 7',gold,2.5)+l('M-4 -2V3',white,1.6)),s);
  const spark=at(festivalRear[i]*.75,-43,times(5,n=>g('rotate('+n*72+')',l('M0 -4V-7','#ffe58a',2)))+gem(0,0,3,gold));
  return cap(i,gradient('red'))+barrel(-17,-21,-32,.97)+barrel(17,-21,32,.97)+
    l('M0 -34Q-7 -38 '+festivalRear[i]*.75+' -43',ink,2.8)+barrel(festivalRear[i]*.25,-30,-10+i*4,1.18)+spark+
    cuff(i,gradient('red'),gold)+
    (back?at(festivalRear[i],-10,bow(0,0,.84,gold)+l('M-3 3L-8 10M3 3L8 10',gold,2)):coin(festivalFront[i],-9,.99));
});
hat('10361','红鲤鱼',88,47,14,(i,x,back)=>{
  const face=at(festivalFront[i],-15,g('scale('+(i===2 ? .69:1)+' 1)',
    (i===2?eye(0,-2,3.2):pair(eye(8,-2,3.2)))+
    pair(l('M0 2Q9 1 15 6','#ffa12b',1.8))+
    e(0,3,3.4,2.8,'#ffb893')+e(0,3,1.4,1,'#a52519')));
  const tail=at(festivalRear[i],-22,g('rotate('+[0,-25,-45,-33,0][i]+')',
    p('M0 0C-18 -1 -17 -16 -12 -20Q-3 -18 0 -10Q3 -18 13 -20C19 -7 13 -2 0 0Z',gradient('flame'))+
    pair(l('M3 -5Q9 -9 10 -14','#ffe280',1.6))));
  const fin=p('M17 -15Q34 -26 35 -17Q32 -6 19 -6Z',gradient('flame'))+l('M24 -12L31 -17','#ffd54a',2);
  return (!back?tail:'')+pair(fin)+cap(i,gradient('red'))+
    times(3,n=>at((n-1)*9,-22,l('M-4 0Q0 7 4 0','#ffb02b',1.6)))+
    cuff(i,gradient('flame'),'#fff1a1')+(back?tail+coin(festivalRear[i],-5,.53):face);
});
hat('10362','小小财神',100,51,16,(i,x,back)=>{
  const wing=p('M20 -24L40 -34Q49 -35 46 -26L40 -19L25 -15Z',gradient('ink'))+
    l('M27 -21L38 -27',gold,2)+gem(41,-28,3,red);
  const center=back?festivalRear[i]:festivalFront[i];
  return g('scale('+[1,.88,.69,.88,1][i]+' 1)',pair(wing))+cap(i,gradient('ink'))+
    p('M-20 -19Q-17 -37 0 -39Q17 -37 20 -19L16 -8H-16Z',gradient('red'))+
    yuan(center*.35,-38,1.03)+l('M-22 -12Q0 -17 22 -12',gold,2)+
    cuff(i,gradient('ink'),gold)+(back?bow(center,-8,.9,red):
      at(center*.84,-11,p('M0 -10L9 0L0 9L-9 0Z',gradient('gold'))+gem(0,0,4,'#52dfb7')));
});
hat('10363','旺福小蛇',80,58,14,(i,x,back)=>{
  const axis=back?festivalRear[i]:festivalFront[i];
  const bend=axis*.55;
  const snake=p('M-5 -10Q-23 -25 -7 -36L4 -33Q-10 -24 11 -18Q31 -8 12 -5Z',gradient('leaf'))+
    l('M-4 -31Q-14 -23 6 -16','#ffef94',3)+
    at(1,-35,e(0,0,16,12,gradient('leaf'))+
    (back?coin(-2,-1,.7):g('translate('+(i===2?6:i*2)+' 1)',
      (i===2?eye(0,0):pair(eye(7,0,2.5)))+l('M-4 4Q0 7 5 4')+l('M1 6L2 10L5 11M2 10L1 12','#d3273a',1.45)))+
    at(0,-10,p('M-10 0Q0 -13 10 0Z',gradient('red'))+l('M-9 0H10',gold,2)+gem(0,-6,2.6,gold)));
  return cap(i,gradient('leaf'))+at(bend,-1,snake)+
    p('M-28 -5Q-14 -13 -2 -8Q17 -2 29 -11C37 6 6 4 -2 0Q-15 -4 -28 3Z',gradient('leaf'))+
    at(axis*.8,-5,bow(0,0,.73,gradient('red'))+gem(0,0,2,gold));
});
hat('10364','炫彩荷花灯',84,54,14,(i,x,back)=>{
  const axis=back?festivalRear[i]:festivalFront[i];
  const petal=(a,t,s,color)=>at(a,-7,g('rotate('+t+')',
    p('M0 0Q-18 -12 0 -31Q18 -12 0 0Z',gradient(color))+
    l('M0 -5V-17',white,1.4)),s);
  return cap(i,gradient('leaf'))+pair(petal(5,51,1.22,back?'teal':'pink'))+
    pair(petal(3,26,1.26,back?'pink':'grape'))+
    at(axis*.45,0,petal(0,0,1.35,back?'grape':'pink'))+
    at(axis*.67,-23,e(0,0,8.2,10.9,gradient('gold'))+
      l('M-4 -7Q-8 -1 -3 7M4 -7Q8 -1 3 7','#ff7518',1.35)+gem(0,-10,2.5,gold)+glint(-2,-5,1.8))+
    pair(p('M0 -2Q-15 -15 -32 -10Q-21 4 0 -2Z',gradient('leaf')))+
    cuff(i,gradient('teal'),'#b8ffe7')+gem(axis,-5,4,back?sky:pink);
});

// 密语行动：按旧装备的名称与阵营补绘。镜片、徽章移向转头一侧；
// 三分之四背面露出耳机或搭扣，不把正面花纹贴在脑后。
function secretStar(x,y,scale=1){
  return at(x,y,p('M0 -8L2.6 -3L8 -2L4 2L5 8L0 5L-5 8L-4 2L-8 -2L-2.6 -3Z',gradient('gold'))+
    glint(-.5,-3.2,1),scale);
}
hat('10066','密语行动',84,51,16,(i,x,back)=>{
  const antenna=[-23,-21,-13,0,23][i],lens=gradient('teal'),shell=gradient('ink');
  const phone=(x,s=1)=>at(x,-5,e(0,0,6,12,shell)+e(0,0,4,8,lens)+l('M0 -3V3',white,1.6),s);
  const band=at(antenna,-17,g('rotate('+(i===4?10:-12)+')',
    l('M0 0V-26',ink,4)+l('M0 -6V-26','#ccc9d1',1.6)+gem(0,-26,3.7,red)));
  const visor=at([0,10,17,0,0][i],-12,g('scale('+(i===2 ? .56:i===1 ? .84:1)+' 1)',
    p('M-21 -3Q-21 -9 -6 -8L0 -6Q19 -10 21 -5L21 1Q17 9 6 6L0 2L-6 7Q-21 9 -21 -3Z',gradient('chrome'))+
    pair(e(11,-1,7.5,5.9,lens)+l('M8 -1L12 -4',white,1.8))+c(0,-3,2,gold)));
  return band+cap(i,shell)+cuff(i,'#282233','#21c1b9')+
    (back?at(i===3?-9:0,-11,e(0,0,11,8,black)+secretStar(0,0,.72)):visor)+
    (i===0||i===4?phone(-26,.89)+phone(26,.89):phone([-26,-24,-14,-8,-2][i]))+
    (i===0||i===1?l('M-27 0Q-26 9 -13 9',ink,2)+e(-12,9,4,2.6,shell):'');
});
for(const [id,label,base,edge] of [['10193','红卫队帽','red','#8d232e'],['10194','蓝卫队帽','blue','#173c86']]){
  hat(id,label,80,42,13,(i,x,back)=>{
    const fill=gradient(base),front=[0,9,18,0,0][i],seam=[0,7,15,-12,0][i];
    const pin=at(front,-16,g('scale('+(i===2 ? .72:1)+' 1)',e(0,0,10,9,edge)+secretStar(0,0,.93)));
    const tab=at(seam,-2,p('M-9 2Q-10 -5 0 -5T9 2Z',gradient('ink'))+
      l('M-7 1L5 1',gold,2.2)+c(6,1,1.9,gradient('gold')));
    const brim=at(front,-3,g('scale('+(i===2 ? .76:i===1 ? .94:1)+' 1)',
      p('M-25 2Q0 -7 25 -1Q31 1 15 5Q-9 9 -25 2Z',edge)+
      l('M-11 4Q3 6 22 1',gold,1.7)));
    return cap(i,fill)+at(seam*.5,-26,gem(0,-2,4,gradient('gold')))+
      l('M'+seam*.5+' -26Q'+(seam-4)+' -14 '+seam+' -6',edge,1)+
      cuff(i,edge,gold)+(back?tab:brim+pin)+
      (i!==0&&i!==4?at(i===3?14:-16,-14,
        p('M-5 -3L0 0L5 -3V1L0 4L-5 1Z',gold,edge)): '');
  });
}

// 记忆收集器：玻璃小太阳罩、向两侧收光的耳罩，背面可见卷片旋钮。
hat('10122','记忆收集器',84,60,14,(i,x,back)=>{
  const mx=[0,6,10,6,0][i],lens=gradient('sea'),brass=gradient('gold');
  const receiver=(x,s)=>at(x,-6,e(0,0,7.7,10,gradient('wood'))+c(0,0,5.5,brass)+
    c(0,0,3,gradient('teal'))+glint(-1,-1.3,1),s);
  const orb=at(mx,-36,c(0,0,19,lens)+c(0,0,16,'#f3fadc','#18adbb')+
    times(10,j=>g('rotate('+(36*j+i*8)+')',p('M-2 -8 L0 -14 L2 -8Z',gold,'#bd5e00',.9)))+
    c(0,0,8.4,brass,'#b04f14',1.2)+pair(c(3,-1,.9,ink))+l('M-3 2Q0 5 3 2')+
    l('M-14 -8Q-12 -13 -6 -15',white,3)+glint(-15,-3,1.5));
  const shutter=at([0,11,20,-12,0][i],-12,g('scale('+(i===2 ? .65:1)+' 1)',
    e(0,0,10,8,brass)+c(0,0,5.5,gradient('ink'))+(back?l('M-3 2L3 -2',white,2):
      c(0,0,4,lens)+glint(-1,-1))));
  return orb+cap(i,gradient('teal'))+cuff(i,'#7d4117',gold)+shutter+
    (i===0||i===4?receiver(-26,.86)+receiver(26,.86):receiver([-26,-22,-10,12,0][i],1));
});

// 队帽：用八向头锚，鬃毛、角、耳朵在帽檐之上，不能遮住盒子的眼睛。
hat('10074','幼龙帽',82,49,13,(i,x,back)=>{
  const scale=gradient('teal'),horn=gradient('gold'),trim=gradient('blue');
  const axis=[0,8,17,-10,0][i],frill=at([0,-7,-17,10,0][i],-22,
    p('M-15 1Q-19 -9 -15 -16L-6 -11L0 -23L6 -12L14 -16L17 3Z',trim)+
    l('M-5 -7L0 -15L5 -6',sky,2));
  const ear=(x,r)=>at(x,-23,g('rotate('+r+')',
    p('M-5 1L-5 -9L-9 -13Q-11 -18 -6 -16L-3 -14L-2 -20Q0 -23 3 -19L4 -11L3 1Z',horn)+glint(-1,-16,1)));
  const horns=ear([-15,-12,-4,11,15][i],[-22,-23,-20,17,22][i])+
    ear([15,20,17,-19,-15][i],[19,23,7,-23,-19][i]);
  const face=at(axis,-14,g('scale('+(i===2 ? .74:1)+' 1)',
    pair(c(9,-4,6.3,white)+eye(9,-3,3.7))+e(0,3,14,6.4,gradient('leaf'))+
    pair(e(5,2,1.4,1.7,ink))+l('M-7 6Q0 9 7 6',ink,1)));
  return frill+horns+cap(i,scale)+cuff(i,trim,gold)+(back?
    at(axis,-17,p('M-9 -1L0 -8L9 -1L0 6Z',horn)+c(0,-1,2,sky)):face)+
    at([-23,-20,-15,22,23][i],-9,p('M2 -4Q-13 -8 -12 -3L-8 -2L-13 3Q-6 4 2 -4Z',scale));
});
hat('10077','幼虎帽',78,43,13,(i,x,back)=>{
  const axis=[0,8,17,-10,0][i],amber=gradient('gold');
  const ear=(x,y)=>at(x,y,e(0,0,9,10,ink)+c(0,-.3,6.4,amber)+c(0,0,4,'#ffc1a4'));
  const ears=ear([-21,-18,-8,15,21][i],[-25,-26,-28,-25,-25][i])+
    ear([21,22,20,-20,-21][i],[-25,-24,-23,-26,-25][i]);
  const fur=pair(p('M-28 -11L-19 -14L-27 -16Z M-27 -6L-19 -8L-25 -10Z',ink,ink,.5));
  const face=at(axis,-14,g('scale('+(i===2 ? .68:1)+' 1)',
    pair(eye(10,0,3.3)+l('M8 -4L13 -6',ink,2)+e(5.6,5,6.6,4.5,white))+
    p('M-4 2Q0 0 4 2Q4 6 0 6Q-4 5 -4 2Z',gradient('pinkCloth'))+
    l('M-6 -10L6 -10M-4 -7H4M-6 -4H6M0 -10V-4',ink,1.9)));
  return ears+cap(i,amber)+cuff(i,gradient('red'),gold)+fur+(back?
    at(axis,-17,p('M-11 -6Q0 -2 11 -6Q9 0 0 4Q-11 0 -11 -6Z',ink)+
      p('M-12 2Q0 9 12 2Q8 10 0 10Q-8 10 -12 2Z',ink)):face);
});

// 星星兑换：亮晶晶的五角星和带鳞片的小松果。
hat('10092','亮晶晶',78,61,13,(i,x,back)=>{
  const axis=[0,7,15,-7,0][i];
  const star=at(axis,-34,g('rotate('+[0,9,19,-10,0][i]+') scale('+(i===2 ? .72:1)+' 1)',
    p('M0 -24L8 -10L24 -7L13 5L15 20L0 14L-15 20L-13 5L-24 -7L-8 -10Z',gradient('gold'))+
    p('M0 -19L5 -6L16 -5L6 0L0 10L-6 0L-16 -5L-5 -6Z','#fffba4','none')+
    (back?gem(0,-1,6,gradient('grape')):pair(eye(5,-1))+l('M-3 4Q0 7 3 4'))+
    glint(-7,-8,1.6)));
  return cap(i,gradient('violet'))+cuff(i,gradient('gold'),white)+star+
    pair(gem(21,-8,3,gradient('sea')));
});
hat('10093','小松果',76,57,13,(i,x,back)=>{
  const axis=[0,5,11,-5,0][i],nut=gradient('wood');
  const row=(offset,y,n)=>times(n,j=>at((j-(n-1)/2)*10+offset,y,
    p('M-6 -3Q0 -8 6 -3Q6 3 0 6Q-6 3 -6 -3Z',nut,'#79391b')+l('M-2 -2L0 -3',white)));
  const pine=at(axis,-30,p('M-18 6Q-19 -14 0 -18Q19 -14 18 6Q17 20 0 21Q-16 20 -18 6Z',gradient('wood'))+
    leafPair(0,-15,1)+row(0,-9,2)+row(i===1?1:-1,-3,3)+row(0,3,4)+
    (back?row(0,9,3)+row(0,15,2):e(0,10,14,9,'#ffeda3')+pair(eye(6,9,2.4))+l('M-3 13Q0 16 3 13')));
  return cap(i,gradient('leaf'))+cuff(i,gradient('wood'),gold)+pine+at(axis,-4,leafPair(0,0,.8));
});

if(written.size!==57)throw Error('Incomplete video art set: '+written.size);
console.log(written.size+' SVGs '+(checking?'verified':'drawn')+', '+Object.keys(sizes).length+' five-view hat strips.');
