(function(root){
  'use strict';
  const notice=location.hash==='#wings-rush'?'rush':location.hash==='#wings-course'?'course':location.hash==='#wings-pollen'?'pollen':'';
  let cupTeam=null,prizeOrigin={panel:'wheel',last:false},souvenirFrom=location.hash==='#closing'?'home':'cups';
  let guideOrigin={panel:'home',last:false},guideChoice=null;
  // The 2012-07-17 index lists three links per season, in this order.
  // These archival numbers are labels. All actions use the local boards.
  const topics=[
    [396894,396896,396898],[396970,396972,396974],[397292,397294,397296],
    [397298,397300,397302],[397304,397306,397308]
  ];
  const currencies=['活力丝带','快乐之心','团结圈圈','友谊之钻','勇气之翼'];
  let answers=[],panel=location.hash==='#closing'?'souvenir':location.hash==='#guide'?'guide':['#wheel','#wheel-last'].includes(location.hash)?'wheel':['#first','#board','#happy','#unity','#farm','#diamonds','#wings','#wings-rush','#wings-course','#wings-pollen','#garage','#spiritRoom','#garden'].includes(location.hash)?'board':'home',last=location.hash==='#wheel-last',section=notice;
  let seasonIndex=['#board','#farm','#garage','#spiritRoom','#garden'].includes(location.hash)?null:notice||location.hash==='#wings'?4:location.hash==='#diamonds'?3:location.hash==='#unity'?2:location.hash==='#happy'?1:0;
  const wallet=root.parent.BoxCrystals,scope=wallet?.capture?.();
  // Only a verified credit can update the shared backpack/shop wallet.
  const odds=[1,38,10,24,2,16,3,6],sectors=[100,1,5,2,20,3,10,8];
  const ticket=t=>typeof t==='string'&&/^[a-f0-9]{32}$/.test(t);
  const ids=['10247','10248','10249','10250'];
  function pick(questions,answers){
    const [a,b,c]=answers.map((answer,i)=>questions[i].teams[answer]);
    return ids[a===b?a:c];
  }
  const kinds=['craft','race','mirror'],nat=n=>Number.isSafeInteger(n)&&n>=0;
  const validRank=n=>n===null||nat(n)&&n>0;
  const wingKinds=['rush','course','pollen'];
  const diamondKinds=['training','treasure','bubbles'];
  const unityKinds=['friendship','delivery','tower'];
  const happyKinds=['harvest','endurance','research'];
  function complete(s,events=kinds){
    const fifth=events===wingKinds,score=n=>fifth?typeof n==='number'&&nat(n*10):nat(n);
    if(!s||!nat(s.time)||!nat(s.closes)||!(events.includes(s.current)||fifth&&s.current===null))return false;
    if(!Array.isArray(s.now?.matches))return false;
    const due=s.current===null?s.now.matches[0]?.start:s.now.matches.find(m=>m?.id===s.current)?.end;
    if(s.closes!==due||s.closes<=s.time||s.closes>s.now.ends)return false;
    return [s.now,s.last].every((set,n)=>set&&nat(set.week)&&set.ends-set.week===604800000&&
      set.finished===!!n&&(!n?set.week<=s.time&&s.time<set.ends:set.ends===s.now.week)&&
      set.matches?.length===events.length&&set.matches.every((m,i)=>m.id===events[i]&&
        (n||((m.id===s.current)===(m.state==='live')))&&nat(m.start)&&nat(m.end)&&
        m.start>=set.week&&m.end<=set.ends&&m.start<m.end&&
        m.state===(s.time>=m.end?'closed':s.time>=m.start?'live':'waiting')&&m.rows.length===4&&
        ids.every(id=>m.rows.some(row=>row.id===id&&score(row.points)&&validRank(row.rank)))&&
        ['waiting','live','closed'].includes(m.state)&&score(m.me?.points)&&nat(m.me.plays)&&validRank(m.me.rank)&&
        (m.id!=='endurance'||nat(m.me.streak)&&m.me.streak<=m.me.plays))&&
      set.board?.length===4&&ids.every(id=>set.board.some(row=>row.id===id&&score(row.points)&&
        row.cups.length===3&&row.cups.every(nat)&&validRank(row.rank))));
  }
  const schedules=v=>[v.season,v.happy,v.unity,v.diamonds,v.wings];
  const seasonLabels=['第一季','第二季','第三季','第四季','第五季'];
  const medals=['金杯','银杯','铜杯'];
  function checkCups(v,key){
    const table=v.cups?.[key],{week,ends,finished}=v.season[key];
    if(!table||table.week!==week||table.ends!==ends||table.finished!==finished||
      !Array.isArray(table.board)||table.board.length!==ids.length||!Array.isArray(table.winners))return false;
    const tally=new Map(ids.map(id=>[id,[0,0,0]]));
    let closed=0,total=0;
    for(const season of schedules(v)){
      const set=season[key];
      total+=set.matches.length;
      const results=set.matches.filter(match=>match.state==='closed');
      closed+=results.length;
      for(const row of set.board){
        const expected=[0,0,0];
        for(const match of results){
          const entry=match.rows.find(r=>r.id===row.id);
          if(!entry.points?entry.rank!==null:entry.rank!==1+match.rows.filter(r=>r.points>entry.points).length)return false;
          if(entry.rank&&entry.rank<=3)expected[entry.rank-1]++;
        }
        const combined=tally.get(row.id);
        for(let i=0;i<3;i++){
          if(row.cups[i]!==expected[i])return false;
          combined[i]+=expected[i];
        }
      }
    }
    if(table.total!==total||table.closed!==closed||!ids.every(id=>table.board.some(row=>row?.id===id)))return false;
    const compare=(a,b)=>b[0]-a[0]||b[1]-a[1]||b[2]-a[2];
    const winners=[];
    for(const [index,row] of table.board.entries()){
      const sum=tally.get(row.id);
      const rank=sum.some(Boolean)?1+ids.filter(id=>compare(tally.get(id),sum)<0).length:null;
      if(!Array.isArray(row.cups)||row.cups.length!==3||!row.cups.every((x,i)=>x===sum[i])||row.rank!==rank||
        index&&compare(table.board[index-1].cups,sum)>0)return false;
      if(finished&&rank===1)winners.push(row.id);
    }
    return table.winners.length===winners.length&&winners.every((id,i)=>id===table.winners[i]);
  }
  function finaleOK(v){
    const f=v.finale,w=v.cups.last,first=v.prizes.last.champion;
    if(f?.week!==w.week||![f.eligible,f.claimed,f.needsStarter].every(n=>typeof n==='boolean'))return false;
    if(f.eligible&&(!w.finished||w.closed!==w.total||!w.winners.includes(v.team)))return false;
    if(f.needsStarter&&(!f.eligible||f.claimed))return false;
    if(f.claimed?(!f.eligible||!['champion','finale'].includes(f.via)):f.via!==null)return false;
    if(f.via==='champion'&&!first.claimed)return false;
    return !f.eligible||!first.eligible||first.claimed===f.claimed&&f.needsStarter===first.needsStarter;
  }
  const isGift=kind=>kind==='champion'||kind==='finale';
  function awardsOK(v){
    const pack=v.prizes;
    return pack?.wheel?.length===8&&pack.wheel.every((item,i)=>item.amount===sectors[i]&&item.odds===odds[i])&&
      ['now','last'].every(key=>{
        const entry=pack[key],table=v.season[key];
        const prize=entry?.champion;
        return typeof prize?.eligible==='boolean'&&typeof prize.claimed==='boolean'&&
          (!prize.eligible||table.finished&&table.winners.includes(v.team))&&(!prize.claimed||prize.eligible)&&
          entry.week===table.week&&entry.entered===table.matches.some(m=>m.me.plays>0)&&
          (entry.slot===null||entry.entered&&nat(entry.slot)&&entry.slot<8)&&
          entry.awards?.length===3&&entry.awards.every((row,i)=>{
            const m=table.matches[i],rank=m.me.rank;
            const amount=m.state==='closed'&&rank&&rank<=500?(rank<=10?3:rank<=100?2:1):0;
            return row.id===m.id&&row.amount===amount&&typeof row.claimed==='boolean'&&(!row.claimed||amount>0);
          });
      });
  }
  // The counter retries the very same request before replacing its source.
  // For a paid week that has rolled off both boards, check the original
  // qualifying snapshot. Never use the next week's slot, rank or winners.
  function historical(v,r,body,replayed){
    return replayed===true&&r?.week<v.prizes.last.week&&calendar?.ticket===v.ticket&&calendar.team===v.team&&
      calendar.account===v.account&&calendar.scene===v.scene&&calendar.server===v.server&&
      (v.prizes.last.week-r.week)%604800000===0&&nat(r.createdAt)&&
      r.createdAt>=calendar.season.time&&r.createdAt<r.week+2*604800000&&r.createdAt<=v.season.time&&
      r.week===body.week&&r.kind===body.kind;
  }
  function creditOK(v,w,r,body,replayed){
    if(!v.team||!r||r.week!==body.week||r.kind!==body.kind||v.ticket!==body.ticket||r.ticket!==v.ticket||
      r.changed!==false||!nat(r.balanceBefore)||!nat(r.amount)||!r.amount||r.balanceAfter!==r.balanceBefore+r.amount||r.balanceAfter>1e9||
      !nat(r.walletRevision)||!r.walletRevision||!nat(w?.balance)||w.balance>1e9||!nat(w.revision)||w.revision<r.walletRevision||
      (w.revision===r.walletRevision&&w.balance!==r.balanceAfter))return false;
    const old=historical(v,r,body,replayed),source=old?calendar:v;
    const key=['now','last'].find(k=>source.prizes[k].week===r.week);
    if(!key)return false;
    const prize=source.prizes[key];
    if(r.kind==='wheel')return v.scene==='1'&&prize.entered&&nat(r.slot)&&
      prize.slot===(old?null:r.slot)&&sectors[r.slot]===r.amount;
    const idx=kinds.indexOf(r.kind),row=prize.awards[idx];
    return row&&(old?!row.claimed:row.claimed)&&row.amount===r.amount&&r.rank===source.season[key].matches[idx].me.rank;
  }
  function championOK(v,p,r,body,replayed){
    const old=historical(v,r,body,replayed),source=old?calendar:v;
    const gift=body.kind==='finale'?source.finale:source.prizes.last.champion;
    if(body.week!==source.prizes.last.week||!gift.eligible||gift.needsStarter||(old?gift.claimed:!gift.claimed))return false;
    if(!old&&source.finale.claimed&&source.finale.via!==body.kind)return false;
    return r?.kind===body.kind&&r.week===body.week&&v.ticket===body.ticket&&r.ticket===v.ticket&&
      v.team&&r.team===v.team&&r.title==='奥运健将'&&typeof p.athlete?.equipped==='boolean'&&
      r.species==='iceBeard'&&r.themeId==='local-ice'&&[r.eggId,r.copyId].every(id=>typeof id==='string'&&id.length===36)&&
      nat(r.coinsBefore)&&r.coinsAfter===r.coinsBefore+10000&&r.coinsAfter<=1e9&&r.changed===true&&
      (replayed||p.coins===r.coinsAfter);
  }
  const souvenirs=['五彩环圆桌','五彩环软凳','五彩环落地灯','五彩环座钟','五彩环地毯'];
  const giftIds=souvenirs.map((_,i)=>'3002000'+(i+1));
  const owns=(p,i)=>p.inventory.furniture.some(row=>row?.[0]===giftIds[i]);
  const giftDay=time=>Math.floor((time+28800000)/86400000)*86400000-28800000;
  function giftsOK(v,p){
    const c=v.closing,d=new Date(v.season.time+28800000);
    const original=d.getUTCMonth()===7&&d.getUTCDate()>=16&&d.getUTCDate()<=20;
    const missing=giftIds.find((id,i)=>!owns(p,i))??null;
    return c&&c.day===giftDay(v.season.time)&&c.original===original&&typeof c.started==='boolean'&&
      c.next===missing&&(!c.started||giftIds.some((id,i)=>owns(p,i)))&&
      (c.today===null||c.started&&giftIds.includes(c.today)&&owns(p,giftIds.indexOf(c.today)));
  }
  function souvenirOK(v,p,r,b,replayed){
    const i=giftIds.indexOf(b.item);
    return typeof replayed==='boolean'&&i>=0&&v.scene==='1'&&r.server===v.server&&r.item===b.item&&r.day===b.day&&
      r.ticket===b.ticket&&r.changed===true&&Number.isSafeInteger(r.at)&&giftDay(r.at)===r.day&&
      v.closing.started&&(r.day===v.closing.day?v.closing.today===r.item:replayed&&r.day<v.closing.day)&&
      p.inventory.furniture.some(row=>row[0]===r.item&&row[1]===souvenirs[i]&&row[3]==='Infinity');
  }
  function verify({sports:v,profile:p,receipt:r,boxCrystals:w,replayed},body,same){
    if(!Array.isArray(p.inventory?.furniture)||p.summerStories?.gala?.step===1&&!souvenirs.slice(0,3).every((_,i)=>owns(p,i)))return false;
    const matches=(s,events,index,item)=>complete(s,events)&&s.season===index&&s.itemId===item&&
      s.time===v.season.time&&s.now.week===v.season.now.week;
    if(!same(v)||!complete(v.season)||!matches(v.happy,happyKinds,2,'60012')||
      !matches(v.unity,unityKinds,3,'60013')||!matches(v.diamonds,diamondKinds,4,'60014')||
      !matches(v.wings,wingKinds,5,'60015')||!checkCups(v,'now')||!checkCups(v,'last')||
      !awardsOK(v)||!finaleOK(v)||!giftsOK(v,p)||!ticket(v.ticket)||v.team!==null&&!ids.includes(v.team)||
      v.teams.length!==4||!v.teams.every((row,i)=>row.id===ids[i]&&Number.isSafeInteger(row.count)&&row.count>=0&&
        typeof row.name==='string'&&typeof row.color==='string'&&typeof row.spirit==='string')||
      v.questions.length!==3||!v.questions.every(q=>typeof q.title==='string'&&q.choices.length===4&&
        q.choices.every(x=>typeof x==='string')&&q.teams.length===4&&[0,1,2,3].every(i=>q.teams.includes(i))))return false;
    if(!body)return !r;
    if(body.action==='souvenir')return souvenirOK(v,p,r,body,replayed);
    if(body.action==='claim')return typeof replayed==='boolean'&&(isGift(body.kind)?
      championOK(v,p,r,body,replayed):creditOK(v,w,r,body,replayed));
    return typeof replayed==='boolean'&&r.ticket===body.ticket&&r.ticket!==r.after&&r.after===v.ticket&&
      r.team===v.team&&v.team===pick(v.questions,body.answers)&&JSON.stringify(r.answers)===JSON.stringify(body.answers)&&
      typeof r.changed==='boolean'&&p.inventory.caps.some(row=>String(row[0])===v.team);
  }
  // Anchor elapsed time to each server snapshot, including when a player
  // browses other tabs. Only an actively displayed schedule can reread.
  let calendar,received,sentAt,readLag=0,clockTimer,clockVersion=0;
  // Measure from the request, so a slow reply cannot extend a prize window.
  function onLoad(){
    stopClock();sentAt=Date.now();
  }
  function stopClock(){
    clockVersion++;
    if(clockTimer!==undefined)root.clearTimeout?.(clockTimer);
    clockTimer=undefined;
  }
  root.addEventListener('pagehide',stopClock);
  function watchCalendar(v,refresh,history){
    stopClock();
    if(calendar!==v){
      calendar=v;
      const arrived=Date.now();
      received=sentAt??arrived;
      // The snapshot was taken somewhere between request and reply. Add
      // a bounded round trip only to the alarm, never to the click window.
      readLag=Math.min(250,Math.max(0,arrived-received));
    }
    // The roster counts both weeks. The wheel pays out first-season
    // matches, while either champion gift is settled on Thursdays.
    const roster=v.team&&(panel==='home'||panel==='quiz');
    const podium=panel==='wheel'||panel==='champion'||panel==='finale';
    const board=['board','guide','cups'].includes(panel);
    if(history||!roster&&!podium&&!board)return ()=>false;
    const due=roster||panel==='wheel'&&!last?v.season.closes:
      board&&!last?Math.min(...schedules(v).map(s=>s.closes)):v.wings.now.ends;
    const remaining=()=>due-v.wings.time-Math.max(0,Date.now()-received);
    const version=clockVersion;
    function update(){
      if(version!==clockVersion)return;
      stopClock();refresh();
    }
    const left=remaining();
    clockTimer=root.setTimeout?.(update,left<=0?100:Math.max(100,left+readLag+10));
    return ()=>{
      if(remaining()>0)return false;
      update();return true;
    };
  }
  function draw({$,source:{sports:v,profile:p,receipt,boxCrystals,replayed},body,list,nav,note,button,el,go:travel,send,check,redisplay,refresh}){
    const go=(destination,...args)=>{
      if(destination&&expired())return;
      stopClock();return travel(destination,...args);
    };
    const img=(src,cls)=>{const item=el('img',null,cls);item.src=src+'.svg';item.alt='';return item;};
    // Use the server programme only for initial selection. A manual switch
    // stays selected across subsequent refreshes.
    const tower=v.scene==='towerHall'||/^tower[1-9]F$/.test(v.scene);
    const dojo=v.scene==='meditationRoom',hut=v.scene==='spiritRoom';
    const rush=(tower||dojo)&&v.wings.current==='rush';
    const pollen=v.scene==='farm'&&p.visitOwner===v.account&&v.wings.current==='pollen';
    const course=hut&&p.visitOwner===v.account&&v.wings.current==='course';
    if(seasonIndex===null){
      if(location.hash==='#garden')seasonIndex=v.diamonds.current==='bubbles'?3:0;
      else if(location.hash==='#spiritRoom')seasonIndex=course?4:v.diamonds.current==='treasure'?3:2;
      else if(location.hash==='#garage')seasonIndex=v.diamonds.current==='training'?3:v.happy.current==='research'?1:0;
      else if(location.hash==='#farm')seasonIndex=pollen?4:v.unity.current==='delivery'?2:1;
      else if(v.scene==='spriteTrial'&&!p.visitTeamId&&(!p.visitOwner||p.visitOwner===v.account)&&v.wings.current==='course')seasonIndex=4;
      else seasonIndex=rush?4:tower?2:dojo?1:0;
    }
    const index=panel==='board'?seasonIndex:0,season=schedules(v)[index];
    const currency=currencies[index];
    const nameOf=id=>v.teams.find(t=>t.id===id).name;
    const date=ms=>{const d=new Date(ms+28800000);return (d.getUTCMonth()+1)+'月'+d.getUTCDate()+'日';};
    const place=n=>n?'第 '+n+' 名':'—';
    const board=()=>{
      // Return to this week's selected event after signup.
      if(panel==='home'&&guideChoice&&v.team){
        seasonIndex=guideChoice.index;section=guideChoice.id;
      }else if(panel==='board'||!notice||seasonIndex!==4)section='';
      guideChoice=null;
      panel='board';last=false;redisplay();
    };
    const wheel=()=>{panel='wheel';redisplay();};
    const accepted=body?.action==='claim'&&!isGift(body.kind);
    if(accepted){
      if(scope&&!wallet.accept?.({boxCrystals,profile:p},scope))wallet.refresh?.()?.catch(()=>{});
      last=receipt.week===season.last.week;
    }
    const history=body?.action==='claim'&&replayed&&receipt.week<v.prizes.last.week;
    // A fresh award can finish right at midnight. Keep the receipt visible
    // until the player asks to see the newly settled week.
    const rollover=body?.action==='claim'&&v.season.time+Math.max(0,Date.now()-sentAt)>=v.season.now.ends;
    const expired=watchCalendar(v,refresh,history||rollover);
    const key=last?'last':'now',prize=v.prizes[key];
    const claim=kind=>{
      // A manual click after Thursday refreshes the offer. Pending retries
      // belong to the counter and keep their original week and request ID.
      if(expired())return;
      send({action:'claim',ticket:v.ticket,week:prize.week,kind});
    };
    const showCredit=()=>note((last?'上周':'本周')+' · '+(replayed?'已核对原收据，未重复发放':'已存入钱包')+' · '+receipt.amount+' 盒晶　余额 '+boxCrystals.balance+' 盒晶');
    const waiting=gift=>gift.eligible&&!gift.claimed;
    const count=k=>v.prizes[k].awards.filter(a=>a.amount&&!a.claimed).length+
      Number(v.prizes[k].entered&&v.prizes[k].slot===null)+
      Number(waiting(v.prizes[k].champion)||k==='last'&&waiting(v.finale));
    const overall=panel==='finale';
    const grand=overall?v.finale:v.prizes.last.champion;
    const openGift=target=>{
      prizeOrigin={panel:panel==='cups'?'cups':'wheel',last:panel==='board'||last};
      panel=target;last=true;redisplay();
    };
    const champions=()=>button(nav,waiting(grand)?'冠军礼 · 可领':'冠军礼',()=>openGift('champion'),waiting(grand)?'accept':'quiet');
    const finale=()=>button(nav,waiting(v.finale)?'总冠军礼 · 可领':'上周总冠军礼',()=>openGift('finale'),waiting(v.finale)?'accept':'');
    const prizes=()=>button(nav,'领奖台'+(count('now')+count('last')?' ('+(count('now')+count('last'))+')':''),wheel,'quiet');
    $('title').replaceChildren();
    if(history||rollover){
      $('title').textContent=history?'往期领奖收据':'领奖收据';
      $('rules').textContent='这里只显示原单。查看本周或上周的领奖台，不会再次领取。';
      const gift=isGift(receipt.kind),week=receipt.week;
      const label=gift?(receipt.kind==='finale'?'五季总冠军礼':'第一季冠军礼'):
        receipt.kind==='wheel'?'奥运大转盘':season.now.matches[kinds.indexOf(receipt.kind)].name+' · '+place(receipt.rank);
      const span=new Date(week+28800000).getUTCFullYear()+'年'+date(week)+' 至 '+date(week+604800000-1);
      const award=gift?'奥运健将称号、冰冰凉世界背景、冰胡子精灵蛋、10,000 盒币':receipt.amount+' 盒晶';
      const balance=gift?p.coins+' 盒币':boxCrystals.balance+' 盒晶';
      list.append(el('article',span+'\n'+label+'\n当时已发放　'+award+'\n当前余额　'+balance,'check'));
      note(history?'已核对收据，未重复发放。该赛期已结束，其他赛期请单独查看。':
        (replayed?'已核对收据，未重复发放。':'奖励已到账。')+'请重新查看最新赛期。');
      const podium=previous=>{
        last=previous;
        if(!rollover)return wheel();
        panel='wheel';refresh();
      };
      button(nav,'看本周领奖台',()=>podium(false),'accept');
      button(nav,'看上周领奖台',()=>podium(true),'quiet');
      button(nav,'返回场景',()=>go(),'quiet');
      return;
    }
    $('title').textContent=panel==='board'?currency+'分榜':'盒子奥运争霸赛';
    $('rules').textContent=panel==='board'?'每周四零点开赛（北京时间） · 单项结束按丝带总数颁杯，同分并列，未得分不颁杯。':
     v.team?'已加入队伍 · 可在右上角的奖杯查看分榜及本周赛程。':'本地三题问答，三题各不相同时以最后一题为准。报名免费，每个盒号限选一队。';
    const renderRoster=(id,preview=false)=>{
      const banners=el('div',null,'banners');
      for(const row of v.teams){
        const ribbon=el('article',null,'flag squad'+row.id+(id===row.id?' mine':''));
        if(id===row.id)ribbon.append(el('em',preview?'最适合你':'我的队伍'));
        ribbon.append(img(row.id,'cloth'),el('h2',row.name),el('p',row.color+'色队旗 · '+row.spirit),
          el('strong',row.count+' 人'));
        banners.append(ribbon);
      }
      list.append(banners);
    };
    const back=()=>{guideChoice=null;panel='home';answers=[];redisplay();};
    const quiz=()=>{panel='quiz';answers=[];redisplay();};
    const souvenir=(parent,entry=false)=>button(parent,entry?'纪念家具':'闭幕纪念',()=>{
      souvenirFrom=entry?'home':panel;panel='souvenir';redisplay();
    },entry?'guide-open gala-open':'aggregate');
    const guide=(parent,cls)=>button(parent,'五季攻略',()=>{
      guideOrigin={panel,last};guideChoice=null;panel='guide';redisplay();
    },cls);
    if(panel==='home'||panel==='quiz'&&v.team){
      guide($('title'),'guide-open');souvenir($('title'),true);
      button(nav,'口号评选',()=>go('slogans','sports',true),'slogan-open');
    }
    if(panel==='guide'){
      $('title').textContent='盒子奥运争霸赛攻略';
      $('rules').textContent='2012 年 7 月 17 日论坛存档 · 总帖 396846 · 本地每周重温，花粉赛日期与倍率为推定。';
      const book=el('div',null,'programme');
      const states={live:'进行中',waiting:'未开始',closed:'已结束'};
      for(const [i,schedule] of schedules(v).entries()){
        const row=el('section',null,'round-guide');
        row.setAttribute('aria-label',seasonLabels[i]+' · '+currencies[i]);
        const badge=el('div',null,'round-name');
        badge.append(el('b',seasonLabels[i]),el('span',currencies[i]));row.append(badge);
        for(const [j,m] of schedule[key].matches.entries()){
          const label=m.name+'攻略',status=states[m.state],number=topics[i][j];
          const link=button(row,null,()=>{
            seasonIndex=i;section=m.id;panel='board';
            guideChoice=v.team?null:{index:i,id:m.id};
            redisplay();
          },'round-entry '+m.state);
          link.title=seasonLabels[i]+' · 攻略 '+(j+1)+' · 论坛原帖 '+number;
          link.setAttribute('aria-label',label);
          link.setAttribute('aria-description',link.title+' · '+m.days+' · '+status+' · '+m.place);
          link.append(el('b',m.name),el('span',m.days),el('small',status));
        }
        book.append(row);
      }
      list.append(book);
      const view=v.season[key];
      note((last?'上周':'本周')+' · '+date(view.week)+' 至 '+date(view.ends-1)+'　点比赛看规则和分榜。'+
        (v.team?'进场前请先看计分时间。':'可以先看攻略，再报名。'));
      button(nav,last?'看本周':'看上周',()=>{last=!last;redisplay();},'quiet');
      button(nav,'刷新赛程',refresh,'accept');
      button(nav,guideOrigin.panel==='board'?'返回分榜':'回到报名处',()=>{
        panel=guideOrigin.panel;last=guideOrigin.last;redisplay();
      },'quiet');
    }else if(panel==='souvenir'){
      const done=p.summerStories?.gala?.step===1,story=p.summerStories?.rings?.step===6;
      const {day,original,today,next,started}=v.closing,idx=giftIds.indexOf(next);
      const atStation=v.scene==='1'&&!p.visitOwner&&p.visitTeamId==null;
      const paid=body?.action==='souvenir',gift=paid?receipt.item:today;
      const count=giftIds.filter((_,i)=>owns(p,i)).length;
      $('title').textContent='奥运争霸赛 · 五彩环纪念家具';
      $('rules').textContent='每天登录到中央车站领一件 · 北京时间零点换日 · 五件名称、图样和领取次序为本机补作';
      const headline=el('div',null,'champion-date'),cabinet=el('div',null,'champion olympic-gifts');
      headline.append(el('b','2012 年 8 月 16 日至 20 日 · 闭幕纪念'),el('strong',
        date(day)+(original?' · 活动日':' · 本机重温')+'　已收集 '+count+' / 5'));
      list.append(headline);
      for(const [i,title] of souvenirs.entries()){
        const tile=el('article'),owned=owns(p,i),current=giftIds[i]===today;
        const available=!today&&i===idx;
        tile.append(img('../../life/showroom/gala-'+(i+1),'trophy'),el('strong',title),
          el('small',current?'今天已领':owned?'已拥有':available?'今天可领':i===idx?'明天可领':'待收集'));
        if(available||current)tile.className='today';
        cabinet.append(tile);
      }
      list.append(cabinet);
      const tip=!next?'五件已集齐，回小家布置吧！':today?'明天再来领'+souvenirs[idx]+'。':
        '今天可以在中央车站领取'+souvenirs[idx]+'，无需入队。';
      note((paid?(replayed?'已核对原收据 · ':'已收入小家仓库 · ')+souvenirs[giftIds.indexOf(gift)]+'\n':
        '巴拉布市长请地瓜做了这套家具。\n')+tip);
      if(next&&!today){
        if(atStation)button(nav,'领取'+souvenirs[idx],()=>check('免费领取'+souvenirs[idx]+'，放入小家仓库？',
          {action:'souvenir',item:next,ticket:v.ticket,confirmed:true,day},'每天一件，已有的不会重复送。'),'accept');
        else button(nav,'去中央车站',()=>go('closing','sports',true),'accept');
      }
      if(count){
        const id=gift||giftIds.find((item,i)=>owns(p,i));
        const target=done&&!started?'sportsDecor':'gala-'+id;
        button(nav,'回小家摆放',()=>go(target,'sports',true),'accept');
      }
      if(!original&&!started&&!done)button(nav,'去广场找地瓜',()=>go('sportsGala','sports',true),'quiet');
      button(nav,story?'回顾五彩环的秘密':'五彩环的秘密',()=>go('sportsStory','sports',true));
      button(nav,'刷新',refresh,'quiet');
      button(nav,souvenirFrom==='home'?'回报名处':souvenirFrom==='cups'?'回到五季总榜':'返回第五季',
        ()=>{panel=souvenirFrom;redisplay();},'quiet');
    }else if(panel==='cups'){
      const table=v.cups[key],focus=table.board.find(row=>row.id===cupTeam);
      const sheet=el('div',null,focus?'cup-detail':'scorecard overall');
      const tools=el('div',null,'stages');
      $('title').textContent=focus?nameOf(cupTeam)+' · 奖杯明细':'五季奖杯总榜';
      $('rules').textContent='本地重温 · 同一周只合计已结束场次的奖杯。第一季与总榜共用一份冠军礼。';
      button(tools,last?'看本周':'看上周',()=>{last=!last;redisplay();},'quiet');
      tools.append(el('strong',(last?'上周':'本周')+' · '+date(table.week)+' 至 '+date(table.ends-1)));
      if(focus){
        const trophies=el('div',null,'cups');
        focus.cups.forEach((n,i)=>trophies.append(el('span',medals[i]+' '+n)));
        tools.append(trophies);sheet.append(tools);
        for(const [i,schedule] of schedules(v).entries()){
          const line=el('section',null,'cup-round');
          line.append(el('b',seasonLabels[i]));
          for(const m of schedule[key].matches){
            const row=m.rows.find(r=>r.id===cupTeam);
            const medal=m.state==='closed'&&row.rank&&row.rank<=3?row.rank:0;
            const status=medal?medals[medal-1]:m.state==='waiting'?'未开始':m.state==='live'?'进行中':row.rank?'第 '+row.rank+' 名':'无成绩';
            const stage=button(line,'',()=>{
              panel='board';seasonIndex=i;section=m.id;cupTeam=null;guideChoice=null;redisplay();
            },'cup-stage medal-'+medal);
            stage.setAttribute('aria-label',m.name+' · '+status);
            stage.append(el('span',m.name),el('b',status));
          }
          sheet.append(line);
        }
        note('点比赛名回看当周分榜。并列名次同享奖杯，尚未结束的比赛暂不颁杯。');
        button(nav,'回到五季总榜',()=>{cupTeam=null;redisplay();},'accept');
      }else{
        souvenir(tools);
        tools.append(el('strong','已结束 '+table.closed+' / '+table.total+' 场','played'));sheet.append(tools);
        const head=el('div',null,'summary');
        head.append(el('b','先比金杯，再比银杯、铜杯'),el('strong',table.finished?
          table.winners.length?'第一名 · '+table.winners.map(nameOf).join('、'):'上周没有队伍得杯':'周四零点结算'));
        sheet.append(head);
        for(const row of table.board){
          const line=el('article',null,'score-row squad'+row.id+(v.team===row.id?' own':''));
          const cups=el('div',null,'cups');
          row.cups.forEach((num,i)=>cups.append(el('span',medals[i]+' '+num)));
          line.append(el('b',place(row.rank),'place'));
          const team=button(line,nameOf(row.id)+(v.team===row.id?' · 我':''),()=>{cupTeam=row.id;redisplay();},'cup-team');
          team.prepend(img(row.id,'cup-flag'));team.setAttribute('aria-label',nameOf(row.id)+'奖杯明细');
          line.append(cups);sheet.append(line);
        }
        const ready=waiting(v.finale);
        note(ready?'上周总冠军队员可以领四份奖励，点下方的总冠军礼查看。':'点队名查每场比赛的结果。没有成绩不颁杯，奖杯数全部相同时并列。');
        finale();
      }
      list.append(sheet);
      button(nav,'返回分榜',()=>{panel='board';cupTeam=null;redisplay();},'quiet');
      button(nav,'刷新奖杯',refresh,'quiet');
      button(nav,'回到报名处',back,'quiet');
    }else if(panel==='champion'||overall){
      $('title').textContent=overall?'五季总榜 · 总冠军礼':'争霸赛 · 冠军礼';
      $('rules').textContent='本地重温 · 周四结算，第一季和五季总榜每人每周合领一份。不会自动佩戴、换墙或孵化。';
      const table=overall?v.cups.last:season.last,cabinet=el('div',null,'champion');
      const team=table.winners.map(nameOf).join('、')||'暂无冠军';
      const headline=el('div',null,'champion-date');
      headline.append(el('b','上周 · '+date(table.week)+' 至 '+date(table.ends-1)),el('strong',team));
      list.append(headline);
      for(const [title,desc,art] of [
        ['奥运健将','永久称号 · 活动类','冠'],['冰冰凉世界','小家背景 · 30 天','../../UI/music-week/ice'],
        ['冰胡子','精灵蛋 · 手动孵化','../../UI/companions/classic/iceBeard'],['10,000 盒币','直接入账','币']
      ]){
        const row=el('article');
        row.append(art.length===1?el('i',art):img(art,'trophy'),el('strong',title),el('small',desc));
        cabinet.append(row);
      }
      list.append(cabinet);
      if(grand.claimed){
        note(isGift(body?.kind)?(replayed?'已核对收据，未重复发放。':'冠军礼已收下！')+'　当前余额 '+p.coins+' 盒币':
          (overall&&grand.via==='champion'?'已从第一季领取。':!overall&&v.finale.via==='finale'?'已从五季总榜领取。':'上周的冠军礼已领取。')+
          '称号在背包，冰胡子在孵化箱，背景在小家仓库。');
        for(const [label,target] of [['去佩戴称号','sportsTitle'],['去孵化箱','sportsEgg'],['去小家换墙','sportsWall']])
          button(nav,label,()=>go(target,'sports',true),'accept');
      }else if(grand.eligible){
        if(grand.needsStarter){
          note('你有一份冠军礼！请先选好免费初始精灵蛋，再回来领取，不会占用新手名额。');
          button(nav,'选择初始精灵',()=>go('sportsStarter','sports',true),'accept');
        }else{
          note('恭喜'+nameOf(v.team)+'！请在 '+date(season.now.ends)+' 零点前收下四份奖励。');
          button(nav,overall?'领取总冠军礼':'领取冠军礼',()=>claim(overall?'finale':'champion'),'accept');
        }
      }else note('上周结算前已经加入冠军队的全体成员，都能领取冠军礼。');
      button(nav,prizeOrigin.panel==='cups'?'回到五季总榜':'回到领奖台',()=>{
        panel=prizeOrigin.panel;last=prizeOrigin.last;redisplay();
      },'quiet');
    }else if(panel==='wheel'){
      $('title').textContent='奥运大转盘 · 领奖台';
      $('rules').textContent='本机重温 · 第一季有成绩每周可免费转一次，可补转上周。第一季和五季总榜共用一份上周冠军礼。';
      const table=season[key],station=v.scene==='1',rolled=prize.slot!==null;
      const wrap=el('div',null,'podium'),dial=el('div',null,'dial'),disk=el('div',null,'disk');
      const form=el('article',null,'paydesk'),header=el('div',null,'period');
      const spin=accepted&&body.kind==='wheel'&&!replayed;
      const angle=rolled?-45*prize.slot:0;
      disk.style.setProperty('--turn',angle+'deg');
      if(spin)disk.className+=' turning';
      v.prizes.wheel.forEach(({amount,odds},i)=>{
        const face=el('span',null,'sector');
        face.style.setProperty('--position',i*45+'deg');
        face.append(el('strong',amount),el('small',odds+'%'));
        disk.append(face);
      });
      dial.append(disk,el('strong',rolled?sectors[prize.slot]+' 晶':'盒晶','hub'));
      header.append(el('strong',(last?'上周':'本周')+'　'+date(table.week)+' 至 '+date(table.ends-1)));
      button(header,(last?'看本周':'看上周')+(count(last?'now':'last')?' · 有奖':''),()=>{last=!last;redisplay();},'quiet');
      form.append(header);
      for(const [i,m] of table.matches.entries()){
        const gift=prize.awards[i],row=el('div',null,'event-award');
        const rank=m.state==='waiting'?'未开始':m.state==='live'?'进行中':m.me.rank?place(m.me.rank):'未参赛';
        row.append(el('b',m.name),el('span',rank));
        if(gift.amount&&!gift.claimed)button(row,'领 '+gift.amount+' 盒晶',()=>claim(gift.id),'accept')
          .setAttribute('aria-label',m.name+'领取 '+gift.amount+' 盒晶');
        else row.append(el('strong',gift.claimed?'已领 '+gift.amount+' 盒晶':m.state!=='closed'?'结束后结算':m.me.rank?'未进前 500':'—'));
        form.append(row);
      }
      form.append(el('small','单场个人前 10 / 100 / 500 名分别得 3 / 2 / 1 盒晶。'));
      wrap.append(dial,form);list.append(wrap);
      if(accepted)showCredit();
      else note(!v.team?'先加入一支队伍，再参加第一季比赛赢取免费转盘机会。':rolled?
        (last?'上周':'本周')+'已转过，获得 '+sectors[prize.slot]+' 盒晶。':
        !prize.entered?(last?'上周第一季没有参赛成绩，不能补转。':'先在本周第一季比赛中取得活力丝带，再来转一次吧！')+
          (waiting(v.finale)?'上周的冠军礼可从下方领取。':''):
        station?'还有一次免费机会，最高可得 100 盒晶。':'带上本周或上周的第一季参赛成绩，去中央车站免费转一次。');
      if(!v.team)button(nav,'我要加入',quiz,'accept');
      else if(prize.entered&&!rolled){
        if(station)button(nav,'免费转一次',()=>claim('wheel'),'accept');
        else button(nav,'去车站转盘',()=>go(last?'wheel-last':'wheel','sports',true),'accept');
      }
      button(nav,'争霸赛分榜',board,'quiet');
      // Two winning boards share one weekly gift and one receipt.
      if(v.finale.eligible&&(!grand.eligible||v.finale.via==='finale'))finale();
      else champions();
      button(nav,'刷新领奖台',refresh,'quiet');
    }else if(panel==='board'){
      const selector=el('span',null,'seasons');
      selector.setAttribute('role','group');selector.setAttribute('aria-label','选择赛季');
      for(const [i,label] of seasonLabels.entries()){
        const tab=button(selector,label,()=>{
          if(seasonIndex===i)return;
          guideChoice=null;seasonIndex=i;section='';redisplay();
        },'tab');
        tab.setAttribute('aria-pressed',String(seasonIndex===i));
      }
      $('title').append(selector);
      // The local replay calendar puts two seasons in the same venue on
      // Saturday and Sunday. This is a view switch, never a trip or a signup.
      const parallel=dojo&&rush&&v.happy.current==='endurance'?[1,v.happy]:
        course&&v.diamonds.current==='treasure'?[3,v.diamonds]:null;
      if(!last&&parallel&&(index===4||index===parallel[0])){
        const [target,other]=index===4?parallel:[4,v.wings];
        const event=other.now.matches.find(m=>m.id===other.current);
        const shortcut=button($('title'),'同场 · '+event.name,()=>{
          guideChoice=null;seasonIndex=target;section='';redisplay();
        },'same-venue');
        shortcut.title='查看'+event.name+'分榜';
        guide(nav,'quiet');
      }else guide($('title'),'guide-open');
      if(index)$('rules').textContent='北京时间周四零点开始新一周 · '+currency+'独立计分，不参加第一季转盘与领奖。';
      if(index===4)$('rules').textContent='第五季 · 北京时间周四换周。采粉日期和倍率为本地推定，不参加第一季转盘和领奖。';
      const unit=[' 条',' 分',' 个',' 颗',' 个'][index];
      const current=last?season.last:season.now;
      const match=current.matches.find(m=>m.id===(section||season.current||current.matches[0].id));
      const tabs=el('div',null,'stages'),content=el('div',null,'scorecard');
      const range=el('strong',date(current.week)+' 至 '+date(current.ends-1));
      const switcher=button(tabs,last?'看本周':'看上周',()=>{last=!last;redisplay();},'quiet');
      switcher.setAttribute('aria-label',last?'看本周':'看上周');
      tabs.append(range);
      for(const m of [...current.matches,{id:'all',name:'奖杯总榜'}]){
        const key=button(tabs,m.name,()=>{section=m.id;guideChoice=null;redisplay();},'tab');
        key.setAttribute('aria-pressed',String(match?m===match:m.id==='all'));
      }
      button(tabs,'五季总榜',()=>{cupTeam=null;panel='cups';redisplay();},'aggregate');
      if(index===4)souvenir(tabs);
      content.append(tabs);
      const active=match?.state==='live',ready=!!v.team;
      const wingHint=last?'上周已结算。':active?'':match?.id==='pollen'?'现在不计分。':'当前可练习，不计分。';
      const labels={live:'进行中',waiting:'未开始',closed:'已结束'};
      const title=match?match.days+' · '+match.place+'　'+labels[match.state]:'依次比较金杯、银杯和铜杯';
      const personal=match?(ready?'我：'+match.me.points+unit+' · '+match.me.plays+(match.id==='endurance'?' 胜 · 连胜 '+match.me.streak:['friendship','tower','course'].includes(match.id)?' 胜':' 次')+' · '+place(match.me.rank):'还没有入队'):
       current.winners.length?'冠军：'+current.winners.map(nameOf).join('、'):last?'上周没有冠军':'本周结束后揭晓冠军';
      const summary=el('div',null,'summary');
      summary.append(el('b',title),el('strong',personal));content.append(summary);
      const points=match?match.rows:current.board,max=match?.rows[0].points||1;
      for(const row of points){
        const line=el('article',null,'score-row squad'+row.id+(v.team===row.id?' own':''));
        const team=el('span',nameOf(row.id)+(v.team===row.id?' · 我':''),'team');
        line.append(el('b',place(row.rank),'place'),team);
        if(match){
          const bar=el('span',null,'meter'),fill=el('i');
          fill.style.width=Math.min(100,row.points*100/max)+'%';bar.append(fill);
          line.append(bar);
        }else{
          const cups=el('div',null,'cups');
          row.cups.forEach((num,i)=>cups.append(el('span',medals[i]+' '+num)));
          line.append(cups);
        }
        line.append(el('strong',row.points+unit));content.append(line);
      }
      list.append(content);
      note(match?({
        pollen:'放飞蝴蝶到好友农场，回自己农场收花粉。多色花粉也计分，库存照常保留。\n本地重温 · 周二、周三同一赛段内放飞并收取。实收每份记 1 个勇气之翼。'+wingHint,
        course:'2012 年 8 月 12、13 日 · 在精灵小屋的试炼场闯关。每天前 5 次入场，胜利得关卡数 × 20 个勇气之翼。\n没有精灵可先领免费蛋。'+(active?'本地加次只得普通奖励，退出或落败也用掉一次。':wingHint),
        rush:'2012 年 8 月 10、11 日 · 道场挑战其他隐卫，或到使命之塔挑战怪物。每场实得经验 ÷ 10。\n本地保留一位小数，有经验的胜负都计。收徒、实时对战和重复领奖不计。'+wingHint,
        endurance:'双方在同站道场用昆塔装备实战。胜同级或更高级连得 10、20、30… 分。低一级少 1 分，最低 1 分。\n本地规则：胜低级从 10 分扣，保持连胜。负或平清零，退赛、断线不计。',
        bubbles:'在自己或好友的院子里扎梦想泡泡。每天前 30 个每个 1 颗钻，第 31 至 60 个每个 2 颗。\n第 61 至 100 个每个 3 颗，之后每个 5 颗。前 100 个还可得梦想值。北京时间零点重新累计。',
        treasure:'在精灵小屋点藏宝图，草地首奖青草露得 20 颗钻。试炼场闯关可得指南针。\n用 2 个指南针去湿地寻宝。赛段内领取药品、盒币、经验果、精灵蛋，各得 20、10、50、200 颗钻。',
        training:'在自己的跑跑车库点「训练」，选模式，完成后返回车库领取经验。每得 1 点小车经验得 10 颗友谊之钻。\n车库升级经验和比赛经验不计分。没有小车？先领取赛车装备。',
        tower:'在使命之塔选层，打败怪物或守卫。隐卫等级高于对手得 10 个圈圈，同级 20 个。\n对手每高一级再加 20 个。按开战等级计分。还没成为隐卫？先到密道找铁甲守卫。',
        delivery:'在自家农场点送货小车，选商人和批数。每赚 1 盒币得 1 个团结圈圈，不设积分上限。\n只计算宅急送的货款，普通出售、魔法水晶和任务奖励不计分。',
        friendship:'从精灵小屋的拜访簿去好友家，点击标有「友谊PK」的精灵。每胜一场得 10 个团结圈圈。\n想当陪练？开放拜访，培养仓库前六只精灵中的一只，再点「开放陪练」。',
        research:'在唛唛中选好友，参观车库。点好友的苹果车，再点「研发」，选自己的车参加。\n本地规则：只消耗自己的材料，回自己车库收车。周四零点前收取并保持好友关系，每辆得 10 分。',
        harvest:'在自家农场收获，实际入库每份得 10 分快乐之心，增产也计分，不设积分上限。',
        craft:'在自己的格子屋打造成品，家具越大，活力丝带越多。每款限做一件。',
        race:'参加正式小车挑战赛，第 1 至 5 名依次得 26、22、18、14、10 条活力丝带。',
        mirror:'打败镜像精灵获得等级 + 5 条丝带。每个光点每周计一次，复战不再发首胜奖。'
      })[match.id]:'每场前三名分获金杯、银杯、铜杯，单场并列会占用相应名次。');
      const wingEntry=!last&&ready&&index===4&&match?.id;
      if(wingEntry==='pollen'){
        button(nav,'去蝴蝶之家',()=>go('pollen','sports',true),'accept');
      }else if(wingEntry==='course'){
        button(nav,'去试炼场闯关',()=>go('course','sports',true),'accept');
        button(nav,'去精灵小屋',()=>go('nursery','sports',true),'quiet');
      }else if(wingEntry==='rush'){
        button(nav,'去道场切磋',()=>go('rush','sports',true),'accept');
        button(nav,'去使命之塔',()=>go('tower','sports',true),'accept');
        button(nav,'去密道找守卫',()=>go('towerGuard','sports',true),'quiet');
      }else if(active&&ready){
        const caption={bubbles:'去扎梦想泡泡',treasure:'去精灵寻宝',training:'去车库训练',tower:'去使命之塔选层',delivery:'去农产宅急送',friendship:'去小屋拜访好友',research:'打开唛唛选好友',endurance:'去道场挑战好友',harvest:'去自家农场',craft:'去打造家具',race:'去小车挑战赛',mirror:'找镜像精灵'};
        button(nav,caption[match.id],()=>go(match.id,'sports',true),'accept');
        if(match.id==='tower')button(nav,'去密道找守卫',()=>go('towerGuard','sports',true),'quiet');
        if(match.id==='research')button(nav,'回车库收车',()=>go('collectResearch','sports',true),'quiet');
        if(match.id==='mirror')button(nav,'去精灵小屋',()=>go('nursery','sports',true),'quiet');
      }else if(!ready)button(nav,'我要加入',()=>{
        if(index===4&&match&&section)guideChoice={index,id:match.id};
        quiz();
      },'accept');
      else if(season.current)button(nav,'查看当前比赛',board,'accept');
      if(ready&&!index)prizes();
      if(!match&&!index)champions();
      button(nav,'刷新分榜',refresh,'quiet');
      button(nav,'回到报名处',back,'quiet');
    }else if(v.team){
      panel='home';answers=[];
      const {id,name}=v.teams.find(row=>row.id===v.team);
      renderRoster(id);
      const wearing=p.outfit?.hat===id;
      note(body?'欢迎加入'+name+'！队帽已在公民背包里。':name+' · '+(wearing?'你已经戴好了队帽。':'去背包戴上队帽，和队友一起出发吧！'));
      button(nav,'争霸赛分榜',board,'accept');
      prizes();
      const cap=button(nav,'在背包查看队帽',()=>go(id,'sports',true),'accept');
      cap.prepend(img(id+'-0','cap'));
      button(nav,'刷新人数',refresh,'quiet');
    }else if(panel==='quiz'&&answers.length<v.questions.length){
      const i=answers.length,q=v.questions[i],page=el('article',null,'quiz');
      page.append(el('strong','入队问答　'+(i+1)+' / 3'),el('h2',q.title));
      const cards=el('div',null,'choices');
      q.choices.forEach((text,j)=>{
        const b=button(cards,text,()=>{answers.push(j);redisplay();});
        b.setAttribute('aria-label',text);
      });
      page.append(cards);list.append(page);
      note('没有标准答案，选你最想做的事吧。');
      if(i)button(nav,'上一题',()=>{answers.pop();redisplay();},'quiet');
      button(nav,'回到报名处',back,'quiet');
      cards.children[0].focus();
    }else if(panel==='quiz'){
      const id=pick(v.questions,answers),team=v.teams.find(row=>row.id===id);
      renderRoster(id,true);
      note('你最适合'+team.name+'！确认后领取'+team.color+'色队帽，不会自动换装。加入后不能换队。');
      const join=button(nav,'确认加入'+team.name,()=>sendJoin(),'accept');
      join.prepend(img(id+'-0','cap'));
      button(nav,'重新答题',quiz,'quiet');
      button(nav,'暂不加入',back,'quiet');
    }else{
      renderRoster(null);
      note('四位队长在等你！回答三道小问题，看看自己最适合哪一队。');
      button(nav,'我要加入',quiz,'accept');
      button(nav,'争霸赛分榜',board,'quiet');
      button(nav,'刷新人数',refresh,'quiet');
    }
    button(nav,'返回场景',()=>go(),'quiet');
    function sendJoin(){return send({action:'join',ticket:v.ticket,answers:[...answers]});}
  }
  root.BoxCounter({path:'/api/sports',verify,draw,onLoad,changes:(_,body)=>body.action==='join'||body.action==='souvenir'||isGift(body.kind),watch:p=>[p.outfit?.hat,p.inventory?.caps,p.athlete,p.summerStories?.gala,p.summerStories?.rings,p.inventory?.furniture]});
})(window);
