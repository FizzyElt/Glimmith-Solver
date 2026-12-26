import { Schema } from "effect";

import type { SolverContext } from "../engine/context.ts";
import type { Board } from "../engine/model.ts";

import { Separated } from "../engine/model.ts";
import { definePlugin, edgeFields } from "../engine/plugin.ts";
import { shapeKey, type Placement } from "../shapes.ts";
import { closedRegions } from "./closed-regions.ts";

type Pair = { a: number; b: number; same: boolean };
const pairs = new WeakMap<Board, Pair[]>();
function registerPair(board: Board, pair: Pair) {
    if (!pairs.has(board)) pairs.set(board, []);
    pairs.get(board)!.push(pair);
}

export function shapePairs(board: Board): readonly Pair[] {
    return pairs.get(board) ?? [];
}

function shapePair(name: string, requireSame: boolean) {
    return definePlugin(
        name,
        "clues",
        Schema.Struct({ ...edgeFields, _tag: Schema.Literal(name) }),
        (data, compiler) => {
            const index = compiler.edgeIndex(data);
            if (!compiler.claim("shape-pair:" + index, name)) return;
            compiler.setEdge(index, Separated);
            const { a, b } = compiler.board.edges[index]!;
            registerPair(compiler.board, { a, b, same: requireSame });
            return {
                validate: ({ labels, shapeOf }) =>
                    labels[a] !== labels[b] && (shapeOf(a) === shapeOf(b)) === requireSame,
                propagate(ctx) {
                    const candidates = ctx.candidates;
                    if (!candidates) return pairCheck(ctx)(a, b, requireSame);
                    const left = candidates.filter((c) => c.cells.includes(a));
                    const right = candidates.filter((c) => c.cells.includes(b));
                    function supported(c: Placement, others: Placement[]) {
                        return others.some(
                            (other) =>
                                (other.key === c.key) === requireSame &&
                                !c.cells.some((cell) => other.cells.includes(cell)),
                        );
                    }
                    ctx.retain((c) => {
                        if (c.cells.includes(a)) return supported(c, right);
                        if (c.cells.includes(b)) return supported(c, left);
                        return true;
                    });

                    return true;
                },
            };
        },
    );
}
export const twins = shapePair("Twins", true);
export const antiTwins = shapePair("AntiTwins", false);

// Share the scans across all pair clues, but never across edge changes or branches.
const checks = new WeakMap<
    SolverContext,
    { revision: number; check: ReturnType<typeof createCheck> }
>();
function pairCheck(ctx: SolverContext) {
    const cached = checks.get(ctx);
    if (cached?.revision === ctx.revision) return cached.check;
    const check = createCheck(ctx);
    checks.set(ctx, { revision: ctx.revision, check });
    return check;
}

function createCheck(ctx: SolverContext) {
    const { roots, sizes } = ctx.regions;
    const possible = ctx.possibleRegions();
    const closed = closedRegions(ctx);
    const keys = new Map<number, string>();
    function key(root: number) {
        if (!keys.has(root)) keys.set(root, shapeKey(closed.get(root)!, ctx.board.width));
        return keys.get(root)!;
    }
    const capacity = (cell: number) => possible.sizes[possible.roots[cell]!]!;
    return (a: number, b: number, same: boolean) => {
        const u = roots[a]!,
            v = roots[b]!;
        if (u === v) return false;
        // Twins need equal area even before either shape is fixed.
        if (same && (sizes[u]! > capacity(b) || sizes[v]! > capacity(a))) return false;
        if (!closed.has(u) || !closed.has(v)) return true;
        if (sizes[u] !== sizes[v]) return !same;
        return (key(u) === key(v)) === same;
    };
}
