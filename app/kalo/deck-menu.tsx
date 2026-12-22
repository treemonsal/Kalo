"use client";

import { useEffect, useRef, useState } from "react";
import { Icon } from "./icons";

type Props = { shareToken?: string; canReset: boolean; onShare: () => void; onDuel: () => void; onChat: () => void; onReset: () => void };

/** Sharing, duel and ChatGPT are occasional: one menu instead of a row above the learning modes. */
export function DeckMenu({ shareToken, canReset, onShare, onDuel, onChat, onReset }: Props) {
  const menu = useRef<HTMLDetailsElement>(null);
  const [imports, setImports] = useState(0);
  const pick = (run: () => void) => () => { menu.current?.removeAttribute("open"); run(); };
  // The menu closes on a tap outside or Escape, like a native menu.
  useEffect(() => {
    const element = menu.current;
    const close = () => element?.removeAttribute("open");
    const outside = (event: PointerEvent) => { if (element?.open && !element.contains(event.target as Node)) close(); };
    const escape = (event: KeyboardEvent) => { if (event.key === "Escape" && element?.open) { close(); element.querySelector("summary")?.focus(); } };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => { document.removeEventListener("pointerdown", outside); document.removeEventListener("keydown", escape); };
  }, []);
  useEffect(() => {
    if (!shareToken) return;
    let active = true;
    fetch("/api/workspace?share=" + shareToken, { cache: "no-store" }).then(r => r.ok ? r.json() as Promise<{ share?: { imports: number } }> : null)
      .then(body => { if (active && body?.share) setImports(body.share.imports); }).catch(() => undefined);
    return () => { active = false; };
  }, [shareToken]);
  return <details className="more-menu" ref={menu}>
    <summary className="icon-button" aria-label="Weitere Aktionen"><Icon kind="more" /></summary>
    <div className="more-list" role="menu">
      <button role="menuitem" onClick={pick(onShare)}><Icon kind="share" /><span>Teilen{imports > 0 && <small>{imports + (imports === 1 ? " nutzt es" : " nutzen es")}</small>}</span></button>
      <button role="menuitem" onClick={pick(onDuel)}><Icon kind="swords" /><span>Duell</span></button>
      <button role="menuitem" onClick={pick(onChat)}><Icon kind="chat" /><span>Mit ChatGPT lernen</span></button>
      {canReset && <button role="menuitem" onClick={pick(onReset)}><Icon kind="restart" /><span>Set neu starten</span></button>}
    </div>
  </details>;
}
