import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {mkdirSync, mkdtempSync, rmSync} from 'node:fs';
import {join, resolve, sep} from 'node:path';
import {WebSocket} from 'ws';
import {createGameServer} from '../server/index.mjs';
import {fixtureChallenge} from './helpers/fixture-challenge.mjs';
import {MISSIONS, CITIZEN_LEVEL_XP} from '../server/mission-catalog.mjs';
import {STATION_INTERACTION_RULES as RULES, STATION_INTERACTION_TARGETS as TARGETS} from '../server/station-interaction-store.mjs';

const PATH = '/api/station/interactions';
const TASK = MISSIONS.find(row => row.id === '1018');
const count = (profile, id) => profile.inventory.items.filter(row => String(row[1]) === id).length;
const economic = p => ({coins: p.coins, bankCoins: p.bankCoins, citizen: p.citizen});
const success = r => {assert.equal(r.status, 200, JSON.stringify(r.body)); return r.body;};
function denied(r, status, code) {assert.equal(r.status, status, JSON.stringify(r.body)); if (code) assert.equal(r.body.code, code, JSON.stringify(r.body));}

// Real Cookie HTTP, authenticated WS and a new on-disk SQLite per case. Only
// prerequisite fixtures are seeded; interactions, receipts and 1018 steps are
// created through real user operations, never inserted as test evidence.
async function fixture(t) {
  const root = resolve('work/test-databases');
  mkdirSync(root, {recursive: true});
  const directory = mkdtempSync(join(root, 'station-interactions-api-'));
  const dataFile = join(directory, 'world.sqlite');
  let game, origin, time = Date.UTC(2026, 9, 9, 6);
  const sockets = [], challenge = fixtureChallenge();
  async function start() {
    game = await createGameServer({dataFile, captchaVerifier: challenge, now: () => time, moderation: false, secureCookies: false,
      apiOptions: {rateLimits: false, trustProxy: false, now: () => time}});
    await game.listen(0, '127.0.0.1');
    origin = 'http://127.0.0.1:' + game.server.address().port;
  }
  await start();
  function inspect(fn) {const db = new DatabaseSync(dataFile); try {return fn(db);} finally {db.close();}}
  const row = (sql, ...args) => inspect(db => db.prepare(sql).get(...args));
  const rows = (sql, ...args) => inspect(db => db.prepare(sql).all(...args));
  const profile = who => game.store.getProfile(who.account);
  function user(name = '车站测试盒') {
    const p = game.store.createUser({name, passwordHash: 'scrypt$isolated-station-fixture'});
    game.store.savePosition(p.account, {scene: '1', server: 1, visitOwner: '', x: 512, y: 400, direction: 5});
    return {account: p.account, cookie: 'box_session=' + game.store.createSession(p.account).token};
  }
  async function request(who, path = PATH, {body, raw, method = body === undefined && raw === undefined ? 'GET' : 'POST', headers = {}} = {}) {
    const response = await fetch(origin + path, {method, headers: {
      ...(who ? {Cookie: who.cookie} : {}), ...(!['GET', 'HEAD'].includes(method) ? {Origin: origin} : {}),
      ...(body === undefined && raw === undefined ? {} : {'Content-Type': 'application/json'}), ...headers},
      body: raw === undefined ? body === undefined ? undefined : JSON.stringify(body) : raw});
    const rawText = await response.text();
    let value; try {value = rawText ? JSON.parse(rawText) : null;} catch {value = {nonJson: rawText};}
    return {status: response.status, body: value, headers: response.headers};
  }
  const body = (targetId = 'station-trash', requestId = randomUUID()) => {
    const target = TARGETS.find(row => row.id === targetId);
    return {targetId, action: target.action, requestId, version: RULES.version};
  };
  const act = (who, targetId = 'station-trash', requestId = randomUUID()) => request(who, PATH, {body: body(targetId, requestId)});
  const state = who => request(who);
  const missions = who => request(who, '/api/missions');
  const missionAct = (who, next) => request(who, '/api/missions/action', {body: next});
  const place = (who, patch) => game.store.savePosition(who.account, patch);
  function patch(who, change) {
    const p = profile(who); change(p); p.revision++;
    inspect(db => db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(p), who.account));
  }
  async function prerequisites(who) {
    success(await missions(who));
    patch(who, p => {p.citizen = {...p.citizen, xp: CITIZEN_LEVEL_XP[TASK.level - 1], honor: 0};});
    const before = JSON.parse(row('SELECT data FROM mission_progress WHERE account=?', who.account).data);
    Object.assign(before, {activeId: null, step: 0, dialogueIndex: 0, points: {},
      claimed: MISSIONS.slice(0, MISSIONS.indexOf(TASK)).map(row => row.id), acceptedAt: null, readyAt: null});
    inspect(db => db.prepare('UPDATE mission_progress SET data=? WHERE account=?').run(JSON.stringify(before), who.account));
    success(await missions(who)); // Normalize the real level before economic baselines.
  }
  async function accept(who, acknowledge = true) {
    success(await missionAct(who, {action: 'accept', missionId: TASK.id}));
    if (acknowledge) return success(await missionAct(who, {action: 'dialogue', missionId: TASK.id, step: 1, dialogueIndex: 0}));
    return success(await missions(who));
  }
  async function connect(who) {
    const ws = new WebSocket(origin.replace('http:', 'ws:') + '/ws', {origin, headers: {Cookie: who.cookie}});
    sockets.push(ws);
    const packets = [], waiters = [];
    ws.on('error', () => {});
    ws.on('message', raw => {
      const packet = JSON.parse(raw.toString()); packets.push(packet);
      for (const waiter of [...waiters]) if (waiter.check(packet)) {
        clearTimeout(waiter.timer); waiters.splice(waiters.indexOf(waiter), 1); waiter.resolve(packet);
      }
    });
    function wait(type, predicate = () => true, from = 0) {
      const check = p => p.type === type && predicate(p), prior = packets.slice(from).find(check);
      if (prior) return Promise.resolve(prior);
      return new Promise((resolveResult, reject) => {
        const waiter = {check, resolve: resolveResult, timer: setTimeout(() => {
          waiters.splice(waiters.indexOf(waiter), 1);
          reject(Error('WS timeout ' + type + '; ' + packets.slice(from).map(p => p.type + ':' + (p.code || '')).join(',')));
        }, 4000)};
        waiters.push(waiter);
      });
    }
    const send = packet => ws.send(JSON.stringify(packet));
    await wait('ready', p => p.account === who.account);
    const scope = profile(who), start = packets.length;
    send({type: 'join', scene: scope.scene, server: scope.server});
    const presence = await wait('presence', p => p.self.account === who.account, start);
    let current = {x: presence.self.x, y: presence.self.y};
    const movementSpeed = presence.self.movementSpeed || 180;
    async function move(x, y, requestId = 'station-arrival-' + randomUUID()) {
      const from = packets.length;
      send({type: 'move', x, y, direction: 2, moving: false, requestId});
      const saved = await wait('movement-saved', p => p.requestId === requestId, from);
      assert.equal(saved.x, x); assert.equal(saved.y, y); current = {x, y}; return saved;
    }
    async function walk(target) {
      const from = {...current}, distance = Math.hypot(target.x - from.x, target.y - from.y), steps = Math.max(1, Math.ceil(distance / 50));
      for (let index = 1; index <= steps; index++) {
        const x = Math.round(from.x + (target.x - from.x) * index / steps), y = Math.round(from.y + (target.y - from.y) * index / steps);
        // Wait for physical movement credit and the real forced-save rate budget,
        // then use a persisted-position ack; this is not an assertion sleep.
        await new Promise(resolveDelay => setTimeout(resolveDelay, Math.max(510, Math.ceil(50 / movementSpeed * 1000) + 20)));
        await move(x, y);
      }
    }
    async function barrier() {
      const from = packets.length; send({type: 'station-interaction-test-barrier'});
      await wait('error', p => p.code === 'packet', from);
    }
    return {ws, packets, wait, send, move, walk, barrier};
  }
  async function arrive(who, targetId = 'station-trash') {
    const canonical = success(await state(who)).station.targets.find(row => row.id === targetId);
    // Isolated initial placement gives a legal short walk. The operation itself
    // still observes the real join and movement-saved before issuing the POST.
    place(who, {scene: '1', server: 1, visitOwner: '', x: canonical.position.x - 75, y: canonical.position.y});
    const client = await connect(who);
    const beforeWalk = success(await state(who)).station.targets.find(row => row.id === targetId);
    assert.equal(beforeWalk.available, false); assert.equal(beforeWalk.unavailableReason, 'distance');
    denied(await act(who, targetId), 409, 'STATION_DISTANCE');
    await client.move(canonical.position.x, canonical.position.y);
    return {client, target: canonical};
  }
  async function close() {for (const ws of sockets) if (ws.readyState !== WebSocket.CLOSED) ws.terminate(); game.server.closeAllConnections(); await game.close();}
  t.after(async () => {await close(); const target = resolve(directory); assert.ok(target.startsWith(root + sep)); assert.ok(target.split(sep).at(-1).startsWith('station-interactions-api-')); rmSync(target, {recursive: true, force: true});});
  return {get game() {return game;}, get time() {return time;}, challenge, get origin() {return origin;}, user, request, body, act, state, profile, place, patch,
    row, rows, inspect, connect, arrive, prerequisites, accept, missions, missionAct,
    advance: ms => time += ms, async restart() {await close(); await start();}};
}

