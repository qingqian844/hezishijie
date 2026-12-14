const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
// Reuse the unchanged theater transport/DOM fixture without running its tests.
const fixtureSource=fs.readFileSync(path.join(__dirname,'theater-client.test.cjs'),'utf8');
const fixtureContext={require:id=>id==='node:test'?()=>{}:require(id),__dirname,console,setImmediate};
vm.runInNewContext(fixtureSource+'\nglobalThis.harness={setup,sharedState,settle,label};',fixtureContext);
const {setup,sharedState,settle,label}=fixtureContext.harness;
function adapter(e,ready=Promise.resolve(true)){
 const created=[],updates=[],disposed=[];
 e.context.BoxTheaterAvatar={ready:()=>ready,create(options){if(!['10219','10220','10221','10222','10223'].includes(options.roleId))return null;const node=e.document.createElement('div');node.className='sprite theater-native-avatar';node.options={...options};created.push(node);return node;},update(node,options){updates.push({node,...options});return true;},dispose(node){if(!node)return false;disposed.push(node);node.dataset.disposed='true';return true;}};
 return {created,updates,disposed};
}
async function createStage(){const {theaterCatalog}=await import('../server/theater-catalog.mjs'),catalog=theaterCatalog(),e=setup(catalog),a=adapter(e);e.profile.skin='#719fdc';const state=sharedState(catalog,{phase:'performing'});state.room.actors[0].skin='#ignored-own-snapshot';state.room.actors[1].skin='#ef7da1';await e.load(state);await settle();return {catalog,e,a,state};}
const actor=(e,account)=>e.get('[data-account="'+account+'"]');
const sprite=(e,account)=>actor(e,account).querySelector('.theater-native-avatar');
test('shared actors and preparation cards use their own skins and old APIs leave peers unknown',async()=>{
 const {catalog,e,a,state}=await createStage();assert.equal(sprite(e,'REAL-1').options.skin,'#719fdc');assert.equal(sprite(e,'REAL-2').options.skin,'#ef7da1');
 assert.equal(e.requests.length,2);assert.equal(e.profile.coins,3000);assert.deepEqual(Array.from(e.profile.inventory.caps),[]);
 const next=sharedState(catalog,{phase:'lobby'});delete next.room.actors[1].skin;const read=e.api.refresh();await settle();e.ack(e.requests[2],next);await read;
 const peerCard=e.get('.theater-lobby-cards').children.find(card=>card.dataset.role==='10220');assert.equal(peerCard.querySelector('.theater-native-avatar').options.skin,undefined);
 assert.ok(a.disposed.includes(spriteFrom(a.created,'#ef7da1')));assert.equal(e.requests.length,3);
 function spriteFrom(nodes,skin){return nodes.find(node=>node.options.skin===skin);}
});
test('polls reuse the actual stage wrappers and sprites while color changes update that same actor',async()=>{
 const {e,a,state}=await createStage(),own=actor(e,'REAL-1'),peer=actor(e,'REAL-2'),ownSprite=sprite(e,'REAL-1'),peerSprite=sprite(e,'REAL-2');
 state.room.actors[1].skin='#52b982';state.room.actors[1].pose='dance';const read=e.api.refresh();await settle();e.ack(e.requests[2],state);await read;
 assert.equal(actor(e,'REAL-1'),own);assert.equal(actor(e,'REAL-2'),peer);assert.equal(sprite(e,'REAL-1'),ownSprite);assert.equal(sprite(e,'REAL-2'),peerSprite);
 assert.equal(a.disposed.includes(peerSprite),false);assert.equal(a.updates.filter(row=>row.node===peerSprite).at(-1).skin,'#52b982');assert.equal(a.updates.filter(row=>row.node===peerSprite).at(-1).pose,'dance');
 assert.ok(a.created.filter(node=>node.options.roleId==='10220').length===1);assert.equal(e.requests.length,3);assert.ok(e.requests.every(row=>row.options.method!=='POST'));
});
test('interpolated movement updates the persistent renderer during an in-flight read without extra writes',async()=>{
 const {e,a,state}=await createStage(),peer=sprite(e,'REAL-2');state.room.actors[1].path={from:{x:560,y:400},to:{x:760,y:400},startedAt:100000,endsAt:110000};
 const read=e.api.refresh();await settle();e.ack(e.requests[2],state);await read;e.tick(5000);await settle();
 assert.equal(actor(e,'REAL-2').style.left,'660px');assert.equal(sprite(e,'REAL-2'),peer);assert.equal(a.updates.filter(row=>row.node===peer).at(-1).moving,true);assert.equal(a.updates.filter(row=>row.node===peer).at(-1).path,state.room.actors[1].path);
 e.tick(5000);await settle();assert.equal(actor(e,'REAL-2').style.left,'760px');assert.equal(a.updates.filter(row=>row.node===peer).at(-1).moving,false);assert.ok(e.requests.every(row=>row.options.method!=='POST'));
});
test('membership removal and scene departure dispose only removed actors and late reads cannot restore them',async()=>{
 const {e,a,state}=await createStage(),peer=sprite(e,'REAL-2'),mine=sprite(e,'REAL-1');const changed={...state,room:{...state.room,actors:state.room.actors.filter(member=>member.account!=='REAL-2')}};
 const read=e.api.refresh();await settle();e.ack(e.requests[2],changed);await read;assert.equal(actor(e,'REAL-2'),null);assert.ok(a.disposed.includes(peer));assert.equal(a.disposed.includes(mine),false);
 e.tick(1000);await settle();const late=e.requests[3];e.scene();assert.ok(a.disposed.includes(mine));assert.equal(e.api.visible,false);assert.equal(e.requests[4].options.body.action,'roomLeave');e.ack(late,state);await settle();assert.equal(e.get('#theaterLayer'),null);
});
test('late asset readiness after closure never remounts or performs a business request',async()=>{
 const {theaterCatalog}=await import('../server/theater-catalog.mjs'),catalog=theaterCatalog(),e=setup(catalog);let resolve;const a=adapter(e,new Promise(r=>{resolve=r;}));await e.load(sharedState(catalog,{phase:'performing'}));assert.equal(a.created.length,0);e.scene();const count=e.requests.length;resolve(true);await settle();assert.equal(e.api.visible,false);assert.equal(e.get('#theaterLayer'),null);assert.equal(a.created.length,0);assert.equal(e.requests.length,count);
});
test('confirmed actor departure during Chinese composition disposes the actor while preserving the same input',async()=>{
 const {e,a,state}=await createStage(),peer=sprite(e,'REAL-2'),input=e.get('.theater-chat-input');input.focus();input.emit('compositionstart');input.value='正在输入中文';
 const read=e.api.refresh();await settle();e.ack(e.requests[2],{...state,room:{...state.room,actors:state.room.actors.filter(member=>member.account!=='REAL-2')}});await read;
 assert.equal(e.get('.theater-chat-input'),input);assert.equal(e.document.activeElement,input);assert.ok(a.disposed.includes(peer));assert.equal(actor(e,'REAL-2'),null);
 input.emit('compositionend');assert.equal(e.get('.theater-chat-input').value,'正在输入中文');assert.equal(actor(e,'REAL-2'),null);assert.equal(e.requests.length,3);
});
test('confirmed room replacement during composition disposes all prior-room sprites without replacing the input',async()=>{
 const {e,a,state}=await createStage(),mine=sprite(e,'REAL-1'),peer=sprite(e,'REAL-2'),input=e.get('.theater-chat-input');input.focus();input.emit('compositionstart');
 const read=e.api.refresh();await settle();e.ack(e.requests[2],{...state,room:{...state.room,id:'next-confirmed-room'}});await read;
 assert.equal(e.get('.theater-chat-input'),input);assert.ok(a.disposed.includes(mine));assert.ok(a.disposed.includes(peer));assert.equal(actor(e,'REAL-1'),null);
 input.emit('compositionend');assert.notEqual(sprite(e,'REAL-1'),mine);assert.equal(e.requests.length,3);
});
// Exercise the generic theater callers with real role identities, not added business actions.
function threeCostumeState(catalog, { phase = 'performing', npcGrandmother = false } = {}) {
  const state = sharedState(catalog, { phase });
  state.room.actors[0] = { ...state.room.actors[0], roleId: '10219', skin: '#ignored-own-snapshot', pose: 'wave' };
  state.room.actors[1] = { ...state.room.actors[1], roleId: '10221', skin: '#ef7da1', pose: 'dance' };
  const grandmother = { roleId: '10222', visible: true, position: { x: 690, y: 415 }, path: { from: { x: 690, y: 415 }, to: { x: 690, y: 415 }, startedAt: 100000, endsAt: 100000 }, pose: 'stand', text: '' };
  if (!npcGrandmother) state.room.actors.push({ ...grandmother, account: 'REAL-3', name: '真正的外婆演员', ready: true });
  state.room.mine.roleId = '10219'; state.room.npcs = npcGrandmother ? [{ ...grandmother, pose: 'perform' }] : [];
  return state;
}
async function createThreeCostumeStage(options) {
  const { theaterCatalog } = await import('../server/theater-catalog.mjs'), catalog = theaterCatalog(), e = setup(catalog), a = adapter(e);
  e.profile.skin = '#719fdc'; const state = threeCostumeState(catalog, options), beforeProfile = JSON.stringify(e.profile); await e.load(state); await settle();
  return { e, a, state, beforeProfile };
}

