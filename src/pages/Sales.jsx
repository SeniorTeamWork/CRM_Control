import { smartMatch } from "../data/smartSearch";
import Modal from "../components/Modal";
import { createSalesWord, salesForPeriod, salesReportWeeks } from "../data/salesWordReport";
import { formatCardNumber } from "../data/directorCards";
import { translateText as tx } from "../locales/translateText";
import { useLanguage as useUILanguage } from "../context/LanguageContext";
import { createPortal } from "react-dom";
import "./Sales.css";
import { useEffect, useState } from "react";
import {
  Search,
  Download,
  TrendingUp,
  ShoppingCart,
  DollarSign,
  RefreshCw,
  Pencil,
  Trash2,
  X,
  AlertTriangle,
} from "lucide-react";
import { readDebtPayments, readPosSales, saleOverpaidAmount, withDebtBalance } from "../data/debtPayments";
import DateRangeFilter, { matchesDateRange } from "../components/DateRangeFilter";
import SalesProductFilter from "../components/SalesProductFilter";
import { normalizeProductText, saleMatchesProduct } from "../data/salesProductFilter";
import { reportDay } from "../data/reportPeriod";

import { formatCurrency, formatSaleMoney } from "../data/currency";
import { a4DateText, exportA4 } from "../utils/a4Document";
import { uniqueProductCount } from "../data/productCounts";
import { getProducts } from "../supabase/bolimlar/mahsulotlar";
import { getReturns } from "../supabase/bolimlar/sotuvlar";
import { useDataVersion } from "../supabase/db";
const statusBadge = {
  paid: {
    label: "To'landi",
    bg: "var(--success-light)",
    color: "var(--success)",
  },

  debt: {
    label: "Qarz",
    bg: "var(--danger-light)",
    color: "var(--danger)",
  },

  partial: {
    label: "Qisman",
    bg: "var(--warning-light)",
    color: "var(--warning)",
  },

  returned: {
    label: "Qaytarilgan",
    bg: "var(--border-subtle)",
    color: "var(--text-muted)",
  },
};

