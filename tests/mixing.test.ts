import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { fromJSON, toJSON } from "../src/editor/model.ts";
import { propagate } from "../src/propagate.ts";
import { decodePuzzle } from "../src/puzzle.ts";
import { shapeKey } from "../src/shapes.ts";
import { solutions, solve } from "../src/solver.ts";

const mixing = { _tag: "Mixing" };
const base = { version: 1, board: { width: 3, height: 2 }, rules: [mixing], clues: [], givens: [] };
test("screenshot solves uniquely and survives editor JSON round trip", () => {
    const input = JSON.parse(readFileSync("fixtures/mixing.json", "utf8"));
    const draft = fromJSON(input);
    assert.ok(draft.mixing && !draft.mismatch);
    assert.deepEqual(solve(decodePuzzle(toJSON(draft))), {
        status: "unique",
        labels: [
            0, 1, 1, 2, 2, 2, 3, 3, 0, 4, 5, 5, 5, 6, 7, 3, 8, 9, 4, 5, 10, 6, 6, 11, 11, 9, 9, 12,
            12, 10, 13, 14, 14, 15, 16, 16, 0, 12, 10, 14, 14, 17, 17, 17, 0,
        ],
    });
});

test("identical shapes can touch diagonally or occur on opposite sides of another region", () => {
    for (const mask of [["#.", ".#"], ["####"]]) {
        const clues =
            mask.length === 1
                ? [
                      { _tag: "Area", cell: [1, 0], size: 2 },
                      { _tag: "Area", cell: [0, 0], size: 1 },
                      { _tag: "Area", cell: [3, 0], size: 1 },
                  ]
                : [];
        const input = {
            ...base,
            board: { width: mask[0]!.length, height: mask.length, mask },
            clues,
        };
        assert.equal(solve(decodePuzzle(input)).status, "unique");
        assert.equal(
            solve(decodePuzzle({ ...input, rules: [{ _tag: "Mismatch" }] })).status,
            "unsatisfiable",
        );
    }
});

test("mixing agrees with all filtered partitions with and without a pool", () => {
    for (const rules of [
        [],
        [{ _tag: "ShapePool", shapes: [["#"], ["##"], ["##", "#."], ["###"]] }],
    ]) {
        const p = decodePuzzle({ ...base, rules });
        const expected = [...solutions(p)].filter((labels) => {
            const key = (i: number) =>
                shapeKey(
                    labels.flatMap((v, j) => (v === labels[i] ? [j] : [])),
                    3,
                );
            return p.edges.every(({ a, b }) => labels[a] === labels[b] || key(a) !== key(b));
        });
        const actual = [...solutions(decodePuzzle({ ...base, rules: [mixing, ...rules] }))];
        assert.deepEqual(actual.sort(), expected.sort());
    }
});

test("a twin edge conflicts with mixing during propagation", () => {
    const p = decodePuzzle({
        ...base,
        clues: [{ _tag: "Twins", cell: [0, 0], direction: "Right" }],
    });
    assert.equal(propagate(p, p.initial.slice()), false);
});

test("mirror-image L tetrominoes across a cut are the same shape", () => {
    const p = decodePuzzle({
        ...base,
        board: { width: 4, height: 3, mask: ["#..#", "#..#", "####"] },
        rules: [mixing, { _tag: "RegionSize", size: 4 }],
        givens: [{ cell: [1, 2], direction: "Right", state: "Separated" }],
    });
    assert.equal(solve(p).status, "unsatisfiable");
});
