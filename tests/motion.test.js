const test = require('node:test');
const assert = require('node:assert/strict');
for (const name of ['planarity', 'proof', 'obstruction', 'motion']) require('../browser/' + name + '.js');
require('./fixtures.js');

function at(sample, points, t) {
  const frame = points.map(() => [0, 0]);
  sample(t, frame);
  assert.ok(frame.flat().every(Number.isFinite));
  return frame;
}

test('a reversed grid straightens in place without folding or changing the input', () => {
  const { labels, edges } = examples['Grid · 4 × 6'];
  const grid = labels.map((_, v) => [120 - 48 * (v % 6), 60 - 48 * Math.floor(v / 6)]);
  const input = grid.map(([x, y]) => [-x + y * .2, -y - 24]);
  const before = structuredClone({ grid, input });
  const motion = GraphMotion.planar(input, grid, edges, 600, 440);
  assert.deepEqual(at(motion, grid, 0), input);
  const mid = at(motion, grid, .35);
  assert.notDeepEqual(mid, input);
  for (let frame = 0; frame <= 100; frame++) {
    const points = at(motion, grid, frame / 100);
    for (const [a, b] of edges) {
      assert.ok(Math.hypot(points[a][0] - points[b][0], points[a][1] - points[b][1]) > 40);
    }
  }
  assert.deepEqual(at(motion, grid, 1), grid.map(([x, y]) => [-x, -24 - y]));
  assert.deepEqual(at(motion, grid, .35), mid);
  assert.deepEqual({ grid, input }, before);
});

test('free springs respond to dragging, keep the selected vertex pinned and replay deterministically', () => {
  const input = [[-150, 0], [0, 0], [150, 0]];
  const edges = [[0, 1], [1, 2]];
  const motion = GraphMotion.planar(input, null, edges, 660, 480);
  const free = at(motion, input, 1);
  const state = structuredClone(free);
  state[0][1] = 100;
  const tick = GraphMotion.springs(state, edges, 660, 480);
  for (let i = 0; i < 30; i++) tick(0);
  assert.equal(state[0][1], 100);
  assert.ok(state[1][1] > 5);
  assert.deepEqual(at(motion, input, 0), input);
  assert.deepEqual(at(motion, input, 1), free);
});

test('spring relaxation leaves room between vertices and unrelated segments', () => {
  for (const name of ['planarity', 'balanced', 'drawing']) require('../browser/' + name + '.js');
  const edges = [[1, 0], [2, 0], [3, 0], [4, 2], [5, 2], [6, 0], [7, 0], [8, 3], [9, 8],
    [10, 2], [11, 1], [12, 7], [1, 10], [10, 3], [2, 6], [7, 4], [6, 1], [1, 8], [3, 11], [3, 7], [7, 10]];
  const drawing = planarDrawing(Planarity.embedding(13, edges));
  const bounds = [0, 1].map(axis => {
    const values = drawing.map(p => p[axis]);
    return [Math.min(...values), Math.max(...values)];
  });
  const scale = Math.min(...bounds.map(([a, b], axis) => (axis ? 540 : 680) / (b - a)));
  const points = drawing.map(p => p.map((d, i) => (d - (bounds[i][0] + bounds[i][1]) / 2) * scale));
  const motion = GraphMotion.planar(points, null, edges, 770, 640);
  for (let frame = 0; frame <= 120; frame++) {
    const state = at(motion, points, frame / 120);
    for (const [a, b] of edges) {
      const [x, y] = state[a], dx = state[b][0] - x, dy = state[b][1] - y;
      for (const [v, [u, w]] of state.entries()) {
        if (v === a || v === b) continue;
        const t = Math.max(0, Math.min(1, ((u - x) * dx + (w - y) * dy) / (dx * dx + dy * dy)));
        assert.ok(Math.hypot(u - x - t * dx, w - y - t * dy) >= 20 - 1e-6);
      }
    }
  }
});

for (const name of ['Hidden K₃,₃', 'Two obstructions']) {
  test(name + ' moves the actual path endpoints and rewinds without a jump', () => {
    const graph = examples[name], proof = analyzeGraph(graph);
    const target = obstructionDrawing(graph, proof).map(p => p.map(n => 150 * n));
    const input = graph.points.map(([x, y]) => [x - 250, y - 120]);
    const motion = GraphMotion.obstruction(input, target, proof.paths);
    assert.deepEqual(at(motion, input, 0), input);
    assert.deepEqual(at(motion, input, .3), input, 'colors change before vertices move');
    const midway = at(motion, input, 1.5);
    assert.notDeepEqual(midway, at(motion, input, 1));
    assert.notDeepEqual(midway, at(motion, input, 2));
    const landed = new Set();
    let time = 1;
    for (const { vertices } of proof.paths) {
      for (let i = 1; i < vertices.length; i++) {
        time++;
        landed.add(vertices[i - 1]);
        landed.add(vertices[i]);
        const points = at(motion, input, time);
        for (const v of landed) {
          for (const axis of [0, 1]) assert.ok(Math.abs(points[v][axis] - target[v][axis]) < 1e-8);
        }
      }
    }
    const last = at(motion, input, time);
    for (const v of last.keys()) {
      for (const axis of [0, 1]) assert.ok(Math.abs(last[v][axis] - target[v][axis]) < 1e-8);
    }
    for (let t = time; t > 0; t--) {
      const a = at(motion, input, t - .0001), b = at(motion, input, t + .0001);
      assert.ok(a.every(([x, y], v) => Math.hypot(x - b[v][0], y - b[v][1]) < .001));
    }
    assert.deepEqual(at(motion, input, 1.5), midway);
  });
}
