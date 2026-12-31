/** Table talk in an online game: plain text, never edited or taken back. The site keeps it; members watching may write. */
import { useEffect, useRef, useState } from "react";
import { CHAT_MAX, type ChatMessage } from "./api";

function when(at: string): string {
  const date = new Date(at);
  return `${date.toLocaleDateString(undefined, { weekday: "short" })} ${date.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" }).toLowerCase()}`;
}

export function Chat(props: { messages: ChatMessage[]; canWrite: boolean; onSend: (text: string) => Promise<void>; onRead: () => void }) {
  const [draft, setDraft] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const end = useRef<HTMLLIElement>(null);
  const count = props.messages.length;
  // The newest message stays in view, and what is shown is read.
  useEffect(() => {
    end.current?.scrollIntoView({ block: "nearest" });
    props.onRead();
  }, [count]);

  async function send() {
    const text = draft.trim();
    if (!text || sending) return;
    setSending(true);
    try {
      await props.onSend(text);
      setDraft("");
      setError(null);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "The message was not sent.");
    }
    setSending(false);
  }

  return (
    <div className="chat">
      <ol aria-live="polite">
        {props.messages.map((m) => (
          <li key={m.n} className={`${m.side ?? "watcher"}${m.mine ? " mine" : ""}`}>
            <small>
              <b>{m.mine ? "You" : m.name ?? "A member"}</b> {m.side ? "" : "(watching) "}
              <time title={m.stamp ?? undefined}>{when(m.at)}</time>
            </small>
            <span>{m.text}</span>
          </li>
        ))}
        {!count && <li className="note">No messages yet.</li>}
        <li ref={end} className="end" />
      </ol>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {props.canWrite ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void send();
          }}
        >
          <textarea
            value={draft}
            maxLength={CHAT_MAX}
            rows={2}
            placeholder="Write a message"
            aria-label="Write a message"
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              // Enter sends; Shift and Enter starts a new line.
              if (e.key !== "Enter" || e.shiftKey) return;
              e.preventDefault();
              void send();
            }}
          />
          <button type="submit" disabled={sending || !draft.trim()}>
            Send
          </button>
        </form>
      ) : (
        <p className="note">The chat opens once both players are here.</p>
      )}
    </div>
  );
}

