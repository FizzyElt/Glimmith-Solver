import { Schema } from "effect";

import { definePlugin } from "../engine/plugin.ts";
import { retainSupportedNeighbors } from "./adjacent-placements.ts";
import { areaAt } from "./area.ts";
import { closedRegions } from "./closed-regions.ts";
import { hasFixedSize } from "./region-size.ts";
import { shapePairs } from "./shape-pair.ts";

export const differentiation = definePlugin(
    "Differentiation",
    "rules",
    Schema.Struct({ _tag: Schema.Literal("Differentiation") }),
    (_, compiler) => ({
        allowsNeighbors: (p, q) => p.cells.length !== q.cells.length,
        validate({ board, labels, regions }) {
            return board.edges.every(
                ({ a, b }) =>
                    labels[a] === labels[b] ||
                    regions[labels[a]! - 1]!.length !== regions[labels[b]! - 1]!.length,
            );
        },
        propagate(ctx) {
            if (shapePairs(compiler.board).some((pair) => pair.same)) return false;
            if (hasFixedSize(compiler)) return ctx.board.edges.every((_, i) => ctx.join(i));
            const { roots } = ctx.regions;
            const known = new Map<number, number>();
            for (const [root, cells] of closedRegions(ctx)) known.set(root, cells.length);
            for (const [cell, root] of roots.entries()) {
                const size = areaAt(compiler, cell);
                if (size !== undefined) known.set(root, size);
            }
            // Adjacent fragments with equal final areas must belong to one region.
            for (const [i, { a, b }] of ctx.board.edges.entries()) {
                const u = roots[a]!,
                    v = roots[b]!;
                if (u !== v && known.has(u) && known.get(u) === known.get(v) && !ctx.join(i))
                    return false;
            }
            retainSupportedNeighbors(ctx);
            return true;
        },
    }),
);
