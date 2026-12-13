import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {mkdirSync, mkdtempSync, rmSync} from 'node:fs';
import {join, resolve, sep} from 'node:path';
import {WebSocket} from 'ws';
import {createGameServer} from '../server/index.mjs';

const PATH = '/api/theater/invitations';
const STORY = 'red-riding-hood';
const UUID = '[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}';
const INVITATION = new RegExp('^theater-invite:' + UUID + '$');
const RECEIPT = new RegExp('^theater-invite-receipt:' + UUID + '$');

// Use the real HTTP/WS entry point and a new on-disk SQLite per test. No source
// accounts, production data, model providers or reconstructed response mocks.
async function fixture(t) {
  const root = resolve('work/test-databases');
  mkdirSync(root, {recursive: true});
  const directory = mkdtempSync(join(root, 'theater-invites-api-'));
  const dataFile = join(directory, 'world.sqlite');
  let time = Date.UTC(2026, 9, 9, 6), sequence = 0, game, origin;
  const sockets = [];

  async function start() {
    game = await createGameServer({dataFile, now: () => time, moderation: false,
      secureCookies: false, apiOptions: {rateLimits: false, trustProxy: false, now: () => time}});
    await game.listen(0, '127.0.0.1');
    origin = 'http://127.0.0.1:' + game.server.address().port;
  }
  await start();
  function inspect(fn) {
    const db = new DatabaseSync(dataFile);
    try {return fn(db);} finally {db.close();}
  }
  const row = (sql, ...args) => inspect(db => db.prepare(sql).get(...args));
  const rows = (sql, ...args) => inspect(db => db.prepare(sql).all(...args));
  const user = (name = '邀请测试盒') => {
    const p = game.store.createUser({name, passwordHash: 'scrypt$isolated-theater-invite-fixture'});
    game.store.savePosition(p.account, {scene: 'coffee2', server: 1, visitOwner: '', x: 319, y: 388, direction: 2});
    return {account: p.account, cookie: 'box_session=' + game.store.createSession(p.account).token};
  };
  async function request(who, path = PATH, {body, raw, method = body === undefined && raw === undefined ? 'GET' : 'POST', headers = {}} = {}) {
    const response = await fetch(origin + path, {method, headers: {
      ...(who ? {Cookie: who.cookie} : {}),
      ...(!['GET', 'HEAD'].includes(method) ? {Origin: origin} : {}),
      ...(body === undefined && raw === undefined ? {} : {'Content-Type': 'application/json'}),
      ...headers}, body: raw === undefined ? (body === undefined ? undefined : JSON.stringify(body)) : raw});
    const text = await response.text();
    return {status: response.status, body: text ? JSON.parse(text) : null, headers: response.headers};
  }
  const theater = (who, body) => request(who, '/api/theater/action', {body: {...(body.action === 'roomLeave' && row('SELECT timeline_version FROM theater_rooms WHERE id=?', body.roomId)?.timeline_version >= 4 ? {membershipId: row('SELECT membership_id FROM theater_room_members WHERE room_id=? AND account=?', body.roomId, who.account)?.membership_id} : {}), ...body}});
  const state = who => request(who, '/api/theater');
  const nonce = () => 'theater-invite-api-' + ++sequence;
  const act = (who, action, invitationId, requestId = nonce()) => request(who, PATH, {body: {action, invitationId, requestId}});
  const invite = (who, room, target, roleId = '10220', requestId = nonce()) => request(who, PATH, {body: {action: 'invite', roomId: room.id, roleId, target: target.account, requestId}});
  const position = (who, patch) => game.store.savePosition(who.account, patch);
  const profile = who => game.store.getProfile(who.account);
  async function friends(a, b) {
    const proposed = await request(a, '/api/friends/request', {body: {target: b.account}});
    ok(proposed);
    ok(await request(b, '/api/friends/respond', {body: {requestId: proposed.body.request.id, decision: 'accept'}}));
  }
  async function lobby(a, owner = a, roleId = '10223') {
    position(a, {scene: 'home', visitOwner: owner.account === a.account ? '' : owner.account, server: 1, x: 286, y: 334});
    const result = await theater(a, {action: 'roomJoin', storyId: STORY, roleId});
    ok(result);
    return result.body.theater.room;
  }
  async function setup(names = ['邀请者甲', '受邀者乙', '旁观者丙']) {
    const [a, b, c] = names.map(user);
    await friends(a, b);
    const room = await lobby(a);
    return {a, b, c, room};
  }
  async function connect(who) {
    const ws = new WebSocket(origin.replace('http:', 'ws:') + '/ws', {origin, headers: {Cookie: who.cookie}});
    sockets.push(ws);
    const packets = [], waiters = [];
    ws.on('error', () => {});
    ws.on('message', raw => {
      const packet = JSON.parse(raw.toString());
      packets.push(packet);
      for (const waiter of [...waiters]) if (waiter.check(packet)) {
        clearTimeout(waiter.timer); waiters.splice(waiters.indexOf(waiter), 1); waiter.resolve(packet);
      }
    });
    function wait(type, predicate = () => true, from = 0) {
      const check = p => p.type === type && predicate(p), existing = packets.slice(from).find(check);
      if (existing) return Promise.resolve(existing);
      return new Promise((resolveResult, reject) => {
        const waiter = {check, resolve: resolveResult, timer: setTimeout(() => {
          waiters.splice(waiters.indexOf(waiter), 1);
          reject(Error('WS timeout ' + type + '; received ' + packets.slice(from).map(p => p.type + ':' + (p.code || '')).join(',')));
        }, 3000)};
        waiters.push(waiter);
      });
    }
    const send = p => ws.send(JSON.stringify(p));
    // The packet error is queued after earlier server writes on this connection.
    // It is a deterministic observation barrier for negative delivery checks.
    async function barrier() {
      const from = packets.length;
      send({type: 'theater-invite-test-barrier'});
      await wait('error', p => p.code === 'packet' || p.code === 'join', from);
    }
    await wait('ready', p => p.account === who.account);
    return {ws, packets, wait, send, barrier, async join(scene = 'coffee2', server = 1, owner) {
      const from = packets.length;
      send({type: 'join', scene, server, ...(owner ? {owner} : {})});
      return wait('presence', p => p.self.scene === scene && p.self.server === server, from);
    }};
  }
  async function close() {
    for (const ws of sockets) if (ws.readyState !== WebSocket.CLOSED) ws.terminate();
    game.server.closeAllConnections();
    await game.close();
  }
  t.after(async () => {
    await close();
    const target = resolve(directory);
    assert.ok(target.startsWith(root + sep));
    assert.ok(target.split(sep).at(-1).startsWith('theater-invites-api-'));
    rmSync(target, {recursive: true, force: true});
  });
  return {get game() {return game;}, get time() {return time;}, user, request, theater, state, nonce, act, invite, position, profile,
    friends, lobby, setup, inspect, row, rows, connect, advance: ms => time += ms, async restart() {await close(); await start();}};
}

