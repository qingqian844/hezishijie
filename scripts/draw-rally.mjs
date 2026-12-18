// 龙争虎斗：手绘帐篷、仓库、采集点。node scripts/draw-rally.mjs [--check]
import {readFileSync,writeFileSync} from 'node:fs';
const dragon=['#b3ffff','#35cad9','#168ab7','#25438b','#43245e'];
const tiger=['#fff5a5','#ffc046','#f17a20','#bb3d20','#691b32'];
const wood=['#ffe29d','#ebac56','#c27a35','#974523','#5c2330'];
const gold=['#fffcc7','#ffe773','#ffb825','#d87117','#a43b25'];
const ice=['#fbffff','#b2ffff','#3ce2fd','#269de4','#315caa'];
const teams=[{id:'dragon',label:'龙队帐篷',color:dragon,supply:'ice'},{id:'tiger',label:'虎队帐篷',color:tiger,supply:'wood'}];
const times=(n,fn)=>Array.from({length:n},(_,i)=>fn(i)).join('');
const grad=(id,palette)=>'<linearGradient id="'+id+'" x1="0" y1="0" x2=".15" y2="1">'+
  palette.map((color,i)=>'<stop offset="'+(i/(palette.length-1))+'" stop-color="'+color+'"/>').join('')+'</linearGradient>';
function svg(file,name,w,h,color,body,defs=''){
  const art=`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" stroke-linecap="round" stroke-linejoin="round">
  <title>${name}</title>
  <defs>
    ${grad('team',color)}
    ${grad('timber',wood)}
    ${grad('gold',gold)}
    ${grad('ice',ice)}
${defs?'    '+defs+'\n':''}  </defs>
  ${body.trim()}
</svg>
`;
  const dst=new URL('../public/legacy/canvas/rally/'+file+'.svg',import.meta.url);
  if(process.argv.includes('--check')){
    if(readFileSync(dst,'utf8')!==art)throw Error('out of date: '+file);
  }else writeFileSync(dst,art);
}
const spark='<path d="M0 -12 Q2 -1 9 0Q2 2 0 13Q-2 2 -10 0Q-2 -1 0 -12Z" fill="#ffffda" stroke="#fff"/>';
function crest(color){
  const dragonHead='<path d="M-26 13Q-3 12 -12 -2L-22 1L-17 -7L-27 -10L-13 -12L-22 -24L-4 -17L-4 -25L3 -14L18 -10L19 -2L27 1L21 10L7 6Q1 7 10 14Q22 23 28 13Q28 31 5 24L-10 18Z"/><path d="M2 -11L12 -7L8 -4L3 -6Z" fill="'+color[4]+'"/>';
  const stripes='<path d="M-19 -11C-33 -26 -17 -31 -9 -18Q0 -21 9 -18C17 -31 33 -26 19 -11L26 0L21 7L26 8Q0 40 -26 8L-21 7L-26 0Z"/><path d="M-15 -4L-5 1L-10 5ZM15 -4L5 1L10 5ZM-5 8H5L0 13Z" fill="'+color[4]+'"/><path d="M0 -16V-3M-9 -15H9M-6 -10H6M-7 -5H7" fill="none" stroke-width="2.5"/>';
  return `<circle r="36" fill="url(#gold)"/><circle r="30" fill="${color[3]}"/><g fill="url(#gold)" stroke="${color[4]}" stroke-width="1.5">${color===dragon?dragonHead:stripes}</g>`;
}
const block=`<g stroke="#18457b" stroke-width="2">
  <path d="M0 8L31 -1L53 9L51 35L22 45L0 34Z" fill="url(#ice)"/>
  <path d="M22 19L53 9L51 35L22 45Z" fill="#367bd6"/>
  <path d="M0 8L31 -1L53 9L22 19Z" fill="#d2ffff"/>
  <path d="M5 14L18 20V27M42 16L26 22L26 37" fill="none" stroke="#fff" stroke-width="2.5"/>
  <path d="M2 32L18 22V32L13 38Z" fill="#fff" opacity=".48" stroke="none"/>
</g>`;
const logs=`<g stroke="#511e18" stroke-width="2.5">
  <path d="M0 4L59 -5Q74 -6 76 8Q78 23 62 25L6 35Z" fill="url(#timber)"/>
  <path d="M16 9L49 4M52 14L22 20M41 21L56 19" stroke="#9b4928" stroke-width="2"/>
  <path d="M20 5L37 2M57 0L61 0" stroke="#ffe395"/>
  <ellipse cx="4" cy="19" rx="15" ry="16" fill="#ffdc96"/>
  <path d="M0 27Q15 31 14 17C12 6 -5 6 -5 17Q-5 25 3 23Q9 22 6 16L3 17" stroke="#bb632a" fill="none"/>
</g>`;
const supplies={
  ice:`<g transform="translate(8 32) rotate(-8)">${block}</g>
    <g transform="translate(61 29) rotate(5)">${block}</g>
    <g transform="translate(32 3) rotate(-2)">${block}</g>
    <g transform="translate(48 15)">${spark}</g><g transform="translate(90 47) scale(.75)">${spark}</g>`,
  wood:`<g transform="translate(42 32) rotate(-6)">${logs}</g>
    <g transform="translate(12 44) rotate(-5)">${logs}</g>
    <g transform="translate(27 15) rotate(-5)">${logs}</g>
    <path d="M65 6Q88 30 68 69M74 5Q95 27 78 64" stroke="#895732" fill="none" stroke-width="6"/>
    <path d="M65 6Q88 30 68 69M74 5Q95 27 78 64" stroke="#ffdc7c" fill="none" stroke-width="3.5"/>`
};
for(const [id,key,name] of [['rallyIce','ice','冰块'],['rallyWood','wood','木头']]){
  svg(id,name,126,100,key==='ice'?dragon:tiger,`<ellipse cx="63" cy="74" rx="61" ry="11" fill="#271722" opacity=".42"/>${supplies[key]}`);
}
svg('rallyJoin','龙争虎斗',128,92,dragon,`
  <ellipse cx="62" cy="72" rx="52" ry="8" fill="#311829" opacity=".32"/>
  <g stroke="#53202b" stroke-width="2.3">
    <path d="M26 72L47 12L53 13L33 75ZM92 74L73 13L79 12L99 72Z" fill="url(#timber)"/>
    <path d="M6 14Q38 -3 60 12L60 65Q26 49 8 61L14 38Z" fill="url(#team)"/>
    <path d="M122 14Q90 -3 68 12L68 65Q102 49 120 61L114 38Z" fill="url(#gold)"/>
    <path d="M12 18Q38 6 55 16M116 18Q90 6 73 16" fill="none" stroke="#ffffba"/>
    <g transform="translate(37 34) scale(.56)">${crest(dragon)}</g>
    <g transform="translate(91 34) scale(.56)">${crest(tiger)}</g>
    <path d="M64 3L72 16L67 20V74H61V20L56 16Z" fill="url(#gold)"/>
  </g>`);
