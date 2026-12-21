/**
 * Original two-sided festival masks: fourteen creature silhouettes and six
 * grades. No game HUD or third-party images. Use --check to verify the set.
 */
import {readFileSync,writeFileSync} from 'node:fs';
import {bossMasks,expeditionCatalog} from '../server/expedition-catalog.mjs';

const out=new URL('../public/legacy/canvas/yinwei/assets/kunta-equipment-v1/',import.meta.url);
const check=process.argv.includes('--check');
const dark='#322338',pale='#ffefc2',white='#fffef7',wine='#85213d';
const skin='url(#skin)',gold='url(#rim)',jewel='url(#gem)';
const path=(fill,d,w=3.1,stroke=dark)=>'<path d="'+d+'" stroke="'+stroke+'" stroke-width="'+w+'" fill="'+fill+'"/>';
const line=(d,w=3.1,color=dark)=>path('none',d,w,color);
const oval=(fill,x,y,r,h=r,w=3.1)=>'<ellipse cx="'+x+'" cy="'+y+'" rx="'+r+'" ry="'+h+'" stroke-width="'+w+'" fill="'+fill+'"/>';
const pair=svg=>svg+'\n  <g transform="translate(170 0) scale(-1 1)">'+svg+'</g>';
const eye=(x,y,r=24,expression=0)=>pair(
 oval(white,x,y,r,r*.96)+oval(dark,x+4,y+1,r*.62,r*.76,0)+oval(white,x,y-6,r*.22,r*.22,0)+
 oval('#9cd7fa',x+9,y+6,r*.12,r*.12,0)+
 (expression===1?path(skin,'M'+(x-24)+' '+(y-16)+'q17 -24 47 8q-22 -2 -47 -8Z'):
 expression===2?line('M'+(x-22)+' '+(y+7)+'q-4 18 17 22',2.7):'')
);
const fangs=pair(path(white,'M50 110l15 4 -12 15Z',2.4));
const smile=line('M65 111q20 15 40 0',4);
const snout=oval(pale,85,115,32,20)+path(dark,'M73 101Q85 96 97 101Q96 111 85 115Q74 111 73 101Z')+
 line('M85 114Q74 128 67 118M85 114Q96 128 103 118');
