import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { test } from "node:test";

import {
    addShape,
    appendAreaDigit,
    canCycleTool,
    cycleToolVariant,
    fromJSON,
    moveActiveCell,
    resize,
    stepAreaValue,
    toJSON,
} from "../src/editor/model.ts";
import { createEditorStore } from "../src/editor/store.ts";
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

    assert.deepEqual(cycleToolVariant("red", "corner", 1), { tool: "blue", pattern: "corner" });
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

test("area brush helpers clamp values, compose multi-digit input and skip holes", () => {
    assert.equal(stepAreaValue(1, 30, -1), 1);
    assert.equal(stepAreaValue(3, 30, 1), 4);
    assert.equal(stepAreaValue(30, 30, 1), 30);

    assert.equal(appendAreaDigit("", "0"), null);
    assert.deepEqual(appendAreaDigit("", "1"), { digits: "1", value: 1 });
    assert.deepEqual(appendAreaDigit("1", "8"), { digits: "18", value: 18 });
    assert.deepEqual(appendAreaDigit("1", "0"), { digits: "10", value: 10 });
    assert.deepEqual(appendAreaDigit("500", "7"), { digits: "7", value: 7 });
    assert.equal(appendAreaDigit("500", "0"), null);

    const rows = ["#.#", "###"];
    assert.equal(moveActiveCell(rows, "0,0", 1, 0), "2,0");
    assert.equal(moveActiveCell(rows, "2,0", 1, 0), null);
    assert.equal(moveActiveCell(rows, "0,0", 0, 1), "0,1");
});

test("editor store manages tools, mutations, history and settings drawer cleanly", () => {
    const store = createEditorStore(
        fromJSON({
            version: 1,
            board: { width: 3, height: 2 },
            rules: [],
            clues: [],
            givens: [],
        }),
    );

    assert.equal(store.get().context.settingsOpen, false);
    store.trigger.toggleSettings();
    assert.equal(store.get().context.settingsOpen, true);

    store.trigger.toggleCell({ x: 0, y: 0, on: false, pushHistory: true });
    assert.equal(store.get().context.draft.rows[0], ".##");
    assert.equal(store.get().context.past.length, 1);

    store.trigger.undo();
    assert.equal(store.get().context.draft.rows[0], "###");
    assert.equal(store.get().context.future.length, 1);

    store.trigger.redo();
    assert.equal(store.get().context.draft.rows[0], ".##");

    store.trigger.selectTool({ tool: "area" });
    store.trigger.applyCellSymbol({ location: "1,0", erase: false, pushHistory: true });
    assert.equal(store.get().context.draft.areas["1,0"], 3);
    assert.equal(store.get().context.selectedArea, "1,0");

    store.trigger.typeAreaDigit({ digit: "1", now: 100 });
    store.trigger.typeAreaDigit({ digit: "2", now: 200 });
    assert.equal(store.get().context.draft.areas["1,0"], 12);
    assert.equal(store.get().context.areaValue, 12);

    store.trigger.cycleVariant({ delta: -1 });
    assert.equal(store.get().context.areaValue, 5);

    store.trigger.toggleRule({ rule: "mismatch" });
    store.trigger.setRectangle({ rectangle: "Rectangle" });
    store.trigger.setLimit({ limit: { _tag: "RegionSize", size: 3 } });
    assert.equal(store.get().context.draft.mismatch, true);

    store.trigger.clearGlobalRules();
    assert.equal(store.get().context.draft.mismatch, false);
    assert.equal(store.get().context.draft.rectangle, null);
    assert.equal(store.get().context.draft.limit, null);

    store.trigger.undo();
    assert.equal(store.get().context.draft.mismatch, true);
    assert.equal(store.get().context.draft.rectangle, "Rectangle");
});
