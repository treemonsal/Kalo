import { z } from "zod";
import { applyTracked } from "./badges.ts";
import { actionShape, MAX_MIXED, roundDigest, type Action, type Shuffle, type Workspace } from "./learning.ts";

type DurableType = "answer" | "rate" | "sortCard" | "undoSort" | "star" | "cardPass" | "continueLearn" | "start" | "resumeSession";
export type DurableAction = Extract<Action, { type: DurableType }>;
export function isDurableAction(action: { type: string }): action is DurableAction {
  // Older callers without an explicit next ID keep using the existing server-only command.
  if (action.type === "continueLearn") return "nextSessionId" in action && typeof action.nextSessionId === "string"
    && "base" in action && typeof action.base === "string" && action.base.length > 0;
  // A round only starts on the device when it brings its own cards; otherwise the server would mix another order.
  if (action.type === "start") return "round" in action && typeof action.round === "object" && action.round !== null;
  return ["answer", "rate", "sortCard", "undoSort", "star", "cardPass", "resumeSession"].includes(action.type);
}

/** Builds the round here, so it opens at once and also without a connection. */
export function startHere(workspace: Workspace, action: Extract<Action, { type: "start" }>, now: number): Extract<Action, { type: "start" }> {
  // Home supplies sets in due order. Take one batch and leave the others due for the next round.
  const batch = action.mixed && action.mixed.length > MAX_MIXED
    ? { ...action, mixed: [...new Set(action.mixed)].filter(id => id !== action.deckId).slice(0, MAX_MIXED) } : action;
  const session = applyTracked(workspace, batch, now).session!;
  return { ...batch, round: { id: session.id, cards: session.queue, base: roundDigest(workspace, session) } };
}

/** Replaying the same saved request uses the same round order on the device and server. */
export function actionShuffle(identity: string): Shuffle {
  let seed = 2166136261;
  for (const letter of identity) seed = Math.imul(seed ^ letter.charCodeAt(0), 16777619);
  return <T>(input: T[]) => {
    const items = [...input];
    for (let i = items.length - 1; i > 0; i--) {
      seed = Math.imul(seed, 1664525) + 1013904223 | 0;
      const j = Math.floor((seed >>> 0) / 4294967296 * (i + 1));
      [items[i], items[j]] = [items[j], items[i]];
    }
    return items;
  };
}
const envelope = z.object({ id: z.string().uuid(), clientId: z.string().uuid(), sequence: z.number().int().positive().safe(), at: z.number().finite().nonnegative(), action: actionShape.refine(isDurableAction) as unknown as z.ZodType<DurableAction>, content: z.string().max(20).optional() });
export type QueuedAction = { id: string; clientId: string; sequence: number; at: number; action: DurableAction; content?: string };
export type SyncState = { pending: number; phase: "idle" | "saving" | "waiting" | "blocked"; status?: number; error?: string };

/** Rebase outstanding local work over the newest confirmed state, never over an old reply. */
export class WorkspaceProjection {
  private base?: Workspace;
  private ids: string[] = [];
  private value?: Workspace;

  project(base: Workspace, items: readonly QueuedAction[], confirmed: Record<string, number> = {}) {
    const pending = items.filter(item => item.sequence > (confirmed[item.clientId] ?? 0));
    const append = this.base === base && this.ids.length <= pending.length && this.ids.every((id, i) => id === pending[i].id);
    let value = append ? this.value! : base;
    const ids = append ? [...this.ids] : [];
    for (const item of pending.slice(ids.length)) {
      try { value = applyTracked(value, item.action, item.at, actionShuffle(item.id)); ids.push(item.id); }
      catch { break; } // A conflicting action stays in the journal for review; later work never jumps over it.
    }
    this.base = base; this.ids = ids; this.value = value;
    return value;
  }
}
/** The learning state without what the device already holds: no sets, and only the cards whose state changed (null: removed). */
export type SlimWorkspace = Omit<Workspace, "decks" | "reviews" | "progress"> & {
  /** Only when a set changed: all sets in order, the unchanged ones just by their id. */
  decks?: (Workspace["decks"][number] | string)[];
  slim: { reviews: Record<string, Workspace["reviews"][string] | null>; progress: Record<string, Workspace["progress"][string] | null> };
};
function difference<T>(before: Record<string, T>, after: Record<string, T>) {
  const changed: Record<string, T | null> = {};
  // Learning replaces entries and never changes them in place, so the same object means the same state.
  for (const key in after) if (after[key] !== before[key]) changed[key] = after[key];
  for (const key in before) if (!(key in after)) changed[key] = null;
  return changed;
}
function merged<T>(base: Record<string, T>, changed: Record<string, T | null>) {
  const next = { ...base };
  for (const [key, value] of Object.entries(changed)) { if (value === null) delete next[key]; else next[key] = value; }
  return next;
}
/** Null when a set changed and the device cannot take single sets (`partial`); then the whole workspace has to be sent. */
export function slimWorkspace(before: Workspace, after: Workspace, partial = false): SlimWorkspace | null {
  if (before.decks !== after.decks && !partial) return null;
  const { decks, reviews, progress, ...rest } = after;
  const known = new Set(before.decks);
  return { ...rest, ...(before.decks !== decks && { decks: decks.map(deck => known.has(deck) ? deck.id : deck) }), slim: { reviews: difference(before.reviews, reviews), progress: difference(before.progress, progress) } };
}
/** Puts a slim answer back together with the state it was built on. */
export function fullWorkspace(base: Workspace, reply: Workspace | SlimWorkspace): Workspace {
  if (!("slim" in reply)) return reply;
  const { slim, decks, ...rest } = reply;
  const known = new Map(base.decks.map(deck => [deck.id, deck]));
  const whole = decks?.map(deck => typeof deck === "string" ? known.get(deck) : deck);
  if (whole?.some(deck => !deck)) throw new Error("Unvollständige Antwort");
  return { ...rest, decks: whole as Workspace["decks"] | undefined ?? base.decks, reviews: merged(base.reviews, slim.reviews), progress: merged(base.progress, slim.progress) };
}
type Storage = Pick<globalThis.Storage, "getItem" | "setItem">;
type Reply<T> = { status: number; result: T };

