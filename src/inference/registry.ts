import { defineInference } from "./engine.ts";

export const inferences = [
    defineInference("symbol-count", ["OneSymbolPerRegion", "SymbolCount"], (f, add) => {
        add("RegionCount", f.SymbolCount);
    }),
    defineInference("possible-count", ["ActiveCells", "RegionCount"], (f, add) => {
        if (f.RegionCount < 1 || f.RegionCount > f.ActiveCells) add("Contradiction", true);
    }),
    defineInference("same-shape-area", ["UniformShape"], (_, add) => add("UniformArea", true)),
    defineInference("common-piece", ["UniformShape", "RegionHints"], (f, add) => {
        for (const hint of f.RegionHints) if (hint.key !== undefined) add("FixedShape", hint.key);
    }),
    defineInference("common-area", ["UniformArea", "RegionHints"], (f, add) => {
        for (const hint of f.RegionHints) add("FixedArea", hint.size);
    }),
    defineInference("area-from-count", ["UniformArea", "ActiveCells", "RegionCount"], (f, add) => {
        if (!f.RegionCount || f.ActiveCells % f.RegionCount) add("Contradiction", true);
        else add("FixedArea", f.ActiveCells / f.RegionCount);
    }),
    defineInference("count-from-area", ["ActiveCells", "FixedArea"], (f, add) => {
        add("UniformArea", true);
        if (!f.FixedArea || f.ActiveCells % f.FixedArea) add("Contradiction", true);
        else add("RegionCount", f.ActiveCells / f.FixedArea);
    }),
    defineInference("unique-common-shape", ["UniformShape", "DistinctShapes"], (_, add) => {
        add("RegionCount", 1);
    }),
    defineInference("distinct-neighbors", ["DistinctShapes"], (_, add) =>
        add("AdjacentDifferentShape", true),
    ),
    defineInference("different-area-shape", ["AdjacentDifferentArea"], (_, add) =>
        add("AdjacentDifferentShape", true),
    ),
    defineInference(
        "same-pair-conflict",
        ["HasSameShapePair", "AdjacentDifferentShape"],
        (_, add) => add("Contradiction", true),
    ),
    defineInference("inequality-conflict", ["HasInequality", "UniformArea"], (_, add) =>
        add("Contradiction", true),
    ),
    defineInference(
        "different-pair-conflict",
        ["HasDifferentShapePair", "UniformShape"],
        (_, add) => add("Contradiction", true),
    ),
    defineInference("no-shape-boundary", ["UniformShape", "AdjacentDifferentShape"], (_, add) =>
        add("JoinAllEdges", true),
    ),
    defineInference("no-area-boundary", ["UniformArea", "AdjacentDifferentArea"], (_, add) =>
        add("JoinAllEdges", true),
    ),
];
