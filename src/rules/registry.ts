import { area } from "./area.ts";
import { differentiation } from "./differentiation.ts";
import { match } from "./match.ts";
import { mismatch } from "./mismatch.ts";
import { mixing } from "./mixing.ts";
import { palisade } from "./palisade.ts";
import { piece } from "./piece.ts";
import { rectangle, nonRectangle } from "./rectangle.ts";
import { regionSize, regionRange } from "./region-size.ts";
import { roseWindow } from "./rose-window.ts";
import { twins, antiTwins } from "./shape-pair.ts";
import { shapePool } from "./shape-pool.ts";
import { solitary } from "./solitary.ts";

export const plugins = [
    area,
    differentiation,
    solitary,
    palisade,
    match,
    mismatch,
    mixing,
    piece,
    rectangle,
    nonRectangle,
    regionSize,
    regionRange,
    shapePool,
    roseWindow,
    twins,
    antiTwins,
];
