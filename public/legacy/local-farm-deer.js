(function(root){
 'use strict';
 if(root.createFarmDeer)return;
 const id='christmas-cabin',scene='christmas',dayMs=86400000,zone=8*3600000;
 const count=x=>Number.isSafeInteger(x)&&x>=0;
 const day=time=>Math.floor((time+zone)/dayMs);
 const date=time=>new Date(time+zone).toISOString().slice(5,16).replace('T',' ');
 const windowMatches=v=>{
  const d=new Date(v.day*dayMs),year=d.getUTCFullYear()-(d.getUTCMonth()===0?1:0);
  const first=Date.UTC(year,11,20)/dayMs,last=Date.UTC(year+1,0,9)/dayMs;
  return year>=2012&&v.day>=first&&v.day<=last?
   v.window?.season===year&&v.window.first===first&&v.window.last===last:v.window===null&&!v.claimed;
 };
 const lease=value=>value===null||count(value)&&value<=8640000000000000-zone;
 function entryRecord(r){
  return r?.action==='deerDays'&&r.supplyId===scene&&count(r.at)&&count(r.round)&&r.round>0&&
   count(r.quantity)&&r.quantity>0&&r.quantity<=360&&count(r.before)&&count(r.after)&&r.after===r.before-r.quantity&&
   lease(r.leaseUntil)&&(r.leaseUntil===null||r.leaseUntil>r.at)&&r.from===(r.leaseUntil??r.at)&&
   r.expiresAt===r.from+r.quantity*dayMs&&lease(r.expiresAt)&&r.expiresAt-r.at<=360*dayMs&&
   count(r.server)&&typeof r.requestId==='string'&&!!r.requestId;
 }
 root.createFarmDeer=function(ui){
  const {make,button}=ui,waiting=new Map(),key=()=>ui.actor+'@'+ui.server;
  let seed=null,ask=null,amount=1;
  const byId=v=>v===id?seed:undefined;
  function catalogue(row){
   seed=row?.id===id&&row.cropId===id&&row.name==='圣诞小屋'&&row.cabin===true&&row.exchangeOnly===true&&
    row.reconstructed===true&&row.level===1&&row.growthMs===180000&&row.yield===1&&row.xp===1&&
    row.seedPrice===undefined?row:null;
   return seed?[seed]:[];
  }
  function valid(f){
   const v=f?.deer;
   return !!seed&&count(v?.day)&&windowMatches(v)&&typeof v.claimed==='boolean'&&
    count(v.stock)&&v.stock===(f.seeds?.[id]??0)&&count(v.collected)&&count(v.available)&&v.maxDays===360&&
    v.available<=v.maxDays&&lease(v.leaseUntil)&&v.leaseUntil===(f.supplies?.leases?.[scene]??null)&&
    count(v.round)&&(v.round===1?v.last===null:entryRecord(v.last)&&v.round===v.last.round+1);
  }
  function verified(action,result,q){
   const {profile:p,farm:f,deer:r,replayed,serverTime:t}=result,v=f?.deer;
   if(!p||p.scene!=='farm'||p.visitOwner!==p.account||String(p.account)!==ui.actor||p.server!==ui.server||
      result.readOnly||typeof replayed!=='boolean'||!result.receiptId||!valid(f)||day(t)!==v.day||
      !r||q.confirmed!==true||r.action!==action||r.requestId!==q.requestId||result.requestId!==q.requestId||
      !count(r.at)||!replayed&&t!==r.at||q.server!==p.server||r.server!==p.server)return false;
   if(action==='deerSeed'){
    if(q.day!==r.day||day(r.at)!==r.day||r.cropId!==id||r.quantity!==1||!count(r.before)||
       !count(r.after)||r.after!==r.before+1||v.day===r.day&&!v.claimed||!replayed&&(v.day!==r.day||v.stock!==r.after))return false;
   }else if(!entryRecord(r)||q.quantity!==r.quantity||q.round!==r.round||q.leaseUntil!==r.leaseUntil||
      v.round<=r.round||v.round===r.round+1&&Object.keys(r).some(k=>v.last[k]!==r[k])||
      !replayed&&(v.round!==r.round+1||v.collected!==r.after||v.leaseUntil!==r.expiresAt))return false;
   waiting.delete(key());return true;
  }
  function harvest(result,crop,quantity){
   const r=result.cabins;
   if(crop!==id)return r===undefined;
   return !!r&&!!result.summer&&valid(result.farm)&&r.id===id&&r.quantity===quantity&&
    count(r.before)&&count(r.after)&&r.after===r.before+r.quantity&&(result.replayed||result.farm.deer.collected===r.after);
  }
  function entry(area){
   if(!ui.own()||!valid(ui.farm))return;
   const v=ui.farm.deer;
   if(!v.window&&!v.collected&&!v.stock&&!v.leaseUntil&&!ui.farm.plots?.some(p=>p.cropId===id)&&!waiting.has(key()))return;
   const b=button('farm-scene-feature farm-deer-entry','麋鹿的心愿',()=>{
    if(ui.area()===area&&ui.own()&&!ui.busy)ui.open();
   });
   b.disabled=ui.busy;b.append(make('i'),make('span','','麋鹿的心愿'));
   if(v.window&&!v.claimed)b.append(make('b','','领'));
   area.append(b);
  }
  function render(panel){
   panel.classList.add('farm-deer');
   const f=ui.farm,v=f?.deer;
   if(!ui.own()||!valid(f)){panel.append(make('p','','请回自己的农场重新打开。'));return;}
   const who=key(),pending=waiting.get(who);
   const live=()=>ui.current(panel)&&ui.own()&&!ui.busy&&key()===who&&ui.farm?.deer?.day===v.day&&
     ui.farm.deer.round===v.round&&ui.farm.deer.collected===v.collected&&ui.farm.deer.claimed===v.claimed;
   const max=Math.min(v.collected,v.available);
   amount=Math.max(1,Math.min(amount,max));
   if(ask&&(ask.who!==who||ask.day!==v.day||ask.round!==v.round||ask.leaseUntil!==v.leaseUntil||
      (ask.seed?v.claimed:amount!==ask.quantity)))ask=null;
   function control(label,cls,fn,disabled=false,text=label){
    const b=button(cls,label,()=>{if(!disabled&&live())fn();});
    b.textContent=text;b.disabled=disabled||ui.busy;return b;
   }
   function confirm(seed){
    ask={who,seed,day:v.day,round:v.round,quantity:amount,leaseUntil:v.leaseUntil};
    ui.paint();
   }
   function submit(){
    if(!ask)return;
    const requestId=ui.uuid();
    if(!requestId){ui.message('请重新打开麋鹿的心愿。',true);return;}
    const action=ask.seed?'deerSeed':'deerDays',body={requestId,server:ui.server,confirmed:true,...(ask.seed?
      {day:v.day}:{quantity:amount,leaseUntil:v.leaseUntil,round:v.round})};
    waiting.set(who,{action,body});ask=null;ui.act(action,body);
   }
   const off=!!pending||!!ask,planted=f.plots?.filter(p=>p.cropId===id).length||0;
   const belt=make('div','deer-belt');
   belt.append(make('b','','双诞嘉年华'),make('span','','12 月 20 日至次年 1 月 9 日领种'),make('strong','','收获小屋　'+v.collected+' 间'));
   const cards=make('div','deer-cards'),left=make('section','deer-seeds'),right=make('section','deer-days');
   left.append(make('h3','','一起种圣诞小屋'),make('div','deer-photo'),make('p','','种子 '+v.stock+' 颗　田里 '+planted+' 株'),
    control('领取圣诞小屋种子','deer-primary',()=>confirm(true),off||!v.window||v.claimed,
     !v.window?'本季领种已结束':v.claimed?'今天已领种':'免费领取 1 颗种子'),
    control('去种子仓库','deer-link',()=>ui.bag(id),off||!v.stock));
   right.append(make('h3','','欢乐圣诞农场'),make('div','deer-view'),
    make('p','deer-lease',v.leaseUntil?(f.supplies?.active===scene?'使用中':'已入仓')+' · '+date(v.leaseUntil)+' 到期':'兑换后可到背景仓库试用和换装'));
   const step=make('div','deer-step'),adjust=n=>{amount=n;ui.paint();};
   step.append(control('减少一间','',()=>adjust(amount-1),off||amount<=1,'−'),make('strong','',amount+' 间换 '+amount+' 天'),
    control('增加一间','',()=>adjust(amount+1),off||amount>=max,'＋'),control('全部兑换','deer-all',()=>adjust(max),off||amount>=max,'全部'));
   const actions=make('div','deer-actions');
   actions.append(control('兑换欢乐圣诞农场','deer-primary',()=>confirm(false),off||!max,
    !v.collected?'请先收获小屋':!v.available?'已达期限上限':'兑换背景'),
    control('去背景仓库','deer-link',ui.scenery,off||!v.leaseUntil));
   right.append(step,actions);cards.append(left,right);
   const footer=make('div','deer-prompt');
   if(pending){
    footer.append(make('span','',ui.busy?'正在核对，请稍候…':'结果还没核实，请按原记录重试。'),
     control('核对原收据','deer-primary',()=>ui.act(pending.action,pending.body)));
   }else if(ask){
    footer.append(make('strong','',ask.seed?'今天免费领取一颗圣诞小屋种子吗？':
      '用 '+amount+' 间小屋'+(v.leaseUntil?'从原期限续':'从现在起换')+' '+amount+' 天背景吗？'),
     control('再想想','deer-cancel',()=>{ask=null;ui.paint();}),control('确定','deer-primary',submit));
   }else{
    const note=v.last?'上次用 '+v.last.quantity+' 间小屋换了 '+v.last.quantity+' 天。':
     '播种、照料、收获后再找我换背景。';
    footer.append(make('span','',note+' 领种结束仍能换。'),control('刷新记录','deer-link',()=>ui.refresh()));
   }
   panel.append(belt,cards,footer,make('div','deer-rules','本地设定　每日 1 颗 · 基础生长 3 分钟 · 每间换 1 天 · 最多保留 360 天'));
  }
  return {entry,render,harvest,verified,byId,catalogue,reset(){amount=1;ask=null;},
   failed(body,status){if([400,403,404,409,503].includes(status)&&body.requestId===waiting.get(key())?.body.requestId)waiting.delete(key());}};
 };
})(window);
