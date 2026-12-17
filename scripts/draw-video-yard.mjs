/**
 * Independent vector props for the preserved 1024 × 630 yard.
 * Observations: E1 01:54 / 03:28, E2 00:54 / 14:58, E3 02:50.
 * Keep labels inside the props, but hit areas and foot points in local-scenes.
 * No player names, baked-in avatars, screenshots or external font dependencies.
 * Run node scripts/draw-video-yard.mjs [--check] from the repository root.
 */
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';

const output=new URL('../public/legacy/life/yard/',import.meta.url);
const checking=process.argv.includes('--check');
if(!checking)mkdirSync(output,{recursive:true});
const bark='#59321d',edge='#71371b',plum='#4e2858',navy='#26315c',none='none',white='#fffdf2';
const g=(t,art)=>`<g transform="${t}">${art}</g>`;
const xy=(x,y,art)=>g('translate('+x+' '+y+')',art);
const shape=(type,values,fill,stroke,width)=>`<${type} ${values} fill="${fill}"${stroke?' stroke="'+stroke+'" stroke-width="'+width+'"':''}/>`;
const path=(d,f=none,s,w=1.6)=>shape('path',`d="${d}"`,f,s,w);
const oval=(x,y,rx,ry,f,s,w=1.5)=>shape('ellipse',`cx="${x}" cy="${y}" rx="${rx}" ry="${ry}"`,f,s,w);
const box=(x,y,a,b,r,f,s,w=1.6)=>shape('rect',`x="${x}" y="${y}" width="${a}" height="${b}" rx="${r}"`,f,s,w);
const label=(x,y,text,size,color,outline,w=3)=>`<text x="${x}" y="${y}" fill="${color}" stroke="${outline}" stroke-width="${w}" paint-order="stroke" text-anchor="middle" font-family="Microsoft YaHei, PingFang SC, sans-serif" font-size="${size}" font-weight="900">${text}</text>`;
const repeat=(n,fn)=>Array.from({length:n},(_,i)=>fn(i)).join('');
const shade=(x,y,w,h)=>oval(x,y,w,h,'#23371661');
const star=(x,y,r,color='#fff8b5')=>g(`translate(${x} ${y}) scale(${r/10})`,path('M0-10 Q1-1 8 0 Q1 1 0 10 Q-1 1-8 0 Q-1-1 0-10Z',color));
const definitions=new Map();
function grad(id,palette,orientation='x2="0" y2="1"'){
  definitions.set(id,`<linearGradient id="${id}" ${orientation}>${palette.map((c,i)=>`<stop offset="${(i/(palette.length-1)).toFixed(3)}" stop-color="${c}"/>`).join('')}</linearGradient>`);
  return 'url(#'+id+')';
}
function prop(file,title,width,height,...lines){
  const svg=`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" stroke-linejoin="round" stroke-linecap="round">
<title>${title}</title>
<defs>${[...definitions].filter(([key])=>lines.join('').includes('url(#'+key+')')).map(([,value])=>value).join('')}</defs>
${lines.join('\n')}
</svg>\n`;
  const url=new URL(file+'.svg',output);
  if(checking){
    if(readFileSync(url,'utf8').replace(/\r\n/g,'\n')!==svg)throw Error('Yard asset differs: '+file);
  }else writeFileSync(url,svg);
  made.push(file);
}
const made=[];
const gold=grad('gold',['#fff6a0','#ffd338','#dc7620']);
const blush=grad('blush',['#ffe0c2','#fe9f83','#c3375a']);
const wood=grad('wood',['#f2c878','#d28b41','#8c4c1d']);
const moss=grad('moss',['#def652','#83b718','#4f7719']);
const rose=grad('rose',['#ffdfac','#ff7eae','#d51f5d']);
const silver=grad('silver',['#fff','#c6d2ff','#606ea1']);
const honey=grad('honey',['#ffd935','#ff9f00','#bc590d'],'x2=".4" y2="1"');

