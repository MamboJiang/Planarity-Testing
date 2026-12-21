// Only the coordinates change. Indices always refer to the original graph.
globalThis.obstructionDrawing = function obstructionDrawing(graph, proof) {
  const { left, right, paths } = proof;
  const points = Array(graph.labels.length);
  const bipartite = right.length > 0;
  const halfWidth = bipartite ? 1.55 : 1;
  if (bipartite) {
    left.forEach((v, i) => { points[v] = [-halfWidth, i - 1]; });
    right.forEach((v, i) => { points[v] = [halfWidth, i - 1]; });
  } else {
    left.forEach((v, i) => {
      const angle = 2 * Math.PI * i / 5;
      points[v] = [-Math.sin(angle), -Math.cos(angle)];
    });
  }

  function distance([x, y], [a, b], [c, d]) {
    const u = c - a, v = d - b;
    const t = Math.max(0, Math.min(1, ((x - a) * u + (y - b) * v) / (u * u + v * v)));
    return Math.hypot(x - a - t * u, y - b - t * v);
  }

  const lines = paths.map(({ vertices }) => [points[vertices[0]], points[vertices.at(-1)]]);
  for (const [i, { vertices }] of paths.entries()) {
    const [[x, y], [u, v]] = lines[i];
    const count = vertices.length - 1;
    for (let j = 1; j < count; j++) {
      // Stay within a separate interval for each subdivision. Prefer equal
      // spacing, nudging away from crossings so they cannot look like nodes.
      let best = -Infinity;
      for (let step = -12; step <= 12; step++) {
        const t = (j + step / 30) / count;
        const p = [x + t * (u - x), y + t * (v - y)];
        let room = Math.min(0.18, 0.65 / count);
        for (const [k, [a, b]] of lines.entries()) {
          if (i !== k) room = Math.min(room, distance(p, a, b));
        }
        const score = room - Math.abs(step) * 0.004 / count;
        if (score > best + 1e-10 || (Math.abs(score - best) < 1e-10 && j >= count / 2)) {
          points[vertices[j]] = p;
          best = score;
        }
      }
    }
  }

  const outside = [...points.keys()].filter(v => !points[v]);
  if (!outside.length) return points;
  // Arrange context around the core. A rounded rectangle leaves room around
  // both columns, while a circle follows the boundary of the pentagon.
  const dense = outside.length > 16;
  const count = dense ? outside.length : 48;
  const slots = Array.from({ length: count }, (_, i) => {
    const t = 2 * Math.PI * i / count;
    const x = Math.cos(t), y = Math.sin(t);
    const r = bipartite ? (x ** 6 + y ** 6) ** (-1 / 6) : 1;
    return [x * r * (bipartite ? 2.06 : 1.5), y * r * 1.5];
  });
  if (dense) {
    outside.forEach((v, i) => { points[v] = slots[i]; });
    return points;
  }

  const adjacency = Array.from(points, () => []);
  for (const [a, b] of graph.edges) {
    adjacency[a].push(b);
    adjacency[b].push(a);
  }

  // Keep a lightly attached second drawing together beside the obstruction.
  const anchors = new Set(outside.flatMap(v => adjacency[v].filter(u => points[u])));
  if (outside.length > 2 && anchors.size < 2 && graph.points) {
    const [anchor] = anchors;
    const side = points[anchor]?.[0] < 0 ? -1 : 1;
    const xs = outside.map(v => graph.points[v][0]), ys = outside.map(v => graph.points[v][1]);
    const cx = (Math.min(...xs) + Math.max(...xs)) / 2, cy = (Math.min(...ys) + Math.max(...ys)) / 2;
    const span = Math.max(Math.max(...xs) - cx, Math.max(...ys) - cy);
    if (span && new Set(outside.map(v => graph.points[v].join())).size === outside.length) {
      outside.forEach((v, i) => {
        points[v] = [side * (bipartite ? 2.8 : 2.25) + (xs[i] - cx) * 0.7 / span, (ys[i] - cy) * 0.7 / span];
      });
      return points;
    }
  }

  // Attach nearby vertices first. Penalize chords through the center,
  // tightly packed labels and lines that would pass under another vertex.
  const placed = points.filter(Boolean);
  const core = new Set(placed);
  const connected = v => adjacency[v].filter(u => points[u]).length;
  while (outside.length) {
    outside.sort((a, b) => connected(b) - connected(a));
    const v = outside.shift();
    const neighbors = adjacency[v].map(u => points[u]).filter(Boolean);
    let best = Infinity;
    for (const p of slots) {
      const gap = Math.min(...placed.map(q => Math.hypot(q[0] - p[0], q[1] - p[1])));
      let cost = 10 * Math.max(0, 0.46 - gap) - gap * 0.1;
      for (const q of neighbors) {
        cost += (core.has(q) ? 1.6 : 1) * Math.hypot(q[0] - p[0], q[1] - p[1]);
        if (Math.abs(q[0] + p[0]) < 2 * halfWidth && Math.abs(q[1] + p[1]) < 2) cost += 2;
        for (const other of placed) {
          if (other !== q) cost += 12 * Math.max(0, 0.2 - distance(other, p, q));
        }
      }
      if (cost < best) {
        best = cost;
        points[v] = p;
      }
    }
    placed.push(points[v]);
    slots.splice(slots.indexOf(points[v]), 1);
  }
  return points;
};
