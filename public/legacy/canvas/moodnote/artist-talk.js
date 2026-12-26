// 2012 年 12 月 27 日的首期推推访谈。本机三席由当前画家自愿参加。
(function(root){
'use strict';
const title='小画家是怎样炼成的';
const api='/api/tuitui/artists/action';
const method={push:'@推推活动',teacher:'请辅导员转交'};
const states={guest:'已入选',pending:'等待主持人选角',declined:'这次没有入选',withdrawn:'已退出访谈',closed:'画室已撤下作品'};
const skills=['搭配颜色','观察小动物','描绘风景','用画讲故事'];
const id=x=>typeof x==='string'&&/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(x);
const nat=n=>Number.isSafeInteger(n)&&n>=0;
const word=s=>typeof s==='string'&&!!s;
const four=n=>nat(n)&&n<4;
const seat=n=>nat(n)&&n>0&&n<=3;
const mark=r=>four(r.skill)&&four(r.intro)&&picture(r.art);
function picture(art){
 let points=0;
 return Array.isArray(art)&&art.length>0&&art.length<=360&&art.every(a=>{
  if(!Array.isArray(a)||a.length<4||a.length%2||!/^#[a-f0-9]{6}$/.test(a[0])||
    !nat(a[1])||!a[1]||a[1]>36||(points+=a.length/2-1)>6000)return false;
  return a.every((v,i)=>i<2||nat(v)&&v<(i%2?540:720));
 });
}
function validBoard(d,b){
 const v=d?.artists;
 if(!v||d.profile||v.account!==b.owner||v.scene!==b.scene||v.server!==b.server||!nat(v.version))return false;
 if(b.action==='drawings')return nat(v.pages)&&v.pages>0&&v.page===Math.min(v.pages,b.page)&&
   Array.isArray(v.pictures)&&v.pictures.length<=3&&v.pictures.every(w=>id(w.id)&&picture(w.art));
 if(![v.skills,v.introductions].every(a=>Array.isArray(a)&&a.length===4&&a.every(word))||
    !Array.isArray(v.guests)||v.guests.length>3||new Set(v.guests.map(g=>g.seat)).size!==v.guests.length||
    !v.guests.every(g=>id(g.id)&&seat(g.seat)&&mark(g)&&typeof g.mine==='boolean')||
    !Array.isArray(v.notes)||!v.notes.every(n=>id(n.id)&&Object.hasOwn(method,n.via)&&four(n.skill)&&
       word(n.name)&&typeof n.mine==='boolean')||
    !Array.isArray(v.friends)||!v.friends.every(f=>nat(f.link)&&f.link>0&&word(f.name)))return false;
 const m=v.mine;
 if(m!==null&&(!id(m.id)||!Object.hasOwn(states,m.state)||
    (m.state==='guest'?!seat(m.seat):m.seat!==null)||
    (['guest','pending'].includes(m.state)?!mark(m)||!Object.hasOwn(method,m.via):m.art!==null)))return false;
 if(v.guests.filter(g=>g.mine).length!==(m?.state==='guest'?1:0)||
    v.guests.some(g=>g.mine&&(g.id!==m.id||g.seat!==m.seat)))return false;
 if(b.action==='read')return true;
 const r=d.receipt;
 return typeof d.replayed==='boolean'&&r&&r.requestId===b.requestId&&r.action===b.action&&id(r.id)&&
    (!b.id||b.id===r.id)&&r.server===b.server&&r.scene===b.scene&&r.version===b.version+1&&nat(r.at)&&
    (d.replayed?v.version>=r.version:v.version===r.version);
}
function create({page,notice,profile,nonce,request,make,button,valid,back}){
 const {account,scene,server}=profile();
 let active=true,stamp=0,version=0,busy=false,data=null,unsure=null,draft=null,paper=null;
 const here=()=>active&&valid()&&profile()?.account===account&&profile()?.scene===scene&&profile()?.server===server;
 const text=(cls,label)=>make('p',cls,label);
 const action=(key,label,fn,style='')=>{
  const born=stamp;
  const el=button(label,()=>{if(here()&&!busy&&born===stamp)fn();},style);
  el.id='art-'+key;return el;
 };
 const main=(key,label,fn)=>action(key,label,fn,'primary');
 const pick=(key,label,fn,on)=>{
  const btn=action(key,label,fn);btn.setAttribute('aria-pressed',String(on));return btn;
 };
 function row(cls,...nodes){
  const el=make('div',cls);el.append(...nodes);return el;
 }
 const strip=(...nodes)=>row('atButtons',...nodes);
 let child=null;
 const blank=()=>{active=false;stamp++;child?.close();child=data=draft=paper=unsure=null;};
 function openFeature(prize,guest,topic){
  if(!here()||busy)return;
  const module=prize?root.BoxArtistAwards:root.BoxArtistPosts;
  if(!module)return;
  stamp++;
  child?.close();
  const leave=()=>{if(!here())return;child?.close();child=null;load();};
  const awardPage=group=>openFeature(true,group);
  child=module.create({page,notice,profile,nonce,request,make,button,valid:here,back:leave,
   question:(id,group)=>openFeature(false,group,id),toPrizes:topic?()=>awardPage(guest):null});
  if(topic)child.thread(topic);
  else child.open(guest);
 }
 const conversation=guest=>openFeature(false,guest);
 const leave=()=>{blank();back();};
 const load=()=>fetchPage({action:'read'},home);
 const joined=()=>['pending','guest'].includes(data.mine?.state);
 function show(tab,heading,info,msg=''){
  ++stamp;
  const nav=make('nav','atRail');
  const logo=make('div','atLogo');
  logo.append(make('i','atPaint'),make('b','','推推访谈室'),make('span','','第一期 · 小画家'));
  nav.append(logo);
  const incoming=data.notes.filter(n=>!n.mine).length;
  for(const [name,label,fn]of [['lobby','嘉宾画廊',load],['my','我的报名',()=>read(personal)],
      ['friend','推荐好友',()=>read(()=>recommend())],['letters','推荐信'+(incoming?' · '+incoming:''),()=>read(()=>letters())]])
    nav.append(pick(name,label,fn,tab===name));
  nav.append(action('back','回推推话题',leave));
  const sheet=make('section','atSheet');
  sheet.append(make('h3','',heading),text('atSubtitle',info));
  const content=make('div','atMain'),foot=make('div','atFoot');
  sheet.append(content,foot);
  page.replaceChildren(row('atHouse',nav,sheet));notice.textContent=msg;
  return {content,foot};
 }
 function read(next){return fetchPage({action:'read'},next);}
 function paint(art,name){
  return root.BoxStrokes.paper(art,name);
 }
 const tag=g=>g.seat+' 号小画家';
 function home(msg=''){
  draft=paper=null;
  const {content,foot}=show('lobby',title,'原活动　2012 年 12 月 27 日至 2013 年 1 月 3 日',msg);
  const wall=row('atWall');
  for(let i=1;i<=3;i++){
   const g=data.guests.find(v=>v.seat===i);
   if(!g){
    const empty=row('atSeat atEmpty',make('i','atEasel'),make('b','',i+' 号画架'),make('span','','等待小画家'));
    empty.setAttribute('aria-label',i+' 号画架暂未展出作品');wall.append(empty);
   }else{
    const item=action('seat-'+i,'',()=>read(()=>{
      const latest=data.guests.find(v=>v.seat===i&&v.id===g.id);
      latest?portrait(latest):home('嘉宾有变化，请重新选。');
    }),'atSeat');
    item.append(paint(g.art,tag(g)+'的画'),make('b','',tag(g)+(g.mine?' · 我':'')),make('span','',skills[g.skill]));
    wall.append(item);
   }
  }
  content.append(wall);
  if(root.BoxArtistPosts)foot.append(action('talk','访谈问答',()=>conversation()));
  foot.append(root.BoxArtistAwards?action('prizes','提问奖',()=>openFeature(true)):
    text('atTip',root.BoxArtistPosts?'本机三席':'本机重温 · 可以自荐，也可以推荐好友。'),
    strip(action('rules','参加办法',rules),main('join',joined()?'看我的报名':'我要自荐',()=>joined()?personal():begin())));
 }
 function rules(){
  const {content,foot}=show('lobby','谁来做客？','推推访谈不定期在周四推出。第一期邀请了三位小画家。');
  content.append(text('atCall','会画画、唱歌、写作，或常帮助大家的小盒子，都可能成为访谈嘉宾。'),
    text('atNote','本期请画家介绍绘画特长，挑一幅本人在书屋画室通过审核的画。经主持人选中后，作品和介绍按座号展出。'),
    text('atNote','推荐信只交好友本人。两种转交方式都留在本机。原活动可以点名提问，入选嘉宾没有另列奖品。'));
  foot.append(strip(action('gallery','回画廊',home),main('to-room','去画室画画',drawing)));
 }
 function portrait(g){
  const {content,foot}=show('lobby',tag(g)+(g.mine?' · 我':''),'本机嘉宾作品　·　'+data.skills[g.skill]);
  content.append(row('atPortrait',paint(g.art,tag(g)+'的画'),text('atQuote',data.introductions[g.intro])));
  foot.append(strip(action('gallery','回画廊',load)));
  if(root.BoxArtistPosts)foot.append(main('ask',g.mine?'看本席提问':'向这位提问',()=>conversation(g)));
 }
 function drawing(){
  root.parent.postMessage({type:'box-world:journey-go',rule:'artistTalk',destination:'draw',
   target:{account,server,scene}},root.location.origin);
 }
 function personal(msg=''){
  const who=data.mine;
  const {content,foot}=show('my','我的报名',who?states[who.state]:'等你带一幅画来做客。',msg);
  if(joined()){
   const cap=row('atStack',make('b','',who.seat?tag(who):'报名已送达'),
     text('atQuote',data.introductions[who.intro]),text('atTip',data.skills[who.skill]+'　·　'+method[who.via]));
   content.append(row('atPortrait',paint(who.art,'我的参选作品'),cap));
   foot.append(strip(action('drop',who.seat?'退出访谈':'撤回报名',()=>confirmDrop(who)),
     action('status','刷新进度',()=>read(personal)),main('gallery','去画廊',load)));
   return;
  }
  content.append(text('atCall','介绍你的绘画特长，再选一幅画。'),
   text('atNote','先在盒子书屋的画室涂鸦、投稿。通过审核后，回来挑一幅送给访谈主持人看。'),
   text('atNote','心情面包机 → 推推勋章 → 推推话题 → 推推访谈室'));
  foot.append(strip(action('to-room','去画室画画',drawing),main('apply','我要自荐',()=>begin())));
 }
 function confirmDrop(who){
  const {content,foot}=show('my',who.seat?'退出这期访谈吗？':'撤回报名吗？','画室原画会保留。');
  content.append(text('atCall',who.seat?'退出后，这个席位会留给其他小画家。':'撤回后，主持人不能再选这份报名。'),
   text('atNote','想再参加，可以重新挑画报名。'));
  foot.append(strip(action('wait','再想想',personal),main('confirm','确认撤回',()=>send('withdraw',{id:who.id}))));
 }
 function pages(parent,n,count,fn){
  if(count<2)return;
  const prev=action('prev','上一页',()=>fn(n-1)),next=action('next','下一页',()=>fn(n+1));
  prev.disabled=n===1;next.disabled=n===count;
  parent.append(strip(prev,make('span','atCount',n+' / '+count),next));
 }
 function recommend(pageNo=1){
  const {friends}=data;
  const {content,foot}=show('friend','推荐一位小画家','每位好友只能推荐一次，请先核对盒名。');
  if(!friends.length){
   content.append(text('atCall','还没有可推荐的好友。'),
     text('atNote','彼此加为好友后，这里可以选人。已经推荐过的好友，请到推荐信里查看。'));
   foot.append(strip(action('inbox','看推荐信',()=>letters()),main('gallery','回画廊',load)));return;
  }
  const items=row('atList');
  for(const f of friends.slice((pageNo-1)*4,pageNo*4)){
   const tile=action('friend-'+f.link,'',()=>begin(null,f),'atRow');
   tile.append(make('b','atName',f.name),make('span','','选这位好友　›'));items.append(tile);
  }
  content.append(items);
  pages(foot,pageNo,Math.ceil(friends.length/4),recommend);
 }
 function letters(pageNo=1,msg=''){
  const {content,foot}=show('letters','推荐信','只有双方能看。好友关系结束后，旧邀请失效。',msg);
  const rows=data.notes.slice().sort((a,b)=>Number(a.mine)-Number(b.mine));
  pageNo=Math.min(pageNo,Math.max(1,Math.ceil(rows.length/4)));
  if(!rows.length)content.append(text('atCall','没有等待答复的推荐信。'));
  const items=row('atList');
  for(const [i,n]of rows.slice((pageNo-1)*4,pageNo*4).entries()){
   const el=action('note-'+i,'',()=>read(()=>{
    const fresh=data.notes.find(v=>v.id===n.id&&v.name===n.name);
    fresh?letter(fresh):letters(1,'推荐信有变化，请再看一次。');
   }),'atRow');
   el.append(make('b','atName',(n.mine?'我推荐了 ':'来自 ')+n.name),make('span','',skills[n.skill]+'　›'));
   items.append(el);
  }
  content.append(items);
  pages(foot,pageNo,Math.ceil(rows.length/4),letters);
  foot.append(strip(action('refresh','刷新信箱',()=>read(()=>letters()))));
 }
 function letter(n){
  const {content,foot}=show('letters',n.mine?'等待好友答复':'收到一封推荐信',method[n.via]+'　·　只在本机转交');
  content.append(text('atCall',n.mine?'你推荐了 '+n.name:n.name+' 推荐了你'),
    text('atNote','绘画特长　'+skills[n.skill]),text('atNote',n.mine?'好友本人选图和确认后，才会交给主持人。':
    joined()?'你已有报名，暂时不需要再提交。':'可以自己改特长，选一张画，也可以婉拒。'));
  const bar=strip(action('list','回信箱',()=>letters()),
   action('no',n.mine?'收回推荐':'婉拒',()=>decline(n)));
  if(!n.mine&&!joined())bar.append(main('yes','我愿意参加',()=>begin(n)));
  foot.append(bar);
 }
 function decline(n){
  const {content,foot}=show('letters',n.mine?'收回推荐吗？':'婉拒好友吗？','这封推荐信将从双方信箱里收起。');
  content.append(text('atCall',n.name+'　·　'+skills[n.skill]),text('atNote','处理后无法再次使用这张邀请。画家仍能直接自荐。'));
  foot.append(strip(action('wait','再想想',()=>letter(n)),
    main('confirm',n.mine?'确认收回':'确认婉拒',()=>send(n.mine?'cancel':'decline',{id:n.id}))));
 }
 function begin(note=null,friend=null){
  draft={note,friend,via:note?.via||'push',skill:note?.skill??0,intro:0};
  paper=null;form();
 }
 function form(){
  const {friend,note,via,skill}=draft;
  const {content,foot}=show(friend?'friend':'my',friend?'请选择好友的绘画特长':'说说绘画特长',
    friend?'好友　'+friend.name:note?'收到好友推荐，可以自己修改特长。':'本机自荐　·　选择一项特长和转交方式');
  const grid=row('atGrid');
  skills.forEach((v,i)=>grid.append(pick('skill-'+i,v,()=>{draft.skill=i;form();},i===skill)));
  const by=strip();
  if(note)by.append(text('atTip','转交方式　'+method[via]));
  else for(const [key,v]of Object.entries(method))
   by.append(pick(key,v,()=>{draft.via=key;form();},via===key));
  content.append(grid,by,text('atTip',friend?'只发给这位好友，不能替对方选画。':'不向外部网站发送内容。'));
  foot.append(strip(action('wait','上一步',()=>friend?recommend():note?letter(note):personal()),
    main('next',friend?'核对推荐':'挑选画作',()=>friend?checkFriend():drawings(1))));
 }
 function checkFriend(){
  const {via,skill,friend}=draft;
  const {content,foot}=show('friend','核对推荐',method[via]+'　·　只在本机转交');
  content.append(text('atCall',friend.name+'　·　'+skills[skill]),
    text('atNote','这封信会带上你的盒名。选哪幅画、要不要报名，都由好友决定。'),
    text('atTip','每位好友只能推荐一次。'));
  foot.append(strip(action('edit','改一改',form),
    main('confirm','确认推荐',()=>send('recommend',{via,skill,link:friend.link,friend:friend.name}))));
 }
 function drawings(n){return fetchPage({action:'drawings',page:n},d=>{
  const {content,foot}=show('my','挑选我的画','只列画室审核通过的作品。点一张画，继续写介绍。');
  const wall=row('atWall');
  d.pictures.forEach((v,i)=>{
   const tile=action('work-'+i,'',()=>{paper={...v,page:n};intro();},'atSeat');
   tile.append(paint(v.art,'第 '+((n-1)*3+i+1)+' 幅画'),make('b','','选这幅'));wall.append(tile);
  });
  if(!d.pictures.length)content.append(text('atCall','还没有通过审核的画。'),
    text('atNote','在画室完成涂鸦并投稿。审核通过后，从推推访谈室回来报名。'));
  else content.append(wall);
  const bar=strip(action('edit','改特长',form));
  if(!d.pictures.length)bar.append(main('to-room','去画室画画',drawing));
  foot.append(bar);
  pages(foot,n,d.pages,drawings);
 });}
 function intro(){
  const {content,foot}=show('my','给观众一句介绍','挑一句符合自己习惯的话。');
  const list=row('atList');
  data.introductions.forEach((v,i)=>list.append(pick('intro-'+i,v,()=>{draft.intro=i;intro();},draft.intro===i)));
  content.append(list);
  foot.append(strip(action('again','重选画作',()=>drawings(paper.page)),main('preview','看报名预览',preview)));
 }
 function preview(){
  const {skill,via,intro:bio,note}=draft;
  const {content,foot}=show('my','核对画作与介绍',method[via]+'　·　'+data.skills[skill]);
  const aside=row('atStack',text('atQuote',data.introductions[bio]),
    text('atNote','选中后，画作、特长和介绍会按座号在本机展出。可以随时退出。'));
  content.append(row('atPortrait',paint(paper.art,'本次报名的作品'),aside));
  foot.append(strip(action('edit','改介绍',intro),main('confirm','同意展示并报名',
   ()=>send('apply',{skill,via,intro:bio,work:paper.id,invite:note?.id||null,publish:true}))));
 }
 function check(msg,keep){
  const box=row('atCheck',make('h3','','核对访谈室'),text('atNote',msg));
  if(keep)box.append(main('retry','核对原操作',()=>fetchPage(unsure)));
  box.append(action('read','重读访谈室',()=>{unsure=null;load();}),action('back','回推推话题',leave));
  page.replaceChildren(box);notice.textContent='';
 }
 function send(action,payload){
  let requestId;
  try{requestId=nonce();}catch{notice.textContent='请重新打开访谈室。';return;}
  unsure={action,requestId,version,confirmed:true,...payload};
  return fetchPage(unsure);
 }
 async function fetchPage(fields,next){
  if(busy||!here()||!fields)return;
  const n=++stamp;busy=true;
  const body={owner:account,server,scene,...fields},write=fields===unsure;
  page.replaceChildren(text('ttWaiting',write?'正在核对访谈记录…':'翻开访谈册…'));notice.textContent='';
  try{
   const d=await request(api,{method:'POST',body,adoptProfile:false});
   if(!here()||n!==stamp)return;
   if(!validBoard(d,body))throw Error('无法核对回单。');
   const v=d.artists;
   busy=false;
   if(fields.action==='drawings'){
    if(version!==v.version){check('报名记录已变，请重读后重新选画。',false);return;}
    next(v);return;
   }
   version=v.version;data=v;
   if(!write){next();return;}
   unsure=paper=draft=null;
   const msg=d.replayed?'原操作已核对，已刷新。':{
    apply:'已交给本机主持人。',recommend:'推荐信已送达。',decline:'已婉拒推荐。',cancel:'推荐信已收回。',withdraw:'报名已撤回。'
   }[body.action];
   if(['apply','withdraw'].includes(body.action))personal(msg);else letters(1,msg);
  }catch(e){
   if(!here()||n!==stamp)return;
   busy=false;
   const known=String(e?.code||'').startsWith('ARTIST_')||e?.status>=400&&e?.status<500;
   if(known)unsure=null;
   check(known?'操作没有保存，请核对当前站台、好友和画作。':write?'回信尚未确认，请先核对原操作。':'暂时读不到访谈室。',write&&!known);
  }
 }
 return {open:load,close:blank};
}
root.BoxArtistTalk={create};
})(window);
