// 随心卡。预览不发请求。付款答复不明时只查原单号，不重做购买。
(function(root){
 'use strict';
 const {eq,slip,route,roll,uint}=root.BoxCastleCore;
 const payment=['owner','requestId','paymentId','currency','price','balanceBefore','balanceAfter',
  'walletRevisionBefore','walletRevisionAfter','at'];
 const order=id=>typeof id==='string'&&/^(?:[a-f0-9]{32}|[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12})$/.test(id);
 const wallet=w=>!!w&&uint(w.balance)&&w.balance<=1e9&&uint(w.revision)&&uint(w.mallPoints);
 const same=(a,b)=>eq(a,b,slip)&&eq(a.payment,b.payment,payment);
 const operation=q=>q==='useCastleCard'||q==='checkCastleCard';
 const distance=d=>uint(d)&&d>0&&d<=6;
 function paid(r,owner,now){
  const p=r?.payment;
  return r?.source==='card'&&roll(r,now)&&r.cost===0&&r.before===r.after&&order(r.requestId)&&
   p?.owner===owner&&p.requestId===r.requestId&&order(p.paymentId)&&p.currency==='crystals'&&
   p.price===19&&uint(p.balanceBefore)&&p.balanceBefore<=1e9&&uint(p.balanceAfter)&&p.balanceAfter+19===p.balanceBefore&&
   uint(p.walletRevisionBefore)&&uint(p.walletRevisionAfter)&&p.walletRevisionBefore+1===p.walletRevisionAfter&&
   uint(p.at)&&p.at>=r.at&&p.at<=now;
 }
 function tally(c,k,now){
  const r=c.cardLast,l=c.last;
  if(!uint(c.cards)||c.cards>c.rolls||c.cardPrice!==19||c.available+(c.rolls-c.cards)*6!==c.earned)return false;
  if(!c.cards)return r===null&&l?.source!=='card';
  if(!paid(r,k.account,now)||r.battle!==null||r.roll<c.cards||r.roll>c.rolls||r.steps>c.steps)return false;
  return l?.source==='card'?same(l,r):r.roll<c.rolls&&l?.source==='keys'&&r.steps<=l.previous;
 }
 function quote(q,owner){
  return !!q&&order(q.requestId)&&q.owner===owner&&q.scene==='1'&&uint(q.server)&&q.server>0&&q.server<=120&&
   uint(q.steps)&&uint(q.rolls)&&q.steps>=q.rolls&&q.steps<=6*q.rolls&&distance(q.distance)&&q.price===19&&
   q.currency==='crystals'&&uint(q.walletRevision)&&uint(q.balance)&&q.balance>=19&&q.balance<=1e9;
 }
 function confirmed(r,q,now){
  return paid(r,q.owner,now)&&r.battle===null&&r.requestId===q.requestId&&r.server===q.server&&r.scene===q.scene&&
   r.roll===q.rolls+1&&r.previous===q.steps&&r.die===q.distance&&
   r.payment.balanceBefore===q.balance&&r.payment.walletRevisionBefore===q.walletRevision;
 }
 function matches(data,q,before,w,saved){
  const k=data?.kunta,c=k?.castle,a=before?.castle,r=data?.castleRoll,z=data?.boxCrystals;
  if(!c||!a||!wallet(z)||!quote(saved,k.account)||k.account!==q.owner||q.owner!==before.account||
     q.requestId!==saved.requestId||k.revision<before.revision)return false;
  if(q.action==='checkCastleCard'){
   if(data.replayed!==true||Object.keys(q).length!==3)return false;
   if(r===null)return c.cardLast?.requestId!==q.requestId;
   return confirmed(r,saved,data.serverTime)&&c.cardLast?.roll>=r.roll&&
    (c.cardLast.roll>r.roll||same(c.cardLast,r))&&z.revision>=r.payment.walletRevisionAfter&&
    (z.revision!==r.payment.walletRevisionAfter||z.balance===r.payment.balanceAfter);
  }
  return q.action==='useCastleCard'&&data.replayed===false&&quote(q,k.account)&&q.confirmed===true&&
   q.expectedRevision===before.revision&&k.revision===before.revision+1&&q.rolls===a.rolls&&q.steps===a.steps&&
   wallet(w)&&w.balance===q.balance&&w.revision===q.walletRevision&&confirmed(r,saved,data.serverTime)&&
   same(c.last,r)&&same(c.cardLast,r)&&c.last.battle===null&&a.cards+1===c.cards&&
   !a.pending&&a.available===c.available&&r.before===a.available&&a.earned===c.earned&&a.wins===c.wins&&
   a.maskOwned===c.maskOwned&&a.misses===c.misses&&a.kingMisses===c.kingMisses&&
   z.revision===r.payment.walletRevisionAfter&&z.balance===r.payment.balanceAfter&&z.mallPoints===w.mallPoints&&
   data.growth?.kind==='castle'&&data.growth.id==='castle:'+r.roll&&data.growth.xpAdded===r.xpAdded&&
   k.totalXp===before.totalXp+r.xpAdded;
 }
 const place=r=>r.position?'第 '+r.position+' 格':'起点';
 const label=kind=>kind==='king'?'面具格 · 遇幽灵王':kind==='prize'?'宝箱格 · 可能得经验':'空地 · 没有奖励';
 function create({get,change,setView,render,refresh,blocked,submit,live,el}){
  let w=null,d=1,saved=null,bill=null;
  const id=()=> 'box:ghost-card:'+get().owner;
  const choose=()=>get().view==='cardPick'||get().view==='cardPay';
  function stored(){
   try{const x=JSON.parse(root.sessionStorage.getItem(id()));if(quote(x,get().owner))return x;}catch{}
  }
  function clear(){
   if(saved?.requestId===stored()?.requestId)try{root.sessionStorage.removeItem(id());}catch{}
   saved=null;
  }
  function remember(q){
   if(q.action!=='useCastleCard')return;
   const {owner,requestId,scene,server,steps,rolls,distance,price,currency,balance,walletRevision}=q;
   saved={owner,requestId,scene,server,steps,rolls,distance,price,currency,balance,walletRevision};
   try{root.sessionStorage.setItem(id(),JSON.stringify(saved));}catch{}
  }
  function read(result){
   w=wallet(result?.boxCrystals)?result.boxCrystals:null;
   const {fromCastle,k,view}=get();
   if(!fromCastle||!k?.castle||k.expedition?.status==='active')return;
   saved=saved||stored();
   if(saved)setView('cardCheck');
   else if(choose()||view==='cardCheck')setView('route');
  }
  function verify(result,q){
   return matches(result,q,get().k,w,saved);
  }
  function receive(result,q){
   w=wallet(result.boxCrystals)?result.boxCrystals:null;
   if(!operation(q.action))return;
   bill=result.castleRoll;clear();
   if(get().k?.expedition?.status!=='active')setView('cardSlip');
  }
  function rejected(q,e){
   if(!operation(q?.action))return false;
   if(q.action==='useCastleCard'&&e.status>=400&&e.status<500)clear();
   setView(saved?'cardCheck':'route');return true;
  }
  function marker(c){return choose()?(c.steps+d)%route.length:null;}
  function show({sheet,act,add,h,txt,status,line,c,action,backBtn}){
   const {owner,server,scene,view,k}=get();
   const left=wallet(w)?w.balance+' 盒晶':'等待余额';
   if(!['cardPick','cardPay','cardCheck','cardSlip'].includes(view))return false;
   sheet.classList.add('gcCard');
   if(view==='cardCheck'&&saved){
    const original=saved;
    add(h('随心卡待核对'),txt('第 '+original.server+' 站　·　前进 '+original.distance+' 格'),
     txt('原报价 '+original.balance+' → '+(original.balance-19)+' 盒晶','gcCount'),
     txt('暂未收到完整回执。只查询这笔原单，不重复购买。','gcNote'),
     act('核对原单',()=>{
      if(!live()||blocked()||saved!==original||owner!==original.owner)return;
      submit({action:'checkCastleCard',owner,requestId:original.requestId});
     },'gcGo'));
    return true;
   }
   if(view==='cardSlip'){
    const r=bill;
    if(r){
     add(h('随心卡已核对'),txt('第 '+r.server+' 站 · 第 '+r.roll+' 次移动'),
      txt('前进 '+r.die+' 格至'+place(r)+'，'+label(r.square)),
      txt(r.payment.balanceBefore+' → '+r.payment.balanceAfter+' 盒晶','gcCount'),
      txt('本单钥匙 '+r.before+' → '+r.after+' 把'));
    }else add(h('未查到这笔卡单'),txt('这次查询没有扣款。请核对当前步数和余额，再决定是否购买。'));
    add(status('现处第 '+server+' 站　·　余额 '+left),backBtn());return true;
   }
   if(!choose()||!wallet(w)||scene!=='1'||c.pending)return false;
   const position=marker(c),square=route[position],go=()=>change('cardPick');
   const enough=w.balance>=19;
   const steps=el('nav','gcSteps');
   steps.setAttribute('aria-label','选择随心卡步数');
   for(let n=1;n<=6;n++){
    const b=act(String(n),()=>{d=n;render();sheet.ownerDocument?.querySelectorAll?.('.gcSteps button')[n-1]?.focus?.({preventScroll:true});},'gcNumber');
    b.setAttribute('aria-label','走 '+n+' 步');b.setAttribute('aria-pressed',String(n===d));steps.append(b);
   }
   add(h(view==='cardPay'?'确认使用随心卡':'随心卡 · 19 盒晶'));
   if(view==='cardPick')add(steps);
   add(txt('第 '+server+' 站　·　前进 '+d+' 格至'+place({position})),txt(label(square),'gcLanding'),
    txt(enough?w.balance+' → '+(w.balance-19)+' 盒晶':'还差 '+(19-w.balance)+' 盒晶','gcCount'),
    txt('古堡钥匙 '+c.available+' 把保持不变。购入即用，不能囤积。','gcNote'));
   const quoteAt={owner,rolls:c.rolls,steps:c.steps,distance:d,currency:'crystals',price:19,balance:w.balance,walletRevision:w.revision};
   const send=()=>{
    if(!live()||blocked()||saved||stored()||!enough||get().view!=='cardPay'||get().k!==k||d!==quoteAt.distance||
     get().server!==server||get().owner!==owner||w.revision!==quoteAt.walletRevision)return;
    action('useCastleCard',quoteAt);
   };
   add(view==='cardPay'?line(act('重新选步',go),act('支付 19 盒晶',send,'gcGo',!enough)):
    line(backBtn(),act('看确认单',()=>change('cardPay'),'gcGo',!enough)));
   if(view==='cardPay')sheet.querySelector('button')?.focus?.({preventScroll:true});
   else add(status('现有 '+left+'　·　本机不另扣钥匙'));
   return true;
  }
  function offer(act,place,c){
   if(!place||c.pending)return null;
   return act(wallet(w)?'随心卡 · 19 盒晶':'重新读取余额',()=>{
    if(stored()||!wallet(w))return refresh();
    d=1;change('cardPick');
   },'gcBtn gcCardLink');
  }
  return {read,remember,verify,rejected,receive,marker,show,offer};
 }
 root.BoxCastleCards=Object.freeze({create,tally,paid,matches,operation});
})(window);
