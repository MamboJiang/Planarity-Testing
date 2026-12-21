(() => {
  const $ = id => document.getElementById(id);
  const svg = $('graph');
  const small = $('small');
  const history = [];
  let graph, proof, name, views, mode, view, mini, active, edgeIndex, timer, drag;
  const labels = {
    full: 'Full graph', isolate: 'Conflict only', simple: 'Simplified',
    planar: 'Planar drawing', input: 'Input drawing', compare: 'Triangulated layout',
  };
  const layouts = {
    cycle: ['Regular polygon', 'Follow the cycle in edge order and space the vertices evenly around a circle. No diagonals are needed.'],
    path: ['Straight path', 'Starting at an endpoint, follow the path and put each vertex one step farther along the line.'],
    grid: ['Rectangular grid', 'Distances from the corners recover the rows and columns. Every cell is a square.'],
    balanced: ['Balanced layout', 'A tree spreads out in levels. For other graphs, the outer face forms a regular polygon and interior vertices balance between their neighbors.'],
    canonical: ['Planar layout', 'Temporary diagonals guide placement. Only the original edges are drawn. Small graphs get an extra spacing pass.'],
    isolate: ['Isolated vertex', 'This vertex has no incident edges.'],
    mixed: ['Separate components', 'Each connected component gets its own layout. The components sit in separate regions of the drawing.'],
  };

  function stop() {
    clearInterval(timer);
    timer = null;
    $('play').title = 'Play paths';
    $('play').setAttribute('aria-label', 'Play paths');
    $('play-icon').setAttribute('d', 'M6 4v16l13-8Z');
  }

  // This measurement describes only the current straight-line drawing.
  // A contact at a non-incident vertex also makes a drawing ambiguous.
  function measure() {
    const { points, edges } = view;
    const many = edges.length > 700 || points.length > 700;
    let count = 0, contact = false;
    function turn(a, b, c) {
      const area = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]);
      return Math.abs(area) < 1e-8 ? 0 : Math.sign(area);
    }
    for (let i = 0; !many && i < edges.length; i++) {
      const a = points[edges[i].a], b = points[edges[i].b];
      for (const p of points) {
        if (p === a || p === b || turn(a, b, p)) continue;
        if (p.every((x, axis) => (x - a[axis]) * (x - b[axis]) <= 0)) contact = true;
      }
      for (let j = 0; j < i; j++) {
        const c = points[edges[j].a], d = points[edges[j].b];
        if (turn(a, b, c) * turn(a, b, d) < 0 && turn(c, d, a) * turn(c, d, b) < 0) count++;
      }
    }
    const value = many ? '—' : contact ? '!' : String(count);
    const caption = many ? 'count paused' : contact ? 'vertex on edge' : count === 1 ? 'crossing' : 'crossing pairs';
    const color = contact || count ? '#ffae70' : '#67e2c6';
    small.setAttribute('aria-label', value + ' ' + caption + ' in this drawing');
    small.setAttribute('viewBox', '0 0 280 175');
    small.innerHTML = '<g text-anchor="middle" fill="' + color + '">' +
      '<circle cx="140" cy="88" r="77" fill="none" stroke="currentColor" stroke-opacity=".13"/>' +
      '<circle cx="140" cy="88" r="70" fill="none" stroke="' + color + '" stroke-width="2" stroke-dasharray="2 6"/>' +
      '<text x="140" y="95" font-size="48" font-weight="550">' + value + '</text>' +
      '<text x="140" y="119" font-size="14" fill="#c1c6d6">' + caption + '</text></g>';
    $('summary').textContent = many ? 'The live crossing count is available for drawings with up to 700 vertices and 700 edges.' :
      contact ? 'Move the overlapping vertex or reset the drawing to see a reliable count.' :
      count ? 'These crossings depend on where the vertices sit. The same connections admit a crossing-free drawing.' :
      'No edges cross in this drawing. Drag a vertex to see how the drawing can change while the graph stays planar.';
  }

  function paint() {
    if (proof.planar) measure();
    else GraphView.draw(small, mini, graph, proof, active, true);
    GraphView.draw(svg, view, graph, proof, active);
  }

  function chooseEdge(i) {
    edgeIndex = i;
    const vs = proof.paths[active].vertices;
    $('test-label').textContent = 'Test without ' + graph.labels[vs[i]] + '–' + graph.labels[vs[i + 1]];
    $('route').querySelectorAll('button').forEach((b, j) => b.setAttribute('aria-pressed', j === i));
  }

  function trace(index) {
    active = (index + proof.paths.length) % proof.paths.length;
    const path = proof.paths[active];
    $('counter').textContent = (active + 1) + ' / ' + proof.paths.length;
    const route = $('route');
    route.replaceChildren();
    path.vertices.forEach((v, i) => {
      if (i) {
        const link = document.createElement('button');
        const pair = graph.labels[path.vertices[i - 1]] + '–' + graph.labels[v];
        link.title = 'Choose edge ' + pair;
        link.setAttribute('aria-label', link.title);
        link.onclick = () => { stop(); chooseEdge(i - 1); };
        route.append(link);
      }
      const node = document.createElement('span');
      node.textContent = graph.labels[v];
      node.className = 'vertex ' + (proof.left.includes(v) ? 'left' : proof.right.includes(v) ? 'right' : '');
      route.append(node);
    });
    route.scrollLeft = 0;
    chooseEdge(0);
    const text = path.vertices.map(v => graph.labels[v]).join(' – ');
    small.setAttribute('aria-label', proof.type + '. Highlighted path in the input graph ' + text);
    $('announce').textContent = 'Path ' + (active + 1) + ' of ' + proof.paths.length + '. ' + text;
    paint();
  }

  function show(next, animate = false) {
    const previous = view;
    const changing = mode !== next;
    mode = next;
    view = GraphView.scene(graph, proof, mode);
    for (const button of $('views').children) button.setAttribute('aria-pressed', button.dataset.mode === mode);
    const key = $('legend');
    const entries = [];
    if (proof.planar) {
      const layout = proof.layouts.length === 1 ? proof.layouts[0] : 'mixed';
      const [title, description] = layouts[mode === 'compare' ? 'canonical' : layout];
      $('layout-title').textContent = mode === 'input' ? 'Input drawing' : title;
      $('layout-copy').textContent = description;
      if (mode === 'compare') {
        $('layout-title').textContent = 'Triangulated layout';
        $('layout-copy').textContent = 'Temporary diagonals guide vertex placement. The drawing keeps the original edges so you can compare their lengths and spacing.';
      } else if (mode === 'input') {
        $('layout-copy').textContent = 'This view uses the supplied positions or input order. Switch to the planar drawing to untangle the edges.';
      }
      $('toggle-layout').textContent = mode === 'planar'
        ? (views.includes('compare') ? 'Compare with triangulation' : 'Show input drawing') : 'Show planar drawing';
      entries.push(['left', $('layout-title').textContent]);
    } else {
      const bipartite = proof.right.length > 0;
      entries.push(['left', bipartite ? 'Set 1' : 'Branch vertex']);
      if (bipartite) entries.push(['right', 'Set 2']);
      if (mode !== 'simple' && proof.paths[0].edges.length > 1) entries.push(['via', 'Intermediate']);
      entries.push(['hot', 'Selected path']);
      if (mode === 'full' && proof.witness.length < graph.edges.length) entries.push(['other', 'Outside conflict']);
    }
    key.replaceChildren();
    for (const [style, text] of entries) {
      const item = document.createElement('span'), dot = document.createElement('i');
      dot.className = style;
      item.append(dot, text);
      key.append(item);
    }
    svg.setAttribute('aria-label', labels[mode] + ', ' + view.vertices.length + ' vertices and ' + view.edges.length + ' edges');
    paint();
    if (animate && changing) GraphView.transition(svg, previous, view, proof);
  }

  function load(data, title, action = 'new') {
    const analysis = analyzeGraph(data);
    stop();
    if (action === 'new') history.length = 0;
    if (action === 'remove') history.push({ graph, name, active, mode, edgeIndex });
    name = title;
    graph = data;
    proof = analysis;
    active = 0;
    $('error').hidden = true;
    $('example').value = data === examples[title] ? title : '';
    $('current').textContent = title;
    $('counts').textContent = graph.labels.length + (graph.labels.length === 1 ? ' vertex' : ' vertices') +
      '  ·  ' + graph.edges.length + (graph.edges.length === 1 ? ' edge' : ' edges');
    $('undo').hidden = !history.length;
    $('verdict').textContent = proof.planar ? 'Planar' : 'Non-planar';
    $('verdict').className = proof.planar ? 'planar' : '';
    $('trace').hidden = proof.planar;
    $('layout').hidden = !proof.planar;
    $('eyebrow').textContent = proof.planar ? 'Planarity test' : history.length ? 'Another conflict remains' : 'Conflict found';
    $('proof-title').textContent = proof.planar ? 'A planar graph' : proof.type + ' obstruction';
    small.removeAttribute('viewBox');
    if (proof.planar) {
      const layout = proof.layouts.length === 1 ? proof.layouts[0] : 'mixed';
      const compare = !graph.points && ['cycle', 'grid', 'balanced'].includes(layout) && graph.labels.length > 3;
      views = [ 'planar', compare ? 'compare' : 'input' ];
      $('reason').textContent = 'The graph admits a crossing-free drawing. The count below tracks the current layout.';
      $('hint').textContent = 'Drag a vertex to move it. Reset restores the drawing.';
    } else {
      const bipartite = proof.right.length > 0;
      views = ['full', 'isolate', 'simple'];
      const count = proof.witness.length + ' of ' + graph.edges.length + ' edges form ' + proof.paths.length + ' paths';
      $('reason').textContent = count + (bipartite ? ', one per purple–green pair.' : ', one for every pair of vertices shown.') +
        ' The paths only meet at their ends.';
      $('summary').textContent = bipartite
        ? 'K₃,₃ has 9 edges. A planar bipartite graph on 6 vertices can have at most 8.'
        : 'K₅ has 10 edges. A simple planar graph on 5 vertices can have at most 9.';
      $('hint').textContent = 'Select a solid edge to trace its path. Drag vertices to rearrange.';
      mini = GraphView.scene(graph, proof, 'simple');
    }
    $('views').replaceChildren();
    for (const key of views) {
      const button = document.createElement('button');
      button.textContent = labels[key];
      button.dataset.mode = key;
      button.onclick = () => show(key, true);
      $('views').append(button);
    }
    show(views[0]);
    if (!proof.planar) trace(0);
    $('announce').textContent = title + '. ' + $('verdict').textContent + '. ' + $('proof-title').textContent;
  }

  $('example').append(new Option('Choose an example', ''));
  $('example').options[0].disabled = true;
  for (const title of Object.keys(examples)) $('example').append(new Option(title, title));
  $('example').onchange = e => load(examples[e.target.value], e.target.value);
  $('toggle-layout').onclick = () => show(mode === 'planar' ? views[1] : 'planar', true);
  $('reset').onclick = () => show(mode);
  $('fit').onclick = () => { delete view.camera; paint(); };
  for (const [id, factor] of [['plus', 1.25], ['minus', .8]]) {
    $(id).onclick = () => {
      view.camera.zoom = Math.max(.4, Math.min(20, view.camera.zoom * factor));
      paint();
    };
  }
  $('prev').onclick = () => { stop(); trace(active - 1); };
  $('next').onclick = () => { stop(); trace(active + 1); };
  $('play').onclick = () => {
    if (timer) return stop();
    $('play').title = 'Pause paths';
    $('play').setAttribute('aria-label', 'Pause paths');
    $('play-icon').setAttribute('d', 'M6 5h4v14H6ZM15 5h4v14h-4Z');
    timer = setInterval(() => trace(active + 1), 1800);
  };
  for (const target of [svg, small]) {
    target.onclick = e => {
      const hit = e.target.closest('.pick');
      if (!hit) return;
      stop();
      const { path, edge } = hit.parentElement.dataset;
      trace(Number(path));
      if (edge !== undefined) chooseEdge(proof.paths[active].edges.indexOf(Number(edge)));
    };
  }
  $('remove').onclick = () => {
    const id = proof.paths[active].edges[edgeIndex];
    const edges = graph.edges.filter((_, i) => i !== id);
    const vs = proof.paths[active].vertices;
    const pair = graph.labels[vs[edgeIndex]] + '–' + graph.labels[vs[edgeIndex + 1]];
    load({ ...graph, edges }, 'Removed ' + pair, 'remove');
  };
  $('undo').onclick = () => {
    const prev = history.pop();
    load(prev.graph, prev.name, 'undo');
    show(prev.mode);
    trace(prev.active);
    chooseEdge(prev.edgeIndex);
  };

  svg.onpointerdown = e => {
    if (e.button !== 0 || !e.isPrimary || e.target.closest('.pick')) return;
    stop();
    const node = e.target.closest('.node');
    drag = { x: e.clientX, y: e.clientY, v: node ? Number(node.dataset.vertex) : null };
    svg.setPointerCapture(e.pointerId);
  };
  svg.onpointermove = e => {
    if (!drag || !svg.hasPointerCapture(e.pointerId)) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (drag.v !== null) {
      view.move(drag.v, dx, dy);
      if (proof.planar) measure();
    } else {
      view.camera.x -= dx / view.scale;
      view.camera.y -= dy / view.scale;
      GraphView.draw(svg, view, graph, proof, active);
    }
    drag.x = e.clientX;
    drag.y = e.clientY;
  };
  svg.onlostpointercapture = () => {
    if (drag && drag.v !== null) $('announce').textContent = 'Moved vertex ' + graph.labels[drag.v];
    drag = null;
  };
  svg.onkeydown = e => {
    const key = { ArrowLeft: [-10, 0], ArrowRight: [10, 0], ArrowUp: [0, -10], ArrowDown: [0, 10] }[e.key];
    if (!key || !e.target.matches('.node')) return;
    e.preventDefault();
    stop();
    const v = Number(e.target.dataset.vertex);
    view.move(v, ...key);
    if (proof.planar) measure();
    $('announce').textContent = 'Moved vertex ' + graph.labels[v] + ' ' + e.key.slice(5).toLowerCase();
  };

  $('guide').onclick = () => { stop(); $('help').showModal(); };
  $('import').onclick = () => { stop(); $('file').click(); };
  $('file').onchange = async () => {
    const file = $('file').files[0];
    if (!file) return;
    $('file').value = '';
    try {
      load(parseGraph(await file.text()), file.name);
    } catch (error) {
      $('error').textContent = file.name + ' — ' + error.message;
      $('error').hidden = false;
    }
  };
  $('edit').onclick = () => {
    stop();
    const { labels, edges } = graph;
    const simple = labels.every(s => /^[\p{L}\p{N}_.+-]+$/u.test(s)) && new Set(edges.flat()).size === labels.length;
    $('source').value = simple ? edges.map(e => e.map(v => labels[v]).join(' ')).join('\n')
      : JSON.stringify({ nodes: labels, edges: edges.map(([a, b]) => ({ source: labels[a], target: labels[b] })) }, null, 2);
    $('edit-error').textContent = '';
    $('editor').showModal();
  };
  $('clear').onclick = () => { $('source').value = ''; $('source').focus(); };
  $('cancel').onclick = () => $('editor').close();
  $('edit-form').onsubmit = e => {
    e.preventDefault();
    try {
      load(parseGraph($('source').value), 'Custom graph');
      $('editor').close();
    } catch (error) {
      $('edit-error').textContent = error.message;
    }
  };
  $('save').onclick = () => {
    const copy = svg.cloneNode(true);
    copy.setAttribute('width', svg.clientWidth);
    copy.setAttribute('height', svg.clientHeight);
    copy.setAttribute('style', 'background:#141720');
    copy.querySelectorAll('.pick').forEach(line => line.remove());
    const link = document.createElement('a');
    link.download = 'planarity-' + mode + '.svg';
    link.href = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(copy)], { type: 'image/svg+xml' }));
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  };

  const title = Object.keys(examples)[0];
  load(examples[title], title);
  new ResizeObserver(paint).observe($('viewport'));
})();