test('authenticated route, Origin, method, query and JSON guards run before any station award', async t => {
  const x = await fixture(t), a = x.user(), request = x.body();
  denied(await x.request(null), 401);
  denied(await x.request(null, PATH, {body: request}), 401);
  denied(await x.request(a, PATH, {body: request, headers: {Origin: 'https://foreign.invalid'}}), 403);
  denied(await x.request(a, PATH, {method: 'DELETE'}), 405);
  denied(await x.request(a, PATH + '?owner=' + a.account), 400, 'UNKNOWN_FIELD');
  denied(await x.request(a, PATH + '?targetId=station-trash', {body: request}), 400, 'UNKNOWN_FIELD');
  denied(await x.request(a, PATH, {raw: '{'}), 400);
  denied(await x.request(a, PATH, {raw: JSON.stringify(request), headers: {'Content-Type': 'text/plain'}}), 415);
  assert.equal(x.row('SELECT count(*) AS n FROM station_interaction_receipts').n, 0);
});

test('strict body rejects forged account, location, task, material and reward data', async t => {
  const x = await fixture(t), a = x.user();
  const invalid = [
    ['account', a.account], ['owner', a.account], ['scene', '1'], ['server', 1], ['x', 630], ['position', {x: 630, y: 295}],
    ['receiptId', 'made-up'], ['missionId', '1018'], ['success', true], ['material', {id: '71000008', quantity: 99}], ['coins', 999]
  ];
  for (const [key, value] of invalid) await t.test(key, async () => {
    denied(await x.request(a, PATH, {body: {...x.body(), [key]: value}}), 400, 'UNKNOWN_FIELD');
  });
  for (const body of [[], null, 'station-trash']) denied(await x.request(a, PATH, {body}), 400);
  for (const next of [{action: 'tickle'}, {targetId: 'constructor'}, {targetId: 'station-dog'}, {action: 'feed'}]) {
    denied(await x.request(a, PATH, {body: {...x.body(), ...next}}), 400, 'STATION_ACTION');
  }
  denied(await x.request(a, PATH, {body: {...x.body(), requestId: 'client-point-1018'}}), 400, 'STATION_REQUEST');
  denied(await x.request(a, PATH, {body: {...x.body(), version: 'original-flash'}}), 409, 'STATION_VERSION');
  assert.equal(x.row('SELECT count(*) AS n FROM station_interaction_receipts').n, 0);
});

