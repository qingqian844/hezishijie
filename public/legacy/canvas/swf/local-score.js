/* The source dumplings SWF reports its final score as a numeric navigation.
   Consume that signal locally. No Flash link or form is allowed to navigate. */
(function(){
  const game=new URLSearchParams(location.search).get('game');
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
      heziCoin.notice('本局 '+score+' 分，服务器已保存 '+data.reward.coins+' 盒币。');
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