function ok(result) {assert.equal(result.status, 200, JSON.stringify(result.body)); return result.body;}
function denied(result, status, code) {
  assert.equal(result.status, status, JSON.stringify(result.body));
  if (code) assert.equal(result.body.code, code);
}
function economic(profile) {return {coins: profile.coins, bankCoins: profile.bankCoins, citizen: profile.citizen, inventory: profile.inventory, pet: profile.pet, outfit: profile.outfit};}
function publicItem(item, {a, b, room}) {
  assert.match(item.id, INVITATION);
  assert.deepEqual(Object.keys(item).sort(), ['id', 'sender', 'recipient', 'owner', 'server', 'roomId', 'storyId', 'storyTitle', 'roleId', 'roleName', 'status', 'createdAt', 'expiresAt'].sort());
  for (const actor of [item.sender, item.recipient, item.owner]) assert.deepEqual(Object.keys(actor).sort(), ['account', 'name']);
  assert.equal(item.sender.account, a.account); assert.equal(item.recipient.account, b.account); assert.equal(item.owner.account, room.owner.account);
  assert.equal(item.server, 1); assert.equal(item.roomId, room.id); assert.equal(item.storyId, STORY); assert.equal(item.roleId, '10220');
  assert.equal(item.expiresAt - item.createdAt, 60000);
  assert.ok(item.storyTitle.length > 0 && item.roleName.length > 0);
}
const updates = (ws, from = 0) => ws.packets.slice(from).filter(p => p.type === 'theater-invitations-updated');

test('invitation HTTP requires a real cookie and same-origin JSON, rejects query/method/body spoofing before any durable write', async t => {
  const x = await fixture(t), {a, b, room} = await x.setup();
  denied(await x.request(null), 401); denied(await x.request({cookie: 'box_session=invalid'}), 401);
  const body = {action: 'invite', roomId: room.id, roleId: '10220', target: b.account, requestId: x.nonce()};
  denied(await x.request(null, PATH, {body}), 401);
  for (const headers of [{Origin: 'https://foreign.invalid'}, {Origin: ''}, {'Sec-Fetch-Site': 'cross-site'}]) denied(await x.request(a, PATH, {body, headers}), 403, 'ORIGIN_REJECTED');
  denied(await x.request(a, PATH, {body, headers: {'Content-Type': 'text/plain'}}), 415);
  for (const method of ['PUT', 'PATCH', 'DELETE']) {
    const result = await x.request(a, PATH, {method, body: {}}); denied(result, 405);
    assert.equal(result.headers.get('allow'), 'GET, POST');
  }
  for (const query of ['?owner=' + b.account, '?limit=10', '?action=invite&action=accept']) {
    denied(await x.request(a, PATH + query), 400, 'UNKNOWN_FIELD');
    denied(await x.request(a, PATH + query, {body}), 400, 'UNKNOWN_FIELD');
  }
  for (const extra of [{sender: b.account}, {owner: a.account}, {server: 1}, {expiresAt: x.time + 60000}, {profile: {coins: 999999}}, {notifyAccounts: [b.account]}, JSON.parse('{"__proto__":{}}')]) denied(await x.request(a, PATH, {body: {...body, ...extra}}), 400, 'UNKNOWN_FIELD');
  for (const requestId of ['', 'short', 'with space', 'x'.repeat(81), 123]) denied(await x.request(a, PATH, {body: {...body, requestId}}), 400, 'THEATER_INVITE_REQUEST');
  for (const raw of ['[]', 'null', '{broken']) denied(await x.request(a, PATH, {raw}), 400);
  for (const action of ['constructor', '__proto__', 'toString', 'roomJoin']) denied(await x.request(a, PATH, {body: {...body, action}}), 400, 'THEATER_INVITE_ACTION');
  assert.equal(x.row('SELECT count(*) n FROM theater_invitations').n, 0);
  assert.equal(x.row('SELECT count(*) n FROM theater_invitation_actions').n, 0);
  ok(await x.request(a, '/api/logout', {body: {}}));
  denied(await x.request(a), 401);
});

