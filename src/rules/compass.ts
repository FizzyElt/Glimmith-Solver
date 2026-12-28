import { Schema } from "effect";

import type { KnownFacts } from "../inference/facts.ts";

import { incidentEdges } from "../engine/geometry.ts";
import { type Board, Joined, Separated, Unknown } from "../engine/model.ts";
import { definePlugin, edgeFields } from "../engine/plugin.ts";
import { localOptions } from "./area-options.ts";
import { compassCover } from "./compass-cover.ts";
import {
    type CompassEntry,
    type DirectionLimit,
    minimumArea,
    createEntry,
    boardAxisCounts,
    computeExcluded,
    regionCounter,
} from "./compass-limits.ts";

const count = Schema.optionalKey(Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)));
const countsSchema = Schema.Struct({ Up: count, Right: count, Down: count, Left: count });
export type CompassCounts = typeof countsSchema.Type;

function createCompassState(board: Board) {
    return {
        clues: new Map<number, CompassEntry>(),
        incident: incidentEdges(board),
        axes: boardAxisCounts(board),
    };
}
const compasses = new WeakMap<Board, ReturnType<typeof createCompassState>>();

export const compass = definePlugin(
    "Compass",
    "clues",
    Schema.Struct({
        _tag: Schema.Literal("Compass"),
        cell: edgeFields.cell,
        counts: countsSchema,
    }),
    ({ cell: [x, y], counts }, { board, claimSymbol }) => {
        const entry = createEntry(board, x, y, counts);
        const { cell, limits } = entry;
        if (x >= board.width || !board.active[cell]) throw new Error("Invalid Compass cell");
        claimSymbol(cell, "Compass");
        let state = compasses.get(board);
        if (!state) {
            state = createCompassState(board);
            compasses.set(board, state);
        }
        const { clues, incident, axes } = state;
        const first = !clues.size;
        clues.set(cell, entry);

        const matches = (cells: readonly number[]) =>
            limits.every(({ target, includes }) => cells.filter(includes).length === target);
        let exactCover: boolean | undefined;
        function exact(facts: KnownFacts) {
            return (exactCover ??=
                !!facts.OneSymbolPerRegion &&
                facts.SymbolCount === clues.size &&
                [...clues.values()].reduce((n, c) => n + minimumArea(c.counts), 0) ===
                    facts.ActiveCells);
        }

        return {
            fallbackPlacements(facts) {
                if (!first || !exact(facts)) return;
                const pool = [];
                for (const [i, { counts: c }] of clues) {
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
                if (!first || ctx.candidates) return true;
                const before = ctx.revision;
                const { roots } = ctx.regions;
                const N = roots.length;
                const members = ctx.regionMembers;
                const countInDir = regionCounter(ctx);

                const exitsByRoot = new Map<number, Map<number, number>>();
                const sepByRoot = new Map<number, Set<number>>();
                for (const [i, { a, b }] of board.edges.entries()) {
                    const ra = roots[a]!,
                        rb = roots[b]!;
                    if (ra === rb) continue;
                    if (ctx.edge(i) === Separated) {
                        let sa = sepByRoot.get(ra);
                        if (!sa) sepByRoot.set(ra, (sa = new Set()));
                        sa.add(rb);
                        let sb = sepByRoot.get(rb);
                        if (!sb) sepByRoot.set(rb, (sb = new Set()));
                        sb.add(ra);
                    } else {
                        let ea = exitsByRoot.get(ra);
                        if (!ea) exitsByRoot.set(ra, (ea = new Map()));
                        ea.set(rb, i);
                        let eb = exitsByRoot.get(rb);
                        if (!eb) exitsByRoot.set(rb, (eb = new Map()));
                        eb.set(ra, i);
                    }
                }

                const activeRoots = [...members.keys()];
                const seen = new Uint8Array(N);
                const forbiddenMark = new Int32Array(N);
                let stamp = 0;

                const owner = new Int32Array(N).fill(-1);
                if (ctx.facts.OneSymbolPerRegion)
                    for (const e of clues.values()) owner[roots[e.cell]!] = e.cell;
                // A new claim can block a path for an earlier compass.
                let changed;
                do {
                    changed = false;
                    for (const entry of clues.values()) {
                        if (!entry.limits.length) continue;
                        const root = roots[entry.cell]!;
                        stamp++;
                        entry.excluded ??= computeExcluded(board, axes, clues, entry);
                        for (const i of entry.excluded) forbiddenMark[roots[i]!] = stamp;
                        if (forbiddenMark[root] === stamp) {
                            entry.fails++;
                            return false;
                        }
                        const seps = sepByRoot.get(root);
                        if (seps) for (const r of seps) forbiddenMark[r] = stamp;

                        const unmet: DirectionLimit[] = [];
                        for (const lim of entry.limits) {
                            const own = countInDir(root, entry, lim);
                            const remaining = lim.target - own;
                            if (remaining < 0) {
                                entry.fails++;
                                return false;
                            }
                            if (remaining > 0) unmet.push(lim);
                            for (const r of activeRoots) {
                                if (r === root || forbiddenMark[r] === stamp) continue;
                                if (countInDir(r, entry, lim) > remaining) forbiddenMark[r] = stamp;
                            }
                        }

                        // Flood in layers by the number of additional cells in the
                        // counted half-plane. Entering any other cell costs zero.
                        const flood = (skip: number, limit?: DirectionLimit) => {
                            seen.fill(0);
                            const queue = members.get(root)!.slice();
                            for (const i of queue) seen[i] = 1;
                            const remaining = limit
                                ? limit.target - queue.filter(limit.includes).length
                                : 0;
                            let head = 0;
                            for (let cost = 0; head < queue.length; cost++) {
                                const next: number[] = [];
                                while (head < queue.length) {
                                    const a = queue[head++]!;
                                    for (const edge of incident[a]!) {
                                        const e = board.edges[edge]!;
                                        const b = e.a === a ? e.b : e.a;
                                        const rb = roots[b]!;
                                        if (
                                            seen[b] ||
                                            rb === skip ||
                                            forbiddenMark[rb] === stamp ||
                                            ctx.edge(edge) === Separated
                                        )
                                            continue;
                                        if (limit?.includes(b)) {
                                            if (cost === remaining) continue;
                                            next.push(b);
                                        } else queue.push(b);
                                        seen[b] = 1;
                                    }
                                }
                                queue.push(...next);
                            }
                            return queue;
                        };
                        if (ctx.facts.OneSymbolPerRegion) {
                            for (const r of activeRoots)
                                if (owner[r] !== -1 && owner[r] !== entry.cell)
                                    forbiddenMark[r] = stamp;
                            for (const limit of unmet) {
                                flood(-1, limit);
                                for (const r of activeRoots) if (!seen[r]) forbiddenMark[r] = stamp;
                            }
                        }
                        const exits = exitsByRoot.get(root);
                        if (exits) {
                            for (const [r, i] of exits) {
                                if (forbiddenMark[r] !== stamp) continue;
                                if (!ctx.separate(i)) {
                                    entry.fails++;
                                    return false;
                                }
                            }
                        }
                        if (!unmet.length) continue;

                        const reachable = (skip = -1) => {
                            const queue = flood(skip);
                            return unmet.every(
                                ({ includes, target }) => queue.filter(includes).length >= target,
                            );
                        };
                        if (!reachable()) {
                            entry.fails++;
                            return false;
                        }
                        if (ctx.facts.OneSymbolPerRegion) {
                            // Skipping a mandatory component leaves too few cells for this
                            // clue. Reserve it even if it is not adjacent to the compass.
                            const candidates = activeRoots.filter((r) => seen[r] && r !== root);
                            // Bound the quadratic cost of probing nonadjacent components.
                            if (candidates.length <= 64)
                                for (const r of candidates)
                                    if (owner[r] === -1 && !reachable(r)) {
                                        owner[r] = entry.cell;
                                        changed = true;
                                    }
                        }
                        if (exits) {
                            for (const [r, i] of exits) {
                                if (forbiddenMark[r] === stamp || ctx.edge(i) !== Unknown) continue;
                                if (!reachable(r)) {
                                    if (!ctx.join(i)) {
                                        entry.fails++;
                                        return false;
                                    }
                                    return true;
                                }
                            }
                        }
                    }
                    if (changed) {
                        for (const [i, { a, b }] of board.edges.entries()) {
                            const x = owner[roots[a]!]!,
                                y = owner[roots[b]!]!;
                            if (x < 0 || y < 0) continue;
                            if (x === y ? !ctx.join(i) : !ctx.separate(i)) return false;
                        }
                        if (ctx.revision !== before) return true;
                    }
                } while (changed);
                if (
                    ctx.revision === before &&
                    ctx.facts.OneSymbolPerRegion &&
                    ctx.facts.SymbolCount === clues.size &&
                    !compassCover(ctx, clues, incident, exact(ctx.facts))
                )
                    return false;
                return true;
            },
            *suggest(ctx) {
                if (!first) return;
                const { roots } = ctx.regions;
                const members = ctx.regionMembers;
                const exitsByRoot = new Map<number, number[]>();
                for (const [edge, { a, b }] of board.edges.entries()) {
                    if (ctx.edge(edge) !== Unknown) continue;
                    const ra = roots[a]!,
                        rb = roots[b]!;
                    if (ra === rb) continue;
                    for (const r of [ra, rb]) {
                        let list = exitsByRoot.get(r);
                        if (!list) {
                            list = [];
                            exitsByRoot.set(r, list);
                        }
                        list.push(edge);
                    }
                }
                let bestExits: number[] | undefined;
                let bestScore = Infinity;
                for (const entry of clues.values()) {
                    if (!entry.limits.length) continue;
                    const r = roots[entry.cell]!;
                    const cells = members.get(r)!;
                    const unmet = entry.limits.some(
                        ({ target, includes }) => cells.filter(includes).length < target,
                    );
                    if (!unmet) continue;
                    const exits = exitsByRoot.get(r);
                    if (!exits?.length) continue;
                    const score = exits.length / (entry.fails + 1);
                    if (score < bestScore) {
                        bestScore = score;
                        bestExits = exits;
                    }
                }
                if (!bestExits) return;
                for (const edge of bestExits) {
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
