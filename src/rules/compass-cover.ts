import type { SolverContext } from "../engine/context.ts";
import type { CompassCounts } from "./compass.ts";

import { Separated } from "../engine/model.ts";

export function minimumArea(c: CompassCounts) {
    return 1 + Math.max((c.Up ?? 0) + (c.Down ?? 0), (c.Left ?? 0) + (c.Right ?? 0));
}

// At equality, every other cell must contribute to each saturated axis.
function fits(c: CompassCounts, dx: number, dy: number) {
    const vertical = (c.Up ?? 0) + (c.Down ?? 0);
    const horizontal = (c.Left ?? 0) + (c.Right ?? 0);
    if (vertical >= horizontal && !(dy < 0 ? c.Up : dy > 0 && c.Down)) return false;
    if (horizontal >= vertical && !(dx < 0 ? c.Left : dx > 0 && c.Right)) return false;
    return (
        dx <= (c.Right ?? Infinity) &&
        -dx <= (c.Left ?? Infinity) &&
        dy <= (c.Down ?? Infinity) &&
        -dy <= (c.Up ?? Infinity)
    );
}

// With exactly one compass per region, each cell must be reachable from its
// owner without crossing a cut, another compass, or an impossible cell.
export function compassCover(
    ctx: SolverContext,
    clues: ReadonlyMap<number, CompassCounts>,
    incident: readonly number[][],
) {
    const { board } = ctx;
    const owners = board.active.map(() => 0n);
    let bit = 1n;
    for (const [cell, c] of clues) {
        const x = cell % board.width,
            y = Math.floor(cell / board.width);
        const queue = [cell];
        owners[cell] = bit;
        for (const a of queue)
            for (const i of incident[a]!) {
                if (ctx.edge(i) === Separated) continue;
                const e = board.edges[i]!,
                    b = e.a === a ? e.b : e.a;
                if (clues.has(b) || owners[b]! & bit) continue;
                if (!fits(c, (b % board.width) - x, Math.floor(b / board.width) - y)) continue;
                owners[b] = owners[b]! | bit;
                queue.push(b);
            }
        if (queue.length < minimumArea(c)) return false;
        bit <<= 1n;
    }
    if (board.active.some((on, i) => on && !owners[i])) return false;
    for (const [i, { a, b }] of board.edges.entries()) {
        const left = owners[a]!,
            right = owners[b]!;
        if (left === right && !(left & (left - 1n))) {
            if (!ctx.join(i)) return false;
        } else if (!(left & right) && !ctx.separate(i)) return false;
    }
    return true;
}
