/**
 * The command layer: every change to a game is `runCommand(state, side, command, { die })`. It never changes the state it
 * is given. Dice come from the caller. SR is the series rules, WC the Wilson's Creek battle rules; readings of ours are
 * numbered in docs/readings.md.
 */
import { distance } from "../rules/hex";
import * as om from "../rules/om";
import { brigadeById, COMPANIES, companyById, OFFICERS, officerById } from "../rules/roster";
import * as t from "../rules/tables";
import * as tm from "../rules/tm";
import { d10, other, pick, SIDE_NAME, SIDES, type Die, type Hex, type MapId, type Side } from "../rules/types";

export type Options = { setup: "free" | "history"; /** "turn" only in games begun before the owner's ruling of 2026-12-30. */ objectives: "turn" | "end" };
export type Entry = { text: string; side?: Side; /** Only this side may read it. */ only?: Side; head?: boolean };
export type Phase = "setup" | "moment" | "pool" | "bid" | "march" | "battles" | "battle" | "retreat" | "over";
export type Area = { ids: string[]; done: boolean };

/** What is being done, one step after another; it stops when a player has something to decide. */
export type Todo =
  | { t: "test"; co: string; why: string; extra: number; fail: "token" | "reserve"; key?: string; need?: number; left?: number; rally?: true }
  | { t: "charge"; at: "attack" | "defend" | "table"; pair: [string, string] }
  | { t: "officer"; of: string }
  | { t: "after"; pairs: [string, string][] }
  | { t: "end" }
  | { t: "round" };
export type Ask =
  | { kind: "reroll"; side: Side; test: Extract<Todo, { t: "test" }>; rolled: number; need: number; officer: string; left: number }
  | { kind: "charge"; side: Side; pairs: [string, string][]; /** Every pair still side by side, for the other side's turn to charge. */ close: [string, string][]; second: boolean }
  | { kind: "wound"; side: Side; officers: string[]; test: boolean };

export interface Battle extends tm.Field {
  area: number;
  markers: string[];
  attacker: Side;
  step: "edge" | "commit" | "place" | "act" | "move" | "fire";
  /** The defender's edge; the attacker's is the one opposite (reading 20). */
  edge: number | null;
  focus: Record<Side, t.Focus | null>;
  /** The companies each side sends to the field; the rest wait in reserve. */
  field: Record<Side, string[] | null>;
  placed: Record<Side, boolean>;
  rounds: number;
  round: number;
  acts: number;
  passes: number;
  init: Side;
  art: Record<Side, number>;
  acting: { cos: string[]; free: boolean } | null;
  todo: Todo[];
  ask: Ask | null;
  results: Record<string, boolean>;
  /** Companies of each side forced into reserve or out of the game in this battle. */
  forced: Record<Side, string[]>;
  captured: Record<Side, number>;
  cavalry: boolean;
}

export interface State {
  v: 1;
  /** Commands taken. */
  n: number;
  options: Options;
  turn: number;
  phase: Phase;
  ready: Record<Side, boolean>;
  markers: om.Marker[];
  /** Companies and officers out of the game. */
  lost: string[];
  lostOfficers: string[];
  fatigue: Record<Side, number>;
  vp: Record<Side, number>;
  tally: { side: Side; vp: number; why: string; turn: number }[];
  lyon: "alive" | "wounded" | "dead";
  /** Lyon died off the tactical map: his brigade tests when it next fights (WC 4.1(c)). */
  lyonDue: boolean;
  sturgis: boolean;
  moment: { id: t.MomentId; roll: number } | null;
  /** A Moment's choice still open, and the markers it has moved. */
  choice: { side: Side; left: number; used: string[] } | null;
  pool: Record<Side, number | null>;
  bids: Record<Side, number | null>;
  ties: number;
  drawer: Side | null;
  free: boolean;
  areas: Area[];
  offer: { area: number; side: Side; second: boolean } | null;
  bonus: Record<Side, number>;
  battle: Battle | null;
  retreat: { ids: string[]; side: Side; area: number } | null;
  /** What each side's officers do with a failed test: ask, always try again, or never. */
  auto: Record<Side, "ask" | "always" | "never">;
  log: Entry[];
  result: { winner: Side | null; text: string } | null;
}

export type Command = { name: string; args?: Record<string, unknown> };
export type Outcome = { state: State; error?: string; rolled: boolean };

const two = <T,>(make: (side: Side) => T): Record<Side, T> => ({ usa: make("usa"), csa: make("csa") });
export const DEFAULTS: Options = { setup: "free", objectives: "end" };

/** A new game. `order` shuffles the markers' names, so that nothing in them tells a brigade from a distraction. */
export function newGame(options: Partial<Options> = {}, order: () => number = () => 0): State {
  const o = { ...DEFAULTS, ...options };
  const markers = SIDES.flatMap((side) => {
    const names = om.START[side].map((_, i) => ({ id: `${side}${i + 1}`, at: order() })).sort((x, y) => x.at - y.at).map((x) => x.id);
    return om.START[side].map(([unit, back, history, free], i): om.Marker => ({ id: names[i], side, unit, back, at: o.setup === "history" ? history : free, shown: false }));
  });
  return {
    v: 1, n: 0, options: o, turn: 1, phase: "setup", ready: two(() => false), markers, lost: [], lostOfficers: [], fatigue: two(() => 0), vp: two(() => 0), tally: [],
    lyon: "alive", lyonDue: false, sturgis: false, moment: null, choice: null, pool: two(() => null), bids: two(() => null), ties: 0, drawer: null, free: false, areas: [], offer: null,
    bonus: two(() => 0), battle: null, retreat: null, auto: two(() => "ask" as const),
    log: [{ text: "Wilson's Creek, August 10, 1861. Both sides place their markers.", head: true }], result: null,
  };
}

