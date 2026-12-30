// 2012 年六月的三份小记者任务。书屋和推推共用窗口，不带入选拔稿或普通故事。
(function(root){
'use strict';
const kinds=['story','news','memo'],titles={story:'故事投稿',news:'本周播报',memo:'交给珊珊'};
const topics={gift:'6 月 7 日 · 农场和精灵小屋的每日礼包',flower:'6 月 8 日 · 密使蓝花的果实产量翻倍'};
const prefix='【小记者】',live=e=>e?.state==='pending'||e?.state==='approved';
const uint=n=>Number.isSafeInteger(n)&&n>=0,stamp=n=>uint(n)&&n<8e15;
const id=s=>typeof s==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(s);
const nonceOK=s=>typeof s==='string'&&/^(?:[a-f0-9]{32}|[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/i.test(s);
const exact=(o,keys)=>o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===keys.length&&keys.every(k=>Object.hasOwn(o,k));
const date=at=>new Date(at+28800000).toISOString().slice(0,16).replace('T',' ');
const clean=s=>s.replace(/\r\n?/g,'\n').trim().normalize('NFC');
const line=(s,max,min=1)=>typeof s==='string'&&s===clean(s)&&[...s].length<=max&&[...s.replace(/\s/gu,'')].length>=min&&
 /\p{L}/u.test(s)&&!/[<>\p{Cs}\p{Cf}\u0000-\u0009\u000b-\u001f\u007f-\u009f\u2028\u2029\ufffd]/u.test(s)&&(min>1||!s.includes('\n'));
function readable(k,d){
 const {title,text,source,others}=d;
 if(k==='story'){
  if(typeof title!=='string'||!title.startsWith(prefix)||title.slice(prefix.length).includes(prefix)||
     !line(title.slice(prefix.length),19)||!line(text,800,10)||source!==null||others!==null)return false;
 }else if(k==='news'){
  if(!['gift','flower'].includes(source)||!line(text,150)||title!==null||others!==null)return false;
 }else if(!line(text,100)||!line(others,100)||source!==null||title!==null)return false;
 const s=[title,text,others].join('').normalize('NFKC').toLowerCase().replace(/\s/gu,'');
 return !/(?:https?|ftp)[:/]|www\.|@|[a-z0-9-]+\.(?:com|cn|net|org|io|cc|me|top|xyz)(?![a-z])|(?:微信号?|qq号?|手机号?|电话|住址|邮箱|wxid)[:a-z0-9]/i.test(s)&&
  !/\p{Nd}{7,}/u.test(s.replace(/[\p{P}\p{S}]/gu,''));
}
function view(v,p){
 if(!p||v?.account!==p.account||v.server!==p.server||v.scene!==p.scene||typeof v.eligible!=='boolean'||!uint(v.version))return false;
 let approved=0,writes=0;
 const ids=new Set();
 for(const k of kinds){
  const e=v[k];if(e===null)continue;
  if(!id(e?.id)||ids.has(e.id)||e.kind!==k||!stamp(e.submitted)||!['pending','approved','withdrawn','rejected'].includes(e.state))return false;
  if(e.checked!==null&&!stamp(e.checked)||e.state==='pending'&&e.checked!==null||
    (e.state==='approved'||e.state==='rejected')&&e.checked===null)return false;
  if(live(e)?!readable(k,e):[e.title,e.text,e.source,e.others].some(x=>x!==null))return false;
  ids.add(e.id);writes+=1+Number(e.checked!==null)+Number(e.state==='withdrawn');
  if(e.state==='approved')approved++;
 }
 return v.approved===approved&&v.complete===(approved===3)&&v.version>=writes&&(!v.version||writes>0);
}
function wall(w,b){
 return w?.kind===b.kind&&uint(w.pages)&&w.pages>=1&&w.page===Math.min(w.pages,b.page)&&
  Array.isArray(w.works)&&w.works.length<=3&&(w.pages===1||w.works.length>0)&&(w.page===w.pages||w.works.length===3)&&
  w.works.every(row=>exact(row,['title','text','source','submitted'])&&stamp(row.submitted)&&readable(w.kind,{...row,others:null}));
}
function received(data,p,old,b,k){
 const v=data?.june;
 if(!view(v,p)||old&&v.version<old.version)return false;
 if(!b)return exact(data,['june']);
 if(b.action==='wall')return exact(data,['june','wall'])&&wall(data.wall,b);
 const r=data.receipt,e=v[k],withdraw=b.action==='withdraw';
 if(!exact(data,['june','receipt','replayed'])||!exact(r,['action','kind','id','requestId','scene','server','at','version'])||
    typeof data.replayed!=='boolean'||!id(r.id)||r.action!==b.action||r.kind!==k||!stamp(r.at)||
    r.requestId!==b.requestId||r.server!==b.server||r.scene!==b.scene||r.version!==b.version+1||
    r.version>v.version||withdraw&&r.id!==b.id)return false;
 if(data.replayed&&r.version<v.version)return true;
 if(v.version!==r.version||e?.id!==r.id)return false;
 if(withdraw)return old[k]?.id===r.id&&e.state==='withdrawn'&&e.submitted===old[k].submitted&&e.checked===old[k].checked;
 return e.state==='pending'&&e.submitted===r.at&&e.text===b.text&&e.title===(b.title??null)&&
  e.source===(b.source??null)&&e.others===(b.others??null);
}
function create({page,notice,profile,nonce,request,book,journey,valid,back}){
 const me=profile(),{account,server,scene}=me,owner=me.visitOwner||'',team=me.visitTeamId??null;
 const scope=root.document.getElementById('ttScope'),initial=scope?.textContent;
 if(scope)scope.textContent='六月考核 · 本机匿名展与珊珊信箱';
 let closed=false,seq=0,v=null,dirty=false;
 // Only an explicit preview or save copies the current form into this window.
 const drafts={};
 function here(n){
  const p=profile();
  return !closed&&seq===n&&valid()&&p?.account===account&&p.server===server&&p.scene===scene&&
   (p.visitOwner||'')===owner&&(p.visitTeamId??null)===team;
 }
 function el(tag,text='',cls=''){
  const e=root.document.createElement(tag);e.className=cls;e.textContent=text;return e;
 }
 const h=s=>el('h3',s),p=(s,cls='')=>el('p',s,cls),tip=s=>p(s,'jrTip');
 function box(cls,...nodes){const e=el('div','',cls);e.append(...nodes);return e;}
 const row=(...children)=>box('jrRow',...children);
 function btn(label,act,cls='',disabled=false){
  const n=seq,b=el('button',label,cls);b.type='button';b.disabled=disabled;
  b.onclick=()=>{if(!b.disabled&&here(n))act();};return b;
 }
 function nav(label,act,pressed=false,cls=''){
  const b=btn(label,()=>{
   if(dirty){notice.textContent='请先暂存或放弃这份修改。';return;}
   act();
  },cls);
  if(pressed)b.setAttribute('aria-pressed','true');
  return b;
 }
 function status(k){
  const s=v[k]?.state;
  if(drafts[k]&&!live(v[k]))return '草稿';
  if(s==='pending')return k==='memo'?'待签收':'待审';
  if(s==='approved')return k==='memo'?'已签收':'已展出';
  return s==='rejected'?'已退回':s==='withdrawn'?'已撤回':'未交';
 }
 function paper(tab){
  seq++;dirty=false;notice.textContent='';
  const hat=el('img','','jrArt');hat.src='../paint/10157-0.svg';hat.alt='小记者盒帽 · 本机补绘';
  const side=box('jrSide',el('small','2012 · 珊珊的任务'),el('h2','六月考核'),hat,
   el('b',v.complete?'三项已通过':v.eligible?'已通过 '+v.approved+' / 3':'入选后可交稿','jrBadge'));
  for(const k of kinds){
   const b=nav(titles[k]+' · '+status(k),()=>desk(k),k===tab,'jjTask');
   b.setAttribute('aria-label',titles[k]);side.append(b);
  }
  side.append(row(nav('回选拔',()=>leave(back)),nav('刷新',()=>read(null,kinds.includes(tab)?tab:''))));
  const header=row(nav('任务单',home,tab==='home'),nav('故事展',()=>browse('story'),tab==='storyWall'),
   nav('播报栏',()=>browse('news'),tab==='newsWall'));
  const area=box('jrArea');page.replaceChildren(box('jrLayout jj',side,box('jrPaper',header,area)));return area;
 }
 function leave(act){
  if(!Object.keys(drafts).length)return act();
  const m=paper('');
  m.append(h('还有未发送的草稿'),p('暂存稿仅留在本次考核。离开后会清空，已交的作品与意见不受影响。'),
   row(btn('留在这里',home),btn('清空草稿并离开',()=>{for(const k of kinds)delete drafts[k];act();},'jjRemove')));
 }
 function home(){
  const m=paper('home');
  m.append(h(v.complete?'六月小记者考核已完成':'珊珊的六月任务单'),
   p('故事题材不限，标题需带【小记者】。另有本周资讯播报，以及汇总自己和伙伴的建议给珊珊。'),
   p('故事与播报经本机主持人审核后匿名展示。意见只交本机珊珊签收，永不公开。','jjSeal'),
   tip('本机重温 · 沿用第八届入选身份，无需领帽。每项一份，可任选顺序、分次完成。两份稿件通过且意见签收即完成，无额外奖励。'));
  if(!v.eligible)m.append(row(btn('先去选拔',()=>leave(back),'primary'),tip('也可以先看看匿名作品。')));
  else m.append(tip('点各项任务写稿或查进度。暂存稿仅本次可见，离开考核会清空。'));
 }
 function browse(kind,page=1){return read({action:'wall',kind,page});}
 function gallery(w){
  const m=paper(w.kind+'Wall'),story=w.kind==='story';
  m.append(h(story?'故事泡泡机 · 匿名故事展':'推推 · 匿名播报栏'));
  if(!w.works.length)m.append(p('还没有通过审核的作品。'));
  for(const e of w.works){
   const text=Array.from(e.text.replace(/\s+/gu,' '));
   const b=btn(story?e.title:topics[e.source],()=>{
    const area=paper(w.kind+'Wall');
    area.append(h(story?'匿名故事':'匿名播报'),article(w.kind,e),
     row(btn('回到列表',()=>browse(w.kind,w.page)),tip('本机展出 · '+date(e.submitted)+' 投稿')));
   },'jrOption jjWork');
   b.append(el('small',text.slice(0,26).join('')+(text.length>26?'…':'')));m.append(b);
  }
  m.append(row(btn('上一页',()=>browse(w.kind,w.page-1),'',w.page===1),tip(w.page+' / '+w.pages),
   btn('下一页',()=>browse(w.kind,w.page+1),'',w.page===w.pages),btn('重读本页',()=>browse(w.kind,w.page))));
 }
 function article(k,e){
  const memo=k==='memo',d=box('jrReading jjRead'+(memo?' jjPrivate':''),el('b',memo?'我的建议':e.title??topics[e.source]),p(e.text));
  if(memo)d.append(el('b','伙伴意见 · 匿名汇总'),p(e.others));
  d.tabIndex=0;return d;
 }
 function desk(k){
  const m=paper(k),e=v[k],memo=k==='memo';
  if(live(e)){
   m.append(h(titles[k]+' · '+status(k)),article(k,e),
    tip('提交 '+date(e.submitted)+(e.checked==null?'':'　处理 '+date(e.checked))),
    p(memo?'仅本人和本机主持人可读，签收后仍不公开。':e.state==='approved'?'已在本机匿名展出。':'正在等本机主持人审核，暂未公开。','jjSeal'));
   const controls=row(btn('撤回本项',()=>withdraw(k),'jjRemove'));
   if(!memo&&e.state==='approved')controls.append(btn(k==='story'?'去故事展':'去播报栏',()=>browse(k)));
   m.append(controls);return;
  }
  if(!v.eligible){
   m.append(h(titles[k]),p('入选小记者后可提交。读作品无需报名。'),row(btn('回到选拔',()=>leave(back),'primary')));return;
  }
  if(k==='story'&&(!book||scene!=='book'||owner||team)){
   m.append(h('故事泡泡机 · 【小记者】'),p('题材不限。在盒子书屋打开故事泡泡机，点「小记者选拔」里的「六月考核」，再选「故事投稿」。'),
    tip('这里的稿件与普通投稿、选拔采访稿分开。'));
   if(owner||team)m.append(tip('请先回到公共场景，再从城东进入盒子书屋。'));
   else if(!book)m.append(row(btn('去盒子书屋',()=>leave(()=>journey('book')),'primary')));
   return;
  }
  editor(k,m);
 }
 function editor(k,m){
  const d=drafts[k]||{},story=k==='story',memo=k==='memo',limit=story?800:memo?100:150,n=seq;
  let source=d.source||null;
  const inputs={},counter=el('b','','jrCount'),counts=[];
  function count(){counter.textContent=counts.map(x=>x.label+' '+x.length+'/'+x.limit).join('　');}
  function field(key,label,placeholder,max,long=false){
   const input=el(long?'textarea':'input','',long?'jrText jjStory':'jrTitle');
   input.value=d[key]||'';input.placeholder=placeholder;input.autocomplete='off';input.spellcheck=false;
   input.setAttribute('aria-label',label);input.maxLength=max*2;
   const item={label,length:[...input.value].length,limit:max};counts.push(item);inputs[key]=input;
   input.oninput=()=>{
    if(!here(n))return;
    dirty=true;item.length=[...clean(input.value)].length;count();notice.textContent='';
   };
   return input;
  }
  m.append(row(h(titles[k]),counter));
  if(story){
   m.append(box('jjHeading',el('b',prefix),field('title','题目','自拟题目 1–19 字，不必再写前缀',19)),
    field('text','正文','题材不限，正文 10–800 字，至少 10 个非空白字。',limit,true));
  }else if(memo){
   m.append(p('仅交给本机珊珊，不展出。请用自己的话归纳伙伴意见，勿照抄原话。','jjSeal jjPrivate'),
    field('text','我的建议','写下你自己的建议，一行 1–100 字',limit),
    field('others','伙伴意见','匿名归纳伙伴意见，一行 1–100 字',limit));
  }else{
   const topic=tip('先选一条新闻，再用自己的话播报。'),buttons=row();
   function selected(){
    topic.textContent=topics[source]||'先选一条新闻，再用自己的话播报。';
    for(const [i,b] of Array.from(buttons.children).entries())b.setAttribute('aria-pressed',String(['gift','flower'][i]===source));
   }
   for(const pick of ['gift','flower'])buttons.append(btn(pick==='gift'?'每日礼包':'密使蓝花',()=>{
    dirty=true;source=pick;selected();notice.textContent='';
   }));
   selected();m.append(tip('本机选题 · 重温 2012 年 6 月 4–10 日'),buttons,topic,
    field('text','新闻稿','自写一行播报，1–150 字',limit));
  }
  count();
  const save=()=>{
   const copy={};
   for(const [key,input] of Object.entries(inputs))copy[key]=input.value;
   if(k==='news')copy.source=source;
   if(Object.values(copy).some(Boolean))drafts[k]=copy;else delete drafts[k];
   dirty=false;return copy;
  };
  const preview=()=>{
   const copy=save(),article={text:clean(copy.text),title:story?prefix+clean(copy.title):null,
    source,others:memo?clean(copy.others):null};
   if(!readable(k,article)){
    notice.textContent=!story&&!memo&&!source?'请先选择播报题目。':'请核对字数，各栏要有文字，勿含网址、尖括号或联系方式。';
    return;
   }
   review(k,article);
  };
  m.append(tip('勿写姓名、盒号或联系方式。暂存稿只留在本页，离开考核会清空。'),
   row(btn('预览本项',preview,'primary'),btn('暂存草稿',()=>{
    save();desk(k);notice.textContent=drafts[k]?'已暂存在本页，没有提交。':'没有需要暂存的文字。';
   }),btn('放弃修改',()=>{desk(k);notice.textContent=drafts[k]?'已还原暂存稿。':'已清空未暂存的修改。';})));
  if(v[k]?.state==='rejected')notice.textContent='上次已退回，原文已清除，可重新撰写。';
  if(v[k]?.state==='withdrawn')notice.textContent='上次已撤回，可重新撰写。';
 }
 function review(k,d){
  const m=paper(k),memo=k==='memo';
  m.append(h(titles[k]+' · 提交前核对'),article(k,d),
   p(memo?'确认把两条建议交给本机珊珊签收？仅本人和本机主持人可查看，始终不公开。':
    '确认送交本机主持人审核？通过后将在'+(k==='story'?'故事泡泡机六月故事展':'推推六月播报栏')+'匿名公开。','jjSeal'+(memo?' jjPrivate':'')),
   tip('请再检查一遍，勿含真实姓名、盒号、联系方式或其他身份线索。'),
   row(btn('返回修改',()=>desk(k)),btn(memo?'确认交给珊珊':'确认送审并匿名展出',()=>{
    const fields=memo?{text:d.text,others:d.others,private:true}:k==='story'?{title:d.title,text:d.text,publish:true}:
     {source:d.source,text:d.text,publish:true};
    write(k,k,fields);
   },'primary jjConfirm')));
 }
 function withdraw(k){
  const m=paper(k),e=v[k];
  m.append(h('撤回'+(k==='memo'?'这份意见':titles[k])+'？'),article(k,e),
   p('撤回会清除这份原文'+(k==='memo'?'':'并从展栏移除')+'。本项不再计为通过，可以重新提交。其他两项不受影响。','jjSeal'),
   row(btn('保留原稿',()=>desk(k)),btn('确认撤回',()=>write(k,'withdraw',{id:e.id}),'jjRemove jjConfirm')));
 }
 function write(k,action,fields){
  let requestId;
  try{requestId=nonce();}catch{}
  if(!nonceOK(requestId)){notice.textContent='没有生成确认编号，请重试。';return;}
  return read({action,owner:account,server,scene,version:v.version,requestId,confirmed:true,...fields},k);
 }
 async function read(b=null,k=''){
  if(!here(seq))return;
  const n=++seq,edit=!!b?.requestId;
  notice.textContent='';page.replaceChildren(p(edit?'正在核对本项回单…':'正在翻开六月考核…','ttWaiting'));
  try{
   const data=await request('/api/junior-june'+(b?'/action':''),{method:b?'POST':'GET',body:b||undefined,adoptProfile:false});
   if(!here(n))return;
   if(!received(data,profile(),v,b,k))throw Error();
   v=data.june;
   if(edit&&b.action!=='withdraw')delete drafts[k];
   for(const kind of kinds){
    const d=drafts[kind],e=v[kind];
    if(d&&live(e)&&e.text===clean(d.text)&&e.title===(kind==='story'?prefix+clean(d.title):null)&&
       e.source===(d.source??null)&&e.others===(kind==='memo'?clean(d.others):null))delete drafts[kind];
   }
   if(data.wall)gallery(data.wall);
   else if(k)desk(k);
   else home();
   if(edit)notice.textContent=data.replayed?'已核对原单，显示当前进度。':b.action==='withdraw'?'已撤回本项。':
    k==='memo'?'已交本机珊珊，等待签收。':'已提交，等待本机审核。';
  }catch(error){
   if(!here(n))return;
   const message={
    JUNE_ROOM:'请等本人与当前站台、场景同步后重新读取。',JUNE_BOOK:'请从盒子书屋进入故事泡泡机。',
    JUNE_ELIGIBLE:'请先入选小记者。',JUNE_TEXT:'请检查字数、网址或联系方式。',JUNE_STALE:'稿件进度有变化，请重读后核对。',
    JUNE_ACTIVE:'本项已有一份稿件，请重读后核对。',JUNE_GONE:'这份稿件已变化，请重新核对。',
    JUNE_PAUSE:'正在更新，请稍后再读。',MODERATION_MUTED:'当前暂时不能发言。'
   }[error?.code];
   const buttons=row(btn('重新读取',()=>read(null,k),'primary'),btn('回选拔',()=>leave(back)));
   page.replaceChildren(box('jrError',p(message||(edit?'未核实回单，请先查当前进度。':'没有读到可核对的六月记录。')),
    tip('重新读取只查进度，不会代你提交。'),buttons));
  }
 }
 return {open:()=>read(),close(){
  closed=true;seq++;v=null;
  for(const k of kinds)delete drafts[k];
  if(scope)scope.textContent=initial;
 }};
}
root.BoxJuniorJune=Object.freeze({create});
})(window);
