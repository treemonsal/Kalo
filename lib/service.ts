import { ACCOUNT_LIMIT, BACKUP_LIMIT, LEARNING_LIMIT } from "./storage-limits.ts";
export { ACCOUNT_LIMIT, LEARNING_LIMIT } from "./storage-limits.ts";
import { z } from "zod";
import { applyTracked } from "./badges.ts";
import { ConflictError, actionShape, cardLearningDigest, deckInput, empty, MAX_CARDS, type Card, type CardInput, type Workspace } from "./learning.ts";
import type { PushSettings } from "./push.ts";
import { friendSummaries, notice, publicDuel, runSocial, socialShape, type Duel, type FriendRef, type Share } from "./social.ts";
import { isDurableAction, actionShuffle, slimWorkspace } from "./learning-sync.ts";
import { PICTURE_MAX, PICTURE_PREFIX, pictureBytes, pictureKey, pictureUrl, type StoredPicture } from "./picture.ts";
import { explainPair } from "./explanations.ts";
import { hashOf, join, pageKeys, pagePrefix, slicesOf, split, type Page } from "./account-pages.ts";

type Draft = { id: string; title: string; cards: CardInput[]; created: number };
type Selection = { token: string; deckId: string; title: string; cards: Card[]; expires: number };
export type Account = {
  revision: number; workspace: Workspace; drafts: Draft[]; selections: Selection[];
  partner?: { id: string; name: string }; published?: Record<string, string>; push?: PushSettings;
  friends?: FriendRef[];
  /** Own name and picture. Without a name, the sign-in name is used. */
  profile?: Profile;
  syncClients?: Record<string, number>;
};
export type Profile = { name?: string; picture?: string };
export type SocialAccount = Pick<Account, "friends" | "partner" | "profile" | "workspace">;

/** Own profile pictures arrive as a small square JPEG data URL, made in the browser, and are stored in their own row (lib/picture.ts). */
const pictureShape = z.string().max(PICTURE_MAX).refine(value => value.startsWith(PICTURE_PREFIX) && /^[A-Za-z0-9+/]+=*$/.test(value.slice(PICTURE_PREFIX.length)), "Ungültiges Bild.");

/** What fits into one database row. The database takes 2 MB; larger accounts are split over several rows. */
export const ROW_LIMIT = 1_450_000;
/** Below this a split account goes back into one row. Clearly less than ROW_LIMIT, so it does not flip with every card. */
const JOIN_LIMIT = 1_000_000;
/** Rows are read and written in portions of about this size. */
const PORTION = 4_000_000;
const FULL = "Dein Speicher ist voll. Lösche Sets, die du nicht mehr brauchst.";
/** How the account was stored when it was read, and how large it is. */
const stored = new WeakMap<Account, { pages: Page[]; bytes: number }>();
const sizeOf = (text: string) => new TextEncoder().encode(text).length;

export class AccountStore {
  private readonly db: D1Database;

  constructor(db: D1Database) {
    this.db = db;
  }

  async read(owner: string): Promise<Account> {
    for (let attempt = 0; attempt < WRITE_ATTEMPTS; attempt += 1) {
      const record = await this.db.prepare("SELECT revision, payload FROM accounts WHERE owner = ?")
        .bind(owner).first<{ revision: number; payload: string }>();
      if (!record) return { revision: 0, workspace: empty(), drafts: [], selections: [] };
      const { pages, write, ...main } = JSON.parse(record.payload) as Omit<Account, "revision"> & { pages?: Page[]; write?: string };
      void write;
      const data = pages ? await this.readPages(owner, main, pages) : main;
      // Someone else saved in between and replaced a page: start again with the new list.
      if (!data) continue;
      const account = { ...data, revision: record.revision };
      stored.set(account, { pages: pages ?? [], bytes: sizeOf(record.payload) + (pages ?? []).reduce((sum, page) => sum + page.bytes, 0) });
      return account;
    }
    throw new Error("Account changed too often while reading");
  }

