/** Games played at random, for the tests and probes: every command the page could send, and no judgement. */
import { distance } from "../rules/hex";
import * as om from "../rules/om";
import * as tm from "../rules/tm";
import type { Die, Side } from "../rules/types";
import { marchesFor, momentHexes, ownEdge, type Command, type State } from "./session";

/** A repeatable die. */
export function seeded(seed: number): Die {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return 1 + Math.floor((((t ^ (t >>> 14)) >>> 0) / 4294967296) * 6);
  };
}
/** Any command the side may give now, at random: the page's choices, not a player's. */
export function randomCommand(s: State, side: Side, die: Die): Command {
  const n = (k: number) => Math.floor((((die() - 1) * 36 + (die() - 1) * 6 + die() - 1) / 216) * k);
  const any = <T,>(list: T[]): T => list[n(list.length)];
  const b = s.battle;
  switch (s.phase) {
    case "setup": return { name: "ready" };
    case "moment": {
      if (s.moment!.id === "ghastly") return { name: "moment", args: { marker: any(s.markers.filter((m) => m.side === "csa" && !m.shown)).id } };
      const can = s.markers.filter((m) => momentHexes(s, m).length);
      const m = any(can);
      return { name: "moment", args: { marker: m.id, to: any(momentHexes(s, m)) } };
    }
    case "pool": return { name: "pool", args: { n: 1 + n(3) } };
    case "bid": return { name: "bid", args: { n: n(2) } };
    case "march": {
      const foe = [...om.enemies(s.markers, side)];
      const can = s.markers.filter((m) => m.side === side && marchesFor(s, m).size);
      const m = any(can);
      const near = (h: string) => Math.min(...foe.map((x) => distance(h, x)));
      const to = [...marchesFor(s, m).keys()].sort((x, y) => near(x) - near(y));
      return { name: "march", args: { marker: m.id, to: any(to.slice(0, 4)) } };
    }
    case "battles": return { name: n(4) ? "attack" : "decline" };
    case "retreat": return { name: "retreat", args: { to: any(om.retreats(s.markers, s.markers.find((m) => m.id === s.retreat!.ids[0])!)) } };
    case "battle": {
      if (b!.ask) {
        const ask = b!.ask;
        if (ask.kind === "reroll") return { name: "answer", args: { again: n(2) === 0 } };
        if (ask.kind === "charge") return { name: "answer", args: n(2) ? { from: ask.pairs[0][0], at: ask.pairs[0][1] } : {} };
        return { name: "answer", args: { officer: any(ask.officers) } };
      }
      const own = Object.keys(b!.cos).filter((co) => tm.sideOf(co) === side);
      if (b!.step === "edge") return { name: "edge", args: { edge: n(4) } };
      if (b!.step === "commit") return { name: "commit", args: { field: own.slice(0, Math.max(1, Math.ceil(own.length * 0.75))) } };
      if (b!.step === "place") {
        const foe = side === b!.attacker ? [...tm.occupied(b!, side === "usa" ? "csa" : "usa").keys()] : null;
        return { name: "deploy", args: { places: tm.formUp(b!.field[side]!, ownEdge(b!, side), foe) } };
      }
      if (b!.step === "fire") return { name: "fire", args: { target: any(b!.acting!.cos.filter((co) => b!.cos[co].where === "map").flatMap((co) => tm.targets(b!, co))) } };
      if (b!.step === "move") {
        const co = b!.acting!.cos[0];
        const can = b!.cos[co].where === "reserve" ? tm.entries(b!, side, ownEdge(b!, side)) : tm.moves(b!, co);
        const foe = tm.onMap(b!, side === "usa" ? "csa" : "usa").map((x) => b!.cos[x].at!);
        const near = (h: string) => Math.min(...foe.map((x) => distance(h, x)));
        const to = [...can.keys()].sort((x, y) => near(x) - near(y))[0];
        return { name: "move", args: { to } };
      }
      const line = n(4) === 0 ? tm.lines(b!, side)[0] : undefined;
      if (line) return { name: "line", args: { co: line[0], way: [0, 1, 2, 3, 4, 5].find((w) => tm.lineMove(b!, line, w)) ?? null } };
      const ready = own.filter((co) => b!.cos[co].where === "map" || (b!.cos[co].where === "reserve" && b!.cos[co].ready && tm.entries(b!, side, ownEdge(b!, side)).size));
      return ready.length && n(12) ? { name: "activate", args: { co: any(ready) } } : { name: "pass" };
    }
    default: return { name: "pass" };
  }
}

