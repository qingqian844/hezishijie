/**
 * 第二集 17:31–18:10 的桌椅、床、清洁家具。用几何图形重画；
 * 和其他家居共用 120×120 基准，透明底，支持摆放、镜像和缩放。
 * node scripts/draw-video-furniture.mjs [--check]
 */
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {join} from 'node:path';
import {VIDEO_FURNITURE,SHOWROOM_PREVIEWS} from '../server/video-furniture.mjs';
import {HOME_THEMES} from '../server/home-theme-catalog.mjs';

const root=fileURLToPath(new URL('../public/legacy/',import.meta.url)),checking=process.argv.includes('--check');
const keys=new Map([...VIDEO_FURNITURE,...SHOWROOM_PREVIEWS].filter(item=>item.videoSlot).map(item=>[item.key,item]));
const saved=new Set();
function save(dir,id,body){
  const target=join(root,dir,id+'.svg');
  if(saved.has(target))throw Error('duplicate: '+id);
  if(checking){
    if(readFileSync(target,'utf8').replace(/\r/g,'')!==body)throw Error('drawing differs: '+target);
  }else{
    mkdirSync(join(root,dir),{recursive:true});writeFileSync(target,body);
  }
  saved.add(target);
}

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
function item(id,body,cx=60,cy=104,rx=39,ry=6){
  const {name}=keys.get(id);
  const colors=Object.entries(swatches).filter(([k])=>body.includes(url(k))).map(([k,v])=>grad(k,v)).join('');
  save('life/showroom',id,'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" width="120" height="120">\n<title>'+name+'</title>\n<defs>\n'+colors+'</defs>\n<g stroke-linecap="round" stroke-linejoin="round">\n'+
    shadow(cx,cy,rx,ry)+'\n'+body.replace(/></g,'>\n<')+'\n</g>\n</svg>\n');
}

// 桌椅：蒲叶纹、沙漏、骷髅、常用文具与甜品。
item('leaf-table',
  stem('M57 56Q65 86 54 96','#285a31','#81bd28',13)+
  p('M56 94C13 71 26 111 49 101Q58 112 67 102C93 110 104 81 60 94Z',lime,'#396a25')+
  p('M10 47Q8 63 23 70C43 82 101 79 109 58L109 48Z',lime,'#387330')+
  p('M58 19C97 14 119 42 103 54Q98 64 69 67Q16 73 10 49C5 35 31 19 58 19Z',lime,'#387330')+
  l('M19 58Q52 30 96 28M31 50Q45 51 65 63M46 40L44 28M65 34Q82 36 98 49','#e7ff95',3)+
  l('M19 39Q39 20 70 24','#ecffd4',4)+shine(17,46,3),60,102,37);
const skull=e(0,-4,19,16,vanilla,ink,2)+rect(-10,4,20,13,4,vanilla,ink,2)+
  l('M-4 11v5M3 10v6',ink,1.5)+e(-8,-3,6,7,dark)+e(8,-3,6,7,dark)+p('M0 2L-3 6H3Z',dark,dark,1)+shine(-10,-14,3);
item('skull-table',
  p('M22 29C24 51 46 51 54 65C43 73 29 85 29 101Q60 111 91 101C91 85 74 70 66 64C75 51 96 50 98 29Z',black)+
  p('M35 35L59 60L86 35ZM39 97Q40 82 60 70Q78 82 81 97Q65 107 39 97Z',yellow)+
  rect(51,60,18,9,4,gold)+e(60,30,42,16,silver,ink)+e(60,27,38,13,white,ink)+e(60,27,32,9,'#a6a6b7')+
  l('M36 26Q51 17 76 22',white,3)+at(60,47,skull,.73)+l('M41 90Q44 82 51 79',white,2),60,104,35);
item('skull-stool',
  p('M14 31L71 20L105 44V98L46 105L14 83Z',black)+p('M14 31L45 51L105 44L70 19Z','#514767')+
  p('M45 51V105L104 98L105 44Z',black)+l('M21 33L46 48L98 42','#9488ab',2)+
  l('M21 54L36 78M21 68L35 62','#efe4ca',6)+at(75,76,skull,1.4),62,101,49);
item('paw',rot(24,60,69,
  p('M13 55C9 27 37 19 60 22C90 22 109 34 110 61C108 88 94 100 66 101C35 102 14 86 13 55Z',teal,'#174868')+
  p('M14 53C9 12 104 9 109 54Q114 94 59 94Q17 93 14 53Z','#6fe6ff','#284361')+
  e(54,49,28,19,yellow,ink)+e(42,78,9,7,yellow,ink)+e(68,78,10,7,yellow,ink)+e(91,64,8,7,yellow,ink)+
  l('M36 44Q46 33 63 37',white,3)),59,101,43);
