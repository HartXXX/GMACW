/**
 * The members site's games API (inmygoop: functions/members/api/games), for a game between two members. The server
 * runs the rules and rolls the dice; this page draws what it is sent and sends commands.
 */
import type { View } from "./engine/server";
import type { Command } from "./engine/session";
import type { Side } from "./rules/types";

const API = "/members/api/games";

export type Meta = {
  id: string;
  /** "paused": a player has flagged a rule problem, and the game waits for it to be settled. */
  status: "open" | "playing" | "paused" | "ended" | "withdrawn";
  /** This member's seat, or null while watching (or before taking the free one). */
  you: Side | null;
  version: number;
  players: Record<Side, string | null>;
  invite: string | null;
  canUndo?: boolean;
  winner: Side | null;
  flag?: { by: string; mine: boolean; text: string };
  /** Set when the site owner closed the game, with no winner. */
  closed?: { note: string };
};

export type Answer = { meta: Meta; view: View | null; error?: string | null };

/** The game moved on after this page was drawn. */
export class Stale extends Error {}

/** The game this page was opened for (?game=…), or null for one screen. */
export function gameFromUrl(): string | null {
  const id = new URLSearchParams(location.search).get("game");
  return id && /^[a-z0-9]{8,12}$/.test(id) ? id : null;
}

async function call<T>(path: string, body?: unknown): Promise<T> {
  const response = await fetch(API + path, {
    method: body === undefined ? "GET" : "POST",
    headers: { "content-type": "application/json" },
    credentials: "same-origin",
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = (await response.json().catch(() => ({ error: "The server sent something unreadable." }))) as T & { error?: string; stale?: boolean };
  if (response.status === 409 && data.stale) throw new Stale(data.error);
  if (!response.ok) throw new Error(data.error ?? response.statusText);
  return data;
}

/** The game now (null when it is still at version `since`), and the number of the newest chat message. */
export async function fetchGame(id: string, since?: number): Promise<{ answer: Answer | null; chat: number }> {
  const data = await call<(Answer | { same: true }) & { chat?: number }>(`/${id}${since === undefined ? "" : `?v=${since}`}`);
  return { answer: "same" in data ? null : data, chat: data.chat ?? 0 };
}

/** `key` is the position the command was made on: it stands while what this seat decides on is the same. */
export const sendMove = (id: string, version: number, key: string, command: Command) => call<Answer>(`/${id}/move`, { v: version, k: key, cmd: command });
export const sendUndo = (id: string, version: number) => call<Answer>(`/${id}/undo`, { v: version });
export const joinGame = (id: string) => call<{ ok: true }>(`/${id}/join`, {});
export const resignGame = (id: string) => call<{ ok: true }>(`/${id}/resign`, {});

/** One message: the writer's side (null for a member watching) and name, and where the game stood. */
export type ChatMessage = { n: number; at: string; side: Side | null; name: string | null; mine: boolean; text: string; stamp: string | null };
/** The longest message the site takes (inmygoop: CHAT_MAX). */
export const CHAT_MAX = 500;
export const fetchChat = (id: string, after: number) => call<{ messages: ChatMessage[] }>(`/${id}/chat?after=${after}`);
export const sendChat = (id: string, text: string, after: number) => call<{ messages: ChatMessage[] }>(`/${id}/chat`, { text, after });
