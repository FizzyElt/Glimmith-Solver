import type { Puzzle } from "./engine/model.ts";

import { growthEdge, selectBranches } from "./engine/branches.ts";
import { Joined, Separated, Unknown } from "./engine/model.ts";
import { probeEdges } from "./engine/probe.ts";
import { propagateState } from "./propagate.ts";
import { validate } from "./validate.ts";

type Search = { stack: Uint8Array[]; grow: boolean; limit: number; remaining: number };

export function solutions(p: Puzzle): Generator<number[]> {
    return enumerate(p, Infinity);
}

function* enumerate(p: Puzzle, deadline: number): Generator<number[]> {
    const limit = p.constraints.reduce(
        (max, c) => Math.max(max, c.probeEdges === true ? 96 : c.probeEdges || 0),
        0,
    );
    const start = (grow: boolean, limit: number): Search => ({
        stack: [p.initial.slice()],
        grow,
        limit,
        remaining: 512,
    });
    // Each stack enumerates the whole puzzle in a different order. Switch only
    // before the first answer, then finish that stack to avoid duplicate answers.
    const searches = [start(false, limit)];
    if (!p.constraints.some((c) => c.placements)) {
        if (!limit) searches.push(start(true, 0));
        if (limit < 192 && p.initial.filter((e) => e === Unknown).length > limit)
            searches.push(start(false, 192));
    }
    let search = searches[0]!;
    // Only stop once a validated answer is available.
    const expired = () => searches.length === 0 && performance.now() >= deadline;
    while (search.stack.length) {
        if (expired()) return;
        if (search.remaining <= 0 && searches.length > 1) {
            search.remaining = 512;
            search = searches[(searches.indexOf(search) + 1) % searches.length]!;
        }
        const { stack } = search;
        search.remaining--;
        const state = stack.pop()!;
        const ctx = propagateState(p, state);
        if (!ctx) continue;
        const edge = state.indexOf(Unknown);
        if (edge === -1) {
            const labels = validate(p, state);
            if (labels) {
                searches.length = 0;
                yield labels;
            }
            continue;
        }
        if (search.grow) {
            const i = growthEdge(ctx, edge);
            const cut = state.slice();
            cut[i] = Separated;
            state[i] = Joined;
            stack.push(cut, state);
            continue;
        }
        const branches = selectBranches(ctx, p.constraints, edge);
        if (
            search.limit &&
            !ctx.candidates &&
            branches.length === 2 &&
            branches.every((b) => b.assignments.length === 1)
        ) {
            const children = probeEdges(p, state, search.limit, search, expired);
            if (children) {
                stack.push(...children);
                continue;
            }
        }
        for (const branch of branches) {
            const child = state.slice();
            for (const { edge, value } of branch.assignments) child[edge] = value;
            stack.push(child);
        }
    }
}

export function solve(p: Puzzle) {
    const deadline = performance.now() + 30_000;
    const iterator = enumerate(p, deadline);
    const first = iterator.next();
    if (first.done) return { status: "unsatisfiable" } as const;
    const second = iterator.next();
    const status =
        performance.now() >= deadline ? "unconfirmed" : second.done ? "unique" : "multiple";
    return { status, labels: first.value } as const;
}
