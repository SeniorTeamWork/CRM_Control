import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { translateText as tx } from "../locales/translateText";
import { fetchCentralBankUsdRate, getCentralBankRateMeta, getCurrencyRateMode, getStoredUsdRate } from "../data/currency";

// "Dollar kursi" oynasi faqat chaqirgan oyna uchun (masalan POS mahsulot oynasi):
// tanlangan kurs onConfirm orqali qaytadi, asosiy (topbar) valyuta sozlamasi o'zgarmaydi.
export default function LocalUsdRateDialog({ initialRate = 0, onConfirm: confirmNow, onClose: closeNow, origin = null, description = "Bu kurs faqat shu oyna va shu sotuv uchun ishlatiladi. Asosiy kurs o'zgarmaydi." }) {
  // Oyna bosilgan tugma joyidan o'sib chiqadi va yopilganda o'sha tugmaga qaytadi (Topbar'dagi kurs oynasi kabi).
  const cardRef = useRef(null);
  const backdropRef = useRef(null);
  const closingRef = useRef(false);
  const morphFrames = () => {
    const card = cardRef.current;
    if (!card || typeof card.animate !== "function" || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return null;
    const box = card.getBoundingClientRect();
    const from = origin?.isConnected ? origin.getBoundingClientRect() : { left: box.left + box.width / 2, top: box.top, width: 0, height: 0 };
    const dx = from.left + from.width / 2 - (box.left + box.width / 2);
    const dy = from.top + from.height / 2 - (box.top + box.height / 2);
    return [
      { transform: `translate(${dx}px, ${dy}px) scale(0.08)`, opacity: 0, borderRadius: "40px" },
      { transform: "translate(0, 0) scale(1)", opacity: 1, borderRadius: "18px" },
    ];
  };
  useLayoutEffect(() => {
    const frames = morphFrames();
    backdropRef.current?.animate?.([{ opacity: 0 }, { opacity: 1 }], { duration: frames ? 320 : 150, easing: "ease-out" });
    if (frames) cardRef.current.animate(frames, { duration: 460, easing: "cubic-bezier(.2, .9, .25, 1.05)" });
    // Faqat ochilishda.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const animateOut = (after) => {
    if (closingRef.current) return;
    closingRef.current = true;
    let finished = false;
    const finish = () => { if (finished) return; finished = true; after(); };
    const frames = morphFrames();
    if (!frames) { finish(); return; }
    const animation = cardRef.current.animate([...frames].reverse(), { duration: 360, easing: "cubic-bezier(.55, 0, .75, .2)", fill: "forwards" });
    backdropRef.current?.animate?.([{ opacity: 1 }, { opacity: 0 }], { duration: 360, easing: "ease-in", fill: "forwards" });
    animation.onfinish = finish;
    animation.oncancel = finish;
    window.setTimeout(finish, 510);
  };
  const onClose = () => animateOut(closeNow);
  const onConfirm = (value) => animateOut(() => confirmNow(value));

  const [mode, setMode] = useState(() => getCurrencyRateMode());
  const [cbu, setCbu] = useState(() => {
    const meta = getCentralBankRateMeta();
    const globalRate = Number(getStoredUsdRate()) || 0;
    return meta?.source === "cbu.uz" && globalRate ? { usdRate: globalRate, date: meta.date, diff: meta.diff } : null;
  });
  const [draft, setDraft] = useState(() => (initialRate ? String(initialRate) : ""));
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const loadCbu = async () => {
    setLoading(true);
    setError("");
    try {
      setCbu(await fetchCentralBankUsdRate());
    } catch (cause) {
      setError(cause?.message || "Kursni olib bo'lmadi");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (mode === "cbu" && !cbu) loadCbu();
    // Faqat rejim almashganda yuklanadi.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode]);

  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    const onKey = (event) => { if (event.key === "Escape") closeRef.current(); };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  const manualRate = Number(String(draft).replace(/\s/g, "").replace(/,/g, "."));
  const manualValid = Number.isFinite(manualRate) && manualRate > 0;

  return createPortal(
    <div ref={backdropRef} data-motion="manual" className="crm-content-modal currency-rate-modal local-usd-rate-modal" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <section ref={cardRef} role="dialog" aria-modal="true" aria-labelledby="local-usd-rate-title" className="currency-rate-card" style={{ width: "min(100%, 420px)", padding: 24, borderRadius: 18, background: "var(--surface)", border: "1px solid var(--border)", boxShadow: "var(--shadow-lg)" }}>
        <div className="flex items-start justify-between gap-3 mb-4">
          <div>
            <h2 id="local-usd-rate-title" className="font-display font-bold text-lg">{tx("Dollar kursi")}</h2>
            <p className="text-xs mt-1 text-muted-color">{tx(description)}</p>
          </div>
          <button type="button" onClick={onClose} aria-label={tx("Yopish")}><X size={18} /></button>
        </div>
        <div className="grid grid-cols-2 gap-2 mb-4">
          <button type="button" className={mode === "cbu" ? "btn-primary justify-center text-xs" : "btn-ghost justify-center text-xs"} aria-pressed={mode === "cbu"} onClick={() => setMode("cbu")}>{tx("Avtomatik (Markaziy bank)")}</button>
          <button type="button" className={mode === "manual" ? "btn-primary justify-center text-xs" : "btn-ghost justify-center text-xs"} aria-pressed={mode === "manual"} onClick={() => setMode("manual")}>{tx("Qo'lda kiritish")}</button>
        </div>
        {mode === "cbu" ? <>
          <div className="rounded-xl p-4" style={{ background: "var(--surface-2)", border: "1px solid var(--border)" }}>
            <div className="text-sm font-semibold text-muted-color">{tx("1 USD")}</div>
            <div className="mt-1 font-display font-bold text-2xl" style={{ color: "var(--brand)" }}>{cbu?.usdRate ? `${cbu.usdRate.toLocaleString("en-US", { maximumFractionDigits: 2 })} UZS` : tx(loading ? "Kurs yuklanmoqda..." : "Kurs hali olinmadi")}</div>
            <div className="mt-2 text-xs text-muted-color">{tx("Kurs sanasi")}: {cbu?.date || "—"}</div>
            {Number.isFinite(Number(cbu?.diff)) && cbu?.diff !== null && <div className="mt-1 text-xs text-muted-color">{tx("Kunlik o'zgarish")}: {Number(cbu.diff) > 0 ? "+" : ""}{Number(cbu.diff).toLocaleString("en-US", { maximumFractionDigits: 2 })} UZS</div>}
          </div>
          <div className="flex items-center justify-between gap-3 mt-3 text-xs text-muted-color">
            <span>{tx("Manba")}: cbu.uz</span>
            <button type="button" className="btn-ghost" onClick={loadCbu} disabled={loading}>{loading ? tx("Yangilanmoqda...") : tx("Yangilash")}</button>
          </div>
          {error && <p role="status" className="mt-3 text-xs" style={{ color: "var(--danger, #ef4444)" }}>{tx("Kursni olish imkoni bo'lmadi. Internetni tekshirib, qayta yangilang.")}<span className="block mt-1 opacity-80">{error}</span></p>}
        </> : <>
          <label className="block text-sm font-semibold">{tx("1 USD = UZS")}
            <input className="input-base mt-1.5" type="text" inputMode="decimal" value={draft} onChange={(event) => setDraft(event.target.value.replace(/[^\d.,\s]/g, ""))} onKeyDown={(event) => { if (event.key === "Enter" && manualValid) onConfirm({ rate: manualRate, source: "manual" }); }} placeholder="Masalan: 12 500" autoFocus />
          </label>
          <p className="mt-2 text-xs text-muted-color">{tx("Kurs sotuv tarixida shu tovar bilan birga saqlanadi.")}</p>
        </>}
        <div className="flex justify-end gap-2 mt-5">
          <button type="button" className="btn-ghost" onClick={onClose}>{tx("Bekor qilish")}</button>
          {mode === "manual"
            ? <button type="button" className="btn-primary" onClick={() => onConfirm({ rate: manualRate, source: "manual" })} disabled={!manualValid}>{tx("Kursni saqlash va USD tanlash")}</button>
            : <button type="button" className="btn-primary" onClick={() => onConfirm({ rate: cbu.usdRate, source: "cbu" })} disabled={!cbu?.usdRate}>{tx("USD tanlash")}</button>}
        </div>
      </section>
    </div>,
    document.getElementById("main-modal-root") || document.body,
  );
}
