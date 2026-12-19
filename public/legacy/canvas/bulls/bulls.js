(function(root){
  'use strict';
  // The leaderboard is independent of the timed blackboard. Looking at names
  // must never start a round, request a ticket or submit the active answer.
  const host=root.parent,start=host!==root&&host.BoxAPI?.getProfile?.();
  const target=start&&{account:start.account,server:start.server,scene:start.scene};
  const main=document.getElementById('list');
  const names={correct:'答对榜',first:'抢答榜'};
  let which='correct',state=null,stop=false,fetching=null;
  const same=p=>target&&p?.account===target.account&&p.server===target.server&&p.scene===target.scene;
  const current=()=>!stop&&same(host.BoxAPI?.getProfile?.())&&host.BoxScenes?.current===target.scene;
  const positive=n=>Number.isSafeInteger(n)&&n>0;
  function validSheet(sheet){
    const rows=sheet?.rows,b=sheet?.best;
    if(!Array.isArray(rows)||rows.length>10||b!==null&&(!positive(b?.score)||!positive(b?.place)))return false;
    if(b?.place>10&&(rows.length!==10||b.score>rows[9]?.score))return false;
    return rows.every((r,i)=>r?.place===i+1&&typeof r.name==='string'&&!!r.name.trim()&&r.name.length<=24&&
      positive(r.score)&&(!i||r.score<=rows[i-1].score)&&r.mine===(b?.place===r.place)&&(!r.mine||r.score===b.score))
      &&(!b||b.place>10||b.place<=rows.length);
  }
  function valid(p){
    return same(p)&&validSheet(p.correct)&&validSheet(p.first)&&
      (p.first.best?.score||0)<=(p.correct.best?.score||0)&&
      p.first.rows.length<=p.correct.rows.length&&
      p.first.rows.every((r,i)=>r.score<=p.correct.rows[i].score);
  }
  function el(type,cls,text){
    const element=document.createElement(type);
    element.className=cls;
    if(text!=null)element.textContent=text;
    return element;
  }
  function control(name,run,cls=''){
    const b=el('button',cls,name);b.type='button';
    b.onclick=()=>{if(!stop&&!b.disabled&&b.isConnected)run();};
    return b;
  }
  function close(){
    if(stop)return;
    stop=true;fetching?.abort();fetching=null;state=null;
    for(const [type,fn] of listeners)host.removeEventListener(type,fn);
    root.removeEventListener('keydown',key);
    root.removeEventListener('pagehide',close);main.replaceChildren();
  }
  function go(quiz=false){
    if(stop)return;
    const travel=quiz&&current();close();
    if(host!==root)host.postMessage(travel?
      {type:'box-world:journey-go',rule:'bulls',destination:'knowledge',target}:
      {type:'box-world-close-game'},location.origin);
  }
  function key(e){
    if(e.key==='Escape'){e.preventDefault();go();}
    if(!state||!['ArrowLeft','ArrowRight'].includes(e.key)||!tabs.includes(e.target))return;
    e.preventDefault();tabs.find(b=>b!==e.target)?.click();
  }
  const title=el('h1','','牛盒榜'),station=el('p','station'),pick=el('div','pick');
  pick.setAttribute('role','group');pick.setAttribute('aria-label','选择榜单');
  const tabs=Object.entries(names).map(([k,label])=>control(label,()=>{
    if(!state||!current())return;
    which=k;show();
  }));
  pick.append(...tabs);
  const summary=el('p','summary'),list=el('ol','slate'),caption=el('p','caption');
  summary.setAttribute('role','status');
  const reload=control('刷新榜单',read),back=control('返回',()=>go(),'back'),quiz=control('去答题',()=>go(true),'enter');
  const head=el('header',''),wrap=el('section','sheet'),bottom=el('footer','');
  head.append(title,station);wrap.append(pick,summary,list,caption);
  bottom.append(back,reload,quiz);
  main.append(head,wrap,bottom);
  function show(){
    const {rows,best}=state[which];
    for(const [idx,k] of Object.keys(names).entries()){
      const b=tabs[idx];
      b.disabled=false;b.setAttribute('aria-pressed',String(k===which));
    }
    const unit=which==='first'?'次':'题';
    list.setAttribute('aria-label',names[which]+' · 前十名');
    list.replaceChildren();
    summary.textContent=best?'我的名次：第 '+best.place+' 名　·　'+best.score+' '+unit:'我的名次：尚未上榜';
    if(!rows.length)list.append(el('li','blank',which==='first'?'还没人抢到第一，快去试试！':'还没有答题记录，来答第一题吧！'));
    for(const row of rows){
      const name=el('span','player',row.name);
      name.title=row.name;
      const item=el('li',row.mine?'mine':'');
      item.append(el('b','place',row.place),name);
      if(row.mine)item.append(el('small','','我'));
      item.append(el('strong','points',row.score+' '+unit));
      list.append(item);
    }
    caption.textContent=which==='first'?'每轮只算最先答对的那位小盒子。':'本服共享题每轮答对计一次，领奖次数用完也算。';
    tabs[which==='first'?1:0].focus();
  }
  function changed(){if(!current())go();}
  function reset(note){
    state=null;summary.textContent=note;list.replaceChildren();
    caption.textContent='只统计本服的共享题次。';
    for(const b of tabs){b.disabled=true;b.removeAttribute('aria-pressed');}
  }
  async function read(){
    if(!current())return go();
    if(fetching)return;
    const ctrl=fetching=new AbortController();
    reset('正在读取本服成绩…');reload.disabled=true;quiz.disabled=true;
    try{
      const data=await root.BoxAPI.request('/api/knowledge/board',{signal:ctrl.signal,adoptProfile:false});
      if(fetching!==ctrl)return;
      if(!current())return go();
      if(!valid(data))throw Error('成绩没有核对上，请刷新榜单。');
      state=data;show();
    }catch(error){
      if(fetching!==ctrl)return;
      if(!current())return go();
      reset(error.message||'暂时没拿到成绩，请刷新榜单。');back.focus();
    }finally{
      if(fetching===ctrl){fetching=null;reload.disabled=false;quiz.disabled=false;}
    }
  }
  function social(e){
    if(stop||e?.detail?.type!=='social-changed')return;
    fetching?.abort();fetching=null;read();
  }
  const exit=()=>go();
  const listeners=[['box:profile',changed],['box:scenechanged',exit],['box:social',social],['box:logout',exit]];
  root.BoxSceneCounter={close};
  if(!current()){
    reset('请从盒子学院进入牛盒榜。');quiz.disabled=reload.disabled=true;return;
  }
  for(const [type,fn] of listeners)host.addEventListener(type,fn);
  root.addEventListener('pagehide',close,{once:true});root.addEventListener('keydown',key);
  station.textContent='知识大富翁 · 第 '+target.server+' 服';
  main.append(el('p','fineprint','本地重温 · 只列本服前十，同分先达到者在前，不额外发奖。'));
  read();
})(window);
