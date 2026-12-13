/* Derived from the saved 2026-10-19 antguard source. Shared fixed-step game
 * authority: only the server chooses the seed and credits the resulting score.
 * Rendering, image decode and audio never consume the gameplay random stream. */
    var RULE = {
        // 门票这一格 2026-10-12 整块删掉了（用户点名「把灭蚁小卫士的门票关了」）：
        // 原来这里写着 COST:20，开局先扣 20 盒币、扣不成功就不给开这一局。
        // 现在 COST 这个键、买票那一步、以及所有「票价 20」的话术一起没了 ——
        // 不留 COST:0 那种半截开关（挂着个恒为 0 的数，下一个人就会以为还能把它拧回去）。
        // 余额还是要认的，但那是「赚了多少」那一侧的事：见 startRun() 里补的那一发 add(0)。
        DIV: 120,          // 多少分折 1 盒币
        MAX_PAYOUT: 500,   // 单局封顶：只是挡改脚本的天花板，认真玩一把碰不到（见下面 scorePool/EST）
        START_LIVES: 3,
        MAX_LIVES: 5,
        CLEAR_SCORE: 5000, // 每过一层的分数奖励（派彩只看总分，所以奖励并进分里）
        ENEMY_KILL: 200,   // 基础分
        CHAIN_MULT: 1.5,   // 同一道光桥连杀倍率：200 / 300 / 450 ...
        EST: null          // 装载时由 scorePool() 算出来（见「四、」），面板文案只读它
    };
    // 2026-10-07：用户要「认真玩一把给的钱跟接包子差不多（200~400），不要限额」。
    // 接包子免费、一天想玩几局玩几局，所以这里的每日派彩额度（原 300/天）整块删掉：
    // payLeft / readPaid / writePaid / DAILY 都没了，局数与总量都不封顶，
    // 唯一的天花板是单局 MAX_PAYOUT。量级：三层全清的满分池 ≈ 42970 分 ÷ 120 = 358，
    // 吃上连击约 411；只清七成（掉过命、卵没全捡到）约 250 —— 所以面板上写 250~400 这一档。

    var ITEM_SCORE = {
        eggS: 100, eggM: 200, eggL: 300, glow: 1000,
        wind: 50, conc: 50, sun: 100, heart: 0
    };
    var ITEM_NAME = {
        eggS: '白蚁卵', eggM: '大白蚁卵', eggL: '蚁王卵', glow: '发光菌',
        wind: '疾风草', conc: '浓缩灭蚁剂', sun: '一束阳光', heart: '爱心盒'
    };

    var PHYS = {
        TILE: 32, COLS: 32, VIEW_W: 1024, VIEW_H: 630,
        GRAV: 0.84, FALL_MULT: 1.45, MAX_FALL: 15,
        ACC: 1.15, DEC: 1.0, AIR_ACC: 0.62, AIR_DEC: 0.22, TURN_MULT: 1.9,
        MAX_SPD: 4.6, BOOST: 1.3,
        JUMP: -13.5, JUMP_CUT: 0.42, COYOTE: 7, BUFFER: 8,
        PW: 22, PH: 34,
        ARC_W: 140, ARC_H: 96, ARC_SEG: 24, SEG_W: 7,
        BR_LIFE: 200, BR_BLINK: 60, BR_STAND: 25, BR_FALL_ACC: 0.6,
        MAX_BR: 2, MAX_BR_CAP: 5, SHOOT_CD: 15,
        HURT_INV: 90,
        WATER_BASE: 0.26, WATER_ACC: 0.00016, WATER_WARN: 120
    };
    // 光桥跨度 140/拱高 96，跳跃顶点 13.5^2/(2*0.84)=108px，所以平台层间距固定 3 格=96px
    var ROW_STEP = 3;

    var ENEMY = {
        walker: { name: '工蚁', spd: 1.6, w: 28, h: 22, score: 1 },
        flyer:  { name: '飞蚁', spd: 2.0, w: 30, h: 24, score: 1 },
        jumper: { name: '兵蚁', spd: 1.2, w: 30, h: 26, score: 1 },
        shooter:{ name: '酸液蚁', spd: 0, w: 28, h: 28, score: 1 }
    };
    var PROJ = { SPD: 5.0, LIFE: 200, R: 7 };

    var LEVELS = [
        { name: '第一层 · 育婴室', rows: 54, dens: 0.70, rate: 0.50, kinds: ['walker', 'flyer'], delay: 420 },
        { name: '第二层 · 粮仓',   rows: 58, dens: 0.80, rate: 0.72, kinds: ['walker', 'flyer', 'jumper'], delay: 360 },
        { name: '第三层 · 蚁后殿', rows: 62, dens: 0.88, rate: 0.95, kinds: ['walker', 'flyer', 'jumper', 'shooter'], delay: 300 }
    ];

    /* ============================ 二、结算（纯函数） ============================ */

    // 一局结束：总分折盒币，封顶 MAX_PAYOUT。过关奖励已经并进 score 里了。
    function settle(score) {
        var s = Math.max(0, Math.floor(score || 0));
        var raw = Math.floor(s / RULE.DIV);
        return { score: s, raw: raw, coin: Math.min(RULE.MAX_PAYOUT, raw), capped: raw > RULE.MAX_PAYOUT };
    }
    // 2026-10-07：没有「今天还能赢多少」这一层了 —— 该发多少就发多少，只有单局封顶。
    // 保留 payPlan 这层壳（结算与面板都读它），cut/leftAfter 恒为 0，别再往回加额度。
    function payPlan(score) {
        var r = settle(score);
        return { score: r.score, raw: r.raw, capped: r.capped, due: r.coin, coin: r.coin, cut: 0, leftAfter: 0 };
    }
    function chainScore(n) { return Math.round(RULE.ENEMY_KILL * Math.pow(RULE.CHAIN_MULT, Math.max(0, n))); }

    /* ============================ 三、关卡生成（种子确定 + 可达性保证） ============================ */

    function rng(seed) {
        var s = (seed >>> 0) || 1;
        return function () { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
    }
    function ri(r, a, b) { return a + Math.floor(r() * (b - a + 1)); }

    // 每道平台都保证「上面有得去、下面有得来」：新平台一律是下面某道的孩子，
    // 生成后再补一次「每个家长至少有一个孩子」。纵向 3 格（96px）< 跳跃顶点 108px。
    function childOf(p, r, minCol, maxCol) {
        var w = ri(r, 3, 7);
        var off = ri(r, -3, p.w + 3);
        var c = Math.max(minCol, Math.min(maxCol - w + 1, p.col + off));
        return { col: c, row: 0, w: w };
    }
    function mergeRow(row) {
        row.sort(function (a, b) { return a.col - b.col; });
        var out = [];
        for (var i = 0; i < row.length; i++) {
            var p = row[i], last = out[out.length - 1];
            if (last && p.col <= last.col + last.w) last.w = Math.max(last.w, p.col + p.w - last.col);
            else out.push({ col: p.col, row: p.row, w: p.w });
        }
        return out;
    }
    function hasChild(p, above) {
        for (var i = 0; i < above.length; i++) {
            var q = above[i];
            if (q.col <= p.col + p.w + 3 && q.col + q.w >= p.col - 3) return true;
        }
        return false;
    }

    function buildLevel(idx, seed) {
        var cfg = LEVELS[Math.max(0, Math.min(LEVELS.length - 1, idx))];
        var r = rng((seed || 20261006) + idx * 7919);
        var R = cfg.rows, C = PHYS.COLS, minC = 1, maxC = C - 2;   // 0 / C-1 是墙
        var plats = [], rowsIdx = [];
        for (var row = R - 4; row >= 2; row -= ROW_STEP) rowsIdx.push(row);

        var prev = null;
        for (var k = 0; k < rowsIdx.length; k++) {
            var rr = rowsIdx[k], rowPlats = [];
            if (!prev) {
                var n0 = ri(r, 3, 4);
                for (var i = 0; i < n0; i++) {
                    var w = ri(r, 4, 7);
                    rowPlats.push({ col: ri(r, minC, maxC - w + 1), row: rr, w: w });
                }
            } else {
                for (var j = 0; j < prev.length; j++) {
                    if (r() < cfg.dens || j === 0) {
                        var c = childOf(prev[j], r, minC, maxC); c.row = rr; rowPlats.push(c);
                    }
                }
                if (!rowPlats.length) { var f = childOf(prev[0], r, minC, maxC); f.row = rr; rowPlats.push(f); }
            }
            rowPlats = mergeRow(rowPlats);
            // 家长必须有向上的出口，否则玩家站上那道平台就死局
            if (prev) {
                for (var m = 0; m < prev.length; m++) {
                    if (!hasChild(prev[m], rowPlats)) {
                        var cc = childOf(prev[m], r, minC, maxC); cc.row = rr;
                        rowPlats = mergeRow(rowPlats.concat([cc]));
                    }
                }
            }
            if (k === rowsIdx.length - 1) {          // 顶层：一整条底板当宝库的地面，下面每道都够得着
                rowPlats = [{ col: minC, row: rr, w: maxC - minC + 1 }];
            }
            plats.push.apply(plats, rowPlats);
            prev = rowPlats;
        }

        var topRow = rowsIdx[rowsIdx.length - 1];
        var goal = { x: (C / 2) * PHYS.TILE, y: topRow * PHYS.TILE };
        var blocks = [
            { x: 0, y: 0, w: PHYS.TILE, h: R * PHYS.TILE },
            { x: (C - 1) * PHYS.TILE, y: 0, w: PHYS.TILE, h: R * PHYS.TILE },
            { x: PHYS.TILE, y: (R - 1) * PHYS.TILE, w: (C - 2) * PHYS.TILE, h: PHYS.TILE }
        ];
        var T = PHYS.TILE;
        var platRects = plats.map(function (p) {
            return { x: p.col * T, y: p.row * T, w: p.w * T, h: 14, col: p.col, row: p.row, pw: p.w };
        });

        /* ---- 敌人：工蚁/兵蚁站在平台上，飞蚁在层间的空档，酸液蚁占宽平台 ---- */
        var enemies = [];
        for (var e = 0; e < platRects.length; e++) {
            var pr = platRects[e];
            if (pr.row <= topRow) continue;
            if (r() > cfg.rate) continue;   // rate = 每道平台站一只虫的概率
            var kind = cfg.kinds[ri(r, 0, cfg.kinds.length - 1)];
            if ((kind === 'walker' || kind === 'jumper') && pr.pw < 3) kind = 'flyer';
            if (kind === 'shooter' && pr.pw < 4) kind = 'walker';
            var def = ENEMY[kind];
            if (kind === 'flyer') {
                enemies.push(mkEnemy('flyer', pr.x + pr.w / 2 - def.w / 2, (pr.row - 1) * T - def.h, pr, r));
            } else {
                enemies.push(mkEnemy(kind, pr.x + ri(r, 0, Math.max(0, pr.pw * T - def.w)), pr.y - def.h, pr, r));
            }
        }
        /* ---- 固定道具 ---- */
        var items = [];
        for (var q = 0; q < platRects.length; q++) {
            var pq = platRects[q];
            if (pq.row <= topRow) continue;
            if (r() < 0.30) items.push(mkItem(pick(r, ['eggS', 'eggS', 'eggM', 'eggL']), pq.x + pq.w / 2, pq.y - 14, pq));
        }
        var glowAt = pickPlat(r, platRects, 2);
        items.push(mkItem('glow', glowAt.x + 32, glowAt.y - 16, glowAt));
        var concAt = pickPlat(r, platRects, 1);
        items.push(mkItem('conc', concAt.x + 48, concAt.y - 16, concAt));
        if (r() < 0.7) {
            var windAt = pickPlat(r, platRects, 1);
            items.push(mkItem('wind', windAt.x + 20, windAt.y - 16, windAt));
        }
        if (idx === LEVELS.length - 1) items.push(mkItem('heart', goal.x - 70, goal.y - 16));

        return {
            idx: idx, name: cfg.name, rows: R, cols: C, heightPx: R * T,
            plats: platRects, blocks: blocks, enemies: enemies, items: items, goal: goal,
            start: { x: 3 * T, y: (R - 2) * T - PHYS.PH },
            waterDelay: cfg.delay, seed: (seed || 20261006) + idx * 7919
        };
    }
    function pick(r, arr) { return arr[Math.floor(r() * arr.length) % arr.length]; }
    // 从平台里挑一道放固定道具（lo 起跳，避开最顶上那几道）
    function pickPlat(r, rects, lo) {
        var hi = Math.max(lo, rects.length - 2);
        return rects[ri(r, lo, hi)];
    }
    function mkEnemy(kind, x, y, plat, r) {
        var d = ENEMY[kind];
        return {
            kind: kind, x: x, y: y, w: d.w, h: d.h, vx: (r() < 0.5 ? -1 : 1) * d.spd, vy: 0,
            face: 1, plat: plat, baseY: y, t: ri(r, 0, 90), jumpT: ri(r, 30, 90),
            shootT: ri(r, 60, 140), alive: true, anim: 0, hitBy: null
        };
    }
    function mkItem(type, x, y, plat) {
        return { type: type, x: x, y: y, w: 20, h: 20, vx: 0, vy: 0, life: 0, taken: false, plat: plat || null };
    }

    // 可达性自检：每道平台（除顶层）都必须能跳到上一层的某一道上
    function checkReach(lv) {
        var bad = [];
        var byRow = {};
        for (var i = 0; i < lv.plats.length; i++) {
            var p = lv.plats[i];
            (byRow[p.row] = byRow[p.row] || []).push(p);
        }
        var keys = Object.keys(byRow).map(Number).sort(function (a, b) { return b - a; });
        for (var k = 0; k < keys.length - 1; k++) {
            var low = byRow[keys[k]], up = byRow[keys[k + 1]];
            if (keys[k] - keys[k + 1] > ROW_STEP) bad.push({ row: keys[k], why: '层间距过大' });
            for (var a = 0; a < low.length; a++) {
                var ok = false;
                for (var b = 0; b < up.length; b++) {
                    if (up[b].x <= low[a].x + low[a].w + 3 * PHYS.TILE &&
                        up[b].x + up[b].w >= low[a].x - 3 * PHYS.TILE) ok = true;
                }
                if (!ok) bad.push({ row: keys[k], col: low[a].col, why: '上面跳不到' });
            }
        }
        return { ok: bad.length === 0, bad: bad, rows: keys.length };
    }

    /* ============================ 四、可以脱离 DOM 跑（自测用） ============================ */

    // 一局「三层全清、虫全打死、卵全捡走」的理论满分池（不含连击加成）。
    // 掉卵那部分不硬写数字：把 dropsFor 按 1000 等分扫一遍取期望，改了掉落表这里自动跟着变。
    function scorePool(seed) {
        var steps = 1000, grid = [], total = 0;
        for (var g = 0; g < steps; g++) grid.push((g + 0.5) / steps);
        for (var i = 0; i < LEVELS.length; i++) {
            var lv = buildLevel(i, seed);
            total += RULE.CLEAR_SCORE;
            for (var k = 0; k < lv.items.length; k++) total += (ITEM_SCORE[lv.items[k].type] || 0);
            for (var e = 0; e < lv.enemies.length; e++) {
                total += RULE.ENEMY_KILL;
                var acc = 0;
                for (var s = 0; s < steps; s++) {
                    var ds = dropsFor(lv.enemies[e].kind, grid[s]);
                    for (var d = 0; d < ds.length; d++) acc += (ITEM_SCORE[ds[d]] || 0);
                }
                total += acc / steps;
            }
        }
        return total;
    }
    // 开场卡那句「认真玩一把大约能赢多少」= 满分池的 70%（掉了命、没全捡到）到 110%（吃上连击）。
    // 下限往下取整、上限往上取整：面板报的区间一定罩得住真数，别说小了。
    function floor10(v) { return Math.max(10, Math.floor(v / 10) * 10); }
    function ceil10(v) { return Math.max(10, Math.ceil(v / 10) * 10); }
    var POOL = scorePool(20261006);
    RULE.EST = {
        POOL: Math.round(POOL),
        LOW: floor10(settle(POOL * 0.70).coin),
        HIGH: ceil10(settle(POOL * 1.10).coin)
    };

    function dropsFor(kind, r) {
        var drops = [];
        if (kind === 'walker') drops.push(r < 0.5 ? 'eggS' : 'eggM');
        else if (kind === 'flyer') drops.push(r < 0.5 ? 'eggM' : 'eggL');
        else if (kind === 'jumper') drops.push('eggL');
        else drops.push('eggL');
        if (kind === 'flyer' && r < 0.15) drops.push('glow');
        if (r < 0.03) drops.push('heart');
        else if (r > 0.95) drops.push('conc');
        return drops;
    }

export const ANTGUARD_ENGINE_VERSION='antguard-replay-v1';
export const ANTGUARD_RULES=Object.freeze({...RULE,version:ANTGUARD_ENGINE_VERSION,scene:'termitarium',fps:60,maxFrames:108000,maxBatch:180});
export {PHYS,LEVELS,ITEM_SCORE,ITEM_NAME,ENEMY,buildLevel,checkReach,settle,chainScore,dropsFor,rng};
export function createAntguardGame(seed,saved=null){
  if(!Number.isInteger(seed)||seed<1||seed>4294967295)throw new TypeError('Invalid antguard seed');
  let rngState=(seed^0xa63d91e7)>>>0,fxState=(seed^0x51ed)>>>0,previous=0;
  const random=()=>{rngState=(Math.imul(rngState,1664525)+1013904223)>>>0;return rngState/4294967296;};
  const visualRandom=()=>{fxState=(Math.imul(fxState,1664525)+1013904223)>>>0;return fxState/4294967296;};
  let IN={left:false,right:false,jump:false,fire:false,jumpEdge:false,fireEdge:false};
  let S={mode:'play',levelIdx:0,lv:null,score:0,best:0,lives:RULE.START_LIVES,coins:0,coinMsg:'',player:null,bridges:[],shots:[],parts:[],pops:[],enemies:[],items:[],plan:null,camY:0,shake:0,waterY:0,waterDelay:0,waterOn:false,waterSpd:0,frame:0,clearT:0,banner:null,playCoin:0,maxBr:PHYS.MAX_BR,boost:0,killed:0};
  const T=PHYS.TILE,VW=PHYS.VIEW_W,VH=PHYS.VIEW_H;
  const PAL={acid:'#9fd94a'};
  let events=[];
  function sfx(kind){events.push({kind:'sound',value:kind});}
  function toast(text){events.push({kind:'toast',value:text});}
  function buildBackdrop(){}
  function banner(text,t,warn){S.banner={text,t:t||120,warn:!!warn};}
  function finish(mode){S.mode=mode;S.player.dead=true;S.plan=payPlan(S.score);}
  function gameOver(){finish('over');} function winAll(){finish('win');}
    function mkPlayer(lv) {
        return {
            x: lv.start.x, y: lv.start.y, w: PHYS.PW, h: PHYS.PH, vx: 0, vy: 0,
            face: 1, onGround: false, coyote: 0, buffer: 0, cd: 0, inv: 0,
            anim: 0, stretch: 0, droop: 0, rideBr: null, dead: false, land: 0, waterSafe: 0
        };
    }

    /* ---------------- 关卡装载 ---------------- */
    function loadLevel(i) {
        S.levelIdx = i;
        // The source uses this fixed layout seed. The server-issued run seed
        // controls enemy decisions/drops, replacing the source Math.random.
        S.lv = buildLevel(i, 20261006);
        var chk = checkReach(S.lv);
        if (!chk.ok) throw new Error('Invalid server level seed');   // 兜底：换个种子
        S.player = mkPlayer(S.lv);
        S.bridges = []; S.shots = []; S.parts = []; S.pops = [];
        S.camY = clamp(S.player.y - VH * 0.6, 0, S.lv.heightPx - VH);
        S.waterY = S.lv.heightPx + 120;
        S.waterDelay = S.lv.waterDelay; S.waterOn = false; S.waterSpd = PHYS.WATER_BASE;
        S.maxBr = PHYS.MAX_BR; S.boost = 0;
        S.enemies = S.lv.enemies.map(function (e) { return cloneEnemy(e); });
        S.items = S.lv.items.map(function (it) { return cloneItem(it); });
        buildBackdrop();
        banner(S.lv.name, 150);
    }
    function cloneEnemy(e) {
        var o = {}; for (var k in e) if (e.hasOwnProperty(k)) o[k] = e[k];
        o.alive = true; o.x0 = e.x; o.y0 = e.y; return o;
    }
    function cloneItem(e) {
        var o = {}; for (var k in e) if (e.hasOwnProperty(k)) o[k] = e[k];
        o.taken = false; o.life = 0; return o;
    }

    /* ---------------- 碰撞 ---------------- */
    function solidAt(x, y) {
        var b = S.lv.blocks;
        for (var i = 0; i < b.length; i++) if (x >= b[i].x && x < b[i].x + b[i].w && y >= b[i].y && y < b[i].y + b[i].h) return true;
        return false;
    }
    function landables(includeBridges) {
        var out = S.lv.plats.slice();
        if (includeBridges) {
            for (var i = 0; i < S.bridges.length; i++) {
                var br = S.bridges[i];
                for (var j = 0; j < br.segs.length; j++) {
                    var sg = br.segs[j];
                    out.push({ x: sg.x - PHYS.SEG_W / 2, y: sg.y - 7, w: PHYS.SEG_W, h: 14, bridge: br, seg: sg });
                }
            }
        }
        return out;
    }
    function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
    function overlap(a, b) { return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y; }

    /* ---------------- 光桥 ---------------- */
    function activeBridges() {
        var n = 0;
        for (var i = 0; i < S.bridges.length; i++) if (S.bridges[i].life > 0) n++;
        return n;
    }
    function fireBridge() {
        var p = S.player;
        if (p.cd > 0 || activeBridges() >= S.maxBr) return false;
        var dir = p.face, sx = p.x + p.w / 2, sy = p.y + 10, segs = [];
        for (var i = 0; i < PHYS.ARC_SEG; i++) {
            var t = i / (PHYS.ARC_SEG - 1);
            var x = sx + dir * t * PHYS.ARC_W, y = sy - Math.sin(t * Math.PI) * PHYS.ARC_H;
            if (solidAt(x, y)) break;
            segs.push({ x: x, y: y });
        }
        if (segs.length < 3) return false;
        S.bridges.push({ segs: segs, life: PHYS.BR_LIFE, alpha: 1, stoodFuse: 0, falling: false,
                         fs: 0, dir: dir, damage: true, sparkle: 0 });
        p.cd = PHYS.SHOOT_CD; p.anim = 14;
        sfx('shoot'); return true;
    }
    function updateBridges() {
        for (var i = S.bridges.length - 1; i >= 0; i--) {
            var br = S.bridges[i];
            br.life--;
            if (br.falling) {
                br.fs += PHYS.BR_FALL_ACC;
                for (var j = 0; j < br.segs.length; j++) br.segs[j].y += br.fs;
                br.alpha -= 0.02;
            } else if (br.life < PHYS.BR_BLINK) {
                br.alpha = 0.3 + 0.7 * Math.abs(Math.sin(br.life * 0.2));
            }
            if ((++br.sparkle % 10) === 0 && br.segs.length) {
                var sg = br.segs[Math.floor(visualRandom() * br.segs.length)];
                spark(sg.x, sg.y, 1, 0.6, '#fff2a8');
            }
            if (br.life <= 0 || br.alpha <= 0 || br.segs[0].y > S.lv.heightPx) {
                for (var k = 0; k < br.segs.length; k += 3) crumble(br.segs[k].x, br.segs[k].y);
                S.bridges.splice(i, 1);
            }
        }
    }

    /* ---------------- 玩家 ---------------- */
    function updatePlayer() {
        var p = S.player;
        if (p.dead) return;
        var acc = p.onGround ? PHYS.ACC : PHYS.AIR_ACC;
        var dec = p.onGround ? PHYS.DEC : PHYS.AIR_DEC;
        var mx = PHYS.MAX_SPD + (S.boost > 0 ? PHYS.BOOST : 0);
        var want = (IN.right ? 1 : 0) - (IN.left ? 1 : 0);
        if (want) {
            if (p.vx * want < 0) p.vx += acc * PHYS.TURN_MULT * want;
            else p.vx += acc * want;
            p.vx = clamp(p.vx, -mx, mx);
            p.face = want;
        } else {
            if (Math.abs(p.vx) <= dec) p.vx = 0; else p.vx -= dec * (p.vx > 0 ? 1 : -1);
        }
        if (IN.jumpEdge) p.buffer = PHYS.BUFFER;
        if (p.buffer > 0) p.buffer--;
        if (p.coyote > 0) p.coyote--;
        if (p.buffer > 0 && (p.onGround || p.coyote > 0)) {
            p.vy = PHYS.JUMP; p.onGround = false; p.coyote = 0; p.buffer = 0; p.rideBr = null;
            p.stretch = 1; sfx('jump'); puff(p.x + p.w / 2, p.y + p.h, 5);
        }
        if (!IN.jump && p.vy < 0) { p.vy *= 0.86; }
        var g = PHYS.GRAV * (p.vy > 0 ? PHYS.FALL_MULT : 1);
        p.vy = Math.min(p.vy + g, PHYS.MAX_FALL);
        if (p.cd > 0) p.cd--;
        if (p.inv > 0) p.inv--;
        if (S.boost > 0) S.boost--;
        if (p.anim > 0) p.anim--;
        if (IN.fireEdge) fireBridge();

        var wasGround = p.onGround;
        p.onGround = false;
        // X
        p.x += p.vx;
        for (var i = 0; i < S.lv.blocks.length; i++) {
            var b = S.lv.blocks[i];
            if (overlap(p, b)) {
                if (p.vx > 0) p.x = b.x - p.w; else if (p.vx < 0) p.x = b.x + b.w;
                p.vx = 0;
            }
        }
        p.x = clamp(p.x, T, S.lv.cols * T - T - p.w);
        // Y
        var prevFeet = p.y + p.h;
        p.y += p.vy;
        for (var j = 0; j < S.lv.blocks.length; j++) {
            var bb = S.lv.blocks[j];
            if (overlap(p, bb)) {
                if (p.vy > 0) { p.y = bb.y - p.h; p.vy = 0; p.onGround = true; }
                else if (p.vy < 0) { p.y = bb.y + bb.h; p.vy = 0; }
            }
        }
        if (p.vy >= 0) {
            var L = landables(true);
            for (var k = 0; k < L.length; k++) {
                var pl = L[k];
                if (p.x + p.w > pl.x + 2 && p.x < pl.x + pl.w - 2 &&
                    prevFeet <= pl.y + 1 && p.y + p.h >= pl.y) {
                    p.y = pl.y - p.h; p.vy = pl.bridge ? Math.max(0, pl.bridge.fs) : 0;
                    p.onGround = true;
                    if (pl.bridge) p.rideBr = pl.bridge;
                    break;
                }
            }
        }
        if (p.onGround) {
            p.coyote = PHYS.COYOTE;
            if (!wasGround) {
                p.droop = 1; sfx('land'); puff(p.x + p.w / 2, p.y + p.h, 8);
                if (p.land > 0) p.land = 0;
            }
            p.land = 1;
        } else p.land = 0;
        // 桥被踩久了要塌下去砸虫子
        if (p.rideBr && p.onGround) {
            var br = p.rideBr;
            if (!br.falling && ++br.stoodFuse > PHYS.BR_STAND) { br.falling = true; sfx('crumble'); shake(6); }
        }
        if (!p.onGround) p.rideBr = null;
        p.stretch *= 0.86; p.droop *= 0.82;
        p.anim += Math.abs(p.vx) * 0.06;
        if (p.y > S.lv.heightPx + 200) hurtPlayer(true);
    }

    /* ---------------- 敌人 ---------------- */
    function updateEnemies() {
        var p = S.player;
        for (var i = 0; i < S.enemies.length; i++) {
            var e = S.enemies[i];
            if (!e.alive) continue;
            e.anim++;
            if (e.kind === 'walker') walkEnemy(e);
            else if (e.kind === 'flyer') flyEnemy(e);
            else if (e.kind === 'jumper') jumpEnemy(e);
            else shootEnemy(e);
            if (e.y > S.waterY - 4) { e.alive = false; splash(e.x + e.w / 2, S.waterY); continue; }
            if (p.inv <= 0 && !p.dead && overlap(p, e)) hurtPlayer(false);
        }
        // 光桥杀：同一道桥一帧内碰到的多只虫子吃连击倍率
        for (var b = 0; b < S.bridges.length; b++) {
            var br = S.bridges[b];
            if (!br.damage || br.life <= 0) continue;
            var chain = 0;
            for (var n = 0; n < S.enemies.length; n++) {
                var en = S.enemies[n];
                if (!en.alive) continue;
                if (bridgeHits(br, en)) { killEnemy(en, chain++); }
            }
        }
        for (var s = S.shots.length - 1; s >= 0; s--) {
            var sh = S.shots[s];
            sh.x += sh.vx; sh.y += sh.vy; sh.life--;
            if (sh.life <= 0 || solidAt(sh.x, sh.y) || sh.y > S.waterY) { S.shots.splice(s, 1); continue; }
            if (p.inv <= 0 && !p.dead && overlap(p, { x: sh.x - PROJ.R, y: sh.y - PROJ.R, w: PROJ.R * 2, h: PROJ.R * 2 })) {
                S.shots.splice(s, 1); hurtPlayer(false);
            }
        }
    }
    function bridgeHits(br, en) {
        for (var j = 0; j < br.segs.length; j++) {
            var sg = br.segs[j];
            var box = { x: sg.x - PHYS.SEG_W / 2 - 2, y: sg.y - 9, w: PHYS.SEG_W + 4, h: 18 };
            if (overlap(en, box)) return true;
        }
        return false;
    }
    function walkEnemy(e) {
        e.vy = Math.min(e.vy + PHYS.GRAV, PHYS.MAX_FALL);
        var ahead = e.vx > 0 ? e.x + e.w + 3 : e.x - 3;
        if (solidAt(ahead, e.y + e.h + 2) || solidAt(e.x + (e.vx > 0 ? e.w + 2 : -2), e.y + e.h / 2)) e.vx = -e.vx;
        else if (!supportAt(ahead, e.y + e.h + 2) && e.vy >= 0) e.vx = -e.vx;
        e.x += e.vx;
        e.y += e.vy;
        restOnPlats(e);
        e.face = e.vx > 0 ? 1 : -1;
    }
    function supportAt(x, y) {
        if (solidAt(x, y)) return true;
        for (var i = 0; i < S.lv.plats.length; i++) {
            var p = S.lv.plats[i];
            if (x >= p.x && x < p.x + p.w && Math.abs(y - p.y) < 6) return true;
        }
        for (var b = 0; b < S.bridges.length; b++) {
            var sg = S.bridges[b].segs;
            for (var j = 0; j < sg.length; j++) if (Math.abs(x - sg[j].x) < PHYS.SEG_W && Math.abs(y - sg[j].y) < 10) return true;
        }
        return false;
    }
    function restOnPlats(e) {
        if (e.vy < 0) return;
        for (var i = 0; i < S.lv.plats.length; i++) {
            var p = S.lv.plats[i];
            if (e.x + e.w > p.x && e.x < p.x + p.w && e.y + e.h >= p.y && e.y + e.h <= p.y + 16) {
                e.y = p.y - e.h; e.vy = 0; return;
            }
        }
    }
    function flyEnemy(e) {
        e.t++;
        e.y = e.baseY + Math.sin(e.t * 0.045) * 26;
        e.x += e.vx > 0 ? ENEMY.flyer.spd : -ENEMY.flyer.spd;
        if (e.x < T + 2 || e.x + e.w > S.lv.cols * T - T - 2) e.vx = -e.vx;
        if (random() < 0.005) {
            var d = (S.player.x - e.x) > 0 ? 1 : -1;
            e.vx = Math.abs(e.vx) * d;
        }
        e.face = e.vx > 0 ? 1 : -1;
    }
    function jumpEnemy(e) {
        e.vy = Math.min(e.vy + PHYS.GRAV, PHYS.MAX_FALL);
        e.y += e.vy; e.x += e.vx;
        restOnPlats(e);
        if (solidAt(e.x + (e.vx > 0 ? e.w + 2 : -2), e.y + e.h / 2)) e.vx = -e.vx;
        e.jumpT--;
        if (e.jumpT <= 0 && e.vy === 0) {
            e.vy = -9 - random() * 3;
            e.vx = ((S.player.x > e.x ? 1 : -1) * ENEMY.jumper.spd) * (0.8 + random() * 0.6);
            e.jumpT = 40 + Math.floor(random() * 60);
        }
        e.face = e.vx > 0 ? 1 : -1;
    }
    function shootEnemy(e) {
        e.vy = Math.min(e.vy + PHYS.GRAV, PHYS.MAX_FALL);
        e.y += e.vy; restOnPlats(e);
        e.face = (S.player.x > e.x) ? 1 : -1;
        e.shootT--;
        var d = Math.abs(S.player.x - e.x) + Math.abs(S.player.y - e.y);
        if (e.shootT <= 0 && d < 340) {
            var ang = Math.atan2((S.player.y + S.player.h / 2) - (e.y + e.h / 2),
                                 (S.player.x + S.player.w / 2) - (e.x + e.w / 2));
            S.shots.push({ x: e.x + e.w / 2, y: e.y + e.h / 2,
                           vx: Math.cos(ang) * PROJ.SPD, vy: Math.sin(ang) * PROJ.SPD, life: PROJ.LIFE });
            e.shootT = 120; sfx('spit');
        }
    }
    // 掉什么全看这一句（r 是 0~1 的随机数）：killEnemy 和「满分池」估算共用它，
    // 免得改了掉落表之后面板上那句「认真玩一把大约能赢多少」还在念旧数字。
    function killEnemy(e, chain) {
        e.alive = false; S.killed++;
        var sc = chainScore(chain);
        S.score += sc; S.pops.push({ x: e.x + e.w / 2, y: e.y, t: 0, text: '+' + sc });
        burst(e.x + e.w / 2, e.y + e.h / 2, e.kind);
        sfx('kill');
        var drops = dropsFor(e.kind, random());
        for (var i = 0; i < drops.length; i++) {
            var it = mkItem(drops[i], e.x + e.w / 2 - 10 + i * 6, e.y);
            it.vy = -4; it.vx = (random() - 0.5) * 2.4; it.life = 600;
            S.items.push(it);
        }
    }

    /* ---------------- 道具 ---------------- */
    function updateItems() {
        var p = S.player;
        for (var i = S.items.length - 1; i >= 0; i--) {
            var it = S.items[i];
            if (it.taken) { S.items.splice(i, 1); continue; }
            // life=0 是关卡里摆死的道具（不过期）；打虫子掉下来的才带 600 帧倒计时
            if (it.life > 0 && --it.life <= 0) { S.items.splice(i, 1); continue; }
            if (it.vy !== undefined) {
                it.vy = Math.min(it.vy + 0.4, 8);
                it.x += it.vx || 0; it.y += it.vy;
                for (var k = 0; k < S.lv.plats.length; k++) {
                    var pl = S.lv.plats[k];
                    if (it.x + it.w > pl.x && it.x < pl.x + pl.w && it.y + it.h >= pl.y && it.y + it.h <= pl.y + 14 && it.vy > 0) {
                        it.y = pl.y - it.h; it.vy = -it.vy * 0.45;
                        if (Math.abs(it.vy) < 1) { it.vy = 0; it.vx = 0; }
                    }
                }
                if (solidAt(it.x + it.w / 2, it.y + it.h + 1)) { it.y -= 1; it.vy = -Math.abs(it.vy) * 0.4; }
            }
            if (it.y > S.waterY - 6) { splash(it.x + it.w / 2, S.waterY); S.items.splice(i, 1); continue; }
            if (overlap(p, it)) takeItem(it), S.items.splice(i, 1);
        }
    }
    function takeItem(it) {
        var sc = ITEM_SCORE[it.type] || 0;
        S.score += sc;
        if (sc) S.pops.push({ x: it.x + 10, y: it.y, t: 0, text: '+' + sc });
        if (it.type === 'wind') { S.boost = 600; toast('疾风草：跑得更快 10 秒'); }
        else if (it.type === 'conc') {
            S.maxBr = Math.min(PHYS.MAX_BR_CAP, S.maxBr + 1);
            toast('浓缩灭蚁剂：同时存在的光桥 ' + S.maxBr + ' 道');
        } else if (it.type === 'sun') {
            var n = 0;
            for (var i = 0; i < S.enemies.length; i++) {
                var e = S.enemies[i];
                if (e.alive && e.y > S.camY - 60 && e.y < S.camY + VH + 60) { killEnemy(e, 0); n++; }
            }
            toast('一束阳光：清掉屏幕上 ' + n + ' 只白蚁');
            shake(8);
        } else if (it.type === 'heart') {
            S.lives = Math.min(RULE.MAX_LIVES, S.lives + 1); toast('爱心盒：生命 +1');
        } else if (it.type === 'glow') { toast('发光菌 +1000 分'); }
        sfx('pick'); ring(it.x + 10, it.y + 10, '#ffe08a');
    }

    /* ---------------- 蚁酸潮 / 生死 ---------------- */
    function updateWater() {
        if (S.waterDelay > 0) {
            S.waterDelay--;
            if (S.waterDelay === PHYS.WATER_WARN) banner('蚁酸要涨上来了！', 120, true);
        } else {
            S.waterOn = true;
            S.waterSpd += PHYS.WATER_ACC;
            S.waterY -= S.waterSpd;
        }
        if (S.waterY < S.camY - VH) S.waterY = S.camY - VH;   // 追上镜头，别让人掉在空气里
        var p = S.player;
        if (p.waterSafe > 0) p.waterSafe--;
        if (!p.dead && p.waterSafe <= 0 && p.y + p.h > S.waterY) hurtPlayer(true);
    }
    function hurtPlayer(instant) {
        var p = S.player;
        if (p.inv > 0 && !instant) return;
        S.lives--; p.inv = PHYS.HURT_INV; sfx('hurt'); shake(10);
        splash(p.x + p.w / 2, Math.max(p.y + p.h, S.waterY));
        if (S.lives <= 0) { gameOver(); return; }
        respawn();
    }
    function respawn() {
        var p = S.player, lv = S.lv, sp = respawnSpot(p);
        p.x = sp.x; p.y = sp.y; p.vx = p.vy = 0; p.inv = PHYS.HURT_INV;
        p.waterSafe = PHYS.HURT_INV;                          // 复活这一下不挨酸（整层淹了也只一条命一条命地掉）
        p.rideBr = null; S.bridges = [];
        S.camY = clamp(p.y - VH * 0.6, 0, lv.heightPx - VH);
        toast(sp.dry ? '还剩 ' + S.lives + ' 条命，把你捞回没淹的平台上（蚁酸不会退回去）'
                     : '还剩 ' + S.lives + ' 条命，这一层已经全泡在蚁酸里了');
    }
    // 复活点（2026-10-14 修「第三关跳一半直接寄了」）。
    // 老写法把每条命都放回本层最底下那个出生点，而蚁酸只涨不退 ⇒ 水面一旦漫过那一格，
    // 复活即泡酸，酸这一发走的又是「无视无敌帧」的即死，三条命在三帧内一起烧光
    // （活体复现：脚底 1920 落在水面 1889 下面 31 px，命数 3→2→1→0）。
    // 现在找「顶面还在酸面之上三格（≈96px）」的最低那道平台落脚：既不是把人从半山腰甩回山脚，
    // 也留够爬走的工夫（水面每帧才涨 0.26 起，96px 就是五六秒）；
    // 三格都挑不出才退到一格，全层泡穿才回出生点 —— 那种局面由 waterSafe 兜住，一次只掉一条命。
    function respawnSpot(p) {
        var lv = S.lv, T = PHYS.TILE, pcx = p.x + p.w / 2;
        var best = lowestDry(lv, 3 * T, pcx) || lowestDry(lv, T, pcx);
        if (!best) return { x: lv.start.x, y: lv.start.y, dry: false };
        var cx = clamp(pcx, best.x + p.w / 2, best.x + Math.max(p.w, best.w) - p.w / 2);
        return { x: clamp(cx - p.w / 2, T, (lv.cols - 1) * T - p.w), y: best.y - p.h, dry: true };
    }
    // 干平台里最低的那道（y 最大 = 离酸最近、白捡的高度最少）；同样干的话挑离死点横向近的那道
    function lowestDry(lv, gap, pcx) {
        var best = null;
        for (var i = 0; i < lv.plats.length; i++) {
            var pr = lv.plats[i];
            if (pr.y > S.waterY - gap) continue;                // 顶面离酸面不足 gap 的不算干
            var d = Math.abs(pr.x + pr.w / 2 - pcx);
            var bd = best ? Math.abs(best.x + best.w / 2 - pcx) : Infinity;
            if (!best || pr.y > best.y || (pr.y === best.y && d < bd)) best = pr;
        }
        return best;
    }
    function touchGoal() {
        var g = S.lv.goal, p = S.player;
        if (Math.abs((p.x + p.w / 2) - g.x) < 46 && Math.abs((p.y + p.h) - g.y) < 46) {
            S.score += RULE.CLEAR_SCORE;
            S.pops.push({ x: g.x, y: g.y - 20, t: 0, text: '过关 +' + RULE.CLEAR_SCORE });
            sfx('clear'); shake(12);
            for (var i = 0; i < 40; i++) spark(g.x, g.y - 10, 3, 3, ['#fbd31a', '#d87884', '#9fd94a'][i % 3]);
            if (S.levelIdx >= LEVELS.length - 1) winAll();
            else { S.mode = 'clear'; S.clearT = 170; banner('清干净了！', 170); }
        }
    }

    /* ---------------- 相机 / 特效 ---------------- */
    function updateCamera() {
        var p = S.player, target = clamp(p.y + p.h - VH * 0.62, 0, S.lv.heightPx - VH);
        S.camY += (target - S.camY) * 0.12;
        S.camY = clamp(S.camY, 0, S.lv.heightPx - VH);
        if (S.shake > 0) S.shake *= 0.86;
    }
    function shake(n) { S.shake = Math.max(S.shake, n); }
    function spark(x, y, sp, life, col) {
        S.parts.push({ x: x, y: y, vx: (visualRandom() - 0.5) * sp, vy: -visualRandom() * sp,
                       life: life * 12, max: life * 12, col: col, g: 0.03, sz: 2 });
    }
    function crumble(x, y) {
        S.parts.push({ x: x, y: y, vx: (visualRandom() - 0.5) * 1.6, vy: visualRandom() * 1.2,
                       life: 28, max: 28, col: ['#e04a4a', '#f0a020', '#f2d838', '#4ac060', '#4a90e0'][Math.floor(visualRandom() * 5)], g: 0.15, sz: 3 });
    }
    function burst(x, y, kind) {
        var col = { walker: '#d8c49a', flyer: '#cfe0ff', jumper: '#e07a2a', shooter: '#a8d94a' }[kind] || '#fff';
        for (var i = 0; i < 12; i++) {
            var a = (i / 12) * Math.PI * 2;
            S.parts.push({ x: x, y: y, vx: Math.cos(a) * (1 + visualRandom() * 2), vy: Math.sin(a) * (1 + visualRandom() * 2),
                           life: 26, max: 26, col: col, g: 0.06, sz: 3 });
        }
    }
    function puff(x, y, n) {
        for (var i = 0; i < n; i++) S.parts.push({ x: x + (visualRandom() - 0.5) * 14, y: y,
            vx: (visualRandom() - 0.5) * 1.4, vy: -visualRandom() * 0.8, life: 20, max: 20, col: '#c9b39a', g: -0.01, sz: 3 });
    }
    function ring(x, y, col) {
        for (var i = 0; i < 8; i++) {
            var a = (i / 8) * Math.PI * 2;
            S.parts.push({ x: x, y: y, vx: Math.cos(a) * 2, vy: Math.sin(a) * 2, life: 18, max: 18, col: col, g: 0, sz: 2 });
        }
    }
    function splash(x, y) {
        for (var i = 0; i < 10; i++) S.parts.push({ x: x, y: y, vx: (visualRandom() - 0.5) * 3, vy: -1 - visualRandom() * 3,
                                                   life: 26, max: 26, col: PAL.acid, g: 0.16, sz: 3 });
    }
    function updateFx() {
        for (var i = S.parts.length - 1; i >= 0; i--) {
            var p = S.parts[i];
            p.life--; p.x += p.vx; p.y += p.vy; p.vy += p.g;
            if (p.life <= 0) S.parts.splice(i, 1);
        }
        for (var j = S.pops.length - 1; j >= 0; j--) {
            S.pops[j].t++; S.pops[j].y -= 0.7;
            if (S.pops[j].t > 60) S.pops.splice(j, 1);
        }
    }


  if(saved){if(saved.version!==ANTGUARD_ENGINE_VERSION||saved.seed!==seed)throw new TypeError('Invalid antguard snapshot');S=structuredClone(saved.state);rngState=saved.rngState;fxState=saved.fxState;previous=saved.previous;}
  else loadLevel(0);
  function step(mask){
    if(!Number.isInteger(mask)||mask<0||mask>15)throw new TypeError('Invalid antguard input');
    if(S.mode!=='play'&&S.mode!=='clear')return false;
    events=[];
    IN={left:!!(mask&1),right:!!(mask&2),jump:!!(mask&4),fire:!!(mask&8),jumpEdge:!!(mask&4)&&!(previous&4),fireEdge:!!(mask&8)&&!(previous&8)};previous=mask;
    S.frame++;
    if(S.mode==='play'){
      updatePlayer();updateBridges();
      if(S.mode==='play')updateEnemies();
      if(S.mode==='play')updateItems();
      if(S.mode==='play')updateWater();
      if(S.mode==='play')touchGoal();
      updateCamera();updateFx();S.best=Math.max(S.best,S.score);
    }else{updateFx();updateCamera();if(--S.clearT<=0){loadLevel(S.levelIdx+1);S.mode='play';}}
    if(S.frame>=ANTGUARD_RULES.maxFrames&&(S.mode==='play'||S.mode==='clear'))finish('over');
    return true;
  }
  return {step,state:()=>S,events:()=>events.splice(0),snapshot:()=>({version:ANTGUARD_ENGINE_VERSION,seed,rngState,fxState,previous,state:structuredClone(S)})};
}
