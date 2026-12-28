import type { SolverContext } from "../engine/context.ts";
import type { Board } from "../engine/model.ts";
import type { CompassCounts } from "./compass.ts";

export function minimumArea(c: CompassCounts) {
    return 1 + Math.max((c.Up ?? 0) + (c.Down ?? 0), (c.Left ?? 0) + (c.Right ?? 0));
}

type AxisCounts = ReturnType<typeof boardAxisCounts>;

export interface DirectionLimit {
    key: keyof CompassCounts;
    target: number;
    includes: (i: number) => boolean;
}

export interface CompassEntry {
    readonly cell: number;
    readonly x: number;
    readonly y: number;
    readonly counts: CompassCounts;
    readonly limits: readonly DirectionLimit[];
    excluded?: number[];
    fails: number;
}

export function createEntry(
    board: Board,
    x: number,
    y: number,
    counts: CompassCounts,
): CompassEntry {
    // Each direction covers an entire half-plane, including diagonal cells.
    const tests = {
        Up: (i: number) => i < y * board.width,
        Down: (i: number) => i >= (y + 1) * board.width,
        Left: (i: number) => i % board.width < x,
        Right: (i: number) => i % board.width > x,
    };
    const limits = (Object.keys(counts) as (keyof CompassCounts)[]).map((key) => ({
        key,
        target: counts[key]!,
        includes: tests[key],
    }));
    return { cell: y * board.width + x, x, y, counts, limits, fails: 0 };
}

export function boardAxisCounts(board: Board) {
    const rows = new Int32Array(board.height);
    const cols = new Int32Array(board.width);
    let total = 0;
    for (let y = 0; y < board.height; y++) {
        for (let x = 0; x < board.width; x++) {
            if (!board.active[y * board.width + x]) continue;
            rows[y]!++;
            cols[x]!++;
            total++;
        }
    }
    const prefixRow = new Int32Array(board.height + 1);
    for (let y = 0; y < board.height; y++) prefixRow[y + 1] = prefixRow[y]! + rows[y]!;
    const prefixCol = new Int32Array(board.width + 1);
    for (let x = 0; x < board.width; x++) prefixCol[x + 1] = prefixCol[x]! + cols[x]!;
    return { rows, cols, prefixRow, prefixCol, total };
}

function maximumArea(board: Board, axes: AxisCounts, cell: number, c: CompassCounts) {
    const { rows, cols, prefixRow, prefixCol, total } = axes;
    const x = cell % board.width,
        y = Math.floor(cell / board.width);
    const maxV = (c.Up ?? prefixRow[y]!) + rows[y]! + (c.Down ?? total - prefixRow[y + 1]!);
    const maxH = (c.Left ?? prefixCol[x]!) + cols[x]! + (c.Right ?? total - prefixCol[x + 1]!);
    return Math.min(maxV, maxH);
}

export function computeExcluded(
    board: Board,
    axes: AxisCounts,
    clues: ReadonlyMap<number, CompassEntry>,
    entry: CompassEntry,
) {
    const { x: cx, y: cy, counts: c } = entry;
    const minSelf = minimumArea(c);
    const maxSelf = maximumArea(board, axes, entry.cell, c);
    const fails = (
        n: number | undefined,
        m: number | undefined,
        distance: number,
        stripMax: number,
    ) => {
        if (n === undefined) return false;
        if (distance > 0) {
            if (n < distance + (m ?? 0)) return true;
            return m !== undefined && n - m > stripMax;
        }
        if (m === undefined) return false;
        return distance === 0 ? n !== m : m < n - distance;
    };
    const list: number[] = [];
    for (let i = 0; i < board.active.length; i++) {
        if (!board.active[i]) continue;
        const ox = i % board.width,
            oy = Math.floor(i / board.width);
        const dx = ox - cx,
            dy = oy - cy;
        const other = clues.get(i)?.counts;
        const stripUp = dy < 0 ? axes.prefixRow[cy]! - axes.prefixRow[oy]! : 0;
        const stripDown = dy > 0 ? axes.prefixRow[oy + 1]! - axes.prefixRow[cy + 1]! : 0;
        const stripLeft = dx < 0 ? axes.prefixCol[cx]! - axes.prefixCol[ox]! : 0;
        const stripRight = dx > 0 ? axes.prefixCol[ox + 1]! - axes.prefixCol[cx + 1]! : 0;
        if (
            fails(c.Up, other?.Up, -dy, stripUp) ||
            fails(c.Down, other?.Down, dy, stripDown) ||
            fails(c.Left, other?.Left, -dx, stripLeft) ||
            fails(c.Right, other?.Right, dx, stripRight)
        ) {
            list.push(i);
            continue;
        }
        if (!other) continue;
        const maxBoth = Math.min(maxSelf, maximumArea(board, axes, i, other));
        if (
            minSelf > maxBoth ||
            minimumArea(other) > maxBoth ||
            (dy < 0 && (c.Down ?? 0) + (other.Up ?? 0) - dy + 1 > maxBoth) ||
            (dy > 0 && (c.Up ?? 0) + (other.Down ?? 0) + dy + 1 > maxBoth) ||
            (dx < 0 && (c.Right ?? 0) + (other.Left ?? 0) - dx + 1 > maxBoth) ||
            (dx > 0 && (c.Left ?? 0) + (other.Right ?? 0) + dx + 1 > maxBoth)
        )
            list.push(i);
    }
    return list;
}

export function regionCounter(ctx: SolverContext) {
    const { board, regionMembers: members } = ctx;
    const { roots, sizes } = ctx.regions;
    const N = roots.length;
    const minX = new Int32Array(N).fill(board.width);
    const maxX = new Int32Array(N).fill(-1);
    const minY = new Int32Array(N).fill(board.height);
    const maxY = new Int32Array(N).fill(-1);
    for (let i = 0; i < N; i++) {
        if (!board.active[i]) continue;
        const r = roots[i]!;
        const ix = i % board.width,
            iy = Math.floor(i / board.width);
        if (ix < minX[r]!) minX[r] = ix;
        if (ix > maxX[r]!) maxX[r] = ix;
        if (iy < minY[r]!) minY[r] = iy;
        if (iy > maxY[r]!) maxY[r] = iy;
    }

    // Only regions crossing the compass row or column need a cell-by-cell count.
    return (root: number, { x, y }: CompassEntry, limit: DirectionLimit) => {
        switch (limit.key) {
            case "Up":
                if (minY[root]! >= y) return 0;
                if (maxY[root]! < y) return sizes[root]!;
                break;
            case "Down":
                if (maxY[root]! <= y) return 0;
                if (minY[root]! > y) return sizes[root]!;
                break;
            case "Left":
                if (minX[root]! >= x) return 0;
                if (maxX[root]! < x) return sizes[root]!;
                break;
            case "Right":
                if (maxX[root]! <= x) return 0;
                if (minX[root]! > x) return sizes[root]!;
                break;
        }
        let count = 0;
        for (const i of members.get(root)!) if (limit.includes(i)) count++;
        return count;
    };
}
