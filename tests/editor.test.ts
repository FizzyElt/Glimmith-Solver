import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { test } from "node:test";

import {
    addShape,
    canCycleTool,
    cycleToolVariant,
    fromJSON,
    resize,
    toJSON,
} from "../src/editor/model.ts";
import { decodePuzzle } from "../src/puzzle.ts";
import { solutions } from "../src/solver.ts";

test("editor round trips the complete solution sets of bundled fixtures", () => {
    for (const name of readdirSync("fixtures").filter((n) => n.endsWith(".json"))) {
        const raw = JSON.parse(readFileSync("fixtures/" + name, "utf8"));
        const draft = fromJSON(raw);
        const output = toJSON(draft);
        assert.deepEqual(fromJSON(output), draft);
        assert.deepEqual([...solutions(decodePuzzle(output))], [...solutions(decodePuzzle(raw))]);
    }
});

test("edge coordinates survive resize, holes clear adjacent edges", () => {
    const d = fromJSON({
        version: 1,
        board: { width: 3, height: 2 },
        rules: [],
        clues: [{ _tag: "Twins", cell: [1, 0], direction: "Left" }],
        givens: [{ cell: [2, 1], direction: "Up", state: "Joined" }],
    });
    assert.deepEqual(d.marks, { "0,0,0": "Twins", "2,0,1": "Joined" });
    const wide = resize(d, 4, 3);
    assert.deepEqual(wide.marks, d.marks);
    assert.deepEqual(resize(wide, 4, 3, { x: 0, y: 0, on: false }).marks, { "2,0,1": "Joined" });
    assert.deepEqual(resize(d, 2, 1).marks, { "0,0,0": "Twins" });
});

test("shape drawing trims padding and rejects empty, disconnected and equivalent shapes", () => {
    const pool = addShape([], ["....", ".#..", ".###"]);
    assert.deepEqual(pool, [["#..", "###"]]);
    for (const rows of [[".."], ["#.#"], ["..#", "###"], ["##", "#.", "#."]])
        assert.throws(() => addShape(pool, rows));
});

test("tool variant cycling wraps across boundary symbols, rose windows and palisade patterns", () => {
    assert.equal(canCycleTool("Twins"), true);
    assert.equal(canCycleTool("AntiTwins"), true);
    assert.equal(canCycleTool("red"), true);
    assert.equal(canCycleTool("palisade"), true);
    for (const tool of ["cell", "Separated", "Joined", "area", "piece", "erase"] as const) {
        assert.equal(canCycleTool(tool), false);
        assert.equal(cycleToolVariant(tool, "corner", 1), null);
    }

    assert.deepEqual(cycleToolVariant("Twins", "corner", 1), {
        tool: "AntiTwins",
        pattern: "corner",
    });
    assert.deepEqual(cycleToolVariant("AntiTwins", "corner", -1), {
        tool: "Twins",
        pattern: "corner",
    });

    assert.deepEqual(cycleToolVariant("red", "corner", 1), { tool: "green", pattern: "corner" });
    assert.deepEqual(cycleToolVariant("red", "corner", -1), { tool: "purple", pattern: "corner" });
    assert.deepEqual(cycleToolVariant("purple", "corner", 1), { tool: "red", pattern: "corner" });

    assert.deepEqual(cycleToolVariant("palisade", "corner", 1), {
        tool: "palisade",
        pattern: "opposite",
    });
    assert.deepEqual(cycleToolVariant("palisade", "none", -1), {
        tool: "palisade",
        pattern: "full",
    });
    assert.deepEqual(cycleToolVariant("palisade", "full", 1), {
        tool: "palisade",
        pattern: "none",
    });
});
