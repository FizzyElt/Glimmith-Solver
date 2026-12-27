import { Schema } from "effect";

import { definePlugin } from "../engine/plugin.ts";
import { compilePool, regionKey } from "../shapes.ts";
import { placementCover } from "./placement-cover.ts";

export const shapePool = definePlugin(
    "ShapePool",
    "rules",
    Schema.Struct({
        _tag: Schema.Literal("ShapePool"),
        shapes: Schema.Array(Schema.Array(Schema.String)),
    }),
    ({ shapes }, { board: p }) => {
        const pool = compilePool(shapes, p.width, p.height, p.active, p.edges);
        return {
            ...placementCover(p, pool.placements),
            validate: ({ regions }) =>
                regions.every((region) => pool.keys.has(regionKey(region, p.width))),
        };
    },
);
