import assert from "node:assert/strict";
import test from "node:test";
import { startHere, DurableQueue, WorkspaceProjection, actionShuffle, isDurableAction, type QueuedAction } from "../lib/learning-sync.ts";
import { applyTracked } from "../lib/badges.ts";
import { continuationDigest, empty, question, type Action } from "../lib/learning.ts";

const action = { type: "sortCard" as const, deckId: crypto.randomUUID(), cardId: crypto.randomUUID(), direction: "front" as const, known: true, sortId: crypto.randomUUID() };
const tick = () => new Promise(resolve => setTimeout(resolve, 0));
function storage() {
  const values = new Map<string, string>();
  return { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => { values.set(key, value); } };
}

test("Warteschlange übersteht einen Neustart, behält Reihenfolge, Zeit und Anfrage IDs", async () => {
  const disk = storage();
  const sent: QueuedAction[] = [];
  const first = new DurableQueue({ owner: "alice", storage: disk, send: async () => { throw new Error("offline"); }, accept: () => undefined, changed: () => undefined });
  void first.enqueue(action, 1000);
  void first.enqueue({ ...action, known: false, sortId: crypto.randomUUID() }, 2000);
  await tick();
  assert.equal(first.state.phase, "waiting");
  assert.equal(first.state.pending, 2);
  first.dispose();
  const restored = new DurableQueue({ owner: "alice", storage: disk, send: async item => { sent.push(item); return { status: 200, result: { revision: sent.length } }; }, accept: () => undefined, changed: () => undefined });
  const bob = new DurableQueue({ owner: "bob", storage: disk, send: async () => { throw new Error(); }, accept: () => undefined, changed: () => undefined });
  assert.equal(bob.state.pending, 0);
  await restored.retry();
  assert.deepEqual(sent.map(item => item.at), [1000, 2000]);
  assert.equal(new Set(sent.map(item => item.id)).size, 2);
  assert.equal(restored.state.pending, 0);
});

test("Ein Konflikt bleibt gespeichert und stoppt spätere Bewertungen bis zur Prüfung", async () => {
  const disk = storage(); const sent: QueuedAction[] = [];
  const queue = new DurableQueue({ owner: "alice", storage: disk, send: async item => { sent.push(item); return { status: 400, result: { error: "Set gelöscht" } }; }, accept: () => undefined, changed: () => undefined });
  void queue.enqueue(action);
  void queue.enqueue({ ...action, sortId: crypto.randomUUID() });
  await tick();
  assert.equal(queue.state.phase, "blocked");
  assert.equal(queue.state.pending, 2);
  assert.equal(sent.length, 1);
  await assert.rejects(queue.enqueue(action), /Prüfe zuerst/);
  await queue.discard();
  assert.equal(queue.state.phase, "idle");
  assert.deepEqual(queue.pendingActions, []);
});

test("Eine abgebrochene Antwort wird mit derselben ID erneut zugestellt", async () => {
  let attempts = 0; const sent: string[] = [], accepted: number[] = [];
  const queue = new DurableQueue({ owner: "alice", storage: storage(), send: async item => { sent.push(item.id); if (++attempts === 1) throw new Error("Antwort verloren"); return { status: 200, result: { revision: 1 } }; }, accept: result => { accepted.push(result.revision); }, changed: () => undefined });
  void queue.enqueue(action);
  await tick();
  await queue.retry();
  assert.deepEqual(accepted, [1]);
  assert.deepEqual(sent, [sent[0], sent[0]]);
});

test("Zwei offene Tabs überschreiben ihre noch nicht gesendeten Bewertungen nicht", async () => {
  const disk = storage();
  const options = { owner: "alice", storage: disk, send: async () => { throw new Error("offline"); }, accept: () => undefined, changed: () => undefined };
  const first = new DurableQueue(options);
  const second = new DurableQueue(options);
  void first.enqueue(action, 1000);
  void second.enqueue({ ...action, sortId: crypto.randomUUID() }, 2000);
  await tick(); first.dispose(); second.dispose();
  const sent: QueuedAction[] = [];
  const restored = new DurableQueue({ ...options, send: async item => { sent.push(item); return { status: 200, result: { revision: sent.length } }; } });
  await restored.retry();
  assert.deepEqual(sent.map(item => item.at), [1000, 2000]);
});

