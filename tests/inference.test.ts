import { Schema } from "effect";
import assert from "node:assert/strict";
import { test } from "node:test";

import { definePlugin, positive } from "../src/engine/plugin.ts";
import { defineInference, inferFacts } from "../src/inference/engine.ts";
import { FactStore } from "../src/inference/facts.ts";
import { inferences } from "../src/inference/registry.ts";
import { propagate } from "../src/propagate.ts";
import { createDecoder, decodePuzzle } from "../src/puzzle.ts";
import { plugins } from "../src/rules/registry.ts";
import { solutions, solve } from "../src/solver.ts";

const base = { version: 1, board: { width: 3, height: 2 }, rules: [], clues: [], givens: [] };
const match = { _tag: "Match" };
const solitary = { _tag: "Solitary" };
const rose = { _tag: "RoseWindow", symbols: [0, 1].map((y) => ({ cell: [2, y], kind: "red" })) };
const clues = [0, 1].map((y) => ({ _tag: "Area", cell: [0, y], size: 3 }));

test("dependencies fire once even in reverse order with cyclic implications", () => {
    const store = new FactStore();
    store.add("UniformShape", true);
    store.add("ActiveCells", 6);
    store.add("RegionCount", 2);
    let runs = 0;
    const check = defineInference("check", ["FixedArea"], (f, add) => {
        runs++;
        assert.equal(f.FixedArea, 3);
        add("UniformShape", true);
    });
    const facts = inferFacts(store, [check, ...inferences.toReversed()]);
    assert.equal(runs, 1);
    assert.ok(Object.isFrozen(facts));
    assert.equal(facts.Contradiction, undefined);
});

test("independent count producers feed Match before placement generation", () => {
    const count = definePlugin(
        "Count",
        "rules",
        Schema.Struct({ _tag: Schema.Literal("Count"), n: positive }),
        ({ n }, compiler) => {
            compiler.addFact("RegionCount", n);
            return { validate: ({ regions }) => regions.length === n };
        },
    );
    const decode = createDecoder([...plugins, count], inferences.toReversed());
    for (const rule of [rose, { _tag: "Count", n: 2 }]) {
        for (const rules of [
            [match, rule],
            [rule, match],
        ]) {
            const p = decode({ ...base, rules });
            assert.equal(p.facts.RegionCount, 2);
            assert.equal(p.facts.FixedArea, 3);
            const pool = p.constraints.find((c) => c.placements)?.placements;
            assert.ok(pool?.length && pool.every((p) => p.cells.length === 3));
            assert.notEqual(solve(p).status, "unsatisfiable");
        }
    }
    assert.equal(decodePuzzle(base).facts.FixedArea, undefined);
});

test("contradictions reject a puzzle without generating an inferred pool", () => {
    for (const input of [
        { ...base, rules: [match, solitary] },
        { ...base, rules: [match, solitary], clues: clues.slice(0, 1) },
        { ...base, rules: [match, { _tag: "RegionSize", size: 4 }] },
        {
            ...base,
            rules: [{ _tag: "Mismatch" }],
            clues: [{ _tag: "Twins", cell: [0, 0], direction: "Right" }],
        },
        {
            ...base,
            rules: [match],
            clues: [
                { _tag: "Piece", cell: [0, 0], shape: ["###"] },
                { _tag: "Piece", cell: [0, 1], shape: ["##", "#."] },
            ],
        },
    ]) {
        const p = decodePuzzle(input);
        assert.equal(p.facts.Contradiction, true);
        assert.ok(!p.constraints.some((c) => c.placements));
        assert.equal(propagate(p, p.initial.slice()), false);
        assert.equal(solve(p).status, "unsatisfiable");
    }
});

test("static deductions preserve complete 3x2 solution sets across rule combinations", () => {
    const plain = createDecoder(plugins, []);
    for (const extra of [
        [],
        [match],
        [{ _tag: "RegionSize", size: 3 }],
        [match, solitary],
        [match, rose],
    ]) {
        for (const _tag of ["Mixing", "Differentiation", "Mismatch", "Rectangle"]) {
            for (const hints of [[], clues, [clues[0], { ...clues[1], size: 2 }]]) {
                const input = { ...base, rules: [...extra, { _tag }], clues: hints };
                const expected = [...solutions(plain(input))].sort();
                for (const rules of [input.rules, input.rules.toReversed()]) {
                    assert.deepEqual(
                        [...solutions(decodePuzzle({ ...input, rules }))].sort(),
                        expected,
                    );
                }
            }
        }
    }
});
