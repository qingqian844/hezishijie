var coin;var bpCapList;var bpTransList;var bpItemList;
var cap;var bpItemList;var colorCode;
// Three episode 2 reconstructions are front-facing static layers, not cap packs.
var EPISODE2_HATS={'10050':'/legacy/assets/wear/10050.png','10045':'/legacy/assets/wear/10045.png','10237':'/legacy/assets/wear/10237.png'};
Object.assign(EPISODE2_HATS,{"10121":"/legacy/assets/wear/community/10121-v1.png","10120":"/legacy/assets/wear/community/10120-v1.png","10118":"/legacy/assets/wear/community/10118-v1.png","10117":"/legacy/assets/wear/community/10117-v1.png","10116":"/legacy/assets/wear/community/10116-v1.png","10115":"/legacy/assets/wear/community/10115-v1.png","10106":"/legacy/assets/wear/community/10106-v1.png","10353":"/legacy/assets/wear/community/10353-v1.png"});
// Immutable generated atlas/native video CSS viewports; preview-only, never wearable.
var EPISODE2_PREVIEWS={"10366":{"src":"assets/wear/community/preview-page01-v1.png","sourceWidth":1254,"sourceHeight":1254,"x":36,"y":99,"width":369,"height":302},"10358":{"src":"assets/wear/community/preview-page01-v1.png","sourceWidth":1254,"sourceHeight":1254,"x":460,"y":72,"width":334,"height":340},"10037":{"src":"assets/wear/community/preview-page01-v1.png","sourceWidth":1254,"sourceHeight":1254,"x":837,"y":72,"width":372,"height":326},"10032":{"src":"assets/wear/community/preview-page01-v1.png","sourceWidth":1254,"sourceHeight":1254,"x":35,"y":503,"width":372,"height":278},"10141":{"src":"assets/wear/community/preview-page01-v1.png","sourceWidth":1254,"sourceHeight":1254,"x":448,"y":485,"width":357,"height":300},"10055":{"src":"assets/wear/community/preview-page01-v1.png","sourceWidth":1254,"sourceHeight":1254,"x":863,"y":465,"width":317,"height":331},"10179":{"src":"assets/wear/community/preview-page01-v1.png","sourceWidth":1254,"sourceHeight":1254,"x":39,"y":856,"width":360,"height":318},"10254":{"src":"assets/wear/community/preview-page01-v1.png","sourceWidth":1254,"sourceHeight":1254,"x":443,"y":887,"width":367,"height":274},"10195":{"src":"assets/wear/community/preview-page02-v1.png","sourceWidth":1254,"sourceHeight":1254,"x":19,"y":110,"width":418,"height":322},"10271":{"src":"assets/wear/community/preview-page02-v1.png","sourceWidth":1254,"sourceHeight":1254,"x":473,"y":61,"width":350,"height":379},"10243":{"src":"assets/wear/community/preview-page05-v1.png","sourceWidth":1254,"sourceHeight":1254,"x":6,"y":87,"width":435,"height":296},"10241":{"src":"assets/wear/community/preview-page05-v1.png","sourceWidth":1254,"sourceHeight":1254,"x":458,"y":30,"width":337,"height":387},"10240":{"src":"assets/wear/community/preview-page05-v1.png","sourceWidth":1254,"sourceHeight":1254,"x":830,"y":103,"width":405,"height":279},"10163":{"src":"assets/wear/community/preview-page05-v1.png","sourceWidth":1254,"sourceHeight":1254,"x":17,"y":517,"width":406,"height":290},"10238":{"src":"assets/wear/community/preview-page05-v1.png","sourceWidth":1254,"sourceHeight":1254,"x":441,"y":538,"width":358,"height":244},"10236":{"src":"assets/wear/community/preview-page05-v1.png","sourceWidth":1254,"sourceHeight":1254,"x":15,"y":902,"width":409,"height":295},"10034":{"src":"assets/wear/community/preview-page05-v1.png","sourceWidth":1254,"sourceHeight":1254,"x":441,"y":930,"width":358,"height":235},"10075":{"src":"assets/wear/community/preview-page05-v1.png","sourceWidth":1254,"sourceHeight":1254,"x":799,"y":877,"width":443,"height":341},"10355":{"src":"assets/wear/community/preview-page03-source-v1.jpg","sourceWidth":1897,"sourceHeight":894,"x":463,"y":328,"width":83,"height":83},"10356":{"src":"assets/wear/community/preview-page03-source-v1.jpg","sourceWidth":1897,"sourceHeight":894,"x":1033,"y":328,"width":80,"height":83},"10354":{"src":"assets/wear/community/preview-page03-source-v1.jpg","sourceWidth":1897,"sourceHeight":894,"x":745,"y":467,"width":82,"height":85},"10268":{"src":"assets/wear/community/preview-page03-source-v1.jpg","sourceWidth":1897,"sourceHeight":894,"x":1030,"y":457,"width":85,"height":100},"10270":{"src":"assets/wear/community/preview-page03-source-v1.jpg","sourceWidth":1897,"sourceHeight":894,"x":463,"y":600,"width":84,"height":86},"10265":{"src":"assets/wear/community/preview-page03-source-v1.jpg","sourceWidth":1897,"sourceHeight":894,"x":745,"y":600,"width":84,"height":88},"10264":{"src":"assets/wear/community/preview-page03-source-v1.jpg","sourceWidth":1897,"sourceHeight":894,"x":1031,"y":601,"width":83,"height":85}};

