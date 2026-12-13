/* 捕捉成长元素 —— 客户端（2026-10-08 第二版：套索版双人黄金矿工）。
   规矩和足球那套一样：什么时候冒出什么元素、陨石从哪儿掉、绳头挂住了什么、砸断绳子扣多少血，
   全在服务端算；这边只干两件事 —— 把画面画出来、把「开炮」这一下发上去。
   bc:fire 连坐标都不带：方向不归玩家定，绳子自己像指针一样在船头左右扫，这一版要的正是「挑时机」。
   唯一做了本地预判的是那根绳子的摆动和放线：走内网穿透一个来回两三百毫秒，
   非要等服务端回帧才动，按下开炮那一下根本看不出挂住了什么。预判用的常数全部读服务端随 bc:go
   发下来的那一份 rules.lasso，每 30 毫秒再用服务端那一帧的角度和位置纠一次偏 ——
   画面听本地的，货和血仍以服务端那一份为准。 */
(function () {
  'use strict';

  var STAGE_W = 1024, STAGE_H = 630, DPR = 2;

  // ---- 与服务端 games/bhcatch.js 同一套数（连上以后会被服务端那份 RULES 覆盖）----
  var SHIP_Y = 565, SHIP_W = 96, SHIP_H = 72, NOSE_Y = 30, HUD_B = 52;
  // restLen = 平时挂在船头那一截；ropeMax = 绳子最长放出去这么多；swingMax/swingRate = 指针那一下摆；
  // castV = 放线速度；emptyReel/breakMs = 空竿收绳和接绳子各要多久（本地只拿来算还剩几秒的文案）
  var LS = { loopR: 26, restLen: 96, ropeMax: 620, swingMax: 62, swingRate: 0.0011, castV: 0.62,
    emptyReel: 240, breakMs: 900, ropeW: 7, headSkip: 46 };
  var ELEM_BOX = 32, ELEM_R = 16, E_IN = 1100, E_OUT = 1300, MS = 3.2;
  var LANES = [512], LANES2 = [341, 683];
  var NAME = ['idle', 'cast', 'reel', 'cut'];   // 船行第 6 格那个号码 ↔ 状态名（和服务端 STATE_NO 同序）

  // ---- 烤死在底图里的那块 HUD。尺子是从 assets/bg.png 上量的（四个圆环最小二乘拟合：
  //      圆心 x 32.4 / 121.5 / 212.8 / 303.5，cy ≈ 39.6，外径 r ≈ 27；血条白框内沿 774..860 × 14..29）。
  //      右上角那艘飞船图标旁边的数 = 「这一趟套到几个」。
  var HUD = {
    slots: [{ id: 'fengmi', cx: 32.4 }, { id: 'shuicong', cx: 121.5 }, { id: 'huoji', cx: 212.8 }, { id: 'tudou', cx: 303.5 }],
    multAt: 32.5,     // 「×」在圆心右边这么多像素
    numAt: 47.8,      // 数字再往右一档
    y: 17.0,          // 两枚字的中心线
    bar: [774.0, 14.0, 860.0, 29.0],  // 那条红药丸的内沿：血条就画在这格子里
    got: [984.0, 26.0],               // 飞船图标右边那个数：这一趟套到的总数
    cd: [400, 20, 660, 34]            // 倒计时条（中间那片是烤死的树干，所以自己垫一块暗底）
  };
  // 四种成长元素：reel = 按满绳长拖回船头要这么多毫秒（越沉越慢），实际时长按这一趟放出去的长度折算
  var KINDS = [
    { id: 'fengmi', name: '风蜜', tint: '255,230,109', reel: 1150 },
    { id: 'shuicong', name: '水葱', tint: '127,196,245', reel: 900 },
    { id: 'huoji', name: '火鸡', tint: '255,154,90', reel: 1450 },
    { id: 'tudou', name: '土豆', tint: '217,176,140', reel: 700 }
  ];
  function kindName(id) { for (var i = 0; i < KINDS.length; i++) if (KINDS[i].id === id) return KINDS[i].name; return id || ''; }
  function kindTint(id) { for (var i = 0; i < KINDS.length; i++) if (KINDS[i].id === id) return KINDS[i].tint; return '255,255,255'; }
  function kindReel(id) { for (var i = 0; i < KINDS.length; i++) if (KINDS[i].id === id) return KINDS[i].reel || 900; return 900; }

  var $ = function (id) { return document.getElementById(id); };
  var stage = $('stage'), view = $('view'), ctx = view.getContext('2d');
  view.width = STAGE_W * DPR; view.height = STAGE_H * DPR;
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  ctx.imageSmoothingEnabled = true;
  var isTouch = ('ontouchstart' in window) || navigator.maxTouchPoints > 0;
  if (isTouch) document.body.className = 'touch';

  // ---------- 自适应缩放（和大世界那套 contain 缩放同一个算法） ----------
  var scaleK = 1;
  function fit() {
    var vw = window.innerWidth, vh = window.innerHeight;
    // iframe 还没摆好、或者页面此刻是藏起来的，量出来是 0：这时候要是把 scale 设成 0，
    // 整块舞台就没了，等它露出来也不会有 resize 事件来救——首帧就得是个看不见的游戏。
    if (!vw || !vh) { setTimeout(fit, 150); return; }
    scaleK = Math.min(vw / STAGE_W, vh / STAGE_H);
    stage.style.transform = 'scale(' + scaleK + ')';
    stage.style.left = Math.max(0, (vw - STAGE_W * scaleK) / 2) + 'px';
    stage.style.top = Math.max(0, (vh - STAGE_H * scaleK) / 2) + 'px';
  }
  window.addEventListener('resize', fit);
  window.addEventListener('orientationchange', function () { setTimeout(fit, 260); });
  fit();

  // Identity is established by the authenticated same-origin session only.
  var qs = new URLSearchParams(location.search), me = {}, origin = location.origin;
  var mutationEpoch = 0, lifecycle = 0, closed = false, owner = '', polling = false, pollTimer = null;
  var contextToken = '', roomId = '', roundId = null, controller = null, pendingAction = null, seenRound = '', shownResult = '';
  function uuid() { return crypto.randomUUID(); }
  function parentOwner() { try { return parent !== window && parent.BoxAPI ? parent.BoxAPI.getProfile()?.account : owner; } catch (_) { return owner; } }
  function identityOk(p) { return !closed && p?.account === owner && (!parentOwner() || parentOwner() === owner); }
  function stopForIdentity() { closed = true; lifecycle++; clearTimeout(pollTimer); controller?.abort(); $('lobTip').textContent = '账号或场景已变化，请从黑洞重新进入。'; document.body.classList.remove('playing'); }

  // ---------- 贴图 ----------
  var img = {}, left = 0;
  function want(key, src) {
    left++;
    var im = new Image();
    im.onload = function () { img[key] = im; if (--left === 0) start(); };
    im.onerror = function () { if (--left === 0) { start(); toast('贴图没加载全'); } };
    im.src = src;
  }
  want('bg', 'assets/bg.png');
  want('ship', 'assets/ship.png');
  want('m18', 'assets/meteor_b.png');
  want('m24', 'assets/meteor_a.png');
  want('m30', 'assets/meteor_c.png');
  for (var ki = 0; ki < KINDS.length; ki++) want(KINDS[ki].id, 'assets/' + KINDS[ki].id + '.png');
  // 陨石四档半径（服务端 MTIER：10/14/19/26）对这三张贴图：小的用 b、中的用 a、大的用 c，最大那档也拿 c 放大画
  function meteorImg(rr) { return img[rr <= 11 ? 'm18' : rr <= 16 ? 'm24' : 'm30'] || img.m24; }

  // ---------- 局面 ----------
  var st = { phase: 'lobby', num: '', players: [], rules: null, seats: 1, locked: false, left: 90, meteorGap: 1.7 };
  var rules = {
    hp: 100, round: 90, cap: 40, price: 10, minPlay: 8, startGap: 1.7, minGap: 0.9, rampSec: 70,
    kinds: ['tudou', 'shuicong', 'fengmi', 'huoji'], lasso: LS, snag: [], hitR: 24
  };
  var ships = {};        // pid -> 船行那 12 格 + 等待间那份身份
  var elems = {};        // id -> {kind,x,y,bornAt,dieAt}
  var meteors = {};      // id -> {x,y,vx,vy,rr,rot}
  var knownM = {};       // 上一帧已经见过的陨石 id：只用来认「这一颗是新掉下来的」，好配那一声划过
  var got = {}, inBag = {}, trip = {}, pTrip = {};   // got = 这趟捕到还没进包；inBag = 已写进背包；trip = 我这趟的 HUD 计数；pTrip = 别人的
  var myPid = me.uid, lastTick = 0, lastFrame = 0, rooms = null;
  var hitFx = 0, captFx = null, partner = null;
  function zeroish(o) { for (var i = 0; i < KINDS.length; i++) o[KINDS[i].id] = 0; return o; }
  zeroish(got); zeroish(inBag); zeroish(trip);
  function totalOf(o) { var n = 0; for (var i = 0; i < KINDS.length; i++) n += o[KINDS[i].id] | 0; return n; }
  function lasso() { return rules.lasso || LS; }
  function rad(deg) { return deg * Math.PI / 180; }
  // 单局封顶怎么砍：按服务端那个顺序（土豆→水葱→风蜜→火鸡）从头装满，超出的算丢掉。
  // 两头必须一模一样，否则「屏幕上说收到 40 个、背包里只有 38 个」这种账就对不上了。
  function clip(o) {
    var cap = rules.cap | 0, out = {};
    for (var i = 0; i < rules.kinds.length; i++) {
      var id = rules.kinds[i];
      var v = Math.max(0, Math.min(cap, (o[id] | 0)));
      out[id] = v; cap -= v;
    }
    return out;
  }

  // ---------- 我自己那根绳子（本地预判那一份） ----------
  // 四态：idle 摆着找时机 / cast 放线 / reel 收线（拖着货或石头）/ cut 接绳子。
  // 摆和放线这边自己算（按下要有反应）；收线和接绳子的长度是服务端按 prog 摆好的，
  // 因为「挂住了什么、多重、什么时候到手」都只有服务端知道 —— 猜错一次就把不该计数的一趟画到手了。
  var rope = { ang: 0, dir: 1, len: LS.restLen, len0: LS.restLen, x: 512, y: 0, vx: 0, vy: 0, pt: 0 };
  var myState = 'idle', carrySec = 0, lastFireAt = 0, lastTapAt = 0, fireAck = false;
  var srv = { x: null, y: null, deg: null, degPrev: null, dir: 0, prog: 0 };
  rope.y = SHIP_Y - NOSE_Y - LS.restLen;

  function noseYOf() { return SHIP_Y - NOSE_Y; }
  function myNose() { var s = ships[myPid]; return { x: s ? s.x : LANES[0], y: noseYOf() }; }
  // 沿此刻这个角度最多能放多长：绳长极限和画面那三块界，谁近听谁的（服务端 reachLen 的同一条式子）
  function reachLen(ang, nx) {
    var la = lasso(), ux = Math.sin(ang), uy = -Math.cos(ang);
    var t = la.ropeMax, lim = HUD_B + 12, ny = noseYOf();
    if (uy < -0.0001) t = Math.min(t, (lim - ny) / uy);
    if (ux > 0.0001) t = Math.min(t, (STAGE_W - 14 - nx) / ux);
    else if (ux < -0.0001) t = Math.min(t, (14 - nx) / ux);
    return Math.max(la.restLen, t);
  }
  // 服务端只把它「此刻多长」推过来，收线那一段的起点（len0）得反解回去，否则环会从半路开始跳。
  // reel 那条式子是 len0 + (rest - len0) × (1 - (1-k)²)，cut 是线性 —— 两边同一个 easing，这里照抄着解反。
  function backLen(name, nowLen, prog) {
    var r = lasso().restLen, k = Math.max(0, Math.min(0.999, (prog | 0) / 100));
    var f = name === 'cut' ? k : (1 - Math.pow(1 - k, 2));
    var den = 1 - f;
    if (den <= 0.0005) return Math.max(r, nowLen);    // 已经快到头了：这一趟的起点猜不出来，那就照此刻的长
    return Math.max(r, (nowLen - r * f) / den);
  }
  function stepRope(dt, now) {
    var la = lasso(), n = myNose(), ny = noseYOf(), lim = rad(la.swingMax);
    if (myState === 'idle') {
      // 匀速来回扫，扫到端头反向：这就是钟摆/指针，没有惯性
      rope.ang += rope.dir * la.swingRate * dt;
      if (rope.ang >= lim) { rope.ang = lim; rope.dir = -1; }
      else if (rope.ang <= -lim) { rope.ang = -lim; rope.dir = 1; }
      rope.len = la.restLen;
    } else if (myState === 'cast') {
      // 放线这一段角度冻在甩出去那一刻（服务端也是这么算的），只有长度在走
      rope.len = Math.min(reachLen(rope.ang, n.x), rope.len + la.castV * dt);
    } else if (myState === 'reel') {
      var k = Math.max(0, Math.min(1, srv.prog / 100));
      rope.len = rope.len0 + (la.restLen - rope.len0) * (1 - Math.pow(1 - k, 2));
    } else {
      var k2 = Math.max(0, Math.min(1, srv.prog / 100));
      rope.len = rope.len0 + (la.restLen - rope.len0) * k2;
    }
    // 角度纠偏：服务端每 30 毫秒把权威角度推一帧。差得远（刚开局、断线重连、这一下按晚了）直接挪过去，
    // 差得近就往它那边轻轻收，同时把它那边数出来的摆向认下来 —— 否则端头反向会慢半拍。
    if (srv.deg !== null) {
      var err = rad(srv.deg) - rope.ang;
      if (Math.abs(err) > rad(18)) { rope.ang = rad(srv.deg); if (srv.dir) rope.dir = srv.dir; }
      else {
        rope.ang += err * Math.min(1, dt / 120);
        if (srv.dir && srv.dir !== rope.dir && Math.abs(err) > rad(3)) rope.dir = srv.dir;
      }
      rope.ang = Math.max(-lim, Math.min(lim, rope.ang));
    }
    var px = rope.x, py = rope.y;
    if ((myState === 'reel' || myState === 'cut') && srv.x !== null) {
      rope.x = srv.x; rope.y = srv.y;                  // 拖回来这一路的位置听服务端的：那是「几秒到手」本身
    } else {
      rope.x = n.x + Math.sin(rope.ang) * rope.len;
      rope.y = ny - Math.cos(rope.ang) * rope.len;
      if (srv.x !== null && Math.hypot(srv.x - rope.x, srv.y - rope.y) > 90) { rope.x = srv.x; rope.y = srv.y; }
    }
    rope.x = Math.max(14, Math.min(STAGE_W - 14, rope.x));
    rope.y = Math.max(HUD_B + 12, Math.min(STAGE_H - 12, rope.y));
    var dtt = Math.max(1, now - (rope.pt || now));
    rope.vx = (rope.x - px) / dtt; rope.vy = (rope.y - py) / dtt; rope.pt = now;
  }
  // 服务端那一帧里我自己那一行：状态一翻就把该钉的钉下来（收线的起点、手里的秒数）
  function followMe(s) {
    var next = NAME[s.stateNo] || 'idle';
    // 刚按下、服务端那句 bc:fire 还在路上 —— 它这一帧回来说「还摆着」是按下之前的旧帧，别把这一趟抹掉。
    // 收到 bc:fire 之后这条就不拦了：那时服务端已经认下这一下，往后一律听它的（挂住了什么只有它知道）。
    if (next === 'idle' && myState === 'cast' && !fireAck && Date.now() - lastFireAt < 700) return;
    srv.prog = s.prog | 0;
    if (next !== myState) {
      var n = myNose();
      var nowLen = Math.max(lasso().restLen, Math.hypot(s.lx - n.x, s.ly - n.y));
      if (next === 'reel' || next === 'cut') rope.len0 = backLen(next, nowLen, s.prog);
      else if (next === 'cast') rope.len = Math.max(lasso().restLen, nowLen);
      else if (next === 'idle') { carrySec = 0; rope.len = lasso().restLen; }
      myState = next;
    }
  }

  // This adapter presents the retained original canvas from server snapshots.
  // No socket.io, client identity payload, hit reports, scores or local rewards.
  var myNum = '', deadTicket = false, wantNum = /^\d{4}$/.test(qs.get('room') || '') ? qs.get('room') : '';
  var sock = { connected: true, emit: function (event, body) {
    var names = {'bc:create':'create','bc:join':'join','bc:start':'start','bc:lock':'lock','bc:quit':'leave','bc:fire':'fire'};
    if (names[event]) action(names[event], event === 'bc:join' ? {room:body.room} : event === 'bc:lock' ? {locked:!!body.on} : {});
  }};
  function adopt(data) {
    if (!identityOk(data.profile)) { stopForIdentity(); return; }
    if (data.profile.scene !== 'blackHole') { stopForIdentity(); return; }
    if((BoxAPI.getProfile()?.revision??-1)<data.profile.revision)BoxAPI.adopt(data.profile);
    var b = data.bhcatch, r = b.room; contextToken=b.contextToken; roomId=r?.id||''; roundId=r?.roundId||null; myPid = String(b.self); me.account = myPid;
    var rule = b.rules;
    rules = Object.assign({}, rule, {round:rule.roundMs/1000,minPlay:rule.minPlayMs/1000,startGap:rule.startGap/1000,minGap:rule.minGap/1000,price:0,kinds:rule.kinds.map(function(k){return k.id;})});
    takeRules(Object.assign({},rule,{noseY:30}));
    rooms = b.rooms.map(function(q){return {num:q.number,players:q.count,locked:q.locked,phase:q.phase,open:!q.locked&&q.phase!=='play'&&q.count<2};});
    if (r) {
      if (r.phase === 'play' && seenRound !== r.roundId) { seenRound = r.roundId; beginPlay(); }
      var players = r.players.map(function(p){return {uid:p.account,name:p.name,skin:p.skin,x:p.x,hp:p.hp,down:p.down,got:totalOf(p.caught)};});
      applyState({num:r.number,owner:r.host,phase:r.phase,locked:r.locked,players:players,left:Math.ceil(r.leftMs/1000),meteorGap:r.meteorGap/1000});
      var own = r.players.find(function(p){return p.account===myPid;});
      if (own) { trip=Object.assign(zeroish({}),own.caught); got=Object.assign(zeroish({}),own.caught); carrySec=(own.rope.duration||0)/1000; }
      onTick({phase:r.phase,left:Math.ceil(r.leftMs/1000),gap:(r.meteorGap||rule.startGap)/1000,
        p:r.players.map(function(p){var q=p.rope;return [p.account,p.x,p.hp,p.down,q.x,q.y,NAME.indexOf(q.state),q.progress||0,q.angle*180/Math.PI*10,q.carry?.radius?1:q.carry?.kind?2:0,q.carry?.radius||0,q.carry?.kind||''];}),
        e:r.elements.map(function(e){return [e.id,e.kind,e.x,e.y,e.bornAt,e.dieAt];}),
        m:r.meteors.map(function(m){return [m.id,m.x,m.y,m.radius,m.rotation,m.vx,m.vy];})});
      $('lockBtn').disabled = r.host !== myPid; $('againBtn').disabled = r.phase==='play';
    } else { myNum=''; st={phase:'lobby',num:'',owner:'',players:[],locked:false}; $('lob').classList.remove('hide'); document.body.classList.remove('playing'); renderLob(); }
    renderList();
    var result=b.result;
    if(result && result.id!==shownResult && (!r||r.phase!=='play') && (!r?.roundId||result.roundId===r.roundId)) {
      shownResult=result.id; showCard(result.gain,result.pending?0:totalOf(result.gain),{why:result.pending?'背包空间不足，整理后会自动入库':result.why,board:result.board.map(function(q){return {name:q.name,n:q.n,me:q.account===myPid};})});
      $('cardTip').textContent=result.pending?'这一趟保留在服务端，留出背包空间后重新打开即可领取。':'已由服务端保存到账号道具背包。';
      $('cardBack').textContent=result.pending?'稍后领取':'返回黑洞';
    }
  }
  async function readState() {
    if(closed||polling)return;if(pendingAction?.busy){pollTimer=setTimeout(readState,100);return;} polling=true;var mutation=mutationEpoch,epoch=lifecycle;controller=new AbortController();
    try {var data=await BoxAPI.request('/api/bhcatch',{adoptProfile:false,signal:controller.signal});if(epoch===lifecycle&&mutation===mutationEpoch)adopt(data);sock.connected=true;}
    catch(e){if(!closed){sock.connected=false;$('lobTip').textContent=e.message;if(e.status===401)stopForIdentity();}}
    finally {polling=false;controller=null;if(!closed)pollTimer=setTimeout(readState,st.phase==='play'?100:1000);}
  }
  async function action(name,extra) {
    if(closed)return; if(parentOwner()&&parentOwner()!==owner){stopForIdentity();return;} if(pendingAction?.busy)return;
    var signature=JSON.stringify([name,extra||{}]);
    if(pendingAction&&pendingAction.signature!==signature){toast('上一操作结果未确认，请先重试同一操作');return;}
    var task=pendingAction||(pendingAction={signature:signature,body:Object.assign({action:name,version:'local-bhcatch-v1',requestId:uuid(),contextToken:contextToken},['fire','start','lock','leave','kick'].includes(name)?{roomId:roomId}:{},['start','fire'].includes(name)?{roundId:roundId}:{},extra||{})});
    task.busy=true;mutationEpoch++;var epoch=lifecycle;
    try {var data=await BoxAPI.request('/api/bhcatch/action',{method:'POST',body:task.body,adoptProfile:false});if(epoch!==lifecycle)return;pendingAction=null;if(name==='fire')fireAck=true;adopt(data);ask();}
    catch(e){task.busy=false;if(e.status)pendingAction=null;toast(e.message);if(name==='fire')fireAck=true;}
  }
  async function boot() {
    try {var p=await BoxAPI.requireSession();if(closed)return;owner=String(p.account);me={account:owner,name:p.name,skin:p.skin};myPid=owner;
      if(p.scene!=='blackHole'||(parentOwner()&&parentOwner()!==owner)){stopForIdentity();return;}
      var d=await BoxAPI.request('/api/bhcatch',{adoptProfile:false});adopt(d);
      if(!d.bhcatch.room&&!closed)await action(wantNum?'join':'create',wantNum?{room:wantNum}:{});
      if(!closed)readState();
    }catch(e){$('lobTip').textContent=e.message;}
  }
  function enter(rn){action('join',{room:rn});}
  function create(){action('create',{});}
  function ask(){if(!closed&&!polling){clearTimeout(pollTimer);readState();}}

  // 服务端那份常数才是尺子：本地这套只在第一帧没连上时用一下
  function takeRules(q) {
    if (!q) return;
    if (q.lasso) for (var k in q.lasso) if (q.lasso.hasOwnProperty(k)) LS[k] = q.lasso[k];
    if (q.shipY) SHIP_Y = q.shipY;
    if (q.noseY) NOSE_Y = q.noseY;
    if (q.lanes) LANES = q.lanes;
    if (q.lanes2) LANES2 = q.lanes2;
    if (q.hitR) rules.hitR = q.hitR;
    if (q.kinds) {
      for (var i = 0; i < q.kinds.length; i++) {
        for (var j = 0; j < KINDS.length; j++) {
          if (KINDS[j].id === q.kinds[i].id) { KINDS[j].reel = q.kinds[i].reel || KINDS[j].reel; KINDS[j].name = q.kinds[i].name || KINDS[j].name; }
        }
      }
    }
  }

  function applyState(d) {
    if (!d) return;
    st = d; myNum = String(d.num || '');
    if (d.rules) {
      takeRules(d.rules);
      rules = d.rules;
      rules.kinds = (d.rules.kinds || []).map(function (k) { return k.id; });
      if (!rules.kinds.length) rules.kinds = ['tudou', 'shuicong', 'fengmi', 'huoji'];
    }
    if (d.left !== undefined && d.phase !== 'play') st.left = d.left | 0;
    if (d.meteorGap !== undefined) st.meteorGap = d.meteorGap;
    for (var i = 0; i < (d.players || []).length; i++) {
      var q = d.players[i];
      var s = ships[q.uid] || {};
      s.uid = q.uid; s.name = q.name; s.skin = q.skin || '#FFBF0C';
      s.hp = q.hp; s.down = !!q.down; s.got = q.got | 0; s.paid = q.paid | 0;
      s.x = q.x;
      ships[q.uid] = s;
    }
    $('lob').classList.toggle('hide', d.phase !== 'lobby');
    renderLob();
    if (d.phase === 'play') $('card').classList.add('hide');
    if (d.phase !== 'play') document.body.classList.remove('playing');
  }
  function onTick(d) {
    if (!d) return;
    lastTick = Date.now();
    st.phase = d.phase || st.phase;
    // 面板上会变的数全跟着这一帧走：倒计时、当前的陨石间隔都是服务端算好的，客户端不许自己掐表
    if (d.left !== undefined) st.left = d.left | 0;
    if (d.gap !== undefined) st.meteorGap = d.gap;
    // 船 + 每个人那根绳子（12 格，顺序和服务端 broadcastTick 一模一样）
    var seen = {};
    for (var i = 0; i < (d.p || []).length; i++) {
      var a = d.p[i];
      var s = ships[a[0]] || (ships[a[0]] = { uid: a[0] });
      s.x = a[1]; s.hp = a[2]; s.down = !!a[3];
      s.lx = a[4]; s.ly = a[5];
      s.stateNo = a[6] | 0; s.stName = NAME[s.stateNo] || 'idle';
      s.prog = a[7] | 0; s.deg = a[8] / 10;
      s.carry = a[9] | 0; s.carryRr = a[10] | 0; s.carryLabel = a[11] || '';   // 绳上挂的是货还是石头：套中那一刻场上就没它了，只能照这三格画
      s.seen = lastTick;
      seen[a[0]] = 1;
      if (a[0] === myPid) {
        srv.x = a[4]; srv.y = a[5]; srv.deg = s.deg;
        if (srv.degPrev !== null && Math.abs(s.deg - srv.degPrev) > 0.15) srv.dir = s.deg > srv.degPrev ? 1 : -1;
        srv.degPrev = s.deg;
        followMe(s);
      }
    }
    for (var k in ships) if (!seen[k]) delete ships[k];
    partner = null;
    for (var k2 in ships) if (k2 !== myPid) { partner = ships[k2]; break; }
    // 元素
    elems = {};
    for (var j = 0; j < (d.e || []).length; j++) {
      var e = d.e[j];
      elems[e[0]] = { id: e[0], kind: e[1], x: e[2], y: e[3], bornAt: e[4], dieAt: e[5], held: e[6] || 0, prog: e[7] | 0 };
    }
    // 陨石
    meteors = {};
    var nextM = {};
    for (var m = 0; m < (d.m || []).length; m++) {
      var q = d.m[m];
      nextM[q[0]] = 1;
      // 新冒出来的那一颗 = 它正从顶上划过：响一声（sfxWhoosh 自己掐着 420 毫秒，同屏几颗不会叠成噪音）
      if (!knownM[q[0]] && st.phase === 'play') sfxWhoosh();
      meteors[q[0]] = { x: q[1], y: q[2], rr: q[3], rot: q[4], vx: q[5] || 0, vy: q[6] || 0.15, t: lastTick };
    }
    knownM = nextM;
  }

  // All effects and totals are projected from authoritative snapshots.
  // 服务端那句 bc:go = 新的一趟：本地这几摞全清掉，绳子先按回船头，等第一帧 tick 修正
  function beginPlay() {
    $('card').classList.add('hide');
    $('lob').classList.add('hide');
    got = zeroish({}); trip = zeroish({}); pTrip = {};
    inBag = zeroish({});       // inBag 记的是「这一趟已经写进背包的」，不跟着清，第二趟一个都进不去
    elems = {}; meteors = {}; knownM = {};
    hitFx = 0; captFx = null; carrySec = 0;
    var la = lasso(), n = myNose();
    rope.ang = 0; rope.dir = 1; rope.len = la.restLen; rope.len0 = la.restLen;
    rope.x = n.x; rope.y = noseYOf() - la.restLen; rope.vx = rope.vy = 0; rope.pt = Date.now();
    srv.x = null; srv.y = null; srv.deg = null; srv.degPrev = null; srv.dir = 0; srv.prog = 0;
    myState = 'idle'; fireAck = false; lastFireAt = 0;
    grabFocus();
    document.body.classList.add('playing');
    hintFor(true);
  }

  // Inventory is persisted exclusively by server settlement; this client never writes it.

  // ---------- 结算卡 ----------
  function showCard(gain, wrote, d) {
    var rows = $('cardRows'); rows.innerHTML = '';
    for (var i = 0; i < HUD.slots.length; i++) {
      var s = HUD.slots[i], v = gain[s.id] | 0;
      var div = document.createElement('div');
      div.className = 'crow' + (v ? '' : ' zero');
      div.innerHTML = '<img src="assets/' + s.id + '.png" alt=""><span>' + kindName(s.id) + '</span><b>× ' + v + '</b>';
      rows.appendChild(div);
    }
    var total = 0; for (var k in gain) total += gain[k] | 0;
    $('cardTotal').innerHTML = '一共 <b>' + total + '</b> 个 · 已收进背包 <b>' + wrote + '</b> 个'
      + '（账号道具背包）';
    // 双人比个数：这张榜是服务端算的（含被请出去的人之前结掉的那份），这边只照念
    var bd = d.board || [];
    var vs = '';
    if (bd.length >= 2) {
      var a = bd[0], b = bd[1];
      vs = ' · ' + (a.me ? '你 ' : esc(a.name) + ' ') + a.n + ' 比 ' + (b.me ? '你 ' : esc(b.name) + ' ') + b.n
        + (a.n === b.n ? '，平手' : (a.me ? '，这把是你套得多' : '，这把 ' + esc(a.name) + ' 套得多'));
    }
    $('cardWhy').textContent = (d.why || '收工') + (d.left ? ' · 时间到还剩 ' + d.left + ' 秒' : '') + vs;
    var tip = '单局最多领 ' + rules.cap + ' 个';
    if (d.dropped) tip += '：这一趟超出封顶，砍掉了 ' + d.dropped + ' 个';
    tip += '。结算结果以服务端账号背包为准。';
    $('cardTip').textContent = tip;
    $('card').classList.remove('hide');
    $('hint').classList.remove('on');
    document.body.classList.remove('playing');
    $('cardMore').style.display = (st.owner === myPid) ? '' : 'none';
  }
  function esc(s) { return String(s || '').replace(/[<>&"]/g, ''); }

  // ---------- 等待间 ----------
  function dragRange() {
    var s = rules.kinds || [];
    if (!s.length) return '0.7~1.5';
    var v = s.map(function (id) { return Math.round(kindReel(id) / 100) / 10; });
    return Math.min.apply(null, v) + '~' + Math.max.apply(null, v);
  }
  function dmgRange() {
    var s = rules.snag || []; if (!s.length) return '6~24';
    return Math.min.apply(null, s.map(function (t) { return t.dmg; })) + '~' + Math.max.apply(null, s.map(function (t) { return t.dmg; }));
  }
  function rockRange() {
    var s = rules.snag || []; if (!s.length) return '0.9~2.1';
    return Math.min.apply(null, s.map(function (t) { return t.sec; })) + '~' + Math.max.apply(null, s.map(function (t) { return t.sec; }));
  }
  // 指针走完「从最左到最右」这一程要几秒：角度范围（换成弧度）除以摆速，别照抄注释里的估数。
  function swingSec() {
    var la = lasso();
    if (!la.swingRate) return '2.0';
    return (Math.round(la.swingMax * 2 * Math.PI / 180 / la.swingRate / 100) / 10).toFixed(1);
  }
  function tagOf() {
    var la = lasso();
    return [la.swingMax, la.swingRate, la.restLen, la.ropeMax, la.castV, la.emptyReel, la.breakMs,
      rules.round, rules.cap, rules.minPlay, rules.startGap, rockRange(), dmgRange(), dragRange(), swingSec()].join('|');
  }
  function renderLob() {
    $('numTxt').textContent = st.num || '----';
    $('lockBtn').textContent = st.locked ? '已锁门' : '开着门';
    $('lockBtn').className = st.locked ? 'locked' : '';
    var mine = st.owner === myPid;
    $('startBtn').style.display = mine ? '' : 'none';
    $('lobTip').textContent = mine ? '' : (st.players && st.players.length ? '等房主按下开始捕捉' : '');
    var seats = $('seats'); seats.innerHTML = '';
    var list = st.players || [];
    for (var i = 0; i < 2; i++) {
      var p = list[i];
      var div = document.createElement('div');
      div.className = 'seat' + (p ? (p.uid === myPid ? ' me' : '') : ' empty');
      div.innerHTML = p
        ? '<i style="background:' + (p.skin || '#FFBF0C') + '"></i><div><b>' + esc(p.name) + (p.uid === st.owner ? ' · 房主' : '') + '</b><em>' + (p.down ? '船坏了' : '已就位') + '</em></div>'
        : '<i></i><div><b>空位</b><em>不填也能玩 · 想两人一起就念 ' + (st.num || '房号') + ' 号</em></div>';
      seats.appendChild(div);
    }
    var ul = $('rules'), la = lasso();
    if (ul.built !== tagOf()) {
      ul.innerHTML = '<li><b>玩的不是方向，是时机</b>：绳子钉在船头，自己像指针一样左右摆'
        + '（左右各 <b>' + la.swingMax + '°</b>，单程约 <b>' + swingSec() + ' 秒</b>）——'
        + '它指哪儿就朝哪儿甩，你抢的是「哪一刻按下去」</li>'
        + '<li><b>一次按键 = 一整趟</b>：按下开炮（或空格），绳头就沿此刻的方向一路放出去'
        + '，路上<b>第一个碰着的东西</b>挂住，然后一路拖回船头 —— 中途不能改主意</li>'
        + '<li><b>只有拖回船头那一下才算捕到</b>：半路上绳子被砸断，这一趟就白干</li>'
        + '<li>越沉的拖得越慢：元素 ' + dragRange() + ' 秒，<b>陨石越大拉回来越慢（' + rockRange() + ' 秒）</b></li>'
        + '<li>空竿也占手：什么都没挂住，绳子照样要收 ' + Math.round(la.emptyReel / 100) / 10 + ' 秒，这期间按第二下没用</li>'
        + '<li>套中陨石<b>不扣血</b>，但这一趟的货没了：石头只是把你这只手占住 ' + rockRange() + ' 秒</li>'
        + '<li>陨石砸在<b>放出去的绳子中段</b> = 当场断绳：扣 ' + dmgRange() + ' 点血、手里的元素掉回树枝里（还能再套）、'
        + '人还要站原地接绳子 ' + Math.round(la.breakMs / 100) / 10 + ' 秒。船钉在底下不挨打 —— 躲的是你那根线</li>'
        + '<li><b>红条</b>是船的血，血空了这一局你就只能看着</li>'
        + '<li>一局 <b>' + (rules.round || 90) + ' 秒</b>，两个人比谁套得多：'
        + (rules.cap || 40) + ' 个封顶，开局不满 ' + (rules.minPlay || 8) + ' 秒不发，中途退出也照样把手上的发给你</li>';
      ul.built = tagOf();
    }
  }
  function renderList() {
    var box = $('roomList'); box.innerHTML = '';
    var rows = rooms || [];
    var others = rows.filter(function (r) { return String(r.num) !== String(st.num); });
    if (!others.length) { box.innerHTML = '<span class="none">此刻没有别的黑洞开着</span>'; return; }
    for (var i = 0; i < others.length && i < 8; i++) {
      (function (r) {
        var d = document.createElement('div');
        d.className = 'r' + (r.open ? '' : ' full');
        d.textContent = r.num + ' 号 · ' + (r.players || 0) + '/2 · ' + (r.phase === 'play' ? '正在套' : '等着') + (r.locked ? ' · 锁了' : '');
        d.onclick = function () { if (!r.open) return toast('这间已经开不了'); enter(r.num); };
        box.appendChild(d);
      })(others[i]);
    }
  }

  // ---------- 按钮 ----------
  $('startBtn').onclick = function () { if (sock) sock.emit('bc:start'); };
  $('againBtn').onclick = function () {
    if (!sock) return;
    create();
  };
  $('lockBtn').onclick = function () { if (sock) sock.emit('bc:lock', { on: !st.locked }); };
  $('goBtn').onclick = function () {
    var v = String($('roomIn').value || '').replace(/\D/g, '');
    if (!/^\d{4}$/.test(v)) return toast('先输四位房号');
    enter(v);
  };
  $('roomIn').addEventListener('keydown', function (e) { if (e.key === 'Enter') $('goBtn').click(); });
  $('cardBack').onclick = closeSelf;
  $('cardMore').onclick = function () { $('card').classList.add('hide'); if (sock) sock.emit('bc:start'); };

  function closeSelf() { byebye(); if(parent!==window)parent.postMessage({type:'box-world-close-game'},location.origin); }

  // ---------- 声音 ----------
  // 甩绳、套住、断绳这三声原版没有素材（这套小游戏是重做的），用 WebAudio 现搭一小段；
  // 捕到那一声用客户端自带的答题提示（asset/right.mp3 —— 考驾照和人工降雨那两处用的同一份），
  // 已按语义名拷进本模块的 assets（snd_catch.mp3 / snd_miss.mp3），不引用带哈希的原文件名。
  var AC = null, pools = {}, lastWhooshAt = 0;
  function actx() {
    if (AC === null) { try { AC = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { AC = false; } }
    return AC || null;
  }
  function pool(name, src, n) {
    var a = [];
    for (var i = 0; i < n; i++) { var el = new Audio(src); el.preload = 'auto'; a.push(el); }
    a.at = 0; a.unlocked = 0; pools[name] = a;
  }
  pool('catch', '/legacy/canvas/driving_license/assets/right.8d1da8e3.mp3', 3);
  // Miss/rope feedback uses the original WebAudio synthesis below.
  function sfxPlay(name, vol) {
    var a = pools[name]; if (!a) return;
    a.at = (a.at + 1) % a.length;
    var el = a[a.at];
    try { el.volume = vol; el.currentTime = 0; var p = el.play(); if (p && p.catch) p.catch(function () { }); } catch (e) { }
  }
  // iOS / Safari：没在人的动作里碰过的 AudioContext 和 Audio 元素都放不出声，第一次摸的时候各空转一下解锁
  function wakeSound() {
    var a = actx();
    if (a && a.state === 'suspended' && a.resume) { try { a.resume(); } catch (e) { } }
    for (var k in pools) {
      var el = pools[k][0];
      if (!pools[k].unlocked && el) {
        pools[k].unlocked = 1;
        try {
          el.volume = 0.001;
          var p = el.play();
          if (p && p.then) p.then(function () { try { this.pause(); this.currentTime = 0; } catch (e) { } }.bind(el), function () { });
          else { el.pause(); el.currentTime = 0; }
        } catch (e) { }
      }
    }
  }
  function tone(f0, f1, ms, type, vol) {
    var a = actx(); if (!a) return;
    try {
      var t = a.currentTime, osc = a.createOscillator(), g = a.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(f0, t);
      if (f1 && osc.frequency.exponentialRampToValueAtTime) osc.frequency.exponentialRampToValueAtTime(f1, t + ms / 1000);
      g.gain.setValueAtTime(vol, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + ms / 1000);
      osc.connect(g); g.connect(a.destination);
      osc.start(t); osc.stop(t + ms / 1000 + 0.03);
    } catch (e) { }
  }
  // 按下开炮：绳子甩出去那一声，往上挑
  function sfxSwing() { tone(220, 700, 150, 'sine', 0.05); }
  // 挂住了一下（开始收绳）：往上挑的一小截，轻
  function sfxHold() { tone(320, 660, 120, 'triangle', 0.05); }
  // 断绳：先高后低的一记崩响
  function sfxSnap() { tone(880, 130, 190, 'sawtooth', 0.075); tone(150, 60, 260, 'square', 0.05); }
  // 套中石头：往下砸的一记闷响，越大的石头越沉
  function sfxThud(rr) { tone(rr >= 19 ? 120 : 190, 46, rr >= 19 ? 300 : 200, 'square', 0.09); }
  // 陨石划过：一段往下扫带通噪声。同屏同时挂着好几颗，420 毫秒内只响一次，不然就成了白噪音
  function sfxWhoosh() {
    var a = actx(); if (!a) return;
    var now = Date.now(); if (now - lastWhooshAt < 420) return; lastWhooshAt = now;
    try {
      var ms = 520, n = Math.floor(a.sampleRate * ms / 1000);
      var buf = a.createBuffer(1, n, a.sampleRate), dd = buf.getChannelData(0);
      for (var i = 0; i < n; i++) dd[i] = (Math.random() * 2 - 1) * (1 - i / n);
      var src = a.createBufferSource(); src.buffer = buf;
      var bp = a.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 1.1;
      var t = a.currentTime;
      bp.frequency.setValueAtTime(1500, t);
      bp.frequency.exponentialRampToValueAtTime(240, t + ms / 1000);
      var g = a.createGain();
      g.gain.setValueAtTime(0.05, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + ms / 1000);
      src.connect(bp); bp.connect(g); g.connect(a.destination);
      src.start(t);
    } catch (e) { }
  }

  // ---------- 输入：这一版只有一个动作「开炮」 ----------
  // 左右那两颗挪船的方向钮整个删了（船不动车，方向也不归你定）；鼠标也不再上报位置。
  // 于是三条路都归到同一下：空格 / 右下角那颗开炮钮 / 点屏幕任意处 —— 全是 sock.emit('bc:fire')。
  function grabFocus() { try { window.focus(); } catch (e) { } wakeSound(); }
  var nudgeAt = 0;
  function nudge(msg) {
    var now = Date.now();
    if (now - nudgeAt < 1400) return;      // 连着按不该刷屏：一句话一秒半最多
    nudgeAt = now;
    toast(msg);
  }
  function oneDecimal(sec) { return Math.max(0, Math.round(sec * 10) / 10); }
  function carryLeft() { return oneDecimal((carrySec || 0) * (1 - Math.max(0, Math.min(1, srv.prog / 100)))); }
  function cutLeft() { return oneDecimal((lasso().breakMs / 1000) * (1 - Math.max(0, Math.min(1, srv.prog / 100)))); }
  // 按下这一下：只在绳子「摆着」的时候有用 —— 一次按键就是一整趟，这正是玩法本身
  function doFire() {
    if (st.phase !== 'play') return;
    var now = Date.now();
    if (now - lastTapAt < 180) return;     // pointerdown 和 touchstart 会一起到，别把一下算成两下
    lastTapAt = now;
    var s = myShip();
    if (s && s.down) return nudge('船坏了 · 这一局只能看着');
    if (!sock || sock.connected === false) return nudge('和黑洞断了，正在重连…');
    if (myState === 'cast') return nudge('绳子已经甩出去了，这一趟不能改主意');
    if (myState === 'reel') return nudge('手上正拖着东西 · 拖回船头才算捕到（还差 ' + carryLeft() + ' 秒）');
    if (myState === 'cut') return nudge('绳子断了，站原地接绳子（还差 ' + cutLeft() + ' 秒）');
    shoot(now);
  }
  function shoot(now) {
    lastFireAt = now || Date.now();
    // 本地先把这一趟演起来：不等服务端回话。挂住了什么，仍以服务端那句 bc:hold / bc:snag 为准
    myState = 'cast'; rope.len = lasso().restLen; carrySec = 0; srv.prog = 0; fireAck = false;
    try { sock.emit('bc:fire', {}); } catch (e) { }
    var fb = $('fireBtn');
    if (fb) { fb.classList.add('down'); setTimeout(function () { fb.classList.remove('down'); }, 170); }
  }
  document.addEventListener('keydown', function (e) {
    var tag = (e.target && e.target.tagName || '').toUpperCase();
    if (tag === 'INPUT' || tag === 'TEXTAREA') return;      // 在房号框里打字别把绳子甩出去
    if (e.code === 'Space' || e.key === ' ' || e.key === 'Spacebar' || e.keyCode === 32) {
      if (e.repeat) return;                                  // 按住不放不算连甩：一次按键就是一整趟
      if (e.cancelable) e.preventDefault();
      grabFocus(); doFire();
    }
  });
  function onTap(e) {
    if (st.phase !== 'play') return;
    if (e.target && e.target.closest && e.target.closest('#lob, #card, #fireBtn')) return;   // 那两层上的钮归那两层管
    grabFocus(); doFire();
    if (e.cancelable) e.preventDefault();
  }
  view.addEventListener('pointerdown', onTap);
  view.addEventListener('touchstart', onTap, { passive: false });
  var fb = $('fireBtn');
  if (fb) {
    fb.addEventListener('pointerdown', function (e) { e.preventDefault(); grabFocus(); doFire(); });
    fb.addEventListener('touchstart', function (e) { e.preventDefault(); grabFocus(); doFire(); }, { passive: false });
  }
  document.addEventListener('mousedown', grabFocus);
  document.addEventListener('visibilitychange', function () {
    if (document.hidden) return;
    fit();
    if (sock && sock.connected === false && typeof sock.connect === 'function') sock.connect();
    ask();
  });

  // ---------- 提示条 ----------
  var hintUntil = 0;
  function hintFor(on) {
    var el = $('hint');
    el.textContent = isTouch
      ? '绳子自己左右摆 · 点屏幕或右下角「开炮」：沿此刻指的方向甩出去'
      : '绳子自己左右摆 · 按空格或点「开炮」：沿此刻指的方向甩出去，挂住的拖回船头才算到手';
    hintUntil = on ? Date.now() + 7000 : 0;
    el.classList.toggle('on', !!on);
  }
  var toastTimer = null;
  function toast(msg) {
    var el = $('toast'); el.textContent = msg; el.classList.add('on');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.remove('on'); }, 2600);
  }

  // ---------- 画 ----------
  function txt(s, x, y, size, color, align) {
    ctx.font = '700 ' + size + 'px "Microsoft YaHei", "PingFang SC", sans-serif';
    ctx.textAlign = align || 'center'; ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round'; ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(0,0,0,.62)';
    ctx.strokeText(s, x, y); ctx.fillStyle = color || '#fff'; ctx.fillText(s, x, y);
  }
  function rrect(x0, y0, x1, y1, rr) {
    rr = Math.max(0, Math.min(rr, (x1 - x0) / 2, (y1 - y0) / 2));
    ctx.beginPath();
    ctx.moveTo(x0 + rr, y0);
    ctx.lineTo(x1 - rr, y0); ctx.quadraticCurveTo(x1, y0, x1, y0 + rr);
    ctx.lineTo(x1, y1 - rr); ctx.quadraticCurveTo(x1, y1, x1 - rr, y1);
    ctx.lineTo(x0 + rr, y1); ctx.quadraticCurveTo(x0, y1, x0, y1 - rr);
    ctx.lineTo(x0, y0 + rr); ctx.quadraticCurveTo(x0, y0, x0 + rr, y0);
    ctx.closePath();
  }
  function elemAlpha(e, now) {
    var a = Math.min(1, (now - e.bornAt) / E_IN), b = Math.min(1, (e.dieAt - now) / E_OUT);
    return Math.max(0, Math.min(a, b));
  }
  function drawElem(e, now) {
    var a = elemAlpha(e, now);
    if (a <= 0.01) return;
    var wob = Math.sin((now / 900) + e.id * 1.7) * 3.4;
    var cx = e.x + Math.sin(now / 1250 + e.id * 2.3) * 3.2, cy = e.y + wob;   // 自己再叠一点横向漂，看着更像漫无目的
    ctx.save(); ctx.globalAlpha = a;
    var g = ctx.createRadialGradient(cx, cy, 2, cx, cy, ELEM_BOX * 0.78);
    g.addColorStop(0, 'rgba(' + kindTint(e.kind) + ',.42)');
    g.addColorStop(1, 'rgba(' + kindTint(e.kind) + ',0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(cx, cy, ELEM_BOX * 0.78, 0, 6.2832); ctx.fill();
    var im = img[e.kind];
    if (im) ctx.drawImage(im, cx - ELEM_BOX / 2, cy - ELEM_BOX / 2, ELEM_BOX, ELEM_BOX);
    ctx.restore();
  }
  function drawMeteor(m, now) {
    var dt = Math.min(220, now - m.t);
    var x = m.x + m.vx * dt, y = m.y + m.vy * dt;
    var im = meteorImg(m.rr); if (!im) return;
    var box = m.rr * MS;
    ctx.save(); ctx.translate(x, y); ctx.rotate(m.rot + dt * 0.0012);
    ctx.drawImage(im, -box / 2, -box / 2, box, box);
    ctx.restore();
  }
  // 绳子：从船头到绳头。鼓包按「这一帧绳头往哪儿动」来：放线时往后垂、拖石头时绷紧成直线
  function drawRope(n, P, now, taut) {
    var dx = P.x - n.x, dy = P.y - n.y, d = Math.hypot(dx, dy) || 1;
    var ux = dx / d, uy = dy / d, px = -uy, py = ux;
    var slack = Math.max(0, lasso().ropeMax - d);
    var swing = ((P.vx || 0) * px + (P.vy || 0) * py) * 22;
    var bow = swing + slack * 0.05 + Math.sin(now / 430) * (taut ? 0.8 : 2.2);
    var mx = (n.x + P.x) / 2 + px * bow, my = (n.y + P.y) / 2 + py * bow + slack * 0.03;
    ctx.save();
    ctx.lineCap = 'round';
    ctx.strokeStyle = 'rgba(0,0,0,.35)'; ctx.lineWidth = (lasso().ropeW || 7) - 1.8;
    ctx.beginPath(); ctx.moveTo(n.x, n.y); ctx.quadraticCurveTo(mx, my, P.x, P.y); ctx.stroke();
    ctx.strokeStyle = taut ? '#F0D9A8' : '#C9A96A'; ctx.lineWidth = 2.6;
    ctx.beginPath(); ctx.moveTo(n.x, n.y); ctx.quadraticCurveTo(mx, my, P.x, P.y); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,.34)'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(n.x, n.y); ctx.quadraticCurveTo(mx, my, P.x, P.y); ctx.stroke();
    ctx.restore();
  }
  // 绳头那个套环：一个略扁的圈。外面那一圈走带 = 这一趟拖回来了多少（数读服务端的 prog）
  function drawLoop(P, now, prog, tint, taut, sec) {
    var R = lasso().loopR || 26;
    var k = Math.max(0, Math.min(1, (prog || 0) / 100));
    var rx = R * (1 - k * 0.34), ry = rx * 0.62;
    var tilt = Math.atan2(P.vy || 0, P.vx || 0) * 0.12;
    ctx.save();
    ctx.translate(P.x, P.y); ctx.rotate(tilt);
    ctx.strokeStyle = 'rgba(0,0,0,.4)'; ctx.lineWidth = 6.4;
    ctx.beginPath(); ctx.ellipse(0, 0, rx, ry, 0, 0, 6.2832); ctx.stroke();
    ctx.strokeStyle = tint ? 'rgba(' + tint + ',.95)' : (taut ? '#FFE66D' : '#E8CE96');
    ctx.lineWidth = 3.4;
    ctx.beginPath(); ctx.ellipse(0, 0, rx, ry, 0, 0, 6.2832); ctx.stroke();
    // 环上那六个「拧出来的结」：让这一圈看起来是绳子盘出来的，不是一个圆
    ctx.fillStyle = 'rgba(255,255,255,.5)';
    for (var i = 0; i < 6; i++) {
      var an = i / 6 * 6.2832 + now / 2600;
      ctx.beginPath(); ctx.ellipse(Math.cos(an) * rx, Math.sin(an) * ry, 2.4, 1.6, an, 0, 6.2832); ctx.fill();
    }
    ctx.restore();
    if (k > 0.001) {
      ctx.save();
      ctx.lineCap = 'round';
      ctx.strokeStyle = 'rgba(0,0,0,.35)'; ctx.lineWidth = 5;
      ctx.beginPath(); ctx.arc(P.x, P.y, rx + 12, -1.5708, -1.5708 + 6.2832); ctx.stroke();
      ctx.strokeStyle = tint ? 'rgba(' + tint + ',.95)' : '#B9FFC8'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(P.x, P.y, rx + 12, -1.5708, -1.5708 + 6.2832 * k); ctx.stroke();
      ctx.restore();
      // 环底下这个倒数：还要拖几秒才到手。秒数是服务端随 bc:hold / bc:snag 给的那一份，进度是 bc:tick 的权威进度
      if (sec > 0) txt(oneDecimal(sec * (1 - k)).toFixed(1) + 's', P.x, P.y + ry + 24, 13, '#FFF2B8');
    }
  }
  // 绳头上吊着的东西：元素/陨石在套中那一刻已经从场上删掉了，只认船行第 10、11 格
  function drawCarry(s, P, now) {
    if (s.carry === 1 && s.carryRr) {
      var rr = s.carryRr, im = meteorImg(rr); if (!im) return;
      var box = rr * MS;
      ctx.save(); ctx.translate(P.x, P.y + box * 0.30); ctx.rotate(now / 900);
      ctx.drawImage(im, -box / 2, -box / 2, box, box);
      ctx.restore();
    } else if (s.carry === 2 && s.carryLabel && img[s.carryLabel]) {
      var g = img[s.carryLabel];
      ctx.save(); ctx.translate(P.x, P.y + ELEM_BOX * 0.34); ctx.rotate(Math.sin(now / 620) * 0.16);
      ctx.drawImage(g, -ELEM_BOX / 2, -ELEM_BOX / 2, ELEM_BOX, ELEM_BOX);
      ctx.restore();
    }
  }
  // 摆着的时候，把「它会扫过哪一片」画出来：一条浅扇形 + 此刻这根指针。
  // 玩家抢的是时机，那就得看得出时机的窗口在哪儿。
  function drawSwingArc(n, now) {
    var la = lasso(), lim = rad(la.swingMax), R = la.restLen;
    ctx.save();
    ctx.globalAlpha = .3;
    ctx.strokeStyle = 'rgba(255,230,109,.55)'; ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.arc(n.x, n.y, R, -1.5708 - lim, -1.5708 + lim); ctx.stroke();
    ctx.globalAlpha = .5;
    for (var e = -1; e <= 1; e += 2) {
      var a = e * lim;
      ctx.beginPath();
      ctx.moveTo(n.x + Math.sin(a) * (R - 6), n.y - Math.cos(a) * (R - 6));
      ctx.lineTo(n.x + Math.sin(a) * (R + 6), n.y - Math.cos(a) * (R + 6));
      ctx.stroke();
    }
    ctx.globalAlpha = .75;
    ctx.strokeStyle = 'rgba(255,230,109,.8)'; ctx.lineWidth = 2.2;
    ctx.beginPath(); ctx.moveTo(n.x, n.y);
    ctx.lineTo(n.x + Math.sin(rope.ang) * (R + 14), n.y - Math.cos(rope.ang) * (R + 14)); ctx.stroke();
    ctx.restore();
  }
  function drawShip(s, now, isMe) {
    var a = 1;
    if (s.down) a = 0.34;
    else if (now - hitFx < 800 && isMe) a = (Math.floor((now - hitFx) / 90) % 2) ? 0.42 : 1;
    ctx.save(); ctx.globalAlpha = a;
    if (img.ship) ctx.drawImage(img.ship, s.x - SHIP_W / 2, SHIP_Y - SHIP_H / 2, SHIP_W, SHIP_H);
    ctx.restore();
    // 同伴那艘船描一圈他大世界的壳色，两艘船长得一样时不至于认错
    ctx.save();
    ctx.strokeStyle = isMe ? 'rgba(255,230,109,.85)' : (s.skin || '#FFBF0C');
    ctx.globalAlpha = isMe ? .9 : .55; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.ellipse(s.x, SHIP_Y + SHIP_H / 2 - 6, SHIP_W * 0.34, 9, 0, 0, 6.2832); ctx.stroke();
    ctx.restore();
    txt((isMe ? '我' : s.name || '同伴') + (s.down ? ' · 船坏了' : ''), s.x, SHIP_Y - SHIP_H / 2 - 12, 13, isMe ? '#FFE66D' : '#fff');
  }
  // 别人那根绳子：照服务端推的位置画，不做预判（预判只有自己能做，也只需要给自己做）
  function drawOtherLasso(s, now) {
    var n = { x: s.x, y: noseYOf() };
    var P = { x: s.lx, y: s.ly, vx: 0, vy: 0 };
    if (s._px !== undefined) {
      var dt = Math.max(1, now - (s._pt || now));
      P.vx = (P.x - s._px) / dt; P.vy = (P.y - s._py) / dt;
    }
    s._px = P.x; s._py = P.y; s._pt = now;
    drawRope(n, P, now, false);
    drawCarry(s, P, now);
    var tint = s.carry === 2 ? kindTint(s.carryLabel) : '';
    drawLoop(P, now, s.prog, tint, false, s.stName === 'reel' ? (s.carry === 2 ? Math.round(kindReel(s.carryLabel) / 100) / 10 : 0) : 0);
  }
  function drawHud(now) {
    var s = myShip() || { hp: rules.hp };
    // 左上四个格子：底图只烤了图和「×」的位置空着，符号和数字都得自己写
    for (var i = 0; i < HUD.slots.length; i++) {
      var sl = HUD.slots[i];
      txt('×', sl.cx + HUD.multAt, HUD.y, 14, '#fff');
      txt(String(trip[sl.id] | 0), sl.cx + HUD.numAt, HUD.y, 15, '#FFE66D');
    }
    // 血：把烤死的那条满红药丸当轨道，先铺一层暗色，再按血量画回来
    var b = HUD.bar, frac = Math.max(0, Math.min(1, s.hp / (rules.hp || 100)));
    ctx.save();
    rrect(b[0], b[1], b[2], b[3], (b[3] - b[1]) / 2);
    ctx.fillStyle = 'rgba(58,26,24,.92)'; ctx.fill();
    ctx.clip();
    if (frac > 0.001) {
      var g = ctx.createLinearGradient(0, b[1], 0, b[3]);
      g.addColorStop(0, '#FF5A44'); g.addColorStop(.45, '#FB1E0C'); g.addColorStop(1, '#B8140A');
      ctx.fillStyle = g;
      ctx.fillRect(b[0], b[1], (b[2] - b[0]) * frac, b[3] - b[1]);
      ctx.fillStyle = 'rgba(255,255,255,.28)';
      ctx.fillRect(b[0], b[1] + 1, (b[2] - b[0]) * frac, 2);
    }
    ctx.restore();
    // 飞船图标旁边那个数：这一趟套到的总数
    txt(String(totalOf(trip)), HUD.got[0], HUD.got[1], 15, '#FFE66D');
    // 中间那根倒计时：一局 90 秒，时间到就地结算
    var c = HUD.cd, left = Math.max(0, st.left | 0), tot = rules.round || 90;
    ctx.save();
    rrect(c[0] - 8, c[1] - 12, c[2] + 8, c[3] + 12, 10);
    ctx.fillStyle = 'rgba(10,8,14,.5)'; ctx.fill();
    ctx.restore();
    rrect(c[0], c[1], c[2], c[3], (c[3] - c[1]) / 2);
    ctx.fillStyle = 'rgba(20,16,12,.85)'; ctx.fill();
    var kf = Math.max(0, Math.min(1, left / tot));
    if (kf > 0.001) {
      ctx.save();
      rrect(c[0], c[1], c[2], c[3], (c[3] - c[1]) / 2); ctx.clip();
      var gg = ctx.createLinearGradient(c[0], 0, c[2], 0);
      gg.addColorStop(0, left <= 10 ? '#FF5A44' : '#7BE0A0');
      gg.addColorStop(1, left <= 10 ? '#FFC08A' : '#D8F58A');
      ctx.fillStyle = gg;
      ctx.fillRect(c[2] - (c[2] - c[0]) * kf, c[1], (c[2] - c[0]) * kf, c[3] - c[1]);
      ctx.restore();
    }
    txt('还剩 ' + left + ' 秒', (c[0] + c[2]) / 2, (c[1] + c[3]) / 2 + 1, 13, left <= 10 ? '#FFD9D0' : '#F4FFF0');
    // 下面这两行：左边写同伴在干什么，右边写这颗陨石雨现在的节奏 —— 都是服务端随帧带来的数
    if (partner) {
      var doing = partner.stName === 'cast' ? '正在甩绳'
        : partner.stName === 'reel' ? (partner.carry === 2 ? '拖着 ' + kindName(partner.carryLabel) + ' 回来' : partner.carryRr ? '正拖一块石头' : '空手收绳')
          : partner.stName === 'cut' ? '绳子断了在接' : '摆着找时机';
      var pn = Math.max(partner.got | 0, pTrip[partner.uid] | 0);
      txt((partner.name || '同伴') + ' 血 ' + Math.round(partner.hp || 0) + ' · 套到 ' + pn + ' 个 · ' + doing,
        12, STAGE_H - 16, 12, 'rgba(255,255,255,.82)', 'left');
      txt('你 套到 ' + totalOf(trip) + ' 个', 12, STAGE_H - 34, 12, '#FFE66D', 'left');
    }
    if (st.phase === 'play') {
      txt('每 ' + (st.meteorGap || rules.startGap) + ' 秒掉一颗陨石 · 砸断绳子扣 ' + dmgRange() + ' 点血',
        STAGE_W - 12, STAGE_H - 16, 12, 'rgba(255,255,255,.7)', 'right');
      var hint2 = myState === 'idle' ? '按空格 · 挑一根绳子指的方向'
        : myState === 'cast' ? '放线中…' : myState === 'reel' ? '拖回来 ' + carryLeft().toFixed(1) + ' 秒'
          : '接绳子 ' + cutLeft().toFixed(1) + ' 秒';
      txt(hint2, STAGE_W - 12, STAGE_H - 34, 12, 'rgba(255,230,109,.85)', 'right');
    }
  }
  function drawFx(now) {
    if (!captFx) return;
    var d = now - captFx.at;
    if (d > 620) { captFx = null; return; }
    var k = d / 620, a = 1 - k;
    ctx.save(); ctx.globalAlpha = a;
    ctx.strokeStyle = captFx.rock || captFx.cut ? 'rgba(255,150,120,.9)' : 'rgba(140,255,170,.95)';
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(captFx.x, captFx.y, ELEM_R + k * 26, 0, 6.2832); ctx.stroke();
    ctx.restore();
    txt(captFx.cut ? '同伴的绳子断了' : captFx.rock ? '同伴套到石头了' : (captFx.other ? '同伴套到 1 个' : '到手 1 个'),
      captFx.x, captFx.y - 34 - k * 14, 13, captFx.rock || captFx.cut ? '#FFD3C6' : '#B9FFC8');
  }
  function myShip() { return ships[myPid] || null; }
  function frame() {
    if(closed)return;
    requestAnimationFrame(frame);
    var now = Date.now();
    var dt = lastFrame ? Math.min(120, now - lastFrame) : 16;
    lastFrame = now;
    var playing = st.phase === 'play';
    if (playing) stepRope(dt, now);
    ctx.clearRect(0, 0, STAGE_W, STAGE_H);
    if (img.bg) ctx.drawImage(img.bg, 0, 0, STAGE_W, STAGE_H);
    if (playing && hitFx && now - hitFx < 320) {
      // 断绳那一下：整块画面往旁边抖两下（幅度按剩余时间衰减，最大 4 像素）
      var w = (1 - (now - hitFx) / 320) * 4;
      ctx.save(); ctx.translate(Math.sin(now / 26) * w, Math.cos(now / 19) * w * .6);
    }
    for (var eid in elems) drawElem(elems[eid], now);
    for (var mid in meteors) drawMeteor(meteors[mid], now);
    if (playing) {
      for (var sid in ships) {
        if (sid === myPid) continue;
        drawOtherLasso(ships[sid], now);
      }
      for (var s2 in ships) drawShip(ships[s2], now, s2 === myPid);
      // 自己这根：摆着的扇形 → 绳子 → 绳头吊着的东西 → 套环
      var n = myNose(), me2 = ships[myPid] || {};
      if (myState === 'idle' && !(me2.down)) drawSwingArc(n, now);
      var taut = myState === 'reel' || myState === 'cast';
      drawRope(n, rope, now, taut);
      drawCarry(me2, rope, now);
      drawLoop(rope, now, myState === 'reel' ? (srv.prog | 0) : 0,
        me2.carry === 2 ? kindTint(me2.carryLabel) : '', taut, carrySec);
      drawHud(now);
      drawFx(now);
      if (fb) {
        fb.classList.toggle('dim', myState !== 'idle' || !!me2.down);
        fb.classList.toggle('can', myState === 'idle' && !me2.down);
      }
    }
    if (playing && hitFx && now - hitFx < 320) ctx.restore();
    if (hintUntil && now > hintUntil) { hintUntil = 0; $('hint').classList.remove('on'); }
  }

  // ---------- 等待间那块小画布：把「自己摆 → 按下去 → 挂住 → 拖回来」动一遍 ----------
  function demo() {
    var c = $('lobDemo'); if (!c || !c.getContext) return;
    var g = c.getContext('2d'), W = c.width, H = c.height;
    var la = LS, t0 = Date.now();
    var PERIOD = 5.6;                     // 一整圈演示：摆 1.9 秒 → 甩 → 拖 → 到手
    (function tick() {
      if(closed)return;
      requestAnimationFrame(tick);
      if (document.hidden) return;
      var s = (Date.now() - t0) / 1000, k = s % PERIOD;
      g.clearRect(0, 0, W, H);
      g.fillStyle = '#0B0D12'; g.fillRect(0, 0, W, H);
      g.strokeStyle = 'rgba(255,255,255,.10)'; g.lineWidth = 1;
      for (var i = 1; i < 4; i++) { g.beginPath(); g.moveTo(0, H * i / 4); g.lineTo(W, H * i / 4); g.stroke(); }
      var pivot = { x: W / 2, y: H - 10 };
      var lim = 62 * Math.PI / 180, rest = 34;
      // ① 摆：三角波，和场上那根指针同一个算法
      var ang = 0, len = rest, ph = 0, goods = null;
      if (k < 1.9) {
        var t = k / 1.9 * 2 - 1;                       // -1..1..-1 的一个来回
        ang = Math.asin(Math.max(-1, Math.min(1, t * 1.6))) * 0.9;
        ph = 0;
      } else if (k < 2.5) {                            // ② 放线
        ph = 1; ang = 0.42; len = rest + (k - 1.9) / 0.6 * 62;
      } else if (k < 4.3) {                            // ③ 挂住货往回拖（同一个先快后慢）
        ph = 2; ang = 0.42;
        var kk = (k - 2.5) / 1.8;
        len = (rest + 62) + (rest - (rest + 62)) * (1 - Math.pow(1 - kk, 2));
        goods = 'fengmi';
      } else { ph = 3; ang = 0; }                      // ④ 到手那一下
      // 树枝上那几颗元素（只当背景，看得出「有的能套」）
      var dots = [[W * .2, H * .3, '#7FC4F5'], [W * .34, H * .55, '#FFD96B'], [W * .78, H * .34, '#FF9A5A']];
      for (var j = 0; j < dots.length; j++) {
        g.fillStyle = dots[j][2]; g.globalAlpha = .5 + .3 * Math.sin(s * 2 + j);
        g.beginPath(); g.arc(dots[j][0], dots[j][1], 5, 0, 6.2832); g.fill();
      }
      g.globalAlpha = 1;
      // 摆的扇形（和场上同一句说明：看得出它扫过哪一片）
      if (ph === 0) {
        g.strokeStyle = 'rgba(255,230,109,.35)'; g.lineWidth = 1.2;
        g.beginPath(); g.arc(pivot.x, pivot.y, rest, -1.5708 - lim, -1.5708 + lim); g.stroke();
      }
      var hx = pivot.x + Math.sin(ang) * len, hy = pivot.y - Math.cos(ang) * len;
      g.strokeStyle = ph >= 1 && ph <= 2 ? '#F0D9A8' : '#C9A96A'; g.lineWidth = 2;
      g.beginPath(); g.moveTo(pivot.x, pivot.y); g.lineTo(hx, hy); g.stroke();
      // 绳头：环（挂住之后往里收）+ 拖着的那颗
      if (goods && img[goods]) {
        g.globalAlpha = .9; if (img[goods]) g.drawImage(img[goods], hx - 8, hy + 2, 16, 16); g.globalAlpha = 1;
      }
      var pr = ph === 2 ? Math.min(1, (k - 2.5) / 1.8) : 0;
      g.strokeStyle = pr ? '#B9FFC8' : '#E8CE96'; g.lineWidth = 2.4;
      g.beginPath(); g.ellipse(hx, hy, 11 * (1 - pr * .34), 7 * (1 - pr * .34), 0, 0, 6.2832); g.stroke();
      if (pr) {
        g.strokeStyle = '#7BE0A0'; g.lineWidth = 2.6;
        g.beginPath(); g.arc(hx, hy, 15, -1.5708, -1.5708 + 6.2832 * pr); g.stroke();
      }
      if (ph === 3) {
        g.fillStyle = '#B9FFC8'; g.font = '700 12px "Microsoft YaHei", sans-serif'; g.textAlign = 'center';
        g.fillText('到手 +1', pivot.x, pivot.y - 46);
      }
      // 右下角那颗「开炮」：摆的时候闪一下，提示这就是唯一那一下
      if (ph === 0) {
        var pulse = 0.55 + 0.45 * Math.sin(s * 5);
        g.globalAlpha = pulse; g.fillStyle = '#E24B32';
        g.beginPath(); g.arc(W - 24, H - 24, 10, 0, 6.2832); g.fill();
        g.globalAlpha = 1;
        g.strokeStyle = 'rgba(255,255,255,.7)'; g.lineWidth = 1.4;
        g.beginPath(); g.arc(W - 24, H - 24, 10, 0, 6.2832); g.stroke();
      }
      if (img.ship) g.drawImage(img.ship, pivot.x - 22, pivot.y - 18, 44, 30);
      g.fillStyle = '#FFE66D'; g.font = '700 10px "Microsoft YaHei", sans-serif'; g.textAlign = 'center';
      g.fillText(ph === 0 ? '绳子自己左右摆 · 挑时机'
        : ph === 1 ? '按下开炮 / 空格：沿这个方向甩出去'
          : ph === 2 ? '挂住的往回拖 · 越沉越慢' : '只有拖回船头那一下才算捕到', W / 2, 12);
    })();
  }

  function start() {
    if (closed || start.done) return;
    start.done = true;
    frame();
    demo();
    // 页面被冻住时 requestAnimationFrame 一次都不来（切后台、某些壳子里的 iframe）。
    // 大世界那条特效画布踩过同一个坑：只挂 rAF，用户那边就是「完全看不到」。这里补一条心跳。
    // A single requestAnimationFrame clock prevents duplicated render loops.
    boot();
  }
  function byebye() {
    if(closed)return;closed=true;lifecycle++;clearTimeout(pollTimer);controller?.abort();
    // Cookie authenticates this bounded keepalive action. No client account or totals.
    if(owner&&roomId&&(!parentOwner()||parentOwner()===owner))fetch('/api/bhcatch/action',{method:'POST',credentials:'same-origin',keepalive:true,headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'leave',version:'local-bhcatch-v1',requestId:uuid(),contextToken:contextToken,roomId:roomId})}).catch(function(){});
  }
  window.BoxBhcatch={close:byebye};
  window.addEventListener('pagehide',byebye);
  window.addEventListener('beforeunload',byebye);
  window.addEventListener('message',function(e){if(e.origin===location.origin&&e.source===parent&&e.data?.type==='bhcatch-state')ask();});

  // 一张图都没回来也得把等待间撑起来，别让整屏是黑的
  setTimeout(function () { start(); }, 1500);
})();
