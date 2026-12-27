import type { SolverContext } from "../engine/context.ts";

import { Unknown } from "../engine/model.ts";

export function closedRegions(ctx: SolverContext) {
    const { roots } = ctx.regions;
    // A component can still change shape while it has an undecided exit.
    const open = new Set<number>();
    for (const [i, { a, b }] of ctx.board.edges.entries()) {
        if (ctx.edge(i) !== Unknown || roots[a] === roots[b]) continue;
        open.add(roots[a]!);
        open.add(roots[b]!);
    }
    const closed = new Map<number, number[]>();
    for (const [cell, root] of roots.entries()) {
        if (!ctx.board.active[cell] || open.has(root)) continue;
        if (!closed.has(root)) closed.set(root, []);
        closed.get(root)!.push(cell);
    }
    return closed;
}
