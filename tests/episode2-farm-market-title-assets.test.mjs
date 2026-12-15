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
const prefix = 'art-source/episode2-farm-market-title';
const source = sourcePath(app, prefix);
const runtimePath = 'public/legacy/life/episode2/farm-market-title-v1.png';
const docPath = 'docs/EPISODE2-FARM-MARKET-TITLE.md';
const testPath = 'tests/episode2-farm-market-title-assets.test.mjs';
const read = p => fs.readFileSync(sourcePath(app, p));
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const json = name => JSON.parse(fs.readFileSync(path.join(source, name), 'utf8'));
const provenance = json('generation-provenance.json');
const input = json('input-provenance.json');
const expectedAssetSha = '16c60776296252169cd84add8d99dbef05f6c4949f70bb4a43c101dfb2435335';
const expectedSourceSha = '75a3ff5ad4b97a244e90e4308232bd210b9dfff356a553cc7391debf80d4b0cf';
const expectedCropSha = 'ae371791c2c972a8e363f3f1cd9e37d5a00b8fe357254908a4b130c834781c88';
const close = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-9, `${actual} != ${expected}`);

test('saved frame and native input crop retain their original evidence identities', () => {
  assert.equal(input.source, 'outputs/youku-episode2/continuous/0031-21m50s.jpg');
  assert.equal(input.sourceSha256, expectedSourceSha);
  assert.deepEqual(input.cropBoxXYXY, [194, 78, 612, 190]);
  assert.equal(input.cropSha256, expectedCropSha);
  const copied = read(`${prefix}/source-0031-21m50s.jpg`);
  assert.equal(hash(copied), expectedSourceSha);
  assert.ok(copied.equals(fs.readFileSync(path.join(workspace, input.source))));
  const crop = read(`${prefix}/title-source-native.png`);
  assert.equal(hash(crop), expectedCropSha);
  assert.equal(crop.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
  assert.equal(crop.readUInt32BE(16), 418);
  assert.equal(crop.readUInt32BE(20), 112);
  assert.equal(crop[24], 8);
  assert.equal(crop[25], 2); // RGB input, not an edited transparent runtime.
  assert.deepEqual(provenance.source.sourceSize, [1897, 894]);
  assert.deepEqual(provenance.source.cropSize, [418, 112]);
  assert.equal(provenance.source.sourceSha256, expectedSourceSha);
  assert.equal(provenance.source.cropSha256, expectedCropSha);
  assert.equal(provenance.source.copiedSourceEqualsOriginal, true);
  assert.equal(provenance.source.cropDecodedPixelsEqualSourceRectangle, true);
  assert.match(input.operation, /saved source pixels only/);
});

test('root generation retains the exact prompt and one native crop argument', () => {
  const generation = provenance.generation;
  const promptBytes = read(`${prefix}/prompt.txt`);
  const promptArgument = promptBytes.toString('utf8').replace(/\r?\n$/, '');
  assert.equal(generation.tool, 'builtin:image_gen__imagegen');
  assert.equal(generation.callPerformedBy, 'root during this authorized task turn');
  assert.equal(generation.durationSeconds, 25.9);
  assert.equal(generation.exactArguments.prompt, promptArgument);
  assert.ok(promptArgument.includes('农贸市场'));
  assert.equal(generation.promptFileSha256, hash(promptBytes));
  assert.equal(generation.promptArgumentSha256, hash(Buffer.from(promptArgument, 'utf8')));
  assert.deepEqual(generation.exactArguments.referenced_image_paths, [path.join(source, 'title-source-native.png')]);
  assert.equal(generation.exactArguments.transparent_background, true);
  assert.deepEqual(Object.keys(generation.exactArguments).sort(), ['prompt', 'referenced_image_paths', 'transparent_background']);
  assert.match(generation.generatedOrigin, /exec-9e260955-9aa7-46a4-8b8d-1051bebed6fd\.png$/);
});

test('original generated PNG, archived raw and runtime are literal byte copies', () => {
  const asset = provenance.asset;
  const raw = read(`${prefix}/title-raw-v1.png`);
  const runtime = read(runtimePath);
  assert.ok(raw.equals(runtime));
  assert.equal(raw.length, 1093228);
  assert.equal(hash(raw), expectedAssetSha);
  assert.equal(hash(runtime), expectedAssetSha);
  assert.equal(provenance.generation.generatedOriginSha256, expectedAssetSha);
  assert.equal(provenance.generation.generatedOriginBytes, raw.length);
  if (fs.existsSync(provenance.generation.generatedOrigin)) {
    assert.ok(raw.equals(fs.readFileSync(provenance.generation.generatedOrigin)));
  }
  assert.equal(asset.rawPath, `${prefix}/title-raw-v1.png`);
  assert.equal(asset.runtimePath, runtimePath);
  assert.equal(asset.runtimeUrl, '/legacy/life/episode2/farm-market-title-v1.png');
  assert.equal(asset.rawSha256, expectedAssetSha);
  assert.equal(asset.runtimeSha256, expectedAssetSha);
  assert.equal(asset.bytes, raw.length);
  assert.deepEqual(asset.directCopy, { originEqualsRaw: true, rawEqualsRuntime: true, imagePixelOperations: [] });
  assert.equal(asset.format, 'PNG');
  assert.equal(asset.mode, 'RGBA');
  assert.deepEqual(asset.pngMetadata, {});
});

test('actual native RGBA proves clear corners, edges and three measured alpha bounds', () => {
  const png = readRgbaPng(read(runtimePath));
  assert.equal(png.width, 2170);
  assert.equal(png.height, 725);
  assert.deepEqual(png.corners, [0, 0, 0, 0]);
  const thresholds = [1, 20, 240];
  const boxes = Object.fromEntries(thresholds.map(t => [t, [png.width, png.height, -1, -1]]));
  const counts = Object.fromEntries(thresholds.map(t => [t, 0]));
  let edgeMax = 0, partial = 0, fullyOpaque = 0, maximum = 0, lowAlpha = 0;
  for (let y = 0; y < png.height; y++) for (let x = 0; x < png.width; x++) {
    const alpha = png.alphaAt(x, y);
    maximum = Math.max(maximum, alpha);
    if (alpha > 0 && alpha < 255) partial++;
    if (alpha === 255) fullyOpaque++;
    if (alpha > 0 && alpha < 20) lowAlpha++;
    if (x === 0 || y === 0 || x === png.width - 1 || y === png.height - 1) edgeMax = Math.max(edgeMax, alpha);
    for (const threshold of thresholds) if (alpha >= threshold) {
      counts[threshold]++;
      const box = boxes[threshold];
      box[0] = Math.min(box[0], x); box[1] = Math.min(box[1], y);
      box[2] = Math.max(box[2], x + 1); box[3] = Math.max(box[3], y + 1);
    }
  }
  assert.deepEqual(boxes, { 1: [106, 98, 2088, 709], 20: [109, 101, 2080, 616], 240: [111, 102, 2078, 615] });
  assert.deepEqual(counts, { 1: 803145, 20: 788375, 240: 775878 });
  assert.equal(png.transparent, 770105);
  assert.equal(partial, 802809);
  assert.equal(fullyOpaque, 336);
  assert.equal(lowAlpha, 14770);
  assert.equal(maximum, 255);
  assert.equal(edgeMax, 0);
  const alpha = provenance.asset.alpha;
  assert.deepEqual(alpha.bboxByMinimumAlpha, boxes);
  assert.deepEqual(alpha.corners, png.corners);
  assert.equal(alpha.edgeMaximumAlpha, edgeMax);
  assert.equal(alpha.transparentPixels, png.transparent);
  assert.equal(alpha.partialAlphaPixels, partial);
  assert.equal(alpha.fullyOpaquePixels, fullyOpaque);
  assert.equal(alpha.alphaAtLeast20Pixels, counts[20]);
  assert.equal(alpha.alphaAtLeast240Pixels, counts[240]);
  assert.equal(alpha.maximumAlpha, maximum);
  assert.equal(alpha.lowAlphaBelow20Pixels, lowAlpha);
  assert.deepEqual(alpha.visibleSizeAtAlpha20, [1971, 515]);
  assert.equal(alpha.bboxConvention, '[left, top, rightExclusive, bottomExclusive]');
});

test('355 by 78 proposal uses ink bounds and discloses aspect compression', () => {
  const css = provenance.cssSuggestion;
  assert.deepEqual(css.referenceInkTarget, { width: 355, height: 78, gameWidth: 1024, evidence: 'approximate screen occupancy provided by root; no new screen measurement' });
  const fit = css.relativeToVisibleInkTopLeft;
  const sx = 355 / 1971, sy = 78 / 515;
  close(fit.scaleX, sx); close(fit.scaleY, sy);
  close(fit.elementWidth, 2170 * sx); close(fit.elementHeight, 725 * sy);
  close(fit.elementLeft, -109 * sx); close(fit.elementTop, -101 * sy);
  close(fit.verticalCompressionComparedToUniformScale, sy / sx);
  close(css.uniformAspectAlternative.visibleInkHeight, 515 * sx);
  assert.equal(css.absoluteAnchorUnknown, true);
  assert.equal(css.runtimePixelEditingRequired, false);
  const reported = css.rootReportedChosenCss;
  assert.deepEqual([reported.left, reported.top, reported.width, reported.height], [31, -8, 391, 110]);
  close(reported.computedVisibleInk.left, 31 + 109 * 391 / 2170);
  close(reported.computedVisibleInk.top, -8 + 101 * 110 / 725);
  close(reported.computedVisibleInk.width, 1971 * 391 / 2170);
  close(reported.computedVisibleInk.height, 515 * 110 / 725);
  assert.match(reported.evidence, /does not inspect or assert app integration/);
});

test('source contact review and AI reconstruction boundary do not claim webpage acceptance', () => {
  assert.equal(provenance.title, '农贸市场');
  const contact = provenance.contactSheet;
  const bytes = read(contact.path);
  assert.equal(hash(bytes), contact.sha256);
  assert.equal(bytes.length, contact.bytes);
  assert.deepEqual([bytes.readUInt32BE(16), bytes.readUInt32BE(20)], [1220, 990]);
  assert.deepEqual(contact.size, [1220, 990]);
  assert.equal(contact.runtimePixelChanges, false);
  assert.equal(contact.currentWebpageRendered, false);
  assert.equal(contact.browserUsed, false);
  assert.equal(provenance.personalVisualReview.tool, 'view_image');
  assert.equal(provenance.personalVisualReview.visibleWording, '农贸市场');
  assert.equal(provenance.personalVisualReview.contactSheetReviewPending, false);
  assert.equal(provenance.personalVisualReview.contactSheetAcceptedAsAssetReview, true);
  assert.ok(provenance.personalVisualReview.reviewed.includes('original builtin generated PNG at native size'));
  assert.ok(provenance.personalVisualReview.reviewed.includes('saved original source crop at native size'));
  assert.match(provenance.personalVisualReview.reconstructionAssessment, /AI reconstruction rather than recovered/);
  for (const value of Object.values(provenance.boundaries)) assert.equal(value, false);
  assert.equal(provenance.rootReviewReported.acceptedWordingPaletteOutlineForIntegration, true);
  assert.equal(provenance.rootReviewReported.currentUiVisuallyAccepted, false);
  const doc = read(docPath).toString('utf8');
  assert.ok(doc.includes('AI 重建'));
  assert.ok(doc.includes('未证明当前页面的视觉位置'));
  assert.ok(doc.includes(expectedAssetSha));
});

test('formal freeze records every source artifact, runtime PNG, document and asset test', () => {
  const frozen = json('freeze-v1.json');
  assert.equal(frozen.version, 1);
  assert.equal(frozen.task, 'episode2-farm-market-title');
  assert.equal(frozen.runtimeWiredByThisTask, false);
  assert.equal(frozen.currentUiAccepted, false);
  assert.equal(frozen.excludedSelf, `${prefix}/freeze-v1.json`);
  const expected = fs.readdirSync(source).filter(name => name !== 'freeze-v1.json').map(name => `${prefix}/${name}`);
  expected.push(runtimePath, docPath, testPath);
  const paths = frozen.files.map(item => item.path);
  assert.equal(new Set(paths).size, paths.length);
  assert.deepEqual([...paths].sort(), expected.sort());
  for (const item of frozen.files) {
    assert.ok(!path.isAbsolute(item.path) && !item.path.split('/').includes('..'), item.path);
    assert.ok(item.path.startsWith(prefix + '/') || [runtimePath, docPath, testPath].includes(item.path), item.path);
    const bytes = read(item.path);
    assert.equal(bytes.length, item.bytes, item.path);
    assert.equal(hash(bytes), item.sha256, item.path);
  }
});