export const marker = (s: State, id: unknown): om.Marker | undefined => s.markers.find((m) => m.id === id);
export const markerName = (m: om.Marker): string => (m.unit ? `${brigadeById.get(m.unit)!.name} (${brigadeById.get(m.unit)!.commander})` : m.unit === null ? "a distraction" : "a marker");
export const coName = (id: string): string => companyById.get(id)!.name;
export const ofName = (id: string): string => officerById.get(id)!.name;
export const aliveOf = (s: State, brigade: string): string[] => COMPANIES.filter((c) => c.brigade === brigade && !s.lost.includes(c.id)).map((c) => c.id);
/** The companies a side brings to a battle. */
export const present = (s: State, b: Battle, side: Side): string[] => b.markers.flatMap((id) => { const m = marker(s, id); return m?.side === side && m.unit ? aliveOf(s, m.unit) : []; });
export const defender = (b: Battle): Side => other(b.attacker);
export const ownEdge = (b: Battle, side: Side): number => (side === b.attacker ? (b.edge! + 2) % 4 : b.edge!);
/** What bears on every company's morale in the battle now. */
export function weather(s: State): tm.Weather {
  return { penalty: two((side) => t.fatiguePenalty(s.fatigue[side])), art: s.battle?.art ?? two(() => 0), bonus: s.bonus, moment: s.moment?.id ?? null, turn: s.turn };
}
/** What an officer's Command Influence is now: 1 in the 1st Brigade once Lyon is dead (WC 4.1(c)(2)). */
export const influence = (s: State, of: string): number => (s.lyon === "dead" && officerById.get(of)!.brigade === "1B" ? 1 : officerById.get(of)!.rating);
/** The officer whose re-rolls a company would use: the best unwounded one in range (SR 3.6(a)(1)(B)). */
export function rallier(s: State, b: Battle, co: string): string | null {
  const able = tm.inCommand(b, co).filter((id) => !b.ofs[id].wounded);
  return able.sort((x, y) => influence(s, y) - influence(s, x))[0] ?? null;
}
/** Marches a side may make with this marker now. */
export function marchesFor(s: State, m: om.Marker): Map<Hex, om.March> {
  if (s.turn === 1 && m.unit === "2B") return new Map();
  return om.marches(s.markers, m);
}
/** The hexes a Moment lets this marker go to. */
export function momentHexes(s: State, m: om.Marker): Hex[] {
  if (!s.choice || s.choice.side !== m.side || s.choice.used.includes(m.id) || !m.at) return [];
  if (s.turn === 1 && m.unit === "2B") return [];
  const taken = new Set(s.markers.map((x) => x.at));
  switch (s.moment?.id) {
    case "shadow": return om.shifts(s.markers, m, 2, "closer");
    case "official": return om.shifts(s.markers, m, 1, "closer");
    case "concern": return om.shifts(s.markers, m, 1, "further");
    case "retreat": return om.towardEdge(s.markers, m);
    case "contact": {
      const foe = [...om.enemies(s.markers, m.side)];
      return om.OM_HEXES.filter((h) => !taken.has(h) && foe.some((x) => distance(h, x) <= 4));
    }
    default: return [];
  }
}

class Refused extends Error {}
const refuse = (text: string): never => { throw new Refused(text); };

/** One command's work on its own copy of the state. */
class Run {
  /** A die was rolled or something hidden was seen: the command cannot be taken back. */
  rolled = false;
  constructor(readonly s: State, readonly side: Side, private readonly roll6: Die) {}

  die = (): number => { this.rolled = true; return this.roll6(); };
  ten = (): number => d10(this.die);
  say(text: string, side?: Side, only?: Side) { this.s.log.push({ text, ...(side ? { side } : {}), ...(only ? { only } : {}) }); }
  head(text: string) { this.s.log.push({ text, head: true }); }
  score(side: Side, vp: number, why: string) {
    this.s.vp[side] += vp;
    this.s.tally.push({ side, vp, why, turn: this.s.turn });
    this.say(`${vp} VP to the ${SIDE_NAME[side]}: ${why}.`, side);
  }
  tire(side: Side, n: number, why: string) {
    if (!n) return;
    this.s.fatigue[side] = Math.max(0, this.s.fatigue[side] + n);
    this.say(`${SIDE_NAME[side]} fatigue ${n > 0 ? "+" : "−"}${Math.abs(n)}, now ${this.s.fatigue[side]} (${why}).`, side);
  }

  // ---------- the turn on the operational map ----------