item('eraser',
  p('M14 48L49 27Q56 21 67 24L101 33Q111 35 111 47V67L71 100L13 84Q9 69 14 48Z',pink)+
  p('M16 51L55 27Q60 24 67 27L100 35L64 63Z','#ffdddf','none')+
  p('M12 48L47 26Q56 21 66 23L87 29L52 56L50 96L12 85Z',teal)+
  p('M13 48L51 56L87 29L57 23Q50 23 42 28Z','#72eff7')+
  l('M65 90L64 69Q64 62 70 58L102 38',white,3)+l('M20 73L20 62M27 77V61M34 78V68','#a8fcff',3),59,98,47);
item('pencil-case',
  p('M7 74L61 26L111 33L113 49L59 101Q54 105 48 104L9 98Z',pink)+
  p('M7 74L61 26L111 33L55 86L9 80Z',teal)+
  p('M20 72L62 33L101 38L56 79Z','#52dddd','none')+
  p('M72 59L85 45L96 47L82 62Z',yellow)+l('M57 88L57 98M11 87L47 93','#ffebcd',2.8)+
  l('M42 56L63 37L80 39','#c6fff9',3),56,102,51);
item('soda',
  p('M30 47H90L82 97Q60 111 38 97Z',pink)+p('M35 69Q60 83 85 69L84 80Q60 94 36 81Z',white,'none')+
  e(60,48,32,14,white,ink)+e(60,48,27,9,teal,ink)+stem('M58 49L50 16L30 8','#244e79','#34c8fc',6)+
  l('M30 7L49 15L55 39M42 69L44 84',white,2.1)+e(31,8,3,4,'#28689f','#233954',1.2),59,103,27);
item('burger',
  p('M17 68Q5 100 62 104Q105 101 103 70Z',orange)+
  p('M15 62Q-4 72 17 78Q14 88 30 84Q42 98 57 88Q71 102 83 85Q113 92 102 73Q119 66 102 59Z',lime,'#2d651f')+
  e(60,64,47,16,brown,ink)+p('M14 53L21 66L41 66L60 81L77 63L92 69L105 55Z',yellow)+
  e(59,55,48,15,red,ink)+p('M13 48C20 9 101 9 107 48Q110 60 80 61Q15 69 13 48Z',orange)+
  repeat(9,i=>rot(i%2?22:-33,28+i*8,37+i%3*5,e(28+i*8,37+i%3*5,3.5,1.6,white)))+shine(46,29,7),60,102,38);
item('cherry',
  p('M8 43Q13 20 34 30L91 40Q116 38 110 69L76 105L15 87Z',brown)+
  p('M9 44Q18 21 38 29L92 37L67 59L34 60L23 76Z',vanilla)+
  p('M25 74L52 47Q58 38 70 42L108 51L75 94Z','#884338')+
  p('M13 59Q33 40 45 64L83 75Q92 92 75 104L23 96Q11 93 13 59Z',brown)+
  p('M18 57C18 47 45 49 45 72C43 97 35 66 30 79S24 95 18 83Z',vanilla,'#80402d',1.6)+
  repeat(6,i=>dot(55+i*5,64+i%3*6,2.4,i%2?cream:gold))+fruit(31,29)+fruit(91,38)+fruit(22,68)+fruit(72,87),62,101,47);
item('seed-pod',
  e(61,98,22,7,lime,'#305924')+stem('M60 76L60 96','#306020','#579522',12)+leaf(59,93,13,.85)+
  p('M10 47Q18 89 60 90Q97 90 110 47Z',lime,'#345928')+e(60,42,50,25,lime,'#44531a')+
  [[30,40],[45,31],[66,29],[85,34],[93,45],[71,53],[50,55],[49,42],[69,41]].map(([x,y])=>e(x,y,7,5,'#206930','#ddfc55',2)+e(x,y-1,5,2.9,'#14471f')).join('')+
  l('M22 59Q29 70 42 74','#cafa70',4),60,104,31);

// 床：麋鹿床沿用原有图，两个红章图只展示。
item('dragon',
  p('M13 61L82 48C98 47 95 23 113 24Q104 35 109 44L102 45L108 53L93 65L33 102Q17 96 13 61Z',yellow)+
  p('M23 71L98 43L99 60L44 94L30 92Z',teal)+
  repeat(4,i=>p('M'+(36+i*15)+' '+(87-i*8)+'q8 22 15 0',orange,ink,1.55))+
  p('M16 59L69 39Q94 29 96 48L47 77Q29 86 16 59Z','#5ce8eb')+
  p('M25 88Q7 70 17 47L11 31L20 33L14 14L32 28Q39 23 41 16L45 36L52 45L41 61L48 78L38 91Z',yellow)+
  p('M31 26L39 9L43 14L40 30L53 38L42 49L53 63L41 67Z',orange)+
  e(23,42,7,10,white,ink)+dot(21,42,4,dark)+e(19,55,14,8,orange,ink)+dot(11,53,1.7,dark)+
  l('M28 57Q34 59 37 50M17 56Q13 67 5 63',ink,2)+l('M38 74L34 64M41 77L82 51',white,2.9)+star(89,26,.68),57,102,39);
