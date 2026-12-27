import type { Branch, BranchContext } from "../engine/branches.ts";
import type { SolverContext } from "../engine/context.ts";
import type { Placement } from "../shapes.ts";

import { Joined, Separated } from "../engine/model.ts";

export function placementBranch(p: Placement): Branch {
    return {
        assignments: [
            ...p.inside.map((edge) => ({ edge, value: Joined }) as const),
            ...p.boundary.map((edge) => ({ edge, value: Separated }) as const),
        ],
    };
}

export function compatibleEdges(ctx: BranchContext, p: Placement) {
    return (
        p.inside.every((i) => ctx.edge(i) !== Separated) &&
        p.boundary.every((i) => ctx.edge(i) !== Joined)
    );
}

export function compatiblePlacement(ctx: BranchContext, p: Placement) {
    return compatibleEdges(ctx, p) && ctx.allows(p);
}

// All candidates cover the same anchor. Only their shared edges are certain.
export function forceCommonEdges(ctx: SolverContext, candidates: readonly Placement[]) {
    const first = candidates[0];
    if (!first) return false;
    for (const i of first.inside)
        if (candidates.every((p) => p.inside.includes(i)) && !ctx.join(i)) return false;
    for (const i of first.boundary)
        if (candidates.every((p) => p.boundary.includes(i)) && !ctx.separate(i)) return false;
    return true;
}
