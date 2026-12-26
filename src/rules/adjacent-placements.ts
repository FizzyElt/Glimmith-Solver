import type { SolverContext } from "../engine/context.ts";
import type { Placement } from "../shapes.ts";

import { placementsByCell } from "./placement-cover.ts";

export function retainSupportedNeighbors(
    ctx: SolverContext,
    distinct: (p: Placement, q: Placement) => boolean,
) {
    if (ctx.candidates) {
        // Each boundary edge needs a different, non-overlapping placement on its far side.
        const byCell = placementsByCell(ctx.board, ctx.candidates);
        ctx.retain((p) =>
            p.boundary.every((i) => {
                const { a, b } = ctx.board.edges[i]!;
                const other = p.cells.includes(a) ? b : a;
                return byCell[other]!.some(
                    (q) => distinct(p, q) && !q.cells.some((c) => p.cells.includes(c)),
                );
            }),
        );
    }
}
