import { Schema } from "effect";

import { definePlugin } from "../engine/plugin.ts";
import { shapeKey } from "../shapes.ts";
import { closedRegions } from "./closed-regions.ts";

export const mismatch = definePlugin(
    "Mismatch",
    "rules",
    Schema.Struct({ _tag: Schema.Literal("Mismatch") }),
    () => ({
        validate({ regions, shapeOf }) {
            const keys = new Set(regions.map((region) => shapeOf(region[0]!)));
            return keys.size === regions.length;
        },
        propagate(ctx) {
            const { roots } = ctx.regions;
            const closed = closedRegions(ctx);
            const used = new Set<string>();
            for (const cells of closed.values()) {
                const key = shapeKey(cells, ctx.board.width);
                if (used.has(key)) return false;
                used.add(key);
            }
            if (ctx.candidates) {
                // Keep a closed region's own placement, but forbid reusing its shape elsewhere.
                ctx.retain((p) => !used.has(p.key) || closed.has(roots[p.cells[0]!]!));
                const areas = new Map<string, number>();
                for (const p of ctx.candidates) areas.set(p.key, p.cells.length);
                // Each distinct pool shape can contribute its area at most once.
                if (
                    [...areas.values()].reduce((sum, n) => sum + n, 0) <
                    ctx.board.active.filter(Boolean).length
                )
                    return false;
            }
            return true;
        },
    }),
);