/**
 * Only the newest place in a pass counts. The entries before it keep their ID and sequence but not the order of all cards:
 * a few hundred swipes without a connection would otherwise fill the storage of the browser and slow down every further one.
 * Without an order `apply` leaves the pass as it is.
 */
function withoutOldPasses(items: QueuedAction[], next: DurableAction): QueuedAction[] {
  if (next.type !== "cardPass") return items;
  return items.map(item => item.action.type === "cardPass" && item.action.deckId === next.deckId && item.action.direction === next.direction
    ? { ...item, action: { ...item.action, order: [], index: 0, known: [], later: [], done: false } } : item);
}

/** Save before sending. A missing reply is retried with the same identity, never as a new rating. */
export class DurableQueue<T extends { error?: string; revision?: number; retryable?: boolean }> {
  private items: QueuedAction[];
  private waiters = new Map<string, (result: T | null) => void>();
  private running = false;
  private flight?: Promise<void>;
  private stopped = false;
  private current: SyncState;
  private lastAt = 0;
  private readonly key: string;
  private readonly fallbackClient = crypto.randomUUID();
  private readonly options: { owner: string; storage: Storage; send: (item: QueuedAction) => Promise<Reply<T>>; read?: () => Promise<T>;
    lock?: <R>(work: () => R) => Promise<R>; accept: (result: T) => void; changed: (state: SyncState) => void };

  constructor(options: DurableQueue<T>["options"]) {
    this.options = options;
    // Older open tabs cannot parse newer commands (v2: continueLearn, v3: start). Keep their journals intact and separate.
    this.key = "kalo-outbox-v3:" + options.owner;
    this.items = this.read();
    this.current = { pending: this.items.length, phase: this.items.length ? "waiting" : "idle" };
  }

  private read() {
    return this.journal().items;
  }

  private journal() {
    let raw: unknown;
    try { raw = JSON.parse(this.options.storage.getItem(this.key) ?? "null"); } catch { raw = null; }
    const shape = z.object({ owner: z.literal(this.options.owner), clientId: z.string().uuid(), sequence: z.number().int().nonnegative().safe(), items: z.array(envelope).max(1024), legacy: z.record(z.number().int().nonnegative().safe()).default({}) });
    const parsed = shape.safeParse(raw);
    const current = parsed.success ? parsed.data : { owner: this.options.owner, clientId: this.fallbackClient, sequence: 0, items: [] as QueuedAction[], legacy: {} as Record<string, number> };
    // Copy, never delete: an old tab may still be sending or adding legacy ratings.
    // Watermarks prevent an acknowledged copy from being imported on every restart.
    const open = (key: string) => {
      let older: unknown;
      try { older = JSON.parse(this.options.storage.getItem(key + this.options.owner) ?? "null"); } catch { older = null; }
      const journal = shape.safeParse(older);
      return journal.success ? journal.data : undefined;
    };
    const take = (items: QueuedAction[] = [], done: Record<string, number> = {}) => {
      for (const item of items) {
        if (item.sequence <= Math.max(current.legacy[item.clientId] ?? 0, done[item.clientId] ?? 0)) continue;
        if (current.items.length >= 1024) break;
        if (!current.items.some(saved => saved.id === item.id)) current.items.push(item);
        current.legacy[item.clientId] = item.sequence;
      }
    };
    const second = open("kalo-outbox-v2:");
    take(second?.items);
    // What the second journal already took over from the first one either sits in it or is done.
    take(open("kalo-outbox:")?.items, second?.legacy);
    return current;
  }

