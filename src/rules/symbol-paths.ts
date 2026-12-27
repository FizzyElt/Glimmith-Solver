import type { SolverContext } from "../engine/context.ts";

import { Unknown } from "../engine/model.ts";

// For any pair of colors, every region supplies a path between their symbols.
// Contract joined cells and split each root into an input and output vertex
// with unit capacity, so distinct paths cannot use the same fragment.
export function symbolPaths(ctx: SolverContext, seen: Uint8Array, first: number, second: number) {
    const { roots, sizes } = ctx.regions;
    const n = roots.length,
        source = 2 * n,
        sink = source + 1;
    const graph = Array.from({ length: sink + 1 }, (): number[] => []);
    let demand = 0;
    for (const [i, size] of sizes.entries()) {
        if (!size) continue;
        const color = seen[i]! & (first | second);
        if (color === (first | second)) continue;
        graph[i]!.push(i + n);
        if (color === first) {
            graph[source]!.push(i);
            demand++;
        }
        if (color === second) graph[i + n]!.push(sink);
    }
    if (!demand) return true;
    const arcs: [number, number, number][] = [];
    function link(a: number, b: number, i: number) {
        if (a === b || seen[a]! & second || seen[b]! & first || seen[a]! & seen[b]!) return;
        if (graph[a + n]!.includes(b)) return;
        graph[a + n]!.push(b);
        arcs.push([a + n, b, i]);
    }
    for (const [i, { a, b }] of ctx.board.edges.entries()) {
        if (ctx.edge(i) !== Unknown) continue;
        link(roots[a]!, roots[b]!, i);
        link(roots[b]!, roots[a]!, i);
    }
    const parent = new Int32Array(graph.length);
    function reaches(start: number, end: number) {
        parent.fill(-1);
        parent[start] = start;
        const queue = [start];
        for (const u of queue)
            for (const v of graph[u]!) {
                if (parent[v] !== -1) continue;
                parent[v] = u;
                if (v === end) return true;
                queue.push(v);
            }
        return false;
    }
    for (let k = 0; k < demand; k++) {
        if (!reaches(source, sink)) return false;
        for (let v = sink; v !== source; v = parent[v]!) {
            const u = parent[v]!;
            graph[u]!.splice(graph[u]!.indexOf(v), 1);
            graph[v]!.push(u);
        }
    }
    // A used arc can be replaced only along a residual cycle.
    for (const [u, v, i] of arcs)
        if (!graph[u]!.includes(v) && !reaches(u, v) && !ctx.join(i)) return false;
    return true;
}
