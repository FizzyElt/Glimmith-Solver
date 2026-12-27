import assert from "node:assert/strict";
import { test } from "node:test";

import sample from "../fixtures/difference.json" with { type: "json" };
import { fromJSON, toJSON, expandSide } from "../src/editor/model.ts";
import { decodePuzzle, Separated } from "../src/puzzle.ts";
import { solve, solutions } from "../src/solver.ts";

const base = { version: 1, board: { width: 3, height: 2 }, rules: [], clues: [], givens: [] };
const clue = (value: number, cell = [0, 0], direction = "Right") => ({
    _tag: "Difference",
    cell,
    direction,
    value,
});

test("difference matches every small partition in either direction with and without a pool", () => {
    for (const rules of [
        [],
        [{ _tag: "ShapePool", shapes: [["#"], ["##"], ["###"], ["##", "#."]] }],
    ]) {
        const all = [...solutions(decodePuzzle({ ...base, rules }))];
        for (const value of [0, 1, 2, 3, 4, 5]) {
            const expected = all.filter(
                (l) =>
                    l[0] !== l[1] &&
                    Math.abs(
                        l.filter((n) => n === l[0]).length - l.filter((n) => n === l[1]).length,
                    ) === value,
            );
            for (const c of [clue(value), clue(value, [1, 0], "Left")]) {
                const p = decodePuzzle({ ...base, rules, clues: [c] });
                assert.equal(p.initial[0], Separated);
                assert.deepEqual(
                    [...solutions(p)].map((l) => l.join()).sort(),
                    expected.map((l) => l.join()).sort(),
                );
            }
        }
    }
});

test("equal areas stay separate and zero survives shifting and serialization", () => {
    const input = { ...base, board: { width: 1, height: 2 }, clues: [clue(0, [0, 1], "Up")] };
    assert.deepEqual(solve(decodePuzzle(input)), { status: "unique", labels: [1, 2] });
    assert.deepEqual(toJSON(expandSide(fromJSON(input), "top", 1)).clues, [
        clue(0, [0, 1], "Down"),
    ]);
    assert.equal(
        solve(decodePuzzle({ ...input, rules: [{ _tag: "Differentiation" }] })).status,
        "unsatisfiable",
    );
    assert.equal(
        solve(decodePuzzle({ ...base, clues: [clue(1)], rules: [{ _tag: "RegionSize", size: 2 }] }))
            .status,
        "unsatisfiable",
    );
});

test("rejects invalid numbers, missing edges and conflicting marks", () => {
    for (const clues of [
        [clue(-1)],
        [clue(0.5)],
        [clue(1, [0, 0], "Up")],
        [clue(1), clue(0, [1, 0], "Left")],
        [clue(0), { _tag: "Twins", cell: [0, 0], direction: "Right" }],
    ]) {
        assert.throws(() => decodePuzzle({ ...base, clues }));
    }
    assert.throws(() =>
        decodePuzzle({
            ...base,
            clues: [clue(0)],
            givens: [{ cell: [0, 0], direction: "Right", state: "Joined" }],
        }),
    );
});

test("the 38 clues from the screenshot solve uniquely with the four shapes", () => {
    const input = toJSON(fromJSON(sample));
    assert.deepEqual(input.clues, sample.clues);
    assert.equal(input.clues.length, 38);
    const result = solve(decodePuzzle(input));
    assert.equal(result.status, "unique");
    assert.equal(new Set(result.labels).size, 29);
});