test('pending invitation exposes only both participants’ summaries, reserves no role, and creates no rewards or task receipts', async t => {
  const x = await fixture(t), {a, b, c, room} = await x.setup(), beforeA = x.profile(a), beforeB = x.profile(b), result = ok(await x.invite(a, room, b));
  publicItem(result.invitation, {a, b, room}); assert.equal(result.invitation.status, 'pending'); assert.match(result.receiptId, RECEIPT);
  assert.equal(result.replayed, false); assert.equal('notifyAccounts' in result, false); assert.equal('recipientProfile' in result, false); assert.equal('theater' in result, false);
  assert.equal(result.profile.account, a.account); assert.deepEqual(x.profile(a), beforeA); assert.deepEqual(x.profile(b), beforeB);
  for (const [actor, folder] of [[a, 'outgoing'], [b, 'incoming']]) {
    const response = await x.request(actor), state = ok(response); assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.equal(state.invitations.owner.account, actor.account); assert.equal(state.profile.account, actor.account); assert.equal(state.invitations[folder].length, 1);
    publicItem(state.invitations[folder][0], {a, b, room}); assert.equal(state.invitations.rules.source, 'local-theater-invite-v1'); assert.equal(state.invitations.rules.ttlMs, 60000); assert.equal(state.invitations.rules.reservesRole, false);
  }
  const observer = ok(await x.request(c)); assert.deepEqual(observer.invitations.incoming, []); assert.deepEqual(observer.invitations.outgoing, []);
  for (const action of ['accept', 'reject', 'cancel']) denied(await x.act(c, action, result.invitation.id), 404, 'THEATER_INVITE_NOT_FOUND');
  assert.equal(x.row('SELECT count(*) n FROM theater_room_members WHERE left_at IS NULL').n, 1);
  assert.equal(x.row('SELECT count(*) n FROM mission_receipts').n, 0);
  assert.equal(x.row('SELECT count(*) n FROM theater_room_participations').n, 0);
});

test('sending requires a lobby actor, an available role, same-station accepted unblocked friends, and real owner permission', async t => {
  const x = await fixture(t), {a, b, c, room} = await x.setup();
  denied(await x.invite(a, room, a), 400, 'THEATER_INVITE_SELF');
  denied(await x.invite(a, room, c), 403, 'THEATER_INVITE_FRIEND');
  await x.friends(a, c);
  denied(await x.invite(c, room, b), 409, 'THEATER_INVITE_UNAVAILABLE');
  denied(await x.invite(a, room, b, '10223'), 409, 'THEATER_ROLE_TAKEN');
  denied(await x.invite(a, room, b, 'not-a-real-role'), 409, 'THEATER_INVITE_UNAVAILABLE');
  x.position(b, {server: 2}); denied(await x.invite(a, room, b), 409, 'THEATER_INVITE_SERVER'); x.position(b, {server: 1});
  ok(await x.request(b, '/api/friends/block', {body: {target: a.account}})); denied(await x.invite(a, room, b), 403, 'THEATER_INVITE_FRIEND');
  assert.equal(x.row('SELECT count(*) n FROM theater_invitations').n, 0);
  // Visitor c may act in a’s lobby, but a recipient friendly only with c still
  // needs the actual yard owner's permission before any invitation is saved.
  const d = x.user('院子未授权'); await x.friends(c, d); await x.lobby(c, a, '10219');
  denied(await x.invite(c, room, d), 403, 'THEATER_INVITE_FRIEND');
  assert.equal(x.row('SELECT count(*) n FROM theater_invitations').n, 0);
});

