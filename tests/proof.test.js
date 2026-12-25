const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
for (const name of ['planarity', 'balanced', 'drawing', 'input', 'proof', 'obstruction', 'graph']) {
  require('../browser/' + name + '.js');
}

require('./fixtures.js');

function checkWitness(graph, proof) {
  const edges = proof.witness.map(i => graph.edges[i]);
  assert.equal(Planarity.test(graph.labels.length, edges), false);
  for (const edge of edges) {
    assert.equal(Planarity.test(graph.labels.length, edges.filter(e => e !== edge)), true);
  }
  const internal = new Set();
  const used = new Set();
  for (const [i, path] of proof.paths.entries()) {
    assert.equal(path.vertices.length, path.edges.length + 1);
    for (const [j, id] of path.edges.entries()) {
      assert.equal(proof.pathOf[id], i);
      assert.ok(!used.has(id));
      used.add(id);
      assert.deepEqual(new Set(path.vertices.slice(j, j + 2)), new Set(graph.edges[id]));
    }
    for (const v of path.vertices.slice(1, -1)) {
      assert.ok(!internal.has(v) && !proof.left.includes(v) && !proof.right.includes(v));
      internal.add(v);
    }
  }
  assert.deepEqual(used, new Set(proof.witness));
  const redrawn = GraphView.scene(graph, proof, 'redraw');
  assert.equal(redrawn.points.length, graph.labels.length);
  assert.deepEqual(redrawn.edges.map(({ a, b }) => [a, b]), graph.edges);
  assert.deepEqual(redrawn.edges.map(({ path }) => path), proof.pathOf);
  assert.equal(proof.paths.length, proof.type === 'K₅' ? 10 : 9);
  for (const { vertices } of proof.paths) {
    assert.ok(proof.left.includes(vertices[0]));
    assert.ok((proof.right.length ? proof.right : proof.left).includes(vertices.at(-1)));
  }
}

test('redrawing keeps all 19 edges and the exact subdivided path', () => {
  const graph = examples['Hidden K₃,₃'];
  const proof = analyzeGraph(graph);
  checkWitness(graph, proof);
  assert.deepEqual(proof.paths[0].vertices.map(v => graph.labels[v]), ['A', 'G', 'H', 'F']);
  assert.equal(proof.witness.length, 12);
  assert.equal(GraphView.scene(graph, proof, 'redraw').edges.length, 19);
  for (const id of proof.paths[0].edges) {
    assert.ok(analyzeGraph({ ...graph, edges: graph.edges.filter((_, i) => i !== id) }).planar);
  }
});

test('chains still resolve after changing edge direction, order and vertex IDs', () => {
  for (const name of ['Complete · K₅', 'Bipartite · K₃,₃']) {
    const base = examples[name];
    const n = base.labels.length;
    const graph = {
      labels: Array.from({ length: n + base.edges.length + 1 }, (_, i) => 'v' + (i * 47)),
      edges: base.edges.flatMap(([a, b], i) => [[n + i, a], [b, n + i]]).reverse(),
    };
    graph.edges.push([n, graph.labels.length - 1]);
    const proof = analyzeGraph(graph);
    checkWitness(graph, proof);
    assert.ok(proof.paths.every(path => path.edges.length === 2));
    assert.equal(proof.pathOf.at(-1), -1);
  }
});

test('the full graph can have a second obstruction after removing an edge', () => {
  const graph = examples['Two obstructions'];
  const first = analyzeGraph(graph);
  assert.equal(first.type, 'K₅');
  const edited = { ...graph, edges: graph.edges.filter((_, i) => i !== first.witness[0]) };
  const second = analyzeGraph(edited);
  assert.equal(second.type, 'K₃,₃');
  checkWitness(edited, second);
});

