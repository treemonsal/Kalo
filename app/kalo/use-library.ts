"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { badgeText, newBadge } from "../../lib/badges";
import { apply, cardLearningDigest, dayOf } from "../../lib/learning";
import { DurableQueue, WorkspaceProjection, fullWorkspace, isDurableAction, type SyncState } from "../../lib/learning-sync";
import { dayStats, goalOf, streak } from "../../lib/progress";
import type { FriendSummary } from "../../lib/social";
import type { Problem } from "./feedback";
import { takeFirstLoad } from "./first-load";
import { keepLibrary, savedLibrary } from "./offline";
import { play } from "./sound";
import { readStored, writeStored } from "./storage";
import type { Data, Mutate, MutateResult } from "./types";

const POLL_MS = 25_000;
/** Writing the library out takes a small one a few milliseconds. From here on it is felt while learning. */
const SLOW_MS = 150;

/** Turns a failed request into a message with a sensible next step. */
function problemFor(status: number, message: string | undefined, retry: () => void): Problem {
  if (status === 0) return { message: message || "Keine Verbindung. Deine letzte Änderung ist noch nicht gespeichert.", action: { label: "Erneut versuchen", run: retry } };
  if (status === 401) return { message: "Deine Anmeldung ist abgelaufen.", link: { label: "Neu anmelden", href: "/signin-with-chatgpt?return_to=%2F" } };
  if (status >= 500) return { message: message || "Kalo kann gerade nicht speichern.", action: { label: "Erneut versuchen", run: retry } };
  return { message: message || "Diese Änderung war nicht möglich." };
}

export type Celebration = { previous: number; streak: number };
type Options = {
  accountId: string;
  /** State setters, so they never change. */
  setProblem: React.Dispatch<React.SetStateAction<Problem | null>>;
  setNotice: (text: string) => void;
  onGoal: (celebration: Celebration) => void;
};

/**
 * The library of an account on this device: loads it, keeps it fresh, saves changes and keeps a copy for the next start.
 * Learning actions go through the local journal (lib/learning-sync.ts) and count at once, everything else waits for the server.
 */
