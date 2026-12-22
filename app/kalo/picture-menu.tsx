"use client";

import { RowIcon } from "./icons";
import { Sheet } from "./sheet";

export function PictureMenu({ hasPicture, busy, onChoose, onCrop, onRemove, onClose }: {
  hasPicture: boolean; busy: boolean; onChoose: () => void; onCrop: () => void; onRemove: () => void; onClose: () => void;
}) {
  return <Sheet title="Profilbild" onClose={onClose}>
    <div className="sheet-rows">
      <button className="row-button" disabled={busy} onClick={onChoose}><RowIcon kind="camera" /><span>{hasPicture ? "Anderes Bild" : "Bild auswählen"}</span></button>
      {hasPicture && <><button className="row-button" disabled={busy} onClick={onCrop}><RowIcon kind="expand" /><span>Ausschnitt ändern</span></button>
        <button className="row-button danger" disabled={busy} onClick={onRemove}><RowIcon kind="trash" /><span>Bild entfernen</span></button></>}
    </div>
  </Sheet>;
}