test('block pruning keeps the reverse-deletion witness for dense and reordered inputs', t => {
  const graph = parseGraph(fs.readFileSync('test_files/stress test.txt', 'utf8'));
  const n = graph.labels.length;
  const checks = t.mock.method(Planarity, 'test');
  for (const edges of [graph.edges, [...graph.edges].reverse()]) {
    let expected = Array.from(edges.keys());
    for (let i = edges.length - 1; i >= 0; i--) {
      const trial = expected.filter(id => id !== i);
      if (!Planarity.test(n, trial.map(id => edges[id]))) expected = trial;
    }
    checks.mock.resetCalls();
    const proof = analyzeGraph({ labels: graph.labels, edges });
    assert.deepEqual(proof.witness, expected);
    assert.ok(checks.mock.calls.every(call => call.arguments[1].length < 3 * n - 5));
    if (edges === graph.edges) assert.ok(checks.mock.callCount() < edges.length / 4);
  }
});

test('an entirely essential subdivision survives every block split', () => {
  const labels = Array.from({ length: 33 }, (_, i) => String(i));
  const edges = examples['Bipartite · K₃,₃'].edges.flatMap(([u, v], i) => {
    const a = 6 + 3 * i;
    return [[u, a], [a, a + 1], [a + 1, a + 2], [a + 2, v]];
  });
  const proof = analyzeGraph({ labels, edges });
  assert.deepEqual(proof.witness, Array.from(edges.keys()));
  checkWitness({ labels, edges }, proof);
});

test('both cycle drawings preserve the input, use distinct coordinates and add no diagonals', () => {
  const graph = examples['Cycle · C₁₀'];
  const before = structuredClone(graph);
  const proof = analyzeGraph(graph);
  assert.deepEqual(proof.layouts, ['cycle']);
  const polygon = GraphView.scene(graph, proof, 'planar');
  const comparison = GraphView.scene(graph, proof, 'compare');
  assert.deepEqual(polygon.edges, comparison.edges);
  assert.deepEqual(comparison.edges.map(e => [e.a, e.b]), before.edges);
  assert.notDeepEqual(polygon.points, comparison.points);
  assert.deepEqual(graph, before);
});

test('repository examples can be decided on contents and supply checkable certificates', () => {
  for (const [file, planar] of Object.entries({
    'triangle': true, 'complexonenoconflict': true, 'planar_graph': true, 'grid_planar': true,
    'test_with_errors': true, 'test_with_errors_mixed': true, 'complexonewithconflict': false,
    'k33_non_planar': false, 'k5_non_planar': false, 'stress test': false,
    'complex_multi_conflict': false, 'goldner_harary': false,
  })) {
    const graph = parseGraph(fs.readFileSync('test_files/' + file + '.txt', 'utf8'));
    const proof = analyzeGraph(graph);
    assert.equal(proof.planar, planar, file);
    if (!planar) checkWitness(graph, proof);
  }
});

test('the same stress graph gives different certificates when the first ten edges form a K5', () => {
  const graph = parseGraph(fs.readFileSync('test_files/stress test.txt', 'utf8'));
  const original = analyzeGraph(graph);
  assert.equal(original.type, 'K₃,₃');
  assert.deepEqual(original.witness.map(id => id + 1), [3, 4, 5, 11, 12, 13, 18, 19, 20]);
  assert.ok(Planarity.test(graph.labels.length, graph.edges.slice(0, 19)));
  assert.ok(!Planarity.test(graph.labels.length, graph.edges.slice(0, 20)));

  const inClique = ([a, b]) => a < 5 && b < 5;
  const edges = graph.edges.filter(inClique).concat(graph.edges.filter(edge => !inClique(edge)));
  assert.deepEqual(new Set(edges), new Set(graph.edges));
  const reordered = analyzeGraph({ ...graph, edges });
  assert.equal(reordered.type, 'K₅');
  assert.deepEqual(reordered.left, [0, 1, 2, 3, 4]);
  assert.deepEqual(reordered.witness, Array.from({ length: 10 }, (_, i) => i));
});
