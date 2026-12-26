import type { Placement } from "../shapes.ts";

import { Joined, Separated, Unknown, type Board, type Constraint } from "../engine/model.ts";
import { placementBranch } from "./placement-branch.ts";

export function placementsByCell(board: Board, placements: readonly Placement[]) {
    const byCell = board.active.map((): Placement[] => []);
    for (const placement of placements)
        for (const cell of placement.cells) byCell[cell]!.push(placement);
    return byCell;
}

// The source must enumerate every allowed region. Each cell belongs to exactly one.
export function placementCover(
    p: Board,
    placements: readonly Placement[],
): Pick<Constraint, "placements" | "suggest" | "propagate"> {
    return {
        placements,
        *suggest(ctx) {
            // Every active cell must be covered by exactly one surviving placement.
            for (const options of placementsByCell(p, ctx.candidates!)) {
                if (options.length < 2) continue;
                // Avoid materializing huge suggestions that cannot beat single-edge branching.
                // Even before known edges are removed, the smallest option bounds impact.
                if (options.some((p) => 2 * (p.inside.length + p.boundary.length) < options.length))
                    continue;
                yield { branches: options.map(placementBranch) };
            }
        },
        propagate(ctx) {
            const covers = new Uint32Array(p.active.length);
            const together = new Uint32Array(p.edges.length);
            ctx.retain(
                ({ inside, boundary }) =>
                    !inside.some((i) => ctx.edge(i) === Separated) &&
                    !boundary.some((i) => ctx.edge(i) === Joined),
            );
            for (const { cells, inside } of ctx.candidates!) {
                for (const c of cells) covers[c] = covers[c]! + 1;
                for (const i of inside) together[i] = together[i]! + 1;
            }
            if (p.active.some((active, c) => active && !covers[c])) return false;
            for (const [i, { a, b }] of p.edges.entries()) {
                if (ctx.edge(i) !== Unknown) continue;
                if (!together[i]) {
                    if (!ctx.separate(i)) return false;
                }
                // If every placement covering either endpoint contains both, they must join.
                else if (together[i] === covers[a] || together[i] === covers[b]) {
                    if (!ctx.join(i)) return false;
                }
            }
            return true;
        },
    };
}
