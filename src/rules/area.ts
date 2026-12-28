import { Schema } from "effect";

import type { SolverContext } from "../engine/context.ts";

import { Separated, Unknown } from "../engine/model.ts";
import { type Compiler, definePlugin, positive, edgeFields } from "../engine/plugin.ts";
import { constrainCapacity } from "./area-capacity.ts";
import { localOptions, numberedSize } from "./area-options.ts";
import { largeRegionCover } from "./large-region-cover.ts";
import { twoAreaPlacements } from "./two-area-placements.ts";
import { towerSquares } from "./watchtower.ts";

// Compile all numbered cells on one board into a shared constraint.
export function areaAt(compiler: Compiler, cell: number) {
    return numberedSize(compiler.board, cell);
}
export const area = definePlugin(
    "Area",
    "clues",
    Schema.Struct({
        _tag: Schema.Literal("Area"),
        cell: edgeFields.cell,
        size: positive,
    }),
    ({ cell: [x, y], size }, compiler) => {
        const { board } = compiler;
        const cell = y * board.width + x;
        if (x >= board.width || !board.active[cell]) throw new Error("Invalid Area cell");
        compiler.claimSymbol(cell, "Area");
        compiler.hintRegion({ size });
        const local = localOptions(board);
        const numbers = local.numbers;
        numbers.set(cell, size);
        if (numbers.size > 1) return;
        const count = board.active.filter(Boolean).length;

        return {
            fallbackPlacements: (facts) =>
                largeRegionCover(board, numbers, facts) ??
                twoAreaPlacements(board, numbers, towerSquares(board)),
            *suggest(ctx) {
                if (!local.pieces.size) yield* local.suggest(ctx);
            },
            acceptsPlacement: ({ cells }) =>
                cells.every((i) => !numbers.has(i) || numbers.get(i) === cells.length),
            validate: ({ labels, regions }) => {
                for (const [i, n] of numbers)
                    if (regions[labels[i]! - 1]!.length !== n) return false;
                return true;
            },
            propagate(ctx) {
                const targets = [...new Set(numbers.values())];
                const total = targets.reduce((a, b) => a + b, 0);
                if (total > count) return false;
                const { roots, sizes } = ctx.regions;
                const required = new Map<number, number>();
                for (const [i, n] of numbers) {
                    const r = roots[i]!;
                    if (sizes[r]! > n || (required.has(r) && required.get(r) !== n)) return false;
                    required.set(r, n);
                }
                // At equality there is exactly one region per distinct value and no spare cells.
                if (total === count) return propagateExact(ctx, required, targets);
                const before = ctx.revision;
                if (targets.some((n) => n >= 9) && !constrainCapacity(ctx, required)) return false;
                if (ctx.revision !== before) return true;
                const exits = new Map<number, number[]>();
                for (const [i, { a, b }] of board.edges.entries()) {
                    const u = roots[a]!,
                        v = roots[b]!;
                    if (ctx.edge(i) !== Unknown || u === v) continue;
                    const m = required.get(u),
                        n = required.get(v);
                    if ((m && n && m !== n) || sizes[u]! + sizes[v]! > (m ?? n ?? Infinity)) {
                        if (!ctx.separate(i)) return false;
                    } else
                        for (const r of [u, v]) {
                            if (!exits.has(r)) exits.set(r, []);
                            exits.get(r)!.push(i);
                        }
                }
                const possible = ctx.possibleRegions();
                const filled = new Set<number>();
                for (const [r, n] of required) {
                    if (sizes[r] === n) continue;
                    const options = exits.get(r);
                    if (!options || possible.sizes[possible.roots[r]!]! < n) return false;
                    if (possible.sizes[possible.roots[r]!] === n) filled.add(possible.roots[r]!);
                    if (options.length === 1 && !ctx.join(options[0]!)) return false;
                }
                // If all reachable cells are needed, every internal edge must join.
                if (filled.size)
                    for (const [i, { a, b }] of board.edges.entries()) {
                        const root = possible.roots[a]!;
                        if (filled.has(root) && root === possible.roots[b] && !ctx.join(i))
                            return false;
                    }
                return local.pieces.size > 0 || local.propagate(ctx);
            },
        };
    },
);

