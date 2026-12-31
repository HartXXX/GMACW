/**
 * The decision in front of a player: its words and buttons for the panel, the hexes it lights on the map, and what a tap
 * on the map means. Every choice ends in one command (src/engine/session.ts).
 */
import { useState, type ReactNode } from "react";
import type { Mark } from "./Board";
import { HIDDEN } from "./engine/server";
import { coName, defender, influence, marchesFor, markerName, momentHexes, ofName, ownEdge, present, weather, type State } from "./engine/session";
import * as om from "./rules/om";
import { distance } from "./rules/hex";
import { brigadeById, companyById, officerById } from "./rules/roster";
import * as t from "./rules/tables";
import * as tm from "./rules/tm";
import { other, SIDE_NAME, type Hex, type Side } from "./rules/types";

export type Send = (name: string, args?: Record<string, unknown>) => void;
export type StepView = { title: string; body: ReactNode; marks: Mark[]; selected: Hex | null; focus: Hex | null; lit: string[]; tap: (hex: Hex) => void; places?: Record<string, Hex> };

export const chance = (need: number): string => `${Math.max(0, Math.min(10, need + 1)) * 10}%`;
export const signed = (n: number): string => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : "0");
const s1 = (n: number, word: string): string => `${n} ${n === 1 ? word : /y$/.test(word) ? word.replace(/y$/, "ies") : /x$/.test(word) ? `${word}es` : `${word}s`}`;
const ARROWS = ["↑ Up", "↗ Up right", "↘ Down right", "↓ Down", "↙ Down left", "↖ Up left"];

/** A company's Current Morale, line by line. */
export function MoraleSum({ s, co, extra = 0 }: { s: State; co: string; extra?: number }) {
  const lines = tm.morale(s.battle!, co, weather(s), extra);
  const need = tm.total(lines);
  return (
    <table className="sum">
      <tbody>
        {lines.map((l, i) => <tr key={l.label}><td>{l.label}</td><td>{i ? signed(l.n) : l.n}</td></tr>)}
        <tr className="total"><td>Passes on {need < 0 ? "no roll" : need >= 9 ? "any roll" : `${need} or lower`}</td><td>{chance(need)}</td></tr>
      </tbody>
    </table>
  );
}
function CoCard({ s, co, children }: { s: State; co: string; children?: ReactNode }) {
  const f = s.battle!.cos[co];
  return (
    <div className="card">
      <img src={`art/${co}${f.where === "reserve" ? ".R" : ""}.webp`} alt="" width="58" height="58" />
      <span className="who">
        <b>{coName(co)}</b>
        <span className="note">{brigadeById.get(companyById.get(co)!.brigade)!.name}. Officer: {ofName(companyById.get(co)!.officer)}.</span>
        {children}
      </span>
    </div>
  );
}
const Buttons = ({ children }: { children: ReactNode }) => <div className="row">{children}</div>;

type Draft = { stage: string; pick: string | null; field: string[] | null; places: Record<string, Hex> | null };
const EMPTY: Draft = { stage: "", pick: null, field: null, places: null };

