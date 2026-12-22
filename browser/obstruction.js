// Only the coordinates change. Indices always refer to the original graph.
globalThis.obstructionDrawing = function obstructionDrawing(graph, proof) {
  const { left, right, paths } = proof;
  const points = Array(graph.labels.length);
  const bipartite = right.length > 0;
  const halfWidth = bipartite ? 1.55 : 1;
  const witness = new Set(paths.flatMap(path => path.vertices));
  const outside = [...points.keys()].filter(v => !witness.has(v));
  const count = outside.length;
  const dense = count > 16;
  if (bipartite) {
    // Offset the middle row to separate the three central crossings.
    // In a crowded drawing, follow the boundary clockwise around both columns.
    const rows = [-1, 0.16, 1];
    left.forEach((v, i) => { points[v] = [-halfWidth, rows[i]]; });
    right.forEach((v, i) => { points[v] = [halfWidth, rows[dense ? 2 - i : i]]; });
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

  if (!count) return points;
  const adjacency = Array.from(points, () => []);
  for (const [a, b] of graph.edges) {
    adjacency[a].push(b);
    adjacency[b].push(a);
  }

  // A rounded rectangle leaves room around both columns of K₃,₃.
  function perimeter(t, width, height) {
    const x = Math.cos(t), y = Math.sin(t);
    const r = bipartite ? (x ** 6 + y ** 6) ** (-1 / 6) : 1;
    return [x * r * width, y * r * height];
  }

  if (dense) {
    // Average each vertex's neighbors with the witness fixed. Only the
    // resulting angles are used, so vertices cannot collapse onto each other.
    const centers = Array.from(points, p => p || [0, 0]);
    for (let pass = 0; pass < 16; pass++) {
      for (const v of outside) {
        const row = adjacency[v];
        if (!row.length) continue;
        let x = 0, y = 0;
        for (const u of row) { x += centers[u][0]; y += centers[u][1]; }
        centers[v] = [x / row.length, y / row.length];
      }
    }
    const angle = v => Math.atan2(centers[v][1], centers[v][0] / halfWidth);
    // Mix connectivity with file order to keep paths together.
    const priority = v => angle(v) + 6 * Math.PI * v / points.length;
    outside.sort((a, b) => priority(a) - priority(b));

    // Stagger the labels across rings instead of crowding one perimeter.
    const bands = Math.ceil(count / 50);
    const center = outside.reduce((sum, v) => sum + angle(v), 0) / count;
    outside.forEach((v, i) => {
      const band = i % bands;
      const n = Math.ceil((count - band) / bands);
      const t = center + Math.PI * (2 * (Math.floor(i / bands) + band / bands) / n - 1);
      points[v] = perimeter(t, halfWidth + 0.52 + 0.73 * band, 1.39 + 0.36 * band);
    });

    // Prefer short context edges and penalize midpoints inside the proof.
    // Swapping two slots leaves their shared edge unchanged.
    function cost(v, [x, y], skip) {
      let total = 0;
      for (const u of adjacency[v]) {
        if (u === skip) continue;
        const [a, b] = points[u];
        const radius = Math.max(Math.abs(x + a) / (2 * halfWidth), Math.abs(y + b) / 2);
        total += Math.hypot(x - a, y - b) + 20 * Math.max(0, 1.2 - radius);
      }
      return total;
    }
    // Bound the pairwise search on large files.
    for (let pass = 0; count <= 160 && pass < 4; pass++) {
      for (const [i, a] of outside.entries()) {
        for (let j = 0; j < i; j++) {
          const b = outside[j], p = points[a], q = points[b];
          if (cost(a, p, b) + cost(b, q, a) > cost(a, q, b) + cost(b, p, a)) {
            points[a] = q;
            points[b] = p;
          }
        }
      }
    }
    return points;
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
  const slots = Array.from({ length: 48 }, (_, i) => perimeter(i * Math.PI / 24, bipartite ? 2.06 : 1.5, 1.5));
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
