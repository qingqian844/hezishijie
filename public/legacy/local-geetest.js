/* Only the public captcha ID reaches the browser. Every ticket is checked by the server. */
(function () {
  'use strict';
  var sdkPromise, configPromise;
  function failure(message, code) { var error = new Error(message); error.code = code || 'CAPTCHA_UNAVAILABLE'; return error; }
  function sdk() {
    if (typeof window.initGeetest4 === 'function') return Promise.resolve();
    if (sdkPromise) return sdkPromise;
    sdkPromise = new Promise(function (resolve, reject) {
      var script = document.createElement('script'), done = false;
      var timer = setTimeout(function () { finish(failure('行为验证加载超时，请重试')); }, 12000);
      function finish(error) {
        if (done) return; done = true; clearTimeout(timer); script.onload = script.onerror = null;
        if (error) { script.remove(); reject(error); } else resolve();
      }
      script.src = 'https://static.geetest.com/v4/gt4.js'; script.async = true;
      script.onload = function () { finish(typeof window.initGeetest4 === 'function' ? null : failure('行为验证暂不可用，请重试')); };
      script.onerror = function () { finish(failure('行为验证加载失败，请检查网络后重试')); };
      document.head.appendChild(script);
    }).catch(function (error) { sdkPromise = null; throw error; });
    return sdkPromise;
  }
  function config() {
    if (!configPromise) configPromise = BoxAPI.request('/api/auth/captcha').then(function (value) {
      if (value.provider !== 'geetest-v4' || value.required !== true || !/^[a-f0-9]{32}$/i.test(value.captchaId || '')) throw failure('行为验证配置暂不可用，请重试');
      return value;
    }).catch(function (error) { configPromise = null; throw error; });
    return configPromise;
  }
  function createGate() {
    var instance = null, preparing = null, pending = null, destroyed = false, running = false, generation = 0;
    var rejectDestroyed, cancelInitialization = null;
    var destroyedPromise = new Promise(function (_, reject) { rejectDestroyed = reject; });
    destroyedPromise.catch(function () {});
    function finish(error, value) {
      if (!pending) return;
      var work = pending; pending = null; clearTimeout(work.timer);
      if (error) work.reject(error); else work.resolve(value);
    }
    function dispose() { var old = instance; instance = null; if (old) try { old.destroy(); } catch (_) {} }
    function prepare() {
      if (destroyed) return Promise.reject(failure('验证已取消', 'CAPTCHA_CANCELLED'));
      if (preparing) return preparing;
      var current = ++generation;
      var work = Promise.all([config(), sdk()]).then(function (values) {
        if (destroyed || current !== generation) throw failure('验证已取消', 'CAPTCHA_CANCELLED');
        return new Promise(function (resolve, reject) {
          var ready = false, timer = setTimeout(function () { reject(failure('行为验证初始化超时，请重试')); }, 15000);
          cancelInitialization = function (error) { clearTimeout(timer); reject(error); };
          function initializationError(error) { clearTimeout(timer); cancelInitialization = null; if (!ready) reject(error); finish(error); }
          try {
            window.initGeetest4({ captchaId: values[0].captchaId, product: 'bind', language: 'zho' }, function (captcha) {
              if (destroyed || current !== generation) { clearTimeout(timer); try { captcha.destroy(); } catch (_) {} reject(failure('验证已取消', 'CAPTCHA_CANCELLED')); return; }
              instance = captcha;
              captcha.onReady(function () { if (destroyed || current !== generation) return; ready = true; clearTimeout(timer); cancelInitialization = null; resolve(captcha); })
                .onSuccess(function () {
                  if (!pending || destroyed || current !== generation) return;
                  var value = captcha.getValidate();
                  if (!value || !['lot_number', 'captcha_output', 'pass_token', 'gen_time'].every(function (key) { return typeof value[key] === 'string' && value[key].length > 0; })) { finish(failure('请重新完成行为验证', 'CAPTCHA_INVALID')); return; }
                  finish(null, { lot_number: value.lot_number, captcha_output: value.captcha_output, pass_token: value.pass_token, gen_time: value.gen_time });
                })
                .onClose(function () { if (destroyed || current !== generation) return; finish(failure('已取消行为验证', 'CAPTCHA_CANCELLED')); })
                .onError(function () { if (destroyed || current !== generation) return; initializationError(failure('行为验证暂不可用，请重试')); preparing = null; generation++; dispose(); });
            });
          } catch (_) { initializationError(failure('行为验证暂不可用，请重试')); }
        });
      });
      preparing = Promise.race([work, destroyedPromise]).catch(function (error) { if (current === generation) { preparing = null; generation++; dispose(); } throw error; });
      return preparing;
    }
    return {
      warm: prepare,
      async run() {
        if (running) throw failure('请先完成当前行为验证', 'CAPTCHA_BUSY');
        running = true;
        try {
          var captcha = await prepare();
          if (destroyed) throw failure('验证已取消', 'CAPTCHA_CANCELLED');
          return await new Promise(function (resolve, reject) {
            pending = { resolve: resolve, reject: reject, timer: setTimeout(function () { finish(failure('行为验证已超时，请重试', 'CAPTCHA_INVALID')); }, 120000) };
            try { captcha.reset(); captcha.showCaptcha(); } catch (_) { finish(failure('行为验证暂不可用，请重试')); }
          });
        } finally { running = false; }
      },
      reset: function () { finish(failure('验证已取消', 'CAPTCHA_CANCELLED')); if (instance) try { instance.reset(); } catch (_) {} },
      destroy: function () { destroyed = true; generation++; var error = failure('验证已取消', 'CAPTCHA_CANCELLED'); rejectDestroyed(error); if (cancelInitialization) { cancelInitialization(error); cancelInitialization = null; } finish(error); dispose(); }
    };
  }
  window.BoxCaptcha = { createGate: createGate };
})();
