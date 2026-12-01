import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Box, Droplet, Layers, Minus, Package, Plus, ShoppingCart, Warehouse, X } from "lucide-react";
import { useLanguage } from "../context/LanguageContext";
import { translateText as tx } from "../locales/translateText";
import { getCurrencySettings } from "../data/currency";
import { getTextLanguage } from "../locales/languageState";
import LocalUsdRateDialog from "./LocalUsdRateDialog";
import "./ProductQuickAddModal.css";
import { getData } from "../supabase/db";

const readList = (key) => {
  try {
    const value = getData(key, []);
    return Array.isArray(value) ? value : [];
  } catch {
    return [];
  }
};

const toTime = (value) => {
  const time = new Date(value || "").getTime();
  return Number.isFinite(time) ? time : 0;
};

// Oynaning o'z valyutasi: asosiy (topbar) valyutaga tegmaydi. Narxlar bazada doim so'mda saqlanadi.
const createMoney = (code, rate) => {
  const usd = code === "USD" && rate > 0;
  const toDisplay = (base) => (usd ? (Number(base) || 0) / rate : Number(base) || 0);
  const plain = (base) => toDisplay(base).toLocaleString("en-US", usd ? { maximumFractionDigits: 2 } : { maximumFractionDigits: 0 });
  const label = () => (usd ? "USD" : getTextLanguage() === "ru" ? "сум" : "so'm");
  return {
    code: usd ? "USD" : "UZS",
    plain,
    label,
    fmt: (base) => `${toDisplay(base).toLocaleString("en-US", usd ? { minimumFractionDigits: 2, maximumFractionDigits: 2 } : { maximumFractionDigits: 0 })} ${label()}`,
    toBase: (text) => {
      const amount = Number(String(text ?? "").replace(/,/g, "")) || 0;
      return Math.round(usd ? amount * rate : amount);
    },
  };
};

// "1234567.5" → "1,234,567.5": butun qismi vergul bilan guruhlanadi, kasr qismi o'zgarmaydi.
const groupDigits = (text) => {
  const raw = String(text);
  const sign = raw.startsWith("-") ? "-" : "";
  const [whole, ...rest] = raw.replace(/-/g, "").split(".");
  const grouped = whole.replace(/^0+(?=\d)/, "").replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return sign + (rest.length ? `${grouped}.${rest.join("")}` : grouped);
};

// Foiz maydoni: yozayotganda matn saqlanadi, chiqqanda 2 xonali kasrga keltiriladi.
function PercentField({ id, value, onChange, readOnly = false, invalid = false, ariaLabel, allowNegative = false, className = "" }) {
  const [draft, setDraft] = useState(null);
  const shown = draft ?? (Number.isFinite(value) ? value.toFixed(2) : "");
  return (
    <div className={`pq-field${readOnly ? " is-readonly" : ""}${invalid ? " is-invalid" : ""}${className ? ` ${className}` : ""}`}>
      <input
        id={id}
        type="text"
        inputMode="decimal"
        value={shown}
        readOnly={readOnly}
        tabIndex={readOnly ? -1 : undefined}
        aria-label={ariaLabel}
        placeholder={readOnly ? "—" : "0"}
        onFocus={(event) => { if (!readOnly) { setDraft(shown); event.target.select(); } }}
        onChange={(event) => {
          const raw = event.target.value.replace(",", ".");
          const sign = allowNegative && raw.trim().startsWith("-") ? "-" : "";
          const text = sign + raw.replace(/[^\d.]/g, "");
          setDraft(text);
          if (/\d/.test(text) && Number.isFinite(Number(text))) onChange?.(Number(text));
        }}
        onBlur={() => setDraft(null)}
      />
      <span>%</span>
    </div>
  );
}

