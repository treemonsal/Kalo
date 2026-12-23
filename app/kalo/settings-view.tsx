"use client";

import { useState } from "react";
import { BACKUP_LIMIT } from "../../lib/storage-limits";
import { workspaceShape, type Workspace } from "../../lib/learning";
import { goalOf } from "../../lib/progress";
import { REMINDER_TIMES } from "../../lib/reminder-calendar";
import { plural } from "../../lib/plural";
import { Icon, RowIcon } from "./icons";
import { Sheet } from "./sheet";
import { SOUND_KEY, play } from "./sound";
import { useStored, writeStored } from "./storage";
import { roomLeft } from "./storage-sheet";
import type { Mutate } from "./types";

export const BACKUP_FORMAT = "kalo";
const LEGACY_FORMAT = "kartenloop";

type Props = {
  workspace: Workspace; busy: boolean; chatLink: string;
  pushKey?: string | null; push?: { enabled: boolean; morning: string; evening: string };
  storage?: { used: number; limit: number }; onStorage: () => void;
  mutate: Mutate; onChatLink: (value: string) => boolean;
  onError: (message: string) => void; onNotice: (message: string) => void;
};

const GOALS = [10, 20, 30, 50];
const REMINDER_KEY = "kalo-reminder-time";
const bytes = (text: string) => Uint8Array.from(atob(text.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((text.length + 3) % 4)), c => c.charCodeAt(0));

