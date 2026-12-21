const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
require('../browser/input.js');

test('edge lists preserve first-seen vertices, discard loops and duplicates', () => {
  assert.deepEqual(parseGraph('# graph\nB A\nA B\nC C # isolated\n'), {
    labels: ['B', 'A', 'C'], edges: [[0, 1]]
  });
});

test('two columns are always an edge list', () => {
  assert.deepEqual(parseGraph('0 1\n1 0'), { labels: ['0', '1'], edges: [[0, 1]] });
});

test('symmetric adjacency matrices retain isolated vertices', () => {
  assert.deepEqual(parseGraph('0 1 0\n1 0 0\n0 0 0'), {
    labels: ['0', '1', '2'], edges: [[0, 1]]
  });
  assert.throws(() => parseGraph('0 1 0\n0 0 0\n0 0 0'), /symmetric/);
});

test('node-link JSON supports isolates and either edge key', () => {
  for (const key of ['links', 'edges']) {
    assert.deepEqual(parseGraph(JSON.stringify({
      nodes: [{ id: 'a' }, { id: 'b' }, { id: 'c' }],
      [key]: [{ source: 'a', target: 'b' }]
    })), { labels: ['a', 'b', 'c'], edges: [[0, 1]] });
  }
});

test('invalid inputs throw useful errors', () => {
  for (const input of ['', '# comment', 'one', 'a b c', '{bad', 'graph { a -- b }', '<unknown/>']) {
    assert.throws(() => parseGraph(input));
  }
  assert.throws(() => parseGraph('{"nodes":[],"edges":[{"source":1,"target":2}]}'), /unknown vertex/);
});

test('repository format fixtures', () => {
  const fixture = name => fs.readFileSync('test_files/test_cases_file_formats/' + name + '.txt', 'utf8');
  for (const name of ['Test_JSON', 'Test_MatrixMarket', 'Test_Pajek']) {
    const graph = parseGraph(fixture(name));
    assert.equal(graph.labels.length, 3);
    assert.equal(graph.edges.length, 3);
  }
  assert.deepEqual(parseGraph(fixture('Test_GraphModellingLanguage')), {
    labels: ['0', '1'], edges: [[0, 1]]
  });
});

test('editor exports keep isolated vertices and original positions', () => {
  assert.deepEqual(parseGraph('A B\n@vertex C'), { labels: ['A', 'B', 'C'], edges: [[0, 1]] });
  const graph = parseGraph('{"nodes":[{"id":"a","x":0,"y":1},{"id":"b","x":2,"y":3}],"links":[]}');
  assert.deepEqual(graph.points, [[0, 1], [2, 3]]);
});