export function propagateExact(
    ctx: SolverContext,
    required: Map<number, number>,
    targets: number[],
) {
    const { roots, sizes } = ctx.regions;
    const nodes = Array.from(sizes.keys()).filter((i) => sizes[i]);
    const domains = new Map(
        nodes.map((i) => [
            i,
            new Set(required.has(i) ? [required.get(i)!] : targets.filter((t) => t >= sizes[i]!)),
        ]),
    );
    const links = Array.from({ length: roots.length }, (): number[] => []);
    const cuts: [number, number][] = [];
    for (const [i, { a, b }] of ctx.board.edges.entries()) {
        const u = roots[a]!,
            v = roots[b]!;
        if (ctx.edge(i) === Separated) cuts.push([u, v]);
        else if (u !== v) {
            links[u]!.push(v);
            links[v]!.push(u);
        }
    }
    const domain = (i: number) => domains.get(i)!;
    const comparisons = ctx.areaComparisons;
    let changed = true;
    while (changed) {
        changed = false;
        function remove(i: number, t: number) {
            if (domain(i).delete(t)) changed = true;
        }
        for (const [u, v] of cuts) {
            if (domain(u).size === 1) remove(v, domain(u).values().next().value!);
            if (domain(v).size === 1) remove(u, domain(v).values().next().value!);
        }
        // Keep only areas with a strictly ordered partner across each marked edge.
        for (const { large, small } of comparisons?.values() ?? []) {
            const a = roots[large]!,
                b = roots[small]!;
            const lower = Math.min(...domain(b)),
                upper = Math.max(...domain(a));
            for (const t of domain(a)) if (t <= lower) remove(a, t);
            for (const t of domain(b)) if (t >= upper) remove(b, t);
        }
        for (const t of targets) {
            const fixed = nodes.filter((i) => domain(i).has(t) && domain(i).size === 1);
            const used = fixed.reduce((n, i) => n + sizes[i]!, 0);
            if (!fixed.length || used > t) return false;
            for (const i of nodes) if (domain(i).size > 1 && used + sizes[i]! > t) remove(i, t);
            const costs = connectionCosts(nodes, fixed, links, sizes, domain, t);
            for (const i of nodes) if (costs[i]! + used > t) remove(i, t);
            if (fixed.some((i) => !domain(i).has(t))) return false;
            const reachable = new Set([fixed[0]!]);
            for (const i of reachable)
                for (const j of links[i]!) if (domain(j).has(t)) reachable.add(j);
            if (fixed.some((i) => !reachable.has(i))) return false;
            const available = Array.from(reachable).reduce((n, i) => n + sizes[i]!, 0);
            if (available < t) return false;
            for (const i of nodes) {
                if (!reachable.has(i)) remove(i, t);
                else if (available - sizes[i]! < t)
                    for (const other of domain(i)) if (other !== t) remove(i, other);
            }
        }
        if (nodes.some((i) => !domain(i).size)) return false;
    }
    for (const [i, { a, b }] of ctx.board.edges.entries()) {
        const left = domain(roots[a]!),
            right = domain(roots[b]!);
        if (!Array.from(left).some((t) => right.has(t))) {
            if (!ctx.separate(i)) return false;
        } else if (left.size === 1 && right.size === 1 && !ctx.join(i)) return false;
    }
    return true;
}

// Lower bound on additional area needed to connect numbered components through each node.
// Subsets represent terminals of a Steiner tree. Forced cells already count toward
// the target; optional joined components cost their full area.
function connectionCosts(
    nodes: number[],
    fixed: number[],
    links: number[][],
    sizes: Int32Array,
    domain: (i: number) => Set<number>,
    target: number,
) {
    // Cap exponential subset work. Omitting terminals only weakens the lower bound.
    const terminals = fixed.slice(0, 5);
    const cost = (i: number) => (domain(i).size === 1 ? 0 : sizes[i]!);
    const limit = 1 << terminals.length;
    const dp = Array.from({ length: limit }, () => new Float64Array(sizes.length).fill(Infinity));
    for (const [i, r] of terminals.entries()) dp[1 << i]![r] = 0;
    for (let mask = 1; mask < limit; mask++) {
        const dist = dp[mask]!;
        for (let a = (mask - 1) & mask; a; a = (a - 1) & mask) {
            const b = mask ^ a;
            if (a > b) continue;
            for (const i of nodes) {
                const joined = dp[a]![i]! + dp[b]![i]! - cost(i);
                if (joined < dist[i]!) dist[i] = joined;
            }
        }
        const queue = nodes.filter((i) => dist[i] !== Infinity);
        for (const i of queue) {
            for (const j of links[i]!) {
                if (!domain(j).has(target)) continue;
                const d = dist[i]! + cost(j);
                if (d < dist[j]!) {
                    dist[j] = d;
                    queue.push(j);
                }
            }
        }
    }
    return dp[limit - 1]!;
}