// Pul maydoni: yozayotganda matn o'zgarmaydi (USD kasr qismi yo'qolmaydi), chiqqanda tanlangan valyutada formatlanadi.
function MoneyField({ id, value, onChange, money, readOnly = false, invalid = false, ariaLabel, className = "", allowNegative = false }) {
  const [draft, setDraft] = useState(null);
  const shown = draft ?? (value === "" || value === null || value === undefined ? "" : money.plain(value));
  return (
    <div className={`pq-field${readOnly ? " is-readonly" : ""}${invalid ? " is-invalid" : ""}${className ? ` ${className}` : ""}`}>
      <input
        id={id}
        type="text"
        inputMode="decimal"
        value={shown}
        readOnly={readOnly}
        tabIndex={readOnly ? -1 : undefined}
        aria-label={ariaLabel}
        onFocus={(event) => { if (!readOnly) { setDraft(shown); event.target.select(); } }}
        onChange={(event) => {
          const input = event.target;
          const caret = input.selectionStart ?? input.value.length;
          // Kursorgacha nechta raqam/nuqta bor — formatlangandan keyin kursor shu joyda qolsin.
          const keptBeforeCaret = input.value.slice(0, caret).replace(/[^\d.-]/g, "").length;
          // Minus faqat boshida va ruxsat berilgan maydonda — tan narxidan past narx yozish uchun.
          const sign = allowNegative && input.value.trim().startsWith("-") ? "-" : "";
          const text = sign + input.value.replace(/[^\d.,]/g, "").replace(/,/g, "");
          const formatted = groupDigits(text);
          setDraft(formatted);
          if (text !== "-") onChange?.(text === "" ? "" : money.toBase(text));
          requestAnimationFrame(() => {
            if (document.activeElement !== input) return;
            let seen = 0;
            let position = 0;
            while (position < formatted.length && seen < keptBeforeCaret) {
              if (/[\d.-]/.test(formatted[position])) seen += 1;
              position += 1;
            }
            input.setSelectionRange(position, position);
          });
        }}
        onBlur={() => setDraft(null)}
      />
      <span>{money.label()}</span>
    </div>
  );
}

function Stepper({ id, value, onChange, min, max, disabled, inputRef, label }) {
  const number = Number(value) || 0;
  return (
    <div className="pq-stepper">
      <button type="button" aria-label={`${tx("Kamaytirish")}: ${label}`} disabled={disabled || number <= min} onClick={() => onChange(number - 1)}><Minus size={16} /></button>
      <input ref={inputRef} id={id} type="text" inputMode="numeric" pattern="[0-9]*" value={value} disabled={disabled} aria-label={label} onChange={(event) => onChange(event.target.value)} onBlur={() => { if (value === "") onChange(min); }} />
      <button type="button" aria-label={`${tx("Ko'paytirish")}: ${label}`} disabled={disabled || number >= max} onClick={() => onChange(number + 1)}><Plus size={16} /></button>
    </div>
  );
}

