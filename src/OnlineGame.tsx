/**
 * One seat of a game between two members, or a member watching. The server holds the game: this page sends commands
 * with the version it was drawn from, looks for the other player's moves every few seconds, and draws the answer.
 */
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Chat } from "./Chat";
import { fetchChat, fetchGame, joinGame, resignGame, sendChat, sendMove, sendUndo, Stale, type Answer, type ChatMessage, type Meta } from "./api";
import { other, SIDE_NAME, type Side } from "./rules/types";
import { task, type View } from "./engine/server";
import { Rerolls, Table } from "./Table";

const POLL = 3000;
const SIDES: Side[] = ["usa", "csa"];

function readMark(id: string): number {
  try {
    return Number(localStorage.getItem(`gmacw:chat-read:${id}`)) || 0;
  } catch {
    return 0;
  }
}

export function OnlineGame({ id }: { id: string }) {
  const [meta, setMeta] = useState<Meta | null>(null);
  const [view, setView] = useState<View | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [offline, setOffline] = useState(false);
  const [menu, setMenu] = useState<"open" | "concede" | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [read, setRead] = useState(() => readMark(id));
  const held = useRef<Meta | null>(null);
  const busy = useRef(false);
  const chatHeld = useRef(0);

  function receive(answer: Answer) {
    // An answer that left before a newer one arrived is old news.
    if (held.current && answer.meta.version < held.current.version) return;
    const moved = !held.current || held.current.version !== answer.meta.version;
    held.current = answer.meta;
    setMeta(answer.meta);
    // Only a new version is a new board: the same one again would put away a half-made plan.
    if (moved && answer.view) {
      setView(answer.view);
      setError(null);
    }
  }

  async function look(everything = false) {
    const { answer, chat } = await fetchGame(id, everything ? undefined : held.current?.version);
    if (answer) receive(answer);
    if (chat > chatHeld.current) take((await fetchChat(id, chatHeld.current)).messages);
  }

  function take(fresh: ChatMessage[]) {
    const added = fresh.filter((m) => m.n > chatHeld.current);
    if (!added.length) return;
    chatHeld.current = added[added.length - 1].n;
    setMessages((now) => [...now, ...added]);
  }

  useEffect(() => {
    look(true).catch((failure: Error) => setError(failure.message));
    const again = () => {
      // A page nobody is looking at asks nothing, so its player is written to instead.
      if (document.visibilityState !== "visible" || busy.current) return;
      look().then(
        () => setOffline(false),
        () => setOffline(true),
      );
    };
    const timer = setInterval(again, POLL);
    document.addEventListener("visibilitychange", again);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", again);
    };
  }, [id]);

  /** One request at a time: a second tap before the answer would be made on a board that is gone. */
  async function ask(work: (version: number) => Promise<unknown>) {
    if (busy.current || !held.current) return;
    busy.current = true;
    try {
      const answer = (await work(held.current.version)) as Partial<Answer>;
      if (answer.meta) receive(answer as Answer);
      else await look(true);
      setError(answer.error ?? null);
      setOffline(false);
    } catch (failure) {
      if (failure instanceof Stale) await look(true).catch(() => undefined);
      setError(failure instanceof Error ? failure.message : String(failure));
    }
    busy.current = false;
  }

  const mine = meta?.status === "playing" && meta.you && view?.waiting.includes(meta.you) ? meta.you : null;
  useEffect(() => {
    document.title = `${mine ? "(Your move) " : ""}Wilson's Creek`;
  }, [mine]);

  if (!meta || !view) {
    const seat = meta && SIDES.find((s) => !meta.players[s]);
    return (
      <main className="door">
        <h1>Wilson's Creek</h1>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        {seat && meta.status === "open" ? (
          <>
            <p>
              {meta.players[other(seat)] ?? "A member"} plays the {SIDE_NAME[other(seat)]} side. The {SIDE_NAME[seat]} seat is free.
            </p>
            <button className="main" onClick={() => ask(() => joinGame(id))}>
              Take the {SIDE_NAME[seat]} seat
            </button>
          </>
        ) : (
          !error && <p>{meta ? "This game cannot be shown." : "Opening the game…"}</p>
        )}
        <a href="/members/games/">Games room</a>
      </main>
    );
  }

  const { state: s, waiting } = view;
  const you = meta.you;
  const name = (side: Side) => meta.players[side] ?? `The ${SIDE_NAME[side]} player`;
  const review = `/members/games/review/?g=${encodeURIComponent(id)}`;
  const both = waiting.length > 1;

  const words = !you ? "Watching" : mine ? `Your decision, ${SIDE_NAME[you]}` : `You play the ${SIDE_NAME[you]} side`;

  let instead: ReactNode;
  if (menu === "concede") {
    instead = (
      <>
        <h2>Concede the battle?</h2>
        <p>The game ends now and {you ? name(other(you)) : ""} wins.</p>
        <div className="row">
          <button
            className="main fight"
            onClick={() => {
              setMenu(null);
              void ask(() => resignGame(id));
            }}
          >
            Concede
          </button>
          <button onClick={() => setMenu(null)}>Keep playing</button>
        </div>
      </>
    );
  } else if (menu && you) {
    instead = (
      <>
        <h2>Standing orders</h2>
        <Rerolls how={s.auto[you]} set={(how) => void ask((version) => sendMove(id, version, view.key, { name: "auto", args: { how } }))} />
        <div className="row">
          <button className="main" onClick={() => setMenu(null)}>
            Back to the battle
          </button>
          {meta.status === "playing" && <button onClick={() => setMenu("concede")}>Concede</button>}
        </div>
        <p className="note">
          <a href={review}>Something wrong with a rule?</a> Reporting it pauses the game until it is settled.
        </p>
      </>
    );
  } else if (meta.status === "open") {
    instead = (
      <>
        <h2>Waiting for {meta.invite ?? "an opponent"}</h2>
        <p>The battle begins when the {you ? SIDE_NAME[other(you)] : "other"} seat is taken. You can close this page; the game stays in your list.</p>
      </>
    );
  } else if (meta.status === "paused") {
    instead = (
      <>
        <h2>Paused for a rule question</h2>
        {meta.flag && (
          <p>
            {meta.flag.mine ? "You" : meta.flag.by} wrote: “{meta.flag.text}”
          </p>
        )}
        <a href={review}>See the question</a>
      </>
    );
  } else if (meta.status !== "playing" && !s.result) {
    const loser = meta.winner && other(meta.winner);
    instead = (
      <>
        <h2>{meta.closed ? "The game was closed" : loser ? `${loser === you ? "You" : name(loser)} conceded` : "The game is over"}</h2>
        <p>{meta.closed ? meta.closed.note || "It ended with no winner." : meta.winner ? `${meta.winner === you ? "You win" : `${name(meta.winner)} wins`} as the ${SIDE_NAME[meta.winner]} side.` : ""}</p>
        <a href="/members/games/">Games room</a>
      </>
    );
  } else if (!mine && !s.result) {
    const at = waiting[0];
    instead = (
      <>
        <h2>{both ? "Both sides are deciding" : `Waiting for ${name(at)}`}</h2>
        <p>{waiting.map((x) => `${name(x)} (${SIDE_NAME[x]}): ${task(s, x).toLowerCase()}.`).join(" ")}</p>
        {you && <p className="note">You can close this page. You are written to when it is your turn, if your profile allows it.</p>}
      </>
    );
  }

  const newest = messages[messages.length - 1]?.n ?? 0;
  return (
    <Table
      s={s}
      side={mine}
      you={you}
      turn={{ words, color: mine ?? "both" }}
      send={(command, args = {}) => void ask((version) => sendMove(id, version, view.key, { name: command, args }))}
      error={error ?? (offline ? "The site cannot be reached. Trying again." : null)}
      seen={view.seen}
      tools={
        you && (
          <>
            <button disabled={!meta.canUndo} onClick={() => ask((version) => sendUndo(id, version))}>
              Take back
            </button>
            <button aria-pressed={menu !== null} onClick={() => setMenu(menu ? null : "open")}>
              Orders
            </button>
          </>
        )
      }
      instead={instead}
      afterwards={<a href="/members/games/">Games room</a>}
      chat={{
        unread: messages.filter((m) => m.n > read && !m.mine).length,
        body: (
          <Chat
            messages={messages}
            canWrite={meta.status !== "open" && meta.status !== "withdrawn"}
            onSend={async (text) => take((await sendChat(id, text, chatHeld.current)).messages)}
            onRead={() => {
              setRead(newest);
              try {
                localStorage.setItem(`gmacw:chat-read:${id}`, String(newest));
              } catch {
                // A private window: the count of new messages starts again next time.
              }
            }}
          />
        ),
      }}
    />
  );
}
