import type { Board, Edge } from "./engine/model.ts";

type Point = readonly [number, number];

export function readMask(rows: readonly string[], width: number, height: number) {
    if (rows.length !== height || rows.some((row) => row.length !== width || /[^.#]/.test(row)))
        throw new Error("Expected a rectangular mask of # and . matching its dimensions");
    const active = Array.from(rows.join(""), (c) => c === "#");
    if (!active.includes(true)) throw new Error("A mask must contain at least one cell");
    return active;
}

function normalize(points: Point[]): Point[] {
    const left = Math.min(...points.map(([x]) => x));
    const top = Math.min(...points.map(([, y]) => y));
    return points
        .map(([x, y]): Point => [x - left, y - top])
        .sort(([x, y], [u, v]) => y - v || x - u);
}

export function regionKey(cells: readonly number[], width: number) {
    return JSON.stringify(normalize(cells.map((i) => [i % width, Math.floor(i / width)])));
}

function readShape(rows: readonly string[]) {
    const width = rows[0]?.length ?? 0;
    if (width * rows.length > 4096) throw new Error("Shape mask exceeds 4096 cells");
    const mask = readMask(rows, width, rows.length);
    const visited = new Set([mask.indexOf(true)]);
    for (const i of visited) {
        for (const j of [i - width, i + width, i - 1, i + 1]) {
            if (
                mask[j] &&
                Math.abs((i % width) - (j % width)) +
                    Math.abs(Math.floor(i / width) - Math.floor(j / width)) ===
                    1
            )
                visited.add(j);
        }
    }
    if (visited.size !== mask.filter(Boolean).length) throw new Error("Shape must be connected");
    return Array.from(visited, (i): Point => [i % width, Math.floor(i / width)]);
}
function orientations(points: Point[]) {
    const variants = new Map<string, Point[]>();
    for (const sign of [1, -1]) {
        let rotated = points.map(([x, y]): Point => [sign * x, y]);
        for (let turn = 0; turn < 4; turn++) {
            const shape = normalize(rotated);
            variants.set(JSON.stringify(shape), shape);
            rotated = rotated.map(([x, y]) => [-y, x]);
        }
    }
    return variants;
}

// The smallest normalized orientation identifies a shape across all translations,
// rotations and reflections, even when no pool is specified.
function canonical(variants: Map<string, Point[]>) {
    return [...variants.keys()].sort()[0]!;
}

export function shapeKey(cells: readonly number[], width: number) {
    return canonical(orientations(cells.map((i) => [i % width, Math.floor(i / width)])));
}

export interface Placement {
    readonly key: string;
    readonly cells: readonly number[];
    readonly inside: readonly number[];
    readonly boundary: readonly number[];
}

export function compilePool(
    shapes: readonly (readonly string[])[],
    width: number,
    height: number,
    active: readonly boolean[],
    edges: readonly Edge[],
    anchor?: number,
) {
    if (!shapes.length) throw new Error("ShapePool must contain at least one shape");
    return placeShapes(shapes.map(readShape), { width, height, active, edges }, anchor);
}

// Grow one representative per free polyomino. Extending a rotated or reflected
// copy gives an equivalent extension of its representative.
export function boundedPlacements(board: Board, min: number, max: number) {
    const shapes: Point[][] = [];
    let level: Point[][] = [[[0, 0]]];
    for (let size = 1; size <= max; size++) {
        if (size >= min) shapes.push(...level);
        if (size === max) break;
        const next = new Map<string, Point[]>();
        for (const points of level) {
            for (const [x, y] of points) {
                for (const [u, v] of [
                    [x - 1, y],
                    [x + 1, y],
                    [x, y - 1],
                    [x, y + 1],
                ] as const) {
                    if (points.some(([i, j]) => i === u && j === v)) continue;
                    const grown: Point[] = [...points, [u, v]];
                    const key = canonical(orientations(grown));
                    if (!next.has(key)) next.set(key, grown);
                }
            }
        }
        level = [...next.values()];
    }
    return placeShapes(shapes, board).placements;
}

function placeShapes(shapes: Point[][], { width, height, active, edges }: Board, anchor?: number) {
    const variants = new Map<string, { shape: Point[]; key: string }>();
    for (const points of shapes) {
        const rotations = orientations(points);
        const key = canonical(rotations);
        for (const [orientation, shape] of rotations) variants.set(orientation, { shape, key });
    }
    const incident = active.map((): number[] => []);
    for (const [i, { a, b }] of edges.entries()) {
        incident[a]!.push(i);
        incident[b]!.push(i);
    }
    const placements: Placement[] = [];
    for (const { shape, key } of variants.values()) {
        const maxX = Math.max(...shape.map(([x]) => x));
        const maxY = Math.max(...shape.map(([, y]) => y));
        for (let y = 0; y + maxY < height; y++) {
            for (let x = 0; x + maxX < width; x++) {
                if (
                    anchor !== undefined &&
                    (anchor % width < x ||
                        anchor % width > x + maxX ||
                        Math.floor(anchor / width) < y ||
                        Math.floor(anchor / width) > y + maxY)
                )
                    continue;
                const cells = shape.map(([dx, dy]) => (y + dy) * width + x + dx);
                if (anchor !== undefined && !cells.includes(anchor)) continue;
                if (cells.some((c) => !active[c])) continue;
                // Interior edges occur twice, boundary edges only once.
                const boundary = new Set<number>();
                const inside: number[] = [];
                for (const c of cells) {
                    for (const e of incident[c]!) {
                        if (boundary.has(e)) {
                            boundary.delete(e);
                            inside.push(e);
                        } else boundary.add(e);
                    }
                }
                placements.push({ key, cells, inside, boundary: [...boundary] });
            }
        }
    }
    return { keys: new Set(variants.keys()), placements };
}

export function maskShapeKey(rows: readonly string[]) {
    return canonical(orientations(readShape(rows)));
}

// The eight grid isometries that send one specified cell to another.
export function transformCell(
    board: Board,
    anchor: number,
    target: number,
    orientation: number,
    cell: number,
) {
    const { width, height, active } = board;
    let x = (cell % width) - (anchor % width),
        y = Math.floor(cell / width) - Math.floor(anchor / width);
    if (orientation & 1) [x, y] = [y, x];
    if (orientation & 2) x = -x;
    if (orientation & 4) y = -y;
    x += target % width;
    y += Math.floor(target / width);
    const j = y * width + x;
    return x < 0 || x >= width || y < 0 || y >= height || !active[j] ? -1 : j;
}
