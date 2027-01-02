/**
 * A map with its pieces: the operational map or a tactical one. It decides nothing; it reports the hex that was tapped.
 * Positions are pixels of the module's pictures (src/rules/hex.ts), and one stage is scaled as a whole.
 */
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { center, distance, key } from "./rules/hex";
import maps from "./data/maps.json";
import type { Hex, MapId, Side } from "./rules/types";

export type Mark = { hex: Hex; kind: "move" | "far" | "attack" | "choice" | "area" };
export type Piece = {
  id: string;
  hex: Hex;
  kind: "force" | "company" | "officer";
  art: string;
  side: Side;
  title: string;
  /** What it must roll or less to pass a test now. */
  need?: number;
  tags?: string[];
  lit?: boolean;
  faded?: boolean;
};
export const SIZE: Record<"om" | "tm", { width: number; height: number }> = { om: { width: 3470, height: 2304 }, tm: { width: 2240, height: 2048 } };
const MIN = 0.18;
const MAX = 1.4;
const clamp = (v: number) => Math.min(MAX, Math.max(MIN, v));
const CORNERS = [[73.3, 0], [36.7, 55], [-36.7, 55], [-73.3, 0], [-36.7, -55], [36.7, -55]];
/** The hex lines of each map, every side once: the module's pictures have none, as VASSAL draws them on top. */
const GRID = (() => {
  const made = new Map<string, { lines: string; numbers: { x: number; y: number; text: string }[] }>();
  return (map: "om" | MapId) => {
    const had = made.get(map);
    if (had) return had;
    const sides = new Map<string, string>();
    const numbers: { x: number; y: number; text: string }[] = [];
    const columns = map === "om" ? maps.om.grid : maps.tm[map];
    columns.forEach((column, c) => [...column].forEach((_, row) => {
      const [x, y] = center(key(c, row));
      CORNERS.forEach(([a, b], i) => {
        const [d, e] = CORNERS[(i + 1) % 6];
        sides.set(`${Math.round((2 * x + a + d) / 8)},${Math.round((2 * y + b + e) / 8)}`, `M${(x + a).toFixed(1)},${y + b}L${(x + d).toFixed(1)},${y + e}`);
      });
      // The Battle Book names hexes of the operational map by these numbers: 1605 is Bloody Hill.
      if (map === "om" && c > 0 && row > 0) numbers.push({ x, y: y - 41, text: `${String(c - 1).padStart(2, "0")}${String(row - 1).padStart(2, "0")}` });
    }));
    const grid = { lines: [...sides.values()].join(""), numbers };
    made.set(map, grid);
    return grid;
  };
})();
const corners = (h: Hex): string => {
  const [x, y] = center(h);
  return CORNERS.map(([a, b]) => `${x + a},${y + b}`).join(" ");
};
function hexAt(x: number, y: number): Hex {
  const c = Math.round((x - 96) / 110);
  let best = key(0, 0), near = Infinity;
  for (const i of [c - 1, c, c + 1]) {
    const r = Math.round((y - (i % 2 ? 54 : 109)) / 110);
    const [hx, hy] = center(key(i, r));
    const d = (hx - x) ** 2 + (hy - y) ** 2;
    if (d < near) { near = d; best = key(i, r); }
  }
  return best;
}

type Props = { map: "om" | MapId; pieces: Piece[]; marks: Mark[]; selected: Hex | null; focus: Hex | null; onHex: (hex: Hex) => void };

