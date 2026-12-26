// 周薪单按北京时间的周四至下周三显示。所有数字以存档里的结算结果为准。
(function(root){
'use strict';
const path='/api/tuitui/theme-pay/action';
const nat=n=>Number.isSafeInteger(n)&&n>=0;
const week=n=>nat(n)&&n%7===0;
const key=s=>typeof s==='string'&&/^(?:[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}|[a-f0-9]{32})$/.test(s);
const channel=m=>m&&key(m.id)&&nat(m.revision)&&nat(m.number)&&m.number>0&&
 (m.title===null||typeof m.title==='string'&&/^[\p{Script=Han}a-zA-Z]{2,12}$/u.test(m.title));
const ordered=(v,w)=>w===null||week(w)&&w>=v.oldest&&w<v.current;
function validPay(d,b){
 const v=d?.pay,m=v?.channel,r=v?.receipt;
 if(!v||v.account!==b.owner||v.scene!==b.scene||v.server!==b.server||!nat(v.day)||!nat(v.coins)||v.coins>1e9||
   !week(v.week)||!week(v.oldest)||!week(v.current)||v.current!==Math.floor(v.day/7)*7||
   v.week<v.oldest||v.week>v.current||v.week!==(b.week??v.current)||!ordered(v,v.recent)||!ordered(v,v.ready)||
   v.ready!==null&&v.ready===v.recent||v.amount!==3000||v.goal!==35||m!==null&&!channel(m)||
   !Array.isArray(v.counts)||v.counts.length!==7||!v.counts.every((n,i)=>nat(n)&&(v.week+i<=v.day||n===0))||
   !nat(v.total)||v.total!==v.counts.reduce((a,x)=>a+x,0)||!m&&v.total)return false;
 const status=r?'claimed':v.week===v.current?'current':v.total>=v.goal?'ready':'short';
 if(v.status!==status||v.ready===v.week&&status!=='ready'||status==='ready'&&(v.ready===null||v.ready<v.week)||
   v.recent===v.week&&!r)return false;
 if(r!==null&&(!r||!m||!key(r.requestId)||!nat(r.version)||r.version!==m.revision||!nat(r.revision)||
   r.channel!==m.id||r.number!==m.number||!nat(r.at)||!nat(r.server)||r.server<1||!r.scene||typeof r.scene!=='string'||
   v.recent===null||v.week>v.recent||r.week!==v.week||r.total!==v.total||v.total<v.goal||
   !Array.isArray(r.counts)||r.counts.length!==7||!r.counts.every((n,i)=>n===v.counts[i])||
   !nat(r.before)||r.after!==r.before+v.amount||r.after>1e9))return false;
 if(b.action==='read')return !d.profile&&d.replayed===undefined;
 const p=d.profile;
 return !!r&&r.requestId===b.requestId&&r.channel===b.channel&&r.version===b.revision&&r.server===b.server&&
   r.scene===b.scene&&p?.account===b.owner&&p.scene===b.scene&&p.server===b.server&&p.coins===v.coins&&
   nat(p.revision)&&typeof d.replayed==='boolean'&&
   (d.replayed?p.revision>=r.revision:r.after===p.coins&&p.revision===r.revision);
}
const date=day=>{
 const d=new Date(day*86400000);
 return (d.getUTCMonth()+1)+' 月 '+d.getUTCDate()+' 日';
};
const period=v=>date(v.week)+' 至 '+date(v.week+6);
function create({page,notice,profile,nonce,request,make,button,valid,back}){
 const {account,scene,server}=profile();
 let active=true,serial=0,busy=false,v=null,pending=null;
 const here=()=>active&&valid()&&profile()?.account===account&&profile()?.server===server&&profile()?.scene===scene;
 const close=()=>{active=false;serial++;pending=v=null;};
 const exit=()=>{close();back();};
 const row=(cls,...kids)=>{const el=make('div',cls);el.append(...kids);return el;};
 const p=(s,c='atNote')=>make('p',c,s);
 const btn=(key,label,fn,on=false)=>{
  const born=serial;
  const item=button(label,()=>{if(here()&&!busy&&born===serial)fn();},on?'primary':'');
  item.id='pay-'+key;return item;
 };
 const read=(week=null)=>send({action:'read',week});
 const latest=()=>read();
 function jump(k){
  const week=v?.[k];
  if(week!=null){read(week);return;}
  send({action:'read',week:null},()=>{
   if(v[k]!==null){read(v[k]);return;}
   draw(k==='ready'?'还没有待领取的周薪。':'还没有领取记录。');
  });
 }
 function screen(tab,title,sub,msg='',lock=false){
  serial++;
  const rail=make('nav','atRail thRail'),sheet=make('section','atSheet thSheet');
  rail.append(row('atLogo',make('i','payCoin','盒'),make('b','','主题周薪'),make('span','','发推推领盒币')));
  for(const [k,s,fn] of [['current','本周进度',latest],['ready','待领取',()=>jump('ready')],
    ['claimed','最近回单',()=>jump('recent')],['rules','怎么算',rules],['back','回报名页',exit]]){
   const el=btn(k,s,fn,k===tab);el.setAttribute('aria-pressed',String(k===tab));
   el.disabled=lock&&k!=='back';rail.append(el);
  }
  const area=row('atMain'),foot=row('atFoot');
  sheet.append(make('h3','',title),p(sub,'atSubtitle'),area,foot);
  page.replaceChildren(row('atHouse thDesk payDesk',rail,sheet));notice.textContent=msg;
  return {area,foot};
 }
 function rules(){
  const {area,foot}=screen('rules','主题周薪怎么算？','十佳主题推推评选　2013 年 1 月 17 日至 2 月 17 日');
  area.append(p('原活动要求平均每天至少发 5 条相关推推，主盒号每周可得 3,000 盒币。'),
   p('本机按北京时间周四到周三合计。一个主题号满 35 条公开稿，下周四起可领。每天的数量可以互补。','thTip'),
   p('按原投稿日计数，转发不加条数。领取前撤稿要减去。停办保留已达标周薪，每周只发一份。'));
  foot.append(btn('show','看本周进度',latest,true));
 }
 function calendar(){
  const line=row('payWeek');
  v.counts.forEach((n,i)=>{
   const d=v.week+i,late=d>v.day;
   const el=row('payDay'+(late?' payFuture':d===v.day?' payToday':n>=5?' payDone':''),
    make('small','','周'+'四五六日一二三'[i]),make('b','',late?'—':String(n)),make('span','',d===v.day?'今天':'条'));
   el.setAttribute('aria-label',date(d)+(late?' 还没到':' 已发布 '+n+' 条'));
   line.append(el);
  });
  return line;
 }
 function draw(msg=''){
  const m=v.channel,r=v.receipt,amount=v.amount.toLocaleString('en-US');
  const name=m?(m.title||'已停办')+' · '+m.number+' 号':'尚无参赛主题号';
  const {area,foot}=screen(v.status,r?'周薪回单':v.status==='ready'?'可领周薪':v.status==='short'?'往期记录':'本周发稿进度',
   name+'　'+period(v),msg);
  const summary=(r?'结算时':m&&!m.title?'停办时':'已公开')+' '+v.total+' / '+v.goal+' 条';
  area.append(calendar(),p(summary+'　'+(r?'已领 ':v.status==='short'?'未达标':'周薪 ')+
   (v.status==='short'?'':amount+' 盒币'),'atCall'));
  if(r)area.append(p('领取前 '+r.before+'　领取后 '+r.after+'　当前 '+v.coins+' 盒币','payBalance'));
  else if(v.status==='ready')area.append(p('满 35 条，点「去领取」核对主盒号的余额。','atTip'));
  else if(v.status==='short')area.append(p('只计当周投稿、审阅通过且没有撤回的推推。','atTip'));
  else area.append(p(!m?'报名后用主题号发布推推。':
    v.total<v.goal?'还差 '+(v.goal-v.total)+' 条。周四到周三合计，每天可以多发或少发。':
    '已达标，等到 '+date(v.week+7)+' 起再领。','atTip'));
  if(v.week>v.oldest)foot.append(btn('prev','上一周',()=>read(v.week-7)));
  if(v.week<v.current)foot.append(btn('next','下一周',()=>read(v.week+7)));
  foot.append(btn('refresh','刷新',()=>read(v.week===v.current?null:v.week)));
  if(v.status==='ready')foot.append(btn('claim','去领取',confirm,true));
  else if(v.ready!==null)foot.append(btn('due','有周薪可领',()=>read(v.ready),true));
 }
 function confirm(){
  const {area,foot}=screen('ready','确认领取这份周薪？',period(v)+'　'+v.channel.number+' 号主题推推');
  area.append(p('共 '+v.total+' 条公开稿　周薪 3,000 盒币','atCall'),
    p('存入当前主盒号，现有 '+v.coins+' 盒币。','payBalance'),
    p('同一周只能领取一次。','atTip'));
  foot.append(btn('wait','稍后再领',()=>read(v.week)),btn('confirm','确认领 3,000 盒币',()=>{
   let requestId;
   try{requestId=nonce();}catch{notice.textContent='请重新打开周薪单。';return;}
   pending={action:'claim',week:v.week,channel:v.channel.id,revision:v.channel.revision,confirmed:true,requestId};
   send(pending);
  },true));
 }
 function trouble(error,claim){
  const code=error?.code||'';
  const known=String(code).startsWith('THEMEPAY_')||error?.status>=400&&error?.status<500;
  const retry=claim&&!known;
  if(!retry)pending=null;
  const hints={THEMEPAY_BALANCE:'请先给三千盒币留出余额。',THEMEPAY_PAID:'这周已领过，刷新查看原回单。',
   THEMEPAY_STALE:'稿件有变化，请刷新周薪单。',THEMEPAY_DUE:'请在整周结束且满三十五条后再领。',
   THEMEPAY_ROOM:'请回到当前角色所在的站台。',THEMEPAY_PAUSE:'正在更新，请稍后再试。'};
  const {area,foot}=screen('','核对周薪','请先确认领取记录。','',retry);
  area.append(p(hints[code]||(retry?'领取回信未确认，请先核对原单。':'暂时无法完成，请重读周薪单。'),'atCall'));
  if(retry)foot.append(btn('retry','核对原单',()=>send(pending),true));
  foot.append(btn('again','重新查看',()=>read(v?.week??null)));
 }
 async function send(fields,next){
  if(!here()||busy||!fields)return;
  const stamp=++serial,claim=fields===pending,body={owner:account,server,scene,...fields};
  busy=true;notice.textContent='';page.replaceChildren(p('正在查看周薪单…','ttWaiting'));
  try{
   const d=await request(path,{method:'POST',body,adoptProfile:false});
   if(!here()||stamp!==serial)return;
   if(!validPay(d,body))throw Error('周薪回单不完整');
   if(claim)root.BoxAPI.adopt(d.profile);
   if(!here()||stamp!==serial)return;
   v=d.pay;busy=false;pending=null;
   if(next)next();
   else draw(claim?(d.replayed?'已核对原单，没有重复发放。':'3,000 盒币已存入主盒号。'):'');
  }catch(error){
   if(!here()||stamp!==serial)return;
   busy=false;trouble(error,claim);
  }
 }
 return {open:latest,close};
}
root.BoxThemePay={create};
})(window);
