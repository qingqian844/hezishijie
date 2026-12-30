/* 作品投稿、审阅状态及展厅。画稿只存笔迹，参赛盒帽另存名称。所有文字走 textContent。 */
(function(root){
  'use strict';
  const $=id=>document.getElementById(id);
  const states={pending:'待审核 · 仅自己可见',rejected:'已退回 · 仅自己可见',approved:'已展示',lesson:'示范作品'};
  root.BoxStudio=function({channel,draw,editor,preview,afterSubmission,topics}){
    const host=root.parent,api=root.BoxAPI,owner=host===root?null:host.BoxAPI?.getProfile?.(),lifetime=new AbortController();
    const painting=channel==='paint';
    let honorWall=false,gratitude=null,designing=false,station=owner?.server,drawingFor=null,shown=null;
    const grade=work=>{
      if(!painting||work?.topic!=='olympic'||work.state!=='approved')return '';
      const kind=work.olympicPrize?.kind;
      return kind==='grand'?'特等奖':kind==='merit'?'优胜奖':'';
    };
    const section=work=>!painting?'':work.topic==='snake'?'蛇舞新春 · ':work.topic==='thanks'?'感恩 · 《'+work.hatName+'》\n':work.topic==='princess'?'【参赛】':work.topic==='olympic'?'奥运 · 《'+work.hatName+'》 · ':work.topic==='spring'?'春日 · ':'';
    const area=$('exhibition'),status=$('notice'),wall=$('wall'),detail=$('detail'),panel=$('check');
    const storyRequests=new Map();
    let closed=false,pending=false,entry=null,screen='edit',page=1,mine=false,filter='',lastBody=null,onConfirm=null;
    const show=(text,error=false)=>{status.textContent=text;status.classList.toggle('error',error);};
    const exhibit=painting&&$('exhibitPrize')?root.BoxExhibitAward?.({
      owner,current:()=>entry,perform,view,show,confirmAction,
      ready:()=>screen==='view'&&!pending&&!onConfirm&&active()
    }):null;
    const summer=painting&&$('summerEvent')?root.BoxSummerContest?.({
      owner,go,show,confirmAction,setBusy,active,signal:lifetime.signal,
      ready:where=>screen===where&&!onConfirm&&!pending&&!closed,
      choose:join=>{
        mother?.off();gratitude=null;drawingFor=null;designing=false;go('edit');
        show(join?'画出适合夏天的交通工具，画好后点「预览夏日投稿」。':'已回到普通创作，原画仍在。');
        $('cavs').focus();
      }
    }):null;
    const thanks=painting&&$('thanksEvent')&&root.BoxThanksContest?.({
      perform,go,view,show,confirmAction,host,owner,current:()=>entry,
      ready:where=>screen===where&&!onConfirm&&!pending&&active(),
      list:(publicOrMine,index,topic,honors=false)=>list(publicOrMine??mine,index,topic,honors),
      choose:r=>{
        mother?.off();summer?.off();gratitude=r;drawingFor=null;designing=false;go('edit');
        show(r?'在画纸上画出心意，点「投稿感恩盒帽」为它取名。':'已回到普通创作，原画仍在。');
        $('cavs').focus();
      }
    });
    const mother=painting&&$('motherEvent')?root.BoxMotherDoodle?.({
      owner,go,active,perform,view,show,confirmAction,signal:lifetime.signal,current:()=>entry,
      ready:where=>screen===where&&!closed&&!pending&&!onConfirm,
      list:(from,index,topic)=>list(from??mine,index,topic),
      choose:work=>{
        summer?.off();gratitude=drawingFor=null;designing=false;
        if(!work){go('edit');return;}
        honorWall=false;mine=true;page=1;filter='mother';view(work);
      }
    }):null;
    const year=root.BoxYearDesk?.({
      owner,channel,active,signal:lifetime.signal,show,confirmAction,perform,
      ready:()=>!pending&&!closed&&!onConfirm&&['edit','view','wall'].includes(screen),
      list:(personal,topic)=>list(personal,1,topic),
      submitted:(work,topic)=>{
        mine=true;honorWall=false;page=1;filter=topic;view(work);
        show('新春稿件已送审。私稿仍保留，可在专题里继续编辑。');
      },
      removed:()=>{entry=null;go('edit');show('新春作品已撤回，已存私稿不受影响。');}
    });
    function active(result){
      if(closed)return false;
      if(!owner)return host===root;
      const current=host.BoxAPI?.getProfile?.();
      return current?.account===owner.account&&current.server===owner.server&&current.scene===owner.scene&&host.BoxScenes?.current===owner.scene&&
        (!result||result.account===owner.account&&result.server===owner.server&&result.scene===owner.scene);
    }
    function setBusy(busy){
      pending=busy;document.body.classList.toggle('waiting',busy);
      $('busy').hidden=!busy;
      for(const el of [editor,$('controls'),area])el.inert=busy;
    }
    function close(){
      if(closed)return;
      closed=true;lifetime.abort();root.removeEventListener('keydown',key);
    }
    function go(where){
      screen=where;editor.hidden=where!=='edit';area.hidden=where==='edit';wall.hidden=where!=='wall';detail.hidden=where!=='view';
      $('back').hidden=where==='edit';$('after').hidden=where!=='view';
      $('tools').hidden=where!=='edit';
      if(topics||painting)$('browse').hidden=where!=='wall';
      if(painting){
        if(thanks){
          $('thanks').hidden=where!=='thanks';
          $('thanksEvent').setAttribute('aria-pressed',String(!!gratitude));
        }
        $('contest').hidden=where!=='contest';
        $('princess').hidden=where!=='princess';
        $('princessEvent').setAttribute('aria-pressed',String(!!drawingFor));
        $('hatEvent').setAttribute('aria-pressed',String(designing));
        summer?.screen(where);
        mother?.screen(where);
        $('submit').textContent=mother?.selected()?'预览母亲节投稿':summer?.selected()?'预览夏日投稿':gratitude?'投稿感恩盒帽':designing?'投稿奥运盒帽':drawingFor?'投稿十月画赛':'投稿到展示墙';
      }
      year?.screen(where);
      $('all').setAttribute('aria-pressed',String(where==='wall'&&!mine));
      $('own').setAttribute('aria-pressed',String(where==='wall'&&mine));
      show('');
    }
    function confirmAction(note,label,fn){
      if(painting){$('springOpt').hidden=true;$('naming').hidden=true;}
      $('checkNote').textContent=note;$('yes').textContent=label;onConfirm=fn;
      panel.hidden=false;for(const el of [editor,$('controls'),area])el.inert=true;
      $('no').focus();
    }
    function cancel(){
      panel.hidden=true;onConfirm=null;for(const el of [editor,$('controls'),area])el.inert=false;
      summer?.unpreview();mother?.unpreview();
    }
    // The host clock controls the current entry window. Derive display dates
    // and verify both the published round and the author's receipt.
    const dayMs=86400000,zone=28800000;
    const validTime=t=>Number.isSafeInteger(t)&&t>=0&&t<253402272000000;
    const date=t=>new Date(t+zone).toISOString().slice(0,10);
    const stamp=t=>date(t).replace(/-/g,'.');
    function roundOK(c){
      if(!c||!validTime(c.start)||c.end!==c.start+7*dayMs||c.awardsAt!==c.start+9*dayMs+70200000||
         c.station!==33||c.marker!=='【参赛】'||c.coins!==1000||c.prop!=='princessWand'||c.quantity!==1||c.localAmounts!==true)return false;
      const d=new Date(c.start+zone),y=d.getUTCFullYear()-(d.getUTCMonth()<9||d.getUTCMonth()===9&&d.getUTCDate()<11?1:0);
      const opening=Date.UTC(y,9,11)-zone,index=(c.start-opening)/(10*dayMs);
      return Number.isInteger(index)&&index>=0&&index<=35&&c.annual===(index===0)&&
        c.next===(index===35?Date.UTC(y+1,9,11)-zone:c.start+10*dayMs);
    }
    function contestOK(w){
      const c=w?.contest;
      return w?.topic==='princess'&&roundOK(c)&&typeof w.mine==='boolean'&&!!w.id&&
        validTime(w.submittedAt)&&w.submittedAt>=c.start&&w.submittedAt<c.end&&
        ['pending','approved','rejected'].includes(w.state)&&typeof c.announced==='boolean'&&
        typeof c.won==='boolean'&&(!c.won||c.announced&&w.state==='approved')&&
        (c.won&&w.mine?typeof c.claimed==='boolean':c.claimed===undefined)&&!w.olympicPrize&&!w.springHat;
    }
    function princessReply(r,body){
      const {work:w,profile:p,receipt:c,replayed}=r;
      if(body?.action==='princessRules')return roundOK(r.contest)&&validTime(r.serverTime)&&
        r.serverTime>=r.contest.start&&r.serverTime<r.contest.next&&!p;
      if(body?.action==='view'&&w?.id!==body.id)return false;
      if(body?.action==='view'&&entry?.topic==='princess'&&entry.id===body.id&&
          (!contestOK(w)||w.mine!==entry.mine||w.submittedAt!==entry.submittedAt||w.contest.start!==entry.contest.start||
           JSON.stringify(w.content)!==JSON.stringify(entry.content)||w.mine&&p))return false;
      if(w&&(w.contest||w.topic==='princess')&&!contestOK(w))return false;
      if(r.works?.some(v=>v.topic==='princess'||v.contest?!contestOK(v):body?.topic==='princess'))return false;
      if(body?.action==='submit'&&(body.topic==='princess'||w?.topic==='princess')){
        return body.topic==='princess'&&contestOK(w)&&w.mine&&w.contest.start===body.period&&
          typeof replayed==='boolean'&&JSON.stringify(w.content)===JSON.stringify(body.content);
      }
      if(body?.action!=='claimPrincess')return true;
      return contestOK(entry)&&entry.mine&&entry.contest.won&&entry.id===body.id&&contestOK(w)&&w.id===body.id&&w.mine&&
        w.contest.claimed===true&&w.contest.start===body.period&&w.submittedAt===entry.submittedAt&&
        JSON.stringify(w.content)===JSON.stringify(entry.content)&&p?.account===r.account&&r.scene===p.scene&&
        p.server===33&&r.server===33&&typeof replayed==='boolean'&&c?.id===w.id&&c.period===body.period&&
        c.station===33&&validTime(c.claimedAt)&&c.claimedAt>=w.contest.awardsAt&&c.prop==='princessWand'&&
        c.coins===1000&&c.quantity===1&&Number.isSafeInteger(c.coinsBefore)&&c.coinsBefore>=0&&c.coinsBefore<=999999000&&
        c.coinsAfter===c.coinsBefore+1000&&Number.isSafeInteger(c.owned)&&c.owned>0&&c.owned<=1000000&&
        Number.isSafeInteger(p.coins)&&p.coins>=0&&Array.isArray(p.inventory?.items)&&
        (replayed||c.coinsAfter===p.coins&&c.owned===wandCount(p));
    }
    const wandCount=p=>p?.inventory?.items?.reduce((n,v)=>n+(v?.[1]==='princessWand'?(v[3]??1):0),0)||0;
    function poster(){
      return perform({action:'princessRules'},({contest:c,serverTime:t})=>{
        go('princess');shown=c;
        $('princessStage').textContent=c.annual?'十月专场　·　北京时间':'本机重温　·　北京时间';
        $('princessDate').textContent=stamp(c.start)+' 至 '+stamp(c.end-1)+'　'+
          (t<c.end?'开放投稿':'已截稿，下一期 '+stamp(c.next)+' 开始');
        $('princessPlace').textContent=stamp(c.awardsAt)+' 19:30 起　·　33 号站台　盒子书屋画室领奖';
        $('joinPrincess').disabled=t>=c.end;
        $(t<c.end?'joinPrincess':'showPrincess').focus();
      });
    }
    function princessPrize(w){
      const visible=w.topic==='princess',take=$('collectPrincess');
      $('princessPrize').hidden=!visible;take.hidden=true;
      $('refreshPrincess').hidden=!visible||!w.mine||w.contest.won||w.state==='rejected';
      if(!visible)return;
      const c=w.contest,won=c.won;
      $('princessLabel').textContent=won?'获奖 · 公主魔法棒 × 1':'十月涂鸦赛 · '+stamp(c.start);
      $('princessState').textContent=!c.announced?stamp(c.awardsAt)+' 19:30 颁奖，33 号站台画室。':
        !won?'颁奖时间已到，暂无获奖记录。':!w.mine?'本期获奖画作　·　1,000 盒币':c.claimed?'魔法棒和 1,000 盒币已领。':
        station!==33?'请从 33 号站台进入画室领奖。':'另有 1,000 盒币。每期每人一份。';
      if(!w.mine||!won||!owner)return;
      take.hidden=c.claimed?!wandCount(host.BoxAPI?.getProfile?.()):station!==33;
      take.textContent=c.claimed?'去背包看魔法棒':'领取画赛奖品';
    }
    function validPrize(r,body){
      const {work:w,receipt:c,profile:p,replayed}=r;
      if(!entry?.mine||!grade(entry)||!w?.mine||w.id!==body.id||entry.id!==w.id||w.hatName!==entry.hatName||
         grade(w)!==grade(entry)||w.olympicPrize.claimed!==true||JSON.stringify(w.content)!==JSON.stringify(entry.content)||
         c?.id!==w.id||c.kind!==w.olympicPrize.kind||
         typeof replayed!=='boolean'||r.server!==8||p?.server!==8||p.account!==r.account||p.scene!==r.scene||
         !Number.isSafeInteger(c.claimedAt)||c.claimedAt<0||!Number.isSafeInteger(c.coinsBefore)||c.coinsBefore<0||
         !Number.isSafeInteger(c.coinsAfter)||c.coinsAfter!==c.coinsBefore+c.amount||!Number.isSafeInteger(p.coins)||p.coins<0||
         !replayed&&p.coins!==c.coinsAfter)return false;
      return c.kind==='grand'?c.hatId==='olympicArtist'&&c.amount===0&&
        p.inventory?.caps?.some(row=>row[0]===c.hatId&&row[1]==='创意小画家'&&row[4]==='festival-v1'):
        c.hatId===null&&c.amount===5000;
    }
    async function perform(body,done,source){
      const blessing=painting&&(body?.topic==='mother'||source?.topic==='mother');
      if(pending||closed||onConfirm)return;
      if(!active()){show('连接已变化，请重新打开。',true);return;}
      setBusy(true);show('');
      try{
        const r=await api.request('/api/'+channel+(body?'/action':''),{
          ...(body?{body,method:'POST'}:{}),signal:lifetime.signal,adoptProfile:false
        });
        if(!active(r)||r.channel!==channel){show('场景已变化，请重新打开。',true);return;}
        if(exhibit&&!exhibit.verified(r,body)){
          exhibit.failed(body);show('展出回单不符，请核对原单。',true);return;
        }
        if(topics&&!topics.matches(r,body,filter)){
          show('未能核对这篇故事或投稿栏目，请重新查看。',true);return;
        }
        if(painting&&(blessing||r.topic==='mother'||r.work?.topic==='mother'||
           Array.isArray(r.works)&&r.works.some(w=>w?.topic==='mother'))&&!mother?.reply(r,body,source)){
          show('母亲节画稿未核对，请到「我的作品」重新查看。',true);return;
        }
        if(year&&!year.verify(r,body,source)){
          show('新春作品回单不符，请回到本期展厅核对。',true);return;
        }
        if(painting&&!princessReply(r,body)){
          show('十月画赛记录不符，请在我的作品中核对。',true);return;
        }
        if(thanks&&!thanks.reply(r,body)){
          show('感恩盒帽记录不符，请重新打开画展核对。',true);return;
        }
        station=r.server;
        if(body?.action==='claimOlympic'&&!validPrize(r,body)){
          show('领奖收据不符，请在我的作品中重新核对。',true);return;
        }
        if(body?.action==='submit'&&body.topic==='olympic'&&(!r.work?.mine||r.work.topic!=='olympic'||
            r.work.hatName!==body.hatName||!r.work.id||!['pending','approved','rejected'].includes(r.work.state)||
            JSON.stringify(r.work.content)!==JSON.stringify(body.content))){
          show('参赛收据不符，请在我的作品中核对。',true);return;
        }
        if(r.profile&&r.profile.account===r.account&&r.profile.server===r.server&&r.profile.scene===r.scene){
          (owner?host.BoxAPI:api).adopt(r.profile);
        }
        done(r);
        if(r.advanced)show(status.textContent+'　任务进度已更新！');
      }catch(error){
        if(closed)return;
        if(exhibit?.failed(body)){
          show(error.status?error.message:'展出奖励待核对，请查原单。',true);return;
        }
        const paper=body?.action==='submit'&&topics?.slot?.(body.content?.topic);
        const record=paper&&storyRequests.get(paper);
        if(record&&record.body===body&&!error.status){
          record.lost=true;
          show(topics.retryNote,true);
        }else show(blessing&&mother?mother.failure(error,body):error.message,true);
      }
      finally{if(!closed)setBusy(false);}
    }
    function designPrize(work){
      const label=grade(work),button=$('collectDesign');
      $('designPrize').hidden=!label;button.hidden=true;
      if(!label)return;
      const {kind,claimed}=work.olympicPrize,hat=kind==='grand';
      $('designGrade').textContent=label+' · '+(hat?'创意小画家':'5,000 盒币');
      $('designDesc').textContent=!work.mine?'奥运盒帽设计大赛获奖作品':claimed?
        (hat?'已收入背包，可手动佩戴。':'优胜奖已存入盒币余额。'):
        station===8?'请确认领取，每人限一份。':'请从 8 号站台进入画室领奖。';
      button.hidden=!work.mine||(claimed?(!hat||!owner):station!==8);
      button.textContent=claimed?'去背包试戴':hat?'领取创意小画家':'领取 5,000 盒币';
    }
    function award(work){
      exhibit?.panel(work);
      designPrize(work);
      princessPrize(work);
      thanks?.panel?.(work);
      const owns=work.springHat==='owned';
      $('award').hidden=!(work.mine&&work.state==='approved'&&work.topic==='spring'&&(owns||work.springHat==='available'));
      $('getHat').hidden=owns&&!owner;
      $('getHat').textContent=owns?'去背包查看':'领取小画家盒帽';
      $('awardNote').textContent=owns?'小画家盒帽已领':'春日参展纪念';
    }
    function view(work,submitted){
      go('view');entry=work;
      draw($('display'),work,true);
      const heading=painting&&work.topic==='olympic'?'奥运 · 《'+work.hatName+'》\n':section(work);
      $('caption').textContent=heading+work.title+' · '+states[work.state];
      $('withdraw').hidden=!work.mine;
      if(painting){
        award(work);
        mother?.panel(work);
        $('shareDrawing').hidden=work.topic==='mother'||!owner||!work.mine||work.state!=='approved';
      }
      show(submitted?'投稿成功！可在「我的作品」查看审核结果。':work.state==='lesson'?(channel==='story'?'示范故事由书屋提供。':'示范作品由画室提供。'):'');
    }
    function list(isMine=false,index=1,category=filter,honors=false){
      const options=isMine||index!==1||category?{action:'list',page:index,mine:isMine,...(honors?{honors:true}:{}),...(category?{topic:category}:{})}:null;
      return perform(options,r=>{
        if((r.topic||'')!==category||r.mine!==isMine){show('栏目已变化，请重新打开。',true);return;}
        honorWall=honors;mine=r.mine;page=r.page;filter=category;go('wall');entry=null;
        topics?.select(filter);
        if(painting){
          mother?.gallery(filter,mine);
          $('anyTopic').setAttribute('aria-pressed',String(!filter));
          $('springTopic').setAttribute('aria-pressed',String(filter==='spring'));
          $('showHint').hidden=filter!=='spring';
          $('hatTopic').setAttribute('aria-pressed',String(filter==='olympic'));
          $('hatHint').hidden=filter!=='olympic';
          $('princessTopic').setAttribute('aria-pressed',String(filter==='princess'));
          $('princessHint').hidden=filter!=='princess';
          if(thanks){
            thanks.gallery(honors);
            $('thanksTopic').setAttribute('aria-pressed',String(filter==='thanks'));
            $('thanksHint').hidden=filter!=='thanks';
          }
        }
        year?.filter(category);
        $('prev').disabled=page===1;$('next').disabled=page===r.pages;
        $('pages').textContent=(painting&&filter==='mother'?(mine?'我的祝福':'匿名画展'):honors?'获奖榜':mine?'我的作品':channel==='story'?'故事泡泡机':'作品展示')+'　'+page+' / '+r.pages;
        const grid=$('grid');grid.replaceChildren();
        for(const w of r.works){
          const button=document.createElement('button'),label=document.createElement('span'),card=document.createElement('div');
          button.type='button';button.append(card,label);
          label.textContent=section(w)+w.title+(w.mine?' · '+states[w.state]:'');card.setAttribute('aria-hidden','true');draw(card,w,false);
          if(painting&&w.topic==='princess'){
            label.className='contest-meta';
            label.textContent='【参赛】'+stamp(w.contest.start)+'\n'+(w.mine?states[w.state]:w.title);
            button.setAttribute('aria-label',label.textContent+(w.contest.won?' · 获奖':''));
            if(w.contest.won){
              const badge=document.createElement('b');badge.className='prize-ribbon';badge.textContent='获奖';button.append(badge);
            }
          }
          if(thanks&&w.topic==='thanks'){
            if(w.thanks.place){
              const badge=document.createElement('b');badge.className='prize-ribbon';badge.textContent=w.thanks.grade;button.append(badge);
            }
            const score=w.state==='approved'?w.thanks.votes+' 票':states[w.state];
            label.className='thanks-label';
            label.textContent=w.hatName+'\n'+(w.state==='approved'?stamp(w.thanks.start)+' · ':'')+
              score+(w.thanks.ballot==='here'?' · 已投':w.state==='approved'&&w.mine?' · 我的':'');
            button.setAttribute('aria-label','感恩盒帽 · '+w.hatName+' · '+stamp(w.thanks.start)+' 期 · '+w.title+' · '+score+(w.thanks.place?' · '+w.thanks.grade:''));
          }
          if(painting&&w.topic==='olympic'){
            const name='奥运 · '+w.hatName;
            label.textContent=name+(w.mine?' · '+states[w.state]:'');
            const place=grade(w);
            if(place){
              const badge=document.createElement('b');badge.className='prize-ribbon';badge.textContent=place;
              button.append(badge);
            }
            button.setAttribute('aria-label',name+' · '+w.title+' · '+(place||states[w.state]));
          }
          if(channel==='story')button.setAttribute('aria-label','读《'+w.content.title+'》 · '+(w.content.topic&&topics?topics.name(w.content.topic)+' · ':'')+label.textContent);
          if(painting&&w.topic==='mother')mother.tile(w,button,label);
          button.onclick=()=>{
            if(painting&&w.topic==='mother'&&(screen!=='wall'||![...grid.children].includes(button)))return;
            return perform({action:'view',id:w.id},data=>view(data.work),w);
          };
          grid.append(button);
        }
        if(!r.works.length&&year?.empty(filter,mine))return;
        if(!r.works.length&&painting&&filter==='mother'){
          show(mine?'还没有投稿，回母亲节专题点「画给妈妈」吧！':'匿名画展还没有通过审核的作品。');return;
        }
        if(!r.works.length)show(honors?'暂时还没有可展示的获奖作品。':painting&&filter==='spring'?(mine?'你还没有参加春日画展，回到画板画一张吧！':'春日画展还没有通过审核的画作。'):filter?'这个专题还没有作品，试试其他栏目吧。':'还没投稿，返回创作试试吧。');
      });
    }
    function submit(){
      if(pending||onConfirm)return;
      const content=preview();
      if(!content)return;
      if(mother?.selected()){mother.submit(content);return;}
      if(summer?.selected()){summer.submit(content);return;}
      const serialized=JSON.stringify(content);
      const period=gratitude?.start??drawingFor?.start;
      const prompt=gratitude?'参加 '+stamp(period)+' 期感恩盒帽设计大赛。盒帽名称会随画稿展示。':drawingFor?'【参赛】十月画赛，'+stamp(drawingFor.start)+' 期。标记随画稿展示。':designing?'参加奥运盒帽设计大赛。盒帽名称将随画稿展示。':topics?'投稿栏目：'+topics.name(content.topic||'free')+'。':'';
      confirmAction(prompt+'审核通过后，这件作品和你的昵称会展示给其他小盒子。请勿包含个人信息。确定投稿吗？','确定投稿',hatName=>{
        const topic=gratitude?'thanks':drawingFor?'princess':designing?'olympic':painting&&$('joinSpring').checked?'spring':'';
        // 一张稿纸保留一份待核的原单，换题间隔投下一篇也不会覆盖。
        const paper=topics?.slot?.(content.topic);
        if(paper)lastBody=storyRequests.get(paper);
        // 断线只重试同一幅、同一栏目；画纸和栏目都要在明确确认后才发出。
        if(!lastBody||lastBody.serialized!==serialized||lastBody.topic!==topic||lastBody.body.hatName!==hatName||lastBody.body.period!==period){
          const requestId=Array.from(crypto.getRandomValues(new Uint8Array(16)),n=>n.toString(16).padStart(2,'0')).join('');
          lastBody={serialized,topic,body:{action:'submit',forReview:true,content:JSON.parse(serialized),requestId,...(topic?{topic}:{}),...(hatName?{hatName}:{}),
            ...(gratitude?{period}:drawingFor?{period,marker:drawingFor.marker}:{})}};
        }
        if(paper)storyRequests.set(paper,lastBody);
        perform(lastBody.body,r=>{
          if(paper)storyRequests.delete(paper);
          if(designing||gratitude){$('hatName').value='';designing=false;gratitude=null;}
          drawingFor=null;lastBody=null;honorWall=false;mine=true;page=1;
          filter=topics?(r.work.content.topic||''):topic;
          afterSubmission?.(r.work);view(r.work,!r.replayed);
          if(r.replayed)show('已查回原投稿，没有重复投递。');
        });
      });
      if(designing||gratitude){
        $('hatName').placeholder=gratitude?'例如 谢谢花开帽':'例如 凌空扣篮帽';
        $('naming').hidden=false;
        nameAdvice();
        $('hatName').focus();
      }else if(painting&&!drawingFor){
        $('joinSpring').checked=lastBody?.serialized===serialized&&lastBody.topic==='spring';
        $('springOpt').hidden=false;
      }
    }
    function key(e){
      if(e.key!=='Escape'||e.repeat)return;
      e.preventDefault();
      if(onConfirm){cancel();return;}
      if(pending)return;
      if(screen==='view'){list(mine,page,filter,honorWall);return;}
      if(screen==='wall'||screen==='contest'||screen==='princess'||screen==='thanks'||screen==='summer'||screen==='mother'){go('edit');return;}
      if(host!==root)host.postMessage({type:'box-world-close-game'},location.origin);
    }
    topics?.mount(topic=>list(mine,1,topic));
    function nameAdvice(){
      const count=Array.from(($('hatName').value||'').normalize('NFC').trim()).length;
      $('hatAdvice').textContent=(count?count+' / 12 字':'1～12 字')+'，请勿填写联系方式或真实姓名。';
      $('hatName').setAttribute('aria-invalid',String(count>12));
    }
    if(painting)$('hatName').oninput=nameAdvice;
    $('no').onclick=cancel;
    $('yes').onclick=()=>{
      if(!onConfirm)return;
      let hatName;
      if(painting&&!$('naming').hidden){
        hatName=($('hatName').value||'').normalize('NFC').trim();
        if(!/^[\p{L}\p{N} ·-]{1,12}$/u.test(hatName)||!/\p{L}/u.test(hatName)){
          $('hatName').setAttribute('aria-invalid','true');
          $('hatAdvice').textContent='请填 1～12 字，含汉字或字母，可加数字、空格、间隔号和短横线。';
          $('hatName').focus();return;
        }
      }
      const confirm=onConfirm;cancel();confirm(hatName);
    };
    if(channel==='paint')$('shareDrawing').onclick=()=>{
      if(!owner||!active()||pending||onConfirm||screen!=='view'||!entry?.mine||entry.topic==='mother'||entry.state!=='approved')return;
      const id=entry.id;
      confirmAction('前往面包机将关闭画室，未保存的画纸会丢失。涂鸦只会放进草稿，写好心情再确认发布。','去配图',()=>{
        if(active())host.postMessage({type:'box-world:share-drawing',account:owner.account,server:owner.server,id},location.origin);
      });
    };
    if(painting){
      $('princessEvent').onclick=$('princessRules').onclick=poster;
      $('princessTopic').onclick=()=>list(mine,1,'princess');
      $('showPrincess').onclick=()=>list(false,1,'princess');
      const selectPrincess=join=>{
        if(!shown||screen!=='princess'||onConfirm||pending||closed||join&&$('joinPrincess').disabled)return;
        mother?.off();summer?.off();gratitude=null;drawingFor=join?shown:null;designing=false;go('edit');
        show(join?'画好后点「投稿十月画赛」，确认后会在画稿旁标明【参赛】。':'已回普通创作，仍用原画纸。');
        $('cavs').focus();
      };
      $('joinPrincess').onclick=()=>selectPrincess(true);
      $('leavePrincess').onclick=()=>selectPrincess(false);
      $('refreshPrincess').onclick=()=>{
        if(!active()||pending||onConfirm||screen!=='view'||entry?.topic!=='princess'||!entry.mine||
            entry.contest.won||entry.state==='rejected')return;
        perform({action:'view',id:entry.id},r=>{
          view(r.work);
          show(r.work.contest.won?'恭喜，这幅画获奖了！':'已刷新，请查看作品旁的评选结果。');
        });
      };
      $('collectPrincess').onclick=()=>{
        if(!owner||!active()||pending||onConfirm||screen!=='view'||!entry?.mine||!contestOK(entry)||!entry.contest.won)return;
        const {id,contest:c}=entry;
        if(c.claimed){
          if(wandCount(host.BoxAPI?.getProfile?.()))confirmAction('去背包会关闭画室，请先保存未投稿的画纸。','去背包',()=>{
            if(active())host.postMessage({type:'box-world:journey-go',rule:'princessPrize',destination:'princessWand',
              target:{scene:owner.scene,account:owner.account,server:owner.server}},location.origin);
          });
          return;
        }
        if(station!==33)return;
        confirmAction('收下本期公主魔法棒一支和 1,000 盒币吗？数量按本机规则。','确认领奖',()=>
          perform({action:'claimPrincess',id,period:c.start,confirmed:true},r=>{
            view(r.work);
            show(r.replayed?'核对了原领奖记录，没有重复发奖。':'公主魔法棒已收进背包，盒币余额为 '+r.profile.coins+'。');
          }));
      };
      $('collectDesign').onclick=()=>{
        if(!active()||pending||onConfirm||screen!=='view'||!entry?.mine||!grade(entry))return;
        const {id,olympicPrize:{kind,claimed}}=entry,hat=kind==='grand';
        if(claimed){
          if(owner&&hat)confirmAction('去背包试戴创意小画家盒帽会关闭画室。请先保存画纸。','去背包',()=>{
            if(active())host.postMessage({type:'box-world:artist-cap',hat:'olympicArtist',account:owner.account,server:owner.server},location.origin);
          });
          return;
        }
        if(station!==8)return;
        const question=hat?'收下特等奖「创意小画家」盒帽吗？它会放入背包，佩戴由你决定。':'收下优胜奖的 5,000 盒币吗？';
        confirmAction(question,'确认领取',()=>perform({action:'claimOlympic',id},r=>{
          view(r.work);
          show(r.replayed?'已查回原领奖记录，没有重复发放。':hat?'创意小画家盒帽已放进公民背包！':'已领取 5,000 盒币，当前余额 '+r.profile.coins+' 盒币。');
        }));
      };
      $('getHat').onclick=()=>{
        if(!active()||pending||onConfirm||screen!=='view'||!entry?.mine||entry.topic!=='spring'||entry.state!=='approved')return;
        const {id,springHat}=entry;
        if(springHat==='owned'&&owner){
          confirmAction('去背包会关闭画室，未保存的画稿会丢失。现在去看看小画家盒帽吗？','去背包',()=>{
            if(active())host.postMessage({type:'box-world:artist-cap',account:owner.account,server:owner.server},location.origin);
          });
        }else if(springHat==='available'){
          confirmAction('领取春日参展纪念「小画家盒帽」吗？每个盒号限一顶，永久保留，不会替你换装。','确认领取',()=>
            perform({action:'claimSpringHat',id},r=>{
              if(r.work?.id!==id||r.work.springHat!=='owned'||!r.profile?.inventory?.caps?.some(row=>row[0]==='springArtist')){
                show('请重新打开作品，核对盒帽是否到账。',true);return;
              }
              view(r.work);
              show(r.replayed?'小画家盒帽已经在你的背包里啦！':'小画家盒帽已放进公民背包！');
            }));
        }
      };
      $('hatEvent').onclick=$('rulesHat').onclick=()=>{
        if(pending||onConfirm||closed)return;
        go('contest');$('startHat').focus();
      };
      const select=enabled=>{
        if(screen!=='contest'||pending||onConfirm||closed)return;
        mother?.off();summer?.off();gratitude=null;drawingFor=null;designing=enabled;go('edit');
        show(enabled?'为喜欢的运动画一顶盒帽，画好后点「投稿奥运盒帽」。':'已回到普通创作，原画仍在。');
        $('cavs').focus();
      };
      $('startHat').onclick=()=>select(true);
      $('leaveHat').onclick=()=>select(false);
      $('hatTopic').onclick=()=>list(mine,1,'olympic');
      $('showHats').onclick=()=>list(false,1,'olympic');
      $('anyTopic').onclick=()=>list(mine,1,'');
      $('springTopic').onclick=()=>list(mine,1,'spring');
    }
    $('withdraw').onclick=()=>{
      if(!entry?.mine)return;
      if(year?.is(entry)){year.withdraw(entry);return;}
      if(painting&&entry.topic==='mother'){mother?.withdraw(entry);return;}
      const id=entry.id;
      const warning=painting&&entry.exhibit&&!entry.exhibit.claimed&&!entry.exhibit.paidElsewhere?
        '未领的展出奖励会一起取消。':painting&&entry.topic==='thanks'?
        '撤回后将清除票数，未领取的奖品也将取消。'+(entry.thanks?.hatId?'若正戴着这顶帽子，会先摘下，背包中只保留纪念图样。':''):painting&&(entry.topic==='olympic'&&!entry.olympicPrize?.claimed||
        entry.topic==='princess'&&!entry.contest?.claimed)?'未领取的奖品也将取消。':'';
      confirmAction(warning+'撤回后将从展示墙和我的作品中移除，不能恢复。'+(channel==='paint'?'面包墙和推推涂鸦板会撤图。「我的2012」会撤稿，未公布时不再参评，已公布的结果保留。':''),'确认撤回',()=>perform({action:'withdraw',id},()=>{
        entry=null;go('edit');show('作品已撤回。');
      }));
    };
    $('back').onclick=()=>go('edit');$('all').onclick=()=>list(false,1,'');$('own').onclick=()=>list(true,1,'');
    $('prev').onclick=()=>list(mine,page-1,filter,honorWall);$('next').onclick=()=>list(mine,page+1,filter,honorWall);
    $('return').onclick=()=>list(mine,page,filter,honorWall);$('submit').onclick=submit;
    root.addEventListener('keydown',key);root.addEventListener('pagehide',close,{once:true});
    go('edit');
    if(topics?.read)list(false,1,topics.read);
    else if(location.hash==='#gallery')list(false);
    return {show,confirmAction,waitingForStory:paper=>!!storyRequests.get(paper)?.lost,springWall:()=>list(false,1,'spring'),locked:()=>closed||pending||!!onConfirm||screen!=='edit'};
  };
})(window);
