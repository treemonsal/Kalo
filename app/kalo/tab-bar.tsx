"use client";

import { useEffect, useRef, useState } from "react";
import { elapsed, phaseLength, remaining } from "../../lib/focus";
import type { Deck } from "../../lib/learning";
import { setSoundscape, storedSoundscape } from "./focus-sound";
import { Icon, RowIcon, type IconKind } from "./icons";
import { HOLD_MS, menuKeys, slideIntoMenu } from "./hold";
import { haptic, prefersReducedMotion } from "./motion";
import type { Tab } from "./navigation";
import { Avatar } from "./progress-ui";
import { play } from "./sound";
import { settleFocus, useFocus } from "./use-focus";

const tabs: { tab: Tab; label: string; icon: IconKind }[] = [
  { tab: "home", label: "Home", icon: "home" }, { tab: "sets", label: "Sets", icon: "library" },
  { tab: "focus", label: "Fokus", icon: "headphones" }, { tab: "profile", label: "Profil", icon: "person" },
];

type Props = {
  /** `root` is false inside a set or the settings: the active tab then leads back to its first page. */
  tab: Tab; root: boolean; /** While a set is being written the bar steps aside and the plus becomes a minus that closes the page. */ creating: boolean; onClose: () => void; onTab: (tab: Tab) => void; onCreate: () => void; onNotice: (text: string) => void;
  profile?: { name: string; picture: string | null }; recent: () => Deck[]; onOpenDeck: (deck: Deck) => void;
  onImport: () => void; onChat: () => void;
};

/**
 * Four tabs and the plus, as symbols only; the marker shows where you are. Tap a tab, slide a finger along the bar to switch, or hold «Sets» for the last sets
 * and the plus for the other ways to a new set. Tapping the active tab scrolls back up. The marker follows the finger and lands where it lets go.
 */
