// 本地画纸素材：只生成画板原有的色值、线宽和坐标。展厅、PNG 和
// 本地审稿使用同一份展开的画稿，不发送图片、资源地址或可执行的图形。
(function(root){
  'use strict';
  const ink='#633a2d',sea='#167e94',red='#dc5945',gold='#ffbf37',leaf='#72b353';
  const edge=(n,max)=>Math.min(max,Math.max(0,Math.round(n)));
  const stroke=(color,width,xy)=>[color,width,...xy.map((v,i)=>edge(v,i%2?539:719))];
  const oval=(x,y,w,h=w,steps=36)=>Array.from({length:steps},(_,i)=>{
    const a=i*Math.PI*2/steps;return [x+w*Math.cos(a),y+h*Math.sin(a)];
  }).flat();
  const loop=xy=>[...xy,...xy.slice(0,2)];
  const star=(x,y,r,n=5,k=.49)=>Array.from({length:n*2},(_,i)=>{
    const a=i*Math.PI/n,d=i%2?k*r:r;return [x+Math.sin(a)*d,y-Math.cos(a)*d];
  }).flat();
  const region=xy=>({xy});
  const fixed=(xy,color)=>({xy,color});
  const dot=(x,y,r,color=ink)=>({line:stroke(color,r*2,[x,y])});
  const arc=(points,color=ink,width=8)=>({line:stroke(color,width,points)});
  // The last enclosing region wins, including fixed white cut-outs.
  function spans(poly,y){
    const xs=[];
    for(let i=0,j=poly.length-2;i<poly.length;j=i,i+=2){
      const a=poly[i+1],b=poly[j+1];
      if((a<=y&&y<b)||(b<=y&&y<a))xs.push(poly[i]+(y-a)*(poly[j]-poly[i])/(b-a));
    }
    return xs.sort((a,b)=>a-b);
  }
  function hit(sheet,x,y){
    const shapes=sheets[sheet]?.parts;
    if(shapes)for(let i=shapes.length-1;i>=0;i--){
      const p=shapes[i];
      if(p.xy&&spans(p.xy,y).filter(v=>v>x).length%2)return p.color?-1:i;
    }
    return -1;
  }
  // A filled section is laid down in even horizontal strokes. A serpentine
  // path may continue only where the previous span still overlaps it: never
  // join across an indentation. The final contour covers the rounded ends.
  function paintRegion(lines,xy,color){
    const ys=xy.filter((_,i)=>i%2),start=Math.min(...ys),end=Math.max(...ys);
    let path=[],last;
    const flush=()=>{if(path.length)lines.push(stroke(color,10,path));path=[];};
    for(let y=start+3;y<end;y+=7){
      const xs=spans(xy,y);
      for(let j=0;j+1<xs.length;j+=2){
        const l=xs[j],r=xs[j+1];
        if(xs.length>2||!last||last<l-10||last>r+10)flush();
        const back=path.length&&last>(l+r)/2;
        path.push(back?r:l,y,back?l:r,y);last=path.at(-2);
        if(xs.length>2)flush();
      }
    }
    flush();lines.push(stroke(ink,10,loop(xy)));
  }
  const sheets={
    stone:{name:'熊猫石头',parts:[
      fixed([63,344,75,269,103,212,161,152,244,103,344,83,431,80,526,110,595,153,645,232,662,297,646,376,593,433,506,469,386,483,272,475,181,453,108,413],'#dfd3b9'),
      fixed(oval(245,196,54,53),'#503a37'),fixed(oval(473,196,54,53),'#503a37'),
      region(oval(360,299,169,138,52)),
      fixed(oval(282,283,43,55),'#503a37'),fixed(oval(438,283,43,55),'#503a37'),
      dot(292,272,14,'#ffffff'),dot(428,272,14,'#ffffff'),dot(295,275,7),dot(425,275,7),
      fixed(oval(360,312,18,10),ink),
      arc([360,324,360,340,346,353,331,351,321,343]),arc([360,340,374,353,389,351,399,343]),
      region(oval(263,352,24,13)),region(oval(457,352,24,13)),
      region([355,426,269,388,256,432,273,466,357,437]),region([365,426,451,388,464,432,447,466,363,437]),
      region(oval(360,430,23)),region(oval(540,208,51,24)),region(oval(491,157,22,41)),
      arc([501,207,533,201],leaf,5),arc([153,216,183,188], '#fff9dc',10),dot(138,239,6,'#fff9dc')]},
    balloon:{name:'晴空旅行',parts:[
      arc([238,289,320,429,399,429,482,289]),arc([310,324,344,433]),arc([410,324,376,433]),
      region([288,305,235,274,194,212,194,151,221,95,279,53,357,40,430,50,491,91,519,152,522,206,494,263,430,310,410,357,313,357]),
      region([312,357,289,306,260,246,249,190,261,128,282,91,315,58,357,40,402,57,441,102,465,169,465,202,449,257,431,304,407,357]),
      region(oval(357,190,47,145,44)),region([207,240,282,263,350,268,425,262,507,240,480,279,428,309,354,318,286,309,238,279]),
      region([282,405,432,405,412,481,378,492,333,492,301,481]),region([275,397,437,397,437,423,275,423]),
      region([66,305,47,293,48,264,72,251,86,224,117,216,144,232,151,248,184,252,203,272,202,295,186,305]),
      region(oval(594,101,42)),region(star(584,326,42)),region(star(144,132,33)),
      arc([311,445,321,466,339,470],ink,5)]},
    lagoon:{name:'海底泡泡',parts:[
      region([192,273,81,166,61,178,86,247,83,314,59,357,81,369]),
      region([233,180,256,100,301,83,368,95,432,172]),region([282,378,372,440,412,409,408,353]),
      region(oval(351,270,198,119,48)),
      region([189,205,246,170,279,160,256,218,257,289,271,332,295,384,234,367,211,353,201,321,191,264]),
      region([357,151,402,154,372,230,371,309,409,383,350,389,324,324,319,260]),
      region([410,279,345,241,314,246,291,272,301,303,325,326,367,322]),
      fixed(oval(459,230,39,42),'#ffffff'),dot(470,234,18),dot(476,225,6,'#ffffff'),
      arc([476,297,492,314,510,315,532,302]),region(oval(573,165,26)),region(oval(624,96,39)),region(oval(574,57,12)),
      region([549,501,506,459,491,417,496,366,528,387,557,455,544,393,583,328,588,392,569,457,618,409,655,408,626,456,594,501]),
      region(oval(429,483,35,18)),region(oval(139,454,71,31)),region(oval(230,477,50,20))]},
    house:{name:'蘑菇小屋',parts:[
      arc([40,481,201,448,359,439,543,449,681,475],leaf,13),
      region([200,239,503,222,516,342,508,452,193,452,183,329]),
      region([228,451,228,365,238,340,266,324,296,329,315,348,319,370,319,451]),
      region(oval(420,335,53)),arc([419,284,419,387]),arc([368,335,472,335]),dot(297,387,9),
      region([97,239,120,177,166,118,227,78,289,58,351,50,424,58,490,82,549,126,601,193,618,231,614,260,588,277,122,277,99,263]),
      region(oval(229,155,48,36)),region(oval(391,127,39,33)),region(oval(342,226,32,24)),
      region(oval(517,201,47,34)),region(oval(151,221,18)),
      arc([585,456,585,377],leaf,8),region(oval(560,415,23,12)),region(oval(611,408,22,15)),
      region(star(585,355,51,7,.7)),region(oval(585,355,17))]}
  };
  function template(key,colors={}){
    const out=[];
    for(const [i,p] of sheets[key].parts.entries()){
      if(p.line)out.push(p.line);
      else paintRegion(out,p.xy,p.color||colors[i]||'#ffffff');
    }
    return out;
  }
  function stamp(key,x,y,color){
    x=edge(x,719);y=edge(y,539);
    const paths=[],add=(c,w,xy)=>paths.push(stroke(c,w,xy));
    const dot=(c,d,dx=0,dy=0)=>add(c,d,[x+dx,y+dy]);
    const line=(c,w,...pts)=>add(c,w,pts.map((n,i)=>n+(i%2?y:x)));
    if(key==='sun'){
      for(let i=0;i<8;i++){
        const v=Math.PI*i/4,a=Math.cos(v),b=Math.sin(v);line(gold,6,25*a,25*b,32*a,32*b);
      }
      dot(red,36);dot(gold,30);dot(ink,5,-6,-3);dot(ink,5,6,-3);line(ink,3,-5,4,0,7,5,4);
    }else if(key==='paw'){
      dot(color,32,0,9);for(const [a,b] of [[-21,-4],[-9,-19],[9,-19],[21,-4]])dot(color,13,a,b);
    }else if(key==='heart'){
      line(color,15,0,-4,-12,-16,-22,-12,-21,-2,0,20,21,-2,22,-12,12,-16,0,-4,0,11);
      line('#ffffff',4,-16,-10,-12,-12);
    }else if(key==='bud'){
      line(sea,5,0,22,0,1);line(leaf,16,-3,-1,-17,-15);line(leaf,16,3,-4,20,-20);line(leaf,8,-24,21,25,21);
    }else if(key==='flower'){
      for(let i=0;i<6;i++)dot(color,21,17*Math.cos(i*Math.PI/3),17*Math.sin(i*Math.PI/3));
      dot('#ffffff',22);dot(gold,15);
    }else if(key==='star'){
      add(color,8,loop(star(x,y,26)));dot(gold,19);
    }
    return paths;
  }
  function frame(key,c){
    if(!key)return [];
    const out=[];
    const rect=(d,w,color)=>out.push(stroke(color,w,[d,d,719-d,d,719-d,539-d,d,539-d,d,d]));
    if(key==='post'){
      rect(12,21,'#fff5cf');rect(25,3,ink);
      for(let n=0;n<22;n++)for(const y of [12,527])out.push(stroke(n%2?sea:red,12,[18+n*32,y+4,31+n*32,y-4]));
      for(let n=0;n<15;n++)for(const x of [12,707])out.push(stroke(n%2?red:sea,12,[x-4,37+n*33,x+4,50+n*33]));
    }else{
      rect(12,22,key==='star'?sea:leaf);rect(16,4,'#fff9cf');rect(29,4,c);
      for(const [x,y] of [[36,36],[36,503],[683,36],[683,503]]){
        out.push(stroke('#fff4cd',32,loop(oval(x,y,15,15,12))),...stamp(key,x,y,c));
      }
    }
    return out;
  }
  root.BoxArtKit={sheets,template,hit,stamp,frame,stamps:{sun:'太阳',heart:'爱心',star:'星星',flower:'小花',paw:'脚印',bud:'新芽'},frames:{post:'彩邮',star:'星光',flower:'花园'}};
})(window);
