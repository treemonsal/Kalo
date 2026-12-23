"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import { clearLegacyPreferences } from "../../lib/legacy-preferences";
import { apply, cardLearningDigest, dayOf, deckDigest, dueAt, dueCards, type Action, type CardInput, type Deck, type Direction, type Filter, type Mode, type Session } from "../../lib/learning";
import type { FriendSummary } from "../../lib/social";
import { dayStats, goalOf, hasLearning, homeDecks, nextStep, recentDecks, streak, unusedDecks, type Step } from "../../lib/progress";
import DuelView from "./duel-view";
import { shareLink } from "./progress-ui";
import { play } from "./sound";
import CardViewer, { type UndoResult } from "./card-viewer";
import ChatView from "./chat-view";
import { DeckMenu } from "./deck-menu";
import DeckView from "./deck-view";
import { useAppBadge } from "./device";
import EditorView from "./editor-view";
import ExamDateDialog from "./exam-date-dialog";
import { EmptyState, ErrorBanner, LibrarySkeleton, Toast, useConfirm, type Problem } from "./feedback";
import HomeView, { type DueSet, type Recent } from "./home-view";
import { Icon } from "./icons";
import ImportView from "./import-view";
import { useReminders } from "./reminders";
import SettingsView from "./settings-view";
import ProfileView from "./profile-view";
import ProfileEditor from "./profile-editor";
import StreakCelebration from "./streak-celebration";
import { HelpContext } from "./examples-button";
import { tabName, useNavigation } from "./navigation";
import FocusView from "./focus-view";
import { SetActionsContext, type SetActions } from "./set-menu";
import { NO_SETS, SpokenSets } from "./speech-button";
import SetsView from "./sets-view";
import TabBar from "./tab-bar";
import { SyncStatus, TopBar, type Back } from "./top-bar";
import { growFromPress, motionDuration, trackInput } from "./motion";
import { SAMPLE_SET } from "../../lib/sample";
import StatsView from "./stats-view";
import { parseStored, readStored, useStored, writeStored } from "./storage";
import { CROWDED, StorageSheet } from "./storage-sheet";
import StudyView from "./study-view";
import MatchView from "./match-view";
import ExamView from "./exam-view";
import { badgeText, newBadge } from "../../lib/badges";
import { syncThemeColor } from "./theme";
import { takeFirstLoad } from "./first-load";
import { keepApp, keepLibrary, savedLibrary } from "./offline";
import { DurableQueue, WorkspaceProjection, fullWorkspace, isDurableAction, startHere, type SyncState } from "../../lib/learning-sync";
import { freshEditor, row, type PassSnapshot, type CardsStart, type Data, type Draft, type EditCards, type Editor, type LastActivity, type Mutate, type MutateResult } from "./types";

const DEFAULT_CHAT = "https://chatgpt.com/";
const MAX_CARDS = 400;
const POLL_MS = 25_000;
/** Writing the library out takes a small one a few milliseconds. From here on it is felt while learning. */
const SLOW_MS = 150;
const TIDY_KEY = "kalo-tidy-later";
const modeName = { learn: "Lernen", cram: "Pauken", review: "Wiederholen" };

function safeChatUrl(link: string) {
  try {
    const url = new URL(link.trim());
    return url.origin === "https://chatgpt.com" && !url.username && !url.password ? url.href : DEFAULT_CHAT;
  } catch { return DEFAULT_CHAT; }
}

function isActivity(value: unknown): value is LastActivity {
  const item = value as LastActivity | null;
  return item?.mode === "study" || (item?.mode === "cards" && Array.isArray(item.order)
    && (item.direction === "front" || item.direction === "back"));
}

function isEditor(value: unknown): value is Editor {
  const item = value as Editor | null;
  return typeof item?.title === "string" && Array.isArray(item.cards)
    && item.cards.every(card => typeof card?.front === "string" && typeof card.back === "string" && typeof card.row === "string");
}

/** Turns a failed request into a message with a sensible next step. */
function problemFor(status: number, message: string | undefined, retry: () => void): Problem {
  if (status === 0) return { message: message || "Keine Verbindung. Deine letzte Änderung ist noch nicht gespeichert.", action: { label: "Erneut versuchen", run: retry } };
  if (status === 401) return { message: "Deine Anmeldung ist abgelaufen.", link: { label: "Neu anmelden", href: "/signin-with-chatgpt?return_to=%2F" } };
  if (status >= 500) return { message: message || "Kalo kann gerade nicht speichern.", action: { label: "Erneut versuchen", run: retry } };
  return { message: message || "Diese Änderung war nicht möglich." };
}

