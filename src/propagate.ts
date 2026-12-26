import type { Puzzle } from "./engine/model.ts";

import { SolverContext } from "./engine/context.ts";

export function propagate(p: Puzzle, state: Uint8Array) {
    return propagateState(p, state) !== undefined;
}

export function propagateState(p: Puzzle, state: Uint8Array) {
    const ctx = new SolverContext(p, state);
    ctx.retain((p) => ctx.allows(p));
    let revision;
    do {
        ctx.branches = undefined;
        revision = ctx.revision;
        for (const constraint of p.constraints) {
            if (constraint.propagate && !constraint.propagate(ctx)) return undefined;
        }
    } while (revision !== ctx.revision);
    return ctx;
}
