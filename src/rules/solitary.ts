import { Schema } from "effect";

import { definePlugin } from "../engine/plugin.ts";
import { areaAt } from "./area.ts";
import { symbolSets } from "./symbol-sets.ts";
import { twoRegions } from "./two-regions.ts";

export const solitary = definePlugin(
    "Solitary",
    "rules",
    Schema.Struct({ _tag: Schema.Literal("Solitary") }),
    (_, compiler) => {
        const { symbols } = compiler;
        const sets = symbolSets(symbols, 1);
        return {
            ...sets,
            propagate(ctx) {
                if (!sets.propagate!(ctx)) return false;
                const anchors = Array.from(symbols.keys()).filter((i) => symbols[i]);
                if (anchors.length !== 2) return true;
                const a = anchors[0]!,
                    b = anchors[1]!;
                return twoRegions(ctx, a, b, areaAt(compiler, a), areaAt(compiler, b));
            },
        };
    },
);
