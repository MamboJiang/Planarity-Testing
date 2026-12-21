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

  // A deterministic starting view for non-planar files without coordinates.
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
    return { points, edges };
  }

  function fit(points, width, height) {
    let l = Infinity, t = Infinity, r = -Infinity, b = -Infinity;
    for (const [x, y] of points) {
      l = Math.min(l, x); t = Math.min(t, y);
      r = Math.max(r, x); b = Math.max(b, y);
    }
    const pad = width < 500 ? 27 : 42;
    const k = r === l && t === b ? 1 : Math.min((width - 2 * pad) / (r - l), (height - 2 * pad) / (b - t));
    return points.map(([x, y]) => [(x - (l + r) / 2) * k, (y - (t + b) / 2) * k]);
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
      const wire = make(group, 'path', { class: 'wire' });
      const trace = path >= 0 ? make(group, 'path', {
        class: 'trace-line', stroke: red, 'stroke-width': 3.4, pathLength: 1, 'stroke-dasharray': '1 1',
      }) : null;
      return { id, a, b, path, curve, hit, wire, trace, step: order.get(id)?.step };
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
    let from, to, w, h;
    const camera = { x: 0, y: 0, zoom: 1 };
    const offsets = points.map(() => [0, 0]);
    const coords = points.map(() => [0, 0]);
    const box = svg.getBoundingClientRect();
    const initial = inputScreen?.map(([x, y]) => [x - box.left - box.width / 2, y - box.top - box.height / 2]);
    function resize() {
      w = svg.clientWidth;
      h = svg.clientHeight;
      from = initial && Math.abs(w - box.width) < 1 && Math.abs(h - box.height) < 1
        ? initial : fit(graph.points, w, h);
      to = fit(points, w, h);
    }
    resize();

    function frame(mix, revealed, selection) {
      const { zoom, x, y } = camera;
      const selectedPath = proof.pathOf?.[selection] ?? -1;
      const crowded = graph.labels.length > 35;
      const normal = Math.min(w < 500 ? 13 : 17, (crowded ? 8 : 17) * Math.sqrt(zoom));
      nodes.forEach(({ node, disk, text }, v) => {
        const [ax, ay] = from[v], [bx, by] = to[v];
        const [ox, oy] = offsets[v];
        const p = coords[v];
        p[0] = w / 2 + x + zoom * (ax + (bx - ax) * mix + ox);
        p[1] = h / 2 + y + zoom * (ay + (by - ay) * mix + oy);
        node.setAttribute('transform', 'translate(' + p + ')');
        const branch = branches.has(v) && mix > .5;
        const via = !branch && core.has(v) && mix > .5;
        const radius = branch ? (w < 500 ? 14 : 18) : via ? (w < 500 ? 9 : 12) : normal;
        disk.setAttribute('r', radius);
        disk.setAttribute('fill', branch ? red : 'white');
        disk.setAttribute('stroke', branch || via ? red : '#515a62');
        text.setAttribute('font-size', Math.min(14, radius * Math.min(.95, 2.8 / text.textContent.length)));
        text.setAttribute('fill', branch ? 'white' : via ? red : '#25282a');
      });
      for (const { id, a, b, path, curve, hit, wire, trace, step } of wires) {
        const [ax, ay] = coords[a], [bx, by] = coords[b];
        const cx = (ax + bx) / 2 - (by - ay) * curve * mix;
        const cy = (ay + by) / 2 + (bx - ax) * curve * mix;
        const d = 'M' + ax + ',' + ay + (curve ? ' Q' + cx + ',' + cy + ' ' : ' L') + bx + ',' + by;
        hit.setAttribute('d', d);
        wire.setAttribute('d', d);
        const focus = selection === id || (path >= 0 && path === selectedPath);
        const extra = !proof.planar && path < 0 && mix > .5;
        wire.setAttribute('stroke', focus ? '#0577ab' : extra ? '#a0a9b0' : '#59636a');
        wire.setAttribute('stroke-width', focus ? 4 : extra || crowded ? 1.4 : 2);
        if (trace) {
          trace.setAttribute('d', d);
          const fraction = Math.max(0, Math.min(1, revealed - step));
          trace.setAttribute('visibility', fraction && !focus ? 'visible' : 'hidden');
          trace.setAttribute('stroke-dashoffset', 1 - fraction);
        }
      }
    }
    return { frame, resize, camera, offsets, coords };
  }

  return { scene, spread, mount };
})();