test('accept commits the authentic yard position and shared role once; concurrent same-nonce requests and late replay never teleport again', async t => {
  const x = await fixture(t), {a, b, c, room} = await x.setup(), before = x.profile(b), sent = ok(await x.invite(a, room, b)), requestId = sent.requestId;
  const [first, second] = await Promise.all([x.act(b, 'accept', sent.invitation.id, requestId), x.act(b, 'accept', sent.invitation.id, requestId)]);
  ok(first); ok(second); assert.equal([first, second].filter(r => r.body.replayed).length, 1); assert.equal(first.body.receiptId, second.body.receiptId); assert.match(first.body.receiptId, RECEIPT);
  const accepted = first.body; assert.equal(accepted.invitation.status, 'accepted'); assert.equal(accepted.profile.account, b.account);
  assert.equal(accepted.profile.scene, 'home'); assert.equal(accepted.profile.visitOwner, a.account); assert.equal(accepted.profile.server, 1); assert.equal(accepted.profile.x, 790); assert.equal(accepted.profile.y, 425);
  assert.equal(accepted.theater.owner.account, b.account); assert.equal(accepted.theater.room.owner.account, a.account); assert.equal(accepted.theater.room.id, room.id); assert.equal(accepted.theater.room.mine.roleId, '10220');
  assert.equal(accepted.theater.room.actors.filter(actor => actor.account === b.account).length, 1); assert.equal(accepted.theater.room.actors.length, 2); assert.deepEqual(economic(x.profile(b)), economic(before));
  assert.equal(x.row("SELECT count(*) n FROM theater_invitation_actions WHERE account=? AND action='accept'", b.account).n, 1);
  denied(await x.act(c, 'accept', sent.invitation.id, requestId), 404, 'THEATER_INVITE_NOT_FOUND');
  assert.equal(x.row('SELECT count(*) n FROM mission_receipts').n, 0); assert.equal(x.row('SELECT count(*) n FROM theater_room_participations').n, 0);
  x.position(b, {scene: 'book', visitOwner: '', x: 401, y: 377}); const moved = x.profile(b), replay = ok(await x.act(b, 'accept', sent.invitation.id, requestId));
  assert.equal(replay.replayed, true); assert.equal(replay.receiptId, accepted.receiptId); assert.deepEqual(x.profile(b), moved); assert.equal(replay.theater.room, null);
  denied(await x.act(b, 'reject', sent.invitation.id, requestId), 409, 'THEATER_INVITE_REQUEST_CONFLICT');
});

test('reject and cancel require the correct participant and never move, enroll or reward the recipient; fresh-nonce terminal replays are harmless', async t => {
  const x = await fixture(t), {a, b, room} = await x.setup(), before = x.profile(b), rejected = ok(await x.invite(a, room, b));
  denied(await x.act(a, 'reject', rejected.invitation.id), 404, 'THEATER_INVITE_NOT_FOUND'); denied(await x.act(b, 'cancel', rejected.invitation.id), 404, 'THEATER_INVITE_NOT_FOUND');
  const reply = ok(await x.act(b, 'reject', rejected.invitation.id)); assert.equal(reply.invitation.status, 'rejected'); assert.equal('theater' in reply, false);
  const duplicate = ok(await x.act(b, 'reject', rejected.invitation.id)); assert.equal(duplicate.replayed, true);
  denied(await x.act(b, 'accept', rejected.invitation.id), 409, 'THEATER_INVITE_HANDLED');
  const cancelled = ok(await x.invite(a, room, b, '10219')), cancelledReply = ok(await x.act(a, 'cancel', cancelled.invitation.id)); assert.equal(cancelledReply.invitation.status, 'cancelled');
  denied(await x.act(b, 'accept', cancelled.invitation.id), 409, 'THEATER_INVITE_HANDLED');
  assert.deepEqual(x.profile(b), before); assert.equal(x.row('SELECT count(*) n FROM theater_room_members WHERE account=?', b.account).n, 0); assert.equal(x.row('SELECT count(*) n FROM mission_receipts').n, 0);
});

test('same sender/target/room duplicate is rejected and send nonce binds every field even when invitation is cancelled or friendship revoked', async t => {
  const x = await fixture(t), {a, b, c, room} = await x.setup(); await x.friends(a, c);
  const requestId = x.nonce(), result = ok(await x.invite(a, room, b, '10220', requestId));
  denied(await x.invite(a, room, b, '10219'), 409, 'THEATER_INVITE_PENDING');
  for (const [target, role] of [[c, '10220'], [b, '10219']]) denied(await x.invite(a, room, target, role, requestId), 409, 'THEATER_INVITE_REQUEST_CONFLICT');
  ok(await x.act(a, 'cancel', result.invitation.id)); ok(await x.request(a, '/api/friends/remove', {body: {target: b.account}})); x.position(a, {scene: 'coffee2'});
  const replay = ok(await x.invite(a, room, b, '10220', requestId)); assert.equal(replay.replayed, true); assert.equal(replay.invitation.status, 'cancelled'); assert.equal(replay.receiptId, result.receiptId);
  assert.equal(x.row('SELECT count(*) n FROM theater_invitations').n, 1); assert.equal(x.row("SELECT count(*) n FROM theater_invitation_actions WHERE action='invite'").n, 1);
});

test('multiple invitations do not reserve the same role; simultaneous accepts have one winner and preserve the losing account’s position', async t => {
  const x = await fixture(t), {a, b, c, room} = await x.setup(); await x.friends(a, c);
  const bBefore = x.profile(b), cBefore = x.profile(c), bi = ok(await x.invite(a, room, b)), ci = ok(await x.invite(a, room, c));
  assert.equal(x.row('SELECT count(*) n FROM theater_room_members WHERE left_at IS NULL').n, 1);
  const results = await Promise.all([x.act(b, 'accept', bi.invitation.id), x.act(c, 'accept', ci.invitation.id)]);
  assert.equal(results.filter(r => r.status === 200).length, 1); assert.equal(results.filter(r => r.status === 409).length, 1);
  const loser = results[0].status === 200 ? c : b, beforeLoser = loser === b ? bBefore : cBefore, winner = loser === b ? c : b;
  assert.deepEqual(x.profile(loser), beforeLoser); assert.equal(x.profile(winner).scene, 'home'); assert.equal(x.profile(winner).visitOwner, a.account);
  const state = ok(await x.request(loser)); assert.equal(state.invitations.incoming[0].status, 'invalidated');
  assert.equal(x.row('SELECT count(*) n FROM theater_room_members WHERE room_id=? AND role_id=? AND left_at IS NULL', room.id, '10220').n, 1);
  assert.equal(x.row("SELECT count(*) n FROM theater_invitation_actions WHERE action='accept'").n, 1); assert.equal(x.row('SELECT count(*) n FROM mission_receipts').n, 0);
});

