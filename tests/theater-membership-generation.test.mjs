import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {randomBytes, randomUUID} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {mkdirSync, mkdtempSync, rmSync} from 'node:fs';
import {resolve, join, sep} from 'node:path';
import {createStore} from '../server/store.mjs';
import {fixtureChallenge} from './helpers/fixture-challenge.mjs';
import {createApi} from '../server/api.mjs';
import {CITIZEN_LEVEL_XP, MISSIONS, citizenState} from '../server/mission-catalog.mjs';
import {THEATER_PARTICIPATION_POLICY as POLICY} from '../server/theater-participation-policy.mjs';

const TASK = MISSIONS.find(row => row.id === '1002');
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
const typedReceipt = /^theater-participation:[a-f0-9-]{36}$/;
const success = response => {
  assert.equal(response.status, 200, JSON.stringify(response.body));
  return response.body;
};
const changed = response => {
  assert.equal(response.status, 409, JSON.stringify(response.body));
  assert.equal(response.body.code, 'THEATER_MEMBERSHIP_CHANGED');
};
const assets = profile => ({coins: profile.coins, bankCoins: profile.bankCoins,
  citizen: profile.citizen, inventory: profile.inventory, outfit: profile.outfit});
const mineId = room => {
  assert.equal(room.timelineVersion, 4);
  assert.match(room.mine?.membershipId ?? '', uuid);
  return room.mine.membershipId;
};

