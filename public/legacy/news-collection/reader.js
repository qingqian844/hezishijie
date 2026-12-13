(function(){
  'use strict';
  let player=null;
  const status=document.getElementById('readerStatus');
  const error=document.getElementById('readerError');
  function showError(message){
    status.hidden=true;error.hidden=false;
    document.getElementById('readerErrorText').textContent=message;
  }
  async function start(){
    const issueId=new URLSearchParams(location.search).get('issue');
    if(!/^\d{1,3}$/.test(issueId||'')){showError('没有找到这期盒报。');return;}
    try{
      const response=await fetch('issues.json',{credentials:'omit',cache:'force-cache'});
      if(!response.ok)throw Error('catalog');
      const catalog=await response.json();
      const row=Array.isArray(catalog.issues)?catalog.issues.find(item=>item.id===issueId):null;
      if(!row||!/^assets\/\d{1,3}-\d{2,8}\.swf$/.test(row.src)){
        showError('没有找到这期盒报。');return;
      }
      document.title=row.title;
      if(!window.RufflePlayer?.newest)throw Error('runtime');
      player=window.RufflePlayer.newest().createPlayer();
      document.getElementById('paper').replaceChildren(player);
      await player.ruffle().load({url:row.src,autoplay:'on',allowScriptAccess:false,
        allowNetworking:'none',openUrlMode:'deny',allowFullscreen:false,
        showSwfDownload:false,base:'assets/'});
      status.hidden=true;
    }catch(error){showError('这期盒报暂时无法显示，请重新载入。');}
  }
  document.getElementById('readerRetry').addEventListener('click',function(){location.reload()});
  document.addEventListener('keydown',function(event){
    if(event.key==='Escape')parent.postMessage({type:'box-news-close'},location.origin);
  });
  window.addEventListener('pagehide',function(){
    player?.ruffle()?.pause?.();
    player?.remove();
    player=null;
  });
  start();
})();
