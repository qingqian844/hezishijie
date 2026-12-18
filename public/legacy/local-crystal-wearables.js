/* Static front layers for newly purchasable crystal hats. Existing native
 * source packs and previously fitted hats retain precedence in inventory. */
(function(root){'use strict';
const rows={"10355":{"src":"assets/wear/crystal-shop/10355-front-v1.png","width":102.9,"top":-29.9,"left":-34.25,"view":"static-front","provenance":"local-reference-reconstruction"},"10356":{"src":"assets/wear/crystal-shop/10356-front-v1.png","width":118.08,"top":-48.4,"left":-34.13,"view":"static-front","provenance":"local-reference-reconstruction"},"10354":{"src":"assets/wear/crystal-shop/10354-front-v1.png","width":145.92,"top":-41.4,"left":-48.15,"view":"static-front","provenance":"local-reference-reconstruction"},"10268":{"src":"assets/wear/crystal-shop/10268-front-v1.png","width":153.6,"top":-62,"left":-53,"view":"static-front","provenance":"local-reference-reconstruction"},"10270":{"src":"assets/wear/crystal-shop/10270-front-v1.png","width":138.24,"top":-45,"left":-44.12,"view":"static-front","provenance":"local-reference-reconstruction"},"10264":{"src":"assets/wear/crystal-shop/10264-front-v1.png","width":122.88,"top":-32,"left":-36.44,"view":"static-front","provenance":"local-reference-reconstruction"},"10366":{"src":"canvas/mall/assets/wear/community/preview-page01-v1.png","width":92,"top":-40,"left":-18.5,"view":"static-front","provenance":"existing-transparent-atlas","frame":{"x":36,"y":99,"width":369,"height":302,"sheetWidth":1254,"sheetHeight":1254}},"10358":{"src":"canvas/mall/assets/wear/community/preview-page01-v1.png","width":90,"top":-52,"left":-20,"view":"static-front","provenance":"existing-transparent-atlas","frame":{"x":460,"y":72,"width":334,"height":340,"sheetWidth":1254,"sheetHeight":1254}},"10141":{"src":"canvas/mall/assets/wear/community/preview-page01-v1.png","width":72,"top":-35,"left":-9.5,"view":"static-front","provenance":"existing-transparent-atlas","frame":{"x":448,"y":485,"width":357,"height":300,"sheetWidth":1254,"sheetHeight":1254}},"10055":{"src":"canvas/mall/assets/wear/community/preview-page01-v1.png","width":76,"top":-50,"left":-11.5,"view":"static-front","provenance":"existing-transparent-atlas","frame":{"x":863,"y":465,"width":317,"height":331,"sheetWidth":1254,"sheetHeight":1254}},"10179":{"src":"canvas/mall/assets/wear/community/preview-page01-v1.png","width":86,"top":-50,"left":-16.5,"view":"static-front","provenance":"existing-transparent-atlas","frame":{"x":39,"y":856,"width":360,"height":318,"sheetWidth":1254,"sheetHeight":1254}},"10254":{"src":"canvas/mall/assets/wear/community/preview-page01-v1.png","width":80,"top":-37,"left":-13.5,"view":"static-front","provenance":"existing-transparent-atlas","frame":{"x":443,"y":887,"width":367,"height":274,"sheetWidth":1254,"sheetHeight":1254}},"10195":{"src":"canvas/mall/assets/wear/community/preview-page02-v1.png","width":90,"top":-27,"left":-18.5,"view":"static-front","provenance":"existing-transparent-atlas","frame":{"x":19,"y":110,"width":418,"height":322,"sheetWidth":1254,"sheetHeight":1254}},"10271":{"src":"canvas/mall/assets/wear/community/preview-page02-v1.png","width":82,"top":-49,"left":-14.5,"view":"static-front","provenance":"existing-transparent-atlas","frame":{"x":473,"y":61,"width":350,"height":379,"sheetWidth":1254,"sheetHeight":1254}},"10243":{"src":"canvas/mall/assets/wear/community/preview-page05-v1.png","width":90,"top":-32,"left":-18.5,"view":"static-front","provenance":"existing-transparent-atlas","frame":{"x":6,"y":87,"width":435,"height":296,"sheetWidth":1254,"sheetHeight":1254}},"10241":{"src":"canvas/mall/assets/wear/community/preview-page05-v1.png","width":76,"top":-44,"left":-11.5,"view":"static-front","provenance":"existing-transparent-atlas","frame":{"x":458,"y":30,"width":337,"height":387,"sheetWidth":1254,"sheetHeight":1254}},"10240":{"src":"canvas/mall/assets/wear/community/preview-page05-v1.png","width":94,"top":-41,"left":-20.5,"view":"static-front","provenance":"existing-transparent-atlas","frame":{"x":830,"y":103,"width":405,"height":279,"sheetWidth":1254,"sheetHeight":1254}},"10163":{"src":"canvas/mall/assets/wear/community/preview-page05-v1.png","width":94,"top":-40,"left":-20.5,"view":"static-front","provenance":"existing-transparent-atlas","frame":{"x":17,"y":517,"width":406,"height":290,"sheetWidth":1254,"sheetHeight":1254}},"10238":{"src":"canvas/mall/assets/wear/community/preview-page05-v1.png","width":86,"top":-34,"left":-16.5,"view":"static-front","provenance":"existing-transparent-atlas","frame":{"x":441,"y":538,"width":358,"height":244,"sheetWidth":1254,"sheetHeight":1254}},"10236":{"src":"canvas/mall/assets/wear/community/preview-page05-v1.png","width":92,"top":-37,"left":-19.5,"view":"static-front","provenance":"existing-transparent-atlas","frame":{"x":15,"y":902,"width":409,"height":295,"sheetWidth":1254,"sheetHeight":1254}}};
for(const row of Object.values(rows)){if(row.frame)Object.freeze(row.frame);Object.freeze(row);}
Object.freeze(rows);
root.BoxCrystalWearables=Object.freeze({describe:function(id){const row=rows[String(id)];return row?Object.assign({showBody:true,showFoot:true,scale:1},row):null;}});
})(window);

