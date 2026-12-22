// Fixed simulation steps let Pause, Back and the slider revisit the same
// positions, independent of the display refresh rate.
globalThis.GraphMotion = (() => {
  const smooth = t => t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t);

  // For a spring step, keep each vertex and both ends of a nonincident
  // edge inside disks smaller than half their current separation. Every
  // interpolated point of the segment then stays clear of the vertex.
  function clearance(points, edges, velocity) {
    const limits = points.map(() => Infinity);
    for (const [a, b] of edges) {
      const [x, y] = points[a], dx = points[b][0] - x, dy = points[b][1] - y;
      const length2 = dx * dx + dy * dy;
      if (!length2) continue;
      for (let v = 0; v < points.length; v++) {
        if (v === a || v === b) continue;
        const u = points[v][0] - x, w = points[v][1] - y;
        const t = Math.max(0, Math.min(1, (u * dx + w * dy) / length2));
        const xGap = u - t * dx, yGap = w - t * dy;
        const gap = Math.sqrt(xGap ** 2 + yGap ** 2);
        limits[v] = Math.min(limits[v], gap);
        limits[a] = Math.min(limits[a], gap);
        limits[b] = Math.min(limits[b], gap);
        // Push away from nearby edge interiors as well as other vertices.
        if (gap > 0 && gap < 42 && t > 0 && t < 1) {
          const force = .16 * (42 / gap - 1);
          velocity[v][0] += force * xGap;
          velocity[v][1] += force * yGap;
          velocity[a][0] -= (1 - t) * force * xGap;
          velocity[a][1] -= (1 - t) * force * yGap;
          velocity[b][0] -= t * force * xGap;
          velocity[b][1] -= t * force * yGap;
        }
      }
    }
    return limits;
  }

  // With a target, springs guide the drawing into its planar embedding.
  // Without one, only the input edges, repulsion and centering act on it.
  function springs(points, edges, width, height, target) {
    const n = points.length;
    const velocity = points.map(() => [0, 0]);
    const degree = points.map(() => 0);
    for (const [a, b] of edges) { degree[a]++; degree[b]++; }
    const length = Math.min(115, Math.sqrt(width * height / n) * .55);
    const limits = [width / 2 - 26, height / 2 - 26];
    const rest = edges.map(([a, b]) => target
      ? Math.hypot(target[a][0] - target[b][0], target[a][1] - target[b][1]) : length);

    let sample = 0, margin;
    return function tick(fixed = -1) {
      function push(a, b, x, y, force) {
        velocity[a][0] += x * force;
        velocity[a][1] += y * force;
        velocity[b][0] -= x * force;
        velocity[b][1] -= y * force;
      }
      for (let i = 0; i < edges.length; i++) {
        const [a, b] = edges[i];
        const x = points[b][0] - points[a][0], y = points[b][1] - points[a][1];
        const d = Math.max(.01, Math.hypot(x, y));
        const pull = (target ? .035 : .09) / Math.max(degree[a], degree[b]);
        push(a, b, x, y, pull * (1 - rest[i] / d));
      }
      // A rotating sample bounds pairwise work on large classroom inputs.
      const stride = Math.ceil(n / 250);
      sample = (sample + 1) % stride;
      for (let a = 0; a < n; a++) {
        for (let b = (a + sample) % stride; b < a; b += stride) {
          let x = points[a][0] - points[b][0], y = points[a][1] - points[b][1];
          if (!x && !y) { x = Math.cos(a * 2.4); y = Math.sin(a * 2.4); }
          const d = Math.hypot(x, y);
          const repel = target ? Math.max(0, 47 - d) * .075 :
            .008 * length * length / Math.max(d, 12) + .09 * Math.max(0, 42 - d);
          push(a, b, x, y, repel / d);
        }
      }
      // Apply only to free relaxation. The initial untangling must allow
      // edges to move past vertices. Direct user drags remain unrestricted.
      const safe = !target && n <= 128 ? clearance(points, edges, velocity) : null;
      if (safe && !margin) margin = safe.map(d => Math.min(20, .8 * d));
      for (let v = 0; v < n; v++) {
        const p = points[v], speed = velocity[v];
        if (v === fixed) { speed.fill(0); continue; }
        for (let axis = 0; axis < 2; axis++) {
          const aim = target ? target[v][axis] : 0;
          speed[axis] = .8 * speed[axis] + (aim - p[axis]) * (target ? .021 : .003);
        }
        const limit = safe ? .42 * Math.max(0, safe[v] - margin[v]) : Infinity;
        const scale = Math.min(1, limit / Math.max(1e-8, Math.hypot(...speed)));
        for (let axis = 0; axis < 2; axis++) {
          speed[axis] *= scale;
          const next = p[axis] + speed[axis];
          const limit = Math.max(limits[axis], Math.abs(p[axis]));
          p[axis] = Math.max(-limit, Math.min(limit, next));
        }
      }
    };
  }

  function planar(from, target, edges, width, height) {
    // Of the four equivalent reflections, pick the one that moves vertices
    // the least. An upside-down grid would otherwise fold through itself.
    if (target) {
      target = target.map(p => p.slice());
      for (let axis = 0; axis < 2; axis++) {
        let min = Infinity, max = -Infinity;
        for (const p of target) {
          min = Math.min(min, p[axis]);
          max = Math.max(max, p[axis]);
        }
        const c = (min + max) / 2;
        const dot = target.reduce((sum, p, v) => sum + (p[axis] - c) * (from[v][axis] - c), 0);
        if (dot < 0) for (const p of target) p[axis] = 2 * c - p[axis];
      }
    }
    const points = from.map(p => p.slice());
    const tick = springs(points, edges, width, height, target);
    const frames = [from];
    const count = target ? 54 : 118;
    for (let i = 1; i <= count; i++) {
      tick();
      // Gradually lock in exact polygon, grid or embedding coordinates.
      const lock = target ? smooth((i / count - .52) / .48) : 0;
      frames.push(points.map(([x, y], v) => lock
        ? [x + (target[v][0] - x) * lock, y + (target[v][1] - y) * lock] : [x, y]));
    }
    if (target) frames[count] = target;
    return function sample(time, positions) {
      const t = smooth(time) * count;
      const i = Math.min(Math.floor(t), count - 1);
      const a = frames[i], b = frames[i + 1], fraction = t - i;
      for (let v = 0; v < positions.length; v++) {
        positions[v][0] = a[v][0] + (b[v][0] - a[v][0]) * fraction;
        positions[v][1] = a[v][1] + (b[v][1] - a[v][1]) * fraction;
      }
    };
  }

  // Each original edge carries its endpoints into place when first traced.
  // Vertices shared with earlier edges stay put. Other vertices fan out to
  // make space, with their incident edges still attached.
  function obstruction(from, target, paths) {
    const arrival = [];
    let step = 1;
    for (const path of paths) {
      for (let i = 1; i < path.vertices.length; i++) {
        step++;
        arrival[path.vertices[i - 1]] ??= step;
        arrival[path.vertices[i]] ??= step;
      }
    }
    // Leave room for labels while a path waits for its turn. The context
    // moves aside first. Hold these waypoints fixed when scrubbing.
    const waiting = from.map(([x, y], v) => {
      const [u, w] = target[v];
      return arrival[v] ? [x + .2 * (u - x), y + .2 * (w - y)] : [u, w];
    });
    if (from.length < 150) {
      for (let round = 0; round < 6; round++) {
        for (let a = 0; a < waiting.length; a++) {
          if (!arrival[a]) continue;
          for (let b = 0; b < waiting.length; b++) {
            if (a === b) continue;
            const dx = waiting[a][0] - waiting[b][0], dy = waiting[a][1] - waiting[b][1];
            const d = Math.hypot(dx, dy);
            if (d >= 46 || !d) continue;
            waiting[a][0] += dx * .6 * (46 / d - 1);
            waiting[a][1] += dy * .6 * (46 / d - 1);
          }
        }
      }
    }
    return function sample(time, positions) {
      for (let v = 0; v < positions.length; v++) {
        // Briefly highlight the certificate in the original drawing before
        // the surrounding vertices move away.
        const t = time <= 1 ? smooth((time - .3) / .7) : arrival[v] ? smooth(time - arrival[v] + 1) : 1;
        const [x, y] = time <= 1 ? from[v] : waiting[v];
        const [u, w] = time <= 1 ? waiting[v] : target[v];
        const dx = u - x, dy = w - y;
        const arc = .42 * t * (1 - t);
        positions[v][0] = x + t * dx - arc * dy;
        positions[v][1] = y + t * dy + arc * dx;
      }
    };
  }
  return { springs, planar, obstruction, smooth };
})();
