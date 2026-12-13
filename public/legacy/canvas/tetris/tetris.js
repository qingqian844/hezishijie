(function () {
  'use strict';
  const $ = id => document.getElementById(id), {Game, shape} = window.BoxTetris;
  const colors = {I:'#69d8e8',J:'#6592e6',L:'#ffaa5b',O:'#ffe270',S:'#8dd271',T:'#c68be2',Z:'#f47e88'};
  const canvas = $('board'), ctx = canvas.getContext('2d'), preview = $('next').getContext('2d');
  let account = '1012121';try{account=JSON.parse(localStorage.getItem('box-world-profile')||'{}').account||account;}catch{}
  const bestKey = 'box-world-tetris-best:'+account;
  let payment=null, resultPanel=null;
  let best = Number(localStorage.getItem(bestKey)) || 0, settledRound = -1, lastTime = 0, noticeTimer, holdTimer, queueKey = '';
  const game = new Game({onClear(lines){$('clearNotice').textContent=['','消除 1 行！','双行消除！','三行消除！','漂亮！四行消除！'][lines];$('clearNotice').style.opacity=1;clearTimeout(noticeTimer);noticeTimer=setTimeout(()=>$('clearNotice').style.opacity=0,1100);},onOver:settle});
  function settle(result) {
    if (settledRound === result.round) return;
    settledRound = result.round;
    if (result.score > best) {best=result.score;localStorage.setItem(bestKey,String(best));}
    $('settlement').textContent='正在等待服务器结算…';
    const panel=window.BoxMinigameUI?.showResult({score:result.score,summary:'消除了 '+result.lines+' 行',pending:true,onAgain:start,onExit:quit});
    resultPanel=panel||null;
    payment=window.heziCoin.claimScore(result.lines).then(data=>{$('settlement').textContent='服务器已保存 '+data.reward.coins+' 盒币！';panel?.setReward(data.reward.coins);})
    .catch(error=>{const text=heziCoin.msg(error);$('settlement').textContent=text;panel?.setError(text);}).finally(()=>{payment=null;});
    render();
  }
  function block(context,x,y,color,size,ghost=false) {
    if(ghost){context.strokeStyle=color;context.lineWidth=2;context.strokeRect(x+3,y+3,size-6,size-6);return;}
    context.fillStyle=color;context.fillRect(x+1,y+1,size-2,size-2);
    context.fillStyle='#ffffff65';context.fillRect(x+3,y+3,size-6,3);context.fillRect(x+3,y+3,3,size-6);
    context.fillStyle='#00000024';context.fillRect(x+3,y+size-6,size-6,3);context.fillRect(x+size-6,y+3,3,size-6);
  }
  function piece(context,data,size,ghost=false,ox=0,oy=0) {
    shape(data.type,data.rotation).forEach((row,y)=>row.forEach((filled,x)=>{if(filled&&(data.y+y>=0||context!==ctx))block(context,ox+(data.x+x)*size,oy+(data.y+y)*size,colors[data.type],size,ghost);}));
  }
  function render() {
    ctx.clearRect(0,0,240,480);ctx.fillStyle='#143e45';ctx.fillRect(0,0,240,480);
    ctx.strokeStyle='#ffffff0d';ctx.lineWidth=1;for(let x=0;x<=10;x++){ctx.beginPath();ctx.moveTo(x*24+.5,0);ctx.lineTo(x*24+.5,480);ctx.stroke();}for(let y=0;y<=20;y++){ctx.beginPath();ctx.moveTo(0,y*24+.5);ctx.lineTo(240,y*24+.5);ctx.stroke();}
    game.board.forEach((row,y)=>row.forEach((type,x)=>{if(type)block(ctx,x*24,y*24,colors[type],24);}));
    if(game.active&&game.status!=='over'){piece(ctx,{...game.active,y:game.ghostY()},24,true);piece(ctx,game.active,24);}
    if(queueKey!==game.next.join(',')){
      queueKey=game.next.join(',');preview.clearRect(0,0,190,60);const next=game.next[0];if(next){const cells=shape(next);piece(preview,{type:next,x:0,y:0,rotation:0},23,false,(190-cells.length*23)/2,2);}
      $('nextMore').replaceChildren();game.next.slice(1,4).forEach(type=>{const el=document.createElement('div');el.className='queue-piece';el.style.setProperty('--size',shape(type).length);shape(type).forEach(row=>row.forEach(value=>{const pixel=document.createElement('span');if(value)pixel.style.background=colors[type];el.append(pixel);}));$('nextMore').append(el);});
    }
    for(const key of ['score','lines','level'])$(key).textContent=game[key];$('best').textContent=best;
    $('pause').disabled=game.status==='ready'||game.status==='over';$('pause').textContent=game.status==='paused'?'继续':'暂停';
    $('overlay').style.display=game.status==='playing'||(game.status==='over'&&resultPanel&&!resultPanel.closed)?'none':'flex';
    if(game.status==='ready'){$('overlayTitle').textContent='准备好了吗？';$('overlayText').innerHTML='铺满一整行就能消除<br>别让方块堆到顶部哦！';$('start').textContent='开始游戏';}
    else if(game.status==='paused'){$('overlayTitle').textContent='休息一下';$('overlayText').innerHTML='按 P 或点击继续<br>方块正在等着你';$('start').textContent='继续游戏';}
    else if(game.status==='over'){$('overlayTitle').textContent='本局结束';$('overlayText').innerHTML='得分 '+game.score+'<br>消除了 '+game.lines+' 行';$('start').textContent='再来一局';}
  }
  function start() {if(payment)return;resultPanel?.close();resultPanel=null;settledRound=-1;$('settlement').textContent='';$('clearNotice').style.opacity=0;game.reset(true);lastTime=performance.now();render();canvas.focus();}
  function action(name) {
    if(name==='pause'){game.pause();render();return;}
    if(game.status!=='playing')return;
    const actions={left:()=>game.move(-1),right:()=>game.move(1),down:()=>game.softDrop(),rotate:()=>game.rotate(1),reverse:()=>game.rotate(-1),drop:()=>game.hardDrop()};actions[name]?.();render();
  }
  $('start').onclick=()=>{if(game.status==='paused'){game.pause();render();canvas.focus();}else start();};
  $('pause').onclick=()=>action('pause');$('restart').onclick=start;
  async function quit(){stopHold();if(game.status==='playing'||game.status==='paused')game.finish();if(payment)await payment;resultPanel?.close();resultPanel=null;if(parent!==window)parent.postMessage({type:'box-world-close-game'},location.origin);else location.href='../../index.html?scene=gamehall';}
  $('quit').onclick=quit;
  $('sound').onclick=()=>{window.BoxAudio?.toggleMuted();paintSound();};
  function paintSound(){$('sound').textContent='声音：'+(window.BoxAudio?.muted?'关':'开');}
  window.addEventListener('box-audio-state',paintSound);paintSound();
  window.addEventListener('keydown',event=>{
    if(event.target.matches('input,textarea'))return;
    const key={ArrowLeft:'left',ArrowRight:'right',ArrowDown:'down',ArrowUp:'rotate',' ':'drop',x:'rotate',X:'rotate',z:'reverse',Z:'reverse',p:'pause',P:'pause',Escape:'pause'}[event.key];
    if(!key)return;event.preventDefault();if(event.repeat&&['drop','rotate','reverse','pause'].includes(key))return;action(key);
  });
  function stopHold(){clearTimeout(holdTimer);clearInterval(holdTimer);holdTimer=null;}
  document.querySelectorAll('[data-action]').forEach(button=>{
    button.addEventListener('pointerdown',event=>{event.preventDefault();stopHold();const name=button.dataset.action;action(name);button.setPointerCapture?.(event.pointerId);if(['left','right','down'].includes(name))holdTimer=setTimeout(()=>{holdTimer=setInterval(()=>action(name),90);},180);});
    button.onclick=event=>{if(event.detail===0)action(button.dataset.action);};
    ['pointerup','pointercancel','lostpointercapture'].forEach(type=>button.addEventListener(type,stopHold));
  });
  window.addEventListener('blur',()=>{stopHold();if(game.status==='playing'){game.pause();render();}});
  document.addEventListener('visibilitychange',()=>{if(document.hidden&&game.status==='playing'){game.pause();render();}});
  function loop(now){const elapsed=lastTime?Math.min(100,now-lastTime):0;lastTime=now;if(game.status==='playing'){game.tick(elapsed);render();}requestAnimationFrame(loop);}
  window.heziCoin?.sync();render();requestAnimationFrame(loop);
  window.TetrisGame=game;
})();
