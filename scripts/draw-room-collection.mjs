/**
 * Room objects, ten materials and the pattern gallery. All strokes are
 * original vector drawings; no HUD, avatar or fixed screen backdrop.
 * node scripts/draw-room-collection.mjs [--check]
 */
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {join} from 'node:path';
import {ROOM_FURNITURE} from '../server/room-furniture.mjs';
import {MODEL_MATERIALS,PATTERN_ROOMS} from '../server/home-model-catalog.mjs';
import {ink,white,dark,cream,green,gold,repeat,grad,swatches,url,yellow,orange,red,pink,lime,teal,vanilla,brown,silver,
  black,purple,blue,p,e,dot,l,rect,group,at,rot,mirror,shine,star,stem,leaf,
  blossom,fruit,shadow} from './home-art.mjs';
import {patternSheet} from './draw-room-patterns.mjs';

const root=fileURLToPath(new URL('../public/legacy/life/',import.meta.url));
const checking=process.argv.includes('--check'),saved=new Set();
const products=new Map([...ROOM_FURNITURE,...MODEL_MATERIALS].map(product=>[product.key,product]));
const colors={...swatches,plum:'fab7e6 f564ad cf1971 8e235b',sea:'a3fcff 33d5ff 1293eb 2f538f',
  grass:'fffbd6 cceca4 9cc769 55833e',paper:'ffffff fffdf3 e0d6dc c7b6be',lemonade:'fffc90 f9e215 d8b410 a77509',
  bubble:'ffd4f4 fe6be0 f617a5 d80f71',pepper:'ff946a f43821 c22020 9c1a0e',dream:'e0c8ff b58afb 8757d8 5f469e',
  apricot:'ffffd2 ffc37d e09449 965334',marine:'cfeafa 4993fe 1865cc 163f82'};
const plum=url('plum'),sea=url('sea'),grass=url('grass'),paper=url('paper'),lemon=url('lemonade'),
  bubble=url('bubble'),pepper=url('pepper'),lavender=url('dream'),apricot=url('apricot'),marine=url('marine');
const edge='#622540',darkPink='#a61a56',cherry='#ff4881',aqua='#bcffff';
function save(folder,id,name,body,viewBox='0 0 120 120',defs=''){
  if(saved.has(id))throw new Error('duplicate '+id);
  const dir=join(root,folder),path=join(dir,id+'.svg');
  const fills=Object.entries(colors).filter(([k])=>body.includes(url(k))||defs.includes(url(k)))
    .map(([k,palette])=>grad(k,palette)).join('');
  // Intrinsic size gives contain-sized shop and album icons the same ratio
  // as placed furniture. Pattern sheets have their own grid dimensions.
  const item=products.get(id);
  const size=folder==='showroom'?' width="'+item.width+'" height="'+item.height+'"':'';
  const svg='<svg xmlns="http://www.w3.org/2000/svg"'+size+' viewBox="'+viewBox+'" preserveAspectRatio="none">\n'+
    '<title>'+name+'</title>\n<defs>\n'+fills+defs+'</defs>\n<g stroke-linecap="round" stroke-linejoin="round">\n'+
    body.replace(/></g,'>\n<')+'\n</g>\n</svg>\n';
  if(/NaN|undefined|Infinity/.test(svg))throw new Error('Invalid shape: '+id);
  if(checking){
    if(readFileSync(path,'utf8').replace(/\r/g,'')!==svg)throw new Error('Drawing differs: '+path);
  }else{
    mkdirSync(dir,{recursive:true});writeFileSync(path,svg);
  }
  saved.add(id);
}
function draw(id,body,rx=41,cy=111){
  const product=products.get(id),folder=product.group?'materials':'showroom';
  save(folder,id,product.name,(rx?shadow(60,cy,rx,Math.min(8,rx*.2)):'')+body);
}
const heart=(x,y,s=.6,color=cherry)=>at(x,y,p('M0 11Q-24-4-12-12Q-5-16 0-7Q8-18 14-9Q19-1 0 11Z',color,edge,1.8)+shine(-7,-8,3),s);
const bead=(x,y,r)=>dot(x,y,r,yellow,'#8d4626',1.7)+shine(x-r*.2,y-r*.48,r*.36);
const buttons=mirror(dot(38,89,2.9,white)+dot(40,87,1,'#96f4ff'));

