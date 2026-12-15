import test from 'node:test';
import {sourcePath} from './helpers/archived-art.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { readRgbaPng } from './helpers/read-rgba-png.mjs';

const app = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const workspace = process.env.BOX_REFERENCE_WORKSPACE || path.resolve(app, '..', '..');
const prefix = 'art-source/episode2-cotton-strawberry-multi-jars';
const source = sourcePath(app, prefix);
const docPath = 'docs/EPISODE2-COTTON-STRAWBERRY-MULTI-JARS.md';
const testPath = 'tests/episode2-cotton-strawberry-multi-jars-assets.test.mjs';
const read = p => fs.readFileSync(sourcePath(app, p));
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const json = p => JSON.parse(fs.readFileSync(path.join(source, p), 'utf8'));
const inputs = json('input-provenance.json');
const meta = json('asset-metadata.json').assets;
const calls = json('generation-calls.json').calls;
const provenance = json('provenance.json');
const slugs = ['cotton', 'strawberry'];
const sourceSha = 'c8a7250fb9fda920ce7a0bc192460dcf5a79260b09cc63cb2d1912d73a7c4a5b';
const auditSha = '041b607b12d5c847f29de290b16610d08c525ade0b5081ded868df51da3bbaa8';
const expected = {
  cotton: { row: 1, column: 5, name: '多产棉花种子', minutes: 120, price: 45, cell: [893, 212, 1049, 469], focus: [918, 217, 1021, 325], sha: '8e718c41b506da4b2aa0382fca44ecbb32811ced4552f62b86a09b44c3810a47', bytes: 1049923, transparent: 822298, partial: 749276, fullyOpaque: 942, counts: { 20: 743338, 128: 741107, 240: 738817 }, boxes: { 1: [0, 102, 1184, 1246], 20: [193, 105, 1061, 1147], 128: [194, 105, 1060, 1146], 240: [194, 106, 1060, 1145] } },
  strawberry: { row: 2, column: 2, name: '多产草莓种子', minutes: 240, price: 82, cell: [401, 480, 557, 736], focus: [431, 480, 529, 586], sha: 'd4caf4f1854bb052d93a33babb8bf0320309c2c663b981ae802248fabda6270e', bytes: 1078667, transparent: 813501, partial: 758042, fullyOpaque: 973, counts: { 20: 752751, 128: 750446, 240: 748048 }, boxes: { 1: [0, 53, 1192, 1214], 20: [192, 97, 1062, 1149], 128: [192, 98, 1062, 1148], 240: [193, 99, 1061, 1147] } }
};

test('actual first-episode 1/5 frame proves the two named source cells and known quotes', () => {
  const frame = inputs.sourceFrame;
  assert.equal(frame.workspaceRelativePath, 'outputs/youku-reference/full/2060-t08.jpg');
  assert.equal(frame.episode, 1);
  assert.equal(frame.visibleTime, '34:20');
  assert.equal(frame.observedPageNumber, 1);
  assert.equal(frame.observedPageTotal, 5);
  assert.equal(frame.tutorialPageUsed, false);
  assert.deepEqual([frame.width, frame.height, frame.mode], [1897, 894, 'RGB']);
  const copiedFrame = fs.readFileSync(path.join(source, frame.copiedPath));
  assert.equal(hash(copiedFrame), sourceSha);
  assert.equal(frame.sha256, sourceSha);
  assert.ok(copiedFrame.equals(fs.readFileSync(path.join(workspace, frame.workspaceRelativePath))));
  const copiedAudit = fs.readFileSync(path.join(source, inputs.sourceAudit.copiedPath));
  assert.equal(hash(copiedAudit), auditSha);
  assert.equal(inputs.sourceAudit.sha256, auditSha);
  assert.ok(copiedAudit.equals(fs.readFileSync(path.join(workspace, inputs.sourceAudit.workspaceRelativePath))));
  const audit = JSON.parse(copiedAudit);
  const page = audit.newEvidence.firstEpisodeActualPage1;
  assert.equal(page.observedPageNumber, 1);
  assert.equal(page.observedPageTotal, 5);
  assert.deepEqual(inputs.assets.map(a => a.slug), slugs);
  for (const input of inputs.assets) {
    const e = expected[input.slug];
    const cell = page.cells.find(c => c.row === e.row && c.column === e.column);
    assert.equal(cell.name, e.name);
    assert.equal(cell.growthMinutes, e.minutes);
    assert.equal(cell.priceGoldCoins, e.price);
    assert.equal(cell.sourceSha256, sourceSha);
    assert.equal(input.sourceCellKey, cell.sourceCellKey);
    assert.equal(input.name, e.name);
    assert.equal(input.growthMinutes, e.minutes);
    assert.equal(input.priceGoldCoins, e.price);
    assert.deepEqual(input.originalRegionXYXY, e.cell);
    assert.deepEqual(input.jarCropBoxXYXY, e.focus);
    for (const field of ['historicalSeedSku', 'productId', 'requiredFarmLevel', 'expectedYield', 'harvestXp']) assert.equal(cell[field], null);
    for (const field of ['historicalSeedSku', 'historicalProductAssociation', 'requiredFarmLevel', 'expectedYield', 'harvestXp']) assert.equal(input[field], null);
    assert.equal(input.secondEpisodeCompleteIdentityIndependentlyConfirmed, false);
    const comparison = audit.newEvidence.crossEpisodeComparison.confirmedSamePositionQuotes.find(c => c.row === e.row && c.column === e.column);
    if (input.slug === 'strawberry') {
      assert.ok(comparison, 'strawberry same-cell quote explicitly present in the frozen source audit');
      assert.equal(comparison.quotesAgree, true);
      assert.equal(comparison.firstEpisodeGrowthMinutes, e.minutes);
      assert.equal(comparison.secondEpisodeGrowthMinutes, e.minutes);
      assert.equal(comparison.firstEpisodePriceGoldCoins, e.price);
      assert.equal(comparison.secondEpisodePriceGoldCoins, e.price);
      assert.equal(input.secondEpisodeSameCellQuoteConfirmed, true);
      assert.equal(input.secondEpisodeGrowthMinutes, e.minutes);
      assert.equal(input.secondEpisodePriceGoldCoins, e.price);
    } else {
      assert.equal(comparison, undefined, 'cotton second-episode quote remains absent rather than inferred from first episode');
      assert.equal(input.secondEpisodeSameCellQuoteConfirmed, false);
      assert.equal(input.secondEpisodeGrowthMinutes, null);
      assert.equal(input.secondEpisodePriceGoldCoins, null);
    }
  }
});

