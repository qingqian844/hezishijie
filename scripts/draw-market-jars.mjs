// Reconstructed jar illustrations. Growers share the same emblem for both
// stocks; a crown identifies the long-cycle bottle. No external images or fonts.
// node scripts/draw-market-jars.mjs [--check]
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {join} from 'node:path';
import {FARM_SEEDS} from '../server/life-catalog.mjs';
import {white,ink,green,cream,gold,repeat,grad,swatches,url,yellow,orange,red,pink,lime,teal,vanilla,brown,purple,blue,
  p,e,dot,l,rect,at,rot,shine,star,stem,leaf,blossom,shadow} from './home-art.mjs';

const wood='#793409',peel='#f89112',berry='#9b2e4a',pine='#226448';
const paint={...swatches,glassJar:'fff2ba ffd04c f39c12 884214 ffae24',cork:'fff778 ffbe1d e37200 ab4502',label:'fffef9 fffdf2 ffe9c7'};
const rainbow=[red,orange,yellow,lime,teal,blue,purple,pink];
const ellipse=(x,y,w,h,c,s=ink)=>e(x,y,w,h,c,s,2.5);
const circle=(x,y,r,c,s=ink)=>dot(x,y,r,c,s,2.5);
const petals=(n,r,w,h,fill,border=berry)=>repeat(n,i=>rot(i*360/n,0,0,e(0,r,w,h,typeof fill==='function'?fill(i):fill,border,1.2)));
const glint=(x,y)=>shine(x,y,5)+star(x+4,y-1,.5);
const rice=(base,accent)=>stem('M-9 21Q-10 5 4-20',pine,accent,3)
  +repeat(5,i=>rot(20,0,0,at(-3,-17+7*i,
    p('M0 0Q-10-1-8-12Q0-11 0 0Z',base,pine,1.4)+p('M2 3Q3-8 13-8Q12 1 2 3Z',base,pine,1.4))))
  +p('M-10 24Q-14 11-23 6Q-11 6-8 16Q-2 7 12 9Q0 15-5 25Z',lime,pine,1.8);
const apple=(a,b)=>p('M0-13C-22-28-30 9-11 21Q-6 24 0 21C17 32 34-18 13-17Q6-18 0-13Z',a,b,2.5)
  +l('M0-10Q0-19-5-24',wood,4)+leaf(0,-16,21,.58)+shine(-9,-6,5);
const citrus=(a=orange)=>circle(0,4,20,a,wood)+leaf(0,-14,48,.74)+l('M0-13L-2-21',wood,2.6)
  +shine(-9,-3,5)+repeat(4,i=>dot(4+i*3,14-i*2,1,'#da6d18'));
const pineTree=()=>{
  let body=rect(-4,8,8,16,2,brown);
  for(const [w,y]of [[23,17],[18,4],[13,-7]]){
    body+=at(0,y,p('M0-17Q'+w*.7+'-6 '+w+' 0Q0 7 '+(-w)+' 0Q'+(-w*.45)+'-5 0-17Z',lime,pine,2.6)
      +p('M0-16L'+(w*.8)+'-3Q10 2 5-4Q0 4-6-3Q-11 0 '+(-w*.8)+'-3Z','#f5ffff',pine,1.3));
  }
  return body;
};
const book=()=>p('M-24-14Q-10-20 0-12Q12-20 24-13V18Q10 14 0 22Q-8 15-24 18Z',teal,pine,2.1)
  +p('M-21-20Q-10-23 0-15Q11-22 21-19V13Q10 10 0 17Q-13 10-21 13Z',vanilla,wood,2)
  +l('M0-13V14M5 8L16 4M-17 4L-6 7','#ac6746',1.8)+blossom(-11,-6,.62,'#5bdae4')+blossom(11,-8,.65,'#ff8a9b');
const stars=()=>at(-11,6,blossom(0,0,1,blue))+at(12,7,blossom(0,0,1,teal))
  +blossom(0,2,1.2,purple)+blossom(-9,-6,1,pink)+blossom(9,-8,1.1,pink)+blossom(2,-5,.9,white)
  +star(-16,-13,.6)+star(15,0,.6);
