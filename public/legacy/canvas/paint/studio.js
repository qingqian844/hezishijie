/* 作品投稿、审阅状态及展厅。画室只发送笔迹；所有文字走 textContent。 */
(function(root){
  'use strict';
  const $=id=>document.getElementById(id);
  const states={pending:'待审核 · 仅自己可见',rejected:'已退回 · 仅自己可见',approved:'已展示',lesson:'示范作品'};
  root.BoxStudio=function({channel,draw,editor,preview,afterSubmission,topics}){
    const host=root.parent,api=root.BoxAPI,owner=host===root?null:host.BoxAPI?.getProfile?.(),lifetime=new AbortController();
    const painting=channel==='paint';
    const section=work=>painting&&work.topic==='spring'?'春日 · ':'';
    const area=$('exhibition'),status=$('notice'),wall=$('wall'),detail=$('detail'),panel=$('check');
    let closed=false,pending=false,entry=null,screen='edit',page=1,mine=false,filter='',lastBody=null,onConfirm=null;
    const show=(text,error=false)=>{status.textContent=text;status.classList.toggle('error',error);};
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
      $('all').setAttribute('aria-pressed',String(where==='wall'&&!mine));
      $('own').setAttribute('aria-pressed',String(where==='wall'&&mine));
      show('');
    }
    function confirmAction(note,label,fn){
      if(painting)$('springOpt').hidden=true;
      $('checkNote').textContent=note;$('yes').textContent=label;onConfirm=fn;
      panel.hidden=false;for(const el of [editor,$('controls'),area])el.inert=true;
      $('no').focus();
    }
    function cancel(){
      panel.hidden=true;onConfirm=null;for(const el of [editor,$('controls'),area])el.inert=false;
    }
    async function perform(body,done){
      if(pending||closed||onConfirm)return;
      if(!active()){show('连接已变化，请重新打开。',true);return;}
      setBusy(true);show('');
      try{
        const r=await api.request('/api/'+channel+(body?'/action':''),{
          ...(body?{body,method:'POST'}:{}),signal:lifetime.signal,adoptProfile:false
        });
        if(!active(r)||r.channel!==channel){show('场景已变化，请重新打开。',true);return;}
        if(r.profile&&r.profile.account===r.account&&r.profile.server===r.server&&r.profile.scene===r.scene){
          (owner?host.BoxAPI:api).adopt(r.profile);
        }
        done(r);
        if(r.advanced)show(status.textContent+'　任务进度已更新！');
      }catch(error){if(!closed)show(error.message,true);}
      finally{if(!closed)setBusy(false);}
    }
    function view(work,submitted){
      go('view');entry=work;
      draw($('display'),work,true);
      $('caption').textContent=section(work)+work.title+' · '+states[work.state];
      $('withdraw').hidden=!work.mine;
      if(channel==='paint')$('shareDrawing').hidden=!owner||!work.mine||work.state!=='approved';
      show(submitted?'投稿成功！可在「我的作品」查看审核结果。':work.state==='lesson'?(channel==='story'?'示范故事由书屋提供。':'示范作品由画室提供。'):'');
    }
    function list(isMine=false,index=1,category=filter){
      const options=isMine||index!==1||category?{action:'list',page:index,mine:isMine,...(category?{topic:category}:{})}:null;
      return perform(options,r=>{
        if((r.topic||'')!==category||r.mine!==isMine){show('栏目已变化，请重新打开。',true);return;}
        mine=r.mine;page=r.page;filter=category;go('wall');entry=null;
        topics?.select(filter);
        if(painting){
          $('anyTopic').setAttribute('aria-pressed',String(!filter));
          $('springTopic').setAttribute('aria-pressed',String(filter==='spring'));
          $('showHint').hidden=filter!=='spring';
        }
        $('prev').disabled=page===1;$('next').disabled=page===r.pages;
        $('pages').textContent=(mine?'我的作品':channel==='story'?'故事泡泡机':'作品展示')+'　'+page+' / '+r.pages;
        const grid=$('grid');grid.replaceChildren();
        for(const w of r.works){
          const button=document.createElement('button'),label=document.createElement('span'),card=document.createElement('div');
          button.type='button';button.append(card,label);
          label.textContent=section(w)+w.title+(w.mine?' · '+states[w.state]:'');card.setAttribute('aria-hidden','true');draw(card,w,false);
          if(channel==='story')button.setAttribute('aria-label','读《'+w.content.title+'》 · '+(w.content.topic&&topics?topics.name(w.content.topic)+' · ':'')+label.textContent);
          button.onclick=()=>perform({action:'view',id:w.id},data=>view(data.work));
          grid.append(button);
        }
        if(!r.works.length)show(painting&&filter==='spring'?(mine?'你还没有参加春日画展，回到画板画一张吧！':'春日画展还没有通过审核的画作。'):filter?'这个专题还没有作品，试试其他栏目吧。':'还没投稿，返回创作试试吧。');
      });
    }
    function submit(){
      if(pending||onConfirm)return;
      const content=preview();
      if(!content)return;
      const serialized=JSON.stringify(content);
      const prompt=topics?'投稿栏目：'+topics.name(content.topic||'free')+'。':'';
      confirmAction(prompt+'审核通过后，这件作品和你的昵称会展示给其他小盒子。请勿包含个人信息。确定投稿吗？','确定投稿',()=>{
        const topic=painting&&$('joinSpring').checked?'spring':'';
        // 断线只重试同一幅、同一栏目；画纸和栏目都要在明确确认后才发出。
        if(!lastBody||lastBody.serialized!==serialized||lastBody.topic!==topic){
          const requestId=Array.from(crypto.getRandomValues(new Uint8Array(16)),n=>n.toString(16).padStart(2,'0')).join('');
          lastBody={serialized,topic,body:{action:'submit',forReview:true,content:JSON.parse(serialized),requestId,...(topic?{topic}:{})}};
        }
        perform(lastBody.body,r=>{
          lastBody=null;mine=true;page=1;filter=topic;afterSubmission?.(r.work);view(r.work,true);
        });
      });
      if(painting){
        $('joinSpring').checked=lastBody?.serialized===serialized&&lastBody.topic==='spring';
        $('springOpt').hidden=false;
      }
    }
    function key(e){
      if(e.key!=='Escape'||e.repeat)return;
      e.preventDefault();
      if(onConfirm){cancel();return;}
      if(pending)return;
      if(screen==='view'){list(mine,page);return;}
      if(screen==='wall'){go('edit');return;}
      if(host!==root)host.postMessage({type:'box-world-close-game'},location.origin);
    }
    topics?.mount(topic=>list(mine,1,topic));
    $('no').onclick=cancel;
    $('yes').onclick=()=>{const confirm=onConfirm;cancel();confirm?.();};
    if(channel==='paint')$('shareDrawing').onclick=()=>{
      if(!owner||!active()||pending||onConfirm||screen!=='view'||!entry?.mine||entry.state!=='approved')return;
      const id=entry.id;
      confirmAction('前往面包机将关闭画室，未保存的画纸会丢失。涂鸦只会放进草稿，写好心情再确认发布。','去配图',()=>{
        if(active())host.postMessage({type:'box-world:share-drawing',account:owner.account,server:owner.server,id},location.origin);
      });
    };
    if(painting){
      $('anyTopic').onclick=()=>list(mine,1,'');
      $('springTopic').onclick=()=>list(mine,1,'spring');
    }
    $('withdraw').onclick=()=>{
      if(!entry?.mine)return;
      const id=entry.id;
      confirmAction('撤回后将从展示墙和我的作品中移除，不能恢复。'+(channel==='paint'?'面包墙也将不再展示这张图。':''),'确认撤回',()=>perform({action:'withdraw',id},()=>{
        entry=null;go('edit');show('作品已撤回。');
      }));
    };
    $('back').onclick=()=>go('edit');$('all').onclick=()=>list(false,1,'');$('own').onclick=()=>list(true,1,'');
    $('prev').onclick=()=>list(mine,page-1);$('next').onclick=()=>list(mine,page+1);
    $('return').onclick=()=>list(mine,page);$('submit').onclick=submit;
    root.addEventListener('keydown',key);root.addEventListener('pagehide',close,{once:true});
    go('edit');
    if(location.hash==='#gallery')list(false);
    return {show,confirmAction,springWall:()=>list(false,1,'spring'),locked:()=>closed||pending||!!onConfirm||screen!=='edit'};
  };
})(window);
