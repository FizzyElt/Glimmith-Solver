import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { fromJSON, resize } from "../src/editor/model.ts";
import { decodePuzzle } from "../src/puzzle.ts";
import { solve, solutions } from "../src/solver.ts";

const base = { version: 1, board: { width: 3, height: 2 }, rules: [], givens: [], clues: [] };
const piece = (x: number, y: number, shape: string[]) => ({ _tag: "Piece", cell: [x, y], shape });

test("9x7 example matches the four pictured regions including the unmarked region", () => {
    const input = JSON.parse(readFileSync("fixtures/piece.json", "utf8"));
    assert.deepEqual(solve(decodePuzzle(input)), {
        status: "unique",
        labels: [
            "111122221",
            "111121121",
            "111321111",
            "133322114",
            "113331144",
            "113111444",
            "111114444",
        ]
            .join("")
            .split("")
            .map(Number),
    });
});

test("3x4 tutorial permits two clues on the same region, a rotated domino and an unmarked cell", () => {
    const input = {
        ...base,
        board: { width: 3, height: 4 },
        clues: [
            piece(0, 1, ["##"]),
            piece(1, 1, ["##", ".#", ".#"]),
            piece(0, 3, ["##", ".#", ".#"]),
            piece(2, 2, ["##", ".#", ".#"]),
            piece(2, 3, ["#"]),
        ],
    };
    assert.ok([...solutions(decodePuzzle(input))].some((l) => l.join("") === "122342342445"));
});
test("all anchor positions agree with independently filtered partitions", () => {
    const partitions = [...solutions(decodePuzzle(base))];
    for (let i = 0; i < 6; i++) {
        const p = decodePuzzle({ ...base, clues: [piece(i % 3, Math.floor(i / 3), ["##", "#."])] });
        const expected = partitions.filter((labels) => {
            const region = labels.flatMap((v, k) => (v === labels[i] ? [k] : []));
            return region.length === 3 && new Set(region.map((c) => c % 3)).size === 2;
        });
        assert.deepEqual(
            [...solutions(p)].map((l) => l.join()).sort(),
            expected.map((l) => l.join()).sort(),
        );
    }
});
test("piece constraints intersect a pool, respect holes, and reject invalid clues", () => {
    const input = {
        ...base,
        board: { width: 3, height: 2, mask: ["#.#", "#.#"] },
        clues: [piece(0, 0, ["##"])],
        rules: [{ _tag: "ShapePool", shapes: [["#"], ["##"]] }],
    };
    assert.equal([...solutions(decodePuzzle(input))].length, 2);
    assert.deepEqual(resize(fromJSON(input), 3, 2, { x: 0, y: 0, on: false }).pieces, {});
    for (const clues of [
        [piece(1, 0, ["#"])],
        [piece(0, 0, ["#.#"])],
        [...input.clues, ...input.clues],
    ])
        assert.throws(() => decodePuzzle({ ...input, clues }));
    assert.equal(
        solve(decodePuzzle({ ...input, rules: [{ _tag: "RegionSize", size: 1 }] })).status,
        "unsatisfiable",
    );
});

test("eight pentomino clues leave a connected 21-cell center", () => {
    const mask = [
        "...###...",
        ".#######.",
        ".#######.",
        "#########",
        "#########",
        "#########",
        ".#######.",
        ".#######.",
        "...###...",
    ];
    const p = decodePuzzle({
        ...base,
        board: { width: 9, height: 9, mask },
        clues: [
            { _tag: "Area", cell: [4, 4], size: 21 },
            piece(1, 5, [".#", "##", "#.", "#."]),
            piece(3, 6, ["###", ".#.", ".#."]),
            piece(5, 7, ["..#", "..#", "###"]),
            piece(6, 5, ["##.", ".#.", ".##"]),
            piece(7, 3, ["#.#", "###"]),
            piece(5, 2, [".#.", "###", ".#."]),
            piece(3, 1, ["##", "##", "#."]),
            piece(2, 3, [".##", "##.", ".#."]),
        ],
    });
    assert.deepEqual(solve(p), {
        status: "unique",
        labels: [
            "000111000",
            "022113440",
            "052233340",
            "552553445",
            "655555555",
            "665758855",
            "065759850",
            "067779880",
            "000999000",
        ]
            .join("")
            .split("")
            .map(Number),
    });
});
