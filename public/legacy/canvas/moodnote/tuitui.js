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
function book({dialog,request,profile,nonce,valid}){
  let generation=0,board=null,pending=null,stopped=false,draft='',busy=false;
  const page=document.getElementById('ttPage');
  const list=document.getElementById('ttList'),mail=document.getElementById('ttMail');
  const close=document.getElementById('ttClose'),notice=document.getElementById('ttNotice');
  const current=n=>!stopped&&dialog.open&&generation===n&&valid();
  const card=()=>board.badges[0];
  const unread=c=>c.earnedAt!==null&&c.readAt===null;
  function header(where){
    list.setAttribute('aria-pressed',String(where==='book'));
    mail.setAttribute('aria-pressed',String(where==='mail'));
    list.disabled=mail.disabled=!board||busy;
    const count=board?.badges.filter(unread).length||0;
    mail.textContent='通知'+(count?' · '+count:'');
    mail.classList.toggle('unread',!!count);
    notice.textContent='';
    page.replaceChildren();
  }
  function button(label,action,cls=''){
    const b=make('button',cls,label);b.type='button';
    b.onclick=()=>{if(!busy&&b.isConnected&&current(generation))action();};
    return b;
  }
  function stage(heading,text,...actions){
    const art=make('div','ttMoon');art.setAttribute('aria-hidden','true');
    const content=make('section','ttContent'),bar=make('div','ttActions');
    const intro=make('p','ttIntro',text);
    content.append(make('h3','',heading),intro);
    bar.append(...actions);
    page.append(art,content);content.append(bar);
    return {content,bar,intro};
  }
  function words(target,text){target.intro.after(make('p','ttWords',text));}
  const main=(label,fn)=>button(label,fn,'primary');
  function shelf(){
    if(!board||busy)return;
    header('book');
    const c=card(),owned=c.earnedAt!==null;
    const tile=button('',detail,'ttTile'+(owned?' earned':''));
    tile.setAttribute('aria-label',c.name);
    tile.append(make('span','ttMoon'),make('strong','',c.name),
      make('span','ttLabel',owned?'已获得':'点我看条件'));
    const grid=make('div','ttGrid');grid.append(tile);
    const side=make('div','ttSide');
    side.append(make('h3','','我的勋章'),make('b','ttTotal',Number(owned)+' / 1'),
      make('p','',unread(c)?'收到新通知啦！':owned?'点勋章，重读那个梦。':'轻点勋章查看获得方法。'));
    page.append(grid,side);
    pending=null;
  }
  function detail(){
    header('book');
    const c=card(),owned=c.earnedAt!==null;
    const x=stage(c.name,'在话题里写下一个有趣的梦，就能得到这枚勋章。',button('返回勋章册',shelf),main('打开话题',topic));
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
    const c=card();
    if(c.earnedAt===null){stage('还没有通知','拿到推推勋章后，可以在这里查收。',main('去看勋章',shelf));return;}
    const x=stage('获得「'+c.name+'」','推推勋章已经放入你的勋章册。',button('返回勋章册',shelf),
      unread(c)?main('查看并标为已读',()=>send('read')):main('查看勋章',detail));
    x.intro.after(make('p','ttDate',stamp(c.earnedAt)+(unread(c)?' · 未读':' · 已读')));
  }
  function validBoard(b){
    const p=profile(),c=b?.badges?.[0];
    return p&&p.account===b?.account&&p.server===b.server&&Array.isArray(b.badges)&&b.badges.length===1&&
      c?.badge==='dream'&&c.name==='重温旧梦'&&Number.isSafeInteger(c.version)&&c.version>=0&&
      (c.version===0?c.earnedAt===null&&c.readAt===null&&!('text' in c):
        Number.isSafeInteger(c.earnedAt)&&c.earnedAt>0&&c.earnedAt<8e15&&
        (c.readAt===null||Number.isSafeInteger(c.readAt)&&c.readAt>0)&&
        (!('text' in c)||typeof c.text==='string'&&c.text.length>0&&c.text.length<=80));
  }
  function validReply(data,body){
    const r=data?.receipt,b=data?.tuitui;
    if(!validBoard(b)||b.account!==body.owner||b.server!==body.server||
       r?.requestId!==body.requestId||r.server!==body.server||r.action!==body.action||r.badge!==body.badge||
       r.version!==body.version+1||r.awarded!==(body.version===0)||!Number.isSafeInteger(r.at))return false;
    const c=b.badges[0];
    return c.version>=r.version&&(r.awarded?c.earnedAt===r.at:c.earnedAt===card().earnedAt)&&
      (body.action==='post'?c.text===body.text.trim().normalize('NFC'):
        body.action==='forget'?!('text' in c):c.readAt===r.at);
  }
  function wait(text){
    busy=true;header('');
    const block=make('div','ttWaiting',text);block.setAttribute('role','status');page.append(block);
  }
  function issue(error){
    const retry=!!pending&&!error.status;
    if(!retry)pending=null;
    busy=false;header('');list.disabled=mail.disabled=true;
    page.append(make('h3','ttError',error.message||'暂时没有读到记录。'));
    const actions=make('div','ttActions');
    if(!retry&&board&&error.code==='TUITUI_TEXT')actions.append(button('继续修改',topic));
    actions.append(button('重新查看',load));
    if(retry)actions.append(main('重试原操作',submit));
    page.append(actions);
  }
  async function load(){
    if(busy||!current(generation))return;
    const n=++generation;wait('正在翻开勋章册…');
    try{
      const data=await request('/api/tuitui');
      if(!current(n))return;
      if(!validBoard(data?.tuitui))throw Error('请重新核对账号和推推记录。');
      board=data.tuitui;
      if(card().text)draft='';
      busy=false;shelf();
    }catch(e){if(current(n))issue(e);}
  }
  function send(action){
    if(busy||!board)return;
    let requestId;
    try{requestId=nonce();}catch(e){notice.textContent=e.message;return;}
    pending={action,badge:'dream',requestId,owner:board.account,server:board.server,version:card().version,
      confirmed:true,...(action==='post'&&{text:draft})};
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
      draft='';
      if(body.action==='forget'){detail();notice.textContent='已清除梦境，勋章仍在。';return;}
      header('book');
      const x=stage(data.receipt.awarded?'获得「重温旧梦」':'新梦已经保存','只有你能看到这个梦。',button('回到话题',topic),main('查看通知',mailbox));
      words(x,card().text);
    }catch(e){if(current(n))issue(e);}
  }
  function hide(){
    generation++;pending=board=null;busy=false;notice.textContent='';page.replaceChildren();
    if(dialog.open)dialog.close();
  }
  list.onclick=()=>{if(!list.disabled&&current(generation))shelf();};
  mail.onclick=()=>{if(!mail.disabled&&current(generation))mailbox();};
  close.onclick=hide;
  dialog.oncancel=e=>{e.preventDefault();hide();};
  return {
    open(){if(stopped||dialog.open||!valid())return;dialog.showModal();load();},
    destroy(){stopped=true;hide();draft='';}
  };
}
root.BoxTuitui={book};
})(window);