// Four adjacent dream dens in the guest room (03 03:21); the green bear is
// the fifth catalog variant. Draw ears and expressions separately.
const eye=(x,y,r=6.5)=>dot(x,y,r+3,white,'#6a4444',1.2)+dot(x+1,y+1,r,dark)+dot(x-1,y-2,1.7,'white');
const tooth=(x,y,flip=false)=>at(x,y,group('scale(1 '+(flip?-1:1)+')',p('M-5 0L0 10L5 0Z',white,'#88343c',1.2)));
function den(id,color,ears,eyes,snout='',square=false){
  const head=p('M14 74C13 42 34 28 60 28C90 28 106 49 106 80Q105 110 87 112Q60 116 33 112Q13 108 14 74Z',color,ink,2.4);
  const inside=p('M25 78Q57 65 95 78Q103 110 78 111H42Q20 110 25 78Z',id==='dream-blue'?apricot:'#571948',ink,2)+
    p('M31 101Q57 86 89 101Q85 112 76 112H44Q36 112 31 101Z',id==='dream-blue'?yellow:'#cf4bcd',edge,1.8);
  const teeth=square?mirror(rect(35,76,9,11,2,white,edge,1.2)+rect(39,102,9,9,1.8,white,edge,1.2)):
    mirror(tooth(39,76)+tooth(40,110,true));
  draw(id,mirror(ears)+head+eyes+inside+teeth+snout+shine(29,46,4.7)+shine(24,53,2.5)+buttons,49,111);
}
den('dream-rabbit',lavender,stem('M44 39Q46 23 37 11','#57395e','#a56cdd',5.5)+e(36,10,8,6,lavender,ink),
  mirror(eye(39,51))+mirror(e(55,65,1.7,2.5,white)), '',true);
den('dream-kitty',lemon,p('M37 42L7 17L51 30Z',white)+p('M30 34L17 22L38 29Z','#fc8772','none'),
  mirror(eye(39,50,7))+mirror(e(56,63,1.95,2.65,ink)),mirror(dot(28,69,4,'#fc994c'))+
  mirror(l('M35 37Q40 34 45 36','#845513',1.6)),true);
den('dream-bull',pepper,p('M34 45C12 36 13 18 23 5Q23 23 46 28Z',orange)+
  l('M18 17L25 15M19 27L31 23M24 36L37 27','#973d1c',3),
  mirror(p('M24 43Q25 70 55 53Z',white)+e(39,52,5,5,dark)+dot(38,51,1.4,white))+
  mirror(l('M28 36L51 46','#701c12',2.7)),mirror(e(55,66,2,2.5,white)));
den('dream-blue',marine,p('M33 38L9 19Q30 0 39 19Z',marine)+l('M12 18L33 33','#affbff',2),
  mirror(p('M30 47Q35 34 49 49Z',white)+dot(40,45,3.1,ink)),
  mirror(l('M23 74Q26 62 36 73','#102c75',3))+mirror(l('M55 99L60 97','#9e431d',1.6)));
den('dream-bear',lime,dot(25,29,18,lime,ink)+dot(25,29,10,vanilla,edge,2),
  mirror(eye(39,51,6))+e(60,63,10,6.4,vanilla,edge,1.6)+e(60,61,4,3,dark),
  mirror(e(29,63,6,3.8,'#fba689')),true);

const pinkFeet=mirror(rect(21,83,6,30,2,cherry,darkPink,2));
draw('sweet-dining',mirror(rect(22,35,7,68,2,apricot,ink,2.2)+rect(11,49,7,65,1,apricot,ink,2))+
  p('M9 58H111V74H9Z',pink,darkPink,2)+p('M9 58L25 23H95L111 58Z',paper,edge,1.8)+
  p('M26 59L60 22L94 59L60 95Z',sea,'#0d7a94',1.8)+p('M26 59L60 22L94 59Z',aqua,'#36bdd8',1.2)+
  p('M64 38V6Q57 4 56 13L54 37Z',teal,'#246485',1.8)+blossom(58,10,.78,'#ff4141')+
  leaf(62,20,-2,.65)+shine(66,56,5),51);
const chairLegs=(f,stroke)=>l('M30 62V97M64 55V90M88 72V109M50 79V114',stroke,7)+
  l('M30 62V97M64 55V90M88 72V109M50 79V114',f,3.1);
