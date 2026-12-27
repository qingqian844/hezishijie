/* 盒报第 237 期与第 90 期。单独的征文纸保留普通故事、主题和选拔进度。 */
(function(root){
  'use strict';
  const $=id=>document.getElementById(id),parent=root.parent,profile=()=>parent.BoxAPI?.getProfile?.();
  const dialog=$('heroDialog'),page=$('heroPage'),trigger=$('heroOpen'),tabs=$('heroTabs'),status=$('heroStatus');
  const mark='【参赛】',zone=28800000;
  const year=t=>new Date(t+zone).getUTCFullYear();
  const date=t=>new Date(t+zone).toISOString().slice(0,10).replace(/-/g,'.');
  const period=y=>Date.UTC(y,3,18)-zone;
  const validTime=t=>Number.isSafeInteger(t)&&t>=0&&t<253402272000000;
  const inSeason=(t,p)=>validTime(t)&&p===period(year(t))&&t>=p&&t<p+14*86400000;
  const keys=(o,s)=>!!o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).every(k=>s.split(' ').includes(k));
  const uuid=id=>typeof id==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(id);
  const clean=s=>s.replace(/\r\n?/g,'\n').trim().normalize('NFC');
  const length=s=>Array.from(s).length,letters=s=>length(s.replace(/\s/gu,''));
  function validText(s,title){
    return !!s&&typeof s==='string'&&clean(s)===s&&length(s)<=(title?20:800)&&letters(s)>=(title?1:100)&&
      (!title||!s.includes('\n')&&!s.includes(mark))&&/[\p{L}\p{N}]/u.test(s)&&
      !/[<>\p{Cs}\p{Cf}\u0000-\u0009\u000b-\u001f\u007f-\u009f\u2028\u2029]|(?:https?:\/\/|www\.)/iu.test(s);
  }
  function validWork(w){
    const h=w?.hero,c=w?.content;
    return keys(w,'id content title mine state submittedAt hero')&&uuid(w.id)&&
      keys(c,'topic title text')&&c.topic==='hero'&&typeof c.title==='string'&&c.title.startsWith(mark)&&
      validText(c.title.slice(mark.length),true)&&validText(c.text,false)&&
      typeof w.mine==='boolean'&&w.title===(w.mine?'我':'匿名作者')&&['pending','approved','rejected'].includes(w.state)&&
      keys(h,'period award hat')&&inSeason(w.submittedAt,h.period)&&
      (h.award===null?w.mine:w.state==='approved'&&['merit','grand'].includes(h.award))&&
      (w.mine?h.award==='grand'?['ready','claimed','owned','listed','full'].includes(h.hat):h.hat==='none':
        !Object.hasOwn(h,'hat'));
  }
  const sameText=(a,b)=>a.title===b.title&&a.text===b.text;
  const sameWork=(a,b)=>a.id===b?.id&&a.mine===b.mine&&a.submittedAt===b.submittedAt&&sameText(a.content,b.content);
  function validAnswer(data,body,prior){
    const head='account scene server channel ',p=profile();
    if(!data||data.account!==p?.account||data.scene!=='book'||data.server!==p?.server||data.channel!=='story')return false;
    const {work:w,profile:updated,replayed,receipt:r,round:a,serverTime:t}=data;
    if(updated!==undefined&&(!updated||updated.account!==p.account||updated.scene!=='book'||updated.server!==p.server||
       !Number.isSafeInteger(updated.revision)||updated.revision<0||updated.revision<(p.revision??0)))return false;
    if(body.action==='heroRules'){
      return keys(data,head+'round serverTime')&&keys(a,'period end next open')&&validTime(t)&&a.period===period(year(t))&&
        a.end===a.period+14*86400000&&a.next===period(year(t)+1)&&a.open===inSeason(t,a.period);
    }
    if(body.action==='list'){
      return keys(data,head+'topic page pages mine works')&&data.topic==='hero'&&data.mine===body.mine&&
        Number.isInteger(data.pages)&&data.pages>0&&data.pages<=1000&&data.page===Math.min(data.pages,body.page)&&
        Array.isArray(data.works)&&data.works.length<=6&&(data.page===data.pages||data.works.length===6)&&
        (data.pages===1||data.works.length>0)&&new Set(data.works.map(x=>x?.id)).size===data.works.length&&
        data.works.every(work=>validWork(work)&&(body.mine?work.mine:!!work.hero.award));
    }
    if(body.action==='withdraw')return keys(data,head+'withdrawn replayed')&&data.withdrawn===true&&typeof replayed==='boolean'&&prior?.mine&&body.id===prior.id;
    if(!validWork(w))return false;
    if(body.action!=='claimHero'&&(updated===undefined?data.advanced!==undefined:data.advanced!==true))return false;
    if(body.action==='view')return keys(data,head+'work profile advanced')&&body.id===w.id&&sameWork(w,prior)&&(!w.mine||!updated);
    if(typeof replayed!=='boolean'||!w.mine||w.hero.period!==body.period)return false;
    if(body.action==='submit')return keys(data,head+'work replayed profile advanced')&&sameText(w.content,body.content)&&
      (replayed?!updated:w.state==='pending'&&w.hero.award===null);
    if(body.action!=='claimHero'||!keys(data,head+'work replayed profile receipt')||!sameWork(w,prior)||w.id!==body.id||
       prior.hero.hat!=='ready'||w.hero.hat!=='claimed'||!keys(r,'id period hatId name quantity claimedAt station')||
       r.id!==w.id||r.period!==body.period||r.hatId!=='10367'||r.name!=='小作家'||r.quantity!==1||
       !validTime(r.claimedAt)||r.claimedAt<w.submittedAt||!Number.isInteger(r.station)||r.station<1||r.station>120||
       !Array.isArray(updated?.inventory?.caps))return false;
    if(replayed)return true; // A later sale or listing may have removed the hat.
    const rows=updated.inventory.caps.filter(row=>Array.isArray(row)&&String(row[0])==='10367');
    return r.station===p.server&&rows.length===1&&JSON.stringify(rows[0])==='["10367","小作家",0,"Infinity","festival-v1"]';
  }
  const errors={
    STUDIO_SCENE:'请回盒子书屋，等场景连好再试。',STUDIO_DAILY:'今天的投稿次数用完了，请留意本期截止日。',
    STUDIO_DUPLICATE:'这份题文已经投过，请在「我的赛稿」里查看。',STUDIO_FULL:'保留的故事已满，请先整理自己的稿件。',
    STUDIO_REPLAY:'这笔投稿已处理或已撤回，请看「我的赛稿」。',STUDIO_MISSING:'稿件已不在这里，请重读列表。',
    STUDIO_HERO_CLOSED:'本期已经截止，点「参赛说明」核对日期。',STUDIO_HERO_ENTRY:'请重新查看本人获奖稿件。',
    STUDIO_HERO_LISTED:'小作家盒帽正在寄售，不能重复领取。',STUDIO_HERO_OWNED:'已经拥有或领过小作家盒帽。',
    STUDIO_HERO_FULL:'请给盒帽腾出一个空位，再打开获奖稿件。',STUDIO_HERO_PAUSE:'暂时无法操作，请稍后核对。',
    STUDIO_HERO_CONFIRM:'请重读征文说明，预览并手动确认。',STORY_TEXT:'请核对题文，去掉链接及特殊控制符。',
    STUDIO_HERO_TEXT:'请核对标记和正文，至少 100 个非空白字，最多 800 字。',MODERATION_MUTED:'当前不能投稿，请稍后再试。'
  };
  const who=profile(),account=who?.account,station=who?.server;
  const life=new AbortController();
  let round=null,draft={title:'',text:''},order=null,busy=null,back=null,expired=false,serial=0;
  const here=()=>!expired&&!!account&&root!==parent&&profile()?.account===account&&profile()?.server===station&&
    profile()?.scene==='book'&&parent.BoxScenes?.current==='book';
  function note(text='',bad=false){
    status.textContent=text;status.className=bad?'hero-error':'';
    $('heroRetry').hidden=!order||!!busy;
  }
  function leave(discard=false){
    const open=dialog.open;serial++;busy?.abort();busy=null;back=null;
    page.replaceChildren();page.inert=tabs.inert=false;page.setAttribute('aria-busy','false');
    if(discard){expired=true;order=null;round=null;draft={title:'',text:''};}
    note();
    if(open){dialog.close();if(!discard)trigger.focus({preventScroll:true});}
  }
  function canAct(){
    if(!dialog.open||busy)return false;
    if(!here()){leave(true);return false;}
    return true;
  }
  function el(tag,style='',text){
    const node=document.createElement(tag);node.className=style;
    if(text!==undefined)node.textContent=text;
    return node;
  }
  function button(box,label,action,style=''){
    const btn=el('button',style,label),token=serial;btn.type='button';
    btn.onclick=()=>{if(token===serial&&!btn.disabled&&canAct())action();};
    box.append(btn);return btn;
  }
  function screen(id,style,cancel=null){
    serial++;back=cancel;
    for(const btn of tabs.children)btn.setAttribute('aria-pressed',String(btn.id===id));
    page.replaceChildren();page.className=style;page.scrollTop=0;note();
    page.focus({preventScroll:true});
  }
  function lock(controller){
    busy=controller;page.inert=tabs.inert=!!busy;
    page.setAttribute('aria-busy',String(!!busy));$('heroRetry').hidden=!order||!!busy;
  }
  async function request(body,done,prior){
    if(!canAct())return;
    const write=['submit','withdraw','claimHero'].includes(body.action);
    if(write&&order&&order.body!==body)return note('有一笔结果待核对，请先查看原单。',true);
    if(write)order={body,prior};
    const controller=new AbortController();
    lock(controller);note(write?'正在核对这笔操作…':'正在翻阅…');
    try{
      const data=await root.BoxAPI.request('/api/story/action',{method:'POST',body,signal:controller.signal,adoptProfile:false});
      if(busy!==controller)return;
      if(!here())return leave(true);
      if(!validAnswer(data,body,prior))throw Error('回执不符');
      if(data.profile)parent.BoxAPI.adopt(data.profile);
      if(busy!==controller)return;
      if(!here())return leave(true);
      if(write)order=null;
      lock(null);done(data);
      if(data.advanced)note(status.textContent+'　原故事任务进度已更新。');
    }catch(error){
      if(busy!==controller)return;
      if(!here())return leave(true);
      const final=error.status>=400&&error.status<500&&![408,429].includes(error.status);
      if(write&&final)order=null;
      if(error.code==='STUDIO_HERO_CLOSED'){
        round=null;$('heroDates').textContent='本期已截止 · 请刷新日期';
      }
      lock(null);
      const advice=write&&!final?'结果尚未核对。请查看原单或我的赛稿。':'尚未核对，请重新打开本页。';
      note(Object.hasOwn(errors,error.code)?errors[error.code]:advice,true);
    }
  }
  function rules(){
    screen('heroAbout','hero-info');
    const lead=el('aside','hero-lead'),seal=el('b','','盒报 · 第 237 期'),editor=el('img');
    editor.src='../../world-atlas/assets/characters/jiujiu.png';editor.alt='啾啾主编';
    lead.append(seal,editor,el('h3','','谁是你的英雄？'),
      el('p','','可以写想做的事，也可以写一个普通人挺身而出的瞬间。'));
    const paper=el('div','hero-rules');
    paper.append(el('h3','','2013 年书屋征文'),
      el('p','','4 月 18 日至 5 月 1 日收稿，设若干优秀奖。一等奖得小作家盒帽，优秀作品在盒子俱乐部展出。'),
      el('h3','','本机重温'),
      el('p','','每年按北京时间重温。另写赛稿，题目自动加【参赛】，含标记最多 24 字。按书屋投稿攻略，正文 100 至 800 字。'),
      el('p','','本机主持人审稿并另行评奖。仅优秀奖和一等奖在这里匿名展出，不外发。一等奖手动领帽，每个盒号只领一次。'));
    const row=el('div','hero-actions');
    if(round?.open)button(row,'开始写征文',compose,'primary');
    else if(round)button(row,'看优秀作品',()=>list(false,1),'primary');
    button(row,'刷新日期',loadRules);
    paper.append(row);page.append(lead,paper);
    if(round)note('含普通故事，每天共投 8 次，最多保留 12 篇。撤稿会撤展并取消未领资格。');
  }
  function loadRules(){
    round=null;$('heroDates').textContent='盒子书屋 · 故事泡泡机';
    rules();
    request({action:'heroRules'},data=>{
      const a=round=data.round;
      const next=data.serverTime<a.period?a.period:a.next;
      $('heroDates').textContent=a.open?year(a.period)+' 年 · 4 月 18 日至 5 月 1 日收稿中':'收稿未开放 · '+date(next)+' 再开';
      rules();
    });
  }
  function manuscript(source){
    const raw=clean(source.title),net=raw.startsWith(mark)?raw.slice(mark.length).trim():raw;
    return {topic:'hero',title:mark+net,text:clean(source.text)};
  }
  function compose(){
    screen('heroWrite','hero-compose',rules);
    const line=el('div','hero-line'),label=el('label','','题目　'+mark),title=el('input'),text=el('textarea');
    label.htmlFor='heroHeading';title.id='heroHeading';title.value=draft.title;title.autocomplete='off';title.maxLength=50;
    title.placeholder='写一个 1 至 20 字的题目，标记已加好';
    text.id='heroText';text.value=draft.text;text.maxLength=1602;text.setAttribute('aria-label','征文正文');
    text.placeholder='写下你的英雄故事。不要写真实姓名、联系方式或链接。';
    const count=el('output','hero-count'),actions=el('div','hero-actions');
    const content=()=>manuscript(draft);
    function update(){
      if(!page.contains(title))return;
      draft={title:title.value,text:text.value};
      const story=content(),n=length(story.title)-4,size=length(story.text),solid=letters(story.text);
      count.textContent='题目 '+n+' / 20　正文 '+size+' / 800　非空白 '+solid+' 字';
      count.className='hero-count'+(n>20||size>800?' hero-error':'');
    }
    line.append(label,title);page.append(line,text,actions);
    actions.append(count);
    button(actions,'预览赛稿',()=>{
      update();
      const c=content();
      if(!validText(c.title.slice(mark.length),true)){
        note('题目请写 1 至 20 字，含文字或数字。不要重复写【参赛】，标记也计入 24 字。',true);
        title.focus();return;
      }
      if(letters(c.text)<100||length(c.text)>800){
        note('正文至少 100 个非空白字，含内部空格和换行最多 800 字。',true);
        text.focus();return;
      }
      if(!validText(c.text,false)){
        note('正文需要文字或数字。请去掉链接、尖括号和特殊控制符。',true);text.focus();return;
      }
      confirmOrder({action:'submit',period:round?.period,content:c,confirmed:true,forReview:true},null,compose);
    },'primary');
    title.oninput=text.oninput=update;update();
    note((round?.open?'至少 100 个非空白字。':'当前只可试写。')+'赛稿暂留在这一页，关闭故事泡泡机会丢失未投稿的文字。');
    title.focus();
  }
  function caption(w){
    if(w.hero.award)return w.hero.award==='grand'?'一等奖':'优秀奖';
    if(w.state==='approved')return '已审核 · 尚未评奖';
    return w.state==='pending'?'待审核':'已退回';
  }
  function list(mine,index){
    request({action:'list',topic:'hero',mine,page:index},data=>{
      screen(mine?'heroMine':'heroWall','hero-list',rules);
      const grid=el('div','hero-grid'),actions=el('div','hero-actions');
      if(!data.works.length)grid.append(el('p','hero-empty',mine?'还没有保留的赛稿。普通故事在泡泡机的「我的作品」。':'还没有获奖作品展出。'));
      for(const w of data.works){
        const card=button(grid,'',()=>request({action:'view',id:w.id},r=>read(r.work,mine,data.page),w),'hero-card');
        card.append(el('small','',date(w.submittedAt)+' · '+w.title),el('strong','',w.content.title),el('span','',caption(w)));
      }
      button(actions,'上一页',()=>list(mine,data.page-1)).disabled=data.page===1;
      actions.append(el('strong','',data.page+' / '+data.pages));
      button(actions,'下一页',()=>list(mine,data.page+1)).disabled=data.page===data.pages;
      button(actions,'刷新列表',()=>list(mine,data.page));
      page.append(grid,actions);
      note(mine?'各届赛稿按投稿时间排列。点开本人一等奖作品可查看领帽状态。':'本机匿名展 · 仅展示主持人评出的优秀奖及一等奖。');
    });
  }
  function reader(title,content,extra=''){
    const heading=el('h3','',title),article=el('article','hero-story');
    article.tabIndex=0;article.setAttribute('aria-label','阅读赛稿');
    article.append(el('h4','',content.title),el('p','',content.text));
    const actions=el('div','hero-actions');page.append(heading,article);
    if(extra)page.append(el('p','hero-agreement',extra));
    page.append(actions);
    return actions;
  }
  function read(w,mine,index,receipt){
    screen(mine?'heroMine':'heroWall','hero-reader',()=>list(mine,index));
    const actions=reader(date(w.submittedAt)+'　'+w.title+'　·　'+caption(w),w.content);
    button(actions,'返回列表',back);
    const h=w.hero;
    if(w.mine){
      const cancel=()=>read(w,mine,index);
      button(actions,'撤回赛稿',()=>confirmOrder({action:'withdraw',id:w.id},w,cancel));
      if(h.hat==='ready')button(actions,'领取小作家盒帽',()=>confirmOrder({action:'claimHero',id:w.id,period:h.period,confirmed:true},w,cancel),'primary');
    }
    const hat={
      ready:'恭喜获得一等奖。请手动领取小作家盒帽。',claimed:'这份稿件的小作家盒帽已领取。',
      listed:'小作家盒帽正在寄售，不能重复领取。',full:'请先腾出一个盒帽空位，再重读获奖稿件。',
      owned:'已有或领过小作家盒帽，同一盒号只领一次。'
    };
    note(receipt||hat[h.hat]||(h.award?'作品已在本机优秀作品展中展出。':'这篇赛稿尚未展出，只有本人和本机主持人可以看。'));
  }
  function requestId(){
    return root.crypto.randomUUID?.()??Array.from(root.crypto.getRandomValues(new Uint8Array(16)),n=>n.toString(16).padStart(2,'0')).join('');
  }
  function confirmOrder(body,prior,cancel,retry=false){
    const send=body.action==='submit',remove=body.action==='withdraw';
    const content=send?body.content:prior.content,what=send?'投稿':remove?'撤稿':'领帽';
    const reason=send?'确认即同意由本机主持人审阅，获奖稿在这里匿名展出。请先核对题文，勿留个人信息。':
      remove?'撤回后稿件和展出都会移除，未领的奖品也会取消。已领盒帽保留。':'小作家盒帽 1 顶，每个盒号限领一次。领取后进入背包，不自动佩戴。';
    screen(send?'heroWrite':'heroMine','hero-reader hero-confirm',cancel);
    const actions=reader((send?'赛稿预览':'确认'+what)+'　·　我的英雄梦',content,reason);
    button(actions,send&&!retry?'返回修改':'取消',cancel).focus({preventScroll:true});
    if(!retry&&send&&!round?.open){note('当前已关闭投稿。请回「参赛说明」核对日期。');return;}
    if(!retry&&order){note('有一笔结果待核对，先查看原单再操作。',true);return;}
    const commit=button(actions,retry?'确认重试原单':send?'同意并投稿':'确认'+what,()=>{
      if(send&&!body.requestId)body.requestId=requestId();
      commit.disabled=true;
      request(body,r=>{
        if(send){
          if(sameText(manuscript(draft),body.content))draft={title:'',text:''};
          read(r.work,true,1);
          note(r.replayed?'已核对原投稿，没有重复提交。':'投稿成功。请在「我的赛稿」查看审阅进度。');
        }else if(remove){
          rules();note(r.replayed?'已核对原撤稿。':'已撤回这份赛稿。');
        }else read(r.work,true,1,(r.replayed?'已核对原单，未重复发帽。':'小作家盒帽已放入背包。')+
          date(r.receipt.claimedAt)+' · 第 '+r.receipt.station+' 站领取');
      },prior);
    },'primary');
    note(retry?'请核对原'+what+'请求。若上次未送达，确认后会执行这笔操作。':'核对后再确认，取消不会'+what+'。');
  }
  trigger.onclick=()=>{
    if(dialog.open||!$('check').hidden||!$('busy').hidden||$('juniorDialog').open)return;
    if(!here()){$('notice').textContent='请在盒子书屋重新打开故事泡泡机参加征文。';return;}
    dialog.showModal();loadRules();
  };
  $('heroExit').onclick=()=>leave();
  $('heroAbout').onclick=()=>{if(canAct())loadRules();};
  $('heroWrite').onclick=()=>{if(canAct())compose();};
  $('heroMine').onclick=()=>list(true,1);
  $('heroWall').onclick=()=>list(false,1);
  $('heroRetry').onclick=()=>{if(canAct()&&order)confirmOrder(order.body,order.prior,rules,true);};
  function escape(){
    if(busy)return;
    if(back)back();else leave();
  }
  dialog.oncancel=e=>{e.preventDefault();escape();};
  root.addEventListener('keydown',e=>{
    if(dialog.open&&e.key==='Escape'){
      e.stopImmediatePropagation();
      if(!e.isComposing){e.preventDefault();if(!e.repeat)escape();}
    }
  },true);
  const discard=()=>{life.abort();leave(true);};
  for(const name of ['box:profile','box:scenechanged','box:logout'])
    parent.addEventListener?.(name,()=>{if(name==='box:logout'||!here())discard();},{signal:life.signal});
  root.addEventListener('pagehide',discard,{once:true});
})(window);
