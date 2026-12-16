/* The source dumplings SWF reports its final score as a numeric navigation.
   Consume that signal locally. No Flash link or form is allowed to navigate. */
(function(){
  const game=new URLSearchParams(location.search).get('game');
  // postMain.as 会在每一关开始时重新发 game start。只在本局结束时提交
  // 匹配成功的件数；不猜测 SWF 的连击、清行、过关加分，也不代它请求旧站。
  if(game==='mailhelper')window.BoxMailRound={bind(player){
    let running=false,matched=0;
    player.traceObserver=message=>{
      const line=String(message).trim();
      if(line==='game start'){running=true;return;}
      if(!running)return;
      if(line==='game over'){
        const count=matched;matched=0;running=false;
        if(!count){heziCoin.notice('还没贴对，试试把贴纸拖到相同的图案上吧！');return;}
        heziCoin.claimScore(count,{gameId:'mailhelper'}).then(data=>{
          heziCoin.notice('正确分拣 '+count+' 件。'+(data.taskAdvanced?'任务已更新，回去找伊妹妹吧！':'本局已记录。'));
        }).catch(error=>heziCoin.notice(heziCoin.msg(error,'邮局分拣记录')));
        return;
      }
      const pair=line.match(/^target.{1,96}?id:(\d{1,3})\*{6}dropTarget.{1,96}?id:(\d{1,2})$/);
      if(pair&&+pair[2]>0&&+pair[2]<=13&&(+pair[1]===100||+pair[1]===+pair[2]))matched++;
    };
  }};
  let previous='',previousAt=0;
  function consume(value){
    if(game!=='dumplings')return false;
    let url;try{url=new URL(String(value),location.href)}catch{return false}
    if(url.origin!==location.origin)return false;
    const match=url.pathname.replace(/\/+$/,'').match(/\/(\d{1,7})$/);
    if(!match)return false;
    const score=Number(match[1]),now=Date.now();
    if(previous===match[1]&&now-previousAt<5000)return true;
    previous=match[1];previousAt=now;
    const high=Number(localStorage.getItem('box-dumplings-best'))||0;
    localStorage.setItem('box-dumplings-best',String(Math.max(high,score)));
    heziCoin.claimScore(score,{gameId:'dumplings'}).then(data=>{
      heziCoin.notice('本局 '+score+' 分，服务器已保存 '+data.reward.coins+' 盒币。'+(data.taskAdvanced?'接包子任务已更新！':''));
    }).catch(error=>heziCoin.notice(heziCoin.msg(error,'接包子结算')));
    return true;
  }
  HTMLFormElement.prototype.submit=function(){consume(this.action)};
  HTMLFormElement.prototype.requestSubmit=function(){consume(this.action)};
  HTMLAnchorElement.prototype.click=function(){consume(this.href)};
  window.open=function(url){consume(url);return null};
  document.addEventListener('submit',event=>{event.preventDefault();consume(event.target.action)},true);
  document.addEventListener('click',event=>{const link=event.target.closest&&event.target.closest('a[href]');if(link){event.preventDefault();consume(link.href)}},true);
})();
