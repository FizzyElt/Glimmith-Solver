import { Schema } from "effect";

import { Separated } from "../engine/model.ts";
import { definePlugin, edgeFields } from "../engine/plugin.ts";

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
        const patterns = partitions(cells.length, count);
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
            validate: ({ labels }) => new Set(cells.map((c) => labels[c])).size === count,
            propagate(ctx) {
                const { roots } = ctx.regions;
                const possible = patterns.filter((p) =>
                    pairs.every(({ a, b, i, j, edge }) => {
                        if (roots[a] === roots[b]) return p[i] === p[j];
                        return edge < 0 || ctx.edge(edge) !== Separated || p[i] !== p[j];
                    }),
                );
                if (!possible.length) return false;
                for (const { edge, i, j } of pairs) {
                    if (edge < 0) continue;
                    const same = possible[0]![i] === possible[0]![j];
                    if (!possible.every((p) => (p[i] === p[j]) === same)) continue;
                    if (!(same ? ctx.join(edge) : ctx.separate(edge))) return false;
                }
                return true;
            },
        };
    },
);
