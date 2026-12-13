/* 多人足球客户端 —— 只画服务端推来的球况，操作全发回去，本地不算物理。
   操作：点地面走过去，鼠标指方向，空格起脚；触屏左半屏摇杆跑，右半屏拖拽瞄准、松脚射门。
   物理是服务端那块 900×540 的矩形，画面把它投影到原版湿地背景里的梯形草坪上（近大远小）。 */
(function () {
  'use strict';

  var STAGE_W = 1024, STAGE_H = 630;
  var PW = 900, PH = 540;                        // 球场物理尺寸，和服务端一致
  var GRIDX = PW / 40;
  var GOAL_W = 50, GOAL_H = 100, XGAP = GRIDX + GOAL_W;
  var PR = 13, BALL_R = 12, CELL = 48;   // 只管画多大，碰撞半径仍以服务端 F.playerR / F.ballR 为准
  var DPR = 2;
  // 梯形草坪四个角（舞台坐标）。原图 910×560 与舞台 1024×630 差 1.125 倍，
  // 这几个数是 delete/sc_pitch_bake.py 那张底图上按白色边线量出来再乘 1.125 得到的。
  var TOP_Y = 253.1, BOT_Y = 605.3;
  var TL_X = 151.0, TR_X = 874.8, BL_X = 31.1, BR_X = 1012.6;
  var BOT_W = BR_X - BL_X;      // 近边宽度：一个物理单位 ≈ 1.09 屏幕像素
  var K_SCALE = 0.98;           // 人物整体大小（1.0 = 严格照地面横向比例）
  // 贴图：4 行 = 左/右/下/上，每行前几格是走路帧（前两行有 5 格，后两行 3 格）
  var ROWS = [5, 5, 3, 3];
  var TEAM_COLOR = { A: '#4FA3E3', B: '#F0709C' };
  var isTouch = ('ontouchstart' in window) || navigator.maxTouchPoints > 0;

  var $ = function (id) { return document.getElementById(id); };
  var stage = $('stage'), view = $('view'), ctx = view.getContext('2d');
  view.width = STAGE_W * DPR; view.height = STAGE_H * DPR;
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  ctx.imageSmoothingEnabled = true;

  // ---------- 自适应缩放 ----------
  function fit() {
    var vw = window.innerWidth, vh = window.innerHeight;
    var k = Math.min(vw / STAGE_W, vh / STAGE_H);
    stage.style.transform = 'scale(' + k + ')';
    stage.style.left = Math.max(0, (vw - STAGE_W * k) / 2) + 'px';
    stage.style.top = Math.max(0, (vh - STAGE_H * k) / 2) + 'px';
  }
  window.addEventListener('resize', fit);
  fit();

  // ---------- 身份：和大世界共用 localStorage ----------
  var qs = new URLSearchParams(location.search);
  function fromUrl(key) { return qs.get('direct') === '1' ? (qs.get(key) || '') : ''; }
  var localProfile = JSON.parse(localStorage.getItem('box-world-profile') || '{}');
  var me = {
    account: localProfile.account || localStorage.getItem('account') || '',
    token: fromUrl('token') || localStorage.getItem('loginToken') || '',
    uid: fromUrl('uid') || String(Date.parse(new Date())),
    name: localProfile.name || localStorage.getItem('username') || '小盒子',
    skin: fromUrl('skin') || localStorage.getItem('skin') || '#FFBF0C',
  };
  var host = localStorage.getItem('bucketLink') || location.host || '127.0.0.1:20000';
  var origin = location.protocol === 'http:' || location.protocol === 'https:'
    ? location.origin : 'http://' + host;

  function worldUid() {
    try {
      var el = window.parent.document.querySelector('.uid');
      var t = el ? String(el.textContent || '').replace(/\D/g, '') : '';
      return /^\d{4,13}$/.test(t) ? t : '';
    } catch (e) { return ''; }
  }

  // ---------- 贴图 ----------
  var sheet = { A: null, B: null }, ballImg = null, bgImg = null;
  var ready = false, pending = 0;
  function want(src, key, team) {
    pending++;
    var im = new Image();
    im.onload = function () {
      if (key === 'ball') ballImg = im;
      else if (key === 'bg') bgImg = im;
      else sheet[team] = im;
      if (--pending === 0) ready = true;
    };
    im.onerror = function () { if (--pending === 0) ready = true; toast('贴图没加载全，画面只能画圈圈'); };
    im.src = src;
  }
  want('assets/player-blue.png', 'sheet', 'A');
  want('assets/player-red.png', 'sheet', 'B');
  want('assets/football.png', 'ball');
  want('assets/pitch-wetland.png', 'bg');

  // ---------- 透视投影：物理矩形 ⇄ 梯形草坪 ----------
  // 横向按所在深度的门幅插值，纵向线性插值（原图画得本来就不严格按灭点，硬套灭点反而对不上边线）
  function proj(x, y) {
    var v = Math.max(0, Math.min(1, y / PH));
    var lx = TL_X + (BL_X - TL_X) * v, rx = TR_X + (BR_X - TR_X) * v;
    return { x: lx + (rx - lx) * (x / PW), y: TOP_Y + (BOT_Y - TOP_Y) * v, k: (rx - lx) / BOT_W };
  }
  function unproj(sx, sy) {
    var v = Math.max(0, Math.min(1, (sy - TOP_Y) / (BOT_Y - TOP_Y)));
    var lx = TL_X + (BL_X - TL_X) * v, rx = TR_X + (BR_X - TR_X) * v;
    var u = (sx - lx) / ((rx - lx) || 1);
    return { x: Math.max(0, Math.min(PW, u * PW)), y: v * PH };
  }

  // ---------- 弹簧脚：直接复用大世界的走路素材（8 方向 × 17 帧横雪碧图） ----------
  // 下面这张表由 delete/sc_spring_table.py 从 legacy/css/wear.css 末尾那段自动生成块里抽出来，
  // w/h = 一格 CSS 尺寸，ax/ay = 地面阴影在格内的锚点，idle = 待机帧，frames = 17 帧的播放序，bob = 盒身逐帧起伏。
  var SPRING = [{"w":31,"h":39,"ax":14,"ay":37,"idle":13,"frames":[13,14,15,16,0,1,2,3,4,5,6,7,8,9,10,11,12],"bob":[[0.0,4.0],[-0.6,4.0],[-0.6,4.0],[-0.6,4.0],[0.6,0.0],[-0.6,-7.0],[-0.6,-6.0],[-0.3,-16.0],[1.5,-17.0],[1.5,-17.0],[3.1,-18.0],[3.1,-18.0],[6.3,-17.0],[6.9,-18.0],[0.6,-2.0],[-0.6,2.0],[0.0,2.0]]},{"w":35,"h":36,"ax":21,"ay":34,"idle":15,"frames":[15,16,0,1,2,3,4,5,6,7,8,9,10,11,12,13,14],"bob":[[0.0,6.0],[-0.4,6.0],[0.3,1.0],[-3.9,-5.0],[-3.3,-4.0],[-1.2,-14.0],[-0.6,-14.0],[-0.6,-14.0],[-0.3,-14.0],[-0.9,-15.0],[-0.6,-10.0],[0.0,-10.0],[-0.9,-2.0],[-0.9,3.0],[-0.9,3.0],[0.0,4.0],[0.6,4.0]]},{"w":29,"h":39,"ax":16,"ay":37,"idle":11,"frames":[11,12,13,14,15,16,0,1,2,3,4,5,6,7,8,9,10],"bob":[[0.0,5.0],[0.0,5.0],[-0.3,4.0],[-0.9,4.0],[-0.9,4.0],[-0.9,3.0],[0.9,-1.0],[-1.2,-9.0],[-0.6,-8.0],[0.0,-17.0],[0.9,-15.0],[0.9,-14.0],[2.1,-17.0],[2.1,-18.0],[3.9,-13.0],[3.3,-14.0],[-0.3,1.0]]},{"w":25,"h":34,"ax":12,"ay":32,"idle":13,"frames":[13,14,15,16,0,1,2,3,4,5,6,7,8,9,10,11,12],"bob":[[0.0,4.0],[-0.3,4.0],[-0.6,4.0],[-0.6,4.0],[-0.6,0.0],[-0.3,-2.0],[-0.3,-1.0],[-0.6,-10.0],[-0.6,-11.0],[-0.6,-11.0],[-0.3,-12.0],[-0.3,-13.0],[-0.3,-10.0],[-0.3,-11.0],[-0.6,-3.0],[-0.3,0.0],[0.3,0.0]]},{"w":28,"h":40,"ax":13,"ay":38,"idle":11,"frames":[11,12,13,14,15,16,0,1,2,3,4,5,6,7,8,9,10],"bob":[[0.0,3.0],[0.0,3.0],[-0.3,3.0],[-0.3,3.0],[-0.3,3.0],[0.0,2.0],[-2.1,1.0],[0.3,-9.0],[0.3,-8.0],[-0.6,-17.0],[-1.8,-15.0],[-1.8,-15.0],[-2.7,-18.0],[-2.7,-19.0],[-4.8,-14.0],[-4.8,-14.0],[-0.6,0.0]]},{"w":34,"h":35,"ax":13,"ay":33,"idle":15,"frames":[15,16,0,1,2,3,4,5,6,7,8,9,10,11,12,13,14],"bob":[[0.0,6.0],[0.3,6.0],[0.0,1.0],[4.2,-4.0],[4.2,-4.0],[2.1,-14.0],[1.8,-14.0],[1.8,-13.0],[1.5,-13.0],[1.5,-14.0],[-0.3,-9.0],[-0.3,-10.0],[1.2,-3.0],[0.9,3.0],[0.9,3.0],[0.6,3.0],[0.6,3.0]]},{"w":31,"h":40,"ax":16,"ay":38,"idle":13,"frames":[13,14,15,16,0,1,2,3,4,5,6,7,8,9,10,11,12],"bob":[[0.0,4.0],[0.6,4.0],[0.6,4.0],[0.6,4.0],[-1.2,1.0],[0.3,-7.0],[0.3,-6.0],[0.3,-16.0],[-1.8,-17.0],[-1.8,-17.0],[-3.7,-18.0],[-4.3,-19.0],[-6.9,-18.0],[-6.3,-18.0],[-0.6,-2.0],[0.3,2.0],[-0.3,2.0]]},{"w":23,"h":45,"ax":11,"ay":43,"idle":13,"frames":[13,14,15,16,0,1,2,3,4,5,6,7,8,9,10,11,12],"bob":[[0.0,1.0],[0.0,1.0],[0.0,1.0],[0.0,1.0],[0.3,-1.0],[0.3,-12.0],[0.3,-11.0],[0.0,-24.0],[0.3,-24.0],[0.3,-23.0],[0.0,-22.0],[0.0,-24.0],[0.3,-19.0],[0.3,-19.0],[0.0,-5.0],[0.3,0.0],[0.3,0.0]]}];
  var FOOT_S = 0.95;      // 弹簧格相对 CSS 尺寸的缩放（盒身 48px，大世界 53px）
  var FOOT_G = 18;        // 阴影锚点相对球员逻辑中心的下移量
  var BOB_DAMP = 0.6;       // 盒身逐帧起伏的幅度：贴图自带走路帧，压一点免得晃过头
  var WALK_CYCLE_MS = 680;   // 走路一整圈多久 —— 和大世界 wear.css 那条 springStep .68s 同一个数
  var foot = [null, null, null, null, null, null, null, null];
  for (var fi = 0; fi < 8; fi++) {
    (function (i) {
      var im = new Image();
      im.onload = function () { foot[i] = im; };
      im.src = '/legacy/assets/avatar/foot-walk/w' + i + '.png';
    })(fi);
  }
  // 速度向量 → 大世界 orientList 下标（0↗ 1→ 2↘ 3↓ 4↙ 5← 6↖ 7↑）
  function dirOf(vx, vy, last) {
    if (Math.hypot(vx, vy) < 0.35) return last;    // 走得比这还慢时方向纯属噪声，翻脚就是抽筋
    var a = Math.atan2(vy, vx);
    // 正好站在两格的界线上时，一点点抖动就在两块脚图之间来回弹；
    // 非得转出原来那格半步再多（12° 左右）才认换方向。
    if (last >= 0) {
      var d = a - (last - 1) * (Math.PI / 4);
      while (d > Math.PI) d -= Math.PI * 2;
      while (d < -Math.PI) d += Math.PI * 2;
      if (Math.abs(d) < Math.PI / 8 + 0.2) return last;
    }
    var oct = Math.round(a / (Math.PI / 4));
    return ((oct + 1) % 8 + 8) % 8;
  }

  // ---------- 声音 ----------
  var snd = { kick: new Audio('assets/kick.mp3'), goal: new Audio('assets/goal-cheer.mp3') };
  snd.kick.volume = 0.5; snd.goal.volume = 0.35;
  function play(which) {
    var a = snd[which]; if (!a) return;
    try { a.currentTime = 0; var p = a.play(); if (p && p.catch) p.catch(function () { }); } catch (e) { }
  }
  var unlocked = false;
  function unlock() {
    if (unlocked) return; unlocked = true;
    for (const k in snd) { try { snd[k].play().then(function () { this.pause(); this.currentTime = 0; }.bind(snd[k]), function () { }); } catch (e) { } }
  }

  // ---------- 连线 ----------
  var sock = null, pid = '', coinRule = { goal: 20, win: 50, lose: 15, draw: 25 };
  var myNum = '';                     // 现在站在哪座球场；'' = 还没进场，只在站台翻列表
  // 邀请地址里带的 ?room=NNNN：填进写字板那格，有登录票据就直接撞进去
  var wantNum = /^\d{4}$/.test(String(qs.get('room') || '')) ? String(qs.get('room')) : '';
  function roomless() { return !myNum; }
  function idPayload(extra) {
    var o = { account: me.account, token: me.token, uid: me.uid, wu: worldUid(), name: me.name, skin: me.skin };
    for (var k in extra) if (extra.hasOwnProperty(k)) o[k] = extra[k];
    return o;
  }
  function boot() {
    var s = document.createElement('script');
    s.src = 'local-socket.js';
    s.onload = function () {
      sock = io(origin, { transports: ['websocket', 'polling'], reconnection: true });
      sock.on('connect', function () {
        // 3 期起一连上不再算进场：服务端要先看到一个房号（自己的或别人给的）。
        // 断线重连要回到原来那座，所以手里没号时才拿地址参数里那个去撞，而且只撞一次。
        if (myNum) enterRoom(myNum);
        else if (wantNum && me.token) { var rn = wantNum; wantNum = ''; enterRoom(rn); }
        else askRooms();
        standRefresh();
      });
      sock.on('disconnect', function () { toast('和球场断了，正在重连…'); standRefresh(); });
      sock.on('sc:hello', function (d) {
        pid = d.pid; myNum = String((d && d.num) || ''); coinRule = d.coin || coinRule;
        hintFor(true);
        askRooms();          // 一进场地就让服务端把房号报回来，写字板不用等人去点页签
      });
      sock.on('sc:rejected', function (d) {
        outToStand(d && d.reason ? d.reason : '进不去球场');
      });
      sock.on('sc:err', function (d) {         // 没这个号 / 锁着 / 满了 / 被请出去过
        toast(d && d.reason ? d.reason : '进不去这座球场');
        askRooms();
      });
      sock.on('sc:closed', function (d) {
        outToStand((d && d.room ? d.room + ' 号球场' : '这座球场') + '散伙了');
      });
      sock.on('sc:booted', function (d) {
        if (!d) return;
        if (d.ok === false) return toast(d.reason || '请不动');
        if (d.out) return outToStand((d.by || '房主') + ' 把你请出了 ' + (d.room || '') + ' 号球场');
        return toast((d.ai ? '撤了 AI ' : '请走了 ') + (d.name || ''));
      });
      sock.on('sc:locked', function (d) {
        if (!d) return;
        if (d.ok === false) return toast(d.reason || '锁不了');
        toast(d.on ? '门已反锁：报房号也进不来' : '门已打开：报房号就能进');
      });
      sock.on('sc:state', applyState);
      sock.on('sc:roomList', function (d) {
        rooms = (d && d.rooms) || null; listMax = (d && d.max) || 6;
        renderBoard();
        if (roomless()) renderHint();
      });
      sock.on('sc:tick', onTick);
      sock.on('sc:count', onCount);
      sock.on('sc:soon', function (d) { banner('准备', d && d.why ? d.why : '人到齐了', 1200); });
      sock.on('sc:kick', function () { play('kick'); });
      sock.on('sc:goal', onGoal);
      sock.on('sc:over', onOver);
    };
    s.onerror = function () { toast('连不上服务器（socket.io 没加载到）'); };
    document.body.appendChild(s);
  }

  // ---------- 状态 ----------
  var st = { phase: 'lobby', num: '', scoreA: 0, scoreB: 0, players: [], owner: '', bots: 0, left: 0, locked: false };
  function applyState(d) {
    if (!d) return;
    st = d;
    myNum = String(d.num || myNum);
    var lobby = d.phase === 'lobby';
    var mine = me_row();
    $('scoreA').textContent = d.scoreA;
    $('scoreB').textContent = d.scoreB;
    renderRoster($('rosterA'), 'A');
    renderRoster($('rosterB'), 'B');
    stage.classList.toggle('lobby', lobby);
    $('lob').classList.toggle('on', lobby);
    if (lobby) {
      renderSeats();
      renderTabs();
      renderBoard();
      renderHint();
      $('clock').textContent = fmt(d.matchSec || 180);
      var readyBtn = $('readyBtn');
      readyBtn.classList.toggle('on', !!(mine && mine.ready));
      readyBtn.querySelector('em').textContent = mine && mine.ready ? '已准备，等其他人' : '';
    }
    if (d.phase !== 'over') $('result').classList.remove('on');
    hintFor(!lobby);
  }
  // 站台：一座球场都没进，只看列表。服务端这时候不会推 sc:state，画面得自己摆。
  function showStand() {
    st = { phase: 'lobby', num: '', scoreA: 0, scoreB: 0, players: [], owner: '', bots: 0, left: 0, locked: false };
    cur = null; prev = null;
    $('scoreA').textContent = '0';
    $('scoreB').textContent = '0';
    $('clock').textContent = '--:--';
    renderRoster($('rosterA'), 'A');
    renderRoster($('rosterB'), 'B');
    stage.classList.add('lobby');
    $('lob').classList.add('on');
    $('result').classList.remove('on');
    $('banner').classList.remove('on');
    var readyBtn = $('readyBtn');
    readyBtn.classList.remove('on');
    readyBtn.querySelector('em').textContent = '';
    renderSeats();
    renderTabs();
    renderBoard();
    renderHint();
    hintFor(false);
  }
  // 被散伙 / 被请出去 / 没有票据：都退回站台
  function outToStand(msg) {
    myNum = ''; pid = '';
    toast(msg);
    showStand();
    askRooms();
  }
  // 站台上没有 sc:state 推下来，连线状态一变（连上/断开/列表到了）就得自己重画那两句提示
  function standRefresh() {
    if (!roomless()) return;
    renderHint();
    renderBoard();
  }
  function me_row() { return (st.players || []).filter(function (p) { return p.uid === pid; })[0] || null; }
  function renderRoster(box, team) {
    box.innerHTML = '';
    (st.players || []).forEach(function (p) {
      if (p.team !== team) return;
      var row = document.createElement('div');
      if (p.ai) row.className = 'ai';
      if (p.uid === pid) row.className = 'me';
      var dot = document.createElement('span'); dot.className = 'dot';
      var nm = document.createElement('span'); nm.textContent = p.name;   // textContent：昵称绝不进 HTML
      var tail = document.createElement('em');
      tail.textContent = (p.owner ? ' 房' : '') + (p.goals ? ' ×' + p.goals : '') + (p.waiting ? ' 场边' : '');
      row.appendChild(dot); row.appendChild(nm); row.appendChild(tail);
      box.appendChild(row);
    });
  }

  // ---------- 开始界面：座位 / 页签 / 写字板 / 电视 ----------
  // 六个挂网座位（舞台坐标，从参考图量来）。左三蓝队右三粉队，顺序和底图里那六张卡一一对上。
  var SEATS = [
    { x: 158.6, y: 318.4, team: 'A' },   // 左·外侧
    { x: 316.1, y: 262.1, team: 'A' },   // 左·上
    { x: 297.0, y: 402.8, team: 'A' },   // 左·下
    { x: 616.5, y: 264.4, team: 'B' },   // 右·上
    { x: 636.8, y: 405.0, team: 'B' },   // 右·下
    { x: 769.5, y: 320.6, team: 'B' },   // 右·外侧
  ];
  var boardTab = 'lobby';                // 写字板现在显示：站台（房间列表）还是场地（名单）
  var rooms = null;                      // 服务端 sc:roomList 给的球场名条（3 期起同时有好几座）
  var listMax = 6;                       // 一座球场坐得下几个真人，列表那串 3/6 用它

  function mk(tag, cls, text) {
    var el = document.createElement(tag);
    if (cls) el.className = cls;
    if (text !== undefined) el.textContent = text;   // 昵称一律走 textContent，绝不拼进 HTML
    return el;
  }
  function seatPlayer(i) {
    var team = SEATS[i].team, n = 0;
    for (var k = 0; k < (st.players || []).length; k++) {
      var p = st.players[k];
      if (p.team !== team || p.waiting) continue;
      if (n === i % 3) return p;
      n++;
    }
    return null;
  }
  function topScorer() {
    var best = null;
    (st.players || []).forEach(function (p) { if ((p.goals | 0) > 0 && (!best || p.goals > best.goals)) best = p; });
    return best;
  }
  function renderSeats() {
    var box = $('seats');
    box.innerHTML = '';
    var mine = me_row();
    var owner = !!(mine && mine.owner);
    var top = topScorer();
    SEATS.forEach(function (s, i) {
      var p = seatPlayer(i);
      var el = mk('div', 'seat ' + s.team
        + (p && p.uid === pid ? ' me' : '')
        + (p && p.ai ? ' ai' : '')
        + (p && p.ready ? ' rdy' : ''));
      el.style.left = s.x + 'px'; el.style.top = s.y + 'px';
      el.setAttribute('data-i', i);
      el.appendChild(mk('img', 'card'));
      el.querySelector('.card').src = p ? 'assets/lobby/seat-busy.png' : 'assets/lobby/seat-card.png';
      if (p) {
        var ava = mk('div', 'ava');
        ava.style.backgroundPosition = '0% 66.67%';      // 雪碧图第 2 行第 0 格 = 正面站着
        el.appendChild(ava);
      }
      var bar = mk('img', 'bar');
      bar.src = s.team === 'A' ? 'assets/lobby/bar-blue.png' : 'assets/lobby/bar-red.png';
      el.appendChild(bar);
      el.appendChild(mk('div', 'nm', p ? p.name + (p.owner ? ' 房' : '') + (p.ai ? ' AI' : '') : (owner ? '+ AI' : '')));
      // 房主点别人座位右上角那个红叉 = 把这位请出去（AI 走撤帮手那条路，不挂叉）
      if (p && !p.ai && !p.owner && owner && p.uid !== pid) el.appendChild(mk('div', 'kick', '×'));
      if (p && top && p.uid === top.uid) el.appendChild(mk('div', 'mvp'));
      box.appendChild(el);
    });
  }
  function renderTabs() {
    // 站台那个红字写自己那座的房号（报给好友用）。没进场就空着：那个位置写球场数量会看成「几个人」
    $('tabLobby').querySelector('b').textContent = st.num || '';
    $('tabField').querySelector('b').textContent = (st.players || []).filter(function (p) { return !p.waiting; }).length;
    $('tabLobby').classList.toggle('on', boardTab === 'lobby');
    $('tabField').classList.toggle('on', boardTab === 'field');
    $('board').classList.toggle('on', boardTab !== '');
  }
  function renderBoard() {
    var box = $('boardRows');
    box.innerHTML = '';
    var rows = [];
    if (boardTab === 'field') {
      (st.players || []).forEach(function (p) {
        if (p.waiting) return;
        rows.push({ nm: (p.team === 'A' ? '蓝 ' : '粉 ') + p.name + (p.ai ? ' AI' : '') + (p.tag ? '（' + p.tag + '）' : ''), pill: false });
      });
    } else if (rooms && rooms.length) {
      rooms.forEach(function (r) {
        rows.push({
          nm: r.num + '号 ' + (r.humans | 0) + '/' + (r.max || listMax)
            + (r.locked ? ' 锁' : '') + (r.phase === 'lobby' ? '' : ' 踢'),
          pill: true, here: String(r.num) === String(st.num), num: r.num,
        });
      });
    } else {
      rows.push({ nm: roomless() ? '还没有球场，先建一座' : (st.num || '') + ' 号场地 ' + (st.players || []).length + ' 人', pill: false });
    }
    rows.slice(0, 7).forEach(function (r, i) {
      var row = mk('div', 'brow' + (r.here ? ' here' : '') + (r.pill ? '' : ' no'), null);
      row.style.top = (1 + i * 14.2) + 'px';
      row.appendChild(mk('span', 'nm', r.nm));
      if (r.num) row.setAttribute('data-num', r.num);
      row.appendChild(mk('span', 'pj'));
      box.appendChild(row);
    });
    // 底下那格：输号进去 + 房主的锁门钮
    var board = $('board');
    var mine = me_row();
    board.classList.toggle('owner', !!(mine && mine.owner));
    board.classList.toggle('locked', !!(st && st.locked));
    $('lockBtn').textContent = st && st.locked ? '开门' : '锁门';
    var inp = $('roomIn');
    if (document.activeElement !== inp) {
      if (st.num) inp.value = String(st.num);
      else if (!inp.value && wantNum) inp.value = wantNum;   // 地址里带来的号：等他自己点「进去」
    }
  }
  function renderHint() {
    var mine = me_row();
    var hs = (st.players || []).filter(function (p) { return !p.ai; });
    var wait = hs.filter(function (p) { return !p.ready; }).length;
    var t;
    if (roomless()) t = sock ? '点<b>中间的圆钮</b>自己建一座球场，或在右边<b>写字板</b>挑一座进去' : '正在连服务器…';
    else if (!pid) t = '正在进场…';
    else if (hs.length < 2) t = '就你一个？按下中间的<b>准备</b>，AI 会补成 3v3 陪你踢';
    else if (wait) t = '还差 <b>' + wait + '</b> 个小盒子没按准备';
    else t = '都准备好了，1.5 秒后开球';
    if (mine && mine.owner) t += '　·　点<b>空座位</b>拉个 AI，点<b>自己的座位</b>换到对面';
    $('lobHint').innerHTML = t;                 // 只有 <b>，昵称不进这里
  }

  // 电视：屏幕里那块矩形自己画一场小球赛，底图上那张静止的电视被它整个盖住
  var TV_W = 258, TV_H = 147;              // 和 soccer.css 里 #tv 的宽高一致
  var tvc = $('tv'), tvx = tvc.getContext('2d');
  tvc.width = TV_W * DPR; tvc.height = TV_H * DPR;
  tvx.setTransform(DPR, 0, 0, DPR, 0, 0);
  var tv = {
    ball: { x: TV_W / 2, y: TV_H / 2, vx: 1.6, vy: 1.1 },
    men: [{ team: 'A', x: TV_W * 0.23, y: TV_H * 0.37 }, { team: 'B', x: TV_W * 0.75, y: TV_H * 0.65 }],
  };
  function drawTV(now) {
    var W = TV_W, H = TV_H;
    tvx.fillStyle = '#5E9E3C'; tvx.fillRect(0, 0, W, H);
    tvx.fillStyle = '#69AC44';
    for (var i = 0; i < 6; i++) tvx.fillRect(0, i * 30, W, 15);
    tvx.strokeStyle = 'rgba(255,255,255,.6)'; tvx.lineWidth = 2;
    tvx.beginPath(); tvx.moveTo(W / 2, 0); tvx.lineTo(W / 2, H); tvx.stroke();
    tvx.beginPath(); tvx.arc(W / 2, H / 2, 24, 0, Math.PI * 2); tvx.stroke();

    var b = tv.ball;
    b.x += b.vx; b.y += b.vy;
    if (b.x < 12 || b.x > W - 12) { b.vx = -b.vx; b.x = Math.max(12, Math.min(W - 12, b.x)); }
    if (b.y < 12 || b.y > H - 12) { b.vy = -b.vy; b.y = Math.max(12, Math.min(H - 12, b.y)); }
    tv.men.forEach(function (m, k) {
      var dx = b.x - m.x, dy = b.y - m.y, d = Math.hypot(dx, dy) || 1;
      var sp = 0.9 + 0.25 * k;
      if (d > 16) { m.x += dx / d * sp; m.y += dy / d * sp; }
      else if (d > 1) {                     // 追上了就把球让出去，看着像两个人在倒脚
        b.vx = (m.x - b.x) / d * 2.4 + (Math.random() - 0.5);
        b.vy = (m.y - b.y) / d * 2.4 + (Math.random() - 0.5);
      }
      var im = sheet[m.team];
      var cw = 42;
      if (im) {
        var col = Math.floor(now / 150 + k * 2) % ROWS[2];
        tvx.drawImage(im, col * CELL, 2 * CELL, CELL, CELL, m.x - cw / 2, m.y - cw * 0.62, cw, cw);
      } else {
        tvx.fillStyle = TEAM_COLOR[m.team];
        tvx.beginPath(); tvx.arc(m.x, m.y, 12, 0, Math.PI * 2); tvx.fill();
      }
    });
    if (ballImg) tvx.drawImage(ballImg, b.x - 11, b.y - 11, 22, 22);
    else { tvx.fillStyle = '#fff'; tvx.beginPath(); tvx.arc(b.x, b.y, 10, 0, Math.PI * 2); tvx.fill(); }

    // 电视那层玻璃：四角压暗 + 扫描线
    var gr = tvx.createRadialGradient(W / 2, H / 2, H * 0.35, W / 2, H / 2, W * 0.72);
    gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(1, 'rgba(0,0,0,.42)');
    tvx.fillStyle = gr; tvx.fillRect(0, 0, W, H);
    tvx.fillStyle = 'rgba(255,255,255,.05)';
    for (var y = (now / 60 | 0) % 4; y < H; y += 4) tvx.fillRect(0, y, W, 1);
  }

  // ---------- 球况与插值 ----------
  var prev = null, cur = null, recvAt = 0, span = 40;
  var anim = {};                       // pid -> 走路相位（0~1 一整圈）
  var frameDt = 16;                    // 上一帧到这一帧隔了几毫秒，走路节拍用它推
  var lastNow = 0;
  var face = {};                       // pid -> 上一次朝向（停下时弹簧别把头扭回正面）
  var faceRow = {};                    // pid -> 上一次身子那一族（斜着走时别在横竖之间来回翻）
  function onTick(d) {
    if (!d || !d.p) return;
    if (cur) { prev = cur; span = Math.max(18, Math.min(140, d.t - prev.t)); }
    else prev = null;
    cur = d;
    recvAt = performance.now();
    st.left = d.left;
    // 只有开踢之后才走表：进球停顿那几秒表是停的，别把读秒显示成 0:0X
    if (st.phase === 'play') $('clock').textContent = fmt(d.left);
  }
  function fmt(s) {
    s = Math.max(0, s | 0);
    return Math.floor(s / 60) + ':' + ('0' + (s % 60)).slice(-2);
  }
  function rowOf(list, id) {
    if (!list) return null;
    for (var i = 0; i < list.length; i++) if (list[i][0] === id) return list[i];
    return null;
  }
  // 上一包 → 这一包之间线性插值，30Hz 的包在 60Hz 屏上才不会一卡一卡
  function lerp(id) {
    var a = rowOf(cur.p, id), b = prev && rowOf(prev.p, id);
    if (!a) return null;
    var u = Math.max(0, Math.min(1, (performance.now() - recvAt) / span));
    if (!b) return { x: a[1], y: a[2], vx: a[3], vy: a[4], theta: a[5], hasBall: a[6] };
    return {
      x: b[1] + (a[1] - b[1]) * u, y: b[2] + (a[2] - b[2]) * u,
      vx: a[3], vy: a[4], theta: a[5], hasBall: a[6],
    };
  }

  // 球也得跟人一起插值：30Hz 的球况直接画，球就在平滑走动的人肚子前一帧后一帧地蹦，
  // 一屋子 AI 抱着球倒手的时候，看着就是满屏抽搐。
  function ballNow() {
    var a = cur.b;
    if (!a) return null;
    var b = prev && prev.b;
    if (!b) return a;
    var u = Math.max(0, Math.min(1, (performance.now() - recvAt) / span));
    return [b[0] + (a[0] - b[0]) * u, b[1] + (a[1] - b[1]) * u, a[2], a[3]];
  }

  // ---------- 画面 ----------
  function drawPitch() {
    ctx.fillStyle = '#3D6C8B';
    ctx.fillRect(0, 0, STAGE_W, STAGE_H);
    if (bgImg) ctx.drawImage(bgImg, 0, 0, STAGE_W, STAGE_H);
    drawGoal('A');
    drawGoal('B');
  }

  // 球门挂在门线上（服务端 x = XGAP），中线两侧各一座，立起来画成有网的小门框
  function drawGoal(side) {
    var gx = side === 'A' ? XGAP : PW - XGAP;
    var a = proj(gx, PH / 2 - GOAL_H / 2), b = proj(gx, PH / 2 + GOAL_H / 2);
    var h = 46 * a.k;
    var x0 = Math.min(a.x, b.x), x1 = Math.max(a.x, b.x);
    var yTop = Math.min(a.y, b.y) - h, yBot = Math.max(a.y, b.y);
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.lineTo(b.x, b.y - h); ctx.lineTo(a.x, a.y - h);
    ctx.closePath();
    ctx.fillStyle = 'rgba(238,250,255,.22)';
    ctx.fill();
    ctx.clip();
    ctx.strokeStyle = 'rgba(255,255,255,.5)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (var yy = yTop; yy <= yBot; yy += 7) { ctx.moveTo(x0 - 2, yy); ctx.lineTo(x1 + 2, yy); }
    for (var xx = x0; xx <= x1; xx += 7) { ctx.moveTo(xx, yTop); ctx.lineTo(xx, yBot); }
    ctx.stroke();
    ctx.restore();
    // 门框：两根立柱 + 横梁
    ctx.strokeStyle = '#F4F8FA';
    ctx.lineWidth = Math.max(2.5, 4 * a.k);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(a.x, a.y); ctx.lineTo(a.x, a.y - h);
    ctx.moveTo(b.x, b.y); ctx.lineTo(b.x, b.y - h);
    ctx.moveTo(a.x, a.y - h); ctx.lineTo(b.x, b.y - h);
    ctx.stroke();
    ctx.lineCap = 'butt';
  }

  function drawBall(b) {
    var q = proj(b[0], b[1]);
    var x = q.x, y = q.y, R = BALL_R * q.k;
    spin += b[2] / 20 + Math.sign(b[2]) * Math.abs(b[3]) / 40;
    ctx.save();
    ctx.translate(x, y);
    ctx.fillStyle = 'rgba(0,0,0,.22)';
    ctx.beginPath(); ctx.ellipse(2, R * .5, R * .9, R * .5, 0, 0, Math.PI * 2); ctx.fill();
    ctx.rotate(spin);
    if (ballImg) ctx.drawImage(ballImg, -R, -R, R * 2, R * 2);
    else { ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(0, 0, R, 0, Math.PI * 2); ctx.fill(); }
    ctx.restore();
  }
  var spin = 0;

  function drawPlayer(p, info) {
    var q = proj(p.x, p.y);
    var x = q.x, y = q.y, S = q.k * K_SCALE;      // S = 这个深度上一个人该画多大
    ctx.globalAlpha = info.waiting ? .45 : 1;
    var team = info.team === 'A' ? 'A' : 'B';
    var sp = Math.hypot(p.vx, p.vy);
    // 和 dirOf 的噪声底线一致：速度比这还小基本是碰撞弹一下的抖动，
    // 拿它当「在走」就会看见脚一会儿迈一会儿收。
    var moving = sp > 0.3;
    var row = faceRow[p.uid];
    var vr = Math.abs(p.vx), vh = Math.abs(p.vy);
    // 斜着走时两个轴几乎一样大，一帧一样大地在「横着的身子」和「竖着的身子」之间换，
    // 那是最刺眼的翻脸；主轴优势不到 30% 就沿用上一帧的那一族。
    if (row === undefined || Math.abs(vr - vh) > 0.3 * Math.max(vr, vh, 0.1)) {
      if (vr >= vh) row = p.vx < -0.05 ? 0 : 1;
      else row = p.vy < 0 ? 3 : 2;
      faceRow[p.uid] = row;
    }
    var n = ROWS[row];
    // 走路相位按墙上时钟推（0~1 一整圈），不是按渲染帧：120Hz 屏上播两倍速、
    // 而且身子 5 帧 / 3 帧两族一圈时长不同，上下走的那一族会快得像抽风。
    // 一圈多长跟着速度缩：满速正好 0.68 秒一圈（大世界 wear.css 那个数），慢走更慢。
    var u = moving
      ? ((anim[p.uid] || 0) + frameDt / WALK_CYCLE_MS * (0.45 + 0.55 * Math.min(1, sp / 3))) % 1
      : 0;
    anim[p.uid] = u;
    var col = moving ? Math.floor(u * n) % n : 0;
    // 弹簧脚：线圈雪碧图钉在地面锚点上（格子里自带阴影），盒身按 wear.css 那条曲线上下起伏
    var dir = face[p.uid] = dirOf(p.vx, p.vy, face[p.uid] === undefined ? 3 : face[p.uid]);
    var S8 = SPRING[dir];
    var k = moving ? Math.floor(u * 17) % 17 : S8.idle;
    var bob = S8.bob[moving ? k : 0];
    var bx = bob[0] * BOB_DAMP * S, by = bob[1] * BOB_DAMP * S;
    var fm = foot[dir];
    var r = PR * S;
    ctx.strokeStyle = p.uid === pid ? '#7CFF5A' : (info.ai ? 'rgba(255,255,255,.45)' : TEAM_COLOR[team]);
    ctx.lineWidth = 2 * S;
    if (fm) {
      var dw = S8.w * FOOT_S * S, dh = S8.h * FOOT_S * S;
      ctx.drawImage(fm, S8.frames[k] * (fm.width / 17), 0, fm.width / 17, fm.height,
        x - dw * (S8.ax / S8.w), y + FOOT_G * S - dh * (S8.ay / S8.h), dw, dh);
    } else {
      ctx.fillStyle = 'rgba(0,0,0,.18)';
      ctx.beginPath(); ctx.ellipse(x, y + 3 * S, r + 2, r * .72, 0, 0, Math.PI * 2); ctx.fill();
    }
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.stroke();
    var cw = CELL * S;
    var im = sheet[team];
    if (im) ctx.drawImage(im, col * CELL, row * CELL, CELL, CELL, x - cw * 0.4 + bx, y - cw * 0.7 + by, cw, cw);
    else { ctx.fillStyle = TEAM_COLOR[team]; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill(); }
    // 名字
    ctx.font = 'bold ' + (13 * S).toFixed(1) + 'px "Microsoft YaHei", sans-serif';
    ctx.textAlign = 'center';
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(0,0,0,.5)';
    ctx.fillStyle = p.uid === pid ? '#D8FFB0' : '#fff';
    ctx.strokeText(info.name, x, y + r + 16 * S);
    ctx.fillText(info.name, x, y + r + 16 * S);
    if (p.hasBall) {
      ctx.fillStyle = '#FFE066';
      ctx.beginPath();
      ctx.moveTo(x, y - 34 * S); ctx.lineTo(x - 6 * S, y - 44 * S); ctx.lineTo(x + 6 * S, y - 44 * S);
      ctx.closePath(); ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function drawAim() {
    if (!cur || !pid) return;
    var p = lerp(pid);
    if (!p) return;
    var q = proj(p.x, p.y);
    var x = q.x, y = q.y;
    var t = aimTarget || (p.hasBall ? { x: x + Math.cos(p.theta) * 150, y: y + Math.sin(p.theta) * 150 } : null);
    if (!t) return;
    ctx.save();
    ctx.setLineDash([7, 7]);
    ctx.strokeStyle = 'rgba(255,224,102,.85)';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(t.x, t.y); ctx.stroke();
    ctx.setLineDash([]);
    ctx.beginPath(); ctx.arc(t.x, t.y, 9, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(t.x - 14, t.y); ctx.lineTo(t.x - 4, t.y);
    ctx.moveTo(t.x + 4, t.y); ctx.lineTo(t.x + 14, t.y);
    ctx.moveTo(t.x, t.y - 14); ctx.lineTo(t.x, t.y - 4);
    ctx.moveTo(t.x, t.y + 4); ctx.lineTo(t.x, t.y + 14); ctx.stroke();
    ctx.restore();
  }

  // 点地走的落点标记：走到之前一直在原地闪，别到点就消失
  function drawMark() {
    if (!moveTo) return;
    var q = proj(moveTo.x, moveTo.y);
    var t = ((performance.now() - markAt) % 900) / 900;
    var al = (0.85 - t * 0.55).toFixed(2);
    ctx.save();
    ctx.strokeStyle = 'rgba(124,255,90,' + al + ')';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(q.x, q.y, (7 + 16 * t) * q.k, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.arc(q.x, q.y, 3.5 * q.k, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(124,255,90,' + al + ')';
    ctx.fill();
    ctx.restore();
  }

  function drawStick() {
    if (!stick.on) return;
    ctx.save();
    ctx.strokeStyle = 'rgba(255,255,255,.5)';
    ctx.fillStyle = 'rgba(255,255,255,.16)';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(stick.ox, stick.oy, 52, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,.62)';
    ctx.beginPath(); ctx.arc(stick.ox + stick.dx * 40, stick.oy + stick.dy * 40, 24, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  function frame() {
    requestAnimationFrame(frame);
    var now = performance.now();
    frameDt = lastNow ? Math.max(4, Math.min(60, now - lastNow)) : 16;   // 切后台回来的那一巨帧掐掉
    lastNow = now;
    if (st.phase === 'lobby') { drawTV(now); return; }   // 开始界面整张盖住草坪，只留电视在动
    drawPitch();
    if (!cur) return;
    stepMove();
    drawMark();
    var bl = ballNow();
    if (bl) drawBall(bl);
    var list = [];
    for (var i = 0; i < cur.p.length; i++) {
      var info = (st.players || []).filter(function (q) { return q.uid === cur.p[i][0]; })[0];
      if (!info) continue;
      var p = lerp(cur.p[i][0]);
      if (p) list.push({ p: p, info: info });
    }
    list.sort(function (a, b) { return a.p.y - b.p.y; });
    for (var j = 0; j < list.length; j++) drawPlayer(list[j].p, list[j].info);
    drawAim();
    drawStick();
  }
  requestAnimationFrame(frame);

  // ---------- 横幅 / 提示 ----------
  var bannerTimer = null;
  function banner(big, small, ms) {
    var el = $('banner');
    el.textContent = big;
    var s = document.createElement('small');
    if (small) s.textContent = small;
    el.appendChild(s);
    el.classList.add('on');
    clearTimeout(bannerTimer);
    bannerTimer = setTimeout(function () { el.classList.remove('on'); }, ms || 1400);
  }
  var toastTimer = null;
  function toast(text) {
    var el = $('toast');
    el.textContent = text;
    el.classList.add('on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.remove('on'); }, 2600);
  }
  var countTimer = null;
  function onCount(d) {
    var ms = (d && d.ms) || 3000;
    var n = Math.ceil(ms / 1000);
    clearInterval(countTimer);
    (function step() {
      banner(n > 0 ? String(n) : '开球！', '', 1000);
      if (n-- <= 0) { clearInterval(countTimer); return; }
      countTimer = setTimeout(step, 1000);
    })();
  }
  function onGoal(d) {
    play('goal');
    if (!d) return;
    var who = d.by ? d.by.name : '场上的人';
    banner(d.own ? '乌龙球' : '进球！', who + ' 打进 ' + d.scoreA + ' : ' + d.scoreB, Math.min(3200, (d.ms || 3000) - 200));
  }
  function onOver(d) {
    clearInterval(countTimer);
    $('banner').classList.remove('on');
    if (!d) return;
    $('resultHead').textContent = '终场 ' + d.scoreA + ' : ' + d.scoreB +
      (d.win ? '　' + (d.win === 'A' ? '蓝队' : '粉队') + '胜' : '　平局');
    var box = $('resultRows');
    box.innerHTML = '';
    (d.rows || []).forEach(function (r) {
      var row = document.createElement('div');
      var n = document.createElement('span'); n.textContent = r.name + '（' + (r.team === 'A' ? '蓝' : '粉') + '）';
      var g = document.createElement('span'); g.className = 'goals'; g.textContent = r.goals ? '进 ' + r.goals + ' 球' : '';
      var c = document.createElement('span'); c.className = 'gain'; c.textContent = '练习积分';
      row.appendChild(n); row.appendChild(g); row.appendChild(c);
      box.appendChild(row);
    });
    $('resultTip').textContent = '本局为本地陪练，得分不兑换账号盒币';
    $('result').classList.add('on');
    // 盒币是服务端在进球和终场时直接进账的，这边的 rows 只带本局加了多少。
    // 结算完拿一次权威余额交给大世界的钱包，多出来的那笔就会弹「获得盒币」。
    try { if (window.parent && window.parent.heziCoin) window.parent.heziCoin.sync(); } catch (e) { }
  }
  function hintFor(playing) {
    var el = $('hint');
    if (!playing) { el.textContent = ''; return; }
    var kb = '<b>点击地面</b>跑过去　移动鼠标 = 瞄准　<b>空格</b> = 射门';
    var tc = '左半屏按住拖 = <b>跑动</b>　右半屏拖 = <b>瞄准</b>，松手 = <b>射门</b>';
    el.innerHTML = isTouch ? tc + '<br>' + kb : kb;
  }

  // ---------- 操作：点地走 + 鼠标朝向 + 空格起脚 ----------
  var moveTo = null, markAt = 0;
  function setMove(px, py) {
    moveTo = { x: px, y: py };
    markAt = performance.now();
  }
  // 每帧把自己朝落点推一格。服务端只吃一个方向向量，走没走到由这里判断。
  function stepMove() {
    if (!moveTo || !pid) return;
    var meRow = lerp(pid);
    if (!meRow) return;
    var dx = moveTo.x - meRow.x, dy = moveTo.y - meRow.y;
    var m = Math.hypot(dx, dy);
    if (m < 9) { moveTo = null; sendMove(0, 0, true); return; }
    // 快到落点就收着油门，而不是到了再松脚：松脚之后还要靠摩擦慢慢滑十几像素才停，
    // 点哪儿都滑过头，看着就是「发飘、不跟手」。服务端把这个向量当油门大小用。
    var brake = m < 34 ? m / 34 : 1;
    sendMove(dx / m * brake, dy / m * brake, false);
  }
  window.addEventListener('keydown', function (e) {
    if (e.code !== 'Space' && e.code !== 'Enter') return;
    // 正在写字板那格里输房号：空格和回车是打字，别当成起脚
    var tg = e.target;
    if (tg && (tg.tagName === 'INPUT' || tg.tagName === 'TEXTAREA')) return;
    e.preventDefault();
    if (e.repeat || !sock || !pid) return;
    unlock();
    if (aimTarget) kick(aimTarget.x, aimTarget.y);
    else if (sock) sock.emit('sc:kick', { power: 1 });   // 没动过鼠标就朝自己脸前的方向踢
  });
  window.addEventListener('blur', function () {
    moveTo = null; stick.on = false; sendMove(0, 0, true);
  });

  function toStage(cx, cy) {
    var r = view.getBoundingClientRect();
    return { x: (cx - r.left) / r.width * STAGE_W, y: (cy - r.top) / r.height * STAGE_H };
  }
  var lastMoveAt = 0, lastAimAt = 0;
  function sendMove(dx, dy, force) {
    if (!sock || !pid) return;
    var n = performance.now();
    if (!force && n - lastMoveAt < 36) return;
    lastMoveAt = n;
    sock.emit('sc:move', { dx: dx, dy: dy });
  }
  // 传进来的都是舞台坐标，进服务端的必须是物理坐标（那块矩形才是真球场）
  function sendAim(x, y, force) {
    if (!sock || !pid) return;
    var n = performance.now();
    if (!force && n - lastAimAt < 36) return;
    lastAimAt = n;
    var t = unproj(x, y);
    sock.emit('sc:aim', { x: t.x, y: t.y });
  }

  var stick = { on: false, id: -1, ox: 0, oy: 0, dx: 0, dy: 0 };
  var aimTarget = null, aimId = -1;
  function grab(id) { try { stage.setPointerCapture(id); } catch (e) { } }   // 合成事件/已松手时别抛

  stage.addEventListener('pointerdown', function (e) {
    unlock();
    if (!pid) return;
    if (e.target !== view && e.target !== stage) return;   // 点在面板/按钮上不算操作
    var s = toStage(e.clientX, e.clientY);
    if (e.pointerType === 'mouse') {
      // 点击 = 往那儿走；瞄准交给鼠标位置，点一下不会起脚
      aimTarget = s;
      sendAim(s.x, s.y, true);
      var t = unproj(s.x, s.y);
      setMove(t.x, t.y);
      return;
    }
    if (s.x < STAGE_W / 2 && stick.id < 0) {
      moveTo = null;
      stick.on = true; stick.id = e.pointerId;
      stick.ox = s.x; stick.oy = s.y; stick.dx = 0; stick.dy = 0;
      grab(e.pointerId);
    } else if (aimId < 0) {
      aimId = e.pointerId; aimTarget = s;
      grab(e.pointerId);
      sendAim(s.x, s.y, true);
    }
    e.preventDefault();
  });
  stage.addEventListener('pointermove', function (e) {
    var s = toStage(e.clientX, e.clientY);
    if (e.pointerId === stick.id) {
      var dx = s.x - stick.ox, dy = s.y - stick.oy;
      var m = Math.hypot(dx, dy), lim = m > 44 ? 44 / (m || 1) : 1;
      stick.dx = dx * lim / 44; stick.dy = dy * lim / 44;
      if (m < 6) { stick.dx = 0; stick.dy = 0; }
      sendMove(stick.dx, stick.dy, false);
    } else if (e.pointerId === aimId || e.pointerType === 'mouse') {
      aimTarget = s;
      sendAim(s.x, s.y, false);
    }
    e.preventDefault();
  });
  function upHandler(e) {
    if (e.pointerId === stick.id) {
      stick.id = -1; stick.on = false; stick.dx = stick.dy = 0;
      sendMove(0, 0, true);
      return;
    }
    if (e.pointerId === aimId) {
      aimId = -1;
      var s = toStage(e.clientX, e.clientY);
      kick(s.x, s.y);
      return;
    }
  }
  stage.addEventListener('pointerup', upHandler);
  stage.addEventListener('pointercancel', upHandler);
  function kick(x, y) {
    if (!sock || !pid) return;
    var t = unproj(x, y);
    // 以前不管点哪儿都是全力一脚（power 恒为 1），球一碰就飞出半个场，追都追不上。
    // 现在按「球到落点多远」给脚力：近处就是趟球，远处才是大脚。
    var b = ballNow(), me = lerp(pid);
    var fx = b ? b[0] : (me ? me.x : t.x), fy = b ? b[1] : (me ? me.y : t.y);
    var d = Math.hypot(t.x - fx, t.y - fy);
    var pw = Math.max(0.42, Math.min(1.15, 0.28 + d / 170));
    sock.emit('sc:kick', { x: t.x, y: t.y, power: +pw.toFixed(2) });
  }

  // ---------- 面板按钮 ----------
  function emitIf(ev, data) { if (sock && pid) sock.emit(ev, data); }
  function askRooms() { if (sock) sock.emit('sc:rooms', {}); }
  function enterRoom(num) {
    var rn = String(num == null ? '' : num).replace(/\D/g, '');
    if (!/^\d{4}$/.test(rn)) return toast('球场号是四位数字');
    if (!sock) return toast('还在连服务器…');
    $('roomIn').value = rn;
    sock.emit('sc:join', idPayload({ room: rn }));
  }
  function createRoom(locked) {
    if (!sock) return toast('还在连服务器…');
    sock.emit('sc:create', idPayload({ locked: !!locked }));
  }
  // 中间那颗圆钮：没进场时它是「建一座」，进场后才是「准备」
  $('readyBtn').addEventListener('click', function () {
    unlock();
    if (roomless()) { createRoom(false); return toast('建好了本地球场，再按准备开始 AI 陪练'); }
    var m = me_row();
    emitIf('sc:ready', { v: !(m && m.ready) });
  });
  $('goBtn').addEventListener('click', function () { unlock(); enterRoom($('roomIn').value); });
  $('roomIn').addEventListener('keydown', function (e) {
    if (e.key === 'Enter') { e.preventDefault(); enterRoom($('roomIn').value); }
  });
  $('lockBtn').addEventListener('click', function () {
    emitIf('sc:lock', { on: !st.locked });
  });
  $('inviteBtn').addEventListener('click', function () {
    if (roomless()) return toast('先建一座球场，再邀好友来踢');
    copyLink(st.num);
  });
  $('boardRows').addEventListener('click', function (e) {
    var el = e.target;
    while (el && el !== $('boardRows') && !(el.className && el.className.indexOf('brow') >= 0)) el = el.parentNode;
    if (!el || el === $('boardRows')) return;
    var num = el.getAttribute('data-num');
    if (!num) return;
    if (e.target.className === 'pj') return copyLink(num);      // 小绿胶囊 = 抄这座的地址
    if (num === String(st.num)) return toast('已经站在 ' + num + ' 号场地里了');
    enterRoom(num);
  });
  $('tabLobby').addEventListener('click', function () {
    boardTab = boardTab === 'lobby' ? '' : 'lobby';
    if (boardTab === 'lobby') askRooms();
    renderTabs(); renderBoard();
  });
  $('tabField').addEventListener('click', function () {
    boardTab = boardTab === 'field' ? '' : 'field';
    renderTabs(); renderBoard();
  });
  $('closeBoard').addEventListener('click', function () { boardTab = ''; renderTabs(); renderBoard(); });
  $('refreshBtn').addEventListener('click', askRooms);
  $('seats').addEventListener('click', function (e) {
    var el = e.target;
    while (el && el !== $('seats') && !(el.className && el.className.indexOf('seat') >= 0)) el = el.parentNode;
    if (!el || el === $('seats')) return;
    var i = Number(el.getAttribute('data-i'));
    var m = me_row();
    var owner = !!(m && m.owner);
    var p = seatPlayer(i);
    if (e.target.className === 'kick' && p) {           // 房主请这位出去（这座球场散伙前他不能再进这个号）
      emitIf('sc:boot', { uid: p.uid });
      return;
    }
    if (!p) {
      if (roomless()) return toast('先在右边挑一座球场，或按中间那颗圆钮建一座');
      if (!owner) return toast('只有房主能叫 AI 来陪踢');
      emitIf('sc:bots', { n: (st.bots | 0) + 1, side: SEATS[i].team });
      return toast('叫了个 AI 来踢 ' + (SEATS[i].team === 'A' ? '蓝' : '粉') + '队');
    }
    if (p.uid === pid) {
      emitIf('sc:team', p.team === 'A' ? 'B' : 'A');
      return toast('换到对面去了');
    }
    if (p.ai) {
      if (!owner) return toast('AI 是房主叫来的，找他撤');
      emitIf('sc:bots', { n: Math.max(0, (st.bots | 0) - 1), side: p.team });
      return toast('把 ' + p.name + ' 请下了场');
    }
    toast(p.name + ' 已经坐好了');
  });
  function copyLink() { toast('这是本地陪练球场，点击准备即可和 AI 比赛'); }
  $('result').addEventListener('click', function () { $('result').classList.remove('on'); });

  document.addEventListener('contextmenu', function (e) { e.preventDefault(); });
  showStand();        // 先站在站台上翻列表：没进任何一座球场之前，服务端不会推状态下来
  boot();
})();