draw('sweet-chair',chairLegs('#ffafbd',darkPink)+p('M24 60V15L58 4V54Z',pink,darkPink)+
  p('M29 60V20L55 12V54Z','#ff5680','none')+p('M24 60L62 50L94 66V76L50 89L24 74Z',pink,darkPink)+
  p('M24 60L62 50L94 66L50 79Z','#ff6499',white,1.9)+l('M53 13V47','#ffe7e8',2.6),41);
draw('sweet-back',pinkFeet+mirror(p('M22 78L19 9L42 24Q60 14 60 44V84Z',pink,darkPink))+
  rect(22,36,76,57,13,pink,darkPink)+heart(60,57,.76,'#ffec98')+
  rect(14,74,92,25,10,plum,darkPink)+e(60,77,40,9,'#ffe7d6',darkPink,1.8)+mirror(dot(31,89,3,white)));
draw('sprout-chair',chairLegs('#d8cba8','#584b31')+
  p('M51 73Q6 44 18 15Q23 1 44 6Q50 7 54 23L69 54Z',grass,'#3b553d',2.6)+
  l('M22 16Q21 41 47 60','#7fa579',5)+p('M37 65Q42 52 64 48L89 61Q104 69 87 76L68 85Q59 89 48 80Z',lime,'#425936',2.8)+
  l('M42 64Q66 75 73 79','#e3f598',2),40);
draw('sweet-cup',p('M83 41Q121 27 104 60Q94 79 78 73',pink,darkPink,6)+p('M17 32L24 93Q53 108 82 93L90 33Z',pink,darkPink)+
  e(54,30,37,13,white,darkPink)+e(54,33,32,9,brown)+heart(51,67,1.26,white)+l('M29 46L33 72','#fff6fa',4),43,101);
draw('sweet-drawers',pinkFeet+rect(12,10,96,91,4,plum,edge)+rect(8,5,104,12,3,pink,edge)+
  repeat(6,i=>at(18,20+i*13,rect(0,0,84,12,3,i%2?pink:vanilla,darkPink,1.5)+bead(41,6,3)))+
  repeat(4,i=>blossom(22+i*23,8,.46)),48);
draw('sweet-screen',repeat(4,i=>at(4+i*28,0,rect(2,25,5,87,2,apricot)+rect(21,25,5,87,2,apricot)+
  p(i%2?'M0 14L28 6V93L0 101Z':'M0 6L28 14V101L0 93Z',i%2?plum:pink,'#9e3e4f',2)+
  rect(1,38,2,9,0,gold,'none')+rect(1,78,2,9,0,gold,'none')+blossom(15,i%2?27:63,.72,i%2?'#ddd2f7':'#fcfaee')+
  shine(22,53,2.4)+l('M7 87L18 80','#eb80a1',3))),56,111);
draw('check-couch',pinkFeet+
  p('M8 30L98 55L112 84L27 75Z',silver)+p('M8 30L21 22L111 49L98 55Z',paper)+
  p('M12 55L97 80V90L12 71Z',silver)+p('M8 66L101 93L101 111L8 84Z',silver)+
  p('M8 66L21 51L111 77L101 93Z',paper)+p('M99 93L111 76V95L101 111Z',silver)+
  repeat(6,i=>l('M'+(12+i*16)+' '+(34+i*4.5)+'l3 16l-5 15v12','#858294',1.6))+
  l('M11 43L98 68M15 59L103 85','#868091',1.5)+
  repeat(5,i=>dot(20+17*i,46+i*4.7,2,white)),50,105);
const coffee=e(0,2,10,6,white,'#8b6143',1)+p('M6-8Q15-9 9-2Q7 0 6-3',white,'#8b6143',1.5)+
  p('M-8-8L-5 2Q0 5 6 2L8-8Z',paper,'#8b6143',1.2)+e(0,-8,8,4,cream,'#91693d',1.2)+e(0,-8,6.6,3,'#593938');
const novel=p('M0 0L25-10L40-1L12 9Z',blue,'#325c76',1.5)+p('M12 9L40-1V4L12 14Z',white,'#325c76',1.4)+
  l('M8-1L16 4M15-2L21 1','#d4fffe',2);