test('read state belongs to the Cookie actor and clearly separates original identities from local timing and geometry', async t => {
  const x = await fixture(t), a = x.user('读状态甲'), b = x.user('读状态乙');
  const state = success(await x.state(a));
  assert.equal(state.station.owner.account, a.account); assert.equal(state.profile.account, a.account);
  assert.equal(state.station.rules.version, 'local-station-interaction-v1');
  assert.equal(state.station.rules.reconstructed, true); assert.equal(state.station.rules.economicReward, false);
  assert.deepEqual(state.station.rules.original, {quantity: null, cooldownMs: null, dropRate: null, taskTiming: null, targetPositions: null});
  assert.deepEqual(state.station.targets.map(row => [row.id, row.action, row.material.id, row.material.quantity]),
    [['station-trash', 'search', '71000008', 1], ['station-dog', 'tickle', '71000014', 1]]);
  assert.deepEqual(state.station.targets.map(row => row.position), [{x: 630, y: 295}, {x: 765, y: 345}]);
  assert.equal(TASK.source.sha256, '4e0847b5297072188af1ab8a2fcd84b5dce580a32f7615839713e6e09ef18af2');
  assert.deepEqual(TASK.steps.slice(1).map(step => step.requirements[0].point), ['liveNess_101_1', 'liveNess_101_2']);
  assert.equal(state.station.dailyUsed, 0); assert.equal(state.station.revision, 0);
  const bState = success(await x.state(b)); assert.equal(bState.station.owner.account, b.account);
  assert.equal(JSON.stringify(bState.station).includes(a.account), false);
  assert.equal(x.row('SELECT count(*) AS n FROM station_interaction_receipts').n, 0);
});

test('only saved central-station coordinates qualify; client target metadata cannot bypass distance or scene', async t => {
  const x = await fixture(t), a = x.user();
  denied(await x.act(a), 409, 'STATION_DISTANCE');
  const target = success(await x.state(a)).station.targets[0];
  x.place(a, {x: target.position.x + RULES.radius + 1, y: target.position.y});
  denied(await x.act(a), 409, 'STATION_DISTANCE');
  x.place(a, {scene: 'coffee2', x: target.position.x, y: target.position.y});
  denied(await x.act(a), 409, 'STATION_SCENE');
  x.patch(a, p => {p.scene = '1'; p.visitOwner = '7654321';});
  denied(await x.act(a), 409, 'STATION_SCENE');
  assert.equal(count(x.profile(a), '71000008'), 0);
  assert.equal(x.row('SELECT count(*) AS n FROM station_interaction_receipts').n, 0);
});

test('WS movement-saved arrival produces one genuine material confirmed privately by the HTTP receipt', async t => {
  const x = await fixture(t), a = x.user('移动取物甲'), b = x.user('车站旁观乙');
  const {client} = await x.arrive(a), peer = await x.connect(b);
  const before = x.profile(a), peerBefore = x.profile(b), from = client.packets.length, peerFrom = peer.packets.length;
  const result = success(await x.act(a));
  assert.equal(result.profile.account, a.account); assert.equal(result.replayed, false);
  assert.match(result.receipt.id, /^station-interaction:[a-f0-9-]{36}$/);
  assert.deepEqual(result.receipt.material, {id: '71000008', name: '彩色玻璃(碎)', quantity: 1});
  assert.equal(count(result.profile, '71000008'), count(before, '71000008') + 1);
  assert.deepEqual(economic(result.profile), economic(before)); assert.equal(result.receipt.mission.changed, false);
  assert.equal(result.station.dailyUsed, 1); assert.equal(result.station.revision, 1);
  await client.barrier();
  assert.equal(client.packets.slice(from).some(p => p.type === 'account-profile'), false,
    'station HTTP receipt owns adoption; a preceding generic WS profile must not cancel its pending UI');
  await peer.barrier();
  assert.equal(peer.packets.slice(peerFrom).some(p => p.type === 'account-profile' && p.profile?.account === a.account), false);
  assert.deepEqual(x.profile(b), peerBefore);
  const persisted = x.row('SELECT * FROM station_interaction_receipts WHERE receipt_id=?', result.receipt.id);
  assert.equal(persisted.account, a.account); assert.equal(persisted.scene, '1'); assert.equal(persisted.server, 1); assert.equal(persisted.visit_owner, '');
  const detail = JSON.parse(persisted.detail);
  assert.deepEqual(detail.position, TARGETS[0].position); assert.deepEqual(detail.targetPosition, TARGETS[0].position);
  assert.equal(detail.after.materialCount - detail.before.materialCount, 1);
  assert.equal(detail.after.itemsCount - detail.before.itemsCount, 1);
  assert.deepEqual(detail.after.wallet, detail.before.wallet);
});

test('real 1018 accept, ordered dialogue, trash search, dog tickle and explicit original claim advance each step once', async t => {
  const x = await fixture(t), a = x.user('原任务车站盒');
  await x.prerequisites(a); const baseline = x.profile(a);
  const accepted = await x.accept(a, false); assert.equal(accepted.missions.active.step, 1);
  const acknowledged = success(await x.missionAct(a, {action: 'dialogue', missionId: '1018', step: 1, dialogueIndex: 0}));
  assert.equal(acknowledged.missions.active.step, 2);
  const {client} = await x.arrive(a), trashNonce = randomUUID(), trash = success(await x.act(a, 'station-trash', trashNonce));
  assert.equal(trash.receipt.mission.changed, true); assert.equal(trash.missions.active.step, 3);
  assert.equal(count(trash.profile, '71000008'), count(baseline, '71000008') + 1);
  const replay = success(await x.act(a, 'station-trash', trashNonce)); assert.equal(replay.replayed, true); assert.equal(replay.receipt.mission.changed, false);
  assert.equal(success(await x.missions(a)).missions.active.step, 3);
  const dogTarget = success(await x.state(a)).station.targets.find(row => row.id === 'station-dog');
  await client.walk(dogTarget.position);
  const dog = success(await x.act(a, 'station-dog')); assert.equal(dog.receipt.mission.changed, true);
  assert.equal(dog.missions.active.status, 'ready'); assert.equal(count(dog.profile, '71000014'), count(baseline, '71000014') + 1);
  assert.deepEqual(economic(dog.profile), economic(baseline));
  assert.equal(x.row('SELECT count(*) AS n FROM station_interaction_receipts WHERE account=?', a.account).n, 2);
  const ready = success(await x.missions(a)); assert.equal(ready.missions.active.status, 'ready');
  const reward = success(await x.missionAct(a, {action: 'claim', missionId: '1018'}));
  assert.equal(reward.profile.coins, baseline.coins + 120); assert.equal(reward.profile.citizen.honor, baseline.citizen.honor + 1100);
  assert.equal(reward.missions.active, null); assert.equal(reward.missions.claimed.filter(id => id === '1018').length, 1);
  denied(await x.missionAct(a, {action: 'claim', missionId: '1018'}), 409, 'MISSION_ALREADY_CLAIMED');
  assert.equal(x.profile(a).coins, baseline.coins + 120);
});