test("Lokale Zusage wartet nicht auf den Server; ein gemeinsamer Abgleich bestätigt alle schnellen Eingaben", async () => {
  const disk = storage(); const sent: QueuedAction[] = [];
  let finish!: () => void;
  const slow = new Promise<void>(resolve => { finish = resolve; });
  const queue = new DurableQueue({ owner: "alice", storage: disk, send: async item => {
    sent.push(item); await slow;
    return { status: 200, result: { revision: sent.length } };
  }, accept: () => undefined, changed: () => undefined });
  const first = await queue.enqueue(action, 1000);
  const second = await queue.enqueue({ ...action, sortId: crypto.randomUUID() }, 2000);
  assert.deepEqual(queue.pendingActions.map(item => item.id), [first.id, second.id]);
  assert.equal(queue.state.pending, 2, "beide Aktionen sind vor einer Serverbestätigung gesichert");
  assert.equal(new DurableQueue({ owner: "alice", storage: disk, send: async () => { throw Error(); }, accept() {}, changed() {} }).state.pending, 2);
  const flushed = queue.retry();
  assert.equal(flushed, queue.retry(), "ein expliziter Abgleich wartet auf dieselbe laufende Übertragung");
  finish(); await flushed;
  assert.deepEqual(sent.map(item => item.at), [1000, 2000]);
  assert.equal(queue.state.pending, 0);
});

test("Eine bestätigte Bewertung steht immer im Journal oder im bestätigten Stand, nie in keinem von beiden", async () => {
  const disk = storage(); let confirmed = 0; const missing: number[] = [];
  const queue: DurableQueue<{ revision: number }> = new DurableQueue({ owner: "alice", storage: disk, lock: async work => { await tick(); const value = work(); check(); await tick(); check(); return value; },
    send: async item => ({ status: 200, result: { revision: item.sequence } }), accept: result => { confirmed = result.revision; }, changed: () => check() });
  let added = 0;
  // What the screen shows is the confirmed state plus the journal; a gap would show an older question for a moment.
  function check() { if (Math.max(confirmed, ...queue.pendingActions.map(item => item.sequence)) < added) missing.push(added); }
  for (let i = 0; i < 3; i++) { await queue.enqueue({ ...action, sortId: crypto.randomUUID() }); added = i + 1; }
  await queue.retry();
  assert.equal(queue.state.pending, 0); assert.equal(confirmed, 3);
  assert.deepEqual(missing, []);
});

test("Ein fehlgeschlagener lokaler Speichervorgang bestätigt und sendet keine Bewertung", async () => {
  let sent = 0;
  const queue = new DurableQueue({ owner: "alice", storage: { getItem: () => null, setItem: () => { throw Error("quota"); } },
    send: async () => { sent++; return { status: 200, result: {} }; }, accept() {}, changed() {} });
  await assert.rejects(queue.enqueue(action), /nicht übernommen/);
  assert.equal(queue.state.pending, 0); assert.equal(sent, 0);
});

test("Verzögerte Bestätigungen setzen schnelle Antworten und Rundenwechsel nicht zurück", () => {
  const now = 1_800_000_000_000;
  const saved = applyTracked(empty(), { type: "save", title: "Schnell lernen", cards: Array.from({ length: 4 }, (_, i) => ({ front: "Frage " + i, back: "Antwort " + i })) }, now);
  const base = applyTracked(saved, { type: "start", deckId: saved.decks[0].id, direction: "front", filter: "all", mode: "learn" }, now);
  const clientId = crypto.randomUUID(); const items: QueuedAction[] = [];
  const states = [base]; const projection = new WorkspaceProjection();
  let expected = base;
  for (let i = 0; i < 10; i++) {
    const session = expected.session!;
    const item: QueuedAction = { id: crypto.randomUUID(), clientId, sequence: i + 1, at: now + i * 1000,
      action: { type: "answer", sessionId: session.id, round: session.round, cursor: session.cursor, answer: question(expected)!.answer } };
    items.push(item);
    expected = applyTracked(expected, item.action, item.at, actionShuffle(item.id)); states.push(expected);
    assert.deepEqual(projection.project(base, items), expected);
  }
  assert.ok(expected.session!.round > 1);
  for (let acknowledged = 1; acknowledged <= items.length; acknowledged++) {
    assert.deepEqual(projection.project(states[acknowledged], items, { [clientId]: acknowledged }), expected,
      "eine Bestätigung aus einem anderen Tab darf eine Antwort nicht doppelt anwenden");
    assert.deepEqual(projection.project(states[acknowledged], items.slice(acknowledged), { [clientId]: acknowledged }), expected);
  }
  assert.equal(base.session!.cursor, 0, "der bestätigte Ausgangszustand bleibt unverändert");
});

