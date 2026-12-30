// 第八届小记者。故事泡泡机负责答题、采访与领奖，推推负责新闻短评。
(function(root){
'use strict';
const uint=n=>Number.isSafeInteger(n)&&n>=0,pos=n=>uint(n)&&n>0;
const pick=n=>uint(n)&&n<3;
const uuid=s=>typeof s==='string'&&/^(?:[a-f0-9]{32}|[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/i.test(s);
const short=(s,n)=>typeof s==='string'&&s.trim()!==''&&[...s].length<=n;
const people=['mayor','bird'];
const faces={mayor:'mayor-classic',bird:'jiujiu'};
const stage=v=>v.step<0?'报名':v.step<3?'知识问答':v.step===3?'新闻评论':v.step===4?'采访稿':'已入选';
const cap='10157';
function work(e,kind){
 return kind==='comment'?e?.title===null&&short(e.text,80):short(e?.title,24)&&short(e.text,800);
}
function personal(e,kind){
 if(e===null)return true;
 if(!uuid(e?.id)||!uint(e.submitted))return false;
 return ['pending','approved'].includes(e.state)?work(e,kind):
  ['rejected','withdrawn'].includes(e.state)&&e.title===null&&e.text===null;
}
function stamp(r,v){
 return r?.number===v.number&&uuid(r.requestId)&&pos(r.server)&&short(r.scene,120)&&uint(r.at)&&pos(r.version)&&r.version<=v.version;
}
function paid(r,v){
 return stamp(r,v)&&r.action==='claim'&&r.scene==='book'&&r.hat===cap&&typeof r.kept==='boolean'&&uint(r.revision);
}
function valid(v,p){
 if(!p||v?.account!==p.account||v.server!==p.server||v.scene!==p.scene||
    !uint(v.version)||!Number.isInteger(v.step)||v.step< -1||v.step>5||
    (v.step===-1?v.number!==null||v.version!==0:!pos(v.number)||!pos(v.version)))return false;
 const q=v.quiz;
 if(pick(v.step)?!short(q?.text,100)||!Array.isArray(q.options)||q.options.length!==3||
   !q.options.every(x=>short(x,80)):q!==null)return false;
 if(!short(v.article?.title,60)||!short(v.article.text,200)||!Array.isArray(v.article.examples)||
    v.article.examples.length!==3||!v.article.examples.every(x=>short(x,80))||
    !personal(v.comment,'comment')||!personal(v.story,'story')||
    v.step<3&&v.comment||v.step<4&&v.story||v.comment?.state==='pending'&&v.step!==3||
    v.story?.state==='pending'&&v.step!==4||v.step>=4&&!['approved','withdrawn'].includes(v.comment?.state)||
    v.step===5&&!['approved','withdrawn'].includes(v.story?.state))return false;
 if(!Array.isArray(v.notes)||!v.notes.every(pick)||new Set(v.notes).size!==v.notes.length||
   (v.notes.length?!people.includes(v.guest)||v.step<4:v.guest!==null)||
   v.step===5&&v.notes.length!==3)return false;
 for(const k of people){
  const g=v.guests?.[k];
  if(!short(g?.name,12)||!short(g.title,24)||!Array.isArray(g.questions)||g.questions.length!==3||
   !g.questions.every((x,i)=>short(x?.question,60)&&
    (v.guest===k&&v.notes.includes(i)?short(x.answer,140):x.answer===null)))return false;
 }
 if(v.notes.length===3?!work(v.draft,'story')||v.draft.title!==v.guests[v.guest].title:v.draft!==null)return false;
 return v.claim===null||v.step===5&&paid(v.claim,v);
}
function received(data,b,p,before){
 const v=data?.press,r=data?.receipt;
 if(!valid(v,p))return false;
 if(!b)return !data.profile&&!r&&!data.wall;
 if(b.action==='wall'){
  const w=data.wall;
  return !r&&!data.profile&&w?.kind===b.kind&&pos(w.pages)&&w.page===Math.min(b.page,w.pages)&&
   Array.isArray(w.works)&&w.works.length<=3&&w.works.every(e=>work(e,b.kind)&&pos(e.number)&&uint(e.submitted)&&!e.id&&!e.account);
 }
 if(!before||!stamp(r,v)||r.server!==b.server||r.scene!==b.scene||r.action!==b.action||r.requestId!==b.requestId||
   r.version!==b.version+1||typeof data.replayed!=='boolean'||!data.replayed&&v.version!==r.version||
   before.number&&v.number!==before.number||b.action!=='claim'&&data.profile)return false;
 if(r.action==='claim'){
  const next=data.profile;
  return before.step===5&&!before.claim&&paid(r,v)&&JSON.stringify(r)===JSON.stringify(v.claim)&&
   next?.account===p.account&&next.server===p.server&&next.scene===p.scene&&uint(next.revision)&&
   next.revision>=r.revision&&next.revision>=p.revision&&(data.replayed||next.revision===r.revision)&&
   Array.isArray(next.inventory?.caps)&&(data.replayed||r.kept||next.inventory.caps.some(c=>String(c[0])===cap));
 }
 if(r.action==='answer'&&(r.question!==b.question||r.choice!==b.choice||typeof r.correct!=='boolean'||!short(r.hint,100)))return false;
 if(r.action==='ask'&&(r.question!==b.question||r.guest!==b.guest))return false;
 if(r.action==='withdraw'&&r.id!==b.id)return false;
 if(['comment','file'].includes(r.action)&&(!uuid(r.id)||!['approved','pending'].includes(r.state)))return false;
 if(data.replayed&&v.version>r.version)return true;
 if(r.action==='enrol')return v.step===0;
 if(r.action==='answer')return v.step===b.question+Number(r.correct);
 if(r.action==='reset')return v.step===4&&!v.guest;
 if(r.action==='ask')return v.step===4&&v.guest===b.guest&&v.notes.at(-1)===b.question&&
  JSON.stringify(v.notes)===JSON.stringify([...before.notes,b.question]);
 if(r.action==='withdraw')return [v.comment,v.story].some(e=>e?.id===r.id&&e.state==='withdrawn');
 const e=r.action==='file'?v.story:v.comment;
 return e?.id===r.id&&e.state===r.state&&e.text===b.text.trim().normalize('NFC')&&
  e.title===(b.title?.trim().normalize('NFC')??null)&&v.step===before.step+Number(r.state==='approved');
}

function create({page,notice,profile,nonce,request,valid:active,back,book=false,hasStory}){
 const {account,server,scene}=profile();
 const scope=root.document?.getElementById('ttScope'),initial=scope?.textContent;
 if(scope)scope.textContent='小记者 · 自写稿件经本机审核后按编号展示';
 let meeting=null,june=null;
 let v=null,closed=false,busy=false,seq=0,pending=null,wall=null,comment='',paper=null,chosen=null;
 const here=()=>!closed&&active()&&profile()?.account===account&&profile()?.server===server&&profile()?.scene===scene;
 function el(tag,text='',cls=''){
  const e=root.document.createElement(tag);e.className=cls;e.textContent=text;return e;
 }
 function box(cls,...nodes){const d=el('div','',cls);d.append(...nodes);return d;}
 const row=(...items)=>box('jrRow',...items);
 const p=(s,cls)=>el('p',s,cls);
 const h=s=>el('h3',s);
 function btn(label,fn,cls='',off=false){
  const n=seq,b=el('button',label,cls);b.type='button';b.disabled=off;
  b.onclick=()=>{if(here()&&!busy&&!b.disabled&&seq===n)fn();};return b;
 }
 const go=(label,fn,off)=>btn(label,fn,'primary',off);
 function art(k){
  const img=el('img','','jrArt');
  img.alt=k==='hat'?'小记者盒帽 · 本机补绘':v.guests[k].name;
  img.src=k==='hat'?'../paint/10157-0.svg':'../../world-atlas/assets/characters/'+faces[k]+'.png';
  return img;
 }
 function journey(destination){
  if(book&&hasStory?.()){
   notice.textContent='普通故事还在编辑，请先返回故事泡泡机处理草稿。';return;
  }
  root.parent.postMessage({type:'box-world:journey-go',rule:'junior',target:{account,server,scene},destination},root.location.origin);
 }
 function sheet(tab='desk'){
  seq++;notice.textContent='';
  const side=box('jrSide',el('small','第八届 · 本机重温'),el('h2','小记者选拔'),art('hat'),
   el('b',v.number?'报名号　'+v.number+' 号':'等待报名','jrBadge'));
  for(const [i,title]of ['书屋问答','推推评论','采访交稿'].entries()){
   const current=v.step<3?0:v.step-2;
   side.append(el('span',(current>i?'✓　':(i+1)+'　')+title,current===i?'jrHere':current>i?'jrDone':''));
  }
  side.append(row(btn(book?'回泡泡机':'返回推推',back),btn('刷新',()=>load())));
  const menu=row();
  for(const [id,label,fn]of [['desk','选拔',desk],['mine','我的稿',mine],
   ['wall','专题墙',()=>browse(book?'story':'comment')],['intro','公告',intro]]){
   const b=btn(label,fn);b.setAttribute('aria-pressed',String(tab===id));menu.append(b);
  }
  if(root.BoxJuniorMeeting)menu.append(btn('见面会',openMeeting,'jmEnter'));
  if(root.BoxJuniorJune)menu.append(btn('六月考核',openJune,'jjEnter'));
  const area=box('jrArea');
  page.replaceChildren(box('jrLayout',side,box('jrPaper',menu,area)));return area;
 }
 function openJune(){
  const n=++seq,current=()=>here()&&n===seq;
  june=root.BoxJuniorJune.create({page,notice,profile,request,nonce,book,journey,valid:current,back:()=>{
   if(!current())return;
   june.close();june=null;load();
  }});
  june.open();
 }
 function openMeeting(){
  const n=++seq,current=()=>here()&&n===seq;
  meeting=root.BoxJuniorMeeting.create({page,notice,profile,request,nonce,valid:current,back:()=>{
   if(!current())return;
   meeting.close();meeting=null;load();
  }});
  meeting.open();
 }
 function intro(){
  const m=sheet('intro');
  m.append(h('2012 年第八届小记者选拔'),
   p('9 月 27 日至 10 月 1 日在书屋报名答题。10 月 2 日至 4 日中午在推推评论新闻。10 月 5 至 7 日到故事泡泡机交采访稿。'),
   p('当年 10 月 12 日前公布，入选有专属盒帽。11 月 8 日是记者节见面会。'),
   p('本机常驻重温，三关依次开放。题目、示范稿、模拟采访和盒帽图为本机补做。自写稿需审核。每人入选一次，随时可以回来续写。','jrTip'),
   row(go('回到选拔',desk)));
 }
 function confirm(title,parts,label,action,cancel=desk){
  const m=sheet();m.append(h(title),...parts,row(btn('再想想',cancel),go(label,action)));
 }
 function transfer(m){
  if(book)m.append(h('初赛通过，去推推评新闻'),p('看一则当年的赛程消息，写下你的看法。'),
    row(go('去推推复赛',()=>journey('push'))));
  else m.append(h(v.step===4?'复赛通过，准备采访':v.step===5?'入选小记者':'从盒子书屋开始'),
   p(v.step===4?'去故事泡泡机选择采访对象。问完三个问题，按提问顺序整理采访稿。':
     v.step===5?'可到故事泡泡机查看入选结果和小记者盒帽。':'先去书屋的故事泡泡机报名，答完三个问题再回来评新闻。'),
   row(go(v.step===4?'去书屋采访':'去盒子书屋',()=>journey('book'))));
 }
 function desk(){
  const m=sheet();
  if(book?v.step===3:v.step!==3)return transfer(m);
  if(v.step<0){
   m.append(h('啾啾主编招募小记者'),p('先选出合适的新闻标题，去推推评论一则新闻，再亲手完成一篇采访。'),
    p('报名不收盒币。展示稿件时只用报名号。','jrTip'),row(go('报名参加',()=>confirm('确认参加选拔？',
     [p('报名后可以随时续答。本机选拔只发放一次小记者盒帽。')],'确认报名',()=>send('enrol')))));return;
  }
  if(v.step<3){
   m.append(el('b','初赛　知识问答　'+(v.step+1)+' / 3','jrKicker'),h(v.quiz.text));
   const list=box('jrList');
   v.quiz.options.forEach((answer,i)=>{
    list.append(btn('ABC'[i]+'　'+answer,()=>send('answer',{question:v.step,choice:i}),'jrOption'));
   });
   m.append(list);return;
  }
  if(v.step===3)return review(m);
  if(v.step===4)return interview(m);
  m.append(h('你入选了第八届小记者！'),p('书屋问答、推推评论和采访稿都已通过。','jrTip'),
    p('专属小记者盒帽 · 本机补绘','jrPrize'));
  if(!v.claim){
   m.append(row(go('领取小记者盒帽',()=>confirm('领取专属盒帽？',
    [p('已有同款或正在寄售时保留原帽。领取后可到背包自行穿戴。')],'确认领取',()=>send('claim')))));
  }else{
   const buttons=row(btn('读我的稿',mine));
   if(profile().inventory?.caps?.some(c=>String(c[0])===cap))
    buttons.append(go('去背包看盒帽',()=>journey(cap)));
   m.append(p(v.claim.kept?'原有盒帽已保留。':'已放进背包。'),buttons);
  }
 }

 function compose(tag,hint,max,value){
  const input=el(tag,'',tag==='input'?'jrTitle':'jrText');
  input.value=value;input.maxLength=max*2;input.setAttribute('aria-label',hint);
  input.placeholder=hint;input.autocomplete='off';return input;
 }
 function waiting(m,kind){
  const e=v[kind],label=kind==='story'?'采访稿':'新闻评论';
  if(e?.state==='rejected')m.append(p(label+'已退回，原文已清除。请检查后重写。','jrTip'));
  if(e?.state!=='pending')return false;
  m.append(h(label+'已交，等待本机审核'),p(e.title||e.text,'jrQuote'),p('审核前只有你能在游戏中看见。修改前请撤回。'),
   row(btn('查看我的稿',mine),go('刷新进度',()=>load())));
  return true;
 }
 const privacy=sample=>p(sample?'原样使用本机示范稿，按报名号直接展示。':
  '自写内容须本机审核后按报名号展示。请去掉真实姓名、地址和联系方式。','jrTip');
 function review(m){
  if(waiting(m,'comment'))return;
  const {title,text,examples}=v.article;
  const input=compose('textarea','写下你的新闻短评',80,comment);
  input.rows=2;
  const count=el('b','','jrCount');
  const preview=go('预览评论',()=>{
   const value=comment.trim();
   if(!short(value,80)||/[\r\n]/.test(value)||!/\p{L}/u.test(value)){
    notice.textContent='请写一行 1 至 80 字的新闻短评。';input.focus();return;
   }
   confirm('按报名号发到小记者推推专题？',[p(value,'jrQuote'),privacy(examples.includes(value))],
    '确认发出',()=>send('comment',{text:value,publish:true}));
  });
  const change=()=>{
   comment=input.value;
   const n=Array.from(comment.trim()).length;count.textContent=n+' / 80';
   preview.disabled=!n||n>80;
  };
  input.oninput=change;change();
  m.append(h(title),p(text,'jrStory'),input,row(btn('换个示范',()=>{
   input.value=examples[(examples.indexOf(input.value)+1)%examples.length];change();
  }),btn('自己写',()=>{input.value='';change();input.focus();}),count,preview));
 }

 function interview(m){
  if(waiting(m,'story'))return;
  const key=v.guest||chosen;
  if(!key){
   const choices=box('jrChoices');
   for(const k of people){
    const option=btn('',()=>{chosen=k;desk();},'jrPerson');
    const g=v.guests[k];
    option.setAttribute('aria-label','采访'+g.name);
    option.append(art(k),el('b',g.name),el('small',g.title));choices.append(option);
   }
   m.append(h('决赛　想采访谁？'),p('模拟采访中，自选三个问题的提问顺序。'),choices);return;
  }
  const g=v.guests[key],head=row(art(key),box('jrBy',el('b','模拟采访　'+g.name),h(g.title)));
  const reset=btn('换采访对象',()=>{
   if(!v.guest){chosen=null;desk();return;}
   confirm('重新采访？',[p('这次的采访笔记和未提交的采访草稿会清空。已通过的评论保留。')],
    '重新采访',()=>send('reset'));
  });
  const n=v.notes.length;
  const questions=box('jrList');
  for(let i=0;i<3;i++){
   const item=g.questions[i];
   if(!item.answer)questions.append(btn('问　'+item.question,()=>send('ask',{question:i,guest:key}),'jrOption'));
  }
  m.append(head);
  if(n){
   const last=g.questions[v.notes.at(-1)];
   m.append(p(g.name+'　'+last.answer,'jrQuote'));
  }
  if(n<3)m.append(questions);
  const actions=row(reset);
  if(n)actions.append(btn('笔记 '+n+' / 3',notebook));
  if(v.draft)actions.append(go('整理采访稿',write));
  m.append(actions);
 }
 function notebook(){
  const m=sheet(),g=v.guests[v.guest],list=box('jrReading');
  for(const i of v.notes){
   const q=g.questions[i];list.append(el('b',q.question),p(q.answer));
  }
  m.append(h(g.name+'的采访笔记'),list,row(btn('返回采访',desk)));
 }
 function write(){
  const m=sheet();
  paper??={...v.draft};
  const title=compose('input','采访稿标题',24,paper.title);
  const text=compose('textarea','采访稿正文',800,paper.text);
  text.rows=5;text.className+=' jrDraft';
  const count=p('','jrCount');
  const preview=go('预览稿件',()=>{
   const a=title.value.trim(),b=text.value.trim().replace(/\r\n?/g,'\n');
   if(!short(a,24)||!short(b,800)||[...b.replace(/\s/gu,'')].length<10){
    notice.textContent='标题 1 至 24 字，正文 10 至 800 字。';return;
   }
   const sample=a===v.draft.title&&b===v.draft.text;
   confirm('交给故事泡泡机 · 小记者专题？',
    [box('jrReading',el('b',a),p(b)),privacy(sample)],
    '确认交稿',()=>send('file',{title:a,text:b,publish:true}),write);
  });
  const change=()=>{
   paper.title=title.value;paper.text=text.value;
   const x=[...paper.title.trim()].length,y=[...paper.text.trim()].length;
   count.textContent='标题 '+x+' / 24　正文 '+y+' / 800';
   preview.disabled=!x||!y||x>24||y>800;
  };
  title.oninput=text.oninput=change;change();
  m.append(title,text,count,row(btn('回采访页',desk),preview));
 }

 const type=kind=>kind==='story'?'采访稿':'新闻评论';
 const status={approved:'已展示',pending:'待审核',withdrawn:'已撤回',rejected:'已退回'};
 function mine(){
  const m=sheet('mine');m.append(h('我的稿件'));
  for(const kind of ['comment','story']){
   const e=v[kind],line=box('jrLine',el('b',type(kind)),p(e?status[e.state]:'还未投稿'));
   if(e?.text)line.append(btn('查看'+type(kind),()=>detail(e,kind,true)));
   m.append(line);
  }
  m.append(row(go('回到选拔',desk)));
 }
 function detail(e,kind,own){
  const m=sheet(own?'mine':'wall'),back=own?mine:posts;
  const buttons=row(btn('返回列表',back));
  if(own)buttons.append(btn('撤回',()=>confirm('撤回这篇'+type(kind)+'？',
   [p(e.title||e.text,'jrQuote'),p('撤回会清除文字。'+(e.state==='approved'?'已通过的阶段和奖励保留，无法再投同一关。':'之后可以重新提交。'))],
   '确认撤回',()=>send('withdraw',{id:e.id}),()=>detail(e,kind,true))));
  m.append(h(e.title||'赛程新闻评论'),el('b',(own?'我 · '+status[e.state]:e.number+' 号')+'　'+type(kind),'jrKicker'),
   box('jrReading',p(e.text)),buttons);
 }
 function browse(kind,page=1){return load({action:'wall',kind,page});}
 function posts(){
  const m=sheet('wall'),{kind,page,pages,works}=wall,menu=row();
  for(const k of ['comment','story']){
   const button=btn(k==='story'?'故事泡泡机 · 采访稿':'推推 · 新闻评论',()=>browse(k));
   button.setAttribute('aria-pressed',String(kind===k));menu.append(button);
  }
  m.append(menu);
  if(!works.length)m.append(p('还没有审核通过的'+type(kind)+'。','jrTip'));
  for(const e of works){
   const text=e.title||e.text;
   const short=[...text].length>19?[...text].slice(0,18).join('')+'…':text;
   const b=btn(e.number+' 号　'+short,()=>detail(e,kind,false),'jrOption');m.append(b);
  }
  if(pages>1)m.append(row(btn('上一页',()=>browse(kind,page-1),'',page===1),el('b',page+' / '+pages),
   btn('下一页',()=>browse(kind,page+1),'',page===pages)));
 }

 function send(action,fields={}){
  if(!here()||busy||!v)return;
  let requestId;
  try{requestId=nonce();}catch(e){notice.textContent=e.message;return;}
  pending={action,owner:account,server,scene,version:v.version,requestId,confirmed:true,...fields};
  return load(pending);
 }
 async function load(body){
  if(!here()||busy)return;
  const edit=!!body?.requestId,n=++seq;
  busy=true;notice.textContent='';
  page.replaceChildren(p(edit?'正在核对选拔进度…':'正在翻开小记者手册…','ttWaiting'));
  try{
   const data=await request('/api/junior-press'+(body?'/action':''),
    {method:body?'POST':'GET',body,adoptProfile:false});
   if(!here()||seq!==n)return;
   if(!received(data,body,profile(),v))throw Error('没有核对到对应的选拔记录。');
   if(body?.action==='claim')(book?root.parent.BoxAPI:root.BoxAPI).adopt(data.profile);
   if(!here()||seq!==n)return;
   const r=data.receipt;
   if(r?.action==='file'||r?.action==='reset'||v?.guest!==data.press.guest||
      String(v?.notes)!==String(data.press.notes)||v?.story?.id!==data.press.story?.id)paper=null;
   if(r?.action==='comment'||v?.comment?.id!==data.press.comment?.id)comment='';
   busy=false;pending=null;chosen=null;v=data.press;wall=data.wall;
   if(wall)posts();
   else if(r?.action==='withdraw')mine();
   else desk();
   if(!edit)return;
   if(data.replayed)notice.textContent='已核对原收据，当前进度为「'+stage(v)+'」。';
   else if(r.action==='answer')notice.textContent=(r.correct?'答对了！':'再试试。')+r.hint;
   else notice.textContent={
    enrol:'报名成功。',ask:'已记进采访笔记。',reset:'可以重新选择采访对象。',
    comment:r.state==='pending'?'短评已交，等待本机审核。':'评论已展示。',
    file:r.state==='pending'?'稿件已交，等待本机审核。':'采访稿已展示。',withdraw:'已撤回并清除正文。',
    claim:r.kept?'保留原有同款盒帽。':'小记者盒帽已收进背包。'
   }[r.action];
  }catch(e){
   if(!here()||seq!==n)return;
   busy=false;
   if(!edit||e.status&&e.status<500)pending=null;
   const buttons=row(btn(book?'回泡泡机':'返回推推',back));
   if(pending)buttons.append(go('核对收据',()=>load(pending)));
   buttons.append(btn('重新读取',()=>{pending=null;load();}));
   page.replaceChildren(box('jrError',p(pending?'还没收到确认，请核对原收据。':e.message||'暂时没有打开选拔。'),buttons));
  }
 }
 return {open:()=>load(),close(){
  closed=true;seq++;meeting?.close();meeting=null;june?.close();june=null;pending=paper=v=chosen=wall=null;comment='';
  if(scope)scope.textContent=initial;
 }};
}

root.BoxJuniorPress=Object.freeze({create});
const $=id=>root.document?.getElementById(id);
const trigger=$('juniorOpen');
if(trigger){
 const dialog=$('juniorDialog'),page=$('juniorPage'),notice=$('juniorNotice');
 const host=root.parent,profile=()=>host.BoxAPI?.getProfile?.();
 const ready=()=>root!==host&&profile()?.scene==='book'&&host.BoxScenes?.current==='book';
 const nonce=()=>root.crypto.randomUUID?.()??Array.from(root.crypto.getRandomValues(new Uint8Array(16)),
  x=>x.toString(16).padStart(2,'0')).join('');
 let app=null;
 function back(){
  app?.close();app=null;
  if(dialog.open)dialog.close();
  notice.textContent='';page.replaceChildren();
 }
 function open(){
  if(dialog.open||!$('check').hidden)return;
  if(!ready()){$('notice').textContent='请在盒子书屋打开故事泡泡机参加选拔。';return;}
  dialog.showModal();
  app=create({book:true,page,notice,back,profile,nonce,request:root.BoxAPI.request,valid:()=>dialog.open&&ready(),
   hasStory:()=>!!($('heading').value||$('manuscript').value||$('paper')?.hasOtherDrafts?.())});
  app.open();
 }
 trigger.onclick=open;
 dialog.oncancel=e=>{e.preventDefault();back();};
 root.addEventListener('keydown',e=>{
  if(dialog.open&&e.key==='Escape'){e.preventDefault();e.stopImmediatePropagation();back();}
 },true);
 root.addEventListener('pagehide',back,{once:true});
 if(root.location.hash==='#junior')open();
}
})(window);
