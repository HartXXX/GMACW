/**
 * Whose decision it is, what each player may see, and acting for a side: what the members site's games layer calls
 * (its lib/games/registry.js). The same code runs at one screen. Dice come from the caller.
 */
import { SIDE_NAME, SIDES, type Die, type Side } from "../rules/types";
import { TURN_TIME } from "../rules/tables";
import { DEFAULTS, defender, newGame, runCommand, waitingFor, type Command, type Options, type State } from "./session";

export { SIDES, SIDE_NAME };
/** The spectator's view (viewFor with no side) hides both sides' secrets: the site lets other members watch. */
export const SPECTATOR_VIEW = true;

declare const __BUILD__: string | undefined;
/** Which build of the rules the server runs. */
export const BUILD: string = typeof __BUILD__ === "string" ? __BUILD__ : "";

/** The starts the games room offers, and the optional rule beside them. */
export const STARTS: { id: Options["setup"]; title: string; blurb: string }[] = [
  { id: "free", title: "Wilson's Creek", blurb: "Each player places their own brigades and distractions in their set-up area." },
  { id: "history", title: "Wilson's Creek, historical set-up", blurb: "Every brigade starts where it stood at dawn on August 10, 1861." },
];
export const OPTION_RULES = [{ id: "end", title: "Score the ground once", blurb: "Bloody Hill and the Center score after the last turn only, in place of after every turn." }];

export type Stored = { v: 1; state: State; /** How long the log was at each side's last command. */ seen: Record<Side, number> };

export function create(options: Partial<Options> = {}, order?: () => number): Stored {
  return { v: 1, state: newGame({ ...DEFAULTS, ...options }, order), seen: { usa: 0, csa: 0 } };
}
/** A saved game brought up to date with what this build keeps. */
export const upgrade = (stored: Stored): Stored => stored;

export { waitingFor };

export type ActResult = { stored: Stored; error?: string; changed: boolean; rolled: boolean };
/** Runs a command for a side. Returns the same `stored` when nothing changed. */
export function act(stored: Stored, side: Side, command: Command, die: Die): ActResult {
  const out = runCommand(stored.state, side, command, { die });
  if (out.error) return { stored, error: out.error, changed: false, rolled: false };
  return { stored: { ...stored, state: out.state, seen: { ...stored.seen, [side]: out.state.log.length } }, changed: true, rolled: out.rolled };
}

/** Stands for a number the other player has set and this one may not know. */
export const HIDDEN = -1;
/** The game as a side may see it; with null, as anyone may. */
export function shownTo(s: State, side: Side | null): State {
  const veil = <T,>(of: Record<Side, T>, cover: (value: T) => T): Record<Side, T> => ({ usa: side === "usa" ? of.usa : cover(of.usa), csa: side === "csa" ? of.csa : cover(of.csa) });
  const number = (n: number | null) => (n === null ? null : HIDDEN);
  const b = s.battle;
  return {
    ...s,
    markers: s.markers.map((m) => (m.side === side || m.shown || m.seen || s.phase === "over" ? m : { id: m.id, side: m.side, back: m.back, at: m.at, shown: false })),
    // Where each side set its markers is seen once both are down (SR 2.3).
    ...(s.phase === "setup" ? { markers: s.markers.filter((m) => m.side === side) } : {}),
    pool: veil(s.pool, number),
    bids: veil(s.bids, number),
    auto: veil(s.auto, () => "ask"),
    log: s.log.filter((l) => !l.only || l.only === side || s.phase === "over"),
    battle: b && {
      ...b,
      focus: veil(b.focus, () => null),
      field: { usa: fieldSeen(s, "usa", side), csa: fieldSeen(s, "csa", side) },
    },
  };
}
/** The companies sent to the field are seen when they form up; before that, only that they are chosen. */
function fieldSeen(s: State, whose: Side, side: Side | null): string[] | null {
  const b = s.battle!;
  return whose === side || b.placed[whose] || !b.field[whose] ? b.field[whose] : [];
}