export default function SettingsView({ workspace, busy, chatLink, mutate, onChatLink, onError, onNotice, pushKey, push, storage, onStorage }: Props) {
  const sound = useStored(SOUND_KEY) !== "off";
  const morning = push?.morning ?? "06:45";
  const evening = push?.evening ?? "19:30";
  const kept = useStored(REMINDER_KEY);
  const remindAt = kept && REMINDER_TIMES.includes(kept) ? kept : "19:30";

  async function enablePush() {
    if (!pushKey) return;
    if (!("serviceWorker" in navigator) || !("PushManager" in window)) {
      throw new Error("Dieser Browser kann keine Push-Mitteilungen empfangen. Auf dem iPhone: Kalo im Teilen-Menü zum Home-Bildschirm hinzufügen und von dort öffnen.");
    }
    if (await Notification.requestPermission() !== "granted") throw new Error("Erlaube Mitteilungen für Kalo in den Einstellungen deines Geräts.");
    const registration = await navigator.serviceWorker.register("/kalo-notifications.js");
    await navigator.serviceWorker.ready;
    const subscription = (await registration.pushManager.getSubscription()) ?? await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(pushKey) });
    const { endpoint, keys } = subscription.toJSON();
    if (!endpoint || !keys?.p256dh || !keys.auth) throw new Error("Die Anmeldung für Mitteilungen ist fehlgeschlagen.");
    if (await mutate({ type: "pushSubscribe", subscription: { endpoint, keys: { p256dh: keys.p256dh, auth: keys.auth } }, morning, evening })) onNotice("Erinnerungen eingeschaltet");
  }
  const [restore, setRestore] = useState<Workspace | null>(null);
  const [chat, setChat] = useState(false);
  const [link, setLink] = useState(chatLink);
  const [wrongLink, setWrongLink] = useState(false);

  async function reminderAction(action: () => Promise<void>) {
    try { onError(""); await action(); }
    catch (cause) { onError(cause instanceof Error ? cause.message : "Mitteilung konnte nicht gesendet werden."); }
  }

  function backup() {
    const url = URL.createObjectURL(new Blob([JSON.stringify({ format: BACKUP_FORMAT, version: 1, workspace })], { type: "application/json" }));
    const download = document.createElement("a");
    download.href = url;
    download.download = "Kalo Sicherung.json";
    download.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1_000);
  }

  async function readBackup(file: File | undefined) {
    setRestore(null);
    if (!file) return;
    try {
      if (file.size > BACKUP_LIMIT) throw new Error("Diese Sicherung ist zu gross.");
      let parsed: { format?: unknown; version?: unknown; workspace?: unknown };
      try { parsed = JSON.parse(await file.text()); }
      catch { throw new Error("Diese Datei ist keine Kalo Sicherung."); }
      if ((parsed?.format !== BACKUP_FORMAT && parsed?.format !== LEGACY_FORMAT) || parsed.version !== 1) throw new Error("Diese Datei ist keine Kalo Sicherung.");
      const data = workspaceShape.safeParse(parsed.workspace);
      if (!data.success) throw new Error("Die Sicherung enthält ungültige Kartendaten.");
      onError("");
      setRestore(data.data);
    } catch (cause) { onError(cause instanceof Error ? cause.message : "Die Sicherung konnte nicht gelesen werden."); }
  }

  return <>
    <header className="page-head"><h1>Einstellungen</h1></header>

    <section className="settings-group" aria-labelledby="set-learn"><h2 id="set-learn">Lernen</h2>
      <div className="panel rows">
        <div className="setting"><span className="setting-label" id="goal">Punkte pro Tag</span>
          <div className="appearance" role="radiogroup" aria-labelledby="goal">
            {GOALS.map(value => <label key={value}><input type="radio" name="goal" checked={goalOf(workspace) === value} onChange={() => void mutate({ type: "setGoal", goal: value })} /><span>{value}</span></label>)}
          </div>
          <p className="muted">Jede Bewertung zählt einen Punkt, richtige Goldkarten zählen zwei. Ein verpasster Tag pro Woche gilt als Ruhetag.</p></div>
        <label className="switch-row"><span>Töne beim Lernen</span><input type="checkbox" className="switch" checked={sound} onChange={event => { writeStored(SOUND_KEY, event.target.checked ? "on" : "off"); if (event.target.checked) play("correct"); }} /></label>
      </div></section>

    <section className="settings-group" aria-labelledby="set-push"><h2 id="set-push">Erinnerung</h2>
      {pushKey ? <div className="panel rows">
        <label className="switch-row"><span>Mitteilungen<small>Morgens bei fälligen Karten, abends nur für deinen Streak</small></span>
          <input type="checkbox" className="switch" checked={Boolean(push?.enabled)} disabled={busy} onChange={event => event.target.checked ? void reminderAction(enablePush) : void mutate({ type: "pushUnsubscribe" })} /></label>
        {push?.enabled && <div className="two">
          <label>Morgens<select value={morning} onChange={event => void mutate({ type: "pushTimes", morning: event.target.value, evening })}>{REMINDER_TIMES.map(t => <option key={t}>{t}</option>)}</select></label>
          <label>Abends<select value={evening} onChange={event => void mutate({ type: "pushTimes", morning, evening: event.target.value })}>{REMINDER_TIMES.map(t => <option key={t}>{t}</option>)}</select></label>
        </div>}
      </div>
      /* Without push the calendar of the phone rings. It needs no server and works with Kalo closed. */
      : <div className="panel rows">
        <label className="switch-row reminder-time"><span>Täglich um</span><select value={remindAt} onChange={event => writeStored(REMINDER_KEY, event.target.value)}>{REMINDER_TIMES.map(t => <option key={t}>{t}</option>)}</select></label>
        <a className="row-button" href={"/api/calendar?time=" + remindAt}><RowIcon kind="calendar" /><span>In den Kalender eintragen<small>Dein Handy erinnert dich, auch wenn Kalo zu ist. Ändern oder löschen kannst du den Eintrag im Kalender.</small></span><Icon kind="chevronRight" size="s" /></a>
      </div>}</section>

    <section className="settings-group" aria-labelledby="set-data"><h2 id="set-data">Daten</h2>
      <div className="panel rows">
        {storage && <button className="row-button" aria-haspopup="dialog" onClick={onStorage}><RowIcon kind="library" /><span>Speicher<small>{Math.round(storage.used / storage.limit * 100)} % belegt, Platz für rund {roomLeft(storage, workspace.decks.reduce((total, deck) => total + deck.cards.length, 0))} Karten</small></span><Icon kind="chevronRight" size="s" /></button>}
        <button className="row-button" onClick={backup}><RowIcon kind="import" /><span>Sicherung herunterladen<small>Alle Sets und dein Lernstand in einer Datei</small></span></button>
        <label className="row-button file-button"><RowIcon kind="undo" /><span>Sicherung wiederherstellen<small>Ersetzt den aktuellen Stand, nach Rückfrage</small></span>
          <input type="file" accept=".json,application/json" disabled={busy} onChange={event => { const file = event.currentTarget.files?.[0]; event.currentTarget.value = ""; void readBackup(file); }} /></label>
        <button className="row-button" onClick={() => setChat(true)}><RowIcon kind="chat" /><span>Dein Chat<small>Welcher Chat sich bei «In ChatGPT vertiefen» öffnet</small></span><Icon kind="chevronRight" size="s" /></button>
      </div></section>

    <div className="panel rows"><a className="row-button" href="/signout-with-chatgpt?return_to=%2F" target="_top"><RowIcon kind="person" /><span>Abmelden</span></a></div>

    {restore && <Sheet title="Stand ersetzen?" onClose={() => setRestore(null)}>
      <p>Die Sicherung enthält {plural(restore.decks.length, "Set", "Sets")} und {plural(restore.decks.reduce((total, item) => total + item.cards.length, 0), "Karte", "Karten")}. Deine jetzigen Sets und dein Lernstand werden dadurch ersetzt.</p>
      <div className="sheet-actions"><button className="button" onClick={() => setRestore(null)}>Abbrechen</button>
        <button className="button destructive" disabled={busy} onClick={async () => { if (await mutate({ type: "restore", data: restore })) onNotice("Sicherung wiederhergestellt"); setRestore(null); }}>Ersetzen</button></div>
    </Sheet>}
    {chat && <Sheet title="Dein Chat" onClose={() => setChat(false)}>
      <form className="flow" onSubmit={event => {
        event.preventDefault();
        if (onChatLink(link)) { setChat(false); onNotice("Chat gespeichert"); } else setWrongLink(true);
      }}><label>Link aus ChatGPT<input type="url" inputMode="url" value={link} aria-invalid={wrongLink} onChange={event => { setLink(event.target.value); setWrongLink(false); }} /></label>
        {wrongLink ? <p className="error-text" role="alert">Der Link muss mit https://chatgpt.com beginnen.</p> : <p className="muted">Gilt nur auf diesem Gerät.</p>}
        <button className="button primary" type="submit">Speichern</button></form>
    </Sheet>}
  </>;
}
