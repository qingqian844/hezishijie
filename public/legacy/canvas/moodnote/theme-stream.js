// 主题推推的阅读和写作。只有点过确认的正文才离开编辑页。
(function(root){
'use strict';
const path='/api/tuitui/theme-posts/action';
const nat=n=>Number.isSafeInteger(n)&&n>=0,pos=n=>nat(n)&&n>0;
const id=s=>typeof s==='string'&&/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(s);
const text=s=>typeof s==='string'&&/\p{L}/u.test(s)&&![...s].some(t=>/[\p{Cc}\p{Cs}\p{Cf}<>\u2028\u2029]/u.test(t))&&[...s].length<=200;
const title=s=>typeof s==='string'&&/^[\p{Script=Han}a-zA-Z]{2,12}$/u.test(s);
const state={waiting:'审阅中',published:'已发布',declined:'已退回',withdrawn:'已撤回'};
const names={featured:'推荐推推',latest:'最新推推',following:'关注动态',mine:'我的稿件'};
const validTarget=s=>typeof s==='string'&&['official','guide'].includes(s);
const validForward=r=>r.forward===undefined||r.state==='published'&&r.forward&&
  validTarget(r.forward.target)&&(r.forward.state==='featured'||r.mine&&['requested','declined'].includes(r.forward.state));
const active=r=>r.state==='published'||r.state==='waiting';
function validStream(d,b){
 const v=d?.stream,m=v?.editor;
 if(!v||d.profile||v.account!==b.owner||v.server!==b.server||v.scene!==b.scene||!nat(v.day))return false;
 const channel=r=>r&&id(r.id)&&pos(r.number)&&nat(r.fans)&&nat(r.category)&&r.category<5&&title(r.title)&&
   r.mine===(m?.id===r.id)&&typeof r.following==='boolean'&&(!r.following||r.fans>0&&!r.mine)&&
   (!r.mine||m.title===r.title&&m.number===r.number&&m.category===r.category&&m.fans===r.fans);
 if(m!==null&&(!channel(m)||!m.mine||!nat(m.revision)||!nat(m.today)||!Array.isArray(m.examples)||
   m.examples.length!==5||!m.examples.every(text)||new Set(m.examples).size!==5))return false;
 const post=r=>channel(r)&&validForward(r)&&id(r.post)&&nat(r.day)&&Object.hasOwn(state,r.state)&&
   (r.mine||r.state==='published')&&(active(r)?text(r.text):r.text===null);
 if(b.action==='article')return post(v.entry)&&v.entry.post===b.post;
 if(v.tab!==(b.tab||'mine')||!pos(v.pages)||v.page!==Math.min(v.pages,b.page||1)||!Array.isArray(v.rows)||
   v.rows.length>3||!v.rows.every(r=>post(r)&&(v.tab==='mine'?r.mine:r.state==='published')&&
     (v.tab!=='featured'||r.forward?.state==='featured')&&(v.tab!=='following'||r.following)&&(v.tab!=='channel'||r.id===b.channel))||
   new Set(v.rows.map(r=>r.post)).size!==v.rows.length)return false;
 if(v.tab==='channel'&&(!channel(v.channel)||v.channel.id!==b.channel))return false;
 if(b.action==='read')return true;
 const x=d.receipt;
 if(!x||!id(x.post)||x.channel!==b.channel||x.scene!==b.scene||x.server!==b.server||x.action!==b.action||
   x.requestId!==b.requestId||x.revision!==b.revision+1||!nat(x.at)||typeof d.replayed!=='boolean'||
   (b.action==='send'?!active(x):x.post!==b.post||(b.action==='forward'?
     x.state!=='requested'||x.target!==b.target:x.state!=='withdrawn')))return false;
 if(d.replayed)return m?.id!==b.channel||m.revision>=x.revision;
 if(!m||m.id!==b.channel||m.revision!==x.revision)return false;
 const hit=v.rows.find(r=>r.post===x.post);
 if(b.action==='forward')return !hit||hit.forward?.state==='requested'&&hit.forward.target===b.target;
 if(b.action==='withdraw')return !hit||hit.state==='withdrawn';
 return hit&&hit.text===b.text&&hit.day===b.day&&hit.state===x.state&&
   (x.state==='published')===m.examples.includes(b.text);
}
function create({page,notice,profile,nonce,request,make,button,valid,back}){
 const {account,scene,server}=profile();
 let open=true,serial=0,busy=false,v=null,draft=null,pending=null,where=null;
 const here=()=>open&&valid()&&profile()?.account===account&&profile()?.server===server&&profile()?.scene===scene;
 const close=()=>{serial++;open=false;v=draft=pending=where=null;};
 const exit=()=>{close();back();};
 const btn=(key,label,fn,on=false,style='')=>{
  const born=serial;
  const el=button(label,()=>{if(here()&&!busy&&born===serial)fn();},(on?'primary ':'')+style);
  el.id='post-'+key;return el;
 };
 const p=(s,c='atNote')=>make('p',c,s);
 const row=(c,...kids)=>{const el=make('div',c);el.append(...kids);return el;};
 const targets={official:'盒子世界',guide:'辅导员'};
 const report=r=>{
  if(!r.forward)return '';
  const {state,target}=r.forward,s=targets[target];
  return state==='featured'?s+'转发':state==='declined'?s+'未选用':'已请求'+s+'推荐';
 };
 function ask(r){
  const {area,foot}=screen('mine','请谁转发这条推推？',label(r));
  area.append(p(r.text,'postPaper'),p('选一个对象，预览后再确认。每条推推可申请一次。','atTip'));
  foot.append(btn('keep','先不申请',()=>article(r.post)));
  for(const [key,title]of Object.entries(targets)){
   foot.append(btn('ask-'+key,'@'+title,()=>confirmAsk(r,key),true));
  }
 }
 function confirmAsk(r,target){
  const {area,foot}=screen('mine','请 @'+targets[target]+' 推荐？',label(r));
  area.append(p(r.text,'postPaper'),p('本机由主持人选稿。入选后会转发到「推荐推推」，保留你的主题名和原文。','atTip'));
  foot.append(btn('choose','重新选择',()=>ask(r)),
   btn('confirm','确认申请',()=>send('forward',{post:r.post,target}),true));
 }
 const label=r=>r.title+' · '+r.number+' 号';
 const date=r=>{
  if(r.day===v.day)return '今天';
  if(r.day===v.day-1)return '昨天';
  const d=new Date(r.day*86400000);
  return (d.getUTCMonth()+1)+' 月 '+d.getUTCDate()+' 日';
 };
 function go(fn){
  return ()=>{
   if(!draft?.value.trim()){draft=null;fn();return;}
   const {area,foot}=screen('','要放弃这条草稿吗？','离开后这段文字不会保留。',true);
   area.append(p(draft.value,'postPaper'));
   foot.append(btn('stay','继续写',compose),btn('discard','放弃并离开',()=>{draft=null;fn();},true));
  };
 }
 function screen(tab,title,sub,lock=false,msg=''){
  serial++;
  const rail=make('nav','atRail thRail'),sheet=make('section','atSheet thSheet');
  rail.append(row('atLogo',make('i','thMark'),make('b','','主题推推'),make('span','','读一读，写一写')));
  for(const [k,s,fn] of [
   ['latest',names.latest,()=>list()],['following',names.following,()=>list('following')],
   ['mine',names.mine,()=>list('mine')],['write','发推推',()=>write()],['back','回报名页',exit]]){
   const el=btn(k,s,go(fn),k===tab);el.disabled=lock;el.setAttribute('aria-pressed',String(k===tab));rail.append(el);
  }
  const area=row('atMain'),foot=row('atFoot');
  sheet.append(make('h3','',title),p(sub,'atSubtitle'),area,foot);
  page.replaceChildren(row('atHouse thDesk postDesk',rail,sheet));notice.textContent=msg;
  return {area,foot};
 }
 function list(tab='latest',page=1,channel){
  const fields={action:'read',tab,page};
  if(tab==='channel')fields.channel=channel;
  fetchPage(fields,()=>show());
 }
 const again=()=>list(where?.tab,where?.page,where?.channel);
 function show(msg=''){
  const {tab,channel,editor:m,page,pages,rows}=v;
  where={tab,page,channel:channel?.id};
  const mine=tab==='mine',sub=mine?(m?'今天已发布 '+m.today+' 条　待审稿仅自己可见':'报名后才能发主题推推'):
    channel?channel.fans+' 位盒粉　'+(channel.mine?'我办的':channel.following?'已关注':'公开推推'):'点一条推推看全文';
  const {area,foot}=screen(tab,channel?label(channel):names[tab],sub+'　'+page+' / '+pages,false,msg);
  if(!rows.length){
   const tips={featured:'还没有入选的推推。',latest:'还没有公开的推推。',following:'关注的主题号还没有动态。',mine:'稿箱里还没有推推。',channel:'这个主题号还没有公开推推。'};
   area.append(p(tips[tab],'atCall'),p(tab==='featured'?'打开自己已发布的推推，点「请求推荐」，向盒子世界或辅导员提出申请。':tab==='following'?'回报名墙点开主题名，成为盒粉就能在这里追更。':
    m?'想分享一个小发现吗？点左边的「发推推」。':'在报名墙上开通主题号，确认报名后就能写推推。','thTip'));
  }
  rows.forEach((r,i)=>{
   const line=btn('row-'+i,'',()=>article(r.post),false,'postLine');
   const hint=report(r)||(mine?state[r.state]:r.mine?'我办的':r.following?'已关注':'查看 ›');
   line.append(make('b','',label(r)),make('span','',date(r)+'　'+hint),make('small','',r.text||'正文已清除'));
   line.setAttribute('aria-label',[label(r),date(r),hint,r.text||'正文已清除'].join('，'));area.append(line);
  });
  if(page>1)foot.append(btn('prev','上一页',()=>list(tab,page-1,channel?.id)));
  if(page<pages)foot.append(btn('next','下一页',()=>list(tab,page+1,channel?.id)));
  foot.append(btn('refresh','刷新',again));
  if(tab!=='featured')foot.append(btn('featured','推荐推推',()=>list('featured'),!mine));
  if(mine&&m)foot.append(btn('new','写一条',()=>write(),true));
 }
 function article(post){
  fetchPage({action:'article',post},()=>{
   const r=v.entry;
   const {area,foot}=screen(where.tab,label(r),date(r)+'　'+(report(r)||state[r.state])+'　'+
    (r.mine?'我的推推':r.following?'已关注':r.fans+' 位盒粉'));
   area.append(p(r.text||'正文已清除。','postPaper'));
   if(r.state==='waiting')area.append(p('审阅通过前，其他读者看不到这段文字。','atTip'));
   foot.append(btn('return','回列表',again));
   if(where.tab!=='channel')foot.append(btn('channel','看这个主题号',()=>list('channel',1,r.id)));
   if(r.mine&&r.state==='published'&&!r.forward)foot.append(btn('forward','请求推荐',()=>ask(r),true));
   if(r.mine&&active(r))foot.append(btn('withdraw','撤回推推',()=>confirmRemove(r)));
  });
 }
 function confirmRemove(r){
  const {area,foot}=screen('mine','确认撤回这条推推？','撤回会清除正文和推荐记录，已发布的推推将不再计数。');
  area.append(p(r.text,'postPaper'));
  foot.append(btn('keep','先不撤回',()=>article(r.post)),
   btn('confirm','确认撤回',()=>send('withdraw',{post:r.post}),true));
 }
 function write(keep=false){
  fetchPage({action:'read',tab:'mine',page:1},()=>{
   const m=v.editor;
   if(!m||keep&&m.id!==draft?.id){
    draft=null;
    const {area,foot}=screen('write',m?'主题号已变更':'先去报名吧','只有已报名的主题号可以发推推。');
    area.append(p(m?'请用当前主题号重新写一条。':'回到报名页，开通后还要确认报名并留言。','atCall'));
    foot.append(btn('wall','回报名页',exit,true));return;
   }
   if(!keep)draft={id:m.id,value:''};
   compose(keep?'已刷新，请重新核对日期和正文。':'');
  });
 }
 function compose(msg=''){
  const m=v.editor;
  const {area,foot}=screen('write',label(m),'今天已发布 '+m.today+' 条　活动要求平均每天至少 5 条',false,msg);
  const field=make('textarea','postDraft');field.id='post-text';field.maxLength=400;field.value=draft.value;
  field.setAttribute('aria-label','主题推推正文');field.rows=3;
  field.placeholder='写一行和主题有关的趣事，别留下个人信息。';
  const counter=make('span','atCount'),next=btn('preview','预览推推',preview,true);
  const update=()=>{
   if(!draft||!here())return;
   draft.value=field.value;
   const s=draft.value.trim().normalize('NFC');
   counter.textContent=[...s].length+' / 200';
   next.disabled=!text(s)||/https?:|www\.|[@<>]|\d{7,}/iu.test(s.normalize('NFKC').replace(/\s/gu,''));
  };
  field.oninput=update;update();
  const examples=row('postSamples',make('b','','今日示例'));
  m.examples.forEach((s,i)=>{
   const choose=()=>{field.value=s;update();field.focus();};
   examples.append(btn('sample-'+i,String(i+1),()=>{
    if(!draft.value.trim()||m.examples.includes(draft.value)){choose();return;}
    const {area,foot}=screen('write','换成这条示例吗？','替换后，刚写的内容不会保留。',true);
    area.append(p(s,'postPaper'));foot.append(btn('stay','保留原文',compose),
     btn('replace','换成示例',()=>{draft.value=s;compose();},true));
   },false,'postNumber'));
  });
  area.append(field,examples,p('示例由本机编写，点数字填入。自写或改动的推推先送审。','atTip'));
  foot.append(counter,next);
 }
 function preview(){
  const m=v.editor,s=draft.value.trim().normalize('NFC'),sample=m.examples.includes(s);
  const {area,foot}=screen('write',label(m),sample?'本机示例　确认后公开显示':'自写推推　审阅通过后公开显示');
  area.append(p(s,'postPaper'),p('用主题名和编号署名。请再次核对，别写真实姓名、地址或联系方式。','atTip'));
  foot.append(btn('edit','改一改',compose),btn('confirm',sample?'确认发布':'确认送审',
   ()=>send('send',{day:v.day,publish:true,text:s}),true));
 }
 function send(action,fields){
  let requestId;
  try{requestId=nonce();}catch{notice.textContent='请重新打开主题推推。';return;}
  pending={action,requestId,confirmed:true,channel:v.editor.id,revision:v.editor.revision,...fields};
  fetchPage(pending);
 }
 function trouble(error,writeOp){
  const code=error?.code||'';
  const known=String(code).startsWith('THEMEPOST_')||error?.status>=400&&error?.status<500;
  const retry=!known&&writeOp;
  if(!retry)pending=null;
  const hints={THEMEPOST_FORWARD:'只能为本人已公开、没有申请过的推推请求推荐。',THEMEPOST_TEXT:'请写一行纯文字，避开个人信息和网址。',THEMEPOST_GONE:'这条推推或主题号暂时无法查看。',
   THEMEPOST_DAY:'已过零点，请重新核对今天的推推。',THEMEPOST_STALE:'稿件已有变化，请重新核对。',
   THEMEPOST_COPY:'今天已经发过这段文字。',THEMEPOST_OWNER:'请核对当前主题号。',THEMEPOST_ROOM:'请回当前站台重试。',
   MODERATION_MUTED:'暂时不能发言。'};
  const {area,foot}=screen('','核对推推','回到列表可以查看最新记录。',retry);
  area.append(p(hints[code]||(retry?'还没收到完整回信，请先核对原单。':'暂时无法完成，请刷新。'),'atCall'));
  if(retry)foot.append(btn('retry','核对原单',()=>fetchPage(pending),true));
  else if(draft)foot.append(btn('edit','刷新并修改',()=>write(true),true));
  foot.append(btn('again','看我的稿件',go(()=>list('mine'))));
 }
 async function fetchPage(fields,next){
  if(!here()||busy||!fields)return;
  const stamp=++serial,writeOp=fields===pending,body={owner:account,server,scene,...fields};
  busy=true;notice.textContent='';page.replaceChildren(p('正在查看推推…','ttWaiting'));
  try{
   const d=await request(path,{method:'POST',body,adoptProfile:false});
   if(!here()||stamp!==serial)return;
   if(!validStream(d,body))throw Error('回单不完整');
   busy=false;v=d.stream;pending=null;
   if(!writeOp){next();return;}
   draft=null;
   const msg=d.replayed?'已核对原单，以下是最新记录。':d.receipt.state==='requested'?'已向'+targets[body.target]+'请求推荐。':
    d.receipt.state==='published'?'已发布主题推推。':
    d.receipt.state==='waiting'?'已送审，暂时只有你能看到。':'已撤回，正文已清除。';
   show(msg);
  }catch(e){
   if(!here()||stamp!==serial)return;
   busy=false;trouble(e,writeOp);
  }
 }
 return {open:(tab='latest',id)=>tab==='write'?write():list(tab,1,id),close};
}
root.BoxThemeStream={create};
})(window);
