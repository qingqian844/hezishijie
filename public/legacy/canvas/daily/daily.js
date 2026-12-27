// Read-only chooser. Each notebook owns its confirmations and transactions.
(function(root){
  'use strict';
  const host=root.parent,$=id=>root.document.getElementById(id);
  const jobs=['honey','sweep','cow'],keys=['book',...jobs];
  const api=host.BoxAPI,net=host.BoxOnline,p=api?.getProfile?.(),epoch=net?.sceneEpoch;
  const target={account:p?.account,server:p?.server,scene:p?.scene};
  const owner=p?.visitOwner||'',team=p?.visitTeamId??null,roomOwner=net?.room?.owner||'';
  let closed=false,sent=false,expired=false;
  function current(){
    const q=api?.getProfile?.(),r=net?.room;
    return !closed&&root.frameElement?.isConnected&&!!target.account&&!!target.scene&&
      host.BoxAPI===api&&net===host.BoxOnline&&host.BoxScenes?.current===target.scene&&
      !host.BoxScenes.loading&&!host.BoxTravel?.active&&(!owner||roomOwner===owner)&&
      net?.ready&&net.sceneEpoch===epoch&&r?.scene===target.scene&&r.server===target.server&&
      (r.owner||'')===roomOwner&&(r.teamId??null)===team&&host.BoxGame?.scene===target.scene&&
      q?.account===target.account&&q.server===target.server&&
      q.scene===target.scene&&(q.visitOwner||'')===owner&&(q.visitTeamId??null)===team;
  }
  function disable(){for(const id of keys)$(id).disabled=true;}
  function close(){
    if(closed)return;
    closed=true;disable();
    for(const name of events)host.removeEventListener(name,sync);
  }
  function leave(){
    if(sent||closed&&!expired||!root.frameElement?.isConnected)return;
    sent=true;close();
    host.postMessage({type:'box-world-close-game'},root.location.origin);
  }
  function stale(){
    close();expired=true;
    for(const id of jobs)$(id+'State').textContent='暂不可用';
    $('book').disabled=false;$('book').textContent='‹ 返回场景';$('book').onclick=leave;
    $('count').textContent='请重新打开';
    $('hint').textContent='位置或连接有变，请关掉这页，从任务书重新进入。';
    $('hint').className='error';
  }
  function sync(event){
    if(closed||sent)return;
    if(['box:scenechanged','box:logout','pagehide'].includes(event?.type)||!current())return stale();
    const q=api.getProfile();
    let done=0;
    for(const id of jobs){
      const step=(id==='honey'?q.honeyStory?.step:q.yardStories?.[id])??0;
      if(![0,1,2,3].includes(step))return stale();
      if(step===3)done++;
      $(id+'State').textContent=['查看委托',id==='cow'?'找牧场的小妞':'找广场的地瓜','继续委托','✓ 已完成 · 回看'][step];
      $(id).classList.toggle('done',step===3);
      $(id).disabled=false;
    }
    $('count').textContent='已完成 '+done+' / 3';
    $('hint').textContent=done===3?'委托都办好啦！选一张，看看你帮过谁。':'先看看委托，接不接由你决定。';
    $('book').disabled=false;
  }
  function go(id){
    if(closed||sent||$(id).disabled)return;
    if(!current())return stale();
    sent=true;disable();
    host.postMessage({type:'box-world:journey-go',rule:'daily',target,destination:id},root.location.origin);
  }
  const events=['box:profile','box:online-count','box:scenechanged','box:logout','pagehide'];
  for(const name of events)host.addEventListener(name,sync);
  for(const id of keys)$(id).onclick=()=>go(id);
  root.addEventListener('keydown',e=>{
    if(e.key==='Escape')leave();
  });
  root.addEventListener('pagehide',close);
  root.BoxDaily={close};
  sync();
})(window);
