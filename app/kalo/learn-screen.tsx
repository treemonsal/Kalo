"use client";

import { useEffect, useLayoutEffect, useRef, type ComponentProps, type ReactNode, type Ref } from "react";
import { lockViewport } from "../../lib/viewport-lock";
import { Icon } from "./icons";

/** A keyboard takes much more than this; an address bar that comes and goes takes less. */
const KEYBOARD_PX = 120;

/**
 * The keyboard of the phone covers the lower part of the page. The frame then only fills what is left above it, so the
 * question, the field and the button stay in view together and nobody has to push the page around.
 */
function useVisibleFrame(ref: { current: HTMLElement | null }) {
  useLayoutEffect(() => {
    const element = ref.current, viewport = window.visualViewport;
    const unlock = lockViewport();
    if (!element || !viewport) return unlock;
    const fit = () => {
      // A pinched page is being read closely; the frame must not shrink with it.
      const typing = viewport.scale < 1.05 && window.innerHeight - viewport.height > KEYBOARD_PX;
      element.toggleAttribute("data-typing", typing);
      element.style.top = typing ? viewport.offsetTop + "px" : "";
      element.style.height = typing ? viewport.height + "px" : "";
    };
    fit();
    viewport.addEventListener("resize", fit);
    viewport.addEventListener("scroll", fit);
    return () => { viewport.removeEventListener("resize", fit); viewport.removeEventListener("scroll", fit); unlock(); };
  }, [ref]);
}

type Props = {
  mode: string; title: string; detail?: string;
  back?: string; onBack: () => void;
  /** Buttons or a counter at the right end of the head. */
  actions?: ReactNode;
  /** The line under the head: how far, and in a few words how many. */
  progress?: ReactNode;
  /** The wide main action and a quiet second one below. Both places are always kept, so nothing moves when they fill. */
  main?: ReactNode; more?: ReactNode;
  /** Instead of the two buttons: the row of the card mode, or null where the game itself takes the room. */
  dock?: ReactNode;
  children: ReactNode;
};

/**
 * The one frame of every way of learning: cards, rounds, exam, matching and duel. It fills the screen exactly and never
 * scrolls; head, middle and buttons stand at the same place everywhere. Only a middle that is too long scrolls in itself.
 */
export default function LearnScreen({ mode, title, detail, back = "Zurück zum Set", onBack, actions, progress, main, more, dock, children }: Props) {
  const frame = useRef<HTMLDivElement>(null);
  useVisibleFrame(frame);
  const leave = useRef(onBack);
  useEffect(() => { leave.current = onBack; });
  useEffect(() => {
    const escape = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented || document.querySelector("dialog[open]")) return;
      if (event.target instanceof HTMLElement && ["INPUT", "TEXTAREA", "SELECT"].includes(event.target.tagName)) event.target.blur();
      else leave.current();
    };
    window.addEventListener("keydown", escape);
    return () => window.removeEventListener("keydown", escape);
  }, []);
  return <div className="learn" data-mode={mode} ref={frame}>
    <header className="learn-head">
      <button className="icon-button" aria-label={back} title={back} onClick={onBack}><Icon kind="back" /></button>
      <div className="learn-title"><h1>{title}</h1>{detail && <span>{detail}</span>}</div>
      {actions}
    </header>
    {progress && <div className="learn-progress">{progress}</div>}
    <div className="learn-body">{children}</div>
    {dock !== undefined ? dock : <div className="learn-dock"><div className="dock-main">{main}</div><div className="dock-more">{more}</div></div>}
  </div>;
}

/**
 * The surface in the middle. Its content stands in the centre and stays there: what is added below, an answer or an
 * example, never pushes the question away. Only a new `steady` key or a new size of the screen centres it again.
 */
export function LearnPanel({ ref, steady, className = "", children, ...rest }: { ref?: Ref<HTMLElement>; steady: string | number } & ComponentProps<"section">) {
  const content = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const inner = content.current, panel = inner?.parentElement;
    if (!inner || !panel) return;
    let height = -1, top = 0;
    const place = () => {
      const style = getComputedStyle(panel);
      const room = panel.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom);
      if (panel.clientHeight !== height) { height = panel.clientHeight; top = Math.max(0, (room - inner.offsetHeight) / 2); }
      inner.style.marginTop = Math.max(0, Math.min(top, room - inner.offsetHeight)) + "px";
      panel.toggleAttribute("data-scrolls", inner.offsetHeight > room + 1);
    };
    place();
    panel.scrollTop = 0;
    const observer = new ResizeObserver(place);
    observer.observe(panel);
    observer.observe(inner);
    return () => observer.disconnect();
  }, [steady]);
  return <section ref={ref} className={"learn-panel " + className} {...rest}><div className="learn-content" ref={content}>{children}</div></section>;
}