// The old yard background has a bare tree and no door bitmap. This local
// replacement uses the same honey-coloured boards as the yard exit sign.
const glass=grad('glass',['#85ddda','#399bbe','#286781']);
const cedar=grad('cedar',['#edb451','#be692c','#8b451c']);
prop('treehouse','老树格子屋',132,158,
  shade(66,147,62,9),
  path('M8 145L13 83Q13 30 64 24Q112 18 119 78L123 145Z',wood,bark,4),
  path('M19 138L21 80Q24 37 65 35Q107 35 110 80L112 138Z',cedar,bark,3),
  path('M37 54L35 136M56 40L55 137M75 40L77 137M94 50L97 137',none,'#954716',2.3),
  path('M39 55L38 136M58 41L57 137M77 42L79 137M96 54L99 136',none,'#f9c06d',1.1),
  oval(65,73,25,25,wood,bark,2.8),oval(65,73,19,19,glass,'#ffde87',2),
  path('M50 73H81M65 56V90',none,'#ffdf7b',4),
  path('M52 68L59 62M70 85L78 78',none,'#e5ffff',2.4),
  box(15,100,23,9,4,silver,bark),box(15,122,23,9,4,silver,bark),
  oval(94,112,10,11,gold,bark,2),oval(91,108,3,3,white),
  path('M3 137Q69 130 127 138L129 145Q65 151 3 146Z',wood,bark,2),
  path('M17 34C-1 26 5 11 26 13Q19-3 56 10C67-3 97 1 93 14Q128 4 120 32L104 42Z',moss,'#405f16',2.7),
  path('M17 26Q23 18 31 19M44 11L52 14M98 22Q105 16 114 18',none,'#e6ff8a',3),
  box(28,15,78,30,9,wood,bark,2.5),box(32,18,70,21,7,'#ffedb2'),
  label(67,35,'格子屋',17,'#703610','#fff4c2',2),star(106,33,8));

// The tiny amphitheatre is a strawberry-pink mouth with a bamboo awning.
const awning='#704321';
prop('theatre','百盒汇',110,113,
  shade(55,95,46,9),
  path('M12 71L20 91 28 101 68 99 89 90 98 66Z',wood,bark,2.6),
  path('M18 83L27 100 41 100 31 83M31 83L41 100 50 98 45 83','#f4ccb0',edge,2),
  path('M4 64Q10 35 37 32L62 39 97 76Q90 93 78 95L74 81Q39 87 12 82Q1 81 4 64',wood,bark,2),
  path('M12 66Q10 36 46 24Q83 8 104 58Q106 63 100 69L86 73Q81 47 66 42Q30 33 12 66',gold,awning,2.8),
  repeat(7,i=>path(`M${39+i*6} ${24-Math.round(Math.sin(i*.44)*3)} Q${60+i*5} 23 ${71+i*5} ${44+i*4}`,none,'#b96c21',1.5)),
  path('M17 74Q15 42 43 34C69 26 91 42 90 68Q89 87 61 88H39Q14 88 17 74',blush,'#773031',2.2),
  path('M25 67Q26 39 51 39Q78 39 82 63Q71 78 50 78Q29 78 25 67','#7e151e','#a13c2e',2),
  repeat(8,i=>path(`M${30+i*6} ${54-Math.floor(Math.sin(i*.45)*10)}l2 16 2-17`,'#cb352d','#a62621',1)),
  oval(53,69,26,8,'#da943c','#87312b',2),
  path('M29 70Q42 77 79 68M40 77L46 63M57 77V62M68 76L64 64',none,'#f7c660',1.4),
  path('M12 68Q10 24 53 25Q91 20 94 69L84 70Q72 42 64 46L58 42 51 45 45 42 37 47 32 46 22 65Z',gold,'#ab551e',1.7),
  path('M18 67Q12 48 41 34L38 47Q29 67 18 67M65 36Q84 42 86 68Q70 60 65 36',rose,'#ce4c31'),
  path('M10 43Q31 9 73 18L82 31Q40 25 20 53Z','#117fba','#1a6173',1.4),
  repeat(13,i=>g(`translate(${10+i*7} ${Math.round(38-28*Math.sin(i*.17))}) rotate(${(i*117)%80})`,box(-2,-4,5,9,1,['#34bbda','#ffe419','#f96072','#7efaab'][i%4]))),
  [...'百盒汇'].map((v,i)=>g(`translate(${[29,46,64][i]} ${[39,31,29][i]}) rotate(${[-32,-16,5][i]})`,label(0,5,v,16,'#ffec3d','#347895',2))).join(''),
  path('M45 101Q45 86 59 94Q63 83 77 91Q95 88 91 97Q81 105 45 101',moss,'#53651b'),
  path('M53 95Q58 92 62 96Q69 89 78 94',none,'#c0de42',2),star(17,45,7),star(75,16,6));

