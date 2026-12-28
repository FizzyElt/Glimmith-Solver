import type { SolverContext } from "../engine/context.ts";

import { Separated, Unknown } from "../engine/model.ts";
import { numberedSize } from "./area-options.ts";
import { closedRegions } from "./closed-regions.ts";

// Bit n represents a possible final area n. Keep gaps: e.g. a difference
// of two from area five permits three or seven, but never four through six.
const bit = (n: number) => 1n << BigInt(n);
const through = (n: number) => bit(n + 1) - 1n;
const single = (mask: bigint) => (mask & (mask - 1n)) === 0n;

// With three regions and three distinct positive differences every pair
// is represented. Sorted areas must be a, a + gap, a + span.
function tripleAreas(total: number, differences: ReadonlyMap<number, number>) {
    const gaps = [...new Set(differences.values())].sort((a, b) => a - b);
    if (gaps.length < 3 || gaps[0] === 0) return;
    const span = gaps[2]!;
    if (gaps.length > 3 || span >= total || gaps[0]! + gaps[1]! !== span) return 0n;
    let allowed = 0n;
    for (const gap of gaps.slice(0, 2)) {
        const a = (total - span - gap) / 3;
        if (Number.isInteger(a) && a > 0) allowed |= bit(a) | bit(a + gap) | bit(a + span);
    }
    return allowed;
}

export function propagateAreaDomains(ctx: SolverContext, differences: ReadonlyMap<number, number>) {
    const { board, facts } = ctx;
    const { roots, sizes } = ctx.regions;
    const possible = ctx.possibleRegions();
    const closed = closedRegions(ctx);
    const total = facts.ActiveCells!;
    const min = Math.max(facts.NonRectangle ? 3 : 1, facts.FixedArea ?? facts.AreaRange?.min ?? 1);
    const max = facts.FixedArea ?? facts.AreaRange?.max ?? total;
    const triple = facts.RegionCount === 3 ? tripleAreas(total, differences) : undefined;
    const distinctNeighbors = facts.AdjacentDifferentArea || triple !== undefined;
    const domains = new Array<bigint>(roots.length);
    for (const [r, size] of sizes.entries()) {
        if (!size) continue;
        const low = Math.max(min, size);
        const high = Math.min(max, closed.has(r) ? size : possible.sizes[possible.roots[r]!]!);
        if (low > high) return false;
        domains[r] = (through(high) - through(low - 1)) & (triple ?? -1n);
        if (!domains[r]) return false;
    }
    for (const [cell, r] of roots.entries()) {
        const n = numberedSize(board, cell);
        if (n === undefined) continue;
        if (n > total || !(domains[r]! & bit(n))) return false;
        domains[r] = bit(n);
    }

    let changed: boolean;
    function restrict(r: number, allowed: bigint) {
        const next = domains[r]! & allowed;
        if (next !== domains[r]) {
            changed = true;
            domains[r] = next;
        }
        return next !== 0n;
    }
    do {
        changed = false;
        for (const [i, delta] of differences) {
            if (delta >= total || (delta === 0 ? facts.AdjacentDifferentArea : facts.UniformArea))
                return false;
            const { a, b } = board.edges[i]!;
            const x = roots[a]!,
                y = roots[b]!;
            if (x === y) return false;
            // Distinct regions in the same reachable component share its area budget.
            const component = possible.roots[x]!;
            const budget = component === possible.roots[y] ? possible.sizes[component]! : total;
            if (budget < delta + 2) return false;
            const small = through(Math.floor((budget - delta) / 2));
            const d = BigInt(delta);
            const support = (other: bigint) => ((other & small) << d) | ((other >> d) & small);
            if (!restrict(x, support(domains[y]!)) || !restrict(y, support(domains[x]!)))
                return false;
        }
        for (const { large, small } of ctx.areaComparisons?.values() ?? []) {
            const x = roots[large]!,
                y = roots[small]!;
            const high = domains[x]!.toString(2).length - 1;
            const lowest = domains[y]! & -domains[y]!;
            if (x === y || !restrict(x, -(lowest << 1n)) || !restrict(y, through(high - 1)))
                return false;
        }
        if (distinctNeighbors) {
            for (const [i, { a, b }] of board.edges.entries()) {
                if (ctx.edge(i) !== Separated) continue;
                const x = roots[a]!,
                    y = roots[b]!;
                if (single(domains[x]!) && !restrict(y, ~domains[x]!)) return false;
                if (single(domains[y]!) && !restrict(x, ~domains[y]!)) return false;
            }
        }
    } while (changed);

    // Count distinct neighboring fragments, not contact edges.
    const exit = new Int32Array(roots.length).fill(-1);
    function record(r: number, other: number, i: number) {
        const prev = exit[r]!;
        if (prev === -2) return;
        if (prev === -1) exit[r] = i;
        else {
            const { a, b } = board.edges[prev]!;
            if (roots[a] !== other && roots[b] !== other) exit[r] = -2;
        }
    }
    for (const [i, { a, b }] of board.edges.entries()) {
        if (ctx.edge(i) !== Unknown) continue;
        const x = roots[a]!,
            y = roots[b]!;
        if (x === y) continue;
        const common = domains[x]! & domains[y]!;
        if (!(common & -bit(sizes[x]! + sizes[y]!))) {
            if (!ctx.separate(i)) return false;
            continue;
        }
        if (distinctNeighbors && domains[x] === domains[y] && single(common) && !ctx.join(i))
            return false;
        record(x, y, i);
        record(y, x, i);
    }
    for (const [r, size] of sizes.entries()) {
        if (!size || domains[r]! & bit(size)) continue;
        if (exit[r] === -1 || (exit[r]! >= 0 && !ctx.join(exit[r]!))) return false;
    }
    return true;
}