const faces={
 firefly:['#8564b3','#2f244f',
  pair(line('M65 55Q69 21 36 17',4)+oval('#d5ee56',34,17,11)+path('#b4f6ff','M27 67Q0 63 9 102L39 115Z')),
  'M20 79C20 16 150 16 150 79L142 124Q85 168 28 124Z',
  pair(path('#cef444','M22 85L31 118L54 125L39 90Z',2.4))+eye(56,83,27)+
  oval(gold,85,103,8,6)+smile+pair(line('M38 115l6 2',3,white))],
 gas:['#b690e0','#4b408c',
  pair(path('#83d9ec','M38 62Q18 46 16 76Q-4 83 10 109Q5 129 38 121Z')+oval('#8ae3ff',28,37,10)),
  'M21 92Q10 53 45 50Q54 24 83 41Q115 16 128 57Q164 54 146 92Q169 112 138 129Q127 159 88 142Q46 158 37 134Q3 134 21 92Z',
  eye(55,86,22,2)+oval('#8df1e3',85,116,14,15)+oval(dark,85,116,7)+pair(line('M30 110l12 5m-4 6 6 2',3,pale))],
 mushroom:['#fffbc6','#d2955c',
  pair(path('#e73c43','M40 113L15 91L9 61L32 45Z')),
  'M31 68Q85 45 139 68L145 116Q85 177 25 116Z',
  path(jewel,'M9 82Q25 23 85 25Q145 20 161 82Q83 65 9 82Z')+
  pair(oval(white,44,55,12,9,2)+oval(pale,59,42,5,4,1))+eye(57,94,18)+
  pair(oval('#ff7157',35,112,10,5,0))+path(wine,'M70 115Q85 121 100 115Q85 139 70 115Z')],
 scorpion:['#be69d6','#542462',
  pair(path(skin,'M32 85Q-2 59 21 23L30 46L45 34L54 70Z')+path('#ec5d3e','M39 103L9 114L27 123L6 147L52 132Z')),
  'M17 85L43 45L85 36L127 45L153 85L136 126L85 148L34 126Z',
  pair(path(gold,'M17 86L40 80L54 113L33 107Z'))+eye(57,84,22,1)+
  pair(path(pale,'M51 111L73 113L81 140L58 126Z'))+oval(wine,85,109,9,6)],
 flytrap:['#a6d743','#228941',
  pair(path('#b1e741','M21 62Q1 51 4 32Q37 33 52 65Z')+path(skin,'M42 108Q8 107 7 144Q38 146 50 123Z')),
  'M25 104Q14 40 85 34Q156 40 145 104L112 143H56Z',
  pair(oval('#f4fd9c',38,59,9,7,0))+eye(57,75,20,1)+path('#ff5b34','M15 106Q85 89 155 106Q147 151 85 151Q23 151 15 106Z')+
  path(wine,'M32 109Q85 118 138 109Q88 167 32 109Z')+fangs+path(white,'M75 113L85 126L95 113Z',2.4)],
 cactus:['#98d752','#1a763a',
  pair(path(skin,'M32 100Q26 68 13 68Q-3 72 8 110L40 120Z')+line('M14 73l-6-10M14 78l13-14',3)),
  'M34 120Q21 34 85 33Q149 34 136 120Q82 164 34 120Z',
  pair(line('M65 43Q42 66 61 132',3.6,'#347d2c')+path(pale,'M24 71L30 55L43 69Z',2.1))+
  eye(58,85,21,1)+oval(gold,85,115,21,9)+line('M76 115H94',5)],
 vulture:['#956d9b','#402f54',
  pair(path('#775887','M35 57L4 34L17 67L5 66L27 111L62 95Z')),
  'M24 101Q17 66 29 55L42 29L67 39L83 21L102 38L127 29L143 59L150 101L116 131L85 148L46 131Z',
  path('#ffe2b0','M26 79L48 60L85 89L128 60L144 79L122 124H48Z')+eye(56,82,20,1)+
  path('#ffc744','M51 116Q85 73 118 113L86 149L79 127Z')+line('M76 109l6 2',3)],
 wolf:['#e19951','#6d312e',
  pair(path(skin,'M32 83L15 15L71 49Z')+path('#ffc675','M37 62L26 32L53 51Z')),
  'M18 109L32 77L25 54L70 33L102 34L148 58L139 82L151 109L130 108L135 129L85 146L35 129L41 107Z',
  path('#ffe5b9','M27 91L69 104L85 129L101 104L143 91L134 125L85 144L36 125Z')+
  eye(55,79,21,1)+snout],
 crab:['#fa5f30','#b32727',
  pair(path(skin,'M21 83Q1 72 11 33L30 50L36 24Q60 66 33 80Z')+
    line('M31 96L10 118L19 133M41 105L26 139L40 146',5,'#a62b16')),
  'M15 96L30 67L69 50H101L140 67L155 96L139 130Q85 162 31 130Z',
  path('#d3c999','M43 69L54 38Q85 23 116 38L127 69L85 86Z')+
  eye(52,81,21,1)+oval('#ffdf9e',85,119,36,14)+smile],
 hammerhead:['#71d5f9','#205284',
  path(skin,'M58 43L97 6L107 54Z'),
  'M6 61L40 42L62 54H108L130 42L164 61L158 96L132 103L121 132L85 149L49 132L38 103L12 96Z',
  eye(34,74,21,1)+path(pale,'M40 99Q85 85 130 99Q118 145 85 145Q52 145 40 99Z')+
  path(wine,'M48 103L85 110L122 103Q85 155 48 103Z')+fangs+path(white,'M71 110L85 125L99 110Z',2.4)],
 octopus:['#ff98c0','#c2356d',
  pair(path(skin,'M45 86Q32 124 9 91C-6 114 33 159 52 119L63 145Q24 158 26 126L31 105Z')+
    oval(pale,17,112,4,5,1.8)),
  'M25 89Q13 36 85 31Q157 36 145 89L131 116Q130 160 107 138L85 147L63 138Q40 160 39 116Z',
  pair(oval('#ffcee5',46,57,7,5,0))+eye(56,79,22)+oval('#ffbb64',85,115,32,26)+oval(wine,85,115,18,14)],
 chief:['#e7944d','#914418',
  pair(path('#fb6927','M34 83L9 40L34 45L24 12L62 34L74 13L85 40L73 80Z')+
   oval('#e69545',20,89,14,21)+oval(gold,22,115,10,15)),
  'M25 56L79 37L143 51L146 117L85 150L24 117Z',
  path('#441a21','M20 77L13 43L85 34L157 43L147 73L131 56L85 73L42 55Z')+
  path(gold,'M17 51L153 51L149 60L20 60Z')+eye(56,86,20,1)+
  pair(path('#fff3d6','M35 100L83 110L85 122L39 113Z'))+path(pale,'M45 124Q85 90 125 124H104L85 150L65 124Z')],
 beetle:['#79bdda','#313656',
  pair(path('#303344','M32 77Q9 51 20 24L41 51L55 65Z')+path(skin,'M23 84L6 129L42 112Z')),
  'M16 95L23 63Q85 7 147 63L154 95L135 127L85 145L35 127Z',
  path('#303047','M29 81Q85 49 141 81L130 120L85 140L40 120Z')+eye(55,91,20,1)+
  path(gold,'M68 87L75 55L66 21L85 32L103 21L95 55L102 87L85 98Z')+pair(path(pale,'M45 114L61 112L75 139L49 127Z'))],
 captain:['#e8ad50','#743728',
  pair(oval('#96bdc9',24,94,21,27)+oval(gold,21,99,12,16)),
  'M22 45Q85 29 148 45V122L85 143L22 122Z',
  path('#5d8695','M28 65Q12 47 30 27Q85 9 140 27Q158 47 142 65L85 77Z')+
  path(pale,'M28 106V75H142V106L119 119H51Z')+eye(56,87,19,1)+oval('#795335',85,122,23,11)+line('M69 119H101M69 125H101',2,pale)]
};