test('interaction before dialogue or acceptance cannot be replayed to complete a later task context', async t => {
  const x = await fixture(t), a = x.user(); await x.prerequisites(a);
  await x.arrive(a); const nonce = randomUUID(), early = success(await x.act(a, 'station-trash', nonce));
  assert.equal(early.receipt.mission.changed, false);
  await x.accept(a, false); success(await x.act(a, 'station-trash', nonce));
  assert.equal(success(await x.missions(a)).missions.active.step, 1);
  x.advance(RULES.cooldownMs);
  const duringDialogueNonce = randomUUID(), duringDialogue = success(await x.act(a, 'station-trash', duringDialogueNonce));
  assert.equal(duringDialogue.receipt.mission.changed, false);
  success(await x.missionAct(a, {action: 'dialogue', missionId: '1018', step: 1, dialogueIndex: 0}));
  success(await x.act(a, 'station-trash', nonce)); success(await x.act(a, 'station-trash', duringDialogueNonce));
  assert.equal(success(await x.missions(a)).missions.active.step, 2);
  x.advance(RULES.cooldownMs);
  const actual = success(await x.act(a)); assert.equal(actual.receipt.mission.changed, true); assert.equal(actual.missions.active.step, 3);
  assert.equal(count(actual.profile, '71000008'), 3);
});

test('dog interaction out of order does not satisfy trash or silently credit the following dog step', async t => {
  const x = await fixture(t), a = x.user(); await x.prerequisites(a); await x.accept(a);
  const {client} = await x.arrive(a, 'station-dog'), nonce = randomUUID();
  const earlyDog = success(await x.act(a, 'station-dog', nonce)); assert.equal(earlyDog.receipt.mission.changed, false);
  assert.equal(success(await x.missions(a)).missions.active.step, 2);
  await client.walk(success(await x.state(a)).station.targets.find(row => row.id === 'station-trash').position);
  const trash = success(await x.act(a)); assert.equal(trash.missions.active.step, 3);
  success(await x.act(a, 'station-dog', nonce)); assert.equal(success(await x.missions(a)).missions.active.step, 3);
  assert.equal(count(x.profile(a), '71000014'), 1);
});

test('same UUID in parallel returns one receipt, one item and one revision; changed body conflicts', async t => {
  const x = await fixture(t), a = x.user(); await x.arrive(a); const nonce = randomUUID();
  const results = await Promise.all(Array.from({length: 5}, () => x.act(a, 'station-trash', nonce)));
  const values = results.map(success); assert.equal(values.filter(row => row.replayed === false).length, 1);
  assert.equal(new Set(values.map(row => row.receipt.id)).size, 1);
  assert.equal(count(x.profile(a), '71000008'), 1); assert.equal(success(await x.state(a)).station.revision, 1);
  assert.equal(x.row('SELECT count(*) AS n FROM station_interaction_receipts WHERE account=?', a.account).n, 1);
  denied(await x.act(a, 'station-dog', nonce), 409, 'STATION_REQUEST_CONFLICT');
});

test('UUID namespace is account-scoped and receipts expose only the requester original act', async t => {
  const x = await fixture(t), a = x.user('独立回执甲'), b = x.user('独立回执乙'), nonce = randomUUID();
  await x.arrive(a); await x.arrive(b);
  const first = success(await x.act(a, 'station-trash', nonce)), second = success(await x.act(b, 'station-trash', nonce));
  assert.notEqual(first.receipt.id, second.receipt.id); assert.equal(second.profile.account, b.account); assert.equal(second.station.owner.account, b.account);
  assert.equal(JSON.stringify(second).includes(first.receipt.id), false);
  assert.equal(count(x.profile(a), '71000008'), 1); assert.equal(count(x.profile(b), '71000008'), 1);
  assert.equal(x.rows('SELECT account FROM station_interaction_receipts WHERE request_id=?', nonce).length, 2);
});

test('fresh interaction is rejected after real scene change; old successful retry confirms without awarding again', async t => {
  const x = await fixture(t), a = x.user(); const {client} = await x.arrive(a), nonce = randomUUID();
  const first = success(await x.act(a, 'station-trash', nonce)), from = client.packets.length;
  client.send({type: 'join', scene: 'coffee2', server: 1}); await client.wait('presence', p => p.self.scene === 'coffee2', from);
  denied(await x.act(a), 409, 'STATION_SCENE');
  const replay = success(await x.act(a, 'station-trash', nonce)); assert.equal(replay.replayed, true);
  assert.equal(replay.receipt.id, first.receipt.id); assert.equal(replay.profile.scene, 'coffee2');
  assert.equal(count(replay.profile, '71000008'), 1); assert.equal(replay.station.dailyUsed, 1);
});

test('cooldown is per actor and target, exact expiry permits a new receipt and failure cannot consume a nonce', async t => {
  const x = await fixture(t), a = x.user(); await x.arrive(a); success(await x.act(a)); const nonce = randomUUID();
  const blocked = await x.act(a, 'station-trash', nonce); denied(blocked, 429, 'STATION_COOLDOWN');
  assert.equal(x.row('SELECT count(*) AS n FROM station_interaction_receipts WHERE request_id=?', nonce).n, 0);
  x.advance(RULES.cooldownMs - 1); denied(await x.act(a, 'station-trash', nonce), 429, 'STATION_COOLDOWN');
  x.advance(1); const next = success(await x.act(a, 'station-trash', nonce)); assert.equal(next.replayed, false);
  assert.equal(count(next.profile, '71000008'), 2); assert.equal(next.station.dailyUsed, 2);
  assert.equal(next.station.targets.find(row => row.id === 'station-dog').cooldownUntil, 0);
});

test('UTC daily total of twenty is enforced and only resets at the persisted calendar boundary', async t => {
  const x = await fixture(t), a = x.user(); await x.arrive(a); const baseline = x.profile(a);
  for (let index = 0; index < RULES.maxPerDay; index++) {if (index) x.advance(RULES.cooldownMs); success(await x.act(a));}
  x.advance(RULES.cooldownMs); denied(await x.act(a), 429, 'STATION_DAILY_LIMIT');
  const current = success(await x.state(a)); assert.equal(current.station.dailyUsed, RULES.maxPerDay);
  assert.equal(count(current.profile, '71000008'), RULES.maxPerDay); assert.deepEqual(economic(current.profile), economic(baseline));
  x.advance(current.station.dayResetsAt - x.time - 1); denied(await x.act(a), 429, 'STATION_DAILY_LIMIT');
  x.advance(1); const fresh = success(await x.act(a)); assert.equal(fresh.station.dailyUsed, 1);
  assert.equal(count(fresh.profile, '71000008'), RULES.maxPerDay + 1);
});

