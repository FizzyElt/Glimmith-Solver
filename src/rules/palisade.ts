import { Schema } from "effect";

import type { BranchContext, EdgeAssignment } from "../engine/branches.ts";

import { type Board, Joined, Separated, Unknown } from "../engine/model.ts";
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

// With only two regions, neighbors behind two borders must be on the same side.
// Keep only relations shared by every allowed rotation.
type Relation = { a: number; b: number; same: boolean };
const relations = new WeakMap<Board, Relation[]>();
export function fenceRelations(board: Board): readonly Relation[] {
    return relations.get(board) ?? [];
}

type Fence = { sites: number[]; options: number[] };
const fences = new WeakMap<Board, Fence[]>();
export function fenceOptions(board: Board) {
    return fences.get(board) ?? [];
}

export const palisade = definePlugin(
    "Palisade",
    "clues",
    Schema.Struct({
        _tag: Schema.Literal("Palisade"),
        cell: edgeFields.cell,
        pattern: Schema.Literals(patternNames),
    }),
    ({ cell: [x, y], pattern }, { board, claimSymbol }) => {
        const cell = y * board.width + x;
        if (x >= board.width || !board.active[cell]) throw new Error("Invalid Palisade cell");
        claimSymbol(cell, "Palisade");

        const sides = [-1, -1, -1, -1];
        for (const [i, { a, b }] of board.edges.entries()) {
            if (a !== cell && b !== cell) continue;
            const horizontal = Math.floor(a / board.width) === Math.floor(b / board.width);
            const side = horizontal ? (a === cell ? 1 : 3) : a === cell ? 2 : 0;
            sides[side] = i;
        }
        const mask = patterns[pattern];
        const rotations = new Set([0, 1, 2, 3].map((n) => ((mask << n) | (mask >> (4 - n))) & 15));
        const neighbors = sides.map((i) => {
            const edge = board.edges[i];
            return edge ? (edge.a === cell ? edge.b : edge.a) : -1;
        });
        // In a two-region puzzle each rotation gives two complementary colorings.
        // Bit zero represents the center, followed by its active neighbors.
        const sites = [cell, ...neighbors.filter((i) => i >= 0)];
        const options: number[] = [];
        for (const rotation of rotations) {
            if (neighbors.some((i, k) => i < 0 && !(rotation & (1 << k)))) continue;
            let mask = 1;
            for (const [k, i] of neighbors.entries())
                if (i >= 0 && !(rotation & (1 << k))) mask |= 1 << sites.indexOf(i);
            options.push(mask, mask ^ ((1 << sites.length) - 1));
        }
        const list = fences.get(board) ?? [];
        list.push({ sites, options });
        fences.set(board, list);
        const links = relations.get(board) ?? [];
        for (const [i, a] of neighbors.entries())
            for (const [j, b] of neighbors.entries()) {
                if (a < 0 || b < 0 || i >= j) continue;
                const same = (rotation: number) => ((rotation >> i) & 1) === ((rotation >> j) & 1);
                if ([...rotations].every((r) => same(r) === same(mask)))
                    links.push({ a, b, same: same(mask) });
            }
        relations.set(board, links);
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
