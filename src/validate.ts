import type { Puzzle } from "./puzzle.ts";

import { Joined, Separated, Unknown } from "./puzzle.ts";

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
    let id = 0;
    for (let cell = 0; cell < links.length; cell++) {
        if (labels[cell]) continue;
        labels[cell] = ++id;
        const queue = [cell];
        for (const current of queue) {
            for (const next of links[current]!) {
                if (labels[next]) continue;
                labels[next] = id;
                queue.push(next);
            }
        }
        if (p.size !== undefined && queue.length !== p.size) return;
    }
    if (p.edges.some(({ a, b }, i) => state[i] === Separated && labels[a] === labels[b])) return;
    return labels;
}
