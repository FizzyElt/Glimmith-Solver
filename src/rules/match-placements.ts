import type { SolverContext } from "../engine/context.ts";

import { Separated } from "../engine/model.ts";
import { shapeKey, type Placement } from "../shapes.ts";
import { compatiblePlacement } from "./placement-branch.ts";

// A partial region and each of its copies must be disjoint. Keep both directions
// of the isometry so adding one cell can check overlap in constant time.
interface Copy {
    to: Int32Array;
    from: Int32Array;
    capacity: number;
}

export function inferMatchPlacements(ctx: SolverContext) {
    const { active, edges, width, height } = ctx.board;
    const { roots, sizes } = ctx.regions;
    const largest = Math.max(...sizes);
    if (largest < 2) return;
    const root = sizes.indexOf(largest);
    const cells = active.flatMap((on, i) => (on ? [i] : []));
    const seed = cells.filter((i) => roots[i] === root);
    const selected = active.map((_, i) => roots[i] === root);
    const neighbors = active.map((): number[] => []);
    const cuts = active.map((): number[] => []);
    for (const [i, { a, b }] of edges.entries()) {
        const links = ctx.edge(i) === Separated ? cuts : neighbors;
        links[a]!.push(b);
        links[b]!.push(a);
    }

    function findCopies() {
        const copies: Copy[] = [];
        for (const target of cells)
            for (let d = 0; d < 8; d++) {
                const to = new Int32Array(active.length).fill(-1);
                const from = new Int32Array(active.length).fill(-1);
                for (const i of cells) {
                    let x = (i % width) - (root % width),
                        y = Math.floor(i / width) - Math.floor(root / width);
                    if (d & 1) [x, y] = [y, x];
                    if (d & 2) x = -x;
                    if (d & 4) y = -y;
                    x += target % width;
                    y += Math.floor(target / width);
                    const j = y * width + x;
                    if (
                        x < 0 ||
                        x >= width ||
                        y < 0 ||
                        y >= height ||
                        !active[j] ||
                        i === j ||
                        selected[j]
                    )
                        continue;
                    to[i] = j;
                    from[j] = i;
                }
                if (seed.some((i) => to[i] === -1)) continue;
                if (seed.some((i) => cuts[to[i]!]!.some((j) => selected[from[j]!]))) continue;
                // Only the connected part of the transform's domain containing the
                // seed can be used. Both sides must respect already separated edges.
                const domain = new Set([root]);
                for (const i of domain)
                    for (const j of neighbors[i]!) {
                        if (
                            to[j] !== -1 &&
                            !selected[from[j]!] &&
                            neighbors[to[i]!]!.includes(to[j]!)
                        )
                            domain.add(j);
                    }
                if (domain.size < largest) continue;
                // A region and its image need two distinct cells per source cell.
                const union = new Set(domain);
                for (const i of domain) union.add(to[i]!);
                copies.push({
                    to,
                    from,
                    capacity: Math.min(domain.size, Math.floor(union.size / 2)),
                });
            }

        return copies;
    }

    const copies = findCopies();
    const pool = new Map<string, Placement>();
    // Charge the search for testing transformations and building placements.
    let budget = 6_000_000;
    function record(regionCells: number[], options: Copy[]) {
        // Check coverage before computing a canonical key or building edges.
        const covered = new Set(regionCells);
        for (const { to } of options) for (const i of regionCells) covered.add(to[i]!);
        if (covered.size !== cells.length) return;
        // Removing a whole region must leave components tileable by whole copies.
        const visited = new Set(regionCells);
        for (const i of cells) {
            if (visited.has(i)) continue;
            const component = new Set([i]);
            for (const j of component) {
                visited.add(j);
                for (const k of neighbors[j]!) if (!visited.has(k)) component.add(k);
            }
            if (component.size % regionCells.length) return;
        }
        const key = shapeKey(regionCells, width);
        const placements = new Map<string, Placement>();
        covered.clear();
        function add(region: number[]) {
            const id = region.sort((a, b) => a - b).join(",");
            if (placements.has(id)) return;
            budget -= edges.length;
            const inside: number[] = [],
                boundary: number[] = [];
            const set = new Set(region);
            for (const [i, { a, b }] of edges.entries()) {
                if (set.has(a) && set.has(b)) inside.push(i);
                else if (set.has(a) || set.has(b)) boundary.push(i);
            }
            const p = { key, cells: region, inside, boundary };
            if (!compatiblePlacement(ctx, p)) return;
            placements.set(id, p);
            for (const i of region) covered.add(i);
        }
        add(regionCells.slice());
        if (!placements.size) return;
        for (const { to } of options) add(regionCells.map((i) => to[i]!));
        if (covered.size === cells.length) for (const [id, p] of placements) pool.set(id, p);
    }

    // Enumerate connected supersets once. Earlier frontier cells are excluded
    // from later siblings; only newly discovered cells are undone on return.
    const frontier: number[] = [];
    const seen = selected.slice();
    function extend(i: number) {
        for (const j of neighbors[i]!)
            if (!seen[j]) {
                seen[j] = true;
                frontier.push(j);
            }
    }
    for (const i of seed) extend(i);
    function grow(start: number, options: Copy[], size: number, needed: number) {
        if (seed.length === size) {
            budget -= options.length * size;
            record(seed, options);
            return;
        }
        for (let k = start; k < frontier.length; k++) {
            budget -= 1 + options.length;
            if (budget < 0) return;
            const i = frontier[k]!;
            if (cuts[i]!.some((j) => selected[j])) continue;
            const next = options.filter(({ to, from }) => {
                const j = to[i]!;
                return (
                    j !== -1 &&
                    !selected[j] &&
                    !selected[from[i]!] &&
                    !cuts[j]!.some((c) => selected[from[c]!])
                );
            });
            if (next.length < needed) continue;
            const end = frontier.length;
            selected[i] = true;
            seed.push(i);
            extend(i);
            grow(k + 1, next, size, needed);
            while (frontier.length > end) seen[frontier.pop()!] = false;
            seed.pop();
            selected[i] = false;
        }
    }
    for (let size = largest; size <= cells.length; size++) {
        if (cells.length % size || (ctx.facts.FixedArea && ctx.facts.FixedArea !== size)) continue;
        const needed = cells.length / size - 1;
        if (!needed) {
            if (ctx.possibleRegions().sizes.some((n) => n === size)) {
                record(cells, []);
            }
            break;
        }
        const options = copies.filter((c) => c.capacity >= size);
        if (options.length >= needed) grow(0, options, size, needed);
        // A partial pool cannot safely eliminate any solution.
        if (budget < 0) return;
    }
    return [...pool.values()];
}
