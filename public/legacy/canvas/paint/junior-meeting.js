// 本机记者节见面会。书屋与推推共用一份问答记录。
(function(root){
'use strict';
const uint=n=>Number.isSafeInteger(n)&&n>=0,pos=n=>uint(n)&&n>0;
const short=(s,n=100)=>typeof s==='string'&&s.trim()!==''&&[...s].length<=n;
const uuid=s=>typeof s==='string'&&/^(?:[a-f0-9]{32}|[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/i.test(s);
const visible=s=>s==='pending'||s==='approved';
const status={pending:'待审核',approved:'已展示',withdrawn:'已撤回',rejected:'已退回',closed:'原问题已撤回'};
function line(r,v){
 if(!pos(r?.id)||!uint(r.answers)||r.mine!==(v.number!==null&&r.number===v.number)||
    r.account!==undefined||r.owner!==undefined||!Object.hasOwn(status,r.state))return false;
 if(r.thread===null?!pos(r.number):!pos(r.thread)||r.id<=r.thread||r.answers||r.number!==null&&!pos(r.number))return false;
 return visible(r.state)?short(r.text):r.text===null;
}
function stamp(r,v){
 return r?.number===v.number&&pos(r.number)&&uuid(r.requestId)&&pos(r.server)&&short(r.scene,120)&&
  uint(r.at)&&pos(r.version)&&r.version<=v.version;
}
function received(data,b,p,previous){
 const v=data?.meeting,q=data?.board,r=data?.receipt;
 if(!v||v.account!==p?.account||v.server!==p.server||v.scene!==p.scene||data.profile||
    typeof v.reporter!=='boolean'||typeof v.qualified!=='boolean'||
    (v.number===null?v.version!==0||v.qualified:!pos(v.number)||!pos(v.version))||
    !Array.isArray(v.examples)||v.examples.length!==3||!v.examples.every(s=>short(s)))return false;
 if(v.prize===null?v.candy!==0:!v.qualified||v.candy!==100||!stamp(v.prize,v)||
    v.prize.action!=='claim'||v.prize.candy!==100)return false;
 const read=b.action==='board',tab=read?b.tab:'mine';
 if(q?.tab!==tab||!pos(q.pages)||q.page!==(read?Math.min(b.page,q.pages):1)||
    !Array.isArray(q.rows)||q.rows.length>(tab==='thread'?2:3)||!q.rows.every(e=>line(e,v))||
    new Set(q.rows.map(e=>e.id)).size!==q.rows.length)return false;
 if(tab==='mine'?!q.rows.every(e=>e.mine):!q.rows.every(e=>e.state==='approved'))return false;
 if(tab==='thread'){
  const h=q.question;
  if(!line(h,v)||h.thread!==null||h.id!==b.thread||h.state!=='approved'||typeof q.canAnswer!=='boolean'||
     q.canAnswer&&(!v.reporter||h.mine)||!q.rows.every(e=>e.thread===h.id)||
     q.sample!==null&&(!q.canAnswer||!short(q.sample)))return false;
 }else if(tab!=='mine'&&q.rows.some(e=>e.thread!==null||tab==='open'&&e.answers!==0))return false;
 if(read)return !r;
 if(!previous||!stamp(r,v)||r.action!==b.action||r.scene!==b.scene||r.server!==b.server||
    r.requestId!==b.requestId||r.version!==b.version+1||typeof data.replayed!=='boolean'||
    previous.number&&previous.number!==v.number||!data.replayed&&v.version!==r.version)return false;
 if(b.action==='claim')return previous.qualified&&!previous.prize&&r.candy===100&&JSON.stringify(v.prize)===JSON.stringify(r);
 if(b.action==='withdraw')return r.id===b.id;
 if(!pos(r.id)||!visible(r.state)||r.thread!==b.thread)return false;
 if(data.replayed&&v.version>r.version)return true;
 const post=q.rows.find(e=>e.id===r.id);
 return post?.thread===(b.thread??null)&&post.state===r.state&&post.text===b.text.trim().normalize('NFC');
}

function create({page,notice,profile,request,nonce,valid,back}){
 const {account,server,scene}=profile();
 let v=null,board=null,busy=false,pending=null,closed=false,seq=0;
 let from={tab:'all',page:1};
 const drafts=new Map();
 const scope=root.document.getElementById('ttScope'),initial=scope?.textContent;
 if(scope)scope.textContent='记者节 · 会场按编号展示，糖果只记在本期';
 const here=()=>!closed&&valid()&&profile()?.account===account&&profile()?.server===server&&profile()?.scene===scene;
 function el(tag,text='',cls=''){
  const node=root.document.createElement(tag);node.className=cls;node.textContent=text;return node;
 }
 function box(cls,...nodes){const d=el('div','',cls);d.append(...nodes);return d;}
 const row=(...items)=>box('jrRow',...items);
 const h=s=>el('h3',s);
 const p=(s,cls)=>el('p',s,cls);
 function btn(label,action,cls='',disabled=false){
  const n=seq,e=el('button',label,cls);e.type='button';e.disabled=disabled;
  e.onclick=()=>{if(here()&&!busy&&n===seq&&!e.disabled)action();};return e;
 }
 const go=(label,action,off)=>btn(label,action,'primary',off);
 const book=(tab='all',page=1,thread)=>load({action:'board',tab,page,...(thread?{thread}:{})});
 const refresh=()=>book(board.tab,board.page,board.question?.id);
 const author=e=>e.number===null?'本机辅导员':e.mine?'我':(e.thread?'小记者 ':'')+e.number+' 号';
 function sheet(tab){
  seq++;notice.textContent='';
  const icon=el('img','','jmArt');
  icon.alt='记者节糖果 · 本机绘制';icon.src='../paint/junior-candy.svg?v=video-634';
  const name=v.number?'会场 '+v.number+' 号':'自由入场';
  const side=box('jrSide',el('small','2012 · 记者节'),el('h2','小记者见面会'),icon,
   el('b',v.candy?'已领 100 颗':v.qualified?'可领 100 颗':'提问得 100 颗','jrBadge'),
   el('b',name+(v.reporter?' · 小记者':''),'jmName'),go('我要提问',()=>compose()),
   v.qualified&&!v.prize?go('领取糖果',prize):btn(v.prize?'领奖记录':'奖励说明',prize),
   row(btn('回选拔',back),btn('刷新',refresh)));
  const menu=row();
  for(const [id,text]of [['all','提问区'],['open','等回答'],['mine','我的问答'],['guide','活动说明']]){
   const b=btn(text,id==='guide'?intro:()=>book(id));b.setAttribute('aria-pressed',String(tab===id));menu.append(b);
  }
  const area=box('jrArea');
  page.replaceChildren(box('jrLayout jm',side,box('jrPaper',menu,area)));return area;
 }
 function intro(){
  const m=sheet('guide');
  m.append(h('2012 年 11 月 8 日至 14 日'),p('记者节当天开启小记者周。盒报邀请大家去推推 49800 提问，当时有 39 名小记者、6 名辅导员选择感兴趣的问题作答。'),
   p('本机随时能参加。谁都能提问。通过第八届选拔的小记者可以回答别人的问题，本机辅导员也能人工回复。','jrTip'),
   p('每位提问者奖励 100 颗糖果。问题展示后就能领，不用等回答。每人一次。'),row(go('回到提问区',()=>book())));
 }
 function prize(){
  const m=sheet();
  m.append(h('记者节糖果'),p('提问者每人 100 颗，提多个问题也只领一次。收到回答和回答别人都不另发糖果。'),
   p('当年的公告没有说明糖果用途。本机单独记在见面会里，不替换背包里的糖果。','jrTip'));
  if(v.prize)m.append(p('会场 '+v.number+' 号已领 '+v.candy+' 颗糖果。','jrPrize'));
  else if(!v.qualified)m.append(p('先让一条问题通过审核，就能领糖。','jrTip'));
  const buttons=row(btn('返回',render));
  if(v.qualified&&!v.prize)buttons.append(go('确认领糖',()=>send('claim')));
  m.append(buttons);
 }

 function switchPage(n){return book(board.tab,n,board.question?.id);}
 function pages(buttons){
  const {page,pages}=board;
  if(pages>1)buttons.append(btn('上页',()=>switchPage(page-1),'',page===1),
   el('b',page+' / '+pages),btn('下页',()=>switchPage(page+1),'',page===pages));
  return buttons;
 }
 function visit(e){
  if(board.tab!=='thread')from={tab:board.tab,page:board.page};
  return book('thread',1,e.thread??e.id);
 }
 function entry(e){
  const part=e.thread?'答':'问';
  const label=board.tab==='mine'?part+' · '+status[e.state]:author(e);
  const b=btn('',()=>e.thread||board.tab==='mine'?detail(e):visit(e),'jrOption jmEntry');
  b.setAttribute('aria-label',(e.thread?'查看回答 ':'查看问题 ')+e.id);
  b.append(el('b',label),el('span',e.text||'内容已清除'),el('strong',e.thread||!e.text?'›':e.answers+' 答'));
  return b;
 }
 function render(){
  const {tab,rows,question}=board;
  const m=sheet(tab==='thread'?from.tab:tab),actions=row();
  if(question){
   m.append(el('b','第 '+question.id+' 问　'+author(question)+'　·　'+question.answers+' 条回答','jrKicker'),
    p(question.text,'jrQuote jmQuestion'));
   actions.append(btn('回列表',()=>book(from.tab,from.page)));
   if(board.canAnswer)actions.append(go('我来回答',()=>compose(question)));
   if(question.mine)actions.append(btn('撤回问题',()=>remove(question)));
  }else{
   m.append(h({mine:'我的提问和回答',all:'大家想知道什么？',open:'还没有收到回答的问题'}[tab]));
  }
  if(!rows.length)m.append(p(question?'暂时还没人回答。':tab==='mine'?'还没有问答。点左边的「我要提问」试试。':
   tab==='open'?'现在没有等待回答的问题。':'来提第一个问题吧！','jrTip'));
  for(const e of rows)m.append(entry(e));
  if(question||board.pages>1)m.append(pages(actions));
  if(!question&&tab!=='mine'&&board.pages===1)m.append(p(v.reporter?'你已经是小记者，可以选别人的问题来答。':
   '通过选拔的小记者可以选择想答的问题。每位提问者都有机会领糖。','jrTip'));
 }
 function detail(e){
  const m=sheet(board.tab==='thread'?from.tab:board.tab),buttons=row(btn('返回',render));
  if(e.state==='approved'&&board.tab==='mine')buttons.append(btn(e.thread?'看原问题':'查看回答',()=>visit(e)));
  if(e.mine&&visible(e.state))buttons.append(btn(e.thread?'撤回回答':'撤回问题',()=>remove(e)));
  m.append(h((e.thread?'答第 '+e.thread+' 问':'第 '+e.id+' 问')+'　'+author(e)),
   p(status[e.state],'jrKicker'),p(e.text||'内容已清除。','jrQuote'));
  if(e.state==='pending')m.append(p('在游戏中只有你能看到，审核通过后按会场号展示。','jrTip'));
  m.append(buttons);
 }
 function remove(e){
  const m=sheet('mine');
  m.append(h(e.thread?'撤回这条回答？':'撤回这个问题？'),p(e.text,'jrQuote'),
   p(e.thread?'确认后清除回答。':'问题与相关回答都会清除。已有领糖资格和奖励保留。','jrTip'),
   row(btn('再想想',()=>detail(e)),go('确认撤回',()=>send('withdraw',{id:e.id}))));
 }
 function compose(question){
  const m=sheet(),ask=!question,word=ask?'提问':'回答',key=question?.id||0;
  const choices=ask?v.examples:board.sample?[board.sample]:[];
  const input=el('textarea','','jrText');
  input.placeholder=ask?'把你想知道的事写下来':'请写下你的回答';
  input.setAttribute('aria-label',input.placeholder);input.autocomplete='off';input.maxLength=200;
  input.value=drafts.get(key)||'';
  const count=el('b','','jrCount');
  const next=go('预览'+word,()=>{
   const text=input.value.trim().normalize('NFC');
   if(!short(text)||/[\r\n]/.test(text)||!/\p{L}/u.test(text)){
    notice.textContent='请用一行写下 1 至 100 字的'+word+'。';input.focus();return;
   }
   const area=sheet();
   area.append(h('按会场号展示这条'+word+'？'),p(text,'jrQuote'),
    p(choices.includes(text)?'选用本机示范，确认后直接展示。':'自写内容经本机审核后展示，记得去掉真实姓名、地址和联系方式。','jrTip'),
    row(btn('再想想',()=>compose(question)),go('确认'+word,()=>send(ask?'ask':'answer',
     {text,publish:true,...(ask?{}:{thread:key})}))));
  });
  function change(){
   drafts.set(key,input.value);
   const size=[...input.value.trim()].length;
   count.textContent=size+' / 100';next.disabled=!size||size>100;
  }
  input.oninput=change;change();
  const buttons=row();
  if(choices.length)buttons.append(btn(ask?'换个示范':'示范回答',()=>{
   input.value=choices[(choices.indexOf(input.value)+1)%choices.length];change();
  }));
  buttons.append(btn('自己写',()=>{input.value='';change();input.focus();}),count,btn('返回',render),next);
  m.append(h(ask?'向小记者和辅导员提问':'回答第 '+key+' 问'),
   question?p(question.text,'jrQuote jmQuestion'):p('每位提问者可领一次糖果。请勿留个人资料。','jrTip'),input,buttons);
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
  const edit=body.action!=='board',n=++seq;
  busy=true;notice.textContent='';
  page.replaceChildren(p(edit?'正在核对见面会记录…':'正在打开见面会…','ttWaiting'));
  try{
   const data=await request('/api/junior-meeting/action',{method:'POST',body,adoptProfile:false});
   if(!here()||seq!==n)return;
   if(!received(data,body,profile(),v))throw Error('没有核对到相应的问答记录。');
   busy=false;pending=null;v=data.meeting;board=data.board;
   if(body.action==='ask'||body.action==='answer')drafts.delete(body.thread??0);
   if(body.action==='claim')prize();else render();
   if(!edit)return;
   const r=data.receipt;
   notice.textContent=data.replayed?'已核对原收据，显示最新记录。':r.action==='claim'?'已领 100 颗记者节糖果。':
    r.action==='withdraw'?'已撤回并清除文字。':r.state==='pending'?'已送审，在我的问答中查看。':'已按会场号展示。';
  }catch(e){
   if(!here()||n!==seq)return;
   busy=false;
   if(!edit||e.status&&e.status<500)pending=null;
   const actions=row(btn('回选拔',back));
   if(pending)actions.append(go('核对收据',()=>load(pending)));
   actions.append(btn('回提问区',()=>{pending=null;book();}));
   page.replaceChildren(box('jrError',p(pending?'还没收到确认，请核对原收据。':e.message||'暂时没能打开见面会。'),actions));
  }
 }
 return {open:()=>book(),close(){
  closed=true;seq++;pending=board=v=null;drafts.clear();
  if(scope)scope.textContent=initial;
 }};
}
root.BoxJuniorMeeting=Object.freeze({create});
})(window);