  /** SR 2.9: markers next to an enemy turn up, distractions leave the map, and those no longer next to one turn down. */
  reveal() {
    const s = this.s;
    const met = s.markers.filter((m) => m.at && om.locked(s.markers, m));
    for (const m of met) {
      if (m.shown) continue;
      m.shown = true;
      this.rolled = true; // Something was seen: the move is not taken back.
      this.say(m.unit ? `Turned up: ${markerName(m)}.` : `Turned up: a ${SIDE_NAME[m.side]} distraction. It leaves the map.`, m.side);
    }
    s.markers = s.markers.filter((m) => !(m.shown && m.unit === null));
    for (const m of s.markers) m.shown = om.locked(s.markers, m);
  }
  startTurn() {
    const s = this.s;
    s.moment = null; s.choice = null; s.pool = two(() => null); s.bids = two(() => null); s.ties = 0; s.drawer = null; s.areas = []; s.offer = null; s.bonus = two(() => 0);
    for (const m of s.markers) delete m.seen;
    this.head(`Turn ${s.turn}, ${t.TURN_TIME[s.turn]}`);
    const roll = this.ten() * 10 + this.ten();
    let id = t.momentFor(s.turn, roll);
    if (id === "lyon" && s.lyon === "dead") id = "smoke";
    s.moment = { id, roll };
    this.say(`Moment (${String(roll).padStart(2, "0")}): ${t.MOMENTS[id].name}. ${t.MOMENTS[id].text}`);
    s.phase = "moment";
    const choose = (side: Side, left: number) => { s.choice = { side, left, used: [] }; };
    if (id === "shadow") choose("usa", 5);
    else if (id === "contact" || id === "official" || id === "retreat" || id === "ghastly") choose("usa", 1);
    else if (id === "concern") choose("csa", 1);
    else if (id === "sigel") {
      const foe = om.enemies(s.markers, "csa");
      this.tire("csa", s.markers.filter((m) => m.side === "csa" && m.unit && om.nextTo(m.at!, foe)).length, "Sigel Attacks");
    } else if (id === "illness") this.tire("csa", 2, "Sudden Illness");
    else if (id === "nice") this.tire("csa", -Math.min(1, s.fatigue.csa), "Nice Shot");
    else if (id === "lyon") {
      const fell = this.ten();
      this.say(`Lyon: rolled ${fell}. ${fell <= 8 ? "He is killed." : "He keeps the field."}`, "usa");
      if (fell <= 8) this.lyonDies(false);
    } else if (id === "sturgis") {
      if (s.lyon === "dead") this.tire("usa", -Math.min(1, s.fatigue.usa), "Sturgis Takes Command");
      else s.lyon = "wounded";
    }
    this.momentGoes();
  }
  /** Goes on once the Moment's choice is made, or when nothing is left to choose. */
  momentGoes() {
    const s = this.s;
    const c = s.choice;
    if (c && c.left > 0) {
      const able = s.moment!.id === "ghastly" ? s.markers.some((m) => m.side === "csa" && !m.shown) : s.markers.some((m) => m.side === c.side && momentHexes(s, m).length);
      if (able) return;
    }
    s.choice = null;
    s.phase = "pool";
  }
  startInitiative() {
    const s = this.s;
    if (s.sturgis) {
      s.sturgis = false;
      this.tire("usa", -Math.min(1, s.fatigue.usa), "Sturgis takes the army in hand");
    }
    if (s.turn === 1) {
      this.say("The Union has the initiative on Turn 1.", "usa");
      this.march("usa", true);
    } else { s.phase = "bid"; s.bids = two(() => null); }
  }
  bidding() {
    const s = this.s;
    const bid = two((side) => s.bids[side]!);
    for (const side of SIDES) this.tire(side, bid[side], "bid for the initiative");
    const roll = two(() => this.ten());
    const sum = two((side) => roll[side] + bid[side]);
    this.say(`Initiative: Union ${roll.usa} + ${bid.usa} = ${sum.usa}, Confederate ${roll.csa} + ${bid.csa} = ${sum.csa}.`);
    if (sum.usa === sum.csa) {
      s.ties++;
      if (s.ties < 3) { this.say("A tie: both bid again."); s.bids = two(() => null); return; }
      const side = SIDES[pick(2, this.die)];
      this.say(`The third tie running. The ${SIDE_NAME[side]} side wins the draw.`, side);
      this.march(side, true);
      return;
    }
    const side = sum.usa > sum.csa ? "usa" : "csa";
    this.say(`The ${SIDE_NAME[side]} side goes first.`, side);
    this.march(side, true);
  }
  /** One Activation Marker is out of the pool: `side` moves a marker. */
  march(side: Side, free: boolean) {
    const s = this.s;
    s.phase = "march"; s.drawer = side; s.free = free;
    s.pool[side]!--;
    if (!free) this.tire(side, 1, "an activation");
    if (s.moment?.id === "exhaustion" || (s.moment?.id === "whipped" && side === "csa")) this.tire(side, 1, t.MOMENTS[s.moment.id].name);
    // With nothing on the map able to move, the activation is spent.
    if (!s.markers.some((m) => m.side === side && marchesFor(s, m).size)) {
      this.say(`No ${SIDE_NAME[side]} marker can move.`, side);
      this.draw();
    }
  }
  draw() {
    const s = this.s;
    const left = s.pool.usa! + s.pool.csa!;
    if (left) {
      const side = pick(left, this.die) < s.pool.usa! ? "usa" : "csa";
      this.say(`Drawn from the pool: ${SIDE_NAME[side]}.`, side);
      this.march(side, false);
      return;
    }
    s.areas = om.areas(s.markers).map((ids) => ({ ids, done: false }));
    for (const side of SIDES) this.say(`${SIDE_NAME[side]} fatigue ${s.fatigue[side]}, ${t.fatigueName(s.fatigue[side])}: ${t.fatiguePenalty(s.fatigue[side]) ? `−${t.fatiguePenalty(s.fatigue[side])} morale` : "no penalty"}.`, side);
    this.nextArea();
  }
  /** SR 3.1(c): the player who drew the last marker chooses first whether to attack, then the other. */
  nextArea() {
    const s = this.s;
    s.battle = null; s.retreat = null;
    // A retreat may have carried markers out of an area still to be fought over, or left it empty.
    const area = s.areas.findIndex((a) => {
      if (a.done) return false;
      a.ids = om.areas(s.markers.filter((m) => a.ids.includes(m.id)))[0] ?? [];
      a.done = !a.ids.length;
      return !a.done;
    });
    if (area < 0) { this.endTurn(); return; }
    s.phase = "battles";
    s.offer = { area, side: s.drawer!, second: false };
  }
  endTurn() {
    const s = this.s;
    s.offer = null;
    if (s.options.objectives === "turn" || s.turn === 4) this.objectives();
    const sigel = s.markers.find((m) => m.unit === "2B");
    if (s.turn === 2 && sigel) {
      const roll = this.ten();
      this.say(`Sigel's collapse: rolled ${roll}, on a 6 or higher his men take the 3rd Louisiana for the 1st Iowa. ${roll >= 6 ? "They do." : "They are not deceived."}`, "usa");
      if (roll >= 6) {
        const left = aliveOf(s, "2B");
        for (let n = Math.ceil(left.length / 2); n > 0; n--) {
          const [gone] = left.splice(pick(left.length, this.die), 1);
          s.lost.push(gone);
          this.say(`${coName(gone)} runs, and is out of the game.`, "usa");
        }
        this.cull();
      }
    }
    if (s.turn === 4) { this.finish(); return; }
    for (const side of SIDES) this.tire(side, -Math.min(2, s.fatigue[side]), "a new turn");
    s.turn++;
    this.reveal();
    this.startTurn();
  }
  /** WC 6.0: scored once, after Turn 4 (the owner's ruling, reading 3). Only real brigades hold or contest an objective (reading 33). */
  objectives() {
    const real = this.s.markers.filter((m) => m.unit && m.at);
    const held = (hexes: Hex[]) => real.some((m) => m.side === "usa" && hexes.includes(m.at!)) && !real.some((m) => m.side === "csa" && hexes.some((h) => distance(h, m.at!) <= 2));
    if (held(om.BLOODY_HILL)) this.score("usa", 4, "Bloody Hill held");
    if (held(om.THE_CENTER)) this.score("usa", 7, "the Center held");
  }
  finish() {
    const s = this.s;
    const union = s.markers.filter((m) => m.side === "usa" && m.unit);
    if (union.length && union.every((m) => om.atNorthEdge(m.at!))) this.score("usa", 4, "the Fighting Retreat, every brigade at the northern edge");
    else this.score("csa", 2, "no Union Fighting Retreat");
    const lead = s.vp.usa - s.vp.csa;
    const winner = lead >= 5 ? "usa" : lead <= -5 ? "csa" : null;
    s.phase = "over";
    s.result = { winner, text: winner ? `${SIDE_NAME[winner]} victory` : "A draw" };
    this.head(`${s.result.text}: Union ${s.vp.usa} VP, Confederate ${s.vp.csa} VP`);
  }
  /** Brigades with nobody left leave the map (WC 6.0: Sigel Routed). */
  cull() {
    const s = this.s;
    for (const m of s.markers.filter((x) => x.unit && !aliveOf(s, x.unit!).length)) {
      this.say(`${markerName(m)} is destroyed.`, m.side);
      if (m.unit === "2B") this.score("csa", 2, "Sigel routed");
    }
    s.markers = s.markers.filter((m) => !m.unit || aliveOf(s, m.unit).length);
  }

  // ---------- a battle on a tactical map ----------

