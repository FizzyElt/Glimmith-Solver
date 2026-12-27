import type { SolverContext } from "../engine/context.ts";

import { Separated } from "../engine/model.ts";

type Pair = { large: number; small: number };

// In a possible component of N cells, at most two regions can exceed N/3.
// All strict comparisons between such regions must refer to the same ordered pair.
export function constrainLargePairs(
    ctx: SolverContext,
    comparisons: Iterable<Pair>,
    possible: ReturnType<SolverContext["possibleRegions"]>,
    low: readonly number[],
) {
    const { roots } = ctx.regions;
    const groups = new Map<number, Pair[]>();
    for (const pair of comparisons) {
        const id = possible.roots[pair.small]!;
        const size = possible.sizes[id]!;
        if (id !== possible.roots[pair.large]) continue;
        const min = low[roots[pair.small]!]!;
        if (min + low[roots[pair.large]!]! > size) return false;
        if (3 * min <= size || size > 48) continue;
        if (!groups.has(id)) groups.set(id, []);
        groups.get(id)!.push(pair);
    }
    for (const pairs of groups.values()) {
        const first = pairs[0]!;
        const other = pairs.find((p) => roots[p.small] !== roots[first.small]);
        if (!other) continue;
        const minLarge = Math.max(...pairs.map((p) => low[roots[p.large]!]!));
        if (
            !connectSmall(
                ctx,
                first.small,
                other.small,
                pairs.map((p) => p.large),
                minLarge,
            )
        )
            return false;
    }
    return true;
}

// Any solution contains a simple path between the two smaller endpoints.
// Removing a prefix must leave enough connected space for the larger region.
function connectSmall(
    ctx: SolverContext,
    start: number,
    end: number,
    large: number[],
    minLarge: number,
) {
    const neighbors = ctx.board.active.map((): number[] => []);
    for (const [i, { a, b }] of ctx.board.edges.entries()) {
        if (ctx.edge(i) === Separated) continue;
        neighbors[a]!.push(b);
        neighbors[b]!.push(a);
    }
    const path = new Set<number>();
    const excluded = new Set(large);
    let common: Set<number> | undefined;
    // Reuse the flood-fill queue and mark each traversal with a distinct stamp.
    const queue = new Int32Array(neighbors.length);
    const seen = new Int32Array(neighbors.length).fill(-1);
    let budget = 5000;
    function visit(cell: number) {
        if (--budget < 0) return;
        path.add(cell);
        let count = 1;
        queue[0] = large[0]!;
        seen[queue[0]!] = budget;
        for (let head = 0; head < count; head++) {
            for (const j of neighbors[queue[head]!]!) {
                if (seen[j] === budget || path.has(j)) continue;
                seen[j] = budget;
                queue[count++] = j;
            }
        }
        if (count >= Math.max(minLarge, path.size + 1) && large.every((i) => seen[i] === budget)) {
            if (cell === end) {
                if (!common) common = new Set(path);
                else for (const i of common) if (!path.has(i)) common.delete(i);
            } else {
                // A shortest path inside the final region cannot have a shortcut
                // to an earlier path cell, even if other cells join it later.
                for (const next of neighbors[cell]!)
                    if (
                        !path.has(next) &&
                        !excluded.has(next) &&
                        !neighbors[next]!.some((j) => j !== cell && path.has(j))
                    )
                        visit(next);
            }
        }
        path.delete(cell);
    }
    if (excluded.has(start)) return false;
    visit(start);
    // An incomplete enumeration cannot force any edges.
    if (budget < 0) return true;
    if (!common) return false;
    for (const [i, { a, b }] of ctx.board.edges.entries()) {
        if (common.has(a) && common.has(b) && !ctx.join(i)) return false;
    }
    return true;
}
