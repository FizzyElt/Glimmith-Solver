import { Schema } from "effect";

import type { SolverContext } from "../engine/context.ts";

import { type Constraint, Unknown } from "../engine/model.ts";
import { type Compiler, definePlugin, positive } from "../engine/plugin.ts";
import { boundedPlacements } from "../shapes.ts";
import { alternatingPlacements } from "./alternating-placements.ts";
import { compatiblePlacement } from "./placement-branch.ts";
import { supportedCovers } from "./supported-covers.ts";

export const regionSize = definePlugin(
    "RegionSize",
    "rules",
    Schema.Struct({ _tag: Schema.Literal("RegionSize"), size: positive }),
    ({ size }, compiler) => bounds(compiler, size, size),
);

export const regionRange = definePlugin(
    "RegionRange",
    "rules",
    Schema.Struct({
        _tag: Schema.Literal("RegionRange"),
        min: Schema.optionalKey(positive),
        max: Schema.optionalKey(positive),
    }),
    ({ min, max }, compiler) => {
        if (min === undefined && max === undefined) throw new Error("請設定面積下限或上限");
        return bounds(compiler, min ?? 1, max ?? Number.MAX_SAFE_INTEGER);
    },
);

function bounds(compiler: Compiler, min: number, max: number): Omit<Constraint, "name"> {
    if (min > max) throw new Error("範圍下限不可大於上限");
    if (min === max) compiler.addFact("FixedArea", min);
    else compiler.addFact("AreaRange", { min, max });
    const accepts = (n: number) => n >= min && n <= max;
    return {
        fallbackPlacements(facts, initialContext) {
            // Small placement pools let Differentiation check every neighbor before
            // either region closes. Limit larger enumerations to small boards.
            const smallBoard = compiler.board.active.length <= 256;
            const alternating = smallBoard && facts.AdjacentDifferentArea && max === min + 1;
            const byDifference =
                facts.HasDifference && facts.AdjacentDifferentArea && max <= 5 && smallBoard;
            // Mismatch can exclude a chosen shape across disconnected islands.
            // Up to area five there are only 21 free polyominoes in total.
            const byShape =
                facts.DistinctShapes && smallBoard && max <= (facts.HasInequality ? 6 : 5);
            const usePool =
                byShape ||
                (facts.AdjacentDifferentArea && max <= 4 && smallBoard) ||
                (facts.HasInequality && max <= 3);
            if (!alternating && !byDifference && !usePool) return;
            const ctx = initialContext();
            if (!ctx) return [];
            if (alternating) {
                const pool = alternatingPlacements(compiler.board, ctx, min, max);
                if (pool) return pool;
                if (!byDifference && !usePool) return;
            }
            const pool = boundedPlacements(compiler.board, min, max).filter((p) =>
                compatiblePlacement(ctx, p),
            );
            if (byDifference) {
                const supported = supportedCovers(ctx, pool);
                if (supported) return supported;
                if (!usePool) return;
            }
            return pool;
        },
        acceptsPlacement: (c) => accepts(c.cells.length),
        validate: ({ regions }) => regions.every((region) => accepts(region.length)),
        propagate: (ctx) =>
            propagateBounds(ctx, min, max) &&
            (min < 4 || min === max || ctx.candidates !== undefined || minimumSpace(ctx, min)),
    };
}

export function propagateBounds(ctx: SolverContext, min: number, max: number) {
    const p = ctx.board;
    if (
        !propagateRegionExits(
            ctx,
            () => min,
            () => max,
        )
    )
        return false;
    // No final region can cross the perimeter of a possible component.
    const possible = ctx.possibleRegions();
    if (possible.sizes.some((n) => Math.ceil(n / max) > Math.floor(n / min))) return false;
    // A component smaller than two minimum regions must stay together.
    for (const [i, { a }] of p.edges.entries()) {
        if (ctx.edge(i) === Unknown && possible.sizes[possible.roots[a]!]! < 2 * min) {
            if (!ctx.join(i)) return false;
        }
    }
    return true;
}

export function propagateRegionExits(
    ctx: SolverContext,
    min: (root: number) => number,
    max: (root: number) => number,
) {
    const p = ctx.board;
    const { roots, sizes } = ctx.regions;
    const exits = new Int32Array(roots.length);
    const last = new Int32Array(roots.length);
    for (const [i, { a, b }] of p.edges.entries()) {
        if (ctx.edge(i) !== Unknown) continue;
        const x = roots[a]!,
            y = roots[b]!;
        if (x === y) continue;
        // A merged region must fit both intervals and contain both fragments.
        if (Math.max(min(x), min(y), sizes[x]! + sizes[y]!) > Math.min(max(x), max(y))) {
            if (!ctx.separate(i)) return false;
            continue;
        }
        exits[x] = exits[x]! + 1;
        exits[y] = exits[y]! + 1;
        last[x] = last[y] = i;
    }
    for (const [i, n] of sizes.entries()) {
        if (!n) continue;
        if (Math.max(n, min(i)) > max(i)) return false;
        if (n >= min(i)) continue;
        if (exits[i] === 0) return false;
        if (exits[i] === 1 && !ctx.join(last[i]!)) return false;
    }
    return true;
}

// Every fragment must be able to grow to the minimum without crossing
// a cut to one of its own neighbors. Test each exit by omitting its root.
function minimumSpace(ctx: SolverContext, min: number) {
    const { roots, sizes } = ctx.regions;
    const neighbors = Array.from(roots, () => new Map<number, number>());
    const cuts = Array.from(roots, () => [] as number[]);
    for (const [i, { a, b }] of ctx.board.edges.entries()) {
        const x = roots[a]!,
            y = roots[b]!;
        if (x === y) continue;
        if (ctx.edge(i) === Unknown) {
            neighbors[x]!.set(y, i);
            neighbors[y]!.set(x, i);
        } else {
            cuts[x]!.push(y);
            cuts[y]!.push(x);
        }
    }
    const seen = new Int32Array(roots.length);
    let stamp = 0;
    for (const [r, n] of sizes.entries()) {
        if (!n || n >= min) continue;
        for (const [skip, edge] of neighbors[r]!) {
            stamp++;
            seen[r] = seen[skip] = stamp;
            for (const x of cuts[r]!) seen[x] = stamp;
            const queue = [r];
            let space = n;
            outer: for (const x of queue)
                for (const y of neighbors[x]!.keys()) {
                    if (seen[y] === stamp) continue;
                    seen[y] = stamp;
                    space += sizes[y]!;
                    if (space >= min) break outer;
                    queue.push(y);
                }
            if (space < min && !ctx.join(edge)) return false;
        }
    }
    return true;
}
