import { smartFilter } from "../data/smartSearch";
// Ta'minotchidan tovar qabul qilish formasi — "Yangi ta'minotchi" va
// "Ta'minotchi profili → Tovar qabul qilish" oynalari shu umumiy formadan foydalanadi.
import { useId, useRef, useState } from "react";
import { ChevronDown } from "lucide-react";
import { Field } from "../components/Modal";
import { translateText as tx } from "../locales/translateText";
import { getTextLanguage } from "../locales/languageState";
import { formatCurrency, moneyInputValue, toBaseMoney } from "../data/currency";
import "./Suppliers.css";
import { findSkuOwner, skuTakenMessage, uniqueProducts } from "../data/productIdentity";
import { getProducts } from "../supabase/bolimlar/mahsulotlar";
import LocalUsdRateDialog from "../components/LocalUsdRateDialog";

/* Tan narxi valyutasi — har bir tovar qatori uchun alohida (yuqoridagi asosiy valyutaga ta'sir qilmaydi).
   cost doim so'mda saqlanadi (sotuv, hisobot, qarz shu bilan hisoblanadi); dollarda olingan bo'lsa,
   asl dollar summasi (costUsd) va kurs (usdRate) ham qatorda saqlanadi — tarixda shunday ko'rinadi. */
export const isUsdCost = (item) => item?.costCurrency === "USD" && Number(item?.usdRate) > 0 && Number(item?.costUsd) > 0;
export const costCurrencyFields = (draft) => (isUsdCost(draft)
  ? { costCurrency: "USD", costUsd: Math.round(Number(draft.costUsd) * 100) / 100, usdRate: Number(draft.usdRate) }
  : { costCurrency: "UZS", costUsd: 0, usdRate: 0 });
const usdNumber = (value) => Number(value || 0).toLocaleString("en-US", { maximumFractionDigits: 2 });
/** Tarix uchun: "$120 × 12,650" (dollarda olinmagan bo'lsa bo'sh). */
export const costUsdNote = (item) => (isUsdCost(item) ? `${usdNumber(item.costUsd)} × ${usdNumber(item.usdRate)}` : "");

