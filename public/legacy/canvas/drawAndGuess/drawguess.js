/* 一人画大家猜 —— 只负责往底图上叠动态件，画面本体来自 socket 房间 */
(function () {
  'use strict';

  var STAGE_W = 1024, STAGE_H = 645;
  var BOARD = { w: 478, h: 356 };     // 画板的舞台尺寸，笔迹坐标就用这套
  var DPR = 2;                         // canvas 位图是 CSS 的 2 倍

  var $ = function (id) { return document.getElementById(id); };
  var stage = $('stage'), board = $('board'), ctx = board.getContext('2d');
  var chatBox = $('chat'), playersBox = $('players'), ribbonText = $('ribbonText');
  var toastEl = $('toast'), lastTask = '';

  // ---------- 自适应缩放：底图按 1024x645 画，窗口小就整体缩 ----------
  var k = 1;
  function fit() {
    var vw = window.innerWidth, vh = window.innerHeight;
    k = Math.min(vw / STAGE_W, vh / STAGE_H);
    stage.style.transform = 'scale(' + k + ')';
    stage.style.left = Math.max(0, (vw - STAGE_W * k) / 2) + 'px';
    stage.style.top = Math.max(0, (vh - STAGE_H * k) / 2) + 'px';
  }
  window.addEventListener('resize', fit);
  fit();

  // 与本地大世界共享形象；不读取登录票据，不连接示例站。
  var profile = {};
  try { profile = JSON.parse(localStorage.getItem('box-world-profile') || '{}'); } catch (e) {}
  var skinCanvas = document.createElement('canvas').getContext('2d');
  skinCanvas.fillStyle = profile.skin || '#FFBF0C';
  var me = { uid: 'local-player', name: String(profile.name || '小盒子'), skin: skinCanvas.fillStyle, dress: (profile.outfit || {}).hat || profile.hat || 'default' };
  var practiceMe = Object.assign({}, me), practice = false, roomSignature = '', roomListSignature = '', privateRound = '';
  var origin = location.origin;

  // 大世界里那只盒子的盒号：挂在小盒子头顶的「正在玩画猜」标记要靠它对上人物
  function worldUid() {
    try {
      var el = window.parent.document.querySelector('.uid');
      var t = el ? String(el.textContent || '').replace(/\D/g, '') : '';
      return /^\d{4,13}$/.test(t) ? t : '';      // 单独开页面调试时父窗口没有 .uid，就不挂标记
    } catch (e) { return ''; }
  }

  // ---------- 表情：游戏自带的 10 个动作表情 ----------
  function faceSrc(id) {
    id = Math.max(1, Math.min(10, id | 0));
    return '/legacy/UI/emoji/emoji' + id + '.' + (id > 7 ? 'gif' : 'svg');
  }
  var FACES = [];
  for (var i = 1; i <= 10; i++) FACES.push({ id: i, src: faceSrc(i) });
  var facesBox = $('faces');
  FACES.forEach(function (f, idx) {
    var img = document.createElement('img');
    img.src = f.src;
    img.style.left = (6 + (idx % 5) * 68) + 'px';
    img.style.top = (2 + Math.floor(idx / 5) * 46) + 'px';
    img.title = '表情 ' + f.id;
    img.addEventListener('click', function () { sendGuess('[表情' + f.id + ']'); });
    facesBox.appendChild(img);
  });

  // ---------- 画笔 ----------
  var pen = { color: '#33291A', size: 7, erase: false };
  var tools = Array.prototype.slice.call(document.querySelectorAll('.tool'));
  tools.forEach(function (btn) {
    btn.style.setProperty('--keyimg', 'url(assets/' + btn.dataset.key + '.png)');
    btn.addEventListener('click', function () {
      if (state.drawer !== me.uid) return toast('只有画的小盒子能选笔');
      tools.forEach(function (b) { b.classList.remove('on'); });
      btn.classList.add('on');
      pen.erase = btn.classList.contains('eraser');
      if (!pen.erase) pen.color = btn.dataset.pen;
    });
  });
  tools[0].classList.add('on');
  $('clearBtn').addEventListener('click', function () {
    if (state.drawer !== me.uid) return toast('只有画的小盒子能清除');
    if (practice) clearBoard();
    if (sock) sock.emit('dg:clear', {});
  });

  var drawing = false, activeId = null, buffer = [], lastSent = null, flushTimer = null, lastFlushAt = 0;
  function toBoard(e) {
    var r = board.getBoundingClientRect();
    return [
      Math.round((e.clientX - r.left) / (r.width / BOARD.w)),
      Math.round((e.clientY - r.top) / (r.height / BOARD.h)),
    ];
  }
  // 一笔的颜色/粗细/橡皮跟着这笔走，不能用看的人自己手里那支笔
  function drawSeg(pts, st) {
    if (!pts || pts.length < 2) return;
    var s = st || pen;
    var erase = st ? !!st.erase : pen.erase;
    ctx.lineJoin = ctx.lineCap = 'round';
    if (erase) { ctx.globalCompositeOperation = 'destination-out'; ctx.strokeStyle = 'rgba(0,0,0,1)'; ctx.lineWidth = 22 * DPR; }
    else {
      ctx.globalCompositeOperation = 'source-over';
      ctx.strokeStyle = s.color || '#33291A';
      ctx.lineWidth = (s.size || pen.size) * DPR;
    }
    // A tap is replayed as two equal points. A zero-length stroked subpath
    // is not a reliable dot, so paint its round cap explicitly, including
    // destination-out eraser taps and strokes received from another drawer.
    if (pts.every(function (p) { return p[0] === pts[0][0] && p[1] === pts[0][1]; })) {
      ctx.beginPath();
      ctx.arc(pts[0][0] * DPR, pts[0][1] * DPR, ctx.lineWidth / 2, 0, Math.PI * 2);
      ctx.fillStyle = ctx.strokeStyle;
      ctx.fill();
      return;
    }
    ctx.beginPath();
    ctx.moveTo(pts[0][0] * DPR, pts[0][1] * DPR);
    for (var i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0] * DPR, pts[i][1] * DPR);
    ctx.stroke();
  }
  function clearBoard() {
    ctx.save();
    ctx.globalCompositeOperation = 'source-over';
    ctx.clearRect(0, 0, board.width, board.height);
    ctx.restore();
  }
  function flush() {
    flushTimer = null;
    if (buffer.length < 2 || !sock) return;
    sock.emit('dg:stroke', { pts: buffer, color: pen.color, size: pen.size, erase: pen.erase });
    lastSent = buffer[buffer.length - 1];
    buffer = [lastSent];
    lastFlushAt = Date.now();
  }
  function endStroke() {
    if (!drawing) return;
    drawing = false; activeId = null;
    flush();
    buffer = []; lastSent = null;
  }
  board.addEventListener('pointerdown', function (e) {
    if (state.phase !== 'drawing' || state.drawer !== me.uid || wordModal.classList.contains('show')) return;
    if (drawing && e.pointerId !== activeId) return;      // 第二根手指不该把正在画的这一笔掐断
    e.preventDefault();
    drawing = true; activeId = e.pointerId;
    try { board.setPointerCapture(e.pointerId); } catch (err) { }
    var p = toBoard(e);
    buffer = [p, p];
    drawSeg(buffer);                                      // 点一下也要留个墨点
    flushTimer = flushTimer || setTimeout(flush, 100);
  });
  board.addEventListener('pointermove', function (e) {
    if (!drawing || e.pointerId !== activeId) return;
    e.preventDefault();
    if (!e.buttons) return endStroke();                   // 电容笔离纸：别等 pointerup，先收笔
    // iPad 一次事件里常常攒了好几个采样点，不取出来就是一条条折线缺口
    var from = buffer.length, evs = null;
    try { evs = e.getCoalescedEvents && e.getCoalescedEvents(); } catch (err) { evs = null; }
    if (evs && evs.length) { for (var i = 0; i < evs.length; i++) buffer.push(toBoard(evs[i])); }
    else buffer.push(toBoard(e));
    if (buffer.length > 1) drawSeg(buffer.slice(Math.max(0, from - 1)));
    if (buffer.length >= 10 || Date.now() - lastFlushAt > 140) flush();
  });
  ['pointerup', 'pointercancel'].forEach(function (ev) {
    board.addEventListener(ev, function (e) { if (e.pointerId === activeId) endStroke(); });
  });

  // ---------- 房间状态 ----------
  var state = { phase: 'lobby', drawer: null, drawerName: '', hint: '', left: 0, endsAt: 0, players: [], answer: '' };
  var sock = null;
  var myRoom = '';            // 我在这间房里；空 = 还在大厅
  var roomCap = 6;            // 一间房几个真人，服务端在 dg:rooms 里带下来
  var iAmOwner = false;
  var roomLocked = false;
  // 头像换成盒子形象后每张卡高了 14px（多出来那截是弹簧脚），行距跟着收一点，别让最后一行压到「邀请」那排药丸
  var SLOTS = [[93, 24], [245, 24], [93, 154], [245, 154], [93, 284], [245, 284]];

  // 卡上的头像是盒子自己的形象：大世界里朝向 ↙ 那一帧（core.js orientList 下标 4），
  // 盒身填各人的壳色，脚下踩站着不动时那根弹簧（idle/foot/1.png），头上戴本人在大世界那顶帽。
  var BOX_SVG = `<path class='spriteFace' d='M51.6,11.7c0,0-0.8-1.7-5.7-2.7S27.9,5,27.9,5s-4.2-0.5-9.6,2.5S5.5,13.7,4,14.4c-1.4,0.8-3.4,1.8-3.4,6.7s0.9,21.8,0.9,21.8s0.5,3.6,3.7,4.5c3.2,0.9,23,4.5,24.2,4.8s4.4,0,5.7-0.7c0.5-0.3,13.2-6.2,14.7-7.2c1.6-1,2.7-1.1,3.5-4.4C53.2,39.9,52.1,20.1,51.6,11.7z'/><path class="spriteFace spriteLid" d="M54.3 3.2 L55.0 0.8 L53.3 0.7 L42.2 6.0 L41.5 7.4 L42.0 10.0 L31.9 20.9 L44.7 12.8 L45.8 11.7Z"/><path class='spriteShadow' d='M51.6,11.7L31.7,22.8c0,5.5,1.3,29.1,1.3,29.1c0.5-0.2,14.3-6.4,15.9-7.4c1.6-1,3.5-1.4,4.3-4.7c0,0-0.2-2.2-0.2-3.8C52.9,30.4,52,18.2,51.6,11.7L51.6,11.7z'/><ellipse class='spriteLeftEye' cx='6.5' cy='42.2' rx='2.4' ry='2.7'/><ellipse class='spriteRightEye' cx='25.6' cy='45.5' rx='2.4' ry='2.7'/><path class='spriteLeftBrow' d='M6.9,30.2c0,0-1.9-3.6-3-1.9'/><path class='spriteRightBrow' d='M25.3,33.4c0,0,0.9-3,3.7-2.3'/><path class='spriteMouth' d='M11.7,46.1c0,0-2.2,6.3,8.1,1.8'/><path class='spriteFace' d='M19.8,45.9c0,0-0.8,2.5,1.7,2.8'/><polygon class='spriteHighlight' points='4.7,18.2 29.9,22.8 29.9,24.3'/>`;
  // 壳色是从地址/localStorage 一路传上来的，进 style 之前必须只留六位十六进制
  function skinOf(s) { s = String(s || ''); return /^#[0-9a-fA-F]{6}$/.test(s) ? s : '#FFBF0C'; }
  var BRUSH_SVG =
    '<svg viewBox="0 0 48 48"><path d="M39 5c3 0 5 2 5 5 0 2-1 3-3 5l-9 9-7-7 9-9c2-2 3-3 5-3z" fill="#C8862B" stroke="#7A4A12" stroke-width="2"/>' +
    '<path d="M25 17l7 7-13 9c-3 2-7 2-9 0l-3-3c-2-2-2-6 0-9z" fill="#EDE3CE" stroke="#7A4A12" stroke-width="2"/>' +
    '<path d="M10 30l8 8-6 6c-2 2-8-4-6-6z" fill="#33291A" stroke="#7A4A12" stroke-width="2"/></svg>';

  // ---------- 卡上的帽子 ----------
  // 帽号是服务端从账号存档里查的（p.dress），不是客户端报的：卡上要给「别人」也戴帽，
  // 别人那份 localStorage 这台服务器看不到。
  // 卡片里朝左前（原盒身姿势 4、帽子方向 7）。未登记的装扮仍使用原版表。
  var LEG = '/legacy/canvas/mall/assets/';
  var WEAR_LD = {
    space: { src: 'wear/space-ld.png', w: 60, h: 60, mt: 10, ml: -5 },
    bee: { src: 'wear/cap/bee-ld.png', w: 65, mt: -20, ml: -5 },
    ice: { src: 'wear/ice-pack.png', w: 60, h: 60, mt: 25, ml: -5, img: 'width:58px;height:55px;object-position:-166px 0' },
    shark: { src: 'wear/cap/shark-ld.gif', w: 80, h: 66, mt: -3, ml: -5 },
    ghost: { src: 'wear/ghost-ld.png' },
    soul: { src: 'wear/soul-ld.png' },
    airballon: { src: 'wear/cap/airballon-ld.png', w: 133, h: 70, mt: -80, ml: -39, sc: 0.61 },
    no7: { src: 'wear/cap/no7-ld.png', w: 60, mt: 10, ml: -5, mirror: 1 },
    smile: { src: 'wear/smile-ld.png', w: 65, h: 70, mt: -8, ml: -7 },
    scarfw: { src: 'wear/cap/scarfw-ld.svg', w: 80, h: 66, mt: 11, ml: -3, svg: 1 },
    teacup: { src: 'wear/transport/teacup-l.png', w: 90, mt: -20, ml: -12 },
    f6: { src: 'wear/transport/f6.gif', w: 140, mt: -30, ml: -48 },
    cloud: { src: 'wear/cloud.gif', w: 95, mt: 40, ml: -10 },
    guard: { src: 'wear/guard-ld.png', w: 60, mt: 14, ml: -4 },
    change: { src: 'wear/change.png', w: 150, h: 100, mt: -10, ml: -20 },
    mooncake: { src: 'wear/cap/mooncake-ld.png', w: 70, h: 40, mt: 18, ml: -7 },
  };
  // The room uses a single south-west pose. Use the same crop, lining and
  // registration as the world without running its inventory or walk loop.
  function fittedWear(cap) {
    var api=window.BoxInventory, fit=api?.describeHat?.(cap,7);
    if(fit?.attachmentRole!=='head'||!fit.seatFit||!fit.headAnchor)return null;
    var {width:w,height:h,top:mt,left:ml}=fit;
    if(![w,h,mt,ml].every(Number.isFinite)||w<=0||h<=0)return null;
    // Fit the entire doll, not just the hat, above the score and below the
    // previous row. Scaling about the feet keeps the pitch of all six seats.
    var scale=api.portraitScale(fit,34,72,1,26.5,64);
    return {src:'/legacy/'+fit.src,w,h,mt,ml,frame:fit.frame,mirror:fit.mirror,
      body:fit.showBody&&!api.coversBox?.(fit),foot:fit.showFoot,fit:scale,
      hideLid:fit.headAttachment.lidMode==='inside',clip:fit.frameClipPath,
      under:fit.underBody,split:fit.rearFrom,
      lining:!fit.underBody&&window.BoxVideoWear?.liningFor?.(fit,7)};
  }
  function wearOf(cap) {
    cap = String(cap || '');
    if (!cap || cap === 'default') return null;
    if(!/^[a-zA-Z0-9_-]+$/.test(cap)||Object.hasOwn(Object.prototype,cap))return null;
    var fitted=fittedWear(cap);
    if(fitted)return fitted;
    var video=window.BoxVideoWear?.describe(cap,7);
    if(video)return {src:'/legacy/'+video.src,w:video.width,h:video.height,mt:video.top,ml:video.left,
      frame:video.frame,mirror:video.mirror,foot:video.showFoot,body:video.showBody};
    cap=window.BoxVideoWear?.canonical(cap)||cap;
    var pk = (window.CAP_PACKS || {})[cap];
    if (pk) {
      var d = (pk.dirs && pk.dirs['7']) || {};
      return {
        src: LEG + 'wear/custom/' + cap + '/' + (d.f || 'sw.png'),
        w: d.w, mt: d.mt, ml: d.ml, mirror: d.mirror ? 1 : 0,
        foot: Number(pk.sfoot) !== 0, body: Number(pk.sbody) !== 0,
      };
    }
    var e = WEAR_LD[cap];
    if (!e) return null;                        // 认不出的帽号就裸着，不猜路径
    // core.js 那串 margin-top 是 .wearBox 的，游戏里 img 还额外吃了 style.css 的
    // #mapContainer img{margin-top:-15px}；帽包 pack.json 的 mt 早把 −15 折进去了（10022：core.js -8 → pack -23）。
    // 这张表抄的是 core.js 原值，所以只有这条分支要补同一个 −15，不然内置帽全都低 15px。
    e = { src: 'assets/' + e.src, w: e.w, h: e.h, mt: (e.mt || 0) - 15, ml: e.ml || 0, sc: e.sc, img: e.img, mirror: e.mirror, svg: e.svg };
    e.foot = true; e.body = true;
    return e;
  }
  function portrait(p) {
    var wp=wearOf(p.dress), art=wearHtml(wp);
    var cls='ava'+(wp&&wp.hideLid!==false?' wearing':'')+(wp&&!wp.body?' nobody':'')+(wp&&!wp.foot?' nofoot':'');
    var style='--skin:'+skinOf(p.skin);
    if(wp?.fit<1)style+=';transform-origin:26.5px 64px;transform:scale('+wp.fit+')';
    // Match the SW pupils and brow in avatar-directions.json. The
    // original card's face is a little larger than the world idle drawing.
    var face=wp?.fit?'<g transform="matrix(.9 0 0 .9 1.23 3.32)">'+BOX_SVG+'</g>':BOX_SVG;
    var lining=wp?.lining;
    if(lining?.[3])face='<g style="clip-path:path(\''+esc(lining[1])+'\')">'+face+'</g>';
    if(lining)face='<path fill="'+esc(lining[0])+'" d="'+esc(lining[1])+'" transform="'+esc(lining[2]||'')+'"/>'+face;
    var html=art+'<svg class="box" aria-hidden="true">'+face+'</svg><div class="foot"></div>';
    return {cls,style,html};
  }
  // Only the avatar changes as a crop comes in. Keep chat, floating reactions,
  // drawing tools, room timers and the host controls attached.
  var portraits=[];
  window.addEventListener('box:hat-directions',function(){
    portraits.forEach(function(entry){
      if(!entry.node?.isConnected)return;
      var next=portrait(entry.person),old=entry.look;
      if(next.html===old.html&&next.cls===old.cls&&next.style===old.style)return;
      entry.node.className=next.cls;
      entry.node.setAttribute('style',next.style);
      entry.node.innerHTML=next.html;
      entry.look=next;
    });
  });
  function wearHtml(wp) {
    if (!wp) return '';
    var css = (wp.w ? 'width:' + wp.w + 'px;' : '') + 'margin-top:' + (wp.mt || 0) + 'px;margin-left:' + (wp.ml || 0) + 'px';
    if(wp.frame){
      var f=wp.frame;
      css+=';height:'+wp.h+'px;background:url('+wp.src+') no-repeat '+(-f.x*wp.w/f.width)+'px '+(-f.y*wp.h/f.height)+'px / '+(wp.w*f.sheetWidth/f.width)+'px '+(wp.h*f.sheetHeight/f.height)+'px';
      if(wp.clip)css+=';clip-path:'+wp.clip;
      if(wp.under)css+=';z-index:2';
      if(wp.mirror)css+=';transform:scaleX(-1)';
      return '<div class="wearBox" style="'+esc(css)+'"></div>';
    }
    if(wp.under)css+=';z-index:2';
    if(wp.split){
      var mark=wp.split*100+'%',part='<img src="'+esc(wp.src)+'" alt="">';
      return '<div class="wearBox" style="'+esc(css)+';clip-path:inset(0 0 '+(100-wp.split*100)+'% 0)">'+part+'</div>'+
        '<div class="wearBox" style="'+esc(css)+';z-index:2;clip-path:inset('+mark+' 0 0)">'+part+'</div>';
    }
    if (wp.sc) css += ';transform:scale(' + wp.sc + ')';
    var ic = wp.mirror ? ' class="mirror"' : (wp.svg ? ' class="svgWear"' : '');
    return '<div class="wearBox" style="' + css + '"><img' + ic + ' src="' + esc(wp.src) + '"' +
      (wp.img ? ' style="' + wp.img + '"' : '') + ' alt=""></div>';
  }

  function toast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.add('show');
    clearTimeout(toast.t);
    toast.t = setTimeout(function () { toastEl.classList.remove('show'); }, 2200);
  }

  function chatLine(html, cls) {
    var d = document.createElement('div');
    d.className = 'row' + (cls ? ' ' + cls : '');
    d.innerHTML = html;
    chatBox.appendChild(d);
    while (chatBox.children.length > 120) chatBox.removeChild(chatBox.firstChild);
    chatBox.scrollTop = chatBox.scrollHeight;
  }
  function esc(s) {
    return String(s).replace(/[<>&"']/g, function (c) {
      return { '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  // 表情：盖在发的人那张卡的脸上，卡片可能被下一次 state 重建，所以留个待播标记
  var pendingFace = {};
  function playFace(card, id) {
    var img = document.createElement('img');
    img.className = 'faceFx';
    img.src = faceSrc(id);
    img.alt = '';
    card.appendChild(img);
    setTimeout(function () { if (img.parentNode) img.parentNode.removeChild(img); }, 1700);
  }
  function showFace(uid, id) {
    uid = String(uid);
    pendingFace[uid] = id;
    setTimeout(function () { if (pendingFace[uid] === id) delete pendingFace[uid]; }, 1700);
    var card = playersBox.querySelector('.card[data-uid="' + uid + '"]');
    if (card) playFace(card, id);
  }

  function renderPlayers() {
    portraits=[];playersBox.innerHTML = '';
    iAmOwner = state.players.some(function (x) { return x.owner && x.uid === me.uid; });
    state.players.forEach(function (p, i) {
      if (i >= SLOTS.length) return;
      var pos = SLOTS[i];
      var card = document.createElement('div');
      card.className = 'card' + (p.uid === me.uid ? ' me' : '') + (p.drawing ? ' drawing' : '');
      card.style.left = pos[0] + 'px';
      card.style.top = pos[1] + 'px';
      var look=portrait(p);
      card.innerHTML =
        '<div class="'+look.cls+'" style="'+look.style+'">'+look.html+'</div>' +
        (p.drawing ? '<div class="brush">' + BRUSH_SVG + '</div>' : '') +
        (p.owner ? '<div class="own">房</div>' : '') +
        (iAmOwner && p.uid !== me.uid ? '<div class="kick" title="' + (p.ai ? '请它离开' : '请他离开这间房') + '">×</div>' : '') +
        '<div class="title">' + esc(typeof p.title === 'string' ? p.title : '') + '</div>' +
        '<div class="nick">' + esc(p.name) + '</div>' +
        '<div class="score">本局：' + (p.gscore | 0) + ' 分</div>';
      card.dataset.uid = p.uid;
      if(p.dress&&p.dress!=='default')portraits.push({node:card.querySelector('.ava'),person:p,look});
      var kick = card.querySelector('.kick');
      if (kick) kick.addEventListener('click', function (e) {
        e.stopPropagation();
        if (!sock) return toast('还没连上房间');
        sock.emit('dg:kick', { uid: p.uid });
      });
      if (pendingFace[p.uid]) playFace(card, pendingFace[p.uid]);
      playersBox.appendChild(card);
    });
    if (state.players.length > SLOTS.length) {
      var more = document.createElement('div');
      more.className = 'more';
      more.textContent = '还有 ' + (state.players.length - SLOTS.length) + ' 个小盒子在看';
      playersBox.appendChild(more);
    }
    renderRoomBar();
  }

  // ---------- 房间条：房号 / 人数 / 房主的锁门和退出 ----------
  function renderRoomBar() {
    var bar = $('roomBar');
    bar.classList.toggle('hide', !myRoom);
    if (!myRoom) return;
    var humans = state.players.filter(function (p) { return !p.ai; }).length;
    var ai = state.players.length - humans;
    $('roomNum').textContent = myRoom;
    $('roomOcc').textContent = humans + '/' + roomCap + ' 人' + (ai ? ' +' + ai + ' AI' : '');
    var lock = $('lockBtn');
    lock.classList.toggle('off', !iAmOwner);
    lock.textContent = roomLocked ? '开门' : '锁门';
    bar.classList.toggle('locked', roomLocked);
  }

  $('lockBtn').addEventListener('click', function () {
    if (!sock || !myRoom) return toast('还没进房间');
    sock.emit('dg:lock', { on: !roomLocked });
  });
  $('leaveBtn').addEventListener('click', function () {
    if (!sock) return openLobby();
    sock.emit('dg:leave', {});
    myRoom = ''; roomLocked = false;
    openLobby('退出了房间，回到大厅');
  });

  function setRibbon(txt) {
    ribbonText.textContent = txt;
    // 横幅会自己撑开换行，所以字尽量保持 17px，只有长到两三行以上才缩一点
    ribbonText.classList.toggle('long', txt.length > 40);
  }

  function renderRibbon() {
    var isPainter = state.phase === 'drawing' && state.drawer === me.uid;
    $('guess').disabled = isPainter;
    facesBox.classList.toggle('off', isPainter);
    $('roundHelp').textContent = state.phase === 'over' ? '再来一局' : isPainter ? '画好了' : '揭晓答案';
    $('roundHelp').disabled = !practice || !myRoom || (state.phase !== 'drawing' && state.phase !== 'over');
    if (!myRoom) { setRibbon(practice ? 'AI 练习 · 创建本地陪玩房间' : '联网大厅 · 选择房间或自己建一间'); board.classList.add('readonly'); return; }
    if (state.phase === 'over') {
      setRibbon('本局结束 · ' + secsLeft() + ' 秒后开下一局');
      board.classList.add('readonly');
      return;
    }
    if (state.phase === 'result') {
      setRibbon('答案是「' + (state.hint || '？') + '」' +
        (state.endsAt ? '，下一轮 ' + secsLeft() + ' 秒后开画' : '，等人进来再开下一轮'));
      board.classList.add('readonly');
      return;
    }
    if (state.phase !== 'drawing' || !state.drawer) {
      setRibbon(state.players.length > 1
        ? state.players.length + ' 个小盒子在等开画…'
        : practice ? '就你一个小盒子：邀请本地陪玩就开画' : '等待盒友加入 · 告诉朋友房号 ' + myRoom);
      board.classList.add('readonly');
      return;
    }
    var iAmDrawer = state.drawer === me.uid && state.players.length > 1;
    $('guess').disabled = iAmDrawer;
    $('guess').placeholder = iAmDrawer ? '你在画，这一轮不能发言（说不得）' : '想到答案就喊出来！';
    facesBox.classList.toggle('off', iAmDrawer);
    var tag = state.total ? '第 ' + (state.round || 1) + '/' + state.total + ' 轮 · ' : '';
    if (iAmDrawer) {
      setRibbon(tag + '你在画：' + state.answer);
      board.classList.remove('readonly');
    } else {
      // 横幅现在能自己撑开换行，把带 ＿＿ 的完整提示语全 show 出来
      setRibbon(tag + state.drawerName + '正在画：' + (state.hint || '？'));
      board.classList.add('readonly');
    }
  }

  var clockTimer = null;
  var helloTimer = null;
  var wordModal = $('wordModal');
  function showWord(answer, hint) {
    if (!answer) return;
    var el = $('wordText');
    el.textContent = answer;
    el.style.fontSize = (answer.length > 6 ? 25 : answer.length > 4 ? 34 : 52) + 'px';
    $('wordHint').textContent = hint ? '提示：' + hint : '';
    wordModal.classList.add('show');
  }
  function hideWord() { wordModal.classList.remove('show'); }
  $('wordOk').addEventListener('click', hideWord);

  // 一局收尾：名次 + 本局分 + 这局挣到的盒币
  var overPanel = $('overPanel'), overCard = $('overCard');
  function showOver(d) {
    if (!d) return;
    var rows = (d.board || []).map(function (r) {
      return '<div class="orow' + (r.uid === me.uid ? ' me' : '') + '">' +
        '<b class="rk">' + (r.ai ? '陪' : r.rank) + '</b>' +
        '<span class="nm">' + esc(r.name) + '</span>' +
        '<span class="sc">' + (r.gscore | 0) + ' 分</span>' +
        '<span class="cn">' + '练习积分' + '</span>' +
        '</div>';
    }).join('');
    overCard.innerHTML = '<h4>本局结束 · 共 ' + (d.rounds || 0) + ' 轮</h4>' + rows +
      '<p class="note">' + (practice ? '本地陪玩练习' : '联网画猜积分') + '，不兑换账号盒币</p><button id="overOk">知道啦</button>';
    overPanel.classList.add('show');
    $('overOk').addEventListener('click', hideOver);
    // Both modes award game points only; no wallet request or local coin write.
  }
  function hideOver() { overPanel.classList.remove('show'); }
  // 时钟校准：endsAt 是服务器那一刻，手机/电脑自己的表可能差好几秒，
  // 直接拿本地 Date.now() 去减就会看到倒计时跳一下或者干脆卡在 0，所以先对齐再数。
  var skew = 0;
  function secsLeft() {
    if (!state.endsAt) return 0;
    return Math.max(0, Math.ceil((state.endsAt - (Date.now() + skew)) / 1000));
  }
  function startClock() {
    clearInterval(clockTimer);
    clockTimer = setInterval(function () {
      var left = secsLeft();
      if (left === state.left) return;
      setLeft(left);
      if (state.phase !== 'drawing') renderRibbon();   // 间歇/结算的秒数写在横幅上，得跟着走
    }, 250);
  }
  function setLeft(left) {
    state.left = left;
    $('sec').textContent = state.endsAt ? left : '--';      // endsAt=0 = 房间在等待，没排下一轮
    $('timer').classList.toggle('urgent', left <= 10 && state.phase === 'drawing');
  }

  function applyState(s) {
    if (!s) return;
    if (drawing && (s.phase !== 'drawing' || s.drawer !== me.uid)) endStroke();
    // 房间制之后 dg:state 有两种：带 room 的是自己那间房，不带的是给大世界挂头顶标记用的 presence
    if (!s.room || (myRoom && String(s.room) !== myRoom)) return;
    if (s.localHistoryReset) chatBox.innerHTML = '';
    if (!practice && s.missionRound && s.missionRound !== lastTask) {
      lastTask = s.missionRound;
      toast('公民任务已更新！下一站：快餐对对碰。');
    } else if (!practice && !s.missionRound && s.missionError && s.missionError !== lastTask) {
      lastTask = s.missionError;
      toast('画猜任务进度未保存，请再参加一轮。');
    }
    var nextSignature = JSON.stringify([s.room, s.players || state.players, s.locked]);
    myRoom = String(s.room);
    if (s.locked !== undefined) roomLocked = !!s.locked;
    closeLobby();
    if (helloTimer) { clearTimeout(helloTimer); helloTimer = null; }
    if (s.now) skew = s.now - Date.now();
    ['phase', 'drawer', 'drawerName', 'hint', 'left', 'endsAt', 'round', 'total'].forEach(function (f) {
      if (s[f] !== undefined) state[f] = s[f];
    });
    if (s.players) state.players = s.players;
    if (s.answer) state.answer = s.answer;
    if (s.drawer === me.uid) state.answer = s.answer || state.answer || '';
    if (s.strokes) { clearBoard(); s.strokes.forEach(function (st) { drawSeg(st.pts, st); }); }
    if (s.phase === 'drawing' && state.drawer !== me.uid) state.answer = '';
    if (state.phase !== 'drawing' || state.drawer !== me.uid) hideWord();
    if (state.phase !== 'over') overPanel.classList.remove('show');
    if (roomSignature !== nextSignature) { roomSignature = nextSignature; renderPlayers(); }
    renderRibbon(); setLeft(secsLeft()); if (!clockTimer) startClock();
  }

  var lastSendAt = 0, lastSendText = '';
  function sendGuess(text) {
    if (!sock) return toast('还没连上房间');
    text = String(text || '').trim();
    if (!text) return;
    var now = Date.parse(new Date());
    // 本地先挡一道：长按回车/连点发送不该变成刷屏（服务端还有一道）
    if (now - lastSendAt < 200 || (text === lastSendText && now - lastSendAt < 1200)) return;
    lastSendAt = now; lastSendText = text;
    $('guess').value = '';
    sock.emit('dg:guess', { text: text });
  }
  $('sendBtn').addEventListener('click', function () { sendGuess($('guess').value); });
  $('guess').addEventListener('keydown', function (e) { if (e.key === 'Enter') sendGuess(e.target.value); });

  $('invite').addEventListener('click', function () { toast(practice ? 'AI 练习：点击「邀请本地陪玩」即可开始' : myRoom ? '告诉盒友房号 ' + myRoom + '，在联网大厅按号进入' : '先建房或进入一间联网房间'); });
  $('roundHelp').addEventListener('click', function () {
    endStroke();
    if (practice && sock) sock.emit(state.phase === 'over' ? 'local:restart' : 'local:finish', {});
  });
  window.addEventListener('pagehide', function () { if (sock) sock.disconnect(); clearInterval(clockTimer); });

  // 测试用的 AI 陪玩：叫进来一个就多个会画会猜的小盒子
  $('inviteAi').addEventListener('click', function () {
    if (!practice || !sock) return toast('本地陪玩仅在 AI 练习模式可用');
    sock.emit('dg:inviteAi', {});
    toast('正在叫本地小盒子进屋…');
  });

  function quitGame() {
    endStroke();
    if (sock) { sock.disconnect(); sock = null; }
    clearInterval(clockTimer); clearTimeout(helloTimer);
    clockTimer = null;
    myRoom = ''; closeLobby(); hideWord(); hideOver();
    if (window.parent !== window) window.parent.postMessage({ type: 'box-world-close-game' }, location.origin);
    $('startPanel').classList.remove('hide');
  }
  $('closeBtn').addEventListener('click', quitGame);

  // ---------- 大厅：房间列表 / 搜房号进房 / 自己建一间 ----------
  var lobby = $('lobbyPanel'), roomListBox = $('roomList');
  function askList() { if (sock) sock.emit('dg:list', {}); }
  function openLobby(msg) {
    // 回到大厅就把上一间房的画面擦干净：不然列表后面还挂着别人的笔迹和卡片
    state.phase = 'lobby'; state.drawer = null; state.drawerName = '';
    state.hint = ''; state.endsAt = 0; state.answer = ''; state.players = [];
    roomSignature = ''; privateRound = '';
    clearBoard(); hideWord();
    overPanel.classList.remove('show');
    lobby.classList.add('show');
    setLeft(0);
    renderPlayers(); renderRibbon();
    if (msg) toast(msg);
    askList();
  }
  function closeLobby() { lobby.classList.remove('show'); }

  // Local practice keeps its avatar payload. Online identity comes from the session.
  function idPayload(extra) {
    var d = practice ? { uid: me.uid, name: me.name, skin: me.skin, dress: me.dress } : {};
    if (extra) for (var k in extra) d[k] = extra[k];
    return d;
  }
  function phaseText(r) {
    if (r.phase === 'drawing') return '第 ' + (r.round || 1) + '/' + (r.total || '?') + ' 轮 · ' + (r.drawer || '') + ' 在画';
    if (r.phase === 'result') return '一轮刚画完，正在揭底';
    if (r.phase === 'over') return '这一局打完了，在结算';
    return '等人开画';
  }
  function renderRooms(d) {
    if (!d) return;
    if (d.cap) roomCap = d.cap | 0;
    if (helloTimer) { clearTimeout(helloTimer); helloTimer = null; }
    var list = d.list || [];
    var signature = JSON.stringify(list); if (roomListSignature === signature) return; roomListSignature = signature;
    roomListBox.innerHTML = '';
    if (!list.length) {
      roomListBox.innerHTML = '<div class="empty">还没有小盒子开房：自己建一间，或者叫盒友搜房号进来</div>';
      return;
    }
    list.forEach(function (r) {
      var full = (r.humans | 0) >= (r.cap | 0);
      var row = document.createElement('div');
      row.className = 'rrow' + ((r.locked || full) ? ' no' : '');
      row.innerHTML = '<b class="num">' + esc(r.num) + '</b>' +
        '<span class="occ">' + (r.humans | 0) + '/' + (r.cap | 0) + ' 人' + (r.ai ? ' +' + r.ai + 'AI' : '') + '</span>' +
        '<span class="st">' + esc(phaseText(r)) + (r.owner ? ' · 房主 ' + esc(r.owner) : '') + '</span>' +
        (r.locked ? '<span class="lk">已锁</span>' : '') +
        '<span class="go">' + (r.locked ? '锁着' : full ? '满了' : '进去') + '</span>';
      row.addEventListener('click', function () {
        if (r.locked) return toast('房间 ' + r.num + ' 锁着，房主没开门');
        if (full) return toast('房间 ' + r.num + ' 的 ' + (r.cap | 0) + ' 个位置满了');
        enterRoom(r.num);
      });
      roomListBox.appendChild(row);
    });
  }
  function enterRoom(num) {
    if (!sock) return toast('还没连上服务端');
    sock.emit('dg:join', idPayload({ room: String(num || '').replace(/\D/g, '') }));
  }
  $('joinNum').addEventListener('click', function () { enterRoom($('roomSearch').value); });
  $('roomSearch').addEventListener('keydown', function (e) { if (e.key === 'Enter') enterRoom(e.target.value); });
  $('createRoom').addEventListener('click', function () {
    if (!sock) return toast('还没连上服务端');
    sock.emit('dg:create', idPayload({ locked: $('createLocked').checked }));
  });
  $('refreshRooms').addEventListener('click', askList);
  $('lobbyClose').addEventListener('click', quitGame);

  // ---------- 连房间 ----------
  function loadSocket(cb) { cb(); }
  function connect() {
    loadSocket(function () {
      if (sock) sock.disconnect();
      sock = (practice ? window.LocalDrawRoom : window.OnlineDrawRoom).create();
      sock.on('connect', function () {
        askList();
        // 旧服务端压根没挂这套房间事件，会一声不响地让人卡在「连线上…」，5 秒没回音就把原因写出来
        clearTimeout(helloTimer);
        helloTimer = setTimeout(function () {
          ribbonText.textContent = practice ? '本地房间尚未就绪，请重新进入' : '房间连接尚未确认，请刷新列表或重新进入';
        }, 5000);
      });
      sock.on('dg:rooms', renderRooms);
      sock.on('dg:identity', function (identity) { if (!practice && identity?.uid) me = Object.assign({}, identity); });
      sock.on('dg:connection', function (connection) { if (connection.online) renderRibbon(); else setRibbon('连接中断，正在重新读取房间…'); });
      sock.on('dg:rejected', function (d) {
        clearTimeout(helloTimer); helloTimer = null;
        var why = d.reason || '进不去房间';
        if (myRoom) return toast(why);
        ribbonText.textContent = '进不去房间：' + why;
        openLobby(why);
      });
      // 大厅里点了一间满的/锁着的房：服务端说原因，列表留在原地
      sock.on('dg:err', function (d) {
        var why = (d && d.reason) || '进不去房间';
        if (myRoom) return toast(why);
        openLobby(why);
      });
      // 被房主请出去：这间房散伙之前再搜这个号也进不来
      sock.on('dg:kicked', function (d) {
        if (!d || !d.ok) return toast((d && d.reason) || '请人没成功');
        if (d.out) { myRoom = ''; openLobby('你被 ' + (d.by || '房主') + ' 请出了房间 ' + (d.room || '')); return; }
        toast((d.name || '那个小盒子') + ' 被请走了');
      });
      sock.on('dg:closed', function (d) {
        if (!myRoom && !d?.reason) return;
        myRoom = '';
        openLobby(d?.reason || '房间 ' + ((d && d.room) || '') + ' 已解散');
      });
      sock.on('dg:locked', function (d) {
        roomLocked = !!(d && d.on);
        renderRoomBar();
        toast(roomLocked ? '门反锁了：别人搜到这个号也进不来' : '门开了：搜房号就能进来');
      });
      sock.on('dg:state', applyState);
      // 题目单独私发：公屏的 dg:chat 和 dg:state 里都只有 ＿＿
      sock.on('dg:answer', function (d) {
        state.answer = (d && d.answer) || '';
        if (d && d.hint) state.hint = d.hint;
        var roundKey = myRoom + '|' + state.round;
        if (state.drawer === me.uid && privateRound !== roundKey) { privateRound = roundKey; showWord(state.answer, d && d.hint); }
        renderRibbon();
      });
      sock.on('dg:clock', function (d) {
        if (d.now) skew = d.now - Date.now();      // 每秒对一次表，别让两端各数各的
        var left = secsLeft();
        if (left === state.left) return;
        setLeft(left);
        if (state.phase !== 'drawing') renderRibbon();
      });
      sock.on('dg:over', showOver);
      sock.on('dg:reset', function () { clearBoard(); });
      sock.on('dg:cleared', function () { clearBoard(); });
      sock.on('dg:stroke', function (s) { if (s.uid !== me.uid) drawSeg(s.pts, s); });
      sock.on('dg:redraw', function (d) { clearBoard(); (d.strokes || []).forEach(function (s) { drawSeg(s.pts, s); }); });
      sock.on('dg:chat', function (d) {
        if (d.kind === 'sys') chatLine(esc(d.text), 'sys');
        else if (d.kind === 'win') chatLine(esc(d.text), 'win');
        else if (d.face) {
          showFace(d.uid, d.face);
          chatLine('<b>' + esc(d.name) + '</b> 发了 <img class="emoji" src="' + faceSrc(d.face) + '" alt="表情' + d.face + '">');
        } else if (d.right) chatLine('<b>' + esc(d.name) + '</b> 猜对了 ✓ <i class="star">' + esc(d.text) + '</i>');
        else chatLine('<b>' + esc(d.name) + '</b>说：' + esc(d.text));
        if (d.id && chatBox.lastElementChild) chatBox.lastElementChild.dataset.messageId = String(d.id);
      });
      sock.on('dg:retracted', function (d) { Array.prototype.forEach.call(chatBox.children, function (line) { if (line.dataset.messageId === String(d.id)) line.textContent = '[内容已撤回]'; }); });
      sock.on('dg:muted', function (d) { toast(d.reason || '你在画，不能发言'); });
      sock.on('dg:ai', function (d) {
        if (!d.ok) return toast(d.reason || 'AI 来不了');
        toast(d.kicked ? (d.name + ' 离开了') : (d.name + ' 进屋了，等它排队开画'));
      });
      sock.on('disconnect', function () { ribbonText.textContent = '房间断了，正在重连…'; });
    });
  }

  function setMode(next) {
    endStroke(); if (sock) { sock.disconnect(); sock = null; }
    practice = !!next; me = Object.assign({}, practiceMe); myRoom = ''; roomLocked = false; roomListSignature = ''; chatBox.innerHTML = '';
    $('inviteAi').hidden = !practice; $('roundHelp').hidden = !practice;
    $('modeTip').textContent = practice ? 'AI 练习 · 单浏览器陪玩，不计公民任务' : '联网房间 · 盒友可从列表或按四位房号进入';
    $('roomMode').textContent = practice ? '返回联网大厅' : '切换 AI 练习';
    $('lobbyHead').textContent = practice ? '一人画大家猜 · AI 练习' : '一人画大家猜 · 联网大厅';
    openLobby(); connect();
  }
  $('roomMode').addEventListener('click', function () { setMode(!practice); });

  $('startBtn').addEventListener('click', function () {
    $('startPanel').classList.add('hide');
    $('inviteAi').hidden = !practice; $('roundHelp').hidden = !practice;
    renderRoomBar();
    openLobby();          // 先亮大厅，列表到了再填；连不上就靠 helloTimer 说明原因
    connect();
  });

  // 直接打开这个页面调试时，跳过封面
  if (location.search.indexOf('direct') >= 0) $('startBtn').click();
})();
