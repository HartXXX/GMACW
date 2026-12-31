/** The page of a game: the bar, the map, and the panel beside it with the decision and the lower tabs. */
import { useMemo, useState, type ReactNode } from "react";
import { Board, middle, type Piece } from "./Board";
import { signed, useStep, type Send } from "./useStep";
import { aliveOf, coName, influence, markerName, ofName, weather, type Entry, type State } from "./engine/session";
import { BRIGADES, brigadeById, companyById, officerById } from "./rules/roster";
import * as t from "./rules/tables";
import * as tm from "./rules/tm";
import { SIDE_NAME, SIDES, type Side } from "./rules/types";

declare const __VERSION__: string;

type Props = {
  /** The game as this player may see it. */
  s: State;
  /** The side that decides here now, or null when it is not this player's turn. */
  side: Side | null;
  /** The player's own seat, for what only they may read. */
  you: Side | null;
  turn: { words: string; color: Side | "both" };
  send: Send;
  error: string | null;
  tools: ReactNode;
  /** Shown in place of the decision. */
  instead?: ReactNode;
  /** The map stays covered until the next player has the screen. */
  covered?: boolean;
  /** Log lines before this one are old news. */
  seen: number | null;
  chat?: { unread: number; body: ReactNode };
  afterwards: ReactNode;
};

function Line({ entry, fresh }: { entry: Entry; fresh: boolean }) {
  const verdict = /(Passed|Failed)\.$/.exec(entry.text)?.[1];
  return <li className={`${fresh ? "new " : ""}${entry.head ? "head " : ""}${entry.side ?? ""}${verdict ? ` ${verdict.toLowerCase()}` : ""}${entry.only ? " secret" : ""}`}>{entry.text}</li>;
}

function pieces(s: State, view: ReturnType<typeof useStep>): Piece[] {
  const b = s.battle;
  if (!b) {
    return s.markers.filter((m) => m.at).map((m) => {
      const unit = m.unit ? brigadeById.get(m.unit)! : null;
      const art = unit ? unit.art : m.unit === null ? (m.side === "usa" ? "AoWDis" : "Cdis") : m.back;
      return { id: m.id, hex: m.at!, kind: "force", art: `force-${art}`, side: m.side, title: unit ? `${markerName(m)}${m.shown || s.phase === "over" ? "" : ", face down to the enemy"}` : m.unit === null ? "A distraction" : `A ${SIDE_NAME[m.side]} marker, face down`, tags: m.unit !== undefined && m.unit !== null && !m.shown && s.phase !== "setup" ? ["?"] : [] };
    });
  }
  const w = weather(s);
  const at = (co: string) => view.places?.[co] ?? b.cos[co].at;
  const out: Piece[] = Object.keys(b.cos).filter((co) => at(co)).map((co) => {
    const f = b.cos[co];
    const need = b.round && f.at ? tm.total(tm.morale(b, co, w)) : undefined;
    return { id: co, hex: at(co)!, kind: "company", art: co, side: tm.sideOf(co), title: coName(co), need: f.rally ? undefined : need, lit: view.lit.includes(co), tags: [...(f.rally ? ["Rallying"] : []), ...(f.quick ? ["Winded"] : [])] };
  });
  for (const [id, o] of Object.entries(b.ofs)) if (o.at) out.push({ id, hex: o.at, kind: "officer", art: `seal-${officerById.get(id)!.side}-${o.wounded ? "w" : officerById.get(id)!.rating}`, side: officerById.get(id)!.side, title: `${ofName(id)}, ${o.wounded ? "wounded" : `command ${officerById.get(id)!.rating}`}` });
  return out;
}