const book=p('M0-8Q15-11 25-4Q37-9 47-3L42 14Q31 11 20 14Q10 5-4 9Z',pink,'#9e3e33',1.7)+
  p('M0-11Q12-15 25-7Q37-12 47-6L42 10Q30 7 20 11Q9 3-4 5Z',vanilla,'#d5a975',1.15)+
  l('M25-7L20 11M3-8L18-5M2-4L17-1M1 0L15 2M28-5L42-5M28-2L40-2M27 2L40 1','#d2b680',1.3);
draw('cafe',shadow(60,103,42,13)+mirror(l('M60 66Q65 91 49 91Q35 92 40 103Q43 110 47 103M60 78V102Q46 109 55 111','#472236',4.2))+
  e(60,48,50,35,grass,'#6f5a2d')+e(60,44,49,32,'#ebefa7','#657039',1.9)+e(60,44,44,29,'#dce699','#fff7cf',1.7)+
  l('M21 52L91 30M37 66L101 42M42 21L79 63','#fcf8d4',1.2)+at(63,47,novel,.83)+at(70,27,coffee,1.13)+rot(11,41,44,at(17,43,book,.92))+
  group('rotate(-20 33 37)',shine(32,36,4.4)),48,102);

const bow=at(0,0,p('M0 0Q-25-29-24-9Q-29 15-7 6L0 4L15 14Q27 20 23-7Q25-23 0 0Z',pink,edge,2.1)+
  l('M-13-5L0 2L16-6',darkPink,2)+dot(0,0,7,plum,edge,1.6)+dot(-2,-3,2,white));
draw('princess',pinkFeet+
  p('M11 62Q12 14 23 7L43 17Q70 14 77 20L95 4Q109 15 108 59Z',pink,darkPink)+
  p('M20 43Q16 27 24 13L41 25M78 29L93 12Q100 20 100 32',plum,darkPink,1.7)+
  rect(20,24,79,45,9,bubble,darkPink)+mirror(rect(26,27,31,22,5,vanilla,darkPink,1.4)+l('M29 44L33 31','#ffe380',2.6))+
  p('M20 44H99L113 88Q77 109 12 91Z',paper,darkPink)+l('M23 51H98',cherry,4)+
  repeat(7,i=>p('M'+(22+11*i)+' 52h10l'+(-12+4*i)+' 36h-13Z',[plum,vanilla,teal,vanilla][i%4],'#984564',1.1))+
  p('M9 82Q19 92 52 86T112 80V99L9 105Z',pink,darkPink)+mirror(rect(9,77,9,34,4,plum,darkPink)+bead(13,77,5.8))+
  at(60,84,bow,.81)+heart(60,23,.69,'#fff393'),53);
draw('rainbow',pinkFeet+repeat(5,i=>p('M'+(7+i*7)+' 57V49a'+(53-i*7)+' '+(44-i*7)+' 0 0 1 '+(106-i*14)+' 0V57Z',
  [pepper,orange,yellow,lime,sea][i],ink,1.5))+
  e(60,47,17,15,white,ink,1.5)+rect(13,47,94,58,9,sea,'#315690')+
  repeat(3,i=>rect(19,51+i*17,82,15,3,[lime,yellow,pink][i],ink,1.4)+bead(44+i*9,58+i*17,4))+
  star(23,44,.87)+star(93,31,.48),47);
const tallBooks=repeat(5,i=>at(i*9,0,rect(0,i%2*6,8,23-i%2*6,1,[pink,lemon,lime,blue,vanilla][i],ink,1.5)+
  rect(1,14,6,3,0,white,'none')));
draw('pink-library',pinkFeet+rect(11,12,98,92,5,plum,edge)+rect(6,7,108,12,6,pink,edge)+
  rect(18,21,84,54,2,'#8e4c42',edge)+at(19,22,tallBooks)+at(51,51,tallBooks)+rect(15,45,90,4,1,pink,edge,1)+
  mirror(rect(19,78,39,22,4,pink,edge,1.7)+heart(48,88,.37,cream))+at(82,34,coffee,.9)+blossom(34,61,.95)+at(60,11,bow,.53));