test('at the exact 60-second deadline invitations expire durably; SQLite reopen and stale nonce never revive or teleport', async t => {
  const x = await fixture(t), {a, b, room} = await x.setup(), requestId = x.nonce(), sent = ok(await x.invite(a, room, b, '10220', requestId)), before = x.profile(b);
  x.advance(30000); ok(await x.state(a)); x.advance(29999); assert.equal(ok(await x.request(b)).invitations.incoming[0].status, 'pending');
  x.advance(1); const expired = ok(await x.request(b)); assert.equal(expired.invitations.incoming[0].status, 'expired');
  assert.equal(x.row('SELECT status FROM theater_invitations WHERE id=?', sent.invitation.id).status, 'expired');
  denied(await x.act(b, 'accept', sent.invitation.id), 409, 'THEATER_INVITE_HANDLED'); assert.deepEqual(x.profile(b), before);
  await x.restart(); assert.equal(ok(await x.request(b)).invitations.incoming[0].status, 'expired');
  const replay = ok(await x.invite(a, room, b, '10220', requestId)); assert.equal(replay.replayed, true); assert.equal(replay.invitation.status, 'expired'); assert.equal(replay.receiptId, sent.receiptId);
  denied(await x.act(b, 'accept', sent.invitation.id), 409, 'THEATER_INVITE_HANDLED'); assert.deepEqual(x.profile(b), before);
  assert.equal(x.row("SELECT count(*) n FROM theater_invitation_actions WHERE action='accept'").n, 0);
});

test('role taken by a normal join, started performance or sender departure invalidates a pending invitation before transport', async t => {
  for (const reason of ['role-taken', 'started', 'sender-left']) await t.test(reason, async s => {
    const x = await fixture(s), {a, b, c, room} = await x.setup(), before = x.profile(b), sent = ok(await x.invite(a, room, b));
    if (reason === 'role-taken') {await x.friends(a, c); await x.lobby(c, a, '10220');}
    else if (reason === 'started') ok(await x.theater(a, {action: 'roomStart', roomId: room.id}));
    else {await x.friends(a, c); await x.lobby(c, a, '10219'); ok(await x.theater(a, {action: 'roomLeave', roomId: room.id}));}
    assert.equal(ok(await x.request(b)).invitations.incoming[0].status, 'invalidated');
    denied(await x.act(b, 'accept', sent.invitation.id), 409, 'THEATER_INVITE_HANDLED'); assert.deepEqual(x.profile(b), before);
    assert.equal(x.row('SELECT count(*) n FROM theater_room_members WHERE account=?', b.account).n, 0);
  });
});

test('late friendship removal/block, recipient station switch and sender owner/scene switch all reject acceptance without altering the current profile', async t => {
  for (const reason of ['friend-removed', 'blocked', 'target-station', 'sender-owner', 'sender-scene']) await t.test(reason, async s => {
    const x = await fixture(s), {a, b, c, room} = await x.setup(), sent = ok(await x.invite(a, room, b));
    if (reason === 'friend-removed') ok(await x.request(a, '/api/friends/remove', {body: {target: b.account}}));
    if (reason === 'blocked') ok(await x.request(b, '/api/friends/block', {body: {target: a.account}}));
    if (reason === 'target-station') x.position(b, {server: 2, x: 470, y: 390});
    if (reason === 'sender-owner') {await x.friends(a, c); x.position(a, {visitOwner: c.account});}
    if (reason === 'sender-scene') x.position(a, {scene: 'coffee2', visitOwner: ''});
    const before = x.profile(b); assert.equal(ok(await x.request(b)).invitations.incoming[0].status, 'invalidated');
    denied(await x.act(b, 'accept', sent.invitation.id), 409, 'THEATER_INVITE_HANDLED'); assert.deepEqual(x.profile(b), before);
    assert.equal(x.row('SELECT count(*) n FROM theater_room_members WHERE account=?', b.account).n, 0);
  });
});

test('a recipient who starts a solo or another shared show cannot accept an old invitation and retains their existing show and place', async t => {
  for (const mode of ['solo', 'shared']) await t.test(mode, async s => {
    const x = await fixture(s), {a, b, room} = await x.setup(), sent = ok(await x.invite(a, room, b));
    x.position(b, {scene: 'home', visitOwner: '', x: 289, y: 380});
    const entered = ok(await x.theater(b, {action: mode === 'solo' ? 'start' : 'roomJoin', storyId: STORY, roleId: '10219'})), before = x.profile(b);
    assert.equal(ok(await x.request(b)).invitations.incoming[0].status, 'invalidated');
    denied(await x.act(b, 'accept', sent.invitation.id), 409, 'THEATER_INVITE_HANDLED'); assert.deepEqual(x.profile(b), before);
    const current = ok(await x.state(b));
    if (mode === 'solo') assert.equal(current.theater.active.id, entered.theater.active.id);
    else assert.equal(current.theater.room.id, entered.theater.room.id);
    assert.equal(x.row('SELECT count(*) n FROM theater_room_members WHERE account=? AND room_id=?', b.account, room.id).n, 0);
  });
});