export default function ProductQuickAddModal({ product, suppliers, quantity, onQuantityChange, onAdd, defectRows = [], initialDefectId = null, onClose, allowBeyondStock = false }) {
  useLanguage();
  const quantityRef = useRef(null);
  const submitRef = useRef(null);
  // Oynaning o'z valyutasi va kursi: boshlang'ich kurs asosiy kursdan olinadi, lekin bu yerda o'zgartirilsa asosiy kurs o'zgarmaydi.
  const [view, setView] = useState(() => ({ code: "UZS", rate: Number(getCurrencySettings().usdRate) || 0, source: "global" }));
  const [rateDialogOpen, setRateDialogOpen] = useState(false);
  const usdEnabled = getCurrencySettings().enabled.includes("USD");
  const rate = Number(view.rate) || 0;
  const money = createMoney(view.code, rate);
  const isDefectProduct = Boolean(product.defectId);
  const allowZeroQuantity = Boolean(initialDefectId);
  const stock = Math.max(0, Math.floor(Number(product.defectLotQuantity ?? product.stock) || 0));
  const basePrice = Number(isDefectProduct ? product.defectPrice ?? product.price : product.price) || 0;
  const unitCost = Number(isDefectProduct ? product.defectCost ?? product.defectUnitPrice ?? product.cost : product.cost) || 0;
  // Sotuvda qoldiqdan ko'p sotish mumkin (yetmagani qo'shnidan olinadi — "Qarzdagi tovar").
  const maxQuantity = allowBeyondStock ? Infinity : stock;
  const canSell = allowBeyondStock || stock > 0;
  const mainQuantity = Math.max(0, Math.floor(Number(quantity) || 0));
  const borrowQuantity = allowBeyondStock ? Math.max(0, mainQuantity - stock) : 0;

  const visibleDefectOptions = Array.isArray(defectRows)
    ? defectRows.filter((row) => !String(row.defectStatus || "").trim().toLocaleLowerCase("uz-UZ").startsWith("qisman ishlaydi"))
    : [];
  const defectStock = visibleDefectOptions.reduce((sum, row) => sum + Math.max(0, Math.floor(Number(row.defectLotQuantity) || 0)), 0);
  const weighted = (field) => defectStock
    ? Math.round(visibleDefectOptions.reduce((sum, row) => sum + Math.max(0, Math.floor(Number(row.defectLotQuantity) || 0)) * (Number(row[field]) || 0), 0) / defectStock)
    : 0;
  const defectBasePrice = weighted("defectPrice");
  const defectUnitCost = weighted("defectCost");

  const [salePrice, setSalePrice] = useState(basePrice);
  const [defectSalePrice, setDefectSalePrice] = useState(defectBasePrice);
  const [defectQuantityText, setDefectQuantityText] = useState("0");

  const receipts = readList("crm_supplier_receipts")
    .map((receipt) => ({
      ...receipt,
      line: (Array.isArray(receipt.products) ? receipt.products : Array.isArray(receipt.productDetails) ? receipt.productDetails : [])
        .find((item) => String(item.id ?? item.productId) === String(product.id)),
    }))
    .filter((receipt) => receipt.line)
    .sort((a, b) => toTime(b.date) - toTime(a.date));
  const latestReceipt = receipts[0];
  const supplierId = product.supplierId ?? latestReceipt?.supplierId;
  const supplier = (suppliers || []).find((item) => String(item.id) === String(supplierId));
  const supplierName = product.supplierName || latestReceipt?.supplier || supplier?.name || "";

  useEffect(() => {
    quantityRef.current?.focus();
    // Ustida "Dollar kursi" oynasi ochiq bo'lsa, Escape faqat o'sha oynani yopadi.
    const closeOnEscape = (event) => {
      if (document.querySelector(".currency-rate-modal")) return;
      if (event.key === "Escape") { onClose(); return; }
      // Enter — "Savatga qo'shish" bilan bir xil (tugma, likvidlik maydoni va IME yozuvidan tashqari).
      if (event.key === "Enter" && !event.isComposing && !event.defaultPrevented) {
        const target = event.target;
        if (target?.closest?.("button, a, select, textarea")) return;
        event.preventDefault();
        submitRef.current?.();
      }
    };
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [onClose]);

  const setQuantity = (value) => {
    if (value === "") return onQuantityChange("");
    const number = Number(String(value).replace(/\D/g, ""));
    if (!Number.isFinite(number)) return;
    onQuantityChange(String(Math.max(0, Math.min(maxQuantity, Math.floor(number)))));
  };
  const setDefectQuantity = (value) => {
    if (value === "") return setDefectQuantityText("");
    const number = Math.floor(Number(String(value).replace(/\D/g, "")) || 0);
    setDefectQuantityText(String(Math.max(0, Math.min(defectStock, number))));
  };

  const selectedDefectQuantity = defectQuantityText === "" ? 0 : Math.max(0, Math.min(defectStock, Math.floor(Number(defectQuantityText) || 0)));
  const salePriceValue = salePrice === "" ? 0 : Number(salePrice) || 0;
  const defectSalePriceValue = defectSalePrice === "" ? 0 : Number(defectSalePrice) || 0;

  // Savatga va sotuv tarixiga shu oynada tanlangan valyuta va kurs yoziladi (asosiy kurs emas).
  const rateInfo = rate > 0 ? { usdRate: rate, priceCurrency: view.code === "USD" ? "USD" : "UZS", rateSource: view.source } : {};
  // Braklar eng oxirgi partiyadan boshlab taqsimlanadi; har biriga oynada tanlangan narx qo'yiladi.
  let unallocated = selectedDefectQuantity;
  const selectedDefectLines = visibleDefectOptions.slice().reverse().flatMap((row) => {
    if (unallocated <= 0) return [];
    const rowQty = Math.min(Math.max(0, Math.floor(Number(row.defectLotQuantity) || 0)), unallocated);
    unallocated -= rowQty;
    return rowQty > 0 ? [{ product: row, quantity: rowQty, price: defectSalePriceValue, ...rateInfo }] : [];
  });

  const mainSaleTotal = mainQuantity * salePriceValue;
  const defectCostTotal = selectedDefectQuantity * defectUnitCost;
  const defectSaleTotal = selectedDefectQuantity * defectSalePriceValue;
  const grandTotal = mainSaleTotal + defectSaleTotal;
  // Foyda: tanlangan yaroqli va braklar bo'yicha sotuv summasi − tan narxi; foiz sotuv summasiga nisbatan (marja).
  const unitProfit = salePriceValue - unitCost;
  // Miqdor hali kiritilmagan bo'lsa (0 / bo'sh), hisob-kitob 1 dona bo'yicha ko'rsatiladi — ustama va foiz darhol ishlaydi.
  const calcQuantity = mainQuantity > 0 ? mainQuantity : selectedDefectQuantity > 0 ? 0 : 1;
  const calcSaleTotal = calcQuantity * salePriceValue + defectSaleTotal;
  const totalCost = calcQuantity * unitCost + defectCostTotal;
  const saleProfit = calcSaleTotal - totalCost;
  const saleMargin = calcSaleTotal > 0 ? (saleProfit / calcSaleTotal) * 100 : 0;
  // Yaroqli tovar narxi tan narxidan past yoki umumiy foyda manfiy — ustama va foiz maydonlari qizil bo'ladi.
  const belowCost = unitProfit < 0 || saleProfit < 0;
  const totalCount = mainQuantity + selectedDefectQuantity;
  // Foiz kiritilsa, yaroqli tovar sotuv narxi shunday qo'yiladiki, umumiy foyda sotuv summasining shu foizi bo'lsin:
  // (S·n + brakSotuv − tanNarx) / (S·n + brakSotuv) = m  ⇒  S = (tanNarx / (1 − m) − brakSotuv) / n
  const applyMargin = (percent) => {
    const share = Number(percent) / 100;
    if (!(calcQuantity > 0) || !Number.isFinite(share) || share >= 1) return;
    const nextPrice = (totalCost / (1 - share) - defectSaleTotal) / calcQuantity;
    setSalePrice(Math.max(0, Math.round(nextPrice)));
  };


  // USD tanlanganda yoki kurs bosilganda "Dollar kursi" oynasi shu oyna ustida, markazda ochiladi.
  const openUsdRate = () => setRateDialogOpen(true);
  const changeCurrency = (code) => {
    if (code === "USD") { openUsdRate(); return; }
    setView((current) => ({ ...current, code: "UZS" }));
  };
  const confirmUsdRate = ({ rate: nextRate, source }) => {
    setView({ code: "USD", rate: nextRate, source });
    setRateDialogOpen(false);
  };

  const unit = tx(product.measurementUnit || (product.measurementType === "weight" ? "kg" : "dona"));
  const mainLabel = tx(isDefectProduct ? "Brak qo'shish" : "Tovar qo'shish");
  const defectBelowCost = defectSalePriceValue > 0 && defectUnitCost > 0 && defectSalePriceValue < defectUnitCost;
  const mainReady = mainQuantity > 0 && canSell && salePriceValue > 0;
  const defectReady = selectedDefectLines.length > 0 && defectSalePriceValue > 0;
  // Narx kiritilmagan qator bo'lsa savatga qo'shilmaydi (0 so'mlik sotuv bo'lib qolmasin).
  const submitAdd = () => { if (canAdd) onAdd(canSell ? mainQuantity : 0, selectedDefectLines, { price: salePriceValue, ...rateInfo }); };
  const canAdd = (mainReady || defectReady) && !(mainQuantity > 0 && canSell && salePriceValue <= 0) && !(selectedDefectQuantity > 0 && defectSalePriceValue <= 0);
  submitRef.current = submitAdd;

  return createPortal(
    <div className="crm-content-modal product-quick-backdrop" onClick={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <section className="product-quick-modal pq-modal" role="dialog" aria-modal="true" aria-labelledby="product-quick-title">
        <header className="pq-header">
          <div className="pq-icon" aria-hidden="true"><Droplet size={30} strokeWidth={1.8} /></div>
          <div className="pq-title">
            <h2 id="product-quick-title">{product.name}</h2>
            <span>{tx(isDefectProduct ? "Brak mahsulot · hisob-kitob tafsilotlari" : "Ma'lumotlar va hisob-kitob tafsilotlari")}</span>
          </div>
          <div className="pq-currency" role="group" aria-label={tx("Valyuta")}>
            {["UZS", "USD"].filter((code) => code === "UZS" || usdEnabled).map((code) => (
              <button key={code} type="button" className={money.code === code ? "is-active" : ""} aria-pressed={money.code === code} title={code === "USD" ? tx("Dollar kursini sozlash") : undefined} onClick={() => changeCurrency(code)}>{code}</button>
            ))}
            {usdEnabled && <button type="button" className="pq-rate" onClick={openUsdRate} title={tx("Dollar kursini sozlash")} aria-label={tx("Dollar kursini sozlash")}>{rate > 0 ? `1$ = ${rate.toLocaleString("ru-RU")}` : "1$"}</button>}
          </div>
          <button type="button" className="pq-close" onClick={onClose} aria-label={tx("Oynani yopish")}><X size={20} /></button>
        </header>

        <div className="pq-body">
          <div className="pq-info">
            {/* Ombordagi qoldiq: yaroqli soni katta, braklar soni ostida kichikroq. */}
            <div className="pq-info-card"><span className="pq-info-icon"><Warehouse size={22} /></span><div><small>{tx("Omborda bor")}</small><strong>{stock.toLocaleString()} {tx("ta")} {tx(isDefectProduct ? "brak" : "yaroqli")}</strong>{!isDefectProduct && <em className="pq-info-sub">{tx("Brak")}: {defectStock.toLocaleString()} {tx("ta")}</em>}</div></div>
            {/* Tovarning bir birlik olingan (tan) narxi. */}
            <div className="pq-info-card"><span className="pq-info-icon"><Box size={22} /></span><div><small>{tx("Olingan narxi")}</small><strong>{unitCost > 0 ? money.fmt(unitCost) : "—"}</strong></div></div>
            <div className="pq-info-card"><span className="pq-info-icon"><Package size={22} /></span><div><small>{tx("Sotiladigan narxi")}</small><strong>{money.fmt(basePrice)}</strong></div></div>
            {/* Tanlangan yaroqli va brak miqdorlarining jami tan narxi (olingan narx). */}
            <div className="pq-info-card"><span className="pq-info-icon"><Layers size={22} /></span><div><small>{tx("Umumiy tan narxi")}</small><strong>{money.fmt(totalCost)}</strong></div></div>
          </div>
          {(product.brand || supplierName || product.sku || product.category || isDefectProduct) && (
            <p className="pq-meta">
              {(product.category || isDefectProduct) && <span>{tx(isDefectProduct ? "Brak holati" : "Kategoriya")}: <b>{tx(isDefectProduct ? product.defectStatus || "Brak" : product.category)}</b></span>}
              {product.sku && <span>{tx("Artikul")}: <b>{product.sku}</b></span>}
              {product.brand && <span>{tx("Brend")}: <b>{product.brand}</b></span>}
              {supplierName && <span>{tx("Ta'minotchi")}: <b>{supplierName}</b></span>}
            </p>
          )}

          <div className="pq-grid">
            <div className="pq-cell">
              <label htmlFor="pq-markup">{tx("Ustiga qo'yilgan narx")}</label>
              {/* Bir donaga tan narxi ustiga qancha qo'yilgan; o'zgartirilsa sotuv narxi = tan narxi + shu summa. */}
              <MoneyField money={money} id="pq-markup" allowNegative className={belowCost ? "is-loss" : ""} value={unitProfit} invalid={belowCost} onChange={(value) => setSalePrice(value === "" ? (unitCost > 0 ? unitCost : "") : Math.max(0, unitCost + Number(value)))} ariaLabel={tx("Ustiga qo'yilgan narx")} />
              {unitCost <= 0 ? <small>{tx("Tan narxi kiritilmagan")}</small> : unitProfit < 0 ? <small className="is-danger">{tx("Tan narxidan past")}</small> : null}
            </div>
            {/* Shu sotuvdan daromad: tan narxisiz, sotuv narxining necha foizi foyda. */}
            <div className="pq-cell">
              <label htmlFor="pq-margin">{tx("Umumiy daromad (%)")}</label>
              <PercentField id="pq-margin" allowNegative className={belowCost ? "is-loss" : ""} value={calcSaleTotal > 0 ? saleMargin : NaN} readOnly={calcQuantity <= 0} invalid={belowCost} onChange={applyMargin} ariaLabel={tx("Umumiy daromad (%)")} />
              <small>{tx("Sotuv narxidan foyda ulushi")}</small>
            </div>
            <div className="pq-cell">
              <label htmlFor="pq-profit">{tx("Sof foyda")}</label>
              <MoneyField money={money} id="pq-profit" value={saleProfit} readOnly invalid={saleProfit < 0} ariaLabel={tx("Sof foyda")} />
              <small>{money.fmt(calcSaleTotal)} − {money.fmt(totalCost)}</small>
            </div>
            <div className="pq-cell pq-cell-spacer" aria-hidden="true" />
            <div className="pq-cell pq-cell-spacer" aria-hidden="true" />

            {!isDefectProduct && defectStock > 0 && <>
              <div className="pq-cell">
                <label htmlFor="pq-defect-qty">{tx("Brak qo'shish")}</label>
                <Stepper id="pq-defect-qty" value={defectQuantityText} onChange={setDefectQuantity} min={0} max={defectStock} label={tx("Brak qo'shish")} />
                <small>{tx("Omborda bor")} {defectStock.toLocaleString()} {tx("ta")}</small>
              </div>
              <div className="pq-cell">
                <label htmlFor="pq-defect-cost">{tx("Tan narxi")}</label>
                <MoneyField money={money} id="pq-defect-cost" className="is-warm" value={defectUnitCost} readOnly ariaLabel={tx("Brak tan narxi")} />
              </div>
              <div className="pq-cell">
                <label htmlFor="pq-defect-cost-total">{tx("Brak umumiy narxi")}</label>
                <MoneyField money={money} id="pq-defect-cost-total" value={defectCostTotal} readOnly ariaLabel={tx("Brak umumiy narxi")} />
                <small>{selectedDefectQuantity} {tx("ta")} × {money.fmt(defectUnitCost)}</small>
              </div>
              <div className="pq-cell">
                <label htmlFor="pq-defect-price">{tx("Sotuv narxi")}</label>
                <MoneyField money={money} id="pq-defect-price" value={defectSalePrice} onChange={setDefectSalePrice} invalid={defectBelowCost} ariaLabel={tx("Brak sotuv narxi")} />
                {defectBelowCost && <small className="is-danger">{tx("Tan narxidan past")}</small>}
              </div>
              <div className="pq-cell">
                <label htmlFor="pq-defect-total">{tx("Umumiy narxi")}</label>
                <MoneyField money={money} id="pq-defect-total" value={defectSaleTotal} readOnly ariaLabel={tx("Brak umumiy sotuv narxi")} />
                <small>{selectedDefectQuantity} {tx("ta")} × {money.fmt(defectSalePriceValue)}</small>
              </div>
            </>}
          </div>

          <div className="pq-summary">
            <div><small>{tx("Jami")}</small><strong>{totalCount.toLocaleString()} {tx("ta")}</strong></div>
            <div><small>{tx(isDefectProduct ? "Brak" : "Yaroqli")}</small><strong>{mainQuantity.toLocaleString()} {tx("ta")} <em>{money.fmt(mainSaleTotal)}</em></strong></div>
            <div><small>{tx("Brak")}</small><strong>{(isDefectProduct ? 0 : selectedDefectQuantity).toLocaleString()} {tx("ta")} <em>{money.fmt(isDefectProduct ? 0 : defectSaleTotal)}</em></strong></div>
            <div><small>{tx("Umumiy summa")}</small><strong className="is-total">{money.fmt(grandTotal)}</strong></div>
          </div>
        </div>

        <footer className="pq-footer">
          <button type="button" className="pq-cancel" onClick={onClose}>{tx("Bekor qilish")}</button>
          {/* Yuqoridagi miqdorlarning nusxasi: savatga qo'shish tugmasi yonida ham boshqarish qulay bo'lsin (qiymat bitta, ikkalasi sinxron). */}
          <div className="pq-footer-qty">
            <div className="pq-footer-qty-item">
              <span>{mainLabel}</span>
              <Stepper id="pq-main-qty-footer" inputRef={quantityRef} value={quantity} onChange={setQuantity} min={allowZeroQuantity || defectStock > 0 ? 0 : 1} max={maxQuantity} disabled={!canSell} label={`${mainLabel} (${tx("pastki")})`} />
              {/* Tanlangan miqdordan keyin omborda qoladigan son; yetmagani qarzga (qo'shnidan) olinadi. */}
              <small>{tx("Omborda qoldi")}: {Math.max(0, stock - mainQuantity).toLocaleString()} {tx("ta")}</small>
              {borrowQuantity > 0 && <small className="is-warning">{tx("Qarzga olib turildi")}: {borrowQuantity.toLocaleString()} {unit}</small>}
            </div>
            {!isDefectProduct && defectStock > 0 && (
              <div className="pq-footer-qty-item is-defect">
                <span>{tx("Brak qo'shish")}</span>
                <Stepper id="pq-defect-qty-footer" value={defectQuantityText} onChange={setDefectQuantity} min={0} max={defectStock} label={`${tx("Brak qo'shish")} (${tx("pastki")})`} />
                <small>{tx("Omborda qoldi")}: {Math.max(0, defectStock - selectedDefectQuantity).toLocaleString()} {tx("ta")}</small>
              </div>
            )}
          </div>
          <button type="button" className="pq-add" disabled={!canAdd} onClick={submitAdd}><ShoppingCart size={18} />{tx("Savatga qo'shish")}</button>
        </footer>
      </section>
      {rateDialogOpen && <LocalUsdRateDialog initialRate={rate} onConfirm={confirmUsdRate} onClose={() => setRateDialogOpen(false)} />}
    </div>,
    document.getElementById("main-modal-root") || document.body,
  );
}
