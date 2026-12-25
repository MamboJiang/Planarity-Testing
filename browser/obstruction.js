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
  const links = [];
  for (const [a, b] of graph.edges) {
    adjacency[a].push(b);
    adjacency[b].push(a);
    if (witness.has(a) !== witness.has(b)) links.push(witness.has(a) ? [b, a] : [a, b]);
  }

  // Fit the pattern to the input drawing. Here (0, 0) is its original
  // centroid, which can be anywhere relative to the rest of the graph.
  const input = graph.points;
  const center = [0, 0];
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
  const spread = Math.max(1, Math.sqrt(count) * .32);
  const rowSize = Math.ceil(Math.sqrt(count));
  // With no usable coordinates, start on the side where links enter.
  const bias = [0, 0];
  if (!span && links.length) {
    for (const [, u] of links) {
      bias[0] += points[u][0];
      bias[1] += points[u][1];
    }
    bias[0] *= 2 / links.length;
    bias[1] *= 2 / links.length;
  }
  const midpoints = [];
  for (const v of outside) {
    const x = span ? (input[v][0] - center[0]) * spread / span : bias[0] + .68 * (v % rowSize - rowSize / 2);
    const y = span ? (input[v][1] - center[1]) * spread / span : bias[1] + .68 * (Math.floor(v / rowSize) - rowSize / 2);
    points[v] = [x + .05 * Math.cos(v * 2.4), y + .05 * Math.sin(v * 2.4)];
    for (const u of adjacency[v]) {
      if (u < v && !witness.has(u)) midpoints.push([(points[v][0] + points[u][0]) / 2, (points[v][1] + points[u][1]) / 2]);
    }
  }

  // The mean squared length of all attachments is a quadratic in the
  // translation. Compute its coefficients once for both column orders.
  let targetX = 0, targetY = 0, mirrorX = 0, mirrorCost = 0;
  for (const [v, u] of links) {
    const [x, y] = points[v], [a, b] = points[u];
    targetX += (x - a) / links.length;
    targetY += (y - b) / links.length;
    mirrorX += (x + a) / links.length;
    mirrorCost += 4 * x * a / links.length;
  }
  mirrorCost += targetX ** 2 - mirrorX ** 2;

  // Move the entire certificate together. Prefer its original neighborhood
  // and short attachments, avoiding other labels and busy edge corridors.
  function placement(x, y) {
    let score = x * x + y * y;
    if (links.length) {
      const normal = (x - targetX) ** 2;
      const reflected = bipartite && span ? (x - mirrorX) ** 2 + mirrorCost : Infinity;
      score += Math.min(normal, reflected) + (y - targetY) ** 2;
    }
    for (const v of outside) {
      const [a, b] = points[v];
      score += 4 * Math.max(0, Math.min(halfWidth + .56 - Math.abs(x - a), 1.56 - Math.abs(y - b)));
    }
    for (const [a, b] of midpoints) {
      score += 1.6 * Math.max(0, Math.min(halfWidth + .15 - Math.abs(x - a), 1.15 - Math.abs(y - b)));
    }
    return score;
  }
  let cx = 0, cy = 0, lowest = placement(0, 0);
  const step = (spread + 2) / 8;
  for (let i = -8; i <= 8; i++) {
    for (let j = -8; j <= 8; j++) {
      const x = i * step, y = j * step, score = placement(x, y);
      if (score < lowest) {
        lowest = score;
        cx = x;
        cy = y;
      }
    }
  }
  if (bipartite && span && (cx - mirrorX) ** 2 + mirrorCost < (cx - targetX) ** 2) {
    for (const v of witness) points[v][0] *= -1;
  }
  // Work in coordinates relative to the chosen site for routing. The camera
  // fits the entire drawing. Each spring pulls back toward its own input point.
  const home = [];
  const w = halfWidth + .5, h = 1.5;
  function clearPattern(p) {
    if (Math.abs(p[0]) >= w || Math.abs(p[1]) >= h) return;
    const axis = w - Math.abs(p[0]) < h - Math.abs(p[1]) ? 0 : 1;
    p[axis] = (p[axis] < 0 ? -1 : 1) * (axis ? h : w);
  }
  for (const v of outside) {
    const p = points[v];
    p[0] -= cx;
    p[1] -= cy;
    home[v] = p.slice();
    clearPattern(p);
  }

  // Weaker springs at busy hubs let adjacent chains and clusters stay together.
  const weight = (a, b) => Math.min(1, 6 / Math.max(adjacency[a].length, adjacency[b].length)) ** 2;
  const delta = points.map(() => [0, 0]);
  const stride = Math.ceil(points.length / 250);
  const rounds = 110;
  for (let round = 0; round < rounds; round++) {
    for (const v of outside) {
      const [x, y] = points[v];
      let dx = .06 * (home[v][0] - x), dy = .06 * (home[v][1] - y);
      for (const u of adjacency[v]) {
        const a = points[u][0] - x, b = points[u][1] - y;
        const pull = (1 - .63 / (Math.sqrt(a * a + b * b) || .0001)) * weight(v, u) * (witness.has(u) ? .8 : 1);
        dx += a * pull;
        dy += b * pull;
      }
      // Rotate the sample on large graphs to bound the work per vertex.
      for (let u = round % stride; u < points.length; u += stride) {
        if (v === u) continue;
        const a = x - points[u][0], b = y - points[u][1];
        const d2 = a * a + b * b || 1e-8;
        const push = .16 * Math.max(0, 1 / d2 - 1 / 25) + 7 * Math.max(0, .61 / Math.sqrt(d2) - 1);
        dx += a * push * 1.5;
        dy += b * push / 1.5;
      }
      const step = Math.min(.09, .24 * (1 - round / rounds) / Math.hypot(dx, dy));
      delta[v][0] = dx * step;
      delta[v][1] = dy * step;
    }
    for (const v of outside) {
      points[v][0] += delta[v][0];
      points[v][1] += delta[v][1];
      clearPattern(points[v]);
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
    let score = .65 * ((p[0] - home[v][0]) ** 2 + (p[1] - home[v][1]) ** 2);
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
