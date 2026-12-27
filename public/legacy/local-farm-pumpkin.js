/* 点开南瓜篮才加载。服务器提供日期、可领数量和仓库，预览不发种。 */
(function(root){
  'use strict';
  if(root.createPumpkinBasket)return;
  const id='22000023',span=86400000,zone=8*3600000;
  const count=n=>Number.isSafeInteger(n)&&n>=0;
  const dayAt=t=>Math.floor((t+zone)/span);
  const amount=d=>[0,6].includes((d+4)%7)?4:2;
  function valid(f){
    const v=f?.pumpkinBasket;
    if(v?.version!==1||v.seedId!==id||!count(v.day)||!count(v.count)||v.days!==14||v.count>v.days||
      v.reconstructed!==true||v.nextAt!==(v.day+1)*span-zone||v.quantity!==amount(v.day)||!count(f.seeds?.[id]??0))return false;
    const {count:n,startDay:first,lastDay:last,day}=v;
    if(n===0?first!==null||last!==null:!count(first)||!count(last)||last<first+n-1||last>=first+v.days||last>day)return false;
    return v.claimed===(last===day)&&v.expired===(first!==null&&day>=first+v.days)&&v.canClaim===(!v.claimed&&!v.expired);
  }
  root.createPumpkinBasket=function(ui){
    const {make,button}=ui,waiting=new Map(),key=()=>ui.actor+'@'+ui.server;
    let review=null;
    function verified(result,q){
      const {farm:f,profile:p,pumpkinGift:r,serverTime:t,replayed}=result,v=f?.pumpkinBasket;
      if(!ui.own()||!q?.confirmed||q.owner!==ui.actor||q.server!==ui.server||waiting.get(key())!==q||
        p?.scene!=='farm'||p.account!==q.owner||p.visitOwner!==p.account||p.visitTeamId!=null||p.server!==q.server||
        f?.owner?.account!==p.account||result.readOnly||!valid(f)||!count(t)||dayAt(t)!==v.day||
        !result.receiptId||typeof result.receiptId!=='string'||typeof replayed!=='boolean'||result.requestId!==q.requestId||
        r?.day!==q.day||r.version!==q.offerVersion||r.server!==q.server||r.seedId!==id||r.quantity!==q.quantity||
        r.quantity!==amount(r.day)||!count(r.at)||dayAt(r.at)!==r.day||!count(r.before)||r.after!==r.before+r.quantity||
        !count(r.number)||r.number<1||r.number>v.count||r.startDay!==v.startDay||r.day<r.startDay+r.number-1||
        r.day>v.lastDay||(r.day===v.lastDay)!==(r.number===v.count)||
        !replayed&&(r.at!==t||!v.claimed||v.count!==r.number||f.seeds[id]!==r.after||
          r.before!==(ui.farm.seeds[id]??0)||r.number!==ui.farm.pumpkinBasket.count+1))return false;
      waiting.delete(key());
      return true;
    }
    function render(panel){
      panel.classList.add('farm-pumpkin');
      const who=key(),f=ui.farm,v=f.pumpkinBasket,seed=ui.seed(id);
      const live=()=>!ui.busy&&ui.current(panel)&&ui.own()&&who===key();
      function control(label,fn,secondary=false){
        const b=button(secondary?'farm-pollen-guide':'farm-confirm',label,()=>{if(live()&&b.parentNode)fn();});
        b.disabled=ui.busy;b.textContent=label;return b;
      }
      if(!valid(f)||seed?.id!==id||seed.variant==='multi'){
        review=null;
        panel.append(make('p','','南瓜篮的记录有变化，请重新查看。'),control('刷新记录',()=>ui.refresh()));return;
      }
      const pending=waiting.get(who),stock=f.seeds[id]??0;
      const stamp=[who,v.day,v.quantity,v.version,stock].join('/');
      if(!v.canClaim||review!==stamp)review=null;
      function next(confirm){
        if(!v.canClaim||waiting.has(who)||!valid(ui.farm)||ui.farm.pumpkinBasket.day!==v.day||
           dayAt(ui.time())!==v.day||(ui.farm.seeds[id]??0)!==stock){
          review=null;ui.paint();ui.refresh();return;
        }
        if(!confirm){review=stamp;ui.paint();return;}
        if(review!==stamp)return;
        const requestId=ui.uuid();
        if(!requestId){ui.message('暂时无法确认这次领取，请重新打开。',true);return;}
        const q={owner:ui.actor,server:ui.server,day:v.day,seedId:id,quantity:v.quantity,
          offerVersion:v.version,confirmed:true,requestId};
        waiting.set(who,q);review=null;ui.act('pumpkinSeeds',q);
      }
      const card=make('section','pumpkin-card'),story=make('div','');
      const elapsed=v.startDay===null?0:Math.min(v.days,v.day-v.startDay+1);
      const status=v.expired?'这次重温已结束':v.claimed?'今天已领 '+v.quantity+' 颗':
        (v.quantity===4?'周末双倍 · ':'今天可领 ')+v.quantity+' 颗';
      story.append(make('strong','',status),make('span','','普通南瓜种子　仓库 '+stock+' 颗'),
        make('span','','农场 '+seed.level+' 级可播种　·　你是 '+f.level+' 级'));
      card.append(ui.art(seed),story);
      const line=make('div','pumpkin-days');
      line.append(make('b','',v.expired?'南瓜篮领取记录':elapsed?'重温第 '+elapsed+' / 14 天':'首次领取后开始重温'),make('span','','已领 '+v.count+' 天'));
      const actions=make('div','pumpkin-actions'),hint=make('p','pumpkin-hint');
      hint.setAttribute('role','status');
      if(pending){
        hint.textContent=ui.busy?'正在核对领取记录…':'上次领取还没有核实，请按原单重试。';
        actions.append(control('按原单重试',()=>ui.act('pumpkinSeeds',pending)));
      }else if(review){
        hint.textContent='免费领取 '+v.quantity+' 颗普通南瓜种子，放入仓库吗？';
        actions.append(control('再想想',()=>{review=null;ui.paint();},true),control('确认领取',()=>next(true)));
      }else{
        hint.textContent=v.expired?'已领的种子可以继续播种。':v.claimed?'今天的种子已发放，换站也只领一次哦。':
          '周一至周五每天送 2 颗，周六、周日每天送 4 颗。';
        if(v.canClaim)actions.append(control('免费领种子',()=>next(false)));
        if(stock)actions.append(control('去种子仓库',()=>ui.bag(id),v.canClaim));
        else if(!v.canClaim)actions.append(control('去市场看看',()=>ui.market(id)));
      }
      panel.append(make('p','pumpkin-season','农场南瓜篮　·　2012 年 5 月 24 日至 6 月 6 日'),line,card,hint,actions,
        make('small','pumpkin-rules','本机重温送普通种子。首次领取当天起连续 14 天，北京时间零点换日，每个角色每天限领一次，错过不补。'));
    }
    return {render,verified,reset(){review=null;},clear(){review=null;waiting.clear();},
      failed(body,status){if(waiting.get(key())===body&&[400,403,404,409].includes(status))waiting.delete(key());}};
  };
})(window);