var EPISODE2_TRANSPORTS={
    '40034':'assets/wear/teacup.png','40004':'assets/wear/f6.png',
    '40029':'assets/wear/transport/40029-v1.png','40028':'assets/wear/transport/40028-v1.png',
    '40009':'assets/wear/transport/40009-v1.png','40008':'assets/wear/transport/40008-v1.png',
    '40007':'assets/wear/transport/40007-v1.png','40006':'assets/wear/transport/40006-v1.png',
    '40005':'assets/wear/transport/40005-v1.png',
    'falalabaozi':'assets/wear/custom/falalabaozi/i.png',
    'aomamabanma':'assets/wear/custom/aomamabanma/i.png',
    'snailcar':'assets/wear/custom/snailcar/sw.png'
};
// 02 · 10:26–11:46 / 03 · 01:01: filmed item descriptions. The points quote comes from the server.
// A tooltip can describe a product; it cannot make a preview buyable.
var MALL_SOURCE_DESCRIPTIONS=Object.freeze({
    '40034':'2013年“清凉夏天”交通工具设计大赛冠军。（设计者：李一凡）',
    '40029':'拥有我，你将可以享受雪上飞驰的乐趣。',
    '10358':'智勇双全的样子。',
    '10254':'我是盒子世界超级勇士，拥有超凡能力哦！',
    '10195':'化成蝴蝶翩翩飞。',
    '10271':'女巫，女巫，快快坐上扫把，飞起来吧！',
    '10161':'妞妞小庄里长了个大西瓜，清凉一夏！',
    '10252':'我们既果敢，又有胆略，相信自己的力量。'
});
var MALL_SOURCE_HOT_ITEMS=Object.freeze({'40034':true,'40004':true,'40008':true,'aomamabanma':true,'snailcar':true,'10022':true,'10353':true,'10206':true,'beegift':true,'10119':true});
function mallProductName(row){
    return row.magic&&row.packSize ? row.name+'×'+row.packSize : row.name;
}
var mallSourceDescriptionActive=null;
function mallHideSourceDescription(){
    if(!mallSourceDescriptionActive)return;
    mallSourceDescriptionActive.dismissed=true;
    mallSourceDescriptionActive.tip.hidden=true;
    mallSourceDescriptionActive=null;
}
function mallAttachSourceDescription(card,row){
    var id=String(row.id);
    var info=Object.hasOwn(MALL_SOURCE_DESCRIPTIONS,id)?MALL_SOURCE_DESCRIPTIONS[id]:
        (row.description||window.BoxVideoWear?.description(id)||window.CAP_PACKS?.[id]?.desc);
    if(row.mallPoints)info=(typeof info==='string'?info:'')+'购买可获得'+row.mallPoints+'点商城积分。';
    if(typeof info!=='string'||!info)return;
    var tip=document.createElement('div');tip.id='mall-source-description-'+id;tip.className='mall-source-description';tip.setAttribute('role','tooltip');tip.hidden=true;
    tip.textContent=info;
    card.append(tip);card.tabIndex=0;card.setAttribute('aria-describedby',tip.id);
    var buy=card.querySelector('input');if(buy)buy.setAttribute('aria-describedby',tip.id);
    var state={tip:tip,hover:false,focused:false,dismissed:false};
    function update(){
        if(!card.isConnected||state.dismissed||(!state.hover&&!state.focused)){
            tip.hidden=true;if(mallSourceDescriptionActive===state)mallSourceDescriptionActive=null;return;
        }
        if(mallSourceDescriptionActive!==state)mallHideSourceDescription();
        mallSourceDescriptionActive=state;tip.hidden=false;
    }
    card.addEventListener('pointerenter',function(){state.hover=true;state.dismissed=false;update();});
    card.addEventListener('pointerleave',function(){state.hover=false;update();});
    card.addEventListener('focusin',function(){state.focused=true;state.dismissed=false;update();});
    card.addEventListener('focusout',function(event){if(!card.contains(event.relatedTarget)){state.focused=false;update();}});
}
// Dismiss the display layer without preventing the existing preview/buy events.
document.addEventListener('pointerdown',mallHideSourceDescription,true);
document.addEventListener('keydown',function(event){if(event.key==='Escape')mallHideSourceDescription();},true);
window.addEventListener('blur',mallHideSourceDescription);
window.addEventListener('pagehide',mallHideSourceDescription);
document.addEventListener('visibilitychange',function(){if(document.hidden)mallHideSourceDescription();});
//帽包制的自定义帽/车图片在 wear/custom/<id>/s.png，老款仍在 wear/<id>.png
//交通工具（type 2）和盒帽走同一套帽包渲染，所以外置包做的车也要认
function mallImgSrc(row){
    if(row.magic)return '/legacy/'+row.icon;
    var video=window.BoxVideoWear?.icon(row.id);
    if(video)return '/legacy/'+video.src;
    if(row.id==='beegift')return 'assets/wear/custom/beegift/i.png';
    if(Object.hasOwn(EPISODE2_HATS,row.id)) return EPISODE2_HATS[row.id];
    if(Object.hasOwn(EPISODE2_TRANSPORTS,row.id)) return EPISODE2_TRANSPORTS[row.id];
    // Original numeric ID uses the preserved NW airballon image, not a new drawing.
    if(row.id==='10119') return 'assets/wear/airballon.png';
    if(row.id==='10365') return 'assets/wear/aquarius.png';
    if(Object.hasOwn(EPISODE2_PREVIEWS,row.id)) return EPISODE2_PREVIEWS[row.id].src;
    if(row.id==='diaochan') return 'assets/wear/diaochan.svg';
    if((row.type===0||row.type===2) && window.CAP_PACKS && window.CAP_PACKS[row.id]) return 'assets/wear/custom/'+row.id+'/s.png';
    if(row.type===3) return 'assets/UI/item/'+row.id+'.png';
    return 'assets/wear/'+row.id+'.png';
}
coin=parseInt(mallStorage.getItem('coin'),10)||0;
// 背包三项要有兜底数组：本机 localStorage 被清过（或第一次买）时 JSON.parse 出来是 null，
// 后面 push 会直接抛异常——钱已经从服务端扣了，货却没进背包。
bpCapList=JSON.parse(mallStorage.getItem('bpCapList'))||[];
bpTransList=JSON.parse(mallStorage.getItem('bpTransList'))||[];
bpItemList=JSON.parse(mallStorage.getItem('bpItemList'))||[];
//正面盒身 SVG，和 core.js orientList[3] 一字不差
var FRONT_SVG='<path class=\'spriteFace\' d=\'M6.7,4.3l-4.5,9.2c-1.1,2.1-1.5,4.4-1.4,6.8l1.8,24.5c0.2,2.4,2.3,4.3,4.6,4.3h34.4c2.5,0,4.7-1.9,5-4.5L49,20c0.3-2.9-0.3-5.9-1.8-8.7l-4-7.3c-0.8-1.6-2.4-2.4-4.1-2.4H11C9.1,1.7,7.4,2.5,6.7,4.3z\'/><path class=\'spriteLeftBrow\' d=\'M12.2,29.9c0,0,0-3.9-5.4-2.3\'/><path class=\'spriteRightBrow\' d=\'M43.5,27.6c-5.4-1.6-5.4,2.3-5.4,2.3\'/><circle class=\'spriteLeftEye\' cx=\'11.1\' cy=\'43.6\' r=\'3\'/><circle class=\'spriteRightEye\' cx=\'39.1\' cy=\'43.6\' r=\'3\'/><path class=\'spriteMouth\' d=\'M20.3,47c3.1,5.5,6.5,5.5,10.4,0\'/><polygon class=\'spriteHighlight\' points=\'8.6,16.9 43.5,16.9 43.5,19.4\'/>';
//正面穿戴摆法：从 core.js wear() 的 dir=0（wearDown）分支抄出，覆盖商城在售全部盒帽/交通工具
//foot/body=0 表示该穿戴物把脚或盒身藏进贴图里；sc 是整层缩放；h/imgStyle 是少数贴图要定高/定位
var PV={
    '10121':{src:EPISODE2_HATS['10121'],local:true,w:84,mt:-29.281,ml:-17,imgStyle:'margin-top:0'},
    '10120':{src:EPISODE2_HATS['10120'],local:true,w:96,mt:-18,ml:-23,imgStyle:'margin-top:0'},
    '10118':{src:EPISODE2_HATS['10118'],local:true,w:100,mt:-36,ml:-23.6,imgStyle:'margin-top:0'},
    '10117':{src:EPISODE2_HATS['10117'],local:true,w:76,mt:-28.339,ml:-13,imgStyle:'margin-top:0'},
    '10116':{src:EPISODE2_HATS['10116'],local:true,w:100,mt:-29.961,ml:-23.435,imgStyle:'margin-top:0'},
    '10115':{src:EPISODE2_HATS['10115'],local:true,w:106,mt:-31.412,ml:-26.5,imgStyle:'margin-top:0'},
    '10106':{src:EPISODE2_HATS['10106'],local:true,w:92.127,mt:-29.718,ml:-19.397,imgStyle:'margin-top:0'},
    '10353':{src:EPISODE2_HATS['10353'],local:true,w:54,mt:-60.73,ml:-0.289,imgStyle:'margin-top:0'},
    '10050':{src:EPISODE2_HATS['10050'],local:true,w:88,mt:-32,ml:-17.575,imgStyle:'margin-top:0'},
    '10045':{src:EPISODE2_HATS['10045'],local:true,w:96,mt:-20,ml:-23,imgStyle:'margin-top:0'},
    '10237':{src:EPISODE2_HATS['10237'],local:true,w:96,mt:-41,ml:-23,imgStyle:'margin-top:0'},
    '10022':{src:'wear/custom/10022/s.png',w:62,mt:-14,ml:-4.5,imgStyle:'margin-top:0'},
    '10162':{src:'wear/custom/10162/s.png',w:80,mt:-14.186,ml:-13.397,imgStyle:'margin-top:0'},
    'beegift':{src:'wear/custom/beegift/s.png',w:79.286,mt:-34.381,ml:-2.468,imgStyle:'margin-top:0'},
    '10114':{src:'wear/10114.png',w:70,mt:5,ml:-12},
    '10182':{src:'wear/10182.png',w:40,mt:-18,ml:6},
    'mooncake':{src:'wear/mooncake.png',w:70,h:40,mt:18,ml:-7,foot:0,body:0},
    'tiger':{src:'wear/tiger.png',w:90,mt:-5,ml:-24},
    'cattle':{src:'wear/cattle.png',w:84,mt:-1,ml:-18},
    'f6':{src:'wear/transport/f6.gif',w:140,mt:-30,ml:-48,foot:0,body:0},
    '40004':{src:'wear/transport/f6.gif',w:140,mt:-30,ml:-48,foot:0,body:0},
    'aquarius':{src:'wear/aquarius.png',w:96,h:87,mt:-22,ml:-28},
    '10365':{src:'wear/aquarius.png',w:96,h:87,mt:-22,ml:-28},
    'ice':{src:'wear/ice-pack.png',w:55,h:55,mt:20,ml:-2,foot:0,body:0,imgStyle:'width:55px;height:55px;object-position:0% 0%'},
    'ghost':{src:'wear/ghost.png',w:55,h:55,mt:20,ml:-2,foot:0,body:0},
    'soul':{src:'wear/soul.png',w:55,h:55,mt:20,ml:-2,foot:0,body:0},
    'airballon':{src:'wear/airballon.png',w:133,h:70,mt:-106,ml:-42,sc:0.75,foot:0},
    '10119':{src:'wear/airballon.png',w:133,h:70,mt:-106,ml:-42,sc:0.75,foot:0},
    'smile':{src:'wear/smile.png',w:70,h:70,mt:-12,ml:-10,foot:0,body:0},
    'teacup':{src:'wear/teacup.png',w:128,mt:-15,ml:-37,foot:0,body:0},
    '40034':{src:'wear/teacup.png',w:128,mt:-15,ml:-37,foot:0,body:0},
    // Static catalogue art for the book. Keep the live vehicle rule: no box behind the car.
    '40029':{src:'wear/transport/40029-v1.png',w:120,mt:-10,ml:-34,foot:0,body:0},
    '40028':{src:'wear/transport/40028-v1.png',w:126,mt:-3,ml:-37,foot:0,body:0},
    '40009':{src:'wear/transport/40009-v1.png',w:128,mt:-3,ml:-38,foot:0,body:0},
    '40008':{src:'wear/transport/40008-v1.png',w:120,mt:-10,ml:-34,foot:0,body:0},
    '40007':{src:'wear/transport/40007-v1.png',w:120,mt:-10,ml:-34,foot:0,body:0},
    '40006':{src:'wear/transport/40006-v1.png',w:126,mt:-12,ml:-37,foot:0,body:0},
    '40005':{src:'wear/transport/40005-v1.png',w:140,mt:0,ml:-42,foot:0,body:0},
    'n95':{src:'wear/N95.png',w:45,mt:37,ml:3},
    'scarfw':{src:'wear/cap/scarfw.svg',w:60,mt:5,ml:-2,svg:1}
};
var CATTYPE={rec:null,sq:0,jt:2,dj:20,magic:3};
var exhibits=[];
function exhibitArt(row){
    var art=document.createElement('span');art.className='mall-gift-art';
    var index=Number(row.id)-80001;
    art.style.backgroundPosition=(index%8)*100/7+'% '+Math.floor(index/8)*100/3+'%';
    art.setAttribute('aria-hidden','true');return art;
}
function showExhibit(row){
    $('#pvName').text(row.name);
    $('#pvAvatar').hide();
    $('#pvItem').empty().append(exhibitArt(row)).show();
    document.querySelectorAll('.mall-exhibit').forEach(function(el){el.setAttribute('aria-pressed',String(el.dataset.exhibit===row.id));});
}
function exhibitCard(row){
    var card=document.createElement('button');card.type='button';card.className='mall-exhibit';card.dataset.exhibit=row.id;
    var label=document.createElement('strong');label.textContent=row.name;
    var note=document.createElement('span');note.textContent='图录 '+row.id.slice(-2)+' · 仅展示';
    card.append(exhibitArt(row),label,note);
    card.addEventListener('click',function(){if(card.isConnected&&curCat==='dj')showExhibit(row);});
    return card;
}
// 02 · 10:21–10:23: the same products as Community/Transport, not duplicate
// SKUs. Where the filmed offer differs, always display today's server quote.
var hotOrder=['40034','ice','10031','10086','10163','10055','10179','10254','10265'];
var recommendation='hot',zodiac=null;
var curCat='rec',curPage=1,curPageGroup=0;
// The recorded community strip has eight slots per group. Only recovered
// pages are selectable; unknown slots never introduce products or purchase IDs.
// Group changes keep the selected product page until an actual page is chosen.
function showMallPageGroup(group){
    mallHideSourceDescription();
    if(curCat==='jt'||!Number.isInteger(group)||group<0||group>1)return;
    curPageGroup=group;document.body.dataset.mallPageGroup=String(group);
    document.querySelectorAll('.mall-source-group').forEach(function(node){node.style.display=Number(node.dataset.pageGroup)===group?'block':'none';});
    var previous=document.querySelector('#mallPagePrevious'),next=document.querySelector('#mallPageNext');
    if(previous){previous.disabled=group===0;previous.style.visibility=group===0?'hidden':'visible';}
    if(next){next.disabled=group===1;next.style.visibility=group===1?'hidden':'visible';}
    var marker=document.querySelector('#mallCurrentPageMarker');
    if(marker)marker.style.display=typeof curPage==='number'&&Math.floor((curPage-1)/8)===group?'block':'none';
}
function renderMallPager(pl,pages){
    pl.empty();
    if(curCat!=='sq'&&curCat!=='jt'&&pages.length<=8){
        delete document.body.dataset.mallPageGroup;
        for(var index=0;index<pages.length;index++){
            var p=pages[index],control=document.createElement('div');control.id='p'+p;control.className='mallPage'+(p===curPage?' active':'');control.textContent=String(p).padStart(2,'0');control.setAttribute('aria-label','第'+control.textContent+'页');
            if(p===curPage)control.setAttribute('aria-current','page');pl.append(control);
        }
        // The JPEG's original first-page wedge must be covered here too.
        // The pager's viewport origin is (490,585), including the body's 8px
        // margin. Its propagated JPEG background starts at (0,0); cover the
        // baked wedge at (500,571) rather than adding that margin twice.
        // Shared marker CSS already places the wedge above each 25px page cell.
        var cover=document.createElement('span');cover.className='mall-marker-cover';cover.setAttribute('aria-hidden','true');cover.style.left='10px';cover.style.top='-14px';pl.append(cover);
        var marker=document.createElement('span');marker.id='mallCurrentPageMarker';marker.setAttribute('aria-hidden','true');marker.style.left=(pages.indexOf(curPage)*36-2.998977)+'px';pl.append(marker);
        return;
    }
    if(curCat==='jt')delete document.body.dataset.mallPageGroup;
    for(var group=0;group<(curCat==='jt'?1:2);group++){
        var strip=document.createElement('div');strip.id='mallSourceGroup'+group;strip.className='mall-source-group';strip.dataset.pageGroup=String(group);
        for(var page=group*8+1;page<=group*8+8;page++){
            var known=pages.indexOf(page)>=0,button=document.createElement('button');button.type='button';
            button.textContent=String(page).padStart(2,'0');button.dataset.sourcePage=String(page);
            button.className=known?'mallPage'+(page===curPage?' active':''):'mall-source-unavailable';button.disabled=!known;
            if(known){button.id='p'+page;if(page===curPage)button.setAttribute('aria-current','page');}
            button.setAttribute('aria-label','第'+String(page).padStart(2,'0')+'页'+(known?'':'：素材尚未恢复'));
            strip.append(button);
        }
        pl.append(strip);
    }
    (curCat!=='jt'?['Previous','Next']:[]).forEach(function(direction){
        var button=document.createElement('button');button.type='button';button.id='mallPage'+direction;button.className='mall-page-group';button.dataset.groupStep=direction==='Previous'?'-1':'1';
        button.setAttribute('aria-label',direction==='Previous'?'查看01至08页':'查看09至16页');
        var image=document.createElement('img');image.src='assets/UI/pager/caret-'+(direction==='Previous'?'back':'forward')+'-circle-outline.svg';image.alt='';image.setAttribute('aria-hidden','true');button.append(image);pl.append(button);
    });
    var cover=document.createElement('span');cover.className='mall-marker-cover';cover.setAttribute('aria-hidden','true');pl.append(cover);
    var marker=document.createElement('span');marker.id='mallCurrentPageMarker';marker.setAttribute('aria-hidden','true');
    if(typeof curPage==='number')marker.style.left=((curPage-1)%8*37.101449-2.448252)+'px';pl.append(marker);
    // Existing unrelated local goods stay in a separate compatibility menu.
    var other=pages.filter(function(page){return typeof page==='string';});
    if(other.length){
        var menu=document.createElement('details');menu.id='mallLocalPages';menu.className='mall-local-pages';menu.open=typeof curPage==='string';
        var summary=document.createElement('summary');summary.textContent='已有商品';menu.append(summary);
        other.forEach(function(page){var button=document.createElement('button');button.type='button';button.id='p'+page;button.className='mallPage mall-existing-page'+(page===curPage?' active':'');button.textContent='已有商品'+page.slice(5);menu.append(button);});pl.append(menu);
    }
    if(curCat!=='jt')showMallPageGroup(curPageGroup);
    else marker.style.display=typeof curPage==='number'?'block':'none';
}
function catRows(){
    if(curCat==='dj')return exhibits.map(function(row){return {row:row};});
    var r=[];
    for(var i=0;i<item.length;i++){
        if(CATTYPE[curCat]===null||item[i].type===CATTYPE[curCat]) r.push({row:item[i],g:i});
    }
    if(curCat==='rec'){
        if(recommendation==='zodiac'&&zodiac){
            return zodiac.ids.map(function(id){return r.find(function(entry){return entry.row.id===id;});}).filter(Boolean);
        }
        if(recommendation==='discount')return r.filter(function(o){return o.row.originalPrice&&o.row.purchasable;});
        if(recommendation==='new')return r.filter(function(o){return o.row.magic||o.row.id==='aomamabanma'||o.row.id==='falalabaozi'||o.row.id==='snailcar';});
        var rank=function(o){var at=hotOrder.indexOf(o.row.id);return at<0?hotOrder.length:at;};
        r.sort(function(a,b){return rank(a)-rank(b);});
    }
    return r;
}
// Preserve existing server page metadata, ID, price and inventory identity.
// The recorded nine-car UI page is 01; old local mallPage 2 maps only here.
// Vehicles without recovered page metadata keep a separate existing-goods menu.
function mallTransportSourcePage(row){
    if(row?.transportPage===2)return 2;
    var page=Number(row&&row.mallPage);
    return Number.isInteger(page)&&page>0?(page===2?1:page):0;
}
function mallEntryPage(rows){
    if(curCat==='jt'){
        var sourcePages=rows.map(function(value){return mallTransportSourcePage(value.row);}).filter(function(page){return page>0;});
        if(sourcePages.length)return Math.min(...sourcePages);
    }
    return 1;
}
// Explicit source pages preserve their sparse/unknown gaps. Existing unrelated
// local hats remain available in separate pages rather than filling unseen cells.
function mallPageKeys(rows){
    if(curCat==='jt'){
        var known=[...new Set(rows.map(function(value){return mallTransportSourcePage(value.row);}).filter(function(page){return page>0;}))].sort(function(a,b){return a-b;});
        var other=rows.filter(function(value){return !mallTransportSourcePage(value.row);});
        for(var index=1;index<=Math.ceil(other.length/9);index++)known.push('other'+index);
        return known.length?known:[1];
    }
    if(curCat==='sq'){
        var known=[...new Set(rows.filter(function(value){return Number(value.row.communityPage)>0;}).map(function(value){return Number(value.row.communityPage);}))].sort(function(a,b){return a-b;});
        var other=rows.filter(function(value){return !value.row.communityPage;});
        for(var index=1;index<=Math.ceil(other.length/9);index++)known.push('other'+index);
        return known.length?known:[1];
    }
    return Array.from({length:mallPageCount(rows)},function(_,index){return index+1;});
}
function mallPageCount(rows){
    if(curCat==='sq'||curCat==='jt')return mallPageKeys(rows).length;
    return Math.max(1,Math.ceil(rows.length/9));
}
function mallRowsForPage(rows,page){
    if(curCat==='jt'){
        if(typeof page==='string'){
            var index=Number(page.slice(5))||1;
            return rows.filter(function(value){return !mallTransportSourcePage(value.row);}).slice((index-1)*9,index*9);
        }
        return rows.filter(function(value){return mallTransportSourcePage(value.row)===page;}).sort(function(a,b){return (Number(a.row.mallOrder)||0)-(Number(b.row.mallOrder)||0)||a.g-b.g;}).slice(0,9);
    }
    if(curCat==='sq'){
        if(typeof page==='string'){
            var index=Number(page.slice(5))||1;
            return rows.filter(function(value){return !value.row.communityPage;}).slice((index-1)*9,index*9);
        }
        return rows.filter(function(value){return Number(value.row.communityPage)===page;}).sort(function(a,b){return Number(a.row.communityOrder)-Number(b.row.communityOrder)||a.g-b.g;}).slice(0,9);
    }
    return rows.slice((page-1)*9,page*9);
}
function mallCanPurchase(row){return !!row&&(row.previewReason==='membership-unavailable'?
    !!window.BoxMallStore?.eligible?.(row):row.purchasable!==false)&&(!row.currency||row.currency==='coins'||row.currency==='crystals')&&Number.isSafeInteger(row.price)&&row.price>=0;}
