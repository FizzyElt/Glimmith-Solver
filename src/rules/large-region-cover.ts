import type { Board } from "../engine/model.ts";
import type { KnownFacts } from "../inference/facts.ts";

import { cellNeighbors } from "../engine/geometry.ts";
import { boundedPlacements, makePlacement, type Placement } from "../shapes.ts";

// When one area occupies more than half the board, all its clues refer to
// one region. Pack the minimum-sized clues around it, keeping the complement
// connected. A partial enumeration must never restrict the solver.
export function largeRegionCover(
    board: Board,
    numbers: ReadonlyMap<number, number>,
    facts: KnownFacts,
) {
    const values = [...new Set(numbers.values())].sort((a, b) => a - b);
    const n = facts.ActiveCells!;
    if (
        values.length !== 2 ||
        board.active.length > 256 ||
        !facts.AdjacentDifferentArea ||
        !facts.DistinctShapes
    )
        return;
    const small = values[0]!,
        large = values[1]!;
    if (small !== facts.AreaRange?.min || small > 5 || large <= n / 2 || large > n) return;
    const anchors = [...numbers.keys()].filter((i) => numbers.get(i) === small);
    const big = [...numbers.keys()].filter((i) => numbers.get(i) === large);
    const neighbors = cellNeighbors(board);
    const bit = (i: number) => 1n << BigInt(i);
    const mask = (cells: readonly number[]) => cells.reduce((m, i) => m | bit(i), 0n);
    const required = mask(anchors),
        excluded = mask(big);
    const keys = new Map<string, bigint>();
    const pool: { p: Placement; inside: bigint; blocked: bigint; key: bigint }[] = [];
    for (const p of boundedPlacements(board, small, small)) {
        const inside = mask(p.cells);
        if (inside & excluded) continue;
        const blocked = inside | mask(p.cells.flatMap((i) => neighbors[i]!));
        if (blocked & required & ~inside) continue;
        if (!keys.has(p.key)) keys.set(p.key, bit(keys.size));
        pool.push({ p, inside, blocked, key: keys.get(p.key)! });
    }
    const lists = anchors.map((i) => pool.filter((q) => q.inside & bit(i)));
    const optional = pool.filter((q) => !(q.inside & required));
    const occupied = Uint8Array.from(board.active, (_, i) => Number(numbers.get(i) === small));
    const mark = new Int32Array(board.active.length),
        queue = new Int32Array(mark.length);
    let stamp = 0,
        budget = 30_000_000;
    function reachable() {
        stamp++;
        let end = 1;
        queue[0] = big[0]!;
        mark[queue[0]!] = stamp;
        for (let i = 0; i < end; i++) {
            for (const j of neighbors[queue[i]!]!) {
                if (mark[j] === stamp || occupied[j]) continue;
                mark[j] = stamp;
                queue[end++] = j;
            }
        }
        return end >= large && big.every((i) => mark[i] === stamp);
    }
    const selected: Placement[] = [];
    const result = new Set<Placement>();
    function search(blocked: bigint, used: bigint): boolean {
        budget -= n;
        if (budget < 0) return false;
        const spare = n - large - selected.length * small;
        if (spare < 0 || !reachable()) return true;
        let best: typeof pool | undefined;
        for (const [k, i] of anchors.entries()) {
            if (occupied[i]! > 1) continue;
            const choices = lists[k]!.filter((q) => !(q.inside & blocked) && !(q.key & used));
            if (!choices.length) return true;
            if (!best || choices.length < best.length) best = choices;
        }
        if (!best) {
            // Without further clues, more than the minimum could form an
            // arbitrary extra shape. Leave that case to unrestricted search.
            if (spare > small) return false;
            if (!spare) {
                for (const p of selected) result.add(p);
                result.add(makePlacement(board, Array.from(queue.slice(0, large))));
                return result.size <= 512;
            }
            if (spare < small) return true;
            budget -= optional.length;
            if (budget < 0) return false;
            best = optional.filter((q) => !(q.inside & blocked) && !(q.key & used));
        }
        for (const q of best) {
            selected.push(q.p);
            for (const i of q.p.cells) occupied[i]!++;
            if (!search(blocked | q.blocked, used | q.key)) return false;
            for (const i of q.p.cells) occupied[i]!--;
            selected.pop();
        }
        return true;
    }
    if (search(0n, 0n)) return [...result];
}