const note=(x,y,c,s=1)=>at(x,y,dot(0,0,4.9,c,dark,1)+l('M4 0V-16L11-12',c,3),s);
const pianoKeys=rect(10,60,100,21,1,paper,edge,2)+repeat(12,i=>l('M'+(17+i*7.7)+' 61V79','#6e5e68',1.2))+
  [0,1,3,4,5,7,8,10,11].map(i=>rect(15+i*7.7,59,4.5,11,.4,dark,dark,.6)).join('');
draw('piano',mirror(rect(21,89,8,21,3,plum,edge)+dot(25,106,3,gold,ink,1.5))+
  rect(15,10,90,83,7,bubble,edge)+p('M15 11L28 5H91L105 11Z',pink,edge,1.6)+l('M25 14H98','#ffc6eb',1.35)+
  rect(13,35,94,32,2,'#a21753',edge)+rect(15,51,89,9,2,yellow,edge)+rect(7,60,106,42,5,plum,edge,1.9)+
  p('M17 14H103L113 35H7Z',plum,darkPink,1.4)+
  repeat(7,i=>at(7+i*15,35,p('M0 0H15V7Q7 16 0 7Z',i%2?bubble:sea,edge,.85)))+
  l('M13 50H108M13 54H108M13 58H108','#471344',.85)+l('M14 58Q42 51 60 57T105 57','#ffea26',3.8)+
  repeat(3,i=>blossom(34+26*i,24,.5))+note(39,56,dark,.77)+note(67,56,dark,.8)+note(80,54,dark,.55)+
  pianoKeys+mirror(bead(24,90,4)+dot(43,89,2,white))+dot(60,90,9,pink,darkPink,1.5)+mirror(e(57,91,1.3,2.2,edge))+
  mirror(p('M35 98Q43 112 52 99Q59 114 48 114Q35 116 31 105Z',plum,edge,1.5)+star(20,48,.53)),52,110);
draw('stereo',rect(6,24,108,79,8,marine,'#192750')+p('M8 24L20 14H104L114 24Z',teal,ink)+rect(48,32,24,63,5,sea,ink,2)+
  mirror(rect(10,29,35,70,5,black,'#202553',2.3)+dot(27,45,10,silver,ink)+dot(27,45,5,dark)+dot(27,75,16,blue,'#a6eceb',1.3)+
    dot(27,75,13,black,ink,1.5)+dot(27,75,7,teal,ink,1.4)+shine(25,71,2.9))+
  rect(51,38,18,18,1,black,ink,1)+repeat(4,i=>rect(53+i*4,43+i%3*3,2,11-i%3*3,0,lime,'none'))+
  l('M54 63H66M54 68H66',ink,2)+bead(60,81,7.2),53,103);
const screen=rect(13,15,94,63,7,paper,edge)+rect(19,21,82,51,4,sea,'#274069',2.5)+
  p('M24 70L62 24H82L44 69Z','#ffffff76','none')+p('M49 70L87 24H95L57 70Z','#ffffff4e','none')+
  star(83,37,.72)+star(75,49,.33);
draw('laptop',p('M13 70H108L115 97Q117 108 106 108H12Q3 106 6 97Z',silver,ink)+screen+
  p('M13 78L7 99H109L106 78Z',paper,ink)+repeat(3,i=>repeat(11,j=>rect(19+j*7.5,80+i*4,6,3,1,'#688191','none')))+
  rect(44,93,31,5,2,silver,ink,.7)+e(111,98,6,9,white,ink,1.5),55,107);
draw('aqua-tv',mirror(l('M60 26L40 7',ink,4.5)+bead(40,7,4.8))+rect(3,21,114,95,19,plum,ink)+
  rect(11,33,83,71,12,aqua,edge,2.6)+rect(14,36,77,65,10,teal,ink,1.4)+p('M18 90L54 37H71L28 98H19Z','#ffffff74','none')+
  note(57,81,'#ffffff',1.6)+bead(105,52,8)+bead(105,72,6)+l('M102 88H109M102 93H109M102 98H109',edge,2),0);
