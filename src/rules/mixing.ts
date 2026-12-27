import { Schema } from "effect";

import { definePlugin } from "../engine/plugin.ts";
import { shapeKey } from "../shapes.ts";
import { retainSupportedNeighbors } from "./adjacent-placements.ts";
import { closedRegions } from "./closed-regions.ts";

export const mixing = definePlugin(
    "Mixing",
    "rules",
    Schema.Struct({ _tag: Schema.Literal("Mixing") }),
    (_, compiler) => {
        compiler.addFact("AdjacentDifferentShape", true);
        return {
            allowsNeighbors: (p, q) => p.key !== q.key,
            validate({ board, labels, shapeOf }) {
                return board.edges.every(
                    ({ a, b }) => labels[a] === labels[b] || shapeOf(a) !== shapeOf(b),
                );
            },
            propagate(ctx) {
                const { roots } = ctx.regions;
                const keys = new Map<number, string>();
                for (const [root, cells] of closedRegions(ctx))
                    keys.set(root, shapeKey(cells, ctx.board.width));
                for (const { a, b } of ctx.board.edges) {
                    const u = roots[a]!,
                        v = roots[b]!;
                    if (u !== v && keys.has(u) && keys.get(u) === keys.get(v)) return false;
                }
                retainSupportedNeighbors(ctx);
                return true;
            },
        };
    },
);
