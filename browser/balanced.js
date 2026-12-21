// Prefer a simple, symmetric drawing when this particular embedding permits it.
// Otherwise let the canonical grid algorithm handle the component.
(() => {
  function longestFace(rotation, vertices, degree) {
    const seen = new Set();
    let boundary = [], perimeter = 0;
    for (const start of vertices) {
      for (const next of rotation[start]) {
        let a = start, b = next;
        const face = [];
        while (!seen.has(a * rotation.length + b)) {
          seen.add(a * rotation.length + b);
          face.push(a);
          [a, b] = [b, rotation[b].at(rotation[b].indexOf(a) - 1)];
        }
        if (!face.length) continue;
        // Prefer a long polygon, then the face with the most branches so
        // they grow into the unbounded region. Remove out-and-back detours.
        const walk = face.filter(v => degree.get(v)).filter((v, i, row) => v !== row.at(i - 1));
        if (walk.length > boundary.length || (walk.length === boundary.length && face.length > perimeter)) {
          boundary = walk;
          perimeter = face.length;
        }
      }
    }
    return boundary;
  }

  // Fix the boundary and solve the barycentric equations by successive
  // averaging. This can collapse vertices outside the 3-connected case.
  function barycenters(rotation, vertices, face, points) {
    const n = face.length;
    if (n < 3) return false;
    const radius = 1 / Math.sin(Math.PI / n);
    face.forEach((v, i) => {
      // If two cycles share a junction, the outer walk visits it twice.
      // Let the junction settle between the cycles instead of pinning it.
      if (face.indexOf(v) !== face.lastIndexOf(v)) return;
      const angle = -Math.PI / 2 + (n % 2 ? 0 : Math.PI / n) - 2 * Math.PI * i / n;
      points.set(v, [radius * Math.cos(angle), radius * Math.sin(angle)]);
    });
    if (points.size < 3) return false;
    const inside = vertices.filter(v => !points.has(v));
    for (const v of inside) points.set(v, [0, 0]);
    for (let round = 0; round < 400; round++) {
      let change = 0;
      for (const v of inside) {
        let x = 0, y = 0;
        for (const u of rotation[v]) {
          const p = points.get(u);
          x += p[0];
          y += p[1];
        }
        x /= rotation[v].length;
        y /= rotation[v].length;
        const p = points.get(v);
        change = Math.max(change, Math.abs(x - p[0]), Math.abs(y - p[1]));
        p[0] = x;
        p[1] = y;
      }
      if (change < 1e-8) return true;
    }
    return false;
  }

  // Stop halfway to the nearest edge hit by this ray, so children inside a
  // bounded face stay inside the face. Outside, use the usual edge length.
  function branchLength(v, dx, dy, edges, points) {
    const [x, y] = points.get(v);
    let length = 2;
    for (const [a, b] of edges) {
      if (a === v || b === v || !points.has(a) || !points.has(b)) continue;
      const [ax, ay] = points.get(a), [bx, by] = points.get(b);
      const u = (ax - x) * dy - (ay - y) * dx;
      const w = (bx - x) * dy - (by - y) * dx;
      if (u * w > 0 || u === w) continue;
      const t = u / (u - w);
      const hit = (ax - x + t * (bx - ax)) * dx + (ay - y + t * (by - ay)) * dy;
      if (hit > 0) length = Math.min(length, hit / 2);
    }
    return length;
  }

  function drawCore(rotation, vertices, edges, points) {
    // Peel off branches first. Averaging a leaf would put it on its parent.
    const degree = new Map(vertices.map(v => [v, rotation[v].length]));
    const leaves = vertices.filter(v => degree.get(v) === 1);
    for (const v of leaves) {
      degree.set(v, 0);
      const u = rotation[v].find(w => degree.get(w));
      degree.set(u, degree.get(u) - 1);
      if (degree.get(u) === 1) leaves.push(u);
    }
    const core = vertices.filter(v => degree.get(v));
    const rows = [];
    for (const v of core) rows[v] = rotation[v].filter(u => degree.get(u));
    const face = longestFace(rotation, vertices, degree);
    if (!barycenters(rows, core, face, points)) return false;
    if (!leaves.length) return true;

    // Each new branch belongs in the clockwise gap between its two already
    // drawn neighbors. The Map iterator visits newly added children in turn.
    for (const [v, [x, y]] of points) {
      const row = rotation[v];
      const start = row.findIndex(u => points.has(u));
      const angle = u => Math.atan2(points.get(u)[1] - y, points.get(u)[0] - x);
      let prev = start;
      for (let i = start + 1; i <= start + row.length; i++) {
        const u = row[i % row.length];
        if (!points.has(u)) continue;
        const from = angle(row[prev % row.length]);
        let arc = angle(u) - from;
        if (arc <= 0) arc += 2 * Math.PI;
        for (let j = prev + 1; j < i; j++) {
          const theta = from + arc * (j - prev) / (i - prev);
          const dx = Math.cos(theta), dy = Math.sin(theta);
          const length = branchLength(v, dx, dy, edges, points);
          points.set(row[j % row.length], [x + length * dx, y + length * dy]);
        }
        prev = i;
      }
    }
    return true;
  }

  function tree(rotation, vertices, points) {
    const root = vertices.reduce((a, b) => rotation[a].length >= rotation[b].length ? a : b);
    let cursor = 0;
    function place(v, parent, depth) {
      const row = rotation[v], i = row.indexOf(parent);
      // Clockwise children run right to left below their parent.
      const children = i < 0 ? row : row.slice(i + 1).concat(row.slice(0, i));
      const xs = children.map(u => place(u, v, depth + 1));
      const x = xs.length ? (xs[0] + xs.at(-1)) / 2 : (cursor -= 2);
      points.set(v, [x, depth * 2]);
      return x;
    }
    place(root, -1, 0);
    const height = Math.max(...vertices.map(v => points.get(v)[1]));
    const stretch = Math.max(1, -cursor / (2 * height));
    for (const p of points.values()) p[1] *= stretch;
  }

  function side([x, y], [u, v], [s, t]) {
    return (u - x) * (t - y) - (v - y) * (s - x);
  }

  globalThis.balancedDrawing = function balancedDrawing(rotation, vertices) {
    // Bound the relaxation and pairwise geometry checks on large inputs.
    if (vertices.length < 3 || vertices.length > 128) return null;
    const points = new Map();
    const edges = [];
    for (const v of vertices) {
      for (const u of rotation[v]) if (v < u) edges.push([v, u]);
    }
    if (edges.length === vertices.length - 1) {
      tree(rotation, vertices, points);
    } else if (!drawCore(rotation, vertices, edges, points)) return null;

    let spacing = 2;
    for (const v of vertices) {
      const [x, y] = points.get(v);
      for (const u of vertices) {
        if (u >= v) continue;
        const [s, t] = points.get(u);
        spacing = Math.min(spacing, Math.hypot(s - x, t - y));
      }
      const angle = u => Math.atan2(points.get(u)[1] - y, points.get(u)[0] - x);
      const row = rotation[v];
      const order = [...row].sort((a, b) => angle(a) - angle(b));
      const start = order.indexOf(row[0]);
      if (row.some((u, i) => u !== order[(start + i) % row.length])) return null;
    }
    if (spacing < 0.3) return null;

    const segments = edges.map(([u, v]) => [points.get(u), points.get(v)]);
    for (const [i, [a, b]] of segments.entries()) {
      // Reject edges that pass too close to an unrelated vertex.
      const dx = b[0] - a[0], dy = b[1] - a[1];
      const clearance = 0.24 * spacing * Math.hypot(dx, dy);
      for (const p of points.values()) {
        if (p === a || p === b) continue;
        const t = ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy);
        if (t > 0 && t < 1 && Math.abs(side(a, b, p)) < clearance) return null;
      }
      for (let j = 0; j < i; j++) {
        const [c, d] = segments[j];
        if (side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0) return null;
      }
    }

    const left = Math.min(...vertices.map(v => points.get(v)[0]));
    const bottom = Math.max(...vertices.map(v => points.get(v)[1]));
    for (const p of points.values()) {
      p[0] = (p[0] - left) * 2 / spacing;
      p[1] = (p[1] - bottom) * 2 / spacing;
    }
    return points;
  };
})();
