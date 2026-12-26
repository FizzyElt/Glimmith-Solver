import { Schema } from "effect";

import { type Board, type Constraint, Unknown } from "../engine/model.ts";
import { definePlugin } from "../engine/plugin.ts";
import { compilePool } from "../shapes.ts";

// Sum the lengths of all intervals on one axis. The product across both
// axes bounds the number of stored cell references, even on a masked board.
function intervalCells(n: number) {
    return (n * (n + 1) * (n + 2)) / 6;
}

function rectanglePlacements({ width, height, active, edges }: Board) {
    // Never truncate a cover: missing even one possible region could remove solutions.
    if (intervalCells(width) * intervalCells(height) > 150_000) return undefined;
    const shapes: string[][] = [];
    // compilePool rotates each shape, so one representative per pair suffices.
    for (let h = 1; h <= Math.min(width, height); h++) {
        for (let w = h; w <= Math.max(width, height); w++) {
            shapes.push(Array(h).fill("#".repeat(w)));
        }
    }
    return compilePool(shapes, width, height, active, edges).placements;
}

function box(cells: readonly number[], width: number) {
    let left = width,
        right = 0,
        top = Infinity,
        bottom = 0;
    for (const cell of cells) {
        const x = cell % width,
            y = Math.floor(cell / width);
        left = Math.min(left, x);
        right = Math.max(right, x);
        top = Math.min(top, y);
        bottom = Math.max(bottom, y);
    }
    return {
        left,
        right,
        top,
        bottom,
        full: cells.length === (right - left + 1) * (bottom - top + 1),
    };
}

function components(board: Board, roots: Int32Array) {
    const groups = new Map<number, number[]>();
    for (const [cell, r] of roots.entries()) {
        if (!board.active[cell]) continue;
        if (!groups.has(r)) groups.set(r, []);
        groups.get(r)!.push(cell);
    }
    return groups;
}

function rectangular(board: Board): NonNullable<Constraint["propagate"]> {
    const rightEdge = new Int32Array(board.active.length).fill(-1);
    const downEdge = new Int32Array(board.active.length).fill(-1);
    for (const [i, { a, b }] of board.edges.entries()) {
        if (b - a === board.width) downEdge[a] = i;
        else rightEdge[a] = i;
    }
    return (ctx) => {
        const { roots } = ctx.regions;
        const groups = components(board, roots);
        // A rectangle containing a connected fragment must fill its entire box.
        for (const cells of groups.values()) {
            const { left, right, top, bottom, full } = box(cells, board.width);
            if (full) continue;
            for (let y = top; y <= bottom; y++)
                for (let x = left; x <= right; x++) {
                    const cell = y * board.width + x;
                    if (!board.active[cell]) return false;
                    if (x < right && (rightEdge[cell]! < 0 || !ctx.join(rightEdge[cell]!)))
                        return false;
                    if (y < bottom && (downEdge[cell]! < 0 || !ctx.join(downEdge[cell]!)))
                        return false;
                }
        }
        return true;
    };
}

const nonRectangular: NonNullable<Constraint["propagate"]> = (ctx) => {
    const { roots } = ctx.regions;
    const groups = components(ctx.board, roots);
    const exits = new Map<number, number[]>();
    for (const [i, { a, b }] of ctx.board.edges.entries()) {
        if (ctx.edge(i) !== Unknown || roots[a] === roots[b]) continue;
        for (const r of [roots[a]!, roots[b]!]) {
            if (!exits.has(r)) exits.set(r, []);
            exits.get(r)!.push(i);
        }
    }
    // A rectangular fragment must grow before it can become a legal region.
    for (const [r, cells] of groups) {
        if (!box(cells, ctx.board.width).full) continue;
        const options = exits.get(r);
        if (!options) return false;
        if (options.length === 1 && !ctx.join(options[0]!)) return false;
    }
    return true;
};

function rectangleRule(name: string, required: boolean) {
    return definePlugin(
        name,
        "rules",
        Schema.Struct({ _tag: Schema.Literal(name) }),
        (_, { board, claim }) => {
            claim("rectangle-mode", name);
            const accepts = (cells: readonly number[]) => box(cells, board.width).full === required;
            return {
                ...(required ? { fallbackPlacements: () => rectanglePlacements(board) } : {}),
                acceptsPlacement: (p) => accepts(p.cells),
                validate: ({ regions }) => regions.every(accepts),
                propagate: required ? rectangular(board) : nonRectangular,
            };
        },
    );
}
export const rectangle = rectangleRule("Rectangle", true);
export const nonRectangle = rectangleRule("NonRectangle", false);
