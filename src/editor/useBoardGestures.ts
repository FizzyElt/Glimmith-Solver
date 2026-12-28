import { useEffect, useRef, useState } from "react";

import { isEditingText } from "./events.ts";
import { hasVertex, id, isMark } from "./model.ts";
import { isRose } from "./roses.ts";
import { editorStore } from "./store.ts";

interface DragState {
    tower?: boolean;
    on: boolean;
    erase: boolean;
    seen: Set<string>;
    edgeAxis: "h" | "v" | null;
    edgeLine: number;
    shiftLock: boolean;
}

interface PanState {
    startClientX: number;
    startClientY: number;
    startPanX: number;
    startPanY: number;
    scaleX: number;
    scaleY: number;
}

export function useBoardGestures() {
    const [editing, edit] = useState<string | null>(null);
    const [hover, setHover] = useState("");
    const [spaceHeld, setSpaceHeld] = useState(false);
    const [isPanning, setIsPanning] = useState(false);
    const drag = useRef<DragState | null>(null);
    const pan = useRef<PanState | null>(null);

    useEffect(() => {
        const onKeyDown = (e: KeyboardEvent) => {
            if (e.code !== "Space" || e.repeat || document.querySelector("dialog[open]")) return;
            if (isEditingText(e.target) || e.target instanceof HTMLButtonElement) return;
            e.preventDefault();
            setSpaceHeld(true);
        };
        const onKeyUp = (e: KeyboardEvent) => {
            if (e.code === "Space") setSpaceHeld(false);
        };
        const onBlur = () => {
            setSpaceHeld(false);
            setIsPanning(false);
            pan.current = null;
        };
        window.addEventListener("keydown", onKeyDown);
        window.addEventListener("keyup", onKeyUp);
        window.addEventListener("blur", onBlur);
        return () => {
            window.removeEventListener("keydown", onKeyDown);
            window.removeEventListener("keyup", onKeyUp);
            window.removeEventListener("blur", onBlur);
        };
    }, []);

    function point(event: React.PointerEvent<SVGSVGElement>, start: boolean) {
        if (!event.isPrimary) return;
        const { view, answer, draft, tool, towerCount, pattern, differenceValue, lastPiece } =
            editorStore.get().context;

        if (start && (event.button === 1 || (spaceHeld && event.button === 0))) {
            const matrix = event.currentTarget.getScreenCTM();
            if (!matrix) return;
            event.preventDefault();
            event.currentTarget.setPointerCapture(event.pointerId);
            pan.current = {
                startClientX: event.clientX,
                startClientY: event.clientY,
                startPanX: view.panX,
                startPanY: view.panY,
                scaleX: 1 / matrix.a,
                scaleY: 1 / matrix.d,
            };
            setIsPanning(true);
            return;
        }
        if (pan.current) {
            const dx = (event.clientX - pan.current.startClientX) * pan.current.scaleX;
            const dy = (event.clientY - pan.current.startClientY) * pan.current.scaleY;
            editorStore.trigger.setView({
                view: {
                    zoom: view.zoom,
                    panX: pan.current.startPanX + dx,
                    panY: pan.current.startPanY + dy,
                },
            });
            return;
        }

        if (answer?.labels) return;
        const { rows } = draft;
        const active = (x: number, y: number) => rows[y]?.[x] === "#";
        const matrix = event.currentTarget.getScreenCTM();
        if (!matrix) return;
        const p = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse());
        const u = p.x / 80,
            v = p.y / 80,
            x = Math.floor(u),
            y = Math.floor(v);

        const tx = Math.round(u),
            ty = Math.round(v),
            vertex = tx + "," + ty;
        const nearTower = Math.hypot(u - tx, v - ty) < 0.24 && draft.towers[vertex] !== undefined;
        if (
            tool === "watchtower" ||
            drag.current?.tower ||
            (nearTower && (tool === "erase" || event.button === 2 || drag.current?.erase))
        ) {
            editorStore.trigger.setHoveredCell({ location: null });
            if (start) {
                event.currentTarget.setPointerCapture(event.pointerId);
                drag.current = {
                    tower: true,
                    on: true,
                    erase:
                        tool === "erase" ||
                        event.button === 2 ||
                        draft.towers[vertex] === towerCount,
                    seen: new Set(),
                    edgeAxis: null,
                    edgeLine: 0,
                    shiftLock: false,
                };
            }
            if (Math.hypot(u - tx, v - ty) > 0.4 || !hasVertex(rows, tx, ty)) {
                setHover("");
                return;
            }
            const key = "tower:" + vertex;
            setHover(key);
            const stroke = drag.current;
            if (stroke && !stroke.seen.has(key)) {
                editorStore.trigger.applyTower({
                    key: vertex,
                    erase: stroke.erase,
                    pushHistory: !stroke.seen.size,
                });
                stroke.seen.add(key);
            }
            return;
        }

        if (x < 0 || y < 0 || x >= rows[0]!.length || y >= rows.length) {
            setHover("");
            editorStore.trigger.setHoveredCell({ location: null });
            if (start) {
                event.currentTarget.setPointerCapture(event.pointerId);
                drag.current = {
                    on: true,
                    erase: event.button === 2 || tool === "erase",
                    seen: new Set(),
                    edgeAxis: null,
                    edgeLine: 0,
                    shiftLock: event.shiftKey,
                };
            }
            return;
        }

        const location = `${x},${y}`;
        editorStore.trigger.setHoveredCell({ location: active(x, y) ? location : null });

        const rose = isRose(tool);
        const center = Math.max(Math.abs(u - x - 0.5), Math.abs(v - y - 0.5)) < 0.31;
        const rightClick = event.button === 2;
        const fx = Math.abs(u - tx);
        const fy = Math.abs(v - ty);
        let down = fx > fy;

        let a = down ? x : tx - 1;
        let b = down ? ty - 1 : y;
        if (start) {
            event.currentTarget.setPointerCapture(event.pointerId);
            let erase = rightClick || tool === "erase";
            if (!erase && event.button === 0) {
                if (rose && active(x, y) && draft.roses[location] === tool) {
                    erase = true;
                } else if (
                    tool === "palisade" &&
                    active(x, y) &&
                    draft.fences[location] === pattern
                ) {
                    erase = true;
                } else if (isMark(tool) || tool === "difference") {
                    if (
                        draft.marks[id(a, b, down)] ===
                        (tool === "difference" ? differenceValue : tool)
                    )
                        erase = true;
                }
            }
            const isEdgeStart = !erase && (isMark(tool) || tool === "difference");
            drag.current = {
                on: !active(x, y),
                erase,
                seen: new Set(),
                edgeAxis: isEdgeStart ? (down ? "h" : "v") : null,
                edgeLine: isEdgeStart ? (down ? ty : tx) : 0,
                shiftLock: event.shiftKey,
            };
        }

        const stroke = drag.current;
        const cell = tool === "cell" && !stroke?.erase;
        const symbol =
            stroke?.erase || tool === "erase"
                ? center
                : rose ||
                  tool === "compass" ||
                  tool === "area" ||
                  tool === "piece" ||
                  tool === "palisade";
        if (symbol && !active(x, y)) {
            setHover("");
            return;
        }

        // Vertex deadzone & soft rail / Shift axis lock while dragging edges
        if (stroke && !start && !cell && !symbol) {
            const nearVertex = fx < 0.2 && fy < 0.2;
            if (stroke.edgeAxis) {
                const lockedDown = stroke.edgeAxis === "h";
                const dist = lockedDown
                    ? Math.abs(v - stroke.edgeLine)
                    : Math.abs(u - stroke.edgeLine);
                if (stroke.shiftLock || event.shiftKey || (nearVertex && dist < 0.42)) {
                    down = lockedDown;
                    a = down ? x : stroke.edgeLine - 1;
                    b = down ? stroke.edgeLine - 1 : y;
                } else if (dist >= 0.42) {
                    stroke.edgeAxis = down ? "h" : "v";
                    stroke.edgeLine = down ? ty : tx;
                }
            } else if (nearVertex) {
                return;
            }
        }

        if (!cell && !symbol && (!active(a, b) || !active(a + Number(!down), b + Number(down)))) {
            setHover("");
            return;
        }
        const key = cell || symbol ? x + ":" + y : id(a, b, down);
        setHover(key);
        if (!stroke || stroke.seen.has(key)) return;
        const first = !stroke.seen.size;
        stroke.seen.add(key);
        if (symbol) {
            if (tool === "piece" && !stroke.erase) {
                if (start) {
                    drag.current = null;
                    if (event.shiftKey && lastPiece) {
                        editorStore.trigger.setPiece({ location, shape: lastPiece });
                    } else {
                        edit(location);
                    }
                }
                return;
            }
            editorStore.trigger.applyCellSymbol({
                location,
                erase: stroke.erase,
                pushHistory: first,
            });
        } else if (cell) {
            editorStore.trigger.toggleCell({ x, y, on: stroke.on, pushHistory: first });
        } else {
            editorStore.trigger.applyEdgeMark({ key, erase: stroke.erase, pushHistory: first });
        }
    }

    const endGesture = () => {
        drag.current = null;
        if (pan.current) {
            pan.current = null;
            setIsPanning(false);
        }
    };

    return {
        editing,
        edit,
        hover,
        spaceHeld,
        isPanning,
        erasingStroke: Boolean(drag.current?.erase),
        handlers: {
            onPointerDown: (e: React.PointerEvent<SVGSVGElement>) => point(e, true),
            onPointerMove: (e: React.PointerEvent<SVGSVGElement>) => point(e, false),
            onPointerLeave: () => {
                setHover("");
                editorStore.trigger.setHoveredCell({ location: null });
            },
            onLostPointerCapture: endGesture,
            onPointerUp: endGesture,
        },
    };
}