test('all three occupied preparation cards and their shared stage use actual role and skin without wardrobe writes', async () => {
  const { e, a, state, beforeProfile } = await createThreeCostumeStage({ phase: 'lobby' });
  const cards = e.get('.theater-lobby-cards'); const previews = [];
  for (const [roleId, skin] of [['10219', '#719fdc'], ['10221', '#ef7da1'], ['10222', undefined]]) {
    const card = cards.children.find(node => node.dataset.role === roleId), preview = card.querySelector('.theater-native-avatar');
    assert.equal(preview.options.roleId, roleId); assert.equal(preview.options.skin, skin); previews.push(preview);
  }
  const next = { ...state, room: { ...state.room, phase: 'performing' } }, read = e.api.refresh(); await settle(); e.ack(e.requests[2], next); await read;
  for (const [account, roleId, skin] of [['REAL-1', '10219', '#719fdc'], ['REAL-2', '10221', '#ef7da1'], ['REAL-3', '10222', undefined]]) {
    assert.equal(sprite(e, account).options.roleId, roleId); assert.equal(sprite(e, account).options.skin, skin);
    assert.ok(a.updates.some(row => row.node === sprite(e, account) && row.skin === skin));
  }
  assert.ok(previews.every(node => a.disposed.includes(node))); assert.equal(JSON.stringify(e.profile), beforeProfile);
  assert.equal(e.requests.length, 3); assert.ok(e.requests.every(row => row.options.method !== 'POST'));
});

