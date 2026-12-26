(function(root){
  'use strict';
  const pack=[
    ['22000033','果冻布丁'],['22000034','月半弯'],['22000035','萌萌猫'],['22000036','蓬蓬莲'],['22000037','兔耳草']
  ];
  const isOctober=t=>{const d=new Date(t+28800000);return d.getUTCMonth()===9&&d.getUTCDate()>=11&&d.getUTCDate()<=17;};
  const day=t=>new Date(t+28800000).toISOString().slice(0,10);
  const valid=t=>Number.isSafeInteger(t)&&t>=0&&t<8e15;
  const ticket=id=>typeof id==='string'&&/^[a-f0-9]{32}$/.test(id);
  const interval=t=>valid(t)&&t<=86400000;
  const goods=(rows,show)=>Array.isArray(rows)&&rows.length===pack.length&&pack.every(([id,name],i)=>{
    const r=rows[i];return r?.id===id&&r.quantity===1&&(!show||r.name===name&&r.level===(i<3?7:8)&&r.jarImage==='/legacy/life/market/extra-'+id+'.svg');
  });
  function verify({profile:p,serverTime:t,seeds:s,receipt:r,replayed},body){
    if(!s||!valid(t)||p.scene!=='4'||p.visitOwner||p.visitTeamId||!ticket(s.ticket)||s.day!==day(t)||
       !interval(s.onlineMs)||s.goal!==600000||s.localContents!==true||s.annual!==isOctober(t)||!goods(s.items,true)||
       s.canClaim!==(!s.claimed&&s.onlineMs>=s.goal))return false;
    const ok=v=>v&&v.action==='claim'&&valid(v.at)&&v.at<=t&&v.day===day(v.at)&&ticket(v.ticket)&&
      typeof v.requestId==='string'&&v.requestId&&typeof v.id==='string'&&v.id&&
      interval(v.onlineMs)&&v.onlineMs>=s.goal&&goods(v.items,false);
    if(s.claimed!==null&&!ok(s.claimed))return false;
    if(!body)return !r&&replayed===undefined;
    return ok(r)&&typeof replayed==='boolean'&&r.ticket===body.ticket&&r.day===body.day&&
      (replayed||r.at===t&&r.onlineMs===s.onlineMs)&&s.claimed&&
      ['id','requestId','at','day','onlineMs','ticket'].every(k=>r[k]===s.claimed[k]);
  }
  function paint({source,list,nav,el,button,check,go,note,refresh,poll}){
    const {seeds:s,replayed}=source;
    const row=el('div',null,'row'),body=el('div',null,'pack');
    const title=s.claimed?'萌萌种子已经装好啦！':s.canClaim?'十分钟到，来收礼包吧！':'今天在线十分钟，领一份种子';
    body.append(el('h2',title));
    const period=document.getElementById('period');
    if(period)period.textContent=s.annual?'10 月 11 — 17 日':'十月活动重温';
    for(const entry of s.items){
      const box=el('div',null,'jar'),pic=el('img');
      pic.src=entry.jarImage;pic.alt='';pic.draggable=false;
      box.append(pic,el('strong',entry.name),el('small','× '+entry.quantity+' · '+entry.level+' 级可种'));
      row.append(box);
    }
    body.append(row,el('p','礼包明细为本机搭配，每人一份。不扣花粉、盒币或盒晶。','local'));
    list.append(body);
    if(s.claimed){
      body.append(el('b',s.claimed.day+' 已领取　·　共 5 颗种子','arrival'));
      button(nav,'去农场看种子',()=>go('farm','eastSeeds',true),'accept');
      note((replayed?'原收据　·　':'')+'已放进你的农场仓库。达到对应的农场等级就能播种。');
    }else{
      const text=ms=>[Math.floor(ms/60000),Math.floor(ms%60000/1000)].map(v=>String(v).padStart(2,'0')).join(' : ');
      const value=Math.min(s.onlineMs,s.goal),bar=el('progress');
      bar.max=s.goal;bar.value=value;bar.setAttribute('aria-label','今天已核实的在线时间');
      const timer=el('div',null,'clock');
      timer.append(el('strong',text(value)+' / 10 : 00'),bar);body.append(timer);
      button(nav,'免费领礼包',()=>check('将这五颗种子放入农场仓库吗？',
        {action:'claim',day:s.day,confirmed:true,ticket:s.ticket},'领取一次就能拿到五种种子，各一颗。'),'accept',!s.canClaim);
      button(nav,'刷新进度',refresh,'quiet');
      note(s.canClaim?'可以领取了！请在北京时间今天结束前确认。':'累计在线时间随游戏连接更新。离线不计时，每天北京时间零点重新计算。');
      async function update(){
        if(!timer.isConnected)return;
        const success=await poll(({seeds:next})=>next.day!==s.day||Math.min(next.onlineMs,next.goal)!==value||next.claimed);
        if(!timer.isConnected)return;
        if(success===false)note('进度暂时没更新，可点刷新进度。',true);
        root.setTimeout(update,5000);
      }
      root.setTimeout(update,5000);
    }
    button(nav,'返回城东',()=>go(),'quiet');
  }
  root.BoxCounter({path:'/api/east-seeds',verify,draw:paint,changes:()=>false,watch:()=>null});
})(window);
