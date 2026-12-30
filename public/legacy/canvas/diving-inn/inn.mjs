import {DAY,YEAR,NIGHTS,PLANS,price,earned} from './rates.mjs';
import {advance,duration,stamp,command,validPacket,matches} from './inn-state.mjs?v=video-787';

const host=window.parent,$=id=>document.getElementById(id);
const profile=host===window?null:host.BoxAPI?.getProfile?.();
const owner=profile?{account:profile.account,server:profile.server,scene:profile.scene}:null;
const screen=location.hash.slice(1),controller=new AbortController();
const example='例如 A 住 1 天，全程离线 24 小时，折成 12 小时。每满 10 小时长 1 岁，从零起算长 1 岁，余下 2 小时接着累计。';
const labels={offer:'核价',cancel:'撤销报价',pay:'付款',checkout:'退房'};
let d=null,pending=null,busy=false,closed=false,departing=false;
let page='',read=false,pick='',days=1,sync=0,timer=0,flash='',info='';
const here=()=>!closed&&matches(owner,host.BoxAPI?.getProfile?.())&&host.BoxScenes?.current===owner.scene;
const bound=()=>here()&&host.BoxOnline?.ready&&host.BoxOnline.room?.server===owner.server&&host.BoxOnline.room.scene===owner.scene;
const ready=()=>here()&&!busy&&!pending&&!departing&&!!d;
const room=()=>owner.scene==='divingroom',desk=()=>owner.scene==='inn';
const time=()=>sync+performance.now();
const put=(target,s)=>{if(target.textContent!==s)target.textContent=s;};
const money=n=>n+' 盒币';
const name=s=>s.plan+' 套餐 · '+s.days+' 天';
const maxCredit=(code,n)=>earned(code,DAY*n);
const el=(tag,words='',cls='')=>{
  const e=document.createElement(tag);
  if(cls)e.className=cls;
  if(words)e.textContent=words;
  return e;
};
function button(inBox,id,text,fn,style='',enabled=true){
  const b=el('button',text,style);b.id=id;b.disabled=!ready()||!enabled;
  b.onclick=()=>{if(ready()&&b.isConnected&&!b.disabled)fn();};
  inBox.append(b);return b;
}
const link=(id,text,fn,cls='',enabled=true)=>button($('actions'),id,text,fn,cls,enabled);
const add=(...els)=>$('paper').append(...els);
function line(no,text){
  const v=el('div','','line');
  v.append(el('i',no),el('p',text));add(v);
}
function row(left,right,style='row',id=''){
  const v=el('div','',style),r=el('b',right);
  if(id)r.id=id;
  v.append(el('span',left),r);add(v);
}
function figures(pairs){
  const f=el('div','','summary');
  for(const [text,value] of pairs){
    const x=el('div');x.append(el('span',text),el('b',value));f.append(x);
  }
  add(f);
}
const panel=(text,ok=false)=>add(el('div',text,'example'+(ok?' ok':'')));
function title(text,tag,help){put($('title'),text);put($('tag'),tag);info=help;}
function status(){
  const waiting=pending?(busy?'正在重查原单…':'未收到可靠的'+labels[pending.action]+'回执。请重查原单，避免重复。'):'';
  $('note').parentElement.classList.toggle('warn',!!waiting||!!flash);
  put($('note'),waiting||flash||(busy?'正在核对记录…':info));
  $('retry').hidden=!pending;$('retry').disabled=busy;
  $('refresh').disabled=busy||!!pending||departing;
  $('dismiss').disabled=busy||departing;
}
function updateAge(){
  const a=d.age,rem=a.total%YEAR;
  put($('age'),'盒龄 '+a.level+' 岁');
  put($('extra'),'本岁已积 '+duration(rem));
  $('water').value=rem;
  put($('credit'),'住宿已入账 '+duration(a.inn));
  put($('wallet'),'随身 '+money(d.coins));
  put($('place'),d.server+' 站 · '+(room()?'贝壳客房':desk()?'大海马柜台':'我的订单'));
  put($('guest'),d.stay?name(d.stay):d.offer?'待核价 · '+name(d.offer):'欢迎，'+String(profile.name||'小盒子'));
}
function choose(view){page=view;flash='';render();}
function history(){
  if(d.last)link('history','上次退房',()=>choose('receipt'));
}
function intro(){
  title('住店须知','2012 · 潜水客栈','原攻略使用盒币，A 最快最贵，C 最慢最便宜。本机补定价目与折算。');
  line('1','免费体验 A 仍找小马枪枪，不扣盒币，也不增加住宿时长。');
  line('2','付费先选套餐和天数，到客房点「住宿单」复核。只有最后确认才扣费，一天按连续 24 小时算。');
  line('3','只有在客房下线的时段才计入住宿。在线照旧满 10 小时长 1 岁，重新上线请记得退房。');
  line('4','到期停计，自己退房才入账。提前退房按已有离线时间折算，剩余天数不退款。');
  panel(example);
  const b=link('read','',()=>{read=!read;render();});
  b.setAttribute('aria-pressed',String(read));b.append(el('b',read?'✓':''),el('span','我已读完'));
  history();
  link('book','我要住店',()=>choose('plans'),'gold primary',read&&d.hat);
  if(!d.hat)info='尚未戴上有效的鲨鱼帽。可去码头租借，已有住宿单随时能退房。';
}
function plans(){
  title('选择套餐与天数','本机定价','报价保留 10 分钟。核价不扣钱，实际房费以客房最后一次确认为准。');
  const cards=el('div','','tier');
  for(const q of PLANS){
    const b=button(cards,'plan'+q.code,'',()=>{pick=q.code;render();});
    b.setAttribute('aria-pressed',String(q.code===pick));b.append(el('b',q.code+' 套餐'),
      el('em',money(q.daily)+' / 天'),el('span','离线 '+q.divisor+' 小时折 1 小时'));
  }
  const opts=el('div','','options');opts.append(el('span','住几天'));
  for(const n of NIGHTS){
    const b=button(opts,'days'+n,n+' 天',()=>{days=n;render();});
    b.setAttribute('aria-pressed',String(n===days));
  }
  add(cards,opts);
  const fee=price(pick,days);
  row('总房费',fee?money(fee):'请先选套餐','bar','amount');
  add(el('p',fee?'全程在客房离线，最多可折算 '+duration(maxCredit(pick,days))+' 盒龄时长。':'A 增长最快，B 居中，C 的每天费用最低。','muted'));
  if(fee&&fee>d.coins)info='还差 '+money(fee-d.coins)+'。可换套餐或减少天数，余额不足无法付款。';
  link('terms','再看须知',()=>choose('notice'));
  link('quote','取得报价',()=>send('offer',{plan:pick,days}),'gold primary',!!fee&&read&&d.hat);
}
function deadline(q){
  const left=Math.max(0,Math.ceil((q.expiresAt-time())/1000));
  return Math.floor(left/60)+' 分 '+String(left%60).padStart(2,'0')+' 秒';
}
function offer(approve){
  const q=d.offer,can=d.hat&&d.server===q.station&&d.coins>=q.amount;
  title(approve?'最后核对房费':room()?'客房报价单':'报价已保留',approve?'确认后扣款':'尚未扣费',
    approve?'确认后从现在起算。到期或提前退房都需手动结算，余日不退款。':
      desk()?'去客房点「住宿单」，再核对一次才付款。合上账本也不会扣钱。':'只有点确认支付才会扣房费。关闭窗口不会自动付款。');
  row(name(q),money(q.amount),'bar','fee');
  row('核价剩余时间',deadline(q),'row','expiry');
  row('全程在客房离线的最高加成',duration(maxCredit(q.plan,q.days)));
  row('付费后随身盒币',d.coins<q.amount?'还差 '+money(q.amount-d.coins):money(d.coins-q.amount));
  panel(example);
  add(el('p','在线照旧计龄。退房才结算离线加成，提前退房不退余款。','danger'));
  if(!d.hat)info='鲨鱼帽已到期或没有戴上，不能新办。可放弃报价，安全返回。';
  else if(q.station!==d.server)info='这份报价来自 '+q.station+' 站，请放弃后在当前站重新办理。';
  else if(d.coins<q.amount)info='余额不足，尚未扣费。可放弃报价后重新选择。';
  if(approve){
    link('back','再想想',()=>choose('quote'));
    link('pay','确认支付 '+money(q.amount),()=>send('pay'),'gold primary',can);
  }else{
    link('forget','放弃报价',()=>send('cancel'));
    if(room()){
      link('backDesk','只回柜台',()=>go('inn'),'foam');
      link('review','核对房费',()=>choose('approve'),'gold primary',can);
    }else if(desk())link('enter','去客房核对',()=>go('divingroom'),'gold primary',can);
    else info='报价仍在原柜台。请到马里亚纳的客栈，进客房点住宿单核对，或在这里撤销。';
  }
}
function limit(s){return Math.max(0,s.until-time());}
function live(s,confirm){
  const expired=s.expired||!limit(s);
  const place=s.station!==d.server?s.station+' 站入住 · 当前 '+d.server+' 站':name(s);
  title(confirm?(expired?'确认到期退房':'确认提前退房'):(expired?'已到期，等待退房':'正在住店'),
    place,'只计算在客房正式下线的时段。普通在线时长照旧累计，彼此分开。');
  row(name(s)+'　已付 '+money(s.amount),expired?'到期停计':'剩 '+duration(limit(s)),'bar','remaining');
  row('付费时间',stamp(s.from));row('到期时间',stamp(s.until));
  figures([['已核离线',duration(s.offlineMs)],['退房可增加',duration(s.creditMs)]]);
  panel('结算后盒龄　'+advance(d.age.total+s.creditMs),true);
  if(confirm){
    add(el('p',expired?'到期后不再累计。现在退房将一次计入上方时长。':'提前退房只结算已核时长，剩余时间取消，不退房费。','danger'));
    link('stay','暂不退房',()=>choose('live'));
    if(room())link('backDesk','只回柜台',()=>go('inn'),'foam');
    link('checkout',expired?'确认到期退房':'确认提前退房',()=>send('checkout'),'gold primary');
  }else{
    if(!room()&&!expired)info='离开客房后下线不会增加住宿时长。可从原客栈继续进房，或直接在这里退房。';
    if(room())link('backDesk','只回柜台',()=>go('inn'),'foam');
    if(desk()&&!expired)link('enter','回到客房',()=>go('divingroom'),'foam');
    link('out',expired?'办理到期退房':'办理提前退房',()=>choose('confirm'),'gold primary');
  }
}
function receipt(){
  const s=d.last;
  title('已退房 · 住宿回执',s.expired?'到期结算':'提前结算','住宿加成已算入总盒龄，不计入在线领奖、在线天数或成长剂。');
  row(name(s)+'　'+s.station+' 站',money(s.amount)+' 已付','bar');
  row('从 '+stamp(s.from),'到 '+stamp(s.closedAt));
  figures([['已核离线',duration(s.offlineMs)],['本次已入账',duration(s.creditMs)]]);
  panel('当前总盒龄　'+advance(d.age.total),true);
  add(el('p','回执可再看，盒龄只增加一次。每满 10 小时长 1 岁，不足一岁的时长继续保留。','muted'));
  if(room())link('backDesk','离开客房',()=>go('inn'),'gold primary');
  if(desk())link('terms','再看须知',()=>choose('notice'));
  if(!room())link('growth','看成长手册',growth,'foam');
}
function empty(){
  title(room()?'正在免费体验':'我的住宿单','没有待结算订单','免费体验不扣盒币，普通在线计龄照旧。');
  line('1','从码头租鲨鱼帽，戴好后到马里亚纳。');
  line('2','进鲨鱼嘴里的潜水客栈，在大海马旁找住店柜台。');
  line('3','柜台选套餐和天数，到客房打开住宿单，复核之后才会支付房费。');
  panel('沿用普通在线计龄，每满 10 小时长 1 岁。付费住宿只在客房离线时额外累计。');
  history();
  if(room())link('backDesk','免费退房',()=>go('inn'),'gold primary');
  else link('close','知道了',dismiss,'gold');
}
function tick(){
  clearTimeout(timer);
  if(!here()||!d||busy||departing)return;
  const expiry=$('expiry'),remaining=$('remaining');
  if(expiry&&d.offer){
    put(expiry,deadline(d.offer));
    if(time()>=d.offer.expiresAt){
      for(const id of ['enter','review','pay'])if($(id))$(id).disabled=true;
      if(!pending){flash='这份报价已到期，不会扣费。请重看订单后再次办理。';status();}
      return;
    }
  }
  if(remaining&&d.stay){
    if(!limit(d.stay)&&!d.stay.expired&&!pending){flash='住宿期限到了，请重看订单核对。';status();}
    put(remaining,limit(d.stay)?'剩 '+duration(limit(d.stay)):'到期停计');
  }
  if(expiry||remaining)timer=setTimeout(tick,1000);
}
function render(){
  if(closed)return;
  if(!d){status();return;}
  $('desk').dataset.page=page;
  $('actions').replaceChildren();$('paper').replaceChildren();
  updateAge();
  if(page==='notice')intro();
  else if(page==='plans')plans();
  else if(page==='quote'||page==='approve')offer(page==='approve');
  else if(page==='live'||page==='confirm')live(d.stay,page==='confirm');
  else if(page==='receipt')receipt();
  else empty();
  status();tick();
}

