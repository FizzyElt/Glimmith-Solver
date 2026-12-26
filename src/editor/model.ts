import { decodePuzzle } from "../puzzle.ts";
import { maskShapeKey } from "../shapes.ts";

export type Mark = "Twins" | "AntiTwins" | "Joined" | "Separated";
export type Tool = Mark | "cell" | "erase";
export interface Draft {
    rows: string[];
    marks: Record<string, Mark>;
    shapes: string[][];
    pool: boolean;
    size: number | null;
}
export const id = (x: number, y: number, down: boolean) => [x, y, Number(down)].join(",");
export function position(key: string) {
    const [x, y, d] = key.split(",").map(Number) as [number, number, number];
    return { x, y, down: !!d };
}
export function resize(
    d: Draft,
    w: number,
    h: number,
    cell?: { x: number; y: number; on: boolean },
): Draft {
    if (!Number.isInteger(w) || !Number.isInteger(h) || w < 1 || h < 1 || w * h > 4096) return d;
    const rows = Array.from({ length: h }, (_, y) => {
        const row = (d.rows[y] ?? "").slice(0, w).padEnd(w, "#");
        return cell?.y === y
            ? row.slice(0, cell.x) + (cell.on ? "#" : ".") + row.slice(cell.x + 1)
            : row;
    });
    const marks = Object.fromEntries(
        Object.entries(d.marks).filter(([key]) => {
            const { x, y, down } = position(key);
            return rows[y]?.[x] === "#" && rows[y + Number(down)]?.[x + Number(!down)] === "#";
        }),
    );
    return { ...d, rows, marks };
}

export function toJSON(d: Draft) {
    const clues = [],
        givens = [],
        rules = [];
    for (const [key, mark] of Object.entries(d.marks)) {
        const { x, y, down } = position(key);
        const edge = { cell: [x, y], direction: down ? "Down" : "Right" };
        if (mark === "Joined" || mark === "Separated") givens.push({ ...edge, state: mark });
        else clues.push({ ...edge, _tag: mark });
    }
    if (d.size !== null) rules.push({ _tag: "RegionSize", size: d.size });
    if (d.pool) rules.push({ _tag: "ShapePool", shapes: d.shapes });
    return {
        version: 1,
        board: { width: d.rows[0]!.length, height: d.rows.length, mask: d.rows },
        rules,
        clues,
        givens,
    };
}

export function fromJSON(input: unknown): Draft {
    const { width, height } = decodePuzzle(input);
    const { board, clues, givens, rules } = input as ReturnType<typeof toJSON>;
    const marks: Draft["marks"] = {};
    for (const edge of [...givens, ...clues]) {
        const { cell, direction } = edge;
        const x = cell[0]! - Number(direction === "Left"),
            y = cell[1]! - Number(direction === "Up");
        marks[id(x, y, direction === "Down" || direction === "Up")] =
            "state" in edge ? edge.state : edge._tag;
    }
    const shapes = rules.find((r) => "shapes" in r)?.shapes ?? [];
    return {
        rows: board.mask ?? Array<string>(height).fill("#".repeat(width)),
        marks,
        shapes,
        pool: shapes.length > 0,
        size: rules.find((r) => "size" in r)?.size ?? null,
    };
}
export function addShape(shapes: string[][], rows: string[]) {
    const filled = rows.flatMap((r, y) =>
        Array.from(r, (v, x) => ({ v, x, y })).filter((c) => c.v === "#"),
    );
    if (!filled.length) throw Error("請先畫出形狀");
    const xs = filled.map((c) => c.x);
    const shape = rows
        .slice(filled[0]!.y, filled.at(-1)!.y + 1)
        .map((r) => r.slice(Math.min(...xs), Math.max(...xs) + 1));
    let key: string;
    try {
        key = maskShapeKey(shape);
    } catch {
        throw Error("所有格子必須上下左右相連");
    }
    if (shapes.some((s) => maskShapeKey(s) === key)) throw Error("形狀池已有相同的形狀");
    return [...shapes, shape];
}
