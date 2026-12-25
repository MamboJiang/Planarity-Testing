const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
require('../browser/planarity.js');
require('../browser/proof.js');
require('../browser/input.js');
require('./fixtures.js');
require('../browser/obstruction.js');

function checkLayout(graph) {
  const proof = analyzeGraph(graph);
  const original = structuredClone({ graph, proof });
  const points = obstructionDrawing(graph, proof);
  assert.deepEqual({ graph, proof }, original);
  assert.deepEqual(obstructionDrawing(graph, proof), points);
  assert.equal(points.length, graph.labels.length);
  for (const [i, [x, y]] of points.entries()) {
    assert.ok(Number.isFinite(x) && Number.isFinite(y));
    for (let j = 0; j < i; j++) assert.ok(Math.hypot(points[j][0] - x, points[j][1] - y) > 1e-6);
  }

  for (const path of proof.paths) {
    const [x, y] = points[path.vertices[0]], [a, b] = points[path.vertices.at(-1)];
    let prev = 0;
    for (const v of path.vertices.slice(1, -1)) {
      const [u, w] = points[v];
      assert.ok(Math.abs((u - x) * (b - y) - (w - y) * (a - x)) < 1e-9);
      const t = ((u - x) * (a - x) + (w - y) * (b - y)) / ((a - x) ** 2 + (b - y) ** 2);
      assert.ok(t > prev && t < 1);
      prev = t;
      for (const other of proof.paths) {
        if (other === path) continue;
        const [p, q] = points[other.vertices[0]], [r, s] = points[other.vertices.at(-1)];
        assert.ok(Math.abs((u - p) * (s - q) - (w - q) * (r - p)) > 1e-6, 'a vertex hides a crossing');
      }
    }
  }
  return points;
}

test('the hidden obstruction retains every original vertex and both columns', () => {
  const points = checkLayout(examples['Hidden K₃,₃']);
  const [a, b, c, d, e, f] = points;
  assert.equal(a[0], b[0]);
  assert.equal(b[0], c[0]);
  assert.equal(d[0], e[0]);
  assert.equal(e[0], f[0]);
  assert.equal((d[0] - a[0]) / (c[1] - a[1]), 1.55);
  for (const [x, y] of points.slice(9)) assert.ok(Math.abs(x) > 1.55 || Math.abs(y) > 1);
});

test('the other obstruction stays next to the regular pentagon', () => {
  const points = checkLayout(examples['Two obstructions']);
  for (const [x, y] of points.slice(0, 5)) assert.ok(Math.abs(Math.hypot(x, y) - 1) < 1e-9);
  for (const [x] of points.slice(5)) assert.ok(x > 1);
});

test('all paths can be subdivided, even with isolated vertices', () => {
  for (const name of ['Complete · K₅', 'Bipartite · K₃,₃']) {
    const graph = examples[name];
    const labels = [...graph.labels, 'isolate'];
    const edges = [];
    for (const [i, [a, b]] of graph.edges.entries()) {
      let prev = a;
      for (let j = 0; j < i + 1; j++) {
        const v = labels.push('extra ' + labels.length) - 1;
        edges.push([prev, v]);
        prev = v;
      }
      edges.push([prev, b]);
    }
    checkLayout({ labels, edges });
  }
});

test('the two-column drawing separates the nine K₃,₃ crossings', () => {
  const graph = examples['Bipartite · K₃,₃'];
  const points = checkLayout(graph);
  const crossings = new Set();
  for (const [a, b] of graph.edges) {
    for (const [c, d] of graph.edges) {
      const dy = points[c][1] - points[a][1], end = points[b][1] - points[d][1];
      if (dy <= 0 || end <= 0) continue;
      const t = dy / (dy + end);
      const y = points[a][1] + t * (points[b][1] - points[a][1]);
      crossings.add(t.toFixed(5) + ',' + y.toFixed(5));
    }
  }
  assert.equal(crossings.size, 9);
});

