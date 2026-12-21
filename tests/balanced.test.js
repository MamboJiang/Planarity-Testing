const test = require('node:test');
const assert = require('node:assert/strict');
require('../browser/planarity.js');
require('../browser/balanced.js');

const cycle = (n, offset = 0) => Array.from({ length: n }, (_, i) => [offset + i, offset + (i + 1) % n]);
const distance = ([x, y], [u, v]) => Math.hypot(x - u, y - v);
const close = (x, y) => assert.ok(Math.abs(x - y) < 1e-6, `${x} differs from ${y}`);

function layout(n, edges) {
  const rotation = Planarity.embedding(n, edges);
  const original = structuredClone(rotation);
  const points = balancedDrawing(rotation, [...rotation.keys()]);
  assert.deepEqual(rotation, original);
  assert.equal(points.size, n);
  for (const [v, p] of points) {
    assert.ok(p[0] >= 0 && p[1] <= 0);
    const angle = u => Math.atan2(points.get(u)[1] - p[1], points.get(u)[0] - p[0]);
    const order = rotation[v].slice().sort((a, b) => angle(a) - angle(b));
    const first = order.indexOf(rotation[v][0]);
    assert.deepEqual(order.slice(first).concat(order.slice(0, first)), rotation[v]);
    for (const [u, q] of points) if (u !== v) assert.ok(distance(p, q) >= 2 - 1e-7);
  }
  return points;
}

test('a square stays square when a diagonal is added', () => {
  const points = layout(4, [...cycle(4), [0, 2]]);
  for (const [u, v] of cycle(4)) close(distance(points.get(u), points.get(v)), 2);
  close(distance(points.get(0), points.get(2)), 2 * Math.SQRT2);
});

test('K4 and a wheel place the interior vertex at the center', () => {
  for (const n of [3, 8]) {
    const points = layout(n + 1, [...cycle(n), ...cycle(n).map(([v]) => [v, n])]);
    const all = [...points.values()];
    const center = [0, 1].map(i => all.reduce((sum, p) => sum + p[i], 0) / all.length);
    const radii = all.map(p => distance(p, center)).sort((a, b) => a - b);
    close(radii[0], 0);
    for (const r of radii.slice(1)) close(r, radii[1]);
  }
});

test('cube draws two concentric squares', () => {
  const points = layout(8, [...cycle(4), ...cycle(4, 4), ...cycle(4).map(([v]) => [v, v + 4])]);
  const radii = [...points.values()].map(p => distance(p, [3, -3])).sort((a, b) => a - b);
  radii.forEach((r, i) => close(r, i < 4 ? Math.SQRT2 : 3 * Math.SQRT2));
});

test('branches respect rotation and align children by depth', () => {
  const points = layout(7, [[0, 1], [0, 2], [0, 3], [1, 4], [1, 5], [2, 6]]);
  for (const v of [1, 2, 3]) close(points.get(v)[1], -2);
  for (const v of [4, 5, 6]) close(points.get(v)[1], 0);
});

test('a branching tail grows outward without distorting its square', () => {
  const edges = [...cycle(4), [0, 4], [4, 5], [4, 6]];
  const points = layout(7, edges);
  for (const [a, b] of edges) close(distance(points.get(a), points.get(b)), 2);
  close(distance(points.get(0), points.get(2)), 2 * Math.SQRT2);
  close(distance(points.get(2), points.get(4)), 2 * Math.SQRT2 + 2);
});

test('leaves on opposite faces of a square stay on the correct side', () => {
  const points = layout(6, [...cycle(4), [0, 4], [2, 5]]);
  const center = [0, 1].map(i => (points.get(0)[i] + points.get(2)[i]) / 2);
  const radii = [4, 5].map(v => distance(center, points.get(v))).sort((a, b) => a - b);
  close(radii[0], 0);
  assert.ok(radii[1] > distance(center, points.get(0)));
});

test('the common junction of two equal cycles sits between them', () => {
  const points = layout(7, [...cycle(4), [0, 4], [4, 5], [5, 6], [6, 0]]);
  for (const [a, b] of [[1, 4], [2, 5], [3, 6]]) {
    for (const i of [0, 1]) close((points.get(a)[i] + points.get(b)[i]) / 2, points.get(0)[i]);
  }
});

test('only the requested component is drawn, and collapsed interiors fall back', () => {
  const rotation = Planarity.embedding(10, [...cycle(4, 6), [6, 8],
    ...[2, 3, 4, 5].flatMap(v => [[0, v], [1, v]])]);
  assert.equal(balancedDrawing(rotation, [6, 7, 8, 9]).size, 4);
  // K2,4 would put both interior vertices at the same midpoint.
  assert.equal(balancedDrawing(rotation, [0, 1, 2, 3, 4, 5]), null);
});
