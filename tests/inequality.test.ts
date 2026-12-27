import assert from "node:assert/strict";
import { test } from "node:test";

import exact from "../fixtures/inequality-area.json" with { type: "json" };
import chain from "../fixtures/inequality-chain.json" with { type: "json" };
import mismatch from "../fixtures/inequality-mismatch.json" with { type: "json" };
import chained from "../fixtures/inequality-nonrectangle.json" with { type: "json" };
import rows from "../fixtures/inequality-rows.json" with { type: "json" };
import space from "../fixtures/inequality-space.json" with { type: "json" };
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

test("chained inequalities preserve every valid partition regardless of clue order", () => {
    const input = { ...base, board: { width: 3, height: 3 } };
    const rules = [{ _tag: "RegionRange", min: 1, max: 4 }];
    const clues = [clue([0, 0], "Right"), clue([1, 0], "Right")];
    const expected = [...solutions(decodePuzzle({ ...input, rules }))]
        .filter((labels) => {
            const area = (cell: number) => labels.filter((n) => n === labels[cell]).length;
            return area(0) > area(1) && area(1) > area(2);
        })
        .map((labels) => labels.join())
        .sort();
    assert.ok(expected.length);
    for (const order of [clues, [...clues].reverse()]) {
        const puzzle = decodePuzzle({ ...input, rules, clues: order });
        assert.deepEqual([...solutions(puzzle)].map((labels) => labels.join()).sort(), expected);
    }
});

test("masked 8x8 with chained inequalities and nonrectangular regions solves uniquely", () => {
    const result = solve(decodePuzzle(chained));
    assert.equal(result.status, "unique");
    assert.equal(new Set(result.labels.filter(Boolean)).size, 13);
});

test("masked 13x13 with inequalities and globally distinct shapes solves uniquely", () => {
    const result = solve(decodePuzzle(mismatch));
    assert.equal(result.status, "unique");
    assert.equal(new Set(result.labels.filter(Boolean)).size, 31);
});

test("a strict chain fills the 6x6 board with areas one through eight", () => {
    const result = solve(decodePuzzle(chain));
    assert.equal(result.status, "unique");
    const anchors = [14, 13, 19, 25, 26, 27, 21, 15];
    assert.deepEqual(
        anchors.map((i) => result.labels.filter((n) => n === result.labels[i]).length),
        [1, 2, 3, 4, 5, 6, 7, 8],
    );
});

test("overlapping chains can share a region outside their common path", () => {
    const clues = [clue([1, 0], "Down"), clue([1, 1], "Right"), clue([2, 0], "Down")];
    const expected = [...solutions(decodePuzzle(base))].filter((labels) => {
        const area = (i: number) => labels.filter((n) => n === labels[i]).length;
        return area(1) > area(4) && area(4) > area(5) && area(2) > area(5);
    });
    assert.ok(expected.some((labels) => labels[1] === labels[2]));
    assert.deepEqual(
        [...solutions(decodePuzzle({ ...base, clues }))].map((l) => l.join()).sort(),
        expected.map((l) => l.join()).sort(),
    );
});

test("inequalities across separated rows determine all sixteen intervals", () => {
    const result = solve(decodePuzzle(rows));
    assert.equal(result.status, "unique");
    assert.equal(new Set(result.labels).size, 16);
});

test("strict comparisons order the four exact areas even across gaps in their sizes", () => {
    const result = solve(decodePuzzle(exact));
    assert.equal(result.status, "unique");
    const labels: number[] = result.labels;
    for (const chain of [
        [21, 20, 28, 29],
        [41, 42, 43, 44],
    ]) {
        assert.deepEqual(
            chain.map((i) => labels.filter((n) => n === labels[i]).length),
            [18, 17, 15, 14],
        );
    }
});

test("two comparisons in a confined component preserve alternative connecting paths", () => {
    const input = {
        ...base,
        board: { width: 4, height: 4 },
        rules: [{ _tag: "RegionRange", min: 6, max: 10 }],
    };
    const clues = [clue([0, 1], "Right"), clue([3, 2], "Left")];
    const expected = [...solutions(decodePuzzle(input))].filter((labels) => {
        const area = (i: number) => labels.filter((n) => n === labels[i]).length;
        return area(4) > area(5) && area(11) > area(10);
    });
    assert.equal(expected.length, 30);
    assert.deepEqual(
        [...solutions(decodePuzzle({ ...input, clues }))].map((l) => l.join()).sort(),
        expected.map((l) => l.join()).sort(),
    );
});

test("two large regions share the 39-cell component on the masked board", () => {
    const result = solve(decodePuzzle(space));
    assert.equal(result.status, "unique");
    const labels: number[] = result.labels;
    assert.equal(new Set(labels.filter(Boolean)).size, 22);
    assert.equal(labels[7], labels[29]);
    assert.equal(labels[19], labels[30]);
    assert.equal(labels.filter((n) => n === labels[7]).length, 19);
    assert.equal(labels.filter((n) => n === labels[19]).length, 20);
});
