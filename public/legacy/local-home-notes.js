/* app_1102. Hosts use the right leaf of the original book. A visitor
 * can only see the messages they themselves left on this visit's board. */
(function(root){
 'use strict';
 if(root.BoxHomeNotes)return;
 const integer=(n,min=1)=>Number.isSafeInteger(n)&&n>=min;
 function valid(messages,actor,owner){
  const m=messages,guest=actor!==owner;
  return !!m&&m.writable===guest&&integer(m.page)&&integer(m.total,0)&&m.pageSize===4&&
    m.pages===Math.max(1,Math.ceil(m.total/4))&&m.page<=m.pages&&Array.isArray(m.items)&&
    m.items.length===Math.min(4,m.total-4*(m.page-1))&&m.items.every(n=>
      n&&integer(n.id)&&integer(n.sentAt,0)&&n.sentAt<=8640000000000000&&
      typeof n.author?.account==='string'&&/^[1-9]\d{6}$/.test(n.author.account)&&
      (guest?n.author.account===actor:n.author.account!==actor)&&
      typeof n.author.name==='string'&&n.author.name.length>0&&n.author.name.length<=24&&
      typeof n.text==='string'&&n.text.trim()&&Array.from(n.text).length<=48);
 }
 function create({panel,make,control,timeLabel,actor,owner,scene,server,active,onChange,showCard,close}){
  const guest=actor!==owner;
  let data,host,draft='',receipt=null,pending=false,job=null,ask=null,dirty=false,flash='',ended=false;
  const usable=()=>!ended&&active();
  const focus=el=>el?.focus?.({preventScroll:true});
  function dismiss(){
   ended=true;job?.abort();job=null;receipt=null;draft='';data=null;ask=null;
  }
  function scope(r){
   return r.account===actor&&r.owner?.account===owner&&typeof r.owner.name==='string'&&
      r.scene===scene&&r.server===server;
  }
  function report(message){
   flash=message;
   const label=panel.querySelector('.hn-status');
   if(label)label.textContent=message;
  }
  function changed(){
   if(!usable())return;
   if(pending||ask||panel.parentElement?.inert){dirty=true;return;}
   flash='';
   if(guest)load(data?.page||1);
   else onChange(data?.page||1);
  }
  function finish(){
   if(dirty&&!ask&&usable()&&!pending){dirty=false;changed();}
  }
  function cancel(){ask=null;flash='';draw();finish();}
  async function send(body){
   if(!usable()||pending||panel.parentElement?.inert)return;
   const posting=body.action==='post',originalPage=data?.page||1;
   pending=true;ask=null;dirty=false;flash=posting?'正在送出…':'正在移除…';draw();
   job=new AbortController();
   try{
    const r=await root.BoxAPI.request('/api/home/notes/action',{method:'POST',adoptProfile:false,signal:job.signal,body});
    if(!usable())return;
    if(!scope(r)||!integer(r.id)||!posting&&r.id!==body.id)throw Error('小家已变化，请重新打开。');
    if(posting){draft='';receipt=null;}
    flash=posting&&!r.removed?'留言已送到。':'留言已移除。';
    pending=false;job=null;dirty=false;
    if(guest)return load(posting?1:originalPage);
    onChange(originalPage);
   }catch(e){
    if(!usable())return;
    if(e.status===401||e.code==='VISIT_FORBIDDEN'||e.code==='HOME_NOTE_SCENE'){close();return;}
    pending=false;job=null;
    if(posting&&e.status&&e.status<500)receipt=null;
    flash=e.message||'结果待确认，请重试。';draw();finish();
   }
  }
  async function load(page=1){
   if(!guest||pending||!usable())return;
   pending=true;job=new AbortController();
   if(!data)draw();
   try{
    const r=await root.BoxAPI.request('/api/home/notes?owner='+encodeURIComponent(owner)+'&page='+page,
       {signal:job.signal,adoptProfile:false});
    if(!usable())return;
    if(!scope(r)||!valid(r.messages,actor,owner))throw Error('留言资料无法确认。');
    host=r.owner.name;data=r.messages;
   }catch(e){
    if(!usable())return;
    if(e.status===401||e.code==='VISIT_FORBIDDEN'||e.code==='HOME_NOTE_SCENE'){close();return;}
    data=null;flash=e.message||'留言未载入。';
   }finally{
    if(usable()){
     const input=panel.querySelector('.hn-input'),typing=!!input&&document.activeElement===input;
     const caret=typing?[input.selectionStart,input.selectionEnd]:null;
     pending=false;job=null;draw();
     if(typing&&data){
      const current=panel.querySelector('.hn-input');
      focus(current);current?.setSelectionRange?.(...caret);
     }
     finish();
    }
   }
  }
  function prepare(){
   if(pending||ask)return;
   const text=draft.trim();
   if(!text||Array.from(text).length>48)return report('请写 1～48 个字。');
   if(!root.crypto?.getRandomValues)return report('请升级浏览器后再试。');
   if(!receipt||text!==receipt.text){
    receipt={requestId:Array.from(root.crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join(''),text};
   }
   ask={action:'post',owner,scene,server,...receipt};flash='';draw();
  }
  function remove(row){
   if(pending||ask||!data?.items.includes(row))return;
   ask={action:'remove',owner,scene,server,id:row.id};flash='';draw();
  }
  function confirm(area){
   const op=ask,posting=op.action==='post',note=posting?op.text:data.items.find(r=>r.id===op.id)?.text;
   const pane=make('div','hn-confirm'),actions=make('div','hn-actions');
   const back=control('hn-btn','取消',cancel);
   pane.append(make('strong','',posting?'给 '+host+' 留言？':guest?'撤回这条留言？':'移除这条留言？'),
    make('p','hn-preview',note),make('span','',posting?'只有你与房主能在留言板看到，请勿透露个人信息。':'移除后，双方的留言板都将不再显示。'));
   actions.append(back,control('hn-btn hn-primary',posting?'确认留言':guest?'确认撤回':'确认移除',()=>send(op)));
   pane.append(actions);area.append(pane);focus(back);
  }
  function compose(area){
   const box=make('div','hn-form'),input=make('textarea','hn-input'),meter=make('span','hn-count');
   input.value=draft;input.maxLength=96;input.disabled=pending;
   input.setAttribute('aria-label','给房主留言，限48字');input.placeholder='写下问候吧，只有你和房主能看到。';
   const update=()=>{draft=input.value;meter.textContent=Array.from(draft.trim()).length+'/48';};
   input.addEventListener('input',()=>{update();report('');});update();
   box.append(input,meter,control('hn-btn hn-primary','写好了',prepare,pending));area.append(box);
  }
  function rowArea(item){
   const row=make('div','hn-row'),head=make('div','hn-meta');
   if(guest)head.append(make('strong','hn-author','我'));
   else{
    const name=control('home-visitors-name hn-author',item.author.name,()=>showCard(item.author,name),pending);
    name.title=item.author.name;head.append(name);
   }
   const time=make('time','hn-date',timeLabel(item.sentAt).slice(5,16));time.title=timeLabel(item.sentAt);
   const action=control('hn-remove',guest?'撤回':'移除',()=>remove(item),pending);
   action.setAttribute('aria-label',(guest?'撤回':'移除')+item.author.name+'的留言：'+item.text);
   head.append(time,action);row.append(head,make('p','hn-copy',item.text));return row;
  }
  function draw(){
   if(!usable())return;
   const area=panel.querySelector('.home-visitors-messages');
   if(!area)return;
   area.replaceChildren();
   if(ask){confirm(area);return;}
   if(guest){
    const title=make('div','hn-heading',data?host+' 的小家留言板':'小家留言板');area.append(title);
   }
   if(data){
    const list=make('div','hn-list');
    if(!data.total)list.append(make('span',guest?'hn-help':'home-visitors-sr-only',guest?'你还没给房主留过言，来打个招呼吧！':'留言板为空'));
    else for(const row of data.items)list.append(rowArea(row));
    area.append(list);
    const turn=delta=>{if(!pending){flash='';const page=data.page+delta;if(guest)load(page);else onChange(page);}};
    const bar=make('div','hn-pages');
    if(guest||data.total){
     const up=control('hn-prev',guest?'上一页':'',()=>turn(-1),pending||data.page<=1);
     const down=control('hn-next',guest?'下一页':'',()=>turn(1),pending||data.page===data.pages);
     up.setAttribute('aria-label','上一页留言');down.setAttribute('aria-label','下一页留言');
     bar.append(up,make('span','hn-page',data.page+' / '+data.pages),down);area.append(bar);
    }
    if(guest)compose(area);
   }else if(guest&&!pending)area.append(control('hn-btn','重读留言',()=>{flash='';load();}));
   const status=make('p','hn-status',pending&&!data?'正在打开留言板…':flash);
   status.setAttribute('role','status');area.append(status);
  }
  function mount(messages,locked){
   if(guest||ended||job)return;
   data=messages;pending=locked;ask=null;
   if(!pending)flash='';
   draw();
   if(!pending)finish();
  }
  return {load,mount,changed,dismiss,finish,
    escape(){if(!ask)return false;cancel();return true;},
    get blocked(){return !!ask||!!job;},get page(){return data?.page||1;}};
 }
 root.BoxHomeNotes={valid,create};
})(window);
