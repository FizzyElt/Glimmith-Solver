import type { SolverContext } from "../engine/context.ts";

import { Unknown } from "../engine/model.ts";
import { makePlacement, type Placement } from "../shapes.ts";

// If no fragment contains a complete set and there are two marked fragments
// per region on average, every region must contain exactly two.
export function rosePaths(ctx: SolverContext, bits: Uint8Array, required: number, count: number) {
    const { board } = ctx;
    const { roots, sizes } = ctx.regions;
    const masks = new Uint8Array(bits.length);
    for (const [i, bit] of bits.entries()) masks[roots[i]!]! |= bit;
    const marked = [...masks.keys()].filter((i) => masks[i]);
    if (marked.length !== 2 * count || masks.includes(required)) return;
    const owner = new Int32Array(bits.length).fill(-1);
    const pairs: { head: number; end: number }[] = [];
    for (const a of marked) {
        const matches = marked.filter((b) => masks[b] === (required ^ masks[a]!));
        if (!matches.length) return [];
        if (matches.length !== 1) return;
        const b = matches[0]!;
        if (a < b) {
            owner[a] = owner[b] = pairs.length;
            pairs.push({ head: a, end: b });
        }
    }

    // Parallel edges between already joined fragments represent the same move.
    const neighbors = board.active.map(() => new Set<number>());
    for (const [i, { a, b }] of board.edges.entries()) {
        if (ctx.edge(i) !== Unknown) continue;
        const x = roots[a]!,
            y = roots[b]!;
        neighbors[x]!.add(y);
        neighbors[y]!.add(x);
    }
    const pool = new Map<string, Placement>();
    let budget = 4_000_000;
    function search(open: typeof pairs, free: number): boolean {
        if (!open.length) {
            // Unused fragments could extend the paths in other ways. Only a
            // full cover proves that the paths themselves are whole regions.
            if (free) return false;
            const regions = pairs.map((): number[] => []);
            for (const [i, on] of board.active.entries())
                if (on) regions[owner[roots[i]!]!]!.push(i);
            for (const cells of regions) {
                const key = cells.join();
                if (!pool.has(key)) pool.set(key, makePlacement(board, cells));
            }
            return true;
        }
        let best = open[0]!;
        let choices: number[] | undefined;
        for (const pair of open) {
            const { head, end } = pair;
            // Once adjacent, the endpoints already have a path. A longer
            // detour would leave spare cells in this shorter path cover.
            if (neighbors[head]!.has(end))
                return search(
                    open.filter((p) => p !== pair),
                    free,
                );
            const seen = new Set([head]);
            for (const a of seen) {
                if (--budget < 0) return false;
                if (a === end) break;
                for (const b of neighbors[a]!) if (owner[b] === -1 || b === end) seen.add(b);
            }
            if (!seen.has(end)) return true;
            const next = [...neighbors[head]!].filter((b) => owner[b] === -1);
            if (!choices || next.length < choices.length) {
                best = pair;
                choices = next;
            }
        }
        const start = best.head;
        for (const b of choices!) {
            best.head = b;
            owner[b] = owner[start]!;
            if (!search(open, free - 1)) return false;
            owner[b] = -1;
            best.head = start;
        }
        return true;
    }
    if (search(pairs, sizes.filter(Boolean).length - marked.length)) return [...pool.values()];
}
