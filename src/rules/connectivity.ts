import type { Constraint } from "../engine/model.ts";

import { Separated, Unknown } from "../engine/model.ts";

export const connectivity: Constraint = {
    name: "Connectivity",
    validate({ board, labels, state }) {
        return board.edges.every(
            ({ a, b }, i) => state[i] !== Separated || labels[a] !== labels[b],
        );
    },
    propagate(ctx) {
        const p = ctx.board;
        const { roots } = ctx.regions;
        // A cut between two components forbids every other edge between them.
        const cuts = new Set<number>();
        const pair = (x: number, y: number) => Math.min(x, y) * roots.length + Math.max(x, y);
        for (const [i, { a, b }] of p.edges.entries()) {
            if (ctx.edge(i) !== Separated) continue;
            if (roots[a] === roots[b]) return false;
            cuts.add(pair(roots[a]!, roots[b]!));
        }
        for (const [i, { a, b }] of p.edges.entries()) {
            if (ctx.edge(i) !== Unknown) continue;
            if (roots[a] === roots[b]) {
                if (!ctx.join(i)) return false;
            } else if (cuts.has(pair(roots[a]!, roots[b]!)) && !ctx.separate(i)) return false;
        }
        return true;
    },
};