test('new role stage nodes survive polls and composition while confirmed departures clean only their actors', async () => {
  const { e, a, state, beforeProfile } = await createThreeCostumeStage(), accounts = ['REAL-1', 'REAL-2', 'REAL-3'];
  const wrappers = accounts.map(account => actor(e, account)), sprites = accounts.map(account => sprite(e, account));
  state.room.actors[1].skin = '#52b982'; state.room.actors[1].path = { from: { x: 560, y: 400 }, to: { x: 660, y: 400 }, startedAt: 100000, endsAt: 110000 };
  const read = e.api.refresh(); await settle(); e.ack(e.requests[2], state); await read;
  accounts.forEach((account, index) => { assert.equal(actor(e, account), wrappers[index]); assert.equal(sprite(e, account), sprites[index]); assert.equal(a.disposed.includes(sprites[index]), false); });
  assert.equal(a.updates.filter(row => row.node === sprites[1]).at(-1).skin, '#52b982'); assert.equal(a.updates.filter(row => row.node === sprites[1]).at(-1).path, state.room.actors[1].path);
  const input = e.get('.theater-chat-input'); input.focus(); input.value = '三角色中文草稿'; input.emit('input'); input.emit('compositionstart');
  const removed = { ...state, room: { ...state.room, actors: state.room.actors.filter(member => member.account === 'REAL-1') } }, removeRead = e.api.refresh(); await settle(); e.ack(e.requests[3], removed); await removeRead;
  assert.equal(e.get('.theater-chat-input'), input); assert.equal(e.document.activeElement, input); assert.equal(actor(e, 'REAL-2'), null); assert.equal(actor(e, 'REAL-3'), null);
  assert.ok(a.disposed.includes(sprites[1])); assert.ok(a.disposed.includes(sprites[2])); assert.equal(a.disposed.includes(sprites[0]), false);
  input.emit('compositionend'); assert.equal(e.get('.theater-chat-input').value, '三角色中文草稿'); assert.equal(sprite(e, 'REAL-1'), sprites[0]);
  assert.equal(JSON.stringify(e.profile), beforeProfile); assert.ok(e.requests.every(row => row.options.method !== 'POST'));
  e.scene(); assert.ok(a.disposed.includes(sprites[0])); assert.equal(e.get('#theaterLayer'), null); assert.equal(e.requests.at(-1).options.body.action, 'roomLeave');
});