function apply(packet,b){
  const first=!d;
  d=packet.inn;sync=packet.serverTime-performance.now();
  if(d.stay)page=first&&screen==='door'?'confirm':'live';
  else if(d.offer)page='quote';
  else if(d.last&&(b?.action==='checkout'||screen==='book'||!desk()&&!room()))page='receipt';
  else{page=desk()?'notice':'empty';read=false;pick='';days=1;}
  if(packet.replayed)flash='已核对原单，未重复扣费或发放时长。';
  else if(b?.action==='pay')flash='已付 '+money(packet.receipt.amount)+'。留在客房下线，再登录可核对离线时长。';
  else if(b?.action==='cancel')flash='报价已撤销，没扣一枚盒币。';
  else flash='';
  host.BoxAPI.adopt(packet.profile);
}
async function post(b){
  if(!here()||busy||departing)return;
  if(!bound()){flash='客栈连接还没恢复，稍后请再试。';status();return;}
  busy=true;render();
  try{
    const options={adoptProfile:false,signal:controller.signal};
    if(b)Object.assign(options,{method:'POST',body:b});
    const packet=await window.BoxAPI.request('/api/diving-inn'+(b?'/action':''),options);
    if(!here())return;
    if(!validPacket(packet,owner,b))throw Error('住宿单无法核对，请重看订单。');
    apply(packet,b);pending=null;
  }catch(e){
    if(!here())return;
    if(b&&(!e.status||e.status>=500))pending=b;
    else{
      pending=null;flash=e.message||'订单暂时无法核对，请稍后再试。';
      if(b&&page==='approve')page='quote';
      if(b&&page==='confirm')page='live';
    }
  }finally{
    busy=false;if(here())render();
  }
}
function send(action,fields){if(ready())post(command(d,action,fields));}
function readBack(){if(!pending)post(null);}
function dismiss(){
  if(here()&&!busy&&!departing)host.postMessage({type:'box-world-close-game'},location.origin);
}
function growth(){
  if(ready())host.BoxGame?.openYinweiFrame('canvas/growth/index.html?v=video-787#book','盒龄与成长剂',owner.scene);
}
async function go(to){
  if(!ready()||!bound()){flash='请等客栈连接好再点一次。';status();return;}
  if(to==='inn'&&!room()||to==='divingroom'&&!desk())return;
  const epoch=host.BoxOnline.sceneEpoch;
  departing=true;render();
  const beforeCommit=()=>bound()&&host.BoxOnline.sceneEpoch===epoch&&departing;
  try{
    await host.BoxScenes.navigate(to,{beforeCommit});
    if(!closed&&host.BoxScenes.current===to)host.postMessage({type:'box-world-close-game'},location.origin);
  }finally{
    departing=false;
    if(here()){flash='没能切换房间，订单仍保留在原处。';render();}
  }
}
function close(){
  if(closed)return;
  if(departing||host.BoxScenes?.current!==owner?.scene)host.postMessage({type:'box-world-close-game'},location.origin);
  closed=true;clearTimeout(timer);controller.abort();
  for(const event of ['box:scenechanged','box:logout'])host.removeEventListener(event,close);
  host.removeEventListener('box:profile',checkScope);
}
function checkScope(){if(!here())close();}
window.BoxSceneCounter={close};
$('dismiss').onclick=dismiss;
$('retry').onclick=()=>{if(pending)post(pending);};
$('refresh').onclick=readBack;
if(here()){
  for(const event of ['box:scenechanged','box:logout'])host.addEventListener(event,close);
  host.addEventListener('box:profile',checkScope);
  window.addEventListener('pagehide',close,{once:true});
  window.addEventListener('keydown',e=>{if(!e.repeat&&e.key==='Escape')dismiss();},{signal:controller.signal});
  readBack();
}else{
  put($('title'),'请从客栈柜台、客房或成长手册进入');
  $('dismiss').hidden=$('refresh').hidden=true;
}
