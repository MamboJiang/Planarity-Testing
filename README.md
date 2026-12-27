# Planarity Inspector in the browser

**Unzip the project and open [browser/index.html](browser/index.html).** The editor, planarity test, certificate search, drawing and animation run locally, even offline. No server, Python, Node.js or package installation is needed to use the app.

**Quick check.** Drop [k33_non_planar.txt](test_files/k33_non_planar.txt) onto the page. You should see six vertices, nine red edges and a K₃,₃ verdict. Select one edge and test the graph without it. The result should become planar. Choose **Undo removal** to restore the graph.

## Where to make changes

Edit the files in `browser/` and reload `browser/index.html`. Export work you want to keep before reloading. The optional single-file HTML is a generated copy and needs to be rebuilt after edits.

| Area | Source files in `browser/` |
| --- | --- |
| Interface, import and editing | `index.html`, `style.css`, `app.js`, `input.js`, `editor.js`, `editor.css` |
| Planarity decision and certificate | `planarity.js`, `proof.js` |
| Planar layouts | `drawing.js`, `balanced.js` |
| Non-planar layout, SVG drawing and playback | `obstruction.js`, `graph.js`, `motion.js` |

Keep the original vertex and edge IDs when changing the drawing. The editor, red paths and playback use those IDs to refer to the same input. See [the layout study](docs/layout-research.md) for examples and the [developer commands](#optional-developer-commands) for tests.

The [original hackathon snapshot](https://github.com/MamboJiang/Planarity-Testing/tree/9cafbf213fd4df8a4d3920d1203d1d61d95d90c1) preserves the previous server and client for comparison. This version has no HTTP API or mock response fallback.

## Draw or load your own graph

The inspector starts empty. Drop a file, choose **Browse files** or paste graph data to run the test immediately. Choose **Open graph editor** to draw first. Everything runs locally.

1. Choose **Vertex** and click to add vertices. Choose **Edge** and click two endpoints. Use **Select** to drag a vertex or select an item for deletion. **Edge list** opens an optional text editor. Valid changes update the drawing as you type. In the editor, **Import** opens a file for editing.
2. **Analyze** animates the whole graph. **Replay** lets you watch at a slower pace for non-planar graphs. Pause, step backward or forward, drag the slider, or use **Reset** to return to the input. Click the verdict for a short explanation. With reduced motion enabled, automatic transitions go straight to the result. Explicit playback is still available.
3. For a non-planar graph, look for a red pentagon with its diagonals (K₅) or two groups of three joined by nine paths (K₃,₃). A small red ring is an original vertex along a path. Edges outside the obstruction stay visible in gray. Hover over a vertex or use Tab to highlight its gray connections. Select an edge to inspect its path or test the entire graph without it. **Undo removal** restores the edge.
4. For a planar graph, **Layout** shows the drawing chosen for your graph. A cycle becomes a regular polygon and a grid keeps its rows and columns. Choose **Force-directed** to try the original project's physics interaction. Drag one vertex and watch its neighbors follow. The spring simulation limits movement near edges on graphs of up to 128 vertices. Dragging a vertex directly can still introduce crossings. Choose the first layout again for a crossing-free drawing. **Triangulation** is available for comparison when applicable.
5. **Edit graph** returns to the drawing tools. **Export** saves the input as JSON with positions, an edge list for compatible vertex names, or the visible drawing as SVG.

To check the behavior, import [complex_multi_conflict.txt](test_files/complex_multi_conflict.txt) and run the animation. All 11 vertices and 20 edges should remain visible. Removing one red edge reveals another obstruction.

**Why K₃,₃ here?** Try [stress test.txt](test_files/stress%20test.txt) and [the same edges in a different order](docs/stress-k5-first.txt). Click the verdict in each run. The search tries to remove later edges first. The first 20 edges of the original already contain K₃,₃. In the reordered copy the first ten form K₅. Either one proves non-planarity.

[Read the algorithm comparison and measurements](docs/layout-research.md) for the reasoning behind the certificate search, planar drawings and animation. It includes a comparison of the 100-vertex example in the same 808 × 859 window.

## Why the answer is checkable

- **Test.** [planarity.js](browser/planarity.js) uses the Left–Right algorithm to produce a cyclic neighbor order for a planar graph or reject it. It only uses the graph's connectivity. The sort-based implementation takes up to O(n + m log m) time for n vertices and m edges.
- **Non-planar graphs.** [proof.js](browser/proof.js) drops edges that leave the graph non-planar. It follows degree-two chains in the remaining subgraph and checks the full set of endpoint pairs against K₅ or K₃,₃. This gives one edge-minimal obstruction. Others may exist. Its paths have disjoint interiors, so a crossing-free drawing would also give one for the reduced graph. K₅ has ten edges, exceeding the planar bound 3n − 6 = 9. K₃,₃ has nine, exceeding the bipartite planar bound 2n − 4 = 8. See [ETH Zürich’s notes on Kuratowski’s theorem](https://ti.inf.ethz.ch/ew/lehre/GA08/lec-kuratowski.pdf).
- **Planar graphs.** [drawing.js](browser/drawing.js) places cycles, paths and recognized rectangular grids directly. [balanced.js](browser/balanced.js) tries tree levels or places the outer boundary on a circle and averages interior vertices on components of up to 128 vertices. It places attached branches separately and checks geometry and spacing before accepting a layout. The general fallback triangulates a temporary copy and uses a canonical ordering. Small fallback components (up to 64 vertices) also get a spacing pass. All views draw only the original edges.
- **Motion.** [motion.js](browser/motion.js) uses damped springs to settle a planar graph into its chosen shape. Force-directed mode uses only the input edges, vertex repulsion and centering. For a non-planar graph, the certificate lights up in the input drawing, then the remaining vertices settle into groups based on their connections. Each red edge then moves its endpoints into the K₅ or K₃,₃ drawing. An endpoint that has already arrived stays in place. The same positions play in reverse when you step back.
- **Display.** [obstruction.js](browser/obstruction.js) places the red pattern near its original vertices and the neighbors that connect to it. It spaces intermediate vertices along their original paths. Springs and small local moves keep connected vertices close while reducing crossings. Gray edges can curve around labels and red paths. [graph.js](browser/graph.js) fits the whole drawing and keeps the same SVG nodes and edge endpoints throughout playback. Files without coordinates use a deterministic starting layout. Dragging vertices can change the number of visible crossings. That count alone cannot prove non-planarity. The counter measures pairs of intersecting straight segments in the current planar example and pauses above 700 vertices or edges.

The Left–Right test and canonical drawing code adapt NetworkX algorithms in JavaScript. The [BSD notice and source links](browser/NOTICE-planarity.txt) are included in both distributions.

## Input and limits

Use the edge list for text input or **Import** for a local file. Try the repository's [test files](test_files/). The file contents determine the answer. Parse errors leave the last valid graph visible.

- For an edge list, put two IDs on each line. Use letters, numbers, underscores, dots, plus or minus signs. A `#` starts a comment. A line containing `@vertex` followed by an ID adds an isolated vertex.
- Node-link JSON accepts `nodes` and either `links` or `edges` with `source` and `target`. This preserves isolated vertices.
- Symmetric binary matrices of size three and above, GraphML and GEXF are supported. Simple GML, coordinate Matrix Market and Pajek inputs matching the fixtures are also recognized. This is a subset of those formats. DOT is unsupported.
- The model is simple and undirected. Parallel edges merge, self-loops disappear and direction is ignored.

This demonstration targets classroom examples. The browser tests groups of edges together to reduce work on non-planar inputs. In the worst case the number of tests is linear in the number of candidate edges. The tests run on the browser’s main thread. Large inputs can take time and dense drawings can have overlapping labels. The layout can reduce crossings without guaranteeing a minimum.

## Optional developer commands

From the repository root with Node.js 20 or newer, run the tests and package the app for sharing. Both commands use only built-in Node modules.

```sh
node --test tests/*.test.js
node scripts/standalone.mjs
```

The second command writes `Planarity-Inspector.html` at the repository root. This single file includes the code, styles and license notice. No runtime is needed beyond a modern browser.
