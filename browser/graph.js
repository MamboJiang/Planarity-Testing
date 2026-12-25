// Every frame retains the same SVG groups, one per input vertex and edge.
globalThis.GraphView = (() => {
  const red = '#c83029';
  const make = (parent, tag, attrs, value) => {
    const element = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const [k, v] of Object.entries(attrs)) element.setAttribute(k, v);
    if (value !== undefined) element.textContent = value;
    parent.append(element);
    return element;
  };

  function circle(vertices) {
    const points = [];
    vertices.forEach((v, i) => {
      const angle = 2 * Math.PI * i / vertices.length - Math.PI / 2;
      points[v] = [Math.cos(angle), Math.sin(angle)];
    });
    return points;
  }

  // A deterministic starting view for files without coordinates.
  // This heuristic never decides planarity or changes the highlighted paths.
  function spread(graph) {
    const points = circle([...graph.labels.keys()]);
    const n = points.length;
    if (n > 200) return points;
    const k = 1.8 / Math.sqrt(n);
    for (let round = 0; round < 120; round++) {
      const delta = points.map(() => [0, 0]);
      function push(a, b, attract) {
        const dx = points[a][0] - points[b][0], dy = points[a][1] - points[b][1];
        const d = Math.max(0.001, Math.hypot(dx, dy));
        const force = attract ? -d / k : (k / d) ** 2;
        delta[a][0] += dx * force;
        delta[a][1] += dy * force;
        delta[b][0] -= dx * force;
        delta[b][1] -= dy * force;
      }
      for (let a = 0; a < n; a++) for (let b = 0; b < a; b++) push(a, b, false);
      for (const [a, b] of graph.edges) push(a, b, true);
      points.forEach((p, i) => {
        const [dx, dy] = delta[i];
        const step = Math.min(1, (120 - round) / (900 * Math.hypot(dx, dy)));
        p[0] += step * dx;
        p[1] += step * dy;
      });
    }
    return points;
  }

  function scene(graph, proof, mode) {
    const points = mode === 'planar' ? proof.points :
      mode === 'compare' ? planarDrawing(proof.rotation, null, true) :
      mode === 'redraw' ? obstructionDrawing(graph, proof) : graph.points;
    const edges = graph.edges.map(([a, b], id) => ({ a, b, id, path: proof.pathOf?.[id] ?? -1 }));
    return { points, edges, mode };
  }

  function fit(points, width, height, bounds = points, stretch = 1) {
    let l = Infinity, t = Infinity, r = -Infinity, b = -Infinity;
    for (const [x, y] of bounds) {
      l = Math.min(l, x); t = Math.min(t, y);
      r = Math.max(r, x); b = Math.max(b, y);
    }
    const pad = width < 500 ? 27 : 42;
    // Reserve the bottom strip for the zoom controls, especially at the
    // lower-right corner of a grid or a two-column drawing.
    const k = r === l && t === b ? 1 : Math.min((width - 2 * pad) / (r - l), (height - 90) / ((b - t) * stretch));
    const shift = Math.min(0, (height - (b - t) * k * stretch) / 2 - 60);
    return points.map(([x, y]) => [(x - (l + r) / 2) * k, (y - (t + b) / 2) * k * stretch + shift]);
  }

  // Project each nearby label onto the chord. At that fraction t along
  // a quadratic Bézier, the sideways offset is 2t(1-t) times the bend
  // of the control point. Try straight first, then gentle bends each way.
  function bend([x, y], [u, v], points, core, halfWidth, chords) {
    const dx = u - x, dy = v - y, length = Math.hypot(dx, dy);
    const obstacles = [];
    const projected = [];
    for (const p of points) {
      const px = p[0] - x, py = p[1] - y;
      const t = (dx * px + dy * py) / (length * length);
      const offset = (py * dx - px * dy) / length;
      if (chords) projected.push([t, offset]);
      if (t <= .001 || t >= .999) continue;
      if (Math.abs(offset) > .45 * length + .32) continue;
      const fixed = core.has(p);
      obstacles.push([2 * t * (1 - t) * length, offset, fixed ? .34 : .19, fixed ? 160 : 40, 2 - 4 * t]);
    }
    // Approximate crossings against the other edges as straight segments.
    // Clip each segment to the span of this edge, in chord coordinates.
    const spans = [];
    if (chords) {
      for (const [a, b] of chords) {
        const [t, h] = projected[a], [s, k] = projected[b];
        if (Math.max(t, s) <= 0 || Math.min(t, s) >= 1) continue;
        const lo = Math.max(0, Math.min(1, t)), hi = Math.max(0, Math.min(1, s));
        const slope = Math.abs(t - s) > 1e-8 ? (k - h) / (s - t) : 0;
        spans.push([h + slope * (lo - t), k + slope * (hi - s), 2 * lo * (1 - lo) * length, 2 * hi * (1 - hi) * length]);
      }
    }
    let curve = 0, best = Infinity;
    for (let i = 0; i <= 60; i++) {
      const c = (i % 2 ? -1 : 1) * Math.ceil(i / 2) * .03;
      let cost = 20 * c * c;
      if (cost >= best) break;
      for (const [factor, offset, radius, weight, slope] of obstacles) {
        const d = Math.abs(factor * c - offset) / Math.sqrt(1 + c * c * slope * slope);
        if (d < radius) cost += weight * (1 - (d / radius) ** 2);
      }
      // Charge for the portion of the arc passing through the red paths.
      for (let j = 1; j < 12; j++) {
        const t = j / 12, shift = 2 * t * (1 - t) * c;
        if (Math.abs(x + dx * t - dy * shift) < halfWidth + .08 &&
            Math.abs(y + dy * t + dx * shift) < 1.08) cost += 10;
      }
      if (cost >= best) continue;
      for (const [a, b, first, last] of spans) {
        if ((a - c * first) * (b - c * last) < -1e-7) cost += 2.5;
      }
      if (cost < best) {
        best = cost;
        curve = c;
      }
    }
    return curve;
  }

  function mount(svg, graph, proof, target, inputScreen) {
    svg.replaceChildren();
    const { points, edges } = target;
    const crowded = graph.labels.length > 35;
    const branches = new Set([...(proof.left || []), ...(proof.right || [])]);
    const core = new Set(proof.paths?.flatMap(path => path.vertices));
    const anchors = new Set([...core].map(v => points[v]));
    const bounds = points.slice();
    const obstacles = points.length * edges.length <= 150000 ? points : anchors;
    const chords = obstacles === points && edges.length <= 550 ? graph.edges : null;
    const order = new Map();
    for (const path of proof.paths || []) {
      path.edges.forEach((id, i) => order.set(id, { from: path.vertices[i], step: order.size }));
    }
    const wires = [...edges].sort((a, b) => a.path - b.path).map(({ a, b, id, path }) => {
      if (order.has(id) && order.get(id).from !== a) [a, b] = [b, a];
      const curve = path < 0 && !proof.planar
        ? bend(points[a], points[b], obstacles, anchors, proof.right.length ? 1.55 : 1, chords) : 0;
      if (curve) {
        // Include the arc in Fit, even when it bows outside the vertex bounds.
        const [x, y] = points[a], dx = points[b][0] - x, dy = points[b][1] - y;
        for (let i = 1; i < 12; i++) {
          const t = i / 12, shift = 2 * t * (1 - t) * curve;
          bounds.push([x + dx * t - dy * shift, y + dy * t + dx * shift]);
        }
      }
      const group = make(svg, 'g', { 'data-edge': id, fill: 'none', 'stroke-linecap': 'round' });
      const hit = make(group, 'path', { class: 'pick', stroke: 'transparent', 'stroke-width': 14 });
      make(hit, 'title', {}, graph.labels[a] + ' – ' + graph.labels[b]);
      // The white margin separates crossing paths without inventing a vertex.
      const gap = path >= 0 ? make(group, 'path', {
        stroke: 'white', 'stroke-width': 7, 'pointer-events': 'none',
      }) : null;
      const wire = make(group, 'path', { class: 'wire' });
      const trace = path >= 0 ? make(group, 'path', {
        class: 'trace-line', stroke: red, 'stroke-width': 3.4, pathLength: 1, 'stroke-dasharray': '1 1',
      }) : null;
      const nearby = path < 0 && !proof.planar && crowded &&
        Math.hypot(points[a][0] - points[b][0], points[a][1] - points[b][1]) < 1.4;
      return { id, a, b, path, curve, nearby, hit, gap, wire, trace, step: order.get(id)?.step };
    });
    const nodes = graph.labels.map((label, v) => {
      const node = make(svg, 'g', {
        class: 'node', 'data-vertex': v, tabindex: 0, role: 'button',
        'aria-label': label + '. Use arrow keys to move.',
      });
      make(node, 'title', {}, label);
      const disk = make(node, 'circle', { 'stroke-width': 1.8 });
      const text = make(node, 'text', {
        'dominant-baseline': 'central', 'text-anchor': 'middle', 'font-family': 'Arial, sans-serif', 'font-weight': 600,
      }, label.length > 6 ? label.slice(0, 4) + '…' : label);
      return { node, disk, text };
    });
    // Emphasize one neighborhood without moving the layout or hiding edges.
    if (!proof.planar && graph.edges.length > proof.witness.length) {
      let active = null;
      function inspect(v) {
        if (v === active) return;
        active = v;
        const neighbors = new Set();
        for (const { a, b, path, wire } of wires) {
          if (path >= 0) continue;
          const touches = a === v || b === v;
          if (touches) neighbors.add(a === v ? b : a);
          wire.classList.toggle('incident', touches);
        }
        nodes.forEach(({ disk }, i) => {
          disk.classList.toggle('neighbor', !core.has(i) && (i === v || neighbors.has(i)));
        });
      }
      nodes.forEach(({ node }, v) => {
        node.onpointermove = node.onfocus = () => inspect(v);
        node.onpointerleave = node.onblur = () => inspect(null);
      });
    }
    let w, h, sample, stretch;
    const camera = { x: 0, y: 0, zoom: 1 };
    const offsets = points.map(() => [0, 0]);
    const coords = points.map(() => [0, 0]);
    const positions = points.map(() => [0, 0]);
    const box = svg.getBoundingClientRect();
    const initial = inputScreen?.map(([x, y]) => [x - box.left - box.width / 2, y - box.top - box.height / 2]);
    function resize() {
      if (w === svg.clientWidth && h === svg.clientHeight) return;
      w = svg.clientWidth;
      h = svg.clientHeight;
      const from = initial && Math.abs(w - box.width) < 1 && Math.abs(h - box.height) < 1
        ? initial : fit(graph.points, w, h);
      // Use spare height on narrow screens to separate the two columns.
      // Apply the same vertical scale to the bends as to the endpoints.
      stretch = crowded && proof.right?.length ? Math.min(1.55, Math.max(1, h / w)) : 1;
      const to = target.mode === 'force' ? null : fit(points, w, h, bounds, stretch);
      sample = proof.planar ? GraphMotion.planar(from, to, graph.edges, w, h)
        : GraphMotion.obstruction(from, to, proof.paths);
    }
    resize();

    // Keep a drag in drawing coordinates so that zoom doesn't change the forces.
    function relax(v) {
      const live = positions.map(([x, y], i) => [x + offsets[i][0], y + offsets[i][1]]);
      const tick = GraphMotion.springs(live, graph.edges, w, h);
      return () => {
        live[v][0] = positions[v][0] + offsets[v][0];
        live[v][1] = positions[v][1] + offsets[v][1];
        tick(v);
        for (let i = 0; i < live.length; i++) {
          offsets[i][0] = live[i][0] - positions[i][0];
          offsets[i][1] = live[i][1] - positions[i][1];
        }
      };
    }

    function frame(time, selection) {
      sample(time, positions);
      const mix = GraphMotion.smooth(time * 2.8);
      const bendAmount = GraphMotion.smooth(time / 4);
      const tint = (a, b) => 'rgb(' + a.map((n, i) => Math.round(n + (b[i] - n) * mix)).join() + ')';
      const branchFill = tint([255, 255, 255], [200, 48, 41]);
      const branchInk = tint([81, 90, 98], [200, 48, 41]);
      const context = tint([89, 99, 106], [206, 215, 222]);
      const local = tint([89, 99, 106], [133, 152, 165]);
      const outline = tint([81, 90, 98], [126, 142, 154]);
      const pending = tint([89, 99, 106], [208, 109, 102]);
      const { zoom, x, y } = camera;
      const selectedPath = proof.pathOf?.[selection] ?? -1;
      const normal = Math.min(w < 500 ? 13 : 17, (crowded ? Math.min(10, Math.max(6, w / 80)) : 17) * Math.sqrt(zoom));
      nodes.forEach(({ node, disk, text }, v) => {
        const [ax, ay] = positions[v];
        const [ox, oy] = offsets[v];
        const p = coords[v];
        p[0] = w / 2 + x + zoom * (ax + ox);
        p[1] = h / 2 + y + zoom * (ay + oy);
        node.setAttribute('transform', 'translate(' + p + ')');
        const branch = branches.has(v);
        const via = !branch && core.has(v);
        const size = branch ? (w < 500 ? 14 : 18) : via ? (w < 500 ? 9 : 12) : normal;
        const radius = normal + (size - normal) * mix;
        disk.setAttribute('r', radius);
        disk.setAttribute('fill', branch ? branchFill : 'white');
        disk.setAttribute('stroke', branch || via ? branchInk : proof.planar ? '#515a62' : outline);
        disk.setAttribute('stroke-width', crowded && !core.has(v) ? 1.2 : 1.8);
        text.setAttribute('font-size', Math.min(14, radius * Math.min(.95, 2.8 / text.textContent.length)));
        text.setAttribute('fill', branch && mix > .63 ? 'white' : via ? branchInk : '#25282a');
      });
      for (const { id, a, b, path, curve, nearby, hit, gap, wire, trace, step } of wires) {
        const [ax, ay] = coords[a], [bx, by] = coords[b];
        const cx = (ax + bx) / 2 - (by - ay) * curve * bendAmount / stretch;
        const cy = (ay + by) / 2 + (bx - ax) * curve * bendAmount * stretch;
        const d = 'M' + ax + ',' + ay + (curve ? ' Q' + cx + ',' + cy + ' ' : ' L') + bx + ',' + by;
        hit.setAttribute('d', d);
        wire.setAttribute('d', d);
        const focus = selection === id || (path >= 0 && path === selectedPath);
        const extra = !proof.planar && path < 0;
        wire.setAttribute('stroke', focus ? '#0577ab' : nearby ? local : extra ? context : trace ? pending : '#59636a');
        wire.setAttribute('stroke-width', focus ? 4 : extra && crowded ? (nearby ? 1.25 : 1) : crowded && !trace ? 1.4 : extra ? 2 - .6 * mix : 2);
        if (trace) {
          gap.setAttribute('d', d);
          gap.setAttribute('stroke-opacity', mix);
          trace.setAttribute('d', d);
          const fraction = GraphMotion.smooth(time - 1 - step);
          trace.setAttribute('visibility', fraction && !focus ? 'visible' : 'hidden');
          trace.setAttribute('stroke-dashoffset', 1 - fraction);
        }
      }
    }
    return { frame, resize, camera, offsets, coords, relax };
  }

  return { scene, spread, mount };
})();
