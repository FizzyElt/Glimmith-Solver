import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { fromJSON, toJSON } from "../src/editor/model.ts";
import { propagate, propagateState } from "../src/propagate.ts";
import { decodePuzzle, Joined, Separated } from "../src/puzzle.ts";
import { solve, solutions } from "../src/solver.ts";
import { validate } from "../src/validate.ts";

const match = { _tag: "Match" };
const base = { version: 1, board: { width: 3, height: 2 }, rules: [match], clues: [], givens: [] };
const area = (x: number, size: number) => ({ _tag: "Area", cell: [x, 0], size });

test("one piece fixes every region including rotated copies across editor round trips", () => {
    const d = fromJSON(JSON.parse(readFileSync("fixtures/match.json", "utf8")));
    assert.ok(d.match && !d.mismatch);
    assert.deepEqual(solve(decodePuzzle(toJSON(d))), {
        status: "unique",
        labels: [1, 2, 3, 1, 2, 3, 1, 2, 3, 4, 4, 4],
    });
});

test("match compares disconnected regions, allowing reflections but rejecting equal-area mismatches", () => {
    for (const [mask, valid] of [
        [["#.....#", "###.###"], true],
        [["###.##.", "....#.."], false],
    ] as const) {
        const p = decodePuzzle({ ...base, board: { width: 7, height: 2, mask } });
        const state = p.initial.slice().fill(Joined);
        assert.equal(!!validate(p, state), valid);
        assert.equal(propagate(p, state), valid);
    }
});

test("all 3x2 partitions agree with independent shape filtering, in either pool order", () => {
    const pool = { _tag: "ShapePool", shapes: [["#"], ["##"], ["###"], ["##", "#."]] };
    for (const rules of [[], [pool]]) {
        const expected = [...solutions(decodePuzzle({ ...base, rules }))].filter((labels) => {
            const shapes = new Set(
                Array.from(new Set(labels), (id) => {
                    const cells = labels.flatMap((v, i) => (v === id ? [i] : []));
                    return cells.length === 3 && new Set(cells.map((i) => i % 3)).size === 2
                        ? "bend"
                        : cells.length;
                }),
            );
            return shapes.size === 1;
        });
        for (const order of [
            [match, ...rules],
            [...rules, match],
        ])
            assert.deepEqual(
                [...solutions(decodePuzzle({ ...base, rules: order }))].sort(),
                expected.sort(),
            );
    }
});

test("area, solitary, piece and anti-twins contradictions fail during propagation", () => {
    for (const input of [
        { ...base, clues: [area(0, 4)] },
        { ...base, clues: [area(0, 2), area(2, 3)] },
        {
            ...base,
            clues: [
                { _tag: "Piece", cell: [0, 0], shape: ["###"] },
                { _tag: "Piece", cell: [2, 0], shape: ["##", "#."] },
            ],
        },
        { ...base, rules: [match, { _tag: "Solitary" }], clues: [area(0, 2), area(1, 2)] },
        { ...base, clues: [{ _tag: "AntiTwins", cell: [0, 0], direction: "Right" }] },
    ]) {
        const p = decodePuzzle(input);
        assert.equal(propagate(p, p.initial.slice()), false);
    }
});

test("solitary fixes area even without area clues and prunes other pool shapes", () => {
    const p = decodePuzzle({
        ...base,
        rules: [
            match,
            { _tag: "Solitary" },
            { _tag: "ShapePool", shapes: [["#"], ["##"], ["###"]] },
        ],
        clues: [0, 1, 2].map((x) => ({ _tag: "Palisade", cell: [x, 0], pattern: "triple" })),
    });
    const ctx = propagateState(p, p.initial.slice());
    assert.ok(ctx?.candidates?.length);
    assert.ok(ctx.candidates.every((c) => c.cells.length === 2));
});

test("match with distinct adjacent shapes or sizes permits one region per island", () => {
    for (const _tag of ["Mixing", "Differentiation", "Mismatch"]) {
        const p = decodePuzzle({
            ...base,
            rules: [match, { _tag }],
            board: { width: 5, height: 1, mask: ["##.##"] },
        });
        const state = p.initial.slice();
        assert.equal(propagate(p, state), _tag !== "Mismatch");
        if (_tag !== "Mismatch") assert.ok(state.every((e) => e === Joined));
        assert.equal(propagate(p, p.initial.slice().fill(Separated)), false);
    }
});

test("14x12 solitary fences infer the common hexomino without an explicit shape pool", () => {
    const input = toJSON(
        fromJSON(JSON.parse(readFileSync("fixtures/match-solitary.json", "utf8"))),
    );
    assert.ok(!input.rules.some((rule) => rule._tag === "ShapePool"));
    const p = decodePuzzle(input);
    const pool = p.constraints.find((c) => c.placements)?.placements;
    assert.ok(pool?.length);
    assert.equal(new Set(pool.map((c) => c.key)).size, 35);
    const state = p.initial.slice();
    const ctx = propagateState(p, state);
    assert.equal(ctx?.candidates?.length, 18);
    assert.equal(new Set(ctx?.candidates?.map((c) => c.key)).size, 1);
    const labels = validate(p, state);
    assert.ok(labels);
    assert.deepEqual(solve(p), { status: "unique", labels });

    // The original corner one cell farther left cannot be satisfied.
    const original = decodePuzzle({
        ...input,
        rules: [...input.rules].reverse(),
        clues: input.clues.map((c) =>
            "pattern" in c && c.pattern === "corner" ? { ...c, cell: [9, 4] } : c,
        ),
    });
    assert.equal(propagate(original, original.initial.slice()), false);
});

