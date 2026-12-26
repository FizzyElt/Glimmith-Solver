import { Schema } from "effect";

import type { BranchContext, EdgeAssignment } from "../engine/branches.ts";

import { Joined, Separated, Unknown } from "../engine/model.ts";
import { definePlugin, edgeFields } from "../engine/plugin.ts";

// Bits run clockwise from the top edge. A set bit means a border.
export const patterns = {
    none: 0,
    single: 2,
    corner: 9,
    opposite: 5,
    triple: 7,
    full: 15,
} as const;
export type Pattern = keyof typeof patterns;
export const patternNames = Object.keys(patterns) as Pattern[];

export const palisade = definePlugin(
    "Palisade",
    "clues",
    Schema.Struct({
        _tag: Schema.Literal("Palisade"),
        cell: edgeFields.cell,
        pattern: Schema.Literals(patternNames),
    }),
    ({ cell: [x, y], pattern }, { board, claim }) => {
        const cell = y * board.width + x;
        if (x >= board.width || !board.active[cell]) throw new Error("Invalid Palisade cell");
        if (!claim("symbol:" + cell, "Palisade")) throw new Error("Duplicate Palisade cell");

        const sides = [-1, -1, -1, -1];
        for (const [i, { a, b }] of board.edges.entries()) {
            if (a !== cell && b !== cell) continue;
            const horizontal = Math.floor(a / board.width) === Math.floor(b / board.width);
            const side = horizontal ? (a === cell ? 1 : 3) : a === cell ? 2 : 0;
            sides[side] = i;
        }
        const mask = patterns[pattern];
        const rotations = new Set([0, 1, 2, 3].map((n) => ((mask << n) | (mask >> (4 - n))) & 15));
        const matches = (border: (edge: number) => boolean) => {
            let actual = 0;
            for (const [side, i] of sides.entries()) if (i < 0 || border(i)) actual |= 1 << side;
            return rotations.has(actual);
        };
        function* compatibleRotations(ctx: BranchContext) {
            for (const rotation of rotations) {
                const compatible = sides.every((i, side) => {
                    const value = i < 0 ? Separated : ctx.edge(i);
                    return (
                        value === Unknown || value === (rotation & (1 << side) ? Separated : Joined)
                    );
                });
                if (!compatible) continue;
                yield rotation;
            }
        }
        return {
            *suggest(ctx) {
                const branches = [];
                for (const rotation of compatibleRotations(ctx)) {
                    const assignments: EdgeAssignment[] = [];
                    for (const [side, edge] of sides.entries()) {
                        if (edge >= 0 && ctx.edge(edge) === Unknown)
                            assignments.push({
                                edge,
                                value: rotation & (1 << side) ? Separated : Joined,
                            });
                    }
                    branches.push({ assignments });
                }
                if (branches.length > 1) yield { branches };
            },
            validate: ({ state }) => matches((i) => state[i] === Separated),
            acceptsPlacement: (p) =>
                !p.cells.includes(cell) || matches((i) => p.boundary.includes(i)),
            propagate(ctx) {
                let common = 15,
                    possible = 0;
                for (const rotation of compatibleRotations(ctx)) {
                    common &= rotation;
                    possible |= rotation;
                }
                if (common & ~possible) return false;
                for (const [side, i] of sides.entries()) {
                    if (i < 0) continue;
                    const bit = 1 << side;
                    if (common & bit && !ctx.separate(i)) return false;
                    if (!(possible & bit) && !ctx.join(i)) return false;
                }
                return true;
            },
        };
    },
);