test('source crops and unchanged old jar references preserve their input hashes and dimensions', () => {
  const referenceShas = ['ed02c34d8ec1a455c2dce5bd4a9dc57830bdc66f35b0dfc3b78210972dbae2b5', 'f90075f17722ffde3456886e66337b929c34da6be8d293cdd9d4e395c0f4fd1d'];
  for (let i = 0; i < inputs.references.length; i++) {
    const reference = inputs.references[i];
    const copied = fs.readFileSync(path.join(source, reference.copiedPath));
    assert.equal(reference.sha256, referenceShas[i]);
    assert.equal(hash(copied), referenceShas[i]);
    assert.ok(copied.equals(read(reference.originalPath)));
  }
  for (const input of inputs.assets) {
    const e = expected[input.slug];
    for (const [fileField, hashField, box, scale] of [
      ['jarNative', 'jarNativeSha256', e.focus, 1], ['jarRead6x', 'jarRead6xSha256', e.focus, 6],
      ['cellNative', 'cellNativeSha256', e.cell, 1], ['cellRead3x', 'cellRead3xSha256', e.cell, 3]
    ]) {
      const bytes = fs.readFileSync(path.join(source, input[fileField]));
      assert.equal(hash(bytes), input[hashField]);
      assert.equal(bytes.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
      assert.equal(bytes.readUInt32BE(16), (box[2] - box[0]) * scale);
      assert.equal(bytes.readUInt32BE(20), (box[3] - box[1]) * scale);
      assert.equal(bytes[25], 2); // Source RGB pixels retain source background; never used as runtime.
    }
    assert.equal(input.decodedNativeCropsEqualOriginalFrameRectangles, true);
    assert.equal(input.decodedReadCropsEqualNearestNeighborEnlargement, true);
  }
  assert.match(inputs.cropOperation, /NEAREST/);
  assert.match(inputs.cropOperation, /no runtime pixel processing/);
});

test('two independent builtin calls preserve exact separate prompts and labeled reference inputs', () => {
  assert.deepEqual(calls.map(a => a.slug), slugs);
  assert.deepEqual(meta.map(a => a.slug), slugs);
  assert.equal(new Set(calls.map(a => a.generatedOrigin)).size, 2);
  for (const call of calls) {
    const a = meta.find(a => a.slug === call.slug);
    const prompt = fs.readFileSync(path.join(source, call.promptPath));
    const promptArgument = prompt.toString('utf8').replace(/\r?\n$/, '');
    assert.equal(call.tool, 'builtin:image_gen__imagegen');
    assert.equal(call.independentCall, true);
    assert.ok(call.elapsedSeconds > 0);
    assert.equal(call.exactArguments.prompt, promptArgument);
    assert.equal(a.promptSha256, hash(prompt));
    assert.equal(a.promptArgumentSha256, hash(Buffer.from(promptArgument, 'utf8')));
    assert.equal(call.exactArguments.transparent_background, true);
    const refs = [path.join(source, 'inputs/style-multi-potato-v1.png'), path.join(source, `inputs/${call.slug}-jar-source-6x.png`)];
    if (call.slug === 'cotton') refs.push(path.join(source, 'inputs/identity-ordinary-cotton-v1.png'));
    assert.deepEqual(call.exactArguments.referenced_image_paths, refs);
    assert.deepEqual(Object.keys(call.exactArguments).sort(), ['prompt', 'referenced_image_paths', 'transparent_background']);
    assert.equal(a.inputFiles.length, refs.length);
    for (let i = 0; i < refs.length; i++) {
      const bytes = fs.readFileSync(refs[i]);
      assert.equal(a.inputFiles[i].absolutePath, refs[i]);
      assert.equal(a.inputFiles[i].sha256, hash(bytes));
      assert.equal(a.inputFiles[i].bytes, bytes.length);
    }
    assert.ok(promptArgument.includes(call.slug === 'cotton' ? 'SPECIFIC PLANT: a compact white cotton boll' : 'SPECIFIC PLANT: follow Image 2'));
    assert.ok(promptArgument.includes('no lock, padlock, keyhole'));
    assert.equal(call.runtimePath, `public/legacy/life/episode2/seed-multi-${call.slug}-v1.png`);
  }
});

test('both complete runtime jars retain all original generated bytes and distinct identities', () => {
  assert.equal(new Set(meta.map(a => a.rawSha256)).size, 2);
  for (const a of meta) {
    const e = expected[a.slug];
    const raw = fs.readFileSync(path.join(source, a.rawPath));
    const runtime = read(a.runtimePath);
    assert.ok(raw.equals(runtime));
    assert.equal(raw.length, e.bytes);
    assert.equal(hash(raw), e.sha);
    assert.equal(hash(runtime), e.sha);
    assert.equal(a.generatedOriginSha256, e.sha);
    assert.equal(a.rawSha256, e.sha);
    assert.equal(a.runtimeSha256, e.sha);
    assert.equal(a.bytes, e.bytes);
    if (fs.existsSync(a.generatedOrigin)) assert.ok(raw.equals(fs.readFileSync(a.generatedOrigin)));
    assert.equal(a.runtimeUrl, `/legacy/life/episode2/seed-multi-${a.slug}-v1.png`);
    assert.equal(a.format, 'PNG'); assert.equal(a.mode, 'RGBA');
    assert.deepEqual(a.pngMetadata, {});
    assert.deepEqual(a.directCopy, { originEqualsRaw: true, rawEqualsRuntime: true, imagePixelOperations: [] });
    for (const reference of inputs.references) assert.notEqual(a.rawSha256, reference.sha256);
  }
});

test('actual RGBA alpha proves full separate 1254-square jars with safe visible margins', () => {
  for (const a of meta) {
    const e = expected[a.slug];
    const png = readRgbaPng(read(a.runtimePath));
    assert.equal(png.width, 1254); assert.equal(png.height, 1254);
    assert.equal(a.width, png.width); assert.equal(a.height, png.height);
    assert.deepEqual(png.corners, [0, 0, 0, 0]);
    const boxes = Object.fromEntries([1, 20, 128, 240].map(t => [t, [png.width, png.height, -1, -1]]));
    const counts = { 20: 0, 128: 0, 240: 0 };
    let edge = 0, partial = 0, opaque = 0, max = 0;
    for (let y = 0; y < png.height; y++) for (let x = 0; x < png.width; x++) {
      const alpha = png.alphaAt(x, y);
      max = Math.max(max, alpha);
      if (alpha > 0 && alpha < 255) partial++;
      if (alpha === 255) opaque++;
      if (x === 0 || y === 0 || x === png.width - 1 || y === png.height - 1) edge = Math.max(edge, alpha);
      for (const t of [1, 20, 128, 240]) if (alpha >= t) {
        const box = boxes[t];
        box[0] = Math.min(box[0], x); box[1] = Math.min(box[1], y);
        box[2] = Math.max(box[2], x + 1); box[3] = Math.max(box[3], y + 1);
        if (t >= 20) counts[t]++;
      }
    }
    assert.deepEqual(boxes, e.boxes); assert.deepEqual(counts, e.counts);
    assert.equal(png.transparent, e.transparent);
    assert.equal(partial, e.partial); assert.equal(opaque, e.fullyOpaque);
    assert.equal(edge, 1); assert.equal(max, 255);
    assert.ok(png.transparent / (png.width * png.height) > 0.50);
    assert.ok(png.transparent / (png.width * png.height) < 0.55);
    const visible = boxes[20];
    assert.ok(visible[0] > 180 && visible[1] > 90 && visible[2] < png.width - 180 && visible[3] < png.height - 90);
    assert.ok(Math.abs((visible[0] + visible[2]) / 2 - png.width / 2) < 5);
    assert.deepEqual(a.alpha.bboxByMinimumAlpha, boxes);
    assert.deepEqual(a.alpha.corners, png.corners);
    assert.equal(a.alpha.transparentPixels, png.transparent);
    assert.equal(a.alpha.partialAlphaPixels, partial);
    assert.equal(a.alpha.fullyOpaquePixels, opaque);
    assert.equal(a.alpha.alphaAtLeast20Pixels, counts[20]);
    assert.equal(a.alpha.alphaAtLeast128Pixels, counts[128]);
    assert.equal(a.alpha.alphaAtLeast240Pixels, counts[240]);
    assert.equal(a.alpha.edgeMaximumAlpha, edge); assert.equal(a.alpha.maximumAlpha, max);
    assert.equal(a.alpha.bboxConvention, '[left, top, rightExclusive, bottomExclusive]');
  }
});

test('personal source/output/contact review preserves unknown history and excludes webpage acceptance', () => {
  assert.deepEqual(provenance.plantReview.map(a => [a.slug, a.name]), slugs.map(s => [s, expected[s].name]));
  for (const review of provenance.plantReview) {
    for (const field of ['historicalSeedSku', 'historicalProductAssociation', 'expectedYield', 'harvestXp', 'requiredFarmLevel']) assert.equal(review[field], null);
    assert.equal(review.secondEpisodeCompleteIdentityIndependentlyConfirmed, false);
    assert.equal(review.acceptedForAssetHandoff, true);
    assert.match(review.localSemanticIdentity, /local semantic mapping handled by root/);
    assert.ok(review.sourceFacts.length > 100); assert.ok(review.reconstructedDetails.length > 100);
  }
  assert.equal(provenance.personalVisualReview.tool, 'view_image');
  assert.equal(provenance.personalVisualReview.contactSheetAcceptedAsAssetReview, true);
  assert.ok(provenance.personalVisualReview.reviewed.includes('both original builtin generated output PNGs at native size'));
  assert.ok(provenance.personalVisualReview.reviewed.includes('saved original 2060-t08.jpg actual first-episode 1/5 frame'));
  assert.equal(provenance.personalVisualReview.runtimePixelChanges, false);
  for (const value of Object.values(provenance.boundaries)) assert.equal(value, false);
  const contact = json('contact-sheet-provenance.json');
  const bytes = read(contact.path);
  assert.equal(hash(bytes), contact.sha256); assert.equal(bytes.length, contact.bytes);
  assert.deepEqual([bytes.readUInt32BE(16), bytes.readUInt32BE(20)], [1300, 1520]);
  assert.equal(contact.runtimePixelChanges, false); assert.equal(contact.currentWebpageRendered, false); assert.equal(contact.browserUsed, false);
  assert.deepEqual(contact.assets.map(a => a.slug), slugs);
  const doc = read(docPath).toString('utf8');
  assert.ok(doc.includes('AI 重建'));
  assert.ok(doc.includes('离线素材审查不等于当前页面视觉验收'));
  assert.ok(doc.includes('产品 ID 不能冒充历史种子 SKU'));
});

test('formal freeze covers all new source files, two runtime jars, document and asset test', () => {
  const frozen = json('freeze-v1.json');
  assert.equal(frozen.version, 1);
  assert.equal(frozen.task, 'episode2-cotton-strawberry-multi-jars');
  assert.equal(frozen.runtimeWiredByThisTask, false); assert.equal(frozen.currentUiAccepted, false);
  assert.equal(frozen.excludedSelf, `${prefix}/freeze-v1.json`);
  const collect = dir => fs.readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const full = path.join(dir, entry.name);
    return entry.isDirectory() ? collect(full) : entry.name === 'freeze-v1.json' ? [] : [prefix + '/' + path.relative(source, full).split(path.sep).join('/')];
  });
  const runtimePaths = slugs.map(s => `public/legacy/life/episode2/seed-multi-${s}-v1.png`);
  const expectedPaths = [...collect(source), ...runtimePaths, docPath, testPath].sort();
  const actualPaths = frozen.files.map(a => a.path);
  assert.equal(new Set(actualPaths).size, actualPaths.length);
  assert.deepEqual([...actualPaths].sort(), expectedPaths);
  for (const item of frozen.files) {
    assert.ok(!path.isAbsolute(item.path) && !item.path.split('/').includes('..'), item.path);
    assert.ok(item.path.startsWith(prefix + '/') || [...runtimePaths, docPath, testPath].includes(item.path), item.path);
    const bytes = read(item.path);
    assert.equal(bytes.length, item.bytes, item.path); assert.equal(hash(bytes), item.sha256, item.path);
  }
});
