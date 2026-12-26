import { Schema } from "effect";

import type { BranchContext } from "../engine/branches.ts";

import { Joined, Separated } from "../engine/model.ts";
import { definePlugin, edgeFields } from "../engine/plugin.ts";
import { compilePool, maskShapeKey } from "../shapes.ts";
import { placementBranch } from "./placement-branch.ts";

export const piece = definePlugin(
    "Piece",
    "clues",
    Schema.Struct({
        _tag: Schema.Literal("Piece"),
        cell: edgeFields.cell,
        shape: Schema.Array(Schema.String),
    }),
    ({ cell: [x, y], shape }, { board, claim }) => {
        const cell = y * board.width + x;
        if (x >= board.width || !board.active[cell]) throw new Error("Invalid Piece cell");
        if (!claim("symbol:" + cell, "Piece")) throw new Error("Duplicate Piece cell");
        const key = maskShapeKey(shape);
        const { placements } = compilePool(
            [shape],
            board.width,
            board.height,
            board.active,
            board.edges,
            cell,
        );
        function options(ctx: BranchContext) {
            return (ctx.candidates ?? placements).filter(
                (p) =>
                    p.cells.includes(cell) &&
                    ctx.allows(p) &&
                    p.inside.every((i) => ctx.edge(i) !== Separated) &&
                    p.boundary.every((i) => ctx.edge(i) !== Joined),
            );
        }
        return {
            *suggest(ctx) {
                // The pool already covers this cell when present.
                if (ctx.candidates) return;
                const candidates = options(ctx);
                if (candidates.length > 1) yield { branches: candidates.map(placementBranch) };
            },
            acceptsPlacement: (p) => !p.cells.includes(cell) || p.key === key,
            validate: (solution) => solution.shapeOf(cell) === key,
            propagate(ctx) {
                // Only the marked region needs a placement. Other regions may be arbitrary.
                const candidates = options(ctx);
                const first = candidates[0];
                if (!first) return false;
                for (const i of first.inside)
                    if (candidates.every((p) => p.inside.includes(i)) && !ctx.join(i)) return false;
                for (const i of first.boundary)
                    if (candidates.every((p) => p.boundary.includes(i)) && !ctx.separate(i))
                        return false;
                return true;
            },
        };
    },
);