// Farm sign sits on the blank flower post already painted on the base map.
const straw='#7b4015';
prop('farm','农场',160,150,
  shade(47,137,50,10),
  path('M26 77L38 137 49 135 39 76Z',wood,bark,2),
  path('M2 73L89 63 95 69 91 78 3 89Z',wood,straw,2.2),
  path('M85 66L95 64 90 70 102 72 87 75M3 69L-4 74 4 74 1 82 11 80 2 85 14 86 18 74Z',gold,straw,1.1),
  path('M20 67Q8 71-4 64L-4 88Q4 91 18 87L15 96Q28 91 31 96Q43 107 69 97Q77 92 93 93L77 76 74 65 54 65Z','#9f481c',bark,2),
  path('M26 66L56 60Q63 83 95 91Q78 110 58 107L52 111 4 103Q22 94 26 66',grad('coat',['#ffaf3c','#e46a17','#9c410f']),edge,2),
  path('M30 71L27 96M38 76L37 94M52 77Q59 94 73 99',none,'#f7a13a',3),
  path('M19 61Q29 66 53 57L62 68Q36 79 18 70Z','#66569c','#493554',1.9),
  path('M21 68L5 86 7 76-5 71 17 61Z','#7553a6','#4c3041'),
  g('translate(29 45) rotate(-23)',
    oval(0,1,34,27,grad('cheek',['#fae0aa','#e3a96c']),bark,2.3)+
    oval(-22,10,8,6,'#fa8472')+oval(22,10,7,6,'#f78868')+
    path('M-20 0Q-14-6-9 0M9-2Q14-8 20-3M-17 10Q2 26 19 7M-14 10L-19 15M-7 13L-9 19M1 14V20M10 12L12 17M15 9L18 14',none,'#673a29',1.7)+
    path('M-4 7Q0-3 18-3L5 9Z','#ee781b','#9c4217')+
    path('M-29-8L-30-31-20-27-21-37-11-34-7-42 8-36 18-41 20-35 27-34 29-14Z',gold,straw,2.5)+
    path('M-30-20Q-1-29 29-20L32-10-31-7Z','#ba2740','#821731',2)+
    path('M-42 6L-52 0-44-7-49-9-33-18-24-15-10-21 6-19 22-21 44-10 40-9 49-3 42 1 42 9 36 8Q14-18-31 1L-41 12Z',gold,straw,2)+
    path('M-43-4L-35-5M-28-12L-25-7M-8-17L-9-13M18-16L16-10M38-6L35-3M-21-29L-16-23',none,'#b3811a',2)),
  g('translate(103 78) rotate(-10)',label(0,7,'农场',19,white,bark,4)));

// Blue comet roof, lilac paving stones and a little two-storey doorway.
// The right edge of the house deliberately runs off the edge of the stage.
const wall=grad('wall',['#fff9ce','#ffe2a5','#be8540']);
const amethyst=grad('amethyst',['#d8d9fd','#aa95db','#7063ac']);
prop('spirit','精灵小屋',212,176,
  shade(151,156,64,14),
  g('translate(39 88) rotate(8)',label(0,5,'精灵小屋',14,'#fcf0fd','#76546c',3.1)),
  path('M80 124L43 92',none,edge,3),
  repeat(6,i=>oval(82+i*25,138+Math.round(16*Math.sin(i*.51)),23,16,amethyst,'#4e4281',2)),
  path('M76 127Q81 85 87 77L196 72 211 97V144C189 159 97 159 78 139Z',wall,'#67391d',3.4),
  path('M79 108Q113 69 160 100L184 111 209 105V136L190 141 192 127 176 127 166 116 134 115 128 128 110 111Z','#b0774e'),
  path('M86 144V125C87 101 120 98 123 125L124 149Z',wood,'#632719',3),
  path('M90 143L91 123Q96 99 113 118L119 128V146Z',grad('door',['#956acb','#dca3e9']),'#3f2852',2),
  oval(111,134,2.5,3,gold,edge),oval(108,109,5,6,gold,bark),
  path('M131 119Q132 114 143 120L141 131 132 131ZM177 126L194 123 195 135 177 139Z',gold,'#6d381a',2.3),
  path('M73 86Q57 109 68 114Q94 103 100 82Z','#1572bb',navy,2),
  path('M69 109L73 88 85 69 87 79Z','#5ff6ff'),
  path('M76 67Q84 35 116 19C159-1 216 14 234 57L228 101Q211 119 178 125L143 124 126 115 103 110 87 95 99 98 78 85 84 69 70 75Z',
    grad('cap',['#3a3475','#6350a2','#9678c4','#484095'],'x2=".43" y2="1"'),navy,3.4),
  path('M89 63Q90 49 103 48L111 48 122 36Q149 28 156 45Q180 42 183 63L187 90 160 67 136 64Q111 82 112 64L102 74Z','#493880'),
  path('M104 98Q98 72 122 61Q132 59 139 51Q149 41 155 55Q171 46 174 69L158 90 131 86 122 99Z','#9278be'),
  path('M74 74Q79 52 98 43L88 55 112 53 140 39Q111 63 108 68L94 92Q89 84 92 67ZM117 85Q122 66 139 59L133 75Q144 87 163 84Q190 78 211 61L193 87 210 82Q205 95 188 108L205 106Q179 129 143 121L155 104Q139 104 130 89Z',grad('ice',['#cbffff','#7ce7ff','#49bcee']),'#4261ae',1.6),
  path('M82 68L89 58 105 55 93 62ZM148 94L175 88 198 75 174 97Z','#f0fffa'),
  oval(187,39,6,12,'#efeafa61'),oval(128,30,9,4,'#c8b7f9aa'),oval(150,25,3,2,'#e9e5f9'),
  star(112,35,6),star(181,27,10,white),star(195,63,6,white),star(142,111,8),star(103,108,4),star(158,29,4));