const kite=()=>p('M0-22L22-4L0 14L-22-4Z',pink,berry)
  +p('M0-22V-4H-22ZM0-4H22L0 14Z',teal,pine,1.5)
  +l('M-22-4Q-27 6-22 20M22-4Q18 6 24 17',pine,2)
  +l('M0-19V10M-18-4H18',white,1.2)+star(0,-5,.75);
const wheel=()=>repeat(5,i=>rot(i*72,0,0,p('M0 0Q-21 3-17-13Q-8-27 5-21Q-7-16 0 0Z',rainbow[(3+i*2)%8],berry,1.5)))
  +dot(0,0,6,yellow,wood,1.6)+shine(-9,-12,3);
const iris=()=>petals(8,-12,7,11,i=>rainbow[i])+circle(0,0,9,yellow,wood)+shine(-3,-2);
const honey=()=>l('M0-13Q-4-22 7-23',wood,3)
  +repeat(5,i=>ellipse(0,14-7*i,19-Math.abs(i-2)*3,7,yellow,'#b96910'))
  +dot(6,8,4,wood)+shine(-8,-7,6);
const grain=()=>p('M-1 23Q-13 4-24-2Q-15 0-12 8Q-12-13-4-22Q6-12 4 4Q12-14 23-9L3 23Z',lime,pine,2)
  +rot(23,0,0,rect(-9,-22,18,41,9,yellow,wood,1.9)+repeat(4,i=>l('M-7 '+(-13+7*i)+'h14','#da7e16',1.7))+l('M-2-19V17M3-19V13','#da7e16',1.4))
  +p('M-6 20Q12 13 18 0Q20 20-6 23Z',lime,pine,1.6);
const balloon=()=>l('M-16 0L0 18L16 0M0 0V24',wood,1.6)
  +ellipse(-12,-4,10,13,pink)+ellipse(12,-3,10,13,blue)+ellipse(0,-9,10,13,yellow)
  +p('M-7 12H7L4 22H-4Z',brown,wood,2)+shine(-4,-14);
const clown=()=>petals(9,-15,7.5,9,i=>rainbow[i%8])+circle(0,0,15,vanilla)
  +dot(-6,-3,2,ink)+dot(6,-3,2,ink)+l('M-6 6Q0 12 7 6',berry,2.2)+dot(0,1,4,red,wood,1.4);
