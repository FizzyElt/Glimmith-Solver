import type { SolverContext } from "../engine/context.ts";

import { Separated, Unknown } from "../engine/model.ts";

// With two regions every cut flips sides. A signed component ID encodes
// relative sides even for groups not yet connected to either anchor.
export function twoRegions(
    ctx: SolverContext,
    a: number,
    b: number,
    areaA?: number,
    areaB?: number,
) {
    const { roots, sizes } = ctx.regions;
    const links = Array.from({ length: roots.length }, (): number[] => []);
    function opposite(x: number, y: number) {
        const u = roots[x]!,
            v = roots[y]!;
        links[u]!.push(v);
        links[v]!.push(u);
    }
    opposite(a, b);
    for (const [i, e] of ctx.board.edges.entries())
        if (ctx.edge(i) === Separated) opposite(e.a, e.b);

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
            for (const w of links[v]!) {
                if (!color[w]) {
                    color[w] = -color[v]!;
                    nodes.push(w);
                } else if (color[w] !== -color[v]!) return false;
            }
        }
        groups.push({ id: u + 1, nodes, positive, negative });
    }

    if (areaA !== undefined || areaB !== undefined) {
        const total = ctx.board.active.filter(Boolean).length;
        const target = areaA ?? total - areaB!;
        if (areaB !== undefined && target + areaB !== total) return false;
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
    return true;
}