// The garage road is not part of the chalkboard at x=700. The track,
// striped curb and post are one low, non-blocking foreground landmark.
prop('garage','跑跑车库',297,126,
  path('M40 41L160 13 304 103 211 173 95 125Z',grad('lane',['#f9cb8f','#fff2cb','#bb884a']),'#b4814b',2),
  path('M54 40L103 26 129 41 119 50 130 56 174 44 159 29 170 26 235 74 209 82 174 63 153 68 202 101 131 123Z','#88d27e'),
  path('M73 39L105 31 114 39 98 55ZM122 65L161 53 169 57 149 76ZM172 89L197 74 213 78 193 101Z','#ffe37d','#e2b947'),
  path('M79 42L109 33 99 48ZM133 65L166 57 150 72Z','#f17f16','#d27623',1),
  path('M133 19L162 12 306 100 274 111Z','#232027','#632e19',1.8),
  repeat(7,i=>xy(135+i*21,18+i*13,path('M0 0L12-3 17 19 6 12Z','#ffde33'))),
  box(37,48,9,50,3,wood,bark,2),box(77,61,11,61,4,wood,bark,2),
  g('matrix(1 .365 0 1 6 2)',
    box(2,0,91,46,5,'#183257',bark,3)+
    box(0,1,88,43,5,grad('blue',['#064d88','#1169a6','#11618b']),'#44def7',3)+
    path('M6 6H82',none,'#8de8ff',1.4)+
    label(44,30,'跑跑车库',19,'#f8fb97','#153f59',3)));
prop('exit','离开小家',54,51,
  shade(26,43,21,6),
  path('M6 22H47L45 37Q29 51 8 38Z',wood,edge,2),
  repeat(7,i=>path(`M${8+i*6} 30l-1 8`,none,'#784321',1.4)),
  oval(26,25,22,18,'#eda854',bark,2),
  oval(26,22,20,17,grad('exit',['#fff5c3','#ffda65','#dc8122']),'#fff6b8',2.5),
  oval(26,21,14,11,'#fff8cd','#ffc544'),
  path('M16 15L20 18 33 10 39 15 26 24 30 27 14 28Z','#e7401c','#a73212',1.4),
  path('M22 20L32 13',none,'#fc9d42',2));

const bee=()=>oval(0,1,11,10,'#ffe69d',bark,1.8)
  +path('M-1-7C7-15 6-19 0-15L-4-10Q-13-16-10-10L-5-5','#dffeff',navy,1.2)
  +path('M1-8Q7-10 11-6L16 2 12 1Q11 10 1 10Q5 0 1-8',bark)
  +path('M4-7Q11-2 6 7',none,'#ffb214',3)+oval(-3,3,8,7,gold,bark,1)
  +oval(-8,3,1,1.3,bark)+oval(-3,4,1,1.3,bark)+oval(0,7,2,1.5,'#ff9146');
prop('bee','小蜜蜂',34,32,xy(14,18,bee()));
prop('hive','蜂巢储物柜',84,134,
  path('M38-2V45',none,bark,3),path('M39 4V44',none,'#db9745',1),
  shade(41,121,29,5),
  path('M23 63Q23 49 35 48Q36 43 30 40Q31 36 37 39L43 34Q49 37 42 46Q57 45 61 55Q71 57 73 74Q79 79 71 93Q70 107 58 112Q54 120 38 120Q14 117 11 101Q2 94 8 82Q5 64 23 59Z',honey,'#773711',2.4),
  path('M16 62Q32 68 61 55M10 79Q44 84 71 74M11 98Q40 103 72 91M23 112Q45 113 61 108',none,'#c16d16',2),
  path('M16 67Q32 69 41 64M14 82Q25 85 39 82M15 101Q29 105 39 103',none,'#ffdf65',2.7),
  oval(47,83,17,19,'#864204','#f59a22',2),oval(50,84,14,16,grad('hole',['#46200b','#823b0c'])),
  repeat(3,i=>g(`translate(22 ${71+i*14}) rotate(-6)`,label(0,3,'储物柜'[i],12,'#88441e','#f8aa25',1.7))),
  oval(32,57,6,2.3,'#ffeca0'));
