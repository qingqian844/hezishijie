const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const zlib = require('node:zlib');

const app = path.resolve(__dirname, '..');
// The optional archival evidence is not part of the public game repository.
const evidence = path.join(process.env.BOX_ART_SOURCE_DIR || path.join(app, 'art-source'), 'episode2-native-sit');
const native = path.join(app, 'public/legacy/UI/avatar/native');
const readJSON = file => JSON.parse(fs.readFileSync(file, 'utf8'));
const sha = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
const asset = readJSON(path.join(native, 'sit-directions.json'));
const provenance = readJSON(path.join(native, 'sit-provenance.json'));
const recipe = readJSON(path.join(evidence, 'source-recipe.json'));
const audit = readJSON(path.join(evidence, 'source-audit.json'));

// Independent binary source reader: tests do not run or import the XML exporter.
class Reader {
  constructor(bytes) { this.bytes = bytes; this.at = 0; }
  u8() { assert.ok(this.at < this.bytes.length); return this.bytes[this.at++]; }
  u16() { const n = this.bytes.readUInt16LE(this.at); this.at += 2; return n; }
  u32() { const n = this.bytes.readUInt32LE(this.at); this.at += 4; return n; }
  u30() { let value = 0, shift = 0, b; do { b = this.u8(); value += (b & 127) * 2 ** shift; shift += 7; assert.ok(shift <= 35); } while (b & 128); return value; }
  take(n) { const data = this.bytes.subarray(this.at, this.at + n); assert.equal(data.length, n); this.at += n; return data; }
  text() { const start = this.at; while (this.u8() !== 0) {} return this.bytes.subarray(start, this.at - 1).toString('utf8'); }
}
class Bits {
  constructor(bytes, byteOffset = 0) { this.bytes = bytes; this.at = byteOffset * 8; }
  unsigned(n) { let v = 0; for (let i = 0; i < n; i++) { const pos = this.at++; v = v * 2 + ((this.bytes[pos >> 3] >> (7 - (pos & 7))) & 1); } return v; }
  signed(n) { const v = this.unsigned(n); return n && v >= 2 ** (n - 1) ? v - 2 ** n : v; }
  get byteOffset() { return Math.ceil(this.at / 8); }
}
function sourceMatrix(reader) {
  const b = new Bits(reader.bytes, reader.at);
  let a = 1, d = 1, rb = 0, c = 0;
  if (b.unsigned(1)) { const n = b.unsigned(5); a = b.signed(n) / 65536; d = b.signed(n) / 65536; }
  if (b.unsigned(1)) { const n = b.unsigned(5); rb = b.signed(n) / 65536; c = b.signed(n) / 65536; }
  const n = b.unsigned(5), tx = b.signed(n), ty = b.signed(n);
  reader.at = b.byteOffset;
  return [a, rb, c, d, tx / 20, ty / 20];
}
function sourceColour(reader) {
  const b = new Bits(reader.bytes, reader.at), add = b.unsigned(1), mult = b.unsigned(1), n = b.unsigned(4);
  const mul = mult ? Array.from({length: 4}, () => b.signed(n)) : [256, 256, 256, 256];
  const plus = add ? Array.from({length: 4}, () => b.signed(n)) : [0, 0, 0, 0];
  reader.at = b.byteOffset;
  return {mul, plus};
}
function sourceTags(bytes) {
  const reader = new Reader(bytes), tags = [];
  while (reader.at < bytes.length) {
    const header = reader.u16(), code = header >> 6, shortLength = header & 63;
    const size = shortLength === 63 ? reader.u32() : shortLength;
    tags.push({code, bytes: reader.take(size)});
    if (code === 0) break;
  }
  return tags;
}
function movieFrames(tag) {
  const reader = new Reader(tag.bytes), id = reader.u16(), frameCount = reader.u16();
  const frames = [], display = new Map(); let label = '';
  for (const t of sourceTags(tag.bytes.subarray(reader.at))) {
    const r = new Reader(t.bytes);
    if (t.code === 26) {
      const flags = r.u8(), depth = r.u16();
      const state = flags & 1 ? structuredClone(display.get(depth) || {}) : {};
      if (flags & 2) state.characterId = r.u16();
      if (flags & 4) state.matrix = sourceMatrix(r);
      if (flags & 8) state.colour = sourceColour(r);
      if (flags & 16) state.ratio = r.u16();
      if (flags & 32) state.name = r.text();
      display.set(depth, state);
    } else if (t.code === 28) display.delete(r.u16());
    else if (t.code === 43) label = r.text();
    else if (t.code === 1) frames.push({label, display: new Map([...display].map(([d, v]) => [d, structuredClone(v)]))});
    else assert.ok([0].includes(t.code), `unexpected sit source timeline tag ${t.code} for ${id}`);
  }
  assert.equal(frames.length, frameCount);
  return {id, frameCount, frames};
}
function traits(reader) {
  const items = [];
  for (let n = reader.u30(); n; n--) {
    const name = reader.u30(), flags = reader.u8(), kind = flags & 15, item = {name, kind};
    if (kind === 0 || kind === 6) {
      reader.u30(); reader.u30(); if (reader.u30()) reader.u8();
    } else if ([1, 2, 3].includes(kind)) { reader.u30(); item.method = reader.u30(); }
    else if (kind === 4 || kind === 5) { reader.u30(); reader.u30(); }
    else assert.fail(`unknown ABC trait ${kind}`);
    if (flags & 64) for (let m = reader.u30(); m; m--) reader.u30();
    items.push(item);
  }
  return items;
}
function abcSource(bytes) {
  const r = new Reader(bytes); r.u16(); r.u16();
  for (let pool = 0; pool < 2; pool++) for (let n = r.u30() - 1; n > 0; n--) r.u30();
  for (let n = r.u30() - 1; n > 0; n--) r.take(8);
  const strings = ['']; for (let n = r.u30() - 1; n > 0; n--) strings.push(r.take(r.u30()).toString('utf8'));
  const spaces = [null]; for (let n = r.u30() - 1; n > 0; n--) spaces.push({kind: r.u8(), name: r.u30()});
  for (let n = r.u30() - 1; n > 0; n--) for (let c = r.u30(); c; c--) r.u30();
  const names = [null];
  for (let n = r.u30() - 1; n > 0; n--) {
    const kind = r.u8(), value = {kind};
    if (kind === 7 || kind === 13) { value.ns = r.u30(); value.name = r.u30(); }
    else if ([15, 16].includes(kind)) value.name = r.u30();
    else if ([17, 18].includes(kind)) {}
    else if ([9, 14].includes(kind)) { value.name = r.u30(); r.u30(); }
    else if ([27, 28].includes(kind)) r.u30();
    else if (kind === 29) { r.u30(); for (let c = r.u30(); c; c--) r.u30(); }
    else assert.fail(`unknown ABC multiname ${kind}`);
    names.push(value);
  }
  const name = id => strings[names[id].name];
  const fullName = id => (strings[spaces[names[id].ns].name] ? strings[spaces[names[id].ns].name] + '.' : '') + name(id);
  for (let n = r.u30(); n; n--) {
    const count = r.u30(); r.u30(); for (let i = 0; i < count; i++) r.u30(); r.u30(); const flags = r.u8();
    if (flags & 8) for (let c = r.u30(); c; c--) { r.u30(); r.u8(); }
    if (flags & 128) for (let i = 0; i < count; i++) r.u30();
  }
  for (let n = r.u30(); n; n--) { r.u30(); const count = r.u30(); for (let i = 0; i < count * 2; i++) r.u30(); }
  const count = r.u30(), instances = [];
  for (let n = 0; n < count; n++) {
    const nameId = r.u30(); r.u30(); const flags = r.u8(); if (flags & 8) r.u30();
    for (let c = r.u30(); c; c--) r.u30();
    const iinit = r.u30(); instances.push({name: fullName(nameId), iinit, traits: traits(r)});
  }
  for (let n = 0; n < count; n++) { r.u30(); traits(r); }
  for (let n = r.u30(); n; n--) { r.u30(); traits(r); }
  const bodies = new Map();
  for (let n = r.u30(); n; n--) {
    const method = r.u30(); r.u30(); r.u30(); r.u30(); r.u30();
    bodies.set(method, r.take(r.u30()));
    for (let c = r.u30(); c; c--) for (let i = 0; i < 5; i++) r.u30();
    traits(r);
  }
  assert.equal(r.at, bytes.length);
  return {name, instances, bodies};
}
const swfBytes = fs.readFileSync(path.join(evidence, 'avatar-source.swf'));
assert.equal(swfBytes.subarray(0, 3).toString('ascii'), 'CWS');
const swfBody = zlib.inflateSync(swfBytes.subarray(8));
const stageBits = new Bits(swfBody), rectSize = stageBits.unsigned(5);
for (let i = 0; i < 4; i++) stageBits.signed(rectSize);
const sourceFrameRate = swfBody.readUInt16LE(stageBits.byteOffset) / 256;
const tags = sourceTags(swfBody.subarray(stageBits.byteOffset + 4));
const requestedMovies = new Set([...Object.keys(recipe.movies).map(Number), 629, 871, 1186]);
const movies = new Map(tags.filter(t => t.code === 39 && requestedMovies.has(t.bytes.readUInt16LE(0))).map(t => {const m = movieFrames(t); return [m.id, m];}));
const symbols = new Map();
for (const tag of tags.filter(t => t.code === 76)) {
  const r = new Reader(tag.bytes); for (let n = r.u16(); n; n--) symbols.set(r.u16(), r.text());
}
const abcs = tags.filter(t => t.code === 82).map(tag => {const r = new Reader(tag.bytes); r.u32(); r.text(); return abcSource(tag.bytes.subarray(r.at));});