function motif(n){
  switch(n){
    case 5:return apple(red,berry);
    case 6:return ellipse(0,4,22,18,red,berry)+p('M0-12L5-22L7-14L18-15L10-8L12-2L0-9L-13-3L-8-11L-14-15Z',lime,pine,2)+glint(-10,-2);
    case 7:return rice(yellow,'#d4a51a');
    case 8:return citrus();
    case 9:return petals(15,-14,5,10,yellow,'#d88013')+circle(0,0,12,brown,wood)+petals(8,-7,1.3,2,'#feb249','#ec7a17');
    case 10:return grain();
    case 11:return repeat(4,i=>rot(-24+16*i,0,-15,p('M0-19Q-20-8-10 18Q-2 22 1 19Q-9 6 3-14Z',yellow,wood,1.3)))
      +l('M0-15L2-23',pine,5)+shine(-8,4);
    case 12:return repeat(3,i=>at((i-1)*10,8,rot(-9+9*i,0,0,rect(-3,-28,6,38,2,lime,pine,1.7)+l('M-4-18H4M-4-5H4',pine,2)+leaf(0,-16,30,.56)+leaf(0,-5,-77,.5))));
    case 13:return leaf(-2,12,105,.7)+blossom(-10,6,1,yellow)+blossom(10,4,1,yellow)+blossom(1,-11,1.12,cream);
    case 14:return pineTree();
    case 15:return l('M-11 7Q-10-7 1-19L16 1M0-12L2 14',green,3)+leaf(2,-16,-46,.6)
      +circle(-12,3,9,yellow,wood)+circle(10,3,9,yellow,wood)+circle(1,13,10,yellow,wood)+shine(-3,9);
    case 17:return book();
    case 18:return rot(-24,0,0,l('M0-5V11Q0 24 10 19Q14 17 11 12',wood,3.5)
      +p('M-23 0Q-20-19 0-19Q22-18 23 0Q17-8 11 1Q2-7-5 0Q-14-9-23 0Z',pink,berry,2)
      +p('M0-19Q-9-12-5 0Q2-7 11 1Q9-12 0-19Z',blue,pine,1.7)+dot(0,-19,3,gold));
    case 19:return kite();
    case 20:return iris();
    case 21:return leaf(-1,8,100,.86)+leaf(0,15,-100,.85)+petals(7,-10,8,12,purple,'#63284c')
      +rot(24,0,0,p('M-13-5Q-14 10 0 11Q18 8 12-5Q12-17 0-10Q-6-17-13-5Z',purple,'#63284c',2)+l('M-8-5Q4-14 6-3Q3 6-2 0','#6f2174',3));
    case 23:return l('M0-9L2-18L8-20',pine,5)+ellipse(-10,4,11,15,orange,wood)+ellipse(10,4,11,15,orange,wood)+ellipse(0,4,10,17,orange,wood)+shine(-2,-5);
    case 24:return balloon();
    case 25:return rice(lime,green);
    case 26:return stars();
    case 27:return leaf(-2,-9,-22,.84)
      +p('M0-20Q-18-21-18-12L-24-16L-19-3L-23-4Q-15 26 0 21Q21 22 23-2L17 2L22-14L13-9Q9-20 0-20Z',pink,berry,2.5)
      +ellipse(0,3,14,14,cream,berry)+repeat(7,i=>rot(i*360/7,0,3,dot(0,-6,1.5,ink)))+dot(0,3,2,ink);
    case 28:return l('M0-24V20',wood,2)
      +p('M-17 5Q-18-17 0-17Q17-17 17 5Z',blue,pine,2.4)+ellipse(0,5,17,4,teal,pine)+shine(-6,-8)
      +p('M-2 11L7 12L2 24L-5 20Z',pink,berry,1.6)+star(8,-8,.7);
    case 30:return rot(22,0,0,l('M0-6V25',wood,5)+l('M0-6V24',white,1.8)
      +circle(0,-6,17,pink,berry)+l('M5 7Q-9 10-13-4T4-19Q16-13 9-2Q0 6-5-2T2-9',cream,3.4)+shine(-7,-14));
    case 31:case 35:{
      const bear=n===31,coat=bear?brown:orange;
      const ears=bear?circle(-14,-10,9,brown,wood)+circle(14,-10,9,brown,wood)
        :p('M-21 2L-22-22L-4-10H4L22-22L21 2Z',coat,wood,2.7);
      return ears+ellipse(0,3,20,17,coat,wood)+ellipse(0,9,10,7,vanilla,wood)
        +dot(-8,0,2.1,ink)+dot(8,0,2.1,ink)+ellipse(0,6,3.2,2,ink,ink)
        +(bear?shine(-7,-8):l('M-14 7L-25 4M-14 10L-24 13M14 7L25 4M14 10L24 13',ink,2.4));
    }
    case 33:return ellipse(0,16,24,5,teal,pine)+p('M-19 13L-12-12H12L19 13Q0 23-19 13Z',yellow,wood,2)
      +ellipse(0,-12,13,5,orange,wood)+circle(2,-17,6,red,berry)+shine(-8,-4);
    case 34:return p('M-7-21Q-14 0 16 7Q21 8 23 3Q11 28-10 17Q-32-1-7-21Z',yellow,wood,2)
      +star(7,-8,1.2)+star(19,-18,.7)+shine(-12,1);
    case 36:return ellipse(0,14,24,9,lime,pine)+repeat(5,i=>rot(-64+32*i,0,15,
      p('M0 14Q-15 0 0-18Q15 0 0 14Z',i%2?pink:vanilla,berry,2)))+ellipse(0,11,9,5,yellow,wood);
    case 37:return leaf(0,19,-80,.8)+leaf(0,16,68,.8)+ellipse(-8,-4,7,18,white,wood)
      +ellipse(8,-4,7,18,white,wood)+e(-8,-6,3,12,pink)+e(8,-6,3,12,pink)+circle(0,10,8,lime,pine);
    case 44:return rect(-14,-14,28,24,9,teal,pine,2.5)+rect(-21,-5,42,19,7,red,berry,2.5)
      +circle(-12,14,7,ink,ink)+circle(12,14,7,ink,ink)+dot(-12,14,3,cream)+dot(12,14,3,cream)+rect(-9,-10,18,5,2,white)+shine(15,1);
    case 48:return repeat(6,i=>rot(i*60,0,0,l('M0 0V-22M-7-17L0-11L7-17','#2b6498',5)
      +l('M0 0V-22M-7-17L0-11L7-17','#b5faff',2.5)))+circle(0,0,6,teal,'#2b6498');
    case 49:return p('M-14 0H14L0 24Z',yellow,wood,2)+l('M-7 6L4 15M5 6L-4 15',wood,1.5)
      +circle(0,-10,12,cream,wood)+circle(-9,-3,10,pink,berry)+circle(9,-3,10,teal,pine)+shine(-12,-7);
    case 51:return repeat(5,i=>at(-18+9*i,4-i*2,rect(-3,-9,6,21,3,rainbow[i],ink,1.6)))
      +rot(12,0,0,l('M4 13V-21Q11-11 20-15',ink,5)+ellipse(-4,15,8,6,purple)+shine(-6,12));
    case 29:return wheel();
    case 42:return honey();
    case 43:return clown();
    case 50:return rot(15,0,0,l('M-7 10V-14L12-20V4','#392740',5)+l('M-6-10L12-15',teal,4)
      +ellipse(-13,13,10,7,teal)+ellipse(6,8,10,7,pink)+star(17,14,.65));
    default:throw Error('Unpainted jar '+n);
  }
}
const crown=at(21,50,rot(-32,0,0,
  p('M-15 11L-21-10L-7-4L0-19L9-4L21-11L15 12Z',yellow,wood,2)+rect(-16,8,32,7,3,peel,wood,1.6)
  +p('M-6 2L0-5L6 2L0 9Z',pink,berry,1.5)+dot(-20,-10,4,teal,pine,1.5)+dot(0,-18,4,teal,pine,1.5)+dot(20,-11,4,teal,pine,1.5)),.87);
