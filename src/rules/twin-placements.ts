import type { SolverContext } from "../engine/context.ts";

import { Joined, Unknown, type Board } from "../engine/model.ts";
import { shapeKey, transformCell, type Placement } from "../shapes.ts";
import { fenceOptions } from "./palisade.ts";

export function twinPlacements(board: Board, ctx: SolverContext, anchor: number) {
    const { active, width, edges } = board;
    const cells = active.flatMap((on, i) => (on ? [i] : []));
    const neighbors = active.map((): number[] => []);
    const fixed = active.map((): number[] => []);
    for (const [i, { a, b }] of edges.entries()) {
        neighbors[a]!.push(b);
        neighbors[b]!.push(a);
        if (ctx.edge(i) === Unknown) continue;
        const sign = ctx.edge(i) === Joined ? 1 : -1;
        fixed[a]!.push(sign * (b + 1));
        fixed[b]!.push(sign * (a + 1));
    }
    const fences = fenceOptions(board);
    const pool = new Map<string, Placement>();
    let budget = 10_000_000;
    const to = new Int32Array(active.length),
        from = to.slice();
    // If T maps A onto B, then i belongs to A iff T(i) belongs to B.
    // Propagate both directions, including cycles and known edge relations.
    function assign(grid: Int8Array, i: number, value: number): boolean {
        if (grid[i]) return grid[i] === value;
        grid[i] = value;
        for (const link of fixed[i]!)
            if (!assign(grid, Math.abs(link) - 1, Math.sign(link) * value)) return false;
        for (const j of [to[i]!, from[i]!]) if (j >= 0 && !assign(grid, j, -value)) return false;
        return true;
    }
    function search(grid: Int8Array): boolean {
        budget -= active.length;
        if (budget < 0) return false;
        let changed = true;
        while (changed) {
            changed = false;
            for (const { sites, options } of fences) {
                let common = 31,
                    possible = 0;
                for (const mask of options) {
                    if (sites.some((i, k) => grid[i] && (grid[i] === 1) !== !!(mask & (1 << k))))
                        continue;
                    common &= mask;
                    possible |= mask;
                }
                if (common & ~possible) return true;
                for (const [k, i] of sites.entries()) {
                    if (grid[i] || (common ^ possible) & (1 << k)) continue;
                    if (!assign(grid, i, common & (1 << k) ? 1 : -1)) return true;
                    changed = true;
                }
            }
        }
        // The image of a connected A is connected, so only check A.
        const reached = new Set([anchor]);
        for (const i of reached) for (const j of neighbors[i]!) if (grid[j] !== -1) reached.add(j);
        if (reached.size < cells.length / 2 || cells.some((i) => grid[i] === 1 && !reached.has(i)))
            return true;
        let best = -1,
            score = -1;
        for (const i of cells)
            if (!grid[i]) {
                const rank =
                    neighbors[i]!.filter((j) => grid[j]).length +
                    (neighbors[i]!.length < 4 ? 4 : 0);
                if (rank > score) {
                    score = rank;
                    best = i;
                }
            }
        if (best >= 0) {
            const copy = grid.slice();
            if (assign(copy, best, 1) && !search(copy)) return false;
            return !assign(grid, best, -1) || search(grid);
        }
        for (const side of [1, -1]) {
            const region = cells.filter((i) => grid[i] === side);
            const id = region.join();
            if (pool.has(id)) continue;
            if (pool.size >= 256) return false;
            const inside: number[] = [],
                boundary: number[] = [];
            for (const [i, { a, b }] of edges.entries()) {
                if (grid[a] !== grid[b]) boundary.push(i);
                else if (grid[a] === side) inside.push(i);
            }
            pool.set(id, { cells: region, inside, boundary, key: shapeKey(region, width) });
        }
        return true;
    }
    for (const target of cells)
        for (let d = 0; d < 8; d++) {
            to.fill(-1);
            from.fill(-1);
            for (const i of cells) {
                const j = transformCell(board, anchor, target, d, i);
                if (j === -1) continue;
                to[i] = j;
                from[j] = i;
            }
            const grid = new Int8Array(active.length);
            if (!assign(grid, anchor, 1)) continue;
            // A cell with no image cannot be in A, and one without a preimage cannot be in B.
            if (
                cells.some(
                    (i) =>
                        (to[i] === -1 && !assign(grid, i, -1)) ||
                        (from[i] === -1 && !assign(grid, i, 1)),
                )
            )
                continue;
            // A partial pool cannot safely exclude any solutions.
            if (!search(grid)) return;
        }
    return [...pool.values()];
}
