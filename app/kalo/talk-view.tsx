"use client";

import { useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import type { Card, Deck } from "../../lib/learning";
import { plural } from "../../lib/plural";
import { TALK_MIN_CARDS, isTalkDraft, listener, talkMinutes, type Heard } from "../../lib/talk";
import { Icon } from "./icons";
import LearnScreen, { LearnPanel } from "./learn-screen";
import { Mascot } from "./mascot";
import { finePointer, haptic } from "./motion";
import ProgressLine from "./progress-beam";
import { play } from "./sound";
import { parseStored, readStored, writeStored } from "./storage";
import { saveTalk } from "./talk-score";

type Phase = "ready" | "run" | "done";
const clock = () => Date.now();
const minutes = (ms: number) => Math.floor(ms / 60_000) + ":" + String(Math.floor(ms / 1000) % 60).padStart(2, "0");

type Props = { deck: Deck; cards: Card[]; onBack: () => void; /** Starts a round with exactly these cards. */ onPractise: (cardIds: string[]) => void };

/**
 * «Plapperprobe»: talk freely about the set, then see only what was missing. Not a word leaves the device, and the
 * learning schedule stays as it is: a card nobody mentioned is not a card nobody knows.
 */
export default function TalkView({ deck, cards: selected, onBack, onPractise }: Props) {
  // Taken once: a set that is edited on another device must not change the question in the middle of a sentence.
  const [cards] = useState(selected);
  const hear = useMemo(() => listener(cards), [cards]);
  const total = talkMinutes(cards.length) * 60_000;
  const draftKey = "kalo-talk:" + deck.id;
  const [draft, setDraft] = useState(() => parseStored(readStored(draftKey), isTalkDraft));
  const [phase, setPhase] = useState<Phase>("ready");
  const [text, setText] = useState("");
  /** The clock starts with the first word, also after a break: nobody should lose time looking for the microphone. */
  const [since, setSince] = useState<number | null>(null);
  const [used, setUsed] = useState(0);
  /** Cards that came up in other words. Only the person can know that. */
  const [own, setOwn] = useState<Set<string>>(new Set());
  const field = useRef<HTMLTextAreaElement>(null);
  const spoken = useDeferredValue(text);
  const heard = useMemo(() => hear(spoken), [hear, spoken]);
  const over = used >= total;

  useEffect(() => {
    if (phase !== "run" || since === null) return;
    const timer = window.setInterval(() => setUsed(Math.floor((clock() - since) / 1000) * 1000), 250);
    return () => window.clearInterval(timer);
  }, [phase, since]);
  // The end of the time only shows. A sound would cut into the dictation of the phone.

  function begin(from?: { text: string; used: number }) {
    if (!from) writeStored(draftKey, null);
    // The iPhone only opens its keyboard inside the tap itself, so the field has to be there before this function ends.
    flushSync(() => {
      setText(from?.text ?? ""); setUsed(from?.used ?? 0); setSince(null);
      setOwn(new Set()); setDraft(null); setPhase("run");
    });
    const element = field.current;
    element?.focus();
    element?.setSelectionRange(element.value.length, element.value.length);
  }

  function change(value: string) {
    setText(value);
    if (since === null && value.trim()) setSince(clock() - used);
    writeStored(draftKey, value.trim() ? JSON.stringify({ text: value, used }) : null);
  }

  const gap = (heard: Map<string, Heard>, mine: Set<string>) => cards.filter(card => heard.get(card.id)?.verdict !== "said" && !mine.has(card.id));

  function finish() {
    // The last words may still be on their way into the deferred copy.
    const missing = gap(hear(text), own).length;
    writeStored(draftKey, null);
    saveTalk(deck.id, { said: cards.length - missing, total: cards.length });
    setPhase("done");
    play(missing ? "mastered" : "goal");
  }

  function toggle(card: Card) {
    const next = new Set(own);
    if (!next.delete(card.id)) next.add(card.id);
    setOwn(next);
    saveTalk(deck.id, { said: cards.length - gap(heard, next).length, total: cards.length });
    haptic();
  }

  const screen = { mode: "talk", title: "Plapperprobe", detail: deck.title, onBack };

  if (phase === "ready" && cards.length < TALK_MIN_CARDS) return <LearnScreen {...screen}
    main={<button className="button primary" autoFocus={finePointer()} onClick={onBack}>Zum Set</button>}>
    <LearnPanel className="milestone" steady="few">
      <Mascot scene="think" size={96} />
      <h2>Noch zu wenige Karten</h2>
      <p>Zum Plappern braucht es mindestens {TALK_MIN_CARDS} Karten in der Auswahl.</p>
    </LearnPanel></LearnScreen>;

  if (phase === "ready") return <LearnScreen {...screen}
    main={<button className="button primary" autoFocus={finePointer()} onClick={() => draft ? begin(draft) : begin()}>{draft ? "Weiterreden" : "Loslegen"}</button>}
    more={draft && <button className="text-button" onClick={() => begin()}>Neu beginnen</button>}>
    <LearnPanel className="milestone" steady={draft ? "draft" : "ready"}>
      <Mascot scene="talk" size={96} />
      <h2>{draft ? "Du warst mitten im Reden" : "Was weisst du noch?"}</h2>
      <p>{draft ? "Dein Text ist noch da. " + (draft.used < total ? "Du hast noch " + minutes(total - draft.used) + "." : "Die Zeit ist um, ein Satz geht noch.")
        : <>Erzähl {talkMinutes(cards.length)} Minuten lang alles, was dir zu diesem Set einfällt. Danach siehst du nur, was gefehlt hat.</>}</p>
    </LearnPanel></LearnScreen>;

  if (phase === "run") {
    const said = cards.length - gap(heard, own).length;
    return <LearnScreen {...screen}
      actions={<span className="learn-time" data-over={over || undefined} role="timer" aria-label={"Noch " + minutes(Math.max(0, total - used))}>{minutes(Math.max(0, total - used))}</span>}
      progress={<><ProgressLine progress={said / cards.length} /><span>{said} von {cards.length}</span></>}
      main={<button className="button primary" disabled={!text.trim()} onClick={finish}>Fertig</button>}
      more={over ? <span className="muted" role="status">Zeit um. Bring den Satz noch zu Ende.</span>
        : since === null && <span className="muted">Die Zeit läuft ab dem ersten Wort.</span>}>
      <label className="learn-panel talk-field"><span className="sr-only">Was du weisst</span>
        <textarea ref={field} value={text} maxLength={20_000} autoComplete="off" spellCheck={false} onChange={event => change(event.target.value)}
          placeholder={finePointer() ? "Schreib alles auf, was dir einfällt." : "Tippe unten aufs Mikrofon der Tastatur und red los. Schreiben geht auch."} /></label></LearnScreen>;
  }

  const missing = gap(heard, own);
  if (!missing.length && !own.size) return <LearnScreen {...screen}
    main={<button className="button primary" autoFocus={finePointer()} onClick={onBack}>Zum Set</button>}
    more={<button className="text-button" onClick={() => begin()}>Nochmals</button>}>
    <LearnPanel className="milestone" steady="all" role="status">
      <Mascot scene="cheer" size={96} />
      <h2>Nichts vergessen</h2>
      <p>Alle {cards.length} Karten kamen vor.</p>
    </LearnPanel></LearnScreen>;

  const those = (...verdicts: Heard["verdict"][]) => cards.filter(card => verdicts.includes(heard.get(card.id)!.verdict));
  const said = cards.length - missing.length;
  const rows = (items: Card[]) => <ul className="talk-list">{items.map(card => {
    const { verdict, quote } = heard.get(card.id)!, mine = own.has(card.id);
    return <li key={card.id} data-mine={mine || undefined}>
      <div><strong>{card.front}</strong><p>{card.back}</p>
        {verdict !== "missing" && <small>{quote ? `Du sagtest: «${quote}»` : verdict === "term" ? "Gehört: nur die Vorderseite" : "Gehört: nur die Rückseite"}</small>}</div>
      <button className="button small" aria-pressed={mine} aria-label={"Hatte ich: " + card.front} onClick={() => toggle(card)}>{mine && <Icon kind="check" size="s" />}Hatte ich</button>
    </li>;
  })}</ul>;
  return <LearnScreen {...screen}
    main={missing.length ? <button className="button primary" onClick={() => onPractise(missing.map(card => card.id))}>{plural(missing.length, "Karte", "Karten")} üben</button>
      : <button className="button primary" onClick={onBack}>Zum Set</button>}
    more={<button className="text-button" onClick={() => begin()}>Nochmals</button>}>
    <LearnPanel className="talk-review" steady="review">
      <header className="talk-head">
        <Mascot scene={said * 3 >= cards.length * 2 ? "cheer" : said * 3 >= cards.length ? "coffee" : "think"} size={84} />
        <p className="talk-score" role="status"><strong>{said}</strong><span>von {cards.length} {said === 1 ? "kam" : "kamen"} vor</span></p>
      </header>
      {([["Klingt verdreht", those("unsure")], ["Hat gefehlt", those("missing")], ["Nur halb", those("term", "answer")]] as const).map(([title, items]) =>
        items.length > 0 && <section key={title} aria-label={title}><h2>{title}</h2>{rows(items)}</section>)}
      <p className="talk-note">Kalo vergleicht nur Wörter, nicht den Sinn. Hast du es anders gesagt, tippe auf «Hatte ich».</p>
      <details className="talk-text"><summary>Dein Text</summary><p>{text}</p></details>
    </LearnPanel></LearnScreen>;
}
