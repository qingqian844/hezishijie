// Forum 397840 has its own private entry. Never publish a Tuitui vote
// or forward the July forum reply, gifts, or details of another player.
export const topic=397840;
const url='/api/forum/august',weekMs=604800000,offset=28800000;
const whole=n=>Number.isSafeInteger(n)&&n>=0;
const gold=n=>whole(n)&&n<=302;
const week=t=>whole(t)&&t<8e15&&(t+offset)%weekMs===0;
const stamp=t=>new Date(t+offset).toISOString().slice(0,16).replace('T',' ');
const date=t=>stamp(t).slice(0,10);
const hex=s=>typeof s==='string'&&/^[a-f0-9]{32}$/.test(s);
const order=s=>typeof s==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(s);
const nonceOK=s=>hex(s)||typeof s==='string'&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(s);
function fields(o,list){
 const keys=list.split(' ');
 return !!o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===keys.length&&keys.every(k=>Object.hasOwn(o,k));
}
const matches=(r,b)=>!!r&&['action','topic','owner','scene','server','week','gold','ticket','requestId'].every(k=>r[k]===b[k]);
function check(data,body,who){
 const preview=body?.action==='preview',guess=body?.action==='guess';
 if(!fields(data,preview?'august preview':guess?'august receipt replayed':'august'))return false;
 const v=data.august;
 if(!fields(v,'topic account scene server now current week ends history mine answer')||
    v.topic!==topic||v.account!==who.account||v.scene!==who.scene||v.server!==who.server||
    !week(v.current)||!whole(v.now)||v.now<v.current||v.now>=v.current+weekMs||
    !week(v.week)||v.week!==(body?.week??v.current)||v.week>v.current||v.ends!==v.week+weekMs||
    !Array.isArray(v.history))return false;
 let prev=v.current;
 for(const w of v.history){
  if(!week(w)||w>=prev)return false;
  prev=w;
 }
 const sealed=v.week<v.current,r=v.mine;
 if(v.answer!==(sealed?38:null)||sealed&&(v.history.includes(v.week)!==(r!==null)||!r&&v.week!==v.current-weekMs))return false;
 if(r!==null&&(!fields(r,'action topic owner scene server week gold ticket requestId at id')||
    r.action!=='guess'||r.owner!==who.account||r.topic!==topic||r.week!==v.week||!gold(r.gold)||
    !hex(r.ticket)||!nonceOK(r.requestId)||!order(r.id)||!whole(r.server)||!r.server||
    typeof r.scene!=='string'||!/^[A-Za-z0-9_-]{1,40}$/.test(r.scene)||!whole(r.at)||r.at<v.week||r.at>=v.ends||r.at>v.now))return false;
 if(preview)return !sealed&&!r&&fields(data.preview,'gold ticket')&&data.preview.gold===body.gold&&
    gold(data.preview.gold)&&hex(data.preview.ticket);
 if(guess)return typeof data.replayed==='boolean'&&matches(r,body)&&(!sealed||data.replayed)&&
    fields(data.receipt,Object.keys(r).join(' '))&&Object.keys(r).every(k=>r[k]===data.receipt[k]);
 return true;
}