test("inferred pools preserve all tilings and respect explicit pools", () => {
    const size = { _tag: "RegionSize", size: 3 };
    const expected = [...solutions(decodePuzzle(base))].filter(
        (labels) => Math.max(...labels) === 2,
    );
    // On 3x2, equal halves must both be straight or both bent.
    const halves = expected.filter((labels) => labels.filter((i) => i === 1).length === 3);
    for (const input of [
        { ...base, rules: [match, size] },
        { ...base, rules: [{ _tag: "RegionRange", min: 3, max: 3 }, match] },
        { ...base, clues: [area(0, 3)] },
    ]) {
        const p = decodePuzzle(input);
        assert.ok(p.constraints.some((c) => c.placements));
        assert.deepEqual([...solutions(p)].sort(), halves.sort());
    }
    const line = { _tag: "ShapePool", shapes: [["###"]] };
    assert.deepEqual(
        [...solutions(decodePuzzle({ ...base, rules: [match, size, line] }))],
        [[1, 1, 1, 2, 2, 2]],
    );
});

test("an oversized inferred pool is discarded entirely", () => {
    const p = decodePuzzle({
        ...base,
        board: { width: 30, height: 30 },
        rules: [match, { _tag: "RegionSize", size: 5 }],
    });
    assert.ok(!p.constraints.some((c) => c.placements));
    assert.ok(propagate(p, p.initial.slice()));
});

test("Match and Palisade determine eight congruent regions before branching", () => {
    const input = JSON.parse(readFileSync("fixtures/match-palisade.json", "utf8"));
    for (const rules of [[match], [match, { _tag: "RegionSize", size: 9 }]]) {
        const p = decodePuzzle({ ...input, rules });
        const state = p.initial.slice();
        const ctx = propagateState(p, state);
        assert.equal(ctx?.candidates?.length, 8);
        assert.ok(ctx.candidates.every((c) => c.cells.length === 9));
        const labels = validate(p, state);
        assert.ok(labels);
        assert.deepEqual(solve(p), { status: "unique", labels });
    }
});

test("growing a joined seed preserves every tiling across areas and islands", () => {
    for (const mask of [
        ["####", "####", "####"],
        ["###.", "####", ".###"],
        ["##.##", "##.##"],
    ]) {
        const board = { width: mask[0]!.length, height: mask.length, mask };
        const input = { ...base, board };
        const plain = decodePuzzle(input);
        const all = [...solutions(plain)];
        for (const { a, b } of plain.edges) {
            const givens = [
                {
                    cell: [a % board.width, Math.floor(a / board.width)],
                    direction: b === a + 1 ? "Right" : "Down",
                    state: "Joined",
                },
            ];
            const p = decodePuzzle({ ...input, givens });
            assert.ok(p.constraints.some((c) => c.placements));
            assert.deepEqual(
                [...solutions(p)].sort(),
                all.filter((labels) => labels[a] === labels[b]).sort(),
            );
        }
    }
});

test("a partial search for copies cannot restrict the remaining areas", () => {
    const p = decodePuzzle({
        ...base,
        board: { width: 8, height: 8 },
        givens: [{ cell: [0, 0], direction: "Right", state: "Joined" }],
    });
    assert.ok(!p.constraints.some((c) => c.placements));
    assert.ok(propagate(p, p.initial.slice().fill(Joined)));
});

test("closing a region during search rules out islands that cannot fit a copy", () => {
    const p = decodePuzzle({
        ...base,
        board: { width: 9, height: 2, mask: ["##.######", "#........"] },
    });
    assert.ok(!p.constraints.some((c) => c.placements));
    const state = p.initial.slice();
    for (const [i, { a }] of p.edges.entries()) if (a === 0) state[i] = Joined;
    assert.equal(propagate(p, state), false);
});

test("0970 rules out five large copies and has one tiling by 23 pentominoes", () => {
    const p = decodePuzzle({
        ...base,
        board: {
            width: 16,
            height: 13,
            mask: [
                "........#.......",
                ".....#.##.##....",
                ".....##.#####.#.",
                "....############",
                "...###########..",
                "...############.",
                "..#############.",
                "############.#..",
                ".############...",
                ".#.#########....",
                "..########......",
                "..#..######.....",
                ".....#..##......",
            ],
        },
        rules: [{ _tag: "LoopPattern" }, match],
        givens: [{ cell: [7, 7], direction: "Right", state: "Separated" }],
    });
    const pool = p.constraints.find((c) => c.placements)?.placements;
    assert.ok(pool?.length);
    assert.ok(pool.every((p) => p.cells.length === 5));
    const result = solve(p);
    assert.equal(result.status, "unique");
    assert.equal(Math.max(...result.labels), 23);
});
