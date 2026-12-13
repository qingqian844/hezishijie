/* Station selection uses the authenticated server profile. */
(function () {
  'use strict';
  var page = 0;
  var entering = false;
  var input = document.getElementById('serverNumber');
  var stations = Array.prototype.slice.call(document.querySelectorAll('#serverList li'));
  var numbers = document.getElementById('serverNumbers').getContext('2d');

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
    entering = true;
    try { await BoxAPI.request('/api/station',{method:'POST',body:{server:number}}); }
    catch(error){entering=false;swal('进入失败',error.message);return;}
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
  function roundedRectangle(x, y, width, height, radius) {
    numbers.beginPath();
    numbers.moveTo(x + radius, y);
    numbers.arcTo(x + width, y, x + width, y + height, radius);
    numbers.arcTo(x + width, y + height, x, y + height, radius);
    numbers.arcTo(x, y + height, x, y, radius);
    numbers.arcTo(x, y, x + width, y, radius);
    numbers.closePath();
    numbers.fill();
  }
  function renderPage() {
    numbers.clearRect(0, 0, 1024, 630);
    stations.forEach(function (station, index) {
      var number = page * 3 + index + 1;
      var label = String(number).padStart(3, '0');
      station.dataset.server = String(number);
      station.setAttribute('aria-label', '站台 ' + label);
      station.title = '进入 ' + label + ' 号站台';
      if (page === 0) return; // Preserve the source art pixel for pixel on the first page.
      var x = 119 + index * 269;
      numbers.fillStyle = '#050505';
      roundedRectangle(x, 269, 76, 34, 5);
      numbers.fillStyle = '#fff';
      numbers.font = '900 34px Arial';
      numbers.textAlign = 'center';
      numbers.textBaseline = 'middle';
      numbers.fillText(label, x + 38, 287.8, 75);
    });
  }
  listen(document.getElementById('recommend'), function () { enter(1); });
  stations.forEach(function (station) { listen(station, function () { enter(station.dataset.server); }); });
  listen(document.getElementById('submitBtn'), function () { enter(input.value); });
  input.addEventListener('keydown', function (event) {
    if (event.key === 'Enter') { event.preventDefault(); enter(input.value); }
  });
  listen(document.getElementById('prePage'), function () { page = (page + 39) % 40; renderPage(); });
  listen(document.getElementById('nextPage'), function () { page = (page + 1) % 40; renderPage(); });
  renderPage();
})();
