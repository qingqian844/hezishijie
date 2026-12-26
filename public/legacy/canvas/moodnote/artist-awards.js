// 推推访谈第一期以听众号公布两组提问奖。看原问答时重新通过访谈页取内容。
(function(root){
'use strict';
const path='/api/tuitui/artist-awards/action';
const name=v=>v?'优秀小记者奖':'潜力小记者奖';
const amount=v=>v?30:50;
const natural=n=>Number.isSafeInteger(n)&&n>=0;
const pos=n=>natural(n)&&n>0;
const id=s=>typeof s==='string'&&/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(s);
const requestKey=s=>id(s)||typeof s==='string'&&/^[a-f0-9]{32}$/.test(s);
const short=s=>[...s].length<=19?s:[...s].slice(0,18).join('')+'…';
function validReceipt(r,m){
 return r&&r.action==='claim'&&r.id===m.id&&requestKey(r.requestId)&&r.reporter===m.reporter&&
   r.quantity===m.quantity&&r.item==='16010'&&natural(r.before)&&r.after===r.before+r.quantity&&
   r.after<=1000000&&pos(r.server)&&typeof r.scene==='string'&&r.scene&&natural(r.at);
}
function validPage(d,b){
 const v=d?.prizes;
 if(!v||v.account!==b.owner||v.server!==b.server||v.scene!==b.scene||v.number!==null&&!pos(v.number)||
    !natural(v.cameras)||!Array.isArray(v.entries)||v.entries.length>10||
    !v.entries.every(r=>r&&id(r.id)&&pos(r.seat)&&r.seat<=3&&typeof r.reporter==='boolean'&&
      pos(r.number)&&typeof r.text==='string'&&r.text.trim()&&[...r.text].length<=200)||
    new Set(v.entries.map(r=>r.number)).size!==v.entries.length||new Set(v.entries.map(r=>r.id)).size!==v.entries.length||
    [true,false].some(g=>v.entries.filter(r=>r.reporter===g).length>5))return false;
 const m=v.mine,own=v.entries.find(r=>r.number===v.number);
 if(m!==null&&(!m||!v.number||!id(m.id)||typeof m.reporter!=='boolean'||m.quantity!==amount(m.reporter)||
    m.receipt!==null&&!validReceipt(m.receipt,m)||v.entries.some(r=>r.id===m.id&&r.number!==v.number)))return false;
 if(own&&(!m||m.id!==own.id||m.reporter!==own.reporter))return false;
 if(b.action==='read')return !d.profile&&!d.receipt;
 const p=d.profile,r=d.receipt;
 if(!p||p.account!==b.owner||p.server!==b.server||p.scene!==b.scene||!natural(p.revision)||
    !Array.isArray(p.inventory?.items)||!m?.receipt||!validReceipt(r,m)||typeof d.replayed!=='boolean'||
    b.id!==r.id||r.requestId!==b.requestId||r.scene!==b.scene||r.server!==b.server||
    !Object.keys(r).every(k=>r[k]===m.receipt[k])||!d.replayed&&r.after!==v.cameras)return false;
 let n=0;
 for(const row of p.inventory.items){
  if(!Array.isArray(row))return false;
  if(row[1]!=='16010')continue;
  const units=row[3]===undefined?1:row[3];
  if(!pos(units))return false;
  n+=units;
 }
 return n===v.cameras;
}
function create({make,page,notice,button,profile,valid,nonce,request,back,question}){
 const {account,server,scene}=profile();
 let serial=0,active=true,busy=false,v=null,pending=null;
 const here=()=>active&&valid()&&profile()?.account===account&&profile()?.server===server&&profile()?.scene===scene;
 const close=()=>{active=false;serial++;v=pending=null;};
 const btn=(key,label,fn,on=false)=>{
  const born=serial;
  const item=button(label,()=>{if(here()&&!busy&&born===serial)fn();},on?'primary':'');
  item.id='prize-'+key;return item;
 };
 const row=(cls,...kids)=>{const el=make('div',cls);el.append(...kids);return el;};
 const p=(label,cls='atNote')=>make('p',cls,label);
 const open=(group=true)=>get(null,()=>shelf(group));
 const exit=()=>{close();back();};
 function screen(tab,title,info,msg=''){
  serial++;
  const rail=make('nav','atRail aqRail'),card=make('section','atSheet aqSheet');
  const logo=row('atLogo',make('i','aqLens'),make('b','','访谈提问奖'),
   make('span','',v?.number?'听众 '+v.number+' 号':'推推访谈第一期'));
  rail.append(logo);
  for(const [key,label,fn]of [['press',name(true),()=>open(true)],['reader',name(false),()=>open(false)],
     ['mine','我的奖品',()=>get(null,mine)],['rules','评选办法',rules],['gallery','回嘉宾画廊',exit]]){
   const e=btn(key,label,fn,key===tab);e.setAttribute('aria-pressed',String(key===tab));rail.append(e);
  }
  const area=row('atMain'),foot=row('atFoot');
  card.append(make('h3','',title),p(info,'atSubtitle'),area,foot);
  page.replaceChildren(row('atHouse',rail,card));notice.textContent=msg;
  return {area,foot};
 }
 function shelf(group){
  const tab=group?'press':'reader',mineHere=v.mine&&v.mine.reporter===group;
  const {area,foot}=screen(tab,name(group),(group?'提问时是小记者':'提问时还不是小记者')+
   '　选 5 位，每人照相机 '+amount(group)+' 个');
  const rows=v.entries.filter(r=>r.reporter===group);
  if(!rows.length)area.append(p('还没有可展示的获奖提问。','atCall'),
    p('到访谈室点一幅画，向喜欢的小画家提问。主持人会从公开问题里挑选。'));
  for(const r of rows){
   const el=btn('entry-'+r.number,'',()=>question(r.id,group));
   el.className+=' aqEntry';
   el.append(make('b','',r.number===v.number?'我的提问':'听众 '+r.number+' 号'),
    make('span','',short(r.text)),make('i','',r.seat+' 号画家 ›'));
   el.setAttribute('aria-label','看听众 '+r.number+' 号向 '+r.seat+' 号小画家的提问。'+r.text);
   area.append(el);
  }
  foot.append(btn('refresh','刷新名单',()=>open(group)));
  if(mineHere)foot.append(btn('prize',v.mine.receipt?'看领奖回单':'去领奖',()=>get(null,mine),true));
  else foot.append(btn('see','看另一组',()=>open(!group),true));
 }
 function rules(){
  const {area,foot}=screen('rules','提问奖怎样评？','原活动　2012 年 12 月 27 日至 2013 年 1 月 3 日');
  area.append(p('优秀小记者奖　选 5 位小记者，各得照相机 30 个。'),
   p('潜力小记者奖　另选 5 位非小记者，各得照相机 50 个。'),
   p('原页写由 @推推活动 在 12 月 28 日前公布，早于活动结束日。'),
   p('本机重温由主持人分次公布。按提问时的身份参评，每人限一份，只展示仍公开的获奖问题。','aqHint'));
  foot.append(btn('results','看获奖提问',()=>open(true),true));
 }
 function locate(){
  root.parent.postMessage({type:'box-world:journey-go',rule:'artistTalk',destination:'16010',
    target:{account,server,scene}},root.location.origin);
 }
 function mine(msg=''){
  const m=v.mine,r=m?.receipt;
  const {area,foot}=screen('mine',m?name(m.reporter):'我的奖品',
   m?'听众 '+v.number+' 号　'+(r?'已经领取':'等待领取'):'推推访谈第一期',msg);
  if(!m){
   area.append(p('暂时没有你的获奖记录。','atCall'),p('主持人从公开提问中评选。回复或多次发问不会直接获得奖品。'));
   foot.append(btn('check','再查一次',()=>get(null,mine)));return;
  }
  const hit=v.entries.find(q=>q.id===m.id);
  area.append(row('aqGift',make('i','aqLens'),make('b','','照相机 × '+m.quantity)),
   p(hit?'获奖提问　'+short(hit.text):'获奖提问已收起，领奖记录仍为你保留。','aqHint'));
  if(r)area.append(p('领取时　'+r.before+' 个 → '+r.after+' 个　　现在有 '+v.cameras+' 个','atCall'));
  else area.append(p('背包已有 '+v.cameras+' 个。确认后放入道具栏，只能领一次。'));
  foot.append(btn('winners','回获奖名单',()=>open(m.reporter)));
  if(!r)foot.append(btn('claim','确认领 '+m.quantity+' 个',claim,true));
  else if(v.cameras)foot.append(btn('bag','去背包看',locate,true));
 }
 function claim(){
  let requestId;
  try{requestId=nonce();}catch{notice.textContent='请重新打开提问奖。';return;}
  pending={action:'claim',id:v.mine.id,confirmed:true,requestId};
  get(pending);
 }
 function trouble(error,sent){
  const code=error?.code||'';
  const hints={ARTPRIZE_FULL:'背包放不下，请先给照相机留出空间。',ARTPRIZE_CLAIMED:'领过这份奖了，可以回来看回单。',
   ARTPRIZE_ROOM:'请回到当前角色所在的站台。',ARTPRIZE_PAUSE:'更新中，请稍后重试。'};
  const known=String(code).startsWith('ARTPRIZE_')||error?.status>=400&&error?.status<500;
  const uncertain=sent&&!known;
  const {area,foot}=screen('','核对提问奖','推推访谈第一期');
  area.append(p(hints[code]||(uncertain?'还没收到回单，请核对刚才的领奖。':'暂时查不到，请重新查看。'),'atCall'));
  if(uncertain)foot.append(btn('retry','核对原单',()=>get(pending),true));
  else pending=null;
  foot.append(btn('again','查看我的奖品',()=>get(null,mine)));
 }
 async function get(fields,next){
  if(!here()||busy)return;
  const stamp=++serial,body={owner:account,server,scene,...(fields||{action:'read'})};
  busy=true;notice.textContent='';
  page.replaceChildren(p('正在核对提问奖…','ttWaiting'));
  try{
   const d=await request(path,{method:'POST',body,adoptProfile:false});
   if(stamp!==serial||!here())return;
   if(!validPage(d,body))throw Error('记录不完整');
   if(fields)root.BoxAPI.adopt(d.profile);
   if(stamp!==serial||!here())return;
   busy=false;v=d.prizes;pending=null;
   if(fields)mine(d.replayed?'已核对原单，没有重复发奖。':'照相机已放进背包。');
   else next();
  }catch(error){
   if(stamp!==serial||!here())return;
   busy=false;trouble(error,!!fields);
  }
 }
 return {open,close};
}
root.BoxArtistAwards={create};
})(window);
