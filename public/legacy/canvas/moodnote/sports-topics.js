// July 2012 Tuitui topics. Separate the scorecards from the themed pages.
// The viewer never receives another player's profile or personal posts.
(function(root){
'use strict';
const topics=[
 [41452,'晒晒我第一季的成绩','成绩','活力丝带'],
 [41454,'第一季我获得什么奖励？','奖励','盒晶'],
 [41446,'你获得了多少快乐之心？','数量','快乐之心'],
 [41904,'你获得了几个团结圈圈？','数量','团结圈圈'],
 [41906,'争霸赛第三季你的排名多少？','名次','']
];
const teams={'10247':'菠菜队','10248':'长老队','10249':'米诺队','10250':'奶泡队'};
const events=[
 ['疯狂打造','勇往直前','精灵大作战'],
 ['勤劳农场主','我是耐力王','能工巧匠'],
 ['友谊PK赛','送货小行家','隐卫的使命']
];
const season=i=>i<2?0:i===2?1:2;
const hasTeam=id=>typeof id==='string'&&Object.hasOwn(teams,id);
const whole=n=>Number.isSafeInteger(n)&&n>=0;
const weekMs=604800000;
const date=at=>{const d=new Date(at+28800000);return d.getUTCMonth()+1+'月'+d.getUTCDate()+'日';};
const same=(a,b)=>a&&b&&a.team===b.team&&a.marks.length===b.marks.length&&a.marks.every((v,i)=>v===b.marks[i]);
function cardOK(c,i){
 if(!c||!hasTeam(c.team)||Object.keys(c).length!==2||!Array.isArray(c.marks))return false;
 const a=c.marks;
 if(a.length!==(i===0?9:i===1?5:3)||!a.every(whole)||!Number.isSafeInteger(a.reduce((sum,x)=>sum+x,0)))return false;
 if(i===0)return a.slice(6).every(n=>n<=3);
 return i!==1||a.some(Boolean)&&a.slice(0,3).every(n=>n<=3)&&[0,1,2,3,5,8,10,20,100].includes(a[3])&&a[4]<=1;
}
function validBook(b,p){
 if(!p||!b||p.account!==b.account||p.server!==b.server||b.team!==null&&!hasTeam(b.team)||
    !Number.isSafeInteger(b.week)||Math.abs(b.week)>8e15||(b.week+28800000)%weekMs||
    !Array.isArray(b.pages)||b.pages.length!==10)return false;
 return b.pages.every((v,index)=>{
  const i=index%5;
  return v&&v.week===b.week-(index>=5?weekMs:0)&&v.topic===topics[i][0]&&whole(v.version)&&
    (v.draft===null?v.quote===null:cardOK(v.draft,i)&&v.draft.team===b.team&&typeof v.quote==='string'&&/^[a-f0-9]{32}$/.test(v.quote))&&
    (v.card===null||v.version>0&&cardOK(v.card,i)&&v.card.team===b.team)&&
    Array.isArray(v.others)&&v.others.length<=9&&v.others.every(c=>cardOK(c,i));
 });
}
function validReceipt(d,body,draft){
 const b=d.scoreTopics,r=d.receipt;
 if(typeof d.replayed!=='boolean'||!r||r.requestId!==body.requestId||r.action!==body.action||r.topic!==body.topic||
    r.week!==body.week||r.version!==body.version+1||r.server!==body.server||r.quote!==body.quote||
    b.server!==body.server||b.account!==body.owner||!Number.isSafeInteger(r.at))return false;
 const p=b.pages.find(v=>v.topic===r.topic&&v.week===r.week);
 if(!p)return d.replayed&&body.week<b.week-weekMs;
 if(p.version!==r.version)return d.replayed&&p.version>r.version;
 return body.action==='remove'?p.card===null:same(p.card,draft);
}
function create({page,notice,profile,nonce,request,make,button,valid,dragon}){
 let generation=0,closed=false,busy=false,board=null,index=0,week=null,pending=null,child=null;
 function openTopic(module){
  if(child||closed||busy||!valid())return;
  const back=()=>{if(!closed&&valid()){child?.close();child=null;load();}};
  child=module.create({page,notice,profile,nonce,request,make,button,valid:()=>!closed&&valid(),back});
  child.open();
 }
 const selected=()=>board.pages[index+(board.week===week?0:5)];
 const here=n=>!closed&&n===generation&&valid();
 const btn=(text,fn,cls='')=>button(text,()=>{if(here(generation)&&!busy)fn();},cls);
 const chosen=(label,on,fn)=>{
  const item=btn(label,fn);
  item.setAttribute('aria-pressed',String(on));
  return item;
 };
 function arena(){
  const area=make('section','tsArena');
  area.setAttribute('aria-label','盒子奥运争霸赛话题');
  page.replaceChildren(area);notice.textContent='';
  return area;
 }
 function score(c){
  const strip=make('div','tsCard'),side=make('div','tsTeam'),hat=make('img');
  hat.src='../sports/'+c.team+'.svg';hat.alt='';
  side.append(hat,make('strong','',teams[c.team]));
  const main=make('div','tsScore'),a=c.marks,rows=events[season(index)];
  const sum=a[0]+a[1]+a[2],rank=n=>n?'第 '+n+' 名':'未上榜';
  const headline=index===1?'单场实领 '+sum+' 盒晶':index===4?'三项个人排名':topics[index][3]+' × '+sum;
  main.append(make('strong','tsBig',headline));
  rows.forEach((name,j)=>{
   const row=make('p','tsRow'),value=index===0?a[j]+' 条 · '+rank(a[j+3])+(a[j+6]?' · 已领 '+a[j+6]+' 晶':''):
    index===1?a[j]?'已领 '+a[j]+' 盒晶':'暂无领取记录':index===4?rank(a[j]):String(a[j]);
   row.append(make('span','',name),make('b','',value));main.append(row);
  });
  if(index===1)main.append(make('p','tsExtra',(a[3]?'转盘 '+a[3]+' 盒晶':'转盘未抽')+' · '+(a[4]?'冠军礼已领':'未领冠军礼')));
  strip.append(side,main);return strip;
 }
 function show(mode='mine',other=0){
  const area=arena(),p=selected(),nav=make('nav','tsNav'),sheet=make('div','tsSheet');
  const bar=make('div','tsWeeks');
  const isNow=week===board.week;
  bar.append(chosen('本周',isNow,()=>{week=board.week;show();}),
    chosen('上周',!isNow,()=>{week=board.week-weekMs;show();}));
  if(root.BoxLondonTopics)bar.append(btn('伦敦奥运',()=>openTopic(root.BoxLondonTopics)));
  if(root.BoxSchoolTopics)bar.append(btn('开学季',()=>openTopic(root.BoxSchoolTopics),'tsSchool'));
  if(root.BoxJuniorPress)bar.append(btn('小记者',()=>openTopic(root.BoxJuniorPress),'tsJunior'));
  nav.append(bar);
  if(root.BoxMaskTopic){
   const masks=btn('谁才是最酷的面具？',()=>openTopic(root.BoxMaskTopic),'tsMasks');
   masks.setAttribute('aria-label','谁才是最酷的面具？');nav.append(masks);
  }
  if(root.BoxTrafficRecruit)nav.append(btn('暑期小交警报名',()=>openTopic(root.BoxTrafficRecruit),'tsRecruit'));
  if(root.BoxHomeworkTopic)nav.append(btn('我来给老师布置作业',()=>openTopic(root.BoxHomeworkTopic),'tsHomework'));
  if(root.BoxTeacherTopic)nav.append(btn('神秘的麻辣教师是谁？',()=>openTopic(root.BoxTeacherTopic),'tsTeacher'));
  topics.forEach(([id,name],i)=>{
   const opt=chosen(name,i===index,()=>{index=i;show();});
   opt.className='tsQuestion';
   opt.setAttribute('aria-label',name);
   const label='第'+'一二三'[season(i)]+'季';
   opt.textContent='';opt.append(make('small','',label),make('span','',name));
   nav.append(opt);
  });
  const head=make('div','tsHead');
  head.append(make('h3','',topics[index][1]),btn('刷新话题',()=>load()));
  const summerStyle=page.ownerDocument?.getElementById?.('ttSummerStyle');
  if(summerStyle?.sheet&&summerStyle.getAttribute('href')==='summer-design.css?v=video-679'){
   const summer=btn('清凉夏天',async()=>{
    const n=generation;
    summer.disabled=true;notice.textContent='正在翻开交通工具设计赛…';
    try{
     const module=await import('./summer-design.js?v=video-679');
     if(!here(n)||!summer.isConnected||child)return;
     if(module.contest!=='summer-design'||typeof module.create!=='function')throw Error();
     openTopic(module);
    }catch{
     if(here(n)&&summer.isConnected&&!child)notice.textContent='画展暂未载入，请重试。';
    }finally{
     if(here(n)&&summer.isConnected&&!child)summer.disabled=false;
    }
   },'tsSummer');
   summer.setAttribute('title','清凉夏天 · 交通工具设计赛');
   head.append(summer);
  }
  // The August writing topic has no known Tuitui ID. Load it only when its
  // own stylesheet is available, leaving older copies of the desk intact.
  const spiritStyle=page.ownerDocument?.getElementById?.('ttSpiritStyle');
  if(spiritStyle?.sheet&&spiritStyle.getAttribute('href')==='spirit-topic.css?v=video-740'){
   const spirits=btn('新旧精灵',async()=>{
    const n=generation;
    spirits.disabled=true;notice.textContent='正在翻开新旧精灵话题…';
    try{
     const module=await import('./spirit-topic.js?v=video-740');
     if(!here(n)||!spirits.isConnected||child)return;
     if(module.subject!=='spirit-choice'||typeof module.create!=='function')throw Error();
     openTopic(module);
    }catch{
     if(here(n)&&spirits.isConnected&&!child)notice.textContent='精灵话题暂未载入，请重试。';
    }finally{
     if(here(n)&&spirits.isConnected&&!child)spirits.disabled=false;
    }
   },'tsSpirits');
   spirits.title='新旧精灵，谁是你的心头爱？';
   head.append(spirits);
  }
  const cardStyle=page.ownerDocument?.getElementById?.('ttDedicationStyle');
  if(cardStyle?.sheet&&cardStyle.getAttribute('href')==='dedication-topic.css?v=video-764'){
   const card=btn('点歌台',async()=>{
    const n=generation;
    card.disabled=true;notice.textContent='正在打开推推点歌台…';
    try{
     const module=await import('./dedication-topic.mjs?v=video-764');
     if(!here(n)||!card.isConnected||child)return;
     if(module.topic!==51841||typeof module.create!=='function')throw Error();
     openTopic(module);
    }catch{
     if(here(n)&&card.isConnected&&!child)notice.textContent='点歌台暂未载入，请重试。';
    }finally{
     if(here(n)&&card.isConnected&&!child)card.disabled=false;
    }
   },'tsDedication');
   card.title='推推点歌台 · 为好友写一张文字祝福卡';head.append(card);
  }
  const taleStyle=page.ownerDocument?.getElementById?.('ttTaleStyle');
  if(taleStyle?.sheet&&taleStyle.getAttribute('href')==='tale-topic.css?v=video-772'){
   const book=btn('分享秘密',async()=>{
    const n=generation;
    book.disabled=true;notice.textContent='正在翻开小盒子的趣事簿…';
    try{
     const module=await import('./tale-topic.mjs?v=video-772');
     if(!here(n)||!book.isConnected||child)return;
     if(module.theme!=='secret-tales'||typeof module.create!=='function')throw Error();
     openTopic(module);
    }catch{
     if(here(n)&&book.isConnected&&!child)notice.textContent='趣事簿暂未载入，请重试。';
    }finally{
     if(here(n)&&book.isConnected&&!child)book.disabled=false;
    }
   },'tsTale');
   book.title='分享你的秘密 · 小盒子的虚构趣事';head.append(book);
  }
  if(root.BoxTuituiThemes)head.append(btn('主题推推',()=>openTopic(root.BoxTuituiThemes),'tsThemes'));
  if(root.BoxArtistTalk){
   const invite=btn('推推访谈室',()=>openTopic(root.BoxArtistTalk),'tsArtist');
   head.append(invite);
  }
  if(root.BoxDoodleGallery)head.append(btn('涂鸦板',()=>openTopic(root.BoxDoodleGallery),'tsDoodles'));
  // Require the matching stylesheet as well as the lazy script. A cached older
  // page keeps all of its existing topics when it has no space for this one.
  const style=page.ownerDocument?.getElementById?.('ttSkillStyle');
  if(style?.sheet&&style.getAttribute('href')==='skill-topic.css?v=video-663'){
   const skills=btn('精灵技能',async()=>{
    const n=generation;
    skills.disabled=true;
    notice.textContent='正在翻开精灵技能话题…';
    try{
     const module=await import('./skill-topic.js?v=video-663');
     if(!here(n)||!skills.isConnected||child)return;
     if(module.topic!==37056||typeof module.create!=='function')throw Error();
     openTopic(module);
    }catch{
     if(here(n)&&skills.isConnected&&!child)notice.textContent='技能页暂未载入，请重新打开面包机。';
    }finally{
     if(here(n)&&skills.isConnected&&!child)skills.disabled=false;
    }
   },'tsSkills');
   skills.setAttribute('title','你想要怎样的精灵技能？');
   head.append(skills);
  }
  if(dragon)head.append(btn('端午比拼',dragon,'tsDragon'));
  sheet.append(head,make('p','tsPeriod',date(week)+' — '+date(week+weekMs-1)+'　·　'+
    (mode==='feed'?'其他选手 · 最近九张':mode==='saved'?'我已分享的成绩卡':'我的赛季记录')));
  area.append(nav,sheet);
  const bar2=make('div','tsButtons');
  if(mode==='feed'){
   const n=p.others.length;
   if(n){
    sheet.append(score(p.others[other]));
    const a=btn('上一张',()=>show('feed',other-1)),b=btn('下一张',()=>show('feed',other+1));
    a.disabled=other===0;b.disabled=other+1===n;
    bar2.append(a,make('span','',other+1+' / '+n),b);
   }else sheet.append(make('div','tsEmpty','还没有其他选手在这场话题里晒成绩。'));
   bar2.append(btn('看我的',()=>show(),'primary'));
  }else if(mode==='share'||mode==='remove'||mode==='saved'){
   const sharing=mode==='share',saved=mode==='saved';
   sheet.append(score(sharing?p.draft:p.card));
   if(saved)bar2.append(btn('撤回成绩卡',()=>show('remove')),btn('看我的',()=>show(),'primary'));
   else{
    sheet.append(make('p','tsWarn',sharing?'本机各站台都能看到这张卡，只显示队伍和赛绩。':'撤回后，其他选手将看不到这张卡。比赛成绩保留。'));
    bar2.append(btn('再想想',()=>show()),btn(sharing?'确认分享':'确认撤回',()=>send(mode),'primary'));
   }
  }else{
   if(p.draft)sheet.append(score(p.draft));
   else{
    const box=make('div','tsEmpty'),cup=make('img');
    cup.src='../sports/cup.svg';cup.alt='';
    box.append(cup,make('p','',!board.team?'先去中央车站报名，选好队伍再参赛。':
     index===1?'这周没有已领奖励，去争霸赛领奖台看看吧。':
     '这周还没有成绩。去争霸赛参加第'+'一二三'[season(index)]+'季吧！'));
    sheet.append(box);
   }
   bar2.append(btn('大家的成绩',()=>show('feed')));
   if(p.card)bar2.append(btn('我的分享',()=>show('saved')));
   if(p.draft&&!same(p.card,p.draft))bar2.append(btn(p.card?'更新分享':'晒成绩',()=>show('share'),'primary'));
  }
  sheet.append(bar2);
 }
 function send(action){
  if(busy||!board)return;
  let requestId;
  try{requestId=nonce();}catch(e){notice.textContent=e.message;return;}
  const {topic,week,version,quote}=selected();
  pending={action,requestId,owner:board.account,server:board.server,topic,week,version,
   quote:action==='share'?quote:'',confirmed:true};
  load(pending);
 }
 async function load(body){
  if(closed||busy||!valid())return;
  busy=true;
  const serial=++generation,draft=body&&selected().draft;
  arena().append(make('p','ttWaiting',body?'正在核对成绩卡…':'正在翻开推推话题…'));
  try{
   const data=await request('/api/tuitui/sports'+(body?'/action':''),body?{method:'POST',body}:undefined);
   if(!here(serial))return;
   if(!validBook(data?.scoreTopics,profile())||body&&!validReceipt(data,body,draft))
    throw Error('记录没有核对上。请重新查看。');
   busy=false;board=data.scoreTopics;pending=null;
   const moved=week!==null&&week<board.week-weekMs;
   if(week===null||moved)week=board.week;
   show();
   if(moved)notice.textContent='已换周，显示本周记录。';
   else if(body)notice.textContent=data.replayed?'原收据已核对，显示最新记录。':
    body.action==='share'?'成绩卡已分享。':'成绩卡已撤回。';
  }catch(e){
   if(!here(serial))return;
   busy=false;
   if(!body||e.status&&e.status<500)pending=null;
   const box=arena(),error=make('div','tsEmpty'),bar=make('div','tsButtons');
   if(pending)bar.append(btn('核对收据',()=>load(pending),'primary'));
   bar.append(btn('重读话题',()=>load()));
   error.append(make('p','ttError',pending?'还没收到确认，请先核对原收据。':e.message||'暂时读不到赛绩。'),bar);box.append(error);
  }
 }
 return {open:()=>load(),close(){closed=true;generation++;child?.close();child=pending=board=null;}};
}
root.BoxScoreTopics={create};
})(window);
