/* Server-confirmed ATM transfers. The displayed balances are server snapshots. */
(function () {
    const MAX_ONE = 100000;
    const MAX_BALANCE = 1_000_000_000; // 与服务端钱包和存款的各自上限一致。
    function readProfile() {
        return window.BoxAPI&&BoxAPI.getProfile()||{coins:0,bankCoins:0};
    }
    function writeProfile(p) {
        BoxAPI.adopt(p);
        try {
            if (window.parent.BoxMallStore) window.parent.BoxMallStore.adopt(p);
            else if (window.parent !== window) window.parent.postMessage({type:'box-world:profile',profile:p},window.location.origin);
        } catch (e) {}
    }

    const el = {
        accountName: document.getElementById('accountName'),
        instruction: document.getElementById('instruction'),
        cash: document.getElementById('cash'),
        savings: document.getElementById('savings'),
        tip: document.getElementById('tip'),
        amount: document.getElementById('amount'),
    };

    let name = '', coin = 0, savings = 0;
    let amount = '';
    let mode = 'in'; // in = 存入，out = 取出
    let busy = false, writeUncertain = false, interest;
    let preparing = false, bootScope = null, bootController = null, boundRoom = null, balancesConfirmed = false, financialExpired = false;
    let disposed = false, epoch = 0, ownerKey = '', pendingSuccess = null;
    let host = window, closeHost = window, innerFrame = null, mallWrap = null, rootFrame = null, rootHolder = null;
    let topology = 'standalone', chain = [], observer = null;
    const initialDocument = document, initialAPI = window.BoxAPI, ATM_PATH = '/legacy/canvas/mall/atm/index.html', MALL_PATH = '/legacy/canvas/mall/mall.html';
    const bindings = [];
    const privateScenes = new Set(['home','homeEarly','farm','garage','spiritRoom','spriteTrial','trialFire','trialWater','trialWood','trialThunder','trialCave','strawberry1','bear1','garden1','mushroom1','story1act1','tang']);
    const url = (value, base) => new URL(value, base);
    const profileOwner = p => privateScenes.has(p?.scene) ? String(p.visitOwner || p.account || '') : String(p?.visitOwner || '');
    const profileTeam = p => p?.scene === 'tang' ? p.visitTeamId ?? null : null;
    const profileScopeKey = p => [p?.account,p?.server,p?.scene,profileOwner(p),profileTeam(p)].map(String).join('|');
    function roomIntent(p) {
        const scene = String(host?.BoxScenes?.current || host?.BoxGame?.currentScene || p?.scene || '');
        const live = host?.BoxOnline?.room;
        const owner = live?.scene === scene ? String(live.owner || '') : scene === 'tang' ? String(host?.BoxTeams?.ownerForScene?.(scene) || '') : String(host?.BoxSocial?.ownerForScene?.(scene) ?? (privateScenes.has(scene) ? p?.account || '' : ''));
        const teamId = scene === 'tang' ? (live?.scene === scene ? live.teamId : host?.BoxTeams?.room?.teamId) ?? null : null;
        return {scene,owner,teamId};
    }
    function lifecycleCurrent() {
        if(disposed || !bootScope || !attached() || host.BoxAPI !== bootScope.api || host.BoxOnline !== bootScope.online) return false;
        const p = host.BoxAPI.getProfile?.(), intent = roomIntent(p), key = profileScopeKey(p);
        if(String(p?.account || '') !== bootScope.account || String(p?.server ?? '') !== bootScope.server || intent.scene !== bootScope.scene || intent.owner !== bootScope.owner || intent.teamId !== bootScope.teamId) return false;
        if(key === bootScope.expectedKey) bootScope.aligned = true;
        else if(bootScope.aligned || key !== bootScope.initialKey) return false;
        if(topology === 'mall' && closeHost !== host) {
            if(closeHost.BoxAPI !== bootScope.mallApi) return false;
            const mall = closeHost.BoxAPI?.getProfile?.();
            if(mall?.account) { const key=profileScopeKey(mall);if(key===bootScope.expectedKey) bootScope.mallAligned=true;else if(bootScope.mallAligned || key!==bootScope.mallInitialKey) return false; }
        }
        return true;
    }
    function bootCurrent() { return lifecycleCurrent() && host.BoxOnline.sceneEpoch === bootScope.onlineEpoch; }
    function frameURL(frame, parent) { return url(frame.getAttribute('src') || frame.src, parent.location.href); }
    function visible(node, owner) {
        for (let current = node; current; current = current.parentElement) {
            if (current.hidden || current.style?.display === 'none' || current.style?.visibility === 'hidden') return false;
            const style = owner.getComputedStyle?.(current);
            if (style?.display === 'none' || style?.visibility === 'hidden') return false;
        }
        return true;
    }
    try {
        if (url(window.location.href).pathname !== ATM_PATH) throw Error('unknown_atm_document');
        if (window.parent !== window) {
            closeHost = window.parent; innerFrame = window.frameElement;
            if (closeHost.location.origin !== window.location.origin) throw Error('foreign_parent');
            if (closeHost.document.querySelector('#game2 iframe') === innerFrame) {
                topology = 'direct'; host = closeHost; rootFrame = innerFrame;
            } else if (url(closeHost.location.href).pathname === MALL_PATH &&
                closeHost.document.getElementById('atmFrame') === innerFrame) {
                topology = 'mall'; mallWrap = closeHost.document.getElementById('atmWrap');
                if (closeHost.parent === closeHost) host = closeHost;
                else {
                    host = closeHost.parent; rootFrame = closeHost.frameElement;
                    if (host.location.origin !== window.location.origin || host.document.querySelector('#game2 iframe') !== rootFrame ||
                        frameURL(rootFrame, host).pathname !== MALL_PATH) throw Error('unowned_mall');
                }
            } else throw Error('unknown_atm_holder');
            if (rootFrame) rootHolder = host.document.getElementById('game2');
        }
        for (let child = window, depth = 0; child.parent !== child; depth++) {
            if (depth >= 12) throw Error('frame_chain_too_deep');
            const parent = child.parent, frame = child.frameElement;
            if (parent.location.origin !== window.location.origin || !frame) throw Error('foreign_frame_chain');
            chain.push({ child, childDocument: child.document, parent, parentDocument: parent.document,
                frame, holder: frame.parentNode, href: frameURL(frame, parent).href });
            child = parent;
        }
    } catch (_) { host = null; }

    function attachedNow() {
        if (!host || document !== initialDocument || window.BoxAPI !== initialAPI) return false;
        try {
            for (const link of chain) {
                if (link.child.document !== link.childDocument || link.parent.document !== link.parentDocument ||
                    link.parent.location.origin !== window.location.origin || !link.frame.isConnected ||
                    link.frame.ownerDocument !== link.parentDocument || link.frame.contentWindow !== link.child ||
                    link.frame.parentNode !== link.holder || !link.parentDocument.documentElement.contains(link.frame) ||
                    frameURL(link.frame, link.parent).href !== link.href || !visible(link.frame, link.parent)) return false;
            }
            if (rootFrame && (!rootHolder || host.document.getElementById('game2') !== rootHolder ||
                host.document.querySelector('#game2 iframe') !== rootFrame || !rootHolder.contains(rootFrame) || !visible(rootHolder, host))) return false;
            if (topology === 'direct' && frameURL(innerFrame, closeHost).pathname !== ATM_PATH) return false;
            if (topology === 'mall' && (url(closeHost.location.href).pathname !== MALL_PATH ||
                closeHost.document.getElementById('atmFrame') !== innerFrame ||
                closeHost.document.getElementById('atmWrap') !== mallWrap || !mallWrap?.contains(innerFrame) ||
                !visible(mallWrap, closeHost) || frameURL(innerFrame, closeHost).pathname !== ATM_PATH)) return false;
            return true;
        } catch (_) { return false; }
    }
    function invalidMutation(records) {
        return records.some(record => {
            if (record.type === 'childList') return [...record.removedNodes].some(node => chain.some(link => node === link.frame || node.contains?.(link.frame)));
            if (record.attributeName === 'src' && chain.some(link => link.frame === record.target)) return true;
            if (record.attributeName === 'hidden') return true;
            return record.attributeName === 'style' && /(?:display\s*:\s*none|visibility\s*:\s*hidden)/i.test(record.oldValue || '');
        });
    }
    function attached() {
        if (observer && invalidMutation(observer.takeRecords())) { dispose(); return false; }
        return attachedNow();
    }
    function context() {
        if (!attached()) return null;
        let p;
        try {
            p = host.BoxAPI?.getProfile?.() || (host === window ? readProfile() : null);
            const mallProfile = topology === 'mall' && closeHost !== host ? closeHost.BoxAPI?.getProfile?.() : null;
            if (mallProfile?.account && (!p?.account || String(mallProfile.account) !== String(p.account) ||
                String(mallProfile.server) !== String(p.server) || String(mallProfile.scene) !== String(p.scene) || profileOwner(mallProfile) !== profileOwner(p) || profileTeam(mallProfile) !== profileTeam(p))) return null;
        } catch (_) { return null; }
        if (!p?.account) return null;
        const scene = String(host.BoxScenes?.current || host.BoxGame?.currentScene || p.scene || '');
        if(boundRoom) {
            const intent=roomIntent(p),online=host.BoxOnline;
            if(host.BoxAPI!==bootScope.api || online!==boundRoom.online || online.sceneEpoch!==boundRoom.epoch || !online.ready || intent.scene!==boundRoom.scene || intent.owner!==boundRoom.owner || intent.teamId!==boundRoom.teamId || String(p.scene)!==boundRoom.scene || profileOwner(p)!==boundRoom.owner || profileTeam(p)!==boundRoom.teamId) return null;
        }
        return { account: String(p.account), server: String(p.server ?? ''), scene: String(p.scene ?? ''),
            renderedScene: scene, revision: p.revision, owner:profileOwner(p), teamId:profileTeam(p),
            key: [p.account, p.server, p.scene, scene, profileOwner(p), profileTeam(p), boundRoom?.epoch || ''].map(String).join('|') };
    }
    function current(ticket) {
        if (disposed || financialExpired || ticket.epoch !== epoch || !attached()) return false;
        try { if (host !== window && ticket.context && !host.BoxAPI?.getProfile?.()?.account) return false; }
        catch (_) { return false; }
        const now = context();
        return ticket.context ? !!now && now.key === ticket.context.key : !ownerKey || now?.key === ownerKey;
    }
    function confirmedProfile(p, ticket, afterWrite = false) {
        if (!p || typeof p.account !== 'string' || !p.account || p.server === undefined ||
            p.scene === undefined || !Number.isSafeInteger(p.revision) || p.revision < 0 ||
            typeof p.name !== 'string' || !p.inventory || typeof p.inventory !== 'object' || Array.isArray(p.inventory) ||
            !p.outfit || typeof p.outfit !== 'object' || Array.isArray(p.outfit) ||
            !Number.isSafeInteger(p.coins) || p.coins < 0 || !Number.isSafeInteger(p.bankCoins) || p.bankCoins < 0) return false;
        const now = context(), expected = ticket.context || now;
        if (expected && (p.account !== expected.account || String(p.server) !== expected.server ||
            String(p.scene) !== expected.scene || String(p.scene) !== expected.renderedScene || profileOwner(p) !== expected.owner || profileTeam(p) !== expected.teamId)) return false;
        const local = readProfile(), mallProfile = topology === 'mall' ? closeHost.BoxAPI?.getProfile?.() : null;
        const floor = Math.max(ticket.context?.revision || 0, now?.revision || 0,
            local.account === p.account && Number.isSafeInteger(local.revision) ? local.revision : 0,
            mallProfile?.account === p.account && Number.isSafeInteger(mallProfile.revision) ? mallProfile.revision : 0);
        return p.revision >= floor && (!afterWrite || p.revision > ticket.authRevision);
    }
    function ownsSuccess(dialog) {
        try { return !!dialog?.node?.isConnected && dialog.target.document.querySelector('.swal-modal')?.contains(dialog.node); }
        catch (_) { return false; }
    }
    function dispose() {
        if (disposed) return;
        disposed = true; epoch++; interest?.destroy();
        clearBalances();
        bootController?.abort(); bootController = null;
        observer?.disconnect(); observer = null;
        const dialog = pendingSuccess; pendingSuccess = null;
        if (ownsSuccess(dialog)) { try { dialog.target.swal.close(); } catch (_) {} }
        bindings.splice(0).forEach(([target, name, fn]) => target.removeEventListener(name, fn));
    }
    function contextChanged() {
        if(financialExpired) { if(!lifecycleCurrent()) dispose(); return; }
        if(preparing) { if(!bootCurrent()) { if(lifecycleCurrent()) expireFinancial(); else dispose(); } return; }
        const now = context();
        if (ownerKey && (!now || now.key !== ownerKey)) {
            if(boundRoom && lifecycleCurrent() && (!host.BoxOnline.ready || host.BoxOnline.sceneEpoch !== boundRoom.epoch)) expireFinancial();
            else dispose();
        } else interest?.sync();
    }
    function expireFinancial() {
        // Connection loss cannot authorize another transfer or revive an old
        // success. Keep lifecycle observers so only a manual, still-owned close
        // remains possible, and account/frame ABA still permanently disposes it.
        if(disposed || financialExpired) return;
        financialExpired=true;epoch++;preparing=false;busy=false;writeUncertain=true;bootController?.abort();interest?.destroy();
        const dialog=pendingSuccess;pendingSuccess=null;
        if(ownsSuccess(dialog)) { try { dialog.target.swal.close(); } catch (_) {} }
        clearBalances();
        say('场景连接已变化，请关闭ATM后重新打开。');
    }
    function watch(target, name, fn) {
        if (!target?.addEventListener) return;
        target.addEventListener(name, fn); bindings.push([target, name, fn]);
    }
    for (const target of new Set([window, ...chain.map(link => link.parent)])) {
        watch(target, 'box:profile', contextChanged);
        watch(target, 'box:online-count', contextChanged);
        for (const name of ['box:logout', 'box:accountchanged', 'box:scenechanged', 'pagehide']) watch(target, name, dispose);
    }
    if (host && typeof window.MutationObserver === 'function') {
        observer = new window.MutationObserver(records => { if (invalidMutation(records) || !attachedNow()) dispose(); });
        for (const link of chain) {
            observer.observe(link.frame, { attributes: true, attributeOldValue: true, attributeFilter: ['src', 'hidden', 'style', 'class'] });
            if (link.holder) observer.observe(link.holder, { childList: true });
        }
        for (const holder of [mallWrap, rootHolder].filter(Boolean)) observer.observe(holder, {
            attributes: true, attributeOldValue: true, attributeFilter: ['hidden', 'style', 'class'] });
    }

    function depositSuccess(ticket) {
        if (!current(ticket)) return;
        // The existing host skin supplies the pink notice; no new dependency.
        const target = typeof host?.swal === 'function' ? host : typeof window.swal === 'function' ? window : null;
        if (!target) return;
        const node = target.document.createElement('div'); node.className = 'swal-text';
        node.textContent = '恭喜你，存款成功';
        const dialog = { target, node, ticket }; pendingSuccess = dialog;
        // This SweetAlert validates plain objects in its own window realm.
        const PlainObject = target.Object || Object, confirm = new PlainObject(), buttons = new PlainObject(), options = new PlainObject();
        confirm.text = '知道了'; confirm.value = 'atm-deposit-known'; buttons.confirm = confirm;
        options.content = node; options.buttons = buttons; options.closeOnClickOutside = false; options.closeOnEsc = false;
        let result;
        try { result = target.swal(options); }
        catch (_) { pendingSuccess = null; return; }
        const confirmButton = target.document.querySelector('.swal-modal')?.querySelector('.swal-button--confirm');
        confirmButton?.addEventListener('pointerenter', () => {
            if (pendingSuccess === dialog && current(ticket) && ownsSuccess(dialog)) {
                confirmButton.style.backgroundColor = '#f2a21c'; confirmButton.style.color = '#fff';
            }
        });
        confirmButton?.addEventListener('pointerleave', () => {
            if (pendingSuccess === dialog && current(ticket) && ownsSuccess(dialog)) {
                confirmButton.style.backgroundColor = ''; confirmButton.style.color = '';
            }
        });
        Promise.resolve(result).then(value => {
            if (pendingSuccess !== dialog) return;
            const owned = ownsSuccess(dialog); pendingSuccess = null;
            if (value === 'atm-deposit-known' && owned && current(ticket)) window.quit();
        }).catch(() => {}).finally(() => {
            if (pendingSuccess === dialog) pendingSuccess = null;
            if (!disposed) { busy = false; interest?.sync(); }
        });
    }

    function say(t) { el.tip.textContent = t; }

    function clearBalances() {
        balancesConfirmed = false;
        name = amount = '';
        coin = savings = 0;
        say('');
        paint();
    }

    function paint() {
        el.accountName.textContent = balancesConfirmed ? name + '的帐号' : '';
        el.accountName.title = el.accountName.textContent;
        el.instruction.textContent = mode === 'in' ? '请选择你要存入的金额' : '请选择你要取出的金额';
        el.cash.textContent = balancesConfirmed ? coin : '—';
        el.savings.textContent = balancesConfirmed ? savings : '—';
        el.amount.textContent = amount || '0';
        interest?.sync();
        const keys = document.querySelectorAll('.key.mode');
        for (const key of keys) key.setAttribute('aria-pressed', String(key.dataset.k === mode));
    }

    // 现金变了要顺手刷到主界面（主界面和本页同源，#coin 那个数字直接改写）
    function syncParent() {
        try {
            if (window.parent && window.parent.heziCoin) window.parent.heziCoin.paint(coin);
        } catch (e) { }
    }

    function errText(code, d) {
        code=String(code).toLowerCase();
        if(code==='unconfirmed_profile')return '操作结果尚未确认，请关闭后重新读取余额。';
        if(code==='insufficient_funds')return '可用余额不足，这笔操作没有完成。';
        if(/session|auth|login/.test(code))return '登录已过期，请重新登录；这笔操作没有完成。';
        if (code === 'not_enough_cash') return '现金不够，最多能存 ' + (d && d.coin !== undefined ? d.coin : coin) + '。';
        if (code === 'not_enough_savings') return '存款不够，最多能取 ' + (d && d.savings !== undefined ? d.savings : savings) + '。';
        if (code === 'balance_limit') return '余额将超过上限，请减少金额。';
        if (code === 'invalid_amount' || code === 'bad_amount') return '请输入 1 到 ' + MAX_ONE + ' 之间的整数。';
        return '这笔操作未完成，请再试一次。';
    }

    async function call(body, done) {
        const ticket = { epoch, context: context() }; let phase = 'session';
        if (!current(ticket)) return;
        busy = true;
        say('正在等待服务器确认…');
        try {
            if (!window.BoxAPI) throw new Error('api_unavailable');
            // requireSession() auto-adopts. Read its same endpoint without
            // adoption so a departed iframe cannot publish a late snapshot.
            let data = await BoxAPI.request('/api/session', { adoptProfile: false });
            if (!current(ticket)) return;
            if (!confirmedProfile(data?.profile, ticket)) throw new Error('unconfirmed_profile');
            writeProfile(data.profile); ownerKey = context()?.key || ownerKey;
            ticket.context = context(); ticket.authRevision = data.profile.revision;
            if (!current(ticket)) return;
            if (body.op !== 'query') {
                if (!ticket.context) throw new Error('unconfirmed_profile');
                phase = 'write';
                data = await BoxAPI.request('/api/bank', { method: 'POST',
                    body: { action: body.op, amount: Number(body.amount) }, adoptProfile: false });
                if (!current(ticket)) return;
                if (!confirmedProfile(data?.profile, ticket, true)) throw new Error('unconfirmed_profile');
                writeProfile(data.profile);
            }
            if (!current(ticket)) return;
            const p = data.profile;
            done(null, { ok: true, name: p.name, coin: p.coins, savings: p.bankCoins }, ticket);
        } catch (error) {
            if (!current(ticket)) return;
            const status = Number(error.status), code = String(error.code || error.message || '');
            if (phase === 'write' && (!status || status >= 500 && status < 600 ||
                error.name === 'AbortError' || /abort|timeout/i.test(code) || code === 'unconfirmed_profile')) {
                writeUncertain = true;
                done('unconfirmed_profile', null, ticket);
                return;
            }
            if (phase === 'session' && error.status === 401) {
                try { localStorage.removeItem('box-world-profile'); } catch (_) {}
                if (!window.BoxMobile?.navigate('/legacy/login.html')) window.top.location.replace('/legacy/login.html');
            }
            done(error.code || error.message || 'request_failed', null, ticket);
        } finally { if (!pendingSuccess) busy = false; interest?.sync(); }
    }

    function apply(d) {
        balancesConfirmed = true;
        name = d.name;
        if (typeof d.coin === 'number') coin = d.coin;
        if (typeof d.savings === 'number') savings = d.savings;
        syncParent();
        paint();
    }

    function query() {
        call({ op: 'query' }, function (err, d) {
            if (err || !d || d.ok === false) { say(errText(err || (d && d.code), d)); return; }
            apply(d);
            say('');
        });
    }

    function submit() {
        if (busy || writeUncertain) return;
        const n = parseInt(amount, 10);
        if (!n || n <= 0) { say('先用下面的数字键盘输入金额。'); paint(); return; }
        if (n > maximum()) { say('金额超出本次可用额度。'); return; }
        const op = mode === 'in' ? 'deposit' : 'withdraw';
        call({ op: op, amount: n }, function (err, d, ticket) {
            if (err || !d || d.ok === false) { say(errText(err || (d && d.code), d)); return; }
            const verb = op === 'deposit' ? '存入' : '取出';
            amount = '';
            apply(d);
            say(verb + ' ' + n + ' 成功 → 现金 ' + coin + ' / 存款 ' + savings);
            if (op === 'deposit') depositSuccess(ticket);
        });
    }

    function maximum() {
        if (!balancesConfirmed) return MAX_ONE; // 查询失败时仍允许手输，提交前会重新校验会话。
        const from = mode === 'in' ? coin : savings;
        const to = mode === 'in' ? savings : coin;
        return Math.max(0, Math.min(MAX_ONE, from, MAX_BALANCE - to));
    }

    function press(k) {
        if (interest?.active || disposed || financialExpired || preparing || pendingSuccess || writeUncertain || busy) return;
        if (k === 'ok') { submit(); return; }
        if (k === 'max' && !balancesConfirmed) { query(); return; }
        say('');
        if (k === 'in' || k === 'out') {
            // 切换业务不触发交易，也不将上一笔的金额带到相反方向。
            if (mode !== k) amount = '';
            mode = k;
        } else if (k === 'del') amount = amount.slice(0, -1);
        else if (k === 'clr') amount = '';
        else if (k === 'max' || /^(?:[0-9]|00)$/.test(k)) {
            const limit = maximum();
            const input = k === 'max' ? limit : Number(amount + k);
            amount = String(Math.min(input, limit));
            if (!limit) say(mode === 'in' ? '当前没有可存入的金额。' : '当前没有可取出的金额。');
            else if (input > limit) say('本次最多可' + (mode === 'in' ? '存入' : '取出') + ' ' + limit + ' 盒币。');
        }
        paint();
    }

    watch(window, 'keydown', function (event) {
        if (event.defaultPrevented || event.isComposing || event.ctrlKey || event.metaKey || event.altKey || pendingSuccess) return;
        const key = event.key;
        if (interest?.active) {
            if (key === 'Escape') { event.preventDefault(); if (!event.repeat) interest.back(); }
            if ((key === 'Enter' || key === ' ') && event.repeat) event.preventDefault();
            return;
        }
        if (key === 'Enter' && event.target?.tagName === 'BUTTON') {
            if (event.repeat) event.preventDefault();
            return;
        }
        const action = /^[0-9]$/.test(key) ? key : { Backspace: 'del', Delete: 'clr', Enter: 'ok', Escape: 'close' }[key];
        if (!action) return;
        event.preventDefault();
        if (event.repeat && action !== 'del') return;
        if (action === 'close') window.quit();
        else press(action);
    });

    document.getElementById('panel').addEventListener('click', function (ev) {
        const t = ev.target.closest ? ev.target.closest('.key') : null;
        if (t) press(t.dataset.k);
    });

    window.quit = function () {
        if(financialExpired) {
            if(!lifecycleCurrent()) return;
            dispose();
            if(!attached()) return;
            if(typeof closeHost.methods?.closeFrame === 'function') closeHost.methods.closeFrame();
            else if(closeHost !== window) closeHost.postMessage({type:'box-world-close-game'},window.location.origin);
            return;
        }
        if(preparing) {
            if(!bootCurrent()) return;
            dispose();
            if(!attached()) return;
            if(typeof closeHost.methods?.closeFrame === 'function') closeHost.methods.closeFrame();
            else if(closeHost !== window) closeHost.postMessage({type:'box-world-close-game'},window.location.origin);
            return;
        }
        const ticket = { epoch, context: context() };
        if (!current(ticket)) return;
        dispose();
        if (!attached() || (ticket.context && context()?.key !== ticket.context.key)) return;
        if (typeof closeHost.methods?.closeFrame === 'function') closeHost.methods.closeFrame();
        else if (closeHost !== window) closeHost.postMessage({type:'box-world-close-game'},window.location.origin);
    };

    // The interest slip belongs to a direct, synchronised bank ATM.
    // Neither standalone finance nor the mall's nested cash machine opens it.
    if (topology === 'direct' && window.BoxAtmInterest) {
        const scope = () => {
            if (disposed || financialExpired || preparing || !balancesConfirmed || writeUncertain ||
                busy || pendingSuccess || boundRoom?.scene !== 'bank') return null;
            const room = host.BoxOnline?.room, p = host.BoxAPI?.getProfile?.();
            if (!room || !p || room.scene !== 'bank' || room.server !== p?.server || room.owner || room.teamId != null ||
                p.scene !== 'bank' || p.visitOwner || p.visitTeamId != null || host.BoxScenes?.current !== 'bank') return null;
            const state = context();
            if (!state || state.key !== ownerKey) return null;
            const local = readProfile();
            const {revision, coins, bankCoins} = local.account === p.account && local.revision > p.revision ? local : p;
            return { epoch, context: state, profile: {revision, coins, bankCoins} };
        };
        interest = window.BoxAtmInterest({
            scope, quit: () => window.quit(), valid: (ticket, p) => current(ticket) && confirmedProfile(p, ticket),
            apply(ticket, p) {
                if (!current(ticket) || !confirmedProfile(p, ticket)) return false;
                const local = readProfile();
                if (p.revision > local.revision || p.coins !== local.coins || p.bankCoins !== local.bankCoins) writeProfile(p);
                if (!current(ticket)) return false;
                if (coin !== p.coins || savings !== p.bankCoins) { amount = ''; say(''); }
                apply({name: p.name, coin: p.coins, savings: p.bankCoins});
                return current(ticket);
            }
        });
    }

    async function prepare() {
        const online=host?.BoxOnline,p=host?.BoxAPI?.getProfile?.();
        if(host!==window && typeof online?.ensureSceneProfile==='function' && p?.account) {
            const intent=roomIntent(p),expected={account:p.account,server:p.server,scene:intent.scene,visitOwner:intent.owner,visitTeamId:intent.teamId};
            preparing=true;busy=true;bootController=new AbortController();
            bootScope={api:host.BoxAPI,online,onlineEpoch:online.sceneEpoch,account:String(p.account),server:String(p.server),...intent,initialKey:profileScopeKey(p),expectedKey:profileScopeKey(expected),aligned:false,mallApi:closeHost.BoxAPI,mallInitialKey:profileScopeKey(closeHost.BoxAPI?.getProfile?.())};
            say('正在确认场景资料，请稍候…');
            try {
                const saved=await online.ensureSceneProfile({isCurrent:bootCurrent,signal:bootController.signal,timeoutMs:5000});
                if(!bootCurrent()) return;
                if(topology==='mall' && closeHost!==host && closeHost.BoxAPI?.getProfile?.()?.account) closeHost.BoxAPI.adopt(saved);
                if(!bootCurrent()) return;
                boundRoom={online,epoch:online.sceneEpoch,...intent};
                const now=context();if(!now || now.scene!==now.renderedScene || now.owner!==intent.owner || now.teamId!==intent.teamId) throw Error('unconfirmed_profile');
                ownerKey=now.key;preparing=false;busy=false;query();
            } catch(error) { if(bootCurrent()) { busy=false;if(error.status===401) { try { localStorage.removeItem('box-world-profile'); } catch (_) {} if(!window.BoxMobile?.navigate('/legacy/login.html')) window.top.location.replace('/legacy/login.html'); } else say('场景资料尚未确认，请关闭ATM后重新打开。'); } }
            return;
        }
        ownerKey=context()?.key || '';query();
    }
    paint();
    prepare();
})();