test('full inventory rejects the act without receipt, material, cooldown or economic side effects', async t => {
  const x = await fixture(t), a = x.user(); await x.arrive(a);
  x.patch(a, p => {p.inventory.items = Array.from({length: RULES.maxItems}, () => ['彩色玻璃(碎)', '71000008', 3]);});
  const baseline = x.profile(a), nonce = randomUUID(); denied(await x.act(a, 'station-trash', nonce), 409, 'STATION_INVENTORY_FULL');
  assert.deepEqual(x.profile(a), baseline); assert.equal(success(await x.state(a)).station.dailyUsed, 0);
  assert.equal(x.row('SELECT count(*) AS n FROM station_interaction_receipts WHERE account=?', a.account).n, 0);
});

test('SQLite persist failure rolls back item, task, receipt, revision and nonce atomically; retry then works once', async t => {
  const x = await fixture(t), a = x.user(); await x.prerequisites(a); await x.accept(a); await x.arrive(a);
  const baseline = x.profile(a), missionBefore = success(await x.missions(a)).missions, nonce = randomUUID();
  x.inspect(db => db.exec(`CREATE TRIGGER station_api_forced_failure BEFORE UPDATE ON users WHEN NEW.account='${a.account}' BEGIN SELECT RAISE(ABORT,'station-api-injected-persist-failure'); END;`));
  denied(await x.act(a, 'station-trash', nonce), 500);
  assert.deepEqual(x.profile(a), baseline); assert.deepEqual(success(await x.missions(a)).missions, missionBefore);
  assert.equal(x.row('SELECT count(*) AS n FROM station_interaction_receipts WHERE account=?', a.account).n, 0);
  assert.equal(success(await x.state(a)).station.revision, 0);
  assert.equal(x.row('SELECT count(*) AS n FROM mission_receipts WHERE account=? AND event_id LIKE ?', a.account, 'station:%').n, 0);
  x.inspect(db => db.exec('DROP TRIGGER station_api_forced_failure'));
  const retried = success(await x.act(a, 'station-trash', nonce)); assert.equal(retried.replayed, false);
  assert.equal(retried.missions.active.step, 3); assert.equal(count(retried.profile, '71000008'), count(baseline, '71000008') + 1);
});

test('restart preserves receipt, cooldown, daily use and original nonce; retry cannot revive an already completed step', async t => {
  const x = await fixture(t), a = x.user(); await x.prerequisites(a); await x.accept(a); await x.arrive(a);
  const nonce = randomUUID(), first = success(await x.act(a, 'station-trash', nonce)); await x.restart();
  const state = success(await x.state(a)); assert.equal(state.station.dailyUsed, 1); assert.equal(state.station.revision, 1);
  denied(await x.act(a), 429, 'STATION_COOLDOWN');
  const replay = success(await x.act(a, 'station-trash', nonce)); assert.equal(replay.replayed, true);
  assert.equal(replay.receipt.id, first.receipt.id); assert.equal(replay.receipt.mission.changed, false);
  assert.equal(success(await x.missions(a)).missions.active.step, 3); assert.equal(count(x.profile(a), '71000008'), 1);
});

test('forged WS and mission-event packets cannot mint station materials or advance 1018', async t => {
  const x = await fixture(t), a = x.user(); await x.prerequisites(a); await x.accept(a); const {client} = await x.arrive(a);
  const from = client.packets.length;
  client.send({type: 'station-interaction', ...x.body(), material: {id: '71000008', quantity: 999}, success: true});
  await client.wait('error', p => p.code === 'packet', from);
  denied(await x.missionAct(a, {action: 'event', missionId: '1018', event: 'liveNess_101_1', success: true}), 400);
  for (const action of ['stationClean', 'stationFeed']) assert.throws(() => x.game.store.recordTrustedAction(a.account, 'specialAction', {action, receiptId: 'fake-station-receipt', success: true}), {code: 'MISSION_EVIDENCE'});
  assert.equal(success(await x.missions(a)).missions.active.step, 2); assert.equal(count(x.profile(a), '71000008'), 0);
  assert.equal(x.row('SELECT count(*) AS n FROM station_interaction_receipts').n, 0);
});