// Each case has its own disk DB and real createApi HTTP listener. Registration
// hashes a generated password and supplies actual, separate Cookie sessions;
// no password/hash/Cookie is printed or included in snapshots. Only LV2 and
// claimed 1001 are seeded prerequisites; 1002 and all theater evidence use the
// real HTTP/business paths. The controlled clock creates no evidence rows.
async function fixture(t) {
  const root = resolve('work/test-databases');
  mkdirSync(root, {recursive: true});
  const directory = mkdtempSync(join(root, 'theater-membership-http-'));
  const filename = join(directory, 'world.sqlite');
  let time = Date.UTC(2026, 9, 9, 12), serial = 6790000, store, api;
  const challenge = fixtureChallenge();
  function reopen() {
    store?.close();
    store = createStore({filename, now: () => time, accountNumber: () => String(++serial)});
    api = createApi({store, now: () => time, rateLimits: false, captchaVerifier: challenge});
  }
  reopen();
  const server = createServer((req, res) => api(req, res).then(handled => {
    if (!handled) {res.writeHead(404); res.end('{}');}
  }));
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const origin = 'http://127.0.0.1:' + server.address().port;
  t.after(async () => {
    await new Promise(done => server.close(done));
    challenge.close();
    store.close();
    const target = resolve(directory);
    assert.ok(target.startsWith(root + sep));
    rmSync(target, {recursive: true, force: true});
  });
  async function request(who, path, {body} = {}) {
    const response = await fetch(origin + path, {method: body === undefined ? 'GET' : 'POST',
      headers: {...(who ? {Cookie: who.cookie} : {}),
        ...(body === undefined ? {} : {Origin: origin, 'Content-Type': 'application/json'})},
      body: body === undefined ? undefined : JSON.stringify(body)});
    return {status: response.status, body: await response.json()};
  }
  async function user(name) {
    const response = await fetch(origin + '/api/register', {method: 'POST',
      headers: {Origin: origin, 'Content-Type': 'application/json'},
      body: JSON.stringify({name, captcha: challenge.issue(time), password: 'Qa-' + randomBytes(24).toString('hex')})});
    const body = await response.json();
    assert.equal(response.status, 201, body.code || 'registration failed');
    const cookie = response.headers.get('set-cookie')?.split(';')[0];
    assert.ok(cookie);
    return {account: body.profile.account, cookie};
  }
  function inspect(fn) {const db = new DatabaseSync(filename); try {return fn(db);} finally {db.close();}}
  const row = (sql, ...args) => inspect(db => db.prepare(sql).get(...args));
  const rows = (sql, ...args) => inspect(db => db.prepare(sql).all(...args));
  const action = (who, body) => request(who, '/api/theater/action', {body});
  const state = who => request(who, '/api/theater');
  const joinRole = (who, roleId = '10223') => action(who, {action: 'roomJoin', storyId: 'red-riding-hood', roleId});
  const leaveBody = (room, intent = 'cleanup') => ({action: 'roomLeave', roomId: room.id, intent, membershipId: mineId(room)});
  const profile = who => store.getProfile(who.account);
  const member = (who, room) => row('SELECT * FROM theater_room_members WHERE room_id=? AND account=?', room.id, who.account);
  const participation = (who, room) => row('SELECT * FROM theater_room_participations WHERE room_id=? AND account=?', room.id, who.account);
  const missionData = who => JSON.parse(row('SELECT data FROM mission_progress WHERE account=?', who.account).data);
  function snapshot() {
    return JSON.stringify(inspect(db => [
      ['users', db.prepare('SELECT account,profile,created_at,updated_at FROM users ORDER BY account').all()],
      ...['mission_progress', 'mission_receipts', 'theater_rooms', 'theater_room_members', 'theater_room_participations']
        .map(table => [table, db.prepare('SELECT * FROM ' + table + ' ORDER BY rowid').all()]),
    ]));
  }
  function yard(who, owner = who.account) {
    store.savePosition(who.account, {scene: 'home', server: 1, visitOwner: owner, x: 790, y: 425, direction: 5});
  }
  async function cast() {
    const a = await user('代际审计甲'), b = await user('代际审计乙');
    const friendship = success(await request(a, '/api/friends/request', {body: {target: b.account}}));
    success(await request(b, '/api/friends/respond', {body: {requestId: friendship.request.id, decision: 'accept'}}));
    yard(a); yard(b, a.account);
    const roomA = success(await joinRole(a)).theater.room;
    const roomB = success(await joinRole(b, '10220')).theater.room;
    assert.equal(roomB.id, roomA.id);
    assert.equal(roomB.owner.account, a.account);
    assert.equal(roomB.actors.length, 2);
    return {a, b, roomA, roomB};
  }
  async function readyMission(who) {
    inspect(db => {
      const saved = JSON.parse(db.prepare('SELECT profile FROM users WHERE account=?').get(who.account).profile);
      saved.citizen = citizenState({xp: CITIZEN_LEVEL_XP[1]});
      db.prepare('UPDATE users SET profile=?,updated_at=? WHERE account=?').run(JSON.stringify(saved), time, who.account);
      const progress = {version: 1, activeId: null, step: 0, dialogueIndex: 0, points: {}, claimed: ['1001'],
        acceptedAt: null, readyAt: null, tutorial: {moved: true, changedScene: true, acknowledged: true}};
      db.prepare('INSERT INTO mission_progress VALUES(?,?,?) ON CONFLICT(account) DO UPDATE SET data=excluded.data,updated_at=excluded.updated_at')
        .run(who.account, JSON.stringify(progress), time);
    });
    success(await request(who, '/api/missions/action', {body: {action: 'accept', missionId: '1002'}}));
    for (let index = 0; index < TASK.steps[0].dialogues.length; index++)
      success(await request(who, '/api/missions/action', {body: {action: 'dialogue', missionId: '1002', step: 1, dialogueIndex: index}}));
    assert.equal(missionData(who).step, 1);
  }
  async function start(who, room) {
    return success(await action(who, {action: 'roomStart', roomId: room.id})).theater.room;
  }
  async function heartbeatUntil(actors, end) {
    while (time < end) {
      time += Math.min(20000, end - time);
      for (const who of actors) success(await state(who));
    }
  }
  return {get store() {return store;}, get time() {return time;}, user, request, action, state, joinRole,
    leaveBody, profile, member, participation, missionData, snapshot, yard, cast, readyMission, start,
    heartbeatUntil, row, rows, inspect, reopen, advance: ms => time += ms};
}

test('v4 membership is private to its Cookie actor, active same-role replay and reopen retain the generation', async t => {
  const x = await fixture(t), {a, b, roomA, roomB} = await x.cast();
  const aId = mineId(roomA), bId = mineId(roomB);
  assert.notEqual(aId, bId);
  for (const [who, ownId, otherId] of [[a, aId, bId], [b, bId, aId]]) {
    const response = success(await x.state(who));
    assert.equal(mineId(response.theater.room), ownId);
    assert.equal(response.theater.room.mine.account, who.account);
    assert.equal(JSON.stringify(response).includes(otherId), false);
    for (const actor of response.theater.room.actors) {
      assert.equal(Object.hasOwn(actor, 'membershipId'), false);
      assert.equal(Object.hasOwn(actor, 'membership_id'), false);
    }
  }
  const replay = success(await x.joinRole(a));
  assert.equal(replay.replayed, true);
  assert.equal(mineId(replay.theater.room), aId);
  assert.equal(x.member(a, roomA).membership_id, aId);
  x.reopen();
  assert.equal(mineId(success(await x.state(a)).theater.room), aId);
  assert.equal(mineId(success(await x.state(b)).theater.room), bId);
  success(await x.action(a, x.leaveBody(roomA)));
  const formerActor = success(await x.state(a));
  assert.equal(formerActor.theater.room.mine, null);
  assert.equal(JSON.stringify(formerActor).includes(bId), false);
});