function vectorClose(actual, expected, label) {
  assert.equal(actual.length, 6, label);
  expected.forEach((n, i) => assert.ok(Math.abs(actual[i] - n) <= 1e-7 * Math.max(1, Math.abs(n)), `${label} element ${i}: ${actual[i]} != ${n}`));
}
const recipeMatrix = m => [Number(m?.scaleX ?? 1), Number(m?.rotateSkew0 ?? 0), Number(m?.rotateSkew1 ?? 0), Number(m?.scaleY ?? 1), Number(m?.translateX ?? 0) / 20, Number(m?.translateY ?? 0) / 20];
function matrixValue(value) {
  const match = /^matrix\(([^)]+)\)$/.exec(value);
  assert.ok(match, `only source matrix transforms are allowed: ${value}`);
  return match[1].split(/[ ,]+/).map(Number);
}
function xmlTree(text) {
  const document = {tag: '#document', attrs: {}, children: []}, stack = [document];
  for (const match of text.matchAll(/<[^>]+>/g)) {
    const token = match[0];
    if (/^<\?|^<!/.test(token)) continue;
    if (token.startsWith('</')) { const closed = stack.pop(); assert.equal(token.slice(2, -1).trim(), closed.tag); continue; }
    const tag = /^<([\w:-]+)/.exec(token)[1], attrs = {};
    for (const attr of token.matchAll(/([\w:-]+)="([^"]*)"/g)) if (!attr[1].startsWith('xmlns')) attrs[attr[1]] = attr[2].replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>');
    const node = {tag, attrs, children: []}; stack.at(-1).children.push(node);
    if (!token.endsWith('/>')) stack.push(node);
  }
  assert.equal(stack.length, 1);
  return document;
}
const shapeTrees = new Map(recipe.shapeInputs.map(s => [s.characterId, xmlTree(fs.readFileSync(path.join(evidence, s.evidencePath), 'utf8')).children[0].children[0].children]));

