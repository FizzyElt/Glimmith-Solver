import assert from "node:assert/strict";
import { test } from "node:test";

import sample from "../fixtures/inequality.json" with { type: "json" };
import { fromJSON, toJSON } from "../src/editor/model.ts";
import { decodePuzzle, Separated } from "../src/puzzle.ts";
import { solve, solutions } from "../src/solver.ts";

const base = { version: 1, board: { width: 3, height: 2 }, rules: [], clues: [], givens: [] };
const clue = (cell: number[], direction: string) => ({ _tag: "Inequality", cell, direction });

test("all four tips point to the smaller region, with and without candidate placements", () => {
    for (const rules of [
        [],
        [{ _tag: "RegionRange", max: 3 }],
        [{ _tag: "ShapePool", shapes: [["#"], ["##"], ["###"], ["##", "#."]] }],
    ]) {
        const all = [...solutions(decodePuzzle({ ...base, rules }))];
        for (const [a, b, direction] of [
            [0, 1, "Right"],
            [1, 0, "Left"],
            [1, 4, "Down"],
            [4, 1, "Up"],
        ] as const) {
            const input = { ...base, rules, clues: [clue([a % 3, Math.floor(a / 3)], direction)] };
            const p = decodePuzzle(input);
            assert.equal(p.initial.filter((value) => value === Separated).length, 1);
            const expected = all.filter(
                (l) => l.filter((n) => n === l[a]).length > l.filter((n) => n === l[b]).length,
            );
            assert.ok(expected.length);
            assert.deepEqual(
                [...solutions(p)].map((l) => l.join()).sort(),
                expected.map((l) => l.join()).sort(),
            );
            assert.deepEqual(toJSON(fromJSON(input)).clues, input.clues);
        }
    }
});

test("inequality conflicts with a join, reversed clue or equal areas", () => {
    const right = clue([0, 0], "Right");
    assert.throws(() => decodePuzzle({ ...base, clues: [right, clue([1, 0], "Left")] }));
    assert.throws(() =>
        decodePuzzle({
            ...base,
            clues: [right],
            givens: [{ cell: [0, 0], direction: "Right", state: "Joined" }],
        }),
    );
    assert.throws(() => decodePuzzle({ ...base, clues: [clue([0, 0], "Up")] }));
    const p = decodePuzzle({ ...base, clues: [right], rules: [{ _tag: "RegionSize", size: 2 }] });
    assert.equal(p.facts.Contradiction, true);
    assert.equal(solve(p).status, "unsatisfiable");
});

test("8x8 screenshot solves uniquely after an editor round trip", () => {
    const input = toJSON(fromJSON(sample));
    assert.deepEqual(input.clues, sample.clues);
    const result = solve(decodePuzzle(input));
    assert.equal(result.status, "unique");
    assert.equal(new Set(result.labels).size, 35);
});
