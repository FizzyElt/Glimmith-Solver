import type { Board, Constraint } from "../engine/model.ts";
import type { Compiler } from "../engine/plugin.ts";
import type { Inference } from "./engine.ts";
import type { RegionHint } from "./facts.ts";

import { inferFacts } from "./engine.ts";
import { FactStore } from "./facts.ts";

// Plugins can publish inputs while compiling, but only read the completed
// facts when selecting placements or propagating a branch.
export function collectFacts(board: Board, symbols: Uint8Array) {
    const store = new FactStore();
    const hints: RegionHint[] = [];
    const inputs: Pick<Compiler, "addFact" | "hintRegion"> = {
        addFact: store.add,
        hintRegion: (hint) => hints.push(Object.freeze(hint)),
    };
    return {
        inputs,
        finish(registry: readonly Inference[], constraints: Constraint[]) {
            store.add("ActiveCells", board.active.filter(Boolean).length);
            store.add("SymbolCount", symbols.filter(Boolean).length);
            store.add("RegionHints", Object.freeze(hints));
            const facts = inferFacts(store, registry);
            if (facts.Contradiction || facts.JoinAllEdges) {
                // Preserve initial givens and the original rules' independent validation.
                constraints.unshift({
                    name: "StaticInference",
                    propagate: (ctx) =>
                        !facts.Contradiction && board.edges.every((_, i) => ctx.join(i)),
                    validate: () => true,
                });
            }
            return facts;
        },
    };
}
