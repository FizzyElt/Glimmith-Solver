import type { CompassCounts } from "../rules/compass.ts";

import { decodePuzzle } from "../puzzle.ts";
import { patternNames, type Pattern } from "../rules/palisade.ts";
import { kinds, type RoseKind } from "../rules/rose-window.ts";
import { touchingCells } from "../rules/watchtower.ts";
import { maskShapeKey } from "../shapes.ts";

export type Comparison = "Greater" | "Less";
export type Mark = Comparison | "Twins" | "AntiTwins" | "Joined" | "Separated";
export type Tool =
    | "difference"
    | "watchtower"
    | RoseKind
    | Mark
    | "palisade"
    | "compass"
    | "area"
    | "piece"
    | "cell"
    | "erase";
export type BoardSide = "top" | "bottom" | "left" | "right";
export const lineTools = ["Separated", "Joined"] as const;
export const boundaryTools = ["Twins", "AntiTwins"] as const;

export function isComparison(tool: string | number | undefined): tool is Comparison {
    return tool === "Greater" || tool === "Less";
}
export function isMark(tool: Tool): tool is Mark {
    return (
        isComparison(tool) ||
        tool === "Separated" ||
        tool === "Joined" ||
        tool === "Twins" ||
        tool === "AntiTwins"
    );
}

export function canCycleTool(tool: Tool): boolean {
    return (
        tool === "difference" ||
        isMark(tool) ||
        tool === "watchtower" ||
        tool === "palisade" ||
        kinds.some((kind) => kind === tool)
    );
}

export function cycleToolVariant(
    tool: Tool,
    pattern: Pattern,
    step: 1 | -1,
): { tool: Tool; pattern: Pattern } | null {
    if (isComparison(tool)) return { tool: tool === "Greater" ? "Less" : "Greater", pattern };
    if (tool === "Separated" || tool === "Joined") {
        const index = lineTools.indexOf(tool);
        return {
            tool: lineTools[(index + step + lineTools.length) % lineTools.length]!,
            pattern,
        };
    }
    if (tool === "Twins" || tool === "AntiTwins") {
        const index = boundaryTools.indexOf(tool);
        return {
            tool: boundaryTools[(index + step + boundaryTools.length) % boundaryTools.length]!,
            pattern,
        };
    }
    const roseIndex = kinds.findIndex((kind) => kind === tool);
    if (roseIndex >= 0) {
        return {
            tool: kinds[(roseIndex + step + kinds.length) % kinds.length]!,
            pattern,
        };
    }
    if (tool === "palisade") {
        const index = patternNames.indexOf(pattern);
        return {
            tool,
            pattern: patternNames[(index + step + patternNames.length) % patternNames.length]!,
        };
    }
    return null;
}

export function stepAreaValue(current: number, max: number, delta: 1 | -1): number {
    return Math.min(Math.max(1, max), Math.max(1, current + delta));
}

export function appendAreaDigit(
    prevDigits: string,
    digit: string,
    max = 4096,
): { digits: string; value: number } | null {
    if (!/^[0-9]$/.test(digit)) return null;
    if (!prevDigits) {
        if (digit === "0") return null;
        return { digits: digit, value: Number(digit) };
    }
    const combined = prevDigits + digit;
    const value = Number(combined);
    if (value >= 1 && value <= max) return { digits: combined, value };
    if (digit === "0") return null;
    return { digits: digit, value: Number(digit) };
}

export function moveActiveCell(
    rows: string[],
    location: string,
    dx: number,
    dy: number,
): string | null {
    const [startX, startY] = location.split(",").map(Number) as [number, number];
    const h = rows.length,
        w = rows[0]?.length ?? 0;
    let x = startX + dx,
        y = startY + dy;
    while (x >= 0 && y >= 0 && x < w && y < h) {
        if (rows[y]?.[x] === "#") return `${x},${y}`;
        x += dx;
        y += dy;
    }
    return null;
}

export function rotateShape(rows: string[]): string[] {
    if (!rows.length) return [];
    const h = rows.length;
    const w = rows[0]!.length;
    return Array.from({ length: w }, (_, x) =>
        Array.from({ length: h }, (_, y) => rows[h - 1 - y]![x]!).join(""),
    );
}

export function flipShape(rows: string[]): string[] {
    return rows.map((r) => Array.from(r).reverse().join(""));
}

export interface Draft {
    towers: Record<string, number>;
    compasses: Record<string, CompassCounts>;
    areas: Record<string, number>;
    fences: Record<string, Pattern>;
    pieces: Record<string, string[]>;
    roses: Record<string, RoseKind>;
    rows: string[];
    // Numeric marks encode absolute area differences, including zero.
    marks: Record<string, Mark | number>;
    shapes: string[][];
    pool: boolean;
    match: boolean;
    mismatch: boolean;
    mixing: boolean;
    differentiation: boolean;
    loopPattern: boolean;
    brickPattern: boolean;
    solitary: boolean;
    rectangle: "Rectangle" | "NonRectangle" | null;
    limit:
        | null
        | { _tag: "RegionSize"; size: number }
        | { _tag: "RegionRange"; min?: number; max?: number };
}

