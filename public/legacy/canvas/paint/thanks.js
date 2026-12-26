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
  function drawing(w){
    const c=w?.thanks;
    return w?.topic==='thanks'&&calendar(c)&&!w.contest&&!w.olympicPrize&&!w.springHat&&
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
  root.BoxThanksContest=function({perform,go,list,choose,view,show,current,ready,confirmAction}){
    let round;
    function reply(r,body){
      const {work:w,receipt:c}=r;
      if(body?.action==='thanksRules')return calendar(r.round)&&valid(r.serverTime)&&
        r.serverTime>=r.round.start&&r.serverTime<r.round.next&&!r.profile&&!w&&!c;
      if(r.works?.some(v=>v.topic==='thanks'||v.thanks?!drawing(v):body?.topic==='thanks'))return false;
      if((w?.topic==='thanks'||w?.thanks)&&!drawing(w))return false;
      if(body?.action==='view'&&current()?.topic==='thanks'&&current().id===body.id&&
          (!same(w,current())||w.mine&&r.profile))return false;
      if(body?.action==='submit'&&(body.topic==='thanks'||w?.topic==='thanks')){
        return body.topic==='thanks'&&drawing(w)&&w.mine&&w.hatName===body.hatName&&w.thanks.start===body.period&&
          typeof r.replayed==='boolean'&&JSON.stringify(w.content)===JSON.stringify(body.content);
      }
      if(body?.action!=='voteThanks')return true;
      return canVote(current())&&same(w,current())&&w.id===body.id&&w.thanks.start===body.period&&
        w.thanks.ballot==='here'&&!r.profile&&typeof r.replayed==='boolean'&&c?.id===w.id&&c.period===body.period&&
        valid(c.votedAt)&&c.votedAt>=w.thanks.end&&c.votedAt<w.thanks.resultsAt&&c.votedAt<=w.thanks.serverTime;
    }
    function poster(){
      return perform({action:'thanksRules'},({round:r,serverTime:t})=>{
        round=r;go('thanks');
        const enter=t<r.end,vote=!enter&&t<r.resultsAt;
        $('thanksPhase').textContent=(r.annual?'感恩专场':'本机重温')+'　·　'+(enter?'正在收稿':vote?'正在投票':'投票已结束')+'　·　北京时间';
        $('thanksDates').textContent='投稿　'+stamp(r.start)+' 至 '+stamp(r.end-1);
        $('thanksVoteDate').textContent='投票　'+stamp(r.end)+' 至 '+stamp(r.resultsAt)+' 00:01 前';
        $('joinThanks').disabled=!enter;
        $('showThanks').textContent=vote?'去投票':'看参赛作品';
        $(enter?'joinThanks':'showThanks').focus();
      });
    }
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
      $('refreshThanks').hidden=w.state==='rejected';
      $('refreshThanks').textContent=w.state==='pending'?'刷新审核结果':'刷新票数';
    }
    $('thanksEvent').onclick=$('thanksRules').onclick=poster;
    $('thanksTopic').onclick=()=>list(undefined,1,'thanks');
    $('showThanks').onclick=()=>list(false,1,'thanks');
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
    return {reply,panel};
  };
})(window);