  private async locked<R>(work: () => R): Promise<R> {
    return this.options.lock ? this.options.lock(work) : work();
  }

  get state() { return this.current; }
  get pendingActions() { return this.read(); }

  private notify(phase: SyncState["phase"], status?: number, error?: string) {
    this.current = { pending: this.items.length, phase, status, error };
    if (!this.stopped) this.options.changed(this.current);
  }

  private save(items: QueuedAction[], client?: { clientId: string; sequence: number }) {
    // A storage failure must not masquerade as a durable save.
    const journal = this.journal();
    const current = client ?? journal;
    this.options.storage.setItem(this.key, JSON.stringify({ owner: this.options.owner, clientId: current.clientId, sequence: current.sequence, items, legacy: journal.legacy }));
    this.items = items;
  }

  private async append(action: DurableAction, at: number, content?: string) {
    if (this.current.phase === "blocked") return Promise.reject(new Error("Prüfe zuerst die noch nicht abgeglichenen Änderungen."));
    let item!: QueuedAction;
    await this.locked(() => {
      const latest = this.journal();
      if (latest.items.length >= 1024) throw new Error("Verbinde Kalo mit dem Internet, um deine Bewertungen zu speichern.");
      // A device may set its clock back between two swipes. The later one must not look older: the server would take that for another device.
      this.lastAt = Math.max(at, this.lastAt, latest.items[latest.items.length - 1]?.at ?? 0);
      item = { id: crypto.randomUUID(), clientId: latest.clientId, sequence: latest.sequence + 1, at: this.lastAt, action, content };
      try { this.save([...withoutOldPasses(latest.items, action), item], item); }
      catch { throw new Error("Dein Browser blockiert das lokale Speichern. Die Bewertung wurde nicht übernommen."); }
    });
    this.notify(this.running ? "saving" : "waiting");
    return item;
  }

  /** Resolves as soon as the action is durably saved, without waiting for the network. */
  async enqueue(action: DurableAction, at = Date.now(), content?: string) {
    const item = await this.append(action, at, content);
    void this.retry();
    return item;
  }

  async submit(action: DurableAction, at = Date.now(), content?: string): Promise<T | null> {
    const item = await this.append(action, at, content);
    const reply = new Promise<T | null>(resolve => this.waiters.set(item.id, resolve));
    void this.retry();
    return reply;
  }

  retry(manual = false): Promise<void> {
    if (this.flight) return this.flight;
    if (this.stopped || this.current.phase === "blocked" && !manual) return Promise.resolve();
    this.flight = this.drain().finally(() => {
      this.flight = undefined;
      // Catch an append at the instant the preceding drain finished, without looping on network failures.
      if (!this.stopped && this.current.phase !== "blocked" && this.current.status === undefined && this.read().length) {
        queueMicrotask(() => void this.retry());
      }
    });
    return this.flight;
  }

  private async drain() {
    this.running = true;
    try {
      while (!this.stopped) {
        await this.locked(() => { this.items = this.read(); });
        if (!this.items.length) break;
        const item = this.items[0];
        this.notify("saving");
        let reply: Reply<T>;
        try { reply = await this.options.send(item); }
        catch { this.notify("waiting", 0); return; }
        if (this.stopped) return;
        if (reply.status < 200 || reply.status >= 300) {
          const temporary = reply.status >= 500 || reply.status === 429 || reply.status === 409 && reply.result.retryable === true;
          if ("workspace" in reply.result) this.options.accept(reply.result);
          this.notify(temporary ? "waiting" : "blocked", reply.status, reply.result.error);
          return;
        }
        // First the new state, then out of the journal: the other way round the action would be missing from both for a moment.
        this.options.accept(reply.result);
        try { await this.locked(() => this.save(this.read().filter(pending => pending.id !== item.id))); }
        catch { this.notify("waiting", 0, "Dein Browser konnte den Speicherstand nicht aktualisieren."); return; }
        this.waiters.get(item.id)?.(reply.result);
        this.waiters.delete(item.id);
      }
      // Another tab may have delivered one of our requests. Read its actual server result.
      if (this.waiters.size && this.options.read && !this.stopped) {
        try {
          const latest = await this.options.read();
          if (this.stopped) return;
          this.options.accept(latest);
          for (const resolve of this.waiters.values()) resolve(latest);
          this.waiters.clear();
        } catch { this.notify("waiting", 0); return; }
      }
      this.notify("idle");
    } finally { this.running = false; }
  }

  async discard() {
    if (this.running) return;
    await this.locked(() => this.save([], { clientId: crypto.randomUUID(), sequence: 0 }));
    for (const resolve of this.waiters.values()) resolve(null);
    this.waiters.clear();
    this.notify("idle");
  }

  dispose() { this.stopped = true; this.waiters.clear(); }
}
