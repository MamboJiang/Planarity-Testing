// Brandes's Left-Right planarity test, adapted from NetworkX 3.7 (BSD-3-Clause).
// See NOTICE-planarity.txt. All traversals use explicit stacks.
globalThis.Planarity = (() => {
  // Orient each edge once. A tree edge leads to a new vertex, and a back
  // edge returns to an ancestor. Lowpoints describe how high a subtree reaches.
  function orient(n, edges) {
    const incident = Array.from({ length: n }, () => []);
    for (const [u, v] of edges) {
      const edge = { from: -1, to: -1, side: 1, ref: null };
      incident[u].push([v, edge]);
      incident[v].push([u, edge]);
    }

    const depth = new Int32Array(n).fill(-1);
    const parent = new Array(n);
    const out = Array.from({ length: n }, () => []);
    const roots = [];
    const next = new Int32Array(n);

    function finish(edge) {
      // Break ties by whether a second return also reaches above the source.
      edge.order = 2 * edge.lowpoint + Number(edge.second < depth[edge.from]);
      const p = parent[edge.from];
      if (!p) return;
      if (edge.lowpoint < p.lowpoint) {
        p.second = Math.min(p.lowpoint, edge.second);
        p.lowpoint = edge.lowpoint;
      } else {
        p.second = Math.min(p.second, edge.lowpoint === p.lowpoint ? edge.second : edge.lowpoint);
      }
    }

    for (let root = 0; root < n; root++) {
      if (depth[root] !== -1 || !incident[root].length) continue;
      roots.push(root);
      depth[root] = 0;
      const stack = [root];
      while (stack.length) {
        const u = stack.at(-1);
        if (next[u] === incident[u].length) {
          stack.pop();
          if (parent[u]) finish(parent[u]);
          continue;
        }
        const [v, edge] = incident[u][next[u]++];
        if (edge.from !== -1) continue;
        edge.from = u;
        edge.to = v;
        edge.lowpoint = edge.second = depth[u];
        out[u].push(edge);
        if (depth[v] === -1) {
          parent[v] = edge;
          depth[v] = depth[u] + 1;
          stack.push(v);
        } else {
          edge.lowpoint = depth[v];
          finish(edge);
        }
      }
    }
    for (const row of out) row.sort((a, b) => a.order - b.order);
    return { depth, parent, out, roots };
  }

  // An interval links returns that must stay on the same side of the tree.
  // The two intervals of a pair must be on opposite sides, but can swap.
  function join(first, second) {
    if (!first) return second;
    first.low.ref = second.high;
    first.low = second.low;
    return first;
  }

  function merge(pairs, edge, parent) {
    let left = null;
    let right = null;
    while (pairs.length > edge.bottom) {
      const pair = pairs.pop();
      if (pair.left && pair.right) return false;
      const interval = pair.right || pair.left;
      if (interval.low.lowpoint > parent.lowpoint) {
        right = join(right, interval);
      } else {
        interval.low.ref = parent.returnEdge;
      }
    }

    // Earlier siblings that interlace with this subtree must use the other
    // side. If both sides interlace, there is no consistent assignment.
    while (pairs.length) {
      let { left: a, right: b } = pairs.at(-1);
      const overlapsA = a && a.high.lowpoint > edge.lowpoint;
      const overlapsB = b && b.high.lowpoint > edge.lowpoint;
      if (!overlapsA && !overlapsB) break;
      if (overlapsA && overlapsB) return false;
      pairs.pop();
      if (overlapsB) [a, b] = [b, a];
      if (b) right = join(right, b);
      left = join(left, a);
    }
    if (left || right) pairs.push({ left, right });
    return true;
  }

  function trim(interval, opposite, u) {
    if (!interval) return null;
    while (interval.high && interval.high.to === u) interval.high = interval.high.ref;
    if (interval.high) return interval;
    interval.low.ref = opposite?.low;
    interval.low.side = -1;
    return null;
  }

  // On returning to u, forget returns ending there. Keep references so that
  // the actual clockwise order can be recovered after all flips are known.
  function closeSubtree(pairs, edge, height) {
    while (pairs.length) {
      const pair = pairs.at(-1);
      const left = pair.left?.low.lowpoint ?? Infinity;
      const right = pair.right?.low.lowpoint ?? Infinity;
      if (Math.min(left, right) !== height) break;
      if (pair.left) pair.left.low.side = -1;
      pairs.pop();
    }
    const pair = pairs.at(-1);
    if (!pair) return;
    pair.left = trim(pair.left, pair.right, edge.from);
    pair.right = trim(pair.right, pair.left, edge.from);
    if (edge.lowpoint < height) {
      const a = pair.left?.high;
      const b = pair.right?.high;
      edge.ref = a && (!b || a.lowpoint > b.lowpoint) ? a : b;
    }
  }

  function partition({ depth, parent, out, roots }) {
    const pairs = [];
    const next = new Int32Array(out.length);
    for (const root of roots) {
      const stack = [root];
      while (stack.length) {
        const u = stack.at(-1);
        let edge;
        if (next[u] < out[u].length) {
          edge = out[u][next[u]++];
          edge.bottom = pairs.length;
          if (parent[edge.to] === edge) {
            stack.push(edge.to);
            continue;
          }
          edge.returnEdge = edge;
          pairs.push({ left: null, right: { low: edge, high: edge } });
        } else {
          stack.pop();
          edge = parent[u];
          if (!edge) continue;
          closeSubtree(pairs, edge, depth[edge.from]);
        }

        const v = edge.from;
        if (edge.lowpoint >= depth[v]) continue;
        if (edge === out[v][0]) parent[v].returnEdge = edge.returnEdge;
        else if (!merge(pairs, edge, parent[v])) return false;
      }
    }
    return true;
  }

  function clockwise({ parent, out, roots }) {
    // Resolve each chain of relative side assignments just once.
    const path = [];
    for (const row of out) {
      for (let edge of row) {
        while (edge.ref) {
          path.push(edge);
          edge = edge.ref;
        }
        while (path.length) {
          const child = path.pop();
          child.side *= edge.side;
          child.ref = null;
          edge = child;
        }
      }
      row.sort((a, b) => a.side * a.order - b.side * b.order);
    }

    // Collect incoming back edges beside the active tree edge at the ancestor.
    // The last one encountered belongs furthest out on each side.
    const next = new Int32Array(out.length);
    for (const root of roots) {
      const stack = [root];
      while (stack.length) {
        const u = stack.at(-1);
        if (next[u] === out[u].length) {
          stack.pop();
          continue;
        }
        const edge = out[u][next[u]++];
        const v = edge.to;
        if (parent[v] === edge) {
          stack.push(v);
        } else {
          const active = out[v][next[v] - 1];
          if (edge.side < 0) (active.left ??= []).push(u);
          else (active.right ??= []).push(u);
        }
      }
    }
    return out.map((row, u) => {
      const neighbors = parent[u] ? [parent[u].from] : [];
      for (const edge of row) {
        if (edge.left) for (const v of edge.left.reverse()) neighbors.push(v);
        neighbors.push(edge.to);
        if (edge.right) for (const v of edge.right.reverse()) neighbors.push(v);
      }
      return neighbors;
    });
  }

  // The caller supplies a simple undirected graph on 0..n-1.
  function analyze(n, edges, draw) {
    if (n > 2 && edges.length > 3 * n - 6) return null;
    const forest = orient(n, edges);
    if (!partition(forest)) return null;
    return draw ? clockwise(forest) : true;
  }

  return {
    test: (n, edges) => analyze(n, edges, false) !== null,
    embedding: (n, edges) => analyze(n, edges, true),
  };
})();
