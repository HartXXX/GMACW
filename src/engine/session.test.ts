import { describe, expect, it } from "vitest";
import { act, create, positionKey, shownTo, viewFor } from "./server";
import { defender, influence, marchesFor, momentHexes, newGame, rallier, runCommand, waitingFor, type Battle, type State } from "./session";
import * as om from "../rules/om";
import * as tm from "../rules/tm";
import { distance } from "../rules/hex";
import { COMPANIES, companyById } from "../rules/roster";
import { randomCommand, seeded } from "./random";
import { SIDES, type Die, type Side } from "../rules/types";

/** The six-sided rolls that make these D10 results. */
function rolls(...tens: number[]): Die {
  // pick(10) reads two dice as a number in base 6 (0 to 35), refuses 30 and more, and takes the last digit.
  const dice = tens.flatMap((n) => [Math.floor(n / 6) + 1, (n % 6) + 1]);
  let i = 0;
  return () => {
    if (i >= dice.length) throw new Error("out of dice");
    return dice[i++];
  };
}
const ok = (s: State, side: Side, name: string, args: Record<string, unknown>, die: Die): State => {
  const out = runCommand(s, side, { name, args }, { die });
  expect(out.error).toBeUndefined();
  return out.state;
};
const no = (s: State, side: Side, name: string, args: Record<string, unknown> = {}): string => {
  const out = runCommand(s, side, { name, args }, { die: seeded(1) });
  expect(out.state).toBe(s);
  return out.error!;
};
/** Turn 1 with both sides placed; the two D10 given are the Moment's. */
function started(tens = 4, ones = 0): State {
  let s = newGame();
  s = ok(s, "usa", "ready", {}, seeded(1));
  return ok(s, "csa", "ready", {}, rolls(tens, ones));
}
/** A battle in the middle of a round, with companies where the test puts them. */
function fight(at: Record<string, string>, change: (s: State, b: Battle) => void = () => {}, init: Side = "usa"): State {
  const s = started(8, 9);
  s.moment = null; s.choice = null; s.phase = "battle";
  const units = new Set(Object.keys(at).map((co) => companyById.get(co)!.brigade));
  const markers = s.markers.filter((m) => m.unit && units.has(m.unit)).map((m) => m.id);
  const b: Battle = {
    area: 0, markers, attacker: "usa", map: "clearing", step: "act", edge: 0, focus: { usa: "hold", csa: "hold" }, field: { usa: [], csa: [] }, placed: { usa: true, csa: true }, rounds: 5, round: 1, acts: 0, passes: 0, init,
    art: { usa: 0, csa: 0 }, acting: null, todo: [], ask: null, results: {}, cos: {}, ofs: {}, forced: { usa: [], csa: [] }, captured: { usa: 0, csa: 0 }, cavalry: false,
  };
  s.areas = [{ ids: markers, done: false }];
  for (const [co, h] of Object.entries(at)) {
    b.cos[co] = { at: h, where: "map", ready: true, rally: false, quick: false };
    b.ofs[companyById.get(co)!.officer] ??= { at: h, wounded: false, captured: false };
    b.field[tm.sideOf(co)]!.push(co);
  }
  s.battle = b;
  s.auto = { usa: "never", csa: "never" };
  change(s, b);
  return s;
}

