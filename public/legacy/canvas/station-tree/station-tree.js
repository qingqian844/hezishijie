(function(root){
  'use strict';
  const id='10357',name='欢乐圣诞帽',day=86400000,zone=28800000;
  const valid=n=>Number.isSafeInteger(n)&&n>0;
  function calendar(t){
    const d=new Date(t+zone),year=d.getUTCFullYear()-(d.getUTCMonth()===0?1:0);
    const first=Date.UTC(year,11,20)/day,last=Date.UTC(year+1,0,9)/day,n=Math.floor((t+zone)/day);
    return year>=2012&&n>=first&&n<=last?{season:year,first,last}:null;
  }
  function claim(r,t){
    return !!r&&typeof r.id==='string'&&!!r.id&&r.action==='claim'&&r.item===id&&valid(r.server)&&
      typeof r.requestId==='string'&&!!r.requestId&&valid(r.at)&&r.at<=t&&valid(r.season)&&calendar(r.at)?.season===r.season;
  }
  const materials=[['60034','小彩虹'],['60033','毛绒球'],['60035','金丝球']];
  const natural=n=>Number.isSafeInteger(n)&&n>=0;
  const plans=[
    ['rainbow','彩虹袜','71000008','71000015',{leaf:10,happiness:2}],
    ['fluffy','毛绒袜','71000017','71000013',{leaf:10,love:2}],
    ['gold','金丝袜','71000014','71000011',{leaf:15,redFlowers:1}]
  ];
  const rewardMatches=(a,b)=>!!a&&Object.keys(a).length===Object.keys(b).length&&Object.keys(b).every(k=>a[k]===b[k]);
  function paper(r,sock,action,t,reward){
    if(!r||r.action!==action||r.sock!==sock||typeof r.id!=='string'||!r.id||typeof r.requestId!=='string'||!r.requestId||
      !valid(r.at)||r.at>t||!valid(r.server)||!valid(r.slot)||r.slot>21||!valid(r.season))return false;
    if(action==='knit')return r.readyAt===r.at+120000&&calendar(r.at)?.season===r.season;
    return typeof r.job==='string'&&!!r.job&&rewardMatches(r.reward,reward);
  }
  function supplies(s,p,t){
    const v=s.supplies,w=s.loom;
    if(!w||w.delay!==120000||!(w.expiresAt===null||valid(w.expiresAt)&&w.expiresAt>t)||
       !Array.isArray(w.socks)||w.socks.length!==3)return false;
    if(s.window?(!v||v.limit!==3||!natural(v.today)||v.today>3||!natural(v.earned)||v.earned<v.today||
      v.earned>(s.day-s.window.first)*3+v.today):v!==null)return false;
    return w.socks.every((r,i)=>{
      const [key,label,a,b,reward]=plans[i],thread=materials[i][0];
      if(!r||r.sock!==key||r.name!==label||r.thread!==thread||r.envoy!==(i===2)||
        !rewardMatches(r.reward,reward)||!natural(r.used)||r.used>21||!Array.isArray(r.inputs)||r.inputs.length!==2||
        (v?(!natural(v.counts?.[thread])||v.counts[thread]!==v.earned-r.used*3):r.used!==0))return false;
      if(r.job!==null&&(!paper(r.job,key,'knit',t)||r.job.season===s.window?.season&&r.job.slot!==r.used))return false;
      if(r.last!==null&&!paper(r.last,key,'unwrap',t,reward))return false;
      return r.inputs.every((m,j)=>m?.id===(j?b:a)&&m.need===(j?2:5)&&typeof m.name==='string'&&
        m.have===p.inventory.items.filter(row=>String(row[1])===m.id).length&&Array.isArray(m.sources)&&m.sources.length&&
        m.sources.every(src=>src?.materialId===m.id&&typeof src.label==='string'&&typeof src.actionLabel==='string'));
    });
  }
  function knitResult(s,r,q,t,replayed){
    const row=s.loom.socks.find(v=>v.sock===q.sock);
    if(!row||!['knit','unwrap'].includes(q.action)||!paper(r,q.sock,q.action,t,row.reward)||
      typeof replayed!=='boolean'||q.confirmed!==true||q.server!==s.server||
      ['server','requestId','season','slot','job'].some(k=>q[k]!==r[k]))return false;
    if(replayed)return true;
    return q.action==='knit'?row.job?.id===r.id&&row.job.readyAt===r.readyAt:
      !row.job&&row.last?.id===r.id&&row.last.job===q.job;
  }
  function verify({profile:p,tree:s,serverTime:t,receipt:r,replayed},q){
    if(!s||!valid(t)||p?.scene!=='1'||p.visitOwner||p.visitTeamId!=null||
       s.account!==p.account||s.server!==p.server||s.scene!==p.scene||!valid(p.server)||
       s.day!==Math.floor((t+zone)/day)||s.item!==id||s.name!==name||typeof s.listed!=='boolean'||
       !Array.isArray(p.inventory?.caps)||s.owned!==p.inventory.caps.some(v=>Array.isArray(v)&&String(v[0])===id)||
       s.wearing!==(s.owned&&p.outfit?.hat===id)||s.claim!==null&&!claim(s.claim,t))return false;
    const span=calendar(t);
    if(span?['season','first','last'].some(k=>s.window?.[k]!==span[k]):s.window!==null)return false;
    if(!supplies(s,p,t))return false;
    if(!q)return !r;
    if(q.action!=='claim')return knitResult(s,r,q,t,replayed);
    return typeof replayed==='boolean'&&q.action==='claim'&&q.item===id&&q.confirmed===true&&
      claim(r,t)&&q.season===r.season&&q.server===s.server&&q.server===r.server&&q.requestId===r.requestId&&
      ['id','action','requestId','at','item','server','season'].every(k=>s.claim?.[k]===r[k])&&
      (replayed||s.owned&&!s.listed&&r.at===t&&p.inventory.caps.some(v=>v[0]===id&&v[1]===name&&v[4]==='station-tree-v1'));
  }
  let selected=null,lastSource,started=0,timer;
  const locations={'1':'车站','6':'沙漠','7':'湿地'};
  const title={leaf:'小家经验',happiness:'快乐',love:'爱心',redFlowers:'红花'};
  const prizes=reward=>Object.entries(reward).map(([k,v])=>title[k]+' +'+v).join('、');
  const clock=()=>root.performance?.now?.()??Date.now();
  function workshop({source,body,list,nav,note,el,button,check,go,refresh,redisplay,poll}){
    const {tree:s,serverTime:t,receipt,replayed}=source,{socks,expiresAt}=s.loom;
    const tray=el('section',null,'rack'),card=el('section',null,'pattern');
    const row=socks[selected],{job,sock,name,thread}=row;
    const live=!!s.window,envoy=row.envoy&&!expiresAt,canOpen=job&&t>=job.readyAt;
    function status(item){
      if(item.job)return t>=item.job.readyAt?'亮了，来拆礼物':'正在编织';
      if(!live)return item.last?'已收礼':'等候下一季';
      if(item.envoy&&!expiresAt)return '密使专属';
      if(s.supplies.counts[item.thread]>=3&&item.inputs.every(m=>m.have>=m.need))return '材料齐了';
      return item.used?'已拆 '+item.used+' 份':'查看配方';
    }
    for(const [i,item] of socks.entries()){
      const label=status(item);
      const tab=button(tray,'',()=>{selected=i;redisplay();},'sock '+item.sock+(item.job&&t>=item.job.readyAt?' glowing':''));
      tab.append(el('i'),el('b',item.name),el('span',label));
      tab.setAttribute('aria-label',item.name);tab.setAttribute('aria-pressed',String(i===selected));
    }
    const head=el('div',null,'pattern-top');
    head.append(el('b',name),el('span',row.envoy?(expiresAt?'密使体验中':'密使专属'):'人人可织'));
    card.append(head);
    const details=el('div',null,'recipe');
    const needs=[{id:thread,name:materials[selected][1],need:3,have:s.supplies?.counts[thread]??0},...row.inputs];
    for(const m of needs){
      const stripe=el('div',null,'ingredient');
      const have=m.have>=m.need;
      stripe.append(el('span',m.name),el('b',m.have+' / '+m.need,have?'enough':'missing'));
      if(!m.sources)stripe.append(el('span','和伙伴过圣诞'));
      else{
        const choices=m.sources.filter(v=>locations[v.scene]);
        const hint=el('div',null,'ways');
        for(const o of choices){
          const line=(o.label.startsWith('车站')?'':locations[o.scene])+o.label+' · '+o.actionLabel;
          button(hint,line,()=>o.scene==='1'?go():go(o.scene,'stationTree',true),'source').setAttribute('aria-label',line);
        }
        stripe.append(hint);
      }
      details.append(stripe);
    }
    card.append(details,el('p','本地礼物　'+prizes(row.reward),'reward'));
    list.append(tray,card);
    const bar=el('div',null,'tools');
    const proof={sock,server:s.server,confirmed:true};
    let text='';
    if(job){
      if(canOpen){
        button(bar,'领取'+name+'礼物',()=>check('打开亮起的'+name+'吗？',
          {...proof,action:'unwrap',season:job.season,slot:job.slot,job:job.id},'领取 '+prizes(row.reward)+'，不会再扣材料。'),'open-gift');
        text='袜子已经亮了！打开礼物就能收到奖励。';
      }else{
        bar.append(el('b','正在编织'),el('span','','countdown'));
        text='已经扣过材料。可以离开车站，等袜子亮起后再来拆礼物。';
      }
    }else if(!live){
      bar.append(el('b','本季编织已结束'));
    }else if(envoy){
      button(bar,'查看密使体验',()=>go('stationTrial','stationTree',true),'trial');
      text='开始织金丝袜时需要有效的密使资格。查看体验不会消耗机会。';
    }else{
      const missing=needs.filter(m=>m.have<m.need),cost=needs.map(m=>m.name+' ×'+m.need).join('、');
      button(bar,'开始编织',()=>check('编织'+name+'并挂上圣诞树吗？\n消耗 '+cost,
        {...proof,action:'knit',season:s.window.season,slot:row.used+1},'等待 2 分钟后，手动领取 '+prizes(row.reward)+'。'),'weave',missing.length>0);
      text=missing.length?'还缺 '+missing.map(m=>m.name+' ×'+(m.need-m.have)).join('、')+'。':'材料齐了，编织 2 分钟后点亮起的袜子领礼物。';
      if(missing.some(m=>m.id===thread))
        button(bar,s.wearing?'找伙伴':s.owned?'去戴帽':'先领帽',()=>{
          if(s.wearing)return go();
          if(s.owned)return go(id,'stationTree',true);
          selected=null;redisplay();
        },'quiet');
    }
    if(!job&&row.last&&(!live||row.last.season===s.window.season))
      text='上次已收 '+prizes(row.last.reward)+'。'+(live?'本季已拆 '+row.used+' 份。':'');
    if(body&&receipt?.sock===sock)
      text=(replayed?'已核对原收据。':'')+(body.action==='unwrap'?'已拆开'+name+'，收到 '+prizes(receipt.reward)+'。':
        '已挂上'+name+'，本次材料只扣了一次。');
    card.append(bar);note(text||'每年 12 月 20 日至次年 1 月 9 日可以编织。');
    button(nav,'回到圣诞树',()=>{selected=null;redisplay();},'quiet');
    button(nav,'刷新记录',()=>refresh(),'quiet');
    button(nav,'返回车站',()=>go(),'quiet');

    const pad=n=>String(n).padStart(2,'0');
    const due=socks.filter(v=>v.job?.readyAt>t).map(v=>v.job.readyAt);
    if(!due.length)return;
    function tick(){
      if(!tray.isConnected)return;
      const time=t+Math.max(0,clock()-started),digits=bar.querySelector('.countdown');
      if(digits){
        const left=Math.max(0,Math.ceil((job.readyAt-time)/1000));
        digits.textContent=pad(Math.floor(left/60))+' : '+pad(left%60);
      }
      const wait=Math.min(...due)-time;
      if(wait>0){timer=root.setTimeout(tick,Math.min(500,Math.ceil(wait)));return;}
      // Re-read the server clock. A local countdown cannot grant a parcel.
      poll(()=>true).then(ok=>{if(ok===false&&tray.isConnected)note('暂时无法核对时间，请点刷新记录。',true);});
    }
    if(root.setTimeout)tick();
  }
  let update;
  const earned=()=>update?.();
  root.parent.addEventListener('box:stockings',earned);
  root.addEventListener('pagehide',()=>{
    root.clearTimeout?.(timer);
    root.parent.removeEventListener('box:stockings',earned);
  });
  function draw(ctx){
    const {source,list,nav,note,el,button,check,go,refresh,poll,redisplay}=ctx;
    const {tree:s,replayed}=source;
    root.clearTimeout?.(timer);
    if(lastSource!==source){lastSource=source;started=clock();}
    update=()=>poll(data=>data.tree.supplies?.earned!==s.supplies?.earned||data.tree.day!==s.day);
    const loom=selected!==null;
    ctx.$('title').textContent=loom?'神奇圣诞树 · 编织圣诞袜':'中央车站 · 神奇圣诞树';
    ctx.$('rules').textContent=loom?'现有 / 所需　·　点击材料出处前往场景　·　编织需 2 分钟　·　礼物为本地设定':
      '本地重温　·　12 月 20 日至次年 1 月 9 日　·　免费领帽　·　材料每种 1 份、每日 3 次为本地设定';
    if(loom)return workshop(ctx);
    const view=el('section',null,'glade'),card=el('section',null,'hat-card');
    view.append(el('i',null,'tree-art'),el('strong','双诞嘉年华'));
    const state=s.wearing?'正在佩戴':s.owned?'已放入背包':s.listed?'市场托管中':s.claim?'已领取':s.window?'免费领取':'活动预告';
    const label=el('div',null,'ribbon');
    label.append(el('b',name),el('span',state));
    card.append(label,el('i',null,'hat-art'),el('p',s.owned?'公民背包 → 盒帽 → 欢乐圣诞帽':'这顶帽子和车站旧牌上的圣诞帽各有一顶。'));
    if(s.owned){
      button(card,'去背包看帽子',()=>go(id,'stationTree',true),'accept');
    }else if(s.listed||s.claim){
      card.append(el('strong',s.listed?'请先去市场取回盒帽。':'这份礼物已经领过了。'));
    }else if(s.window){
      button(card,'免费领取欢乐圣诞帽',()=>check('要把欢乐圣诞帽放进公民背包吗？',
        {action:'claim',item:id,season:s.window.season,server:s.server,confirmed:true},
        '免费领取一顶。原来的装扮会保留。'),'accept');
    }else{
      card.append(el('strong','12 月 20 日起可领取'));
    }
    const v=s.supplies;
    if(v){
      card.className+=' in-season';
      const row=el('div',null,'threads');
      for(const [id,label] of materials)row.append(el('span',label+' ×'+v.counts[id]));
      card.append(el('b','编织材料　·　今日已收 '+v.today+' / '+v.limit+' 次','progress'),row);
    }
    list.append(view,card);
    note(replayed&&source.receipt?.action==='claim'?'已核对原收据，没有重复发帽。':s.wearing&&v?
      (v.today===v.limit?'今天的材料收齐了，明天还可以跟伙伴一起过圣诞。':'点同场的小盒子，选「圣诞快乐」。对方同意后，两人都能收到三种材料。'):
      s.owned?(s.window?'去背包戴好帽子，再点同场的小盒子邀请过圣诞。':'帽子保存在盒帽栏里，过了节也能戴。'):
      s.window?'选好后再确认，不会扣除盒币或盒晶。':'圣诞树会在每年 12 月 20 日迎来新一季。');
    const socks=s.loom.socks;
    if(s.window||socks.some(item=>item.job||item.last)){
      const ready=socks.findIndex(item=>item.job&&source.serverTime>=item.job.readyAt);
      const busy=socks.findIndex(item=>item.job);
      if(ready<0&&busy>=0&&root.setTimeout){
        const first=Math.min(...socks.filter(v=>v.job).map(v=>v.job.readyAt));
        const wait=first-source.serverTime-Math.max(0,clock()-started);
        timer=root.setTimeout(()=>{if(card.isConnected)poll(()=>true);},Math.max(0,Math.ceil(wait))+20);
      }
      button(nav,ready>=0?'袜子亮了':'查看圣诞袜',()=>{
        selected=ready>=0?ready:Math.max(0,busy);redisplay();
      },'knitting');
    }
    if(s.window)button(nav,'回家许愿',()=>go('home','stationTree',true),'apple');
    button(nav,'刷新记录',()=>refresh(),'quiet');
    button(nav,'返回车站',()=>go(),'quiet');
  }
  root.BoxCounter({path:'/api/station-tree',draw,verify,watch:p=>[p.inventory?.caps,p.outfit?.hat,p.inventory?.items]});
})(window);