export function useStep(s: State, side: Side | null, send: Send): StepView {
  const b = s.battle;
  const stage = `${side}|${s.turn}|${s.phase}|${b ? `${b.area}|${b.step}|${b.round}|${b.acts}|${b.passes}|${b.init}` : ""}`;
  // A half-made choice belongs to its step, and is gone with it.
  const [draft, setDraft] = useState<Draft>(EMPTY);
  const { pick, field, places } = draft.stage === stage ? draft : EMPTY;
  const set = (part: Partial<Draft>) => setDraft((d) => ({ ...(d.stage === stage ? d : EMPTY), ...part, stage }));
  const setPick = (pick: string | null) => set({ pick });
  const setField = (field: string[]) => set({ field });
  const setPlaces = (places: Record<string, Hex> | null) => set({ places });

  const view: StepView = { title: "", body: null, marks: [], selected: null, focus: null, lit: [], tap: () => {} };
  const mark = (hexes: Iterable<Hex>, kind: Mark["kind"]) => view.marks.push(...[...hexes].map((hex) => ({ hex, kind })));
  const markerAt = (h: Hex) => s.markers.find((m) => m.at === h);
  const chosen = s.markers.find((m) => m.id === pick);
  if (!side) return view;

  switch (s.phase) {
    case "setup": {
      const fixed = s.options.setup === "history";
      const real = s.markers.filter((m) => m.side === side && m.unit);
      const legal = (m: om.Marker) => om.OM_HEXES.filter((h) => (m.unit ? om.mayStart(m.unit, side, h) : om.mayStart(null, side, h) || real.some((r) => distance(r.at!, h) === 1)) && !s.markers.some((x) => x.at === h));
      view.title = "Place your markers";
      if (chosen && !fixed) { view.selected = chosen.at; mark(chosen.unit ? legal(chosen) : om.OM_HEXES.filter((h) => real.some((r) => distance(r.at!, h) === 1) && !markerAt(h)), "move"); }
      else if (!fixed) mark(s.markers.map((m) => m.at!), "choice");
      view.body = (
        <>
          {fixed ? <p>The historical set-up is already on the map.</p> : <p>{chosen ? `Tap a green hex for ${markerName(chosen)}.` : "Tap a marker, then the hex it starts in. A distraction starts beside a real brigade."}</p>}
          <Buttons>
            <button className="main" onClick={() => send("ready")}>Everyone is in place</button>
            {chosen && <button onClick={() => setPick(null)}>Choose another</button>}
          </Buttons>
        </>
      );
      view.tap = (h) => {
        const there = markerAt(h);
        if (fixed) return;
        if (there) return setPick(there.id === pick ? null : there.id);
        if (chosen && view.marks.some((m) => m.hex === h)) { send("place", { marker: chosen.id, to: h }); setPick(null); }
      };
      return view;
    }
    case "moment": {
      const moment = t.MOMENTS[s.moment!.id], c = s.choice!;
      view.title = moment.name;
      const able = s.moment!.id === "ghastly" ? s.markers.filter((m) => m.side !== side && !m.shown) : s.markers.filter((m) => m.side === side && momentHexes(s, m).length);
      if (chosen && s.moment!.id !== "ghastly") { view.selected = chosen.at; mark(momentHexes(s, chosen), "move"); }
      else mark(able.map((m) => m.at!), "choice");
      view.body = (
        <>
          <p>{moment.text}</p>
          <p className="note">{chosen ? "Tap a green hex." : s.moment!.id === "ghastly" ? "Tap the marker to turn up." : `Tap a marker. ${c.left > 1 ? `You may still move ${c.left}.` : ""}`}</p>
          {s.moment!.id !== "concern" && <Buttons><button onClick={() => send("moment", { done: true })}>{c.used.length ? "That is all" : "Leave it"}</button></Buttons>}
        </>
      );
      view.tap = (h) => {
        const there = markerAt(h);
        if (there && able.includes(there)) return s.moment!.id === "ghastly" ? send("moment", { marker: there.id }) : setPick(there.id);
        if (chosen && view.marks.some((m) => m.hex === h)) { send("moment", { marker: chosen.id, to: h }); setPick(null); }
      };
      return view;
    }
    case "pool":
      view.title = "Activation Markers";
      view.body = (
        <>
          <p>How many go in the pool? Each one drawn moves a marker and costs 1 fatigue. Your fatigue is {s.fatigue[side]}.</p>
          <div className="numbers">{[1, 2, 3, 4, 5, 6, 7, 8].map((n) => <button key={n} onClick={() => send("pool", { n })}>{n}</button>)}</div>
          <p className="note">{s.pool[other(side)] === HIDDEN ? "The other side has chosen." : "Your number stays hidden from the other side."}</p>
        </>
      );
      return view;
    case "bid":
      view.title = "Bid for the initiative";
      view.body = (
        <>
          <p>Each point adds 1 to your roll and 1 to your fatigue, now {s.fatigue[side]}. The winner marches first, at no cost.</p>
          <div className="numbers">{[0, 1, 2, 3, 4, 5, 6].map((n) => <button key={n} onClick={() => send("bid", { n })}>{n}</button>)}</div>
          {s.ties > 0 && <p className="note">The last bid was tied.</p>}
        </>
      );
      return view;
    case "march": {
      view.title = s.free ? "March, free of fatigue" : "March a marker";
      const able = s.markers.filter((m) => m.side === side && marchesFor(s, m).size);
      const ways = chosen ? marchesFor(s, chosen) : null;
      if (chosen && ways) { view.selected = chosen.at; for (const w of ways.values()) view.marks.push({ hex: w.to, kind: w.extended ? "far" : "move" }); }
      else mark(able.map((m) => m.at!), "choice");
      view.body = (
        <>
          <p>{chosen ? <>{markerName(chosen)[0].toUpperCase() + markerName(chosen).slice(1)}. Green hexes are a normal march; amber ones an Extended March, for 1 fatigue.</> : "Tap one of the ringed markers."}</p>
          <p className="note">{s.pool[side] ? `You have ${s.pool[side]} more in the pool.` : "This is your last marker from the pool."} Next to the enemy a marker stops, and cannot march again.</p>
          <Buttons>
            {chosen && <button onClick={() => setPick(null)}>Choose another</button>}
            <button onClick={() => send("march", { hold: true })}>March nobody</button>
          </Buttons>
        </>
      );
      view.tap = (h) => {
        const there = markerAt(h);
        if (there && able.includes(there)) return setPick(there.id === pick ? null : there.id);
        if (chosen && ways?.has(h)) send("march", { marker: chosen.id, to: h });
      };
      return view;
    }
    case "battles": {
      const area = s.areas[s.offer!.area].ids.map((id) => s.markers.find((m) => m.id === id)!);
      view.title = "Battle?";
      mark(area.map((m) => m.at!), "attack");
      view.focus = area[0].at;
      view.body = (
        <>
          <p>{(["usa", "csa"] as const).map((x) => `${SIDE_NAME[x]}: ${area.filter((m) => m.side === x).map((m) => brigadeById.get(m.unit!)!.name).join(", ")}.`).join(" ")}</p>
          <p className="note">It would be fought on the {tm.MAP_NAME[om.battlefield(area.map((m) => m.at!))]} map. {s.offer!.second ? "The other side has declined to attack." : "If you decline, the other side may attack."}</p>
          <Buttons>
            <button className="main fight" onClick={() => send("attack")}>Attack</button>
            <button onClick={() => send("decline")}>Do not attack</button>
          </Buttons>
        </>
      );
      return view;
    }
    case "retreat": {
      const m = s.markers.find((x) => x.id === s.retreat!.ids[0])!;
      const to = om.retreats(s.markers, m);
      view.title = `${brigadeById.get(m.unit!)!.name} falls back`;
      view.selected = view.focus = m.at;
      mark(to, "move");
      view.body = <p>The beaten side falls back 1 or 2 hexes, clear of the enemy. The defender in the battle chooses where. Tap a green hex.</p>;
      view.tap = (h) => { if (to.includes(h)) send("retreat", { to: h }); };
      return view;
    }
    case "over": return view;
  }

  // ---------- on a tactical map ----------
  if (!b) return view;
  const here = tm.occupied(b);
  if (b.ask) {
    const ask = b.ask;
    if (ask.kind === "reroll") {
      const co = ask.test.co;
      const on = t.woundedOn(influence(s, ask.officer));
      view.title = "Try again?";
      view.selected = view.focus = b.cos[co].at;
      view.body = (
        <>
          <p>{coName(co)} failed its test ({ask.test.why}): rolled {ask.rolled}, needed {ask.need} or lower.</p>
          <p>{ofName(ask.officer)} can steady it {ask.left === 1 ? "once more" : `up to ${ask.left} times`}. The chance is {chance(ask.need)}. {s.lyon === "alive" && companyById.get(co)!.brigade === "1B" ? "" : `If it fails, ${ofName(ask.officer)} is wounded on a ${on} or lower.`}</p>
          <Buttons>
            <button className="main" onClick={() => send("answer", { again: true })}>Roll again</button>
            <button onClick={() => send("answer", { again: false })}>{ask.test.fail === "reserve" ? "Let it fall back" : "Let it rally"}</button>
          </Buttons>
        </>
      );
    } else if (ask.kind === "charge") {
      view.title = ask.second ? "Counter with a charge?" : "Charge?";
      mark(ask.pairs.map(([, z]) => b.cos[z].at!), "attack");
      view.focus = b.cos[ask.pairs[0][0]].at;
      const w = weather(s);
      view.body = (
        <>
          {ask.pairs.map(([a, z]) => {
            const mine = tm.total(tm.morale(b, a, w)), theirs = tm.total(tm.morale(b, z, w));
            const lead = tm.startingMorale(b, a, s.turn) - tm.startingMorale(b, z, s.turn);
            return (
              <div className="card" key={a + z}>
                <span className="who">
                  <b>{coName(a)} at {coName(z)}</b>
                  <span className="note">Your test {chance(mine)}, theirs {b.cos[z].rally ? "fails, it is rallying" : chance(theirs)}. If both stand, D10 {lead ? signed(lead) : ""} on the charge table.</span>
                </span>
                <button className="fight" onClick={() => send("answer", { from: a, at: z })}>Charge</button>
              </div>
            );
          })}
          <Buttons><button onClick={() => send("answer")}>Do not charge</button></Buttons>
        </>
      );
    } else {
      view.title = ask.test ? "Which officer is in danger?" : "Which officer is wounded?";
      mark(ask.officers.map((o) => b.ofs[o].at!), "choice");
      view.body = <Buttons>{ask.officers.map((o) => <button key={o} onClick={() => send("answer", { officer: o })}>{ofName(o)} ({officerById.get(o)!.rating})</button>)}</Buttons>;
    }
    return view;
  }
  switch (b.step) {
    case "edge":
      view.title = "You are the defender";
      view.body = (
        <>
          <p>Which edge of the map is yours? You form up within 6 hexes of it; the attacker comes from the opposite side.</p>
          <Buttons>{tm.EDGES.map((e, i) => <button key={e} onClick={() => send("edge", { edge: i })}>{e}</button>)}</Buttons>
        </>
      );
      return view;
    case "commit": {
      const mine = present(s, b, side);
      const on = field ?? mine;
      const toggle = (co: string) => setField(on.includes(co) ? on.filter((x) => x !== co) : [...on, co]);
      const brigades = [...new Set(mine.map((co) => companyById.get(co)!.brigade))];
      view.title = "Who takes the field?";
      view.body = (
        <>
          <p>Tap a company to keep it in reserve. A reserve comes on later with no test, by a map edge near a friend. The other side does not see your choice until you form up.</p>
          {brigades.map((id) => (
            <div key={id} className="group">
              <h3>{brigadeById.get(id)!.name}</h3>
              <div className="chips">
                {mine.filter((co) => companyById.get(co)!.brigade === id).map((co) => (
                  <button key={co} className="chip" role="checkbox" aria-checked={on.includes(co)} aria-label={coName(co)} title={coName(co)} onClick={() => toggle(co)}>
                    <img src={`art/${co}${on.includes(co) ? "" : ".R"}.webp`} alt="" width="52" height="52" />
                  </button>
                ))}
              </div>
            </div>
          ))}
          <Buttons><button className="main" disabled={!on.length} onClick={() => send("commit", { field: on })}>{on.length} on the field, {mine.length - on.length} in reserve</button></Buttons>
        </>
      );
      return view;
    }
    case "place": {
      const edge = ownEdge(b, side);
      const foe = side === b.attacker ? [...tm.occupied(b, other(side)).keys()] : null;
      const list = b.field[side]!;
      const at = places ?? tm.formUp(list, edge, foe);
      view.places = at;
      const taken = new Set(Object.values(at));
      view.title = side === defender(b) ? "Form up your defense" : "Form up your attack";
      mark(tm.TM_HEXES.filter((h) => tm.mayPlace(h, edge, foe) && (!pick || !taken.has(h))), pick ? "move" : "area");
      if (pick) view.selected = at[pick] ?? null;
      view.body = (
        <>
          <p>{pick ? `Tap a green hex for ${coName(pick)}, or another company to change places.` : `Your companies are formed in line for you. Tap one to move it. ${foe ? "You start 6 hexes or more from the enemy." : "You start within 6 hexes of your edge."}`}</p>
          <Buttons>
            <button className="main" onClick={() => send("deploy", { places: at })}>Form up here</button>
            {places && <button onClick={() => { setPlaces(null); setPick(null); }}>Start over</button>}
          </Buttons>
        </>
      );
      view.tap = (h) => {
        const there = Object.keys(at).find((co) => at[co] === h);
        if (!pick) { if (there) setPick(there); return; }
        if (there === pick) return setPick(null);
        if (there) { setPlaces({ ...at, [there]: at[pick], [pick]: h }); return setPick(null); }
        if (tm.mayPlace(h, edge, foe)) { setPlaces({ ...at, [pick]: h }); setPick(null); }
      };
      return view;
    }
    case "act": {
      const mine = tm.onMap(b, side);
      const ready = Object.keys(b.cos).filter((co) => tm.sideOf(co) === side && b.cos[co].where === "reserve" && b.cos[co].ready);
      const canEnter = ready.length > 0 && tm.entries(b, side, ownEdge(b, side)).size > 0;
      const lines = tm.lines(b, side);
      const line = pick ? lines.find((l) => l.includes(pick)) : undefined;
      const free = side === "csa" && s.moment?.id === "cavalry" && !b.cavalry;
      const waiting = pick && b.cos[pick]?.where === "reserve";
      view.title = "Activate a company";
      if (pick && b.cos[pick]?.at) view.selected = b.cos[pick].at;
      else mark(mine.filter((co) => !b.cos[co].rally).map((co) => b.cos[co].at!), "choice");
      if (line) view.lit = line;
      view.body = (
        <>
          <p className="note">{s1(4 - b.acts, "activation")} left in this round, for both sides together.{b.passes ? " The other side passed: if you pass too, the round ends." : ""}</p>
          {pick && b.cos[pick] ? (
            <>
              <CoCard s={s} co={pick} />
              {waiting ? (
                <Buttons><button className="main" onClick={() => send("activate", { co: pick })}>Bring it on, no test</button></Buttons>
              ) : (
                <>
                  {b.cos[pick].rally ? <p className="error">It is rallying: any test it takes fails, and it breaks to the reserve.</p> : <MoraleSum s={s} co={pick} />}
                  <Buttons>
                    <button className="main" onClick={() => send("activate", { co: pick })}>Activate it</button>
                    {free && <button onClick={() => send("activate", { co: pick, free: true })}>Cavalry Charge: free, no test</button>}
                  </Buttons>
                  {line && (
                    <div className="group">
                      <h3>Or move its line of {line.length} as one</h3>
                      <p className="note">One hex, all the same way, with no test. Then they may fire.</p>
                      <div className="numbers ways">{ARROWS.map((a, i) => <button key={a} disabled={!tm.lineMove(b, line, i)} onClick={() => send("line", { co: pick, way: i })}>{a}</button>)}</div>
                      <Buttons><button onClick={() => send("line", { co: pick, way: null })}>Stand and fire as one</button></Buttons>
                    </div>
                  )}
                </>
              )}
            </>
          ) : (
            <p>Tap one of your companies. The number on each is what it must roll or less to pass a test.</p>
          )}
          {ready.length > 0 && (
            <div className="group">
              <h3>In reserve, ready</h3>
              {!canEnter && <p className="note">No edge hex is open to them now.</p>}
              <div className="chips">{ready.map((co) => <button key={co} className="chip" aria-pressed={pick === co} aria-label={coName(co)} disabled={!canEnter} onClick={() => setPick(co)}><img src={`art/${co}.R.webp`} alt="" width="52" height="52" /></button>)}</div>
            </div>
          )}
          <Buttons><button onClick={() => send("pass")}>Pass</button></Buttons>
        </>
      );
      view.tap = (h) => {
        const co = here.get(h);
        if (co && tm.sideOf(co) === side) setPick(co === pick ? null : co);
      };
      return view;
    }
    case "move": {
      const co = b.acting!.cos[0];
      const entering = b.cos[co].where === "reserve";
      const ways = entering ? tm.entries(b, side, ownEdge(b, side)) : tm.moves(b, co);
      for (const w of ways.values()) view.marks.push({ hex: w.to, kind: w.quick ? "far" : "move" });
      view.title = entering ? `${coName(co)} comes on` : `Move ${coName(co)}`;
      view.selected = view.focus = b.cos[co].at;
      view.body = (
        <>
          <CoCard s={s} co={co} />
          <p>{entering ? "Tap a green hex. The edge hex it comes on by is the first of its move." : "Green hexes are a normal move. Amber ones are at the Double-Quick, which halves its Starting Morale until it next acts without one."}</p>
          {!entering && <Buttons><button onClick={() => send("move", { to: null })}>Hold here</button></Buttons>}
        </>
      );
      view.tap = (h) => { if (ways.has(h)) send("move", { to: h }); };
      return view;
    }
    case "fire": {
      const acting = b.acting!.cos.filter((co) => b.cos[co].where === "map");
      const foes = [...new Set(acting.flatMap((co) => tm.targets(b, co)))];
      const back = tm.onMap(b, other(side)).filter((f) => tm.targets(b, f).some((co) => acting.includes(co))).length;
      mark(foes.map((f) => b.cos[f].at!), "attack");
      view.title = "Volley";
      view.lit = acting;
      view.focus = b.cos[acting[0]].at;
      const w = weather(s);
      view.body = (
        <>
          <p>{acting.length > 1 ? "The whole line fires at the company you choose; those who cannot see it fire at the nearest they can." : `Tap the company ${coName(acting[0])} fires at.`} {s1(back, "enemy company")} {back === 1 ? "fires" : "fire"} back at the same moment.</p>
          {foes.map((f) => (
            <button key={f} className="card pick" onClick={() => send("fire", { target: f })}>
              <img src={`art/${f}.webp`} alt="" width="46" height="46" />
              <span className="who"><b>{coName(f)}</b><span className="note">{b.cos[f].rally ? "Rallying: it breaks if hit" : `Stands a volley ${chance(tm.total(tm.morale(b, f, w)))} of the time`}</span></span>
            </button>
          ))}
          <Buttons><button onClick={() => send("fire", { target: null })}>Hold fire</button></Buttons>
        </>
      );
      view.tap = (h) => { const co = here.get(h); if (co && foes.includes(co)) send("fire", { target: co }); };
      return view;
    }
  }
}
