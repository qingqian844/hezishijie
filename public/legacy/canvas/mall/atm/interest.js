// 银行取息和存取款共用现有 ATM 的在场、会话和余额核验。浏览与原单查询不办理交易。
(function(root){
 'use strict';
 const limit=1_000_000_000,unit=86_400_000_000,path='/api/bank/interest';
 const nat=n=>Number.isSafeInteger(n)&&n>=0,cash=n=>nat(n)&&n<=limit;
 const stamp=n=>nat(n)&&n<=8640000000000000-28800000;
 const station=n=>nat(n)&&n>0&&n<=120;
 const token=s=>typeof s==='string'&&/^[a-f0-9]{32}$/.test(s);
 const uuid=s=>typeof s==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(s);
 const time=n=>new Date(n+28800000).toISOString().slice(0,19).replace('T',' ');
 const same=(r,q)=>!!r&&!!q&&Object.keys(q).every(k=>r[k]===q[k]);
 const summary=b=>({action:b.action,amount:b.amount,server:b.server,version:b.version,requestId:b.requestId});
 const validSummary=b=>!!b&&['claim','start'].includes(b.action)&&cash(b.amount)&&b.amount>0&&
  station(b.server)&&nat(b.version)&&uuid(b.requestId);
 const title=r=>r.action==='claim'?'取息':'旧款起息';
 function nonce(){
  if(root.crypto?.randomUUID)return root.crypto.randomUUID();
  const bytes=root.crypto.getRandomValues(new Uint8Array(16));
  bytes[6]=(bytes[6]&15)|64;bytes[8]=(bytes[8]&63)|128;
  return Array.from(bytes,(n,i)=>([4,6,8,10].includes(i)?'-':'')+n.toString(16).padStart(2,'0')).join('');
 }
 function record(r,v){
  if(!validSummary(r)||r.owner!==v.account||r.scene!=='bank'||!token(r.ticket)||r.confirmed!==true||
     !stamp(r.at)||r.at>v.now||r.version>=v.version||!cash(r.balance)||!cash(r.before)||!cash(r.after)||
     !cash(r.earningBefore)||r.earningBefore>r.balance||!nat(r.wholeBefore)||!nat(r.wholeAfter)||
     !nat(r.remainder)||r.remainder>=unit)return false;
  return r.action==='start'?
   r.earningAfter===r.balance&&r.earningBefore+r.amount===r.balance&&r.before===r.after&&r.wholeBefore===r.wholeAfter:
   r.earningAfter===r.earningBefore&&r.after===r.before+r.amount&&r.wholeBefore-r.amount===r.wholeAfter;
 }
 function verify(data,t,b,saved,quote){
  const {profile:p,interest:v,receipt:r,replayed}=data||{};
  if(!p||p.visitOwner||p.visitTeamId!=null||!v||v.account!==t.context.account||p.account!==v.account||
    v.scene!=='bank'||p.scene!=='bank'||v.server!==p.server||!station(v.server)||String(v.server)!==t.context.server||
    !stamp(v.now)||!nat(v.version)||!token(v.ticket)||v.unit!==unit||!cash(v.coins)||!cash(v.balance)||
    v.coins!==p.coins||v.balance!==p.bankCoins||!cash(v.earning)||!cash(v.legacy)||v.balance!==v.earning+v.legacy||
    !nat(v.whole)||!nat(v.remainder)||v.remainder>=unit||v.claimable!==Math.min(v.whole,limit-v.coins)||
    v.nextAt!==(v.earning?v.now+Math.ceil((unit-v.remainder)/v.earning):null)||
    v.latest!==null&&!record(v.latest,v))return false;
  if(v.latest?.version===v.version-1){
   const l=v.latest;
   if(l.balance!==v.balance||l.earningAfter!==v.earning||!project(l.at,l.earningAfter,l.wholeAfter,l.remainder,v.now,v.whole,v.remainder))return false;
  }
  if(!b)return r===undefined&&replayed===undefined;
  if(!record(r,v)||!v.latest||typeof replayed!=='boolean'||v.latest.version<r.version||
    v.latest.version===r.version&&!same(v.latest,r)||!same(r,saved))return false;
  if(b.action==='check')return replayed&&r.requestId===b.requestId;
  if(!same(r,b))return false;
  if(replayed)return true;
  return r.version+1===v.version&&v.now===r.at&&v.ticket!==r.ticket&&v.coins===r.after&&
   v.whole===r.wholeAfter&&v.remainder===r.remainder&&r.before===quote.coins&&r.balance===quote.balance&&
   r.earningBefore===quote.earning&&p.revision>=t.profile.revision+(r.action==='claim'?1:0)&&
   project(quote.now,quote.earning,quote.whole,quote.remainder,r.at,r.wholeBefore,r.remainder);
 }
 // The quoted integer is fixed. The remainder can cross a boundary during confirmation.
 function project(at,earning,whole,fraction,end,total,remainder){
  if(at>end)return false;
  const sum=BigInt(fraction)+BigInt(earning)*BigInt(end-at),base=BigInt(unit);
  return BigInt(whole)+sum/base===BigInt(total)&&Number(sum%base)===remainder;
 }
 const errors={
  STALE:'余额或本次报价已变，请刷新后重新确认。',FULL:'随身已满。利息会保留，存入部分盒币后再来。',
  STARTED:'旧存款已开始计息，请刷新核对。',EMPTY:'还没有可取的整币，请刷新核对。',
  CLOCK:'银行时钟尚未同步，请稍后核对。',LIMIT:'已到累计上限，请先核对存款。',PAUSE:'银行更新中，请稍后核对。',
  ROOM:'银行场景尚未同步，请重新打开 ATM。',PLACE:'请到巴拉布城东银行。',OWNER:'请回到办理时的盒号。',
  MISSING:'暂未查到这笔操作，没有重办。刷新核对余额和最近回单后再决定。',CONFLICT:'单号与回单不符，请先核对。'
 };
 function node(tag,cls,text){
  const n=document.createElement(tag);if(cls)n.className=cls;if(text!=null)n.textContent=text;return n;
 }
 function duration(ms){
  const seconds=Math.ceil(ms/1000),days=Math.floor(seconds/86400);
  const pair=n=>String(n).padStart(2,'0');
  return (days?days+' 天 ':'')+pair(Math.floor(seconds%86400/3600))+':'+pair(Math.floor(seconds%3600/60))+':'+pair(seconds%60);
 }
 root.BoxAtmInterest=function(atm){
  const key=document.getElementById('interestKey'),desk=document.getElementById('interestDesk');
  const panel=document.getElementById('panel');
  if(!key||!desk||!panel)return null;
  let active=false,ended=false,anchor='',cache='',held=null,view=null,revision=0;
  let preview='',message='',shown=null,bad=false,loading=false,signal=null,clock=0,receivedAt=0;
  const alive=()=>!ended&&active&&atm.scope()?.context.key===anchor;
  function remember(body){
   held=body;
   // Store only enough to match the returned transaction. Never retain a ticket or player profile.
   try{
    if(body)root.sessionStorage.setItem(cache,JSON.stringify(summary(body)));
    else root.sessionStorage.removeItem(cache);
   }catch{/* Current-frame check and server-side latest still work without web storage. */}
  }
  function restore(){
   if(held)return;
   try{
    const saved=JSON.parse(root.sessionStorage.getItem(cache)||'null');
    if(validSummary(saved))held=summary(saved);
   }catch{}
  }
  function stopTime(){if(clock)root.clearTimeout(clock);clock=0;}
  function sync(){
   if(ended)return;
   const ticket=atm.scope();
   key.hidden=!ticket;
   if(!ticket){if(active)close();return;}
   if(!active){
    cache='hezi:bank:interest:'+ticket.context.account;
    restore();
    key.textContent=held?'核对计息单':'存款计息';
    key.setAttribute('aria-label',key.textContent);
    key.title=held?'有一笔计息单待核对':'本机每日千分之一，新存款到账即起息';
    return;
   }
   if(!loading&&view){
    const p=ticket.profile;
    if(p.revision>revision||p.coins!==view.coins||p.bankCoins!==view.balance){
     view=null;preview='';shown=null;bad=true;message='资料已更新，请刷新核对余额。';draw();
    }
   }
  }
  function close(){
   active=false;stopTime();signal?.abort();signal=null;
   desk.hidden=true;desk.replaceChildren();panel.hidden=false;
   view=null;preview='';message='';shown=null;bad=false;loading=false;
  }
  function destroy(){if(ended)return;ended=true;key.hidden=true;close();}
  function back(){
   if(!alive()||loading)return;
   if(preview){preview='';draw();return;}
   close();sync();key.focus?.();
  }
  function button(box,label,fn,style='',disabled=false){
   const b=node('button',style,label);b.type='button';b.disabled=disabled;
   b.onclick=()=>{if(!b.disabled&&desk.contains(b)&&alive()&&(!loading||fn===atm.quit))fn();};
   box.append(b);return b;
  }
  function begin(action){
   if(preview||held||loading||!view||!alive()||!(action==='start'?view.legacy:view.claimable))return;
   preview=action;message='';shown=null;bad=false;draw();
  }
  function commit(){
   if(!preview||held||loading||!view||!alive())return;
   const action=preview,amount=action==='start'?view.legacy:view.claimable;
   let requestId;
   try{requestId=nonce();}catch{}
   if(!uuid(requestId)){bad=true;message='无法生成本次单号，没有提交。';preview='';draw();return;}
   const body={owner:view.account,scene:'bank',server:view.server,version:view.version,ticket:view.ticket,
    action,amount,requestId,confirmed:true};
   remember(body);
   load(body);
  }
  function check(){
   const ticket=atm.scope();if(!ticket||!held||!alive())return;
   load({action:'check',owner:ticket.context.account,requestId:held.requestId});
  }
  async function load(body){
   const ticket=atm.scope();if(!ticket||!alive()||loading)return;
   const quote=view,isCheck=body?.action==='check';
   loading=true;preview='';bad=false;shown=null;
   message=isCheck?'正在查原单，不会重复办理。':body?'正在核对这笔操作…':'正在读取银行存单…';
   const controller=new AbortController();signal=controller;draw();
   try{
    const data=await root.BoxAPI.request(path+(body?'/action':''),{
     ...(body?{method:'POST',body}:{}),adoptProfile:false,signal:controller.signal});
    if(!alive()||controller!==signal)return;
    if(!atm.valid(ticket,data?.profile)||!verify(data,ticket,body,held,quote)||!atm.apply(ticket,data.profile))throw Error();
    if(!alive()||controller!==signal)return;
    view=data.interest;revision=data.profile.revision;receivedAt=root.performance.now();
    if(body){
     remember(null);shown=data.receipt;
     message=data.replayed?'已核对原单。下方余额为当前值。':shown.action==='claim'?
      '实收 '+shown.amount+' 盒币。新增整币与零头留在存单。':'已为旧存款开始计息，随身和存款余额不变。';
    }else message='';
   }catch(error){
    if(!alive()||controller!==signal)return;
    view=null;bad=true;
    const code=String(error?.code||'').replace(/^BANK_INTEREST_/,'');
    if(isCheck&&error?.status===409&&code==='MISSING')remember(null);
    if(body&&!isCheck&&[400,409].includes(error?.status)&&
       ['FORM','STALE','ROOM','PLACE','OWNER','FULL','STARTED','EMPTY','CLOCK','LIMIT'].includes(code))remember(null);
    message=errors[code]||(error?.status===401?'登录已过期，请重新登录后核对。':
     held?'没有收到完整回单，请核对原单。':'暂时无法核对存单，请稍后刷新。');
   }finally{
    if(active&&signal===controller){
     loading=false;signal=null;
     if(alive())draw();else close();
    }
   }
  }
  key.onclick=()=>{
   const ticket=atm.scope();if(!ticket||active||ended||key.hidden)return;
   anchor=ticket.context.key;active=true;panel.hidden=true;desk.hidden=false;
   load();
  };
  function meter(box,v){
   const strip=node('p','bi-clock'),gauge=node('progress');gauge.max=unit;
   gauge.setAttribute('aria-label','距离下一枚利息的预计进度');
   const update=()=>{
    stopTime();if(!alive()){sync();return;}if(v!==view)return;
    const elapsed=Math.max(0,Math.floor(root.performance.now()-receivedAt));
    const ms=v.nextAt-v.now-elapsed;
    gauge.value=v.earning&&ms<=0?unit:v.remainder+elapsed*v.earning;
    const ratio=Math.floor(gauge.value*1000/unit)/10;
    strip.textContent=!v.earning?
     (v.remainder?'暂未计时，上次累积的 '+ratio+'% 已保留。':'没有计息本金。新存款成功后自动起息。'):
     ms>0?'距下一枚约 '+duration(ms)+'　·　已积 '+ratio+'%':
     preview?'确认金额不变。新利息保留，可稍后刷新。':'已到预计时间，请刷新核对新利息。';
    if(v.earning&&ms>0)clock=root.setTimeout(update,Math.min(ms,1000));
   };
   box.append(gauge,strip);update();
  }
  function balance(box,v){
   const lcd=node('section','bi-lcd');
   for(const [label,n] of [['随身盒币',v.coins],['银行存款',v.balance],['计息本金',v.earning],['尚未起息',v.legacy]]){
    const cell=node('p');cell.append(node('span','',label),node('b','',n));lcd.append(cell);
   }
   const bank=node('div','bi-accrued'),main=node('div','bi-sum'),aim=node('div','bi-meter');
   main.append(node('span','','待领利息 · 盒币'),node('strong','',v.whole));
   aim.append(node('p','','截至北京时间 '+time(v.now)));
   meter(aim,v);bank.append(main,aim);box.append(lcd,bank);
  }
  function receipt(box,r,heading){
   const log=node('article','bi-record');
   log.append(node('b','',heading+' · '+title(r)+' '+r.amount+' 盒币'),
    node('span','','第 '+r.server+' 站　'+time(r.at)),
    node('p','',r.action==='claim'?'随身 '+r.before+' → '+r.after+'　待领 '+r.wholeBefore+' → '+r.wholeAfter:
     '计息本金 '+r.earningBefore+' → '+r.earningAfter+'　银行存款 '+r.balance));
   box.append(log);
  }
  function draw(){
   stopTime();desk.replaceChildren();
   const v=view,head=node('header'),info=node('main'),bottom=node('footer'),controls=node('nav');
   const h=node('h1','','存款计息');h.id='interestTitle';
   head.append(node('b','bi-brand','摩根银行'),h);
   button(head,'关闭 ATM',atm.quit,'bi-quit');
   const notice=node('p','bi-notice'+(bad?' bad':''),message);
   notice.setAttribute('role','status');
   desk.append(head,info,notice,controls,bottom);
   bottom.append(node('p','','本机单利 · 每天千分之一。存 1000 盒币满 24 小时得 1 盒币，离线也计，利息不滚入本金。'),
    node('p','','新存即计，旧款确认后起算。取款先扣未起息部分。整币手领，随身上限 10 亿，余数保留。'));
   if(loading){info.append(node('h2','bi-loading',message));notice.textContent='';return;}
   if(v)balance(info,v);
   if(held){
    const pending=node('article','bi-pending');
    pending.append(node('b','','待核对 · '+title(held)+' '+held.amount+' 盒币　原站 '+held.server),
      node('p','','单号 '+held.requestId));
    info.append(pending);if(!message)notice.textContent='有一笔操作未确认。查单只读原记录。';
    button(controls,'返回存取',back);button(controls,'核对原单',check,'bi-gold');return;
   }
   if(!v){
    info.append(node('h2','bi-loading','等待核对存单'));
    button(controls,'返回存取',back);button(controls,'刷新存单',()=>load(),'bi-gold');return;
   }
   if(preview){
    const start=preview==='start',n=start?v.legacy:v.claimable,question=node('article','bi-confirm');
    question.append(node('h2','',start?'让 '+n+' 盒币旧存款开始计息？':'领取 '+n+' 盒币利息？'),
      node('p','',start?'计息本金 '+v.earning+' → '+v.balance+'。存款总额不变。':
       '随身 '+v.coins+' → '+(v.coins+n)+'，银行存款 '+v.balance+' 不变。'));
    info.append(question);
    notice.textContent=start?'从本次确认成功时起算，过去的时间不补计。':'只领本次报价。等待中新增的利息与未领部分都保留。';
    controls.className='bi-review';
    button(controls,'再想想',back,'bi-cancel');
    button(controls,start?'确认起息':'确认取息',commit,'bi-gold');return;
   }
   if(shown||v.latest)receipt(info,shown||v.latest,shown?'本次回单':'最近回单');
   else info.append(node('p','bi-note',v.legacy?'这笔旧存款尚需手动起息，查看存单不会开始计时。':
     '还没有起息或取息回单。存取款仍使用原 ATM 键盘。'));
   if(!message)notice.textContent=v.whole&&!v.claimable?'随身已满，待领利息会保留。可以先存入一些盒币。':
    v.claimable<v.whole?'随身只能再放 '+v.claimable+' 盒币，剩余利息留在存单。':
    v.legacy?'旧款未确认的部分不计息。新存款另行计时。':
    v.claimable?'本次可领 '+v.claimable+' 盒币，点「取息」核对金额。':'满 1 盒币后可手动取息。';
   button(controls,'返回存取',back);button(controls,'刷新存单',()=>load());
   if(v.legacy)button(controls,'旧款起息',()=>begin('start'),'bi-start');
   button(controls,'取息',()=>begin('claim'),'bi-gold',!v.claimable);
  }
  return {sync,back,destroy,get active(){return active;}};
 };
})(window);