export const id = (x: number, y: number, down: boolean) => [x, y, Number(down)].join(",");

export function position(key: string) {
    const [x, y, d] = key.split(",").map(Number) as [number, number, number];
    return { x, y, down: !!d };
}

export function hasVertex(rows: string[], x: number, y: number) {
    return touchingCells(x, y, rows[0]!.length, (col, row) => rows[row]?.[col] === "#").length > 0;
}
function shiftTowers(d: Draft, rows: string[], dx = 0, dy = 0) {
    const towers: Draft["towers"] = {};
    for (const [key, count] of Object.entries(d.towers)) {
        const { x, y } = position(key);
        if (hasVertex(rows, x + dx, y + dy)) towers[[x + dx, y + dy].join(",")] = count;
    }
    return towers;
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
    const inside = ([key]: [string, unknown]) => {
        const { x, y } = position(key);
        return rows[y]?.[x] === "#";
    };
    const compasses = Object.fromEntries(Object.entries(d.compasses).filter(inside));
    const areas = Object.fromEntries(Object.entries(d.areas).filter(inside));
    const fences = Object.fromEntries(Object.entries(d.fences).filter(inside));
    const pieces = Object.fromEntries(Object.entries(d.pieces).filter(inside));
    const roses = Object.fromEntries(Object.entries(d.roses).filter(inside));
    return {
        ...d,
        rows,
        towers: shiftTowers(d, rows),
        marks,
        roses,
        pieces,
        fences,
        areas,
        compasses,
    };
}

export function expandSide(d: Draft, side: BoardSide, delta: 1 | -1): Draft {
    const w = d.rows[0]!.length;
    const h = d.rows.length;
    if (side === "right") return resize(d, w + delta, h);
    if (side === "bottom") return resize(d, w, h + delta);

    const nextW = side === "left" ? w + delta : w;
    const nextH = side === "top" ? h + delta : h;
    if (nextW < 1 || nextH < 1 || nextW * nextH > 4096) return d;

    const dx = side === "left" ? delta : 0;
    const dy = side === "top" ? delta : 0;
    const rows =
        side === "top"
            ? delta === 1
                ? ["#".repeat(w), ...d.rows]
                : d.rows.slice(1)
            : delta === 1
              ? d.rows.map((r) => "#" + r)
              : d.rows.map((r) => r.slice(1));

    const shiftCells = <T>(record: Record<string, T>): Record<string, T> => {
        const out: Record<string, T> = {};
        for (const [key, value] of Object.entries(record)) {
            const { x, y } = position(key);
            const nx = x + dx;
            const ny = y + dy;
            if (rows[ny]?.[nx] === "#") out[`${nx},${ny}`] = value;
        }
        return out;
    };

    const marks: Draft["marks"] = {};
    for (const [key, mark] of Object.entries(d.marks)) {
        const { x, y, down } = position(key);
        const nx = x + dx;
        const ny = y + dy;
        if (
            nx >= 0 &&
            ny >= 0 &&
            rows[ny]?.[nx] === "#" &&
            rows[ny + Number(down)]?.[nx + Number(!down)] === "#"
        ) {
            marks[id(nx, ny, down)] = mark;
        }
    }

    return {
        ...d,
        rows,
        marks,
        towers: shiftTowers(d, rows, dx, dy),
        compasses: shiftCells(d.compasses),
        areas: shiftCells(d.areas),
        fences: shiftCells(d.fences),
        pieces: shiftCells(d.pieces),
        roses: shiftCells(d.roses),
    };
}

