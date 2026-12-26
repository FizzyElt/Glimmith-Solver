import type { Puzzle } from "./engine/model.ts";

import { Joined, Separated, Unknown } from "./engine/model.ts";
import { shapeKey } from "./shapes.ts";

// Flood-fill independently of the search engine. Labels start at 1 in reading order.
export function validate(p: Puzzle, state: Uint8Array): number[] | undefined {
    if (state.length !== p.edges.length) return;
    const links = Array.from({ length: p.width * p.height }, (): number[] => []);
    for (const [i, { a, b }] of p.edges.entries()) {
        if (p.initial[i] !== Unknown && state[i] !== p.initial[i]) return;
        if (state[i] === Joined) {
            links[a]!.push(b);
            links[b]!.push(a);
        } else if (state[i] !== Separated) return;
    }
    const labels = new Array<number>(links.length).fill(0);
    const regions: number[][] = [];
    let id = 0;
    for (let cell = 0; cell < links.length; cell++) {
        if (!p.active[cell] || labels[cell]) continue;
        labels[cell] = ++id;
        const queue = [cell];
        for (const current of queue) {
            for (const next of links[current]!) {
                if (labels[next]) continue;
                labels[next] = id;
                queue.push(next);
            }
        }

        regions.push(queue);
    }
    const keys: string[] = [];
    function shapeOf(cell: number) {
        const index = labels[cell]! - 1;
        return (keys[index] ??= shapeKey(regions[index]!, p.width));
    }
    const solution = { board: p, state, labels, regions, shapeOf };
    if (p.constraints.every((c) => c.validate(solution))) return labels;
}