describe("the turn on the operational map", () => {
  it("SR 2.3, WC 8.0: set-up areas, and each distraction beside a real brigade", () => {
    const s = newGame();
    const lyon = s.markers.find((m) => m.unit === "1B")!, sigel = s.markers.find((m) => m.unit === "2B")!, wa = s.markers.find((m) => m.unit === "MCB")!;
    expect(no(s, "usa", "place", { marker: lyon.id, to: "10,3" })).toMatch(/northern edge/);
    expect(no(s, "usa", "place", { marker: sigel.id, to: "28,3" })).toMatch(/southeastern/);
    expect(no(s, "csa", "place", { marker: wa.id, to: "3,3" })).toMatch(/labels/);
    const far = ok(s, "usa", "place", { marker: s.markers.find((m) => m.side === "usa" && !m.unit)!.id, to: "15,15" }, seeded(1));
    expect(no(far, "usa", "ready")).toMatch(/distraction/);
  });
  it("the free set-up begins from a legal one", () => {
    const s = started();
    expect(s.phase).toBe("moment");
    expect(s.moment!.id).toBe("contact");
  });
  it("WC 3.1: Acoustic Shadow moves up to five markers up to 2 hexes closer, never next to the enemy", () => {
    let s = started(0, 0);
    expect(s.choice).toEqual({ side: "usa", left: 5, used: [] });
    const m = s.markers.find((x) => x.unit === "1B")!;
    const foe = [...om.enemies(s.markers, "usa")];
    const near = (h: string) => Math.min(...foe.map((x) => distance(h, x)));
    const hexes = momentHexes(s, m);
    expect(hexes.length).toBeGreaterThan(0);
    for (const h of hexes) { expect(near(h)).toBeLessThan(near(m.at!)); expect(near(h)).toBeGreaterThan(1); }
    s = ok(s, "usa", "moment", { marker: m.id, to: hexes[0] }, seeded(1));
    expect(s.choice!.left).toBe(4);
    expect(no(s, "usa", "moment", { marker: m.id, to: hexes[0] })).toBeTruthy();
    expect(ok(s, "usa", "moment", { done: true }, seeded(1)).phase).toBe("pool");
  });
  it("WC 4.2(a): Sigel does not move on Turn 1", () => {
    const s = started();
    expect(marchesFor(s, s.markers.find((m) => m.unit === "2B")!).size).toBe(0);
  });
  it("SR 2.4, 2.5: 1 to 8 markers in secret; the Union begins Turn 1 and its first march costs no fatigue", () => {
    let s = started(8, 9);
    s = ok(s, "csa", "moment", { marker: s.markers.find((m) => m.side === "csa" && momentHexes(s, m).length)!.id, to: momentHexes(s, s.markers.find((m) => m.side === "csa" && momentHexes(s, m).length)!)[0] }, seeded(1));
    expect(no(s, "usa", "pool", { n: 9 })).toMatch(/1 to 8/);
    s = ok(s, "usa", "pool", { n: 3 }, seeded(1));
    expect(shownTo(s, "csa").pool.usa).toBe(-1);
    s = ok(s, "csa", "pool", { n: 2 }, seeded(1));
    expect([s.phase, s.drawer, s.free, s.fatigue.usa, s.pool.usa]).toEqual(["march", "usa", true, 0, 2]);
    expect(no(s, "csa", "march", { hold: true })).toMatch(/Union/);
    const m = s.markers.find((x) => x.unit === "4B")!;
    const long = [...marchesFor(s, m).values()].find((w) => w.extended)!;
    s = ok(s, "usa", "march", { marker: m.id, to: long.to }, seeded(3));
    expect(s.fatigue.usa).toBe(1 + (s.drawer === "usa" ? 1 : 0));
  });
  it("SR 2.5(b): bids are added to the roll and to the bidder's fatigue; a tie is bid again", () => {
    let s = started();
    Object.assign(s, { phase: "bid", turn: 2, choice: null, pool: { usa: 2, csa: 2 } });
    s = ok(s, "usa", "bid", { n: 2 }, seeded(1));
    s = ok(s, "csa", "bid", { n: 0 }, rolls(3, 5));
    expect([s.phase, s.bids.usa, s.fatigue.usa]).toEqual(["bid", null, 2]);
    s = ok(s, "usa", "bid", { n: 0 }, seeded(1));
    s = ok(s, "csa", "bid", { n: 1 }, rolls(4, 5));
    expect([s.phase, s.drawer, s.pool.csa]).toEqual(["march", "csa", 1]);
  });
  it("SR 2.9: markers that meet turn up, and a distraction leaves the map", () => {
    let s = started();
    Object.assign(s, { phase: "march", drawer: "usa", free: true, choice: null, pool: { usa: 0, csa: 1 } });
    const lyon = s.markers.find((m) => m.unit === "1B")!, decoy = s.markers.find((m) => m.side === "csa" && !m.unit)!, wa = s.markers.find((m) => m.unit === "MCB")!;
    decoy.at = "20,2"; wa.at = "21,1"; lyon.at = "24,2";
    expect(viewFor({ v: 1, state: s, seen: { usa: 0, csa: 0 } }, "usa").state.markers.find((m) => m.id === decoy.id)).toEqual({ id: decoy.id, side: "csa", back: decoy.back, at: "20,2", shown: false });
    s = ok(s, "usa", "march", { marker: lyon.id, to: "21,2" }, seeded(1));
    expect(s.markers.some((m) => m.id === decoy.id)).toBe(false);
    expect(s.markers.find((m) => m.unit === "MCB")!.shown).toBe(true);
    expect(om.locked(s.markers, s.markers.find((m) => m.unit === "1B")!)).toBe(true);
  });
  it("SR 2.7(c): next to an enemy a marker stops, and then stays", () => {
    const s = started();
    const m = s.markers.find((x) => x.unit === "1B")!, foe = s.markers.find((x) => x.unit === "MCB")!;
    s.markers = [m, foe]; m.at = "20,3"; foe.at = "17,3";
    const to = om.marches(s.markers, m);
    expect(to.has("18,3")).toBe(true);
    expect(to.has("17,3")).toBe(false);
    for (const way of to.values()) for (const h of way.path.slice(0, -1)) expect(distance(h, "17,3")).toBeGreaterThan(1);
    m.at = "18,3";
    expect(om.marches(s.markers, m).size).toBe(0);
  });
  it("SR 3.1(b): a battle area is an unbroken chain of enemies side by side", () => {
    const mk = (id: string, side: Side, at: string) => ({ id, side, unit: "x", back: "", at, shown: true });
    expect(om.areas([mk("a", "usa", "10,5"), mk("b", "csa", "11,5"), mk("c", "usa", "12,5"), mk("d", "csa", "20,5"), mk("e", "usa", "9,5")])).toEqual([["a", "b", "c"]]);
  });
});