prop('wing','梦想之翼',112,72,
  g('translate(54 44)',oval(0,0,17,16,'#d6fffd50','#e4ffed',2)+oval(-6,-6,5,3,white)+path('M-9 9Q4 16 12 4',none,white,2)),
  [1,-1].map(dir=>g(`translate(55 43) scale(${dir} 1)`,
    path('M4 0Q12-28 50-34Q49-22 41-20L51-19Q49-12 36-9L44-7Q38-3 29-3Q28 2 19 0Q14 6 4 0',grad('wing',['#fff','#ebf6ff','#b6c7db']),'#99b5ca',1.2)+
    path('M18-12Q31-23 44-27M21-7L40-15M12-2Q12-10 20-13',none,'#bccfe0',1.5)+
    path('M7 0Q35-31 46-30Q18-22 7-2',white))).join(''),
  star(45,48,6),star(82,15,5),star(17,16,5));
prop('paper','小家黑板报',140,78,
  [[27,13,-9],[59,7,3],[87,13,-2],[104,34,4],[36,42,7]].map(([x,y,a],i)=>g(`translate(${x} ${y}) rotate(${a})`,
    path('M0 0H22L19 17 16 20H-3Z',i%3?'#fbf5d5':'#d9c7b5','#604932',.6)+
    path('M16 19L16 15H20M4 7H16M4 11H14',none,'#a9947c',1)+oval(11,1,1.7,1.5,'#b6441b'))).join(''));
prop('guide','小花攻略',43,45,
  repeat(5,i=>g(`rotate(${i*72} 21 22)`,oval(21,13,10,11,rose,'#a73535',1.4))),
  oval(21,22,13,12,'#ec0060'),label(21,33,'?',30,'#fffe29','#b01b07',3.5),star(11,13,4));

// The music showroom entry is a tiny shell stage. Key groups include
// black keys; the drummer is a placard, not an extra scene character.
const pink='#dc365e',drum='#813719';
const keys=(n,x,y,w,h)=>xy(x,y,box(0,0,n*w,h,1,'#fffbee','#76513e',1.5)+repeat(n-1,i=>
  path('M'+(i+1)*w+' 1v'+h,none,'#938591',.8)+
  ([2,6].includes(i%7)?'':box((i+1)*w-w*.27,0,w*.54,h*.62,1,grad('black',['#151525','#4f4753','#25232d']),'#31252f',.8))));
const note=(x,y,s,a)=>g(`translate(${x} ${y}) scale(${s}) rotate(${a})`,
  path('M0 1V-21Q4-16 7-17L6-12 2-14V1Z',rose,'#701238',2)+oval(-3,0,5,3.2,'#ff797f','#781536',2));
const gifts=(x,y,c,d)=>xy(x,y,box(0,0,25,20,2,c,bark)+box(-2,-3,29,7,2,d,bark)+
  box(10,-3,5,23,1,d,bark,1)+path('M13-5C-9-20-6-4 13-4C38-22 27-4 13-4',none,d,3));
