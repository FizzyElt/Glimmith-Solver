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
const axisCounts = new WeakMap<
    Board,
    {
        rows: Int32Array;
        cols: Int32Array;
        prefixRow: Int32Array;
        prefixCol: Int32Array;
        total: number;
    }
>();

function boardAxisCounts(board: Board) {
    let info = axisCounts.get(board);
    if (info) return info;
    const rows = new Int32Array(board.height);
    const cols = new Int32Array(board.width);
    let total = 0;
    for (let y = 0; y < board.height; y++) {
        for (let x = 0; x < board.width; x++) {
            if (!board.active[y * board.width + x]) continue;
            rows[y]!++;
            cols[x]!++;
            total++;
        }
    }
    const prefixRow = new Int32Array(board.height + 1);
    for (let y = 0; y < board.height; y++) prefixRow[y + 1] = prefixRow[y]! + rows[y]!;
    const prefixCol = new Int32Array(board.width + 1);
    for (let x = 0; x < board.width; x++) prefixCol[x + 1] = prefixCol[x]! + cols[x]!;
    info = { rows, cols, prefixRow, prefixCol, total };
    axisCounts.set(board, info);
    return info;
}

function maximumArea(board: Board, cell: number, c: CompassCounts) {
    const { rows, cols, prefixRow, prefixCol, total } = boardAxisCounts(board);
    const x = cell % board.width,
        y = Math.floor(cell / board.width);
    const maxV = (c.Up ?? prefixRow[y]!) + rows[y]! + (c.Down ?? total - prefixRow[y + 1]!);
    const maxH = (c.Left ?? prefixCol[x]!) + cols[x]! + (c.Right ?? total - prefixCol[x + 1]!);
    return Math.min(maxV, maxH);
}

interface CompassEntry {
    readonly cell: number;
    readonly x: number;
    readonly y: number;
    readonly counts: CompassCounts;
    readonly limits: readonly {
        key: keyof CompassCounts;
        target: number;
        includes: (i: number) => boolean;
    }[];
    excluded?: number[];
    fails: number;
}