function Scores({ s }: { s: State }) {
  return (
    <>
      <table className="score">
        <thead><tr><th /><th>Union</th><th>Confederate</th></tr></thead>
        <tbody>
          <tr className="big"><th>Victory points</th><td>{s.vp.usa}</td><td>{s.vp.csa}</td></tr>
          <tr><th>Fatigue</th>{SIDES.map((x) => <td key={x}>{s.fatigue[x]}, {t.fatigueName(s.fatigue[x])}</td>)}</tr>
          <tr><th>Taken from morale</th>{SIDES.map((x) => <td key={x}>{signed(-t.fatiguePenalty(s.fatigue[x]))}</td>)}</tr>
          <tr><th>Companies lost</th>{SIDES.map((x) => <td key={x}>{s.lost.filter((co) => tm.sideOf(co) === x).length}</td>)}</tr>
        </tbody>
      </table>
      <p className="note">A side wins with a lead of 5 or more after Turn 4. Anything closer is a draw.</p>
      <ul className="plain">
        {s.tally.map((x, i) => <li key={i} className={x.side}>Turn {x.turn}: {x.vp} VP to the {SIDE_NAME[x.side]} for {x.why}</li>)}
      </ul>
      <h3>What scores</h3>
      <ul className="plain">
        <li>Union 4: Bloody Hill (1605, 1705), {s.options.objectives === "turn" ? "each turn" : "after Turn 4"}, with no Confederate brigade within 2 hexes</li>
        <li>Union 7: the Center (1108, 1208), the same way</li>
        <li>Union 4: every Union brigade at the northern edge after Turn 4. If not, Confederates 2</li>
        <li>Confederates 1: Lyon killed in a battle</li>
        <li>Confederates 2: Sigel's brigade destroyed</li>
        <li>Either side 2 or 4: its Battle Focus, in each battle</li>
      </ul>
    </>
  );
}
function Forces({ s }: { s: State }) {
  const b = s.battle;
  return (
    <>
      {BRIGADES.map((br) => {
        const left = aliveOf(s, br.id);
        const all = s.lost.filter((co) => companyById.get(co)!.brigade === br.id);
        return (
          <details key={br.id} className={br.side}>
            <summary><b>{br.name}</b> ({br.commander}): {left.length} companies{all.length ? `, ${all.length} lost` : ""}</summary>
            <ul className="plain">
              {left.map((co) => {
                const f = b?.cos[co];
                const c = companyById.get(co)!;
                return <li key={co}>{c.name}, morale {c.morale}, {ofName(c.officer)} {officerById.get(c.officer)!.rating}{f ? `: ${f.where === "map" ? (f.rally ? "rallying" : "in the line") : f.ready ? "in reserve" : "in reserve, shaken"}` : ""}</li>;
              })}
              {all.map((co) => <li key={co}><s>{coName(co)}</s></li>)}
            </ul>
          </details>
        );
      })}
    </>
  );
}
function Charts({ s }: { s: State }) {
  return (
    <>
      <h3>Fatigue</h3>
      <table><tbody>{[["1–3", "Low", 1], ["4–5", "Moderate", 2], ["6", "High", 3], ["7–9", "Severe", 4], ["10–11", "Collapsing", 5], ["12 or more", "Routing", 6]].map(([a, n, m]) => <tr key={a}><td>{a}</td><td>{n}</td><td>−{m} morale</td></tr>)}</tbody></table>
      <h3>Charge, when both stand</h3>
      <p className="note">D10, plus the charger's Starting Morale less the defender's.</p>
      <table>
        <tbody>
          <tr><td>0–1</td><td>Disastrous Charge</td><td>The charger falls back, every officer in its range is wounded, and the friends beside it test at −1</td></tr>
          <tr><td>2–5</td><td>Stubborn Enemies</td><td>One of the charger's officers in range is wounded</td></tr>
          <tr><td>6–8</td><td>That's Enough of That</td><td>The defender falls back, and one of its officers in range is tested</td></tr>
          <tr><td>9</td><td>By Providence</td><td>The defender falls back, all its officers in range are tested, and every friend of it tests at −1</td></tr>
        </tbody>
      </table>
      <h3>Artillery, each round</h3>
      <table><tbody>{[["0–1", 0], ["2–4", 2], ["5–7", 5], ["8–9", 8]].map(([a, n]) => <tr key={a}><td>{a}</td>{SIDES.map((x) => <td key={x}>{SIDE_NAME[x]} {signed(t.artillery(x, n as number))}</td>)}</tr>)}</tbody></table>
      <h3>Battle Focus</h3>
      <table><tbody>{(["hold", "break", "drive", "protect", "capture"] as const).map((f, i) => <tr key={f}><td>{i * 2}–{i * 2 + 1}</td><td>{t.FOCUS[f].name}, {t.FOCUS[f].vp} VP</td><td>{t.FOCUS[f].how} Then +{t.FOCUS[f].bonus} morale in your next battle this turn.</td></tr>)}</tbody></table>
      <h3>Officers</h3>
      <p>An officer of command 3 has a range of 3 hexes and may have a failed test tried again 3 times. After each re-roll that fails, the officer is wounded on a {t.woundedOn(2)} or lower (command 1 or 2), {t.woundedOn(3)} (3 or 4), {t.woundedOn(5)} (5 or 6). {s.lyon === "dead" ? `Lyon is dead: the 1st Brigade's officers have an influence of ${influence(s, "1B.1US.CB.CO")}.` : ""}</p>
      <p className="note">Version {__VERSION__}</p>
    </>
  );
}