describe("the end of a turn (WC 4.2, 6.0)", () => {
  const ended = (change: (s: State) => void, die: Die): State => {
    const s = started();
    Object.assign(s, { phase: "battles", choice: null, areas: [{ ids: ["usa1", "csa1"], done: false }], offer: { area: 0, side: "csa", second: true }, drawer: "usa" });
    change(s);
    return ok(s, "csa", "decline", {}, die);
  };
  it("after Turn 4 alone, Bloody Hill scores 4 and the Center 7 while no Confederate brigade is within 2 hexes (WC 6.0, reading 3)", () => {
    const hold = (turn: number, near: string | null, objectives: "turn" | "end" = "end") => ended((s) => {
      const u = s.markers.find((m) => m.unit === "1B")!, v = s.markers.find((m) => m.unit === "3B")!, c = s.markers.find((m) => m.unit === "MCB")!;
      s.markers = [u, v, c]; u.at = "17,6"; v.at = "13,9"; c.at = near ?? "0,0"; s.turn = turn; s.options.objectives = objectives;
    }, seeded(5));
    expect(started().options.objectives).toBe("end");
    expect(hold(4, null).vp).toEqual({ usa: 11, csa: 2 });
    expect(hold(4, "15,6").vp.usa).toBe(7);
    for (const turn of [1, 2, 3]) expect(hold(turn, null).vp.usa).toBe(0);
    // A game begun under the old reading goes on with it.
    expect(hold(1, null, "turn").vp.usa).toBe(11);
  });
  it("Sigel's brigade breaks on a 6 or more at the end of Turn 2, and loses half its companies", () => {
    const s = ended((x) => { x.turn = 2; }, (() => { const first = rolls(6), then = seeded(7); let n = 0; return () => (n++ < 2 ? first() : then()); })());
    expect(s.lost.filter((co) => co.startsWith("2B")).length).toBe(8);
  });
  it("the Fighting Retreat: 4 VP with every Union brigade at the northern edge after Turn 4, else 2 to the Confederates", () => {
    const at = (h: string) => ended((s) => { s.turn = 4; s.markers = s.markers.filter((m) => m.unit === "1B" || m.unit === "MCB"); s.markers[0].at = h; s.markers[1].at = "3,3"; }, seeded(1));
    expect([at("30,2").vp, at("20,2").vp]).toEqual([{ usa: 4, csa: 0 }, { usa: 0, csa: 2 }]);
    expect(at("30,2").result!.winner).toBeNull();
  });
});