test('real two-Cookie guest-home to station join, saved movement, commit and nonce replay emit no premature WS account-profile', async t => {
  const x = await fixture(t);
  async function register(name) {
    const response = await x.request(null, '/api/register', {body: {name, password: randomUUID() + randomUUID(), captcha: x.challenge.issue(x.time)}});
    assert.equal(response.status, 201, JSON.stringify(response.body));
    const cookie = response.headers.get('set-cookie')?.split(';')[0];
    assert.ok(cookie?.startsWith('box_session='), 'real registration issues a host-only authenticated Cookie');
    return {account: response.body.profile.account, cookie};
  }
  const a = await register('移动回执甲'), b = await register('移动回执乙');
  assert.notEqual(a.cookie, b.cookie);
  const friend = success(await x.request(a, '/api/friends/request', {body: {target: b.account}}));
  success(await x.request(b, '/api/friends/respond', {body: {requestId: friend.request.id, decision: 'accept'}}));
  const actor = await x.connect(a), peer = await x.connect(b);
  async function join(client, who, scene, owner = '') {
    const from = client.packets.length;
    client.send({type: 'join', scene, server: 1, ...(owner ? {owner} : {})});
    const packet = await client.wait('presence', p => p.self.account === who.account && p.self.scene === scene && p.self.owner === owner, from);
    assert.equal(packet.self.server, 1);
    return packet;
  }
  await join(peer, b, 'home', b.account);
  await join(actor, a, 'home', b.account);
  const oldHome = success(await x.request(a, '/api/session')).profile;
  assert.equal(oldHome.scene, 'home');assert.equal(oldHome.visitOwner, b.account);

  const priorTransition = actor.packets.length;
  await join(actor, a, '1');
  await join(peer, b, '1');
  const station = success(await x.state(a));
  assert.equal(station.profile.scene, '1');assert.equal(station.profile.visitOwner, '');
  assert.equal(station.station.owner.account, a.account);
  const target = station.station.targets.find(row => row.id === 'station-trash');
  assert.equal(target.unavailableReason, 'distance');
  denied(await x.act(a), 409, 'STATION_DISTANCE');
  await actor.walk(target.position);
  const arrival = actor.packets.findLast(p => p.type === 'movement-saved');
  assert.equal(arrival.account, a.account);assert.equal(arrival.scene, '1');assert.equal(arrival.server, 1);assert.equal(arrival.owner, '');
  assert.deepEqual({x: arrival.x, y: arrival.y}, target.position);
  await actor.barrier();
  assert.equal(actor.packets.slice(priorTransition).some(p => p.type === 'account-profile'), false,
    'join and movement confirmations do not rewrite the API client\'s old home snapshot');
  assert.equal(oldHome.scene, 'home');assert.equal(oldHome.visitOwner, b.account);

  const before = success(await x.state(a)).profile, peerBefore = success(await x.request(b, '/api/session')).profile;
  const nonce = randomUUID(), start = actor.packets.length, peerStart = peer.packets.length;
  const committed = success(await x.act(a, 'station-trash', nonce));
  assert.equal(committed.replayed, false);assert.equal(committed.changed, false);
  assert.equal(committed.profile.account, a.account);assert.equal(committed.profile.scene, '1');assert.equal(committed.profile.visitOwner, '');
  assert.equal(committed.receipt.requestId, nonce);assert.equal(committed.receipt.material.id, '71000008');
  assert.equal(count(committed.profile, '71000008'), count(before, '71000008') + 1);
  assert.deepEqual(economic(committed.profile), economic(before));
  await actor.barrier();await peer.barrier();
  assert.equal(actor.packets.slice(start).some(p => p.type === 'account-profile'), false,
    'station commit must not schedule a generic private profile before or after its HTTP receipt');
  assert.equal(peer.packets.slice(peerStart).some(p => p.type === 'account-profile'), false);
  assert.deepEqual(x.profile(b), peerBefore);
  assert.equal(x.row('SELECT count(*) AS n FROM station_interaction_receipts WHERE account=? AND request_id=?', a.account, nonce).n, 1);

  const replayStart = actor.packets.length, replay = success(await x.act(a, 'station-trash', nonce));
  assert.equal(replay.replayed, true);assert.equal(replay.changed, false);
  assert.equal(replay.receipt.id, committed.receipt.id);assert.equal(replay.profile.revision, committed.profile.revision);
  assert.equal(count(replay.profile, '71000008'), 1);assert.equal(replay.station.dailyUsed, 1);assert.equal(replay.station.revision, 1);
  await actor.barrier();
  assert.equal(actor.packets.slice(replayStart).some(p => p.type === 'account-profile'), false,
    'confirming the same nonce also leaves receipt adoption under the HTTP caller\'s ownership');
  assert.equal(x.row('SELECT count(*) AS n FROM station_interaction_receipts WHERE account=?', a.account).n, 1);

  // The next genuine forced position save reads the committed inventory. No
  // suppressed profile event may cause an old connection copy to lose the item.
  await actor.walk({x: target.position.x + 10, y: target.position.y});
  const saved = success(await x.request(a, '/api/session')).profile;
  assert.equal(saved.x, target.position.x + 10);assert.equal(count(saved, '71000008'), 1);
  assert.ok(saved.revision > committed.profile.revision);

  // Positive control: only this private station mutation opts out. Ordinary
  // profile writes still notify the actor and publish public appearance to peers.
  const normalStart = actor.packets.length, normalPeerStart = peer.packets.length;
  const normal = success(await x.request(a, '/api/profile', {method: 'PATCH', body: {sound: false}}));
  const privateProfile = await actor.wait('account-profile', p => p.profile.account === a.account && p.profile.sound === false && p.profile.revision >= normal.profile.revision, normalStart);
  assert.equal(count(privateProfile.profile, '71000008'), 1);
  const publicProfile = await peer.wait('profile', p => p.player.account === a.account, normalPeerStart);
  assert.equal(Object.hasOwn(publicProfile.player, 'inventory'), false);
  assert.equal(Object.hasOwn(publicProfile.player, 'coins'), false);
  assert.equal(peer.packets.slice(normalPeerStart).some(p => p.type === 'account-profile'), false);
});

test('湿地漂流瓶：走近后按原物品表发放四种材料，跨地图重放不增发，也不冒领车站任务',async t=>{
  const x=await fixture(t),a=x.user(),b=x.user('湿地另一盒');
  await x.prerequisites(a);await x.accept(a);
  const version='local-wetland-bottle-v1',payload=action=>({targetId:'wetland-'+action,action,version,requestId:randomUUID()});
  const act=body=>x.request(a,PATH,{body}),prayer=payload('pray');
  denied(await act(prayer),409,'STATION_SCENE');
  const missions=success(await x.missions(a)).missions;
  const start={server:1,visitOwner:'',scene:'7',x:737,y:365};
  x.place(a,start);
  const first=success(await x.state(a)),rules=first.station.rules;
  assert.equal(rules.version,version);assert.equal(rules.scene,'7');
  const expected=[['pray','祈祷','71000018','初级粘人胶'],['study','研究','71000020','幽幽伞'],['ask','提问','71000021','粘粘液'],['bless','祝福','71000022','小菇灯笼']];
  assert.deepEqual(first.station.targets.map(t=>[t.action,t.actionLabel,t.material.id,t.material.name]),expected);
  assert.ok(first.station.targets.every(t=>t.unavailableReason==='distance'));
  denied(await act(prayer),409,'STATION_DISTANCE');
  const client=await x.connect(a);await client.move(812,365);
  denied(await act({...prayer,materialId:'71000014'}),400,'UNKNOWN_FIELD');
  denied(await act({...prayer,action:'study'}),400,'STATION_ACTION');
  denied(await x.act(a),409,'STATION_SCENE');
  for(const [action,,id,name] of expected){
    const body=action==='pray'?prayer:payload(action);
    const data=success(await act(body));
    assert.equal(data.changed,false);assert.equal(data.replayed,false);assert.equal(data.receipt.mission.changed,false);
    assert.deepEqual(data.receipt.material,{id,name,quantity:1});
    assert.equal(count(data.profile,id),count(first.profile,id)+1);
    assert.deepEqual(economic(data.profile),economic(first.profile));
    assert.equal(success(await act(body)).replayed,true);
    denied(await act(payload(action)),429,'STATION_COOLDOWN');
  }
  assert.equal(success(await x.state(a)).station.dailyUsed,4);
  assert.equal(success(await x.state(b)).station.dailyUsed,0);
  assert.deepEqual(success(await x.missions(a)).missions.active,missions.active);
  assert.equal(x.row('SELECT COUNT(*) AS n FROM station_interaction_receipts').n,0);
  await x.restart();
  x.place(a,{...start,scene:'1',x:630,y:295});
  const replay=success(await act(prayer));
  assert.equal(replay.replayed,true);assert.equal(replay.station.rules.scene,'1');assert.equal(replay.station.dailyUsed,4);
  denied(await x.act(a,'station-trash',prayer.requestId),409,'STATION_REQUEST_CONFLICT');
  const trash=success(await x.act(a));assert.equal(trash.station.dailyUsed,5);assert.equal(trash.receipt.mission.changed,true);
  x.place(a,{...start,x:812});
  denied(await act({...payload('ask'),requestId:trash.receipt.requestId}),409,'STATION_REQUEST_CONFLICT');
  for(let i=5;i<20;i++){x.advance(60000);success(await act(payload('pray')));}
  x.advance(60000);denied(await act(payload('pray')),429,'STATION_DAILY_LIMIT');
  x.advance(86400000);assert.equal(success(await act(payload('study'))).station.dailyUsed,1);
});

