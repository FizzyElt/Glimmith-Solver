import { regionSize } from "./region-size.ts";
import { twins, antiTwins } from "./shape-pair.ts";
import { shapePool } from "./shape-pool.ts";

export const plugins = [regionSize, shapePool, twins, antiTwins];