item('vine',
  p('M18 94L26 46Q54 26 94 42L99 92Z','#206934')+
  mirror(stem('M15 96Q7 81 22 76C33 75 23 91 18 84M24 88L27 43Q28 28 45 30','#286b28','#75bf2e',7))+
  p('M15 55Q37 49 31 31L40 33Q42 10 65 18Q84 13 90 35L102 42Q101 60 85 57L73 48Q63 67 46 52Q38 68 15 55Z',lime,'#2b6526')+
  l('M38 44Q51 26 60 24T88 41M52 47L60 24M67 44L60 24','#d8ff84',2.4)+
  e(59,80,43,18,lime,'#31672e')+e(57,79,35,12,pink,ink)+e(63,67,16,7,white,'#83394f')+
  p('M20 89Q58 101 101 83Q98 105 60 106Q21 103 20 89Z',lime,'#236623')+
  mirror(leaf(30,81,-88,.83)+leaf(31,78,-32,.75)+leaf(37,95,210,.64))+
  blossom(20,82,.69)+blossom(90,42,.7,'#ffd3ea')+blossom(88,93,.54)+blossom(41,35,.47,'#ffe5ee'),60,104,46);
item('sleigh',
  stem('M12 96Q59 102 97 95Q114 87 108 78','#7d3821','#fbc144',4)+
  l('M30 81V97M78 79V94','#83342c',7)+
  p('M14 46Q9 40 8 53L18 83Q40 96 98 82L97 60Q53 72 14 46Z',red)+
  p('M14 56L40 42Q71 36 90 53L72 73L24 71Z','#f34043')+
  l('M15 57Q35 81 92 61',white,4)+
  repeat(5,i=>dot(25+12*i,77+i%2*4,2.7,white))+
  at(89,50,rot(-12,0,0,
    mirror(stem('M-10-11L-17-28M-15-21L-21-23','#6c3023','#ffa829',4))+
    p('M-19-8Q-30-23-14-16Q0-23 14-14Q29-25 22-7L18 7Q9 18-6 16Q-23 14-19-8Z',vanilla)+
    mirror(dot(-9,-4,2.4,dark)+e(-13,2,3,2,'#ed9d86'))+
    e(0,6,10,6,white,'#ce8f6e',1.2)+dot(0,3,4,red,ink,1.6)))+
  at(68,59,rot(-14,0,0,e(0,0,11,5,white,'#994433',1.5)))+star(38,28,.72),59,101,47);
item('pumpkin',
  p('M55 32Q70 14 57 5L45 7Q55 19 46 26Z',lime,'#3d601e')+
  e(60,62,48,41,orange,'#a54220')+e(60,63,35,42,orange,'#ac4316')+e(60,62,19,41,orange,'#aa4317')+
  p('M21 63Q56 78 101 59Q105 86 61 95Q26 94 21 63Z',brown)+
  p('M25 72Q58 84 99 69Q89 94 63 93Q30 91 25 72Z',yellow,'#9d4318',1.75)+
  p('M32 55L42 35L53 57ZM67 57L78 35L88 54Z','#ffe67a','#79381c',2)+
  l('M35 32Q21 38 18 54M88 35L97 46','#ffd969',3)+leaf(55,23,61,.76)+shine(59,33,5),60,104,38);
item('homework',
  p('M9 82L40 42L109 43L114 67L85 97L16 96Z',teal)+
  p('M9 76L42 37L107 37Q111 48 110 60L83 84L20 91Z','#fff2ca')+
  p('M12 80Q9 59 43 38Q60 32 64 40Q39 56 33 83Q11 93 12 80Z',vanilla)+
  l('M21 68L22 72L40 53','#f69540',3)+
  l('M40 75L84 72M49 68L91 66M55 61L98 60','#b6cadf',1.8)+
  group('matrix(1 .05 -.55 .86 64 47)',l('M0 9L5 0V15M10 7Q10-4 17 2Q22 12 15 15Q10 15 10 7M23 7Q22-3 30 2Q35 14 27 15Q23 15 23 7M0 20Q13 17 34 20','#db252d',2.4)),59,97,50);
item('fluff',
  e(60,60,55,52,'#ffd1f249')+e(60,59,46,48,purple,'#a695db')+
  repeat(19,i=>rot(i*19,60,60,e(60,18,13,10,'#ffeeff','#ffffff99',1.3)))+
  e(60,57,34,32,purple,'#efe8ff')+
  e(60,83,43,19,purple,'#564786')+e(60,79,39,14,'#ffd4fc','#b985cd')+e(60,73,23,8,white,'#e4b6ff')+
  e(58,96,23,9,yellow,'#9e5127')+star(28,39)+star(54,17,1.2)+star(69,39,.5)+star(91,48,.9)+star(80,72,.73),60,105,44);
