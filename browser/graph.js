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

  function fit(points, width, height) {
    let l = Infinity, t = Infinity, r = -Infinity, b = -Infinity;
    for (const [x, y] of points) {
      l = Math.min(l, x); t = Math.min(t, y);
      r = Math.max(r, x); b = Math.max(b, y);
    }
    const pad = width < 500 ? 27 : 42;
    // Reserve the bottom strip for the zoom controls, especially at the
    // lower-right corner of a grid or a two-column drawing.
    const k = r === l && t === b ? 1 : Math.min((width - 2 * pad) / (r - l), (height - 90) / (b - t));
    const shift = Math.min(0, (height - (b - t) * k) / 2 - 60);
    return points.map(([x, y]) => [(x - (l + r) / 2) * k, (y - (t + b) / 2) * k + shift]);
  }

  // Bend an extra edge around the pattern if it would otherwise run
  // directly through a vertex on one of the obstruction paths.
  function bend([x, y], [u, v], core) {
    const dx = u - x, dy = v - y;
    const d2 = dx * dx + dy * dy;
    for (const [s, t] of core) {
      const along = ((s - x) * dx + (t - y) * dy) / d2;
      if (along <= .01 || along >= .99) continue;
      if (Math.abs((s - x) * dy - (t - y) * dx) < .12 * Math.sqrt(d2)) {
        return ((x + u) * dy - (y + v) * dx > 0 ? -1 : 1) * .28;
      }
    }
    return 0;
  }

  function mount(svg, graph, proof, target, inputScreen) {
    svg.replaceChildren();
    const { points, edges } = target;
    const branches = new Set([...(proof.left || []), ...(proof.right || [])]);
    const core = new Set(proof.paths?.flatMap(path => path.vertices));
    const anchors = [...core].map(v => points[v]);
    const order = new Map();
    for (const path of proof.paths || []) {
      path.edges.forEach((id, i) => order.set(id, { from: path.vertices[i], step: order.size }));
    }
    const wires = [...edges].sort((a, b) => a.path - b.path).map(({ a, b, id, path }) => {
      if (order.has(id) && order.get(id).from !== a) [a, b] = [b, a];
      const curve = path < 0 && !proof.planar ? bend(points[a], points[b], anchors) : 0;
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
      return { id, a, b, path, curve, hit, gap, wire, trace, step: order.get(id)?.step };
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
    let w, h, sample;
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
      const to = target.mode === 'force' ? null : fit(points, w, h);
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
      const context = tint([89, 99, 106], [199, 208, 215]);
      const outline = tint([81, 90, 98], [126, 142, 154]);
      const pending = tint([89, 99, 106], [208, 109, 102]);
      const { zoom, x, y } = camera;
      const selectedPath = proof.pathOf?.[selection] ?? -1;
      const crowded = graph.labels.length > 35;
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
      for (const { id, a, b, path, curve, hit, gap, wire, trace, step } of wires) {
        const [ax, ay] = coords[a], [bx, by] = coords[b];
        const cx = (ax + bx) / 2 - (by - ay) * curve * bendAmount;
        const cy = (ay + by) / 2 + (bx - ax) * curve * bendAmount;
        const d = 'M' + ax + ',' + ay + (curve ? ' Q' + cx + ',' + cy + ' ' : ' L') + bx + ',' + by;
        hit.setAttribute('d', d);
        wire.setAttribute('d', d);
        const focus = selection === id || (path >= 0 && path === selectedPath);
        const extra = !proof.planar && path < 0;
        wire.setAttribute('stroke', focus ? '#0577ab' : extra ? context : trace ? pending : '#59636a');
        wire.setAttribute('stroke-width', focus ? 4 : extra && crowded ? 1 : crowded && !trace ? 1.4 : extra ? 2 - .6 * mix : 2);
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
