// Band qilingan buyurtma va sotuv qoralamasini Excel'ga yuklash.
// Minimalistik: rangsiz, bitta jadval — har bir mahsulot bitta qator (kim, qachon, nima, qancha).
import { downloadStyledXlsx } from "../utils/styledXlsx";

const dateText = (value) => value && !Number.isNaN(new Date(value).getTime())
  ? new Date(value).toLocaleString("uz-UZ", { timeZone: "Asia/Tashkent", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" })
  : "—";
const phoneText = (value) => {
  const digits = String(value || "").replace(/\D/g, "").replace(/^998/, "");
  return digits.length === 9 ? `+998 ${digits.replace(/(\d{2})(\d{3})(\d{2})(\d{2})/, "$1 $2 $3 $4")}` : (value ? String(value) : "—");
};
const safeFileName = (value) => String(value || "hujjat").replace(/[^\p{L}\p{N}_-]+/gu, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "hujjat";
const num = (value) => (Number.isFinite(Number(value)) ? Number(value) : 0);
const isDefect = (item) => Boolean(item.isDefectSale || item.isDefective || item.defectId);

const HEADERS = ["Raqam", "Sana", "Mijoz", "Telefon", "Mahsulot", "Miqdor", "Birlik", "Narxi", "Chegirma", "Summa"];
const RIGHT = new Set(["Narxi", "Summa"]);
const COLUMNS = [14, 18, 22, 18, 34, 9, 9, 16, 10, 18];

function buildSheet({ number, date, customer, phone, items, globalDiscount = 0, extraTotals = [] }) {
  const rows = [HEADERS.map((v) => ({ v, s: RIGHT.has(v) ? "mHeadRight" : "mHead" }))];
  let subtotal = 0;
  let qtyTotal = 0;
  items.forEach((item) => {
    const qty = num(item.qty ?? item.quantity);
    const price = num(item.price);
    const discount = Math.min(100, Math.max(0, num(item.discount)));
    const sum = Math.round(price * qty * (1 - discount / 100));
    subtotal += sum;
    qtyTotal += qty;
    rows.push([
      { v: number, s: "mCell" },
      { v: date, s: "mCell" },
      { v: customer, s: "mCell" },
      { v: phone, s: "mCell" },
      { v: `${item.name || "Mahsulot"}${isDefect(item) ? " (brak)" : ""}`, s: "mCell" },
      { v: qty, s: "mCenter" },
      { v: item.measurementUnit || item.unit || "dona", s: "mCenter" },
      { v: price, s: "mMoney" },
      { v: discount ? `${discount}%` : "", s: "mCenter" },
      { v: sum, s: "mMoney" },
    ]);
  });
  const blank = () => [null, null, null, null];
  rows.push([]);
  rows.push([...blank(), { v: "Jami", s: "mTotal" }, { v: qtyTotal, s: "mTotal" }, null, null, null, { v: subtotal, s: "mTotalMoney" }]);
  if (globalDiscount > 0) {
    const after = Math.round(subtotal * (1 - globalDiscount / 100));
    rows.push([...blank(), { v: `Umumiy chegirma ${globalDiscount}%`, s: "mNote" }, null, null, null, null, { v: after - subtotal, s: "mTotalMoney" }]);
    rows.push([...blank(), { v: "To‘lanadigan summa", s: "mTotal" }, null, null, null, null, { v: after, s: "mTotalMoney" }]);
  }
  extraTotals.forEach(([label, value, bold]) => rows.push([...blank(), { v: label, s: bold ? "mTotal" : "mNote" }, null, null, null, null, { v: Math.round(value), s: "mTotalMoney" }]));
  return { rows, columns: COLUMNS, rowHeights: { 1: 22 } };
}

export function downloadOrderExcel(order) {
  const number = order.orderNumber || order.id;
  const total = num(order.total);
  const advance = Math.min(total, num(order.advancePayment));
  const sheet = buildSheet({
    number,
    date: dateText(order.updatedAt || order.createdAt),
    customer: order.customerName || "—",
    phone: phoneText(order.customerPhone),
    items: order.cart || [],
    extraTotals: advance > 0
      ? [[`Oldindan to‘langan (${order.advancePaymentMethod === "card" ? "karta" : "naqd"})`, advance], ["Qolgan to‘lov", Math.max(0, total - advance), true]]
      : [],
  });
  downloadStyledXlsx({ fileName: `Band-qilingan-${safeFileName(number)}`, sheetName: "Band qilingan", ...sheet });
}

export function downloadDraftExcel(draft) {
  const number = `Q-${String(draft.id || "").slice(-6).toUpperCase() || "1"}`;
  const sheet = buildSheet({
    number,
    date: dateText(draft.savedAt || draft.openedAt),
    customer: draft.customerName || "—",
    phone: phoneText(draft.customerPhone),
    items: draft.cart || [],
    globalDiscount: Math.min(100, Math.max(0, num(draft.globalDiscount))),
  });
  downloadStyledXlsx({ fileName: `Qoralama-${safeFileName(draft.customerName || number)}`, sheetName: "Qoralama", ...sheet });
}
