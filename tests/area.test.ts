import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import towers from "../fixtures/area-watchtower.json" with { type: "json" };
import { fromJSON, resize } from "../src/editor/model.ts";
import { Joined, Separated, Unknown } from "../src/engine/model.ts";
import { propagate } from "../src/propagate.ts";
import { decodePuzzle } from "../src/puzzle.ts";
import { solutions, solve } from "../src/solver.ts";
import { validate } from "../src/validate.ts";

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

test("area and shape pairs without a pool match exhaustive 3x2 partitions", () => {
    const all = [...solutions(decodePuzzle(base))];
    for (const tag of ["Twins", "AntiTwins"]) {
        const pair = { _tag: tag, cell: [1, 0], direction: "Down" };
        for (let i = 0; i < 6; i++)
            for (let n = 1; n <= 6; n++) {
                for (const extra of [
                    [],
                    [area((i + 1) % 6, 2)],
                    [{ _tag: "Twins", cell: [0, 0], direction: "Right" }],
                ]) {
                    const p = decodePuzzle({ ...base, clues: [pair, area(i, n), ...extra] });
                    const expected = all.filter((labels) =>
                        validate(
                            p,
                            Uint8Array.from(p.edges, ({ a, b }) =>
                                labels[a] === labels[b] ? Joined : Separated,
                            ),
                        ),
                    );
                    assert.deepEqual([...solutions(p)].sort(), expected.sort());
                }
            }
    }
});

test("12x12 area and shape pairs have one solution without a shape pool", () => {
    const input = JSON.parse(readFileSync("fixtures/area-twins.json", "utf8"));
    for (const clues of [input.clues, [...input.clues].reverse()]) {
        const puzzle = decodePuzzle({ ...input, clues });
        const state = puzzle.initial.slice();
        assert.ok(propagate(puzzle, state));
        assert.ok(state.filter((x) => x === Unknown).length < 100);
        assert.equal(solve(puzzle).status, "unique");
    }
});

test("10x10 differentiation sample resolves every edge without branching", () => {
    const input = JSON.parse(readFileSync("fixtures/area-differentiation.json", "utf8"));
    const expected = [
        "ABCCCCCCDD",
        "ABBEEFFFFD",
        "GBBGEFHFFI",
        "GGGGEFHJKI",
        "LLLGMMHJKI",
        "LNNOOOHJKI",
        "LNOOHHHJKK",
        "LPPOQRRRSS",
        "TPUQQQQSSV",
        "TPPVVVVVVV",
    ]
        .join("")
        .split("")
        .map((c) => c.charCodeAt(0) - 64);
    for (const clues of [input.clues, [...input.clues].reverse()]) {
        const puzzle = decodePuzzle({ ...input, clues });
        const state = puzzle.initial.slice();
        assert.ok(propagate(puzzle, state));
        assert.ok(!state.includes(Unknown));
        assert.deepEqual(validate(puzzle, state), expected);
    }
});

test("incomplete area enumeration falls back without forcing a partial list", () => {
    const puzzle = decodePuzzle({
        ...base,
        board: { width: 10, height: 10 },
        clues: [area(0, 50)],
    });
    const state = puzzle.initial.slice();
    assert.ok(propagate(puzzle, state));
    assert.deepEqual(state, puzzle.initial);
});

test("area and piece supports agree with all 3x2 partitions in either clue order", () => {
    const all = [...solutions(decodePuzzle(base))];
    for (const _tag of ["Mixing", "Differentiation"])
        for (let i = 1; i < 6; i++) {
            const clues = [area(i, 3), { _tag: "Piece", cell: [0, 0], shape: ["##", "#."] }];
            for (const order of [clues, [...clues].reverse()]) {
                const p = decodePuzzle({ ...base, rules: [{ _tag }], clues: order });
                const expected = all.filter((labels) =>
                    validate(
                        p,
                        Uint8Array.from(p.edges, ({ a, b }) =>
                            labels[a] === labels[b] ? Joined : Separated,
                        ),
                    ),
                );
                assert.deepEqual([...solutions(p)].sort(), expected.sort());
            }
        }
});

test("two exact areas and a tower preserve every 3x3 partition including an enclosed center", () => {
    const input = { ...base, board: { width: 3, height: 3 } };
    const partitions = [...solutions(decodePuzzle(input))].filter(
        (l) => new Set([l[0], l[1], l[3], l[4]]).size === 2,
    );
    const tower = { _tag: "Watchtower", vertex: [1, 1], count: 2 };
    for (let size = 1; size < 9; size++) {
        const expected = partitions.filter(
            (labels) =>
                labels.filter((v) => v === labels[4]).length === size &&
                labels.filter((v) => v === labels[0]).length === 9 - size,
        );
        const puzzle = decodePuzzle({ ...input, clues: [area(4, size), tower, area(0, 9 - size)] });
        assert.deepEqual(
            [...solutions(puzzle)].map((l) => l.join()).sort(),
            expected.map((l) => l.join()).sort(),
        );
    }
});

test("100 watchtowers split the 11x11 grid uniquely into 60 and 61 cells", () => {
    const result = solve(decodePuzzle(towers));
    assert.equal(result.status, "unique");
    assert.equal(result.labels.filter((v) => v === 1).length, 60);
    assert.equal(result.labels.filter((v) => v === 2).length, 61);
});