test("Die lokale Vorschau überspringt keinen Konflikt zugunsten späterer Änderungen", () => {
  const now = Date.now();
  const base = applyTracked(empty(), { type: "save", title: "Konflikt", cards: [{ front: "A", back: "B" }] }, now);
  const clientId = crypto.randomUUID();
  const items: QueuedAction[] = [
    { id: crypto.randomUUID(), clientId, sequence: 1, at: now, action: { type: "answer", sessionId: crypto.randomUUID(), round: 1, cursor: 0, answer: "B" } },
    { id: crypto.randomUUID(), clientId, sequence: 2, at: now, action: { type: "star", deckId: base.decks[0].id, cardId: base.decks[0].cards[0].id, starred: true } },
  ];
  assert.deepEqual(new WorkspaceProjection().project(base, items), base);
});

test("Alte offene Bewertungen bleiben erhalten, neue Befehle sind vor alten Tabs geschützt", async () => {
  const disk = storage(), oldClient = crypto.randomUUID();
  const oldItem: QueuedAction = { id: crypto.randomUUID(), clientId: oldClient, sequence: 1, at: 1000, action };
  const legacy = { owner: "alice", clientId: oldClient, sequence: 1, items: [oldItem] };
  disk.setItem("kalo-outbox:alice", JSON.stringify(legacy));
  const options = { owner: "alice", storage: disk, send: async () => { throw Error("offline"); }, accept() {}, changed() {} };
  const first = new DurableQueue(options);
  const continuation = await first.enqueue({ type: "continueLearn", sessionId: crypto.randomUUID(), nextSessionId: crypto.randomUUID(), base: "migration" }, 2000);
  assert.notEqual(continuation.clientId, oldClient, "neue Sequenzen kollidieren nicht mit alten Tabs");
  assert.deepEqual(first.pendingActions.map(item => item.id), [oldItem.id, continuation.id]);
  assert.equal(disk.getItem("kalo-outbox:alice"), JSON.stringify(legacy));
  first.dispose();
  const secondOld = { ...oldItem, id: crypto.randomUUID(), sequence: 2, at: 3000 };
  legacy.items.push(secondOld); legacy.sequence = 2;
  disk.setItem("kalo-outbox:alice", JSON.stringify(legacy));
  const sent: QueuedAction[] = [];
  const restored = new DurableQueue({ ...options, send: async item => { sent.push(item); return { status: 200, result: { revision: sent.length } }; } });
  await restored.retry();
  assert.deepEqual(sent.map(item => item.id), [oldItem.id, continuation.id, secondOld.id]);
  assert.equal(restored.state.pending, 0);
  assert.equal(new DurableQueue(options).pendingActions.length, 0, "bestätigte Kopien werden nicht wieder importiert");
  assert.equal(disk.getItem("kalo-outbox:alice"), JSON.stringify(legacy), "das alte Journal wird niemals überschrieben");
});

test("Offene Bewertungen aus beiden älteren Journalen werden einmal übernommen", async () => {
  const disk = storage(), v1 = crypto.randomUUID(), v2 = crypto.randomUUID();
  const item = (clientId: string, sequence: number): QueuedAction => ({ id: crypto.randomUUID(), clientId, sequence, at: 1000 + sequence, action });
  const done = item(v1, 1), copied = item(v1, 2), late = item(v1, 3), own = item(v2, 1);
  // The second journal took over two entries of the first one; one is still open there. A third came later.
  disk.setItem("kalo-outbox:alice", JSON.stringify({ owner: "alice", clientId: v1, sequence: 3, items: [done, copied, late] }));
  disk.setItem("kalo-outbox-v2:alice", JSON.stringify({ owner: "alice", clientId: v2, sequence: 1, items: [copied, own], legacy: { [v1]: 2 } }));
  const sent: string[] = [];
  const options = { owner: "alice", storage: disk, send: async (next: QueuedAction) => { sent.push(next.id); return { status: 200, result: { revision: 1 } }; }, accept() {}, changed() {} };
  const queue = new DurableQueue(options);
  await queue.retry();
  assert.deepEqual(sent, [copied.id, own.id, late.id]);
  assert.equal(new DurableQueue(options).pendingActions.length, 0);
});