test('an explicit grandmother NPC is replaced by the real player without tint leakage or retained NPC state', async () => {
  const { e, a, state, beforeProfile } = await createThreeCostumeStage({ npcGrandmother: true });
  const npcWrapper = e.get('[data-npc="10222"]'), npc = npcWrapper.querySelector('.theater-native-avatar'), own = sprite(e, 'REAL-1'), hunter = sprite(e, 'REAL-2');
  assert.equal(npc.options.roleId, '10222'); assert.equal(npc.options.npc, true); assert.equal(npc.options.skin, undefined);
  assert.equal(a.updates.filter(row => row.node === npc).at(-1).pose, 'perform');
  const grandmother = { ...state.room.npcs[0], account: 'REAL-3', name: '真正的外婆演员', skin: '#8c6ab8', ready: true, pose: 'wave' };
  const next = { ...state, room: { ...state.room, actors: [...state.room.actors, grandmother], npcs: [] } }, read = e.api.refresh(); await settle(); e.ack(e.requests[2], next); await read;
  assert.equal(e.get('[data-npc="10222"]'), null); assert.ok(a.disposed.includes(npc)); assert.notEqual(sprite(e, 'REAL-3'), npc);
  assert.equal(sprite(e, 'REAL-3').options.roleId, '10222'); assert.equal(sprite(e, 'REAL-3').options.npc, false); assert.equal(sprite(e, 'REAL-3').options.skin, '#8c6ab8');
  assert.equal(a.updates.filter(row => row.node === sprite(e, 'REAL-3')).at(-1).pose, 'wave'); assert.equal(sprite(e, 'REAL-1'), own); assert.equal(sprite(e, 'REAL-2'), hunter);
  assert.equal(JSON.stringify(e.profile), beforeProfile); assert.equal(e.requests.length, 3); assert.ok(e.requests.every(row => row.options.method !== 'POST'));
});

