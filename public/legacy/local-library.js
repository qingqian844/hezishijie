/* Book-room reconstruction from the af recording. The short stories below are
 * original writing, not the missing historical novel. Rewards stay on server. */
(function(root){
  'use strict';
  if(root.BoxLibrary?.mount)return;
  const ASSETS=Object.freeze({shelfOne:'/legacy/UI/library/shelf-one-v1.png',shelfTwo:'/legacy/UI/library/shelf-two-v1.png',reader:'/legacy/UI/library/reader-v1.png',
    cover:'/legacy/UI/library/island-cover.svg',hat:'/legacy/canvas/mall/assets/wear/custom/baozi/s.png',bag:'/legacy/UI/bb_button/backpack.png'});
  const BOOKS=Object.freeze([
    {id:'wind-post',title:'风铃邮局',sections:['没有地址的信','沿着风寻找','月亮下的回信'],paragraphs:[
      '早晨，小棠在门口捡到一封信。信封没有地址，只画着一枚小小的风铃。风吹过来时，纸边轻轻响了一声。',
      '她把信送到邮局。老邮差摇摇头：“没有地址的信，可以先问问寄信的人。”可信上连名字也没有。',
      '小棠没有拆开它。她用细绳把信固定在书包上，沿着风吹来的方向，一路走到旧车站。',
      '站台上的钟已经停了。屋檐下有三只风铃，却只有最小的一只没有响。它的铃舌不见了。',
      '一位修钟的爷爷搬来木梯。小棠扶住梯子，把从路边找来的圆木珠递给他。风铃重新唱起歌。',
      '爷爷认出信封上的图案：“这是山那边的小邮局。很久以前，我们约好每年互寄一封信。”',
      '两人坐上下午的慢车。窗外的田野变成一条绿色的带子。小棠抱着书包，生怕那封信又飞走。',
      '山那边的邮局门口坐着一位奶奶。她看见爷爷，先笑了，然后才接过信。原来今年的地址被雨水洗掉了。',
      '奶奶拆开信，里面只有一张画：年轻的他们一起挂起第一只风铃。没有一句长长的说明，却什么都记得。',
      '回程时，小棠得到一个空信封。“你也写一封吧，”奶奶说，“总有人在等你的消息。”',
      '她在月亮下面写信给远方的朋友，把今天遇到的人、听到的铃声都写了进去。这一次，她认真写好了地址。',
      '第二天，老邮差收下信，盖上圆圆的邮戳。门口风铃响了，小棠知道，一个新的故事已经出发。'
    ]},
    {id:'rain-station',title:'雨后的车站',sections:['一把小伞','等车的人','晴天的约定'],paragraphs:[
      '午后忽然下起大雨。阿舟只有一把小伞，伞边还破了一个洞。他躲在车站屋檐下，看雨点敲打铁皮。',
      '一个抱着花盆的小女孩跑过来。她的头发湿了，却一直把花盆抱在怀里。阿舟把干燥的位置让给她。',
      '女孩说，她要把花送给住院的姐姐。阿舟看见叶子上只有一个花苞，小得像一粒绿色纽扣。',
      '下一班车还要很久。两人找来一只旧纸盒，替花盆挡住斜吹进来的雨。小小的屋檐下，花有了自己的房子。',
      '卖报的叔叔拿来胶带，帮阿舟补好伞洞。一位赶路的奶奶递过一块干毛巾，给女孩擦头发。',
      '大家说起等车时遇见的事。原本陌生的几个人，一会儿就像认识很久的邻居，连雨声也不显得那么冷了。',
      '车灯终于出现在街角。阿舟撑起伞，把女孩和花盆送到车门前。司机等他们坐稳，才慢慢关上门。',
      '女孩从车窗里挥手。阿舟举着那把补好的伞，直到车子转过弯。雨还在下，他却不想急着回家了。',
      '一周后，车站的公告板上贴出一张照片。照片里的花开了，旁边写着：谢谢那天一起等雨停的人。',
      '阿舟在照片下面画了一把小伞。第二天，旁边又多了一个花盆、一条毛巾和一卷胶带。',
      '每逢下雨，总有人在屋檐下留出一点位置。有时只是挪开一个包，却能让另一个人不再淋雨。',
      '晴天到了，阿舟经过车站。补丁在阳光里透着淡淡的光。他把伞放进书包，知道下一场雨也不会太坏。'
    ]},
    {id:'seed-journey',title:'种子的旅行',sections:['口袋里的种子','迟来的绿芽','留给明年的礼物'],paragraphs:[
      '冬天整理外衣时，小麦从口袋里摸到一颗种子。它比石子轻，比米粒圆。她忘记自己是什么时候把它带回家的。',
      '她给种子找来一个空花盆，铺上松软的土。窗边很安静，每天早上，她都会问一句：“今天准备醒来了吗？”',
      '三天过去，花盆里没有变化。小麦想把种子挖出来看看，妈妈提醒她：“等一等，也是一件要认真做的事。”',
      '她在纸上画出花盆，每天记下天气和浇水的时间。画到第七个小太阳时，泥土终于裂开了一道细缝。',
      '小芽顶着一粒土钻出来，身子弯弯的。小麦没有伸手替它掸土，而是把花盆挪到有温柔阳光的地方。',
      '一阵大风吹开窗户。小麦及时关窗，却发现两片叶子已经倒向一边。她插上一根小木棒，轻轻扶住细茎。',
      '春天过去，花盆里的绿叶越长越密。来做客的朋友问是什么花，小麦说还不知道，但每天都有新的事情可看。',
      '夏天的一个清晨，一朵白色小花在叶间打开。没有响亮的声音，没有特别的提醒，等待就这样有了答案。',
      '秋天，花谢了，留下一个干干的小荚。小麦数出六颗种子，原来一颗种子的旅行可以变成六条新的路。',
      '她把种子装进纸袋，分别写上朋友的名字。袋子里还放着一张小纸条：别急，记得给它一点时间。',
      '最后一颗种子留给了自己。她没有马上种下，而是把这一年的天气小画整理成册，放在种子旁边。',
      '又到冬天，小麦摸了摸口袋。那只小纸袋轻轻响着，像一个关于明年春天的约定。'
    ]},
    {id:'star-house',title:'星光小屋',sections:['屋顶的洞','借来的灯光','远方看得见'],paragraphs:[
      '山坡上的小屋有一个漏光的洞。白天，光点在地板上慢慢移动；夜里，小安躺下就能看见一颗星星。',
      '雨季快来了，他决定修好屋顶。可想到那颗熟悉的星星，他又有些舍不得。邻居说，也许可以给它留一扇窗。',
      '小安拿出旧玻璃，请木匠量尺寸。木匠没有收费，只请他帮忙把剩下的木屑装进袋子，留给隔壁的小兔窝。',
      '玻璃装好了。下雨的晚上，屋里没有再漏水。雨珠沿着小窗滑下，星星暂时躲起来，却没有真正离开。',
      '一天，山路停电了。回家的人只能摸着栏杆往前走。小安把台灯放到最高的窗边，替路口照出一小块光。',
      '很快，邻居也点起灯。每一盏灯都不亮，可隔着一段路就有一盏，大家终于看清了回家的方向。',
      '最晚到家的是邮差。他在门口停下，向山坡挥了挥手。小安第一次发现，自己的小屋也能成为别人的星星。',
      '电恢复以后，他仍在窗边留一盏小灯。有人晚归时，那盏灯总会亮着，不催促，也不追问。',
      '冬夜很冷，路过的人开始往窗台放小礼物：一只橘子、一张画，或者一句写在纸上的谢谢。',
      '小安把纸条收进盒子，把橘子分给邻居。那只原本空荡荡的屋子，渐渐装满了许多人的故事。',
      '新年夜，他从屋顶的小窗看星星。远处许多窗户也亮着，山坡像变成了一张安静的星图。',
      '小安关上门，却没有关掉窗边的灯。他知道，总会有人朝着这点光，走完回家的最后一段路。'
    ]},
    {id:'feather-secret',title:'白毛富人的烦恼',sections:['一枚会唱歌的扣子','满仓库的晴天','交换一阵风'],paragraphs:[
      '白先生有一座仓库。每逢海上刮起雾，他便拉开抽屉，从里面挑一小块晴天，别在领口上。',
      '可是今天，抽屉里有东西在唱歌。他伸手一摸，摸到一枚圆滚滚的蓝扣子。它翻了个身，发出一声短短的汽笛。',
      '“我哪有这样的衣服？”白先生把扣子贴到耳边。汽笛后头传来一句话：“请把早晨还给我们！”',
      '白先生吓得竖起了满头白毛。他叫来跑腿的小栎，翻开厚厚的账本。三年前的今天，他买下了码头最后一个晴朗的早晨。',
      '小栎赶去码头。卖鱼人正举着一盏灯，在雾里给客人挑鱼。海鸥蹲成一排，没有一只肯起飞。',
      '“我只是想让仓库亮一点。”白先生打开门，里面亮得人睁不开眼。他摸着墙走了很久，才找到写着‘码头’的箱子。',
      '箱盖一掀，一排金色的波纹就溜到他脚边。可它们谁也不肯往外走。没有海风，波纹就找不到回家的路。',
      '仓库里有整整三百种晴天，却没有一阵风。小栎把两根手指含在嘴里，吹出一声长哨。',
      '码头上，海鸥听见了。最小的一只张开翅膀，第二只也跟着扑扇。那点小风越吹越大，一直吹进仓库。',
      '波纹游出了门，一串又一串。白先生站在门边，想伸手拦一拦，忽然听见蓝扣子笑了。',
      '太阳从海面升起来的时候，大家才发现，那根本不是扣子，而是一扇从船上掉下来的小舷窗。',
      '白先生把舷窗安回船头。第二天，他的仓库里一块晴天也没有了。可他拉开窗帘，屋子竟然比以前还亮。'
    ]},
    {id:'sun-mirror',title:'寻找日光水镜',sections:['照不见自己的镜子','树根下的站台','最后一束光'],paragraphs:[
      '湿地有一面镜子，只照得出不在跟前的东西。小栎站在镜子前，看见了一条挂满水珠的船缆。',
      '“这是哒哒号的缆绳！”她刚把手放到镜框上，一串凉丝丝的气泡就从指缝里冒出来。',
      '镜子那头的岸上，芦苇倒着长。小栎跳下去，鞋底稳稳地踩住了天空。口袋里的车票却掉到了树梢上。',
      '一只系着领结的蜗牛替她捡回车票。“请问，去海边的车往哪儿开？”蜗牛指了指树根。',
      '树根底下果然有个小站台。站牌写着：每日一班，日落时发车。小栎看看头顶，太阳纹丝不动。',
      '“我们有好几天没有影子了，”蜗牛说，“要是能找到日光水镜，或许能把太阳送回去。”',
      '小栎趴下来观察水珠。每一颗里面都有小小的她，只有一颗，里面是一条挂满水珠的船缆。',
      '她用手心托起那颗水珠。水珠里传来急促的声音：“谁在那边？我们的船迷路了！”',
      '小栎认出了船上水手的声音。她将水珠举高，想让他看见站牌，阳光却先一步穿过了水珠。',
      '一束细细的光落到站台上。蜗牛高兴地喊起来：“快看！我的影子，连领结也有！”',
      '太阳缓缓滑向海面。末班车来了，车厢里坐着一船水手。大家你看看我，我看看你，忍不住笑起来。',
      '小栎下车时把水珠留在站台。此后，每当船只走进浓雾，树根下就会准时亮起一盏灯。'
    ]},
    {id:'island-signal',title:'恐龙岛危机',sections:['海怪敲了三下','会走路的小岛','给灯塔的回信'],paragraphs:[
      '哒哒号快到恐龙岛了。小栎已经能看见岸边那座红白相间的灯塔。奇怪的是，灯塔正在一寸一寸地往海里走。',
      '咚、咚咚！有谁从外面敲了三下船舷。小栎推开舷窗，一只比窗子还大的眼睛正好奇地望着她。',
      '船长举起望远镜：“海怪！”大伙儿都躲进船舱。小栎没来得及关窗，一条湿漉漉的触手递进来一只小鞋。',
      '鞋底有三道短短的划痕。它太大了，够小栎在里面睡个午觉。她记得，岛上只有小恐龙穿这样的鞋。',
      '灯塔又走了一步。小栎这才发现，它下面露出了四只脚，其中一只光着，正小心翼翼地避开礁石。',
      '“是小恐龙背着灯塔在走！”船长转动舵轮，绕到岛的另一边。那儿原本有座小桥，如今只剩两排木桩。',
      '隔着海峡，三只刚出壳的小恐龙挤在一块礁石上。潮水涨得太快，大恐龙想借灯塔的光，给孩子们照出一条路。',
      '可是灯塔太重，光也只照得到天上。小栎朝那只大眼睛敲了三下窗框。咚、咚咚！',
      '八条触手一起伸出海面。第一条接住鞋，第二条扶住灯塔，剩下的六条手拉着手，搭成一座软绵绵的桥。',
      '小恐龙不敢动。小栎从口袋掏出一块点心，掰成三份。它们闻到香味，摇摇晃晃地跑过了桥。',
      '最后一只刚跑到岸上，海水就漫过了礁石。大恐龙低下头，把灯塔放回原处，又把那只小鞋递还给了海怪。',
      '回程的夜里，灯塔忽然闪了三下。一长，两短。小栎跑到船头，也用手电照了三下。远处，八条触手向她挥了挥。'
    ]}
  ].map(book=>Object.freeze({...book,sections:Object.freeze(book.sections),paragraphs:Object.freeze(book.paragraphs)})));
  const ADVENTURES=BOOKS.slice(4),volumeOf=book=>ADVENTURES.indexOf(book)+1;
  const READ_VERSION='local-library-book-read-v1';
  let options={},fallbackProfile={},initialized=false,layer=null,panel=null,shown=false,shelf=0,bookId='',coverId='',flip='',spread=0,epoch=0,pending=null,returnFocus=null,notice='',success=false;
  let renderVersion=0,readVersion=0,identityEpoch=0,knownScope=null,readPending=null,readAttempt=null,terminal=false,nonceSequence=0;
  const listeners=[];
  let atlas=false;
  // out1.1 的 book-shelf 同时是穿越图入口。借用阅读层而不是开第二个
  // game2，回书架时仍停在原页；地图绝不提交阅读和任务进度。
  const atlasUrl='canvas/big_img/index.html?v=video-212';
  function openAtlas(){
    if(terminal||readScope().scene!=='book')return false;
    if(!shown)open();
    if(!shown||bookId||coverId||busy()||atlas)return false;
    atlas=true;notice='';render();return true;
  }
  function foldAtlas(){
    if(!atlas||!shown)return;
    atlas=false;render();panel.querySelector('.library-map-button')?.focus({preventScroll:true});
  }
  function onAtlasMessage(event){
    const frame=atlas&&panel?.querySelector('.library-map-frame');
    if(!frame||!frame.contentWindow||frame.contentWindow!==event.source||
       event.origin!==root.location.origin||event.data?.type!=='box-world:return-bookshelf')return;
    foldAtlas();
  }
  function renderAtlas(){
    const frame=make('iframe','library-map-frame');
    frame.src=atlasUrl;frame.title='三国穿越图';
    panel.className='library-panel library-atlas';panel.setAttribute('aria-label',frame.title);
    panel.append(frame,button('library-close','合上穿越图',foldAtlas));
  }
  const profile=()=>options.getProfile?.()||root.BoxAPI?.getProfile?.()||fallbackProfile;
  const account=()=>String(profile()?.account||'');
  const make=(tag,cls,text)=>{const el=document.createElement(tag);if(cls)el.className=cls;if(text!==undefined)el.textContent=String(text);return el;};
  function readScope(){const p=profile()||{};return {account:String(p.account||''),server:Number.isSafeInteger(p.server)?p.server:0,scene:String(root.BoxScenes?.current||root.BoxGame?.currentScene||p.scene||''),visitOwner:String(p.visitOwner||p.account||'')};}
  const sameScope=(a,b)=>a.account===b.account&&a.server===b.server&&a.scene===b.scene&&a.visitOwner===b.visitOwner;
  function syncIdentity(){const next=readScope();if(knownScope&&(next.account!==knownScope.account||next.server!==knownScope.server))identityEpoch++;knownScope=next;return next;}
  const button=(cls,label,fn,text)=>{const el=make('button',cls,text),scope=syncIdentity(),ticket={epoch,renderVersion,identityEpoch,scope};el.type='button';el.setAttribute('aria-label',label);el.addEventListener('click',event=>{event.preventDefault();event.stopPropagation();const current=syncIdentity();if(!terminal&&shown&&panel&&el.isConnected&&[...panel.querySelectorAll('button')].includes(el)&&ticket.epoch===epoch&&ticket.renderVersion===renderVersion&&ticket.identityEpoch===identityEpoch&&sameScope(ticket.scope,current))fn();});return el;};
  const readCurrent=task=>!terminal&&shown&&task.version===readVersion&&task.identityEpoch===identityEpoch&&bookId===task.body.bookId&&sameScope(task.scope,syncIdentity());
  const reading=()=>Boolean(readPending&&readCurrent(readPending));
  const busy=()=>Boolean(pending&&pending.account===account())||reading();
  function cancelRead(){readVersion++;readAttempt=null;readPending=null;}
  function endPage(){terminal=true;close();listeners.splice(0).forEach(([name,fn])=>root.removeEventListener(name,fn));initialized=false;options={};fallbackProfile={};}
  function ownsHat(p=profile()){
    const known=value=>['10180','baozi','包子帽'].includes(String(value||''));
    if(known(p?.outfit?.hat)||known(p?.hat)||known(p?.cap))return true;
    if(p?.cap&&typeof p.cap==='object'&&(known(p.cap.id)||known(p.cap.name)))return true;
    return (p?.inventory?.caps||[]).some(row=>Array.isArray(row)?known(row[0])||row[1]==='包子帽':known(row?.id)||row?.name==='包子帽');
  }
  function listen(name,fn){root.addEventListener(name,fn);listeners.push([name,fn]);}
  function init(next={}){
    if(terminal)return root.BoxLibrary;
    const previous=account();options={...options,...next};if(next.profile)fallbackProfile=next.profile;
    if(previous&&account()&&previous!==account())close();
    if(!initialized){initialized=true;
      listen('box:profile',event=>{const before=knownScope,value=event.detail;if(!value?.account)return;if(!options.getProfile&&!root.BoxAPI?.getProfile)fallbackProfile=value;const after=syncIdentity();if(before&&!sameScope(before,after))close();if(shown&&!atlas)render();});
      listen('message',onAtlasMessage);listen('box:scenechanged',close);listen('box:logout',endPage);listen('pagehide',endPage);
    }
    fallbackProfile=profile()||{};syncIdentity();if(shown)render();return root.BoxLibrary;
  }
  function open(){
    if(terminal)return false;
    init();if(shown)return;shown=true;shelf=0;bookId='';spread=0;notice='';success=false;epoch++;
    options.stopMovement?.();returnFocus=document.activeElement;layer=make('div','library-layer');layer.id='libraryLayer';
    for(const name of ['pointerdown','pointerup','click','wheel'])layer.addEventListener(name,event=>event.stopPropagation());
    layer.addEventListener('keydown',onKey);panel=make('section','library-panel');panel.tabIndex=-1;panel.setAttribute('role','dialog');panel.setAttribute('aria-modal','true');layer.append(panel);(options.container||document.body).append(layer);render();panel.focus();
    // Warm the two page backgrounds only for actual library visitors.
    if(typeof root.Image==='function')for(const url of [ASSETS.shelfTwo,ASSETS.reader,ASSETS.cover]){
      const image=new root.Image();image.src=url;
    }
  }
  function close(){shown=false;atlas=false;coverId='';flip='';epoch++;cancelRead();success=false;notice='';layer?.remove();layer=null;panel=null;if(returnFocus?.isConnected)returnFocus.focus?.();returnFocus=null;}
  function destroy(){close();listeners.splice(0).forEach(([name,fn])=>root.removeEventListener(name,fn));initialized=false;}
  function currentBook(){return BOOKS.find(book=>book.id===bookId);}
  function turnShelf(delta){if(!shown||atlas||bookId||coverId||![-1,1].includes(delta))return false;const next=shelf+delta;if(next<0||next>1)return false;shelf=next;notice='';render();return true;}
  function read(id){if(terminal||!shown||atlas||!BOOKS.some(book=>book.id===id))return false;if(readPending&&readCurrent(readPending)&&bookId===id)return true;cancelRead();epoch++;coverId='';flip='';bookId=id;spread=0;notice='';success=false;render();const scope=syncIdentity();if(typeof options.readBook==='function'&&/^\d{1,9}$/.test(scope.account)&&scope.server>=1&&scope.server<=120&&scope.scene==='book'){const nonce=root.crypto?.randomUUID?.()||'library-'+Date.now().toString(36)+'-'+(++nonceSequence).toString(36)+'-'+Math.random().toString(36).slice(2);readAttempt={scope,identityEpoch,version:readVersion,body:{bookId:id,version:READ_VERSION,nonce},request:options.readBook,failed:false};sendRead(readAttempt);}return true;}
  function goSpread(next){
    if(next<0||next>7||next===spread)return false;
    epoch++;flip=next>spread?'forward':'backward';spread=next;
    if(!readAttempt?.failed)notice='';
    render();return true;
  }
  function turn(delta){if(!shown||!bookId||success||![-1,1].includes(delta))return false;return goSpread(spread+delta);}
  function back(){epoch++;cancelRead();bookId='';coverId='';flip='';spread=0;notice='';success=false;render();}
  async function sendRead(task){
    if(!readCurrent(task)||reading())return false;readPending=task;task.failed=false;notice='';render();
    try{
      const data=await task.request({...task.body}),record=data?.libraryRead,book=BOOKS.find(row=>row.id===task.body.bookId),p=data?.profile,current=syncIdentity(),saved=profile();
      const sameBook=data?.book&&JSON.stringify({id:data.book.id,title:data.book.title,sections:data.book.sections,paragraphs:data.book.paragraphs})===JSON.stringify(book);
      const valid=record?.bookId===task.body.bookId&&record.version===READ_VERSION&&record.nonce===task.body.nonce&&/^[a-f0-9]{64}$/.test(record.contentHash||'')&&typeof record.receiptId==='string'&&record.receiptId.startsWith('library-read:')&&record.context?.account===task.scope.account&&record.context.server===task.scope.server&&record.context.scene==='book'&&sameBook
        &&record.context.visitOwner===task.scope.visitOwner&&p?.account===task.scope.account&&p.server===task.scope.server&&p.scene==='book'&&String(p.visitOwner||p.account)===task.scope.visitOwner&&Number.isSafeInteger(p.revision)&&p.revision>=0&&Number.isSafeInteger(saved?.revision)&&saved.revision>=0&&p.revision>=saved.revision;
      if(!valid)throw Error('阅读结果尚未确认，请重试。');
      if(!terminal&&task.identityEpoch===identityEpoch&&sameScope(task.scope,current)&&typeof root.BoxAPI?.adopt==='function')root.BoxAPI.adopt(p);
      return true;
    }catch(error){if(readCurrent(task)){task.failed=true;notice=String(error?.message||'暂时无法确认阅读，请重试。');}return false;}
    finally{if(readPending===task)readPending=null;if(readCurrent(task))render();}
  }
  function onKey(event){
    event.stopPropagation();if(event.key==='Escape'){event.preventDefault();if(atlas)foldAtlas();else if(success){success=false;render();}else if(coverId||bookId)back();else close();}
    else if(atlas){
      if(event.key==='Tab'){
        event.preventDefault();
        panel.querySelector(document.activeElement===panel.querySelector('.library-close')?'.library-map-frame':'.library-close')?.focus();
      }
    }
    else if(event.key==='ArrowLeft'||event.key==='ArrowRight'){event.preventDefault();const delta=event.key==='ArrowLeft'?-1:1;if(bookId)turn(delta);else if(coverId){if(delta===1)read(coverId);else back();}else turnShelf(delta);}
    else if(event.key==='Tab'){const controls=[...panel.querySelectorAll('button:not(:disabled)')];if(success){const confirm=panel.querySelector('.library-success-confirm');event.preventDefault();confirm?.focus();return;}const first=controls[0],last=controls.at(-1);if(event.shiftKey&&(document.activeElement===first||document.activeElement===panel)){event.preventDefault();last?.focus();}else if(!event.shiftKey&&(document.activeElement===last||document.activeElement===panel)){event.preventDefault();first?.focus();}}
  }
  function render(){
    if(!shown||!panel||atlas&&panel.querySelector('.library-map-frame'))return;renderVersion++;const focused=document.activeElement?.getAttribute?.('aria-label');panel.replaceChildren();panel.className='library-panel '+(bookId?'library-reader':coverId?'library-cover':'library-shelf');panel.setAttribute('aria-label',bookId?currentBook().title+'·原创短篇':coverId?'历险记封面':'盒子书屋');panel.setAttribute('aria-busy',String(busy()));
    if(atlas){renderAtlas();return;}
    panel.append(button('library-close','关闭书房阅读',close));
    if(bookId)renderReader();else if(coverId)renderCover();else renderShelf();
    if(notice){const status=make('p','library-notice',notice);status.setAttribute('role','status');if(readAttempt?.failed&&readCurrent(readAttempt))status.append(button('library-read-retry','重试打开书本',()=>sendRead(readAttempt),'重试'));panel.append(status);}
    if(success)renderSuccess();
    else{
      const previous=[...panel.querySelectorAll('button:not(:disabled)')].find(el=>el.getAttribute('aria-label')===focused);
      (previous||(coverId?panel.querySelector('.library-jacket'):null)||panel).focus({preventScroll:true});
    }
  }
  function picture(src,cls){
    const img=make('img',cls);img.src=src;img.alt='';return img;
  }
  function renderCover(){
    const book=BOOKS.find(b=>b.id===coverId),volume=volumeOf(book);
    const cover=button('library-jacket library-jacket-'+volume,'翻开'+book.title,()=>read(book.id));
    cover.append(picture(ASSETS.cover,'library-jacket-art'),
      make('span','library-banner','盒子勇士历险记 '+volume),
      make('strong','library-jacket-title',book.title),
      make('span','library-jacket-open','原创短篇　翻开阅读 ›'));
    panel.append(cover,button('library-return','返回书架',back,'返回书架'));
  }
  function renderShelf(){
    panel.append(picture(shelf?ASSETS.shelfTwo:ASSETS.shelfOne,'library-shelf-art'),
      make('h2','library-shelf-title',shelf?'盒子勇士历险记':'盒子书屋'),
      make('p','library-shelf-subtitle',shelf?'点击书脊翻开封面　·　读至末页领取包子帽':'原创小故事　翻开一本，开始阅读'));
    const entries=shelf?ADVENTURES:BOOKS.slice(0,1);
    entries.forEach((book,index)=>{
      const item=button('library-book-entry '+(shelf?'library-volume-'+index:'library-volume-single'),'阅读'+book.title,()=>{
        if(!shelf)return read(book.id);
        coverId=book.id;epoch++;render();
      });
      const spine=make('span','library-spine-title');
      if(shelf)spine.append(make('small','library-series','盒子勇士历险记'+'①②③'[index]));
      spine.append(make('span','library-short-title',book.title));item.append(spine);panel.append(item);
    });
    if(!shelf)BOOKS.slice(1,4).forEach((book,i)=>panel.append(button('library-stack-title library-stack-'+i,'阅读'+book.title,()=>read(book.id),book.title)));
    else panel.append(button('library-stack','返回原创小故事',()=>turnShelf(-1),'原创小故事'));
    if(readScope().scene==='book'){
      const map=button('library-map-button','打开三国穿越图',openAtlas,'三国穿越图');
      map.title='发现一张地图，打开看看？';panel.append(map);
      panel.append(button('library-map-button library-star','前往不死光年',()=>{
        if(root.BoxGame?.travelTo?.('lightyear'))close();
      },'不死光年'));
      if(shelf&&root.BoxGame?.openWaterMirror){
        const turn=epoch;
        panel.classList.add('library-mirror-shelf');
        panel.append(button('library-map-button library-water','水龙神的传人',()=>{
          if(turn!==epoch||!shown||!shelf||readScope().scene!=='book')return;
          close();root.BoxGame.openWaterMirror();
        },'水龙神的传人'));
      }
    }
    const nav=make('nav','library-shelf-nav');nav.setAttribute('aria-label','书架翻页');const prev=button('library-page-button','上一页书架',()=>turnShelf(-1),'上一页'),next=button('library-page-button','下一页书架',()=>turnShelf(1),'下一页');prev.disabled=shelf===0;next.disabled=shelf===1;nav.append(prev,make('span','library-shelf-number',(shelf+1)+'/2'),next);panel.append(nav);
  }
  function appendPage(page,number,book){
    const heading=make('h3','library-page-heading'),body=make('div','library-page-copy');
    if(number===0){page.className+=' library-title-page';heading.textContent=book.title;body.append(make('p','library-original','原创短篇'),make('p','library-intro',volumeOf(book)?'盒子勇士历险记 · 第'+volumeOf(book)+'册':'在一段小小的旅程里，发现身边的温暖。'),make('p','library-reading-hint','点击“下一页”或按方向键翻阅。'));}
    else if(number===1){heading.textContent='目录';book.sections.forEach((title,index)=>{const target=1+index*2;body.append(button('library-toc-entry','阅读'+title,()=>goSpread(target),title+'　'+(target*2)));});body.append(make('p','library-original-note','本书为原创短篇故事。'));}
    else if(number===15){
      heading.textContent='故事读完了';page.className+=' library-reward-page';
      const promo=make('div','library-promo');
      promo.append(make('strong','','盒子勇士历险记'),make('p','','想再读一个故事吗？'),
        ...ADVENTURES.map((entry,i)=>make('span',entry===book?'library-chosen':'','第'+(i+1)+'册　'+entry.title)),
        button('library-more','回到历险记书架',()=>{shelf=1;back();},'翻开历险记书架'));
      const claimed=ownsHat(),label=claimed?'已拥有包子帽':'免费领取包子帽',claim=button('library-claim',label,claimHat);
      claim.disabled=claimed||busy();claim.append(picture(ASSETS.hat,'library-hat'),make('span','',claimed?label:reading()?'确认阅读中…':busy()?'正在领取…':label));
      body.append(promo,claim);
    }
    else if(number===14&&volumeOf(book)){
      const notes=[
        '白先生在船舱里留了一张纸条：有谁知道，为什么没点灯的夜里，一面小镜子会照亮整片水面？',
        '这天，信箱里多了一张湿漉漉的船票。票上只有一行歪歪扭扭的字：快来恐龙岛，灯塔不见了！',
        '那枚会唱歌的扣子，照不见自己的镜子，还有灯塔传来的三声问候，小栎一件也没忘。下一次开船，你要不要一起来？'
      ];
      heading.textContent='写在最后';body.append(make('p','',notes[volumeOf(book)-1]),make('p','library-the-end',book===ADVENTURES.at(-1)?'（完）':'（未完待续）'));
    }
    else if(number===14){heading.textContent='写在最后';body.append(make('p','','一封信、一把伞、一颗种子，或是一扇亮着灯的窗，都可以成为一段故事的开始。下一次路过熟悉的街角时，也停下来看看吧。'),make('p','','也许，你正是另一个故事里温暖的朋友。'),make('p','library-the-end','（完）'));}
    else{const index=number-2;heading.textContent=book.sections[Math.min(2,Math.floor(index/4))];body.append(make('p','',book.paragraphs[index]));}
    page.append(heading,body,make('span','library-folio',number||''));
  }
  function renderReader(){
    const book=currentBook(),art=make('img','library-reader-art');art.src=ASSETS.reader;art.alt='';panel.append(art);
    for(let side=0;side<2;side++){const page=make('article','library-paper '+(side?'library-paper-right':'library-paper-left'));appendPage(page,spread*2+side,book);panel.append(page);}
    if(flip){panel.className+=' library-'+flip;flip='';}
    const prev=button('library-reader-prev library-page-button','上一页故事',()=>turn(-1),'上一页'),next=button('library-reader-next library-page-button','下一页故事',()=>turn(1),'下一页');prev.disabled=spread===0||success;next.disabled=spread===7||success;panel.append(prev,next,button('library-return','返回书架',back,'返回书架'));
  }
  async function claimHat(){
    if(!shown||success||!bookId||spread!==7||busy())return false;
    if(ownsHat()){notice='你已经拥有包子帽了。';render();return false;}
    if(!account()){notice='请先登录后领取。';render();return false;}
    if(typeof options.claimBaozi!=='function'){notice='领取暂时不可用，请稍后重试。';render();return false;}
    const task={account:account(),epoch},callback=options.claimBaozi;pending=task;notice='';render();
    try{
      const result=await callback();
      if(task.account!==account()||task.epoch!==epoch||!shown)return false;
      if(!result?.profile||String(result.profile.account)!==task.account||!ownsHat(profile()))throw Error('领取结果尚未确认，请重试。');
      success=true;notice='';return true;
    }catch(error){if(task.account===account()&&task.epoch===epoch&&shown){notice=error?.code==='ALREADY_CLAIMED'?'你已经领取过包子帽了。':String(error?.message||'领取失败，请重试。');}return false;}
    finally{if(pending===task)pending=null;if(shown&&task.account===account())render();}
  }
  function renderSuccess(){
    const overlay=make('div','library-success-overlay'),dialog=make('section','library-success'),transfer=make('div','library-transfer');
    dialog.setAttribute('role','alertdialog');dialog.setAttribute('aria-modal','true');dialog.setAttribute('aria-label','系统提示');
    transfer.setAttribute('aria-hidden','true');
    transfer.append(picture(ASSETS.hat,'library-hat'),make('span','','→'),picture(ASSETS.bag,'library-bag'));
    dialog.append(make('h3','','系统提示'),transfer,make('p','','获得包子帽，已放入背包中。'),
      button('library-success-confirm','确定',()=>{success=false;render();},'确定'));
    overlay.append(dialog);panel.append(overlay);dialog.querySelector('button')?.focus();
  }
  function mount(){
    init({getProfile:()=>root.BoxAPI.getProfile(),stopMovement:()=>root.BoxGame.stop(),
      claimBaozi:()=>root.BoxAPI.request('/api/claims',{method:'POST',body:{claim:'baozi'}}),
      readBook:body=>root.BoxAPI.request('/api/library/read',{method:'POST',body,adoptProfile:false})});
    return close;
  }
  root.BoxLibrary={mount,init,open,openAtlas,close,destroy,read,turn,turnShelf,claimHat,ownsHat,assets:ASSETS,books:BOOKS,handleHotspot(id){if(terminal||id!=='book-shelf')return false;open();return true;},get visible(){return shown;},get busy(){return busy();},get shelfPage(){return shelf+1;},get book(){return bookId;},get spread(){return spread;}};
})(window);
