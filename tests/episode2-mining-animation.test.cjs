'use strict';

// Asset-derived checks for the sprite sequence and registration. These do not
// render the game and must not be reported as browser/user-path acceptance.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const postcss = require('postcss');

const project = path.resolve(__dirname, '..');
const css = postcss.parse(fs.readFileSync(path.join(project, 'public/legacy/local-mining.css'), 'utf8'));
const evidence = path.join(project, 'evidence/episode2/mining-animation-manifest.json');
const manifest = JSON.parse(fs.readFileSync(fs.existsSync(evidence) ? evidence : path.join(__dirname, 'fixtures/mining-bounds.json'), 'utf8'));
const strip = fs.readFileSync(path.join(project, 'public/legacy/canvas/dig_mine/diging.png'));
const standing = fs.readFileSync(path.join(project, 'public/legacy/canvas/dig_mine/assets/no7.png'));
const selector = '#miningLayer .mining-robot-sprite[data-digging=true]';

function declarations(rule) {
  return Object.fromEntries(rule.nodes.filter(node => node.type === 'decl').map(node => [node.prop, node.value]));
}
function findRule(wanted) {
  let found;
  css.walkRules(rule => { if (rule.selector === wanted) found = declarations(rule); });
  assert.ok(found, `missing CSS rule ${wanted}`);
  return found;
}
function pngSize(data) {
  assert.equal(data.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
  assert.equal(data.subarray(12, 16).toString('ascii'), 'IHDR');
  return [data.readUInt32BE(16), data.readUInt32BE(20)];
}
function close(actual, expected, tolerance = 0.000001) {
  assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} != ${expected}`);
}
function timeline() {
  const styles = findRule(selector);
  const match = styles.animation.match(/^mining-dig\s+([\d.]+)s\s+steps\(\s*(\d+)\s*,\s*(start|end)\s*\)\s+infinite$/);
  assert.ok(match, 'sprite animation must expose its discrete frame timing');
  let keyframes;
  css.walkAtRules('keyframes', rule => { if (rule.params === 'mining-dig') keyframes = rule; });
  assert.ok(keyframes, 'missing mining-dig keyframes');
  const frames = Object.fromEntries(keyframes.nodes.map(node => [node.selector, declarations(node)]));
  const from = Number.parseFloat(frames.from['background-position']);
  const to = Number.parseFloat(frames.to['background-position']);
  const count = Number(match[2]);
  const start = match[3] === 'start';
  return {
    duration: Number(match[1]), count, start, from, to,
    at(progress) {
      // CSS steps(n,start) advances one step at the beginning of each interval.
      const step = Math.min(count, Math.floor(progress * count) + (start ? 1 : 0));
      return from + (to - from) * step / count;
    },
  };
}

test('CSS parses and runtime mining images remain byte-identical source assets', () => {
  assert.deepEqual(pngSize(strip), [2246, 200]);
  assert.deepEqual(pngSize(standing), [144, 200]);
  assert.equal(crypto.createHash('sha256').update(strip).digest('hex'), '3468880560fe6521d62e2dbdf4ec6bc00ce1010fc8ae37143a7f36697fbd2167');
  assert.equal(crypto.createHash('sha256').update(standing).digest('hex'), '195129406d4f347d33823efeea4b3ce1ec75747bbd9d47abef0c614d522677be');
});

test('all fourteen visible cells play right to left, including the first/last interval', () => {
  const sequence = timeline();
  const [width] = pngSize(strip);
  assert.equal(sequence.duration, 1.5);
  assert.equal(sequence.count, 14);
  assert.equal(sequence.start, true);
  assert.equal(sequence.from, -width);
  assert.equal(sequence.to, 0);
  const stride = width / sequence.count;
  const indexes = [];
  for (let interval = 0; interval < sequence.count; interval++) {
    const offset = sequence.at((interval + 0.5) / sequence.count);
    const index = -offset / stride;
    close(index, 13 - interval);
    assert.ok(offset <= 0 && offset >= -13 * stride, 'animation may not expose a blank cell outside the image');
    indexes.push(Math.round(index) || 0);
  }
  assert.deepEqual(indexes, [...Array(14)].map((_, index) => 13 - index));
  close(sequence.at(0), -13 * stride);
  close(sequence.at(1 - Number.EPSILON), 0);
});

test('the sprite viewport covers one exact cell and reduced motion retains a valid pose', () => {
  const styles = findRule(selector);
  const [width, height] = pngSize(strip);
  close(Number.parseFloat(styles.width), width / 14);
  close(Number.parseFloat(styles.height), height);
  assert.equal(styles.overflow, 'hidden');
  const background = styles.background.match(/diging\.png'\)\s+(-?[\d.]+)px\s+0\/([\d.]+)px\s+([\d.]+)px\s+no-repeat/);
  assert.ok(background, 'sprite background must use a single nonrepeating source strip');
  close(Number(background[1]), -13 * width / 14);
  assert.equal(Number(background[2]), width);
  assert.equal(Number(background[3]), height);
  let reduction;
  css.walkAtRules('media', media => {
    if (media.params === '(prefers-reduced-motion:reduce)') {
      media.walkRules(rule => {
        if (rule.selector.includes('.mining-robot-sprite[data-digging=true]')) reduction = declarations(rule);
      });
    }
  });
  assert.equal(reduction?.animation, 'none');
});

test('every actual source frame keeps the face and foot registered when digging starts', () => {
  const styles = findRule(selector);
  assert.equal(styles.inset, 'auto');
  assert.equal(styles['transform-origin'], '0 0');
  const scale = Number(styles.transform.match(/^scale\(([\d.]+)\)$/)?.[1]);
  assert.ok(Number.isFinite(scale));
  const left = Number.parseFloat(styles.left), top = Number.parseFloat(styles.top);
  const reference = manifest.registration.standingFaceCenterInRobot;
  assert.equal(manifest.frames.length, 14);
  for (const frame of manifest.frames) {
    const [x0, y0, x1, y1] = frame.cyanBounds;
    const face = [left + (x0 + x1) / 2 * scale, top + (y0 + y1) / 2 * scale];
    close(face[0], reference[0], 1);
    close(face[1], reference[1], 1);
    close(top + frame.alphaBounds[3] * scale, 90, 1);
  }
});

test('left digging mirrors right digging around the standing robot center without moving vertically', () => {
  const styles = findRule(selector);
  const mirrored = findRule(selector + '[data-direction=left]');
  const robot = findRule('#miningLayer .mining-robot');
  const scale = Number(styles.transform.match(/^scale\(([\d.]+)\)$/)?.[1]);
  const match = mirrored.transform.match(/^scale\((-?[\d.]+),([\d.]+)\)$/);
  assert.ok(match);
  close(Number(match[1]), -scale);
  close(Number(match[2]), scale);
  close(Number.parseFloat(styles.left) + Number.parseFloat(mirrored.left), Number.parseFloat(robot.width));
  assert.equal(mirrored.top, undefined, 'mirroring inherits the same vertical registration');
});
