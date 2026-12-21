const test = require('node:test');
const assert = require('node:assert/strict');
require('../browser/planarity.js');
require('../browser/balanced.js');
require('../browser/drawing.js');

function verifyDrawing(rotation) {
  const original = structuredClone(rotation);
  const points = planarDrawing(rotation);
  assert.deepEqual(rotation, original);
  assert.equal(points.length, rotation.length);
  assert.equal(new Set(points.map(String)).size, rotation.length);
  assert.ok(points.every(p => p.every(Number.isFinite)));

  const edges = [];
  for (const [v, neighbors] of rotation.entries()) {
    for (const u of neighbors) if (v < u) edges.push([v, u]);
    // In screen coordinates, increasing atan2 is clockwise.
    const [x, y] = points[v];
    const angle = u => Math.atan2(points[u][1] - y, points[u][0] - x);
    const around = [...neighbors].sort((a, b) => angle(a) - angle(b));
    const first = around.indexOf(neighbors[0]);
    assert.deepEqual(around.slice(first).concat(around.slice(0, first)), neighbors);
  }

  function side(a, b, c) {
    const [x, y] = points[a], [u, v] = points[b], [s, t] = points[c];
    return Math.sign((u - x) * (t - y) - (v - y) * (s - x));
  }

  for (const [a, b] of edges) {
    for (const c of points.keys()) {
      if (c === a || c === b || side(a, b, c)) continue;
      const onSegment = points[c].every((x, i) => (x - points[a][i]) * (x - points[b][i]) <= 0);
      assert.ok(!onSegment, `vertex ${c} lies on edge ${a}–${b}`);
    }
    for (const [c, d] of edges) {
      const cross = side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0;
      assert.ok(!cross, `edges ${a}–${b} and ${c}–${d} cross`);
    }
  }
}

test('empty graph and disconnected components including isolated vertices', () => {
  verifyDrawing([]);
  verifyDrawing([[], [2], [1], [4, 5], [5, 3], [3, 4], [7, 9], [6, 8], [7, 9], [8, 6]]);
});

test('planar K4 preserves the rotation and separates all six segments', () => {
  verifyDrawing([[1, 2, 3], [0, 3, 2], [1, 3, 0], [0, 2, 1]]);
});

test('articulation points, bridges and leaves remain visible', () => {
  verifyDrawing([[1, 2, 3, 4, 5], [0, 2], [0, 1], [0, 4], [0, 3], [0, 6, 7], [5], [5]]);
});

test('a cycle with out-of-order IDs stays a regular polygon alongside a path and isolate', () => {
  const edges = [[0, 3], [3, 5], [5, 1], [1, 4], [4, 2], [2, 0], [8, 6], [6, 9], [9, 7]];
  const rotation = Planarity.embedding(11, edges);
  verifyDrawing(rotation);
  const modes = [];
  const points = planarDrawing(rotation, mode => modes.push(mode));
  assert.deepEqual(modes, ['cycle', 'path', 'isolate']);
  for (const [a, b] of edges) {
    const length = Math.hypot(points[a][0] - points[b][0], points[a][1] - points[b][1]);
    assert.ok(Math.abs(length - 2) < 1e-10);
  }
  const cycle = points.slice(0, 6);
  const cx = cycle.reduce((sum, p) => sum + p[0], 0) / 6;
  const cy = cycle.reduce((sum, p) => sum + p[1], 0) / 6;
  for (const [x, y] of cycle) assert.ok(Math.abs(Math.hypot(x - cx, y - cy) - 2) < 1e-10);
  assert.equal(new Set(points.slice(6, 10).map(p => p[1])).size, 1);
});

test('the 6 by 10 grid is rectangular regardless of vertex labels', () => {
  const edges = [];
  const id = i => (i * 13 + 19) % 60;
  for (let i = 0; i < 60; i++) {
    if (i % 6 < 5) edges.push([id(i), id(i + 1)]);
    if (i < 54) edges.push([id(i), id(i + 6)]);
  }
  const rotation = Planarity.embedding(60, edges);
  verifyDrawing(rotation);
  const points = planarDrawing(rotation, mode => assert.equal(mode, 'grid'));
  assert.equal(new Set(points.map(p => p[0])).size, 10);
  assert.equal(new Set(points.map(p => p[1])).size, 6);
  for (const [a, b] of edges) {
    assert.equal(Math.hypot(points[a][0] - points[b][0], points[a][1] - points[b][1]), 2);
  }
});

test('repairing the demo separates crowded vertices and leaves the comparison intact', () => {
  require('../browser/examples.js');
  const { labels, edges } = examples['Hidden K₃,₃'];
  const rotation = Planarity.embedding(labels.length, edges.slice(1));
  verifyDrawing(rotation);
  const original = planarDrawing(rotation, null, true);
  const relaxed = planarDrawing(rotation);
  assert.deepEqual(planarDrawing(rotation, null, true), original);
  assert.deepEqual(planarDrawing(rotation), relaxed);

  function relativeGap(points) {
    const xs = points.map(p => p[0]), ys = points.map(p => p[1]);
    const span = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
    let closest = Infinity;
    for (const [i, [x, y]] of points.entries()) {
      for (let j = 0; j < i; j++) closest = Math.min(closest, Math.hypot(x - points[j][0], y - points[j][1]));
    }
    return closest / span;
  }
  assert.ok(relativeGap(relaxed) > 2 * relativeGap(original));
});