test('中央车站：七个附加动作都有自己的材料和回执，不能代做 1018，也不能借别的物件结算',async t=>{
  const x=await fixture(t),a=x.user(),b=x.user('同站伙伴');
  await x.prerequisites(a);await x.accept(a);
  const original=success(await x.missions(a)).missions.active;
  const expected=[
    ['trash','repair','71000017','丫丫棍'],['trash','clean','71000013','粗糙糯米'],
    ['trash','inspect','71000016','残缺蜘蛛脚'],['trash','draw','71000019','劣等香味菇'],
    ['dog','tease','71000012','劣等药材'],['dog','ask','71000021','粘粘液'],['dog','draw','71000019','劣等香味菇']
  ];
  const first=success(await x.state(a)),act=body=>x.request(a,PATH,{body});
  const options=first.station.targets.flatMap(row=>row.choices);
  assert.deepEqual(options.map(o=>[o.id,o.action,o.material.id,o.material.name]),
    expected.map(([key,verb,id,name])=>['station-'+key+'-'+verb,verb,id,name]));
  const repair={...x.body(),targetId:'station-trash-repair',action:'repair'};
  denied(await act(repair),409,'STATION_DISTANCE');
  denied(await act({...repair,action:'clean'}),400,'STATION_ACTION');
  denied(await act({...repair,targetId:'station-dog-repair'}),400,'STATION_ACTION');
  for(const [key,verb,id,name] of expected){
    const targetId='station-'+key+'-'+verb;
    const pos=first.station.targets.find(v=>v.id==='station-'+key).position;
    x.place(a,pos);
    const body=verb==='repair'?repair:{...x.body(),targetId,action:verb};
    const before=count(x.profile(a),id);
    const results=await Promise.all([act(body),act(body)]);
    const pair=results.map(r=>success(r));
    assert.deepEqual(pair.map(r=>r.replayed).sort(),[false,true]);
    for(const result of pair){
      assert.equal(result.changed,false);assert.equal(result.receipt.mission.changed,false);
      assert.equal(result.receipt.targetId,targetId);
      assert.deepEqual(result.receipt.material,{id,name,quantity:1});
      assert.equal(count(result.profile,id),before+1);
      assert.deepEqual(economic(result.profile),economic(first.profile));
    }
    denied(await act({...body,requestId:randomUUID()}),429,'STATION_COOLDOWN');
  }
  assert.deepEqual(success(await x.missions(a)).missions.active,original);
  assert.equal(x.row('SELECT COUNT(*) AS n FROM station_interaction_receipts').n,0);
  assert.equal(success(await x.state(a)).station.dailyUsed,7);
  assert.equal(success(await x.state(b)).station.dailyUsed,0);
  await x.restart();
  x.place(a,{scene:'7',x:812,y:365});
  assert.equal(success(await act(repair)).replayed,true);
  denied(await act({...repair,requestId:randomUUID()}),409,'STATION_SCENE');
  denied(await act({targetId:'wetland-ask',action:'ask',requestId:repair.requestId,version:'local-wetland-bottle-v1'}),409,'STATION_REQUEST_CONFLICT');
  assert.equal(success(await x.state(a)).station.dailyUsed,7);
  x.place(a,{scene:'1',x:630,y:295});
  denied(await x.act(a,'station-trash',repair.requestId),409,'STATION_REQUEST_CONFLICT');
  const search=success(await x.act(a));
  assert.equal(search.receipt.mission.changed,true);assert.equal(search.station.dailyUsed,8);
  x.advance(60000);assert.equal(success(await act({...repair,requestId:randomUUID()})).station.dailyUsed,9);
});

test('车站采集的材料可实际打造黑墨水，再次读取或重放采集不补回消耗',async t=>{
  const x=await fixture(t),a=x.user();
  const body={...x.body(),targetId:'station-trash-repair',action:'repair'};
  const start=x.profile(a).coins;
  for(let round=0;round<3;round++){
    x.place(a,{x:630,y:295});if(round<2)success(await x.act(a));
    if(round<2)success(await x.request(a,PATH,{body:round?{...body,requestId:randomUUID()}:body}));
    x.place(a,{x:765,y:345});success(await x.act(a,'station-dog'));
    x.advance(60000);
  }
  const recipeId='10276';
  assert.ok(success(await x.request(a,'/api/craft')).craft.recipes.find(r=>r.id===recipeId).canCraft);
  const made=success(await x.request(a,'/api/craft/make',{body:{recipeId,requestId:randomUUID()}}));
  assert.equal(made.profile.coins,start-100);assert.ok(made.profile.inventory.caps.some(r=>r[0]===recipeId));
  const retry=success(await x.request(a,PATH,{body}));assert.equal(retry.replayed,true);
  for(const id of ['71000008','71000014','71000017'])assert.equal(count(retry.profile,id),0);
});

