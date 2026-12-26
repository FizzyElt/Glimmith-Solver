import type { Puzzle } from "./engine/model.ts";

import { SolverContext } from "./engine/context.ts";

export function propagate(p: Puzzle, state: Uint8Array) {
    const ctx = new SolverContext(p, state);
    let revision;
    do {
        revision = ctx.revision;
        for (const constraint of p.constraints) {
            if (constraint.propagate && !constraint.propagate(ctx)) return false;
        }
    } while (revision !== ctx.revision);
    return true;
}
