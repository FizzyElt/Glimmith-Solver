import type { Puzzle } from "./engine/model.ts";

import { selectBranches } from "./engine/branches.ts";
import { Unknown } from "./engine/model.ts";
import { propagateState } from "./propagate.ts";
import { validate } from "./validate.ts";

export function* solutions(p: Puzzle): Generator<number[]> {
    const stack = [p.initial.slice()];
    while (stack.length) {
        const state = stack.pop()!;
        const ctx = propagateState(p, state);
        if (!ctx) continue;
        const edge = state.indexOf(Unknown);
        if (edge === -1) {
            const labels = validate(p, state);
            if (labels) yield labels;
            continue;
        }
        for (const branch of selectBranches(ctx, p.constraints, edge)) {
            const child = state.slice();
            for (const { edge, value } of branch.assignments) child[edge] = value;
            stack.push(child);
        }
    }
}

export function solve(p: Puzzle) {
    const iterator = solutions(p);
    const first = iterator.next();
    if (first.done) return { status: "unsatisfiable" } as const;
    const status = iterator.next().done ? "unique" : "multiple";
    return { status, labels: first.value } as const;
}
