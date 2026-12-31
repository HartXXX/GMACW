/** The operational map (SR 2, WC 8): markers, their moves, and the areas where they meet. */
import maps from "../data/maps.json";
import { around, distance, key, parse, pathTo, reach } from "./hex";
import type { Hex, MapId, Side } from "./types";

export interface Marker {
  id: string;
  side: Side;
  /** The brigade it stands for; null for a distraction. In a player's view, undefined while the enemy keeps it hidden. */
  unit?: string | null;
  /** The picture on its back. */
  back: string;
  at: Hex | null;
  /** Face up, because an enemy marker is next to it (SR 2.9). */
  shown: boolean;
  /** Turned up for this turn by Ghastly Forces (WC 3.2). */
  seen?: boolean;
}

export const inOm = (h: Hex): boolean => {
  const [c, r] = parse(h);
  return maps.om.grid[c]?.[r] !== undefined;
};
export const OM_HEXES: Hex[] = maps.om.grid.flatMap((column, c) => [...column].map((_, r) => key(c, r)));
export const isRoad = (h: Hex): boolean => {
  const [c, r] = parse(h);
  return maps.om.roads[c]?.[r] === "#";
};
/** The hexes the two labels lie on, from which WC 8.0(a)(3) counts. */
const CREEK_LABEL = ["10,10", "10,11", "11,10", "11,11", "12,10"];
const HILL_LABEL = ["16,6", "17,6", "17,7", "18,6"];
/** The objective hexes: 1605 and 1705, 1108 and 1208 in the April 2026 book; the July book leaves the second pair blank. */
export const BLOODY_HILL = ["17,6", "18,6"];
export const THE_CENTER = ["12,9", "13,9"];

/** Where a marker of this brigade may be set up (WC 8.0). */
export function mayStart(unit: string | null, side: Side, h: Hex): boolean {
  if (!inOm(h)) return false;
  const [c, r] = parse(h);
  if (unit === "2B") return r >= 10 && c <= 10 && (c <= 2 || r >= 17);
  if (side === "usa") return c >= 26;
  return [...CREEK_LABEL, ...HILL_LABEL].some((l) => distance(l, h) <= 2);
}
/** The side's markers as the module sets them, and where a free set-up starts from: [unit or null, back, module's hex, free hex]. */
export const START: Record<Side, [string | null, string, Hex, Hex][]> = {
  usa: [
    ["1B", "AoW", "29,1", "29,1"], ["2B", "AoW", "0,16", "0,16"], ["3B", "AoW", "29,3", "29,3"], ["4B", "AoW", "29,4", "29,4"],
    [null, "AoW", "29,5", "29,5"], [null, "AoW", "30,4", "30,4"], [null, "AoW", "30,3", "30,3"], [null, "AoW", "28,0", "28,0"], [null, "AoW", "0,17", "0,17"],
  ],
  csa: [
    ["MCB", "WA", "6,11", "9,11"], ["ARKST", "AKST", "17,11", "13,11"], ["2D", "MSG", "16,7", "17,8"], ["3D", "MSG", "13,7", "14,6"], ["4D", "MSG", "13,5", "16,4"],
    ["6D", "MSG", "15,7", "15,7"], ["7D", "MSG", "15,5", "15,5"], [null, "AKST", "18,10", "14,10"], [null, "WA", "9,14", "8,11"],
  ],
};

const standing = (markers: Marker[], side?: Side): Set<Hex> => new Set(markers.filter((m) => m.at && (!side || m.side === side)).map((m) => m.at!));
export const nextTo = (h: Hex, hexes: Set<Hex>): boolean => around(h).some((n) => hexes.has(n));
export const enemies = (markers: Marker[], side: Side): Set<Hex> => standing(markers.filter((m) => m.side !== side));
/** A marker next to an enemy stays where it is (SR 2.7(c)). */
export const locked = (markers: Marker[], m: Marker): boolean => !!m.at && nextTo(m.at, enemies(markers, m.side));

export interface March { to: Hex; path: Hex[]; extended: boolean; road: boolean }
/**
 * SR 2.7 and 2.8: 3 hexes, or 4 when every hex is on a road; double for an Extended March (1 fatigue). A marker passes
 * through its own side's at the normal cost and never stops on one; next to an enemy it stops.
 */
