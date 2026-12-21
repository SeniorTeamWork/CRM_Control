import { translateText as tx } from "../locales/translateText";
import { useLanguage as useUILanguage } from "../context/LanguageContext";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Trash2, X } from "lucide-react";
import { prefersReducedMotion } from "../utils/motion";

// Yopilish animatsiyasi davomiyligi (src/styles/motion.css dagi m-dialog-out bilan mos).
const MODAL_EXIT_MS = 170;

export default function Modal({
  open,
  onClose,
  title,
  subtitle,
  icon: Icon,
  children,
  width = 520,
  contentOnly = false,
  backdropBlur = true,
  backdropOpacity = 0.4,
  backdropBlurAmount = 6,
  // Berilsa: yopishda (X, fon, Escape) "Bekor qilish / Oynani yopish / Tozalash va yopish" so'raladi.
  // hasData false bo'lsa so'ramasdan yopiladi.
  onClearClose,
  hasData = true,
}) {
  useUILanguage();
  // Yopilganda oyna teskari animatsiya tugaguncha ko'rinib turadi; tarkibi oxirgi holatda "muzlatiladi",
  // shunda sahifa tanlangan ma'lumotni tozalab yuborsa ham oyna bo'sh qolmaydi.
  const [rendered, setRendered] = useState(open);
  const frozen = useRef({ title, subtitle, children, Icon });
  if (open) frozen.current = { title, subtitle, children, Icon };
  useEffect(() => {
    if (open) { setRendered(true); return undefined; }
    if (!rendered) return undefined;
    const timer = window.setTimeout(() => setRendered(false), prefersReducedMotion() ? 0 : MODAL_EXIT_MS);
    return () => window.clearTimeout(timer);
  }, [open, rendered]);

  // Foydalanuvchi oynada biror maydonni o'zgartirganmi — tasodifiy yopishda (Escape, fon) ma'lumot yo'qolmasin.
  const dirtyRef = useRef(false);
  const dialogRef = useRef(null);
  const [askClose, setAskClose] = useState(false);
  const [askClear, setAskClear] = useState(false);
  useEffect(() => {
    if (open) { dirtyRef.current = false; setAskClose(false); setAskClear(false); }
  }, [open]);
  const requestClose = () => {
    if (!onClose) return;
    if (onClearClose) { if (hasData) setAskClear(true); else onClose(); return; }
    if (dirtyRef.current) { setAskClose(true); return; }
    onClose();
  };
  const requestCloseRef = useRef(requestClose);
  requestCloseRef.current = requestClose;
  const askClearRef = useRef(askClear);
  askClearRef.current = askClear;

  useEffect(() => {
    if (!open) return;

    const onKey = (e) => {
      if (e.key !== "Escape") return;
      if (askClearRef.current) { setAskClear(false); return; }
      // Bir nechta oyna ochiq bo'lsa, faqat eng ustidagisi yopiladi.
      const dialogs = document.querySelectorAll('[role="dialog"]');
      if (dialogRef.current && dialogs.length && dialogs[dialogs.length - 1] !== dialogRef.current) return;
      requestCloseRef.current();
    };

    document.addEventListener("keydown", onKey);

    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [open, onClose]);

  if (!open && !rendered) return null;
  const closing = !open;
  const view = open ? { title, subtitle, children, Icon } : frozen.current;
  const modalRoot = contentOnly ? document.getElementById("main-modal-root") : null;
  if (contentOnly && !modalRoot) return null;

  const dialog = (
    <div
      className={`motion-overlay${closing ? " is-closing" : ""}`}
      aria-hidden={closing || undefined}
      onClick={closing ? undefined : requestClose}
      style={{
        position: contentOnly ? "absolute" : "fixed",
        inset: 0,
        zIndex: 200,
        background: contentOnly ? `rgba(15, 23, 42, ${backdropOpacity})` : "transparent",
        backdropFilter: contentOnly && backdropBlur ? `blur(${backdropBlurAmount}px)` : undefined,
        WebkitBackdropFilter: contentOnly && backdropBlur ? `blur(${backdropBlurAmount}px)` : undefined,
        pointerEvents: "auto",
        boxSizing: "border-box",
        overflow: "hidden",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: 16,
      }}
    >
      <div
        className={`motion-dialog${closing ? " is-closing" : ""}`}
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        onClick={(e) => e.stopPropagation()}
        onInput={() => { dirtyRef.current = true; }}
        style={{
          width: "100%",
          maxWidth: width,
          maxHeight: contentOnly ? "100%" : "90vh",
          minHeight: 0,
          boxSizing: "border-box",
          overscrollBehavior: "contain",
          overflowY: "auto",
          background: "var(--surface)",
          color: "var(--text-primary)",
          border: "1px solid var(--border)",
          borderRadius: 20,
          boxShadow: "var(--shadow-lg)",
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 12,
            padding: "11px 20px",
            borderBottom: "1px solid var(--border-subtle)",
            position: "sticky",
            top: 0,
            zIndex: 5,
            background: "var(--surface)",
            borderRadius: "20px 20px 0 0",
          }}
        >
          {view.Icon && (
            <div
              style={{
                width: 34,
                height: 34,
                borderRadius: 10,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                background:
                  "linear-gradient(135deg,var(--brand),var(--violet))",
                color: "#fff",
                flexShrink: 0,
              }}
            >
              <view.Icon size={16} color="#fff" />
            </div>
          )}

          <div style={{ flex: 1 }}>
            <div
              style={{
                fontFamily: "'Manrope',sans-serif",
                fontWeight: 700,
                fontSize: 15,
                color: "var(--text-primary)",
              }}
            >
              {tx(view.title)}
            </div>

            {view.subtitle && (
              <div
                style={{
                  fontSize: 11.5,
                  marginTop: 1,
                  color: "var(--text-muted)",
                }}
              >
                {tx(view.subtitle)}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={onClearClose ? requestClose : onClose}
            aria-label={tx("Yopish")}
            style={{
              padding: 6,
              borderRadius: 9,
              background: "var(--surface-2)",
              border: "1px solid var(--border)",
              color: "var(--text-muted)",
              cursor: "pointer",
              display: "flex",
            }}
          >
            <X size={15} />
          </button>
        </div>

        <div style={{ padding: 20 }}>
          {view.children}
        </div>
        {askClose && !closing && (
          <div role="alertdialog" style={{ position: "sticky", bottom: 0, margin: "0 20px 20px", padding: 14, borderRadius: 14, background: "var(--danger-light)", border: "1px solid var(--danger-border)", display: "flex", flexWrap: "wrap", alignItems: "center", gap: 10 }}>
            <span style={{ flex: "1 1 220px", fontSize: 13, fontWeight: 600, color: "var(--danger)" }}>{tx("Kiritilgan ma'lumotlar saqlanmaydi. Oyna yopilsinmi?")}</span>
            <button type="button" className="btn-ghost text-xs" onClick={() => setAskClose(false)}>{tx("Davom etish")}</button>
            <button type="button" className="btn-primary text-xs" style={{ background: "var(--danger)" }} onClick={() => { setAskClose(false); onClose && onClose(); }}>{tx("Ha, yopish")}</button>
          </div>
        )}
      </div>
      {askClear && !closing && (
        <div className="modal-clear-overlay" onClick={(e) => { e.stopPropagation(); setAskClear(false); }}>
          <div role="alertdialog" aria-modal="true" aria-labelledby="modal-clear-title" className="modal-clear-box" onClick={(e) => e.stopPropagation()}>
            <div className="modal-clear-icon"><Trash2 size={20} /></div>
            <h3 id="modal-clear-title">{tx("Oynani yopasizmi?")}</h3>
            <p>{tx("Kiritilgan ma'lumotlarni saqlab qoldirib yopishingiz yoki hammasini tozalab yopishingiz mumkin.")}</p>
            <div className="modal-clear-actions">
              <button type="button" className="btn-ghost" onClick={() => setAskClear(false)}>{tx("Bekor qilish")}</button>
              <button type="button" className="btn-ghost" onClick={() => { setAskClear(false); onClose(); }}>{tx("Oynani yopish")}</button>
              <button type="button" className="btn-primary modal-clear-danger" onClick={() => { setAskClear(false); onClearClose(); }}><Trash2 size={14} />{tx("Tozalash va yopish")}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
  return contentOnly ? createPortal(dialog, modalRoot) : dialog;
}

export function Field({ label, children, hint }) {
  useUILanguage();
  return (
    <div>
      <label
        style={{
          display: "block",
          fontSize: 12,
          fontWeight: 600,
          marginBottom: 6,
          color: "var(--text-secondary)",
        }}
      >
        {tx(label)}
      </label>

      {children}

      {hint && (
        <div
          style={{
            fontSize: 11,
            marginTop: 4,
            color: "var(--text-faint)",
          }}
        >
          {tx(hint)}
        </div>
      )}
    </div>
  );
}
