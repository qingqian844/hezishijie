(function(root){
  'use strict';
  const $=id=>document.getElementById(id),api=root.BoxAPI,host=root.parent;
  const owner=host===root?null:host.BoxAPI?.getProfile?.(),life=new AbortController();
  const input=$('message'),wall=$('wall');
  let board=null,pending=null,writing=false,loading=false,closed=false,version=0,timer,confirm='',stale=false;
  function valid(value){
    if(closed)return false;
    if(host===root)return true;
    const p=host.BoxAPI?.getProfile?.();
    return !!owner&&p?.account===owner.account&&p.scene===owner.scene&&p.server===owner.server&&
      p.scene===host.BoxScenes?.current&&(!value||value.account===p.account&&value.scene===p.scene&&value.server===p.server);
  }
  function node(tag,text,cls){
    const el=document.createElement(tag);
    if(text!==undefined)el.textContent=text;
    if(cls)el.className=cls;
    return el;
  }
  function notice(text='',bad=false){$('notice').textContent=text;$('notice').className=bad?'bad':'';}
  function controls(){
    const count=Array.from(input.value).length;
    $('length').textContent=count+' / 80';$('length').className=count>80?'over':'';
    input.disabled=!board||writing||closed;
    $('submit').disabled=input.disabled||stale||!input.value.trim()||count>80||loading;
    $('prev').disabled=writing||loading||!board||board.page<=1;
    $('next').disabled=writing||loading||!board||board.page>=board.pages;
    $('refresh').disabled=writing||loading;
  }
  function clock(at){return new Date(at+28800000).toISOString().slice(11,16);}
  function render(data){
    confirm='';board=data;
    $('question').textContent=data.question;
    $('today').textContent=new Date(data.day*86400000).toISOString().slice(5,10).replace('-',' 月 ')+' 日 · 今日话题';
    $('count').textContent=data.page+' / '+data.pages+' 页　共 '+data.total+' 条';
    const posts=data.posts.map(post=>{
      const card=node('article',undefined,post.mine?'mine':''),by=node('div',undefined,'by');
      by.append(node('strong',post.name+(post.mine?'（我）':'')),node('small',(post.scene==='book'?'书屋':'咖啡馆')+' '+clock(post.createdAt)));
      if(post.mine){
        const undo=node('button','撤回');
        undo.onclick=()=>{
          if(!valid()||board!==data||writing||loading)return;
          if(confirm===post.id)return send({action:'withdraw',day:data.day,id:post.id});
          confirm=post.id;
          for(const other of wall.querySelectorAll('button'))other.textContent='撤回';
          undo.textContent='确认撤回';undo.focus();
        };
        by.append(undo);
      }
      const body=node('p',post.text);body.tabIndex=0;
      card.append(by,body);return card;
    });
    wall.replaceChildren(...(posts.length?posts:[node('p','还没有泡泡，来发出今天的第一条吧！','blank')]));
  }
  function request(body){
    return api.request('/api/topic'+(body?'/action':''),{
      ...(body?{method:'POST',body}:{}),signal:life.signal,adoptProfile:false
    });
  }
  async function load(page=1,quiet=false,feedback=''){
    if(!valid()||writing||loading)return;
    const token=++version;
    if(!quiet){loading=true;controls();if(!feedback)notice('正在刷新…');}
    try{
      const data=await request(page===1?null:{action:'page',page});
      if(!valid(data)||token!==version)return;
      if(board&&board.day!==data.day){
        pending=null;stale=!!input.value.trim();
        feedback=stale?'已换新话题，草稿保留。编辑后再发表。':'今天的话题更新了！';
      }
      if(!quiet||!board||board.day!==data.day||board.total!==data.total||board.pages!==data.pages||
         JSON.stringify(board.posts)!==JSON.stringify(data.posts))render(data);
      if(!quiet||feedback)notice(feedback);
    }catch(error){
      if(valid()&&version===token&&!quiet)notice([feedback,'刷新失败，请稍后重试。'].filter(Boolean).join(' '),true);
    }finally{
      if(version===token){loading=false;controls();}
    }
  }
  async function send(body){
    if(!valid()||writing||loading||!board||body.day!==board.day)return;
    const token=++version,isPost=body.action==='post';writing=true;controls();
    notice(isPost?'正在发表…':'正在撤回…');let feedback;
    try{
      const data=await request(body);
      if(!valid(data)||token!==version)return;
      if(data.advanced&&data.profile?.account===data.account&&data.profile.server===data.server&&data.profile.scene===data.scene)
        (owner?host.BoxAPI:api).adopt(data.profile);
      if(isPost){input.value='';pending=null;}
      feedback=data.withdrawn?'已撤回。':data.advanced?'泡泡已发出！任务有新进度，请打开任务书。':'泡泡已发出！';
      notice(feedback);
    }catch(error){
      if(valid()&&version===token){
        if(error.code==='TOPIC_DAY')stale=true;
        notice(error.message||'未收到回执，请重试。',true);
      }
    }finally{
      if(version===token){writing=false;controls();}
    }
    if(feedback&&valid()&&token===version)await load(isPost?1:board.page,false,feedback);
  }
  $('form').onsubmit=event=>{
    event.preventDefault();
    if(!$('submit').disabled&&valid()){
      const text=input.value.trim();
      if(!pending||pending.day!==board.day||pending.text!==text)pending={action:'post',day:board.day,text,requestId:crypto.randomUUID()};
      send(pending);
    }
  };
  input.oninput=()=>{stale=false;controls();};
  $('prev').onclick=()=>load(board.page-1);$('next').onclick=()=>load(board.page+1);
  $('refresh').onclick=()=>load(1);
  function close(){
    if(closed)return;closed=true;++version;life.abort();clearInterval(timer);controls();
    for(const name of ['box:scenechanged','box:logout'])host.removeEventListener(name,close);
  }
  for(const name of ['box:scenechanged','box:logout'])host.addEventListener(name,close);
  root.addEventListener('pagehide',close);
  root.addEventListener('keydown',event=>{
    if(event.key!=='Escape'||event.isComposing)return;
    if(confirm){render(board);return;}
    if(!writing&&host!==root)host.postMessage({type:'box-world-close-game'},location.origin);
  });
  timer=setInterval(()=>{
    if(document.hidden||writing||loading||!board||confirm||wall.contains(document.activeElement))return;
    load(board.page,true);
  },15000);
  controls();load();
})(window);
