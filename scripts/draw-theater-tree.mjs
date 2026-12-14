/**
 * Episode 2, 13:07 / 13:12 / 13:30 / 13:41. Stage pine is a bark hood,
 * not the shop evergreen. Authored front, right-front, side, right-back and
 * back cuts; the opposite cuts mirror the costume only, not the player's face.
 * No source archive is required. node scripts/draw-theater-tree.mjs [--check]
 */
import {readFileSync,writeFileSync} from 'node:fs';

const path=(d,fill,stroke='none',w=1)=>`<path d="${d}" fill="${fill}" stroke="${stroke}" stroke-width="${w}"/>`;
const names=['s','se','e','ne','n'];
const defs=`<defs>
  <linearGradient id="pine" x2=".35" y2="1"><stop stop-color="#9acc52"/><stop offset="1" stop-color="#548232"/></linearGradient>
  <linearGradient id="dark" x2=".65" y2="1"><stop stop-color="#5aa742"/><stop offset="1" stop-color="#2b682c"/></linearGradient>
  <linearGradient id="bark"><stop stop-color="#75471c"/><stop offset=".26" stop-color="#b4743d"/><stop offset=".61" stop-color="#885029"/><stop offset="1" stop-color="#5a361b"/></linearGradient>
</defs>`;
const bark='#513217',edge='#335c24';
for(const [i,view] of names.entries()){
  const rear=i>=3,side=i>0&&i!==4;
  const bottom=[55,54,54,71,74][i],ridge=[39,48,55,50,39][i];
  const cut=side?`M14 40L${ridge} 36L64 40L64 ${bottom}L${ridge} ${bottom+3}L14 ${rear?bottom-2:71}Z`:
     `M19 37H59V${bottom}H19Z`;
  let art=path('M12 46L2 65L26 64L39 61L57 64L76 65L62 43Z','url(#pine)',edge,1.35)
    +path('M40 34L74 64L41 60Z','#477c30')+path(cut,'url(#bark)',bark,1.4);
  // Stringers stop at the lower rim, leaving room for the real eyes.
  art+='<clipPath id="trunk"><path d="'+cut+'"/></clipPath><g clip-path="url(#trunk)">';
  if(side)art+=path(`M12 36L${ridge} 30V78H12Z`,'#442917','none').replace('/>',' opacity=".35"/>');
  for(let x=16;x<=64;x+=6){
    const w=x%4===0?1.8:.9;
    art+=path(`M${x} 37l-.8 12 1 6-1 8 1 11`,'none','#633614',w);
    art+=path(`M${x+2} 41l.4 6-.8 6 .6 9`,'none','#cf8c51',.85);
  }
  art+='</g>';
  // Three saw-cut tiers with a central fold, including needles over the rim.
  const fold=[39,47,53,45,39][i];
  art+=path('M39 2L56 16L51 16L65 31L59 31L74 46L57 44L56 46L51 44L49 47L44 45L39 48L34 45L30 47L27 44L22 46L20 44L4 46L19 31L13 31L27 16L22 16Z','url(#pine)',edge,1.35)
    +path(`M39 3L54 15L49 15L63 30L57 30L72 45L58 43L56 45L51 43L49 46L44 44L39 47L${fold} 46Z`,'url(#dark)')
    +path(`M39 2L${fold} 46M25 16L35 13L${fold-1} 16L50 13M18 31L26 29L32 30L${fold} 28L54 31L58 29`,'none','#457424',1.3)
    +path('M25 15L38 4L35 10ZM17 29L29 17L24 26ZM8 44L22 31L18 39Z','#b6d36e')
    +path('M22 32L26 30L33 32L39 30L53 33L58 31L57 36L52 38L47 37L42 40L37 38L33 40L29 37L22 39Z','#3a852d');
  if(!rear&&side)art+=path(`M${ridge} 45L${ridge} 57L63 54`,'none',bark,1.4);
  const svg=`<svg xmlns="http://www.w3.org/2000/svg" width="78" height="80" viewBox="0 0 78 80" stroke-linejoin="round" stroke-linecap="round"><title>一棵树 · ${view}</title>${defs}${art}</svg>\n`;
  const file=new URL('../public/legacy/life/episode2/theater-pine-'+view+'.svg',import.meta.url);
  if(process.argv.includes('--check')){
    if(readFileSync(file,'utf8').replace(/\r\n/g,'\n')!==svg)throw Error('Tree art differs: '+view);
  }else writeFileSync(file,svg);
}
console.log('Theater pine: 5 cuts, 8 directions');
