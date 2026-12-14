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
// The black two-shelf tire stand, the pinned task slip and painted bays
// follow the garage floor at 11:52–12:44, not a photo of a user's garage.
art('tire',158,162,`
 <path d="M3 140l109-41 42 13-99 48z" fill="#291f36" opacity=".29"/>
 <g stroke="#151320" stroke-width="4">
  <path d="M18 123V48Q18 39 27 35L104 7q8-4 12 6v81l21 8-98 48z" fill="none" stroke-width="9"/>
  <path d="M24 102l94-35 28 15-93 42z" fill="#45414a"/>
  <path d="M13 114l101-39 29 20v17l-99 40-31-13z" fill="#2c2b32"/>
  <path d="M44 132l100-37v17l-100 40z" fill="#111216"/>
  <path d="M37 63l89-36v15L37 78z" fill="#3a3b45"/>
  <path d="M13 46l99-34 19 12-93 36z" fill="#888594"/>
  <path d="M12 46l26 14v21L12 66zm26 14 93-36v18L38 81z" fill="#2d2c34"/>
  <path d="M16 135V45m23 99V64m88 42V25M111 77V13" fill="none" stroke-width="10"/>
  <path d="M15 124V47m23 91V66m88 35V29M110 71V16" fill="none" stroke-width="3" stroke="#77798a"/>
  <path d="M41 119h33V66H49q-20 24-8 53" fill="#292730"/>
  <g transform="rotate(15 75 96)">
   <ellipse cx="75" cy="96" rx="25" ry="33" fill="#23212b"/>
   <ellipse cx="75" cy="96" rx="16" ry="23" fill="url(#steel)"/>
   <path stroke="#626673" d="M75 76v40m-14-29 28 18m0-18-28 18" fill="none" stroke-width="6"/>
   <circle cx="75" cy="96" r="5" fill="#dbe5ea" stroke-width="2"/>
  </g>
  <path d="M45 58l78-30" fill="none" stroke="#bfc2cb" stroke-width="3"/>
  <circle cx="15" cy="59" r="5" fill="url(#steel)"/><circle cx="126" cy="35" r="5" fill="url(#steel)"/>
  <path d="M13 137h13m108-26h11" fill="none" stroke="#d25851" stroke-width="5"/>
 </g>`,metal);
art('xp',82,63,`
 <g stroke="#16283e" stroke-width="3">
  <path d="M17 34 42 8h34L54 36z" fill="#defcff"/><path d="m24 32 19-19h24L52 32z" fill="#20ddf3"/>
  <path fill="url(#gold)" d="M6 27h16v6h-9v6h7v6h-7v5h10v6H6zm18 8h8l3 5 3-5h8l-7 10 7 11h-8l-4-6-3 6h-8l7-11zm23 0h6v2q4-4 9-2 12 4 6 17-4 7-14 3v6h-7zm8 6v9q8 3 8-5 0-8-8-4" fill-rule="evenodd"/>
 </g>`,grad('gold','fff1a8','ff9d08'));
const bays=[];
for(let i=0;i<9;i++){
 const col=i%3,row=Math.floor(i/3),x=452+col*143-row*126,y=195+col*46+row*59;
 const active=i<2;
 bays.push('<g transform="translate('+x+' '+y+') matrix(1 .32 -1 .5 0 0)" fill="none" stroke="'+(active?'#fffcf4':'#694e34')+'" opacity="'+(active?'.94':'.29')+'">'+
  '<rect x="-64" y="-51" rx="15" width="128" height="102" stroke-width="'+(active?5:4)+'" '+(active?'':'stroke-dasharray="10 7"')+'/>'+
  '<text x="0" y="22" text-anchor="middle" fill="'+(active?'white':'#634d30')+'" stroke="none" font-size="62" font-weight="900" font-family="Arial,sans-serif">'+(i+1)+'</text></g>');
}
art('bays',1024,630,bays.join(''));
art('task',100,99,`
 <path d="M6 19 82 7l13 76-75 11z" fill="#fffce8" stroke="#774529" stroke-width="5"/>
 <path d="M21 39l16 9 20-27" fill="none" stroke="#ee4536" stroke-width="7"/>
 <path d="M28 61l49-9M31 76l31-6" stroke="#5c7ba2" stroke-width="5"/>
 <path d="M29 18 44 4l16 8 5 13-38 6z" fill="url(#pin)" stroke="#915219" stroke-width="4"/>
 <circle cx="45" cy="13" r="4" fill="white"/>`,grad('pin','fff03d','ff8700'));
art('shop',102,98,`
 <g stroke="#512a19" stroke-width="4">
 <path d="M12 48h77v44H12z" fill="#eca341"/>
 <path d="M4 35 16 11h68l14 24v12Q84 66 75 48q-9 13-22 1-13 14-23-1Q16 61 4 47z" fill="#fff6cb"/>
 <path fill="#f75425" stroke-width="2" d="M4 35 16 11h15l-7 24v17q-13 7-20-5zm36 0 3-24h16l3 24v15q-8 11-22 2zm38 0-8-24h14l14 24v12q-6 10-20 3z"/>
 <path d="M24 64h25v27H24zm36-2h19v16H60z" fill="#86deea"/>
 </g>`);
console.log('Garage lesson artwork: 13 props '+(check?'verified':'written'));
