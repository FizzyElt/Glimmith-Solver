import type { Facts, FactStore, KnownFacts } from "./facts.ts";

export interface Inference {
    readonly name: string;
    readonly requires: readonly (keyof Facts)[];
    infer(facts: KnownFacts, add: FactStore["add"]): void;
}

export function defineInference<K extends keyof Facts>(
    name: string,
    requires: readonly K[],
    infer: (facts: Readonly<Pick<Facts, K>>, add: FactStore["add"]) => void,
): Inference {
    return {
        name,
        requires,
        infer: (facts, add) => infer(facts as Pick<Facts, K>, add),
    };
}

// Inputs never change once present, so each inference fires at most once.
// Even reciprocal implications terminate, independent of registration order.
export function inferFacts(store: FactStore, registry: readonly Inference[]) {
    const pending = new Set(registry);
    let before;
    do {
        before = pending.size;
        for (const rule of pending) {
            if (store.values.Contradiction) return store.finish();
            if (!rule.requires.every((key) => store.values[key] !== undefined)) continue;
            pending.delete(rule);
            rule.infer(store.values, store.add);
        }
    } while (pending.size < before);
    return store.finish();
}