  get b(): Battle { return this.s.battle!; }
  startBattle(attacker: Side) {
    const s = this.s;
    const area = s.offer!.area;
    const ids = s.areas[area].ids;
    s.offer = null;
    s.phase = "battle";
    const map: MapId = om.battlefield(ids.map((id) => marker(s, id)!.at!));
    const focus = two((side) => {
      const roll = this.ten();
      const f = t.focusFor(roll);
      this.say(`Your Battle Focus (${roll}): ${t.FOCUS[f].name}. ${t.FOCUS[f].how}`, side, side);
      return f as t.Focus | null;
    });
    s.battle = {
      area, markers: ids, attacker, map, step: "edge", edge: null, focus, field: two(() => null), placed: two(() => false), rounds: 0, round: 0, acts: 0, passes: 0, init: attacker,
      art: two(() => 0), acting: null, todo: [], ask: null, results: {}, cos: {}, ofs: {}, forced: two(() => []), captured: two(() => 0), cavalry: false,
    };
    const b = s.battle;
    for (const side of SIDES) for (const co of present(s, b, side)) b.cos[co] = { at: null, where: "reserve", ready: true, rally: false, quick: false };
    for (const o of OFFICERS) if (!s.lostOfficers.includes(o.id) && Object.keys(b.cos).some((co) => companyById.get(co)!.officer === o.id)) b.ofs[o.id] = { at: null, wounded: false, captured: false };
    this.head(`Battle: ${tm.MAP_NAME[map]}`);
    this.say(`The ${SIDE_NAME[attacker]} side attacks. ${SIDES.map((side) => `${SIDE_NAME[side]}: ${ids.map((id) => marker(s, id)!).filter((m) => m.side === side).map((m) => brigadeById.get(m.unit!)!.name).join(", ")}, ${present(s, b, side).length} companies`).join(". ")}.`, attacker);
  }
  officers() {
    const b = this.b;
    // An unwounded officer goes with a company of their own, or the nearest friend, and waits beside the map if there is none.
    for (const [id, o] of Object.entries(b.ofs)) {
      if (o.captured || (o.wounded && o.at)) continue;
      const side = officerById.get(id)!.side;
      const here = tm.onMap(b, side);
      if (o.at && here.some((co) => b.cos[co].at === o.at)) continue;
      const own = here.filter((co) => companyById.get(co)!.officer === id);
      const from = o.at;
      const best = own[0] ?? (from ? here.sort((x, y) => distance(b.cos[x].at!, from) - distance(b.cos[y].at!, from))[0] : undefined);
      o.at = best ? b.cos[best].at : null;
    }
  }
  /** SR 3.11: a wounded officer with an enemy beside them and no friend is taken, and the captors' fatigue drops a level. */
  captures() {
    const s = this.s, b = this.b;
    for (const [id, o] of Object.entries(b.ofs)) {
      if (!o.wounded || o.captured || !o.at) continue;
      const side = officerById.get(id)!.side;
      const beside = (who: Side) => tm.onMap(b, who).some((co) => distance(b.cos[co].at!, o.at!) <= 1);
      if (!beside(other(side)) || beside(side)) continue;
      o.captured = true; o.at = null;
      b.captured[other(side)]++;
      s.lostOfficers.push(id);
      this.say(`${ofName(id)} is captured.`, other(side));
      const now = t.levelDown(s.fatigue[other(side)]);
      this.tire(other(side), now - s.fatigue[other(side)], `${ofName(id)} taken`);
    }
  }
  toReserve(co: string) {
    const b = this.b, f = b.cos[co], side = tm.sideOf(co);
    Object.assign(f, { at: null, where: "reserve", ready: false, rally: false, quick: false });
    if (!b.forced[side].includes(co)) b.forced[side].push(co);
    this.officers();
  }
  wound(of: string) {
    const o = this.b.ofs[of];
    if (o.wounded || o.captured) return;
    o.wounded = true;
    this.say(`${ofName(of)} is wounded.`, officerById.get(of)!.side);
  }
  testOfficer(of: string) {
    const o = this.b.ofs[of];
    if (!o || o.wounded || o.captured) return;
    const on = t.woundedOn(influence(this.s, of));
    const roll = this.ten();
    this.say(`${ofName(of)}: rolled ${roll}, wounded on ${on} or lower.`, officerById.get(of)!.side);
    if (roll <= on) this.wound(of);
  }
  lyonDies(inBattle: boolean) {
    const s = this.s;
    s.lyon = "dead"; s.sturgis = true;
    this.say("General Lyon is dead. Sturgis takes the army.", "usa");
    if (!inBattle) { s.lyonDue = true; return; }
    this.score("csa", 1, "Lyon killed");
    this.lyonTests();
  }
  /** WC 4.1(c)(1): every company of the 1st Brigade on the map tests at −1. */
  lyonTests() {
    this.s.lyonDue = false;
    this.b.todo.unshift(...tm.onMap(this.b, "usa").filter((co) => companyById.get(co)!.brigade === "1B").map((co): Todo => ({ t: "test", co, why: "Lyon's death", extra: -1, fail: "token" })));
  }

