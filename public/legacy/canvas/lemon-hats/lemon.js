(function(root){
 'use strict';
 const host=root.parent,api=root.BoxAPI,life=new AbortController();
 const $=id=>document.getElementById(id),note=$('note'),actions=$('actions'),status=$('status');
 const portrait=$('friend'),weeks=$('weeks'),start=host!==root&&host.BoxAPI?.getProfile?.();
 const owner=start&&{account:start.account,server:start.server,scene:start.scene};
 const records=[
  ['10369','奶泡泡','奶泡泡盒帽','../../map/npc/restored/park-snack.svg'],
  ['10370','嘎嘎','嘎嘎的盒帽','../../map/npc/gaga.png'],
  ['10374','菠菜','菠菜的盒帽','../summer/spinach.svg']
 ];
 const cap=i=>i===2?'10374-0.svg':'../../UI/star-rain/'+records[i][0]+'-0.svg';
 const own=(p,item)=>p?.inventory?.caps?.some(r=>r[0]===item);
 const same=p=>!!owner&&p?.account===owner.account&&p.server===owner.server&&p.scene===owner.scene;
 const valid=()=>!closed&&same(host.BoxAPI?.getProfile?.())&&['book','coffee2'].includes(owner.scene)&&
   host.BoxScenes?.current===owner.scene;
 const drafts=['','',''];
 let view=null,i=2,mode='',busy=false,pending=null,closed=false;
 function close(){
  if(closed)return;
  closed=true;life.abort();drafts.fill('');view=null;pending=null;
  note.replaceChildren();actions.replaceChildren();weeks.replaceChildren();portrait.replaceChildren();
  root.removeEventListener('keydown',keys);
  host.removeEventListener('box:logout',close);
  for(const event of ['box:profile','box:scenechanged'])host.removeEventListener(event,changed);
 }
 function exit(bag=false){
  if(closed)return;
  const item=records[i][0];
  const go=bag&&valid()&&own(host.BoxAPI.getProfile(),item);
  close();
  if(host!==root)host.postMessage(go?{type:'box-world:lemon-bag',item,account:owner.account,
    server:owner.server,scene:owner.scene}:{type:'box-world-close-game'},location.origin);
 }
 function changed(){
  if(!valid())return exit();
  if(!busy&&!pending&&view&&view.offers.some(o=>o.owned!==own(host.BoxAPI.getProfile(),o.item)))request();
 }
 function keys(e){
  if(e.key!=='Escape'||e.isComposing||e.repeat)return;
  e.preventDefault();
  if(!busy&&!pending&&mode){mode='';draw();}else exit();
 }
 const stamp=r=>typeof r==='string'&&/^[a-f0-9]{32}$/.test(r);
 function receipt(r,action,item){
  return r?.action===action&&r.item===item&&Number.isSafeInteger(r.at)&&r.at>0&&stamp(r.ticket)&&
   ['book','coffee2'].includes(r.scene)&&Number.isSafeInteger(r.server)&&r.server>0&&
   typeof r.requestId==='string'&&/^[a-zA-Z0-9_-]{12,80}$/.test(r.requestId);
 }
 function matches(r,q){
  return receipt(r,q.action,q.item)&&['server','scene','requestId','ticket'].every(k=>r[k]===q[k]);
 }
 function verify(v,p){
  return same(v)&&same(p)&&Number.isSafeInteger(v.revision)&&v.revision===p.revision&&
   Array.isArray(p.inventory?.caps)&&Array.isArray(v.offers)&&v.offers.length===3&&v.offers.every((o,j)=>{
    if(o?.item!==records[j][0]||o.name!==records[j][2]||typeof o.topic!=='string'||o.topic.length>65||
       o.owned!==own(p,o.item)||typeof o.listed!=='boolean')return false;
    if(o.answer&&!receipt(o.answer,'answer',o.item)||o.claim&&(!o.answer||!receipt(o.claim,'claim',o.item))||
       o.erased&&(!o.answer||!receipt(o.erased,'forget',o.item)))return false;
    if(o.answer&&!o.erased){
     if(!stamp(o.forgetTicket)||typeof o.answer.text!=='string'||!o.answer.text||o.answer.text.length>80)return false;
    }else if(o.forgetTicket||o.answer?.text)return false;
    return o.owned||o.claim||o.listed?!o.action&&!o.ticket:
     stamp(o.ticket)&&o.action===(o.answer?'claim':'answer');
   });
 }
 const find=(o,q)=>q.action==='forget'?o.erased:o[q.action];
 async function request(body){
  if(!valid()||busy)return;
  busy=true;
  const wanted=body||pending;
  let message='',error=false;
  draw(body?'正在保存…':'正在读本人的领取记录…');
  try{
   const data=await api.request('/api/lemon-hats'+(body?'/action':''),{
    ...(body?{method:'POST',body}:{}),adoptProfile:false,signal:life.signal});
   if(!valid())return;
   const {profile:p,lemon:v}=data;
   if(!verify(v,p)||p.revision<host.BoxAPI.getProfile().revision)throw Error();
   const row=v.offers[i],saved=wanted&&find(row,wanted);
   const hit=wanted&&matches(saved,wanted)&&
     (wanted.action!=='answer'||row.erased||saved.text===wanted.text)&&
     (wanted.action!=='claim'||row.owned);
   if(body&&(!hit||!matches(data.receipt,body)||data.receipt.at!==saved.at))throw Error();
   if(p.revision>host.BoxAPI.getProfile().revision)host.BoxAPI.adopt(p);
   if(!valid())return;
   if(!verify(v,host.BoxAPI.getProfile()))throw Error();
   view=v;mode='';pending=null;
   if(row.answer)drafts[i]='';
   if(hit){
    if(wanted.action==='answer'&&!row.owned)mode='sent';
    message=({answer:'已保存本机推推，只有你能看到。',claim:'盒帽已放进背包，原装扮没有改变。',forget:'文字已清除，领取记录保留。'})[wanted.action];
    if(!body)message='已核对原单。'+message;
   }else if(wanted){
    message='没查到这笔记录，未重新提交。请核对现在的领取状态。';error=true;
   }
  }catch(e){
   if(!valid())return;
   if(body&&e.status>=400&&e.status<500&&e.status!==408){
    mode='';message=e.message;error=true;
    if(e.code!=='LEMON_TEXT')view=null;
   }else{
    view=null;pending=wanted||null;
    message=pending?'未收到完整回单。请核对记录，不会重复提交。':'暂时读不到领取记录，请重试。';error=true;
   }
  }finally{
   busy=false;if(valid())draw(message,error);
  }
 }
 function send(action){
  if(!valid()||busy||pending||!view)return;
  const o=view.offers[i],ticket=action==='forget'?o.forgetTicket:o.ticket;
  if(action!=='forget'&&action!==o.action||!ticket)return;
  const requestId=root.crypto.randomUUID?.()||Array.from(root.crypto.getRandomValues(new Uint8Array(16)),v=>v.toString(16).padStart(2,'0')).join('');
  request({action,requestId,ticket,server:view.server,scene:view.scene,item:o.item,confirmed:true,
    ...(action==='answer'?{text:drafts[i].trim().normalize('NFC')}:{})});
 }
 function node(tag,text){
  const el=document.createElement(tag);
  if(text!==undefined)el.textContent=text;
  return el;
 }
 function button(parent,text,cb,style='',disabled=false){
  const b=node('button',text);
  b.type='button';b.disabled=disabled;b.className=style;
  b.onclick=()=>{if(valid()&&!busy&&!b.disabled&&b.isConnected)cb();};
  parent.append(b);
  return b;
 }
 const act=(label,cb,kind,disabled)=>button(actions,label,cb,kind,disabled);
 function image(src){
  const pic=node('img');pic.alt='';pic.src=src;return pic;
 }
 function stage(next){
  mode=next;draw();
 }
 function draw(text='',error=false){
  status.textContent=text;status.className=error?'bad':'';
  weeks.replaceChildren();actions.replaceChildren();note.replaceChildren();portrait.replaceChildren();
  if(busy||!view){
   note.append(node('h2',busy?'请稍等…':pending?'核对礼物盒':'打开礼物盒'),node('p',records[i][2]));
   if(!busy)act(pending?'核对记录':'重新读取',()=>request(),'yes');
   return;
  }
  const o=view.offers[i],who=records[i][1];
  for(const [j,offer] of view.offers.entries()){
   const tab=button(weeks,undefined,()=>{i=j;stage('');});
   tab.setAttribute('aria-pressed',String(j===i));
   tab.append(image(cap(j)),node('b',offer.name),node('small',
    offer.owned?'已拥有':offer.claim?'已领取':offer.listed?'寄售中':offer.answer?'等你领取':'写推推领帽'));
  }
  const gift=o.action==='claim'&&!mode;
  const friend=button(portrait,undefined,()=>stage('claim'),'',!gift);
  if(gift)friend.setAttribute('aria-label','点'+who+'领帽');
  friend.append(image(mode==='claim'?cap(i):records[i][3]),node('span',gift?'点我领帽':who));
  const forget=()=>{
   if(o.forgetTicket)act('清除文字',()=>stage('forget'),'minor');
  };
  const previous=()=>stage('');
  if(mode==='forget'){
   note.append(node('h2','清除这期推推的文字？'),node('p','清除后不能恢复。参加记录、领帽资格和已领的盒帽都会保留。'));
   act('返回',previous);act('确认清除',()=>send('forget'),'yes');
  }else if(mode==='sent'){
   note.append(node('h2','你的推推已保存'),node('p',o.answer.text),node('small','关掉这张纸条，再点右边的'+who+'。'));
   act('合上纸条',previous,'yes');
  }else if(mode==='claim'){
   note.append(node('h2','领取「'+o.name+'」吗？'),node('p','免费放进背包，不扣盒币或黄星星。'),node('small','已经拥有的同款盒帽不会再发。'));
   act('再想想',previous);act('领取盒帽',()=>send('claim'),'yes');
  }else if(o.owned||o.claim||o.listed||o.answer){
   note.append(node('h2',o.owned?'你有这顶盒帽啦！':o.claim?'这顶盒帽已领过':o.listed?'这顶盒帽还在寄售':'我给'+who+'的推推'));
   if(o.answer)note.append(node('p',o.answer.text||'本期推推文字已清除。'));
   else if(o.owned)note.append(node('p','若已在广场兑换，不需要再写推推。'));
   if(o.owned)act('去试戴',()=>exit(true),'yes');
   if(gift&&!text)status.textContent='点击右边的'+who+'查看礼物。';
   forget();
  }else if(mode==='preview'){
   note.append(node('h2','确认保存这条推推？'),node('p',drafts[i].trim()),node('small','仅自己可见。保存后可以清除文字。'));
   act('再改改',previous);act('确认保存',()=>send('answer'),'yes');
  }else{
   const input=node('input');input.id='words';input.type='text';input.autocomplete='off';
   input.setAttribute('aria-label','我的推推');input.value=drafts[i];
   input.placeholder='写下你想说的话…';
   const size=node('small');
   note.append(node('h2',o.topic),input,size);
   const preview=act('预览推推',()=>stage('preview'),'yes');
   const change=()=>{
    drafts[i]=input.value;
    const n=Array.from(input.value.trim().normalize('NFC')).length;
    size.textContent=(i===1?'本机题目　·　':'')+n+' / 40 字　请勿填写个人信息';
    preview.disabled=!n||n>40||input.value.length>80;
   };
   input.oninput=change;change();
   if(!text)status.textContent='先写一句推推，再点右边的'+who+'领盒帽。';
  }
 }
 $('leave').onclick=()=>exit();
 root.BoxLemonHats={close};
 if(!valid()){status.textContent='请从盒子书屋或咖啡馆二楼的礼物盒进入。';return;}
 root.addEventListener('keydown',keys);
 root.addEventListener('pagehide',close,{once:true});
 host.addEventListener('box:logout',close);
 for(const event of ['box:profile','box:scenechanged'])host.addEventListener(event,changed);
 request();
})(window);
