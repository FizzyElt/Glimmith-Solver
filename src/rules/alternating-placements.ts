import type { SolverContext } from "../engine/context.ts";

import { type Board, Joined, Unknown } from "../engine/model.ts";
import { type Placement, shapeKey } from "../shapes.ts";
import { numberedSize } from "./area-options.ts";

// With two allowed areas and Differentiation, adjacent cells belong to the
// same region exactly when their areas match. A color can occur in many regions.
export function alternatingPlacements(board: Board, ctx: SolverContext, min: number, max: number) {
    const { active, edges, width } = board;
    if (min > active.length) return [];
    const neighbors = active.map((): number[] => []);
    const fixed: number[] = [];
    for (const [i, { a, b }] of edges.entries()) {
        neighbors[a]!.push(b);
        neighbors[b]!.push(a);
        if (ctx.edge(i) !== Unknown) fixed.push(i);
    }
    const initial = new Uint16Array(active.length);
    for (const [i, on] of active.entries()) {
        if (!on) continue;
        const size = numberedSize(board, i);
        if (size !== undefined && size !== min && size !== max) return [];
        initial[i] = size ?? 0;
    }
    // Around a brick junction the fourth cell cannot alternate with its
    // neighbors. A missing diagonal already supplies the two exterior borders.
    const corners: [number, number, number, number][] = [];
    if (ctx.facts.NoFourWayBorders) {
        for (let i = width; i < active.length; i++) {
            if (i % width === 0) continue;
            let square: [number, number, number, number] = [i - width - 1, i - width, i, i - 1];
            for (let k = 0; k < 4; k++) {
                const [cell, a, diagonal, b] = square;
                if (active[cell] && active[a] && active[b]) corners.push(square);
                square = [a, diagonal, b, cell];
            }
        }
    }
    const other = (size: number) => (size === min ? max : min);
    const pool = new Map<string, Placement>();
    function record(regions: number[][]) {
        for (const cells of regions) {
            const id = cells.sort((a, b) => a - b).join(",");
            if (pool.has(id)) continue;
            if (pool.size >= 1024) return false;
            const inside: number[] = [],
                boundary: number[] = [];
            const set = new Set(cells);
            for (const [i, { a, b }] of edges.entries()) {
                if (set.has(a) !== set.has(b)) boundary.push(i);
                else if (set.has(a)) inside.push(i);
            }
            pool.set(id, { cells, inside, boundary, key: shapeKey(cells, width) });
        }
        return true;
    }

    // Charge each full scan against a cell budget. Discard partial pools on exhaustion.
    let budget = 4_000_000;
    // False means enumeration was interrupted. Contradictory branches are complete.
    function search(grid: Uint16Array): boolean {
        // Restart after extending a component: it may have merged with one
        // already scanned.
        while (true) {
            budget -= active.length;
            if (budget < 0) return false;
            let changed = false;
            for (const i of fixed) {
                const { a, b } = edges[i]!;
                const [from, to] = grid[a] ? [a, b] : [b, a];
                if (!grid[from]) continue;
                const value = ctx.edge(i) === Joined ? grid[from]! : other(grid[from]!);
                if (grid[to] && grid[to] !== value) return true;
                if (!grid[to]) {
                    grid[to] = value;
                    changed = true;
                }
            }
            for (const [cell, a, d, b] of corners) {
                const value = grid[a]!;
                if (!value || value !== grid[b] || (active[d] && grid[d] !== other(value)))
                    continue;
                if (grid[cell] && grid[cell] !== value) return true;
                if (!grid[cell]) {
                    grid[cell] = value;
                    changed = true;
                }
            }
            const seen = new Uint8Array(active.length);
            const regions: number[][] = [];
            let best = -1,
                score = -Infinity;
            for (const [i, size] of grid.entries()) {
                if (!size || seen[i]) continue;
                const cells = [i],
                    exits = new Set<number>();
                seen[i] = 1;
                for (const cell of cells)
                    for (const j of neighbors[cell]!) {
                        if (!grid[j]) exits.add(j);
                        else if (grid[j] === size && !seen[j]) {
                            seen[j] = 1;
                            cells.push(j);
                        }
                    }
                if (cells.length > size || (cells.length < size && !exits.size)) return true;
                regions.push(cells);
                if (!exits.size) continue;
                if (cells.length === size || exits.size === 1) {
                    for (const j of exits) grid[j] = cells.length === size ? other(size) : size;
                    changed = true;
                    break;
                }
                // Prefer growing a large fragment with few exits near the rim.
                const rank = 2 * cells.length - exits.size;
                if (rank > score) {
                    score = rank;
                    best = [...exits].sort(
                        (a, b) => neighbors[a]!.length - neighbors[b]!.length,
                    )[0]!;
                }
            }
            if (changed) continue;
            if (best < 0) best = active.findIndex((on, i) => on && !grid[i]);
            if (best >= 0) {
                grid[best] = min;
                if (!search(grid.slice())) return false;
                grid[best] = max;
                return search(grid);
            }
            return record(regions);
        }
    }
    return search(initial) ? [...pool.values()] : undefined;
}
