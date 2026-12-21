// Prefer a simple, symmetric drawing when this particular embedding permits it.
// Otherwise let the canonical grid algorithm handle the component.
(() => {
  function longestFace(rotation, vertices) {
    const seen = new Set();
    let boundary = [];
    for (const start of vertices) {
      for (const next of rotation[start]) {
        let a = start, b = next;
        const face = [];
        while (!seen.has(a * rotation.length + b)) {
          seen.add(a * rotation.length + b);
          face.push(a);
          [a, b] = [b, rotation[b].at(rotation[b].indexOf(a) - 1)];
        }
        if (face.length > boundary.length && new Set(face).size === face.length) boundary = face;
      }
    }
    return boundary;
  }

  // Fix the boundary and solve the barycentric equations by successive
  // averaging. This can collapse vertices outside the 3-connected case.
  function barycenters(rotation, vertices, points) {
    const face = longestFace(rotation, vertices);
    const n = face.length;
    if (n < 3) return false;
    const radius = 1 / Math.sin(Math.PI / n);
    face.forEach((v, i) => {
      const angle = -Math.PI / 2 + (n % 2 ? 0 : Math.PI / n) - 2 * Math.PI * i / n;
      points.set(v, [radius * Math.cos(angle), radius * Math.sin(angle)]);
    });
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
    } else {
      if (vertices.some(v => rotation[v].length < 2)) return null;
      if (!barycenters(rotation, vertices, points)) return null;
    }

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
