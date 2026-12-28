import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import type { Puzzle } from "../src/puzzle.ts";

import { decodePuzzle, Joined, Separated } from "../src/puzzle.ts";
import { solve, solutions } from "../src/solver.ts";
import { validate } from "../src/validate.ts";

const input = (width: number, height: number, size?: number) => ({
    version: 1,
    board: { width, height },
    rules: size === undefined ? [] : [{ _tag: "RegionSize", size }],
    clues: [],
    givens: [],
});

test("unique fixture, multiple and impossible tilings", () => {
    const p = decodePuzzle(JSON.parse(readFileSync("fixtures/basic.json", "utf8")));
    assert.deepEqual(solve(p), { status: "unique", labels: [1, 1, 2, 1, 2, 2, 3, 3, 3] });
    assert.equal(solve(decodePuzzle(input(2, 2, 2))).status, "multiple");
    assert.equal(solve(decodePuzzle(input(3, 3, 2))).status, "unsatisfiable");
    assert.equal(solve(decodePuzzle(input(1, 1, 1))).status, "unique");
});

test("return the first validated solution when the uniqueness check times out", (t) => {
    const p = decodePuzzle(input(2, 2, 2));
    const answers = [...solutions(p)];
    assert.equal(answers.length, 2);
    const validateAnswer = t.mock.method(p.constraints[0]!, "validate");
    const now = t.mock.method(performance, "now", () => 30_000);
    now.mock.mockImplementationOnce(() => 0);
    assert.deepEqual(solve(p), { status: "unconfirmed", labels: answers[0] });
    assert.equal(validateAnswer.mock.callCount(), 1);
    assert.deepEqual([...solutions(p)], answers);
});

test("reject malformed inputs and conflicting reverse edges", () => {
    const base = input(2, 2);
    const left = { cell: [1, 0], direction: "Left", state: "Joined" };
    const right = { cell: [0, 0], direction: "Right", state: "Separated" };
    for (const invalid of [
        input(0, 1),
        input(2, 2, 0),
        { ...base, clues: [{}] },
        { ...base, typo: true },
        { ...base, rules: [{ _tag: "UnknownRule" }] },
        { ...base, givens: [left, right] },
        { ...base, givens: [{ ...left, cell: [0, 0] }] },
    ]) {
        assert.throws(() => decodePuzzle(invalid));
    }
    const p = decodePuzzle({ ...base, givens: [left, { ...right, state: "Joined" }] });
    assert.equal(p.initial[0], Joined);
    assert.equal(validate(p, new Uint8Array(4).fill(Separated)), undefined);
});

test("a path around a separated edge is illegal", () => {
    const p = decodePuzzle(input(2, 2));
    p.initial.set([Joined, Joined, Joined, Separated]);
    assert.equal(validate(p, p.initial), undefined);
    assert.equal(solve(p).status, "unsatisfiable");
});

// Enumerate every edge mask, merging cell labels without the solver or validator.
function brute(p: Puzzle, size: number | undefined) {
    const answers: string[] = [];
    for (let mask = 0; mask < 2 ** p.edges.length; mask++) {
        const value = (i: number) => (mask & (1 << i) ? Joined : Separated);
        if (p.initial.some((e, i) => e !== 0 && e !== value(i))) continue;
        let labels = Array.from({ length: p.width * p.height }, (_, i) => i);
        for (const [i, { a, b }] of p.edges.entries()) {
            if (value(i) === Joined) labels = labels.map((n) => (n === labels[b] ? labels[a]! : n));
        }
        if (p.edges.some(({ a, b }, i) => value(i) === Separated && labels[a] === labels[b]))
            continue;
        const ids = [...new Set(labels)];
        if (size && ids.some((id) => labels.filter((n) => n === id).length !== size)) continue;
        answers.push(labels.map((n) => ids.indexOf(n) + 1).join(","));
    }
    return answers.sort();
}

function compare(p: Puzzle, size: number | undefined) {
    const original = p.initial.slice();
    const actual = Array.from(solutions(p), (labels) => labels.join(",")).sort();
    assert.deepEqual(actual, brute(p, size));
    assert.deepEqual(p.initial, original);
}

test("all 81 partial 2x2 boards, with and without size rules", () => {
    for (const size of [undefined, 1, 2, 3, 4]) {
        const p = decodePuzzle(input(2, 2, size));
        for (let code = 0; code < 81; code++) {
            for (let i = 0; i < 4; i++) p.initial[i] = Math.floor(code / 3 ** i) % 3;
            compare(p, size);
        }
    }
});

test("complete solution sets for rectangular and 3x3 boards", () => {
    for (const [w, h] of [
        [1, 4],
        [2, 3],
        [3, 2],
        [3, 3],
    ] as const) {
        for (const size of [undefined, 1, 2, 3, 4, 6, 9]) {
            const p = decodePuzzle(input(w, h, size));
            compare(p, size);
            p.initial[0] = Joined;
            p.initial[p.edges.length - 1] = Separated;
            compare(p, size);
        }
    }
});