export default function Sales({ onNavigate }) {
  const { lang } = useUILanguage();
  const [sales, setSales] = useState(() => {
    const payments = readDebtPayments();
    return [...readPosSales()].map((sale) => withDebtBalance(sale, payments));
  });
  // Boshqa kassir yoki kompyuterda o'zgarsa, Supabase'dan kelgan yangi holat qayta o'qiladi.
  const dataVersion = useDataVersion();
  useEffect(() => {
    if (!dataVersion) return;
    const payments = readDebtPayments();
    setSales([...readPosSales()].map((sale) => withDebtBalance(sale, payments)));
  }, [dataVersion]);
  const approvedReturns = (getReturns() || []).filter((item) => item.status === "approved");
  const salesWithReturns = sales.map((sale) => {
    const returnedAmount = approvedReturns.filter((item) => String(item.saleId) === String(sale.id)).reduce((sum, item) => sum + Number(item.amount || 0), 0);
    const amount = Math.max(0, Number(sale.amount || 0) - returnedAmount);
    const debtBalance = Math.max(0, Number(sale.debtBalance || 0) - Math.min(Number(sale.debtBalance || 0), returnedAmount));
    const paidAmount = Math.min(amount, Number(sale.paidAmount || 0));
    return { ...sale, amount, paidAmount, debtBalance, returnedAmount, status: amount === 0 && returnedAmount > 0 ? "returned" : debtBalance > 0 ? (paidAmount > 0 ? "partial" : "debt") : "paid" };
  });

  const [exportOpen, setExportOpen] = useState(false);
  const [exportBusy, setExportBusy] = useState(false);
  const [exportError, setExportError] = useState("");
  const [selectedReport, setSelectedReport] = useState(null);
  const [search, setSearch] = useState("");
  const [productFilter, setProductFilter] = useState({ category: "", product: null, query: "" });
  const [productCatalog] = useState(() => {
    let stored = [];
    try { const parsed = getProducts(); if (Array.isArray(parsed)) stored = parsed; } catch { /* Empty catalog */ }
    const catalog = new Map();
    [...stored, ...sales.flatMap((sale) => sale.items || [])].forEach((product) => {
      const key = product.id != null ? String(product.id) : normalizeProductText(product.name);
      if (product.name && !catalog.has(key)) catalog.set(key, product);
    });
    return [...catalog.values()];
  });
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");

  const [statusFilter, setStatusFilter] = useState("all");

  const [deleteSale, setDeleteSale] = useState(null);

  const [editSale, setEditSale] = useState(null);

  const openCustomerProfile = (sale) => {
    const name = sale.customer.trim();
    const sameName = (customer) =>
      customer.name.trim().toLowerCase() === name.toLowerCase();
    const customerSales = salesWithReturns.filter((item) => sameName({ name: item.customer }));
    const debtAmount = customerSales
      .reduce((sum, item) => sum + Number(item.debtBalance || 0), 0);
    const saleCustomer = {
      name,
      phone: "—",
      region: "—",
      purchases: customerSales.length,
      spent: customerSales.reduce((sum, item) => sum + Number(item.amount || 0), 0),
      debt: debtAmount,
      lastPurchase: sale.date,
      status: debtAmount > 0 ? "debtor" : "regular",
      sales: customerSales,
      selectedSaleId: sale.id,
      initialTab: Number(sale.debtBalance || 0) > 0 ? "debt" : "purchases",
    };
    onNavigate?.(`customer-sale-${encodeURIComponent(JSON.stringify(saleCustomer))}`);
  };

  /* ================= FILTER ================= */

  const filtered = salesWithReturns.filter((sale) => {
    const searchText = normalizeProductText(search);

    const matchSearch =
      [sale.customer, sale.displayId, sale.id, sale.receiptNumber, ...(sale.items || []).flatMap((item) => [item.id, item.sku, item.name, item.category])].some((value) => smartMatch(searchText, value, normalizeProductText(value).replace(/^[sq]-/, "")));

    const matchStatus =
      statusFilter === "all" ||
      (statusFilter === "debt"
        ? Number(sale.debtBalance || 0) > 0
        : sale.status === statusFilter);

    return matchSearch && matchStatus && saleMatchesProduct(sale, productCatalog, productFilter) && matchesDateRange(sale.createdAt || sale.date, dateFrom, dateTo || dateFrom);
  });

  /* ================= PAGINATION ================= */
  // Ro'yxat sahifalarga bo'linadi; filtr o'zgarsa birinchi sahifaga qaytiladi.
  const PAGE_SIZE = 20;
  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const [currentPage, setCurrentPage] = useState(1);
  useEffect(() => { setCurrentPage(1); }, [search, statusFilter, productFilter, dateFrom, dateTo]);
  const safePage = Math.min(currentPage, pageCount);
  const pagedSales = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);
  const pageButtons = pageCount <= 7
    ? Array.from({ length: pageCount }, (_, index) => index + 1)
    : [...new Set([1, 2, safePage - 1, safePage, safePage + 1, pageCount - 1, pageCount].filter((page) => page >= 1 && page <= pageCount))]
      .sort((a, b) => a - b)
      .flatMap((page, index, list) => (index > 0 && page - list[index - 1] > 1 ? ["...", page] : [page]));

  /* ================= DELETE ================= */

  const handleDelete = () => {
    if (!deleteSale) return;

    setSales((prev) =>
      prev.filter((sale) => sale.id !== deleteSale.id)
    );

    setDeleteSale(null);
  };

  /* ================= EDIT ================= */

  const handleEditSave = () => {
    if (!editSale) return;

    setSales((prev) =>
      prev.map((sale) =>
        sale.id === editSale.id ? editSale : sale
      )
    );

    setEditSale(null);
  };

  /* ================= EXPORT ================= */

  const handleExport = async period => {
    setExportBusy(true);
    setExportError("");
    try {
      const rows = salesForPeriod(salesWithReturns, period), blob = createSalesWord(rows, period);
      const url = URL.createObjectURL(blob), link = document.createElement("a");
      const rangeName = period.type === "month" ? `${period.year}-${String(period.month).padStart(2, "0")}` : period.type === "week" ? `${period.year}-${String(period.month).padStart(2, "0")}-hafta-${period.week}` : period.type === "year" ? String(period.year) : "bugungi";
      link.href = url;
      link.download = `Sotuv-hisoboti-${rangeName}.docx`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      // Hisobot yagona A4 dizaynda darhol printerga ham yuboriladi.
      const total = rows.reduce((sum, sale) => sum + Number(sale.amount || 0), 0);
      const paid = rows.reduce((sum, sale) => sum + Number(sale.paidAmount || 0), 0);
      const debt = rows.reduce((sum, sale) => sum + Number(sale.debtBalance || 0), 0);
      exportA4({
        title: "Sotuv hisoboti",
        subtitle: rangeName,
        info: [["Davr", rangeName], ["Sotuvlar soni", String(rows.length)]],
        columns: [
          { label: "№", type: "text", align: "c", width: "5%" },
          { label: "Sana", type: "text", align: "c", width: "15%" },
          { label: "Chek", type: "text", width: "14%" },
          { label: "Mijoz", type: "text" },
          { label: "To'lov", type: "text", align: "c", width: "9%" },
          { label: "Summa", type: "money", width: "15%" },
          { label: "Qarz", type: "money", width: "13%" },
        ],
        rows: rows.map((sale, index) => [index + 1, a4DateText(sale.date), sale.receiptNumber || sale.id, sale.customerName || sale.customer || "—", sale.payment || sale.paymentMethod || "—", Number(sale.amount || 0), Number(sale.debtBalance || 0)]),
        footer: ["", "", "", `Jami: ${rows.length} ta sotuv`, "", total, debt],
        summary: [{ label: "Jami sotuv", value: total, tone: "grand" }, { label: "To'langan", value: paid }, { label: "Qarzga", value: debt, tone: debt > 0 ? "debt" : "" }],
        signatures: ["Tayyorladi (imzo)", "Tasdiqladi (imzo)"],
      });
      setExportOpen(false);
      setSelectedReport(null);
    } catch { setExportError("Hisobot tayyorlanmadi. Qayta urinib ko‘ring."); }
    finally { setExportBusy(false); }
  };

  /* ================= STATS ================= */

  const adjustedSales = salesWithReturns;
  const totalSalesAmount = adjustedSales.reduce((total, sale) => total + Number(sale.amount || 0) + saleOverpaidAmount(sale), 0);
  const today = new Date().toDateString();
  const todaySalesAmount = sales
    .filter((sale) => { const date = new Date(sale.createdAt || sale.date); return !Number.isNaN(date.getTime()) && date.toDateString() === today; })
    .reduce((total, sale) => total + Number(sale.amount || 0) + saleOverpaidAmount(sale), 0)
    - approvedReturns.filter((item) => { const date = new Date(item.date || item.createdAt); return !Number.isNaN(date.getTime()) && date.toDateString() === today; }).reduce((total, item) => total + Number(item.amount || 0), 0);
  const totalReturnedAmount = approvedReturns.reduce((total, item) => total + Number(item.amount || 0), 0);

  const stats = [
    {
      label: "Jami sotuvlar",
      value: formatCurrency(totalSalesAmount),
      change: "0%",
      icon: DollarSign,
      color: "var(--brand)",
      bg: "var(--brand-light)",
    },

    {
      label: "Bugun",
      value: formatCurrency(todaySalesAmount),
      change: "0%",
      icon: TrendingUp,
      color: "var(--success)",
      bg: "var(--success-light)",
    },

    {
      label: "Buyurtmalar",
      value: `${sales.length} ta`,
      change: "0%",
      icon: ShoppingCart,
      color: "var(--violet)",
      bg: "var(--violet-light)",
    },

    {
      label: "Qaytarilgan",
      value: formatCurrency(totalReturnedAmount),
      change: "0%",
      icon: RefreshCw,
      color: "var(--warning)",
      bg: "var(--warning-light)",
    },
  ];

  const currentReportDay = reportDay(new Date());
  const currentReportYear = Number(currentReportDay.slice(0, 4));
  const currentReportMonth = Number(currentReportDay.slice(5, 7));
  const currentReportWeek = salesReportWeeks(currentReportYear, currentReportMonth)
    .find(item => item.start <= currentReportDay && item.end >= currentReportDay)?.week || 1;

  return (
    <div className="space-y-6 fade-in">

      {/* ================= HEADER ================= */}

      <div className="flex items-center justify-between flex-wrap gap-4">

        <div>
          <h1
            className="text-2xl font-bold"
            style={{
              fontFamily: "'Manrope', sans-serif",
              color: "var(--text-primary)",
            }}
          >{tx("Sotuvlar")}</h1>

          <p
            className="text-sm mt-1"
            style={{
              color: "var(--text-muted)",
            }}
          >{tx("Barcha savdolar va tranzaksiyalar")}</p>
        </div>

        <div className="flex items-center gap-2">

          <button
            onClick={() => { setExportError(""); setSelectedReport(null); setExportOpen(true); }}
            className="sales-header-btn"
          >
            <Download size={15} />{tx("Export")}</button>

          <button
            onClick={() => onNavigate("sales-new")}
            className="sales-new-btn"
          >{tx("+ Yangi sotuv")}</button>

        </div>
      </div>

      {/* ================= STATS ================= */}

      <div className="sales-stats-grid">

        {stats.map((stat) => {
          const Icon = stat.icon;

          return (
            <div
              key={stat.label}
              className="sales-stat-card"
            >

              <div className="sales-stat-top">

                <div
                  className="sales-stat-icon"
                  style={{
                    background: stat.bg,
                  }}
                >
                  <Icon
                    size={17}
                    style={{
                      color: stat.color,
                    }}
                  />
                </div>

                <span
                  className="sales-stat-change"
                  style={{
                    color: stat.change.startsWith("+")
                      ? "var(--success)"
                      : "var(--danger)",
                  }}
                >
                  {tx(stat.change)}
                </span>

              </div>

              <div className="sales-stat-value">
                {tx(stat.value)}
              </div>

              <div className="sales-stat-label">
                {tx(stat.label)}
              </div>

            </div>
          );
        })}

      </div>

      {/* ================= TABLE ================= */}

      <div className="sales-table-box">

        {/* SEARCH */}

        <div className="sales-toolbar flex-wrap">

          <div className="sales-search">

            <Search
              size={15}
              style={{
                color: "var(--text-faint)",
              }}
            />

            <input
              value={search}
              onChange={(e) =>
                setSearch(e.target.value.replace(/(^|\s)(\S)/g, (_, space, letter) => space + letter.toLocaleUpperCase("uz-UZ")))
              }
              placeholder={tx("Sotuv yoki mijoz qidirish...")}
            />

          </div>

          <SalesProductFilter products={productCatalog} value={productFilter} onChange={setProductFilter} />
          <div className="sales-date-range">
            <DateRangeFilter from={dateFrom} to={dateTo} onFromChange={setDateFrom} onToChange={setDateTo} applyOnEnter />
          </div>

          <div className="sales-filters">

            {[
              ["all", "Barchasi"],
              ["paid", "To'landi"],
              ["debt", "Qarz"],
              ["partial", "Qisman"],
            ].map(([key, label]) => (
              <button
                key={key}
                onClick={() =>
                  setStatusFilter(key)
                }
                className={
                  statusFilter === key
                    ? "sales-filter active"
                    : "sales-filter"
                }
              >
                {tx(label)}
              </button>
            ))}

          </div>

        </div>

        {/* TABLE */}

        <div className="overflow-x-auto">

          <table className="w-full min-w-[950px]">

            <thead>
              <tr className="sales-table-head">

                {[
                  "Sotuv ID",
                  "Mijoz",
                  "Mahsulotlar",
                  "Summa",
                  "To'lov",
                  "Sana",
                  "Holat",
                  "Amallar",
                ].map((title) => (
                  <th key={title}>
                    {tx(title)}
                  </th>
                ))}

              </tr>
            </thead>

            <tbody>

              {pagedSales.map((sale) => {

                const status =
                  statusBadge[sale.status];

                return (
                  <tr
                    key={sale.id}
                    className="sales-table-row sales-table-row-link"
                    role="link"
                    tabIndex={0}
                    aria-label={tx(`${sale.customer} profilini ochish`)}
                    onClick={() => openCustomerProfile(sale)}
                    onKeyDown={(event) => {
                      if (event.target !== event.currentTarget) return;
                      if (event.key === "Enter" || event.key === " ") {
                        event.preventDefault();
                        openCustomerProfile(sale);
                      }
                    }}
                  >

                    <td className="sales-id">
                      {sale.displayId || sale.id}
                    </td>

                    <td>
                      <div className="sales-customer">

                        <div className="sales-avatar">
                          {tx(sale.customer
                            .split(" ")
                            .map((name) => name[0])
                            .join("")
                            .slice(0, 2))}
                        </div>

                        <span>
                          {sale.customer}
                        </span>

                      </div>
                    </td>

                    <td className="sales-muted">
                      {tx(uniqueProductCount(sale.items, sale.products))}{tx(" ta")}</td>

                    <td className="sales-amount">
                      <div>{formatSaleMoney(sale.amount, sale)}</div>
                      {saleOverpaidAmount(sale) > 0 && <small style={{ display: "block", marginTop: 3, color: "var(--success)", fontSize: 11 }}>{tx("Ortiqcha to'lov")}: + {formatSaleMoney(saleOverpaidAmount(sale), sale)}</small>}
                      {sale.returnedAmount > 0 && <small style={{ display: "block", marginTop: 3, color: "var(--danger)", fontSize: 11 }}>{tx("Qaytarildi")}: − {formatSaleMoney(sale.returnedAmount, sale)}</small>}
                    </td>

                    <td className="sales-muted">
                      {tx(sale.payment)}
                      {sale.receivingCard && <small style={{ display: "block" }}>{formatCardNumber(sale.receivingCard.number)}<br />{formatSaleMoney(sale.initialPaidAmount ?? sale.paidAmount ?? 0, sale)}</small>}
                    </td>

                    <td className="sales-date">
                      {tx(sale.date)}
                    </td>

                    <td>
                      <span
                        className="sales-status"
                        style={{
                          background: status.bg,
                          color: status.color,
                        }}
                      >
                        {tx(status.label)}
                      </span>
                    </td>

                    {/* ACTIONS */}

                    <td>

                      <div className="sales-actions">

                        {/* EDIT */}

                        <button
                          type="button"
                          className="sales-action edit"
                          title={tx("Tahrirlash")}
                          onClick={(event) => {
                            event.stopPropagation();
                            setEditSale({
                              ...sale,
                            });
                          }}
                        >
                          <Pencil size={14} />
                        </button>

                        {/* DELETE */}

                        <button
                          type="button"
                          className="sales-action delete"
                          title={tx("O'chirish")}
                          onClick={(event) => {
                            event.stopPropagation();
                            setDeleteSale(sale);
                          }}
                        >
                          <Trash2 size={14} />
                        </button>

                      </div>

                    </td>

                  </tr>
                );
              })}

              {!filtered.length && (
                <tr>
                  <td
                    colSpan="8"
                    className="sales-empty"
                  >{tx("Sotuvlar topilmadi")}</td>
                </tr>
              )}

            </tbody>

          </table>

        </div>

        {/* FOOTER */}

        <div className="sales-footer">

          <span>{tx("Jami ")}{tx(filtered.length)}{tx(" ta sotuv")}</span>

          <div className="sales-pagination">

            {pageCount > 1 && pageButtons.map(
              (page, index) => page === "..." ? (
                <span key={`gap-${index}`} className="sales-pagination-gap">…</span>
              ) : (
                <button
                  key={page}
                  type="button"
                  className={page === safePage ? "active" : ""}
                  aria-current={page === safePage ? "page" : undefined}
                  onClick={() => setCurrentPage(page)}
                >
                  {page}
                </button>
              )
            )}

          </div>

        </div>

      </div>

      {/* ================================================= */}
      {/* DELETE MODAL */}
      {/* ================================================= */}

      {deleteSale && (

        createPortal(
        <div className="crm-content-modal">

          <div
            className="sales-delete-modal"
            onClick={(e) =>
              e.stopPropagation()
            }
          >

            <div className="delete-modal-icon">
              <AlertTriangle size={19} />
            </div>

            <button
              type="button"
              className="modal-x"
              onClick={() =>
                setDeleteSale(null)
              }
            >
              <X size={16} />
            </button>

            <h3>{tx("Sotuvni o'chirasizmi?")}</h3>

            <p>
              <b>{deleteSale.id}</b>{tx(" sotuvini o'chirishni tasdiqlaysizmi?")}</p>

            <div className="modal-buttons">

              <button
                type="button"
                className="modal-no"
                onClick={() =>
                  setDeleteSale(null)
                }
              >{tx("Yo'q")}</button>

              <button
                type="button"
                className="modal-yes"
                onClick={handleDelete}
              >{tx("Ha, o'chirish")}</button>

            </div>

          </div>

        </div>,
        document.getElementById("main-modal-root")
      )

      )}

      {/* ================================================= */}
      {/* EDIT MODAL */}
      {/* ================================================= */}

      {editSale && (

        createPortal(
        <div className="crm-content-modal">

          <div
            className="sales-edit-modal"
            onClick={(e) =>
              e.stopPropagation()
            }
          >

            <div className="edit-modal-header">

              <div>
                <h3>{tx("Sotuvni tahrirlash")}</h3>

                <span>
                  {editSale.id}
                </span>
              </div>

              <button
                type="button"
                className="modal-x"
                onClick={() =>
                  setEditSale(null)
                }
              >
                <X size={16} />
              </button>

            </div>

            <div className="edit-fields">

              <div className="edit-field full">
                <label>{tx("Mijoz")}</label>

                <input
                  value={editSale.customer}
                  onChange={(e) =>
                    setEditSale({
                      ...editSale,
                      customer:
                        e.target.value,
                    })
                  }
                />
              </div>

              <div className="edit-field">
                <label>{tx("Mahsulotlar")}</label>

                <input
                  type="number"
                  min="1"
                  value={editSale.products}
                  onChange={(e) =>
                    setEditSale({
                      ...editSale,
                      products:
                        Number(
                          e.target.value
                        ),
                    })
                  }
                />
              </div>

              <div className="edit-field">
                <label>{tx("Summa")}</label>

                <input
                  type="number"
                  min="0"
                  value={editSale.amount}
                  onChange={(e) =>
                    setEditSale({
                      ...editSale,
                      amount:
                        Number(
                          e.target.value
                        ),
                    })
                  }
                />
              </div>

              <div className="edit-field">
                <label>{tx("To'lov")}</label>

                <select
                  value={editSale.payment}
                  onChange={(e) =>
                    setEditSale({
                      ...editSale,
                      payment:
                        e.target.value,
                    })
                  }
                >
                  <option value="Naqd">{tx("Naqd")}</option>

                  <option value="Karta">{tx("Karta")}</option>

                  <option value="Payme">
                    Payme
                  </option>

                  <option value="Click">
                    Click
                  </option>

                  <option value="Qarz">{tx("Qarz")}</option>
                </select>
              </div>

              <div className="edit-field">
                <label>{tx("Holat")}</label>

                <select
                  value={editSale.status}
                  onChange={(e) =>
                    setEditSale({
                      ...editSale,
                      status:
                        e.target.value,
                    })
                  }
                >
                  <option value="paid">{tx("To'landi")}</option>

                  <option value="debt">{tx("Qarz")}</option>

                  <option value="partial">{tx("Qisman")}</option>

                  <option value="returned">{tx("Qaytarilgan")}</option>
                </select>
              </div>

            </div>

            <div className="edit-modal-footer">

              <button
                type="button"
                className="modal-no"
                onClick={() =>
                  setEditSale(null)
                }
              >{tx("Bekor qilish")}</button>

              <button
                type="button"
                className="modal-save"
                onClick={handleEditSave}
              >{tx("Saqlash")}</button>

            </div>

          </div>

        </div>,
        document.getElementById("main-modal-root")
      )

      )}

    <Modal open={exportOpen} onClose={() => { if (!exportBusy) { setExportOpen(false); setSelectedReport(null); } }} title="Sotuv hisobotini yuklash" subtitle="Davrni tanlang · Word hujjati" icon={Download} width={520} contentOnly>
      <div className="sales-export-options">
        {[
          { type: "today", title: "Bugungi hisobot", desc: "Bugun amalga oshirilgan sotuvlar", period: { type: "today" } },
          { type: "week", title: "Haftalik hisobot", desc: "Oy va hafta oralig‘ini tanlang", period: { type: "week", year: currentReportYear, month: currentReportMonth, week: currentReportWeek } },
          { type: "month", title: "Oylik hisobot", desc: "Yil va oyni tanlang", period: { type: "month", year: currentReportYear, month: currentReportMonth } },
          { type: "year", title: "Yillik hisobot", desc: "Kerakli yilni tanlang", period: { type: "year", year: currentReportYear } },
        ].map(option => (
          <button disabled={exportBusy} key={option.type} className={selectedReport?.type === option.type ? "is-selected" : ""} onClick={() => option.type === "today" ? handleExport(option.period) : setSelectedReport(previous => previous?.type === option.type ? previous : option.period)}>
            <span className="sales-export-icon"><Download size={20} /></span>
            <span><b>{tx(option.title)}</b><small>{tx(option.desc)}</small></span>
            <strong>{salesForPeriod(sales, selectedReport?.type === option.type ? selectedReport : option.period).length}<small>{tx("ta sotuv")}</small></strong>
          </button>
        ))}
      </div>
      {selectedReport && (
        <div className="sales-export-period">
          <label>
            <span>{tx("Yil")}</span>
            <select value={selectedReport.year} onChange={event => setSelectedReport(current => ({ ...current, year: Number(event.target.value), week: 1 }))}>
              {Array.from({ length: currentReportYear - 1999 }, (_, index) => currentReportYear - index).map(year => <option key={year} value={year}>{year}</option>)}
            </select>
          </label>
          {(selectedReport.type === "week" || selectedReport.type === "month") && (
            <label>
              <span>{tx("Oy")}</span>
              <select value={selectedReport.month} onChange={event => setSelectedReport(current => ({ ...current, month: Number(event.target.value), week: 1 }))}>
                {Array.from({ length: 12 }, (_, index) => index + 1).map(month => <option key={month} value={month}>{new Date(Date.UTC(2024, month - 1, 1)).toLocaleDateString(lang === "ru" ? "ru-RU" : "uz-UZ", { month: "long", timeZone: "UTC" })}</option>)}
              </select>
            </label>
          )}
          {selectedReport.type === "week" && (
            <label>
              <span>{tx("Hafta")}</span>
              <select value={selectedReport.week} onChange={event => setSelectedReport(current => ({ ...current, week: Number(event.target.value) }))}>
                {salesReportWeeks(selectedReport.year, selectedReport.month).map(({ week, start, end }) => <option key={week} value={week}>{week}{lang === "ru" ? "-я неделя ·" : "-hafta ·"} {Number(start.slice(8))}–{Number(end.slice(8))} {new Date(Date.UTC(selectedReport.year, selectedReport.month - 1, 1)).toLocaleDateString(lang === "ru" ? "ru-RU" : "uz-UZ", { month: "long", timeZone: "UTC" })}</option>)}
              </select>
            </label>
          )}
          <button type="button" className="sales-export-download" disabled={exportBusy} onClick={() => handleExport(selectedReport)}>
            <Download size={16} />{tx(exportBusy ? "Tayyorlanmoqda…" : `Hisobotni yuklash · ${salesForPeriod(sales, selectedReport).length} ta sotuv`)}
          </button>
        </div>
      )}
      {exportError && <p role="alert" className="text-danger-color">{exportError}</p>}
    </Modal>
    </div>
  );
}
