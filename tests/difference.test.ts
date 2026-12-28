import assert from "node:assert/strict";
import { test } from "node:test";

import ranged from "../fixtures/difference-range.json" with { type: "json" };
import sample from "../fixtures/difference.json" with { type: "json" };
import { fromJSON, toJSON, expandSide } from "../src/editor/model.ts";
import { propagate } from "../src/propagate.ts";
import { decodePuzzle, Joined, Separated } from "../src/puzzle.ts";
import { solve, solutions } from "../src/solver.ts";
import { validate } from "../src/validate.ts";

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

test("bounded difference covers agree with exhaustive partitions on masked boards", () => {
    const rules = [{ _tag: "RegionRange", min: 2, max: 5 }, { _tag: "Differentiation" }];
    for (const mask of [
        ["###", "###", "###"],
        ["###", "##.", "###"],
    ]) {
        const input = { ...base, board: { width: 3, height: 3, mask } };
        const p = decodePuzzle(input);
        const all = [...solutions(p)];
        for (const delta of [0, 1, 2, 3, 4]) {
            const clues = [clue(delta), clue(1, [1, 0], "Down")];
            const expected = all.filter((labels) => {
                const sizes = labels.map((id) => labels.filter((v) => v === id).length);
                return (
                    labels.every((id, i) => !id || (sizes[i]! >= 2 && sizes[i]! <= 5)) &&
                    p.edges.every(({ a, b }) => labels[a] === labels[b] || sizes[a] !== sizes[b]) &&
                    labels[0] !== labels[1] &&
                    Math.abs(sizes[0]! - sizes[1]!) === delta &&
                    Math.abs(sizes[1]! - sizes[4]!) === 1
                );
            });
            const actual = [...solutions(decodePuzzle({ ...input, rules, clues }))];
            assert.deepEqual(
                actual.map((l) => l.join()).sort(),
                expected.map((l) => l.join()).sort(),
            );
        }
    }
});

test("26 difference clues determine a unique tiling with areas two through five", () => {
    const result = solve(decodePuzzle(ranged));
    assert.equal(result.status, "unique");
    assert.equal(new Set(result.labels.filter(Boolean)).size, 26);
});

test("difference chains preserve all valid partitions under other area constraints", () => {
    const board = { width: 3, height: 3 };
    const partitions = [...solutions(decodePuzzle({ ...base, board }))];
    for (const { rules, clues } of [
        {
            rules: [{ _tag: "RegionRange", max: 5 }],
            clues: [{ _tag: "Area", cell: [0, 0], size: 2 }],
        },
        {
            rules: [{ _tag: "Differentiation" }],
            clues: [{ _tag: "Inequality", cell: [1, 1], direction: "Right" }],
        },
        { rules: [{ _tag: "NonRectangle" }], clues: [] },
    ]) {
        let count = 0;
        for (const first of [0, 1, 2, 3])
            for (const second of [0, 1, 2]) {
                const p = decodePuzzle({
                    ...base,
                    board,
                    rules,
                    clues: [clue(second, [1, 0], "Down"), clue(first), ...clues],
                });
                const expected = partitions.filter((labels) =>
                    validate(
                        p,
                        Uint8Array.from(p.edges, ({ a, b }) =>
                            labels[a] === labels[b] ? Joined : Separated,
                        ),
                    ),
                );
                count += expected.length;
                assert.deepEqual(
                    [...solutions(p)].map((l) => l.join()).sort(),
                    expected.map((l) => l.join()).sort(),
                );
            }
        assert.ok(count > 0);
    }
});

test("three distinct gaps and a fixed region count constrain all three areas", () => {
    const input = {
        ...base,
        board: { width: 4, height: 2 },
        rules: [
            {
                _tag: "RoseWindow",
                symbols: [
                    [0, 0],
                    [1, 0],
                    [0, 1],
                ].map((cell) => ({ cell, kind: "red" })),
            },
        ],
    };
    const puzzle = (span: number) =>
        decodePuzzle({
            ...input,
            clues: [clue(1), clue(3, [1, 0], "Down"), clue(span, [0, 0], "Down")],
        });
    assert.deepEqual([...solutions(puzzle(4))], [[1, 2, 2, 3, 3, 3, 3, 3]]);
    const impossible = puzzle(5);
    assert.equal(propagate(impossible, impossible.initial.slice()), false);
});
