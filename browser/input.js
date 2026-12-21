(function () {
  'use strict';

  globalThis.parseGraph = function (text) {
    const fail = message => { throw new Error(message); };
    if (typeof text !== 'string' || !text.trim()) fail('The graph file is empty.');
    text = text.replace(/^\uFEFF/, '').trim();
    if (!text) fail('The graph file is empty.');

    const labels = [], edges = [], ids = new Map(), seen = new Set();
    let points;
    function node(id) {
      if ((typeof id !== 'string' && typeof id !== 'number') || String(id) === '') fail('Invalid vertex ID.');
      const key = String(id);
      if (!ids.has(key)) {
        ids.set(key, labels.length);
        labels.push(key);
      }
      return ids.get(key);
    }
    function edge(a, b) {
      const u = node(a), v = node(b);
      if (u === v) return;
      const key = u < v ? u + ',' + v : v + ',' + u;
      if (!seen.has(key)) {
        seen.add(key);
        edges.push([u, v]);
      }
    }

    if (text.startsWith('{') || text.startsWith('[')) {
      let data;
      try { data = JSON.parse(text); } catch { fail('Invalid JSON.'); }
      const links = data && (data.links ?? data.edges);
      if (!Array.isArray(data?.nodes) || !Array.isArray(links)) fail('JSON requires nodes and links or edges arrays.');
      for (const n of data.nodes) node(n && typeof n === 'object' ? n.id : n);
      if (data.nodes.length === labels.length && data.nodes.every(n =>
        Number.isFinite(n?.x) && Number.isFinite(n?.y))) {
        points = data.nodes.map(n => [n.x, n.y]);
      }
      for (const e of links) {
        if (!e || e.source == null || e.target == null) fail('Each JSON edge needs source and target.');
        if (!ids.has(String(e.source)) || !ids.has(String(e.target))) fail('JSON edge references an unknown vertex.');
        edge(e.source, e.target);
      }
    } else if (text.startsWith('<')) {
      if (typeof DOMParser === 'undefined') fail('XML parsing requires a browser.');
      const doc = new DOMParser().parseFromString(text, 'application/xml');
      if (doc.querySelector('parsererror')) fail('Invalid XML.');
      const root = doc.documentElement.localName.toLowerCase();
      if (root !== 'graphml' && root !== 'gexf') fail('Unsupported XML graph format.');
      const elements = name => Array.from(doc.getElementsByTagNameNS('*', name));
      for (const n of elements('node')) node(n.getAttribute('id'));
      for (const e of elements('edge')) edge(e.getAttribute('source'), e.getAttribute('target'));
    } else if (text.startsWith('%%MatrixMarket')) {
      const lines = text.split(/\r?\n/).map(s => s.trim()).filter(Boolean);
      const header = lines.shift().split(/\s+/);
      if (header.length !== 5 || header[1] !== 'matrix' || header[2] !== 'coordinate' ||
          !['real', 'integer', 'pattern'].includes(header[3]) ||
          !['general', 'symmetric'].includes(header[4])) fail('Unsupported Matrix Market format.');
      const rows = lines.filter(s => !s.startsWith('%'));
      const dims = (rows.shift() || '').split(/\s+/).map(Number);
      const [n, m, count] = dims;
      if (dims.length !== 3 || !dims.every(Number.isSafeInteger) || n < 1 || n !== m || count !== rows.length) fail('Invalid Matrix Market dimensions.');
      for (let i = 1; i <= n; i++) node(i);
      for (const row of rows) {
        const parts = row.split(/\s+/), [u, v] = parts.map(Number);
        if (parts.length !== (header[3] === 'pattern' ? 2 : 3) || !Number.isInteger(u) || !Number.isInteger(v) || u < 1 || v < 1 || u > n || v > n || (parts.length === 3 && !Number.isFinite(Number(parts[2])))) fail('Invalid Matrix Market entry.');
        if (parts.length === 2 || Number(parts[2]) !== 0) edge(u, v);
      }
    } else if (/^\*Vertices\s/i.test(text)) {
      const lines = text.split(/\r?\n/).map(s => s.trim()).filter(Boolean);
      const match = /^\*Vertices\s+(\d+)$/i.exec(lines.shift());
      if (!match) fail('Invalid Pajek vertices header.');
      const n = Number(match[1]);
      for (let i = 1; i <= n; i++) node(i);
      for (let i = 0; i < n; i++) {
        const vertex = /^(\d+)(?:\s+.*)?$/.exec(lines.shift() || '');
        if (!vertex || Number(vertex[1]) !== i + 1) fail('Invalid Pajek vertex.');
      }
      if (!/^\*(Edges|Arcs)$/i.test(lines.shift() || '')) fail('Expected Pajek edges or arcs.');
      for (const line of lines) {
        const parts = line.split(/\s+/);
        if (parts.length < 2 || !ids.has(parts[0]) || !ids.has(parts[1])) fail('Invalid Pajek edge.');
        edge(parts[0], parts[1]);
      }
    } else if (/^graph\s*\[/i.test(text)) {
      // Read nested GML key/value blocks, retaining only graph structure.
      const tokens = text.match(/#[^\n]*|"(?:\\.|[^"\\])*"|\[|\]|[^\s\[\]"]+/g) || [];
      let pos = 0;
      function block() {
        const pairs = [];
        while (pos < tokens.length && tokens[pos] !== ']') {
          const key = tokens[pos++];
          if (key.startsWith('#')) continue;
          if (pos >= tokens.length || key === '[') fail('Invalid GML.');
          let value = tokens[pos++];
          if (value === '[') value = block();
          pairs.push([key, value]);
        }
        if (tokens[pos++] !== ']') fail('Invalid GML block.');
        return pairs;
      }
      if (tokens[pos++] !== 'graph' || tokens[pos++] !== '[') fail('Invalid GML.');
      const graph = block();
      if (pos !== tokens.length) fail('Invalid GML trailing data.');
      for (const [key, value] of graph) if (key === 'node') {
        if (!Array.isArray(value)) fail('Invalid GML node.');
        node(value.find(p => p[0] === 'id')?.[1]);
      }
      for (const [key, value] of graph) if (key === 'edge') {
        if (!Array.isArray(value)) fail('Invalid GML edge.');
        edge(value.find(p => p[0] === 'source')?.[1], value.find(p => p[0] === 'target')?.[1]);
      }
    } else {
      if (/^(?:strict\s+)?(?:di)?graph\b/i.test(text)) fail('DOT graphs are not supported.');
      const lines = text.split(/\r?\n/).map(s => s.replace(/#.*/, '').trim()).filter(Boolean);
      if (!lines.length) fail('The graph file is empty.');
      const rows = lines.map(s => s.split(/\s+/));
      const n = rows.length;
      const matrix = n >= 3 && rows.every(row => row.length === n && row.every(v => v === '0' || v === '1'));
      if (matrix) {
        for (let i = 0; i < n; i++) node(i);
        for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
          if (rows[i][j] !== rows[j][i]) fail('Adjacency matrix must be symmetric.');
          if (i < j && rows[i][j] === '1') edge(i, j);
        }
      } else {
        for (const row of rows) {
          if (row.length === 2 && row[0] === '@vertex') {
            node(row[1]);
            continue;
          }
          if (row.length !== 2 || row.some(v => !/^[\p{L}\p{N}_.+-]+$/u.test(v))) fail('Expected two vertex IDs per line or a square binary adjacency matrix.');
          edge(row[0], row[1]);
        }
      }
    }
    if (!labels.length) fail('The graph contains no vertices.');
    return points ? { labels, edges, points } : { labels, edges };
  };
})();
