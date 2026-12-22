"use client";

import { useEffect } from "react";

type Badged = Navigator & { setAppBadge?: (count?: number) => Promise<void>; clearAppBadge?: () => Promise<void> };

/** Shows the open reviews on the installed app's icon. Browsers without badges, or without permission, stay as they are. */
export function useAppBadge(count: number | null) {
  useEffect(() => {
    if (count === null) return;
    const device = navigator as Badged;
    void (count > 0 ? device.setAppBadge?.(count) : device.clearAppBadge?.())?.catch(() => undefined);
  }, [count]);
}

/** Keeps the screen on while `active`. The system drops the lock in the background, so it is asked for again on return. */
export function useScreenAwake(active: boolean) {
  useEffect(() => {
    if (!active || !("wakeLock" in navigator)) return;
    let lock: WakeLockSentinel | null = null;
    let over = false;
    const request = async () => {
      if (document.visibilityState !== "visible" || lock && !lock.released) return;
      try {
        const next = await navigator.wakeLock.request("screen");
        if (over) void next.release(); else lock = next;
      } catch { /* Low battery or no support: the screen may then sleep as usual. */ }
    };
    void request();
    document.addEventListener("visibilitychange", request);
    return () => { over = true; document.removeEventListener("visibilitychange", request); void lock?.release().catch(() => undefined); };
  }, [active]);
}
