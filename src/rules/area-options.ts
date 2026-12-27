import type { BranchContext } from "../engine/branches.ts";
import type { SolverContext } from "../engine/context.ts";
import type { Board } from "../engine/model.ts";

import { shapeKey, type Placement } from "../shapes.ts";
import { supportCheck } from "./adjacent-placements.ts";
import { compatiblePlacement, forceCommonEdges, placementBranch } from "./placement-branch.ts";
import { shapePairs } from "./shape-pair.ts";

const groups = new WeakMap<Board, ReturnType<typeof createOptions>>();
export function numberedSize(board: Board, cell: number) {
    return groups.get(board)?.numbers.get(cell);
}

export function localOptions(board: Board) {
    let group = groups.get(board);
    if (!group) {
        group = createOptions(board);
        groups.set(board, group);
    }
    return group;
}

function createOptions(board: Board) {
    const numbers = new Map<number, number>();
    const pieces = new Map<number, readonly Placement[]>();
    const incident = board.active.map(() => [] as number[]);
    for (const [i, { a, b }] of board.edges.entries()) {
        incident[a]!.push(i);
        incident[b]!.push(i);
    }
    // Charge for cells visited in unique partial regions, including failed searches.
    // Never use a partial enumeration as an exhaustive domain.
    let remaining = 250_000;
    const cache = new Map<number, Placement[] | undefined>();
    const domainsByContext = new WeakMap<BranchContext, Map<number, Placement[]>>();
    function around(anchor: number, size: number) {
        const id = size * board.active.length + anchor;
        if (cache.has(id)) return cache.get(id);
        let budget = Math.min(40_000, remaining);
        const options: Omit<Placement, "key">[] = [];
        const seen = new Set<string>();
        function grow(cells: number[]) {
            const key = cells.join(",");
            if (seen.has(key)) return;
            seen.add(key);
            budget -= cells.length;
            remaining -= cells.length;
            if (budget < 0) return;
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
                };
                options.push(p);
                return;
            }
            for (const i of boundary) {
                const { a, b } = board.edges[i]!;
                const next = cells.includes(a) ? b : a;
                if (numbers.has(next) && numbers.get(next) !== size) continue;
                grow([...cells, next].sort((a, b) => a - b));
                if (budget < 0) return;
            }
        }
        grow([anchor]);
        const complete =
            budget < 0
                ? undefined
                : options.map((p) => ({ ...p, key: shapeKey(p.cells, board.width) }));
        cache.set(id, complete);
        return complete;
    }
    return {
        // Exhaustive only when every region is guaranteed to contain a symbol.
        symbolPlacements(symbols: Readonly<Uint8Array>) {
            if (numbers.size + pieces.size !== symbols.filter(Boolean).length) return;
            const all: Placement[] = [];
            for (const [cell, size] of numbers) {
                const options = around(cell, size);
                if (!options) return; // A partial pool could incorrectly rule out valid regions.
                all.push(...options);
            }
            for (const options of pieces.values()) all.push(...options);
            return all;
        },
        around,
        numbers,
        pieces,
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
            const available = new Map<number, Placement[] | undefined>();
            function options(cell: number, size: number) {
                const id = size * board.active.length + cell;
                if (!available.has(id))
                    available.set(
                        id,
                        around(cell, size)?.filter((p) => compatiblePlacement(ctx, p)),
                    );
                return available.get(id);
            }
            for (const [cell, placements] of pieces)
                domains.set(
                    roots[cell]!,
                    placements.filter((p) => compatiblePlacement(ctx, p)),
                );
            for (const [cell, n] of numbers) {
                const root = roots[cell]!;
                if (domains.has(root)) continue;
                const list = options(cell, n);
                if (list) domains.set(root, list);
            }
            const supported = supportCheck(ctx, domains);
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
                        return supported(root, p);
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
                            const list = options(other, kept[0]!.cells.length);
                            if (!list) continue;
                            domains.set(roots[other]!, list);
                            changed = true;
                        }
                    }
                }
            }
            for (const list of domains.values()) if (!forceCommonEdges(ctx, list)) return false;
            return true;
        },
    };
}
