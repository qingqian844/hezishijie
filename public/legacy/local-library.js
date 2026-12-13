/* Book-room reconstruction from the af recording. The short stories below are
 * original writing, not the missing historical novel. Rewards stay on server. */
(function(root){
  'use strict';
  const ASSETS=Object.freeze({shelfOne:'/legacy/UI/library/shelf-one-v1.png',shelfTwo:'/legacy/UI/library/shelf-two-v1.png',reader:'/legacy/UI/library/reader-v1.png'});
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
    ]}
  ].map(book=>Object.freeze({...book,sections:Object.freeze(book.sections),paragraphs:Object.freeze(book.paragraphs)})));
  const READ_VERSION='local-library-book-read-v1';
  let options={},fallbackProfile={},initialized=false,layer=null,panel=null,shown=false,shelf=0,bookId='',spread=0,epoch=0,pending=null,returnFocus=null,notice='',success=false;
  let renderVersion=0,readVersion=0,identityEpoch=0,knownScope=null,readPending=null,readAttempt=null,terminal=false,nonceSequence=0;
  const listeners=[];
  const profile=()=>options.getProfile?.()||root.BoxAPI?.getProfile?.()||fallbackProfile;
  const account=()=>String(profile()?.account||'');
  const make=(tag,cls,text)=>{const el=document.createElement(tag);if(cls)el.className=cls;if(text!==undefined)el.textContent=String(text);return el;};
  function readScope(){const p=profile()||{};return {account:String(p.account||''),server:Number.isSafeInteger(p.server)?p.server:0,scene:String(root.BoxScenes?.current||root.BoxGame?.currentScene||p.scene||''),visitOwner:String(p.visitOwner||p.account||'')};}
  const sameScope=(a,b)=>a.account===b.account&&a.server===b.server&&a.scene===b.scene&&a.visitOwner===b.visitOwner;
  function syncIdentity(){const next=readScope();if(knownScope&&(next.account!==knownScope.account||next.server!==knownScope.server))identityEpoch++;knownScope=next;return next;}
  const button=(cls,label,fn,text)=>{const el=make('button',cls,text),scope=syncIdentity(),ticket={epoch,renderVersion,identityEpoch,scope};el.type='button';el.setAttribute('aria-label',label);el.addEventListener('click',event=>{event.preventDefault();event.stopPropagation();const current=syncIdentity();if(!terminal&&shown&&panel&&el.isConnected&&[...panel.querySelectorAll('button')].includes(el)&&ticket.epoch===epoch&&ticket.renderVersion===renderVersion&&ticket.identityEpoch===identityEpoch&&sameScope(ticket.scope,current))fn();});return el;};
  const readCurrent=task=>!terminal&&shown&&task.version===readVersion&&task.epoch===epoch&&task.identityEpoch===identityEpoch&&bookId===task.body.bookId&&sameScope(task.scope,syncIdentity());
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
      listen('box:profile',event=>{const before=knownScope,value=event.detail;if(!value?.account)return;if(!options.getProfile&&!root.BoxAPI?.getProfile)fallbackProfile=value;const after=syncIdentity();if(before&&!sameScope(before,after))close();if(shown)render();});
      listen('box:scenechanged',close);listen('box:logout',endPage);listen('pagehide',endPage);
    }
    fallbackProfile=profile()||{};syncIdentity();if(shown)render();return root.BoxLibrary;
  }
  function open(){
    if(terminal)return false;
    init();if(shown)return;shown=true;shelf=0;bookId='';spread=0;notice='';success=false;epoch++;
    options.stopMovement?.();returnFocus=document.activeElement;layer=make('div','library-layer');layer.id='libraryLayer';
    for(const name of ['pointerdown','pointerup','click','wheel'])layer.addEventListener(name,event=>event.stopPropagation());
    layer.addEventListener('keydown',onKey);panel=make('section','library-panel');panel.tabIndex=-1;panel.setAttribute('role','dialog');panel.setAttribute('aria-modal','true');layer.append(panel);(options.container||document.body).append(layer);render();panel.focus();
  }
  function close(){shown=false;epoch++;cancelRead();success=false;notice='';layer?.remove();layer=null;panel=null;if(returnFocus?.isConnected)returnFocus.focus?.();returnFocus=null;}
  function destroy(){close();listeners.splice(0).forEach(([name,fn])=>root.removeEventListener(name,fn));initialized=false;}
  function currentBook(){return BOOKS.find(book=>book.id===bookId);}
  function turnShelf(delta){if(!shown||bookId||![-1,1].includes(delta))return false;const next=shelf+delta;if(next<0||next>1)return false;shelf=next;notice='';render();return true;}
  function read(id){if(terminal||!shown||!BOOKS.some(book=>book.id===id))return false;if(readPending&&readCurrent(readPending)&&bookId===id)return true;cancelRead();epoch++;bookId=id;spread=0;notice='';success=false;render();const scope=syncIdentity();if(typeof options.readBook==='function'&&/^\d{1,9}$/.test(scope.account)&&scope.server>=1&&scope.server<=120&&scope.scene==='book'){const nonce=root.crypto?.randomUUID?.()||'library-'+Date.now().toString(36)+'-'+(++nonceSequence).toString(36)+'-'+Math.random().toString(36).slice(2);readAttempt={scope,identityEpoch,epoch,version:readVersion,body:{bookId:id,version:READ_VERSION,nonce},request:options.readBook,failed:false};sendRead(readAttempt);}return true;}
  function turn(delta){if(!shown||!bookId||success||![-1,1].includes(delta))return false;const next=spread+delta;if(next<0||next>7)return false;epoch++;spread=next;notice='';render();return true;}
  function back(){epoch++;cancelRead();bookId='';spread=0;notice='';success=false;render();}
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
    event.stopPropagation();if(event.key==='Escape'){event.preventDefault();if(success){success=false;render();}else if(bookId)back();else close();}
    else if(event.key==='ArrowLeft'||event.key==='ArrowRight'){event.preventDefault();const delta=event.key==='ArrowLeft'?-1:1;if(bookId)turn(delta);else turnShelf(delta);}
    else if(event.key==='Tab'){const controls=[...panel.querySelectorAll('button:not(:disabled)')];if(success){const confirm=panel.querySelector('.library-success-confirm');event.preventDefault();confirm?.focus();return;}const first=controls[0],last=controls.at(-1);if(event.shiftKey&&(document.activeElement===first||document.activeElement===panel)){event.preventDefault();last?.focus();}else if(!event.shiftKey&&(document.activeElement===last||document.activeElement===panel)){event.preventDefault();first?.focus();}}
  }
  function render(){
    if(!shown||!panel)return;renderVersion++;const focused=document.activeElement?.getAttribute?.('aria-label');panel.replaceChildren();panel.className='library-panel '+(bookId?'library-reader':'library-shelf');panel.setAttribute('aria-label',bookId?currentBook().title+'·原创短篇':'盒子书房');panel.setAttribute('aria-busy',String(busy()));
    panel.append(button('library-close','关闭书房阅读',close));
    if(bookId)renderReader();else renderShelf();
    if(notice){const status=make('p','library-notice',notice);status.setAttribute('role','status');if(readAttempt?.failed&&readCurrent(readAttempt))status.append(button('library-read-retry','重试打开书本',()=>sendRead(readAttempt),'重试'));panel.append(status);}
    if(success)renderSuccess();else [...panel.querySelectorAll('button:not(:disabled)')].find(el=>el.getAttribute('aria-label')===focused)?.focus();
  }
  function renderShelf(){
    const art=make('img','library-shelf-art');art.src=shelf?ASSETS.shelfTwo:ASSETS.shelfOne;art.alt='';panel.append(art,make('h2','library-shelf-title','盒子书房'),make('p','library-shelf-subtitle','原创小故事　翻开一本，开始阅读'));
    const entries=shelf?BOOKS.slice(1):BOOKS.slice(0,1);
    entries.forEach((book,index)=>{const item=button('library-book-entry '+(shelf?'library-volume-'+index:'library-volume-single'),'阅读'+book.title,()=>read(book.id));item.append(make('span','library-spine-title',book.title));panel.append(item);});
    panel.append(button('library-stack','阅读风铃邮局',()=>read(BOOKS[0].id),'翻开故事书'));
    const nav=make('nav','library-shelf-nav');nav.setAttribute('aria-label','书架翻页');const prev=button('library-page-button','上一页书架',()=>turnShelf(-1),'上一页'),next=button('library-page-button','下一页书架',()=>turnShelf(1),'下一页');prev.disabled=shelf===0;next.disabled=shelf===1;nav.append(prev,make('span','library-shelf-number',(shelf+1)+'/2'),next);panel.append(nav);
  }
  function appendPage(page,number,book){
    const heading=make('h3','library-page-heading'),body=make('div','library-page-copy');
    if(number===0){page.className+=' library-title-page';heading.textContent=book.title;body.append(make('p','library-original','原创短篇'),make('p','library-intro','在一段小小的旅程里，发现身边的温暖。'),make('p','library-reading-hint','点击“下一页”或按方向键翻阅。'));}
    else if(number===1){heading.textContent='目录';book.sections.forEach((title,index)=>{const target=1+index*2;body.append(button('library-toc-entry','阅读'+title,()=>{spread=target;render();},title+'　'+(target*2)));});body.append(make('p','library-original-note','本书为原创短篇故事。'));}
    else if(number===15){heading.textContent='故事读完了';body.append(make('p','library-end-copy','谢谢你读到这里。把今天发现的温暖，也分享给身边的人吧。'),make('p','library-original-note','原创短篇 · '+book.title));const claimed=ownsHat(),claim=button('library-claim',claimed?'已拥有包子帽':'免费领取包子帽',claimHat,claimed?'已拥有包子帽':busy()?'正在领取…':'免费领取包子帽');claim.disabled=claimed||busy();body.append(claim,button('library-back-end','返回书架',back,'返回书架'));}
    else if(number===14){heading.textContent='写在最后';body.append(make('p','','一封信、一把伞、一颗种子，或是一扇亮着灯的窗，都可以成为一段故事的开始。下一次路过熟悉的街角时，也停下来看看吧。'),make('p','','也许，你正是另一个故事里温暖的朋友。'),make('p','library-the-end','（完）'));}
    else{const index=number-2;heading.textContent=book.sections[Math.min(2,Math.floor(index/4))];body.append(make('p','',book.paragraphs[index]));}
    page.append(heading,body,make('span','library-folio',number));
  }
  function renderReader(){
    const book=currentBook(),art=make('img','library-reader-art');art.src=ASSETS.reader;art.alt='';panel.append(art);
    for(let side=0;side<2;side++){const page=make('article','library-paper '+(side?'library-paper-right':'library-paper-left'));appendPage(page,spread*2+side,book);panel.append(page);}
    const prev=button('library-reader-prev library-page-button','上一页故事',()=>turn(-1),'上一页'),next=button('library-reader-next library-page-button','下一页故事',()=>turn(1),'下一页');prev.disabled=spread===0||success;next.disabled=spread===7||success;panel.append(prev,next,button('library-return','返回书架',back,'返回书架'));
  }
  async function claimHat(){
    if(!shown||!bookId||spread!==7||busy())return false;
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
    const overlay=make('div','library-success-overlay'),dialog=make('section','library-success');dialog.setAttribute('role','alertdialog');dialog.setAttribute('aria-modal','true');dialog.setAttribute('aria-label','系统提示');dialog.append(make('h3','','系统提示'),make('p','','获得包子帽，已放入背包中。'),button('library-success-confirm','确定',()=>{success=false;render();},'确定'));overlay.append(dialog);panel.append(overlay);dialog.querySelector('button')?.focus();
  }
  root.BoxLibrary={init,open,close,destroy,read,turn,turnShelf,claimHat,ownsHat,assets:ASSETS,books:BOOKS,handleHotspot(id){if(terminal||id!=='book-shelf')return false;open();return true;},get visible(){return shown;},get busy(){return busy();},get shelfPage(){return shelf+1;},get book(){return bookId;},get spread(){return spread;}};
})(window);