// Role preview contracts exercise actual theater callers; the existing10-case fixture/stub remains untouched.
async function previewEnvironment({ phase = 'lobby', other = false, ready = Promise.resolve(true), roleId = '10223', catalog: supplied, captureProfile = false } = {}) {
  const { theaterCatalog } = await import('../server/theater-catalog.mjs'), catalog = supplied || theaterCatalog(), e = setup(catalog), a = adapter(e, ready), profileEvents = [];
  if (captureProfile) {
    const register = e.context.addEventListener;
    e.context.addEventListener = (name, callback) => { if (name === 'box:profile') profileEvents.push(callback); return register(name, callback); };
  }
  e.profile.skin = '#d078b4';
  const state = sharedState(catalog, { phase, other }); state.room.mine.roleId = roleId; state.room.actors[0].roleId = roleId;
  state.room.actors[0].skin = '#ignored-own-snapshot';
  const beforeProfile = JSON.stringify(e.profile); await e.load(state); await settle();
  return { catalog, e, a, state, beforeProfile, profileEvents };
}
const previewCard = (e, roleId) => e.get('.theater-lobby-cards').children.find(card => card.dataset.role === roleId);
const myIllustration = e => e.get('.theater-my-role').querySelector('.theater-role-art');
const plainBody = request => JSON.parse(JSON.stringify(request.options.body));
async function previewRead(e, state) {
  const count = e.requests.length, read = e.api.refresh(); await settle(); const request = e.requests[count];
  assert.equal(request.url, '/api/theater'); assert.notEqual(request.options.method, 'POST'); e.ack(request, state); await read; await settle(); return request;
}

test('the shared toolbar is a yellow role illustration while real stage actors retain provided and unknown skin', async () => {
  const { e, a, state } = await previewEnvironment({ phase: 'performing', other: true });
  const mine = sprite(e, 'REAL-1'), peer = sprite(e, 'REAL-2'), illustration = myIllustration(e), preview = illustration.querySelector('.theater-native-avatar');
  assert.equal(mine.options.skin, '#d078b4'); assert.equal(peer.options.skin, undefined);
  assert.equal(illustration.dataset.portraitPurpose, 'role-illustration'); assert.equal(preview.options.skin, '#fcbf14'); assert.notEqual(preview.options.npc, true);
  assert.notEqual(preview, mine); assert.equal(preview.options.roleId, '10223');
  e.profile.skin = '#62b982'; await previewRead(e, state);
  assert.equal(sprite(e, 'REAL-1'), mine); assert.equal(sprite(e, 'REAL-2'), peer);
  assert.equal(a.updates.filter(row => row.node === mine).at(-1).skin, '#62b982'); assert.equal(a.updates.filter(row => row.node === peer).at(-1).skin, undefined);
  assert.equal(myIllustration(e).querySelector('.theater-native-avatar').options.skin, '#fcbf14');
  assert.ok(a.disposed.includes(preview)); assert.equal(a.disposed.includes(mine), false); assert.ok(e.requests.every(row => row.options.method !== 'POST'));
});

test('late, failed and unsupported native previews keep static fallback without coloring occupied preparation cards yellow', async () => {
  let resolve; const late = await previewEnvironment({ phase: 'performing', ready: new Promise(r => { resolve = r; }) });
  assert.equal(myIllustration(late.e).dataset.portraitPurpose, 'role-illustration'); assert.equal(myIllustration(late.e).querySelector('.theater-native-avatar'), null);
  assert.equal(late.a.created.length, 0); resolve(true); await settle();
  assert.equal(myIllustration(late.e).querySelector('.theater-native-avatar').options.skin, '#fcbf14'); assert.equal(sprite(late.e, 'REAL-1').options.skin, '#d078b4'); assert.equal(late.e.requests.length, 2);
  const failed = await previewEnvironment({ phase: 'performing', ready: Promise.resolve(false) });
  assert.equal(myIllustration(failed.e).dataset.portraitPurpose, 'role-illustration'); assert.equal(myIllustration(failed.e).querySelector('.theater-native-avatar'), null); assert.equal(failed.a.created.length, 0);
  const prep = await previewEnvironment();
  assert.equal(prep.e.get('.theater-lobby-actor').querySelector('.theater-native-avatar').options.skin, '#d078b4');
  assert.equal(previewCard(prep.e, '10223').querySelector('.theater-native-avatar').options.skin, '#d078b4');
  const catalog = JSON.parse(JSON.stringify(prep.catalog)), unsupported = setup(catalog), a = adapter(unsupported);
  unsupported.profile.skin = '#d078b4'; const state = sharedState(catalog, { phase: 'performing', other: false });
  state.room.storyId = 'ugly-dragon'; state.room.mine.roleId = '10230'; state.room.actors[0].roleId = '10230'; state.room.npcs = []; state.room.cue = { ...catalog.stories[1].acts[0].cues[0], act: 0, sceneId: 1028 };
  await unsupported.load(state); await settle();
  assert.equal(myIllustration(unsupported).dataset.portraitPurpose, 'role-illustration'); assert.equal(myIllustration(unsupported).querySelector('.theater-native-avatar'), null); assert.equal(a.created.length, 0);
});