describe("a battle", () => {
  it("SR 3.3: edge, companies in secret, the defender within 6 hexes of their edge and the attacker 6 or more from them", () => {
    let s = started();
    const u = s.markers.find((m) => m.unit === "1B")!, c = s.markers.find((m) => m.unit === "2D")!;
    s.markers = [u, c]; u.at = "18,5"; c.at = "17,6"; u.shown = c.shown = true;
    Object.assign(s, { phase: "battles", choice: null, drawer: "usa", areas: [{ ids: [u.id, c.id], done: false }], offer: { area: 0, side: "usa", second: false } });
    s = ok(s, "usa", "attack", {}, seeded(2));
    expect([s.battle!.map, defender(s.battle!)]).toEqual(["bloody", "csa"]);
    expect(shownTo(s, "csa").battle!.focus.usa).toBeNull();
    s = ok(s, "csa", "edge", { edge: 0 }, seeded(1));
    const guard = COMPANIES.filter((x) => x.brigade === "2D").map((x) => x.id), regulars = COMPANIES.filter((x) => x.brigade === "1B").map((x) => x.id);
    s = ok(s, "usa", "commit", { field: regulars }, seeded(1));
    expect(shownTo(s, "csa").battle!.field.usa).toEqual([]);
    expect(no(s, "csa", "commit", { field: [regulars[0]] })).toMatch(/not yours/);
    s = ok(s, "csa", "commit", { field: guard.slice(0, 8) }, seeded(1));
    const mine = tm.formUp(guard.slice(0, 8), 0, null);
    expect(no(s, "csa", "deploy", { places: { ...mine, [guard[0]]: "3,9" } })).toMatch(/cannot start/);
    s = ok(s, "csa", "deploy", { places: mine }, seeded(1));
    const theirs = tm.formUp(regulars, 2, Object.values(mine));
    for (const h of Object.values(theirs)) for (const x of Object.values(mine)) expect(distance(h, x)).toBeGreaterThanOrEqual(6);
    s = ok(s, "usa", "deploy", { places: theirs }, seeded(4));
    expect(s.battle!.rounds).toBeGreaterThanOrEqual(3);
    expect(s.battle!.round).toBe(1);
  });
  it("SR 3.8: a company tests to act; a failure makes it rally and ends the activation", () => {
    const at = { "1B.1US.CB": "9,9", "1B.1US.CC": "10,9", "MCB.3LA.CA": "9,2" };
    // Morale 6, a friend beside it: 7 or lower.
    const good = ok(fight(at), "usa", "activate", { co: "1B.1US.CB" }, rolls(7));
    expect([good.battle!.step, good.battle!.cos["1B.1US.CB"].rally]).toEqual(["move", false]);
    const bad = ok(fight(at, (s) => { s.lyon = "dead"; }), "usa", "activate", { co: "1B.1US.CB" }, rolls(8, 9, 0));
    expect([bad.battle!.acts, bad.battle!.cos["1B.1US.CB"].rally, bad.battle!.init]).toEqual([1, true, "usa"]);
  });
  it("SR 3.6(a)(1): an officer may have a failed test tried again, and a failed re-roll tests the officer", () => {
    const s0 = fight({ "4B.1IA.CA": "9,9", "4B.1IA.CB": "10,9", "MCB.3LA.CA": "9,2" }, (s) => { s.auto.usa = "ask"; });
    expect(rallier(s0, s0.battle!, "4B.1IA.CA")).toBeTruthy();
    const asked = ok(s0, "usa", "activate", { co: "4B.1IA.CA" }, rolls(9));
    expect(asked.battle!.ask).toMatchObject({ kind: "reroll", side: "usa", need: 5, left: 2 });
    expect(waitingFor(asked)).toEqual(["usa"]);
    // Fails again, the officer keeps their feet on a 5 (wounded on 4 or lower), then passes.
    const again = ok(asked, "usa", "answer", { again: true }, rolls(9, 5));
    expect(again.battle!.ask).toMatchObject({ left: 1 });
    expect(ok(again, "usa", "answer", { again: true }, rolls(2)).battle!.step).toBe("move");
    const hit = ok(asked, "usa", "answer", { again: true }, rolls(9, 4, 9, 0));
    expect(Object.values(hit.battle!.ofs).filter((o) => o.wounded).length).toBe(1);
    expect(hit.battle!.cos["4B.1IA.CA"].rally).toBe(true);
  });
  it("SR 3.14: a volley is given and taken at once, then either side may charge", () => {
    let s = fight({ "4B.1IA.CA": "9,9", "4B.1IA.CB": "8,9", "MCB.3LA.CA": "9,7", "MCB.3LA.CB": "10,7" });
    s = ok(s, "usa", "activate", { co: "4B.1IA.CA" }, rolls(0));
    s = ok(s, "usa", "move", { to: "9,8" }, seeded(1));
    expect(s.battle!.step).toBe("fire");
    // Both Louisiana companies fire at Company A, which fires at one of them: three tests, all passed.
    s = ok(s, "usa", "fire", { target: "MCB.3LA.CA" }, rolls(0, 0, 0));
    expect(s.battle!.ask).toMatchObject({ kind: "charge", side: "usa", second: false });
    const back = ok(s, "usa", "answer", {}, seeded(1));
    expect(back.battle!.ask).toMatchObject({ kind: "charge", side: "csa", second: true });
    // The charge: both pass, a 7 on the table, "That's Enough of That": the defender to the reserve.
    const won = ok(s, "usa", "answer", { from: "4B.1IA.CA", at: "MCB.3LA.CA" }, rolls(0, 0, 7, 9, 9, 0));
    expect(won.battle!.cos["MCB.3LA.CA"]).toMatchObject({ where: "reserve", ready: false });
    expect(won.battle!.forced.csa).toEqual(["MCB.3LA.CA"]);
    // A Disastrous Charge sends the charger back and wounds every officer in range.
    const lost = ok(s, "usa", "answer", { from: "4B.1IA.CA", at: "MCB.3LA.CA" }, rolls(0, 0, 1, 9, 0));
    expect(lost.battle!.cos["4B.1IA.CA"].where).toBe("reserve");
    expect(lost.battle!.ofs["4B.1IA.CB.CO"].wounded).toBe(true);
  });
  it("WC 7.0(a): Stubborn Enemies wounds one of the charger's officers; By Providence tests all the defender's and shakes their friends", () => {
    let s = fight({ "4B.1IA.CA": "9,9", "4B.1IA.CB": "8,9", "MCB.3LA.CA": "9,7", "MCB.3LA.CB": "10,7" });
    s = ok(s, "usa", "activate", { co: "4B.1IA.CA" }, rolls(0));
    s = ok(s, "usa", "move", { to: "9,8" }, seeded(1));
    s = ok(s, "usa", "fire", { target: "MCB.3LA.CA" }, rolls(0, 0, 0));
    const pair = { from: "4B.1IA.CA", at: "MCB.3LA.CA" };
    const stubborn = ok(s, "usa", "answer", pair, rolls(0, 0, 4));
    expect(stubborn.battle!.ask).toMatchObject({ kind: "wound", side: "usa", test: false });
    const chosen = ok(stubborn, "usa", "answer", { officer: "4B.1IA.CB.CO" }, rolls(9, 0));
    expect(chosen.battle!.ofs["4B.1IA.CB.CO"].wounded).toBe(true);
    expect(chosen.battle!.acts).toBe(1);
    // Both officers tested (9, 0), then the friend left on the map at -1.
    const providence = ok(s, "usa", "answer", pair, rolls(0, 0, 9, 9, 0, 9, 9, 0));
    expect(Object.values(providence.battle!.ofs).filter((o) => o.wounded).length).toBe(1);
    expect(providence.battle!.cos["MCB.3LA.CB"].rally).toBe(true);
  });
  it("SR 3.9(a): a rallying company that must test breaks to the reserve without a roll", () => {
    const s = fight({ "4B.1IA.CA": "9,9", "MCB.3LA.CA": "9,2" }, (_, b) => { b.cos["4B.1IA.CA"].rally = true; });
    const out = ok(s, "usa", "activate", { co: "4B.1IA.CA" }, seeded(1));
    expect(out.battle?.cos["4B.1IA.CA"].where ?? "reserve").not.toBe("map");
  });
  it("SR 3.12: 3, 2 or 1 hexes by the ground it starts on, twice that at the Double-Quick, stopping where the ground changes", () => {
    const s = fight({ "4B.1IA.CA": "9,9", "MCB.3LA.CA": "9,0" });
    const open = tm.moves(s.battle!, "4B.1IA.CA");
    for (const m of open.values()) {
      const kinds = m.path.map((h) => tm.terrain("clearing", h));
      const allowance = { ".": 3, d: 2, t: 1 }[kinds[0]!];
      expect(m.path.length - 1).toBeLessThanOrEqual(allowance * (m.quick ? 2 : 1));
      expect(kinds.slice(0, -1).every((k) => k === kinds[0])).toBe(true);
    }
    s.battle!.cos["4B.1IA.CA"].quick = true;
    expect(tm.startingMorale(s.battle!, "4B.1IA.CA", 1)).toBe(2);
    expect(tm.startingMorale(s.battle!, "4B.1IA.CA", 4)).toBe(1); // WC 4.3
  });
  it("SR 3.5: Current Morale adds fatigue, artillery, neighbours and command", () => {
    const s = fight({ "1B.1US.CB": "9,9", "1B.1US.CC": "10,9", "MCB.3LA.CA": "9,8" });
    const w: tm.Weather = { penalty: { usa: 2, csa: 0 }, art: { usa: 1, csa: 0 }, bonus: { usa: 0, csa: 0 }, moment: "ammo", turn: 3 };
    expect(tm.total(tm.morale(s.battle!, "1B.1US.CB", w))).toBe(6 - 2 + 1 + 1 - 1 - 1);
  });
  it("WC 4.1: a 1st Brigade failure tests Lyon; his death is worth 1 VP and leaves his officers an influence of 1", () => {
    const s = fight({ "1B.1US.CB": "9,9", "1B.1US.CD": "10,9", "MCB.3LA.CA": "9,2" });
    const out = ok(s, "usa", "activate", { co: "1B.1US.CB" }, rolls(9, 5, 0, 9, 0));
    expect([out.lyon, out.vp.csa, out.sturgis, influence(out, "1B.1US.CD.CO")]).toEqual(["dead", 1, true, 1]);
  });
  it("SR 3.11: a wounded officer with an enemy beside them and no friend is taken, and the captors' fatigue drops a level", () => {
    const s = fight({ "4B.1IA.CA": "9,9", "4B.1IA.CB": "15,15", "MCB.3LA.CA": "9,6" }, (x, b) => { b.ofs["4B.1IA.CB.CO"] = { at: "9,5", wounded: true, captured: false }; x.fatigue.csa = 6; }, "csa");
    const out = ok(s, "csa", "activate", { co: "MCB.3LA.CA" }, rolls(0));
    expect(out.battle!.captured.csa).toBe(1);
    expect(out.fatigue.csa).toBe(5);
    expect(out.lostOfficers).toEqual(["4B.1IA.CB.CO"]);
  });
  it("SR 3.8(d): a line moves one hex as one, with no test", () => {
    const s = fight({ "4B.1IA.CA": "9,9", "4B.1IA.CB": "10,8", "4B.1IA.CC": "11,9", "MCB.3LA.CA": "9,7", "MCB.3LA.CB": "11,7" });
    const line = tm.lines(s.battle!, "usa")[0];
    expect(line.sort()).toEqual(["4B.1IA.CA", "4B.1IA.CB", "4B.1IA.CC"]);
    const out = ok(s, "usa", "line", { co: "4B.1IA.CA", way: 3 }, seeded(1));
    expect(out.battle!.cos["4B.1IA.CA"].at).toBe("9,10");
  });
  it("undo-proof: a refused command changes nothing, and a hidden pool keeps the other seat's key still", () => {
    let g = create();
    for (const side of SIDES) g = act(g, side, { name: "ready" }, seeded(9)).stored;
    while (g.state.phase === "moment") g = act(g, g.state.choice!.side, randomCommand(g.state, g.state.choice!.side, seeded(3)), seeded(3)).stored;
    const before = positionKey(g.state, "csa");
    g = act(g, "usa", { name: "pool", args: { n: 4 } }, seeded(1)).stored;
    expect(positionKey(g.state, "csa")).toBe(before);
  });
});

