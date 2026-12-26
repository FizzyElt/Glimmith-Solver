import { area } from "./area.ts";
import { mismatch } from "./mismatch.ts";
import { palisade } from "./palisade.ts";
import { piece } from "./piece.ts";
import { regionSize } from "./region-size.ts";
import { roseWindow } from "./rose-window.ts";
import { twins, antiTwins } from "./shape-pair.ts";
import { shapePool } from "./shape-pool.ts";

export const plugins = [
    area,
    palisade,
    mismatch,
    piece,
    regionSize,
    shapePool,
    roseWindow,
    twins,
    antiTwins,
];