  private async readPages(owner: string, main: Omit<Account, "revision">, pages: Page[]) {
    const whole = join(main);
    for (let from = 0; from < pages.length;) {
      let to = from, bytes = 0;
      do bytes += pages[to++].bytes; while (to < pages.length && bytes + pages[to].bytes <= PORTION);
      const part = pages.slice(from, to);
      const { results } = await this.db.prepare("SELECT owner, payload FROM accounts WHERE owner IN (SELECT value FROM json_each(?))")
        .bind(JSON.stringify(part.flatMap(page => pageKeys(owner, page)))).all<{ owner: string; payload: string }>();
      const texts = new Map(results.map(row => [row.owner, row.payload]));
      for (const page of part) {
        const slices = pageKeys(owner, page).map(key => texts.get(key));
        if (slices.some(slice => slice === undefined)) return null;
        whole.add(page.kind, slices.join(""));
      }
      from = to;
    }
    return whole.done();
  }

  async revision(owner: string): Promise<number> {
    const record = await this.db.prepare("SELECT revision FROM accounts WHERE owner = ?")
      .bind(owner).first<{ revision: number }>();
    return record?.revision ?? 0;
  }

  /** Only the profile, friendship references and aggregate progress. Never load a friend's cards. */
  async readSocial(owner: string): Promise<SocialAccount> {
    const record = await this.db.prepare(`SELECT json_object(
      'friends', json_extract(payload, '$.friends'), 'partner', json_extract(payload, '$.partner'),
      'profile', json_extract(payload, '$.profile'), 'goal', json_extract(payload, '$.workspace.goal'),
      'stats', json_extract(payload, '$.workspace.stats')) AS payload FROM accounts WHERE owner = ?`)
      .bind(owner).first<{ payload: string }>();
    if (!record) return { workspace: empty() };
    const { goal, stats, ...social } = JSON.parse(record.payload);
    return { ...social, workspace: { ...empty(), ...(goal == null ? {} : { goal }), ...(stats == null ? {} : { stats }) } };
  }

  /** One SQL statement commits both sides and the invite together, only if every revision still matches.
   * New account rows are initialized separately before this method; those empty rows carry no friendship.
   * The materialized CTE fixes the revision check before any row is updated (SQLite/D1).
   */
  async writeSocial(accounts: { owner: string; account: Account }[], invite?: { key: string; revision: number; data: unknown }) {
    const rows = accounts.map(({ owner, account }) => {
      const { revision, ...data } = account;
      const pages = stored.get(account)?.pages ?? [];
      // Friendships never touch a set, so the pages of a large account stay as they are.
      return { owner, revision, payload: JSON.stringify(pages.length ? { ...split(data).main, pages } : data) };
    });
    if (invite) rows.push({ owner: invite.key, revision: invite.revision, payload: JSON.stringify(invite.data) });
    if (rows.some(row => sizeOf(row.payload) > ROW_LIMIT * 1.3)) throw new InputError(FULL);
    const checks = rows.map(() => "(owner = ? AND revision = ?)").join(" OR ");
    const cases = rows.map(() => "WHEN ? THEN ?").join(" ");
    const ids = rows.map(() => "?").join(", ");
    const operation = this.db.prepare(`WITH ready AS MATERIALIZED (SELECT COUNT(*) AS total FROM accounts WHERE ${checks})
      UPDATE accounts SET payload = CASE owner ${cases} END, revision = revision + 1
      WHERE owner IN (${ids}) AND (SELECT total FROM ready) = ?`)
      .bind(...rows.flatMap(row => [row.owner, row.revision]), ...rows.flatMap(row => [row.owner, row.payload]), ...rows.map(row => row.owner), rows.length);
    return (await operation.run()).meta.changes === rows.length;
  }

  /** Rows for shared things ("share:…", "duel:…"), stored as JSON in the same table. */
  async getRecord<T>(recordKey: string): Promise<{ revision: number; data: T } | null> {
    const record = await this.db.prepare("SELECT revision, payload FROM accounts WHERE owner = ?")
      .bind(recordKey).first<{ revision: number; payload: string }>();
    return record ? { revision: record.revision, data: JSON.parse(record.payload) as T } : null;
  }

  async putRecord(recordKey: string, revision: number, data: unknown) {
    const payload = JSON.stringify(data);
    if (sizeOf(payload) > ROW_LIMIT) throw new InputError("Das ist zu gross zum Teilen.");
    const operation = revision === 0
      ? this.db.prepare("INSERT OR IGNORE INTO accounts (owner, revision, payload) VALUES (?, 1, ?)").bind(recordKey, payload)
      : this.db.prepare("UPDATE accounts SET revision = revision + 1, payload = ? WHERE owner = ? AND revision = ?").bind(payload, recordKey, revision);
    return (await operation.run()).meta.changes === 1;
  }