// The action to product pairs come from itemList.xml:48–62, not from
// seed inventory. Scene and distance must still be checked for every POST.
test('各地物件只结算自己的动作和材料，跨场景重试不重复给材料或冒充车站任务',async t=>{
  const x=await fixture(t),a=x.user(),b=x.user('同行盒子');
  await x.prerequisites(a);await x.accept(a);
  const task=success(await x.missions(a)).missions.active,start=x.profile(a);
  const expected=[
    ['5','village-balloons-admire','71000009','初级白水晶'],
    ['5','village-house-clean','71000013','粗糙糯米'],
    ['6','desert-cactus-pick','71000015','嫩树叶'],
    ['6','desert-cactus-trim','71000011','三叶草'],
    ['6','desert-pyramid-study','71000020','幽幽伞'],
    ['7','wetland-flower-pick','71000015','嫩树叶'],
    ['7','wetland-flower-trim','71000011','三叶草'],
    ['10','dream-coin-inspect','71000016','残缺蜘蛛脚'],
    ['ballRoom','dance-coral-admire','71000009','初级白水晶'],
    ['book','library-table-search','71000008','彩色玻璃(碎)'],
    ['treeHouse','tree-books-inspect','71000016','残缺蜘蛛脚'],
    ['peanutplanet','planet-rover-repair','71000017','丫丫棍'],
    ['gamehall','arcade-moon-bless','71000022','小菇灯笼'],
    ['gamehall','arcade-hoop-entertain','71000010','初级黑水晶'],
    ['stonehenge','island-dodo-tease','71000012','劣等药材'],
    ['nongshe','cottage-lamp-bless','71000022','小菇灯笼']
  ];
  let used=0,first;
  for(const [scene,targetId,id,name] of expected){
    x.place(a,{scene,x:2,y:2});
    const {station}=success(await x.state(a));
    const target=station.finds.find(r=>r.id===targetId);
    assert.equal(station.rules.scene,scene);assert.ok(target,targetId);
    assert.equal(target.unavailableReason,'distance');
    const action=targetId.split('-').at(-1);
    const body={version:station.rules.version,targetId,action,requestId:randomUUID()};
    first??=body;
    const post=(patch={})=>x.request(a,PATH,{body:{...body,...patch}});
    denied(await post(),409,'STATION_DISTANCE');
    denied(await post({action:'tickle'}),400,'STATION_ACTION');
    denied(await post({materialId:'71000012'}),400,'UNKNOWN_FIELD');
    if(action==='entertain')denied(await post({score:3}),400,'UNKNOWN_FIELD');
    x.place(a,{scene:'1',...target.position});
    denied(await post(),409,'STATION_SCENE');
    x.place(a,{scene,...target.position});
    const before=count(x.profile(a),id);
    const results=(await Promise.all([post(),post()])).map(success);
    assert.deepEqual(results.map(r=>r.replayed).sort(),[false,true]);
    used++;
    for(const r of results){
      assert.equal(r.station.dailyUsed,used);
      assert.equal(r.changed,false);
      assert.equal(r.receipt.mission.changed,false);
      assert.deepEqual(r.receipt.material,{id,name,quantity:1});
      assert.equal(count(r.profile,id),before+1);
      assert.deepEqual(economic(r.profile),economic(start));
    }
    denied(await post({requestId:randomUUID()}),429,'STATION_COOLDOWN');
  }
  assert.deepEqual(success(await x.missions(a)).missions.active,task);
  assert.equal(success(await x.state(b)).station.dailyUsed,0);
  await x.restart();
  const again=success(await x.request(a,PATH,{body:first}));
  assert.equal(again.station.dailyUsed,expected.length);assert.equal(again.replayed,true);
  x.place(a,{scene:'1',x:630,y:295});
  denied(await x.act(a,'station-trash',first.requestId),409,'STATION_REQUEST_CONFLICT');
  assert.equal(success(await x.act(a)).station.dailyUsed,expected.length+1);
});

test('不预填材料：用实物采集逐一凑齐五种配方，打造后扣除正确材料，换日不影响成品',async t=>{
  const x=await fixture(t);
  const sources={
    '71000008':['book','library-table-search'],'71000014':['1','station-dog'],
    '71000017':['peanutplanet','planet-rover-repair'],'71000011':['7','wetland-flower-trim'],
    '71000013':['5','village-house-clean'],'71000015':['6','desert-cactus-pick'],
    '71000009':['ballRoom','dance-coral-admire']
  };
  const {CRAFT_RECIPES}=await import('../server/craft-catalog.mjs');
  assert.equal(CRAFT_RECIPES.length,5);
  for(const recipe of CRAFT_RECIPES){
    const a=x.user('工匠'+recipe.name),before=x.profile(a);
    let first;
    for(const {id,quantity} of recipe.materials){
      assert.equal(count(before,id),0);
      const [scene,targetId]=sources[id];
      x.place(a,{scene});const s=success(await x.state(a)).station;
      const target=[...s.targets,...(s.finds||[])].find(row=>row.id===targetId);
      assert.equal(target.material.id,id);
      x.place(a,target.position);
      for(let i=0;i<quantity;i++){
        const body={version:s.rules.version,targetId,action:target.action,requestId:randomUUID()};
        first??=body;
        assert.equal(count(success(await x.request(a,PATH,{body})).profile,id),i+1);
        x.advance(60000);
      }
    }
    assert.ok(success(await x.request(a,'/api/craft')).craft.recipes.find(r=>r.id===recipe.id).canCraft);
    const body={recipeId:recipe.id,requestId:randomUUID()};
    const made=success(await x.request(a,'/api/craft/make',{body}));
    assert.equal(made.profile.coins,before.coins-recipe.coins);
    x.advance(86400000);
    const retry=success(await x.request(a,PATH,{body:first}));
    assert.equal(retry.station.dailyUsed,0);assert.equal(retry.replayed,true);
    assert.equal(retry.profile.inventory.caps.filter(r=>r[0]===recipe.id).length,1);
    for(const {id} of recipe.materials)assert.equal(count(retry.profile,id),0);
  }
});