  startRound() {
    const s = this.s, b = this.b;
    b.round++; b.acts = 0; b.passes = 0; b.acting = null;
    const roll = two(() => this.ten());
    b.art = two((side) => t.artillery(side, roll[side]));
    const sign = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : "0");
    this.head(`Round ${b.round} of ${b.rounds}`);
    this.say(`Artillery: Union ${sign(b.art.usa)} (rolled ${roll.usa}), Confederate ${sign(b.art.csa)} (rolled ${roll.csa}).`);
    if (s.lyonDue && b.round === 1 && tm.onMap(b, "usa").some((co) => companyById.get(co)!.brigade === "1B")) this.lyonTests();
    this.initiative();
  }
  initiative() {
    const b = this.b;
    let u = 0, c = 0;
    while (u === c) { u = this.ten(); c = this.ten(); }
    b.init = u > c ? "usa" : "csa";
    b.passes = 0;
    this.say(`Initiative: Union ${u}, Confederate ${c}. ${SIDE_NAME[b.init]} to act.`, b.init);
    this.act();
  }
  canAct(side: Side): boolean {
    const b = this.b;
    return tm.onMap(b, side).length > 0 || (Object.keys(b.cos).some((co) => tm.sideOf(co) === side && b.cos[co].where === "reserve" && b.cos[co].ready) && tm.entries(b, side, ownEdge(b, side)).size > 0);
  }
  act() {
    const b = this.b;
    b.step = "act"; b.acting = null;
    if (!this.canAct(b.init)) this.pass();
  }
  pass() {
    const b = this.b;
    b.passes++;
    this.say(`${SIDE_NAME[b.init]} passes.`, b.init);
    if (b.passes >= 2) this.endRound();
    else { b.init = other(b.init); this.act(); }
  }
  /** SR 3.15: reserves test against their Starting Morale alone, then the rallying companies test. */
  endRound() {
    const b = this.b, s = this.s;
    b.acting = null;
    this.say("The round ends.");
    for (const co of Object.keys(b.cos)) {
      const f = b.cos[co];
      if (f.where !== "reserve" || f.ready) continue;
      const need = tm.startingMorale(b, co, s.turn);
      const roll = this.ten();
      if (roll <= need) f.ready = true;
      else { f.where = "out"; s.lost.push(co); }
      this.say(`${coName(co)} in reserve: rolled ${roll}, needs ${need} or lower. ${f.ready ? "Ready again." : "Out of the game."}`, tm.sideOf(co));
    }
    b.todo.push(...tm.onMap(b).filter((co) => b.cos[co].rally).map((co): Todo => ({ t: "test", co, why: "rallying", extra: 0, fail: "reserve", rally: true })), { t: "round" });
  }
  endActivation() {
    const b = this.b;
    if (b.acting && !b.acting.free) b.acts++;
    b.acting = null;
    if (SIDES.some((side) => !Object.keys(b.cos).some((co) => tm.sideOf(co) === side && b.cos[co].where !== "out" && (b.cos[co].where === "map" || b.cos[co].ready)))) { this.endRound(); return; }
    if (b.acts >= 4) this.endRound();
    else this.initiative();
  }

  /** Works through the steps until a player must decide. */
  drive() {
    while (this.s.phase === "battle" && this.s.battle && !this.b.ask && this.b.todo.length) this.step(this.b.todo.shift()!);
    if (this.s.phase === "battle" && this.s.battle) this.captures();
  }
  step(todo: Todo) {
    const s = this.s, b = this.b;
    switch (todo.t) {
      case "test": this.test(todo); break;
      case "charge": this.charge(todo); break;
      case "officer": this.testOfficer(todo.of); break;
      case "after": this.after(todo.pairs); break;
      case "end": this.endActivation(); break;
      case "round": {
        const gone = SIDES.some((side) => !Object.keys(b.cos).some((co) => tm.sideOf(co) === side && b.cos[co].where !== "out"));
        if (b.round >= b.rounds || gone) this.endBattle();
        else this.startRound();
        break;
      }
    }
    if (s.battle) this.captures();
  }

  /** SR 3.7: a Universal Morale Test. */
  test(todo: Extract<Todo, { t: "test" }>) {
    const s = this.s, b = this.b, f = b.cos[todo.co];
    if (f.where !== "map") return;
    const side = tm.sideOf(todo.co);
    // SR 3.9(a): a rallying company fails any test but the rally itself.
    if (f.rally && !todo.rally) {
      this.say(`${coName(todo.co)} (${todo.why}) was still rallying: it breaks to the reserve.`, side);
      this.settle(todo, false);
      return;
    }
    const need = todo.need ?? tm.total(tm.morale(b, todo.co, weather(s), todo.extra));
    const roll = this.ten();
    const pass = roll <= need;
    this.say(`${coName(todo.co)} (${todo.why}): rolled ${roll}, needs ${need} or lower. ${pass ? "Passed." : "Failed."}`, side);
    if (pass) { this.settle(todo, true); return; }
    this.again(todo, roll, need, rallier(s, b, todo.co), null);
  }
  /** Offers the officer's re-roll, or settles the failure. */
  again(todo: Extract<Todo, { t: "test" }>, rolled: number, need: number, officer: string | null, left: number | null) {
    const s = this.s, b = this.b, side = tm.sideOf(todo.co);
    const tries = officer ? (left ?? influence(s, officer)) : 0;
    if (!officer || tries <= 0 || b.ofs[officer].wounded || need < 0 || s.auto[side] === "never") { this.settle(todo, false); return; }
    if (s.auto[side] === "always") { this.reroll({ kind: "reroll", side, test: todo, rolled, need, officer, left: tries }); return; }
    b.ask = { kind: "reroll", side, test: todo, rolled, need, officer, left: tries };
  }
  reroll(ask: Extract<Ask, { kind: "reroll" }>) {
    const roll = this.ten();
    const pass = roll <= ask.need;
    this.say(`${ofName(ask.officer)} steadies ${coName(ask.test.co)}: rolled ${roll}, needs ${ask.need} or lower. ${pass ? "Passed." : "Failed."}`, ask.side);
    if (pass) { this.settle(ask.test, true); return; }
    // WC 4.1(a)(1): while Lyon lives, the 1st Brigade's failures test him in place of the officer.
    if (!this.testsLyon(ask.test.co)) this.testOfficer(ask.officer);
    this.again(ask.test, roll, ask.need, ask.officer, ask.left - 1);
  }
  testsLyon = (co: string): boolean => this.s.lyon === "alive" && companyById.get(co)!.brigade === "1B";
  settle(todo: Extract<Todo, { t: "test" }>, pass: boolean) {
    const b = this.b, f = b.cos[todo.co], side = tm.sideOf(todo.co);
    if (todo.key) b.results[todo.key] = pass;
    if (pass) {
      if (todo.rally) f.rally = false;
      return;
    }
    if (todo.fail === "reserve" || f.rally) {
      const beside = todo.key && !todo.rally ? this.beside(todo.co) : [];
      this.toReserve(todo.co);
      this.say(`${coName(todo.co)} falls back to the reserve.`, side);
      // SR 3.14(a)(2)(vi): a company driven off by a failed charge test shakes the friends beside it, one step (reading 8).
      b.todo.unshift(...beside.map((co): Todo => ({ t: "test", co, why: `${coName(todo.co)} breaking beside it`, extra: 0, fail: "reserve" })));
    } else {
      f.rally = true;
      this.say(`${coName(todo.co)} is rallying.`, side);
    }
    if (this.testsLyon(todo.co)) {
      const roll = this.ten();
      this.say(`Lyon, with the 1st Brigade: rolled ${roll}, killed on 5 or lower.`, "usa");
      if (roll <= 5) this.lyonDies(true);
    }
  }
  beside(co: string): string[] {
    const b = this.b, at = b.cos[co].at;
    return at ? tm.onMap(b, tm.sideOf(co)).filter((id) => id !== co && distance(b.cos[id].at!, at) === 1) : [];
  }

  /** After a move, or in place of one: is there anyone to fire on? */
  aim() {
    const b = this.b;
    this.officers();
    if (b.acting!.cos.some((co) => b.cos[co].where === "map" && tm.targets(b, co).length)) b.step = "fire";
    else b.todo.push({ t: "end" });
  }
  /** SR 3.14(a)(1): everyone in reach fires at once. The acting companies choose; the enemy fires back at the nearest of them. */
  volley(target: string | null) {
    const b = this.b;
    const mine = b.acting!.cos.filter((co) => b.cos[co].where === "map");
    const shots = new Map<string, number>();
    const pairs: [string, string][] = [];
    const near = (from: string, list: string[]) => [...list].sort((x, y) => distance(b.cos[x].at!, b.cos[from].at!) - distance(b.cos[y].at!, b.cos[from].at!))[0];
    const fire = (from: string, to: string) => {
      shots.set(to, (shots.get(to) ?? 0) + 1);
      const pair: [string, string] = mine.includes(from) ? [from, to] : [to, from];
      if (!pairs.some((p) => p[0] === pair[0] && p[1] === pair[1])) pairs.push(pair);
    };
    if (target)
      for (const co of mine) {
        const can = tm.targets(b, co);
        if (can.length) fire(co, can.includes(target) ? target : near(co, can));
      }
    for (const foe of tm.onMap(b, other(b.init))) {
      const can = tm.targets(b, foe).filter((co) => mine.includes(co));
      if (can.length) fire(foe, near(foe, can));
    }
    this.say(`Volley: ${pairs.map(([a, z]) => `${coName(a)} and ${coName(z)}`).join("; ")}.`, b.init);
    // Results come at once, so each needs what it needed before any of them (reading 12). One failure ends a company's tests.
    const w = weather(this.s);
    for (const [co, n] of shots) {
      const need = tm.total(tm.morale(b, co, w));
      for (let i = 0; i < n; i++) b.todo.push({ t: "test", co, why: n > 1 ? `volley ${i + 1} of ${n}` : "volley", extra: 0, fail: "token", need, key: `v:${co}` });
    }
    b.results = {};
    b.todo.push({ t: "after", pairs });
  }
  /** SR 3.14(a)(2): a charge may follow between two that fired and still stand side by side. */
  after(pairs: [string, string][]) {
    const b = this.b;
    b.results = {};
    const close = pairs.filter(([a, z]) => b.cos[a].where === "map" && b.cos[z].where === "map" && distance(b.cos[a].at!, b.cos[z].at!) === 1);
    this.offerCharge(b.init, close, false);
  }
  /** A rallying company would fail the charge's test unrolled (SR 3.9(a)), so it is not offered one. */
  offerCharge(side: Side, close: [string, string][], second: boolean) {
    const b = this.b;
    const pairs = close.filter(([a]) => !b.cos[a].rally);
    if (pairs.length) b.ask = { kind: "charge", side, pairs, close, second };
    else if (!second && close.length) this.offerCharge(other(side), close.map(([x, y]) => [y, x]), true);
    else b.todo.push({ t: "end" });
  }
  charge(todo: Extract<Todo, { t: "charge" }>) {
    const s = this.s, b = this.b;
    const [a, z] = todo.pair;
    if (todo.at === "attack") {
      if (!b.results.attack) { this.say("The charge fails.", tm.sideOf(a)); return; }
      b.todo.unshift({ t: "test", co: z, why: "receiving the charge", extra: 0, fail: "reserve", key: "defend" }, { t: "charge", at: "defend", pair: todo.pair });
      return;
    }
    if (b.cos[a].where !== "map") return;
    if (todo.at === "defend") {
      if (!b.results.defend || b.cos[z].where !== "map") { this.say("The charge carries the ground.", tm.sideOf(a)); return; }
      const lead = tm.startingMorale(b, a, s.turn) - tm.startingMorale(b, z, s.turn);
      const roll = this.ten();
      const result = t.chargeResult(roll + lead);
      this.say(`Both stand. Rolled ${roll}${lead ? ` ${lead > 0 ? "+" : "−"} ${Math.abs(lead)}` : ""}: ${t.CHARGE_NAME[result]}.`, tm.sideOf(a));
      const shaken = (co: string): Todo => ({ t: "test", co, why: t.CHARGE_NAME[result], extra: -1, fail: "token" });
      if (result === "disastrous") {
        const beside = this.beside(a);
        for (const of of tm.inCommand(b, a)) this.wound(of);
        this.toReserve(a);
        b.todo.unshift(...beside.map(shaken));
      } else if (result === "stubborn") this.chooseOfficer(tm.sideOf(a), a, false);
      else {
        const officers = tm.inCommand(b, z).filter((of) => !b.ofs[of].wounded);
        const friends = tm.onMap(b, tm.sideOf(z)).filter((co) => co !== z);
        if (result === "enough") this.chooseOfficer(tm.sideOf(a), z, true);
        this.toReserve(z);
        if (result === "providence") b.todo.unshift(...officers.map((of): Todo => ({ t: "officer", of })), ...friends.map(shaken));
      }
    }
  }
  /** The charging player names the officer of `co` who is wounded, or tested (WC 7.0(a)). */
  chooseOfficer(side: Side, co: string, test: boolean) {
    const b = this.b;
    const officers = tm.inCommand(b, co).filter((of) => !b.ofs[of].wounded);
    if (officers.length > 1) b.ask = { kind: "wound", side, officers, test };
    else if (officers.length) this.hurt(officers[0], test);
  }
  hurt(of: string, test: boolean) { if (test) this.testOfficer(of); else this.wound(of); }

  achieved(side: Side): boolean {
    const b = this.b, foe = other(side);
    const here = tm.onMap(b, side);
    switch (b.focus[side]) {
      case "hold": return here.length >= Math.ceil(b.field[side]!.length / 2);
      case "break": {
        const fielded = b.field[foe]!.length;
        return b.forced[foe].length >= Math.min(3, fielded);
      }
      case "drive": return here.some((co) => tm.depth(b.cos[co].at!, ownEdge(b, foe)) < 2);
      case "protect": return Object.entries(b.ofs).every(([id, o]) => officerById.get(id)!.side !== side || (!o.wounded && !o.captured && !!o.at));
      default: return b.captured[side] > 0;
    }
  }
  endBattle() {
    const s = this.s, b = this.b;
    this.head("The battle ends");
    const did = two((side) => this.achieved(side));
    s.bonus = two(() => 0);
    for (const side of SIDES) {
      const f = t.FOCUS[b.focus[side]!];
      if (did[side]) { this.score(side, f.vp, `Battle Focus, ${f.name}`); s.bonus[side] = f.bonus; }
      else this.say(`${SIDE_NAME[side]} Battle Focus, ${f.name}: not achieved.`, side);
    }
    // Who lost is not defined (reading 4): the side without its focus, else the one with the smaller share still standing.
    const share = two((side) => tm.onMap(b, side).length / Math.max(1, present(s, b, side).length + s.lost.filter((co) => b.cos[co] && tm.sideOf(co) === side).length));
    const loser = did.usa !== did.csa ? (did.usa ? "csa" : "usa") : share.usa === share.csa ? b.attacker : share.usa < share.csa ? "usa" : "csa";
    this.say(`The ${SIDE_NAME[loser]} side loses the field.`, other(loser));
    const area = b.area, markers = b.markers, attacker = b.attacker;
    this.cull();
    s.areas[area].done = true;
    s.battle = null;
    s.phase = "retreat";
    s.retreat = { ids: markers.filter((id) => marker(s, id)?.side === loser), side: other(attacker), area };
    this.retreatGoes();
  }
  retreatGoes() {
    const s = this.s, r = s.retreat!;
    while (r.ids.length) {
      const m = marker(s, r.ids[0])!;
      if (om.retreats(s.markers, m).length) return;
      this.say(`${markerName(m)} has nowhere to fall back to and stays.`, m.side);
      r.ids.shift();
    }
    this.nextArea();
  }

  // ---------- commands ----------

  run(command: Command) {
    const s = this.s, side = this.side, a = command.args ?? {};
    const mine = (id: unknown): om.Marker => { const m = marker(s, id); return m && m.side === side ? m : refuse("That marker is not yours."); };
    const phase = (p: Phase, text: string) => { if (s.phase !== p) refuse(text); };
    const own = (co: unknown): string => (typeof co === "string" && s.battle?.cos[co] && tm.sideOf(co) === side ? co : refuse("That company is not yours, or not in this battle."));
    const step = (...steps: Battle["step"][]) => {
      if (s.phase !== "battle" || !s.battle || s.battle.ask || !steps.includes(s.battle.step)) refuse("Not now.");
      return s.battle!;
    };
    const whole = (n: unknown, low: number, high: number): number => (Number.isInteger(n) && (n as number) >= low && (n as number) <= high ? (n as number) : refuse(`Choose a number from ${low} to ${high}.`));
    switch (command.name) {
      // Set-up (SR 2.3, WC 8.0)
      case "place": {
        phase("setup", "The set-up is over.");
        if (s.ready[side]) refuse("You have said you are ready.");
        if (s.options.setup === "history") refuse("This game starts from the historical set-up.");
        const m = mine(a.marker), to = String(a.to);
        if (m.unit !== null && !om.mayStart(m.unit!, side, to)) refuse(m.unit === "2B" ? "Sigel starts within 3 hexes of the southeastern edge." : side === "usa" ? "Lyon's brigades start within 5 hexes of the northern edge." : "The Confederates start within 2 hexes of the Wilson's Creek and Bloody Hill labels.");
        if (!om.inOm(to)) refuse("That hex is not in play.");
        const there = s.markers.find((x) => x.side === side && x.at === to);
        if (there) there.at = m.at;
        m.at = to;
        return;
      }
      case "ready": {
        phase("setup", "The set-up is over.");
        const free = s.options.setup === "free";
        const real = s.markers.filter((m) => m.side === side && m.unit);
        for (const m of s.markers.filter((x) => x.side === side)) {
          if (free && m.unit && !om.mayStart(m.unit, side, m.at!)) refuse(`${markerName(m)} is outside its set-up area.`);
          if (free && !m.unit && !real.some((r) => distance(r.at!, m.at!) === 1)) refuse("Each distraction starts next to a real brigade.");
        }
        s.ready[side] = true;
        this.say(`The ${SIDE_NAME[side]} side is in place.`, side);
        if (SIDES.every((x) => s.ready[x])) { this.reveal(); this.startTurn(); }
        return;
      }
      // A Moment's choice (WC 3)
      case "moment": {
        const c = s.choice;
        if (s.phase !== "moment" || !c || c.side !== side) return refuse("There is no Moment to act on.");
        if (a.done) {
          if (s.moment!.id === "concern") refuse("One marker must move away.");
          c.left = 0;
        } else if (s.moment!.id === "ghastly") {
          const m = marker(s, a.marker);
          if (!m || m.side === side || m.shown) return refuse("Choose a Confederate marker that is face down.");
          c.left = 0;
          this.rolled = true;
          if (m.unit) { m.seen = true; this.say(`Turned up: ${markerName(m)}.`, "csa"); }
          else { s.markers = s.markers.filter((x) => x !== m); this.say("Turned up: a Confederate distraction. It leaves the map.", "csa"); }
        } else {
          const m = mine(a.marker), to = String(a.to);
          if (!momentHexes(s, m).includes(to)) refuse("The Moment does not take that marker there.");
          m.at = to; c.left--; c.used.push(m.id);
          this.say(`${t.MOMENTS[s.moment!.id].name}: a ${SIDE_NAME[side]} marker moves.`, side);
          this.reveal();
        }
        this.momentGoes();
        return;
      }
      case "pool": {
        phase("pool", "The pool is made up at the start of a turn.");
        if (s.pool[side] !== null) refuse("Your markers are in the pool.");
        s.pool[side] = whole(a.n, 1, 8);
        this.say(`You put ${s.pool[side]} in the pool.`, side, side);
        if (SIDES.every((x) => s.pool[x] !== null)) this.startInitiative();
        return;
      }
      case "bid": {
        phase("bid", "There is nothing to bid for.");
        if (s.bids[side] !== null) refuse("Your bid is in.");
        s.bids[side] = whole(a.n, 0, 12);
        if (SIDES.every((x) => s.bids[x] !== null)) this.bidding();
        return;
      }
      case "march": {
        phase("march", "It is not time to march.");
        if (a.hold) { this.say(`The ${SIDE_NAME[side]} side holds its ground.`, side); this.draw(); return; }
        const m = mine(a.marker);
        const way = marchesFor(s, m).get(String(a.to));
        if (!way) return refuse(om.locked(s.markers, m) ? "A marker next to the enemy stays where it is." : "It cannot march there.");
        m.at = way.to;
        this.say(`A ${SIDE_NAME[side]} marker marches ${way.path.length - 1} ${way.path.length === 2 ? "hex" : "hexes"}${way.road ? " by road" : ""}.`, side);
        if (way.extended) this.tire(side, 1, "an Extended March");
        this.reveal();
        this.draw();
        return;
      }
      // Battles (SR 3)
      case "attack": {
        phase("battles", "There is no battle to offer.");
        this.startBattle(side);
        return;
      }
      case "decline": {
        phase("battles", "There is no battle to decline.");
        const o = s.offer!;
        this.say(`The ${SIDE_NAME[side]} side does not attack.`, side);
        if (o.second) { s.areas[o.area].done = true; this.nextArea(); }
        else s.offer = { ...o, side: other(side), second: true };
        return;
      }
      case "edge": {
        const b = step("edge");
        b.edge = whole(a.edge, 0, 3); b.step = "commit";
        this.say(`The defenders take the ${tm.EDGES[b.edge].toLowerCase()} edge.`, side);
        return;
      }
      case "commit": {
        const b = step("commit");
        if (b.field[side]) refuse("Your companies are chosen.");
        const field = Array.isArray(a.field) ? [...new Set(a.field)].map(own) : [];
        if (!field.length) refuse("Send at least one company to the field.");
        b.field[side] = field;
        if (SIDES.every((x) => b.field[x])) {
          b.step = "place";
          this.rolled = true;
          for (const x of SIDES) this.say(`${SIDE_NAME[x]}: ${b.field[x]!.length} on the field, ${present(s, b, x).length - b.field[x]!.length} in reserve.`, x);
        }
        return;
      }
      case "deploy": {
        const b = step("place");
        const where = (a.places ?? {}) as Record<string, unknown>;
        const list = b.field[side]!.map((co): [string, Hex] => [co, String(where[co])]);
        const foe = side === b.attacker ? [...tm.occupied(b, other(side)).keys()] : null;
        for (const [co, h] of list) if (!tm.mayPlace(h, ownEdge(b, side), foe)) refuse(`${coName(co)} cannot start there.`);
        if (new Set(list.map(([, h]) => h)).size < list.length) refuse("Two companies may not share a hex.");
        for (const [co, h] of list) Object.assign(b.cos[co], { at: h, where: "map" });
        b.placed[side] = true;
        this.officers();
        this.say(`The ${SIDE_NAME[side]} side forms up.`, side);
        if (SIDES.every((x) => b.placed[x])) {
          const roll = this.ten();
          b.rounds = roll + 3;
          this.say(`The battle lasts ${b.rounds} rounds (rolled ${roll}, plus 3).`);
          this.startRound();
        }
        return;
      }
      case "activate": {
        const b = step("act"), co = own(a.co);
        const f = b.cos[co];
        const free = !!a.free;
        if (free && !(side === "csa" && s.moment?.id === "cavalry" && !b.cavalry)) refuse("There is no free activation.");
        if (f.where === "reserve") {
          if (!f.ready) refuse("It is not ready to come back.");
          if (!tm.entries(b, side, ownEdge(b, side)).size) refuse("There is no edge it can come in from.");
        } else if (f.where !== "map") refuse("It is out of the game.");
        b.acting = { cos: [co], free };
        b.passes = 0;
        if (free) { b.cavalry = true; this.say(`Cavalry Charge: ${coName(co)} acts free, with no test.`, side); }
        if (f.where === "reserve" || free) { b.step = "move"; return; }
        b.results = {};
        b.todo.push({ t: "test", co, why: "to act", extra: 0, fail: "token", key: "v:act" });
        b.step = "move";
        this.drive();
        this.acted();
        return;
      }
      case "line": {
        const b = step("act");
        const line = tm.lines(b, side).find((l) => l.includes(String(a.co)));
        if (!line) return refuse("Only companies in an unbroken line within 2 hexes of the enemy move as one.");
        const to = a.way === null || a.way === undefined ? {} : tm.lineMove(b, line, whole(a.way, 0, 5));
        if (!to) return refuse("The whole line cannot move that way.");
        for (const co of line) { if (to[co]) b.cos[co].at = to[co]; b.cos[co].quick = false; }
        for (const [id, o] of Object.entries(b.ofs)) if (o.at && !o.wounded && officerById.get(id)!.side === side && !tm.onMap(b, side).some((co) => b.cos[co].at === o.at)) o.at = null;
        b.acting = { cos: line, free: false };
        b.passes = 0;
        this.say(`${line.length} companies ${Object.keys(to).length ? "move as one line" : "stand as one line"}: ${line.map(coName).join(", ")}.`, side);
        this.regroup(line);
        this.aim();
        this.drive();
        return;
      }
      case "pass": { step("act"); this.pass(); this.drive(); return; }
      case "move": {
        const b = step("move"), co = b.acting!.cos[0], f = b.cos[co];
        const entering = f.where === "reserve";
        const to = a.to === null || a.to === undefined ? null : String(a.to);
        if (!to) {
          if (entering) refuse("Choose where it comes onto the map.");
          f.quick = false;
          this.say(`${coName(co)} holds.`, side);
        } else {
          const way = (entering ? tm.entries(b, side, ownEdge(b, side)) : tm.moves(b, co)).get(to);
          if (!way) return refuse("It cannot get there.");
          const from = f.at;
          Object.assign(f, { at: way.to, where: "map", quick: way.quick });
          for (const [id, o] of Object.entries(b.ofs)) if (from && o.at === from && !o.wounded && officerById.get(id)!.side === side) o.at = way.to;
          this.say(entering ? `${coName(co)} comes onto the map.` : `${coName(co)} moves ${way.path.length - 1} ${way.path.length === 2 ? "hex" : "hexes"}${way.quick ? " at the Double-Quick: its morale is halved" : ""}.`, side);
        }
        this.officers();
        this.captures();
        this.aim();
        this.drive();
        return;
      }
      case "fire": {
        const b = step("fire");
        const target = a.target === null || a.target === undefined ? null : String(a.target);
        if (target && !b.acting!.cos.some((co) => b.cos[co].where === "map" && tm.targets(b, co).includes(target))) refuse("That company is not in reach and in sight.");
        this.volley(target);
        this.drive();
        return;
      }
      case "answer": {
        const b = s.battle, ask = b?.ask;
        if (!b || !ask || ask.side !== side) return refuse("There is nothing to answer.");
        if (ask.kind === "reroll") {
          b.ask = null;
          if (a.again) this.reroll(ask);
          else this.settle(ask.test, false);
        } else if (ask.kind === "charge") {
          const pair = ask.pairs.find((p) => p[0] === a.from && p[1] === a.at);
          if (a.from && !pair) refuse("Those two cannot charge.");
          b.ask = null;
          if (pair) {
            this.say(`${coName(pair[0])} charges ${coName(pair[1])}.`, side);
            b.results = {};
            b.todo.push({ t: "test", co: pair[0], why: "the charge", extra: 0, fail: "reserve", key: "attack" }, { t: "charge", at: "attack", pair }, { t: "end" });
          } else if (!ask.second) this.offerCharge(other(side), ask.close.map(([x, y]) => [y, x]), true);
          else b.todo.push({ t: "end" });
        } else {
          if (!ask.officers.includes(String(a.officer))) refuse("Choose one of those officers.");
          b.ask = null;
          this.hurt(String(a.officer), ask.test);
        }
        this.drive();
        this.acted();
        return;
      }
      case "retreat": {
        const r = s.retreat;
        if (s.phase !== "retreat" || !r) return refuse("Nobody is falling back.");
        const m = marker(s, r.ids[0])!;
        if (!om.retreats(s.markers, m).includes(String(a.to))) refuse("It cannot fall back there.");
        m.at = String(a.to);
        r.ids.shift();
        this.say(`${markerName(m)} falls back.`, m.side);
        this.reveal();
        this.retreatGoes();
        return;
      }
      default: refuse("There is no such command.");
    }
  }
  /** Officers of a line that has moved go with it. */
  regroup(line: string[]) {
    const b = this.b, side = tm.sideOf(line[0]);
    for (const [id, o] of Object.entries(b.ofs)) {
      if (o.at || o.wounded || o.captured || officerById.get(id)!.side !== side) continue;
      const own = line.find((co) => companyById.get(co)!.officer === id) ?? line[0];
      o.at = b.cos[own].at;
    }
  }
  /** A failed activation test ends the activation (SR 3.8(a)(2)). */
  acted() {
    const b = this.s.battle;
    if (!b || this.s.phase !== "battle" || b.ask || b.step !== "move" || b.results["v:act"] !== false) return;
    b.results = {};
    b.todo.push({ t: "end" });
    this.drive();
  }
}

