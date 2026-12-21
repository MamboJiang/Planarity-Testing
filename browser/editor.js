(function () {
  'use strict';
  const ns = 'http://www.w3.org/2000/svg';
  function element(tag, attrs, parent) {
    const el = document.createElementNS(ns, tag);
    for (const [key, value] of Object.entries(attrs)) el.setAttribute(key, value);
    if (parent) parent.appendChild(el);
    return el;
  }

  globalThis.createGraphEditor = function (graph, onChange) {
    const host = document.getElementById('editor');
    let labels = [...graph.labels], edges = graph.edges.map(e => [...e]), points = graph.points.map(p => [...p]);
    let tool = labels.length ? 'select' : 'node', selection = null, start = null, drag = null;
    let view = { x: 0, y: 0, k: 1 }, history = [];
    const events = new AbortController();
    const listen = (el, type, fn, options = {}) => el.addEventListener(type, fn, { ...options, signal: events.signal });
    host.innerHTML = `
      <div class="ed-toolbar" aria-label="Graph tools">
        <button type="button" data-tool="select">Select</button>
        <button type="button" data-tool="node">Vertex</button>
        <button type="button" data-tool="edge">Edge</button>
        <button type="button" data-tool="pan">Pan</button>
        <button type="button" data-action="delete">Delete</button>
        <button type="button" data-action="undo">Undo</button>
      </div>
      <div class="ed-stage">
        <svg class="ed-canvas" aria-label="Graph canvas. Tab selects vertices, arrows move them, Enter adds or connects." tabindex="0"></svg>
        <div class="ed-zoom"><button type="button" data-action="out" aria-label="Zoom out">−</button><button type="button" data-action="fit">Fit</button><button type="button" data-action="in" aria-label="Zoom in">+</button></div>
      </div>
      <div class="ed-status"><span class="ed-hint" aria-live="polite"></span><span class="ed-count"></span></div>`;
    const svg = host.querySelector('svg');
    let width = svg.clientWidth || 1000, height = svg.clientHeight || 600;
    const world = element('g', {}, svg);
    const edgeLayer = element('g', {}, world), nodeLayer = element('g', {}, world);
    const preview = element('line', { class: 'ed-preview', 'pointer-events': 'none' }, world);
    const button = action => host.querySelector('[data-action="' + action + '"]');
    const snapshot = () => ({ labels: [...labels], edges: edges.map(e => [...e]), points: points.map(p => [...p]) });
    const remember = () => history.push(snapshot());
    const changed = () => { render(); onChange(snapshot()); };
    function fit() {
      if (!points.length) view = { x: width / 2, y: height / 2, k: 1 };
      else {
        let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
        for (const [x, y] of points) {
          minX = Math.min(minX, x); maxX = Math.max(maxX, x);
          minY = Math.min(minY, y); maxY = Math.max(maxY, y);
        }
        const k = maxX > minX || maxY > minY
          ? Math.min(maxX > minX ? Math.max(1, width - 80) / (maxX - minX) : Infinity, maxY > minY ? Math.max(1, height - 80) / (maxY - minY) : Infinity) : 1;
        view = { k, x: width / 2 - k * (minX + maxX) / 2, y: height / 2 - k * (minY + maxY) / 2 };
      }
      render();
    }
    function render() {
      const size = 1 / (view.k * (svg.getScreenCTM()?.a || 1));
      world.setAttribute('transform', 'translate(' + view.x + ' ' + view.y + ') scale(' + view.k + ')');
      edgeLayer.replaceChildren(); nodeLayer.replaceChildren();
      edges.forEach(([u, v], i) => {
        const attrs = { x1: points[u][0], y1: points[u][1], x2: points[v][0], y2: points[v][1] };
        const g = element('g', { 'data-edge': i }, edgeLayer);
        element('line', { ...attrs, class: 'ed-edge' + (selection?.type === 'edge' && selection.i === i ? ' is-selected' : '') }, g);
        element('line', { ...attrs, class: 'ed-hit' }, g);
      });
      points.forEach(([x, y], i) => {
        const g = element('g', { transform: 'translate(' + x + ' ' + y + ')', 'data-node': i }, nodeLayer);
        element('circle', { r: Math.max(13, labels[i].length * 3.6 + 4) * size,
          class: 'ed-node' + ((selection?.type === 'node' && selection.i === i) || start === i ? ' is-selected' : '') }, g);
        const t = element('text', { 'text-anchor': 'middle', 'dominant-baseline': 'central', 'font-size': 12 * size }, g);
        t.textContent = labels[i];
      });
      preview.style.display = start === null ? 'none' : '';
      if (start !== null) {
        const [x, y] = points[start];
        for (const [key, value] of Object.entries({ x1: x, y1: y, x2: x, y2: y })) preview.setAttribute(key, value);
      }
      host.querySelectorAll('button[data-tool]').forEach(b => {
        b.classList.toggle('is-active', b.dataset.tool === tool);
        b.setAttribute('aria-pressed', String(b.dataset.tool === tool));
      });
      svg.dataset.tool = tool;
      host.querySelector('.ed-count').textContent = labels.length + (labels.length === 1 ? ' vertex · ' : ' vertices · ') + edges.length + (edges.length === 1 ? ' edge' : ' edges');
      host.querySelector('.ed-hint').textContent = ({ select: 'Select or drag a vertex.', node: 'Click to add a vertex.', edge: start === null ? 'Choose the first vertex.' : 'Choose the second vertex.', pan: 'Drag to move the canvas.' })[tool];
      button('undo').disabled = !history.length;
      button('delete').disabled = !selection;
    }
    function screen(e) {
      const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(svg.getScreenCTM().inverse());
      return [p.x, p.y];
    }
    const unproject = ([x, y]) => [(x - view.x) / view.k, (y - view.y) / view.k];
    function zoom(factor, [x, y] = [width / 2, height / 2]) {
      const k = Math.max(1e-12, Math.min(1e12, view.k * factor));
      view = { k, x: x - (x - view.x) * k / view.k, y: y - (y - view.y) * k / view.k };
      render();
    }
    function remove() {
      if (!selection) return;
      remember();
      if (selection.type === 'edge') edges.splice(selection.i, 1);
      else {
        const i = selection.i;
        labels.splice(i, 1); points.splice(i, 1);
        edges = edges.filter(([u, v]) => u !== i && v !== i).map(([u, v]) => [u > i ? u - 1 : u, v > i ? v - 1 : v]);
      }
      selection = start = null; changed();
    }
    function undo() {
      if (!history.length) return;
      ({ labels, edges, points } = history.pop());
      selection = start = null; changed();
    }
    function add(p) {
      remember();
      let id = 1;
      while (labels.includes(String(id))) id++;
      labels.push(String(id)); points.push(p); changed();
    }
    function connect(i) {
      if (start === null) start = i;
      else {
        if (start !== i && !edges.some(([u, v]) => (u === start && v === i) || (u === i && v === start))) {
          remember(); edges.push([start, i]); start = null; changed(); return;
        }
        start = null;
      }
      render();
    }
    listen(svg, 'pointerdown', e => {
      if (e.button !== 0 && e.button !== 1) return;
      e.preventDefault(); svg.focus({ preventScroll: true });
      const p = screen(e), wp = unproject(p);
      const n = e.target.closest('[data-node]'), edge = e.target.closest('[data-edge]');
      if (tool === 'pan' || e.button === 1 || e.shiftKey) drag = { type: 'pan', p, view: { ...view } };
      else if (tool === 'select') {
        selection = n ? { type: 'node', i: +n.dataset.node } : edge ? { type: 'edge', i: +edge.dataset.edge } : null;
        if (n) drag = { type: 'node', i: +n.dataset.node, p: wp, original: [...points[+n.dataset.node]], moved: false };
      } else if (tool === 'node' && !n && !edge) { add(wp); return; }
      else if (tool === 'edge' && n) { connect(+n.dataset.node); return; }
      if (drag) svg.setPointerCapture(e.pointerId);
      render();
    });
    listen(svg, 'pointermove', e => {
      const p = screen(e), cursor = unproject(p);
      if (drag?.type === 'pan') {
        view.x = drag.view.x + p[0] - drag.p[0]; view.y = drag.view.y + p[1] - drag.p[1]; render();
      } else if (drag?.type === 'node') {
        const dx = cursor[0] - drag.p[0], dy = cursor[1] - drag.p[1];
        if (!drag.moved && (dx || dy)) { remember(); drag.moved = true; }
        points[drag.i] = [drag.original[0] + dx, drag.original[1] + dy]; render();
      } else if (start !== null) {
        preview.setAttribute('x2', cursor[0]); preview.setAttribute('y2', cursor[1]);
      }
    });
    function endDrag() {
      if (drag?.type === 'node' && drag.moved) onChange(snapshot());
      drag = null;
    }
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) listen(svg, type, endDrag);
    listen(svg, 'wheel', e => { e.preventDefault(); zoom(Math.exp(-e.deltaY * 0.0015), screen(e)); }, { passive: false });
    listen(host, 'click', e => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.dataset.tool) { tool = b.dataset.tool; selection = start = null; render(); return; }
      switch (b.dataset.action) {
        case 'undo': undo(); break;
        case 'delete': remove(); break;
        case 'fit': fit(); break;
        case 'in': zoom(1.25); break;
        case 'out': zoom(0.8); break;
      }
    });
    listen(host, 'keydown', e => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); undo(); return; }
      if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); remove(); return; }
      if (e.key === 'Escape' && start !== null) { start = null; render(); return; }
      if (e.target !== svg) return;
      if (e.key === 'Tab' && labels.length) {
        const i = selection?.type === 'node' ? selection.i : (e.shiftKey ? labels.length : -1);
        const next = i + (e.shiftKey ? -1 : 1);
        if (next >= 0 && next < labels.length) { e.preventDefault(); selection = { type: 'node', i: next }; render(); }
      } else if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) {
        e.preventDefault();
        if (!labels.length) return;
        if (selection?.type !== 'node') { selection = { type: 'node', i: 0 }; render(); return; }
        remember();
        const p = points[selection.i], step = (e.shiftKey ? 30 : 6) / view.k;
        if (e.key === 'ArrowLeft') p[0] -= step;
        if (e.key === 'ArrowRight') p[0] += step;
        if (e.key === 'ArrowUp') p[1] -= step;
        if (e.key === 'ArrowDown') p[1] += step;
        changed();
      } else if (e.key === 'Enter') {
        e.preventDefault();
        if (tool === 'node') add(unproject([width / 2, height / 2]));
        else if (tool === 'edge' && selection?.type === 'node') connect(selection.i);
      }
    });
    fit();
    const resize = new ResizeObserver(() => {
      if (!svg.clientWidth || !svg.clientHeight) return;
      view.x += (svg.clientWidth - width) / 2;
      view.y += (svg.clientHeight - height) / 2;
      width = svg.clientWidth; height = svg.clientHeight; render();
    });
    resize.observe(svg);
    function screenPoints() {
      const matrix = world.getScreenCTM();
      return points.map(([x, y]) => {
        const p = new DOMPoint(x, y).matrixTransform(matrix);
        return [p.x, p.y];
      });
    }
    return { snapshot, screenPoints, fit, undo, destroy() { events.abort(); resize.disconnect(); host.replaceChildren(); } };
  };
})();
