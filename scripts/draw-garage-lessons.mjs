// Episode 1, 10:05–11:44. Small workshop props drawn in local coordinates.
// Run with --check to validate the committed art without writing any files.
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
const folder=new URL('../public/legacy/UI/garage/lessons/',import.meta.url);
const check=process.argv.includes('--check');
if(!check)mkdirSync(folder,{recursive:true});
const grad=(id,...colors)=>'<linearGradient id="'+id+'" x2="0" y2="1">'+colors.map((c,i)=>'<stop offset="'+(i/(colors.length-1))+'" stop-color="#'+c+'"/>').join('')+'</linearGradient>';
const metal=grad('steel','ffffff','b2b4c4','88869c','d6dae4','555470');
function art(name,w,h,inner,defs=''){
 const svg='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 '+w+' '+h+'" width="'+w+'" height="'+h+'"><defs>'+defs+'</defs><g stroke-linecap="round" stroke-linejoin="round">'+inner+'</g></svg>\n';
 const to=new URL(name+'.svg',folder);
 if(check){if(readFileSync(to,'utf8')!==svg)throw Error(name+' art mismatch');}
 else writeFileSync(to,svg);
}
art('wrench',96,96,`
 <g transform="rotate(45 48 48)" stroke="#26213e" stroke-width="4">
  <path fill="url(#steel)" fill-rule="evenodd" d="M39 5a21 21 0 0 0 1 38v27a14 14 0 1 0 16 0V43a21 21 0 0 0 1-38V23l-9 5-9-5z M48 76l6 3v6l-6 3-6-3v-6z"/>
  <path d="M47 45v20" stroke="#646278" stroke-width="6"/><path d="M44 45v21M32 19q-3 11 5 15" fill="none" stroke="#fff" stroke-width="2"/>
 </g>`,metal);
art('energy',76,96,`
 <path fill="url(#orange)" stroke="#723004" stroke-width="4" d="M65 3 13 40l20 13L11 93l54-44-19-12z"/>
 <path d="M55 13 21 39l16 10" fill="none" stroke="#fff9a6" stroke-width="4"/>`,grad('orange','ffb732','fff233','f5800c'));
art('toolbox',108,96,`
 <g stroke="#50242b" stroke-width="3">
  <path d="M8 40l20-21 60-7 13 13v43L39 91 8 77Z" fill="#972631"/>
  <path d="M8 40q0-17 18-19l59-9 16 13-65 18-10 13-18-6z" fill="url(#red)"/>
  <path d="M36 44l65-19v43L36 91z" fill="url(#red)"/>
  <path d="M8 51l28 10 65-21M13 66l16 7" fill="none"/>
  <path d="M34 25v-9Q34 10 40 9L66 5q6-1 6 6v7l-7 2v-8l-24 5v7zM48 52l9-3v16l-9 3zm32-10 9-3v16l-9 3z" fill="url(#steel)"/>
 </g>
 <path stroke="#fff5c9" stroke-width="3" fill="none" d="M13 36q2-10 12-9M41 45l56-16"/>`,grad('red','ff8d75','e52c2b','a71520','ee4b44')+metal);
art('flags',116,96,`
 <path stroke-width="7" stroke="#613925" d="m21 21 52 67m16-69L35 88"/>
 <g stroke-width="2" stroke="#311f23">
  <path d="M87 20q-18-29-42-8L25 44q19-18 40 8z" fill="#ffe030"/>
  <path d="M19 17Q49-4 65 7q15 12 24 2l24 37q-13 9-24 0-21-13-43 7z" fill="url(#grid)"/>
  <path d="M19 17Q49-4 65 7q15 12 24 2l24 37q-13 9-24 0-21-13-43 7z" fill="url(#fold)"/>
  <circle cx="17" cy="14" r="6" fill="#ffbe39"/>
 </g>`,`<pattern id="grid" width="24" height="24" patternTransform="skewX(31)" patternUnits="userSpaceOnUse"><path fill="white" d="M0 0h24v24H0z"/><path fill="#182436" d="M0 0h12v12H0zM12 12h12v12H12z"/></pattern><linearGradient id="fold" x1="0" x2="1"><stop stop-color="#fff" stop-opacity=".6"/><stop offset=".43" stop-color="#647a8f" stop-opacity=".12"/><stop offset=".71" stop-color="#121021" stop-opacity=".57"/><stop offset="1" stop-color="#fff" stop-opacity=".5"/></linearGradient>`);
art('mouse',44,54,`
 <g stroke="#544655" stroke-width="2">
  <rect x="3" y="2" width="38" height="50" rx="19" fill="url(#shell)"/>
  <path d="M22 2Q3 3 3 23h19z" fill="#ed2c26"/>
  <path d="M22 3v20h19" fill="#ffe477"/>
  <rect x="19" y="8" width="6" height="12" rx="3" fill="#fff"/>
 </g>`,grad('shell','ffffff','fdfbf6','b0acb3'));
const teeth=Array.from({length:8},(_,n)=>'<path transform="rotate('+45*n+' 50 50)" d="M39 22l4-19h14l4 19z"/>').join('');
art('gears',172,103,`
 <g fill="url(#steel)" stroke="#463948" stroke-width="3">
  <g id="cog">${teeth}<circle cx="50" cy="50" r="34"/><circle cx="50" cy="50" r="18" fill="#554956"/><path d="M24 44q6-25 33-20" fill="none" stroke="#f8f8fa"/></g>
  <use href="#cog" transform="translate(169 47) scale(-.72 .72) rotate(22 50 50)"/>
 </g>`,metal);
art('egg',96,84,`
 <g stroke="#843b8d" stroke-width="3" fill="url(#gem)">
  <path d="M6 60L21 30 45 54 34 75H16zM51 60l22-26 18 29-11 11H57z"/>
  <path d="M21 50 46 5l13 6 15 39-16 23H35z"/>
  <path d="M46 5 38 47l14 26M59 11l1 36h13L51 71" fill="#fff5ff" fill-opacity=".45"/>
 </g><path d="M42 18l4 11 12 3-12 3-4 12-4-12-11-3 11-3z" fill="white"/>`,grad('gem','f9bfff','e551e3','8425ad'));
art('arrow',84,78,'<path fill="url(#point)" stroke="#fff" stroke-width="5" d="M5 5 63 15 49 28 80 55 59 74 30 46 17 60z"/>',grad('point','ff9226','ff2611','ae0e09'));
console.log('Garage lesson artwork: 8 props '+(check?'verified':'written'));
