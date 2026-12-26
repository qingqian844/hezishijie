// 感恩盒帽 · 画纸和展示墙复用画室，参赛期次与投票回执分开核对。
(function(root){
  'use strict';
  const $=id=>document.getElementById(id),day=86400000,zone=28800000;
  const valid=t=>Number.isSafeInteger(t)&&t>=0&&t<253402272000000;
  const stamp=t=>new Date(t+zone).toISOString().slice(0,10).replace(/-/g,'.');
  const open=y=>Date.UTC(y,9,25)-zone;
  function calendar(r){
    if(!valid(r?.start))return false;
    const y=new Date(r.start+zone).getUTCFullYear(),year=r.start<open(y)?y-1:y;
    const turn=(r.start-open(year))/(28*day);
    return Number.isInteger(turn)&&turn>=0&&turn<=12&&r.annual===(turn===0)&&
      r.end===r.start+14*day&&r.resultsAt===r.start+20*day+60000&&r.hatAt===r.start+28*day&&
      r.next===(turn===12?open(year+1):r.hatAt);
  }
  function grade(n){
    if(!Number.isSafeInteger(n)||n<1||n>15)return null;
    if(n===1)return ['特等奖',5000,5];
    if(n<=3)return ['一等奖',4000,10];
    return [n<=6?'二等奖':'三等奖',0,0];
  }
  const paperId=id=>typeof id==='string'&&/^thx_[0-9a-f]{24}$/.test(id);
  function printed(p,w){
    const id=w.thanks.hatId,caps=p?.inventory?.caps;
    if(!paperId(id)||!Array.isArray(caps))return false;
    const hits=caps.filter(item=>Array.isArray(item)&&item[0]===id);
    return hits.length===1&&hits[0][1]===w.hatName&&hits[0][2]===0&&hits[0][3]==='Infinity'&&hits[0][4]==='thanks-v1';
  }
  function validHat(r,body,entry){
    const {profile:p,work:w,receipt:c}=r;
    if(!same(w,entry)||!w.mine||entry.thanks.place!==1||entry.thanks.hatId!==null||
       w.thanks.place!==1||w.thanks.votes!==entry.thanks.votes||w.id!==body.id||
       w.thanks.start!==body.period||!c||typeof r.replayed!=='boolean'||!printed(p,w))return false;
    return p.account===r.account&&p.scene===r.scene&&p.server===r.server&&
      c.id===body.id&&c.period===body.period&&c.place===1&&c.hatId===w.thanks.hatId&&
      valid(c.claimedAt)&&c.claimedAt>=w.thanks.hatAt&&c.claimedAt<=w.thanks.serverTime&&
      Number.isSafeInteger(c.station)&&c.station>=1&&c.station<=50&&(r.replayed||c.station===p.server);
  }
  function ranking(w){
    const c=w.thanks;
    if(w.mine&&c.place===1){
      if(c.hatId!==null&&(!paperId(c.hatId)||c.serverTime<c.hatAt))return false;
    }else if(c.hatId!==undefined)return false;
    if(c.announced===undefined||c.announced===true&&c.place===null){
      return (c.announced===undefined?c.place===undefined:c.serverTime>=c.resultsAt&&w.state==='approved')&&
        c.grade===undefined&&c.coins===undefined&&c.quantity===undefined&&c.claimed===undefined;
    }
    const a=grade(c.place);
    return !!a&&c.announced===true&&w.state==='approved'&&c.serverTime>=c.resultsAt&&c.votes>0&&
      c.grade===a[0]&&c.coins===a[1]&&c.quantity===a[2]&&
      (w.mine&&a[2]?typeof c.claimed==='boolean':c.claimed===undefined);
  }
  function wands(p){
    if(!Array.isArray(p?.inventory?.items))return -1;
    let n=0;
    for(const row of p.inventory.items)if(row?.[1]==='scepter'){
      const count=row[3]===undefined?1:row[3];
      if(!Number.isSafeInteger(count)||count<1||row[2]!==3)return -1;
      n+=count;
    }
    return n<=1000000?n:-1;
  }
  function validPrize(r,body,entry){
    const {profile:p,work:w,receipt:c}=r;
    if(!same(w,entry)||!w.mine||entry.thanks.claimed!==false||w.thanks.claimed!==true||
       w.id!==body.id||w.thanks.start!==body.period||entry.thanks.place!==w.thanks.place||
       entry.thanks.votes!==w.thanks.votes||!c||typeof r.replayed!=='boolean')return false;
    const a=w.thanks;
    return p?.account===r.account&&p.server===r.server&&p.scene===r.scene&&
      c.id===body.id&&c.period===a.start&&c.place===a.place&&c.grade===a.grade&&c.votes===a.votes&&
      c.coins===a.coins&&c.prop==='scepter'&&c.quantity===a.quantity&&
      Number.isSafeInteger(c.station)&&c.station>=1&&c.station<=50&&
      valid(c.claimedAt)&&c.claimedAt>=a.resultsAt&&c.claimedAt<=a.serverTime&&
      Number.isSafeInteger(c.coinsBefore)&&c.coinsBefore>=0&&c.coinsAfter===c.coinsBefore+c.coins&&c.coinsAfter<=1e9&&
      Number.isSafeInteger(c.owned)&&c.owned>=c.quantity&&c.owned<=1e6&&
      Number.isSafeInteger(p.coins)&&p.coins>=0&&p.coins<=1e9&&wands(p)>=0&&
      (r.replayed||c.station===p.server&&p.coins===c.coinsAfter&&wands(p)===c.owned);
  }
  function drawing(w){
    const c=w?.thanks;
    return w?.topic==='thanks'&&calendar(c)&&ranking(w)&&!w.contest&&!w.olympicPrize&&!w.springHat&&
      typeof w.id==='string'&&!!w.id&&typeof w.mine==='boolean'&&Array.isArray(w.content)&&
      typeof w.hatName==='string'&&/^[\p{L}\p{N} ·-]{1,12}$/u.test(w.hatName)&&/\p{L}/u.test(w.hatName)&&
      valid(w.submittedAt)&&w.submittedAt>=c.start&&w.submittedAt<c.end&&valid(c.serverTime)&&c.serverTime>=w.submittedAt&&
      Number.isSafeInteger(c.votes)&&c.votes>=0&&['open','here','used'].includes(c.ballot)&&
      (w.state==='approved'||w.mine&&['pending','rejected'].includes(w.state)&&c.votes===0)&&
      (c.ballot!=='here'||!w.mine&&c.votes>0)&&(c.serverTime>=c.end||!c.votes&&c.ballot==='open');
  }
  const canVote=w=>drawing(w)&&!w.mine&&w.thanks.ballot==='open'&&
    w.thanks.serverTime>=w.thanks.end&&w.thanks.serverTime<w.thanks.resultsAt;
  const same=(a,b)=>drawing(a)&&drawing(b)&&a.id===b.id&&a.mine===b.mine&&a.hatName===b.hatName&&
    a.thanks.start===b.thanks.start&&a.submittedAt===b.submittedAt&&JSON.stringify(a.content)===JSON.stringify(b.content);
  root.BoxThanksContest=function({perform,go,list,choose,view,show,current,ready,confirmAction,host,owner}){
    let round;
    function reply(r,body){
      const {work:w,receipt:c}=r;
      if(body?.action==='thanksRules')return calendar(r.round)&&valid(r.serverTime)&&
        r.serverTime>=r.round.start&&r.serverTime<r.round.next&&!r.profile&&!w&&!c;
      if(Boolean(r.honors)!==Boolean(body?.honors)||r.honors&&(!Array.isArray(r.works)||r.works.some(v=>!v.thanks?.place)))return false;
      if(r.works?.some(v=>v.topic==='thanks'||v.thanks?!drawing(v):body?.topic==='thanks'))return false;
      if((w?.topic==='thanks'||w?.thanks)&&!drawing(w))return false;
      if(body?.action==='view'&&current()?.topic==='thanks'&&current().id===body.id&&
          (!same(w,current())||w.mine&&r.profile))return false;
      if(body?.action==='submit'&&(body.topic==='thanks'||w?.topic==='thanks')){
        return body.topic==='thanks'&&drawing(w)&&w.mine&&w.hatName===body.hatName&&w.thanks.start===body.period&&
          typeof r.replayed==='boolean'&&JSON.stringify(w.content)===JSON.stringify(body.content);
      }
      if(body?.action==='claimThanksHat')return validHat(r,body,current());
      if(body?.action==='claimThanks')return validPrize(r,body,current());
      if(body?.action!=='voteThanks')return true;
      return canVote(current())&&same(w,current())&&w.id===body.id&&w.thanks.start===body.period&&
        w.thanks.ballot==='here'&&!r.profile&&typeof r.replayed==='boolean'&&c?.id===w.id&&c.period===body.period&&
        valid(c.votedAt)&&c.votedAt>=w.thanks.end&&c.votedAt<w.thanks.resultsAt&&c.votedAt<=w.thanks.serverTime;
    }
    function poster(){
      return perform({action:'thanksRules'},({round:r,serverTime:t})=>{
        round=r;go('thanks');
        $('visitCandle').hidden=!owner;
        const enter=t<r.end,vote=!enter&&t<r.resultsAt;
        $('thanksPhase').textContent=(r.annual?'感恩专场':'本机重温')+'　·　'+(enter?'正在收稿':vote?'正在投票':'投票已结束')+'　·　北京时间';
        $('thanksDates').textContent='投稿　'+stamp(r.start)+' 至 '+stamp(r.end-1);
        $('thanksVoteDate').textContent='投票　'+stamp(r.end)+' 至 '+stamp(r.resultsAt)+' 00:01 前';
        $('joinThanks').disabled=!enter;
        $('showThanks').textContent=vote?'去投票':'看参赛作品';
        $(enter?'joinThanks':'showThanks').focus();
      });
    }
    function prizes(w){
      const c=w.thanks,take=$('takeThanks');
      const hat=$('takeThanksHat');
      hat.hidden=take.hidden=true;
      if(!c?.announced)return;
      if(!c.place){
        $('thanksState').textContent='本期投票已结束。这次没有上榜，谢谢你的参与。';
        return;
      }
      $('thanksScore').textContent=c.grade+' · 第 '+c.place+' 名 · '+c.votes+' 票';
      let line=stamp(c.start)+' 期';
      if(c.ballot==='here')line+=' · 你投给了它';
      if(c.quantity){
        if(c.claimed)line+=' · 已领';
        line+='\n魔法权杖 × '+c.quantity+' ＋ '+c.coins+' 盒币';
        if(c.place===1){
          const early=c.serverTime<c.hatAt;
          if(w.mine&&owner){
            hat.hidden=false;
            hat.textContent=early?'查看发放状态':c.hatId?'去背包看盒帽':'领取自创盒帽';
          }
          if(early||!w.mine)line+='\n'+stamp(c.hatAt)+' 发自创帽';
        }
      }else line+='\n原公告没有列出这档奖品，保留名次。';
      $('thanksState').textContent=line;
      if(w.mine&&c.quantity&&owner){
        take.hidden=!!c.claimed&&wands(host.BoxAPI.getProfile())<1;
        take.textContent=c.claimed?'去背包看权杖':'领取权杖和盒币';
      }
    }
    $('takeThanksHat').onclick=()=>{
      const w=current();
      if(!owner||!ready('view')||!drawing(w)||!w.mine||w.thanks.place!==1)return;
      const {id,thanks:c}=w;
      if(c.serverTime<c.hatAt){
        return perform({action:'view',id},r=>{
          view(r.work);
          if(r.work.thanks.serverTime<c.hatAt)show('自创盒帽从 '+stamp(c.hatAt)+' 起发放。');
        });
      }
      if(c.hatId){
        if(!printed(host.BoxAPI.getProfile(),w))return show('请重新打开画室确认背包。',true);
        return confirmAction('去背包将关闭画室。请先保存未投稿的画稿。','去背包',()=>{
          if(ready('view')&&printed(host.BoxAPI.getProfile(),w))
            host.postMessage({type:'box-world:journey-go',rule:'thanksHat',destination:c.hatId,
              target:{scene:owner.scene,account:owner.account,server:owner.server}},location.origin);
        });
      }
      const note='把《'+w.hatName+'》做成可以戴的自创盒帽吗？本机会按画稿裁出轮廓。撤回或退回后只保留纪念图样。';
      confirmAction(note,'领取自创盒帽',()=>perform({action:'claimThanksHat',id,period:c.start,confirmed:true},r=>{
        view(r.work);
        show((r.replayed?'已查回原收据。':'自创盒帽已放入背包！')+'去公民背包点《'+r.work.hatName+'》就能戴上。');
      }));
    };
    $('takeThanks').onclick=()=>{
      const w=current();
      if(!owner||!ready('view')||!drawing(w)||!w.mine||!w.thanks.quantity)return;
      const {id,thanks:c}=w;
      if(c.claimed){
        if(wands(host.BoxAPI.getProfile())<1)return;
        return confirmAction('去背包将关闭画室。请先保存未投稿的画稿。','去背包',()=>{
          if(ready('view')&&wands(host.BoxAPI.getProfile())>0)
            host.postMessage({type:'box-world:journey-go',rule:'thanksPrize',destination:'scepter',
              target:{scene:owner.scene,account:owner.account,server:owner.server}},location.origin);
        });
      }
      const note='《'+w.hatName+'》获'+c.grade+'，收下 '+c.quantity+' 个魔法权杖和 '+c.coins+' 盒币吗？';
      confirmAction(note,'确认领奖',()=>perform({action:'claimThanks',id,period:c.start,confirmed:true},r=>{
        view(r.work);
        const q=r.receipt;
        show((r.replayed?'已查回原收据。':'领奖成功！')+'盒币 '+q.coinsBefore+' → '+q.coinsAfter+'，领奖后魔法权杖共 '+q.owned+' 个。');
      }));
    };
    let awards=false;
    function gallery(on){
      awards=on;
      $('honorsThanks').textContent=on?'返回全部作品':'历届获奖榜';
      $('honorsThanks').setAttribute('aria-pressed',String(on));
      $('thanksWallTitle').textContent=on?'感恩盒帽获奖榜':'给喜欢的盒帽投票';
      $('thanksHelp').textContent=on?'本机按票数排名。同票时先达到该票数的作品在前。':'截稿后打开画稿，选其他作者的一顶盒帽投票。';
    }
    $('honorsThanks').onclick=()=>{if(ready('wall'))list(false,1,'thanks',!awards);};
    function panel(w){
      const c=w.thanks;
      $('thanksPanel').hidden=!c;
      if(!c)return;
      $('thanksScore').textContent=stamp(c.start)+' 期'+(w.state==='approved'?' · '+c.votes+' 票':'');
      $('thanksState').textContent=w.state==='pending'?'审核通过后可展出。':w.state==='rejected'?'已退回，截稿前可重新参赛。':
        (c.ballot==='here'?'你投给了它。':'')+(c.serverTime<c.end?stamp(c.end)+' 开始投票。':
        c.serverTime>=c.resultsAt?'本期投票已结束。':w.mine?'其他小画家可以为它投票。':
        c.ballot==='used'?'已投给本期其他作品。':c.ballot==='here'?'本期已投票。':'本期只有一票，投出后不能改选。');
      $('voteThanks').hidden=!canVote(w);
      $('refreshThanks').hidden=w.state==='rejected'||!!c.announced;
      prizes(w);
      $('refreshThanks').textContent=w.state==='pending'?'刷新审核结果':'刷新票数';
    }
    $('thanksEvent').onclick=$('thanksRules').onclick=poster;
    $('thanksTopic').onclick=()=>list(undefined,1,'thanks');
    $('showThanks').onclick=()=>list(false,1,'thanks');
    $('visitCandle').onclick=()=>{
      if(!owner||!ready('thanks'))return;
      confirmAction('前往白蚁窝的蚂蚁商城看看爱心烛焰？离开画室前，请先保存未投稿的画稿。','去蚂蚁商城',()=>{
        if(ready('thanks'))host.postMessage({type:'box-world:journey-go',rule:'candle',destination:'termitarium',
          target:{scene:owner.scene,account:owner.account,server:owner.server}},location.origin);
      });
    };
    $('joinThanks').onclick=()=>{
      if(ready('thanks')&&round&&!$('joinThanks').disabled)choose(round);
    };
    $('leaveThanks').onclick=()=>{if(ready('thanks'))choose(null);};
    $('refreshThanks').onclick=()=>{
      const entry=current();
      if(!ready('view')||!drawing(entry)||entry.state==='rejected')return;
      perform({action:'view',id:entry.id},r=>view(r.work));
    };
    $('voteThanks').onclick=()=>{
      const entry=current();
      if(!ready('view')||!canVote(entry))return;
      const {id,hatName,thanks:{start:period}}=entry;
      confirmAction('要把 '+stamp(period)+' 期的一票投给《'+hatName+'》吗？投出后不能改选。','确定投票',()=>{
        perform({action:'voteThanks',id,period,confirmed:true},r=>{
          view(r.work);
          show(r.replayed?'已查回原投票，没有重复计票。':'投票成功！这顶盒帽现在有 '+r.work.thanks.votes+' 票。');
        });
      });
    };
    return {reply,panel,gallery};
  };
})(window);
