import { Schema } from "effect";

import { definePlugin } from "../engine/plugin.ts";
import { shapeKey, type Placement } from "../shapes.ts";
import { closedRegions } from "./closed-regions.ts";
import { shapePairs } from "./shape-pair.ts";

export const mixing = definePlugin(
    "Mixing",
    "rules",
    Schema.Struct({ _tag: Schema.Literal("Mixing") }),
    (_rule, { board }) => ({
        validate({ board, labels, shapeOf }) {
            return board.edges.every(
                ({ a, b }) => labels[a] === labels[b] || shapeOf(a) !== shapeOf(b),
            );
        },
        propagate(ctx) {
            if (shapePairs(board).some((pair) => pair.same)) return false;
            const { roots } = ctx.regions;
            const keys = new Map<number, string>();
            for (const [root, cells] of closedRegions(ctx))
                keys.set(root, shapeKey(cells, ctx.board.width));
            for (const { a, b } of ctx.board.edges) {
                const u = roots[a]!,
                    v = roots[b]!;
                if (u !== v && keys.has(u) && keys.get(u) === keys.get(v)) return false;
            }
            if (ctx.candidates) {
                // Each boundary edge needs a different, non-overlapping placement on its far side.
                const byCell = ctx.board.active.map((): Placement[] => []);
                for (const p of ctx.candidates) for (const cell of p.cells) byCell[cell]!.push(p);
                ctx.retain((p) =>
                    p.boundary.every((i) => {
                        const { a, b } = ctx.board.edges[i]!;
                        const other = p.cells.includes(a) ? b : a;
                        return byCell[other]!.some(
                            (q) => q.key !== p.key && !q.cells.some((c) => p.cells.includes(c)),
                        );
                    }),
                );
            }
            return true;
        },
    }),
);
