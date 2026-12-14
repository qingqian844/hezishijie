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
const receiptPattern = /^theater-participation:[a-f0-9-]{36}$/;
const success = response => {assert.equal(response.status, 200, JSON.stringify(response.body)); return response.body;};
const assetState = profile => ({coins: profile.coins, bankCoins: profile.bankCoins,
  citizen: profile.citizen, inventory: profile.inventory, outfit: profile.outfit});

// Actual createStore + createApi, real scrypt HTTP registration and Cookie
// sessions, and an independent on-disk database per case. Only LV2 and already
// claimed 1001 are prerequisites. 1002 acceptance/dialogue and all theater
// rooms, cast, starts, receipts, settlements and claims use real business code.
// The injected clock avoids wall-clock waits; it does not supply any evidence.
async function fixture(t) {
  const root = resolve('work/test-databases');
  mkdirSync(root, {recursive: true});
  const directory = mkdtempSync(join(root, 'theater-participation-http-'));
  const filename = join(directory, 'world.sqlite');
  let time = Date.UTC(2026, 9, 9, 9), serial = 6700000, store, api;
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
  async function request(who, path, {body, method = body === undefined ? 'GET' : 'POST', headers = {}} = {}) {
    const response = await fetch(origin + path, {method,
      headers: {...(who ? {Cookie: who.cookie} : {}),
        ...(!['GET', 'HEAD'].includes(method) ? {Origin: origin, 'Content-Type': 'application/json'} : {}), ...headers},
      body: body === undefined ? undefined : JSON.stringify(body)});
    return {status: response.status, body: await response.json()};
  }
  async function user(name = '演出参与测试') {
    // Password/session tokens never enter assertion messages, logs or fixtures.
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
  const profile = who => store.getProfile(who.account);
  function yard(who, owner = who.account, serverId = 1, scene = 'home') {
    // The authenticated WS position handler uses this same server-owned store
    // method. No client fields or SQL profile edits place theater evidence.
    store.savePosition(who.account, {scene, server: serverId, visitOwner: owner, x: 790, y: 425, direction: 5});
  }
  function prerequisite(who) {
    inspect(db => {
      const saved = JSON.parse(db.prepare('SELECT profile FROM users WHERE account=?').get(who.account).profile);
      saved.citizen = citizenState({xp: CITIZEN_LEVEL_XP[1]});
      db.prepare('UPDATE users SET profile=?,updated_at=? WHERE account=?').run(JSON.stringify(saved), time, who.account);
      const progress = {version: 1, activeId: null, step: 0, dialogueIndex: 0, points: {}, claimed: ['1001'],
        acceptedAt: null, readyAt: null, tutorial: {moved: true, changedScene: true, acknowledged: true}};
      db.prepare('INSERT INTO mission_progress VALUES(?,?,?) ON CONFLICT(account) DO UPDATE SET data=excluded.data,updated_at=excluded.updated_at')
        .run(who.account, JSON.stringify(progress), time);
    });
  }
  const action = (who, body) => request(who, '/api/theater/action', {body});
  const state = who => request(who, '/api/theater');
  const mission = who => request(who, '/api/missions');
  const missionAction = (who, body) => request(who, '/api/missions/action', {body});
  async function accept(who) {prerequisite(who); return success(await missionAction(who, {action: 'accept', missionId: '1002'}));}
  async function openingDialogue(who) {
    for (let index = 0; index < TASK.steps[0].dialogues.length; index++)
      success(await missionAction(who, {action: 'dialogue', missionId: '1002', step: 1, dialogueIndex: index}));
    assert.equal(success(await mission(who)).missions.active.stepIndex, 1);
  }
  async function readyMission(who) {await accept(who); await openingDialogue(who);}
  const joinRole = (who, roleId = '10223') => action(who, {action: 'roomJoin', storyId: 'red-riding-hood', roleId});
  const roomAction = (who, room, name, extra = {}) => action(who, {action: name, roomId: room.id,
    ...(name === 'roomLeave' ? {membershipId: row('SELECT membership_id FROM theater_room_members WHERE room_id=? AND account=?', room.id, who.account)?.membership_id} : {}), ...extra});
  async function start(who, roleId = '10223') {
    const room = success(await joinRole(who, roleId)).theater.room;
    const started = success(await roomAction(who, room, 'roomStart')).theater.room;
    assert.equal(started.timelineVersion, 4);
    return started;
  }
  async function friend(a, b) {
    const proposed = success(await request(a, '/api/friends/request', {body: {target: b.account}}));
    success(await request(b, '/api/friends/respond', {body: {requestId: proposed.request.id, decision: 'accept'}}));
  }
  const participation = (who, room) => row('SELECT * FROM theater_room_participations WHERE room_id=? AND account=?', room.id, who.account);
  const missionReceipts = who => rows('SELECT * FROM mission_receipts WHERE account=? ORDER BY created_at,event_id', who.account);
  function missionData(who) {return JSON.parse(row('SELECT data FROM mission_progress WHERE account=?', who.account).data);}
  function changeMission(who, patch) {
    // Only negative epoch/step-corruption cases use this fixture mutation. It
    // creates no room, completion, receipt, material or claimed reward.
    const data = {...missionData(who), ...patch};
    inspect(db => db.prepare('UPDATE mission_progress SET data=?,updated_at=? WHERE account=?').run(JSON.stringify(data), time, who.account));
  }
  async function finishNaturally(who, room) {
    while (time < room.endsAt) {
      time += Math.min(20000, room.endsAt - time);
      success(await state(who)); // Actual reads refresh the actor's live lease.
    }
    return success(await state(who)).theater.room;
  }
  async function assertNoParticipation(who, room, before) {
    const participationRow = participation(who, room);
    if (participationRow) {assert.equal(participationRow.receipt_id, null); assert.equal(participationRow.settled_at, null);}
    assert.equal(success(await mission(who)).missions.active.stepIndex, 1);
    assert.equal(missionReceipts(who).length, 0);
    assert.deepEqual(assetState(profile(who)), before);
  }
  t.after(async () => {
    await new Promise(done => server.close(done));
    challenge.close();
    store.close();
    const target = resolve(directory);
    assert.ok(target.startsWith(root + sep));
    rmSync(target, {recursive: true, force: true});
  });
  return {get store() {return store;}, get time() {return time;}, user, request, row, rows, inspect, profile, yard,
    prerequisite, action, state, mission, missionAction, accept, openingDialogue, readyMission, joinRole,
    roomAction, start, friend, participation, missionReceipts, missionData, changeMission, finishNaturally,
    assertNoParticipation, reopen, advance: ms => time += ms};
}

test('v4 participation policy is explicit local eligibility, not a completed-show or economic reward policy', () => {
  assert.deepEqual(POLICY, {version: 'local-theater-participation-v1', minimumMs: 19000, missionId: '1002', stepIndex: 1});
  assert.equal(TASK.steps[1].dialogues.length, 0);
});

test('Cookie exit after the exact minimum records participated once, retains start mission context and never claims a completed show', async t => {
  const x = await fixture(t), a = await x.user(); x.yard(a); await x.readyMission(a);
  const before = assetState(x.profile(a)), context = x.missionData(a), room = await x.start(a);
  const opening = x.participation(a, room);
  assert.equal(opening.rules_version, POLICY.version);
  assert.deepEqual(JSON.parse(opening.mission_context), {activeId: context.activeId, step: context.step,
    dialogueIndex: context.dialogueIndex, acceptedAt: context.acceptedAt});
  assert.equal(opening.receipt_id, null);
  x.advance(POLICY.minimumMs);
  const result = success(await x.roomAction(a, room, 'roomLeave', {intent: 'exit'}));
  assert.match(result.participationReceipt.id, receiptPattern);
  assert.equal(result.participationReceipt.kind, 'participated');
  assert.equal(result.participationReceipt.missionChanged, true);
  const row = x.participation(a, room);
  assert.equal(row.receipt_id, result.participationReceipt.id);
  assert.equal(row.result_kind, 'participated');
  assert.equal(row.settled_at, x.time);
  assert.notEqual(x.row('SELECT phase FROM theater_rooms WHERE id=?', room.id).phase, 'completed');
  assert.equal(success(await x.mission(a)).missions.active.stepIndex, 2);
  assert.equal(x.missionReceipts(a).length, 1);
  assert.equal(x.missionReceipts(a)[0].kind, 'theaterParticipated');
  assert.deepEqual(assetState(x.profile(a)), before);
  const replay = success(await x.roomAction(a, room, 'roomLeave', {intent: 'exit'}));
  assert.equal(replay.replayed, true);
  assert.deepEqual(x.participation(a, room), row);
  assert.equal(x.missionReceipts(a).length, 1);
  assert.deepEqual(assetState(x.profile(a)), before);
});

test('participation only reaches the original NPC follow-up; manual claim alone grants the original reward once', async t => {
  const x = await fixture(t), a = await x.user(); x.yard(a); await x.readyMission(a);
  const before = assetState(x.profile(a)), room = await x.start(a);
  x.advance(POLICY.minimumMs); success(await x.roomAction(a, room, 'roomLeave', {intent: 'exit'}));
  assert.equal((await x.missionAction(a, {action: 'claim', missionId: '1002'})).body.code, 'MISSION_INCOMPLETE');
  assert.deepEqual(assetState(x.profile(a)), before);
  for (let index = 0; index < TASK.steps[2].dialogues.length; index++)
    success(await x.missionAction(a, {action: 'dialogue', missionId: '1002', step: 3, dialogueIndex: index}));
  assert.equal(success(await x.mission(a)).missions.active.status, 'ready');
  assert.deepEqual(assetState(x.profile(a)), before);
  success(await x.missionAction(a, {action: 'claim', missionId: '1002'}));
  const after = assetState(x.profile(a));
  assert.equal(after.coins, before.coins + 30);
  assert.equal(after.bankCoins, before.bankCoins);
  assert.equal(after.citizen.honor, before.citizen.honor + 300);
  assert.equal(after.inventory.items.filter(row => String(row[1]) === '71000014').length, 3);
  assert.equal((await x.missionAction(a, {action: 'claim', missionId: '1002'})).body.code, 'MISSION_ALREADY_CLAIMED');
  assert.deepEqual(assetState(x.profile(a)), after);
});

test('lobby exit freely releases the role without a start, participation, task advancement or assets', async t => {
  const x = await fixture(t), a = await x.user(); x.yard(a); await x.readyMission(a);
  const before = assetState(x.profile(a)), room = success(await x.joinRole(a)).theater.room;
  x.advance(POLICY.minimumMs); const result = success(await x.roomAction(a, room, 'roomLeave', {intent: 'exit'}));
  assert.equal(result.participationReceipt, undefined);
  assert.equal(x.row('SELECT COUNT(*) n FROM theater_room_participations').n, 0);
  await x.assertNoParticipation(a, room, before);
});

test('exit one millisecond below minimum remains free but cannot backfill a receipt by repeating it later', async t => {
  const x = await fixture(t), a = await x.user(); x.yard(a); await x.readyMission(a);
  const before = assetState(x.profile(a)), room = await x.start(a);
  x.advance(POLICY.minimumMs - 1); const early = success(await x.roomAction(a, room, 'roomLeave', {intent: 'exit'}));
  assert.equal(early.participationReceipt, undefined);
  await x.assertNoParticipation(a, room, before);
  x.advance(1); const replay = success(await x.roomAction(a, room, 'roomLeave', {intent: 'exit'}));
  assert.equal(replay.replayed, true); await x.assertNoParticipation(a, room, before);
});

for (const intent of [undefined, 'cleanup']) test('default/cleanup departure never counts elapsed participation: ' + String(intent), async t => {
  const x = await fixture(t), a = await x.user(); x.yard(a); await x.readyMission(a);
  const before = assetState(x.profile(a)), room = await x.start(a); x.advance(POLICY.minimumMs);
  const result = success(await x.roomAction(a, room, 'roomLeave', intent === undefined ? {} : {intent}));
  assert.equal(result.participationReceipt, undefined); await x.assertNoParticipation(a, room, before);
  const replay = success(await x.roomAction(a, room, 'roomLeave', {intent: 'exit'}));
  assert.equal(replay.replayed, true); await x.assertNoParticipation(a, room, before);
});

test('invalid exit intent and forged completion/identity fields are rejected before releasing or settling the real member', async t => {
  const x = await fixture(t), a = await x.user(); x.yard(a); await x.readyMission(a);
  const before = assetState(x.profile(a)), room = await x.start(a); x.advance(POLICY.minimumMs);
  for (const intent of ['', 'completed', 'EXIT', null, 1, {}, []]) {
    const response = await x.roomAction(a, room, 'roomLeave', {intent});
    assert.equal(response.status, 400); assert.equal(response.body.code, 'THEATER_EXIT_INTENT');
  }
  for (const fields of [{account: a.account}, {owner: a.account}, {server: 1}, {receiptId: 'theater-participation:' + randomUUID()},
    {result_kind: 'completed'}, {completed: true}, {elapsedMs: 999999}, {startedAt: x.time - 999999}, {missionChanged: true},
    {mission_context: {activeId: '1002', step: 1}}, {rules_version: POLICY.version}, {requestId: randomUUID()}]) {
    const response = await x.roomAction(a, room, 'roomLeave', {intent: 'exit', ...fields});
    assert.equal(response.status, 400);
  }
  assert.equal(x.row('SELECT left_at FROM theater_room_members WHERE room_id=? AND account=?', room.id, a.account).left_at, null);
  await x.assertNoParticipation(a, room, before);
  assert.match(success(await x.roomAction(a, room, 'roomLeave', {intent: 'exit'})).participationReceipt.id, receiptPattern);
});

test('participation writes retain actual Cookie, same-origin and JSON authorization', async t => {
  const x = await fixture(t), a = await x.user(); x.yard(a); await x.readyMission(a);
  const room = await x.start(a); x.advance(POLICY.minimumMs);
  const body = {action: 'roomLeave', roomId: room.id, intent: 'exit', membershipId: room.mine.membershipId};
  assert.equal((await x.action(null, body)).status, 401);
  assert.equal((await x.action({cookie: 'box_session=invalid'}, body)).status, 401);
  for (const headers of [{Origin: 'https://other.invalid'}, {Origin: ''}, {'Sec-Fetch-Site': 'cross-site'}])
    assert.equal((await x.request(a, '/api/theater/action', {body, headers})).status, 403);
  assert.equal((await x.request(a, '/api/theater/action', {body, headers: {'Content-Type': 'text/plain'}})).status, 415);
  assert.equal(x.participation(a, room).receipt_id, null);
  success(await x.action(a, body)); assert.match(x.participation(a, room).receipt_id, receiptPattern);
});

for (const changed of ['scene', 'server', 'owner']) test('exit after an external authenticated venue change never counts: ' + changed, async t => {
  const x = await fixture(t), a = await x.user('院主'), b = await x.user('客演');
  x.yard(a); await x.friend(a, b); x.yard(b, a.account); await x.readyMission(b);
  const before = assetState(x.profile(b)), room = await x.start(b); x.advance(POLICY.minimumMs);
  if (changed === 'scene') x.yard(b, a.account, 1, 'coffee2');
  if (changed === 'server') x.yard(b, a.account, 2);
  if (changed === 'owner') x.yard(b);
  const result = success(await x.roomAction(b, room, 'roomLeave', {intent: 'exit'}));
  assert.equal(result.participationReceipt, undefined); await x.assertNoParticipation(b, room, before);
});

test('a lease that expires at its deadline and revoked real friend access do not settle participation', async t => {
  const x = await fixture(t), a = await x.user('院主'), b = await x.user('客演');
  x.yard(a); await x.friend(a, b); x.yard(b, a.account); await x.readyMission(b);
  const before = assetState(x.profile(b)), room = await x.start(b);
  const leaseMs = success(await x.state(b)).theater.sharedRules.leaseMs;
  x.advance(leaseMs); const expired = success(await x.roomAction(b, room, 'roomLeave', {intent: 'exit'}));
  assert.equal(expired.participationReceipt, undefined); await x.assertNoParticipation(b, room, before);
  // Use another genuinely created room and live lease, then revoke permission
  // via the public friend API rather than changing membership rows.
  const second = await x.start(b); x.advance(POLICY.minimumMs);
  success(await x.request(a, '/api/friends/block', {body: {target: b.account}}));
  const revoked = success(await x.roomAction(b, second, 'roomLeave', {intent: 'exit'}));
  assert.equal(revoked.participationReceipt, undefined); await x.assertNoParticipation(b, second, before);
});

test('another Cookie account cannot leave, claim or use the first actor participation receipt', async t => {
  const x = await fixture(t), a = await x.user('参演者'), b = await x.user('无关者');
  x.yard(a); x.yard(b); await x.readyMission(a); await x.readyMission(b);
  const room = await x.start(a); x.advance(POLICY.minimumMs);
  assert.equal((await x.roomAction(b, room, 'roomLeave', {intent: 'exit'})).status, 404);
  assert.equal(x.participation(a, room).receipt_id, null);
  const receipt = success(await x.roomAction(a, room, 'roomLeave', {intent: 'exit'})).participationReceipt.id;
  assert.throws(() => x.store.recordTrustedAction(b.account, 'theaterParticipated', {receiptId: receipt}), error => error.code === 'MISSION_EVIDENCE');
  assert.equal(success(await x.mission(b)).missions.active.stepIndex, 1);
  assert.equal(x.missionReceipts(b).length, 0);
});

test('joining before the mission step is harmless: eligibility snapshots at real start, not lobby join', async t => {
  const x = await fixture(t), a = await x.user(); x.yard(a); await x.accept(a);
  const room = success(await x.joinRole(a)).theater.room;
  await x.openingDialogue(a); success(await x.roomAction(a, room, 'roomStart')); x.advance(POLICY.minimumMs);
  const result = success(await x.roomAction(a, room, 'roomLeave', {intent: 'exit'}));
  assert.equal(result.participationReceipt.missionChanged, true);
  assert.equal(success(await x.mission(a)).missions.active.stepIndex, 2);
});

test('starting without accepted 1002 cannot retroactively advance a mission accepted during that show', async t => {
  const x = await fixture(t), a = await x.user(); x.yard(a);
  const room = await x.start(a); await x.readyMission(a); const before = assetState(x.profile(a)); x.advance(POLICY.minimumMs);
  const result = success(await x.roomAction(a, room, 'roomLeave', {intent: 'exit'}));
  assert.equal(result.participationReceipt?.missionChanged ?? false, false);
  assert.equal(success(await x.mission(a)).missions.active.stepIndex, 1);
  assert.equal(x.missionReceipts(a).length, 0); assert.deepEqual(assetState(x.profile(a)), before);
});

test('starting before the opening NPC dialogue cannot count after the same player finishes it during the show', async t => {
  const x = await fixture(t), a = await x.user(); x.yard(a); await x.accept(a);
  const room = await x.start(a); assert.equal(JSON.parse(x.participation(a, room).mission_context).step, 0);
  await x.openingDialogue(a); const before = assetState(x.profile(a)); x.advance(POLICY.minimumMs);
  const result = success(await x.roomAction(a, room, 'roomLeave', {intent: 'exit'}));
  assert.equal(result.participationReceipt?.missionChanged ?? false, false);
  assert.equal(success(await x.mission(a)).missions.active.stepIndex, 1);
  assert.equal(x.missionReceipts(a).length, 0); assert.deepEqual(assetState(x.profile(a)), before);
});

for (const patch of ['acceptedAt', 'activeId', 'dialogueIndex']) test('a replaced mission generation/context cannot reuse the start snapshot: ' + patch, async t => {
  const x = await fixture(t), a = await x.user(); x.yard(a); await x.readyMission(a);
  const room = await x.start(a), original = x.missionData(a); x.advance(POLICY.minimumMs);
  x.changeMission(a, {[patch]: patch === 'acceptedAt' ? original.acceptedAt + 1 : patch === 'activeId' ? '1003' : 1});
  const before = x.missionData(a), assets = assetState(x.profile(a));
  const result = success(await x.roomAction(a, room, 'roomLeave', {intent: 'exit'}));
  assert.equal(result.participationReceipt?.missionChanged ?? false, false);
  assert.deepEqual(x.missionData(a), before); assert.equal(x.missionReceipts(a).length, 0);
  assert.deepEqual(assetState(x.profile(a)), assets);
});

test('server-only typed hooks and generic completion flags need same-database real evidence; HTTP never accepts them', async t => {
  const x = await fixture(t), a = await x.user(); x.yard(a); await x.readyMission(a);
  const before = assetState(x.profile(a));
  for (const receiptId of ['theater-participation:' + randomUUID(), '', 42])
    assert.throws(() => x.store.recordTrustedAction(a.account, 'theaterParticipated', {receiptId}), error => error.code === 'MISSION_EVIDENCE');
  assert.throws(() => x.store.recordTrustedAction(a.account, 'gameSettled', {gameId: 'theater', roundId: randomUUID(), score: 14, completed: true}),
    error => error.code === 'MISSION_EVIDENCE');
  const room = await x.start(a), start = x.participation(a, room);
  assert.equal(start.receipt_id, null);
  assert.throws(() => x.store.recordTrustedAction(a.account, 'theaterParticipated', {receiptId: room.id}), error => error.code === 'MISSION_EVIDENCE');
  for (const body of [{action: 'theaterParticipated', missionId: '1002', receiptId: 'theater-participation:' + randomUUID()},
    {action: 'gameSettled', missionId: '1002', gameId: 'theater', completed: true},
    {action: 'dialogue', missionId: '1002', step: 2, dialogueIndex: 0, completed: true}])
    assert.equal((await x.missionAction(a, body)).status, 400);
  await x.assertNoParticipation(a, room, before);
});

test('real exit receipt, release and mission advance roll back together if the final profile persist fails', async t => {
  const x = await fixture(t), a = await x.user(); x.yard(a); await x.readyMission(a);
  const room = await x.start(a), before = x.profile(a), progress = x.missionData(a), participation = x.participation(a, room);
  x.advance(POLICY.minimumMs);
  x.inspect(db => db.exec(`CREATE TRIGGER theater_participation_forced_failure BEFORE UPDATE ON users WHEN NEW.account='${a.account}' BEGIN SELECT RAISE(ABORT,'theater-participation-injected-persist-failure'); END;`));
  const failed = await x.roomAction(a, room, 'roomLeave', {intent: 'exit'}); assert.equal(failed.status, 500);
  assert.deepEqual(x.participation(a, room), participation);
  assert.equal(x.row('SELECT left_at FROM theater_room_members WHERE room_id=? AND account=?', room.id, a.account).left_at, null);
  assert.deepEqual(x.missionData(a), progress); assert.equal(x.missionReceipts(a).length, 0); assert.deepEqual(x.profile(a), before);
  x.inspect(db => db.exec('DROP TRIGGER theater_participation_forced_failure'));
  const retry = success(await x.roomAction(a, room, 'roomLeave', {intent: 'exit'}));
  assert.match(retry.participationReceipt.id, receiptPattern); assert.equal(x.missionReceipts(a).length, 1);
});

test('restart retains start timestamp/snapshot, and parallel HTTP exit retries persist only one participation/mission receipt', async t => {
  const x = await fixture(t), a = await x.user(); x.yard(a); await x.readyMission(a);
  const room = await x.start(a), snapshot = x.participation(a, room); x.advance(POLICY.minimumMs - 1); x.reopen();
  assert.deepEqual(x.participation(a, room), snapshot); assert.equal(success(await x.state(a)).theater.room.startedAt, room.startedAt);
  x.advance(1);
  const results = await Promise.all(Array.from({length: 3}, () => x.roomAction(a, room, 'roomLeave', {intent: 'exit'})));
  assert.ok(results.every(result => result.status === 200)); assert.equal(results.filter(result => result.body.replayed).length, 2);
  const receipt = x.participation(a, room); assert.match(receipt.receipt_id, receiptPattern); assert.equal(x.missionReceipts(a).length, 1);
  x.reopen(); assert.deepEqual(x.participation(a, room), receipt);
  assert.equal(success(await x.mission(a)).missions.active.stepIndex, 2);
  success(await x.roomAction(a, room, 'roomLeave', {intent: 'exit'})); assert.equal(x.missionReceipts(a).length, 1);
});

test('early participant exit and another actor natural completion settle independently without double advancement or economic reward', async t => {
  const x = await fixture(t), a = await x.user('真实树'), b = await x.user('真实狼');
  x.yard(a); await x.friend(a, b); x.yard(b, a.account); await x.readyMission(a); await x.readyMission(b);
  const assetsA = assetState(x.profile(a)), assetsB = assetState(x.profile(b));
  const room = success(await x.joinRole(a)).theater.room; success(await x.joinRole(b, '10220'));
  const started = success(await x.roomAction(a, room, 'roomStart')).theater.room; x.advance(POLICY.minimumMs);
  const exit = success(await x.roomAction(a, room, 'roomLeave', {intent: 'exit'}));
  const participationA = x.participation(a, room); assert.equal(participationA.result_kind, 'participated');
  assert.equal(success(await x.state(b)).theater.room.phase, 'performing');
  const completed = await x.finishNaturally(b, started); assert.equal(completed.phase, 'completed');
  const participationB = x.participation(b, room); assert.equal(participationB.result_kind, 'completed');
  assert.match(participationB.receipt_id, receiptPattern); assert.notEqual(participationB.receipt_id, exit.participationReceipt.id);
  assert.deepEqual(x.participation(a, room), participationA);
  for (const who of [a, b]) {assert.equal(success(await x.mission(who)).missions.active.stepIndex, 2); assert.equal(x.missionReceipts(who).length, 1);}
  assert.equal(x.missionReceipts(b)[0].kind, 'theaterParticipated');
  assert.deepEqual(assetState(x.profile(a)), assetsA); assert.deepEqual(assetState(x.profile(b)), assetsB);
  success(await x.roomAction(b, room, 'roomLeave', {intent: 'exit'}));
  assert.deepEqual(x.participation(b, room), participationB); assert.equal(x.missionReceipts(b).length, 1);
  x.reopen(); assert.deepEqual(x.participation(a, room), participationA); assert.deepEqual(x.participation(b, room), participationB);
});

test('natural completion at the exit boundary never mints an additional participated result', async t => {
  const x = await fixture(t), a = await x.user(); x.yard(a); await x.readyMission(a);
  const room = await x.start(a);
  while (x.time < room.endsAt - 1) {x.advance(Math.min(20000, room.endsAt - 1 - x.time)); success(await x.state(a));}
  x.advance(1);
  const [read, left] = await Promise.all([x.state(a), x.roomAction(a, room, 'roomLeave', {intent: 'exit'})]);
  assert.equal(read.status, 200); assert.equal(left.status, 200);
  const participation = x.participation(a, room); assert.equal(participation.result_kind, 'completed');
  assert.match(participation.receipt_id, receiptPattern); assert.equal(x.missionReceipts(a).length, 1);
  assert.equal(x.row('SELECT phase FROM theater_rooms WHERE id=?', room.id).phase, 'completed');
});

test('a genuine legacy solo completion remains valid while arbitrary generic theater flags do not', async t => {
  const x = await fixture(t), a = await x.user(); x.yard(a); await x.readyMission(a);
  const before = assetState(x.profile(a));
  let active = success(await x.action(a, {action: 'start', storyId: 'red-riding-hood', roleId: '10223'})).theater.active;
  while (active.cue) {
    x.advance(Math.max(1, active.readyAt - x.time));
    active = success(await x.action(a, {action: 'advance', sessionId: active.id, cueId: active.cue.id})).theater.active;
  }
  x.advance(Math.max(1, active.readyAt - x.time));
  const completed = success(await x.action(a, {action: 'finish', sessionId: active.id}));
  assert.equal(completed.theater.active, null);
  assert.equal(x.row('SELECT status FROM theater_sessions WHERE id=?', active.id).status, 'completed');
  assert.equal(success(await x.mission(a)).missions.active.stepIndex, 2); assert.equal(x.missionReceipts(a).length, 1);
  assert.deepEqual(assetState(x.profile(a)), before);
  const replay = success(await x.action(a, {action: 'finish', sessionId: active.id}));
  assert.equal(replay.replayed, true); assert.equal(x.missionReceipts(a).length, 1);
});