export function marches(markers: Marker[], m: Marker): Map<Hex, March> {
  const out = new Map<Hex, March>();
  if (!m.at || locked(markers, m)) return out;
  const foe = enemies(markers, m.side);
  const own = standing(markers, m.side);
  const go = (limit: number, road: boolean, extended: boolean) => {
    const steps = reach([m.at!], limit, (h) => (inOm(h) && !foe.has(h) && (!road || isRoad(h)) ? (nextTo(h, foe) ? (own.has(h) ? false : "stop") : true) : false));
    for (const s of steps.values()) if (s.cost && !own.has(s.to) && !out.has(s.to)) out.set(s.to, { to: s.to, path: pathTo(steps, s.to), extended, road });
  };
  go(3, false, false);
  if (isRoad(m.at)) go(4, true, false);
  go(6, false, true);
  if (isRoad(m.at)) go(8, true, true);
  return out;
}

/** SR 3.1(b): every unbroken chain of opposing markers next to one another, as lists of marker ids. */
export function areas(markers: Marker[]): string[][] {
  const left = markers.filter((m) => m.at && m.unit);
  const out: string[][] = [];
  while (left.length) {
    const group = [left.shift()!];
    for (let i = 0; i < group.length; i++) {
      for (const m of [...left]) {
        if (m.side === group[i].side || distance(m.at!, group[i].at!) !== 1) continue;
        group.push(m);
        left.splice(left.indexOf(m), 1);
      }
    }
    if (group.length > 1) out.push(group.map((m) => m.id));
  }
  return out;
}

/** SR 3.3(a): the tactical map for a battle on these hexes. The book names a grid and prints none; this one is ours (docs/readings.md, 5). */
export function battlefield(hexes: Hex[]): MapId {
  const count = { B: 0, W: 0, R: 0, C: 0 };
  for (const h of hexes) {
    const [c, r] = parse(h);
    count[maps.om.grid[c][r] as keyof typeof count]++;
  }
  const best = Math.max(...Object.values(count));
  const kind = (["B", "W", "R", "C"] as const).find((k) => count[k] === best)!;
  return ({ B: "bloody", W: "creek", R: "rugged", C: "clearing" } as const)[kind];
}

const nearest = (h: Hex, hexes: Set<Hex>): number => Math.min(...[...hexes].map((x) => distance(h, x)));
/** Moves a Moment gives: up to `steps` hexes, ending nearer to the enemy (or further from it), never next to one. */
export function shifts(markers: Marker[], m: Marker, steps: number, way: "closer" | "further"): Hex[] {
  const foe = enemies(markers, m.side);
  if (!m.at || !foe.size) return [];
  const own = standing(markers);
  const now = nearest(m.at, foe);
  return OM_HEXES.filter((h) => distance(h, m.at!) <= steps && !own.has(h) && nearest(h, foe) > 1 && (way === "closer" ? nearest(h, foe) < now : nearest(h, foe) > now));
}
/** Safe Retreat (WC 3.4): up to 3 hexes, each ending nearer to some edge of the map. */
export function towardEdge(markers: Marker[], m: Marker): Hex[] {
  if (!m.at || locked(markers, m)) return [];
  const all = standing(markers);
  const foe = enemies(markers, m.side);
  const depth = (h: Hex): number[] => {
    const [c, r] = parse(h);
    const last = maps.om.grid[c].length - 1;
    return [c, r, last - r, (r <= 8 ? 30 : 24) - c];
  };
  const now = depth(m.at);
  return [...reach([m.at], 3, (h) => (inOm(h) && !foe.has(h) ? (nextTo(h, foe) ? "stop" : true) : false)).values()]
    .filter((s) => s.cost && !all.has(s.to) && depth(s.to).some((d, i) => d < now[i]))
    .map((s) => s.to);
}
/** SR 3.15(a)(3)(i): one or two hexes away from the enemies it fought, not next to any enemy. */
export function retreats(markers: Marker[], m: Marker): Hex[] {
  if (!m.at) return [];
  const foe = enemies(markers, m.side);
  const all = standing(markers);
  return [...reach([m.at], 2, (h) => inOm(h) && !foe.has(h)).values()].filter((s) => s.cost && !all.has(s.to) && !nextTo(s.to, foe)).map((s) => s.to);
}
/** WC 6.0, the Fighting Retreat: within one hex of the northern edge, which is the right edge of the map. */
export const atNorthEdge = (h: Hex): boolean => parse(h)[0] >= 29;
