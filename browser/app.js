(() => {
  const $ = id => document.getElementById(id);
  const svg = $('graph');
  const source = $('source');
  const history = [];
  let graph, editor, proof, drawing, steps, selected, current, total, animation, originalScreen;
  let listed = '', dirty = false, comparing = false;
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
    const mix = (1 - Math.cos(Math.PI * Math.min(current, 1))) / 2;
    drawing.frame(mix, current - 1, selected);
    $('progress').value = current;
    $('prev').disabled = current === 0;
    $('jump').hidden = current === total;
    $('jump').textContent = proof.planar ? 'Redraw' : 'Show ' + proof.type;
    $('next').disabled = current === total;
    $('counter').textContent = 'Step ' + Math.ceil(current) + ' / ' + total;
    if (proof.planar) {
      $('stage').textContent = (current === 0 ? 'Input' : current === 1 ? 'Planar drawing' : 'Redrawing') + ' · ' + countCrossings();
    } else {
      const edge = steps[Math.ceil(current) - 2];
      $('stage').textContent = current === 0 ? 'Input drawing' : current < 1 ? 'Moving the vertices' :
        current === 1 ? 'Branch vertices in position' : current === total
          ? proof.type + ' · ' + steps.length + ' original edges in red'
          : 'Tracing ' + edge.map(v => graph.labels[v]).join(' – ');
    }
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
    comparing = false;
    $('compare').hidden = !planar || !proof.layouts.some(mode => ['cycle', 'grid', 'balanced'].includes(mode)) || graph.labels.length < 4;
    $('compare').textContent = 'Compare with triangulation';
    $('reason').hidden = false;
    if (planar) {
      const layout = proof.layouts.length === 1 ? proof.layouts[0] : 'mixed';
      $('proof-title').textContent = 'Planar drawing';
      $('reason').textContent = ({
        cycle: 'The vertices follow the cycle in order around a regular polygon. No triangulation is needed.',
        path: 'The path is laid out in order from one endpoint to the other.',
        grid: 'The vertices follow the rows and columns of the grid.',
        mixed: 'Connected components are drawn separately.',
        isolate: 'The vertex has no incident edges.',
        balanced: 'The layout spaces vertices according to the shape of the graph.',
        canonical: 'Temporary diagonals guide the layout. The drawing keeps only the input edges.',
      })[layout];
      $('summary').textContent = 'Moving a vertex can change the crossings in the drawing without changing planarity.';
    } else {
      $('proof-title').textContent = type + (proof.witness.length > proof.paths.length ? ' subdivision' : ' subgraph');
      $('reason').textContent = proof.witness.length + ' of ' + graph.edges.length + ' edges form ' + proof.paths.length +
        ' paths. Small red rings mark intermediate vertices. The paths only meet at their ends.';
      $('summary').textContent = proof.right.length
        ? 'Each of three vertices connects to all three opposite vertices. K₃,₃ has 9 edges, exceeding the planar bipartite limit of 8 for six vertices.'
        : 'Every pair of the five vertices is connected. K₅ has 10 edges, exceeding the simple planar limit of 9 for five vertices.';
    }
    steps = (proof.paths || []).flatMap(({ vertices }) => vertices.slice(1).map((v, i) => [vertices[i], v]));
    total = 1 + steps.length;
    current = 0;
    $('progress').max = total;
    const target = GraphView.scene(graph, proof, planar ? 'planar' : 'redraw');
    drawing = GraphView.mount(svg, graph, proof, target, inputScreen);
    paint();
  }

  function start() {
    if (!proof) analyze(editor.screenPoints());
    stop();
    selected = null;
    $('selection').hidden = true;
  }

  // Step 1 moves the entire drawing. The following steps trace one original
  // edge at a time, in order along the actual paths in the obstruction.
  function animate(end, direct = false) {
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const begin = current;
    const startTime = performance.now();
    const duration = 1100;
    $('play-label').textContent = 'Pause';
    $('play-icon').setAttribute('d', 'M5 4h5v16H5ZM14 4h5v16h-5Z');
    let last = startTime;
    function frame(time) {
      const direction = end > begin ? 1 : -1;
      const speed = current < 1 || (current === 1 && direction < 0) ? 1450 : 540;
      if (direct) {
        const progress = Math.min(1, (time - startTime) / duration);
        current = progress === 1 ? end : begin < 1 ? begin + (1 - begin) * progress : begin + (end - begin) * progress;
      }
      else current += direction * (time - last) / speed;
      if (reduced || direction * (current - end) >= 0) current = end;
      last = time;
      paint();
      if (current === end) stop();
      else animation = requestAnimationFrame(frame);
    }
    animation = requestAnimationFrame(frame);
  }

  $('compare').onclick = () => {
    start();
    comparing = !comparing;
    const target = GraphView.scene(graph, proof, comparing ? 'compare' : 'planar');
    const before = svg.getBoundingClientRect();
    const screen = drawing.coords.map(([x, y]) => [x + before.left, y + before.top]);
    drawing = GraphView.mount(svg, graph, proof, target, screen);
    current = 0;
    $('compare').textContent = comparing ? 'Return to planar layout' : 'Compare with triangulation';
    $('proof-title').textContent = comparing ? 'Triangulated layout' : 'Planar drawing';
    $('reason').hidden = comparing;
    $('summary').textContent = comparing
      ? 'Temporary diagonals guide vertex placement. The drawing keeps the original edges.'
      : 'Moving a vertex can change the crossings in the drawing without changing planarity.';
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
    if (proof.planar) analyze(originalScreen);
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
    analyze();
    animate(total, true);
  };
  $('undo').onclick = () => {
    graph = history.pop();
    updateSource();
    analyze();
    current = total;
    paint();
  };

  let drag;
  function move(v, dx, dy) {
    if (v === null) {
      drawing.camera.x += dx;
      drawing.camera.y += dy;
    } else {
      const offset = drawing.offsets[v], [x, y] = drawing.coords[v];
      offset[0] += (Math.max(16, Math.min(svg.clientWidth - 16, x + dx)) - x) / drawing.camera.zoom;
      offset[1] += (Math.max(16, Math.min(svg.clientHeight - 16, y + dy)) - y) / drawing.camera.zoom;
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
