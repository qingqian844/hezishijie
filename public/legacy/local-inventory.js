/* Independent local inventory. Layout follows bp2.png and css/style.css. */
(function () {
  'use strict';
  const ASSET = 'canvas/mall/assets/';
  const PACK_IDS = new Set(["10022","10318","10084","10114","10162","10182","aquarius","baozi","cattle","n95","snailcar","tiger","zztest","aomamabanma","beegift","blackmj","bohemao","caomei","cpkj","cpky","diaochan","falalabaozi","happy_game","konglong","kucha","liubei","meiying_b","MJ","paopaohu","paopaotun","share","shituotuo","shunv","simayi","snail_hat","sunbottle","sunflower","tent","tieniuiniu","touzi","tuzhu","xiahouyuan","xigua","zhangfeii","zhenji","zhentan007","zhihuihuapen","zhoutai","zhugeliang","10045","10106","10120","10180","10365","40006","40007","40008"]);
  // Canonical inventory IDs share source packages; no duplicate shop products.
  const PACK_ALIASES = Object.freeze({"10273":"meiying_b","10190":"meiying_b","10181":"meiying_b","10111":"meiying_b","10026":"kucha","10045":"snail_hat","10106":"zhihuihuapen","10120":"sunflower","10180":"baozi","10365":"aquarius","40000":"snailcar","40001":"aomamabanma","40002":"falalabaozi","40006":"zhentan007","40007":"paopaohu","40008":"tieniuiniu"});
  // Locomotion belongs to the equipped item, not its speed or whether its
  // art happens to include the box. Numeric catalog IDs and preserved source
  // aliases must agree for both the owner and every remote avatar.
  const purpleTint='hue-rotate(36deg) saturate(1.14) brightness(1.25)';
  const MEMBER_IDS=new Set(['10080','zztest','10110','10190','10273','10075','10224','paopaotun','10197','10196','10191','10192']);
  const TRANSPORT_IDS = new Set(['snailcar','40000','40001','40002','40004','f6','40005','40006','zhentan007','40007','paopaohu','40008','tieniuiniu','40009','40028','40029','40030','40031','40032','40033','40034','teacup','aomamabanma','falalabaozi']);
  const FLOAT_IDS = new Set(['10181','10111','meiying_b','10190','10273','swim','10040','shark','10033','space','10007','no7','10020','bee','10112','ghost','soul','ice','10159','airballon','10119','smile','cloud','change','mooncake']);
  function motionFor(id) {
    id = String(id || 'default');
    if (TRANSPORT_IDS.has(id)) return 'ride';
    if (/^1018[6-8]$/.test(id)) return 'float';
    const packId = PACK_ALIASES[id] || id;
    return FLOAT_IDS.has(id) || window.CAP_PACKS?.[packId]?.walker === false ? 'float' : 'walk';
  }
  function usesSpring(id) { return motionFor(id) === 'walk'; }
  // Front-facing legacy placements from the mall's PV table. A -15px image
  // offset is included here because this renderer resets the map image rule.
  const LEGACY = {
    // Source-led front-only community hat layers; live native body and foot stay.
    '10121':{src:'assets/wear/community/10121-v1.png',local:true,width:84,top:-29.281,left:-17},
    '10120':{src:'assets/wear/community/10120-v1.png',local:true,width:96,top:-18,left:-23},
    '10118':{src:'assets/wear/community/10118-v1.png',local:true,width:128,top:-66,left:-39},
    '10117':{src:'assets/wear/community/10117-v1.png',local:true,width:76,top:-28.339,left:-13},
    '10116':{src:'assets/wear/community/10116-v1.png',local:true,width:100,top:-29.961,left:-23.435},
    '10115':{src:'assets/wear/community/10115-v1.png',local:true,width:106,top:-31.412,left:-26.5},
    '10106':{src:'assets/wear/community/10106-v1.png',local:true,width:92.127,top:-29.718,left:-19.397},
    '10353':{src:'assets/wear/community/10353-v1.png',local:true,width:54,top:-60.73,left:-0.289},
    // AI video-reference reconstruction; one front-facing static layer each.
    '10050':{src:'assets/wear/10050.png',local:true,width:100,top:-40,left:-25},
    '10045':{src:'assets/wear/10045.png',local:true,width:96,top:-20,left:-23},
    '10237':{src:'assets/wear/10237.png',local:true,width:96,top:-41,left:-23},
    '10276':{src:'life/episode2/craft-cap-10276.png',local:true,width:58,top:-15,left:-3},
    '10277':{src:'life/episode2/craft-cap-10277.png',local:true,width:55,top:-13,left:-1},
    '10310':{src:'life/episode2/craft-cap-10310.png',local:true,width:54,top:-13,left:-1},
    '10278':{src:'life/episode2/craft-cap-10278.png',local:true,width:72,top:-25,left:-10},
    // AI static mask; transparent face window. Placement is a local rebuild.
    '10311':{src:'life/episode2/craft-cap-10311.png',local:true,width:84,top:-9,left:-16},
    rookie:{src:'UI/handbook/rookie.svg',local:true,width:56,top:-7,left:-3},
    no7:{src:'canvas/dig_mine/assets/no7.png',local:true,width:65,height:90,top:-32,left:-7,showBody:false,showFoot:false},
    '10020':{src:'canvas/dig_mine/assets/no7.png',local:true,width:65,height:90,top:-32,left:-7,showBody:false,showFoot:false},
    '10318': {src:'wear/10318.png', local:true, width:74, top:-32, left:-13},
    // Recovered NW core.js wear('swim'): one original 71x57 PNG, shared by
    // source ID 10040. No complete Flash direction animation was recovered.
    // swimFloat owns the image's -12/-9px offset; keep the source layer at 42px.
    swim: {src:'wear/swim.png',width:71,top:42,left:-10,showFoot:false,paddingBottom:18,swimFloat:true},
    '10040': {src:'wear/swim.png',width:71,top:42,left:-10,showFoot:false,paddingBottom:18,swimFloat:true},
    mooncake: {src:'wear/mooncake.png', width:70, height:40, top:3, left:-7, showFoot:false, showBody:false},
    f6: {src:'wear/transport/f6.gif', width:140, top:-45, left:-48, showFoot:false, showBody:false},
    '40004': {src:'wear/transport/f6.gif', width:140, top:-45, left:-48, showFoot:false, showBody:false},
    ice: {src:'wear/ice-pack.png', width:55, height:55, top:5, left:-2, showFoot:false, showBody:false, crop:true},
    ghost: {src:'wear/ghost.png', width:55, height:55, top:5, left:-2, showFoot:false, showBody:false},
    soul: {src:'wear/soul.png', width:55, height:55, top:5, left:-2, showFoot:false, showBody:false},
    airballon: {src:'wear/airballon.png', width:133, height:70, top:-121, left:-42, scale:.75, showFoot:false},
    '10119': {src:'wear/airballon.png', width:133, height:70, top:-121, left:-42, scale:.75, showFoot:false},
    smile: {src:'wear/smile.png', width:70, height:70, top:-27, left:-10, showFoot:false, showBody:false},
    teacup: {src:'wear/teacup.png', width:128, top:-30, left:-37, showFoot:false, showBody:false},
    '40034': {src:'wear/teacup.png', width:128, top:-30, left:-37, showFoot:false, showBody:false},
    // Preserved source previews; native packs and generated direction views
    // above the fallback take precedence during mounted rendering.
    '40009': {src:'wear/transport/40009-v1.png',width:128,top:-18,left:-38,showFoot:false},
    '40008': {src:'wear/transport/40008-v1.png',width:120,top:-25,left:-34,showFoot:false},
    '40007': {src:'wear/transport/40007-v1.png',width:120,top:-25,left:-34,showFoot:false},
    '40006': {src:'wear/transport/40006-v1.png',width:126,top:-27,left:-37,showFoot:false},
    '40005': {src:'wear/transport/40005-v1.png',width:140,top:-15,left:-42,showFoot:false},
    '40029': {src:'wear/transport/40029-v1.png',width:120,top:-25,left:-34,showFoot:false},
    '40028': {src:'wear/transport/40028-v1.png',width:126,top:-18,left:-37,showFoot:false},
  };
  // 白头巾 10028：复用五幅原始角度，帽结和长带只随对应的侧面镜像。
  const SCARF_VIEWS=['scarfw.png','sw.svg','e.png','nw.png','n.png','nw.png','e.png','sw.svg']
    .map((file,i)=>({
      src:(i?'assets/wear/community/directions/scarfw/':ASSET+'wear/')+file,
      mirror:i===1||i===3||i===6, showBody:true,showFoot:true,scale:1,
      ...(i===1||i===7?{rearFrom:.68}:{})
    }));
  // Independently rebuilt static views; original registration/timing remain unknown.
  const DIRECTIONAL = {"10106":[{"src":"assets/wear/community/10106-v1.png","width":92.127,"top":-29.718,"left":-19.397,"mirror":false,"showBody":true,"showFoot":true,"scale":1},{"src":"assets/wear/community/directions/10106/se-v2.png","width":90.905,"top":-28.926,"left":-23.036,"mirror":false,"showBody":true,"showFoot":true,"scale":1},{"src":"assets/wear/community/directions/10106/e-v2.png","width":86.64,"top":-29.169,"left":-18.876,"mirror":false,"showBody":true,"showFoot":true,"scale":1},{"src":"assets/wear/community/directions/10106/ne-v1.png","width":85.278,"top":-40.313,"left":-18.247,"mirror":false,"showBody":true,"showFoot":true,"scale":1},{"src":"assets/wear/community/directions/10106/n-v1.png","width":92.308,"top":-39.665,"left":-19.47,"mirror":false,"showBody":true,"showFoot":true,"scale":1},{"src":"assets/wear/community/directions/10106/nw-v1.png","width":87.826,"top":-34.817,"left":-18.604,"mirror":false,"showBody":true,"showFoot":true,"scale":1},{"src":"assets/wear/community/directions/10106/w-v3.png","width":86.782,"top":-30.584,"left":-18.652,"mirror":false,"showBody":true,"showFoot":true,"scale":1},{"src":"assets/wear/community/directions/10106/sw-v2.png","width":89.883,"top":-27.569,"left":-21.246,"mirror":false,"showBody":true,"showFoot":true,"scale":1}],"10115":[{"src":"assets/wear/community/10115-v1.png","width":106,"top":-31.412,"left":-26.5,"mirror":false,"showBody":true,"showFoot":true,"scale":1},{"src":"assets/wear/community/directions/10115/se-v1.png","width":89.896,"top":-23.592,"left":-22.005,"mirror":false,"showBody":true,"showFoot":true,"scale":1},{"src":"assets/wear/community/directions/10115/e-v1.png","width":93.597,"top":-24.239,"left":-14.401,"mirror":false,"showBody":true,"showFoot":true,"scale":1},{"src":"assets/wear/community/directions/10115/ne-v1.png","width":94.726,"top":-28.845,"left":-17.485,"mirror":false,"showBody":true,"showFoot":true,"scale":1},{"src":"assets/wear/community/directions/10115/n-v1.png","width":98.619,"top":-28.713,"left":-22.809,"mirror":false,"showBody":true,"showFoot":true,"scale":1},{"src":"assets/wear/community/directions/10115/nw-v1.png","width":90.556,"top":-26.083,"left":-24.644,"mirror":false,"showBody":true,"showFoot":true,"scale":1},{"src":"assets/wear/community/directions/10115/w-v1.png","width":89.431,"top":-21.127,"left":-30.292,"mirror":false,"showBody":true,"showFoot":true,"scale":1},{"src":"assets/wear/community/directions/10115/sw-v1.png","width":95.143,"top":-26.588,"left":-20.409,"mirror":false,"showBody":true,"showFoot":true,"scale":1}],"10116":[{"src":"assets/wear/community/10116-v1.png","width":100,"top":-29.961,"left":-23.435,"mirror":false,"showBody":true,"showFoot":true,"scale":1},{"src":"assets/wear/community/directions/10116/se-v1.png","width":68.094,"top":-28.509,"left":-12.482,"mirror":false,"showBody":true,"showFoot":true,"scale":1},{"src":"assets/wear/community/directions/10116/e-v1.png","width":65.33,"top":-24.062,"left":-5.743,"mirror":false,"showBody":true,"showFoot":true,"scale":1},{"src":"assets/wear/community/directions/10116/ne-v1.png","width":85.21,"top":-28.487,"left":-13.831,"mirror":false,"showBody":true,"showFoot":true,"scale":1},{"src":"assets/wear/community/directions/10116/n-v1.png","width":87.808,"top":-24.562,"left":-17.404,"mirror":false,"showBody":true,"showFoot":true,"scale":1},{"src":"assets/wear/community/directions/10116/nw-v1.png","width":64.571,"top":-34.084,"left":-7.382,"mirror":false,"showBody":true,"showFoot":true,"scale":1},{"src":"assets/wear/community/directions/10116/w-v1.png","width":59.195,"top":-21.337,"left":-7.691,"mirror":false,"showBody":true,"showFoot":true,"scale":1},{"src":"assets/wear/community/directions/10116/sw-v1.png","width":63.281,"top":-23.85,"left":1.032,"mirror":false,"showBody":true,"showFoot":true,"scale":1}],"10117":[{"src":"assets/wear/community/10117-v1.png","width":76,"top":-28.339,"left":-13,"mirror":false,"showBody":true,"showFoot":true,"scale":1},{"src":"assets/wear/community/directions/10117/se-v1.png","width":66.229,"top":-25.658,"left":-5.687,"mirror":false,"showBody":true,"showFoot":true,"scale":1},{"src":"assets/wear/community/directions/10117/e-v1.png","width":76,"top":-26.547,"left":-10.956,"mirror":false,"showBody":true,"showFoot":true,"scale":1},{"src":"assets/wear/community/directions/10117/ne-v1.png","width":68.512,"top":-26.023,"left":-5.035,"mirror":false,"showBody":true,"showFoot":true,"scale":1},{"src":"assets/wear/community/directions/10117/n-v1.png","width":72.438,"top":-26.65,"left":-9.719,"mirror":false,"showBody":true,"showFoot":true,"scale":1},{"src":"assets/wear/community/directions/10117/nw-v1.png","width":62.837,"top":-23.894,"left":-10.503,"mirror":false,"showBody":true,"showFoot":true,"scale":1},{"src":"assets/wear/community/directions/10117/w-v1.png","width":68.851,"top":-25.433,"left":-12.161,"mirror":false,"showBody":true,"showFoot":true,"scale":1},{"src":"assets/wear/community/directions/10117/sw-v1.png","width":70.839,"top":-27.474,"left":-12.978,"mirror":false,"showBody":true,"showFoot":true,"scale":1}],"10118":[{"src":"assets/wear/community/10118-v1.png","width":128,"top":-66,"left":-39,"mirror":false,"showBody":true,"showFoot":true,"scale":1},{"src":"assets/wear/community/directions/10118/se-v1.png","width":128,"top":-68.634,"left":-39.207,"mirror":false,"showBody":true,"showFoot":true,"scale":1},{"src":"assets/wear/community/directions/10118/e-v1.png","width":124.881,"top":-67.659,"left":-38.558,"mirror":false,"showBody":true,"showFoot":true,"scale":1},{"src":"assets/wear/community/directions/10118/ne-v1.png","width":121.394,"top":-65.329,"left":-33.966,"mirror":false,"showBody":true,"showFoot":true,"scale":1},{"src":"assets/wear/community/directions/10118/n-v1.png","width":124.881,"top":-65.66,"left":-34.513,"mirror":false,"showBody":true,"showFoot":true,"scale":1},{"src":"assets/wear/community/directions/10118/nw-v1.png","width":125.317,"top":-65.762,"left":-39.167,"mirror":false,"showBody":true,"showFoot":true,"scale":1},{"src":"assets/wear/community/directions/10118/w-v1.png","width":125.646,"top":-65.384,"left":-39.819,"mirror":false,"showBody":true,"showFoot":true,"scale":1},{"src":"assets/wear/community/directions/10118/sw-v1.png","width":126.31,"top":-67.511,"left":-35.548,"mirror":false,"showBody":true,"showFoot":true,"scale":1}],"10120":[{"src":"assets/wear/community/10120-v1.png","width":96,"top":-18,"left":-23,"mirror":false,"showBody":true,"showFoot":true,"scale":1},{"src":"assets/wear/community/directions/10120/se-v1.png","width":85.088,"top":-17.772,"left":-12.809,"mirror":false,"showBody":true,"showFoot":true,"scale":1},{"src":"assets/wear/community/directions/10120/e-v1.png","width":83.772,"top":-17.387,"left":-1.517,"mirror":false,"showBody":true,"showFoot":true,"scale":1},{"src":"assets/wear/community/directions/10120/ne-v2.png","width":84.668,"top":-18.319,"left":-16.884,"mirror":false,"showBody":true,"showFoot":true,"scale":1},{"src":"assets/wear/community/directions/10120/n-v1.png","width":84.252,"top":-17.887,"left":-13.433,"mirror":false,"showBody":true,"showFoot":true,"scale":1},{"src":"assets/wear/community/directions/10120/nw-v1.png","width":90.956,"top":-18.768,"left":-11.048,"mirror":false,"showBody":true,"showFoot":true,"scale":1},{"src":"assets/wear/community/directions/10120/w-v2.png","width":88.454,"top":-18.015,"left":-30.056,"mirror":false,"showBody":true,"showFoot":true,"scale":1},{"src":"assets/wear/community/directions/10120/sw-v1.png","width":81.515,"top":-17.87,"left":-8.767,"mirror":false,"showBody":true,"showFoot":true,"scale":1}],"10121":[{"src":"assets/wear/community/10121-v1.png","width":84,"top":-29.281,"left":-17,"mirror":false,"showBody":true,"showFoot":true,"scale":1},{"src":"assets/wear/community/directions/10121/se-v1.png","width":69.606,"top":-21.862,"left":-8.982,"mirror":false,"showBody":true,"showFoot":true,"scale":1},{"src":"assets/wear/community/directions/10121/e-v1.png","width":66.576,"top":-25.329,"left":-4.938,"mirror":false,"showBody":true,"showFoot":true,"scale":1},{"src":"assets/wear/community/directions/10121/ne-v1.png","width":60.957,"top":-22.693,"left":-3.806,"mirror":false,"showBody":true,"showFoot":true,"scale":1},{"src":"assets/wear/community/directions/10121/n-v1.png","width":77.375,"top":-29.604,"left":-13.549,"mirror":false,"showBody":true,"showFoot":true,"scale":1},{"src":"assets/wear/community/directions/10121/nw-v1.png","width":67.969,"top":-27.343,"left":-10.789,"mirror":false,"showBody":true,"showFoot":true,"scale":1},{"src":"assets/wear/community/directions/10121/w-v1.png","width":65.404,"top":-26.253,"left":-12.818,"mirror":false,"showBody":true,"showFoot":true,"scale":1},{"src":"assets/wear/community/directions/10121/sw-v1.png","width":68.778,"top":-23.374,"left":-14.038,"mirror":false,"showBody":true,"showFoot":true,"scale":1}],"10353":[{"src":"assets/wear/community/10353-v1.png","width":54,"top":-60.73,"left":-0.289,"mirror":false,"showBody":true,"showFoot":true,"scale":1},{"src":"assets/wear/community/directions/10353/se-v1.png","width":52.469,"top":-61.118,"left":-0.529,"mirror":false,"showBody":true,"showFoot":true,"scale":1},{"src":"assets/wear/community/directions/10353/e-v1.png","width":53.369,"top":-59.558,"left":0.024,"mirror":false,"showBody":true,"showFoot":true,"scale":1},{"src":"assets/wear/community/directions/10353/ne-v1.png","width":51.405,"top":-60.503,"left":0.546,"mirror":false,"showBody":true,"showFoot":true,"scale":1},{"src":"assets/wear/community/directions/10353/n-v1.png","width":52.671,"top":-59.894,"left":-0.247,"mirror":false,"showBody":true,"showFoot":true,"scale":1},{"src":"assets/wear/community/directions/10353/nw-v1.png","width":51.328,"top":-60.648,"left":0.385,"mirror":false,"showBody":true,"showFoot":true,"scale":1},{"src":"assets/wear/community/directions/10353/w-v1.png","width":50.236,"top":-57.883,"left":1.112,"mirror":false,"showBody":true,"showFoot":true,"scale":1},{"src":"assets/wear/community/directions/10353/sw-v1.png","width":51.444,"top":-60.281,"left":0.451,"mirror":false,"showBody":true,"showFoot":true,"scale":1}]};
  // Generated views follow the existing wear direction order: S, SE, E, NE, N, NW, W, SW.
  // Each source PNG and alpha stays intact; hull clips isolate overlapping atlas cells.
  const wearDirections=['s','se','e','ne','n','nw','w','sw'];
  // Store the polygon in exact frame pixels. Expand once when loading
  // the inventory, never while walking. The last tuple overrides the sheet.
  function hullPercent(pixel,extent){
    // The exported atlas rounded ties to even (e.g. 113 / 320 = 35.312%).
    const scaled=100000*pixel/extent,lower=Math.floor(scaled);
    const n=scaled-lower===.5&&lower%2===0?lower:Math.round(scaled);
    return (n/1000).toFixed(3)+'%';
  }
  function vehicleViews(rows){
    const result={};
    for(const [id,views] of Object.entries(rows)){
      result[id]=views.map(([width,height,top,left,mirror,x,y,w,h,points,sheet],dir)=>{
        const [src,sheetWidth,sheetHeight]=sheet||[id+'-v1.png',1774,887];
        const hull=[];
        for(let i=0;i<points.length;i+=2){
          hull.push(hullPercent(points[i],w)+' '+hullPercent(points[i+1],h));
        }
        return {src,width,height,top,left,mirror,vehicleDirection:wearDirections[dir].toUpperCase(),
          frame:{x,y,width:w,height:h,sheetWidth,sheetHeight},frameClipPath:'polygon('+hull.join(',')+')'};
      });
    }
    return result;
  }
  const VEHICLE_VIEWS = vehicleViews({
    "40005":[
      [87.277,115.574,-50.574,-17.139,false,80,53,293,388,[0,158,1,153,3,145,8,134,10,130,17,118,19,115,24,110,142,1,144,0,149,0,270,111,271,112,274,116,280,125,287,139,289,144,290,147,293,159,293,214,292,229,283,326,282,332,281,334,279,337,275,341,273,342,150,387,147,388,139,388,136,387,19,342,16,340,15,339,13,336,11,332,10,328,9,320,0,221]],
      [130.468,104.851,-39.851,-38.734,true,439,64,438,352,[0,341,1,337,17,276,20,266,23,257,25,252,58,182,60,178,64,171,72,159,77,153,88,142,95,136,101,132,297,10,302,7,308,4,320,0,333,0,435,73,438,76,438,83,435,95,406,208,403,217,400,224,399,226,396,231,393,235,387,241,384,243,232,333,228,335,225,336,220,337,149,346,37,352,9,352,4,351,2,350,1,349,0,347]],
      [136.426,71.191,-6.191,-41.713,false,887,550,458,239,[0,101,11,58,38,4,41,1,45,0,55,0,63,1,73,3,81,5,279,69,285,71,349,97,369,107,400,127,403,129,407,132,412,136,434,157,436,159,453,177,456,181,458,184,458,190,454,194,451,196,421,214,413,218,362,236,358,237,353,238,96,239,89,239,81,238,74,236,71,235,65,232,34,211,25,202,0,106]],
      [116.468,81.319,-16.319,-31.734,false,1353,122,391,273,[0,54,1,52,3,50,5,49,103,15,106,14,114,12,119,11,291,0,367,0,376,1,384,2,388,3,390,4,391,5,391,22,390,94,389,99,388,103,382,115,379,119,249,255,239,265,236,267,231,270,229,271,223,273,211,273,207,272,201,270,184,263,180,261,175,258,36,174,28,169,25,167,20,162,17,156,16,153,15,149,14,144,0,60]],
      [101.872,84.0,-19.0,-24.436,false,54,504,342,282,[0,209,1,200,12,139,13,137,44,92,55,81,167,1,170,0,171,0,174,1,285,80,289,83,298,92,329,138,330,142,339,193,340,199,341,207,342,219,342,237,341,252,340,258,339,263,337,269,335,273,329,279,325,281,319,282,23,282,17,281,14,280,12,279,7,274,3,266,2,262,1,257,0,248]],
      [121.532,83.106,-18.106,-34.266,false,461,536,408,279,[0,87,5,12,6,10,7,9,9,8,12,7,17,6,23,5,31,4,40,3,102,0,131,0,284,18,291,19,295,20,402,67,406,69,407,70,408,72,408,79,395,160,394,165,392,171,390,175,388,178,385,182,383,184,377,188,372,191,368,193,245,252,209,268,204,270,195,273,182,277,172,279,161,279,157,278,149,274,143,270,136,263,8,124,4,116,2,111,1,108,0,103]],
      [140.0,71.191,-6.191,-43.5,false,854,139,470,239,[0,193,1,190,2,188,20,170,54,139,63,132,67,129,105,106,125,96,190,70,371,9,377,7,391,3,395,2,407,0,428,0,430,1,431,2,459,56,470,99,470,103,445,199,441,205,440,206,436,209,408,229,405,231,395,236,389,238,384,239,368,239,115,238,111,237,59,223,56,222,5,200,3,199,1,197,0,195]],
      [130.468,104.851,-39.851,-38.734,false,439,64,438,352,[0,341,1,337,17,276,20,266,23,257,25,252,58,182,60,178,64,171,72,159,77,153,88,142,95,136,101,132,297,10,302,7,308,4,320,0,333,0,435,73,438,76,438,83,435,95,406,208,403,217,400,224,399,226,396,231,393,235,387,241,384,243,232,333,228,335,225,336,220,337,149,346,37,352,9,352,4,351,2,350,1,349,0,347]]
    ],
    "40009":[
      [125.605,85.087,-20.087,-36.303,false,9,119,434,294,[0,145,1,141,3,136,9,124,27,93,33,83,41,70,47,61,56,49,61,43,73,30,75,28,80,24,89,17,95,13,109,6,114,4,121,2,126,1,294,0,298,0,309,1,313,2,320,4,323,5,330,8,338,12,344,16,352,22,357,26,370,39,377,47,380,51,388,62,392,68,407,92,423,120,433,140,434,143,434,157,433,160,373,257,369,263,367,265,361,270,353,274,347,276,259,291,253,292,245,293,234,294,199,294,180,292,173,291,86,276,80,274,74,271,71,269,62,260,60,257,2,161,1,159,0,156]],
      [125.026,92.612,-27.612,-36.013,true,461,94,432,320,[0,113,1,109,4,103,8,98,18,87,60,45,75,32,79,29,90,21,102,14,110,10,120,6,126,4,138,1,146,0,159,0,167,1,339,31,344,32,348,33,355,35,363,39,370,43,376,47,384,54,392,63,398,71,402,77,407,85,410,91,416,104,422,118,424,124,427,136,431,153,432,160,432,178,431,181,429,185,345,276,334,287,330,290,327,292,319,296,314,298,308,300,304,301,167,320,127,320,120,319,115,318,107,316,104,315,93,311,89,309,74,301,63,293,59,290,58,289,51,281,45,274,41,268,34,254,31,247,29,242,25,226,0,119]],
      [126.763,78.72,-13.72,-36.882,false,886,532,438,272,[0,188,1,180,13,109,15,102,18,93,20,88,29,70,35,60,39,54,42,50,50,40,63,27,69,22,73,19,83,13,93,8,100,5,103,4,115,1,126,0,129,0,143,1,148,2,287,39,290,40,351,65,371,75,384,83,397,93,420,116,434,133,437,139,438,143,438,148,437,156,433,177,431,186,430,190,426,202,424,207,423,209,417,220,412,226,406,232,401,236,398,238,394,240,389,242,383,244,372,247,368,248,272,270,267,271,259,272,235,272,229,271,16,217,10,214,7,212,4,209,2,205,1,202,0,196]],
      [116.122,74.992,-9.992,-31.561,false,777,160,655,423,[0,203,1,198,3,192,6,186,10,180,14,175,23,165,115,65,134,46,142,39,146,36,156,29,162,25,169,21,181,15,191,11,203,7,214,4,224,2,230,1,240,0,263,0,273,1,498,33,504,34,509,35,513,36,520,38,529,41,537,44,551,51,557,55,562,59,568,64,573,69,583,84,618,137,621,143,647,205,649,210,652,219,654,229,655,239,655,260,654,272,650,305,649,310,647,316,645,319,636,328,606,345,604,346,441,415,432,418,428,419,423,420,412,422,401,423,376,423,133,399,126,398,119,396,113,394,103,389,98,386,94,383,84,374,75,365,73,362,70,357,67,351,2,218,1,215,0,209],["40009-rear-v2.png",2172,724]],
      [128.0,70.914,-5.914,-37.5,false,21,171,722,400,[0,221,1,216,2,212,3,209,7,201,10,196,16,187,109,63,133,39,142,32,157,22,173,14,178,12,186,9,192,7,204,4,209,3,221,2,492,0,517,0,523,1,528,2,532,3,539,5,548,8,555,11,567,17,577,23,580,25,588,31,594,36,603,44,615,58,621,66,705,185,715,200,718,206,721,215,722,221,722,227,721,233,719,239,718,241,715,245,714,246,582,375,578,378,564,388,554,393,549,395,542,397,538,398,533,399,522,400,208,400,198,399,192,398,185,396,179,394,169,389,166,387,150,376,14,253,5,244,3,241,1,236,0,231],["40009-rear-v2.png",2172,724]],
      [115.945,74.814,-9.814,-31.472,false,1495,161,654,422,[0,236,1,227,3,218,4,214,5,211,7,206,35,140,37,136,71,81,79,69,91,57,99,51,117,42,125,39,137,35,145,33,155,31,161,30,403,0,429,0,438,1,444,2,449,3,453,4,464,7,476,11,481,13,490,17,496,20,509,28,512,30,520,36,525,40,548,63,560,78,641,180,645,186,650,194,652,198,653,201,654,205,654,217,653,221,651,225,579,354,575,360,572,364,567,369,555,380,551,383,548,385,536,391,531,393,523,395,516,396,282,421,272,422,262,422,246,421,238,420,232,419,220,416,214,414,53,346,45,342,18,328,15,326,8,319,5,313,4,310,3,304,0,261],["40009-rear-v2.png",2172,724]],
      [125.895,78.141,-13.141,-36.447,false,897,144,435,270,[0,142,1,139,4,133,17,117,25,108,37,96,45,89,50,85,62,77,69,73,81,67,141,41,146,39,152,37,280,3,288,1,294,0,314,0,322,1,327,2,333,4,341,7,351,12,356,15,365,21,369,24,375,29,391,45,399,56,407,68,416,86,418,91,423,106,424,110,435,184,435,199,434,203,432,207,424,215,420,217,416,218,209,269,203,270,171,270,165,269,160,268,63,246,59,245,47,241,41,238,38,236,34,233,28,228,25,225,21,219,18,214,13,204,9,194,7,186,1,154,0,148]],
      [125.026,92.612,-27.612,-36.013,false,461,94,432,320,[0,113,1,109,4,103,8,98,18,87,60,45,75,32,79,29,90,21,102,14,110,10,120,6,126,4,138,1,146,0,159,0,167,1,339,31,344,32,348,33,355,35,363,39,370,43,376,47,384,54,392,63,398,71,402,77,407,85,410,91,416,104,422,118,424,124,427,136,431,153,432,160,432,178,431,181,429,185,345,276,334,287,330,290,327,292,319,296,314,298,308,300,304,301,167,320,127,320,120,319,115,318,107,316,104,315,93,311,89,309,74,301,63,293,59,290,58,289,51,281,45,274,41,268,34,254,31,247,29,242,25,226,0,119]]
    ],
    "40028":[
      [120.014,99.363,-34.363,-33.507,false,24,75,401,332,[0,191,1,185,3,177,6,168,11,158,15,152,73,76,113,36,126,24,137,17,142,14,144,13,153,9,158,7,172,3,178,2,185,1,200,0,208,0,219,1,225,2,235,4,243,6,249,8,265,16,280,26,294,39,295,40,327,76,385,152,390,160,393,166,395,171,397,177,399,185,400,191,401,201,401,210,400,218,399,223,398,227,394,239,390,247,385,254,380,260,377,263,373,266,370,268,360,273,256,324,248,327,244,328,233,330,226,331,213,332,186,332,177,331,170,330,158,328,152,326,147,324,42,274,32,269,26,265,16,255,10,247,6,239,3,231,1,223,0,217]],
      [124.504,94.575,-29.575,-35.752,false,1339,503,416,316,[0,199,1,191,3,183,20,125,23,116,47,64,50,58,57,51,60,49,66,46,164,9,172,6,179,4,187,2,192,1,200,0,229,0,235,1,240,2,252,5,255,6,265,10,279,17,284,20,288,23,297,30,316,49,399,148,407,160,410,166,414,176,415,180,416,185,416,206,414,213,412,219,411,221,407,227,385,258,382,262,374,270,342,299,338,302,324,309,315,312,311,313,301,315,293,316,270,316,263,315,81,288,75,287,70,286,63,284,60,283,46,276,41,273,35,269,30,265,17,252,13,246,7,236,5,231,2,222,1,217,0,206]],
      [123.007,88.589,-23.589,-35.004,false,903,517,411,296,[0,163,2,151,6,131,10,113,13,103,15,97,18,91,22,85,30,77,33,75,147,15,155,11,165,7,168,6,179,3,183,2,188,1,196,0,223,0,230,1,236,2,241,3,248,5,260,9,265,11,272,14,280,18,285,21,288,23,301,32,317,47,321,51,332,65,398,158,400,161,406,173,408,178,409,181,411,189,411,211,410,216,409,220,408,223,401,237,396,243,377,264,374,267,370,270,362,274,354,277,351,278,343,280,158,296,134,296,122,295,110,293,98,290,86,286,68,277,65,275,57,269,22,238,14,230,10,224,8,220,6,215,4,209,3,205,0,185]],
      [119.416,96.071,-31.071,-33.208,false,1352,77,399,321,[0,174,1,168,3,160,6,151,10,144,14,138,18,133,26,125,121,37,135,25,141,21,146,18,153,14,157,12,166,8,175,5,183,3,195,1,211,0,216,0,227,1,238,3,246,5,255,8,260,10,270,15,277,19,283,23,291,29,300,37,305,42,384,141,388,147,391,153,393,158,396,166,398,175,399,185,399,192,398,198,397,203,394,212,387,226,378,238,369,247,362,253,357,257,303,298,299,301,293,305,283,310,273,314,267,316,260,318,250,320,244,321,227,321,220,320,215,319,110,293,106,292,88,286,83,284,67,277,62,274,59,272,55,269,22,238,12,228,10,225,6,217,4,212,3,209,2,205,1,200,0,194]],
      [120.314,93.677,-28.677,-33.657,false,22,504,402,313,[0,192,3,177,4,174,6,169,12,157,18,149,102,47,110,38,117,31,122,27,130,21,139,15,145,12,152,9,157,7,163,5,171,3,176,2,188,0,215,0,223,1,233,3,248,8,255,11,265,16,268,18,275,23,279,26,298,45,382,148,385,152,390,159,394,167,396,172,398,178,401,190,402,198,402,211,401,217,400,222,399,226,396,235,389,249,387,252,382,259,379,263,369,273,363,278,360,280,346,287,343,288,335,290,245,310,238,311,230,312,220,313,178,313,167,312,160,311,155,310,64,290,57,288,54,287,49,285,47,284,35,276,27,269,25,267,19,260,14,253,11,248,9,244,6,237,3,228,1,220,0,214]],
      [121.511,95.473,-30.473,-34.255,false,462,494,406,319,[0,168,1,161,5,149,7,144,11,136,17,127,29,115,107,39,120,28,124,25,137,17,153,9,162,6,169,4,173,3,183,1,191,0,219,0,226,1,236,3,243,5,249,7,254,9,266,15,278,23,284,28,296,40,389,138,391,141,394,146,400,158,401,161,403,168,404,172,405,177,406,185,406,196,405,204,404,209,402,216,400,221,397,227,391,236,383,244,332,279,329,281,324,284,320,286,313,289,302,293,296,295,289,297,278,300,263,303,147,319,125,319,119,318,114,317,110,316,98,312,93,310,85,306,80,303,74,299,70,296,65,292,55,282,51,277,17,229,15,226,12,221,8,214,6,209,4,203,2,195,1,190,0,183]],
      [123.606,88.29,-23.29,-35.303,false,904,94,413,295,[0,185,1,181,3,174,5,169,8,163,11,158,83,60,86,56,95,46,105,36,115,28,119,25,125,21,143,12,153,8,162,5,170,3,175,2,181,1,190,0,213,0,223,1,235,3,239,4,251,8,263,14,380,79,386,83,389,86,394,92,396,95,399,100,401,106,404,120,408,140,410,151,413,172,413,180,409,207,408,212,407,216,406,219,402,227,398,232,392,238,350,273,345,276,336,281,332,283,322,287,316,289,304,292,298,293,291,294,278,295,257,295,72,277,65,276,57,274,51,272,47,270,42,267,39,265,35,262,31,258,14,238,11,234,7,228,3,220,2,217,1,213,0,206]],
      [126.0,95.173,-30.173,-36.5,false,457,77,421,318,[0,186,2,178,3,175,5,170,7,166,11,159,15,153,93,56,100,48,113,35,123,27,127,24,130,22,139,17,149,12,160,7,163,6,175,3,185,1,192,0,224,0,231,1,241,3,249,5,252,6,262,10,363,51,369,54,372,56,373,57,376,61,380,69,400,118,404,130,419,185,421,195,421,219,420,224,419,228,417,234,415,239,412,245,410,248,407,252,403,257,391,269,387,272,381,276,372,281,365,284,360,286,354,288,347,290,341,291,334,292,151,318,118,318,111,317,106,316,94,313,83,309,79,307,73,303,68,299,36,272,32,268,28,263,25,259,22,254,5,221,4,219,2,214,1,211,0,207]]
    ],
    "40029":[
      [93.176,101.929,-36.929,-20.088,false,45,48,330,361,[0,247,7,138,9,132,11,128,85,21,90,16,99,10,101,9,106,7,109,6,116,4,121,3,128,2,137,1,153,0,177,0,195,1,205,2,212,3,220,5,226,7,234,11,237,13,241,16,245,20,322,126,325,132,326,135,327,139,330,238,330,258,328,301,327,308,326,312,319,336,317,342,315,346,313,349,307,355,303,357,297,359,293,360,283,361,271,361,47,360,33,359,28,358,25,357,19,354,13,348,9,340,8,337,7,333,1,308,0,299]],
      [119.153,104.471,-39.471,-33.077,true,442,47,422,370,[0,271,9,236,11,230,13,226,73,111,75,108,78,105,82,102,213,10,216,8,222,5,228,3,232,2,237,1,250,0,259,0,275,1,284,2,291,3,297,4,306,6,318,9,325,11,331,13,338,16,346,20,352,25,354,27,357,31,359,34,361,38,389,97,407,143,418,173,420,179,421,183,422,188,422,199,415,245,414,251,413,255,412,258,410,263,408,267,405,272,398,280,395,283,281,362,278,364,268,369,264,370,245,370,240,369,169,354,49,327,45,326,39,324,35,322,32,320,12,305,6,299,2,293,0,287]],
      [120.0,97.976,-32.976,-33.5,true,899,62,425,347,[0,258,2,207,3,196,4,191,6,185,8,181,21,156,33,137,35,134,39,129,55,113,59,110,71,102,87,94,310,2,314,1,320,0,331,0,337,1,341,2,345,4,349,7,353,11,356,15,358,18,361,24,399,105,402,112,405,121,407,129,408,134,424,229,425,235,425,256,424,260,419,277,418,280,416,284,393,321,391,324,387,329,382,334,378,337,372,341,367,343,361,345,353,347,102,347,97,346,93,345,87,343,79,339,76,337,14,292,7,285,5,282,2,276,1,273,0,267]],
      [112.376,89.506,-24.506,-29.688,false,1358,92,398,317,[0,184,1,149,2,143,4,137,55,23,56,21,60,15,63,11,64,10,68,7,76,3,82,1,88,0,107,0,249,2,263,4,268,5,272,6,279,8,288,11,298,15,302,17,315,24,327,32,331,35,341,44,376,77,383,84,390,96,392,100,393,103,394,107,398,142,398,159,397,162,381,207,377,215,374,220,371,224,363,232,360,234,233,310,227,313,222,315,218,316,213,317,204,317,197,316,193,315,187,313,47,254,39,250,34,247,29,242,5,212,2,206,1,203,0,199]],
      [96.282,92.047,-27.047,-21.641,false,46,495,341,326,[0,213,3,71,4,63,5,60,7,56,9,53,15,47,19,44,23,42,105,9,110,7,117,5,122,4,134,2,143,1,156,0,190,0,203,1,211,2,223,4,227,5,237,8,242,10,318,42,324,45,333,54,337,62,338,67,341,218,341,225,340,235,332,288,331,294,330,299,327,308,324,313,322,316,319,319,316,321,312,323,309,324,304,325,289,326,285,326,38,325,32,324,28,323,25,322,22,320,15,313,13,310,12,308,10,302,9,298,8,293,1,238,0,230]],
      [116.894,92.894,-27.894,-31.947,false,451,499,414,329,[0,139,1,134,10,101,11,98,13,93,15,89,18,84,22,80,60,44,67,38,82,28,89,24,99,19,118,10,123,8,135,4,144,2,149,1,163,0,171,0,321,3,330,4,335,5,340,7,347,11,354,18,357,23,358,25,410,150,412,156,413,160,414,165,414,209,413,215,411,221,409,225,396,249,392,255,384,263,378,267,376,268,369,271,209,326,201,328,196,329,180,329,176,328,170,326,164,323,35,241,23,229,20,225,18,222,16,218,14,213,12,207,1,164,0,160]],
      [120.0,97.976,-32.976,-33.5,false,899,62,425,347,[0,258,2,207,3,196,4,191,6,185,8,181,21,156,33,137,35,134,39,129,55,113,59,110,71,102,87,94,310,2,314,1,320,0,331,0,337,1,341,2,345,4,349,7,353,11,356,15,358,18,361,24,399,105,402,112,405,121,407,129,408,134,424,229,425,235,425,256,424,260,419,277,418,280,416,284,393,321,391,324,387,329,382,334,378,337,372,341,367,343,361,345,353,347,102,347,97,346,93,345,87,343,79,339,76,337,14,292,7,285,5,282,2,276,1,273,0,267]],
      [119.153,104.471,-39.471,-33.077,false,442,47,422,370,[0,271,9,236,11,230,13,226,73,111,75,108,78,105,82,102,213,10,216,8,222,5,228,3,232,2,237,1,250,0,259,0,275,1,284,2,291,3,297,4,306,6,318,9,325,11,331,13,338,16,346,20,352,25,354,27,357,31,359,34,361,38,389,97,407,143,418,173,420,179,421,183,422,188,422,199,415,245,414,251,413,255,412,258,410,263,408,267,405,272,398,280,395,283,281,362,278,364,268,369,264,370,245,370,240,369,169,354,49,327,45,326,39,324,35,322,32,320,12,305,6,299,2,293,0,287]]
    ]
  });
  let options = {}, initialized = false, category = 'caps', page = 1, filter = 'all';
  let generation=0,tabs=[],warehouseButton;
  let ready = Promise.resolve(), previewToken = 0;
  const walletOwner={};let walletService=null,walletUnsubscribe=null,walletVisible=false,walletEpoch=0,walletObserver=null;
  const $ = selector => document.querySelector(selector);
  const profile = () => options.getProfile ? options.getProfile() : {};
  const wornHat = () => String(profile().outfit?.hat || profile().hat || 'default');
  const number = (value, fallback) => value == null || value === '' ? fallback : Number(value);
  function crystalHat(id){
    const cfg=window.BoxCrystalWearables?.describe?.(String(id));
    if(!cfg||typeof cfg.src!=='string'||!(/^(?:assets\/wear\/|canvas\/mall\/assets\/wear\/)[a-zA-Z0-9_./-]+\.(?:png|webp)$/.test(cfg.src))||cfg.src.includes('..')||![cfg.width,cfg.top,cfg.left].every(Number.isFinite)||cfg.width<=0||cfg.width>300||Math.abs(cfg.top)>300||Math.abs(cfg.left)>300)return null;
    const frame=cfg.frame;if(frame&&(!['x','y','width','height','sheetWidth','sheetHeight'].every(name=>Number.isSafeInteger(frame[name]))||frame.x<0||frame.y<0||frame.width<=0||frame.height<=0||frame.sheetWidth>8192||frame.sheetHeight>8192||frame.x+frame.width>frame.sheetWidth||frame.y+frame.height>frame.sheetHeight))return null;
    return {id:String(id),showBody:true,showFoot:true,scale:1,paddingBottom:0,...cfg,view:'static-front',...(frame?{frame:{...frame},height:cfg.width*frame.height/frame.width}:{})};
  }
  function frameStyle(cfg,width,height){const f=cfg.frame;return {display:'block',width:width+'px',height:height+'px',backgroundImage:'url("'+cfg.src+'")',backgroundRepeat:'no-repeat',backgroundSize:(f.sheetWidth*width/f.width)+'px '+(f.sheetHeight*height/f.height)+'px',backgroundPosition:(-f.x*width/f.width)+'px '+(-f.y*height/f.height)+'px',clipPath:cfg.frameClipPath||'none',transform:cfg.mirror?'scaleX(-1)':'none'};}
  // NW teacup caller; the -15px source img margin is included in these tops
  // because applyHat uses a zero-margin image. Direction uses wear orientation.
  const TEACUP_VIEWS = [
    {src:'wear/teacup.png',width:128,top:-30,left:-37},
    {src:'wear/transport/teacup-r.png',width:90,top:-30,left:-27},
    {src:'wear/transport/teacup-r.png',width:90,top:-30,left:-27},
    {src:'wear/transport/teacup-r.png',width:90,top:-30,left:-27},
    {src:'wear/transport/teacup-t.png',width:128,top:-30,left:-37},
    {src:'wear/transport/teacup-l.png',width:90,top:-35,left:-12},
    {src:'wear/transport/teacup-l.png',width:90,top:-35,left:-12},
    {src:'wear/transport/teacup-l.png',width:90,top:-35,left:-12}
  ];
  // NW core.js wearDown/RightDown/Right/RightTop/Top/LeftTop/Left/LeftDown.
  // Include style.css's -15px img margin in top; source images stay unchanged.
  const SCENE_HAT_VIEWS = {
    space:[
      ['space.png',50,50,-5,0],['space-ld.png',60,60,-5,-5,true],
      ['space-l.png',60,60,-5,-5,true],['space-lt.png',60,60,-5,-5,true],
      ['cap/space-t.png',46,66,-15,3],['space-lt.png',60,60,-5,-5],
      ['space-l.png',60,60,-5,-5],['space-ld.png',60,60,-5,-5]
    ],
    shark:[
      ['shark.png',94,51,-45,-22],['cap/shark-ld.gif',80,66,-19,-21,true],
      ['cap/shark-l.png',85,66,-10,-24,true],['cap/shark-lt.png',70,60,-5,-10,true],
      ['cap/shark-t.png',85,66,-15,-19],['cap/shark-lt.png',70,60,-5,-5],
      ['cap/shark-l.png',85,66,-10,-10],['cap/shark-ld.gif',80,66,-18,-5]
    ]
  };

  function validDirectionHat(cfg) {
    // The module validates complete preplaced descriptors and owns their frozen
    // objects. Never allow its bank to replace a vehicle, costume or effect.
    return !!cfg && cfg.directionRegistration === true && (cfg.sourceType === 'local-direction-reconstruction' || cfg.preservedOriginalFront === true) &&
      cfg.attachmentRole === 'head' && ATTACHMENT_ROLES[cfg.id] === 'head' && motionFor(cfg.id) !== 'ride' &&
      window.BoxHatDirections?.isDescriptor?.(cfg) === true;
  }
  // S, SE, E, NE, N, NW, W, SW. The old costume's n.png actually
  // faces NE, so the numeric vehicle uses a separate straight rear view.
  function paddockCar(id,dir){
    const vehicleDirection=['S','SE','E','NE','N','NW','W','SW'][dir];
    const position=(src,width,height,mirror)=>({id,vehicleDirection,src,width,height,mirror,
      left:26-width/2,top:65-height,paddingBottom:0,showFoot:false,showBody:false,scale:1});
    if(id==='40031'){
      const files=['s','se','e','ne','n','nw','w','sw'],i=Math.min(dir,8-dir);
      const width=[96,103,102,97,96][i],height=width*[259/288,279/309,261/291,244/288,270/285][i];
      const src=dir===4?'canvas/driving_license/40031-n.svg':ASSET+'wear/custom/shituotuo/'+files[dir]+'.png';
      return position(src,width,height,dir>0&&dir<4);
    }
    return {...position('canvas/driving_license/'+id+'.svg',116,104.4,dir>4),
      frame:{x:160*Math.min(dir,8-dir),y:0,width:160,height:144,sheetWidth:800,sheetHeight:144}};
  }
  function describeSourceHat(id, direction = 0) {
    id = String(id || 'default');
    if (ATTACHMENT_ROLES[id] === 'head') {
      const registered = window.BoxHatDirections?.describe?.(id, direction);
      if (validDirectionHat(registered)) return registered;
    }
    const sceneHat = id === '10007' ? 'space' : id === '10033' ? 'shark' : id;
    if (Object.prototype.hasOwnProperty.call(SCENE_HAT_VIEWS,sceneHat)) {
      const parsed = Number(direction),dir = (((Number.isFinite(parsed) ? Math.trunc(parsed) : 0) % 8) + 8) % 8;
      const [file,width,height,top,left,mirror=false] = SCENE_HAT_VIEWS[sceneHat][dir];
      return {id,src:ASSET+'wear/'+file,width,height,top,left,mirror,showBody:sceneHat==='shark',showFoot:false,scale:1,paddingBottom:0,hatMotion:sceneHat+'-nw'};
    }
    if (id === 'default') return null;
    if(/^1018[6-8]$/.test(id)){
      const i=Math.trunc(Number(direction)),dir=Number.isFinite(i)?(i%8+8)%8:0;
      // The suits have their own wheels and visor. Use the shoe contact
      // point, not the head anchor or the car/driver overlay.
      return {id,src:'UI/avatar/'+id+'.svg',width:88,height:88,top:-23,left:-18,
        frame:{x:144*Math.min(dir,8-dir),y:0,width:144,height:144,sheetWidth:720,sheetHeight:144},
        mirror:dir>4,paddingBottom:0,scale:1,showFoot:false,showBody:false};
    }
    if(/^4003[0-3]$/.test(id)){
      const dir=((Math.trunc(Number(direction))||0)%8+8)%8;
      return paddockCar(id,Number.isFinite(dir)?dir:0);
    }
    if (id === '40034' || id === 'teacup') {
      const parsed = Number(direction);
      const dir = (((Number.isFinite(parsed) ? Math.trunc(parsed) : 0) % 8) + 8) % 8;
      const view = TEACUP_VIEWS[dir];
      return {id,...view,src:ASSET + view.src,showFoot:false,showBody:false,
        scale:1,paddingBottom:25,transportMotion:'teacup-nw'};
    }
    // Source packages take precedence for the seven verified catalog identities.
    // The previous local reconstructed views and their assets remain preserved below.
    const packId = PACK_ALIASES[id] || id;
    const pack = PACK_IDS.has(packId) && window.CAP_PACKS?.[packId];
    if (pack) {
      const dir = ((Number(direction) || 0) % 8 + 8) % 8;
      const cfg = pack.dirs?.[dir] || pack.dirs?.[0];
      if (!cfg?.f) return null;
      return {id, src:ASSET + 'wear/custom/' + packId + '/' + cfg.f,
        width:number(cfg.w, number(pack.w, 64)), top:number(cfg.mt, number(pack.mt, -8)),
        left:number(cfg.ml, number(pack.ml, -8)), mirror:!!cfg.mirror,
        showFoot:Number(pack.sfoot) !== 0, showBody:Number(pack.sbody) !== 0,
        paddingBottom:number(pack.pb, 0), scale:1,
        ...((Number(String(cfg.under)==='0'||String(cfg.under)==='1'?cfg.under:pack.under)===1)?{underBody:true}:{}),
        ...(number(pack.sink,0)?{sourceSink:number(pack.sink,0)}:{}),
        ...(String(pack.float)==='1'?{sourceFloat:true}:{})};
    }
    if (Object.prototype.hasOwnProperty.call(VEHICLE_VIEWS,id)) {
      const parsed=Number(direction),dir=(((Number.isFinite(parsed)?Math.trunc(parsed):0)%8)+8)%8;
      const view=VEHICLE_VIEWS[id][dir];
      return {id,...view,src:ASSET+'wear/transport/directions/'+view.src,showBody:false,showFoot:false,scale:1,paddingBottom:0};
    }
    const reconstructed = id==='scarfw'?SCARF_VIEWS:DIRECTIONAL[id];
    if (reconstructed) {
      const parsed = Number(direction);
      const dir = (((Number.isFinite(parsed) ? Math.trunc(parsed) : 0) % 8) + 8) % 8;
      return {id, paddingBottom:0, ...reconstructed[dir]};
    }
    const cfg = LEGACY[id];
    if (cfg && (id === 'f6' || id === '40004')) {
      // NW reuses the native GIF, mirrored only for wear inputs 1/2/3.
      const parsed = Number(direction);
      const dir = (((Number.isFinite(parsed) ? Math.trunc(parsed) : 0) % 8) + 8) % 8;
      return {id,scale:1,paddingBottom:0,...cfg,src:ASSET + cfg.src,mirror:dir >= 1 && dir <= 3};
    }
    return cfg ? {id, showFoot:true, showBody:true, scale:1, paddingBottom:0, ...cfg, src:cfg.local ? cfg.src : ASSET + cfg.src} : crystalHat(id);
  }

  // Source art and all sixteen ride branches are preserved; only head roles
  // enter the shared native-frame mount. Each row is [width, top, left,
  // height, original pixel X/Y, contact X/Y in the 53px host]. Keep front
  // rows in sync with the atlas bank: the shop also runs without that bank.
  const ATTACHMENT_ROLES = {"10007":"costume","10020":"costume","10022":"head","10033":"costume","10040":"costume","10045":"head","10050":"head","10055":"head","10084":"head","10106":"head","10114":"head","10115":"head","10116":"head","10117":"head","10118":"head","10119":"cabin","10120":"head","10121":"head","10141":"head","10162":"head","10163":"head","10179":"head","10180":"head","10182":"head","10195":"head","10236":"head","10237":"head","10238":"head","10240":"head","10241":"head","10243":"head","10254":"head","10264":"head","10268":"head","10270":"head","10271":"head","10276":"head","10277":"head","10278":"head","10310":"head","10311":"head","10318":"head","10353":"head","10354":"head","10355":"head","10356":"head","10358":"head","10365":"head","10366":"head","40004":"vehicle","40005":"vehicle","40006":"vehicle","40007":"vehicle","40008":"vehicle","40009":"vehicle","40028":"vehicle","40029":"vehicle","40034":"vehicle","MJ":"head","airballon":"cabin","aomamabanma":"vehicle","aquarius":"head","baozi":"head","beegift":"head","blackmj":"head","bohemao":"head","caomei":"head","cattle":"head","cpkj":"head","cpky":"head","diaochan":"head","f6":"vehicle","falalabaozi":"vehicle","ghost":"effect","happy_game":"head","ice":"effect","konglong":"head","kucha":"head","liubei":"head","meiying_b":"effect","mooncake":"costume","n95":"head","no7":"costume","paopaohu":"vehicle","paopaotun":"costume","scarfw":"head","share":"head","shark":"costume","shituotuo":"costume","shunv":"head","simayi":"head","smile":"effect","snail_hat":"head","snailcar":"vehicle","soul":"effect","space":"costume","sunbottle":"head","sunflower":"head","swim":"costume","teacup":"vehicle","tent":"costume","tieniuiniu":"vehicle","tiger":"head","touzi":"head","tuzhu":"head","xiahouyuan":"head","xigua":"head","zhangfeii":"head","zhenji":"head","zhentan007":"vehicle","zhihuihuapen":"head","zhoutai":"head","zhugeliang":"head","zztest":"head"};
  // Sixteen numbers per eight-view cap: uncropped width and height in
  // S, SE, E, NE, N, NW, W, SW order. Keep atlas offsets and exceptions explicit.
  function headImages(){
    const images={
      "canvas/mall/assets/wear/scarfw.png":[85,70,85,70],
      "assets/wear/community/directions/scarfw/sw.svg":[100,109,100,109],
      "assets/wear/community/directions/scarfw/e.png":[120,132,120,132],
      "assets/wear/community/directions/scarfw/nw.png":[120,152,120,152],
      "assets/wear/community/directions/scarfw/n.png":[120,183,120,183],
      "assets/wear/10050.png":[590,514,590,514],
      "canvas/mall/assets/wear/community/preview-page01-v1.png:863:465":[1254,1254,317,331],
      "assets/wear/community/10115-v1.png":[1374,1145,1374,1145],
      "assets/wear/community/directions/10115/se-v1.png":[1374,1145,1374,1145],
      "assets/wear/community/directions/10115/e-v1.png":[1374,1145,1374,1145],
      "assets/wear/community/directions/10115/ne-v1.png":[1374,1145,1374,1145],
      "assets/wear/community/directions/10115/n-v1.png":[1374,1145,1374,1145],
      "assets/wear/community/directions/10115/nw-v1.png":[1374,1145,1374,1145],
      "assets/wear/community/directions/10115/w-v1.png":[1374,1145,1374,1145],
      "assets/wear/community/directions/10115/sw-v1.png":[1374,1145,1374,1145],
      "assets/wear/community/10116-v1.png":[1536,1024,1536,1024],
      "assets/wear/community/directions/10116/se-v1.png":[1254,1254,1254,1254],
      "assets/wear/community/directions/10116/e-v1.png":[1254,1254,1254,1254],
      "assets/wear/community/directions/10116/ne-v1.png":[1536,1024,1536,1024],
      "assets/wear/community/directions/10116/n-v1.png":[1536,1024,1536,1024],
      "assets/wear/community/directions/10116/nw-v1.png":[1254,1254,1254,1254],
      "assets/wear/community/directions/10116/w-v1.png":[1254,1254,1254,1254],
      "assets/wear/community/directions/10116/sw-v1.png":[1312,1199,1312,1199],
      "assets/wear/community/10117-v1.png":[1536,1024,1536,1024],
      "assets/wear/community/directions/10117/se-v1.png":[1536,1024,1536,1024],
      "assets/wear/community/directions/10117/e-v1.png":[1536,1024,1536,1024],
      "assets/wear/community/directions/10117/ne-v1.png":[1536,1024,1536,1024],
      "assets/wear/community/directions/10117/n-v1.png":[1536,1024,1536,1024],
      "assets/wear/community/directions/10117/nw-v1.png":[1536,1024,1536,1024],
      "assets/wear/community/directions/10117/w-v1.png":[1536,1024,1536,1024],
      "assets/wear/community/directions/10117/sw-v1.png":[1536,1024,1536,1024],
      "assets/wear/community/10118-v1.png":[1312,1199,1312,1199],
      "assets/wear/community/directions/10118/se-v1.png":[1312,1199,1312,1199],
      "assets/wear/community/directions/10118/e-v1.png":[1312,1199,1312,1199],
      "assets/wear/community/directions/10118/ne-v1.png":[1312,1199,1312,1199],
      "assets/wear/community/directions/10118/n-v1.png":[1312,1199,1312,1199],
      "assets/wear/community/directions/10118/nw-v1.png":[1312,1199,1312,1199],
      "assets/wear/community/directions/10118/w-v1.png":[1312,1199,1312,1199],
      "assets/wear/community/directions/10118/sw-v1.png":[1312,1199,1312,1199],
      "assets/wear/community/10121-v1.png":[1536,1024,1536,1024],
      "assets/wear/community/directions/10121/se-v1.png":[1536,1024,1536,1024],
      "assets/wear/community/directions/10121/e-v1.png":[1536,1024,1536,1024],
      "assets/wear/community/directions/10121/ne-v1.png":[1536,1024,1536,1024],
      "assets/wear/community/directions/10121/n-v1.png":[1536,1024,1536,1024],
      "assets/wear/community/directions/10121/nw-v1.png":[1536,1024,1536,1024],
      "assets/wear/community/directions/10121/w-v1.png":[1536,1024,1536,1024],
      "assets/wear/community/directions/10121/sw-v1.png":[1536,1024,1536,1024],
      "canvas/mall/assets/wear/community/preview-page01-v1.png:448:485":[1254,1254,357,300],
      "canvas/mall/assets/wear/community/preview-page05-v1.png:17:517":[1254,1254,406,290],
      "canvas/mall/assets/wear/community/preview-page01-v1.png:39:856":[1254,1254,360,318],
      "canvas/mall/assets/wear/community/preview-page02-v1.png:19:110":[1254,1254,418,322],
      "canvas/mall/assets/wear/community/preview-page05-v1.png:15:902":[1254,1254,409,295],
      "assets/wear/10237.png":[597,532,597,532],
      "canvas/mall/assets/wear/community/preview-page05-v1.png:441:538":[1254,1254,358,244],
      "canvas/mall/assets/wear/community/preview-page05-v1.png:830:103":[1254,1254,405,279],
      "canvas/mall/assets/wear/community/preview-page05-v1.png:458:30":[1254,1254,337,387],
      "canvas/mall/assets/wear/community/preview-page05-v1.png:6:87":[1254,1254,435,296],
      "canvas/mall/assets/wear/community/preview-page01-v1.png:443:887":[1254,1254,367,274],
      "assets/wear/crystal-shop/10264-front-v1.png":[1536,1024,1536,1024],
      "assets/wear/crystal-shop/10268-front-v1.png":[1536,1024,1536,1024],
      "assets/wear/crystal-shop/10270-front-v1.png":[1536,1024,1536,1024],
      "canvas/mall/assets/wear/community/preview-page02-v1.png:473:61":[1254,1254,350,379],
      "life/episode2/craft-cap-10276.png":[160,144,160,144],
      "life/episode2/craft-cap-10277.png":[160,130,160,130],
      "life/episode2/craft-cap-10278.png":[160,132,160,132],
      "life/episode2/craft-cap-10310.png":[146,160,146,160],
      "life/episode2/craft-cap-10311.png":[160,160,160,160],
      "assets/wear/community/10353-v1.png":[1024,1536,1024,1536],
      "assets/wear/community/directions/10353/se-v1.png":[1024,1536,1024,1536],
      "assets/wear/community/directions/10353/e-v1.png":[1024,1536,1024,1536],
      "assets/wear/community/directions/10353/ne-v1.png":[1024,1536,1024,1536],
      "assets/wear/community/directions/10353/n-v1.png":[1024,1536,1024,1536],
      "assets/wear/community/directions/10353/nw-v1.png":[1024,1536,1024,1536],
      "assets/wear/community/directions/10353/w-v1.png":[1024,1536,1024,1536],
      "assets/wear/community/directions/10353/sw-v1.png":[1024,1536,1024,1536],
      "assets/wear/crystal-shop/10354-front-v1.png":[1536,1024,1536,1024],
      "assets/wear/crystal-shop/10355-front-v1.png":[1372,1147,1372,1147],
      "assets/wear/crystal-shop/10356-front-v1.png":[1312,1199,1312,1199],
      "canvas/mall/assets/wear/community/preview-page01-v1.png:460:72":[1254,1254,334,340],
      "canvas/mall/assets/wear/community/preview-page01-v1.png:36:99":[1254,1254,369,302]
    };
    const sizes={
      "10022":[232,234,351,374,354,420,356,403,232,237,356,403,354,420,351,374],
      "snail_hat":[198,162,181,162,95,94,185,163,190,162,185,163,95,94,181,162],
      "10084":[200,180,200,113,200,120,200,174,200,218,200,174,200,120,200,113],
      "zhihuihuapen":[117,136,180,230,186,274,180,227,117,136,180,227,186,274,180,230],
      "10114":[160,73,160,73,160,73,160,73,160,73,160,73,160,73,160,73],
      "sunflower":[118,123,141,122,131,113,139,122,118,120,135,122,131,113,181,162],
      "10162":[162,59,162,59,162,59,162,59,162,59,162,59,162,59,162,59],
      "baozi":[60,50,60,50,60,50,60,50,60,50,60,50,60,50,60,50],
      "10182":[78,100,78,100,78,100,78,100,78,100,78,100,78,100,78,100],
      "10318":[147,123,147,123,147,123,147,123,147,123,147,123,147,123,147,123],
      "aquarius":[138,124,120,118,117,129,154,132,135,134,124,148,141,140,139,127],
      "MJ":[113,109,113,109,113,109,113,109,113,109,113,109,113,109,113,109],
      "beegift":[225,205,111,101,114,106,113,98,225,205,116,101,94,91,112,103],
      "blackmj":[113,109,113,109,113,109,113,109,113,109,113,109,113,109,113,109],
      "bohemao":[113,109,113,109,113,109,113,109,113,109,113,109,113,109,113,109],
      "caomei":[137,140,150,135,136,128,150,135,137,135,150,135,136,128,150,135],
      "cattle":[130,119,130,127,130,129,130,128,130,130,130,127,130,128,130,134],
      "cpkj":[131,113,127,115,169,163,117,116,131,118,123,118,141,136,127,115],
      "cpky":[126,113,121,111,98,91,120,105,133,107,119,107,115,107,120,113],
      "diaochan":[239,242,191,193,89,193,174,235,210,198,177,204,81,186,169,194],
      "happy_game":[113,112,176,176,151,173,164,180,168,170,154,157,139,152,172,178],
      "konglong":[61,54,61,54,61,54,61,54,61,54,61,54,61,54,61,54],
      "kucha":[163,121,107,64,128,81,130,90,164,112,142,89,130,82,164,110],
      "liubei":[134,119,138,130,85,159,93,93,125,107,93,93,84,159,128,120],
      "n95":[137,30,116,40,149,40,1,1,137,30,1,1,149,40,116,40],
      "share":[342,231,262,222,191,228,247,221,237,200,248,222,195,233,262,222],
      "shunv":[189,171,153,117,117,107,151,117,216,195,151,117,117,107,153,117],
      "simayi":[212,211,164,211,90,167,148,169,190,210,219,281,87,211,185,211],
      "sunbottle":[126,165,126,165,126,165,126,165,126,165,126,165,126,165,126,165],
      "tiger":[384,351,414,344,387,322,356,315,343,393,356,315,387,322,414,344],
      "touzi":[122,119,149,142,168,173,171,165,154,152,161,152,153,139,166,152],
      "tuzhu":[185,187,185,187,185,187,185,187,185,187,185,187,185,187,185,187],
      "xiahouyuan":[159,154,165,205,85,154,124,154,127,123,139,153,65,154,139,153],
      "xigua":[113,109,113,109,113,109,113,109,113,109,113,109,113,109,113,109],
      "zhangfeii":[185,182,139,175,82,191,139,175,180,172,139,175,82,191,139,175],
      "zhenji":[178,174,180,231,187,348,180,231,178,174,152,173,137,349,152,173],
      "zhoutai":[148,154,172,230,191,368,178,204,148,154,172,204,91,231,172,204],
      "zhugeliang":[142,179,175,285,190,476,175,285,142,179,168,238,145,475,162,238],
      "zztest":[1856,2048,2048,2048,2048,2048,2048,2048,2048,2048,2048,2048,2048,2048,2048,2048]
    };
    for(const [id,values] of Object.entries(sizes)){
      wearDirections.forEach((dir,i)=>{
        const width=values[i*2],height=values[i*2+1];
        images['canvas/mall/assets/wear/custom/'+id+'/'+dir+'.png']=[width,height,width,height];
      });
    }
    return images;
  }
  const HEAD_IMAGES = headImages();
  const HEAD_REGISTRATIONS = {"scarfw":{"strategy":"hood","fit":"rigid","lidMode":"inside","views":[[49,-12.25,2,40.35294,42.58673,66.35204,26.55,26],[57,-9,-2.25,62.13,50.50877,63.50877,25.96,27.2],[56,-5.5,-5.4,61.6,71.57143,71.35714,28,27.8],[55,-7.1,-1.5,69.66667,62.18182,76.58182,25,28],[48,-7,2.5,73.2,60,90,26.5,29],[55,-7.1,-1,69.66667,61.09091,76.58182,27,28],[56,-5.5,2.4,61.6,71.57143,71.35714,25,27.8],[57,-9,-1.75,62.13,49.5614,63.50877,26.5,27.2]]},"10022":{"strategy":"hood","fit":"affine","lidMode":"inside","views":[[62.0,-14.0,-4.5,62.53448,116.0,163.0,26.5,29.56034],[64.0,-17.0,-11.0,68.19373,114.0,274.0,32.21368,32.96011],[58.0,-22.0,-10.0,68.81356,177.0,418.0,19.0,46.48588],[48.0,-18.0,1.4,54.33708,178.0,401.0,25.4,36.06742],[42.0,-11.0,5.675,42.90517,116.0,235.0,26.675,31.5431],[48.0,-18.0,2.3,54.33708,178.0,401.0,26.3,36.06742],[58,-21.8,0.55,68.81356,177,418,29.55,46.68588],[64.0,-17.0,-2.0,68.19373,114.0,274.0,18.78632,32.96011]]},"10045":{"strategy":"hood","fit":"rigid","lidMode":"inside","views":[[100.35616,-46.42506,-22.8147,82.10959,97.5,135.0,26.60311,21.99959],[96.32,-48.5478,-29.95228,86.20906,108,130,27.52042,20.63231],[70,-24.00627,-10.00782,69.26316,47,92,24.62376,43.7832],[74,-15.73412,-13.44493,65.2,92,160,23.35507,48.26587],[73,-18.85015,-9.46314,62.24211,94.5,160,26.84475,42.62353],[74,-16.00461,-8.38587,65.2,92,160,28.41413,47.99538],[69,-23.36735,-3.86597,68.27368,47,92,30.27087,43.4537],[96.32,-47.10109,-16.55139,86.20906,72.5,130,22.02983,22.07902]]},"10050":{"strategy":"hood","fit":"affine","lidMode":"inside","views":[[80,-24.2,-13.5,69.69492,295.0,382.76247,26.5,27.7],[88.0,-32.0,-18.629,76.66441,294.5,388.0,25.29642,25.87119],[88.0,-32.0,-17.032,76.66441,294.5,388.0,26.89342,25.87119],[88.0,-32.0,-18.608,76.66441,295.0,386.0,25.392,25.57288],[88.0,-32.0,-17.325,76.66441,295.0,386.0,26.675,25.57288],[88.0,-32.0,-17.701,76.66441,295.0,386.0,26.299,25.57288],[88.0,-32.0,-17.425,76.66441,294.5,388.0,26.50042,25.87119],[88.0,-32.0,-18.866,76.66441,294.5,388.0,25.05942,25.87119]]},"10055":{"strategy":"hood","fit":"rigid","lidMode":"inside","views":[[85.12,-51.79637,-16.22541,88.87924,159.5,286,26.60311,24.99959],[85.12,-50.16365,-17.30809,88.87924,159.5,286.0,25.52042,26.63231],[85.12,-49.90202,-15.4337,88.87924,159.5,286.0,27.39481,26.89394],[85.12,-49.90846,-17.44102,88.87924,159.5,286.0,25.3875,26.8875],[85.12,-54.43559,-15.95482,88.87924,159.5,286.0,26.8737,22.36037],[85.12,-50.17895,-16.38196,88.87924,159.5,286.0,26.44656,26.61701],[85.12,-50.01886,-16.04185,88.87924,159.5,286.0,26.78666,26.7771],[85.12,-49.71694,-17.79869,88.87924,159.5,286.0,25.02983,27.07902]]},"10084":{"strategy":"surface","fit":"rigid","lidMode":"inside","views":[[60,-38.10041,-3.39689,54,100,177,26.60311,14.99959],[80,-26.56769,-14.47958,45.2,100,108,25.52042,16.63231],[80,-29.50606,-12.60519,48,100,116,27.39481,16.89394],[67,-30.0125,-8.1125,58.29,100,140,25.3875,16.8875],[60,-30.53963,-3.1263,65.4,100,153,26.8737,15.36037],[67,-30.28299,-7.05344,58.29,100,140,26.44656,16.61701],[80,-29.6229,-13.21334,48,100,116,26.78666,16.7771],[80,-26.37098,-14.97017,45.2,100,108,25.02983,16.82902]]},"10106":{"strategy":"hood","fit":"rigid","lidMode":"inside","views":[[66.0,-27.57615,-6.39689,76.71795,58.5,134.0,26.60311,48.01359],[66.0,-35.55453,-7.47958,84.33333,90.0,228.0,25.52042,48.04547],[64.0,-46.12597,-4.60519,94.27957,93.0,273.0,27.39481,47.80951],[62,-29.30028,-5.6125,78.18889,90,225,25.3875,48.19972],[62,-24.10854,-4.1263,72.06838,58.5,134,26.8737,46.9],[62,-29.38954,-4.55344,78.18889,90,225,26.44656,48.11046],[64.0,-45.88704,-5.21334,94.27957,93.0,273.0,26.78666,48.04844],[66.0,-35.11008,-7.97017,84.33333,90.0,228.0,25.02983,48.48992]]},"10114":{"strategy":"surface","fit":"rigid","lidMode":"inside","views":[[70,-10.68791,-8.39689,31.9375,80,61,26.60311,15.99959],[70.0,-11.05519,-9.47958,31.9375,80.0,61.0,25.52042,15.63231],[70.0,-10.79356,-7.60519,31.9375,80.0,61.0,27.39481,15.89394],[70.0,-10.8,-9.6125,31.9375,80.0,61.0,25.3875,15.8875],[70.0,-15.32713,-8.1263,31.9375,80.0,61.0,26.8737,11.36037],[70.0,-11.07049,-8.55344,31.9375,80.0,61.0,26.44656,15.61701],[70.0,-10.9104,-8.21334,31.9375,80.0,61.0,26.78666,15.7771],[70.0,-10.60848,-9.97017,31.9375,80.0,61.0,25.02983,16.07902]]},"10115":{"strategy":"hood","fit":"affine","lidMode":"inside","views":[[73,-6,-9.8,60.83333,685.11781,470.54797,26.6,19],[88,-17,-26,73.33333,905.59091,577.70457,32,20],[89,-18,-19.5,74.16667,748.75281,957.1685,29,44],[86,-17.25,-17,71.66667,687.0,611.11044,26,21],[77,-18,-12,64.16667,690.56883,695.92204,26.7,21],[86,-16.65,-18.75,71.66667,714.9593,601.52439,26,21],[91,-19.2,-27,75.83333,603.95604,757.96487,13,31],[88,-17.65,-16.95,73.33333,561.31023,587.85344,19,20]],"rigidViews":[2,6]},"10116":{"strategy":"hood","fit":"affine","lidMode":"inside","views":[[105.8324,-21.40823,-26.20974,70.55493,766.5,630.0,26.60311,21.99959],[90,-34,-30,90.0,863.86667,752.4,32,20],[79,-29,-17.8,79.0,853.98987,777.79747,36,20],[95,-22,-19,63.33333,727.57895,695.24214,26,21],[99,-24,-23,66.0,771.10303,698.18182,26.7,21],[78,-25,-12,78.0,610.92308,739.53846,26,21],[79,-29,-5.5,79.0,341.27848,777.79747,16,20],[86,-28,-9.5,78.59299,434.7907,732.27905,19,20]]},"10117":{"strategy":"surface","fit":"rigid","lidMode":"inside","views":[[76.0,-25.25822,-11.44637,50.66667,769.0,732.78948,26.60311,10.99959],[66.229,-17.65466,-9.211,44.15267,805.5,772.0,25.52042,15.63231],[76.0,-20.45606,-11.32264,50.66667,782.5,734.65263,27.39481,15.89394],[68.512,-18.01167,-10.94259,45.67467,814.5,760.0,25.3875,15.8875],[72.438,-23.36826,-9.3453,48.292,768.0,736.39783,26.8737,11.36037],[62.837,-15.66968,-5.29922,41.89133,776.0,764.7779,26.44656,15.61701],[68.851,-18.72762,-9.24405,45.90067,803.8108,769.76734,26.78666,15.7771],[70.839,-19.06377,-9.83624,47.226,756.0,762.0,25.02983,16.07902]]},"10118":{"strategy":"hood","fit":"affine","lidMode":"inside","views":[[100.0,-36.0,-23.6,91.3872,656.0,683.0,26.4,16.05793],[108,-35.5,-38.5,98.69817,847.5,748,31.26372,26.07318],[96.0,-33.0,-22.0,87.73171,667.0,1111.0,26.80488,48.29268],[72.0,-25.0,-10.526,65.79878,654.5,1091.0,25.39168,34.87195],[56.0,-17.0,-1.261,51.17683,654.5,1112.0,26.67498,30.46341],[72.0,-24.0,-11.595,65.79878,690.5,1099.0,26.29829,36.31098],[92,-36.5,-24,84.07622,698.5,1139,24.98019,43.3689],[110,-34.3,-22.6,100.52591,668,1134,33.40609,60.77622]]},"10120":{"strategy":"mask","fit":"rigid","lidMode":"inside","views":[[72.0,-23.98641,-9.39689,75.05085,59.0,118.0,26.60311,48.01359],[72.0,-12.20985,-11.75617,62.29787,73.0,118.0,25.52042,48.04547],[70.0,-7.22865,-7.60519,60.38168,65.5,103.0,27.39481,47.80951],[70.0,-11.22474,-10.61969,61.43885,71.5,118.0,25.3875,48.19972],[68.0,-19.65932,-7.1263,69.15254,59.0,115.5,26.8737,46.9],[74.0,-16.57102,-10.55344,66.87407,67.5,118.0,26.44656,48.11046],[72.0,-8.56224,-9.21334,62.10687,65.5,103.0,26.78666,48.04844],[72.0,-13.96312,-10.97017,64.44199,90.5,157.0,25.02983,48.48992]]},"10121":{"strategy":"surface","fit":"rigid","lidMode":"inside","views":[[84.0,-26.43009,-15.42424,56.0,768.5,684.42857,26.60311,10.99959],[69.606,-19.66917,-14.0408,46.404,873.0,779.0,25.52042,15.63231],[66.576,-21.00506,-7.51858,44.384,805.5,851.31074,27.39481,15.89394],[60.957,-18.08333,-5.091,40.638,768.0,856.0,25.3875,15.8875],[77.375,-27.28985,-11.83899,51.58333,768.5,767.26009,26.8737,11.36037],[67.969,-21.33629,-10.63548,45.31267,838.0,835.09051,26.44656,15.61701],[65.404,-20.14039,-6.45147,43.60267,780.59088,843.5152,26.78666,15.7771],[68.778,-18.74508,-8.06063,45.852,739.0,777.717,25.02983,16.07902]]},"10141":{"strategy":"hood","fit":"rigid","lidMode":"inside","views":[[66.0,-5.9696,-6.48933,55.46218,179.0,292.0,26.60311,48.01359],[66.0,-5.93773,-7.57201,55.46218,179.0,292.0,25.52042,48.04547],[66.0,-6.17368,-5.69762,55.46218,179.0,292.0,27.39481,47.80951],[66.0,-5.78347,-7.70494,55.46218,179.0,292.0,25.3875,48.19972],[66.0,-7.08319,-6.21874,55.46218,179.0,292.0,26.8737,46.9],[66.0,-5.87274,-6.64588,55.46218,179.0,292.0,26.44656,48.11046],[66.0,-5.93475,-6.30577,55.46218,179.0,292.0,26.78666,48.04844],[66.0,-5.49327,-8.06261,55.46218,179.0,292.0,25.02983,48.48992]]},"10162":{"strategy":"surface","fit":"rigid","lidMode":"inside","views":[[80,-10.18559,-13.39689,29.1358,81,51,26.60311,14.99959],[80.0,-9.55287,-14.47958,29.1358,81.0,51.0,25.52042,15.63231],[80.0,-9.29125,-12.60519,29.1358,81.0,51.0,27.39481,15.89394],[80.0,-9.29769,-14.6125,29.1358,81.0,51.0,25.3875,15.8875],[80.0,-13.82481,-13.1263,29.1358,81.0,51.0,26.8737,11.36037],[80.0,-9.56818,-13.55344,29.1358,81.0,51.0,26.44656,15.61701],[80.0,-9.40808,-13.21334,29.1358,81.0,51.0,26.78666,15.7771],[80.0,-9.10617,-14.97017,29.1358,81.0,51.0,25.02983,16.07902]]},"10163":{"strategy":"mask","fit":"rigid","lidMode":"inside","views":[[86.17925,-9.63028,-17.63368,61.5566,215,264.5,28.00311,46.51359],[86.17925,-9.5984,-18.71637,61.5566,215,264.5,26.92042,46.54547],[86.17925,-9.83435,-16.84198,61.5566,215,264.5,28.79481,46.30951],[86.17925,-9.44415,-18.84929,61.5566,215,264.5,26.7875,46.69972],[86.17925,-10.74387,-17.36309,61.5566,215,264.5,28.2737,45.4],[86.17925,-9.53341,-17.79023,61.5566,215,264.5,27.84656,46.61046],[86.17925,-9.59542,-17.45013,61.5566,215,264.5,28.18666,46.54844],[86.17925,-9.15394,-19.20697,61.5566,215,264.5,26.42983,46.98992]]},"10179":{"strategy":"hood","fit":"rigid","lidMode":"inside","views":[[79.76048,-34.15609,-13.38791,70.45509,180.5,267,26.60311,24.99959],[79.76048,-32.52338,-14.4706,70.45509,180.5,267.0,25.52042,26.63231],[79.76048,-32.26175,-12.59621,70.45509,180.5,267.0,27.39481,26.89394],[79.76048,-32.26819,-14.60352,70.45509,180.5,267.0,25.3875,26.8875],[79.76048,-36.79531,-13.11732,70.45509,180.5,267.0,26.8737,22.36037],[79.76048,-32.53868,-13.54446,70.45509,180.5,267.0,26.44656,26.61701],[79.76048,-32.37859,-13.20436,70.45509,180.5,267.0,26.78666,26.7771],[79.76048,-32.07667,-14.96119,70.45509,180.5,267.0,25.02983,27.07902]]},"10180":{"strategy":"surface","fit":"rigid","lidMode":"inside","views":[[32,-12.13374,10.60311,26.66667,30,49,26.60311,13.99959],[32.0,-10.50102,9.52042,26.66667,30.0,49.0,25.52042,15.63231],[32.0,-10.2394,11.39481,26.66667,30.0,49.0,27.39481,15.89394],[32.0,-10.24583,9.3875,26.66667,30.0,49.0,25.3875,15.8875],[32.0,-14.77296,10.8737,26.66667,30.0,49.0,26.8737,11.36037],[32.0,-10.51632,10.44656,26.66667,30.0,49.0,26.44656,15.61701],[32.0,-10.35623,10.78666,26.66667,30.0,49.0,26.78666,15.7771],[32.0,-10.05431,9.02983,26.66667,30.0,49.0,25.02983,16.07902]]},"10182":{"strategy":"surface","fit":"rigid","lidMode":"inside","views":[[40,-36.25682,6.60311,51.28205,39,98,26.60311,13.99959],[40.0,-34.6241,5.52042,51.28205,39.0,98.0,25.52042,15.63231],[40.0,-34.36247,7.39481,51.28205,39.0,98.0,27.39481,15.89394],[40.0,-34.36891,5.3875,51.28205,39.0,98.0,25.3875,15.8875],[40.0,-38.89604,6.8737,51.28205,39.0,98.0,26.8737,11.36037],[40.0,-34.6394,6.44656,51.28205,39.0,98.0,26.44656,15.61701],[40.0,-34.47931,6.78666,51.28205,39.0,98.0,26.78666,15.7771],[40.0,-34.17739,5.02983,51.28205,39.0,98.0,25.02983,16.07902]]},"10195":{"strategy":"mask","fit":"rigid","lidMode":"inside","views":[[90.0,-19.70172,-18.39689,69.33014,209.0,314.5,26.60311,48.01359],[90.0,-19.66985,-19.47958,69.33014,209.0,314.5,25.52042,48.04547],[90.0,-19.9058,-17.60519,69.33014,209.0,314.5,27.39481,47.80951],[90.0,-19.51559,-19.6125,69.33014,209.0,314.5,25.3875,48.19972],[90.0,-20.81531,-18.1263,69.33014,209.0,314.5,26.8737,46.9],[90.0,-19.60485,-18.55344,69.33014,209.0,314.5,26.44656,48.11046],[90.0,-19.66687,-18.21334,69.33014,209.0,314.5,26.78666,48.04844],[90.0,-19.22539,-19.97017,69.33014,209.0,314.5,25.02983,48.48992]]},"10236":{"strategy":"hood","fit":"rigid","lidMode":"inside","views":[[84.07223,-21.37263,-15.12467,60.63889,203.0,211.0,26.60311,21.99959],[84.07223,-16.73991,-16.20736,60.63889,203.0,211.0,25.52042,26.63231],[84.07223,-16.47828,-14.33297,60.63889,203.0,211.0,27.39481,26.89394],[84.07223,-16.48472,-16.34028,60.63889,203.0,211.0,25.3875,26.8875],[84.07223,-21.01185,-14.85408,60.63889,203.0,211.0,26.8737,22.36037],[84.07223,-16.75521,-15.28122,60.63889,203.0,211.0,26.44656,26.61701],[84.07223,-16.59512,-14.94112,60.63889,203.0,211.0,26.78666,26.7771],[84.07223,-16.2932,-16.69795,60.63889,203.0,211.0,25.02983,27.07902]]},"10237":{"strategy":"surface","fit":"rigid","lidMode":"inside","views":[[96.0,-68.82126,-21.31649,85.54774,298.0,496.38594,26.60311,10.99959],[96.0,-64.18854,-22.39918,85.54774,298.0,496.38594,25.52042,15.63231],[96.0,-63.92692,-20.52479,85.54774,298.0,496.38594,27.39481,15.89394],[96.0,-63.93335,-22.5321,85.54774,298.0,496.38594,25.3875,15.8875],[96.0,-68.46048,-21.0459,85.54774,298.0,496.38594,26.8737,11.36037],[96.0,-64.20384,-21.47304,85.54774,298.0,496.38594,26.44656,15.61701],[96.0,-64.04375,-21.13294,85.54774,298.0,496.38594,26.78666,15.7771],[96.0,-63.74183,-22.88977,85.54774,298.0,496.38594,25.02983,16.07902]]},"10238":{"strategy":"hood","fit":"affine","lidMode":"inside","views":[[96.32,-26.19616,-23.44024,65.64827,186,194,26.60311,25.99959],[96.32,-25.56344,-24.52293,65.64827,186.0,194.0,25.52042,26.63231],[96.32,-25.30182,-22.64854,65.64827,186.0,194.0,27.39481,26.89394],[96.32,-25.30825,-24.65585,65.64827,186.0,194.0,25.3875,26.8875],[96.32,-29.83538,-23.16965,65.64827,186.0,194.0,26.8737,22.36037],[96.32,-25.57874,-23.59679,65.64827,186.0,194.0,26.44656,26.61701],[96.32,-25.41865,-23.25669,65.64827,186.0,194.0,26.78666,26.7771],[96.32,-25.11673,-25.01353,65.64827,186.0,194.0,25.02983,27.07902]]},"10240":{"strategy":"hood","fit":"rigid","lidMode":"inside","views":[[105.28,-39.22811,-26.23185,72.52622,203.25,249,26.60311,25.49959],[105.28,-38.09539,-27.31454,72.52622,203.25,249.0,25.52042,26.63231],[105.28,-37.83377,-25.44015,72.52622,203.25,249.0,27.39481,26.89394],[105.28,-37.8402,-27.44746,72.52622,203.25,249.0,25.3875,26.8875],[105.28,-42.36733,-25.96126,72.52622,203.25,249.0,26.8737,22.36037],[105.28,-38.11069,-26.3884,72.52622,203.25,249.0,26.44656,26.61701],[105.28,-37.9506,-26.0483,72.52622,203.25,249.0,26.78666,26.7771],[105.28,-37.64868,-27.80514,72.52622,203.25,249.0,25.02983,27.07902]]},"10241":{"strategy":"hood","fit":"affine","lidMode":"inside","views":[[63.61735,-29.53612,-5.39434,73.05612,169.5,273.0,26.60311,21.99959],[63.61735,-24.9034,-6.47703,73.05612,169.5,273.0,25.52042,26.63231],[63.61735,-24.64178,-4.60264,73.05612,169.5,273.0,27.39481,26.89394],[63.61735,-24.64822,-6.60995,73.05612,169.5,273.0,25.3875,26.8875],[63.61735,-29.17534,-5.12375,73.05612,169.5,273.0,26.8737,22.36037],[63.61735,-24.91871,-5.55089,73.05612,169.5,273.0,26.44656,26.61701],[63.61735,-24.75861,-5.21079,73.05612,169.5,273.0,26.78666,26.7771],[63.61735,-24.45669,-6.96762,73.05612,169.5,273.0,25.02983,27.07902]]},"10243":{"strategy":"hood","fit":"rigid","lidMode":"inside","views":[[100.8,-39.14661,-22.63827,68.59034,212.5,282,26.60311,26.19959],[100.8,-38.71389,-23.72096,68.59034,212.5,282.0,25.52042,26.63231],[100.8,-38.45227,-21.84657,68.59034,212.5,282.0,27.39481,26.89394],[100.8,-38.45871,-23.85388,68.59034,212.5,282.0,25.3875,26.8875],[100.8,-42.98583,-22.36768,68.59034,212.5,282.0,26.8737,22.36037],[100.8,-38.7292,-22.79482,68.59034,212.5,282.0,26.44656,26.61701],[100.8,-38.56911,-22.45472,68.59034,212.5,282.0,26.78666,26.7771],[100.8,-38.26719,-24.21155,68.59034,212.5,282.0,25.02983,27.07902]]},"10254":{"strategy":"hood","fit":"rigid","lidMode":"inside","views":[[75.0221,-22.2435,-10.90794,56.01105,183.5,236,26.60311,25.99959],[75.0221,-21.61078,-11.99063,56.01105,183.5,236.0,25.52042,26.63231],[75.0221,-21.34916,-10.11624,56.01105,183.5,236.0,27.39481,26.89394],[75.0221,-21.35559,-12.12355,56.01105,183.5,236.0,25.3875,26.8875],[75.0221,-25.88272,-10.63735,56.01105,183.5,236.0,26.8737,22.36037],[75.0221,-21.62608,-11.06449,56.01105,183.5,236.0,26.44656,26.61701],[75.0221,-21.46599,-10.72439,56.01105,183.5,236.0,26.78666,26.7771],[75.0221,-21.16407,-12.48122,56.01105,183.5,236.0,25.02983,27.07902]]},"10264":{"strategy":"hood","fit":"affine","lidMode":"inside","views":[[98.32526,-9.40767,-22.55952,65.55017,768,525,26.60311,24.19959],[98.32526,-6.97495,-23.64221,65.55017,768.0,525.0,25.52042,26.63231],[98.32526,-6.71333,-21.76782,65.55017,768.0,525.0,27.39481,26.89394],[98.32526,-6.71977,-23.77513,65.55017,768.0,525.0,25.3875,26.8875],[98.32526,-11.24689,-22.28893,65.55017,768.0,525.0,26.8737,22.36037],[98.32526,-6.99026,-22.71607,65.55017,768.0,525.0,26.44656,26.61701],[98.32526,-6.83017,-22.37597,65.55017,768.0,525.0,26.78666,26.7771],[98.32526,-6.52825,-24.1328,65.55017,768.0,525.0,25.02983,27.07902]]},"10268":{"strategy":"hood","fit":"affine","lidMode":"inside","views":[[124,-22,-36.5,82.66667,780.3871,619.35481,26.5,28],[139.9803,-44.24946,-45.74559,93.3202,782.0,690.0,25.52042,18.63231],[139.9803,-43.98784,-43.8712,93.3202,782.0,690.0,27.39481,18.89394],[139.9803,-43.99428,-45.87851,93.3202,782.0,690.0,25.3875,18.8875],[139.9803,-48.5214,-44.39231,93.3202,782.0,690.0,26.8737,14.36037],[139.9803,-44.26477,-44.81945,93.3202,782.0,690.0,26.44656,18.61701],[139.9803,-44.10467,-44.47935,93.3202,782.0,690.0,26.78666,18.7771],[139.9803,-43.80275,-46.23618,93.3202,782.0,690.0,25.02983,19.07902]]},"10270":{"strategy":"hood","fit":"affine","lidMode":"inside","views":[[113.89178,-20.73938,-30.37986,75.92786,768.5,600,26.60311,23.74959],[113.89178,-17.85667,-31.46254,75.92786,768.5,600.0,25.52042,26.63231],[113.89178,-17.59504,-29.58815,75.92786,768.5,600.0,27.39481,26.89394],[113.89178,-17.60148,-31.59546,75.92786,768.5,600.0,25.3875,26.8875],[113.89178,-22.1286,-30.10926,75.92786,768.5,600.0,26.8737,22.36037],[113.89178,-17.87197,-30.5364,75.92786,768.5,600.0,26.44656,26.61701],[113.89178,-17.71188,-30.1963,75.92786,768.5,600.0,26.78666,26.7771],[113.89178,-17.40996,-31.95314,75.92786,768.5,600.0,25.02983,27.07902]]},"10271":{"strategy":"surface","fit":"rigid","lidMode":"inside","views":[[82,-44.97755,-14.27975,88.79429,174.5,256,26.60311,14.99959],[82.0,-44.34483,-15.36243,88.79429,174.5,256.0,25.52042,15.63231],[82.0,-44.08321,-13.48804,88.79429,174.5,256.0,27.39481,15.89394],[82.0,-44.08964,-15.49536,88.79429,174.5,256.0,25.3875,15.8875],[82.0,-48.61677,-14.00916,88.79429,174.5,256.0,26.8737,11.36037],[82.0,-44.36013,-14.4363,88.79429,174.5,256.0,26.44656,15.61701],[82.0,-44.20004,-14.09619,88.79429,174.5,256.0,26.78666,15.7771],[82.0,-43.89812,-15.85303,88.79429,174.5,256.0,25.02983,16.07902]]},"10276":{"strategy":"hood","fit":"rigid","lidMode":"inside","views":[[58.0,-3.46141,-2.57814,52.2,80.5,142.0,26.60311,48.01359],[58.0,-3.42953,-3.66083,52.2,80.5,142.0,25.52042,48.04547],[58.0,-3.66549,-1.78644,52.2,80.5,142.0,27.39481,47.80951],[58.0,-3.27528,-3.79375,52.2,80.5,142.0,25.3875,48.19972],[58.0,-4.575,-2.30755,52.2,80.5,142.0,26.8737,46.9],[58.0,-3.36454,-2.73469,52.2,80.5,142.0,26.44656,48.11046],[58.0,-3.42656,-2.39459,52.2,80.5,142.0,26.78666,48.04844],[58.0,-2.98508,-4.15142,52.2,80.5,142.0,25.02983,48.48992]]},"10277":{"strategy":"hood","fit":"rigid","lidMode":"inside","views":[[55.0,6.59172,-0.89689,44.6875,80.0,120.5,26.60311,48.01359],[55.0,6.62359,-1.97958,44.6875,80.0,120.5,25.52042,48.04547],[55.0,6.38764,-0.10519,44.6875,80.0,120.5,27.39481,47.80951],[55.0,6.77784,-2.1125,44.6875,80.0,120.5,25.3875,48.19972],[55.0,5.47812,-0.6263,44.6875,80.0,120.5,26.8737,46.9],[55.0,6.68858,-1.05344,44.6875,80.0,120.5,26.44656,48.11046],[55.0,6.62657,-0.71334,44.6875,80.0,120.5,26.78666,48.04844],[55.0,7.06805,-2.47017,44.6875,80.0,120.5,25.02983,48.48992]]},"10278":{"strategy":"hood","fit":"affine","lidMode":"inside","views":[[80.64,-20.27241,-12.45689,66.528,77.5,68.0,26.60311,13.99959],[80.64,-15.63969,-13.53958,66.528,77.5,68.0,25.52042,18.63231],[80.64,-15.37806,-11.66519,66.528,77.5,68.0,27.39481,18.89394],[80.64,-15.3845,-13.6725,66.528,77.5,68.0,25.3875,18.8875],[80.64,-19.91163,-12.1863,66.528,77.5,68.0,26.8737,14.36037],[80.64,-15.65499,-12.61344,66.528,77.5,68.0,26.44656,18.61701],[80.64,-15.4949,-12.27334,66.528,77.5,68.0,26.78666,18.7771],[80.64,-15.19298,-14.03017,66.528,77.5,68.0,25.02983,19.07902]]},"10310":{"strategy":"hood","fit":"rigid","lidMode":"inside","views":[[54.0,-8.94531,-0.39689,59.17808,73.0,154.0,26.60311,48.01359],[54.0,-8.91344,-1.47958,59.17808,73.0,154.0,25.52042,48.04547],[54.0,-9.14939,0.39481,59.17808,73.0,154.0,27.39481,47.80951],[54.0,-8.75919,-1.6125,59.17808,73.0,154.0,25.3875,48.19972],[54.0,-10.0589,-0.1263,59.17808,73.0,154.0,26.8737,46.9],[54.0,-8.84845,-0.55344,59.17808,73.0,154.0,26.44656,48.11046],[54.0,-8.91046,-0.21334,59.17808,73.0,154.0,26.78666,48.04844],[54.0,-8.46898,-1.97017,59.17808,73.0,154.0,25.02983,48.48992]]},"10311":{"strategy":"mask","fit":"rigid","lidMode":"inside","views":[[56.47059,4.47718,-1.63219,56.47059,80.0,78.0,26.60311,32.00659],[56.47059,6.80948,-2.71487,56.47059,80.0,78.0,25.52042,34.33889],[56.47059,6.82231,-0.84048,56.47059,80.0,78.0,27.39481,34.35173],[56.47059,7.0142,-2.84779,56.47059,80.0,78.0,25.3875,34.54361],[56.47059,4.10078,-1.36159,56.47059,80.0,78.0,26.8737,31.63019],[56.47059,6.83432,-1.78873,56.47059,80.0,78.0,26.44656,34.36373],[56.47059,6.88336,-1.44863,56.47059,80.0,78.0,26.78666,34.41277],[56.47059,7.25506,-3.20547,56.47059,80.0,78.0,25.02983,34.78447]]},"10318":{"strategy":"surface","fit":"rigid","lidMode":"inside","views":[[74,-44.90517,-10.39689,61.91837,73.5,119,26.60311,14.99959],[74.0,-44.27245,-11.47958,61.91837,73.5,119.0,25.52042,15.63231],[74.0,-44.01082,-9.60519,61.91837,73.5,119.0,27.39481,15.89394],[74.0,-44.01726,-11.6125,61.91837,73.5,119.0,25.3875,15.8875],[74.0,-48.54439,-10.1263,61.91837,73.5,119.0,26.8737,11.36037],[74.0,-44.28775,-10.55344,61.91837,73.5,119.0,26.44656,15.61701],[74.0,-44.12766,-10.21334,61.91837,73.5,119.0,26.78666,15.7771],[74.0,-43.82574,-11.97017,61.91837,73.5,119.0,25.02983,16.07902]]},"10353":{"strategy":"surface","fit":"rigid","lidMode":"inside","views":[[54.0,-57.17814,-0.39689,81.0,512.0,1292.85185,26.60311,10.99959],[52.469,-53.50804,-1.662,78.7035,530.5,1349.36279,25.52042,15.63231],[53.369,-53.24312,0.55396,80.0535,515.0,1326.54438,27.39481,15.89394],[51.405,-53.18997,-0.566,77.1075,517.0,1376.03988,25.3875,15.8875],[52.671,-56.6091,0.2553,79.0065,517.5,1321.42433,26.8737,11.36037],[51.328,-53.10587,0.65725,76.992,514.5,1371.02993,26.44656,15.61701],[50.236,-52.30399,1.25166,75.354,520.5,1387.75054,26.78666,15.7771],[51.444,-52.801,-0.86801,77.166,515.5,1371.0664,25.02983,16.07902]]},"10354":{"strategy":"hood","fit":"rigid","lidMode":"inside","views":[[122.48276,-18.74825,-34.79775,81.65517,770.0,511.0,26.60311,21.99959],[122.48276,-14.11553,-35.88044,81.65517,770.0,511.0,25.52042,26.63231],[122.48276,-13.85391,-34.00605,81.65517,770.0,511.0,27.39481,26.89394],[122.48276,-13.86035,-36.01336,81.65517,770.0,511.0,25.3875,26.8875],[122.48276,-18.38747,-34.52716,81.65517,770.0,511.0,26.8737,22.36037],[122.48276,-14.13084,-34.9543,81.65517,770.0,511.0,26.44656,26.61701],[122.48276,-13.97074,-34.6142,81.65517,770.0,511.0,26.78666,26.7771],[122.48276,-13.66883,-36.37104,81.65517,770.0,511.0,25.02983,27.07902]]},"10355":{"strategy":"hood","fit":"affine","lidMode":"inside","views":[[80,-3.5,-20,66.88047,797.475,540.22497,26.5,28],[85.96782,-14.38886,-24.05832,71.8696,791.25,527.0,25.52042,18.63231],[85.96782,-14.12723,-22.18393,71.8696,791.25,527.0,27.39481,18.89394],[85.96782,-14.13367,-24.19124,71.8696,791.25,527.0,25.3875,18.8875],[85.96782,-18.66079,-22.70504,71.8696,791.25,527.0,26.8737,14.36037],[85.96782,-14.40416,-23.13218,71.8696,791.25,527.0,26.44656,18.61701],[85.96782,-14.24407,-22.79208,71.8696,791.25,527.0,26.78666,18.7771],[85.96782,-13.94215,-24.54892,71.8696,791.25,527.0,25.02983,19.07902]]},"10356":{"strategy":"hood","fit":"rigid","lidMode":"inside","views":[[86.84079,-18.17751,-16.85038,79.36136,656.5,607.0,26.60311,21.99959],[86.84079,-13.54479,-17.93307,79.36136,656.5,607.0,25.52042,26.63231],[86.84079,-13.28316,-16.05868,79.36136,656.5,607.0,27.39481,26.89394],[86.84079,-13.2896,-18.06599,79.36136,656.5,607.0,25.3875,26.8875],[86.84079,-17.81673,-16.57979,79.36136,656.5,607.0,26.8737,22.36037],[86.84079,-13.56009,-17.00693,79.36136,656.5,607.0,26.44656,26.61701],[86.84079,-13.4,-16.66683,79.36136,656.5,607.0,26.78666,26.7771],[86.84079,-13.09808,-18.42366,79.36136,656.5,607.0,25.02983,27.07902]]},"10358":{"strategy":"hood","fit":"rigid","lidMode":"inside","views":[[77.47962,-42.00511,-12.07871,78.87147,166.75,291,26.60311,25.49959],[77.47962,-40.87239,-13.1614,78.87147,166.75,291.0,25.52042,26.63231],[77.47962,-40.61076,-11.28701,78.87147,166.75,291.0,27.39481,26.89394],[77.47962,-40.6172,-13.29432,78.87147,166.75,291.0,25.3875,26.8875],[77.47962,-45.14432,-11.80812,78.87147,166.75,291.0,26.8737,22.36037],[77.47962,-40.88769,-12.23526,78.87147,166.75,291.0,26.44656,26.61701],[77.47962,-40.7276,-11.89516,78.87147,166.75,291.0,26.78666,26.7771],[77.47962,-40.42568,-13.65199,78.87147,166.75,291.0,25.02983,27.07902]]},"10365":{"strategy":"hood","fit":"rigid","lidMode":"inside","views":[[78.55385,-33.78502,-16.37381,70.58462,75.5,98.0,26.60311,21.99959],[90.61224,-48.03708,-33.18978,89.10204,75.5,92,23.82042,21.43231],[66,-27.19561,-9.32314,72.76923,58,128,23.39481,45.00951],[62.0,-15.45016,-5.4112,53.14286,76.5,130.0,25.3875,36.8875],[62.0,-28.26185,-4.1263,61.54074,67.5,132.0,26.8737,32.36037],[62.0,-36.38299,-4.55344,74.0,62.0,146.0,26.44656,36.61701],[66.0,-17.01539,-6.21334,65.53191,70.5,139.0,26.78666,48.04844],[102.86,-51.38098,-17.41017,93.98,61,99,27.72983,21.87902]]},"10366":{"strategy":"hood","fit":"affine","lidMode":"inside","views":[[77.57386,-20.04586,-11.86848,63.48864,183.0,200.0,26.60311,21.99959],[77.57386,-15.41314,-12.95117,63.48864,183.0,200.0,25.52042,26.63231],[77.57386,-15.15152,-11.07678,63.48864,183.0,200.0,27.39481,26.89394],[77.57386,-15.15795,-13.08409,63.48864,183.0,200.0,25.3875,26.8875],[77.57386,-19.68508,-11.59789,63.48864,183.0,200.0,26.8737,22.36037],[77.57386,-15.42844,-12.02503,63.48864,183.0,200.0,26.44656,26.61701],[77.57386,-15.26835,-11.68493,63.48864,183.0,200.0,26.78666,26.7771],[77.57386,-14.96644,-13.44177,63.48864,183.0,200.0,25.02983,27.07902]]},"MJ":{"strategy":"hood","fit":"affine","lidMode":"inside","views":[[62.0,-6.30499,-2.47654,59.80531,53.0,99.0,26.60311,48.01359],[64.0,-10.85719,-6.47958,61.73451,56.5,104.0,25.52042,48.04547],[62.0,-7.05774,-6.07421,59.80531,52.0,100.0,27.39481,47.80951],[60,-8.33374,-4.6125,57.87611,56.5,104,25.3875,46.8875],[60,-6.206,-1.26789,57.87611,53,99,26.8737,46.36037],[60,-8.60423,-3.55344,57.87611,56.5,104,26.44656,46.61701],[58.0,-3.27899,0.0964,55.9469,52.0,100.0,26.78666,48.04844],[60.0,-6.73132,-4.97017,57.87611,56.5,104.0,25.02983,48.48992]]},"aquarius":{"strategy":"hood","fit":"rigid","lidMode":"inside","views":[[78.55385,-33.78502,-16.37381,70.58462,75.5,98.0,26.60311,21.99959],[90.61224,-48.03708,-33.18978,89.10204,75.5,92,23.82042,21.43231],[66,-27.19561,-9.32314,72.76923,58,128,23.39481,45.00951],[62.0,-15.45016,-5.4112,53.14286,76.5,130.0,25.3875,36.8875],[62.0,-28.26185,-4.1263,61.54074,67.5,132.0,26.8737,32.36037],[62.0,-36.38299,-4.55344,74.0,62.0,146.0,26.44656,36.61701],[66.0,-17.01539,-6.21334,65.53191,70.5,139.0,26.78666,48.04844],[102.86,-51.38098,-17.41017,93.98,61,99,27.72983,21.87902]]},"baozi":{"strategy":"surface","fit":"rigid","lidMode":"inside","views":[[32,-12.13374,10.60311,26.66667,30,49,26.60311,13.99959],[32.0,-10.50102,9.52042,26.66667,30.0,49.0,25.52042,15.63231],[32.0,-10.2394,11.39481,26.66667,30.0,49.0,27.39481,15.89394],[32.0,-10.24583,9.3875,26.66667,30.0,49.0,25.3875,15.8875],[32.0,-14.77296,10.8737,26.66667,30.0,49.0,26.8737,11.36037],[32.0,-10.51632,10.44656,26.66667,30.0,49.0,26.44656,15.61701],[32.0,-10.35623,10.78666,26.66667,30.0,49.0,26.78666,15.7771],[32.0,-10.05431,9.02983,26.66667,30.0,49.0,25.02983,16.07902]]},"beegift":{"strategy":"hood","fit":"rigid","lidMode":"inside","views":[[79.28571,-18.87143,-2.47143,72.23809,82.5,177,26.6,43.5],[83.25,-21,-8.4,75.75,54,84,32.1,42],[75,-19.71053,0.10526,69.73684,57.6,96.84001,38,44],[79,-15.71681,-23.63805,68.51327,70,94,25.3,50],[79.28571,-21.82857,-23.61428,72.23809,142.5,201,26.6,49],[79,-14.69828,-23.31552,68.78448,73,95,26.4,50],[68,-15.65532,0.68936,65.82979,29.45883,82.4647,22,44],[83.5,-21.37054,-4.82054,76.79018,29,85,16.8,42]]},"blackmj":{"strategy":"hood","fit":"affine","lidMode":"inside","views":[[58.0,-2.80057,-0.60043,55.9469,53.0,99.0,26.60311,48.01359],[58.0,-5.33506,-3.47958,55.9469,56.5,104.0,25.52042,48.04547],[58.0,-3.51792,-3.91492,55.9469,52.0,100.0,27.39481,47.80951],[58,-6.49303,-3.6125,55.9469,56.5,104,25.3875,46.8875],[58,-4.45378,-0.32984,55.9469,53,99,26.8737,46.36037],[58,-6.76352,-2.55344,55.9469,56.5,104,26.44656,46.61701],[58.0,-3.27899,0.0964,55.9469,52.0,100.0,26.78666,48.04844],[58.0,-4.89061,-3.97017,55.9469,56.5,104.0,25.02983,48.48992]]},"bohemao":{"strategy":"hood","fit":"affine","lidMode":"inside","views":[[54.2987,-14.96144,1.37584,52.37662,52.5,79,26.60311,22.99959],[58,-25,-7,55.9469,37.01724,87.67242,32,20],[60,-19.28783,-4.72908,57.87611,52.5,100,27.39481,33.80951],[60,-19.33374,-4.6125,57.87611,56.5,104,25.3875,35.8875],[58,-17.45378,-0.32984,55.9469,53,99,26.8737,33.36037],[58,-17.76352,-2.55344,55.9469,56.5,104,26.44656,35.61701],[58,-17.27899,-0.16024,55.9469,52.5,100,26.78666,34.04844],[58,-25,-1,55.9469,38.96552,87.67242,19,20]]},"caomei":{"strategy":"hood","fit":"affine","lidMode":"inside","views":[[45.66667,-15.00041,4.10311,46.66667,67.5,102,26.60311,18.99959],[56,-24,-7,50.4,104.46429,117.85714,32,20],[51,-13.44049,2.08231,48,67.5,126,27.39481,33.80951],[57,-14.2725,-2.9225,51.3,74.5,132,25.3875,35.8875],[50,-15.54473,2.05618,49.27007,68,134,26.8737,33.36037],[57,-14.54299,-2.05344,51.3,75,132,26.44656,35.61701],[51,-13.20156,1.28666,48,68,126,26.78666,34.04844],[56,-24,0,50.4,50.89286,117.85714,19,20]]},"cattle":{"strategy":"hood","fit":"affine","lidMode":"inside","views":[[73,-9,-10.5,66.82308,66.07403,40.95817,26.60311,13.99959],[74,-6,-13,72.29231,67.67101,43.27298,25.52042,18.63231],[66,-5.5,-7.25,65.49231,68.23978,105.00358,27.39481,47.80951],[62,-16.00481,-5.6125,61.04615,65,113,25.3875,37.8875],[62,-19.05501,-4.1263,62,65,112,26.8737,34.36037],[62,-15.79837,-4.55344,60.56923,65,112,26.44656,37.61701],[66,-7,-6,64.98462,64.57978,108.42874,26.78666,48.04844],[74,-10,-12,76.27692,65.0524,51.08477,25.02983,19.07902]]},"cpkj":{"strategy":"hood","fit":"rigid","lidMode":"inside","views":[[66.0,-7.91007,-6.39689,56.9313,65.5,111.0,26.60311,48.01359],[66.0,-9.11989,-7.47958,59.76378,63.5,110.0,25.52042,48.04547],[66,-1.83546,-8.92471,63.6568,76,122,27.39481,45.80951],[62,-11.6937,-5.6125,61.47009,58.5,103,25.3875,42.8875],[62,-7.06711,-4.1263,55.84733,65.5,115,26.8737,47.36037],[62,-10.81388,-4.55344,59.47967,61.5,106,26.44656,42.61701],[66,-1.69624,-2.93674,63.65957,63.5,102,26.78666,46.04844],[66.0,-8.67543,-7.97017,59.76378,63.5,110.0,25.02983,48.48992]]},"cpky":{"strategy":"hood","fit":"rigid","lidMode":"inside","views":[[66.0,-10.12927,-6.39689,59.19048,63.0,111.0,26.60311,48.01359],[64.0,-8.54958,-6.47958,58.71074,60.5,107.0,25.52042,48.04547],[63,-7.54763,-4.10519,58.5,49,83,27.39481,45.80951],[62,-5.32917,-5.87083,54.25,60.5,103,25.3875,47.8875],[62,-1.58699,-4.1263,49.8797,66.5,105,26.8737,47.36037],[62,-7.08887,-4.55344,55.7479,59.5,105,26.44656,47.61701],[64,-8.49069,-5.21334,59.54783,57.5,98,26.78666,46.04844],[64.0,-9.11008,-6.97017,60.26667,60.0,108.0,25.02983,48.48992]]},"diaochan":{"strategy":"mask","fit":"rigid","lidMode":"inside","views":[[78.0,-25.74373,-13.04961,78.97908,121.5,226.0,26.60311,48.01359],[72,-22.20061,-1.97958,72.75393,95.5,189,34.02042,49.04547],[35,-22.58374,25.89481,75.89888,44.5,179,43.39481,47.80951],[58,-20,-1,78.33333,81.0,123.00001,26,21],[65,-18,-6,61.28571,105.64615,126.00001,26.7,21],[64,-20,-11,73.76271,102.32812,113.39063,26,21],[31,-19.30958,-5.71334,71.18519,40.5,176,9.78666,48.04844],[63,-18.97457,-13.97017,72.31953,84.5,185,17.52983,49.98992]]},"happy_game":{"strategy":"hood","fit":"rigid","lidMode":"inside","views":[[66,-31,-6,65.41593,55.81515,85.60606,26.6,19],[69,-32,-11,69.0,109.68116,132.63768,32,20],[62,-32,-6,71.03311,102.29032,126.64517,36,20],[65,-31,-7,71.34146,83.26154,131.20001,26,21],[66,-30,-6,66.78571,83.23636,129.81819,26.7,21],[66,-30,-6,67.28571,74.66667,119.00001,26,21],[62,-32,-6,67.79856,49.32258,116.58065,16,20],[65,-30,-3,67.26744,58.21538,132.3077,19,20]]},"konglong":{"strategy":"surface","fit":"rigid","lidMode":"inside","views":[[28.0,-10.86926,12.60311,24.78689,30.5,47.64286,26.60311,10.99959],[28.0,-6.23654,11.52042,24.78689,30.5,47.64286,25.52042,15.63231],[28.0,-5.97491,13.39481,24.78689,30.5,47.64286,27.39481,15.89394],[28.0,-5.98135,11.3875,24.78689,30.5,47.64286,25.3875,15.8875],[28.0,-10.50848,12.8737,24.78689,30.5,47.64286,26.8737,11.36037],[28.0,-6.25184,12.44656,24.78689,30.5,47.64286,26.44656,15.61701],[28.0,-6.09175,12.78666,24.78689,30.5,47.64286,26.78666,15.7771],[28.0,-5.78983,11.02983,24.78689,30.5,47.64286,25.02983,16.07902]]},"kucha":{"strategy":"hood","fit":"affine","lidMode":"inside","views":[[61,-8,-3,45.28221,79.09508,72.14754,26.6,19],[69,-9,-8,41.27103,62.02899,44.97101,32,20],[59,-6,1,37.33594,75.9322,56.40678,36,20],[66,-10,-6,45.69231,63.0303,61.0606,26,21],[58,-4,-2,39.60976,81.15172,70.68965,26.7,21],[68,-10,-8,42.61972,71.0,64.73529,26,21],[61,-7,-9,38.47692,53.27869,57.54099,16,20],[71,-14,-10,47.62195,66.98592,78.53521,19,20]]},"liubei":{"strategy":"mask","fit":"rigid","lidMode":"inside","views":[[81.0,-22.71029,-13.89689,71.93284,67.0,117.0,26.60311,48.01359],[72,-13.93279,-2.97958,67.82609,69,125.5,33.02042,51.54547],[33,-6.15519,26.89481,61.72941,42.5,139,43.39481,47.80951],[66.0,-16.38093,-7.6125,66.0,46.5,91.0,25.3875,48.19972],[69.0,-11.06,-7.6263,59.064,62.5,105.0,26.8737,46.9],[59.0,-9.62072,-3.05344,59.0,46.5,91.0,26.44656,48.11046],[34,-7.8087,-7.21334,64.35714,42,138,9.78666,48.04844],[71,-13.35383,-16.47017,66.5625,64,116,19.02983,50.98992]]},"n95":{"strategy":"mask","fit":"affine","lidMode":"outside","views":[[39,43.54556,6.95311,8.54015,68.66472,15.64764,26.5,48],[37,38.31702,7.83508,12.75862,33.96944,27.22232,34,47],[40,41.8877,7.29481,10.73826,19.72317,11.59331,42,45],[40.0,18.19972,5.3875,40.0,0.5,0.5,25.3875,38.19972],[29,32.52044,12.3737,6.35036,68.56472,16.43793,26.86,36],[40.0,18.11046,6.44656,40.0,0.5,0.5,26.44656,38.11046],[40,41.87663,5.63666,10.73826,16.25344,11.63455,10,45],[37,38.76147,5.71517,12.75862,35.37947,25.82891,17,47]]},"share":{"strategy":"hood","fit":"rigid","lidMode":"inside","views":[[103.72131,-34.10696,-25.25755,70.05738,171.0,185.0,26.60311,21.99959],[97.44,-44.56738,-34.44782,82.56366,90,178,29.52042,21.63231],[65,-32.11823,-7.93765,77.59162,96,226,24.39219,44.79275],[75,-20.08416,-13.6125,67.10526,123.5,219,23.8875,46.41382],[76,-22.43709,-11.1263,64.13502,118.5,198,26.8737,41.05656],[75,-20.38299,-9.55344,67.1371,124,220,27.94656,46.14927],[65,-32.95156,-2.38,77.66667,98,231,30.28666,44.04844],[97.44,-44.12068,-12.44193,82.56366,90,178,21.02983,22.07902]]},"shunv":{"strategy":"hood","fit":"affine","lidMode":"inside","views":[[63.0,-9.33374,-3.56356,57.0,90.5,94.0,26.60311,21.99959],[73,-12,-20,55.82353,108.9863,67.06849,32,20],[66,-13.42,-10.13,60.35897,81.77591,59.24455,36,20],[62,-4.45687,-5.6125,48.03974,75.5,108,25.3875,39.8875],[62,-11.7137,-4.1263,55.97222,108,164,26.8737,35.36037],[62,-4.72736,-4.55344,48.03974,75.5,108,26.44656,39.61701],[66,-13.18,-2.19,60.35897,32.24591,58.8191,16,20],[73,-12,-2,55.82353,44.0137,67.06849,19,20]]},"simayi":{"strategy":"mask","fit":"rigid","lidMode":"inside","views":[[83,-27.46283,-15.20114,82.60849,105.5,203,26.10311,52.01359],[68,-28.43624,-3.7875,87.4878,79.07574,181.93447,29,47],[43,-28.61271,21.1337,79.78889,44.5,161,42.39481,48.30951],[65.0,-22.94893,-7.33209,74.22297,73.5,162.0,25.3875,48.19972],[67.0,-24.33158,-6.80262,74.05263,94.5,202.0,26.8737,46.9],[59.0,-24.89867,-3.18814,75.7032,109.0,271.0,26.44656,48.11046],[30,-21.95156,-5.04092,72.75862,43,203,9.78666,48.04844],[67,-19.529,-13.28909,76.41622,92,203,20.02983,53.98992]]},"snail_hat":{"strategy":"hood","fit":"rigid","lidMode":"inside","views":[[100.35616,-46.42506,-22.8147,82.10959,97.5,135.0,26.60311,21.99959],[96.32,-48.5478,-29.95228,86.20906,108,130,27.52042,20.63231],[70,-24.00627,-10.00782,69.26316,47,92,24.62376,43.7832],[74,-15.73412,-13.44493,65.2,92,160,23.35507,48.26587],[73,-18.85015,-9.46314,62.24211,94.5,160,26.84475,42.62353],[74,-16.00461,-8.38587,65.2,92,160,28.41413,47.99538],[69,-23.36735,-3.86597,68.27368,47,92,30.27087,43.4537],[96.32,-47.10109,-16.55139,86.20906,72.5,130,22.02983,22.07902]]},"sunbottle":{"strategy":"hood","fit":"rigid","lidMode":"inside","views":[[56.0,-24.43085,-1.39689,73.33333,63.0,163.0,26.60311,48.01359],[56.0,-24.39898,-2.47958,73.33333,63.0,163.0,25.52042,48.04547],[56.0,-24.63493,-0.60519,73.33333,63.0,163.0,27.39481,47.80951],[54,-21.65742,-1.6125,70.71429,63,163,25.3875,48.19972],[54,-22.95714,-0.1263,70.71429,63,163,26.8737,46.9],[54,-21.74668,-0.55344,70.71429,63,163,26.44656,48.11046],[54.0,-21.8087,-0.21334,70.71429,63.0,163.0,26.78666,48.04844],[56.0,-23.95452,-2.97017,73.33333,63.0,163.0,25.02983,48.48992]]},"sunflower":{"strategy":"mask","fit":"rigid","lidMode":"inside","views":[[72.0,-23.98641,-9.39689,75.05085,59.0,118.0,26.60311,48.01359],[72.0,-12.20985,-11.75617,62.29787,73.0,118.0,25.52042,48.04547],[70.0,-7.22865,-7.60519,60.38168,65.5,103.0,27.39481,47.80951],[70.0,-11.22474,-10.61969,61.43885,71.5,118.0,25.3875,48.19972],[68.0,-19.65932,-7.1263,69.15254,59.0,115.5,26.8737,46.9],[74.0,-16.57102,-10.55344,66.87407,67.5,118.0,26.44656,48.11046],[72.0,-8.56224,-9.21334,62.10687,65.5,103.0,26.78666,48.04844],[72.0,-13.96312,-10.97017,64.44199,90.5,157.0,25.02983,48.48992]]},"tiger":{"strategy":"hood","fit":"affine","lidMode":"inside","views":[[81,-12,-17.3,74.03906,208.13326,123.25732,26.60311,13.99959],[92,-11,-27,76.44444,177.65811,133.3454,25.52042,18.63231],[70,-1.5,-6.75,58.24289,198.22798,272.61117,27.39481,47.80951],[62.0,-14.31475,-5.6125,54.85955,178.0,294.0,25.3875,36.8875],[62,-30.44721,-4.1263,71.0379,171.5,353,26.8737,33.36037],[62.0,-14.58524,-4.55344,54.85955,178.0,294.0,26.44656,36.61701],[70,0,-7.75,58.24289,190.93839,265.63925,26.78666,48.04844],[92,-11,-16.5,76.44444,186.88424,135.3556,25.02983,19.07902]]},"touzi":{"strategy":"hood","fit":"rigid","lidMode":"inside","views":[[50,1.35293,1.60311,48.77049,61,118,26.60311,49.71359],[56,-0.12749,-5.39958,53.36913,74.5,139,22.60042,52.11413],[51,-1.22049,2.56481,52.51786,103.55121,148.9616,34,44],[56,-5.16513,-2.6125,54.03509,85.5,162,25.3875,47.8875],[49,-1.68508,2.3737,48.36364,77,151,26.8737,46.36037],[56,-4.20908,-1.55344,52.86957,80.5,149,26.44656,47.61701],[54,1.86374,-0.09334,49.05882,62.5978,119.38606,22,44],[56,1.18763,2.19946,51.27711,82.5,149,30.03079,51.45269]]},"tuzhu":{"strategy":"surface","fit":"affine","lidMode":"outside","views":[[32,-18.05827,10.43014,32.34595,93.5,172.03998,26.60311,11.7],[32.0,-13.30827,9.34745,32.34595,93.5,172.03998,25.52042,16.45],[32.0,-13.30827,11.22184,32.34595,93.5,172.03998,27.39481,16.45],[32.0,-13.30827,9.21453,32.34595,93.5,172.03998,25.3875,16.45],[32.0,-18.05827,11.04667,32.34595,93.5,172.03998,26.8737,11.7],[32.0,-13.30827,10.61953,32.34595,93.5,172.03998,26.44656,16.45],[32.0,-13.30827,10.95964,32.34595,93.5,172.03998,26.78666,16.45],[32.0,-13.30827,9.2028,32.34595,93.5,172.03998,25.02983,16.45]]},"xiahouyuan":{"strategy":"mask","fit":"rigid","lidMode":"inside","views":[[64.0,-12.16251,-5.59815,61.98742,80.0,149.5,26.60311,48.01359],[56,-18.49393,3.02042,69.57576,82.5,199,31.02042,49.04547],[36,-15.29637,25.39481,65.22353,42.5,149,43.39481,47.80951],[54.0,-16.68738,-1.6125,67.06452,62.0,149.0,25.3875,48.19972],[62.0,-11.19449,-4.1263,60.04724,63.5,119.0,26.8737,46.9],[56.0,-11.51544,-1.55344,61.64029,69.5,148.0,26.44656,48.11046],[28,-16.13617,-3.99795,66.33846,32,149,9.78666,48.04844],[56,-8.13598,-9.97017,61.64029,69.5,148,18.02983,51.48992]]},"xigua":{"strategy":"hood","fit":"affine","lidMode":"inside","views":[[53.60256,-14.47476,1.93644,51.70513,52,79,26.60311,22.99959],[58,-25,-7,55.9469,37.01724,87.67242,32,20],[62,-21.05774,-5.79988,59.80531,52.5,100,27.39481,33.80951],[60,-19.33374,-4.6125,57.87611,56.5,104,25.3875,35.8875],[60,-19.206,-1.26789,57.87611,53,99,26.8737,33.36037],[60,-19.60423,-3.55344,57.87611,56.5,104,26.44656,35.61701],[60,-19.0489,-1.08944,57.87611,52.5,100,26.78666,34.04844],[58,-25,-1,55.9469,38.96552,87.67242,19,20]]},"zhangfeii":{"strategy":"mask","fit":"rigid","lidMode":"inside","views":[[71.0,-15.11884,-7.55365,69.84865,89.0,164.5,26.60311,48.01359],[56,-15.22792,6.81898,70.5036,69,164.5,35.02042,51.04547],[34,-25.99536,26.1875,79.19512,40.5,178,43.39481,47.80951],[53.0,-14.5233,-0.92185,66.72662,69.0,164.5,25.3875,48.19972],[64.0,-11.41111,-5.1263,61.15556,90.0,164.0,26.8737,46.9],[48.0,-8.6953,2.2739,60.43165,69.0,164.5,26.44656,48.11046],[32,-21.41497,-6.01822,74.53659,40.5,178,9.78666,48.04844],[53,-11.7331,-10.77953,66.72662,69,164.5,15.52983,50.98992]]},"zhenji":{"strategy":"mask","fit":"rigid","lidMode":"inside","views":[[64,-11.25045,-3.71712,62.5618,88.5,169,28.10311,49.51359],[52,-13.58787,8.52042,66.73333,90,222,34.52042,50.54547],[34,-12.3723,26.39481,63.27273,93.5,331,43.39481,47.80951],[48.0,-11.00028,1.3875,61.6,90.0,222.0,25.3875,48.19972],[62.0,-11.96517,-4.30046,60.60674,88.5,169.0,26.8737,46.9],[52.0,-8.85007,0.44656,59.18421,76.0,166.5,26.44656,48.11046],[26,-15.33842,-3.21334,66.23358,68.5,334,9.78666,48.04844],[54,-8.66139,-9.97017,61.46053,76,166.5,17.02983,50.48992]]},"zhihuihuapen":{"strategy":"hood","fit":"rigid","lidMode":"inside","views":[[66.0,-27.57615,-6.39689,76.71795,58.5,134.0,26.60311,48.01359],[66.0,-35.55453,-7.47958,84.33333,90.0,228.0,25.52042,48.04547],[64.0,-46.12597,-4.60519,94.27957,93.0,273.0,27.39481,47.80951],[62,-29.30028,-5.6125,78.18889,90,225,25.3875,48.19972],[62,-24.10854,-4.1263,72.06838,58.5,134,26.8737,46.9],[62,-29.38954,-4.55344,78.18889,90,225,26.44656,48.11046],[64.0,-45.88704,-5.21334,94.27957,93.0,273.0,26.78666,48.04844],[66.0,-35.11008,-7.97017,84.33333,90.0,228.0,25.02983,48.48992]]},"zhoutai":{"strategy":"mask","fit":"rigid","lidMode":"inside","views":[[68,-17.29722,-7.89689,70.75676,74,146.5,26.10311,50.01359],[56,-20.41965,3.02042,74.88372,86,219.5,31.02042,51.04547],[36,-18.53603,25.39481,69.36126,95.5,352,43.39481,47.80951],[56.0,-12.99129,-2.6125,64.17978,89.0,194.5,25.3875,48.19972],[60.0,-12.49189,-3.1263,62.43243,74.0,146.5,26.8737,46.9],[58.0,-17.30815,-2.55344,68.7907,86.0,194.0,26.44656,48.11046],[28,-19.64386,-4.21334,71.07692,45.5,220,9.78666,48.04844],[56,-11.67287,-9.47017,66.4186,86,194,18.52983,51.48992]]},"zhugeliang":{"strategy":"mask","fit":"rigid","lidMode":"inside","views":[[63,-25.46528,-5.39689,79.41549,71,169,26.10311,49.51359],[48,-21.01168,6.15757,78.17143,87,270,30.02042,53.04547],[32,-28.82206,27.47902,80.16842,94.5,455,43.39481,47.80951],[44.0,-19.686,3.26179,71.65714,87.0,270.0,25.3875,48.19972],[55.0,-18.55775,-0.6263,69.33099,71.0,169.0,26.8737,46.9],[52.0,-21.5324,0.44656,73.66667,84.0,225.0,26.44656,48.11046],[24,-27.09638,-2.13058,78.62069,72,454,9.78666,48.04844],[48,-14.67674,-4.32203,70.51852,80.5,225,19.52983,51.98992]]},"zztest":{"strategy":"hood","fit":"rigid","lidMode":"inside","views":[[78,-13.57477,-10.62372,86.06897,962.5,1282,29.82617,40.30238],[80,-15.60395,-8.79012,80,894,1401,26.13175,39.12262],[76,-11.88775,-10.04318,76,944.5,1418,25.00663,40.73334],[72,-13.3835,-5.46504,72,887,1594.5,25.71855,42.67315],[72,-13.38084,-7.8387,72,1014.5,1577,27.82731,42.06057],[72,-13.65399,-12.7009,72,1161,1594.5,28.11551,42.40266],[76,-9.64882,-12.77535,76,1103.5,1418,28.17484,42.97227],[80,-14.59504,-17.64351,80,1153.5,1399,27.41508,40.0534]]}};
  // Only complete, opaque shells include the face in their art. A helmet
  // with a real opening (candy, elephant, etc.) still needs the live box.
  const shells = new Set(['10106','zhihuihuapen','10120','sunflower','10141','10195',
    'sunbottle','MJ','blackmj','cpkj','cpky']);
  function coversBox(cfg) {
    if(cfg?.attachmentRole!=='head'||!shells.has(cfg.id))return false;
    // Do not cut out the body under an older fallback with an open window.
    return cfg.src.startsWith('canvas/mall/assets/wear/custom/')||
      cfg.id==='10141'||cfg.id==='10195';
  }
  // Offline registrations bind actual source/atlas pixels to native idle contact
  // points. cfg is already placed; consumers must not apply headAnchor twice.
  // 10035: the brass foot of the flagstaff sits on the same eight lid
  // contacts as the small surface hats. Flip the cloth, not the contact.
  function stationFlag(direction){
    const dir=((Math.trunc(Number(direction)||0)%8)+8)%8;
    const [, , , , , ,x,y]=HEAD_REGISTRATIONS['10353'].views[dir]||HEAD_REGISTRATIONS['10353'].views[0];
    const mirror=dir>=5||dir===4;
    return {id:'10035',src:'canvas/medals/10035.svg',width:52,height:50,scale:1,mirror,showFoot:true,showBody:true,
      left:x-(mirror?40:12),top:y-45,attachmentRole:'head',seatFit:true,seatStrategy:'surface',seatModel:'pixel-contact-native-frame-v3',
      headAttachment:{strategy:'surface',lidMode:'inside',fit:'rigid'},
      imageFrame:{sourceWidth:104,sourceHeight:100,width:104,height:100,view:'reconstructed-direction'},
      headAnchor:{space:'frame-pixels-before-mirror',source:[24,90],target:[x,y],sheetSource:[24,90],
        kind:'measured-image-contact',placementAlreadyApplied:true}};
  }
  // 本地活动帽均以 124 × 96 的 (62,76) 压住盒盖，转向跟随原版盒盖接触点。
  const eventHats={
    '10368':{prefix:'life/field/green/10368-',width:58},
    '10091':{prefix:'canvas/island/lights/10091-',width:56},
    '10090':{prefix:'canvas/island/lights/10090-',width:56},
    '10089':{prefix:'canvas/island/lights/10089-',width:56},
    '10088':{prefix:'canvas/island/lights/10088-',width:56},
    '10087':{prefix:'canvas/island/lights/10087-',width:56},
    '10065':{prefix:'canvas/island/girls/10065-',width:55},
    '10052':{prefix:'canvas/island/girls/10052-',width:56},
    '10049':{prefix:'canvas/island/girls/10049-',width:56},
    '10219':{prefix:'canvas/island/girls/10219-',width:57},
    '10210':{prefix:'canvas/island/school/10210-',width:55},
    '10209':{prefix:'canvas/island/school/10209-',width:58},
    '10212':{prefix:'canvas/island/school/10212-',width:58},
    '10208':{prefix:'canvas/island/school/10208-',width:58},
    '10211':{prefix:'canvas/island/sport/10211-',width:57},
    '10056':{prefix:'canvas/island/sport/10056-',width:58},
    '10013':{prefix:'canvas/island/sport/10013-',width:60},
    '10006':{prefix:'canvas/island/sport/10006-',width:65},
    '10149':{prefix:'canvas/island/sport/10149-',width:58},
    '10357':{prefix:'canvas/station-tree/10357-',width:61},
    '10371':{prefix:'canvas/summer-stars/10371-',width:60},
    '10372':{prefix:'canvas/achievements/10372-',width:60},
    '10374':{prefix:'canvas/lemon-hats/10374-',width:58},
    '10369':{prefix:'UI/star-rain/10369-',width:56},'10370':{prefix:'UI/star-rain/10370-',width:58},
    '10075':{prefix:'canvas/envoy/hats/10075-',width:64},'10224':{prefix:'canvas/envoy/hats/10224-',width:59},
    '10196':{prefix:'canvas/envoy/hats/10196-',width:63},'10192':{prefix:'canvas/envoy/hats/10192-',width:66},
    '10191':{prefix:'canvas/envoy/hats/10191-',width:62},
    '10037':{prefix:'canvas/auction/hats/10037-',width:64},'10038':{prefix:'canvas/auction/hats/10038-',width:59},
    '10044':{prefix:'canvas/station-basket/10044-',width:59},
    '10247':{prefix:'canvas/sports/10247-',width:55},'10248':{prefix:'canvas/sports/10248-',width:55},
    '10249':{prefix:'canvas/sports/10249-',width:55},'10250':{prefix:'canvas/sports/10250-',width:55},
    '10255':{prefix:'UI/leitai/10255-',width:54},'10256':{prefix:'UI/leitai/10256-',width:54},
    '10257':{prefix:'UI/leitai/10257-',width:54},
    '10260':{prefix:'UI/garage/heroes/10260-',width:56,version:'?v=video-434'},'10261':{prefix:'UI/garage/heroes/10261-',width:56},
    '10272':{prefix:'canvas/cupid/wings-',width:62},
    '10267':{prefix:'canvas/ghost-party/witch-',width:62},springArtist:{prefix:'canvas/paint/artist-',width:52},
    olympicArtist:{prefix:'canvas/paint/artist-',width:52}};
  function eventHat(id,direction){
    const {prefix,width}=eventHats[id],unit=width/124;
    const dir=Number.isFinite(Number(direction))?((Math.trunc(Number(direction))%8)+8)%8:0;
    const [, , , , , ,x,y]=HEAD_REGISTRATIONS['10353'].views[dir]||HEAD_REGISTRATIONS['10353'].views[0];
    return {id,src:prefix+Math.min(dir,8-dir)+'.svg'+(eventHats[id].version||''),
      width,height:96*unit,scale:1,mirror:dir>4,showFoot:true,showBody:true,
      left:x-width/2,top:y-76*unit,attachmentRole:'head',seatFit:true,seatStrategy:'surface',seatModel:'pixel-contact-native-frame-v3',
      headAttachment:{strategy:'surface',lidMode:'inside',fit:'rigid'},
      imageFrame:{sourceWidth:124,sourceHeight:96,width:124,height:96,view:'reconstructed-direction'},
      headAnchor:{space:'frame-pixels-before-mirror',source:[62,76],target:[x,y],sheetSource:[62,76],
        kind:'measured-image-contact',placementAlreadyApplied:true}};
  }
  function describeHat(id, direction = 0) {
    if(Object.hasOwn(eventHats,id))return eventHat(String(id),direction);
    // Local translucent cloak. Keep the original walking directions, label
    // and profile target, including the shared renderer used by other players.
    if(String(id)==='10080')return {id:'10080',src:'UI/avatar/10080.svg',attachmentRole:'costume',
      width:88,height:88,top:-23,left:-18,mirror:direction>4,scale:1,paddingBottom:0,showFoot:true,showBody:true};
    if(String(id)==='10035')return stationFlag(direction);
    const original=String(id||'default'),video=window.BoxVideoWear;
    const view=video?.describe?.(original,direction);
    if(view)return view.id===original?view:{...view,id:original};
    const canonical=original==='10026'?'kucha':original==='10028'?'scarfw':video?.canonical?.(original)??original;
    if(original!==canonical){
      const shared=describeHat(canonical,direction);
      return shared?{...shared,id:original}:null;
    }
    const cfg=describeSourceHat(id,direction);
    if(!cfg)return cfg;
    // These rows already include their actual PNG/crop dimensions and contact
    // placement. Applying the old registration again would move them twice.
    if(validDirectionHat(cfg))return cfg;
    // Preserve r10's vehicle art, direction banks, locomotion and rider hiding.
    if(motionFor(cfg.id)==='ride')return {...cfg,attachmentRole:'vehicle',showBody:false,showFoot:false,hideRider:true};
    const role=/^1018[6-8]$/.test(cfg.id)?'costume':ATTACHMENT_ROLES[cfg.id]||'effect';
    if(role==='cabin'){
      // Original 225x313 balloon: split the same preserved image at the basket
      // front lip. An independent cabin slot puts the box between these layers.
      const width=110,height=width*313/225,left=26.5-width*112/225,top=43-width*267/225;
      return {...cfg,attachmentRole:role,width,height,left,top,scale:1,
        imageFrame:{sourceWidth:225,sourceHeight:313,width:225,height:313,view:'static-front'},
        cabinAttachment:{strategy:'basket',space:'normalized-image',
          backClip:[[0,0],[1,0],[1,267/313],[0,267/313]],
          frontClip:[[0,267/313],[1,267/313],[1,1],[0,1]],
          slot:{source:[112,267],target:[26.5,43],sourceSpace:'image-pixels'},
          bodyTransform:{translate:[0,0],scale:1},fit:'rigid'}};
    }
    const registration=HEAD_REGISTRATIONS[cfg.id];
    if(role!=='head'||!registration)return {...cfg,attachmentRole:role};
    const parsed=Number(direction),dir=(((Number.isFinite(parsed)?Math.trunc(parsed):0)%8)+8)%8;
    const row=registration.views[dir],key=cfg.src+(cfg.frame?':'+cfg.frame.x+':'+cfg.frame.y:'');
    const image=HEAD_IMAGES[key];
    if(!row||!image)return {...cfg,attachmentRole:'effect'};
    const [width,top,left,height,sourceX,sourceY,targetX,targetY]=row;
    const staticFront=cfg.view==='static-front'||(cfg.id!=='scarfw'&&!PACK_IDS.has(cfg.id)&&!DIRECTIONAL[cfg.id]);
    // The source n95 back cell is a duplicate of the front. The two rear
    // diagonals are empty, and the supplied client's back view is bare too.
    const behind=cfg.id==='n95'&&dir===4;
    return {...cfg,...(behind?{underBody:true}:{}),attachmentRole:'head',width,top,left,height,seatFit:true,
      seatModel:'pixel-contact-native-frame-v3',seatStrategy:registration.strategy,
      // A narrow side opening may need to turn about the cheek without stretching.
      headAttachment:{strategy:registration.strategy,lidMode:registration.lidMode,fit:registration.rigidViews?.includes(dir)?'rigid':registration.fit},
      imageFrame:{sourceWidth:image[0],sourceHeight:image[1],width:image[2],height:image[3],
        ...(cfg.frame?{crop:{x:cfg.frame.x,y:cfg.frame.y,width:cfg.frame.width,height:cfg.frame.height}}:{}),
        view:staticFront?'static-front':PACK_IDS.has(cfg.id)?'source-direction':'reconstructed-direction'},
      headAnchor:{space:'frame-pixels-before-mirror',source:[sourceX,sourceY],target:[targetX,targetY],
        sheetSource:[sourceX+(cfg.frame?.x||0),sourceY+(cfg.frame?.y||0)],
        kind:'measured-image-contact',placementAlreadyApplied:true}};
  }

  // The face, art and foot must be resized together about the original foot.
  // Margins are in the local, unscaled pixels of each photo, not the viewport.
  function portraitScale(cfg,halfWidth,above,maximum,axis=25,base=68) {
    const left=Math.min(0,cfg.left),right=Math.max(53,cfg.left+cfg.width);
    return Math.min(maximum,above/(base-Math.min(0,cfg.top)),
      halfWidth/Math.max(axis-left,right-axis));
  }
  function fitPhoto(sprite,cfg) {
    if(cfg?.attachmentRole!=='head'||!cfg.seatFit){
      if(sprite.style?.getPropertyValue?.('--wear-photo-scale'))sprite.style.removeProperty('--wear-photo-scale');
      return;
    }
    let fit;
    if(sprite.id==='bpAvatar')fit=portraitScale(cfg,77,133,1.25);
    else if(sprite.id==='appearancePortraitAvatar')fit=portraitScale(cfg,33,53,.72,27.5);
    else if(sprite.classList?.contains?.('social-card-avatar'))fit=portraitScale(cfg,79,126,1.7);
    else if(sprite.classList?.contains?.('oath-avatar'))fit=portraitScale(cfg,45,78,1.1);
    if(fit)sprite.style?.setProperty?.('--wear-photo-scale',String(fit));
  }

  // The preserved eight-view artwork is flattened. Apply one of the local
  // finishes to that layer only; never use a profile string as a CSS rule.
  const finishes=Object.freeze({factory:'',amber:'sepia(1) saturate(3.1) hue-rotate(343deg)',
    mint:'sepia(1) saturate(2.6) hue-rotate(98deg)',aqua:'sepia(1) saturate(3.2) hue-rotate(155deg)',
    berry:'sepia(1) saturate(3.6) hue-rotate(277deg)',violet:'sepia(1) saturate(3) hue-rotate(218deg)',
    steel:'grayscale(1) brightness(1.12)'});
  const paintFilter=key=>typeof key==='string'&&Object.hasOwn(finishes,key)?finishes[key]:'';
  function vehiclePaint(row){
    const mark=Array.isArray(row)&&row.find((s,i)=>i>=2&&typeof s==='string'&&s.startsWith('car-paint-v1:'));
    const key=mark&&mark.slice(13);
    return paintFilter(key)?key:'factory';
  }
  const ownPaint=id=>vehiclePaint(profile()?.inventory?.transports?.find?.(row=>Array.isArray(row)&&String(row[0])===id));
  function carPreview(id,direction,paint,doc,width=290,height=168){
    const cfg=describeHat(id,direction);
    if(cfg?.attachmentRole!=='vehicle')return null;
    const src=new URL(cfg.src,document.baseURI).href,f=cfg.frame;
    const view=doc.createElement(f?'span':'img');
    if(f){
      const k=Math.min(width/f.width,height/f.height,2.6);
      Object.assign(view.style,frameStyle({...cfg,src},k*f.width,k*f.height));
    }else{
      view.src=src;view.alt='';view.style.width=Math.min(cfg.width*2.4,width)+'px';
      view.style.maxHeight=height+'px';view.style.objectFit='contain';
      if(cfg.mirror)view.style.transform='scaleX(-1)';
    }
    view.style.filter=paintFilter(paint);
    return view;
  }

  function applyHat(sprite, id, direction = 0, paint) {
    if (typeof sprite === 'string') sprite = $(sprite);
    if (!sprite) return null;
    const layer = sprite.querySelector('.wearBox');
    if (!layer) return null;
    // Cards inside embedded games share the inventory renderer. Resolve
    // the local asset in the host before either an image or an atlas loads.
    const art = describeHat(id, direction);
    const cfg = art && sprite.ownerDocument && sprite.ownerDocument !== document ?
      {...art, src:new URL(art.src, document.baseURI).href} : art;
    fitPhoto(sprite,cfg);
    if(paint==null&&cfg?.attachmentRole==='vehicle'&&(['move','bpAvatar','appearancePortraitAvatar'].includes(sprite.id)||sprite.classList?.contains?.('garage-avatar-copy')))paint=ownPaint(cfg.id);
    layer.style.filter=cfg?.id==='10273'?purpleTint:cfg?.attachmentRole==='vehicle'?paintFilter(paint):'';
    if(cfg?.id==='10273')sprite.dataset.purpleWhistle='1';else delete sprite.dataset.purpleWhistle;
    if(cfg?.attachmentRole){sprite.dataset.attachmentRole=cfg.attachmentRole;layer.dataset.attachmentRole=cfg.attachmentRole;}
    else{delete sprite.dataset.attachmentRole;delete layer.dataset.attachmentRole;}
    if(cfg?.attachmentRole==='effect'&&['10181','10111','meiying_b','10190','10273'].includes(cfg.id))sprite.dataset.phantom='1';
    else delete sprite.dataset.phantom;
    if(cfg?.id==='10080')sprite.dataset.cloak='1';
    else delete sprite.dataset.cloak;
    sprite.dataset.locomotion = motionFor(id);
    if(cfg?.vehicleDirection)layer.dataset.vehicleDirection=cfg.vehicleDirection;else delete layer.dataset.vehicleDirection;
    if(cfg?.hideRider)sprite.dataset.riderHidden='true';else delete sprite.dataset.riderHidden;
    const foot = sprite.querySelector('.foot'), body = sprite.querySelector('.box'), top = sprite.querySelector('.moveTop'), bottom = sprite.querySelector('.moveBottom');
    // Restore only styles this source package previously owned. Existing native
    // body vectors, protected hat seats, and animation banks remain untouched.
    if(sprite.dataset?.sourcePackUnder&&!cfg?.underBody){if(body)body.style.zIndex=sprite.dataset.sourcePackBodyZ||'';delete sprite.dataset.sourcePackUnder;delete sprite.dataset.sourcePackBodyZ;}
    if(sprite.dataset?.sourcePackSink&&cfg?.sourceSink==null){if(top)top.style.top=sprite.dataset.sourcePackTop||'';delete sprite.dataset.sourcePackSink;delete sprite.dataset.sourcePackTop;}
    if(sprite.dataset?.sourcePackFloat&&!cfg?.sourceFloat){top?.classList.remove('spaceFloat');bottom?.classList.remove('spfFix');delete sprite.dataset.sourcePackFloat;}
    const sceneHatMotion = cfg?.hatMotion && (sprite.id === 'move' || sprite.id === 'bpAvatar' || sprite.classList?.contains?.('remote-avatar')) ? cfg.hatMotion : null;
    if (sprite.dataset?.nativeSceneHat && sprite.dataset.nativeSceneHat !== sceneHatMotion) {
      const wasSpace = sprite.dataset.nativeSceneHat === 'space-nw';
      top?.classList.remove(wasSpace?'spaceFloat':'diveFloat');bottom?.classList.remove(wasSpace?'spfFix':'dfFix');
      if(body)body.style.zIndex=sprite.dataset.sceneHatBodyZIndex||'';
      delete sprite.dataset.nativeSceneHat;delete sprite.dataset.sceneHatBodyZIndex;
    }
    const swimMotion = cfg?.swimFloat === true;
    if (swimMotion) {
      if (!sprite.dataset.nativeSwim) sprite.dataset.swimBodyZIndex = body?.style.zIndex || '';
      sprite.dataset.nativeSwim = 'nw';
      if (body) body.style.zIndex = '4';
    } else if (sprite.dataset?.nativeSwim === 'nw') {
      if (body) body.style.zIndex = sprite.dataset.swimBodyZIndex || '';
      delete sprite.dataset.nativeSwim; delete sprite.dataset.swimBodyZIndex;
    }
    const teaMotion = cfg?.transportMotion === 'teacup-nw' &&
      (sprite.id === 'move' || sprite.id === 'bpAvatar' || sprite.classList?.contains?.('remote-avatar'));
    if (teaMotion) {
      sprite.dataset.nativeTransport = cfg.transportMotion;
      top?.classList.add('diveFloat'); bottom?.classList.add('dfFix');
    } else if (sprite.dataset?.nativeTransport === 'teacup-nw') {
      top?.classList.remove('diveFloat'); bottom?.classList.remove('dfFix');
      delete sprite.dataset.nativeTransport;
    }
    if (sceneHatMotion) {
      if(!sprite.dataset.nativeSceneHat)sprite.dataset.sceneHatBodyZIndex=body?.style.zIndex||'';
      sprite.dataset.nativeSceneHat=sceneHatMotion;
      const isSpace=sceneHatMotion==='space-nw';
      top?.classList.add(isSpace?'spaceFloat':'diveFloat');bottom?.classList.add(isSpace?'spfFix':'dfFix');
      if(body)body.style.zIndex='3';
    }
    if(cfg?.underBody){if(!sprite.dataset.sourcePackUnder)sprite.dataset.sourcePackBodyZ=body?.style.zIndex||'';sprite.dataset.sourcePackUnder='1';if(body)body.style.zIndex='4';}
    if(cfg?.sourceSink!=null){if(!sprite.dataset.sourcePackSink)sprite.dataset.sourcePackTop=top?.style.top||'';sprite.dataset.sourcePackSink='1';if(top)top.style.top=cfg.sourceSink+'px';}
    if(cfg?.sourceFloat){sprite.dataset.sourcePackFloat='1';top?.classList.add('spaceFloat');bottom?.classList.add('spfFix');}
    if (foot) foot.style.display = cfg?.showFoot === false ? 'none' : '';
    if (body) body.style.visibility = cfg?.showBody === false ? 'hidden' : '';
    if (top) top.style.paddingBottom = cfg?.paddingBottom &&
      (cfg.transportMotion !== 'teacup-nw' || teaMotion) ? cfg.paddingBottom + 'px' : '';
    if (!cfg) {
      // Keep the original invisible default image on a fresh, empty backpack.
      if (layer.dataset.localHat) { layer.replaceChildren(); layer.removeAttribute('style'); delete layer.dataset.localHat; }
      return null;
    }
    const changingHat = cfg.attachmentRole === 'head' && layer.dataset.localHat !== cfg.id &&
      (ATTACHMENT_ROLES[layer.dataset.localHat] === 'head'||layer.dataset.localHat==='10028'||layer.dataset.localHat==='10035'||Object.hasOwn(eventHats,layer.dataset.localHat));
    layer.dataset.localHat = cfg.id;
    Object.assign(layer.style, {width:cfg.width + 'px', height:cfg.height ? cfg.height + 'px' : 'auto',
      marginTop:cfg.top + 'px', marginLeft:cfg.left + 'px', backgroundImage:'none',
      transform:'scale(' + cfg.scale + ')', zIndex:swimMotion||cfg.underBody?'3':'4'});
    if(cfg.frame){let frame=layer.querySelector('.crystal-hat-frame');if(!frame){frame=document.createElement('span');frame.className='crystal-hat-frame';frame.setAttribute('aria-hidden','true');layer.replaceChildren(frame);}Object.assign(frame.style,frameStyle(cfg,cfg.width,cfg.height));return cfg;}
    if(layer.querySelector('.crystal-hat-frame'))layer.replaceChildren();
    let img = layer.querySelector('img');
    // Browsers keep painting the last src while the replacement decodes.
    // Never stretch that old hat over the new one's opening during a swap.
    if (!img || changingHat) { img = document.createElement('img'); layer.replaceChildren(img); }
    if (img.getAttribute('src') !== cfg.src) img.src = cfg.src;
    img.classList?.toggle?.('swimFloat',swimMotion);
    img.alt = '';
    Object.assign(img.style, {width:'100%', height:cfg.crop ? cfg.height + 'px' : 'auto',
      display:'block', margin:'0', maxWidth:'none', objectFit:cfg.crop ? 'cover' : 'unset',
      clipPath:cfg.rearFrom?'inset(0 0 '+(100-100*cfg.rearFrom)+'% 0)':'',
      objectPosition:cfg.crop ? '0% 0%' : '', transform:cfg.mirror ? 'scaleX(-1)' : cfg.transportMotion === 'teacup-nw' || cfg.id === 'f6' || cfg.id === '40004' ? 'none' : ''});
    return cfg;
  }

  const islandNotes=new Map([
    ['12073','拯救恐龙蛋，每拍驱赶范围由 3×3 扩大到 5×5。'],
    ['12074','丛林捕鸟，多一次撒谷机会。'],
    ['12075','丛林鼻涕龙，粘液也覆盖左右相邻格。'],
    ['12076','果实大丰收，额外移动 4 步。'],
    ['12079','恐龙岛游戏获得，银行可兑换盒币。'],
    ['12080','恐龙岛游戏获得，银行可兑换盒币。'],
    ['12082','丛林捕鸟成功获得，复活翼龙的伙伴。'],
    ['12114','在恐龙丛林赶走飞虫，拯救恐龙蛋。'],
    ['12077','在巨石阵配制，用来复活翼龙。'],
    ['12078','在巨石阵配制，用来复活渡渡鸟。'],
    ['12081','在海滩赶海获得，复活渡渡鸟或陆行鲸。'],
    ['12083','闯过海滩的灯塔，用来复活霸王龙。'],
    ['12084','复活翼龙获得，集齐十片去海滩开宝箱。'],
    ['12085','复活渡渡鸟获得，集齐十片去海滩开宝箱。'],
    ['12086','复活霸王龙获得，集齐十片去海滩开宝箱。'],
    ['12087','复活猛犸象获得，集齐十片去海滩开宝箱。'],
    ['12088','复活梁龙获得，集齐十片去海滩开宝箱。'],
    ['12089','复活雕齿兽获得，集齐十片去海滩开宝箱。'],
    ['12090','复活剑龙获得，集齐十片去海滩开宝箱。'],
    ['12091','复活欧巴宾海蝎获得，集齐十片去海滩开宝箱。'],
    ['12092','复活甲龙获得，集齐十片去海滩开宝箱。'],
    ['12093','复活陆行鲸获得，集齐十片去海滩开宝箱。'],
    ['12094','在海滩赶海获得，用来复活霸王龙。'],
    ['12096','在海滩赶海获得，复活猛犸象或甲龙。'],
    ['12097','闯过海滩的灯塔，用来复活猛犸象。'],
    ['12098','海滩赶海获得，你来划我来砸里命中多打一点。'],
    ['12099','冰淇淋雪山挖宝满100分获得，你来划我来砸中保护木筏。'],
    ['12100','路易88专卖，你来划我来砸中溅射相邻水道。'],
    ['12103','蚂蚁商城或路易88有售。恐龙丛林的食人花最爱吃。'],
    ['12104','蚂蚁商城或路易88有售。去土著部落换麻瓜。'],
    ['12105','喂食人花获得，配仙菇复活雕齿兽。'],
    ['12106','小土著送的回礼，配仙菇复活梁龙。'],
    ['12107','龙嘴采摘。复活梁龙、雕齿兽要用，本地陆行鲸配方也需一朵。不能转让。'],
    ['12125','戴阵营帽去火焰山、土鱼沟、恐龙岛或巨蚊洞，命中巨蚊兽并在场获胜。'],
    ['12126','17:00–19:00 戴绿色小卫士去绿洲，找 MOMO 算术战胜风沙怪。也可卖给七大大。'],
    ['12127','在哒哒号点绿色摇杆鸣笛，合力击退章鱼。满包可到海滩宝箱补领。'],
    ['12110','接剑龙任务后击败巨蚊兽。点残骸领取，也可回巨石阵补领。'],
    ['12111','接欧巴宾海蝎任务后击败巨蚊兽。点残骸领取，也可回巨石阵补领。']
  ]);
  const stackIcons=new Map([
    ...Array.from(islandNotes.keys(),id=>[id,'UI/item/'+id+'.svg']),
    ...['qingteng','bianbiandou','feather','libao','mumilongguo','mamahayu','xiaolibocai',
      'tudou','fengmi','huoji','shuicong'].map(id=>[id,'canvas/alchemy/assets/items/'+id+'.png']),
    ...['shuicong','huoji','fengmi','tudou'].map((id,i)=>[String(12055+i),'canvas/alchemy/assets/items/'+id+'.png']),
    ['12108','life/yard/fruit.svg'],['12139','life/yard/honey.svg'],
    ...['yellowStar','12151','12124','12067','16025','12102','12137','16029','16024','12121','16012','16023','12044','12052','16006','16007','16008','16009','16016','16017','16018','16019','12040','16013','16014'].map(id=>[id,'UI/item/'+id+'.svg']),
    ...['xiaolibocai','mamahayu','mumilongguo'].map((id,i)=>[String(12041+i),'canvas/alchemy/assets/items/'+id+'.png']),
    ['12053','UI/item/charge-card.svg'],['sparkler','UI/item/magic-sparkler.svg'],['mushroom','UI/item/magic-invisible.svg'],
    ['16010','UI/item/magic-camera.svg'],
    ['16044','UI/item/magic-tangyuan.svg'],['16050','UI/item/magic-ingot.svg'],['16051','UI/item/magic-porridge.svg'],
    ['16052','UI/item/magic-snowball.svg'],['16053','UI/item/magic-snowman.svg'],['16054','UI/item/magic-lantern.svg'],
    ['scepter','UI/item/magic-scepter.svg'],['partyBomb','UI/item/magic-pop.svg'],['bananaPop','UI/item/bananaPop.svg'],
    ['princessWand','UI/item/magic-princess.svg'],['chargeOrb','UI/item/magic-charge.svg'],
    ['spotlight','UI/item/spotlight.svg'],['bubblegum','UI/item/bubblegum.svg'],['waterball','UI/item/waterball.png']
  ]);
  const magicIds=new Set(['qingteng','waterball','bianbiandou','feather','bubblegum','spotlight','sparkler','libao','mushroom','scepter','partyBomb','bananaPop','princessWand','chargeOrb','16010','16044','16050','16051','16052','16053','16054']);
  const growthNotes=new Map([
    ['12052','议事厅打印的盒子身份证。仅供本人查看。'],
    ...['水','火','风','土'].map((n,i)=>[String(16016+i),n+'像成长剂 · 给盒龄不足 16 岁的盒子补充 5 小时盒龄。']),
    ...['12055','12056','12057','12058','shuicong','huoji','fengmi','tudou'].map(id=>[id,'梦乡黑洞捕捉，魔法树屋合成成长剂，或到咖啡馆二楼的食品收购机出售。'])
  ]);
  const pearlNotes=new Map([
    ...['12041','12042','12043','xiaolibocai','mamahayu','mumilongguo'].map(id=>[id,'城西咖啡馆抱抱兔需要，三样各一份换珊瑚。']),
    ['12040','咖啡馆抱抱兔送的，用来打开土鱼沟鱼头骨的贝壳。'],
    ['16013','银河七号本轮采矿时间用完时，可补充一半体力，继续采矿 100 秒。'],
    ['16014','银河七号本轮采矿时间用完时，可补充全部体力，继续采矿 200 秒。']
  ]);
  const battleIds=new Set(['fireball','icebomb','huoluoluo','dongdongguo']);
  const battleItem=id=>id==='12113'?'icebomb':id==='12112'?'fireball':id;
  const galaxyPics=['head_top_small.9ccb8c74.png','pipe_small.4d2bdcbf.png','head_bottom_small.3e650d41.png',
    'leg3_small.30676970.png','leg2_small.3e2e2fbd.png','leg1_small.4636ebe8.png'];
  const gearTabs=[['all','全部'],['vip','密使'],['normal','普通']];
  // E1 30:17–30:39: the labels belong to the current leaf; the painted
  // hat filters must not be reused on tools, medicine or farm materials.
  const pages={
    caps:['盒帽',gearTabs],transports:['交通工具',gearTabs],
    items:['道具',[['all','全部'],['magic','魔法'],['ordinary','普通']]],
    farm:['农场道具',[['seeds','种子'],['produce','收获物'],['tools','道具'],['reagents','合成剂']]],
    garage:['赛车道具',[['equipment','道具'],['paint','装饰']]],
    spirits:['精灵道具',[['medicine','药品'],['eggs','普通']]],
    materials:['材料',[['home','小家'],['citizen','公民'],['car','小车'],['gems','宝石']]]
  };
  const stockPages=new Set(['seeds','produce','tools','reagents','equipment','paint','medicine','eggs','home']);
  // Stock can arrive after the book opens, including for players without
  // a hatched pet. This is a focus request, never a use-item action.
  let pendingMedicine=null;
  function locateMedicine(id){
    if(!initialized||!inventoryVisible())return false;
    const index=Object.keys(pages).indexOf('spirits');
    chooseCategory('spirits',document.querySelectorAll('#bpType li')[index]);
    pendingMedicine={id,account:profile().account};
    if(window.BoxBackpack?.stock)stockChanged();
    return true;
  }
  function stockChanged(){
    if(!initialized||!stockPages.has(filter)||!inventoryVisible())return;
    previewToken++;refresh();
    if(!pendingMedicine||!window.BoxBackpack?.stock||filter!=='medicine')return;
    const {id,account}=pendingMedicine;pendingMedicine=null;
    const i=rows().findIndex(row=>row.id===id);
    if(account===profile().account&&i>=0&&i<20&&$('#bpList').children[i])markFound($('#bpList').children[i],id);
  }
  const fieldNotes=new Map([
    ['71000008','翻找中央车站的垃圾箱或盒子书屋的书桌，可打造黑墨水。'],
    ['71000014','中央车站 · 给小狗挠痒痒，可用于打造盒帽。'],
    ['71000017','修理中央车站的垃圾箱或花生星球的太空车，可打造盒帽。'],
    ['71000013','清理中央车站的垃圾箱或妞妞小庄的南瓜屋，可打造盒帽。'],
    ['71000012','中央车站 · 点小狗，选「逗一下」。'],
    ['71000016','中央车站 · 点垃圾箱，选「查看」。也可查看梦乡的银币或魔法树屋的旧书。'],
    ['71000019','中央车站 · 点垃圾箱或小狗，选「涂鸦」。'],
    ['71000009','观赏妞妞小庄的彩色气球或歌舞城的红珊瑚，可打造红兔兔。'],
    ['71000010','到 BOX 乐园的游戏大棚玩投篮机，或在歌舞城点架子鼓选「娱乐」。'],
    ['71000011','修剪干巴巴湿地的野花或吐哈拉沙漠的仙人掌，可打造盒帽。'],
    ['71000015','采摘干巴巴湿地的野花或吐哈拉沙漠的仙人掌，可打造红兔兔和防毒面具。'],
    ['71000018','向干巴巴湿地的漂流瓶祈祷。'],
    ['71000020','研究吐哈拉沙漠的金字塔石像或干巴巴湿地的漂流瓶。'],
    ['71000022','祝福游戏大棚的布月亮或干巴巴湿地的漂流瓶。'],
    ['71000021','给中央车站的小狗或干巴巴湿地的漂流瓶提问。'],
    ['71000023','盒子职业 → 足球小将 · 颠球、停球。'],
    ['71000024','盒子职业 → 足球小将 · 颠球、停球。'],
    ['71000025','足球小将学完停球，或向戴探戈12的伙伴学球。'],
    ['71000026','盒子职业 → 足球小将 · 学完停球或传球。'],
    ['71000027','足球小将学完任意球，或向戴巴萨队服的伙伴学球。'],
    ['71000028','盒子职业 → 足球小将 · 学完任意球。'],
    ['71000029','向戴飞火流星的伙伴学球，或完成公民任务「玩转跳蚤市场」。'],
    ['71000035','新春广场「欢乐闹新年」→ 过腊八喽第 1、2、3 步。'],
    ['71000036','新春广场「欢乐闹新年」→ 准备过大年第 1、3、4 步。'],
    ['71000037','新春广场「欢乐闹新年」→ 合家欢乐第 1、3、4 步。'],
    ['71000038','新春广场「欢乐闹新年」→ 正月闹新春第 1、3、4 步。'],
    ['71000039','新春广场「欢乐闹新年」→ 喜闹元宵第 1、3、4 步。'],
    ['71000040','向同场戴小小鞭炮或福气小棉袄的伙伴拜年。'],
    ['71000041','向同场戴红鲤鱼或福气小棉袄的伙伴拜年。'],
    ['71000042','向同场戴小小财神或福气小棉袄的伙伴拜年。'],
    ['71000043','向同场戴旺福小蛇或福气小棉袄的伙伴拜年。'],
    ['71000044','向同场戴炫彩荷花灯或福气小棉袄的伙伴拜年。'],
    ['71000034','向戴小帮工或小小厨师帽的伙伴学厨。'],
    ['71000030','妙手小厨师第 1、2 步：为何要吃饭、营养从哪里来。'],
    ['71000031','妙手小厨师第 3、4 步：调味罐的秘密、小小面包房。'],
    ['71000032','妙手小厨师第 6、7 步：芝麻香油、凉菜拼盘。'],
    ['71000033','妙手小厨师第 8、9 步：认识鲫鱼、小厨师开餐啦。']
  ]);
  function materialPage(id){
    if(/^710000(?:0[89]|[1-3][0-9]|4[0-4])$/.test(id))return 'citizen';
    if(/^430000(?:5[1-9]|6\d|70)$/.test(id))return 'car';
    return '';
  }
  function rows() {
    if(stockPages.has(filter)){
      const stock=window.BoxBackpack?.stock,source=stock?.[filter];
      return Array.isArray(source)?source.filter(row=>row?.id&&Number.isSafeInteger(row.count)&&row.count>0)
        .map(row=>({...row,kind:'stock',page:filter,stock})):[];
    }
    const inventory = profile().inventory || {};
    const kind=category==='materials'?(filter==='gems'?'gems':'items'):category;
    const source = Array.isArray(inventory[kind]) ? inventory[kind] : [];
    // Each server row is one owned object. Hat row[2] is legacy metadata,
    // not a quantity; mining rewards can contain repeated mineral rows.
    const grouped = new Map();
    source.filter(Array.isArray).forEach(value => {
      const id=kind==='items'?battleItem(String(value[1]||'')):String(value[0]||'');
      if(!id)return;
      if(kind==='items'){
        if((/^1600[6-9]$/.test(id)||['yellowStar','12067','12102','12137','16012','16023','16029','12139','12108'].includes(id))&&value[3]!==undefined&&
            (!Number.isSafeInteger(value[3])||value[3]<1||value[3]>1000000))return;
        if(materialPage(id)!==(category==='materials'?filter:''))return;
        if(filter==='magic'&&!magicIds.has(id)||filter==='ordinary'&&magicIds.has(id))return;
      }
      const item={id,name:String(value[kind==='items'?0:1]||id),kind};
      if(kind==='caps'&&id==='10080'){
        item.description='密使专属 · 来无影，去无踪！';
        if(value[4]==='envoy-cloak-v1'&&Number.isSafeInteger(value[3])){
          item.rentedUntil=value[3];item.cloak=true;
        }
      }
      if(kind==='caps'&&id==='10318'){
        item.name='小帮工';
        item.description=window.BoxVideoWear?.description?.(id)||'厨房里的小帮工，还要加油啊。';
      }
      if(kind==='caps'&&['10181','10111','meiying_b','10190','10273'].includes(id)){
        item.phantom=true;item.description='召唤魅影后，可从地图直飞恐龙岛。';
        if(id==='10181'&&value[4]==='phantom-book-v1'&&Number.isSafeInteger(value[3]))item.rentedUntil=value[3];
        if((id==='10190'&&value[4]==='envoy-whistle-v1'||id==='10273'&&value[4]==='envoy-purple-v1')&&Number.isSafeInteger(value[3])){
          item.rentedUntil=value[3];item.envoyRide=true;
          item.description=id==='10273'?'密使专属，召唤紫色魅影后可直飞恐龙岛。':'密使专属，召唤魅影后可直飞恐龙岛。';
        }
      }
      if(kind==='caps'&&/^1026[01]$/.test(id)&&value[4]==='garage-hero-v1'&&Number.isSafeInteger(value[3])){
        item.rentedUntil=value[3];item.racer=true;
      }
      if(kind==='caps'&&id==='10122'&&value[4]==='memory-loan-v1'&&Number.isSafeInteger(value[3])){
        item.rentedUntil=value[3];item.memory=true;
      }
      if(kind==='caps'&&/^1019[34]$/.test(id)&&value[4]==='whisper-rental-v1'&&Number.isSafeInteger(value[3])){
        item.rentedUntil=value[3];item.whisper=true;
      }
      if(kind==='caps'&&/^1018[6-8]$/.test(id)&&value[4]==='track-rental-v1'&&Number.isSafeInteger(value[3])){
        item.rentedUntil=value[3];item.knight=true;
      }
      if (kind==='caps' && value[4]==='quay-rental-v1' && Number.isSafeInteger(value[3])) item.rentedUntil=value[3];
      if(kind==='items'&&/^120(?:4[5-9]|5[01])$/.test(id))item.description='绿洲打风沙怪获得，可卖给火焰山的七大大（每件 12 盒币）。';
      if(kind==='items'&&/^1600[6-9]$/.test(id))item.description='在游戏大棚的抓娃娃机获得。可以拿到跳蚤市场摆摊。';
      if(kind==='items'&&fieldNotes.has(id))item.description=fieldNotes.get(id);
      if(kind==='items'&&islandNotes.has(id))item.description=islandNotes.get(id);
      if(kind==='items'&&growthNotes.has(id))item.description=growthNotes.get(id);
      if(kind==='items'&&pearlNotes.has(id))item.description=pearlNotes.get(id);
      if(kind==='items'&&id==='16029')item.description='打开蜂王卡，选一件礼物。小家蜂巢或盒子广场的蜂王处可兑换。';
      if(kind==='items'&&id==='12151')item.description='梦境解除魔咒 · 集齐 5 颗留给菠菜，或卖给火焰山的七大大，每颗 200 盒币。';
      if(kind==='items'&&id==='12139')item.description='戴小蜜蜂帽给朋友家的小花授粉获得。1 罐蜂蜜可换 1 张蜂王卡。';
      if(kind==='items'&&id==='12108')item.description='请朋友给自家小花授粉，再摘果实。2 颗果实可换 1 张蜂王卡。';
      if(kind==='items'&&id==='16025')item.description='敌方能量中心圈油获得。可以回本队营地加油，或到火焰山卖给七大大，每桶 10 盒币。';
      if(kind==='items'&&id==='yellowStar')item.description='巴拉布城东和妞妞小庄的星星雨。去盒子广场兑换盒帽，每顶 100 颗。';
      if(kind==='caps'&&id==='10371')item.description='暑期活跃星 · 点亮 30 颗星的纪念套装';
      if(kind==='caps'&&['10369','10370'].includes(id))item.description='盒子广场 · 黄星星兑换纪念帽';
      if(kind==='items'&&id==='12102')item.description='龙争虎斗 · 给本队加油获得。可去盒子广场兑换礼品，或到跳蚤市场摆摊。';
      if(kind==='items'&&id==='12137')item.description='去荣誉墙兑换记忆勋章，兑换时才扣一张。';
      if(kind==='items'&&id==='12067')item.description='昆塔会的信物。打开手册可回山洞练功、查堂花名册，令牌不会消耗。';
      if(kind==='items'&&id==='16024')item.description='进入密语行动训练营。能随身携带，多次使用不消耗。';
      if(kind==='items'&&id==='12121')item.description='打开黑色密码箱获得。可到火焰山卖给七大大，价值 10 盒币。';
      if(kind==='items'&&id==='12124')item.description='作作拍下的岩浆照片。请亲手交到巴拉布城东议事厅的市长手里。';
      if(kind==='items'&&id==='12013')item.description='地瓜的福袋。确认拆开后获得蔬菜、水果、坚果、海鲜、点心年货各一份。';
      if(kind==='items'&&/^1201[5-9]$/.test(id))item.description='新年送祝福的年货，可到火焰山卖给七大大，每份 5 盒币。';
      if(kind==='items'&&id==='16023')item.description='拆开一颗可得 1～20 盒币。城东或农舍的幽灵派对可领。';
      if(kind==='items'&&id==='16012')item.description='跑跑小红包的奖品。每个拆出 10 盒币，可在新春广场再玩。';
      if(kind==='items'&&id==='12044')item.description='魔法树屋的信物。可在各地召唤已选择的个性精灵，使用后仍然保留。';
      if(kind==='items'&&id==='drivingLicense')item.description='初级驾驶证。可驾驶商城的小车，也可以去赛车场舞台参加中级路考。';
      if(kind==='items'&&id==='12072')item.description='在赛车场通过三关路考获得。点舞台边的「小车贴士」看看中级车吧！';
      if(kind==='transports'&&/^4003[0-3]$/.test(id))item.description='赛车场 · 中级小车。需要中级驾照，没电时可到火焰山用充电卡。';
      if(kind==='items'&&id==='12053')item.description='赛车场好友帮我充电获得，可去火焰山充电。每张补充 10 小时的行驶电量。';
      if(kind==='gems'&&['12115','13','old-honey-amber'].includes(id)){
        item.id='old-honey-amber';item.name='老蜜琥珀';
        item.description='梦乡矿场的稀有矿石。路易88和银行都以每颗 2000 盒币收购，普通琥珀按另一种矿石计价。';
      }
      const existing = grouped.get(item.id);
      // The alchemy / tutorial prop is a stack, not ten identical hat records.
      const count=kind==='items' && (stackIcons.has(id)||battleIds.has(id)) && Number.isSafeInteger(value[3]) && value[3]>0 ? value[3] : 1;
      if (existing) existing.count += count;
      else grouped.set(item.id, {...item, count});
    });
    // Newest hats first (episode 2, 12:23). Never reverse the saved inventory.
    const groupedRows=[...grouped.values()];
    if(kind!=='caps'&&kind!=='transports')return groupedRows;
    return groupedRows.reverse().filter(row=>filter==='all'||(filter==='vip')===MEMBER_IDS.has(row.id));
  }

  function thumbnail(row) {
    if(row.kind==='stock')return row.image;
    if(row.kind==='items'&&battleIds.has(row.id))return 'UI/item/'+row.id+'.png';
    if(row.kind==='items'&&row.id==='12129')return 'life/oath-token.png';
    if(row.kind==='items'&&/^1202[1-6]$/.test(row.id))return 'canvas/assemble_no7/assets/'+galaxyPics[Number(row.id)-12021];
    if(row.kind==='gems'){const legacy={12039:'1',12038:'2',12028:'3',12030:'4',12031:'5',12033:'6',12032:'7',12036:'8',12037:'9',12034:'10',12029:'11',12027:'12','old-honey-amber':'13'}[row.id]||row.id;if(/^(?:[1-9]|1[0-3])$/.test(legacy))return 'canvas/dig_mine/assets/item/'+legacy+'.png';}
    if (row.kind === 'caps' && row.id === 'no7') return 'canvas/dig_mine/assets/no7.png';
    if (row.kind === 'items' && row.id === '60040001') return 'UI/item/medium-potion.svg';
    if (row.kind === 'items' && row.id === '60040005') return 'canvas/yinwei/assets/chapter-leaf-preview-v2.png';
    if (row.kind === 'items' && row.id === '71000014') return 'UI/missions/worm.svg';
    if (row.kind === 'items' && row.id === '71000008') return 'UI/missions/glass.svg';
    if (row.kind === 'items' && stackIcons.has(row.id)) return stackIcons.get(row.id);
    if(row.kind==='items'&&row.id==='12072')return 'canvas/driving_license/middle.svg';
    if (row.kind === 'items' && row.id === 'drivingLicense') return 'canvas/driving_license/assets/drivingLicense.png';
    if (row.kind === 'items') return '';
    const alias=window.BoxVideoWear?.canonical?.(row.id)??row.id;
    const packId = PACK_ALIASES[alias] || alias, pack = PACK_IDS.has(packId) && window.CAP_PACKS?.[packId];
    if (packId==='kucha') return ASSET+'wear/custom/kucha/sw.png';
    if (pack) return ASSET + 'wear/custom/' + packId + '/' + (pack.icon || pack.dirs?.[0]?.f || 's.png');
    if (row.id==='10028'||row.id==='scarfw') return ASSET+'wear/scarfw.png';
    if (Object.hasOwn(eventHats,row.id)) return eventHats[row.id].prefix+'0.svg'+(eventHats[row.id].version||'');
    if (row.id==='10080') return 'UI/avatar/10080.svg';
    if (row.id==='10035') return 'canvas/medals/10035.svg';
    if (alias==='guard') return ASSET+'wear/guard.png';
    if (alias==='bee') return 'life/yard/bee.png';
    if (row.id === 'diaochan') return ASSET + 'wear/diaochan.svg';
    if (row.id === '10119') return ASSET + 'wear/airballon.png';
    if (row.id === '40031') return ASSET+'wear/custom/shituotuo/s.png';
    if (row.id === '40034') return ASSET + 'wear/teacup.png';
    if (row.id === 'swim' || row.id === '10040') return ASSET + 'wear/swim.png';
    if (row.id === 'space' || row.id === '10007') return ASSET + 'wear/space.png';
    if (row.id === 'shark' || row.id === '10033') return ASSET + 'wear/shark.png';
    if (row.id === '40004') return ASSET + 'wear/f6.png';
    if (/^4000[5-9]$/.test(row.id)) return ASSET + 'wear/transport/' + row.id + '-v1.png';
    if (LEGACY[row.id]) return LEGACY[row.id].local ? LEGACY[row.id].src : ASSET + LEGACY[row.id].src;
    const crystal=crystalHat(row.id);if(crystal&&!crystal.frame)return crystal.src;
    return '';
  }

  // Furniture, hats and stackable props use different row formats; these
  // one-per-row quest/craft materials share only the picture, never the count.
  const materialArt = new Map();
  function registerMaterials(sheet,cols,ids){
    ids.forEach((id,slot)=>materialArt.set(id,{sheet,cols,slot}));
  }
  registerMaterials('life/episode2/craft-materials-v1.png',3,['71000017','71000011','71000013','71000015','71000009']);
  registerMaterials('UI/item/new-year.svg',3,['12013','12015','12016','12017','12018','12019']);
  registerMaterials('UI/item/field-materials.svg',2,['71000012','71000016','71000019','71000010']);
  registerMaterials('UI/item/wetland-materials.svg',2,['71000018','71000020','71000021','71000022']);
  registerMaterials('UI/item/oasis-finds.svg',4,['12045','12046','12047','12048','12049','12050','12051']);
  registerMaterials('UI/item/profession-materials.svg',4,['71000023','71000024','71000025','71000026','71000027','71000028','71000030']);
  registerMaterials('UI/item/festival-materials.svg?v=video-164',5,[
    '71000035','71000036','71000037','71000038','71000039',
    '71000040','71000041','71000042','71000043','71000044'
  ]);
  registerMaterials('UI/item/hat-skill-materials.svg',2,['71000029','71000034']);
  registerMaterials('UI/item/chef-materials.svg',2,['71000031','71000032','71000033']);
  function makePicture(row, className) {
    if(row.kind==='stock'&&(row.art||row.id==='butterflies')){
      const picture=row.art?window.BoxFarmArt?.backpackPicture?.(row.art,row.page==='seeds'):document.createElement('span');
      if(picture){
        const el=document.createElement('span');el.className=className+' inventory-field-art';
        el.setAttribute('role','img');el.setAttribute('aria-label',row.name);
        if(!row.art)picture.className='inventory-butterfly';
        el.append(picture);return el;
      }
    }
    if(row.kind==='items' && materialArt.has(row.id)){
      const {sheet,cols,slot}=materialArt.get(row.id);
      const el=document.createElement('span'),view=document.createElement('span');
      el.className=className+' inventory-atlas-picture';el.setAttribute('role','img');
      el.setAttribute('aria-label',row.name);
      const size=className==='inventory-preview-picture'?'100px':'50px';
      view.className='inventory-atlas-window';
      Object.assign(view.style,{width:size,height:size,backgroundImage:'url("'+sheet+'")',
        backgroundSize:cols*100+'% 200%',backgroundRepeat:'no-repeat',
        backgroundPosition:(slot%cols*100/(cols-1))+'% '+Math.floor(slot/cols)*100+'%'});
      el.append(view);return el;
    }
    const cfg=row.kind==='caps'||row.kind==='transports'?describeHat(row.id,0):null;
    if(cfg?.frame&&!LEGACY[row.id]?.src?.startsWith('life/episode2/craft-cap-')){const el=document.createElement('span'),view=document.createElement('span');el.className=className+' inventory-atlas-picture';el.setAttribute('role','img');el.setAttribute('aria-label',row.name);const size=className==='inventory-preview-picture'?100:row.kind==='items'||row.kind==='gems'?50:40,scale=Math.min(size/cfg.frame.width,size/cfg.frame.height);view.className='inventory-atlas-window';if(cfg.attachmentRole==='vehicle')view.style.filter=paintFilter(ownPaint(cfg.id));Object.assign(view.style,frameStyle(cfg,cfg.frame.width*scale,cfg.frame.height*scale));el.append(view);return el;}
    const src = thumbnail(row);
    const el = document.createElement(src ? 'img' : 'span');
    el.className = className;
    if(cfg?.attachmentRole==='vehicle')el.style.filter=paintFilter(ownPaint(cfg.id));
    if(cfg?.id==='10273')el.style.filter=purpleTint;
    if (src) { el.src = src; el.alt = row.name; }
    if(row.page==='paint')el.dataset.paint=row.id;
    else { el.textContent = row.name.slice(0, 2); el.setAttribute('aria-label', row.name); }
    return el;
  }

  function restorePreview() { applyHat($('#bpAvatar'), wornHat(), 0); }

  function inventoryVisible(){const bag=$('#backpackPic');return !!bag&&!bag.hidden&&(window.getComputedStyle?window.getComputedStyle(bag).display:bag.style.display)!=='none';}
  function paintWallet(value=walletService?.state){const amount=$('#inventoryCrystalBalance'),button=$('#inventoryCrystalExchange');if(!amount||!button)return;const valid=value?.status==='ready'&&value.canTrade===true&&Number.isSafeInteger(value.boxCrystals?.balance)&&value.boxCrystals.balance>=0;amount.textContent=valid?String(value.boxCrystals.balance):'—';amount.setAttribute('aria-label',valid?'盒晶余额 '+value.boxCrystals.balance:'盒晶余额待确认');button.disabled=!walletService||!profile()?.account;button.title=value?.pending?'打开兑换窗口核对上次操作；余额确认前不能交易':valid?'1000盒币兑换1盒晶':'打开兑换窗口重新读取；余额确认前不能交易';}
  function attachWallet(){const service=window.BoxCrystals;if(service===walletService)return;if(walletUnsubscribe)walletUnsubscribe();walletService=service;walletUnsubscribe=typeof service?.subscribe==='function'?service.subscribe(paintWallet):null;paintWallet();}
  function walletVisibility(){
    attachWallet();
    const visible=inventoryVisible();if(visible===walletVisible)return;
    walletVisible=visible;walletEpoch++;
    if(!visible){walletService?.close?.({owner:walletOwner});return;}
    paintWallet();void readBagWallet();
  }
  async function readBagWallet(exchange=false){
    const service=walletService,p=profile(),account=p.account,server=p.server;
    if(!service||!walletVisible||!account)return;
    const epoch=++walletEpoch;
    const isCurrent=()=>walletService===service&&walletEpoch===epoch&&walletVisible&&inventoryVisible()&&
      profile().account===account&&profile().server===server;
    // Opening while join is pending should not read with the previous room's
    // wallet scope. Never accept an old owner, account or a closed backpack.
    try{
      if(window.BoxOnline?.ensureSceneProfile)await window.BoxOnline.ensureSceneProfile({isCurrent});
      if(!isCurrent())return;
      if(exchange)service.open?.({owner:walletOwner});
      else await service.refresh?.({isCurrent});
    }catch{
      if(isCurrent()){
        const balance=$('#inventoryCrystalBalance'),button=$('#inventoryCrystalExchange');
        if(balance){balance.textContent='—';balance.setAttribute('aria-label','余额尚未确认，请重新读取');}
        if(button)button.title='场景资料尚未确认，请点击重试';
        if(exchange)window.swal?.({title:'余额尚未确认',text:'等场景连接后，再点兑换重试。',button:'知道了'});
      }
    }
  }

  let savingHat=false;
  async function saveHat(id) {
    if(savingHat)return false;savingHat=true;
    try {
      if(!options.equipHat)throw new Error('连接服务器后才能穿戴盒帽');
      const changed=await options.equipHat(String(id||'default'));
      refresh();return changed!==false;
    }catch(error){
      if(error.status===401){if(!window.BoxMobile?.navigate('/legacy/login.html'))window.top.location.replace('/legacy/login.html');return false;}
      await prompt({title:error.code==='DRIVING_LICENSE_REQUIRED'?'请先考取驾照':'穿戴失败',text:error.message||'连接服务器失败，请重试',buttons:['确定']});return false;
    }finally{savingHat=false;restorePreview();}
  }

  function prompt(config) {
    if (typeof window.swal === 'function') return window.swal(config);
    return Promise.resolve(config.buttons?.length > 1 ? window.confirm(config.text || config.title) : false);
  }

  async function inspectStock(row,token){
    const book=window.BoxBackpack;
    if(!inventoryVisible()||!book||row.stock!==book.stock)return;
    const content=document.createElement('div'),detail=document.createElement('p');
    content.className='inventory-preview';detail.textContent=row.description||'';
    content.append(makePicture(row,'inventory-preview-picture'),detail);
    const action=({home:'查看材料',equipment:row.id==='toolboxes'?'车库设备':'我的赛车',
      paint:'我的赛车',eggs:'精灵孵化箱',medicine:'精灵背包'})[row.page]||
      ({butterflies:'查看蝴蝶',magicCrystals:'种子研究所'})[row.id]||'农场仓库';
    const yes=await prompt({title:row.name,text:'拥有数量：'+row.count,content,buttons:['关闭',action]});
    if(yes&&token===previewToken&&inventoryVisible()&&row.stock===book.stock)
      book.openStock(row.page,row.id,row.stock);
  }

  async function inspect(row) {
    const token = ++previewToken;
    if(row.kind==='stock')return inspectStock(row,token);
    await ready;
    if (token !== previewToken) return;
    const cfg = row.kind==='caps'||row.kind==='transports'?describeHat(row.id, 0):null;
    const isWearable = (row.kind === 'caps' || row.kind === 'transports') && !!cfg;
    const isWorn = isWearable && wornHat() === row.id;
    // The recorded player switches between several caps without a modal (12:22–12:29).
    // This is a reversible cosmetic selection only. Never infer purchase, rental,
    // inventory consumption or vehicle switching from a thumbnail click.
    if (options.quickWear && row.kind==='caps' && isWearable && !row.rentedUntil && motionFor(row.id)!=='ride'){
      if (savingHat || !inventoryVisible() || !rows().some(value=>value.kind==='caps' && value.id===row.id)) return;
      return saveHat(isWorn ? 'default' : row.id);
    }
    if (cfg) applyHat($('#bpAvatar'), row.id, 0);
    const content = document.createElement('div');
    content.className = 'inventory-preview';
    content.append(makePicture(row, 'inventory-preview-picture'));
    const description = document.createElement('p');
    if(row.kind==='items' && magicIds.has(row.id) && !window.BoxMagic?.get(row.id)){
      const magic=window.BoxMagic || await window.BoxOnline?.loadMagic?.();
      await magic?.load?.();
      if(token!==previewToken || !inventoryVisible())return;
    }
    const prop=row.kind==='items'&&window.BoxMagic?.get(row.id);
    description.textContent = row.rentedUntil
      ? (row.cloak?'隐身斗篷 · 半透明 · ':row.racer?'赛车英雄会 · ':row.envoyRide?(row.id==='10273'?'紫色灵哨':'密使灵哨')+' · 可直飞恐龙岛 · ':row.phantom?'召唤后可从地图直飞恐龙岛 · ':row.memory?'捕捉记忆 · 荣誉墙可再次借戴 · ':row.whisper?'密语行动 · 训练营可换队 · ':row.knight?'赛车场 · 点击其他骑士出招 · ':'码头租借 · ')+new Date(row.rentedUntil).toLocaleString('zh-CN',row.phantom||row.racer||row.cloak?{hour12:false,timeZone:'Asia/Shanghai'}:{hour12:false})+(row.phantom||row.racer||row.cloak?'（北京时间）':'')+(row.racer?' 到期':' 到期归还')
      : row.description || prop?.description || window.CAP_PACKS?.[PACK_ALIASES[row.id] || row.id]?.desc || window.BoxVideoWear?.description?.(row.id) || '';
    if (description.textContent) content.append(description);
    const ring=row.kind==='items'&&row.id==='12044'&&typeof window.BoxGame?.openCrystalBall==='function';
    const island=row.kind==='items'&&islandNotes.has(row.id)&&typeof window.BoxGame?.openIsland==='function';
    const growth=row.kind==='items'&&growthNotes.has(row.id)&&typeof window.BoxGame?.openGrowth==='function';
    const pearl=row.kind==='items'&&pearlNotes.has(row.id)&&typeof window.BoxGame?.openPearls==='function';
    const card=row.kind==='items'&&row.id==='12053'&&typeof window.BoxGame?.openCharge==='function';
    const hive=row.kind==='items'&&['12139','12108','16029'].includes(row.id)&&typeof window.BoxGame?.openBeeKing==='function';
    const yellow=row.kind==='items'&&row.id==='yellowStar'&&typeof window.BoxGame?.visitStarRain==='function';
    const energy=row.kind==='items'&&['12102','16025'].includes(row.id)&&typeof window.BoxGame?.openEnergy==='function';
    const memory=row.kind==='items'&&row.id==='12137'&&typeof window.BoxGame?.openMedals==='function';
    const urgent=row.kind==='items'&&row.id==='12124'&&typeof window.BoxGame?.openMariana==='function';
    const luck=row.kind==='items'&&row.id==='12013'&&typeof window.BoxGame?.openBlessings==='function';
    const club=row.kind==='items'&&row.id==='12067'&&typeof window.BoxGame?.openKuntaClub==='function';
    const secret=row.kind==='items'&&row.id==='16024'&&typeof window.BoxGame?.openWhisper==='function';
    const candy=row.kind==='items'&&row.id==='16023'&&typeof window.BoxGame?.openCandy==='function';
    const red=row.kind==='items'&&row.id==='16012'&&typeof window.BoxGame?.openRedRun==='function';
    const text = yellow?'已收集 '+row.count+' 颗黄星星。':candy?'还有 '+row.count+' 颗，打开面板后再确认拆封。':red?'还有 '+row.count+' 个红包，打开面板后再确认拆封。':card?'还有 '+row.count+' 张卡，充电时才会扣除。':prop ? '还有 '+row.count+' 件，'+(prop.target==='camera'?'取景免费，拍照保存后才会扣除。':'选好目标后才会扣除。') : row.cloak&&isWearable?(isWorn?'要脱下这件隐身斗篷吗？':'要披上这件隐身斗篷吗？'):row.phantom&&isWearable?(isWorn?'要收起':'要召唤')+(row.id==='10273'?'紫色魅影吗？':'魅影吗？'): isWearable ? (row.kind === 'transports'
      ? (isWorn ? '要收起这个交通工具吗？' : '要使用这个交通工具吗？')
      : (isWorn ? '要卸下这顶盒帽吗？' : '要戴上这顶盒帽吗？'))
      : row.kind === 'transports' ? '交通工具预览' : row.kind === 'items' || row.kind === 'gems' ? '已放入你的背包。' : '盒帽预览';
    try {
      const yes = await prompt({title:row.name, text, content,
        buttons:urgent?['关闭','看告急信']:luck?['关闭','拆福袋']:club?['关闭','昆塔手册']:yellow?['关闭','盒帽兑换']:energy?['关闭',row.id==='16025'?'能量中心':'星星兑换']:memory?['关闭','荣誉墙']:hive?['关闭',row.id==='16029'?'选礼物':'蜂王卡']:secret?['关闭','训练营']:candy?['关闭','拆糖果']:red?['关闭','拆红包']:ring?['关闭','个性精灵']:island?['关闭','探险罗盘']:growth?['关闭',row.id==='12052'?'看身份证':row.id.startsWith('160')?'使用成长剂':'成长手册']:pearl?['关闭','找珍珠']:card?['关闭','小车充电']:prop ? ['关闭',prop.target==='camera'?'去拍照':'选择目标'] : isWearable ? ['再想想', row.cloak?(isWorn?'脱下':'披上'):row.phantom?(isWorn?'收起':'召唤'):isWorn ? '卸下' : row.kind === 'transports' ? '使用' : '戴上'] : ['关闭']});
      if(yes&&urgent&&token===previewToken&&inventoryVisible())return window.BoxGame.openMariana('bag');
      if(yes&&luck&&token===previewToken&&inventoryVisible())return window.BoxGame.openBlessings('bag');
      if(yes&&club&&token===previewToken&&inventoryVisible())return window.BoxGame.openKuntaClub();
      if(yes&&hive&&token===previewToken&&inventoryVisible())return window.BoxGame.openBeeKing(row.id);
      if(yes&&yellow&&token===previewToken&&inventoryVisible())return window.BoxGame.visitStarRain();
      if(yes&&energy&&token===previewToken&&inventoryVisible())return window.BoxGame.openEnergy(row.id);
      if(yes&&memory&&token===previewToken&&inventoryVisible())return window.BoxGame.openMedals();
      if(yes&&secret&&token===previewToken&&inventoryVisible())return window.BoxGame.openWhisper();
      if(yes&&candy&&token===previewToken&&inventoryVisible())return window.BoxGame.openCandy();
      if(yes&&red&&token===previewToken&&inventoryVisible())return window.BoxGame.openRedRun();
      if(yes&&ring&&token===previewToken&&inventoryVisible())return window.BoxGame.openCrystalBall();
      if(yes&&island&&token===previewToken&&inventoryVisible())return window.BoxGame.openIsland(row.id);
      if(yes&&growth&&token===previewToken&&inventoryVisible())return window.BoxGame.openGrowth(row.id==='12052'?'card':row.id);
      if(yes&&pearl&&token===previewToken&&inventoryVisible())return window.BoxGame.openPearls();
      if(yes&&card&&token===previewToken&&inventoryVisible())return window.BoxGame.openCharge();
      if (yes && prop && token===previewToken && inventoryVisible()) window.BoxMagic.select(row.id);
      if (yes && isWearable && token === previewToken) await saveHat(isWorn ? 'default' : row.id);
    } finally { if (token === previewToken) restorePreview(); }
  }

  function refresh(settings = {}) {
    if (!initialized) return;
    const list = $('#bpList');
    if (!list) return;
    const epoch=++generation;
    // A wallet read or late hat artwork may refresh a just-opened grid.
    // Keep the marker only while the same player's slot still has focus.
    const active=document.activeElement;
    const found=(category==='caps'||category==='items'||filter==='medicine')&&active?.parentNode===list&&inventoryVisible()&&
      active.dataset?.inventoryOwner===String(profile().account)?active.dataset.inventoryFound:null;
    const items = rows(), pages = Math.max(1, Math.ceil(items.length / 20));
    page = Math.max(1, Math.min(page, pages));
    list.replaceChildren();
    const book=window.BoxBackpack;
    const pending=!!book&&stockPages.has(filter)&&!book.stock;
    list.setAttribute('aria-busy',String(pending&&!book.stockFailed));
    if(warehouseButton)warehouseButton.hidden=filter!=='home'||!book?.stock;
    if(pending){
      const retry=book.stockFailed,n=document.createElement(retry?'button':'div');
      n.className='inventory-stock-notice';
      n.textContent=retry?'读取失败，点此重试':'正在翻找…';
      if(retry){
        n.type='button';n.onclick=e=>{e.stopPropagation();if(epoch===generation&&inventoryVisible())book.retry();};
      }else n.setAttribute('role','status');
      list.append(n);
    }
    items.slice((page - 1) * 20, page * 20).forEach((row, index) => {
      const button = document.createElement('button');
      button.type = 'button';
      const gear=row.kind==='caps'||row.kind==='transports';
      button.className = 'inventory-slot'+(gear?'':' inventory-item');
      button.style.left = (index % 4 * 79) + 'px';
      button.style.top = (Math.floor(index / 4) * 76) + 'px';
      button.title = row.name + (wornHat() === row.id && (row.kind === 'caps' || row.kind === 'transports') ? '（已穿戴）' : '');
      button.setAttribute('aria-label', button.title);
      if(gear)button.setAttribute('aria-pressed',String(wornHat()===row.id));
      button.append(makePicture(row, 'inventory-icon'));
      const count = document.createElement('span'); count.className = 'inventory-count'; count.textContent = String(row.count); button.append(count);
      const hint=row.phantom?row.description:gear?(window.BoxVideoWear?.description?.(row.id)||window.CAP_PACKS?.[PACK_ALIASES[row.id]||row.id]?.desc):
        row.description||(row.kind==='items'&&window.BoxMagic?.get?.(row.id)?.description)||'拥有数量：'+row.count;
      if(hint){
        const text=document.createElement('span');
        text.className='inventory-gear-hint'+(index%4>=2?' left':'')+(index<4?' below':'');
        const heading=document.createElement('strong');heading.textContent=row.name;
        const detail=document.createElement('span');detail.textContent=hint;
        text.append(heading,detail);text.setAttribute('role','tooltip');
        text.id='inventory-gear-hint-'+index;button.setAttribute('aria-describedby',text.id);button.append(text);
      }
      button.onclick = event => {
        event.stopPropagation();
        if(epoch===generation&&button.isConnected!==false)inspect(row);
      };
      list.append(button);
      if(found===row.id)markFound(button,found);
    });
    if ($('#bpPage')) $('#bpPage').textContent = page + '/' + pages;
    for (const [selector, disabled] of [['#bpPrePage', page === 1], ['#bpNextPage', page === pages]]) {
      const button = $(selector);
      if (!button) continue;
      button.setAttribute('aria-disabled', String(disabled));
      button.tabIndex = disabled ? -1 : 0;
    }
    if ($('#coin')) $('#coin').textContent = String(profile().coins ?? 0);
    paintWallet();
    const avatar = $('#avatar');
    if (avatar) {
      const dressed = wornHat() !== 'default';
      avatar.title = dressed ? '点击卸下盒帽' : '';
      avatar.style.cursor = dressed ? 'pointer' : '';
      avatar.tabIndex = dressed ? 0 : -1;
      if (dressed) avatar.setAttribute('role', 'button'); else avatar.removeAttribute('role');
    }
    if (settings?.preservePreview !== true) restorePreview();
  }

  function markFound(slot,id){
    slot.dataset.inventoryFound=id;
    slot.dataset.inventoryOwner=String(profile().account);
    slot.classList.add('inventory-found');
    slot.focus({preventScroll:true});
  }

  // Jump to a bag slot without wearing or consuming its contents.
  function locateHat(ids){return locateCarried('caps',ids);}
  function locateItem(id){return locateCarried('items',[id]);}
  function locateCarried(group,ids){
    if(!initialized||!inventoryVisible()||!Array.isArray(ids))return false;
    const index=Object.keys(pages).indexOf(group);
    chooseCategory(group,document.querySelectorAll('#bpType li')[index]);
    const choices=rows(),at=choices.findIndex(row=>ids.includes(row.id));
    if(at<0)return false;
    page=Math.floor(at/20)+1;refresh();
    const slot=$('#bpList').children[at%20];
    if(!slot)return false;
    markFound(slot,choices[at].id);
    return true;
  }

  function chooseCategory(value, element) {
    if(!pages[value])return;
    pendingMedicine=null;category=value;page=1;filter=pages[category][1][0][0];previewToken++;
    document.querySelectorAll('#bpType li').forEach(el=>{
      el.classList.toggle('selected',el===element);el.setAttribute('aria-pressed',String(el===element));
    });
    updateFilters();
    refresh();
  }

  function updateFilters() {
    const bag=$('#backpackPic'),labels=pages[category][1];
    bag.dataset.category=category;bag.dataset.filter=filter;
    tabs.forEach((el,i)=>{
      const [id,label]=labels[i]||['',''];
      el.hidden=!id;el.disabled=!id;el.dataset.filter=id;el.textContent=label;
      el.setAttribute('aria-label',label);el.setAttribute('aria-pressed',String(id===filter));
      el.style.left=(438+i*64)+'px';
    });
  }

  function activateWithKeyboard(el) {
    el.onkeydown = event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); el.click(); } };
  }

  function init(settings = {}) {
    options = settings;
    if (initialized) { refresh(); return api; }
    const bag = $('#backpackPic');
    if (!bag) return api;
    initialized = true;
    bag.classList.add('local-inventory');
    // The little hammer already drawn on the left cover opens the workshop.
    if(window.BoxCraft?.open){
      const hammer=document.createElement('button');
      hammer.type='button';hammer.className='inventory-craft';
      hammer.title='公民打造';hammer.setAttribute('aria-label','从背包打开公民打造');
      hammer.onclick=event=>{
        event.stopPropagation();
        window.BoxCraft.open({returnToBag:()=>{
          if(bag.style.display==='none')$('#backpack')?.click();
          chooseCategory('caps',document.querySelector('#bpType li'));
          hammer.focus();
        }});
      };
      bag.append(hammer);
    }
    const categories=Object.keys(pages);
    document.querySelectorAll('#bpType li').forEach((el,index)=>{
      const id=categories[index];if(!id)return;
      el.title=pages[id][0];el.tabIndex=0;el.setAttribute('role','button');
      el.onclick=()=>chooseCategory(id,el);
      el.classList.toggle('selected',id===category);
      el.setAttribute('aria-pressed',String(id===category));el.setAttribute('aria-label',el.title);
      activateWithKeyboard(el);
    });
    tabs=Array.from(document.querySelectorAll('#backpackPic .bag-tab'));
    while(tabs.length<4){
      const el=document.createElement('button');el.type='button';el.className='bag-tab';bag.append(el);tabs.push(el);
    }
    tabs.forEach((el,i)=>{
      el.onclick=()=>{
        const tab=pages[category][1][i];if(!tab||el.disabled)return;
        previewToken++;filter=tab[0];page=1;updateFilters();refresh();
      };
    });
    warehouseButton=document.createElement('button');warehouseButton.type='button';
    warehouseButton.className='inventory-warehouse';warehouseButton.textContent='家具仓库';warehouseButton.hidden=true;
    warehouseButton.onclick=event=>{
      event.stopPropagation();
      const book=window.BoxBackpack;
      if(!warehouseButton.hidden&&filter==='home'&&inventoryVisible()&&book?.stock)
        book.openStock('warehouse',null,book.stock);
    };
    bag.append(warehouseButton);updateFilters();
    for (const [selector, step] of [['#bpPrePage', -1], ['#bpNextPage', 1]]) {
      const el = $(selector);
      if (el) { el.onclick = () => { if (el.getAttribute('aria-disabled') === 'true') return; previewToken++; page += step; refresh(); }; el.tabIndex = 0; el.setAttribute('role', 'button'); el.setAttribute('aria-label', step < 0 ? '上一页' : '下一页'); activateWithKeyboard(el); }
    }
    $('#backpack')?.addEventListener('click', () => queueMicrotask(()=>{refresh();walletVisibility();}));
    const avatar = $('#avatar');
    if (avatar) {
      avatar.onclick = async () => {
        if (wornHat() === 'default') return;
        const yes = await prompt({title:'系统提示', text:'确定要卸下盒帽吗？', buttons:['再想想', '卸下']});
        if (yes) await saveHat('default');
      };
      activateWithKeyboard(avatar);
    }
    const atm = document.createElement('button');
    atm.type = 'button'; atm.id = 'inventoryAtm'; atm.title = 'ATM提款'; atm.setAttribute('aria-label', 'ATM提款');
    atm.onclick = event => { event.stopPropagation(); if (options.openFrame) options.openFrame('canvas/mall/atm/index.html', 'ATM提款'); };
    bag.append(atm);
    const crystalRow=document.createElement('div'),crystalLabel=document.createElement('span'),crystalBalance=document.createElement('span'),crystalExchange=document.createElement('button');
    crystalRow.id='inventoryCrystals';crystalLabel.className='inventory-crystal-label';crystalLabel.textContent='盒晶';crystalBalance.id='inventoryCrystalBalance';crystalBalance.textContent='—';crystalBalance.setAttribute('role','status');crystalBalance.setAttribute('aria-live','polite');crystalExchange.id='inventoryCrystalExchange';crystalExchange.type='button';crystalExchange.textContent='兑换';crystalExchange.setAttribute('aria-label','兑换盒晶');
    crystalExchange.addEventListener('click',event=>{event.stopPropagation();if(!crystalExchange.disabled&&inventoryVisible())void readBagWallet(true);});crystalRow.append(crystalLabel,crystalBalance,crystalExchange);bag.append(crystalRow);
    attachWallet();if(window.MutationObserver){walletObserver=new MutationObserver(walletVisibility);walletObserver.observe(bag,{attributes:true,attributeFilter:['style','class','hidden']});}
    window.addEventListener('box:profile',()=>{attachWallet();paintWallet();});
    window.addEventListener('pagehide',()=>{walletVisible=false;walletEpoch++;walletService?.close?.({owner:walletOwner});walletUnsubscribe?.();walletUnsubscribe=null;walletService=null;walletObserver?.disconnect();});
    window.addEventListener('pageshow',event=>{if(!event.persisted)return;attachWallet();walletObserver?.observe(bag,{attributes:true,attributeFilter:['style','class','hidden']});walletVisibility();});
    walletVisibility();
    if (!window.CAP_PACKS) {
      ready = new Promise(resolve => {
        const script = document.createElement('script');
        script.src = 'canvas/mall/cap-packs.js'; script.onload = resolve; script.onerror = resolve; document.head.append(script);
      });
    }
    api.ready = ready;
    ready.then(() => {
      refresh();
      if (options.renderHat) options.renderHat();
    });
    refresh();
    return api;
  }

  const api = {init, refresh, locateHat, locateItem, locateMedicine, stockChanged, materialPicture:(id,name)=>makePicture({id,name,kind:'items'},'inventory-icon'), portraitScale, carPreview, vehiclePaint, paintFilter, describeHat, applyHat, coversBox, motionFor, usesSpring, ready, get category() { return category; }, get page() { return page; }};
  window.BoxInventory = api;
})();
