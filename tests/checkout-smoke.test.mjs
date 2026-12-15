import test from 'node:test';
import assert from 'node:assert/strict';
import { createGameServer } from '../server/index.mjs';
import { unavailableCaptchaVerifier } from '../server/geetest.mjs';

test('clean checkout serves the game with a fresh database and the sign-in gate intact', async t => {
  const game = await createGameServer({
    dataFile: ':memory:',
    gameAi: false,
    moderation: false,
    captchaVerifier: unavailableCaptchaVerifier,
  });
  t.after(() => game.close());
  const address = await game.listen(0, '127.0.0.1');
  const origin = 'http://127.0.0.1:' + address.port;
  const get = path => fetch(origin + path, { redirect: 'manual' });

  const health = await get('/api/health');
  assert.equal(health.status, 200);
  assert.equal((await health.json()).ok, true);
  for (const path of ['/', '/legacy/game.html', '/legacy/index.html', '/legacy/server.html']) {
    const page = await get(path);
    assert.equal(page.status, 302, path);
    assert.equal(page.headers.get('location'), '/legacy/login.html');
    await page.arrayBuffer();
  }
  const login = await get('/legacy/login.html');
  assert.equal(login.status, 200);
  assert.match(await login.text(), /<html\b/i);

  for (const filename of ['mission-catalog.json', 'hat-directions-r28.json']) {
    const data = await get('/legacy/data/' + filename);
    assert.equal(data.status, 200, filename);
    assert.ok(Object.keys(await data.json()).length > 0);
  }
  // The standalone film studio in the contributor guide only edits a local
  // canvas. Visiting it must leave the player signed out of the world.
  const studio = '/legacy/canvas/dreamFactory/';
  const page = await get(studio + 'index.html');
  assert.equal(page.status, 200);
  assert.match(await page.text(), /<title>白日梦工厂<\/title>/);
  for (const file of ['studio.js', 'picture.js', 'story.js', 'studio.css']) {
    const asset = await get(studio + file);
    assert.equal(asset.status, 200, file);
    assert.match(asset.headers.get('content-type'), file.endsWith('.css') ? /text\/css/ : /javascript/);
    await asset.arrayBuffer();
  }
  const world = await get('/legacy/game.html');
  assert.equal(world.status, 302);
  assert.equal(world.headers.get('location'), '/legacy/login.html');
  await world.arrayBuffer();

  const captcha = await get('/api/auth/captcha');
  assert.equal(captcha.status, 503);
  assert.equal((await captcha.json()).code, 'CAPTCHA_UNAVAILABLE');
});