/** Kategoriya / Brend maydoni: oldin qabul qilingan tovarlardagi qiymatlar yozish paytida (yoki bosilganda) pastdan chiqadi. */
function LearnedInput({ value, onChange, products = [], disabled = false, field = "category", placeholder = "Masalan: Maishiy kimyo", skip = ["Boshqa"], transform = capitalizeStart }) {
  const [open, setOpen] = useState(false);
  const listId = useId();
  const all = (() => {
    let stored = [];
    try { stored = getProducts([]); } catch { stored = []; }
    const seen = new Map();
    [...products, ...(Array.isArray(stored) ? stored : [])].forEach((product) => {
      const name = String(product?.[field] || "").trim();
      if (!name || skip.includes(name)) return;
      const key = name.toLocaleLowerCase("uz-UZ");
      const entry = seen.get(key) || { name, count: 0 };
      entry.count += 1;
      seen.set(key, entry);
    });
    return [...seen.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  })();
  const query = String(value || "").trim();
  const matches = (query ? smartFilter(all, query, (item) => [item.name]) : all).slice(0, 10);
  const exact = matches.length === 1 && matches[0].name.toLocaleLowerCase("uz-UZ") === query.toLocaleLowerCase("uz-UZ");
  return (
    <div className="supplier-product-name-input" onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false); }}>
      <input className="input-base" value={value} disabled={disabled} autoComplete="off" role="combobox" aria-expanded={open} aria-controls={listId}
        onFocus={() => setOpen(true)} onChange={(event) => { onChange(transform(event.target.value)); setOpen(true); }} placeholder={tx(placeholder)} />
      {open && !disabled && matches.length > 0 && !exact && (
        <div id={listId} className="supplier-learned-options supplier-product-suggestions" role="listbox">
          {matches.map((item) => (
            <button type="button" role="option" aria-selected={item.name === value} key={item.name} onMouseDown={(event) => event.preventDefault()} onClick={() => { onChange(item.name); setOpen(false); }}>
              <b>{item.name}</b><small>{item.count} {tx("ta mahsulot")}</small>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export const emptyProduct = {
  productName: "", shortName: "", description: "", brand: "", sku: "", category: "", packaging: "", extraMeasurement: "", extraMeasurementValue: "",
  receivedQuantity: "", defectiveQuantity: "", defectStatus: "", defectReason: "", defectUnitPrice: "", defectSalePrice: "", unitsPerPackage: "", liters: "", weight: "", volume: "",
  length: "", width: "", height: "", cost: "", price: "", measurementType: "count", measurementUnit: "dona",
  // Tan narxi valyutasi (har bir tovar uchun): "UZS" yoki "USD"; USD bo'lsa asl dollar summasi va kurs.
  costCurrency: "UZS", costUsd: "", usdRate: 0,
};
export const measurementUnits = ["dona", "metr", "santimetr", "millimetr", "kilometr", "kilogramm", "gramm", "milligramm", "litr", "millilitr", "quti", "karobka", "paket", "qop", "rulon", "juft", "to'plam"];
export const normalizedUnit = (value) => String(value || "").trim().toLocaleLowerCase("uz-UZ");
export const isMeterUnit = (value) => ["metr", "meter", "m"].includes(normalizedUnit(value));
export const allowsDecimalUnit = (value) => ["metr", "meter", "m", "santimetr", "sm", "cm", "millimetr", "mm", "kilometr", "km", "kilogramm", "kg", "gramm", "g", "milligramm", "mg", "litr", "l", "millilitr", "ml"].includes(normalizedUnit(value));
export const unitLabel = (item) => item?.measurementUnit || (item?.measurementType === "weight" ? "kg" : "dona");

export const moneyValue = (value) => Number(String(value ?? "").replace(/[^\d]/g, "")) || 0;
export const quantityInputValue = (value, allowDecimal) => {
  const normalized = String(value ?? "").replace(/,/g, ".").replace(allowDecimal ? /[^\d.]/g : /\D/g, "");
  if (!allowDecimal) return normalized.replace(/^0+(?=\d)/, "");
  const [whole, ...fractionParts] = normalized.split(".");
  const fraction = fractionParts.join("").replace(/\./g, "");
  const cleanWhole = whole.replace(/^0+(?=\d)/, "");
  return normalized.includes(".") ? `${cleanWhole || "0"}.${fraction}` : cleanWhole;
};
export const moneyText = (value) => formatCurrency(value);
export const defectQuantityOf = (product) => Math.max(0, Number(product.defectiveQuantity) || 0);
export const defectTotalOf = (product) => defectQuantityOf(product) * moneyValue(product.defectUnitPrice);
export const receiptLineAmount = (quantity, cost, defectiveQuantity, defectAmount) =>
  Math.max(0, quantity - defectiveQuantity) * moneyValue(cost) + defectAmount;
export const draftLineAmount = (item) => receiptLineAmount(Number(item.receivedQuantity) || 0, item.cost, defectQuantityOf(item), defectTotalOf(item));
export const savedLineAmount = (item) => receiptLineAmount(item.quantity, item.cost, item.defectiveQuantity, item.defectiveQuantity * moneyValue(item.defectUnitPrice));
export const receivedProductAmount = (item) => receiptLineAmount(item.stock, item.cost, Number(item.defectiveStock) || 0, (item.defects || []).reduce((sum, defect) => sum + Number(defect.total || 0), 0));
export const createDefectEntry = (draft, productId, supplier, receiptId, date) => {
  const quantity = defectQuantityOf(draft);
  if (!quantity) return null;
  const unitPrice = moneyValue(draft.defectUnitPrice);
  return {
    id: `${receiptId}-${productId}-defect`,
    productId,
    product: capitalizeStart(draft.productName.trim()),
    category: draft.category.trim() || "Boshqa",
    quantity,
    status: "Brak",
    reason: draft.defectReason.trim(),
    unitPrice,
    salePrice: moneyValue(draft.defectSalePrice),
    total: quantity * unitPrice,
    supplierId: supplier.id,
    supplier: supplier.name,
    receiptId,
    receivedQuantity: Math.max(0, Number(draft.receivedQuantity) || 0),
    measurementType: draft.measurementType || "count",
    measurementUnit: draft.measurementUnit || "dona",
    date,
  };
};

export const capitalizeStart = (value = "") => value ? value[0].toLocaleUpperCase("uz-UZ") + value.slice(1) : "";
export const fillFromSavedProduct = (current, product) => ({
  ...current,
  productName: capitalizeStart(product.name || ""),
  shortName: product.shortName || "",
  description: product.description || "",
  brand: capitalizeStart(product.brand || ""),
  sku: String(product.sku || "").toLocaleUpperCase("uz-UZ"),
  category: capitalizeStart(product.category || ""),
  packaging: capitalizeStart(product.packaging || ""),
  cost: String(product.cost ?? ""),
  price: String(product.price ?? ""),
  ...(isUsdCost(product)
    ? { costCurrency: "USD", costUsd: String(product.costUsd), usdRate: Number(product.usdRate) }
    : { costCurrency: "UZS", costUsd: "", usdRate: 0 }),
  measurementType: product.measurementType || "count",
  measurementUnit: product.measurementUnit || (product.measurementType === "weight" ? "kg" : "dona"),
  extraMeasurement: product.extraMeasurement || "",
  extraMeasurementValue: String(product.extraMeasurementValue || ""),
  unitsPerPackage: String(product.unitsPerPackage || ""),
  liters: String(product.liters || ""),
  weight: String(product.weight || ""),
  volume: String(product.volume || ""),
  length: String(product.length || ""),
  width: String(product.width || ""),
  height: String(product.height || ""),
  defectiveQuantity: "",
  defectStatus: "",
  defectReason: "",
  defectUnitPrice: "",
  defectSalePrice: String(product.defectPrice ?? product.price ?? ""),
  existingId: product.id,
});

/**
 * Ta'minotchini nomi bo'yicha qidirib tanlash.
 * - onTextChange berilsa: yozilgan matn ta'minotchi nomi bo'lib qoladi (yangi ta'minotchi ham yozish mumkin).
 * - berilmasa: faqat ro'yxatdan tanlanadi (selectedId), yozilgan matn qidiruv uchun.
 */
export function SupplierSearchInput({ suppliers = [], extraOptions = [], selectedId = "", text, onTextChange, onSelect, placeholder, required = false, disabled = false }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const listId = useId();
  const freeText = typeof onTextChange === "function";
  const options = [...extraOptions, ...suppliers];
  const selected = options.find((item) => String(item.id) === String(selectedId)) || null;
  const inputValue = freeText ? text : (open ? query : (selected ? tx(selected.name) : ""));
  const search = freeText ? text : query;
  const matches = (String(search || "").trim()
    ? smartFilter(options, search, (item) => [tx(item.name), item.phone])
    : options).slice(0, 8);
  const pick = (item) => { onSelect?.(item); setQuery(""); setOpen(false); };
  return (
    <div className="supplier-product-name-input" onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false); }}>
      <input
        className="input-base"
        value={inputValue}
        disabled={disabled}
        required={required && (freeText || !selected)}
        autoComplete="off"
        placeholder={placeholder}
        onFocus={() => { setQuery(""); setOpen(true); }}
        onChange={(event) => { if (freeText) onTextChange(event.target.value); else setQuery(event.target.value); setOpen(true); }}
        role="combobox"
        aria-controls={listId}
        aria-expanded={open}
      />
      {open && !disabled && matches.length > 0 && !(freeText && selected && matches.length === 1 && String(matches[0].id) === String(selectedId)) && (
        <div id={listId} className="supplier-learned-options supplier-product-suggestions" role="listbox">
          {matches.map((item) => (
            <button type="button" role="option" aria-selected={String(item.id) === String(selectedId)} key={item.id} onMouseDown={(event) => event.preventDefault()} onClick={() => pick(item)}>
              <b>{tx(item.name)}</b>
              {(item.phone || item.purchases != null || item.products != null) && <small>{[item.phone, item.products != null ? `${tx("Mahsulotlar")}: ${item.products}` : "", Number(item.purchases) > 0 ? `${tx("Jami xaridlar")}: ${moneyText(item.purchases)}` : "", Number(item.debt) > 0 ? `${tx("Qarz")}: ${moneyText(item.debt)}` : ""].filter(Boolean).join(" · ")}</small>}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export function MeasurementUnitInput({ value, disabled, onChange }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const wrapperRef = useRef(null);
  const filteredUnits = measurementUnits.filter((unit) =>
    unit.toLocaleLowerCase("uz-UZ").includes(query.trim().toLocaleLowerCase("uz-UZ"))
  );
  const setUnit = (unit) => {
    const isWeight = ["kilogramm", "kg", "gramm", "g", "milligramm", "mg"].includes(normalizedUnit(unit));
    onChange((current) => ({
      ...current,
      measurementUnit: unit,
      measurementType: isWeight ? "weight" : "count",
      extraMeasurementValue: isMeterUnit(unit) ? current.extraMeasurementValue : "",
    }));
    setQuery("");
    setOpen(false);
  };

  return (
    <div
      className={`supplier-unit-input${open ? " is-open" : ""}`}
      ref={wrapperRef}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}
    >
      <input
        className="input-base"
        value={value || "dona"}
        disabled={disabled}
        onFocus={() => { setQuery(""); setOpen(true); }}
        onChange={(event) => {
          const unit = event.target.value;
          setQuery(unit);
          setOpen(true);
          const isWeight = ["kilogramm", "kg", "gramm", "g", "milligramm", "mg"].includes(normalizedUnit(unit));
          onChange((current) => ({
            ...current,
            measurementUnit: unit,
            measurementType: isWeight ? "weight" : "count",
            extraMeasurementValue: isMeterUnit(unit) ? current.extraMeasurementValue : "",
          }));
        }}
        placeholder={tx("Birlikni tanlang yoki yozing")}
        autoComplete="off"
        aria-label={tx("O'lchov birligi *")}
        role="combobox"
        aria-controls="supplier-measurement-unit-options"
        aria-expanded={open}
        aria-haspopup="listbox"
        required
      />
      {!disabled && <button
        type="button"
        className="supplier-unit-toggle"
        aria-label={tx("O'lchov birliklarini ko'rsatish")}
        aria-expanded={open}
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => { setQuery(""); setOpen((current) => !current); }}
      ><ChevronDown size={16} /></button>}
      {!disabled && open && <div id="supplier-measurement-unit-options" className="supplier-learned-options supplier-unit-options" role="listbox" aria-label={tx("O'lchov birliklari")}>
        {filteredUnits.length ? filteredUnits.map((unit) => <button
          type="button"
          role="option"
          aria-selected={normalizedUnit(unit) === normalizedUnit(value)}
          key={unit}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => setUnit(unit)}
        >{unit}</button>) : <div className="supplier-unit-empty">{tx("Yangi birlik sifatida yoziladi")}</div>}
      </div>}
    </div>
  );
}

export function ReceiptProductFields({ value, onChange, suggestions = [], catalog = suggestions, onChooseProduct, disabled = false, simple = false, showSku = false, quantityOptional = false }) {
  const update = (key, nextValue) => onChange((current) => ({ ...current, [key]: nextValue }));
  // Oldin olingan mahsulot nomi to'liq yozilsa, ID raqami va boshqa ma'lumotlari avtomatik to'ldiriladi.
  const exactNameMatch = (name) => {
    const key = String(name || "").trim().toLocaleLowerCase("uz-UZ");
    if (!key) return null;
    const matches = uniqueProducts(catalog).filter((product) => String(product.name || "").trim().toLocaleLowerCase("uz-UZ") === key);
    const distinct = new Set(matches.map((product) => `${String(product.brand || "").trim().toLocaleLowerCase("uz-UZ")}|${String(product.sku || "").trim().toLocaleLowerCase("uz-UZ")}`));
    return distinct.size === 1 ? matches.reduce((best, product) => Number(product.stock || 0) > Number(best.stock || 0) ? product : best, matches[0]) : null;
  };
  const changeName = (rawValue) => onChange((current) => {
    const productName = capitalizeStart(rawValue);
    const base = current.existingId
      ? { ...current, ...emptyProduct, costCurrency: current.costCurrency || "UZS", usdRate: current.usdRate || 0, supplierId: current.supplierId, productName, existingId: null }
      : { ...current, productName };
    const match = exactNameMatch(productName);
    return match ? { ...fillFromSavedProduct(base, match), productName, receivedQuantity: base.receivedQuantity } : base;
  });
  const uniqueSuggestions = uniqueProducts(suggestions);
  const skuOwner = findSkuOwner(catalog, { sku: value.sku, name: value.productName, brand: value.brand, excludeId: value.existingId });
  const nameMatches = value.productName.trim()
    ? smartFilter(uniqueSuggestions, value.productName, (product) => [product.name, product.shortName]).slice(0, 8)
    : [];
  const [nameFocused, setNameFocused] = useState(false);
  // Foiz: tan narxi ustiga qo'yiladigan ustama. Yozilayotganda foydalanuvchi matni saqlanadi.
  const [percentDraft, setPercentDraft] = useState(null);
  const costNumber = moneyValue(value.cost);
  const priceNumber = moneyValue(value.price);
  const computedPercent = costNumber > 0 && value.price !== "" ? Math.round(((priceNumber - costNumber) / costNumber) * 10000) / 100 : "";
  const percentText = percentDraft ?? (computedPercent === "" ? "" : String(computedPercent));
  const changePercent = (raw) => {
    const clean = String(raw).replace(/,/g, ".").replace(/[^\d.]/g, "").replace(/(\..*)\./g, "$1");
    setPercentDraft(clean);
    const percent = Number(clean);
    if (clean === "" || !Number.isFinite(percent)) return;
    onChange((current) => {
      const cost = moneyValue(current.cost);
      return cost > 0 ? { ...current, price: String(Math.round(cost * (1 + percent / 100))) } : current;
    });
  };
  const skuMatches = value.sku.trim()
    ? uniqueSuggestions.filter((product) => [product.sku, product.id].some((code) => String(code || "").toLocaleLowerCase("uz-UZ").startsWith(value.sku.trim().toLocaleLowerCase("uz-UZ")))).slice(0, 6)
    : [];
  const currencyField = (key, label, required = false) => (
    <Field label={tx(label)}>
      <div className="supplier-money-input">
        <input
          className="input-base"
          inputMode="numeric"
          aria-label={tx(label)}
          value={value[key] === "" ? "" : moneyInputValue(value[key])}
          onChange={(event) => {
            const digits = event.target.value.replace(/\D/g, "");
            update(key, digits ? String(toBaseMoney(digits)) : "");
            if (key === "price" || key === "cost") setPercentDraft(null);
          }}
          placeholder="0"
          required={required}
          disabled={disabled}
        />
        <span>{tx("so'm")}</span>
      </div>
    </Field>
  );
  // Tan narxi: UZS yoki USD (faqat shu tovar uchun). USD tanlansa kurs so'raladi, so'mdagi tan narxi o'zi hisoblanadi.
  const [rateOpen, setRateOpen] = useState(false);
  const costInUsd = value.costCurrency === "USD" && Number(value.usdRate) > 0;
  const lineRate = Number(value.usdRate) || 0;
  const chooseUzs = () => { onChange((current) => ({ ...current, costCurrency: "UZS", costUsd: "" })); setPercentDraft(null); };
  const confirmCostRate = ({ rate }) => {
    const nextRate = Number(rate) || 0;
    if (!(nextRate > 0)) return;
    onChange((current) => {
      const usd = current.costCurrency === "USD" && Number(current.costUsd) > 0
        ? Number(current.costUsd)
        : moneyValue(current.cost) > 0 ? Math.round((moneyValue(current.cost) / nextRate) * 100) / 100 : 0;
      return { ...current, costCurrency: "USD", usdRate: nextRate, costUsd: usd ? String(usd) : "", cost: usd ? String(Math.round(usd * nextRate)) : current.cost };
    });
    setRateOpen(false);
    setPercentDraft(null);
  };
  const changeCostUsd = (raw) => {
    const clean = String(raw).replace(/,/g, ".").replace(/[^\d.]/g, "").replace(/(\..*)\./g, "$1").replace(/(\.\d{0,2}).*$/, "$1");
    onChange((current) => ({ ...current, costUsd: clean, cost: Number(clean) > 0 ? String(Math.round(Number(clean) * (Number(current.usdRate) || 0))) : "" }));
    setPercentDraft(null);
  };
  const changeCostUzs = (raw) => {
    const digits = String(raw).replace(/\D/g, "").replace(/^0+(?=\d)/, "");
    update("cost", digits);
    setPercentDraft(null);
  };
  const costField = (
    <div className="receipt-cost-field">
      <div className="receipt-currency-toggle" role="group" aria-label={tx("Tan narxi valyutasi")}>
        <button type="button" disabled={disabled} className={!costInUsd ? "is-active" : ""} aria-pressed={!costInUsd} onClick={chooseUzs}>UZS</button>
        <button type="button" disabled={disabled} className={costInUsd ? "is-active" : ""} aria-pressed={costInUsd} onClick={() => setRateOpen(true)}>USD</button>
        <button type="button" disabled={disabled} className="is-rate" title={tx("Dollar kursini sozlash")} aria-label={tx("Dollar kursini sozlash")} onClick={() => setRateOpen(true)}>{lineRate > 0 ? `1$ = ${usdNumber(lineRate)}` : "1$"}</button>
      </div>
      <Field label={tx("Tan narxi *")}>
        <div className="supplier-money-input">
          {costInUsd
            ? <input className="input-base" inputMode="decimal" aria-label={tx("Tan narxi (USD)")} value={value.costUsd || ""} disabled={disabled} onChange={(event) => changeCostUsd(event.target.value)} placeholder="0" autoComplete="off" required />
            : <input className="input-base" inputMode="numeric" aria-label={tx("Tan narxi *")} value={moneyValue(value.cost) ? moneyValue(value.cost).toLocaleString("en-US") : ""} disabled={disabled} onChange={(event) => changeCostUzs(event.target.value)} placeholder="0" autoComplete="off" required />}
          <span>{costInUsd ? "USD" : (getTextLanguage() === "ru" ? "сум" : "so'm")}</span>
        </div>
        {costInUsd && <small style={{ display: "block", marginTop: 6, fontSize: 12, color: "var(--text-muted)" }}>
          {moneyValue(value.cost) > 0 ? `= ${moneyValue(value.cost).toLocaleString("en-US")} ${tx("so'mda")} · ` : ""}1$ = {usdNumber(lineRate)} {tx("so'm")}
        </small>}
      </Field>
      {rateOpen && <LocalUsdRateDialog initialRate={lineRate || undefined} description="Bu kurs faqat shu tovarning tan narxi uchun ishlatiladi. Asosiy kurs o'zgarmaydi, sotuv so'mda bo'ladi." onConfirm={confirmCostRate} onClose={() => setRateOpen(false)} />}
    </div>
  );
  // ID raqami maydoni (oddiy rejimda showSku bo'lsa o'lchov birligi yonida turadi).
  const skuField = (
        <Field label={tx("ID raqami")}>
          <div className="supplier-product-name-input">
            <input className="input-base" value={value.sku} disabled={disabled} aria-invalid={Boolean(skuOwner)} style={skuOwner ? { borderColor: "var(--danger)", background: "var(--danger-light)", color: "var(--danger)", boxShadow: "0 0 0 3px rgba(239, 68, 68, 0.15)" } : undefined} onChange={(event) => {
              const sku = event.target.value.toLocaleUpperCase("uz-UZ");
            if (!sku && value.existingId) onChange((current) => ({ ...current, ...emptyProduct, costCurrency: current.costCurrency || "UZS", usdRate: current.usdRate || 0, supplierId: current.supplierId, sku: "", existingId: null }));
              else update("sku", sku);
            }} placeholder={tx("Ixtiyoriy")} autoComplete="off" />
            {!disabled && skuMatches.length > 0 && <div className="supplier-learned-options">{skuMatches.map((product) => <button type="button" key={product.id} onMouseDown={(event) => event.preventDefault()} onClick={() => onChooseProduct?.(product)}>{product.sku || product.id} · {product.name}{product.brand ? ` · ${product.brand}` : ""}</button>)}</div>}
          </div>
          {skuOwner && <small style={{ display: "block", marginTop: 6, color: "var(--danger)", fontSize: 12 }}>{tx(skuTakenMessage(value.sku, skuOwner))}</small>}
        </Field>
  );
  const percentField = (
    <Field label={tx("Ustama foizi (%)")}>
      <div className="supplier-money-input">
        <input className="input-base" inputMode="decimal" aria-label={tx("Ustama foizi (%)")} value={percentText} disabled={disabled} onFocus={() => setPercentDraft(percentText)} onBlur={() => setPercentDraft(null)} onChange={(event) => changePercent(event.target.value)} placeholder="0" autoComplete="off" />
        <span>%</span>
      </div>
      <small style={{ display: "block", marginTop: 6, fontSize: 12, color: costNumber > 0 ? "var(--text-muted)" : "var(--warning, var(--text-muted))" }}>
        {costNumber > 0
          ? (value.price !== "" ? `${tx("Tan narxi")}: ${moneyText(costNumber)} → ${tx("Sotuv narxi")}: ${moneyText(priceNumber)} (${tx("foyda")}: ${moneyText(priceNumber - costNumber)})` : tx("Foiz yozilsa sotuv narxi o'zi hisoblanadi"))
          : tx("Avval tan narxini kiriting")}
      </small>
    </Field>
  );
  return (
    <div className="supplier-product-fields">
      <Field label={tx("Tovar nomi *")}>
        <div className="supplier-product-name-input">
          <input className="input-base" value={value.productName} onFocus={() => setNameFocused(true)} onBlur={() => setNameFocused(false)} onChange={(event) => { changeName(event.target.value); setNameFocused(true); }} placeholder={tx("Masalan: Kir yuvish kukuni")} autoComplete="off" required disabled={disabled} />
          {!disabled && nameFocused && nameMatches.length > 0 && !(value.existingId && nameMatches.length === 1 && String(nameMatches[0].id) === String(value.existingId)) && <div className="supplier-learned-options supplier-product-suggestions">{nameMatches.map((product) => <button type="button" key={product.id} onMouseDown={(event) => event.preventDefault()} onClick={() => { onChooseProduct?.(product); setPercentDraft(null); setNameFocused(false); }}>
            <b>{product.name}</b>{product.shortName ? <span className="supplier-suggestion-short"> ({product.shortName})</span> : null}
            <small>{[product.brand, product.category, product.supplierName, `${tx("Qoldiq")}: ${Number(product.stock || 0).toLocaleString("uz-UZ")} ${tx(unitLabel(product))}`, `${tx("Tan narxi")}: ${moneyText(product.cost || 0)}`, `${tx("Sotuv")}: ${moneyText(product.price || 0)}`].filter(Boolean).join(" · ")}</small>
          </button>)}</div>}
        </div>
      </Field>
      <Field label={tx("Qisqa nomi (qidiruv uchun)")}>
        <LearnedInput field="shortName" skip={[]} transform={(text) => text.slice(0, 60)} placeholder="Masalan: kukun" value={value.shortName || ""} disabled={disabled} products={catalog} onChange={(shortName) => update("shortName", shortName)} />
      </Field>
      <div style={{ gridColumn: "1 / -1" }}>
        <Field label={tx("Tovar uchun izoh (ixtiyoriy)")}>
          <textarea className="input-base" value={value.description || ""} disabled={disabled} onChange={(event) => update("description", capitalizeStart(event.target.value))} placeholder={tx("Mahsulot haqida qo'shimcha ma'lumot...")} rows={3} maxLength={1000} style={{ width: "100%", minHeight: 84, resize: "vertical", padding: 12 }} />
        </Field>
      </div>
      <Field label={tx("Brend")}><LearnedInput field="brand" skip={[]} placeholder="Ixtiyoriy" value={value.brand} disabled={disabled} products={catalog} onChange={(brand) => update("brand", brand)} /></Field>
      {!simple && skuField}
      <Field label={tx("Kategoriya")}><LearnedInput value={value.category} disabled={disabled} products={catalog} onChange={(category) => update("category", category)} /></Field>
      {!simple && percentField}
      <div className="supplier-measurement-row">
        <Field label={tx("O'lchov birligi *")}>
          <MeasurementUnitInput value={value.measurementUnit || "dona"} disabled={disabled} onChange={onChange} />
        </Field>
        {simple && showSku && !isMeterUnit(value.measurementUnit) && skuField}
        {isMeterUnit(value.measurementUnit) && <Field label={tx("Uzunligi (metr)")}><input className="input-base" type="text" inputMode="decimal" value={value.extraMeasurementValue || ""} disabled={disabled} onChange={(event) => update("extraMeasurementValue", quantityInputValue(event.target.value, true))} placeholder={tx("Masalan: 1.5")} /></Field>}
      </div>
      {simple && showSku && isMeterUnit(value.measurementUnit) && skuField}
      <Field label={tx(quantityOptional ? "Miqdor (ixtiyoriy)" : "Qabul qilingan miqdor *")}><input className="input-base" type="text" inputMode={allowsDecimalUnit(value.measurementUnit) ? "decimal" : "numeric"} value={value.receivedQuantity} disabled={disabled} onChange={(event) => update("receivedQuantity", quantityInputValue(event.target.value, allowsDecimalUnit(value.measurementUnit)))} placeholder={tx(allowsDecimalUnit(value.measurementUnit) ? "Masalan: 2.5" : "Masalan: 20")} required={!quantityOptional} /></Field>
      {simple ? costField : (
        <Field label={tx("Brak miqdori")}><input className="input-base" type="text" inputMode={allowsDecimalUnit(value.measurementUnit) ? "decimal" : "numeric"} value={value.defectiveQuantity || ""} disabled={disabled} onChange={(event) => update("defectiveQuantity", quantityInputValue(event.target.value, allowsDecimalUnit(value.measurementUnit)))} placeholder="0" autoComplete="off" /></Field>
      )}
      {simple ? percentField : costField}
      {currencyField("price", "Sotuv narxi (ixtiyoriy)")}
      {!simple && Number(value.defectiveQuantity) > 0 && <>
        <Field label={tx("Brak sababi *")}><input className="input-base" value={value.defectReason} disabled={disabled} onChange={(event) => update("defectReason", capitalizeStart(event.target.value))} placeholder={tx("Masalan: ekrani singan")} required /></Field>
        {currencyField("defectUnitPrice", `${tx("Brak tan narxi")} (1 ${tx(unitLabel(value))}) *`, true)}
        <div className="supplier-form-help" style={{ gridColumn: "1 / -1", marginTop: -8 }}>
          {tx("Brak summasi")}: {moneyText((Number(value.defectiveQuantity) || 0) * moneyValue(value.defectUnitPrice))}
        </div>
        {currencyField("defectSalePrice", `${tx("Brak sotuv narxi")} (1 ${tx(unitLabel(value))}) *`, true)}
        <div className="supplier-form-help" style={{ gridColumn: "1 / -1", marginTop: -8 }}>
          {tx("Brak sotuv summasi")}: {moneyText((Number(value.defectiveQuantity) || 0) * moneyValue(value.defectSalePrice))}
        </div>
      </>}
    </div>
  );
}

/** Bitta qabul qatorini tekshiradi. Xato bo'lsa matn, bo'lmasa "" qaytaradi. */
export const receiptProductError = (product) => {
  const quantity = Number(product.receivedQuantity);
  const cost = Number(product.cost);
  if (!product.productName.trim() || product.receivedQuantity === "" || product.cost === "") {
    return "Tovar nomi, qabul qilingan miqdor va tan narxini kiriting";
  }
  if (!Number.isFinite(quantity) || quantity <= 0 || (!allowsDecimalUnit(product.measurementUnit) && !Number.isInteger(quantity)) || !Number.isFinite(cost) || cost < 0) {
    return "Miqdor va tan narxini to'g'ri kiriting";
  }
  const defectQuantity = Number(product.defectiveQuantity || 0);
  if (!Number.isFinite(defectQuantity) || defectQuantity < 0 || defectQuantity > quantity || (!allowsDecimalUnit(product.measurementUnit) && !Number.isInteger(defectQuantity))) {
    return "Brak miqdori qabul qilingan miqdordan oshmasin va to'g'ri kiritilsin";
  }
  if (defectQuantity > 0 && (!product.defectReason?.trim() || product.defectUnitPrice === "" || !Number.isFinite(Number(product.defectUnitPrice)) || Number(product.defectUnitPrice) < 0 || product.defectSalePrice === "" || !Number.isFinite(Number(product.defectSalePrice)) || Number(product.defectSalePrice) < 0)) {
    return "Brak sababi, tan narxi va sotuv narxini kiriting";
  }
  return "";
};

/** SKU boshqa mahsulotga berilgan bo'lsa xato matnini qaytaradi. */
export const receiptSkuError = (product, catalog) => {
  const owner = findSkuOwner(catalog, { sku: product.sku, name: product.productName, brand: product.brand, excludeId: product.existingId });
  return owner ? skuTakenMessage(product.sku.trim(), owner) : "";
};
