import {ANTGUARD_RULES as RULE,PHYS,ITEM_SCORE,ITEM_NAME,LEVELS,ENEMY,rng,settle} from './antguard-engine.mjs';
import {createAntguardClient} from './antguard-client.mjs?v=video-673';
/* Original canvas presentation retained. The shared deterministic engine owns
 * all physics; only the server replays controls and commits wallet rewards. */
(function(root){'use strict';
    const clamp=(v,a,b)=>v<a?a:v>b?b:v;
    const payPlan=score=>({...settle(score),pending:true,coin:0});
    const AG={RULE,PHYS,ITEM_SCORE,ITEM_NAME,LEVELS,ENEMY,version:RULE.version};root.AG=AG;
    let transport=null,disposed=false,raf=0,assetsLeft=4,artFailed=false;
    const heldKeys=new Set(),padPointers=new Map();
    const parentBindings=[];
    /* ============================ 五、表现层 ============================ */

    var T = PHYS.TILE, VW = PHYS.VIEW_W, VH = PHYS.VIEW_H;
    var RIG = {   // delete/antguard_src/prep_sprites.py 量出来的分件锚点（相对脚底中心，CSS px）
        dpr: 2,
        helmet: { w: 52.5, h: 39, cx: 0.42, by: -15 },
        spring: { w: 46.5, h: 12, cx: 1.42, by: -6.5 },
        base:   { w: 31.5, h: 8.5, cx: -0.58, by: 0 },
        // 素材本身朝哪边：p3 那张白头盔的**面罩开口在左、红色侧灯在右**，所以原图是朝左的（-1）。
        // 场上 face=1 表示往右走 → 必须水平翻过来才面朝右；下面的分件锚点是按原图量的，
        // 整块 ctx.scale(-1,1) 一起镜像，cx 的符号自动跟着翻，不用改数值。
        faceArt: -1
    };
    var PAL = {
        wall1: '#3c1414', wall2: '#502828', wall3: '#64283c',
        ledge: '#d87884', ledgeDark: '#a85460', ledgeEdge: '#4a1e2a',
        dirt: '#6b4630', dirtDark: '#43281a', dirtLite: '#8a5c3e',
        acid: '#9fd94a', acidDeep: '#4d7a18',
        gold: '#fbd31a', warn: '#ff6b52'
    };

    var cv = document.getElementById('stage'), ctx = cv.getContext('2d');
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    cv.width = VW * dpr; cv.height = VH * dpr;
    cv.style.width = VW + 'px'; cv.style.height = VH + 'px';

    var IMG = {};
    function loadImg(src, key, cb) {
        var im = new Image();
        im.onload = function () { IMG[key] = im; assetsLeft--; if (cb) cb(); refreshControls(); };
        im.onerror = function () { IMG[key] = null; assetsLeft--; artFailed=true; if (cb) cb(); refreshControls(); };
        im.src = src;
    }
    loadImg('images/hero_helmet.png', 'helmet');
    loadImg('images/hero_spring.png', 'spring');
    loadImg('images/hero_base.png', 'base');
    loadImg('images/hero_full.png', 'full', function () { if (S && S.mode === 'intro') drawCardArt(); });

    var S = null;   // 运行状态
    function freshState() {
        return {
            mode: 'intro', levelIdx: 0, lv: null, score: 0, best: readBest(),
            lives: RULE.START_LIVES, coins: 0, coinMsg: '',
            player: null, bridges: [], shots: [], parts: [], pops: [],
            enemies: [], items: [], plan: null,
            camY: 0, shake: 0, waterY: 0, waterDelay: 0, waterOn: false, waterSpd: 0,
            frame: 0, clearT: 0, banner: null, playCoin: 0,
            maxBr: PHYS.MAX_BR, boost: 0, killed: 0
        };
    }
    function readBest() {
        try { return parseInt(localStorage.getItem('antBest'), 10) || 0; } catch (e) { return 0; }
    }
    function writeBest(v) { try { localStorage.setItem('antBest', String(Math.max(0, v | 0))); } catch (e) {} }

    function activeBridges(){return S?.bridges?.filter(b=>b.life>0).length||0;}
    /* ============================ 六、绘制 ============================ */

    var bgPat = null, tunnels = [];
    function buildBackdrop() {
        var t = document.createElement('canvas'); t.width = t.height = 256;
        var c = t.getContext('2d'), r = rng(S.lv.seed ^ 0x51ed);
        c.fillStyle = PAL.wall2; c.fillRect(0, 0, 256, 256);
        for (var i = 0; i < 260; i++) {
            var x = r() * 256, y = r() * 256, rad = 2 + r() * 9;
            c.fillStyle = [PAL.wall1, PAL.wall3, '#5f3130', '#452020'][Math.floor(r() * 4)];
            c.globalAlpha = 0.35 + r() * 0.4;
            for (var k = 0; k < 4; k++) {   // 画四次让它无缝
                c.beginPath(); c.arc(x + (k % 2 ? 256 : 0) - 128, y + (k > 1 ? 256 : 0) - 128, rad, 0, 6.3); c.fill();
                c.beginPath(); c.arc(x, y, rad, 0, 6.3); c.fill();
            }
        }
        c.globalAlpha = 1;
        bgPat = ctx.createPattern(t, 'repeat');
        tunnels = [];
        for (var j = 0; j < 46; j++) {
            tunnels.push({ x: r() * VW, y: r() * S.lv.heightPx, rx: 26 + r() * 70, ry: 14 + r() * 34, a: 0.25 + r() * 0.4 });
        }
    }
    function drawBackdrop() {
        ctx.save();
        ctx.fillStyle = bgPat || PAL.wall2;
        ctx.translate(0, -(S.camY % 256));
        ctx.fillRect(0, S.camY % 256 - 1, VW, VH + 258);
        ctx.restore();
        ctx.save();
        for (var i = 0; i < tunnels.length; i++) {
            var tu = tunnels[i], sy = tu.y - S.camY;
            if (sy < -120 || sy > VH + 120) continue;
            ctx.globalAlpha = tu.a; ctx.fillStyle = '#26100f';
            ctx.beginPath(); ctx.ellipse(tu.x, sy, tu.rx, tu.ry, 0, 0, 6.3); ctx.fill();
            ctx.globalAlpha = tu.a * 0.5; ctx.fillStyle = '#7a4038';
            ctx.beginPath(); ctx.ellipse(tu.x, sy - tu.ry * 0.55, tu.rx * 0.86, tu.ry * 0.4, 0, 0, 6.3); ctx.fill();
        }
        ctx.globalAlpha = 1;
        // 越深越暗
        var grd = ctx.createLinearGradient(0, 0, 0, VH);
        var depth = 1 - S.camY / Math.max(1, S.lv.heightPx - VH);
        grd.addColorStop(0, 'rgba(20,6,10,' + (0.30 * depth).toFixed(3) + ')');
        grd.addColorStop(1, 'rgba(20,6,10,' + (0.05 + 0.3 * depth).toFixed(3) + ')');
        ctx.fillStyle = grd; ctx.fillRect(0, 0, VW, VH);
        ctx.restore();
    }
    function drawBlocks() {
        var b = S.lv.blocks;
        for (var i = 0; i < b.length; i++) {
            var r = b[i], sy = r.y - S.camY;
            if (sy > VH || sy + r.h < 0) continue;
            ctx.fillStyle = PAL.dirt; ctx.fillRect(r.x, sy, r.w, r.h);
            ctx.fillStyle = PAL.dirtDark;
            for (var k = 0; k < r.w * r.h / 900; k++) {
                var px = r.x + ((k * 97) % r.w), py = sy + ((k * 61) % r.h);
                ctx.fillRect(px, py, 5, 4);
            }
            ctx.fillStyle = PAL.dirtLite;
            if (r.h === T) ctx.fillRect(r.x, sy, r.w, 4);
            ctx.strokeStyle = '#2a140c'; ctx.lineWidth = 2; ctx.strokeRect(r.x + 1, sy + 1, r.w - 2, r.h - 2);
        }
    }
    function drawPlats() {
        for (var i = 0; i < S.lv.plats.length; i++) {
            var p = S.lv.plats[i], sy = p.y - S.camY;
            if (sy > VH + 20 || sy < -30) continue;
            ctx.fillStyle = PAL.ledgeDark;
            roundRect(p.x, sy + 3, p.w, 15, 5); ctx.fill();
            ctx.fillStyle = PAL.ledge;
            roundRect(p.x, sy, p.w, 11, 5); ctx.fill();
            ctx.fillStyle = 'rgba(255,255,255,.35)';
            ctx.fillRect(p.x + 6, sy + 2, Math.max(6, p.w - 12), 2);
            ctx.fillStyle = PAL.ledgeEdge;
            for (var k = 0; k < p.w / 34; k++) ctx.fillRect(p.x + 10 + k * 34, sy + 8, 8, 3);
        }
    }
    function roundRect(x, y, w, h, r) {
        ctx.beginPath();
        ctx.moveTo(x + r, y);
        ctx.arcTo(x + w, y, x + w, y + h, r);
        ctx.arcTo(x + w, y + h, x, y + h, r);
        ctx.arcTo(x, y + h, x, y, r);
        ctx.arcTo(x, y, x + w, y, r);
        ctx.closePath();
    }
    var BANDS = ['#e8483c', '#f28a1e', '#f5d42a', '#4ec063', '#3f8fe8', '#5b3fd0', '#a03fb8'];
    function drawBridges() {
        for (var i = 0; i < S.bridges.length; i++) {
            var br = S.bridges[i];
            ctx.save(); ctx.globalAlpha = Math.max(0, Math.min(1, br.alpha));
            for (var j = 0; j < br.segs.length; j++) {
                var sg = br.segs[j], sy = sg.y - S.camY;
                if (sy < -40 || sy > VH + 40) continue;
                var w = PHYS.SEG_W + 1;
                ctx.fillStyle = 'rgba(0,0,0,.28)';
                ctx.fillRect(sg.x - w / 2 - 1, sy - 8, w + 2, 18);
                for (var b = 0; b < 7; b++) {
                    ctx.fillStyle = BANDS[b];
                    ctx.fillRect(sg.x - w / 2, sy - 7 + b * 2, w, 2);
                }
                ctx.fillStyle = 'rgba(255,255,255,.55)';
                ctx.fillRect(sg.x - w / 2, sy - 8, w, 1);
            }
            ctx.restore();
        }
    }
    function drawPlayer() {
        var p = S.player, x = p.x + p.w / 2, y = p.y + p.h - S.camY;
        // 影子
        ctx.save(); ctx.globalAlpha = 0.25; ctx.fillStyle = '#000';
        ctx.beginPath(); ctx.ellipse(x, y + 1, 16, 4, 0, 0, 6.3); ctx.fill(); ctx.restore();
        var run = Math.abs(p.vx) > 0.4 && p.onGround;
        // bob 只把头盔往下颠，从不往上抬，否则头盔和弹簧之间会开缝
        var bob = run ? Math.abs(Math.sin(p.anim * 2.2)) * 1.8 : 0.9 + Math.sin(S.frame * 0.06) * 0.9;
        var ext = Math.max(0, p.stretch * 0.34) + (p.vy < 0 ? 0.14 : 0);
        var squash = Math.min(0.45, Math.max(0, p.droop * 0.22));
        var sp = RIG.spring, he = RIG.helmet;
        var sh = sp.h * (1 + ext - squash);
        var hy = he.by - (sh - sp.h) + bob;
        ctx.save();
        ctx.translate(x, y);
        // 原图朝左（RIG.faceArt=-1），所以「往右走」这一档才要翻 —— 写成乘积，
        // 以后换一张朝右的素材只改 faceArt 一个数，别在这儿改符号。
        if (p.face * RIG.faceArt < 0) ctx.scale(-1, 1);
        if (p.inv > 0 && (p.inv % 8) < 4) ctx.globalAlpha = 0.45;
        // 底座钉在地面，弹簧底边钉在底座上、只向上伸缩
        if (IMG.base) ctx.drawImage(IMG.base, RIG.base.cx - RIG.base.w / 2, RIG.base.by - RIG.base.h, RIG.base.w, RIG.base.h);
        if (IMG.spring) ctx.drawImage(IMG.spring, sp.cx - sp.w / 2, sp.by - sh, sp.w, sh);
        ctx.save();
        ctx.translate(0, hy - he.h / 2);
        ctx.rotate((run ? Math.sin(p.anim * 2.2) * 0.05 : 0) + (p.anim > 0 && p.cd > PHYS.SHOOT_CD - 8 ? 0.12 : 0));
        if (IMG.helmet) ctx.drawImage(IMG.helmet, he.cx - he.w / 2, -he.h / 2, he.w, he.h);
        ctx.restore();
        ctx.restore();
        if (p.anim > 0 && p.cd > PHYS.SHOOT_CD - 8) {
            ctx.save(); ctx.globalAlpha = 0.7; ctx.fillStyle = '#fff2a8';
            ctx.beginPath(); ctx.arc(x + p.face * 22, y - 26, 5, 0, 6.3); ctx.fill(); ctx.restore();
        }
    }
    function drawEnemies() {
        for (var i = 0; i < S.enemies.length; i++) {
            var e = S.enemies[i];
            if (!e.alive) continue;
            var sy = e.y - S.camY;
            if (sy > VH + 40 || sy < -50) continue;
            termite(ctx, e.kind, e.x + e.w / 2, sy + e.h / 2, e.w, e.h, e.face, e.anim);
        }
    }
    function drawItems() {
        for (var i = 0; i < S.items.length; i++) {
            var it = S.items[i], sy = it.y - S.camY;
            if (sy > VH + 30 || sy < -30) continue;
            if (it.life > 0 && it.life < 120 && (it.life % 10) < 5) continue;
            itemIcon(ctx, it.type, it.x + it.w / 2, sy + it.h / 2 + Math.sin((S.frame + i * 9) * 0.07) * 2, 10);
        }
    }
    function drawGoal() {
        var g = S.lv.goal, sy = g.y - S.camY;
        if (sy < -80 || sy > VH + 80) return;
        ctx.save();
        var pulse = 0.5 + 0.5 * Math.sin(S.frame * 0.06);
        ctx.globalAlpha = 0.35 + 0.3 * pulse;
        var rg = ctx.createRadialGradient(g.x, sy - 14, 4, g.x, sy - 14, 62);
        rg.addColorStop(0, 'rgba(255,235,150,.95)'); rg.addColorStop(1, 'rgba(255,200,80,0)');
        ctx.fillStyle = rg; ctx.beginPath(); ctx.arc(g.x, sy - 14, 62, 0, 6.3); ctx.fill();
        ctx.restore();
        ctx.fillStyle = '#7a4a22';
        roundRect(g.x - 34, sy - 22, 68, 22, 6); ctx.fill();
        ctx.fillStyle = '#9a6432';
        roundRect(g.x - 34, sy - 26, 68, 10, 5); ctx.fill();
        for (var i = 0; i < 5; i++) itemIcon(ctx, 'eggS', g.x - 22 + i * 11, sy - 26 - (i % 2) * 9, 8);
        if (S.levelIdx === LEVELS.length - 1) termite(ctx, 'queen', g.x + 46, sy - 30, 46, 34, -1, S.frame);
        ctx.fillStyle = '#fff2a8'; ctx.font = 'bold 13px sans-serif'; ctx.textAlign = 'center';
        ctx.fillText('虫卵宝库', g.x, sy - 52);
        ctx.textAlign = 'left';
    }
    function drawWater() {
        var wy = S.waterY - S.camY;
        if (wy > VH + 40) return;
        ctx.save();
        var top = Math.max(-2, wy);
        var rg = ctx.createLinearGradient(0, top, 0, VH);
        rg.addColorStop(0, 'rgba(159,217,74,.72)');
        rg.addColorStop(0.35, 'rgba(96,160,40,.80)');
        rg.addColorStop(1, 'rgba(30,66,14,.92)');
        ctx.fillStyle = rg; ctx.fillRect(0, top, VW, VH - top + 2);
        ctx.strokeStyle = 'rgba(226,255,170,.9)'; ctx.lineWidth = 3;
        ctx.beginPath();
        for (var x = 0; x <= VW; x += 8) {
            var yy = wy + Math.sin(x * 0.03 + S.frame * 0.08) * 3;
            if (x === 0) ctx.moveTo(x, yy); else ctx.lineTo(x, yy);
        }
        ctx.stroke();
        ctx.fillStyle = 'rgba(240,255,200,.35)';
        for (var b = 0; b < 14; b++) {
            var bx = (b * 137 + S.frame * (0.6 + b % 3)) % VW;
            var by = wy + 14 + ((b * 71 + S.frame * 0.7) % Math.max(20, VH - wy));
            if (by > VH) continue;
            ctx.beginPath(); ctx.arc(bx, by, 2 + (b % 3), 0, 6.3); ctx.fill();
        }
        ctx.restore();
        if (S.waterDelay > 0 && S.waterDelay <= PHYS.WATER_WARN && (S.waterDelay % 30) < 18) {
            ctx.save(); ctx.fillStyle = PAL.warn; ctx.font = 'bold 26px sans-serif'; ctx.textAlign = 'center';
            ctx.fillText('⚠ 蚁酸要涨上来了 ⚠', VW / 2, 120); ctx.restore(); ctx.textAlign = 'left';
        }
    }
    function drawFx() {
        for (var i = 0; i < S.parts.length; i++) {
            var p = S.parts[i];
            ctx.globalAlpha = Math.max(0, p.life / p.max);
            ctx.fillStyle = p.col; ctx.fillRect(p.x - p.sz / 2, p.y - S.camY - p.sz / 2, p.sz, p.sz);
        }
        ctx.globalAlpha = 1;
        ctx.font = 'bold 15px sans-serif'; ctx.textAlign = 'center';
        for (var j = 0; j < S.pops.length; j++) {
            var q = S.pops[j];
            ctx.globalAlpha = Math.max(0, 1 - q.t / 60);
            ctx.fillStyle = '#000'; ctx.fillText(q.text, q.x + 1, q.y - S.camY - q.t * 0.5 + 1);
            ctx.fillStyle = '#ffe08a'; ctx.fillText(q.text, q.x, q.y - S.camY - q.t * 0.5);
        }
        ctx.globalAlpha = 1; ctx.textAlign = 'left';
    }
    function drawHud() {
        ctx.save();
        ctx.fillStyle = 'rgba(24,8,12,.66)'; ctx.fillRect(0, 0, VW, 34);
        ctx.strokeStyle = 'rgba(255,210,90,.35)'; ctx.beginPath(); ctx.moveTo(0, 34); ctx.lineTo(VW, 34); ctx.stroke();
        ctx.font = 'bold 15px sans-serif'; ctx.fillStyle = '#ffe08a';
        ctx.fillText('分数 ' + S.score, 14, 23);
        ctx.fillStyle = '#c9b39a'; ctx.fillText('最高 ' + S.best, 150, 23);
        ctx.fillStyle = '#fff'; ctx.fillText(S.lv.name, 260, 23);
        // 生命
        for (var i = 0; i < RULE.MAX_LIVES; i++) {
            ctx.globalAlpha = i < S.lives ? 1 : 0.22;
            heart(470 + i * 20, 12, i < S.lives ? '#ff5a6a' : '#6b4a52');
        }
        ctx.globalAlpha = 1;
        ctx.fillStyle = '#9fd94a';
        ctx.fillText('光桥 ' + activeBridges() + '/' + S.maxBr, 580, 23);
        if (S.boost > 0) { ctx.fillStyle = '#7fe0ff'; ctx.fillText('疾风 ' + Math.ceil(S.boost / 60) + 's', 672, 23); }
        ctx.fillStyle = '#ffe08a';
        // 这里原来是「今天还能赢 300 盒币」那条额度线，2026-10-07 按用户要求取消了限额，
        // 同一个位置改成实时报这局此刻值多少，玩家能自己判断值不值得再贪一层。
        ctx.fillText('本局预计 ' + settle(S.score).coin + ' 盒币', 760, 23);
        if (S.coinMsg) { ctx.fillStyle = '#fff'; ctx.fillText(S.coinMsg, 760, 52); }
        ctx.restore();
    }
    function heart(x, y, col) {
        ctx.fillStyle = col;
        ctx.beginPath();
        ctx.moveTo(x + 7, y + 13);
        ctx.bezierCurveTo(x - 2, y + 6, x + 1, y - 1, x + 7, y + 4);
        ctx.bezierCurveTo(x + 13, y - 1, x + 16, y + 6, x + 7, y + 13);
        ctx.fill();
    }
    function banner(text, t, warn) {
        S.banner = { text: text, t: t || 120, warn: !!warn };
    }
    function drawBanner() {
        if (!S.banner) return;
        var b = S.banner; b.t--;
        if (b.t <= 0) { S.banner = null; return; }
        ctx.save();
        ctx.globalAlpha = Math.min(1, b.t / 25);
        ctx.textAlign = 'center';
        ctx.font = 'bold 34px sans-serif';
        ctx.lineWidth = 6; ctx.strokeStyle = 'rgba(30,8,12,.85)';
        ctx.strokeText(b.text, VW / 2, 170);
        ctx.fillStyle = b.warn ? PAL.warn : PAL.gold;
        ctx.fillText(b.text, VW / 2, 170);
        ctx.restore(); ctx.textAlign = 'left';
    }
    function drawEnd() {
        if (S.mode !== 'over' && S.mode !== 'win') return;
        ctx.save();
        ctx.fillStyle = 'rgba(16,4,8,.82)'; ctx.fillRect(0, 0, VW, VH);
        ctx.textAlign = 'center';
        ctx.fillStyle = S.mode === 'win' ? PAL.gold : '#ff8a70';
        ctx.font = 'bold 46px sans-serif';
        ctx.fillText(S.mode === 'win' ? '三层白蚁全清了！' : '没命了', VW / 2, 190);
        ctx.fillStyle = '#fff'; ctx.font = 'bold 22px sans-serif';
        ctx.fillText('本局得分 ' + S.score + ' 分 · 消灭白蚁 ' + S.killed + ' 只', VW / 2, 240);
        var plan = S.plan || payPlan(S.score);
        ctx.fillStyle = '#ffe08a'; ctx.font = 'bold 19px sans-serif';
        ctx.fillText('每 ' + RULE.DIV + ' 分折 1 盒币 · 按本局实际得分结算', VW / 2, 286);
        ctx.fillText('不限局数，今天想玩几局就玩几局（一局最多 ' + RULE.MAX_PAYOUT + ' 盒币）', VW / 2, 314);
        ctx.fillStyle = '#9fd94a'; ctx.font = 'bold 26px sans-serif';
        ctx.fillText(plan.pending?'等待服务器确认奖励…':'实发 ' + plan.coin + ' 盒币' + (plan.capped ? '（已到这局的上限）' : ''), VW / 2, 356);
        ctx.fillStyle = '#c9b39a'; ctx.font = '15px sans-serif';
        if(!plan.pending)ctx.fillText('免门票 · 按回车或点画面回到开场', VW / 2, 392);
        ctx.restore(); ctx.textAlign = 'left';
    }

    /* ---------------- 白蚁 / 道具的矢量画法（开场卡和场上共用） ---------------- */
    function termite(c, kind, x, y, w, h, face, t) {
        c.save(); c.translate(x, y); if (face < 0) c.scale(-1, 1);
        var s = w / 30;
        c.lineCap = 'round';
        if (kind === 'queen') {
            c.fillStyle = '#e0559a'; c.strokeStyle = '#4a1030'; c.lineWidth = 2 * s;
            c.beginPath(); c.ellipse(-2 * s, 2 * s, 15 * s, 11 * s, 0, 0, 6.3); c.fill(); c.stroke();
            c.fillStyle = '#f06fae';
            c.beginPath(); c.ellipse(9 * s, -1 * s, 8 * s, 7 * s, 0, 0, 6.3); c.fill(); c.stroke();
            for (var q = 0; q < 5; q++) {
                c.fillStyle = '#a8327a';
                c.beginPath(); c.arc(-10 * s + q * 5 * s, 4 * s + (q % 2) * 3 * s, 2.2 * s, 0, 6.3); c.fill();
            }
            c.fillStyle = 'rgba(240,250,255,.75)'; c.strokeStyle = '#8ab';
            c.beginPath(); c.ellipse(-4 * s, -11 * s, 10 * s, 5 * s, -0.5 + Math.sin(t * 0.4) * 0.3, 0, 6.3); c.fill(); c.stroke();
            c.fillStyle = '#20101a'; c.beginPath(); c.arc(11 * s, -2 * s, 2 * s, 0, 6.3); c.fill();
            c.restore(); return;
        }
        var body = kind === 'shooter' ? '#c9d98a' : (kind === 'jumper' ? '#e0b98a' : '#d8c49a');
        var dark = '#3a2a1a';
        c.strokeStyle = dark; c.lineWidth = 1.6 * s;
        // 腿
        c.beginPath();
        for (var i = 0; i < 3; i++) {
            var lx = (-6 + i * 6) * s, sw = Math.sin(t * 0.25 + i) * 2.5 * s;
            c.moveTo(lx, 3 * s); c.lineTo(lx - 2 * s + sw, 10 * s);
            c.moveTo(lx, 3 * s); c.lineTo(lx + 3 * s - sw, 10 * s);
        }
        c.stroke();
        // 三节身体
        c.fillStyle = body;
        c.beginPath(); c.ellipse(-8 * s, 0, 7 * s, 5.5 * s, 0, 0, 6.3); c.fill(); c.stroke();
        c.beginPath(); c.ellipse(0, 0, 6 * s, 5 * s, 0, 0, 6.3); c.fill(); c.stroke();
        if (kind === 'shooter') {
            c.fillStyle = '#a8d94a';
            c.beginPath(); c.ellipse(-9 * s, -1 * s, 4 * s, 3.4 * s, 0, 0, 6.3); c.fill(); c.stroke();
        }
        c.fillStyle = kind === 'jumper' ? '#e8cba0' : body;
        c.beginPath(); c.ellipse(8 * s, -1 * s, 6 * s, 5.4 * s, 0, 0, 6.3); c.fill(); c.stroke();
        // 眼睛
        c.fillStyle = '#1a1414';
        c.beginPath(); c.arc(10 * s, -2 * s, 2.6 * s, 0, 6.3); c.fill();
        c.fillStyle = '#fff';
        c.beginPath(); c.arc(10.9 * s, -2.9 * s, 0.9 * s, 0, 6.3); c.fill();
        // 触角
        c.strokeStyle = dark; c.lineWidth = 1.2 * s;
        c.beginPath();
        c.moveTo(12 * s, -5 * s); c.quadraticCurveTo(17 * s, -11 * s, 20 * s, -8 * s + Math.sin(t * 0.2) * s);
        c.moveTo(11 * s, -6 * s); c.quadraticCurveTo(14 * s, -13 * s, 18 * s, -12 * s);
        c.stroke();
        if (kind === 'jumper') {   // 兵蚁的大颚
            c.strokeStyle = '#c86a1e'; c.lineWidth = 2.4 * s;
            c.beginPath();
            c.moveTo(13 * s, 1 * s); c.quadraticCurveTo(20 * s, 2 * s, 19 * s, 6 * s);
            c.moveTo(13 * s, 2 * s); c.quadraticCurveTo(19 * s, 4 * s, 16 * s, 8 * s);
            c.stroke();
        }
        if (kind === 'flyer') {    // 飞蚁的翅膀
            c.fillStyle = 'rgba(225,245,255,.62)'; c.strokeStyle = 'rgba(120,160,190,.9)'; c.lineWidth = 1 * s;
            var flap = Math.sin(t * 0.9) * 0.5;
            c.save(); c.translate(-1 * s, -5 * s); c.rotate(-0.6 + flap);
            c.beginPath(); c.ellipse(0, 0, 11 * s, 4 * s, 0, 0, 6.3); c.fill(); c.stroke(); c.restore();
            c.save(); c.translate(2 * s, -5 * s); c.rotate(-0.3 - flap);
            c.beginPath(); c.ellipse(0, 0, 9 * s, 3.4 * s, 0, 0, 6.3); c.fill(); c.stroke(); c.restore();
        }
        c.restore();
    }
    function itemIcon(c, type, x, y, r) {
        c.save(); c.translate(x, y);
        c.lineWidth = 1.6; c.strokeStyle = '#3a2a1a';
        if (type === 'eggS' || type === 'eggM' || type === 'eggL') {
            var k = type === 'eggS' ? 1 : (type === 'eggM' ? 1.3 : 1.6);
            c.fillStyle = '#f6ecd4';
            c.beginPath(); c.ellipse(0, 0, r * 0.8 * k, r * k, 0, 0, 6.3); c.fill(); c.stroke();
            c.fillStyle = 'rgba(255,255,255,.8)';
            c.beginPath(); c.ellipse(-r * 0.25 * k, -r * 0.35 * k, r * 0.22 * k, r * 0.3 * k, 0, 0, 6.3); c.fill();
        } else if (type === 'glow') {
            c.fillStyle = '#8ef0ff'; c.shadowColor = '#8ef0ff'; c.shadowBlur = 10;
            c.beginPath(); c.arc(0, 0, r * 0.85, 0, 6.3); c.fill();
            c.shadowBlur = 0; c.strokeStyle = '#2a6a7a'; c.stroke();
            c.fillStyle = '#fff'; c.beginPath(); c.arc(-r * 0.25, -r * 0.3, r * 0.25, 0, 6.3); c.fill();
        } else if (type === 'wind') {
            c.strokeStyle = '#9fe08a'; c.lineWidth = 2.4;
            c.beginPath();
            for (var i = 0; i < 3; i++) { c.moveTo(-r, -i * 4 + 4); c.quadraticCurveTo(0, -i * 4 + 1, r, -i * 4 + 5); }
            c.stroke();
        } else if (type === 'conc') {
            c.fillStyle = '#e85a8a';
            roundRectOn(c, -r * 0.55, -r * 0.9, r * 1.1, r * 1.8, 3); c.fill(); c.stroke();
            c.fillStyle = '#fff'; c.fillRect(-r * 0.2, -r * 0.3, r * 0.4, r * 0.9);
            c.fillRect(-r * 0.4, -r * 0.05, r * 0.8, r * 0.4);
        } else if (type === 'sun') {
            c.fillStyle = '#ffd84a'; c.shadowColor = '#ffd84a'; c.shadowBlur = 8;
            c.beginPath();
            for (var k = 0; k < 8; k++) {
                var a = k / 8 * 6.283;
                c.lineTo(Math.cos(a) * r, Math.sin(a) * r);
                c.lineTo(Math.cos(a + 0.39) * r * 0.45, Math.sin(a + 0.39) * r * 0.45);
            }
            c.closePath(); c.fill(); c.shadowBlur = 0;
        } else if (type === 'heart') {
            c.fillStyle = '#ff5a6a'; c.beginPath();
            c.moveTo(0, r * 0.85); c.bezierCurveTo(-r * 1.3, -r * 0.1, -r * 0.5, -r * 1.05, 0, -r * 0.35);
            c.bezierCurveTo(r * 0.5, -r * 1.05, r * 1.3, -r * 0.1, 0, r * 0.85);
            c.fill(); c.stroke();
        }
        c.restore();
    }
    function roundRectOn(c, x, y, w, h, r) {
        c.beginPath();
        c.moveTo(x + r, y);
        c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r);
        c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath();
    }

    /* ============================ 七、主循环 ============================ */

    var IN = { left: false, right: false, jump: false, fire: false, jumpEdge: false, fireEdge: false };

    function step(){
        if(!transport)return;
        const mask=(IN.left?1:0)|(IN.right?2:0)|(IN.jump?4:0)|(IN.fire?8:0);
        transport.advance(mask);IN.jumpEdge=IN.fireEdge=false;
    }

    function render() {
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, VW, VH);
        if (!S.lv) { return; }
        var ox = 0, oy = 0;
        if (S.shake > 0.4) { ox = (Math.random() - 0.5) * S.shake; oy = (Math.random() - 0.5) * S.shake; }
        ctx.save(); ctx.translate(ox, oy);
        drawBackdrop(); drawBlocks(); drawPlats(); drawGoal(); drawBridges();
        drawItems(); drawEnemies(); drawWater(); drawPlayer(); drawFx();
        ctx.restore();
        drawHud(); drawBanner(); drawEnd();
    }

    var acc=0,last=0,FT=1000/60;
    function loop(ts){
        if(disposed)return;raf=requestAnimationFrame(loop);
        if(!last)last=ts;let elapsed=ts-last;last=ts;
        if(elapsed>250)elapsed=FT;
        if(transport?.state().phase==='play'){
            acc+=elapsed;let guard=0;while(acc>=FT&&guard++<4){step();acc-=FT;}
        }else acc=0;
        render();
    }
    function startRun(){if(assetsLeft||artFailed||disposed)return;void transport?.start();}
    function togglePause(){
        const state=transport?.state();
        if(state?.phase==='play')transport.pause();
        else if(state?.phase==='paused')transport.resume();
    }

    /* ============================ 九、输入 ============================ */

    var KEYS = {
        ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right',
        ArrowUp: 'jump', KeyW: 'jump', Space: 'jump',
        KeyS: 'fire', KeyX: 'fire', KeyC: 'fire'
    };
    function syncInputs(){
        for(const key of ['left','right','jump','fire'])IN[key]=[...heldKeys].some(code=>KEYS[code]===key)||[...padPointers.values()].includes(key);
    }
    let acceptingInput=false;
    function resetInputs(){
        const pointers=[...padPointers.keys()];
        heldKeys.clear();padPointers.clear();
        for(const key in IN)IN[key]=false;
        document.querySelectorAll('#pads .pad').forEach(el=>{
            el.classList.remove('down');
            for(const id of pointers)if(el.hasPointerCapture?.(id))el.releasePointerCapture(id);
        });
    }
    function bindKeys(){
        window.addEventListener('keydown',e=>{
            if(disposed||document.getElementById('howto').classList.contains('show'))return;
            const key=KEYS[e.code];
            // 持续动作由按住的键生成。暂停前按下的键不能靠系统连发重新按下。
            if(e.repeat&&(key||e.code==='Enter')){e.preventDefault();return;}
            if(key&&acceptingInput){e.preventDefault();heldKeys.add(e.code);syncInputs();}
            if(e.code==='Enter'||e.code==='Space'){
                const phase=transport?.state().phase;
                if(phase==='intro'){e.preventDefault();startRun();}
                else if(phase==='settled'){e.preventDefault();again();}
            }
            if(e.code==='KeyP'||e.code==='Escape'){e.preventDefault();if(!e.repeat)togglePause();}
        });
        window.addEventListener('keyup',e=>{if(KEYS[e.code]){e.preventDefault();heldKeys.delete(e.code);syncInputs();}});
        window.addEventListener('blur',()=>transport?.pause('blur'));
        document.addEventListener('visibilitychange',()=>{if(document.hidden)transport?.pause('hidden');});
    }
    function bindPads(){document.querySelectorAll('#pads .pad').forEach(el=>{
        const key=el.getAttribute('data-k');
        function up(e){if(!padPointers.has(e.pointerId))return;padPointers.delete(e.pointerId);if(![...padPointers.values()].includes(key))el.classList.remove('down');syncInputs();}
        el.addEventListener('pointerdown',e=>{e.preventDefault();if(disposed||!acceptingInput)return;padPointers.set(e.pointerId,key);el.classList.add('down');try{el.setPointerCapture(e.pointerId);}catch{}syncInputs();});
        for(const event of ['pointerup','pointercancel','lostpointercapture'])el.addEventListener(event,up);
        el.addEventListener('touchstart',e=>e.preventDefault(),{passive:false});
    });}

    /* ============================ 十、界面 ============================ */

    var toastT = 0;
    function toast(msg, bad) {
        var el = document.getElementById('toast');
        clearTimeout(toastT);
        el.hidden = !msg;
        el.textContent = msg || '';
        el.className = (msg ? 'on' : '') + (bad ? ' bad' : '');
        toastT = msg ? setTimeout(()=>toast(), 2600) : 0;
    }
    function again(){if(!transport?.intro())return;S=freshState();document.getElementById('intro').className='';paintPrize();}
    function paintPrize() {
        var el = document.getElementById('prize');
        // 先讲能拿多少、再讲这一局不收钱，数字全从 RULE 取（门票 2026-10-12 整块删掉了）
        if (el) el.textContent = '按本局实际得分结算，不限局数\n免门票' +
            ' · 每 ' + RULE.DIV + ' 分折 1 盒币 · 一局最多 ' + RULE.MAX_PAYOUT + ' 盒币';
    }
    function paintFoes() {
        var c = document.getElementById('foes');
        if (!c || !c.getContext) return;
        var g = c.getContext('2d');
        g.clearRect(0, 0, c.width, c.height);
        g.save(); g.scale(2, 2);
        termite(g, 'walker', 22, 12, 24, 18, 1, 0);
        termite(g, 'flyer', 62, 12, 24, 18, 1, 3);
        termite(g, 'jumper', 102, 12, 26, 20, 1, 1);
        g.restore();
    }
    function paintHow() {
        var ul = document.getElementById('howList');
        const touch=isTouch(),tip=document.getElementById('tip');
        if(touch&&tip)tip.textContent='左手按方向，右手点「跳」或「桥」。暂停后松开，再按一次。';
        if (!ul) return;
        ul.innerHTML = [
            (touch?'<b>点「桥」</b>':'<b>S / X</b>')+' 放一道「灭蚁光桥」：它拱起来既是台阶也是武器，碰到白蚁就把它打死，一桥多杀有连击倍率。',
            '同时最多存在 <b>' + PHYS.MAX_BR + '</b> 道光桥（吃浓缩灭蚁剂可以加到 ' + PHYS.MAX_BR_CAP + ' 道）；光桥活 ' + PHYS.BR_LIFE + ' 帧，最后会闪。',
            '<b>站在光桥上</b>约 ' + Math.round(PHYS.BR_STAND / 60 * 10) / 10 + ' 秒，桥会塌下去，砸死下面所有白蚁 —— 这是最主要的连杀手段。',
            (touch?'<b>点「跳」</b>':'<b>↑ / 空格</b>')+' 跳跃（顶点约 ' + Math.round((PHYS.JUMP * PHYS.JUMP) / (2 * PHYS.GRAV)) + ' px，够跳 3 格），支持土狼时间和跳跃缓冲，手感偏宽容。',
            '底下是<b>蚁酸</b>，泡到一下就没。蚁酸只涨不退，所以别贪分。',
            '打死的白蚁会掉<b>虫卵</b>（分）、<b>发光菌</b>（' + ITEM_SCORE.glow + ' 分）、<b>疾风草</b>（加速 10 秒）、<b>浓缩灭蚁剂</b>（多一道桥）、<b>阳光</b>（清屏）、<b>爱心盒</b>（+1 命）。',
            '爬到每层顶上的<b>虫卵宝库</b>就过关，共 ' + LEVELS.length + ' 层，第三层蚁后殿守着蚁后。',
            '结算：<b>每 ' + RULE.DIV + ' 分折 1 盒币</b>，按本局实际得分结算，免门票，' +
            '一局最多 ' + RULE.MAX_PAYOUT + ' 盒币，不限局数。'
        ].map(function (s) { return '<li>' + s + '</li>'; }).join('');
    }
    function drawCardArt() {
        var c = document.getElementById('cardArt');
        if (!c) return;
        var g = c.getContext('2d');
        g.setTransform(2, 0, 0, 2, 0, 0);
        var W = 660, H = 470, r = rng(77);
        var grd = g.createLinearGradient(0, 0, 0, H);
        grd.addColorStop(0, '#64283c'); grd.addColorStop(0.55, '#502828'); grd.addColorStop(1, '#3c1414');
        g.fillStyle = grd; g.fillRect(0, 0, W, H);
        for (var i = 0; i < 90; i++) {
            g.fillStyle = ['#3c1414', '#5f3130', '#2a1010'][Math.floor(r() * 3)];
            g.globalAlpha = 0.3 + r() * 0.4;
            g.beginPath(); g.ellipse(r() * W, r() * H, 8 + r() * 30, 5 + r() * 14, r() * 3, 0, 6.3); g.fill();
        }
        g.globalAlpha = 1;
        function ledge(x, y, w) {
            g.fillStyle = '#a85460'; roundRectOn(g, x, y + 4, w, 16, 6); g.fill();
            g.fillStyle = '#d87884'; roundRectOn(g, x, y, w, 12, 6); g.fill();
            g.fillStyle = 'rgba(255,255,255,.35)'; g.fillRect(x + 8, y + 2, w - 16, 2);
        }
        // 画面带只占卡片上面那一条（文字从 150px 起排，见 css #notes），
        // 所以两块台沿都压在 108~124 之间，英雄那条留在文字带右边的空列里。
        ledge(14, 112, 205);
        termite(g, 'queen', 92, 92, 74, 54, 1, 4);
        itemIcon(g, 'eggS', 180, 103, 8);
        ledge(400, 108, 240);
        termite(g, 'walker', 560, 94, 40, 32, -1, 2);
        ledge(368, 302, 268);
        if (IMG.full) {
            var hw = 92, hh = hw * (IMG.full.height / IMG.full.width);
            // 卡面上这张**不翻**：p2/p3 原图就是朝左的，玩家站在右下角面朝窝内（虫卵和蚁后都在左边），
            // 和参考卡一致。要翻的只有场上那个会走路的（见 drawPlayer 里 RIG.faceArt 那条）。
            g.drawImage(IMG.full, 528, 302 - hh, hw, hh);
        }
        for (var k = 0; k < 4; k++) itemIcon(g, ['eggS', 'eggM', 'glow', 'eggL'][k], 392 + k * 28, 292, 9);
    }

    /* ---------------- 音效（WebAudio 现场合成，不引外部文件） ---------------- */
    var AC = null;
    function sfx(kind) {
        try {
            if(disposed||root.BoxAudio?.muted)return; AC = AC || new (window.AudioContext || window.webkitAudioContext)();
            if (AC.state === 'suspended') AC.resume();
            var t = AC.currentTime, o = AC.createOscillator(), gn = AC.createGain();
            var map = {
                jump: [520, 760, 0.09, 'square', 0.05], land: [300, 180, 0.07, 'triangle', 0.04],
                shoot: [660, 990, 0.12, 'sine', 0.06], kill: [880, 220, 0.12, 'square', 0.06],
                pick: [740, 1180, 0.1, 'sine', 0.05], hurt: [240, 90, 0.24, 'sawtooth', 0.08],
                crumble: [200, 120, 0.18, 'triangle', 0.05], clear: [520, 1560, 0.5, 'sine', 0.08],
                over: [400, 70, 0.7, 'sawtooth', 0.09], spit: [380, 260, 0.1, 'sawtooth', 0.04]
            };
            var m = map[kind] || map.pick;
            o.type = m[3]; o.frequency.setValueAtTime(m[0], t);
            o.frequency.exponentialRampToValueAtTime(Math.max(40, m[1]), t + m[2]);
            gn.gain.setValueAtTime(m[4], t);
            gn.gain.exponentialRampToValueAtTime(0.0005, t + m[2]);
            o.connect(gn); gn.connect(AC.destination); o.start(t); o.stop(t + m[2] + 0.02);
        } catch (e) { /* 没音频就算了，别让它拖垮游戏 */ }
    }

    /* ============================ 十一、启动 ============================ */

    function refreshControls(view=transport?.state()){
        if(!document.getElementById('startBtn'))return;
        const ended=view?.game?.mode==='over'||view?.game?.mode==='win';
        const active=!disposed&&view?.phase==='play'&&!ended;
        // 保存积压、断线和终局也会停下，不一定经过暂停按钮。
        if(active!==acceptingInput){
            acceptingInput=active;
            if(active){last=0;acc=0;}
            else{resetInputs();toast();}
        }
        const ready=!assetsLeft&&!artFailed&&view?.phase==='intro';document.getElementById('startBtn').disabled=!ready;
        const early=document.getElementById('classicBtn');
        if(early)early.disabled=!ready;
        document.getElementById('retryBtn').hidden=!['loading-error'].includes(view?.phase)&&!(view?.pauseReason==='error');
        document.getElementById('retryBtn').textContent=ended?'核对结算':'重试保存';
        document.getElementById('pauseBtn').hidden=!['play','paused'].includes(view?.phase)||view?.pauseReason==='error';
        document.getElementById('pauseBtn').textContent=view?.phase==='paused'?(ended?'结算':'继续'):'暂停';
        document.getElementById('pauseBtn').disabled=view?.pauseReason==='error'||view?.pauseReason==='network';
        document.getElementById('pads').className=isTouch()&&active?'on':'';
        const labels={loading:'正在连接服务器…',intro:'免门票 · 按实际校验分数结算',starting:'正在取得开局凭证…',play:'',paused:view?.pauseReason==='network'?'正在保存进度…':ended?'上局已结束，点「结算」核对奖励':'已暂停',finishing:'正在校验本局并保存奖励…',settled:'服务器已确认本局奖励',closed:'已退出', 'loading-error':'连接失败，请重试'};
        document.getElementById('serverStatus').textContent=artFailed?'角色素材加载失败，请刷新重试':assetsLeft?'正在加载角色素材…':view?.error||labels[view?.phase]||'';
    }
    function isTouch(){return ('ontouchstart' in window)||navigator.maxTouchPoints>0||!!window.matchMedia?.('(pointer: coarse)').matches;}
    function parentScope(){try{if(root.parent!==root&&root.parent.BoxAPI?.getProfile())return root.parent.BoxAPI.getProfile();}catch{}return root.BoxAPI?.getProfile()||null;}
    function acceptState(next){const rebuild=next.lv&&(!S?.lv||S.lv.seed!==next.lv.seed);S=next;if(rebuild)buildBackdrop();S.best=Math.max(S.best,readBest());if(S.score>readBest())writeBest(S.score);if(S.lv)document.getElementById('intro').className='hide';}
    async function request(path,options={}){
        if(options.keepalive){const response=await fetch(path,{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify(options.body),keepalive:true});const data=await response.json();if(!response.ok)throw Error(data.message||'游戏已退出');return data;}
        return root.BoxAPI.request(path,options);
    }
    function dispose(notify=false){
        if(disposed)return;
        disposed=true;
        cancelAnimationFrame(raf);
        const closing=transport?.close();
        for(const [target,event,handler]of parentBindings)target.removeEventListener(event,handler);
        parentBindings.length=0;
        try{AC?.close();}catch{}
        if(!notify||root.parent===root)return;
        const leave=()=>root.parent.postMessage({type:'box-world-close-game'},location.origin);
        if(!closing){leave();return;}
        // 直接移除内嵌页时，部分浏览器仍会取消 keepalive。主动退出给本局一个应答窗口。
        document.getElementById('exitBtn').disabled=true;
        document.getElementById('serverStatus').textContent='正在退出本局…';
        let sent=false;
        function finish(){
            if(sent)return;
            sent=true;
            clearTimeout(timer);
            leave();
        }
        const timer=setTimeout(finish,2000);
        closing.then(finish,finish);
    }
    function boot(){
        S=freshState();paintPrize();paintFoes();paintHow();drawCardArt();bindKeys();bindPads();
        transport=createAntguardClient({request,getScope:parentScope,onState:acceptState,onStatus:refreshControls,onProfile:p=>root.BoxAPI.adopt(p),onEffects:events=>{for(const e of events)if(e.kind==='sound')sfx(e.value);else if(e.kind==='toast')toast(e.value);}});
        document.getElementById('startBtn').addEventListener('click',startRun);
        // A separate, non-scoring game. Changing modes must never abandon an active run.
        document.getElementById('classicBtn')?.addEventListener('click',()=>{
            if(disposed||transport?.state().phase!=='intro')return;
            dispose();root.location.replace('stumps.html?v=video-790');
        });
        document.getElementById('pauseBtn').addEventListener('click',togglePause);
        document.getElementById('retryBtn').addEventListener('click',()=>void transport.retry());
        document.getElementById('exitBtn').addEventListener('click',()=>dispose(true));
        document.getElementById('howBtn').addEventListener('click',()=>{transport.pause('help');document.getElementById('howto').className='show';});
        document.getElementById('howClose').addEventListener('click',()=>{document.getElementById('howto').className='';});
        cv.addEventListener('pointerdown',()=>{if(S.mode==='over'||S.mode==='win')again();else if(S.mode==='intro')startRun();});
        root.addEventListener('pagehide',()=>dispose());
        try{if(root.parent!==root){for(const event of ['box:profile','box:accountchanged','box:scenechanged']){const handler=()=>{const state=transport.state(),scope=parentScope();if(state.owner&&(!scope||scope.account!==state.owner.account||scope.server!==state.owner.server||scope.scene!==state.owner.scene))dispose();};root.parent.addEventListener(event,handler);parentBindings.push([root.parent,event,handler]);}}}catch{}
        refreshControls();void transport.load();raf=requestAnimationFrame(loop);
        AG.state=()=>transport.state();
    }
    if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot,{once:true});else boot();

})(typeof window !== 'undefined' ? window : this);
