"use client";

import { useMemo, useState, type FormEvent, type RefObject } from "react";
import { deckDigest, MAX_CARDS, savedDeckId, type CardInput, type Deck, type Workspace } from "../../lib/learning";
import type { Confirm, Problem } from "./feedback";
import { parseStored, useStored, writeStored } from "./storage";
import type { Draft, EditCard, Editor, Mutate, View } from "./types";

const row = (card: CardInput & { id?: string } = { front: "", back: "" }): EditCard => ({ ...card, row: crypto.randomUUID() });
export const emptyRow = () => row();
/** A new set gets its ID right away, so saving it twice after a lost answer cannot create it twice. */
const newSet = (title = "", cards: EditCard[] = [row(), row()]): Editor => ({ newId: crypto.randomUUID(), title, cards });
const hasText = (card: CardInput) => Boolean(card.front.trim() || card.back.trim());

function isEditor(value: unknown): value is Editor {
  const item = value as Editor | null;
  return typeof item?.title === "string" && Array.isArray(item.cards)
    && item.cards.every(card => typeof card?.front === "string" && typeof card.back === "string" && typeof card.row === "string");
}

type Options = {
  accountId: string; workspace?: Workspace;
  /** The page, to put the cursor into a field that is still empty. */
  main: RefObject<HTMLElement | null>;
  mutate: Mutate; confirm: Confirm; navigate: (view: View) => void;
  setProblem: (problem: Problem) => void; setNotice: (text: string) => void;
  onSaved: (deckId: string) => void;
};

/** The set that is being written. Every keystroke is kept on this device until it is saved or thrown away. */
export function useEditor({ accountId, workspace, main, mutate, confirm, navigate, setProblem, setNotice, onSaved }: Options) {
  const key = "kalo-editor:" + accountId;
  const [editor, setEditor] = useState<Editor | null>(null);
  const [importing, setImporting] = useState<"new" | "append">("new");
  const stored = useStored(key);
  /** What was begun and not saved. A new set without a single word is nothing to ask about. */
  const unsaved = useMemo(() => {
    const kept = parseStored(stored, isEditor);
    return kept && (kept.deckId || kept.draftId || kept.title.trim() || kept.cards.some(hasText)) ? kept : null;
  }, [stored]);

  function change(update: (current: Editor) => Editor) {
    if (!editor) return;
    const next = update(editor);
    setEditor(next);
    writeStored(key, JSON.stringify(next));
  }

  function close(view: View) {
    writeStored(key, null);
    setEditor(null);
    navigate(view);
  }

  /** True when nothing is lost, or when losing it was the answer. */
  const letGo = async () => !unsaved || confirm({
    title: "Ungespeicherte Änderungen verwerfen?",
    message: "«" + (unsaved.title.trim() || "Neues Set") + "» ist noch nicht gespeichert.", confirm: "Verwerfen", destructive: true,
  });

  /** `keep`: the content is worth keeping before the first keystroke, for example freshly imported cards. */
  async function open(next: Editor, keep = false) {
    if (!await letGo()) return;
    writeStored(key, keep ? JSON.stringify(next) : null);
    setEditor(next);
    navigate("editor");
  }

  const create = () => void open(newSet());
  const edit = (deck: Deck) => void open({ deckId: deck.id, title: deck.title, cards: deck.cards.map(row), base: deckDigest(deck) });
  const check = (draft: Draft) => void open({ ...newSet(draft.title, draft.cards.map(row)), draftId: draft.id });

  function resume() {
    setEditor(unsaved);
    navigate("editor");
  }

  function startImport(target: "new" | "append") {
    setImporting(target);
    navigate("import");
  }

  function acceptImport(cards: CardInput[]) {
    if (importing === "append" && editor) {
      change(current => ({ ...current, cards: [...current.cards.filter(hasText), ...cards.map(row)] }));
      navigate("editor");
    } else void open(newSet("", cards.map(row)), true);
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    if (!editor) return;
    const complete = editor.cards.filter(hasText);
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
    const { title, deckId, newId, draftId, base, examDate, subject } = editor;
    const result = await mutate({
      type: "save", title, deckId, newId, draftId, base,
      examDate: examDate === "" ? null : examDate, subject,
      cards: complete.map(item => ({ id: item.id, front: item.front, back: item.back,
        examples: item.examples, frontAliases: item.frontAliases, backAliases: item.backAliases, starred: item.starred })),
    }, { retry: () => button?.click() });
    if (!result) return;
    onSaved(savedDeckId(editor) ?? result.workspace.decks[0].id);
    close("deck");
    setNotice("Set gespeichert");
  }

  async function discardDraft() {
    if (!editor?.draftId || !await confirm({ title: "Entwurf verwerfen?", message: "«" + (editor.title || "Entwurf") + "» wird entfernt.", confirm: "Verwerfen", destructive: true })) return;
    if (!await mutate({ type: "discard", draftId: editor.draftId })) return;
    close("home");
    setNotice("Entwurf verworfen");
  }

  const room = importing === "append" && editor ? MAX_CARDS - editor.cards.filter(hasText).length : MAX_CARDS;
  return {
    editor, unsaved, room, change, close, create, edit, check, resume, startImport, acceptImport, save, discardDraft,
    /** The set as it is stored now. Exam date and subject come from it until someone changes them in the editor. */
    saved: workspace?.decks.find(deck => deck.id === editor?.deckId),
    forget: async () => { if (await letGo()) writeStored(key, null); },
  };
}
