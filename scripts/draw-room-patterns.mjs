// Pattern-only drawings: these IDs have no recorded price. A sheet contains
// just the pieces of one room (4 columns), not a flattened scene. Every piece
// has its own focus, hit area and material action in the player.
import {ink,white,dark,cream,green,gold,repeat,grad,swatches,url,yellow,orange,red,pink,lime,teal,vanilla,brown,silver,
  black,purple,blue,p,e,dot,l,rect,group,at,rot,mirror,shine,star,stem,leaf,
  blossom,fruit,shadow} from './home-art.mjs';

const palettes={
  berry:[red,lime,'#8f1b3c','#fff0df'],
  country:[apricot(),lime,'#834023','#ffe7ab'],
  flower:[pink,lime,'#aa4560','#fff3ee'],
  mushroom:[red,vanilla,'#7f3625','#fdd979'],
  cocoa:[apricot(),brown,'#6e3523','#ffe6a6'],
  honey:[yellow,orange,'#8c481e','#fffb9b'],
  candy:[pink,sea(),'#763478','#ffed84'],
  moon:[blue,yellow,'#382474','#f5ebb0'],
  music:[black,teal,'#462051','#fffda4'],
  ice:[teal,blue,'#254289','#e6ffff']
};
function apricot(){return url('apricot');}
function sea(){return url('sea');}
const spot=(x,y,r)=>dot(x,y,r,white,'#692b31',1)+dot(x+1,y,.6*r,dark)+dot(x-1,y-1,.2*r,white);
const goldDot=(x,y,r)=>dot(x,y,r,yellow,'#783421',1.6)+shine(x-r*.35,y-r*.5,r*.4);
const drops=repeat(4,i=>at(25+22*i,6+i%2*5,dot(0,0,2,white)+star(-4,9,.39)));
const stamp={
  berry:p('M0-10C-28-19-9 15 0 14C14 9 24-18 0-10Z',red,'#9b2435',1.9)+
    p('M-11-12L-1-12L0-16L3-13L11-10L2-9L-1-4L-3-9Z',lime,green,1.2)+
    repeat(5,i=>dot(-7+i*3.4,i%2?5:-2,1,cream)),
  mushroom:p('M-5-2Q-12 16 0 14Q11 15 6-3Z',vanilla,ink,1.4)+p('M-15 0Q-12-16 0-15Q13-14 15 0Q10 6-15 0Z',red,ink,1.7)+
    dot(-8,-5,2.8,white)+dot(5,-8,4.6,white),
  country:leaf(-4,12,1,1.21)+leaf(-6,10,-62,.8),
  flower:blossom(0,0,1.27,'#ffd2df'),
  cocoa:dot(-10,-8,6,apricot(),ink,1.5)+dot(10,-8,6,apricot(),ink,1.5)+
    e(0,0,14,12,apricot(),ink,1.5)+dot(-6,-2,2,ink)+dot(6,-2,2,ink)+e(0,5,7,5,cream)+e(0,3,3,2.5,ink),
  candy:p('M0 12Q-27-4-12-12Q-4-14 0-6Q7-17 14-10Q23-2 0 12Z',pink,'#c72055',1.5)+shine(-9,-8,3),
  honey:e(-6,-9,5,7,white,ink,1.3)+e(6,-9,5,7,white,ink,1.3)+e(0,1,14,10,yellow,ink,1.5)+
    l('M-8-6Q-3 0-8 9M-2-8Q4 0-2 10',ink,3.1)+dot(8,-1,2,ink),
  moon:p('M7-14Q-4-7 1 2Q6 10 15 5Q5 20-9 10Q-25-7 7-14Z',yellow,'#7b4621',1.6)+star(10,-7,.74,cream),
  music:dot(-5,6,6,pink,dark,1.4)+l('M0 5V-13L10-8','#633065',4)+star(9,7,.36,gold),
  ice:repeat(6,i=>rot(60*i,0,0,l('M0 0V-14M-4-10L0-6L4-10','#367cca',3.9)+l('M0 0V-14M-4-10L0-6L4-10','#efffff',1.5)))
};