item('pudding',
  p('M12 65L81 42Q109 41 111 74L84 92L43 107L11 96Z',vanilla)+
  p('M11 79L43 90L81 75L110 57L109 78L75 95L39 104L10 94Z',orange)+
  p('M11 78L76 32Q109 27 111 59Q95 85 48 93L11 88Z','#ffe3a5')+
  e(50,75,31,15,vanilla,ink)+l('M63 73Q48 56 29 71Q26 83 49 84Q68 81 53 72Q42 68 41 76L48 77','#e48a33',3)+
  e(84,44,22,12,vanilla,ink)+p('M69 45Q72 32 79 19Q94 12 102 43C104 52 67 53 69 45Z',yellow)+e(86,22,11,5,brown,ink)+
  p('M99 57L112 42Q116 61 100 72L92 67Z',red)+leaf(76,45,-98,.6)+fruit(85,34,.67)+l('M21 85V94M28 87V97M36 89V99','#ad611b',1.65),61,104,50);
item('chocolate',
  p('M11 74L55 36L111 60L103 91Q64 108 12 103Z',brown)+
  p('M10 81Q61 86 111 64L108 77Q72 99 12 94Z',vanilla)+
  p('M11 72L50 30Q92 28 111 56Q101 83 10 81Z','#914c32')+
  p('M29 66L56 33Q77 38 95 50L74 78Z',pink)+
  p('M39 57L55 39L90 50L75 68Z','#fa668d','#c54167',1.7)+
  l('M25 57L18 69L36 74M71 93L96 85','#fbe9ad',2.5)+
  repeat(4,i=>rot(-36,36+i*6,34+i*4,rect(33+i*6,26+i*4,7,20,3,brown,ink,1.5)))+
  fruit(92,42,.86)+fruit(104,51,.84),58,104,46);
item('cat',
  p('M21 96Q-2 104 7 82Q23 68 11 63Q2 58 7 70',black)+
  p('M28 48Q19 36 29 10L43 21Q60 12 76 21L91 9Q101 31 94 46L80 67L104 86Q108 110 58 106Q12 112 17 88L36 64Z',black)+
  mirror(p('M31 29L30 17L39 25Z','#f496ac','none')+e(47,39,5,8,gold,'#100d23')+e(48,38,1.9,5,dark)+
    l('M35 49L19 45M35 52L19 53M33 57L21 61','#483349',2))+
  p('M55 47L65 47L60 53Z',pink,'#11102b',1.3)+l('M60 51Q56 58 51 54M60 51Q65 58 70 54','#cb99bf',1.8)+
  e(60,82,34,19,'#a988ae','#230f33')+e(60,68,14,5,'#dcbdda')+
  mirror(e(27,92,10,8,black,ink)+dot(27,92,4,'#b1889d'))+star(78,28,.5),60,105,45);

// 其他（扫帚页）
item('mop',
  rot(10,60,60,
    rect(56,14,9,70,4,purple)+dot(60,12,7,yellow,ink)+l('M59 25V51',white,1.6)+
    p('M46 70Q50 59 62 61Q74 61 77 74Z',teal)+
    p('M48 70Q60 68 74 70Q73 88 88 98L77 102L70 98L69 105L58 106L55 101L52 105L39 103L40 99L28 101Q43 91 48 70Z',teal)+
    l('M55 75Q53 90 41 98M59 76L57 97M65 79L68 94M70 82L76 96',white,4.5)),52,104,32);
item('bin',
  mirror(dot(28,24,11,pink,ink)+dot(29,25,6,'#ffe9c5'))+
  rect(18,23,84,83,23,pink)+rect(24,30,72,47,19,vanilla,'#a7434f',2.8)+
  rot(7,46,53,e(45,53,14,18,black,ink))+e(79,52,10,12,black,ink)+shine(39,44,4)+shine(76,47,3)+
  dot(60,92,17,blue,ink)+repeat(3,i=>rot(120*i,60,92,p('M52 86L59 78L65 83L68 80L69 89L60 87L63 85L59 82L55 89Z','#fff','none')))+
  l('M28 76L28 88M42 26H73',white,2.8),60,105,44);
item('vacuum',
  stem('M17 91Q31 91 31 73C33 54 51 77 62 60','#6e4520','#ffd168',5)+
  group('rotate(-32 76 52)',dot(59,73,11,black,ink)+dot(93,72,10,black,ink)+
    e(75,54,38,33,brown,ink)+e(75,46,38,30,red,ink)+l('M59 19Q75 46 113 45','#642e3d',2.5)+
    dot(73,48,5,ink)+dot(88,59,4.4,ink)+dot(97,30,4,ink)+dot(90,44,3.6,ink)+
    e(46,45,12,20,lime,ink)+repeat(3,i=>rot(i*56-39,49,48,e(48,39,5,16,teal,'#26463c',1.5)))+
    shine(68,30,7))+
  rot(34,22,95,rect(7,89,36,12,5,yellow)+rect(17,83,13,9,4,yellow)),71,87,38,7);