draw('canopy',mirror(rect(15,60,7,53,3,pink,darkPink,1.5))+
  p('M8 80H112V108H8Z',plum,darkPink,1.5)+p('M8 80L29 51H91L112 80V96H8Z',paper,darkPink,1.7)+
  rect(23,54,74,16,5,bubble,darkPink,1.2)+mirror(rot(-6,44,65,rect(26,60,33,12,4,vanilla,darkPink,1.2)))+
  p('M10 91H110V101Q102 112 94 101Q86 112 78 101Q70 112 62 101Q54 112 46 101Q38 112 30 101Q18 112 10 101Z',pink,darkPink,1.7)+
  mirror(p('M59 12Q21 25 6 80L18 89Q18 53 60 17Z','#ffadd294',darkPink,1.1)+
    l('M55 17L14 81M55 17L29 70M57 18L36 60','#fff5fa',1.25)+at(17,65,bow,.57))+
  l('M60 8V3',darkPink,3)+heart(60,11,.6,plum)+heart(60,11,.35,white)+
  mirror(star(14,50,.63)+star(34,36,.5)+blossom(23,97,.35)),53,111);
draw('loveseat',mirror(rect(16,75,7,37,2,apricot,ink,1.5))+
  rect(9,23,102,58,13,red,edge,2.4)+repeat(4,i=>repeat(2,j=>dot(28+22*i,38+17*j,2.3,'#be2040','#842336',1.5)))+
  rect(10,68,100,31,6,cherry,edge,2.2)+rect(9,68,102,13,6,red,edge,1.6)+
  mirror(p('M3 58L11 51Q20 42 25 64V95L17 101L3 95Z',pepper,edge,2)+l('M4 68L16 72V95','#ff9598',1.7))+
  heart(60,84,.44,cream),54,110);
draw('peas',e(46,112,34,5,grass,'#216536')+
  stem('M38 108C40 89 13 21 65 13Q103 12 98 37Q95 58 77 46Q66 31 85 26','#397522','#a1eb3e',5)+
  leaf(40,87,-52,1.28)+leaf(39,76,28,1.45)+e(46,102,21,9,green,ink,1.9)+
  l('M84 46V64',green,2)+e(84,76,19,22,'#fff56f5e')+dot(84,76,7,yellow,ink,1.4)+
  p('M66 72Q65 52 84 53Q103 53 102 72Q97 78 92 72Q84 78 77 72Q70 77 66 72Z',pink,darkPink,1.6)+shine(77,57,4),40);
draw('candy-clock',l('M56 12V35',darkPink,2)+dot(58,65,44,pink,edge)+dot(58,65,37,teal,'#964664',1.6)+
  l('M58 66Q60 56 65 60Q75 65 64 76Q45 87 38 66Q34 49 54 44Q82 38 86 63Q94 84 67 96','#ff83a4',7)+
  repeat(12,i=>rot(i*30,58,65,dot(58,28,i%3?1.4:2.9,white,ink,1)))+
  l('M49 41L58 65L85 90',ink,5)+l('M49 41L58 65L85 90',white,1.8)+dot(58,65,5,yellow,edge)+
  at(58,14,bow,.82),0);
draw('rose-phone',p('M23 40L97 41L113 93Q113 106 99 107H17Q6 105 7 93Z',plum,darkPink)+
  e(60,71,34,28,white,edge)+repeat(10,i=>rot(28*i,60,71,dot(60,49,4,plum,edge,1)))+
  heart(60,72,.72)+p('M29 39Q59 25 93 40Q106 50 114 35Q116 11 65 8Q10 8 5 32Q7 48 29 39Z',pink,edge)+
  mirror(rect(8,30,29,20,5,bubble,edge)+shine(19,34,4.3))+shine(42,17,6),53,106);

// Smiling balloons, hanging lantern and floor lamp.
for(const [i,c] of [lemon,bubble,lavender,orange,lime,pepper,sea].entries()){
  draw('smile-'+i,l('M60 87C44 96 80 107 56 119','#75475e',1.3)+p('M60 85L52 94H69Z',c,ink,1.7)+
    e(60,45,40,42,c,ink,1.7)+mirror(e(47,43,2.7,9,dark))+
    p('M47 64Q57 74 75 58Q62 80 47 64Z',white,ink,1.4)+l('M74 57L79 62',ink,1.2)+
    shine(43,14,6.4)+shine(32,20,3.2)+l('M92 29Q98 52 89 58','#ffffff66',2),0);
}
const moon=dot(60,70,42,yellow,'#9a591e',2)+e(78,44,6,5,'#e89617')+e(34,68,4,9,'#e99a20')+
  dot(64,89,6,'#e3931c')+e(87,77,5,8,'#d87c1c')+shine(39,47,7)+shine(49,40,3.2)+
  l('M25 68L28 59M90 54Q94 58 95 64','#fffcd1',2.6);
