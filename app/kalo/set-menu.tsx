"use client";

import { createContext, useLayoutEffect, useRef } from "react";
import type { Deck } from "../../lib/learning";
import { Icon, type IconKind } from "./icons";
import { menuKeys } from "./hold";
import { openDialog } from "./motion";

/** What a held set can start right away. Provided once by the app, so every set tile offers the same. */
export type SetActions = { learn: (deck: Deck) => void; cards: (deck: Deck) => void; exam: (deck: Deck) => void; edit: (deck: Deck) => void };
export const SetActionsContext = createContext<SetActions | null>(null);

const entries: { key: keyof SetActions; label: string; icon: IconKind }[] = [
  { key: "learn", label: "Lernen", icon: "target" }, { key: "cards", label: "Karten", icon: "cards" },
  { key: "exam", label: "Probeprüfung", icon: "exam" }, { key: "edit", label: "Bearbeiten", icon: "edit" },
];

/** The quick menu of a set, opened by holding its tile. It sits at the tile and grows out of the finger. */
export function SetMenu({ deck, anchor, actions, onClose }: { deck: Deck; anchor: DOMRect; actions: SetActions; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  /** The finger that opened the menu may still end in a click on the backdrop; only a press that began there closes. */
  const outside = useRef(false);
  useLayoutEffect(() => {
    const element = dialog.current;
    if (!element) return;
    element.showModal();
    // Below the tile, above it when there is no room, and always inside the screen.
    const box = element.getBoundingClientRect();
    const below = anchor.bottom + 8;
    const top = below + box.height > window.innerHeight - 16 ? Math.max(16, anchor.top - 8 - box.height) : below;
    element.style.top = top + "px";
    element.style.left = Math.max(16, Math.min(anchor.left, window.innerWidth - box.width - 16)) + "px";
    const release = openDialog(element);
    // Closing it properly gives the focus back to the tile.
    return () => { release(); element.close(); };
  }, [anchor]);
  return <dialog ref={dialog} className="hold-menu" aria-label={deck.title} onCancel={event => { event.preventDefault(); onClose(); }}
    onKeyDown={menuKeys}
    onPointerDown={event => { outside.current = event.target === event.currentTarget; }}
    onClick={event => { if (outside.current && event.target === event.currentTarget) onClose(); }}>
    <div role="menu" aria-label={deck.title}><p aria-hidden="true">{deck.title}</p>
      {entries.map(({ key, label, icon }) => <button key={key} role="menuitem" onClick={() => { onClose(); actions[key](deck); }}><Icon kind={icon} /><span>{label}</span></button>)}</div>
  </dialog>;
}