const messages={
 AUGUST_FORUM_WEEK:'这期已经封榜，请重读本周。',AUGUST_FORUM_LOCKED:'这期已有原单，请核对本人的竞猜。',
 AUGUST_FORUM_VISIT:'拜访中无法竞猜，请回到自己的场景。',AUGUST_FORUM_ROOM:'站台或房间已变化，请重新进入。',
 AUGUST_FORUM_STALE:'预览已失效，请重新预览。',AUTH_REQUIRED:'登录已变化，请重新打开面包机。'
};
export function create({page,notice,profile,nonce,request,make,button,valid,back}){
 const {account,scene,server,visitOwner,visitTeamId}=profile(),who={account,scene,server};
 const scope=page.ownerDocument.getElementById('ttScope'),old=scope.textContent,caption='论坛 397840 · 仅自己可见';
 let closed=false,serial=0;
 const active=()=>{
  const p=!closed&&valid()&&profile();
  return p?.account===account&&p.scene===scene&&p.server===server&&p.visitOwner===visitOwner&&p.visitTeamId===visitTeamId;
 };
 const el=(tag,text='',cls='')=>make(tag,cls,text);
 const row=(cls,...kids)=>{const n=el('div','',cls);n.append(...kids);return n;};
 function btn(label,fn,primary=false){
  const b=button(label,()=>{if(active()&&b.isConnected&&!b.disabled)fn();},primary?'primary':'');
  return b;
 }
 function show(...kids){
  const shell=el('section','','agStage');
  shell.setAttribute('aria-label','八月论坛竞猜');
  shell.append(...kids);page.replaceChildren(shell);notice.textContent='';
 }
 const leave=()=>btn('返回金牌猜想',back);
 const read=week=>load({action:'read',week});
 function heading(v){
  const top=row('agTop',el('h3','八月论坛竞猜'));
  for(const [label,w] of [['本周',v.current],['上周',v.current-weekMs]]){
   const b=btn(label,()=>w===v.current?load():read(w));
   b.setAttribute('aria-pressed',String(w===v.week));top.append(b);
  }
  const prior=v.history.filter(w=>w<v.current-weekMs);
  if(prior.length){
   const select=el('select');
   select.setAttribute('aria-label','查看更早的竞猜原单');
   const first=el('option','更早原单');first.value='';first.disabled=true;select.append(first);
   for(const w of prior){
    const option=el('option',date(w));option.value=String(w);select.append(option);
   }
   select.value=prior.includes(v.week)?String(v.week):'';
   select.onchange=()=>{
    const w=Number(select.value);
    if(active()&&select.isConnected&&prior.includes(w))read(w);
   };
   top.append(select);
  }
  top.append(leave());return top;
 }
 function rules(){
  const info=el('aside','','agRules');
  info.append(el('strong','本机重温'),el('p','北京时间每周四零点换期。每人每周只锁定一次，与七月四问和推推投票分开。'),
   el('strong','2012 年 8 月 13 日'),el('p','当年推推公告列出 3 位获奖者，提到 5000 盒币。原帖截止时间、评选和分配办法未查到。'),
   el('b','本机只对照成绩，不发奖。'));
  return info;
 }
 function entry(card,v,value){
  const input=el('input','','agDigits'),hint=el('p');
  input.type='text';input.inputMode='numeric';input.autocomplete='off';input.maxLength=3;
  input.value=value===undefined?'':String(value);input.placeholder='?';
  input.setAttribute('aria-label','金牌数，0 到 302 枚');hint.setAttribute('role','status');
  const number=()=>/^\d{1,3}$/.test(input.value)&&gold(Number(input.value))?Number(input.value):null;
  const steps=[-10,-1,1,10].map(n=>btn((n<0?'−':'+')+Math.abs(n),()=>change(n)));
  const preview=btn('预览猜想',()=>{
   const n=number();
   if(n!==null)load({action:'preview',topic,owner:account,scene,server,week:v.week,gold:n});
  },true);
  function change(n){
   input.value=String(Math.max(0,Math.min(302,(number()??0)+n)));update();
  }
  function update(){
   const n=number();
   steps[0].disabled=steps[1].disabled=n===null||n===0;
   steps[2].disabled=steps[3].disabled=n===302;preview.disabled=n===null;
   hint.textContent=n===null?'请输入 0 到 302 的整数，也可用加减按钮。':'我猜 '+n+' 枚。预览后还能修改。';
  }
  input.oninput=update;update();
  input.onkeydown=e=>{
   if(e.isComposing||e.ctrlKey||e.altKey||e.metaKey||!active()||!input.isConnected)return;
   if(e.key==='Enter'){
    e.preventDefault();if(!e.repeat&&!preview.disabled)preview.click();
   }else if(e.key==='ArrowUp'||e.key==='ArrowDown'){
    e.preventDefault();change(e.key==='ArrowUp'?1:-1);
   }
  };
  card.append(el('strong','伦敦奥运会，中国代表团能拿几枚金牌？','agQuestion'),
   row('agInput',steps[0],steps[1],input,steps[2],steps[3]),hint,preview);
  return input;
 }
 function render(v,preview,value){
  const card=el('div','','agPaper'),r=v.mine,sealed=v.week<v.current;
  const period=el('b',date(v.week)+' 这期 · '+(sealed?'已封榜':stamp(v.ends).slice(5)+' 封榜'),'agDate');
  period.tabIndex=-1;card.append(period);
  let focus=period;
  if(sealed||r){
   if(sealed)card.append(el('strong','2012 年闭幕时，中国代表团获得 '+v.answer+' 枚金牌','agQuestion'));
   if(r){
    const diff=sealed?Math.abs(r.gold-v.answer):null;
    card.append(el('strong','我猜 '+r.gold+' 枚','agGold'),
     el('p',sealed?(diff===0?'猜中了！':'')+'相差 '+diff+' 枚。':'已锁定，封榜后再来对照。'),
     el('p',stamp(r.at)+' · '+r.server+' 号站台'),el('code','原单号 '+r.id,'agOrder'));
   }else card.append(el('p','这期你没有锁定猜想，封榜后不能补猜。'));
  }else if(preview){
   const {gold,ticket}=preview;
   const edit=btn('继续修改',()=>render(v,null,gold));
   const send=btn('确认锁定',()=>{
    let requestId;
    try{requestId=nonce();}catch{}
    if(!nonceOK(requestId)){notice.textContent='未能生成单号，请重新打开面包机。';return;}
    load({action:'guess',topic,owner:account,scene,server,week:v.week,gold,ticket,requestId,confirmed:true});
   },true);
   card.append(el('strong','我的预览 · '+gold+' 枚','agGold'),
    el('p','确认后本周无法修改或撤回，换站台也一样。'),row('agInput',edit,send));
   focus=edit;
  }else{
   const input=entry(card,v,value);
   if(value!==undefined)focus=input;
  }
  show(heading(v),row('agColumns',card,rules()));
  focus.focus({preventScroll:true});
 }
 function problem(text,again,label='重读本周'){
  const retry=btn(label,again,true);
  const hint=el('p',text);
  hint.setAttribute('role','alert');
  show(row('agPaper',hint,row('agInput',retry,leave())));retry.focus({preventScroll:true});
 }
 async function load(body,original){
  if(!active())return;
  const n=++serial,live=()=>active()&&n===serial;
  const checking=body?.action==='guess'?body:original;
  const verify=()=>load({action:'read',week:checking.week},checking);
  show(row('agPaper',el('p',checking?'正在核对本人原单…':'正在翻开八月论坛竞猜…'),leave()));
  try{
   const data=await request(url+(body?'/action':''),body?{method:'POST',body,adoptProfile:false}:{adoptProfile:false});
   if(!live())return;
   if(!check(data,body,who))throw Error();
   const v=data.august;
   if(original&&!matches(v.mine,original)){
    if(v.mine)problem('这期已有另一笔原单，与刚才的预览不同。',()=>read(v.week),'查看这期原单');
    else problem('这期暂未查到原单，没有重新提交。',verify,'核对本人原单');
    return;
   }
   render(v,data.preview);
   if(original||data.replayed)notice.textContent='已核对本人的竞猜原单。';
  }catch(e){
   if(!live())return;
   // Lost acknowledgement: only look up this player's entry for the exact
   // week. Never resubmit a guess, mint a second request or roll forward.
   if(checking&&(!e?.status||e.status>=500)){
    problem('暂时无法确认锁定结果。只查原单，不会重投。',verify,'核对本人原单');
   }else{
    problem(messages[e?.code]||'未能核对竞猜，请重新读取。',()=>load());
   }
  }
 }
 return {
  open(){if(active()){scope.textContent=caption;return load();}},
  close(){closed=true;serial++;if(scope.textContent===caption)scope.textContent=old;}
 };
}
