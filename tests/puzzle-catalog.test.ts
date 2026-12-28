import assert from "node:assert/strict";
import { test } from "node:test";

import {
    findExactIdMatches,
    findExactPublicIdMatches,
    formatEntryLabel,
    parsePuzzleCatalog,
    searchPuzzleCatalog,
    toSolverPath,
} from "../src/puzzle-catalog.ts";

const sampleMap = {
    entries: [
        {
            publicId: "47562",
            internalId: "1396",
            zone: "Zone3",
            category: "1-tatami",
            path: "AGeri/Puzzles/Zone3/1-tatami/1396.puz",
        },
        {
            publicId: "12345",
            internalId: "1011a",
            zone: "Zone2",
            category: "2-palisade",
            path: "AGeri/Puzzles/Zone2/2-palisade/1011a.puz",
        },
        {
            publicId: "12345",
            internalId: "1011b",
            zone: "Zone2",
            category: "2-palisade",
            path: "AGeri/Puzzles/Zone2/2-palisade/1011b.puz",
        },
        {
            publicId: "47599",
            internalId: "0008",
            zone: "Zone1",
            category: "1-single-shape",
            path: "AGeri/Puzzles/Zone1/1-single-shape/0008.puz",
        },
    ],
};

test("parses Glimmith id map entries and converts solver paths", () => {
    assert.equal(
        toSolverPath("AGeri/Puzzles/Zone3/1-tatami/1396.puz"),
        "Zone3/1-tatami/1396.json",
    );
    const entries = parsePuzzleCatalog(sampleMap);
    assert.equal(entries.length, 4);
    assert.equal(entries[0]?.solverPath, "Zone3/1-tatami/1396.json");
    assert.equal(formatEntryLabel(entries[0]!), "#47562 (Zone3 / 1-tatami / 1396)");
    assert.deepEqual(parsePuzzleCatalog(null), []);
});

test("finds exact matches by public ID, including duplicates, and falls back to internal ID", () => {
    const entries = parsePuzzleCatalog(sampleMap);

    const unique = findExactPublicIdMatches(entries, "#47562");
    assert.equal(unique.length, 1);
    assert.equal(unique[0]?.internalId, "1396");

    const dupes = findExactPublicIdMatches(entries, "12345");
    assert.equal(dupes.length, 2);
    assert.deepEqual(
        dupes.map((d) => d.internalId),
        ["1011a", "1011b"],
    );

    const byInternal = findExactIdMatches(entries, "1011A");
    assert.equal(byInternal.length, 1);
    assert.equal(byInternal[0]?.internalId, "1011a");
});

test("searches catalog with exact > prefix > substring ranking", () => {
    const entries = parsePuzzleCatalog(sampleMap);

    assert.deepEqual(
        searchPuzzleCatalog(entries, "475").map((e) => e.publicId),
        ["47562", "47599"],
    );
    assert.deepEqual(
        searchPuzzleCatalog(entries, "tatami").map((e) => e.publicId),
        ["47562"],
    );
    assert.deepEqual(
        searchPuzzleCatalog(entries, "1011b").map((e) => e.internalId),
        ["1011b"],
    );
});