export function useLibrary({ accountId, setProblem, setNotice, onGoal }: Options) {
  /** What the app shows: the confirmed state with the open local actions on top. */
  const [data, setData] = useState<Data | null>(null);
  const [busy, setBusy] = useState(false);
  const [time, setTime] = useState(0);
  const [sync, setSync] = useState<SyncState>({ pending: 0, phase: "idle" });
  const [offline, setOffline] = useState(false);
  /** The library has become so large that this device takes noticeably long with it. */
  const [slow, setSlow] = useState(false);
  const outbox = useRef<DurableQueue<MutateResult> | null>(null);
  const shown = useRef<Data | null>(null);
  const confirmed = useRef<Data | null>(null);
  const projection = useRef(new WorkspaceProjection());
  const pending = useRef(0);
  const chain = useRef<Promise<unknown>>(Promise.resolve());
  /** Actions that are saved on this device first, one after the other. */
  const localChain = useRef<Promise<unknown>>(Promise.resolve());
  const lastRefresh = useRef(0);
  const refreshSequence = useRef(0);
  const keeping = useRef(0);
  /** Writes the newest state to the device. Waits a moment while things change, but never past the app being put away. */
  const keep = useRef<(() => void) | null>(null);
  const reload = useRef(() => undefined as void);

  /** `quiet`: catching up after the start. What happened on another device is not celebrated a second time. */
  const accept = useCallback((next: Data, quiet = false) => {
    const old = shown.current;
    const previous = confirmed.current;
    if (previous && next.revision < previous.revision) return;
    // Mutation replies leave out friends and push key; keep the last known ones.
    const base = { ...next, friends: next.friends === undefined ? previous?.friends : next.friends, pushKey: next.pushKey ?? previous?.pushKey, storage: next.storage ?? previous?.storage };
    confirmed.current = base;
    if (next !== previous) {
      window.clearTimeout(keeping.current);
      keep.current = () => { window.clearTimeout(keeping.current); keep.current = null; void keepLibrary(accountId, base).then(took => setSlow(took > SLOW_MS && (base.storage?.used ?? 0) > 2_000_000)); };
      keeping.current = window.setTimeout(() => keep.current?.(), 1_200);
    }
    const value = { ...base, workspace: projection.current.project(base.workspace, outbox.current?.pendingActions ?? [], base.confirmed) };
    // The queue reports every step; without anything new there is nothing to draw.
    if (old && next === previous && value.workspace === old.workspace) return;
    shown.current = value;
    setData(value);
    if (!old || quiet) return;
    const now = Date.now(), today = dayOf(now);
    const badge = newBadge(old.workspace, value.workspace, now);
    if (badge) { setNotice("Neues Abzeichen: " + badgeText(badge)); play("gold"); }
    const goal = goalOf(value.workspace);
    const celebrated = "kalo-goal:" + accountId;
    if (dayStats(old.workspace, today).points < goal && dayStats(value.workspace, today).points >= goal && readStored(celebrated) !== today) {
      writeStored(celebrated, today);
      play("goal");
      onGoal({ previous: streak(old.workspace, now).days, streak: streak(value.workspace, now).days });
    }
  }, [accountId, setNotice, onGoal]);

  useEffect(() => {
    const queue = new DurableQueue<MutateResult>({
      owner: accountId,
      storage: { getItem: key => { try { return localStorage.getItem(key); } catch { return null; } }, setItem: (key, value) => localStorage.setItem(key, value) },
      lock: work => navigator.locks ? navigator.locks.request("kalo-outbox:" + accountId, work) : Promise.resolve(work()),
      send: async item => {
        const base = confirmed.current;
        const response = await fetch("/api/workspace", {
          method: "POST", headers: { "Content-Type": "application/json", "X-Kalo-Account": accountId }, signal: AbortSignal.timeout(15_000),
          body: JSON.stringify({ requestId: item.id, clientId: item.clientId, sequence: item.sequence, at: item.at, action: item.action, content: item.content, known: base?.revision, partial: true }),
        });
        const result = await response.json() as MutateResult;
        if (response.ok && !result.workspace) throw new Error("Unvollständige Antwort");
        // At a known revision the server only sends what changed.
        if (base && result.workspace) result.workspace = fullWorkspace(base.workspace, result.workspace);
        return { status: response.status, result };
      },
      accept: next => { if (next.workspace) accept(next); setTime(Date.now()); },
      changed: state => { setSync(state); if (confirmed.current) accept(confirmed.current); },
    });
    outbox.current = queue;
    queueMicrotask(() => { setSync(queue.state); void queue.retry(); });
    const retry = () => { if (!document.hidden) void queue.retry(); };
    window.addEventListener("online", retry);
    window.addEventListener("focus", retry);
    window.addEventListener("storage", retry);
    document.addEventListener("visibilitychange", retry);
    const timer = window.setInterval(retry, POLL_MS);
    return () => {
      queue.dispose();
      outbox.current = null;
      window.removeEventListener("online", retry);
      window.removeEventListener("focus", retry);
      window.removeEventListener("storage", retry);
      document.removeEventListener("visibilitychange", retry);
      window.clearInterval(timer);
    };
  }, [accountId, accept]);

  const refresh = useCallback(async (force = false) => {
    const started = Date.now();
    if (pending.current || (!force && started - lastRefresh.current < 2_000)) return;
    lastRefresh.current = started;
    const requestNumber = ++refreshSequence.current;
    const starting = !shown.current;
    try {
      // The copy on this device shows at once; the server then only says what is new.
      const early = takeFirstLoad();
      if (starting) {
        const kept = await savedLibrary(accountId);
        if (kept && !shown.current) { accept(kept); setTime(Date.now()); }
      }
      const known = shown.current?.revision;
      const ask = (known?: number) => fetch("/api/workspace" + (known === undefined ? "" : "?known=" + known), { cache: "no-store", headers: { "X-Kalo-Account": accountId } });
      // Asked without a copy, the early answer is complete and fits any state. Otherwise it only fits the copy it asked about.
      const fits = early && (early.known === null || early.known === known);
      if (early && !fits) void early.response.then(response => response.body?.cancel()).catch(() => undefined);
      const result = await (fits ? early.response : ask(known));
      if (result.status === 401) { setProblem(problemFor(401, undefined, () => undefined)); return; }
      if (!result.ok) throw new Error();
      const next = await result.json() as Data | { unchanged: true; friends?: FriendSummary[] };
      if (requestNumber !== refreshSequence.current) return;
      if (!("unchanged" in next)) accept(next, starting);
      else if (confirmed.current && known === confirmed.current.revision && next.friends !== undefined) accept({ ...confirmed.current, friends: next.friends });
      setTime(Date.now());
      setOffline(false);
      setProblem(current => current?.action?.label === "Erneut laden" ? null : current);
    } catch {
      if (requestNumber !== refreshSequence.current) return;
      // Learning goes on with the state on this device, so a missing connection is a quiet note and not an error.
      if (shown.current) { setOffline(true); return; }
      setProblem({
        message: "Dein Lernstand konnte nicht geladen werden. Prüfe die Verbindung.",
        action: { label: "Erneut laden", run: () => reload.current() },
      });
    }
  }, [accept, accountId, setProblem]);

  useEffect(() => { reload.current = () => void refresh(true); }, [refresh]);

  useEffect(() => {
    // Deferred so the first load never updates state inside the effect itself.
    queueMicrotask(() => void refresh(true));
    const handle = () => { if (document.hidden) keep.current?.(); else void refresh(); };
    const online = () => void refresh(true);
    window.addEventListener("focus", handle);
    window.addEventListener("online", online);
    document.addEventListener("visibilitychange", handle);
    const timer = window.setInterval(handle, POLL_MS);
    return () => {
      window.removeEventListener("focus", handle);
      window.removeEventListener("online", online);
      document.removeEventListener("visibilitychange", handle);
      window.clearInterval(timer);
    };
  }, [refresh]);

  // Learning continues after durable local storage; server replies rebase the outstanding actions in order.
  const mutate = useCallback<Mutate>(async function mutate(action, options = {}) {
    if (!shown.current) return null;
    if (isDurableAction(action)) {
      const keepAction = async () => {
        try {
          if (!options.silent) setProblem(null);
          if (options.skip?.()) { options.onDone?.(true, 200); return shown.current as MutateResult; }
          if (!outbox.current || !shown.current) throw new Error("Dein Lernstand wird noch geladen.");
          apply(shown.current.workspace, action, Date.now()); // Reject invalid actions before saving them to the outbox.
          const card = action.type === "sortCard" ? shown.current.workspace.decks.find(deck => deck.id === action.deckId)?.cards.find(card => card.id === action.cardId) : undefined;
          await outbox.current.enqueue(action, undefined, card ? cardLearningDigest(card) : undefined);
          if (confirmed.current) accept(confirmed.current);
          setTime(Date.now());
          options.onDone?.(true, 200);
          return shown.current as MutateResult;
        } catch (error) {
          options.onDone?.(false, 400);
          setProblem({ message: error instanceof Error ? error.message : "Die Bewertung konnte nicht gesichert werden." });
          return null;
        }
      };
      // One after the other: «Rückgängig» right after a rating is checked against the state that already holds this rating.
      const kept = localChain.current.then(keepAction);
      localChain.current = kept;
      return kept;
    }
    if (pending.current && !options.queue) return null;
    pending.current += 1;
    setBusy(true);
    if (!options.silent) setProblem(null);
    const again = options.retry ?? (() => void mutate(action, options));
    const run = async (): Promise<MutateResult | null> => {
      let status = 0;
      try {
        await localChain.current;
        if (outbox.current?.state.pending) {
          await outbox.current.retry();
          if (outbox.current.state.pending) throw new Error("Deine Bewertungen sind auf diesem Gerät gesichert. Verbinde Kalo mit dem Internet, bevor du diese Änderung speicherst.");
        }
        if (options.skip?.()) { options.onDone?.(true, 200); return shown.current as MutateResult; }
        const base = confirmed.current;
        const response = await fetch("/api/workspace", {
          method: "POST", headers: { "Content-Type": "application/json", "X-Kalo-Account": accountId },
          body: JSON.stringify({ revision: shown.current?.revision, action, known: base?.revision, partial: true }),
        });
        status = response.status;
        const result = await response.json() as MutateResult;
        if (base && result.workspace) result.workspace = fullWorkspace(base.workspace, result.workspace);
        if (result.workspace) accept(result);
        if (!response.ok) {
          options.onDone?.(false, status);
          if (!options.silent) setProblem(problemFor(status, result.error, again));
          return null;
        }
        setTime(Date.now());
        options.onDone?.(true, status);
        return result;
      } catch (error) {
        options.onDone?.(false, status);
        if (!options.silent) setProblem(problemFor(status, outbox.current?.state.pending && error instanceof Error ? error.message : undefined, again));
        return null;
      } finally {
        pending.current -= 1;
        if (!pending.current) setBusy(false);
      }
    };
    const task = chain.current.then(run);
    chain.current = task.catch(() => undefined);
    return task;
  }, [accept, accountId, setProblem]);

  /** Sends what waits on this device and asks for news, both at once. */
  const syncNow = useCallback(() => { void outbox.current?.retry(true); void refresh(true); }, [refresh]);
  /** Forgets local actions the server refuses. Rejects when the browser blocks its storage. */
  const discardPending = useCallback(async () => {
    await outbox.current?.discard();
    window.setTimeout(() => void refresh(true), 0);
  }, [refresh]);
  /** The newest known sets, also in the middle of a running change when the drawn state is one step behind. */
  const newest = useCallback(() => shown.current?.workspace, []);

  return { data, busy, time, sync, offline, slow, mutate, newest, syncNow, discardPending };
}
