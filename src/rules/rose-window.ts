import { Schema } from "effect";

import { Unknown } from "../engine/model.ts";
import { definePlugin, edgeFields } from "../engine/plugin.ts";

export const kinds = ["red", "green", "blue", "yellow", "purple"] as const;
export type RoseKind = (typeof kinds)[number];

export const roseWindow = definePlugin(
    "RoseWindow",
    "rules",
    Schema.Struct({
        _tag: Schema.Literal("RoseWindow"),
        symbols: Schema.Array(
            Schema.Struct({ cell: edgeFields.cell, kind: Schema.Literals(kinds) }),
        ),
    }),
    ({ symbols }, { board, claim }) => {
        if (!symbols.length) throw new Error("RoseWindow requires symbols");
        const bits = new Uint8Array(board.active.length);
        let required = 0;
        for (const {
            cell: [x, y],
            kind,
        } of symbols) {
            const cell = y * board.width + x;
            if (x >= board.width || !board.active[cell]) throw new Error("Invalid RoseWindow cell");
            if (bits[cell]) throw new Error("Duplicate RoseWindow cell");
            claim("symbol:" + cell, "RoseWindow");
            bits[cell] = 1 << kinds.indexOf(kind);
            required |= bits[cell]!;
        }
        function complete(cells: readonly number[]) {
            let found = 0;
            for (const cell of cells) {
                const bit = bits[cell]!;
                if (found & bit) return false;
                found |= bit;
            }
            return found === required;
        }
        return {
            acceptsPlacement: (p) => complete(p.cells),
            validate: ({ regions }) => regions.every(complete),
            propagate(ctx) {
                const { roots, sizes } = ctx.regions;
                const seen = new Uint8Array(bits.length);
                for (const [i, bit] of bits.entries()) {
                    const root = roots[i]!;
                    if (seen[root]! & bit) return false;
                    seen[root] = seen[root]! | bit;
                }
                const exits = new Map<number, number[]>();
                for (const [i, { a, b }] of board.edges.entries()) {
                    if (ctx.edge(i) !== Unknown) continue;
                    const x = roots[a]!,
                        y = roots[b]!;
                    if (x === y) continue;
                    if (seen[x]! & seen[y]!) {
                        if (!ctx.separate(i)) return false;
                        continue;
                    }
                    for (const r of [x, y]) {
                        if (!exits.has(r)) exits.set(r, []);
                        exits.get(r)!.push(i);
                    }
                }
                for (const [r, n] of sizes.entries()) {
                    if (!n || seen[r] === required) continue;
                    const options = exits.get(r);
                    if (!options) return false;
                    if (options.length === 1 && !ctx.join(options[0]!)) return false;
                }
                // Each isolated area must contain enough symbols for an integer number of regions.
                const possible = ctx.possibleRegions();
                const counts = kinds.map(() => new Uint16Array(bits.length));
                for (const [i, bit] of bits.entries())
                    if (bit) counts[Math.log2(bit)]![possible.roots[i]!]!++;
                const used = counts.filter((_, i) => required & (1 << i));
                for (const [r, n] of possible.sizes.entries()) {
                    if (n && (!used[0]![r] || used.some((c) => c[r] !== used[0]![r]))) return false;
                }
                // A single set forces the entire area, including unmarked cells, to join.
                for (const [i, { a, b }] of board.edges.entries()) {
                    if (
                        possible.roots[a] === possible.roots[b] &&
                        used[0]![possible.roots[a]!] === 1 &&
                        !ctx.join(i)
                    )
                        return false;
                }
                return true;
            },
        };
    },
);
