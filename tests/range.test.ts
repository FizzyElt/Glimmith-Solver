import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { fromJSON, toJSON } from "../src/editor/model.ts";
import { decodePuzzle } from "../src/puzzle.ts";
import { solutions, solve } from "../src/solver.ts";

const base = { version: 1, board: { width: 3, height: 2 }, rules: [], clues: [], givens: [] };
const range = (min: number, max: number) => ({ _tag: "RegionRange", min, max });

test("screenshot has a unique solution with all three permitted sizes", () => {
    const input = JSON.parse(readFileSync("fixtures/range.json", "utf8"));
    const draft = fromJSON(input);
    assert.deepEqual(draft.range, { min: 3, max: 5 });
    assert.deepEqual(solve(decodePuzzle(toJSON(draft))), {
        status: "unique",
        labels: [
            1, 1, 2, 2, 3, 3, 3, 1, 4, 2, 5, 5, 6, 3, 4, 4, 7, 5, 6, 6, 8, 4, 7, 7, 7, 9, 8, 8, 4,
            10, 7, 9, 9, 11, 11, 10, 10, 12, 12, 9, 9, 11, 10, 12, 12, 13, 13, 13, 11,
        ],
    });
});
test("every inclusive interval agrees with exhaustive partitions", () => {
    const all = [...solutions(decodePuzzle(base))];
    for (let min = 1; min <= 7; min++)
        for (let max = min; max <= 7; max++) {
            const expected = all.filter((labels) =>
                labels.every((id) => {
                    const n = labels.filter((v) => v === id).length;
                    return n >= min && n <= max;
                }),
            );
            const actual = [...solutions(decodePuzzle({ ...base, rules: [range(min, max)] }))];
            assert.deepEqual(actual.sort(), expected.sort());
        }
});
test("check each island and respect pool, fixed size and area clues", () => {
    const rules = [range(2, 3)];
    for (const input of [
        { ...base, rules, board: { width: 5, height: 1, mask: ["#.###"] } },
        { ...base, rules: [...rules, { _tag: "ShapePool", shapes: [["#"]] }] },
        { ...base, rules: [...rules, { _tag: "RegionSize", size: 6 }] },
        { ...base, rules, clues: [{ _tag: "Area", cell: [0, 0], size: 1 }] },
    ])
        assert.equal(solve(decodePuzzle(input)).status, "unsatisfiable");
});
test("invalid intervals fail to decode", () => {
    for (const rule of [range(0, 3), range(2, 1), range(1, 1.5), range(-1, 2)])
        assert.throws(() => decodePuzzle({ ...base, rules: [rule] }));
});