item('brush',
  p('M55 84Q58 44 55 16Q55 3 62 8Q66 13 68 82Z',red)+
  l('M60 15L62 67','#ffc2ce',2.5)+
  p('M54 82Q52 93 37 103L74 104L68 81Z',vanilla)+
  l('M59 89Q56 97 51 100M63 89L62 99','#dc9863',1.8)+rect(52,73,18,13,3,teal)+
  l('M56 78H66',white,1.5),56,105,25);
item('tub',
  stem('M22 85Q8 24 39 15Q63 9 65 39','#315d22','#83ad2c',5)+
  p('M53 45Q60 26 71 35L79 45Z',pink)+e(66,45,14,4,gold,ink)+
  repeat(3,i=>dot(57+i*9,53+i%2*5,2,teal))+
  p('M10 73Q18 105 46 104H88Q107 97 110 70Z',lime,'#365725')+
  e(60,70,51,13,yellow,ink)+e(60,70,45,8,'#f69314')+
  l('M31 67Q45 63 87 68',cream,2.5)+
  mirror(stem('M58 98Q37 80 27 92Q20 103 37 99M28 101Q11 101 15 83','#315d16','#60a218',3)+leaf(30,93,-55,.62)+leaf(19,88,-112,.69))+
  blossom(61,95,.76,'#ffd5da'),60,105,42);
const hardware=(x,y)=>at(x,y,stem('M0 0L0-13L12-15','#5f5360','#b8baca',4)+dot(0,-4,3,red,ink,1.3)+dot(11,-14,3,blue,ink,1.3));
const feet=mirror(p('M38 72L45 78L39 100L42 104L22 104L30 99Z',orange)+l('M32 97L34 89','#ffd029',2));
item('basin',
  feet+p('M44 89L47 52H72L76 89Q61 98 44 89Z',yellow)+
  p('M26 54Q30 81 60 78Q89 81 94 55Z',yellow)+
  e(60,52,34,15,vanilla,ink)+e(60,52,28,11,white,'#674640',1.8)+e(60,53,20,8,silver)+
  hardware(58,43)+l('M51 80V88M37 60Q49 66 71 63',white,2.8),60,103,42);
item('duck',
  feet+e(60,42,24,25,yellow,ink)+p('M54 17Q44 7 58 11Q71 11 67 16',gold,ink)+
  mirror(dot(50,39,3,dark)+e(44,45,4,2.5,'#f49151'))+
  p('M49 47Q58 40 71 47Q62 57 49 47Z',orange)+
  p('M33 67Q33 95 59 95Q86 95 87 67Z',yellow)+e(60,64,28,13,white,ink)+e(60,64,19,7,silver,'#a39c9e',1.5)+shine(49,27,5),60,103,40);
item('bath',
  feet+stem('M21 55L21 24Q21 9 40 16L41 24','#554149','#9f9eae',5)+
  p('M31 26Q39 15 45 19L52 26Z',silver)+e(42,27,10,4,blue,ink)+
  p('M10 61C18 112 103 112 110 61Z',yellow)+
  e(60,58,52,20,white,ink)+e(60,58,44,14,silver,'#9e947f',1.6)+
  l('M23 54Q38 43 87 50M35 87L53 91',white,3.2)+
  e(27,43,6,4,red,ink)+e(38,41,5,3.5,blue,ink)+dot(86,54,5,'#e1f9ff','#fff')+star(98,45,.8),60,104,48);

