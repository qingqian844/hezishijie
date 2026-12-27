// 画室沿用当前画纸。活动稿只进独立评审箱，普通展示墙和推推投票各自确认。
(function(root){
  'use strict';
  const $=id=>document.getElementById(id);
  const year=t=>new Date(t+28800000).getUTCFullYear()+' 年';
  const phase={submit:'正在收稿',vote:'正在投票',result:'结果已公布'};
  const route='/api/summer-design';
  const rewind=period=>({action:'read',period,page:1});
  const canJoin=v=>!!v&&v.phase==='submit'&&v.period===v.current&&!v.mine;
  const canRemove=v=>!!v?.mine?.art&&['pending','approved'].includes(v.mine.state);
  const messages={
    FORM:'画稿和确认信息不符，请重新打开核对。',AUTH_REQUIRED:'请重新登录后再进入画室。',
    ROOM:'画室连接已变化，请重新进入核对。',PLACE:'请在盒子书屋画室操作。',
    DATE:'本期已变，请刷新后核对日期。',STALE:'参赛状态已变化，请刷新后核对。',
    CONFLICT:'请刷新查看自己的参赛画。',PHASE:'当前已过投稿时间，请刷新查看。',
    ENTERED:'这一期已经投过稿，请刷新核对。',GONE:'画稿状态已变，请刷新核对。',
    PAUSE:'暂时不能投稿或撤回，请稍后再试。'
  };
  function own(v){
    const m=v.mine,end=v.phase==='result';
    if(!m)return canJoin(v)?['画一辆夏天的车吧','设计适合夏天出行的交通工具。可以沿用画纸上的笔迹，确认前不会投稿。']:
      ['本期没有投稿',end?'这一期已结束，可以去推推看本机票选结果。':'已截止收稿。现在可以去推推看参赛画。'];
    if(m.state==='rejected')return ['我的画 · 已退稿','画稿不会展出，本期无法重新投稿。'];
    if(m.state==='pending')return [end?'我的画 · 未参评':'我的画 · 待审核',end?'本期评选已结束，这张画未参加投票。':'仅你和本机主持人可看。审核通过后，从 7 月 25 日起在推推匿名展出。'];
    const rank=m.rank===1&&v.winners>1?'并列第一':m.rank?'第 '+m.rank+' 名':'未入榜';
    if(m.state==='withdrawn')return ['我的画 · 已撤回',m.rank?'原榜保留，本机'+rank+'，共 '+m.votes+' 票。':'画稿已撤下，本期无法重新投稿。'];
    if(end)return ['我的画 · 本机'+rank,'本期共收到 '+m.votes+' 票。'+(m.rank?'同票并列，撤下画稿保留原名次。':'零票不排名。')];
    return v.phase==='vote'?['我的画 · 展出中','本期已收到 '+m.votes+' 票。8 月 15 日公布结果。']:
      ['我的画 · 已通过审核','7 月 25 日起在推推匿名展出，届时开放投票。'];
  }
  root.BoxSummerContest=function({owner,go,show,confirmAction,setBusy,active,signal,ready,choose}){
    if(!owner||owner.scene!=='paintingRoom')return;
    const who={account:owner.account,scene:owner.scene,server:owner.server};
    const pending=new Map();
    let page=null,mode=null,returnTo=null,stale=false;
    const here=()=>!signal.aborted&&active(who);
    const at=screen=>{
      if(!ready(screen))return false;
      if(!here()){expired();return false;}
      return true;
    };
    const yearMenu=$('summerYear'),sketch=$('summerSketch'),preview=$('summerPreview');
    function screen(where){
      $('summer').hidden=where!=='summer';
      $('summerEvent').setAttribute('aria-pressed',String(!!mode));
      if(where!=='summer')sketch.replaceChildren();
    }
    function unpreview(){
      if(!returnTo)return;
      preview.hidden=true;preview.replaceChildren();returnTo.focus();returnTo=null;
    }
    function expired(){
      if(returnTo)$('no').click();
      page=null;stale=true;pending.clear();preview.replaceChildren();sketch.replaceChildren();yearMenu.replaceChildren();
      $('summerState').textContent=$('summerNote').textContent=$('summerVote').textContent='';
      $('summer').hidden=true;
      if(!signal.aborted)show('连接已变化，请重新进入画室核对。',true);
    }
    root.parent.addEventListener?.('box:profile',()=>{
      if((page||mode||returnTo)&&!here())expired();
    },{signal});
    function paint(v){
      const [title,note]=own(v),m=v.mine;
      yearMenu.replaceChildren();
      for(const t of [v.current,...v.periods]){
        const item=document.createElement('option');
        item.value=String(t);item.textContent=year(t)+(t===v.current?' · 本期':'');yearMenu.append(item);
      }
      yearMenu.value=String(v.period);yearMenu.disabled=!v.periods.length;
      $('summerPhase').textContent='每年本机重温 · 北京时间 · '+phase[v.phase];
      ['summerDrawing','summerVoting','summerResult'].forEach((id,i)=>
        $(id).setAttribute('aria-current',v.phase===['submit','vote','result'][i]?'step':'false'));
      $('summerState').textContent=title;$('summerNote').textContent=note;
      $('summerVote').textContent=v.vote?(v.vote.counted?'你已投出本期的一票。':'所投画稿已撤回，本期投票名额已用。'):
        v.phase==='vote'?'你还可以给其他作者投一票。':'';
      $('summerCup').hidden=!!m?.art;sketch.hidden=!m?.art;sketch.replaceChildren();
      if(m?.art)sketch.append(root.BoxStrokes.paper(m.art,year(v.period)+'我的参赛画'));
      const retry=pending.has(v.period);
      $('retrySummer').hidden=!retry;
      $('joinSummer').hidden=retry||!canJoin(v);
      $('joinSummer').textContent=mode?'继续设计':'参加设计';
      $('withdrawSummer').hidden=retry||!canRemove(v);
    }
    function status(body,replayed){
      if(replayed)return '已核对原单，没有重复操作。';
      return body.action==='submit'?'投稿成功，画稿已交给主持人审核。':'参赛画已撤回，画纸仍在。';
    }
    async function request(body){
      if(!ready('summer')&&!ready('edit'))return;
      if(!here()){expired();return;}
      const write=body?.confirmed===true;
      setBusy(true);show('');
      let focus;
      try{
        const {validDesign}=await import('./summer-check.js?v=video-679');
        if(!here()){expired();return;}
        if(typeof validDesign!=='function'){
          show('请重新打开画室，载入参赛规则。',true);return;
        }
        if(write)pending.set(body.period,body);
        const data=await root.BoxAPI.request(route+(body?'/action':''),{
          ...(body?{method:'POST',body}:{}),adoptProfile:false,signal
        });
        if(!here()){expired();return;}
        if(!validDesign(data,who,body)){
          show('未核对到本期原单，请在「清凉夏天」刷新。',true);
          if(page&&!$('summer').hidden)paint(page);
          return;
        }
        const v=data.summerDesign,held=pending.get(v.period);
        // 回执丢失后，重新读到已投稿或已下架即可停下。其余只允许原单重试。
        if(write||held&&(held.action==='submit'?v.mine:!canRemove(v)))pending.delete(v.period);
        if(mode&&v.period===v.current){
          mode=mode.period===v.period&&canJoin(v)?v:null;stale=false;
        }
        page=v;go('summer');paint(v);
        if(write)show(status(body,data.replayed));
        focus=!$('retrySummer').hidden?'retrySummer':!$('joinSummer').hidden?'joinSummer':'refreshSummer';
      }catch(error){
        if(!here()){expired();return;}
        const code=String(error?.code||''),key=code.replace(/^SUMMER_DESIGN_/,'');
        if(write&&(/^SUMMER_DESIGN_/.test(code)||['PAINT_DRAWING','MODERATION_MUTED'].includes(code))){
          pending.delete(body.period);
          if(body.action==='submit')stale=['STALE','DATE','PHASE','ENTERED','CONFLICT'].includes(key);
        }
        if(page&&!$('summer').hidden)paint(page);
        show(messages[key]||(code==='PAINT_DRAWING'?'请先检查画纸上的笔迹。':
          code==='MODERATION_MUTED'?'当前无法投稿。':write?'未确认原单，点「清凉夏天」核对后再试。':'暂时读不到参赛记录，请稍后重试。'),true);
      }finally{
        if(!signal.aborted){
          setBusy(false);
          if(focus&&here())$(focus).focus();
        }
      }
    }
    function order(v,action,extra){
      const requestId=Array.from(crypto.getRandomValues(new Uint8Array(16)),n=>n.toString(16).padStart(2,'0')).join('');
      return {action,owner:who.account,server:who.server,scene:who.scene,
        period:v.period,ticket:v.ticket,version:v.version,requestId,confirmed:true,...extra};
    }
    function confirm(body,button){
      const submit=body.action==='submit',retry=body===pending.get(body.period);
      const art=submit?body.content:page.mine.art;
      const note=submit?'审核通过后，画稿从 7 月 25 日起在推推匿名展出。请勿画个人信息。每期一稿，退稿或撤回后不可再交。':
        '撤回后无法恢复或补交。公布前撤回会作废所获选票，投票名额不退。公布后只下架画稿，原榜保留。';
      confirmAction(year(body.period)+'「清凉夏天」'+(submit?'投稿':'撤回')+'。'+note+
        (retry?'若上次未送达，这次会继续办理。':''),
        retry?'确认重试':submit?'确认投稿':'确认撤回',()=>request(body));
      returnTo=$(button);preview.replaceChildren(root.BoxStrokes.paper(art,'本次'+(submit?'投稿':'撤回')+'预览'));preview.hidden=false;
    }
    function submit(content){
      if(!at('edit')||!canJoin(mode))return;
      const held=pending.get(mode.period);
      if(stale||held&&(held.action!=='submit'||JSON.stringify(held.content)!==JSON.stringify(content))){
        show('请点「清凉夏天」核对上一张画稿，画纸仍在。',true);return;
      }
      confirm(held||order(mode,'submit',{content:JSON.parse(JSON.stringify(content)),forReview:true}),'submit');
    }
    const entry=$('summerEvent');entry.hidden=false;
    entry.onclick=()=>{if(ready('edit'))request();};
    yearMenu.onchange=()=>{
      if(!at('summer')||!page)return;
      const period=Number(yearMenu.value);yearMenu.value=String(page.period);
      if(period!==page.period&&(period===page.current||page.periods.includes(period)))
        request(period===page.current?undefined:rewind(period));
    };
    $('refreshSummer').onclick=()=>{if(ready('summer')&&page)request(page.period===page.current?undefined:rewind(page.period));};
    $('joinSummer').onclick=()=>{
      if(!at('summer')||!canJoin(page)||$('joinSummer').hidden)return;
      mode=page;stale=false;choose(true);
    };
    $('leaveSummer').onclick=()=>{if(at('summer')){mode=null;choose(false);}};
    $('withdrawSummer').onclick=()=>{
      if(!at('summer')||!canRemove(page)||$('withdrawSummer').hidden)return;
      confirm(order(page,'withdraw',{id:page.mine.id}),'withdrawSummer');
    };
    $('retrySummer').onclick=()=>{
      if(!at('summer')||!page||$('retrySummer').hidden)return;
      const held=pending.get(page.period);
      if(held)confirm(held,'retrySummer');
    };
    return {screen,unpreview,submit,selected:()=>!!mode,off:()=>{mode=null;}};
  };
})(window);