const tom=(x,y,n)=>xy(x,y,box(-n,-6,2*n,15,4,grad('drums',['#fff499','#cd6130','#952620','#ffdb75']),drum,2)+oval(0,-7,n,4,white,drum));
prop('music','打造音乐样板房',178,160,
  shade(89,143,88,14),
  path('M11 119Q-4 61 51 34Q112 7 155 64Q173 82 161 126Q91 152 11 119','#fffae7',plum,3),
  keys(16,20,76,8.5,33),
  path('M8 98Q-2 66 54 33Q19 69 19 103L9 120 16 132 39 120 26 98 54 60Q64 47 81 46Q106 36 144 96L155 106 137 122 145 141 168 123 161 98Q177 65 132 44Q98 14 53 33Z',blush,'#cf4461',2),
  path('M13 97Q13 69 45 49M158 101Q160 68 125 47',none,'#ffd2bb',4),
  oval(88,122,78,25,rose,'#af3f44',2.6),
  oval(87,114,62,18,'#f5c0b3','#d5656a',1.6),
  repeat(11,i=>oval(18+i*14,Math.round(119+Math.sin(i*.316)*18),2.8,3.1,'#ffffb8','#fc8841',.9)),
  path('M19 99Q85 47 161 99M43 66Q91 39 129 68',none,'#fbd152',1.4),
  box(68,54,34,31,6,gold,'#b5630d',2),
  path('M64 60L70 54H83L81 60M87 59L86 54H101L104 60',gold,'#a7640f',1.1),
  oval(73,75,2,3,bark),oval(89,75,2,3,bark),oval(96,78,4,2,'#ff886a'),
  path('M79 79Q82 85 85 79M54 96L64 71M104 95L119 75',none,bark,1.5),
  repeat(2,i=>g(`translate(${i?125:46} 80) rotate(${i?-9:10})`,
    path('M0 27V-11M-8 30L0 25 9 30',none,'#6e4637',2)+oval(0,-8,16,4,gold,edge,1.1)+oval(0,-11,5,2,'#fff297'))),
  tom(73,89,12),tom(101,89,12),tom(59,103,11),tom(115,103,12),
  oval(87,111,17,17,gold,drum,2),oval(87,110,14,15,white,'#be8646'),oval(93,105,3,4,'#fff'),
  g('translate(61 128) scale(1 .75)',keys(12,0,0,4.4,15)),
  g('translate(55 138)',keys(14,0,0,4.67,13)),
  path('M50 151Q85 154 125 151',none,'#7578ba',3),
  gifts(17,127,'#229bde','#87edcc'),gifts(134,127,'#fa3152','#b0ffab'),
  note(50,23,.89,25),note(104,58,.8,16),note(30,108,.52,-20),note(149,108,.61,18),
  [...'打造音乐样板房'].map((c,i)=>g(`translate(${[16,35,57,83,109,131,151][i]} ${[64,45,32,28,32,45,63][i]}) rotate(${[-52,-37,-18,0,16,34,47][i]})`,
    label(0,10,c,23,'#761537','#500f24',6)+label(0,7,c,23,'#ff4e96','#fce3d7',2.1))).join(''),
  star(133,69,6),star(22,104,6),star(62,35,5));

prop('can','浇水壶',74,55,
  shade(29,47,21,4),
  path('M9 11Q-4 6 3 25Q6 34 18 31L18 24Q5 22 9 16L23 21V11Z','#eb4a11','#9c2611',2),
  path('M33 30L56 9 65 18 39 41Z','#fd6710','#853311',2),
  g('translate(58 13) rotate(35)',box(-12,-4,24,11,4,gold,'#88390c')+oval(0,-4,13,4,'#fae337','#b75a12')),
  path('M11 11L39 8Q45 24 40 45Q24 49 12 43Z',grad('can',['#ef220b','#ff4a17','#e82107','#ae1900'],'x2="1" y2=".2"'),'#ad3414',2.3),
  oval(26,10,15,3,'#b0350b','#eb3b16'),path('M18 16L19 30',none,'#ff9459',3));
const vine='#72930e';
prop('vine','梦想之藤',114,155,
  ['M51 151C19 122 87 103 46 67C25 53 36 24 53 22C68 19 64 42 52 33',
   'M49 150C102 126 91 85 49 74C9 62 66 24 56 5',
   'M48 149C51 118 15 124 15 101C15 86 32 84 29 103L23 98',
   'M48 97Q58 69 29 68C-5 69 2 100 13 87',
   'M74 130C117 136 109 98 94 104C88 107 91 118 99 113',
   'M56 80C82 75 101 44 81 43Q74 43 75 54'].map((d,i)=>
      path(d,none,vine,i<2?7:4)+path(d,none,'#c8f04a',i<2?3:1.8)).join(''),
  [[53,15,1],[51,39,-1],[56,70,1],[47,99,-1],[52,137,1],[77,97,1],[34,126,-1]].map(([x,y,s])=>
    g(`translate(${x} ${y}) scale(${s} 1)`,path('M0 0Q0-21 24-13Q19 1 0 0',moss,vine,1.8)+path('M0 0L13-9',none,'#e0ef8f',1.7))).join(''),
  star(91,89,5),star(19,52,6),star(71,27,5));