for(const {id,label,color} of teams){
  svg(id+'Gate',label,144,127,color,`
    <ellipse cx="72" cy="96" rx="71" ry="14" fill="#230b1f" opacity=".4"/>
    <g stroke="#482733" stroke-width="2.1">
      <path d="M68 33V7H73V33Z" fill="url(#timber)"/>
      <path d="M72 5Q91 -2 110 9L101 15L110 21Q89 14 72 20Z" fill="url(#team)"/>
      <path d="M15 51V94Q68 108 129 94V52Z" fill="url(#team)"/>
      <path d="M19 86Q74 99 126 86" stroke="#ffe583" stroke-width="5" fill="none"/>
      <path d="M38 103L43 56H100L106 103Z" fill="#54213e"/>
      <path d="M44 96L71 63L100 96" fill="#24132a"/>
      <path d="M39 55L34 101Q62 90 72 52Q83 90 109 101L105 55Z" fill="url(#team)"/>
      <path d="M34 102Q60 95 71 58Q85 96 109 102" stroke="#ffcd42" fill="none" stroke-width="3"/>
      <path d="M2 55Q46 40 65 22H77Q100 42 142 55Q111 74 72 60Q32 74 2 55Z" fill="url(#team)"/>
      <path d="M7 55Q29 64 57 55M137 55Q111 64 87 55" stroke="#ffe27e" stroke-width="3" fill="none"/>
      <path d="M22 51Q56 38 65 26" stroke="#fff5cb" stroke-width="3"/>
      <g transform="translate(72 48) scale(.52)">${crest(color)}</g>
      <g transform="translate(70 22) scale(.32)">${spark}</g>
    </g>`);
}
function tent({id,label,color,supply}){
  const D=color[4],A=color[2],B=color[3];
  const defs=`<radialGradient id="sun"><stop stop-color="#fff6bc"/><stop offset=".72" stop-color="#ffe3a5"/><stop offset="1" stop-color="#c96a41"/></radialGradient>
    <linearGradient id="canvas" x1="0" y1="0" x2="0" y2="1"><stop stop-color="${color[1]}"/><stop offset="1" stop-color="${color[3]}"/></linearGradient>
    <pattern id="brick" patternUnits="userSpaceOnUse" width="168" height="80">
      <path d="M0 0H168M0 40H168M0 80H168M84 0V40M0 40V80M168 40V80" stroke="#733422" stroke-width="2" opacity=".26"/>
      <path d="M8 44H155M11 4H76M91 4H160" stroke="#fff6ca" stroke-width="3" opacity=".48"/>
      <path d="M120 19q17 -2 33 2M22 64q13 -2 20 -1M10 19q17 5 41 0" fill="none" stroke="#995733" stroke-width="1.5" opacity=".36"/>
    </pattern>
    <pattern id="trim" patternUnits="userSpaceOnUse" width="40" height="24">
      <path d="M0 12L20 1L40 12L20 23Z" fill="#ffc83d" stroke="#ffed8d"/><circle cx="20" cy="12" r="5" fill="${B}"/>
    </pattern>
    <g id="pillar" stroke="#592334" stroke-width="3">
      <path d="M-15 -20L-19 283Q0 294 19 283L15 -20Z" fill="url(#timber)"/>
      <path d="M-8 52L-10 217M7 123L4 181" stroke="#9f5430" stroke-width="2"/>
      <path d="M-20 266V286Q0 297 20 286V266Q0 276 -20 266ZM-19 48Q0 61 19 48V69Q0 83 -19 69Z" fill="url(#gold)"/>
    </g>
    <g id="lamp" stroke="#672532" stroke-width="2">
      <path d="M0 0V37M0 85V112" stroke-width="4"/>
      <path d="M-5 99L-9 120L0 124L9 120L5 99Z" fill="url(#gold)"/>
      <rect x="-22" y="29" width="44" height="57" rx="20" fill="url(#gold)"/>
      <ellipse cy="57" rx="11" ry="27" fill="#fff7a3" stroke="#f3861d"/>
      <path d="M-15 26H15V34H-15ZM-15 80H15V88H-15Z" fill="url(#timber)"/>
    </g>`;
  const ribbons=times(9,k=>{
    const x=140+k*93;
    return `<path d="M${x} 106Q${x+18} 187 ${x} 231Q${x-49} 220 ${x-40} 113Z" fill="${D}" opacity=".16"/>`;
  });
  const roof=times(12,k=>{
    const x=-30+92*k;
    return `<path d="M${452+k*9} -10L${x} 106Q${x+46} 141 ${x+92} 106L${461+k*9} -10Z" fill="${k%2?'url(#team)':'url(#canvas)'}" stroke="${B}" stroke-width="2"/>`;
  });
  const shelves=times(4,k=>`<path d="M83 ${321+20*k}H264V${341+20*k}H83Z" fill="url(#timber)"/>`);
  svg(id+'Tent',label,1024,630,color,`
    <rect width="1024" height="630" fill="url(#canvas)"/>
    ${ribbons}
    <path d="M0 99H1024V151H0Z" fill="${D}"/><path d="M0 111H1024V135H0Z" fill="url(#trim)"/>
    <path d="M0 218Q518 146 1024 218V339H0Z" fill="url(#timber)"/>
    <path d="M0 222Q518 150 1024 222" fill="none" stroke="#632834" stroke-width="12"/>
    <path d="M0 219Q518 147 1024 219" fill="none" stroke="#ffd474" stroke-width="6"/>
    <path d="M0 240Q512 191 1024 240V630H0Z" fill="url(#sun)"/>
    <path d="M0 240Q512 191 1024 240V630H0Z" fill="url(#brick)"/>
    <path d="M0 120L321 97L267 247L0 380ZM1024 120L703 97L757 247L1024 380Z" fill="url(#canvas)" stroke="${D}" stroke-width="6"/>
    <path d="M0 338L255 229L310 101M1024 338L769 229L714 101" stroke="#ffe878" stroke-width="6" fill="none"/>
    <ellipse cx="512" cy="425" rx="414" ry="138" fill="#561427" opacity=".21"/>
    <ellipse cx="512" cy="410" rx="414" ry="138" fill="${B}" stroke="${D}" stroke-width="4"/>
    <ellipse cx="512" cy="410" rx="405" ry="131" fill="#ffe398"/>
    <ellipse cx="512" cy="410" rx="392" ry="124" fill="url(#canvas)" stroke="${D}" stroke-width="3"/>
    <ellipse cx="512" cy="410" rx="383" ry="114" fill="none" stroke="#fff0ab" stroke-dasharray="8 13" stroke-width="5"/>
    <ellipse cx="512" cy="410" rx="342" ry="102" fill="#fff4c2" stroke="#ffc353" stroke-width="7"/>
    <g transform="translate(512 391) scale(3.8 1.95)" opacity=".26">${crest(color)}</g>
    ${[32,285,739,992].map(x=>'<use href="#pillar" x="'+x+'" y="'+(x<100||x>900?64:-10)+'"/>').join('')}
    ${roof}
    <path d="M365 63Q512 37 659 63L637 170L512 219L387 170Z" fill="${B}" stroke="${D}" stroke-width="4"/>
    <path d="M375 75Q512 45 649 75L628 163L512 207L396 163Z" fill="url(#team)" stroke="#ffe769" stroke-width="5"/>
    <path d="M406 117L443 131L397 144M618 117L581 131L627 144" stroke="#ffe77f" fill="none" stroke-width="6"/>
    <g transform="translate(512 132) scale(1.6)" stroke="${D}" stroke-width="1.8">${crest(color)}</g>
    ${[94,333,691,930].map(x=>'<use href="#lamp" x="'+x+'" y="'+(x<100||x>900?101:88)+'"/>').join('')}
    <ellipse cx="178" cy="397" rx="119" ry="21" fill="#5c2132" opacity=".32"/>
    <ellipse cx="842" cy="403" rx="118" ry="20" fill="#5c2132" opacity=".32"/>
    <g stroke="#4c2531" stroke-width="3">
      <path d="M86 329L115 251L263 251L252 347Z" fill="url(#timber)"/>
      <path d="M103 315L122 265H247L238 324Z" fill="#702c1d"/>
      <g transform="translate(102 251) scale(1.25 1.18)">${supplies[supply]}</g>
      ${shelves}
      <path d="M79 318H268V334H79ZM87 335H103V401H87ZM243 335H259V401H243Z" fill="url(#gold)"/>
      <g transform="translate(173 354) scale(.66)">${crest(color)}</g>
      <path d="M760 329H924L938 390L901 402L893 364H794L786 402L749 390Z" fill="url(#timber)"/>
      <path d="M738 322L819 308L844 318L870 308L944 322V363L862 360Q844 377 826 360H738Z" fill="${D}"/>
      <path d="M752 267Q815 247 843 271Q872 247 930 267L941 347Q870 329 843 350Q809 329 741 347Z" fill="#fff6ce" stroke="#b26733"/>
      <path d="M842 271V345" stroke="#ca7540"/>
      <path d="M765 278Q793 270 826 279M763 292Q793 283 826 293M760 306Q785 300 826 307M758 321Q783 314 810 319" stroke="#bd7134" fill="none"/>
      <g transform="translate(886 300) scale(.82)">${crest(color)}</g>
      <path d="M858 322L868 320L872 366L864 357L854 366Z" fill="#f13827"/>
      <path d="M511 490L588 474L575 511L512 543L449 511L436 474Z" fill="url(#timber)"/>
      <path d="M449 485L512 503L575 485L565 503L512 527L459 503Z" fill="url(#gold)"/>
    </g>`,defs);
}
teams.forEach(tent);

