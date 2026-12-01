import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Box, ChevronRight, Droplet, Layers, Minus, Package, Plus, ShoppingCart, X } from "lucide-react";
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

const usdText = (base, rate) => (rate > 0 ? (Number(base || 0) / rate).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : "—");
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

// Pul maydoni: yozayotganda matn o'zgarmaydi (USD kasr qismi yo'qolmaydi), chiqqanda tanlangan valyutada formatlanadi.
function MoneyField({ id, value, onChange, money, readOnly = false, invalid = false, ariaLabel }) {
  const [draft, setDraft] = useState(null);
  const shown = draft ?? (value === "" || value === null || value === undefined ? "" : money.plain(value));
  return (
    <div className={`pq-field${readOnly ? " is-readonly" : ""}${invalid ? " is-invalid" : ""}`}>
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
          const text = event.target.value.replace(/[^\d.,]/g, "").replace(/,/g, "");
          setDraft(text);
          onChange?.(text === "" ? "" : money.toBase(text));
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
  const [liquidityDraft, setLiquidityDraft] = useState(null);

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
    const closeOnEscape = (event) => { if (event.key === "Escape" && !document.querySelector(".currency-rate-modal")) onClose(); };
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

  const mainCostTotal = mainQuantity * unitCost;
  const mainSaleTotal = mainQuantity * salePriceValue;
  const defectCostTotal = selectedDefectQuantity * defectUnitCost;
  const defectSaleTotal = selectedDefectQuantity * defectSalePriceValue;
  const grandTotal = mainSaleTotal + defectSaleTotal;
  const totalCount = mainQuantity + selectedDefectQuantity;

  const liquidity = unitCost > 0 ? ((salePriceValue - unitCost) / unitCost) * 100 : 0;
  const liquidityShown = liquidityDraft ?? (unitCost > 0 ? liquidity.toFixed(2) : "");
  const applyLiquidity = () => {
    const percent = Number(String(liquidityDraft ?? liquidityShown).replace(",", "."));
    if (!Number.isFinite(percent) || unitCost <= 0) return;
    setSalePrice(Math.max(0, Math.round(unitCost * (1 + percent / 100))));
    setLiquidityDraft(null);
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
  const canAdd = (mainReady || defectReady) && !(mainQuantity > 0 && canSell && salePriceValue <= 0) && !(selectedDefectQuantity > 0 && defectSalePriceValue <= 0);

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
            {/* Tovarning bir birlik olingan (tan) narxi. */}
            <div className="pq-info-card"><span className="pq-info-icon"><Box size={22} /></span><div><small>{tx("Olingan narxi")}</small><strong>{unitCost > 0 ? money.fmt(unitCost) : "—"}</strong></div></div>
            <div className="pq-info-card"><span className="pq-info-icon"><Package size={22} /></span><div><small>{tx("Sotiladigan narxi")}</small><strong>{money.fmt(basePrice)}</strong></div></div>
            {/* Tanlangan yaroqli va brak miqdorlarining jami tan narxi (olingan narx). */}
            <div className="pq-info-card"><span className="pq-info-icon"><Layers size={22} /></span><div><small>{tx("Umumiy tan narxi")}</small><strong>{money.fmt(mainCostTotal + defectCostTotal)}</strong></div></div>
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
              <label htmlFor="pq-liquidity">{tx("Likvidlik (%)")}</label>
              <div className="pq-liquidity">
                <div className={`pq-field${unitCost <= 0 ? " is-readonly" : ""}`}>
                  <input id="pq-liquidity" type="text" inputMode="decimal" value={liquidityShown} readOnly={unitCost <= 0} placeholder="0" onChange={(event) => setLiquidityDraft(event.target.value.replace(/[^\d.,-]/g, ""))} onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); applyLiquidity(); } }} onBlur={() => { if (liquidityDraft === "") setLiquidityDraft(null); }} />
                </div>
                <button type="button" className="pq-apply" onClick={applyLiquidity} disabled={unitCost <= 0 || liquidityDraft === null} aria-label={tx("Foizni narxga qo'llash")} title={tx("Foizni narxga qo'llash")}><ChevronRight size={18} /></button>
              </div>
              {unitCost <= 0 && <small>{tx("Tan narxi kiritilmagan")}</small>}
            </div>
            <div className="pq-cell">
              <label htmlFor="pq-liquidity-usd">{tx("Likvidlik narxi, v. da")}</label>
              <div className="pq-field is-readonly"><input id="pq-liquidity-usd" type="text" readOnly tabIndex={-1} value={usdText(salePriceValue, rate)} /><span>$</span></div>
              <small className="is-note">{tx("Tex. likvidlik narxi")}: {usdText(basePrice, rate)}</small>
            </div>
            <div className="pq-cell">
              <label htmlFor="pq-total-usd">{tx("Umumiy narx, $")}</label>
              <div className="pq-field is-readonly"><input id="pq-total-usd" type="text" readOnly tabIndex={-1} value={usdText(mainCostTotal, rate)} /><span>$</span></div>
              <small>{mainQuantity} {tx("ta")} × {usdText(unitCost, rate)} $</small>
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
                <MoneyField money={money} id="pq-defect-cost" value={defectUnitCost} readOnly ariaLabel={tx("Brak tan narxi")} />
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
              {borrowQuantity > 0 ? <small className="is-warning">{tx("Qarzdagi tovar")}: {borrowQuantity.toLocaleString()} {unit}</small> : <small>{stock ? `${tx("Omborda bor")} ${stock.toLocaleString()} ${tx("ta")}` : tx("Omborda qolmagan")}</small>}
            </div>
            {!isDefectProduct && defectStock > 0 && (
              <div className="pq-footer-qty-item is-defect">
                <span>{tx("Brak qo'shish")}</span>
                <Stepper id="pq-defect-qty-footer" value={defectQuantityText} onChange={setDefectQuantity} min={0} max={defectStock} label={`${tx("Brak qo'shish")} (${tx("pastki")})`} />
              </div>
            )}
          </div>
          <button type="button" className="pq-add" disabled={!canAdd} onClick={() => onAdd(canSell ? mainQuantity : 0, selectedDefectLines, { price: salePriceValue, ...rateInfo })}><ShoppingCart size={18} />{tx("Savatga qo'shish")}</button>
        </footer>
      </section>
      {rateDialogOpen && <LocalUsdRateDialog initialRate={rate} onConfirm={confirmUsdRate} onClose={() => setRateDialogOpen(false)} />}
    </div>,
    document.getElementById("main-modal-root") || document.body,
  );
}