export function toJSON(d: Draft) {
    const clues = [],
        givens = [],
        rules = [];
    for (const [key, mark] of Object.entries(d.marks)) {
        const { x, y, down } = position(key);
        if (isComparison(mark)) {
            const reverse = mark === "Less";
            const cell = reverse ? [x + Number(!down), y + Number(down)] : [x, y];
            const direction = reverse ? (down ? "Up" : "Left") : down ? "Down" : "Right";
            clues.push({ _tag: "Inequality" as const, cell, direction });
            continue;
        }
        const edge = { cell: [x, y], direction: down ? "Down" : "Right" };
        if (typeof mark === "number")
            clues.push({ ...edge, _tag: "Difference" as const, value: mark });
        else if (mark === "Joined" || mark === "Separated") givens.push({ ...edge, state: mark });
        else clues.push({ ...edge, _tag: mark });
    }
    for (const [key, count] of Object.entries(d.towers)) {
        const { x, y } = position(key);
        clues.push({ _tag: "Watchtower" as const, vertex: [x, y], count });
    }
    for (const [key, counts] of Object.entries(d.compasses)) {
        const { x, y } = position(key);
        clues.push({ _tag: "Compass" as const, cell: [x, y], counts });
    }
    for (const [key, size] of Object.entries(d.areas)) {
        const { x, y } = position(key);
        clues.push({ _tag: "Area" as const, cell: [x, y], size });
    }
    for (const [key, pattern] of Object.entries(d.fences)) {
        const { x, y } = position(key);
        clues.push({ _tag: "Palisade" as const, cell: [x, y], pattern });
    }
    for (const [key, shape] of Object.entries(d.pieces)) {
        const { x, y } = position(key);
        clues.push({ _tag: "Piece" as const, cell: [x, y], shape });
    }
    const symbols = Object.entries(d.roses).map(([key, kind]) => {
        const { x, y } = position(key);
        return { cell: [x, y], kind };
    });
    if (symbols.length) rules.push({ _tag: "RoseWindow" as const, symbols });
    if (d.limit) rules.push({ ...d.limit });
    if (d.match) rules.push({ _tag: "Match" as const });
    if (d.mismatch) rules.push({ _tag: "Mismatch" as const });
    if (d.mixing) rules.push({ _tag: "Mixing" as const });
    if (d.differentiation) rules.push({ _tag: "Differentiation" as const });
    if (d.loopPattern) rules.push({ _tag: "LoopPattern" as const });
    if (d.brickPattern) rules.push({ _tag: "BrickPattern" as const });
    if (d.rectangle) rules.push({ _tag: d.rectangle });
    if (d.solitary) rules.push({ _tag: "Solitary" as const });
    if (d.pool) rules.push({ _tag: "ShapePool" as const, shapes: d.shapes });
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
    const towers: Draft["towers"] = {};
    const marks: Draft["marks"] = {};
    const compasses: Draft["compasses"] = {};
    const areas: Draft["areas"] = {};
    const fences: Draft["fences"] = {};
    const pieces: Draft["pieces"] = {};
    for (const edge of [...givens, ...clues]) {
        if ("vertex" in edge && edge.vertex !== undefined) {
            towers[edge.vertex.join(",")] = edge.count;
            continue;
        }
        if ("counts" in edge) {
            compasses[edge.cell.join(",")] = edge.counts;
            continue;
        }
        if ("size" in edge) {
            areas[edge.cell.join(",")] = edge.size;
            continue;
        }
        if ("pattern" in edge) {
            fences[edge.cell.join(",")] = edge.pattern;
            continue;
        }
        if ("shape" in edge) {
            pieces[edge.cell.join(",")] = edge.shape;
            continue;
        }
        const { cell, direction } = edge;
        const x = cell[0]! - Number(direction === "Left"),
            y = cell[1]! - Number(direction === "Up");
        marks[id(x, y, direction === "Down" || direction === "Up")] =
            "state" in edge
                ? edge.state
                : edge._tag === "Difference"
                  ? edge.value
                  : edge._tag === "Inequality"
                    ? direction === "Left" || direction === "Up"
                        ? "Less"
                        : "Greater"
                    : edge._tag;
    }
    const roses: Draft["roses"] = {};
    for (const { cell, kind } of rules.find((r) => "symbols" in r)?.symbols ?? [])
        roses[cell.join(",")] = kind;
    const fixed = rules.find((r) => r._tag === "RegionSize");
    const range = rules.find((r) => r._tag === "RegionRange");
    if (fixed && range && (fixed.size < (range.min ?? 1) || fixed.size > (range.max ?? Infinity)))
        throw new Error("固定面積與範圍衝突，請修改 JSON 後重新匯入");
    const shapes = rules.find((r) => "shapes" in r)?.shapes ?? [];
    return {
        rows: board.mask ?? Array<string>(height).fill("#".repeat(width)),
        marks,
        towers,
        compasses,
        areas,
        fences,
        pieces,
        roses,
        shapes,
        match: rules.some((rule) => rule._tag === "Match"),
        mismatch: rules.some((rule) => rule._tag === "Mismatch"),
        mixing: rules.some((rule) => rule._tag === "Mixing"),
        loopPattern: rules.some((rule) => rule._tag === "LoopPattern"),
        brickPattern: rules.some((rule) => rule._tag === "BrickPattern"),
        differentiation: rules.some((rule) => rule._tag === "Differentiation"),
        rectangle:
            rules.map((r) => r._tag).find((tag) => tag === "Rectangle" || tag === "NonRectangle") ??
            null,
        solitary: rules.some((rule) => rule._tag === "Solitary"),
        pool: shapes.length > 0,
        limit: fixed ?? range ?? null,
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