test("Weiterlernen und weitere Antworten werden lokal gesichert und mit derselben Session-ID neu aufgebaut", async () => {
  const now = Date.now();
  let finished = applyTracked(empty(), { type: "save", title: "Weiter", cards: [{ front: "A", back: "B" }, { front: "C", back: "D" }] }, now);
  finished = applyTracked(finished, { type: "start", deckId: finished.decks[0].id, mode: "learn", direction: "front", filter: "all", writing: true }, now);
  while (!finished.session!.done) {
    const s = finished.session!;
    finished = applyTracked(finished, { type: "answer", sessionId: s.id, cursor: s.cursor, round: s.round, answer: "", self: false }, now);
  }
  const nextSessionId = crypto.randomUUID();
  const command = { type: "continueLearn" as const, sessionId: finished.session!.id, nextSessionId, base: continuationDigest(finished) };
  assert.equal(isDurableAction(command), true);
  assert.equal(isDurableAction({ type: "continueLearn", sessionId: command.sessionId } as { type: string }), false);
  const disk = storage();
  const options = { owner: "alice", storage: disk, send: async () => { throw Error("offline"); }, accept() {}, changed() {} };
  const queue = new DurableQueue(options);
  await queue.enqueue(command, now);
  const projection = new WorkspaceProjection();
  const local = projection.project(finished, queue.pendingActions);
  assert.equal(local.session!.id, nextSessionId);
  assert.deepEqual(local.progress, finished.progress, "Weiterlernen alleine ändert keine Bewertungen");
  await queue.enqueue({ type: "answer", sessionId: nextSessionId, cursor: 0, round: 1, answer: question(local)!.answer }, now + 1000);
  const expected = projection.project(finished, queue.pendingActions);
  queue.dispose();
  const restored = new DurableQueue(options);
  assert.deepEqual(new WorkspaceProjection().project(finished, restored.pendingActions), expected);
  let server = finished;
  for (const item of restored.pendingActions) server = applyTracked(server, item.action, item.at, actionShuffle(item.id));
  assert.deepEqual(server, expected, "Gerät und Server mischen identisch und erhalten dieselbe Folgeantwort");
  assert.throws(() => applyTracked(finished, { ...command, nextSessionId: command.sessionId }, now), /eigene ID/);
  const reordered = structuredClone(finished); reordered.decks[0].cards.reverse();
  assert.throws(() => applyTracked(reordered, command, now), /inzwischen verändert/, "andere Kartenreihenfolge darf Folgeantworten nicht falsch zuordnen");
  const relearned = structuredClone(finished); relearned.progress[finished.session!.initial[0] + ":front"].streak = 2;
  assert.throws(() => applyTracked(relearned, command, now), /inzwischen verändert/, "anderer Lernstand braucht eine neue Auswahl");
  const helpOnly = structuredClone(finished); helpOnly.decks[0].cards[0].examples = "Weitere Hilfe";
  assert.equal(continuationDigest(helpOnly), command.base, "Hilfetext verändert den Lernplan nicht");
  assert.notEqual(applyTracked(finished, { type: "continueLearn", sessionId: command.sessionId }, now).session!.id, command.sessionId);
});

test("Eine von Hand gewählte Runde enthält genau diese Karten und gilt auf Gerät und Server gleich", () => {
  const state = empty(), now = Date.now();
  state.decks = [{ id: crypto.randomUUID(), title: "Recht", cards: Array.from({ length: 6 }, (_, i) => ({ id: crypto.randomUUID(), front: "F" + i, back: "A" + i, starred: false, frontAliases: [], backAliases: [] })) }];
  const action = { type: "start", deckId: state.decks[0].id, mode: "cram", direction: "front", filter: "starred" } as Extract<Action, { type: "start" }>;
  const wanted = [state.decks[0].cards[1].id, state.decks[0].cards[4].id].sort();
  const command = startHere(state, action, now, wanted);
  const session = applyTracked(state, command, now).session!;
  assert.deepEqual([...session.queue].sort(), wanted, "auch wenn die Auswahl eine andere ist");
  assert.equal(session.id, command.round!.id);
  assert.throws(() => startHere(state, action, now, [wanted[0], crypto.randomUUID()]), /inzwischen bearbeitet/);
});

test("Gemischte Wiederholung mit mehr als 80 weiteren Sets startet offline und lässt den Rest fällig", () => {
  const state = empty();
  state.decks = Array.from({ length: 90 }, (_, i) => ({
    id: crypto.randomUUID(), title: String(i),
    cards: [{ id: crypto.randomUUID(), front: "F", back: "A", starred: false, frontAliases: [], backAliases: [] }],
  }));
  const now = Date.now();
  let due = state;
  for (const deck of state.decks) due = applyTracked(due, { type: "sortCard", deckId: deck.id, cardId: deck.cards[0].id, direction: "front", known: false }, now);
  const later = now + 86_400_000;
  const cmd = startHere(due, { type: "start", deckId: state.decks[0].id, mixed: state.decks.slice(1).map(deck => deck.id), mode: "review", direction: "front", filter: "all", dueOnly: true }, later);
  const session = applyTracked(due, cmd, later).session!;
  assert.deepEqual(session.mixed, state.decks.slice(1, 81).map(deck => deck.id));
  assert.equal(session.queue.length, 81);
  for (const deck of state.decks.slice(81)) {
    assert.ok(!session.queue.includes(deck.cards[0].id));
    assert.ok(Date.parse(due.reviews[deck.cards[0].id + ":front"].due) <= later);
  }
});
