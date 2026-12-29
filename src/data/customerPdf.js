// Mijoz profilidagi PDF hujjatlar: har bir qatorning o'zi va butun bo'lim ro'yxati (dizayn: src/utils/a4Document.js).
import { formatCurrency, formatSaleMoney } from "./currency";
import { saleA4Spec } from "./saleA4";
import { returnA4Spec } from "./returnReceipt";
import { a4SafeFileName } from "../utils/a4Document";

const num = (value) => Math.max(0, Number(value) || 0);
const dateText = (value) => {
  const date = new Date(value || "");
  return Number.isNaN(date.getTime()) ? String(value || "—") : date.toLocaleString("uz-UZ", { timeZone: "Asia/Tashkent", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" });
};
const saleNumber = (sale) => String(sale?.displayId || sale?.id || "—");
const STATUS = { paid: "To'landi", debt: "Qarz", partial: "Qisman", returned: "Qaytarilgan" };
const customerInfo = (customer) => [["Mijoz", customer?.name || "Mijoz"], ["Telefon", customer?.phone], ["Manzil", customer?.region]];
const itemsText = (sale) => (Array.isArray(sale.items) && sale.items.length
  ? sale.items.map((item) => `${item.name || "Mahsulot"} × ${num(item.qty ?? item.quantity)}`).join(", ")
  : `${num(sale.products)} ta mahsulot`);

// Profilda sale.amount qaytarilgan summadan keyin ko'rsatiladi; hujjatda avval asl summa, keyin qaytarilgani yoziladi.
export function customerSaleSpec(sale, customer, returns = []) {
  const refund = returns.filter((record) => record.status === "approved" && String(record.saleId) === String(sale.id)).reduce((sum, record) => sum + num(record.amount), 0);
  const total = num(sale.amount) + refund;
  const debt = num(sale.debtBalance);
  const spec = saleA4Spec({ ...sale, total, amount: total, customerName: customer?.name || sale.customer, customerPhone: sale.customerPhone || customer?.phone }, { title: "Xarid hujjati" });
  const due = String(sale.debtDueDate || "").match(/^(\d{4})-(\d{2})-(\d{2})/);
  return {
    ...spec,
    number: saleNumber(sale),
    date: sale.createdAt || sale.date,
    status: STATUS[sale.status] || "",
    summary: [
      num(sale.discountAmount) > 0 && { label: "Chegirma", value: -num(sale.discountAmount) },
      num(sale.markupAmount) > 0 && { label: "Qo'shimcha", value: num(sale.markupAmount) },
      { label: "Umumiy summa", value: total, tone: "grand" },
      refund > 0 && { label: "Qaytarilgan tovar summasi", value: -refund },
      { label: "Jami to'langan", value: num(sale.paidAmount) },
      { label: "Qolgan qarz", value: debt, tone: debt > 0 ? "debt" : "" },
      debt > 0 && due && { label: "Qarz qaytarish muddati", value: `${due[3]}.${due[2]}.${due[1]}`, type: "text", tone: "debt" },
    ],
    fileName: `Xarid-${a4SafeFileName(saleNumber(sale))}`,
  };
}

export function customerSalesListSpec(sales, customer, { debt = false } = {}) {
  const sum = (key) => sales.reduce((total, sale) => total + num(sale[key]), 0);
  return {
    title: debt ? "Mijozning qarzlari" : "Mijozning xaridlari",
    info: customerInfo(customer),
    columns: [
      { label: "№", type: "text", align: "c", width: "5%" },
      { label: "Sotuv ID", type: "text", width: "14%" },
      { label: "Sana", type: "text", width: "14%" },
      { label: "Mahsulotlar", type: "text" },
      { label: "Summa", type: "text", align: "r", width: "15%" },
      { label: "To'langan", type: "text", align: "r", width: "15%" },
      { label: "Qolgan qarz", type: "text", align: "r", width: "15%" },
    ],
    rows: sales.map((sale, index) => [index + 1, saleNumber(sale), dateText(sale.createdAt || sale.date), itemsText(sale), formatSaleMoney(num(sale.amount), sale), formatSaleMoney(num(sale.paidAmount), sale), formatSaleMoney(num(sale.debtBalance), sale)]),
    footer: ["", "Jami", "", `${sales.length} ta xarid`, formatCurrency(sum("amount")), formatCurrency(sum("paidAmount")), formatCurrency(sum("debtBalance"))],
    summary: [{ label: "Qolgan qarz jami", value: sum("debtBalance"), tone: sum("debtBalance") > 0 ? "debt" : "grand" }],
    signatures: [],
    fileName: `${debt ? "Qarzlar" : "Xaridlar"}-${a4SafeFileName(customer?.name)}`,
  };
}

export const customerReturnSpec = (record, statusLabel) => returnA4Spec(record, statusLabel);

export function customerReturnsListSpec(records, customer) {
  const total = records.reduce((sum, record) => sum + num(record.amount), 0);
  return {
    title: "Mijoz qaytargan tovarlar",
    info: customerInfo(customer),
    columns: [
      { label: "№", type: "text", align: "c", width: "5%" },
      { label: "Qaytarish ID", type: "text", width: "15%" },
      { label: "Sana", type: "text", width: "15%" },
      { label: "Mahsulotlar", type: "text" },
      { label: "Sabab", type: "text", width: "18%" },
      { label: "Summa", type: "money", width: "16%" },
    ],
    rows: records.map((record, index) => [index + 1, record.id, dateText(record.date), record.lines.map((line) => `${line.product || "Mahsulot"} × ${num(line.quantity)}`).join(", "), [...new Set(record.lines.map((line) => line.reason).filter(Boolean))].join("; ") || "—", num(record.amount)]),
    footer: ["", "Jami", "", `${records.length} ta qaytarish`, "", total],
    summary: [{ label: "Qaytarilgan summa", value: total, tone: "grand" }],
    signatures: [],
    fileName: `Qaytarishlar-${a4SafeFileName(customer?.name)}`,
  };
}

const signed = (event) => `${event.direction === "in" ? "+" : event.direction === "out" ? "−" : ""}${formatCurrency(event.amount)}`;

export function customerHistoryListSpec(events, customer, mode, translate = (value) => value) {
  const sum = (direction) => events.filter((event) => event.direction === direction).reduce((total, event) => total + num(event.amount), 0);
  return {
    title: mode === "payments" ? "Mijozning to'lovlar tarixi" : "Mijozning umumiy tarixi",
    info: customerInfo(customer),
    columns: [
      { label: "№", type: "text", align: "c", width: "5%" },
      { label: "Sana", type: "text", width: "17%" },
      { label: "Harakat", type: "text", width: "24%" },
      { label: "Tafsilot", type: "text" },
      { label: "Summa", type: "text", align: "r", width: "19%" },
    ],
    rows: events.map((event, index) => [index + 1, dateText(event.date), translate(event.title), event.subtitle || "", signed(event)]),
    summary: [{ label: "Mijoz to'lagan", value: sum("in"), tone: "grand" }, sum("out") > 0 && { label: "Qaytarilgan summa", value: sum("out") }],
    signatures: [],
    fileName: `${mode === "payments" ? "Tolovlar" : "Tarix"}-${a4SafeFileName(customer?.name)}`,
  };
}

// Bitta to'lov cheki (xarid paytidagi, qarz yoki umumiy qarz to'lovi).
export function customerPaymentSpec(event, customer, translate = (value) => value) {
  const parts = event.parts || (event.sale ? [{ sale: event.sale, amount: event.amount }] : []);
  return {
    title: "To'lov cheki",
    number: event.payment?.groupId || event.payment?.id || saleNumber(event.sale),
    date: event.date,
    status: translate(event.title),
    info: [...customerInfo(customer), ["Tafsilot", event.subtitle]],
    columns: [
      { label: "№", type: "text", align: "c", width: "6%" },
      { label: "Xarid", type: "text" },
      { label: "Xarid sanasi", type: "text", width: "22%" },
      { label: "To'langan", type: "money", width: "20%" },
      { label: "Hozirgi qolgan qarz", type: "money", width: "22%" },
    ],
    rows: parts.map((part, index) => [index + 1, saleNumber(part.sale), dateText(part.sale.createdAt || part.sale.date), num(part.amount), num(part.sale.debtBalance)]),
    summary: [{ label: "To'lov summasi", value: num(event.amount), tone: "grand" }],
    fileName: `Tolov-${a4SafeFileName(customer?.name)}-${a4SafeFileName(String(event.date || "").slice(0, 10))}`,
  };
}

const RESERVATION_KIND = { order: "Band qilingan", draft: "Qoralama" };
export function customerReservationSpec(row, customer) {
  return {
    title: row.kind === "order" ? "Band qilingan tovarlar" : "Qoralama",
    number: row.number,
    date: row.date,
    info: customerInfo(customer),
    columns: [
      { label: "№", type: "text", align: "c", width: "6%" },
      { label: "Nomi", type: "text" },
      { label: "Miqdor", type: "num", width: "12%" },
      { label: "Narxi", type: "money", width: "18%" },
      { label: "Summa", type: "money", width: "20%" },
    ],
    rows: row.lines.map((item, index) => [index + 1, item.name || "Mahsulot", num(item.qty), num(item.price), num(item.price) * num(item.qty)]),
    summary: [
      { label: "Jami summa", value: row.total, tone: "grand" },
      row.advance > 0 && { label: "Oldindan to'langan", value: row.advance },
      row.advance > 0 && { label: "Qolgan to'lov", value: num(row.total - row.advance) },
    ],
    signatures: [],
    fileName: `${row.kind === "order" ? "Band" : "Qoralama"}-${a4SafeFileName(customer?.name)}${row.number ? `-${a4SafeFileName(row.number)}` : ""}`,
  };
}

export function customerReservationsListSpec(rows, customer) {
  const total = rows.reduce((sum, row) => sum + num(row.total), 0);
  return {
    title: "Mijozning qoralama va band qilinganlari",
    info: customerInfo(customer),
    columns: [
      { label: "№", type: "text", align: "c", width: "5%" },
      { label: "Turi", type: "text", width: "15%" },
      { label: "Sana", type: "text", width: "17%" },
      { label: "Mahsulotlar", type: "text" },
      { label: "Summa", type: "money", width: "18%" },
    ],
    rows: rows.map((row, index) => [index + 1, `${RESERVATION_KIND[row.kind]}${row.number ? ` ${row.number}` : ""}`, dateText(row.date), itemsText({ items: row.lines }), num(row.total)]),
    footer: ["", "Jami", "", `${rows.length} ta`, total],
    summary: [{ label: "Jami summa", value: total, tone: "grand" }],
    signatures: [],
    fileName: `Qoralama-band-${a4SafeFileName(customer?.name)}`,
  };
}
