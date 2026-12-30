/* Server-confirmed wallet and single-use reward tickets for standalone games. */
(function () {
  'use strict';
  const manualStart = document.currentScript?.hasAttribute?.('data-manual-start');
  const path = location.pathname.match(/\/canvas\/([^/]+)\//);
  const gameId = path && path[1] === 'swf' ? new URLSearchParams(location.search).get('game') : path && path[1];
  let rules = {}, ticket = null, starting = null, claiming = false, lastReward = null;
  function api() { if (!window.BoxAPI) throw Object.assign(new Error('请重新登录后再保存奖励。'), {code:'api_unavailable'}); return window.BoxAPI; }
  function read() { const p = window.BoxAPI && window.BoxAPI.getProfile(); return p && Number.isFinite(p.coins) ? p.coins : 0; }
  function paint(value) { document.querySelectorAll('#coin,.coin').forEach(el => { el.textContent = value; }); }
  function notify(p) { if (window.parent !== window) window.parent.postMessage({type:'box-world:profile',profile:p},location.origin); }
  function accept(p) { if (!p || !Number.isFinite(p.coins)) throw Object.assign(new Error('服务器未返回有效余额。'),{code:'invalid_response'}); api().adopt(p); paint(p.coins); notify(p); return p; }
  function code(error) { return String(error && (error.code || error.message) || error || 'request_failed').toLowerCase(); }
  function msg(error, action) {
    const c = code(error), prefix = (action || '奖励保存') + '未完成：';
    if (/not_enough|insufficient/.test(c)) return prefix + '盒币不足。';
    if (/too_soon|min_duration|round_too_short/.test(c)) return prefix + '本局时长不足，奖励尚未保存。';
    if (/limit|cooldown/.test(c)) return prefix + '已达到本次奖励上限，请稍后再试。';
    if (/ticket|session|auth|api_unavailable|unauthorized/.test(c)) return prefix + '登录或奖励凭证无效，本局未保存。';
    if(c==='unsupported_game')return prefix+'此玩法暂不提供账号奖励，本局未保存。';
    return prefix + '服务器未确认，请检查连接后再试。';
  }
  function notice(text) {
    let el = document.getElementById('boxRewardNotice');
    if (!el) { el = document.createElement('div'); el.id='boxRewardNotice'; el.setAttribute('role','status'); el.style.cssText='position:fixed;left:50%;bottom:12px;transform:translateX(-50%);z-index:99999;padding:9px 16px;border:2px solid #775027;border-radius:10px;background:#fff3cc;color:#442809;font:14px Arial;max-width:85%;text-align:center;pointer-events:none'; document.body.append(el); }
    el.textContent = text; el.hidden = false; clearTimeout(notice.timer); notice.timer=setTimeout(()=>{el.hidden=true;},6000);
  }
  const ready = Promise.resolve().then(async () => {
    const p = await api().requireSession(); accept(p);
    const catalog = await api().request('/api/catalog'); rules = catalog.rewardRules || {};
    return p;
  });
  async function begin(id = gameId) {
    await ready;
    if (!id || !rules[id]) throw Object.assign(new Error('此玩法暂不保存奖励。'),{code:'unsupported_game'});
    if (ticket && ticket.gameId === id) return ticket;
    if (starting) return starting;
    starting = api().request('/api/rewards/start',{method:'POST',body:{gameId:id}}).then(data => {
      if (!data.ticket) throw Object.assign(new Error('未取得奖励凭证。'),{code:'missing_ticket'});
      if (data.profile) accept(data.profile);
      ticket = {ticket:data.ticket,gameId:id,expiresAt:data.expiresAt,startedLocallyAt:Date.now(),minDurationMs:Number(data.minDurationMs)||0}; return ticket;
    }).finally(()=>{starting=null;});
    return starting;
  }
  async function claimScore(score, options = {}) {
    await ready; if (starting) await starting;
    if (claiming) throw Object.assign(new Error('结算进行中。'),{code:'claim_pending'});
    if (!ticket || (options.gameId && ticket.gameId !== options.gameId)) throw Object.assign(new Error('本局没有有效奖励凭证。'),{code:'missing_ticket'});
    score = Number(score); if (!Number.isFinite(score) || score < 0) throw Object.assign(new Error('分数不正确。'),{code:'bad_score'});
    claiming = true; const current = ticket;
    try {
      const body={ticket:current.ticket,score};
      if(current.gameId==='zuma'&&options.zumaRun)body.zumaRun=options.zumaRun;
      const data = await api().request('/api/rewards/claim',{method:'POST',body});
      accept(data.profile); lastReward = data.reward || {coins:0,items:[]}; ticket=null;
      if (data.taskAdvanced && ['24point','jiaozi','catchbaozi'].includes(current.gameId)) notice('公民任务已更新，打开任务书看看吧！');
      if (options.renew !== false && !rules[current.gameId].entryCost) begin(current.gameId).catch(()=>{});
      return data;
    } catch (error) {
      if (/expired|used|invalid_ticket|missing_ticket|ticket_not_found/.test(code(error))) ticket=null;
      throw error;
    } finally { claiming=false; }
  }
  function add(delta, callback) {
    delta = Number(delta);
    const operation = (async () => {
      await ready;
      if (!Number.isFinite(delta)) throw Object.assign(new Error('金额不正确。'),{code:'bad_amount'});
      if (delta === 0) return {profile:accept(await api().refresh()),reward:{coins:0,items:[]}};
      const rule = rules[gameId];
      if (delta < 0) {
        if (!rule || rule.entryCost !== -delta) throw Object.assign(new Error('只能由服务器确认指定游戏投币。'),{code:'invalid_debit'});
        if (ticket || starting) throw Object.assign(new Error('本轮已经投币。'),{code:'ticket_active'});
        await begin(gameId); return {profile:api().getProfile(),reward:{coins:-rule.entryCost,items:[]}};
      }
      if (!rule) throw Object.assign(new Error('此玩法暂不保存奖励。'),{code:'unsupported_game'});
      return claimScore(delta * (Number(rule.scoreDivisor) || 1));
    })();
    return operation.then(data => {
      if (callback) callback(null, data.profile.coins, data.reward);
      else if (delta > 0) notice('服务器已保存奖励：' + (data.reward.coins || 0) + ' 盒币。');
      return data;
    }).catch(error => {
      if (callback) callback(code(error), read(), null); else notice(msg(error));
      return null;
    });
  }
  function sync() { return ready.then(()=>api().refresh()).then(accept).catch(error=>{notice(msg(error,'钱包同步'));return null;}); }
  window.heziCoin = {add,begin,claimScore,paint,sync,msg,ready,notice,read,get gameId(){return gameId;},get lastReward(){return lastReward;},
    store(){notice('余额由服务器保存，不能直接修改。');return read();}};
  ready.then(()=>{paint(read());if(!manualStart&&gameId!=='assemble_no7'&&rules[gameId]&&!rules[gameId].entryCost)return begin(gameId);}).catch(error=>{
    const show=()=>notice(msg(error)); if(document.body)show();else document.addEventListener('DOMContentLoaded',show,{once:true});
  });
  window.addEventListener('box:profile',()=>paint(read()));
})();
