import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { propagate } from "../src/propagate.ts";
import { decodePuzzle, Joined, Separated } from "../src/puzzle.ts";
import { solutions, solve } from "../src/solver.ts";
import { validate } from "../src/validate.ts";

const down = { _tag: "Twins", cell: [0, 0], direction: "Down" };
const base = { version: 1, board: { width: 1, height: 2 }, rules: [], clues: [down], givens: [] };

test("screenshot matches all shape-pool partitions filtered by straight vs bent triominoes", () => {
    const input = JSON.parse(readFileSync("fixtures/twins.json", "utf8"));
    const p = decodePuzzle(input);
    const actual = Array.from(solutions(p));
    const expected = Array.from(solutions(decodePuzzle({ ...input, clues: [] }))).filter(
        (labels) => {
            function straight(cell: number) {
                const cells = labels.flatMap((id, i) => (id === labels[cell] ? [i] : []));
                return (
                    cells.every((i) => i % 5 === cell % 5) ||
                    cells.every((i) => Math.floor(i / 5) === Math.floor(cell / 5))
                );
            }
            return [
                [1, 6],
                [2, 7],
                [7, 8],
            ].every(([a, b]) => labels[a!] !== labels[b!] && straight(a!) === straight(b!));
        },
    );
    assert.deepEqual(actual.map((l) => l.join()).sort(), expected.map((l) => l.join()).sort());
    assert.equal(actual.length, 6);
    assert.ok(actual.some((l) => l.join("") === "11223144235466355600"));
});

test("twins require a boundary, including when specified in reverse", () => {
    const p = decodePuzzle({
        ...base,
        clues: [down, { _tag: "Twins", cell: [0, 1], direction: "Up" }],
    });
    assert.equal(p.constraints.filter((c) => c.name === "Twins").length, 1);
    assert.deepEqual(solve(p), { status: "unique", labels: [1, 2] });
    assert.equal(validate(p, Uint8Array.of(Joined)), undefined);
    assert.throws(() =>
        decodePuzzle({ ...base, givens: [{ cell: [0, 1], direction: "Up", state: "Joined" }] }),
    );
    assert.throws(() =>
        decodePuzzle({ ...base, board: { width: 1, height: 2, mask: ["#", "."] } }),
    );
    assert.throws(() => decodePuzzle({ ...base, clues: [{ ...down, direction: "Left" }] }));
});

test("without a pool, equal area alone does not satisfy twins", () => {
    const p = decodePuzzle({
        ...base,
        board: { width: 3, height: 3, mask: ["###", "##.", "#.."] },
    });
    const state = Uint8Array.from(p.edges, ({ a, b }) => (a < 3 && b >= 3 ? Separated : Joined));
    assert.ok(
        validate({ ...p, constraints: p.constraints.filter((c) => c.name !== "Twins") }, state),
    );
    assert.equal(validate(p, state), undefined);
});

test("mirror images are twins without a shape pool", () => {
    const p = decodePuzzle({
        ...base,
        board: { width: 3, height: 4, mask: ["#..", "###", "###", "#.."] },
        clues: [{ ...down, cell: [0, 1] }],
    });
    const state = Uint8Array.from(p.edges, ({ a, b }) => (a < 6 && b >= 6 ? Separated : Joined));
    assert.ok(validate(p, state));
});

test("candidate filtering rejects a straight and bent pair before search", () => {
    const p = decodePuzzle({
        ...base,
        board: { width: 3, height: 3, mask: ["###", "##.", "#.."] },
        rules: [{ _tag: "ShapePool", shapes: [["###"], ["##", "#."]] }],
        givens: [{ cell: [1, 0], direction: "Down", state: "Separated" }],
    });
    assert.equal(propagate(p, p.initial.slice()), false);
    assert.equal(
        solve({ ...p, constraints: p.constraints.filter((c) => c.name !== "Twins") }).status,
        "unique",
    );
});

test("minimum area and shape pairs across eight islands have a unique solution", () => {
    const input = JSON.parse(readFileSync("fixtures/minimum-twins.json", "utf8"));
    assert.deepEqual(solve(decodePuzzle(input)), {
        status: "unique",
        labels: [
            1, 1, 2, 3, 3, 3, 4, 4, 4, 5, 5, 5, 6, 1, 2, 0, 7, 0, 4, 0, 8, 0, 5, 0, 6, 1, 2, 7, 7,
            7, 4, 0, 8, 9, 9, 9, 10, 11, 11, 12, 0, 13, 14, 14, 14, 15, 15, 15, 10, 11, 16, 12, 0,
            13, 17, 18, 14, 19, 20, 20, 10, 11, 16, 13, 13, 13, 17, 18, 14, 19, 21, 21,
        ],
    });
});