// Loose interactive props from the recorded yards. Keep the house foundation
// untouched so visitors can see the same rooms, shadows and companions.
const lacquer=grad('seal',['#ff9891','#ee0922','#d1031b','#aa0110']);
prop('heart','爱心',64,57,
  path('M32 54C25 47 3 37 3 19C3 1 24-2 32 11C43-2 62 2 61 19C61 35 44 47 32 54Z',lacquer,'#560f0d',3),
  path('M13 33Q27 46 45 32Q38 43 32 47Z','#b81c29'),
  g('rotate(-28,16,15)',oval(16,15,6,4,'white')),oval(25,16,2.7,2.7,'#fff8de'),oval(49,10,3.5,2,'#ffbbb6'));
prop('leaf','小家经验',46,53,
  path('M5 44Q-2 7 41 4Q42 34 5 44Z',moss,'#36552c',2.8),
  path('M5 50Q11 29 31 14M13 34L28 27M20 25L19 16',none,'#4c7414',2.3),
  path('M8 30Q9 16 25 12Q14 18 8 30Z','#effd99'));
prop('petal','小红花',49,51,
  repeat(5,i=>g('rotate('+(i*72)+' 24.5 25.5)',oval(24.5,12,10.5,11.5,rose,'#d72e57',1.4))),
  oval(24,26,8.7,8.7,gold,'#e17c16',1.5),oval(22,23,4,2,'#fff1a1'));
prop('joy','快乐',48,48,oval(24,24,22,22,gold,'#623007',3),
  oval(15,19,3,5,bark),oval(33,19,3,5,bark),path('M9 27Q23 48 39 26',none,bark,3),
  g('rotate(-20 14 8)',oval(14,8,5,2,'#fffbe4')));
const token=(x,y)=>xy(x,y,oval(0,0,18,18,gold,'#c56208',1.6));
prop('yuan','盒币',48,45,token(18,19),token(29,26),label(29,32,'币',17,'#fff8a8','#dc8809',2));
prop('sweep','清扫垃圾',78,97,
  path('M33 8Q33 0 39 1Q43 1 42 7L39 61H33Z',wood,bark,2),
  path('M25 59L45 58Q56 78 72 83Q39 103 6 87Q23 84 25 59Z',honey,bark,2.5),
  path('M26 72L17 87M29 73L26 89M35 70V92M41 71L45 90M47 73L54 88M50 77L60 86',none,'#9a5507',1.8),
  box(23,56,24,9,4,'#d53629',bark),box(26,60,18,2,1,'#fffb61'));
prop('litter','打扫卫生',103,60,shade(53,47,49,10),
  g('rotate(16 56 35)',
    box(30,20,62,26,2,'#a7a4a6','#604940',2),box(27,15,62,26,2,'#fff7ea','#604940',2),
    box(32,19,26,14,1,'#ababbd'),repeat(4,i=>box(62,20+i*4,21,2,0,'#9f9495'))),
  g('rotate(-38 31 26)',box(7,18,47,17,8,'#3baad5',bark,2),box(35,17,13,19,2,'#e0eff4','#3b78a4'),
    box(4,21,6,12,1,'#dd1220',bark),box(10,22,21,4,2,'#9be6fb')),
  g('rotate(12 74 15)',box(59,2,34,25,4,silver,'#624849',2),box(63,6,25,14,2,white,'#a38f9a',1.5)),
  g('rotate(-25 20 42)',box(6,34,28,18,8,'#dc270d',bark),oval(17,43,6,9,honey),oval(32,43,4,8,silver,bark)),
  g('rotate(-18 51 45)',box(38,38,25,12,2,gold,bark),path('M40 43H61',none,'#fffdb0',2.3)));
prop('packet','压岁钱',66,46,box(2,2,62,42,4,'#ff171d','#9e070e',2.7),
  path('M4 5L33 26L62 5','#e40812','#8e151c',2.6),oval(33,24,6,6,gold,'#bb6204',1));
prop('fortune','送福',129,126,
  path('M6 111Q0 55 25 42Q57 0 104 45Q125 53 122 110Z',white,bark,2.3),
  box(32,12,65,41,19,'#131c23',bark,2.5),box(55,4,18,16,4,'#326932',bark),
  box(28,27,74,8,4,gold,edge),oval(65,27,8,9,'#ee3034',bark,2),
  repeat(2,i=>xy(i?109:20,35,oval(0,0,9,10,gold,bark,2)+oval(0,0,5,5,'#e62f26'))),
  oval(64,67,52,39,'#ffad74',bark,2.2),
  path('M36 59Q42 52 48 59M81 59Q87 52 93 59',none,'#332733',4),
  path('M14 92Q2 113 22 121L26 110Q65 129 105 110L108 121Q127 114 115 92L101 61Q62 48 28 62Z','#301826',bark,2),
  oval(65,86,45,28,'#fa5143',bark,2.5),path('M33 83Q62 92 98 81Q67 109 33 83Z','#8b1a1f'),
  oval(63,65,8,6,'#ffc28c',edge,2),oval(102,73,4,4,white));
