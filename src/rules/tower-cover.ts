import type { SolverContext } from "../engine/context.ts";

import { boundedPlacements, type Placement } from "../shapes.ts";
import { compatiblePlacement } from "./placement-branch.ts";

export interface Tower {
    cells: number[];
    count: number;
}

// Each complete region spends one unit at every tower it touches, even
// when it touches diagonally or covers several cells around that vertex.
export function towerCovers(ctx: SolverContext, towers: Tower[], min: number, max: number) {
    const { board } = ctx;
    const bits = board.active.map((_, i) => 1n << BigInt(i));
    const full = board.active.reduce((m, on, i) => (on ? m | bits[i]! : m), 0n);
    const left = towers.map((t) => t.cells.length);
    const need = towers.map((t) => t.count);
    if (need.some((n, i) => n > left[i]!)) return [];

    // Pack uncovered cells and the remaining counts (0..4) into disjoint fields.
    const units = towers.map((_, i) => 1n << BigInt(bits.length + 3 * i));
    const initial = need.reduce((m, n, i) => m + BigInt(n) * units[i]!, full);
    type Option = { placement: Placement; mask: bigint; cost: bigint; hits: [number, number][] };
    const byLast = board.active.map((): Option[] => []);
    for (const placement of boundedPlacements(board, min, max)) {
        if (!compatiblePlacement(ctx, placement)) continue;
        const { cells } = placement;
        const hits: [number, number][] = [];
        const mask = cells.reduce((m, i) => m | bits[i]!, 0n);
        let cost = mask;
        for (const [i, t] of towers.entries()) {
            const n = t.cells.filter((c) => cells.includes(c)).length;
            if (!n) continue;
            hits.push([i, n]);
            cost += units[i]!;
        }
        if (hits.every(fits)) byLast[Math.max(...cells)]!.push({ placement, mask, cost, hits });
    }
    function fits([i, n]: [number, number]) {
        const remaining = left[i]! - n;
        return need[i] === 1 ? remaining === 0 : remaining >= need[i]! - 1;
    }

    // All suffixes with the same cells and counts have the same tower covers.
    // Other rules still check the resulting pool in the ordinary solver.
    const memo = new Map<bigint, boolean>();
    const supported = new Set<Placement>();
    let budget = 4_000_000;
    function search(state: bigint, last: number): boolean {
        if (--budget < 0) return false;
        if (!state) return true;
        const known = memo.get(state);
        if (known !== undefined) return known;
        while (last >= 0 && !(state & bits[last]!)) last--;
        if (last < 0) return false;
        budget -= 16; // Charge for storing a new state, including dead ends.
        let found = false;
        for (const { placement, mask, cost, hits } of byLast[last]!) {
            if (--budget < 0) return false;
            if ((state & mask) !== mask || !hits.every(fits)) continue;
            for (const [i, n] of hits) {
                left[i]! -= n;
                need[i]!--;
            }
            if (search(state - cost, last - 1)) {
                supported.add(placement);
                found = true;
            }
            for (const [i, n] of hits) {
                left[i]! += n;
                need[i]!++;
            }
        }
        memo.set(state, found);
        return found;
    }
    search(initial, bits.length - 1);
    // An incomplete search cannot justify excluding any placements.
    if (budget >= 0) return [...supported];
}