const compassEntries = new WeakMap<Board, CompassEntry[]>();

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
            key,
            target: counts[key]!,
            includes: tests[key],
        }));
        const entries = compassEntries.get(board) ?? [];
        entries.push({ cell, x, y, counts, limits, fails: 0 });
        compassEntries.set(board, entries);

        const matches = (cells: readonly number[]) =>
            limits.every(({ target, includes }) => cells.filter(includes).length === target);
        let exactCover: boolean | undefined;
        function exact(facts: KnownFacts) {
            return (exactCover ??=
                !!facts.OneSymbolPerRegion &&
                facts.SymbolCount === clues.size &&
                [...clues.values()].reduce((n, c) => n + minimumArea(c), 0) === facts.ActiveCells);
        }

        const axes = boardAxisCounts(board);
        function computeExcluded(entry: CompassEntry) {
            const { x: cx, y: cy, counts: c } = entry;
            const minSelf = minimumArea(c);
            const maxSelf = maximumArea(board, entry.cell, c);
            const fails = (
                n: number | undefined,
                m: number | undefined,
                distance: number,
                stripMax: number,
            ) => {
                if (n === undefined) return false;
                if (distance > 0) {
                    if (n < distance + (m ?? 0)) return true;
                    return m !== undefined && n - m > stripMax;
                }
                if (m === undefined) return false;
                return distance === 0 ? n !== m : m < n - distance;
            };
            const list: number[] = [];
            for (let i = 0; i < board.active.length; i++) {
                if (!board.active[i]) continue;
                const ox = i % board.width,
                    oy = Math.floor(i / board.width);
                const dx = ox - cx,
                    dy = oy - cy;
                const other = clues.get(i);
                const stripUp = dy < 0 ? axes.prefixRow[cy]! - axes.prefixRow[oy]! : 0;
                const stripDown = dy > 0 ? axes.prefixRow[oy + 1]! - axes.prefixRow[cy + 1]! : 0;
                const stripLeft = dx < 0 ? axes.prefixCol[cx]! - axes.prefixCol[ox]! : 0;
                const stripRight = dx > 0 ? axes.prefixCol[ox + 1]! - axes.prefixCol[cx + 1]! : 0;
                if (
                    fails(c.Up, other?.Up, -dy, stripUp) ||
                    fails(c.Down, other?.Down, dy, stripDown) ||
                    fails(c.Left, other?.Left, -dx, stripLeft) ||
                    fails(c.Right, other?.Right, dx, stripRight)
                ) {
                    list.push(i);
                    continue;
                }
                if (!other) continue;
                const maxBoth = Math.min(maxSelf, maximumArea(board, i, other));
                if (
                    minSelf > maxBoth ||
                    minimumArea(other) > maxBoth ||
                    (dy < 0 && (c.Down ?? 0) + (other.Up ?? 0) - dy + 1 > maxBoth) ||
                    (dy > 0 && (c.Up ?? 0) + (other.Down ?? 0) + dy + 1 > maxBoth) ||
                    (dx < 0 && (c.Right ?? 0) + (other.Left ?? 0) - dx + 1 > maxBoth) ||
                    (dx > 0 && (c.Left ?? 0) + (other.Right ?? 0) + dx + 1 > maxBoth)
                )
                    list.push(i);
            }
            return list;
        }

        let entryByCell: Map<number, CompassEntry> | undefined;
        const recordFail = (c: number) => {
            entryByCell ??= new Map(entries.map((e) => [e.cell, e]));
            const e = entryByCell.get(c);
            if (e) e.fails++;
        };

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
                if (!first || ctx.candidates) return true;
                const before = ctx.revision;
                const { roots, sizes } = ctx.regions;
                const N = roots.length;
                const members = new Map<number, number[]>();
                const minX = new Int32Array(N).fill(board.width);
                const maxX = new Int32Array(N).fill(-1);
                const minY = new Int32Array(N).fill(board.height);
                const maxY = new Int32Array(N).fill(-1);
                for (let i = 0; i < N; i++) {
                    if (!board.active[i]) continue;
                    const r = roots[i]!;
                    let list = members.get(r);
                    if (!list) {
                        list = [];
                        members.set(r, list);
                    }
                    list.push(i);
                    const ix = i % board.width,
                        iy = Math.floor(i / board.width);
                    if (ix < minX[r]!) minX[r] = ix;
                    if (ix > maxX[r]!) maxX[r] = ix;
                    if (iy < minY[r]!) minY[r] = iy;
                    if (iy > maxY[r]!) maxY[r] = iy;
                }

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

                const countInDir = (
                    r: number,
                    key: keyof CompassCounts,
                    cx: number,
                    cy: number,
                ) => {
                    if (key === "Up") {
                        if (minY[r]! >= cy) return 0;
                        if (maxY[r]! < cy) return sizes[r]!;
                        let n = 0;
                        for (const i of members.get(r)!) if (i < cy * board.width) n++;
                        return n;
                    }
                    if (key === "Down") {
                        if (maxY[r]! <= cy) return 0;
                        if (minY[r]! > cy) return sizes[r]!;
                        let n = 0;
                        for (const i of members.get(r)!) if (i >= (cy + 1) * board.width) n++;
                        return n;
                    }
                    if (key === "Left") {
                        if (minX[r]! >= cx) return 0;
                        if (maxX[r]! < cx) return sizes[r]!;
                        let n = 0;
                        for (const i of members.get(r)!) if (i % board.width < cx) n++;
                        return n;
                    }
                    if (maxX[r]! <= cx) return 0;
                    if (minX[r]! > cx) return sizes[r]!;
                    let n = 0;
                    for (const i of members.get(r)!) if (i % board.width > cx) n++;
                    return n;
                };

                const activeRoots = [...members.keys()];
                const seen = new Uint8Array(N);
                const forbiddenMark = new Int32Array(N);
                let stamp = 0;

                const owner = new Int32Array(N).fill(-1);
                if (ctx.facts.OneSymbolPerRegion)
                    for (const e of entries) owner[roots[e.cell]!] = e.cell;
                // A new claim can block a path for an earlier compass.
                let changed;
                do {
                    changed = false;
                    for (const entry of entries) {
                        if (!entry.limits.length) continue;
                        const root = roots[entry.cell]!;
                        stamp++;
                        entry.excluded ??= computeExcluded(entry);
                        for (const i of entry.excluded) forbiddenMark[roots[i]!] = stamp;
                        if (forbiddenMark[root] === stamp) {
                            entry.fails++;
                            return false;
                        }
                        const seps = sepByRoot.get(root);
                        if (seps) for (const r of seps) forbiddenMark[r] = stamp;

                        const unmet: (typeof entry.limits)[number][] = [];
                        for (const lim of entry.limits) {
                            const own = countInDir(root, lim.key, entry.x, entry.y);
                            const remaining = lim.target - own;
                            if (remaining < 0) {
                                entry.fails++;
                                return false;
                            }
                            if (remaining > 0) unmet.push(lim);
                            for (const r of activeRoots) {
                                if (r === root || forbiddenMark[r] === stamp) continue;
                                if (countInDir(r, lim.key, entry.x, entry.y) > remaining)
                                    forbiddenMark[r] = stamp;
                            }
                        }

                        // Flood in layers by the number of additional cells in the
                        // counted half-plane. Entering any other cell costs zero.
                        const flood = (skip: number, limit?: (typeof unmet)[number]) => {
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
                    !compassCover(ctx, clues, incident, exact(ctx.facts), recordFail)
                )
                    return false;
                return true;
            },
            *suggest(ctx) {
                if (!first) return;
                const { roots } = ctx.regions;
                const members = new Map<number, number[]>();
                for (let i = 0; i < board.active.length; i++) {
                    if (!board.active[i]) continue;
                    const r = roots[i]!;
                    let list = members.get(r);
                    if (!list) {
                        list = [];
                        members.set(r, list);
                    }
                    list.push(i);
                }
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
                for (const entry of entries) {
                    if (!entry.limits.length) continue;
                    const r = roots[entry.cell]!;
                    const cells = members.get(r)!;
                    let unmet = 0;
                    for (const { target, includes } of entry.limits) {
                        const need = target - cells.filter(includes).length;
                        if (need > 0) unmet += need;
                    }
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
