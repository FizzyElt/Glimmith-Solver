import { Schema } from "effect";

import { Unknown } from "../engine/model.ts";
import { definePlugin, positive } from "../engine/plugin.ts";
export const regionSize = definePlugin(
    "RegionSize",
    "rules",
    Schema.Struct({ _tag: Schema.Literal("RegionSize"), size: positive }),
    ({ size: target }) => ({
        acceptsPlacement: (c) => c.cells.length === target,
        validate: ({ regions }) => regions.every((region) => region.length === target),
        propagate(ctx) {
            const p = ctx.board;
            const { roots, sizes } = ctx.regions;
            if (sizes.some((n) => n > target)) return false;
            const exits = new Int32Array(roots.length);
            const last = new Int32Array(roots.length);
            for (const [i, { a, b }] of p.edges.entries()) {
                if (ctx.edge(i) !== Unknown) continue;
                const x = roots[a]!,
                    y = roots[b]!;
                if (x === y) continue;
                if (sizes[x]! + sizes[y]! > target) {
                    if (!ctx.separate(i)) return false;
                    continue;
                }
                exits[x] = exits[x]! + 1;
                exits[y] = exits[y]! + 1;
                last[x] = last[y] = i;
            }
            // No final region can cross the perimeter of a possible component.
            const possible = ctx.possibleRegions();
            if (possible.sizes.some((n) => n % target !== 0)) return false;
            for (const [i, n] of sizes.entries()) {
                if (n === 0 || n === target) continue;
                if (exits[i] === 0) return false;
                if (exits[i] === 1 && !ctx.join(last[i]!)) return false;
            }
            for (const [i, { a }] of p.edges.entries()) {
                if (ctx.edge(i) === Unknown && possible.sizes[possible.roots[a]!] === target) {
                    if (!ctx.join(i)) return false;
                }
            }
            return true;
        },
    }),
);
