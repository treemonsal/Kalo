"use client";

import { useEffect, useRef, useState, type PointerEvent } from "react";
import type { Card, Direction } from "../../lib/learning";
import { Icon } from "./icons";
import { motionDuration, prefersReducedMotion, rolling, TAP_MS, textSize } from "./motion";
import SpeechButton from "./speech-button";

type Props = { deckId: string; cards: Card[]; direction: Direction; onExpand: (cardId: string) => void };

/**
 * The set page starts with a card you can use right away, like Quizlet: tap to turn it, swipe or use the arrows to browse.
 * It only browses; rating happens in the card mode, which the expand button opens.
 */
export default function DeckPreview({ deckId, cards, direction, onExpand }: Props) {
  const [index, setIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [touched, setTouched] = useState(false);
  const face = useRef<HTMLButtonElement>(null);
  const drag = useRef<{ id: number; down: number; tap: boolean; x: number; y: number; dx: number; dy: number; moved: boolean } | null>(null);
  // Every gesture starts a new generation; older animations stop where they are, so no tap is ever swallowed.
  const generation = useRef(0);
  // Where browsing is heading; the shown card follows once the old one has left. Quick taps add up here.
  const heading = useRef(0);
  const dragged = useRef(false);
  /** When a finger last turned the card. The click that may follow is the same tap. */
  const tapped = useRef(-Infinity);
  useEffect(() => {
    const element = face.current;
    return () => {
      // This ref is a counter, not a DOM node: invalidate work from the current generation.
      // eslint-disable-next-line react-hooks/exhaustive-deps
      generation.current++;
      element?.getAnimations().forEach(animation => animation.cancel());
    };
  }, []);

  const position = Math.min(index, Math.max(0, cards.length - 1));
  const card = cards[position];
  if (!card) return null;
  const other = direction === "front" ? "back" : "front";
  const text = flipped ? card[other] : card[direction];

  function animate(keyframes: Keyframe[], duration: number, easing: string) {
    const element = face.current;
    if (!element || typeof element.animate !== "function") return Promise.resolve();
    return element.animate(keyframes, { duration: motionDuration(duration), easing, fill: "forwards" }).finished.then(animation => animation.cancel(), () => undefined);
  }

  function interrupt() {
    face.current?.getAnimations().forEach(animation => animation.cancel());
    return ++generation.current;
  }

  async function flip() {
    // Turning the visible card cancels a pending move, including its destination.
    heading.current = position;
    const id = interrupt();
    setTouched(true);
    if (prefersReducedMotion()) { setFlipped(value => !value); return; }
    // Turn to the edge, swap, turn back: never mirrored text.
    await animate([{ transform: "perspective(900px) rotateX(0deg)" }, { transform: "perspective(900px) rotateX(90deg)" }], 130, "ease-in");
    if (id !== generation.current) return;
    setFlipped(value => !value);
    await animate([{ transform: "perspective(900px) rotateX(-90deg)" }, { transform: "perspective(900px) rotateX(0deg)" }], 190, "cubic-bezier(.2,.8,.2,1)");
  }

  async function go(step: -1 | 1, from = 0, fromY = 0) {
    const target = Math.min(heading.current, cards.length - 1) + step;
    if (target < 0 || target >= cards.length) {
      // An extra tap at the boundary must not cancel the valid move already in flight.
      if (from && heading.current === position) void animate([{ transform: "translate(" + from + "px, " + fromY + "px)" }, { transform: "translate(0, 0)" }], 220, "cubic-bezier(.2,.8,.2,1)");
      return;
    }
    const id = interrupt();
    heading.current = target;
    if (prefersReducedMotion()) { setIndex(target); setFlipped(false); return; }
    // The card keeps going the way it was pushed, up or down included.
    await animate([{ transform: "translate(" + from + "px, " + fromY + "px)", opacity: 1 }, { transform: "translate(" + -step * 60 + "%, " + fromY * 2 + "px)", opacity: 0 }], 150, "cubic-bezier(.4,0,1,1)");
    if (id !== generation.current) return;
    setIndex(target);
    setFlipped(false);
    await animate([{ transform: "translateX(" + step * 40 + "%)", opacity: 0 }, { transform: "translateX(0)", opacity: 1 }], 220, "cubic-bezier(.2,.8,.2,1)");
  }

  function down(event: PointerEvent<HTMLButtonElement>) {
    if (!event.isPrimary) return;
    // Phones send no click after a swipe, so the marker of the last swipe must not swallow this tap.
    dragged.current = false;
    drag.current = { id: event.pointerId, down: event.timeStamp, tap: event.pointerType === "touch" && !rolling(event.timeStamp), x: event.clientX, y: event.clientY, dx: 0, dy: 0, moved: false };
  }
  function move(event: PointerEvent<HTMLButtonElement>) {
    const current = drag.current;
    if (!current || current.id !== event.pointerId || !face.current) return;
    const dx = event.clientX - current.x, dy = event.clientY - current.y;
    // Vertical movement is page scrolling: let it go.
    if (!current.moved && Math.abs(dy) > Math.abs(dx) && Math.abs(dy) > 8) { drag.current = null; return; }
    if (Math.abs(dx) > 8 && !current.moved) {
      current.moved = true;
      // Keeps the card in hand when the mouse leaves it.
      try { face.current.setPointerCapture(event.pointerId); } catch { /* The gesture still ends with pointerup on the card. */ }
    }
    current.dx = dx;
    current.dy = dy;
    if (current.moved) face.current.style.transform = "translate(" + dx + "px, " + dy + "px) rotate(" + dx / 60 + "deg)";
  }
  function up(event: PointerEvent<HTMLButtonElement>) {
    const current = drag.current;
    drag.current = null;
    if (!current || current.id !== event.pointerId || !face.current) return;
    face.current.style.transform = "";
    // A busy phone sometimes sends no click after a tap, but letting go always arrives.
    if (!current.moved) { if (current.tap && event.timeStamp - current.down < TAP_MS) { tapped.current = event.timeStamp; void flip(); } return; }
    // A swipe ends with a click event; it must not also turn the card.
    dragged.current = true;
    if (Math.abs(current.dx) > 56) void go(current.dx < 0 ? 1 : -1, current.dx, current.dy);
    else void animate([{ transform: "translate(" + current.dx + "px, " + current.dy + "px)" }, { transform: "translate(0, 0)" }], 220, "cubic-bezier(.2,.8,.2,1)");
  }

  return <section className="deck-preview" aria-label="Karten durchblättern">
    <div className="preview-stage">
      <button ref={face} type="button" className="preview-card" data-side={flipped ? "back" : "front"}
        aria-label={(flipped ? "Antwort: " : "Frage: ") + text + ". Zum Umdrehen tippen."}
        onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={() => { drag.current = null; if (face.current) face.current.style.transform = ""; }}
        onClick={event => { if (event.detail && event.timeStamp - tapped.current < TAP_MS) return; if (dragged.current) { dragged.current = false; return; } void flip(); }}
        onKeyDown={event => {
          if (event.key === "ArrowRight") { event.preventDefault(); void go(1); }
          if (event.key === "ArrowLeft") { event.preventDefault(); void go(-1); }
        }}>
        <span className="preview-copy" data-size={textSize(text)}>{text}</span>
        {!touched && position === 0 && <span className="preview-hint">Tippen zum Umdrehen</span>}
      </button>
      <SpeechButton text={text} deckId={deckId} side={flipped ? other : direction} className="preview-speak" />
    </div>
    <div className="preview-controls">
      <button type="button" className="icon-button" aria-label="Vorherige Karte" disabled={position === 0} onClick={() => void go(-1)}><Icon kind="chevronLeft" /></button>
      <span className="preview-count" aria-live="polite">{position + 1} / {cards.length}</span>
      <button type="button" className="icon-button" aria-label="Nächste Karte" disabled={position === cards.length - 1} onClick={() => void go(1)}><Icon kind="chevronRight" /></button>
      <button type="button" className="icon-button preview-expand" aria-label="Kartenmodus im Vollbild" title="Vollbild" onClick={() => onExpand(card.id)}><Icon kind="expand" /></button>
    </div>
  </section>;
}
