# Planarity Inspector in the browser

**Open [browser/index.html](browser/index.html) from a local checkout.** The app runs in the browser from a file URL, including with networking turned off. There is no server, package installation, build step or runtime library. For a portable copy, move the entire `browser/` folder or create one HTML file with the optional command below.

This branch keeps the original hackathon files in `Frontend/` and `Backend/` for comparison. The browser app does not load either directory. The [original snapshot at 9cafbf2](https://github.com/MamboJiang/Planarity-Testing/tree/9cafbf213fd4df8a4d3920d1203d1d61d95d90c1) includes the old setup instructions and screenshots.

## Three short demonstrations

1. **Find the obstruction.** In **Hidden K₃,₃**, follow A–G–H–F. Choose **Conflict only** to keep 12 of the 19 edges, then **Simplified** to see how those three edges become A–F. Select a path in either diagram. Each connection keeps its actual input vertex and edge IDs.
2. **Change one edge.** Choose **Test without A–G** and inspect the new drawing. Undo and try **Two obstructions**. Removing an edge from the first obstruction still leaves the other one. The tool reruns the test on the whole edited graph.
3. **Compare drawings of one graph.** Select **Cycle · C₁₀**. The first layout follows the cycle around a regular decagon. Choose **Compare with triangulation**. The same ten edges now have very different lengths. In **Crossed drawing · K₄**, switching between the input and planar drawings changes the crossing count without changing planarity.

Click a vertex and use the arrow keys, or drag it to move it. Use the zoom buttons and drag the background to pan. The reset button restores a layout. The download button saves the visible drawing as SVG.

## Why the answer is checkable

- **Test.** [planarity.js](browser/planarity.js) uses the Left–Right algorithm to produce a cyclic neighbor order for a planar graph or reject it. It only uses the graph's connectivity. The sort-based implementation takes up to O(n + m log m) time for n vertices and m edges.
- **Non-planar graphs.** [proof.js](browser/proof.js) drops edges that leave the graph non-planar. It follows degree-two chains in the remaining subgraph and checks the full set of endpoint pairs against K₅ or K₃,₃. This gives one edge-minimal obstruction. Others may exist. Its paths have disjoint interiors, so a crossing-free drawing would also give one for the reduced graph. K₅ has ten edges, exceeding the planar bound 3n − 6 = 9. K₃,₃ has nine, exceeding the bipartite planar bound 2n − 4 = 8. See [ETH Zürich’s notes on Kuratowski’s theorem](https://ti.inf.ethz.ch/ew/lehre/GA08/lec-kuratowski.pdf).
- **Planar graphs.** [drawing.js](browser/drawing.js) places cycles, paths and recognized rectangular grids directly. [balanced.js](browser/balanced.js) tries tree levels or a convex outer face with interior vertices at their neighbors’ averages on components of up to 128 vertices. It checks geometry and spacing before accepting a layout. The general fallback triangulates a temporary copy and uses a canonical ordering. Small fallback components (up to 64 vertices) also get a spacing pass. All views draw only the original edges, except the explicitly simplified obstruction.
- **Display.** [graph.js](browser/graph.js) renders local SVG. Non-planar files without coordinates use a deterministic starting layout. The positions of crossings can change with a drag. Neither those positions nor the displayed count prove that crossings are unavoidable. The counter measures pairs of intersecting straight segments in the current planar example and pauses above 700 vertices or edges.

The Left–Right test and canonical drawing code adapt NetworkX algorithms in JavaScript. The [BSD notice and source links](browser/NOTICE-planarity.txt) are included in both distributions.

## Input and limits

Use **Edit graph** for a text editor, or **Import graph** for a local file. Try the repository's [test files](test_files/). The file contents determine the answer. Parse errors leave the last valid graph visible.

- For an edge list, put two IDs on each line. Use letters, numbers, underscores, dots, plus or minus signs. A `#` starts a comment.
- Node-link JSON accepts `nodes` and either `links` or `edges` with `source` and `target`. This preserves isolated vertices.
- Symmetric binary matrices of size three and above, GraphML and GEXF are supported. Simple GML, coordinate Matrix Market and Pajek inputs matching the fixtures are also recognized. This is a subset of those formats. DOT is unsupported.
- The model is simple and undirected. Parallel edges merge, self-loops disappear and direction is ignored.

This demonstration targets classroom examples. On non-planar inputs the deletion pass can run the test once per edge on the browser's main thread. Large inputs can take time and dense drawings can have overlapping labels. **Conflict only** fits the obstruction to the canvas. The app does not attempt to minimize crossing counts.

## Optional developer commands

From the repository root with Node.js 20 or newer, run the tests and package the app for sharing. Both commands use only built-in Node modules.

```sh
node --test tests/*.test.js
node scripts/standalone.mjs
```

The second command writes `Planarity-Inspector.html` at the repository root. This single file includes the code, styles, examples and license notice. No runtime is needed beyond a modern browser.
