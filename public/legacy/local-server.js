/* Station selection uses the authenticated server profile. */
(function () {
  'use strict';
  var page = 0;
  var entering = false;
  var input = document.getElementById('serverNumber');
  var stations = Array.prototype.slice.call(document.querySelectorAll('#serverList li'));
  var pages = Math.ceil(120 / stations.length);
  var guide = document.getElementById('stationGuide');
  var pager = document.getElementById('stationPage');
  var counter = document.getElementById('stationOnline');
  var recommend = document.getElementById('recommend');
  var counts = null, refreshing = false, refreshTimer;
  var guideKey = 'box-world-station-guide';

  function hideGuide() {
    if (!guide || guide.hidden) return;
    guide.hidden = true;
    try { localStorage.setItem(guideKey, 'seen'); } catch {}
  }

  function listen(element, action) {
    element.addEventListener('click', action);
    element.addEventListener('keydown', function (event) {
      if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); action(event); }
    });
  }
  async function enter(number) {
    number = Number(number);
    if (!Number.isInteger(number) || number < 1 || number > 120) {
      swal('提示', '请输入 1—120 之间的站台号。');
      return;
    }
    if (entering) return;
    hideGuide();
    entering = true;
    try {
      var result=await BoxAPI.request('/api/station',{method:'POST',body:{server:number}});
      try {
        var id=result?.profile?.account;
        if(id&&sessionStorage.getItem('box-music-entry')!=='intro:'+id)sessionStorage.setItem('box-music-entry','music:'+id);
      } catch {}
    }
    catch(error){entering=false;swal('进入失败',error.message);return;}
    if (counter) window.clearInterval(refreshTimer);
    var proceed = function () {
      if(window.BoxMobile?.navigate('game.html'))return;
      if (window.self !== window.top) { var address=new URL(window.top.location.href);address.searchParams.delete('select');address.searchParams.delete('scene');window.top.history.replaceState(null,'',address.pathname+address.search);window.location.href = 'game.html'; }
      else window.location.href = 'index.html';
    };
    if (window.BoxLoading) window.BoxLoading.run({
      container: document.getElementById('loginContainer'),
      assets: window.BoxLoading.assetGroups.gameEntry,
      onComplete: proceed
    });
    else proceed();
  }
  function describe(station, number) {
    var label = String(number).padStart(3, '0');
    var value = counts ? counts[number] ?? 0 : null;
    var online = Number.isSafeInteger(value) && value >= 0 ? '在线 ' + value + ' 人' : '';
    station.dataset.server = String(number);
    station.dataset.label = label;
    station.dataset.online = online;
    station.setAttribute('aria-label', (station === recommend ? '推荐站台 ' : '站台 ') + label);
    station.title = '进入 ' + label + ' 号站台' + (online ? ' · ' + online : '');
  }
  function renderPage() {
    describe(recommend, 1);
    stations.forEach(function (station, index) {
      describe(station, page * stations.length + index + 1);
    });
    if (pager) pager.textContent = '第 ' + (page + 1) + ' / ' + pages + ' 页';
  }
  async function updateCounts() {
    if (entering || refreshing || document.hidden) return;
    refreshing = true;
    counter.disabled = true;
    try {
      var data = await BoxAPI.request('/api/stations');
      if (!Number.isSafeInteger(data.total) || data.total < 0 || !data.servers || typeof data.servers !== 'object') throw Error();
      counts = data.servers;
      counter.textContent = '全服 ' + data.total + ' 人 ↻';
    } catch {
      counts = null;
      counter.textContent = '重新获取 ↻';
    } finally {
      refreshing = false;
      counter.disabled = false;
      renderPage();
    }
  }
  function beginCounts() {
    window.clearInterval(refreshTimer);
    if (document.hidden || entering) return;
    updateCounts();
    refreshTimer = window.setInterval(updateCounts, 20000);
  }
  listen(recommend, function () { enter(1); });
  stations.forEach(function (station) { listen(station, function () { enter(station.dataset.server); }); });
  listen(document.getElementById('submitBtn'), function () { enter(input.value); });
  input.addEventListener('keydown', function (event) {
    if (event.key === 'Enter') { event.preventDefault(); enter(input.value); }
  });
  listen(document.getElementById('prePage'), function () { hideGuide(); page = (page + pages - 1) % pages; renderPage(); });
  listen(document.getElementById('nextPage'), function () { hideGuide(); page = (page + 1) % pages; renderPage(); });
  renderPage();

  if (guide) {
    try {
      guide.hidden = localStorage.getItem(guideKey) === 'seen' &&
        !String(sessionStorage.getItem('box-music-entry')).startsWith('intro:');
    } catch { guide.hidden = false; }
    guide.addEventListener('click', hideGuide);
    document.addEventListener('focusin', function (e) {
      if (e.target !== recommend && e.target !== guide) hideGuide();
    });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') hideGuide(); });
  }
  if (counter) {
    counter.addEventListener('click', updateCounts);
    document.addEventListener('visibilitychange', beginCounts);
    window.addEventListener('pagehide', function () { window.clearInterval(refreshTimer); });
    window.addEventListener('pageshow', function (e) { if (e.persisted) { entering = false; beginCounts(); } });
    beginCounts();
  }
})();
