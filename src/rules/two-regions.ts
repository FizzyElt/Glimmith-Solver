import type { SolverContext } from "../engine/context.ts";
import type { Compiler } from "../engine/plugin.ts";

import { cellNeighbors } from "../engine/geometry.ts";
import { type Board, Separated, Unknown } from "../engine/model.ts";
import { localOptions } from "./area-options.ts";
import { fenceRelations } from "./palisade.ts";

// With two regions every cut flips sides. A signed component ID encodes
// relative sides even for groups not yet connected to either anchor.
export function twoRegions(ctx: SolverContext, compiler: Compiler, pairs: number[][]) {
    const numbers = localOptions(compiler.board).numbers;
    const number = numbers.entries().next().value;
    const { neighbors, faces } = geometry(compiler.board);
    // Each full 2x2 square, like the rim, borders a face of the grid.
    // Alternating regions around a face cannot both stay connected.
    for (const boundary of faces) {
        let cuts = 0;
        for (const i of boundary) if (ctx.edge(i) === Separated) cuts++;
        if (cuts > 2) return false;
        if (cuts === 2)
            for (const i of boundary) if (ctx.edge(i) === Unknown && !ctx.join(i)) return false;
    }
    const { roots, sizes } = ctx.regions;
    const links = Array.from({ length: roots.length }, (): number[] => []);
    function relate(x: number, y: number, same = false) {
        const u = roots[x]!,
            v = roots[y]!;
        const sign = same ? 1 : -1;
        links[u]!.push(sign * (v + 1));
        links[v]!.push(sign * (u + 1));
    }
    for (const pair of pairs) relate(pair[0]!, pair[1]!);
    // Every size must be the first area or its complement. Equal numbers
    // fix a side only when the regions have different sizes.
    if (number) {
        const [anchor, target] = number;
        const other = ctx.facts.ActiveCells! - target;
        for (const [cell,n] of numbers) {
            if (n !== target && n !== other) return false;
            if (cell !== anchor && target !== other) relate(anchor,cell,n===target);
        }
    }
    for (const { a, b, same } of fenceRelations(compiler.board)) relate(a, b, same);
    for (const [i, e] of ctx.board.edges.entries()) if (ctx.edge(i) === Separated) relate(e.a, e.b);

    const color = new Int32Array(roots.length);
    const groups = [];
    for (const [u, size] of sizes.entries()) {
        if (!size || color[u]) continue;
        color[u] = u + 1;
        const nodes = [u];
        let positive = 0,
            negative = 0;
        for (const v of nodes) {
            if (color[v]! > 0) positive += sizes[v]!;
            else negative += sizes[v]!;
            for (const link of links[v]!) {
                const w = Math.abs(link) - 1,
                    expected = Math.sign(link) * color[v]!;
                if (!color[w]) {
                    color[w] = expected;
                    nodes.push(w);
                } else if (color[w] !== expected) return false;
            }
        }
        groups.push({ id: u + 1, nodes, positive, negative });
    }

    if (number || ctx.facts.FixedArea) {
        const [a, target] = number ?? [pairs[0]![0]!, ctx.facts.FixedArea!];
        const side = color[roots[a]!]!;
        // Each free group contributes either its positive or its negative
        // cells to A. Its orientation is forced if only one fits the target.
        let min = 0,
            max = 0;
        for (const { id, positive, negative } of groups) {
            if (id === Math.abs(side)) {
                const fixed = side > 0 ? positive : negative;
                min += fixed;
                max += fixed;
            } else {
                min += Math.min(positive, negative);
                max += Math.max(positive, negative);
            }
        }
        if (target < min || target > max) return false;
        for (const { id, nodes, positive, negative } of groups) {
            if (id === Math.abs(side)) continue;
            const otherMin = min - Math.min(positive, negative);
            const otherMax = max - Math.max(positive, negative);
            const fits = (n: number) => otherMin + n <= target && target <= otherMax + n;
            const pos = fits(positive),
                neg = fits(negative);
            if (!pos && !neg) return false;
            if (pos && neg) continue;
            for (const r of nodes) color[r] = color[r]! > 0 === pos ? side : -side;
        }
    }
    for (const [i, e] of ctx.board.edges.entries()) {
        if (ctx.edge(i) !== Unknown) continue;
        const x = color[roots[e.a]!]!,
            y = color[roots[e.b]!]!;
        if (Math.abs(x) !== Math.abs(y)) continue;
        if (!(x === y ? ctx.join(i) : ctx.separate(i))) return false;
    }
    // Cells forced onto one side must still be able to reach one another
    // without walking through a known cell of the other side.
    const seen = new Int32Array(roots.length);
    function connected(nodes: number[], side: number) {
        const start = nodes.find((r) => color[r] === side);
        if (start === undefined || !nodes.some((r) => r !== start && color[r] === side))
            return true;
        const queue = [start];
        seen[start] = side;
        for (const u of queue) {
            for (const v of neighbors[u]!) {
                if (seen[v] === side || color[roots[v]!] === -side) continue;
                seen[v] = side;
                queue.push(v);
            }
        }
        return nodes.every((r) => color[r] !== side || seen[r] === side);
    }
    for (const { id, nodes } of groups)
        if (nodes.length > 1 && (!connected(nodes, id) || !connected(nodes, -id))) return false;
    return true;
}

// Along the outer boundary of a full grid two connected regions cannot
// alternate A-B-A-B: the two connecting paths would have to cross.
const cache = new WeakMap<Board, { faces: number[][]; neighbors: number[][] }>();
function geometry(board: Board) {
    const cached = cache.get(board);
    if (cached) return cached;
    const { width: w, height: h, edges, active } = board;
    const neighbors = cellNeighbors(board),
        rim: number[] = [];
    const squares = active.map((): number[] => []);
    const full = active.every(Boolean) && w > 1 && h > 1;
    for (const [i, { a, b }] of edges.entries()) {
        if (w > 1 && b - a === 1) {
            if (a >= w) squares[a - w]!.push(i);
            if (a < w * (h - 1)) squares[a]!.push(i);
        } else {
            if (a % w > 0) squares[a - 1]!.push(i);
            if (a % w < w - 1) squares[a]!.push(i);
        }
        if (full && (b - a === 1 ? b < w || a >= w * (h - 1) : a % w === 0 || a % w === w - 1))
            rim.push(i);
    }
    const result = { neighbors, faces: [rim, ...squares.filter((s) => s.length === 4)] };
    cache.set(board, result);
    return result;
}
