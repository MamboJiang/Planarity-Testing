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
    // Reverse the other column on large inputs to separate consecutive attachments.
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

  // Start with the input drawing, shifting each connected group toward
  // the branch vertices it actually touches. A group attached just on
  // the right can then settle there without wrapping around the proof.
  const input = graph.points;
  const center = [0, 0];
  const rowSize = Math.ceil(Math.sqrt(count));
  let span = 0;
  if (input) {
    for (let axis = 0; axis < 2; axis++) {
      let low = Infinity, high = -Infinity;
      for (const p of input) {
        low = Math.min(low, p[axis]);
        high = Math.max(high, p[axis]);
      }
      for (const v of witness) center[axis] += input[v][axis];
      center[axis] /= witness.size;
      span = Math.max(span, (high - low) / 2);
    }
  }
  const seen = new Set(witness);
  const spread = Math.max(1, Math.sqrt(count) * .32);
  for (const root of outside) {
    if (seen.has(root)) continue;
    const group = [root];
    seen.add(root);
    let x = 0, y = 0, links = 0;
    for (const v of group) {
      for (const u of adjacency[v]) {
        if (witness.has(u)) {
          x += points[u][0] / halfWidth;
          y += points[u][1];
          links++;
        } else if (!seen.has(u)) {
          seen.add(u);
          group.push(u);
        }
      }
    }
    const offsetX = links ? 3.4 * x / links : halfWidth + 2;
    const offsetY = links ? 3.4 * y / links : 0;
    for (const v of group) {
      // A small deterministic offset separates coincident starting points.
      const dx = span ? (input[v][0] - center[0]) * spread / span : .64 * (v % rowSize - rowSize / 2);
      const dy = span ? (input[v][1] - center[1]) * spread / span : .64 * (Math.floor(v / rowSize) - rowSize / 2);
      points[v] = [offsetX + dx + .05 * Math.cos(v * 2.4), offsetY + dy + .05 * Math.sin(v * 2.4)];
    }
  }

  // Weaker springs at busy hubs let adjacent chains and clusters stay together.
  const weight = (a, b) => Math.min(1, 6 / Math.max(adjacency[a].length, adjacency[b].length)) ** 2;
  const delta = points.map(() => [0, 0]);
  const stride = Math.ceil(points.length / 250);
  const rounds = 110;
  for (let round = 0; round < rounds; round++) {
    for (const v of outside) {
      const [x, y] = points[v];
      let dx = -.015 * x, dy = -.05 * y;
      for (const u of adjacency[v]) {
        const a = points[u][0] - x, b = points[u][1] - y;
        const pull = (1 - .62 / (Math.sqrt(a * a + b * b) || .0001)) * weight(v, u);
        dx += a * pull;
        dy += b * pull;
      }
      // Rotate the sample on large graphs to bound the work per vertex.
      for (let u = round % stride; u < points.length; u += stride) {
        if (v === u) continue;
        const a = x - points[u][0], b = y - points[u][1];
        const d2 = a * a + b * b || 1e-8;
        const push = .08 / d2 + 6 * Math.max(0, .58 / Math.sqrt(d2) - 1);
        dx += a * push;
        dy += b * push;
      }
      const step = Math.min(.09, .24 * (1 - round / rounds) / Math.hypot(dx, dy));
      delta[v][0] = dx * step;
      delta[v][1] = dy * step;
    }
    // Open space for the certificate gradually, so nearby vertices can
    // change sides early on. There is no outer boundary or prescribed radius.
    const open = Math.min(1, 2 * round / rounds);
    const w = (halfWidth + .56) * open, h = 1.56 * open;
    for (const v of outside) {
      const p = points[v];
      p[0] += delta[v][0];
      p[1] += delta[v][1];
      if (Math.abs(p[0]) < w && Math.abs(p[1]) < h) {
        const axis = w - Math.abs(p[0]) < h - Math.abs(p[1]) ? 0 : 1;
        p[axis] = (p[axis] < 0 ? -1 : 1) * (axis ? h : w);
      }
    }
  }

  // Only incident edges can gain or lose crossings when v moves. Keep the
  // quadratic refinement for classroom examples that fit its work budget.
  const { edges } = graph;
  if (points.length > 200 || edges.length > 550) return points;
  const spacing = points.map((_, v) => witness.has(v) ? .78 : .52);
  function side(a, b, p) {
    return (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);
  }
  function cost(v, p, best) {
    const x = Math.abs(p[0]), y = Math.abs(p[1]);
    if (x < halfWidth + .35 && y < 1.35) return Infinity;
    let score = 10 * (Math.max(0, x - 4.3) ** 2 + Math.max(0, y - 3.6) ** 2);
    for (let j = 0; j < points.length; j++) {
      if (v === j) continue;
      const d2 = (p[0] - points[j][0]) ** 2 + (p[1] - points[j][1]) ** 2;
      if (d2 < spacing[j] ** 2) score += 800 * (1 - Math.sqrt(d2) / spacing[j]) ** 2;
    }
    for (const u of adjacency[v]) {
      const q = points[u];
      score += 10 * weight(v, u) * Math.hypot(p[0] - q[0], p[1] - q[1]);
      // Crossing the middle usually obscures several highlighted paths.
      const mid = Math.max(Math.abs(p[0] + q[0]) / (2 * halfWidth), Math.abs(p[1] + q[1]) / 2);
      score += Math.max(0, 1 - mid) * 50;
      if (score >= best) break;
      for (let i = 0; i < edges.length; i++) {
        const a = edges[i][0], b = edges[i][1];
        if (a === v || b === v || a === u || b === u) continue;
        const r = points[a], s = points[b];
        if (side(p, q, r) * side(p, q, s) < 0 && side(r, s, p) * side(r, s, q) < 0) {
          score += proof.pathOf[i] >= 0 ? 10 : 1;
        }
      }
    }
    return score;
  }

  for (let pass = 0; pass < 12; pass++) {
    const radius = 1.25 * (1 - pass / 12) ** 1.5 + .05;
    for (const v of outside) {
      const [x, y] = points[v];
      let best = cost(v, points[v], Infinity);
      for (let i = 0; i < 8; i++) {
        const angle = i * Math.PI / 4 + pass * 2.4;
        const candidate = [x + Math.cos(angle) * radius, y + Math.sin(angle) * radius];
        const score = cost(v, candidate, best);
        if (score < best) {
          best = score;
          points[v] = candidate;
        }
      }
    }
  }
  return points;
};
