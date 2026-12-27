(function(root){
  'use strict';
  const minute=60000,step=10*minute,dayMs=86400000,offset=8*60*minute;
  const pool=[
    ['seed','22000001','棉花种子','农场种子仓库','种子'],
    ['material','71000011','三叶草','公民背包','合成材料'],
    ['spirit','20001','宠物糖果·甜橙','精灵背包','精灵道具']
  ];
  const uint=n=>Number.isSafeInteger(n)&&n>=0;
  const digest=id=>typeof id==='string'&&/^[0-9a-f]{32}$/.test(id);
  const localDay=t=>new Date(t+offset).toISOString().slice(0,10);
  const season=day=>/^\d{4}-09-(0[6-9]|1[0-2])$/.test(day);
  const product=reward=>pool.find(([kind])=>reward?.kind===kind);
  const validReward=(reward,row)=>!!row&&reward?.kind===row[0]&&reward.id===row[1]&&reward.name===row[2]&&reward.quantity===1;
  function receipt(r){
    return r?.action==='open'&&uint(r.box)&&r.box>=1&&r.box<=5&&digest(r.ticket)&&
      typeof r.id==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(r.id)&&
      typeof r.requestId==='string'&&/^[-_a-zA-Z0-9]{12,80}$/.test(r.requestId)&&
      uint(r.at)&&localDay(r.at)===r.day&&season(r.day)&&
      uint(r.onlineMs)&&r.onlineMs>=r.box*step&&r.onlineMs<=dayMs&&validReward(r.reward,product(r.reward));
  }
  const sameReceipt=(a,b)=>!!a&&!!b&&a.id===b.id&&a.requestId===b.requestId&&a.ticket===b.ticket&&
    a.box===b.box&&a.day===b.day&&a.at===b.at&&a.onlineMs===b.onlineMs&&a.reward.id===b.reward.id;
  function verify({profile:p,serverTime:t,magicBeans:v,receipt:r,replayed},body,same){
    if(!same(v)||v.scene!=='4'||p.visitOwner||p.visitTeamId!=null||!uint(t)||v.day!==localDay(t)||
       v.active!==season(v.day)||!uint(v.onlineMs)||v.onlineMs>dayMs||v.stepMs!==step||
       v.localContents!==true||!digest(v.ticket)||!Array.isArray(v.pool)||v.pool.length!==pool.length||
       !pool.every((row,i)=>validReward(v.pool[i],row))||!Array.isArray(v.boxes)||v.boxes.length!==5)return false;
    const ids=new Set(),requests=new Set();
    for(const [i,row] of v.boxes.entries()){
      const required=(i+1)*step,ready=v.active&&v.onlineMs>=required,c=row?.claimed;
      if(row?.box!==i+1||row.requiredMs!==required||row.ready!==ready||row.canOpen!==(ready&&!c))return false;
      if(c===null)continue;
      if(!ready||!receipt(c)||c.box!==row.box||c.day!==v.day||c.onlineMs>v.onlineMs||
         ids.has(c.id)||requests.has(c.requestId))return false;
      ids.add(c.id);requests.add(c.requestId);
    }
    const last=v.latest;
    if(last!==null&&(!receipt(last)||last.day>v.day))return false;
    if(ids.size?last?.day!==v.day||!sameReceipt(last,v.boxes[last.box-1].claimed):last?.day===v.day)return false;
    if(!body)return !r;
    if(!receipt(r)||typeof replayed!=='boolean'||r.box!==body.box||r.ticket!==body.ticket||r.day!==body.day||
       r.day>v.day||r.day===v.day&&!sameReceipt(r,v.boxes[r.box-1].claimed))return false;
    // Rechecking an old order can cross midnight, or the player may have used the prize.
    if(replayed)return !!last;
    return r.at===t&&r.day===v.day&&r.ticket===v.ticket&&r.onlineMs===v.onlineMs&&sameReceipt(r,last)&&
      (r.reward.kind!=='material'||p.inventory.items.some(row=>Array.isArray(row)&&
        row[0]===r.reward.name&&row[1]===r.reward.id&&row[2]===3));
  }

  let timer=null,review=null,resume=null;
  function stop(){
    if(timer!==null)root.clearTimeout(timer);
    timer=null;
  }
  // Only the server lights a box. Avoid redrawing on every heartbeat or while
  // the shared counter is waiting for a receipt. An old view cannot restart a poll.
  function observe({source,poll,note},marker,targets){
    stop();
    function schedule(snapshot,retry=false){
      if(!marker.isConnected||!root.setTimeout)return;
      const {serverTime:t,magicBeans:v}=snapshot;
      const midnight=dayMs-(t+offset)%dayMs;
      const interval=v.active&&v.onlineMs<5*step?Math.min(20000,minute-v.onlineMs%minute):120000;
      const delay=retry?15000:Math.max(1500,Math.min(interval,midnight)+400);
      timer=root.setTimeout(async()=>{
        if(!marker.isConnected)return;
        if(root.document?.hidden){schedule(snapshot,true);return;}
        let next;
        const ok=await poll(data=>{
          next=data;
          const n=data.magicBeans;
          if(!marker.isConnected)return false;
          const changed=retry||v.day!==n.day||v.ticket!==n.ticket||v.latest?.id!==n.latest?.id||
            Math.floor(v.onlineMs/minute)!==Math.floor(n.onlineMs/minute);
          // Keep the player's current control when the minute counter redraws the page.
          if(changed)for(const [key,node] of targets)if(node===root.document?.activeElement)resume=key;
          return changed;
        });
        if(!marker.isConnected||ok===undefined)return;
        if(!ok)note('进度暂未更新，稍后会再试。也可以点「刷新进度」。',true);
        schedule(next||snapshot,!ok);
      },delay);
    }
    schedule(source);
  }

  function draw(ctx){
    const {$,source,body,el,button,list,nav,go,note,send,refresh,redisplay}=ctx;
    const {magicBeans:v,receipt:r,replayed}=source;
    if(body)review=r;
    else if(review&&review.day!==v.day&&review.id!==v.latest?.id)review=null;
    const minutes=Math.floor(v.onlineMs/minute);
    const lit=v.boxes.filter(x=>x.ready).length,opened=v.boxes.filter(x=>x.claimed).length;
    $('counts').textContent=v.day+'  ·  '+(v.active?'今日开放':'本期未开放');
    function image(src,cls){
      const img=el('img',null,cls);img.src=src;img.alt='';return img;
    }
    function art(kind){
      return image(kind==='spirit'?'../../UI/spirit-learning/candy-20001.svg':kind+'.svg','prize');
    }
    const targets=new Map();
    function show(record){review=record;resume=record?'letter':'latest';redisplay();}
    const scene=el('div',null,'corner');
    scene.append(image('jar.svg','jar'),el('span','巴拉布城东'));
    const page=el('article',null,review?'page record':'page');
    const spread=el('section',null,'spread');
    if(review){
      const {day,box,reward,onlineMs}=review;
      const item=product(reward),card=el('div',null,'delivery');
      const title=body?(replayed?'已核对原收据':'魔力豆开出礼物啦！'):'开盒记录';
      card.append(el('b',title,'eyebrow'),el('h2',reward.name+' × 1'),
        el('p',day+' · 第 '+box+' 盒 · 当日累计在线 '+Math.floor(onlineMs/minute)+' 分钟'),
        el('strong','已送入'+item[3]+' · '+item[4]));
      page.append(art(reward.kind),card);
      targets.set('letter',button(page,'重读来信',()=>show(null),'letter-link quiet'));
    }else{
      const gifts=el('div',null,'pool');
      for(const [kind,,name,,label] of pool){
        const tag=el('span',name);tag.setAttribute('title',label);tag.append(art(kind));gifts.append(tag);
      }
      page.append(el('b','老盒子的信','eyebrow'),el('h2','小盒子，精灵树得救啦！'),
        el('p','魔咒解开了。我带走了大家为精灵树收集的日光石和月光石，留下这瓶魔力豆答谢大家。快看看，哪一份礼盒亮起来了？'),gifts);
    }
    spread.append(scene,page);
    const progress=el('section',null,'meter'),bar=el('progress');
    bar.max=50;bar.value=v.active?Math.min(50,minutes):0;bar.setAttribute('aria-label','魔力豆点亮进度');
    progress.append(el('b','今日在线 '+minutes+' 分钟'),bar,
      el('b',v.active?'点亮 '+lit+' / 5　已开 '+opened+' 份':'9 月 6 日至 12 日'));
    const boxes=el('section',null,'boxes');
    boxes.setAttribute('aria-label','每天五份魔力豆礼盒');
    list.append(spread,progress,boxes);

    for(const {box,requiredMs,canOpen,claimed} of v.boxes){
      const min=requiredMs/minute,mode=claimed?'opened':canOpen?'ready':'waiting';
      const label=(claimed?'回看':canOpen?'打开':'查看')+'第 '+box+' 盒';
      const slot=button(boxes,'',()=>{
        if(claimed)return show(claimed);
        if(canOpen)send({action:'open',box,day:v.day,ticket:v.ticket,confirmed:true});
      },mode,!claimed&&!canOpen);
      const text=claimed?'回看礼物':canOpen?'打开礼盒':v.active?'还差 '+(min-minutes)+' 分钟':'未开放';
      targets.set(box,slot);
      slot.setAttribute('aria-label',label);
      slot.setAttribute('aria-description',min+' 分钟 · '+(claimed?claimed.reward.name:text));
      slot.setAttribute('title',claimed?claimed.reward.name:text);
      if(claimed)slot.setAttribute('aria-pressed',String(claimed.id===review?.id));
      slot.append(el('span',min+' 分钟'),claimed?art(claimed.reward.kind):image('../../UI/gui/gift.png','parcel'),
        el('b',text));
    }
    const guide=!v.active?'每年 9 月 6 日至 12 日重温。'+(v.latest?'可以回看上次的开盒记录。':'到活动日再来打开礼盒吧！'):
      opened===5?'今天的五份都开过啦！点礼盒可以重看，不会重复领取。':
      lit>opened?'发光的礼盒可以打开，顺序由你选。':
      '在游戏里再待 '+((lit+1)*10-minutes)+' 分钟就能点亮下一份，不用留在城东。';
    const info=body?(replayed?'查到原收据，没有重复发放。':'第 '+r.box+' 盒 · ')+
      r.reward.name+' × 1，已送入'+product(r.reward)[3]+'。　':
      review?'回看第 '+review.box+' 盒 · '+review.reward.name+' × 1。　':'';
    note(info+guide);
    if(v.latest)targets.set('latest',button(nav,'回看最近一份',()=>show(v.latest),'quiet'));
    targets.set('refresh',button(nav,'刷新进度',()=>{resume='refresh';refresh();},'quiet'));
    targets.set('story',button(nav,'回到解咒故事',()=>go('story','magicBeans',true)));
    targets.set('close',button(nav,'返回城东',()=>go(),'quiet'));
    if(body)resume='letter';
    if(resume!==null){
      const target=targets.get(resume);
      (target&&!target.disabled?target:targets.get('refresh')).focus();
      resume=null;
    }
    observe(ctx,progress,targets);
  }
  root.addEventListener('pagehide',stop,{once:true});
  root.BoxCounter({path:'/api/magic-beans',draw,verify});
})(window);
