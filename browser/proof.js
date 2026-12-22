// Vertex and edge indices always refer to the unchanged input graph.
globalThis.analyzeGraph = function analyzeGraph({ labels, edges }) {
  const n = labels.length;
  const rotation = Planarity.embedding(n, edges);
  if (rotation) {
    const layouts = [];
    const points = planarDrawing(rotation, mode => layouts.push(mode));
    return { planar: true, points, layouts, rotation };
  }

  // Any 3n−5 edges violate the planar density bound for a simple graph.
  // Reverse deletion would discard every edge beyond that prefix.
  const limit = Math.min(edges.length, 3 * n - 5);
  let witness = Array.from({ length: limit }, (_, i) => i);

  function drop(lo, hi) {
    // Even the smaller obstruction, K₃,₃, needs nine edges.
    if (witness.length - (hi - lo) < 9) return false;
    const trial = witness.slice(0, lo).concat(witness.slice(hi));
    if (Planarity.test(n, trial.map(id => edges[id]))) return false;
    witness = trial;
    return true;
  }

  // QuickXplain-style bisection. If removing a block leaves a nonplanar
  // graph, removing its edges one by one would succeed at every step.
  // Visit later indices first so earlier ones keep their original positions.
  function prune(lo, hi) {
    if (hi - lo <= 24) {
      for (let i = hi - 1; i >= lo; i--) drop(i, i + 1);
      return;
    }
    const mid = Math.floor((lo + hi) / 2);
    const removed = drop(mid, hi);
    if (!removed) prune(mid, hi);
    // Dropping both halves would make the graph planar. When the right
    // half is gone, skip that redundant test and split the left directly.
    if (removed || !drop(lo, mid)) prune(lo, mid);
  }
  prune(0, limit);

  const adjacent = Array.from({ length: n }, () => []);
  for (const id of witness) {
    const [u, v] = edges[id];
    adjacent[u].push({ to: v, id });
    adjacent[v].push({ to: u, id });
  }

  // Walk degree-two chains in the witness, even if an intermediate vertex
  // has other neighbors in the input. Preserve both directions of the map.
  const branches = adjacent.flatMap((row, i) => row.length > 2 ? [i] : []);
  const paths = [];
  const pathOf = Array(edges.length).fill(-1);
  for (const start of branches) {
    for (let step of adjacent[start]) {
      if (pathOf[step.id] !== -1) continue;
      const path = { vertices: [start], edges: [] };
      while (step) {
        pathOf[step.id] = paths.length;
        path.edges.push(step.id);
        path.vertices.push(step.to);
        const row = adjacent[step.to];
        step = row.length === 2 ? row.find(e => e.id !== step.id) : null;
      }
      paths.push(path);
    }
  }

  // Check all required pairs, not just the number of branch vertices.
  const isK5 = branches.length === 5;
  const neighbors = new Set(paths.filter(p => p.vertices[0] === branches[0])
    .map(p => p.vertices.at(-1)));
  const left = isK5 ? branches : branches.filter(v => !neighbors.has(v));
  const right = isK5 ? [] : [...neighbors].sort((a, b) => a - b);
  const pairs = new Set();
  for (const path of paths) {
    if (!left.includes(path.vertices[0])) {
      path.vertices.reverse();
      path.edges.reverse();
    }
    pairs.add(path.vertices[0] + ',' + path.vertices.at(-1));
  }
  const expected = left.flatMap((u, i) => (isK5 ? left.slice(i + 1) : right).map(v => u + ',' + v));
  if ((!isK5 && (left.length !== 3 || right.length !== 3)) ||
      paths.length !== expected.length || expected.some(pair => !pairs.has(pair)) ||
      witness.some(id => pathOf[id] < 0)) {
    throw new Error('Could not verify the obstruction. No certificate is displayed.');
  }

  // Show the longest example of a subdivision first.
  paths.sort((a, b) => b.edges.length - a.edges.length);
  paths.forEach((path, i) => path.edges.forEach(id => { pathOf[id] = i; }));
  return { planar: false, type: isK5 ? 'K₅' : 'K₃,₃', left, right, paths, pathOf, witness };
};