const colors=[
 ['#ffe3a5','#cf7723'],['#d0ff93','#38864f'],['#a1faff','#226dbc'],
 ['#f3cbff','#8435c7'],['#fff286','#ee4c1f'],['#ff9751','#c2155d']
];
function badge(n){
 const jewelCut=[
  oval(jewel,85,45,10),
  path(jewel,'M70 43L85 29L100 43L85 57Z'),
  path(jewel,'M71 35L85 26L99 35L96 52L85 57L74 52Z'),
  path(jewel,'M85 18L93 34L108 38L97 48L99 61L85 54L71 61L73 48L62 38L77 34Z'),
  path(jewel,'M85 10L95 30L108 25L104 44L85 59L66 44L62 25L75 30Z'),
  path(jewel,'M85 7L98 24L112 14L106 40L85 60L64 40L58 14L72 24Z')
 ][n-1];
 const crown=pair(path(gold,'M75 36Q49 34 37 19L41 39L27 35L49 54L75 51Z',2.4));
 const plume=pair(path(gold,'M32 114L13 123L5 152L24 141L31 164L45 130Z',2.3)+
  path(jewel,'M23 107L44 104L40 125L20 133Z',2.2)+line('M19 128L13 141',2.2,pale));
 return (n>=4?crown:'')+jewelCut+oval(white,82,39,4,3,0)+(n>=5?plume:'')+
  (n===6?pair(path('#fff5be','M16 11L20 21L30 25L20 29L16 40L11 29L2 25L12 21Z',2.4)):'');
}
function gradient(id,high,low){
 return '<radialGradient id="'+id+'" cx=".38" cy=".23" r=".85"><stop stop-color="'+high+'"/><stop offset="1" stop-color="'+low+'"/></radialGradient>';
}
function build(mask,stage){
 const [base,deep,back,outline,details]=faces[stage.art],n=stage.depth,[light,fill]=colors[n-1];
 const frame=pair(path(gold,'M80 137L49 128L61 148L85 157L85 139Z',2.5));
 const crest=pair(path(jewel,'M39 51L55 25L85 44L54 45Z',2.6));
 return `<svg xmlns="http://www.w3.org/2000/svg" width="170" height="176" viewBox="0 0 170 176">
 <title>${mask.name}</title>
 <defs>
  ${gradient('skin',base,deep)}
  ${gradient('rim','#fffdb2','#d38413')}
  ${gradient('gem',light,fill)}
 </defs>
 <g stroke="${dark}" stroke-linecap="round" stroke-linejoin="round" stroke-width="3.1">
  ${back}
  ${n>1?frame:''}
  ${path(skin,outline,4)}
  ${details}
  ${n===3?crest:''}
  ${badge(n)}
 </g>
</svg>
`;
}
const index=new Map(expeditionCatalog().areas.flatMap(row=>row.stages.map(t=>[t.bossMask,t])));
const seen=new Set();
for(const mask of bossMasks){
 const stage=index.get(mask.itemId);
 if(!stage||seen.has(mask.artKey)||mask.artKey!=='mask-boss-'+stage.id+'-'+stage.depth)throw Error('Mask catalog mismatch');
 const path=new URL(mask.artKey+'.svg',out),svg=build(mask,stage).replace(/^ +\n/gm,'');
 if(check){
  if(readFileSync(path,'utf8').replaceAll('\r\n','\n')!==svg)throw Error('Outdated '+mask.artKey);
 }else writeFileSync(path,svg);
 seen.add(mask.artKey);
}
if(seen.size!==84)throw Error('Incomplete set');
console.log(seen.size+' expedition masks '+(check?'verified':'drawn'));