test('eight sitting directions expose only the versioned 12fps source layer schema and one host registration', () => {
  assert.equal(asset.schemaVersion, 1); assert.equal(asset.frameRate, 12); assert.equal(sourceFrameRate, 12);
  assert.deepEqual(asset.registration, [26.5, 56]); assert.equal(asset.directions.length, 8);
  const expectedLabels = ['sit_rightup', 'sit_right', 'sit_rightdown', 'sit_down', 'sit_leftdown', 'sit_left', 'sit_leftup', 'sit_up'];
  assert.deepEqual(asset.directions.map(d => d.direction), [0, 1, 2, 3, 4, 5, 6, 7]);
  assert.deepEqual(asset.directions.map(d => d.label), expectedLabels);
  for (const d of asset.directions) {
    assert.deepEqual(Object.keys(d.layers), ['foot', 'color', 'out']);
    for (const [role, layer] of Object.entries(d.layers)) {
      assert.equal(layer.frames.length, d.direction === 3 && role !== 'foot' ? 17 : 23);
      for (const frame of layer.frames) assert.doesNotMatch(frame, /translate\(|<svg|<image|<script|<defs|url\(|spriteLid|spriteMouth/);
    }
  }
});

test('all 24 source movies, 540 frames, and parent sit label placements match raw SWF tags', () => {
  assert.equal(Object.keys(recipe.movies).length, 24);
  let total = 0;
  for (const direction of recipe.eightDirections) for (const layer of direction.layers) {
    const parent = movies.get(layer.parentSprite), child = movies.get(layer.childSprite);
    assert.ok(parent && child);
    assert.equal(child.frameCount, layer.childFrames); total += child.frameCount;
    const at = parent.frames.findIndex(frame => frame.label === direction.label);
    assert.equal(at + 1, layer.parentLabelFrameOneBased);
    const placement = [...parent.frames[at].display.values()]; assert.equal(placement.length, 1);
    assert.equal(placement[0].characterId, layer.childSprite);
    assert.equal(placement[0].ratio, layer.parentPlacement.ratio);
    assert.equal(placement[0].name, layer.parentPlacement.name);
    vectorClose(placement[0].matrix, layer.parentMatrixPx, `${direction.label}/${layer.role} parent`);
    const savedFrames = recipe.movies[layer.childSprite].frames;
    assert.equal(savedFrames.length, child.frameCount);
    savedFrames.forEach((saved, i) => {
      const raw = child.frames[i]; assert.equal(raw.label, saved.label);
      assert.deepEqual([...raw.display.keys()].sort((a, b) => a - b), Object.keys(saved.display).map(Number).sort((a, b) => a - b));
      for (const [depth, v] of raw.display) {
        assert.equal(v.characterId, saved.display[depth].characterId);
        vectorClose(v.matrix || [1, 0, 0, 1, 0, 0], recipeMatrix(saved.display[depth].matrix), `${direction.label}/${layer.role}/${i + 1}/${depth} raw source`);
        if (v.colour) { assert.deepEqual(v.colour.mul, [256, 256, 256, 256]); assert.deepEqual(v.colour.plus, [0, 0, 0, 0]); }
      }
    });
  }
  assert.equal(total, 540);
});

test('every source terminal callback is bound to its actual last frame and calls stop in original ABC', () => {
  for (const [id, movie] of Object.entries(recipe.movies)) {
    const fullClass = symbols.get(Number(id));
    const abc = abcs.find(a => a.instances.some(instance => instance.name === fullClass));
    assert.ok(abc, `class ${fullClass}`);
    const instance = abc.instances.find(i => i.name === fullClass), frozen = movie.terminalStopSource;
    assert.equal(instance.iinit, frozen.iinitMethodIndex);
    const constructor = abc.bodies.get(instance.iinit);
    assert.equal(constructor.toString('hex'), frozen.iinitCodeBytes);
    const r = new Reader(constructor);
    assert.deepEqual([...r.take(5)], [0xd0, 0x30, 0xd0, 0x49, 0]);
    assert.equal(r.u8(), 0x5d); const addFrameScript = r.u30(); assert.equal(abc.name(addFrameScript), 'addFrameScript');
    assert.equal(r.u8(), 0x24); assert.equal(r.u8(), movie.frameCount - 1);
    assert.equal(r.u8(), 0x60); const callbackName = r.u30(); assert.equal(abc.name(callbackName), `frame${movie.frameCount}`);
    assert.equal(r.u8(), 0x4f); assert.equal(r.u30(), addFrameScript); assert.equal(r.u30(), 2); assert.equal(r.u8(), 0x47); assert.equal(r.at, constructor.length);
    const callback = instance.traits.find(t => t.name === callbackName);
    assert.ok(callback); assert.equal(callback.method, frozen.methods[0].methodIndex);
    const code = abc.bodies.get(callback.method), c = new Reader(code);
    assert.equal(code.toString('hex'), frozen.methods[0].codeBytes);
    assert.deepEqual([...c.take(3)], [0xd0, 0x30, 0x5d]); const stop = c.u30(); assert.equal(abc.name(stop), 'stop');
    assert.equal(c.u8(), 0x4f); assert.equal(c.u30(), stop); assert.equal(c.u30(), 0); assert.equal(c.u8(), 0x47); assert.equal(c.at, code.length);
  }
});

test('all 540 exported layer frames retain each original parent/child matrix, source depth order, and exact native paths', () => {
  let total = 0, paths = 0;
  for (const sourceDirection of recipe.eightDirections) {
    const direction = asset.directions[sourceDirection.appDirection];
    for (const sourceLayer of sourceDirection.layers) {
      const frames = direction.layers[sourceLayer.role].frames;
      recipe.movies[sourceLayer.childSprite].frames.forEach((sourceFrame, i) => {
        total++;
        const roots = xmlTree(frames[i]).children; assert.equal(roots.length, 1);
        const parent = roots[0]; assert.equal(parent.tag, 'g');
        assert.deepEqual(Object.keys(parent.attrs), ['transform']);
        vectorClose(matrixValue(parent.attrs.transform), sourceLayer.parentMatrixPx, `${direction.label}/${sourceLayer.role}/${i + 1} exported parent`);
        const display = Object.entries(sourceFrame.display).sort((a, b) => Number(a[0]) - Number(b[0]));
        assert.equal(parent.children.length, display.length);
        display.forEach(([depth, placement], childIndex) => {
          const child = parent.children[childIndex]; assert.equal(child.tag, 'g');
          assert.deepEqual(Object.keys(child.attrs), ['transform']);
          vectorClose(matrixValue(child.attrs.transform), recipeMatrix(placement.matrix), `${direction.label}/${sourceLayer.role}/${i + 1}/${depth} exported child`);
          const originalPaths = shapeTrees.get(placement.characterId); assert.ok(originalPaths);
          assert.equal(child.children.length, originalPaths.length);
          originalPaths.forEach((sourcePath, p) => {
            paths++;
            const exportedPath = child.children[p]; assert.equal(exportedPath.tag, 'path'); assert.equal(exportedPath.children.length, 0);
            const expectedAttrs = {...sourcePath.attrs};
            if (sourceLayer.role === 'color') expectedAttrs.class = 'spriteFace native-avatar-skin';
            assert.deepEqual(exportedPath.attrs, expectedAttrs, `${direction.label}/${sourceLayer.role}/${i + 1}/${depth}/path${p}`);
          });
        });
      });
    }
  }
  assert.equal(total, 540); assert.ok(paths > 2000, 'all native fills, contours, shading, and face paths checked');
});

test('283 copied SVGs and native source SWF retain prior hashes and generated assets match the delivered manifest', () => {
  assert.equal(recipe.shapeInputs.length, 283); assert.equal(new Set(recipe.shapeInputs.map(s => s.characterId)).size, 283);
  assert.equal(sha(swfBytes), '7ad58605c1604ec9f11eb47c8eb3088e86bd00e17fa2c85f4cea6bb64b3240f7');
  assert.equal(sha(swfBytes), recipe.source.sha256);
  for (const shape of recipe.shapeInputs) {
    const bytes = fs.readFileSync(path.join(evidence, shape.evidencePath));
    assert.equal(bytes.length, shape.bytes); assert.equal(sha(bytes), shape.sha256);
    assert.doesNotMatch(bytes.toString('utf8'), /<image|<script|<defs|url\(/);
    const originalPath = path.resolve(app, '../..', shape.sourcePath);
    if (fs.existsSync(originalPath)) assert.equal(sha(fs.readFileSync(originalPath)), shape.sha256);
  }
  assert.equal(sha(fs.readFileSync(path.join(native, 'sit-directions.json'))), audit.runtimeAssetSHA256);
  assert.equal(sha(fs.readFileSync(path.join(native, 'sit-provenance.json'))), audit.sitProvenanceSHA256);
  assert.equal(sha(fs.readFileSync(path.join(evidence, 'source-recipe.json'))), audit.sourceRecipeSHA256);
  assert.equal(sha(fs.readFileSync(path.join(evidence, 'build-native-sit-20261007.py'))), audit.generatorSHA256);
  assert.equal(sha(fs.readFileSync(path.join(evidence, 'symbols.csv'))), audit.symbolsSHA256);
  assert.equal(provenance.runtimeAssetSHA256, audit.runtimeAssetSHA256);
  assert.deepEqual(provenance.counts, {directions: 8, movieClips: 24, layerFrames: 540, leafShapes: 283});
  for (const list of provenance.frameSHA256) assert.deepEqual(asset.directions[list.direction].layers[list.role].frames.map(frame => sha(Buffer.from(frame))), list.frames);
  assert.equal(audit.allProtectedInputsUnchanged, true); assert.deepEqual(audit.protectedInputsAfter, audit.protectedInputsBefore);
  for (const [name, hash] of Object.entries(audit.protectedInputsAfter)) {
    const originalPath = path.resolve(app, '../..', name);
    if (fs.existsSync(originalPath)) assert.equal(sha(fs.readFileSync(originalPath)), hash, `protected input ${name}`);
  }
});
