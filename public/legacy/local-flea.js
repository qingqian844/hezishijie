/* Source flea-market.js / flea-zone.js geometry and motion, served locally.
   Authenticated stock and transactions are handled by BoxFleaMarket. */
(function () {
    "use strict";
    const BASE = "/map/flea/";
    const STAR_N = 78, CLUSTER_N = 7, NEB_N = 4;
    let pickerData = null, hallData = null, pickerLoad = null, hallLoad = null;
    let current = "", version = 0, raf = 0, hintTimer = 0, navigation = null;
    let directoryRead = null;
    const get = id => document.getElementById(id);
    const pad2 = n => String(n).padStart(2, "0");
    const navigate = id => (navigation || (value => window.BoxScenes?.load(value)))(id);
    const prompt = (title, text) => window.swal?.({title, text, button:"知道了"});
    const rgba = (image, atlas, rec, scale = 1) => {
        image.style.backgroundImage = "url(" + BASE + atlas.file + ")";
        image.style.backgroundSize = atlas.px_w / 2 * scale + "px " + atlas.px_h / 2 * scale + "px";
        image.style.backgroundPosition = -rec.ax / 2 * scale + "px " + -rec.ay / 2 * scale + "px";
    };
    async function json(name) {
        const response = await fetch(BASE + name, {credentials:"same-origin"});
        if (!response.ok || response.redirected) throw new Error("分区素材暂时无法读取");
        return response.json();
    }
    function image(name) {
        return new Promise((resolve, reject) => {
            const img = new Image();
            img.onload = () => resolve(img);
            img.onerror = () => reject(new Error("分区素材暂时无法读取"));
            img.src = BASE + name;
        });
    }
    function prewarm() {
        if (pickerData) return Promise.resolve(pickerData);
        if (!pickerLoad) pickerLoad = Promise.all([json("zones.json"), image("atlas.png")]).then(([data]) => {
            if (data.zones?.length !== 50 || data.atlas?.file !== "atlas.png") throw new Error("分区表格式错误");
            pickerData = data; return data;
        }).finally(() => { pickerLoad = null; });
        return pickerLoad;
    }
    function prepareHall() {
        if (hallData) return Promise.resolve(hallData);
        if (!hallLoad) hallLoad = Promise.all([json("zone_slots.json"), json("stall_layout.json"), image("stall_atlas.png")]).then(([slots, layout]) => {
            if (slots.slots?.length !== 20 || layout.atlas?.file !== "stall_atlas.png") throw new Error("摊位表格式错误");
            hallData = {slots, layout}; return hallData;
        }).finally(() => { hallLoad = null; });
        return hallLoad;
    }
    function rng(seed) {
        var s = seed >>> 0;
        return function () { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
    }

    /* ---------- 群星 / 星群 / 星云 ----------
       全部画在两张 canvas 上（背景层 + 前景层），位置由时间 t 直接算出，不做逐帧积分：
       切标签页回来也不会「瞬移」，且除了一条 rAF 之外零开销。
       星云预渲染成小位图，每帧只 drawImage 平移，比每帧算径向渐变便宜得多。 */
    function nebSprite(col, rad) {
        var c = document.createElement("canvas");
        c.width = c.height = rad * 2;
        var x = c.getContext("2d");
        var gr = x.createRadialGradient(rad, rad, 0, rad, rad, rad);
        gr.addColorStop(0, "rgba(" + col + ",.5)");
        gr.addColorStop(0.45, "rgba(" + col + ",.18)");
        gr.addColorStop(1, "rgba(" + col + ",0)");
        x.fillStyle = gr; x.fillRect(0, 0, rad * 2, rad * 2);
        var gr2 = x.createRadialGradient(rad * 0.7, rad * 1.15, 0, rad * 0.7, rad * 1.15, rad * 0.8);
        gr2.addColorStop(0, "rgba(255,255,255,.10)");
        gr2.addColorStop(1, "rgba(255,255,255,0)");
        x.fillStyle = gr2; x.fillRect(0, 0, rad * 2, rad * 2);
        return c;
    }
    function wrap(v, m) { v %= m; return v < 0 ? v + m : v; }
    function makeStars(cv, fcv) {
        var dpr = Math.min(window.devicePixelRatio || 1, 2);
        cv.width = 1024 * dpr; cv.height = 630 * dpr;
        var g = cv.getContext("2d");
        g.scale(dpr, dpr);
        var g2 = null;
        if (fcv) {
            fcv.width = 1024 * dpr; fcv.height = 630 * dpr;
            g2 = fcv.getContext("2d"); g2.scale(dpr, dpr);
        }
        var r = rng(20261004), st = [], cl = [], neb = [], i, k;
        for (i = 0; i < STAR_N; i++) {
            st.push({
                x: r() * 1024, y: r() * 630,
                rad: 0.5 + r() * 0.9,
                ph: r() * 6.283, sp: 0.5 + r() * 1.3,
                warm: r() < 0.18, glint: r() < 0.09
            });
        }
        // 星群：一小撮星抱成团，团有自己的航向和速度（多数往下斜穿，跟效果图箭头一个意思）
        for (i = 0; i < CLUSTER_N + 2; i++) {
            var pts = [], n = 5 + Math.floor(r() * 5);
            for (k = 0; k < n; k++) {
                pts.push([(r() - 0.5) * 96, (r() - 0.5) * 64, 0.5 + r() * 1.1, r() * 6.283, 0.6 + r() * 1.4]);
            }
            cl.push({
                x: r() * 1024, y: r() * 630,
                vx: (r() - 0.5) * 24, vy: 7 + r() * 17,
                pts: pts, fg: i >= CLUSTER_N
            });
        }
        var NCOL = ["124,96,210", "80,140,220", "70,190,200", "210,110,160"];
        for (i = 0; i < NEB_N + 1; i++) {
            neb.push({
                sp: nebSprite(NCOL[i % 4], 90 + Math.floor(r() * 80)),
                x: r() * 1024, y: r() * 630,
                vx: (r() - 0.5) * 10, vy: 3 + r() * 6,
                a: i === NEB_N ? 0.09 : 0.22, fg: i === NEB_N
            });
        }
        function twinkle(s, t) {
            var w = 0.5 + 0.5 * Math.sin(t * 0.001 * s.sp + s.ph);
            return { w: w, a: 0.10 + 0.85 * w * w * w };
        }
        function drawLayer(ctx, t, fg) {
            ctx.clearRect(0, 0, 1024, 630);
            var i2, k2;
            for (i2 = 0; i2 < neb.length; i2++) {
                var nb = neb[i2];
                if (!!nb.fg !== fg) continue;
                var s = nb.sp.width;
                ctx.globalAlpha = nb.a;
                ctx.drawImage(nb.sp,
                    wrap(nb.x + nb.vx * t * 0.001, 1024 + s * 2) - s,
                    wrap(nb.y + nb.vy * t * 0.001, 630 + s * 2) - s);
            }
            ctx.globalAlpha = 1;
            if (!fg) {
                for (i2 = 0; i2 < st.length; i2++) {
                    var s2 = st[i2], tw = twinkle(s2, t);
                    ctx.fillStyle = (s2.warm ? "rgba(255,246,222," : "rgba(232,244,255,") + tw.a.toFixed(3) + ")";
                    ctx.beginPath();
                    ctx.arc(s2.x, s2.y, s2.rad * (0.8 + 0.5 * tw.w), 0, 6.2832);
                    ctx.fill();
                    if (s2.glint && tw.w > 0.72) {      // 少数几颗最亮时带一点十字光芒
                        var L = 3 + 4 * tw.w;
                        ctx.strokeStyle = "rgba(255,255,255," + (tw.a * 0.5).toFixed(3) + ")";
                        ctx.lineWidth = 0.7;
                        ctx.beginPath();
                        ctx.moveTo(s2.x - L, s2.y); ctx.lineTo(s2.x + L, s2.y);
                        ctx.moveTo(s2.x, s2.y - L); ctx.lineTo(s2.x, s2.y + L);
                        ctx.stroke();
                    }
                }
            }
            for (i2 = 0; i2 < cl.length; i2++) {
                var c = cl[i2];
                if (!!c.fg !== fg) continue;
                var cx = wrap(c.x + c.vx * t * 0.001, 1024 + 160) - 80;
                var cy = wrap(c.y + c.vy * t * 0.001, 630 + 120) - 60;
                for (k2 = 0; k2 < c.pts.length; k2++) {
                    var p = c.pts[k2];
                    var tw2 = twinkle({ sp: p[4], ph: p[3] }, t);
                    ctx.fillStyle = "rgba(226,240,255," + (tw2.a * 0.9).toFixed(3) + ")";
                    ctx.beginPath();
                    ctx.arc(cx + p[0], cy + p[1], p[2] * (0.8 + 0.5 * tw2.w), 0, 6.2832);
                    ctx.fill();
                }
            }
        }
        return {
            draw: function (t) {
                drawLayer(g, t, false);
                if (g2) drawLayer(g2, t, true);
            }
        };
    }


    function place(el, rec) {
        Object.assign(el.style, {left:rec.x + "px", top:rec.y + "px", width:rec.w + "px", height:rec.h + "px"});
    }
    function node(rec, className, tag, id, extra) {
        const el = document.createElement("button");
        el.type = "button"; el.id = id; el.className = "flea-node " + className;
        if (rec.zone) el.dataset.zone = String(rec.zone);
        place(el, rec); Object.assign(el.style, extra);
        const art = document.createElement("i"); rgba(art, pickerData.atlas, rec); el.append(art);
        const label = document.createElement("b"); label.className = "flea-tag"; label.textContent = tag; el.append(label);
        el.setAttribute("aria-label", tag || "回妞妞小庄");
        return el;
    }
    // One small, scene-bound request. The animated picker never waits on the database.
    function connectGuide(layer, booth, hint) {
        if (!window.BoxFleaMarket) {
            booth.onclick = () => prompt("狒大豆", "摊位登记暂未开放。你可以先去各个号厅参观。");
            return;
        }
        const token = version, p = window.BoxAPI?.getProfile?.();
        const active = () => {
            const live = window.BoxAPI?.getProfile?.();
            return current === "shichang" && version === token && layer === get("fleaMap")
                && !!live?.account && live.account === p?.account && live.server === p.server;
        };
        let info = null;
        const read = async () => {
            if (!active() || directoryRead) return;
            const controller = new AbortController();
            directoryRead = controller;
            try {
                if (window.BoxAPI.getProfile().scene !== "shichang" && window.BoxOnline?.ensureSceneProfile)
                    await window.BoxOnline.ensureSceneProfile({signal:controller.signal, isCurrent:active});
                if (!active()) return;
                const data = await window.BoxAPI.request("/api/flea/directory", {signal:controller.signal, adoptProfile:false});
                if (!active() || data?.account !== p.account || data.server !== p.server || !Array.isArray(data.zones)) return;
                const mine = data.ownStall, used = new Map(data.zones.map(z => [z.zone,z.used]));
                let first = 0;
                for (let zone = 1; zone <= 50; zone++) {
                    const island = get("fleaIs" + pad2(zone)), count = used.get(zone) || 0;
                    if (!first && count < 20) first = zone;
                    let tag = "跳蚤市场" + pad2(zone) + "号厅 · 已租 " + count + "/20";
                    if (mine?.server === p.server && mine.zone === zone) {
                        tag += " · 我的" + mine.slot + "号摊";
                        const pin = document.createElement("span"), tip = document.createElement("b");
                        pin.className = "flea-mine"; pin.setAttribute("aria-hidden", "true");
                        tip.className = "flea-mine-tip"; tip.textContent = "我在这里摆摊！";
                        pin.append(document.createElement("i"), tip); island.append(pin);
                        hint.textContent = "我的摊位：" + pad2(zone) + "号厅 " + mine.slot + "号摊，点狒大豆带路";
                    }
                    island.children[1].textContent = tag; island.setAttribute("aria-label",tag);
                }
                info = {first, mine};
            } catch (_) {
                if (active()) hint.textContent = "摊位名册没取到，点狒大豆重试，或直接选岛";
            } finally {
                if (directoryRead === controller) directoryRead = null;
            }
        };
        booth.onclick = async () => {
            if (!active()) return;
            if (!info) await read();
            if (!active()) return;
            if (!info) return prompt("狒大豆", directoryRead ? "正在翻找名册，请稍等。" : "名册没取到，可再点我重试，或直接选岛。");
            const {first, mine} = info;
            if (mine && mine.server !== p.server) return prompt("狒大豆", "你在 " + mine.server + " 服 " + pad2(mine.zone) + " 号厅租了 " + mine.slot + " 号摊。请先切换服务器。");
            if (!mine && !first) return prompt("狒大豆", "本服的摊位已租满，随便逛逛吧！");
            const zone = mine ? mine.zone : first;
            const text = mine ? "你的摊位在 " + pad2(zone) + " 号厅，" + mine.slot + " 号摊。现在去吗？"
                : pad2(zone) + " 号厅还有空位。进入后点“招租中”登记，租摊需 200 盒币，开放时间为 9:00–21:00。带你去看看？";
            if (await window.swal?.({title:"狒大豆", text, buttons:["取消",mine ? "前往摊位" : "去看看"]}) && active()) navigate("shichang" + pad2(zone));
        };
        void read();
    }
    function buildPicker() {
        const layer = document.createElement("div"); layer.id = "fleaMap";
        const stars = document.createElement("canvas"); stars.id = "fleaStars"; layer.append(stars);
        const sorted = pickerData.zones.slice().sort((a,b) => a.y - b.y);
        sorted.forEach((rec, i) => {
            const random = rng(1000 + rec.zone * 7919);
            const el = node(rec, "flea-is", "跳蚤市场" + pad2(rec.zone) + "号厅", "fleaIs" + pad2(rec.zone), {
                // Keep the bottom island centres above the persistent chat toolbar.
                top:(rec.y * .9).toFixed(2) + "px",
                animationName:"fleaDrift" + "ABCDE".charAt((rec.zone * 3 + 1) % 5),
                animationDuration:(4.6 + random() * 7.4).toFixed(2) + "s",
                animationDelay:(-random() * 12).toFixed(2) + "s", zIndex:String(10 + i)
            });
            el.onclick = event => { event.stopPropagation(); navigate("shichang" + pad2(rec.zone)); };
            layer.append(el);
        });
        const special = Object.fromEntries(pickerData.specials.map(rec => [rec.name, rec]));
        const notice = node(special.notice, "flea-notice", "摆摊须知", "fleaNotice", {animationName:"fleaDriftC", animationDuration:"11s", animationDelay:"-3s", zIndex:"9"});
        notice.onclick = () => prompt("摆摊须知", window.BoxFleaMarket ? "跳蚤市场共 50 个号厅，每厅 20 个摊位。点击浮空岛进入号厅，再点具体摊位登记或查看货架。\n租摊开放时间为 9:00–21:00，摊位费 200 盒币；租后保留至退租，空摊退租不退款。上货由摊主填写单价，购买确认后立即结算。" : "跳蚤市场共 50 个号厅，点击浮空岛即可进入。\n厅内摊位可供参观，摆摊、上架、还价和交易结算暂未开放。"); layer.append(notice);
        const booth = node(special.booth, "flea-booth", "狒大豆", "fleaBooth", {animationName:"fleaDriftD", animationDuration:"9s", animationDelay:"-5s", zIndex:"12"});
        const name = document.createElement("b"); name.className = "npcSceneName flea-booth-name"; name.textContent = "狒大豆"; booth.append(name);
        layer.append(booth);
        const land = node(special.land, "flea-land", "", "fleaLand", {zIndex:"8"});
        land.onclick = () => navigate("5"); layer.append(land);
        const wrap = document.createElement("div"); wrap.id = "fleaLandTagWrap";
        Object.assign(wrap.style, {left:Math.round(special.land.x + special.land.w * .72) + "px", top:Math.round(special.land.y + 2) + "px"});
        const back = document.createElement("button"); back.type = "button"; back.id = "fleaLandTag"; back.className = "flea-tag"; back.textContent = "回妞妞小庄"; back.onclick = () => navigate("5"); wrap.append(back); layer.append(wrap);
        const foreground = document.createElement("canvas"); foreground.id = "fleaStarsFg"; layer.append(foreground);
        const hint = document.createElement("div"); hint.id = "fleaHint"; hint.textContent = "点一座小岛，去那个号厅看看"; layer.append(hint);
        layer.onclick = event => event.stopPropagation();
        get("mapContainer").append(layer);
        connectGuide(layer, booth, hint);
        if(window.BoxFleaMarket?.openGrid){
            const search=document.createElement("button");
            search.id="fleaFind";search.type="button";search.textContent="格子铺找货";
            search.title="查找本服在售的装备、道具和家具";
            search.onclick=event=>{
                event.stopPropagation();
                if(current==="shichang"&&layer===get("fleaMap"))void window.BoxFleaMarket.openGrid();
            };
            layer.append(search);
        }
        hintTimer = setTimeout(() => hint.classList.add("out"), 6000);
        const animation = makeStars(stars, foreground);
        const loop = time => {
            if (current !== "shichang" || !get("fleaMap")) return;
            if (!document.hidden) animation.draw(time || 0);
            raf = requestAnimationFrame(loop);
        };
        loop(0);
    }
    function buildHall(zone) {
        const {slots, layout} = hallData;
        const layer = document.createElement("div"); layer.id = "fleaZone";
        const banner = document.createElement("div"); banner.id = "fleaZoneBanner";
        place(banner, {...slots.banner, y:slots.banner.y - 15}); banner.textContent = "跳蚤市场" + pad2(zone) + "号厅"; layer.append(banner);
        const rec = layout.scene.stall_rent;
        slots.slots.map((value,index) => ({...value,index})).sort((a,b) => a.y - b.y).forEach((position,i) => {
            const el = document.createElement("button"); el.type = "button"; el.className = "fz-slot fz-stall_rent"; el.dataset.slot = String(position.index);
            place(el, {x:Math.round(position.x - rec.display_w / 2), y:Math.round(position.y - 15 - rec.display_h), w:rec.display_w, h:rec.display_h});
            el.style.zIndex = String(10 + i); el.setAttribute("aria-label", "摊位" + (position.index + 1) + "，招租中");
            el.fleaPosition = position;
            const art = document.createElement("i"); rgba(art, layout.atlas, rec); el.append(art);
            const label = document.createElement("b"); label.className = "fz-label"; label.textContent = "招租中"; el.append(label);
            el.onclick = event => {event.stopPropagation(); if (window.BoxFleaMarket) void window.BoxFleaMarket.openStall(zone, position.index + 1); else prompt("摊位登记", "租摊和交易暂未开放，当前摊位可供参观。");}; layer.append(el);
        });
        get("mapContainer").append(layer);
        applyState(window.BoxFleaMarket?.state);
        const source = slots.back_sign, width = source.display_w || 88;
        const back = document.createElement("button"); back.id = "fleaZoneBack"; back.type = "button"; back.setAttribute("aria-label", "返回跳蚤市场分区图");
        place(back, {x:source.x - width / 2, y:source.y - 15 - width, w:width, h:width});
        const art = document.createElement("i"); rgba(art, layout.atlas, layout.scene.back_sign, width / (layout.scene.back_sign.w / 2)); back.append(art);
        back.onclick = event => {event.stopPropagation(); navigate("shichang");}; get("mapContainer").append(back);
    }
    function applyState(state) {
        if (!hallData || !state || current !== "shichang" + pad2(state.zone)) return;
        const layer = get("fleaZone"); if (!layer) return;
        for (const el of layer.children) {
            if (!el.fleaPosition) continue;
            const slot = state.slots?.find(row => row.slot === Number(el.dataset.slot) + 1); if (!slot) continue;
            const stall = slot.stall, listings = stall?.listings || [];
            const type = !stall ? "stall_rent" : listings.some(row => row.status === "active" && row.remainingQuantity > 0) ? "stall_stocked" : listings.some(row => row.status === "soldOut") ? "stall_soldout" : "stall_listing";
            const rec = hallData.layout.scene[type], position = el.fleaPosition;
            el.className = "fz-slot fz-" + type; el.dataset.stallId = stall?.stallId || "";
            el.dataset.mine = String(!!state.account && state.account === stall?.owner?.account);
            place(el, {x:Math.round(position.x - rec.display_w / 2), y:Math.round(position.y - 15 - rec.display_h), w:rec.display_w, h:rec.display_h});
            rgba(el.children[0], hallData.layout.atlas, rec);
            el.children[1].textContent = stall?.owner.name || "招租中";
            if (el.children[2]) el.children[2].remove();
            if (stall?.sign) {const sign = document.createElement("b"); sign.className = "fz-board"; sign.textContent = stall.sign; if (type === "stall_listing") sign.style.backgroundColor = "#5c90a1"; el.append(sign);}
            el.setAttribute("aria-label", "摊位" + slot.slot + "，" + (stall ? (el.dataset.mine === "true" ? "我的摊位，" : "") + stall.owner.name + "，" + stall.sign + (type === "stall_soldout" ? "，已售罄" : "") : "招租中"));
        }
    }
    function stop() {
        ++version; current = "";
        directoryRead?.abort(); directoryRead = null;
        cancelAnimationFrame(raf); raf = 0;
        clearTimeout(hintTimer); hintTimer = 0;
        ["fleaMap", "fleaZone", "fleaZoneBack", "fleaError"].forEach(id => get(id)?.remove());
        get("mapContainer")?.classList.remove("fleaPicker");
    }
    function failure(id, token) {
        if (version !== token || current !== id) return;
        const panel = document.createElement("div"); panel.id = "fleaError";
        const text = document.createElement("p"); text.textContent = "跳蚤市场素材暂时无法加载"; panel.append(text);
        const retry = document.createElement("button"); retry.type = "button"; retry.textContent = "重新加载"; retry.onclick = () => sceneChanged(id, true); panel.append(retry);
        const back = document.createElement("button"); back.type = "button"; back.textContent = "返回妞妞小庄"; back.onclick = () => navigate("5"); panel.append(back);
        panel.onclick = event => event.stopPropagation(); get("mapContainer")?.append(panel);
    }
    async function sceneChanged(id, retry = false) {
        id = String(id || "");
        if (!retry && id === current && (get("fleaMap") || get("fleaZone") || get("fleaError"))) return;
        stop();
        if (id === "5") { prewarm().catch(() => {}); return; }
        const hall = /^shichang(0[1-9]|[1-4][0-9]|50)$/.exec(id);
        if (id !== "shichang" && !hall) return;
        current = id; const token = version;
        if (id === "shichang") get("mapContainer")?.classList.add("fleaPicker");
        try {
            if (hall) await prepareHall(); else await prewarm();
            if (version !== token || current !== id || !get("mapContainer")) return;
            if (hall) buildHall(Number(hall[1])); else buildPicker();
        } catch (error) { failure(id, token); }
    }
    window.BoxFlea = {sceneChanged, stop, prewarm, applyState, get scene() {return current;}};
    window.fleaStart = tp => {navigation = typeof tp === "function" ? tp : null; return sceneChanged("shichang");};
    window.fleaStop = stop;
    window.fleaPrewarm = prewarm;
    window.addEventListener("box:scenechanged", event => {void sceneChanged(event.detail?.id);});
    window.addEventListener("pagehide", stop);
})();
