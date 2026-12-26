import type { Branch } from "../engine/branches.ts";
import type { Placement } from "../shapes.ts";

import { Joined, Separated } from "../engine/model.ts";

export function placementBranch(p: Placement): Branch {
    return {
        assignments: [
            ...p.inside.map((edge) => ({ edge, value: Joined }) as const),
            ...p.boundary.map((edge) => ({ edge, value: Separated }) as const),
        ],
    };
}
