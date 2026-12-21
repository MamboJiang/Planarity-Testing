// Fixed coordinates make the examples repeatable in a classroom. All
// classifications, paths and planar layouts are computed from the edges.
globalThis.examples = (() => {
  const letters = Array.from('ABCDEFGHIJKLMN');
  const k33 = [0, 1, 2].flatMap(a => [3, 4, 5].map(b => [a, b]));
  const k5 = [0, 1, 2, 3].flatMap(a => [1, 2, 3, 4].filter(b => b > a).map(b => [a, b]));
  const ring = n => Array.from({ length: n }, (_, i) => [i, (i + 1) % n]);
  const numbers = n => Array.from({ length: n }, (_, i) => String(i + 1));
  return {
    'Hidden K₃,₃': {
      labels: letters,
      edges: [[0, 6], [6, 7], [7, 5], [0, 3], [0, 4], [1, 3], [1, 4], [1, 5],
        [2, 4], [2, 5], [2, 8], [8, 3], [9, 0], [9, 10], [10, 4], [2, 11], [3, 12], [12, 13], [13, 8]],
      points: [[244, 100], [596, 228], [259, 421], [499, 55], [140, 250], [475, 350],
        [355, 166], [415, 292], [783, 403], [70, 119], [44, 323], [141, 456], [681, 76], [796, 177]],
    },
    'Cycle · C₁₀': { labels: numbers(10), edges: ring(10) },
    'Crossed drawing · K₄': {
      labels: letters.slice(0, 4), edges: k5.filter(e => e[1] < 4),
      points: [[0, 0], [4, 0], [4, 3], [0, 3]],
    },
    'Grid · 4 × 6': {
      labels: numbers(24),
      edges: numbers(24).flatMap((_, i) => [
        ...(i % 6 < 5 ? [[i, i + 1]] : []), ...(i < 18 ? [[i, i + 6]] : []),
      ]),
    },
    'Wheel · W₉': { labels: numbers(9), edges: [...ring(8), ...numbers(8).map((_, i) => [8, i])] },
    'Complete · K₅': { labels: letters.slice(0, 5), edges: k5 },
    'Bipartite · K₃,₃': { labels: letters.slice(0, 6), edges: k33 },
    'Two obstructions': {
      labels: numbers(11),
      edges: [...k5, ...k33.map(([a, b]) => [a + 5, b + 5]), [3, 6]],
      points: [[2, 0], [0, 1.5], [0.8, 4], [3.2, 4], [4, 1.5],
        [6, 0], [6, 2], [6, 4], [10, 0], [10, 2], [10, 4]],
    },
  };
})();
