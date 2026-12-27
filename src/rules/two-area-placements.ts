import type { Board } from "../engine/model.ts";

import { type Placement, shapeKey } from "../shapes.ts";

// Two distinct numbered areas consuming the entire grid give each cell a binary
// choice. Enumerate connected colorings, leaving other rules to the normal solver.
export function twoAreaPlacements(
    board: Board,
    numbers: ReadonlyMap<number, number>,
    towers: readonly number[][],
) {
    const { width, height, active, edges } = board;
    const n = active.length;
    const targets = [...new Set(numbers.values())];
    if (targets.length !== 2 || targets[0]! + targets[1]! !== n) return;
    if (width < 2 || height < 2 || !active.every(Boolean) || n > 256 || !towers.length) return;
    const initial = new Uint8Array(n);
    for (const [i, size] of numbers) initial[i] = targets.indexOf(size) + 1;
    const neighbors = active.map((): number[] => []);
    for (const { a, b } of edges) {
        neighbors[a]!.push(b);
        neighbors[b]!.push(a);
    }
    const rim: number[] = [];
    for (let i = 0; i < n; i++) if (i < width || i % width === width - 1) rim.push(i);
    for (let i = n - 2; i >= width; i--) if (i >= n - width || i % width === 0) rim.push(i);

    // On a planar grid two connected regions cannot alternate around a face.
    // Once both occur on the rim, equal consecutive anchors force the gap.
    function fillRim(grid: Uint8Array) {
        const fixed = rim.filter((i) => grid[i]);
        const cuts = fixed.filter(
            (i, k) => grid[i] !== grid[fixed[(k + 1) % fixed.length]!],
        ).length;
        if (cuts > 2) return false;
        if (!cuts) return true;
        let last = rim.indexOf(fixed.at(-1)!);
        for (const [k, i] of rim.entries()) {
            if (!grid[i]) continue;
            if (grid[i] === grid[rim[last]!]) {
                for (let j = (last + 1) % rim.length; j !== k; j = (j + 1) % rim.length)
                    grid[rim[j]!] = grid[i]!;
            }
            last = k;
        }
        return true;
    }

    function fill(grid: Uint8Array) {
        // At a two-region tower, three equal cells force the opposite color.
        // If just the diagonal differs, a checkerboard would disconnect a region.
        for (const square of towers) {
            for (let k = 0; k < 4; k++) {
                const a = grid[square[(k + 1) % 4]!]!,
                    b = grid[square[(k + 2) % 4]!]!,
                    c = grid[square[(k + 3) % 4]!]!;
                if (!a || !b || a !== c) continue;
                const i = square[k]!,
                    required = 3 - b;
                if (grid[i] && grid[i] !== required) return false;
                grid[i] = required;
            }
        }
        if (!fillRim(grid)) return false;
        for (const side of [1, 2]) {
            const target = targets[side - 1]!;
            const reachable = new Set([grid.indexOf(side)]);
            for (const i of reachable)
                for (const j of neighbors[i]!) if (grid[j] !== 3 - side) reachable.add(j);
            if (reachable.size < target) return false;
            let used = 0;
            for (const [i, value] of grid.entries())
                if (value === side) {
                    if (!reachable.has(i) || ++used > target) return false;
                }
            for (const [i, value] of grid.entries())
                if (!value) {
                    if (!reachable.has(i) || used === target) grid[i] = 3 - side;
                    else if (reachable.size === target) grid[i] = side;
                }
        }
        return true;
    }

    const placements: Placement[] = [];
    let budget = 4_000_000;
    function search(grid: Uint8Array): boolean {
        // Recheck after every change, including when the last cell was filled.
        let remaining;
        do {
            budget -= n;
            if (budget < 0) return false;
            remaining = grid.filter((v) => !v).length;
            if (!fill(grid)) return true;
        } while (remaining !== grid.filter((v) => !v).length);
        if (remaining) {
            // Resolve the rim first, then prefer cells with many known neighbors.
            let best = -1,
                score = -1;
            for (const [i, v] of grid.entries())
                if (!v) {
                    const adjacent = neighbors[i]!;
                    const rank =
                        adjacent.filter((j) => grid[j]).length + (adjacent.length < 4 ? 3 : 0);
                    if (rank > score) {
                        best = i;
                        score = rank;
                    }
                }
            grid[best] = 1;
            if (!search(grid.slice())) return false;
            grid[best] = 2;
            return search(grid);
        }
        if (placements.length >= 256) return false;
        for (const side of [1, 2]) {
            const cells = Array.from(grid.keys()).filter((i) => grid[i] === side);
            const inside: number[] = [],
                boundary: number[] = [];
            for (const [i, { a, b }] of edges.entries()) {
                if (grid[a] !== grid[b]) boundary.push(i);
                else if (grid[a] === side) inside.push(i);
            }
            placements.push({ cells, inside, boundary, key: shapeKey(cells, width) });
        }
        return true;
    }
    // A partial pool must never eliminate a solution.
    return search(initial) ? placements : undefined;
}