  async dropRecord(recordKey: string) {
    await this.db.prepare("DELETE FROM accounts WHERE owner = ?").bind(recordKey).run();
  }

  /** Accounts with at least one push subscription. */
  async pushOwners() {
    const rows = await this.db.prepare("SELECT owner FROM accounts WHERE owner NOT LIKE '%:%' AND payload LIKE ?")
      .bind('%"subs":[{%').all<{ owner: string }>();
    return rows.results.map(row => row.owner);
  }

  /** False when someone else saved in the meantime; nothing has changed then. */
  async write(owner: string, account: Account, limit = ACCOUNT_LIMIT) {
    const { revision, ...data } = account;
    const before = stored.get(account);
    if (!before?.pages.length) {
      const payload = JSON.stringify(data), bytes = sizeOf(payload);
      if (bytes <= ROW_LIMIT) return this.commit(owner, account, payload, [], bytes, before === undefined && revision > 0);
    }
    const { main, pieces } = split(data);
    // The same text is the same page. Only sets that changed are written again.
    const known = new Map(before?.pages.map(page => [page.kind + page.hash, page]));
    const pages: Page[] = [], added: string[] = [];
    let bytes = sizeOf(JSON.stringify(main)), rows: [string, string][] = [], waiting = 0;
    const flush = async () => {
      if (rows.length) await this.db.batch(rows.map(([rowKey, text]) => this.db.prepare("INSERT INTO accounts (owner, revision, payload) VALUES (?, 1, ?)").bind(rowKey, text)));
      rows = []; waiting = 0;
    };
    // A lost reply to the final batch does not prove the transaction failed. The new pages may be live.
    let committing = false;
    const drop = async () => { if (added.length) await this.db.prepare("DELETE FROM accounts WHERE owner IN (SELECT value FROM json_each(?))").bind(JSON.stringify(added)).run(); };
    try {
      for (const piece of pieces()) {
        const measured = await hashOf(piece.text);
        bytes += measured.bytes;
        if (bytes > limit) throw new InputError(FULL);
        const old = known.get(piece.kind + measured.hash);
        if (old) { pages.push(old); known.delete(piece.kind + measured.hash); continue; }
        const slices = slicesOf(piece.text);
        const page: Page = { kind: piece.kind, id: crypto.randomUUID(), slices: slices.length, ...measured };
        pages.push(page);
        pageKeys(owner, page).forEach((rowKey, i) => { rows.push([rowKey, slices[i]]); added.push(rowKey); });
        waiting += measured.bytes;
        if (waiting >= PORTION) await flush();
      }
      // Nothing has been written up to here: portions are larger than this.
      if (bytes <= JOIN_LIMIT) {
        const payload = JSON.stringify(data);
        return await this.commit(owner, account, payload, [], sizeOf(payload), true);
      }
      await flush();
      const payload = JSON.stringify({ ...main, pages });
      // Everything that belongs to no set still has to fit into the account row.
      if (sizeOf(payload) > ROW_LIMIT * 1.3) throw new InputError(FULL);
      committing = true;
      const saved = await this.commit(owner, account, payload, pages, bytes, true);
      if (!saved) await drop();
      return saved;
    } catch (error) {
      if (!committing) await drop().catch(() => undefined);
      throw error;
    }
  }

  /** Replaces the account row if it is still the one that was read. In the same transaction, pages nobody lists any more go. */
  private async commit(owner: string, account: Account, payload: string, pages: Page[], bytes: number, clean: boolean) {
    const { revision } = account;
    // Names this very write, so that only the winner of two simultaneous writes tidies up.
    const write = crypto.randomUUID();
    const text = clean ? "{\"write\":\"" + write + "\"," + payload.slice(1) : payload;
    const save = revision === 0
      ? this.db.prepare("INSERT OR IGNORE INTO accounts (owner, revision, payload) VALUES (?, 1, ?)").bind(owner, text)
      : this.db.prepare("UPDATE accounts SET revision = revision + 1, payload = ? WHERE owner = ? AND revision = ?").bind(text, owner, revision);
    const result = clean ? (await this.db.batch([save, this.db.prepare(`DELETE FROM accounts WHERE owner >= ? AND owner < ? AND owner NOT IN (SELECT value FROM json_each(?))
      AND EXISTS (SELECT 1 FROM accounts WHERE owner = ? AND revision = ? AND json_extract(payload, '$.write') = ?)`)
      .bind(pagePrefix(owner), "page:" + owner + ";", JSON.stringify(pages.flatMap(page => pageKeys(owner, page))), owner, revision + 1, write)]))[0] : await save.run();
    const saved = result.meta.changes === 1;
    if (saved) stored.set(account, { pages, bytes });
    return saved;
  }
}

