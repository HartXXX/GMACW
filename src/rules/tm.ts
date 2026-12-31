/** The tactical maps (SR 3): terrain, moves, line of sight, and what a company's morale is now. */
import maps from "../data/maps.json";
import { around, between, distance, key, parse, pathTo, reach, type Step } from "./hex";
import { companyById, officerById } from "./roster";
import type { Hex, MapId, Side, Terrain } from "./types";

export const MAP_NAME: Record<MapId, string> = { bloody: "Bloody Hill", clearing: "The Clearing", rugged: "Rugged Ground", creek: "Wilson's Creek" };
export const TERRAIN_NAME: Record<Terrain, string> = { ".": "Normal", d: "Difficult", t: "Treacherous" };
/** The four edges of a tactical map, clockwise from the top. */
export const EDGES = ["Top", "Right", "Bottom", "Left"] as const;

export const terrain = (map: MapId, h: Hex): Terrain | undefined => {
  const [c, r] = parse(h);
  return maps.tm[map][c]?.[r] as Terrain | undefined;
};
export const TM_HEXES: Hex[] = maps.tm.clearing.flatMap((column, c) => [...column].map((_, r) => key(c, r)));
/** How many hexes lie between this one and an edge: 0 on the edge itself. */
export function depth(h: Hex, edge: number): number {
  const [c, r] = parse(h);
  return edge === 0 ? r : edge === 1 ? 19 - c : edge === 2 ? (c % 2 ? 18 : 17) - r : c;
}
/** Bloody Hill's summit: the open crown inside the ring of steep slopes (WC 3.3 names it and marks no hexes). */
export const SUMMIT: Set<Hex> = new Set(reach(["9,12"], 30, (h) => terrain("bloody", h) === ".").keys());

/** A company on, or waiting beside, the tactical map. */
export interface Fighter { at: Hex | null; where: "map" | "reserve" | "out"; ready: boolean; rally: boolean; quick: boolean }
/** An officer; `at` is null while none of their side is on the map to be with. */
export interface Leader { at: Hex | null; wounded: boolean; captured: boolean }
export interface Field { map: MapId; cos: Record<string, Fighter>; ofs: Record<string, Leader> }

export const sideOf = (co: string): Side => companyById.get(co)!.side;
export const onMap = (f: Field, side?: Side): string[] => Object.keys(f.cos).filter((id) => f.cos[id].where === "map" && (!side || sideOf(id) === side));
export const occupied = (f: Field, side?: Side): Map<Hex, string> => new Map(onMap(f, side).map((id) => [f.cos[id].at!, id]));

/** SR 3.12(a). */
const ALLOWANCE: Record<Terrain, number> = { ".": 3, d: 2, t: 1 };
export interface Move { to: Hex; path: Hex[]; quick: boolean }
/** A move ends on entering ground of another kind than it began on (SR 3.12(a)), quick or not. */
function runs(f: Field, starts: Hex[], from: Terrain, limit: number): Map<Hex, Step> {
  const taken = occupied(f);
  return reach(starts, limit, (h) => {
    const t = terrain(f.map, h);
    return t === undefined || taken.has(h) ? false : t === from ? true : "stop";
  });
}
export function moves(f: Field, co: string): Map<Hex, Move> {
  const out = new Map<Hex, Move>();
  const at = f.cos[co].at!;
  const from = terrain(f.map, at)!;
  for (const quick of [false, true]) {
    const steps = runs(f, [at], from, ALLOWANCE[from] * (quick ? 2 : 1));
    for (const s of steps.values()) if (s.cost && !out.has(s.to)) out.set(s.to, { to: s.to, path: pathTo(steps, s.to), quick });
  }
  return out;
}
/**
 * SR 3.8(e): a ready reserve enters on an edge hex within 5 hexes of a friend, with no enemy between; the entry hex is
 * the first of its move. With no friend on the map it enters on its own side's edge.
 */
export function entries(f: Field, side: Side, ownEdge: number): Map<Hex, Move> {
  const foe = occupied(f, side === "usa" ? "csa" : "usa");
  const all = occupied(f);
  const friends = onMap(f, side).map((id) => f.cos[id].at!);
  const near = friends.length ? reach(friends, 5, (h) => terrain(f.map, h) !== undefined && !foe.has(h)) : null;
  const out = new Map<Hex, Move>();
  for (const h of TM_HEXES) {
    if (all.has(h) || (near ? !near.has(h) || ![0, 1, 2, 3].some((e) => depth(h, e) === 0) : depth(h, ownEdge) !== 0)) continue;
    const t = terrain(f.map, h)!;
    const steps = runs(f, [h], t, ALLOWANCE[t] - 1);
    for (const s of steps.values()) {
      const path = pathTo(steps, s.to);
      const had = out.get(s.to);
      if (!had || had.path.length > path.length) out.set(s.to, { to: s.to, path, quick: false });
    }
  }
  return out;
}

/** SR 3.13: whether `from` sees `to`, at most two hexes away. The ground of the two end hexes does not matter. */
export function sees(f: Field, from: Hex, to: Hex, side: Side): boolean {
  const far = distance(from, to);
  if (far > 2) return false;
  if (far <= 1) return true;
  const mid = between(from, to);
  // Along a hexspine the worse ground counts (SR 3.12(d)); a friend must stand on both sides of it to shut the view.
  if (mid.some((h) => terrain(f.map, h) !== ".")) return false;
  const own = occupied(f, side);
  return !mid.every((h) => own.has(h));
}
export const targets = (f: Field, co: string): string[] =>
  onMap(f).filter((id) => sideOf(id) !== sideOf(co) && sees(f, f.cos[co].at!, f.cos[id].at!, sideOf(co)));

