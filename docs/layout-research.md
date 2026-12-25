# Showing why a graph is non-planar

**Recommendation.** Keep the Left–Right test for the offline inspector. On rejection, find one Kuratowski subdivision, verify its original paths and use the original connections to lay out the rest of the graph. For larger inputs where finding the certificate takes most of the time, benchmark direct Boyer–Myrvold extraction next.

A drawing of a square with crossed sides helps explain this choice. Moving two vertices can remove that crossing. A K₃,₃ subdivision, on the other hand, forces a crossing in every plane drawing. Students need to see which paths have that property and how they connect to the rest of their own graph.

## Why did the inspector pick K₃,₃ here?

[Stress test.txt](../test_files/stress%20test.txt) contains both patterns. Vertices 0 through 9 form a complete graph. [Kuratowski’s theorem](https://ti.inf.ethz.ch/ew/lehre/GA08/lec-kuratowski.pdf) says a subdivision of either K₅ or K₃,₃ suffices to prove non-planarity. The choice between them comes from the order in which the inspector tries to remove edges.

In this file the first 19 edges form a planar graph. Edge 20 joins 2 to 5 and completes the following nine connections.

| From | To 3 | To 4 | To 5 |
| --- | ---: | ---: | ---: |
| 0 | Line 3 | Line 4 | Line 5 |
| 1 | Line 11 | Line 12 | Line 13 |
| 2 | Line 18 | Line 19 | Line 20 |

The search tries to discard later edges first. Everything after line 20 can go because those nine connections already prove non-planarity. That includes edge 3–4 on line 25, which would have completed the K₅ on vertices 0 through 4. Pruning the remaining edges leaves exactly the nine above. Extra edges such as 0–1 stay in the original graph and appear in gray.

| [Original order](../test_files/stress%20test.txt) | [Same edges with the ten K₅ edges first](stress-k5-first.txt) |
| --- | --- |
| [![Nine red edges form K₃,₃](stress-placement.png)](stress-placement.png) | [![Ten red edges form K₅](stress-k5-first.png)](stress-k5-first.png) |

Drop each file into the inspector and click the verdict. Both show 100 vertices and 321 edges. In the second file the first ten edges already prove non-planarity, so the same procedure keeps K₅. The [regression test](../tests/proof.test.js) checks both outcomes.

**A possible classroom rule.** If the goal is to minimize how many vertices a student has to follow, compare several verified certificates by the number of intermediate vertices, then by the number of branch vertices. Here both have zero intermediate vertices and K₅ wins five to six. If the goal is to highlight as few edges as possible, K₃,₃ wins nine to ten. The current search stops with one certificate. It never ranks alternatives.

## What changed in the drawing

The red pattern can sit above, beside or within a group of gray vertices, depending on the input positions and connections. Compare the [previous 100-vertex layout](stress-network.png) with the original-order drawing above. For [complexonewithconflict.txt](../test_files/complexonewithconflict.txt), only one column connects to the gray vertices. The pattern settles to their right.

| 50 vertices · 6f5a807 | 50 vertices · current placement |
| --- | --- |
| [![Previous placement](connected-groups.png)](connected-groups.png) | [![The left column faces the gray connections](connected-placement.png)](connected-placement.png) |

Both runs used an 808 × 859 Chromium window with an 808 × 689 drawing area. All original edges and vertices remained visible.

| Measurement | 100 vertices · 6f5a807 | 100 · current | 50 vertices · 6f5a807 | 50 · current |
| --- | ---: | ---: | ---: | ---: |
| Pairs of crossing gray and red edges | 65 | 54 | 0 | 0 |
| Pairs of crossing gray edges | 1,920 | 1,892 | 119 | 100 |
| Mean gray edge length in CSS pixels | 162.6 | 157.2 | 115.0 | 83.3 |
| Closest pair of vertex centers in CSS pixels | 35.0 | 31.0 | 55.2 | 40.3 |

On the 100-vertex example, the number of gray edges overlapping unrelated vertex disks fell from 20 to 13, counting each edge–disk pair once. The closest vertices moved closer together. Busy hubs still have many crossings. Hover over vertex 25 or use Tab to focus it to see the gray edges incident to it.

**How to read the measurements.** Measure distances between SVG vertex centers and edge lengths with the SVG path length. Approximate each quadratic path by 64 equal arc-length segments. Count a pair of edges once if any two sampled segments cross properly, excluding shared endpoints. Count a gray edge and an unrelated vertex once if any sampled segment runs inside its disk. The approximation can miss tangencies or intersections at sample boundaries. These two examples guided the design. Results vary with graph structure and browser arithmetic. In WebKit, gray–red crossings on the stress graph stayed at 56, gray–gray crossings fell from 1,955 to 1,950 and average gray edge length rose from 160.3 to 168.8 pixels.

## 1. Find a certificate that can be checked

A planar result supplies a cyclic order of neighbors at each vertex. A non-planar result needs a different kind of evidence. The [NetworkX implementation](https://networkx.org/documentation/stable/_modules/networkx/algorithms/planarity.html#get_counterexample) illustrates the decision-test and deletion approach. The inspector uses its own browser implementation of the [Left–Right test](../browser/planarity.js), with comparison sorting. One pass takes up to O(n + m log m) time for n vertices and m edges.

The new [extraction code](../browser/proof.js) uses two shortcuts on a rejected simple graph.

1. Keep at most the first 3n − 5 edges. That many distinct edges already violate the simple planar bound of 3n − 6. The same reduction appears in [Boyer and Myrvold, p. 242](https://jgaa.info/index.php/jgaa/article/download/paper91/2868/2675#page=2).
2. Try removing a whole block of later edges. If the remainder is still non-planar, discard the block. Otherwise split it and try smaller ranges, handling small blocks edge by edge. This adapts the monotonicity idea behind [QuickXplain](https://link.springer.com/article/10.1007/s10462-022-10149-w). Every graph containing a non-planar subgraph is non-planar. Visiting the later edges first gives the same answer as the previous reverse-order pass.

| Input | Previous calls | Revised calls | Certificate |
| --- | ---: | ---: | --- |
| stress test.txt | 321 | 40 | K₃,₃ |
| complexonewithconflict.txt | 120 | 9 | K₃,₃ |
| goldner_harary.txt | 32 | 29 | Subdivision of K₃,₃ |
| complex_multi_conflict.txt | 20 | 20 | K₅ |
| Each K₃,₃ connection replaced by four edges | 36 | 38 | All 36 edges essential |

These counts measure calls to the boolean planarity test during extraction, excluding the initial embedding check and drawing. See the [equivalence and subdivision tests](../tests/proof.test.js). The worst case still takes O(min(m, 3n − 5)) calls. The last row shows the overhead when no block can be discarded. The result is inclusion-minimal. A different edge order can yield a smaller or different obstruction.

**Verification.** Count degrees inside the selected edges only. Follow each chain of degree-two vertices, retaining its original edge IDs. The five branch vertices of K₅ must realize every unordered pair exactly once. For K₃,₃ there must be two sets of three with all nine cross-pairs. The paths must have disjoint interiors and cover the selected edges. A crossing-free drawing of those paths would give a crossing-free drawing of the smaller graph by suppressing the internal vertices. [Certifying Algorithms, §2.6](https://people.mpi-inf.mpg.de/~mehlhorn/ftp/master-final.pdf#page=15) discusses this style of checking. Removing a red edge breaks that certificate. Testing the whole graph again can reveal another one.

### Alternatives if the workload grows

| Approach | Use in this project |
| --- | --- |
| [Boyer–Myrvold edge addition and isolation, §8](https://jgaa.info/index.php/jgaa/article/download/paper91/2868/2675#page=24) | Recover a subdivision directly from a failed partial embedding in linear time. [Boost.Graph](https://www.boost.org/doc/libs/latest/libs/graph/doc/html/graph/algorithms/planar/boyer_myrvold.html) exposes the obstructing edges. A native implementation would need a JavaScript port or a bundled WebAssembly wrapper. |
| [Multiple Kuratowski subdivisions in OGDF](https://ogdf.github.io/doc/ogdf/classogdf_1_1_boyer_myrvold.html) | A bounded set of candidates could be ranked by the number of intermediate vertices and the projected space for labels. Display one at a time. This is most useful on graphs with several overlapping conflicts. |
| [TopoLoom](https://github.com/khalidsaidi/topoloom) | A JavaScript project that advertises planarity witnesses. Before adoption, check subdivision edge IDs, disconnected inputs and offline asset loading against the inspector’s test cases. The present build adds no library or WebAssembly dependency. |

## 2. Draw planar graphs by structure

A cycle should look like a polygon, a path like a line and a rectangular grid like a grid. For more general graphs the relevant tradeoff is between uniform edge lengths, open angles, and readable faces. [Pupyrev’s 2026 experimental study](https://arxiv.org/abs/2607.23356) tested drawings of 10–400 vertices. Different methods won on different criteria. This supports evaluating several candidates for the graph at hand.

- **Initial drawing.** The inspector uses direct layouts first. For trees it places branches by depth. For suitable components it fixes a polygonal boundary and averages the interior positions. [Tutte’s theorem](https://jeffe.cs.illinois.edu/teaching/comptop/2023/notes/12-spring-embedding.pdf) gives a guarantee under 3-connectivity assumptions. On more general graphs this can collapse vertices, so [balanced.js](../browser/balanced.js) checks separation, rotation and intersections. When these checks fail, [drawing.js](../browser/drawing.js) can triangulate a temporary copy and lay it out on a grid.
- **Interactive springs.** [PrEd](https://www.sciencedirect.com/science/article/abs/pii/S0020019000000429) and [ImPrEd](https://doi.org/10.1111/j.1467-8659.2011.01956.x) motivate restricting vertex movement near unrelated edges. The inspector uses a simpler distance bound for free spring steps up to 128 vertices. Each endpoint and each unrelated vertex may move less than half their previous separation from the other feature. This leaves room between a vertex and an edge through a single interpolated step. The implementation also pushes vertices away from nearby edge interiors. A [regression test](../tests/motion.test.js) checks a 13-vertex graph at 121 points during playback for 20 pixels of vertex-to-edge clearance. That threshold applies to this test drawing.
- **Limits.** The spring constraint can protect a good drawing. Applying it to a tangled input would preserve unwanted crossings. The initial untangling therefore targets the computed embedding separately. Manual drags can create crossings, and the camera can make labels overlap. [Convex grid drawings with edge–vertex resolution](https://arxiv.org/abs/2204.14040) offer a stronger geometric alternative for 3-connected plane graphs, with a bound in grid units.

## 3. Keep the obstruction legible inside the graph

The two-column K₃,₃ keeps its two parts recognizable. Shifting the middle row separates the three paths that previously crossed at one point. Narrow white gaps distinguish a crossing from a junction. Filled red circles are branch vertices. A hollow red circle is an original vertex along a path. [Research on crossing angles](https://www.sciencedirect.com/science/article/abs/pii/S1045926X14000317) also suggests checking the smallest angle on the path a reader must follow.

**First, help the reader follow an edge and find the same vertex after motion.** [Ware et al.](https://www.cs.kent.edu/~jmaletic/cs63903/papers/Ware02.pdf) found that features along the path being traced, including crossings and changes of direction, affected how long people took to read paths. [Archambault and Purchase](https://doi.org/10.1007/978-3-642-36763-2_42) studied how preserving spatial relationships helps people orient themselves in changing graphs. These are reasons to measure crossings on the highlighted paths separately and to limit how far the rest of the graph moves.

**Then refine the overall drawing.** [Multicriteria graph drawing](https://arxiv.org/abs/2112.01571) considers competing goals such as vertex spacing, crossings and edge length. [A 2025 comparison](https://drops.dagstuhl.de/storage/00lipics/lipics-vol357-gd2025/html/LIPIcs.GD.2025.7/LIPIcs.GD.2025.7.html) shows why drawings with similar scores still need visual inspection. The [layout](../browser/obstruction.js) and [renderer](../browser/graph.js) use the following heuristics.

1. Locate the red vertices in the input and try a 17 × 17 grid of positions around their average location. Score movement, the lengths of connections to gray vertices and overlap with other vertices and gray edge midpoints. For K₃,₃, also try swapping the two columns when coordinates are available. The idea of fitting a recognizable shape into a larger drawing comes from [layout with nonlinear constraints](https://doi.org/10.1007/978-3-642-11805-0_37). The inspector uses a bounded search over translations and reflections.
2. Keep the chosen pattern legible while springs pull gray vertices toward their neighbors and gently toward their own starting points. Repulsion leaves space for labels. Fit the camera to the whole drawing. A centrally located pattern can stay central.
3. For at most 200 vertices and 550 edges, try small moves in eight directions, decreasing the distance over twelve passes. Score movement, edge length, crossings, vertex spacing and intrusion into the red paths.
4. Try straight gray edges first, then quadratic bends to avoid unrelated vertices and red paths. For up to 550 edges and 150,000 vertex–edge pairs, estimate crossings against other edges drawn as straight chords. Above 150,000 pairs, only the red vertices act as obstacles during routing. Crossings and label overlaps can remain.
5. Give short gray edges a slightly darker stroke in dense drawings. Hover or keyboard focus highlights the gray connections to one vertex without changing positions or the certificate.

Two other objectives make sense for different demonstrations. [OGDF’s planarization approach](https://ogdf.github.io/doc/ogdf/classogdf_1_1_subgraph_planarizer.html) starts with a planar subgraph and reinserts edges to limit crossings. It suits a global crossing-reduction demo. [Crossing-optimal extension](https://drops.dagstuhl.de/entities/document/10.4230/LIPIcs.ICALP.2021.72) studies adding edges to a fixed drawing within a crossing budget. Its parameterized setting is more useful for a few insertions than for placing hundreds of background edges and their vertices.

## 4. Animate the original paths

The inspector first changes the color of the certificate at the input positions. The surrounding vertices move aside, then each highlighted edge brings its endpoints into place. A placed vertex stays put while the next edge arrives. Pausing, replaying and scrubbing use the same positions and vertex IDs. [GraphDiaries](https://aviz.fr/~bbach/graphdiaries/Bach2013GraphDiaries.pdf) evaluated staged transitions, highlighting and navigation together. It provides design evidence for the combination, with no isolated guarantee about one timing choice.

[Alamdari et al.](https://arxiv.org/abs/1606.00425) give a crossing-free planar morph in O(n) steps for compatible planar straight-line drawings with the same faces and outer face. An arbitrary crossed input or a non-planar certificate falls outside those assumptions. The inspector reports the crossing count of the current planar drawing separately from the verdict on the graph.

**Next experiment.** Give students a subdivided connection such as A–G–H–F. Ask them to identify the two branch vertices and name the original edges along that path. Measure errors and time with a static view and with replay. That directly tests whether the animation helps them understand the certificate.