test('five pending and per-minute sends are enforced by the business store even with API throttles disabled; rejects/cancels and replays do not bypass quota', async t => {
  const x = await fixture(t), a = x.user('邀请限额甲'), recipients = ['甲', '乙', '丙', '丁', '戊', '己'].map(label => x.user('限额好友' + label));
  for (const actor of recipients) await x.friends(a, actor);
  const room = await x.lobby(a), invitations = [];
  for (const actor of recipients.slice(0, 5)) invitations.push(ok(await x.invite(a, room, actor)));
  denied(await x.invite(a, room, recipients[5]), 429, 'THEATER_INVITE_RATE');
  ok(await x.act(recipients[0], 'reject', invitations[0].invitation.id));
  denied(await x.invite(a, room, recipients[5]), 429, 'THEATER_INVITE_RATE');
  ok(await x.act(a, 'cancel', invitations[1].invitation.id));
  denied(await x.invite(a, room, recipients[5]), 429, 'THEATER_INVITE_RATE');
  const replay = ok(await x.invite(a, room, recipients[0], '10220', invitations[0].requestId)); assert.equal(replay.replayed, true); assert.equal(replay.receiptId, invitations[0].receiptId);
  assert.equal(x.row('SELECT count(*) n FROM theater_invitations').n, 5);
  x.advance(30000); ok(await x.state(a)); x.advance(30001);
  const fresh = ok(await x.invite(a, room, recipients[5])); assert.equal(fresh.invitation.status, 'pending');
  assert.equal(x.row('SELECT count(*) n FROM theater_invitations').n, 6);
});

test('a real SQLite member-insert failure rolls back acceptance position, invitation, version and nonce; retry commits once after the fault is removed', async t => {
  const x = await fixture(t), {a, b, room} = await x.setup(), sent = ok(await x.invite(a, room, b)), before = x.profile(b), version = ok(await x.request(b)).invitations.revision, requestId = x.nonce();
  assert.match(b.account, /^\d+$/);
  x.inspect(db => db.exec("CREATE TRIGGER invite_member_failure BEFORE INSERT ON theater_room_members WHEN NEW.account='" + b.account + "' BEGIN SELECT RAISE(ABORT,'isolated invite membership failure'); END"));
  try {
    denied(await x.act(b, 'accept', sent.invitation.id, requestId), 500);
    assert.deepEqual(x.profile(b), before); assert.equal(x.row('SELECT status FROM theater_invitations WHERE id=?', sent.invitation.id).status, 'pending');
    assert.equal(x.row('SELECT revision FROM theater_invitation_versions WHERE account=?', b.account).revision, version);
    assert.equal(x.row('SELECT count(*) n FROM theater_invitation_actions WHERE account=? AND request_id=?', b.account, requestId).n, 0);
    assert.equal(x.row('SELECT count(*) n FROM theater_room_members WHERE account=?', b.account).n, 0);
  } finally {x.inspect(db => db.exec('DROP TRIGGER invite_member_failure'));}
  const accepted = ok(await x.act(b, 'accept', sent.invitation.id, requestId)); assert.equal(accepted.replayed, false); assert.equal(accepted.invitation.status, 'accepted'); assert.equal(accepted.theater.room.id, room.id);
  assert.deepEqual(economic(x.profile(b)), economic(before)); assert.equal(x.row("SELECT count(*) n FROM theater_invitation_actions WHERE action='accept'").n, 1);
});

test('accepted SQLite invitations and action receipts survive factory restart; cancelled and accepted replies cannot join twice or recreate departed cast', async t => {
  const x = await fixture(t), {a, b, c, room} = await x.setup(); await x.friends(a, c);
  const sent = ok(await x.invite(a, room, b)), acceptNonce = x.nonce(), accepted = ok(await x.act(b, 'accept', sent.invitation.id, acceptNonce)), other = ok(await x.invite(a, room, c, '10219'));
  ok(await x.act(a, 'cancel', other.invitation.id)); await x.restart();
  const replay = ok(await x.act(b, 'accept', sent.invitation.id, acceptNonce)); assert.equal(replay.replayed, true); assert.equal(replay.receiptId, accepted.receiptId); assert.equal(replay.theater.room.id, room.id);
  denied(await x.act(c, 'accept', other.invitation.id), 409, 'THEATER_INVITE_HANDLED');
  ok(await x.theater(b, {action: 'roomLeave', roomId: room.id}));
  const sameYard = x.profile(b), leftRole = ok(await x.act(b, 'accept', sent.invitation.id, acceptNonce));
  assert.equal(leftRole.replayed, true); assert.equal(leftRole.theater.room.id, room.id); assert.equal(leftRole.theater.room.mine, null); assert.deepEqual(x.profile(b), sameYard);
  x.position(b, {scene: 'mail', visitOwner: '', x: 340, y: 380}); const departed = x.profile(b);
  await x.restart(); const late = ok(await x.act(b, 'accept', sent.invitation.id, acceptNonce)); assert.equal(late.replayed, true); assert.equal(late.theater.room, null); assert.deepEqual(x.profile(b), departed);
  assert.equal(x.row('SELECT count(*) n FROM theater_room_members WHERE account=? AND left_at IS NULL', b.account).n, 0); assert.equal(x.row("SELECT count(*) n FROM theater_invitation_actions WHERE action='accept'").n, 1);
});

