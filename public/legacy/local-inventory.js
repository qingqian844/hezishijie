/* Independent local inventory. Layout follows bp2.png and css/style.css. */
(function () {
  'use strict';
  const ASSET = 'canvas/mall/assets/';
  const PACK_IDS = new Set(["10022","10318","10084","10114","10162","10182","aquarius","baozi","cattle","n95","snailcar","tiger","zztest","aomamabanma","beegift","blackmj","bohemao","caomei","cpkj","cpky","diaochan","falalabaozi","happy_game","konglong","kucha","liubei","meiying_b","MJ","paopaohu","paopaotun","share","shituotuo","shunv","simayi","snail_hat","sunbottle","sunflower","tent","tieniuiniu","touzi","tuzhu","xiahouyuan","xigua","zhangfeii","zhenji","zhentan007","zhihuihuapen","zhoutai","zhugeliang","10045","10106","10120","10180","10365","40006","40007","40008"]);
  // Canonical inventory IDs share source packages; no duplicate shop products.
  const PACK_ALIASES = Object.freeze({"10190":"meiying_b","10181":"meiying_b","10111":"meiying_b","10026":"kucha","10045":"snail_hat","10106":"zhihuihuapen","10120":"sunflower","10180":"baozi","10365":"aquarius","40000":"snailcar","40001":"aomamabanma","40002":"falalabaozi","40006":"zhentan007","40007":"paopaohu","40008":"tieniuiniu"});
  // Locomotion belongs to the equipped item, not its speed or whether its
  // art happens to include the box. Numeric catalog IDs and preserved source
  // aliases must agree for both the owner and every remote avatar.
  const MEMBER_IDS=new Set(['10080','zztest','10110','10190','10075','10224','paopaotun','10197','10196','10191','10192']);
  const TRANSPORT_IDS = new Set(['snailcar','40000','40001','40002','40004','f6','40005','40006','zhentan007','40007','paopaohu','40008','tieniuiniu','40009','40028','40029','40030','40031','40032','40033','40034','teacup','aomamabanma','falalabaozi']);
  const FLOAT_IDS = new Set(['10181','10111','meiying_b','10190','swim','10040','shark','10033','space','10007','no7','10020','bee','10112','ghost','soul','ice','10159','airballon','10119','smile','cloud','change','mooncake']);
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
  const VEHICLE_VIEWS = {"40005":[{"src":"40005-v1.png","width":87.277,"height":115.574,"top":-50.574,"left":-17.139,"mirror":false,"vehicleDirection":"S","frame":{"x":80,"y":53,"width":293,"height":388,"sheetWidth":1774,"sheetHeight":887},"frameClipPath":"polygon(0.000% 40.722%,0.341% 39.433%,1.024% 37.371%,2.730% 34.536%,3.413% 33.505%,5.802% 30.412%,6.485% 29.639%,8.191% 28.351%,48.464% 0.258%,49.147% 0.000%,50.853% 0.000%,92.150% 28.608%,92.491% 28.866%,93.515% 29.897%,95.563% 32.216%,97.952% 35.825%,98.635% 37.113%,98.976% 37.887%,100.000% 40.979%,100.000% 55.155%,99.659% 59.021%,96.587% 84.021%,96.246% 85.567%,95.904% 86.082%,95.222% 86.856%,93.857% 87.887%,93.174% 88.144%,51.195% 99.742%,50.171% 100.000%,47.440% 100.000%,46.416% 99.742%,6.485% 88.144%,5.461% 87.629%,5.119% 87.371%,4.437% 86.598%,3.754% 85.567%,3.413% 84.536%,3.072% 82.474%,0.000% 56.959%)"},{"src":"40005-v1.png","width":130.468,"height":104.851,"top":-39.851,"left":-38.734,"mirror":true,"vehicleDirection":"SE","frame":{"x":439,"y":64,"width":438,"height":352,"sheetWidth":1774,"sheetHeight":887},"frameClipPath":"polygon(0.000% 96.875%,0.228% 95.739%,3.881% 78.409%,4.566% 75.568%,5.251% 73.011%,5.708% 71.591%,13.242% 51.705%,13.699% 50.568%,14.612% 48.580%,16.438% 45.170%,17.580% 43.466%,20.091% 40.341%,21.689% 38.636%,23.059% 37.500%,67.808% 2.841%,68.950% 1.989%,70.320% 1.136%,73.059% 0.000%,76.027% 0.000%,99.315% 20.739%,100.000% 21.591%,100.000% 23.580%,99.315% 26.989%,92.694% 59.091%,92.009% 61.648%,91.324% 63.636%,91.096% 64.205%,90.411% 65.625%,89.726% 66.761%,88.356% 68.466%,87.671% 69.034%,52.968% 94.602%,52.055% 95.170%,51.370% 95.455%,50.228% 95.739%,34.018% 98.295%,8.447% 100.000%,2.055% 100.000%,0.913% 99.716%,0.457% 99.432%,0.228% 99.148%,0.000% 98.580%)"},{"src":"40005-v1.png","width":136.426,"height":71.191,"top":-6.191,"left":-41.713,"mirror":false,"vehicleDirection":"E","frame":{"x":887,"y":550,"width":458,"height":239,"sheetWidth":1774,"sheetHeight":887},"frameClipPath":"polygon(0.000% 42.259%,2.402% 24.268%,8.297% 1.674%,8.952% 0.418%,9.825% 0.000%,12.009% 0.000%,13.755% 0.418%,15.939% 1.255%,17.686% 2.092%,60.917% 28.870%,62.227% 29.707%,76.201% 40.586%,80.568% 44.770%,87.336% 53.138%,87.991% 53.975%,88.865% 55.230%,89.956% 56.904%,94.760% 65.690%,95.197% 66.527%,98.908% 74.059%,99.563% 75.732%,100.000% 76.987%,100.000% 79.498%,99.127% 81.172%,98.472% 82.008%,91.921% 89.540%,90.175% 91.213%,79.039% 98.745%,78.166% 99.163%,77.074% 99.582%,20.961% 100.000%,19.432% 100.000%,17.686% 99.582%,16.157% 98.745%,15.502% 98.326%,14.192% 97.071%,7.424% 88.285%,5.459% 84.519%,0.000% 44.351%)"},{"src":"40005-v1.png","width":116.468,"height":81.319,"top":-16.319,"left":-31.734,"mirror":false,"vehicleDirection":"NE","frame":{"x":1353,"y":122,"width":391,"height":273,"sheetWidth":1774,"sheetHeight":887},"frameClipPath":"polygon(0.000% 19.780%,0.256% 19.048%,0.767% 18.315%,1.279% 17.949%,26.343% 5.495%,27.110% 5.128%,29.156% 4.396%,30.435% 4.029%,74.425% 0.000%,93.862% 0.000%,96.164% 0.366%,98.210% 0.733%,99.233% 1.099%,99.744% 1.465%,100.000% 1.832%,100.000% 8.059%,99.744% 34.432%,99.488% 36.264%,99.233% 37.729%,97.698% 42.125%,96.931% 43.590%,63.683% 93.407%,61.125% 97.070%,60.358% 97.802%,59.079% 98.901%,58.568% 99.267%,57.033% 100.000%,53.964% 100.000%,52.941% 99.634%,51.407% 98.901%,47.059% 96.337%,46.036% 95.604%,44.757% 94.505%,9.207% 63.736%,7.161% 61.905%,6.394% 61.172%,5.115% 59.341%,4.348% 57.143%,4.092% 56.044%,3.836% 54.579%,3.581% 52.747%,0.000% 21.978%)"},{"src":"40005-v1.png","width":101.872,"height":84.0,"top":-19.0,"left":-24.436,"mirror":false,"vehicleDirection":"N","frame":{"x":54,"y":504,"width":342,"height":282,"sheetWidth":1774,"sheetHeight":887},"frameClipPath":"polygon(0.000% 74.113%,0.292% 70.922%,3.509% 49.291%,3.801% 48.582%,12.865% 32.624%,16.082% 28.723%,48.830% 0.355%,49.708% 0.000%,50.000% 0.000%,50.877% 0.355%,83.333% 28.369%,84.503% 29.433%,87.135% 32.624%,96.199% 48.936%,96.491% 50.355%,99.123% 68.440%,99.415% 70.567%,99.708% 73.404%,100.000% 77.660%,100.000% 84.043%,99.708% 89.362%,99.415% 91.489%,99.123% 93.262%,98.538% 95.390%,97.953% 96.809%,96.199% 98.936%,95.029% 99.645%,93.275% 100.000%,6.725% 100.000%,4.971% 99.645%,4.094% 99.291%,3.509% 98.936%,2.047% 97.163%,0.877% 94.326%,0.585% 92.908%,0.292% 91.135%,0.000% 87.943%)"},{"src":"40005-v1.png","width":121.532,"height":83.106,"top":-18.106,"left":-34.266,"mirror":false,"vehicleDirection":"NW","frame":{"x":461,"y":536,"width":408,"height":279,"sheetWidth":1774,"sheetHeight":887},"frameClipPath":"polygon(0.000% 31.183%,1.225% 4.301%,1.471% 3.584%,1.716% 3.226%,2.206% 2.867%,2.941% 2.509%,4.167% 2.151%,5.637% 1.792%,7.598% 1.434%,9.804% 1.075%,25.000% 0.000%,32.108% 0.000%,69.608% 6.452%,71.324% 6.810%,72.304% 7.168%,98.529% 24.014%,99.510% 24.731%,99.755% 25.090%,100.000% 25.806%,100.000% 28.315%,96.814% 57.348%,96.569% 59.140%,96.078% 61.290%,95.588% 62.724%,95.098% 63.799%,94.363% 65.233%,93.873% 65.950%,92.402% 67.384%,91.176% 68.459%,90.196% 69.176%,60.049% 90.323%,51.225% 96.057%,50.000% 96.774%,47.794% 97.849%,44.608% 99.283%,42.157% 100.000%,39.461% 100.000%,38.480% 99.642%,36.520% 98.208%,35.049% 96.774%,33.333% 94.265%,1.961% 44.444%,0.980% 41.577%,0.490% 39.785%,0.245% 38.710%,0.000% 36.918%)"},{"src":"40005-v1.png","width":140.0,"height":71.191,"top":-6.191,"left":-43.5,"mirror":false,"vehicleDirection":"W","frame":{"x":854,"y":139,"width":470,"height":239,"sheetWidth":1774,"sheetHeight":887},"frameClipPath":"polygon(0.000% 80.753%,0.213% 79.498%,0.426% 78.661%,4.255% 71.130%,11.489% 58.159%,13.404% 55.230%,14.255% 53.975%,22.340% 44.351%,26.596% 40.167%,40.426% 29.289%,78.936% 3.766%,80.213% 2.929%,83.191% 1.255%,84.043% 0.837%,86.596% 0.000%,91.064% 0.000%,91.489% 0.418%,91.702% 0.837%,97.660% 23.431%,100.000% 41.423%,100.000% 43.096%,94.681% 83.264%,93.830% 85.774%,93.617% 86.192%,92.766% 87.448%,86.809% 95.816%,86.170% 96.653%,84.043% 98.745%,82.766% 99.582%,81.702% 100.000%,78.298% 100.000%,24.468% 99.582%,23.617% 99.163%,12.553% 93.305%,11.915% 92.887%,1.064% 83.682%,0.638% 83.264%,0.213% 82.427%,0.000% 81.590%)"},{"src":"40005-v1.png","width":130.468,"height":104.851,"top":-39.851,"left":-38.734,"mirror":false,"vehicleDirection":"SW","frame":{"x":439,"y":64,"width":438,"height":352,"sheetWidth":1774,"sheetHeight":887},"frameClipPath":"polygon(0.000% 96.875%,0.228% 95.739%,3.881% 78.409%,4.566% 75.568%,5.251% 73.011%,5.708% 71.591%,13.242% 51.705%,13.699% 50.568%,14.612% 48.580%,16.438% 45.170%,17.580% 43.466%,20.091% 40.341%,21.689% 38.636%,23.059% 37.500%,67.808% 2.841%,68.950% 1.989%,70.320% 1.136%,73.059% 0.000%,76.027% 0.000%,99.315% 20.739%,100.000% 21.591%,100.000% 23.580%,99.315% 26.989%,92.694% 59.091%,92.009% 61.648%,91.324% 63.636%,91.096% 64.205%,90.411% 65.625%,89.726% 66.761%,88.356% 68.466%,87.671% 69.034%,52.968% 94.602%,52.055% 95.170%,51.370% 95.455%,50.228% 95.739%,34.018% 98.295%,8.447% 100.000%,2.055% 100.000%,0.913% 99.716%,0.457% 99.432%,0.228% 99.148%,0.000% 98.580%)"}],"40009":[{"src":"40009-v1.png","width":125.605,"height":85.087,"top":-20.087,"left":-36.303,"mirror":false,"vehicleDirection":"S","frame":{"x":9,"y":119,"width":434,"height":294,"sheetWidth":1774,"sheetHeight":887},"frameClipPath":"polygon(0.000% 49.320%,0.230% 47.959%,0.691% 46.259%,2.074% 42.177%,6.221% 31.633%,7.604% 28.231%,9.447% 23.810%,10.829% 20.748%,12.903% 16.667%,14.055% 14.626%,16.820% 10.204%,17.281% 9.524%,18.433% 8.163%,20.507% 5.782%,21.889% 4.422%,25.115% 2.041%,26.267% 1.361%,27.880% 0.680%,29.032% 0.340%,67.742% 0.000%,68.664% 0.000%,71.198% 0.340%,72.120% 0.680%,73.733% 1.361%,74.424% 1.701%,76.037% 2.721%,77.880% 4.082%,79.263% 5.442%,81.106% 7.483%,82.258% 8.844%,85.253% 13.265%,86.866% 15.986%,87.558% 17.347%,89.401% 21.088%,90.323% 23.129%,93.779% 31.293%,97.465% 40.816%,99.770% 47.619%,100.000% 48.639%,100.000% 53.401%,99.770% 54.422%,85.945% 87.415%,85.023% 89.456%,84.562% 90.136%,83.180% 91.837%,81.336% 93.197%,79.954% 93.878%,59.677% 98.980%,58.295% 99.320%,56.452% 99.660%,53.917% 100.000%,45.853% 100.000%,41.475% 99.320%,39.862% 98.980%,19.816% 93.878%,18.433% 93.197%,17.051% 92.177%,16.359% 91.497%,14.286% 88.435%,13.825% 87.415%,0.461% 54.762%,0.230% 54.082%,0.000% 53.061%)"},{"src":"40009-v1.png","width":125.026,"height":92.612,"top":-27.612,"left":-36.013,"mirror":true,"vehicleDirection":"SE","frame":{"x":461,"y":94,"width":432,"height":320,"sheetWidth":1774,"sheetHeight":887},"frameClipPath":"polygon(0.000% 35.312%,0.231% 34.062%,0.926% 32.188%,1.852% 30.625%,4.167% 27.188%,13.889% 14.062%,17.361% 10.000%,18.287% 9.062%,20.833% 6.562%,23.611% 4.375%,25.463% 3.125%,27.778% 1.875%,29.167% 1.250%,31.944% 0.312%,33.796% 0.000%,36.806% 0.000%,38.657% 0.312%,78.472% 9.688%,79.630% 10.000%,80.556% 10.312%,82.176% 10.938%,84.028% 12.188%,85.648% 13.438%,87.037% 14.688%,88.889% 16.875%,90.741% 19.688%,92.130% 22.188%,93.056% 24.062%,94.213% 26.562%,94.907% 28.438%,96.296% 32.500%,97.685% 36.875%,98.148% 38.750%,98.843% 42.500%,99.769% 47.812%,100.000% 50.000%,100.000% 55.625%,99.769% 56.562%,99.306% 57.812%,79.861% 86.250%,77.315% 89.688%,76.389% 90.625%,75.694% 91.250%,73.843% 92.500%,72.685% 93.125%,71.296% 93.750%,70.370% 94.062%,38.657% 100.000%,29.398% 100.000%,27.778% 99.688%,26.620% 99.375%,24.769% 98.750%,24.074% 98.438%,21.528% 97.188%,20.602% 96.562%,17.130% 94.062%,14.583% 91.562%,13.657% 90.625%,13.426% 90.312%,11.806% 87.812%,10.417% 85.625%,9.491% 83.750%,7.870% 79.375%,7.176% 77.188%,6.713% 75.625%,5.787% 70.625%,0.000% 37.188%)"},{"src":"40009-v1.png","width":126.763,"height":78.72,"top":-13.72,"left":-36.882,"mirror":false,"vehicleDirection":"E","frame":{"x":886,"y":532,"width":438,"height":272,"sheetWidth":1774,"sheetHeight":887},"frameClipPath":"polygon(0.000% 69.118%,0.228% 66.176%,2.968% 40.074%,3.425% 37.500%,4.110% 34.191%,4.566% 32.353%,6.621% 25.735%,7.991% 22.059%,8.904% 19.853%,9.589% 18.382%,11.416% 14.706%,14.384% 9.926%,15.753% 8.088%,16.667% 6.985%,18.950% 4.779%,21.233% 2.941%,22.831% 1.838%,23.516% 1.471%,26.256% 0.368%,28.767% 0.000%,29.452% 0.000%,32.648% 0.368%,33.790% 0.735%,65.525% 14.338%,66.210% 14.706%,80.137% 23.897%,84.703% 27.574%,87.671% 30.515%,90.639% 34.191%,95.890% 42.647%,99.087% 48.897%,99.772% 51.103%,100.000% 52.574%,100.000% 54.412%,99.772% 57.353%,98.858% 65.074%,98.402% 68.382%,98.174% 69.853%,97.260% 74.265%,96.804% 76.103%,96.575% 76.838%,95.205% 80.882%,94.064% 83.088%,92.694% 85.294%,91.553% 86.765%,90.868% 87.500%,89.954% 88.235%,88.813% 88.971%,87.443% 89.706%,84.932% 90.809%,84.018% 91.176%,62.100% 99.265%,60.959% 99.632%,59.132% 100.000%,53.653% 100.000%,52.283% 99.632%,3.653% 79.779%,2.283% 78.676%,1.598% 77.941%,0.913% 76.838%,0.457% 75.368%,0.228% 74.265%,0.000% 72.059%)"},{"src":"40009-rear-v2.png","width":116.122,"height":74.992,"top":-9.992,"left":-31.561,"mirror":false,"vehicleDirection":"NE","frame":{"x":777,"y":160,"width":655,"height":423,"sheetWidth":2172,"sheetHeight":724},"frameClipPath":"polygon(0.000% 47.991%,0.153% 46.809%,0.458% 45.390%,0.916% 43.972%,1.527% 42.553%,2.137% 41.371%,3.511% 39.007%,17.557% 15.366%,20.458% 10.875%,21.679% 9.220%,22.290% 8.511%,23.817% 6.856%,24.733% 5.910%,25.802% 4.965%,27.634% 3.546%,29.160% 2.600%,30.992% 1.655%,32.672% 0.946%,34.198% 0.473%,35.115% 0.236%,36.641% 0.000%,40.153% 0.000%,41.679% 0.236%,76.031% 7.801%,76.947% 8.038%,77.710% 8.274%,78.321% 8.511%,79.389% 8.983%,80.763% 9.693%,81.985% 10.402%,84.122% 12.057%,85.038% 13.002%,85.802% 13.948%,86.718% 15.130%,87.481% 16.312%,89.008% 19.858%,94.351% 32.388%,94.809% 33.806%,98.779% 48.463%,99.084% 49.645%,99.542% 51.773%,99.847% 54.137%,100.000% 56.501%,100.000% 61.466%,99.847% 64.303%,99.237% 72.104%,99.084% 73.286%,98.779% 74.704%,98.473% 75.414%,97.099% 77.541%,92.519% 81.560%,92.214% 81.797%,67.328% 98.109%,65.954% 98.818%,65.344% 99.054%,64.580% 99.291%,62.901% 99.764%,61.221% 100.000%,57.405% 100.000%,20.305% 94.326%,19.237% 94.090%,18.168% 93.617%,17.252% 93.144%,15.725% 91.962%,14.962% 91.253%,14.351% 90.544%,12.824% 88.416%,11.450% 86.288%,11.145% 85.579%,10.687% 84.397%,10.229% 82.979%,0.305% 51.537%,0.153% 50.827%,0.000% 49.409%)"},{"src":"40009-rear-v2.png","width":128.0,"height":70.914,"top":-5.914,"left":-37.5,"mirror":false,"vehicleDirection":"N","frame":{"x":21,"y":171,"width":722,"height":400,"sheetWidth":2172,"sheetHeight":724},"frameClipPath":"polygon(0.000% 55.250%,0.139% 54.000%,0.277% 53.000%,0.416% 52.250%,0.970% 50.250%,1.385% 49.000%,2.216% 46.750%,15.097% 15.750%,18.421% 9.750%,19.668% 8.000%,21.745% 5.500%,23.961% 3.500%,24.654% 3.000%,25.762% 2.250%,26.593% 1.750%,28.255% 1.000%,28.947% 0.750%,30.609% 0.500%,68.144% 0.000%,71.607% 0.000%,72.438% 0.250%,73.130% 0.500%,73.684% 0.750%,74.654% 1.250%,75.900% 2.000%,76.870% 2.750%,78.532% 4.250%,79.917% 5.750%,80.332% 6.250%,81.440% 7.750%,82.271% 9.000%,83.518% 11.000%,85.180% 14.500%,86.011% 16.500%,97.645% 46.250%,99.030% 50.000%,99.446% 51.500%,99.861% 53.750%,100.000% 55.250%,100.000% 56.750%,99.861% 58.250%,99.584% 59.750%,99.446% 60.250%,99.030% 61.250%,98.892% 61.500%,80.609% 93.750%,80.055% 94.500%,78.116% 97.000%,76.731% 98.250%,76.039% 98.750%,75.069% 99.250%,74.515% 99.500%,73.823% 99.750%,72.299% 100.000%,28.809% 100.000%,27.424% 99.750%,26.593% 99.500%,25.623% 99.000%,24.792% 98.500%,23.407% 97.250%,22.992% 96.750%,20.776% 94.000%,1.939% 63.250%,0.693% 61.000%,0.416% 60.250%,0.139% 59.000%,0.000% 57.750%)"},{"src":"40009-rear-v2.png","width":115.945,"height":74.814,"top":-9.814,"left":-31.472,"mirror":false,"vehicleDirection":"NW","frame":{"x":1495,"y":161,"width":654,"height":422,"sheetWidth":2172,"sheetHeight":724},"frameClipPath":"polygon(0.000% 55.924%,0.153% 53.791%,0.459% 51.659%,0.612% 50.711%,0.765% 50.000%,1.070% 48.815%,5.352% 33.175%,5.657% 32.227%,10.856% 19.194%,12.080% 16.351%,13.914% 13.507%,15.138% 12.085%,17.890% 9.953%,19.113% 9.242%,20.948% 8.294%,22.171% 7.820%,23.700% 7.346%,24.618% 7.109%,61.621% 0.000%,65.596% 0.000%,66.972% 0.237%,67.890% 0.474%,68.654% 0.711%,69.266% 0.948%,70.948% 1.659%,72.783% 2.607%,73.547% 3.081%,74.924% 4.028%,75.841% 4.739%,77.829% 6.635%,78.287% 7.109%,79.511% 8.531%,80.275% 9.479%,83.792% 14.929%,85.627% 18.483%,98.012% 42.654%,98.624% 44.076%,99.388% 45.972%,99.694% 46.919%,99.847% 47.630%,100.000% 48.578%,100.000% 51.422%,99.847% 52.370%,99.541% 53.318%,88.532% 83.886%,87.920% 85.308%,87.462% 86.256%,86.697% 87.441%,84.862% 90.047%,84.251% 90.758%,83.792% 91.232%,81.957% 92.654%,81.193% 93.128%,79.969% 93.602%,78.899% 93.839%,43.119% 99.763%,41.590% 100.000%,40.061% 100.000%,37.615% 99.763%,36.391% 99.526%,35.474% 99.289%,33.639% 98.578%,32.722% 98.104%,8.104% 81.991%,6.881% 81.043%,2.752% 77.725%,2.294% 77.251%,1.223% 75.592%,0.765% 74.171%,0.612% 73.460%,0.459% 72.038%,0.000% 61.848%)"},{"src":"40009-v1.png","width":125.895,"height":78.141,"top":-13.141,"left":-36.447,"mirror":false,"vehicleDirection":"W","frame":{"x":897,"y":144,"width":435,"height":270,"sheetWidth":1774,"sheetHeight":887},"frameClipPath":"polygon(0.000% 52.593%,0.230% 51.481%,0.920% 49.259%,3.908% 43.333%,5.747% 40.000%,8.506% 35.556%,10.345% 32.963%,11.494% 31.481%,14.253% 28.519%,15.862% 27.037%,18.621% 24.815%,32.414% 15.185%,33.563% 14.444%,34.943% 13.704%,64.368% 1.111%,66.207% 0.370%,67.586% 0.000%,72.184% 0.000%,74.023% 0.370%,75.172% 0.741%,76.552% 1.481%,78.391% 2.593%,80.690% 4.444%,81.839% 5.556%,83.908% 7.778%,84.828% 8.889%,86.207% 10.741%,89.885% 16.667%,91.724% 20.741%,93.563% 25.185%,95.632% 31.852%,96.092% 33.704%,97.241% 39.259%,97.471% 40.741%,100.000% 68.148%,100.000% 73.704%,99.770% 75.185%,99.310% 76.667%,97.471% 79.630%,96.552% 80.370%,95.632% 80.741%,48.046% 99.630%,46.667% 100.000%,39.310% 100.000%,37.931% 99.630%,36.782% 99.259%,14.483% 91.111%,13.563% 90.741%,10.805% 89.259%,9.425% 88.148%,8.736% 87.407%,7.816% 86.296%,6.437% 84.444%,5.747% 83.333%,4.828% 81.111%,4.138% 79.259%,2.989% 75.556%,2.069% 71.852%,1.609% 68.889%,0.230% 57.037%,0.000% 54.815%)"},{"src":"40009-v1.png","width":125.026,"height":92.612,"top":-27.612,"left":-36.013,"mirror":false,"vehicleDirection":"SW","frame":{"x":461,"y":94,"width":432,"height":320,"sheetWidth":1774,"sheetHeight":887},"frameClipPath":"polygon(0.000% 35.312%,0.231% 34.062%,0.926% 32.188%,1.852% 30.625%,4.167% 27.188%,13.889% 14.062%,17.361% 10.000%,18.287% 9.062%,20.833% 6.562%,23.611% 4.375%,25.463% 3.125%,27.778% 1.875%,29.167% 1.250%,31.944% 0.312%,33.796% 0.000%,36.806% 0.000%,38.657% 0.312%,78.472% 9.688%,79.630% 10.000%,80.556% 10.312%,82.176% 10.938%,84.028% 12.188%,85.648% 13.438%,87.037% 14.688%,88.889% 16.875%,90.741% 19.688%,92.130% 22.188%,93.056% 24.062%,94.213% 26.562%,94.907% 28.438%,96.296% 32.500%,97.685% 36.875%,98.148% 38.750%,98.843% 42.500%,99.769% 47.812%,100.000% 50.000%,100.000% 55.625%,99.769% 56.562%,99.306% 57.812%,79.861% 86.250%,77.315% 89.688%,76.389% 90.625%,75.694% 91.250%,73.843% 92.500%,72.685% 93.125%,71.296% 93.750%,70.370% 94.062%,38.657% 100.000%,29.398% 100.000%,27.778% 99.688%,26.620% 99.375%,24.769% 98.750%,24.074% 98.438%,21.528% 97.188%,20.602% 96.562%,17.130% 94.062%,14.583% 91.562%,13.657% 90.625%,13.426% 90.312%,11.806% 87.812%,10.417% 85.625%,9.491% 83.750%,7.870% 79.375%,7.176% 77.188%,6.713% 75.625%,5.787% 70.625%,0.000% 37.188%)"}],"40028":[{"src":"40028-v1.png","width":120.014,"height":99.363,"top":-34.363,"left":-33.507,"mirror":false,"vehicleDirection":"S","frame":{"x":24,"y":75,"width":401,"height":332,"sheetWidth":1774,"sheetHeight":887},"frameClipPath":"polygon(0.000% 57.530%,0.249% 55.723%,0.748% 53.313%,1.496% 50.602%,2.743% 47.590%,3.741% 45.783%,18.204% 22.892%,28.180% 10.843%,31.421% 7.229%,34.165% 5.120%,35.411% 4.217%,35.910% 3.916%,38.155% 2.711%,39.401% 2.108%,42.893% 0.904%,44.389% 0.602%,46.135% 0.301%,49.875% 0.000%,51.870% 0.000%,54.613% 0.301%,56.110% 0.602%,58.603% 1.205%,60.599% 1.807%,62.095% 2.410%,66.085% 4.819%,69.825% 7.831%,73.317% 11.747%,73.566% 12.048%,81.546% 22.892%,96.010% 45.783%,97.257% 48.193%,98.005% 50.000%,98.504% 51.506%,99.002% 53.313%,99.501% 55.723%,99.751% 57.530%,100.000% 60.542%,100.000% 63.253%,99.751% 65.663%,99.501% 67.169%,99.252% 68.373%,98.254% 71.988%,97.257% 74.398%,96.010% 76.506%,94.763% 78.313%,94.015% 79.217%,93.017% 80.120%,92.269% 80.723%,89.776% 82.229%,63.840% 97.590%,61.845% 98.494%,60.848% 98.795%,58.105% 99.398%,56.359% 99.699%,53.117% 100.000%,46.384% 100.000%,44.140% 99.699%,42.394% 99.398%,39.401% 98.795%,37.905% 98.193%,36.658% 97.590%,10.474% 82.530%,7.980% 81.024%,6.484% 79.819%,3.990% 76.807%,2.494% 74.398%,1.496% 71.988%,0.748% 69.578%,0.249% 67.169%,0.000% 65.361%)"},{"src":"40028-v1.png","width":124.504,"height":94.575,"top":-29.575,"left":-35.752,"mirror":false,"vehicleDirection":"SE","frame":{"x":1339,"y":503,"width":416,"height":316,"sheetWidth":1774,"sheetHeight":887},"frameClipPath":"polygon(0.000% 62.975%,0.240% 60.443%,0.721% 57.911%,4.808% 39.557%,5.529% 36.709%,11.298% 20.253%,12.019% 18.354%,13.702% 16.139%,14.423% 15.506%,15.865% 14.557%,39.423% 2.848%,41.346% 1.899%,43.029% 1.266%,44.952% 0.633%,46.154% 0.316%,48.077% 0.000%,55.048% 0.000%,56.490% 0.316%,57.692% 0.633%,60.577% 1.582%,61.298% 1.899%,63.702% 3.165%,67.067% 5.380%,68.269% 6.329%,69.231% 7.278%,71.394% 9.494%,75.962% 15.506%,95.913% 46.835%,97.837% 50.633%,98.558% 52.532%,99.519% 55.696%,99.760% 56.962%,100.000% 58.544%,100.000% 65.190%,99.519% 67.405%,99.038% 69.304%,98.798% 69.937%,97.837% 71.835%,92.548% 81.646%,91.827% 82.911%,89.904% 85.443%,82.212% 94.620%,81.250% 95.570%,77.885% 97.785%,75.721% 98.734%,74.760% 99.051%,72.356% 99.684%,70.433% 100.000%,64.904% 100.000%,63.221% 99.684%,19.471% 91.139%,18.029% 90.823%,16.827% 90.506%,15.144% 89.873%,14.423% 89.557%,11.058% 87.342%,9.856% 86.392%,8.413% 85.127%,7.212% 83.861%,4.087% 79.747%,3.125% 77.848%,1.683% 74.684%,1.202% 73.101%,0.481% 70.253%,0.240% 68.671%,0.000% 65.190%)"},{"src":"40028-v1.png","width":123.007,"height":88.589,"top":-23.589,"left":-35.004,"mirror":false,"vehicleDirection":"E","frame":{"x":903,"y":517,"width":411,"height":296,"sheetWidth":1774,"sheetHeight":887},"frameClipPath":"polygon(0.000% 55.068%,0.487% 51.014%,1.460% 44.257%,2.433% 38.176%,3.163% 34.797%,3.650% 32.770%,4.380% 30.743%,5.353% 28.716%,7.299% 26.014%,8.029% 25.338%,35.766% 5.068%,37.713% 3.716%,40.146% 2.365%,40.876% 2.027%,43.552% 1.014%,44.526% 0.676%,45.742% 0.338%,47.689% 0.000%,54.258% 0.000%,55.961% 0.338%,57.421% 0.676%,58.637% 1.014%,60.341% 1.689%,63.260% 3.041%,64.477% 3.716%,66.180% 4.730%,68.127% 6.081%,69.343% 7.095%,70.073% 7.770%,73.236% 10.811%,77.129% 15.878%,78.102% 17.230%,80.779% 21.959%,96.837% 53.378%,97.324% 54.392%,98.783% 58.446%,99.270% 60.135%,99.513% 61.149%,100.000% 63.851%,100.000% 71.284%,99.757% 72.973%,99.513% 74.324%,99.270% 75.338%,97.567% 80.068%,96.350% 82.095%,91.727% 89.189%,90.998% 90.203%,90.024% 91.216%,88.078% 92.568%,86.131% 93.581%,85.401% 93.919%,83.455% 94.595%,38.443% 100.000%,32.603% 100.000%,29.684% 99.662%,26.764% 98.986%,23.844% 97.973%,20.925% 96.622%,16.545% 93.581%,15.815% 92.905%,13.869% 90.878%,5.353% 80.405%,3.406% 77.703%,2.433% 75.676%,1.946% 74.324%,1.460% 72.635%,0.973% 70.608%,0.730% 69.257%,0.000% 62.500%)"},{"src":"40028-v1.png","width":119.416,"height":96.071,"top":-31.071,"left":-33.208,"mirror":false,"vehicleDirection":"NE","frame":{"x":1352,"y":77,"width":399,"height":321,"sheetWidth":1774,"sheetHeight":887},"frameClipPath":"polygon(0.000% 54.206%,0.251% 52.336%,0.752% 49.844%,1.504% 47.040%,2.506% 44.860%,3.509% 42.991%,4.511% 41.433%,6.516% 38.941%,30.326% 11.526%,33.835% 7.788%,35.338% 6.542%,36.591% 5.607%,38.346% 4.361%,39.348% 3.738%,41.604% 2.492%,43.860% 1.558%,45.865% 0.935%,48.872% 0.312%,52.882% 0.000%,54.135% 0.000%,56.892% 0.312%,59.649% 0.935%,61.654% 1.558%,63.910% 2.492%,65.163% 3.115%,67.669% 4.673%,69.424% 5.919%,70.927% 7.165%,72.932% 9.034%,75.188% 11.526%,76.441% 13.084%,96.241% 43.925%,97.243% 45.794%,97.995% 47.664%,98.496% 49.221%,99.248% 51.713%,99.749% 54.517%,100.000% 57.632%,100.000% 59.813%,99.749% 61.682%,99.499% 63.240%,98.747% 66.044%,96.992% 70.405%,94.737% 74.143%,92.481% 76.947%,90.727% 78.816%,89.474% 80.062%,75.940% 92.835%,74.937% 93.769%,73.434% 95.016%,70.927% 96.573%,68.421% 97.819%,66.917% 98.442%,65.163% 99.065%,62.657% 99.688%,61.153% 100.000%,56.892% 100.000%,55.138% 99.688%,53.885% 99.377%,27.569% 91.277%,26.566% 90.966%,22.055% 89.097%,20.802% 88.474%,16.792% 86.293%,15.539% 85.358%,14.787% 84.735%,13.784% 83.801%,5.514% 74.143%,3.008% 71.028%,2.506% 70.093%,1.504% 67.601%,1.003% 66.044%,0.752% 65.109%,0.501% 63.863%,0.251% 62.305%,0.000% 60.436%)"},{"src":"40028-v1.png","width":120.314,"height":93.677,"top":-28.677,"left":-33.657,"mirror":false,"vehicleDirection":"N","frame":{"x":22,"y":504,"width":402,"height":313,"sheetWidth":1774,"sheetHeight":887},"frameClipPath":"polygon(0.000% 61.342%,0.746% 56.550%,0.995% 55.591%,1.493% 53.994%,2.985% 50.160%,4.478% 47.604%,25.373% 15.016%,27.363% 12.141%,29.104% 9.904%,30.348% 8.626%,32.338% 6.709%,34.577% 4.792%,36.070% 3.834%,37.811% 2.875%,39.055% 2.236%,40.547% 1.597%,42.537% 0.958%,43.781% 0.639%,46.766% 0.000%,53.483% 0.000%,55.473% 0.319%,57.960% 0.958%,61.692% 2.556%,63.433% 3.514%,65.920% 5.112%,66.667% 5.751%,68.408% 7.348%,69.403% 8.307%,74.129% 14.377%,95.025% 47.284%,95.771% 48.562%,97.015% 50.799%,98.010% 53.355%,98.507% 54.952%,99.005% 56.869%,99.751% 60.703%,100.000% 63.259%,100.000% 67.412%,99.751% 69.329%,99.502% 70.927%,99.254% 72.204%,98.507% 75.080%,96.766% 79.553%,96.269% 80.511%,95.025% 82.748%,94.279% 84.026%,91.791% 87.220%,90.299% 88.818%,89.552% 89.457%,86.070% 91.693%,85.323% 92.013%,83.333% 92.652%,60.945% 99.042%,59.204% 99.361%,57.214% 99.681%,54.726% 100.000%,44.279% 100.000%,41.542% 99.681%,39.801% 99.361%,38.557% 99.042%,15.920% 92.652%,14.179% 92.013%,13.433% 91.693%,12.189% 91.054%,11.692% 90.735%,8.706% 88.179%,6.716% 85.942%,6.219% 85.304%,4.726% 83.067%,3.483% 80.831%,2.736% 79.233%,2.239% 77.955%,1.493% 75.719%,0.746% 72.843%,0.249% 70.288%,0.000% 68.371%)"},{"src":"40028-v1.png","width":121.511,"height":95.473,"top":-30.473,"left":-34.255,"mirror":false,"vehicleDirection":"NW","frame":{"x":462,"y":494,"width":406,"height":319,"sheetWidth":1774,"sheetHeight":887},"frameClipPath":"polygon(0.000% 52.665%,0.246% 50.470%,1.232% 46.708%,1.724% 45.141%,2.709% 42.633%,4.187% 39.812%,7.143% 36.050%,26.355% 12.226%,29.557% 8.777%,30.542% 7.837%,33.744% 5.329%,37.685% 2.821%,39.901% 1.881%,41.626% 1.254%,42.611% 0.940%,45.074% 0.313%,47.044% 0.000%,53.941% 0.000%,55.665% 0.313%,58.128% 0.940%,59.852% 1.567%,61.330% 2.194%,62.562% 2.821%,65.517% 4.702%,68.473% 7.210%,69.951% 8.777%,72.906% 12.539%,95.813% 43.260%,96.305% 44.201%,97.044% 45.768%,98.522% 49.530%,98.768% 50.470%,99.261% 52.665%,99.507% 53.918%,99.754% 55.486%,100.000% 57.994%,100.000% 61.442%,99.754% 63.950%,99.507% 65.517%,99.015% 67.712%,98.522% 69.279%,97.783% 71.160%,96.305% 73.981%,94.335% 76.489%,81.773% 87.461%,81.034% 88.088%,79.803% 89.028%,78.818% 89.655%,77.094% 90.596%,74.384% 91.850%,72.906% 92.476%,71.182% 93.103%,68.473% 94.044%,64.778% 94.984%,36.207% 100.000%,30.788% 100.000%,29.310% 99.687%,28.079% 99.373%,27.094% 99.060%,24.138% 97.806%,22.906% 97.179%,20.936% 95.925%,19.704% 94.984%,18.227% 93.730%,17.241% 92.790%,16.010% 91.536%,13.547% 88.401%,12.562% 86.834%,4.187% 71.787%,3.695% 70.846%,2.956% 69.279%,1.970% 67.085%,1.478% 65.517%,0.985% 63.636%,0.493% 61.129%,0.246% 59.561%,0.000% 57.367%)"},{"src":"40028-v1.png","width":123.606,"height":88.29,"top":-23.29,"left":-35.303,"mirror":false,"vehicleDirection":"W","frame":{"x":904,"y":94,"width":413,"height":295,"sheetWidth":1774,"sheetHeight":887},"frameClipPath":"polygon(0.000% 62.712%,0.242% 61.356%,0.726% 58.983%,1.211% 57.288%,1.937% 55.254%,2.663% 53.559%,20.097% 20.339%,20.823% 18.983%,23.002% 15.593%,25.424% 12.203%,27.845% 9.492%,28.814% 8.475%,30.266% 7.119%,34.625% 4.068%,37.046% 2.712%,39.225% 1.695%,41.162% 1.017%,42.373% 0.678%,43.826% 0.339%,46.005% 0.000%,51.574% 0.000%,53.995% 0.339%,56.901% 1.017%,57.869% 1.356%,60.775% 2.712%,63.680% 4.746%,92.010% 26.780%,93.462% 28.136%,94.189% 29.153%,95.400% 31.186%,95.884% 32.203%,96.610% 33.898%,97.094% 35.932%,97.821% 40.678%,98.789% 47.458%,99.274% 51.186%,100.000% 58.305%,100.000% 61.017%,99.031% 70.169%,98.789% 71.864%,98.547% 73.220%,98.305% 74.237%,97.337% 76.949%,96.368% 78.644%,94.915% 80.678%,84.746% 92.542%,83.535% 93.559%,81.356% 95.254%,80.387% 95.932%,77.966% 97.288%,76.513% 97.966%,73.608% 98.983%,72.155% 99.322%,70.460% 99.661%,67.312% 100.000%,62.228% 100.000%,17.433% 93.898%,15.738% 93.559%,13.801% 92.881%,12.349% 92.203%,11.380% 91.525%,10.169% 90.508%,9.443% 89.831%,8.475% 88.814%,7.506% 87.458%,3.390% 80.678%,2.663% 79.322%,1.695% 77.288%,0.726% 74.576%,0.484% 73.559%,0.242% 72.203%,0.000% 69.831%)"},{"src":"40028-v1.png","width":126.0,"height":95.173,"top":-30.173,"left":-36.5,"mirror":false,"vehicleDirection":"SW","frame":{"x":457,"y":77,"width":421,"height":318,"sheetWidth":1774,"sheetHeight":887},"frameClipPath":"polygon(0.000% 58.491%,0.475% 55.975%,0.713% 55.031%,1.188% 53.459%,1.663% 52.201%,2.613% 50.000%,3.563% 48.113%,22.090% 17.610%,23.753% 15.094%,26.841% 11.006%,29.216% 8.491%,30.166% 7.547%,30.879% 6.918%,33.017% 5.346%,35.392% 3.774%,38.005% 2.201%,38.717% 1.887%,41.568% 0.943%,43.943% 0.314%,45.606% 0.000%,53.207% 0.000%,54.869% 0.314%,57.245% 0.943%,59.145% 1.572%,59.857% 1.887%,62.233% 3.145%,86.223% 16.038%,87.648% 16.981%,88.361% 17.610%,88.599% 17.925%,89.311% 19.182%,90.261% 21.698%,95.012% 37.107%,95.962% 40.881%,99.525% 58.176%,100.000% 61.321%,100.000% 68.868%,99.762% 70.440%,99.525% 71.698%,99.050% 73.585%,98.575% 75.157%,97.862% 77.044%,97.387% 77.987%,96.675% 79.245%,95.724% 80.818%,92.874% 84.591%,91.924% 85.535%,90.499% 86.792%,88.361% 88.365%,86.698% 89.308%,85.511% 89.937%,84.086% 90.566%,82.423% 91.195%,80.998% 91.509%,79.335% 91.824%,35.867% 100.000%,28.029% 100.000%,26.366% 99.686%,25.178% 99.371%,22.328% 98.428%,19.715% 97.170%,18.765% 96.541%,17.340% 95.283%,16.152% 94.025%,8.551% 85.535%,7.601% 84.277%,6.651% 82.704%,5.938% 81.447%,5.226% 79.874%,1.188% 69.497%,0.950% 68.868%,0.475% 67.296%,0.238% 66.352%,0.000% 65.094%)"}],"40029":[{"src":"40029-v1.png","width":93.176,"height":101.929,"top":-36.929,"left":-20.088,"mirror":false,"vehicleDirection":"S","frame":{"x":45,"y":48,"width":330,"height":361,"sheetWidth":1774,"sheetHeight":887},"frameClipPath":"polygon(0.000% 68.421%,2.121% 38.227%,2.727% 36.565%,3.333% 35.457%,25.758% 5.817%,27.273% 4.432%,30.000% 2.770%,30.606% 2.493%,32.121% 1.939%,33.030% 1.662%,35.152% 1.108%,36.667% 0.831%,38.788% 0.554%,41.515% 0.277%,46.364% 0.000%,53.636% 0.000%,59.091% 0.277%,62.121% 0.554%,64.242% 0.831%,66.667% 1.385%,68.485% 1.939%,70.909% 3.047%,71.818% 3.601%,73.030% 4.432%,74.242% 5.540%,97.576% 34.903%,98.485% 36.565%,98.788% 37.396%,99.091% 38.504%,100.000% 65.928%,100.000% 71.468%,99.394% 83.380%,99.091% 85.319%,98.788% 86.427%,96.667% 93.075%,96.061% 94.737%,95.455% 95.845%,94.848% 96.676%,93.030% 98.338%,91.818% 98.892%,90.000% 99.446%,88.788% 99.723%,85.758% 100.000%,82.121% 100.000%,14.242% 99.723%,10.000% 99.446%,8.485% 99.169%,7.576% 98.892%,5.758% 98.061%,3.939% 96.399%,2.727% 94.183%,2.424% 93.352%,2.121% 92.244%,0.303% 85.319%,0.000% 82.825%)"},{"src":"40029-v1.png","width":119.153,"height":104.471,"top":-39.471,"left":-33.077,"mirror":true,"vehicleDirection":"SE","frame":{"x":442,"y":47,"width":422,"height":370,"sheetWidth":1774,"sheetHeight":887},"frameClipPath":"polygon(0.000% 73.243%,2.133% 63.784%,2.607% 62.162%,3.081% 61.081%,17.299% 30.000%,17.773% 29.189%,18.483% 28.378%,19.431% 27.568%,50.474% 2.703%,51.185% 2.162%,52.607% 1.351%,54.028% 0.811%,54.976% 0.541%,56.161% 0.270%,59.242% 0.000%,61.374% 0.000%,65.166% 0.270%,67.299% 0.541%,68.957% 0.811%,70.379% 1.081%,72.512% 1.622%,75.355% 2.432%,77.014% 2.973%,78.436% 3.514%,80.095% 4.324%,81.991% 5.405%,83.412% 6.757%,83.886% 7.297%,84.597% 8.378%,85.071% 9.189%,85.545% 10.270%,92.180% 26.216%,96.445% 38.649%,99.052% 46.757%,99.526% 48.378%,99.763% 49.459%,100.000% 50.811%,100.000% 53.784%,98.341% 66.216%,98.104% 67.838%,97.867% 68.919%,97.630% 69.730%,97.156% 71.081%,96.682% 72.162%,95.972% 73.514%,94.313% 75.676%,93.602% 76.486%,66.588% 97.838%,65.877% 98.378%,63.507% 99.730%,62.559% 100.000%,58.057% 100.000%,56.872% 99.730%,40.047% 95.676%,11.611% 88.378%,10.664% 88.108%,9.242% 87.568%,8.294% 87.027%,7.583% 86.486%,2.844% 82.432%,1.422% 80.811%,0.474% 79.189%,0.000% 77.568%)"},{"src":"40029-v1.png","width":120.0,"height":97.976,"top":-32.976,"left":-33.5,"mirror":true,"vehicleDirection":"E","frame":{"x":899,"y":62,"width":425,"height":347,"sheetWidth":1774,"sheetHeight":887},"frameClipPath":"polygon(0.000% 74.352%,0.471% 59.654%,0.706% 56.484%,0.941% 55.043%,1.412% 53.314%,1.882% 52.161%,4.941% 44.957%,7.765% 39.481%,8.235% 38.617%,9.176% 37.176%,12.941% 32.565%,13.882% 31.700%,16.706% 29.395%,20.471% 27.089%,72.941% 0.576%,73.882% 0.288%,75.294% 0.000%,77.882% 0.000%,79.294% 0.288%,80.235% 0.576%,81.176% 1.153%,82.118% 2.017%,83.059% 3.170%,83.765% 4.323%,84.235% 5.187%,84.941% 6.916%,93.882% 30.259%,94.588% 32.277%,95.294% 34.870%,95.765% 37.176%,96.000% 38.617%,99.765% 65.994%,100.000% 67.723%,100.000% 73.775%,99.765% 74.928%,98.588% 79.827%,98.353% 80.692%,97.882% 81.844%,92.471% 92.507%,92.000% 93.372%,91.059% 94.813%,89.882% 96.254%,88.941% 97.118%,87.529% 98.271%,86.353% 98.847%,84.941% 99.424%,83.059% 100.000%,24.000% 100.000%,22.824% 99.712%,21.882% 99.424%,20.471% 98.847%,18.588% 97.695%,17.882% 97.118%,3.294% 84.150%,1.647% 82.133%,1.176% 81.268%,0.471% 79.539%,0.235% 78.674%,0.000% 76.945%)"},{"src":"40029-v1.png","width":112.376,"height":89.506,"top":-24.506,"left":-29.688,"mirror":false,"vehicleDirection":"NE","frame":{"x":1358,"y":92,"width":398,"height":317,"sheetWidth":1774,"sheetHeight":887},"frameClipPath":"polygon(0.000% 58.044%,0.251% 47.003%,0.503% 45.110%,1.005% 43.218%,13.819% 7.256%,14.070% 6.625%,15.075% 4.732%,15.829% 3.470%,16.080% 3.155%,17.085% 2.208%,19.095% 0.946%,20.603% 0.315%,22.111% 0.000%,26.884% 0.000%,62.563% 0.631%,66.080% 1.262%,67.337% 1.577%,68.342% 1.893%,70.101% 2.524%,72.362% 3.470%,74.874% 4.732%,75.879% 5.363%,79.146% 7.571%,82.161% 10.095%,83.166% 11.041%,85.678% 13.880%,94.472% 24.290%,96.231% 26.498%,97.990% 30.284%,98.492% 31.546%,98.744% 32.492%,98.995% 33.754%,100.000% 44.795%,100.000% 50.158%,99.749% 51.104%,95.729% 65.300%,94.724% 67.823%,93.970% 69.401%,93.216% 70.662%,91.206% 73.186%,90.452% 73.817%,58.543% 97.792%,57.035% 98.738%,55.779% 99.369%,54.774% 99.685%,53.518% 100.000%,51.256% 100.000%,49.497% 99.685%,48.492% 99.369%,46.985% 98.738%,11.809% 80.126%,9.799% 78.864%,8.543% 77.918%,7.286% 76.341%,1.256% 66.877%,0.503% 64.984%,0.251% 64.038%,0.000% 62.776%)"},{"src":"40029-v1.png","width":96.282,"height":92.047,"top":-27.047,"left":-21.641,"mirror":false,"vehicleDirection":"N","frame":{"x":46,"y":495,"width":341,"height":326,"sheetWidth":1774,"sheetHeight":887},"frameClipPath":"polygon(0.000% 65.337%,0.880% 21.779%,1.173% 19.325%,1.466% 18.405%,2.053% 17.178%,2.639% 16.258%,4.399% 14.417%,5.572% 13.497%,6.745% 12.883%,30.792% 2.761%,32.258% 2.147%,34.311% 1.534%,35.777% 1.227%,39.296% 0.613%,41.935% 0.307%,45.748% 0.000%,55.718% 0.000%,59.531% 0.307%,61.877% 0.613%,65.396% 1.227%,66.569% 1.534%,69.501% 2.454%,70.968% 3.067%,93.255% 12.883%,95.015% 13.804%,97.654% 16.564%,98.827% 19.018%,99.120% 20.552%,100.000% 66.871%,100.000% 69.018%,99.707% 72.086%,97.361% 88.344%,97.067% 90.184%,96.774% 91.718%,95.894% 94.479%,95.015% 96.012%,94.428% 96.933%,93.548% 97.853%,92.669% 98.466%,91.496% 99.080%,90.616% 99.387%,89.150% 99.693%,84.751% 100.000%,83.578% 100.000%,11.144% 99.693%,9.384% 99.387%,8.211% 99.080%,7.331% 98.773%,6.452% 98.160%,4.399% 96.012%,3.812% 95.092%,3.519% 94.479%,2.933% 92.638%,2.639% 91.411%,2.346% 89.877%,0.293% 73.006%,0.000% 70.552%)"},{"src":"40029-v1.png","width":116.894,"height":92.894,"top":-27.894,"left":-31.947,"mirror":false,"vehicleDirection":"NW","frame":{"x":451,"y":499,"width":414,"height":329,"sheetWidth":1774,"sheetHeight":887},"frameClipPath":"polygon(0.000% 42.249%,0.242% 40.729%,2.415% 30.699%,2.657% 29.787%,3.140% 28.267%,3.623% 27.052%,4.348% 25.532%,5.314% 24.316%,14.493% 13.374%,16.184% 11.550%,19.807% 8.511%,21.498% 7.295%,23.913% 5.775%,28.502% 3.040%,29.710% 2.432%,32.609% 1.216%,34.783% 0.608%,35.990% 0.304%,39.372% 0.000%,41.304% 0.000%,77.536% 0.912%,79.710% 1.216%,80.918% 1.520%,82.126% 2.128%,83.816% 3.343%,85.507% 5.471%,86.232% 6.991%,86.473% 7.599%,99.034% 45.593%,99.517% 47.416%,99.758% 48.632%,100.000% 50.152%,100.000% 63.526%,99.758% 65.350%,99.275% 67.173%,98.792% 68.389%,95.652% 75.684%,94.686% 77.508%,92.754% 79.939%,91.304% 81.155%,90.821% 81.459%,89.130% 82.371%,50.483% 99.088%,48.551% 99.696%,47.343% 100.000%,43.478% 100.000%,42.512% 99.696%,41.063% 99.088%,39.614% 98.176%,8.454% 73.252%,5.556% 69.605%,4.831% 68.389%,4.348% 67.477%,3.865% 66.261%,3.382% 64.742%,2.899% 62.918%,0.242% 49.848%,0.000% 48.632%)"},{"src":"40029-v1.png","width":120.0,"height":97.976,"top":-32.976,"left":-33.5,"mirror":false,"vehicleDirection":"W","frame":{"x":899,"y":62,"width":425,"height":347,"sheetWidth":1774,"sheetHeight":887},"frameClipPath":"polygon(0.000% 74.352%,0.471% 59.654%,0.706% 56.484%,0.941% 55.043%,1.412% 53.314%,1.882% 52.161%,4.941% 44.957%,7.765% 39.481%,8.235% 38.617%,9.176% 37.176%,12.941% 32.565%,13.882% 31.700%,16.706% 29.395%,20.471% 27.089%,72.941% 0.576%,73.882% 0.288%,75.294% 0.000%,77.882% 0.000%,79.294% 0.288%,80.235% 0.576%,81.176% 1.153%,82.118% 2.017%,83.059% 3.170%,83.765% 4.323%,84.235% 5.187%,84.941% 6.916%,93.882% 30.259%,94.588% 32.277%,95.294% 34.870%,95.765% 37.176%,96.000% 38.617%,99.765% 65.994%,100.000% 67.723%,100.000% 73.775%,99.765% 74.928%,98.588% 79.827%,98.353% 80.692%,97.882% 81.844%,92.471% 92.507%,92.000% 93.372%,91.059% 94.813%,89.882% 96.254%,88.941% 97.118%,87.529% 98.271%,86.353% 98.847%,84.941% 99.424%,83.059% 100.000%,24.000% 100.000%,22.824% 99.712%,21.882% 99.424%,20.471% 98.847%,18.588% 97.695%,17.882% 97.118%,3.294% 84.150%,1.647% 82.133%,1.176% 81.268%,0.471% 79.539%,0.235% 78.674%,0.000% 76.945%)"},{"src":"40029-v1.png","width":119.153,"height":104.471,"top":-39.471,"left":-33.077,"mirror":false,"vehicleDirection":"SW","frame":{"x":442,"y":47,"width":422,"height":370,"sheetWidth":1774,"sheetHeight":887},"frameClipPath":"polygon(0.000% 73.243%,2.133% 63.784%,2.607% 62.162%,3.081% 61.081%,17.299% 30.000%,17.773% 29.189%,18.483% 28.378%,19.431% 27.568%,50.474% 2.703%,51.185% 2.162%,52.607% 1.351%,54.028% 0.811%,54.976% 0.541%,56.161% 0.270%,59.242% 0.000%,61.374% 0.000%,65.166% 0.270%,67.299% 0.541%,68.957% 0.811%,70.379% 1.081%,72.512% 1.622%,75.355% 2.432%,77.014% 2.973%,78.436% 3.514%,80.095% 4.324%,81.991% 5.405%,83.412% 6.757%,83.886% 7.297%,84.597% 8.378%,85.071% 9.189%,85.545% 10.270%,92.180% 26.216%,96.445% 38.649%,99.052% 46.757%,99.526% 48.378%,99.763% 49.459%,100.000% 50.811%,100.000% 53.784%,98.341% 66.216%,98.104% 67.838%,97.867% 68.919%,97.630% 69.730%,97.156% 71.081%,96.682% 72.162%,95.972% 73.514%,94.313% 75.676%,93.602% 76.486%,66.588% 97.838%,65.877% 98.378%,63.507% 99.730%,62.559% 100.000%,58.057% 100.000%,56.872% 99.730%,40.047% 95.676%,11.611% 88.378%,10.664% 88.108%,9.242% 87.568%,8.294% 87.027%,7.583% 86.486%,2.844% 82.432%,1.422% 80.811%,0.474% 79.189%,0.000% 77.568%)"}]};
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
  const HEAD_IMAGES = {"canvas/mall/assets/wear/scarfw.png":[85,70,85,70],"assets/wear/community/directions/scarfw/sw.svg":[100,109,100,109],"assets/wear/community/directions/scarfw/e.png":[120,132,120,132],"assets/wear/community/directions/scarfw/nw.png":[120,152,120,152],"assets/wear/community/directions/scarfw/n.png":[120,183,120,183],"canvas/mall/assets/wear/custom/10022/s.png":[232,234,232,234],"canvas/mall/assets/wear/custom/10022/se.png":[351,374,351,374],"canvas/mall/assets/wear/custom/10022/e.png":[354,420,354,420],"canvas/mall/assets/wear/custom/10022/ne.png":[356,403,356,403],"canvas/mall/assets/wear/custom/10022/n.png":[232,237,232,237],"canvas/mall/assets/wear/custom/10022/nw.png":[356,403,356,403],"canvas/mall/assets/wear/custom/10022/w.png":[354,420,354,420],"canvas/mall/assets/wear/custom/10022/sw.png":[351,374,351,374],"canvas/mall/assets/wear/custom/snail_hat/s.png":[198,162,198,162],"canvas/mall/assets/wear/custom/snail_hat/se.png":[181,162,181,162],"canvas/mall/assets/wear/custom/snail_hat/e.png":[95,94,95,94],"canvas/mall/assets/wear/custom/snail_hat/ne.png":[185,163,185,163],"canvas/mall/assets/wear/custom/snail_hat/n.png":[190,162,190,162],"canvas/mall/assets/wear/custom/snail_hat/nw.png":[185,163,185,163],"canvas/mall/assets/wear/custom/snail_hat/w.png":[95,94,95,94],"canvas/mall/assets/wear/custom/snail_hat/sw.png":[181,162,181,162],"assets/wear/10050.png":[590,514,590,514],"canvas/mall/assets/wear/community/preview-page01-v1.png:863:465":[1254,1254,317,331],"canvas/mall/assets/wear/custom/10084/s.png":[200,180,200,180],"canvas/mall/assets/wear/custom/10084/se.png":[200,113,200,113],"canvas/mall/assets/wear/custom/10084/e.png":[200,120,200,120],"canvas/mall/assets/wear/custom/10084/ne.png":[200,174,200,174],"canvas/mall/assets/wear/custom/10084/n.png":[200,218,200,218],"canvas/mall/assets/wear/custom/10084/nw.png":[200,174,200,174],"canvas/mall/assets/wear/custom/10084/w.png":[200,120,200,120],"canvas/mall/assets/wear/custom/10084/sw.png":[200,113,200,113],"canvas/mall/assets/wear/custom/zhihuihuapen/s.png":[117,136,117,136],"canvas/mall/assets/wear/custom/zhihuihuapen/se.png":[180,230,180,230],"canvas/mall/assets/wear/custom/zhihuihuapen/e.png":[186,274,186,274],"canvas/mall/assets/wear/custom/zhihuihuapen/ne.png":[180,227,180,227],"canvas/mall/assets/wear/custom/zhihuihuapen/n.png":[117,136,117,136],"canvas/mall/assets/wear/custom/zhihuihuapen/nw.png":[180,227,180,227],"canvas/mall/assets/wear/custom/zhihuihuapen/w.png":[186,274,186,274],"canvas/mall/assets/wear/custom/zhihuihuapen/sw.png":[180,230,180,230],"canvas/mall/assets/wear/custom/10114/s.png":[160,73,160,73],"canvas/mall/assets/wear/custom/10114/se.png":[160,73,160,73],"canvas/mall/assets/wear/custom/10114/e.png":[160,73,160,73],"canvas/mall/assets/wear/custom/10114/ne.png":[160,73,160,73],"canvas/mall/assets/wear/custom/10114/n.png":[160,73,160,73],"canvas/mall/assets/wear/custom/10114/nw.png":[160,73,160,73],"canvas/mall/assets/wear/custom/10114/w.png":[160,73,160,73],"canvas/mall/assets/wear/custom/10114/sw.png":[160,73,160,73],"assets/wear/community/10115-v1.png":[1374,1145,1374,1145],"assets/wear/community/directions/10115/se-v1.png":[1374,1145,1374,1145],"assets/wear/community/directions/10115/e-v1.png":[1374,1145,1374,1145],"assets/wear/community/directions/10115/ne-v1.png":[1374,1145,1374,1145],"assets/wear/community/directions/10115/n-v1.png":[1374,1145,1374,1145],"assets/wear/community/directions/10115/nw-v1.png":[1374,1145,1374,1145],"assets/wear/community/directions/10115/w-v1.png":[1374,1145,1374,1145],"assets/wear/community/directions/10115/sw-v1.png":[1374,1145,1374,1145],"assets/wear/community/10116-v1.png":[1536,1024,1536,1024],"assets/wear/community/directions/10116/se-v1.png":[1254,1254,1254,1254],"assets/wear/community/directions/10116/e-v1.png":[1254,1254,1254,1254],"assets/wear/community/directions/10116/ne-v1.png":[1536,1024,1536,1024],"assets/wear/community/directions/10116/n-v1.png":[1536,1024,1536,1024],"assets/wear/community/directions/10116/nw-v1.png":[1254,1254,1254,1254],"assets/wear/community/directions/10116/w-v1.png":[1254,1254,1254,1254],"assets/wear/community/directions/10116/sw-v1.png":[1312,1199,1312,1199],"assets/wear/community/10117-v1.png":[1536,1024,1536,1024],"assets/wear/community/directions/10117/se-v1.png":[1536,1024,1536,1024],"assets/wear/community/directions/10117/e-v1.png":[1536,1024,1536,1024],"assets/wear/community/directions/10117/ne-v1.png":[1536,1024,1536,1024],"assets/wear/community/directions/10117/n-v1.png":[1536,1024,1536,1024],"assets/wear/community/directions/10117/nw-v1.png":[1536,1024,1536,1024],"assets/wear/community/directions/10117/w-v1.png":[1536,1024,1536,1024],"assets/wear/community/directions/10117/sw-v1.png":[1536,1024,1536,1024],"assets/wear/community/10118-v1.png":[1312,1199,1312,1199],"assets/wear/community/directions/10118/se-v1.png":[1312,1199,1312,1199],"assets/wear/community/directions/10118/e-v1.png":[1312,1199,1312,1199],"assets/wear/community/directions/10118/ne-v1.png":[1312,1199,1312,1199],"assets/wear/community/directions/10118/n-v1.png":[1312,1199,1312,1199],"assets/wear/community/directions/10118/nw-v1.png":[1312,1199,1312,1199],"assets/wear/community/directions/10118/w-v1.png":[1312,1199,1312,1199],"assets/wear/community/directions/10118/sw-v1.png":[1312,1199,1312,1199],"canvas/mall/assets/wear/custom/sunflower/s.png":[118,123,118,123],"canvas/mall/assets/wear/custom/sunflower/se.png":[141,122,141,122],"canvas/mall/assets/wear/custom/sunflower/e.png":[131,113,131,113],"canvas/mall/assets/wear/custom/sunflower/ne.png":[139,122,139,122],"canvas/mall/assets/wear/custom/sunflower/n.png":[118,120,118,120],"canvas/mall/assets/wear/custom/sunflower/nw.png":[135,122,135,122],"canvas/mall/assets/wear/custom/sunflower/w.png":[131,113,131,113],"canvas/mall/assets/wear/custom/sunflower/sw.png":[181,162,181,162],"assets/wear/community/10121-v1.png":[1536,1024,1536,1024],"assets/wear/community/directions/10121/se-v1.png":[1536,1024,1536,1024],"assets/wear/community/directions/10121/e-v1.png":[1536,1024,1536,1024],"assets/wear/community/directions/10121/ne-v1.png":[1536,1024,1536,1024],"assets/wear/community/directions/10121/n-v1.png":[1536,1024,1536,1024],"assets/wear/community/directions/10121/nw-v1.png":[1536,1024,1536,1024],"assets/wear/community/directions/10121/w-v1.png":[1536,1024,1536,1024],"assets/wear/community/directions/10121/sw-v1.png":[1536,1024,1536,1024],"canvas/mall/assets/wear/community/preview-page01-v1.png:448:485":[1254,1254,357,300],"canvas/mall/assets/wear/custom/10162/s.png":[162,59,162,59],"canvas/mall/assets/wear/custom/10162/se.png":[162,59,162,59],"canvas/mall/assets/wear/custom/10162/e.png":[162,59,162,59],"canvas/mall/assets/wear/custom/10162/ne.png":[162,59,162,59],"canvas/mall/assets/wear/custom/10162/n.png":[162,59,162,59],"canvas/mall/assets/wear/custom/10162/nw.png":[162,59,162,59],"canvas/mall/assets/wear/custom/10162/w.png":[162,59,162,59],"canvas/mall/assets/wear/custom/10162/sw.png":[162,59,162,59],"canvas/mall/assets/wear/community/preview-page05-v1.png:17:517":[1254,1254,406,290],"canvas/mall/assets/wear/community/preview-page01-v1.png:39:856":[1254,1254,360,318],"canvas/mall/assets/wear/custom/baozi/s.png":[60,50,60,50],"canvas/mall/assets/wear/custom/baozi/se.png":[60,50,60,50],"canvas/mall/assets/wear/custom/baozi/e.png":[60,50,60,50],"canvas/mall/assets/wear/custom/baozi/ne.png":[60,50,60,50],"canvas/mall/assets/wear/custom/baozi/n.png":[60,50,60,50],"canvas/mall/assets/wear/custom/baozi/nw.png":[60,50,60,50],"canvas/mall/assets/wear/custom/baozi/w.png":[60,50,60,50],"canvas/mall/assets/wear/custom/baozi/sw.png":[60,50,60,50],"canvas/mall/assets/wear/custom/10182/s.png":[78,100,78,100],"canvas/mall/assets/wear/custom/10182/se.png":[78,100,78,100],"canvas/mall/assets/wear/custom/10182/e.png":[78,100,78,100],"canvas/mall/assets/wear/custom/10182/ne.png":[78,100,78,100],"canvas/mall/assets/wear/custom/10182/n.png":[78,100,78,100],"canvas/mall/assets/wear/custom/10182/nw.png":[78,100,78,100],"canvas/mall/assets/wear/custom/10182/w.png":[78,100,78,100],"canvas/mall/assets/wear/custom/10182/sw.png":[78,100,78,100],"canvas/mall/assets/wear/community/preview-page02-v1.png:19:110":[1254,1254,418,322],"canvas/mall/assets/wear/community/preview-page05-v1.png:15:902":[1254,1254,409,295],"assets/wear/10237.png":[597,532,597,532],"canvas/mall/assets/wear/community/preview-page05-v1.png:441:538":[1254,1254,358,244],"canvas/mall/assets/wear/community/preview-page05-v1.png:830:103":[1254,1254,405,279],"canvas/mall/assets/wear/community/preview-page05-v1.png:458:30":[1254,1254,337,387],"canvas/mall/assets/wear/community/preview-page05-v1.png:6:87":[1254,1254,435,296],"canvas/mall/assets/wear/community/preview-page01-v1.png:443:887":[1254,1254,367,274],"assets/wear/crystal-shop/10264-front-v1.png":[1536,1024,1536,1024],"assets/wear/crystal-shop/10268-front-v1.png":[1536,1024,1536,1024],"assets/wear/crystal-shop/10270-front-v1.png":[1536,1024,1536,1024],"canvas/mall/assets/wear/community/preview-page02-v1.png:473:61":[1254,1254,350,379],"life/episode2/craft-cap-10276.png":[160,144,160,144],"life/episode2/craft-cap-10277.png":[160,130,160,130],"life/episode2/craft-cap-10278.png":[160,132,160,132],"life/episode2/craft-cap-10310.png":[146,160,146,160],"life/episode2/craft-cap-10311.png":[160,160,160,160],"canvas/mall/assets/wear/custom/10318/s.png":[147,123,147,123],"canvas/mall/assets/wear/custom/10318/se.png":[147,123,147,123],"canvas/mall/assets/wear/custom/10318/e.png":[147,123,147,123],"canvas/mall/assets/wear/custom/10318/ne.png":[147,123,147,123],"canvas/mall/assets/wear/custom/10318/n.png":[147,123,147,123],"canvas/mall/assets/wear/custom/10318/nw.png":[147,123,147,123],"canvas/mall/assets/wear/custom/10318/w.png":[147,123,147,123],"canvas/mall/assets/wear/custom/10318/sw.png":[147,123,147,123],"assets/wear/community/10353-v1.png":[1024,1536,1024,1536],"assets/wear/community/directions/10353/se-v1.png":[1024,1536,1024,1536],"assets/wear/community/directions/10353/e-v1.png":[1024,1536,1024,1536],"assets/wear/community/directions/10353/ne-v1.png":[1024,1536,1024,1536],"assets/wear/community/directions/10353/n-v1.png":[1024,1536,1024,1536],"assets/wear/community/directions/10353/nw-v1.png":[1024,1536,1024,1536],"assets/wear/community/directions/10353/w-v1.png":[1024,1536,1024,1536],"assets/wear/community/directions/10353/sw-v1.png":[1024,1536,1024,1536],"assets/wear/crystal-shop/10354-front-v1.png":[1536,1024,1536,1024],"assets/wear/crystal-shop/10355-front-v1.png":[1372,1147,1372,1147],"assets/wear/crystal-shop/10356-front-v1.png":[1312,1199,1312,1199],"canvas/mall/assets/wear/community/preview-page01-v1.png:460:72":[1254,1254,334,340],"canvas/mall/assets/wear/custom/aquarius/s.png":[138,124,138,124],"canvas/mall/assets/wear/custom/aquarius/se.png":[120,118,120,118],"canvas/mall/assets/wear/custom/aquarius/e.png":[117,129,117,129],"canvas/mall/assets/wear/custom/aquarius/ne.png":[154,132,154,132],"canvas/mall/assets/wear/custom/aquarius/n.png":[135,134,135,134],"canvas/mall/assets/wear/custom/aquarius/nw.png":[124,148,124,148],"canvas/mall/assets/wear/custom/aquarius/w.png":[141,140,141,140],"canvas/mall/assets/wear/custom/aquarius/sw.png":[139,127,139,127],"canvas/mall/assets/wear/community/preview-page01-v1.png:36:99":[1254,1254,369,302],"canvas/mall/assets/wear/custom/MJ/s.png":[113,109,113,109],"canvas/mall/assets/wear/custom/MJ/se.png":[113,109,113,109],"canvas/mall/assets/wear/custom/MJ/e.png":[113,109,113,109],"canvas/mall/assets/wear/custom/MJ/ne.png":[113,109,113,109],"canvas/mall/assets/wear/custom/MJ/n.png":[113,109,113,109],"canvas/mall/assets/wear/custom/MJ/nw.png":[113,109,113,109],"canvas/mall/assets/wear/custom/MJ/w.png":[113,109,113,109],"canvas/mall/assets/wear/custom/MJ/sw.png":[113,109,113,109],"canvas/mall/assets/wear/custom/beegift/s.png":[225,205,225,205],"canvas/mall/assets/wear/custom/beegift/se.png":[111,101,111,101],"canvas/mall/assets/wear/custom/beegift/e.png":[114,106,114,106],"canvas/mall/assets/wear/custom/beegift/ne.png":[113,98,113,98],"canvas/mall/assets/wear/custom/beegift/n.png":[225,205,225,205],"canvas/mall/assets/wear/custom/beegift/nw.png":[116,101,116,101],"canvas/mall/assets/wear/custom/beegift/w.png":[94,91,94,91],"canvas/mall/assets/wear/custom/beegift/sw.png":[112,103,112,103],"canvas/mall/assets/wear/custom/blackmj/s.png":[113,109,113,109],"canvas/mall/assets/wear/custom/blackmj/se.png":[113,109,113,109],"canvas/mall/assets/wear/custom/blackmj/e.png":[113,109,113,109],"canvas/mall/assets/wear/custom/blackmj/ne.png":[113,109,113,109],"canvas/mall/assets/wear/custom/blackmj/n.png":[113,109,113,109],"canvas/mall/assets/wear/custom/blackmj/nw.png":[113,109,113,109],"canvas/mall/assets/wear/custom/blackmj/w.png":[113,109,113,109],"canvas/mall/assets/wear/custom/blackmj/sw.png":[113,109,113,109],"canvas/mall/assets/wear/custom/bohemao/s.png":[113,109,113,109],"canvas/mall/assets/wear/custom/bohemao/se.png":[113,109,113,109],"canvas/mall/assets/wear/custom/bohemao/e.png":[113,109,113,109],"canvas/mall/assets/wear/custom/bohemao/ne.png":[113,109,113,109],"canvas/mall/assets/wear/custom/bohemao/n.png":[113,109,113,109],"canvas/mall/assets/wear/custom/bohemao/nw.png":[113,109,113,109],"canvas/mall/assets/wear/custom/bohemao/w.png":[113,109,113,109],"canvas/mall/assets/wear/custom/bohemao/sw.png":[113,109,113,109],"canvas/mall/assets/wear/custom/caomei/s.png":[137,140,137,140],"canvas/mall/assets/wear/custom/caomei/se.png":[150,135,150,135],"canvas/mall/assets/wear/custom/caomei/e.png":[136,128,136,128],"canvas/mall/assets/wear/custom/caomei/ne.png":[150,135,150,135],"canvas/mall/assets/wear/custom/caomei/n.png":[137,135,137,135],"canvas/mall/assets/wear/custom/caomei/nw.png":[150,135,150,135],"canvas/mall/assets/wear/custom/caomei/w.png":[136,128,136,128],"canvas/mall/assets/wear/custom/caomei/sw.png":[150,135,150,135],"canvas/mall/assets/wear/custom/cattle/s.png":[130,119,130,119],"canvas/mall/assets/wear/custom/cattle/se.png":[130,127,130,127],"canvas/mall/assets/wear/custom/cattle/e.png":[130,129,130,129],"canvas/mall/assets/wear/custom/cattle/ne.png":[130,128,130,128],"canvas/mall/assets/wear/custom/cattle/n.png":[130,130,130,130],"canvas/mall/assets/wear/custom/cattle/nw.png":[130,127,130,127],"canvas/mall/assets/wear/custom/cattle/w.png":[130,128,130,128],"canvas/mall/assets/wear/custom/cattle/sw.png":[130,134,130,134],"canvas/mall/assets/wear/custom/cpkj/s.png":[131,113,131,113],"canvas/mall/assets/wear/custom/cpkj/se.png":[127,115,127,115],"canvas/mall/assets/wear/custom/cpkj/e.png":[169,163,169,163],"canvas/mall/assets/wear/custom/cpkj/ne.png":[117,116,117,116],"canvas/mall/assets/wear/custom/cpkj/n.png":[131,118,131,118],"canvas/mall/assets/wear/custom/cpkj/nw.png":[123,118,123,118],"canvas/mall/assets/wear/custom/cpkj/w.png":[141,136,141,136],"canvas/mall/assets/wear/custom/cpkj/sw.png":[127,115,127,115],"canvas/mall/assets/wear/custom/cpky/s.png":[126,113,126,113],"canvas/mall/assets/wear/custom/cpky/se.png":[121,111,121,111],"canvas/mall/assets/wear/custom/cpky/e.png":[98,91,98,91],"canvas/mall/assets/wear/custom/cpky/ne.png":[120,105,120,105],"canvas/mall/assets/wear/custom/cpky/n.png":[133,107,133,107],"canvas/mall/assets/wear/custom/cpky/nw.png":[119,107,119,107],"canvas/mall/assets/wear/custom/cpky/w.png":[115,107,115,107],"canvas/mall/assets/wear/custom/cpky/sw.png":[120,113,120,113],"canvas/mall/assets/wear/custom/diaochan/s.png":[239,242,239,242],"canvas/mall/assets/wear/custom/diaochan/se.png":[191,193,191,193],"canvas/mall/assets/wear/custom/diaochan/e.png":[89,193,89,193],"canvas/mall/assets/wear/custom/diaochan/ne.png":[174,235,174,235],"canvas/mall/assets/wear/custom/diaochan/n.png":[210,198,210,198],"canvas/mall/assets/wear/custom/diaochan/nw.png":[177,204,177,204],"canvas/mall/assets/wear/custom/diaochan/w.png":[81,186,81,186],"canvas/mall/assets/wear/custom/diaochan/sw.png":[169,194,169,194],"canvas/mall/assets/wear/custom/happy_game/s.png":[113,112,113,112],"canvas/mall/assets/wear/custom/happy_game/se.png":[176,176,176,176],"canvas/mall/assets/wear/custom/happy_game/e.png":[151,173,151,173],"canvas/mall/assets/wear/custom/happy_game/ne.png":[164,180,164,180],"canvas/mall/assets/wear/custom/happy_game/n.png":[168,170,168,170],"canvas/mall/assets/wear/custom/happy_game/nw.png":[154,157,154,157],"canvas/mall/assets/wear/custom/happy_game/w.png":[139,152,139,152],"canvas/mall/assets/wear/custom/happy_game/sw.png":[172,178,172,178],"canvas/mall/assets/wear/custom/konglong/s.png":[61,54,61,54],"canvas/mall/assets/wear/custom/konglong/se.png":[61,54,61,54],"canvas/mall/assets/wear/custom/konglong/e.png":[61,54,61,54],"canvas/mall/assets/wear/custom/konglong/ne.png":[61,54,61,54],"canvas/mall/assets/wear/custom/konglong/n.png":[61,54,61,54],"canvas/mall/assets/wear/custom/konglong/nw.png":[61,54,61,54],"canvas/mall/assets/wear/custom/konglong/w.png":[61,54,61,54],"canvas/mall/assets/wear/custom/konglong/sw.png":[61,54,61,54],"canvas/mall/assets/wear/custom/kucha/s.png":[163,121,163,121],"canvas/mall/assets/wear/custom/kucha/se.png":[107,64,107,64],"canvas/mall/assets/wear/custom/kucha/e.png":[128,81,128,81],"canvas/mall/assets/wear/custom/kucha/ne.png":[130,90,130,90],"canvas/mall/assets/wear/custom/kucha/n.png":[164,112,164,112],"canvas/mall/assets/wear/custom/kucha/nw.png":[142,89,142,89],"canvas/mall/assets/wear/custom/kucha/w.png":[130,82,130,82],"canvas/mall/assets/wear/custom/kucha/sw.png":[164,110,164,110],"canvas/mall/assets/wear/custom/liubei/s.png":[134,119,134,119],"canvas/mall/assets/wear/custom/liubei/se.png":[138,130,138,130],"canvas/mall/assets/wear/custom/liubei/e.png":[85,159,85,159],"canvas/mall/assets/wear/custom/liubei/ne.png":[93,93,93,93],"canvas/mall/assets/wear/custom/liubei/n.png":[125,107,125,107],"canvas/mall/assets/wear/custom/liubei/nw.png":[93,93,93,93],"canvas/mall/assets/wear/custom/liubei/w.png":[84,159,84,159],"canvas/mall/assets/wear/custom/liubei/sw.png":[128,120,128,120],"canvas/mall/assets/wear/custom/n95/s.png":[137,30,137,30],"canvas/mall/assets/wear/custom/n95/se.png":[116,40,116,40],"canvas/mall/assets/wear/custom/n95/e.png":[149,40,149,40],"canvas/mall/assets/wear/custom/n95/ne.png":[1,1,1,1],"canvas/mall/assets/wear/custom/n95/n.png":[137,30,137,30],"canvas/mall/assets/wear/custom/n95/nw.png":[1,1,1,1],"canvas/mall/assets/wear/custom/n95/w.png":[149,40,149,40],"canvas/mall/assets/wear/custom/n95/sw.png":[116,40,116,40],"canvas/mall/assets/wear/custom/share/s.png":[342,231,342,231],"canvas/mall/assets/wear/custom/share/se.png":[262,222,262,222],"canvas/mall/assets/wear/custom/share/e.png":[191,228,191,228],"canvas/mall/assets/wear/custom/share/ne.png":[247,221,247,221],"canvas/mall/assets/wear/custom/share/n.png":[237,200,237,200],"canvas/mall/assets/wear/custom/share/nw.png":[248,222,248,222],"canvas/mall/assets/wear/custom/share/w.png":[195,233,195,233],"canvas/mall/assets/wear/custom/share/sw.png":[262,222,262,222],"canvas/mall/assets/wear/custom/shunv/s.png":[189,171,189,171],"canvas/mall/assets/wear/custom/shunv/se.png":[153,117,153,117],"canvas/mall/assets/wear/custom/shunv/e.png":[117,107,117,107],"canvas/mall/assets/wear/custom/shunv/ne.png":[151,117,151,117],"canvas/mall/assets/wear/custom/shunv/n.png":[216,195,216,195],"canvas/mall/assets/wear/custom/shunv/nw.png":[151,117,151,117],"canvas/mall/assets/wear/custom/shunv/w.png":[117,107,117,107],"canvas/mall/assets/wear/custom/shunv/sw.png":[153,117,153,117],"canvas/mall/assets/wear/custom/simayi/s.png":[212,211,212,211],"canvas/mall/assets/wear/custom/simayi/se.png":[164,211,164,211],"canvas/mall/assets/wear/custom/simayi/e.png":[90,167,90,167],"canvas/mall/assets/wear/custom/simayi/ne.png":[148,169,148,169],"canvas/mall/assets/wear/custom/simayi/n.png":[190,210,190,210],"canvas/mall/assets/wear/custom/simayi/nw.png":[219,281,219,281],"canvas/mall/assets/wear/custom/simayi/w.png":[87,211,87,211],"canvas/mall/assets/wear/custom/simayi/sw.png":[185,211,185,211],"canvas/mall/assets/wear/custom/sunbottle/s.png":[126,165,126,165],"canvas/mall/assets/wear/custom/sunbottle/se.png":[126,165,126,165],"canvas/mall/assets/wear/custom/sunbottle/e.png":[126,165,126,165],"canvas/mall/assets/wear/custom/sunbottle/ne.png":[126,165,126,165],"canvas/mall/assets/wear/custom/sunbottle/n.png":[126,165,126,165],"canvas/mall/assets/wear/custom/sunbottle/nw.png":[126,165,126,165],"canvas/mall/assets/wear/custom/sunbottle/w.png":[126,165,126,165],"canvas/mall/assets/wear/custom/sunbottle/sw.png":[126,165,126,165],"canvas/mall/assets/wear/custom/tiger/s.png":[384,351,384,351],"canvas/mall/assets/wear/custom/tiger/se.png":[414,344,414,344],"canvas/mall/assets/wear/custom/tiger/e.png":[387,322,387,322],"canvas/mall/assets/wear/custom/tiger/ne.png":[356,315,356,315],"canvas/mall/assets/wear/custom/tiger/n.png":[343,393,343,393],"canvas/mall/assets/wear/custom/tiger/nw.png":[356,315,356,315],"canvas/mall/assets/wear/custom/tiger/w.png":[387,322,387,322],"canvas/mall/assets/wear/custom/tiger/sw.png":[414,344,414,344],"canvas/mall/assets/wear/custom/touzi/s.png":[122,119,122,119],"canvas/mall/assets/wear/custom/touzi/se.png":[149,142,149,142],"canvas/mall/assets/wear/custom/touzi/e.png":[168,173,168,173],"canvas/mall/assets/wear/custom/touzi/ne.png":[171,165,171,165],"canvas/mall/assets/wear/custom/touzi/n.png":[154,152,154,152],"canvas/mall/assets/wear/custom/touzi/nw.png":[161,152,161,152],"canvas/mall/assets/wear/custom/touzi/w.png":[153,139,153,139],"canvas/mall/assets/wear/custom/touzi/sw.png":[166,152,166,152],"canvas/mall/assets/wear/custom/tuzhu/s.png":[185,187,185,187],"canvas/mall/assets/wear/custom/tuzhu/se.png":[185,187,185,187],"canvas/mall/assets/wear/custom/tuzhu/e.png":[185,187,185,187],"canvas/mall/assets/wear/custom/tuzhu/ne.png":[185,187,185,187],"canvas/mall/assets/wear/custom/tuzhu/n.png":[185,187,185,187],"canvas/mall/assets/wear/custom/tuzhu/nw.png":[185,187,185,187],"canvas/mall/assets/wear/custom/tuzhu/w.png":[185,187,185,187],"canvas/mall/assets/wear/custom/tuzhu/sw.png":[185,187,185,187],"canvas/mall/assets/wear/custom/xiahouyuan/s.png":[159,154,159,154],"canvas/mall/assets/wear/custom/xiahouyuan/se.png":[165,205,165,205],"canvas/mall/assets/wear/custom/xiahouyuan/e.png":[85,154,85,154],"canvas/mall/assets/wear/custom/xiahouyuan/ne.png":[124,154,124,154],"canvas/mall/assets/wear/custom/xiahouyuan/n.png":[127,123,127,123],"canvas/mall/assets/wear/custom/xiahouyuan/nw.png":[139,153,139,153],"canvas/mall/assets/wear/custom/xiahouyuan/w.png":[65,154,65,154],"canvas/mall/assets/wear/custom/xiahouyuan/sw.png":[139,153,139,153],"canvas/mall/assets/wear/custom/xigua/s.png":[113,109,113,109],"canvas/mall/assets/wear/custom/xigua/se.png":[113,109,113,109],"canvas/mall/assets/wear/custom/xigua/e.png":[113,109,113,109],"canvas/mall/assets/wear/custom/xigua/ne.png":[113,109,113,109],"canvas/mall/assets/wear/custom/xigua/n.png":[113,109,113,109],"canvas/mall/assets/wear/custom/xigua/nw.png":[113,109,113,109],"canvas/mall/assets/wear/custom/xigua/w.png":[113,109,113,109],"canvas/mall/assets/wear/custom/xigua/sw.png":[113,109,113,109],"canvas/mall/assets/wear/custom/zhangfeii/s.png":[185,182,185,182],"canvas/mall/assets/wear/custom/zhangfeii/se.png":[139,175,139,175],"canvas/mall/assets/wear/custom/zhangfeii/e.png":[82,191,82,191],"canvas/mall/assets/wear/custom/zhangfeii/ne.png":[139,175,139,175],"canvas/mall/assets/wear/custom/zhangfeii/n.png":[180,172,180,172],"canvas/mall/assets/wear/custom/zhangfeii/nw.png":[139,175,139,175],"canvas/mall/assets/wear/custom/zhangfeii/w.png":[82,191,82,191],"canvas/mall/assets/wear/custom/zhangfeii/sw.png":[139,175,139,175],"canvas/mall/assets/wear/custom/zhenji/s.png":[178,174,178,174],"canvas/mall/assets/wear/custom/zhenji/se.png":[180,231,180,231],"canvas/mall/assets/wear/custom/zhenji/e.png":[187,348,187,348],"canvas/mall/assets/wear/custom/zhenji/ne.png":[180,231,180,231],"canvas/mall/assets/wear/custom/zhenji/n.png":[178,174,178,174],"canvas/mall/assets/wear/custom/zhenji/nw.png":[152,173,152,173],"canvas/mall/assets/wear/custom/zhenji/w.png":[137,349,137,349],"canvas/mall/assets/wear/custom/zhenji/sw.png":[152,173,152,173],"canvas/mall/assets/wear/custom/zhoutai/s.png":[148,154,148,154],"canvas/mall/assets/wear/custom/zhoutai/se.png":[172,230,172,230],"canvas/mall/assets/wear/custom/zhoutai/e.png":[191,368,191,368],"canvas/mall/assets/wear/custom/zhoutai/ne.png":[178,204,178,204],"canvas/mall/assets/wear/custom/zhoutai/n.png":[148,154,148,154],"canvas/mall/assets/wear/custom/zhoutai/nw.png":[172,204,172,204],"canvas/mall/assets/wear/custom/zhoutai/w.png":[91,231,91,231],"canvas/mall/assets/wear/custom/zhoutai/sw.png":[172,204,172,204],"canvas/mall/assets/wear/custom/zhugeliang/s.png":[142,179,142,179],"canvas/mall/assets/wear/custom/zhugeliang/se.png":[175,285,175,285],"canvas/mall/assets/wear/custom/zhugeliang/e.png":[190,476,190,476],"canvas/mall/assets/wear/custom/zhugeliang/ne.png":[175,285,175,285],"canvas/mall/assets/wear/custom/zhugeliang/n.png":[142,179,142,179],"canvas/mall/assets/wear/custom/zhugeliang/nw.png":[168,238,168,238],"canvas/mall/assets/wear/custom/zhugeliang/w.png":[145,475,145,475],"canvas/mall/assets/wear/custom/zhugeliang/sw.png":[162,238,162,238],"canvas/mall/assets/wear/custom/zztest/s.png":[1856,2048,1856,2048],"canvas/mall/assets/wear/custom/zztest/se.png":[2048,2048,2048,2048],"canvas/mall/assets/wear/custom/zztest/e.png":[2048,2048,2048,2048],"canvas/mall/assets/wear/custom/zztest/ne.png":[2048,2048,2048,2048],"canvas/mall/assets/wear/custom/zztest/n.png":[2048,2048,2048,2048],"canvas/mall/assets/wear/custom/zztest/nw.png":[2048,2048,2048,2048],"canvas/mall/assets/wear/custom/zztest/w.png":[2048,2048,2048,2048],"canvas/mall/assets/wear/custom/zztest/sw.png":[2048,2048,2048,2048]};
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
    '10267':{prefix:'canvas/ghost-party/witch-',width:62},springArtist:{prefix:'canvas/paint/artist-',width:52}};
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
    layer.style.filter=cfg?.attachmentRole==='vehicle'?paintFilter(paint):'';
    if(cfg?.attachmentRole){sprite.dataset.attachmentRole=cfg.attachmentRole;layer.dataset.attachmentRole=cfg.attachmentRole;}
    else{delete sprite.dataset.attachmentRole;delete layer.dataset.attachmentRole;}
    if(cfg?.attachmentRole==='effect'&&['10181','10111','meiying_b','10190'].includes(cfg.id))sprite.dataset.phantom='1';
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
    ...['12124','12067','16025','12102','12137','16029','16024','12121','16012','16023','12044','12052','16006','16007','16008','16009','16016','16017','16018','16019','12040','16013','16014'].map(id=>[id,'UI/item/'+id+'.svg']),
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
        if((/^1600[6-9]$/.test(id)||['12067','12102','12137','16012','16023','16029','12139','12108'].includes(id))&&value[3]!==undefined&&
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
      if(kind==='caps'&&['10181','10111','meiying_b','10190'].includes(id)){
        item.phantom=true;item.description='召唤魅影后，可从地图直飞恐龙岛。';
        if(id==='10181'&&value[4]==='phantom-book-v1'&&Number.isSafeInteger(value[3]))item.rentedUntil=value[3];
        if(id==='10190'&&value[4]==='envoy-whistle-v1'&&Number.isSafeInteger(value[3])){
          item.rentedUntil=value[3];item.envoyRide=true;
          item.description='密使专属，召唤魅影后可直飞恐龙岛。';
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
      if(kind==='items'&&id==='12139')item.description='戴小蜜蜂帽给朋友家的小花授粉获得。1 罐蜂蜜可换 1 张蜂王卡。';
      if(kind==='items'&&id==='12108')item.description='请朋友给自家小花授粉，再摘果实。2 颗果实可换 1 张蜂王卡。';
      if(kind==='items'&&id==='16025')item.description='敌方能量中心圈油获得。可以回本队营地加油，或到火焰山卖给七大大，每桶 10 盒币。';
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
      ? (row.cloak?'隐身斗篷 · 半透明 · ':row.racer?'赛车英雄会 · ':row.envoyRide?'密使灵哨 · 可直飞恐龙岛 · ':row.phantom?'召唤后可从地图直飞恐龙岛 · ':row.memory?'捕捉记忆 · 荣誉墙可再次借戴 · ':row.whisper?'密语行动 · 训练营可换队 · ':row.knight?'赛车场 · 点击其他骑士出招 · ':'码头租借 · ')+new Date(row.rentedUntil).toLocaleString('zh-CN',row.phantom||row.racer||row.cloak?{hour12:false,timeZone:'Asia/Shanghai'}:{hour12:false})+(row.phantom||row.racer||row.cloak?'（北京时间）':'')+(row.racer?' 到期':' 到期归还')
      : row.description || prop?.description || window.CAP_PACKS?.[PACK_ALIASES[row.id] || row.id]?.desc || window.BoxVideoWear?.description?.(row.id) || '';
    if (description.textContent) content.append(description);
    const ring=row.kind==='items'&&row.id==='12044'&&typeof window.BoxGame?.openCrystalBall==='function';
    const island=row.kind==='items'&&islandNotes.has(row.id)&&typeof window.BoxGame?.openIsland==='function';
    const growth=row.kind==='items'&&growthNotes.has(row.id)&&typeof window.BoxGame?.openGrowth==='function';
    const pearl=row.kind==='items'&&pearlNotes.has(row.id)&&typeof window.BoxGame?.openPearls==='function';
    const card=row.kind==='items'&&row.id==='12053'&&typeof window.BoxGame?.openCharge==='function';
    const hive=row.kind==='items'&&['12139','12108','16029'].includes(row.id)&&typeof window.BoxGame?.openBeeKing==='function';
    const energy=row.kind==='items'&&['12102','16025'].includes(row.id)&&typeof window.BoxGame?.openEnergy==='function';
    const memory=row.kind==='items'&&row.id==='12137'&&typeof window.BoxGame?.openMedals==='function';
    const urgent=row.kind==='items'&&row.id==='12124'&&typeof window.BoxGame?.openMariana==='function';
    const luck=row.kind==='items'&&row.id==='12013'&&typeof window.BoxGame?.openBlessings==='function';
    const club=row.kind==='items'&&row.id==='12067'&&typeof window.BoxGame?.openKuntaClub==='function';
    const secret=row.kind==='items'&&row.id==='16024'&&typeof window.BoxGame?.openWhisper==='function';
    const candy=row.kind==='items'&&row.id==='16023'&&typeof window.BoxGame?.openCandy==='function';
    const red=row.kind==='items'&&row.id==='16012'&&typeof window.BoxGame?.openRedRun==='function';
    const text = candy?'还有 '+row.count+' 颗，打开面板后再确认拆封。':red?'还有 '+row.count+' 个红包，打开面板后再确认拆封。':card?'还有 '+row.count+' 张卡，充电时才会扣除。':prop ? '还有 '+row.count+' 件，'+(prop.target==='camera'?'取景免费，拍照保存后才会扣除。':'选好目标后才会扣除。') : row.cloak&&isWearable?(isWorn?'要脱下这件隐身斗篷吗？':'要披上这件隐身斗篷吗？'):row.phantom&&isWearable?(isWorn?'要收起魅影吗？':'要召唤魅影吗？'): isWearable ? (row.kind === 'transports'
      ? (isWorn ? '要收起这个交通工具吗？' : '要使用这个交通工具吗？')
      : (isWorn ? '要卸下这顶盒帽吗？' : '要戴上这顶盒帽吗？'))
      : row.kind === 'transports' ? '交通工具预览' : row.kind === 'items' || row.kind === 'gems' ? '已放入你的背包。' : '盒帽预览';
    try {
      const yes = await prompt({title:row.name, text, content,
        buttons:urgent?['关闭','看告急信']:luck?['关闭','拆福袋']:club?['关闭','昆塔手册']:energy?['关闭',row.id==='16025'?'能量中心':'星星兑换']:memory?['关闭','荣誉墙']:hive?['关闭',row.id==='16029'?'选礼物':'蜂王卡']:secret?['关闭','训练营']:candy?['关闭','拆糖果']:red?['关闭','拆红包']:ring?['关闭','个性精灵']:island?['关闭','探险罗盘']:growth?['关闭',row.id==='12052'?'看身份证':row.id.startsWith('160')?'使用成长剂':'成长手册']:pearl?['关闭','找珍珠']:card?['关闭','小车充电']:prop ? ['关闭',prop.target==='camera'?'去拍照':'选择目标'] : isWearable ? ['再想想', row.cloak?(isWorn?'脱下':'披上'):row.phantom?(isWorn?'收起':'召唤'):isWorn ? '卸下' : row.kind === 'transports' ? '使用' : '戴上'] : ['关闭']});
      if(yes&&urgent&&token===previewToken&&inventoryVisible())return window.BoxGame.openMariana('bag');
      if(yes&&luck&&token===previewToken&&inventoryVisible())return window.BoxGame.openBlessings('bag');
      if(yes&&club&&token===previewToken&&inventoryVisible())return window.BoxGame.openKuntaClub();
      if(yes&&hive&&token===previewToken&&inventoryVisible())return window.BoxGame.openBeeKing(row.id);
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