describe("whole games", () => {
  it("played at random, always come to an end with every piece accounted for", () => {
    const seen = new Set<string>();
    let battles = 0;
    for (let seed = 1; seed <= 24; seed++) {
      const die = seeded(seed);
      let g = create({ setup: seed % 2 ? "free" : "history" }, () => die());
      let steps = 0;
      while (g.state.phase !== "over") {
        const side = waitingFor(g.state)[0];
        expect(side, `seed ${seed}: nobody to act in ${g.state.phase}`).toBeTruthy();
        // A third of the games are fought fresh, so that charges are stood as well as lost.
        if (seed % 3 === 0) g = { ...g, state: { ...g.state, fatigue: { usa: 0, csa: 0 } } };
        const command = randomCommand(g.state, side, die);
        const out = act(g, side, command, die);
        expect(out.error, `seed ${seed}, ${g.state.phase}: ${JSON.stringify(command)}`).toBeUndefined();
        g = out.stored;
        const b = g.state.battle;
        if (b) {
          const at = tm.onMap(b).map((co) => b.cos[co].at);
          expect(new Set(at).size).toBe(at.length);
          for (const co of Object.keys(b.cos)) expect(b.cos[co].where === "out").toBe(g.state.lost.includes(co));
          // Nothing hidden reaches the other seat.
          const theirs = shownTo(g.state, side === "usa" ? "csa" : "usa");
          expect(theirs.battle!.focus[side]).toBeNull();
        }
        if (++steps > 20000) throw new Error(`seed ${seed} never ends`);
      }
      for (const l of g.state.log) seen.add(l.text.replace(/[0-9]+/g, "#"));
      battles += g.state.log.filter((l) => l.text === "The battle ends").length;
    }
    expect(battles).toBeGreaterThan(20);
    const all = [...seen].join("\n");
    const missing = ["Disastrous Charge", "Stubborn Enemies", "That's Enough of That", "By Providence", "is captured", "Out of the game", "falls back", "Lyon is dead"].filter((words) => !all.includes(words));
    expect(missing).toEqual([]);
  }, 60000);
});
