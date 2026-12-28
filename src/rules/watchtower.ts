import { Schema } from "effect";

import type { SolverContext } from "../engine/context.ts";

import { type Board, Separated } from "../engine/model.ts";
import { definePlugin, edgeFields } from "../engine/plugin.ts";
import { towerCovers, type Tower } from "./tower-cover.ts";

const towers = new WeakMap<Board, Tower[]>();
const twoRegionSquares = new WeakMap<Board, number[][]>();
export function towerSquares(board: Board): readonly number[][] {
    return twoRegionSquares.get(board) ?? [];
}

export function touchingCells(
    x: number,
    y: number,
    width: number,
    active: (x: number, y: number) => boolean,
) {
    const cells: number[] = [];
    for (const row of [y - 1, y])
        for (const col of [x - 1, x])
            if (col >= 0 && col < width && row >= 0 && active(col, row))
                cells.push(row * width + col);
    return cells;
}

// Canonical region labels in first-appearance order. Diagonals may connect elsewhere.
function partitions(size: number, count: number) {
    const results: number[][] = [];
    function visit(labels: number[], used: number) {
        if (labels.length === size) {
            if (used === count) results.push(labels);
            return;
        }
        for (let i = 0; i < Math.min(count, used + 1); i++)
            visit([...labels, i], Math.max(used, i + 1));
    }
    visit([], 0);
    return results;
}

// A group consisting only of two diagonal cells must connect away from the
// vertex. Exclude other groups and fragments cut off from either endpoint.
function canConnect(ctx: SolverContext, cells: number[], a: number, b: number) {
    const { roots } = ctx.regions;
    const x = roots[a]!,
        y = roots[b]!;
    const blocked = new Set(cells.filter((c) => c !== a && c !== b).map((c) => roots[c]!));
    const neighbors = ctx.board.active.map((): number[] => []);
    for (const [i, e] of ctx.board.edges.entries()) {
        const u = roots[e.a]!,
            v = roots[e.b]!;
        if (u === v) continue;
        if (ctx.edge(i) === Separated) {
            if (x === u || y === u) blocked.add(v);
            if (x === v || y === v) blocked.add(u);
        } else {
            neighbors[u]!.push(v);
            neighbors[v]!.push(u);
        }
    }
    if (blocked.has(x) || blocked.has(y)) return false;
    const seen = new Set([x]);
    for (const u of seen)
        for (const v of neighbors[u]!) {
            if (v === y) return true;
            if (!blocked.has(v)) seen.add(v);
        }
    return false;
}

export const watchtower = definePlugin(
    "Watchtower",
    "clues",
    Schema.Struct({
        _tag: Schema.Literal("Watchtower"),
        vertex: edgeFields.cell,
        count: Schema.Literals([1, 2, 3, 4]),
    }),
    ({ vertex: [x, y], count }, { board, claim }) => {
        const cells = touchingCells(
            x,
            y,
            board.width,
            (col, row) => !!board.active[row * board.width + col],
        );
        if (!cells.length) throw new Error("Invalid Watchtower vertex");
        if (!claim("vertex:" + x + "," + y, "Watchtower"))
            throw new Error("Duplicate Watchtower vertex");
        const clues = towers.get(board) ?? [];
        const first = !clues.length;
        clues.push({ cells, count });
        towers.set(board, clues);
        const twoRegionSquare = count === 2 && cells.length === 4;
        let fullCoverage = false;
        if (twoRegionSquare) {
            const squares = twoRegionSquares.get(board) ?? [];
            squares.push([cells[0]!, cells[1]!, cells[3]!, cells[2]!]);
            twoRegionSquares.set(board, squares);
            fullCoverage = squares.length === (board.width - 1) * (board.height - 1);
        }
        // In a full square, joining both diagonal pairs would force two disjoint
        // paths to cross. With two regions the alternating pattern is impossible.
        const patterns = partitions(cells.length, count)
            .filter(
                (labels) =>
                    !(twoRegionSquare && labels[0] === labels[3] && labels[1] === labels[2]),
            )
            .map((labels) => {
                // A four-bit mask describes which touching cells one region covers.
                const groups = new Uint8Array(count);
                for (const [i, label] of labels.entries())
                    groups[label] = groups[label]! | (1 << i);
                return { labels, groups };
            });
        const pairs = cells.flatMap((a, i) =>
            cells.slice(i + 1).map((b, k) => ({
                a,
                b,
                i,
                j: i + 1 + k,
                edge: board.edges.findIndex((e) => e.a === a && e.b === b),
            })),
        );
        return {
            // With exactly two cuts at every interior vertex, a trial edge
            // can force a chain of decisions across the board.
            probeEdges: fullCoverage ? 192 : false,
            fallbackPlacements(facts, initialContext) {
                const range = facts.AreaRange;
                if (!first || !range || range.max > 7 || board.active.length > 64) return;
                const ctx = initialContext();
                return ctx ? towerCovers(ctx, clues, range.min, range.max) : [];
            },
            validate: ({ labels }) => new Set(cells.map((c) => labels[c])).size === count,
            propagate(ctx) {
                const { roots } = ctx.regions;
                // Diagonal cells may connect elsewhere only if a surviving placement
                // covers both without also covering cells assigned to another region.
                const available = ctx.candidates ? new Set<number>() : undefined;
                if (available && ctx.candidates) {
                    for (const candidate of ctx.candidates) {
                        let mask = 0;
                        for (const [i, c] of cells.entries())
                            if (candidate.cells.includes(c)) mask |= 1 << i;
                        available.add(mask);
                    }
                }
                const possible = patterns.filter(
                    ({ labels, groups }) =>
                        (!available || groups.every((mask) => available.has(mask))) &&
                        pairs.every(({ a, b, i, j, edge }) => {
                            if (roots[a] === roots[b]) return labels[i] === labels[j];
                            if (labels[i] !== labels[j]) return true;
                            if (edge >= 0) return ctx.edge(edge) !== Separated;
                            if (available || groups[labels[i]!] !== ((1 << i) | (1 << j)))
                                return true;
                            return canConnect(ctx, cells, a, b);
                        }),
                );
                if (!possible.length) return false;
                for (const { edge, i, j } of pairs) {
                    if (edge < 0) continue;
                    const same = possible[0]!.labels[i] === possible[0]!.labels[j];
                    if (!possible.every(({ labels }) => (labels[i] === labels[j]) === same))
                        continue;
                    if (!(same ? ctx.join(edge) : ctx.separate(edge))) return false;
                }
                return true;
            },
        };
    },
);
