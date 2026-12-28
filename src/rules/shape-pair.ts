import { Schema } from "effect";

import type { SolverContext } from "../engine/context.ts";
import type { Board } from "../engine/model.ts";

import { Separated } from "../engine/model.ts";
import { definePlugin, edgeFields } from "../engine/plugin.ts";
import { compilePool, shapeKey, type Placement } from "../shapes.ts";
import { closedRegions } from "./closed-regions.ts";
import { compatiblePlacement, forceCommonEdges } from "./placement-branch.ts";
import { twinPlacements } from "./twin-placements.ts";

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
            if (!compiler.claim("boundary-symbol:" + index, name)) return;
            compiler.setEdge(index, Separated);
            const { a, b } = compiler.board.edges[index]!;
            compiler.addFact(requireSame ? "HasSameShapePair" : "HasDifferentShapePair", true);
            const pair = { a, b, same: requireSame };
            registerPair(compiler.board, pair);
            return {
                probeEdges: true,
                fallbackPlacements(facts, initialContext) {
                    if (
                        !requireSame ||
                        facts.RegionCount !== 2 ||
                        compiler.board.active.length > 256
                    )
                        return;
                    // A single Twins edge already identifies both regions.
                    if (shapePairs(compiler.board).find((p) => p.same) !== pair) return;
                    const ctx = initialContext();
                    return ctx ? twinPlacements(compiler.board, ctx, a) : [];
                },
                validate: ({ labels, shapeOf }) =>
                    labels[a] !== labels[b] && (shapeOf(a) === shapeOf(b)) === requireSame,
                propagate(ctx) {
                    if (!checkRelations(ctx, compiler.board)) return false;
                    const candidates = ctx.candidates;
                    if (!candidates) return true;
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

// Geometry is immutable. Only cache unfiltered placements, never branch decisions.
const caches = new WeakMap<Board, Map<string, readonly Placement[]>>();
export function copies(board: Board, cells: readonly number[], anchor?: number) {
    let cache = caches.get(board);
    if (!cache) {
        cache = new Map();
        caches.set(board, cache);
    }
    const id = anchor + ":" + cells.join(",");
    const cached = cache.get(id);
    if (cached) return cached;
    const { width, height, edges, active } = board;
    const rows = Array.from({ length: height }, () => Array<string>(width).fill("."));
    for (const cell of cells) rows[Math.floor(cell / width)]![cell % width] = "#";
    const { placements } = compilePool(
        [rows.map((row) => row.join(""))],
        width,
        height,
        active,
        edges,
        anchor,
    );
    if (cache.size >= 512) cache.clear();
    if (placements.length * cells.length <= 1024) cache.set(id, placements);
    return placements;
}

const checked = new WeakMap<SolverContext, number>();
function checkRelations(ctx: SolverContext, board: Board) {
    if (checked.get(ctx) === ctx.revision) return true;
    checked.set(ctx, ctx.revision);
    const links = shapePairs(board);
    const { roots, sizes } = ctx.regions;
    // Equal shape does not imply connectivity. Keep the shape classes separate.
    const parent = roots.slice();
    function find(cell: number) {
        while (parent[cell] !== cell) {
            parent[cell] = parent[parent[cell]!]!;
            cell = parent[cell]!;
        }
        return cell;
    }
    const members = new Set<number>();
    for (const { a, b, same } of links) {
        if (roots[a] === roots[b]) return false;
        members.add(roots[a]!);
        members.add(roots[b]!);
        if (same) parent[find(a)] = find(b);
    }
    for (const { a, b, same } of links) if (!same && find(a) === find(b)) return false;
    const possible = ctx.possibleRegions();
    const closed = closedRegions(ctx);
    // If all other regions are closed, a Twins pair must tile the remaining cells.
    if (
        !ctx.candidates &&
        ctx.facts.RegionCount === closed.size + 2 &&
        closed.size &&
        board.active.length <= 256
    ) {
        const pair = links.find(
            ({ a, b, same }) => same && !closed.has(roots[a]!) && !closed.has(roots[b]!),
        );
        if (pair) {
            const active = board.active.map((on, i) => on && !closed.has(roots[i]!));
            const pool = twinPlacements(board, ctx, pair.a, active);
            if (pool) {
                const options = pool.filter(
                    (p) => p.cells.includes(pair.a) && compatiblePlacement(ctx, p),
                );
                if (!forceCommonEdges(ctx, options)) return false;
            }
        }
    }
    const fixed = new Map<number, { cells: number[]; key: string }>();
    const minimum = new Map<number, number>();
    for (const r of members) {
        const id = find(r);
        minimum.set(id, Math.max(minimum.get(id) ?? 0, sizes[r]!));
        const cells = closed.get(r);
        if (!cells) continue;
        const key = shapeKey(cells, board.width);
        const previous = fixed.get(id);
        if (previous && previous.key !== key) return false;
        fixed.set(id, { cells, key });
    }
    for (const { a, b, same } of links) {
        const left = fixed.get(find(a));
        if (!same && left && left.key === fixed.get(find(b))?.key) return false;
    }
    for (const r of members) {
        const id = find(r);
        if (minimum.get(id)! > possible.sizes[possible.roots[r]!]!) return false;
        const shape = fixed.get(id);
        if (!shape || closed.has(r)) continue;
        if (sizes[r]! > shape.cells.length) return false;
        if (ctx.candidates) {
            ctx.retain((p) => !p.cells.includes(r) || p.key === shape.key);
            continue;
        }
        // A large shape can have up to eight placements per cell at one anchor.
        // Skip costly enumeration as a whole, never prune from an incomplete list.
        if (shape.cells.length > 128) continue;
        const options = copies(board, shape.cells, r).filter((p) => compatiblePlacement(ctx, p));
        if (!forceCommonEdges(ctx, options)) return false;
    }
    return true;
}