for (const intent of ['cleanup', 'exit']) test('stale ' + intent + ' cannot release or settle a different-role rejoin in the same live room', async t => {
  const x = await fixture(t), {a, b, roomA} = await x.cast();
  await x.readyMission(a);
  const oldBody = x.leaveBody(roomA, intent), oldId = oldBody.membershipId;
  success(await x.action(a, oldBody));
  x.advance(1);
  const rejoined = success(await x.joinRole(a, '10219')).theater.room;
  assert.equal(rejoined.id, roomA.id);
  assert.notEqual(mineId(rejoined), oldId);
  assert.equal(rejoined.mine.roleId, '10219');
  const started = await x.start(b, rejoined);
  x.advance(POLICY.minimumMs);
  const before = x.snapshot();
  changed(await x.action(a, oldBody));
  assert.equal(x.snapshot(), before);
  assert.equal(x.member(a, rejoined).left_at, null);
  assert.equal(x.member(a, rejoined).membership_id, rejoined.mine.membershipId);
  assert.equal(x.participation(a, started).receipt_id, null);
  assert.equal(x.missionData(a).step, 1);
  const valid = success(await x.action(a, x.leaveBody(rejoined, intent)));
  if (intent === 'exit') {
    assert.match(valid.participationReceipt.id, typedReceipt);
    assert.equal(x.missionData(a).step, 2);
  } else {
    assert.equal(valid.participationReceipt, undefined);
    assert.equal(x.missionData(a).step, 1);
  }
});

test('same-role rejoin creates a new generation and rejects the previously completed leave body', async t => {
  const x = await fixture(t), {a, roomA} = await x.cast();
  const oldBody = x.leaveBody(roomA);
  success(await x.action(a, oldBody));
  x.advance(1);
  const rejoined = success(await x.joinRole(a, roomA.mine.roleId)).theater.room;
  assert.equal(rejoined.id, roomA.id);
  assert.equal(rejoined.mine.roleId, roomA.mine.roleId);
  assert.notEqual(mineId(rejoined), oldBody.membershipId);
  const before = x.snapshot();
  changed(await x.action(a, oldBody));
  assert.equal(x.snapshot(), before);
  assert.equal(mineId(success(await x.state(a)).theater.room), rejoined.mine.membershipId);
});

test('a successful explicit exit remains idempotent for its generation through parallel retries and reopen', async t => {
  const x = await fixture(t), {a, b, roomA} = await x.cast();
  await x.readyMission(a);
  const beforeAssets = assets(x.profile(a));
  await x.start(b, roomA);
  x.advance(POLICY.minimumMs);
  const body = x.leaveBody(roomA, 'exit');
  const first = success(await x.action(a, body));
  assert.match(first.participationReceipt.id, typedReceipt);
  const committed = x.snapshot(), generation = x.member(a, roomA).membership_id;
  const replies = await Promise.all(Array.from({length: 3}, () => x.action(a, body)));
  for (const reply of replies) assert.equal(success(reply).replayed, true);
  assert.equal(x.snapshot(), committed);
  assert.equal(x.rows('SELECT * FROM mission_receipts WHERE account=?', a.account).length, 1);
  assert.equal(x.missionData(a).step, 2);
  assert.deepEqual(assets(x.profile(a)), beforeAssets);
  x.reopen();
  assert.equal(success(await x.action(a, body)).replayed, true);
  assert.equal(x.member(a, roomA).membership_id, generation);
  assert.equal(x.snapshot(), committed);
});

