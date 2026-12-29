import { useRef, useState } from "react";
import { FileDown } from "lucide-react";
import { translateText as tx } from "../locales/translateText";
import { downloadA4Pdf } from "../utils/a4Pdf";
import "./PdfButton.css";

// Bosilganda getSpec() qaytargan hujjat .pdf fayl bo'lib yuklanadi. compact — qator ichidagi kichik "PDF" tugmasi.
export default function PdfButton({ getSpec, label = "PDF yuklash", compact = false, disabled = false, className = "" }) {
  const [busy, setBusy] = useState(false);
  const running = useRef(false);
  const run = async (event) => {
    event.stopPropagation();
    if (running.current) return;
    running.current = true;
    setBusy(true);
    try { await downloadA4Pdf(getSpec()); } finally { running.current = false; setBusy(false); }
  };
  return <button type="button" className={`pdf-button${compact ? " is-compact" : ""} ${className}`} onClick={run} disabled={disabled || busy} aria-busy={busy} title={tx(label)} aria-label={tx(label)}>
    <FileDown size={compact ? 15 : 16} aria-hidden="true"/><span>{busy ? "..." : compact ? "PDF" : tx(label)}</span>
  </button>;
}
