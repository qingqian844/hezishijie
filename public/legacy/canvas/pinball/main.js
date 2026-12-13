/* 弹珠机 —— 照 2015 年那张原版截图复刻的单机小游戏
 *
 * 画面来源：Desktop/盒子素材/截图/360截图20150207131647372.jpg（374x479）。
 * 元件贴图（靶心 / 蓝叉 / 黄青弹条 / 红顶立柱 / 三种奖品 / 顶部喷嘴）是从那张图上
 * 抠下来的，抠图脚本 delete/pb_extract.py；机身框、绿色盘面、转轮、弹珠、球道彩条
 * 那几个要么在截图里太糊、要么本来就该按任意分辨率清晰，所以照取到的色值程序化重画。
 *
 * 玩点：投币口在机身右下角（截图里那个灰色投币面板）。点一下扣 20 盒币，弹珠从右侧
 * 彩条球道被顶上去、翻过顶端落进盘面，撞元件即时加分，最后掉进底部三个奖袋之一结算。
 * 中间那个袋（金币）最窄、赔得最多。整局只有一个输入：点。
 */
(function (root) {
    'use strict';

    /* ============================ 一、规则（纯数据，给自测用） ============================ */

    var RULE = {
        COST: 20,          // 一颗弹珠的票价（盒币）
        DIV: 60,           // 得分折盒币的除数
        SCORE_CAP: 10,     // 单颗球「盘面得分」最多折多少盒币
        POCKET: [14, 30, 8],   // 左(青豆) / 中(金币) / 右(橙糖) 三个袋的面值
        MAX_PAYOUT: 60,    // 单颗球封顶，防脚本刷
        HIT_COOLDOWN: 0.11 // 同一个元件两次计分的最小间隔（秒）
    };
    var HIT_SCORE = {
        spinner: 20, target: 120, bar: 40, wave: 60, fork: 10, post: 30
    };

    // 一颗球落袋后的结算：返回 {coin, pocket, score}
    function settle(score, pocketIndex) {
        var p = (pocketIndex >= 0 && pocketIndex < RULE.POCKET.length)
            ? RULE.POCKET[pocketIndex] : 0;
        var fromScore = Math.min(RULE.SCORE_CAP, Math.floor(Math.max(0, score) / RULE.DIV));
        return {
            score: Math.max(0, Math.floor(score)),
            pocket: pocketIndex,
            pocketCoin: p,
            scoreCoin: fromScore,
            coin: Math.min(RULE.MAX_PAYOUT, p + fromScore)
        };
    }

    /* ============================ 二、布局（native 截图坐标 → 舞台坐标） ============================ */

    var W = 960, H = 640;
    var S = 1.35, OX = -4.55, OY = -0.75;   // 截图里 native(x,y) 落到舞台的位置
    function nx(x) { return x * S + OX; }
    function ny(y) { return y * S + OY; }
    function np(p) { return [nx(p[0]), ny(p[1])]; }

    // 机身 / 盘面 / 球道 / 底部面板，全部由截图上的边界换算来
    var CAB = { x: nx(33), y: ny(5), w: nx(329) - nx(33), h: ny(470) - ny(5) };
    var PF = { x: nx(62), y: ny(24), w: nx(304) - nx(62), h: ny(406) - ny(24) };
    var LANE = { x: nx(304), y: ny(24), w: nx(322) - nx(304), h: ny(406) - ny(24) };
    var PANEL = { x: CAB.x, y: ny(406), w: CAB.w, h: ny(470) - ny(406) };
    var HUD = { x: CAB.x + CAB.w + 26, y: 40, w: W - (CAB.x + CAB.w + 26) - 24, h: H - 80 };

    var POST_X = [64, 148, 226, 302];      // 底部四根立柱，把底边均分成三个奖袋
    var POST_TOP = 355, POST_BOT = 403;
    var PRIZES = [
        { img: 'prize_green', at: [101, 388], pocket: 0 },
        { img: 'prize_gold', at: [187, 388], pocket: 1 },
        { img: 'prize_orange', at: [263, 388], pocket: 2 }
    ];
    var BALL_R = 10;
    var GRAVITY = 980;
    var REST = 0.46;          // 一般元件的弹性
    var WALL_REST = 0.42;
    var LAUNCH_V = 1180;      // 球道里的初速度
    var MAX_PLAY_TIME = 20;   // 超过这个秒数就强制让球往下掉，别卡住

    // 投币口（截图右下角那块灰色面板）
    var SLOT = { x: nx(264), y: ny(410), w: nx(312) - nx(264), h: ny(468) - ny(410) };

    /* ============================ 三、关卡（元件摆位照截图） ============================ */

    function buildLevel() {
        var els = [];
        function add(kind, o) {
            o.kind = kind;
            o.score = HIT_SCORE[kind] || 0;
            o.t = 0;          // 上次被击中的时间
            o.spin = 0;       // 转轮/靶心的动画量
            o.rot = 0;        // 已累计的自转角度
            o.sleep = 0;      // 弹簧疲劳倒计时
            o.flash = 0;
            els.push(o);
            return o;
        }
        [[100, 71], [150, 71], [216, 71], [266, 71],
        [128, 120], [238, 120],
        [100, 245], [266, 245],
        [100, 311], [150, 311], [216, 311], [266, 311]].forEach(function (p) {
            var q = np(p); add('spinner', { shape: 'circle', x: q[0], y: q[1], r: 11 });
        });
        var tg = np([184, 128]);
        add('target', { shape: 'circle', x: tg[0], y: tg[1], r: 27, big: true });

        [[92, 167, 120, 149], [246, 149, 274, 166]].forEach(function (b, i) {
            add('bar', {
                shape: 'capsule', img: i ? 'bar_cyan' : 'bar_yellow',
                x1: nx(b[0]), y1: ny(b[1]), x2: nx(b[2]), y2: ny(b[3]), r: 9
            });
        });
        [[130, 190, 192, 190], [196, 272, 268, 272]].forEach(function (b) {
            add('wave', {
                shape: 'capsule',
                x1: nx(b[0]), y1: ny(b[1]), x2: nx(b[2]), y2: ny(b[3]), r: 6, kick: 430
            });
        });
        [[232, 228], [112, 330], [276, 330]].forEach(function (p) {
            var q = np(p); add('fork', { shape: 'circle', x: q[0], y: q[1], r: 12, nudge: true });
        });
        POST_X.forEach(function (x) {
            add('post', {
                shape: 'capsule',
                x1: nx(x), y1: ny(POST_TOP + 9), x2: nx(x), y2: ny(POST_BOT), r: 6
            });
        });
        return els;
    }

    // 三根内/外立柱把底边夹成三个袋：落在哪两根柱子之间就是哪个袋。
    // 柱子本身有粗细，所以分界就取柱心，两端再宽出去也只会归进最外侧那个袋。
    function pocketAt(x) {
        var i = 0;
        for (var k = 1; k < POST_X.length - 1; k++) if (x > nx(POST_X[k])) i++;
        return i;
    }

    /* ============================ 四、物理 ============================ */

    function closestOnSeg(px, py, x1, y1, x2, y2) {
        var dx = x2 - x1, dy = y2 - y1;
        var L2 = dx * dx + dy * dy;
        var t = L2 > 0 ? ((px - x1) * dx + (py - y1) * dy) / L2 : 0;
        t = t < 0 ? 0 : t > 1 ? 1 : t;
        return [x1 + dx * t, y1 + dy * t, t];
    }

    // 球与一个静态圆/胶囊；返回 true 表示这帧发生了碰撞
    function hitStatic(b, e, now) {
        var cx, cy;
        if (e.shape === 'circle') { cx = e.x; cy = e.y; }
        else { var q = closestOnSeg(b.x, b.y, e.x1, e.y1, e.x2, e.y2); cx = q[0]; cy = q[1]; }
        var dx = b.x - cx, dy = b.y - cy;
        var rr = b.r + e.r;
        var d2 = dx * dx + dy * dy;
        if (d2 > rr * rr || d2 === 0) return false;
        var d = Math.sqrt(d2), nX = dx / d, nY = dy / d;
        // 顶出去
        b.x = cx + nX * rr; b.y = cy + nY * rr;
        var vn = b.vx * nX + b.vy * nY;
        if (vn < 0) {
            var rest = e.kick && !e.sleep ? 0.72 : REST;
            // 法向反弹 + 切向摩擦 + 只在撞得狠的时候才偏一点。
            // 三个都要：没有摩擦球在角落里永远不收敛，散射无条件加就更糟 ——
            // 之前黄色弹条尖端和左墙之间那个夹角能卡满 40 秒。
            var vnn = -vn * rest;
            var vtx = b.vx - vn * nX, vty = b.vy - vn * nY;
            var ang = (Math.random() * 2 - 1) * (-vn > 90 ? 0.22 : 0.02);
            var cs = Math.cos(ang), sn = Math.sin(ang);
            var ntx = (vtx * cs - vty * sn) * 0.9;
            var nty = (vtx * sn + vty * cs) * 0.9;
            b.vx = vnn * nX + ntx;
            b.vy = vnn * nY + nty;
        }
        if (e.kick && !e.sleep) {           // 弹簧：给一口向上的劲
            e.kicks = (e.kicks || 0) + 1;
            if (e.kicks >= 3) { e.kicks = 0; e.sleep = 1.8; }
            b.vy -= e.kick;
            if (b.vy > -120) b.vy = -e.kick * 0.8;
        }
        if (e.nudge) {                      // 蓝叉：随机往一边拨一下
            b.vx += (Math.random() < 0.5 ? -1 : 1) * 150;
        }
        if (e.sleep > 0) return false;      // 疲劳中的弹簧就是个软垫，不弹也不给分
        if (now - e.t > RULE.HIT_COOLDOWN) {
            e.t = now; e.flash = 1;
            if (e.kind === 'spinner' || e.kind === 'target') { e.spin = 1; e.rot += 1.1; }
            return true;
        }
        return false;
    }

    // 打杆（截图里那根灰色杆 + 黄色齿轮轴）：会绕轴甩，甩到的时候把球弹开
    function hitArm(b, arm) {
        var tipx = arm.px + Math.cos(arm.a) * arm.len;
        var tipy = arm.py + Math.sin(arm.a) * arm.len;
        var q = closestOnSeg(b.x, b.y, arm.px, arm.py, tipx, tipy);
        var cx = q[0], cy = q[1];
        var dx = b.x - cx, dy = b.y - cy;
        var rr = b.r + arm.r, d2 = dx * dx + dy * dy;
        if (d2 > rr * rr || d2 === 0) return false;
        var d = Math.sqrt(d2), nX = dx / d, nY = dy / d;
        b.x = cx + nX * rr; b.y = cy + nY * rr;
        // 接触点随杆转动的线速度
        var rq = Math.sqrt((cx - arm.px) * (cx - arm.px) + (cy - arm.py) * (cy - arm.py));
        var pvx = -Math.sin(arm.a) * arm.w * rq;
        var pvy = Math.cos(arm.a) * arm.w * rq;
        var rvx = b.vx - pvx, rvy = b.vy - pvy;
        var vn = rvx * nX + rvy * nY;
        if (vn < 0) {
            rvx -= (1 + 0.55) * vn * nX;
            rvy -= (1 + 0.55) * vn * nY;
        }
        b.vx = rvx + pvx; b.vy = rvy + pvy;
        return true;
    }

    /* ============================ 五、可导出的纯逻辑（自测直接 require 这一段） ============================ */

    var PB = {
        RULE: RULE, HIT_SCORE: HIT_SCORE, settle: settle, pocketAt: pocketAt,
        buildLevel: buildLevel, hitStatic: hitStatic, hitArm: hitArm,
        closestOnSeg: closestOnSeg, BALL_R: BALL_R,
        layout: { W: W, H: H, CAB: CAB, PF: PF, LANE: LANE, SLOT: SLOT, HUD: HUD }
    };
    root.PB = PB;
    if (typeof module !== 'undefined' && module.exports) module.exports = PB;

    if (typeof document === 'undefined') return;   // Node 里只跑到这儿，留给自测调用

    /* ============================ 六、贴图与音效 ============================ */

    var cv = document.getElementById('stage'), ctx = cv.getContext('2d');
    var hintEl = document.getElementById('hint');
    var view = { s: 1, ox: 0, oy: 0, dpr: 1 };
    var IMG = {};
    ['target', 'fork', 'bar_yellow', 'bar_cyan', 'post',
    'prize_green', 'prize_gold', 'prize_orange', 'nozzle'].forEach(function (n) {
        var i = new Image(); i.src = 'images/' + n + '.png'; IMG[n] = i;
    });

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

    var AC = null;
    function beep(freq, dur, type, vol) {
        try {
            AC = AC || new (window.AudioContext || window.webkitAudioContext)();
            var o = AC.createOscillator(), g = AC.createGain();
            o.type = type || 'triangle'; o.frequency.value = freq;
            g.gain.value = vol === undefined ? 0.06 : vol;
            g.gain.exponentialRampToValueAtTime(0.0008, AC.currentTime + dur);
            o.connect(g); g.connect(AC.destination);
            o.start(); o.stop(AC.currentTime + dur);
        } catch (e) { /* 没音频就算了，不影响玩 */ }
    }

    /* ============================ 七、游戏状态 ============================ */

    var G = {
        state: 'IDLE',      // IDLE 等投币 / READY 有球待发 / PLAY 球在跑 / RESULT 结算横幅
        coin: parseInt(localStorage.getItem('coin'), 10) || 0,
        credit: 0,          // 已投币待发射
        score: 0,
        ball: null,
        els: buildLevel(),
        arm: {
            px: nx(172), py: ny(245), len: 72 * S, r: 8,
            rest: 195 * Math.PI / 180, up: 252 * Math.PI / 180,
            a: 195 * Math.PI / 180, w: 0, swinging: 0
        },
        clock: 0, playTime: 0,
        records: [],        // 最近 5 颗球：{pocket, coin}
        pops: [],           // 飘分
        banner: null,
        payMsg: '',
        laneScroll: 0,
        shake: 0,
        lastStep: 0
    };

    function newBall(where) {
        return {
            x: where === 'lane' ? LANE.x + LANE.w / 2 : PF.x + PF.w - 24,
            y: where === 'lane' ? LANE.y + LANE.h - BALL_R - 6 : PF.y + 20,
            vx: 0, vy: 0, r: BALL_R, inLane: where === 'lane', trail: []
        };
    }

    function syncCoin() {
        if (!window.heziCoin) return;
        // 借 delta=0 只要一次权威余额，右上角和这台机器才不会各说各话
        window.heziCoin.add(0, function (err, c) { if (!err) G.coin = c; });
    }

    function ensureBall() {
        // 只要账上有币、球道里还空着，就补一颗球待发射
        if (G.credit > 0 && !G.ball) { G.ball = newBall('lane'); G.state = 'READY'; }
    }

    function insertCoin() {
        if (G.state === 'PLAY' || G.state === 'RESULT' || G.paying) return;
        if (!window.heziCoin) {
            G.payMsg = '钱包没有连接，不能投币。';
            G.banner={text:G.payMsg,t:0,bad:true};return;
        }
        G.paying=true;
        window.heziCoin.add(-RULE.COST, function (err, c) {
            G.paying=false;
            G.coin = c;
            if (err) {
                G.payMsg = window.heziCoin.msg(err, '投币');
                G.banner = { text: G.payMsg, t: 0, bad: true };
                beep(160, .18, 'square', .05);
                return;
            }
            G.credit++; G.payMsg = '';
            ensureBall();
            beep(880, .09, 'square', .07);
        });
    }

    function launch() {
        if (!G.ball || !G.ball.inLane) return;
        G.ball.vy = -LAUNCH_V;
        G.state = 'PLAY'; G.score = 0; G.playTime = 0; G.stall = 0;
        beep(520, .12, 'sine', .07);
    }

    function swing() {
        var a = G.arm;
        if (a.swinging) return;
        a.swinging = 1; a.w = 0;
        beep(300, .06, 'sawtooth', .04);
    }

    function onTap(x, y) {
        if (x >= SLOT.x - 8 && x <= SLOT.x + SLOT.w + 8 &&
            y >= SLOT.y - 8 && y <= SLOT.y + SLOT.h + 8) { insertCoin(); return; }
        if (G.state === 'IDLE') { insertCoin(); return; }
        if (G.state === 'READY') { launch(); return; }
        if (G.state === 'PLAY') { swing(); return; }
        if (G.state === 'RESULT') return;
    }

    function drain(pocket) {
        var r=settle(G.score,pocket);
        G.credit=Math.max(0,G.credit-1);G.state='RESULT';G.ball=null;G.shake=pocket===1?10:4;
        G.banner={text:'正在等待服务器结算…',t:0};
        var payment=window.heziCoin?window.heziCoin.claimScore(r.coin,{renew:false}):Promise.reject(new Error('api_unavailable'));
        payment.then(function(data){
            G.coin=data.profile.coins;
            G.records.unshift({pocket:pocket,coin:data.reward.coins});if(G.records.length>5)G.records.pop();
            G.banner={text:'服务器已保存 '+data.reward.coins+' 盒币',t:0,good:data.reward.coins>=RULE.COST};
        }).catch(function(error){G.banner={text:window.heziCoin?window.heziCoin.msg(error,'弹珠机结算'):'奖励未保存',t:0,bad:true};})
        .finally(function(){setTimeout(function(){if(G.state!=='RESULT')return;G.banner=null;G.state='IDLE';ensureBall();},2500);});
        beep(pocket===1?1200:720,.22,'triangle',.08);
    }

    /* ============================ 八、推进 ============================ */

    function stepArm(dt) {
        var a = G.arm;
        if (a.swinging) {
            var target = a.up, k = 14;
            var na = a.a + (target - a.a) * Math.min(1, dt * k);
            a.w = (na - a.a) / Math.max(dt, 1e-4);
            a.a = na;
            if (Math.abs(a.a - target) < 0.02) a.swinging = 2;   // 到位，开始回位
        } else if (a.swinging === 2) {
            var na2 = a.a + (a.rest - a.a) * Math.min(1, dt * 7);
            a.w = (na2 - a.a) / Math.max(dt, 1e-4);
            a.a = na2;
            if (Math.abs(a.a - a.rest) < 0.01) { a.swinging = 0; a.w = 0; a.a = a.rest; }
        } else { a.w = 0; }
    }

    function stepBall(dt) {
        var b = G.ball;
        if (!b) return;
        b.vy += GRAVITY * dt;
        var sp = Math.sqrt(b.vx * b.vx + b.vy * b.vy);
        var cap = 1500;
        if (sp > cap) { b.vx *= cap / sp; b.vy *= cap / sp; }
        b.x += b.vx * dt; b.y += b.vy * dt;
        b.trail.push([b.x, b.y]);
        if (b.trail.length > 9) b.trail.shift();

        if (b.inLane) {
            // 球道是一根管子：左右锁死只上下走，冲到顶就翻进盘面
            b.x = LANE.x + LANE.w / 2; b.vx = 0;
            if (b.y < LANE.y + 14) {
                b.inLane = false;
                b.x = PF.x + PF.w - b.r - 14;
                b.y = PF.y + 10;
                b.vx = -140 - Math.random() * 460;   // 翻过顶之后往哪边偏是随机的
                b.vy = 90;
            }
            return;
        }
        // 盘面边界
        if (b.x < PF.x + b.r) { b.x = PF.x + b.r; b.vx = Math.abs(b.vx) * WALL_REST; }
        if (b.x > PF.x + PF.w - b.r) { b.x = PF.x + PF.w - b.r; b.vx = -Math.abs(b.vx) * WALL_REST; }
        if (b.y < PF.y + b.r) { b.y = PF.y + b.r; b.vy = Math.abs(b.vy) * WALL_REST; }

        for (var i = 0; i < G.els.length; i++) {
            if (hitStatic(b, G.els[i], G.clock)) {
                var e = G.els[i];
                G.score += e.score;
                G.pops.push({ x: b.x, y: b.y, v: e.score, t: 0, big: !!e.big });
                beep(e.big ? 1320 : 620 + i * 12, .07, 'square', .05);
                if (e.big) G.shake = 7;
            }
        }
        if (hitArm(b, G.arm)) {
            G.score += 15;
            G.pops.push({ x: b.x, y: b.y, v: 15, t: 0 });
        }
        // 落袋
        if (b.y > PF.y + PF.h - 4) drain(pocketAt(b.x));
    }

    // 兜底：球在两枚钉子中间磨到几乎不动时，随机推它一把，别让玩家干等
    function antiStall(dt) {
        var b = G.ball;
        if (!b || b.inLane) { G.stall = 0; return; }
        if (Math.abs(b.vx) + Math.abs(b.vy) < 42) {
            G.stall = (G.stall || 0) + dt;
            if (G.stall > 0.9) {
                G.stall = 0;
                b.vx += (Math.random() * 2 - 1) * 170;
                b.vy -= 60 + Math.random() * 90;
            }
        } else G.stall = 0;
    }

    function step(dt) {
        G.clock += dt;
        G.laneScroll += dt * (G.ball && G.ball.inLane ? 900 : 26);
        stepArm(dt);
        var pb = G.ball;
        if (G.state === 'PLAY' && pb) {
            G.playTime += dt;
            antiStall(dt);
            if (G.playTime > MAX_PLAY_TIME) pb.vy += 3200 * dt;   // 卡太久，压下去
            stepBall(dt);
        } else if (pb && pb.inLane) {
            pb.x = LANE.x + LANE.w / 2;
            pb.y = LANE.y + LANE.h - pb.r - 6 + Math.sin(G.clock * 6) * 1.5;
        }
        for (var i = G.els.length - 1; i >= 0; i--) {
            var e = G.els[i];
            if (e.flash > 0) e.flash = Math.max(0, e.flash - dt * 3.4);
            if (e.sleep > 0) e.sleep = Math.max(0, e.sleep - dt);
            if (e.spin > 0) { e.spin = Math.max(0, e.spin - dt * 1.6); e.rot += dt * 11 * e.spin; }
        }
        for (var j = G.pops.length - 1; j >= 0; j--) {
            G.pops[j].t += dt; G.pops[j].y -= dt * 46;
            if (G.pops[j].t > 0.95) G.pops.splice(j, 1);
        }
        if (G.banner) G.banner.t += dt;
        if (G.shake > 0) G.shake = Math.max(0, G.shake - dt * 26);
    }

    /* ============================ 九、画 ============================ */

    var GREEN = { base: '#26af69', light: '#2dad62', dark: '#20925e', deep: '#1d7e49' };
    var TEAL = '#0bc4b4', TEAL_D = '#04a68f', BLUE = '#197dbb', BLUE_D = '#0073d2';

    function rr(x, y, w, h, r) {
        ctx.beginPath();
        ctx.moveTo(x + r, y);
        ctx.arcTo(x + w, y, x + w, y + h, r);
        ctx.arcTo(x + w, y + h, x, y + h, r);
        ctx.arcTo(x, y + h, x, y, r);
        ctx.arcTo(x, y, x + w, y, r);
        ctx.closePath();
    }
    function img(n) { return IMG[n] && IMG[n].complete && IMG[n].naturalWidth ? IMG[n] : null; }
    function drawImg(n, cx, cy, w, h, rot) {
        var im = img(n); if (!im) return false;
        ctx.save(); ctx.translate(cx, cy);
        if (rot) ctx.rotate(rot);
        ctx.drawImage(im, -w / 2, -h / 2, w, h);
        ctx.restore(); return true;
    }

    // 盘面：截图里是从底部发散的绿光条
    var plate = null;
    function makePlate() {
        plate = document.createElement('canvas');
        plate.width = Math.round(PF.w); plate.height = Math.round(PF.h);
        var c = plate.getContext('2d');
        c.fillStyle = GREEN.base; c.fillRect(0, 0, plate.width, plate.height);
        var cx = plate.width / 2, cy = plate.height * 1.5;
        for (var i = 0; i < 15; i++) {
            var a0 = -Math.PI * 0.98 + i * (Math.PI * 0.96 / 15);
            c.beginPath(); c.moveTo(cx, cy);
            c.lineTo(cx + Math.cos(a0) * 1400, cy + Math.sin(a0) * 1400);
            c.lineTo(cx + Math.cos(a0 + 0.055) * 1400, cy + Math.sin(a0 + 0.055) * 1400);
            c.closePath();
            c.fillStyle = i % 2 ? GREEN.light : GREEN.dark;
            c.globalAlpha = .55; c.fill();
        }
        c.globalAlpha = 1;
        var g = c.createLinearGradient(0, 0, 0, plate.height);
        g.addColorStop(0, 'rgba(20,90,60,.45)');
        g.addColorStop(.35, 'rgba(0,0,0,0)');
        g.addColorStop(1, 'rgba(20,90,60,.35)');
        c.fillStyle = g; c.fillRect(0, 0, plate.width, plate.height);
    }

    function drawCabinet() {
        // 机身
        ctx.save();
        rr(CAB.x, CAB.y, CAB.w, CAB.h, 22);
        var g = ctx.createLinearGradient(CAB.x, 0, CAB.x + CAB.w, 0);
        g.addColorStop(0, '#12cabb'); g.addColorStop(.5, TEAL); g.addColorStop(1, TEAL_D);
        ctx.fillStyle = g; ctx.fill();
        ctx.lineWidth = 3; ctx.strokeStyle = '#03897b'; ctx.stroke();
        ctx.restore();

        // 顶上的天蓝帽檐
        ctx.fillStyle = BLUE_D;
        rr(CAB.x + 6, CAB.y + 2, CAB.w - 12, 16, 8); ctx.fill();
        ctx.fillStyle = BLUE;
        rr(CAB.x + 10, CAB.y + 4, CAB.w - 20, 9, 5); ctx.fill();

        // 左边一条跑马灯（截图里黄/青交替的圆点）
        var dx = CAB.x + 12;
        for (var i = 0; i < 16; i++) {
            var dy = CAB.y + 34 + i * (CAB.h - 70) / 15;
            ctx.beginPath(); ctx.arc(dx, dy, 4.2, 0, 7);
            ctx.fillStyle = i % 2 ? '#ffe14a' : '#1ebab6'; ctx.fill();
        }
        // 内圈天蓝描边
        ctx.lineWidth = 5; ctx.strokeStyle = BLUE;
        rr(PF.x - 8, PF.y - 8, PF.w + 8 + LANE.w + 8, PF.h + 16, 12); ctx.stroke();
    }

    function drawField() {
        if (!plate) makePlate();
        ctx.drawImage(plate, PF.x, PF.y);
        // 顶部四个喷嘴（截图里粉白条纹的小圆筒），压在转轮正上方
        [95, 145, 224, 273].forEach(function (x) {
            drawImg('nozzle', nx(x), ny(36), 30, 34);
        });
    }

    function drawLane() {
        ctx.save();
        rr(LANE.x, LANE.y, LANE.w, LANE.h, 8); ctx.clip();
        ctx.fillStyle = '#ffeff0'; ctx.fillRect(LANE.x, LANE.y, LANE.w, LANE.h);
        ctx.strokeStyle = '#ee7095'; ctx.lineWidth = 9;
        var off = (G.laneScroll % 34);
        for (var y = LANE.y - 40; y < LANE.y + LANE.h + 40; y += 34) {
            ctx.beginPath();
            ctx.moveTo(LANE.x - 6, y + off);
            ctx.lineTo(LANE.x + LANE.w + 6, y + off - 22);
            ctx.stroke();
        }
        ctx.restore();
        ctx.strokeStyle = 'rgba(3,137,123,.8)'; ctx.lineWidth = 2;
        rr(LANE.x, LANE.y, LANE.w, LANE.h, 8); ctx.stroke();
    }

    function drawEl(e) {
        var hot = e.flash;
        if (e.kind === 'spinner') {
            ctx.save(); ctx.translate(e.x, e.y);
            ctx.rotate(e.rot);
            ctx.beginPath(); ctx.arc(0, 0, e.r, 0, 7);
            ctx.fillStyle = hot > 0 ? '#cfc6c2' : '#a49c9a'; ctx.fill();
            ctx.lineWidth = 2; ctx.strokeStyle = '#6f6b68'; ctx.stroke();
            ctx.fillStyle = GREEN.base;
            for (var k = 0; k < 4; k++) {
                var a = k * Math.PI / 2 + Math.PI / 4;
                ctx.save(); ctx.rotate(a);
                ctx.beginPath(); ctx.arc(e.r * .48, 0, e.r * .27, 0, 7);
                ctx.fill(); ctx.restore();
            }
            ctx.beginPath(); ctx.arc(0, 0, e.r * .17, 0, 7);
            ctx.fillStyle = '#7d7873'; ctx.fill();
            ctx.restore();
        } else if (e.kind === 'target') {
            var sc = 1 + hot * .12;
            if (hot > 0) {
                ctx.save(); ctx.globalAlpha = hot * .5;
                ctx.beginPath(); ctx.arc(e.x, e.y, e.r * 1.5, 0, 7);
                ctx.fillStyle = '#fff2a8'; ctx.fill(); ctx.restore();
            }
            if (!drawImg('target', e.x, e.y, e.r * 2 * sc, e.r * 2 * sc)) {
                ctx.beginPath(); ctx.arc(e.x, e.y, e.r, 0, 7);
                ctx.fillStyle = '#e8341c'; ctx.fill();
            }
        } else if (e.kind === 'fork') {
            if (hot > 0) {
                ctx.save(); ctx.globalAlpha = hot * .55;
                ctx.beginPath(); ctx.arc(e.x, e.y, e.r * 1.7, 0, 7);
                ctx.fillStyle = '#7fe3ff'; ctx.fill(); ctx.restore();
            }
            if (!drawImg('fork', e.x, e.y, e.r * 3.1, e.r * 2.8)) {
                ctx.beginPath(); ctx.arc(e.x, e.y, e.r, 0, 7); ctx.fillStyle = '#28b6f0'; ctx.fill();
            }
        } else if (e.kind === 'bar') {
            var cx = (e.x1 + e.x2) / 2, cy = (e.y1 + e.y2) / 2;
            var ang = Math.atan2(e.y2 - e.y1, e.x2 - e.x1);
            var len = Math.sqrt(Math.pow(e.x2 - e.x1, 2) + Math.pow(e.y2 - e.y1, 2)) * 1.42;
            if (!drawImg(e.img, cx, cy, len, len * 0.42, ang)) {
                ctx.lineCap = 'round'; ctx.lineWidth = e.r * 2;
                ctx.strokeStyle = e.img === 'bar_yellow' ? '#ffcf2e' : '#28dcf0';
                ctx.beginPath(); ctx.moveTo(e.x1, e.y1); ctx.lineTo(e.x2, e.y2); ctx.stroke();
            }
        } else if (e.kind === 'wave') {
            ctx.save();
            ctx.strokeStyle = hot > 0 ? '#d7fffb' : '#3ff0e0';
            ctx.lineWidth = 3 + hot * 2; ctx.lineCap = 'round';
            ctx.beginPath();
            var n = 9, dx = (e.x2 - e.x1) / n;
            ctx.moveTo(e.x1, e.y1);
            for (var i = 1; i <= n; i++) {
                var xx = e.x1 + dx * i;
                var amp = (i % 2 ? -1 : 1) * (7 + hot * 5);
                ctx.lineTo(xx - dx / 2, e.y1 + amp);
                ctx.lineTo(xx, e.y1);
            }
            ctx.stroke(); ctx.restore();
        } else if (e.kind === 'post') {
            var topY = e.y1 - 9;
            if (!drawImg('post', (e.x1 + e.x2) / 2, (topY + e.y2) / 2, 15, (e.y2 - topY))) {
                ctx.strokeStyle = '#00fff6'; ctx.lineWidth = 7;
                ctx.beginPath(); ctx.moveTo(e.x1, topY); ctx.lineTo(e.x1, e.y2); ctx.stroke();
            }
            if (hot > 0) {
                ctx.save(); ctx.globalAlpha = hot * .7;
                ctx.beginPath(); ctx.arc(e.x1, topY, 12, 0, 7);
                ctx.fillStyle = '#fff'; ctx.fill(); ctx.restore();
            }
        }
    }

    function drawArm() {
        var a = G.arm;
        var tipx = a.px + Math.cos(a.a) * a.len, tipy = a.py + Math.sin(a.a) * a.len;
        ctx.save();
        ctx.lineCap = 'round';
        ctx.strokeStyle = 'rgba(20,60,45,.35)'; ctx.lineWidth = a.r * 2 + 5;
        ctx.beginPath(); ctx.moveTo(a.px + 3, a.py + 5); ctx.lineTo(tipx + 3, tipy + 5); ctx.stroke();
        ctx.strokeStyle = '#8d8f7e'; ctx.lineWidth = a.r * 2;
        ctx.beginPath(); ctx.moveTo(a.px, a.py); ctx.lineTo(tipx, tipy); ctx.stroke();
        ctx.strokeStyle = '#b9b8a3'; ctx.lineWidth = a.r * 0.9;
        ctx.beginPath(); ctx.moveTo(a.px, a.py - 1.5); ctx.lineTo(tipx, tipy - 1.5); ctx.stroke();
        // 端头的小球
        ctx.beginPath(); ctx.arc(tipx, tipy, a.r + 2, 0, 7);
        ctx.fillStyle = '#ff9b21'; ctx.fill();
        ctx.lineWidth = 2; ctx.strokeStyle = '#c96f00'; ctx.stroke();
        // 齿轮轴
        ctx.translate(a.px, a.py); ctx.rotate(a.a);
        ctx.fillStyle = '#feaf00';
        ctx.beginPath();
        for (var i = 0; i < 10; i++) {
            var ang = i * Math.PI / 5;
            var rr2 = i % 2 ? 8 : 12;
            ctx[i ? 'lineTo' : 'moveTo'](Math.cos(ang) * rr2, Math.sin(ang) * rr2);
        }
        ctx.closePath(); ctx.fill();
        ctx.strokeStyle = '#b87c00'; ctx.lineWidth = 1.6; ctx.stroke();
        ctx.beginPath(); ctx.arc(0, 0, 4, 0, 7);
        ctx.fillStyle = '#fff3c4'; ctx.fill();
        ctx.restore();
    }

    function drawPockets() {
        // 三个袋口：奖品贴图 + 底下的亮条
        for (var i = 0; i < PRIZES.length; i++) {
            var p = np(PRIZES[i].at);
            var w = 56, h = 44;
            if (!drawImg(PRIZES[i].img, p[0], p[1], w, h)) {
                ctx.beginPath(); ctx.arc(p[0], p[1], 20, 0, 7);
                ctx.fillStyle = ['#7ed321', '#ffc21a', '#ff9a5a'][i]; ctx.fill();
            }
        }
    }

    function drawBall() {
        var b = G.ball; if (!b) return;
        for (var i = 0; i < b.trail.length; i++) {
            ctx.globalAlpha = i / b.trail.length * .3;
            ctx.beginPath(); ctx.arc(b.trail[i][0], b.trail[i][1], b.r * (0.5 + i / b.trail.length * 0.5), 0, 7);
            ctx.fillStyle = '#ffd27a'; ctx.fill();
        }
        ctx.globalAlpha = 1;
        var g = ctx.createRadialGradient(b.x - 3, b.y - 4, 1, b.x, b.y, b.r);
        g.addColorStop(0, '#fff6df'); g.addColorStop(.45, '#ffb644'); g.addColorStop(1, '#d97a06');
        ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, 7); ctx.fillStyle = g; ctx.fill();
        ctx.lineWidth = 1.6; ctx.strokeStyle = 'rgba(120,60,0,.55)'; ctx.stroke();
    }

    function drawPanel() {
        // 底部面板：盒币 + 5 个记录灯 + 投币口
        ctx.fillStyle = TEAL;
        rr(PANEL.x + 4, PANEL.y + 4, PANEL.w - 8, PANEL.h - 10, 10); ctx.fill();
        ctx.fillStyle = '#0b7d72'; ctx.font = '17px "YouYuan","Microsoft YaHei",sans-serif';
        ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
        ctx.fillText('盒币:' + G.coin, PANEL.x + 16, PANEL.y + PANEL.h / 2 + 2);

        for (var i = 0; i < 5; i++) {
            var x = PANEL.x + 108 + i * 26, y = PANEL.y + PANEL.h / 2 - 11;
            var rec = G.records[i];
            ctx.fillStyle = rec ? ['#8ee04a', '#ffc21a', '#ff9a5a'][rec.pocket] || '#0f9c8f' : '#0f9c8f';
            rr(x, y, 18, 22, 4); ctx.fill();
            ctx.strokeStyle = '#0b7d72'; ctx.lineWidth = 2; rr(x, y, 18, 22, 4); ctx.stroke();
            if (rec) {
                ctx.fillStyle = '#0b5f57'; ctx.font = '11px sans-serif'; ctx.textAlign = 'center';
                ctx.fillText('+' + rec.coin, x + 9, y + 11);
            }
        }
        drawCoinSlot();
    }

    function drawCoinSlot() {
        var pulse = G.state === 'IDLE' ? (Math.sin(G.clock * 5) + 1) / 2 : 0;
        ctx.save();
        if (pulse) { ctx.shadowColor = '#ffe14a'; ctx.shadowBlur = 6 + pulse * 14; }
        ctx.fillStyle = '#a79a8a';
        rr(SLOT.x, SLOT.y, SLOT.w, SLOT.h, 6); ctx.fill();
        ctx.strokeStyle = '#6f6558'; ctx.lineWidth = 2.5; rr(SLOT.x, SLOT.y, SLOT.w, SLOT.h, 6); ctx.stroke();
        ctx.fillStyle = '#8d8272';
        rr(SLOT.x + 5, SLOT.y + 5, SLOT.w - 10, SLOT.h - 10, 4); ctx.fill();
        // 竖着的投币缝 + 一枚探出头的金币
        ctx.fillStyle = '#3b3327';
        rr(SLOT.x + SLOT.w / 2 - 4, SLOT.y + 9, 8, SLOT.h - 20, 4); ctx.fill();
        var cy = SLOT.y + SLOT.h / 2 + (G.state === 'IDLE' ? Math.sin(G.clock * 5) * 2 : 0);
        ctx.beginPath(); ctx.ellipse(SLOT.x + SLOT.w / 2, cy, 6, 11, 0, 0, 7);
        ctx.fillStyle = '#ffd21a'; ctx.fill();
        ctx.strokeStyle = '#b88600'; ctx.lineWidth = 1.6; ctx.stroke();
        ctx.restore();
        ctx.fillStyle = '#0b7d72'; ctx.font = '12px "YouYuan",sans-serif';
        ctx.textAlign = 'right';
        ctx.fillText('投币 ' + RULE.COST, SLOT.x - 12, SLOT.y + SLOT.h / 2);
    }

    function drawHud() {
        ctx.save();
        rr(HUD.x, HUD.y, HUD.w, HUD.h, 14);
        ctx.fillStyle = 'rgba(255,255,255,.09)'; ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,.22)'; ctx.lineWidth = 2; ctx.stroke();
        ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
        var x = HUD.x + 18, y = HUD.y + 26;
        ctx.fillStyle = '#ffe9a8'; ctx.font = '20px "YouYuan","Microsoft YaHei",sans-serif';
        ctx.fillText('弹珠机', x, y); y += 30;
        ctx.fillStyle = '#d8fff6'; ctx.font = '13px "YouYuan",sans-serif';
        var lines = [
            '投一次币 ' + RULE.COST + ' 盒币，掉进哪个袋就按哪个袋赔。',
            '盘面得分每 ' + RULE.DIV + ' 分再折 1 盒币（一颗球最多折 ' + RULE.SCORE_CAP + '）。',
            '整台机器只有一个动作：点一下。'
        ];
        lines.forEach(function (t) { ctx.fillText(t, x, y); y += 19; });
        y += 8;
        var rows = [['青豆袋 · 左', RULE.POCKET[0], '#8ee04a'],
        ['金币袋 · 中', RULE.POCKET[1], '#ffc21a'],
        ['橙糖袋 · 右', RULE.POCKET[2], '#ff9a5a']];
        rows.forEach(function (r) {
            ctx.beginPath(); ctx.arc(x + 7, y, 7, 0, 7); ctx.fillStyle = r[2]; ctx.fill();
            ctx.fillStyle = '#eafff9'; ctx.font = '14px "YouYuan",sans-serif';
            ctx.fillText(r[0], x + 22, y);
            ctx.textAlign = 'right'; ctx.fillText('+' + r[1], HUD.x + HUD.w - 18, y);
            ctx.textAlign = 'left'; y += 22;
        });
        y += 6;
        ctx.fillStyle = '#bfe9e0'; ctx.font = '12px "YouYuan",sans-serif';
        ['转轮 +' + HIT_SCORE.spinner + '　立柱 +' + HIT_SCORE.post,
            '弹条 +' + HIT_SCORE.bar + '　弹簧 +' + HIT_SCORE.wave,
            '红靶 +' + HIT_SCORE.target + '（打中它才回本）'].forEach(function (t) {
                ctx.fillText(t, x, y); y += 17;
            });
        y += 10;
        ctx.fillStyle = '#fff'; ctx.font = '16px "YouYuan",sans-serif';
        ctx.fillText('本局得分  ' + G.score, x, y); y += 22;
        ctx.font = '13px "YouYuan",sans-serif';
        ctx.fillStyle = G.credit > 0 ? '#ffe14a' : '#9fd8cf';
        ctx.fillText('待发射的弹珠  ' + G.credit + ' 颗', x, y);
        if (G.payMsg) {
            y += 24; ctx.fillStyle = '#ffb4a8'; ctx.font = '12px "YouYuan",sans-serif';
            ctx.fillText(G.payMsg, x, y);
        }
        ctx.restore();
    }

    function drawPops() {
        ctx.save(); ctx.textAlign = 'center';
        G.pops.forEach(function (p) {
            var k = 1 - p.t / 0.95;
            ctx.globalAlpha = Math.max(0, k);
            ctx.font = (p.big ? 'bold 22px' : '14px') + ' "YouYuan",sans-serif';
            ctx.fillStyle = p.big ? '#fff06a' : '#ffffff';
            ctx.strokeStyle = 'rgba(20,60,45,.7)'; ctx.lineWidth = 3;
            ctx.strokeText('+' + p.v, p.x, p.y);
            ctx.fillText('+' + p.v, p.x, p.y);
        });
        ctx.restore();
    }

    function drawBanner() {
        var b = G.banner; if (!b) return;
        var k = Math.min(1, b.t * 5);
        ctx.save();
        ctx.globalAlpha = k;
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        var cx = CAB.x + CAB.w / 2, cy = PF.y + PF.h * .42;
        ctx.font = 'bold 22px "YouYuan","Microsoft YaHei",sans-serif';
        var w = ctx.measureText(b.text).width + 34;
        rr(cx - w / 2, cy - 24, w, 48, 12);
        ctx.fillStyle = b.bad ? 'rgba(120,20,20,.88)' : 'rgba(10,70,60,.9)'; ctx.fill();
        ctx.strokeStyle = b.bad ? '#ff8f7a' : (b.good ? '#ffe14a' : '#8fe6d6');
        ctx.lineWidth = 2.5; ctx.stroke();
        ctx.fillStyle = b.bad ? '#ffd7cf' : (b.good ? '#fff2a8' : '#eafff9');
        ctx.fillText(b.text, cx, cy + 1);
        ctx.restore();
    }

    function drawHintArrow() {
        if (G.state !== 'IDLE' && G.state !== 'READY') return;
        var to = G.state === 'IDLE'
            ? { x: SLOT.x + SLOT.w / 2, y: SLOT.y - 58, t: '点这里投币' }
            : { x: LANE.x + LANE.w / 2, y: LANE.y + LANE.h - 70, t: '点一下发射' };
        var bob = Math.sin(G.clock * 4) * 4;
        ctx.save();
        ctx.globalAlpha = .95; ctx.textAlign = 'center';
        ctx.fillStyle = '#ffe14a'; ctx.font = '14px "YouYuan",sans-serif';
        ctx.lineWidth = 3.5; ctx.strokeStyle = 'rgba(0,60,50,.75)';
        ctx.strokeText(to.t, to.x, to.y - 12 + bob);
        ctx.fillText(to.t, to.x, to.y - 12 + bob);
        ctx.beginPath();
        ctx.moveTo(to.x, to.y + bob); ctx.lineTo(to.x - 7, to.y - 10 + bob); ctx.lineTo(to.x + 7, to.y - 10 + bob);
        ctx.closePath(); ctx.fill();
        ctx.restore();
    }

    function render() {
        var iw = cv.width / view.dpr, ih = cv.height / view.dpr;
        ctx.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);
        var bg = ctx.createLinearGradient(0, 0, 0, ih);
        bg.addColorStop(0, '#0f6f6a'); bg.addColorStop(1, '#0a4f52');
        ctx.fillStyle = bg; ctx.fillRect(0, 0, iw, ih);

        ctx.save();
        ctx.translate(view.ox + (Math.random() - .5) * G.shake, view.oy + (Math.random() - .5) * G.shake);
        ctx.scale(view.s, view.s);

        drawCabinet();
        drawField();
        drawLane();
        G.els.forEach(drawEl);
        drawArm();
        drawPockets();
        drawBall();
        drawPops();
        drawHintArrow();
        drawPanel();
        drawHud();
        drawBanner();
        ctx.restore();
    }

    /* ============================ 十、输入与主循环 ============================ */

    function toStage(ev) {
        var r = cv.getBoundingClientRect();
        var p = (ev.touches && ev.touches[0]) || ev;
        return [(p.clientX - r.left - view.ox) / view.s, (p.clientY - r.top - view.oy) / view.s];
    }
    cv.addEventListener('mousedown', function (e) { var p = toStage(e); onTap(p[0], p[1]); e.preventDefault(); });
    cv.addEventListener('touchstart', function (e) { var p = toStage(e); onTap(p[0], p[1]); e.preventDefault(); }, { passive: false });
    window.addEventListener('keydown', function (e) {
        if (e.code === 'Space' || e.code === 'Enter') {
            e.preventDefault();
            if (G.state === 'IDLE') insertCoin();
            else if (G.state === 'READY') launch();
            else if (G.state === 'PLAY') swing();
        }
    });

    var last = 0;
    function loop(ts) {
        if (!last) last = ts;
        var dt = Math.min(0.05, (ts - last) / 1000); last = ts;
        // 固定小步长，球快的时候也不会穿模
        var acc = dt;
        while (acc > 0) { var s = Math.min(1 / 120, acc); step(s); acc -= s; }
        render();
        requestAnimationFrame(loop);
    }

    fit(); syncCoin(); requestAnimationFrame(loop);

    // 取景复核用：index.html?demo=1 会自己连续投币发射，方便无头截图拍到球在盘面里的样子
    if (typeof location !== 'undefined' && /demo=1/.test(location.search || '')) {
        var dq = 0;
        // 无头截图里 requestAnimationFrame 不一定出帧，这里自己推时间，保证能拍到球在盘面中
        setInterval(function () {
            for (var k = 0; k < 10; k++) step(1 / 120);
            render();
        }, 80);
        setInterval(function () {
            if (++dq > 30) return;
            if (G.state === 'READY') launch();
            else if (G.state === 'IDLE') insertCoin();
            else if (G.state === 'PLAY' && Math.random() < 0.6) swing();
        }, 800);
    }

    // 自测入口：delete/test_pinball.js 用一套 DOM 桩把上面这段跑起来，
    // 靠这几个钩子推进时间、读状态，验证「球一定能落袋、结算一定对」。
    PB.debug = {
        G: G, step: step, onTap: onTap, insertCoin: insertCoin, launch: launch,
        swing: swing, drain: drain, newBall: newBall, render: render, settleAll: settle
    };
})(typeof window !== 'undefined' ? window : globalThis);
