(() => {
  const $ = id => document.getElementById(id);
  const svg = $('graph');
  const source = $('source');
  const layout = $('layout');
  const history = [];
  let graph, editor, proof, drawing, steps, selected, current, total, animation, originalScreen, settling;
  let listed = '', dirty = false;
  const empty = () => ({ labels: [], edges: [], points: [] });

  function asJSON() {
    return JSON.stringify({
      nodes: graph.labels.map((id, i) => ({ id, x: graph.points[i][0], y: graph.points[i][1] })),
      links: graph.edges.map(([a, b]) => ({ source: graph.labels[a], target: graph.labels[b] })),
    }, null, 2);
  }

  function updateSource() {
    const { labels, edges } = graph;
    const canList = labels.every(id => /^[\p{L}\p{N}_.+-]+$/u.test(id) && !/^(?:di)?graph$/i.test(id));
    const incident = new Set(edges.flat());
    // The @vertex directive keeps isolates when round-tripping an edge list.
    listed = canList ? edges.map(([a, b]) => labels[a] + ' ' + labels[b])
      .concat(labels.filter((_, v) => !incident.has(v)).map(id => '@vertex ' + id)).join('\n') : asJSON();
    $('source-name').textContent = canList ? 'Edge list' : 'Graph data';
    $('download').querySelector('[value=txt]').disabled = !canList;
    if (!dirty) source.value = listed;
    source.oninput();
  }

  source.oninput = () => {
    dirty = source.value !== listed;
    $('load').disabled = !source.value.trim();
    $('revert').disabled = !dirty;
    $('error').textContent = '';
    $('lines').textContent = source.value.split('\n').map((_, i) => i + 1).join('\n');
    $('lines').scrollTop = source.scrollTop;
    const blank = !graph.labels.length;
    $('export').disabled = blank;
    $('test').disabled = blank;
    if (!proof) $('play').disabled = $('next').disabled = blank;
  };
  source.onscroll = () => { $('lines').scrollTop = source.scrollTop; };
  $('revert').onclick = () => { source.value = listed; source.oninput(); };

  function stop() {
    cancelAnimationFrame(animation);
    cancelAnimationFrame(settling);
    settling = 0;
    animation = 0;
    $('play-label').textContent = 'Run';
    $('play-icon').setAttribute('d', 'M6 4v16l13-8Z');
  }

  function edit(data, filename = '') {
    stop();
    proof = drawing = null;
    svg.replaceChildren();
    history.length = 0;
    $('analysis').hidden = $('timeline').hidden = $('explanation').hidden = true;
    $('jump').hidden = $('selection').hidden = $('undo').hidden = true;
    $('test').hidden = $('editor').hidden = false;
    $('prev').disabled = $('reset').disabled = true;
    $('next').disabled = $('play').disabled = false;
    if (data) {
      editor?.destroy();
      graph = data;
      graph.points ??= GraphView.spread(graph);
      dirty = false;
      $('filename').textContent = filename;
      editor = createGraphEditor(graph, data => {
        graph = data;
        updateSource();
      });
      updateSource();
    }
  }

  function load(text, filename) {
    try {
      edit(parseGraph(text), filename);
    } catch (error) {
      $('error').textContent = error.message;
    }
  }
  $('new').onclick = () => edit(empty());
  $('load').onclick = () => load(source.value, '');
  $('import').onclick = () => { stop(); $('file').click(); };
  $('file').onchange = async () => {
    const file = $('file').files[0];
    if (!file) return;
    $('file').value = '';
    load(await file.text(), file.name);
  };
  $('edit').onclick = () => {
    if (history.length) edit(graph, $('filename').textContent);
    else edit();
  };

  function countCrossings() {
    const points = drawing.coords;
    const edges = graph.edges;
    if (edges.length > 700 || points.length > 700) return 'Crossing count paused';
    function turn(a, b, c) {
      const area = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]);
      return Math.abs(area) < 1e-7 ? 0 : Math.sign(area);
    }
    let count = 0;
    for (let i = 0; i < edges.length; i++) {
      const [a, b] = edges[i].map(v => points[v]);
      for (const p of points) {
        if (p === a || p === b || turn(a, b, p)) continue;
        if (p.every((x, axis) => (x - a[axis]) * (x - b[axis]) <= 0)) return 'Vertex on an edge';
      }
      for (let j = 0; j < i; j++) {
        const [c, d] = edges[j].map(v => points[v]);
        if (turn(a, b, c) * turn(a, b, d) < 0 && turn(c, d, a) * turn(c, d, b) < 0) count++;
      }
    }
    return count + (count === 1 ? ' crossing' : ' crossings');
  }

  function paint() {
    drawing.frame(current, selected);
    $('progress').value = current;
    $('prev').disabled = current === 0;
    $('jump').hidden = current === total || proof.planar;
    $('jump').textContent = proof.planar ? 'Redraw' : 'Show ' + proof.type;
    $('next').disabled = current === total;
    $('counter').textContent = 'Step ' + Math.ceil(current) + ' / ' + total;
    if (proof.planar) {
      const state = layout.value === 'force' ? 'Drag to pull neighbors'
        : current === 0 ? 'Starting positions' : current === 1 ? layout.selectedOptions[0].textContent : 'Redrawing';
      $('stage').textContent = state + ' · ' + countCrossings();
    } else {
      const edge = steps[Math.ceil(current) - 2];
      $('stage').textContent = current === 0 ? 'Input drawing' : current <= 1 ? 'Finding the ' + proof.type + ' paths' :
        current === total
          ? proof.type + ' · ' + steps.length + ' original edges in red'
          : 'Tracing ' + edge.map(v => graph.labels[v]).join(' – ');
    }
  }

  function showLayout(screen) {
    const mode = layout.value;
    const kind = proof.layouts.length === 1 ? proof.layouts[0] : 'mixed';
    const descriptions = {
      cycle: ['Regular polygon', 'Follow the edges around the cycle. Every side has the same length.'],
      path: ['Straight path', 'The vertices run in order from one endpoint to the other.'],
      grid: ['Rectangular grid', 'The vertices follow the rows and columns of the grid.'],
      mixed: ['By component', 'Each connected component gets its own layout.'],
      isolate: ['Single vertex', 'The vertex has no incident edges.'],
      balanced: ['Balanced', 'The drawing uses the branches and faces of the graph to space its vertices.'],
      canonical: ['Planar grid', 'For this graph the drawing uses temporary diagonals to place the vertices, then adjusts their spacing.'],
      force: ['Force-directed', 'Drag a vertex. Its neighbors follow as the edges pull together and the vertices repel one another.'],
      compare: ['Triangulation', 'Temporary diagonals guide the drawing. Only the original edges are shown.'],
    };
    $('automatic').textContent = descriptions[kind][0];
    const [title, reason] = descriptions[mode === 'planar' ? kind : mode];
    $('proof-title').textContent = title;
    $('reason').textContent = reason;
    $('summary').textContent = mode === 'force'
      ? 'Physics can introduce crossings. Choose ' + descriptions[kind][0] + ' to restore a crossing-free drawing.'
      : 'The Left–Right test checks the graph’s connections. Moving vertices changes the drawing but keeps those connections.';
    drawing = GraphView.mount(svg, graph, proof, GraphView.scene(graph, proof, mode), screen);
    current = 0;
    paint();
  }

  function analyze(inputScreen) {
    const result = analyzeGraph(graph);
    originalScreen = inputScreen;
    stop();
    proof = result;
    selected = null;
    $('editor').hidden = $('test').hidden = $('selection').hidden = true;
    $('analysis').hidden = $('jump').hidden = $('timeline').hidden = $('explanation').hidden = false;
    $('reset').disabled = $('play').disabled = false;
    $('undo').hidden = !history.length;
    $('counts').textContent = graph.labels.length + (graph.labels.length === 1 ? ' vertex · ' : ' vertices · ') +
      graph.edges.length + (graph.edges.length === 1 ? ' edge' : ' edges');
    const { planar, type } = proof;
    $('verdict').textContent = planar ? 'Planar' : 'Non-planar · ' + type;
    $('verdict').className = planar ? 'planar' : '';
    layout.value = 'planar';
    $('layout-control').hidden = !planar || graph.labels.length < 2;
    steps = (proof.paths || []).flatMap(({ vertices }) => vertices.slice(1).map((v, i) => [vertices[i], v]));
    total = 1 + steps.length;
    current = 0;
    $('progress').max = total;
    if (planar) {
      $('triangulation').hidden = graph.labels.length < 4 || proof.layouts.every(mode => ['path', 'isolate'].includes(mode));
      showLayout(inputScreen);
    } else {
      $('proof-title').textContent = type + (proof.witness.length > proof.paths.length ? ' subdivision' : ' subgraph');
      $('reason').textContent = proof.witness.length + ' of ' + graph.edges.length + ' edges form ' + proof.paths.length +
        ' paths. Small red rings mark intermediate vertices. The paths only meet at their ends.';
      $('summary').textContent = proof.right.length
        ? 'Each of three vertices connects to all three opposite vertices. K₃,₃ has 9 edges, exceeding the planar bipartite limit of 8 for six vertices.'
        : 'Every pair of the five vertices is connected. K₅ has 10 edges, exceeding the simple planar limit of 9 for five vertices.';
      drawing = GraphView.mount(svg, graph, proof, GraphView.scene(graph, proof, 'redraw'), inputScreen);
      paint();
    }
  }

  function start() {
    if (!proof) analyze(editor.screenPoints());
    stop();
    selected = null;
    $('selection').hidden = true;
  }

  // Both playback speeds visit the same positions, including on the way back.
  function animate(end, direct = false) {
    const reduced = direct && matchMedia('(prefers-reduced-motion: reduce)').matches;
    const direction = end > current ? 1 : -1;
    const planarDuration = layout.value === 'force' ? 2100 : 1650;
    $('play-label').textContent = 'Pause';
    $('play-icon').setAttribute('d', 'M5 4h5v16H5ZM14 4h5v16h-5Z');
    let last;
    function frame(time) {
      const first = current < 1 || (current === 1 && direction < 0);
      const duration = proof.planar ? planarDuration
        : direct ? (first ? 540 : 2100 / steps.length) : (first ? 920 : 575);
      current += direction * Math.min(64, time - (last ?? time)) / duration;
      if (reduced || direction * (current - end) >= 0) current = end;
      last = time;
      paint();
      if (current === end) stop();
      else animation = requestAnimationFrame(frame);
    }
    animation = requestAnimationFrame(frame);
  }

  function screenPoints() {
    const rect = svg.getBoundingClientRect();
    return drawing.coords.map(([x, y]) => [x + rect.left, y + rect.top]);
  }
  layout.onchange = () => {
    start();
    showLayout(screenPoints());
    animate(total, true);
  };
  $('test').onclick = $('jump').onclick = () => { start(); animate(total, true); };
  $('play').onclick = () => {
    if (animation) return stop();
    start();
    if (current === total) reset();
    animate(total);
  };
  $('next').onclick = () => { start(); animate(Math.min(total, Math.floor(current) + 1)); };
  $('prev').onclick = () => { start(); animate(Math.max(0, Math.ceil(current) - 1)); };
  function reset() {
    start();
    if (proof.planar) return showLayout(originalScreen);
    current = 0;
    for (const p of drawing.offsets) p.fill(0);
    $('fit').click();
  }
  $('reset').onclick = reset;
  $('progress').oninput = () => { start(); current = Number($('progress').value); paint(); };
  $('fit').onclick = () => { Object.assign(drawing.camera, { x: 0, y: 0, zoom: 1 }); paint(); };
  for (const [id, factor] of [['plus', 1.25], ['minus', .8]]) {
    $(id).onclick = () => {
      drawing.camera.zoom = Math.max(.25, Math.min(20, drawing.camera.zoom * factor));
      paint();
    };
  }
  svg.onclick = e => {
    const hit = e.target.closest('.pick');
    if (!hit) return;
    stop();
    selected = Number(hit.parentElement.dataset.edge);
    const path = proof.paths?.[proof.pathOf[selected]];
    const pair = graph.edges[selected].map(v => graph.labels[v]).join('–');
    $('route').textContent = path ? path.vertices.map(v => graph.labels[v]).join(' – ') : pair;
    $('remove').textContent = 'Test without ' + pair;
    $('selection').hidden = false;
    paint();
  };
  $('deselect').onclick = () => { selected = null; $('selection').hidden = true; paint(); };
  $('remove').onclick = () => {
    history.push(graph);
    graph = { ...graph, edges: graph.edges.filter((_, i) => i !== selected) };
    updateSource();
    analyze(screenPoints());
    animate(total, true);
  };
  $('undo').onclick = () => {
    graph = history.pop();
    updateSource();
    analyze(screenPoints());
    animate(total, true);
  };

  let drag, lastMove;
  function move(v, dx, dy) {
    if (v === null) {
      drawing.camera.x += dx;
      drawing.camera.y += dy;
    } else {
      const offset = drawing.offsets[v], [x, y] = drawing.coords[v];
      offset[0] += (Math.max(16, Math.min(svg.clientWidth - 16, x + dx)) - x) / drawing.camera.zoom;
      offset[1] += (Math.max(16, Math.min(svg.clientHeight - 16, y + dy)) - y) / drawing.camera.zoom;
      lastMove = performance.now();
      if (layout.value === 'force' && !settling) {
        const tick = drawing.relax(v);
        let last = lastMove;
        function settle(time) {
          last = Math.max(last, time - 64);
          while (last + 1000 / 60 <= time) {
            tick();
            last += 1000 / 60;
          }
          paint();
          settling = time - lastMove < 1600 ? requestAnimationFrame(settle) : 0;
        }
        settling = requestAnimationFrame(settle);
      }
    }
    paint();
  }
  svg.onpointerdown = e => {
    if (e.button !== 0 || !e.isPrimary || e.target.closest('.pick')) return;
    stop();
    const node = e.target.closest('.node');
    drag = { x: e.clientX, y: e.clientY, v: node ? Number(node.dataset.vertex) : null };
    svg.setPointerCapture(e.pointerId);
  };
  svg.onpointermove = e => {
    if (!drag || !svg.hasPointerCapture(e.pointerId)) return;
    move(drag.v, e.clientX - drag.x, e.clientY - drag.y);
    drag.x = e.clientX;
    drag.y = e.clientY;
  };
  svg.onlostpointercapture = () => { drag = null; };
  svg.onkeydown = e => {
    const key = { ArrowLeft: [-10, 0], ArrowRight: [10, 0], ArrowUp: [0, -10], ArrowDown: [0, 10] }[e.key];
    if (!key || !e.target.matches('.node')) return;
    e.preventDefault();
    stop();
    move(Number(e.target.dataset.vertex), ...key);
  };

  $('export').onclick = () => {
    stop();
    $('download').returnValue = '';
    $('download').showModal();
  };
  $('download').onclose = () => {
    const type = $('download').returnValue;
    if (!type || type === 'cancel') return;
    let data = type === 'json' ? asJSON() : listed;
    if (type === 'svg') {
      const original = proof ? svg : $('editor').querySelector('svg');
      const copy = original.cloneNode(true);
      copy.setAttribute('width', original.clientWidth);
      copy.setAttribute('height', original.clientHeight);
      const elements = original.querySelectorAll('path,line,text,circle');
      copy.querySelectorAll('path,line,text,circle').forEach((el, i) => {
        const style = getComputedStyle(elements[i]);
        for (const key of ['stroke', 'stroke-width', 'fill', 'font-family', 'font-weight', 'vector-effect']) {
          el.setAttribute(key, style.getPropertyValue(key));
        }
      });
      copy.querySelectorAll('.pick,.ed-hit,.ed-preview').forEach(el => el.remove());
      data = new XMLSerializer().serializeToString(copy);
    }
    const link = document.createElement('a');
    link.download = 'graph.' + type;
    link.href = URL.createObjectURL(new Blob([data], { type: type === 'svg' ? 'image/svg+xml' : 'text/plain' }));
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  };
  new ResizeObserver(() => {
    if (drawing && svg.clientWidth) { drawing.resize(); paint(); }
  }).observe(svg);
  edit(empty());
})();
