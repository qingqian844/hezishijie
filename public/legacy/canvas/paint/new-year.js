// 盒报 132 的两张稿纸。旧涂鸦、普通故事和接龙都保留自己的编辑器。
// 未点保存的内容仅留在本页，不用共享浏览器存储记录任何正文或笔迹。
(function(root){
  'use strict';
  const $=id=>document.getElementById(id);
  const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
  const token=s=>typeof s==='string'&&s.length===36&&/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(s);
  const slip=s=>typeof s==='string'&&s.startsWith('year-')&&token(s.slice(5));
  const station=n=>Number.isSafeInteger(n)&&n>=1&&n<=120;
  const time=n=>Number.isSafeInteger(n)&&n>=0&&n<253402272000000;
  const clean=s=>s.replace(/\r\n?/g,'\n').trim().normalize('NFC');
  const size=s=>[...s].length;
  const safe=(s,n)=>typeof s==='string'&&s===clean(s)&&size(s)<=n&&
    !/[<>\p{Cs}\p{Cf}\u0000-\u0009\u000b-\u001f\u007f-\u009f\u2028\u2029]|(?:https?:\/\/|www\.)/iu.test(s);
  function tale(c,sending){
    return !!c&&c.topic==='newYear'&&Object.keys(c).length===3&&safe(c.title,24)&&!c.title.includes('\n')&&safe(c.text,800)&&
      !!(c.title||c.text)&&(!sending||size(c.text.replace(/\s/gu,''))>=10&&
        [c.title,c.text].every(x=>/[\p{L}\p{N}]/u.test(x)));
  }
  function picture(lines){
    let points=0;
    return Array.isArray(lines)&&lines.length>0&&lines.length<=360&&lines.every(line=>
      Array.isArray(line)&&line.length>=4&&line.length%2===0&&typeof line[0]==='string'&&
      /^#[a-f0-9]{6}$/.test(line[0])&&Number.isSafeInteger(line[1])&&line[1]>=1&&line[1]<=36&&
      (points+=line.length/2-1)<=6000&&line.every((n,i)=>i<2||Number.isSafeInteger(n)&&n>=0&&n<(i%2?540:720)))&&
      lines.some(line=>line[0]!=='#ffffff');
  }
  const phases={pending:'待审核',approved:'已展示',rejected:'已退回',withdrawn:'已撤回'};
  function rules(channel){
    const paint=channel==='paint',topic=paint?'snake':'newYear',content=paint?picture:tale;
    const is=w=>(paint?w?.topic:w?.content?.topic)===topic;
    const validOrder=(o,key)=>!!o&&slip(key)&&token(o.id)&&o.requestId===key&&station(o.station)&&Object.hasOwn(phases,o.state);
    const valid=w=>is(w)&&token(w.id)&&time(w.submittedAt)&&typeof w.title==='string'&&
      !w.exhibit&&!w.springHat&&!w.contest&&!w.thanks&&!w.hatName&&!w.olympicPrize&&!w.hero&&content(w.content,true)&&
      (w.mine===true?['pending','approved','rejected'].includes(w.state)&&station(w.yearOrder?.station)&&slip(w.yearOrder?.requestId):
        w.mine===false&&w.state==='approved'&&w.yearOrder===undefined);
    const snapshot=d=>!!d&&(d.version===''?d.content===null&&d.updatedAt===null&&d.order===null:
      token(d.version)&&time(d.updatedAt)&&(d.content===null?d.order===null:
        content(d.content,false)&&(d.order===null||validOrder(d.order,'year-'+d.version))));
    function verify(r,b,source){
      const w=r.work,watched=b?.topic===topic;
      if(b?.action==='withdraw'&&(watched||is(source)))return is(source)&&source.mine&&source.id===b.id&&watched&&
        r.withdrawn===true&&r.topic===topic&&r.id===b.id&&!r.profile&&typeof r.replayed==='boolean';
      if(b?.action==='view'&&(is(source)||is(w)))return valid(source)&&valid(w)&&
        source.id===b.id&&w.id===b.id&&source.mine===w.mine&&source.submittedAt===w.submittedAt&&
        same(source.content,w.content)&&same(source.yearOrder,w.yearOrder)&&(!w.mine||!r.profile);
      if(watched||r.topic===topic||r.works?.some?.(is)){
        return (!b||b.action==='list')&&r.topic===b?.topic&&!r.profile&&
          r.mine===(b?.mine??false)&&Number.isSafeInteger(r.pages)&&r.pages>=1&&r.page===Math.min(b?.page||1,r.pages)&&
          Array.isArray(r.works)&&r.works.length<=6&&new Set(r.works.map(v=>v?.id)).size===r.works.length&&
          r.works.every(item=>is(item)?valid(item)&&(r.mine?item.mine:item.state==='approved'):!watched);
      }
      return !is(w);
    }
    function receipt(r,b){
      if(!r||r.account!==b.owner||r.channel!==channel||r.server!==b.server||r.scene!==(paint?'paintingRoom':'book'))return false;
      if(b.action==='submit'){
        const w=r.work,p=r.profile;
        return b.confirmed===true&&b.forReview===true&&b.requestId==='year-'+b.version&&
          typeof r.replayed==='boolean'&&valid(w)&&w.mine&&w.yearOrder.requestId===b.requestId&&
          (r.replayed||w.state==='pending'&&w.yearOrder.station===b.server)&&same(w.content,b.content)&&
          (p?!!r.advanced&&p.account===b.owner&&p.server===b.server&&p.scene===r.scene:!r.advanced);
      }
      if(r.topic!==topic||r.profile||r.work||r.advanced)return false;
      if(b.action==='yearCheck')return b.requestId===r.requestId&&(r.order===null||validOrder(r.order,b.requestId));
      if(!snapshot(r.draft))return false;
      if(b.action==='yearSave')return same(r.draft.content,b.content)&&!!r.draft.version&&b.version!==r.draft.version&&r.draft.order===null;
      if(b.action==='yearErase')return r.draft.content===null&&!!r.draft.version&&b.version!==r.draft.version;
      return b.action==='yearRead';
    }
    return {topic,is,verify,receipt,content};
  }
  root.BoxYearRules=rules;
  function writer(changed){
    const title=$('yearTitle'),text=$('yearText');
    const ideas=['你想学会哪件事？从新年的第一小步写起。','找一件昨天还没有的东西。它给你和朋友带来了什么？'];
    const buttons=[$('yearGoal'),$('yearChange')];
    const idea=i=>{
      $('yearIdea').textContent=ideas[i];
      buttons.forEach((button,j)=>button.setAttribute('aria-pressed',String(i===j)));
    };
    buttons.forEach((button,i)=>{button.onclick=()=>idea(i);});idea(0);
    function read(){
      const name=clean(title.value),body=clean(text.value);
      return name||body?{title:name,text:body,topic:'newYear'}:null;
    }
    function count(){
      $('yearCount').textContent='题目 '+size(clean(title.value))+' / 24　正文 '+size(clean(text.value))+' / 800';
    }
    title.oninput=text.oninput=()=>{count();changed();};
    function set(c){title.value=c?.title||'';text.value=c?.text||'';count();}
    return {read,set,canSend:()=>tale(read(),true),focus:()=>title.focus()};
  }

  root.BoxYearDesk=function({owner,channel,active,signal,ready,show,perform,confirmAction,list,submitted,removed}){
    const open=$('yearOpen'),dialog=$('yearDesk'),paint=channel==='paint';
    if(!open||!dialog||!owner||!owner.account||owner.scene!==(paint?'paintingRoom':'book'))return null;
    const {topic,is,verify,receipt,content}=rules(channel);
    const ownerId=owner.account,server=owner.server,api=root.BoxAPI;
    const present=()=>!signal.aborted&&active()&&owner.account===ownerId&&owner.server===server&&owner.scene===(paint?'paintingRoom':'book');
    const command=(action,args={})=>({action,owner:ownerId,server,topic,...args});
    const name=paint?'蛇舞新春':'新年“新”气象';
    const note=(text,bad=false)=>{
      $('yearNotice').textContent=text;
      $('yearNotice').classList.toggle('ny-error',bad);
    };
    let busy=false,draft=null,question=null,needRead=false,waiting=null;
    function edited(){
      changed();
      if(!waiting&&!needRead)note(paint?'用画笔和图章画下你的蛇年，完成后请保存私稿。':'选题只提供灵感。写完记得保存私稿。');
    }
    const editor=paint?root.BoxYearBrush({changed:edited,note,enabled:()=>dialog.open&&!!draft&&!busy&&!question&&present(),ask}):writer(edited);
    const dirty=()=>!!draft&&!same(editor.read(),draft.content);
    function changed(){
      if(!draft)return;
      const work=editor.read(),edits=!same(work,draft.content),state=draft.order?.state;
      $('yearTag').textContent=edits?'已修改 · 记得保存':state?'已存私稿 · '+phases[state]:
        draft.content?'私稿已保存 · 仅自己可见':'新稿纸 · 尚未保存';
      $('yearSave').disabled=needRead||!!waiting||!work||(!edits&&state!=='withdrawn');
      $('yearSend').disabled=!waiting&&(needRead||edits||!draft.content||!!state);
      $('yearSend').textContent=waiting?'核对原单':state&&!edits&&state!=='withdrawn'?'已送审':'预览送审';
      $('yearErase').disabled=needRead||!!waiting||!draft.content;
      $('yearLoad').disabled=!!waiting;
    }
    function locked(value){
      busy=value;dialog.setAttribute('aria-busy',String(value));
      dialog.querySelector('header').inert=value;
      dialog.querySelector('.ny-page').inert=value;
    }
    function preview(value){
      if(paint)$('yearPaper').inert=value;
      else $('yearTitle').readOnly=$('yearText').readOnly=value;
    }
    function cancel(){
      if(!question)return;
      const focus=question.focus;question=null;
      $('yearSide').hidden=false;$('yearAsk').hidden=true;
      preview(false);
      for(const b of [$('yearMine'),$('yearWall')])b.disabled=false;
      focus?.focus();
    }
    function ask(title,noteText,label,next){
      if(busy||question||!dialog.open)return;
      question={next,focus:document.activeElement};
      $('yearQuestion').textContent=title;$('yearExplain').textContent=noteText;$('yearYes').textContent=label;
      $('yearAsk').hidden=false;$('yearSide').hidden=true;preview(true);
      for(const b of [$('yearMine'),$('yearWall')])b.disabled=true;
      $('yearNo').focus();
    }
    $('yearNo').onclick=cancel;
    $('yearYes').onclick=()=>{
      if(!question||busy)return;
      const next=question.next;cancel();
      if(!present())return note('连接已变化，请重新进入。',true);
      next();
    };
    let guard;
    function conceal(){
      if(guard!==undefined){root.clearInterval(guard);guard=undefined;}
      if(!dialog.open&&!draft&&!question)return;
      waiting=null;needRead=false;draft=null;
      cancel();editor.set(null);
      if(dialog.open)dialog.close();
    }
    signal.addEventListener('abort',conceal,{once:true});
    for(const event of ['box:profile','box:scenechanged','box:logout']){
      root.parent.addEventListener?.(event,()=>{if(event==='box:logout'||!present())conceal();},{signal});
    }
    function close(){
      if(busy||!dialog.open)return;
      conceal();open.focus();
    }
    function leave(mine){
      if(busy)return;
      if(question){cancel();return;}
      const done=()=>{close();if(mine!==undefined&&present())list(mine,topic);};
      if(dirty())ask('放下这张稿纸？','未保存的修改会丢失，已保存的私稿和送审稿都保留。','放下稿纸',done);
      else done();
    }
    async function request(b,done){
      if(!dialog.open||busy||question)return;
      if(!present())return note('连接已变化，请重新进入。',true);
      locked(true);note('正在核对稿件…');
      let reply;
      try{
        reply=await api.request('/api/'+channel+'/action',{method:'POST',body:b,signal,adoptProfile:false});
        if(!present()||!active(reply)||!receipt(reply,b))throw Error('回执不符');
      }catch(error){
        if(signal.aborted)return;
        if(b.action==='submit'&&!error.status)waiting=b.requestId;
        if(['yearSave','yearErase'].includes(b.action)&&(!error.status||error.status===409))needRead=true;
        const retry=waiting?'送审结果未核对，请点「核对原单」，不会重复投递。':
          needRead?'私稿状态待核对。请重读私稿后再操作。':'没有核对到这份稿件，请重新读取。';
        note(waiting||needRead||!error.status?retry:error.message,true);changed();return;
      }finally{
        if(!signal.aborted)locked(false);
      }
      if(dialog.open&&present())done(reply);
    }
    function load(r){
      draft=r.draft;needRead=false;waiting=null;
      editor.set(draft.content);$('yearPaper').inert=false;
      changed();
      const order=draft.order;
      note(order?'第 '+order.station+' 站送审 · '+phases[order.state]+(order.state==='withdrawn'?'。如要再投，请重新保存私稿。':'。可从「我的参稿」查看。'):
        draft.content?'已读入本人的私稿。修改后请重新保存。':
        paint?'画下你眼里的蛇年。可用画笔或选图章后点画纸。':'写一个小目标，或记下一件你发现的新变化。');
      if(!paint&&!draft.content)$('yearTitle').focus();
    }
    function reload(){return request(command('yearRead'),load);}
    function unread(){
      draft=null;editor.set(null);$('yearPaper').inert=true;
      $('yearTag').textContent='等待读取私稿';
      for(const id of ['yearErase','yearSave','yearSend'])$(id).disabled=true;
      $('yearLoad').disabled=false;
    }
    open.onclick=()=>{
      if(!ready()||!present()||busy||dialog.open)return;
      unread();dialog.showModal();
      guard=root.setInterval(()=>{
        if(!present()||!dialog.open)conceal();
      },600);
      reload();
    };
    $('yearLoad').onclick=()=>{
      if(dirty())ask('重读保存的版本？','这页还没保存的改动会被替换。','重读私稿',reload);
      else reload();
    };
    $('yearSave').onclick=()=>{
      if(!draft||needRead||waiting||busy||question||$('yearSave').disabled)return;
      const work=editor.read();
      if(!content(work,false))return note(paint?'请先在画纸上留下彩色笔迹。':'题目至多 24 字，正文至多 800 字。请勿输入链接、尖括号或控制符。',true);
      const save=()=>request(command('yearSave',{version:draft.version,content:work}),r=>{
        load(r);note('已存为私稿。还没有送审，关闭后可回到这里继续。');
      });
      if(draft.content)ask('更新保存的私稿？','仅替换这项活动的私稿。已经送审的那份作品不会跟着变。','更新私稿',save);
      else save();
    };
    $('yearErase').onclick=()=>{
      if(!draft?.content||needRead||waiting)return;
      ask('删除这份私稿？','将清空这张稿纸和保存的副本。已投作品不受影响，另一项活动的私稿也会保留。','删除私稿',()=>
        request(command('yearErase',{version:draft.version,confirmed:true}),r=>{load(r);note('这项活动的私稿已删除。');}));
    };
    $('yearSend').onclick=()=>{
      if(!draft||busy||question||$('yearSend').disabled)return;
      if(waiting)return request(command('yearCheck',{requestId:waiting}),r=>{
        if(draft&&waiting==='year-'+draft.version)draft={...draft,order:r.order};
        waiting=null;
        if(!r.order)needRead=true;
        changed();
        note(r.order?'已核对第 '+r.order.station+' 站原单 · '+phases[r.order.state]+'。请从「我的参稿」查看。':
          '未查到送审单。请先重读私稿，再决定是否送审。');
      });
      if(needRead||dirty()||draft.order||!draft.content)return;
      if(!editor.canSend())return note(paint?'请先留下可见的笔迹。':'送审需题目 1～24 字、正文 10～800 字，两处都要有文字或数字。',true);
      const b=command('submit',{confirmed:true,forReview:true,version:draft.version,content:draft.content,requestId:'year-'+draft.version});
      if(!paint)delete b.topic;
      ask('送审「'+name+'」？','只送出左侧这一份。人工审核通过后，作品和昵称会在本机展示。请勿包含个人信息。已存私稿仍然保留。','确认送审',()=>
        request(b,r=>{
          if(r.profile)root.parent.BoxAPI.adopt(r.profile);
          close();submitted(r.work,topic);
        }));
    };
    $('yearExit').onclick=()=>leave();
    $('yearMine').onclick=()=>leave(true);
    $('yearWall').onclick=()=>leave(false);
    dialog.oncancel=e=>{e.preventDefault();leave();};
    root.addEventListener('keydown',e=>{
      if(!dialog.open||e.key!=='Escape')return;
      e.stopImmediatePropagation();e.preventDefault();
      if(!e.isComposing&&!e.repeat)leave();
    },{capture:true,signal});
    function withdraw(work){
      if(!work.mine||!is(work)||!present()||!ready())return;
      const text='从我的作品和展厅撤回「'+name+'」这份稿件？撤回不能恢复。已存私稿不受影响。'+
        (paint?'面包墙和推推也会撤图。':'');
      confirmAction(text,'确认撤回',()=>{
        if(present())perform(command('withdraw',{confirmed:true,id:work.id}),removed,work);
      });
    }
    function filter(key){open.setAttribute('aria-pressed',String(key===topic));}
    function screen(where){
      open.hidden=!['edit','view','wall'].includes(where);
      filter('');
    }
    function empty(key,mine){
      if(key!==topic)return false;
      show(name+(mine?'还没有参稿。保存私稿后，记得另点「预览送审」。':'还没有审核通过的作品。'));
      return true;
    }
    return {verify,is,withdraw,screen,filter,empty};
  };
})(window);