test('missing, random and another actor generation at endsAt reject before cue advance, completion or mission settlement', async t => {
  const x = await fixture(t), {a, b, roomA, roomB} = await x.cast();
  await x.readyMission(a); await x.readyMission(b);
  const started = await x.start(a, roomA);
  await x.heartbeatUntil([a, b], started.endsAt - 1);
  x.advance(1);
  const before = x.snapshot();
  for (const fields of [{}, {membershipId: randomUUID()}, {membershipId: mineId(roomB)}]) {
    changed(await x.action(a, {action: 'roomLeave', roomId: started.id, intent: 'exit', ...fields}));
    assert.equal(x.snapshot(), before);
  }
  assert.equal(x.row('SELECT phase FROM theater_rooms WHERE id=?', started.id).phase, 'performing');
  assert.equal(x.participation(a, started).receipt_id, null);
  assert.equal(x.participation(b, started).receipt_id, null);
  assert.equal(x.missionData(a).step, 1); assert.equal(x.missionData(b).step, 1);
  // A subsequent authorized read may legitimately settle the shared clock.
  assert.equal(success(await x.state(a)).theater.room.phase, 'completed');
  assert.match(x.participation(a, started).receipt_id, typedReceipt);
  assert.match(x.participation(b, started).receipt_id, typedReceipt);
});

test('a wrong generation at lease expiry rejects before sweeping either actor or cancelling the shared room', async t => {
  const x = await fixture(t), {a, b, roomA, roomB} = await x.cast();
  x.advance(60000);
  const before = x.snapshot();
  for (const fields of [{}, {membershipId: mineId(roomB)}]) {
    changed(await x.action(a, {action: 'roomLeave', roomId: roomA.id, intent: 'cleanup', ...fields}));
    assert.equal(x.snapshot(), before);
  }
  assert.equal(x.member(a, roomA).left_at, null);
  assert.equal(x.member(b, roomB).left_at, null);
  assert.equal(x.row('SELECT phase FROM theater_rooms WHERE id=?', roomA.id).phase, 'lobby');
  success(await x.action(a, x.leaveBody(roomA)));
  assert.notEqual(x.member(a, roomA).left_at, null);
  assert.notEqual(x.member(b, roomB).left_at, null);
  assert.equal(x.row('SELECT phase FROM theater_rooms WHERE id=?', roomA.id).phase, 'cancelled');
});

test('another Cookie without a member in the target room receives 404 even with a copied private generation', async t => {
  const x = await fixture(t), a = await x.user('院主审计甲'), b = await x.user('院主审计乙');
  x.yard(a); x.yard(b);
  const roomA = success(await x.joinRole(a)).theater.room;
  const roomB = success(await x.joinRole(b, '10220')).theater.room;
  const before = x.snapshot();
  for (const [actor, target] of [[b, roomA], [a, roomB]]) {
    const response = await x.action(actor, x.leaveBody(target, 'exit'));
    assert.equal(response.status, 404);
    assert.equal(response.body.code, 'THEATER_ROOM_NOT_FOUND');
    assert.equal(JSON.stringify(response.body).includes(mineId(target)), false);
    assert.equal(x.snapshot(), before);
  }
});

test('profile persist failure rolls back typed receipt, mission change and release while preserving the same membership for retry', async t => {
  const x = await fixture(t), {a, b, roomA} = await x.cast();
  await x.readyMission(a);
  await x.start(b, roomA); x.advance(POLICY.minimumMs);
  const body = x.leaveBody(roomA, 'exit'), before = x.snapshot(), member = x.member(a, roomA);
  assert.match(a.account, /^[1-9]\d{6}$/);
  x.inspect(db => db.exec(`CREATE TRIGGER membership_generation_injected_failure BEFORE UPDATE ON users WHEN NEW.account='${a.account}' BEGIN SELECT RAISE(ABORT,'membership-generation-injected-persist-failure'); END;`));
  const failed = await x.action(a, body);
  assert.equal(failed.status, 500);
  assert.equal(x.snapshot(), before);
  assert.deepEqual(x.member(a, roomA), member);
  assert.equal(x.member(a, roomA).membership_id, body.membershipId);
  assert.equal(x.participation(a, roomA).receipt_id, null);
  assert.equal(x.missionData(a).step, 1);
  x.inspect(db => db.exec('DROP TRIGGER membership_generation_injected_failure'));
  const retry = success(await x.action(a, body));
  assert.match(retry.participationReceipt.id, typedReceipt);
  assert.equal(x.member(a, roomA).membership_id, body.membershipId);
  assert.notEqual(x.member(a, roomA).left_at, null);
  assert.equal(x.missionData(a).step, 2);
  assert.equal(x.rows('SELECT * FROM mission_receipts WHERE account=?', a.account).length, 1);
});