test('production WS sends invitation-change signals only to both authenticated accounts, across scenes, and strips IDs, private profiles and callback recipient lists', async t => {
  const x = await fixture(t), {a, b, c, room} = await x.setup(), wa = await x.connect(a), wb = await x.connect(b), wc = await x.connect(c);
  await wa.join('home', 1); await wb.join('book', 1); await wc.join('home', 1);
  const from = [wa, wb, wc].map(ws => ws.packets.length), result = ok(await x.invite(a, room, b));
  for (const [ws, who, index] of [[wa, a, 0], [wb, b, 1]]) {
    const signal = await ws.wait('theater-invitations-updated', p => p.account === who.account, from[index]);
    assert.deepEqual(signal, {type: 'theater-invitations-updated', account: who.account});
  }
  await wc.barrier(); assert.deepEqual(updates(wc, from[2]), []); assert.equal('notifyAccounts' in result, false);
  const secondFrom = [wa, wb, wc].map(ws => ws.packets.length); ok(await x.act(b, 'reject', result.invitation.id));
  await wa.wait('theater-invitations-updated', p => p.account === a.account, secondFrom[0]); await wb.wait('theater-invitations-updated', p => p.account === b.account, secondFrom[1]); await wc.barrier(); assert.deepEqual(updates(wc, secondFrom[2]), []);
  const next = ok(await x.invite(a, room, b)), acceptFrom = [wa, wb, wc].map(ws => ws.packets.length), accepted = ok(await x.act(b, 'accept', next.invitation.id));
  await wa.wait('theater-invitations-updated', p => p.account === a.account, acceptFrom[0]); await wb.wait('theater-invitations-updated', p => p.account === b.account, acceptFrom[1]);
  const ownProfile = await wb.wait('account-profile', p => p.profile.account === b.account && p.profile.scene === 'home' && p.profile.visitOwner === a.account, acceptFrom[1]);
  assert.equal(ownProfile.profile.x, 790); assert.equal(ownProfile.profile.y, 425); assert.equal(accepted.theater.room.mine.roleId, '10220');
  await wc.barrier(); assert.deepEqual(updates(wc, acceptFrom[2]), []); assert.equal(wc.packets.slice(acceptFrom[2]).some(p => p.type === 'account-profile' && p.profile?.account === b.account), false);
  const replayFrom = [wa, wb, wc].map(ws => ws.packets.length); const replay = ok(await x.invite(a, room, b, '10220', result.requestId)); assert.equal(replay.replayed, true);
  await Promise.all([wa, wb, wc].map(ws => ws.barrier())); [wa, wb, wc].forEach((ws, i) => assert.deepEqual(updates(ws, replayFrom[i]), []));
});

test('a lost real-server notification does not undo the committed invitation; an identical HTTP retry confirms the original durable record without another event', async t => {
  const x = await fixture(t), {a, b, room} = await x.setup(), requestId = x.nonce(), originalNotify = x.game.realtime.notifyTheaterInvitations;
  let calls = 0;
  x.game.realtime.notifyTheaterInvitations = async () => {calls++; throw Error('isolated invite notification failure');};
  try {
    const first = ok(await x.invite(a, room, b, '10220', requestId)); assert.equal(first.replayed, false);
    const second = ok(await x.invite(a, room, b, '10220', requestId)); assert.equal(second.replayed, true); assert.equal(second.invitation.id, first.invitation.id); assert.equal(second.receiptId, first.receiptId);
    assert.equal(calls, 1); assert.equal(x.row('SELECT count(*) n FROM theater_invitations').n, 1); assert.equal(x.row('SELECT count(*) n FROM theater_invitation_actions').n, 1);
    assert.equal(ok(await x.request(b)).invitations.incoming[0].id, first.invitation.id);
  } finally {x.game.realtime.notifyTheaterInvitations = originalNotify;}
});

test('WS clients cannot forge invitation signals or writes, and revoked sessions receive no account-only invite notification', async t => {
  const x = await fixture(t), {a, b, c, room} = await x.setup(), wa = await x.connect(a), wb = await x.connect(b), wc = await x.connect(c);
  await wa.join('home'); await wb.join('coffee2'); await wc.join('coffee2');
  const from = [wa, wb, wc].map(ws => ws.packets.length);
  wc.send({type: 'theater-invitations-updated', account: b.account, invitation: {sender: a.account, recipient: b.account}});
  await wc.wait('error', p => p.code === 'packet', from[2]);
  wc.send({type: 'theater-invitation', action: 'invite', roomId: room.id, target: b.account, roleId: '10220', requestId: x.nonce()});
  await wc.barrier(); await wa.barrier(); await wb.barrier();
  [wa, wb, wc].forEach((ws, i) => assert.deepEqual(updates(ws, from[i]), [])); assert.equal(x.row('SELECT count(*) n FROM theater_invitations').n, 0);
  const closed = new Promise(resolveResult => wb.ws.once('close', code => resolveResult(code))); ok(await x.request(b, '/api/logout', {body: {}})); assert.equal(await closed, 4001);
  const stoppedAt = wb.packets.length, sent = ok(await x.invite(a, room, b)); await wa.wait('theater-invitations-updated', p => p.account === a.account);
  assert.deepEqual(updates(wb, stoppedAt), []); assert.equal(sent.invitation.recipient.account, b.account); denied(await x.request(b), 401);
  // A genuinely fresh authenticated session can retrieve the durable pending
  // invitation; socket existence is never treated as the stored inbox.
  b.cookie = 'box_session=' + x.game.store.createSession(b.account).token;
  assert.equal(ok(await x.request(b)).invitations.incoming[0].id, sent.invitation.id);
});