export function Board({ map, pieces, marks, selected, focus, onHex }: Props) {
  const grid = GRID(map);
  const size = SIZE[map === "om" ? "om" : "tm"];
  const frame = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0.4);
  const now = useRef(scale);
  now.current = scale;
  /** The map point to keep under a screen point across a change of zoom. */
  const anchor = useRef<{ mx: number; my: number; cx: number; cy: number } | null>(null);
  const drag = useRef<{ x: number; y: number; left: number; top: number; moved: boolean } | null>(null);

  function zoomTo(next: number, cx?: number, cy?: number) {
    const f = frame.current;
    if (!f) return;
    const x = cx ?? f.clientWidth / 2, y = cy ?? f.clientHeight / 2, s = now.current;
    anchor.current = { mx: (f.scrollLeft + x) / s, my: (f.scrollTop + y) / s, cx: x, cy: y };
    setScale(clamp(next));
  }
  useLayoutEffect(() => {
    const f = frame.current, a = anchor.current;
    if (!f || !a) return;
    f.scrollLeft = a.mx * scale - a.cx;
    f.scrollTop = a.my * scale - a.cy;
    anchor.current = null;
  }, [scale]);

  function show(box: { left: number; right: number; top: number; bottom: number }) {
    const f = frame.current;
    if (!f) return;
    const next = clamp(Math.min(f.clientWidth / (box.right - box.left), f.clientHeight / (box.bottom - box.top)));
    anchor.current = { mx: (box.left + box.right) / 2, my: (box.top + box.bottom) / 2, cx: f.clientWidth / 2, cy: f.clientHeight / 2 };
    if (next !== now.current) return setScale(next);
    f.scrollLeft = anchor.current.mx * next - anchor.current.cx;
    f.scrollTop = anchor.current.my * next - anchor.current.cy;
    anchor.current = null;
  }
  const all = () => show({ left: 0, right: size.width, top: 0, bottom: size.height });
  useLayoutEffect(all, [map]);

  useEffect(() => {
    const f = frame.current;
    if (!f || !focus) return;
    const [x, y] = center(focus).map((v) => v * now.current);
    const edge = 90;
    const px = x - f.scrollLeft, py = y - f.scrollTop;
    if (px > edge && py > edge && px < f.clientWidth - edge && py < f.clientHeight - edge) return;
    f.scrollTo({ left: x - f.clientWidth / 2, top: y - f.clientHeight / 2, behavior: "smooth" });
  }, [focus]);

  // Two fingers, and a trackpad's pinch (which arrives as a wheel with ctrl). These listeners must not be passive.
  useEffect(() => {
    const f = frame.current!;
    let start: { spread: number; scale: number } | null = null;
    const spread = (t: TouchList) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
    const down = (e: TouchEvent) => { if (e.touches.length === 2) start = { spread: spread(e.touches), scale: now.current }; };
    const move = (e: TouchEvent) => {
      if (e.touches.length !== 2 || !start) return;
      e.preventDefault();
      const box = f.getBoundingClientRect();
      zoomTo((start.scale * spread(e.touches)) / start.spread, (e.touches[0].clientX + e.touches[1].clientX) / 2 - box.left, (e.touches[0].clientY + e.touches[1].clientY) / 2 - box.top);
    };
    const up = () => { start = null; };
    const wheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      const box = f.getBoundingClientRect();
      zoomTo(now.current * Math.exp(-e.deltaY / 300), e.clientX - box.left, e.clientY - box.top);
    };
    f.addEventListener("touchstart", down, { passive: true });
    f.addEventListener("touchmove", move, { passive: false });
    f.addEventListener("touchend", up);
    f.addEventListener("wheel", wheel, { passive: false });
    return () => {
      f.removeEventListener("touchstart", down);
      f.removeEventListener("touchmove", move);
      f.removeEventListener("touchend", up);
      f.removeEventListener("wheel", wheel);
    };
  }, []);

  const officers = new Map<Hex, number>();
  return (
    <div className="map">
      <div
        className="map-frame"
        ref={frame}
        onPointerDown={(e) => { drag.current = { x: e.clientX, y: e.clientY, left: frame.current!.scrollLeft, top: frame.current!.scrollTop, moved: false }; }}
        onPointerMove={(e) => {
          const d = drag.current;
          if (!d || e.pointerType !== "mouse" || e.buttons !== 1) return;
          if (!d.moved && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 6) return;
          d.moved = true;
          frame.current!.scrollLeft = d.left - (e.clientX - d.x);
          frame.current!.scrollTop = d.top - (e.clientY - d.y);
        }}
      >
        <div className="map-size" style={{ width: size.width * scale, height: size.height * scale }}>
          <div
            className="map-stage"
            data-map={map}
            style={{ ...size, transform: `scale(${scale})`, "--z": scale } as CSSProperties}
            onClick={(e) => {
              if (drag.current?.moved) return;
              const box = e.currentTarget.getBoundingClientRect();
              onHex(hexAt((e.clientX - box.left) / scale, (e.clientY - box.top) / scale));
            }}
          >
            <img className="map-image" src={`art/${map}.webp`} alt={map === "om" ? "Map of the country round Wilson's Creek" : "Tactical map"} {...size} draggable={false} />
            <svg className="overlay" viewBox={`0 0 ${size.width} ${size.height}`} {...size}>
              <path className="hex-grid" d={grid.lines} />
              {grid.numbers.map((n) => <text key={n.text} className="hex-number" x={n.x} y={n.y}>{n.text}</text>)}
              {marks.map((m) => <polygon key={m.kind + m.hex} className={`hex-mark ${m.kind}`} data-hex={m.hex} points={corners(m.hex)} />)}
              {selected && <polygon className="hex-mark selected" points={corners(selected)} />}
            </svg>
            {pieces.map((p) => {
              const [x, y] = center(p.hex);
              const n = officers.get(p.hex) ?? 0;
              if (p.kind === "officer") officers.set(p.hex, n + 1);
// An officer's seal sits on the corner of the company it is with, over the figure and clear of the number.
              const along = p.kind === "officer" && pieces.some((q) => q.kind === "company" && q.hex === p.hex);
              const shift = { left: x + (along ? (p.side === "usa" ? 34 : -34) : 0), top: y + (along ? -30 : 0) + (p.kind === "officer" ? n * 24 : 0) };
              return (
                <div key={p.id} className={`piece ${p.kind} ${p.side}${p.lit ? " lit" : ""}${p.faded ? " faded" : ""}`} data-id={p.id} data-hex={p.hex} title={p.title} style={shift}>
                  <img src={`art/${p.art}.webp`} alt={p.title} draggable={false} />
                  {p.need !== undefined && <b className={`need${p.need < 2 ? " low" : ""}`}>{p.need < 0 ? "–" : Math.min(9, p.need)}</b>}
                  {p.tags?.map((t) => <span key={t} className="state">{t}</span>)}
                </div>
              );
            })}
          </div>
        </div>
      </div>
      <div className="zoom">
        <button aria-label="Zoom in" onClick={() => zoomTo(scale * 1.25)}>+</button>
        <button aria-label="Zoom out" onClick={() => zoomTo(scale / 1.25)}>−</button>
        <button onClick={all}>All</button>
      </div>
    </div>
  );
}
/** The hex in the middle of a group, to bring it into view. */
export const middle = (hexes: Hex[]): Hex | null => hexes.slice().sort((a, b) => Math.max(...hexes.map((h) => distance(a, h))) - Math.max(...hexes.map((h) => distance(b, h))))[0] ?? null;
