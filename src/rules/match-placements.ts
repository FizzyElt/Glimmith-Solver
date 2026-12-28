import type { SolverContext } from "../engine/context.ts";

import { Separated } from "../engine/model.ts";
import { makePlacement, shapeKey, transformCell, type Placement } from "../shapes.ts";
import { compatiblePlacement } from "./placement-branch.ts";

// A partial region and each of its copies must be disjoint. Keep both directions
// of the isometry so adding one cell can check overlap in constant time.
interface Copy {
    to: Int32Array;
    from: Int32Array;
    capacity: number;
}

export function inferMatchPlacements(ctx: SolverContext) {
    const { active, edges, width } = ctx.board;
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

    const groups = active.map((): number[] => []);
    for (const i of cells) groups[roots[i]!]!.push(i);
    function findCopies() {
        const copies: Copy[] = [];
        for (const target of cells)
            for (let d = 0; d < 8; d++) {
                const to = new Int32Array(active.length).fill(-1);
                const from = new Int32Array(active.length).fill(-1);
                for (const i of cells) {
                    const j = transformCell(ctx.board, root, target, d, i);
                    if (j === -1 || i === j || selected[j]) continue;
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
            const p = makePlacement(ctx.board, region, key);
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
    // For a few large regions, choose where the copies go while growing the
    // shape. The identity represents the original region in every branch.
    function tile(size: number, needed: number, options: Copy[]) {
        const id = Int32Array.from(active, (_, i) => i);
        const maps: Copy[] = [{ to: id, from: id, capacity: size }];

        function visit(required: number[], options: Copy[]) {
            budget -= cells.length + options.length;
            if (budget < 0) return;
            // Every joined group touched by any image must also be included
            // in that image. Pull it back into the shared source region.
            const used = new Uint8Array(active.length);
            const chosen = new Set(required);
            for (const i of chosen) {
                if (chosen.size > size) return;
                for (const { to, from } of maps) {
                    const j = to[i]!;
                    if (j < 0 || used[j] || cuts[j]!.some((k) => chosen.has(from[k]!))) return;
                    used[j] = 1;
                    for (const k of groups[roots[j]!]!) {
                        if (from[k] === -1) return;
                        chosen.add(from[k]!);
                    }
                }
            }
            const region = [...chosen];
            // A path from the root must remain possible in every copy.
            const domain = new Set([root]);
            for (const i of domain)
                for (const j of neighbors[i]!) {
                    if (domain.has(j)) continue;
                    if (
                        maps.every(
                            ({ to }) =>
                                neighbors[to[i]!]!.includes(to[j]!) &&
                                (chosen.has(j) || !used[to[j]!]),
                        )
                    )
                        domain.add(j);
                }
            if (domain.size < size || region.some((i) => !domain.has(i))) return;
            if (maps.length === needed + 1 && region.length === size) {
                record(region, maps.slice(1));
                return;
            }
            const available =
                maps.length > needed
                    ? []
                    : options.filter(({ to }) => region.every((i) => to[i]! >= 0 && !used[to[i]!]));
            if (available.length + maps.length <= needed) return;
            // Branch on the least supported uncovered cell. Its preimage
            // must be in the source, via either an existing or a new map.
            let best: Copy[] | undefined;
            let target = -1;
            for (const j of cells) {
                if (used[j]) continue;
                const choices = maps.filter((m) => domain.has(m.from[j]!));
                for (const m of available) {
                    if (best && choices.length >= best.length) break;
                    if (domain.has(m.from[j]!)) choices.push(m);
                }
                if (!choices.length) return;
                if (!best || choices.length < best.length) {
                    best = choices;
                    target = j;
                }
            }
            for (const m of best!) {
                const add = !maps.includes(m);
                if (add) maps.push(m);
                visit([...region, m.from[target]!], available);
                if (add) maps.pop();
                if (budget < 0) return;
            }
        }
        visit(seed, options);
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
        if (options.length < needed) continue;
        if (needed <= 4) tile(size, needed, options);
        else grow(0, options, size, needed);
        // A partial pool cannot safely eliminate any solution.
        if (budget < 0) return;
    }
    return [...pool.values()];
}