/** The sides the game waits on now. */
export function waitingFor(s: State): Side[] {
  switch (s.phase) {
    case "setup": return SIDES.filter((x) => !s.ready[x]);
    case "moment": return s.choice ? [s.choice.side] : [];
    case "pool": return SIDES.filter((x) => s.pool[x] === null);
    case "bid": return SIDES.filter((x) => s.bids[x] === null);
    case "march": return [s.drawer!];
    case "battles": return [s.offer!.side];
    case "retreat": return [s.retreat!.side];
    case "over": return [];
    case "battle": {
      const b = s.battle!;
      if (b.ask) return [b.ask.side];
      if (b.step === "edge") return [defender(b)];
      if (b.step === "commit") return SIDES.filter((x) => !b.field[x]);
      if (b.step === "place") return [b.placed[defender(b)] ? b.attacker : defender(b)];
      return [b.init];
    }
  }
}

export function runCommand(state: State, side: Side, command: Command, { die }: { die: Die }): Outcome {
  // How a side's officers answer a failed test may be set at any time.
  if (command.name === "auto") {
    const how = command.args?.how;
    if (how !== "ask" && how !== "always" && how !== "never") return { state, error: "Choose ask, always or never.", rolled: false };
    return { state: { ...state, auto: { ...state.auto, [side]: how } }, rolled: false };
  }
  const waiting = waitingFor(state);
  if (!waiting.includes(side)) return { state, error: waiting.length ? `Waiting for the ${waiting.map((x) => SIDE_NAME[x]).join(" and the ")} side.` : "The game is over.", rolled: false };
  const run = new Run(structuredClone(state), side, die);
  try {
    run.run(command);
  } catch (e) {
    if (e instanceof Refused) return { state, error: e.message, rolled: false };
    throw e;
  }
  run.s.n++;
  return { state: run.s, rolled: run.rolled };
}