// 墙面：和已有家装使用相同的 1024×645 场景及门洞锚点，前方留给可摆放家具。
const roomInk='#6c422e';
const roomLeft=(code)=>code+group('translate(975 0) scale(-1 1)',code);
const cloud=(x,y,s=1,c='#fffffff0')=>at(x,y,p('M0 45Q0 25 23 28Q27 2 58 15Q90-15 111 20Q137 10 144 32Q172 28 179 46Z',c,'none'),s);
function door(base,edge,sheen){
  const wood=url('door'),rim=(d,f)=>p(d,f,edge,3.3);
  return p('M8 324Q7 243 49 242T87 316L170 450 85 435Z','#28151f29','none')+
    rim('M15 323Q11 246 55 245Q84 245 82 321L31 345Q16 348 15 323Z',wood)+
    rim('M24 329Q18 256 52 256Q78 256 73 316L26 338Z',base)+
    l('M39 270v60m18-69v58',edge,3)+dot(62,300,6,sheen,edge,2.6)+
    repeat(3,i=>at(34+i*16,355+i*28,rim('M0 0L45 -23L59 -16L58 -8L15 12L0 6Z',wood)+rim('M0 0l45-23 14 7-44 20Z',sheen),1+i*.071));
}
function scene(id,wall,floor,palette,back,front,defs='',boards=true){
  const item=HOME_THEMES.find(row=>row.id==='local-'+id);
  const [wood,doorFace,trim,light]=palette;
  const gradients=grad('wall',wall)+grad('floor',floor)+grad('door',wood)+grad('light','ffffe4 f8eec7 ffdd87',true);
  const boardText=boards?repeat(11,i=>l('M'+(107+i*81)+' 402L'+(-31+i*109)+' 648','#6c392225',2))+
     [435,483,553,633].map(y=>l('M0 '+y+'H1024','#77401d27',2)+l('M0 '+(y+3)+'H1024','#fffce73d',2)).join(''):'';
  const content=rect(0,0,1024,645,0,url('wall'),'none')+back+
     p('M0 476L100 394H875L1024 482V645H0Z',url('floor'),'none')+
     boardText+rect(92,377,791,26,6,url('door'),trim,2)+
     p('M0 0L102 0V400L0 486ZM875 0H1024V500L875 399Z','#28152421','none')+
     front+roomLeft(door(doorFace,trim,light));
  const all=gradients+Object.entries(swatches).filter(([k])=>content.includes(url(k))||defs.includes(url(k))).map(([k,v])=>grad(k,v)).join('');
  save('UI/music-week',id,'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 645" width="1024" height="645">\n<title>'+item.name+'</title>\n<defs>\n'+all+defs+'\n</defs>\n<g stroke-linecap="round" stroke-linejoin="round">\n'+
    content.replace(/></g,'>\n<')+'\n</g>\n</svg>\n');
}
const wood=['ffe28a d78936 9e541c','#d88437','#7d461b','#ffdc80'];
const blueDoor=['fcffff 57d9f5 1b8fc8','#40bce9','#1a6899','#aaffff'];
const balloon=(x,y,s,i)=>at(x,y,l('M0 0C-25 25 20 49-2 68','#fffeef',2.1)+p('M-4 1L4 1L0-7Z',i,'#fff6c2',1.7)+e(0,-26,20,26,i,'#fff7da',2.4)+shine(-8,-37,5),s);
function skyWindow(x,y,size,frame,edge){
  return at(x,y,p('M0 179V91A90 90 0 0 1 180 91V179Z',teal,edge,12)+
    p('M0 179V91A90 90 0 0 1 180 91V179Z','none',frame,7)+cloud(23,82,.79)+
    p('M5 146Q63 96 109 148Q145 120 176 132V176H6Z',lime,'none')+
    stem('M2 90H178M61 12V178M121 12V178',edge,frame,6)+
    rect(-14,171,208,19,7,frame,edge,4)+shine(29,63,12),size);
}
function pennants(y,colors){
  return repeat(3,n=>at(66+n*282,y,l('M0 0Q141 127 282 0','#754223',3)+repeat(7,i=>{
    const x=i*40+21;
    return at(x,Math.round(.00317*x*(282-x)),rot((3-i)*12,0,0,p('M-16-3L16-3L2 40Z',colors[(i+n)%colors.length],'#fffddd',2.3)));
  })));
}
scene('rainbow','63bdf9 90ebff fff7de','3995e7 65ccff bdf5ff',blueDoor,
  cloud(12,64,1.42)+cloud(644,95,1.66)+
  ['#ff93ae','#ffbd75','#fff682','#81ed97','#79edff','#9892eb'].map((c,i)=>
    l('M'+(157+i*20)+' 365A'+(322-i*20)+' '+(259-i*20)+' 0 0 1 '+(801-i*20)+' 365',c,23)).join('')+
  repeat(20,i=>star(102+(i*167)%765,61+(i*49)%247,.62+i%3*.39))+
  cloud(511,234,1.29)+cloud(140,165,1.3)+cloud(23,267,1.68)+
  skyWindow(257,185,.87,'#ffd75d','#b98354')+
  repeat(10,i=>cloud(-44+i*108,306+i%2*12,1.36)),
  roomLeft(at(116,366,balloon(-62,-205,1.27,pink)+balloon(-26,-180,1.47,yellow)+balloon(-51,-140,1.02,teal)+
    repeat(5,i=>e(i*21,108+i%2*14,32,20,white,'none'))))+
  repeat(12,i=>star(170+(i*117)%702,417+(i*47)%148,.55+i%4*.14,'#e9faffbb')),'',false);

const tendril=(x,y,ang,s,color='#5f9c37')=>at(x,y,rot(ang,0,0,
  l('M0 0Q-30 42 14 71T21 143Q0 169-14 137Q-15 122-2 123Q13 124 6 135',color,5)+
  leaf(-11,27,-92,1.3)+leaf(2,61,-5,1.55)+leaf(31,91,38,1.46)+leaf(27,131,98,1.6)+blossom(21,88,.95,'#fff0b5')),s);
