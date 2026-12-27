import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { fromJSON, toJSON } from "../src/editor/model.ts";
import { propagate } from "../src/propagate.ts";
import { decodePuzzle } from "../src/puzzle.ts";
import { solutions, solve } from "../src/solver.ts";

const rule = { _tag: "Solitary" };
const base = { version: 1, board: { width: 2, height: 1 }, rules: [rule], clues: [], givens: [] };
const area = (x: number, size: number) => ({ _tag: "Area", cell: [x, 0], size });

test("the pictured palisade, area and piece occupy separate regions", () => {
    const draft = fromJSON(JSON.parse(readFileSync("fixtures/solitary.json", "utf8")));
    assert.ok(draft.solitary);
    assert.deepEqual(solve(decodePuzzle(toJSON(draft))), {
        status: "unique",
        labels: [1, 1, 1, 1, 2, 1, 3, 2, 2, 3, 3, 2],
    });
});

test("unmarked islands and joined symbols contradict solitary during propagation", () => {
    for (const input of [
        base,
        { ...base, board: { width: 3, height: 1, mask: ["#.#"] }, clues: [area(0, 1)] },
        {
            ...base,
            clues: [area(0, 2), area(1, 2)],
            givens: [{ cell: [0, 0], direction: "Right", state: "Joined" }],
        },
        { ...base, clues: [{ _tag: "Twins", cell: [0, 0], direction: "Right" }] },
    ]) {
        const p = decodePuzzle(input);
        assert.equal(propagate(p, p.initial.slice()), false);
    }
});

test("edge clues do not count as extra symbols, even with a shape pool", () => {
    const p = decodePuzzle({
        ...base,
        rules: [rule, { _tag: "ShapePool", shapes: [["#"], ["##"]] }],
        clues: [area(0, 1), area(1, 1), { _tag: "Twins", cell: [0, 0], direction: "Right" }],
    });
    assert.deepEqual(solve(p), { status: "unique", labels: [1, 2] });
});

test("rose symbols count independently of rule order", () => {
    const rose = { _tag: "RoseWindow", symbols: [{ kind: "blue", cell: [0, 0] }] };
    for (const rules of [
        [rule, rose],
        [rose, rule],
    ]) {
        assert.deepEqual(solve(decodePuzzle({ ...base, rules })), {
            status: "unique",
            labels: [1, 1],
        });
        assert.equal(
            solve(decodePuzzle({ ...base, rules, clues: [area(1, 2)] })).status,
            "unsatisfiable",
        );
    }
});

test("solitary agrees with independently filtered 3x2 partitions", () => {
    const board = { width: 3, height: 2 };
    for (let i = 0; i < 3; i++)
        for (let j = i + 1; j < 3; j++)
            for (let size = 1; size <= 4; size++) {
                const clues = [area(i, size), area(j, size)];
                const expected = [
                    ...solutions(decodePuzzle({ ...base, board, clues, rules: [] })),
                ].filter((labels) => labels[i] !== labels[j] && new Set(labels).size === 2);
                assert.deepEqual(
                    [...solutions(decodePuzzle({ ...base, board, clues }))].sort(),
                    expected.sort(),
                );
            }
});

test("7x7 solitary puzzle forces a 15-cell region and a 34-cell region", () => {
    const input = JSON.parse(readFileSync("fixtures/solitary-two.json", "utf8"));
    assert.deepEqual(solve(decodePuzzle(input)), {
        status: "unique",
        labels: ["1111111", "1112111", "1112121", "1222221", "1121111", "1122211", "2221111"]
            .join("")
            .split("")
            .map(Number),
    });
});

test("two-region inference agrees with exhaustive partitions including cuts and holes", () => {
    for (const mask of [
        ["###", "###"],
        ["###", "#.#"],
    ]) {
        const board = { width: 3, height: 2, mask };
        const p = decodePuzzle({ ...base, board, rules: [] });
        const partitions = [...solutions(p)].filter(
            (labels) => Math.max(...labels) === 2 && labels[0] !== labels[5],
        );
        for (const cut of [false, true])
            for (const [pattern, borderCount] of Object.entries({ corner: 2, triple: 3, full: 4 }))
                for (let size = 1; size <= 6; size++) {
                    const expected = partitions.filter((labels) => {
                        const n = labels.filter((id) => id === labels[0]).length;
                        const borders =
                            2 + Number(labels[4] !== labels[5]) + Number(labels[2] !== labels[5]);
                        return (
                            n === size &&
                            (!cut || labels[0] !== labels[1]) &&
                            borders === borderCount
                        );
                    });
                    const clues = [area(0, size), { _tag: "Palisade", cell: [2, 1], pattern }];
                    const givens = cut
                        ? [{ cell: [0, 0], direction: "Right", state: "Separated" }]
                        : [];
                    const actual = [...solutions(decodePuzzle({ ...base, board, clues, givens }))];
                    assert.deepEqual(actual.sort(), expected.sort());
                }
    }
});

test("solitary and mismatch cover 86 cells with 19 distinct shapes", () => {
    const input = JSON.parse(readFileSync("fixtures/solitary-mismatch.json", "utf8"));
    const p = decodePuzzle(toJSON(fromJSON(input)));
    assert.ok(p.constraints.some((c) => c.placements));
    assert.deepEqual(solve(p), {
        status: "unique",
        labels: [
            "AABBBCDDEE",
            ".AAAFCDEE.",
            "GHHHFCIEJJ",
            "GHKKFCIIJJ",
            "GKKFFIILLL",
            "GMMNNNOOLP",
            "GMQNRNOOOP",
            "MMQRRRSPPP",
            ".QQQRSSSS.",
        ]
            .join("")
            .split("")
            .map((c) => (c === "." ? 0 : c.charCodeAt(0) - 64)),
    });
});

test("solitary needs complete placement lists for every symbol to build a cover", () => {
    const piece = { _tag: "Piece", cell: [1, 0], shape: ["##"] };
    const p = decodePuzzle({ ...base, board: { width: 3, height: 1 }, clues: [area(0, 1), piece] });
    assert.ok(p.constraints.some((c) => c.placements));
    assert.deepEqual(solve(p), { status: "unique", labels: [1, 2, 2] });
    for (const input of [
        { ...base, board: { width: 10, height: 10 }, clues: [area(0, 50), area(9, 50)] },
        JSON.parse(readFileSync("fixtures/solitary.json", "utf8")),
        { ...base, rules: [], clues: [area(0, 1)] },
    ])
        assert.ok(!decodePuzzle(input).constraints.some((c) => c.placements));
});