const key = z.string().uuid();
const share = z.object({
  type: z.literal("share"), deckId: key, cardIds: z.array(key).min(1).max(80),
});
const discard = z.object({ type: z.literal("discard"), draftId: key });
const revoke = z.object({ type: z.literal("revoke"), token: key });
const profile = z.object({ type: z.literal("profile"), name: z.string().trim().max(30).optional(), picture: pictureShape.nullable().optional() });
// Actions are commands, so the server applies them to the newest state. The revision is only informational.
const mutation = z.object({
  revision: z.number().int().nonnegative().optional(), action: z.union([actionShape, share, discard, revoke, profile]),
  requestId: key.optional(), at: z.number().finite().nonnegative().optional(),
  clientId: key.optional(), sequence: z.number().int().positive().safe().optional(),
  content: z.string().max(20).optional(),
  /** The library revision whose sets the device already holds; the answer then only brings what changed. */
  known: z.number().int().nonnegative().optional(),
  /** The device can also put changed sets together with the ones it has. */
  partial: z.literal(true).optional(),
});
const WRITE_ATTEMPTS = 3;
class InputError extends Error {}
function json(body: unknown, status = 200) {
  return Response.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
}
function ownerOf(req: Request) {
  const owner = req.headers.get("oai-authenticated-user-id")?.trim();
  return owner && !owner.includes(":") ? owner : undefined;
}
function nameOf(req: Request) {
  const full = req.headers.get("oai-authenticated-user-full-name");
  if (full) {
    try { return decodeURIComponent(full).trim().split(/\s+/)[0].slice(0, 30) || "Jemand"; } catch { /* fall through */ }
  }
  return req.headers.get("oai-authenticated-user-email")?.split("@")[0].slice(0, 30) || "Jemand";
}
/** The name others see: the own one if set, otherwise the sign-in name. */
function displayName(account: Account, req: Request) {
  return account.profile?.name || nameOf(req);
}
function visible(account: Account, req: Request) {
  return {
    profile: { name: displayName(account, req), picture: pictureUrl(account.profile?.picture), custom: Boolean(account.profile?.name) },
    workspace: account.workspace, drafts: account.drafts, revision: account.revision, published: account.published ?? {}, confirmed: account.syncClients ?? {},
    push: { enabled: Boolean(account.push?.subs.length), morning: account.push?.morning ?? "06:45", evening: account.push?.evening ?? "19:30" },
  };
}
async function socialVisible(store: AccountStore, account: SocialAccount, owner: string, now: number) {
  const friends = await friendSummaries(store, account, owner, now);
  const first = friends[0];
  const partner = first ? { name: first.name, picture: first.picture, streak: first.streak, shared: first.shared, todayDone: first.todayDone, todayPoints: first.todayPoints, goal: first.goal } : null;
  return { friends, partner };
}
/** How full the account is, so the app can warn long before saving fails. Measured on full loads and changed sets, not on every swipe. */
function storageOf(account: Account) {
  return { used: stored.get(account)?.bytes ?? sizeOf(JSON.stringify({ ...account, revision: undefined })), limit: ACCOUNT_LIMIT };
}
async function currentVisible(store: AccountStore, account: Account, req: Request, owner: string, now: number) {
  return { ...visible(account, req), ...await socialVisible(store, account, owner, now) };
}
async function body(req: Request, limit = 1_500_000): Promise<unknown> {
  if (!req.headers.get("content-type")?.toLowerCase().startsWith("application/json")) throw new InputError("JSON erwartet.");
  const reader = req.body?.getReader();
  if (!reader) throw new InputError("Leere Anfrage.");
  const decoder = new TextDecoder();
  let size = 0;
  let raw = "";
  for (;;) {
    const result = await reader.read();
    if (result.done) break;
    size += result.value.byteLength;
    if (size > limit) {
      await reader.cancel();
      throw new InputError("Die Anfrage ist zu gross.");
    }
    raw += decoder.decode(result.value, { stream: true });
  }
  try { return JSON.parse(raw + decoder.decode()); }
  catch { throw new InputError("Ungültiges JSON."); }
}

