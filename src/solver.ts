import type { Puzzle } from "./engine/model.ts";

import { Joined, Separated, Unknown } from "./engine/model.ts";
import { propagateState } from "./propagate.ts";
import { validate } from "./validate.ts";

export function* solutions(p: Puzzle): Generator<number[]> {
    const stack = [p.initial.slice()];
    while (stack.length) {
        const state = stack.pop()!;
        const ctx = propagateState(p, state);
        if (!ctx) continue;
        if (ctx.branches) {
            for (const placement of ctx.branches) {
                const child = state.slice();
                for (const i of placement.inside) child[i] = Joined;
                for (const i of placement.boundary) child[i] = Separated;
                stack.push(child);
            }
            continue;
        }
        const edge = state.indexOf(Unknown);
        if (edge === -1) {
            const labels = validate(p, state);
            if (labels) yield labels;
            continue;
        }
        const other = state.slice();
        other[edge] = Separated;
        state[edge] = Joined;
        stack.push(other, state);
    }
}

export function solve(p: Puzzle) {
    const iterator = solutions(p);
    const first = iterator.next();
    if (first.done) return { status: "unsatisfiable" } as const;
    const status = iterator.next().done ? "unique" : "multiple";
    return { status, labels: first.value } as const;
}