type Tab = "log" | "score" | "forces" | "charts" | "chat";
export function Table(p: Props) {
  const { s } = p;
  const view = useStep(s, p.instead || p.covered ? null : p.side, p.send);
  const [tab, setTab] = useState<Tab>("log");
  const [focusShown, setFocusShown] = useState<string | null>(null);
  const b = s.battle;
  const news = p.seen === null ? s.log.length : Math.min(p.seen, s.log.length);
  const fight = b && middle(tm.onMap(b).map((co) => b.cos[co].at!));
  const drawn = useMemo(() => (p.covered ? [] : pieces(s, view)), [s, view.places, view.lit.join(), p.covered]);
  const reader = p.you ?? p.side;
  const focus = b && reader ? b.focus[reader] : null;
  const focusKey = `${reader}${s.turn}${b?.area}`;
  const tabs: [Tab, string][] = [["log", "Log"], ["score", "Score"], ["forces", "Forces"], ["charts", "Charts"], ...(p.chat ? ([["chat", p.chat.unread ? `Chat (${p.chat.unread})` : "Chat"]] as [Tab, string][]) : [])];
  return (
    <div className="app">
      <header className="topbar">
        <h1>Wilson's Creek</h1>
        <span className="when"><b>Turn {s.turn} of 4</b> {t.TURN_TIME[s.turn]}{b?.round ? `, round ${b.round} of ${b.rounds}` : ""}</span>
        {s.moment && <span className="moment" title={t.MOMENTS[s.moment.id].text}>{t.MOMENTS[s.moment.id].name}</span>}
        <span className="sides">
          {SIDES.map((x) => (
            <span key={x} className={x}>
              <b>{SIDE_NAME[x]}</b> {s.vp[x]} VP, fatigue {s.fatigue[x]}{b?.round ? `, artillery ${signed(b.art[x])}` : ""}
            </span>
          ))}
        </span>
        <span className="tools">{p.tools}</span>
      </header>
      <Board map={b ? b.map : "om"} pieces={drawn} marks={view.marks} selected={view.selected} focus={view.focus ?? (b?.round ? fight : null)} onHex={view.tap} />
      <aside className="panel">
        <section className={`orders ${p.turn.color}`} aria-live="polite">
          <p className="turn">{p.turn.words}</p>
          <div className="orders-body">
            {p.error && <p className="error" role="alert">{p.error}</p>}
            {s.result && !p.instead ? (
              <>
                <h2>{s.result.text}</h2>
                <p>Union {s.vp.usa} VP, Confederate {s.vp.csa} VP.</p>
                {p.afterwards}
              </>
            ) : p.instead ?? (
              <>
                <h2>{view.title}</h2>
                {view.body}
              </>
            )}
            {focus && !p.covered && (
              <details className="focus" open={focusShown === focusKey} onToggle={(e) => setFocusShown((e.currentTarget as HTMLDetailsElement).open ? focusKey : null)}>
                <summary>{reader ? SIDE_NAME[reader] : ""} Battle Focus (secret)</summary>
                <p><b>{t.FOCUS[focus].name}</b>, {t.FOCUS[focus].vp} VP. {t.FOCUS[focus].how}</p>
              </details>
            )}
          </div>
        </section>
        <section className="lower">
          <nav role="tablist">{tabs.map(([id, name]) => <button key={id} role="tab" aria-selected={tab === id} onClick={() => setTab(id)}>{name}</button>)}</nav>
          <div className={`tab tab-${tab}`}>
            {tab === "log" && !p.covered && (
              <ol className="log">
                {/* Newest first, and what came since this player's last order set apart. */}
                {s.log.map((e, i) => ({ e, i })).reverse().map(({ e, i }) => <Line key={i} entry={e} fresh={i >= news} />)}
              </ol>
            )}
            {tab === "score" && <Scores s={s} />}
            {tab === "forces" && <Forces s={s} />}
            {tab === "charts" && <Charts s={s} />}
            {tab === "chat" && p.chat?.body}
            {s.moment && tab === "log" && <p className="quote">“{t.MOMENTS[s.moment.id].quote}” {t.MOMENTS[s.moment.id].by}</p>}
          </div>
        </section>
      </aside>
    </div>
  );
}
/** The choice each player leaves standing for their officers' re-rolls. */
export function Rerolls({ how, set }: { how: State["auto"]["usa"]; set: (how: State["auto"]["usa"]) => void }) {
  const ways = [["ask", "Ask me each time"], ["always", "Always try again"], ["never", "Never: spare the officers"]] as const;
  return (
    <div className="group">
      <h3>When a test fails and an officer could have it tried again</h3>
      {ways.map(([id, words]) => <button key={id} aria-pressed={how === id} onClick={() => set(id)}>{words}</button>)}
    </div>
  );
}
