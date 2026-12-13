/* Public alchemy GEO, artwork, recipes and animation are retained. Account, inventory, clock and results come from the authenticated server. */
(function () {
    'use strict';

    var $ = function (id) { return document.getElementById(id); };
    function box(el, g) {
        el.style.left = g[0] + '%'; el.style.top = g[1] + '%';
        el.style.width = g[2] + '%'; el.style.height = g[3] + '%';
    }

    // ---------- 几何：百分数 = 舞台 1024x630 的百分数 ----------
    // 来源链：掩膜 NCC 在参考截图上量矩形（tmp/alch2/match_segs.py → ref_fit2.json）→
    // st() 折算到舞台（tmp/alch2/layout.py 的 REF_RECT，参考→舞台 x*0.77693 / (y-60)*0.77693）→
    // tmp/alch2/build_assets.py 烘成 1:1 贴片并写 tmp/alch2/css_pos.json → 这里抄成百分数。
    // 换底图或换参考图必须重跑那一套，别手改这几个数；复核图 tmp/alch2/preview.png 与 compare.png。
    var GEO = {
        pot: [23.672, 27.619, 48.184, 63.762],
        // 搅拌动画两层：4x4 雪碧图，格子尺寸就是这里的宽高（烘图时按舞台 1:1 重采样过）
        stirGoo: [27.266, 33.794, 41.504, 37.46],
        stirWand: [30.957, -4.571, 47.168, 71.27],
        // 液面上那三件装饰（小黄鸭/树枝/贝壳），照参考图压在涡上面、料下面
        duck: [43.779, 32.683, 7.715, 11.746],
        branch: [54.326, 43.159, 6.055, 13.016],
        blob: [39.229, 50.19, 5.078, 7.619],
        // 桌面道具
        tray: [9.18, 78.19, 24.121, 10.159],
        wand: [2.275, 65.365, 20.508, 22.222],
        tube: [21.855, 43.048, 12.891, 35.079],
        flask: [8.193, 56.365, 8.691, 19.048],
        horn: [15.937, 87.556, 8.398, 13.651],
        // 云朵倒计时 + 叶形进度槽 + 羊皮卷 + 十二孔矿板
        cloud: [4.932, 17.889, 29.98, 38.254],
        scroll: [67.91, -1.857, 26.953, 58.571],
        board: [65.322, 50.683, 26.074, 50.0],
        // 投料带：药水液面椭圆的内接一条（四角都验过在椭圆里）
        potion: [31.416, 45.032, 33.203, 19.524],
        cloudNum: [13.926, 26.302, 12.012, 11.429],
        cloudBar: [10.176, 40.841, 19.531, 6.349],
        scrollTag: [70.0, 11.7, 8.6, 3.7],
        // 【合成说明】那三行（玩家 10-08 点名的原话，逐字照抄，见 HOWTO）
        howto: [70.0, 18.0, 23.0, 23.5],
        tip: [70.0, 42.0, 23.0, 11.5],
        // 成功率：玩家圈的那格 = 矿板右边那条窄缝，竖着摆一口火苗形的罐子
        rateGauge: [91.3, 62.0, 6.9, 35.5],
        // 锅底火光：立绘自己烤死的那圈橙色，亮度跟着火候走
        potFire: [29.454, 78.629, 36.62, 10.202],
        // 卡盘上那四格白心（量自 segment_005 自己：x 27/199/368/541、y15、150x142 / 722x186）。
        // 10-08 复核参考图：四格同一个 y，卡盘没斜，所以旧表里那几个 rotate 值一律丢掉。
        cards: [
            [10.078, 79.016, 4.98, 7.778],
            [15.83, 79.016, 4.98, 7.778],
            [21.475, 79.016, 4.98, 7.778],
            [27.256, 79.016, 4.98, 7.778]
        ],
        // 矿板上 12 口坑：3 列 4 行（列心 21.5/47.3/72.8%，行心 11/36/61/81%，量自参考图那 12 颗宝石）。
        // 10-08 玩家点名「矿石图标整体放大」：坑框从 4.688x8.254 撑到 6.0x9.6（各边中心不动、只扩框），
        // 列间距还剩 7px、第三行与第四行还剩 2.5px，再撑就要压到隔壁坑了。
        holes: [
            [67.928, 51.359, 6.0, 9.6], [74.656, 51.359, 6.0, 9.6], [81.297, 51.359, 6.0, 9.6],
            [67.928, 63.867, 6.0, 9.6], [74.656, 63.867, 6.0, 9.6], [81.297, 63.867, 6.0, 9.6],
            [67.928, 76.359, 6.0, 9.6], [74.656, 76.359, 6.0, 9.6], [81.297, 76.359, 6.0, 9.6],
            [67.928, 86.359, 6.0, 9.6], [74.656, 86.359, 6.0, 9.6], [81.297, 86.359, 6.0, 9.6]
        ],
        // 标题那行美术字：10-08 晚从用户补发的高清原版截图里抠出来的（303x95 的 ref 像素框
        // 191,18..494,113 折算到 1024 舞台 = 339x106），所以这一格不是给文字撑的框，是图自己的框。
        title: [20.897, 3.201, 33.151, 16.894],
        // 三颗钮摆在锅底下那条空地板（x 379..655 / y 575..619）：不许压卡盘、也不许压矿板
        brew: [37.0, 91.3, 13.0, 7.0],
        clear: [51.0, 92.2, 6.0, 5.2],
        rule: [58.0, 92.2, 6.0, 5.2],
        card: [16.0, 13.0, 68.0, 74.0]      // 配方浮层
    };

    // ---------- 规则表（面板上每一个数字都从这里念，见 renderRule）----------
    var RULE = {
        // 炼製时长 = 搅拌动画播 LOOPS 遍。动画 16 帧，一帧 33ms ≈ 30 帧/秒：
        // 这个数是挑出来的，不是照抄 Flash 原速（41ms）。41 在 60Hz 上是 2.46 个 vsync，
        // 每帧实际显示 2/3 个 vsync 交替 → 看着就「卡卡的」；33 正好压在 2 个 vsync 上（120Hz 是 4 个）。
        // 一遍 528ms、三遍约 1.6 秒：10-08 用户点名不要那种干等的墙上时钟。
        FRAMES: 16, COLS: 4, ROWS: 4, FRAME_MS: 33,
        LOOPS: 3,
        IDLE_MS: 240,       // 没炼的时候慢慢搅（后台回来也不会僵：帧号按经过时间算）
        BREW_MS: 3 * 16 * 33,   // 下面立刻按 LOOPS/FRAMES/FRAME_MS 重算，这里只写个样子
        BASE: 15,           // 空手一锅的地板成功率
        MAT: 5,             // 每样素材加的点数（一锅最多三样）
        MAT_MAX: 3,         // 一锅放得下两到三样素材：三样是 10-15 给「成品」新开的那一档
        GEM_MAX: 5,         // 一锅最多投 5 颗矿石
        RAINBOW: 2,         // 成功、而且这一锅没用炫彩石起火时，额外炼出 1 颗炫彩石的概率（%）
        ART_VERSION: 'alch9'
    };
    RULE.LOOP_MS = RULE.FRAMES * RULE.FRAME_MS;
    RULE.BREW_MS = RULE.LOOPS * RULE.LOOP_MS;
    // 羊皮卷上那三行字：玩家 10-08 逐字给的话，别改词、别并成一行（自测 tmp/alchemy/check.js 按这三行比）。
    var HOWTO = ['把成长元素和石头放入小锅，', '用鼠标转动魔棒，搅拌液体，', '就能合成咯！'];
    // 素材：id 就是背包行的第 2 格（捕捉成长剂结算写进去的那四个）
    var MATS = [
        { id: 'tudou', name: '土豆' },
        { id: 'shuicong', name: '水葱' },
        { id: 'fengmi', name: '风蜜' },
        { id: 'huoji', name: '火鸡' }
    ];
    // 矿石：price 抄银行「宝石收购机」那张表（canvas/ore_recycle/ore.js 的 GEMS），
    // 档位就按收购价排 —— 同一样东西在两个面板里不能说两套话，自测 tmp/alchemy/check.js 会两头比。
    // hole = 摆在 GEO.holes 的第几口坑（照玩家参考图：炫彩石在左上角）。
    var GEMS = [
        { id: '12', name: '炫彩石', price: 500, hole: 0, sure: true },
        { id: '11', name: '黑金刚', price: 200, hole: 1 },
        { id: '3', name: '月光白钻', price: 200, hole: 2 },
        { id: '4', name: '猫眼石', price: 100, hole: 3 },
        { id: '5', name: '祖母绿', price: 100, hole: 4 },
        { id: '7', name: '红宝石', price: 100, hole: 5 },
        { id: '6', name: '尖晶石', price: 50, hole: 6 },
        { id: '10', name: '紫牙乌', price: 50, hole: 7 },
        { id: '9', name: '樱桃石', price: 10, hole: 8 },
        { id: '8', name: '琥珀', price: 10, hole: 9 },
        { id: '2', name: '花生石', price: 2, hole: 10, none: true },
        { id: '1', name: '鹅卵石', price: 2, hole: 11 }
    ];
    // 收购价 → 每颗加的成功率。炫彩石另算：它直接把火顶满。
    var BONUS = { 2: 3, 10: 10, 50: 18, 100: 28, 200: 40 };
    // 素材配对 → 产物。前两样一对是世界里已有的魔法道具（图标、用法、商城都现成）；
    // 带 c 的那三条是三样凑一锅，出的是「成品」：不进商城、只能炼或在跳蚤市场收。
    var RECIPES = [
        { a: 'tudou', b: 'shuicong', out: 'bianbiandou', name: '百变豆' },
        { a: 'tudou', b: 'fengmi', out: 'qingteng', name: '竹蜻蜓' },
        { a: 'shuicong', b: 'fengmi', out: 'waterball', name: '水球' },
        { a: 'huoji', b: 'fengmi', out: 'feather', name: '流星羽毛' },
        { a: 'huoji', b: 'tudou', out: 'libao', name: '礼炮' },
        { a: 'huoji', b: 'shuicong', out: 'waterball', name: '水球' },
        { a: 'tudou', b: 'shuicong', c: 'fengmi', out: 'mumilongguo', name: '木木龙果' },
        { a: 'shuicong', b: 'fengmi', c: 'huoji', out: 'mamahayu', name: '马马哈鱼' },
        { a: 'tudou', b: 'shuicong', c: 'huoji', out: 'xiaolibocai', name: '小力菠菜' }
    ];
    var MAT_AT = {};
    for (var mi = 0; mi < MATS.length; mi++) MAT_AT[MATS[mi].id] = MATS[mi];
    var GEM_AT = {};
    for (var gi = 0; gi < GEMS.length; gi++) GEM_AT[GEMS[gi].id] = GEMS[gi];
    function recInputs(r) { return [r.a, r.b, r.c].filter(Boolean); }
    function recKey(r) { return recInputs(r).sort().join('+'); }
    var REC_AT = {};
    for (var ri = 0; ri < RECIPES.length; ri++) REC_AT[recKey(RECIPES[ri])] = RECIPES[ri];
    // 锅里那几样（各样最多一枚，点第二下是夹回去）配不配得上一条配方
    function recipeOf(mats) { return REC_AT[mats.slice().sort().join('+')] || null; }
    // 还没配得上，但再添一样就有戏：给「已下锅」那句提示用，免得三样的配方看着像炼不出来
    function canGrow(mats) {
        if (mats.length >= RULE.MAT_MAX) return false;
        for (var i = 0; i < RECIPES.length; i++) {
            var ids = recInputs(RECIPES[i]);
            if (ids.length <= mats.length) continue;
            var all = true;
            for (var j = 0; j < mats.length; j++) if (ids.indexOf(mats[j]) < 0) { all = false; break; }
            if (all) return true;
        }
        return false;
    }
    function bonusOf(g) { return g.sure ? 100 : (typeof g.bonus === 'number' ? g.bonus : (BONUS[g.price] || 0)); }

    // ---------- Authenticated account adapter; no browser asset ledger ----------
    var authority = null, confirmed = false, disposed = false, epoch = 0, requestEpoch = 0;
    var acceptedAt = 0, serverAt = 0, pendingRequest = null, seenReceipts = {}, clockTimers = [], rafId = 0;
    var initialContext = null, parentApi = null, parentWindow = null, standaloneProfile = null;
    function host() {
        try { if (window.parent !== window && window.parent.BoxAPI) return window.parent; } catch (_) { }
        return window;
    }
    parentWindow = host(); parentApi = parentWindow.BoxAPI || null;
    function context() {
        var p = parentApi && parentApi.getProfile ? parentApi.getProfile() : standaloneProfile;
        if (!p) return null;
        var scene = parentWindow.BoxGame ? parentWindow.BoxGame.scene : p.scene;
        return {account: String(p.account || ''), server: p.server, scene: scene, owner: String(p.visitOwner || '')};
    }
    function same(a, b) { return !!a && !!b && a.account === b.account && a.server === b.server && a.scene === b.scene && a.owner === b.owner; }
    function attached() {
        try { return window.parent === window || !!window.frameElement && window.frameElement.isConnected; } catch (_) { return false; }
    }
    function current(slot) { return !disposed && attached() && slot.epoch === epoch && same(slot.context, context()); }
    function serverNow() { return serverAt + Math.max(0, Date.now() - acceptedAt); }
    function request(path, body) {
        var init = {adoptProfile: false};
        if (body) { init.method = 'POST'; init.body = body; }
        if (parentApi && parentApi.request) return parentApi.request(path, init);
        return fetch(path, {method: body ? 'POST' : 'GET', credentials: 'same-origin', cache: 'no-store', headers: body ? {'Content-Type': 'application/json'} : {}, body: body ? JSON.stringify(body) : undefined})
            .then(function (response) { return response.json().then(function (data) { if (!response.ok) { var error = new Error(data.message || data.error && data.error.message || '读取炼金资料失败'); error.status = response.status; error.code = data.code || data.error && data.error.code; throw error; } return data; }); });
    }
    function countOf(id) {
        if (!authority) return 0;
        var m = authority.materials.find(function (r) { return r.id === String(id); });
        if (m) return m.quantity;
        var g = authority.gems.find(function (r) { return r.legacyId === String(id) || r.id === String(id); });
        return g ? g.quantity : 0;
    }
    function adopt(data, slot) {
        if (!current(slot) || slot.requestEpoch !== requestEpoch) return false;
        var p = data.profile, a = data.alchemy, c = slot.context;
        if (!p || !a || String(p.account) !== c.account || p.server !== c.server || p.scene !== 'treeHouse' || c.scene !== 'treeHouse' || String(a.owner && a.owner.account) !== c.account || typeof a.contextToken !== 'string' || !Number.isSafeInteger(data.serverTime)) return false;
        var currentProfile = parentApi && parentApi.getProfile ? parentApi.getProfile() : standaloneProfile;
        if (currentProfile && Number.isSafeInteger(currentProfile.revision) && p.revision < currentProfile.revision) return false;
        if (p.visitOwner && p.visitOwner !== p.account) return false;
        authority = a; confirmed = true; serverAt = data.serverTime; acceptedAt = Date.now(); brew = a.brew || null;
        RULE.BASE = a.rules.basePercent; RULE.MAT = a.rules.materialPercent; RULE.MAT_MAX = a.rules.maxMaterials;
        RULE.GEM_MAX = a.rules.maxGems; RULE.RAINBOW = a.rules.rainbowPercent; RULE.BREW_MS = a.rules.durationMs;
        for (var i = 0; i < GEMS.length; i++) {
            var g = a.gems.find(function (r) { return r.legacyId === GEMS[i].id; });
            if (g) { GEMS[i].price = g.price; GEMS[i].sure = g.sure; GEMS[i].none = !g.allowed; GEMS[i].bonus = g.bonusPercent; }
        }
        if (parentApi && parentApi.adopt) parentApi.adopt(p); else standaloneProfile = p;
        initialContext = context();
        renderRule(); render(); return true;
    }
    function loadAuthority() {
        if (disposed || busy || pendingRequest || !attached()) return Promise.resolve();
        var c = context(); if (!c || c.scene !== 'treeHouse' || initialContext && !same(initialContext, c)) { close(); return Promise.resolve(); }
        var slot = {epoch: epoch, context: c, requestEpoch: ++requestEpoch};
        return request('/api/alchemy').then(function (data) {
            var wasConfirmed = confirmed;
            if (!adopt(data, slot)) return;
            if (brew) say('锅上还炖着一锅，搅拌完按「出炉」揭盖。');
            else if (!wasConfirmed) say('先从左下选择两到三样成长素材，再投入矿石，按「开炼」开始。');
        }).catch(function (error) { if (current(slot)) { confirmed = false; say(error.message || '炼金资料暂时读不到，请稍后重试'); render(); } });
    }
    function close() {
        if (disposed) return; disposed = true; epoch++; requestEpoch++; confirmed = false; busy = false; pendingRequest = null; authority = null; brew = null; plan = {mats: [], gems: {}};
        for (var i = 0; i < clockTimers.length; i++) clearInterval(clockTimers[i]); clockTimers = []; cancelAnimationFrame(rafId);
        if (parentWindow && parentWindow.removeEventListener) for (var j = 0; j < 4; j++) parentWindow.removeEventListener(['box:profile', 'box:scenechanged', 'box:logout', 'pagehide'][j], contextChanged);
        say('炼金窗口已关闭。'); render();
    }
    function contextChanged(event) { if (event && (event.type === 'box:logout' || event.type === 'pagehide') || initialContext && !same(initialContext, context())) close(); }


    // ---------- 状态 ----------
    var plan = { mats: [], gems: {} };      // 待下锅：素材 id 数组 + {矿石id: 颗数}
    var brew = null;                        // Authoritative public server brew.
    var busy = false;
    function say(t) { $('tip').textContent = t; }
    function gemTotal() { var n = 0; for (var k in plan.gems) n += plan.gems[k]; return n; }
    function rateNow() {
        var r = RULE.BASE + RULE.MAT * plan.mats.length;
        for (var k in plan.gems) {
            var g = GEM_AT[k];
            if (!g) continue;
            if (g.sure) return 100;
            r += bonusOf(g) * plan.gems[k];
        }
        return Math.max(0, Math.min(100, r));
    }
    function rateOfBrew(b) {
        if (!b) return 0;
        for (var i = 0; i < b.gems.length; i++) if (GEM_AT[b.gems[i].id] && GEM_AT[b.gems[i].id].sure) return 100;
        return Math.max(0, Math.min(100, RULE.BASE + RULE.MAT * b.mats.length + (function () {
            var s = 0;
            for (var j = 0; j < b.gems.length; j++) s += bonusOf(GEM_AT[b.gems[j].id]) * b.gems[j].n;
            return s;
        })()));
    }

    // ---------- 锅里那一排投料（点一下退一颗）----------
    function tokens() {
        var box2 = $('potTokens'), html = '';
        var arr = [];
        for (var i = 0; i < plan.mats.length; i++) arr.push({ id: plan.mats[i], name: MAT_AT[plan.mats[i]].name, icon: './assets/items/' + plan.mats[i] + '.png', n: 1, kind: 'm' });
        for (var k in plan.gems) if (plan.gems[k] > 0) {
            var g = GEM_AT[k];
            arr.push({ id: k, name: g.name, icon: './assets/gems/' + k + '.png', n: plan.gems[k], kind: 'g' });
        }
        var w = 100 / Math.max(1, arr.length);
        for (var j = 0; j < arr.length; j++) {
            var t = arr[j];
            // 三层片子排在 .tk 里面，DOM 顺序 = 层序：涟漪 → 本体（下半截渐隐）→ 药水膜。
            // 图和膜的 url 都写在这两片自己的 style 上（同一个基准，别绕外部样式表），
            // center/contain 一套：素材有方有扁，本体画多大、膜就糊多大，两层严丝合缝。
            // 注意本体走 background 简写：background-image 不认「center/contain no-repeat」这套后缀，
            // 写成 background-image 整条声明会被浏览器丢掉 —— 图标一个都不画，只剩膜和涟漪在液面上飘。
            var fit = 'url(' + t.icon + ') center/contain no-repeat';
            html += '<div class="tk sinkable" data-kind="' + t.kind + '" data-id="' + t.id + '" style="left:' +
                (j * w + w * 0.18) + '%;width:' + (w * 0.64) + '%;height:70%;top:12%">' +
                '<i class="wave"></i><i class="body" style="background:' + fit + '"></i>' +
                '<i class="sink" style="-webkit-mask:' + fit + ';mask:' + fit + '"></i>' +
                (t.n > 1 ? '<b>' + t.n + '</b>' : '') + '</div>';
        }
        box2.innerHTML = html || '';
    }

    // ---------- 摆盘 ----------
    function build() {
        box($('title'), GEO.title);
        box($('potArt'), GEO.pot);
        box($('potFire'), GEO.potFire);
        box($('stirGoo'), GEO.stirGoo);
        box($('stirWand'), GEO.stirWand);
        box($('duck'), GEO.duck);
        box($('branch'), GEO.branch);
        box($('blob'), GEO.blob);
        box($('potTokens'), GEO.potion);
        box($('flash'), GEO.potion);
        box($('trayArt'), GEO.tray);
        box($('wandArt'), GEO.wand);
        box($('tubeArt'), GEO.tube);
        box($('flaskArt'), GEO.flask);
        box($('hornArt'), GEO.horn);
        box($('cloudArt'), GEO.cloud);
        box($('cloudNum'), GEO.cloudNum);
        box($('cloudBar'), GEO.cloudBar);
        box($('scrollArt'), GEO.scroll);
        box($('scrollTag'), GEO.scrollTag);
        box($('howto'), GEO.howto);
        box($('tip'), GEO.tip);
        box($('rateGauge'), GEO.rateGauge);
        box($('boardArt'), GEO.board);
        box($('brewBtn'), GEO.brew);
        box($('claimBtn'), GEO.brew);
        box($('clearBtn'), GEO.clear);
        box($('ruleBtn'), GEO.rule);
        box($('ruleCard'), GEO.card);

        // 【合成说明】那三行：字在 HOWTO 里（玩家逐字给的原话），这里只管一行一个 <p> 摆上去。
        var ht = '';
        for (var hi = 0; hi < HOWTO.length; hi++) ht += '<p>' + HOWTO[hi] + '</p>';
        $('howto').innerHTML = ht;

        var i2, c;
        for (i2 = 0; i2 < MATS.length; i2++) {
            c = GEO.cards[i2];
            var m = document.createElement('div');
            m.className = 'slot mat'; m.setAttribute('role', 'button'); m.setAttribute('tabindex', '0'); m.setAttribute('aria-label', MATS[i2].name);
            m.setAttribute('data-id', MATS[i2].id);
            box(m, c);
            m.innerHTML = '<img src="./assets/items/' + MATS[i2].id + '.png" alt="">' +
                '<span class="num">0</span>';
            $('cards').appendChild(m);
        }
        for (i2 = 0; i2 < GEMS.length; i2++) {
            var g2 = GEMS[i2], h = GEO.holes[g2.hole];
            c = document.createElement('div');
            c.className = 'slot gem'; c.setAttribute('role', 'button'); c.setAttribute('tabindex', '0'); c.setAttribute('aria-label', g2.name);
            c.setAttribute('data-id', g2.id);
            box(c, h);
            // 玩家 10-08 点名：坑顶上那串「必成 / +40 / +28 …」删掉。火候的数字只在这一处念：
            // 按「配方」弹的那张表（renderRule 里同一份 bonusOf，口径还是只有一份）。
            c.innerHTML = '<img src="./assets/gems/' + g2.id + '.png" alt="">' +
                '<span class="num">0</span>';
            $('holes').appendChild(c);
        }
        $('potTokens').addEventListener('click', function (e) {
            var t = e.target && e.target.closest ? e.target.closest('.tk') : null;
            if (!t || brew || !confirmed || busy || pendingRequest) return;
            if (t.getAttribute('data-kind') === 'm') {
                var id = t.getAttribute('data-id'), k = plan.mats.indexOf(id);
                if (k >= 0) plan.mats.splice(k, 1);
            } else {
                var id2 = t.getAttribute('data-id');
                if (plan.gems[id2]) { plan.gems[id2]--; if (plan.gems[id2] <= 0) delete plan.gems[id2]; }
            }
            render();
        });
        $('cards').addEventListener('click', function (e) { pickMat(e); });
        $('holes').addEventListener('click', function (e) { pickGem(e); });
        $('brewBtn').addEventListener('click', doBrew);
        $('claimBtn').addEventListener('click', doClaim);
        $('clearBtn').addEventListener('click', function () {
            if (brew || busy || pendingRequest) return;
            plan = { mats: [], gems: {} };
            say('锅刷干净了，什么都没吃。');
            render();
        });
        $('ruleBtn').addEventListener('click', function () { $('ruleCard').classList.add('show'); $('ruleMask').classList.add('show'); });
        $('ruleCard').addEventListener('click', function (e) {
            if (e.target && String(e.target.className).indexOf('rc-close') >= 0) {
                $('ruleCard').classList.remove('show'); $('ruleMask').classList.remove('show');
            }
        });
    }

    // ---------- 搅拌动画：两张 4x4 雪碧图按经过时间拨帧 ----------
    // 主驱动是下面的 rAF（切换点落在 vsync 上才不抖）。不许只挂 rAF：后台标签页会把 rAF 掐了，
    // 回来就停在旧帧上（这套坑记在案），所以那支 40ms 定时器留着兜底 —— animTick 幂等（同一帧不写样式），
    // 两支一起跑各拨各的时间，不会互相抢帧。
    // 帧号 = 累计相位取整；变速（慢慢搅 ↔ 开炼快搅）只改相位推进速度，所以接缝不会跳。
    var animPhase = 0, animLast = 0, animFrame = -1;
    function stirMs() {
        if (!brew) return RULE.IDLE_MS;
        return serverNow() < brew.doneAt ? RULE.FRAME_MS : RULE.IDLE_MS;
    }
    function setFrame(el, f) {
        var col = f % RULE.COLS, row = Math.floor(f / RULE.COLS);
        el.style.backgroundPosition = (col * 100 / (RULE.COLS - 1)).toFixed(3) + '% ' +
            (row * 100 / (RULE.ROWS - 1)).toFixed(3) + '%';
    }
    function animTick() {
        var now = Date.now();
        var dt = animLast ? Math.min(600, now - animLast) : 0;   // 后台回来别一次跳一大截
        animLast = now;
        animPhase += dt / stirMs();
        var f = Math.floor(animPhase) % RULE.FRAMES;
        if (f === animFrame) return;   // 同帧不重写：每 16ms 白写两行样式，合成器跟着一起抖
        animFrame = f;
        setFrame($('stirGoo'), f);
        setFrame($('stirWand'), f);
    }
    function slotOf(sel, id) {
        var all = document.querySelectorAll(sel);
        for (var i = 0; i < all.length; i++) if (all[i].getAttribute('data-id') === String(id)) return all[i];
        return null;
    }
    function pickMat(e) {
        var s = e.target && e.target.closest ? e.target.closest('.slot') : null;
        if (!s || brew || !confirmed || busy || pendingRequest) return;
        var id = s.getAttribute('data-id');
        if (plan.mats.indexOf(id) >= 0) {
            plan.mats.splice(plan.mats.indexOf(id), 1);
            say(MAT_AT[id].name + ' 夹回桌上了。');
        } else if (plan.mats.length >= RULE.MAT_MAX) {
            say('一锅只放得下 ' + RULE.MAT_MAX + ' 样素材：先点锅里那颗「' + MAT_AT[plan.mats[0]].name + '」把它夹出来。');
        } else if (countOf(id) < 1) {
            say('背包里没有' + MAT_AT[id].name + '：去「捕捉成长剂」里拿网兜捞，树上会随机冒出来。');
        } else {
            plan.mats.push(id);
            var r = plan.mats.length >= 2 ? recipeOf(plan.mats) : null;
            var names = [];
            for (var pi = 0; pi < plan.mats.length; pi++) names.push(MAT_AT[plan.mats[pi]].name);
            // 炼出什么要到出炉那一刻才揭（玩家点名留随机性）：这里只说「凑齐了」，不念产物
            say(r ? names.join(' + ') + ' ' + plan.mats.length + ' 样凑齐了。再往右边投几颗矿石起火，炼出什么开了炼才知道。'
                : plan.mats.length === 1 ? '已下锅：' + MAT_AT[id].name + '。再挑一样，两样凑齐才开得了炼。'
                    : canGrow(plan.mats) ? '已下锅：' + names.join('、') + '。这几样还差一味，再添一样才凑得成一条配方。'
                        : '这几样凑一块儿冒不出东西：按「配方」看一眼哪几样搭。');
        }
        render();
    }
    function pickGem(e) {
        var s = e.target && e.target.closest ? e.target.closest('.slot') : null;
        if (!s || brew || !confirmed || busy || pendingRequest) return;
        var id = s.getAttribute('data-id'), g = GEM_AT[id];
        if (g.none) { say('花生石是花生星球那点花生的壳，扔进锅里只会糊一锅渣。'); return; }
        if (g.sure && gemTotal() > 0) { say('炫彩石一颗顶满：已经投了别的矿石，先点锅里那颗退出来再放它。'); return; }
        // 反方向也要拦：锅里已经有炫彩石时再丢别的矿进来，火还是顶满，但那一颗其实白烧。
        if (!g.sure && plan.gems['12']) { say('炫彩石一颗顶满，和别的矿不搭：先点锅里那颗炫彩石退出来。'); return; }
        if (gemTotal() >= RULE.GEM_MAX) { say('一锅最多投 ' + RULE.GEM_MAX + ' 颗矿石，火已经够旺了。'); return; }
        var have = countOf(id), used = plan.gems[id] || 0;
        if (have - used < 1) { say('背包里没有' + g.name + '：去花生星球挖矿，或在跳蚤市场收一颗。'); return; }
        plan.gems[id] = used + 1;
        say(g.name + (g.sure ? ' → 火候顶满，这一锅必定炼成。' : ' 投 ' + (used + 1) + ' 颗，成功率 ' + rateNow() + '%。'));
        render();
    }

    // ---------- 开炼 / 出炉 ----------
    function submit(body) {
        if (busy || disposed || !confirmed || !authority) return Promise.resolve();
        var c = context(); if (!c || c.scene !== 'treeHouse' || !same(c, initialContext) || !attached()) { close(); return Promise.resolve(); }
        if (!pendingRequest) pendingRequest = Object.assign({version: authority.rules.version, contextToken: authority.contextToken, requestId: crypto.randomUUID()}, body);
        busy = true; var slot = {epoch: epoch, context: c, requestEpoch: ++requestEpoch}, requestBody = pendingRequest;
        say('正在等炼金锅回话……'); render();
        return request('/api/alchemy/action', requestBody).then(function (data) {
            if (!current(slot) || slot.requestEpoch !== requestEpoch) return;
            busy = false;
            if (!adopt(data, slot)) { confirmed = false; pendingRequest = null; say('账号或场景资料已经变化，请重新打开炼金锅。'); render(); return; }
            pendingRequest = null;
            var receipt = data.receipt;
            if (receipt && receipt.action === 'start') {
                plan = {mats: [], gems: {}};
                say('火起来了，成功率 ' + brew.rate + '%。魔棒搅完就能揭盖。');
            } else if (receipt && receipt.action === 'claim') {
                if (receipt.won) {
                    say('炼成了：' + receipt.items.map(function (x) { return x.name; }).join(' + ') + ' 已经进背包。' + (receipt.rainbow ? '锅底还磕出一颗炫彩石！' : ''));
                    if (!seenReceipts[receipt.id] && receipt.items.length) popOut(receipt.items[0].id);
                } else {
                    say('炼废了：矿石叫火吃了，成长素材已经退回背包。');
                    if (!seenReceipts[receipt.id]) { $('flash').classList.remove('on'); void $('flash').offsetWidth; $('flash').classList.add('on'); }
                }
                seenReceipts[receipt.id] = true;
            }
            render();
        }).catch(function (error) {
            if (!current(slot) || slot.requestEpoch !== requestEpoch) return;
            busy = false;
            if (error.status && error.status < 500 && ['ALCHEMY_INVENTORY_FULL', 'ALCHEMY_GEM_FULL', 'ALCHEMY_NOT_READY'].indexOf(error.code) < 0) pendingRequest = null;
            if (error.status === 401 || error.code === 'ALCHEMY_CONTEXT') { confirmed = false; pendingRequest = null; }
            say((error.message || '回执暂未收到') + (pendingRequest ? '，再点一次重试这一锅。' : '')); render();
        });
    }
    function doBrew() {
        if (brew || busy || disposed || !confirmed) return;
        if (pendingRequest) return submit(pendingRequest);
        if (plan.mats.length < 2) { say('先往锅里放两到三样素材（左下那四张卡）。'); return; }
        if (!recipeOf(plan.mats)) { say('这几样凑一块儿冒不出东西：按「配方」看一眼哪几样搭。'); return; }
        if (gemTotal() < 1) { say('锅底没有火：至少投一颗矿石（右边那十二口坑）。'); return; }
        var gems = []; for (var k in plan.gems) gems.push({id: k, n: plan.gems[k]});
        return submit({action: 'start', materials: plan.mats.slice(), gems: gems});
    }
    function doClaim() {
        if (!brew || serverNow() < brew.doneAt || busy || disposed || !confirmed) return;
        return submit({action: 'claim', brewId: brew.id});
    }


    // 出炉那颗从锅口飞出去。不能挂 #potTokens：下面那句 render() 里的 tokens() 会把那层的 innerHTML 整个清掉。
    function popOut(id) {
        var p = GEO.potion;
        var el = document.createElement('div');
        el.className = 'fly';
        el.style.cssText = 'left:' + (p[0] + p[2] * 0.3) + '%;top:' + p[1] + '%;' +
            'width:' + (p[2] * 0.45) + '%;height:' + (p[3] * 0.7) + '%;' +
            'background-image:url(./assets/items/' + id + '.png)';
        $('lab').appendChild(el);
        setTimeout(function () { el.classList.add('go'); }, 30);
        setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 1400);
    }



    // ---------- 画 ----------
    function capOf(r) { return r >= 100 ? '必成' : (r >= 65 ? '大火' : r >= 43 ? '中火' : '小火'); }
    function cloudSet(html, word) {
        var el = $('cloudNum');
        el.innerHTML = html;
        el.classList.toggle('word', !!word);
    }
    // 云朵（还剩几遍）/ 叶形搅拌进度槽 / 试管进度柱 / 右边那口火候罐：只认墙上时钟，不认帧
    function paintStatus() {
        var rate = brew ? brew.rate : rateNow();
        // —— 成功率搬到玩家圈的那一格（矿板右边那条窄缝）：数字、竖罐、锅底火光三处念同一档 ——
        $('rateNum').textContent = rate + '%';
        $('rateCap').textContent = capOf(rate);
        $('rateCol').style.height = rate + '%';
        // 锅底那圈火光跟着同一档火候变亮：火候罐说大火，锅底下就得是大火的样子（阈值和上面那行是一套）
        $('potFire').style.opacity = rate >= 100 ? .95 : (rate >= 65 ? .72 : rate >= 43 ? .5 : .3);
        var left = brew ? Math.max(0, brew.doneAt - serverNow()) : 0;
        var done = !!brew && left <= 0;
        // —— 叶形槽：这颗就是「开了炼之后」的搅拌进度条（没开炼时压暗、不出字，见 css 的 #lab.brewing）——
        var prog = brew ? Math.max(0, Math.min(1, 1 - left / RULE.BREW_MS)) : 0;
        $('barFill').style.width = (prog * 100).toFixed(1) + '%';
        $('barTxt').textContent = brew ? (done ? '炼好了' : '搅拌 ' + Math.round(prog * 100) + '%') : '';
        if (!brew) {
            var r2 = plan.mats.length >= 2 ? recipeOf(plan.mats) : null;
            // 炼出什么要到出炉那一刻才揭（玩家点名留随机性）：凑齐了也只报「可炼」，不报产物
            cloudSet(r2 ? '可炼' : (plan.mats.length ? '添料' : '放料'), true);
            $('tubeFill').style.height = '0%';
        } else {
            cloudSet(done ? '揭盖' : Math.ceil(left / RULE.LOOP_MS) + '<small>遍</small>', done);
            // 进度夹死在 0~100：存档被别的页写脏（doneAt 比 startAt 晚过一圈）时不许算出负高度
            $('tubeFill').style.height = Math.max(0, Math.min(100, (1 - left / RULE.BREW_MS) * 100)).toFixed(1) + '%';
        }
        return done;
    }
    function render() {
        var i, s, g;
        for (i = 0; i < MATS.length; i++) {
            g = MATS[i]; s = slotOf('.slot.mat', g.id); if (!s) continue;
            s.querySelector('.num').textContent = countOf(g.id);
            s.classList.toggle('none', countOf(g.id) < 1);
            s.classList.toggle('on', plan.mats.indexOf(g.id) >= 0);
        }
        for (i = 0; i < GEMS.length; i++) {
            g = GEMS[i]; s = slotOf('.slot.gem', g.id); if (!s) continue;
            var used = plan.gems[g.id] || 0;
            s.querySelector('.num').textContent = countOf(g.id) - used;
            s.classList.toggle('none', countOf(g.id) - used < 1);
            s.classList.toggle('on', used > 0);
        }
        tokens();
        var done = paintStatus();
        $('lab').classList.toggle('brewing', !!brew);
        $('brewBtn').classList.toggle('hide', !!brew);
        $('claimBtn').classList.toggle('hide', !done);
        var lock = !!brew || busy || !confirmed || !!pendingRequest;
        $('brewBtn').classList.toggle('off', busy || !confirmed);
        $('claimBtn').classList.toggle('off', busy || !confirmed);
        $('brewBtn').textContent = pendingRequest && pendingRequest.action === 'start' ? '重试开炼' : '开炼';
        $('claimBtn').textContent = pendingRequest && pendingRequest.action === 'claim' ? '重试出炉' : '出炉';
        var all = document.querySelectorAll('.slot');
        for (i = 0; i < all.length; i++) all[i].classList.toggle('locked', lock);
    }
    // 倒计时只按墙上时钟算，不许按帧累加：标签页在后台被掐表也不会走形
    function tick() {
        if (!brew) return;
        var done = paintStatus();
        $('brewBtn').classList.add('hide');
        $('lab').classList.add('brewing');
        if (!done) { $('claimBtn').classList.add('hide'); return; }
        if (!$('claimBtn').classList.contains('hide')) return;
        say('搅拌播完 ' + RULE.LOOPS + ' 遍了，按「出炉」揭盖。');
        render();
    }

    // ---------- 配方浮层：每一个数字都从 RULE/GEMS/BONUS 现算，不另抄一份 ----------
    function renderRule() {
        var rows = '', i;
        for (i = 0; i < RECIPES.length; i++) {
            var r = RECIPES[i], ins = recInputs(r), cells = '';
            for (var j = 0; j < ins.length; j++)
                cells += (j ? '<td>+</td>' : '') + '<td><img src="./assets/items/' + ins[j] + '.png"></td>' +
                    '<td>' + MAT_AT[ins[j]].name + '</td>';
            rows += '<tr>' + cells +
                '<td>→</td><td><img src="./assets/items/' + r.out + '.png"></td><td>' + r.name + '</td></tr>';
        }
        var gr = '';
        for (i = 0; i < GEMS.length; i++) {
            var g = GEMS[i];
            gr += '<tr><td><img src="./assets/gems/' + g.id + '.png"></td><td>' + g.name + '</td>' +
                '<td>' + g.price + '</td><td>' + (g.none ? '不能投' : (g.sure ? '顶满 100%' : '+' + bonusOf(g))) + '</td></tr>';
        }
        $('ruleCard').innerHTML =
            '<span class="rc-close">×</span>' +
            '<h3>配方（一锅放两到三样素材）</h3><div class="rc-col"><table>' + rows + '</table>' +
            '<div>空手 <b>' + RULE.BASE + '%</b>，每样素材 <b>+' + RULE.MAT + '%</b>，一锅最多投 <b>' + RULE.GEM_MAX + '</b> 颗矿石。</div>' +
            '<div>三样凑一锅那三条炼出来的是<b>成品</b>：商城不卖，只能自己炼、或在跳蚤市场找玩家收。</div>' +
            '<div>按「开炼」后锅里的魔棒搅拌 <b>' + RULE.LOOPS + '</b> 遍（每遍 <b>' + RULE.FRAMES + '</b> 帧 · 约 <b>' +
            (RULE.LOOP_MS / 1000).toFixed(2) + '</b> 秒）就能揭盖，全程约 <b>' + (RULE.BREW_MS / 1000).toFixed(1) + '</b> 秒。</div></div>' +
            '<div class="rc-col"><h3>矿石 = 火候</h3><table><tr><td>矿</td><td>收购价</td><td>每颗加</td></tr>' + gr + '</table>' +
            '<div>价格抄银行宝石收购机那张表。炼成时另有 <b>' + RULE.RAINBOW + '%</b> 概率从锅底磕出一颗炫彩石（这一锅用了炫彩石就不掉，免得自己生自己）。' +
            '炼废了：矿石叫火吃掉，素材退回。</div></div>' +
            '<div style="clear:both"></div>';
    }

    // ---------- Source geometry/animation, authenticated initialization ----------
    build(); renderRule(); render();
    say('正在读取本人的素材和炼金锅……');
    function startClock() {
        if (disposed) return;
        tick(); animTick();
        clockTimers.push(setInterval(tick, 200));
        clockTimers.push(setInterval(animTick, 40));
        clockTimers.push(setInterval(function () { if (!busy && !pendingRequest) loadAuthority(); }, 2000));
        (function stir() { if (disposed) return; animTick(); rafId = requestAnimationFrame(stir); })();
    }
    function initialize() {
        initialContext = context();
        if (!initialContext || initialContext.scene !== 'treeHouse') { say('请在魔法树屋打开炼金锅。'); return; }
        for (var i = 0; i < ['box:profile', 'box:scenechanged', 'box:logout', 'pagehide'].length; i++) parentWindow.addEventListener(['box:profile', 'box:scenechanged', 'box:logout', 'pagehide'][i], contextChanged);
        loadAuthority().then(startClock);
    }
    if (parentApi) initialize();
    else request('/api/session').then(function (data) { if (disposed) return; standaloneProfile = data.profile; initialize(); }).catch(function (error) { say(error.message || '请先登录'); });
    window.addEventListener('pagehide', close);
    document.addEventListener('keydown', function (event) {
        var slot = event.target && event.target.closest ? event.target.closest('.slot') : null;
        if (slot && (event.key === 'Enter' || event.key === ' ')) { event.preventDefault(); slot.click(); }
    });
    window.BoxAlchemy = {close: close, refresh: loadAuthority, start: doBrew, claim: doClaim};


})();
