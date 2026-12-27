import type { SolverContext } from "../engine/context.ts";
import type { Placement } from "../shapes.ts";

// Keep the union of all exact covers respecting pairwise neighbor rules.
// Other constraints may still reject a cover during ordinary solving.
export function supportedCovers(ctx: SolverContext, pool: readonly Placement[]) {
    if (pool.length > 3000) return;
    const { active, edges } = ctx.board;
    const byCell = active.map((): number[] => []);
    for (const [i, p] of pool.entries()) for (const c of p.cells) byCell[c]!.push(i);

    // Only build conflict lists for placements the search actually tries.
    const conflicts: number[][] = [];
    function incompatible(p: Placement) {
        const bad = new Set(p.cells.flatMap((c) => byCell[c]!));
        for (const e of p.boundary) {
            const { a, b } = edges[e]!;
            const other = p.cells.includes(a) ? b : a;
            for (const j of byCell[other]!)
                if (!bad.has(j) && !ctx.allowsNeighbors(p, pool[j]!)) bad.add(j);
        }
        return [...bad];
    }

    const counts = byCell.map((list) => list.length);
    const covered = active.map((on) => !on);
    const removed = new Uint8Array(pool.length);
    const trail: number[] = [];
    const chosen: number[] = [];
    const supported = new Set<number>();
    let budget = 8_000_000;
    function search(): boolean {
        // An interrupted search cannot justify excluding any placement.
        budget -= active.length;
        if (budget < 0) return false;
        let best = -1;
        for (let c = 0; c < active.length; c++) {
            if (covered[c]) continue;
            if (!counts[c]) return true;
            if (best < 0 || counts[c]! < counts[best]!) best = c;
        }
        if (best < 0) {
            for (const i of chosen) supported.add(i);
            return supported.size < pool.length;
        }
        for (const i of byCell[best]!) {
            if (removed[i]) continue;
            const start = trail.length;
            const p = pool[i]!;
            chosen.push(i);
            for (const c of p.cells) covered[c] = true;
            const bad = (conflicts[i] ??= incompatible(p));
            budget -= bad.length;
            for (const j of bad) {
                if (removed[j]) continue;
                removed[j] = 1;
                trail.push(j);
                for (const c of pool[j]!.cells) counts[c] = counts[c]! - 1;
            }
            if (!search()) return false;
            while (trail.length > start) {
                const j = trail.pop()!;
                removed[j] = 0;
                for (const c of pool[j]!.cells) counts[c] = counts[c]! + 1;
            }
            for (const c of p.cells) covered[c] = false;
            chosen.pop();
        }
        return true;
    }
    if (search()) return pool.filter((_, i) => supported.has(i));
    if (supported.size === pool.length) return pool;
}
