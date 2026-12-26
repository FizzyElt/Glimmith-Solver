import { Schema } from "effect";

import { Joined, Separated, Unknown } from "../engine/model.ts";
import { definePlugin } from "../engine/plugin.ts";
import { compilePool, regionKey } from "../shapes.ts";
import { placementBranch } from "./placement-branch.ts";
export const shapePool = definePlugin(
    "ShapePool",
    "rules",
    Schema.Struct({
        _tag: Schema.Literal("ShapePool"),
        shapes: Schema.Array(Schema.Array(Schema.String)),
    }),
    ({ shapes }, { board: p }) => {
        const pool = compilePool(shapes, p.width, p.height, p.active, p.edges);
        return {
            placements: pool.placements,
            *suggest(ctx) {
                // Every active cell must be covered by exactly one surviving placement.
                const byCell = p.active.map((): typeof pool.placements => []);
                for (const placement of ctx.candidates!)
                    for (const cell of placement.cells) byCell[cell]!.push(placement);
                for (const options of byCell) {
                    if (options.length > 1) yield { branches: options.map(placementBranch) };
                }
            },
            validate: ({ regions }) =>
                regions.every((region) => pool.keys.has(regionKey(region, p.width))),
            propagate(ctx) {
                const covers = new Uint32Array(p.active.length);
                const together = new Uint32Array(p.edges.length);
                ctx.retain(
                    ({ inside, boundary }) =>
                        !inside.some((i) => ctx.edge(i) === Separated) &&
                        !boundary.some((i) => ctx.edge(i) === Joined),
                );
                for (const { cells, inside } of ctx.candidates!) {
                    for (const c of cells) covers[c] = covers[c]! + 1;
                    for (const i of inside) together[i] = together[i]! + 1;
                }
                if (p.active.some((active, c) => active && !covers[c])) return false;
                for (const [i, { a, b }] of p.edges.entries()) {
                    if (ctx.edge(i) !== Unknown) continue;
                    if (!together[i]) {
                        if (!ctx.separate(i)) return false;
                    }
                    // If every placement covering either endpoint contains both, they must join.
                    else if (together[i] === covers[a] || together[i] === covers[b]) {
                        if (!ctx.join(i)) return false;
                    }
                }
                return true;
            },
        };
    },
);
