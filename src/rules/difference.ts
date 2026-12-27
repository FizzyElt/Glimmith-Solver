import { Schema } from "effect";

import { type Board, Separated } from "../engine/model.ts";
import { definePlugin, edgeFields } from "../engine/plugin.ts";
import { retainSupportedNeighbors } from "./adjacent-placements.ts";
import { closedRegions } from "./closed-regions.ts";

const differences = new WeakMap<Board, Map<number, number>>();

export const difference = definePlugin(
    "Difference",
    "clues",
    Schema.Struct({
        _tag: Schema.Literal("Difference"),
        ...edgeFields,
        value: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)),
    }),
    (data, compiler) => {
        const { board } = compiler;
        const index = compiler.edgeIndex(data);
        if (!compiler.claim("boundary-symbol:" + index, "Difference:" + data.value)) return;
        compiler.setEdge(index, Separated);
        const links = differences.get(board) ?? new Map<number, number>();
        links.set(index, data.value);
        if (links.size > 1) return;
        differences.set(board, links);
        compiler.addFact("HasDifference", true);
        return {
            validate({ labels, regions }) {
                for (const [i, value] of links) {
                    const { a, b } = board.edges[i]!;
                    const left = labels[a]!,
                        right = labels[b]!;
                    if (
                        left === right ||
                        Math.abs(regions[left - 1]!.length - regions[right - 1]!.length) !== value
                    )
                        return false;
                }
                return true;
            },
            allowsNeighbors(p, q) {
                const delta = Math.abs(p.cells.length - q.cells.length);
                for (const edge of p.boundary) {
                    const value = links.get(edge);
                    if (value !== undefined && value !== delta && q.boundary.includes(edge))
                        return false;
                }
                return true;
            },
            propagate(ctx) {
                if (ctx.candidates) {
                    if (!ctx.facts.AdjacentDifferentArea && !ctx.facts.HasInequality)
                        retainSupportedNeighbors(ctx);
                    return true;
                }
                const { roots, sizes } = ctx.regions;
                const closed = closedRegions(ctx);
                const possible = ctx.possibleRegions();
                const upper = (root: number) =>
                    closed.get(root)?.length ?? possible.sizes[possible.roots[root]!]!;
                for (const [i, value] of links) {
                    if (value === 0 ? ctx.facts.AdjacentDifferentArea : ctx.facts.UniformArea)
                        return false;
                    const { a, b } = board.edges[i]!;
                    const x = roots[a]!,
                        y = roots[b]!;
                    if (x === y) return false;
                    // Either side may be the larger region.
                    const fits = (large: number, small: number) =>
                        sizes[large]! <= upper(small) + value &&
                        sizes[small]! + value <= upper(large);
                    if (!fits(x, y) && !fits(y, x)) return false;
                }
                return true;
            },
        };
    },
);
