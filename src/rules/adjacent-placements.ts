import type { SolverContext } from "../engine/context.ts";
import type { Placement } from "../shapes.ts";

import { placementsByCell } from "./placement-cover.ts";

export function retainSupportedNeighbors(ctx: SolverContext) {
    if (ctx.candidates) {
        // Each boundary edge needs a different, non-overlapping placement on its far side.
        const byCell = placementsByCell(ctx.board, ctx.candidates);
        ctx.retain((p) =>
            p.boundary.every((i) => {
                const { a, b } = ctx.board.edges[i]!;
                const other = p.cells.includes(a) ? b : a;
                return byCell[other]!.some(
                    (q) => ctx.allowsNeighbors(p, q) && !q.cells.some((c) => p.cells.includes(c)),
                );
            }),
        );
    }
}
// Each anchored region needs at least one compatible choice at every other
// anchor. Exhausting the comparison budget leaves unchecked candidates intact.
export function supportCheck(ctx: SolverContext, domains: Map<number, Placement[]>) {
    let remaining = 250_000;
    return (root: number, p: Placement) => {
        for (const [other, peers] of domains) {
            if (other === root) continue;
            if (remaining <= 0) return true;
            if (
                !peers.some((q) => {
                    if (--remaining < 0) return true;
                    // Two clues may refer to the same region, but never partially overlap.
                    if (p.cells.some((c) => q.cells.includes(c)))
                        return (
                            p.cells.length === q.cells.length &&
                            p.cells.every((c) => q.cells.includes(c))
                        );
                    return (
                        ctx.allowsNeighbors(p, q) || !p.boundary.some((i) => q.boundary.includes(i))
                    );
                })
            )
                return false;
        }
        return true;
    };
}
