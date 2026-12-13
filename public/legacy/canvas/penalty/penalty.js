/* Drawing and ten-shot premise adapted from the user-provided out1.1 football.
   This controller is a score-only practice game: no account, wallet, reward or save API. */
(function () {
  'use strict';
  var canvas = document.getElementById('game'), ctx = canvas.getContext('2d');
  var pitch = document.getElementById('pitch'), scoreEl = document.getElementById('score');
  var shotsEl = document.getElementById('shots'), message = document.getElementById('message');
  var startButton = document.getElementById('start'), shootButton = document.getElementById('shoot');
  var LIMIT = 10, FLIGHT_MS = 520, SETTLE_MS = 500;
  var phase = 'idle', score = 0, shots = 0, generation = 0, raf = 0, lastTime = null;
  var keeperX = 450, keeperDir = 1, ball = {x:450,y:445,scale:1};
  var aim = {x:450,y:160}, target = null, flight = 0, settle = 0, activePointer = null;

  function label() {
    canvas.setAttribute('aria-label', '足球点球场，进球' + score + '，已射门' + shots + '次。瞄准位置' + Math.round(aim.x) + '、' + Math.round(aim.y));
  }
  function controls() {
    scoreEl.textContent = score;
    shotsEl.textContent = shots;
    shootButton.disabled = phase !== 'ready';
    label();
  }
  function say(text) { message.textContent = text; }
  function fit() {
    if (phase === 'disposed') return;
    var box = pitch.getBoundingClientRect();
    var width = pitch.clientWidth > 0 ? pitch.clientWidth : box.width;
    var height = pitch.clientHeight > 0 ? pitch.clientHeight : box.height;
    var scale = Math.min(width / 900, height / 500);
    if (!(scale > 0)) return;
    canvas.style.width = (900 * scale) + 'px';
    canvas.style.height = (500 * scale) + 'px';
  }
  function field() {
    var g = ctx.createLinearGradient(0,0,0,500);
    g.addColorStop(0,'#87d9ff');g.addColorStop(.47,'#dff5ff');g.addColorStop(.48,'#4fb44b');g.addColorStop(1,'#258834');
    ctx.fillStyle=g;ctx.fillRect(0,0,900,500);ctx.fillStyle='#fff';
    ctx.fillRect(145,75,610,15);ctx.fillRect(145,75,15,280);ctx.fillRect(740,75,15,280);
    ctx.strokeStyle='#fff';ctx.lineWidth=5;ctx.strokeRect(90,345,720,155);
    for(var x=160;x<745;x+=35){ctx.strokeStyle='#ffffff55';ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(x,90);ctx.lineTo(x,350);ctx.stroke();}
    for(var y=105;y<350;y+=30){ctx.beginPath();ctx.moveTo(155,y);ctx.lineTo(745,y);ctx.stroke();}
  }
  function drawKeeper() {
    ctx.save();ctx.translate(keeperX,250);ctx.fillStyle='#ff7043';ctx.fillRect(-28,-45,56,75);
    ctx.fillStyle='#263238';ctx.fillRect(-42,25,32,14);ctx.fillRect(10,25,32,14);
    ctx.fillStyle='#ffcc9c';ctx.beginPath();ctx.arc(0,-60,20,0,Math.PI*2);ctx.fill();
    ctx.strokeStyle='#ffcc9c';ctx.lineWidth=14;ctx.beginPath();ctx.moveTo(-25,-25);ctx.lineTo(-65,-5);ctx.moveTo(25,-25);ctx.lineTo(65,-5);ctx.stroke();ctx.restore();
  }
  function drawBall() {
    ctx.save();ctx.translate(ball.x,ball.y);ctx.scale(ball.scale,ball.scale);
    ctx.fillStyle='#fff';ctx.beginPath();ctx.arc(0,0,17,0,Math.PI*2);ctx.fill();ctx.fillStyle='#222';
    for(var i=0;i<5;i++){var a=i*Math.PI*2/5;ctx.beginPath();ctx.arc(Math.cos(a)*9,Math.sin(a)*9,4,0,Math.PI*2);ctx.fill();}ctx.restore();
  }
  function drawAim() {
    if (phase !== 'ready') return;
    ctx.save();ctx.strokeStyle='#fff06b';ctx.lineWidth=3;ctx.beginPath();ctx.arc(aim.x,aim.y,15,0,Math.PI*2);
    ctx.moveTo(aim.x-22,aim.y);ctx.lineTo(aim.x+22,aim.y);ctx.moveTo(aim.x,aim.y-22);ctx.lineTo(aim.x,aim.y+22);ctx.stroke();ctx.restore();
  }
  function draw() { field();drawKeeper();drawBall();drawAim(); }
  function cancelFrame() { if (raf) cancelAnimationFrame(raf);raf=0;lastTime=null; }
  function finish() {
    if (phase !== 'settling' || shots !== LIMIT) return;
    phase = 'finished';controls();startButton.textContent = '再玩一次';
    say('本轮结束：' + score + ' / 10 个进球。练习不发盒币。');
    startButton.focus();
  }
  function resolveShot() {
    if (phase !== 'flight' || !target) return;
    var saved = Math.hypot(target.x-keeperX,target.y-250) < 78;
    var goal = target.x>=160 && target.x<=740 && target.y>=90 && target.y<=350 && !saved;
    if (goal) score++;
    say(goal ? '好球！射进了！' : saved ? '被守门员扑住了！' : '射偏了！');
    phase = 'settling';settle = SETTLE_MS;controls();
  }
  function tick(dt) {
    if (phase === 'ready' || phase === 'flight') {
      keeperX += keeperDir * dt * .18;
      if (keeperX > 680) {keeperX=680;keeperDir=-1;}
      if (keeperX < 220) {keeperX=220;keeperDir=1;}
    }
    if (phase === 'flight') {
      flight += dt;
      var t = Math.min(1,flight/FLIGHT_MS), ease = 1-(1-t)*(1-t);
      ball.x = 450+(target.x-450)*ease;ball.y=445+(target.y-445)*ease;ball.scale=1-.55*ease;
      if (t >= 1) resolveShot();
    } else if (phase === 'settling') {
      settle -= dt;
      if (settle <= 0) {
        if (shots === LIMIT) finish();
        else {phase='ready';target=null;ball={x:450,y:445,scale:1};controls();}
      }
    }
  }
  function schedule(round) {
    if (raf || !['ready','flight','settling'].includes(phase)) return;
    raf = requestAnimationFrame(function (time) {
      if (round !== generation || phase === 'disposed') return;
      raf=0;
      var dt=lastTime===null?0:Math.max(0,Math.min(50,time-lastTime));lastTime=time;
      tick(dt);draw();schedule(round);
    });
  }
  function start() {
    if (phase === 'disposed') return;
    generation++;cancelFrame();phase='ready';score=shots=0;keeperX=450;keeperDir=1;
    aim={x:450,y:160};ball={x:450,y:445,scale:1};target=null;flight=settle=0;activePointer=null;
    startButton.textContent='重新开始';say('瞄准球门射门！');controls();fit();draw();canvas.focus();schedule(generation);
  }
  function shoot(x,y) {
    if (phase !== 'ready' || shots >= LIMIT || !Number.isFinite(x) || !Number.isFinite(y)) return;
    if (x<130 || x>770 || y<65 || y>380) {say('请瞄准球门区域，再射门。');return;}
    aim={x:x,y:y};target={x:x,y:y};flight=0;shots++;phase='flight';
    say('足球飞行中…');controls();schedule(generation);
  }
  function point(event) {
    var r=canvas.getBoundingClientRect();
    if (!(r.width>0 && r.height>0)) return null;
    var x=(event.clientX-r.left)*900/r.width, y=(event.clientY-r.top)*500/r.height;
    return Number.isFinite(x)&&Number.isFinite(y)?{x:x,y:y}:null;
  }
  function pointerDown(event) {
    if (phase!=='ready' || event.isPrimary===false || (typeof event.button==='number' && event.button!==0)) return;
    activePointer=event.pointerId;canvas.focus();
    try {canvas.setPointerCapture(event.pointerId);} catch (_) {}
    event.preventDefault();
  }
  function pointerMove(event) {
    if (phase!=='ready' || event.isPrimary===false) return;
    var p=point(event);
    if(p && p.x>=130 && p.x<=770 && p.y>=65 && p.y<=380){aim=p;label();}
  }
  function pointerUp(event) {
    if (activePointer!==event.pointerId) return;
    activePointer=null;
    try {canvas.releasePointerCapture(event.pointerId);} catch (_) {}
    var p=point(event);if(p)shoot(p.x,p.y);event.preventDefault();
  }
  function keyboard(event) {
    if (event.isComposing || event.ctrlKey || event.altKey || event.metaKey || !['ready','flight','settling'].includes(phase)) return;
    var direction={ArrowLeft:[-25,0],ArrowRight:[25,0],ArrowUp:[0,-25],ArrowDown:[0,25]}[event.key];
    if(direction){event.preventDefault();if(phase==='ready'){aim.x=Math.max(130,Math.min(770,aim.x+direction[0]));aim.y=Math.max(65,Math.min(380,aim.y+direction[1]));label();}return;}
    if(event.key==='Enter'||event.key===' '){event.preventDefault();if(!event.repeat)shoot(aim.x,aim.y);}
  }
  function dispose() {
    generation++;cancelFrame();phase='disposed';activePointer=null;shootButton.disabled=true;
    if (observer) observer.disconnect();
  }
  function buttonKeyboard(event) {
    if ((event.key === 'Enter' || event.key === ' ') && (event.repeat || event.isComposing)) event.preventDefault();
  }
  startButton.addEventListener('keydown',buttonKeyboard);
  shootButton.addEventListener('keydown',buttonKeyboard);
  startButton.addEventListener('click',start);
  shootButton.addEventListener('click',function(){shoot(aim.x,aim.y);});
  canvas.addEventListener('pointerdown',pointerDown);
  canvas.addEventListener('pointermove',pointerMove);
  canvas.addEventListener('pointerup',pointerUp);
  canvas.addEventListener('pointercancel',function(event){if(activePointer===event.pointerId)activePointer=null;});
  canvas.addEventListener('keydown',keyboard);
  window.addEventListener('resize',fit);
  window.addEventListener('pagehide',dispose);
  window.addEventListener('pageshow',function(event){
    if(!event.persisted)return;
    phase='idle';score=shots=0;keeperX=450;keeperDir=1;aim={x:450,y:160};ball={x:450,y:445,scale:1};target=null;
    startButton.textContent='开始挑战';say('点击开始，试着把球踢进球门！');controls();fit();draw();
    if(observer)observer.observe(pitch);
  });
  var observer=typeof ResizeObserver==='function'?new ResizeObserver(fit):null;
  if(observer)observer.observe(pitch);
  controls();fit();draw();
})();
