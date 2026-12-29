import { smartMatch } from "../data/smartSearch";
import { documentNumbers, nextDocumentNumber } from "../data/documentNumbers";
import { printReturnReceipt, downloadReturnPdf, downloadReturnExcel } from "../data/returnReceipt";
import { PaymentSuccessAnimation } from "./PosPaymentPanel";
import checkSound from "../assets/check animation sound.m4a";
import SalesProductFilter from "../components/SalesProductFilter";
import { normalizeProductText, saleMatchesProduct } from "../data/salesProductFilter";
import "./Sales.css";
import Modal from "../components/Modal";
import { translateText as tx } from "../locales/translateText";
import { useLanguage as useUILanguage } from "../context/LanguageContext";
import './Returns.css';
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Search, RotateCcw, AlertCircle, CheckCircle, X, PackagePlus, Printer, FileText, Download } from "lucide-react";
import { useToast } from "../context/ToastContext";
import DateRangeFilter, { matchesDateRange } from "../components/DateRangeFilter";

import { formatCurrency } from "../data/currency";
import { uniqueProductCount } from "../data/productCounts";
import { readPosSales } from "../data/debtPayments";
import { applyCustomerReturn, returnableLines } from "../data/customerReturn";
import { getProducts, saveProducts } from "../supabase/bolimlar/mahsulotlar";
import { getCustomers, saveCustomers } from "../supabase/bolimlar/mijozlar";
import { ADDITIONAL_SALES_KEY, SALES_KEY, getReturns, getSales, saveReturns, saveSales } from "../supabase/bolimlar/sotuvlar";
const reasonOptions = [
  "Nosoz / ishlamaydi",
  "Sifat muammosi",
  "Hajm/o'lcham to'g'ri kelmadi",
  "Noto'g'ri mahsulot yetkazildi",
  "Mijoz fikri o'zgardi",
  "Boshqa",
];

const statusMap = {
  approved: {
    label: "Qabul qilindi",
    bg: "var(--success-light)",
    color: "var(--success)",
    icon: CheckCircle,
  },
};

const normalizeText = (value) => String(value ?? "").trim().toLocaleLowerCase("uz-UZ");
const capitalizeName = (value) => String(value ?? "").replace(/\s+/g, " ").trim().split(" ").map((part) => part ? part[0].toLocaleUpperCase("uz-UZ") + part.slice(1).toLocaleLowerCase("uz-UZ") : "").join(" ");
const formatSaleDate = (value) => { const date = new Date(value); return Number.isNaN(date.getTime()) ? "Sana ko'rsatilmagan" : date.toLocaleString("uz-UZ", { day: "2-digit", month: "2-digit", timeZone: "Asia/Tashkent", year: "numeric", hour: "2-digit", minute: "2-digit" }); };
const readReturns = () => {
  try {
    const value = getReturns();
    if (!Array.isArray(value)) return [];
    const accepted = value.map((item) => item.status === "approved" ? item : { ...item, status: "approved" });
    if (accepted.some((item, index) => item !== value[index])) {
      try { saveReturns(accepted); } catch { /* Keep the accepted state visible for this session. */ }
    }
    return accepted;
  } catch {
    return [];
  }
};
const countReturnGroups = (entries) => new Set(entries.map((entry, index) => String(entry.groupId || entry.id || index))).size;

