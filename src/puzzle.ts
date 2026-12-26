import { Schema } from "effect";

const positive = Schema.Int.check(Schema.isGreaterThan(0));
const coordinate = Schema.Int.check(Schema.isGreaterThanOrEqualTo(0));
const puzzleSchema = Schema.Struct({
    version: Schema.Literal(1),
    board: Schema.Struct({ width: positive, height: positive }),
    rules: Schema.Array(Schema.Struct({ _tag: Schema.Literal("RegionSize"), size: positive })),
    clues: Schema.Array(Schema.Never),
    givens: Schema.Array(
        Schema.Struct({
            cell: Schema.Tuple([coordinate, coordinate]),
            direction: Schema.Literals(["Right", "Down", "Left", "Up"]),
            state: Schema.Literals(["Joined", "Separated"]),
        }),
    ),
});

export const Unknown = 0;
export const Joined = 1;
export const Separated = 2;

export interface Edge {
    readonly a: number;
    readonly b: number;
}

export interface Puzzle {
    readonly width: number;
    readonly height: number;
    readonly size: number | undefined;
    readonly edges: readonly Edge[];
    readonly initial: Uint8Array;
}

export function decodePuzzle(input: unknown): Puzzle {
    const {
        board: { width, height },
        rules,
        givens,
    } = Schema.decodeUnknownSync(puzzleSchema, {
        onExcessProperty: "error",
    })(input);
    if (width * height > 4096) throw new Error("Maximum board size is 4096 cells");
    if (rules.length > 1) throw new Error("Expected at most one RegionSize rule");

    const edges: Edge[] = [];
    for (let a = 0; a < width * height; a++) {
        if (a % width < width - 1) edges.push({ a, b: a + 1 });
        if (a + width < width * height) edges.push({ a, b: a + width });
    }

    const offsets = { Right: [1, 0], Left: [-1, 0], Down: [0, 1], Up: [0, -1] } as const;
    const initial = new Uint8Array(edges.length);
    for (const {
        cell: [x, y],
        direction,
        state,
    } of givens) {
        const [dx, dy] = offsets[direction];
        const nx = x + dx,
            ny = y + dy;
        if (x >= width || y >= height || nx < 0 || ny < 0 || nx >= width || ny >= height)
            throw new Error(`Invalid internal edge at (${x}, ${y}) ${direction}`);
        const a = y * width + x,
            b = ny * width + nx;
        const index = edges.findIndex((e) => e.a === Math.min(a, b) && e.b === Math.max(a, b));
        const value = state === "Joined" ? Joined : Separated;
        if (initial[index] !== Unknown && initial[index] !== value)
            throw new Error("Conflicting givens on the same edge");
        initial[index] = value;
    }
    return { width, height, size: rules[0]?.size, edges, initial };
}