test("twins reject an oversized partial region before the rest of the board is decided", () => {
    const p = decodePuzzle({ ...base, board: { width: 1, height: 6 } });
    const state = p.initial.slice();
    state[1] = Joined;
    assert.equal(propagate(p, state), false);
});

test("two twins and an anti-twin cannot form a cycle, even with open regions", () => {
    const input = {
        ...base,
        board: { width: 3, height: 3 },
        clues: [
            down,
            { ...down, direction: "Right" },
            { ...down, _tag: "AntiTwins", cell: [1, 0] },
        ],
        givens: [{ cell: [0, 1], direction: "Right", state: "Joined" }],
    };
    const p = decodePuzzle(input);
    assert.equal(propagate(p, p.initial.slice()), false);
});

test("a closed twin forces the rotated copy and its boundary", () => {
    const input = {
        ...base,
        board: { width: 3, height: 3, mask: ["##.", "#..", "##."] },
        givens: [{ cell: [0, 0], direction: "Right", state: "Joined" }],
    };
    const q = decodePuzzle(input);
    const state = q.initial.slice();
    assert.ok(propagate(q, state));
    assert.deepEqual(state, Uint8Array.of(Joined, Separated, Joined, Separated));
});

test("non-rectangle puzzle with linked twins and anti-twins has one solution", () => {
    const input = JSON.parse(readFileSync("fixtures/nonrectangle-pairs.json", "utf8"));
    const rows = ["AABBBBC", "ADDEBCC", "ADFEBCG", "ADFEECG", "AHFFEGG", "IHHHHHJ", "IIJJJJJ"];
    assert.deepEqual(solve(decodePuzzle(input)), {
        status: "unique",
        labels: Array.from(rows.join(""), (c) => c.charCodeAt(0) - 64),
    });
});

test("all pairs of 3x2 shape clues agree with exhaustive validation, including two inequalities", () => {
    const input = { ...base, board: { width: 3, height: 2 }, clues: [] };
    const board = decodePuzzle(input);
    const partitions = [...solutions(board)].map((labels) => ({
        labels,
        state: Uint8Array.from(board.edges, ({ a, b }) =>
            labels[a] === labels[b] ? Joined : Separated,
        ),
    }));
    const clues = board.edges.flatMap(({ a, b }) =>
        ["Twins", "AntiTwins"].map((_tag) => ({
            _tag,
            cell: [a % 3, Math.floor(a / 3)],
            direction: b - a === 1 ? "Right" : "Down",
        })),
    );
    for (const [i, left] of clues.entries())
        for (const right of clues.slice(2 * (Math.floor(i / 2) + 1))) {
            const p = decodePuzzle({ ...input, clues: [left, right] });
            const expected = partitions
                .filter(({ state }) => validate(p, state))
                .map(({ labels }) => labels);
            assert.deepEqual([...solutions(p)].sort(), expected.sort());
        }
});

test("two congruent regions agree with exhaustive colorings including holes and fences", () => {
    for (const mask of [
        ["###", "###"],
        ["###", "#.#", "###"],
        ["#..", "###", "###", "#.."],
        ["###", "##.", "#.."],
        ["###", "###", "###", "###"],
    ]) {
        const board = { width: 3, height: mask.length, mask };
        const rules = [
            { _tag: "RegionSize", size: [...mask.join("")].filter((c) => c === "#").length / 2 },
        ];
        for (const pattern of [
            undefined,
            "single",
            "corner",
            "opposite",
            "triple",
            "full",
            "none",
        ]) {
            const edge = mask.length === 4 ? { ...down, cell: [0, 1] } : down;
            const cell = mask[1]![1] === "#" ? [1, 1] : [1, 0];
            const clues = pattern ? [edge, { _tag: "Palisade", cell, pattern }] : [edge];
            const givens =
                pattern && mask.length === 4
                    ? [{ cell: [0, 0], direction: "Down", state: "Joined" }]
                    : [];
            const p = decodePuzzle({ ...base, board, rules, clues, givens });
            const expected = new Set<string>();
            for (let colors = 0; colors < 1 << p.active.length; colors += 2) {
                const state = Uint8Array.from(p.edges, ({ a, b }) =>
                    ((colors >> a) ^ (colors >> b)) & 1 ? Separated : Joined,
                );
                const labels = validate(p, state);
                if (labels) expected.add(labels.join());
            }
            assert.deepEqual([...solutions(p)].map((l) => l.join()).sort(), [...expected].sort());
        }
    }
});

test("a Twins edge and palisades determine the two halves of the 10x10 board", () => {
    const input = JSON.parse(readFileSync("fixtures/twins-palisade.json", "utf8"));
    const result = solve(decodePuzzle(input));
    assert.equal(result.status, "unique");
    assert.equal(result.labels.filter((l) => l === 1).length, 50);
    assert.ok(result.labels.every((l, i) => l !== result.labels[99 - i]));
});
