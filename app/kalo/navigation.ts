"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { View } from "./types";

export type Tab = "home" | "sets" | "focus" | "profile";
export const tabName: Record<Tab, string> = { home: "Home", sets: "Sets", focus: "Fokus", profile: "Profil" };
const isTab = (view: View): view is Tab => view in tabName;
const ROUNDS: View[] = ["study", "cards", "exam", "match", "talk"];
/** What each browser history entry remembers about the app. */
type Entry = { kaloView: View; deckId: string; tab: Tab; prev: View; scroll?: number };
/** Views that need state that only lives in memory; after a reload their history entries fall back. */
export type Restorable = { editor: boolean; cards: boolean; duel: boolean };

/**
 * Views live in the browser history, so the native back gesture (iPhone edge swipe, Android back) works.
 * Every view belongs to a tab, like in a native app: Home, Sets, Fokus or Profil. Opening one of them switches
 * the tab, every other view keeps it. The dock highlights the tab and «Zurück» leads back into it.
 */
export function useNavigation({ deckId, setDeckId, onNavigate }: { deckId: string; setDeckId: (id: string) => void; onNavigate: () => void }) {
  const [view, setView] = useState<View>("home");
  const [tab, setTab] = useState<Tab>("home");
  /** The view that was open before this one, no matter how it was left: by a button, a swipe or the browser. */
  const [from, setFrom] = useState<View | null>(null);
  const current = useRef<View>("home");
  const restorable = useRef<Restorable>({ editor: false, cards: false, duel: false });
  /** Where the page being entered was left. Going back returns to that place, anything else starts at the top. */
  const scroll = useRef(0);
  const takeScroll = useCallback(() => { const at = scroll.current; scroll.current = 0; return at; }, []);

  useEffect(() => { history.scrollRestoration = "manual"; }, []);

  useEffect(() => {
    const pop = (event: PopStateEvent) => {
      const state = event.state as Partial<Entry> | null;
      const ready = restorable.current;
      let next: View = state?.kaloView ?? "home";
      if (next === "editor" && !ready.editor) next = "home";
      if (next === "cards" && !ready.cards) next = state?.deckId ? "deck" : "home";
      if (next === "duel" && !ready.duel) next = "home";
      onNavigate();
      // Out of a round the set starts at the top: there it says what is left and offers to go on.
      scroll.current = next === state?.kaloView && !ROUNDS.includes(current.current) ? state.scroll ?? 0 : 0;
      if (state?.deckId !== undefined) setDeckId(state.deckId);
      setTab(state?.tab ?? "home");
      setFrom(current.current);
      setView(next);
    };
    window.addEventListener("popstate", pop);
    return () => window.removeEventListener("popstate", pop);
  // The setters are stable; the listener is added once.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    current.current = view;
    history.replaceState({ ...history.state as Partial<Entry> | null, kaloView: view, deckId, tab } satisfies Partial<Entry>, "");
  }, [view, deckId, tab]);

  function navigate(next: View) {
    if (next === view) {
      window.scrollTo({ top: 0, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
      return;
    }
    onNavigate();
    history.replaceState({ ...history.state as Partial<Entry> | null, scroll: window.scrollY } satisfies Partial<Entry>, "");
    const nextTab: Tab = isTab(next) ? next : tab;
    history.pushState({ kaloView: next, deckId, tab: nextTab, prev: view } satisfies Entry, "");
    setTab(nextTab);
    setFrom(view);
    setView(next);
  }

  /** Back to a view: a step back in the history when that is where we came from, so the back gesture does not loop. */
  function goBack(target: View) {
    if ((history.state as Partial<Entry> | null)?.prev === target) history.back();
    else navigate(target);
  }

  /** One step back, wherever that was. Without a step inside the app it leads to the first page of the tab. */
  function leave() {
    if ((history.state as Partial<Entry> | null)?.prev) history.back();
    else navigate(tab);
  }

  return { view, from, setView, tab, navigate, goBack, leave, restorable, takeScroll };
}