prop('sharebox','领取分享使者',83,78,
  shade(42,67,37,9),
  path('M8 27L75 26L74 56L43 74L9 57Z','#028adb','#143c73',3),
  path('M43 34L74 28L74 56L43 73Z','#044999'),path('M20 31L31 36V67L20 61ZM54 41L65 34V62L54 67Z',gold,'#955021',1.5),
  path('M3 20L42 5L80 20V32L43 49L3 31Z','#29b3fb','#134383',2.5),
  path('M4 21L43 37L80 21M43 38V47',none,'#1e66a5',2.6),path('M6 19L42 6L79 19L44 34Z','#98eeff'),
  path('M16 24L55 10L67 14L28 29ZM24 11L66 25L57 30L14 15Z',gold,'#d3801a',1.1),
  path('M41 20Q15 17 22 6Q27-2 41 18Q50-4 60 4Q70 11 41 20Z',honey,'#c76a11',1.8),
  path('M28 7L35 14L26 11ZM51 13L58 6L59 9Z',white),star(12,20,7),star(70,24,5));
// Sapling, fruit, hive jars, and the missing due-north bee costume.
const lime=grad('lime',['#e3f982','#80c724','#368b21']),apple=grad('apple',['#ffadb0','#fb4b40','#c01f3e']);
prop('fruit','果实',68,66,shade(33,60,25,5),
  path('M32 26Q1 16 6 40Q12 62 30 60Q47 66 57 46Q69 17 32 26Z',apple,'#85152c',2.8),
  path('M24 27Q33 32 43 26M34 26Q33 8 23 6',none,bark,4),
  path('M34 22Q34 2 61 5Q53 27 34 22Z',lime,'#407819',2.7),
  path('M35 22L52 12',none,'#449a1c',2.4),oval(16,34,4,5,white),star(48,34,6));
prop('seed','幸福种子',62,62,shade(31,54,26,5),
  path('M28 11Q26 21 16 25C-19 46 30 71 51 47Q65 30 28 11Z',grad('seed',['#ffdf8e','#dd8525','#c54e16']),'#813808',2.8),
  path('M29 14Q33 5 55 6Q52 23 29 14Q4 24 7 3Q25 0 29 14Z',lime,'#358423',2.5),
  path('M29 47C-1 34 25 19 29 32C33 17 59 35 29 47Z','#ff648d','#a11946',1.6),oval(20,31,3,1.8,white),star(50,23,6));
prop('honey','蜂蜜',62,66,shade(31,60,24,5),
  path('M16 11H46L45 20Q60 31 53 55Q51 61 31 61Q10 61 8 54Q3 30 17 19Z',grad('glas',['#fffed7','#ffdd6b','#ed8712']),bark,2.8),
  path('M12 29Q20 23 31 29Q43 36 50 29Q56 40 50 54Q32 62 12 53Q6 40 12 29Z',honey,'#c15d13',1.6),
  path('M11 7Q32 1 51 7L52 17Q34 22 10 17Z','#ef6652',bark,2),
  repeat(4,i=>path('M'+(15+i*10)+' 8l2 9',none,'#fff3bd',2)),oval(31,42,16,13,'#fff7b5','#ba570a'),
  xy(31,42,g('scale(.77)',bee())),star(13,26,5),star(48,45,4));
const stripe='#432612';
prop('bee-n','小蜜蜂帽 · 背面',146,140,
  path('M56 35Q35 3 22 10M85 34Q101 4 124 9',none,stripe,5.2),oval(21,11,9,8,stripe),oval(124,11,9,8,stripe),
  path('M60 35Q27 10 37 3Q49-6 71 27Q89-7 105 4Q116 15 83 34Z','#bdefff','#728974',2),
  path('M29 29Q61 21 117 31Q145 36 140 97Q138 134 112 136H31Q5 128 5 82Q5 38 29 29Z','#ffb309',stripe,3.5),
  box(14,35,119,96,36,stripe),box(26,46,96,77,28,'#ffb414',stripe,3),
  box(37,53,74,64,23,'#37200f',stripe,2),path('M63 79Q71 62 84 79L74 116Z','#150e0d',stripe,2),
  oval(52,60,9,3,'#7a4a27'),oval(68,61,4,2,'#77442a'));
console.log('Yard: '+made.length+' landmarks · '+made.join(', '));
