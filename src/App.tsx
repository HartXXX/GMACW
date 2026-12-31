/**
 * Wilson's Creek with both sides at one screen, kept in this browser; a page opened for a game between members
 * (?game=<id>) is OnlineGame.tsx. Here each player sees only their own side's view, and hands the screen over.
 */
import { useEffect, useState } from "react";
import { gameFromUrl } from "./api";
import { OPTION_RULES, shownTo, STARTS } from "./engine/server";
import { DEFAULTS, newGame, runCommand, waitingFor, type Options, type State } from "./engine/session";
import { OnlineGame } from "./OnlineGame";
import { other, SIDE_NAME, type Side } from "./rules/types";
import { Rerolls, Table } from "./Table";

const KEY = "gmacw:wilsons-creek:1";
type Saved = { game: State; past: State[]; /** Who has the screen. */ holder: Side | null; seen: number };
/** Tests replace Math.random (tools/browser). */
const die = () => 1 + Math.floor(Math.random() * 6);
const fresh = (options: Partial<Options> = {}): Saved => ({ game: newGame(options, Math.random), past: [], holder: null, seen: 0 });

function load(): Saved | null {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? "null") as Saved | null;
    if (saved?.game?.v === 1 && Array.isArray(saved.past)) return saved;
  } catch {
    // A game that cannot be read is no game.
  }
  return null;
}
/** The parts of a turn where a side's own markers or choices are on the screen: the other player looks away. */
const secret = (s: State): boolean => ["setup", "moment", "pool", "bid", "march"].includes(s.phase) || s.battle?.step === "commit";

export function App() {
  const id = gameFromUrl();
  return id ? <OnlineGame id={id} /> : <OneScreen />;
}

function NewGame({ start, keep }: { start: (options: Partial<Options>) => void; keep?: () => void }) {
  const [options, setOptions] = useState<Options>(DEFAULTS);
  return (
    <>
      <h2>{keep ? "Start a new game?" : "A new game"}</h2>
      {keep && <p>The game on this screen will be lost.</p>}
      {STARTS.map((x) => (
        <button key={x.id} className="card pick" role="radio" aria-checked={options.setup === x.id} onClick={() => setOptions({ ...options, setup: x.id })}>
          <span className="who"><b>{x.title}</b><span className="note">{x.blurb}</span></span>
        </button>
      ))}
      {OPTION_RULES.map((x) => (
        <button key={x.id} className="card pick" role="checkbox" aria-checked={options.objectives === "end"} onClick={() => setOptions({ ...options, objectives: options.objectives === "end" ? "turn" : "end" })}>
          <span className="who"><b>{x.title}</b><span className="note">{x.blurb}</span></span>
        </button>
      ))}
      <div className="row">
        <button className="main" onClick={() => start(options)}>Begin the battle</button>
        {keep && <button onClick={keep}>Keep playing</button>}
      </div>
    </>
  );
}

function OneScreen() {
  const [saved, setSaved] = useState<Saved | null>(load);
  const [error, setError] = useState<string | null>(null);
  const [menu, setMenu] = useState<"new" | "rerolls" | null>(null);
  useEffect(() => {
    try {
      if (saved) localStorage.setItem(KEY, JSON.stringify(saved));
    } catch {
      // A private window keeps the game only while it is open.
    }
  }, [saved]);
  const start = (options: Partial<Options>) => { setSaved(fresh(options)); setMenu(null); setError(null); };

  const held = saved ?? fresh();
  const s = held.game;
  const waiting = waitingFor(s);
  // Whoever has the screen goes on while the game waits on them.
  const side = held.holder && waiting.includes(held.holder) ? held.holder : waiting[0] ?? null;
  const covered = !!saved && !!side && secret(s) && held.holder !== side;

  function send(name: string, args: Record<string, unknown> = {}) {
    if (!saved || !side) return;
    const out = runCommand(s, side, { name, args }, { die });
    setError(out.error ?? null);
    if (out.error) return;
    const next = waitingFor(out.state)[0];
    // In the open, the screen passes by itself; a step may be taken back until dice are rolled or something is seen.
    const holder = secret(out.state) && next !== side && !waitingFor(out.state).includes(side) ? side : waitingFor(out.state).includes(side) ? side : next ?? side;
    setSaved({ game: out.state, past: out.rolled ? [] : [...saved.past, s], holder, seen: name === "auto" ? saved.seen : s.log.length });
  }
  function back() {
    if (!saved?.past.length) return;
    const past = [...saved.past];
    const game = past.pop()!;
    setSaved({ game, past, holder: saved.holder && waitingFor(game).includes(saved.holder) ? saved.holder : waitingFor(game)[0], seen: game.log.length });
    setError(null);
  }
  const shown = shownTo(s, covered ? null : side ?? "usa");
  const instead = !saved ? (
    <NewGame start={start} />
  ) : menu === "new" ? (
    <NewGame start={start} keep={() => setMenu(null)} />
  ) : menu === "rerolls" && side ? (
    <>
      <h2>Officers' re-rolls, {SIDE_NAME[side]}</h2>
      <Rerolls how={s.auto[side]} set={(how) => { send("auto", { how }); setMenu(null); }} />
      <div className="row"><button onClick={() => setMenu(null)}>Back to the battle</button></div>
    </>
  ) : covered && side ? (
    <>
      <h2>Pass the screen to the {SIDE_NAME[side]} player</h2>
      <p>What comes next is for their eyes. The {SIDE_NAME[other(side)]} player looks away.</p>
      <div className="row"><button className="main" onClick={() => setSaved({ ...held, holder: side })}>I am the {SIDE_NAME[side]} player</button></div>
    </>
  ) : undefined;
  return (
    <Table
      s={s.phase === "over" ? s : { ...shown, log: s.log.filter((l) => !l.only) }}
      side={side}
      you={null}
      turn={{ words: !saved ? "One screen, two players" : side ? `${SIDE_NAME[side]} decides` : "The battle is over", color: saved && side ? side : "both" }}
      send={send}
      error={error}
      covered={covered}
      seen={held.seen}
      instead={instead}
      tools={
        saved && (
          <>
            <button disabled={!held.past.length} onClick={back}>Take back</button>
            <button aria-pressed={menu === "rerolls"} onClick={() => setMenu(menu === "rerolls" ? null : "rerolls")}>Re-rolls</button>
            <button aria-pressed={menu === "new"} onClick={() => setMenu(menu === "new" ? null : "new")}>New game</button>
          </>
        )
      }
      afterwards={<div className="row"><button className="main" onClick={() => setMenu("new")}>Play it again</button></div>}
    />
  );
}