const bottle=shadow(61,111,45,6)+p('M41 26V31Q14 32 13 50V94Q13 112 38 113H83Q107 112 107 92V51Q106 33 79 31V25Z',url('glassJar'),wood,3)
  +p('M23 55Q22 37 48 36L82 36Q100 40 99 56V89Q98 105 84 106H38Q23 105 23 92Z',url('label'),'#bd791e',1.8)
  +p('M25 45Q50 58 96 45L96 51Q67 63 24 51Z','#eebf6b','none')
  +rect(32,20,56,14,7,yellow,wood,2)+rect(38,8,44,20,6,url('cork'),wood,2.4)+ellipse(60,10,22,6,yellow,wood)
  +shine(27,40,7)+l('M18 55V74','#ffffdc',3)+shine(78,40,8)+star(94,51,.7)+star(28,91,.5);
function svg(body){
  const defs=Object.entries(paint).filter(([id])=>body.includes('url(#'+id+')')).map(([k,v])=>grad(k,v,!['glassJar','label','cork'].includes(k))).join('');
  return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" stroke-linejoin="round" stroke-linecap="round"><defs>'+defs+'</defs>'+body+'</svg>\n';
}
const dir=fileURLToPath(new URL('../public/legacy/life/market/',import.meta.url)),check=process.argv.includes('--check');
if(!check)mkdirSync(dir,{recursive:true});
function output(file,value){
  const target=join(dir,file);
  if(check){
    if(readFileSync(target,'utf8').replace(/\r\n/g,'\n')!==value)throw Error('Redraw '+file);
  }else writeFileSync(target,value);
}
const painted=FARM_SEEDS.filter(seed=>seed.jarImage);
for(const seed of painted){
  const n=Number(seed.cropId.slice(-2)),multi=seed.variant==='multi';
  output(seed.jarImage.split('/').at(-1),svg(bottle+at(60,76,motif(n),1.04)+(multi?crown:'')));
}
output('produce-stars.svg',svg(at(59,59,stars(),2.4)));
console.log(painted.length+' distinct jars + a bouquet');
