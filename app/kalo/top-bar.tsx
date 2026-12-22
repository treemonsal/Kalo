"use client";

import { useEffect, useState, type ReactNode } from "react";
import type { SyncState } from "../../lib/learning-sync";
import { Icon } from "./icons";

/** Below the first page of a tab: where «back» leads and how it is read aloud. */
export type Back = { label: string; run: () => void };

/** Only says something when saving takes long or the connection is gone. A tap tries again. */
export function SyncStatus({ sync, offline, onRetry }: { sync: SyncState; offline: boolean; onRetry: () => void }) {
  const kept = sync.phase === "waiting" || sync.phase === "blocked";
  return <span className="sync-status" role="status" aria-live="polite" data-state={sync.phase === "idle" && offline ? "offline" : sync.phase}>
    <button className="text-button" onClick={onRetry} title={sync.error ?? (sync.pending ? "Auf diesem Gerät gesichert. Wird automatisch übertragen, sobald die Verbindung steht."
      : offline ? "Keine Verbindung. Lernen geht weiter, neue Sets brauchen das Internet." : "Wird gespeichert")}>
      <Icon kind={kept || offline ? "cloudOff" : "repeat"} size="s" /><span>{kept ? "Lokal gesichert" : offline ? "Offline" : "Wird gespeichert"}</span>
      {sync.pending > 0 && <span className="sr-only">{sync.pending} Aktionen ausstehend</span>}
    </button>
  </span>;
}

/**
 * The one bar at the top. «Back» stands on the left, the actions of the page on the right, each in its own round pill
 * that stays within reach while the page scrolls. Once the heading of the page is gone, its name appears in the middle.
 * Mount it with a new key for every page, so it looks for the new heading.
 */
export function TopBar({ title, back, status, children }: { title: string; back?: Back; status?: ReactNode; children?: ReactNode }) {
  const [past, setPast] = useState(false);
  useEffect(() => {
    const heading = document.querySelector("#inhalt h1:not(.sr-only)");
    if (!heading || typeof IntersectionObserver !== "function") return;
    const observer = new IntersectionObserver(([entry]) => setPast(!entry.isIntersecting && entry.boundingClientRect.top < 64), { rootMargin: "-56px 0px 0px" });
    observer.observe(heading);
    return () => observer.disconnect();
  }, []);
  return <header className="topbar" data-past={past || undefined} data-root={!back || undefined}>
    {back && <button className="icon-button" aria-label={back.label} title={back.label} onClick={back.run}><Icon kind="back" /></button>}
    {title && <span className="topbar-title" aria-hidden="true">{title}</span>}
    <div className="topbar-right">{status}{children}</div>
  </header>;
}
