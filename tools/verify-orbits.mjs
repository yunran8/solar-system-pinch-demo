/* node tools/verify-orbits.mjs — no GPU or browser needed for the orbital geometry. */
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three/three.module.js';
import { displayOrbit, displayPosition, heliocentric, orbitalElements, jdFromDate } from '../js/ephemeris.js';
import { ORBITS, scenePoint, overviewFraming, clampElevation } from '../js/orbit-layout.js';

function close(actual, expected, tol = 1e-8) {
  assert.ok(Math.abs(actual - expected) < tol, `${actual} != ${expected} (tol ${tol})`);
}
const vec = p => new THREE.Vector3(p.x, p.y, p.z);
const sceneVec = p => new THREE.Vector3(...scenePoint(p));

const dates = ['2000-01-01T12:00:00Z', '2027-01-02T00:00:00Z', '2049-12-31T00:00:00Z'].map(s => jdFromDate(new Date(s)));
for (const jd of dates) for (const { key, a } of ORBITS) {
  const el = orbitalElements(key, jd);
  const path = displayOrbit(key, jd, a, 256);
  assert.equal(path.length, 257);
  close(vec(path[0]).distanceTo(vec(path[256])), 0);
  close(path[0].r, a * (1 - el.e));
  close(path[128].r, a * (1 + el.e));
  const secondFocus = vec(path[0]).add(vec(path[128]));
  close(secondFocus.length(), 2 * a * el.e);
  close(vec(path[64]).distanceTo(secondFocus) + path[64].r, 2 * a);
  close(vec(path[0]).distanceTo(vec(path[128])), 2 * a);
  close(vec(path[64]).distanceTo(vec(path[192])), 2 * a * Math.sqrt(1 - el.e ** 2));
  const current = displayPosition(key, jd, a);
  close(vec(current).distanceTo(secondFocus) + current.r, 2 * a);
  // The scene uses an orthogonal axis remap, plus uniform semimajor-axis scaling.
  const eph = heliocentric(key, jd);
  close(vec(current).distanceTo(vec(eph).multiplyScalar(a / el.a)), 0);
  // Physical orbital inclination must not be flattened to the XZ plane.
  if (Math.abs(el.I) > .01) {
    assert.ok(path.some(p => Math.abs(scenePoint(p)[1]) > .015));
  }
  // Scene geometry refreshed every seven simulated days: bounds remain extremely close.
  const next = displayPosition(key, jd + 6.99, a);
  close(vec(next).distanceTo(secondFocus) + next.r, 2 * a, 0.001);
}
console.log('PASS: 8 planets x 3 epochs — closed ellipse, both foci, eccentricity, inclination, radial motion and consistent path.');

const jd = dates[1];
for (const aspect of [390/844, 3/4, 1, 1366/900, 16/9, 21/9]) {
  const fit = overviewFraming(aspect);
  const camera = new THREE.PerspectiveCamera(45, aspect, .1, 6000);
  for (const angle of [0, Math.PI/4, Math.PI/2, Math.PI, 3*Math.PI/2]) {
    camera.position.set(Math.sin(angle) * fit.radius, fit.height, Math.cos(angle) * fit.radius);
    camera.lookAt(0,0,0);
    camera.updateMatrixWorld();
    for (const {key, a} of ORBITS) {
      for (const p of displayOrbit(key, jd, a, 128)) {
        const projected = sceneVec(p).project(camera);
        assert.ok(Math.abs(projected.x) < 0.91 && Math.abs(projected.y) < 0.91, `${key} clipped: ${aspect}, ${angle}, ${projected.toArray()}`);
      }
    }
  }
  // Zoom does not abruptly change viewing angle.
  close(clampElevation(fit.height * .85, fit.radius * .85) / (fit.radius * .85), fit.height/fit.radius);
}
console.log('PASS: 6 viewport ratios x 5 camera headings — all orbital paths fit; zoom preserves elevation.');
