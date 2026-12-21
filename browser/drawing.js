// Adapted from NetworkX 3.7, algorithms/planar_drawing.py (BSD-3-Clause).
// See NOTICE-planarity.txt. Temporary edges exist only in the working rotation.
(() => {
  // All neighbors of a vertex form a circular doubly linked list. Cut off
  // the corner a-b-c by inserting a-c inside the face on that side of b.
  function diagonal(ring, a, b, c) {
    const after = ring[a].get(b).cw;
    ring[a].set(c, { ccw: b, cw: after });
    ring[a].get(b).cw = c;
    ring[a].get(after).ccw = c;

    const before = ring[c].get(b).ccw;
    ring[c].set(a, { ccw: before, cw: b });
    ring[c].get(b).ccw = a;
    ring[c].get(before).cw = a;
  }

  function triangulate(ring, vertices) {
    const faces = [];
    let outer = [];
    for (const start of vertices) {
      for (const [first, edge] of ring[start]) {
        if (edge.visited) continue;
        edge.visited = true;
        const face = new Set([start]);
        let a = start, b = first, c = ring[b].get(a).ccw;
        while (b !== start || c !== first) {
          if (face.has(b)) {
            // Bypass a repeated cut vertex so every face is a cycle.
            diagonal(ring, a, b, c);
            ring[b].get(c).visited = true;
            ring[c].get(a).visited = true;
          } else {
            face.add(b);
            a = b;
          }
          b = c;
          c = ring[b].get(a).ccw;
          ring[a].get(b).visited = true;
        }
        const cycle = [...face];
        faces.push(cycle);
        if (cycle.length > outer.length) outer = cycle;
      }
    }

    for (const face of faces) {
      if (face === outer || face.length === 3) continue;
      let [a, b, c] = face;
      let d = ring[c].get(b).ccw;
      while (a !== d) {
        // A diagonal can already border another face. Move one corner
        // farther around the boundary until a new one can be inserted.
        if (ring[a].has(c)) a = b;
        else diagonal(ring, a, b, c);
        b = c;
        c = d;
        d = ring[c].get(b).ccw;
      }
    }
    return outer;
  }

  // Peel off outer vertices without chords, leaving the base edge intact.
  // The reverse sequence tells us where to insert each vertex in the drawing.
  function canonicalOrder(ring, outer) {
    const [left, right] = outer;
    const boundary = new Set();
    const ready = new Set();
    const prev = [], next = [], chords = [], removed = [];

    function expose(v) {
      chords[v] = 0;
      boundary.add(v);
      for (const u of ring[v].keys()) {
        if (boundary.has(u) && u !== prev[v] && u !== next[v]) {
          chords[v]++;
          chords[u]++;
          ready.delete(u);
        }
      }
      if (!chords[v] && v !== left && v !== right) ready.add(v);
    }

    for (let i = 0; i < outer.length; i++) {
      const v = outer[i];
      prev[v] = outer[(i + 1) % outer.length];
      next[v] = outer.at(i - 1);
      expose(v);
    }
    while (ready.size) {
      const v = ready.values().next().value;
      ready.delete(v);
      boundary.delete(v);
      const p = prev[v], q = next[v];
      const contour = [p];
      for (let a = p; a !== q; a = next[a]) {
        const b = ring[v].get(a).ccw;
        next[a] = b;
        prev[b] = a;
        contour.push(b);
      }
      if (contour.length === 2) {
        // A former chord has become a boundary edge.
        for (const u of contour) {
          if (--chords[u] === 0 && u !== left && u !== right) ready.add(u);
        }
      } else {
        for (let i = 1; i < contour.length - 1; i++) expose(contour[i]);
      }
      removed.push([v, contour]);
    }
    return removed.reverse();
  }

  // Chrobak–Payne grid drawing. Stretch the contour using relative x
  // offsets, then walk the shift tree once to recover absolute positions.
  function drawComponent(order, points) {
    const [top, [left, right]] = order[0];
    const child = [], sibling = [], dx = [], height = [];
    dx[left] = height[left] = height[right] = 0;
    dx[top] = height[top] = dx[right] = 1;
    sibling[left] = top;
    sibling[top] = right;
    for (let i = 1; i < order.length; i++) {
      const [v, contour] = order[i];
      const p = contour[0], q = contour.at(-1);
      dx[contour[1]]++;
      dx[q]++;
      let width = 0;
      for (let j = 1; j < contour.length; j++) width += dx[contour[j]];
      dx[v] = (width + height[q] - height[p]) / 2;
      height[v] = height[p] + dx[v];
      dx[q] = width - dx[v];
      sibling[p] = v;
      sibling[v] = q;
      if (contour.length > 2) {
        child[v] = contour[1];
        dx[child[v]] -= dx[v];
        sibling[contour.at(-2)] = undefined;
      }
    }

    const stack = [left];
    points[left] = [0, 0];
    while (stack.length) {
      const v = stack.pop();
      for (const u of [child[v], sibling[v]]) {
        if (u === undefined) continue;
        points[u] = [points[v][0] + dx[u], -height[u]];
        stack.push(u);
      }
    }
  }

  // Distances to two neighboring corners determine a grid point's row
  // and column. Verify the whole rectangle before choosing this layout.
  function drawGrid(rotation, vertices, points) {
    const corners = vertices.filter(v => rotation[v].length === 2);
    if (corners.length !== 4) return false;

    function distances(start) {
      const distance = [];
      distance[start] = 0;
      const queue = [start];
      for (const v of queue) {
        for (const u of rotation[v]) {
          if (distance[u] !== undefined) continue;
          distance[u] = distance[v] + 1;
          queue.push(u);
        }
      }
      return distance;
    }

    const fromTop = distances(corners[0]);
    const bottom = corners.slice(1).sort((a, b) => fromTop[a] - fromTop[b])[0];
    const rows = fromTop[bottom] + 1, cols = vertices.length / rows;
    if (!Number.isInteger(cols) || cols < rows) return false;
    const fromBottom = distances(bottom);
    const occupied = new Set();
    for (const v of vertices) {
      const y = (fromTop[v] - fromBottom[v] + rows - 1) / 2;
      const x = fromTop[v] - y;
      if (!Number.isInteger(y) || x < 0 || x >= cols || y < 0 || y >= rows) return false;
      const degree = 4 - Number(x === 0 || x === cols - 1) - Number(y === 0 || y === rows - 1);
      if (rotation[v].length !== degree || occupied.has(y * cols + x)) return false;
      occupied.add(y * cols + x);
      points[v] = [x, y];
    }

    // The signed area around each vertex determines whether the whole
    // grid needs a reflection to match the supplied clockwise rotations.
    let orientation = 0;
    for (const v of vertices) {
      const [x, y] = points[v];
      let area = 0;
      for (const [i, u] of rotation[v].entries()) {
        const [a, b] = points[rotation[v].at(i - 1)];
        const [c, d] = points[u];
        if (Math.abs(x - c) + Math.abs(y - d) !== 1) return false;
        area += a * d - b * c;
      }
      if (rotation[v].length > 2) {
        if (!area || area * orientation < 0) return false;
        orientation = Math.sign(area);
      }
    }
    for (const v of vertices) points[v] = [2 * points[v][0], 2 * orientation * points[v][1]];
    return true;
  }

  // Relax a canonical drawing without changing the embedding. For each
  // disjoint vertex and segment, moving all three vertices by less than
  // half their clearance keeps them disjoint throughout a simultaneous step.
  function refine(rotation, vertices, points) {
    const nodes = [], edges = [];
    for (const v of vertices) {
      const [x, y] = points[v];
      nodes[v] = { x, y };
    }
    const group = vertices.map(v => nodes[v]);
    for (const v of vertices) {
      for (const u of rotation[v]) if (v < u) edges.push([nodes[v], nodes[u]]);
    }
    const steps = 80;
    let best = 0;
    for (let round = 0; round < steps; round++) {
      let clearance = Infinity, gap2 = Infinity;
      for (const [i, p] of group.entries()) {
        for (let j = 0; j < i; j++) {
          gap2 = Math.min(gap2, (p.x - group[j].x) ** 2 + (p.y - group[j].y) ** 2);
        }
        p.dx = p.dy = 0;
        p.limit = 1;
      }
      for (const [a, b] of edges) {
        // Springs with rest length 2, the same spacing as paths and grids.
        const x = b.x - a.x, y = b.y - a.y;
        const length2 = x * x + y * y;
        const length = Math.sqrt(length2);
        const pull = 0.13 * (1 - 2 / length) * Math.max(1, 4 / length2);
        a.dx += x * pull;
        a.dy += y * pull;
        b.dx -= x * pull;
        b.dy -= y * pull;
        for (const p of group) {
          if (p === a || p === b) continue;
          const t = Math.max(0, Math.min(1, ((p.x - a.x) * x + (p.y - a.y) * y) / length2));
          const u = p.x - a.x - t * x, v = p.y - a.y - t * y;
          const d = Math.sqrt(u * u + v * v);
          clearance = Math.min(clearance, d);
          p.limit = Math.min(p.limit, d * 0.4);
          a.limit = Math.min(a.limit, d * 0.4);
          b.limit = Math.min(b.limit, d * 0.4);
          if (d >= 2) continue;
          const push = 0.14 * (2 / d - 1) / d;
          p.dx += push * u;
          p.dy += push * v;
          a.dx -= push * u * (1 - t);
          a.dy -= push * v * (1 - t);
          b.dx -= push * u * t;
          b.dy -= push * v * t;
        }
      }
      // Keep the iteration with the most room for vertex labels at fit-to-view.
      const xs = group.map(p => p.x), ys = group.map(p => p.y);
      const width = Math.max(...xs) - Math.min(...xs), height = Math.max(...ys) - Math.min(...ys);
      const scale = Math.max(width, 1.5 * height);
      const radius = Math.min(Math.sqrt(gap2) / 2, clearance);
      if (radius / scale > best) {
        best = radius / scale;
        for (const v of vertices) points[v] = [nodes[v].x, nodes[v].y];
      }
      for (const p of group) {
        const factor = Math.min(1, (1 - round / steps) * p.limit / Math.hypot(p.dx, p.dy));
        p.x += factor * p.dx;
        p.y += factor * p.dy;
      }
    }
  }

  function layout(rotation, vertices, points, ring, compare) {
    if (vertices.length === 1) {
      points[vertices[0]] = [0, 0];
      return 'isolate';
    }
    const simple = vertices.every(v => rotation[v].length <= 2);
    if (simple && (!compare || vertices.length < 4 || vertices.some(v => rotation[v].length === 1))) {
      const end = vertices.find(v => rotation[v].length === 1);
      const n = vertices.length;
      const radius = 1 / Math.sin(Math.PI / n);
      let prev = -1, v = end ?? vertices[0];
      for (let i = 0; i < n; i++) {
        const angle = 2 * Math.PI * i / n - Math.PI / 2 + (n % 2 ? 0 : Math.PI / n);
        points[v] = end === undefined
          ? [radius * Math.cos(angle), radius * Math.sin(angle)]
          : [2 * i, 0];
        [prev, v] = [v, rotation[v].find(u => u !== prev)];
      }
      return end === undefined ? 'cycle' : 'path';
    }
    if (!compare && drawGrid(rotation, vertices, points)) return 'grid';
    const balanced = !compare && balancedDrawing(rotation, vertices);
    if (balanced) {
      for (const [v, point] of balanced) points[v] = point;
      return 'balanced';
    }
    for (const v of vertices) {
      const neighbors = rotation[v];
      ring[v] = new Map(neighbors.map((u, i) => [
        u, { ccw: neighbors.at(i - 1), cw: neighbors[(i + 1) % neighbors.length] }
      ]));
    }
    drawComponent(canonicalOrder(ring, triangulate(ring, vertices)), points);
    if (!compare && vertices.length <= 64) refine(rotation, vertices, points);
    return 'canonical';
  }

  // One point per input index, y increasing downwards. Report the layout
  // before packing disconnected components by translation alone.
  globalThis.planarDrawing = function planarDrawing(rotation, onComponent, compare = false) {
    const ring = [], points = [], boxes = [];
    const seen = new Set();
    let area = 0;
    for (let start = 0; start < rotation.length; start++) {
      if (seen.has(start)) continue;
      const vertices = [start];
      seen.add(start);
      for (const v of vertices) {
        for (const u of rotation[v]) {
          if (seen.has(u)) continue;
          seen.add(u);
          vertices.push(u);
        }
      }

      const mode = layout(rotation, vertices, points, ring, compare);
      onComponent?.(mode, vertices);
      let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
      for (const v of vertices) {
        const [x, y] = points[v];
        left = Math.min(left, x);
        right = Math.max(right, x);
        top = Math.min(top, y);
        bottom = Math.max(bottom, y);
      }
      const width = right - left + 3, height = bottom - top + 3;
      boxes.push({ vertices, left, top, width, height });
      area += width * height;
    }

    const rowWidth = Math.sqrt(area * 1.6);
    let x = 0, y = 0, rowHeight = 0;
    for (const box of boxes.sort((a, b) => b.height - a.height)) {
      if (x && x + box.width > rowWidth) {
        y += rowHeight;
        x = rowHeight = 0;
      }
      for (const v of box.vertices) {
        points[v][0] += x - box.left;
        points[v][1] += y - box.top;
      }
      x += box.width;
      rowHeight = Math.max(rowHeight, box.height);
    }
    return points;
  };
})();
