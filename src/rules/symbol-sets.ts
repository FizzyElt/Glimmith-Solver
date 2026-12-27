import type { Compiler } from "../engine/plugin.ts";

import { type Constraint, Unknown } from "../engine/model.ts";
import { symbolPaths } from "./symbol-paths.ts";
import { twoRegions } from "./two-regions.ts";

// Each marked cell contributes one bit. Each region needs every required bit exactly once.
// Read bits at solve time because cell clues compile after global rules.
export function symbolSets(
    bits: Readonly<Uint8Array>,
    required: number,
    compiler: Compiler,
): Omit<Constraint, "name"> {
    // Symbols are registered during compilation, so derive anchors lazily.
    function anchorPairs() {
        const byKind = new Map<number, number[]>();
        for (const [cell, bit] of bits.entries())
            if (bit) {
                if (!byKind.has(bit)) byKind.set(bit, []);
                byKind.get(bit)!.push(cell);
            }
        const pairs = [...byKind.values()];
        return pairs.length && pairs.every((pair) => pair.length === 2) ? pairs : [];
    }
    let pairs: number[][] | undefined;
    const colors: [number, number][] = [];
    for (let a = 1; a <= required; a *= 2) {
        if (!(a & required)) continue;
        for (let b = 1; b < a; b *= 2) if (b & required) colors.push([a, b]);
    }
    function complete(cells: readonly number[]) {
        let found = 0;
        for (const cell of cells) {
            const bit = bits[cell]!;
            if (found & bit) return false;
            found |= bit;
        }
        return found === required;
    }
    return {
        acceptsPlacement: (p) => complete(p.cells),
        validate: ({ regions }) => regions.every(complete),
        propagate(ctx) {
            const before = ctx.revision;
            const { roots, sizes } = ctx.regions;
            const seen = new Uint8Array(bits.length);
            for (const [i, bit] of bits.entries()) {
                const root = roots[i]!;
                if (seen[root]! & bit) return false;
                seen[root] = seen[root]! | bit;
            }
            const exits = new Map<number, number[]>();
            for (const [i, { a, b }] of ctx.board.edges.entries()) {
                if (ctx.edge(i) !== Unknown) continue;
                const x = roots[a]!,
                    y = roots[b]!;
                if (x === y) continue;
                if (seen[x]! & seen[y]!) {
                    if (!ctx.separate(i)) return false;
                    continue;
                }
                for (const r of [x, y]) {
                    if (!exits.has(r)) exits.set(r, []);
                    exits.get(r)!.push(i);
                }
            }
            for (const [r, n] of sizes.entries()) {
                if (!n || seen[r] === required) continue;
                const options = exits.get(r);
                if (!options) return false;
                if (options.length === 1 && !ctx.join(options[0]!)) return false;
            }
            // Each isolated area must contain enough symbols for an integer number of regions.
            const possible = ctx.possibleRegions();
            const counts = Array.from(
                { length: 32 - Math.clz32(required) },
                () => new Uint16Array(bits.length),
            );
            for (const [i, bit] of bits.entries())
                if (bit) counts[Math.log2(bit)]![possible.roots[i]!]!++;
            const used = counts.filter((_, i) => required & (1 << i));
            for (const [r, n] of possible.sizes.entries()) {
                if (n && (!used[0]![r] || used.some((c) => c[r] !== used[0]![r]))) return false;
            }
            // A single set forces the entire area, including unmarked cells, to join.
            for (const [i, { a, b }] of ctx.board.edges.entries()) {
                if (
                    possible.roots[a] === possible.roots[b] &&
                    used[0]![possible.roots[a]!] === 1 &&
                    !ctx.join(i)
                )
                    return false;
            }
            // A join invalidates the per-root color masks. Rebuild them before
            // checking another pair. Two-region puzzles use the signed graph below.
            if (ctx.revision === before && !ctx.candidates && (ctx.facts.RegionCount ?? 0) > 2) {
                for (const [a, b] of colors) {
                    if (!symbolPaths(ctx, seen, a, b)) return false;
                    if (ctx.revision !== before) return true;
                }
            }
            pairs ??= anchorPairs();
            return !pairs.length || twoRegions(ctx, compiler, pairs);
        },
    };
}