/** A fingerprint of what a seat is deciding on: a command made on an older version with the same one still stands. */
export function positionKey(s: State, side: Side): string {
  const waiting = waitingFor(s);
  if (!waiting.includes(side)) return `wait:${s.n}`;
  const at = `${s.turn}|${s.phase}`;
  if (s.phase === "setup") return `${at}|${s.markers.filter((m) => m.side === side).map((m) => m.id + m.at).join()}`;
  if (s.phase === "pool" || s.phase === "bid") return `${at}|${s.ties}|${s.fatigue[side]}`;
  if (s.phase === "battle" && s.battle!.step === "commit") return `${at}|${s.battle!.area}|commit`;
  return `${at}|${s.n}`;
}

export function viewFor(stored: Stored, side: Side | null) {
  const { state } = stored;
  const shown = shownTo(state, side);
  const seen = side ? state.log.slice(0, stored.seen[side]).filter((l) => !l.only || l.only === side).length : null;
  return { state: shown, you: side, waiting: waitingFor(state), seen, key: side ? positionKey(state, side) : `watch:${state.n}` };
}
export type View = ReturnType<typeof viewFor>;

const PHASE: Record<State["phase"], string> = {
  setup: "Set-up", moment: "Moment", pool: "Activation pool", bid: "Initiative", march: "Marches", battles: "Battles", battle: "Battle", retreat: "Falling back", over: "Finished",
};
export function summary(stored: Stored) {
  const s = stored.state;
  return {
    label: s.result ? `Wilson's Creek · ${s.result.text}, ${s.vp.usa}–${s.vp.csa}` : `Wilson's Creek · Turn ${s.turn}, ${TURN_TIME[s.turn]} · ${PHASE[s.phase]}`,
    phase: s.phase,
    winner: s.result?.winner ?? null,
    over: s.phase === "over",
  };
}
/** Where the game stands, for the site's restore points: a new key at each step of the turn. */
export function stage(stored: Stored) {
  const s = stored.state;
  return {
    key: `${s.turn}|${s.phase}|${s.battle ? `${s.battle.area}.${s.battle.round}` : ""}`,
    label: `${summary(stored).label}${s.battle?.round ? `, round ${s.battle.round}` : ""}`,
    quiet: !s.battle?.ask,
    note: [...s.log].reverse().find((l) => !l.only)?.text ?? "",
  };
}

export type Notice = { side: Side; kind: "decision" | "turn"; key: string; title: string; question: string; choices: { id: string; label: string }[] };
/** What a side is asked to do now, in a few words. */
export function task(s: State, side: Side): string {
  switch (s.phase) {
    case "setup": return "Place your markers";
    case "moment": return "Act on the Moment";
    case "pool": return "Choose your Activation Markers";
    case "bid": return "Bid for the initiative";
    case "march": return "March a marker";
    case "battles": return "Attack, or not";
    case "retreat": return "Choose where the beaten side falls back";
    case "over": return "The battle is over";
    case "battle": {
      const b = s.battle!;
      if (b.ask) return b.ask.kind === "reroll" ? "A test has failed: try again?" : b.ask.kind === "charge" ? "Charge, or not" : "Choose an officer";
      if (b.step === "edge") return "Choose your edge";
      if (b.step === "commit") return "Choose who takes the field";
      if (b.step === "place") return side === defender(b) ? "Form up your defense" : "Form up your attack";
      return b.step === "act" ? "Activate a company" : b.step === "move" ? "Move the company" : "Choose a target";
    }
  }
}
export function notices(stored: Stored): Notice[] {
  const s = stored.state;
  // One letter for each wait: the key holds still while the same side goes on deciding.
  const battle = s.battle ? `${s.battle.area}.${s.battle.round}.${s.battle.acts}.${s.battle.step === "commit"}` : "";
  return waitingFor(s).map((side) => ({ side, kind: "turn", key: `turn:${s.turn}.${s.phase}.${battle}.${s.phase === "march" ? s.n : ""}`, title: task(s, side), question: "", choices: [] }));
}