export default function TabBar({ tab, root, creating, onClose, onTab, onCreate, onNotice, profile, recent, onOpenDeck, onImport, onChat }: Props) {
  const { state, now, running } = useFocus();
  const nav = useRef<HTMLElement>(null);
  const dock = useRef<HTMLDivElement>(null);
  const touch = useRef<{ x: number; sliding: boolean; timer: number } | null>(null);
  const swallow = useRef(false);
  const [slide, setSlide] = useState<number | null>(null);
  const [menu, setMenu] = useState<"sets" | "create" | null>(null);
  const index = slide ?? tabs.findIndex(item => item.tab === tab);

  // The timer ends here, because the bar stays mounted in every view.
  useEffect(() => {
    if (!running) return;
    const ended = settleFocus(now);
    if (!ended) return;
    play("goal");
    if (ended.after.end === null) setSoundscape("off");
    onNotice(ended.after.phase === "break" ? "Zeit für eine Pause" : "Pause vorbei");
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [now, running]);
  // After a reload with a running timer the sound comes back with the next tap.
  useEffect(() => { if (running) setSoundscape(storedSoundscape()); }, [running]);

  useEffect(() => {
    if (!menu) return;
    const outside = (event: PointerEvent) => { if (!dock.current?.contains(event.target as Node)) setMenu(null); };
    // Keyboard users land in the menu and return to the button that opened it.
    if (document.documentElement.dataset.keyboard) dock.current?.querySelector<HTMLElement>("[role=menuitem]")?.focus();
    const escape = (event: KeyboardEvent) => { if (event.key === "Escape") { dock.current?.querySelector<HTMLElement>("[aria-expanded=true]")?.focus(); setMenu(null); } };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => { document.removeEventListener("pointerdown", outside); document.removeEventListener("keydown", escape); };
  }, [menu]);

  function hold(kind: "sets" | "create") {
    window.clearTimeout(touch.current?.timer);
    swallow.current = true;
    touch.current = null;
    setSlide(null);
    haptic();
    setMenu(kind);
  }
  function choose(next: Tab) {
    haptic();
    if (next === tab && root) window.scrollTo({ top: 0, behavior: prefersReducedMotion() ? "auto" : "smooth" });
    else onTab(next);
  }
  function press(event: React.PointerEvent, kind?: "sets" | "create") {
    if (event.button !== 0) return;
    swallow.current = false;
    window.clearTimeout(touch.current?.timer);
    touch.current = { x: event.clientX, sliding: false, timer: kind ? window.setTimeout(() => { hold(kind); slideIntoMenu(); }, HOLD_MS) : 0 };
  }
  function move(event: React.PointerEvent) {
    const start = touch.current;
    const box = nav.current?.getBoundingClientRect();
    if (!start || !box || !event.buttons) return;
    if (!start.sliding && Math.abs(event.clientX - start.x) < 12) return;
    window.clearTimeout(start.timer);
    if (!start.sliding) { start.sliding = true; nav.current?.setPointerCapture(event.pointerId); setMenu(null); }
    const next = Math.min(tabs.length - 1, Math.max(0, Math.floor((event.clientX - box.left) / box.width * tabs.length)));
    if (next !== index) haptic();
    setSlide(next);
  }
  function release(cancelled = false) {
    const start = touch.current;
    touch.current = null;
    if (!start) return;
    window.clearTimeout(start.timer);
    if (!start.sliding) return;
    swallow.current = true;
    if (!cancelled && slide !== null) onTab(tabs[slide].tab);
    setSlide(null);
  }
  /** A slide or a hold also ends in a click on the button below the finger; only a plain tap may count. */
  const tap = (run: () => void) => () => { if (swallow.current) { swallow.current = false; return; } setMenu(null); run(); };
  const pick = (run: () => void) => () => { swallow.current = false; setMenu(null); run(); };

  return <div className="bottom-dock" data-creating={creating || undefined} ref={dock}>
    {menu && !creating && <div className="dock-menu" data-kind={menu} role="menu" onKeyDown={menuKeys} aria-label={menu === "sets" ? "Zuletzt geöffnet" : "Neues Set"}>
      {menu === "sets" ? recent().map(deck => <button key={deck.id} role="menuitem" onClick={pick(() => onOpenDeck(deck))}><RowIcon kind="cards" /><span>{deck.title}</span></button>)
        : <><button role="menuitem" onClick={pick(onChat)}><RowIcon kind="chat" /><span>Mit ChatGPT</span></button>
          <button role="menuitem" onClick={pick(onImport)}><RowIcon kind="import" /><span>Liste importieren</span></button></>}
      <button role="menuitem" onClick={pick(onCreate)}><RowIcon kind="plus" /><span>{menu === "sets" ? "Neues Set" : "Selbst schreiben"}</span></button>
    </div>}
    <nav ref={nav} aria-label="Hauptmenü" inert={creating} onPointerMove={move} onPointerUp={() => release()} onPointerCancel={() => release(true)}>
      <span className="dock-marker" aria-hidden="true" data-sliding={slide !== null || undefined} style={{ transform: `translateX(${index * 100}%)` }} />
      {tabs.map((item, i) => <button key={item.tab} aria-current={item.tab === tab ? "page" : undefined} data-active={i === index || undefined} title={item.label}
        aria-haspopup={item.tab === "sets" ? "menu" : undefined} aria-expanded={item.tab === "sets" ? menu === "sets" : undefined} onPointerDown={event => press(event, item.tab === "sets" ? "sets" : undefined)}
        onContextMenu={item.tab === "sets" ? event => { event.preventDefault(); if (menu !== "sets") hold("sets"); } : undefined} onClick={tap(() => choose(item.tab))}>
        {item.tab === "profile" && profile?.picture ? <Avatar name={profile.name} picture={profile.picture} size={26} /> : <Icon kind={item.icon} />}
        {/* A running timer shows as a ring that fills around the symbol; the minutes are on the page itself. */}
        {item.tab === "focus" && running && <svg className="dock-timer" viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="18" pathLength="1" style={{ strokeDashoffset: 1 - elapsed(state, now) / phaseLength(state) }} /></svg>}
        <span className="sr-only">{item.tab === "focus" && running ? "Fokus, noch " + Math.ceil(remaining(state, now) / 60_000) + " min" : item.label}</span></button>)}
    </nav>
    {creating ? <button key="create" className="nav-create" aria-label="Erstellen schliessen" title="Schliessen" onClick={() => { haptic(); onClose(); }}><PlusMinus /></button>
      : <button key="create" className="nav-create" aria-label="Neues Set erstellen" title="Neues Set" aria-haspopup="menu" aria-expanded={menu === "create"} onPointerDown={event => press(event, "create")} onPointerUp={() => release()} onPointerCancel={() => release(true)}
        onContextMenu={event => { event.preventDefault(); if (menu !== "create") hold("create"); }} onClick={tap(onCreate)}><PlusMinus /></button>}
  </div>;
}

/** The upright stroke folds away, and the plus is a minus. */
const PlusMinus = () => <svg className="icon-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" aria-hidden="true" focusable="false"><path d="M5 12h14" /><path className="plus-upright" d="M12 5v14" /></svg>;
