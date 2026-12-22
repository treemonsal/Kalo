"use client";

import { IconPill } from "./icons";
import { Sheet } from "./sheet";

export function PictureMenu({ hasPicture, busy, onChoose, onCrop, onRemove, onClose }: {
  hasPicture: boolean; busy: boolean; onChoose: () => void; onCrop: () => void; onRemove: () => void; onClose: () => void;
}) {
  return <Sheet title="Profilbild" onClose={onClose}>
    <div className="sheet-rows">
      <button className="row-button" disabled={busy} onClick={onChoose}><IconPill kind="camera" /><span>{hasPicture ? "Anderes Bild" : "Bild auswählen"}</span></button>
      {hasPicture && <><button className="row-button" disabled={busy} onClick={onCrop}><IconPill kind="expand" /><span>Ausschnitt ändern</span></button>
        <button className="row-button danger" disabled={busy} onClick={onRemove}><IconPill kind="trash" /><span>Bild entfernen</span></button></>}
    </div>
  </Sheet>;
}
