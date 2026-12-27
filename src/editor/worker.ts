import { decodePuzzle } from "../puzzle.ts";
import { solve } from "../solver.ts";

self.onmessage = ({ data }) => {
    try {
        self.postMessage(solve(decodePuzzle(data)));
    } catch (e) {
        self.postMessage({ error: String(e) });
    }
};
