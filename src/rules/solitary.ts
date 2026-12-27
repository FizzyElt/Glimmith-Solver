import { Schema } from "effect";

import { definePlugin } from "../engine/plugin.ts";
import { localOptions } from "./area-options.ts";
import { symbolSets } from "./symbol-sets.ts";

export const solitary = definePlugin(
    "Solitary",
    "rules",
    Schema.Struct({ _tag: Schema.Literal("Solitary") }),
    (_, compiler) => {
        compiler.addFact("OneSymbolPerRegion", true);
        return {
            ...symbolSets(compiler.symbols, 1, compiler),
            fallbackPlacements() {
                // Solitary guarantees exactly one anchor per region.
                return localOptions(compiler.board).symbolPlacements(compiler.symbols);
            },
        };
    },
);
