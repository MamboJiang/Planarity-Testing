# Showing why a graph is non-planar

**Recommendation.** Keep the Left–Right test for the offline inspector. On rejection, find one Kuratowski subdivision, verify its original paths and arrange the rest of the graph around it. For larger inputs where finding the certificate takes most of the time, benchmark direct Boyer–Myrvold extraction next.

A drawing of a square with crossed sides helps explain this choice. Moving two vertices can remove that crossing. A K₃,₃ subdivision, on the other hand, forces a crossing in every plane drawing. Students need to see which paths have that property and how they connect to the rest of their own graph.

## What changed on the 100-vertex example

The two screenshots show [stress test.txt](../test_files/stress%20test.txt) at the end of playback. Both use a Chromium viewport of 808 × 859 CSS pixels. Click either image for the full size.

| Previous version · 3a9327b | Revised inspector |
| --- | --- |
| [![Previous split view](stress-before.png)](stress-before.png) | [![Full graph and highlighted certificate](stress-after.png)](stress-after.png) |

| Measurement | Previous | Revised |
| --- | ---: | ---: |
| Drawing area in CSS pixels | 456 × 504 | 808 × 689 |
| Closest pair of vertex centers in CSS pixels | 9.8 | 24.1 |
| Displayed vertices / original edges | 100 / 321 | 100 / 321 |
| Edges in the highlighted K₃,₃ | 9 | 9 |
| Pairs of crossing gray and red edges | 246 | 112 |
| Pairs of crossing gray edges | 2,569 | 3,842 |

**Reading these numbers.** The layout prioritizes tracing the red paths. More of the gray edges intersect one another at the perimeter. The comparison includes the extra canvas space gained by closing the text pane. It measures the particular drawing, with no claim of an optimal crossing count. To measure it, take the distances between SVG vertex centers, approximate each quadratic path by 64 equal arc-length segments, and count a pair of edges once if any two sampled segments cross properly. Ignore pairs sharing an endpoint. This approximation can miss tangencies or intersections at sample boundaries. The stress example guided the layout choices, so these numbers measure the design case and do not predict performance on other graphs.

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

For a dense example, [obstruction.js](../browser/obstruction.js) keeps the certificate fixed, estimates a direction for each surrounding vertex from its neighbors, blends that order with input order and assigns spaced positions around the perimeter. Local swaps favor shorter edges and penalize chords that cut across the center. This borrows from [connectivity-based circular ordering](https://i11www.iti.kit.edu/extra/publications/bb-crcl-04.pdf) and [multicriteria drawing](https://arxiv.org/abs/2112.01571). It is a heuristic designed for the highlighted paths.

Two other objectives make sense for different demonstrations. [OGDF’s planarization approach](https://ogdf.github.io/doc/ogdf/classogdf_1_1_subgraph_planarizer.html) starts with a planar subgraph and reinserts edges to limit crossings. It suits a global crossing-reduction demo. [Crossing-optimal extension](https://drops.dagstuhl.de/entities/document/10.4230/LIPIcs.ICALP.2021.72) studies adding edges to a fixed drawing within a crossing budget. Its parameterized setting is more useful for a few insertions than for placing hundreds of background edges and their vertices.

## 4. Animate the original paths

The inspector first changes the color of the certificate at the input positions. The surrounding vertices move aside, then each highlighted edge brings its endpoints into place. A placed vertex stays put while the next edge arrives. Pausing, replaying and scrubbing use the same positions and vertex IDs. [GraphDiaries](https://aviz.fr/~bbach/graphdiaries/Bach2013GraphDiaries.pdf) evaluated staged transitions, highlighting and navigation together. It provides design evidence for the combination, with no isolated guarantee about one timing choice.

[Alamdari et al.](https://arxiv.org/abs/1606.00425) give a crossing-free planar morph in O(n) steps for compatible planar straight-line drawings with the same faces and outer face. An arbitrary crossed input or a non-planar certificate falls outside those assumptions. The inspector reports the crossing count of the current planar drawing separately from the verdict on the graph.

**Next experiment.** Give students a subdivided connection such as A–G–H–F. Ask them to identify the two branch vertices and name the original edges along that path. Measure errors and time with a static view and with replay. That directly tests whether the animation helps them understand the certificate.