test('the three observed headwear-only preparation roles use static head images independently of the native bank', async () => {
  for (const roleId of ['10223', '10219']) {
    const { e, a, beforeProfile } = await previewEnvironment({ roleId, ready: Promise.resolve(false) });
    for (const [id, src] of [['10220', '/legacy/life/episode2/theater-wolf-head-front-v1.png'], ['10222', '/legacy/life/episode2/theater-grandmother-hair-v1.png']]) {
      const card = previewCard(e, id), head = card.querySelector('.theater-vacant-costume');
      assert.ok(head); assert.ok(head.dataset.vacantCostume); assert.equal(head.querySelector('img').getAttribute('src'), src);
      assert.equal(head.querySelector('.theater-native-avatar'), null); assert.equal(head.querySelector('.box'), null); assert.equal(head.querySelector('.foot'), null);
      assert.match(card.textContent, /无扮演者/); assert.equal(label(e, '邀请伙伴扮演' + (id === '10220' ? '大灰狼' : '外婆')).disabled, false);
    }
    if (roleId !== '10219') {
      const hood=previewCard(e,'10219').querySelector('.theater-vacant-costume');
      assert.equal(hood.querySelector('img').getAttribute('src'),'/legacy/life/episode2/theater-red-hood-back-v1.png');
      assert.equal(hood.querySelector('.theater-native-avatar'),null);
    }
    for (const id of ['10221', '10223'].filter(id => id !== roleId)) {
      const art = previewCard(e, id).querySelector('.theater-role-art'); assert.equal(art.querySelector('img'), null); assert.equal(art.dataset.vacantCostume, undefined);
    }
    assert.equal(a.created.length, 0); assert.equal(e.requests.length, 2); assert.equal(JSON.stringify(e.profile), beforeProfile);
  }
});

test('vacant, occupied and released previews follow acknowledged role changes without altering ready or start writes', async () => {
  const { e, a, state, catalog, beforeProfile } = await previewEnvironment();
  const join = label(e, '改演大灰狼'); join.click(); join.click();
  assert.deepEqual(plainBody(e.requests[2]), { action: 'roomJoin', storyId: 'red-riding-hood', roleId: '10220' }); assert.equal(e.requests.length, 3);
  assert.ok(previewCard(e, '10220').querySelector('.theater-vacant-costume'));
  const joined = sharedState(catalog, { other: false }); joined.room.mine.roleId = '10220'; joined.room.actors[0].roleId = '10220';
  e.ack(e.requests[2], joined); await settle(); const wolf = previewCard(e, '10220').querySelector('.theater-native-avatar');
  assert.equal(wolf.options.skin, '#d078b4'); assert.equal(previewCard(e, '10220').querySelector('.theater-vacant-costume'), null); assert.equal(label(e, '角色大灰狼已参演').disabled, true);
  label(e, '改演一棵树').click(); assert.deepEqual(plainBody(e.requests[3]), { action: 'roomJoin', storyId: 'red-riding-hood', roleId: '10223' }); e.ack(e.requests[3], state); await settle();
  assert.ok(a.disposed.includes(wolf)); assert.ok(previewCard(e, '10220').querySelector('.theater-vacant-costume'));
  const grandmother = { ...state.room.actors[0], account: 'REAL-3', name: '真实外婆', roleId: '10222' }; delete grandmother.skin;
  await previewRead(e, { ...state, room: { ...state.room, actors: [...state.room.actors, grandmother] } });
  const grandma = previewCard(e, '10222').querySelector('.theater-native-avatar'); assert.equal(grandma.options.skin, undefined);
  await previewRead(e, state); assert.ok(a.disposed.includes(grandma)); assert.ok(previewCard(e, '10222').querySelector('.theater-vacant-costume'));
  let count = e.requests.length; label(e, '切换角色准备').click(); assert.deepEqual(plainBody(e.requests[count]), { action: 'roomReady', roomId: state.room.id, ready: false });
  const unready = { ...state, room: { ...state.room, mine: { ...state.room.mine, ready: false }, actors: state.room.actors.map(member => ({ ...member, ready: false })) } };
  e.ack(e.requests[count], unready); await settle(); assert.equal(label(e, '开始当前剧目').disabled, true);
  count = e.requests.length; label(e, '切换角色准备').click(); assert.deepEqual(plainBody(e.requests[count]), { action: 'roomReady', roomId: state.room.id, ready: true }); e.ack(e.requests[count], state); await settle();
  count = e.requests.length; const start = label(e, '开始当前剧目'); start.click(); start.click(); assert.deepEqual(plainBody(e.requests[count]), { action: 'roomStart', roomId: state.room.id }); assert.equal(e.requests.length, count + 1);
  e.ack(e.requests[count], { ...state, room: { ...state.room, phase: 'performing' } }); await settle();
  assert.equal(myIllustration(e).querySelector('.theater-native-avatar').options.skin, '#fcbf14'); assert.equal(JSON.stringify(e.profile), beforeProfile);
});