draw('orbit',repeat(12,i=>e(60,i*6,4.2,4.6,yellow,'#8c571d',1.3))+
  at(-7,44,group('scale(1.13 .6)',moon+rect(53,21,13,10,1,apricot,ink,1.6)))+
  star(11,80,.75)+star(102,103,.38),0);
draw('cloud',e(60,110,19,4,yellow,ink,1.5)+stem('M60 107V35','#996229',gold,4.4)+
  at(0,-10,group('scale(1 .59)',moon))+p('M16 52C-4 45 10 31 21 35Q29 24 46 34Q69 30 68 38Q88 30 95 39Q117 37 114 47Q111 56 76 54Q61 59 47 56Q36 60 16 52Z',sea,'#3a5790',1.8)+
  l('M23 46C17 40 36 36 40 45Q37 50 34 45M70 45C63 51 89 53 84 46','#3981aa',1.7)+star(87,15,.5)+star(23,17,.74),21);
draw('pennant',l('M2 7Q60 111 118 7',ink,2.2)+repeat(7,i=>{
  const x=14+i*15;
  return at(x,59-Math.pow(x-60,2)/62,rot(41-i*14,0,0,p('M-7 0H7L0 48Z',[red,orange,yellow,lime,teal,blue,purple][i],ink,1.7)+
    l('M-4 5H4',white,2)));
}),0);
for(const [name,color,tint] of [['bunny',paper,'#efb7d5'],['jade-bunny',teal,'#fff2b7']]){
  draw(name,mirror(rot(-9,42,39,e(42,28,10,25,color,'#426669',1.8)+e(42,26,4,17,tint)))+
    p('M33 107Q18 66 60 67Q104 65 88 107Z',color,'#43696e',2)+e(60,96,17,16,teal,'#42777e',1.7)+
    e(60,57,32,22,color,'#46747c',1.9)+mirror(dot(48,59,4.5,dark)+shine(47,57,1.5)+e(37,64,6,3,tint))+
    l('M51 67Q56 71 60 65Q66 71 69 67','#4c515d',1.6)+dot(60,64,2.2,dark)+
    mirror(p('M35 88Q19 78 19 94Q24 114 46 111L45 104Q32 103 35 88Z',color,'#456669',1.7)+
      rot(-30,34,106,e(34,107,18,6.6,color,'#41686d',1.9)))+bowAt(),45);
}
function bowAt(){return at(60,80,bow,.37);}

// Materials shown in the six-slot tray (01 16:10), plus the remaining
// three described in the same archive.
const log=at(0,0,p('M8 1L60-3Q78 18 60 30L6 31Z',apricot,ink)+
  l('M16 5L55 2M15 18H45M17 22H31M33 27H60','#a35a23',1.8)+e(10,16,10,15,vanilla,ink)+
  e(9,16,6,10,'none','#995127',1.6)+e(9,16,2,6,'#9b471a')+l('M7 1L11 6','#9d4f20',2));
draw('logs',rot(27,60,60,at(26,9,log)+at(22,44,log)+at(36,78,log))+rot(-30,40,73,at(8,47,log)),49,108);
draw('paint',p('M15 38L26 95Q56 116 95 95L105 38Z',marine,ink)+
  e(60,37,45,18,silver,ink)+e(60,37,40,12,teal,'#185570',2)+l('M15 44Q-3 92 60 87Q116 84 105 42',ink,4)+
  rect(37,81,44,12,4,yellow,ink,2)+p('M17 34Q18 56 34 55V68Q37 78 42 67L43 52Q52 50 57 66T72 66Q72 51 81 61V79Q87 88 91 74L94 49L101 35Q58 51 17 34Z',yellow,ink,1.9)+
  l('M35 49V61M58 57L64 64','#ff5d25',5)+l('M86 54V73','#ec3f8f',6)+
  rot(33,60,43,rect(49,-2,22,28,11,red,edge)+rect(45,22,30,15,1,silver)+rect(44,34,32,12,1,lime))+
  shine(48,38,5)+star(102,17,.61));
const board=p('M8 70Q39 48 51 12L111 32Q93 68 64 90Z',paper,'#58464a',1.9)+
  l('M51 17L105 35','#fff',3.4)+p('M9 70Q35 77 64 90L62 96L9 78Z','#d2bba5','#987569',1);
