import { Schema } from "effect";

import { definePlugin } from "../engine/plugin.ts";
import { symbolSets } from "./symbol-sets.ts";

export const solitary = definePlugin(
    "Solitary",
    "rules",
    Schema.Struct({ _tag: Schema.Literal("Solitary") }),
    (_, compiler) => symbolSets(compiler.symbols, 1, compiler),
);