/** SR 3.8 and 3.12(c): a side's companies within 2 hexes of an enemy, in unbroken lines of two or more. */
export function lines(f: Field, side: Side): string[][] {
  const foe = onMap(f).filter((id) => sideOf(id) !== side).map((id) => f.cos[id].at!);
  const left = onMap(f, side).filter((id) => foe.some((h) => distance(h, f.cos[id].at!) <= 2));
  const out: string[][] = [];
  while (left.length) {
    const line = [left.shift()!];
    for (let i = 0; i < line.length; i++)
      for (const id of [...left]) {
        if (distance(f.cos[id].at!, f.cos[line[i]].at!) !== 1) continue;
        line.push(id);
        left.splice(left.indexOf(id), 1);
      }
    if (line.length > 1) out.push(line);
  }
  return out;
}
/** Where a line stands after all of it moves one hex in a direction (0 is straight up, clockwise); null if it cannot. */
export function lineMove(f: Field, line: string[], way: number): Record<string, Hex> | null {
  const taken = occupied(f);
  for (const id of line) taken.delete(f.cos[id].at!);
  const to: Record<string, Hex> = {};
  for (const id of line) {
    const h = around(f.cos[id].at!)[way];
    if (terrain(f.map, h) === undefined || taken.has(h)) return null;
    to[id] = h;
  }
  return to;
}

/** The officers a company can look to (SR 3.6(a)(1)): of its side, on the map, within their Command Range (1 if wounded). */
export function inCommand(f: Field, co: string): string[] {
  const at = f.cos[co].at;
  if (!at) return [];
  return Object.keys(f.ofs).filter((id) => {
    const o = f.ofs[id];
    return officerById.get(id)!.side === sideOf(co) && !o.captured && o.at && distance(o.at, at) <= (o.wounded ? 1 : officerById.get(id)!.rating);
  });
}

export interface Weather { penalty: Record<Side, number>; art: Record<Side, number>; bonus: Record<Side, number>; moment: string | null; turn: number }
export interface Line { label: string; n: number }
/** The Starting Morale in force: halved, rounded up, after a Double-Quick; 1 less again in Turn 4's heat (WC 4.3). */
export function startingMorale(f: Field, co: string, turn: number): number {
  const printed = companyById.get(co)!.morale;
  return f.cos[co].quick ? Math.ceil(printed / 2) - (turn === 4 ? 1 : 0) : printed;
}
/** SR 3.5: a company's Current Morale, line by line. The test passes on a D10 of the sum or lower. */
export function morale(f: Field, co: string, w: Weather, extra = 0): Line[] {
  const side = sideOf(co);
  const at = f.cos[co].at!;
  const near = (who: Side) => [...occupied(f, who)].filter(([h, id]) => id !== co && distance(h, at) === 1).length;
  const friends = near(side);
  const foes = near(side === "usa" ? "csa" : "usa");
  const lines: Line[] = [
    { label: f.cos[co].quick ? "Morale after Double-Quick" : "Starting Morale", n: startingMorale(f, co, w.turn) },
    { label: "Fatigue", n: -w.penalty[side] },
    { label: "Artillery", n: w.art[side] },
    { label: "Won the last Battle Focus", n: w.bonus[side] },
    { label: "Friends beside it", n: Math.min(2, friends) },
    { label: "Enemies beside it", n: -foes },
    { label: "No friend beside it", n: friends ? 0 : -1 },
    { label: "No officer in range", n: inCommand(f, co).length ? 0 : -1 },
    { label: "Ammunition Shortage", n: w.moment === "ammo" ? -1 : 0 },
    { label: "Smoke on the summit", n: w.moment === "smoke" && f.map === "bloody" && SUMMIT.has(at) ? -1 : 0 },
    { label: "This test", n: extra },
  ];
  return lines.filter((l, i) => i === 0 || l.n !== 0);
}
export const total = (lines: Line[]): number => lines.reduce((n, l) => n + l.n, 0);

/** Where a side's companies would form up by themselves: in lines, as near the front of what is allowed as they fit. */
export function formUp(ids: string[], edge: number, foe: Hex[] | null): Record<string, Hex> {
  const across = (h: Hex) => Math.abs(edge % 2 ? center2(h)[1] - 990 : center2(h)[0] - 1140);
  const rank = (h: Hex) => (foe ? Math.min(...foe.map((x) => distance(x, h))) : 5 - depth(h, edge));
  const free = TM_HEXES.filter((h) => mayPlace(h, edge, foe)).sort((a, b) => rank(a) - rank(b) || across(a) - across(b));
  return Object.fromEntries(ids.map((id, i) => [id, free[i]]).filter(([, h]) => h));
}
const center2 = (h: Hex): [number, number] => {
  const [c, r] = parse(h);
  return [96 + 110 * c, (c % 2 ? 54 : 109) + 110 * r];
};
/** SR 3.3(c): the defender within 6 hexes of their edge; the attacker no closer than 6 hexes to any enemy. */
export const mayPlace = (h: Hex, edge: number, foe: Hex[] | null): boolean =>
  terrain("clearing", h) !== undefined && (foe ? foe.every((x) => distance(x, h) >= 6) : depth(h, edge) < 6);
