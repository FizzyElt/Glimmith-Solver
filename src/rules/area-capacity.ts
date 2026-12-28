import type { SolverContext } from "../engine/context.ts";

import { Separated } from "../engine/model.ts";

// An area cannot contain both ends of a cut. Charge disjoint pairs of
// reachable cells to cuts to bound the space left for a large numbered region.
export function constrainCapacity(ctx: SolverContext, required: ReadonlyMap<number, number>) {
    const { roots, sizes } = ctx.regions;
    const neighbors = Array.from(roots, () => [] as number[]);
    const cuts: [number, number][] = [];
    for (const [i, { a, b }] of ctx.board.edges.entries()) {
        const x = roots[a]!,
            y = roots[b]!;
        if (x === y) continue;
        if (ctx.edge(i) === Separated) cuts.push([x, y]);
        else {
            neighbors[x]!.push(y);
            neighbors[y]!.push(x);
        }
    }
    for (const [r, target] of required) {
        if (target < 9 || sizes[r] === target) continue;
        const blocked = new Uint8Array(roots.length);
        for (const [x, n] of required) if (n !== target) blocked[x] = 1;
        for (const [x, y] of cuts) {
            if (x === r) blocked[y] = 1;
            if (y === r) blocked[x] = 1;
        }
        const unused = new Int32Array(roots.length);
        function capacity(skip = -1) {
            unused.fill(0);
            const queue = [r];
            unused[r] = sizes[r]!;
            let total = 0;
            for (const x of queue) {
                total += sizes[x]!;
                for (const y of neighbors[x]!)
                    if (
                        !unused[y] &&
                        !blocked[y] &&
                        y !== skip &&
                        sizes[r]! + sizes[y]! <= target
                    ) {
                        unused[y] = sizes[y]!;
                        queue.push(y);
                    }
            }
            for (const [x, y] of cuts) {
                const n = Math.min(unused[x]!, unused[y]!);
                unused[x]! -= n;
                unused[y]! -= n;
                total -= n;
            }
            return total;
        }
        const bound = capacity();
        if (bound < target) return false;
        const mandatory = new Set<number>([r]);
        if (bound === target) for (const [x, n] of unused.entries()) if (n) mandatory.add(x);
        for (const x of neighbors[r]!)
            if (!mandatory.has(x) && capacity(x) < target) mandatory.add(x);
        for (const [i, { a, b }] of ctx.board.edges.entries()) {
            if (mandatory.has(roots[a]!) && mandatory.has(roots[b]!) && !ctx.join(i)) return false;
        }
    }
    return true;
}