// 第 2 集商城。库存、名片、穿戴、商城试戴和小画室共用这套坐标和图集。
// The script is deliberately safe to load in the independent shop iframe.
// It does not fetch anything, read a profile or accept image URLs from a user.
(function(root){
  'use strict';
  // [frame width, frame height, local y of the brow contact].
  const strips=Object.freeze({
    // 梦想之翼：五个独立朝向，另三个由侧面镜像，统一锚在帽檐中心。
    '10239':[94,54,45], '10015':[94,54,45], '10060':[94,54,45], '10284':[94,54,45],
    '10001':[82,66,51],
    rookie:[62,61,31],
    '10277':[78,69,41],
    '10276':[68,72,51],
    '10278':[96,92,55],
    '10310':[68,70,35],
    '10311':[86,71,34],
    '10315':[68,47,35],
    '10316':[78,55,40],
    '10317':[90,60,48],
    '10319':[78,66,53],
    '10360':[76,68,53],
    '10361':[88,61,47],
    '10362':[100,67,51],
    '10363':[80,72,58],
    '10364':[84,68,54],
    '10359':[82,55,40],
    '10092':[78,74,61],
    '10093':[76,70,57],
    '10074':[82,62,49],
    '10077':[78,56,43],
    '10122':[84,74,60],
    '10066':[84,67,51],
    '10193':[80,55,42],
    '10194':[80,55,42],
    '10016':[97,65,37],
    '10017':[88,62,39],
    '10051':[88,78,51],
    '10053':[76,63,31],
    '10076':[96,76,55],
    '10081':[101,63,45],
    '10082':[105,66,40],
    '10083':[76,66,50],
    '10105':[77,83,46],
    '10160':[82,79,56],
    '10161':[78,85,49],
    '10168':[66,92,56],
    '10206':[90,107,58],
    '10244':[100,88,59],
    '10245':[100,88,59],
    '10246':[106,86,50],
    '10252':[94,88,57],
    '10259':[96,86,57]
  });
  const thumbnails=new Set(["10031","10086","10085","10038","10030","10123","10029","10023","10147","10224","10196","10192","10191"]);
  const cars=new Set(['falalabaozi','aomamabanma']);
  const aliases=Object.freeze({'10024':'guard','10110':'zztest','10104':'share','10112':'bee','40002':'falalabaozi','40001':'aomamabanma','40000':'snailcar','10158':'beegift','10159':'ice','10197':'paopaotun'});
  const canonical=value=>Object.hasOwn(aliases,value)?aliases[value]:String(value);
  const image=id=>'assets/wear/video/'+id+'.svg';
  const compass=['S','SE','E','NE','N','NW','W','SW'];
  // Native neutral shoulder midpoints in wear direction order. Each animation
  // frame then follows the same joint in local-avatar-geometry.js.
  const shoulders=[[26.603,11],[25.52,15.632],[27.395,15.894],[25.388,15.887],
    [26.874,11.36],[26.447,15.617],[26.787,15.777],[25.03,16.079]];
  function angle(value){
    const n=Number(value);
    return Number.isFinite(n)?((Math.trunc(n)%8)+8)%8:0;
  }
  // 53 px neutral pose: [front rise, diagonal, profile]. Each side uses
  // [horizontal, vertical, optional pivot Y]. Move the brim, not the face;
  // the pivot stays on the box while the image is mirrored around its own centre.
  const brimFit={
    10016:[0,null,[2.4,0,38]],
    10051:[0,[2.25,0],[4.5,0]],
    10053:[-1,[1,-1],[0.4,-3.5]],
    10076:[0,null,[-0.5,-1.6]],
    10081:[0,null,[0.75,-1,38]],
    10082:[0,[0.5,0],[3,-2.5,38]],
    10160:[0,null,[0,-2.8]],
    10161:[0,[2,-1.2],[2.7,-2.7,38]],
    10168:[0,[2.7,-1.5],[4.8,-1.5,38]],
    10206:[0,[-1.25,-3.75,32],[0.2,-10.5]],
    10244:[0,null,[2.5,-1.5,41]],
    10245:[0,null,[0.75,-1.5,38]],
    10246:[0,[2,-2.5],[4,-2,38]],
    10252:[0,null,[2.5,-0.5]],
    10259:[0,[2,0],[0.9,0.2]],
    10276:[0,null,[0,-2.5]],
    10277:[0,[0,0,33],[1.3,-1.2,35]],
    10278:[2.65,[4,2.1],[4.3,0,38]],
    10310:[1.4,[0.7,-2],[0,-2,39]],
    10311:[0,[1.25,-1.4],[0.8,-0.1,38]],
    rookie:[-2,[4,-5.5],[3.45,-8.5,38]]
  };
  const chin={'10310':24,'10311':24,'10278':21,'10053':24,'10168':20,'10161':20,'10246':20};
  // A closed helmet has an inner wall behind the face. Keep that wall
  // inside the shell; never paint over the native skin, eyes or expression.
  // Coordinates use the unmirrored strip's brow origin or host-53 for PNGs.
  const closedLining={
    10310:['#754219','M-21 6H25V25H-21Z'],
    10311:['#263949','M-25 -12H25V21L21 26H-21L-25 21Z'],
    10161:['#164e31','M-23 2H23V29H-23Z'],
    10168:['#275738','M-21 7H21V30H-21Z'],
    10246:['#114445','M-21 1H21V31H-21Z'],
    10053:['#15131e','M-24 7H24L22 26H-22Z']
  };
  const sideLining={
    rookie:['#781d38','M12 8H22L24 18Q22 14 13 13Z'],
    10278:['#831a28','M12 -1H24V21L13 11Z'],
    10051:['#506175','M11 -1H22V20L11 11Z']
  };
  // Enclosed PNG face windows, measured after mirroring in host-53 space.
  // The rim masks the edge. Open profiles and backs keep their own outline.
  const windows={
    10264:['#55391f',{
      0:'M7 22 37 20 46 22 45 48 19 50 8 48Z',
      1:'M17 21 24 15 47 15 49 27 48 47 25 52 20 48Z',
      7:'M3 23 6 20 27 21 33 24 30 51 28 53 5 51 2 40Z'
    }],
    10268:['#163b54',{
      0:'M9 32 19 28 45 30 43 49 15 51 9 48Z',
      1:'M18 30 50 27 49 44 42 50 19 49Z',
      7:'M1 26 35 27 37 46 22 50 2 48Z'
    }],
    10270:['#242139',{
      0:'M7 28 10 22 43 22 46 26 46 42 41 47 12 47 7 41Z'
    }],
    10355:['#1c4561',{
      0:'M9 26 44 26 44 48 9 48 6 42Z',
      1:'M17 29 19 26 29 24 48 25 50 31 48 50 25 53 17 50Z',
      7:'M3 24 34 25 37 31 36 48 31 53 7 52 2 48Z'
    }],
    beegift:['#25235b',{
      0:'M6 37 47 36 46 52 7 52Z',
      1:'M18 39 46 33 49 36 49 44 26 51 18 50Z',
      2:'M40 36 48 30 51 30 51 40 43 48 39 47Z',
      6:'M3 31 7 31 14 38 14 48 10 48 3 41Z',
      7:'M1 34 32 39 31 52 0 45Z'
    }],
    cattle:['#44252a',{
      0:'M6 32 20 29 31 29 44 32 46 36 46 44 43 47 11 47 7 44Z',
      1:'M19 38 34 33 39 36 43 35 45 31 48 32 50 42 50 44 48 49 26 54 21 54 17 53 16 52Z',
      2:'M38 32 42 27 55 25 55 39 42 51 38 51Z',
      6:'M-2 23 11 25 15 31 15 49 6 47 -1 40Z',
      7:'M0 26 5 27 6 31 10 32 14 29 31 34 33 50 22 51 0 46 -2 43Z'
    }],
    tiger:['#4b271c',{
      0:'M7 33 24 28 47 33 47 47 43 51 16 52 6 47Z',
      1:'M16 33 41 24 49 31 51 43 47 48 27 52 15 51Z',
      2:'M38 32 48 23 54 25 55 40 39 47Z',
      6:'M3 23 17 31 17 49 1 42Z',
      7:'M0 31 7 24 33 33 33 51 22 52 2 48 -2 43Z'
    }],
    touzi:['#514435',{
      0:'M6 38 45 38 48 42 46 49 6 49Z',
      1:'M18 40 48 35 46 46 18 52Z',
      2:'M39 37 51 29 51 40 39 48Z',
      6:'M2 30 15 39 15 48 2 41Z',
      7:'M4 35 9 34 33 41 33 50 6 45Z'
    }]
  };
  function liningFor(cfg,wear){
    if(cfg.videoArt&&cfg.frame&&Object.hasOwn(strips,cfg.id)){
      const side=cfg.frame.x/cfg.frame.width;
      if(side>2)return;
      const item=closedLining[cfg.id]||(side===2?sideLining[cfg.id]:null);
      if(!item)return;
      const cx=cfg.left+cfg.width/2;
      // The nominal brow is the registered contact for a soft cap. For rigid
      // shells, local image y=0 is independent of the animation pivot.
      const brow=cfg.top+strips[cfg.id][2];
      return [item[0],item[1],'translate('+cx+' '+brow+') scale('+(cfg.mirror?-1:1)+' 1)'];
    }
    const id=canonical(cfg.id);
    if(Object.hasOwn(windows,id)&&(wear===0||cfg.directionRegistration||cfg.imageFrame?.view==='source-direction')){
      const [color,views]=windows[id];
      if(Object.hasOwn(views,wear))return [color,views[wear],'',true];
    }
    if(cfg.id==='10115'){
      if(wear===2)return ['#365328','M40 17H51V45L41 38Z'];
      if(wear===6)return ['#365328','M2 14H12V34L2 39Z'];
    }
  }
  const rect=(x,width,height,sheetWidth)=>({x,y:0,width,height,sheetWidth,sheetHeight:height});
  function describe(value,direction=0){
    const id=canonical(value),dir=angle(direction),side=dir>4?8-dir:dir;
    if(Object.hasOwn(strips,id)){
      const [width,height,anchorY]=strips[id],frame=rect(side*width,width,height,width*5);
      const [cx,cy]=shoulders[dir],fit=brimFit[id],closed=Object.hasOwn(chin,id);
      const base=closed?chin[id]+(side===0||side===4?0:1.3):
        cy+(['10239','10015','10060','10284'].includes(id)?3:id==='10206'?5:id==='10105'?2:id==='rookie'?12:8);
      // Closed frontal openings track the lower face through compression.
      const [dx,dy,pivot]=side===0?[0,fit?.[0]||0,closed||id==='10206'?42:0]:fit?.[side]||[0,0];
      const top=base+dy-anchorY,left=cx-width/2+(dir>4?-dx:dx);
      const shape={id,src:image(id),width,height,frame,left,top,mirror:dir>4,
        scale:1,showBody:id!=='10105',showFoot:true,paddingBottom:0,videoArt:true};
      if(id==='10105')return {...shape,attachmentRole:'costume'};
      const contact=pivot||base+dy;
      const source=[width/2-dx,contact-top];
      return {...shape,attachmentRole:'head',seatFit:true,seatModel:'video-native-frame-v1',seatStrategy:'hood',
        headAttachment:{strategy:'hood',fit:'rigid',lidMode:'inside'},
        imageFrame:{sourceWidth:frame.sheetWidth,sourceHeight:height,width,height,view:'reconstructed-direction',
          crop:{x:frame.x,y:0,width,height}},
        headAnchor:{space:'frame-pixels-before-mirror',source,target:[cx,contact],
          sheetSource:[frame.x+source[0],source[1]],kind:'vector-contact',placementAlreadyApplied:true}};
    }
    if(id==='guard'){
      // Five supplied views, including the front diagonal already used by
      // draw-and-guess. Seat the bottom of each shell on the same spring.
      const [file,width,w,h]=[['guard',55,120,128],['guard-ld',60,125,129],
        ['guard-l',50,101,122],['guard-lt',55,112,120],['guard-t',55,116,116]][side];
      const height=width*h/w,src='canvas/'+(side===1?'drawAndGuess':'mall')+'/assets/wear/'+file+'.png';
      return {id,src,width,height,top:54-height,left:26.5-width/2,mirror:dir>0&&dir<4,
        attachmentRole:'costume',scale:1,showBody:false,showFoot:true,paddingBottom:0};
    }
    // This costume contains its own face. Never show the square or its
    // spring through the wings. Three-quarter and side art face opposite ways.
    if(id==='bee'){
      const [src,width,height]=[
        ['life/yard/bee.png',57,55.36],
        ['canvas/drawAndGuess/assets/wear/cap/bee-ld.png',61,57.21],
        ['life/yard/bee-r.png',64,55.11],
        ['life/yard/bee-lt.png',62,58.63],
        ['life/yard/bee-n.svg',58,55.62]
      ][side];
      return {id,src,width,height,top:54-height,left:26.5-width/2,mirror:side===2?dir===6:dir===1||dir===3,
        attachmentRole:'costume',scale:1,showBody:false,showFoot:false,paddingBottom:0};
    }
    if(id==='ice'){
      // The five transparent cells are not equal-width, and face left.
      const [x,w]=[[0,141],[433,155],[282,150],[589,152],[141,141]][side];
      const width=56*w/144;
      return {id,src:'canvas/mall/assets/wear/ice-pack.png',frame:rect(x,w,144,741),width,height:56,
        top:4,left:26.5-width/2,mirror:dir>0&&dir<4,attachmentRole:'effect',scale:1,showBody:false,showFoot:false,paddingBottom:0};
    }
    if(cars.has(id)){
      const cfg={id,vehicleDirection:compass[dir],attachmentRole:'vehicle',scale:1,showBody:false,showFoot:false,
        hideRider:true,paddingBottom:0};
      // Preserve the original 3/4 art for the two directions it really depicts.
      if(side===1){
        const zebra=id==='aomamabanma',width=zebra?104:110,height=zebra?88:78;
        return {...cfg,src:'canvas/mall/assets/wear/custom/'+id+'/sw.png',width,height,top:66-height,left:26.5-width/2,mirror:dir===1};
      }
      const cell=[0,null,1,2,3][side],scale=side===2 ? .94 : 1;
      return {...cfg,src:image(id),frame:rect(cell*132,132,86,528),width:132*scale,height:86*scale,
        top:66-(side===2?79:81)*scale,left:26.5-66*scale,mirror:dir>4};
    }
    return null;
  }
  function icon(id){
    if(['bee','guard'].includes(canonical(id)))return describe(id,0);
    if(thumbnails.has(id))return {src:image(id)};
    if(Object.hasOwn(strips,id))return describe(id,0);
    return null;
  }
  const descriptions={
    '10239':'梦想帽属于有梦想的你！','10015':'祝福的翅膀！',
    '10060':'天使来啦……大家需要帮助吗？','10284':'白天使来啦……请问需要帮助吗！',
    '10001':'来自恐龙岛的龙骨神王！',
    rookie:'完成换场景练习后得到的新手专属盒帽。',
    '10276':'黑色的墨水瓶子。',
    '10277':'上厕所不用愁了。',
    '10278':'我是红兔兔！',
    '10310':'脏兮兮的手快拿开，牛皮纸帽最爱干净啦！',
    '10311':'毒气跟臭屁，再也不怕你们了！',
    '10092':'有五个角的五角星，一闪一闪亮晶晶！在盒子广场用两颗星星兑换。',
    '10093':'一颗无人知道的松果，每天都如此快乐！在盒子广场用三颗星星兑换。',
    '10074':'龙争虎斗 · 龙队专属队帽。去冰淇淋雪山采冰，再回广场的龙队帐篷交给仓库。',
    '10077':'龙争虎斗 · 虎队专属队帽。去魔法树屋搬木头，再回广场的虎队帐篷交给仓库。',
    '10122':'用来捕捉记忆小太阳！打开荣誉墙可查看收集地点和捕捉记忆榜。',
    '10066':'密语行动特别装备！在密道领取行动地图，解开黑色密码箱后免费领取。',
    '10193':'密语行动红卫队帽。训练营里可以换队或归还。',
    '10194':'密语行动蓝卫队帽。训练营里可以换队或归还。',
    '10360':'噼里啪啦闹新年。伙伴向你拜年可得溜溜球。新春广场完成「过腊八喽」后，在新春衣架领取。',
    '10361':'鲤鱼跳龙门，年年有余。伙伴向你拜年可得跳跳蛙。新春广场完成「准备过大年」后，在新春衣架领取。',
    '10362':'财神驾到，一起来挖元宝吧。伙伴向你拜年可得七彩风车。新春广场完成「合家欢乐」后，在新春衣架领取。',
    '10363':'戴上小蛇拜大年，送出你的祝福吧。伙伴向你拜年可得橡皮泥。新春广场完成「正月闹新春」后，在新春衣架领取。',
    '10364':'元宵一起赏花灯。伙伴向你拜年可得纸飞机。新春广场完成「喜闹元宵」后，在新春衣架领取。',
    '10359':'穿上红色小棉袄，好运福气都来到。伙伴向你拜年可得五种玩具。新春广场完成全部五章后，在新春衣架领取。',
    '10315':'学完足球小将的颠球，在职业帽里领取。准备好迎接下一球了吗？',
    '10316':'学完足球小将的传球，在职业帽里领取。和队友配合进攻吧！',
    '10317':'学完足球小将的任意球，在职业帽里领取。像流星一样冲进球门！',
    '10318':'厨房里的小帮工，还要加油啊。学完《为何要吃饭》两颗星，在职业帽里领取。',
    '10319':'已经初步掌握了手艺，可以在厨房里露一手了。学完《小厨师开餐啦》后领取。',
    '10180':'不死光年图书系列主角“胖丁”最爱的帽子。',
    '10050':'快乐糖果棒，请让爱在手里传递！',
    '10022':'雪白、柔软的玉兔。',
    '10121':'花开一朵，女生最爱。',
    '10353':'2012年第四届盒帽设计大赛冠军作品。',
    '10259':'事事认真，有效率，是谦虚的典范。',
    '10162':'保护皮肤，防止晒伤！为你抵挡大太阳！',
    '10252':'我们既果敢，又有胆略，相信自己的力量。',
    '10161':'咬一口，清凉一夏！',
    '10160':'给你北极的凉意！',
    'ice':'太热了，快把自己伪装成冰块吧！',
    '10246':'洋溢着孩子般的纯洁和天真，我是夏天开始的星座。',
    '10245':'我是帅气的酷酷王子，我将是公主的守护神。',
    '10244':'我是可爱的小公主，开心与快乐伴随我左右。',
    '10017':'一起放鞭炮，过大年喽！',
    '10016':'一起放鞭炮，过大年喽！',
    '10076':'龙争虎斗装备！',
    '10105':'交换礼物盒，爱分享的小盒子才有机会得到。',
    '10081':'快乐的茸茸可厉害了，一个头能顶仨球！',
    '10083':'铛铛当，铛铛当，铃儿响铛铛！',
    '10082':'跟着圣诞老人从天上来的！',
    '10206':'第三届盒帽设计大赛冠军作品！',
    '10168':'戴上铅笔帽，开心上学校。',
    share:'交换礼物盒，得到幸福种子，花儿快高长大！',
    guard:'戴上绿色小卫士，齐心打败风沙怪！',
    bee:'戴上小蜜蜂，去朋友小家，为花授粉啦！',
    '12108':'小家院子的花结出的果实。',
    '12139':'帮朋友小家花朵授粉获得。',
    'beegift':'2010 年六一盒帽比赛的冠军盒帽！',
    '10119':'带你环游盒子世界。',
    '10053':'因为是忍者，所以最能忍！',
    '10051':'这位客官，要尝尝鲜虾鱼板面吗？'
  };
  function description(id){const key=canonical(id);return Object.hasOwn(descriptions,key)?descriptions[key]:'';}
  root.BoxVideoWear=Object.freeze({canonical,describe,icon,description,liningFor});
})(window);