const floralBorder=(x,y,s,c)=>at(x,y,leaf(0,0,-100,1.6)+leaf(0,-10,9,1.3)+
   l('M0 0Q8-26-1-52',green,4)+blossom(-4,-49,1.8,c),s);
scene('garden','ebfbba f9ffd5 addd84','b46541 ca8652 eca36d',wood,
  repeat(8,i=>rect(107+i*99,0,33,392,0,'#fffbdd55','none'))+
  repeat(9,i=>e(i*128,4,90,64,lime,'#528f28',2.2))+
  skyWindow(257,112,.97,'#ffd589','#99542f')+
  repeat(6,i=>floralBorder(247+i*41,309,i%2?.65:.87,i%2?'#ffd3ce':white))+
  rect(220,306,255,23,6,orange,'#97541d',3)+
  roomLeft(tendril(109,28,-7,1.24)+tendril(290,26,8,.67)+tendril(192,7,2,.81))+
  repeat(18,i=>e(95+i*47,380,33,19+i%3*7,lime,'#558934',1.9)),
  roomLeft(repeat(6,i=>floralBorder(119+i*23,405+i%3*7,.86+(i%2)*.4,[white,'#ffe274','#ff9aaa'][i%3]))+
    repeat(3,i=>blossom(93+i*19,482+i*23,1.24,['#ffb2d7',white,'#ffe372'][i]))));

const mushroom=(x,y,s,c)=>at(x,y,
  e(1,40,55,11,'#511f222b')+rect(-20,-4,40,43,16,vanilla,roomInk,2.9)+
  e(0,-8,54,14,'#ffdba0',roomInk,3)+p('M-54-9C-43-80 35-79 54-9Q22-1-54-9Z',c,roomInk,3.6)+
  dot(14,-35,12,white)+dot(-20,-23,10,white)+dot(-4,-47,7,white)+dot(34,-18,6,white)+shine(-25,-38,9),s);
function pine(x,y,s,c){
  return at(x,y,rect(-12,-6,24,64,4,'#78402b','#653b31')+
    repeat(3,i=>p('M0 '+(-113-i*38)+'Q-16 '+(-64-i*27)+' '+(-79+i*16)+' '+(27-i*53)+'Q-1 '+(43-i*49)+' '+(79-i*16)+' '+(27-i*53)+'Q15 '+(-39-i*33)+' 0 '+(-113-i*38)+'Z',c,'#7d5938',3)),s);
}
scene('magic','ffeaa9 fff7d7 ffe5aa','b48347 d6a365 eec675',wood,
  repeat(26,i=>rot(24,160+(i*131)%686,110+(i*43)%222,e(160+(i*131)%686,110+(i*43)%222,4,10,'#efa4494f')))+
  skyWindow(389,120,1.07,'#cf8a3e','#804324')+l('M64 70H910','#fff7da',6)+
  repeat(14,i=>mushroom(108+i*59,68,.46,i%2?brown:orange))+
  roomLeft(pine(175,332,1.47,'#d49350')+pine(258,337,.97,'#faba66')+mushroom(353,348,.8,brown)+mushroom(288,356,.6,orange))+
  repeat(10,i=>star(97+i*83,119+(i*63)%225,.92,'#ffbb3f')),
  roomLeft(mushroom(125,407,.91,orange)+mushroom(160,442,.59,brown)+leaf(173,422,-70,2.8)));

const lolly=(x,y,s,c)=>at(x,y,rot(18,0,0,stem('M0 0V103','#a15028','#fff9cd',9)+
  e(0,0,49,49,c,'#912d4d',3)+l('M-25-39C-73 7 8 79 35 9C49-43-35-45-22-1Q-8 23 12 7Q18-9 0-6',white,9)+
  p('M-2 60Q-60 29-35 93L3 66Q57 112 40 42Z',pink,'#a5385a',3)+dot(1,64,10,red,ink,2)),s);
scene('orchard','3be2ca 5bedd7 f8ffe3','90be47 a9cd54 e2e978',wood,
  cloud(50,92,1.38)+cloud(617,102,1.65)+p('M80 330Q271 189 464 290Q644 167 956 330V398H80Z','#39b98d','none')+
  mushroom(485,262,2.3,red)+skyWindow(425,214,.66,'#b8ef75','#5b7729')+pennants(-17,[red,yellow,teal,pink])+
  repeat(13,i=>rect(102+i*63,313+(i%2)*18,49,89,22,i%2?'#ffd7d3':'#fff5d6','#d58666',3))+
  roomLeft(lolly(183,199,1.04,pink)+lolly(244,281,.76,orange)+tendril(98,11,-19,.81)),
  roomLeft(mushroom(137,437,.97,pink)+mushroom(210,394,.64,yellow)+
    repeat(5,i=>floralBorder(73+i*34,498+i%2*45,.91,i%2?white:'#ffb09f')))+
  repeat(13,i=>e(183+(i*123)%651,415+(i*47)%136,4,2,'#fff799')),'',false);