test('failed head graphics restore their old atlas once and late errors cannot alter a newly occupied card', async () => {
  const { e, a, state, beforeProfile } = await previewEnvironment(), requests = e.requests.length, created = a.created.length;
  const card = previewCard(e, '10220'), head = card.querySelector('.theater-vacant-costume'), image = head.querySelector('img'), background = head.style.backgroundPosition;
  image.emit('error'); assert.equal(card.querySelector('.theater-vacant-costume'), null); assert.equal(head.dataset.vacantCostume, undefined); assert.equal(head.children.length, 0); assert.equal(head.style.backgroundPosition, background);
  image.emit('error'); assert.equal(head.children.length, 0); assert.equal(e.requests.length, requests); assert.equal(a.created.length, created);
  const grandmaHead = previewCard(e, '10222').querySelector('.theater-vacant-costume'), lateImage = grandmaHead.querySelector('img');
  const member = { ...state.room.actors[0], account: 'REAL-3', roleId: '10222', name: '真实外婆', skin: '#62b982' };
  await previewRead(e, { ...state, room: { ...state.room, actors: [...state.room.actors, member] } });
  const occupied = previewCard(e, '10222'), person = occupied.querySelector('.theater-native-avatar'), count = e.requests.length;
  lateImage.emit('error'); lateImage.emit('load'); assert.equal(previewCard(e, '10222'), occupied); assert.equal(occupied.querySelector('.theater-native-avatar'), person); assert.equal(person.options.skin, '#62b982');
  assert.equal(a.disposed.includes(person), false); assert.equal(e.requests.length, count); assert.equal(JSON.stringify(e.profile), beforeProfile);
});

