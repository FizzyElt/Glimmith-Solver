import { Schema } from "effect";

import { incidentEdges } from "../engine/geometry.ts";
import { type Board, Joined, Separated, Unknown } from "../engine/model.ts";
import { definePlugin, edgeFields } from "../engine/plugin.ts";

const count = Schema.optionalKey(Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)));
const countsSchema = Schema.Struct({ Up: count, Right: count, Down: count, Left: count });
export type CompassCounts = typeof countsSchema.Type;

const incidents = new WeakMap<Board, ReturnType<typeof incidentEdges>>();

export const compass = definePlugin(
    "Compass",
    "clues",
    Schema.Struct({
        _tag: Schema.Literal("Compass"),
        cell: edgeFields.cell,
        counts: countsSchema,
    }),
    ({ cell: [x, y], counts }, { board, claimSymbol }) => {
        const cell = y * board.width + x;
        if (x >= board.width || !board.active[cell]) throw new Error("Invalid Compass cell");
        claimSymbol(cell, "Compass");
        if (!Object.keys(counts).length) return;
        const incident = incidents.get(board) ?? incidentEdges(board);
        incidents.set(board, incident);

        // Each direction covers an entire half-plane, including diagonal cells.
        const tests = {
            Up: (i: number) => i < y * board.width,
            Down: (i: number) => i >= (y + 1) * board.width,
            Left: (i: number) => i % board.width < x,
            Right: (i: number) => i % board.width > x,
        };
        const limits = (Object.keys(counts) as (keyof CompassCounts)[]).map((key) => ({
            target: counts[key]!,
            includes: tests[key],
        }));
        const matches = (cells: readonly number[]) =>
            limits.every(({ target, includes }) => cells.filter(includes).length === target);
        return {
            validate: ({ labels, regions }) => matches(regions[labels[cell]! - 1]!),
            acceptsPlacement: ({ cells }) => !cells.includes(cell) || matches(cells),
            propagate(ctx) {
                const { roots } = ctx.regions;
                const root = roots[cell]!;
                const forbidden = new Set<number>();
                const unmet: typeof limits = [];
                for (const { target, includes } of limits) {
                    const totals = new Map<number, number>();
                    for (let i = 0; i < roots.length; i++) {
                        if (!board.active[i] || !includes(i)) continue;
                        const r = roots[i]!;
                        totals.set(r, (totals.get(r) ?? 0) + 1);
                    }
                    const remaining = target - (totals.get(root) ?? 0);
                    if (remaining < 0) return false;
                    if (remaining > 0) unmet.push({ target, includes });
                    for (const [r, n] of totals) if (r !== root && n > remaining) forbidden.add(r);
                }
                const exits = new Map<number, number>();
                for (const [i, { a, b }] of board.edges.entries()) {
                    if ((roots[a] === root) === (roots[b] === root)) continue;
                    const other = roots[a] === root ? roots[b]! : roots[a]!;
                    if (ctx.edge(i) === Separated) forbidden.add(other);
                    else exits.set(other, i);
                }
                for (const [r, i] of exits) {
                    if (!forbidden.has(r)) continue;
                    if (!ctx.separate(i)) return false;
                    exits.delete(r);
                }
                if (!unmet.length) return true;
                // An adjacent component is mandatory if omitting it cuts off too many cells.
                function reachable(skip?: number) {
                    const seen = new Uint8Array(roots.length);
                    seen[cell] = 1;
                    const queue = [cell];
                    for (const a of queue) {
                        for (const edge of incident[a]!) {
                            const e = board.edges[edge]!;
                            const b = e.a === a ? e.b : e.a;
                            if (
                                seen[b] ||
                                roots[b] === skip ||
                                forbidden.has(roots[b]!) ||
                                ctx.edge(edge) === Separated
                            )
                                continue;
                            seen[b] = 1;
                            queue.push(b);
                        }
                    }
                    return unmet.every(
                        ({ includes, target }) => queue.filter(includes).length >= target,
                    );
                }
                if (!reachable()) return false;
                for (const [r, i] of exits) if (!reachable(r) && !ctx.join(i)) return false;
                return true;
            },
            *suggest(ctx) {
                const { roots } = ctx.regions;
                const root = roots[cell]!;
                const cells = Array.from(roots.keys()).filter((i) => roots[i] === root);
                if (matches(cells)) return;
                for (const [edge, { a, b }] of board.edges.entries()) {
                    if (ctx.edge(edge) !== Unknown || (roots[a] === root) === (roots[b] === root))
                        continue;
                    yield {
                        branches: ([Separated, Joined] as const).map((value) => ({
                            assignments: [{ edge, value }],
                        })),
                    };
                }
            },
        };
    },
);
