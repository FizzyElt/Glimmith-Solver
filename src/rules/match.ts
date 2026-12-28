import { Schema } from "effect";

import type { BranchContext } from "../engine/branches.ts";

import { Joined, Separated, Unknown } from "../engine/model.ts";
import { definePlugin } from "../engine/plugin.ts";
import { shapeKey, type Placement } from "../shapes.ts";
import { localOptions } from "./area-options.ts";
import { closedRegions } from "./closed-regions.ts";
import { inferMatchPlacements } from "./match-placements.ts";
import { compatiblePlacement, forceCommonEdges, placementBranch } from "./placement-branch.ts";
import { placementsByCell } from "./placement-cover.ts";
import { propagateBounds } from "./region-size.ts";
import { copies } from "./shape-pair.ts";
import { twinPlacements } from "./twin-placements.ts";

export const match = definePlugin(
    "Match",
    "rules",
    Schema.Struct({ _tag: Schema.Literal("Match") }),
    (_, compiler) => {
        compiler.addFact("UniformShape", true);
        const { board } = compiler;
        const count = board.active.filter(Boolean).length;
        const local = localOptions(board);
        const known = new WeakMap<BranchContext, Placement[][]>();
        return {
            *suggest(ctx) {
                if (ctx.candidates || count > 128) return;
                const fixed = known.get(ctx);
                if (fixed) {
                    const best = fixed
                        .filter((options) => options.length > 1)
                        .sort((a, b) => a.length - b.length)[0];
                    if (best && best.length <= 64)
                        yield { preferred: true, branches: best.map(placementBranch) };
                    return;
                }
                // Before the shape is known, small divisors are hints only.
                // Try one edge of a promising placement, retaining its opposite.
                const tried = new Set<string>();
                for (let size = 1; size <= 5; size++) {
                    if (count % size) continue;
                    for (const p of local.around(board.active.indexOf(true), size) ?? []) {
                        if (tried.has(p.key) || !compatiblePlacement(ctx, p)) continue;
                        tried.add(p.key);
                        const byCell = placementsByCell(
                            board,
                            copies(board, p.cells).filter((q) => compatiblePlacement(ctx, q)),
                        );
                        if (board.active.some((on, i) => on && !byCell[i]!.length)) continue;
                        const best = byCell
                            .filter((opts) => opts.length)
                            .sort((a, b) => a.length - b.length)[0]!;
                        const next = placementBranch(best[0]!).assignments.find(
                            (a) => ctx.edge(a.edge) === Unknown,
                        );
                        if (!next) continue;
                        const opposite = next.value === Joined ? Separated : Joined;
                        yield {
                            preferred: true,
                            branches: [
                                { assignments: [{ edge: next.edge, value: opposite }] },
                                { assignments: [next] },
                            ],
                        };
                        return;
                    }
                }
            },
            validate({ regions, shapeOf }) {
                const key = shapeOf(regions[0]![0]!);
                return regions.every((cells) => shapeOf(cells[0]!) === key);
            },
            fallbackPlacements(facts, initialContext) {
                // One piece fixes the orientations available everywhere, even on other islands.
                const piece = local.pieces.values().next().value?.[0];
                const size = facts.FixedArea;
                if (facts.RegionCount === 2 && board.active.length <= 256) {
                    const ctx = initialContext();
                    if (!ctx) return [];
                    const pool = twinPlacements(board, ctx, board.active.indexOf(true));
                    if (pool) return pool;
                }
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
                let seed: number[] | undefined;
                for (const cells of closedRegions(ctx).values()) {
                    const k = shapeKey(cells, board.width);
                    if ((key && key !== k) || (size && size !== cells.length)) return false;
                    key = k;
                    size = cells.length;
                    seed ??= cells;
                }
                if (size && (count % size || !propagateBounds(ctx, size, size))) return false;
                // A closed region fixes the shape even when no pool was available at decode time.
                if (!ctx.candidates && seed && 8 * count * seed.length <= 250_000) {
                    const placements = copies(board, seed).filter((p) =>
                        compatiblePlacement(ctx, p),
                    );
                    const byCell = placementsByCell(board, placements);
                    known.set(ctx, byCell);
                    return board.active.every((on, i) => !on || forceCommonEdges(ctx, byCell[i]!));
                }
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
