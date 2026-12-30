(function(){
  const Z=BoxZuma,game=new Z.Game(),canvas=document.getElementById('stage'),ctx=canvas.getContext('2d'),panel=document.getElementById('panel'),bg=new Image();bg.src='../../../map/pyramid.jpg';
  let active=false,settled=false,aim={x:680,y:260},last=performance.now(),total=0,ac;
  const $=id=>document.getElementById(id);
  let runId='',serial=0;
  const newRun=()=>window.crypto?.randomUUID?.()||'marble-'+Date.now()+'-'+(++serial);
  const actor=parent.BoxAPI?.getProfile?.();
  if(actor?.scene==='pyramid'){
    const target={account:actor.account,scene:'pyramid',server:actor.server};
    $('record').onclick=()=>parent.postMessage({type:'box-world:journey-go',rule:'boxRecord',destination:'board',target},location.origin);
  }
  function tone(freq){try{ac=ac||new AudioContext();const o=ac.createOscillator(),g=ac.createGain();o.type='sine';o.frequency.value=freq;g.gain.value=.07;o.connect(g);g.connect(ac.destination);o.start();g.gain.exponentialRampToValueAtTime(.001,ac.currentTime+.15);o.stop(ac.currentTime+.16);}catch{}}
  function ball(x,y,color,r=15){let gr=ctx.createRadialGradient(x-r*.35,y-r*.4,1,x,y,r);gr.addColorStop(0,'#fff');gr.addColorStop(.23,Z.COLORS[color]);gr.addColorStop(1,'#403026');ctx.fillStyle=gr;ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.fill();ctx.strokeStyle='#fff9';ctx.lineWidth=1;ctx.stroke();}
  function render(){ctx.clearRect(0,0,1024,630);if(bg.complete&&bg.naturalWidth)ctx.drawImage(bg,0,0,1024,630);else{ctx.fillStyle='#bb9453';ctx.fillRect(0,0,1024,630);}ctx.fillStyle='#37251380';ctx.fillRect(0,0,1024,630);ctx.lineJoin='round';ctx.lineCap='round';ctx.beginPath();Z.path.forEach((p,i)=>i?ctx.lineTo(p.x,p.y):ctx.moveTo(p.x,p.y));ctx.strokeStyle='#563e27';ctx.lineWidth=47;ctx.stroke();ctx.strokeStyle='#d9b46b';ctx.lineWidth=39;ctx.stroke();ctx.strokeStyle='#786345';ctx.lineWidth=28;ctx.stroke();let end=Z.path.at(-1);ctx.fillStyle='#261c13';ctx.beginPath();ctx.arc(end.x,end.y,28,0,7);ctx.fill();ctx.strokeStyle='#edc86c';ctx.lineWidth=6;ctx.stroke();for(let i=game.chain.length-1;i>=0;i--){const s=game.head-i*Z.GAP;if(s<0)continue;let p=Z.at(s);ball(p.x,p.y,game.chain[i]);}for(const b of game.bullets)ball(b.x,b.y,b.color);for(const e of game.effects){ctx.globalAlpha=Math.max(0,e.t*2);ball(e.x,e.y,e.color,15+(1-e.t*2)*18);ctx.globalAlpha=1;}let a=Math.atan2(aim.y-320,aim.x-512);ctx.save();ctx.translate(512,320);ctx.rotate(a);ctx.fillStyle='#936d28';ctx.strokeStyle='#ffd66e';ctx.lineWidth=5;ctx.beginPath();ctx.ellipse(0,0,46,35,0,0,7);ctx.fill();ctx.stroke();ctx.fillStyle='#543918';ctx.fillRect(0,-17,53,34);ctx.strokeRect(0,-17,53,34);ctx.restore();ball(512+Math.cos(a)*25,320+Math.sin(a)*25,game.current,19);ball(480,350,game.next,12);$('score').textContent='本关得分 '+game.score+' · 累计 '+(total+game.score);$('level').textContent='第 '+game.level+' 关';$('remaining').textContent='魔球 '+game.chain.length;}
  function settle(){
    if(settled)return;settled=true;active=false;
    $('swap').hidden=true;
    // 结算后不再推进画面，移走空中的球和已消除的残影。
    game.bullets.length=0;
    game.effects.length=0;
    const won=game.state==='won';
    const points=game.score,sum=total+points,summary='本关得分 '+points+'，累计 '+sum+'。\n';
    let record='';
    try{
      const saved=Number(localStorage.getItem('box-zuma-best')),high=Math.max(Number.isSafeInteger(saved)?saved:0,sum);
      localStorage.setItem('box-zuma-best',String(high));record='\n本机累计最高 '+high+' 分。';
    }catch{/* 本机最高分不可读写时仍须结算本关、显示重玩入口。 */}
    $('title').textContent=won?'挑战成功！':'魔球进入漩涡了';$('message').textContent=summary+'正在结算…';
    $('start').textContent='重新开始';$('next').style.display=won?'inline-block':'none';$('start').disabled=$('next').disabled=true;panel.style.display='block';tone(won?880:180);
    heziCoin.claimScore(points,{zumaRun:{runId,level:game.level,won}}).then(data=>{$('message').textContent=summary+'服务器已保存 '+data.reward.coins+' 盒币。'+record;})
    .catch(error=>{$('message').textContent=summary+heziCoin.msg(error)+record;})
    .finally(()=>{
      $('start').disabled=$('next').disabled=false;
      if(actor?.scene==='pyramid')$('record').hidden=false;
    });
  }
  function begin(level){if(level===1)runId=newRun();$('record').hidden=true;game.restart(level);active=true;settled=false;$('swap').hidden=false;panel.style.display='none';last=performance.now();}
  $('swap').onclick=()=>{if(active)game.swap();};
  $('start').onclick=()=>{total=0;begin(1)};$('next').onclick=()=>{total+=game.score;begin(game.level+1)};$('exit').onclick=()=>parent.postMessage({type:'box-world-close-game'},location.origin);
  function point(e){
    const r=canvas.getBoundingClientRect();
    if(e.isPrimary===false||!(r.width>0&&r.height>0)||!Number.isFinite(e.clientX)||!Number.isFinite(e.clientY))return false;
    aim={x:(e.clientX-r.left)*1024/r.width,y:(e.clientY-r.top)*630/r.height};
    return true;
  }
  canvas.addEventListener('pointermove',point);
  canvas.addEventListener('pointerdown',e=>{if(active&&e.button===0&&point(e)&&game.shoot(aim.x,aim.y))tone(400)});
  canvas.addEventListener('contextmenu',e=>{e.preventDefault();if(active)game.swap()});
  window.addEventListener('keydown',e=>{if(active&&e.code==='Space'){e.preventDefault();game.swap()}if(e.key==='Escape')$('exit').click()});
  function loop(now){if(active){game.update((now-last)/1000);if(game.state!=='playing')settle();}last=now;render();requestAnimationFrame(loop);}requestAnimationFrame(loop);
})();
