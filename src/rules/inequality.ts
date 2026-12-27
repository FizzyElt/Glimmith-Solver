import { Schema } from "effect";

import { type Board, Separated } from "../engine/model.ts";
import { definePlugin, edgeFields } from "../engine/plugin.ts";
import { retainSupportedNeighbors } from "./adjacent-placements.ts";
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
                        if (high[b]! >= high[a]!) {
                            high[b] = high[a]! - 1;
                            changed = true;
                        }
                    }
                    if (!changed) break;
                    // A simple path has at most links.size edges. Further changes imply a cycle.
                    if (pass >= links.size) return false;
                }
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