async function assertJoinedInvitation(x, b, room) {
  const session = ok(await x.request(b, '/api/session'));
  assert.equal(session.profile.scene, 'home', 'stale WS scope cannot overwrite the committed accepted scene');
  assert.equal(session.profile.server, 1); assert.equal(session.profile.visitOwner, room.owner.account);
  assert.equal(session.profile.x, 790, 'stale WS coordinates cannot overwrite the committed stage entry'); assert.equal(session.profile.y, 425);
  const state = ok(await x.state(b));
  assert.equal(state.theater.room?.id, room.id, 'accepted member must retain the shared room');
  assert.equal(state.theater.room?.mine?.account, b.account); assert.equal(state.theater.room?.mine?.roleId, '10220');
}

test('accepted invitation handoff rejects a stale coffee2 forced move without reverting scene or releasing the new theater role', async t => {
  const x = await fixture(t), {a, b, room} = await x.setup(), wb = await x.connect(b), old = await wb.join('coffee2');
  const sent = ok(await x.invite(a, room, b)), from = wb.packets.length, accepted = ok(await x.act(b, 'accept', sent.invitation.id));
  assert.equal(accepted.profile.scene, 'home'); assert.equal(accepted.profile.x, 790); assert.equal(accepted.theater.room.mine.roleId, '10220');
  await wb.wait('account-profile', p => p.profile.scene === 'home' && p.profile.visitOwner === a.account, from);
  const requestId = x.nonce(), oldMoveFrom = wb.packets.length;
  wb.send({type: 'move', x: old.self.x + 10, y: old.self.y, direction: old.self.direction, moving: false, requestId});
  await wb.barrier(); await assertJoinedInvitation(x, b, room);
  assert.equal(wb.packets.slice(oldMoveFrom).some(p => p.type === 'movement-saved' && p.requestId === requestId), false, 'old-room position is never acknowledged as saved');
  assert.equal(x.row('SELECT status FROM theater_invitations WHERE id=?', sent.invitation.id).status, 'accepted');
});

test('accepted invitation handoff also protects same-home same-owner coordinates when the old websocket disconnects before its new join', async t => {
  const x = await fixture(t), {a, b, room} = await x.setup(), wb = await x.connect(b);
  await wb.join('home', 1, a.account);
  assert.equal(x.profile(b).x, 512, 'old home visitor position differs from stage entry');
  const sent = ok(await x.invite(a, room, b)), from = wb.packets.length; ok(await x.act(b, 'accept', sent.invitation.id));
  await wb.wait('account-profile', p => p.profile.x === 790 && p.profile.visitOwner === a.account, from);
  // Observe the real server-side remove after force-save, rather than assuming
  // the client close event proves that the server has processed disconnect.
  const originalRecord = x.game.store.recordPresence;
  let resolveRemoved, rejectRemoved;
  const removed = new Promise((resolveResult, reject) => {resolveRemoved = resolveResult; rejectRemoved = reject;});
  const timer = setTimeout(() => rejectRemoved(Error('server-side websocket removal not observed')), 3000);
  x.game.store.recordPresence = function (...args) {
    const result = originalRecord.apply(this, args);
    if (args[0] === b.account && args[1] === false) resolveRemoved();
    return result;
  };
  try {
    const clientClosed = new Promise(resolveResult => wb.ws.once('close', resolveResult));
    wb.ws.close(); await Promise.all([clientClosed, removed]);
  } finally {clearTimeout(timer); x.game.store.recordPresence = originalRecord;}
  await assertJoinedInvitation(x, b, room);
  assert.equal(x.row('SELECT status FROM theater_invitations WHERE id=?', sent.invitation.id).status, 'accepted');
});

test('accepted invitation handoff restores the server stage entry on the next exact-owner home join rather than defaulting to 512,400', async t => {
  const x = await fixture(t), {a, b, room} = await x.setup(), wb = await x.connect(b);
  await wb.join('home', 1, b.account);
  const sent = ok(await x.invite(a, room, b)), from = wb.packets.length; ok(await x.act(b, 'accept', sent.invitation.id));
  await wb.wait('account-profile', p => p.profile.x === 790 && p.profile.visitOwner === a.account, from);
  const joined = await wb.join('home', 1, a.account);
  assert.equal(joined.self.owner, a.account); assert.equal(joined.self.x, 790); assert.equal(joined.self.y, 425);
  await assertJoinedInvitation(x, b, room);
});