export default function Returns() {
  useUILanguage();
  const { info } = useToast();
  const [returnsList, setReturnsList] = useState(readReturns);
  useEffect(() => {
    const refresh = () => setReturnsList(readReturns());
    const syncReturns = (event) => { if (event.key === "crm_returns" || event.key === null) refresh(); };
    window.addEventListener("storage", syncReturns);
    window.addEventListener("crm-returns-updated", refresh);
    return () => { window.removeEventListener("storage", syncReturns); window.removeEventListener("crm-returns-updated", refresh); };
  }, []);
  const [selectedReturn, setSelectedReturn] = useState(null);
  const [categoryFilter, setCategoryFilter] = useState({ category: "", product: null, query: "" });
  const [search, setSearch] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [showModal, setShowModal] = useState(false);
  const [salesForReturn, setSalesForReturn] = useState(() => readPosSales());
  const readProducts = () => { try { const value = getProducts(); return Array.isArray(value) ? value : []; } catch { return []; } };
  const [productsForReturn, setProductsForReturn] = useState(readProducts);
  const [returnLookup, setReturnLookup] = useState("");
  const [productLookup, setProductLookup] = useState("");
  const [historyCustomer, setHistoryCustomer] = useState(null);
  const [returnQuantities, setReturnQuantities] = useState({});
  const [confirmingReturn, setConfirmingReturn] = useState(false);
  const [reason, setReason] = useState("");
  const [returnError, setReturnError] = useState("");
  const [returnAnimation, setReturnAnimation] = useState(null);
  const animationTimer = useRef(null);
  const animationSound = useRef(null);
  useEffect(() => () => { clearTimeout(animationTimer.current); animationSound.current?.pause(); }, []);
  useEffect(() => { setReturnError(""); }, [historyCustomer, reason, returnQuantities, showModal]);

  const groupedReturns = [...returnsList.reduce((groups, line) => {
    const id = String(line.groupId || line.id);
    const group = groups.get(id) || { ...line, id, lines: [], amount: 0 };
    group.lines.push(line); group.amount += Number(line.amount || 0);
    group.product = group.lines.map(item => item.product).join(", ");
    group.reason = [...new Set(group.lines.map(item => item.reason).filter(Boolean))].join("; ");
    group.status = group.lines.some(item => item.status === "pending") ? "pending" : group.lines.every(item => item.status === "approved") ? "approved" : "rejected";
    groups.set(id, group); return groups;
  }, new Map()).values()];
  const filtered = groupedReturns.filter((r) => {
    const product = productsForReturn.find((item) => r.productId != null && String(item.id) === String(r.productId)) || productsForReturn.find((item) => normalizeProductText(item.name) === normalizeProductText(r.product));
    const sale = salesForReturn.find((item) => String(item.id) === String(r.saleId));
    const matchesText = [documentNumbers(returnsList, "returns")[r.id], documentNumbers(salesForReturn, "sales")[r.saleId], r.id, r.saleId, r.productId, r.customer, r.product, r.category, product?.category, product?.sku, sale?.receiptNumber, sale?.checkNumber]
      .some((value) => smartMatch(search, value, normalizeProductText(value).replace(/^[sq]-/, "")));
    const returned = new Date(r.date);
    const day = Number.isNaN(returned.getTime()) ? String(r.date || "").slice(0, 10) : [returned.getFullYear(), String(returned.getMonth() + 1).padStart(2, "0"), String(returned.getDate()).padStart(2, "0")].join("-");
    return (matchesText || r.lines.some(line => smartMatch(search, line.id, line.productId, line.product))) && saleMatchesProduct({ items: r.lines.map(line => ({ id: line.productId, name: line.product, category: line.category })) }, productsForReturn, categoryFilter) && matchesDateRange(day, dateFrom, dateTo);
  });

  const saleNumbers = salesForReturn.reduce((numbers, sale) => {
    const type = sale.sourceSalesKey === ADDITIONAL_SALES_KEY ? "additional-pos" : "sales";
    return { ...numbers, ...documentNumbers([sale], type) };
  }, {});
  const returnNumbers = documentNumbers(returnsList, "returns");
  const lookupQuery = normalizeText(returnLookup);
  const saleSuggestions = lookupQuery ? salesForReturn.filter((sale) => smartMatch(lookupQuery, sale.customer, sale.customerName, sale.customerPhone, saleNumbers[String(sale.id)], sale.id, sale.saleId))
    .sort((a, b) => new Date(b.date || b.createdAt || 0) - new Date(a.date || a.createdAt || 0)) : [];
  const customerKey = sale => sale.customerId != null ? "id:" + sale.customerId : normalizeText(sale.customer || sale.customerName || "Mijoz") + "|" + normalizeText(sale.customerPhone);
  const customerChoices = [...new Map(saleSuggestions.map(sale => [customerKey(sale), sale])).values()];
  const chooseCustomer = sale => { setHistoryCustomer(sale); setReturnLookup(capitalizeName(sale.customer || sale.customerName || "Mijoz")); setProductLookup(""); setReturnQuantities({}); setReason(""); setConfirmingReturn(false); };
  // Tanlangan mijozning barcha xaridlaridagi tovarlar bitta ro'yxatda: bir vaqtda bir nechtasini belgilab qaytarish mumkin.
  const customerLines = useMemo(() => historyCustomer
    ? salesForReturn.filter(sale => customerKey(sale) === customerKey(historyCustomer))
      .sort((a, b) => new Date(b.createdAt || b.date || 0) - new Date(a.createdAt || a.date || 0))
      .flatMap(sale => returnableLines(sale, returnsList, productsForReturn, SALES_KEY))
    : [], [historyCustomer, salesForReturn, returnsList, productsForReturn]);
  const productQuery = normalizeText(productLookup);
  const productChoices = customerLines.filter(line => line.available > 0 && (!productQuery || smartMatch(productQuery, line.item.name, line.item.category, line.saleId, saleNumbers[line.saleId])));
  const pickedLines = customerLines.filter(line => returnQuantities[line.key]).map(line => {
    const { goodQuantity, defectiveQuantity } = returnQuantities[line.key];
    return { ...line, goodQuantity, defectiveQuantity, quantity: goodQuantity + defectiveQuantity };
  });
  const selectedLines = pickedLines.filter((line) => line.quantity > 0);
  const selectedProductCount = uniqueProductCount(selectedLines.map((line) => line.item));
  const returnTotal = selectedLines.reduce((sum, line) => sum + line.quantity * line.unitPrice, 0);
  const toggleLine = (line) => {
    setConfirmingReturn(false);
    setReturnQuantities((previous) => {
      const next = { ...previous };
      if (next[line.key]) delete next[line.key]; else next[line.key] = { goodQuantity: 0, defectiveQuantity: 0 };
      return next;
    });
  };
  const changeQuantity = (line, field, value) => {
    const other = field === "goodQuantity" ? line.defectiveQuantity : line.goodQuantity;
    const quantity = Math.min(Math.max(0, line.available - other), Math.max(0, Math.floor(Number(value) || 0)));
    setConfirmingReturn(false);
    setReturnQuantities((previous) => ({ ...previous, [line.key]: { ...previous[line.key], [field]: quantity } }));
  };

  const openReturnModal = () => { setSalesForReturn(readPosSales()); setProductsForReturn(readProducts()); setShowModal(true); };
  const closeReturnModal = () => {
    setShowModal(false);
    setHistoryCustomer(null); setReturnLookup(""); setProductLookup("");
    setReturnQuantities({}); setReason(""); setConfirmingReturn(false);
  };

  const requestReturnConfirmation = () => {
    if (!pickedLines.length) { setReturnError("Hali qaytariladigan mahsulot tanlanmagan. Ro'yxatdan kerakli mahsulotlarni belgilang."); return; }
    const empty = pickedLines.find((line) => line.quantity <= 0);
    if (empty) { setReturnError(`${empty.item.name || "Mahsulot"}: nechta qaytarilganini yozing yoki uni ro'yxatdan olib tashlang.`); return; }
    setReturnError(""); setConfirmingReturn(true);
  };
  const saveReturn = () => {
    if (!selectedLines.length) return;
    const customerName = capitalizeName(historyCustomer.customer || historyCustomer.customerName || "Mijoz");
    let result;
    try {
      const products = getProducts();
      if (!Array.isArray(products)) throw new Error("Ombor ma’lumoti topilmadi.");
      let customers = null;
      try { customers = getCustomers(); } catch { /* Mijoz jamlanmasi bo'lmasa ham qaytarish saqlanadi. */ }
      const salesKeys = [...new Set(selectedLines.map((line) => line.salesKey))];
      result = applyCustomerReturn({
        lines: selectedLines, reason, customerName, createdAt: new Date().toISOString(), products, returns: returnsList, customers,
        salesByKey: Object.fromEntries(salesKeys.map((key) => [key, getSales(key)])),
        nextId: (records) => nextDocumentNumber(records, "returns"),
      });
      salesKeys.forEach((key) => saveSales(result.salesByKey[key], key));
      saveProducts(result.products);
      saveReturns(result.returns);
      if (Array.isArray(result.customers)) { try { saveCustomers(result.customers); } catch { /* Sotuv va qaytarish tarixi asosiy manba bo'lib qoladi. */ } }
      window.dispatchEvent(new Event("crm-products-updated"));
      window.dispatchEvent(new Event("crm-returns-updated"));
    }
    catch (cause) { setReturnError(cause?.message || "Qaytarish saqlanmadi. Iltimos, qayta urinib ko‘ring."); return; }
    setReturnsList(result.returns);
    const quantity = selectedLines.reduce((sum, line) => sum + line.quantity, 0);
    setReturnAnimation({ amount: returnTotal, title: customerName + ": " + selectedProductCount + " xil, " + quantity + " ta mahsulot qaytarish uchun rasmiylashtirildi" });
    animationSound.current?.pause();
    const sound = new Audio(checkSound); animationSound.current = sound; sound.play().catch(() => {});
    clearTimeout(animationTimer.current);
    animationTimer.current = setTimeout(() => setReturnAnimation(null), 3600);
    closeReturnModal();
  };

  const totalReturned = returnsList
    .filter((r) => r.status === "approved")
    .reduce((s, r) => s + r.amount, 0);
  const now = new Date();
  const returnsThisMonth = returnsList.filter((entry) => {
    const date = new Date(entry.date || entry.createdAt || "");
    return !Number.isNaN(date.getTime()) && date.getFullYear() === now.getFullYear() && date.getMonth() === now.getMonth();
  });
  const returnsToday = returnsList.filter((entry) => {
    const date = new Date(entry.date || entry.createdAt || "");
    return !Number.isNaN(date.getTime()) && date.getFullYear() === now.getFullYear() && date.getMonth() === now.getMonth() && date.getDate() === now.getDate();
  });

  return (
    <div className="space-y-4 fade-in returns-page">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="font-display font-bold text-2xl text-primary-color">{tx("Qaytarilgan mahsulotlar")}</h1>
          <p className="text-sm mt-0.5 text-muted-color">{tx("Qaytarilgan tovarlar va refund so'rovlari")}</p>
        </div>
        <button
          onClick={showModal ? closeReturnModal : openReturnModal}
          className="btn-primary returns-add-button"
          aria-label={tx(showModal ? "Yopish" : "Tovarni qaytarish")}
          title={tx(showModal ? "Yopish" : "Tovarni qaytarish")}
        >
          <span className="returns-add-icon">{showModal ? <X size={16} /> : <PackagePlus size={18} />}</span>
          <span>{tx(showModal ? "Yopish" : "Tovarni qaytarish")}</span>
        </button>
      </div>

      {/* Stats */}
      <div className="returns-stats grid grid-cols-4 gap-3">
        {[
          {
            label: "Shu oydagi qaytarilganlar",
            value: countReturnGroups(returnsThisMonth),
            color: "var(--brand)",
          },
          {
            label: "Jami qaytarilganlar",
            value: countReturnGroups(returnsList),
            color: "var(--success)",
          },
          {
            label: "Bugungi qaytarilganlar",
            value: countReturnGroups(returnsToday),
            color: "var(--warning)",
          },
          {
            label: "Umumiy Qaytarilgan summa",
            value: formatCurrency(totalReturned),
            color: "var(--danger)",
          },
        ].map((s) => (
          <div key={s.label} className="returns-stat-card card p-4">
            <div
              className="returns-stat-value text-xl font-display font-bold mb-1"
              style={{ color: s.color }}
            >
              {tx(s.value)}
            </div>
            <div className="returns-stat-label text-xs text-faint-color">{tx(s.label)}</div>
          </div>
        ))}
      </div>

      {showModal && createPortal(<div className="crm-content-modal"><section className={`returns-create-panel modal-card`}>
              <div className="flex items-center justify-between mb-5">
                <div>
                  <h2 className="font-display font-bold text-lg text-primary-color">{tx("Qaytarish qo'shish")}</h2>
                  <p className="text-xs mt-0.5 text-muted-color">{tx("Qaytarilgan mahsulot ma'lumotlari")}</p>
                </div>
                <button
                  onClick={closeReturnModal}
                  className="p-2 rounded-xl hover:opacity-70 text-faint-color"
                >
                  <X size={18} />
                </button>
              </div>
              <div className="space-y-4">
                <div>
                  <label htmlFor="return-customer" className="block text-xs font-semibold mb-1.5 text-secondary-color">1. {tx("Mijoz ismi yoki sotuv ID")}</label>
                  <input id="return-customer" autoFocus value={returnLookup} onChange={(event) => { setReturnLookup(capitalizeName(event.target.value)); setHistoryCustomer(null); setProductLookup(""); setReturnQuantities({}); setConfirmingReturn(false); }} placeholder={tx("Ism yoki ID yozing...")} className="input-base" autoComplete="off" />
                  {!historyCustomer && lookupQuery && <div className="returns-sale-choices">{customerChoices.length ? customerChoices.map((sale) => <button type="button" key={customerKey(sale)} onClick={() => chooseCustomer(sale)}><span><b>{capitalizeName(sale.customer || sale.customerName || "Mijoz")}</b><small>{sale.customerPhone || tx("Xaridlar tarixini ko‘rish")}</small></span><span><b>{salesForReturn.filter(entry => customerKey(entry) === customerKey(sale)).length} {tx("ta xarid")}</b><small>{tx("Tanlash")}</small></span></button>) : <p>{tx("Bu mijoz bo'yicha savdo topilmadi")}</p>}</div>}
                </div>
                <div>
                  <label htmlFor="return-products" className="block text-xs font-semibold mb-1.5 text-secondary-color">2. {tx("Mahsulotlar (bir nechtasini belgilash mumkin)")}</label>
                  <input id="return-products" value={productLookup} disabled={!historyCustomer} onChange={(event) => setProductLookup(event.target.value)} placeholder={tx(historyCustomer ? "Mahsulot nomini yozing yoki ro'yxatdan belgilang..." : "Avval mijozni tanlang")} className="input-base" autoComplete="off" />
                  {historyCustomer && <div className="returns-sale-choices returns-product-choices" role="group" aria-label={tx("Sotuvdagi mahsulotlar")}>
                    {productChoices.map((line) => <label key={line.key}>
                      <input type="checkbox" checked={Boolean(returnQuantities[line.key])} onChange={() => toggleLine(line)} />
                      <span><b>{line.item.name || tx("Mahsulot")}{line.item.isDefectSale ? ` (${tx("brak")})` : ""}</b><small>{saleNumbers[line.saleId] || line.saleId} · {formatSaleDate(line.sale.createdAt || line.sale.date || line.sale.formattedDate)}</small></span>
                      <span><b>{line.available.toLocaleString("uz-UZ")} {tx("dona")}</b><small>{formatCurrency(line.unitPrice)}</small></span>
                    </label>)}
                    {!productChoices.length && <p>{tx(productQuery ? "Bunday mahsulot topilmadi" : "Bu mijozda qaytariladigan mahsulot qolmagan")}</p>}
                  </div>}
                </div>
                {pickedLines.length > 0 && <>
                  <div className="returns-products-section">
                    <div className="text-xs font-semibold text-secondary-color">{tx("Qaytariladigan mahsulotlar")} · {pickedLines.length}</div>
                    <div className="returns-products-scroll" role="region" aria-label={tx("Qaytariladigan mahsulotlar")} tabIndex={0}>
                    {pickedLines.map((line) => <div key={line.key} className="returns-line-row">
                      <div><b style={{ fontSize: 13 }}>{line.item.name || tx("Mahsulot")}</b><small style={{ display: "block", color: "var(--text-muted)" }}>{tx("Olingan")}: {line.bought.toLocaleString("uz-UZ")} {tx("ta")} · {tx("Mijozda qoladi")}: {(line.available - line.quantity).toLocaleString("uz-UZ")} {tx("ta")}</small><button type="button" className="returns-line-remove" onClick={() => toggleLine(line)}><X size={12} aria-hidden="true"/>{tx("Olib tashlash")}</button></div>
                      {[["goodQuantity", "Yaroqli", line.available - line.defectiveQuantity], ["defectiveQuantity", "Brak", line.available - line.goodQuantity]].map(([field, label, max]) => <label key={field} className="returns-quantity-field">{tx(label)}<input type="number" min="0" max={max} step="1" value={line[field] || ""} onChange={(event) => changeQuantity(line, field, event.target.value)} className="input-base mt-1" placeholder="0" /></label>)}
                      <div style={{ textAlign: "right", fontSize: 12 }}><small style={{ display: "block", color: "var(--text-muted)" }}>{tx("Bir dona narxi")}</small><b>{formatCurrency(line.unitPrice)}</b></div>
                      <div style={{ textAlign: "right", fontSize: 12 }}><small style={{ display: "block", color: "var(--text-muted)" }}>{tx("Qaytarish summasi")}</small><b>{formatCurrency(line.quantity * line.unitPrice)}</b></div>
                    </div>)}
                    </div>
                  </div>
                  <div>
                    <label htmlFor="return-reason" className="block text-xs font-semibold mb-1.5 text-secondary-color">{tx("Sabab (ixtiyoriy)")}</label>
                    <select id="return-reason" value={reason} onChange={(e) => { setReason(e.target.value); setConfirmingReturn(false); }} className="input-base">
                      <option value="">{tx("Sabab tanlang")}</option>
                      {reasonOptions.map((o) => <option key={o} value={o}>{tx(o)}</option>)}
                    </select>
                  </div>
                  <div className="returns-total-summary"><span><small>{tx("Qaytariladigan mahsulotlar")}</small><b>{selectedProductCount} {tx("xil")}</b></span><span className="refund-total"><small>{tx("Qaytarish summasi")}</small><b>{formatCurrency(returnTotal)}</b></span></div>
                  {confirmingReturn && <div role="alert" style={{ padding: 14, border: "1px solid var(--warning)", borderRadius: 12, background: "var(--warning-light)" }}><b>{tx("Qaytarishni tasdiqlaysizmi?")}</b><p className="text-sm mt-1">{selectedProductCount} {tx("xil mahsulot")}, {formatCurrency(returnTotal)} — {tx("ma'lumotlarni tekshirib tasdiqlang")}</p></div>}
                </>}
              </div>
              {returnError && <div className="returns-validation-message" role="alert"><AlertCircle size={18}/><span>{tx(returnError)}</span></div>}
              <div className="flex gap-3 mt-6">
                <button onClick={closeReturnModal} className="btn-ghost flex-1">{tx("Bekor qilish")}</button>
                {confirmingReturn ? <>
                  <button onClick={() => setConfirmingReturn(false)} className="btn-ghost flex-1">{tx("Ortga")}</button>
                  <button onClick={saveReturn} disabled={!selectedLines.length} className="btn-primary flex-1 justify-center"><CheckCircle size={14} />{tx("Tasdiqlash va saqlash")}</button>
                </> : <button onClick={requestReturnConfirmation} className="btn-primary flex-1 justify-center"><RotateCcw size={14} />{tx("Qaytarishni tasdiqlash")}</button>}
              </div>
      </section></div>, document.getElementById("main-modal-root"))}

      {/* Table */}
      <div className="returns-table-card card-flat rounded-2xl">
        <div className="returns-filter-toolbar px-4 py-3 border-b-subtle">
          <div className="search-box-wrapper flex items-center gap-2 rounded-xl px-3 py-2.5 flex-1">
            <Search size={14} className="text-faint-color" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value.replace(/(^|\s)(\S)/g, (_, space, letter) => space + letter.toLocaleUpperCase("uz-UZ")))}
              aria-label={tx("Qaytarishlarni qidirish")}
              placeholder={tx("Mijoz, mahsulot, kategoriya yoki ID...")}
              className="bg-transparent outline-none text-sm flex-1 text-primary-color"
            />
          </div>
          <SalesProductFilter products={productsForReturn} value={categoryFilter} onChange={setCategoryFilter} /><div className="returns-date-filter"><DateRangeFilter from={dateFrom} to={dateTo} onFromChange={setDateFrom} onToChange={setDateTo} /></div>
        </div>

        <div className="returns-table-scroll" role="region" aria-label={tx("Qaytarishlar jadvali")} tabIndex="0">
        <table className="returns-table returns-history-table w-full">
          <thead>
            <tr className="table-header-row">
              {[
                "ID",
                "Sotuv",
                "Mijoz",
                "Mahsulot",
                "Sabab",
                "Summa",
                "Sana",
                "Manzil",
                "Holat",
                "Chek",
              ].map((h, i) => (
                <th
                  key={i}
                  className="text-left px-3 py-3 text-xs font-semibold text-faint-color"
                >
                  {tx(h)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 && <tr><td colSpan={10} className="px-5 py-10 text-center text-sm text-muted-color">{tx("Qaytarishlar topilmadi")}</td></tr>}
            {filtered.map((r) => {
              const st = statusMap[r.status] || statusMap.approved;
              const Icon = st.icon;
              return (
                <tr key={r.id} className="border-t table-row-hover" tabIndex={0} style={{ cursor: "pointer" }} onClick={() => setSelectedReturn(r)} onKeyDown={(event) => { if (event.target === event.currentTarget && (event.key === "Enter" || event.key === " ")) { event.preventDefault(); setSelectedReturn(r); } }}>
                  <td className="px-3 py-2.5 font-mono text-xs font-semibold text-muted-color">
                    {returnNumbers[r.id] || r.id}
                  </td>
                  <td className="px-3 py-2.5 font-mono text-xs text-faint-color">
                    {saleNumbers[r.saleId] || r.saleId}
                  </td>
                  <td className="px-3 py-2.5 text-sm font-medium text-primary-color">
                    {r.customer}
                  </td>
                  <td className="px-3 py-2.5 text-sm text-secondary-color">
                    {r.lines[0]?.product || r.product}{r.lines.length > 1 && <span aria-label={tx("Qolgan mahsulotlarni tafsilotlarda ko‘ring")} style={{ marginLeft: 4, color: "var(--text-muted)", fontWeight: 700 }}>...</span>}
                  </td>
                  <td className="px-3 py-2.5 text-sm text-muted-color">
                    {r.reason ? tx(r.reason) : "—"}
                  </td>
                  <td className="px-3 py-2.5 text-sm font-semibold text-danger-color">
                    -{formatCurrency(r.amount)}</td>
                  <td className="px-3 py-2.5 text-xs text-faint-color">
                    {tx(Number.isNaN(new Date(r.date).getTime()) ? r.date : new Date(r.date).toLocaleDateString("uz-UZ"))}
                  </td>
                  <td className="px-3 py-2.5 text-xs text-muted-color">
                    {tx(r.deliveryAddress || "—")}
                  </td>
                  <td className="px-3 py-2.5">
                    <span
                      className="flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold w-fit"
                      style={{
                        background: st.bg,
                        color: st.color,
                      }}
                    >
                      <Icon size={10} />
                      {tx(st.label)}
                    </span>
                  </td>
                  <td className="px-3 py-2.5">
                    <button
                      type="button"
                      className="returns-receipt-button"
                      title={tx("Qaytarish chekini ko‘rish")}
                      aria-label={`${tx("Chek")}: ${returnNumbers[r.id] || r.id}`}
                      onClick={(event) => { event.stopPropagation(); setSelectedReturn(r); }}
                    >
                      <Printer size={14} />
                      {tx("Chek")}
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        </div>
      </div>

      {returnAnimation && createPortal(<PaymentSuccessAnimation {...returnAnimation} />, document.getElementById("main-modal-root"))}
      <Modal open={!!selectedReturn} onClose={() => setSelectedReturn(null)} title="Qaytarish tafsilotlari" subtitle={returnNumbers[selectedReturn?.id] || selectedReturn?.id} icon={RotateCcw} width={820} contentOnly>
        {selectedReturn && (() => {
          const lines = selectedReturn.lines || [];
          const totalQuantity = lines.reduce((sum, line) => sum + Number(line.quantity || 0), 0);
          const hasConditionBreakdown = lines.every(line => line.goodQuantity != null && line.defectiveQuantity != null);
          const goodTotal = lines.reduce((sum, line) => sum + Number(line.goodQuantity || 0), 0);
          const defectiveTotal = lines.reduce((sum, line) => sum + Number(line.defectiveQuantity || 0), 0);
          const receiptRecord = { ...selectedReturn, id: returnNumbers[selectedReturn.id] || selectedReturn.id, saleId: saleNumbers[selectedReturn.saleId] || selectedReturn.saleId };
          return <div className="return-document customer-return-document">
            <div className="return-document-head">
              <div><small>{tx("Mijoz qaytargan mahsulotlar")}</small><h3>{selectedReturn.customer || tx("Mijoz")}</h3><p>{tx("Qaytarilgan sana va vaqt")}: {formatSaleDate(selectedReturn.date)}</p></div>
              <span>{tx(statusMap[selectedReturn.status]?.label || "—")}</span>
            </div>
            <dl className="return-document-meta">{[
              ["Qaytarish ID", returnNumbers[selectedReturn.id] || selectedReturn.id],
              ["Sotuv ID", saleNumbers[selectedReturn.saleId] || selectedReturn.saleId],
              ["Xarid sanasi", formatSaleDate(selectedReturn.purchaseDate)],
              ["Telefon", selectedReturn.customerPhone || "—"],
              ["Manzil", selectedReturn.deliveryAddress || "—"],
              ["Mahsulot turlari", tx(uniqueProductCount(lines) + " xil")],
            ].map(([label, value]) => <div key={label}><dt>{tx(label)}</dt><dd>{value}</dd></div>)}</dl>
            <section className="customer-return-items" aria-label={tx("Qaytarilgan mahsulotlar")}>
              {lines.map(line => {
                const unitPrice = Number(line.unitPrice ?? (line.quantity ? line.amount / line.quantity : 0));
                const hasLineBreakdown = line.goodQuantity != null && line.defectiveQuantity != null;
                return <article className="customer-return-item" key={line.id}>
                  <div className="customer-return-item-head">
                    <div><h4>{line.product || tx("Mahsulot")}</h4>{line.category && <small>{tx("Kategoriya")}: {tx(line.category)}</small>}</div>
                    <strong>{formatCurrency(line.amount)}</strong>
                  </div>
                  {hasLineBreakdown ? <div className="customer-return-condition-grid">
                    <div><b>{tx("Yaroqli")}</b><span>{Number(line.goodQuantity).toLocaleString("uz-UZ")} {tx("dona")}</span><small>{formatCurrency(unitPrice)} · {tx("bir dona")}</small><strong>{formatCurrency(Number(line.goodQuantity) * unitPrice)}</strong></div>
                    <div className="is-defective"><b>{tx("Brak / yaroqsiz")}</b><span>{Number(line.defectiveQuantity).toLocaleString("uz-UZ")} {tx("dona")}</span><small>{formatCurrency(unitPrice)} · {tx("bir dona")}</small><strong>{formatCurrency(Number(line.defectiveQuantity) * unitPrice)}</strong></div>
                  </div> : <div className="customer-return-legacy"><b>{tx("Qaytarilgan jami")}: {Number(line.quantity || 0).toLocaleString("uz-UZ")} {tx("dona")}</b><span>{tx("Bir dona narxi")}: {formatCurrency(unitPrice)}</span><small>{tx("Bu eski qaytarish yozuvida yaroqli va brak miqdori alohida saqlanmagan.")}</small></div>}
                  <div className="customer-return-reason"><small>{tx("Qaytarish sababi")}</small><span>{tx(line.reason || "—")}</span></div>
                </article>;
              })}
            </section>
            <div className="customer-return-summary">
              <div className="customer-return-summary-counts">
                <span><small>{tx("Yaroqli jami")}</small><b>{hasConditionBreakdown ? `${goodTotal.toLocaleString("uz-UZ")} ${tx("dona")}` : "—"}</b></span>
                <span><small>{tx("Brak jami")}</small><b>{hasConditionBreakdown ? `${defectiveTotal.toLocaleString("uz-UZ")} ${tx("dona")}` : "—"}</b></span>
                <span><small>{tx("Jami miqdor")}</small><b>{totalQuantity.toLocaleString("uz-UZ")} {tx("dona")}</b></span>
              </div>
              {!hasConditionBreakdown && <p className="customer-return-history-note">{tx("Eski yozuvlarda yaroqli va brak sonlari alohida saqlanmagan; shu sabab bu sonlar uchun taxmin ko‘rsatilmaydi.")}</p>}
              <div className="customer-return-summary-total"><small>{tx("Umumiy qaytarish summasi")}</small><b>{formatCurrency(selectedReturn.amount)}</b></div>
              <div className="return-export-actions">
                <button onClick={() => { if (!printReturnReceipt(receiptRecord, statusMap[selectedReturn.status]?.label || "—")) info("Chek ochilmadi", "Brauzerda yangi oynalarni ochishga ruxsat bering."); }}><Printer size={16}/>{tx("Chop etish")}</button>
                <button onClick={() => downloadReturnPdf(receiptRecord, statusMap[selectedReturn.status]?.label || "—")}><FileText size={16}/>{tx("PDF")}</button>
                <button className="return-export-excel" onClick={() => downloadReturnExcel(receiptRecord, statusMap[selectedReturn.status]?.label || "—")}><Download size={16}/>{tx("Excel")}</button>
              </div>
            </div>
          </div>;
        })()}
      </Modal>

    </div>
  );
}