draw('sheet',at(0,14,board)+at(2,5,board)+at(-1,-5,board),49,100);
draw('woodbrush',rot(-49,62,67,rect(44,45,35,66,13,apricot,ink,3)+
  rect(33,41,58,21,5,apricot,ink,3)+rect(34,34,56,16,1,brown,ink)+
  p('M34 39L26 11Q61 1 97 11L91 41Z',yellow,'#6d3b2c',3)+
  repeat(8,i=>at(34+i*8,11,l('M0 3V23','#a86828',1.5)+l('M2 2V20','#ffd27a',1.3)))+
  l('M51 65V91M38 55H74','#fff4b9',4)+bead(61,97,5)),47,97);
for(const [id,color,stroke] of [['cotton',blue,'#142e70'],['linen',vanilla,'#724729']]){
  const cloth=p('M8 14Q3 0 22 0H65Q89 1 75 28L13 30Z',color,stroke)+
    e(13,15,12,15,color,stroke,2.2)+p('M15 23Q-1 23 9 8Q22 4 21 16Q15 24 12 17L16 14',paper,stroke,1.7)+
    (id==='cotton'?repeat(4,i=>star(29+i*12,8+(i%2)*10,.31)):repeat(6,i=>l('M'+(26+7*i)+' 4v22','#ddad68',1.4)))+
    l('M25 3H57','#ffffffb0',2);
  draw(id,rot(31,60,50,at(13,22,cloth)+at(44,56,cloth,.91))+rot(-51,48,66,at(4,47,cloth)),48);
}
draw('hammer',at(7,10,rot(39,60,56,rect(48,16,24,98,9,brown,ink,3)+l('M55 50V98','#b57951',5)+
  p('M9 12H27L39 17L48 8H75V14Q107 12 115 49Q87 25 77 40L45 42L33 30L20 39H7Z',silver,dark,2.6)+
  e(11,25,8,16,black,ink,2.4)+l('M48 14H67M24 18L30 21','#fff',3)),.89),43);
draw('tube',rot(45,63,58,p('M36 22L87 22L79 79L66 97H50L39 81Z',silver,ink)+
  rect(34,8,56,15,2,silver,ink)+l('M40 14H83',white,3.2)+
  p('M38 31H86L82 69L40 68Z',bubble,edge)+heart(63,51,.87,white)+
  rect(50,91,17,16,2,bubble,ink)+p('M63 117Q49 118 54 110L60 101Q72 115 63 117Z',bubble,darkPink)),48,102);
const nail=p('M47 25H62L56 97L50 110Z',silver,dark,2.2)+rect(35,18,39,12,4,silver,dark)+l('M41 21H60M52 32V77','#fffcff',2.3);
draw('nails',rot(-35,55,77,nail)+rot(17,62,84,at(24,2,nail,.86))+rot(48,52,79,nail));
draw('tape',p('M15 95C-2 81 21 61 56 67Q83 76 84 48Q101 43 105 58Q117 114 15 95Z',yellow,ink)+
  l('M86 53L78 28M101 54L108 29',ink,4)+dot(77,28,8,white,ink)+dot(108,27,8,white,ink)+
  dot(77,30,4,dark)+dot(109,29,4,dark)+l('M89 59Q97 70 102 58',edge,2.4)+
  dot(44,59,37,teal,dark,3.1)+p('M70 53Q69 19 37 34Q14 38 24 64Q32 85 53 73Q64 57 46 49Q31 47 39 61',lime,ink,2.3)+
  p('M42 81Q70 84 89 73L107 89Q95 109 42 104Z',yellow,ink)+
  repeat(6,i=>rot(-4,70,105,at(50+8*i,84,l(i%2?'M0-2v6':'M0-2v11',ink,2)))),50,106);

for(const r of PATTERN_ROOMS){
  const {body,viewBox,defs}=patternSheet(r);
  save('patterns',r.id,r.name,body,viewBox,defs);
}
if(saved.size!==products.size+PATTERN_ROOMS.length)throw Error('Incomplete room collection');
console.log(saved.size+' room SVGs '+(checking?'verified':'drawn')+
  ' ('+products.size+' objects and materials, '+PATTERN_ROOMS.length+' pattern sheets)');
