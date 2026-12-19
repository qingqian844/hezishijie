(function(){
  'use strict';
  const host=window.parent,$=id=>document.getElementById(id);
  const api=host!==window&&host.BoxAPI,profile=api?.getProfile?.();
  const source=location.hash.slice(1),anchor=profile&&{account:String(profile.account),server:profile.server,scene:profile.scene};
  const tray=$('tray'),page=$('page'),buttons=$('buttons'),notice=$('notice');
  const stopper=new AbortController();
  const name=value=>value==='help'?'操作帮助':'第 '+value+' 期盒报';
  const size=value=>[...value.trim().normalize('NFC')].length;
  const stamp=value=>new Date(value+8*3600000).toISOString().slice(5,16).replace('T',' ');
  const match=p=>!!anchor&&String(p?.account)===anchor.account&&p?.server===anchor.server&&p?.scene===anchor.scene;
  const here=()=>!stopper.signal.aborted&&match(api?.getProfile?.())&&host.BoxScenes?.current===anchor.scene;
  const node=(tag,text,cls)=>{const el=document.createElement(tag);if(text!=null)el.textContent=text;if(cls)el.className=cls;return el;};
  const requestId=()=>Array.from(crypto.getRandomValues(new Uint8Array(16)),n=>n.toString(16).padStart(2,'0')).join('');
  let busy=false,data=null,selection=null,draft={subject:'',message:''},preview=false;
  function exit(){
    stopper.abort();
    if(host!==window)host.postMessage({type:'box-world:feedback-close'},location.origin);
  }
  $('back').textContent=source==='help'?'返回操作帮助':'返回本期盒报';
  $('back').onclick=exit;
  window.addEventListener('pagehide',()=>stopper.abort(),{once:true});
  document.addEventListener('keydown',event=>{
    if(event.key==='Escape'){
      event.preventDefault();
      if(preview&&!busy)write();else exit();
    }else if(event.key==='Tab'){
      const items=[...document.querySelectorAll('button:enabled,input:enabled,textarea:enabled')];
      if(event.shiftKey&&document.activeElement===items[0]){event.preventDefault();items.at(-1).focus();}
      else if(!event.shiftKey&&document.activeElement===items.at(-1)){event.preventDefault();items[0].focus();}
    }
  });
  function note(text,error=false){notice.textContent=text;notice.className=error?'error':'';}
  function button(parent,title,fn,cls){
    const b=node('button',title,cls);b.type='button';
    b.onclick=()=>{if(b.isConnected&&!b.disabled&&!busy&&here())fn();};
    parent.append(b);return b;
  }
  function lock(){
    for(const b of document.querySelectorAll('button,input,textarea')){
      if(b!==$('back'))b.disabled=busy;
    }
    $('write').disabled=busy||!data||data.remaining===0;
  }
  function paper(){
    page.replaceChildren();buttons.replaceChildren();page.scrollTop=0;note('');preview=false;
  }
  function drawTray(){
    const rows=data?.letters||[],unread=rows.filter(r=>r.replied!==null&&r.opened===null).length;
    $('badge').textContent=unread?unread+' 封新回信':'';
    const y=tray.scrollTop;tray.replaceChildren();
    for(const row of rows){
      const b=button(tray,null,()=>load({action:'read',id:row.id}));
      b.setAttribute('aria-current',String(row.id===selection?.id));
      const sub=node('small',stamp(row.created));
      sub.append(node('b',row.replied===null?'已寄出':row.opened===null?'新回信':'已回信',row.replied!==null&&row.opened===null?'unread':''));
      b.append(node('strong',row.subject),sub);
    }
    if(!rows.length)tray.append(node('p','寄出第一封信后，在这里查看回信。','blank'));
    tray.scrollTop=y;
  }
  function intro(text){
    selection=null;paper();drawTray();
    page.append(node('h2','欢迎来到盒子信箱'),node('p','这里收集关于游戏的建议和给盒报编辑的留言。只有本站管理员可以回信，不会公开投稿，也不会自动发奖。'),
      node('p','点左侧的题目看原信和回信。点「刷新」查收新回信。'));
    note(text||'24 小时内还可寄 '+data.remaining+' 封。');
  }
  function write(){
    if(busy||!data||!here())return;
    if(!data.remaining)return intro('24 小时内已寄出 3 封。');
    selection=null;paper();drawTray();
    page.append(node('h2','写给'+(source==='help'?'游戏管理员':'盒报编辑')+' · '+name(source)));
    const subject=node('input'),message=node('textarea');
    for(const [el,key,label,max] of [[subject,'subject','题目',30],[message,'message','内容',300]]){
      const title=node('label',label+'（最多 '+max+' 字）');title.htmlFor=el.id=key;
      el.value=draft[key];el.maxLength=2*max;el.autocomplete='off';
      el.oninput=()=>{draft[key]=el.value;update();};page.append(title,el);
    }
    const update=()=>note('已写 '+size(message.value)+' / 300 字　·　24 小时内还可寄 '+data.remaining+' 封');
    update();
    button(buttons,'预览来信',()=>{
      const head=subject.value.trim(),body=message.value.trim();
      if(!head||!body||size(head)>30||size(body)>300){
        note(!head?'你还没有输入题目！':!body?'你还没有输入内容！':'请把题目和内容缩短一些。',true);
        return (!head||size(head)>30?subject:message).focus();
      }
      draft={subject:head,message:body};confirm();
    },'accept');
    subject.focus();
  }
  function show(l){
    page.append(node('h2',l.subject),node('small',name(l.source)+(l.created?'　'+stamp(l.created)+' 寄出':'')),node('p',l.message));
    if(l.reply){
      const reply=node('div',null,'reply');
      reply.append(node('h3','管理员回信 · '+stamp(l.replied)),node('p',l.reply));page.append(reply);
    }
  }
  function confirm(){
    paper();preview=true;show({...draft,source});
    note('寄出后本站管理员可以阅读，不保证有回信。');
    button(buttons,'继续修改',write,'quiet');
    button(buttons,'确认寄出',()=>load({action:'send',source,...draft,requestId:requestId()}),'accept');
  }
  function detail(text){
    paper();drawTray();show(selection);
    note(text||(selection.reply?'已收到管理员回信。':'已寄出，暂无回信。'));
    button(buttons,'删除此信',()=>{
      buttons.replaceChildren();note('将删除原信和回信，不能撤销，也不会返还次数。',true);
      button(buttons,'保留',()=>detail(),'quiet');
      button(buttons,'确认删除',()=>load({action:'discard',id:selection.id}),'warn');
    },'quiet');
  }
  async function load(command){
    if(busy||!here())return;
    busy=true;lock();note('正在查收…');
    try{
      const response=await api.request('/api/feedback/action',{method:'POST',adoptProfile:false,signal:stopper.signal,body:{...command,...anchor}});
      if(!here())return;
      const {action,id,letters,remaining,letter}=response;
      if(!match(response)||action!==command.action||command.id&&command.id!==id||
          !Number.isInteger(remaining)||remaining<0||remaining>3||!Array.isArray(letters)||letters.length>90||
          action==='read'&&letter?.id!==id||action==='send'&&!letters.some(r=>r.id===id&&r.source===source)||
          action==='discard'&&letters.some(r=>r.id===id))throw Error('信箱信息没有核对上。');
      data=response;busy=false;
      if(action==='send'){
        const sent={...draft,id,source,created:letters.find(r=>r.id===id).created};
        draft={subject:'',message:''};selection=sent;tray.scrollTop=0;
        detail('你的留言已经发送成功！24 小时内还可寄 '+remaining+' 封。');
      }else if(action==='read'){selection=letter;detail();}
      else if(action==='discard')intro('信件已删除。');
      else if(remaining&&!letters.some(r=>r.replied!==null&&r.opened===null))write();
      else intro();
    }catch(error){
      if(!here())return;
      const unknown=!error.status||error.status>=500;
      paper();
      const sending=command.action==='send';
      page.append(node('h2',unknown?'尚未确认结果':'暂时无法办理'));
      if(sending)show({...draft,source});
      note(error.message||'请检查网络连接。',true);
      if(unknown)button(buttons,'重试同一请求',()=>load(command),'accept');
      if(sending&&!unknown)button(buttons,'继续修改',write,'quiet');
      button(buttons,'刷新信箱',()=>load({action:'list'}),'quiet');
    }finally{busy=false;if(here())lock();}
  }
  $('write').onclick=write;$('refresh').onclick=()=>load({action:'list'});
  if(!here()||!/^(?:help|\d{2,8})$/.test(source)){note('请从游戏里的操作帮助或盒报打开信箱。',true);return;}
  load({action:'list'});
})();