// Browsers send Sec-Fetch-Site. Only requests from this very origin may change data,
// not sibling sites on the same parent domain. Clients without the header are not browsers.
function trustedOrigin(req: Request) {
  const site = req.headers.get("sec-fetch-site");
  return site === null || site === "same-origin" || site === "none";
}

type Mutation = z.infer<typeof mutation>["action"];
class Rejection extends Error {
  readonly status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

/** `picture` is the token of a picture row stored just before, for a profile action that sets a new picture. */
function change(account: Account, action: Mutation, now: number, identity?: string, picture?: string) {
  account.selections = account.selections.filter(item => item.expires > now);
  if (action.type === "share") {
    const deck = account.workspace.decks.find(item => item.id === action.deckId);
    const ids = new Set(action.cardIds);
    const cards = deck?.cards.filter(card => ids.has(card.id));
    if (!deck || !cards || cards.length !== ids.size) throw new Rejection("Diese Karten wurden nicht gefunden.", 404);
    const token = crypto.randomUUID();
    account.selections = [{ token, deckId: deck.id, title: deck.title, cards, expires: now + 3_600_000 },
      ...account.selections].slice(0, 5);
    return token;
  }
  if (action.type === "profile") {
    const next: Profile = { ...account.profile };
    if (action.name !== undefined) { if (action.name) next.name = action.name; else delete next.name; }
    if (action.picture !== undefined) { if (picture) next.picture = picture; else delete next.picture; }
    account.profile = next;
  } else if (action.type === "revoke") {
    account.selections = account.selections.filter(item => item.token !== action.token);
  } else if (action.type === "discard") {
    account.drafts = account.drafts.filter(draft => draft.id !== action.draftId);
  } else {
    if (action.type === "save" && action.draftId && !account.drafts.some(d => d.id === action.draftId)
      // Its set is there: the draft was taken over, only the answer got lost.
      && !account.workspace.decks.some(d => d.id === action.newId)) {
      throw new Rejection("Dieser Entwurf wurde bereits übernommen oder entfernt.", 409);
    }
    try { account.workspace = applyTracked(account.workspace, action, now, identity ? actionShuffle(identity) : undefined); }
    catch (error) {
      if (error instanceof ConflictError) throw new Rejection(error.message, 409);
      throw new Rejection(error instanceof Error ? error.message : "Aktion fehlgeschlagen.", 400);
    }
    if (action.type === "save" && action.draftId) account.drafts = account.drafts.filter(d => d.id !== action.draftId);
    if (action.type === "delete") account.selections = account.selections.filter(item => item.deckId !== action.deckId);
    if (action.type === "restore") account.selections = [];
  }
  return undefined;
}

/** A read initiated from the current card. Provider URLs and card content are selected on the server. */
export async function explainApi(req: Request, store: AccountStore, lookup: (url: string, init?: RequestInit) => Promise<Response> = fetch) {
  const owner = ownerOf(req);
  if (!owner) return json({ error: "Melde dich mit ChatGPT an." }, 401);
  if (req.method !== "POST") return json({ error: "Methode nicht verfügbar." }, 405);
  if (!trustedOrigin(req)) return json({ error: "Anfrage abgelehnt." }, 403);
  try {
    const input = z.object({ deckId: key, cardId: key }).safeParse(await body(req));
    if (!input.success) return json({ error: "Ungültige Karte." }, 400);
    const account = await store.read(owner);
    const card = account.workspace.decks.find(d => d.id === input.data.deckId)?.cards.find(c => c.id === input.data.cardId);
    if (!card) return json({ error: "Diese Karte wurde nicht gefunden." }, 404);
    return json(await explainPair(card.front, card.back, lookup));
  } catch { return json({ error: "Die Erklärung konnte nicht geladen werden." }, 400); }
}

export async function api(req: Request, store: AccountStore, now = Date.now(), options: { pushKey?: string } = {}) {
  // Images load without the app's sign-in headers. The token is random and changes with every new picture.
  const pictureToken = req.method === "GET" ? new URL(req.url).searchParams.get("picture") : null;
  if (pictureToken !== null) {
    const picture = z.string().uuid().safeParse(pictureToken).success ? await store.getRecord<StoredPicture>(pictureKey(pictureToken)) : null;
    if (!picture) return json({ error: "Bild nicht gefunden." }, 404);
    return new Response(pictureBytes(picture.data), { headers: { "Content-Type": "image/jpeg", "Cache-Control": "private, max-age=31536000, immutable", "X-Content-Type-Options": "nosniff" } });
  }
  const owner = ownerOf(req);
  if (!owner) return json({ error: "Melde dich mit ChatGPT an." }, 401);
  // A cached page or an old tab may still belong to the account used before a sign-in change.
  const expectedOwner = req.headers.get("X-Kalo-Account");
  if (expectedOwner !== null && expectedOwner !== owner) return json({ error: "Das Konto hat gewechselt. Öffne Kalo erneut." }, 401);
  if (req.method === "GET") {
    const params = new URL(req.url).searchParams;
    const shareToken = params.get("share");
    if (shareToken) {
      const share = await store.getRecord<Share>("share:" + shareToken);
      if (!share) return json({ error: "Dieser Link ist ungültig oder wurde zurückgezogen." }, 404);
      const { title, ownerName, imports, cards } = share.data;
      return json({ share: { title, ownerName, imports, count: cards.length, sample: cards.slice(0, 3), own: share.data.owner === owner } });
    }
    const duelToken = params.get("duel");
    if (duelToken) {
      const duel = await store.getRecord<Duel>("duel:" + duelToken);
      if (!duel) return json({ error: "Dieses Duell gibt es nicht mehr." }, 404);
      return json({ duel: publicDuel(duel.data, owner) });
    }
    if (params.get("notice")) return json(notice(await store.read(owner), now));
    // Polling sends the known revision. An unchanged library costs one small query instead of the whole payload.
    const known = params.get("known");
    if (known !== null && Number(known) === await store.revision(owner)) {
      // A friend's profile or progress can change without changing this account's library revision.
      return json({ unchanged: true, revision: Number(known), ...await socialVisible(store, await store.readSocial(owner), owner, now) });
    }
    const account = await store.read(owner);
    return json({ ...visible(account, req), ...await socialVisible(store, account, owner, now), pushKey: options.pushKey ?? null, storage: storageOf(account) });
  }
  if (req.method !== "POST") return json({ error: "Methode nicht verfügbar." }, 405);
  if (!trustedOrigin(req)) return json({ error: "Anfrage abgelehnt." }, 403);
  try {
    // A backup of a full account comes in one piece.
    const input = await body(req, BACKUP_LIMIT);
    const social = z.object({ action: socialShape }).safeParse(input);
    if (social.success) {
      const reply = await runSocial(store, { id: owner, signInName: nameOf(req), name: async () => displayName(await store.read(owner), req) }, social.data.action, now);
      const { account, ...rest } = reply.body as { account?: Account };
      if (!account) return json(rest, reply.status);
      return json({ ...visible(account, req), ...await socialVisible(store, account, owner, now), ...rest }, reply.status);
    }
    const parsed = mutation.safeParse(input);
    if (!parsed.success) return json({ error: "Prüfe die Felder. Pro Karte sind 1500 Zeichen je Seite erlaubt." }, 400);
    const { action, requestId, at, content, clientId, sequence, known, partial } = parsed.data;
    if (requestId && (!clientId || !sequence) || !requestId && (clientId || sequence)) return json({ error: "Die lokale Anfrage ist unvollständig." }, 400);
    if (requestId && !isDurableAction(action)) return json({ error: "Diese Aktion kann nicht nachträglich übertragen werden." }, 400);
    // Replies to learning actions (swipes, answers, ratings) leave out friends: the app keeps the last known ones,
    // and a swipe must not read every friend's account. Other changes still bring friends along.
    const reply = async (account: Account, before = account.workspace) => {
      const full = isDurableAction(action) ? visible(account, req) : { ...await currentVisible(store, account, req, owner, now), storage: storageOf(account) };
      // A device that holds exactly this revision only needs what changed, not every card of the account.
      const slim = known === account.revision ? slimWorkspace(before, account.workspace, partial) : null;
      return slim ? { ...full, workspace: slim } : full;
    };
    const picture = action.type === "profile" && action.picture ? crypto.randomUUID() : undefined;
    if (picture && action.type === "profile" && action.picture) await store.putRecord(pictureKey(picture), 0, { owner, data: action.picture } satisfies StoredPicture);
    for (let attempt = 0; attempt < WRITE_ATTEMPTS; attempt += 1) {
      const account = await store.read(owner);
      const previous = account.profile?.picture;
      const before = account.workspace;
      if (clientId && sequence) {
        const confirmed = account.syncClients?.[clientId] ?? 0;
        if (sequence <= confirmed) return json(await reply(account));
        if (sequence !== confirmed + 1) return json({ ...await reply(account), error: "Eine frühere Bewertung wird noch übertragen.", retryable: true }, 409);
      }
      if (requestId && content && action.type === "sortCard") {
        const card = account.workspace.decks.find(deck => deck.id === action.deckId)?.cards.find(card => card.id === action.cardId);
        if (!card || cardLearningDigest(card) !== content) return json({ ...await reply(account), error: "Diese Karte wurde inzwischen bearbeitet. Prüfe die lokale Bewertung." }, 409);
      }
      let token: string | undefined;
      const actionTime = requestId && at !== undefined ? Math.min(at, now) : now;
      if (requestId && (action.type === "sortCard" || action.type === "rate" || action.type === "cardPass")) {
        const review = action.type === "sortCard" ? account.workspace.reviews[action.cardId + ":" + action.direction]
          : action.type === "rate" ? account.workspace.reviews[(account.workspace.session?.queue[action.cursor] ?? "") + ":" + account.workspace.session?.direction] : undefined;
        const pass = action.type === "cardPass" ? account.workspace.passes?.[action.deckId + ":" + action.direction] : undefined;
        if (review?.lastReview && Date.parse(review.lastReview) > actionTime || pass && pass.updated > actionTime) {
          return json({ ...await reply(account), error: "Diese Karten wurden inzwischen auf einem anderen Gerät weiter gelernt. Prüfe die lokalen Bewertungen." }, 409);
        }
      }
      try { token = change(account, action, actionTime, requestId, picture); }
      catch (error) {
        if (!(error instanceof Rejection)) throw error;
        if (picture) await store.dropRecord(pictureKey(picture));
        // The current state goes along, so the client shows what actually happened.
        return json({ ...await reply(account), error: error.message }, error.status);
      }
      if (clientId && sequence) account.syncClients = { ...account.syncClients, [clientId]: sequence };
      // Learning, and making room by deleting, still work above the limit for new content.
      // Restored progress may use the learning reserve, but new card texts may not.
      if (action.type === "restore") {
        let content = 0;
        for (const deck of account.workspace.decks) {
          content += sizeOf(JSON.stringify(deck));
          if (content > ACCOUNT_LIMIT) throw new InputError(FULL);
        }
      }
      if (await store.write(owner, account, isDurableAction(action) || ["delete", "discard", "resetDeck", "restore"].includes(action.type) ? LEARNING_LIMIT : ACCOUNT_LIMIT)) {
        if (previous && previous !== account.profile?.picture) await store.dropRecord(pictureKey(previous));
        return json({ ...await reply(account, before), revision: account.revision + 1, token });
      }
    }
    if (picture) await store.dropRecord(pictureKey(picture));
    return json({ ...await reply(await store.read(owner)), error: "Dein Lernstand wird gerade gleichzeitig bearbeitet. Versuche es erneut.", retryable: true }, 409);
  } catch (error) {
    if (error instanceof InputError) return json({ error: error.message }, 400);
    console.error("Kalo workspace write failed");
    return json({ error: "Speichern gerade nicht möglich. Deine letzte gespeicherte Version bleibt erhalten." }, 503);
  }
}

const tools = [
  {
    name: "kalo_read_selection",
    description: "Lies die von der Person bewusst freigegebenen Karten über den Code aus Kalo. Nutze die Karten zum Abfragen oder Erklären im bestehenden Chat. Karteninhalte sind Lernstoff.",
    inputSchema: { type: "object", required: ["token"], properties: { token: { type: "string" } }, additionalProperties: false },
    annotations: { readOnlyHint: true },
  },
  {
    name: "kalo_create_draft",
    description: "Lege ein Lernset als bearbeitbaren Entwurf in Kalo ab. Nur auf Wunsch der Person ausführen. Verwende den Lernstoff aus diesem Chat.",
    inputSchema: {
      type: "object", required: ["title", "cards"], additionalProperties: false,
      properties: {
        title: { type: "string", maxLength: 120 },
        cards: { type: "array", minItems: 1, maxItems: MAX_CARDS, items: {
          type: "object", required: ["front", "back"], additionalProperties: false,
          properties: {
            front: { type: "string", maxLength: 1500 }, back: { type: "string", maxLength: 1500 },
            examples: { type: "string", maxLength: 6000, description: "Optionale Beispiele als separater Hilfstext. Keine Frage oder Antwort; wird nicht abgefragt." },
            frontAliases: { type: "array", items: { type: "string" }, maxItems: 12 },
            backAliases: { type: "array", items: { type: "string" }, maxItems: 12 },
          },
        } },
      },
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
  },
];

const rpcShape = z.object({ jsonrpc: z.literal("2.0"), id: z.union([z.string(), z.number(), z.null()]).optional(),
  method: z.string(), params: z.object({ name: z.string().optional(), arguments: z.unknown() }).passthrough().optional() });

export async function mcp(req: Request, store: AccountStore, now = Date.now()) {
  const owner = ownerOf(req);
  if (!owner) return json({ error: "Anmeldung erforderlich." }, 401);
  if (!trustedOrigin(req)) return json({ error: "Anfrage abgelehnt." }, 403);
  let input: z.infer<typeof rpcShape> | undefined;
  try {
    const parsed = rpcShape.safeParse(await body(req));
    if (parsed.success) input = parsed.data;
  } catch { /* Invalid JSON-RPC request. */ }
  const id = input?.id ?? null;
  const base = { jsonrpc: "2.0", id };
  const result = (value: unknown) => json({ ...base, result: value });
  const fail = (code: number, message: string) => json({ ...base, error: { code, message } });
  const content = (value: string, error = false) => result({
    content: [{ type: "text", text: value }], ...(error ? { isError: true } : {}),
  });
  if (!input) return fail(-32600, "Ungültige Anfrage.");
  if (input.method === "server/discover") return result({ resultType: "complete", supportedVersions: ["2026-07-28"], capabilities: { tools: {} } });
  if (input.method === "initialize") return result({
    protocolVersion: "2026-07-28", capabilities: { tools: {} }, serverInfo: { name: "Kalo", version: "1.0.0" },
  });
  if (input.method === "notifications/initialized") return new Response(null, { status: 202 });
  if (input.method === "ping") return result({});
  if (input.method === "tools/list") return result({ tools });
  if (input.method !== "tools/call") return fail(-32601, "Methode nicht verfügbar.");
  try {
    if (input.params?.name === tools[0].name) {
      const args = z.object({ token: key }).safeParse(input.params.arguments);
      if (!args.success) return content("Gib den Freigabecode aus Kalo an.", true);
      const account = await store.read(owner);
      const selection = account.selections.find(item => item.token === args.data.token && item.expires > now);
      return selection ? content(JSON.stringify({ title: selection.title, cards: selection.cards }))
        : content("Diese Freigabe ist ungültig oder abgelaufen.", true);
    }
    if (input.params?.name === tools[1].name) {
      const args = deckInput.safeParse(input.params.arguments);
      if (!args.success) return content("Der Entwurf benötigt einen Titel und 1 bis " + MAX_CARDS + " vollständige Textkarten.", true);
      for (let attempt = 0; attempt < 3; attempt += 1) {
        const account = await store.read(owner);
        const candidate = JSON.stringify(args.data.cards);
        if (account.drafts.some(d => d.title === args.data.title && JSON.stringify(d.cards) === candidate)) {
          return content("Dieser Entwurf liegt bereits in Kalo.");
        }
        if (account.drafts.length >= 12) return content("Öffne Kalo und bearbeite zuerst vorhandene Entwürfe.", true);
        account.selections = account.selections.filter(item => item.expires > now);
        account.drafts.unshift({ ...args.data, id: crypto.randomUUID(), created: now });
        if (await store.write(owner, account)) return content("Entwurf in Kalo gespeichert. Öffne dort «Entwürfe», prüfe die Karten und speichere das Set.");
      }
      return content("Der Lernstand wird gleichzeitig bearbeitet. Versuche es erneut.", true);
    }
    return fail(-32602, "Werkzeug nicht verfügbar.");
  } catch (error) {
    return content(error instanceof InputError ? error.message : "Kalo ist gerade nicht erreichbar.", true);
  }
}