test('illustration redraw and composition cleanup preserve stage-owned resource nodes while account change disposes private previews', async () => {
  const { e, a, state, profileEvents } = await previewEnvironment({ phase: 'performing', other: true, captureProfile: true });
  const mine = sprite(e, 'REAL-1'), peer = sprite(e, 'REAL-2'), first = myIllustration(e).querySelector('.theater-native-avatar');
  // This is a caller-owned native resource sentinel, not a simulated GIF decoder or action implementation.
  const gif = e.document.createElement('img'), originalSet = gif.setAttribute; let srcWrites = 0;
  gif.setAttribute = function(name, value) { if (name === 'src') srcWrites++; return originalSet.call(this, name, value); };
  gif.setAttribute('src', '/legacy/wear/avatar/gifAni/color_dance.gif'); mine.append(gif);
  state.room.actors[0].pose = 'dance'; await previewRead(e, state);
  assert.ok(a.disposed.includes(first)); assert.equal(sprite(e, 'REAL-1'), mine); assert.ok(mine.children.includes(gif)); assert.equal(srcWrites, 1); assert.equal(a.disposed.includes(mine), false);
  const input = e.get('.theater-chat-input'), beforeComposition = myIllustration(e).querySelector('.theater-native-avatar'); input.focus(); input.value = '角色示意中文草稿'; input.emit('input'); input.emit('compositionstart');
  const onlyMine = { ...state, room: { ...state.room, actors: state.room.actors.filter(member => member.account === 'REAL-1') } }; await previewRead(e, onlyMine);
  assert.equal(e.get('.theater-chat-input'), input); assert.equal(e.document.activeElement, input); assert.ok(a.disposed.includes(peer)); assert.equal(a.disposed.includes(beforeComposition), false);
  input.emit('compositionend'); assert.equal(e.get('.theater-chat-input').value, '角色示意中文草稿'); assert.ok(a.disposed.includes(beforeComposition)); assert.equal(sprite(e, 'REAL-1'), mine); assert.ok(mine.children.includes(gif)); assert.equal(srcWrites, 1);
  const last = myIllustration(e).querySelector('.theater-native-avatar'), nextProfile = { ...e.profile, account: 'REAL-NEXT', name: '下一个真实账号' }, count = e.requests.length;
  e.context.BoxAPI.getProfile = () => nextProfile; assert.equal(profileEvents.length, 1); profileEvents[0]({ detail: nextProfile });
  assert.equal(e.get('#theaterLayer'), null); assert.ok(a.disposed.includes(last)); assert.ok(a.disposed.includes(mine)); assert.equal(e.requests.length, count);
});

test('illustrations do not change caption focus, cue writes or action entrances and unknown role keys never make garment URLs', async () => {
  const { e, state, catalog } = await previewEnvironment({ phase: 'performing' });
  const say = label(e, '演出这句台词'); assert.equal(say.disabled, false); say.click(); say.click();
  assert.deepEqual(plainBody(e.requests[2]), { action: 'roomAct', roomId: state.room.id, cueId: state.room.cue.id }); assert.equal(e.requests.length, 3);
  e.ack(e.requests[2], state); await settle();
  const noLine = { ...state, room: { ...state.room, cue: { ...state.room.cue, text: null } } }; await previewRead(e, noLine);
  const count = e.requests.length; label(e, '填写舞台台词').click(); assert.equal(e.document.activeElement, e.get('.theater-chat-input')); assert.equal(e.requests.length, count);
  label(e, '舞台快捷语').click(); assert.equal(e.requests.length, count); label(e, '舞台舞台动作').click();
  assert.deepEqual(plainBody(e.requests[count]), { action: 'roomPose', roomId: state.room.id, pose: 'dance' }); e.ack(e.requests[count], noLine); await settle();
  const altered = JSON.parse(JSON.stringify(catalog)); altered.stories[1].roles.push(...['constructor', '__proto__', 'UNKNOWN'].map(id => ({ id, name: id, artIndex: 5, description: 'untrusted role key' })));
  const unknown = setup(altered), a = adapter(unknown), room = sharedState(altered, { other: false }); room.room.storyId = 'ugly-dragon'; room.room.mine.roleId = '10230'; room.room.actors[0].roleId = '10230'; room.room.npcs = [];
  await unknown.load(room); await settle();
  for (const id of ['constructor', '__proto__', 'UNKNOWN']) {
    const card = previewCard(unknown, id); assert.ok(card); assert.equal(card.querySelector('.theater-vacant-costume'), null); assert.equal(card.querySelector('img'), null); assert.equal(card.querySelector('.theater-native-avatar'), null);
  }
  assert.equal(a.created.length, 0); assert.equal(unknown.requests.length, 2); assert.ok(unknown.requests.every(request => request.options.method !== 'POST'));
});