test('the stress graph leaves label space and keeps most context edges away from the center', () => {
  const graph = parseGraph(readFileSync(join(__dirname, '../test_files/stress test.txt'), 'utf8'));
  const points = checkLayout(graph);
  assert.equal(points.length, 100);
  for (const [i, [x, y]] of points.entries()) {
    for (let j = 0; j < i; j++) assert.ok(Math.hypot(points[j][0] - x, points[j][1] - y) > 0.18);
  }
  // Measure straight chords here. The renderer can bend individual wires.
  const { pathOf } = analyzeGraph(graph);
  const throughCenter = graph.edges.filter(([a, b], id) => {
    const [x, y] = points[a], [u, v] = points[b];
    return pathOf[id] < 0 && Math.abs((x + u) / 2) < 1.4 && Math.abs((y + v) / 2) < 0.9;
  });
  assert.ok(throughCenter.length <= 16);
});

test('a grid attached on one side of the obstruction can occupy that side in two dimensions', () => {
  const graph = structuredClone(examples['Bipartite · K₃,₃']);
  const grid = examples['Grid · 4 × 6'];
  graph.labels.push(...grid.labels.map(label => 'grid' + label));
  graph.edges.push(...grid.edges.map(([a, b]) => [a + 6, b + 6]), [3, 6], [4, 12], [5, 18]);
  graph.points = graph.labels.map(() => [0, 0]);
  const points = checkLayout(graph);
  const x = points.slice(6).map(p => p[0]), y = points.slice(6).map(p => p[1]);
  assert.ok(Math.min(...x) > points[3][0]);
  assert.ok(Math.max(...x) - Math.min(...x) > 1.5);
  assert.ok(Math.max(...y) - Math.min(...y) > 1.5);
});

test('the file import layout keeps gray neighbors together and reduces crossings on both dense fixtures', () => {
  require('../browser/graph.js');
  for (const [file, limit] of [['stress test.txt', 2400], ['complexonewithconflict.txt', 270]]) {
    const graph = parseGraph(readFileSync(join(__dirname, '../test_files', file), 'utf8'));
    graph.points = GraphView.spread(graph);
    const proof = analyzeGraph(graph);
    const points = obstructionDrawing(graph, proof);
    const gray = graph.edges.filter((_, i) => proof.pathOf[i] < 0);
    const chords = gray.map(([a, b]) => [points[a], points[b]]);
    const side = (a, b, p) => (b[0] - a[0]) * (p[1] - a[1]) - (p[0] - a[0]) * (b[1] - a[1]);
    let crossings = 0, short = 0;
    for (const [i, [a, b]] of chords.entries()) {
      if (Math.hypot(a[0] - b[0], a[1] - b[1]) < 1.55) short++;
      for (let j = 0; j < i; j++) {
        const [c, d] = chords[j];
        if (side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0) crossings++;
      }
    }
    // Count straight segments before routing. The browser comparison uses
    // the final SVG curves, which can add or remove individual crossings.
    assert.ok(crossings < limit, file + ' has ' + crossings + ' gray crossings');
    assert.ok(short >= gray.length / 2, 'at least half the gray edges span less than half the red columns’ separation');
    for (const [i, [x, y]] of points.entries()) {
      for (let j = 0; j < i; j++) assert.ok(Math.hypot(points[j][0] - x, points[j][1] - y) > .4);
    }
  }
});

test('a witness on either end of a drawing stays on that end after fitting the whole graph', () => {
  for (const name of ['Complete · K₅', 'Bipartite · K₃,₃']) {
    const graph = structuredClone(examples[name]);
    const n = graph.labels.length;
    const grid = examples['Grid · 4 × 6'];
    graph.labels.push(...grid.labels.map(label => 'grid' + label));
    graph.edges.push(...grid.edges.map(([a, b]) => [a + n, b + n]), [0, n]);
    for (const side of [-1, 1]) {
      graph.points = graph.labels.map((_, v) => v < n
        ? [side * 10 + Math.cos(v), Math.sin(v)]
        : [(v - n) % 6 - 2.5, Math.floor((v - n) / 6)]);
      const points = checkLayout(graph);
      const gray = points.slice(n).map(p => side * p[0]);
      const red = points.slice(0, n).map(p => side * p[0]);
      assert.ok(Math.max(...gray) < Math.min(...red), name + ' lost its position on side ' + side);
    }
  }
});
