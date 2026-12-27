import { Schema } from "effect";

import { type Board, Separated } from "../engine/model.ts";
import { definePlugin, edgeFields } from "../engine/plugin.ts";
import { retainSupportedNeighbors } from "./adjacent-placements.ts";
import { propagateExact } from "./area.ts";
import { constrainLargePairs } from "./inequality-space.ts";
import { propagateRegionExits } from "./region-size.ts";

type Comparison = { large: number; small: number };
const comparisons = new WeakMap<Board, Map<number, Comparison>>();

export const inequality = definePlugin(
    "Inequality",
    "clues",
    Schema.Struct({ _tag: Schema.Literal("Inequality"), ...edgeFields }),
    (data, compiler) => {
        const { board } = compiler;
        const edge = compiler.edgeIndex(data);
        const forward = data.direction === "Right" || data.direction === "Down";
        if (!compiler.claim("boundary-symbol:" + edge, forward ? "Greater" : "Less")) return;
        compiler.setEdge(edge, Separated);
        const { a, b } = board.edges[edge]!;
        const links = comparisons.get(board) ?? new Map<number, Comparison>();
        links.set(edge, forward ? { large: a, small: b } : { large: b, small: a });
        if (links.size > 1) return;
        comparisons.set(board, links);
        compiler.addFact("HasInequality", true);
        return {
            probeEdges: true,
            areaComparisons: links,
            validate: ({ labels, regions }) =>
                [...links.values()].every(
                    ({ large, small }) =>
                        regions[labels[large]! - 1]!.length > regions[labels[small]! - 1]!.length,
                ),
            propagate(ctx) {
                if (ctx.candidates) {
                    // Differentiation already checks all registered neighbor constraints.
                    if (!ctx.facts.AdjacentDifferentArea) retainSupportedNeighbors(ctx);
                    return true;
                }
                const { roots, sizes } = ctx.regions;
                const possible = ctx.possibleRegions();
                const range = ctx.facts.AreaRange;
                const low = Array.from(sizes, (n) => Math.max(n, range?.min ?? 1));
                const high = possible.roots.map((r) =>
                    Math.min(possible.sizes[r]!, range?.max ?? Infinity),
                );
                // Regions on one strict path are distinct. Sibling paths may share
                // regions, so keep only the largest sum of lower bounds per endpoint.
                const total = ctx.facts.ActiveCells!;
                const sum = low.slice();
                const previous = new Int32Array(sizes.length).fill(-1);
                let full = -1;
                // Strict comparisons tighten both ends of a chain, regardless of clue order.
                for (let pass = 0; ; pass++) {
                    let changed = false;
                    for (const { large, small } of links.values()) {
                        const a = roots[large]!,
                            b = roots[small]!;
                        if (a === b || high[a]! <= low[b]!) return false;
                        if (low[a]! <= low[b]!) {
                            low[a] = low[b]! + 1;
                            changed = true;
                        }
                        const needed = sum[b]! + low[a]!;
                        if (needed > total) return false;
                        if (needed > sum[a]!) {
                            sum[a] = needed;
                            previous[a] = b;
                            if (needed === total) full = a;
                            changed = true;
                        }
                        if (high[b]! >= high[a]!) {
                            high[b] = high[a]! - 1;
                            changed = true;
                        }
                    }
                    if (!changed) break;
                    // A simple path has at most links.size edges. Further changes imply a cycle.
                    if (pass >= links.size) return false;
                }
                if (full !== -1) {
                    // No spare cells: every region on this path has its minimum area.
                    const required = new Map<number, number>();
                    for (let r = full; r !== -1; r = previous[r]!) required.set(r, low[r]!);
                    return propagateExact(ctx, required, [...required.values()]);
                }
                if (!constrainLargePairs(ctx, links.values(), possible, low)) return false;
                return propagateRegionExits(
                    ctx,
                    (r) => low[r]!,
                    (r) => high[r]!,
                );
            },
            allowsNeighbors(p, q) {
                for (const edge of p.boundary) {
                    const link = links.get(edge);
                    if (!link || !q.boundary.includes(edge)) continue;
                    if (
                        p.cells.includes(link.large)
                            ? p.cells.length <= q.cells.length
                            : q.cells.length <= p.cells.length
                    )
                        return false;
                }
                return true;
            },
        };
    },
);