const tree=(x,y,s,canopy=true)=>at(x,y,p('M-44 0Q-8-46-26-224L-109-331L-31-274L-47-421H26L17-214L82-277L28-141L41 0Z','#62362f','#412d22',3)+
  l('M-5-13Q23-129-23-346M7-65L14-91','#95512a',6)+
  (canopy?repeat(4,i=>e(-128+i*76,-282-i%2*44,77,65,'#1a5c38','#28532e',4)):'')+
  repeat(5,i=>leaf(10,-161-i*19,-99+i*35,1.8))+
  repeat(4,i=>e(-64+i*49,-9,42,28,'#145b3f','none')),s);
scene('forest','18342f 19442d 518539','894d40 a5624d ca865a',
  ['ac8155 814a2a 502a21','#694332','#4a2817','#eeb957'],
  repeat(22,i=>p('M'+(20+i*45)+' 0l-13 401h25L'+(56+i*43)+' 0Z','#0d321996','none'))+
  roomLeft(tree(193,380,1.44)+tree(366,389,1.08)+tendril(241,61,-8,1.56,'#639132')+
    repeat(3,i=>e(282+i*76,6,107,92,'#143c24','none')))+
  repeat(7,i=>e(380+i*40,182,6,233,'#ffff9944','none'))+
  skyWindow(210,198,.72,'#b4783f','#472d1d')+
  l('M245 166Q512 346 772 147','#276538',15)+
  repeat(8,i=>at(290+i*65,202+Math.round(Math.sin(i*.45)*51),leaf(0,0,74,1.24)+leaf(12,1,170)))+
  repeat(42,i=>dot(117+(i*187)%725,115+(i*47)%244,1.5+i%3,'#dafe78'))+
  p('M612 0H725L448 399H258Z','#eeff981f','none')+
  roomLeft(mushroom(172,351,.53,orange)+mushroom(212,349,.71,red)+mushroom(322,362,.48,pink)),
  roomLeft(leaf(148,454,29,2.9)+leaf(146,457,-33,2.6)+mushroom(137,443,.72,red)+
    repeat(4,i=>at(140+i*27,448-i*11,rot(-25+i*21,0,0,e(0,0,12,7,i%2?'#d88a26':'#82bd35','#704626')))))+
  repeat(20,i=>star(140+(i*137)%688,273+(i*131)%218,.35+i%3*.12,'#e8ff80')));

function flake(x,y,r){
  return at(x,y,repeat(6,i=>rot(i*60,0,0,l('M0 0L0-19M-6-14L0-9L6-14','#fbffff',2.8)))+dot(0,0,3,'#fcffff'),r);
}
const iceBlock=(x,y,w,h,c)=>at(x,y,rect(0,0,w,h,13,c,'#4098c0',3)+
  p('M4 18Q7 4 30 5H'+(w-8)+'L'+(w-55)+' '+(h-8)+'H15Z','#ffffff47','none')+
  l('M9 24Q9 5 33 7H'+(w-16),white,6));
scene('ice','73d1ef c7efff 8bc5fe','b5ebff f9ffff b3e7ff',blueDoor,
  repeat(6,row=>repeat(8,col=>rect(161*col-(row%2)*82,71*row,158,67,14,'#f4fcff51','#ffffff75',2.6)))+
  repeat(32,i=>p('M'+(10+i*33)+'-5l12 '+(72+(i*41)%65)+' 23-'+(72+(i*41)%65)+'Z','#f1ffff','#c6f4fe',2))+
  repeat(14,i=>flake(132+(i*143)%718,110+(i*83)%209,.5+i%4*.23))+
  at(290,138,iceBlock(-32,0,282,25,teal)+
    iceBlock(-68,14,34,130,blue)+iceBlock(260,14,34,130,blue)+
    repeat(3,i=>iceBlock(-32+i*98,25,93,94,teal))+
    iceBlock(-86,122,401,29,blue)+repeat(4,i=>flake(13+i*67,78,.95)))+
  roomLeft(iceBlock(117,302,189,98,teal)+iceBlock(163,216,111,86,teal)+flake(218,259,1.49))+
  iceBlock(316,315,340,79,teal)+
  repeat(7,i=>p('M'+(320+i*46)+' 311q26-19 56 0v10q-13 42-23 9q-18-24-33 4Z',white,'#b5e9ff',2.4)),
  p('M87 468L249 403H764L954 469L888 561H163Z','#f9ffff79','#fff',4)+
  roomLeft(iceBlock(128,396,103,64,teal)+flake(185,428,1.08)+e(119,460,66,13,white))+
  repeat(18,i=>star(100+(i*177)%834,349+(i*19)%224,.9)),'',false);

if(saved.size!==keys.size+6||keys.size!==27)throw Error('Incomplete home drawings: '+saved.size);
console.log(saved.size+' SVGs '+(checking?'verified':'drawn')+' (27 furnishings, 6 interiors)');
