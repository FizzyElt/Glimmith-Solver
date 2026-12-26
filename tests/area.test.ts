import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { fromJSON, resize } from "../src/editor/model.ts";
import { decodePuzzle } from "../src/puzzle.ts";
import { solutions, solve } from "../src/solver.ts";

const base = { version: 1, board: { width: 3, height: 2 }, rules: [], clues: [], givens: [] };
const area = (i: number, size: number) => ({
    _tag: "Area",
    cell: [i % 3, Math.floor(i / 3)],
    size,
});

test("8x8 sample covers every cell with four numbered regions", () => {
    const input = JSON.parse(readFileSync("fixtures/area.json", "utf8"));
    assert.deepEqual(solve(decodePuzzle(input)), {
        status: "unique",
        labels: [
            "11122222",
            "13112132",
            "13411132",
            "13444432",
            "13333432",
            "13223432",
            "13123332",
            "11122222",
        ]
            .join("")
            .split("")
            .map(Number),
    });
});

test("all pairs of 3x2 clues agree with independently counted region sizes", () => {
    const partitions = [...solutions(decodePuzzle(base))];
    const counted = partitions.map((labels) =>
        labels.map((id) => labels.filter((v) => v === id).length),
    );
    for (let i = 0; i < 6; i++)
        for (let j = i + 1; j < 6; j++) {
            for (let m = 1; m <= 6; m++)
                for (let n = 1; n <= 6; n++) {
                    const expected = partitions.filter(
                        (_, k) => counted[k]![i] === m && counted[k]![j] === n,
                    );
                    const actual = [
                        ...solutions(decodePuzzle({ ...base, clues: [area(i, m), area(j, n)] })),
                    ];
                    assert.deepEqual(
                        actual.map((l) => l.join()).sort(),
                        expected.map((l) => l.join()).sort(),
                        [i, m, j, n].join(),
                    );
                }
        }
});

test("same numbers may share or occupy separate regions and unmarked cells are allowed", () => {
    const p = decodePuzzle({ ...base, clues: [area(0, 2), area(1, 2)] });
    const answers = [...solutions(p)];
    assert.ok(answers.some((l) => l[0] === l[1]));
    assert.ok(answers.some((l) => l[0] !== l[1]));
});

test("holes, shape pool and global size interact with area clues", () => {
    const d = {
        ...base,
        board: { ...base.board, mask: ["#.#", "#.#"] },
        clues: [area(0, 2), area(2, 2)],
    };
    assert.equal(solve(decodePuzzle(d)).status, "unique");
    for (const rule of [
        { _tag: "ShapePool", shapes: [["#"]] },
        { _tag: "RegionSize", size: 1 },
    ]) {
        assert.equal(solve(decodePuzzle({ ...d, rules: [rule] })).status, "unsatisfiable");
    }
    const draft = fromJSON(d);
    assert.deepEqual(resize(draft, 3, 2, { x: 0, y: 0, on: false }).areas, { "2,0": 2 });
    for (const clues of [
        [area(1, 2)],
        [area(0, 0)],
        [area(0, 1), area(0, 1)],
        [area(0, 1), { _tag: "Piece", cell: [0, 0], shape: ["#"] }],
    ]) {
        assert.throws(() => decodePuzzle({ ...d, clues }));
    }
});
