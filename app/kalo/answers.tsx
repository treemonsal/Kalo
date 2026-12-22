"use client";

import { Icon, Key } from "./icons";
import { finePointer, fitText } from "./motion";

type ChoicesProps = { options: string[]; answer: string; /** Null until answered; empty when the person did not know. */ picked: string | null; disabled?: boolean; onPick: (option: string) => void };

/** Four options. After the tap they only change their colour: the place of the mark is always kept, so no word moves. */
export function Choices({ options, answer, picked, disabled, onPick }: ChoicesProps) {
  return <div className="answers">{options.map((option, i) => {
    // The right answer looks different when it was not the one picked: dashed, as a correction, not a success.
    const state = picked === null ? undefined : option === answer ? (picked === answer ? "correct" : "missed") : option === picked ? "incorrect" : "faded";
    const right = state === "correct" || state === "missed";
    return <button key={option} className="answer" disabled={disabled || picked !== null} data-result={state} onClick={() => onPick(option)}>
      <Key>{String(i + 1)}</Key>
      {right && <span className="sr-only">Richtige Antwort:</span>}
      {state === "incorrect" && <span className="sr-only">Deine Antwort, falsch:</span>}
      <span className="answer-text" {...fitText(option)}>{option}</span>
      <span className="answer-mark">{right ? <Icon kind="check" /> : state === "incorrect" ? <Icon kind="close" /> : null}</span>
    </button>;
  })}</div>;
}

type FieldProps = { value: string; hint?: "done" | "next"; onChange: (value: string) => void; /** Return key. Without it the key only closes the keyboard. */ onEnter?: (value: string) => void };

/** One line for the usual short answer; the field grows with longer text. */
export function AnswerField({ value, hint = "done", onChange, onEnter }: FieldProps) {
  return <label className="answer-field"><span className="sr-only">Deine Antwort</span>
    <textarea rows={1} cols={1} wrap="soft" maxLength={3000} value={value} placeholder="Deine Antwort" autoFocus={finePointer()}
      ref={grow} onInput={event => grow(event.currentTarget)}
      autoComplete="off" autoCorrect="off" autoCapitalize="none" spellCheck={false} enterKeyHint={hint}
      onChange={event => onChange(event.target.value)}
      onKeyDown={event => {
        if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
        event.preventDefault();
        if (onEnter) onEnter(event.currentTarget.value);
        else event.currentTarget.blur();
      }} /></label>;
}

function grow(field: HTMLTextAreaElement | null) {
  if (!field) return;
  field.style.height = "auto";
  field.style.height = field.scrollHeight + 2 + "px";
}
