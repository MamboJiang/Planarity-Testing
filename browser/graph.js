// SVG uses the input vertex IDs in all views, including the reduced graph.
globalThis.GraphView = (() => {
  const palette = { left: '#b3a2ff', right: '#67e2c6', path: '#ffae70', ink: '#141720' };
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

  function reduced(proof) {
    if (!proof.right.length) return circle(proof.left);
    const points = [];
    proof.left.forEach((v, i) => { points[v] = [0, i]; });
    proof.right.forEach((v, i) => { points[v] = [3, i]; });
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
    let points, vertices = [...graph.labels.keys()];
    let edges = graph.edges.map(([a, b], i) => ({ a, b, path: proof.pathOf?.[i] ?? -1, id: i }));
    if (mode === 'simple') {
      vertices = proof.left.concat(proof.right);
      edges = proof.paths.map(({ vertices: vs }, path) => ({ a: vs[0], b: vs.at(-1), path }));
      points = reduced(proof);
    } else if (mode === 'planar') {
      points = proof.points;
    } else if (mode === 'compare') {
      points = planarDrawing(proof.rotation, null, true);
    } else if (mode === 'input') {
      points = graph.points ?? circle(vertices);
    } else {
      points = graph.points ?? (proof.initial ??= spread(graph));
      if (mode === 'isolate') {
        vertices = [...new Set(proof.paths.flatMap(p => p.vertices))];
        edges = edges.filter(e => e.path >= 0);
      }
    }
    return { points: points.map(p => [...p]), vertices, edges };
  }

  function bounds({ points, vertices }) {
    let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
    for (const v of vertices) {
      const [x, y] = points[v];
      left = Math.min(x, left);
      top = Math.min(y, top);
      right = Math.max(x, right);
      bottom = Math.max(y, bottom);
    }
    return { x: (left + right) / 2, y: (top + bottom) / 2, w: right - left, h: bottom - top };
  }

  // Work in screen units so that labels stay readable when zooming or resizing.
  function draw(svg, view, graph, proof, active, mini = false) {
    const { points, vertices, edges } = view;
    const width = svg.clientWidth, height = svg.clientHeight;
    if (!width || !height) return;
    const camera = view.camera ??= { ...bounds(view), zoom: 1 };
    const pad = mini ? 23 : width < 500 ? 27 : 42;
    const sx = (width - 2 * pad) / (camera.w || 1);
    const sy = (height - 2 * pad) / (camera.h || 1);
    const k = camera.zoom * (camera.w && camera.h ? Math.min(sx, sy) : camera.w ? sx : sy);
    const coords = points.map(([x, y]) => [width / 2 + (x - camera.x) * k, height / 2 + (y - camera.y) * k]);
    view.scale = k;
    svg.replaceChildren();
    const selected = proof.paths?.[active]?.vertices ?? [];
    const inProof = new Set(proof.paths?.flatMap(path => path.vertices));
    const groups = new Map();
    const wires = [];
    const big = vertices.length > 35;
    let base = mini ? 15 : width < 500 ? 14 : 21;
    if (!mini && vertices.length <= 160) {
      for (const a of vertices) for (const b of vertices) {
        if (b >= a) continue;
        const d = Math.hypot(coords[a][0] - coords[b][0], coords[a][1] - coords[b][1]);
        base = Math.min(base, Math.max(big ? 8 : 11, d * .36));
      }
    } else if (big) base = Math.min(base, 8 * Math.sqrt(camera.zoom));
    const priority = e => e.path === active ? 2 : e.path >= 0 ? 1 : 0;
    const sorted = [...edges].sort((a, b) => priority(a) - priority(b));
    for (const edge of sorted) {
      const hot = edge.path === active && !proof.planar;
      const outside = !proof.planar && edge.path < 0;
      const lineWidth = hot ? (mini ? 3.6 : 5) : outside ? 1.6 : big ? 1.3 : mini ? 1.9 : 2.6;
      const [x1, y1] = coords[edge.a], [x2, y2] = coords[edge.b];
      const line = { x1, y1, x2, y2 };
      const g = make(svg, 'g', { 'data-path': edge.path });
      if (edge.id !== undefined) g.dataset.edge = edge.id;
      if (hot) make(g, 'line', { ...line, stroke: palette.path, 'stroke-opacity': .12, 'stroke-width': lineWidth + 9 });
      if (edge.path >= 0) {
        const hit = make(g, 'line', { ...line, stroke: 'transparent', 'stroke-width': mini ? 13 : 17, class: 'pick' });
        make(hit, 'title', {}, proof.paths[edge.path].vertices.map(i => graph.labels[i]).join(' – '));
      }
      make(g, 'line', {
        ...line, class: 'wire', 'stroke-linecap': 'round',
        stroke: hot ? palette.path : outside ? '#586175' : proof.planar ? '#9a9fc7' : '#8993ac',
        'stroke-width': lineWidth, 'stroke-dasharray': outside ? '5 6' : 'none',
      });
      wires.push({ edge, g });
    }
    for (const v of [...vertices].sort((a, b) => Number(inProof.has(a)) - Number(inProof.has(b)))) {
      const label = graph.labels[v];
      const hot = selected.includes(v);
      const group = proof.planar || proof.left.includes(v) ? 'left' : proof.right.includes(v) ? 'right' : '';
      const outside = !proof.planar && !inProof.has(v);
      const radius = group ? base : base * (outside ? .72 : .79);
      const [x, y] = coords[v];
      const attrs = { class: 'node', transform: 'translate(' + x + ',' + y + ')', 'data-vertex': v };
      if (!mini) Object.assign(attrs, { tabindex: 0, role: 'button', 'aria-label': label + '. Use arrow keys to move.' });
      const node = make(svg, 'g', attrs);
      groups.set(v, node);
      make(node, 'title', {}, label);
      if (hot && group) make(node, 'circle', { r: radius + (mini ? 3.5 : 5), fill: palette.ink, stroke: palette.path, 'stroke-width': 2 });
      make(node, 'circle', {
        r: radius, fill: palette[group] || (outside ? '#252a37' : palette.ink),
        stroke: group ? palette.ink : hot ? palette.path : outside ? '#626b80' : '#abb5ce',
        'stroke-width': group ? 1.6 : hot ? 2.6 : 1.7,
      });
      const short = label.length > 5 ? label.slice(0, 3) + '…' : label;
      const fontSize = radius * Math.min(.89, 2.85 / short.length);
      make(node, 'text', {
        'dominant-baseline': 'central', 'text-anchor': 'middle', 'font-size': fontSize,
        fill: group ? '#17152a' : hot ? palette.path : outside ? '#b1bbcf' : '#e1e6f4',
      }, short);
    }

    view.coords = coords;
    view.groups = groups;
    view.wires = wires;
    view.move = (v, dx, dy) => {
      const [x, y] = coords[v];
      const nx = Math.min(width - base, Math.max(base, x + dx));
      const ny = Math.min(height - base, Math.max(base, y + dy));
      points[v][0] += (nx - x) / k;
      points[v][1] += (ny - y) / k;
      coords[v] = [nx, ny];
      groups.get(v).setAttribute('transform', 'translate(' + nx + ',' + ny + ')');
      for (const { edge, g } of wires) {
        if (edge.a !== v && edge.b !== v) continue;
        const suffix = edge.a === v ? 1 : 2;
        for (const line of g.children) {
          line.setAttribute('x' + suffix, nx);
          line.setAttribute('y' + suffix, ny);
        }
      }
    };
  }

  // During reduction, slide the original intermediate vertices onto the
  // corresponding straight edge. Keep each wire attached to its own endpoints.
  function transition(svg, previous, next, proof) {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches || previous.vertices.length > 160) return;
    const shrinking = previous.edges.length > next.edges.length;
    const detail = shrinking ? previous : next;
    const other = shrinking ? next : previous;
    const target = other.coords.slice();
    if (!proof.planar && other.vertices.length === proof.left.length + proof.right.length) {
      for (const { vertices } of proof.paths) {
        const a = target[vertices[0]], b = target[vertices.at(-1)];
        vertices.slice(1, -1).forEach((v, i) => {
          target[v] = a.map((x, axis) => x + (b[axis] - x) * (i + 1) / (vertices.length - 1));
        });
      }
    }
    const final = [...svg.children];
    if (shrinking) svg.replaceChildren(...detail.wires.map(w => w.g), ...detail.groups.values());
    const first = svg.firstChild;
    const start = performance.now();
    function frame(time) {
      // A fresh render (resize, path selection, reset) supersedes this one.
      if (svg.firstChild !== first) return;
      const t = Math.min(1, Math.max(0, (time - start) / 550));
      const progress = (1 - Math.cos(Math.PI * t)) / 2;
      const mix = shrinking ? progress : 1 - progress;
      const at = [];
      for (const [v, node] of detail.groups) {
        const dest = target[v] || detail.coords[v];
        at[v] = detail.coords[v].map((x, axis) => x + mix * (dest[axis] - x));
        node.setAttribute('transform', 'translate(' + at[v] + ')');
        if (!other.groups.has(v)) node.style.opacity = 1 - mix;
      }
      for (const { edge, g } of detail.wires) {
        if (!proof.planar && edge.path < 0 && other.edges.length < detail.edges.length) g.style.opacity = 1 - mix;
        for (const line of g.children) {
          line.setAttribute('x1', at[edge.a][0]);
          line.setAttribute('y1', at[edge.a][1]);
          line.setAttribute('x2', at[edge.b][0]);
          line.setAttribute('y2', at[edge.b][1]);
        }
      }
      if (t < 1) requestAnimationFrame(frame);
      else if (shrinking) svg.replaceChildren(...final);
    }
    frame(start);
  }

  return { scene, draw, transition };
})();
