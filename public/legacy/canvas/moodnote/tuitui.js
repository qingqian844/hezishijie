// The private badge book has its own draft, requests and receipts.
// It never passes a dream or notification to the public bread composer.
(function(root){
'use strict';
const make=(tag,cls='',text='')=>{
  const el=document.createElement(tag);el.className=cls;el.textContent=text;return el;
};
function stamp(at){
  const [year,month,day]=new Date(at+28800000).toISOString().slice(0,10).split('-');
  return year+' 年 '+Number(month)+' 月 '+Number(day)+' 日';
}
function book({dialog,request,profile,nonce,valid,minigames}){
  let generation=0,board=null,pending=null,stopped=false,draft='',busy=false;
  const page=document.getElementById('ttPage');
  const list=document.getElementById('ttList'),mail=document.getElementById('ttMail');
  const close=document.getElementById('ttClose'),notice=document.getElementById('ttNotice');
  const current=n=>!stopped&&dialog.open&&generation===n&&valid();
  const mirror=document.getElementById('ttMirror');
  const inventor=document.getElementById('ttInventor'),yearbook=document.getElementById('ttYear');
  const family=document.getElementById('ttFamily'),autumn=document.getElementById('ttAutumn');
  const scores=document.getElementById('ttScores'),scope=document.getElementById('ttScope');
  const title=document.getElementById('ttTitle');
  let chosen='dream',finishEditor=null,scorePanel=null;
  // The dragon badge belongs to the public topic. Keep the two private cards intact.
  const marks=(b=board)=>dragonReady(b)?[...b.badges,b.dragonBadge]:b.badges;
  const card=(id=chosen)=>marks().find(c=>c.badge===id);
  const artOf=id=>id==='face'?'ttMoon ttLens':id==='dragon'?'ttMoon ttDragon':'ttMoon';
  function validDragon(c){
    return c?.badge==='dragon'&&c.name==='龙舟竞渡'&&!('text' in c)&&!('pixels' in c)&&(
      c.version===0?c.earnedAt===null&&c.readAt===null:
      Number.isSafeInteger(c.earnedAt)&&c.earnedAt>0&&c.earnedAt<8e15&&(
        c.version===1?c.readAt===null:
        c.version===2&&Number.isSafeInteger(c.readAt)&&c.readAt>=c.earnedAt&&c.readAt<8e15));
  }
  function dragonReady(b=board){
    const style=document.getElementById('ttDragonStyle');
    return !!b?.dragonBadge&&!!style?.sheet&&style.getAttribute?.('href')==='dragon-topic.css?v=video-665';
  }
  function mailCount(){
    const count=board?marks().filter(unread).length:0;
    mail.textContent='通知'+(count?' · '+count:'');
    mail.classList.toggle('unread',!!count);
  }
  const unread=c=>c.earnedAt!==null&&c.readAt===null;
  function header(where){
    finishEditor?.();finishEditor=null;
    const publicScores=where==='scores',familyPage=where==='family',autumnPage=where==='autumn',ideas=where==='inventor';
    scorePanel?.close();scorePanel=null;
    const year=where==='year',wishes=where==='mirror';
    mirror.setAttribute('aria-pressed',String(wishes));
    mirror.disabled=!board||busy||!root.BoxAutumnTopic||wishes;
    yearbook.setAttribute('aria-pressed',String(year));
    yearbook.disabled=!board||busy||!root.BoxAutumnTopic||year;
    title.textContent=wishes?'魔镜许愿':year?'我的2012':ideas?'发明家':autumnPage?'幸福是什么':familyPage?'六一话题':publicScores?'推推话题':'推推勋章';
    scope.textContent=wishes?'魔镜话题 · 通过审核后展示愿望和编号':familyPage||autumnPage||ideas||year?'本机评审 · 审核通过后按编号展示':publicScores?'本机重温 · 本人确认后匿名展示':'本机话题 · 仅自己可见';
    inventor.setAttribute('aria-pressed',String(ideas));
    inventor.disabled=!board||busy||!root.BoxAutumnTopic||ideas;
    autumn.setAttribute('aria-pressed',String(autumnPage));
    autumn.disabled=!board||busy||!root.BoxAutumnTopic||autumnPage;
    family.setAttribute('aria-pressed',String(familyPage));
    family.disabled=!board||busy||!root.BoxFamilyTopic||familyPage;
    scores.setAttribute('aria-pressed',String(publicScores));
    scores.disabled=!board||busy||!root.BoxScoreTopics||publicScores;
    list.setAttribute('aria-pressed',String(where==='book'));
    mail.setAttribute('aria-pressed',String(where==='mail'));
    list.disabled=mail.disabled=!board||busy;
    root.BoxWeave?.paint(dialog,board?.template);
    mailCount();
    notice.textContent='';
    page.replaceChildren();
  }
  function button(label,action,cls=''){
    const b=make('button',cls,label);b.type='button';
    b.onclick=()=>{if(!busy&&b.isConnected&&current(generation))action();};
    return b;
  }
  function stage(heading,text,...actions){
    const art=make('div',artOf(chosen));art.setAttribute('aria-hidden','true');
    const content=make('section','ttContent'),bar=make('div','ttActions');
    const intro=make('p','ttIntro',text);
    content.append(make('h3','',heading),intro);
    bar.append(...actions);
    page.append(art,content);content.append(bar);
    return {content,bar,intro};
  }
  function words(target,text){target.intro.after(make('p','ttWords',text));}
  const main=(label,fn)=>button(label,fn,'primary');
  function portrait(c,size=''){
    const pic=make('div','ttPortrait '+size);
    if(c.pixels)pic.append(root.BoxTuituiFace.draw(c.pixels));
    else{
      pic.classList.add('empty');
      pic.setAttribute('role','img');pic.setAttribute('aria-label','还没有推推头像');
    }
    return pic;
  }
  function shelf(){
    if(!board||busy)return;
    header('book');pending=null;
    const grid=make('div','ttGrid'),side=make('div','ttSide');
    for(const c of marks()){
      const owned=c.earnedAt!==null;
      const tile=button('',()=>{chosen=c.badge;detail();},'ttTile'+(owned?' earned':''));
      tile.setAttribute('aria-label',c.name);
      tile.append(make('span',artOf(c.badge)),make('strong','',c.name),
        make('span','ttLabel',owned?'已获得':'点我看条件'));
      grid.append(tile);
    }
    const face=card('face'),amount=marks().filter(c=>c.earnedAt!==null).length;
    side.append(make('h3','','我的推推'),portrait(face),main(face.pixels?'更换头像':'上传',()=>{chosen='face';upload();}),
      make('p','ttTotal','已获勋章 '+amount+' / '+marks().length));
    if(minigames){
      const p=profile(),target={account:board.account,server:board.server,scene:p?.scene};
      const entry=button('推推小游戏',()=>games(target),'ttMinis');
      entry.setAttribute('aria-label','推推小游戏');
      side.append(entry);
    }
    if(root.BoxWeave){
      const entry=button('模板设计赛',openTemplates,'ttWeave');
      entry.setAttribute('aria-label','模板设计赛');side.append(entry);
    }
    page.append(side,grid);
    root.BoxWeave?.paint(dialog,board.template);
  }
  function openTemplates(){
    if(!root.BoxWeave||!board||busy)return;
    header('templates');title.textContent='推推模板';
    scope.textContent='本机设计赛 · 入选后按编号公开';
    const n=++generation;
    scorePanel=root.BoxWeave.create({page,notice,request,make,button,profile,nonce,
      valid:()=>current(n),
      apply:c=>{board.template=c;root.BoxWeave.paint(dialog,c);},
      back:()=>{if(current(n))shelf();}});
    scorePanel.open();
  }
  function games(target){
    header('book');
    scope.textContent='推推小游戏 · 六项常驻成就';
    const art=make('div','ttRankArt');art.setAttribute('aria-hidden','true');
    const panel=make('section','ttContent'),bar=make('div','ttActions');
    panel.append(make('h3','','小游戏风云榜'),
      make('p','ttIntro','本机规则 · 任一站台有过有效正分，就能到荣誉墙手动领取该项勋章。每项一枚，领取后可自行佩戴。'),
      make('p','ttIntro','前往会关闭面包机，未发布的草稿和附件不会保留。'),bar);
    bar.append(button('留在推推',shelf),main('去小游戏风云榜',()=>{
      if(!minigames(target))notice.textContent='请等站台和房间同步后再试。';
    }));
    page.append(art,panel);
  }
  function upload(){
    header('book');
    if(!root.BoxTuituiFace){issue(Error('头像功能暂时没有准备好，请重新打开面包机。'));return;}
    finishEditor=root.BoxTuituiFace.editor({page,make,button,main,request,board,cancel:detail,
      active:()=>current(generation),save:pixels=>send('photo',pixels)});
  }
  function clearFace(){
    header('book');
    const info=make('div','ttContent'),bar=make('div','ttActions');
    bar.append(button('先留着',detail),main('确认清除头像',()=>send('forget')));
    info.append(make('h3','','清除这张头像？'),make('p','ttIntro','清除后不能恢复。勋章和游戏里的装扮都保留。'),bar);
    page.append(portrait(card(),'large'),info);
  }
  function detail(){
    header('book');
    const c=card(),owned=c.earnedAt!==null,face=chosen==='face';
    if(chosen==='dragon'){
      const x=stage(c.name,'本机每年 6 月 6 日至 7 月 3 日，在端午游戏技能大比拼发一条推推就能获得。无须先玩游戏。图案为本机示意。',
        button('返回勋章册',shelf));
      x.intro.after(make('p','ttDate',owned?'获得于 '+stamp(c.earnedAt):'尚未获得'));
      if(dragonReady())x.bar.append(main('去端午话题',()=>openDragon(false)));
      else notice.textContent='请重新打开面包机载入端午话题。';
      return;
    }
    const x=stage(c.name,face?'为自己的推推上传头像，裁好小图再保存。':'在话题里写下一个有趣的梦，就能得到这枚勋章。',
      button('返回勋章册',shelf),face?main(c.pixels?'更换头像':'上传头像',upload):main('打开话题',topic));
    if(c.pixels)x.bar.append(button('清除头像',clearFace));
    x.intro.after(make('p','ttDate',owned?'获得于 '+stamp(c.earnedAt):'尚未获得'));
  }
  function topic(){
    header('book');
    const c=card(),heading='我做过的有趣的梦';
    if(c.text){
      const x=stage(heading,'我在话题里留下的梦',button('返回勋章',detail),button('清除这段梦',erase));
      words(x,c.text);return;
    }
    const send=main('发布预览',preview);
    const x=stage(heading,'写一行，最多 40 个字。请别写联系方式。',button('返回勋章',detail),send);
    const input=make('textarea','ttDraft'),counter=make('div','ttCount');
    input.maxLength=80;input.value=draft;input.setAttribute('aria-label','我的梦境');
    input.placeholder='昨晚我梦见……';input.autocomplete='off';
    input.oninput=()=>{
      draft=input.value;
      const n=Array.from(draft.trim().normalize('NFC')).length;
      counter.textContent=n+' / 40';
      send.disabled=n<1||n>40||/[\p{Cc}\p{Cs}\p{Cf}<>\u2028\u2029]/u.test(draft);
      notice.textContent=send.disabled&&draft?'请写一行，限 1 至 40 个字。':'';
    };
    x.intro.after(input,counter);input.oninput();input.focus();
  }
  function preview(){
    header('book');
    const x=stage('要留下这个梦吗？','本机话题只有你能看。不会发到全服面包墙。',button('返回修改',topic),main('确认发布',()=>send('post')));
    words(x,draft.trim().normalize('NFC'));
  }
  function erase(){
    header('book');
    const x=stage('清除这段梦？','清除后无法找回原文。勋章和获得日期会保留。',button('取消清除',topic),main('确认清除',()=>send('forget')));
    words(x,card().text);
  }
  function mailbox(){
    if(busy||!board)return;
    header('mail');
    const items=marks().filter(c=>c.earnedAt!==null).sort((a,b)=>b.earnedAt-a.earnedAt);
    if(!items.length){stage('还没有通知','拿到推推勋章后，可以在这里查收。',main('去看勋章',shelf));return;}
    const messages=make('div','ttMailList');
    for(const c of items){
      const el=make('section','ttLetter'),body=make('div');
      body.append(make('h3','','获得「'+c.name+'」'),make('p','ttDate',stamp(c.earnedAt)+(unread(c)?' · 未读':' · 已读')));
      const label=unread(c)?'查看并标为已读':'查看勋章';
      const view=main(label,()=>{chosen=c.badge;if(unread(c))send('read');else detail();});
      if(items.length>1)view.setAttribute('aria-label',label+'，'+c.name);
      el.append(make('span',artOf(c.badge)),body,view);messages.append(el);
    }
    page.append(messages);
  }
  function validBoard(b){
    const p=profile();
    if(!p||p.account!==b?.account||p.server!==b.server||!Array.isArray(b.badges)||b.badges.length!==2)return false;
    if('dragonBadge' in b&&!validDragon(b.dragonBadge))return false;
    return b.badges.every((c,i)=>{
      if(!c||c.badge!==(i?'face':'dream')||c.name!==(i?'有头有脸':'重温旧梦')||
         !Number.isSafeInteger(c.version)||c.version<0)return false;
      if(!c.version)return c.earnedAt===null&&c.readAt===null&&!('text' in c)&&!('pixels' in c);
      return Number.isSafeInteger(c.earnedAt)&&c.earnedAt>0&&c.earnedAt<8e15&&
        (c.readAt===null||Number.isSafeInteger(c.readAt)&&c.readAt>0)&&
        (i?!('text' in c)&&(!('pixels' in c)||typeof c.pixels==='string'&&c.pixels.length===14400&&!/[^a-zA-Z0-9+/]/.test(c.pixels)):
          !('pixels' in c)&&(!('text' in c)||typeof c.text==='string'&&c.text.length>0&&c.text.length<=80));
    });
  }
  function validReply(data,body){
    const r=data?.receipt,b=data?.tuitui;
    if(!validBoard(b)||b.account!==body.owner||b.server!==body.server||
       r?.requestId!==body.requestId||r.server!==body.server||r.action!==body.action||r.badge!==body.badge||
       r.version!==body.version+1||r.awarded!==(body.version===0)||!Number.isSafeInteger(r.at))return false;
    const c=marks(b).find(row=>row.badge===body.badge);
    if(!c||body.badge==='dragon'&&body.action!=='read')return false;
    return c.version>=r.version&&(r.awarded?c.earnedAt===r.at:c.earnedAt===card().earnedAt)&&
      (body.action==='post'?c.text===body.text.trim().normalize('NFC'):
        body.action==='photo'?c.pixels===body.pixels:
        body.action==='forget'?!('text' in c)&&!('pixels' in c):c.readAt===r.at);
  }
  function wait(text){
    busy=true;header('');
    const block=make('div','ttWaiting',text);block.setAttribute('role','status');page.append(block);
  }
  function issue(error){
    const retry=!!pending&&!error.status;
    if(!retry)pending=null;
    busy=false;header('');list.disabled=mail.disabled=scores.disabled=family.disabled=autumn.disabled=inventor.disabled=mirror.disabled=yearbook.disabled=true;
    page.append(make('h3','ttError',error.message||'暂时没有读到记录。'));
    const actions=make('div','ttActions');
    if(!retry&&board&&error.code==='TUITUI_TEXT')actions.append(button('继续修改',topic));
    actions.append(button('重新查看',load));
    if(retry)actions.append(main('重试原操作',submit));
    page.append(actions);
  }
  async function load(recruit=false){
    if(busy||!current(generation))return;
    const n=++generation;wait('正在翻开勋章册…');
    try{
      const data=await request('/api/tuitui');
      if(!current(n))return;
      if(!validBoard(data?.tuitui))throw Error('请重新核对账号和推推记录。');
      board=data.tuitui;
      if(card('dream').text)draft='';
      busy=false;
      if(recruit==='junior'&&root.BoxJuniorPress){
        header('scores');
        scorePanel=root.BoxJuniorPress.create({page,notice,profile,nonce,request,make,button,
          valid:()=>current(n),back:()=>{if(current(n))shelf();}});
        scorePanel.open();
      }else if(recruit===true&&root.BoxTrafficRecruit){
        header('scores');
        scorePanel=root.BoxTrafficRecruit.create({page,notice,profile,nonce,request,make,button,
          valid:()=>current(n),back:()=>{if(current(n))shelf();}});
        scorePanel.open();
      }else shelf();
    }catch(e){if(current(n))issue(e);}
  }
  function send(action,pixels){
    if(busy||!board||chosen==='dragon'&&action!=='read')return;
    let requestId;
    try{requestId=nonce();}catch(e){notice.textContent=e.message;return;}
    pending={action,badge:chosen,requestId,owner:board.account,server:board.server,version:card().version,
      confirmed:true,...(action==='post'&&{text:draft}),...(action==='photo'&&{pixels})};
    submit();
  }
  async function submit(){
    if(!pending||busy||!current(generation))return;
    const n=++generation,body=pending;
    wait('正在核对推推记录…');
    try{
      const data=await request('/api/tuitui/action',{method:'POST',body});
      if(!current(n))return;
      if(!validReply(data,body))throw Error('没有收到完整回执，请核对记录。');
      board=data.tuitui;pending=null;busy=false;
      if(body.action==='read'){detail();return;}
      if(body.badge==='face'){
        if(body.action==='forget'){detail();notice.textContent='已清除头像，勋章仍在。';return;}
        header('book');
        const info=make('div','ttContent'),bar=make('div','ttActions');
        bar.append(button('返回勋章册',shelf),main('查看通知',mailbox));
        info.append(make('h3','',data.receipt.awarded?'获得「有头有脸」':'推推头像已更新'),
          make('p','ttIntro','这张头像只在自己的推推勋章册中显示。'),bar);
        page.append(portrait(card(),'large'),info);return;
      }
      draft='';
      if(body.action==='forget'){detail();notice.textContent='已清除梦境，勋章仍在。';return;}
      header('book');
      const x=stage(data.receipt.awarded?'获得「重温旧梦」':'新梦已经保存','只有你能看到这个梦。',button('回到话题',topic),main('查看通知',mailbox));
      words(x,card().text);
    }catch(e){if(current(n))issue(e);}
  }
  function hide(){
    scorePanel?.close();scorePanel=null;
    finishEditor?.();finishEditor=null;chosen='dream';
    generation++;pending=board=null;busy=false;notice.textContent='';page.replaceChildren();
    root.BoxWeave?.paint(dialog,null);
    if(dialog.open)dialog.close();
  }
  for(const [control,topic] of [[autumn,'happy'],[inventor,'inventor'],[mirror,'mirror'],[yearbook,'year']]){
    control.onclick=()=>{
      if(control.disabled||!current(generation))return;
      header(topic==='happy'?'autumn':topic);
      scorePanel=root.BoxAutumnTopic.create({topic,page,notice,profile,nonce,request,make,button,valid:()=>current(generation)});
      scorePanel.open();
    };
  }
  family.onclick=()=>{
    if(family.disabled||!current(generation))return;
    header('family');
    scorePanel=root.BoxFamilyTopic.create({page,notice,profile,nonce,request,make,button,valid:()=>current(generation)});
    scorePanel.open();
  };
  function openScores(){
    header('scores');
    const n=++generation;
    scorePanel=root.BoxScoreTopics.create({page,notice,profile,nonce,request,make,button,valid:()=>current(n),
      dragon:dragonReady()?()=>openDragon(true):null});
    scorePanel.open();
  }
  async function openDragon(fromSports){
    if(!dragonReady()||!current(generation))return;
    header('scores');
    const n=++generation,waiting=make('div','ttWaiting','正在翻开端午话题…');
    waiting.setAttribute('role','status');page.append(waiting);
    let stopped=false,child;
    const active=()=>!stopped&&current(n);
    const back=()=>{if(active())fromSports?openScores():detail();};
    scorePanel={close(){stopped=true;child?.close();}};
    const acceptBadge=c=>{
      if(!active()||!validDragon(c)||c.version<board.dragonBadge.version||
        board.dragonBadge.earnedAt!==null&&board.dragonBadge.earnedAt!==c.earnedAt)return false;
      board={...board,dragonBadge:c};mailCount();return true;
    };
    try{
      const mod=await import('./dragon-topic.js?v=video-665');
      if(!active()||!waiting.isConnected)return;
      if(mod.topic!==53767||typeof mod.create!=='function')throw Error();
      child=mod.create({page,notice,profile,nonce,request,make,button,valid:active,acceptBadge,back,
        backLabel:fromSports?'返回话题':'返回勋章'});
      child.open();
    }catch{
      if(!active())return;
      page.replaceChildren(make('h3','ttError','端午话题暂未载入。'),
        button('返回',back),main('重新载入',()=>openDragon(fromSports)));
    }
  }
  scores.onclick=()=>{
    if(!scores.disabled&&current(generation))openScores();
  };
  list.onclick=()=>{if(!list.disabled&&current(generation))shelf();};
  mail.onclick=()=>{if(!mail.disabled&&current(generation))mailbox();};
  close.onclick=hide;
  dialog.oncancel=e=>{e.preventDefault();hide();};
  return {
    open(recruit=false){if(stopped||dialog.open||!valid())return;dialog.showModal();load(recruit);},
    destroy(){stopped=true;hide();draft='';}
  };
}
root.BoxTuitui={book};
})(window);
