// 问答只在用户点选的嘉宾名下展开，打开旧问题会向本机重读。
(function(root){
'use strict';
const path='/api/tuitui/artist-posts/action';
const states={pending:'等审核',approved:'已展示',declined:'未通过',withdrawn:'已撤回',closed:'已结束'};
const natural=x=>Number.isSafeInteger(x)&&x>=0;
const pos=x=>natural(x)&&x>0;
const uuid=x=>typeof x==='string'&&/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(x);
const text=x=>typeof x==='string'&&x.trim()&&[...x].length<=200;
const seat=n=>pos(n)&&n<=3;
const forGuest=n=>'@'+n+' 号小画家';
const shorten=(s,n=22)=>[...s].length<=n?s:[...s].slice(0,n-1).join('')+'…';
const privateNote=v=>v&&uuid(v.id)&&seat(v.seat)&&(v.thread===null||uuid(v.thread))&&
 Object.hasOwn(states,v.state)&&(['pending','approved'].includes(v.state)?text(v.text):v.text===null);
function validResponse(d,b){
 const v=d?.talk;
 if(!v||d.profile||v.account!==b.owner||v.server!==b.server||v.scene!==b.scene||!natural(v.version)||
   v.number!==null&&!pos(v.number)||typeof v.reporter!=='boolean'||!Array.isArray(v.guests)||v.guests.length>3||
   new Set(v.guests.map(g=>g.id)).size!==v.guests.length||new Set(v.guests.map(g=>g.seat)).size!==v.guests.length||
   !v.guests.every(g=>uuid(g.id)&&seat(g.seat)&&typeof g.mine==='boolean')||v.guests.filter(g=>g.mine).length>1||
   !Array.isArray(v.prompts)||v.prompts.length!==3||!v.prompts.every(text))return false;
 const question=q=>q&&uuid(q.id)&&v.guests.some(g=>g.id===q.guest&&g.seat===q.seat)&&
   text(q.text)&&pos(q.number)&&q.mine===(v.number===q.number)&&typeof q.answered==='boolean';
 if(b.action==='thread'){
  const q=v.question;
  return question(q)&&q.id===b.id&&(q.answered?text(v.answer):v.answer===null)&&typeof v.canAnswer==='boolean'&&
   (!v.canAnswer||!q.answered&&!q.mine&&v.guests.some(g=>g.id===q.guest&&g.mine))&&
   Array.isArray(v.hints)&&v.hints.length<=2&&v.hints.every(text)&&(!v.hints.length||v.canAnswer);
 }
 if(b.action==='note')return privateNote(v.note)&&v.note.id===b.id&&typeof v.open==='boolean'&&(!v.open||v.note.state==='approved');
 const tab=b.tab||'mine';
 if(v.tab!==tab||!pos(v.pages)||v.page!==Math.min(v.pages,b.page||1)||!Array.isArray(v.rows)||v.rows.length>3||
   !v.rows.every(tab==='mine'?privateNote:question)||tab==='open'&&v.rows.some(q=>q.answered)||
   tab==='guest'&&(b.guest!==v.guest||!v.guests.some(g=>g.id===v.guest)||v.rows.some(q=>q.guest!==v.guest)))return false;
 if(b.action==='read')return true;
 const r=d.receipt;
 return r&&uuid(r.id)&&r.requestId===b.requestId&&r.scene===b.scene&&r.server===b.server&&r.action===b.action&&
  (b.action==='withdraw'?r.id===b.id&&r.state==='withdrawn':['approved','pending'].includes(r.state))&&
  natural(r.at)&&r.version===b.version+1&&typeof d.replayed==='boolean'&&
  (d.replayed?v.version>=r.version:v.version===r.version)&&
  (d.replayed||v.rows.some(x=>x.id===r.id&&x.state===r.state));
}
function create({page,notice,profile,nonce,request,make,button,valid,back,toPrizes}){
 const {account,server,scene}=profile();
 let serial=0,alive=true,busy=false,v=null,where=null,draft=null,pending=null;
 const here=()=>alive&&valid()&&profile()?.account===account&&profile()?.server===server&&profile()?.scene===scene;
 const btn=(key,label,cb,primary=false)=>{
  const generation=serial;
  const el=button(label,()=>{if(generation===serial&&!busy&&here())cb();},primary?'primary':'');
  el.id='post-'+key;return el;
 };
 const p=(str,cls='atNote')=>make('p',cls,str);
 const row=(cls,...items)=>{const e=make('div',cls);e.append(...items);return e;};
 const own=()=>v.guests.find(g=>g.mine);
 const byId=id=>v.guests.find(g=>g.id===id);
 const close=()=>{serial++;alive=false;draft=v=where=pending=null;};
 const exit=()=>{close();back();};
 const guard=fn=>()=>{
  if(!draft?.value.trim())return fn();
  const {area,foot}=screen('','离开写稿页吗？','当前的文字还没有发出。');
  area.append(p('离开后不会保留这份草稿。','atCall'));
  foot.append(btn('stay','接着写',edit),btn('discard','放弃并离开',fn,true));
 };
 function screen(tab,heading,lead,msg=''){
  serial++;
  const rail=make('nav','atRail apRail');
  const mark=row('atLogo',make('i','apBubble'),make('b','','访谈问答'),
   make('span','',v.number?'听众 '+v.number+' 号':'推推访谈第一期'));
  rail.append(mark);
  for(const [key,name,fn]of [['all','全部提问',()=>list('all')],['open','等回答',()=>list('open')],
    ['mine','我的留言',()=>list('mine')],['choose','找小画家',()=>refreshChoose()],['gallery','回嘉宾画廊',exit]]){
   const e=btn(key,name,guard(fn),tab===key);
   e.setAttribute('aria-pressed',String(tab===key));rail.append(e);
  }
  const sheet=make('section','atSheet apSheet');
  const area=row('atMain'),foot=row('atFoot');
  sheet.append(make('h3','',heading),p(lead,'atSubtitle'),area,foot);
  page.replaceChildren(row('atHouse',rail,sheet));notice.textContent=msg;
  return {area,foot};
 }
 function list(tab='all',n=1,guest=null,ask=false){
  const fields={action:'read',tab,page:n,...(guest?{guest}:{})};
  fetchPage(fields,()=>{
   where={tab,n:v.page,guest};draft=null;
   const g=guest&&byId(guest);
   if(ask&&g&&!g.mine)compose(g);else shelf();
  });
 }
 const again=()=>where?list(where.tab,where.n,where.guest):list();
 const refreshChoose=()=>fetchPage({action:'read',tab:'all',page:1},()=>{draft=null;choose();});
 function choose(){
  const {area,foot}=screen('choose','想采访哪位小画家？','先选画家，再看给这位嘉宾的问题。');
  if(!v.guests.length)area.append(p('暂时没有嘉宾。可以回画廊自荐，或者推荐一位好友。','atCall'));
  for(const g of v.guests){
   const bar=row('apGuest',make('b','',forGuest(g.seat)+(g.mine?' · 我':'')),
    btn('guest-'+g.seat,'看提问',()=>list('guest',1,g.id)));
   if(!g.mine)bar.append(btn('ask-'+g.seat,'点名提问',()=>compose(g),true));
   area.append(bar);
  }
  foot.append(btn('refresh','刷新名单',refreshChoose));
 }
 function shelf(msg=''){
  const {tab,rows,page:n,pages}=v,privateBox=tab==='mine',g=tab==='guest'?byId(v.guest):null;
  const title=privateBox?'我的留言':g?forGuest(g.seat):tab==='open'?'等回答的问题':'小画家是怎样炼成的';
  const {area,foot}=screen(tab,title,(privateBox?'提问和回答都在这里':'点击提问，读完整问答')+'　·　'+n+' / '+pages,msg);
  if(!rows.length)area.append(p(privateBox?'还没有发过问题或回答。':tab==='open'?'暂时没有等回答的问题。':'暂时还没有提问。','atCall'));
  rows.forEach((q,i)=>{
   const item=btn('row-'+i,'',()=>privateBox?mine(q.id):detail(q.id));
   item.className='apRow';
   const from=privateBox?(q.thread?'我回答':'我提问'):'听众 '+q.number+' 号'+(q.mine?' · 我':'');
   const flag=privateBox?states[q.state]:q.answered?'已回答':byId(q.guest).mine?'给我的提问':'等回答';
   item.append(row('apLine',make('b','',from+'　'+forGuest(q.seat)),make('span','',flag)),
    make('span','apLineText',q.text?shorten(q.text,26):'文字已清除'));
   area.append(item);
  });
  if(n>1)foot.append(btn('prev','上一页',()=>list(tab,n-1,v.guest)));
  if(n<pages)foot.append(btn('next','下一页',()=>list(tab,n+1,v.guest)));
  foot.append(btn('refresh','刷新',again));
  if(g&&!g.mine)foot.append(btn('ask','向这位提问',()=>compose(g),true));
  else if(!g&&!privateBox)foot.append(btn('ask','点名提问',refreshChoose,true));
  else if(privateBox)foot.append(btn('back','看全部提问',()=>list(),true));
 }
 function story(body,who){
  const s=row('apWords',make('b','',who),p(body,'apText'));
  s.setAttribute('tabindex','0');return s;
 }
 function detail(id){
  fetchPage({action:'thread',id},()=>{
   const q=v.question,g=byId(q.guest);
   const {area,foot}=screen('','听众 '+q.number+' 号　'+forGuest(q.seat),
    q.answered?'嘉宾已回答':'等这位小画家亲自作答');
   area.append(story(q.text,'提问'));
   if(q.answered)area.append(story(v.answer,q.seat+' 号小画家'));
   else if(g.mine&&!v.canAnswer)area.append(p('回答正在审核，到我的留言查看进度。','atTip'));
   foot.append(!where&&toPrizes?btn('back','回提问奖',toPrizes):btn('back','回目录',again),
    btn('refresh','刷新',()=>detail(id)));
   if(v.canAnswer)foot.append(btn('reply','我来回答',()=>compose(g,q),true));
   if(q.mine)foot.append(btn('drop','撤回提问',()=>confirmDrop(q,false)));
  });
 }
 function mine(id){
  fetchPage({action:'note',id},()=>{
   const q=v.note;
   const {area,foot}=screen('mine',q.thread?'我的回答':'我的提问',forGuest(q.seat)+'　·　'+states[q.state]);
   area.append(q.text?story(q.text,'我的原文'):p('这条留言的文字已清除。','atCall'));
   if(q.state==='pending')area.append(p('通过审核前，仅本人可以在这里查看。','atTip'));
   foot.append(btn('back','回目录',again),btn('refresh','刷新',()=>mine(id)));
   if(q.text)foot.append(btn('drop','撤回',()=>confirmDrop(q,true)));
   if(v.open)foot.append(btn('thread','看问答',()=>detail(q.thread??q.id),true));
  });
 }
 function confirmDrop(q,personal){
  const {area,foot}=screen('mine',q.thread?'撤回回答吗？':'撤回提问吗？','撤回后会清除这条留言。');
  area.append(story(q.text,'要撤回的文字'),p(q.thread?'原问题会留下，可以重新回答。':'对应的回答也会一同收起。','atTip'));
  foot.append(btn('cancel','再想想',()=>personal?mine(q.id):detail(q.id)),
   btn('confirm','确认撤回',()=>send('withdraw',{id:q.id}),true));
 }
 function compose(g,q=null){
  draft={g,q,value:'',hints:q?v.hints:v.prompts};
  edit();
 }
 function edit(){
  const {g,q,value,hints}=draft;
  const {area,foot}=screen('',q?'回答听众 '+q.number+' 号':'向 '+forGuest(g.seat)+' 提问',
   q?shorten(q.text,29):'选一句本机示例或自己写。提交前可预览。');
  const input=make('textarea','apInput');
  input.id='post-input';input.rows=2;input.value=value;
  input.setAttribute('aria-label',q?'给听众的回答':'给画家的问题');
  input.placeholder=q?'说说你是怎么画的吧。':'问一问这幅画背后的故事吧。';
  const count=p('','atTip');
  const length=()=>{
   draft.value=input.value;count.textContent=[...draft.value.trim()].length+' / 200';
  };
  input.oninput=length;length();
  area.append(input);
  if(hints.length){
   const options=row('apHints');
   hints.forEach((hint,i)=>{
    const el=btn('hint-'+i,hint,()=>{input.value=hint;length();input.focus();});
    options.append(el);
   });
   area.append(options);
  }else area.append(p('自写回答通过本机审核后展示。','atTip'));
  const cancel=()=>{draft=null;q?detail(q.id):again();};
  foot.append(count,btn('cancel','不写了',guard(cancel)),btn('preview','预览',()=>{
   length();
   const s=draft.value.trim().normalize('NFC');
   if(!text(s)||!/[\p{L}]/u.test(s)||/[\p{Cc}\p{Cf}\p{Cs}<>\u2028\u2029]/u.test(s)){
    notice.textContent='请用一行写 1 到 200 字。';input.focus();return;
   }
   if(/https?:|www\.|[@<>]|\d{7,}|(?:微信|手机|电话|住址|邮箱|盒号|QQ)[:：]?\w/iu.test(s.normalize('NFKC').replace(/\s/gu,''))){
    notice.textContent='请勿留账号、链接或联系方式。';input.focus();return;
   }
   draft.value=s;preview();
  },true));
 }
 function preview(){
  const {g,q,value,hints}=draft;
  const {area,foot}=screen('',q?'核对回答':'核对提问',q?'回复听众 '+q.number+' 号':forGuest(g.seat));
  area.append(story(value,q?'我的回答':'我的提问'),
   p(hints.includes(value)?'这是本机示例，确认后直接展示。':'自写内容先交本机审核，通过后才展示。','atNote'),
   p(q?'以这期嘉宾的座号展示。':'会显示你的听众编号和问题。','atTip'));
  foot.append(btn('edit','改一改',edit),btn('confirm','同意展示并发送',()=>{
   send(q?'answer':'ask',{...(q?{thread:q.id}:{guest:g.id}),text:value,publish:true});
  },true));
 }
 function issue(msg,retry,revise=false){
  const box=row('atCheck',make('h3','','核对访谈问答'),p(msg));
  if(retry)box.append(btn('retry','核对原操作',()=>fetchPage(pending),true));
  if(revise&&draft)box.append(btn('edit','修改文字',edit,true));
  box.append(btn('read','重读全部提问',()=>{draft=pending=null;list();}),btn('gallery','回嘉宾画廊',exit));
  page.replaceChildren(box);notice.textContent='';
 }
 function send(action,fields){
  let requestId;
  try{requestId=nonce();}catch{notice.textContent='请重新打开话题。';return;}
  pending={action,version:v.version,confirmed:true,requestId,...fields};
  fetchPage(pending);
 }
 async function fetchPage(fields,next){
  if(!fields||!here()||busy)return;
  busy=true;
  const n=++serial,write=fields===pending,body={owner:account,scene,server,...fields};
  notice.textContent='';page.replaceChildren(p('正在核对访谈留言…','ttWaiting'));
  try{
   const reply=await request(path,{method:'POST',body,adoptProfile:false});
   if(!here()||n!==serial)return;
   if(!validResponse(reply,body))throw Error('回单不完整。');
   v=reply.talk;busy=false;
   if(!write){next();return;}
   const msg=reply.replayed?'已核对原单，显示最新记录。':
    reply.receipt.state==='withdrawn'?'已撤回。':reply.receipt.state==='pending'?'已提交，等待审核。':'已展示到话题。';
   draft=pending=null;where={tab:'mine',n:1};shelf(msg);
  }catch(e){
   if(!here()||n!==serial)return;
   busy=false;const code=e?.code||'';
   const known=String(code).startsWith('ARTPOST_')||e?.status>=400&&e?.status<500;
   if(known)pending=null;
   const hints={ARTPOST_GONE:'嘉宾或留言有变化，请重新选择。',ARTPOST_ANSWER:'这道题已经有回答或正在审核。',
    ARTPOST_COPY:'这道题已经问过这位嘉宾了。',ARTPOST_TEXT:'请核对字数、网址和联系方式。',ARTPOST_STALE:'留言进度有变化，请重读。'};
   issue(known?(hints[code]||'请核对当前账号、站台和访谈进度。'):write?'回信尚未确认，请核对原操作。':'暂时读不到访谈留言。',
    !known&&write,code==='ARTPOST_TEXT'||code==='ARTPOST_COPY');
  }
 }
 function open(g){
  if(g)list('guest',1,g.id,!g.mine);
  else list();
 }
 return {open,close,thread:detail};
}
root.BoxArtistPosts={create};
})(window);
