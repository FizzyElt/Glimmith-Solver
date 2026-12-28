import { Schema } from "effect";

import { definePlugin, edgeFields } from "../engine/plugin.ts";
import { rosePaths } from "./rose-paths.ts";
import { symbolSets } from "./symbol-sets.ts";

export const kinds = ["red", "blue", "yellow", "green", "purple"] as const;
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
    ({ symbols }, compiler) => {
        const { board, claimSymbol } = compiler;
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
            claimSymbol(cell, "RoseWindow");
            bits[cell] = 1 << kinds.indexOf(kind);
            required |= bits[cell]!;
        }
        // Each region contains exactly one of each present kind.
        const colors = new Set(symbols.map((s) => s.kind));
        for (const kind of colors)
            compiler.addFact("RegionCount", symbols.filter((s) => s.kind === kind).length);
        return {
            ...symbolSets(bits, required, compiler),
            fallbackPlacements(facts, initialContext) {
                const count = facts.RegionCount;
                if (!count || count < 3 || colors.size < 3 || board.active.length > 256) return;
                const ctx = initialContext();
                return ctx ? rosePaths(ctx, bits, required, count) : [];
            },
            probeEdges: colors.size > 1 && symbols.length > 2 * colors.size ? 300 : false,
        };
    },
);
