import type { SolverContext } from "../engine/context.ts";
import type { CompassCounts } from "./compass.ts";

import { Separated } from "../engine/model.ts";

export function minimumArea(c: CompassCounts) {
    return 1 + Math.max((c.Up ?? 0) + (c.Down ?? 0), (c.Left ?? 0) + (c.Right ?? 0));
}

type Used = { Up: number; Down: number; Left: number; Right: number };

function fits(c: CompassCounts, dx: number, dy: number, exact: boolean, used: Used) {
    if (exact) {
        // At equality, every other cell must contribute to each saturated axis.
        const vertical = (c.Up ?? 0) + (c.Down ?? 0);
        const horizontal = (c.Left ?? 0) + (c.Right ?? 0);
        if (vertical >= horizontal && !(dy < 0 ? c.Up : dy > 0 && c.Down)) return false;
        if (horizontal >= vertical && !(dx < 0 ? c.Left : dx > 0 && c.Right)) return false;
    }
    if (dx > 0 && c.Right !== undefined && (dx > c.Right || used.Right >= c.Right)) return false;
    if (dx < 0 && c.Left !== undefined && (-dx > c.Left || used.Left >= c.Left)) return false;
    if (dy > 0 && c.Down !== undefined && (dy > c.Down || used.Down >= c.Down)) return false;
    if (dy < 0 && c.Up !== undefined && (-dy > c.Up || used.Up >= c.Up)) return false;
    return true;
}

// With exactly one compass per region, each cell must be reachable from its
// owner without crossing a cut, another compass, or an impossible cell.
export function compassCover(
    ctx: SolverContext,
    clues: ReadonlyMap<number, CompassCounts>,
    incident: readonly number[][],
    exact: boolean,
    onFail?: (cell: number) => void,
) {
    const { board } = ctx;
    const { roots, sizes } = ctx.regions;
    const members = new Map<number, number[]>();
    for (let i = 0; i < board.active.length; i++) {
        if (!board.active[i]) continue;
        const r = roots[i]!;
        let list = members.get(r);
        if (!list) {
            list = [];
            members.set(r, list);
        }
        list.push(i);
    }
    const clueRoots = new Set<number>();
    for (const cell of clues.keys()) clueRoots.add(roots[cell]!);

    const possible = ctx.possibleRegions();
    const possibleDemand = new Int32Array(board.active.length);
    const { width, height } = board;
    const topDemand = new Int32Array(height + 1);
    const botDemand = new Int32Array(height + 1);
    const leftDemand = new Int32Array(width + 1);
    const rightDemand = new Int32Array(width + 1);
    const rowActive = new Int32Array(height);
    const colActive = new Int32Array(width);
    for (let i = 0; i < board.active.length; i++) {
        if (!board.active[i]) continue;
        rowActive[Math.floor(i / width)]!++;
        colActive[i % width]!++;
    }
    const owners = board.active.map(() => 0n);
    let bit = 1n;

    for (const [cell, c] of clues) {
        const x = cell % width,
            y = Math.floor(cell / width);
        const root = roots[cell]!;
        const own = members.get(root)!;
        const used: Used = { Up: 0, Down: 0, Left: 0, Right: 0 };
        const ownRow = new Int32Array(height);
        const ownCol = new Int32Array(width);
        for (const i of own) {
            const ix = i % width,
                iy = Math.floor(i / width);
            ownRow[iy]!++;
            ownCol[ix]!++;
            if (iy < y) used.Up++;
            else if (iy > y) used.Down++;
            if (ix < x) used.Left++;
            else if (ix > x) used.Right++;
        }
        if (
            (c.Up !== undefined && used.Up > c.Up) ||
            (c.Down !== undefined && used.Down > c.Down) ||
            (c.Left !== undefined && used.Left > c.Left) ||
            (c.Right !== undefined && used.Right > c.Right)
        ) {
            onFail?.(cell);
            return false;
        }

        const needUp = Math.max(0, (c.Up ?? 0) - used.Up);
        const needDown = Math.max(0, (c.Down ?? 0) - used.Down);
        const needLeft = Math.max(0, (c.Left ?? 0) - used.Left);
        const needRight = Math.max(0, (c.Right ?? 0) - used.Right);
        const need = sizes[root]! + Math.max(needUp + needDown, needLeft + needRight);
        const pr = possible.roots[cell]!;
        possibleDemand[pr] = possibleDemand[pr]! + need;
        if (possibleDemand[pr]! > possible.sizes[pr]!) {
            onFail?.(cell);
            return false;
        }

        // Accumulate guaranteed minimum cells in each prefix/suffix half-plane.
        let acc = 0;
        for (let k = 1; k < height; k++) {
            acc += ownRow[k - 1]!;
            topDemand[k] = topDemand[k]! + acc + (y <= k ? needUp : 0);
        }
        acc = 0;
        for (let k = height - 1; k >= 1; k--) {
            acc += ownRow[k]!;
            botDemand[k] = botDemand[k]! + acc + (y >= k - 1 ? needDown : 0);
        }
        acc = 0;
        for (let k = 1; k < width; k++) {
            acc += ownCol[k - 1]!;
            leftDemand[k] = leftDemand[k]! + acc + (x <= k ? needLeft : 0);
        }
        acc = 0;
        for (let k = width - 1; k >= 1; k--) {
            acc += ownCol[k]!;
            rightDemand[k] = rightDemand[k]! + acc + (x >= k - 1 ? needRight : 0);
        }

        const queue = own.slice();
        for (const i of own) owners[i] = owners[i]! | bit;
        let reachUp = used.Up,
            reachDown = used.Down,
            reachLeft = used.Left,
            reachRight = used.Right;
        for (const a of queue)
            for (const i of incident[a]!) {
                if (ctx.edge(i) === Separated) continue;
                const e = board.edges[i]!,
                    b = e.a === a ? e.b : e.a;
                if (owners[b]! & bit) continue;
                const rb = roots[b]!;
                if (rb !== root && clueRoots.has(rb)) continue;
                const bx = b % width,
                    by = Math.floor(b / width);
                if (rb !== root && !fits(c, bx - x, by - y, exact, used)) continue;
                owners[b] = owners[b]! | bit;
                queue.push(b);
                if (by < y) reachUp++;
                else if (by > y) reachDown++;
                if (bx < x) reachLeft++;
                else if (bx > x) reachRight++;
            }
        if (
            queue.length < need ||
            (c.Up !== undefined && reachUp < c.Up) ||
            (c.Down !== undefined && reachDown < c.Down) ||
            (c.Left !== undefined && reachLeft < c.Left) ||
            (c.Right !== undefined && reachRight < c.Right)
        ) {
            onFail?.(cell);
            return false;
        }
        bit <<= 1n;
    }
    let avail = 0;
    for (let k = 1; k < height; k++) {
        avail += rowActive[k - 1]!;
        if (topDemand[k]! > avail) return false;
    }
    avail = 0;
    for (let k = height - 1; k >= 1; k--) {
        avail += rowActive[k]!;
        if (botDemand[k]! > avail) return false;
    }
    avail = 0;
    for (let k = 1; k < width; k++) {
        avail += colActive[k - 1]!;
        if (leftDemand[k]! > avail) return false;
    }
    avail = 0;
    for (let k = width - 1; k >= 1; k--) {
        avail += colActive[k]!;
        if (rightDemand[k]! > avail) return false;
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