function mallPreviewLabel(row){return row.previewReason==='sold-out'?'已售完':row.previewReason==='membership-unavailable'?'密使专属':'仅预览';}
function mallCropElement(row,maxWidth,maxHeight,view){
    // The exhibition can use the full-size fronts worn in the backpack.
    // Keep the recorded crops at their original positions on community pages.
    if(!view&&curCat==='rec'&&recommendation==='zodiac'&&zodiac?.ids.includes(row.id)){
        var hat=window.BoxCrystalWearables?.describe(row.id);
        if(hat?.view==='static-front'&&!hat.frame){
            var front=document.createElement('img');
            front.src='/legacy/'+hat.src;front.alt=row.name;
            Object.assign(front.style,{width:maxWidth+'px',height:maxHeight+'px',objectFit:'contain'});
            return front;
        }
    }
    var video=view||window.BoxVideoWear?.icon(row.id),f=video?.frame;
    var cfg=f?{src:'/legacy/'+video.src,sourceWidth:f.sheetWidth,sourceHeight:f.sheetHeight,x:f.x,y:f.y,width:f.width,height:f.height}:EPISODE2_PREVIEWS[row.id];
    if(!cfg)return null;
    var scale=Math.min(maxWidth/cfg.width,maxHeight/cfg.height);
    var viewport=document.createElement('span');viewport.className='mall-crop';viewport.setAttribute('role','img');viewport.setAttribute('aria-label',row.name);
    Object.assign(viewport.style,{width:cfg.width*scale+'px',height:cfg.height*scale+'px'});
    var image=document.createElement('img');image.src=cfg.src;image.alt='';image.setAttribute('aria-hidden','true');
    Object.assign(image.style,{position:'absolute',width:cfg.sourceWidth*scale+'px',height:cfg.sourceHeight*scale+'px',left:-cfg.x*scale+'px',top:-cfg.y*scale+'px'});
    viewport.append(image);return viewport;
}
function mallProductElement(row,index){
    var dl=document.createElement('dl');dl.className='mallItem'+(mallCanPurchase(row)?'':' mall-preview-only');dl.dataset.g=index;dl.dataset.itemId=row.id;
    var dt=document.createElement('dt'),crop=mallCropElement(row,60,55);
    if(crop)dt.append(crop);else{var image=document.createElement('img');image.src=mallImgSrc(row);image.alt=row.name;dt.append(image);}
    var name=document.createElement('dd');name.textContent=mallProductName(row);if(name.textContent.length>7)name.className='mall-long-name';
    var price=document.createElement('dd'),amountText=row.price==null?(row.priceLabel||'价格未确认'):String(row.price);price.className='mall-price'+(row.currency==='crystals'?' mall-price-crystals':'');price.setAttribute('aria-label',(row.currency==='crystals'?'盒晶':'盒币')+' '+amountText+(row.originalPrice?'，原价'+row.originalPrice:'')+(row.discountLabel?'，'+row.discountLabel:''));
    if(row.originalPrice){var before=document.createElement('del');before.className='mall-original-price';before.textContent=String(row.originalPrice);price.append(before);}
    var amount=document.createElement('span');amount.className='mall-current-price';amount.textContent=amountText;price.append(amount);
    if(row.currency==='crystals'){var unit=document.createElement('span');unit.className='mall-currency-name';unit.textContent='盒晶';price.append(unit);}
    if(row.discountLabel){var discount=document.createElement('span');discount.className='mall-discount';discount.textContent=row.discountLabel;price.append(discount);}
    var buy=document.createElement('input');buy.type='button';buy.id='buy'+index;buy.dataset.g=index;buy.disabled=!mallCanPurchase(row);buy.setAttribute('aria-label',mallCanPurchase(row)?'购买 '+mallProductName(row):row.name+'：'+mallPreviewLabel(row));buy.value=mallCanPurchase(row)?'购买':mallPreviewLabel(row);
    dl.append(dt,name,price,buy);
    mallAttachSourceDescription(dl,row);
    if(curCat==='rec'&&recommendation==='hot'&&hotOrder.includes(row.id)||Object.hasOwn(MALL_SOURCE_HOT_ITEMS,String(row.id))||row.magic&&(row.id==='libao'||row.id==='fireball')){var hot=document.createElement('span');hot.className='mall-source-hot';hot.textContent='热销';dl.append(hot);}
    if(row.previewReason==='sold-out'){var stamp=document.createElement('span');stamp.className='mall-sold-out';stamp.textContent='已售完';dl.append(stamp);}
    if(row.previewReason==='membership-unavailable'){var badge=document.createElement('span');badge.className='mall-member-badge';badge.textContent='密使';dl.append(badge);}
    if(row.mallPoints||(row.currency==='crystals'&&row.packSize)){
        var point=document.createElement('span');point.className='mall-source-points';point.textContent='★';
        point.setAttribute('aria-label',row.mallPoints?'购买可获得'+row.mallPoints+'点商城积分':'商城积分');dl.append(point);
    }
    return dl;
}
//左侧白纸预览：盒帽/交通工具戴在正面盒子上，道具放大小图标
function pvShow(row){
    mallHideSourceDescription();
    $('#pvName').text(mallProductName(row));
    var iconOnly=window.BoxVideoWear?.icon(row.id);
    // Resolve the very same front frame used by the live character and backpack.
    var registered=row.type===0?window.BoxInventory?.describeHat(row.id,0):null;
    var fitted=registered?.seatFit||registered?.frame||registered?.cabinAttachment?registered:null;
    // The paper doll uses a full-size legacy face. Match its outline to the
    // native 53px idle pose used by head registrations, not the entire sprite.
    $('#pvAvatar .box').css({'z-index':'3','transform-origin':'0 0',
        'clip-path':window.BoxInventory?.coversBox?.(fitted)?'inset(50%)':'none',
        transform:fitted?.attachmentRole==='head'?'matrix(0.795,0,0,0.83,6.65,8.5)':'none'});
    var wall=document.querySelector('#pvWall');
    if(wall)wall.setAttribute('d','');
    $('#pvWear').css('z-index','4');
    if(iconOnly&&!iconOnly.frame&&!(fitted&&row.previewReason==='membership-unavailable')){
        var icon=document.createElement('img');icon.src='/legacy/'+iconOnly.src;icon.alt=row.name;icon.className='mall-flat-preview';
        $('#pvAvatar').hide();$('#pvItem').empty().append(icon).show();return;
    }
    if((!fitted||row.previewReason==='sold-out')&&Object.hasOwn(EPISODE2_PREVIEWS,row.id)){
        $('#pvAvatar').hide();$('#pvItem').empty().append(mallCropElement(row,140,120)).show();return;
    }
    if(row.type===3){
        $('#pvAvatar').hide();
        var icon=document.createElement('img');icon.src=mallImgSrc(row);icon.alt=row.name;
        $('#pvItem').empty().append(icon).show();
        return;
    }
    $('#pvItem').hide();$('#pvAvatar').show();
    //红框区域只有 150x140，二改再缩一档：盒帽 1.2、交通工具 1.0，别顶到白纸边
    // Larger episode 2 domes fit the existing paper without clipping their top.
    $('#pvAvatar').css('transform','scale('+(Object.hasOwn(EPISODE2_HATS,row.id)?1.05:row.type===2?1:1.2)+')');
    if(fitted){
        var cabin=!!fitted.cabinAttachment;
        var naturalHeight=Math.max(fitted.height, (fitted.showFoot?68:54)-Math.min(0,fitted.top));
        var fit=Math.min(1.16, 114/naturalHeight, 144/fitted.width);
        $('#pvAvatar').css('transform','scale('+fit+')');
        $('#pvAvatar .foot').css('display',fitted.showFoot?'block':'none');
        $('#pvAvatar .box').css('visibility',fitted.showBody?'visible':'hidden');
        var art;
        if(fitted.frame)art=mallCropElement(row,fitted.width,fitted.height,fitted);
        else{
            art=document.createElement('img');art.src='/legacy/'+fitted.src;art.alt='';
            Object.assign(art.style,{marginTop:'0',width:'100%',height:'100%',objectFit:'contain'});
        }
        if(fitted.mirror)art.style.transform='scaleX(-1)';
        var wear=$('#pvWear').css({width:fitted.width+'px',height:fitted.height+'px','margin-top':fitted.top+'px',
            'margin-left':fitted.left+'px',transform:'none'}).empty().append(art);
        var lining=fitted.attachmentRole==='head'&&!fitted.underBody&&window.BoxVideoWear?.liningFor?.(fitted,0);
        if(wall&&lining){
            var shell=fitted.frame?art.querySelector('img'):art;
            // Do not show a floating liner while the art is loading, or let a
            // slow previous selection put its opening on the next preview.
            var lineFace=function(){
                if(!document.querySelector('#pvWear')?.contains(art))return;
                wall.setAttribute('fill',lining[0]);
                wall.setAttribute('transform',lining[2]||'');
                wall.setAttribute('d',lining[1]);
                if(lining[3])$('#pvAvatar .box').css('clip-path','url(#pvWindow)');
            };
            if(shell.complete&&shell.naturalWidth)lineFace();
            else shell.addEventListener('load',lineFace,{once:true});
        }
        if(cabin){
            // The face belongs between the envelope and the front of the basket.
            $('#pvAvatar .box').css('z-index','5');
            wear.css('z-index','auto');
            var lip=document.createElement('img');lip.src=art.src;lip.alt='';lip.className='mall-basket-lip';
            lip.style.clipPath='inset('+(100*fitted.cabinAttachment.frontClip[0][1])+'% 0 0)';
            wear.append(lip);
        }
        return;
    }
    var cfg=PV[row.id];
    if(!cfg&&window.CAP_PACKS&&window.CAP_PACKS[row.id]){
        //帽包/车包：摆法在 dirs[0]（南=正面）里，sfoot/sbody=0 表示把弹簧脚/盒身藏进贴图
        var e=window.CAP_PACKS[row.id],d=(e.dirs&&e.dirs[0])||{};
        cfg={src:'wear/custom/'+row.id+'/s.png',
             w:d.w==null?64:d.w, mt:d.mt==null?-8:d.mt, ml:d.ml==null?-8:d.ml,
             foot:e.sfoot===0?0:1, body:e.sbody===0?0:1,
             imgStyle:'margin-top:0',//帽包的 mt 已经是不含那 15 像素的净位置，预览别再吃一次
             mirror:!!d.mirror};
    }
    $('#pvAvatar .foot').css('display',cfg&&cfg.foot===0?'none':'block');
    $('#pvAvatar .box').css('visibility',cfg&&cfg.body===0?'hidden':'visible');
    var $wb=$('#pvWear');
    if(!cfg){$wb.empty();return;}
    $wb.css({'width':cfg.w+'px','height':cfg.h?cfg.h+'px':'auto','margin-top':cfg.mt+'px','margin-left':cfg.ml+'px','transform':'scale('+(cfg.sc||1)+')'});
    //帽包/车包的摆法数值和内置款一字不差，那条 -15px 也要照吃，否则预览比游戏里低 15 像素
    var imgAttr=cfg.imgStyle?' style=\''+cfg.imgStyle+'\'':'';
    //帽包正面图若是镜像位（车头朝右那档），预览也跟着翻，和地图里一致
    var pvCls=cfg.svg?'svgWear':(cfg.mirror?'mirror':'');
    $wb.html('<img src=\''+(cfg.local?cfg.src:'assets/'+cfg.src)+'\''+imgAttr+(pvCls?' class=\''+pvCls+'\'':'')+'>');
}
// 第二集 11:04 / 12:05 / 12:11：带商品、价格、币种的活页本确认单。
// Build DOM from the authoritative catalog, not from markup in a card.
function mallPurchaseConfirmation(row){
    var content=document.createElement('div');content.className='mall-order-sheet';
    var unit=row.currency==='crystals'?'盒晶':'盒币';
    var product=document.createElement('div');product.className='mall-order-product';
    var icon=document.createElement('div');icon.className='mall-order-icon';
    var art=mallCropElement(row,82,82);
    if(!art){art=document.createElement('img');art.src=mallImgSrc(row);art.alt='';}
    icon.append(art);
    var name=document.createElement('strong');name.className='mall-order-name';name.textContent=mallProductName(row);
    var price=document.createElement('span');price.className='mall-order-total';price.textContent='价格　'+row.price+' '+unit;
    price.dataset.currency=row.currency||'coins';
    product.append(icon,name,price);
    if(row.originalPrice&&row.discountLabel){
        var sale=document.createElement('span');sale.className='mall-order-sale';
        sale.textContent='原价 '+row.originalPrice+' '+unit+' · '+row.discountLabel;
        product.append(sale);
    }
    var quantity=1;
    if(row.magic&&row.packSize){
        var pack=document.createElement('span');pack.className='mall-order-sale';
        pack.textContent='每包 '+row.packSize+' 件 · 购买 1 包';product.append(pack);
    }else if(row.magic){
        var stepper=document.createElement('div');stepper.className='mall-magic-quantity';
        var amount=document.createElement('output');amount.setAttribute('aria-live','polite');
        var smaller=document.createElement('button'),larger=document.createElement('button');
        smaller.type=larger.type='button';smaller.textContent='−';larger.textContent='+';
        smaller.setAttribute('aria-label','减少数量');larger.setAttribute('aria-label','增加数量');
        function setQuantity(n){
            quantity=Math.max(1,Math.min(99,n));
            smaller.disabled=quantity<=1;larger.disabled=quantity>=99;
            amount.textContent=quantity+' 件';price.textContent='共 '+row.price*quantity+' 盒币';
        }
        smaller.addEventListener('click',function(){setQuantity(quantity-1);});
        larger.addEventListener('click',function(){setQuantity(quantity+1);});
        stepper.append(smaller,amount,larger);product.append(stepper);setQuantity(1);
    }
    var question=document.createElement('p');question.textContent=row.previewReason==='membership-unavailable'?
      '体验期间可购买，期满保留。确定购买吗？':'确定要购买该物品吗？';
    content.append(product,question);
    return swal({className:'mall-purchase-confirm',title:'购买',content:content,buttons:['取消','购买']})
      .then(function(yes){return yes?quantity:0;});
}
// 第二集 31:20：只有确认的重复购买才显示这张便签，不覆盖待重试的回执。
function showMallDuplicate(){
    var content=document.createElement('div');content.className='mall-purchase-duplicate-content';
    var title=document.createElement('strong');title.textContent='购买失败！';
    var copy=document.createElement('p');copy.textContent='你已经有这件物品啦！';
    content.append(title,copy);
    return swal({content:content,className:'mall-purchase-duplicate',button:'知道了'});
}
// Source-led 12:08 receipt; only the purchase ACK below opens it.
function showMallPurchaseSuccess(itemName,destination,awarded,chargeCards){
    var content=document.createElement('div');content.className='mall-purchase-success-content';
    content.setAttribute('aria-label','购买成功');
    var art=document.createElement('img');art.className='mall-purchase-success-art';
    art.src='assets/UI/episode2/purchase-success-v2.png';art.alt='';art.setAttribute('aria-hidden','true');
    var copy=document.createElement('p');copy.className='mall-purchase-success-copy';
    copy.textContent='“'+String(itemName)+'”已经放入“'+destination+'”';
    content.append(art,copy);
    if(chargeCards===1){
        var card=document.createElement('p');card.className='mall-success-award';card.textContent='另赠充电卡 ×1，已放入背包';content.append(card);
    }else if(Number.isSafeInteger(awarded)&&awarded>0){
        var bonus=document.createElement('p');bonus.className='mall-success-award';bonus.textContent='商城积分 +'+awarded;
        content.append(bonus);
    }
    return swal({content:content,className:'mall-purchase-success',
        button:{text:'知道了',className:'mall-purchase-success-confirm'}});
}
$(function() {
    $('#coin').html(coin);
    // ATM提款：把银行 ATM 页叠在商城里。atm.js 的 quit() 调的是 window.parent.methods.closeFrame()，
    // 这里 parent 就是本页，所以本页自报一个 methods；余额靠 coin.js 的 heziCoin.paint 同步到 #coin。
    window.methods = window.methods || {};
    window.methods.closeFrame = function () {
        $('#atmWrap').hide();
        $('#atmFrame').attr('src', '');
        coin = parseInt(mallStorage.getItem('coin'), 10) || 0;
        heziCoin.paint(coin);
    };
    $('#atmHot').click(function () {
        $('#atmWrap').show();
        $('#atmFrame').attr('src', 'atm/index.html');
    });
    $('#pvBox').html(FRONT_SVG);
    var skin=mallStorage.getItem('skin')||'#FFBF0C';
    $('#pvBox .spriteFace,#pvBox .spriteMouth').css('fill',skin);
    var buying=false;
    // These are directions to two in-world stands, not catalogue rows.
    // Keep them outside the paged and priced collections.
    var gearDock=document.querySelector('#mallTravelGear');
    var gearUpdates=[];
    function bindTravelGear(){
        if(!gearDock||window.parent===window)return;
        gearDock.hidden=false;
        [
            {id:'space',aliases:['10007'],name:'太空头盔',label:'免费领取',route:'去城西商城免费领取'},
            {id:'shark',aliases:['10033'],name:'鲨鱼帽',label:'码头租借',route:'去码头租借'}
        ].forEach(function(entry){
            var link=document.createElement('button');
            link.type='button';link.disabled=true;link.dataset.gear=entry.id;
            var title=document.createElement('strong'),action=document.createElement('span');
            title.textContent=entry.name;link.append(title,action);gearDock.append(link);
            gearUpdates.push(function(state){
                var inBag=BoxMallStore.owns(entry);
                action.textContent=inBag?'在背包里':entry.label;
                link.setAttribute('aria-label',(inBag?'在背包中查看':entry.route)+entry.name);
                link.title=inBag?'只定位，不自动更换':'只带路，不自动领取或扣费';
                link.disabled=buying||!state.ready||!!state.pending||!!state.wallet?.pending;
            });
            link.addEventListener('click',function(){
                var state=BoxMallStore.state,p=BoxMallStore.read();
                if(!link.isConnected||link.disabled||buying||!state.ready||state.pending||state.wallet?.pending||
                   !p?.account||!p.scene||!Number.isSafeInteger(p.server))return;
                window.parent.postMessage({type:'box-world:journey-go',rule:'travel-gear',destination:entry.id,
                    target:{account:String(p.account),server:p.server,scene:p.scene}},window.location.origin);
            });
        });
    }
    bindTravelGear();
    // Recent views are scoped to the open shop. No persistent cross-account history.
    var recent=[],recentPanel=document.querySelector('#mallRecent'),recentScope=null;
    function showRecent(){
        if(recentPanel)recentPanel.hidden=curCat==='dj';
        if(!recentPanel)return;
        if(recentScope&&!BoxMallStore.isCurrent(recentScope))recent=[];
        recentPanel.replaceChildren();
        recent.forEach(function(row){
            var line=document.createElement('div');line.className='mall-recent-line';
            var view=document.createElement('button');view.type='button';view.className='mall-recent-preview';
            view.textContent=mallProductName(row);view.title='预览 '+mallProductName(row);
            view.addEventListener('click',function(){if(view.isConnected)pvShow(row);});
            var buy=document.createElement('button');buy.type='button';buy.className='mall-recent-buy';
            var owned=BoxMallStore.owns(row),label=owned?'已拥有':mallCanPurchase(row)?'购买':mallPreviewLabel(row);
            buy.textContent=label;buy.setAttribute('aria-label','最近浏览：'+label+' '+mallProductName(row));
            buy.disabled=buying||!mallCanPurchase(row)||!BoxMallStore.canBuy(row);
            buy.addEventListener('click',function(){if(buy.isConnected&&!buy.disabled)confirmPurchase(row);});
            line.append(view,buy);recentPanel.append(line);
        });
    }
    function remember(row){
        if(!row||!BoxMallStore.state.ready)return;
        if(!recentScope||!BoxMallStore.isCurrent(recentScope)){recentScope=BoxMallStore.capture();recent=[];}
        recent=[row].concat(recent.filter(function(r){return r.id!==row.id;})).slice(0,3);
        showRecent();
    }
    function updateBuyButtons(){
        showRecent();
        $('.mallItem input').each(function(){var row=item[Number(this.dataset.g)],known=mallCanPurchase(row),owned=BoxMallStore.owns(row);this.disabled=buying||!known||!BoxMallStore.canBuy(row);this.value=owned?'已拥有':!known?mallPreviewLabel(row):'购买';this.setAttribute('aria-label',owned||!known?row.name+'：'+this.value:'购买 '+mallProductName(row));});
        var state=BoxMallStore.state,pending=state.pending,message=document.querySelector('#mallPurchaseMessage'),retry=document.querySelector('#mallPurchaseRetry'),status=document.querySelector('#mallPurchaseStatus');
        var dates=document.querySelector('#mallZodiacNote'),exhibit=document.querySelector('#mallZodiac');
        if(exhibit&&zodiac&&state.zodiacExpired)exhibit.textContent='星座展';
        if(dates){
            dates.hidden=!zodiac||curCat!=='rec'||recommendation!=='zodiac';
            if(!dates.hidden)dates.textContent=state.zodiacExpired?'价格已变，请重新打开商城':
                zodiac.active?'五一重温 · 4月25日—5月1日 · 原价六折':'每年 4月25日—5月1日 重温六折展';
        }
        if(message)message.textContent=state.notice||(pending?'“'+pending.name+'”购买结果待确认，请重试刚才购买。':'');
        if(retry){retry.hidden=!pending;retry.disabled=buying||!!pending?.inflight;}
        if(status)status.hidden=!state.notice&&!pending;
        gearUpdates.forEach(function(update){update(state);});
    }
    function readPurchaseProfile(){
        var profile=BoxMallStore.read(),inv=profile?.inventory||{};
        bpCapList=inv.caps||[];bpTransList=inv.transports||[];bpItemList=inv.items||[];coin=profile?.coins;
    }
    function finishPurchase(promise,name,scope,itemId){
        return promise.then(function(data){
            if(!BoxMallStore.isCurrent(scope))return;
            readPurchaseProfile();
            var units=data.receipt?.units||data.receipt?.quantity;
            var product=item.find(function(row){return row.id===itemId;})||data.item;
            var destination=product?.type===2?'交通工具':'背包';
            showMallPurchaseSuccess((data.item&&data.item.name||name)+(units>1?' × '+units:''),destination,data.receipt?.mallPointsAwarded,data.chargeCards);
        })
        .catch(function(error){
            if(!BoxMallStore.isCurrent(scope))return;
            var product=item.find(function(row){return row.id===itemId;});
            if(product&&!product.magic&&!error?.pending&&!BoxMallStore.state.pending&&
               ((error?.status===409&&error.code==='ALREADY_OWNED')||
                (error?.code==='OWNED_LOCALLY'&&BoxMallStore.owns(product)))){
                showMallDuplicate();
                return BoxMallStore.reconcileOwned(product,scope).then(function(){
                    if(BoxMallStore.isCurrent(scope))readPurchaseProfile();
                });
            }
            swal('系统提示',heziCoin.msg(error,'购买'));
        })
        .finally(function(){buying=false;updateBuyButtons();});
    }
    var unsubscribe=BoxMallStore.subscribe(updateBuyButtons);
    document.querySelector('#mallCrystalExchange')?.addEventListener('click',function(){BoxMallStore.openExchange();});
    document.querySelector('#mallCrystalRefresh')?.addEventListener('click',function(){BoxMallStore.refreshWallet();});
    document.querySelector('#mallPurchaseRetry')?.addEventListener('click',function(){var p=BoxMallStore.state.pending;if(!p||p.inflight||buying)return;buying=true;var scope=BoxMallStore.capture();updateBuyButtons();finishPurchase(BoxMallStore.retry(),p.name,scope,p.itemId);});
    window.addEventListener('pagehide',unsubscribe,{once:true});
    // Fixed links only open a preview. Prices and ownership come from the
    // current server catalogue, not from the NPC or a URL parameter.
    var requested=window.location?.hash==='#snailcar'?'snailcar':window.location?.hash==='#mooncake'?'mooncake':
        window.location?.hash==='#teacup'?'40034':window.location?.hash==='#camera'?'16010':null;
    item=[];
    buildList();
    BoxMallStore.ready.then(function(catalog){
        var awards=catalog.mallPoints?.awards||{};
        zodiac=catalog.zodiac||null;
        var exhibit=document.querySelector('#mallZodiac');
        if(exhibit&&zodiac){
            exhibit.hidden=false;
            exhibit.textContent=zodiac.active?'星座六折':'星座展';
        }
        item=(catalog.items||[]).map(function(row){
            var points=row.currency==='crystals'&&row.purchasable===true&&Object.hasOwn(awards,row.id)?awards[row.id]:0;
            return Object.assign({},row,{type:Number(row.type),mallPoints:Number.isSafeInteger(points)&&points>0?points:0});
        });
        var book=catalog.mallPoints?.exhibits;
        if(Array.isArray(book)&&book.length===26&&book.every(function(row,i){return row?.id===String(80001+i)&&typeof row.name==='string';})){
            exhibits=book;
            document.querySelector('#tabDj')?.setAttribute('aria-disabled','false');
        }
        var magicTab=document.querySelector('#mallCategoryMagic');
        if(magicTab){
            magicTab.disabled=!item.some(function(row){return row.magic;});
            if(!magicTab.disabled&&window.location?.hash==='#magic'){
                curCat='magic';$('.mallTab').removeClass('active');$('#tabSq').addClass('active');
            }
        }
        var category=(requested==='snailcar'||requested==='40034')?'jt':requested==='16010'?'magic':'sq';
        var target=requested&&item.find(function(row){
            return row.id===requested&&row.type===CATTYPE[category]&&(category!=='magic'||row.magic);
        });
        if(target&&category!=='jt'){
            curCat=category;
            var catalogRows=catRows();
            curPage=mallPageKeys(catalogRows).find(function(page){
                return mallRowsForPage(catalogRows,page).some(function(entry){return entry.row===target;});
            })||1;
            curPageGroup=typeof curPage==='number'?Math.floor((curPage-1)/8):0;
            $('.mallTab').removeClass('active');$('#tabSq').addClass('active');
        }else if(target&&mallTransportSourcePage(target)>0){
            curCat='jt';curPage=mallTransportSourcePage(target);curPageGroup=0;
            $('.mallTab').removeClass('active');$('#tabJt').addClass('active');
        }else if(curCat==='jt')curPage=mallEntryPage(catRows());
        coin=BoxMallStore.read().coins;heziCoin.paint(coin);buildList();
        if(target&&curCat===category){
            var card=Array.from(document.querySelectorAll('.mallItem')).find(function(el){return el.dataset.itemId===target.id;});
            if(card){card.dataset.spotlight='true';pvShow(target);}
        }
        $('#pvBox .spriteFace,#pvBox .spriteMouth').css('fill',BoxMallStore.read().skin||'#FFBF0C');
    }).catch(function(){ $('#pvName').text('商城连接失败'); });
    function communityCategory(k){
        if((curCat!=='sq'&&curCat!=='magic')||k===curCat||k==='magic'&&!item.some(function(row){return row.magic;}))return;
        curCat=k;curPage=1;curPageGroup=0;buildList();
    }
    document.querySelector('#mallCategoryHats')?.addEventListener('click',function(){communityCategory('sq');});
    document.querySelector('#mallCategoryMagic')?.addEventListener('click',function(){communityCategory('magic');});
    document.querySelectorAll('#mallRecommendations button').forEach(function(b){
        b.addEventListener('click',function(){
            if(curCat!=='rec'||recommendation===b.dataset.page||b.dataset.page==='zodiac'&&!zodiac)return;
            requested=false;recommendation=b.dataset.page;curPage=1;curPageGroup=0;buildList();
        });
    });
    document.querySelector('#tabDj')?.addEventListener('keydown',function(e){
        if(e.key==='Enter'||e.key===' '){e.preventDefault();this.click();}
    });
    //分类标签
    $(document).on('click','.mallTab',function(){
        var k=this.id.substr(3).toLowerCase();
        // Catalogue-only entries never share purchase handlers with real inventory.

        if((k==='dj'&&!exhibits.length)||CATTYPE[k]===undefined||k===curCat)return;
        requested=false;curCat=k;curPage=mallEntryPage(catRows());curPageGroup=0;
        $('.mallTab').removeClass('active');
        $(this).addClass('active');
        buildList();
    });
    //分页按钮按当前分类商品数量生成（每页 9 件）
    function buildList(){
        mallHideSourceDescription();
        document.body.dataset.mallCategory=curCat;
        document.querySelector('#mallCategoryMagic')?.setAttribute('aria-selected',String(curCat==='magic'));
        document.querySelector('#mallCategoryHats')?.setAttribute('aria-selected',String(curCat!=='magic'));
        document.querySelectorAll('#mallRecommendations button').forEach(function(b){
            b.setAttribute('aria-pressed',String(b.dataset.page===recommendation));
        });
        var rows=catRows();
        var pages=mallPageKeys(rows);
        if(pages.indexOf(curPage)<0)curPage=pages[0];
        $('#mallList').empty();
        var visible=mallRowsForPage(rows,curPage);
        for (let i=0;i<visible.length;i++) $('#mallList').append(curCat==='dj'?exhibitCard(visible[i].row):mallProductElement(visible[i].row,visible[i].g));
        // The historical JPEG contains nine printed coin icons and Buy buttons.
        // Leave a blank paper cell over each unused slot (see 02 · 11:01).
        for(let i=visible.length;i<9;i++){
            var blank=document.createElement('div');blank.className='mall-empty-cell';blank.setAttribute('aria-hidden','true');
            $('#mallList').append(blank);
        }
        updateBuyButtons();
        renderMallPager($('#pageList'),pages);
        if(visible.length)(curCat==='dj'?showExhibit:pvShow)(visible[0].row);
        else $('#pvName').text('');
    }
    $(document).on('click','.mallPage',function(e){
        let key=this.id.substr(1),p=/^\d+$/.test(key)?Number(key):key;
        if(!p||p===curPage||mallPageKeys(catRows()).indexOf(p)<0) return;
        curPage=p;
        if(curCat!=='jt'&&typeof p==='number')curPageGroup=Math.floor((p-1)/8);
        buildList();
    });
    $(document).on('click','.mall-page-group',function(){
        if(curCat==='jt'||!this.isConnected||this.disabled)return;
        var step=Number(this.dataset.groupStep);if(step!==-1&&step!==1)return;
        showMallPageGroup(curPageGroup+step);
        if(this.disabled){var target=document.querySelector(step===1?'#mallPagePrevious':'#mallPageNext');target?.focus?.();}
    });
    //点商品格子的图或名字：左侧预览戴上/骑乘的样子
    $(document).on('click','.mallItem dt,.mallItem dd',function(e){
        if(requested){
            requested=false;
            document.querySelectorAll('.mallItem').forEach(function(el){delete el.dataset.spotlight;});
        }
        var g=$(this).closest('.mallItem').data('g');
        if(g!==undefined&&item[g]){pvShow(item[g]);remember(item[g]);}
    });
    $(document).on('click','.mallItem input',function(e){
        if(!this.isConnected||this.disabled)return;
        confirmPurchase(item[Number(this.dataset.g)]);
    });
    function confirmPurchase(row){
        if(buying||!mallCanPurchase(row)||!BoxMallStore.canBuy(row))return;
        remember(row);
        var name=row.name,crystal=row.currency==='crystals',balance=window.BoxCrystals?.snapshot;
        pvShow(row);var scope=BoxMallStore.capture();
        buying=true;updateBuyButtons();
        if(crystal&&balance&&balance.balance<row.price){swal({title:'盒晶不足',text:'需要'+row.price+'盒晶，当前'+balance.balance+'盒晶。',buttons:['再想想','兑换盒晶']}).then(function(exchange){if(exchange&&BoxMallStore.isCurrent(scope))BoxMallStore.openExchange();}).finally(function(){buying=false;updateBuyButtons();});return;}
        mallPurchaseConfirmation(row)
        .then(function(buy){if(!buy||!BoxMallStore.isCurrent(scope)){buying=false;updateBuyButtons();return;}return finishPurchase(BoxMallStore.purchase(row.id,false,buy),name,scope,row.id);});
    }
});