// 荣誉墙沿用双旗上的龙首与虎纹；共同勋章将两枚队徽并列。
for(const [id,name,tone] of [['50000','龙争虎斗',gold],['50001','威虎',tiger],['50002','傲龙',dragon]]){
  const pair=tone===gold;
  const ribbon=(mirror,color)=>`<g transform="translate(64 0) scale(${mirror} 1)">
    <path d="M-3 57L-47 8Q-48 4 -43 4H-4L17 42Z" fill="${color[2]}" stroke="${color[4]}" stroke-width="3"/>
    <path d="M-35 5L2 52M-14 5L10 42" stroke="${color[0]}" fill="none" stroke-width="5"/>
  </g>`;
  const center=pair?`<circle r="42" fill="#873520"/><circle r="38" fill="#ffda5d"/>
    <g transform="translate(-19 -5) scale(.62)">${crest(dragon)}</g>
    <g transform="translate(19 5) scale(.62)">${crest(tiger)}</g>`:
    `<g transform="scale(1.19)">${crest(tone)}</g>`;
  svg('../medals/'+id,name+'勋章',128,140,tone,`
  ${ribbon(1,pair?dragon:tone)}${ribbon(-1,pair?tiger:tone)}
  <g transform="translate(64 82)" stroke="#85391d" stroke-width="2">
    <path d="M-27 -41V-49Q-27 -53 -21 -53H21Q27 -53 27 -49V-41Z" fill="url(#gold)"/>
    ${times(12,i=>'<path d="M-14 -38Q-7 -54 0 -55Q8 -54 14 -38" fill="url(#team)" transform="rotate('+i*30+')"/>')}
    <circle r="48" fill="url(#gold)" stroke-width="3"/>
    ${center}
    <g transform="translate(29 -28)">${spark}</g>
    <g transform="translate(-33 -22) scale(.55)">${spark}</g>
  </g>`);
}
