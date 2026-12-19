const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const publicDir = path.resolve(__dirname, '../public');
const legacyDir = path.join(publicDir, 'legacy');
const read = name => fs.readFileSync(path.join(legacyDir, name), 'utf8');

// Execute the shipped registrations; do not duplicate their route table.
function configuration() {
  const context = {document: {}, addEventListener() {}};
  context.window = context;
  vm.createContext(context);
  for (const file of ['local-scenes.js', 'local-travel.js', 'local-travel-routes.js', 'local-loading.js']) {
    vm.runInContext(read(file), context, {filename: file});
  }
  const match = read('local-game.js').match(/const mapPoints\s*=\s*(\[[^\n]+\]);/);
  assert.ok(match, 'the game must declare its world-map choices');
  const choices = vm.runInNewContext(match[1]);
  return {context, choices: Array.from(choices, row => String(row[0]))};
}

function asset(url) {
  assert.equal(typeof url, 'string');
  assert.match(url, /^\/(?:legacy|map)\//, 'travel assets must stay on the local game origin');
  // Cache versions identify network responses, never on-disk filenames.
  const resource=new URL(url,'http://localhost');
  assert.equal(resource.origin,'http://localhost');
  assert.match(resource.search,/^(?:\?v=[a-zA-Z0-9_-]+)?$/);
  const file=path.resolve(publicDir,'.'+decodeURIComponent(resource.pathname));
  assert.ok(file.startsWith(publicDir + path.sep), 'asset stays within the public directory');
  assert.ok(fs.existsSync(file), `missing asset ${url}`);
  assert.ok(fs.statSync(file).isFile() && fs.statSync(file).size > 0, `empty asset ${url}`);
  return file;
}

function cssRules(css) {
  return Array.from(css.matchAll(/([^{}]+)\{([^{}]*)\}/g), match => ({selector: match[1].trim(), body: match[2]}));
}

function motionFor(css, id) {
  const rules = cssRules(css);
  const base = rules.find(rule => rule.selector === '.travel-vehicle-layer');
  assert.ok(base, 'base vehicle motion is styled');
  const specific = rules.find(rule => rule.selector === `#travelTransition[data-profile='${id}'] .travel-vehicle-layer`);
  const name = specific?.body.match(/animation-name\s*:\s*([\w-]+)/)?.[1]
    || base.body.match(/animation\s*:\s*([\w-]+)/)?.[1];
  assert.ok(name, `missing vehicle motion for ${id}`);
  return name;
}

function keyframes(css, name) {
  const marker = `@keyframes ${name}`;
  const at = css.indexOf(marker);
  assert.ok(at >= 0, `undefined keyframes ${name}`);
  const start = css.indexOf('{', at);
  let depth = 1, end = start + 1;
  while (depth && end < css.length) {
    if (css[end] === '{') depth++;
    if (css[end] === '}') depth--;
    end++;
  }
  assert.equal(depth, 0, `unterminated keyframes ${name}`);
  return css.slice(start + 1, end - 1).replace(/\s/g, '');
}

test('each destination outside Central Station has a station departure journey; the station and interiors use no route', () => {
  const {context, choices} = configuration();
  const available = choices.filter(id => id !== '1');
  const configured = Object.keys(context.BoxTravel.profiles).filter(id => id !== 'default');
  assert.equal(available.length, 17);
  assert.deepEqual(configured.sort(), available.sort());
  for (const id of available) {
    assert.ok(context.BoxScenes.scenes[id]);
    assert.equal(context.BoxTravel.resolve(id), id);
  }
  assert.equal(context.BoxTravel.resolve('locked'), 'default');
  assert.equal(context.BoxTravel.resolve('1'), 'default');
  assert.equal(context.BoxTravel.resolve('coffee2'), 'default');
});

test('all seventeen station departures use real scene art and require their vehicle asset before committing', () => {
  const {context} = configuration();
  const backgrounds = [], vehicles = new Set();
  for (const [id, profile] of Object.entries(context.BoxTravel.profiles)) {
    if (id === 'default') continue;
    assert.equal(profile.backdrop, context.BoxScenes.assetFor(id));
    asset(profile.backdrop); asset(profile.vehicleSrc); asset(profile.fallbackSrc);
    assert.ok(Array.isArray(profile.assets) && profile.assets.includes(profile.vehicleSrc), `vehicle readiness omitted for ${id}`);
    assert.equal(profile.waitForAssets, true, `the complete journey must start after asset readiness for ${id}`);
    for (const url of profile.assets) asset(url);
    assert.ok(Number.isFinite(profile.duration) && profile.duration > 0 && profile.duration <= 60000);
    backgrounds.push(profile.backdrop); vehicles.add(profile.vehicleSrc);
  }
  assert.equal(new Set(backgrounds).size, 17);
  assert.equal(vehicles.size, 9);
  asset(context.BoxTravel.profiles.default.fallbackSrc);
});

test('every station departure has defined and distinct vehicle choreography', () => {
  const {context} = configuration(), css = read('local-travel.css');
  const names = [], signatures = [];
  for (const id of Object.keys(context.BoxTravel.profiles).filter(id => id !== 'default')) {
    const name = motionFor(css, id), frames = keyframes(css, name);
    assert.match(frames, /(?:0%|from)\{/);
    assert.match(frames, /(?:100%|to)\{/);
    assert.match(frames, /transform:/);
    names.push(name); signatures.push(frames);
  }
  assert.equal(new Set(names).size, 17, 'route choices must not all share one animation name');
  assert.equal(new Set(signatures).size, 17, 'renamed copies of the same movement are insufficient');
});

test('restored destination vehicle types and both city routes use the same train without a boarding gate', () => {
  const {context}=configuration(), profiles=context.BoxTravel.profiles;
  const expected={
    '2':'cup-shuttle-v1.png','3':'steam-train-v2.png','4':'steam-train-v2.png',
    '5':'station-train-v1.png','6':'ostrich-shuttle-v1.png','7':'frog-bus-v1.png',
    '8':'jellyfish-shuttle-rebuild-v1.png','9':'timedoor-shuttle-rebuild-v1.png','10':'box-rocket-v1.png',lightyear:'timedoor-shuttle-rebuild-v1.png'
  };
  for(const [id,file] of Object.entries(expected)){
    assert.equal(profiles[id].vehicleSrc,'/legacy/UI/travel/restored/'+file);
    assert.equal(profiles[id].inPlace,true,'station artwork stays visible for '+id);
    assert.equal(profiles[id].boarding,undefined,'world-map travel needs no avatar boarding point for '+id);
    assert.equal(profiles[id].stages,undefined,'these routes complete their motion without the former pillow door stages');
  }
  assert.equal(profiles.dinosaur.vehicleSrc,'/legacy/canvas/mall/assets/wear/custom/meiying_b/e.png');
  assert.equal(profiles['3'].vehicleSrc,profiles['4'].vehicleSrc);
  assert.equal(motionFor(read('local-travel.css'),'4'),'travel-city-east');
  assert.notEqual(profiles['8'].vehicleSrc,profiles['9'].vehicleSrc,'Mariana and Kunta use their distinct recovered vehicle types');
});

test('Kunta time-door appears and disappears by fading and scaling at the avatar instead of traversing the station', () => {
  const css=read('local-travel.css'), frames=keyframes(css,motionFor(css,'9'));
  assert.match(frames,/0%\{[^}]*opacity:0[;}]/);
  assert.match(frames,/100%\{[^}]*opacity:0[;}]/);
  assert.match(frames,/opacity:1;/);
  assert.match(frames,/transform:scale\(1\)/);
  assert.doesNotMatch(frames,/translate(?:X|Y)?\(/,'the time-door should stay centered on the actor');
});

test('loading-phase styling holds vehicle animation so decoded assets receive the complete journey', () => {
  const rules = cssRules(read('local-travel.css'));
  const holdsVehicle = rules.some(rule => /#travelTransition\[data-phase=["']loading["']\]/.test(rule.selector)
    && (rule.selector.includes('.travel-vehicle-layer') || /\s\*/.test(rule.selector))
    && /animation(?:-play-state)?\s*:\s*(?:none|paused)/.test(rule.body));
  assert.ok(holdsVehicle, 'the loading phase must disable or pause vehicle keyframes, not only hide the image');
});

test('game startup preloads eight vehicles and the newly active book mount without duplicate declarations or the unused pillow bus', () => {
  const {context} = configuration();
  const warm = Array.from(context.BoxLoading.assetGroups.game);
  const vehicles = new Set(Object.values(context.BoxTravel.profiles).map(profile => profile.vehicleSrc).filter(Boolean));
  assert.equal(vehicles.size,9);
  for (const url of vehicles) assert.ok(warm.includes(url), `first-visit vehicle is not warmed: ${url}`);
  assert.equal(warm.includes('/legacy/UI/travel/restored/pillow-bus-v1.png'),false);
  assert.equal(warm.includes('/legacy/UI/travel/restored/tv-shuttle-v1.png'),false,'the superseded television is not an active journey asset');
  const match=read('local-loading.js').match(/\bART=(\[[^\r\n]+?\])\.map\(p=>BASE\+p\)/);
  assert.ok(match,'startup loader artwork is declared');
  const art=Array.from(vm.runInNewContext(match[1]),file=>'/legacy/'+file);
  assert.equal(new Set(warm).size,warm.length,'startup preload declarations must be unique');
  for (const url of ['/legacy/local-travel.js', '/legacy/local-travel-routes.js', '/legacy/local-travel.css', context.BoxTravel.profiles.default.fallbackSrc]) {
    assert.ok(warm.some(asset=>asset.split('?')[0]===url), `travel startup dependency is not warmed: ${url}`);
  }
  for (const url of warm) asset(url);
  for (const url of art) asset(url);
});

test('HTML initializes scenes, controller and route registrations before starting the game', () => {
  const html = read('game.html');
  const scripts = Array.from(html.matchAll(/<script\b[^>]*\bsrc=["']([^"']+)["'][^>]*>/g), match => match[1].split('?')[0]);
  const order = ['local-scenes.js', 'local-travel.js', 'local-travel-routes.js', 'local-bootstrap.js'].map(file => scripts.indexOf(file));
  assert.ok(order.every(index => index >= 0));
  assert.ok(order.every((index, i) => i === 0 || index > order[i - 1]));
  assert.match(html, /<link\b[^>]*href=["']local-travel\.css(?:\?v=video-\d+)?["']/);
});
