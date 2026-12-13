/* 食神饺子会 —— jiaozi.swf 播不动（DefineText 处断流），这是按原版玩法重做的 HTML 版
   工序：左边第四个盆拿面团 → 放中间面板、点一下擀面杖擀成皮 → 拿一碗馅放上去自动成饺子
   → 放进右边烤炉（三档火力，最后一档关火）烤到火候刚好 → 放到柜台滑过来的盘子里
   → 盘子放满 5 个同类的自动传给客人。拿起来的东西放不回去，只能从烤炉左边的洞扔掉。
   原文件里残留的符号名和这套玩法对得上：
     roll_mc 擀面杖 · m_mc 面团/面皮 · fire_mc+fireNum 烤炉三档火力 · line_mc+speedX 柜台滑盘
     check_mc 交盘判定 · totalNum1/2/3 三种馅计数 · get_coin1..4 四档进账
     life_num 三条心 · time_mc 限时 · level_mc/level_num 关卡 · dfScore/ggwScore/dwScore/missScore 各项分
   原物只有 sound/bgm.mp3（32.9 秒 BGM）和 images/silk.jpg（红绸底图），画面是重画的。 */
(function () {
    'use strict';

    var W = 600, H = 480;                       // 原片舞台
    var cv = document.getElementById('stage');
    var ctx = cv.getContext('2d');
    var view = { s: 1, ox: 0, oy: 0, dpr: 1 };
    var FONT = '"YouYuan","幼圆","Microsoft YaHei",sans-serif';

    function img(src) { var i = new Image(); i.src = src; return i; }
    var SILK = img('images/silk.jpg');          // 原片里的 780x663 红绸
    var NPC = img('../../map/npc/gourmand.png');// 食神奶奶立绘（一手擀面杖一手锅铲）

    function fit() {
        var iw = Math.max(320, window.innerWidth | 0), ih = Math.max(240, window.innerHeight | 0);
        var dpr = Math.min(window.devicePixelRatio || 1, 2);
        cv.width = iw * dpr; cv.height = ih * dpr;
        cv.style.width = iw + 'px'; cv.style.height = ih + 'px';
        view.s = Math.min(iw / W, ih / H);
        view.ox = (iw - W * view.s) / 2;
        view.oy = (ih - H * view.s) / 2;
        view.dpr = dpr;
    }
    window.addEventListener('resize', fit);

    /* ---------------- 声音：原片 BGM + 合成短音（客人高兴/发怒、奶奶敲桌、翻跟头） ---------------- */
    var bgm = new Audio('sound/bgm.mp3');
    bgm.loop = true; bgm.volume = 0.5;
    var bgmOn = false, ac = null;
    function musicOn() {
        if (bgmOn) return; bgmOn = true;
        try { bgm.play().catch(function () { }); } catch (e) { }
    }
    function sfx(freq, ms, type, vol) {
        try {
            if (!ac) { var K = window.AudioContext || window.webkitAudioContext; if (!K) return; ac = new K(); }
            var o = ac.createOscillator(), g = ac.createGain();
            o.type = type || 'triangle'; o.frequency.value = freq;
            g.gain.value = vol == null ? 0.14 : vol;
            o.connect(g); g.connect(ac.destination);
            o.start();
            g.gain.exponentialRampToValueAtTime(0.001, ac.currentTime + ms / 1000);
            o.stop(ac.currentTime + ms / 1000 + 0.02);
        } catch (e) { }
    }
    function chord(list, gap, ms, type) {
        for (var i = 0; i < list.length; i++) {
            (function (f, k) { setTimeout(function () { sfx(f, ms, type); }, k * gap); })(list[i], i);
        }
    }
    var SND = {
        pick: function () { sfx(520, 70, 'triangle'); },
        drop: function () { sfx(300, 90, 'sine'); },
        roll: function () { sfx(180, 200, 'sawtooth', 0.08); },
        done: function () { sfx(760, 110, 'triangle'); },
        coin: function () { chord([880, 1180, 1480], 70, 130, 'triangle'); },
        angry: function () { chord([220, 170, 120], 90, 200, 'sawtooth'); },
        knock: function () { sfx(140, 120, 'square', 0.18); },
        flip: function () { chord([520, 700, 900, 1100], 60, 120, 'sine'); },
        bad: function () { sfx(150, 260, 'sawtooth'); }
    };

    /* ---------------- 规则表 ---------------- */
    // 一共三种馅，每种长得都不一样（原版 totalNum1/2/3）
    var FILLINGS = [
        { name: '猪肉', c: '#c9705a', shape: 'moon' },
        { name: '韭菜', c: '#66a13f', shape: 'ingot' },
        { name: '白菜', c: '#e9f2d2', shape: 'ball' }
    ];
    var TIER_COIN = [0, 10, 20, 30, 40];        // get_coin1..4
    var TIER_WORD = ['', '有点生', '还行', '挺到位', '焦香完美'];
    var FIRE_RATE = [0, 26, 12, 0];             // fireNum 1 大火 / 2 小火 / 3 关火
    var FIRE_NAME = ['', '大火', '小火', '关火'];
    var BEST = 68;                              // 火候最佳点
    var LEVELS = 5;
    var PLATES = [0, 2, 3, 4, 5, 6];            // level_num：每关要送几盘
    var SECONDS = [0, 62, 68, 74, 80, 88];      // time_mc
    var SPEED = [0, 92, 102, 114, 126, 140];    // speedX：盘子滑入速度
    var SLOTS = 5;                              // 一个盘子 5 个饺子
    var LIFE = 3;                               // life_num
    var BONUS = 30;                             // 齐盘奖励
    var WASTE_CUT = 5;                          // 扔一个扣 5
    var WRONG_CUT = 40;                         // 给客人不合格/错种类，扣很多分

    // 出炉判定（check_mc）：太早=生的、太晚=糊了，中间越靠 BEST 档越高
    // 生 45 / 糊 92 是两条死线，中间 47 宽：|t-68|<=6 四档，<=14 三档，<=20 二档，再外一档
    function gradeOf(t) {
        if (t < 45) return { bad: 1, tier: 0 };
        if (t > 92) return { bad: 2, tier: 0 };
        var d = Math.abs(t - BEST);
        return { bad: 0, tier: d <= 6 ? 4 : d <= 14 ? 3 : d <= 20 ? 2 : 1 };
    }

    var S = null;
    function newGame() {
        document.getElementById('hint').style.display = '';
        S = {
            scene: 'intro', level: 1, life: LIFE, time: 0, hand: null, table: null,
            oven: null, fireNum: 2, plate: null, delivered: 0, good: 0, streak: 0,
            score: 0, waste: 0, badGive: 0, wrongKind: 0, perfect: 0, coins: [0, 0, 0, 0, 0],
            paid: false, payMsg: '', over: '', lastScene: 'ending',
            toast: null, note: null, noteT: 0, busy: 0,
            shake: 0, flip: 0, mood: 0, moodT: 0, pose: 0, rollT: 0
        };
    }

    /* ---------------- 盘子（line_mc：从右边滑进来，放满滑给客人） ---------------- */
    function newPlate() {
        var kind = Math.floor(Math.random() * FILLINGS.length);
        var pre = 1 + Math.floor(Math.random() * Math.min(3, 1 + S.level));   // 奶奶已经摆好的几个
        if (pre > SLOTS - 1) pre = SLOTS - 1;
        var cells = [];
        for (var i = 0; i < SLOTS; i++) cells.push(i < pre ? { kind: kind, bad: 0, tier: 3 } : null);
        S.plate = { kind: kind, cells: cells, x: 660, to: 250, state: 'in' };
    }
    function needCount() {
        if (!S.plate) return 0;
        var n = 0;
        for (var i = 0; i < S.plate.cells.length; i++) if (!S.plate.cells[i]) n++;
        return n;
    }

    function startLevel(n) {
        document.getElementById('hint').style.display = 'none';
        S.level = n; S.delivered = 0; S.time = SECONDS[n]; S.streak = 0;
        S.scene = 'play'; S.hand = null; S.table = null; S.oven = null; S.fireNum = 2;
        newPlate();
        note('第 ' + n + ' 关：看清盘子里是什么馅，补满 ' + SLOTS + ' 个同类的');
    }

    /* ---------------- 反馈 ---------------- */
    function toast(word, kind) { S.toast = { word: word, kind: kind, t: 0 }; }
    function note(s) { S.note = s; S.noteT = 0; }
    function addScore(n) { S.score += n; if (S.score < 0) S.score = 0; }

    /* ---------------- 手上的动作：拿起来就放不回去，只能扔洞 ---------------- */
    function take(item, label) {
        if (S.hand) { note('手里还拿着' + handName() + '，放不回去——只能从烤炉左边的洞扔掉'); SND.knock(); S.shake = 0.5; return false; }
        S.hand = item; SND.pick(); note(label);
        return true;
    }
    function handName() {
        var h = S.hand; if (!h) return '东西';
        if (h.type === 'dough') return '面团';
        if (h.type === 'fill') return FILLINGS[h.kind].name + '馅';
        if (h.type === 'raw') return '生饺子';
        return '熟饺子';
    }
    function discard() {
        if (!S.hand) { note('手里没有东西可扔'); return; }
        var wasCooked = S.hand.type === 'cooked';
        S.hand = null; S.waste++;
        addScore(-WASTE_CUT);
        toast('浪费 -' + WASTE_CUT, 'bad');
        S.shake = 0.8; SND.knock();          // 奶奶气得用勺子敲桌子
        note('扔进洞里了，浪费是要被奶奶扣分的' + (wasCooked ? '' : ''));
    }

    function tableTap() {
        var h = S.hand, t = S.table;
        if (!h) {
            if (t && t.raw != null) { S.hand = { type: 'raw', kind: t.raw }; S.table = null; SND.pick(); note('生饺子拿好了，点右边烤炉放上去'); }
            else if (t === 'dough') note('面团已经趴面板上了，点上面的擀面杖');
            else if (t === 'skin') note('面皮在等馅：点左边前三个盆里拿一碗馅');
            else note('面板是空的：去左边第四个盆拿面团');
            return;
        }
        if (h.type === 'dough' && !t) { S.table = 'dough'; S.hand = null; SND.drop(); note('点上面的擀面杖擀成皮'); return; }
        if (h.type === 'fill' && t === 'skin') { S.table = { raw: h.kind }; S.hand = null; SND.done(); note('自动成饺子了，点面板把它拿起来'); return; }
        if (h.type === 'fill' && t !== 'skin') { note('要先有面皮才能放馅'); return; }
        if (h.type === 'raw' && !t) { S.table = { raw: h.kind }; S.hand = null; SND.drop(); note('又放回面板了'); return; }
        note('面板上现在放不下' + handName());
    }
    function doRoll() {
        if (S.table === 'dough') { S.table = 'skin'; S.rollT = 0.45; SND.roll(); note('皮擀好了，去拿一碗馅放上去'); }
        else if (S.table === 'skin') note('已经是皮了');
        else note('面板上没有面团可擀');
    }
    function ovenTap() {
        var h = S.hand;
        if (!h) {
            if (S.oven) {
                var g = gradeOf(S.oven.t);
                S.hand = { type: 'cooked', kind: S.oven.kind, bad: g.bad, tier: g.tier, t: S.oven.t };
                S.oven = null; SND.pick();
                note(g.bad === 1 ? '太生了……宁可扔掉重做' : g.bad === 2 ? '糊了……扔掉吧' : TIER_WORD[g.tier] + '，放到盘子里');
            } else note('烤炉是空的');
            return;
        }
        if (h.type === 'raw' && !S.oven) { S.oven = { kind: h.kind, t: 0 }; S.hand = null; SND.drop(); note('三档火力：大火快但容易糊，最后一档关火'); return; }
        if (h.type === 'raw' && S.oven) { note('炉子里已经有一个了'); return; }
        note('炉子只收生饺子');
    }
    function setFire(n) {
        S.fireNum = n;
        note(FIRE_NAME[n] + (n === 3 ? '：火候不再涨，可以慢慢来' : '：每分钟涨 ' + Math.round(FIRE_RATE[n] * 60) + ' 点火候'));
        sfx(n === 3 ? 200 : 400 + n * 60, 80, 'sine');
    }

    /* ---------------- 交盘（check_mc） ---------------- */
    function toPlate(i) {
        var p = S.plate;
        if (!p || p.state !== 'in') { note('这会儿没有盘子在柜台上'); return; }
        if (!S.hand || S.hand.type !== 'cooked') { note(S.hand ? handName() + '不能直接摆盘' : '先点烤炉把烤好的饺子取出来'); return; }
        if (p.cells[i]) { note('这个格子里奶奶已经摆过了'); return; }
        var h = S.hand;
        p.cells[i] = { kind: h.kind, bad: h.bad, tier: h.tier, mine: 1 };
        S.hand = null;
        p.total = (p.total || 0) + 1;
        SND.drop();
        var full = true;
        for (var k = 0; k < SLOTS; k++) if (!p.cells[k]) full = false;
        if (full) deliver();
        else note('盘子里还差 ' + needCount() + ' 个' + FILLINGS[p.kind].name + '的');
    }
    function deliver() {
        var p = S.plate, wrongKind = 0, bad = 0, sum = 0;
        for (var i = 0; i < SLOTS; i++) {
            var c = p.cells[i];
            if (c.kind !== p.kind) wrongKind++;
            if (c.bad) bad++;
            // 只算自己放上去的那几个：奶奶提前摆好的不另给钱
            else if (c.mine) { sum += TIER_COIN[c.tier]; S.coins[c.tier]++; }
        }
        p.state = 'out'; p.to = 700;
        S.delivered++;
        if (wrongKind || bad) {
            addScore(-WRONG_CUT); S.badGive += bad; S.wrongKind += wrongKind;
            S.life--; S.streak = 0; S.mood = -1; S.moodT = 0; S.shake = 1.0;
            SND.angry(); SND.knock();
            toast('这盘不收 -' + WRONG_CUT, 'bad');
            note('客人不高兴了（' + (wrongKind ? '有 ' + wrongKind + ' 个不是这个馅' : '有 ' + bad + ' 个火候不对') + '）：扣 ' + WRONG_CUT + ' 分，少一颗心');
            if (S.life <= 0) { gameOver('客人跑了：不合格 ' + (S.badGive + S.wrongKind) + ' 次'); return; }
        } else {
            addScore(sum + BONUS); S.good++; S.perfect += minTier(p) === 4 ? 1 : 0;
            S.streak++; S.mood = 1; S.moodT = 0;
            SND.coin();
            toast('这盘 +' + (sum + BONUS), 'good');
            note('客人吃得很开心：自己做的 ' + sum + ' 个档位钱 + 齐盘奖励 ' + BONUS);
            if (S.streak >= 3) { S.flip = 1.2; SND.flip(); addScore(10); note('连着 ' + S.streak + ' 盘做对，奶奶翻了一个跟头 +10'); }
        }
        if (S.delivered >= PLATES[S.level]) { S.busy = 1.0; S.pending = 'clear'; return; }
    }
    function minTier(p) {
        var m = 4;
        for (var i = 0; i < SLOTS; i++) if (p.cells[i].tier < m) m = p.cells[i].tier;
        return m;
    }

    /* ---------------- 结算 ---------------- */
    function pay() {
        if (S.paid) return;
        S.paid = true;
        saveRank();
        if (!window.heziCoin) { S.payMsg = '这台机器没带上盒币钱包，分数只记在本局'; return; }
        window.heziCoin.claimScore(S.score).then(function(data){
            S.payMsg='本局 '+S.score+' 分，服务器已保存 '+data.reward.coins+' 盒币';
        }).catch(function(error){S.payMsg=window.heziCoin.msg(error,'饺子会结算');});
    }
    function gameOver(why) { S.over = why || '时间到'; S.scene = 'over'; pay(); }
    function ending() { S.scene = 'ending'; pay(); }

    /* ---------------- 本机排行（原版是传到服务器，这里没那个后端） ---------------- */
    var RKEY = 'jiaoziRank';
    function rankList() {
        try { return JSON.parse(localStorage.getItem(RKEY)) || []; } catch (e) { return []; }
    }
    function saveRank() {
        var uid = localStorage.getItem('username') || localStorage.getItem('account') || '无名盒';
        var list = rankList();
        list.push({ uid: uid, score: S.score, lv: S.level, at: new Date().toLocaleDateString() });
        list.sort(function (a, b) { return b.score - a.score; });
        try { localStorage.setItem(RKEY, JSON.stringify(list.slice(0, 10))); } catch (e) { }
    }

    /* ---------------- 输入 ---------------- */
    var REG = {};
    function reg(name, x, y, w, h) { REG[name] = { x: x, y: y, w: w, h: h }; }
    function hit(name, x, y) {
        var b = REG[name];
        return !!b && x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h;
    }
    function anyHit(x, y) {
        for (var k in REG) if (Object.prototype.hasOwnProperty.call(REG, k) && hit(k, x, y)) return k;
        return '';
    }
    function button(name, x, y, w, h, label, big) {
        reg(name, x, y, w, h);
        ctx.save();
        ctx.fillStyle = big ? '#f6a9a2' : '#fbd0cb';
        rrect(x, y, w, h, h / 2.4); ctx.fill();
        ctx.strokeStyle = '#8a4a3f'; ctx.lineWidth = 3; rrect(x, y, w, h, h / 2.4); ctx.stroke();
        ctx.fillStyle = '#5d3324';
        ctx.font = 'bold ' + (big ? 26 : 20) + 'px ' + FONT;
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(label, x + w / 2, y + h / 2 + 1);
        ctx.restore();
    }

    function tap(x, y) {
        musicOn();
        if (S.scene === 'intro') { if (hit('start', x, y)) { SND.done(); S.scene = 'help'; } return; }
        if (S.scene === 'help') { if (hit('go', x, y)) { SND.done(); startLevel(1); } return; }
        if (S.scene === 'levelup') { if (hit('next', x, y)) startLevel(S.level + 1); return; }
        if (S.scene === 'over' || S.scene === 'ending') {
            if (hit('rank', x, y)) { S.lastScene = S.scene; S.scene = 'rank'; }
            else if (hit('again', x, y)) { newGame(); startLevel(1); }
            return;
        }
        if (S.scene === 'rank') { if (hit('back', x, y)) S.scene = S.lastScene; return; }
        if (S.scene === 'play' && S.busy <= 0) gameTap(x, y);
    }
    function gameTap(x, y) {
        var i;
        for (i = 0; i < 3; i++) if (hit('bowl' + i, x, y)) return take({ type: 'fill', kind: i }, '拿了一碗' + FILLINGS[i].name + '，点面板上的面皮放上去');
        if (hit('bowl3', x, y)) return take({ type: 'dough' }, '面团拿到了，点中间的面板放下');
        if (hit('roll', x, y)) return doRoll();
        if (hit('table', x, y)) return tableTap();
        if (hit('oven', x, y)) return ovenTap();
        for (i = 1; i <= 3; i++) if (hit('fire' + i, x, y)) return setFire(i);
        if (hit('hole', x, y)) return discard();
        for (i = 0; i < SLOTS; i++) if (hit('slot' + i, x, y)) return toPlate(i);
        if (hit('slotauto', x, y)) { for (i = 0; i < SLOTS; i++) if (!S.plate || !S.plate.cells[i]) { if (S.plate) return toPlate(i); } }
        note('点：盆 / 面板 / 擀面杖 / 烤炉 / 火力三档 / 洞 / 盘子的空位');
    }

    var lastXY = { x: 300, y: 240 };
    function at(e) {
        var r = cv.getBoundingClientRect();
        return { x: (e.clientX - r.left - view.ox) / view.s, y: (e.clientY - r.top - view.oy) / view.s };
    }
    cv.addEventListener('mousedown', function (e) { var p = at(e); lastXY = p; tap(p.x, p.y); });
    cv.addEventListener('mousemove', function (e) { lastXY = at(e); });
    cv.addEventListener('touchstart', function (e) {
        var r = cv.getBoundingClientRect(), t = e.changedTouches[0];
        lastXY = { x: (t.clientX - r.left - view.ox) / view.s, y: (t.clientY - r.top - view.oy) / view.s };
        tap(lastXY.x, lastXY.y);
        e.preventDefault();
    }, { passive: false });
    // 空格 = 在鼠标位置点一下；另外 1/2/3 直接切火力，省得去够那三个小按钮
    window.addEventListener('keydown', function (e) {
        var c = e.code || '';
        if (c === 'Digit1' || c === 'Digit2' || c === 'Digit3') { setFire(parseInt(c.charAt(5), 10)); e.preventDefault(); return; }
        if (c === 'Space' || e.keyCode === 32) { tap(lastXY.x, lastXY.y); e.preventDefault(); }
    });

    /* ---------------- 画面小工具 ---------------- */
    function rrect(x, y, w, h, r) {
        ctx.beginPath();
        ctx.moveTo(x + r, y);
        ctx.arcTo(x + w, y, x + w, y + h, r);
        ctx.arcTo(x + w, y + h, x, y + h, r);
        ctx.arcTo(x, y + h, x, y, r);
        ctx.arcTo(x, y, x + w, y, r);
        ctx.closePath();
    }
    function paper(x, y, w, h) {
        ctx.save();
        ctx.shadowColor = 'rgba(0,0,0,.35)'; ctx.shadowBlur = 10; ctx.shadowOffsetY = 3;
        ctx.fillStyle = '#fff4dd'; rrect(x, y, w, h, 16); ctx.fill();
        ctx.restore();
        ctx.strokeStyle = '#7a5330'; ctx.lineWidth = 3; rrect(x, y, w, h, 16); ctx.stroke();
        ctx.strokeStyle = 'rgba(122,83,48,.28)'; ctx.lineWidth = 1.5; rrect(x + 6, y + 6, w - 12, h - 12, 12); ctx.stroke();
    }
    function text(s, x, y, size, color, align, bold) {
        ctx.fillStyle = color || '#5d3324';
        ctx.font = (bold ? 'bold ' : '') + size + 'px ' + FONT;
        ctx.textAlign = align || 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(s, x, y);
    }
    function board() {
        var g = ctx.createLinearGradient(0, 0, 0, H);
        g.addColorStop(0, '#f3dcae'); g.addColorStop(0.55, '#e7c48c'); g.addColorStop(1, '#c99a5f');
        ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
        ctx.strokeStyle = 'rgba(120,80,40,.14)'; ctx.lineWidth = 2;
        for (var i = 0; i < 7; i++) {
            ctx.beginPath(); ctx.moveTo(0, 60 + i * 58);
            ctx.bezierCurveTo(180, 52 + i * 58, 400, 70 + i * 58, W, 58 + i * 58);
            ctx.stroke();
        }
    }
    function npc(x, y, h, flip) {
        if (!NPC.complete || !NPC.naturalWidth) return;
        var w = h * NPC.naturalWidth / NPC.naturalHeight;
        ctx.save(); ctx.translate(x, y);
        if (S && S.flip > 0) { ctx.rotate((1 - S.flip / 1.2) * Math.PI * 2); }
        if (S && S.shake > 0) { ctx.translate(Math.sin(S.pose * 40) * 5 * S.shake, 0); }
        if (flip) ctx.scale(-1, 1);
        ctx.drawImage(NPC, -w / 2, -h / 2, w, h);
        ctx.restore();
    }
    function say(x, y, w, h, lines) {
        ctx.save();
        ctx.fillStyle = '#fffaf0'; ctx.strokeStyle = '#8a5f33'; ctx.lineWidth = 2.5;
        rrect(x, y, w, h, 12); ctx.fill(); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(x + w / 2 - 8, y + h); ctx.lineTo(x + w / 2 + 10, y + h); ctx.lineTo(x + w / 2, y + h + 12); ctx.closePath();
        ctx.fillStyle = '#fffaf0'; ctx.fill(); ctx.stroke();
        for (var i = 0; i < lines.length; i++) text(lines[i], x + w / 2, y + 20 + i * 22, 17, '#5d3324');
        ctx.restore();
    }
    function heart(x, y, r) {
        ctx.beginPath();
        ctx.moveTo(x, y + r);
        ctx.bezierCurveTo(x - r * 1.4, y - r * 0.4, x - r * 0.5, y - r * 1.3, x, y - r * 0.4);
        ctx.bezierCurveTo(x + r * 0.5, y - r * 1.3, x + r * 1.4, y - r * 0.4, x, y + r);
        ctx.fill();
    }
    // 三种馅三种长相；cook: 0=生的, 1..4=档位, -1=生的不合格, -2=糊了
    function dumplingArt(cx, cy, r, kind, cook) {
        var f = FILLINGS[kind] || FILLINGS[0];
        var base = '#f8ecd0', edge = '#8a5f33';
        if (cook >= 2) base = cook >= 4 ? '#e0a45c' : cook === 3 ? '#eec285' : '#f5e0b8';
        if (cook === -2) { base = '#5a3a24'; edge = '#2f1d10'; }
        if (cook === -1) { base = '#fbf6e8'; edge = '#a98a5f'; }
        ctx.save(); ctx.translate(cx, cy);
        ctx.fillStyle = base; ctx.strokeStyle = edge; ctx.lineWidth = 2.6;
        if (f.shape === 'moon') {
            ctx.beginPath(); ctx.ellipse(0, r * 0.12, r, r * 0.66, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
            ctx.beginPath(); ctx.moveTo(-r, -r * 0.06); ctx.quadraticCurveTo(0, -r * 0.72, r, -r * 0.06); ctx.stroke();
            for (var i = 0; i < 4; i++) {
                var t = (i + 0.5) / 4, x = -r + 2 * r * t, y = -r * 0.72 * Math.sin(Math.PI * t) * 0.72;
                ctx.beginPath(); ctx.arc(x, y - 1, r * 0.13, Math.PI, 0); ctx.stroke();
            }
        } else if (f.shape === 'ingot') {
            rrect(-r, -r * 0.5, r * 2, r * 1.05, r * 0.35); ctx.fill(); ctx.stroke();
            ctx.beginPath(); ctx.moveTo(-r, -r * 0.2); ctx.lineTo(-r * 1.35, -r * 0.62); ctx.lineTo(-r * 0.62, -r * 0.5); ctx.closePath(); ctx.fill(); ctx.stroke();
            ctx.beginPath(); ctx.moveTo(r, -r * 0.2); ctx.lineTo(r * 1.35, -r * 0.62); ctx.lineTo(r * 0.62, -r * 0.5); ctx.closePath(); ctx.fill(); ctx.stroke();
        } else {
            ctx.beginPath(); ctx.arc(0, r * 0.1, r * 0.9, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
            ctx.beginPath(); ctx.moveTo(-r * 0.34, -r * 0.6); ctx.quadraticCurveTo(0, -r * 1.25, r * 0.34, -r * 0.6); ctx.stroke();
            ctx.beginPath(); ctx.arc(0, -r * 0.9, r * 0.16, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        }
        if (cook >= 0 && f.c) {   // 透出一点馅色，方便认种类
            ctx.globalAlpha = 0.32; ctx.fillStyle = f.c;
            ctx.beginPath(); ctx.ellipse(0, r * 0.2, r * 0.5, r * 0.3, 0, 0, Math.PI * 2); ctx.fill();
        }
        ctx.restore();
    }
    function doughBall(cx, cy, r) {
        ctx.save(); ctx.fillStyle = '#f3e6c8'; ctx.strokeStyle = '#b79a6a'; ctx.lineWidth = 2.6;
        ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); ctx.restore();
    }
    function skinFlat(cx, cy, r) {
        ctx.save(); ctx.fillStyle = '#f8f0dc'; ctx.strokeStyle = '#bfa375'; ctx.lineWidth = 2.4;
        ctx.beginPath(); ctx.ellipse(cx, cy, r, r * 0.82, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        ctx.strokeStyle = 'rgba(191,163,117,.55)';
        ctx.beginPath(); ctx.ellipse(cx, cy, r * 0.62, r * 0.5, 0, 0, Math.PI * 2); ctx.stroke(); ctx.restore();
    }
    function bowl(cx, cy, name, color, isDough) {
        ctx.save();
        ctx.fillStyle = '#a8552f'; ctx.beginPath(); ctx.ellipse(cx, cy + 8, 40, 15, 0, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = isDough ? '#e9d9b6' : color;
        ctx.beginPath(); ctx.ellipse(cx, cy, 34, 13, 0, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = '#6d3418'; ctx.lineWidth = 2.5;
        ctx.beginPath(); ctx.ellipse(cx, cy + 8, 40, 15, 0, 0, Math.PI * 2); ctx.stroke();
        ctx.fillStyle = '#8a5f33'; ctx.beginPath(); ctx.ellipse(cx, cy + 20, 26, 9, 0, 0, Math.PI); ctx.fill();
        ctx.restore();
        text(name, cx, cy + 34, 15, '#5d3324', 'center', true);
    }

    /* ---------------- 各个工位 ---------------- */
    var BX = 52, BY = [112, 176, 240, 304];     // 四个盆：三个馅 + 第四个面团
    var TX = 196, TY = 176;                     // 面板
    var OX = 448, OY = 168;                     // 烤炉
    var HX = 322, HY = 272;                     // 烤炉左边的洞
    var PY = 356;                               // 柜台轨道

    function drawStations() {
        var i;
        // 柜台轨道（line_mc）
        ctx.save();
        ctx.fillStyle = 'rgba(122,83,48,.20)'; ctx.fillRect(0, PY - 34, W, 74);
        ctx.strokeStyle = 'rgba(122,83,48,.5)'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(0, PY + 40); ctx.lineTo(W, PY + 40); ctx.stroke();
        ctx.restore();

        // 四个盆
        for (i = 0; i < 3; i++) {
            reg('bowl' + i, BX - 42, BY[i] - 26, 84, 68);
            bowl(BX, BY[i], FILLINGS[i].name, FILLINGS[i].c, false);
        }
        reg('bowl3', BX - 42, BY[3] - 26, 84, 68);
        bowl(BX, BY[3], '面团', null, true);
        text('第四个盆', BX + 58, BY[3] - 6, 13, '#8a5f33', 'left');

        // 面板 + 擀面杖（roll_mc）
        reg('table', TX - 74, TY - 46, 148, 96);
        reg('roll', TX - 74, TY - 84, 148, 34);
        ctx.save();
        ctx.fillStyle = '#dcb87f'; ctx.strokeStyle = '#8a5f33'; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.ellipse(TX, TY + 6, 72, 44, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        ctx.strokeStyle = 'rgba(138,95,51,.35)'; ctx.lineWidth = 1.6;
        ctx.beginPath(); ctx.ellipse(TX, TY + 6, 56, 33, 0, 0, Math.PI * 2); ctx.stroke();
        ctx.restore();
        text('面板', TX, TY + 62, 14, '#6b4a2a');
        // 擀面杖
        ctx.save();
        ctx.translate(TX, TY - 68);
        if (S.rollT > 0) ctx.rotate(Math.sin(S.rollT * 26) * 0.12);
        ctx.fillStyle = '#c98a4b'; ctx.strokeStyle = '#7a4f24'; ctx.lineWidth = 2.5;
        rrect(-62, -9, 124, 18, 9); ctx.fill(); ctx.stroke();
        rrect(-86, -5, 24, 10, 5); ctx.fill(); ctx.stroke();
        rrect(62, -5, 24, 10, 5); ctx.fill(); ctx.stroke();
        ctx.restore();
        text('点一下擀面杖', TX + 96, TY - 68, 13, '#8a5f33', 'left');
        // 面板上的东西
        if (S.table === 'dough') doughBall(TX, TY, 26);
        else if (S.table === 'skin') skinFlat(TX, TY, 40);
        else if (S.table && S.table.raw != null) dumplingArt(TX, TY, 26, S.table.raw, 0);

        // 洞（只能从这里扔）
        reg('hole', HX - 30, HY - 26, 60, 56);
        ctx.save();
        ctx.fillStyle = '#3a2a1c'; ctx.beginPath(); ctx.ellipse(HX, HY, 26, 15, 0, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = '#7a5330'; ctx.lineWidth = 3; ctx.stroke();
        ctx.restore();
        text('扔掉', HX, HY + 26, 13, '#8a5f33');

        // 烤炉（fire_mc）
        reg('oven', OX - 80, OY - 58, 160, 116);
        ctx.save();
        ctx.fillStyle = '#b5563c'; ctx.strokeStyle = '#6d2f1c'; ctx.lineWidth = 3;
        rrect(OX - 78, OY - 56, 156, 112, 14); ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#2f2118'; ctx.beginPath(); ctx.ellipse(OX, OY - 4, 54, 34, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        if (S.fireNum < 3 && S.oven) {
            var fl = S.fireNum === 1 ? 1 : 0.55;
            ctx.globalAlpha = 0.55 + 0.25 * Math.sin(S.pose * 9);
            ctx.fillStyle = S.fireNum === 1 ? '#ff8a3c' : '#e0b040';
            ctx.beginPath(); ctx.ellipse(OX, OY + 20, 44 * fl, 12 * fl, 0, 0, Math.PI * 2); ctx.fill();
            ctx.globalAlpha = 1;
        }
        ctx.restore();
        if (S.oven) {
            var gg = gradeOf(S.oven.t);
            dumplingArt(OX, OY - 6, 22, S.oven.kind, gg.bad === 1 ? -1 : gg.bad === 2 ? -2 : gg.tier);
            text('火候 ' + Math.round(S.oven.t), OX, OY + 40, 14, '#ffe9c4');
        } else text('烤炉空着', OX, OY - 4, 15, '#c9a06a');
        // 火候条：左边生、右边糊，中间越绿越好
        var fx0 = OX - 78, fw = 156, fy = OY + 104;
        function band(lo, hi, color) {
            ctx.fillStyle = color;
            ctx.fillRect(fx0 + fw * lo / 110, fy, fw * (hi - lo) / 110, 12);
        }
        ctx.save();
        ctx.fillStyle = '#f6e6c8'; rrect(fx0, fy, fw, 12, 6); ctx.fill();
        band(0, 45, 'rgba(120,150,200,.55)');
        band(45, 92, 'rgba(160,200,120,.65)');
        band(54, 82, 'rgba(120,180,80,.85)');
        band(62, 74, '#5f9c3c');
        band(92, 110, 'rgba(120,80,50,.65)');
        ctx.strokeStyle = '#7a4f24'; ctx.lineWidth = 2; rrect(fx0, fy, fw, 12, 6); ctx.stroke();
        var nx = fx0 + fw * Math.min(110, S.oven ? S.oven.t : 0) / 110;
        ctx.fillStyle = '#c0392b';
        ctx.beginPath(); ctx.moveTo(nx, fy - 2); ctx.lineTo(nx - 5, fy - 10); ctx.lineTo(nx + 5, fy - 10); ctx.closePath(); ctx.fill();
        ctx.beginPath(); ctx.arc(nx, fy + 6, 5, 0, Math.PI * 2); ctx.fill();
        text('生', fx0 + 12, fy + 22, 12, '#8a5f33');
        text('刚好', fx0 + fw * 68 / 110, fy + 22, 12, '#3f8f3a', 'center', true);
        text('糊', fx0 + fw - 10, fy + 22, 12, '#8a5f33');
        ctx.restore();
        // 三档火力
        for (var n = 1; n <= 3; n++) {
            var fx = OX - 78 + (n - 1) * 54;
            reg('fire' + n, fx, OY + 60, 50, 26);
            ctx.save();
            ctx.fillStyle = S.fireNum === n ? '#ffd27a' : 'rgba(255,255,255,.35)';
            rrect(fx, OY + 60, 50, 26, 8); ctx.fill();
            ctx.strokeStyle = '#7a4f24'; ctx.lineWidth = 2; rrect(fx, OY + 60, 50, 26, 8); ctx.stroke();
            ctx.restore();
            text(FIRE_NAME[n], fx + 25, OY + 73, 14, '#5d3324', 'center', S.fireNum === n);
        }
        text('按 1 / 2 / 3 也能切火力', OX + 4, fy + 40, 12, '#8a5f33');
    }

    function drawPlate() {
        var p = S.plate; if (!p) return;
        var w = SLOTS * 46 + 14, x = p.x - w / 2;
        ctx.save();
        ctx.fillStyle = '#fdeccb'; ctx.strokeStyle = '#8a5f33'; ctx.lineWidth = 3;
        rrect(x, PY - 30, w, 62, 14); ctx.fill(); ctx.stroke();
        ctx.restore();
        for (var i = 0; i < SLOTS; i++) {
            var cx = p.x - (SLOTS - 1) * 23 + i * 23;
            reg('slot' + i, cx - 21, PY - 30, 42, 62);
            if (p.cells[i]) dumplingArt(cx, PY, 19, p.cells[i].kind, p.cells[i].bad === 1 ? -1 : p.cells[i].bad === 2 ? -2 : p.cells[i].tier);
            else {
                ctx.save(); ctx.setLineDash([4, 4]); ctx.strokeStyle = 'rgba(138,95,51,.6)'; ctx.lineWidth = 2;
                ctx.beginPath(); ctx.arc(cx, PY, 17, 0, Math.PI * 2); ctx.stroke(); ctx.restore();
            }
        }
        if (p.state === 'in') {
            text('这盘要：' + FILLINGS[p.kind].name + ' × ' + needCount(), Math.max(150, Math.min(430, p.x)), PY + 50, 16, '#8a3f2e', 'center', true);
            reg('slotauto', p.x - w / 2, PY - 30, w, 62);
        }
    }

    function drawCustomer() {
        var x = 566, y = 424;
        ctx.save();
        ctx.fillStyle = '#f6d7a8'; ctx.strokeStyle = '#8a5f33'; ctx.lineWidth = 2.5;
        ctx.beginPath(); ctx.arc(x, y, 22, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#5d3324';
        ctx.beginPath(); ctx.arc(x - 8, y - 4, 2.6, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.arc(x + 8, y - 4, 2.6, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = '#5d3324'; ctx.lineWidth = 2.4; ctx.beginPath();
        if (S.mood > 0) ctx.arc(x, y + 6, 9, 0.15 * Math.PI, 0.85 * Math.PI);
        else if (S.mood < 0) ctx.arc(x, y + 18, 9, 1.15 * Math.PI, 1.85 * Math.PI);
        else ctx.moveTo(x - 8, y + 10); ctx.lineTo(x + 8, y + 10);
        ctx.stroke();
        ctx.restore();
        text('客人', x, y + 34, 13, '#6b4a2a');
    }

    function drawHand() {
        var x = 52, y = 424;
        ctx.save();
        ctx.fillStyle = 'rgba(255,250,240,.9)'; ctx.strokeStyle = '#8a5f33'; ctx.lineWidth = 2.5;
        rrect(x - 40, y - 30, 80, 62, 12); ctx.fill(); ctx.stroke();
        ctx.restore();
        text('手上', x, y - 40, 13, '#6b4a2a');
        var h = S.hand;
        if (!h) { text('空', x, y, 20, '#a98a5f'); return; }
        if (h.type === 'dough') doughBall(x, y, 17);
        else if (h.type === 'fill') { ctx.save(); ctx.fillStyle = FILLINGS[h.kind].c; ctx.beginPath(); ctx.arc(x, y, 15, 0, Math.PI * 2); ctx.fill(); ctx.strokeStyle = '#6d3418'; ctx.lineWidth = 2; ctx.stroke(); ctx.restore(); }
        else if (h.type === 'raw') dumplingArt(x, y, 17, h.kind, 0);
        else dumplingArt(x, y, 17, h.kind, h.bad === 1 ? -1 : h.bad === 2 ? -2 : h.tier);
    }

    function drawHud() {
        ctx.save();
        ctx.fillStyle = 'rgba(93,51,36,.88)'; ctx.fillRect(0, 0, W, 44);
        text('第 ' + S.level + ' 关', 50, 22, 20, '#ffe9c4', 'center', true);
        text('时间 ' + Math.ceil(S.time), 152, 22, 19, S.time < 10 ? '#ff9d8f' : '#ffe9c4');
        for (var i = 0; i < LIFE; i++) {
            ctx.fillStyle = i < S.life ? '#f26d6d' : 'rgba(255,255,255,.22)';
            heart(228 + i * 26, 21, 9);
        }
        text('盒币 ' + S.score, 356, 22, 19, '#ffe9c4');
        text('这关 ' + S.delivered + '/' + PLATES[S.level] + ' 盘', 486, 22, 16, '#e8c9a0');
        ctx.restore();
    }
    function drawNote() {
        if (S.note) {
            var a = Math.max(0, 1 - S.noteT / 5.5);
            ctx.save(); ctx.globalAlpha = Math.min(1, a + 0.35);
            ctx.fillStyle = 'rgba(93,51,36,.82)';
            rrect(150, 452, 300, 24, 12); ctx.fill();
            text(S.note, 300, 464, 13, '#ffe9c4');
            ctx.restore();
        }
        if (S.toast) {
            var g = S.toast.kind === 'good' ? '#3f8f3a' : '#b03a2e', t = Math.max(0, 1 - S.toast.t / 1.1);
            ctx.save(); ctx.globalAlpha = t;
            text(S.toast.word, 300, 84, 30, g, 'center', true);
            ctx.restore();
        }
    }

    function silkBg(alpha) {
        ctx.save(); ctx.globalAlpha = alpha == null ? 1 : alpha;
        if (SILK.complete && SILK.naturalWidth) {
            var s = Math.max(W / SILK.naturalWidth, H / SILK.naturalHeight);
            ctx.drawImage(SILK, (W - SILK.naturalWidth * s) / 2, (H - SILK.naturalHeight * s) / 2,
                SILK.naturalWidth * s, SILK.naturalHeight * s);
        } else { ctx.fillStyle = '#8c1c12'; ctx.fillRect(0, 0, W, H); }
        ctx.restore();
    }

    /* ---------------- 场景 ---------------- */
    function drawIntro() {
        silkBg(1);
        ctx.fillStyle = 'rgba(60,8,4,.35)'; ctx.fillRect(0, 0, W, H);
        text('食 神 饺 子 会', 300, 116, 54, '#ffe6b5', 'center', true);
        text('帮食神奶奶给客人上一桌饺子', 300, 164, 19, '#ffd9a8');
        npc(300, 292, 168);
        button('start', 210, 404, 180, 50, '开始帮忙', true);
        text('点一下就能玩：空格键和鼠标一样管用', 300, 466, 14, '#e8cfa8');
    }
    function drawHelp() {
        board();
        paper(34, 14, 532, 448);
        text('怎么做，怎么算分', 300, 42, 24, '#8a3f2e', 'center', true);
        var tips = [
            ['1 拿面团', '左边第四个盆是面团，放到中间面板上'],
            ['2 擀皮放馅', '点一下擀面杖成皮；再拿一碗馅放上去，自动成饺子'],
            ['3 烤', '生饺子放进右边烤炉，三档火力，最后一档关火'],
            ['4 摆盘', '柜台会滑来盘子，看清是什么馅，把空位补满 5 个同类的'],
            ['注意', '拿起来的东西放不回去，只能从烤炉左边的洞扔（浪费扣分）'],
            ['注意', '生的糊的宁可扔掉重做，端给客人要扣很多分']
        ];
        for (var i = 0; i < tips.length; i++) {
            var y = 64 + i * 45;
            ctx.fillStyle = '#fdeccb'; rrect(58, y, 484, 39, 10); ctx.fill();
            ctx.strokeStyle = '#c9a06a'; ctx.lineWidth = 2; rrect(58, y, 484, 39, 10); ctx.stroke();
            text(tips[i][0], 74, y + 20, 15, '#8a3f2e', 'left', true);
            text(tips[i][1], 172, y + 20, 13, '#6b4a2a', 'left');
        }
        // 三种馅长这样，别搞混
        for (var k = 0; k < 3; k++) {
            dumplingArt(120 + k * 160, 366, 19, k, 3);
            text(FILLINGS[k].name, 120 + k * 160, 392, 14, '#5d3324');
        }
        button('go', 210, 408, 180, 42, '开火！');
    }
    function drawLevelup() {
        ctx.fillStyle = 'rgba(43,29,22,.6)'; ctx.fillRect(0, 0, W, H);
        paper(110, 130, 380, 220);
        text('第 ' + S.level + ' 关上齐了', 300, 172, 30, '#8a3f2e', 'center', true);
        text('送了 ' + PLATES[S.level] + ' 盘 · 客人高兴 ' + S.good + ' 盘', 300, 210, 18, '#6b4a2a');
        text('当前 ' + S.score + ' 分 · 剩 ' + S.life + ' 颗心', 300, 238, 18, '#6b4a2a');
        npc(300, 292, 84);
        button('next', 210, 306, 180, 40, '接着干');
    }
    function drawEnd(kind) {
        silkBg(0.92);
        ctx.fillStyle = 'rgba(60,8,4,.5)'; ctx.fillRect(0, 0, W, H);
        paper(84, 48, 432, 384);
        text(kind === 'ending' ? '这一桌齐了！' : '先收工', 300, 86, 32, '#8a3f2e', 'center', true);
        if (kind !== 'ending') text(S.over, 300, 114, 16, '#8a5f33');
        npc(300, 178, 86);
        var rows = [
            ['总分', S.score + ' 分'],
            ['送出的盘子', S.good + ' 盘合格'],
            ['四档进账', S.coins[1] + '/' + S.coins[2] + '/' + S.coins[3] + '/' + S.coins[4] + ' 个'],
            ['浪费扔掉', S.waste + ' 个（-' + S.waste * WASTE_CUT + '）'],
            ['不合格端上去', (S.badGive + S.wrongKind) + ' 个（-' + (S.badGive + S.wrongKind) * WRONG_CUT + '）'],
            ['到的关', '第 ' + S.level + ' 关']
        ];
        for (var i = 0; i < rows.length; i++) {
            text(rows[i][0], 190, 224 + i * 25, 17, '#6b4a2a', 'left');
            text(rows[i][1], 430, 224 + i * 25, 17, '#5d3324', 'right', true);
        }
        text(S.payMsg || '正在入账…', 300, 384, 15, S.payMsg && S.payMsg.indexOf('失败') >= 0 ? '#b03a2e' : '#3f8f3a');
        button('rank', 112, 400, 150, 36, '排行榜');
        button('again', 336, 400, 150, 36, '再来一局');
    }
    function drawRank() {
        board();
        paper(80, 40, 440, 400);
        text('食神饺子会 · 本机榜', 300, 78, 26, '#8a3f2e', 'center', true);
        var list = rankList();
        if (!list.length) text('还没有战绩，先干一局吧', 300, 220, 18, '#6b4a2a');
        for (var i = 0; i < Math.min(8, list.length); i++) {
            var y = 116 + i * 34;
            ctx.fillStyle = i % 2 ? 'rgba(253,236,203,.85)' : 'rgba(255,247,230,.85)';
            rrect(110, y - 14, 380, 30, 8); ctx.fill();
            text((i + 1) + '.', 128, y, 17, '#8a5f33', 'left', true);
            text(String(list[i].uid).slice(0, 8), 156, y, 17, '#5d3324', 'left');
            text('第' + list[i].lv + '关', 350, y, 15, '#8a5f33', 'left');
            text(list[i].score + ' 分', 470, y, 17, '#5d3324', 'right', true);
        }
        button('back', 225, 400, 150, 38, '返回');
    }

    /* ---------------- 主循环 ---------------- */
    var last = 0;
    function loop(ts) {
        var dt = Math.min(0.05, (ts - last) / 1000 || 0.016); last = ts;
        update(dt); render();
        requestAnimationFrame(loop);
    }
    function update(dt) {
        S.pose += dt;
        if (S.toast) { S.toast.t += dt; if (S.toast.t > 1.1) S.toast = null; }
        if (S.note) { S.noteT += dt; if (S.noteT > 6) S.note = null; }
        if (S.shake > 0) S.shake = Math.max(0, S.shake - dt);
        if (S.flip > 0) S.flip = Math.max(0, S.flip - dt);
        if (S.rollT > 0) S.rollT = Math.max(0, S.rollT - dt);
        if (S.mood !== 0) { S.moodT += dt; if (S.moodT > 2.4) S.mood = 0; }
        if (S.scene !== 'play') return;

        if (S.busy > 0) {
            S.busy -= dt;
            if (S.busy <= 0) {
                if (S.pending === 'clear') { S.pending = null; if (S.level >= LEVELS) ending(); else { S.scene = 'levelup'; } }
            }
            return;
        }
        S.time -= dt;
        if (S.time <= 0) { S.time = 0; gameOver('时间到，还有 ' + (PLATES[S.level] - S.delivered) + ' 盘没上'); return; }

        if (S.oven && S.fireNum < 3) {
            S.oven.t += FIRE_RATE[S.fireNum] * dt;
            if (S.oven.t > 130) S.oven.t = 130;
        }
        var p = S.plate;
        if (p) {
            var sp = SPEED[S.level] * (p.state === 'out' ? 1.6 : 1);
            if (p.x < p.to) { p.x = Math.min(p.to, p.x + sp * dt); }
            else if (p.x > p.to) { p.x = Math.max(p.to, p.x - sp * dt); }
            else if (p.state === 'out') { S.plate = null; newPlate(); }
        }
    }
    function render() {
        ctx.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);
        ctx.fillStyle = '#2b1d16'; ctx.fillRect(0, 0, cv.width, cv.height);
        ctx.save();
        ctx.translate(view.ox, view.oy); ctx.scale(view.s, view.s);
        ctx.beginPath(); ctx.rect(0, 0, W, H); ctx.clip();
        REG = {};
        if (S.scene === 'intro') drawIntro();
        else if (S.scene === 'help') drawHelp();
        else if (S.scene === 'levelup') { drawPlay(); drawLevelup(); }
        else if (S.scene === 'over') drawEnd('over');
        else if (S.scene === 'ending') drawEnd('ending');
        else if (S.scene === 'rank') drawRank();
        else drawPlay();
        ctx.restore();
    }
    function drawPlay() {
        board();
        drawStations();
        drawPlate();
        drawCustomer();
        drawHand();
        npc(566, 112, 100, true);
        drawHud();
        drawNote();
    }

    /* ---------------- 起飞 ---------------- */
    newGame(); fit();
    requestAnimationFrame(loop);

    // 自测入口：delete/check_jiaozi_html.js 在 vm 里跑真实函数用
    window.JZ = {
        S: function () { return S; }, newGame: newGame, startLevel: startLevel, newPlate: newPlate,
        gradeOf: gradeOf, take: take, tableTap: tableTap, doRoll: doRoll, ovenTap: ovenTap,
        setFire: setFire, toPlate: toPlate, deliver: deliver, discard: discard, needCount: needCount,
        update: update, tap: tap, render: render, saveRank: saveRank, rankList: rankList,
        TIER_COIN: TIER_COIN, FIRE_RATE: FIRE_RATE, PLATES: PLATES, SECONDS: SECONDS,
        SPEED: SPEED, SLOTS: SLOTS, LIFE: LIFE, BONUS: BONUS, WASTE_CUT: WASTE_CUT, WRONG_CUT: WRONG_CUT
    };
})();
