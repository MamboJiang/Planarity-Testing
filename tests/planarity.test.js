const test = require('node:test');
const assert = require('node:assert/strict');
require('../browser/planarity.js');

const k5 = [[0, 1], [0, 2], [0, 3], [0, 4], [1, 2], [1, 3], [1, 4], [2, 3], [2, 4], [3, 4]];
const k33 = [0, 1, 2].flatMap(u => [3, 4, 5].map(v => [u, v]));

test('K5, K3,3 and their subdivisions are edge-minimal obstructions', () => {
  for (const [n, base] of [[5, k5], [6, k33]]) {
    const split = base.flatMap(([u, v], i) => [[u, n + i], [n + i, v]]);
    for (const [size, edges] of [[n, base], [n + base.length, split]]) {
      assert.equal(Planarity.test(size, edges), false);
      assert.equal(Planarity.embedding(size, edges), null);
      for (const edge of edges) {
        assert.equal(Planarity.test(size, edges.filter(e => e !== edge)), true);
      }
    }
  }
});

test('each component is checked, including isolates and bridges', () => {
  assert.deepEqual(Planarity.embedding(0, []), []);
  assert.deepEqual(Planarity.embedding(5, [[3, 1], [0, 4]]), [[4], [3], [], [1], [0]]);
  assert.equal(Planarity.test(12, [[0, 1], ...k33.map(([u, v]) => [u + 4, v + 4])]), false);
});

test('planar rotations preserve every adjacency and trace the correct number of faces', () => {
  const edges = [...k5.slice(0, -1), [1, 5], [5, 6], [6, 1], [4, 7]];
  const n = 8;
  const order = Planarity.embedding(n, edges);
  const darts = new Set();
  for (const [u, v] of edges) {
    darts.add(u * n + v);
    darts.add(v * n + u);
  }
  let faces = 0;
  while (darts.size) {
    const first = darts.values().next().value;
    let u = Math.floor(first / n), v = first % n;
    do {
      assert.ok(darts.delete(u * n + v));
      const row = order[v];
      const index = row.indexOf(u);
      assert.notEqual(index, -1);
      [u, v] = [v, row[(index + 1) % row.length]];
    } while (u * n + v !== first);
    faces++;
  }
  assert.equal(n - edges.length + faces, 2);
});

test('a long path does not depend on the JavaScript recursion limit', () => {
  const path = Array.from({ length: 12000 }, (_, i) => [i, i + 1]);
  assert.equal(Planarity.embedding(path.length + 1, path).length, path.length + 1);
});