export default function Kalo({ accountId }: { accountId: string }) {
  const bookmarkKey = "kalo-last:" + accountId;
  const editorKey = "kalo-editor:" + accountId;
  const [data, setData] = useState<Data | null>(null);
  const [deckId, setDeckId] = useState("");
  const [problem, setProblem] = useState<Problem | null>(null);
  const { view, from, setView, tab, navigate, goBack, leave, restorable, takeScroll } = useNavigation({ deckId, setDeckId, onNavigate: () => setProblem(null) });
  const [editor, setEditor] = useState<Editor | null>(null);
  const [examDateDeckId, setExamDateDeckId] = useState<string | null>(null);
  const [importTarget, setImportTarget] = useState<"new" | "append">("new");
  const [direction, setDirection] = useState<Direction>("front");
  const [filter, setFilter] = useState<Filter>("all");
  const [writing, setWriting] = useState(false);
  const [cardsStart, setCardsStart] = useState<CardsStart | null>(null);
  const [chatCard, setChatCard] = useState<string>();
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [time, setTime] = useState(0);
  const [confirm, confirmDialog] = useConfirm();
  const [duelToken, setDuelToken] = useState("");
  const [celebrate, setCelebrate] = useState<{ previous: number; streak: number } | null>(null);
  const [sync, setSync] = useState<SyncState>({ pending: 0, phase: "idle" });
  const outbox = useRef<DurableQueue<MutateResult> | null>(null);
  const dataRef = useRef<Data | null>(null);
  const confirmedData = useRef<Data | null>(null);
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
  const [offline, setOffline] = useState(false);
  /** The library has become so large that this device takes noticeably long with it. */
  const [slow, setSlow] = useState(false);
  const [tidying, setTidying] = useState(false);
  const tidyLater = useStored(TIDY_KEY);
  const failedSorts = useRef(new Set<string>());
  const main = useRef<HTMLElement>(null);
  const reload = useRef(() => undefined as void);

  const storedBookmark = useStored(bookmarkKey);
  const storedEditor = useStored(editorKey);
  const storedChat = useStored("kalo-chat") ?? readStored("kartenloop-chat");
  const lastActivity = useMemo(() => parseStored(storedBookmark, isActivity), [storedBookmark]);
  const unsavedEditor = useMemo(() => parseStored(storedEditor, isEditor), [storedEditor]);
  const chatLink = storedChat ?? DEFAULT_CHAT;

  /** `quiet`: catching up after the start. What happened on another device is not celebrated a second time. */
  const accept = useCallback((next: Data, quiet = false) => {
    const old = dataRef.current;
    const previous = confirmedData.current;
    if (previous && next.revision < previous.revision) return;
    // Mutation replies leave out friends and push key; keep the last known ones.
    const base = { ...next, friends: next.friends === undefined ? previous?.friends : next.friends, pushKey: next.pushKey ?? previous?.pushKey, storage: next.storage ?? previous?.storage };
    confirmedData.current = base;
    if (next !== previous) {
      window.clearTimeout(keeping.current);
      keep.current = () => { window.clearTimeout(keeping.current); keep.current = null; void keepLibrary(accountId, base).then(took => setSlow(took > SLOW_MS && (base.storage?.used ?? 0) > 2_000_000)); };
      keeping.current = window.setTimeout(() => keep.current?.(), 1_200);
    }
    const value = { ...base, workspace: projection.current.project(base.workspace, outbox.current?.pendingActions ?? [], base.confirmed) };
    // The queue reports every step; without anything new there is nothing to draw.
    if (old && next === previous && value.workspace === old.workspace) return;
    dataRef.current = value;
    setData(value);
    if (!old || quiet) return;
    const badge = newBadge(old.workspace, value.workspace, Date.now());
    if (badge) { setNotice("Neues Abzeichen: " + badgeText(badge)); play("gold"); }
    const today = dayOf(Date.now());
    const goal = goalOf(value.workspace);
    const before = dayStats(old.workspace, today).points;
    const after = dayStats(value.workspace, today).points;
    const shown = "kalo-goal:" + accountId;
    if (before < goal && after >= goal && readStored(shown) !== today) {
      writeStored(shown, today);
      play("goal");
      setCelebrate({ previous: streak(old.workspace, Date.now()).days, streak: streak(value.workspace, Date.now()).days });
    }
  }, [accountId]);

  useEffect(() => {
    const queue = new DurableQueue<MutateResult>({
      owner: accountId,
      storage: { getItem: key => { try { return localStorage.getItem(key); } catch { return null; } }, setItem: (key, value) => localStorage.setItem(key, value) },
      lock: work => navigator.locks ? navigator.locks.request("kalo-outbox:" + accountId, work) : Promise.resolve(work()),
      read: async () => {
        const response = await fetch("/api/workspace", { cache: "no-store", headers: { "X-Kalo-Account": accountId }, signal: AbortSignal.timeout(15_000) });
        if (!response.ok) throw new Error("Laden ging nicht");
        return await response.json() as MutateResult;
      },
      send: async item => {
        const base = confirmedData.current;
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
      changed: state => { setSync(state); if (confirmedData.current) accept(confirmedData.current); },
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
    const starting = !dataRef.current;
    try {
      // The copy on this device shows at once; the server then only says what is new.
      const early = takeFirstLoad();
      if (starting) {
        const kept = await savedLibrary(accountId);
        if (kept && !dataRef.current) { accept(kept); setTime(Date.now()); }
      }
      const known = dataRef.current?.revision;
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
      else if (confirmedData.current && known === confirmedData.current.revision && next.friends !== undefined) accept({ ...confirmedData.current, friends: next.friends });
      setTime(Date.now());
      setOffline(false);
      setProblem(current => current?.action?.label === "Erneut laden" ? null : current);
    } catch {
      if (requestNumber !== refreshSequence.current) return;
      // Learning goes on with the state on this device, so a missing connection is a quiet note and not an error.
      if (dataRef.current) { setOffline(true); return; }
      setProblem({
        message: "Dein Lernstand konnte nicht geladen werden. Prüfe die Verbindung.",
        action: { label: "Erneut laden", run: () => reload.current() },
      });
    }
  }, [accept, accountId]);

  useEffect(() => { reload.current = () => void refresh(true); }, [refresh]);

  useEffect(() => {
    // Deferred so the first load never updates state inside the effect itself.
    queueMicrotask(() => void refresh(true));
    const handle = () => { if (document.hidden) keep.current?.(); else void refresh(); };
    window.addEventListener("focus", handle);
    const online = () => void refresh(true);
    window.addEventListener("online", online);
    document.addEventListener("visibilitychange", handle);
    const timer = window.setInterval(handle, POLL_MS);
    void keepApp();
    clearLegacyPreferences();
    syncThemeColor();
    return () => {
      window.removeEventListener("focus", handle);
      window.removeEventListener("online", online);
      document.removeEventListener("visibilitychange", handle);
      window.clearInterval(timer);
    };
  }, [refresh]);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(""), 2_550 + motionDuration(240) + 10);
    return () => window.clearTimeout(timer);
  }, [notice]);

  // Learning continues after durable local storage; server replies rebase the outstanding actions in order.
  const mutate = useCallback<Mutate>(async function mutate(action, options = {}) {
    if (!dataRef.current) return null;
    if (isDurableAction(action)) {
      const keepAction = async () => {
        try {
          if (!options.silent) setProblem(null);
          if (options.skip?.()) { options.onDone?.(true, 200); return dataRef.current as MutateResult; }
          if (!outbox.current || !dataRef.current) throw new Error("Dein Lernstand wird noch geladen.");
          apply(dataRef.current.workspace, action, Date.now()); // Reject invalid actions before saving them to the outbox.
          const card = action.type === "sortCard" ? dataRef.current.workspace.decks.find(deck => deck.id === action.deckId)?.cards.find(card => card.id === action.cardId) : undefined;
          await outbox.current.enqueue(action, undefined, card ? cardLearningDigest(card) : undefined);
          if (confirmedData.current) accept(confirmedData.current);
          setTime(Date.now());
          options.onDone?.(true, 200);
          return dataRef.current as MutateResult;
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
    const run = async (): Promise<MutateResult | null> => {
      let status = 0;
      try {
        await localChain.current;
        if (outbox.current?.state.pending) {
          await outbox.current.retry();
          if (outbox.current.state.pending) throw new Error("Deine Bewertungen sind auf diesem Gerät gesichert. Verbinde Kalo mit dem Internet, bevor du diese Änderung speicherst.");
        }
        if (options.skip?.()) { options.onDone?.(true, 200); return dataRef.current as MutateResult; }
        const base = confirmedData.current;
        const response = await fetch("/api/workspace", {
          method: "POST", headers: { "Content-Type": "application/json", "X-Kalo-Account": accountId },
          body: JSON.stringify({ revision: dataRef.current?.revision, action, known: base?.revision, partial: true }),
        });
        status = response.status;
        const result = await response.json() as MutateResult;
        if (base && result.workspace) result.workspace = fullWorkspace(base.workspace, result.workspace);
        if (result.workspace) accept(result);
        if (!response.ok) {
          options.onDone?.(false, status);
          if (!options.silent) setProblem(problemFor(status, result.error, options.retry ?? (() => void mutate(action, options))));
          return null;
        }
        setTime(Date.now());
        options.onDone?.(true, status);
        return result;
      } catch (error) {
        options.onDone?.(false, status);
        if (!options.silent) setProblem(problemFor(status, outbox.current?.state.pending && error instanceof Error ? error.message : undefined, options.retry ?? (() => void mutate(action, options))));
        return null;
      } finally {
        pending.current -= 1;
        if (!pending.current) setBusy(false);
      }
    };
    const task = chain.current.then(run);
    chain.current = task.catch(() => undefined);
    return task;
  }, [accept, accountId]);

  // Links from other people: ?set= (shared set), ?partner= (invite), ?duel= (challenge).
  const linkHandled = useRef(false);
  useEffect(() => {
    if (!data || linkHandled.current) return;
    linkHandled.current = true;
    const params = new URLSearchParams(location.search);
    const set = params.get("set"), friend = params.get("friend") ?? params.get("partner"), duel = params.get("duel");
    if (!set && !friend && !duel) return;
    history.replaceState(null, "", location.pathname);
    void (async () => {
      if (duel) { setDuelToken(duel); setView("duel"); return; }
      if (set) {
        const response = await fetch("/api/workspace?share=" + set, { cache: "no-store" }).catch(() => null);
        const body = await response?.json().catch(() => null) as { share?: { title: string; ownerName: string; count: number; own: boolean }; error?: string } | null;
        if (!response?.ok || !body?.share) { setProblem({ message: body?.error ?? "Dieser Link ist ungültig oder wurde zurückgezogen." }); return; }
        const share = body.share;
        if (!await confirm({ title: "«" + share.title + "» übernehmen?", message: share.ownerName + " teilt " + share.count + " Karten mit dir. Du bekommst eine eigene Kopie mit eigenem Lernstand.", confirm: "Übernehmen" })) return;
        const result = await mutate({ type: "importShare", token: set });
        if (result?.deckId) { setDeckId(result.deckId); setView("deck"); setNotice("Set übernommen"); }
        return;
      }
      if (friend && await confirm({ title: "Freund hinzufügen?", message: "Ihr seht eure Namen, Profilbilder und Lernfortschritte und baut gemeinsame Streaks auf.", confirm: "Hinzufügen" })) {
        if (await mutate({ type: "acceptFriend", token: friend })) setNotice("Freund hinzugefügt");
      }
    })();
  // Runs once, as soon as the library is loaded.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data]);

  const workspace = data?.workspace;
  const deck = workspace?.decks.find(item => item.id === deckId);
  const session = workspace?.session;

  useEffect(() => trackInput(), []);

  // Each block of the new view grows out of the point that was pressed to open it. Before paint, so nothing flashes.
  useLayoutEffect(() => {
    main.current?.querySelectorAll<HTMLElement>(":scope > :not(.toast-slot, .banner)").forEach(element => growFromPress(element, 280));
  }, [view]);

  useEffect(() => {
    window.scrollTo(0, takeScroll());
    if (view !== "home" && !main.current?.contains(document.activeElement)) main.current?.focus({ preventScroll: true });
  }, [view, takeScroll]);

  useEffect(() => { restorable.current = { editor: Boolean(editor), cards: Boolean(cardsStart), duel: Boolean(duelToken) }; });

  function changeEditor(update: (current: Editor) => Editor) {
    if (!editor) return;
    const next = update(editor);
    setEditor(next);
    writeStored(editorKey, JSON.stringify(next));
  }

  async function openEditor(next: Editor, persist = false) {
    if (unsavedEditor && !persist && !await confirm({
      title: "Ungespeicherte Änderungen verwerfen?",
      message: "«" + (unsavedEditor.title || "Neues Set") + "» ist noch nicht gespeichert.", confirm: "Verwerfen", destructive: true,
    })) return;
    writeStored(editorKey, persist ? JSON.stringify(next) : null);
    setEditor(next);
    navigate("editor");
  }

  function edit(item?: Deck, draft?: Draft) {
    void openEditor(item ? { deckId: item.id, title: item.title, cards: item.cards.map(row), base: deckDigest(item), examDate: item.examDate ?? "", subject: item.subject ?? "" }
      : draft ? { draftId: draft.id, title: draft.title, cards: draft.cards.map(row) } : freshEditor());
  }

  function importText(target: "new" | "append") {
    setImportTarget(target);
    navigate("import");
  }

  function acceptImport(cards: CardInput[]) {
    if (importTarget === "append" && editor) {
      changeEditor(current => ({ ...current, cards: [...current.cards.filter(c => c.front.trim() || c.back.trim()), ...cards.map(row)] }));
      navigate("editor");
    } else void openEditor({ title: "", cards: cards.map(row) }, true);
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    if (!editor) return;
    const complete = editor.cards.filter(item => item.front.trim() || item.back.trim());
    // Cards without any text are left out. A half card is named, with the cursor in the empty side.
    const half = complete.length ? editor.cards.findIndex(item => Boolean(item.front.trim()) !== Boolean(item.back.trim())) : 0;
    if (half >= 0) {
      const side = editor.cards[half]?.front.trim() ? 1 : 0;
      setProblem({ message: complete.length ? "Bei Karte " + (half + 1) + " fehlt die " + (side ? "Rückseite" : "Vorderseite") + "." : "Schreibe mindestens eine Karte mit Vorderseite und Rückseite." });
      main.current?.querySelectorAll(".edit-card")[half]?.querySelectorAll("textarea")[side]?.focus();
      return;
    }
    // «Erneut versuchen» presses the button once more: with the text as it stands then, and with everything that follows saving.
    const button = main.current?.querySelector<HTMLButtonElement>(".editor-actions .primary");
    const result = await mutate({
      type: "save", title: editor.title, deckId: editor.deckId, draftId: editor.draftId, base: editor.base,
      cards: complete.map(item => ({ id: item.id, front: item.front, back: item.back,
        examples: item.examples, frontAliases: item.frontAliases, backAliases: item.backAliases, starred: item.starred })),
    }, { retry: () => button?.click() });
    if (!result) return;
    const savedId = editor.deckId ?? result.workspace.decks[0].id;
    const savedDeck = result.workspace.decks.find(item => item.id === savedId);
    const examDate = editor.examDate || null;
    const subject = editor.subject?.trim() || null;
    if (savedDeck && ((savedDeck.examDate ?? null) !== examDate || (savedDeck.subject ?? null) !== subject)) {
      await mutate({ type: "setDeckMeta", deckId: savedId, examDate, subject }, { queue: true });
    }
    writeStored(editorKey, null);
    setDeckId(savedId);
    setEditor(null);
    navigate("deck");
    setNotice("Set gespeichert");
  }

  async function discardDraft() {
    if (!editor?.draftId || !await confirm({ title: "Entwurf verwerfen?", message: "«" + (editor.title || "Entwurf") + "» wird entfernt.", confirm: "Verwerfen", destructive: true })) return;
    if (await mutate({ type: "discard", draftId: editor.draftId })) {
      writeStored(editorKey, null);
      setEditor(null);
      navigate("home");
      setNotice("Entwurf verworfen");
    }
  }

  async function deleteDeck(id: string, title: string) {
    if (!await confirm({ title: "Set löschen?", message: "«" + title + "» und sein Lernstand werden endgültig entfernt.", confirm: "Löschen", destructive: true, scene: "plead" })) return false;
    if (!await mutate({ type: "delete", deckId: id })) return false;
    setNotice("Set gelöscht");
    return true;
  }

  async function removeDeck() {
    if (!editor?.deckId || !await deleteDeck(editor.deckId, editor.title)) return;
    writeStored(editorKey, null);
    setEditor(null);
    navigate("home");
  }

  function bookmarkStudy(sessionId: string) {
    writeStored(bookmarkKey, JSON.stringify({ mode: "study", sessionId } satisfies LastActivity));
  }

  /** The options follow a round, except «Letzte Fehler»: practising a few errors must not shrink the set afterwards. */
  function adoptFilter(targetId: string, used: Filter) {
    setFilter(current => used !== "mistakes" ? used : targetId === deckId ? current : "all");
  }

  function resume() {
    if (!session) return;
    setDeckId(session.deckId);
    setDirection(session.direction);
    adoptFilter(session.deckId, session.filter);
    setWriting(session.writing);
    bookmarkStudy(session.id);
    navigate("study");
  }

  async function resumeSaved(saved: Session) {
    const result = await mutate({ type: "resumeSession", sessionId: saved.id });
    if (!result?.workspace.session) return;
    setDeckId(saved.deckId); setDirection(saved.direction); adoptFilter(saved.deckId, saved.filter); setWriting(saved.writing);
    bookmarkStudy(saved.id); navigate("study");
  }

  async function start(mode: Mode, options?: { target: Deck; side: Direction; dueOnly?: true; mixed?: string[]; filter?: Filter }, override?: Filter) {
    const target = options?.target ?? deck;
    if (!target) return;
    const side = options?.side ?? direction;
    const selectedFilter = options ? options.filter ?? "all" : override ?? filter;
    if (session && !session.done) {
      if (!options && !override && session.deckId === target.id && session.mode === mode && session.direction === side
          && session.filter === selectedFilter && session.writing === writing) {
        resume();
        return;
      }
    }
    if (!workspace) return;
    let action: Extract<Action, { type: "start" }> = {
      type: "start", mode, deckId: target.id, direction: side,
      filter: selectedFilter, writing: options ? false : writing, dueOnly: options?.dueOnly,
      ...(options?.mixed?.length ? { mixed: options.mixed } : {}),
    };
    try { action = startHere(workspace, action, Date.now()); }
    catch (error) { setProblem({ message: error instanceof Error ? error.message : "Diese Runde liess sich nicht starten." }); return; }
    const result = await mutate(action);
    if (!result) return;
    setDeckId(target.id);
    setDirection(side);
    adoptFilter(target.id, selectedFilter);
    if (result.workspace.session) bookmarkStudy(result.workspace.session.id);
    navigate("study");
  }

  /** The cards of a set in the chosen selection; every mode uses this one rule. */
  function selected(target: Deck, side: Direction, selection: Filter) {
    const recent = workspace?.mistakes[target.id + ":" + side] ?? [];
    return target.cards.filter(card => selection === "all" || (selection === "starred" ? card.starred : recent.includes(card.id)));
  }
  const cardsIn = (target: Deck, side: Direction, selection: Filter) => selected(target, side, selection).map(card => card.id);

  /** Opens the card mode and continues an unfinished pass of this set, direction and selection. */
  function openCards(target: Deck, side: Direction, selection: Filter, fallback?: { order: string[]; index: number; flipped: boolean }, atCard?: string) {
    const saved = workspace?.passes?.[target.id + ":" + side];
    // An unfinished pass only continues for its own selection. Another selection starts its own pass.
    const continues = saved && !saved.done && (fallback || saved.filter === selection);
    const ids = cardsIn(target, side, continues ? saved.filter : selection);
    if (continues) {
      const order = saved.order.filter(id => saved.filter === "starred" ? ids.includes(id) : target.cards.some(card => card.id === id));
      for (const id of ids) if (!order.includes(id)) order.push(id);
      const pass = Object.fromEntries([...saved.known.map(id => [id, true]), ...saved.later.map(id => [id, false])]);
      for (const id of Object.keys(pass)) if (!order.includes(id)) delete pass[id];
      adoptFilter(target.id, saved.filter);
      // From the preview: open on the card that was just shown, inside the running pass.
      const at = order.indexOf(atCard ?? saved.order[saved.index]);
      setCardsStart({ key: crypto.randomUUID(), order, index: at >= 0 ? at : Math.min(saved.index, Math.max(0, order.length - 1)), flipped: false, filter: saved.filter, pass });
    } else {
      const at = atCard ? ids.indexOf(atCard) : -1;
      setCardsStart({ key: crypto.randomUUID(), order: fallback?.order ?? ids, index: at >= 0 ? at : fallback?.index ?? 0, flipped: fallback?.flipped ?? false, filter: selection, pass: {} });
    }
    navigate("cards");
  }

  /** Changes single cards on the newest known set. If another device was faster, it builds on that set instead of giving up. */
  const editCards: EditCards = async (id, change) => {
    for (let attempt = 0; attempt < 2; attempt++) {
      const target = dataRef.current?.workspace.decks.find(item => item.id === id);
      const cards = target && change(target);
      if (!cards) return "changed";
      let code = 0;
      const result = await mutate({ type: "save", deckId: id, title: target.title, base: deckDigest(target), cards },
        { silent: true, queue: true, onDone: (_, status) => { code = status; } });
      if (result) return "saved";
      if (code !== 409) return "failed";
    }
    return "failed";
  };

  /** Every card of the set counts as new again. Returns whether it happened. */
  async function resetDeck(target: Deck) {
    if (!await confirm({ title: "Set neu starten?", message: "Alle " + target.cards.length + " Karten gelten wieder als neu, auch beim Lernen und Wiederholen. Punkte, Streak und Markierungen bleiben.", confirm: "Neu starten", destructive: true })) return false;
    if (!await mutate({ type: "resetDeck", deckId: target.id }, { queue: true })) return false;
    setFilter("all");
    setNotice("Set neu gestartet");
    return true;
  }

  /** After a finished card pass: wipe the set and begin right away with its first card. */
  async function restartCards(target: Deck, side: Direction) {
    if (!await resetDeck(target)) return;
    setCardsStart({ key: crypto.randomUUID(), order: target.cards.map(card => card.id), index: 0, flipped: false, filter: "all", pass: {} });
    writeStored(bookmarkKey, JSON.stringify({ mode: "cards", deckId: target.id, cardId: target.cards[0].id, order: target.cards.map(card => card.id), direction: side, flipped: false } satisfies LastActivity));
  }

  const saveProgress = useCallback((target: Deck, side: Direction, selection: Filter, snapshot: PassSnapshot) => {
    void mutate({
      type: "cardPass", deckId: target.id, direction: side, filter: selection, order: snapshot.order, index: snapshot.index,
      known: Object.keys(snapshot.pass).filter(id => snapshot.pass[id]), later: Object.keys(snapshot.pass).filter(id => !snapshot.pass[id]), done: snapshot.done,
    }, { queue: true, silent: true });
  // mutate reads only refs, so a stable callback is safe.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** Creates the sample set and opens it, so a new account can try every mode at once. */
  async function addSample() {
    const result = await mutate({ type: "save", title: SAMPLE_SET.title, cards: SAMPLE_SET.cards.map(card => ({ ...card, frontAliases: [], backAliases: [], starred: false })) });
    const created = result?.workspace.decks.find(item => item.title === SAMPLE_SET.title);
    if (created) openDeck(created);
  }

  function openDeck(item: Deck) {
    setDeckId(item.id); setFilter("all"); setDirection("front"); setWriting(false); navigate("deck");
  }

  function openChat(item?: Deck, cardId?: string) {
    setDeckId(item?.id ?? "");
    setChatCard(cardId);
    navigate("chat");
  }

  async function copy(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setNotice("Kopiert");
    } catch { setProblem({ message: "Kopieren ging nicht. Markiere den Text im Feld und kopiere ihn von Hand." }); }
  }

  function runStep(step: Step) {
    if (step.kind === "done") { navigate("home"); return; }
    const target = workspace?.decks.find(item => item.id === step.deckId);
    if (step.kind === "resume") { resume(); return; }
    if (!target) return;
    setDeckId(target.id);
    if (step.kind === "review") void start("review", { target, side: step.direction, dueOnly: true });
    else if (step.kind === "learn") void start("learn", { target, side: "front" });
    else void start("cram", { target, side: step.direction, filter: "mistakes" });
  }

  async function share(url: string, title: string) {
    const outcome = await shareLink(url, title);
    if (outcome === "copied") setNotice("Link kopiert");
    else if (outcome === "failed") setProblem({ message: "Teilen ging nicht. Der Link: " + url });
  }

  async function publish(target: Deck) {
    const result = await mutate({ type: "publish", deckId: target.id });
    if (result?.token) await share(location.origin + "/?set=" + result.token, target.title + " in Kalo");
  }

  async function createDuel(target: Deck) {
    const result = await mutate({ type: "createDuel", deckId: target.id });
    if (result?.token) { setDuelToken(result.token); navigate("duel"); }
  }

  async function inviteFriend() {
    const result = await mutate({ type: "inviteFriend" });
    if (result?.token) await share(location.origin + "/?friend=" + result.token, "Freunde in Kalo");
  }

  async function removeFriend(friend: FriendSummary) {
    if (await confirm({ title: "Freund entfernen?", message: "«" + friend.name + "» aus deinen Freunden entfernen?", confirm: "Entfernen", destructive: true })) void mutate({ type: "removeFriend", friendId: friend.id });
  }

  function returnToDeck() {
    if (view === "study" && session) setDeckId(session.deckId);
    navigate(deck || (view === "study" && session) ? "deck" : "home");
  }

  function sortCard(target: Deck, cardId: string, known: boolean, sortId: string, previousSortId?: string) {
    return mutate({ type: "sortCard", deckId: target.id, cardId, direction, known, sortId, previousSortId }, {
      queue: true, silent: true, onDone: ok => { if (!ok) failedSorts.current.add(sortId); },
    }).then(Boolean);
  }

  function undoSort(sortId: string) {
    let status = 200;
    return mutate({ type: "undoSort", sortId }, {
      queue: true, silent: true,
      // A rating that never reached the server has nothing to take back.
      skip: () => failedSorts.current.has(sortId),
      onDone: (_ok, code) => { status = code; },
    }).then((result): UndoResult => result ? "ok" : status === 0 || status >= 500 ? "offline" : "conflict");
  }

  // The library at a glance. It asks about every card, so it rests while someone learns: every swipe changes the state,
  // but nobody sees Home then.
  const learning = ["cards", "study", "match", "exam", "duel"].includes(view);
  const [seen, setSeen] = useState({ workspace, time });
  if ((seen.workspace !== workspace || seen.time !== time) && (!learning || !seen.workspace)) setSeen({ workspace, time });
  const overview = useMemo(() => {
    const { workspace, time } = seen;
    const dueSets: DueSet[] = workspace?.decks.flatMap(item =>
      (["front", "back"] as const).flatMap(side => {
        const ready = dueCards(workspace, item.cards, side, time);
        return ready.length ? [{ deck: item, side, count: ready.length, oldest: ready[0].due }] : [];
      }),
    ).sort((a, b) => a.oldest - b.oldest) ?? [];
    const activeHomeDecks = workspace ? homeDecks(workspace, time) : [];
    const homeDeckIds = new Set(activeHomeDecks.map(deck => deck.id));
    const homeCardIds = new Set(activeHomeDecks.flatMap(deck => deck.cards.map(card => card.id)));
    const homeDueSets = dueSets.filter(item => homeDeckIds.has(item.deck.id));
    const homeDueCount = homeDueSets.reduce((total, item) => total + item.count, 0);
    const dueByDeck = new Map<string, number>();
    dueSets.forEach(item => dueByDeck.set(item.deck.id, (dueByDeck.get(item.deck.id) ?? 0) + item.count));
    const nextReview = Object.keys(workspace?.reviews ?? {}).reduce((next, key) => {
      if (!workspace || !homeCardIds.has(key.split(":")[0])) return next;
      const due = dueAt(workspace, key, time);
      return due > time ? Math.min(next, due) : next;
    }, Infinity);
    return { homeDueSets, homeDueCount, activeHomeDecks, dueByDeck, nextReview };
  }, [seen]);
  const { homeDueSets, homeDueCount, activeHomeDecks, dueByDeck, nextReview } = overview;
  // Keeps sending the in-app reminder for people who switched it on earlier.
  useReminders(accountId, homeDueCount, time);
  useAppBadge(workspace ? homeDueCount : null);

  // Too full or too slow: one quiet line on Home with the way out. Put away, it stays quiet for a month.
  const fullness = data?.storage ? data.storage.used / data.storage.limit : 0;
  const unused = useMemo(() => view === "home" && slow && workspace ? unusedDecks(workspace, time).length : 0, [view, slow, workspace, time]);
  const tidy = time - Number(tidyLater ?? 0) < 30 * 86_400_000 ? undefined
    : fullness > CROWDED ? { text: "Dein Speicher ist zu " + Math.round(fullness * 100) + " % voll.", open: () => setTidying(true), later: () => writeStored(TIDY_KEY, String(time)) }
      : unused ? { text: "Kalo wird langsamer. " + (unused === 1 ? "Ein Set hast" : unused + " Sets hast") + " du lange nicht gebraucht.", open: () => setTidying(true), later: () => writeStored(TIDY_KEY, String(time)) } : undefined;

  const recentDeck = lastActivity?.mode === "cards" ? activeHomeDecks.find(item => item.id === lastActivity.deckId) : undefined;
  const recentCard = lastActivity?.mode === "cards" ? recentDeck?.cards.find(item => item.id === lastActivity.cardId) : undefined;
  const continueStudy = session && !session.done && (!recentCard || lastActivity?.mode === "study");
  const studyDeck = continueStudy ? activeHomeDecks.find(d => d.id === session.deckId) : undefined;
  const examDateDeck = workspace?.decks.find(deck => deck.id === examDateDeckId);
  let recent: Recent | undefined;
  if (continueStudy && studyDeck) {
    const learned = session.initial.filter(id => (session.tally[id]?.streak ?? 0) >= 2).length;
    // Each card needs two correct recalls, so the bar also moves for the first one.
    const steps = session.initial.reduce((total, id) => total + Math.min(2, session.tally[id]?.streak ?? 0), 0);
    recent = session.mode === "learn"
      ? { deckId: studyDeck.id, title: studyDeck.title, mode: modeName.learn, progress: steps / Math.max(1, session.initial.length * 2), detail: learned + " von " + session.initial.length + " sitzen · Runde " + session.round, onOpen: resume }
      : { deckId: studyDeck.id, title: studyDeck.title, mode: modeName[session.mode], progress: session.cursor / Math.max(1, session.queue.length), detail: session.cursor + " von " + session.queue.length + " beantwortet", onOpen: resume };
  } else if (recentDeck && recentCard && lastActivity?.mode === "cards") {
    const order = lastActivity.order.filter(id => recentDeck.cards.some(item => item.id === id));
    if (!order.includes(recentCard.id)) order.push(recentCard.id);
    const at = order.indexOf(recentCard.id);
    recent = {
      deckId: recentDeck.id, title: recentDeck.title, mode: "Karten", progress: (at + 1) / order.length, detail: "Karte " + (at + 1) + " von " + order.length,
      onOpen: () => { setDeckId(recentDeck.id); setDirection(lastActivity.direction); openCards(recentDeck, lastActivity.direction, "all", { order, index: at, flipped: lastActivity.flipped }); },
    };
  }

  // «Jetzt lernen» from the focus timer does what the main card on Home does.
  const step = workspace && (view === "home" || view === "focus") ? nextStep(workspace, time, lastActivity?.mode === "cards" ? lastActivity.deckId : undefined, activeHomeDecks) : null;
  const learnNext = recent ? recent.onOpen : step && step.kind !== "done" ? () => runStep(step) : undefined;
  /** Holding a set: the same starts as inside the set, without opening it first. An open round of the set goes on. */
  const setActions: SetActions = {
    learn: target => {
      const paused = workspace?.pausedSessions?.find(item => item.deckId === target.id);
      if (session && !session.done && session.deckId === target.id) resume();
      else if (paused) void resumeSaved(paused);
      else void start("learn", { target, side: "front" });
    },
    cards: target => { setDeckId(target.id); setDirection("front"); openCards(target, "front", "all"); },
    exam: target => { setDeckId(target.id); setDirection("front"); setFilter("all"); navigate("exam"); },
    edit: target => { setDeckId(target.id); edit(target); },
  };
  const writingBusy = busy || sync.phase === "blocked";

  /** What the bar at the top shows. Rounds, games and the card mode bring their own row and only leave room for the status. */
  function pageBar(): { title: string; back?: Back; actions?: ReactNode } {
    const toTab = { label: "Zurück zu " + tabName[tab], run: () => goBack(tab) };
    const toProfile = { label: "Zurück zu Profil", run: () => goBack("profile") };
    if (!data) return { title: "" };
    if (view === "home" || view === "sets") return { title: tabName[view] };
    if (view === "profile") return { title: data.profile?.name ?? "Profil", actions: <>
      <button className="icon-button" aria-label="Profil bearbeiten" title="Profil bearbeiten" onClick={() => navigate("profile-edit")}><Icon kind="edit" /></button>
      <button className="icon-button" aria-label="Statistik" title="Statistik" onClick={() => navigate("stats")}><Icon kind="pie" /></button>
      <button className="icon-button" aria-label="Einstellungen" title="Einstellungen" onClick={() => navigate("settings")}><Icon kind="settings" /></button></> };
    if (view === "deck") return { title: deck?.title ?? "", back: toTab, actions: deck && <>
      <button className="icon-button" onClick={() => edit(deck)} aria-label="Set bearbeiten" title="Set bearbeiten"><Icon kind="edit" /></button>
      <DeckMenu key={deck.id} shareToken={data.published?.[deck.id]} canReset={hasLearning(data.workspace, deck)}
        onShare={() => void publish(deck)} onDuel={() => void createDuel(deck)} onChat={() => openChat(deck)} onReset={() => void resetDeck(deck)} /></> };
    if (view === "stats") return { title: "Statistik", back: toProfile };
    if (view === "profile-edit") return { title: "Profil bearbeiten", back: toProfile };
    if (view === "settings") return { title: "Einstellungen", back: toTab };
    if (view === "editor" && editor) return { title: editor.title.trim() || "Neues Set", back: editor.deckId ? { label: "Zurück zum Set", run: returnToDeck } : { label: "Zurück", run: leave },
      actions: (editor.deckId || editor.draftId) && <>
        <button className="icon-button" aria-label="Mit ChatGPT erstellen" title="Mit ChatGPT erstellen" disabled={writingBusy} onClick={() => openChat()}><Icon kind="chat" /></button>
        <button className="icon-button" aria-label="Karten importieren" title="Karten importieren" disabled={writingBusy} onClick={() => importText("append")}><Icon kind="import" /></button></> };
    if (view === "import") return { title: "Text importieren", back: { label: "Zurück", run: leave } };
    if (view === "chat") return { title: deck ? "Mit ChatGPT lernen" : "Mit ChatGPT erstellen", back: { label: deck ? "Zurück zu " + deck.title : "Zurück", run: leave } };
    return { title: "" };
  }
  const page = pageBar();

  async function discardPending() {
    if (!await confirm({ title: "Lokale Änderungen verwerfen?", message: (sync.error ?? "Diese Änderungen konnten nicht abgeglichen werden.") + " " + sync.pending + " noch nicht bestätigte Aktionen werden von diesem Gerät entfernt. Bereits auf dem Server gespeicherte Bewertungen bleiben erhalten.", confirm: "Verwerfen", destructive: true })) return;
    try { await outbox.current?.discard(); navigate("home"); window.setTimeout(() => void refresh(true), 0); }
    catch { setProblem({ message: "Dein Browser blockiert den lokalen Speicher." }); }
  }

  return (
    <SpokenSets value={workspace?.decks ?? NO_SETS}><SetActionsContext value={writingBusy ? null : setActions}><div className="shell" data-view={view === "exam" ? "study" : view} data-bar={page.back || page.actions ? "page" : undefined}>
      <a className="skip-link" href="#inhalt">Zum Inhalt</a>
      <TopBar key={view + deckId + Boolean(data)} title={page.title} back={page.back} status={data && (sync.pending > 0 || busy || offline) && <SyncStatus sync={sync} offline={offline} onRetry={() => { void outbox.current?.retry(true); void refresh(true); }} />}>
        {page.actions}
      </TopBar>
      <main ref={main} className="main" id="inhalt" tabIndex={-1} aria-busy={writingBusy}>
        {data && problem && <ErrorBanner problem={problem} onDismiss={() => setProblem(null)} />}
        {sync.phase === "blocked" && <div className="banner" role="alert"><p>{sync.error ?? "Deine Anmeldung ist abgelaufen. Die Bewertungen bleiben auf diesem Gerät gesichert."}</p><div className="banner-actions">
          {sync.status === 401 ? <a className="button small" href="/signin-with-chatgpt?return_to=%2F">Neu anmelden</a> : <><button className="button small" onClick={() => void outbox.current?.retry(true)}>Erneut versuchen</button><button className="text-button" onClick={() => void discardPending()}>Verwerfen</button></>}
        </div></div>}
        <Toast message={notice} />
        {!data && (problem
          ? <EmptyState scene="gloom" title="Keine Verbindung" text={problem.message}>
              {problem.action && <button className="button primary" onClick={problem.action.run}><Icon kind="repeat" /> {problem.action.label}</button>}
              {problem.link && <a className="button primary" href={problem.link.href} target="_top">{problem.link.label}</a>}
            </EmptyState>
          : <LibrarySkeleton />)}

        {workspace && view === "home" && <HomeView workspace={workspace} decks={activeHomeDecks} busy={writingBusy} dueSets={homeDueSets} dueCount={homeDueCount} dueByDeck={dueByDeck} tidy={tidy} nextReview={nextReview}
          name={data?.profile && data.profile.name !== "Du" ? data.profile.name.trim().split(/\s+/)[0] : undefined} recent={recent} now={time} step={step!}
          drafts={data?.drafts ?? []} onDraft={draft => edit(undefined, draft)} onSets={() => navigate("sets")} onStep={runStep} onGoal={() => navigate("settings")}
          unsaved={unsavedEditor ? { title: unsavedEditor.title, onOpen: () => { setEditor(unsavedEditor); navigate("editor"); }, onDiscard: () => writeStored(editorKey, null) } : undefined}
          // Everything due at once, interleaved across sets of the same side, as questions come in an exam.
          onReview={item => void start("review", { target: item.deck, side: item.side, dueOnly: true,
            mixed: homeDueSets.filter(other => other.side === item.side && other.deck.id !== item.deck.id).map(other => other.deck.id) })}
          onOpenDeck={openDeck} onCreate={() => edit()} onChat={() => openChat()} onImport={() => importText("new")} onSample={() => void addSample()} onExamDate={deck => setExamDateDeckId(deck.id)} />}

        {examDateDeck && <ExamDateDialog deck={examDateDeck} busy={writingBusy} onClose={() => setExamDateDeckId(null)} onSave={async date => {
          if (!await mutate({ type: "setDeckMeta", deckId: examDateDeck.id, examDate: date }, { silent: true })) return false;
          setExamDateDeckId(null); setNotice("Prüfungsdatum gespeichert"); return true;
        }} />}

        {workspace && view === "profile" && <ProfileView workspace={workspace} now={time}
          profile={data?.profile ?? { name: "Du", picture: null, custom: false }} friends={data?.friends ?? []} onSets={() => navigate("sets")} />}

        {workspace && view === "sets" && <SetsView workspace={workspace} now={time} dueByDeck={dueByDeck} onOpenDeck={openDeck} onCreate={() => { setDeckId(""); edit(); }} />}

        {data && view === "focus" && <FocusView decks={workspace?.decks ?? NO_SETS} onLearn={learnNext} />}

        {data?.profile && view === "profile-edit" && <ProfileEditor profile={data.profile} friends={data.friends ?? []} busy={writingBusy} mutate={mutate}
          onInvite={() => void inviteFriend()} onRemove={friend => void removeFriend(friend)} onError={message => setProblem({ message })} />}

        {workspace && view === "stats" && <StatsView workspace={workspace} now={time} onOpenDeck={openDeck} />}

        {workspace && view === "deck" && deck && <DeckView workspace={workspace} deck={deck} time={time} busy={writingBusy} from={from}
          direction={direction} filter={filter} writing={writing} onDirection={setDirection} onFilter={setFilter} onWriting={setWriting}
          onStrict={async strict => Boolean(await mutate({ type: "setDeckMeta", deckId: deck.id, strict }, { queue: true }))}
          onEditCards={editCards} onCards={() => openCards(deck, direction, filter)} onCardsAt={cardId => openCards(deck, direction, filter, undefined, cardId)} onStart={mode => void start(mode)}
          onResume={session?.deckId === deck.id && !session.done ? resume
            : workspace?.pausedSessions?.some(s => s.deckId === deck.id) ? () => void resumeSaved(workspace.pausedSessions!.find(s => s.deckId === deck.id)!) : undefined}
          onStar={(cardId, starred) => void mutate({ type: "star", deckId: deck.id, cardId, starred }, { queue: true })}
          onMatch={() => navigate("match")} onExam={() => navigate("exam")} />}

        {data && view === "exam" && deck && <ExamView key={deck.id} deck={deck} cards={selected(deck, direction, filter)} direction={direction}
          onSort={(cardId, correct) => mutate({ type: "sortCard", deckId: deck.id, cardId, direction, known: correct }, { queue: true }).then(Boolean)}
          onLeave={returnToDeck} onPractise={() => void start("cram", { target: deck, side: direction, filter: "mistakes" })} />}

        {data && view === "match" && deck && <MatchView key={deck.id} deck={deck} cards={selected(deck, direction, filter)} onBack={returnToDeck} />}

        {data && view === "editor" && editor && <EditorView editor={editor} busy={writingBusy} subjects={[...new Set(workspace?.decks.map(item => item.subject).filter((item): item is string => Boolean(item)))]} onChange={changeEditor} onSave={save} onImportNew={() => importText("new")} onChat={() => openChat()} onDiscard={() => void discardDraft()}
          onImport={() => importText("append")} onDelete={() => void removeDeck()} />}

        {data && view === "import" && <ImportView room={importTarget === "append" && editor ? MAX_CARDS - editor.cards.filter(c => c.front.trim() || c.back.trim()).length : MAX_CARDS}
          onAccept={acceptImport}
          onError={message => setProblem(message ? { message } : null)} />}

        {data && view === "cards" && deck && cardsStart && <HelpContext value={{ chatUrl: safeChatUrl(chatLink), mutate, deckId: deck.id }}><CardViewer key={cardsStart.key} confirm={confirm} deck={deck} start={cardsStart} direction={direction}
          workspace={workspace!} now={time} onStep={runStep}
          onStar={async (cardId, starred) => Boolean(await mutate({ type: "star", deckId: deck.id, cardId, starred }, { queue: true }))}
          onSort={(cardId, known, sortId, previous) => sortCard(deck, cardId, known, sortId, previous)} onUndo={undoSort} onProblem={setProblem}
          onBack={returnToDeck} onHome={() => navigate("home")} onReset={() => void restartCards(deck, direction)}
          onBookmark={activity => writeStored(bookmarkKey, activity ? JSON.stringify(activity) : null)}
          onProgress={snapshot => saveProgress(deck, direction, cardsStart.filter, snapshot)} /></HelpContext>}

        {workspace && view === "study" && session && <HelpContext value={{ chatUrl: safeChatUrl(chatLink), mutate, deckId: session.deckId }}><StudyView key={session.id} workspace={workspace} session={session} busy={writingBusy} mutate={mutate} draftKey={"kalo-answer:" + accountId}
          onBack={returnToDeck} onStart={(mode, override) => void start(mode, undefined, override)}
          now={time} onStep={runStep} onHome={() => navigate("home")} /></HelpContext>}

        {data && view === "duel" && duelToken && <DuelView key={duelToken} token={duelToken} mutate={mutate} onHome={() => navigate("home")}
          onShare={(token, title) => void share(location.origin + "/?duel=" + token, "Duell: " + title)} />}

        {data && view === "chat" && <ChatView key={deckId + ":" + chatCard} deck={deck} presetCard={chatCard} busy={writingBusy}
          chatUrl={safeChatUrl(chatLink)} mutate={mutate} copy={text => void copy(text)} onImport={() => importText("new")} />}

        {workspace && view === "settings" && <SettingsView workspace={workspace} busy={writingBusy} chatLink={chatLink}
          mutate={mutate} onError={message => setProblem(message ? { message } : null)} onNotice={setNotice} onStorage={() => setTidying(true)}
          pushKey={data?.pushKey} push={data?.push} storage={data?.storage}
          onChatLink={value => {
            const url = safeChatUrl(value);
            if (url !== value.trim() && value.trim() !== "https://chatgpt.com") return false;
            writeStored("kalo-chat", url);
            return true;
          }} />}

        {data && ["deck", "cards", "match", "exam"].includes(view) && !deck && <EmptyState scene="search" title="Set nicht verfügbar" text="Dieses Set wurde gelöscht oder auf einem anderen Gerät verändert.">
          <button className="button primary" onClick={() => navigate("home")}>Zu Home</button></EmptyState>}
        {data && view === "study" && !session && <EmptyState scene="think" title="Keine offene Runde" text="Diese Runde wurde beendet, vielleicht auf einem anderen Gerät.">
          <button className="button primary" onClick={returnToDeck}>Zurück</button></EmptyState>}
      </main>
      {/* Outside the top bar: its backdrop filter would otherwise anchor this fixed dock to the bar. */}
      <TabBar tab={tab} root={view === tab} creating={view === "editor" || view === "import"} onClose={() => page.back?.run()} onTab={navigate} onCreate={() => { setDeckId(""); edit(); }} onNotice={setNotice} profile={data?.profile}
        recent={() => workspace ? recentDecks(workspace, 3) : []} onOpenDeck={openDeck} onImport={() => importText("new")} onChat={() => { setDeckId(""); openChat(); }} />
      {tidying && workspace && data?.storage && <StorageSheet workspace={workspace} storage={data.storage} now={time} busy={writingBusy} onDelete={deck => void deleteDeck(deck.id, deck.title)} onClose={() => setTidying(false)} />}
      {confirmDialog}
      {celebrate && <StreakCelebration previous={celebrate.previous} days={celebrate.streak} onClose={() => setCelebrate(null)} />}
    </div></SetActionsContext></SpokenSets>
  );
}
