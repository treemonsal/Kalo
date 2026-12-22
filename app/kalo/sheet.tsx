"use client";

import { useId, useLayoutEffect, useRef, type ReactNode } from "react";
import { lockViewport } from "../../lib/viewport-lock";
import { Icon } from "./icons";
import { motionDuration, openDialog, prefersReducedMotion } from "./motion";

/**
 * A window over the page: a sheet at the thumb on phones, a small window in the middle on larger screens. It grows out
 * of the pressed point, can be pulled down, and closes with the cross, Escape or a tap beside it.
 * `guarded`: something is typed in, so neither a tap beside it nor a pull may throw it away.
 */
export function Sheet({ title, className = "", guarded, onClose, children }: { title: string; className?: string; guarded?: boolean; onClose: () => void; children: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const closing = useRef(false);
  const id = useId();
  useLayoutEffect(() => {
    const element = dialog.current;
    const unlock = lockViewport();
    const release = openDialog(element);
    // Closing it properly gives the focus back to the button that opened it.
    return () => { release(); element?.close(); unlock(); };
  }, []);
  function close() {
    if (closing.current) return;
    closing.current = true;
    if (!dialog.current || prefersReducedMotion() || dialog.current.style.visibility === "hidden") { onClose(); return; }
    dialog.current.dataset.closing = "true";
    window.setTimeout(onClose, motionDuration(160));
  }
  return <dialog ref={dialog} className={"sheet-dialog low " + className} aria-labelledby={id}
    onCancel={event => {
      event.preventDefault();
      // Pulled down by accident while something is typed in: the sheet comes back.
      if (guarded && event.currentTarget.style.visibility === "hidden") { event.currentTarget.style.visibility = ""; return; }
      close();
    }}
    onClick={event => { if (event.target === event.currentTarget && !guarded) close(); }}>
    <div className="sheet-body">
      <div className="section-head"><h2 id={id}>{title}</h2><button type="button" className="icon-button" aria-label="Schliessen" onClick={close}><Icon kind="close" /></button></div>
      {children}
    </div>
  </dialog>;
}
