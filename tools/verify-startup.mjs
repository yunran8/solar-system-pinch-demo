import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { startOrbit } from '../js/startup.js';

function fixture() {
  const classes = new Set(['gone']);
  const elements = {
    intro: { classList: { add: x => classes.add(x), remove: x => classes.delete(x) }, style: { removeProperty: x => assert.equal(x, 'display') } },
    startupFallback: { hidden: true },
    startupFallbackMessage: { textContent: '' },
    startMouse: { disabled: true },
    startCam: { disabled: true },
  };
  return { elements, classes, doc: { getElementById: id => elements[id] } };
}

const good = fixture();
assert.equal(await startOrbit(async () => {}, good.doc), true);
assert.equal(good.elements.startMouse.disabled, false);
assert.equal(good.elements.startCam.disabled, false);
assert.equal(good.elements.startupFallback.hidden, true);
assert.equal(good.classes.has('render-failed'), false);

for (const [reason, expected] of [
  ['Error creating WebGL context.', /WebGL/],
  ['Failed to fetch module', /资源暂时无法加载/],
]) {
  const failed = fixture();
  assert.equal(await startOrbit(async () => { throw new Error(reason); }, failed.doc), false);
  assert.equal(failed.elements.startupFallback.hidden, false);
  assert.equal(failed.elements.startMouse.disabled, true);
  assert.equal(failed.elements.startCam.disabled, true);
  assert.equal(failed.classes.has('gone'), false);
  assert.equal(failed.classes.has('render-failed'), true);
  assert.match(failed.elements.startupFallbackMessage.textContent, expected);
}
const html = await readFile(new URL('../lite.html', import.meta.url), 'utf8');
const index = await readFile(new URL('../index.html', import.meta.url), 'utf8');
for (const planet of ['mercury','venus','earth','mars','jupiter','saturn','uranus','neptune']) {
  assert.ok(html.includes('id="' + planet + '"'));
  assert.ok(html.includes('href="#' + planet + '"'));
}
assert.doesNotMatch(html, /<script\b|<canvas\b/i);
assert.match(index, /src="\.\/js\/startup\.js"/);
assert.match(index, /href="\.\/lite\.html"/);
console.log('PASS: normal startup, WebGL failure, module failure, and 8 lightweight cards.');
