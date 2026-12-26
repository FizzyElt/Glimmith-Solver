import type { BranchContext } from "../engine/branches.ts";
import type { SolverContext } from "../engine/context.ts";
import type { Board } from "../engine/model.ts";

import { Joined, Separated } from "../engine/model.ts";
import { shapeKey, type Placement } from "../shapes.ts";
import { placementBranch } from "./placement-branch.ts";
import { shapePairs } from "./shape-pair.ts";

// Enumerate connected regions around a numbered cell. Only expand small areas:
// larger clues keep the general reachability and size propagation.
export function areaOptions(board: Board, numbers: Map<number, number>) {
    const incident = board.active.map(() => [] as number[]);
    for (const [i, { a, b }] of board.edges.entries()) {
        incident[a]!.push(i);
        incident[b]!.push(i);
    }
    const cache = new Map<number, Placement[]>();
    const domainsByContext = new WeakMap<BranchContext, Map<number, Placement[]>>();
    function around(anchor: number, size: number) {
        const id = size * board.active.length + anchor;
        const cached = cache.get(id);
        if (cached) return cached;
        const options: Placement[] = [];
        const seen = new Set<string>();
        function grow(cells: number[]) {
            const key = cells.join(",");
            if (seen.has(key)) return;
            seen.add(key);
            const boundary = new Set<number>(),
                inside: number[] = [];
            for (const cell of cells)
                for (const i of incident[cell]!) {
                    if (boundary.delete(i)) inside.push(i);
                    else boundary.add(i);
                }
            if (cells.length === size) {
                const p = {
                    cells,
                    inside,
                    boundary: [...boundary],
                    key: shapeKey(cells, board.width),
                };
                options.push(p);
                return;
            }
            for (const i of boundary) {
                const { a, b } = board.edges[i]!;
                const next = cells.includes(a) ? b : a;
                if (numbers.has(next) && numbers.get(next) !== size) continue;
                grow([...cells, next].sort((a, b) => a - b));
            }
        }
        grow([anchor]);
        cache.set(id, options);
        return options;
    }
    return {
        *suggest(ctx: BranchContext) {
            for (const options of domainsByContext.get(ctx)?.values() ?? [])
                if (options.length > 1) yield { branches: options.map(placementBranch) };
        },
        propagate(ctx: SolverContext) {
            if (ctx.candidates) return true;
            const domains = new Map<number, Placement[]>();
            domainsByContext.set(ctx, domains);
            const { roots } = ctx.regions;
            // Only geometry is cached across branches. Filter against the current edges and rules.
            const available = new Map<number, Placement[]>();
            function options(cell: number, size: number) {
                const id = size * board.active.length + cell;
                if (!available.has(id))
                    available.set(
                        id,
                        around(cell, size).filter(
                            (p) =>
                                p.inside.every((i) => ctx.edge(i) !== Separated) &&
                                p.boundary.every((i) => ctx.edge(i) !== Joined) &&
                                ctx.allows(p),
                        ),
                    );
                return available.get(id)!;
            }
            for (const [cell, n] of numbers)
                if (n <= 6) domains.set(roots[cell]!, options(cell, n));
            const links = shapePairs(board);
            // Every candidate touching a marked edge needs a disjoint partner.
            // Twins determine the partner size even if the far side has no number.
            let changed = true;
            while (changed) {
                changed = false;
                for (const [root, list] of domains) {
                    const kept = list.filter((p) => {
                        for (const { a, b, same } of links) {
                            const other = p.cells.includes(a)
                                ? b
                                : p.cells.includes(b)
                                  ? a
                                  : undefined;
                            if (other === undefined) continue;
                            const peers =
                                domains.get(roots[other]!) ??
                                (same ? options(other, p.cells.length) : undefined);
                            if (
                                peers &&
                                !peers.some(
                                    (q) =>
                                        (p.key === q.key) === same &&
                                        !p.cells.some((c) => q.cells.includes(c)),
                                )
                            )
                                return false;
                        }
                        return true;
                    });
                    if (!kept.length) return false;
                    if (kept.length !== list.length) {
                        domains.set(root, kept);
                        changed = true;
                    }
                    // Only commit a new domain when the marked endpoint is already joined to this root.
                    for (const { a, b, same } of links) {
                        if (!same) continue;
                        const other = roots[a] === root ? b : roots[b] === root ? a : undefined;
                        if (other !== undefined && !domains.has(roots[other]!)) {
                            domains.set(roots[other]!, options(other, kept[0]!.cells.length));
                            changed = true;
                        }
                    }
                }
            }
            for (const list of domains.values()) {
                for (const i of list[0]!.inside)
                    if (list.every((p) => p.inside.includes(i)) && !ctx.join(i)) return false;
                for (const i of list[0]!.boundary)
                    if (list.every((p) => p.boundary.includes(i)) && !ctx.separate(i)) return false;
            }
            return true;
        },
    };
}
