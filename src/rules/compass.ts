import { Schema } from "effect";

import type { KnownFacts } from "../inference/facts.ts";

import { incidentEdges } from "../engine/geometry.ts";
import { type Board, Joined, Separated, Unknown } from "../engine/model.ts";
import { definePlugin, edgeFields } from "../engine/plugin.ts";
import { localOptions } from "./area-options.ts";
import { compassCover, minimumArea } from "./compass-cover.ts";

const count = Schema.optionalKey(Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)));
const countsSchema = Schema.Struct({ Up: count, Right: count, Down: count, Left: count });
export type CompassCounts = typeof countsSchema.Type;

const compasses = new WeakMap<Board, Map<number, CompassCounts>>();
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
        const clues = compasses.get(board) ?? new Map<number, CompassCounts>();
        const first = !clues.size;
        clues.set(cell, counts);
        compasses.set(board, clues);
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
        // A path between two cells must visit every intervening row and
        // column. Two counts facing the same way must include that strip.
        let excluded: number[] | undefined;
        function incompatible(i: number) {
            const dx = (i % board.width) - x;
            const dy = Math.floor(i / board.width) - y;
            const other = clues.get(i);
            const fails = (n: number | undefined, m: number | undefined, distance: number) => {
                if (n === undefined) return false;
                if (distance > 0) return n < distance + (m ?? 0);
                if (m === undefined) return false;
                return distance === 0 ? n !== m : m < n - distance;
            };
            return (
                fails(counts.Up, other?.Up, -dy) ||
                fails(counts.Down, other?.Down, dy) ||
                fails(counts.Left, other?.Left, -dx) ||
                fails(counts.Right, other?.Right, dx)
            );
        }
        const matches = (cells: readonly number[]) =>
            limits.every(({ target, includes }) => cells.filter(includes).length === target);
        let exactCover: boolean | undefined;
        function exact(facts: KnownFacts) {
            return (exactCover ??=
                !!facts.OneSymbolPerRegion &&
                facts.SymbolCount === clues.size &&
                [...clues.values()].reduce((n, c) => n + minimumArea(c), 0) === facts.ActiveCells);
        }
        return {
            fallbackPlacements(facts) {
                if (!first || !exact(facts)) return;
                const pool = [];
                for (const [i, c] of clues) {
                    const size = minimumArea(c);
                    if (size > 6) return;
                    const options = localOptions(board).around(i, size);
                    if (!options) return;
                    pool.push(...options);
                }
                return pool;
            },
            validate: ({ labels, regions }) => matches(regions[labels[cell]! - 1]!),
            acceptsPlacement: ({ cells }) => !cells.includes(cell) || matches(cells),
            propagate(ctx) {
                if (
                    first &&
                    !ctx.candidates &&
                    exact(ctx.facts) &&
                    !compassCover(ctx, clues, incident)
                )
                    return false;
                if (!limits.length || ctx.candidates) return true;
                const { roots } = ctx.regions;
                const root = roots[cell]!;
                const forbidden = new Set<number>();
                excluded ??= Array.from(roots.keys()).filter(
                    (i) => board.active[i] && incompatible(i),
                );
                for (const i of excluded) forbidden.add(roots[i]!);
                if (forbidden.has(root)) return false;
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
                        branches: ([Joined, Separated] as const).map((value) => ({
                            assignments: [{ edge, value }],
                        })),
                    };
                }
            },
        };
    },
);