function sketch(style,piece){
  const [body,accent,s,light]=palettes[style],n=Number(piece.id)%1000;
  const badge=(x,y,k=1)=>at(x,y,stamp[style],k);
  const frame=(x,y,w,h,r=4,color=body,size=2)=>rect(x,y,w,h,r,color,s,size);
  const path=(d,c=body,w=2.2)=>p(d,c,s,w);
  const rim=(x,y,rx,ry,c=accent)=>e(x,y,rx,ry,c,s,2.1);
  const bars=(d,c=light,t=4)=>stem(d,s,c,t);
  const line=(d,w=2)=>l(d,s,w);
  const feet=mirror(frame(19,68,9,45,2,accent)+frame(14,106,19,7,2,body));
  const rimTop=path('M7 25L12 10Q34 18 60 7Q86 18 108 10L113 25Z',accent)+
    l('M21 19L82 17',light,1.3)+badge(60,17,.67);
  const books=repeat(6,i=>at(0,i%3,frame(4+i*13,0,11,23-i%3,2,[red,teal,lime,yellow,blue,pink][i],1.2)+
    l('M'+(6+i*13)+' 6h6',white,1.6)));
  const drawers=repeat(2,i=>frame(20,72+i*14,80,13,3,light,1.3)+goldDot(61,78+i*14,3.2));
  const bedhead=path('M12 87V26Q12 11 35 16Q52 1 60 8Q69 1 85 16Q108 11 108 26V87Z',body)+
    frame(18,32,84,44,9,light)+badge(60,22,.82);
  const under=feet+frame(11,15,98,92);
  const legs=mirror(frame(20,54,8,51,3,body)+frame(7,73,9,39,3,accent));
  const pillow=frame(13,62,94,32,10,body)+frame(14,59,92,20,11,light)+
    mirror(frame(6,47,19,49,9,accent)+shine(13,55,3));
  const rimSeat=path('M8 85H112Q98 104 60 102Q5 104 8 85Z',accent)+badge(60,93,.57);
  const teddyear=mirror(dot(30,22,17,body,s,2)+dot(30,22,10,light,s,1));
  const glass=frame(19,26,82,56,5,black)+frame(23,30,74,48,4,teal,1.7)+
    path('M24 67L59 31H75L34 77H24Z','#ffffff88',0)+star(82,50,.89);
  const taps=bars('M54 45V19Q56 9 68 17L73 30',silver,8)+
    mirror(rect(31,31,8,22,3,silver,s,1.4))+dot(34,30,6,red,s,2)+dot(85,30,6,blue,s,2);
  const bowl=path('M9 52Q13 85 60 84Q102 83 111 52Z',body)+rim(60,49,52,18,light)+
    rim(60,50,39,11,teal)+l('M30 46L57 45M56 55L85 52',white,1.9)+badge(60,76,.65);
  const cabinet=frame(13,52,94,48,9,body)+frame(20,62,80,32,6,light)+badge(60,76,.9);
  const tableTop=frame(6,45,108,30,8)+rim(60,47,54,25,light)+rim(60,46,45,17,body)+
    l('M25 38Q37 31 68 32',white,2.2)+badge(60,46,.89);
  const mirrorTop=frame(18,10,84,64,32,accent)+rim(60,42,35,25,teal)+
    path('M32 53L65 18Q78 20 79 23L43 63Z','#ffffff99',0)+star(79,52,.72)+badge(60,14,.71);
  const draught=at(0,0,l('M34 35C27 18 48 21 41 7M65 32C58 22 78 14 70 6','#fee9d2',4));
  const painting=frame(9,12,102,91,7,accent)+frame(15,17,90,81,3,light)+frame(19,21,82,73,0,teal)+
    path('M20 73Q39 47 60 74Q77 62 101 76V93H20Z',lime,1)+badge(57,49,1.68)+
    dot(86,31,8,yellow)+e(31,33,9,5,white)+star(31,53,.53);
  const tire=(x,y,r=14)=>dot(x,y,r,black,ink)+dot(x,y,r*.65,silver,dark,1.2)+goldDot(x,y,r*.35);
  const knob=(x,y,r=9)=>dot(x,y,r,vanilla,s,1.4)+dot(x,y,r*.56,red,s,1.1);
  switch(piece.shape){
    case 'bookcase':{
      const ins=n===145?repeat(3,y=>repeat(2,x=>at(39+x*43,33+y*23,
        path('M-11-10H11L20 0L11 10H-11L-20 0Z',orange,1.4)+badge(0,0,.59)))):
        at(16,23,books,.91)+frame(13,44,94,4,2,accent,1.5)+badge(38,59,.71)+at(52,50,books,.67);
      return under+frame(17,18,86,82,1,light)+ins+drawers+rimTop;
    }
    case 'rack':return frame(10,22,100,77,3,light)+frame(9,23,102,11,4)+
      frame(6,91,108,13,4,accent)+at(14,49,group('scale(.71 1.72)',books))+
      frame(77,43,24,43,2)+badge(90,63,.68)+badge(51,23,.83);
    case 'closet':return under+rimTop+mirror(frame(18,28,40,70,4,light)+goldDot(52,63,3.3)+
      frame(22,32,31,26,2,body,1.3)+badge(38,45,.74))+badge(60,86,.93);
    case 'drawers':return under+rimTop+drawers+frame(20,31,80,33,3,light)+badge(60,49,1.27);
    case 'tv':return feet+frame(10,17,100,84,11)+glass+frame(6,84,108,20,4,accent)+
      mirror(frame(13,88,32,12,1,light)+goldDot(29,94,3))+badge(55,53,1.36);
    case 'sofa':return feet+bedhead+mirror(frame(22,34,37,34,9,body)+badge(40,47,.89))+pillow+
      (style==='music'?mirror(dot(16,75,9,black,s,2)+dot(16,75,6,sea(),light,1.3))+note(81,16):rimSeat);
    case 'seat':return (style==='cocoa'?teddyear:'')+feet+bedhead+badge(61,50,.95)+pillow+rimSeat+
      path('M8 107Q54 121 112 107L110 111Q61 125 10 112Z',body,1.6);
    case 'swing':return bars('M8 111L21 10H98L113 111',accent,6)+mirror(line('M30 13V76',2.6))+
      frame(23,71,74,19,7)+badge(60,72,1.24)+rimTop;
    case 'stool':return feet+rim(60,78,39,27,body)+rim(60,55,47,27,body)+rim(60,54,23,11,light)+
      repeat(5,i=>dot(30+15*i,43+i%2*20,3.7,white))+badge(60,78,.76);
    case 'table':return legs+tableTop+(n===47||n===101?mirror(dot(23,45,4,white)+dot(41,57,4,white)):'');
    case 'desk':return legs+frame(9,42,102,29)+frame(17,62,42,41,2,accent)+
      repeat(2,i=>frame(20,66+i*18,36,14,3,light)+goldDot(38,73+i*18,2.4))+
      at(26,7,glass,.6)+at(23,50,books,.39)+badge(88,56,.65);
    case 'mirror':return feet+mirrorTop+cabinet;
    case 'rug':return rim(60,62,55,46,accent)+rim(60,62,48,40,light)+
      (n===252?rim(60,59,21,36,black)+rim(60,67,16,29,white)+mirror(spot(52,44,4))+path('M54 51H66L60 62Z',orange):
        badge(60,62,2.1))+mirror(badge(26,60,.77));
    case 'bed':return feet+bedhead+mirror(frame(23,32,33,24,6,vanilla))+
      path('M18 51H102L112 95H8Z',body)+mirror(badge(39,70,.76))+rimSeat;
    case 'den':return teddyear+rim(60,63,51,48,body)+rim(60,77,42,33,black)+
      rim(60,90,38,15,accent)+badge(60,28,1.02)+mirror(spot(34,43,4));
    case 'lounge':return bars('M17 111L65 43M101 111L23 49',apricot(),6)+
      path('M4 26Q9 7 28 14L62 56Q113 55 114 66V82L52 79Q24 79 4 26Z')+
      l('M11 26L46 61L108 68',light,6)+badge(67,63,.79);
    case 'lamp':return rim(60,107,23,7,body)+bars('M60 105V43',accent,5)+
      rim(60,40,25,25,yellow)+path('M18 43Q20 7 61 7Q101 10 104 43Z')+
      mirror(dot(37,30,5.5,white))+badge(60,25,1.15)+star(34,57,.56);
    case 'sink':return feet+cabinet+bowl+taps;
    case 'tub':return mirror(frame(24,89,12,24,4,accent))+path('M6 50Q10 101 29 105H91Q111 98 114 51Z')+
      rim(60,53,54,28,light)+rim(60,53,43,19,sea())+repeat(10,i=>rim(24+i*8,48+i%3*6,6,9,i%2||n!==198?white:pink))+
      badge(60,91,1.14)+dots();
    case 'loo':return frame(34,74,52,38,8,light)+rim(60,43,37,39,body)+rim(60,41,31,31,light)+
      badge(60,33,1.42)+at(0,21,bowl);
    case 'towel':return frame(21,14,71,11,5,accent)+mirror(frame(14,31,40,78,6,body)+
      frame(15,90,38,10,2,light)+badge(33,63,.95))+bars('M6 29H114',silver,4);
    case 'fridge':return under+mirror(frame(16,19,41,80,4,light)+badge(37,40,.74)+
      bars('M46 57V82',accent,3))+rimTop;
    case 'washer':return under+frame(18,25,84,74,7,light)+frame(12,13,96,21,4)+
      knob(81,24,6)+knob(95,24,6)+rim(60,68,30,30,silver)+rim(60,68,24,25,sea())+
      dots()+badge(33,23,.71);
    case 'cooker':return feet+frame(11,45,98,56)+frame(20,69,80,26,5,brown)+
      frame(17,78,86,8,2,light)+mirror(knob(31,58,8))+frame(5,40,110,7,3,accent)+
      frame(22,19,54,20,6,silver)+rim(49,21,25,7,accent)+goldDot(49,12,4.3)+badge(59,58,.75);
    case 'grill':return mirror(bars('M18 110L46 58',apricot(),8))+
      path('M8 46Q15 102 88 82Q111 73 112 46Z')+rim(60,46,52,19,black)+
      repeat(6,i=>at(21+15*i,32,bars('M0 1V26',silver,1.8)+dot(0,8+i%2*8,6,i%2?red:lime,s,1.4)))+
      draught+badge(60,74,.91);
    case 'painting':return bars('M15 113L61 17L103 113',apricot(),7)+painting;
    case 'piano':return feet+bedhead+frame(3,64,114,32,3)+frame(9,65,102,20,2,white)+
      repeat(12,i=>frame(14+i*8,66,4,11,1,black,1))+mirror(badge(29,44,1.01))+note(64,50);
    case 'teddy':return teddyear+rim(60,84,38,26,body)+mirror(rim(29,95,17,15,light))+
      at(60,44,stamp.cocoa,2.55)+at(60,83,stamp.candy,1.28);
    case 'heart':return at(60,56,stamp.candy,3.26)+badge(60,51,1.44);
    case 'car':return frame(17,20,84,64,21)+mirror(frame(26,34,29,34,6,sea()))+
      frame(6,57,108,41,11,accent)+mirror(tire(28,96))+badge(60,75,1.23);
    case 'ladder':return mirror(bars('M18 110L29 10',apricot(),10))+
      repeat(6,i=>bars('M23 '+(16+i*17)+'H99',[red,orange,yellow,lime,blue,purple][i],6));
    case 'slide':return mirror(bars('M29 106V27',orange,7))+
      path('M28 25C81 9 49 85 113 79L109 104Q56 114 51 52Q47 30 28 44Z')+
      l('M32 31C77 25 51 98 105 89',light,6)+badge(30,20,1.21);
    case 'wheel':return rim(60,61,52,51,body)+rim(60,61,33,33,accent)+rim(60,61,26,26,light)+
      repeat(9,i=>rot(40*i,60,61,goldDot(60,19,4.2)))+badge(60,61,1.44);
    case 'seesaw':return path('M45 111L54 54H64L75 111Z',accent)+rot(17,60,57,
      frame(4,48,112,17,5,body)+mirror(frame(6,23,10,27,3,accent))+mirror(frame(20,32,7,17,2,accent)))+goldDot(60,58,7);
    case 'bike':return mirror(tire(30,85,24)+bars('M30 85L58 44',lime,4.6))+
      bars('M86 86L77 13H97',teal,5)+bars('M18 41H47L60 86',pink,6)+goldDot(60,84,8);
    case 'clock':return rim(60,61,51,51,body)+rim(60,61,41,41,light)+
      repeat(12,i=>rot(30*i,60,61,dot(60,25,2,s)))+line('M41 40L60 61L81 53',4)+badge(60,86,.75);
    case 'cooler':return cabinet+rim(60,33,31,27,sea())+star(55,18,1)+frame(31,53,58,10,3)+
      mirror(knob(45,68,5));
    case 'cone':return cabinet+rim(60,32,27,19,pink)+rim(60,17,18,11,pink)+frame(21,45,78,13,4)+
      path('M53 68H74L62 105Z',yellow)+rim(63,68,14,11,white);
    case 'cube':return group('translate(0 13)',path('M11 26L49-4H107L70 26Z',light)+
      path('M70 26L107-4V65L70 97Z',accent)+repeat(3,i=>repeat(3,j=>
        frame(10+i*20,25+j*24,20,24,1,n===294?[lime,url('bubble'),yellow,blue,teal][(i+j)%5]:[body,light,accent][(i+j)%3])))+note(38,68));
    case 'drums':return mirror(bars('M16 106V31',silver,3.4)+rim(16,27,14,7,yellow)+
      frame(21,35,30,42,4,body)+rim(36,37,16,7,light)+frame(7,66,23,32,3,red)+rim(18,65,13,6,light))+
      rim(60,76,32,35,accent)+rim(60,76,28,31,black)+note(58,81)+drops;
    default:throw Error(piece.shape);
  }
  function dots(){return mirror(dot(41,71,4,white)+dot(38,54,3,white)+star(44,62,.55));}
  function note(x,y){return at(x,y,stamp.music,1.04);}
}

export function patternSheet(room){
  const defs='<clipPath id="tile"><rect width="120" height="120"/></clipPath>\n';
  const body=room.pieces.map(piece=>{
    const x=piece.slot%4*120,y=Math.floor(piece.slot/4)*120;
    return at(x,y,'<g clip-path="url(#tile)">'+
      (piece.y>300?shadow(60,108,41,8):'')+sketch(room.style,piece)+'</g>');
  }).join('');
  return {body,viewBox:'0 0 480 '+room.rows*120,defs};
}
