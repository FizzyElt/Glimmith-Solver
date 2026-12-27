import { Schema } from "effect";

import { definePlugin, edgeFields } from "../engine/plugin.ts";
import { compilePool, maskShapeKey } from "../shapes.ts";
import { localOptions } from "./area-options.ts";
import { compatiblePlacement, forceCommonEdges } from "./placement-branch.ts";

export const piece = definePlugin(
    "Piece",
    "clues",
    Schema.Struct({
        _tag: Schema.Literal("Piece"),
        cell: edgeFields.cell,
        shape: Schema.Array(Schema.String),
    }),
    ({ cell: [x, y], shape }, { board, claimSymbol, hintRegion, addFact }) => {
        const cell = y * board.width + x;
        if (x >= board.width || !board.active[cell]) throw new Error("Invalid Piece cell");
        claimSymbol(cell, "Piece");
        const key = maskShapeKey(shape);
        const { placements } = compilePool(
            [shape],
            board.width,
            board.height,
            board.active,
            board.edges,
            cell,
        );
        if (!placements.length) addFact("Contradiction", true);
        else hintRegion({ size: placements[0]!.cells.length, key });
        const local = localOptions(board);
        const first = local.pieces.size === 0;
        local.pieces.set(cell, placements);
        return {
            *suggest(ctx) {
                if (first) yield* local.suggest(ctx);
            },
            acceptsPlacement: (p) => !p.cells.includes(cell) || p.key === key,
            validate: (solution) => solution.shapeOf(cell) === key,
            propagate(ctx) {
                // The first piece handles all local domains, including numbered cells.
                if (!ctx.candidates) return !first || local.propagate(ctx);
                return forceCommonEdges(
                    ctx,
                    ctx.candidates.filter(
                        (p) => p.cells.includes(cell) && compatiblePlacement(ctx, p),
                    ),
                );
            },
        };
    },
);
