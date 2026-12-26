import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { propagate } from "../src/propagate.ts";
import { decodePuzzle, Joined, Separated } from "../src/puzzle.ts";
import { solutions, solve } from "../src/solver.ts";
import { validate } from "../src/validate.ts";

const clue = { _tag: "AntiTwins", cell: [0, 0], direction: "Down" };
const base = { version: 1, board: { width: 1, height: 3 }, rules: [], clues: [clue], givens: [] };

test("different shapes of equal area satisfy AntiTwins with a pool and size rule", () => {
    const input = JSON.parse(readFileSync("fixtures/anti-twins.json", "utf8"));
    input.rules.push({ _tag: "RegionSize", size: 3 });
    assert.deepEqual(solve(decodePuzzle(input)), {
        status: "unique",
        labels: [1, 1, 1, 2, 2, 0, 2, 0, 0],
    });
});

test("different sizes are allowed and the marked edge must separate", () => {
    const p = decodePuzzle(base);
    assert.deepEqual(solve(p), { status: "unique", labels: [1, 2, 2] });
    assert.equal(validate(p, Uint8Array.of(Joined, Joined)), undefined);
    assert.equal(validate(p, Uint8Array.of(Separated, Separated)), undefined);
});

test("rotated and reflected shapes are rejected without a pool", () => {
    for (const mask of [
        ["##", "#.", "#."],
        ["#..", "###", "###", "#.."],
    ]) {
        const split = mask.length === 3 ? 1 : 2;
        const width = mask[0]!.length;
        const p = decodePuzzle({
            ...base,
            board: { width, height: mask.length, mask },
            clues: [{ ...clue, cell: [0, split - 1] }],
        });
        const state = Uint8Array.from(p.edges, ({ a, b }) =>
            a < split * width && b >= split * width ? Separated : Joined,
        );
        assert.ok(
            validate(
                { ...p, constraints: p.constraints.filter((c) => c.name !== "AntiTwins") },
                state,
            ),
        );
        assert.equal(validate(p, state), undefined);
    }
});

test("a single allowed shape cannot support AntiTwins", () => {
    const p = decodePuzzle({
        ...base,
        board: { width: 2, height: 2 },
        rules: [{ _tag: "ShapePool", shapes: [["##"], ["#", "#"]] }],
    });
    assert.equal(propagate(p, p.initial.slice()), false);
});

test("opposite directions identify one edge and conflicting clues fail", () => {
    const reverse = { ...clue, cell: [0, 1], direction: "Up" };
    assert.equal(
        decodePuzzle({ ...base, clues: [clue, reverse] }).constraints.filter(
            (c) => c.name === "AntiTwins",
        ).length,
        1,
    );
    assert.throws(
        () => decodePuzzle({ ...base, clues: [clue, { ...reverse, _tag: "Twins" }] }),
        /Conflicting/,
    );
    assert.throws(
        () =>
            decodePuzzle({ ...base, givens: [{ cell: [0, 1], direction: "Up", state: "Joined" }] }),
        /Conflicting/,
    );
});

test("mixed clues constrain both sides of the middle region", () => {
    const p = decodePuzzle({
        ...base,
        board: { width: 1, height: 4 },
        clues: [
            { ...clue, cell: [0, 1] },
            { _tag: "Twins", cell: [0, 2], direction: "Down" },
        ],
    });
    assert.deepEqual(Array.from(solutions(p)), [[1, 1, 2, 3]]);
});

test("anti-twins compare closed shapes while unrelated edges are unknown", () => {
    const p = decodePuzzle({ ...base, board: { width: 1, height: 5 } });
    const state = p.initial.slice();
    state[1] = Separated;
    assert.equal(propagate(p, state), false);
    assert.deepEqual(solve(decodePuzzle(base)), { status: "unique", labels: [1, 2, 2] });
});
