import { Schema } from "effect";

import { definePlugin } from "../engine/plugin.ts";
import { shapeKey } from "../shapes.ts";
import { localOptions } from "./area-options.ts";
import { closedRegions } from "./closed-regions.ts";
import { inferMatchPlacements } from "./match-placements.ts";
import { propagateBounds } from "./region-size.ts";
import { copies } from "./shape-pair.ts";

export const match = definePlugin(
    "Match",
    "rules",
    Schema.Struct({ _tag: Schema.Literal("Match") }),
    (_, compiler) => {
        compiler.addFact("UniformShape", true);
        const { board } = compiler;
        const count = board.active.filter(Boolean).length;
        const local = localOptions(board);
        return {
            validate({ regions, shapeOf }) {
                const key = shapeOf(regions[0]![0]!);
                return regions.every((cells) => shapeOf(cells[0]!) === key);
            },
            fallbackPlacements(facts, initialContext) {
                // One piece fixes the orientations available everywhere, even on other islands.
                const piece = local.pieces.values().next().value?.[0];
                const size = facts.FixedArea;
                if (piece) {
                    if (8 * count * piece.cells.length <= 250_000)
                        return copies(board, piece.cells);
                    return;
                }
                const infer = () => {
                    if (count > 128) return;
                    const ctx = initialContext();
                    return ctx ? inferMatchPlacements(ctx) : [];
                };
                if (!size) return infer();
                // Every tiling covers the first active cell. Its possible regions
                // represent all shapes that could tile this board, up to symmetry.
                const options = local.around(board.active.indexOf(true), size);
                if (!options) return infer();
                const shapes = new Map(options.map((p) => [p.key, p.cells]));
                // Each shape has at most eight orientations per active cell.
                // Fall back as a whole if building the complete pool is too expensive.
                if (8 * count * size * shapes.size > 250_000) return infer();
                return [...shapes.values()].flatMap((cells) => copies(board, cells));
            },
            propagate(ctx) {
                let size = ctx.facts.FixedArea;
                let key = ctx.facts.FixedShape;
                for (const cells of closedRegions(ctx).values()) {
                    const k = shapeKey(cells, board.width);
                    if ((key && key !== k) || (size && size !== cells.length)) return false;
                    key = k;
                    size = cells.length;
                }
                if (size && (count % size || !propagateBounds(ctx, size, size))) return false;
                if (ctx.candidates) {
                    // A single shape must have surviving placements covering every active cell.
                    const coverage = new Map<string, Set<number>>();
                    for (const p of ctx.candidates) {
                        if (
                            (key && p.key !== key) ||
                            (size && size !== p.cells.length) ||
                            count % p.cells.length
                        )
                            continue;
                        if (!coverage.has(p.key)) coverage.set(p.key, new Set());
                        const cells = coverage.get(p.key)!;
                        for (const c of p.cells) cells.add(c);
                    }
                    ctx.retain((p) => coverage.get(p.key)?.size === count);
                    if (!ctx.candidates.length) return false;
                }
                return true;
            },
        };
    },
);
